"""Procedurally sampled SDF training data with primitive and organic families."""
from __future__ import annotations
import math
import random
import torch
from torch.utils.data import Dataset
from model import encode_prompt

PROMPTS = [
    "smooth oval stone boulder", "rounded rectangular wooden crate",
    "tall stone cylinder tower", "metal torus ring", "short capsule shaped prop",
    "organic asymmetrical alien blob", "weathered irregular natural rock",
    "ancient stone arch doorway", "stylized branching tree with foliage",
]


def _ellipsoid(p, radii):
    q = p / radii
    k0 = torch.linalg.vector_norm(q, dim=-1)
    k1 = torch.linalg.vector_norm(q / radii, dim=-1).clamp_min(1e-6)
    return k0 * (k0 - 1.0) / k1


def _box(p, half):
    q = p.abs() - half
    return torch.linalg.vector_norm(torch.clamp(q, min=0), dim=-1) + torch.clamp(q.max(dim=-1).values, max=0)


def _capsule(p, a, b, radius):
    ab = b - a
    t = ((p - a) * ab).sum(-1) / (ab * ab).sum().clamp_min(1e-6)
    t = t.clamp(0, 1).unsqueeze(-1)
    return torch.linalg.vector_norm(p - (a + t * ab), dim=-1) - radius


def _smooth_min(a, b, k=0.16):
    h = torch.clamp(0.5 + 0.5 * (b - a) / k, 0, 1)
    return torch.lerp(b, a, h) - k * h * (1 - h)


def signed_distance(xyz, kind, dims, seed):
    x, y, z = xyz.unbind(-1)
    a, b, c = dims
    if kind == 0:
        return _ellipsoid(xyz, torch.tensor([a, b, c]))
    if kind == 1:
        return _box(xyz, torch.tensor([a, b, c]))
    if kind == 2:
        radial = torch.sqrt(x * x + z * z + 1e-9) - a
        return torch.maximum(radial, y.abs() - b)
    if kind == 3:
        q = torch.sqrt(x * x + z * z + 1e-9)
        return torch.sqrt((q - a) ** 2 + y ** 2) - c
    if kind == 4:
        return _capsule(xyz, torch.tensor([0., -b, 0.]), torch.tensor([0., b, 0.]), a)
    if kind == 5:
        # Smooth union of offset ellipsoids, with low-amplitude organic undulation.
        left = _ellipsoid(xyz - torch.tensor([-a * .48, .04, 0.]), torch.tensor([a * .72, b, c * .82]))
        right = _ellipsoid(xyz - torch.tensor([a * .42, -.08, .04]), torch.tensor([a * .68, b * .82, c]))
        back = _ellipsoid(xyz - torch.tensor([0., b * .42, -.12]), torch.tensor([a * .55, b * .68, c * .72]))
        base = _smooth_min(_smooth_min(left, right), back)
        ripple = (torch.sin(x * 8 + seed) * torch.sin(y * 6 - seed) * torch.cos(z * 7)) * .025
        return base + ripple
    if kind == 6:
        # Faceted but softened rock with a deterministic directional surface perturbation.
        radius = torch.linalg.vector_norm(xyz / torch.tensor([a, b, c]), dim=-1)
        ripple = (torch.sin(x * 5 + seed) * torch.sin(z * 6) + torch.cos(y * 7 - seed)) * .035
        return (radius - 1.0) * min(a, b, c) + ripple
    if kind == 7:
        outer = _box(xyz, torch.tensor([a, b, c]))
        inner = _box(xyz - torch.tensor([0., -b * .06, 0.]), torch.tensor([a * .48, b * .78, c * 1.25]))
        # Difference SDF: carve the doorway opening from the outer block.
        return torch.maximum(outer, -inner)
    # Tree: tapered trunk + three leaning branches + clustered canopy ellipsoids.
    trunk = _capsule(xyz, torch.tensor([0., -b, 0.]), torch.tensor([0., b * .45, 0.]), .11)
    result = trunk
    for i, (dx, dz) in enumerate([(-.42, .12), (.38, .18), (.04, -.42)]):
        branch = _capsule(xyz, torch.tensor([0., b * .05, 0.]), torch.tensor([dx, b * (.48 + .08 * i), dz]), .055)
        result = _smooth_min(result, branch, .07)
    for cx, cy, cz, rx, ry, rz in [(-.42, .55, .12, .48, .48, .44), (.4, .62, .18, .5, .52, .48), (.02, .82, -.35, .48, .48, .44)]:
        canopy = _ellipsoid(xyz - torch.tensor([cx, cy, cz]), torch.tensor([rx, ry, rz]))
        result = _smooth_min(result, canopy, .22)
    return result


class SyntheticShapes(Dataset):
    def __init__(self, samples=12000, points=768, seed=1234):
        self.samples, self.points, self.seed = samples, points, seed

    def __len__(self):
        return self.samples

    def __getitem__(self, idx):
        rng = random.Random(self.seed + idx * 7919)
        kind = rng.randrange(len(PROMPTS))
        dims = (rng.uniform(.48, .86), rng.uniform(.58, .98), rng.uniform(.48, .86))
        prompt = PROMPTS[kind]
        # Half uniform samples cover the volume; half concentrate near the surface.
        uniform_count = self.points // 2
        uniform = torch.rand(uniform_count, 3) * 2 - 1
        near = torch.randn(self.points - uniform_count, 3) * .38
        xyz = torch.cat([uniform, near.clamp(-1, 1)], dim=0)
        # Normalize tree geometry to the same [-1,1] coordinate domain.
        labels = signed_distance(xyz, kind, dims, rng.random()).clamp(-.5, .5)
        return xyz.float(), encode_prompt(prompt), labels.float()
