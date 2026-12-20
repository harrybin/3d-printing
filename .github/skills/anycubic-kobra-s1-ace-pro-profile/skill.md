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

### Provisional 0.2 mm hardened-steel nozzle starting point

Only for fine photo-sphere tests using the Kobra S1, a 0.2 mm hardened-steel
nozzle, and white Anycubic PLA+: the following are **unconfirmed starting
assumptions**, except for the limited flow-test observation noted below; they
are not fully validated settings, measured limits, or guarantees. They do not
replace the general 0.4 mm defaults.

- Layer height: **0.08 mm**; first layer height: **0.12 mm**.
- Outer wall line width: **0.20-0.22 mm**; inner wall and first layer line
  widths: **0.24 mm**.
- Outer wall speed: **25-35 mm/s**; inner wall speed: **35-45 mm/s**.
- Flow ratio **0.98** was the original starting value and one of the tested
  fields, not a universally calibrated value. On the tested white Anycubic
  PLA+ spool and this Kobra S1/0.2 mm hardened-steel setup, the user printed
  flow-ratio fields **0.931**, **0.980**, and **1.029**. They reported no
  visible difference, but the **1.029** field (two notches) felt smoothest.
  Treat **1.029** as a provisional favorite for that spool and setup only: it
  is at the upper edge of the tested range, not a demonstrated optimum.
- Maximum volumetric speed (MVS) starting limit: **2 mm³/s**, an unmeasured
  conservative limit; wall generator: **Arachne**. Pressure advance has not
  been calibrated. The flow comparison does not fully calibrate the nozzle.
- Use the filament temperature already proven for the actual setup. Check bed
  type and temperature against the profile and physical plate actually used;
  do not present another profile's values as calibrated for this setup.
- Set support Z contact distances to one layer, **0.08 mm**, when using this
  layer height. Retain the existing seam, ironing, support, and Moonraker rules.
- Inspect the sliced G-code's actual extrusion paths and special commands,
  including priming and purge moves, against the MVS starting limit; a slicer
  setting alone does not establish that every extrusion obeys it. Account for
  extrusion modes, resets, and retractions when evaluating the moves. Physical
  test prints and calibration are still required.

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

### Post-import connection and plate check

Perform this check after opening or importing the final project in OrcaSlicer,
and repeat it after a printer or other relevant profile change:

1. Select the intended local Kobra S1 printer profile and confirm that the
   active printer agent shown in the GUI is **Moonraker**. Associate the
   intended existing local device connection with that selected profile and
   check the connection test/status in the GUI. A 3MF import does not by itself
   establish which local device is selected or reachable. Do not invent,
   replace, or change a private endpoint or credentials without authorization,
   and never put them in the skill, Git, or public artifacts.
2. Select the bed type matching the plate physically installed at that time,
   not merely the usual preference or a value from the 3MF. Check the effective
   global bed selection and every relevant plate-specific override in the GUI,
   including the applicable bed temperature from the selected filament
   profile. Confirm the effective value for each print plate after import and
   again after a profile change; fix mismatches before slicing.
3. Record the printer agent, connection test result, physical and effective
   bed types, applicable override status, and verification method without
   recording private connection details. Saved project metadata alone is not
   proof of the active GUI selection or connection. If these cannot be checked
   through the permitted CLI/MCP workflow, have the user check the GUI; mark
   any unobserved result **not verified** rather than assuming it. A connection
   test is not an ACE sync test.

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
