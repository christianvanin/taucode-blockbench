---
version: 1.0.1
name: bbmodel-3d-creator
description: >-
  MANDATORY SKILL FOR 3D .bbmodel MODELING, TEXTURING & ANIMATION:
  Use whenever the user asks to create, design, texture, rig, or animate a 3D model (.bbmodel)
  in TauCode IDE. Enforces confirmation & modular breakdown, per-object low-poly reference images,
  strict 1:1 visual fidelity to the reference image (zero-laziness geometry & rich layered pixel-art
  textures), token-efficient batch modeling (bb_build_part / bb_paint_batch), strict anti-Z-fighting
  and non-overlapping UV texture rules, side-by-side viewport screenshot QA refinement, and final
  scene assembly via bb_merge_models.
---

# Blockbench 3D Studio (`.bbmodel`) — AI Creation Runbook

> **CORE MANDATE — 1:1 VISUAL FIDELITY & HIGH-DENSITY SCULPTED GEOMETRY:**
> Your #1 goal is to make the 3D `.bbmodel` **virtually identical to the reference image** with **high geometric density and sculpted 3D forms**, without omitting a single visible detail — silhouette, proportions, posture, asymmetry, layered 3D reliefs, small attachments, color palette, and rich pixel-art texture shading.
> - **Batching saves tool calls, NEVER cube count or visual quality.** Putting 80–250+ well-crafted cubes and rich multi-op pixel-art paints inside `bb_build_part` / `bb_add_cubes` + `bb_paint_batch` costs the same number of tool turns as a lazy 20-cube model — so **NEVER simplify forms or skip geometric detail**.
> - **NEVER** read, list, or inspect `taucode.blockbench` source files (`mcp/*`, `viewer/*`). Use the Quick-Reference below directly.
> - **ADAPTIVE SUBAGENT EFFORT**: Keep `Model: "inherit"` (the user's max model) for reference analysis, hero modeling/texturing, and visual QA; only use `Model: "flash"` when delegating simple mechanical steps (e.g., merging).

## Phase 0: Mandatory Confirmation & Modular Breakdown Gate
1. **Extension Confirmation**: Whenever the user asks to **create a 3D model** OR a **project requires a 3D model** (and has not explicitly requested `.bbmodel` / Blockbench 3D Studio), **ask the user first** whether they want to use **Blockbench 3D Studio (`.bbmodel`)**.
2. **Multi-Element Modular Breakdown Check**: If the 3D subject has distinct secondary elements (e.g., fighter jets/helicopters on an aircraft carrier; cars/characters around a building), **ask the user** whether they want them built as **modular separate parts** (each object gets its own reference image + `.bbmodel` inside `<subject>_parts/`, then assembled into `<subject>.bbmodel`) or as a single simple `.bbmodel`.
3. Wait for the user's answer before calling `bbmodel-mcp-server` tools.

## Phase 1: Mandatory Per-Object Reference Image & Detailed Visual Deconstruction
- **Path A — Text description only (no image)**:
  - **ONE REFERENCE IMAGE PER OBJECT**: Invoke `image-generator` to generate **EXACTLY ONE (1) dedicated low-poly Blockbench-style reference image for EACH individual object** (1 per object, never v2/v3 duplicates). State explicitly: *"Generate EXACTLY ONE image of this single object isolated on a dark charcoal background and return its file path immediately. Do NOT generate multiple variations."*
  - Follow [references/style-prompt-guide.md](references/style-prompt-guide.md).
- **Path B — User provided a reference image**:
  - Do NOT regenerate; use the user's image directly.
- **MANDATORY VISUAL INSPECTION (`read_file`) BEFORE MODELING**:
  - Always inspect the reference image with `read_file` and internally inventory **every visible detail** before creating any cubes:
    1. **Exact Silhouette & Proportions**: relative sizes of head/torso/abdomen/hull/roof, exact stance/posture, angles of limbs/wings/appendages, tapering tips, and any intentional asymmetry.
    2. **Every Structural & Micro Detail**: articulated multi-segment limbs (e.g., coxa/femur/tibia/tarsus joints with joint collars), fangs/mandibles/claws, layered armor plates, exposed bones/ribs, cracks/wounds, dripping ooze/slime, trims, rivets, vents, antennas, glowing nodes.
    3. **Full Pixel-Art Palette & Surface Patterns**: exact base hues, dark crevice shades, weathered/mossy/dirty mottling, bone/metal highlights, bands/stripes on limbs, face/eye layout, and glowing accents.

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
     - **Rotated Sub-Cubes & Meshes**: Use rotated sub-cubes (or `bb_add_mesh`) for diagonal slopes, fangs, spikes, horns, sloped armor, crystals, and curved crests so the silhouette is razor-accurate from every angle.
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
  4. **Batch Execution**: Build and paint in **1–2 rich batch calls** (`bb_build_part` with `auditFix: true`, plus `bb_paint_batch` if needed for intricate per-face pixel art) so you stay fast while delivering maximum visual fidelity.
  5. **Animations (ONLY IF EXPLICITLY REQUESTED)**: Do **NOT** create any animations unless the user explicitly asks for them. Leave `animations: []` by default.

## Phase 3.5: Mandatory Side-by-Side Visual QA & Refinement Pass
1. Capture viewport screenshots with `bb_capture_viewport`:
   - Hero / standalone model: capture **`"iso"`**, **`"front"`**, and **`"top"`** (plus `"left"` if side details matter).
   - Small secondary prop: capture **`"iso"`**.
2. Open the captured screenshot(s) with `read_file` and **compare them directly side-by-side against the reference image**.
3. Run a ruthless fidelity checklist:
   - Do the **overall proportions, posture, and silhouette** match the reference?
   - Is the **geometric density high enough** (no bare rectangular boxes where the reference has stepped/beveled edges, layered armor/carapace, protruding bones/ribs, joint cuffs, micro-attachments, fangs, or asymmetric reliefs)?
   - Is **every visible detail** present (micro-geometry, asymmetry, limbs/joints, face, trims, glowing/organic parts)?
   - Do the **textures** match the reference's pixel-art richness, color tones, weathering, and patterns — with **zero** flat untextured surfaces, **zero** Z-fighting, and **zero** UV overlap?
4. **If ANY part looks too blocky/sparse, simplified, flat, or off-color**: perform a targeted **geometry + texture refinement pass** (`bb_add_cubes` + `bb_auto_pack_uv` + `bb_paint_batch` + `bb_audit_model(fix: true)`), then re-capture `"iso"` to verify the fix before finishing.

## Phase 4: Final Scene Assembly (Modular Mode)
1. Call `bb_merge_models` to combine all parts from `<subject>_parts/` into `<workspace>/<subject>.bbmodel` with exact `offset`, `scale`, and `rotation`.
2. Open `<workspace>/<subject>.bbmodel` in TauCode (`tabs.cjs open editor "<combined-path>"`) and verify with `bb_capture_viewport` (`"iso"`, `"front"`, `"top"`).

## MCP Tool Quick-Reference (`ServerName: "bbmodel-mcp-server"`)
- `bb_create_model`: `{ filePath, name, modelFormat?: "free", resolutionWidth?: 128, resolutionHeight?: 128 }`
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
- `bb_inspect_model` / `bb_list_open_viewers` / `bb_export_model`
- `bb_capture_viewport`: `{ filePath?, angle?: "iso"|"front"|"back"|"left"|"right"|"top"|"bottom"|"current", animation?, time?, wireframe?, grid?, reload?: true }`
