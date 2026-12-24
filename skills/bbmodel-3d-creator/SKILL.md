---
version: 1.0.7
name: bbmodel-3d-creator
description: >-
  MANDATORY SKILL FOR 3D .bbmodel MODELING, EDITING, FIXING, TEXTURING, ANIMATION & 3D FORMAT
  CONVERSION/EXPORT: Use whenever the user asks to create, edit, repair, fix overlaps, inspect,
  design, texture, rig, animate, or convert/export a 3D model (.bbmodel) to standard 3D formats
  (.glb, .gltf, .obj, .stl) in TauCode IDE. Enforces MCP-first execution (bbmodel-mcp-server —
  never reinventing renderers, inspectors, builders, or auditors in Python), confirmation,
  geometry style choice (Smooth & Curved Low-Poly vs Classic Blocky/Voxel), modular breakdown,
  per-object low-poly reference images, strict 1:1 visual fidelity (high-density sculpted geometry,
  exact flush interlocking joints with zero gaps/clipping, true RGBA semi-transparent glass/translucent
  materials & rich layered pixel-art textures), procedural primitives via bb_generate_shape (Shape
  Generator), token-efficient batch modeling (bb_build_part / bb_paint_batch), offline 8-direction
  PNG visual QA refinement (with close-up seam & transparency checks), final scene assembly via
  bb_merge_models, and lossless multi-format export via bb_export_model.
---

# Blockbench 3D Studio (`.bbmodel`) — AI Creation Runbook

