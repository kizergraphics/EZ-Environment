import assert from 'node:assert/strict';

// The Red Mangrove and Common Poppy pilots both use bundled botanical maps.
export function assertBotanicalGLB(bytes) {
  const glb = Buffer.from(bytes);
  const doc = JSON.parse(glb.toString('utf8', 20, 20 + glb.readUInt32LE(12)));
  assert.ok(doc.materials.length);
  for (const material of doc.materials) {
    const pbr = material.pbrMetallicRoughness;
    for (const slot of [
      pbr.baseColorTexture,
      pbr.metallicRoughnessTexture,
      material.normalTexture,
      material.occlusionTexture,
    ]) {
      assert.ok(slot, 'Missing botanical map in ' + material.name);
      const image = doc.images[doc.textures[slot.index].source];
      assert.ok(doc.bufferViews[image.bufferView]?.byteLength > 100);
      if (material.alphaMode === 'MASK' && slot === pbr.baseColorTexture)
        assert.equal(image.mimeType, 'image/png');
    }
  }
  return doc;
}
