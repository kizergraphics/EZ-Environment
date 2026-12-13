# Vegetation verification

December 12, 2026 · Windows x64 · Node 24

## Portable release

The Windows x64 portable EXE was copied to a path containing spaces and launched with an isolated profile. The app blocked the remote test request and loaded the local decoder and textures. Both launches exited normally. The second launch restored 21 manual placements and exported them again. Every placement ID, stroke ID and three-level triangle count matched.

The packaged 1920 × 1080 Naturalistic Medium replay averaged 16.67 ms per frame with an 18 ms 95th percentile. The development catalog regression also passed both Meadow appearance modes. Its separate example gallery emitted a WebGL shader compiler warning (X4008, floating point division by zero). The test reported no browser or WebGL errors.

SHA-256 `9e2fe635206bf670b5e68c905a8b0009d001e9fbe17f2b89d7efb373fe0daa88`

## Results

- Both production builds completed. The Node and desktop security suites passed all 157 tests. The full and production-only npm audits each reported zero known vulnerabilities.
- All 896 catalog records round-tripped through project validation. All 2,688 generated LODs had finite attributes, positive triangle counts and nonincreasing detail. A geometry-only GLB export of each LOD matched its source triangle count.
- Vertex attributes and indices for all 24 original EZ library presets matched the baseline at every LOD. That comparison includes the three bush presets outside the tree picker.
- The production browser test used the search field, terrain clicks, scatter, camera distance changes, mixed targets, invalid budgets, undo, redo, seed changes, autosave, legacy load and reopening. An invalid placement ID was rejected without changing the scene. A second pass dragged a continuous stroke and verified one-step undo and redo. Its exported pack contained 83 manual placements.
- The 31-placement pilot used 21 Red Mangroves and 10 Common Poppies. The environment pack contained four distinct manual assets. Each transform occurred once. Independent GLB index counts matched all 12 preview and manifest counts.
- Unity 6000.3.18f1 with glTFast 6.20.0 imported the compact pilot pack with automatic Meadow layers disabled. After saving and reopening the scene, the batch check verified all 31 manual objects, positions, rotations, scales, editable material assignments, three LOD transition settings per object and mesh triangle counts. This checks imported data without evaluating the look of shaders in a running game.

| Pilot definition | LOD 0 | LOD 1 | LOD 2 |
| --- | ---: | ---: | ---: |
| Red Mangrove, Auto | 26,896 | 10,258 | 4,928 |
| Red Mangrove, 12,000 / 4,000 / 800 | 11,899 | 3,949 | 756 |
| Red Mangrove, 4,000 / 1,200 / 300 | 3,949 | 1,174 | 296 |
| Common Poppy, Auto | 1,620 | 738 | 368 |

The visual review sampled nine trees across three seeds and three automatic LODs, plus nine plant examples at three LODs. The gallery exposed low crowns and short palm fronds. The revised growth settings expose the mangrove roots and preserve a shallow umbrella canopy on Italian Stone Pine. Visual equivalence to every source species is unverified. See the [coverage notes](VEGETATION.md) for specialized forms.

## Performance sample

Headless Edge, 1600 × 900, default medium quality. These are single-machine samples. The dense cases add 2,000 poppies and 100 pines to Meadow. Load time in those cases measures restoring a project in an already running app. The first two rows measure startup.

| Scene | Load | Saved bytes | Geometries / textures | Draw calls | Frame time p95 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Meadow before | 7.12 s | 9,651 | 81 / 52 | 341 | 17.3 ms |
| Meadow with the new library | 7.31 s | 9,821 | 81 / 52 | 341 | 17.9 ms |
| Dense, shared settings | 0.37 s | 152,738 | 91 / 64 | 353 | 17.7 ms |
| Dense, 20 individual overrides | 2.23 s | 178,962 | 132 / 64 | 433 | 17.5 ms |

Meadow retained placement hash `c94af913` and 594,420 rendered triangles. The dense scene with overrides exported all 2,100 distinct IDs in 22.4 seconds at the 512 px texture setting. Five edit and undo cycles retained the same texture and wind binding counts in both scenes. The shared scene added one geometry after the first selection outline rendered. The override scene remained at 132 geometries. Resource counts do not measure total GPU or process memory.

## Reproduce

Run these checks from the repository root with dependencies and Git LFS assets present. Browser checks use installed Microsoft Edge. The catalog already ships in the repository. To regenerate it, pass a trusted checkout of the pinned revision to `node scripts/import-botany.mjs`.

```powershell
npm.cmd run build:lib
node --test tests/*.test.js desktop/security.test.cjs
npm.cmd run build:app
npm.cmd audit
npm.cmd audit --omit=dev
node scripts/check-botany.mjs
node scripts/vegetation-baseline.mjs current
node scripts/vegetation-smoke.mjs
node scripts/vegetation-scale.mjs
node scripts/vegetation-gallery.mjs
node scripts/vegetation-gallery.mjs --seeds
node scripts/vegetation-gallery.mjs --plants
```

Set `EZ_DRAG=1` for a continuous scatter stroke or `EZ_SMALL_PACK=1` for the Unity pilot before running the smoke script. For the legacy comparison extract `src/lib` from Git revision `daf90ef` under `artifacts/vegetation/legacy` and run `node scripts/vegetation-legacy.mjs`.

For Unity, put the importer in the test project's Assets folder and copy `scripts/VegetationValidation.cs` into Assets/Editor. Extract the compact pack into a folder called `pack` next to the test project. Run Unity in batch mode with `-executeMethod VegetationValidation.Run` on an isolated project.

For the portable release, use a fresh output folder and pass that exact EXE to `npm.cmd run test:desktop:portable -- <exe-path>`. Compare its SHA-256 to the one recorded in `artifacts/desktop/portable-report.json`.
