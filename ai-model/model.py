"""TITAN Neural Field v0.2: text-conditioned signed-distance field.

This is a compact research model trained from synthetic SDF examples. It is not
pretrained and is not a replacement for a large text-to-3D foundation model.
"""
from __future__ import annotations
import torch
from torch import nn

VOCAB = 512


def encode_prompt(text: str) -> torch.Tensor:
    """Deterministic hashed word + character n-gram vector (no network required)."""
    v = torch.zeros(VOCAB, dtype=torch.float32)
    words = text.lower().replace("-", " ").replace("_", " ").split()
    tokens = list(words)
    for word in words:
        padded = f"^{word}$"
        tokens.extend(padded[i:i + 3] for i in range(max(0, len(padded) - 2)))
    for token in tokens:
        h = 2166136261
        for ch in token:
            h = ((h ^ ord(ch)) * 16777619) & 0xFFFFFFFF
        v[h % VOCAB] += 1.0
    return v / v.norm(p=2).clamp_min(1e-6)


class FourierFeatures(nn.Module):
    def __init__(self, bands: int = 6):
        super().__init__()
        self.register_buffer("frequencies", (2.0 ** torch.arange(bands)) * torch.pi)

    def forward(self, xyz: torch.Tensor) -> torch.Tensor:
        phase = xyz.unsqueeze(-1) * self.frequencies
        return torch.cat([xyz, torch.sin(phase).flatten(-2), torch.cos(phase).flatten(-2)], dim=-1)


class FiLMResidual(nn.Module):
    def __init__(self, width: int, cond_dim: int):
        super().__init__()
        self.norm = nn.LayerNorm(width)
        self.fc1 = nn.Linear(width, width)
        self.fc2 = nn.Linear(width, width)
        self.modulation = nn.Linear(cond_dim, width * 2)
        self.act = nn.SiLU()

    def forward(self, x: torch.Tensor, condition: torch.Tensor) -> torch.Tensor:
        scale, shift = self.modulation(condition).chunk(2, dim=-1)
        h = self.norm(x) * (1.0 + scale.unsqueeze(1)) + shift.unsqueeze(1)
        h = self.fc2(self.act(self.fc1(h)))
        return x + h * 0.5


class TitanNeuralField(nn.Module):
    """Prompt-conditioned SDF network; negative values are inside the surface."""
    def __init__(self, text_dim: int = VOCAB, hidden: int = 256, bands: int = 6):
        super().__init__()
        self.position = FourierFeatures(bands)
        self.text_encoder = nn.Sequential(
            nn.Linear(text_dim, hidden), nn.SiLU(),
            nn.Linear(hidden, hidden), nn.SiLU(),
            nn.Linear(hidden, hidden),
        )
        self.input = nn.Linear(3 + 3 * bands * 2, hidden)
        self.blocks = nn.ModuleList([FiLMResidual(hidden, hidden) for _ in range(5)])
        self.output = nn.Sequential(nn.LayerNorm(hidden), nn.SiLU(), nn.Linear(hidden, 1))

    def forward(self, xyz: torch.Tensor, text_vec: torch.Tensor) -> torch.Tensor:
        condition = self.text_encoder(text_vec)
        h = self.input(self.position(xyz))
        for block in self.blocks:
            h = block(h, condition)
        return self.output(h).squeeze(-1)