> **CORE MANDATE — 1:1 VISUAL FIDELITY & HIGH-DENSITY SCULPTED GEOMETRY:**
> Your #1 goal is to make the 3D `.bbmodel` **virtually identical to the reference image** with **high geometric density and sculpted 3D forms** strictly matching the **Geometry Style chosen in Phase 0** (Smooth & Curved Low-Poly OR Classic Blocky / Voxel), without omitting a single visible detail — silhouette, proportions, posture, asymmetry, layered 3D reliefs, small attachments, color palette, and rich pixel-art texture shading.
> - **Respect the Chosen Geometry Style**: In **Smooth & Curved Low-Poly** mode, eliminate jagged voxel staircases using high-segment `bb_generate_shape` primitives (`sides: 12–16+`), chamfered bevels, smoothly rotated cubes (`rotation`), and clean `bb_add_mesh` wedges. In **Classic Blocky / Voxel** mode, preserve crisp angular cuboid/stepped voxel aesthetics with rich layered 3D reliefs.
> - **MCP-FIRST MANDATE — NEVER REINVENT EXTENSION TOOLS IN PYTHON/NODE**: For **both creating AND inspecting/fixing/editing existing `.bbmodel` files**, you MUST call the built-in `bbmodel-mcp-server` MCP tools instead of writing ad-hoc Python/Node scripts!
>   - **STRICTLY FORBIDDEN**: Writing Python (`PIL`/`matplotlib`/custom rasterizers) or Node scripts to render `.bbmodel` previews or close-ups (ALWAYS use `bb_capture_viewport` with `focus`/`center`/`zoom`/`exclude`/`isolate`/`yaw`/`pitch` or `bb_export_png`), to inspect model hierarchy/bounding boxes/mesh data (`bb_inspect_model` with `detailed: true` / `filter` / `includeVertices`), to build models/primitives (`bb_create_model`, `bb_generate_shape`, `bb_build_part`, `bb_add_cubes`, `bb_add_mesh`), to edit/delete/scale/rotate/translate/mirror existing cubes or meshes (`bb_edit_element`, `bb_delete_elements`, `bb_transform_elements`), to pack UVs or paint textures (`bb_auto_pack_uv`, `bb_paint_batch`, `bb_create_texture`), to audit cube & mesh Z-fighting/coplanar pairs/duplicate faces/UVs (`bb_audit_model`), to merge parts (`bb_merge_models`), or to export 3D/2D formats (`bb_export_model`, `bb_export_png`, `bb_export_svg`, `bb_export_html`).
> - **Batching saves tool calls, NEVER cube count or visual quality.** Putting 80–250+ well-crafted cubes and rich multi-op pixel-art paints inside `bb_build_part` / `bb_add_cubes` + `bb_paint_batch` costs the same number of tool turns as a lazy 20-cube model — so **NEVER simplify forms or skip geometric detail**.
> - **NEVER** read, list, or inspect `taucode.blockbench` source files (`mcp/*`, `viewer/*`). Use the Quick-Reference below directly.
> - **ADAPTIVE SUBAGENT EFFORT**: Keep `Model: "inherit"` (the user's max model) for reference analysis, hero modeling/texturing, and visual QA; only use `Model: "flash"` when delegating simple mechanical steps (e.g., merging).

## Phase 0: Mandatory Confirmation, Geometry Style, Reference Mode & Modular Breakdown Gate
1. **Extension Confirmation**: Whenever the user asks to **create a 3D model** OR a **project requires a 3D model** (and has not explicitly requested `.bbmodel` / Blockbench 3D Studio), **ask the user first** whether they want to use **Blockbench 3D Studio (`.bbmodel`)**.
2. **Geometry Style Check (skip only if the user already explicitly stated a style)**: Ask the user which 3D geometry style they want:
   - **Smooth & Curved Low-Poly** *(recommended)* — soft, streamlined multi-faceted curves (`bb_generate_shape` with `12–16` sides), chamfered bevels, and smooth rotated/angled surfaces with zero jagged voxel staircases.
   - **Classic Blocky / Voxel** — crisp angular cuboid/voxel aesthetic with orthogonal stepped geometry and classic blocky silhouette.
3. **Multi-Element Modular Breakdown Check**: If the 3D subject has distinct secondary elements, **ask the user** whether they want them built as **modular separate parts** (each object gets its own reference + `.bbmodel` inside `<subject>_parts/`, then assembled into `<subject>.bbmodel`) or as a single simple `.bbmodel`.
4. **Reference Mode Check (skip if user already provided a reference image)**: Ask the user whether they want to use:
   - **Reference Image** (generate a dedicated low-poly reference image for each object matching the chosen Geometry Style)
   - **Reference Description** (create a detailed textual visual blueprint without generating images)
   - **None** (build directly from the prompt with no reference image or extra reference description)
5. Wait for the user's answer before calling `image-generator` or `bbmodel-mcp-server` tools.

## Phase 1: Web Research, Per-Object Reference & Visual Deconstruction
- **Step 0 — Mandatory Web Research for Proportions & Real Structure (`3d-reference-research`)**:
  - Before generating any reference image or building any recognizable real-world, technical, mechanical, architectural, historical, or biological 3D subject (skip only for purely abstract shapes or when the user already provided full blueprints/dimensions), follow the **`3d-reference-research`** skill: run **1–3 fast `search_web` queries** to gather real-world dimensions/ratios (`L : W : H`), 3-view silhouette curvature, structural sub-parts, and authentic colors/materials, and translate them into a concise normalized **Model-Unit Proportion Sheet** used in both Phase 1 and Phase 2.
- **Path A — User chose Reference Image**:
  - **ONE REFERENCE IMAGE PER OBJECT**: Invoke `image-generator` to generate **EXACTLY ONE (1) dedicated low-poly Blockbench-style reference image for EACH individual object** (1 per object, never v2/v3 duplicates). State explicitly: *"Generate EXACTLY ONE image of this single object isolated on a dark charcoal background and return its file path immediately. Do NOT generate multiple variations."*
  - Follow the matching style prompt (**Style A: Smooth & Curved Low-Poly** or **Style B: Classic Blocky / Voxel**) in [references/style-prompt-guide.md](references/style-prompt-guide.md).
  - Inspect the generated image with `read_file` before modeling.
  - **Retry on Server Overload & Automatic Fallback on Failure**: If `image-generator` fails due to server overload, rate limit, timeout, or transient server error, **retry up to 3 attempts total** (wait briefly between retries if needed). If all 3 attempts fail (or if it fails with a non-transient error / is unavailable / produces no valid image file), **do NOT stop or abort** — briefly note the fallback and **automatically switch to Path B (Reference Description)** for that object.
- **Path B — User chose Reference Description (or automatic fallback from Path A)**:
  - Before creating any cubes, write a concise **Visual Reference Blueprint** for each object detailing:
    1. **Exact Silhouette & Proportions**: relative sizes of head/torso/abdomen/hull/roof, exact stance/posture, angles of limbs/wings/appendages, tapering tips, and any intentional asymmetry.
    2. **Every Structural & Micro Detail**: articulated multi-segment limbs (e.g., coxa/femur/tibia/tarsus joints with joint collars), fangs/mandibles/claws, layered armor plates, exposed bones/ribs, cracks/wounds, dripping ooze/slime, trims, rivets, vents, antennas, glowing nodes.
    3. **Full Pixel-Art Palette & Surface Patterns**: exact hex base hues, dark crevice shades, weathered/mossy/dirty mottling, bone/metal highlights, bands/stripes on limbs, face/eye layout, and glowing accents.
- **Path C — User chose None**:
  - Skip image generation and skip writing a separate reference blueprint; proceed directly to Phase 2 & 3 using the user's prompt while still enforcing high-density sculpted geometry and rich layered pixel-art textures.
- **Path D — User provided a reference image**:
  - Do NOT regenerate; inspect the user's image directly with `read_file` and inventory silhouette, structural details, and palette before modeling.

## Phase 2 & 3: High-Fidelity Build, Live-View & Rich Pixel-Art Texturing
- **Folder Organization (Modular Mode)**: Save individual parts in `<workspace>/<subject>_parts/<object_name>.bbmodel`.
- **For EACH object**:
  1. Call `bb_create_model(filePath, name, resolutionWidth: 128, resolutionHeight: 128)` (or `256` for complex heroes with intricate pixel art) and **IMMEDIATELY open its live tab**:
     ```bash
     node ~/.gemini/config/skills/taucode-tabs/scripts/tabs.cjs open editor "<absolute-filePath>"
     ```
  2. **High-Density Sculpted Geometry Rules (NO SPARSE PRIMITIVE BOXES)**:
     - **Target Cube Density** (never under-build!):
       - Small secondary prop: **25–50+ cubes**.
       - Standard creature / character / weapon / vehicle: **80–160+ cubes**.
       - Complex hero / boss / ship / architecture: **150–300+ cubes** (or split across modular parts).
     - **Sculpt 3D Forms Instead of Flat Painted Boxes**: Break up EVERY major box/slab with real 3D secondary and tertiary geometry — stepped/beveled edges, recessed panels, layered carapace/armor plates, real protruding bones/ribs/spines, damaged/chipped corners, organic bulges, collars, brackets, bolts, vents, cables, dripping overhangs, claws, mandibles, and asymmetric accents. **If a feature has depth in the reference, build it as real 3D cubes — do NOT fake it as a flat painted rectangle.**
     - **Articulated Multi-Segment Appendages**: Limbs, legs, tails, necks, wings, tentacles, barrels, and arches must use **3–5+ angled segments** with distinct joint cuffs/knuckles, organic/mechanical thickness variation, and tapered tips (never 1–2 rigid straight bars, and never replace organic protrusions/slime/crests with a single crude cube).
     - **Geometry Style Rules (follow the style chosen in Phase 0)**:
       - **If user chose `Smooth & Curved Low-Poly` (MANDATORY SILHOUETTE RULES)**:
         - **STRICTLY FORBIDDEN — Axis-Aligned Voxel Stair-Stepping**: NEVER build diagonal edges, angled slopes, tapered profiles, or curved silhouettes by stacking a jagged staircase of unrotated `0°` cubes! That creates ugly spiky/sawtooth edges.
         - **Smooth Angled Surfaces & Swept Edges**: For ANY diagonal, sloped, tapered, or angled plane/profile, use **continuous cleanly rotated cubes** (`rotation: [rx, ry, rz]` aligned precisely to the target angle) OR **custom low-poly `bb_add_mesh` trapezoidal/wedge geometry** so every contour is a crisp, smooth continuous line.
         - **High-Segment Curved Volumes via `bb_generate_shape` (MANDATORY for round/cylindrical/conical/spherical parts)**: Whenever any primary or secondary volume is cylindrical, rounded, conical, tapered, spherical, ring-shaped, toroidal, or arched, ALWAYS generate it with **`bb_generate_shape`** using **smooth segment counts**:
           - Primary/large curved volumes: **`sides: 12` to `16`** (and `layers: 6` to `12` for tapered `cone` / `sphere` transitions so curves flow gently instead of sharp boxy steps).
           - Small secondary curved details: **`sides: 8` to `12`**.
           - Primitive selection: solid/hollow cylindrical volumes → `cylinder` (`hollow: true` + `thickness`) · regular polygonal prisms → `prism` (`sides: 12–16`) · 8-sided bases/profiles → `octagon` · smooth tapered/frustum transitions → `cone` (`topRadius > 0`, `layers: 6–12`) · rounded domes/spherical volumes → `sphere` (`sides: 12–16`, `layers: 8–12`) · flat rings → `ring` · closed tubular loops → `torus` · partial curved spans → `arch` (`arcAngle`).
         - **Soft Chamfered / Beveled Cross-Sections**: Never leave rounded or streamlined main volumes as harsh 90° rectangular bricks. Soften sharp edges with rotated bevel/chamfer strips (`±22.5°` / `±45°`), curved shell segments (`arch` / `cylinder`), or smoothly stepped multi-ring `cone`/`cylinder` cross-sections.
         - **Layered Detail Over Curves**: After generating smooth base volumes with `bb_generate_shape`, layer sculpted details on top with `bb_build_part` / `bb_add_cubes` / `bb_add_mesh`, followed by `bb_auto_pack_uv`, `bb_paint_batch`, and `bb_audit_model(fix: true)`. *(Note: `bb_generate_shape` uses intentionally overlapping rotated segments; do NOT revert curved shapes back to boxy unrotated cubes if `bb_audit_model` reports coplanar cap intersections on rotated primitives.)*
       - **If user chose `Classic Blocky / Voxel`**:
         - Build with crisp cuboid/orthogonal voxel aesthetics, deliberate stepped profiles, and modular layered relief cubes (still maintaining high cube density and sculpted 3D depth — never sparse flat boxes).
         - Use `bb_generate_shape` (with lower facet counts like `sides: 6–8` when radial shapes are needed) or clean rotated accents only where appropriate to match the blocky voxel style.
     - **Precision Interlocking, Exact Alignment & Anti-Interpenetration (MANDATORY)**:
       - **Flush Seating & Zero Unintended Gaps**: Every single structural piece, sub-assembly, frame, trim, and mounted accessory MUST interlock seamlessly using exact shared coordinate boundaries (`from`/`to`) so adjacent parts seat tightly with **ZERO floating air gaps, ZERO off-center/misaligned trims, and ZERO stray overhanging corners**.
       - **Closed Angled / Rotated Corner Seams**: Whenever a tilted or rotated panel/segment meets a vertical or horizontal structure, compute the exact rotated endpoint coordinates (`dx = L * sin(θ)`, `dy = L * cos(θ)`) and seal every corner junction cleanly with matching corner posts, angled gussets, or `bb_add_mesh` wedges — NEVER leave open triangular holes or unjoined seams.
       - **Anti-Z-Fighting**: NEVER place two cube faces on the same plane — protrude layered surface details by `0.05`–`0.25` units (see [references/anti-overlap-checklist.md](references/anti-overlap-checklist.md)).
       - **Hollow / Semi-Transparent Shell Clearance**: Whenever a model includes hollow cavities, angled frames, or semi-transparent outer panels, ALL interior elements MUST stay strictly inside the inner wall boundary with at least `0.3`–`0.5` units of clearance so no solid corner, strut, or inner block ever clips or pokes through an outer or translucent surface.
       - **Clean Attachment Placement**: Secondary fixtures, brackets, and accents must be anchored precisely onto a solid host face without colliding with or crossing over adjacent openings, frames, or moving joints.
  3. **Rich Layered Pixel-Art Texturing Rules (NO LAZY FLAT FILLS)**:
     - **STRICTLY FORBIDDEN**: Painting main body parts, limbs, stone, wood, flesh, or metal with a single flat `fill` color when the reference image has pixel-art variation, shading, weathering, bands, cracks, moss, dirt, or highlights.
     - Pack UVs with `packUv: true`, `padding: 1`, and **`texelDensity: 2`** (or `1` only for tiny simple props) so every face has enough pixels for crisp Blockbench pixel-art detail.
     - Build **layered paint stacks** in `bb_build_part` / `bb_paint_batch` on every visible element:
       1. Base `fill` (exact sampled hue from the reference)
       2. Surface texture (`noise`, `stone`, `wood`, `gradient`, or `stripes`) to match the mottled/weathered/banded look of the reference
       3. Structural edges & shading (`border` for bevel/AO edge darkening, `rect` for bands/plates/wounds/bones/patches)
       4. Crisp micro-details (`pixel` ops for cracks, moss flecks, grime, bone highlights, glowing drips, rivets, eye pupils/glow)
     - **MANDATORY Real Transparency for ALL Glass & Translucent Surfaces (`#RRGGBBAA`)**:
       - **STRICTLY FORBIDDEN**: Painting ANY glass, transparent panel, lens, visor, dome, crystal, liquid, or naturally see-through material with opaque 6-digit hex colors (`#RRGGBB` / `alpha = 255`), or pasting an opaque blue/grey rectangle onto a solid wall!
       - **REQUIRED**: Build every transparent/glass section as a **dedicated thin pane/shell element** mounted inside a **real open frame over a recessed or hollow interior** (never backed immediately by a solid wall at the same depth), and paint its faces using **8-digit RGBA hex (`#RRGGBBAA`) with real semi-transparency (`alpha` between `0x50` and `0x99`, i.e. ~30%–60% opacity, e.g. `#88ccee68` or `#a2dcf278`)**, optionally accented with subtle translucent diagonal glare pixels (`#ffffff55`–`#ffffff78`) and solid opaque perimeter frames (`#RRGGBB`).
     - **Per-Face Painting**: Paint `north`, `south`, `east`, `west`, `up`, `down` separately whenever the reference shows distinct features on specific faces.
  4. **Batch Execution**: When a part contains radial/curved primitives, call `bb_generate_shape` first for each primitive, then add custom sculptural cubes via `bb_build_part` (with `createNew: false`, `auditFix: true`) and finish with `bb_paint_batch`. For purely boxy/angular parts, build and paint in **1–2 rich batch calls** (`bb_build_part` with `auditFix: true`, plus `bb_paint_batch` if needed for intricate per-face pixel art). **Do NOT write external Python/Node scripts to generate basic cylinders, prisms, octagons, cones, tori, rings, spheres, or arches — always use `bb_generate_shape`.**
  5. **Animations (ONLY IF EXPLICITLY REQUESTED)**: Do **NOT** create any animations unless the user explicitly asks for them. Leave `animations: []` by default.

## Phase 3.5: Mandatory Offline PNG Render Visual QA (All 8 Directions & Per-Element)
- **OFFLINE RENDER ONLY — USE `bb_capture_viewport` (NEVER WRITE PYTHON RENDERERS)**: Visual verification MUST be performed **exclusively via the built-in MCP offline PNG renderer** (`bb_capture_viewport`), which rasterizes the `.bbmodel` directly from disk in all 8 directions with full semi-transparent alpha compositing (never writing custom Python/PIL rasterizers, never waiting for a live viewer tab or WebSocket/SSE bridge, and never cluttering the user's workspace with temporary `.png` files).
1. **EVERY individual element/part MUST be verified before merging**:
   - For **EACH** `.bbmodel` part (both hero models AND every secondary prop in `<subject>_parts/`), call `bb_capture_viewport({ filePath })` (defaults to `angle: "all"` — an offline 8-direction labeled PNG composite: `ISO`, `FRONT`, `BACK`, `TOP`, `ISO BACK`, `LEFT`, `RIGHT`, `BOTTOM`).
   - If a `.bbmodel` contains multiple distinct groups/elements inside a single file, also pass `perElement: true` (or `isolate: "<groupName>"`) so **every separate element** is rendered offline in isolation from all 8 directions.
2. Inspect the returned 8-direction offline PNG render(s) directly (or open `savedPath` with `read_file`) and **compare every angle directly side-by-side against that element's generated reference image**.
3. Run a ruthless fidelity checklist across **all 8 directions**:
   - Do the **overall proportions, posture, and silhouette** match the reference image from front, back, left, right, top, and bottom?
   - **Precision Fit, Alignment & Seam Check (CRITICAL — ZERO TOLERANCE)**: Run `bb_audit_model({ filePath, fix: true })` (which audits BOTH cubes and meshes and reports exact `coplanarPairs`, `duplicateMeshFaces`, and `orphanVertices`) and inspect EVERY joint, corner, tilted-to-vertical seam, trim strip, and mounted attachment across all 8 directions — plus close-up renders using `bb_capture_viewport({ filePath, focus: "<elementOrGroup>", zoom: 1.5, yaw: 135, pitch: 25, cellSize: 768 })` and interior X-ray renders using `exclude: ["<outerShellOrGlass>"]`! Verify:
     - **Zero** air gaps, open triangular corner holes, or detached/floating pieces.
     - **Zero** misaligned/off-center trims, brackets, or fixtures overlapping adjacent frames or openings.
     - **Zero** interpenetration or clipping (especially solid interior elements poking through curved, angled, or semi-transparent outer panels).
   - **Mandatory Transparency Check (CRITICAL)**: Verify in the offline PNG render (which composites true alpha transparency) that **EVERY glass or naturally translucent surface is genuinely see-through** (`#RRGGBBAA` alpha) showing the recessed interior/background behind it — NEVER opaque painted rectangles!
   - **Geometry Style Fidelity Check (CRITICAL)**:
     - If **Smooth & Curved Low-Poly** was chosen: are all rounded/cylindrical/conical/spherical volumes genuinely smooth (`12–16` sides via `bb_generate_shape`) and are all diagonal, tapered, or angled edges clean rotated slabs or `bb_add_mesh` wedges — with **ZERO jagged Minecraft-style voxel staircases** or harsh unchamfered 90° corners?
     - If **Classic Blocky / Voxel** was chosen: is the silhouette crisp, cohesive, and richly detailed in authentic blocky/voxel style without accidental gaps or flat under-detailed faces?
   - Is the **geometric density high enough** (no bare rectangular boxes where the reference has stepped/beveled edges, layered armor/carapace, protruding bones/ribs, joint cuffs, micro-attachments, fangs, or asymmetric reliefs)?
   - Is **every visible detail** present (micro-geometry, asymmetry, limbs/joints, face, trims, glowing/organic parts)?
   - Do the **textures** match the reference's pixel-art richness, color tones, weathering, and patterns — with **zero** flat untextured surfaces, **zero** Z-fighting, and **zero** UV overlap?
4. **If ANY part looks wrong, sparse, simplified, flat, detached, overlapping, or doesn't match the reference image**: inspect exact world bounding boxes with `bb_inspect_model({ filePath, detailed: true, filter: "<part>" })`, perform a targeted surgical refinement pass using **`bb_edit_element`**, **`bb_delete_elements`**, **`bb_transform_elements`** (`translate`/`scale`/`rotate`/`mirrorX`), `bb_add_cubes`/`bb_add_mesh` + `bb_auto_pack_uv` + `bb_paint_batch` + `bb_audit_model(fix: true)`, then re-run `bb_capture_viewport({ filePath })` (all 8 directions + close-up on fixed seams) to verify the fix before moving on or merging.

## Phase 4: Final Scene Assembly (Modular Mode)
1. Only **after every separate element** in `<subject>_parts/` has passed its 8-direction visual QA against its reference image, call `bb_merge_models` to combine all parts into `<workspace>/<subject>.bbmodel` with exact `offset`, `scale`, and `rotation`.
2. Open `<workspace>/<subject>.bbmodel` in TauCode (`tabs.cjs open editor "<combined-path>"`) and verify the assembled scene with `bb_capture_viewport({ filePath: "<combined-path>", perElement: true })` (8-direction full render + 8-direction per-element isolated renders) to confirm all joined parts align cleanly without wrong pieces or overlaps.

## Exporting & Converting `.bbmodel` to Standard 3D Formats (`bb_export_model`)
Whenever the user asks to convert or export a `.bbmodel` file (no need to run Phases 0–4 for pure conversion requests), call `bb_export_model` directly:
- **Supported formats**:
  - `glb` *(default / recommended)* — glTF 2.0 binary with lossless embedded pixel-art PNG textures (`NearestFilter`, accurate `alphaMode`) and full animations (Molang, Catmull-Rom, Step, ZYX Euler → Quaternion continuity).
  - `gltf` — self-contained glTF 2.0 JSON with embedded textures and animations.
  - `obj` — Wavefront `.obj` + `.mtl` + lossless `.png` textures (static mesh, no animations).
  - `stl` — Binary `.stl` for 3D printing / CAD (static geometry only).
- **Available options**:
  - `filePath` *(required)*: source `.bbmodel` path.
  - `format`: `"glb" | "gltf" | "obj" | "stl"` (inferred from `outputPath` if omitted; defaults to `"glb"`).
  - `outputPath`: optional custom destination path (defaults to same folder as `filePath`).
  - `scale`: custom scale multiplier (default `1`).
  - `fps`: animation baking FPS for Molang/splines (default `60`).
  - `includeTextures`: `true` (default) or `false` (export untextured).
  - `includeAnimations`: `true` (default) or `false` (static export).
  - `animation`: export **only** a specific animation clip by name.
  - `splitAnimations`: when `true` and the model has multiple animations, writes one separate file per animation (`<name>_<anim>.<ext>`).

## MCP Tool Quick-Reference (`ServerName: "bbmodel-mcp-server"`)
- `bb_create_model`: `{ filePath, name, modelFormat?: "free", resolutionWidth?: 128, resolutionHeight?: 128 }`
- `bb_generate_shape` **(PREFERRED for radial/curved primitives — NEVER replace with ad-hoc Python scripts)**: `{ filePath, shape: "cylinder"|"prism"|"octagon"|"cone"|"torus"|"ring"|"sphere"|"arch", name?, group?, origin?: [x,y,z], centered?: true, axis?: "x"|"y"|"z", radius?: 8, topRadius?: 0, tubeRadius?: 2, height?: 16, thickness?: 2, sides?: 12, layers?: 8, arcAngle?: 180, hollow?: false, texture?: 0 }` *(centers on `origin` by default; set `centered: false` to start at `origin[axis]` and extend positively; run `bb_auto_pack_uv` + `bb_paint_batch` + `bb_audit_model(fix: true)` afterward)*
- `bb_build_part` **(PREFERRED — 1-call batch)**: `{ filePath, name?, createNew?: false, groups?: [{ name, origin?, rotation?, parent? }], cubes?: [{ name, from, to, origin?, rotation?, inflate?, group? }], defaultGroup?, meshes?: [...], packUv?: true, padding?: 1, texelDensity?: 2, textureBackground?: "#2b2d31", paints?: [{ elementName?, elements?: ["cube1","cube2"], faces?: ["all"], ops: [...] }], auditFix?: true }`
- `bb_paint_batch` **(PREFERRED painter — supports 8-digit RGBA `#RRGGBBAA` for real transparency)**: `{ filePath, items: [{ elementName?, elements?: [...], faces?: ["all"|"north"|"south"|"east"|"west"|"up"|"down"], ops: [{ type: "fill"|"rect"|"border"|"pixel"|"noise"|"stone"|"brick"|"wood"|"stripes"|"checker"|"gradient", color, secondaryColor?, x?, y?, w?, h?, thickness?, strength?, stripeWidth?, horizontal?, cellSize? }] }] }`
- `bb_add_group`: `{ filePath, name, origin?, rotation?, parent? }`
- `bb_add_cubes`: `{ filePath, defaultGroup?, cubes: [...] }`
- `bb_add_mesh`: `{ filePath, name, origin?, rotation?, group?, vertices, faces }`
- `bb_edit_element` **(surgical in-place repair for cubes & meshes)**: `{ filePath, name, newName?, from?, to?, origin?, rotation?, inflate?, group?, visibility?, texture?, vertices?, removeVertices?, faces?, removeFaces?, replaceGeometry?: false }`
- `bb_delete_elements`: `{ filePath, names: ["elOrGroup1", ...] }`
- `bb_transform_elements` **(supports cubes & meshes)**: `{ filePath, names, translate?, scale?: number|[sx,sy,sz], rotate?: [rx,ry,rz], pivot?: [x,y,z], mirrorX?, duplicate? }`
- `bb_auto_pack_uv`: `{ filePath, textureIndex?: 0, padding?: 1, texelDensity?: 2 }`
- `bb_create_texture`: `{ filePath, name?, width?, height?, background?, ops? }`
- `bb_paint_uv_face`: `{ filePath, elementName, faces?, ops }`
- `bb_create_animation` / `bb_add_keyframes` / `bb_apply_animation_preset` *(ONLY if user explicitly requests animations)*
- `bb_audit_model` **(audits BOTH cubes & meshes; returns `coplanarPairs`, `meshZFighting`, `duplicateMeshFaces`, `orphanVertices`)**: `{ filePath, fix?: true, fixUv?: false }`
- `bb_merge_models`: `{ outputPath, name?, parts: [{ filePath, groupName?, offset?, scale?, rotation? }] }`
- `bb_inspect_model`: `{ filePath, detailed?: false, filter?: string, includeVertices?: false }` *(set `detailed: true` or `filter` to get world-space `bbox`, `group`, `rotation`, and geometry stats for every cube and mesh)* / `bb_list_open_viewers`
- `bb_export_model`: `{ filePath, format?: "glb"|"gltf"|"obj"|"stl", outputPath?, scale?: 1, fps?: 60, includeTextures?: true, includeAnimations?: true, animation?: string, splitAnimations?: false }`
- `bb_capture_viewport` **(OFFLINE PNG RENDER — primary Visual QA & close-up tool, no live viewer needed)**: `{ filePath, angle?: "all"|"iso"|"iso_back"|"front"|"back"|"left"|"right"|"top"|"bottom", isolate?: string|string[], exclude?: string|string[], focus?: string|[x,y,z], center?: [x,y,z], zoom?: number, yaw?: number, pitch?: number, perElement?: boolean, cellSize?: number, white?: boolean }` *(defaults to `"all"` 8-direction labeled offline PNG render with true alpha transparency; use `focus`/`center`/`zoom`/`yaw`/`pitch` for close-up seam checks and `exclude` to hide outer shells when inspecting interiors)*
- `bb_export_png`: `{ filePath, outputPath, view?: "three-quarter"|"three-quarter-back"|"front"|"back"|"left"|"right"|"top"|"bottom", size?: 1600, white?: false }` *(for explicit user PNG export to disk)*
