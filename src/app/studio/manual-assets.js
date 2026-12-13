import * as THREE from 'three';
import { prepareTreeProject } from './tree-project.js';
import { createTreeLODAsset } from '../generators/tree-lods.js';
import {
  triangleSimplifierReady,
  triangleCount,
} from '../generators/triangle-targets.js';
import { makeAuthoredSpecies, collectMeshes } from '../environment/species.js';
import { disposeObject } from '../environment/assets.js';
import { prepareAssetMaterials } from '../materials/pbr.js';
import { awaitTextureReadiness } from '../materials/readiness.js';
import { terrainHeight } from '../environment/placement.js';
import { assetLayer } from '../generators/catalog.js';

async function build({ kind, settings }, studio) {
  if (kind === 'plant') {
    const asset = await makeAuthoredSpecies(settings);
    try {
      await prepareAssetMaterials(asset);
      return asset;
    } catch (error) {
      asset.dispose();
      throw error;
    }
  }
  await triangleSimplifierReady;
  const tree = prepareTreeProject(settings, studio.tree);
  try {
    await awaitTextureReadiness(tree);
    const asset = createTreeLODAsset(tree, {
      ...settings,
      version: 1,
      archetype: 'tree',
    });
    const length = asset.trunkLength ?? settings.branch.length[0],
      radius = asset.trunkRadius ?? settings.branch.radius[0];
    return {
      ...asset,
      collider: {
        mode: 'box',
        center: [0, length / 2, 0],
        size: [radius * 2, length, radius * 2],
      },
      dispose() {
        asset.dispose();
        disposeObject(tree);
      },
    };
  } catch (error) {
    disposeObject(tree);
    throw error;
  }
}

// Stage resources before touching either the visible batches or the history.
export async function prepareAssets(studio, state, prior) {
  const created = [],
    assets = [],
    cache = new Map(prior.map((a) => [a.key, a]));
  const cancel = () => created.splice(0).forEach((a) => a.dispose());
  try {
    for (const [i, d] of state.definitions.entries()) {
      const key = JSON.stringify(d);
      if (!cache.has(key)) {
        try {
          const asset = await build(d, studio);
          created.push(asset);
          asset.key = key;
          asset.counts = asset.lods.map(triangleCount);
          asset.box = new THREE.Box3().setFromObject(asset.lods[0]);
          cache.set(key, asset);
        } catch (error) {
          const p = state.points.find((p) => p.asset === i);
          throw new Error(
            (d.settings.species || d.kind) +
              ' #' +
              p.id +
              ' · ' +
              error.message,
          );
        }
      }
      assets.push(cache.get(key));
    }
    return { assets, cancel };
  } catch (error) {
    cancel();
    throw error;
  }
}

function transform(p, options) {
  return [p.x, terrainHeight(p.x, p.z, options), p.z];
}
export function exportManual(
  state,
  assets,
  options,
  registry,
  chunks,
  hashData,
) {
  const ids = assets.map((asset) => {
    const id = 'manual-' + hashData(asset.definition);
    if (registry.has(id))
      throw new Error('Duplicate manual asset identifier: ' + id);
    registry.set(id, { ...asset, definitionHash: id });
    return id;
  });
  let trees = 0;
  for (const p of state.points) {
    const d = state.definitions[p.asset];
    const layer = d.kind === 'tree' ? 'trees' : assetLayer(d.settings);
    if (layer === 'trees') trees++;
    const x = Math.floor(p.x / options.chunkSize),
      z = Math.floor(p.z / options.chunkSize),
      key = x + ':' + z;
    if (!chunks.has(key)) chunks.set(key, { x, z, layers: {} });
    const layers = chunks.get(key).layers;
    layers[layer] ??= { records: [], shortfall: 0, attempts: 0 };
    layers[layer].records.push({
      species: ids[p.asset],
      position: transform(p, options),
      normal: [0, 1, 0],
      rotation: [0, Math.sin(p.yaw / 2), 0, Math.cos(p.yaw / 2)],
      yaw: p.yaw,
      scale: [p.scale, p.scale, p.scale],
      tint: 1,
      variationSeed: d.settings.seed,
      placementId: p.id,
      strokeId: p.group,
    });
  }
  return trees;
}

