// Imports the owner's art from .orca/drops/ into small crisp sprites: src/art/<name>.png + src/art/manifest.json.
// Run by hand; the output is committed and never hand-edited. Pictures are decoded and encoded in a headless page's
// canvas; the pure steps (tools/art-pipeline.mjs) run here in Node. A contact sheet is written for a look by eye.
// Usage: source tools/env.sh && node tools/import-art.mjs [--only name,…] [--sheet path]
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { alphaMask, blockScores, blockSize, crop, cutBackdrop, downscale, keepMain, maskRuns, trim } from './art-pipeline.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));
const DROPS = join(root, '.orca/drops');
const sourceDir = process.env.ANIMATION_SOURCES;
const OUT = sourceDir || join(root, 'src/art');

// ---- The table: one entry per sprite. `inset` is the fraction cut off each side first; `crop` a source-px rectangle
// [x0, y0, x1, y1) for a picture keepMain can't clean; `rows` the fallback pixel height where no grid shows.
const SOLDIER_FILES = { infantry: 'Infantry', heavyArmour: 'Heavy_Armour', knight: 'Knight' };
const MONSTERS = ['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death_Knight'];
// The grid search skips runs under 8 px: the pictures were resampled ~3× from their source, which leaves 3-px steps
// inside each of the drawing's own pixels (about 19–20 px in the soldiers).
const GRID = { min: 8, max: 64 };

// The soldiers' backdrop varies a little (lum 18–32) and their outline is barely darker (lum ~8–12): a tight colour
// tolerance plus the shadow rule (low-chroma, lum ≥ 16) takes the backdrop and stops at the outline. The inset clears
// the rounded square's rim, which sits up to 5 % in.
const SOLDIER_CUT = { inset: 0.05, tol: 12, shadow: { minLum: 16 } };
const SOLDIERS = {
  'soldier-infantry-1': { facing: 'right' },
  'soldier-infantry-2': { facing: 'right' },
  'soldier-infantry-3': { facing: 'right' },
  'soldier-heavyArmour-1': { facing: 'right' },
  'soldier-heavyArmour-2': { facing: 'right' },
  'soldier-heavyArmour-3': { facing: 'right' },
  'soldier-knight-1': { facing: 'right' },
  'soldier-knight-2': { facing: 'right' },
  // the sword runs out through the top rim: cropped just inside the rim instead of inset (costs ~6 px of the tip)
  'soldier-knight-3': { facing: 'right', inset: 0, crop: [15, 6, 1009, 1009] },
};
const MONSTER_FACING = { Slime: 'front', Skeleton: 'left', Zombie: 'front', Demon: 'front', Death_Knight: 'left' };
// The monster slices: backdrop ~[21,13,36] with a glow round the figure, an outline at lum 0–6, and a floor shadow
// whose core under the feet is as dark as the outline and runs out through the bottom edge. So the bottom edge is not
// sampled, the tolerance stays well short of the outline, and the shadow rule takes the rest of the shadow and the dim
// low-chroma glow round the figure (up to lum 70).
const MONSTER_CUT = { tol: 12, shadow: { minLum: 12, maxLum: 70 }, edges: 'tlr' };
// The slices are 3× nearest-neighbour blow-ups of the collection sheet, whose drawing has detail down to one sheet
// pixel and no consistent grid above it (block 9 keeps ~58 % of pixels at any phase and loses the faces). So every
// monster takes `rows`: Lv4–7 at about 6 slice px a pixel (2 sheet px), Lv8, drawn twice as big on the sheet, at about
// 9. That keeps ~43–50 rows per fighter height, as the soldiers have.
// The Death Knight slices carry the sheet's frame down their right edge (x 861–869), which leaves specks beside the
// figure; Lv8 also has the divider (x 54–65) and the Demon's wing past it on the left.
const MONSTER_CROP = {
  'monster-5-3': [0, 0, 858, 246],
  'monster-5-4': [0, 0, 858, 261], 'monster-5-5': [0, 0, 858, 270], 'monster-5-6': [0, 0, 858, 294],
  'monster-5-7': [0, 0, 858, 318], 'monster-5-8': [69, 0, 858, 615],
};
const MONSTER_ROWS = {
  1: [41, 44, 48, 52, 64], 2: [43, 45, 48, 53, 64], 3: [43, 45, 48, 53, 63], 4: [43, 45, 48, 52, 63], 5: [43, 45, 48, 53, 64],
};
// The giants' grid search is a near-tie (14 / 15 / 13 within 0.005) and lands on 17 / 19 for giants 2 and 3, which are
// drawn finer (~9–10 px) and lose their faces at it. So all three take `rows`, ~94–96 for one density at the same
// drawn height (giants 2 and 3 read a little better at 104 / 110, but those pass the 24 KB cap).
const BOSSES = { 1: { facing: 'front', rows: 94 }, 2: { facing: 'front', rows: 96 }, 3: { facing: 'front', rows: 94 } };

