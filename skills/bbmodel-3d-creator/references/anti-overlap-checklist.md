# Anti-Overlap & Anti-Z-Fighting Checklist
1. Never place two cube faces on the same plane: protrude layered details by `+0.05` to `+0.25` units.
2. Always call `bb_auto_pack_uv({ filePath, textureIndex: 0, padding: 1, texelDensity: 1 })` BEFORE `bb_paint_uv_face`.
3. Run `bb_audit_model({ filePath, fix: true })` and verify `zFightingCount === 0` and `uvOverlapCount === 0`.
4. Inspect `bb_capture_viewport` from `iso`, `front`, and `back`/`left`.
