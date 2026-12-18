// Blockbench 3D Studio — Headless Background Converter Worker (Zero UI Panel)
// Triggered directly from the File Explorer cascading "Convert" submenu:
// - Always exports at scale 1.0 and 60 FPS animation baking
// - If a model has multiple animations (> 1), exports one file per animation (<name>_<anim>.<ext>)
(function () {
  "use strict";

  const I18N = {
    en: {
      converting: "Converting 3D model...",
      doneSingle: "Converted successfully",
      doneMulti: "Converted {n} animations",
      errExport: "3D conversion failed",
    },
    it: {
      converting: "Conversione modello 3D in corso...",
      doneSingle: "Conversione completata",
      doneMulti: "Convertite {n} animazioni",
      errExport: "Errore conversione 3D",
    },
    fr: {
      converting: "Conversion du modèle 3D...",
      doneSingle: "Conversion réussie",
      doneMulti: "{n} animations converties",
      errExport: "Échec de la conversion 3D",
    },
    de: {
      converting: "3D-Modell wird konvertiert...",
      doneSingle: "Erfolgreich konvertiert",
      doneMulti: "{n} Animationen konvertiert",
      errExport: "3D-Konvertierung fehlgeschlagen",
    },
    es: {
      converting: "Convirtiendo modelo 3D...",
      doneSingle: "Conversión completada",
      doneMulti: "{n} animaciones convertidas",
      errExport: "Error en la conversión 3D",
    },
  };

  let lang = "en";
  let reqSeq = 1;
  const pendingRequests = new Map();

  function tr(key) {
    return (I18N[lang] || I18N.en)[key] || I18N.en[key] || key;
  }

  function setLanguage(newLang) {
    const short = String(newLang || "en").toLowerCase().split("-")[0];
    lang = I18N[short] ? short : "en";
  }

  function postToHost(type, payload) {
    window.parent.postMessage({ type, payload }, "*");
  }

  function requestHost(type, payload) {
    return new Promise((resolve, reject) => {
      const requestId = `conv_${reqSeq++}`;
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        reject(new Error("Host request timed out"));
      }, 60000);
      pendingRequests.set(requestId, { resolve, reject, timer });
      postToHost(type, { ...payload, requestId });
    });
  }

  function dirOf(filePath) {
    const norm = filePath.replace(/\\/g, "/");
    const idx = norm.lastIndexOf("/");
    return idx > 0 ? norm.slice(0, idx) : "";
  }

  function stemOf(filePath) {
    const norm = filePath.replace(/\\/g, "/");
    const base = norm.split("/").pop() || "model";
    const dot = base.lastIndexOf(".");
    return dot > 0 ? base.slice(0, dot) : base;
  }

  function sanitizeAnimName(name, idx) {
    const clean = String(name || `anim_${idx + 1}`)
      .trim()
      .replace(/[^a-zA-Z0-9._-]+/g, "_")
      .replace(/^_+|_+$/g, "");
    return clean || `anim_${idx + 1}`;
  }

  async function convertImmediately(filePath, format, params) {
    const fmt = String(format || "glb").toLowerCase();
    const outDir = dirOf(filePath);
    const stem = stemOf(filePath);
    const joinOut = (fileName) => (outDir ? `${outDir}/${fileName}` : fileName);

    try {
      const res = await requestHost("taucode:fsReadFile", { path: filePath });
      if (!res || !res.ok) {
        throw new Error((res && res.error) || "Unable to read .bbmodel file");
      }
      const data = JSON.parse(res.content);
      const exporters = window.BBModelExporters;
      const animations = Array.isArray(data.animations) ? data.animations : [];

      if (fmt === "glb" || fmt === "gltf") {
        // Fixed automatic settings: scale = 1, fps = 60, includeTextures = true
        // If multiple animations exist, export one file per animation (<stem>_<anim>.<fmt>)
        if (animations.length > 1) {
          const writtenNames = [];
          const usedSuffixes = new Set();
          for (let i = 0; i < animations.length; i++) {
            let suffix = sanitizeAnimName(animations[i]?.name, i);
            if (usedSuffixes.has(suffix.toLowerCase())) {
              suffix = `${suffix}_${i + 1}`;
            }
            usedSuffixes.add(suffix.toLowerCase());
            const outFileName = `${stem}_${suffix}.${fmt}`;
            const outPath = joinOut(outFileName);

            if (fmt === "glb") {
              const result = await exporters.exportGLB(data, {
                scale: 1,
                fps: 60,
                includeTextures: true,
                includeAnimations: true,
                animationIndex: i,
              });
              const w = await requestHost("taucode:fsWriteFile", {
                path: outPath,
                content: exporters.uint8ArrayToBase64(result.bytes),
                encoding: "base64",
              });
              if (!w || !w.ok) throw new Error((w && w.error) || `Write failed: ${outFileName}`);
            } else {
              const result = await exporters.exportGLTF(data, {
                scale: 1,
                fps: 60,
                includeTextures: true,
                includeAnimations: true,
                animationIndex: i,
              });
              const w = await requestHost("taucode:fsWriteFile", {
                path: outPath,
                content: result.json,
                encoding: "utf8",
              });
              if (!w || !w.ok) throw new Error((w && w.error) || `Write failed: ${outFileName}`);
            }
            writtenNames.push(outFileName);
          }

          postToHost("taucode:notify", {
            level: "success",
            message: tr("doneMulti").replace("{n}", String(writtenNames.length)),
            description: writtenNames.join(", "),
          });
          return;
        }

        // 0 or 1 animation -> single file <stem>.<fmt>
        const outFileName = `${stem}.${fmt}`;
        const outPath = joinOut(outFileName);
        let stats;
        if (fmt === "glb") {
          const result = await exporters.exportGLB(data, {
            scale: 1,
            fps: 60,
            includeTextures: true,
            includeAnimations: true,
          });
          stats = result.stats;
          const w = await requestHost("taucode:fsWriteFile", {
            path: outPath,
            content: exporters.uint8ArrayToBase64(result.bytes),
            encoding: "base64",
          });
          if (!w || !w.ok) throw new Error((w && w.error) || "Write failed");
        } else {
          const result = await exporters.exportGLTF(data, {
            scale: 1,
            fps: 60,
            includeTextures: true,
            includeAnimations: true,
          });
          stats = result.stats;
          const w = await requestHost("taucode:fsWriteFile", {
            path: outPath,
            content: result.json,
            encoding: "utf8",
          });
          if (!w || !w.ok) throw new Error((w && w.error) || "Write failed");
        }

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${outFileName}`,
          description: `${stats.triangles} tris · ${stats.textures} tex · ${stats.animations} anim · 60 FPS`,
        });
        return;
      }

      if (fmt === "obj") {
        const objFileName = `${stem}.obj`;
        const mtlFileName = `${stem}.mtl`;
        const result = await exporters.exportOBJ(data, {
          scale: 1,
          mtlFileName,
          texPrefix: stem,
        });

        const wObj = await requestHost("taucode:fsWriteFile", {
          path: joinOut(objFileName),
          content: result.objText,
          encoding: "utf8",
        });
        if (!wObj || !wObj.ok) throw new Error((wObj && wObj.error) || "OBJ write failed");

        const wMtl = await requestHost("taucode:fsWriteFile", {
          path: joinOut(mtlFileName),
          content: result.mtlText,
          encoding: "utf8",
        });
        if (!wMtl || !wMtl.ok) throw new Error((wMtl && wMtl.error) || "MTL write failed");

        for (const tex of result.textures) {
          const wTex = await requestHost("taucode:fsWriteFile", {
            path: joinOut(tex.fileName),
            content: tex.base64,
            encoding: "base64",
          });
          if (!wTex || !wTex.ok) throw new Error((wTex && wTex.error) || `Texture write failed: ${tex.fileName}`);
        }

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${objFileName}`,
          description: `${result.stats.triangles} tris · ${result.stats.textures} tex`,
        });
        return;
      }

      if (fmt === "stl") {
        const stlFileName = `${stem}.stl`;
        const result = await exporters.exportSTL(data, { scale: 1 });
        const w = await requestHost("taucode:fsWriteFile", {
          path: joinOut(stlFileName),
          content: exporters.uint8ArrayToBase64(result.bytes),
          encoding: "base64",
        });
        if (!w || !w.ok) throw new Error((w && w.error) || "STL write failed");

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${stlFileName}`,
          description: `${result.stats.triangles} tris`,
        });
        return;
      }

      if (fmt === "png") {
        const pngFileName = `${stem}.png`;
        const result = await window.BBModelRenderExporters.exportPNG(data, {
          view: "three-quarter",
          size: 1600,
          white: false,
        });
        const w = await requestHost("taucode:fsWriteFile", {
          path: joinOut(pngFileName),
          content: result.base64,
          encoding: "base64",
        });
        if (!w || !w.ok) throw new Error((w && w.error) || "PNG write failed");

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${pngFileName}`,
          description: `${result.width}x${result.height} · ${result.triangles} tris · three-quarter`,
        });
        return;
      }

      if (fmt === "svg") {
        const style = (params && params.style) || "shaded";
        const svgFileName = style === "shaded" ? `${stem}.svg` : `${stem}_${style}.svg`;
        const result = await window.BBModelRenderExporters.exportSVG(data, {
          view: "three-quarter",
          size: 1600,
          style,
          white: false,
        });
        const w = await requestHost("taucode:fsWriteFile", {
          path: joinOut(svgFileName),
          content: result.svgText,
          encoding: "utf8",
        });
        if (!w || !w.ok) throw new Error((w && w.error) || "SVG write failed");

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${svgFileName}`,
          description: `${result.style} · ${result.groups} parts · ${result.faces} faces`,
        });
        return;
      }

      if (fmt === "html") {
        if (!Array.isArray(data.elements) || !data.elements.length) {
          throw new Error("No model elements");
        }
        const model = {};
        for (const key of ["name", "elements", "outliner", "resolution", "groups", "animations", "meta"]) {
          model[key] = data[key];
        }
        model.textures = (data.textures || []).map((t) => {
          if (!/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(t.source || "")) {
            throw new Error("Embed PNG textures before export");
          }
          const { path: _p, relative_path: _rp, folder: _f, ...texture } = t;
          return texture;
        });

        const fetchAsset = async (rel) => {
          const r = await fetch(rel);
          if (!r.ok) throw new Error(`Failed to load extension asset: ${rel}`);
          return r.text();
        };
        const fetchScript = async (rel) => {
          const code = await fetchAsset(rel);
          if (/<\/script/i.test(code)) throw new Error(`Unexpected closing script tag in ${rel}`);
          return code;
        };

        const [template, threeCode, loaderCode] = await Promise.all([
          fetchAsset("../viewer/offline.html"),
          fetchScript("../viewer/vendor/three.bundle.js"),
          fetchScript("../viewer/bbmodel-loader.js"),
        ]);

        const payloadBytes = new TextEncoder().encode(
          JSON.stringify({ model, title: model.name || stem || "Assembly viewer" })
        );
        const payload = exporters.uint8ArrayToBase64(payloadBytes);
        const html = template
          .replace("MODEL64", () => payload)
          .replace("/*THREE*/", () => threeCode)
          .replace("/*LOADER*/", () => loaderCode);

        const htmlFileName = `${stem}.html`;
        const w = await requestHost("taucode:fsWriteFile", {
          path: joinOut(htmlFileName),
          content: html,
          encoding: "utf8",
        });
        if (!w || !w.ok) throw new Error((w && w.error) || "HTML write failed");

        postToHost("taucode:notify", {
          level: "success",
          message: `${tr("doneSingle")}: ${htmlFileName}`,
          description: `Offline WebGL2 Viewer · ${(html.length / 1024).toFixed(0)} KB`,
        });
      }
    } catch (err) {
      postToHost("taucode:notify", {
        level: "error",
        message: tr("errExport"),
        description: err && err.message ? err.message : String(err),
      });
    }
  }

  window.addEventListener("message", (event) => {
    const data = event.data;
    if (!data || typeof data !== "object") return;
    const { type, payload } = data;

    if (type === "taucode:init" && payload && payload.language) {
      setLanguage(payload.language);
      return;
    }
    if (type === "taucode:languageChanged" && payload && payload.language) {
      setLanguage(payload.language);
      return;
    }
    if (type === "taucode:contextAction" && payload && payload.context && payload.context.filePath) {
      const params = payload.context.params || {};
      const format = params.format || "glb";
      void convertImmediately(payload.context.filePath, format, params);
      return;
    }
    if (type === "taucode:fsResponse" && payload && payload.requestId) {
      const pending = pendingRequests.get(payload.requestId);
      if (pending) {
        clearTimeout(pending.timer);
        pendingRequests.delete(payload.requestId);
        pending.resolve(payload);
      }
    }
  });

  postToHost("taucode:ready", {});
})();
