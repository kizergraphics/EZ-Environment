import { withLibraryTextures } from '../generators/botany.js';
import { cleanTreeDefinition } from './tree-project.js';
import {
  emptyGarden,
  validateGarden,
  definition,
  selection,
  place,
  revise,
  scatter,
} from './placement-data.js';
import { ManualView, prepareAssets, exportManual } from './manual-assets.js';
import { createTriangleControls } from './triangle-controls.js';

export class ManualGarden {
  constructor(studio) {
    this.studio = studio;
    this.view = new ManualView(studio);
    studio.environment.manualGarden = this;
    this.state = emptyGarden();
    this.assets = [];
    this.active = new Set();
    this.kind = 'tree';
    this.radius = 6;
    this.spacing = 2.5;
    this.reset();
    this.events = new AbortController();
    for (const type of [
      'pointerdown',
      'pointermove',
      'pointerup',
      'pointercancel',
      'lostpointercapture',
    ]) {
      studio.renderer.domElement.addEventListener(
        type,
        (e) =>
          this.pointer(e).catch((error) => studio.status(error.message, true)),
        { capture: true, signal: this.events.signal },
      );
    }
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.key === 'Escape' && this.tool) this.activate(null);
      },
      { signal: this.events.signal },
    );
  }
  reset() {
    this.tool = null;
    this.stroke = null;
    this.selected = null;
    this.whole = false;
    this.forced = null;
    this.studio.renderer.domElement.classList.remove('manual-cursor');
    this.studio.brushOutline.visible = false;
    this.refresh();
  }
  refresh() {
    this.active = new Set(
      selection(this.state, this.selected, this.whole).map((p) => p.id),
    );
    this.dirty = true;
  }
  update() {
    this.view.update(this.active, this.forced, this.dirty);
    if (this.studio.mode === 'environment') this.dirty = false;
  }
  async prepare(next) {
    const { assets, cancel } = await prepareAssets(
      this.studio,
      next,
      this.assets,
    );
    return {
      cancel,
      commit: () => {
        if (this.studio._disposed) {
          cancel();
          return;
        }
        this.view.rebuild(next, assets);
        for (const old of this.assets) if (!assets.includes(old)) old.dispose();
        this.assets = assets;
        this.state = next;
        if (!next.points.some((p) => p.id === this.selected))
          this.selected = null;
        this.refresh();
      },
    };
  }
  appendExport(registry, chunks, hashData) {
    return exportManual(
      this.state,
      this.assets,
      this.studio.environment.options,
      registry,
      chunks,
      hashData,
    );
  }
  get locked() {
    const s = this.studio;
    return (
      this.busy ||
      s.historyBusy ||
      s._loadingProject ||
      s.exportController ||
      s.environment.loading
    );
  }
  async apply(next, selected = this.selected, whole = this.whole) {
    if (this.locked)
      throw new Error('Wait for the current edit or export to finish.');
    this.busy = true;
    const s = this.studio,
      before = s.snapshot('environment');
    try {
      const project = { ...s.project(), manual: next };
      if (new Blob([JSON.stringify(project)]).size > 8 * 1024 * 1024)
        throw new Error('This edit exceeds the 8 MB project limit.');
      const tx = await this.prepare(next);
      tx.commit();
      if (s._disposed) return;
      this.selected = selected;
      this.whole = whole;
      this.refresh();
      s.remember(before);
      s.renderPanel();
      s.status(
        next.points.length +
          ' manual placements · ' +
          this.active.size +
          ' selected',
      );
      s.persist();
    } finally {
      this.busy = false;
    }
  }
  source() {
    return definition(
      this.kind,
      this.kind === 'tree'
        ? cleanTreeDefinition(this.studio.tree)
        : this.studio.definitions.plant,
    );
  }
  activate(tool) {
    const s = this.studio;
    this.stroke = null;
    this.tool = tool;
    this.forced = null;
    if (tool) {
      s.lastAuthoredMode = null;
      s.brush.enabled = false;
      s.syncPreview();
    }
    if (tool !== 'select') this.selected = null;
    s.brushOutline.visible = false;
    s.renderer.domElement.classList.toggle('manual-cursor', !!tool);
    this.refresh();
    s.renderPanel();
    s.updateViewportToolbar();
    s.status(
      tool === 'scatter'
        ? 'Drag on the ground to scatter. Esc to finish.'
        : tool === 'select'
          ? 'Click a manual placement to edit.'
          : tool
            ? 'Click the ground to place. Esc to finish.'
            : 'Orbit controls restored.',
    );
  }
  async pointer(e) {
    const s = this.studio;
    if (!this.tool || s.mode !== 'environment' || s.cleanView || !e.isPrimary)
      return;
    const down = e.type === 'pointerdown';
    if (down ? e.button !== 0 : this.stroke?.id !== e.pointerId) return;
    if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
      this.stroke = null;
      return;
    }
    e.stopImmediatePropagation();
    if (this.locked) {
      this.stroke = null;
      return;
    }
    const canvas = s.renderer.domElement;
    if (e.type === 'pointerup') {
      const { points, source } = this.stroke;
      this.stroke = null;
      if (!points.length) {
        s.status(
          'No room for that stroke. Try a clear spot or smaller spacing.',
        );
        return;
      }
      const { next, selected } = place(this.state, source, points);
      return this.apply(next, selected, this.tool === 'scatter');
    }
    const box = canvas.getBoundingClientRect();
    s.pointer.set(
      ((e.clientX - box.left) / box.width) * 2 - 1,
      1 - ((e.clientY - box.top) / box.height) * 2,
    );
    s.raycaster.setFromCamera(s.pointer, s.camera);
    if (this.tool === 'select') {
      const hit = s.raycaster.intersectObject(this.view.root, true)[0];
      this.selected = hit?.object.userData.ids[hit.instanceId] ?? null;
      this.whole = false;
      this.forced = null;
      this.refresh();
      s.renderPanel();
      s.status(
        hit
          ? 'Selected placement #' + this.selected
          : 'Click a manually placed tree or plant.',
      );
      return;
    }
    if (this.tool === 'scatter') s.previewBrush(e);
    const hit = s.raycaster.intersectObject(s.environment.ground)[0];
    if (!hit) return;
    if (down) {
      this.stroke = { id: e.pointerId, points: [], source: this.source() };
      canvas.setPointerCapture(e.pointerId);
    }
    const { points, last } = this.stroke,
      { x, z } = hit.point;
    if (this.tool === 'single') {
      if (down) points.push({ x, z });
    } else if (
      !last ||
      Math.hypot(last.x - x, last.z - z) >= Math.max(0.1, this.radius * 0.35)
    ) {
      const center = { x, z };
      const fresh = scatter(
        center,
        this.radius,
        this.spacing,
        this.state.points.concat(points),
      );
      points.push(
        ...fresh.filter(
          (p) => Math.abs(p.x) <= 10000 && Math.abs(p.z) <= 10000,
        ),
      );
      this.stroke.last = center;
      s.status(
        'Scatter · ' + points.length + ' in this stroke · release to place',
      );
    }
  }
  render(body, { el, section, field, action, select }) {
    const s = this.studio,
      { points, definitions } = this.state;
    const group = section('Manual placement · ' + points.length);
    body.append(group.element);
    const panel = group.body;
    if (!this.tool && ['plant', 'tree'].includes(s.lastAuthoredMode))
      this.kind = s.lastAuthoredMode;
    const source = this.kind === 'tree' ? s.tree.options : s.definitions.plant;
    panel.append(
      select(
        'Place from',
        [
          ['tree', 'Tree editor'],
          ['plant', 'Plant Studio'],
        ],
        this.kind,
        (v) => {
          this.kind = v;
          s.lastAuthoredMode = null;
          s.syncPreview();
          s.renderPanel();
        },
      ),
      el(
        'div',
        'manual-summary',
        (source.species || source.archetype || 'Current tree') +
          ' · seed ' +
          source.seed,
      ),
    );
    const tools = el('div', 'manual-tools');
    for (const [id, label] of [
      ['single', 'Place one'],
      ['scatter', 'Scatter'],
      ['select', 'Select'],
    ]) {
      const btn = action(label, () =>
        this.activate(this.tool === id ? null : id),
      );
      btn.setAttribute('aria-pressed', String(this.tool === id));
      tools.append(btn);
    }
    panel.append(tools);
    if (this.tool === 'scatter') {
      panel.append(
        field(
          'Scatter radius · m',
          this.radius,
          0.25,
          40,
          0.25,
          (v) => (this.radius = v),
        ),
        field(
          'Spacing · m',
          this.spacing,
          0.1,
          30,
          0.1,
          (v) => (this.spacing = v),
        ),
      );
    }
    const help = {
      single: 'Click the ground to place one copy.',
      scatter: 'Drag over terrain. Each stroke forms one group.',
      select: 'Click a placed item. Select its stroke to edit the group.',
    };
    panel.append(
      el(
        'div',
        'manual-caption',
        this.tool
          ? help[this.tool] + ' Esc returns to orbit.'
          : 'Pick a preset in either editor. Placements stay fixed when the world seed changes.',
      ),
    );
    if (this.tool)
      panel.append(action('Done · orbit', () => this.activate(null)));
    const updated = definitions.map(({ kind, settings }) => ({
      kind,
      settings: withLibraryTextures(kind, settings),
    }));
    if (updated.some((d, i) => d.settings !== definitions[i].settings)) {
      const materials = section('Library textures', false);
      materials.body.append(
        el(
          'p',
          'manual-caption',
          'Replace texture choices for all matching manual placements. Geometry, triangle targets and tints stay the same. Undo restores the previous maps.',
        ),
        action('Apply to all placements', () =>
          this.apply(validateGarden({ points, definitions: updated })),
        ),
      );
      panel.append(materials.element);
    }
    const chosen = selection(this.state, this.selected, this.whole);
    if (!chosen.length) return;
    const count = selection(this.state, this.selected, true).length;
    const first = points.find((p) => p.id === this.selected),
      d = definitions[first.asset];
    panel.append(
      el(
        'div',
        'manual-summary',
        (d.settings.species || d.settings.archetype || 'Tree') +
          ' #' +
          first.id +
          ' · ' +
          chosen.length +
          ' selected',
      ),
    );
    if (count > 1)
      panel.append(
        select(
          'Edit scope',
          [
            ['one', 'This item'],
            ['group', 'Entire stroke (' + count + ')'],
          ],
          this.whole ? 'group' : 'one',
          (v) => {
            this.whole = v === 'group';
            this.refresh();
            s.renderPanel();
          },
        ),
      );
    if (d.kind === 'tree') {
      const distinct = [...new Set(chosen.map((p) => p.asset))];
      const settings = new Set(
        distinct.map((i) =>
          JSON.stringify(definitions[i].settings.triangleTargets),
        ),
      );
      if (settings.size > 1)
        panel.append(
          el(
            'div',
            'manual-caption manual-danger',
            'Mixed targets. Showing tree #' +
              first.id +
              '. Generating replaces all ' +
              chosen.length +
              ' settings.',
          ),
        );
      const area = el('div', 'manual-budgets');
      const controls = createTriangleControls(
        (targets) =>
          this.apply(revise(this.state, this.selected, this.whole, targets)),
        (level) => {
          this.forced = level;
          this.refresh();
          showCounts();
        },
        (message) => s.status(message, true),
      );
      const showCounts = () =>
        controls.showCounts(this.assets[first.asset].counts, this.forced);
      controls.setTargets(d.settings.triangleTargets);
      showCounts();
      area.append(
        controls.element,
        action('Automatic preview distance', () => {
          this.forced = null;
          this.refresh();
          showCounts();
        }),
      );
      panel.append(area);
    }
    panel.append(
      action(
        'Remove selected (' + chosen.length + ')',
        () =>
          this.apply(
            revise(this.state, this.selected, this.whole, undefined, true),
            null,
            false,
          ),
        'studio-button manual-danger',
      ),
    );
  }
  dispose() {
    this.events.abort();
    this.view.dispose();
    this.assets.forEach((a) => a.dispose());
    delete this.studio.environment.manualGarden;
  }
}
