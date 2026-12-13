# Vegetation library and manual placement

Windows x64 portable build · December 12, 2026

## Find and place a species

1. In **Tree** or **Plant**, use the search field under **Preset**. Try “mangrove”, “Pinus”, or “wetland”. The filter offers plant groups and botanical genera. Clear both filters to see every choice. Select a result or press Enter to open the first match.
2. Set the shape and seed. Tree has a **Crown, roots & fronds** section with five widths from crown base to tip, crown depth, branch arch, trunk bulge, root count and frond controls.
3. Choose **Place in environment**. Click terrain once per copy or switch to **Scatter** and drag. Radius and spacing use meters. A click with Scatter also makes a group. Each stroke stores its sampled locations, turns and scale variation. For close placement, lower the spacing or use **Place one**.
4. Use **Done · orbit** or Esc to resume orbiting. Changing the world seed regenerates Meadow. Placed items keep their horizontal coordinates, rotation, scale, shape seed and triangle settings. Only their ground height follows the terrain.
5. Use **Save project** to keep a JSON file. **Restore last workspace** reads the prior automatic save from the portable profile. Files from before manual placement open with an empty manual layer. Keep a copy before opening a new project in an older build, which may discard the extra fields.

**Place from** in Environment uses the current tree or plant definition. Existing copies retain the settings they had when placed. Plant Studio’s separate **Add to environment** command replaces the automatic species mix for a layer. Meadow’s density brush and masks affect automatic placement. Use **Select** and **Remove selected** to remove manual items.

## Edit a tree or a stroke

Under **Manual placement**, choose **Select** and click a planted item. **Edit scope** switches between one item and its entire stroke. The outline and selected count reflect the active scope. A mixed group shows the clicked tree’s settings and a warning. Applying the controls to that group replaces the individual overrides. Undo restores them together.

Each positive whole number limits the **total triangles per tree** at that LOD. The budget includes trunk, branches, roots, fronds, foliage and any trellis geometry. A blank means Auto. Enter nonincreasing ceilings and choose **Generate LODs**. The actual count may come in below the requested value. A rejected edit leaves the previous trees intact. The smallest feasible count may still be too sparse to look good.

| Red Mangrove example | LOD 0 | LOD 1 | LOD 2 |
| --- | ---: | ---: | ---: |
| Ten-tree stroke, per tree | 4,000 | 1,200 | 300 |
| One member after an individual edit | 12,000 | 4,000 | 800 |

Use the LOD buttons to inspect a selection, then **Automatic preview distance** to resume distance-based switching. Only the manual selection is pinned. Save, undo, redo and export preserve the settings independently of current preview distance.

## Export and compatibility

In Environment, open **Output** and choose **Export environment pack**. Each distinct manual definition gets three reusable GLBs. The chunk files carry every transform, placement ID and stroke ID, including off-camera items. With manual placements present, enable **Keep tree alongside other assets** only if you also want a separate authored tree at the origin. Use the [Unity importer](../unity/README.md) on the extracted manifest. Unity reconstructs meshes, materials and LOD groups. Procedural wind animation needs an engine shader.

A scene supports up to 30,000 manual points and 1,024 distinct manual definitions within the 8 MB project file limit. Large numbers of individually simplified trees increase load time, memory and draw calls. Group edits let matching trees share geometry. Browser profile storage can fill earlier than the project file limit. Save important layouts to a file.

## Coverage and limitations

The editor lists 514 tree choices and 420 plant choices, including original EZ presets. The [pinned ProcThreeTree source](https://github.com/SamG-Coder/ProcThreeTree/tree/e460832d74cbdedc6fceb0bc0d0bb25e31c115d1) contributes 500 tree records and 396 other plant records. Of those, 883 use new EZ recipes. Thirteen entries reuse an existing matching species. The original ten Meadow plant choices remain available separately.

| Source entry | Existing EZ definition |
| --- | --- |
| Blue Spruce, Coast Redwood, Ginkgo, Paper Birch, Sugar Maple, Weeping Willow | Same name |
| Cedar of Lebanon | Lebanon Cedar |
| Common Box | Dense boxwood |
| Common Heather | heather-cushion |
| Big Sagebrush | sagebrush |
| Bracken | bracken |
| Saguaro | saguaro-cactus |
| White Clover | clover-groundcover |

The catalog preserves source IDs, names, habitat tags and shape parameters. The inventory labels describe how records were matched. The 167 related tree variants and 716 other candidates are available as native approximations. A shared habit can produce similar silhouettes. The 883 added recipes share [60 botanical texture sets](BOTANICAL_TEXTURES.md). To update existing manual placements, open **Manual placement → Library textures → Apply to all placements**. Some specialty plants, especially grains, orchids and succulents, use simplified structures. Climbers and epiphytes are freestanding. Aquatics use the ground surface. There is no host attachment, water simulation or separate growth engine.

The source and attribution are recorded in the [third-party notices](../desktop/resources/THIRD-PARTY-NOTICES.md). The app ships the generated catalog and uses no external plant service.