// Share source geometry across instances. The pick list always follows the
// current LOD partition, independent of the order used by the automatic grove.
export class ManualView {
  constructor(studio) {
    this.studio = studio;
    this.root = new THREE.Group();
    this.root.name = 'Placed vegetation';
    studio.scene.add(this.root);
    this.highlight = new THREE.Box3Helper(new THREE.Box3(), 0xdafa85);
    this.highlight.visible = false;
    this.highlight.userData.editorOnly = true;
    studio.scene.add(this.highlight);
    this.batches = [];
    this.camera = new THREE.Vector3();
  }
  clear() {
    for (const b of this.batches)
      for (const { mesh } of b.parts) {
        mesh.dispose();
        for (const m of [mesh.material].flat()) m.dispose();
      }
    this.batches = [];
    this.root.clear();
    this.options = null;
    this.highlight.visible = false;
  }
  rebuild(state, assets) {
    this.clear();
    const groups = assets.map(() => []);
    for (const p of state.points) groups[p.asset].push(p);
    assets.forEach((asset, index) => {
      const points = groups[index],
        height = asset.box.max.y;
      asset.lods.forEach((lod, level) => {
        const ids = [];
        const parts = collectMeshes(lod).map(
          ({ geometry, material, matrix }) => {
            const copy = (mat) => {
              const m = mat.clone();
              this.studio.environment.wind.attach(
                m,
                height,
                0.1,
                !!geometry.attributes.windWeight,
              );
              return m;
            };
            const mesh = new THREE.InstancedMesh(
              geometry,
              Array.isArray(material) ? material.map(copy) : copy(material),
              points.length,
            );
            mesh.userData.ids = ids;
            mesh.castShadow = state.definitions[index].kind === 'tree';
            mesh.receiveShadow = true;
            mesh.count = 0;
            mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            this.root.add(mesh);
            return { mesh, matrix };
          },
        );
        this.batches.push({ points, parts, ids, level, asset });
      });
    });
  }
  update(selection, forced, dirty) {
    const {
      camera,
      mode,
      environment: { options },
      cleanView,
    } = this.studio;
    this.root.visible = mode === 'environment';
    this.highlight.visible =
      this.root.visible && !cleanView && !!selection.size;
    if (!this.root.visible || !this.batches.length) return;
    if (
      !dirty &&
      this.options === options &&
      this.camera.distanceToSquared(camera.position) < 0.09
    )
      return;
    if (this.options !== options) {
      this.positions = new Map();
      for (const b of this.batches)
        if (b.level === 0)
          for (const p of b.points)
            this.positions.set(p, transform(p, options));
    }
    this.options = options;
    this.camera.copy(camera.position);
    const matrix = new THREE.Matrix4(),
      world = new THREE.Matrix4(),
      scale = new THREE.Vector3(),
      pos = new THREE.Vector3(),
      box = new THREE.Box3();
    this.highlight.box.makeEmpty();
    for (const { points, level, parts, ids, asset } of this.batches) {
      ids.length = 0;
      for (const p of points) {
        const selected = selection.has(p.id);
        pos.fromArray(this.positions.get(p));
        const distance = this.camera.distanceTo(pos);
        if (
          (selected && forced !== null
            ? forced
            : distance < 45
              ? 0
              : distance < 110
                ? 1
                : 2) !== level
        )
          continue;

        world
          .makeRotationY(p.yaw)
          .scale(scale.setScalar(p.scale))
          .setPosition(pos);
        if (selected)
          this.highlight.box.union(box.copy(asset.box).applyMatrix4(world));
        for (const { mesh, matrix: local } of parts)
          mesh.setMatrixAt(ids.length, matrix.multiplyMatrices(world, local));
        ids.push(p.id);
      }
      for (const { mesh } of parts) {
        mesh.count = ids.length;
        mesh.visible = !!ids.length;
        if (mesh.visible) {
          mesh.instanceMatrix.needsUpdate = true;
          mesh.computeBoundingSphere();
        }
      }
    }
  }
  dispose() {
    this.clear();
    this.root.removeFromParent();
    this.highlight.removeFromParent();
    this.highlight.dispose();
  }
}