const TABLE = [];
for (const [type, file] of Object.entries(SOLDIER_FILES)) for (const L of [1, 2, 3]) {
  const name = `soldier-${type}-${L}`;
  TABLE.push({ name, src: `Soldiers_Pixel_9_HD/${file}_Level_${L}.png`, kind: 'opaque', ...SOLDIER_CUT, ...SOLDIERS[name] });
}
MONSTERS.forEach((F, t) => {
  for (const lv of [...(sourceDir ? [1, 2, 3] : []), 4, 5, 6, 7, 8]) {
    const name = `monster-${t + 1}-${lv}`;
    TABLE.push({
      name, src: `Undead_Legion_Monsters_Lv1-8/${F}/${F}_Lv0${lv}.png`, kind: 'opaque', facing: MONSTER_FACING[F],
      ...MONSTER_CUT, rows: lv < 4 ? 27 + lv * 3 : MONSTER_ROWS[t + 1][lv - 4], crop: MONSTER_CROP[name],
    });
  }
});
for (const T of [1, 2, 3]) {
  TABLE.push({
    name: `boss-${T}`, kind: 'alpha', ...BOSSES[T],
    src: `Undead_Legion_Armored_Giant_Bosses_Transparent/Armored_Giant_Bosses_Transparent/Armored_Giant_Boss_${T}_Transparent.png`,
  });
}
for (const [kind, file] of [['heal', 'Green'], ['gold', 'Golden'], ['feature', 'Legendary_Purple']]) {
  TABLE.push({ name: `chest-${kind}`, src: `Chest_Symbols_Pixel_Set/Chest_Symbols_Pixel_Set/${file}_Chest.png`, kind: 'alpha', facing: 'front' });
}
for (const [type, file] of [['infantry', 'Soldier_Sword'], ['heavyArmour', 'Heavy_Shield'], ['knight', 'Knight_Horse_Head']]) {
  TABLE.push({ name: `sym-${type}`, src: `Slot_Symbols_Pixel_Set/Slot_Symbols_Pixel_Set/${file}.png`, kind: 'alpha', facing: 'front' });
}

// The way the game draws each role: soldiers face right, monsters and giants left; chests and symbols as they are.
const wanted = name => name.startsWith('soldier-') ? 'right' : /^(monster|boss)-/.test(name) ? 'left' : null;
const mirrored = e => !!wanted(e.name) && e.facing !== 'front' && e.facing !== wanted(e.name);

// ---- Arguments
const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : undefined; };
const only = opt('--only')?.split(',');
const sheetPath = opt('--sheet') ?? join(tmpdir(), 'undead-legion-art-contact.png');
if (only) for (const n of only) if (!TABLE.some(e => e.name === n)) throw new Error(`unknown sprite ${n}`);
const entries = sourceDir ? TABLE.filter(e => wanted(e.name)) : only ? TABLE.filter(e => only.includes(e.name)) : TABLE;

