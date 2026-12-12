"""Train TITAN's text-conditioned SDF model on generated shape families."""
import argparse
import json
import os
from pathlib import Path
import torch
from torch.utils.data import DataLoader, random_split
from model import TitanNeuralField
from dataset import SyntheticShapes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--epochs", type=int, default=24)
    ap.add_argument("--samples", type=int, default=16000)
    ap.add_argument("--points", type=int, default=768)
    ap.add_argument("--batch", type=int, default=8)
    ap.add_argument("--lr", type=float, default=2e-4)
    model_dir = Path(__file__).resolve().parent
    ap.add_argument("--out", default=str(model_dir / "checkpoints" / "titan_neural_field.pt"))
    ap.add_argument("--metrics", default=str(model_dir / "checkpoints" / "training_metrics.jsonl"))
    ap.add_argument("--validation-samples", type=int, default=1024)
    ap.add_argument("--resume", action="store_true", help="Resume model and optimizer state from --out")
    ap.add_argument("--device", choices=["auto", "cpu", "cuda"], default="auto")
    args = ap.parse_args()
    if args.device == "cuda" and not torch.cuda.is_available():
        raise SystemExit("CUDA was requested but is not available.")
    device = torch.device("cuda" if args.device == "cuda" or (args.device == "auto" and torch.cuda.is_available()) else "cpu")
    dataset = SyntheticShapes(args.samples, args.points)
    validation_count = min(max(1, args.validation_samples), max(1, args.samples // 5))
    training_count = args.samples - validation_count
    if training_count < 1:
        raise SystemExit("samples must leave at least one training sample after validation split")
    training_data, validation_data = random_split(dataset, [training_count, validation_count], generator=torch.Generator().manual_seed(42))
    loader = DataLoader(training_data, batch_size=args.batch, shuffle=True, num_workers=0, pin_memory=device.type == "cuda")
    validation_loader = DataLoader(validation_data, batch_size=args.batch, shuffle=False, num_workers=0, pin_memory=device.type == "cuda")
    model = TitanNeuralField().to(device)
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-5)
    scheduler = torch.optim.lr_scheduler.CosineAnnealingLR(optimizer, T_max=max(1, args.epochs))
    scaler = torch.amp.GradScaler("cuda", enabled=device.type == "cuda")
    start_epoch = 0
    if args.resume and not os.path.isfile(args.out):
        raise SystemExit(f"Cannot resume: checkpoint not found at {args.out}")
    if args.resume:
        checkpoint = torch.load(args.out, map_location=device, weights_only=False)
        model.load_state_dict(checkpoint["state_dict"])
        if "optimizer" in checkpoint:
            optimizer.load_state_dict(checkpoint["optimizer"])
        if "scheduler" in checkpoint:
            scheduler.load_state_dict(checkpoint["scheduler"])
        if "scaler" in checkpoint:
            scaler.load_state_dict(checkpoint["scaler"])
        start_epoch = int(checkpoint.get("epoch", 0))
        print(f"resuming from epoch {start_epoch}", flush=True)
    os.makedirs(os.path.dirname(args.out) or ".", exist_ok=True)
    os.makedirs(os.path.dirname(args.metrics) or ".", exist_ok=True)
    for epoch in range(start_epoch, args.epochs):
        model.train(); total = 0.0
        for xyz, text, target in loader:
            xyz, text, target = xyz.to(device), text.to(device), target.to(device)
            optimizer.zero_grad(set_to_none=True)
            with torch.autocast(device_type=device.type, dtype=torch.float16, enabled=device.type == "cuda"):
                prediction = model(xyz, text)
                weights = 1.0 + 4.0 * torch.exp(-target.abs() * 18.0)
                loss = (torch.nn.functional.smooth_l1_loss(prediction, target, reduction="none") * weights).mean()
            scaler.scale(loss).backward()
            scaler.unscale_(optimizer)
            torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
            scaler.step(optimizer); scaler.update()
            total += float(loss.detach())
        scheduler.step()
        train_loss = total / max(1, len(loader))
        model.eval(); validation_total = 0.0
        with torch.inference_mode():
            for xyz, text, target in validation_loader:
                prediction = model(xyz.to(device), text.to(device))
                validation_total += float(torch.nn.functional.smooth_l1_loss(prediction, target.to(device)))
        validation_loss = validation_total / max(1, len(validation_loader))
        record = {"epoch": epoch + 1, "epochs": args.epochs, "train_loss": train_loss,
                  "validation_loss": validation_loss, "learning_rate": optimizer.param_groups[0]["lr"]}
        with open(args.metrics, "a", encoding="utf-8") as metrics:
            metrics.write(json.dumps(record) + "\n")
        checkpoint = {"state_dict": model.state_dict(), "optimizer": optimizer.state_dict(),
                      "scheduler": scheduler.state_dict(), "scaler": scaler.state_dict(),
                      "epoch": epoch + 1, "version": "titan-sdf-0.3", "vocab": 512}
        temporary = args.out + ".tmp"
        torch.save(checkpoint, temporary)
        os.replace(temporary, args.out)
        print(f"epoch {epoch + 1}/{args.epochs} train_loss={train_loss:.5f} validation_loss={validation_loss:.5f}", flush=True)
    print("saved:", args.out)


if __name__ == "__main__":
    main()
