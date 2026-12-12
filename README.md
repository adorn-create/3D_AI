# TITAN 3D AI Studio

This project preserves the existing React + Three.js + Tauri desktop application and adds a direct neural-inference route to its Generate workflow.

## Generation modes

- **Reconstruct with TripoSR** uses the neighboring `TripoSR` checkout to reconstruct an editable OBJ from one PNG, JPEG or WebP image using the pretrained Stability AI model. The first run may download pretrained weights from Hugging Face. Low-poly, balanced and high-detail profiles set mesh extraction resolution.
- **Generate low-poly scene** interprets prompts locally and builds editable procedural scenes from object parts. It recognizes architecture, cities, characters, creatures, furniture, vehicles, vegetation and landscapes; this is rule-based geometry generation, not neural text understanding. Low-poly, balanced and high-detail profiles are available, and character/creature parts support viewport idle, walk and fly motion presets.
- **Generate with TITAN Forge (procedural)** remains available explicitly for procedural object and scene generation.

The existing viewport, object inspector, project save/load, GLB export, and OBJ export remain in the app. Neural OBJ data is included in saved `.titan.json` project files.

## TripoSR setup

The app looks for the TripoSR checkout in `..\\TripoSR` relative to the project root. It uses that checkout's `venv` and checks the inference imports when the app starts. Install a platform-compatible PyTorch build and `torchmcubes` in that environment first. From the TITAN project root, install the smaller Python 3.13-compatible set needed by TITAN (it avoids TripoSR's optional `xatlas` mesh-texturing extension, which requires a C++ compiler):

```powershell
Set-Location ..\TripoSR
.\venv\Scripts\Activate.ps1
$env:TEMP = 'D:\Temp\TITAN-TripoSR-pip'
$env:TMP = $env:TEMP
New-Item -ItemType Directory -Force $env:TEMP | Out-Null
python -m pip install --no-build-isolation -r ..\TITAN_3D_AI_Studio\ai-model\triposr-inference-requirements.txt
```

TripoSR recommends a CUDA-compatible GPU (about 6 GB VRAM at its default 256 extraction resolution); the app falls back to CPU when CUDA is unavailable, which can be much slower. TripoSR downloads `stabilityai/TripoSR` pretrained weights and the `rembg` background-removal model on first inference if they are not cached, so that first run needs network access. By default, both caches are stored under the TripoSR checkout's ignored `.cache` directory; set `HF_HOME` or `U2NET_HOME` to override them. Set `TITAN_TRIPOSR_DIR` to the checkout path or `TITAN_TRIPOSR_PYTHON` to its Python executable if you keep the checkout/environment elsewhere.

## Experimental SDF model status

The separate TITAN checkpoint is trained from nine synthetic shape prompts. It uses Fourier coordinate features, a hashed prompt n-gram encoder, FiLM-conditioned residual MLP blocks, and an SDF regression objective. It is experimental, not a pretrained foundation model. Text prompts outside its training examples use procedural scene generation.

Text SDF inference and TripoSR image reconstruction are routed through `ai-model/service.py`, a versioned JSON-lines worker launched by Tauri. The backend reports progress, returns mesh metadata, supports cancellation, and surfaces worker failures. The TITAN SDF training script writes an atomic checkpoint and validation metrics each epoch; run `python ai-model\train.py --resume` from the project root to resume. Each worker handles one request; it is not a resident service. See [`ai-model/README.md`](ai-model/README.md) for setup and limitations.

## Windows prerequisites

- Node.js LTS
- Rust MSVC toolchain and Visual Studio C++ Build Tools (for Tauri desktop builds)
- Python 3.11

## Install and run

```powershell
py -3.11 -m venv ai-model\.venv
.\ai-model\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ai-model\requirements.txt
npm install
```

Train the local model from the project root (start with the quick test documented in `ai-model/README.md`, then increase training gradually). The checkpoint is written to `ai-model\checkpoints\titan_neural_field.pt`; development builds will discover it there. Then run:

```powershell
npm run tauri dev
```

Build a Windows installer:

```powershell
npm run tauri build
```

Tauri bundles the `ai-model` directory with the app. The trained checkpoint is created locally under `ai-model/checkpoints/` and should be kept with the project during development. For a packaged build, ensure the checkpoint exists before building so the bundled resource includes it.

## Export formats

GLB/glTF and OBJ are supported. FBX is not built in; convert GLB in Blender if needed.


## Engine Lab prototype

TITAN includes an illustrative V8/X24 Engine Lab. See [ENGINE_LAB_GUIDE.md](ENGINE_LAB_GUIDE.md) for prompts, simulation controls, fault scenarios, limitations and verification notes.
