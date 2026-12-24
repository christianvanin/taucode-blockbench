import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { ViewportBridge } from "./lib/viewport-bridge.js";
import { createEmptyModel, loadModelFile, saveModelFile, addGroup, addCubes, addMesh, editElement, deleteElements, transformElements, inspectModel, mergeModels } from "./lib/bbmodel-engine.js";
import { htmlTool, exportHtml } from "./lib/html.js";
import { exportModel } from "./lib/model-exporter.js";
import { autoPackUv } from "./lib/uv-packer.js";
import { createOrUpdateTexture, paintUvFace, paintUvBatch } from "./lib/texture-painter.js";
import { pngTool, exportPng, renderOfflineViewport, renderOfflineViewportPerElement } from "./lib/png.js";
import { createAnimation, addKeyframes, applyAnimationPreset } from "./lib/animation-builder.js";
import { auditModel } from "./lib/geometry-auditor.js";
import { svgTool, exportSvg } from "./lib/svg.js";
import { shapeTool, generateShape } from "./lib/shape-generator.js";

const bridge = new ViewportBridge(4195);
bridge.start();
const server = new Server({ name: "bbmodel-mcp-server", version: "1.0.0" }, { capabilities: { tools: {} } });

const TOOLS = [
  { name: "bb_create_model", description: "Create a new .bbmodel file.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, modelFormat: { type: "string" }, resolutionWidth: { type: "number" }, resolutionHeight: { type: "number" } }, required: ["filePath"] } },
  htmlTool,
  { name: "bb_build_part", description: "Token-efficient all-in-one batch builder: adds groups, cubes, meshes, auto-packs UVs, creates texture, paints all faces, and audits/fixes Z-fighting in ONE single call.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, createNew: { type: "boolean" }, groups: { type: "array" }, cubes: { type: "array" }, defaultGroup: { type: "string" }, meshes: { type: "array" }, packUv: { type: "boolean" }, padding: { type: "number" }, texelDensity: { type: "number" }, textureBackground: { type: "string" }, paints: { type: "array" }, auditFix: { type: "boolean" } }, required: ["filePath"] } },
  { name: "bb_inspect_model", description: "Inspect .bbmodel hierarchy, stats, and optional detailed per-element world-space bounding boxes, rotations, vertex/face counts, and mesh data.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, detailed: { type: "boolean", description: "When true, includes per-element world-space bbox (min, max, size, center), group path, rotation, and geometry stats." }, filter: { type: "string", description: "Optional case-insensitive substring filter on element or group name (automatically enables detailed output)." }, includeVertices: { type: "boolean", description: "When true with detailed/filter, also returns raw vertices and faces for matching mesh elements." } }, required: ["filePath"] } },
  { name: "bb_add_group", description: "Add/update a bone group.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, origin: { type: "array" }, rotation: { type: "array" }, parent: { type: "string" } }, required: ["filePath", "name"] } },
  { name: "bb_add_cubes", description: "Add cubes in batch.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, defaultGroup: { type: "string" }, cubes: { type: "array" } }, required: ["filePath", "cubes"] } },
  { name: "bb_add_mesh", description: "Add custom low-poly mesh.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, origin: { type: "array" }, rotation: { type: "array" }, group: { type: "string" }, vertices: { type: "object" }, faces: { type: "object" } }, required: ["filePath", "vertices", "faces"] } },
  { name: "bb_edit_element", description: "Edit an existing cube or mesh in-place (update bounds, origin, rotation, group, visibility, texture, or patch/replace mesh vertices and faces).", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string", description: "Existing element name or UUID." }, newName: { type: "string" }, from: { type: "array" }, to: { type: "array" }, origin: { type: "array" }, rotation: { type: "array" }, inflate: { type: "number" }, group: { type: "string" }, visibility: { type: "boolean" }, texture: { type: "number" }, vertices: { type: "object" }, removeVertices: { type: "array" }, faces: { type: "object" }, removeFaces: { type: "array" }, replaceGeometry: { type: "boolean", description: "For meshes, replace all vertices and faces instead of merging." } }, required: ["filePath", "name"] } },
  { name: "bb_delete_elements", description: "Delete existing cubes, meshes, or named groups from a .bbmodel file.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, names: { type: "array", items: { type: "string" }, description: "Element or group names/UUIDs to remove." } }, required: ["filePath", "names"] } },
  { name: "bb_transform_elements", description: "Translate, scale, rotate, duplicate, or mirrorX existing cubes and meshes.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, names: { type: "array" }, translate: { type: "array" }, scale: { description: "Uniform number or [sx, sy, sz] scale vector." }, rotate: { type: "array", description: "Delta [rx, ry, rz] rotation in degrees." }, pivot: { type: "array", description: "Optional [x, y, z] pivot for scaling." }, mirrorX: { type: "boolean" }, duplicate: { type: "boolean" } }, required: ["filePath", "names"] } },
  { name: "bb_auto_pack_uv", description: "Auto-pack non-overlapping UVs.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, textureIndex: { type: "number" }, padding: { type: "number" }, texelDensity: { type: "number" } }, required: ["filePath"] } },
  pngTool,
  { name: "bb_create_texture", description: "Create/update pixel-art texture.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, index: { type: "number" }, width: { type: "number" }, height: { type: "number" }, background: { type: "string" }, ops: { type: "array" } }, required: ["filePath"] } },
  { name: "bb_paint_uv_face", description: "Paint inside one cube's UV region.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, elementName: { type: "string" }, faces: { type: "array" }, ops: { type: "array" } }, required: ["filePath", "elementName", "ops"] } },
  { name: "bb_paint_batch", description: "Token-efficient batch painter: paint multiple elements/faces in ONE single call.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, items: { type: "array" } }, required: ["filePath", "items"] } },
  { name: "bb_create_animation", description: "Create animation clip (ONLY if user explicitly requested animations).", inputSchema: { type: "object", properties: { filePath: { type: "string" }, name: { type: "string" }, length: { type: "number" }, loop: { type: "string" }, snapping: { type: "number" } }, required: ["filePath", "name"] } },
  { name: "bb_add_keyframes", description: "Add keyframes to a bone.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, animationName: { type: "string" }, boneName: { type: "string" }, keyframes: { type: "array" } }, required: ["filePath", "animationName", "boneName", "keyframes"] } },
  { name: "bb_apply_animation_preset", description: "Apply animation preset.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, preset: { type: "string" }, boneName: { type: "string" }, animationName: { type: "string" }, length: { type: "number" }, amplitude: { type: "number" } }, required: ["filePath", "preset", "boneName"] } },
  { name: "bb_audit_model", description: "Audit cubes AND meshes for world-space Z-fighting, coplanar face pairs, duplicate mesh faces, orphan vertices, and UV overlaps/OOB; auto-fixes unrotated coplanar cubes and prunes orphan mesh vertices when fix=true.", inputSchema: { type: "object", properties: { filePath: { type: "string" }, fix: { type: "boolean" }, fixUv: { type: "boolean" } }, required: ["filePath"] } },
  svgTool,
  shapeTool,
  { name: "bb_merge_models", description: "Merge multiple separate .bbmodel files into one combined .bbmodel scene preserving textures, groups, and animations.", inputSchema: { type: "object", properties: { outputPath: { type: "string" }, name: { type: "string" }, parts: { type: "array" } }, required: ["outputPath", "parts"] } },
  {
    name: "bb_export_model",
    description: "Convert/export a .bbmodel file to standard 3D formats (glb, gltf, obj+mtl+png, stl) with lossless pixel-art textures and full animation preservation. Supports custom scale, animation FPS, exporting a single specific animation, splitting multiple animations into separate files, or omitting textures/animations.",
    inputSchema: {
      type: "object",
      properties: {
        filePath: { type: "string", description: "Absolute path to the source .bbmodel file." },
        format: { type: "string", enum: ["glb", "gltf", "obj", "stl"], description: "Target 3D format (default 'glb', or inferred from outputPath extension)." },
        outputPath: { type: "string", description: "Optional destination file path. Defaults to same folder as filePath." },
        scale: { type: "number", description: "Export scale multiplier (default 1)." },
        fps: { type: "number", description: "Animation baking FPS for Molang/spline curves (default 60)." },
        includeTextures: { type: "boolean", description: "Include textures (default true; set false to export untextured)." },
        includeAnimations: { type: "boolean", description: "Include animations for glb/gltf (default true; set false for static export)." },
        animation: { type: "string", description: "Optional animation name to export ONLY that specific animation clip." },
        splitAnimations: { type: "boolean", description: "When true and model has multiple animations, writes one file per animation (<name>_<anim>.<ext>)." }
      },
      required: ["filePath"]
    }
  },
  { name: "bb_list_open_viewers", description: "List open 3D viewer tabs.", inputSchema: { type: "object", properties: {} } },
  { name: "bb_capture_viewport", description: "Offline multi-view PNG visual QA renderer (no open viewer tab or bridge required): renders the .bbmodel directly from all 8 directions or a custom camera angle (yaw/pitch) with full semi-transparent alpha compositing, close-up focus/center/zoom, multi-element isolate, exclude (hide outer shells to inspect interiors), and perElement sheets.", inputSchema: { type: "object", properties: { filePath: { type: "string", description: "Absolute path to the .bbmodel file to render." }, angle: { description: "Default 'all' (8-direction labeled composite). Or specify a single view: 'iso', 'iso_back', 'front', 'back', 'left', 'right', 'top', 'bottom'." }, isolate: { description: "Optional group/element name OR array of names to isolate and render." }, exclude: { description: "Optional group/element name OR array of names to hide (e.g., hide outer glass/shell to inspect interior)." }, focus: { description: "Optional group/element name (or [x,y,z] coordinates) to frame tightly for a close-up inspection while keeping surrounding context visible." }, center: { type: "array", description: "Optional [x, y, z] camera focus center for close-up inspection." }, zoom: { type: "number", description: "Optional zoom multiplier (e.g. 2.5 or 4) for close-up seam inspection." }, yaw: { type: "number", description: "Optional custom camera yaw angle in degrees (overrides angle preset)." }, pitch: { type: "number", description: "Optional custom camera pitch angle in degrees (-89 to 89)." }, perElement: { type: "boolean", description: "When true, renders the full model AND each top-level group/element separately in all directions." }, cellSize: { type: "number", description: "Optional pixel size per view cell (default 384 for 'all', 768 for single/custom views)." }, white: { type: "boolean", description: "Use a white background instead of dark studio slate." } }, required: ["filePath"] } },
];

server.setRequestHandler(ListToolsRequestSchema, async () => ({ tools: TOOLS }));
server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const { name, arguments: args = {} } = request.params;
  try {
    switch (name) {
      case "bb_create_model": { const m = createEmptyModel(args); saveModelFile(args.filePath, m); return { content: [{ type: "text", text: JSON.stringify({ ok: true, res: m.resolution.width, live: bridge.notifyReload(args.filePath) }) }] }; }
      case "bb_export_html": {
        const output = exportHtml(loadModelFile(args.filePath), args);
        return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...output }) }] };
      }
      case "bb_build_part": {
        const m = args.createNew ? createEmptyModel({ name: args.name || "model" }) : loadModelFile(args.filePath);
        for (const g of args.groups || []) addGroup(m, g);
        const cubesAdded = args.cubes?.length ? addCubes(m, args.cubes, args.defaultGroup || null).length : 0;
        let meshesAdded = 0; for (const ms of args.meshes || []) { addMesh(m, ms); meshesAdded++; }
        const uv = args.packUv !== false ? autoPackUv(m, { padding: args.padding ?? 1, texelDensity: args.texelDensity ?? 1 }) : null;
        if ((args.paints?.length || args.textureBackground) && m.textures.length === 0) createOrUpdateTexture(m, { name: "atlas", background: args.textureBackground || "#2b2d31" });
        const painted = args.paints?.length ? paintUvBatch(m, args.paints) : null;
        const audit = args.auditFix !== false ? auditModel(m, { fix: true, fixUv: false }) : null;
        saveModelFile(args.filePath, m);
        return { content: [{ type: "text", text: JSON.stringify({ ok: true, cubes: cubesAdded, meshes: meshesAdded, atlas: uv?.atlasSize, painted: painted?.paintedFaces || 0, audited: audit !== null, clean: audit?.clean ?? null, fixedZ: audit?.fixedCoplanar || 0, live: bridge.notifyReload(args.filePath) }) }] };
      }
      case "bb_inspect_model": return { content: [{ type: "text", text: JSON.stringify(inspectModel(loadModelFile(args.filePath), args)) }] };
      case "bb_add_group": { const m = loadModelFile(args.filePath), g = addGroup(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, group: g.name }) }] }; }
      case "bb_add_cubes": { const m = loadModelFile(args.filePath), c = addCubes(m, args.cubes || [], args.defaultGroup || null); saveModelFile(args.filePath, m); return { content: [{ type: "text", text: JSON.stringify({ ok: true, added: c.length, live: bridge.notifyReload(args.filePath) }) }] }; }
      case "bb_add_mesh": { const m = loadModelFile(args.filePath), c = addMesh(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, mesh: c.name }) }] }; }
      case "bb_edit_element": { const m = loadModelFile(args.filePath), r = editElement(m, args); saveModelFile(args.filePath, m); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r, live: bridge.notifyReload(args.filePath) }) }] }; }
      case "bb_delete_elements": { const m = loadModelFile(args.filePath), r = deleteElements(m, args); saveModelFile(args.filePath, m); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r, live: bridge.notifyReload(args.filePath) }) }] }; }
      case "bb_transform_elements": { const m = loadModelFile(args.filePath), a = transformElements(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, count: a.length, elements: a }) }] }; }
      case "bb_auto_pack_uv": { const m = loadModelFile(args.filePath), r = autoPackUv(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, atlas: r.atlasSize, faces: r.packedFaces }) }] }; }
      case "bb_export_png": {
        const output = exportPng(loadModelFile(args.filePath), args);
        return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...output }) }] };
      }
      case "bb_create_texture": { const m = loadModelFile(args.filePath), r = createOrUpdateTexture(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, index: r.index, size: r.width }) }] }; }
      case "bb_paint_uv_face": { const m = loadModelFile(args.filePath), r = paintUvFace(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r }) }] }; }
      case "bb_paint_batch": { const m = loadModelFile(args.filePath), r = paintUvBatch(m, args.items || []); saveModelFile(args.filePath, m); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r, live: bridge.notifyReload(args.filePath) }) }] }; }
      case "bb_create_animation": { const m = loadModelFile(args.filePath), a = createAnimation(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, animation: a.name }) }] }; }
      case "bb_add_keyframes": { const m = loadModelFile(args.filePath), r = addKeyframes(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r }) }] }; }
      case "bb_apply_animation_preset": { const m = loadModelFile(args.filePath), r = applyAnimationPreset(m, args); saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r }) }] }; }
      case "bb_audit_model": { const m = loadModelFile(args.filePath), r = auditModel(m, args); if (args.fix || args.fixUv) { saveModelFile(args.filePath, m); bridge.notifyReload(args.filePath); } return { content: [{ type: "text", text: JSON.stringify(r) }] }; }
      case "bb_export_svg": {
        const output = exportSvg(loadModelFile(args.filePath), args);
        return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...output }) }] };
      }
      case "bb_generate_shape": {
        const m = loadModelFile(args.filePath);
        const r = generateShape(m, args);
        saveModelFile(args.filePath, m);
        return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r, live: bridge.notifyReload(args.filePath) }) }] };
      }
      case "bb_merge_models": { const r = mergeModels(args); bridge.notifyReload(args.outputPath); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r }) }] }; }
      case "bb_export_model": { const r = exportModel(loadModelFile(args.filePath), args); return { content: [{ type: "text", text: JSON.stringify({ ok: true, ...r }) }] }; }
      case "bb_list_open_viewers": return { content: [{ type: "text", text: JSON.stringify({ viewers: bridge.listOpenViewers() }) }] };
      case "bb_capture_viewport": {
        if (!args.filePath) throw new Error("filePath is required for offline PNG visual verification.");
        const model = loadModelFile(args.filePath);
        if (args.perElement) {
          const res = renderOfflineViewportPerElement(model, args);
          const content = [
            { type: "image", data: res.full.base64, mimeType: res.full.mimeType },
            { type: "text", text: JSON.stringify({ ok: true, renderer: "offline-png", label: "FULL_MODEL", angle: res.full.angle, availableParts: res.full.availableParts, savedPath: res.full.savedPath }) }
          ];
          for (const p of res.parts) {
            content.push({ type: "image", data: p.capture.base64, mimeType: p.capture.mimeType });
            content.push({ type: "text", text: JSON.stringify({ ok: true, renderer: "offline-png", label: `PART:${p.name}`, angle: p.capture.angle, isolate: p.name, savedPath: p.capture.savedPath }) });
          }
          return { content };
        }
        const cap = renderOfflineViewport(model, args);
        return { content: [{ type: "image", data: cap.base64, mimeType: cap.mimeType }, { type: "text", text: JSON.stringify({ ok: true, renderer: "offline-png", angle: cap.angle, isolate: cap.isolate, availableParts: cap.availableParts, savedPath: cap.savedPath }) }] };
      }
      default: return { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] };
    }
  } catch (err) {
    return { isError: true, content: [{ type: "text", text: err?.message || String(err) }] };
  }
});

const initialPpid = process.ppid;
let shuttingDown = false;
function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  try { bridge.stop(); } catch {}
  process.exit(0);
}
process.stdin.on("end", shutdown);
process.stdin.on("close", shutdown);
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
if (initialPpid && initialPpid > 1) {
  const watchdog = setInterval(() => {
    if (process.ppid !== initialPpid) { shutdown(); return; }
    try { process.kill(initialPpid, 0); } catch (e) { if (e && e.code === "ESRCH") shutdown(); }
  }, 10000);
  if (typeof watchdog.unref === "function") watchdog.unref();
}

async function main() {
  const transport = new StdioServerTransport();
  transport.onclose = shutdown;
  await server.connect(transport);
}
main().catch((err) => { process.stderr.write(`[bbmodel-mcp-server] Fatal: ${err?.message || err}\n`); process.exit(1); });
