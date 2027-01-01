---
name: orcaslicer-print-validation
description: Perform the final OrcaSlicer printability gate and record the exact profile, print time, material use, supports, warnings, and preview evidence.
---

# OrcaSlicer print validation

Use this skill after geometry passes `validate-stl-mesh` and design-level
optimization passes `optimize-stl-for-print`. OrcaSlicer is the final authority for
the selected printer/process/filament combination, not for source mesh correctness.

## Availability

Detect OrcaSlicer from PATH, common install locations, registered applications, or a
user-provided executable. If it is missing, ask whether the user wants to install it.
Installation requires explicit approval.

If installation is declined or unavailable:

- continue repo mesh and analytical printability checks
- mark slicer validation as `not verified`
- do not invent print time, filament use, support volume, or purge values
- state that the model still requires a real slicer pass before printing

## Version and automation

Keep full slicer diagnostics locally and inspect them through
`.\.venv\Scripts\python.exe scripts\compact_output.py log <log-path>`.
`scripts\slice_ghouls_grip.ps1` prints these bounded summaries automatically.
Use `compact_output.py project <project.3mf>` for plate counts and key settings
instead of dumping entire project XML. A summary never establishes slice
success: require the real exit code and expected G-codes, and inspect targeted
log ranges for unknown/omitted warnings or errors before final approval.

Record the installed OrcaSlicer version. Verify supported CLI options against the
local executable's help before using them; CLI behavior can change between versions.
Use the GUI when the installed CLI cannot expose the required project, plate, or
preview information.

When updating geometry in a saved multi-plate project, preserve unaffected mesh
payloads, settings, plate membership and build transforms. Align each changed
mesh to its original transformed bed-contact plane; bounds-centering alone can
put a taller replacement below Z=0. OrcaSlicer 2.4.2 crashed during plate loading
for the below-bed crank, but sliced all five plates after correcting this source
export datum. Do not hide this by rearranging or resetting user settings.
Require one successful G-code per original plate and retain its diagnostics.

CLI profile loading (verified with OrcaSlicer 2.4.2): pass the system profile JSON
files from `C:\Program Files\OrcaSlicer\resources\profiles\Anycubic\{machine,process,filament}`
directly to `--load-settings "<machine>;<process>"` and `--load-filaments <filament>`.
Hand-flattened copies of those profiles fail with exit code `-17`
(`CLI_PROCESS_NOT_COMPATIBLE`), even with emptied compatibility lists.

Computer Use is a fallback only: use it to start or stop OrcaSlicer when no
usable CLI/MCP path exists, or to enable/configure the local MCP. Once a CLI or
MCP path is available, perform slicing and inspection through that path rather
than driving the GUI.

The repository MCP template is `.vscode/mcp.json`, but the OrcaSlicer entry is
disabled by default because OrcaSlicer officially documents a CLI, not a first-party
MCP server. Only enable a third-party OrcaSlicer MCP after auditing its source,
license, local binding, and data handling. Otherwise use the official CLI and the
setup guidance in `docs/mcp-setup.md`.

## Required input contract

- exact final STL or 3MF path
- Anycubic Kobra S1 printer profile and nozzle diameter
- for Kobra S1 Combo + ACE Pro OrcaSlicer projects, Moonraker printer agent
  (`host_type = moonraker`), verified in the exported 3MF settings
- selected local printer profile's saved Moonraker connection, checked using
  OrcaSlicer's connection test/status; do not expose or copy its private
  endpoint into repository artifacts
- process/layer-height profile (`layer_height <= 0.16 mm`, default `0.16 mm`; `seam_position = random`; `ironing_type = top`)
- filament profile per material/color
- intended plate and part arrangement
- support policy (`enable_support = 1`, `support_type = tree(auto)`, 1-layer Z contact distance `support_top_z_distance = support_bottom_z_distance = layer_height`)

Do not report comparable print estimates unless these settings are held constant.

## Slice gate

1. Load the exact delivered model, not an earlier export or another worktree copy.
2. Confirm units, bounds, object count, plate assignment, and bed fit.
3. Assign the intended printer, nozzle, process, and filament profiles.
4. Slice every print plate.
5. Inspect layer preview, first layer, seams, bridges, supports, thin walls,
   unsupported islands, collisions, and color/material transitions.
6. Treat unexpected slicer repair as a source defect. Fix and re-export rather than
   silently accepting changed geometry.
