// Original palette-indexed pixel art, drawn in code (design decision 9). Each sprite is { w, h, palette, rows, res? }:
// rows are strings of w characters, '.' is transparent and '0'-'9', 'a'-'f' index the palette (16 colours at most).
// `res` (default 1) is how many art pixels make one scene unit. They face right; the feature orb and crossed-bones reel
// symbols occupy 16×16 scene units, the platform 32×8. The soldiers, monsters, Armored Giants, chests and the three soldier reel
// symbols are the owner's pictures (art/manifest.json, below).
// Which sprite plays which game role is decided in assets.js only.

import MANIFEST from './art/manifest.json';

export const SPRITES = {
  // Coffin: a closed dark-wood coffin with a bone cross on the lid. The scene opens it by sliding coffinLid off.
  coffin: {
    w: 16, h: 24,
    palette: ['#120a06', '#4a2e1c', '#6e4628', '#2e1a10', '#d8d0b8', '#8a8a96'],
    rows: [
      '.....000000.....',
      '....01111110....',
      '...0111111110...',
      '...0112222110...',
      '..011522225110..',
      '..011221122110..',
      '.01122211122110.',
      '.01122144122110.',
      '0113221441123110',
      '0113244444423110',
      '0113244444423110',
      '.01321144112310.',
      '.01321144112310.',
      '.01321144112310.',
      '.01322111112310.',
      '.01322111122310.',
      '..032211112230..',
      '..032211112230..',
      '..031211112130..',
      '..031222222130..',
      '..031522225130..',
      '..031111111130..',
      '...0111111110...',
      '....00000000....',
    ],
  },
  // Coffin lid: the lid of the coffin on its own, the same 16×24 size and position, for the scene to slide off.
  coffinLid: {
    w: 16, h: 24,
    palette: ['#120a06', '#4a2e1c', '#6e4628', '#2e1a10', '#d8d0b8', '#8a8a96'],
    rows: [
      '.....000000.....',
      '....02222220....',
      '...0222222220...',
      '...0252222520...',
      '..022221122220..',
      '..022211112220..',
      '.02222111112220.',
      '.02221144112220.',
      '0222111441112220',
      '0222144444412220',
      '0222144444412220',
      '.02211144111220.',
      '.02211144111220.',
      '.02211144111220.',
      '.02221111111220.',
      '.02221111112220.',
      '..022111111220..',
      '..022111111220..',
      '..022111111220..',
      '..022111111220..',
      '..022222222220..',
      '...0252222520...',
      '...0222222220...',
      '....00000000....',
    ],
  },
  // Feature Spin orb with a ribbon of light inside violet glass.
  symCrystal: {
    w: 32, h: 32, res: 2,
    palette: ['#190e29','#54202b','#803122','#b55717','#f79719','#ffd347','#fff599','#ffffff',
      '#311064','#551ab7','#8428ec','#b752ff','#ed91ff','#b2a2ff','#80ffff','#ffffff'],
    rows: [
      '................................',
      '............00000000............',
      '.........00000000000000.........',
      '........000dddddddddd000........',
      '......000dddaaaaaaa9ddd000......',
      '.....000ddaaaaaaaaaa99dd000.....',
      '....000dafffbbbbaaaa9999d000....',
      '....00dafffffbbbbaaaa9999800....',
      '...00daffffffbbbbbaaa99999800...',
      '..00ddaffffffbbbbbaaaa99998800..',
      '..00daabfffffbbbbbaaaa99998800..',
      '..0ddaabffffbbbbbbaaaa9999a880..',
      '.00daaeebbbbbbbbbeaaaa999aaa800.',
      '.00daeeebbbbbbbbbeeaaacc99aa800.',
      '.00daaeebbbbbbbbefeeceeeecca800.',
      '.00daaaabbbbbbbefffeeeeeeeec800.',
      '.00d9aaaaabbbbeeffffec999cce800.',
      '.00d99aaaaaaaaaefffe999998ac800.',
      '.00d999aaaaaaaceeffe999988aa800.',
      '.00dc999aaaaceecaee999998aaa800.',
      '..0ddeccccceeec99e9999988aa880..',
      '..00deeeeeeecc9999999988aaa800..',
      '..00ddcccccc999999999888aa8800..',
      '...00d99999999999998888aaa800...',
      '....00d89999999998888aaaa800....',
      '....00088888a888888aaaaa8000....',
      '.....000888aaaaaaaaaaa88000.....',
      '......000888aaaaaaaa888000......',
      '........0008888888888000........',
      '.........00000000000000.........',
      '............00000000............',
      '................................',
    ],
  },
  // Crossed bones from tools/blank-options.mjs, shared by both blank outcomes.
  symBlank: {
    w: 32, h: 32, res: 2,
    palette: ['#160f1b', '#dbc7a6', '#f6e8ca', '#5b4845', '#8b7160', '#b49b7e'],
    rows: [
      '................................',
      '......0000............0000......',
      '.....012210..........012210.....',
      '....01111110........01111110....',
      '...003111130........031111300...',
      '..0114444430........0344444110..',
      '.0111134430..........0344311110.',
      '.0111113320..........0233111110.',
      '.04444431120........02113444440.',
      '.034443451120......021154344430.',
      '..033300451120....021154003330..',
      '...000..0451120..0211540..000...',
      '.........04441200214440.........',
      '..........045112011540..........',
      '...........0451120540...........',
      '............04511200............',
      '............00451120............',
      '...........0210451120...........',
      '..........021150451120..........',
      '.........02115400451120.........',
      '...000..0241540..0451420..000...',
      '..011100211540....045112001110..',
      '.012221211540......045112122210.',
      '.01111111540........04511111110.',
      '.0111111140..........0411111110.',
      '.0344412210..........0122144430.',
      '..0334111110........0111114330..',
      '...003111130........031111300...',
      '....03444430........03444430....',
      '.....034430..........034430.....',
      '......0000............0000......',
      '................................',
    ],
  },
  // A stone platform.
  platform: {
    w: 32, h: 8,
    palette: ['#0c0c12', '#3a3a48', '#5a5a6a', '#7c7c8e', '#a0a0b2', '#26262e', '#4a6a3a'],
    rows: [
      '..0000000000000000000000000000..',
      '.034444434444434444443444443430.',
      '.023333323333332333332333333320.',
      '.022222222122222222222212222220.',
      '..0121112211111211112111221110..',
      '..0512551155255521552155255150..',
      '...05555555555555555555555550...',
      '....000000000000000000000000....',
    ],
  },
  // Faceted ruby held in a gold bezel with silver wings.
  cabinetCrest: {
    w: 32, h: 11,
    palette: ['#180f20', '#fff9df', '#dbdef0', '#ac7040', '#fff6ae', '#ffca54', '#c37a2c', '#794131',
      '#ffefe0', '#ff9a73', '#ff4546', '#cd183b', '#760f36', '#9294b5'],
    rows: [
      '..............0000..............',
      '00000........034550........00000',
      '012110000...03456550...000022d20',
      '.021112220003458a655000ddd222d0.',
      '..03332220344589aa65550ddd5550..',
      '..011113203459abcba6550d522220..',
      '...0322220356abbccb6650dddd50...',
      '....0113303566bccc6665055220....',
      '.....0322203566cc66650ddd50.....',
      '......00000035566665000000......',
      '............00000000............',
    ],
  },
  // The cabinet lever's knob (not a game role): a soul-gem orb with a sheen, green while the lever can be pulled.
  leverKnob: {
    w: 8, h: 8,
    palette: ['#0c0a10', '#8a2434', '#d03b37', '#ff7651', '#571e31', '#ffdfb7'],
    rows: [
      '..0000..',
      '.023320.',
      '02553220',
      '02532220',
      '02322210',
      '02222140',
      '.011440.',
      '..0000..',
    ],
  },
  // The knob of a lever that can't be pulled now: the same orb, dark stone.
  leverKnobOff: {
    w: 8, h: 8,
    palette: ['#0c0a10', '#34303c', '#56526a', '#787488', '#24202c', '#a8a4b4'],
    rows: [
      '..0000..',
      '.023320.',
      '02553220',
      '02532220',
      '02322210',
      '02222140',
      '.011440.',
      '..0000..',
    ],
  },
};

