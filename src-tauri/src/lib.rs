use serde::Serialize;
use std::{
    fs,
    io::{BufRead, BufReader, Read, Write},
    path::PathBuf,
    process::{Child, Command, Stdio},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc, Mutex,
    },
    thread,
    time::{Duration, SystemTime, UNIX_EPOCH},
};
use tauri::{Emitter, Manager, State};

#[derive(Default)]
struct WorkerState {
    active: Mutex<Option<Child>>,
    cancelled: AtomicBool,
}

#[derive(Serialize)]
struct NeuralModelStatus {
    available: bool,
    checkpoint_path: String,
}

fn model_directories(app: &tauri::AppHandle) -> Vec<PathBuf> {
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let source_dir = manifest_dir
        .parent()
        .map(|parent| parent.join("ai-model"))
        .unwrap_or_else(|| manifest_dir.join("../ai-model"));
    let bundled_dir = app
        .path()
        .resource_dir()
        .ok()
        .map(|path| path.join("ai-model"));

    let mut directories = Vec::new();
    if cfg!(debug_assertions) {
        directories.push(source_dir.clone());
        if let Some(bundled_dir) = bundled_dir {
            directories.push(bundled_dir);
        }
    } else {
        if let Some(bundled_dir) = bundled_dir {
            directories.push(bundled_dir);
        }
        directories.push(source_dir);
    }
    directories
}

fn select_model_directory(app: &tauri::AppHandle) -> PathBuf {
    let directories = model_directories(app);
    directories
        .iter()
        .find(|directory| {
            directory.join("service.py").is_file()
                && directory
                    .join("checkpoints/titan_neural_field.pt")
                    .is_file()
        })
        .cloned()
        .or_else(|| {
            directories
                .iter()
                .find(|directory| directory.join("service.py").is_file())
                .cloned()
        })
        .or_else(|| directories.last().cloned())
        .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../ai-model"))
}

#[derive(Serialize)]
struct GenerationResult {
    request_id: String,
    format: String,
    mesh: String,
    vertices: usize,
    faces: usize,
    backend: String,
}

#[derive(Serialize)]
struct TripoSrStatus {
    available: bool,
    triposr_dir: String,
    python: String,
    message: String,
}

fn python_candidates() -> Vec<(String, Vec<String>)> {
    // An explicit override is authoritative.
    if let Ok(value) = std::env::var("TITAN_PYTHON") {
        if !value.trim().is_empty() {
            return vec![(value, Vec::new())];
        }
    }

    let mut candidates: Vec<(String, Vec<String>)> = Vec::new();

    // Prefer the active virtual environment so the app uses the same
    // interpreter where the user installed torch, numpy and scikit-image.
    if let Ok(venv) = std::env::var("VIRTUAL_ENV") {
        if !venv.trim().is_empty() {
            let executable = if cfg!(windows) {
                PathBuf::from(&venv).join("Scripts").join("python.exe")
            } else {
                PathBuf::from(&venv).join("bin").join("python")
            };
            if executable.exists() {
                candidates.push((executable.to_string_lossy().into_owned(), Vec::new()));
            }
        }
    }

    // `python` comes before the Windows `py` launcher: when a venv is
    // activated, PATH resolves this to that venv's interpreter.
    if cfg!(windows) {
        candidates.extend([
            ("python".into(), Vec::new()),
            ("py".into(), vec!["-3.11".into()]),
            ("py".into(), vec!["-3".into()]),
        ]);
    } else {
        candidates.extend([
            ("python3".into(), Vec::new()),
            ("python".into(), Vec::new()),
        ]);
    }

    candidates
}

fn triposr_directory(app: &tauri::AppHandle) -> PathBuf {
    if let Ok(value) = std::env::var("TITAN_TRIPOSR_DIR") {
        if !value.trim().is_empty() {
            return PathBuf::from(value);
        }
    }
    let manifest_dir = PathBuf::from(env!("CARGO_MANIFEST_DIR"));
    let source_dir = manifest_dir
        .parent()
        .map(|parent| parent.join("..").join("TripoSR"))
        .unwrap_or_else(|| manifest_dir.join("..").join("..").join("TripoSR"));
    app.path()
        .resource_dir()
        .ok()
        .map(|path| path.join("TripoSR"))
        .filter(|path| path.join("run.py").is_file())
        .unwrap_or(source_dir)
}

