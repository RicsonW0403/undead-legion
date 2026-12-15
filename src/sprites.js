// Original palette-indexed pixel art, drawn in code (design decision 9). Each sprite is { w, h, palette, rows, res? }:
// rows are strings of w characters, '.' is transparent and '0'-'9', 'a'-'f' index the palette (16 colours at most).
// `res` (default 1) is how many art pixels make one scene unit. They face right (the Undead Lord, 48×48, is drawn
// flipped); symbols and chests are 16×16, the platform 32×8. The soldiers and monsters are the owner's pictures
// (art/manifest.json, below).
// Which sprite plays which game role is decided in assets.js only.

import MANIFEST from './art/manifest.json';

export const SPRITES = {
  // Undead Lord: a huge skeletal lord with a gold crown, glowing green eyes, a tattered purple robe and a staff topped with a violet flame. About twice a monster's height.
  undeadLord: {
    w: 48, h: 48,
    palette: ['#0c0810', '#ece4cc', '#b4aa8c', '#4a2878', '#6e40a8', '#2c1650', '#f0c040', '#b88a20', '#60ffb0', '#120818', '#5a3e22', '#b060ff', '#f4e0ff', '#8a5ac8'],
    rows: [
      '................060060060060060.................',
      '................060060060060060........000......',
      '................066666666666660......00bbb00....',
      '................066686686686660.....0bbbbbbb0...',
      '................077777777777770.....0bbcccbb0...',
      '.................0011111111100.....0bbcccccbb0..',
      '.................0111111111110.....0bbcccccbb0..',
      '.................0999911199990.....0bbcccccbb0..',
      '................019889111988910.....0bbcccbb0...',
      '................019889111988910.....0bbbbbbb0...',
      '................019999111999910......00bbb00....',
      '.................0111119911110.........0aa0.....',
      '.................0111119111110.........0aa0.....',
      '.................011111111110..........0aa0.....',
      '.................011111111110..........0aa0.....',
      '.................029292929220..........0aa0.....',
      '.................029292929220..........0aa0.....',
      '..................0002220000...........0aa0.....',
      '............00000...02220.....00000....0aa0.....',
      '..........004444400002220000004444400..0aa0.....',
      '.........05444444453322233335444444450.0aa0.....',
      '........05444444444511221115444444444500aa0.....',
      '........05544444445599229995544444445500aa0.....',
      '........05554333355511221115554443333500aa0.....',
      '.........0555333355999229993555553333300aa0.....',
      '..........003333333111221113335553333330aa0.....',
      '...........03333333999229993333353333333aa0.....',
      '..........033333333111221113333355333111aa0.....',
      '..........033333333999229993333355033111aa0.....',
      '..........033333333999229993333355003111aa0.....',
      '.........0333334333dddddddd33333550.0111aa0.....',
      '.........0333334333533dd3353333355500133aa0.....',
      '.......003333333333533dd335333333550.000aa0.....',
      '......0111113343333533dd335333333550...0aa0.....',
      '......0111113343335333dd333533333550...0aa0.....',
      '......0111113443335333dd333533333550...0aa0.....',
      '......0111113443335333dd3335333335550..0aa0.....',
      '......0101014433335333dd3335333333550..0aa0.....',
      '.......0.0034433335333dd3335333333550..0aa0.....',
      '..........034433335333dd3335333333550..0aa0.....',
      '.........0334433335333dd3335333333550..0aa0.....',
      '.........0334433353333dd3333533333550..0aa0.....',
      '........05344433353333dd33335333335550.0aa0.....',
      '........053443333533334333335333333550.0aa0.....',
      '.......0533443333533334333335333333550.0aa0.....',
      '........033443333333333333333333333550.0aa0.....',
      '.........0000000000000000000000000000..0aa0.....',
      '.......................................0aa0.....',
    ],
  },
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
  // Reel symbol: the Infantry's crossed swords.
  symInfantry: {
    w: 16, h: 16,
    palette: ['#16121e', '#f2f6fa', '#b8c2cc', '#6c7684', '#f0c050', '#a86e1c', '#6a4424', '#b0303a'],
    rows: [
      '.00..........00.',
      '0120........0210',
      '03120......02130',
      '.03120....02130.',
      '..03120..02130..',
      '...0312002130...',
      '....03122130....',
      '.....032130.....',
      '..0..021320..0..',
      '.04002133120040.',
      '.05400300300450.',
      '..05400..00450..',
      '.006540..045600.',
      '0760054004500670',
      '0770.00..00.0770',
      '.00..........00.',
    ],
  },
  // Reel symbol: the Heavy Armour's shield, blue with a gold rim.
  symHeavyArmour: {
    w: 16, h: 16,
    palette: ['#12101a', '#000000', '#000000', '#aeb8c8', '#f0c050', '#a86e1c', '#3a64b0', '#6a98e0', '#24407a', '#e8f4ff'],
    rows: [
      '...0000000000...',
      '..044444444440..',
      '.04777666668850.',
      '.04799693668850.',
      '.04797693668850.',
      '.04777693668850.',
      '.04777633668850.',
      '.04777633668850.',
      '.04666633668850.',
      '..046663366850..',
      '..046663388850..',
      '...0566338850...',
      '....05668850....',
      '.....056850.....',
      '......0550......',
      '.......00.......',
    ],
  },
  // Reel symbol: the Knight's horse.
  symKnight: {
    w: 16, h: 16,
    palette: ['#1a100a', '#5a3418', '#8a5428', '#b87a3e', '#dca468', '#3a2210', '#0a0a0a', '#3a1e0c'],
    rows: [
      '.....0..0.......',
      '....030030......',
      '....053030......',
      '...05523330.....',
      '..055224440.....',
      '..0552244640....',
      '.055222333440...',
      '.0552223334440..',
      '055222233333330.',
      '0552222333333330',
      '0552221111333370',
      '0552221111331130',
      '055222110000000.',
      '0552221110......',
      '0552221110......',
      '05522211110.....',
    ],
  },
  // Reel symbol: the purple skull crystal, a faceted violet crystal carved like a skull (direct Feature Spin).
  symCrystal: {
    w: 16, h: 16,
    palette: ['#0e0618', '#8a2ad0', '#c070ff', '#4a1080', '#1a0830', '#ffffff', '#e0b0ff'],
    rows: [
      '.......000......',
      '.....0011100....',
      '...00222111100..',
      '..0125621111110.',
      '..0262211116110.',
      '.012222111111110',
      '.012444114443110',
      '.012444114443110',
      '.012444114443110',
      '..0111114133310.',
      '..0111141413110.',
      '...01111111100..',
      '...0131111110...',
      '....03414140....',
      '....03311110....',
      '.....000000.....',
    ],
  },
  // Reel symbol: a bare skull.
  symSkull: {
    w: 16, h: 16,
    palette: ['#160e12', '#f0eadc', '#c0b8a4', '#847a68', '#3a2a2a', '#c0302a'],
    rows: [
      '................',
      '.....000000.....',
      '...0011111100...',
      '..011111111110..',
      '..011111111110..',
      '.01111111111110.',
      '.01100111100110.',
      '.01000011000010.',
      '.01000011000010.',
      '.01100211200110.',
      '..011112211110..',
      '...0211111120...',
      '...0010101000...',
      '....01010110....',
      '....01111110....',
      '.....000000.....',
    ],
  },
  // Reel symbol: a mossy tombstone with a cross.
  symTombstone: {
    w: 16, h: 16,
    palette: ['#0e0e12', '#8a8c98', '#b4b6c0', '#5c5e6a', '#3a3c46', '#4a7a3a', '#6aa04a', '#2a2018'],
    rows: [
      '................',
      '................',
      '.....000000.....',
      '...0022222100...',
      '..022222222110..',
      '..022220022110..',
      '..022220022110..',
      '..020000000010..',
      '..020000000010..',
      '..022220022110..',
      '..022220022110..',
      '..021220022110..',
      '..021122221110..',
      '..051121211150..',
      '.06551111115560.',
      '0776655555566770',
    ],
  },
  // Heal chest: green wood with a cross.
  chestGreen: {
    w: 16, h: 16,
    palette: ['#0a140c', '#1e4a24', '#2e7a36', '#58b860', '#a8f0a0', '#8a6a3a', '#d8c070', '#ffffff'],
    rows: [
      '................',
      '................',
      '................',
      '..000000000000..',
      '.03333333333330.',
      '.02222222222220.',
      '0122222442222210',
      '0122222442222210',
      '0011111111111100',
      '0566666666666650',
      '0122224444222210',
      '0122222442222210',
      '0122222442222210',
      '0122222222222210',
      '0111111111111110',
      '.00000000000000.',
    ],
  },
  // Gold chest: gold-banded wood with a lock.
  chestGold: {
    w: 16, h: 16,
    palette: ['#140c04', '#5a3418', '#8a5428', '#b8783a', '#ffd040', '#fff4b0', '#c89020', '#2a1a0a'],
    rows: [
      '................',
      '................',
      '................',
      '..000000000000..',
      '.03333333333330.',
      '.02222222222220.',
      '0122422222242210',
      '0122422222242210',
      '0011411111141100',
      '0466666556666640',
      '0122422552242210',
      '0122422772242210',
      '0122422222242210',
      '0122422222242210',
      '0111411111141110',
      '.00000000000000.',
    ],
  },
  // Feature Spin chest: purple wood with a glowing rune.
  chestPurple: {
    w: 16, h: 16,
    palette: ['#0e0614', '#3a1458', '#5e2490', '#8a44c8', '#e070ff', '#ffd0ff', '#b8a040', '#ffffff'],
    rows: [
      '................',
      '................',
      '................',
      '..000000000000..',
      '.03333333333330.',
      '.02222222222220.',
      '0122226446222210',
      '0122222442222210',
      '0011111111111100',
      '0566666666666650',
      '0122224554222210',
      '0122245775422210',
      '0122224554222210',
      '0122222442222210',
      '0111111111111110',
      '.00000000000000.',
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
  // The slot cabinet's crest (not a game role, so not in ASSETS): a crowned skull with green-glowing eyes over two
  // crossed bones, between two grave candles with green flames. Its bottom four rows stand on the cabinet's top.
  cabinetCrest: {
    w: 32, h: 11,
    palette: ['#120c16', '#ece4cc', '#bdb197', '#7a6f5c', '#f0c050', '#a8701e', '#8cff6a', '#d9d0ba', '#4ad04a', '#e6ffb8', '#b45cff', '#1c0c22', '#4a3e52'],
    rows: [
      '..8........4...44...4........8..',
      '.898.......44.4444.44.......898.',
      '.898.11...04444aa44440...11.898.',
      '.000.112..055555555550..211.000.',
      '07730..120111111111111021..07730',
      '07730...201bbb1111bbb102...07730',
      '07730....01b6b1111b6b10....07730',
      '07730....02bbb1bb1bbb20....07730',
      '07730...1.021111111120.1...07730',
      '0ccc0.12...0212112120...21.0ccc0',
      'ccccc11.....00000000.....11ccccc',
    ],
  },
  // The cabinet lever's knob (not a game role): a soul-gem orb with a sheen, green while the lever can be pulled.
  leverKnob: {
    w: 8, h: 8,
    palette: ['#0c0a10', '#1c5a26', '#4ec050', '#8cf070', '#123a18', '#eaffd8'],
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
  // Label icon: hit points.
  iconHeart: {
    w: 7, h: 7,
    palette: ['#1a0608', '#e8303a', '#ff9aa0'],
    rows: [
      '.00.00.',
      '0210110',
      '0111110',
      '0111110',
      '.01110.',
      '..010..',
      '...0...',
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
const images = new Map();      // name -> a loaded image
const silhouettes = new Map(); // `${name}:${tint}` -> the picture's alpha silhouette in that tint
const imageInfo = new Map();   // name -> its frozen spriteInfo, until loadArt swaps the manifest
const ART_TIMEOUT = 8000;      // ms: a picture that neither loads nor fails by then counts as failed

const hasImage = name => typeof name === 'string' && Object.hasOwn(registry, name);

/**
 * Loads the pictures of `manifest` (the committed one by default; another replaces the registry's entries, as a test's
 * fixture does) and resolves, once each has loaded or failed, with the names of both. A failure is logged once; a
 * picture with no answer after ART_TIMEOUT ms has failed (an answer after that is ignored).
 */
export function loadArt({ image = () => new Image(), manifest = MANIFEST } = {}) {
  registry = manifest;
  images.clear();
  silhouettes.clear();
  imageInfo.clear();
  const loaded = [], failed = [];
  return Promise.all(Object.keys(manifest).map(name => new Promise(resolve => {
    const img = image();
    // Each picture settles once: loaded, failed, or (no answer within ART_TIMEOUT ms) failed, so boot never hangs.
    let timer = null;
    const settle = ok => {
      if (timer === null) return;
      clearTimeout(timer);
      timer = null;
      if (ok) { images.set(name, img); loaded.push(name); } else { console.error(`art: ${name} failed to load`); failed.push(name); }
      resolve();
    };
    timer = setTimeout(() => settle(false), ART_TIMEOUT);
    img.onload = () => settle(true);
    img.onerror = () => settle(false);
    img.src = new URL(`./art/${name}.png`, import.meta.url).href;
  }))).then(() => ({ loaded, failed }));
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
function silhouette(name, tint) {
  const key = `${name}:${tint}`;
  let c = silhouettes.get(key);
  if (!c) {
    const { w, h } = registry[name];
    c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const g = c.getContext('2d');
    g.drawImage(images.get(name), 0, 0);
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
export function drawSprite(ctx, name, x, y, scale, { flip = false, flash = 0, alpha = 1, tint = '#ffffff', size = null } = {}) {
  if (!hasSprite(name)) return; // an unknown name draws nothing
  const info = spriteInfo(name);
  if (info.image && !images.has(name)) return;
  const w = size ? size[0] : info.w * scale / info.res;
  const h = size ? size[1] : info.h * scale / info.res;
  ctx.save();
  // Pictures are always crisp; a palette sprite at a fractional scale (a res-2 one at an odd scale) is smoothed, not torn unevenly.
  ctx.imageSmoothingEnabled = info.image ? false : !Number.isInteger(scale / info.res);
  ctx.globalAlpha *= alpha;
  if (flip) {
    ctx.translate(Math.round(x) + w, Math.round(y));
    ctx.scale(-1, 1);
  } else {
    ctx.translate(Math.round(x), Math.round(y));
  }
  ctx.drawImage(info.image ? images.get(name) : canvasFor(name), 0, 0, w, h);
  if (flash > 0) {
    ctx.globalAlpha *= Math.min(1, flash);
    ctx.drawImage(info.image ? silhouette(name, tintKey(tint)) : canvasFor(name, tintKey(tint)), 0, 0, w, h);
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
