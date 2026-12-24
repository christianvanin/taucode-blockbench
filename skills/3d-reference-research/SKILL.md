---
version: 1.0.0
name: 3d-reference-research
description: >-
  WEB RESEARCH & PROPORTION STUDY FOR 3D MODELING: Use BEFORE generating reference images or
  building any recognizable, real-world, technical, architectural, mechanical, biological, or
  detailed 3D model (.bbmodel or any 3D asset). Enforces fast targeted web research (search_web)
  for real-world dimensions, length/width/height ratios, 3-view orthographic blueprints, structural
  sub-components, authentic materials/colors, and silhouette details so 3D proportions and anatomy
  are accurate instead of guessed.
---

# 3D Reference Research & Proportion Study

> **GOAL — ACCURATE PROPORTIONS & REAL STRUCTURE BEFORE MODELING:**
> Never guess the proportions, silhouette, or structural anatomy of a recognizable real-world, technical, historical, architectural, or biological subject from memory alone. Spend **1–3 fast web searches** before modeling or generating a reference image to lock down real dimensions, ratios, key parts, and authentic materials.

## When to Run
- **ALWAYS run** right before Phase 1 (reference generation / blueprint) whenever the user requests a recognizable real-world, technical, mechanical, architectural, natural, or specialized 3D subject.
- **Skip** only when the subject is purely abstract/geometric, or when the user already supplied complete orthographic blueprints and exact dimensions.
- **Offline / Blocked Fallback**: If web search is unavailable or a page is blocked/gated (login, paywall, CAPTCHA), never stall — fall back cleanly to your best structural analysis and proceed.

## Step 1: Targeted Web Research (`search_web` — 1 to 3 concise queries)
Run up to 3 focused searches in parallel covering:
1. **Dimensions, Ratios & 3-View Silhouette**:
   - Query pattern: `"<subject>" dimensions length width height proportions 3-view blueprint`
   - Extract exact real-world ratios (`L : W : H`), overall profile from front/side/top, taper/curvature of primary volumes, and relative size/placement of major sub-assemblies.
2. **Structural Breakdown & Key Details**:
   - Query pattern: `"<subject>" anatomy OR components OR structural parts labeled diagram`
   - Identify every iconic structural feature, recessed cavity, transparent/glazed opening, frame, joint, trim, and secondary attachment so nothing defining is omitted or placed inaccurately.
3. **Materials, Colors & Visual Finish**:
   - Query pattern: `"<subject>" materials color scheme markings reference photo`
   - Capture authentic base colors, contrast trims, matte vs metallic vs semi-transparent materials, and characteristic surface patterns.

*(Optional: If a clean public orthographic/schematic reference image URL is directly available and helpful, inspect it to verify silhouette curvature and part alignment; never waste turns crawling noisy galleries.)*

## Step 2: Convert Findings into a Compact Model-Unit Proportion Sheet
Before calling `image-generator` or any 3D modeling tool, write a brief internal **Proportion & Structure Sheet** (5–10 lines):
1. **Normalized Model-Unit Ratios**: Choose a clean primary span (e.g., `length = 64` or `48` units) and compute exact proportional `width`, `height`, and sub-part dimensions from the real-world ratios found online.
2. **Silhouette & Curvature Notes**: Specify which volumes are rounded/tapered/curved vs angular/chamfered, exact inclination/sweep angles, and symmetry vs asymmetry.
3. **Key Structural Inventory**: Bullet list of all essential exterior, hollow/interior, and transparent (`#RRGGBBAA`) components and their exact attachment positions.
4. **Authentic Palette**: Exact hex colors and material types (opaque matte, metallic, semi-transparent glass/lens, emissive/accent).

## Step 3: Hand Off to 3D Modeling (`bbmodel-3d-creator`)
- Inject the verified silhouette, key structural features, and authentic color palette directly into the **Phase 1 reference image prompt** (or textual Visual Reference Blueprint) so the reference image itself is anatomically and proportionally accurate.
- Use the normalized model-unit ratios directly during **Phase 2–3** modeling so every primary volume, joint, and sub-part matches real-world proportions across all 8 views during **Phase 3.5 Visual QA**.
