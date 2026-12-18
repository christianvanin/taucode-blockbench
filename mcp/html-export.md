# Offline HTML export

Use `bb_export_html` with `filePath` pointing to a trusted .bbmodel with embedded PNGs and `outputPath` pointing to a new .html file. Keep the viewer directory alongside mcp when packaging. The HTML embeds Three.js, BBModelLoader and extractable model data. Review model metadata before sharing.

Open locally in a WebGL2 browser. Drag to orbit, right-drag to pan, middle-drag to roll, scroll to zoom. Toggle top-level parts, explode, scrub assembly progress or save a PNG. The viewer uses a dark TauCode-style palette and keeps the loader’s texture transparency. Assembly skips single wrapper groups and separates rigid parts along the longest model axis. Dense stacks spread from the center instead, so concentric or interlocking parts may still overlap. Use visibility controls to isolate those parts. Play motion uses available model clips and depends on the loader's animation support. This is a visual aid, not a simulation of mechanical constraints.

For a visual check, open an exported model with translucent panels offline. Orbit it to check the contents through the panels. Try Explode and Play assembly, then reset and compare with the initial view. Repeat with grouped parts under a rotated parent.

Run `npm ci` and `node --test html.test.js` in `mcp/src`. Use `npm run build` to regenerate the extension’s bundled server before launching it. The source change adds no runtime dependencies.

