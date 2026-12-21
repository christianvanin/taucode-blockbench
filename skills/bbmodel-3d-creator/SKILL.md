---
version: 1.0.2
name: bbmodel-3d-creator
description: >-
  MANDATORY SKILL FOR 3D .bbmodel MODELING, TEXTURING, ANIMATION & 3D FORMAT CONVERSION/EXPORT:
  Use whenever the user asks to create, design, texture, rig, animate, or convert/export a 3D model
  (.bbmodel) to standard 3D formats (.glb, .gltf, .obj, .stl) in TauCode IDE. Enforces confirmation
  & modular breakdown, per-object low-poly reference images, strict 1:1 visual fidelity to the
  reference image (zero-laziness geometry & rich layered pixel-art textures), procedural primitives
  via bb_generate_shape (Shape Generator), token-efficient batch modeling (bb_build_part /
  bb_paint_batch), strict anti-Z-fighting and non-overlapping UV texture rules, side-by-side
  viewport screenshot QA refinement, final scene assembly via bb_merge_models, and lossless
  multi-format export via bb_export_model.
---

# Blockbench 3D Studio (`.bbmodel`) — AI Creation Runbook

> **CORE MANDATE — 1:1 VISUAL FIDELITY & HIGH-DENSITY SCULPTED GEOMETRY:**
> Your #1 goal is to make the 3D `.bbmodel` **virtually identical to the reference image** with **high geometric density and sculpted 3D forms**, without omitting a single visible detail — silhouette, proportions, posture, asymmetry, layered 3D reliefs, small attachments, color palette, and rich pixel-art texture shading.
> - **Batching saves tool calls, NEVER cube count or visual quality.** Putting 80–250+ well-crafted cubes and rich multi-op pixel-art paints inside `bb_build_part` / `bb_add_cubes` + `bb_paint_batch` costs the same number of tool turns as a lazy 20-cube model — so **NEVER simplify forms or skip geometric detail**.
> - **NEVER** read, list, or inspect `taucode.blockbench` source files (`mcp/*`, `viewer/*`). Use the Quick-Reference below directly.
> - **ADAPTIVE SUBAGENT EFFORT**: Keep `Model: "inherit"` (the user's max model) for reference analysis, hero modeling/texturing, and visual QA; only use `Model: "flash"` when delegating simple mechanical steps (e.g., merging).

## Phase 0: Mandatory Confirmation, Reference Mode & Modular Breakdown Gate
1. **Extension Confirmation**: Whenever the user asks to **create a 3D model** OR a **project requires a 3D model** (and has not explicitly requested `.bbmodel` / Blockbench 3D Studio), **ask the user first** whether they want to use **Blockbench 3D Studio (`.bbmodel`)**.
2. **Multi-Element Modular Breakdown Check**: If the 3D subject has distinct secondary elements (e.g., fighter jets/helicopters on an aircraft carrier; cars/characters around a building), **ask the user** whether they want them built as **modular separate parts** (each object gets its own reference + `.bbmodel` inside `<subject>_parts/`, then assembled into `<subject>.bbmodel`) or as a single simple `.bbmodel`.
3. **Reference Mode Check (skip if user already provided a reference image)**: Ask the user whether they want to use:
   - **Reference Image** (generate a dedicated low-poly reference image for each object)
   - **Reference Description** (create a detailed textual visual blueprint without generating images)
   - **None** (build directly from the prompt with no reference image or extra reference description)
4. Wait for the user's answer before calling `image-generator` or `bbmodel-mcp-server` tools.

## Phase 1: Per-Object Reference & Visual Deconstruction
- **Path A — User chose Reference Image**:
  - **ONE REFERENCE IMAGE PER OBJECT**: Invoke `image-generator` to generate **EXACTLY ONE (1) dedicated low-poly Blockbench-style reference image for EACH individual object** (1 per object, never v2/v3 duplicates). State explicitly: *"Generate EXACTLY ONE image of this single object isolated on a dark charcoal background and return its file path immediately. Do NOT generate multiple variations."*
  - Follow [references/style-prompt-guide.md](references/style-prompt-guide.md).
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
     - **Rotated Sub-Cubes, Shape Generator & Meshes**: Use **`bb_generate_shape` (MANDATORY for radial/curved primitives)** instead of hand-calculating rotations or writing ad-hoc scripts whenever any part or sub-component is cylindrical, prismatic, octagonal, conical, spherical, ring-shaped, toroidal, or arched. Then layer sculpted details on top with `bb_build_part` / `bb_add_cubes`, followed by `bb_auto_pack_uv`, `bb_paint_batch`, and `bb_audit_model(fix: true)`. Use rotated sub-cubes (or `bb_add_mesh`) for diagonal slopes, angled facets, and asymmetric silhouettes.
       - Primitive selection: solid/hollow cylindrical volumes → `cylinder` (`hollow: true` + `thickness`) · regular polygonal prisms → `prism` (`sides`) · 8-sided rings/bases → `octagon` · tapered volumes/frustums → `cone` (`topRadius > 0` for truncated) · spherical/elliptical-layered volumes → `sphere` (`hollow: true` optional) · flat hollow circles → `ring` · closed tubular loops → `torus` · partial curved spans → `arch` (`arcAngle`).
     - **Anti-Z-Fighting**: NEVER place two cube faces on the same plane — protrude layered details by `0.05`–`0.25` units (see [references/anti-overlap-checklist.md](references/anti-overlap-checklist.md)).
  3. **Rich Layered Pixel-Art Texturing Rules (NO LAZY FLAT FILLS)**:
     - **STRICTLY FORBIDDEN**: Painting main body parts, limbs, stone, wood, flesh, or metal with a single flat `fill` color when the reference image has pixel-art variation, shading, weathering, bands, cracks, moss, dirt, or highlights.
     - Pack UVs with `packUv: true`, `padding: 1`, and **`texelDensity: 2`** (or `1` only for tiny simple props) so every face has enough pixels for crisp Blockbench pixel-art detail.
     - Build **layered paint stacks** in `bb_build_part` / `bb_paint_batch` on every visible element:
       1. Base `fill` (exact sampled hue from the reference)
       2. Surface texture (`noise`, `stone`, `wood`, `gradient`, or `stripes`) to match the mottled/weathered/banded look of the reference
       3. Structural edges & shading (`border` for bevel/AO edge darkening, `rect` for bands/plates/wounds/bones/patches)
       4. Crisp micro-details (`pixel` ops for cracks, moss flecks, grime, bone highlights, glowing drips, rivets, eye pupils/glow)
     - **Per-Face Painting**: Paint `north`, `south`, `east`, `west`, `up`, `down` separately whenever the reference shows distinct features on specific faces (e.g., eyes/mouth on `north`, rib/back markings on `up`, bone rings & dirt bands on leg segments, glowing wounds on specific sides).
  4. **Batch Execution**: When a part contains radial/curved primitives, call `bb_generate_shape` first for each primitive, then add custom sculptural cubes via `bb_build_part` (with `createNew: false`, `auditFix: true`) and finish with `bb_paint_batch`. For purely boxy/angular parts, build and paint in **1–2 rich batch calls** (`bb_build_part` with `auditFix: true`, plus `bb_paint_batch` if needed for intricate per-face pixel art). **Do NOT write external Python/Node scripts to generate basic cylinders, prisms, octagons, cones, tori, rings, spheres, or arches — always use `bb_generate_shape`.**
  5. **Animations (ONLY IF EXPLICITLY REQUESTED)**: Do **NOT** create any animations unless the user explicitly asks for them. Leave `animations: []` by default.

## Phase 3.5: Mandatory All-Direction & Per-Element Visual QA
1. **EVERY individual element/part MUST be verified before merging**:
   - For **EACH** `.bbmodel` part (both hero models AND every secondary prop in `<subject>_parts/`), call `bb_capture_viewport({ filePath })` (which defaults to `angle: "all"` — an 8-direction labeled composite render: `ISO`, `FRONT`, `BACK`, `TOP`, `ISO BACK`, `LEFT`, `RIGHT`, `BOTTOM`).
   - If a `.bbmodel` contains multiple distinct groups/elements inside a single file, also pass `perElement: true` (or `isolate: "<groupName>"`) so **every separate element** is rendered in isolation from all 8 directions.
2. Open the captured 8-direction render(s) with `read_file` (or inspect the returned image directly) and **compare every angle directly side-by-side against that element's generated reference image**.
3. Run a ruthless fidelity checklist across **all 8 directions**:
   - Do the **overall proportions, posture, and silhouette** match the reference image from front, back, left, right, top, and bottom?
   - Are there **any wrong, misplaced, floating, or detached pieces** visible from the back, sides, top, or bottom?
   - Is the **geometric density high enough** (no bare rectangular boxes where the reference has stepped/beveled edges, layered armor/carapace, protruding bones/ribs, joint cuffs, micro-attachments, fangs, or asymmetric reliefs)?
   - Is **every visible detail** present (micro-geometry, asymmetry, limbs/joints, face, trims, glowing/organic parts)?
   - Do the **textures** match the reference's pixel-art richness, color tones, weathering, and patterns — with **zero** flat untextured surfaces, **zero** Z-fighting, and **zero** UV overlap?
4. **If ANY part looks wrong, sparse, simplified, flat, detached, or doesn't match the reference image**: perform a targeted **geometry + texture refinement pass** (`bb_add_cubes` + `bb_auto_pack_uv` + `bb_paint_batch` + `bb_audit_model(fix: true)`), then re-run `bb_capture_viewport({ filePath })` (all 8 directions) to verify the fix before moving on or merging.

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
- `bb_paint_batch` **(PREFERRED painter)**: `{ filePath, items: [{ elementName?, elements?: [...], faces?: ["all"|"north"|"south"|"east"|"west"|"up"|"down"], ops: [{ type: "fill"|"rect"|"border"|"pixel"|"noise"|"stone"|"brick"|"wood"|"stripes"|"checker"|"gradient", color, secondaryColor?, x?, y?, w?, h?, thickness?, strength?, stripeWidth?, horizontal?, cellSize? }] }] }`
- `bb_add_group`: `{ filePath, name, origin?, rotation?, parent? }`
- `bb_add_cubes`: `{ filePath, defaultGroup?, cubes: [...] }`
- `bb_add_mesh`: `{ filePath, name, origin?, rotation?, group?, vertices, faces }`
- `bb_transform_elements`: `{ filePath, names, translate?, mirrorX?, duplicate? }`
- `bb_auto_pack_uv`: `{ filePath, textureIndex?: 0, padding?: 1, texelDensity?: 2 }`
- `bb_create_texture`: `{ filePath, name?, width?, height?, background?, ops? }`
- `bb_paint_uv_face`: `{ filePath, elementName, faces?, ops }`
- `bb_create_animation` / `bb_add_keyframes` / `bb_apply_animation_preset` *(ONLY if user explicitly requests animations)*
- `bb_audit_model`: `{ filePath, fix?: true, fixUv?: false }`
- `bb_merge_models`: `{ outputPath, name?, parts: [{ filePath, groupName?, offset?, scale?, rotation? }] }`
- `bb_inspect_model` / `bb_list_open_viewers`
- `bb_export_model`: `{ filePath, format?: "glb"|"gltf"|"obj"|"stl", outputPath?, scale?: 1, fps?: 60, includeTextures?: true, includeAnimations?: true, animation?: string, splitAnimations?: false }`
- `bb_capture_viewport`: `{ filePath?, angle?: "all"|"iso"|"iso_back"|"front"|"back"|"left"|"right"|"top"|"bottom"|"current", isolate?: string, perElement?: boolean, cellSize?: number, animation?, time?, wireframe?, grid?, reload?: true }` *(defaults to `"all"` 8-direction composite render)*
