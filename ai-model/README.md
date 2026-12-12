# TITAN Neural Field v0.2

TITAN now has an experimental text-conditioned signed-distance field (SDF) model. The desktop app's **Generate with TITAN Neural AI** button invokes this model through a Tauri command, exports the predicted zero-level surface as OBJ, and loads it into the existing Three.js scene. **Generate with TITAN Forge** remains available as a procedural fallback.

## What the model does

- Fourier features encode 3D coordinates at multiple spatial frequencies.
- A hashed word/character n-gram prompt vector conditions residual MLP blocks through FiLM modulation.
- The network predicts a signed distance (negative inside, positive outside), rather than a binary occupancy logit.
- Training uses surface-weighted robust regression and mixed uniform/near-surface point sampling.
- Marching cubes converts the predicted zero level set into a triangle mesh.
- Synthetic training families include ellipsoids, rounded boxes, cylinders, torus forms, capsules, organic multi-lobed blobs, irregular rocks, arches, and stylized branching trees.

## Important limitations

This is a small research model, not a pretrained text-to-3D foundation model. Its training examples are generated analytic SDFs, not photogrammetry or a large licensed 3D asset corpus. The prompt encoder is a deterministic hashed n-gram baseline, not a language model. It learns a limited set of individual shape families and cannot reliably understand arbitrary object descriptions, complex semantics, fine textures, or photorealistic materials. Scene-scale prompts such as castles, cities, terrain, and vehicles are routed to TITAN Forge's procedural generator rather than being presented as neural results. Neural SDF output is smoothed and small disconnected artifacts are removed before mesh extraction, but results remain experimental and are not production-ready. The quick test checkpoint is only sufficient to verify the pipeline; train longer to improve basic shape quality.

## Windows setup

Use Python 3.11 or another version supported by your installed PyTorch build, plus Node.js LTS. From the project root:

```powershell
py -3 -m venv ai-model\.venv
.\ai-model\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r ai-model\requirements.txt
```

## Train a quick test checkpoint

From the project root (with the `ai-model\.venv` environment activated):

```powershell
python ai-model\train.py --epochs 2 --samples 256 --points 128 --batch 2 --device cpu
```

This writes `ai-model\checkpoints\titan_neural_field.pt`, the source checkpoint location detected by development builds. The app checks bundled model resources too, preferring whichever location contains a trained checkpoint.

This only verifies the pipeline; quality will be poor. A longer CPU experiment (also run from the project root):

```powershell
python ai-model\train.py --epochs 24 --samples 16000 --points 768 --batch 8 --device cpu
```

For the larger CPU training run you requested, use:

```powershell
python ai-model\train.py --epochs 100 --samples 32000 --points 768 --batch 8 --device cpu
```

This is a very large CPU workload (3.2 million training samples across epochs, each with 768 sampled 3D points). Expect it to take a long time; start with the quick test first and monitor CPU temperature and memory. A resumable checkpoint is written atomically after every epoch, with train/validation losses recorded in `checkpoints/training_metrics.jsonl`. Resume from the saved checkpoint with the same dataset settings and a higher total epoch count:

```powershell
python ai-model\train.py --epochs 100 --samples 32000 --points 768 --batch 8 --device cpu --resume
```

Training speed and memory use depend on your hardware. `--device auto` uses a CUDA-compatible PyTorch device when available and otherwise falls back to CPU. AMD acceleration depends on a compatible PyTorch ROCm installation and platform; it is not guaranteed by this project. The app looks for `ai-model/checkpoints/titan_neural_field.pt`.

## TripoSR image reconstruction

TITAN detects the adjacent `TripoSR` checkout at `..\\TripoSR` by default. Its `venv` must contain a platform-compatible PyTorch build and `torchmcubes`; from the TITAN project root, install the app's Python 3.13-compatible inference dependencies with `pip install --no-build-isolation -r ai-model\\triposr-inference-requirements.txt`. Set `TEMP` and `TMP` to a drive with sufficient free space if the system drive is low. The app's status panel checks the source and essential inference imports. Use `TITAN_TRIPOSR_DIR` and `TITAN_TRIPOSR_PYTHON` if the checkout or Python environment is elsewhere. The full upstream TripoSR requirements also include optional texture-baking/UI packages; `xatlas` needs a C++ compiler and is not required for TITAN's OBJ inference path.

In TITAN, select one PNG, JPEG or WebP reference image and click **Reconstruct with TripoSR**. The optional text prompt is only used to name the generated object; TripoSR is an image-conditioned reconstruction model, not text-to-3D. The low-poly detail profile controls marching-cubes extraction resolution (128, 192 or 256). Pretrained `stabilityai/TripoSR` weights are fetched from Hugging Face, and `rembg` may fetch its background-removal weights, on first use when not cached. A CUDA GPU is recommended; CPU fallback is supported but slower. Generation can be cancelled from the UI.

Tauri calls `ai-model/service.py` using a versioned JSON-lines protocol, reports progress, returns OBJ mesh metadata and displays inference failures. Image uploads are limited to one image and 12 MB. The source checkout and its Python dependencies are not copied into packaged installers; configure their paths on the target machine if needed.

## Run TITAN

From the project root:

```powershell
npm install
npm run tauri dev
```

For the optional TITAN SDF demo, the app still uses `TITAN_PYTHON` or the active Python environment and requires its own trained checkpoint. This is separate from TripoSR.

## Generate OBJ from the command line

From `ai-model`:

```powershell
python generate.py --checkpoint checkpoints/titan_neural_field.pt --prompt "smooth oval stone boulder" --resolution 64
```

Resolution may be set from 24 to 160. Higher values create denser meshes and require more time and memory.
