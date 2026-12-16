// Blockbench 3D Studio — Custom Tab Viewer + Real-Time MCP Screenshot Bridge
(function () {
  "use strict";
  const THREE = window.THREE;
  const OrbitControls = window.OrbitControls;
  const BRIDGE_BASE = "http://127.0.0.1:4195";
  const SPEEDS = [0.25, 0.5, 1.0, 1.5, 2.0];

  const I18N = {
    en: { loading: "Loading 3D model and textures...", errorTitle: "Unable to display 3D model", retry: "Retry", emptyTitle: "Blockbench 3D Viewer", emptyDesc: "Open a .bbmodel file from TauCode explorer or drop it here to preview.", mode3d: "3D View", modeCode: "Code", copyJson: "Copy JSON", copied: "Copied!", fit: "Fit", fitTitle: "Center and fit model (Fit to view)", wireframe: "Wireframe", wireframeTitle: "Toggle wireframe mesh", grid: "Grid", gridTitle: "Show / Hide reference grid", reload: "Reload", reloadTitle: "Reload file from disk", play: "Play (Space)", pause: "Pause (Space)", speedTitle: "Playback speed", loopOn: "Loop enabled", loopOff: "Play once" },
    it: { loading: "Caricamento modello 3D e texture...", errorTitle: "Impossibile visualizzare il modello 3D", retry: "Riprova", emptyTitle: "Blockbench 3D Viewer", emptyDesc: "Apri un file .bbmodel dall'esplora risorse di TauCode oppure trascinalo qui per visualizzarlo.", mode3d: "Vista 3D", modeCode: "Codice", copyJson: "Copia JSON", copied: "Copiato!", fit: "Inquadra", fitTitle: "Centra e inquadra il modello (Fit to view)", wireframe: "Wireframe", wireframeTitle: "Visualizza reticolo wireframe", grid: "Griglia", gridTitle: "Mostra / Nascondi griglia di riferimento", reload: "Ricarica", reloadTitle: "Ricarica file dal disco", play: "Riproduci (Spazio)", pause: "Pausa (Spazio)", speedTitle: "Velocità di riproduzione", loopOn: "Ripetizione attiva", loopOff: "Riproduci una sola volta" },
    fr: { loading: "Chargement du modèle 3D et des textures...", errorTitle: "Impossible d'afficher le modèle 3D", retry: "Réessayer", emptyTitle: "Blockbench 3D Viewer", emptyDesc: "Ouvrez un fichier .bbmodel depuis TauCode ou déposez-le ici.", mode3d: "Vue 3D", modeCode: "Code", copyJson: "Copier JSON", copied: "Copié !", fit: "Cadrer", fitTitle: "Centrer et cadrer le modèle", wireframe: "Filaire", wireframeTitle: "Afficher le maillage filaire", grid: "Grille", gridTitle: "Afficher / Masquer la grille", reload: "Recharger", reloadTitle: "Recharger le fichier", play: "Lecture (Espace)", pause: "Pause (Espace)", speedTitle: "Vitesse de lecture", loopOn: "Boucle activée", loopOff: "Lire une fois" },
    de: { loading: "3D-Modell und Texturen werden geladen...", errorTitle: "3D-Modell konnte nicht angezeigt werden", retry: "Erneut versuchen", emptyTitle: "Blockbench 3D Viewer", emptyDesc: "Öffnen Sie eine .bbmodel-Datei in TauCode oder ziehen Sie sie hierher.", mode3d: "3D-Ansicht", modeCode: "Code", copyJson: "JSON kopieren", copied: "Kopiert!", fit: "Einpassen", fitTitle: "Modell zentrieren und einpassen", wireframe: "Drahtgitter", wireframeTitle: "Drahtgitter umschalten", grid: "Raster", gridTitle: "Referenzraster anzeigen / ausblenden", reload: "Neu laden", reloadTitle: "Datei neu laden", play: "Abspielen (Leertaste)", pause: "Pause (Leertaste)", speedTitle: "Wiedergabegeschwindigkeit", loopOn: "Schleife aktiv", loopOff: "Einmal abspielen" },
    es: { loading: "Cargando modelo 3D y texturas...", errorTitle: "No se puede mostrar el modelo 3D", retry: "Reintentar", emptyTitle: "Blockbench 3D Viewer", emptyDesc: "Abre un archivo .bbmodel desde TauCode o suéltalo aquí.", mode3d: "Vista 3D", modeCode: "Código", copyJson: "Copiar JSON", copied: "¡Copiado!", fit: "Encuadrar", fitTitle: "Centrar y encuadrar el modelo", wireframe: "Malla", wireframeTitle: "Mostrar malla wireframe", grid: "Cuadrícula", gridTitle: "Mostrar / Ocultar cuadrícula", reload: "Recargar", reloadTitle: "Recargar archivo del disco", play: "Reproducir (Espacio)", pause: "Pausa (Espacio)", speedTitle: "Velocidad de reproducción", loopOn: "Bucle activo", loopOff: "Reproducir una vez" },
  };

  let currentLang = "en";
  function tr(key) { return (I18N[currentLang] || I18N.en)[key] || I18N.en[key] || key; }

  const viewportEl = document.getElementById("viewport");
  const codeViewEl = document.getElementById("code-view");
  const codeContentEl = document.getElementById("code-content");
  const codeFilenameEl = document.getElementById("code-filename");
  const loadingOverlay = document.getElementById("loading-overlay");
  const errorOverlay = document.getElementById("error-overlay");
  const errorMessageEl = document.getElementById("error-message");
  const emptyOverlay = document.getElementById("empty-overlay");
  const topToolbar = document.getElementById("top-toolbar");
  const animControls = document.getElementById("anim-controls");
  const btnMode3d = document.getElementById("btn-mode-3d");
  const btnModeCode = document.getElementById("btn-mode-code");
  const btnCopyJson = document.getElementById("btn-copy-json");
  const btnFit = document.getElementById("btn-fit");
  const btnWireframe = document.getElementById("btn-wireframe");
  const btnGrid = document.getElementById("btn-grid");
  const btnReload = document.getElementById("btn-reload");
  const btnRetry = document.getElementById("btn-retry");
  const statTris = document.getElementById("stat-tris");
  const statAnimSep = document.getElementById("stat-anim-sep");
  const statAnim = document.getElementById("stat-anim");
  const btnPlay = document.getElementById("btn-play");
  const iconPlay = document.getElementById("icon-play");
  const iconPause = document.getElementById("icon-pause");
  const clipDropdown = document.getElementById("clip-dropdown");
  const clipTrigger = document.getElementById("clip-trigger");
  const clipTriggerLabel = document.getElementById("clip-trigger-label");
  const clipMenu = document.getElementById("clip-menu");
  const timeReadout = document.getElementById("time-readout");
  const timeScrubber = document.getElementById("time-scrubber");
  const btnSpeed = document.getElementById("btn-speed");
  const btnLoop = document.getElementById("btn-loop");

  let currentFilePath = null, currentRawJson = "", viewMode = "3d", wireframe = false, showGrid = true;
  let loadedModel = null, animations = [], activeClipIndex = 0, isPlaying = false, currentTime = 0, duration = 0, speedIndex = 2, loop = true;
  let lastFrameTs = performance.now(), scene, camera, renderer, controls, modelRoot, gridHelper, sse = null, sseRetryMs = 1500, pollTimer = null, pollInFlight = false, lastTriangleCount = 0, lastModelRadius = 0;

  function applyLanguage(lang) {
    const short = String(lang || "en").toLowerCase().split("-")[0];
    currentLang = I18N[short] ? short : "en";
    document.documentElement.lang = currentLang;
    const lt = loadingOverlay.querySelector(".overlay-text"); if (lt) lt.textContent = tr("loading");
    const et = errorOverlay.querySelector(".error-title"); if (et) et.textContent = tr("errorTitle");
    btnRetry.textContent = tr("retry");
    const emt = emptyOverlay.querySelector(".error-title"); if (emt) emt.textContent = tr("emptyTitle");
    const emm = emptyOverlay.querySelector(".error-message"); if (emm) emm.textContent = tr("emptyDesc");
    btnMode3d.textContent = tr("mode3d"); btnModeCode.textContent = tr("modeCode"); btnCopyJson.textContent = tr("copyJson");
    btnFit.textContent = tr("fit"); btnFit.title = tr("fitTitle");
    btnWireframe.textContent = tr("wireframe"); btnWireframe.title = tr("wireframeTitle");
    btnGrid.textContent = tr("grid"); btnGrid.title = tr("gridTitle");
    btnReload.textContent = tr("reload"); btnReload.title = tr("reloadTitle");
    btnSpeed.title = tr("speedTitle");
    updateAnimationUI();
  }

  function formatTime(sec) {
    const safe = Math.max(0, Number(sec) || 0);
    return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${(safe % 60).toFixed(1).padStart(4, "0")}`;
  }
  function createGrid(isLight) {
    const grid = new THREE.GridHelper(12, 24, isLight ? 0x94a3b8 : 0x3b4252, isLight ? 0xe2e8f0 : 0x252a34);
    grid.position.y = -0.001; return grid;
  }
  function applyTheme(theme) {
    const isLight = theme === "light";
    document.documentElement.classList.toggle("light", isLight);
    document.documentElement.classList.toggle("dark", !isLight);
    if (scene) scene.background = new THREE.Color(isLight ? 0xffffff : 0x0b0c0d);
    if (gridHelper) { scene.remove(gridHelper); gridHelper = createGrid(isLight); gridHelper.visible = showGrid; scene.add(gridHelper); }
  }
  function initThree() {
    scene = new THREE.Scene();
    const isLight = document.documentElement.classList.contains("light");
    scene.background = new THREE.Color(isLight ? 0xffffff : 0x0b0c0d);
    const w = viewportEl.clientWidth || window.innerWidth, h = viewportEl.clientHeight || window.innerHeight;
    camera = new THREE.PerspectiveCamera(42, w / Math.max(1, h), 0.05, 500);
    camera.position.set(3.2, 2.4, 3.2);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h);
    if ("outputColorSpace" in renderer && THREE.SRGBColorSpace) renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.08;
    viewportEl.appendChild(renderer.domElement);
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true; controls.dampingFactor = 0.08; controls.minDistance = 0.2; controls.maxDistance = 120;
    scene.add(new THREE.HemisphereLight(0xffffff, 0x3a4052, 0.95));
    const keyLight = new THREE.DirectionalLight(0xfff7ed, 1.15); keyLight.position.set(6, 10, 7); scene.add(keyLight);
    const fillLight = new THREE.DirectionalLight(0xdbeafe, 0.55); fillLight.position.set(-7, 5, -5); scene.add(fillLight);
    const rimLight = new THREE.DirectionalLight(0xffffff, 0.35); rimLight.position.set(0, 4, -8); scene.add(rimLight);
    gridHelper = createGrid(isLight); gridHelper.visible = showGrid; scene.add(gridHelper);
    modelRoot = new THREE.Group(); scene.add(modelRoot);
    window.addEventListener("resize", handleResize);
    requestAnimationFrame(animateLoop);
  }
  function handleResize() {
    if (!renderer || !camera) return;
    const w = viewportEl.clientWidth || window.innerWidth, h = viewportEl.clientHeight || window.innerHeight;
    camera.aspect = w / Math.max(1, h); camera.updateProjectionMatrix(); renderer.setSize(w, h);
  }
  function computeVisibleBounds(rootObj) {
    const target = rootObj || modelRoot;
    target.updateMatrixWorld(true);
    const box = new THREE.Box3();
    const childBox = new THREE.Box3();
    target.traverse((obj) => {
      if (!obj.isMesh || !obj.geometry) return;
      let cur = obj;
      while (cur) {
        if (cur.visible === false) return;
        cur = cur.parent;
      }
      obj.geometry.computeBoundingBox();
      if (obj.geometry.boundingBox) {
        childBox.copy(obj.geometry.boundingBox).applyMatrix4(obj.matrixWorld);
        box.union(childBox);
      }
    });
    if (box.isEmpty()) return { center: new THREE.Vector3(0, 0.5, 0), size: new THREE.Vector3(1, 1, 1), radius: 1.2 };
    const center = new THREE.Vector3(), size = new THREE.Vector3();
    box.getCenter(center); box.getSize(size);
    return { center, size, radius: Math.max(size.length() * 0.5, 0.35) };
  }
  function computeModelBounds() {
    return computeVisibleBounds(modelRoot);
  }
  function setCameraPreset(angle, customBounds) {
    const { center, radius } = customBounds || computeModelBounds();
    const fovRad = (camera.fov * Math.PI) / 180;
    const halfFov = fovRad / 2;
    const aspect = camera.aspect || 1;
    const effectiveHalfFov = aspect < 1 ? Math.atan(Math.tan(halfFov) * aspect) : halfFov;
    const dist = Math.max((radius / Math.sin(effectiveHalfFov)) * 1.18, 0.8);
    const dir = new THREE.Vector3(0.75, 0.48, 0.78);
    if (Array.isArray(angle) && angle.length === 3) dir.set(Number(angle[0]) || 0, Number(angle[1]) || 0, Number(angle[2]) || 1);
    else switch (String(angle || "iso").toLowerCase()) {
      case "front": dir.set(0, 0.08, 1); break; case "back": dir.set(0, 0.08, -1); break;
      case "left": dir.set(-1, 0.08, 0); break; case "right": dir.set(1, 0.08, 0); break;
      case "top": dir.set(0.001, 1, 0.01); break; case "bottom": dir.set(0.001, -1, 0.01); break;
      case "iso_back": dir.set(-0.75, 0.48, -0.78); break; default: dir.set(0.75, 0.48, 0.78); break;
    }
    dir.normalize(); camera.position.copy(center).addScaledVector(dir, dist); controls.target.copy(center); controls.update();
  }
  function setWireframeState(enabled) {
    wireframe = Boolean(enabled); btnWireframe.classList.toggle("active", wireframe);
    if (modelRoot) modelRoot.traverse((obj) => { if (obj.isMesh && obj.material) for (const m of (Array.isArray(obj.material) ? obj.material : [obj.material])) if ("wireframe" in m) m.wireframe = wireframe; });
  }
  function setGridState(enabled) { showGrid = Boolean(enabled); btnGrid.classList.toggle("active", showGrid); if (gridHelper) gridHelper.visible = showGrid; }
  function setViewMode(mode) {
    viewMode = mode === "code" ? "code" : "3d";
    btnMode3d.classList.toggle("active", viewMode === "3d"); btnModeCode.classList.toggle("active", viewMode === "code");
    codeViewEl.classList.toggle("hidden", viewMode !== "code");
    if (viewMode === "3d") handleResize();
    if (animations.length > 0) animControls.classList.toggle("hidden", viewMode !== "3d");
  }
  function updateAnimationUI() {
    if (!animations || animations.length === 0) { animControls.classList.add("hidden"); return; }
    animControls.classList.toggle("hidden", viewMode !== "3d");
    iconPlay.classList.toggle("hidden", isPlaying); iconPause.classList.toggle("hidden", !isPlaying);
    btnPlay.title = isPlaying ? tr("pause") : tr("play");
    timeScrubber.max = String(duration || 1); timeScrubber.value = String(currentTime);
    timeReadout.textContent = `${formatTime(currentTime)} / ${formatTime(duration)}`;
    btnSpeed.textContent = `${SPEEDS[speedIndex].toFixed(2).replace(/0$/, "")}x`;
    btnLoop.classList.toggle("active", loop); btnLoop.title = loop ? tr("loopOn") : tr("loopOff");
  }
  function closeClipMenu() { clipDropdown.classList.remove("open"); clipMenu.classList.add("hidden"); }
  function renderClipMenu() {
    clipMenu.innerHTML = "";
    animations.forEach((clip, idx) => {
      const btn = document.createElement("button");
      btn.type = "button"; btn.className = `clip-option${idx === activeClipIndex ? " active" : ""}`; btn.setAttribute("role", "option");
      const label = document.createElement("span"); label.textContent = clip.name || `Clip #${idx + 1}`;
      label.style.overflow = "hidden"; label.style.textOverflow = "ellipsis"; label.style.whiteSpace = "nowrap";
      const check = document.createElement("span"); check.className = "clip-option-check"; check.textContent = "✓";
      btn.appendChild(label); btn.appendChild(check);
      btn.addEventListener("click", (e) => { e.stopPropagation(); selectClip(idx); closeClipMenu(); });
      clipMenu.appendChild(btn);
    });
  }
  function selectClip(idx) {
    if (!animations.length) return;
    activeClipIndex = Math.max(0, Math.min(idx, animations.length - 1));
    const clip = animations[activeClipIndex];
    duration = clip.duration || 1; loop = clip.loop !== false; currentTime = 0;
    clipTriggerLabel.textContent = clip.name || `Clip #${activeClipIndex + 1}`;
    renderClipMenu();
    if (loadedModel) loadedModel.applyAnimationFrame(clip, currentTime);
    updateAnimationUI();
  }
  function animateLoop(now) {
    requestAnimationFrame(animateLoop);
    const dt = Math.min((now - lastFrameTs) / 1000, 0.1); lastFrameTs = now;
    if (isPlaying && loadedModel && animations.length > 0) {
      const clip = animations[activeClipIndex];
      currentTime += dt * SPEEDS[speedIndex];
      if (currentTime >= duration) { if (loop) currentTime = duration > 0 ? currentTime % duration : 0; else { currentTime = duration; isPlaying = false; } }
      loadedModel.applyAnimationFrame(clip, currentTime); updateAnimationUI();
    }
    if (controls) controls.update();
    if (renderer && scene && camera) renderer.render(scene, camera);
  }
  function toAssetUrl(filePath) {
    const normalized = String(filePath).replace(/\\/g, "/");
    const origin = window.location.origin;
    return origin && origin.includes("asset.localhost") ? `${origin}/${encodeURIComponent(normalized).replace(/%2F/gi, "/")}` : `http://asset.localhost/${encodeURIComponent(normalized).replace(/%2F/gi, "/")}`;
  }
  async function fetchModelText(filePath) {
    const cacheBust = `t=${Date.now()}`;
    try { const res = await fetch(`${toAssetUrl(filePath)}?${cacheBust}`, { cache: "no-store" }); if (res.ok) return await res.text(); } catch {}
    const res2 = await fetch(`${BRIDGE_BASE}/file?path=${encodeURIComponent(filePath)}&${cacheBust}`, { cache: "no-store" });
    if (!res2.ok) throw new Error(`HTTP ${res2.status}`);
    return await res2.text();
  }
  async function loadModelFromText(rawText, displayName, keepCamera) {
    currentRawJson = rawText;
    const parsed = JSON.parse(rawText);
    const result = await window.BBModelLoader.load(THREE, parsed);
    while (modelRoot.children.length > 0) modelRoot.remove(modelRoot.children[0]);
    modelRoot.add(result.scene); loadedModel = result; animations = result.animations || [];
    statTris.textContent = result.stats.triangleCount.toLocaleString();
    statAnimSep.classList.toggle("hidden", animations.length === 0);
    statAnim.classList.toggle("hidden", animations.length === 0);
    if (animations.length > 0) statAnim.textContent = `${animations.length} anim`;
    codeFilenameEl.textContent = displayName || "model.bbmodel"; codeContentEl.textContent = JSON.stringify(parsed, null, 2);
    clipDropdown.classList.toggle("hidden", animations.length <= 1); renderClipMenu();
    if (animations.length > 0) { selectClip(Math.min(activeClipIndex, animations.length - 1)); isPlaying = true; } else { isPlaying = false; currentTime = 0; duration = 0; }
    updateAnimationUI(); setWireframeState(wireframe);
    const newTris = result.stats.triangleCount, newBounds = computeModelBounds();
    const appearedFirstTime = lastTriangleCount === 0 && newTris > 0, grewSignificantly = lastModelRadius > 0 && newBounds.radius > lastModelRadius * 2.2;
    lastTriangleCount = newTris; lastModelRadius = newTris > 0 ? newBounds.radius : 0;
    if (!keepCamera || appearedFirstTime || grewSignificantly) setCameraPreset("iso");
    loadingOverlay.classList.add("hidden"); errorOverlay.classList.add("hidden"); emptyOverlay.classList.add("hidden"); topToolbar.classList.remove("hidden");
  }
  async function loadModelFile(filePath, keepCamera) {
    if (!filePath) { emptyOverlay.classList.remove("hidden"); loadingOverlay.classList.add("hidden"); errorOverlay.classList.add("hidden"); topToolbar.classList.add("hidden"); animControls.classList.add("hidden"); return; }
    currentFilePath = filePath;
    if (!keepCamera) { loadingOverlay.classList.remove("hidden"); errorOverlay.classList.add("hidden"); emptyOverlay.classList.add("hidden"); }
    try {
      const rawText = await fetchModelText(filePath);
      await loadModelFromText(rawText, filePath.split(/[\\/]/).pop() || "model.bbmodel", keepCamera);
      connectBridge(); startLivePolling();
    } catch (err) {
      loadingOverlay.classList.add("hidden"); errorOverlay.classList.remove("hidden");
      errorMessageEl.textContent = err && err.message ? err.message : tr("errorTitle"); topToolbar.classList.remove("hidden");
    }
  }
  function startLivePolling() {
    if (pollTimer) return;
    pollTimer = setInterval(async () => {
      if (!currentFilePath || pollInFlight || document.visibilityState === "hidden") return;
      pollInFlight = true;
      try {
        const latestText = await fetchModelText(currentFilePath);
        if (latestText && latestText !== currentRawJson) await loadModelFromText(latestText, currentFilePath.split(/[\\/]/).pop() || "model.bbmodel", true);
      } catch {} finally { pollInFlight = false; }
    }, 800);
  }
  function connectBridge() {
    if (sse) { try { sse.close(); } catch {} sse = null; }
    if (!currentFilePath) return;
    try { sse = new EventSource(`${BRIDGE_BASE}/events?file=${encodeURIComponent(currentFilePath)}`); } catch { return; }
    sse.onopen = () => { sseRetryMs = 1500; };
    sse.onerror = () => { try { sse.close(); } catch {} sse = null; const d = sseRetryMs; sseRetryMs = Math.min(sseRetryMs * 1.5, 10000); setTimeout(() => { if (currentFilePath) connectBridge(); }, d); };
    sse.addEventListener("reload", async (ev) => { let p = {}; try { p = JSON.parse(ev.data || "{}"); } catch {} if (p.filePath || currentFilePath) await loadModelFile(p.filePath || currentFilePath, true); });
    sse.addEventListener("capture", async (ev) => { let req = {}; try { req = JSON.parse(ev.data || "{}"); } catch {} await handleCaptureRequest(req); });
  }
  const MULTI_VIEWS = [
    { angle: "iso", label: "ISO (FRONT-RIGHT)" },
    { angle: "front", label: "FRONT" },
    { angle: "back", label: "BACK" },
    { angle: "top", label: "TOP" },
    { angle: "iso_back", label: "ISO (BACK-LEFT)" },
    { angle: "left", label: "LEFT" },
    { angle: "right", label: "RIGHT" },
    { angle: "bottom", label: "BOTTOM" },
  ];
  function getAvailableParts() {
    if (!modelRoot) return [];
    const seen = new Set();
    const names = [];
    for (const child of modelRoot.children) {
      if (child && child.name && !seen.has(child.name)) {
        seen.add(child.name);
        names.push(child.name);
      }
    }
    return names;
  }
  function applyIsolation(isolateName) {
    const savedVis = new Map();
    modelRoot.traverse((obj) => { savedVis.set(obj, obj.visible); });
    const restore = () => { for (const [obj, vis] of savedVis.entries()) obj.visible = vis; };
    if (!isolateName) return restore;
    const targetLower = String(isolateName).trim().toLowerCase();
    const exactMatches = [];
    const ciMatches = [];
    modelRoot.traverse((obj) => {
      if (obj === modelRoot || !obj.name) return;
      if (obj.name === isolateName) exactMatches.push(obj);
      else if (obj.name.toLowerCase() === targetLower) ciMatches.push(obj);
    });
    const matches = exactMatches.length > 0 ? exactMatches : ciMatches;
    if (matches.length === 0) {
      restore();
      const avail = getAvailableParts();
      throw new Error(`Element/group "${isolateName}" not found. Available parts: ${avail.join(", ") || "(none)"}`);
    }
    modelRoot.traverse((obj) => { if (obj !== modelRoot) obj.visible = false; });
    for (const m of matches) {
      let cur = m;
      while (cur && cur !== modelRoot) { cur.visible = true; cur = cur.parent; }
      m.traverse((desc) => { desc.visible = true; });
    }
    return restore;
  }
  async function handleCaptureRequest(req) {
    if (!req.requestId) return;
    let restoreIsolation = null;
    try {
      if (req.reload && currentFilePath) await loadModelFile(currentFilePath, true);
      const savedPos = camera.position.clone(), savedTarget = controls.target.clone(), savedWire = wireframe, savedGrid = showGrid, savedPlaying = isPlaying, savedTime = currentTime, savedClipIdx = activeClipIndex, savedMode = viewMode;
      const savedBg = scene.background ? scene.background.clone() : null;
      const savedAspect = camera.aspect, savedPixelRatio = renderer.getPixelRatio();
      if (savedMode !== "3d") setViewMode("3d");
      if (req.wireframe !== undefined) setWireframeState(Boolean(req.wireframe));
      if (req.animation && loadedModel && animations.length > 0) {
        const clipIdx = animations.findIndex((c) => c.name.toLowerCase() === String(req.animation).toLowerCase());
        if (clipIdx >= 0) { isPlaying = false; loadedModel.applyAnimationFrame(animations[clipIdx], Number(req.time || 0)); }
      }
      const isolateName = req.isolate || req.group || req.element || "";
      restoreIsolation = applyIsolation(isolateName);
      const bounds = computeVisibleBounds(modelRoot);
      const reqAngle = req.angle === undefined || req.angle === null || req.angle === "" ? "all" : String(req.angle).toLowerCase();
      const isMultiView = reqAngle === "all" || reqAngle === "multiview";

      let dataUrl, outWidth, outHeight;
      if (isMultiView) {
        const cellSize = Math.min(Math.max(Number(req.cellSize) || 448, 256), 640);
        const cols = 4, rows = 2;
        outWidth = cellSize * cols; outHeight = cellSize * rows;
        const composite = document.createElement("canvas");
        composite.width = outWidth; composite.height = outHeight;
        const ctx = composite.getContext("2d");
        ctx.fillStyle = "#16181d";
        ctx.fillRect(0, 0, outWidth, outHeight);

        scene.background = new THREE.Color(0x16181d);
        setGridState(req.grid === true);
        renderer.setPixelRatio(1);
        renderer.setSize(cellSize, cellSize, false);
        camera.aspect = 1;
        camera.updateProjectionMatrix();

        for (let i = 0; i < MULTI_VIEWS.length; i++) {
          const v = MULTI_VIEWS[i];
          const col = i % cols, row = Math.floor(i / cols);
          const x = col * cellSize, y = row * cellSize;
          setCameraPreset(v.angle, bounds);
          controls.update();
          renderer.render(scene, camera);
          ctx.drawImage(renderer.domElement, x, y, cellSize, cellSize);

          ctx.strokeStyle = "#2b303c";
          ctx.lineWidth = 2;
          ctx.strokeRect(x + 1, y + 1, cellSize - 2, cellSize - 2);

          const labelText = isolateName && i === 0 ? `${v.label} [${isolateName}]` : v.label;
          ctx.font = "bold 14px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";
          const textW = ctx.measureText(labelText).width;
          ctx.fillStyle = "rgba(15, 17, 22, 0.82)";
          ctx.fillRect(x + 8, y + 8, textW + 14, 24);
          ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
          ctx.lineWidth = 1;
          ctx.strokeRect(x + 8, y + 8, textW + 14, 24);
          ctx.fillStyle = "#f1f5f9";
          ctx.textBaseline = "middle";
          ctx.fillText(labelText, x + 15, y + 20);
        }
        dataUrl = composite.toDataURL("image/png");
      } else {
        if (req.grid !== undefined) setGridState(Boolean(req.grid));
        if (reqAngle !== "current") setCameraPreset(req.angle, bounds);
        controls.update(); renderer.render(scene, camera);
        dataUrl = renderer.domElement.toDataURL("image/png");
        outWidth = renderer.domElement.width;
        outHeight = renderer.domElement.height;
      }

      if (restoreIsolation) { restoreIsolation(); restoreIsolation = null; }
      renderer.setPixelRatio(savedPixelRatio);
      camera.aspect = savedAspect;
      camera.updateProjectionMatrix();
      handleResize();
      if (savedBg) scene.background = savedBg;
      camera.position.copy(savedPos); controls.target.copy(savedTarget); controls.update();
      setWireframeState(savedWire); setGridState(savedGrid);
      if (loadedModel && animations.length > 0) { activeClipIndex = savedClipIdx; currentTime = savedTime; isPlaying = savedPlaying; loadedModel.applyAnimationFrame(animations[activeClipIndex], currentTime); }
      if (savedMode !== "3d") setViewMode(savedMode);
      renderer.render(scene, camera);
      await fetch(`${BRIDGE_BASE}/capture-result`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: req.requestId, ok: true, filePath: currentFilePath, angle: reqAngle, isolate: isolateName || undefined, availableParts: getAvailableParts(), width: outWidth, height: outHeight, dataUrl }) });
    } catch (err) {
      if (restoreIsolation) { try { restoreIsolation(); } catch {} }
      await fetch(`${BRIDGE_BASE}/capture-result`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ requestId: req.requestId, ok: false, error: err && err.message ? err.message : "Capture failed" }) }).catch(() => {});
    }
  }
  btnMode3d.addEventListener("click", () => setViewMode("3d"));
  btnModeCode.addEventListener("click", () => setViewMode("code"));
  btnFit.addEventListener("click", () => setCameraPreset("iso"));
  btnWireframe.addEventListener("click", () => setWireframeState(!wireframe));
  btnGrid.addEventListener("click", () => setGridState(!showGrid));
  btnReload.addEventListener("click", () => { if (currentFilePath) loadModelFile(currentFilePath, true); });
  btnRetry.addEventListener("click", () => { if (currentFilePath) loadModelFile(currentFilePath, false); });
  btnCopyJson.addEventListener("click", () => { if (!currentRawJson) return; navigator.clipboard?.writeText(codeContentEl.textContent || currentRawJson).then(() => { btnCopyJson.textContent = tr("copied"); setTimeout(() => { btnCopyJson.textContent = tr("copyJson"); }, 1200); }); });
  btnPlay.addEventListener("click", () => { if (!animations.length) return; if (!isPlaying && currentTime >= duration) currentTime = 0; isPlaying = !isPlaying; updateAnimationUI(); });
  clipTrigger.addEventListener("click", (e) => { e.stopPropagation(); const isOpen = clipDropdown.classList.toggle("open"); clipMenu.classList.toggle("hidden", !isOpen); });
  window.addEventListener("click", () => closeClipMenu());
  timeScrubber.addEventListener("input", () => { if (!animations.length || !loadedModel) return; currentTime = Number(timeScrubber.value); loadedModel.applyAnimationFrame(animations[activeClipIndex], currentTime); updateAnimationUI(); });
  btnSpeed.addEventListener("click", () => { speedIndex = (speedIndex + 1) % SPEEDS.length; updateAnimationUI(); });
  btnLoop.addEventListener("click", () => { loop = !loop; updateAnimationUI(); });
  window.addEventListener("keydown", (e) => { if (e.code === "Space" && viewMode === "3d" && animations.length > 0 && document.activeElement?.tagName !== "SELECT") { e.preventDefault(); if (!isPlaying && currentTime >= duration) currentTime = 0; isPlaying = !isPlaying; updateAnimationUI(); } });
  window.addEventListener("dragover", (e) => e.preventDefault());
  window.addEventListener("drop", (e) => { e.preventDefault(); const f = e.dataTransfer?.files?.[0]; if (!f) return; const r = new FileReader(); r.onload = () => loadModelFromText(String(r.result || ""), f.name, false).catch((err) => { errorOverlay.classList.remove("hidden"); errorMessageEl.textContent = err.message; }); r.readAsText(f); });
  window.addEventListener("message", (event) => {
    const msg = event.data; if (!msg || typeof msg !== "object") return;
    if (msg.type === "taucode:init" && msg.payload) {
      if (msg.payload.theme) applyTheme(msg.payload.theme);
      if (msg.payload.language) applyLanguage(msg.payload.language);
      if (msg.payload.filePath && msg.payload.filePath !== currentFilePath) loadModelFile(msg.payload.filePath, false);
    } else if (msg.type === "taucode:themeChanged" && msg.payload) applyTheme(msg.payload.theme);
    else if (msg.type === "taucode:languageChanged" && msg.payload) applyLanguage(msg.payload.language);
  });

  initThree();
  const params = new URLSearchParams(window.location.search);
  if (params.get("theme")) applyTheme(params.get("theme"));
  applyLanguage(params.get("lang") || navigator.language || "en");
  const initialFile = params.get("file") || params.get("model");
  if (initialFile) loadModelFile(initialFile, false); else emptyOverlay.classList.remove("hidden");
  if (window.parent && window.parent !== window) window.parent.postMessage({ type: "taucode:ready" }, "*");
})();
