---
name: anycubic-kobra-s1-ace-pro-profile
description: Anycubic Kobra S1 Combo + ACE Pro defaults and constraints for STL/3MF authoring and editing.
---

# Anycubic Kobra S1 Combo + ACE Pro profile

Use this skill whenever creating or editing STL or 3MF outputs intended for the Anycubic Kobra S1 Combo with ACE Pro workflow.

## Official defaults gathered from Anycubic docs

- Stock nozzle/hotend: **0.4 mm** (supported alternatives: 0.25 / 0.6 / 0.8 mm).
- Hotend temperature capability: up to **320 C**.
- Mandatory 3MF process defaults:
  - Layer height: **`<= 0.16 mm`** (`layer_height = 0.16` default).
  - Seam position: **`random`** (`seam_position = random`, always).
  - Automatic tree supports: **`enable_support = 1`**, **`support_type = tree(auto)`**, with **1 layer Z contact distance** (`support_top_z_distance = 0.16`, `support_bottom_z_distance = 0.16`, matching `layer_height`) so tree supports detach cleanly after printing.
  - Ironing: **`top`** (`ironing_type = top`).

## Authoring defaults for printable geometry

When generating new printable geometry, apply these defaults unless user overrides:

- Units assumption: **millimeters**.
- Minimum printable wall (0.4 nozzle): **0.8 mm** (2 lines) recommended baseline.
- Durable wall baseline: **1.2 mm** (3 lines) for functional parts.
- Clearance defaults:
  - Tight fit: **0.20 mm**
  - General fit: **0.30 mm**
  - Easy/sliding fit: **0.40 mm**
- Minimum embossed/debossed text stroke: **0.5 mm**; depth/height >= **0.4 mm**.
- Overhang guidance for printable shaping: prefer <= **45 degrees** unsupported.
- Bridging guidance: keep unsupported bridge spans <= **10 mm**; add ribs or chamfers for spans between **10-25 mm**; require supports beyond **25 mm**.

## Non-default nozzle handling

- If the user specifies a non-0.4 mm nozzle, scale wall baselines to **2x** and **3x** the selected nozzle diameter, and flag that clearance and text stroke values may need manual review.

## ACE Pro (4-color) modeling guidance

- Prefer **separate solids per color region** where model intent allows.
- Add color boundaries at geometric transitions (fillets/chamfers/steps) to hide seams.
- Avoid tiny isolated color islands that cause excessive tool changes and purge waste.
- For multi-part assemblies, design keyed alignment features to simplify post-assembly.
- If distinct material/color regions must stay preserved in the delivered model, the final output format should be **3MF**, not STL.
- For complex multi-part jobs, deliver one assembled `-view.3mf` and one
  print-ready OrcaSlicer `-print.3mf` containing the complete BOM and all
  material/color/spool assignments. Embed `Anycubic Kobra S1 0.4 nozzle`, the
  explicit physical bed type (normally Textured PEI), matching filament
  presets, material process values and object-specific overrides. Group
  same-material/color parts on shared plates when safe; use multiple plates in
  the same project rather than separate per-material files.
- Treat TPU as an external-spool job unless the installed ACE/feeder configuration is explicitly rated for that exact flexible filament.
- Prefer separately printed keyed color bodies when that preserves appearance and
  strength with less purge waste. Use in-place ACE Pro color changes only when
  separation is impractical or explicitly preferred.

## OrcaSlicer printer agent and connection

- For the Anycubic Kobra S1 Combo + ACE Pro in OrcaSlicer, use the **Moonraker**
  printer agent (`host_type = moonraker`), not the Orca agent.
- `host_type` is a printer-profile setting and may be serialized into
  `Metadata/project_settings.config` in an exported 3MF. Check that exported
  value when validating the project. It is only evidence of the project snapshot:
  it does not prove which local printer profile is selected, that its saved
  connection is reachable, or that ACE filament data synchronized.
- Check the currently selected local printer profile's **Printer > Connection**
  entry and use OrcaSlicer's connection test/status to verify the saved
  Moonraker connection. The endpoint is local printer-profile configuration;
  do not copy it into repository files or change it without the user's request.
- Claim ACE Pro synchronization only after an actual live sync succeeds and
  the returned slot data is observed. A Moonraker profile value or successful
  connection test alone is not proof of ACE sync; otherwise report sync as
  **not verified**.

## Required validation before finalizing output

- If any validation check fails, halt finalization, report the specific failing check(s) with the affected geometry location if determinable, and ask the user how to proceed before outputting the model.

- Mesh is watertight/manifold.
- No self-intersections or zero-area triangles.
- Normals are consistently outward.
- Bounding box matches intended physical dimensions in mm.
- Features smaller than 0.8 mm wall baseline are flagged.
- The exact Anycubic Kobra S1 printer, nozzle, process, and filament profile names
  used by OrcaSlicer are recorded.
- Final print readiness, print time, and material use come from a successful
  OrcaSlicer slice, not an analytical estimate.

## Research notes used for defaults

- 0.4 mm nozzle workflows should align model wall planning to perimeter width multiples.
- Movable fit baseline generally starts around 0.3 mm and is tuned by geometry/material.
- Overhang/support and orientation rules dominate surface quality and strength outcomes.

## Sources

- Anycubic product page:  
  https://store.anycubic.com/products/kobra-s1-combo
- Prusa modeling best practices:  
  https://help.prusa3d.com/article/modeling-with-3d-printing-in-mind_164135
