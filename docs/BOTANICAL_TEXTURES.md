# Botanical textures

## Choosing a material

Pick a species in the **Tree** or **Plant** library. New selections automatically load the recommended materials. Try Silver Birch for pale bark, Red Mangrove for waxy leaves, or Common Poppy for crinkled petals. Change the bark and foliage independently in Tree, or open **Surface** in Plant to edit individual materials. The available plant leaf textures depend on the leaf shape.

**Existing projects keep their saved textures.** To switch the current species, choose **Apply library textures** in the Tree preset section or the Plant **Surface** section. In **Environment**, open **Manual placement → Library textures** and choose **Apply to all placements**. This replaces custom texture choices on all matching placed species. Undo restores the previous choices. The buttons appear only if there are matching materials to change.

Switching materials preserves geometry settings, colors, seeds, triangle targets and placement transforms. A saved custom tint still multiplies the new artwork, so an older project can look different from a freshly selected preset. The automatic Meadow biome keeps its existing appearance.

## Coverage

The original library has 896 catalog entries. The 493 added tree recipes and 390 added plant recipes select materials by genus, bark character, leaf shape, growth habit and flowering traits. The 13 entries mapped to existing EZ presets keep their original materials. Related species share surfaces. The shapes and color variations come from the individual presets.

| Material | Sets | Examples |
| --- | ---: | --- |
| Bark and stems | 21 | Birch, oak, palm, eucalyptus, bamboo, cactus |
| Tree foliage and flowers | 24 | Needle sprays, broadleaves, palm fronds, fern, blossom |
| Plant leaves | 9 | Grass blade, nettle, succulent, water lily |
| Flower petals | 5 | Poppy, rose, sunflower, orchid, iris |
| Flower centers | 1 | Pollen |

Each of the 60 sets includes four 512 × 512 maps. Load the color file in sRGB and the other three as linear data. Tree foliage PNGs carry alpha in the color file. Use alpha clipping for these cards. Plant blades and petals use shaped geometry. Normal maps use the OpenGL convention. The companion roughness and ambient occlusion maps are grayscale. The GLBs embed the material maps for each LOD. The receiving renderer controls shading and how the channels are applied.

## Sources and rebuilding

The nine original ImageGen sheets are stored in `assets/botanical`. The offline baker creates masks and variants, adjusts edges, and estimates relief, roughness and cavity shading from artwork. These maps approximate a surface from its color artwork. They do not represent measured physical properties. No textures were downloaded from ProcThreeTree. Runtime maps live under `src/app/public/textures/botanical`. Source sheets and runtime maps use Git LFS.

Run these commands in PowerShell from the repository root to rebake. The app itself does not need Sharp.

```powershell
npm.cmd install --prefix artifacts/botanical-tools --no-save --no-package-lock sharp@0.34.5
$env:EZ_SHARP_PATH = (Resolve-Path 'artifacts/botanical-tools/node_modules/sharp').Path
node scripts/bake-botanical.mjs
npm.cmd run build:lib
node --test tests/botanical-materials.test.js
node scripts/botanical-smoke.mjs
```

The baker writes a contact sheet and statistics in `artifacts/botanical`. The browser check writes the per-species inventory and material coverage there. Pass an older project containing only expanded manual presets as an optional argument to exercise bulk application and Undo.
