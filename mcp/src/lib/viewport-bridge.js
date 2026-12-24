import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";

const CAPTURES_DIR = path.join(os.tmpdir(), "taucode-blockbench-captures");
function normalizePath(p) { return p ? path.resolve(String(p)).replace(/\\/g, "/").toLowerCase() : ""; }

export class ViewportBridge {
  constructor(port = 4195) { this.port = port; this.server = null; this.clients = new Map(); this.pendingCaptures = new Map(); }
  start() {
    if (!fs.existsSync(CAPTURES_DIR)) fs.mkdirSync(CAPTURES_DIR, { recursive: true });
    this.server = http.createServer((req, res) => {
      res.setHeader("Access-Control-Allow-Origin", "*");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type");
      if (req.method === "OPTIONS") { res.writeHead(204); res.end(); return; }
      const urlObj = new URL(req.url || "/", `http://127.0.0.1:${this.port}`);
      if (req.method === "GET" && urlObj.pathname === "/events") {
        const filePath = urlObj.searchParams.get("file") || "", clientId = crypto.randomUUID();
        res.writeHead(200, { "Content-Type": "text/event-stream", "Cache-Control": "no-cache", Connection: "keep-alive" });
        res.write(`event: connected\ndata: ${JSON.stringify({ clientId, filePath })}\n\n`);
        const heartbeat = setInterval(() => { try { res.write(": ping\n\n"); } catch { clearInterval(heartbeat); } }, 20000);
        if (typeof heartbeat.unref === "function") heartbeat.unref();
        this.clients.set(clientId, { res, filePath, normPath: normalizePath(filePath), connectedAt: Date.now(), heartbeat });
        req.on("close", () => { clearInterval(heartbeat); this.clients.delete(clientId); });
        return;
      }
      if (req.method === "GET" && urlObj.pathname === "/file") {
        const target = urlObj.searchParams.get("path");
        if (!target || !fs.existsSync(target)) { res.writeHead(404); res.end('{"error":"Not found"}'); return; }
        try { res.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }); res.end(fs.readFileSync(target, "utf8")); }
        catch (err) { res.writeHead(500); res.end(JSON.stringify({ error: err.message })); }
        return;
      }
      if (req.method === "POST" && urlObj.pathname === "/capture-result") {
        let body = "";
        req.on("data", (c) => { body += c; if (body.length > 35 * 1024 * 1024) req.destroy(); });
        req.on("end", () => {
          try {
            const payload = JSON.parse(body || "{}"), pending = this.pendingCaptures.get(payload.requestId);
            if (pending) {
              clearTimeout(pending.timer); this.pendingCaptures.delete(payload.requestId);
              if (payload.ok && payload.dataUrl) pending.resolve(payload); else pending.reject(new Error(payload.error || "Capture failed"));
            }
            res.writeHead(200, { "Content-Type": "application/json" }); res.end('{"received":true}');
          } catch (err) { res.writeHead(400); res.end(JSON.stringify({ error: err.message })); }
        });
        return;
      }
      res.writeHead(404); res.end('{"error":"Not found"}');
    });
    this.server.on("error", (err) => process.stderr.write(`[bbmodel-bridge] Warning: ${err.message}\n`));
    this.server.listen(this.port, "127.0.0.1", () => process.stderr.write(`[bbmodel-bridge] Listening on http://127.0.0.1:${this.port}\n`));
    if (typeof this.server.unref === "function") this.server.unref();
  }
  stop() {
    for (const c of this.clients.values()) {
      if (c.heartbeat) clearInterval(c.heartbeat);
      try { c.res.end(); } catch {}
    }
    this.clients.clear();
    for (const p of this.pendingCaptures.values()) {
      if (p.timer) clearTimeout(p.timer);
    }
    this.pendingCaptures.clear();
    if (this.server) {
      try { this.server.close(); } catch {}
      this.server = null;
    }
  }
  listOpenViewers() { return [...this.clients.entries()].map(([id, c]) => ({ clientId: id, filePath: c.filePath, connectedAt: new Date(c.connectedAt).toISOString() })); }
  findClient(filePath) {
    if (this.clients.size === 0) return null;
    if (filePath) { const t = normalizePath(filePath); for (const c of this.clients.values()) if (c.normPath === t) return c; }
    let latest = null; for (const c of this.clients.values()) if (!latest || c.connectedAt > latest.connectedAt) latest = c; return latest;
  }
  notifyReload(filePath) {
    const targetNorm = normalizePath(filePath), targetBase = filePath ? path.basename(String(filePath)).toLowerCase() : "";
    let n = 0;
    for (const c of this.clients.values()) {
      const cBase = c.filePath ? path.basename(String(c.filePath)).toLowerCase() : "";
      if (!targetNorm || c.normPath === targetNorm || (targetBase && cBase === targetBase)) { try { c.res.write(`event: reload\ndata: ${JSON.stringify({ filePath })}\n\n`); n++; } catch {} }
    }
    return n;
  }
  async captureViewport({ filePath = "", angle = "all", isolate = undefined, group = undefined, element = undefined, cellSize = undefined, animation = undefined, time = 0, wireframe = undefined, grid = undefined, reload = true, timeoutMs = 25000 } = {}) {
    const client = this.findClient(filePath);
    if (!client) throw new Error("No open Blockbench 3D Viewer tab connected in TauCode.");
    const requestId = crypto.randomUUID();
    const p = new Promise((resolve, reject) => {
      const timer = setTimeout(() => { this.pendingCaptures.delete(requestId); reject(new Error("Viewport capture timeout.")); }, timeoutMs);
      this.pendingCaptures.set(requestId, { resolve, reject, timer });
    });
    const resolvedIsolate = isolate || group || element || undefined;
    client.res.write(`event: capture\ndata: ${JSON.stringify({ requestId, angle, isolate: resolvedIsolate, cellSize, animation, time, wireframe, grid, reload })}\n\n`);
    const capture = await p;
    const m = String(capture.dataUrl).match(/^data:image\/png;base64,(.+)$/);
    if (!m) throw new Error("Invalid PNG screenshot.");
    const safeAngle = String(Array.isArray(angle) ? "custom" : angle || "all").replace(/[^a-z0-9_-]/gi, "_");
    const safePart = resolvedIsolate ? `_part_${String(resolvedIsolate).replace(/[^a-z0-9_-]/gi, "_")}` : "";
    const savedPath = path.join(CAPTURES_DIR, `capture_${Date.now()}_${safeAngle}${safePart}.png`);
    fs.writeFileSync(savedPath, Buffer.from(m[1], "base64"));
    return { base64: m[1], mimeType: "image/png", savedPath, width: capture.width, height: capture.height, angle: capture.angle, isolate: capture.isolate, availableParts: capture.availableParts || [], filePath: capture.filePath || client.filePath };
  }
  async captureViewportPerElement(args = {}) {
    const full = await this.captureViewport({ ...args, isolate: undefined });
    const parts = [];
    const partNames = (full.availableParts || []).slice(0, 12);
    for (const partName of partNames) {
      const cap = await this.captureViewport({ ...args, angle: args.angle || "all", isolate: partName, reload: false, cellSize: args.cellSize || 384 });
      parts.push({ name: partName, capture: cap });
    }
    return { full, parts };
  }
}
