"""Regression tests for analytical print-orientation checks."""

from __future__ import annotations

import sys
import unittest
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

import trimesh

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import mesh_tool  # noqa: E402


class PrintAuditTests(unittest.TestCase):
    def test_cube_on_bed_reports_stable_without_unsupported_area(self) -> None:
        cube = trimesh.creation.box((10.0, 10.0, 10.0))
        cube.apply_translation((0.0, 0.0, 5.0))

        from print_audit import audit_mesh
        report = audit_mesh(cube)

        self.assertEqual(report["status"], "pass")
        self.assertTrue(report["checks"]["closed"])
        self.assertTrue(report["checks"]["bed_contact"])
        self.assertTrue(report["checks"]["stable"])
        self.assertEqual(report["unsupported_area_mm2"], 0.0)

    def test_floating_mesh_requires_review(self) -> None:
        cube = trimesh.creation.box((10.0, 10.0, 10.0))
        cube.apply_translation((0.0, 0.0, 15.0))

        from print_audit import audit_mesh
        report = audit_mesh(cube)

        self.assertEqual(report["status"], "review")
        self.assertFalse(report["checks"]["bed_contact"])
        self.assertFalse(report["checks"]["stable"])
        self.assertFalse(report["checks"]["supported"])


class AssemblyAuditTests(unittest.TestCase):
    def test_overlapping_parts_are_rejected(self) -> None:
        first = trimesh.creation.box((10.0, 10.0, 10.0))
        second = trimesh.creation.box((10.0, 10.0, 10.0))
        second.apply_translation((5.0, 0.0, 0.0))

        from print_audit import audit_assembly
        report = audit_assembly([("base", first), ("insert", second)])

        self.assertEqual(report["status"], "review")
        pair = report["pairs"][0]
        self.assertGreater(pair["overlap_mm3"], 0.0)
        self.assertFalse(pair["collision_free"])

    def test_separated_parts_report_clearance_and_extraction_direction(self) -> None:
        first = trimesh.creation.box((10.0, 10.0, 10.0))
        second = trimesh.creation.box((10.0, 10.0, 10.0))
        second.apply_translation((10.3, 0.0, 0.0))

        from print_audit import audit_assembly
        report = audit_assembly([("base", first), ("insert", second)], samples=7)

        self.assertEqual(report["status"], "pass")
        pair = report["pairs"][0]
        self.assertAlmostEqual(pair["clearance_mm"], 0.3, places=3)
        self.assertTrue(pair["collision_free"])
        self.assertEqual(pair["extraction_direction"], "+x")


class MeshToolAuditCommandTests(unittest.TestCase):
    def test_audit_subcommand_exposes_the_generic_report(self) -> None:
        args = mesh_tool.build_parser().parse_args(["audit", "part.stl", "--json"])
        self.assertEqual(args.file, "part.stl")
        self.assertTrue(args.json)
        self.assertIs(args.func, mesh_tool.cmd_audit)


class OverhangTests(unittest.TestCase):
    def test_upright_cube_does_not_count_vertical_walls_as_unsupported(self) -> None:
        cube = trimesh.creation.box((10.0, 10.0, 10.0))
        cube.apply_translation((0.0, 0.0, 5.0))
        args = SimpleNamespace(file="cube.stl", limit=45.0)

        with patch.object(mesh_tool, "load_mesh", return_value=cube), \
                patch("builtins.print") as output:
            mesh_tool.cmd_overhang(args)

        unsupported = next(
            str(call.args[0]) for call in output.call_args_list
            if "unsupported area" in str(call.args[0])
        )
        ceilings = next(
            str(call.args[0]) for call in output.call_args_list
            if "ceilings" in str(call.args[0])
        )
        bridge_span = next(
            str(call.args[0]) for call in output.call_args_list
            if "max ceiling short span" in str(call.args[0])
        )
        self.assertIn("0.00 mm^2", unsupported)
        self.assertIn("0.00 mm^2", ceilings)
        self.assertIn("0.00 mm", bridge_span)

    def test_floating_horizontal_floor_is_counted_as_unsupported(self) -> None:
        bed_cube = trimesh.creation.box((2.0, 2.0, 2.0))
        bed_cube.apply_translation((0.0, 0.0, 1.0))
        floating_cube = trimesh.creation.box((10.0, 10.0, 10.0))
        floating_cube.apply_translation((0.0, 0.0, 15.0))
        cube = trimesh.util.concatenate([bed_cube, floating_cube])
        args = SimpleNamespace(file="cube.stl", limit=45.0)

        with patch.object(mesh_tool, "load_mesh", return_value=cube), \
                patch("builtins.print") as output:
            mesh_tool.cmd_overhang(args)

        unsupported = next(
            str(call.args[0]) for call in output.call_args_list
            if "unsupported area" in str(call.args[0])
        )
        ceilings = next(
            str(call.args[0]) for call in output.call_args_list
            if "ceilings" in str(call.args[0])
        )
        bridge_span = next(
            str(call.args[0]) for call in output.call_args_list
            if "max ceiling short span" in str(call.args[0])
        )
        self.assertIn("100.00 mm^2", unsupported)
        self.assertIn("100.00 mm^2", ceilings)
        self.assertIn("10.00 mm", bridge_span)


if __name__ == "__main__":
    unittest.main()