fn triposr_python_candidates(directory: &PathBuf) -> Vec<(String, Vec<String>)> {
    if let Ok(value) = std::env::var("TITAN_TRIPOSR_PYTHON") {
        if !value.trim().is_empty() {
            return vec![(value, Vec::new())];
        }
    }
    let mut candidates = Vec::new();
    let executable = if cfg!(windows) {
        directory.join("venv").join("Scripts").join("python.exe")
    } else {
        directory.join("venv").join("bin").join("python")
    };
    if executable.is_file() {
        candidates.push((executable.to_string_lossy().into_owned(), Vec::new()));
    }
    candidates.extend(python_candidates());
    candidates
}

fn find_triposr_python(directory: &PathBuf) -> Result<(String, Vec<String>), String> {
    if !directory.join("run.py").is_file() || !directory.join("tsr").join("system.py").is_file() {
        return Err(format!(
            "TripoSR source was not found at {}. Set TITAN_TRIPOSR_DIR to its checkout.",
            directory.display()
        ));
    }
    let mut last_error = String::new();
    for (python, prefix) in triposr_python_candidates(directory) {
        match Command::new(&python)
            .args(&prefix)
            .args([
                "-c",
                "import torch, numpy, PIL, rembg; from tsr.system import TSR; from tsr.utils import remove_background, resize_foreground; from tsr.models.tokenizers.image import DINOSingleImageTokenizer",
            ])
            .current_dir(directory)
            .output()
        {
            Ok(result) if result.status.success() => return Ok((python, prefix)),
            Ok(result) => {
                last_error = format!(
                    "{python}: TripoSR dependencies are unavailable: {}",
                    String::from_utf8_lossy(&result.stderr).trim()
                )
            }
            Err(error) => last_error = format!("{python}: {error}"),
        }
    }
    Err(format!("No Python environment can import TripoSR ({last_error}). Install the TripoSR requirements in its venv or set TITAN_TRIPOSR_PYTHON."))
}

#[tauri::command]
fn get_triposr_model_status(app: tauri::AppHandle) -> TripoSrStatus {
    let directory = triposr_directory(&app);
    match find_triposr_python(&directory) {
        Ok((python, _)) => TripoSrStatus {
            available: true,
            triposr_dir: directory.to_string_lossy().into_owned(),
            python,
            message: "TripoSR source and inference dependencies are ready. Pretrained weights may download on first use.".into(),
        },
        Err(message) => TripoSrStatus {
            available: false,
            triposr_dir: directory.to_string_lossy().into_owned(),
            python: String::new(),
            message,
        },
    }
}