// Each sprite is painted once at 1× into a small canvas (and once more per tint as a silhouette of that colour, for
// `flash`), then scaled up with smoothing off. Built on first use, so this module loads anywhere (tests run it under Node).
const cache = new Map();

/** The sprite in its palette, or (with `tint`, an [r, g, b]) as a silhouette in that colour. */
function paint(sprite, tint) {
  const c = document.createElement('canvas');
  c.width = sprite.w;
  c.height = sprite.h;
  const g = c.getContext('2d');
  const img = g.createImageData(sprite.w, sprite.h);
  const rgb = sprite.palette.map(p => [1, 3, 5].map(i => parseInt(p.slice(i, i + 2), 16)));
  sprite.rows.forEach((row, y) => {
    for (let x = 0; x < sprite.w; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const [r, gr, b] = tint ?? rgb[parseInt(ch, 16)];
      const i = (y * sprite.w + x) * 4;
      img.data[i] = r;
      img.data[i + 1] = gr;
      img.data[i + 2] = b;
      img.data[i + 3] = 255;
    }
  });
  g.putImageData(img, 0, 0);
  return c;
}

/** A tint as '#rrggbb' in lower case (white for anything else), so each colour is cached once. */
const tintKey = tint => (typeof tint === 'string' && /^#[0-9a-f]{6}$/i.test(tint) ? tint.toLowerCase() : '#ffffff');

function canvasFor(name, tint = null) {
  const key = tint ? `${name}:${tint}` : name;
  let c = cache.get(key);
  if (!c) {
    const sprite = SPRITES[name];
    if (!sprite) throw new Error(`no sprite ${name}`);
    c = paint(sprite, tint && [1, 3, 5].map(i => parseInt(tint.slice(i, i + 2), 16)));
    cache.set(key, c);
  }
  return c;
}

// Image sprites: the owner's art, small PNGs listed in art/manifest.json. The registry holds the manifest's entries
// from import time (so sizes and boxes work before any image loads); `loadArt` attaches the pictures. One that has not
// loaded, or failed to, draws nothing.
let registry = MANIFEST;
const motion = new Map();      // name -> its motion sheet (6 idle and 6 attack frames), while loading too
const images = new Map();      // name -> a loaded image
const silhouettes = new Map(); // `${name}:${tint}` -> the picture's alpha silhouette in that tint
const imageInfo = new Map();   // name -> its frozen spriteInfo, until loadArt swaps the manifest
const ART_TIMEOUT = 8000;      // ms: boot waits no longer than this for a picture or a background
let generation = 0;            // the latest loadArt call: an answer to an earlier one changes nothing

const hasImage = name => typeof name === 'string' && Object.hasOwn(registry, name);

/** `promise`'s answer, or null if it has none after `ms` (the timer is cleared either way), so a stall never holds boot. */
export function withTimeout(promise, ms = ART_TIMEOUT) {
  let timer = null;
  const late = new Promise(resolve => { timer = setTimeout(resolve, ms, null); });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * Loads the pictures of `manifest` (the committed one by default; another replaces the registry's entries, as a test's
 * fixture does) and resolves, once each has loaded or failed, with the names of both. A failure is logged once; a
 * picture with no answer after ART_TIMEOUT ms counts as failed, but if it loads later it is drawn from then on. With
 * the committed manifest, the fighters' and chests' motion sheets start loading once every picture has settled (so
 * they never hold up boot); until one has loaded, its picture is drawn still.
 */
export function loadArt({ image = () => new Image(), manifest = MANIFEST } = {}) {
  const gen = ++generation;
  registry = manifest;
  images.clear();
  motion.clear();
  silhouettes.clear();
  imageInfo.clear();
  const loaded = [], failed = [];
  return Promise.all(Object.keys(manifest).map(name => new Promise(resolve => {
    const img = image();
    // Each picture settles once: loaded, failed, or (no answer within ART_TIMEOUT ms) failed, so boot never hangs.
    let settled = false;
    const settle = ok => {
      if (ok && gen === generation) images.set(name, img); // a late picture is drawn from when it arrives
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ok) loaded.push(name); else { console.error(`art: ${name} failed to load`); failed.push(name); }
      resolve();
    };
    const timer = setTimeout(() => settle(false), ART_TIMEOUT);
    img.onload = () => settle(true);
    img.onerror = () => settle(false);
    img.src = new URL(`./art/${name}.png`, import.meta.url).href;
  }))).then(() => {
    if (gen === generation && manifest === MANIFEST) loadSheets(image);
    return { loaded, failed };
  });
}

/** Starts the motion sheets (art/motion/), each used once complete; one that fails is dropped (its picture stays still). */
function loadSheets(image) {
  for (const name of Object.keys(MANIFEST)) {
    if (!/^(soldier|monster|boss|chest)-/.test(name)) continue;
    const sheet = image();
    sheet.onerror = () => { if (motion.get(name) === sheet) motion.delete(name); };
    sheet.src = new URL(`./art/motion/${name}.png`, import.meta.url).href;
    motion.set(name, sheet);
  }
}

/** Whether `name` is a palette sprite or a picture of the current manifest (own properties only, not 'toString'). */
export const hasSprite = name => typeof name === 'string' && (Object.hasOwn(SPRITES, name) || hasImage(name));

const paletteInfo = new Map();

/**
 * The size and visible box of a sprite, in its own pixels: { w, h, res, cols: [a, b], top, feet, facing, image }, or
 * null for an unknown name. A picture's comes from the manifest (one frozen object per picture until loadArt swaps the
 * manifest), a palette sprite's from its rows.
 */
export function spriteInfo(name) {
  if (typeof name !== 'string') return null;
  if (Object.hasOwn(SPRITES, name)) {
    let info = paletteInfo.get(name);
    if (!info) {
      const { w, h, rows, res = 1 } = SPRITES[name];
      let a = w, b = -1, top = -1, feet = -1;
      rows.forEach((r, y) => {
        const m = r.match(/[^.]/);
        if (!m) return;
        a = Math.min(a, m.index);
        b = Math.max(b, r.search(/[^.]\.*$/));
        if (top < 0) top = y;
        feet = y;
      });
      info = { w, h, res, cols: [Math.min(a, b < 0 ? 0 : a), Math.max(b, 0)], top: Math.max(0, top), feet: Math.max(0, feet), facing: 'right', image: false };
      paletteInfo.set(name, info);
    }
    return info;
  }
  if (!hasImage(name)) return null;
  let info = imageInfo.get(name);
  if (!info) {
    const { w, h, cols, top, feet, facing } = registry[name];
    info = Object.freeze({ w, h, cols, top, feet, facing, res: 1, image: true });
    imageInfo.set(name, info);
  }
  return info;
}

/** The picture in `tint` ('#rrggbb' lower case) with its alpha kept: drawn into a canvas, then filled source-in. */
function silhouette(name, tint, sheet) {
  const key = `${name}:${tint}:${!!sheet}`;
  let c = silhouettes.get(key);
  if (!c) {
    const { w, h } = sheet ? { w: sheet.width, h: sheet.height } : registry[name];
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.drawImage(sheet || images.get(name), 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = tint;
    g.fillRect(0, 0, w, h);
    silhouettes.set(key, c);
  }
  return c;
}

/**
 * Draws sprite `name` with its top-left corner at device pixel (x, y). A palette sprite is `scale` device pixels per
 * scene unit (an art pixel is scale / res); a picture is `scale` device pixels per image pixel, with smoothing off at
 * any scale. `size: [w, h]` (device px) is the drawn size instead.
 * `flip` mirrors it (to face left), `flash` (0..1) lays its silhouette in `tint` (white by default) over it, `alpha`
 * fades it. An unknown name, or a picture that is not loaded, draws nothing.
 */
export function drawSprite(ctx, name, x, y, scale, { flip = false, flash = 0, alpha = 1, tint = '#ffffff', size = null, frame = null } = {}) {
  if (!hasSprite(name)) return; // an unknown name draws nothing
  const info = spriteInfo(name);
  if (info.image && !images.has(name)) return;
  const w = size ? size[0] : info.w * scale / info.res;
  const h = size ? size[1] : info.h * scale / info.res;
  ctx.save();
  // Keep the crossed bones crisp even at half-pixel scales.
  ctx.imageSmoothingEnabled = !info.image && name !== "symBlank" && !Number.isInteger(scale / info.res);
  ctx.globalAlpha *= alpha;
  if (flip) {
    ctx.translate(Math.round(x) + w, Math.round(y));
    ctx.scale(-1, 1);
  } else {
    ctx.translate(Math.round(x), Math.round(y));
  }
  const atlas = frame == null ? null : motion.get(name);
  const sheet = atlas?.complete && atlas.naturalWidth ? atlas : null; // a sheet still loading is not drawn (nor its silhouette kept)
  function paint(source) {
    if (!sheet) return ctx.drawImage(source, 0, 0, w, h);
    const fw = sheet.width / 6, fh = sheet.height / 2;
    const px = Math.round((fw - info.w) * w / (2 * info.w));
    const py = Math.round((fh - info.h) * h / (2 * info.h));
    ctx.drawImage(source, frame % 6 * fw, Math.floor(frame / 6) * fh, fw, fh,
      -px, -py, w + 2 * px, h + 2 * py);
  }
  paint(sheet || (info.image ? images.get(name) : canvasFor(name)));
  if (flash > 0) {
    ctx.globalAlpha *= Math.min(1, flash);
    paint(info.image ? silhouette(name, tintKey(tint), sheet) : canvasFor(name, tintKey(tint)));
  }
  ctx.restore();
}

/**
 * Draws sprite `name` fitted (aspect kept) and centred in the `size` × `size` square at (x, y). A picture is drawn at
 * whole device px; a 16×16 palette sprite draws exactly as drawSprite at size / 16.
 */
export function drawInBox(ctx, name, x, y, size, opts = {}) {
  const info = spriteInfo(name);
  if (!info) return;
  const uw = info.w / info.res, uh = info.h / info.res;
  const k = size / Math.max(uw, uh);
  if (!info.image) return drawSprite(ctx, name, x + (size - uw * k) / 2, y + (size - uh * k) / 2, k, opts);
  const w = Math.round(info.w * k), h = Math.round(info.h * k);
  drawSprite(ctx, name, x + (size - w) / 2, y + (size - h) / 2, 1, { ...opts, size: [w, h] });
}
