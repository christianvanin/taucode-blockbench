# Offline PNG export

Call `bb_export_png` with `filePath` pointing to a trusted .bbmodel and `outputPath` pointing to a new .png file. No viewer connection is needed. The default is a transparent 1600 pixel square. Choose `size` from 128 to 4096, `white` for an opaque white background and `view` from three-quarter, front, back, left, right, top or bottom.

This software renderer uses the existing static scene transforms, a depth buffer, directional shading and nearest-neighbor sampling of embedded PNG textures. Alpha below 128 is discarded. No blended translucency, shadows, animation or antialiasing. Dense models may need a smaller resolution.

Run `npm ci` and `node --test png.test.js` in `mcp/src`. Use `npm run build` to regenerate the extension’s bundled server before launching it. The source change adds no runtime dependencies.