// ---- The page: decode and encode through a canvas, pixels as base64.
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH });
const page = await browser.newPage();
await page.evaluate(() => {
  const b64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
  const bytes = (s) => Uint8ClampedArray.from(atob(s), c => c.charCodeAt(0));
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
  window.decode = async (png) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = canvas(img.width, img.height), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(img, 0, 0);
    return { w: c.width, h: c.height, data: b64(x.getImageData(0, 0, c.width, c.height).data) };
  };
  window.encode = (w, h, data) => {
    const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.putImageData(new ImageData(bytes(data), w, h), 0, 0);
    return c.toDataURL('image/png').split(',')[1];
  };
  // The contact sheet: groups of cells, each with the source, the sprite at 4× on a checkerboard, the sprite as the
  // game faces it (at 4× on a mid backdrop), and its name, w×h, block and facing.
  window.sheet = async (cells, cols) => {
    const S = 4, PAD = 10, SRC = 180, TEXT = 34;
    const imgs = await Promise.all(cells.map(async c => {
      const src = new Image(); src.src = 'data:image/png;base64,' + c.src; await src.decode();
      const spr = canvas(c.w, c.h); spr.getContext('2d').putImageData(new ImageData(bytes(c.data), c.w, c.h), 0, 0);
      return { src, spr };
    }));
    const cellW = cells.map(c => SRC + 2 * c.w * S + 4 * PAD), cellH = cells.map(c => Math.max(SRC, c.h * S) + TEXT + 2 * PAD);
    const colW = Math.max(...cellW), rowsN = Math.ceil(cells.length / cols);
    const rowH = Array.from({ length: rowsN }, (_, r) => Math.max(...cellH.slice(r * cols, r * cols + cols)));
    const out = canvas(colW * cols, rowH.reduce((a, b) => a + b, 0)), x = out.getContext('2d');
    x.fillStyle = '#1b1b22'; x.fillRect(0, 0, out.width, out.height);
    cells.forEach((c, i) => {
      const r = Math.floor(i / cols), X = (i % cols) * colW, Y = rowH.slice(0, r).reduce((a, b) => a + b, 0);
      const { src, spr } = imgs[i];
      const k = Math.min(SRC / src.width, SRC / src.height);
      x.imageSmoothingEnabled = true;
      x.drawImage(src, X + PAD, Y + PAD, src.width * k, src.height * k);
      // checkerboard behind the 4× sprite, so halos and leftover backdrop show
      const ax = X + SRC + 2 * PAD, ay = Y + PAD;
      for (let yy = 0; yy < c.h * S; yy += 8) for (let xx = 0; xx < c.w * S; xx += 8) {
        x.fillStyle = ((xx + yy) / 8) % 2 ? '#e8e8e8' : '#b8b8b8';
        x.fillRect(ax + xx, ay + yy, Math.min(8, c.w * S - xx), Math.min(8, c.h * S - yy));
      }
      x.imageSmoothingEnabled = false;
      x.drawImage(spr, ax, ay, c.w * S, c.h * S);
      const bx = ax + c.w * S + PAD;
      x.fillStyle = '#4a6a3a'; x.fillRect(bx, ay, c.w * S, c.h * S);
      x.save();
      if (c.mirror) { x.translate(bx + c.w * S, ay); x.scale(-1, 1); x.drawImage(spr, 0, 0, c.w * S, c.h * S); }
      else x.drawImage(spr, bx, ay, c.w * S, c.h * S);
      x.restore();
      x.fillStyle = '#fff'; x.font = '13px monospace';
      const ty = Y + PAD + Math.max(SRC, c.h * S) + 14;
      x.fillText(c.name, X + PAD, ty);
      x.fillText(`${c.w}×${c.h}  block ${c.block}  facing ${c.facing}${c.mirror ? ' (mirrored)' : ''}`, X + PAD, ty + 16);
    });
    return out.toDataURL('image/png').split(',')[1];
  };
});

const decode = async (file) => {
  const r = await page.evaluate(png => window.decode(png), readFileSync(file).toString('base64'));
  return { w: r.w, h: r.h, data: new Uint8ClampedArray(Buffer.from(r.data, 'base64')) };
};
const encode = async (img) => Buffer.from(await page.evaluate(([w, h, d]) => window.encode(w, h, d),
  [img.w, img.h, Buffer.from(img.data.buffer, img.data.byteOffset, img.data.byteLength).toString('base64')]), 'base64');

function bbox(mask, w, h) {
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (mask[y * w + x]) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return { x0, y0, x1, y1 };
}

