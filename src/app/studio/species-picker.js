import { botany } from '../generators/botany.js';
import { PLANT_PRESETS } from '../generators/plants.js';
import { APP_TREE_PRESET_NAMES } from '../textures.js';
import './vegetation.css';

const normalize = (s) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[-_]/g, ' ');
const controls = new Map();
function entries(mode) {
  const tree = mode === 'tree';
  const rows = botany.filter((r) => (r.kind === 'tree') === tree);
  const legacy = tree
    ? APP_TREE_PRESET_NAMES.map((name) => ({ name, id: name }))
    : PLANT_PRESETS;
  const extras = legacy
    .filter((p) => !rows.some((r) => r.native === p.id))
    .map((p) => ({
      id: 'ez-' + p.id,
      native: p.id,
      name: p.name,
      kind: tree ? 'tree' : p.definition.archetype,
      type: 'EZ presets',
      tags: p.group || 'original',
      latin: '',
    }));
  return [...rows, ...extras]
    .map((r) => ({
      ...r,
      search: normalize(
        [
          r.name,
          r.native || '',
          r.latin,
          r.tags,
          r.type,
          r.kind,
          r.shape || '',
        ].join(' '),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'en'));
}
export function speciesPicker(mode, onChoose, current) {
  if (!controls.has(mode))
    controls.set(mode, { rows: entries(mode), term: '', group: '' });
  const state = controls.get(mode);
  const root = document.createElement('div');
  root.className = 'species-picker';
  const label = mode === 'tree' ? 'tree' : 'plant';
  const input = (tag, name) => {
    const el = document.createElement(tag);
    el.setAttribute('aria-label', name);
    root.append(el);
    return el;
  };
  const search = input('input', 'Search ' + label + ' library');
  search.type = 'search';
  search.placeholder = 'Search name, family or habitat';
  search.value = state.term;
  const filter = input('select', 'Filter ' + label + ' family');
  filter.add(new Option('All groups', ''));
  const groups = new Set(state.rows.map((r) => r.type));
  const genera = new Map();
  for (const r of state.rows)
    if (r.latin) {
      const genus = r.latin.split(' ')[0];
      genera.set(genus, (genera.get(genus) || 0) + 1);
    }
  for (const g of [...groups].sort()) filter.add(new Option(g, g));
  const og = document.createElement('optgroup');
  og.label = 'Botanical genera';
  for (const [g, n] of [...genera].sort())
    if (n > 1) og.append(new Option(g + ' · ' + n, 'genus-' + g));
  filter.append(og);
  filter.value = state.group;
  const list = input(
    'select',
    label === 'tree' ? 'Tree library' : 'Plant library',
  );
  const info = input('small', 'Species information');
  function refresh() {
    const words = normalize(search.value).trim().split(/\s+/);
    const hits = state.rows.filter(
      (r) =>
        (!filter.value ||
          r.type === filter.value ||
          'genus-' + r.latin.split(' ')[0] === filter.value) &&
        words.every((w) => r.search.includes(w)),
    );
    list.replaceChildren(
      new Option(
        hits.length
          ? 'Browse ' + hits.length + ' presets'
          : 'No matching presets',
        '',
      ),
    );
    for (const r of hits) list.add(new Option(r.name, String(r.id)));
    const active = hits.find((r) => r.name === current || r.native === current);
    if (active) list.value = String(active.id);
    info.textContent = active
      ? description(active)
      : hits.length === 1
        ? description(hits[0])
        : 'Choose a species to preview it.';
  }
  function description(r) {
    return [r.name, r.latin, r.native ? 'EZ original' : r.type]
      .filter(Boolean)
      .join(' · ');
  }
  search.oninput = () => {
    state.term = search.value;
    refresh();
  };
  filter.onchange = () => {
    state.group = filter.value;
    refresh();
  };
  async function choose() {
    const row = state.rows.find((r) => String(r.id) === list.value);
    if (!row) return;
    try {
      await onChoose(row);
      current = row.name;
      info.textContent = description(row);
    } catch (err) {
      window.__EZ_ENVIRONMENT__.studio.status(err.message, true);
    }
  }
  list.onchange = choose;
  search.onkeydown = (e) => {
    if (e.key === 'Enter' && list.options.length > 1) {
      e.preventDefault();
      list.selectedIndex = 1;
      choose();
    }
  };
  refresh();
  return {
    element: root,
    setCurrent(name) {
      if (current === name) return;
      current = name;
      refresh();
    },
  };
}