7. Defer full multi-plate OrcaSlicer CLI slicing and high-resolution preview/support
   PNG rendering until after iterative geometry and `--quick` mechanism tuning are
   complete; run the four final verification suites (`unittest`, `verify_ghouls_grip_candy.py`,
   `audit_ghouls_grip_assembly.py`, `verify_ghouls_grip_mechanics.py`) concurrently,
   run the full slice pass once on the finalized geometry, and then execute the
   independent post-slice metadata/render scripts (`update_ghouls_grip_slice_metadata.py`,
   `render_ghouls_grip.py`, `render_ghouls_grip_print_projects.py`,
   `render_ghouls_grip_supports.py`) in parallel.
8. Re-slice after every geometry, orientation, support, or profile change.

Do not infer `support-free` from a project whose support setting is `none`.
Generated projects keep `enable_support=1` by default for exactly this reason.
Validate that claim with automatic support enabled at the intended threshold,
then confirm the generated G-code contains neither support nor support-interface
paths. Also record the analytical maximum ceiling/bridge span; zero generated
support does not override a span beyond the repository limit.

## Required report

Write `docs/<model>-print-validation.md` or update the model's existing validation
document with:

- OrcaSlicer version
- source file hash or unambiguous path and modification time
- printer, nozzle, process, and filament profile names
- printer agent (`Moonraker` for this Kobra/ACE workflow), connection-test
  result, and ACE Pro sync status; mark sync `not verified` unless an actual
  live sync succeeds and its slot data is observed
- plate number and included objects
- orientation and arrangement
- layer height and layer count
- seam position and ironing type
- estimated print time
- filament length, mass, and cost when configured
- support material mass, length and volume whenever supports are generated;
  recover the share from the G-code by summing positive extruder deltas under
  `;TYPE:Support` and `;TYPE:Support interface` and scaling it with the
  slicer's own mm-to-mass ratio per plate. Respect `M82`/`M83` extrusion modes
  and `G92` resets; exclude extruder-only retraction/unretraction movements.
  State `none` only for a slice that produced
  no support path at all.
- supports, brim/raft, bridges, and notable overhangs
- material/color changes and purge impact when available
- slicer warnings and their resolution
- status: `verified`, `failed`, or `not verified`

Capture a slicer preview for every delivered print plate. For multi-color output,
the preview must make the assigned regions visible.

Also render a complete-project preview for every delivered 3MF at
`docs/images/<3mf-stem>-preview.png`. For every successfully sliced plate,
render `docs/images/<3mf-stem>-plate-<n>-supports.png` from that plate's actual
G-code, including a clearly labeled result when no support extrusion was
generated. Do not create support screenshots for an unsliced plate or infer
support paths from the mesh alone. These sidecars are exposed as buttons in the
STL Canvas extension and Web viewer, including each plate's expandable print
details; if an image is unavailable, hide or disable its button with an
explanation.

## 3MF metadata contract

Every generated project 3MF must include a slicer-neutral metadata part named
`Metadata/ghouls_grip_print_metadata.xml`. It must expose, at minimum:

- `estimatedPrintTimeSeconds`
- `filamentUsageGrams`
- `filamentUsageMillimeters`
- `filamentUsageCubicMillimeters`
- `supportFilamentGrams`
- `supportFilamentMillimeters`
- `supportFilamentCubicMillimeters`
- printer, nozzle, process/layer height, filament/material, bed, supports,
  infill, wall loops, and plate count
- `plateDetails`: an ordered JSON array containing each plate's name, status,
  print time, filament usage and support usage using the same field names as
  the project totals

Values that are not backed by a successful slice must be `unknown`, with
`status=not-verified`; never invent estimates. The STL Canvas reads and displays
these fields alongside mesh and plate information. Its top summary always shows
project totals, independent of the selected plate; the bottom collapsible details
also show the per-plate breakdown. Missing support data is not a zero-support proof.
The viewer can additionally display OrcaSlicer `Metadata/slice_info.config`
values as unverified slice estimates. It shows all-plate totals only when every
plate is represented; slicer warnings or out-of-bed results cannot be displayed
as verified. These estimates do not replace the verification gate.
After a successful slice,
patch the same metadata entry with the exact slicer-reported values and set
`status=verified`.

## Acceptance

`verified` requires:

- successful slicing with the intended profiles
- no unresolved collision, out-of-bed, empty-layer, or invalid-toolpath warning
- removable supports where supports are used
- acceptable bridges, first layer, seams, and color/material transitions
- random seam placement, ironing on all top surfaces and enabled automatic
  support are present unless a documented project-specific exception overrides
  the repository default
- recorded print time and material estimate from that successful slice

Do not call a model print-ready when OrcaSlicer validation failed or was skipped.

## Sources

- OrcaSlicer CLI actions:
  https://www.orcaslicer.com/wiki/cli/cli_actions
- OrcaSlicer project:
  https://github.com/SoftFever/OrcaSlicer