async function importOne(e) {
  let img = await decode(join(DROPS, e.src));
  if (e.inset) {
    const dx = Math.round(img.w * e.inset), dy = Math.round(img.h * e.inset);
    img = crop(img, [dx, dy, img.w - dx, img.h - dy]);
  }
  if (e.crop) img = crop(img, e.crop);
  let mask = e.kind === 'alpha' ? alphaMask(img) : cutBackdrop(img, { tol: e.tol ?? 28, shadow: e.shadow ?? null, edges: e.edges ?? 'tblr' });
  mask = keepMain(mask, img.w, img.h);
  let grid, ranked = '';
  const b = bbox(mask, img.w, img.h);
  if (e.rows) {
    grid = { size: (b.y1 - b.y0 + 1) / e.rows, x0: b.x0, y0: b.y0 };
  } else {
    grid = blockSize(img, mask, GRID);
    ranked = blockScores(maskRuns(img, mask, GRID), GRID).slice(0, 3).map(s => `${s.size}:${s.score.toFixed(3)}`).join(' ');
  }
  const t = trim(downscale(img, mask, grid));
  if (e.name === 'sym-infantry') widenReelBlade(t.img);
  const block = Math.round(grid.size * 1000) / 1000;
  console.log(`${e.name.padEnd(22)} ${String(t.img.w).padStart(3)}×${String(t.img.h).padEnd(3)} block ${block} @(${grid.x0},${grid.y0}) src ${b.x1 - b.x0 + 1}×${b.y1 - b.y0 + 1} ${ranked}`);
  const png = await encode(t.img);
  writeFileSync(join(OUT, `${e.name}.png`), png);
  return {
    entry: { w: t.img.w, h: t.img.h, cols: t.cols, top: t.top, feet: t.feet, facing: e.facing, block, src: e.src },
    img: t.img, png,
  };
}

mkdirSync(OUT, { recursive: true });
const manifestPath = join(OUT, 'manifest.json');
const manifest = only && existsSync(manifestPath) ? JSON.parse(readFileSync(manifestPath, 'utf8')) : {};
const cells = [];
for (const e of entries) {
  const r = await importOne(e);
  manifest[e.name] = r.entry;
  cells.push({
    name: e.name, w: r.img.w, h: r.img.h, block: r.entry.block, facing: e.facing, mirror: mirrored(e),
    data: Buffer.from(r.img.data.buffer, r.img.data.byteOffset, r.img.data.byteLength).toString('base64'),
    src: readFileSync(join(DROPS, e.src)).toString('base64'),
  });
}
const sorted = Object.fromEntries(Object.keys(manifest).sort().map(k => [k, manifest[k]]));
writeFileSync(manifestPath, JSON.stringify(sorted, null, 2) + '\n');

// The contact sheet, and one per group beside it so each stays readable.
const writeSheet = async (path, list, cols) => {
  if (!list.length) return;
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.from(await page.evaluate(([c, n]) => window.sheet(c, n), [list, cols]), 'base64'));
  console.log(path);
};
if (!sourceDir) {
  await writeSheet(sheetPath, cells, 5);
  const base = sheetPath.replace(/\.png$/, '');
  for (const [group, test, cols] of [
    ['soldiers', n => n.startsWith('soldier-'), 3], ['monsters', n => n.startsWith('monster-'), 5],
    ['giants', n => n.startsWith('boss-'), 3], ['chests-symbols', n => /^(chest|sym)-/.test(n), 3],
  ]) await writeSheet(`${base}-${group}.png`, cells.filter(c => test(c.name)), cols);
}
await browser.close();

// The blade runs along x+y=29. Move each bevel one pixel outward on both
// axes, leaving the centre ridge, guard and last few pixels of the tip fixed.
function widenReelBlade({ w, h, data }) {
  if (w !== 30 || h !== 30) throw new Error('Unexpected sword grid');
  const original = data.slice();
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const along = x - y;
      const across = x + y - 29;
      if (along < -12 || along > 23 || Math.abs(across) < 2 || Math.abs(across) > 5) continue;
      const offset = 4 * (y * w + x);
      const source = offset - Math.sign(across) * 4 * (w + 1);
      data.set(original.subarray(source, source + 4), offset);
    }
  }
}
