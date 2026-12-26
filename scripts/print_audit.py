"""Generic printability checks for FDM meshes.

The audit is deliberately advisory: it reports measured geometry and a pass/fail
summary, while slicer-specific validation remains the final print gate.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
from scipy.spatial import cKDTree
import trimesh

DEFAULT_BED_MM = (250.0, 250.0, 250.0)
BED_TOLERANCE_MM = 0.05
MIN_CONTACT_RATIO = 0.06
MIN_UNSUPPORTED_AREA_MM2 = 15.0


def audit_mesh(mesh: trimesh.Trimesh, bed: tuple[float, float, float] = DEFAULT_BED_MM,
               overhang_limit: float = 45.0) -> dict[str, Any]:
    """Measure a mesh's bed contact, stability and unsupported downward faces."""
    corners = np.asarray(mesh.triangles, dtype=float)
    low, high = np.asarray(mesh.bounds[0]), np.asarray(mesh.bounds[1])
    extents = high - low
    normals = np.asarray(mesh.face_normals)
    areas = np.asarray(mesh.area_faces)
    on_bed = bool(np.allclose(low[2], 0.0, atol=BED_TOLERANCE_MM)) and bool(
        np.any(corners[:, :, 2].max(axis=1) <= low[2] + BED_TOLERANCE_MM))
    bed_faces = corners[:, :, 2].max(axis=1) <= low[2] + BED_TOLERANCE_MM
    contact_area = float(areas[bed_faces].sum()) if on_bed else 0.0
    downward_projection = float((areas * np.maximum(-normals[:, 2], 0.0)).sum())
    stable = on_bed and contact_area >= MIN_CONTACT_RATIO * downward_projection
    unsupported = (normals[:, 2] < 0.0) & (np.degrees(
        np.arccos(np.clip(np.abs(normals[:, 2]), 0.0, 1.0))) < 90.0 - overhang_limit)
    if on_bed:
        unsupported &= ~bed_faces
    unsupported_area = float(areas[unsupported].sum())
    fits = bool(extents[2] <= bed[2] and ((extents[0] <= bed[0] and extents[1] <= bed[1])
              or (extents[1] <= bed[0] and extents[0] <= bed[1])))
    checks = {
        "closed": bool(mesh.is_watertight),
        "fits_bed": fits,
        "bed_contact": on_bed,
        "stable": stable,
        "supported": unsupported_area <= MIN_UNSUPPORTED_AREA_MM2,
    }
    return {
        "status": "pass" if all(checks.values()) else "review",
        "checks": checks,
        "extents_mm": [round(float(value), 3) for value in extents],
        "bed_contact_area_mm2": round(contact_area, 3),
        "stability_ratio": round(contact_area / downward_projection, 4) if downward_projection else 0.0,
        "unsupported_area_mm2": round(unsupported_area, 3),
    }


def audit_path(path: str | Path) -> dict[str, Any]:
    """Load a single STL/3MF mesh and audit its geometry."""
    mesh = trimesh.load(Path(path), force="mesh")
    if not isinstance(mesh, trimesh.Trimesh):
        raise ValueError(f"Not a single mesh: {path}")
    return audit_mesh(mesh)


DIRECTIONS = (("+x", (1.0, 0.0, 0.0)), ("-x", (-1.0, 0.0, 0.0)),
              ("+y", (0.0, 1.0, 0.0)), ("-y", (0.0, -1.0, 0.0)),
              ("+z", (0.0, 0.0, 1.0)), ("-z", (0.0, 0.0, -1.0)))


def _overlap_mm3(one: trimesh.Trimesh, other: trimesh.Trimesh) -> float:
    low = np.maximum(one.bounds[0], other.bounds[0])
    high = np.minimum(one.bounds[1], other.bounds[1])
    if not bool((high - low > 0.0).all()):
        return 0.0
    common = trimesh.boolean.intersection([one, other], engine="manifold")
    return max(0.0, float(abs(common.volume)))


def _clearance_mm(one: trimesh.Trimesh, other: trimesh.Trimesh) -> float:
    if not len(one.vertices) or not len(other.vertices):
        return float("inf")
    return float(cKDTree(other.vertices).query(one.vertices, k=1)[0].min())


def _extraction_direction(one: trimesh.Trimesh, other: trimesh.Trimesh,
                          samples: int) -> str | None:
    """Find a cardinal translation that does not collide with the fixed part."""
    own = np.asarray(one.bounds[1] - one.bounds[0])
    its = np.asarray(other.bounds[1] - other.bounds[0])
    travel = 1.25 * float(np.linalg.norm(own + its)) + 1.0
    for name, direction in DIRECTIONS:
        moved = one.copy()
        clear = True
        for amount in np.linspace(0.0, travel, samples)[1:]:
            probe = moved.copy()
            probe.apply_translation(np.asarray(direction) * amount)
            if _overlap_mm3(probe, other) > 1e-3:
                clear = False
                break
        if clear:
            return name
    return None


def audit_assembly(parts: list[tuple[str, trimesh.Trimesh]], samples: int = 13) -> dict[str, Any]:
    """Audit pairwise collisions, approximate clearance and extraction paths."""
    if len(parts) < 2:
        raise ValueError("Assembly audit needs at least two parts")
    if samples < 3:
        raise ValueError("samples must be at least 3")
    pairs = []
    for first_index, (first_name, first) in enumerate(parts):
        for second_index, (second_name, second) in enumerate(parts[first_index + 1:], first_index + 1):
            overlap = _overlap_mm3(first, second)
            collision_free = overlap <= 1e-3
            direction = (_extraction_direction(parts[second_index][1], parts[first_index][1], samples)
                         if collision_free else None)
            pairs.append({
                "parts": [first_name, second_name],
                "overlap_mm3": round(overlap, 3),
                "clearance_mm": round(_clearance_mm(first, second), 3),
                "collision_free": collision_free,
                "extraction_direction": direction,
            })
    return {"status": "pass" if all(pair["collision_free"] for pair in pairs) else "review",
            "checks": {"no_collisions": all(pair["collision_free"] for pair in pairs)},
            "pairs": pairs}


def audit_assembly_paths(paths: list[str], samples: int = 13) -> dict[str, Any]:
    """Load named mesh files and audit them as an assembled mechanism."""
    parts = []
    for value in paths:
        mesh_path = Path(value)
        mesh = trimesh.load(mesh_path, force="mesh")
        if not isinstance(mesh, trimesh.Trimesh):
            raise ValueError(f"Not a single mesh: {mesh_path}")
        parts.append((mesh_path.stem, mesh))
    return audit_assembly(parts, samples)
