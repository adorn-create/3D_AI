"""Validated text-conditioned SDF inference helpers used by CLI and worker."""
from __future__ import annotations

from pathlib import Path
from typing import Callable

import numpy as np
import torch
from scipy.ndimage import gaussian_filter, label
from model import TitanNeuralField, encode_prompt

Progress = Callable[[float, str], None]


def generate_mesh(prompt: str, resolution: int, checkpoint_path: Path, output_path: Path,
				  requested_device: str = "auto", progress: Progress | None = None) -> tuple[int, int, str]:
	if not prompt.strip():
		raise ValueError("Prompt cannot be empty.")
	if not 24 <= resolution <= 160:
		raise ValueError("Resolution must be between 24 and 160.")
	if not checkpoint_path.is_file():
		raise FileNotFoundError(f"Trained checkpoint not found: {checkpoint_path}")
	if requested_device not in {"auto", "cpu", "cuda"}:
		raise ValueError("Device must be auto, cpu or cuda.")
	if requested_device == "cuda" and not torch.cuda.is_available():
		raise RuntimeError("GPU inference requested, but the installed PyTorch backend reports no CUDA-compatible device. ROCm builds expose AMD devices through this same PyTorch interface.")
	use_gpu = torch.cuda.is_available() and requested_device != "cpu"
	device = torch.device("cuda" if use_gpu else "cpu")
	if progress:
		progress(0.1, "loading_checkpoint")
	try:
		checkpoint = torch.load(checkpoint_path, map_location=device, weights_only=True)
	except TypeError:
		checkpoint = torch.load(checkpoint_path, map_location=device)
	if not isinstance(checkpoint, dict) or "state_dict" not in checkpoint:
		raise ValueError("Checkpoint is invalid or missing state_dict.")
	model = TitanNeuralField().to(device)
	model.load_state_dict(checkpoint["state_dict"])
	model.eval()
	axis = torch.linspace(-1, 1, resolution, device=device)
	grid = torch.stack(torch.meshgrid(axis, axis, axis, indexing="ij"), dim=-1).reshape(1, -1, 3)
	text = encode_prompt(prompt).to(device).unsqueeze(0)
	chunks = list(grid.split(32768, dim=1))
	values = []
	with torch.inference_mode():
		for index, chunk in enumerate(chunks):
			values.append(model(chunk, text).squeeze(0).float().cpu())
			if progress:
				progress(0.15 + 0.65 * (index + 1) / len(chunks), "sampling_sdf")
	volume = torch.cat(values).numpy().reshape(resolution, resolution, resolution)
	low, high = float(volume.min()), float(volume.max())
	if not (low <= 0.0 <= high):
		raise ValueError(f"No closed surface found (SDF range {low:.3f} to {high:.3f}). Try a supported shape prompt or train longer.")
	if progress:
		progress(0.82, "denoising_field")
	volume = gaussian_filter(volume, sigma=max(0.8, min(1.5, resolution / 64 * 1.2)), mode="nearest")
	inside_labels, component_count = label(volume < 0.0)
	if component_count:
		component_sizes = np.bincount(inside_labels.ravel())
		minimum_component_size = max(8, int(resolution ** 3 * 0.0001))
		small_components = np.flatnonzero((component_sizes < minimum_component_size) & (np.arange(len(component_sizes)) > 0))
		if len(small_components):
			noise = np.isin(inside_labels, small_components)
			volume[noise] = np.abs(volume[noise]) + 1.0 / (resolution - 1)
	if not (float(volume.min()) <= 0.0 <= float(volume.max())):
		raise ValueError("Surface cleanup removed the predicted shape. Try a supported prompt or a higher-quality checkpoint.")
	if progress:
		progress(0.84, "extracting_surface")
	try:
		from skimage.measure import marching_cubes
	except ImportError as exc:
		raise RuntimeError("Missing scikit-image. Install ai-model/requirements.txt.") from exc
	vertices, faces, _, _ = marching_cubes(volume, level=0.0)
	vertices = vertices / (resolution - 1) * 2 - 1
	if not len(vertices) or not len(faces):
		raise ValueError("Surface extraction produced an empty mesh.")
	output_path.parent.mkdir(parents=True, exist_ok=True)
	with output_path.open("w", encoding="utf-8", newline="\n") as output:
		output.write("# TITAN Neural SDF v0.2\n")
		for x, y, z in vertices:
			output.write(f"v {x:.6f} {y:.6f} {z:.6f}\n")
		for a, b, c in faces + 1:
			output.write(f"f {a} {b} {c}\n")
	if progress:
		progress(1.0, "complete")
	backend = "ROCm" if use_gpu and getattr(torch.version, "hip", None) else "CUDA" if use_gpu else "CPU"
	return len(vertices), len(faces), backend
