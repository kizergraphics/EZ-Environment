# EZ Environment

Build procedural trees, plants and rocks, arrange them on rolling terrain, and export the scene to a game engine. EZ Environment runs offline and saves editable projects as JSON.

**[Download v1.3.0 for Windows x64](https://github.com/kizergraphics/EZ-Environment/releases/download/v1.3.0/EZ-Environment-1.3.0-Portable.exe)** · [User guide](docs/USER_GUIDE.md) · [Unity importer](unity/README.md) · [Run from source](#run-from-source)

## What's new in v1.3.0

Search the vegetation library, paint a group of plants, then set the detail budget for each tree before exporting.

| Find a red mangrove by genus | Shape a common poppy in Plant Studio |
| --- | --- |
| ![A red mangrove with exposed roots and the genus search field set to Rhizophora](docs/images/tree.jpg) | ![Common poppy with red petals and editable flower height and branching controls](docs/images/poppy.jpg) |

- **Search 514 tree and 420 plant presets** by name, genus or habitat. Shape the crown, arch the branches, or adjust exposed roots and fronds.
- **Paint a grove** with the Scatter brush or place individual trees and plants. Change the Meadow seed and the plants you placed stay at the same map coordinates, following the new ground height.
- **Set triangle limits for three levels of detail (LODs)** on one tree or an entire brush stroke. For example, give a grove a shared budget, then raise the limit on a foreground tree. Each limit covers the whole tree, including foliage and roots.
- **Choose from 60 shared botanical texture sets** for bark, foliage, leaves and flowers. Each set includes color, normal, roughness and ambient occlusion maps. Existing projects keep their textures until you choose to update them.

### Compare levels of detail

| Trees from mangroves to cherry blossoms | Plants from poppies to azaleas |
| --- | --- |
| [![Nine trees shown at LOD 0, 1 and 2](docs/images/gallery.jpg)](docs/images/gallery.jpg) | [![Nine plants shown at LOD 0, 1 and 2](docs/images/plants.jpg)](docs/images/plants.jpg) |

[See the triangle counts for a ten-tree selection](docs/images/budgets.jpg) · [Learn how to paint and edit groups](docs/VEGETATION.md) · [Update textures in an older project](docs/BOTANICAL_TEXTURES.md)

## Get started with the Windows release

1. Download [EZ-Environment-1.3.0-Portable.exe](https://github.com/kizergraphics/EZ-Environment/releases/download/v1.3.0/EZ-Environment-1.3.0-Portable.exe) and open it in a writable folder. The v1.3.0 executable is unsigned, so Windows may show an unknown-publisher warning.
2. Start in **Tree**, **Plant** or **Rock**. Choose a preset and seed, then adjust the shape and materials. Changing tree height regrows the branches from the seed while keeping leaf proportions intact.
3. Choose **Place in environment** in Tree or Plant, then click to place one copy or drag with **Scatter**. Press Esc to orbit the Meadow scene. Adjust the terrain, lighting, fog and wind. Paint density and exclusion masks to control where vegetation grows.
4. Choose **Save project** for a portable JSON file. If you move the executable, take the adjacent `EZ Environment Data` folder with it to keep your local workspace and preferences.

The portable app runs without an installer, account, Node.js or Unity. [Release notes](https://github.com/kizergraphics/EZ-Environment/releases/latest) cover the latest Windows build.

## Export options

| Output | Best for | Includes |
|---|---|---|
| Preset JSON | Recreating or sharing an authored asset | Seed and editable generator settings |
| Standalone GLB | A single tree, plant, or rock | Geometry plus embedded PBR textures |
| Asset + LOD pack | Engine-ready individual assets | Three GLBs, preset, manifest, reusable textures, and material catalog |
| Environment pack | Reconstructing a full authored scene | Terrain, species assets, explicit LODs, placements, materials, and manifest |
| PNG capture | Review and presentation | Viewport, 1080p, or 4K render |

Environment packs retain authored placements even when preview quality or camera culling hides instances in the editor. Optional instanced and baked-chunk GLBs are available for pipelines that support them.

## Unity workflow

The repository includes a Unity importer that rebuilds an exported pack with shared meshes, editable materials, `LODGroup`s, transforms, tint, and supported collider metadata.

1. Install Unity's `com.unity.cloud.gltfast` package.
2. Copy the [`unity`](unity) directory into `Assets/EZEnvironment` in your project.
3. Extract an EZ Environment pack.
4. Choose **Tools → EZ Environment → Import Extracted Pack...** and select its `manifest.json`.

See the [complete Unity import guide](unity/README.md) for render-pipeline notes, coordinate conversion, wind metadata, collider behavior, and validation details.

## Run from source

Install Git LFS, Node.js 24 and npm before cloning. Git LFS downloads the texture files.

```bash
git clone https://github.com/kizergraphics/EZ-Environment.git
cd EZ-Environment
npm ci
npm run build:lib
npm run dev
```

Useful commands:

| Command | Purpose |
|---|---|
| `npm run dev` | Start the browser app with Vite |
| `npm run app` | Build the reusable tree library and start the app |
| `npm run build:app` | Build the production web application |
| `npm run build:lib` | Build the reusable EZ-Tree-compatible library |
| `npm run desktop:dev` | Run the Electron desktop shell in development |
| `npm run desktop:pack` | Create the portable Windows x64 executable |
| `node --test tests/*.test.js` | Run the core test suite |
| `npm run test:desktop` | Run desktop security tests |

## Documentation

- [User guide](docs/USER_GUIDE.md) — navigation, authoring, environments, saves, exports, portability, and practical limits.
- [Release notes](https://github.com/kizergraphics/EZ-Environment/releases/tag/v1.3.0) — Windows download and upgrade instructions.
- [Desktop build and security](docs/desktop.md) — packaging, offline resources, and runtime boundaries.
- [Unity importer](unity/README.md) — importing exported packs into Unity.
- [Material sources](src/app/materials/README.md) — texture provenance and material notes.
- [Roadmap](ROADMAP.md) and [changelog](CHANGELOG.md) — project direction and version history.
- [Security policy](SECURITY.md) — private vulnerability reporting.

## Scope and practical limits

EZ Environment is a bounded scene authoring tool, not an infinite terrain engine. Authoring radius is 16–256 meters, and dense worlds with steep terrain or many detailed custom species can exceed a machine's comfortable preview budget. Start at Medium quality and increase complexity incrementally.

Exports contain static geometry and standard material fallbacks. A receiving engine is responsible for its own lighting, sky, fog, shadows, ambient occlusion, and compatible vegetation wind shader. Botanical detail maps are artistically authored rather than measured scans.

## Credits and license

EZ Environment is released under the [MIT License](LICENSE). Its tree-generation core originates from [Daniel Greenheck's EZ-Tree](https://github.com/dgreenheck/ez-tree), also released under MIT. Bundled third-party code and asset notices are included with the desktop application and in the relevant source directories.
