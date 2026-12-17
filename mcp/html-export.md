# Offline HTML export

Use `bb_export_html` with `filePath` pointing to a trusted .bbmodel with embedded PNGs and `outputPath` pointing to a new .html file. Keep the viewer directory alongside mcp when packaging. The HTML embeds Three.js, BBModelLoader and extractable model data. Review model metadata before sharing.

Open locally in a WebGL2 browser. Drag to orbit, right-drag to pan, middle-drag to roll, scroll to zoom. Toggle top-level parts, explode, scrub assembly progress or save a PNG. The assembly sequence spreads top-level parts automatically. Play motion uses available model clips and depends on the loader's animation support. This is a visual aid, not a simulation of mechanical constraints.

Run `npm ci` and `node --test html.test.js` in `mcp/src`. Use `npm run build` to regenerate the extension’s bundled server before launching it. The source change adds no runtime dependencies.

