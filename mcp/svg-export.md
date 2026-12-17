# Offline SVG export

Call `bb_export_svg` with `filePath` pointing to a trusted .bbmodel and `outputPath` pointing to a new .svg file. No connected viewer is needed.

Choose `style` from shaded (default), flat or line. The editable paths are grouped by element. The line option keeps visible edges and suppresses coplanar triangle seams. Use `view` three-quarter (default), front, back, left, right, top or bottom. Set `white` for a white background. Size defaults to 1600 and ranges from 128 to 4096.

Static cubes and triangulated meshes use the existing scene transforms. Colors sample the UV centroid of each triangle from embedded PNGs with an alpha cutoff of 128. Fine texture patterns and translucent surfaces are simplified. Projection is limited to 6,500 triangles and has a clipping work limit for dense overlaps.

Run `npm ci` and `node --test svg.test.js` in `mcp/src`. Use `npm run build` to regenerate the extension’s bundled server before launching it. The source change adds no runtime dependencies.

