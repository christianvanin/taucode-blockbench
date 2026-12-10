---
version: 1.0.0
name: bbmodel-3d-creator
description: >-
  MANDATORY SKILL FOR 3D .bbmodel MODELING, TEXTURING & ANIMATION:
  Use whenever the user asks to create, design, texture, rig, or animate a 3D model (.bbmodel)
  in TauCode IDE. Enforces confirmation & modular breakdown, per-object low-poly reference images,
  token-efficient batch modeling (bb_build_part / bb_paint_batch), strict anti-Z-fighting and
  non-overlapping UV texture rules, real-time viewport screenshot verification, and final scene
  assembly via bb_merge_models.
---

# Blockbench 3D Studio (`.bbmodel`) — AI Creation Runbook

> **STRICT EFFICIENCY & TOKEN-SAVING RULES:**
> 1. **NEVER** read, list, or inspect `taucode.blockbench` source files (`mcp/*`, `viewer/*`). Use the Quick-Reference below directly.
> 2. **MINIMIZE TURNS WITH BATCH TOOLS**: Prefer **`bb_build_part`** (1 single call to create groups + cubes + UV pack + texture + paint + audit!) or **`bb_add_cubes` + `bb_paint_batch`** instead of calling `bb_add_group` / `bb_paint_uv_face` one element at a time.
> 3. **ADAPTIVE SUBAGENT EFFORT**: Keep `Model: "inherit"` (the user's max model) for complex hero architecture & visual QA; when delegating simple secondary props or mechanical batch painting/merging to a subagent, use `Model: "flash"` (or `"flash_lite"` for trivial steps) to save tokens without exceeding the user's selected tier.
> 4. **TARGETED SCREENSHOTS**: Take **1** `"iso"` screenshot for small secondary props and **2–3** (`"iso"`, `"front"`, `"top"`) for the hero/final assembled model.

## Phase 0: Mandatory Confirmation & Modular Breakdown Gate
1. **Extension Confirmation**: Whenever the user asks to **create a 3D model** OR a **project requires a 3D model** (and has not explicitly requested `.bbmodel` / Blockbench 3D Studio), **ask the user first** whether they want to use **Blockbench 3D Studio (`.bbmodel`)**.
2. **Multi-Element Modular Breakdown Check**: If the 3D subject has distinct secondary elements (e.g., fighter jets/helicopters on an aircraft carrier; cars/characters around a building), **ask the user** whether they want them built as **modular separate parts** (each object gets its own reference image + `.bbmodel` inside `<subject>_parts/`, then assembled into `<subject>.bbmodel`) or as a single simple `.bbmodel`.
3. Wait for the user's answer before calling `bbmodel-mcp-server` tools.

## Phase 1: Mandatory Per-Object Two-Path Visual Reference Sequence
- **Path A — Text description only (no image)**:
  - **ONE REFERENCE IMAGE PER OBJECT**: Invoke `image-generator` to generate **EXACTLY ONE (1) dedicated low-poly Blockbench-style reference image for EACH individual object** (1 per object, never v2/v3 duplicates). State explicitly: *"Generate EXACTLY ONE image of this single object isolated on a dark charcoal background and return its file path immediately. Do NOT generate multiple variations."*
  - Follow [references/style-prompt-guide.md](references/style-prompt-guide.md).
- **Path B — User provided a reference image**:
  - Do NOT regenerate; analyze proportions, palette, and details directly.

## Phase 2 & 3: Token-Efficient Build, Live-View & Texture (Anti-Overlap)
- **Folder Organization (Modular Mode)**: Save individual parts in `<workspace>/<subject>_parts/<object_name>.bbmodel`.
- **For EACH object**:
  1. Call `bb_create_model(filePath, name)` and **IMMEDIATELY open its live tab**:
     ```bash
     node ~/.gemini/config/skills/taucode-tabs/scripts/tabs.cjs open editor "<absolute-filePath>"
     ```
  2. Call **`bb_build_part`** in **1 single call** (passing `groups`, `cubes`, `meshes`, `packUv: true`, `textureBackground`, `paints`, `auditFix: true`) — or at most 1 `bb_add_cubes` + 1 `bb_auto_pack_uv` + 1 `bb_paint_batch` for very large models. **NEVER** place two cube faces on the same plane (protrude layered details by `0.05`–`0.25` units; see [references/anti-overlap-checklist.md](references/anti-overlap-checklist.md)).
  3. **Animations (ONLY IF EXPLICITLY REQUESTED)**: Do **NOT** create any animations unless the user explicitly asks for them. Leave `animations: []` by default.
  4. Verify with `bb_capture_viewport` (`"iso"` for secondary props; `"iso"` + `"front"` for hero model).

## Phase 4: Final Scene Assembly (Modular Mode)
1. Call `bb_merge_models` to combine all parts from `<subject>_parts/` into `<workspace>/<subject>.bbmodel` with exact `offset`, `scale`, and `rotation`.
2. Open `<workspace>/<subject>.bbmodel` in TauCode (`tabs.cjs open editor "<combined-path>"`) and verify with `bb_capture_viewport`.

## MCP Tool Quick-Reference (`ServerName: "bbmodel-mcp-server"`)
- `bb_create_model`: `{ filePath, name, modelFormat?: "free", resolutionWidth?: 64, resolutionHeight?: 64 }`
- `bb_build_part` **(PREFERRED — 1-call batch)**: `{ filePath, name?, createNew?: false, groups?: [{ name, origin?, rotation?, parent? }], cubes?: [{ name, from, to, origin?, rotation?, inflate?, group? }], defaultGroup?, meshes?: [...], packUv?: true, padding?: 1, texelDensity?: 1, textureBackground?: "#2b2d31", paints?: [{ elementName?, elements?: ["cube1","cube2"], faces?: ["all"], ops: [...] }], auditFix?: true }`
- `bb_paint_batch` **(PREFERRED painter)**: `{ filePath, items: [{ elementName?, elements?: [...], faces?: ["all"], ops: [{ type: "fill"|"rect"|"border"|"pixel"|"noise"|"stone"|"brick"|"wood"|"stripes"|"checker"|"gradient", color, secondaryColor?, x?, y?, w?, h?, thickness?, strength?, stripeWidth?, horizontal?, cellSize? }] }] }`
- `bb_add_group`: `{ filePath, name, origin?, rotation?, parent? }`
- `bb_add_cubes`: `{ filePath, defaultGroup?, cubes: [...] }`
- `bb_add_mesh`: `{ filePath, name, origin?, rotation?, group?, vertices, faces }`
- `bb_transform_elements`: `{ filePath, names, translate?, mirrorX?, duplicate? }`
- `bb_auto_pack_uv`: `{ filePath, textureIndex?: 0, padding?: 1, texelDensity?: 1 }`
- `bb_create_texture`: `{ filePath, name?, width?, height?, background?, ops? }`
- `bb_paint_uv_face`: `{ filePath, elementName, faces?, ops }`
- `bb_create_animation` / `bb_add_keyframes` / `bb_apply_animation_preset` *(ONLY if user explicitly requests animations)*
- `bb_audit_model`: `{ filePath, fix?: true, fixUv?: false }`
- `bb_merge_models`: `{ outputPath, name?, parts: [{ filePath, groupName?, offset?, scale?, rotation? }] }`
- `bb_inspect_model` / `bb_list_open_viewers` / `bb_export_model`
- `bb_capture_viewport`: `{ filePath?, angle?: "iso"|"front"|"back"|"left"|"right"|"top"|"bottom"|"current", animation?, time?, wireframe?, grid?, reload?: true }`
