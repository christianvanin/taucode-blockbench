# Blockbench 3D Studio for TauCode IDE

A native **TauCode IDE** extension for viewing, modeling, texturing, and animating low-poly **`.bbmodel`** 3D assets directly inside the editor, powered by a dedicated **MCP Server** and an **AI Creation Skill**.

> **Open-Source Attribution:** Created by **christianvanin**, based on the open-source [Blockbench](https://github.com/JannisX11/blockbench) project by **JannisX11** (licensed under GPL-3.0).

---

## Showcase

![Blockbench 3D Studio Example](assets/showcase.png)

> **Generation Example Stats:** Generated in **~15 minutes** on the **Gemini Pro** plan using the **Hydrogen (High Reasoning)** model, consuming only **~4%** of the 5-hour usage quota.

---

## Features

- **Native `.bbmodel` 3D Viewer Tab**:
  - Automatically opens whenever you click a `.bbmodel` / `.bbmodels` file in TauCode.
  - Pixel-art crisp rendering (`NearestFilter`), orbit camera, fit-to-view, wireframe, reference grid, JSON code view, and full animation playback controls (Play/Pause, clip selector, timeline scrubber, speed, loop).
  - Automatically adapts to TauCode's **Light / Dark theme** and **IDE language** (`en`, `it`, `fr`, `de`, `es`).
  - Live-reload & real-time viewport screenshot bridge (`127.0.0.1:4195`).
- **Dedicated MCP Server (`bbmodel-mcp-server`)**:
  - `19` deterministic tools for 3D modeling, pixel-art texturing, non-overlapping UV auto-packing, anti-Z-fighting geometry auditing, multi-part scene merging (`bb_merge_models`), token-efficient batch building (`bb_build_part`, `bb_paint_batch`), and real-time PNG viewport screenshots (`bb_capture_viewport`).
  - Pre-bundled standalone `mcp/server.cjs` (runs immediately with Node.js, zero `npm install` required) plus full readable source in [`mcp/src/`](mcp/src/).
- **AI Skill (`bbmodel-3d-creator`)**:
  - Guides AI agents through modular multi-part design, per-object low-poly reference image generation, strict anti-Z-fighting & non-overlapping UV rules, live tab preview, and real-time visual verification.

---

## Installation in TauCode IDE

1. Open **Settings → Extensions** in TauCode IDE.
2. Install from the **Awesome** registry, **or** click **Install Extension → From Git URL** and paste:
   ```text
   https://github.com/christianvanin/taucode-blockbench
   ```
3. Enable **Blockbench 3D Studio** — TauCode automatically registers the `.bbmodel` viewer, MCP server, and AI skill.

---

## Repository Structure

```text
taucode-blockbench/
├── taucode-extension.json          # TauCode extension manifest (multilingual)
├── assets/                         # Light & dark SVG icons
├── viewer/                         # CSP-safe Three.js .bbmodel viewer + animation player
├── mcp/
│   ├── server.cjs                  # Pre-built standalone MCP server bundle
│   └── src/                        # Full readable Node.js MCP server source code
└── skills/
    └── bbmodel-3d-creator/         # AI creation runbook & reference guides
```

## License

Licensed under the [GNU General Public License v3.0 (GPL-3.0)](LICENSE).
