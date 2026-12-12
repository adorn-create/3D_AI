"""One-request TITAN inference worker using a versioned JSON-line protocol."""
from __future__ import annotations

import base64
import json
import os
import sys
import traceback
from pathlib import Path


def emit(payload: dict) -> None:
	print(json.dumps(payload, separators=(",", ":")), flush=True)


def generate_triposr(request: dict, request_id: str) -> dict:
	images = request.get("reference_images")
	if not isinstance(images, list) or len(images) != 1 or not isinstance(images[0], str):
		raise ValueError("TripoSR requires exactly one reference image.")
	if len(images[0]) > 17 * 1024 * 1024:
		raise ValueError("Reference image exceeds the 12 MB upload limit.")
	prefix, separator, encoded = images[0].partition(",")
	formats = {"data:image/png;base64": "PNG", "data:image/jpeg;base64": "JPEG", "data:image/webp;base64": "WEBP"}
	if not separator or prefix.lower() not in formats:
		raise ValueError("Use a PNG, JPEG or WebP reference image.")
	try:
		image_bytes = base64.b64decode(encoded, validate=True)
	except ValueError as exc:
		raise ValueError("Reference image data is not valid base64.") from exc
	if not image_bytes or len(image_bytes) > 12 * 1024 * 1024:
		raise ValueError("Reference image must be smaller than 12 MB.")

	resolution = int(request.get("resolution", 128))
	if not 64 <= resolution <= 256:
		raise ValueError("TripoSR resolution must be between 64 and 256.")
	output_value = request.get("output_path")
	if not isinstance(output_value, str) or not output_value.strip() or Path(output_value).suffix.lower() != ".obj":
		raise ValueError("A valid OBJ output_path is required.")
	output = Path(output_value).resolve()
	triposr_dir_value = request.get("triposr_dir")
	if not isinstance(triposr_dir_value, str) or not triposr_dir_value.strip():
		raise ValueError("TripoSR checkout path is not configured.")
	triposr_dir = Path(triposr_dir_value).resolve()
	if not (triposr_dir / "run.py").is_file() or not (triposr_dir / "tsr" / "system.py").is_file():
		raise ValueError(f"TripoSR source files were not found in {triposr_dir}.")

	os.environ.setdefault("HF_HOME", str(triposr_dir / ".cache" / "huggingface"))
	os.environ.setdefault("U2NET_HOME", str(triposr_dir / ".cache" / "u2net"))

	from io import BytesIO
	from PIL import Image
	import numpy as np
	import rembg
	import torch

	if triposr_dir.as_posix() not in sys.path:
		sys.path.insert(0, str(triposr_dir))
	from tsr.system import TSR
	from tsr.utils import remove_background, resize_foreground

	device = str(request.get("device", "auto"))
	if device not in ("auto", "cpu", "cuda"):
		raise ValueError("Device must be auto, cpu or cuda.")
	if device == "cuda" and not torch.cuda.is_available():
		raise RuntimeError("CUDA was requested but no CUDA-compatible PyTorch device is available.")
	active_device = "cuda:0" if device in ("auto", "cuda") and torch.cuda.is_available() else "cpu"
	with Image.open(BytesIO(image_bytes)) as source:
		if source.format != formats[prefix.lower()]:
			raise ValueError("Image bytes do not match the declared image format.")

		if source.width > 8192 or source.height > 8192 or source.width * source.height > 32_000_000:
			raise ValueError("Reference image dimensions must be at most 8192px and 32 megapixels.")
		image = source.convert("RGB")

	progress = lambda value, stage: emit({"type": "progress", "protocol": 1,
		"request_id": request_id, "progress": value, "stage": stage})

	progress(0.08, "loading_pretrained_triposr")
	model = TSR.from_pretrained("stabilityai/TripoSR", config_name="config.yaml", weight_name="model.ckpt")
	model.renderer.set_chunk_size(8192)
	model.to(active_device)
	progress(0.35, "preprocessing_reference_image")
	rembg_session = rembg.new_session()
	image = remove_background(image, rembg_session)
	image = resize_foreground(image, 0.85)
	image_array = np.array(image).astype(np.float32) / 255.0
	image_array = image_array[:, :, :3] * image_array[:, :, 3:4] + (1 - image_array[:, :, 3:4]) * 0.5
	image = Image.fromarray((image_array * 255.0).astype(np.uint8))
	progress(0.55, "reconstructing_3d_shape")
	with torch.no_grad():
		scene_codes = model([image], device=active_device)
	progress(0.82, "extracting_low_poly_mesh")
	mesh = model.extract_mesh(scene_codes, True, resolution=resolution)[0]
	output.parent.mkdir(parents=True, exist_ok=True)
	mesh.export(str(output))
	return {"path": str(output), "vertices": len(mesh.vertices), "faces": len(mesh.faces),
		"backend": f"TripoSR · {active_device} · {resolution}³"}


