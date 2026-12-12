"""Run TITAN Neural Field inference and export the zero-level SDF as OBJ."""
import argparse
import torch
import numpy as np
from model import TitanNeuralField, encode_prompt


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--checkpoint", default="checkpoints/titan_neural_field.pt")
    ap.add_argument("--prompt", required=True)
    ap.add_argument("--resolution", type=int, default=64)
    ap.add_argument("--out", default="titan-neural-output.obj")
    ap.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    args = ap.parse_args()
    if not 24 <= args.resolution <= 160:
        raise SystemExit("resolution must be between 24 and 160")
    try:
        from skimage.measure import marching_cubes
    except ImportError as exc:
        raise SystemExit("Missing scikit-image. Install ai-model/requirements.txt first.") from exc
    if args.device == "cuda" and not torch.cuda.is_available():
        raise SystemExit("CUDA was requested but is not available.")
    device = torch.device("cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu")
    checkpoint = torch.load(args.checkpoint, map_location=device, weights_only=False)
    model = TitanNeuralField().to(device)
    model.load_state_dict(checkpoint["state_dict"])
    model.eval()
    n = args.resolution
    axis = torch.linspace(-1, 1, n, device=device)
    grid = torch.stack(torch.meshgrid(axis, axis, axis, indexing="ij"), dim=-1).reshape(1, -1, 3)
    text = encode_prompt(args.prompt).to(device).unsqueeze(0)
    values = []
    with torch.inference_mode():
        for chunk in grid.split(32768, dim=1):
            values.append(model(chunk, text).squeeze(0).float().cpu())
    volume = torch.cat(values).numpy().reshape(n, n, n)
    low, high = float(volume.min()), float(volume.max())
    if not (low <= 0.0 <= high):
        raise SystemExit(f"The model did not produce a closed surface for this prompt (SDF range {low:.3f} to {high:.3f}). Train longer or try a supported shape family.")
    verts, faces, _, _ = marching_cubes(volume, level=0.0)
    verts = verts / (n - 1) * 2 - 1
    with open(args.out, "w", encoding="utf-8") as out:
        out.write("# TITAN Neural SDF v0.2\n")
        for x, y, z in verts:
            out.write(f"v {x:.6f} {y:.6f} {z:.6f}\n")
        for a, b, c in faces + 1:
            out.write(f"f {a} {b} {c}\n")
    print(f"wrote {args.out} ({len(verts)} vertices, {len(faces)} faces)")


if __name__ == "__main__":
    main()
