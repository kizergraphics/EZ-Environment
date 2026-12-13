// IDs persisted in projects are independent of labels and atlas positions.
// This module is shared by the generator worker, main thread and offline baker.
export const barkSurfaces = {
  'bio-birch': 'Silver birch · paper',
  'bio-plane': 'Plane · mosaic',
  'bio-diamond': 'Ash · diamond',
  'bio-cork': 'Cork oak',
  'bio-spruce': 'Spruce · flakes',
  'bio-ironbark': 'Ironbark',
  'bio-smooth': 'Beech · smooth',
  'bio-orchard': 'Orchard · lichen',
  'bio-rainbow': 'Rainbow eucalyptus',
  'bio-mangrove': 'Mangrove · small scales',
  'bio-stone-pine': 'Stone pine · plates',
  'bio-coconut': 'Palm · ring scars',
  'bio-gum': 'Eucalyptus · peeling',
  'bio-oak': 'Oak · deep ridges',
  'bio-baobab': 'Baobab · smooth',
  'bio-cedar': 'Cedar · fibrous',
  'bio-cherry': 'Cherry · lenticels',
  'bio-bamboo': 'Bamboo · nodes',
  'bio-cactus': 'Cactus · spines',
  'bio-stalk': 'Green stem',
  'bio-moss': 'Moss carpet',
};
export const crownSurfaces = {
  'bio-willow': 'Willow spray',
  'bio-olive': 'Olive',
  'bio-palmate': 'Baobab · palmate',
  'bio-citrus': 'Citrus',
  'bio-pine-spray': 'Pine needles',
  'bio-fir': 'Fir bough',
  'bio-cypress': 'Cypress spray',
  'bio-fern': 'Tree fern',
  'bio-maple': 'Japanese maple',
  'bio-wax': 'Mangrove',
  'bio-acacia': 'Acacia',
  'bio-eucalyptus': 'Eucalyptus',
  'bio-lobed': 'English oak',
  'bio-beech': 'Beech',
  'bio-aspen': 'Aspen',
  'bio-ash': 'Ash leaflets',
  'bio-sakura': 'Cherry blossom',
  'bio-jacaranda': 'Jacaranda',
  'bio-magnolia': 'Magnolia',
  'bio-fire': 'Flowering gum',
  'bio-feather': 'Palm · feather leaflet',
  'bio-fan': 'Palm · fan segment',
  'bio-ruby': 'Maple · autumn red',
  'bio-gold': 'Larch · autumn gold',
};
export const petalSurfaces = {
  'bio-poppy': 'Poppy · crinkled',
  'bio-rose': 'Rose · satin',
  'bio-sun': 'Sunflower · fluted',
  'bio-orchid': 'Orchid · spotted',
  'bio-iris': 'Iris · veined',
};
export const pollenSurface = 'bio-pollen';
export const bladeSurfaces = {
  'bio-woodland': [
    'Woodland veins',
    ['oval', 'serrated', 'lobed', 'trifoliate'],
  ],
  'bio-leather': ['Evergreen · leathery', ['oval', 'lanceolate', 'heart']],
  'bio-soft': [
    'Fine veins',
    ['oval', 'heart', 'trifoliate', 'lanceolate', 'serrated'],
  ],
  'bio-linear': [
    'Parallel fibers',
    ['grassBlade', 'lanceolate', 'coniferNeedle', 'fernPinna'],
  ],
  'bio-jade': ['Succulent · waxy', ['succulent', 'oval', 'cushionScale']],
  'bio-nettle': [
    'Nettle · quilted',
    ['serrated', 'lobed', 'heart', 'lanceolate'],
  ],
  'bio-lily': ['Water lily · radial', ['heart', 'oval']],
  'bio-banana': ['Tropical rib', ['heart', 'lanceolate', 'oval']],
  'bio-pinna': ['Fern · chevron', ['fernPinna', 'lanceolate', 'cushionScale']],
};
export const botanicalIDs = new Set([
  ...Object.keys(barkSurfaces),
  ...Object.keys(crownSurfaces),
  ...Object.keys(petalSurfaces),
  ...Object.keys(bladeSurfaces),
  pollenSurface,
]);
export function botanicalPaths(id) {
  if (!botanicalIDs.has(id)) throw new Error('Unknown botanical surface ' + id);
  const base = '/textures/botanical/' + id;
  return [
    base + (Object.hasOwn(crownSurfaces, id) ? '.png' : '.jpg'),
    base + '-normal.png',
    base + '-roughness.jpg',
    base + '-ao.jpg',
  ];
}