def main() -> int:
	request_id = ""
	try:
		raw = sys.stdin.readline()
		if not raw:
			raise ValueError("Missing generation request on stdin.")
		request = json.loads(raw)
		if not isinstance(request, dict):
			raise ValueError("Generation request must be a JSON object.")
		if request.get("protocol") != 1:
			raise ValueError("Unsupported TITAN worker protocol version.")
		request_id = str(request.get("request_id", ""))
		if not request_id:
			raise ValueError("request_id is required.")
		operation = request.get("operation")
		if operation == "health":
			model_dir = Path(__file__).resolve().parent
			checkpoint = model_dir / "checkpoints" / "titan_neural_field.pt"
			emit({"type": "result", "protocol": 1, "request_id": request_id, "ok": True,
				  "service": "titan-python-worker", "checkpoint_available": checkpoint.is_file()})
			return 0
		if operation == "generate_triposr":
			result = generate_triposr(request, request_id)
			emit({"type": "result", "protocol": 1, "request_id": request_id, "ok": True,
				  "format": "obj", **result})
			return 0
		if operation != "generate_text":
			raise ValueError(f"Unsupported operation: {operation!r}.")
		prompt = request.get("prompt")
		if not isinstance(prompt, str) or not prompt.strip():
			raise ValueError("prompt must be a non-empty string.")
		references = request.get("reference_images", [])
		if references:
			raise ValueError("The TITAN SDF checkpoint is text-conditioned only; use the TripoSR image operation for image input.")
		resolution = int(request.get("resolution", 64))
		if not 24 <= resolution <= 160:
			raise ValueError("resolution must be between 24 and 160.")
		output_value = request.get("output_path")
		if not isinstance(output_value, str) or not output_value.strip():
			raise ValueError("output_path is required.")
		output = Path(output_value).resolve()
		checkpoint = Path(str(request.get("checkpoint", Path(__file__).resolve().parent / "checkpoints" / "titan_neural_field.pt"))).resolve()
		device = str(request.get("device", "auto"))

		from inference import generate_mesh
		emit({"type": "progress", "protocol": 1, "request_id": request_id, "progress": 0.05, "stage": "loading_model"})
		result = generate_mesh(prompt, resolution, checkpoint, output, device,
							   lambda value, stage: emit({"type": "progress", "protocol": 1,
														 "request_id": request_id, "progress": value,
														 "stage": stage}))
		emit({"type": "result", "protocol": 1, "request_id": request_id, "ok": True,
			  "format": "obj", "path": str(output), "vertices": result[0], "faces": result[1],
			  "backend": result[2]})
		return 0
	except Exception as exc:
		emit({"type": "result", "protocol": 1, "request_id": request_id, "ok": False,
			  "error": str(exc), "traceback": traceback.format_exc(limit=4)})
		return 1


if __name__ == "__main__":
	raise SystemExit(main())