#[tauri::command]
fn generate_neural_obj(
    app: tauri::AppHandle,
    state: State<'_, WorkerState>,
    prompt: String,
    resolution: Option<usize>,
    request_id: Option<String>,
    reference_images: Option<Vec<String>>,
    device: Option<String>,
) -> Result<GenerationResult, String> {
    let references = reference_images.unwrap_or_default();
    let use_triposr = !references.is_empty();
    if !use_triposr && prompt.trim().is_empty() {
        return Err("Prompt cannot be empty.".into());
    }
    if references.len() > 1 {
        return Err("TripoSR reconstruction accepts one reference image at a time.".into());
    }
    if references
        .first()
        .map_or(false, |image| image.len() > 17 * 1024 * 1024)
    {
        return Err("Reference image exceeds the 12 MB upload limit.".into());
    }
    let resolution = if use_triposr {
        resolution.unwrap_or(128).clamp(64, 256)
    } else {
        resolution.unwrap_or(64).clamp(24, 160)
    };
    let request_id = request_id.unwrap_or_else(|| {
        format!(
            "titan-{}",
            SystemTime::now()
                .duration_since(UNIX_EPOCH)
                .unwrap_or_default()
                .as_millis()
        )
    });
    let device = device.unwrap_or_else(|| "auto".into());
    if !matches!(device.as_str(), "auto" | "cpu" | "cuda") {
        return Err("Device must be auto, cpu or cuda.".into());
    }
    {
        let active = state
            .active
            .lock()
            .map_err(|_| "Worker state is unavailable.".to_string())?;
        if active.is_some() {
            return Err("TITAN is already processing a generation request.".into());
        }
        state.cancelled.store(false, Ordering::SeqCst);
    }
    let model_dir = select_model_directory(&app);
    let script = model_dir.join("service.py");
    let checkpoint = model_dir.join("checkpoints").join("titan_neural_field.pt");
    if !script.exists() {
        return Err(format!(
            "TITAN Python service was not found at {}.",
            script.display()
        ));
    }
    if !use_triposr && !checkpoint.exists() {
        return Err(format!("Neural generation needs a trained checkpoint. From the project root, activate ai-model\\.venv and run `python ai-model\\train.py --epochs 2 --samples 256 --points 128 --batch 2 --device cpu` to create a test checkpoint. Expected file: {}. You can use Generate with TITAN Forge while training.", checkpoint.display()));
    }
    let triposr_dir = if use_triposr {
        Some(triposr_directory(&app))
    } else {
        None
    };
    let stamp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis();
    let output =
        std::env::temp_dir().join(format!("titan-neural-{}-{stamp}.obj", std::process::id()));
    let (python, prefix) = if let Some(directory) = &triposr_dir {
        find_triposr_python(directory)?
    } else {
        let mut last_launch_error = String::new();
        let mut selected_python: Option<(String, Vec<String>)> = None;
        for (python, prefix) in python_candidates() {
            match Command::new(&python)
                .args(&prefix)
                .args(["-c", "import torch, numpy, skimage"])
                .current_dir(&model_dir)
                .output()
            {
                Ok(result) if result.status.success() => {
                    selected_python = Some((python, prefix));
                    break;
                }
                Ok(result) => {
                    last_launch_error = format!(
                        "{python}: required packages unavailable: {}",
                        String::from_utf8_lossy(&result.stderr).trim()
                    )
                }
                Err(error) => last_launch_error = format!("{python}: {error}"),
            }
        }
        selected_python.ok_or_else(|| format!("No Python interpreter with PyTorch, NumPy and scikit-image was found ({last_launch_error}). Activate ai-model\\.venv, install ai-model/requirements.txt, or set TITAN_PYTHON."))?
    };
    let request = if let Some(directory) = &triposr_dir {
        serde_json::json!({"protocol":1,"request_id":request_id,"operation":"generate_triposr","reference_images":references,"resolution":resolution,"device":device,"triposr_dir":directory,"output_path":output})
    } else {
        serde_json::json!({"protocol":1,"request_id":request_id,"operation":"generate_text","prompt":prompt,"resolution":resolution,"device":device,"checkpoint":checkpoint,"output_path":output})
    };
    let mut child = Command::new(&python)
        .args(prefix)
        .arg(&script)
        .current_dir(&model_dir)
        .env("PYTHONUNBUFFERED", "1")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("Could not launch Python '{python}': {error}"))?;
    let stdout = child
        .stdout
        .take()
        .ok_or_else(|| "Could not capture worker output.".to_string())?;
    let stderr = child
        .stderr
        .take()
        .ok_or_else(|| "Could not capture worker diagnostics.".to_string())?;
    let stdin = child
        .stdin
        .take()
        .ok_or_else(|| "Could not send request to Python worker.".to_string())?;
    {
        let mut active = state
            .active
            .lock()
            .map_err(|_| "Worker state is unavailable.".to_string())?;
        *active = Some(child);
    }
    let (sender, receiver) = mpsc::channel::<(bool, String)>();
    let output_sender = sender.clone();
    thread::spawn(move || {
        for line in BufReader::new(stdout).lines() {
            match line {
                Ok(line) => {
                    let _ = output_sender.send((true, line));
                }
                Err(error) => {
                    let _ =
                        output_sender.send((false, format!("Worker output read failed: {error}")));
                    break;
                }
            }
        }
    });
    thread::spawn(move || {
        let mut reader = BufReader::new(stderr);
        let mut text = String::new();
        if reader.read_to_string(&mut text).is_ok() && !text.is_empty() {
            let _ = sender.send((false, text));
        }
    });
    let mut stdin = stdin;
    writeln!(stdin, "{request}")
        .map_err(|error| format!("Could not send request to TITAN worker: {error}"))?;
    drop(stdin);
    let _ = app.emit(
        "titan://generation-progress",
        serde_json::json!({"request_id":request_id,"progress":0.0,"stage":"starting_worker"}),
    );
    let mut response: Option<serde_json::Value> = None;
    let mut diagnostics = String::new();
    let mut exited = false;
    loop {
        if state.cancelled.load(Ordering::SeqCst) {
            if let Ok(mut active) = state.active.lock() {
                if let Some(child) = active.as_mut() {
                    let _ = child.kill();
                }
            }
        }
        match receiver.recv_timeout(Duration::from_millis(100)) {
            Ok((true, line)) => match serde_json::from_str::<serde_json::Value>(&line) {
                Ok(message) if message.get("type").and_then(|v| v.as_str()) == Some("progress") => {
                    let _ = app.emit("titan://generation-progress", &message);
                }
                Ok(message) if message.get("type").and_then(|v| v.as_str()) == Some("result") => {
                    response = Some(message)
                }
                Ok(_) => {}
                Err(_) => diagnostics.push_str(&line),
            },
            Ok((false, text)) => diagnostics.push_str(&text),
            Err(mpsc::RecvTimeoutError::Disconnected) => break,
            Err(mpsc::RecvTimeoutError::Timeout) => {}
        }
        if !exited {
            let result = state
                .active
                .lock()
                .map_err(|_| "Worker state is unavailable.".to_string())?
                .as_mut()
                .map(Child::try_wait)
                .transpose()
                .map_err(|error| format!("Could not monitor Python worker: {error}"))?;
            exited = result.flatten().is_some();
        } else if response.is_some() {
            break;
        }
    }
    let status = state
        .active
        .lock()
        .map_err(|_| "Worker state is unavailable.".to_string())?
        .take()
        .and_then(|mut child| child.wait().ok());
    if state.cancelled.load(Ordering::SeqCst) {
        let _ = fs::remove_file(&output);
        return Err("Generation cancelled.".into());
    }
    let message = response.ok_or_else(|| {
        format!(
            "Python worker exited without a result. {}",
            diagnostics.trim()
        )
    })?;
    if !message
        .get("ok")
        .and_then(|value| value.as_bool())
        .unwrap_or(false)
    {
        let reason = message
            .get("error")
            .and_then(|value| value.as_str())
            .unwrap_or("Unknown Python worker error");
        let detail = message
            .get("traceback")
            .and_then(|value| value.as_str())
            .unwrap_or("");
        let _ = fs::remove_file(&output);
        return Err(format!("{reason} {detail}"));
    }
    if status.map_or(true, |status| !status.success()) {
        let _ = fs::remove_file(&output);
        return Err(format!("Python worker failed. {}", diagnostics.trim()));
    }
    let mesh = fs::read_to_string(&output).map_err(|error| {
        format!("Worker completed but its OBJ output could not be read: {error}")
    })?;
    let _ = fs::remove_file(&output);
    Ok(GenerationResult {
        request_id,
        format: "obj".into(),
        mesh,
        vertices: message
            .get("vertices")
            .and_then(|value| value.as_u64())
            .unwrap_or(0) as usize,
        faces: message
            .get("faces")
            .and_then(|value| value.as_u64())
            .unwrap_or(0) as usize,
        backend: message
            .get("backend")
            .and_then(|value| value.as_str())
            .unwrap_or("unknown")
            .to_string(),
    })
}

#[tauri::command]
fn get_neural_model_status(app: tauri::AppHandle) -> NeuralModelStatus {
    let checkpoint = select_model_directory(&app)
        .join("checkpoints")
        .join("titan_neural_field.pt");
    NeuralModelStatus {
        available: checkpoint.is_file(),
        checkpoint_path: checkpoint.to_string_lossy().into_owned(),
    }
}

#[tauri::command]
fn cancel_generation(state: State<'_, WorkerState>) -> Result<bool, String> {
    state.cancelled.store(true, Ordering::SeqCst);
    let mut active = state
        .active
        .lock()
        .map_err(|_| "Worker state is unavailable.".to_string())?;
    if let Some(child) = active.as_mut() {
        child
            .kill()
            .map_err(|error| format!("Could not cancel Python worker: {error}"))?;
        Ok(true)
    } else {
        Ok(false)
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .manage(WorkerState::default())
        .invoke_handler(tauri::generate_handler![
            generate_neural_obj,
            get_neural_model_status,
            get_triposr_model_status,
            cancel_generation
        ])
        .run(tauri::generate_context!())
        .expect("TITAN failed to start");
}