export function treeSurfaces({
  name,
  latin,
  type,
  shape,
  leaf,
  barkType,
  tips,
}) {
  const genus = latin.split(' ')[0],
    needle = type === 'Conifer',
    palm = type === 'Palm',
    red =
      parseInt(leaf.slice(1, 3), 16) > parseInt(leaf.slice(3, 5), 16) * 1.22;
  function stem() {
    if (palm) return 'coconut';
    if (/Mangrove/.test(name)) return 'mangrove';
    if (/Baobab|Boab/.test(name)) return 'baobab';
    if (/Rainbow Eucalyptus/.test(name)) return 'rainbow';
    if (/Ironbark/.test(name)) return 'ironbark';
    if (
      /Stringybark|Cedar|Redwood|Cypress|Juniper/.test(name) ||
      type === 'Fern'
    )
      return 'cedar';
    if (genus === 'Betula') return 'birch';
    if (genus === 'Platanus') return 'plane';
    if (genus === 'Fraxinus') return 'diamond';
    if (genus === 'Pinus') return 'stone-pine';
    if (needle) return 'spruce';
    if (genus === 'Prunus' || /Cherry/.test(name)) return 'cherry';
    if (
      ['Pyrus', 'Malus', 'Citrus', 'Olea'].includes(genus) ||
      shape === 'apple'
    )
      return 'orchard';
    if (['Eucalyptus', 'Corymbia'].includes(genus)) return 'gum';
    if (/Cork/.test(name)) return 'cork';
    if (genus === 'Quercus') return 'oak';
    return (
      {
        fine: 'smooth',
        smooth: 'smooth',
        satin: 'smooth',
        plate: 'stone-pine',
        scaly: 'spruce',
        block: 'stone-pine',
        cork: 'cork',
        ironbark: 'ironbark',
        lenticel: 'cherry',
        scroll: 'cherry',
        reticulate: 'diamond',
        box: 'mangrove',
        diamond: 'diamond',
        ribbon: 'gum',
        scribbly: 'gum',
        lace: 'plane',
        mottled: 'plane',
        spotted: 'plane',
        paper: 'birch',
        fibrous: 'cedar',
        shaggy: 'cedar',
        stringybark: 'cedar',
        ringed: 'coconut',
      }[barkType] ?? 'oak'
    );
  }
  function crown() {
    if (genus === 'Salix') return 'willow';
    if (/Olive/.test(name) || genus === 'Olea') return 'olive';
    if (/Baobab|Boab/.test(name) || (shape === 'palmate' && !palm))
      return 'palmate';
    if (['citrus', 'apple'].includes(shape) || genus === 'Citrus')
      return 'citrus';
    if (palm)
      return ['fan', 'pleated', 'palmate'].includes(shape) ? 'fan' : 'feather';
    if (type === 'Fern') return 'fern';
    if (type === 'Flowering') {
      if (/Jacaranda|Empress|Orchid Tree/.test(name)) return 'jacaranda';
      if (/Magnolia|Dove Tree|Stewartia/.test(name)) return 'magnolia';
      if (
        /Firebush|Poinciana|Pōhutukawa|Flame|Flowering Gum|Coral Gum|Banksia|Tulip Tree|Weeping Boer/.test(
          name,
        )
      )
        return 'fire';
      return 'sakura';
    }
    if (needle) {
      if (red) return 'gold';
      if (shape === 'scale' || /Thuja|Juniper|Cypress|Arborvitae/.test(name))
        return 'cypress';
      return genus === 'Pinus' || shape === 'pine' ? 'pine-spray' : 'fir';
    }
    if (shape === 'maple' || genus === 'Acer') return red ? 'ruby' : 'maple';
    if (
      /Acacia|Mimosa|Mesquite|Albizia|Tamarind|Flamboyant/.test(name) ||
      ['Vachellia', 'Senegalia', 'Acacia'].includes(genus)
    )
      return 'acacia';
    if (shape === 'lance' || genus === 'Eucalyptus' || shape === 'sword')
      return 'eucalyptus';
    if (shape === 'oak' || genus === 'Quercus') return 'lobed';
    if (shape === 'compound' || shape === 'palmate') return 'ash';
    if (shape === 'round' || ['Populus', 'Betula'].includes(genus))
      return 'aspen';
    if (
      /Mangrove|Rubber|Banyan|Ficus|Laurel|Avocado|Holly/.test(name) ||
      ['citrus', 'paddle', 'succulent', 'seagrape'].includes(shape)
    )
      return 'wax';
    return 'beech';
  }
  const card = crown();
  const bark = stem();
  const tint =
    type === 'Flowering'
      ? card === 'sakura' && !['#bfd765', '#9eb85e', '#c3d4ba'].includes(tips)
        ? tips
        : '#ffffff'
      : leaf;
  return { bark: 'bio-' + bark, leaf: 'bio-' + card, tint };
}

