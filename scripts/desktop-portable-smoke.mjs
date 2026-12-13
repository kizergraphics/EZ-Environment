import {botany,treeRecipe,plantRecipe} from '../src/app/generators/botany.js';
import { chromium } from '@playwright/test';
import { spawn } from 'node:child_process';
import { createReadStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { createServer } from 'node:net';
import { copyFile, mkdir, mkdtemp, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { unzipSync } from 'three/addons/libs/fflate.module.js';
import { validateMaterialCatalog } from '../src/app/export/material-catalog.js';
import { checkGrassEditor, checkGrassEditorRestart } from './grass-editor-checks.mjs';
import { PLANT_PRESETS } from '../src/app/generators/plants.js';
import { ROCK_PRESETS } from '../src/app/generators/rocks.js';

const source = path.resolve(process.argv[2] || 'release/EZ-Environment-1.1.0-Portable.exe');
const digest = createHash('sha256');
for await (const chunk of createReadStream(source)) digest.update(chunk);
const executableSha256 = digest.digest('hex');
const sandbox = await mkdtemp(path.join(tmpdir(), 'ez-portable-test-'));
const movedDirectory = path.join(sandbox, 'Moved App');
await mkdir(movedDirectory);
const executable = path.join(movedDirectory, 'EZ Environment.exe');
await copyFile(source, executable);
const output = path.resolve('artifacts/desktop');
await mkdir(output, { recursive: true });
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
let child;
let browser;
const nativeExitCodes = [];

async function launch() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  const env = { ...process.env };
  for (const name of ['ELECTRON_RUN_AS_NODE', 'EZ_ENVIRONMENT_DEV_URL', 'EZ_ENVIRONMENT_DATA_DIR']) delete env[name];
  child = spawn(executable, [`--remote-debugging-port=${port}`, '--remote-debugging-address=127.0.0.1', '--force-device-scale-factor=1'], { env, windowsHide: true, stdio: 'ignore' });
  let spawnError;
  child.once('error', error => { spawnError = error; });
  const endpoint = `http://127.0.0.1:${port}`;
  const deadline = Date.now() + 120000;
  while (Date.now() < deadline) {
    if (spawnError) throw spawnError;
    if (child.exitCode !== null) throw new Error(`Portable launcher exited early: ${child.exitCode}`);
    const reachable = await fetch(endpoint + '/json/version').then(r => r.ok).catch(() => false);
    if (reachable) {
      browser = await chromium.connectOverCDP(endpoint);
      const page = browser.contexts()[0].pages()[0] || await browser.contexts()[0].waitForEvent('page');
      await page.waitForURL('ez-environment://app/**');
      return page;
    }
    await delay(200);
  }
  throw new Error('Portable app did not expose its local test endpoint within 120 seconds.');
}

async function close() {
  if (!child || child.exitCode !== null) return;
  if (browser) {
    const session = await browser.newBrowserCDPSession();
    // Electron may close its debugger transport before acknowledging Browser.close.
    // Bound protocol cleanup; process exit below is the authoritative close check.
    await Promise.race([session.send('Browser.close').catch(() => {}), delay(1000)]);
    await Promise.race([browser.close().catch(() => {}), delay(1000)]);
    browser = null;
  }
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline && child.exitCode === null) await delay(100);
  if (child.exitCode === null) {
    const pid = child.pid;
    // Limit forced cleanup to the process handle created by this test.
    await new Promise(resolve => {
      const cleanup = spawn('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
      cleanup.once('exit', resolve); cleanup.once('error', resolve);
    });
    throw new Error(`Portable launcher PID ${pid} did not exit after its window closed; the test process tree was cleaned up.`);
  }
  nativeExitCodes.push(child.exitCode);
}

try {
  let page = await launch();
  const errors = [];
  page.on('pageerror', error => errors.push(String(error)));
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__ && document.querySelector('canvas'), null, { timeout: 180000 });
  await page.setViewportSize({ width: 1920, height: 1080 });
  const viewportDifference = await page.evaluate(() => ({ width: innerWidth - document.querySelector('canvas').clientWidth, height: innerHeight - document.querySelector('canvas').clientHeight }));
  await page.setViewportSize({ width: 1920 + viewportDifference.width, height: 1080 + viewportDifference.height });
  const checks = await page.evaluate(async () => {
    localStorage.setItem('portable-smoke-persistence', 'moved-exe');
    const gl = window.__EZ_ENVIRONMENT__.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      origin: location.href, requireType: typeof window.require, processType: typeof window.process,
      bundledModules: [...document.querySelectorAll('script[src]')].map(script => script.src),
      remoteBlocked: await fetch('https://example.com/').then(() => false).catch(() => true),
      localDecoderStatus: await fetch('/draco/draco_decoder.wasm').then(r => r.status),
      localLeafSurfaceStatus: await fetch('/textures/plants/leaf-surface-v1.png').then(r => r.status),
      localWoodSurfaceStatus: await fetch('/textures/wood/weathered-grain-v1.png').then(r => r.status),
      localGrassSurfaceStatus: await fetch('/textures/grass/grass-clumps-v2.png').then(r => r.status),
      renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      dpr: devicePixelRatio,
      resolution: [window.__EZ_ENVIRONMENT__.renderer.domElement.width, window.__EZ_ENVIRONMENT__.renderer.domElement.height],
    };
  });
  assert.equal(checks.requireType, 'undefined');
  assert.equal(checks.processType, 'undefined');
  assert.equal(checks.remoteBlocked, true);
  assert.equal(checks.localDecoderStatus, 200);
  assert.equal(checks.localLeafSurfaceStatus, 200);
  assert.equal(checks.localWoodSurfaceStatus, 200);
  assert.equal(checks.localGrassSurfaceStatus, 200);
  assert.equal(checks.dpr, 1); assert.deepEqual(checks.resolution, [1920, 1080]);
  const modes = [];
  for (const mode of ['plant', 'rock', 'environment', 'tree']) {
    const result = await page.evaluate(async ({mode,benchmark}) => {
      const a = window.__EZ_ENVIRONMENT__;
      await a.studio.setMode(mode);
      if (mode === 'environment') { await a.environment.setOptions({ quality: 'medium', appearance: 'naturalistic' }); a.studio.renderPanel(); }
      a.render();
      let pbrMaterials = 0, pbrReady = true;
      const barkSurfaces = [];
      if (['plant','rock'].includes(mode)) for (const lod of a.studio.asset.lods) lod.traverse(mesh => {
        if (mesh.material?.userData.pbrFamily) { pbrMaterials++; pbrReady &&= ['map','normalMap','roughnessMap'].every(key => mesh.material[key]?.image?.width > 0); }
        if (mesh.material?.userData.pbrFamily === 'bark') {
          let maxV = 0;
          const uv = mesh.geometry.attributes.uv;
          for (let i = 0; i < uv.count; i++) maxV = Math.max(maxV, uv.getY(i));
          barkSurfaces.push({ tint: mesh.material.color.getHexString(), design: mesh.material.userData.pbrVariant, maxV });
        }
      });
      const replay = mode === 'environment' && benchmark ? await a.runBenchmark({ duration: 30000, warmup: 10000, replay: true }) : null;
      return { mode: a.mode, generated: ['plant', 'rock'].includes(mode) ? Boolean(a.studio.asset?.definitionHash) : a.environment.ready, environmentVisible:a.environment.visible, latest:a.studio.lastAuthoredMode, previewVisible:a.studio.viewportGroup.visible, assetMode:a.studio.assetMode, drawCalls: a.renderer.info.render.calls, pbrMaterials, pbrReady, barkSurfaces, replay };
    }, {mode,benchmark:process.env.EZ_PORTABLE_BENCH!=='0'});
    assert.equal(result.mode, mode);
    assert.equal(result.generated, true);
    if (['plant','rock'].includes(mode)) assert.ok(result.pbrMaterials >= 3 && result.pbrReady, 'Every packaged asset LOD must have ready PBR textures.');
    if (mode === 'plant') {
      assert.equal(result.barkSurfaces.length, 3);
      for (const bark of result.barkSurfaces) {
        assert.equal(bark.tint, 'ffffff', 'Packaged shrubs must use natural bark color.');
        assert.equal(bark.design, 'Bark006');
        assert.ok(bark.maxV > 3, 'Packaged branches must tile their bark surface.');
      }
    }
    assert.equal(result.environmentVisible,true);
    if(mode==='environment'){assert.equal(result.latest,'rock');assert.equal(result.assetMode,'rock');assert.equal(result.previewVisible,true);}
    assert.ok(result.drawCalls > 0);
    if (result.replay) {
      console.log(`BENCH portable Naturalistic Medium ${JSON.stringify(result.replay)}`);
      assert.ok(result.replay.frameMs.average <= 1000 / 59.5 && result.replay.frameMs.p95 <= 20,
        `Portable Naturalistic Medium replay missed its 60 FPS gate: average ${result.replay.frameMs.average} ms, p95 ${result.replay.frameMs.p95} ms.`);
    }
    modes.push(result);
    await page.screenshot({ path: path.join(output, `portable-${mode}.png`) });
  }
  assert.deepEqual(errors, []);
  // Exercise the packaged export button with all resource requests restricted to
  // the app's offline origin. Direct downloads avoid an interactive save dialog.
  await page.evaluate(async () => { const studio=window.__EZ_ENVIRONMENT__.studio; await studio.setMode('plant'); studio.renderPanel(); });
  if(process.env.EZ_PORTABLE_GRASS_ONLY==='1'){
    await page.locator('#studio-panel select[aria-label="Preset"]').selectOption('short-meadow-grass');
    await page.waitForFunction(()=>!window.__EZ_ENVIRONMENT__.studio.pending&&window.__EZ_ENVIRONMENT__.studio.asset.definition.archetype==='grass');
    assert.equal(await page.locator('#studio-panel select[aria-label="Representation"]').inputValue(),'cards');
    checks.grassLayouts=[];
    for(const layout of ['sparseCross','staggeredStar','naturalOffset','denseTuft']){
      await page.locator('#studio-panel select[aria-label="Clump layout"]').selectOption(layout);
      await page.waitForFunction(layout=>!window.__EZ_ENVIRONMENT__.studio.pending&&window.__EZ_ENVIRONMENT__.studio.asset.definition.cardLayout===layout,layout);
      const grass=await page.evaluate(()=>{
        const a=window.__EZ_ENVIRONMENT__,asset=a.studio.asset,lods=[];
        for(const lod of asset.lods)lod.traverse(mesh=>{
          if(!mesh.isMesh)return;
          const material=mesh.material,image=material.map.image,canvas=document.createElement('canvas');
          canvas.width=image.width;canvas.height=image.height;
          const context=canvas.getContext('2d');context.drawImage(image,0,0);
          const rgba=context.getImageData(0,0,canvas.width,canvas.height).data;
          let opaque=0;for(let i=3;i<rgba.length;i+=4)if(rgba[i]>=115)opaque++;
          lods.push({triangles:mesh.geometry.index.count/3,revision:material.userData.grassAtlasRevision,alphaTest:material.alphaTest,side:material.side,mapSize:[image.width,image.height],alphaCoverage:opaque/(image.width*image.height),pbrReady:['map','normalMap','roughnessMap'].every(key=>material[key]?.image?.width>0)});
        });
        a.render();return{layout:asset.definition.cardLayout,lods};
      });
      assert.equal(grass.layout,layout);assert.equal(grass.lods.length,3);
      for(const lod of grass.lods){
        assert.equal(lod.revision,2);assert.equal(lod.alphaTest,.45);assert.equal(lod.side,2);
        assert.deepEqual(lod.mapSize,[2048,1024]);assert.ok(lod.pbrReady);
        assert.ok(lod.alphaCoverage>.03&&lod.alphaCoverage<.2,'Packaged grass must preserve the open alpha mask.');
        assert.ok(lod.triangles>0&&lod.triangles<=12);
      }
      checks.grassLayouts.push(grass);
      await page.screenshot({path:path.join(output,`portable-grass-${layout}.png`)});
    }
    console.log('PASS portable grass revision 2: all four layouts and three LODs');
  }
  if(process.env.EZ_PORTABLE_WOOD_ONLY==='1'){
    await page.locator('#studio-panel select[aria-label="Form"]').selectOption('deadwood');
    await page.waitForFunction(()=>!window.__EZ_ENVIRONMENT__.studio.pending&&window.__EZ_ENVIRONMENT__.studio.asset.definition.archetype==='deadwood');
    await page.screenshot({path:path.join(output,'portable-wood.png')});
  }
  if(process.env.EZ_PORTABLE_GRASS_EDITOR==='1')checks.savedGrassLayouts=await checkGrassEditor(page,output);
  assert.equal(await page.locator('#studio-panel select[aria-label="Texture resolution"]').inputValue(), '2048');
  await page.locator('#studio-panel select[aria-label="Texture resolution"]').selectOption('512');
  const expectedGrassExport=checks.savedGrassLayouts?await page.evaluate(()=>{
    const asset=window.__EZ_ENVIRONMENT__.studio.asset;
    return{definition:asset.definition,positions:asset.lods.map(lod=>Array.from(lod.children[0].geometry.attributes.position.array))};
  }):null;
  const downloads = await browser.newBrowserCDPSession();
  await downloads.send('Browser.setDownloadBehavior', { behavior: 'allowAndName', downloadPath: output, eventsEnabled: true });
  let downloadTimer;
  const completedDownload = new Promise((resolve,reject) => {
    downloadTimer=setTimeout(()=>reject(new Error('Packaged texture download did not complete.')),120000);
    downloads.on('Browser.downloadProgress', event => {
      if(event.state==='completed'){clearTimeout(downloadTimer);resolve(path.join(output,event.guid));}
      if(event.state==='canceled'){clearTimeout(downloadTimer);reject(new Error('Packaged texture download canceled.'));}
    });
  });
  completedDownload.catch(()=>{});
  const pendingDownload = page.waitForEvent('download', { timeout: 120000 });
  await page.getByRole('button', { name: 'Export asset + LOD pack', exact: true }).click();
  await pendingDownload;
  const exportedPath = path.join(output, 'portable-textured-pack.zip');
  try { await copyFile(await completedDownload, exportedPath); }
  finally { clearTimeout(downloadTimer); }
  const packFiles = unzipSync(new Uint8Array(await readFile(exportedPath)));
  const materialCatalog = JSON.parse(new TextDecoder().decode(packFiles['materials.json']));
  assert.ok(validateMaterialCatalog(materialCatalog, new Map(Object.entries(packFiles))));
  assert.ok(materialCatalog.textures.length > 0 && packFiles['textures/LICENSE.txt'] && packFiles['textures/plant-provenance.json']);
  if(expectedGrassExport){
    assert.deepEqual(JSON.parse(new TextDecoder().decode(packFiles['preset.json'])),expectedGrassExport.definition);
    for(let level=0;level<3;level++){
      const bytes=packFiles[`lod${level}.glb`],view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),jsonSize=view.getUint32(12,true);
      const gltf=JSON.parse(new TextDecoder().decode(bytes.slice(20,20+jsonSize)));
      assert.equal(gltf.meshes.length,1,'Editor gizmos must not enter the exported GLB.');
      const accessor=gltf.accessors[gltf.meshes[0].primitives[0].attributes.POSITION],buffer=gltf.bufferViews[accessor.bufferView];
      assert.equal(accessor.componentType,5126);assert.equal(accessor.type,'VEC3');
      const offset=28+jsonSize+(buffer.byteOffset||0)+(accessor.byteOffset||0),stride=buffer.byteStride||12,positions=[];
      for(let index=0;index<accessor.count;index++)for(let axis=0;axis<3;axis++)positions.push(view.getFloat32(offset+index*stride+axis*4,true));
      assert.deepEqual(positions,expectedGrassExport.positions[level],`Edited grass vertices must survive LOD ${level} GLB export.`);
    }
    checks.editedGrassExport='Preset data and all three GLB vertex buffers match the authored layout; no editor helpers exported.';
    console.log('PASS portable edited grass export: preset and all three GLB vertex buffers');
  }
  if(process.env.EZ_PORTABLE_WOOD_ONLY==='1'){
    assert.ok(packFiles['textures/wood-provenance.json']);
    assert.ok(materialCatalog.materials.some(material=>/cut ends/i.test(material.name)));
    assert.equal(materialCatalog.bindings.length,3);
  }
  checks.texturedExport = { materials: materialCatalog.materials.length, textures: materialCatalog.textures.length, file: exportedPath, defaultTextureCap: 2048 };
  await downloads.detach();
  const biomes=[];
  const catalog=[];
  for(const [mode,expected,ids]of [['plant',10,['meadow-bush','short-meadow-grass','tall-seed-grass','clover-groundcover']],['rock',12,['low-fieldstone','glacial-erratic','river-stone-bed']]]){
    if(process.env.EZ_PORTABLE_SURFACE_ONLY==='1')break;
    await page.evaluate(mode=>window.__EZ_ENVIRONMENT__.studio.setMode(mode),mode);
    if(mode==='plant'){
      const options=await page.locator('select[aria-label="Plant library"] option').allTextContents();
      assert.ok(options.length>396&&options.includes('Common Poppy'));
      checks.plantLibrary=options.length-1;
    }
    const selector=page.locator('#studio-panel select[aria-label="Preset"]');assert.equal(await selector.locator('option').count(),expected+1);
    assert.deepEqual(await selector.locator('optgroup').evaluateAll(groups => groups.map(group => group.label)), ['Meadow']);
    for(const id of ids){
      const preset=(mode==='plant'?PLANT_PRESETS:ROCK_PRESETS).find(preset=>preset.id===id);
      const definition=structuredClone(preset.definition);
      // Saved grass arrangements intentionally turn a selected preset into Custom.
      if(definition.archetype==='grass'&&checks.savedGrassLayouts)definition.grassCardEdits={...checks.savedGrassLayouts,...definition.grassCardEdits};
      await selector.selectOption(id);
      await page.waitForFunction(definition=>{const studio=window.__EZ_ENVIRONMENT__.studio;return !studio.pending&&JSON.stringify(studio.asset.definition)===JSON.stringify(definition);},definition);
      const expectedSelection=JSON.stringify(definition)===JSON.stringify(preset.definition)?id:'';
      assert.equal(await selector.inputValue(),expectedSelection);
      catalog.push({mode,id,hash:await page.evaluate(()=>window.__EZ_ENVIRONMENT__.studio.asset.definitionHash)});
    }
    console.log(`PASS portable ${mode} catalog (${expected} presets)`);
  }
  await page.evaluate(()=>window.__EZ_ENVIRONMENT__.studio.setMode('tree'));
  await page.locator('#ui-container [data-tab="parameters"]').click();
  await page.evaluate(() => { window.portableTreeSkeleton = window.__EZ_ENVIRONMENT__.tree.skeleton; });
  const heightInput = page.getByRole('spinbutton', { name: 'Tree height in meters' });
  await heightInput.fill('24.5');
  await heightInput.press('Tab');
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__.tree.targetHeight === 24.5);
  const resizedTree = await page.evaluate(() => {
    const tree = window.__EZ_ENVIRONMENT__.tree;
    const height = Math.max(0, ...[tree.branchesMesh, tree.leavesMesh].map(mesh => {
      mesh.geometry.computeBoundingBox();
      return mesh.geometry.boundingBox.max.y;
    }));
    return { height, regenerated: tree.skeleton !== window.portableTreeSkeleton };
  });
  assert.ok(resizedTree.regenerated && Math.abs(resizedTree.height - 24.5) < .001);
  checks.treeHeight = resizedTree;
  await page.getByRole('button', { name: 'Reset height', exact: true }).click();
  await page.waitForFunction(() => window.__EZ_ENVIRONMENT__.tree.targetHeight === undefined);
  console.log('PASS portable tree height regrowth');
  await page.evaluate(()=>window.__EZ_ENVIRONMENT__.studio.setMode('environment'));
  assert.equal(await page.locator('.biome-card').count(), 0);
  assert.equal(await page.getByLabel('Landform', { exact: true }).count(), 0);
  assert.equal(await page.locator('select[aria-label="Species"] option[value="desert_pebble"]').count(), 0);
  assert.equal(await page.locator('#studio-panel').getByText('Meadow', { exact: true }).count(), 1);
  assert.equal(await page.getByRole('button', { name: 'Reset preset', exact: true }).count(), 1);
  const biome = 'meadow';
  for(const appearance of process.env.EZ_PORTABLE_SURFACE_ONLY==='1'?[]:['naturalistic','photorealistic']){
    await page.evaluate(async appearance => {
      const { studio } = window.__EZ_ENVIRONMENT__;
      await studio.resetMeadowPreset();
      await studio.envChange({ appearance }, { modified: false });
      studio.cameraPreset('ground');
    }, appearance);
    // Resetting tree height also schedules a debounced environment rebuild.
    const frame = await page.waitForFunction(() => {
      const { environment, render, renderPipeline } = window.__EZ_ENVIRONMENT__;
      if (environment.error) throw environment.error;
      if (!environment.ready || environment.loading) return false;
      render();
      return {
        biome: environment.options.biome,
        appearance: environment.options.appearance,
        hash: environment.placement.hash,
        ready: true,
        draws: renderPipeline.lastDraw.calls,
      };
    });
    const result = await frame.jsonValue();
    assert.equal(result.biome, biome);
    assert.equal(result.appearance, appearance);
    assert.ok(result.draws > 0);
    if(appearance==='photorealistic')assert.equal(result.hash,biomes.at(-1).hash);
    biomes.push(result);console.log(`PASS portable ${biome} ${appearance}`);
  }
  assert.deepEqual(errors, []);
  await page.screenshot({ path: path.join(output, 'portable.png') });
  const trees=await page.locator('select[aria-label="Tree library"] option').allTextContents();
  assert.ok(trees.length>500&&trees.includes('Italian Stone Pine'));
  checks.treeLibrary=trees.length-1;
  const mangrove=treeRecipe(botany.find(r=>r.name==='Red Mangrove'));
  const poppy=plantRecipe(botany.find(r=>r.name==='Common Poppy'));
  checks.pilot=await page.evaluate(async({mangrove,poppy})=>{
    const s=window.__EZ_ENVIRONMENT__.studio,data=s.project();
    data.manual={definitions:[
      {kind:'tree',settings:{...mangrove,triangleTargets:[12000,4000,800]}},
      {kind:'tree',settings:{...mangrove,triangleTargets:[4000,1200,300]}},
      {kind:'plant',settings:poppy}
    ],points:Array.from({length:21},(_,i)=>({id:i+1,group:i<10?1:i<20?11:21,asset:i===0?0:i<20?1:2,x:i*4-36,z:12,scale:1,yaw:i*.1}))};
    await s.loadProject(data);
    return {counts:s.garden.assets.map(a=>a.counts),points:s.garden.state.points};
  },{mangrove,poppy});
  await writeFile(path.join(output, 'portable-progress.json'), JSON.stringify({ date: new Date().toISOString(), source, executable, executableSha256, checks, modes, errors, phase: 'first-launch-passed' }, null, 2));
  await close();
  const profile = path.join(movedDirectory, 'EZ Environment Data');
  assert.equal((await stat(profile)).isDirectory(), true, 'Profile should travel beside the moved portable executable.');
  page = await launch();
  await page.waitForLoadState('domcontentloaded');
  assert.equal(await page.evaluate(() => localStorage.getItem('portable-smoke-persistence')), 'moved-exe');
  await page.waitForFunction(()=>window.__EZ_ENVIRONMENT__?.ready,null,{timeout:180000});
  await page.getByRole('button',{name:'Restore last workspace',exact:true}).click();
  await page.waitForFunction(()=>document.getElementById('studio-status').textContent==='Workspace restored.');
  const restored=await page.evaluate(()=>{const s=window.__EZ_ENVIRONMENT__.studio;return{mode:s.mode,latest:s.lastAuthoredMode,tree:window.__EZ_ENVIRONMENT__.tree.visible};});
  assert.deepEqual(restored,{mode:'environment',latest:'tree',tree:true});
  assert.deepEqual(await page.evaluate(()=>{const g=window.__EZ_ENVIRONMENT__.studio.garden;
    return {counts:g.assets.map(a=>a.counts),points:g.state.points};
  }),checks.pilot);
  // Exercise the restored vegetation through the offline scene exporter.
  const pilotDownloads=await browser.newBrowserCDPSession();
  await pilotDownloads.send('Browser.setDownloadBehavior',{behavior:'allowAndName',downloadPath:output,eventsEnabled:true});
  const pilotDownload=new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>reject(new Error('Vegetation pack download timed out.')),180000);
    pilotDownloads.on('Browser.downloadProgress',event=>{
      if(event.state==='completed'){clearTimeout(timer);resolve(path.join(output,event.guid));}
      if(event.state==='canceled'){clearTimeout(timer);reject(new Error('Vegetation pack cancelled.'));}
    });
  });
  await page.locator('#studio-panel summary').filter({hasText:/^Output$/}).click();
  await page.locator('#studio-panel select[aria-label="Texture resolution"]').selectOption('512');
  await page.getByRole('button',{name:'Export environment pack',exact:true}).click();
  const pilotPack=unzipSync(new Uint8Array(await readFile(await pilotDownload)));
  await pilotDownloads.detach();
  const unpack=name=>JSON.parse(new TextDecoder().decode(pilotPack[name]));
  const manifest=unpack('manifest.json');
  const byID=new Map(manifest.assets.map(a=>[a.id,a]));
  const manual=manifest.chunks.flatMap(c=>unpack(c.file).layers.flatMap(l=>l.instances)).filter(p=>p.asset.startsWith('manual-'));
  assert.equal(manual.length,checks.pilot.points.length);
  for(const p of checks.pilot.points){
    const found=manual.find(m=>m.placementId===p.id);
    assert.equal(found.strokeId,p.group);
    assert.deepEqual(byID.get(found.asset).lods.map(l=>l.triangles),checks.pilot.counts[p.asset]);
  }
  const { assertBotanicalGLB } = await import('./assert-botanical-glb.mjs');
  checks.botanicalLODs=0;
  for (const id of new Set(manual.map(p=>p.asset))) {
    for (const lod of byID.get(id).lods) {
      assertBotanicalGLB(pilotPack[lod.file]);
      checks.botanicalLODs++;
    }
  }
  checks.restoredExport=manual.length;
  console.log('PASS portable restored scene export',manual.length);
  if(checks.savedGrassLayouts)await checkGrassEditorRestart(page,checks.savedGrassLayouts);
  await close();
  const report = { date: new Date().toISOString(), source, copiedExecutable: executable, executableSha256, profile, checks, modes, catalog, biomes, errors, nativeExitCodes, persistence: 'Verified across restart from a moved EXE in a path containing spaces.' };
  await writeFile(path.join(output, 'portable-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally { await close(); }
// A CDP Browser.close can leave Playwright's local dispatcher transport alive
// after Electron has already exited. All writes and native exit checks above
// have completed, so explicitly release only this test runner process.
process.exit(0);