export function plantSurfaces({ kind, name, form, tips }, design) {
  const shrub = ['shrub', 'scrub', 'berry', 'plantation'].includes(kind);
  const bark =
    kind === 'bamboo'
      ? 'bamboo'
      : kind === 'cactus'
        ? 'cactus'
        : ['moss', 'liverwort'].includes(kind)
          ? 'moss'
          : shrub
            ? /Lilac|Rose|Cherry|Berry/i.test(name)
              ? 'cherry'
              : /Juniper|Heather/.test(name)
                ? 'cedar'
                : kind === 'berry' || kind === 'plantation'
                  ? 'orchard'
                  : 'smooth'
            : 'stalk';
  const leaf = {
    grassBlade: 'linear',
    coniferNeedle: 'linear',
    fernPinna: 'pinna',
    succulent: 'jade',
    cushionScale: 'pinna',
    lobed: 'nettle',
    oval: /Laurel|Holly|Coffee|Tea |Box|Camellia|Rhododendron|Magnolia/.test(
      name,
    )
      ? 'leather'
      : kind === 'berry'
        ? 'soft'
        : 'woodland',
    heart:
      kind === 'aquatic'
        ? 'lily'
        : kind === 'carnivorous'
          ? 'nettle'
          : 'banana',
    lanceolate: ['bamboo', 'marsh', 'marine'].includes(kind)
      ? 'linear'
      : kind === 'herb'
        ? 'nettle'
        : kind === 'shrub'
          ? 'leather'
          : kind === 'epiphyte'
            ? 'banana'
            : 'soft',
  }[design];
  const rgb = parseInt(tips.slice(1), 16);
  const petal = /Orchid/.test(name)
    ? 'orchid'
    : /Iris|Violet|Lavender|Lupine|Wisteria/.test(name)
      ? 'iris'
      : /Poppy|Tulip/.test(name)
        ? 'poppy'
        : /Sunflower|Dandelion|Marigold/.test(name) ||
            (rgb >> 16 > 200 && ((rgb >> 8) & 255) > 145 && (rgb & 255) < 90)
          ? 'sun'
          : /Rose|Lotus|Lily|Peony/.test(name) || form === 'cup'
            ? 'rose'
            : 'poppy';
  return {
    barkType: 'bio-' + bark,
    leafTexture: 'bio-' + leaf,
    petalTexture: 'bio-' + petal,
  };
}
