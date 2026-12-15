# Undead Legion Art A (the owner's sprites) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The battle shows the owner's characters instead of our palette sprites. That means the nine soldiers by type and
level, the 25 monsters by tier and config, the three Armored Giants by boss tier, the three open chests with a glow-and-pop
opening, and the three soldier reel symbols. Each is crisp, sized to the design's targets, faces the right way, and is named
to match.

**Architecture:** A one-off tool (`tools/import-art.mjs`, run by hand) decodes the drop pictures in headless Chromium. It cuts
the backdrop away with the pure pixel maths of `tools/art-pipeline.mjs`, finds each picture's pixel grid, and commits small
PNGs plus `src/art/manifest.json`. `src/sprites.js` learns image sprites behind the helpers it already has (`hasSprite`,
`drawSprite`, the tint cache) plus `spriteInfo`, `drawInBox` and `loadArt` (the preload `main.js` awaits before the first
frame). `src/scene.js` places every fighter, giant and chest through one feet-anchored box helper in device px. An image is
drawn at the exact scale that gives its target height, with smoothing off. Strings rename the monsters and the boss.

**Tech Stack:** plain JS (ES modules) + Canvas 2D, Vite (asset URLs via `new URL(…, import.meta.url)`), vitest, Playwright +
Chromium (the import tool's decode/encode and `tools/legion-test.mjs`).

**Spec:** `docs/superpowers/specs/2026-12-15-undead-legion-art-design.md` (the authority; this plan is its "Art A"). The art
is in `.orca/drops/` (git-ignored: only the import tool reads it, never a test).

**Out of scope:** Art B, which repaints the backgrounds and the cabinet to the two maps (design decision 6). Also FX Part 2
and Part 4, and any engine, odds, RTP, server or API change. The coffin and its lid, the platform, the crest, the lever,
Crystal / Skull / Tombstone, and the label icons keep our palette art.

## Global Constraints

- Rendering stays a pure function of (state, beat, t): seeded `hash()`/`rand()` only, never `Math.random()` or wall-clock state. An image sprite that is not loaded (yet, or ever) draws nothing and never throws.
- Reduced motion keeps its rule: no screen shake, no white flashes, no hit-stop, no slow motion. The chest's bounce-pop and its beam still play. Its glow halo is off under reduced motion, as the chest drop's flash already is.
- The art is the committed `src/art/<name>.png` + `src/art/manifest.json`, written only by `tools/import-art.mjs` (never hand-edited). Every pixel's alpha is 0 or 255 (threshold 50 %). Flames, glow and wings are kept where opaque.
- No new npm dependency. The import tool decodes and encodes through a headless page's canvas (`toDataURL`), started the way `tools/shot.mjs` starts a browser (`chromium.launch({ executablePath: process.env.CHROME_PATH })` after `source tools/env.sh`).
- Image sprite pixel ≠ scene art pixel. An image is drawn `Math.round(f × FIGHTER × L.s)` device px tall (`f` in fighter heights, `FIGHTER` = 24) and its width in the same proportion, both rounded to whole device px and passed to `drawSprite` as `size`, with `imageSmoothingEnabled = false` at any scale. The scale is not rounded to a whole multiple, so the steps between levels are kept. This settles the design's Checks line ("at a whole multiple") in favour of its Sizes section: the tests pin the exact size. Palette sprites draw exactly as today.
- Size targets (fighter heights): soldiers L1 / L2 / L3 = 1.0 / 1.1 / 1.2. Monsters Lv4…Lv8 (`config % 5` = 0…4) = 1.00 / 1.08 / 1.16 / 1.24 / 1.32. Giants 2.6, capped by the stats bar, by the lane's right half and by their labels' room beside them (as today); the 2.0 floor wins over every cap, and the lane grows (in `computeLayout`) so that 2.0 always fits under the stats bar. Chests are 16 art px wide. A symbol fills today's 16×16 reel cell.
- Width cap: a monster wider than `floor(L.laneW / 2)` is scaled down to that width. A monster or giant is shifted left so its right edge stays inside the lane.
- Facing: soldiers face right, monsters and giants face left. A picture is mirrored only when its manifest `facing` is the wrong way, and a `front` picture is never mirrored. Symbols and chests are never mirrored. The FX already go by lane side and are not touched.
- Monster pictures: tier 1 Slime, 2 Skeleton, 3 Zombie, 4 Demon, 5 Death Knight; `config % 5` 0…4 → Lv4…Lv8; Lv1–3 unused. Boss tier 1…3 → `boss-1`…`boss-3`.
- Player- and admin-facing text says "Armored Giant" / "Giant" wherever it said "Undead Lord" / "Lord" (`src/strings.js`, `src/game.js`'s paytable rows, `src/admin-model.js`, `src/admin.js`, README prose, GLOSSARY.md). Code identifiers (`boss`, `lord*`, `drawLord`, `bossHit`, the `S.undeadLord` / `S.lord*` keys, rules keys, event names), server code and code comments stay.
- No change to the engine, the odds, the RTP, the server, the API or the backgrounds.
- Code style: semicolons in `src/` and `tools/`, none in `tests/`. A test imports a JS module under `// @ts-expect-error plain JS module without types`. Tests read JSON with `readFileSync` (as `tests/legion-rules.test.ts` does).
- All suites keep passing: `npx vitest run`, `npx tsc --noEmit`, `source tools/env.sh && node tools/legion-test.mjs <base>`, `node tools/admin-test.mjs <base>`, `node tools/perf-check.mjs <base>` (median frame ≤ 33 ms), and `npm run build && node tools/e2e-test.mjs`.
- Browser tools: start your own dev server with `npx vite --port 5181 --strictPort &` (add `--bypass-lock` if Vite refuses to start beside another dev server), note its PID, pass `http://localhost:5181`, and stop it with `kill <PID>`. Never use `pkill` / `killall`; ports 5174–5178 are the user's.
- Commits: one per task, on master. Every message ends with the two lines `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>` and `Claude-Session: https://claude.ai/code/session_01JC6A2yEGDDX67bU3SutWNn`. Stage exact paths (never `git add -A`, `-a` or `.`). Never commit `shots/*.png` or the contact sheet; leave the already-dirty `shots/*.png` alone. Never amend, never push (the controller pushes at the end with the owner's OK).

## Review Focus

1. **A picture that fails to load, or a page drawn before the preload ends.** Boot goes on and the scene draws everything else without throwing. (Task 2: `loadArt` reports the failure, and the sprite draws nothing.)
2. **Odd or old data:** a soldier without `level`, or a monster without an integer `config` (the V6.1 replay fixture, `?scene=` samples). Also a negative config, and a boss state with `featureTier` 0. Each gets a fallback picture (L1, Lv4, giant 1) and a line without "Lv". (Tasks 3, 4, 6.)
3. **320×568, Knight L3 against Death Knight Lv8.** Both stay inside the lane and apart at rest, each one's labels in its own half, labels over the art. (Task 3.)
4. **320×568 Boss fight, giant 3 at its floor (26,090 HP).** The Giant's name and HP sit between the soldier's art and the giant, inside the lane. (Task 4: the labels' font steps down until they fit.)
5. **Flashes on a mirrored image sprite.** A hit's white, a crit's gold or a heal's green silhouette follows the picture's alpha exactly. It is mirrored with the picture and painted once per tint (long rounds stay inside the perf budget). (Task 2.)

## Files

| file | responsibility |
|---|---|
| `tools/art-pipeline.mjs` (new) | pure pixel maths on RGBA arrays: crop, alpha mask, backdrop flood fill, main component, block size, downscale, trim |
| `tools/import-art.mjs` (new) | the drop → sprite table (sources, facing, per-picture overrides); Chromium decode/encode; writes `src/art/`; the contact sheet |
| `src/art/*.png`, `src/art/manifest.json` (new, generated) | the 43 sprites and, per name, `{ w, h, cols, top, feet, facing, block, src }` |
| `src/sprites.js` | palette sprites (fewer) and image sprites: `loadArt`, `hasSprite`, `spriteInfo`, `drawSprite`, `drawInBox`, the tint cache |
| `src/assets.js` | roles → names: `soldiers[type][level-1]`, `monsters[tier-1][config%5]`, `boss[tier-1]`, chests, symbols |
| `src/scene.js` | sizes, the feet-anchored box helper, the giant's box, the chest's box and opening, the reels' symbols, head room |
| `src/main.js` | awaits `loadArt()` before any scene; the test hook `draw(state, beat, t)` |
| `src/strings.js`, `src/game.js`, `src/admin-model.js`, `src/admin.js` | names and the rename |
| `tests/art-stub.ts` (new) | `stubImages()` and `readManifest()` for the tests |

---

### Task 1: The import tool, the committed sprites and their manifest

**Files:**
- Create: `tools/art-pipeline.mjs`, `tools/import-art.mjs`, `src/art/*.png` (43), `src/art/manifest.json`
- Test: `tests/art-pipeline.test.ts`, `tests/art-manifest.test.ts`

**Interfaces:**
- Produces, in `tools/art-pipeline.mjs` (pure; an image is `{ w, h, data: Uint8ClampedArray }` RGBA, a mask is a `Uint8Array(w·h)` of 0/1):
  - `crop(img, [x0, y0, x1, y1]): img` (source px, x1 / y1 exclusive)
  - `alphaMask(img, threshold = 128): mask`
  - `cutBackdrop(img, { tol = 28, step = 8, shadow = null }): mask`. Samples the border every `step` px, then flood-fills (4-connected) from every border pixel through pixels within `tol` (largest channel difference) of any sample. With `shadow: { minLum }` it also floods pixels whose luminance (0.299r + 0.587g + 0.114b) lies between `minLum` and the samples' highest and whose chroma (max − min channel) is ≤ 24. That takes the soft floor shadow but not the near-black outline. Returns 1 for what is kept.
  - `keepMain(mask, w, h): mask`. Finds the 8-connected components and clears every one that touches the image border, except the largest. Neighbour fragments and divider lines go; detached flames stay.
  - `blockSize(img, mask, { min = 3, max = 64 }): { size, x0, y0, score }`
  - `downscale(img, mask, { size, x0, y0 }): img`. `size` may be fractional (the `rows` fallback). A block is transparent when under 50 % of its pixels are opaque. Otherwise it takes its most common colour, voted in 5-bit-per-channel buckets and output as the winning bucket's most frequent exact colour (never an average). Alpha 255.
  - `trim(img): { img, cols: [a, b], top, feet }`. Trims to the opaque bounds, so `cols` = [0, w − 1], `top` = 0 and `feet` = h − 1: the feet are on the bottom row.
- Produces `src/art/manifest.json`: `{ [name]: { w, h, cols: [a, b], top, feet, facing: 'right' | 'left' | 'front', block, src } }`, keys sorted, 2-space JSON. The 43 names:
  - `soldier-<infantry|heavyArmour|knight>-<1|2|3>`
  - `monster-<1…5>-<4…8>`
  - `boss-<1|2|3>`
  - `chest-<heal|gold|feature>`
  - `sym-<infantry|heavyArmour|knight>`

**`blockSize` (the signature does not fix it):** collect runs along every row and every column of the opaque mask. A run is
a maximal stretch whose colours stay within 12 (largest channel difference) of its first pixel; keep runs ≥ `min`. For each
size in `min…max`, `score = Σ len · (1 − 2·|len/size − round(len/size)|) / Σ len` over runs with `round(len/size) ≥ 1`. Take
the best size, breaking ties toward the larger one (multiples of the true size score as well as the true size).
`x0` / `y0` = the most common `start mod size` over row runs / column runs.

**The tool's table** (`tools/import-art.mjs`), one entry per name: `{ name, src, kind: 'opaque' | 'alpha', facing, inset?,
crop?, tol?, shadow?, rows? }`. `inset` is the fraction cut off each side before anything else. `crop` is a source-px
rectangle for a picture that `keepMain` can't clean. `rows` is the fallback pixel height for a picture with no consistent
grid. Sources and starting values:

| names | source (under `.orca/drops/`) | kind, starting values |
|---|---|---|
| `soldier-<t>-<L>` | `Soldiers_Pixel_9_HD/{Infantry,Heavy_Armour,Knight}_Level_<L>.png` | opaque, `inset: 0.03` (the rounded square's rim), facing `right` |
| `monster-<T>-<lv>` | `Undead_Legion_Monsters_Lv1-8/<F>/<F>_Lv0<lv>.png`, F by tier: `Slime`, `Skeleton`, `Zombie`, `Demon`, `Death_Knight` | opaque, `shadow` on; facing Slime `front`, Skeleton `left`, Zombie `front`, Demon `front`, Death Knight `left` |
| `boss-<T>` | `Undead_Legion_Armored_Giant_Bosses_Transparent/Armored_Giant_Bosses_Transparent/Armored_Giant_Boss_<T>_Transparent.png` | alpha, `front` |
| `chest-heal` / `-gold` / `-feature` | `Chest_Symbols_Pixel_Set/Chest_Symbols_Pixel_Set/{Green,Golden,Legendary_Purple}_Chest.png` | alpha, `front` |
| `sym-infantry` / `-heavyArmour` / `-knight` | `Slot_Symbols_Pixel_Set/Slot_Symbols_Pixel_Set/{Soldier_Sword,Heavy_Shield,Knight_Horse_Head}.png` | alpha, `front` |

These facings are first guesses from the collection sheet; confirm each by eye on the contact sheet. Measured alpha bounds
(for orientation): the giants are about 1.23 wide per 1 tall, the chests 1.16–1.30, the soldiers 0.66–1.04. The Lv8 slices
carry neighbour fragments and a divider line (Death Knight Lv8 is the worst).

The pipeline per picture: `crop`/`inset`; mask (`alphaMask`, or `cutBackdrop`); `keepMain`; `blockSize` (or `rows`);
`downscale`; `trim`. Pixels go between Node and the page as base64. The contact sheet shows, for every sprite: its source,
the sprite at 4× nearest-neighbour on a checkerboard (halos show), the sprite as the game will face it, and its name,
w×h, block and facing. It is written to `--sheet <path>` (default `os.tmpdir()/undead-legion-art-contact.png`) and its path
is printed.
Usage: `source tools/env.sh && node tools/import-art.mjs [--only name,…] [--sheet path]`.

- [ ] **Step 1: Write the failing pipeline tests** (`tests/art-pipeline.test.ts`; small synthetic images built in the file)

```ts
const BACK = [26, 20, 32, 255], INK = [5, 3, 8, 255], RED = [200, 40, 50, 255], SHADE = [14, 10, 18, 255]
it('cutBackdrop clears the backdrop from the border in, never the dark outline or a backdrop-coloured hole inside', () => {
  // 40×40 BACK; a 20×20 RED body at (10, 10) with an INK outline; one BACK pixel at (20, 20) enclosed by the body
  const mask = cutBackdrop(m, { tol: 28 })
  expect([mask[0], mask[5 * 40 + 5]]).toEqual([0, 0])
  expect(mask[10 * 40 + 10]).toBe(1) // the outline
  expect(mask[20 * 40 + 20]).toBe(1) // the enclosed hole stays
})
it('cutBackdrop with shadow floods the floor shadow but stops at the near-black outline', () => {
  // as above, plus SHADE in rows 30..33, columns 8..32 (14 from BACK: over tol 12; luminance 12.1, chroma 8)
  const mask = cutBackdrop(m, { tol: 12, shadow: { minLum: 9 } })
  expect(mask[31 * 40 + 20]).toBe(0)
  expect(mask[29 * 40 + 20]).toBe(1) // INK, luminance 4.2
})
it('keepMain drops a fragment touching the border, keeps the body and a detached flame', () => {
  // 30×20: body x 10..19 y 5..17; a neighbour's wing x 0..2 y 3..7; a flame x 22..23 y 2..3
  const out = keepMain(mask, 30, 20)
  expect([out[5 * 30 + 1], out[10 * 30 + 15], out[3 * 30 + 22]]).toEqual([0, 1, 1])
})
it('blockSize finds the grid of an upscaled, slightly blurred picture; downscale and trim give the picture back', () => {
  // `small`: 12×10, four colours at least 40 apart, from a seeded LCG; `big`: small ×8 from (3, 5) on BACK; `soft`: a 3×3 box blur of big
  // `inside`: 1 over the 96×80 picture rectangle only
  expect(blockSize(soft, inside)).toMatchObject({ size: 8, x0: 3, y0: 5 })
  const t = trim(downscale(soft, inside, { size: 8, x0: 3, y0: 5 }))
  expect([t.img.w, t.img.h, t.top, t.feet, t.cols]).toEqual([12, 10, 0, 9, [0, 11]])
  expect([...t.img.data]).toEqual([...small.data])
})
it('downscale: a block under half opaque is transparent; alphaMask thresholds at 128', () => {
  // an 8×8 block 27 of 64 opaque → alpha 0; 32 of 64 → alpha 255
  expect([...alphaMask({ w: 2, h: 1, data: new Uint8ClampedArray([0, 0, 0, 127, 0, 0, 0, 128]) })]).toEqual([0, 1])
})
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/art-pipeline.test.ts`. Expected: FAIL (`tools/art-pipeline.mjs` not found).
- [ ] **Step 3: Implement `tools/art-pipeline.mjs`** with the signatures above.
- [ ] **Step 4: Run them to see them pass.** Run `npx vitest run tests/art-pipeline.test.ts`. Expected: PASS.
- [ ] **Step 5: Write `tools/import-art.mjs`, run it, and tune the table by eye.** Open the contact sheet and adjust `tol`, `shadow.minLum`, `inset`, `crop`, `rows` and `facing` per picture until every sprite reads as the owner's drawing: no rim, halo or backdrop left, no neighbour fragment, no eaten outline, flames kept, feet on the bottom row, and its `facing` entry the way the picture really looks. Expect soldiers about 30–40 rows. Knight Level 3 and Demon Lv8 may need `rows`.
- [ ] **Step 6: Check that a rerun is byte-identical.** Run `a=$(mktemp) && sha256sum src/art/* > $a && node tools/import-art.mjs && sha256sum src/art/* | diff $a -`. Expected: no output.
- [ ] **Step 7: Write the manifest test** (`tests/art-manifest.test.ts`) and run it with `npx vitest run tests/art-manifest.test.ts`. Expected: PASS.

```ts
it('has exactly the 43 sprites, each a small RGBA PNG of its manifest size', () => {
  expect(Object.keys(manifest).sort()).toEqual([...NAMES].sort()) // the 43 names above
  for (const [name, m] of Object.entries(manifest)) {
    const png = readFileSync(new URL(`../src/art/${name}.png`, import.meta.url))
    expect([png.readUInt32BE(16), png.readUInt32BE(20), png[25]], name).toEqual([m.w, m.h, 6])
    expect(['right', 'left', 'front'], name).toContain(m.facing)
    expect([m.cols, m.top, m.feet], name).toEqual([[0, m.w - 1], 0, m.h - 1])
    expect(m.h, name).toBeGreaterThanOrEqual(12); expect(m.h, name).toBeLessThanOrEqual(160)
    expect(png.length, name).toBeLessThanOrEqual(24 * 1024)
  }
})
```

- [ ] **Step 8: Report the contact sheet's path** to the controller, for a look before the art goes into the game.
- [ ] **Step 9: Commit.** Run `git add tools/art-pipeline.mjs tools/import-art.mjs src/art/*.png src/art/manifest.json tests/art-pipeline.test.ts tests/art-manifest.test.ts` (the contact sheet stays out). Message: `Art import: the owner's sprites cut from their backdrops, gridded, committed small with a manifest`

---

### Task 2: Image sprites behind the same drawing helpers (no visible change yet)

**Files:**
- Modify: `src/sprites.js` (`loadArt`, `hasSprite`, `spriteInfo`, `drawSprite`, the tint cache, `drawInBox`)
- Modify: `src/scene.js` (`spriteTop` / `spriteCols` read `spriteInfo`; nothing else)
- Modify: `src/main.js` (`boot()` begins with `await loadArt()`, before any scene, the `?scene=` showcase included)
- Create: `tests/art-stub.ts`
- Test: `tests/sprites.test.ts`, `tests/scene.test.ts` (its `beforeAll` awaits `loadArt({ image: stubImages() })`)

**Interfaces:**
- Consumes: `src/art/manifest.json` and the PNGs (Task 1)
- Produces (`src/sprites.js`):
  - The registry holds `MANIFEST`'s entries from import time, so sizes and boxes (`spriteInfo`, `layout()`) work before any image loads, in tests that never load art too.
  - `loadArt({ image = () => new Image(), manifest = MANIFEST } = {}): Promise<{ loaded: string[], failed: string[] }>`. Attaches the images. With another `manifest` (a test's fixture) it also replaces the registry's entries. It always clears the image tint cache. For each name it sets `img.src = new URL(\`./art/${name}.png\`, import.meta.url).href` and resolves once every image has fired `onload` or `onerror`. A failure is logged once with `console.error`, and that sprite then draws nothing. `MANIFEST` is `import MANIFEST from './art/manifest.json'` (as `src/admin.js` imports JSON).
  - `hasSprite(name): boolean`: true for a palette sprite or a name in the current manifest (still own properties only).
  - `spriteInfo(name): { w, h, res, cols: [a, b], top, feet, facing, image: boolean } | null`, in the sprite's own pixels. A palette sprite: `res` as today, `cols` / `top` / `feet` from its rows, `facing: 'right'`, cached. An image sprite: read from the current manifest every call (a test may swap it), `res: 1`.
  - `drawSprite(ctx, name, x, y, scale, { flip, flash, alpha, tint, size })`. New option `size: [w, h]` (whole device px): when given, it is the drawn size. Otherwise an image sprite draws `info.w·scale × info.h·scale` (scale = device px per image px). An image sprite always draws with `imageSmoothingEnabled = false`, at any scale. A flash lays a silhouette painted once per (name, tint): the image drawn into a canvas, then `globalCompositeOperation = 'source-in'` and `fillRect` in the tint. It is drawn under the same transform, so it is mirrored with the picture.
  - `drawInBox(ctx, name, x, y, size, opts)`: the sprite fitted (aspect kept) and centred in the `size × size` square at (x, y), drawn at whole device px (`Math.round(info.w·k)` × `Math.round(info.h·k)`, `k = size / max(w, h)`). A 16×16 palette sprite draws exactly as `drawSprite(ctx, name, x, y, size / 16, opts)`.
- Produces (`tests/art-stub.ts`): `stubImages(fail: string[] = []): () => object`, a factory of objects whose `src` setter fires `onerror` (when the src contains one of `fail`) or else `onload` on a microtask, keeping `src` readable. Also `readManifest(): Record<string, Entry>` (via `readFileSync`).

`rowSpans` stays palette-only: only the coffin uses it, and the coffin keeps its palette art.

- [ ] **Step 1: Write the failing tests** (`tests/sprites.test.ts`, with a recording fake `ctx` and `document.createElement`, as the existing flash test builds)

```ts
it('loadArt loads every picture; one that fails is reported and draws nothing', async () => {
  const r = await loadArt({ image: stubImages(['monster-3-6']) })
  expect(r.failed).toEqual(['monster-3-6'])
  expect(r.loaded).toHaveLength(Object.keys(readManifest()).length - 1)
  drawSprite(ctx, 'monster-3-6', 0, 0, 2)
  expect(drawn).toHaveLength(0)
  await loadArt({ image: stubImages() })
})
it('an image sprite is drawn at the exact scale with smoothing off, also at a scale that is not whole', () => {
  const m = readManifest()['soldier-knight-3']
  drawSprite(ctx, 'soldier-knight-3', 10.4, 20.6, 2.5)
  expect(ctx.imageSmoothingEnabled).toBe(false)
  expect(translates[0]).toEqual([10, 21])
  expect(drawn[0].args.slice(1)).toEqual([0, 0, m.w * 2.5, m.h * 2.5])
  expect(drawn[0].img.src).toMatch(/\/soldier-knight-3\.png$/)
})
it('spriteInfo reads a palette sprite and an image sprite alike; hasSprite knows both', () => {
  expect(spriteInfo('coffin')).toMatchObject({ w: 16, h: 24, res: 1, facing: 'right', image: false })
  const { w, h, cols, top, feet, facing } = readManifest()['boss-1']
  expect(spriteInfo('boss-1')).toEqual({ w, h, cols, top, feet, facing, res: 1, image: true })
  expect([hasSprite('boss-1'), hasSprite('toString'), spriteInfo('nope')]).toEqual([true, false, null])
})
it('a flash on a mirrored image sprite is its alpha silhouette in the tint, painted once per tint', () => {
  drawSprite(ctx, 'monster-5-8', 0, 0, 3, { flip: true, flash: 1, tint: '#FFD34D' })
  // the second drawImage is a canvas whose context drew the image, then '=globalCompositeOperation' 'source-in',
  // '=fillStyle' '#ffd34d', fillRect(0, 0, w, h); both drawImages come after the same scale(-1, 1)
  drawSprite(ctx, 'monster-5-8', 0, 0, 3, { flip: true, flash: 1, tint: '#ffd34d' }) // no new canvas
})
it('drawSprite with size draws exactly that many device px', () => {
  drawSprite(ctx, 'boss-2', 0, 0, 1.37, { size: [101, 83] })
  expect(drawn[0].args.slice(3)).toEqual([101, 83])
})
it('drawInBox fits a picture in its square, centred, in whole px; a 16×16 palette sprite draws as drawSprite at size / 16', () => {
  const m = readManifest()['sym-knight']; const k = 48 / Math.max(m.w, m.h)
  const w = Math.round(m.w * k), h = Math.round(m.h * k)
  drawInBox(ctx, 'sym-knight', 100, 200, 48)
  expect(drawn[0].args.slice(3)).toEqual([w, h])
  expect(translates[0]).toEqual([Math.round(100 + (48 - w) / 2), Math.round(200 + (48 - h) / 2)])
})
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/sprites.test.ts`. Expected: FAIL (`loadArt` is not exported).
- [ ] **Step 3: Implement** the `src/sprites.js` interface. Point `spriteTop` / `spriteCols` in `src/scene.js` at `spriteInfo`. Make `boot()` in `src/main.js` start with `await loadArt();`. Add the `beforeAll` in `tests/scene.test.ts`.
- [ ] **Step 4: Run the tests and the build.** Run `npx vitest run && npx tsc --noEmit && npm run build`. Expected: PASS, no scene test changed (ASSETS is untouched), and `dist/assets/` holds the 43 hashed PNGs (the `new URL` template is turned into assets only by the build).
- [ ] **Step 5: Check the browser.** On your own dev server, open `http://localhost:5181/?mode=local`. Expected: the game looks as before, the console is clean, and the network shows the 43 PNGs loaded.
- [ ] **Step 6: Commit.** Run `git add src/sprites.js src/scene.js src/main.js tests/art-stub.ts tests/sprites.test.ts tests/scene.test.ts`. Message: `Image sprites: preloaded from the manifest, drawn at an exact scale with smoothing off, flashed from their alpha`

---

### Task 3: Soldiers by level, monsters by tier and config

**Files:**
- Modify: `src/assets.js` (`soldiers`, `monsters`)
- Modify: `src/scene.js` (sizes, `artAt`, every fighter call site, `computeLayout`'s head room, `labelsTopOf`, `rewardAt`)
- Modify: `src/sprites.js` (delete the palette `infantry`, `heavyArmour`, `knight`, `skeletonSoldier`, `rottingCorpse`, `ghoul`, `deathKnight`, `lichKing`)
- Test: `tests/scene.test.ts`, `tests/sprites.test.ts`

**Interfaces:**
- Consumes: `spriteInfo`, `drawSprite`, `loadArt`, `stubImages`, `readManifest` (Task 2); the names (Task 1)
- Produces:
  - `ASSETS.soldiers = [[soldier-infantry-1, -2, -3], [soldier-heavyArmour-…], [soldier-knight-…]]` (strings) and `ASSETS.monsters = [[monster-1-4 … monster-1-8], …, [monster-5-4 … monster-5-8]]`
  - `src/scene.js` module constants: `SOLDIER_H = [1.0, 1.1, 1.2]`, `MONSTER_H = [1.00, 1.08, 1.16, 1.24, 1.32]`, and `TALLEST = 32` (`Math.ceil(1.32 × FIGHTER)`)
  - In `createScene`: `artAt(name, f, face, at, { maxW = Infinity, maxRight = Infinity } = {}): { x, y, k, flip, left, right, top, feet, w, h } | null`, in device px. `feet = at.y + FIGHTER·L.s`, centred on `at.x + FIGHTER·L.s/2`. For an image, `h = Math.round(f·FIGHTER·L.s)` and `w = Math.round(info.w·h / info.h)`. When `w > maxW`, then `w = maxW` and `h = Math.round(info.h·maxW / info.w)`. In both cases `k = h / info.h`. For a palette sprite, `k = L.s / info.res`, with `w` and `h` its natural size. x and y are whole px, with `x = min(x, maxRight − w)`. The fighter is drawn with `drawSprite(…, box.k, { size: [box.w, box.h], flip: box.flip, … })`. `flip = info.facing !== 'front' && info.facing !== face`, and `left` / `right` / `top` come from `cols` / `top`, mirrored when flipped. Returns null for an unknown name.
  - `soldierArt(sol, at)` = `artAt(name, SOLDIER_H[level − 1], 'right', at)`, where a level not in 1…3 → 1. `monsterArt(m, at)` = `artAt(name, MONSTER_H[i], 'left', at, { maxW: floor(L.laneW / 2), maxRight: L.laneX + L.laneW })`, where `i = ((config % 5) + 5) % 5`, or 0 when `config` is not an integer.
  - Test helper (`tests/scene.test.ts`): `artDraws(calls, name): { x, y, w, h, flip }[]`, the drawImage calls of the stub image whose src ends in `/${name}.png`, placed by the `translate` (and `scale(-1, 1)`) `drawSprite` makes before it (a frame at rest: no shake, no pose)

**Every call site that assumes a 24 px fighter moves to the box:**
- the `rise` clips and offsets in `drawSoldier` / `drawMonster`: `(1 − rise)·box.h`
- `posed()`'s box
- `drawLabels`: centred on the art's centre, standing on `box.top` instead of `at.y + top(name)·s`
- the queue's "?"
- `multPopups` beside the soldier
- the `bodyGlow` centres: `(box.top + box.feet) / 2`
- `body()`, `numberAt()` and `stood()` in the hit marks
- the bone shards' start
- the reach maths: `solBox` / `monBox` become the boxes
- `labelsTopOf` uses `TALLEST`
- `rewardAt` stands over `TALLEST`, not `FIGHTER`

`computeLayout`'s `laneH` becomes `Math.max(labelsH(s) + TALLEST·s, 2·FIGHTER·s + Math.max(2, Math.round(font(s)·0.15))) +
8·s + below(s)`. Today's `labelsH(s) + (FIGHTER + PLATFORM_H + 4)·s + below(s)` keeps `labelsH + 28·s` of head room over
the feet, so this adds 4 art px. Measured on the three test canvases at DPR 1–3, it leaves `s`, `rs` and `crestS` exactly
as they are, and the test pins that. Reserving 8 more art px instead (`TALLEST` in place of `FIGHTER` in today's formula)
shrinks the lane at 320×397, so don't.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`; `L390 = computeLayout(390, 673, 1, 40)`, `feet = L.py + 2 * L.s`)

```ts
const TYPES = ['infantry', 'heavyArmour', 'knight']
it('each soldier level is its own picture, 1.0 / 1.1 / 1.2 fighter heights, feet on its platform, facing right', () => {
  for (const type of [0, 1, 2]) for (const level of [1, 2, 3]) {
    const name = `soldier-${TYPES[type]}-${level}`
    const [d] = artDraws(callsAt({ ...initialState(), soldier: { id: 1, type, level, hp: 100, atk: 60, hpMult: 100, atkMult: 100 } }, null, 0), name)
    expect(d.h, name).toBe(Math.round([1, 1.1, 1.2][level - 1] * 24 * L390.s))
    expect(d.y + d.h, name).toBe(L390.py + 2 * L390.s)
    expect(d.flip, name).toBe(readManifest()[name].facing === 'left')
  }
})
it('a monster is its tier\'s family at Lv4 + config % 5, 1.00 → 1.32 fighter heights, a front picture never mirrored', () => {
  for (const [tier, config, lv, f] of [[3, 12, 6, 1.16], [5, 24, 8, 1.32], [1, 0, 4, 1]]) {
    const name = `monster-${tier}-${lv}`
    const [d] = artDraws(callsAt({ ...initialState(), monster: { tier, config, hp: 9, maxHp: 9, pay: 100 } }, null, 0), name)
    expect(d.h, name).toBe(Math.round(f * 24 * L390.s))
    expect(d.flip, name).toBe(readManifest()[name].facing === 'right')
  }
})
it('fallbacks: no level is L1, no integer config is Lv4, a bad tier or type draws no fighter and does not throw', () => {
  const sol = { id: 1, type: 1, hp: 100, atk: 60, hpMult: 100, atkMult: 100 }
  expect(artDraws(callsAt({ ...initialState(), soldier: sol }, null, 0), 'soldier-heavyArmour-1')).toHaveLength(1)
  for (const config of [undefined, 1.5]) expect(artDraws(callsAt({ ...initialState(), monster: { tier: 4, config, hp: 9, maxHp: 9, pay: 100 } }, null, 0), 'monster-4-4')).toHaveLength(1)
  expect(artDraws(callsAt({ ...initialState(), monster: { tier: 2, config: -1, hp: 9, maxHp: 9, pay: 100 } }, null, 0), 'monster-2-8')).toHaveLength(1)
  const bad = { ...initialState(), soldier: { ...sol, type: 7 }, monster: { tier: 9, config: 0, hp: 9, maxHp: 9, pay: 100 } }
  expect(() => callsAt(bad, null, 0)).not.toThrow()
  expect(callsAt(bad, null, 0).filter(([k, a]) => k === 'drawImage' && /\/(soldier|monster)-/.test(String((a[0] as any)?.src)))).toHaveLength(0)
})
it('a monster wider than the lane\'s right half is scaled to it and kept inside the lane', async () => {
  const real = readManifest()
  await loadArt({ image: stubImages(), manifest: { ...real, 'monster-5-8': { ...real['monster-5-8'], w: 400, cols: [0, 399] } } })
  const [d] = artDraws(callsAt(st5x24, null, 0), 'monster-5-8')
  expect(d.w).toBeLessThanOrEqual(Math.floor(L390.laneW / 2)); expect(d.x + d.w).toBeLessThanOrEqual(L390.laneX + L390.laneW)
  await loadArt({ image: stubImages() })
})
it('the lane keeps head room for a Lv8 monster\'s labels and a 2.0 giant at every size', () => {
  for (const [w, h] of [[320, 397], [390, 673], [844, 293]]) for (const dpr of [1, 2, 3]) {
    const L = computeLayout(w * dpr, h * dpr, dpr, 40)
    const room = L.py + 2 * L.s - (L.laneTop + L.hudH)
    expect(room).toBeGreaterThanOrEqual(L.labelsH + 32 * L.s)
    expect(room).toBeGreaterThanOrEqual(48 * L.s + Math.max(2, Math.round(L.font * 0.15)))
  }
})
it('the head room changes no scale: s, rs and crestS are today\'s at every test size', () => {
  const today = { '320x397': [[2, 3, 2], [4, 6, 4], [6, 9, 6]], '390x673': [[2, 5, 5], [4, 7, 7], [7, 10, 10]], '844x293': [[3, 4, 4], [6, 8, 8], [9, 12, 12]] }
  for (const [size, rows] of Object.entries(today)) {
    const [w, h] = size.split('x').map(Number)
    rows.forEach((want, i) => { const L = computeLayout(w * (i + 1), h * (i + 1), i + 1, 40); expect([L.s, L.rs, L.crestS], `${size}@${i + 1}`).toEqual(want) })
  }
})
it('320×568: Knight L3 against Death Knight Lv8, inside the lane, apart at rest, labels over their art in their own halves', () => {
  // fakeCanvas(320, 397, calls, { em: 0.6 }); soldier { type: 2, level: 3 }, monster { tier: 5, config: 24 }
  // sol.x + sol.w < mon.x; mon.x + mon.w ≤ laneX + laneW; each type line's bottom ≤ its fighter's drawn top;
  // the soldier's line right of laneX and left of the lane's middle, the monster's right of the middle (lineExtent)
})
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/scene.test.ts`. Expected: FAIL (the palette fighters are drawn).
- [ ] **Step 3: Implement** the interfaces above, change ASSETS, and delete the eight palette fighters. In `tests/sprites.test.ts`, rewrite the roster tests for the new ASSETS: the name count, "fighters fill a 24×24 box", the old-names test, and the V7.2 names test. Switch the existing flash test's `'ghoul'` to `'coffin'`. Expect scene tests that pinned a 24 px fighter (label y, body centres, the `drawImage` counts near lines 1027 and 1334, layout numbers) to need their expectations derived from the box. Change only the expectations, never the behaviour they guard.
- [ ] **Step 4: Run the tests.** Run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Check the browser.** On your own dev server, look at a forced `counter` round (`node tools/force-round.mjs counter`) at 320×568 and 844×390. Expected: the owner's soldiers and monsters at their sizes, and the strike still meets the monster's art.
- [ ] **Step 6: Commit.** Run `git add src/assets.js src/scene.js src/sprites.js tests/scene.test.ts tests/sprites.test.ts`. Message: `Soldiers by level and monsters by tier and config: the owner's pictures at 1.0–1.2 and 1.00–1.32 fighter heights, facing their foe`

---

### Task 4: The three Armored Giants

**Files:**
- Modify: `src/assets.js` (`boss`)
- Modify: `src/scene.js` (`giantBoxOf` replaces `lordBoxOf` and `LORD`; `lordLabelsAt`, `drawLordLabels`, `drawLord`, `lordMist`, `fitLabels` and `layout()` take the tier; drop the unused `spriteCols` / `spriteTop`)
- Modify: `src/sprites.js` (delete the palette `undeadLord`)
- Test: `tests/scene.test.ts`, `tests/sprites.test.ts`

**Interfaces:**
- Consumes: `artAt`'s conventions, `SOLDIER_H` (Task 3); `spriteInfo`, `loadArt` (Task 2)
- Produces:
  - `ASSETS.boss = ['boss-1', 'boss-2', 'boss-3']`
  - module constants `GIANT_H = 2.6`, `GIANT_MIN = 2.0`; `giantBoxOf(L, tier, labelW = 0): { x, y, k, flip, left, right, top, feet, w, h }`, device px, defined below
  - in `createScene`: `giantTier(st, b)`, which is `b.tier` on a `boss` beat and otherwise `st.featureTier`, with anything not 1…3 → 1. `featureTier` is set at `enterFeature` and is the boss's tier on every beat that draws it, so `playback.js` needs no change.
  - `layout().lord`: the union of `giantBoxOf(L, t, 0)` for t = 1…3 (Skip keeps clear of the largest giant whatever the tier)

**The giant's box:**
- `feet = L.py + 2·L.s`.
- `labelW` is the Giant's widest label pill at the fight's max HP: the name or the HP line with its icon, plus both paddings.
- `roomL` is the right edge of the widest soldier picture at its level's size standing on platform 0 (from the manifest).
- The height is `H = max(round(GIANT_MIN·F·s), min(round(GIANT_H·F·s), byTop, byWidth, byLabels))`, where:
  - `byTop = feet − (L.laneTop + L.hudH + gap)`, with `gap = max(2, round(L.font·0.15))`
  - `byWidth = floor(L.laneW / 2)·info.h / info.w`
  - `byLabels` is the largest whole H whose box left (`x = min(centred on platform 4, L.laneX + L.laneW − w)`) is ≥ `roomL + labelW + 4·s`
- `w = Math.round(info.w·H / info.h)`, `k = H / info.h`, drawn with `size: [w, H]` (as `artAt`); never mirrored when `front`.
- When the floor wins and the labels still don't fit between `roomL` and the giant, `lordLabelsAt`'s font steps down a px at a time, to 9·dpr at least, until its widest pill fits.

Measured on the test canvases (320×397, 390×673 and 844×293 at DPR 1–3) with the real aspect (≈ 1.23), the labels' room
binds everywhere. The giants land at 2.00–2.03 fighter heights, with 320×397 at the floor, and 2.6 is reached on no phone
canvas. Putting the labels above the giant instead would give 1.3–1.7 at 320×397 and 844×293 (under the floor) and 2.4–2.6 at
390×673. So the labels stay beside it, as today. The design's caps allow this; report it with the shots.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`; `bossState(tier, soldier)` = feature world, `featureTier: tier`, a boss at `RULES.boss.hp[tier − 1]` full, and a soldier)

```ts
it('each boss tier is its own Armored Giant; a front picture is never mirrored; no featureTier is giant 1', () => {
  for (const tier of [1, 2, 3]) expect(artDraws(callsAt(bossState(tier), null, 0), `boss-${tier}`)).toHaveLength(1)
  expect(artDraws(callsAt({ ...bossState(2), featureTier: 0 }, null, 0), 'boss-1')).toHaveLength(1)
  const boss = { e: 'boss', tier: 3, hp: 26_090, counter: 500 }
  expect(artDraws(callsAt({ ...bossState(1), boss: null }, boss, 0.6 * beatMs(boss)), 'boss-3')).toHaveLength(1)
})
it('a giant is 2.6 fighter heights where nothing caps it, the floor 2.0 wins over the width and label caps, and every real giant is within', async () => {
  const real = readManifest()
  const fake = (w: number, h: number) => ({ ...real['boss-1'], w, h, cols: [0, w - 1], feet: h - 1 })
  await loadArt({ image: stubImages(), manifest: { ...real, 'boss-1': fake(40, 100) } })
  expect(artDraws(callsAt(bossState(1), null, 0), 'boss-1')[0].h).toBe(Math.round(2.6 * 24 * L390.s))
  await loadArt({ image: stubImages(), manifest: { ...real, 'boss-1': fake(400, 100) } })
  expect(artDraws(callsAt(bossState(1), null, 0), 'boss-1')[0].h).toBe(Math.round(2.0 * 24 * L390.s))
  await loadArt({ image: stubImages() })
  // for 320×397, 390×673, 844×293 at DPR 1–3 and tiers 1–3: round(2.0·24·s) ≤ h ≤ round(2.6·24·s),
  // y ≥ laneTop + hudH, x + w ≤ laneX + laneW
})
it('320×568, giant 3 at 26,090 HP: the Giant\'s name and HP lie between the soldier\'s art and the giant, inside the lane', () => {
  // fakeCanvas(320, 397, calls, { em: 0.6 }), soldier knight L3; for S.undeadLord and S.lordHp(26_090, 26_090):
  // lineExtent ⊂ [sol.x + sol.w, giant.x]
})
it('layout().lord covers every tier\'s giant', () => { /* each tier's drawn box at 390×673 lies inside lay.lord (CSS px) */ })
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/scene.test.ts`. Expected: FAIL (the palette Lord is drawn).
- [ ] **Step 3: Implement.** In `tests/sprites.test.ts`, replace "draws the Undead Lord at least twice a monster's height" with: `ASSETS.boss` names three manifest giants, each taller than any monster picture. Expect the label-extent tests around the Lord, and the 320×568 Skip-corner test, to need expectations taken from the giant's box.
- [ ] **Step 4: Run the tests.** Run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** Run `git add src/assets.js src/scene.js src/sprites.js tests/scene.test.ts tests/sprites.test.ts`. Message: `The three Armored Giants by boss tier: 2.6 fighter heights where the window and their labels allow, never under 2.0`

---

### Task 5: The chests and the three soldier reel symbols

**Files:**
- Modify: `src/assets.js` (`chests`, `symbols[0..2]`)
- Modify: `src/scene.js` (`chestSize`, `chestAt`, `chestDrop`'s draws, `drawChest`, `drawReels`; delete `LID_ROWS`, `CHEST_OPEN`)
- Modify: `src/sprites.js` (delete the palette `chestGreen`, `chestGold`, `chestPurple`, `symInfantry`, `symHeavyArmour`, `symKnight`)
- Test: `tests/scene.test.ts`, `tests/sprites.test.ts`

**Interfaces:**
- Consumes: `drawInBox`, `spriteInfo` (Task 2)
- Produces:
  - `ASSETS.chests = { heal: 'chest-heal', gold: 'chest-gold', feature: 'chest-feature' }`
  - `ASSETS.symbols = ['sym-infantry', 'sym-heavyArmour', 'sym-knight', 'symCrystal', 'symSkull', 'symTombstone']`
  - `chestSize(kind): { w, h, k }`, where `w = CHEST·L.s` (CHEST = 16), `h = Math.round(info.h·w / info.w)` and `k = w / info.w`; every chest draw passes `size`
  - `chestAt(kind)`: its top-left, centred on platform 2 with its feet at `L.py + 2·L.s`
  - `drawChest(kind, t, at)`: same signature, new look:
    - **the pop:** drawn at `size: [Math.round(w·p), Math.round(h·p)]` with its feet centre fixed (no `ctx.scale`, so the drawImage size shows it), where `p = 1 + 0.15·sin(π·t / 0.3)` for t < 0.3 and 1 after
    - **the halo:** `bodyGlow` at the chest's centre, radius 50·sp, in `CHEST_GLOW[kind]`, strength `0.8·sin(π·t / 0.3)` for t < 0.3, and 0 under reduced motion
    - **the beam:** today's beam, from t = 0 (strength `span(t, 0, 0.1)·(1 − span(t, 0.7, 1))`)
    - **the fade:** out over 0.86–1, as today
    - the popups, the heal's green flash and the gold roll keep their fractions
  - `chestDrop` draws the flying and landing chest at `chestSize(kind)` (centre `−w/2, −h/2`; feet `−w/2, −h`).
  - `drawReels`: every symbol through `drawInBox(ctx, name, ox + (x + 1)·r, oy + (… + 1)·r, 16·r, opts)`, the spinning blur included.
  - Test helper `chestDraws(state, beat, ms, opts)` matches the chest pictures by src (`/chest-…png`), not by a square size, and returns `{ x, y, w, h }`.

- [ ] **Step 1: Write the failing tests** (`tests/scene.test.ts`; `after` and `L` as in the existing chest tests)

```ts
it('a landed chest is its picture, 16 art px wide, resting on platform 2', () => {
  const m = readManifest()['chest-heal']
  const w = 16 * L.s, h = Math.round(m.h * w / m.w)
  expect(chestDraws(after, heal, 0)).toEqual([{ x: L.platforms[2] + 8 * L.s, y: L.py + 2 * L.s - h, w, h }])
})
it('the opening pops 1 → 1.15 → 1 over its first 30 % about its feet and glows in its colour; reduced motion keeps the pop, not the halo', () => {
  const at = (t: number, o = {}) => chestDraws(after, heal, t * beatMs(heal), o)[0]
  const W = 16 * L.s
  expect(at(0).w).toBe(W); expect(at(0.3).w).toBe(W); expect(at(0.6).w).toBe(W)
  expect(at(0.15).w).toBe(Math.round(W * 1.15))
  expect(Math.abs(at(0.15).y + at(0.15).h - (at(0).y + at(0).h))).toBeLessThanOrEqual(1)
  expect(at(0.15, { reducedMotion: true }).w).toBe(Math.round(W * 1.15))
  expect(fillStyles(after, heal, 0.15 * beatMs(heal))).toContain('#4CFF7A')
  // the halo (a bodyGlow gradient in #4CFF7A) is absent under reduced motion; the beam's rects stay
})
it('the reels show the owner\'s Infantry, Heavy Armour and Knight fitted to a cell; Crystal, Skull and Tombstone as before', () => {
  // reels [0, 1, 2, 3, 4, 5, 0, 1, 2] at L390: each sym-* draw has max(w, h) = 16·rs and is centred in its cell's 16·rs square;
  // a 16·rs × 16·rs palette canvas is drawn for each of 3, 4, 5
})
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/scene.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement**, and update `tests/sprites.test.ts`: the 16×16 test now covers only the palette symbols, and the chests and three symbols are manifest names. Expect the chest drop and flight tests (the `chestDraws` users, the one near line 1504) to keep their positions with the new sizes.
- [ ] **Step 4: Run the tests.** Run `npx vitest run && npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5: Commit.** Run `git add src/assets.js src/scene.js src/sprites.js tests/scene.test.ts tests/sprites.test.ts`. Message: `The owner's open chests, popping and glowing in their colour as they open, and the three soldier reel symbols`

---

### Task 6: Names: the five families with their level, and "Armored Giant"

**Files:**
- Modify: `src/strings.js`, `src/game.js` (`monsterRows`; drop `MONSTER_NAMES`, import `S`), `src/admin-model.js`, `src/admin.js` (the Boss & Legion hint), `README.md` (prose naming the Lord or the old monsters, including line 145's example), `GLOSSARY.md` (lines 24, 47–56, 79, 112), `tools/legion-test.mjs` (the V6.1 check near line 1191 builds its strings from `S`: `S.notReached` / `S.lordSurvives` prefixes)
- Test: `tests/game.test.ts`, `tests/scene.test.ts`, `tests/admin-model.test.ts`

**Interfaces:**
- Produces: `S.monsterName(tier, config): string`, e.g. "Zombie Lv6" (Lv = 4 + `((config % 5) + 5) % 5`), or "Zombie" when `config` is not an integer. `S.monsterLine(tier, config, pay)` = `` `${S.monsterName(tier, config)} · ${mult(pay)}` ``.

**The copy (exact):**

| key | new text |
|---|---|
| `S.monsters` | `['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death Knight']` |
| `S.undeadLord` | `'Armored Giant'` |
| `S.notReached(k, q)` | `The Giant was not reached · ${k} / ${q} kills` |
| `S.lordSurvives(hp, max)` | `Armored Giant survives · ${hp} / ${max} HP` |
| `S.lordFalls` | `'Armored Giant falls!'` |
| `S.clearPrize(p, t)` | `Clear Prize ${p} · Giant's Treasure ${t}` |
| `S.ptFeatureSection` | `'Feature Spin: Legion and Armored Giant'` |
| `S.ptBossCols` | `['Tier', 'Kills', 'Giant HP', 'Counter', 'Prize']` |
| `S.ptTreasure(t)` | `Giant's Treasure multiplies the Clear Prize: ${t}.` |
| `S.ptBossExtras(f)` | `A crit on the Giant does …` (the rest unchanged) |
| `S.ptRuleLines` | "the Undead Lord" → "the Armored Giant", "the Lord" → "the Giant", "Lord's Treasure" → "Giant's Treasure" (the line on reaching the Lord reads "the kills to reach the Giant, above") |
| paytable `monsterRows[i].name` | `S.monsterName(tier, i)`: 'Slime Lv4' … 'Death Knight Lv8' |
| admin labels | 'kills before the Armored Giant', 'Kills before the Giant', 'Armored Giant HP' (both), 'Armored Giant counter-attack', "Giant's Treasure n (×)" / "Giant's Treasure n chance", 'Crit on the Giant (× damage)', the `bossGeneral` row 'Armored Giant' |
| admin hint | "… Then the Armored Giant, its Clear Prize and Giant's Treasure, and Revival. …" |
| GLOSSARY | **Armored Giant** (code: `boss`, `lord`; _Avoid_: Undead Lord (its old name), Boss as a name). **Giant's Treasure**. The five families with their Chinese names from the collection sheet (史莱姆 Slime, 骷髅士兵 Skeleton, 丧尸 Zombie, 恶魔 Demon, 亡灵骑士 Death Knight) and "Lv4–Lv8 by config" |

- [ ] **Step 1: Write the failing tests**

```ts
it('names a monster by its family and art level', () => {
  expect(S.monsters).toEqual(['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death Knight'])
  expect(S.monsterLine(3, 12, 4_000)).toBe('Zombie Lv6 · 0.40×')
  expect(S.monsterLine(1, 4, 123_400)).toBe('Slime Lv8 · 12.34×')
  expect(S.monsterLine(2, 5, 10_100)).toBe('Skeleton Lv4 · 1.01×')
  expect(S.monsterLine(2, -1, 10_100)).toBe('Skeleton Lv8 · 1.01×')
  expect(S.monsterLine(2, undefined, 10_100)).toBe('Skeleton · 1.01×')
  expect(S.monsterLine(2, 1.5, 10_100)).toBe('Skeleton · 1.01×')
})
it('the paytable names its 25 monsters by family and level', () => {
  expect(p.monsterRows[0].name).toBe('Slime Lv4'); expect(p.monsterRows[24].name).toBe('Death Knight Lv8')
})
it('the boss is the Armored Giant in every banner and line', () => {
  expect(S.undeadLord).toBe('Armored Giant')
  expect(S.lordSurvives(3_210, 26_090)).toBe('Armored Giant survives · 3,210 / 26,090 HP')
  expect(S.lordFalls).toBe('Armored Giant falls!')
  expect(S.notReached(12, 35)).toBe('The Giant was not reached · 12 / 35 kills')
  expect(S.clearPrize(1_101 * PAY_UNIT, 200)).toBe("Clear Prize 1,101× · Giant's Treasure ×2")
})
it('no text a player or the admin reads says Lord', () => {
  // every string value of S, every function of S called with sample arguments (ptRuleLines with paytableRows(RULES).feature,
  // ptBossExtras, ptTreasure …), and every admin field's label / row / col and the admin hint: none matches /\bLord\b/
})
```

- [ ] **Step 2: Run them to see them fail.** Run `npx vitest run tests/game.test.ts tests/scene.test.ts tests/admin-model.test.ts`. Expected: FAIL.
- [ ] **Step 3: Implement the copy table.** Update the old expectations in `tests/game.test.ts` (lines 145–146, 196–200, 245) and `tests/scene.test.ts` (lines 321–325, 436–475, 675–678, and any 'Skeleton Soldier'). In `tools/legion-test.mjs`, replace the two hard-coded prefixes with the `S` strings' own prefixes.
- [ ] **Step 4: Run the tests.** Run `npx vitest run && npx tsc --noEmit`. Expected: PASS. Then run `grep -rn "Undead Lord\|Lord's\|the Lord" src/strings.js src/game.js src/admin-model.js src/admin.js README.md GLOSSARY.md`. Expected: no prose hit (code comments elsewhere may keep the old name). Then run `grep -rn "Skeleton Soldier\|Rotting Corpse\|Ghoul\|Lich King" src tests tools README.md GLOSSARY.md`. Expected: no hit.
- [ ] **Step 5: Commit.** Run `git add src/strings.js src/game.js src/admin-model.js src/admin.js README.md GLOSSARY.md tools/legion-test.mjs tests/game.test.ts tests/scene.test.ts tests/admin-model.test.ts`. Message: `Names: Slime, Skeleton, Zombie, Demon and Death Knight with their level, and the Armored Giant wherever the Undead Lord was`

---

### Task 7: Browser shots of the art, README, every suite

**Files:**
- Modify: `src/main.js` (test hook `draw(state, beat = null, t = 0)`, local mode only: draws any state as a frame, like `show`)
- Modify: `tools/legion-test.mjs` (an `art` group, its header comment)
- Modify: `README.md` (an "Art" paragraph; files table: `src/art/`, `tools/art-pipeline.mjs`, `tools/import-art.mjs`; Tools table: the import tool and legion-test's art shots)

**Interfaces:**
- Consumes: everything above; `RULES.boss.hp`; the `?mode=local` page and `window.__legion`, `window.__texts`

The art shots are taken at **deviceScaleFactor 3** (as a phone shows them; at DPR 1 a soldier is about 1.4 device px per
sprite px and looks uneven) at 390×844, 844×390 and 320×568. They are saved as `shots/art-<name>-<size>.png`, each drawn
with `__legion.draw(...)` after `window.__texts.clear()`. Every state shows the reels `[0, 1, 2, 0, 1, 2, 3, 4, 5]`.

| shot | state | the canvas shows |
|---|---|---|
| `tier<T>-lv4` (T = 1…5) | normal world; soldier type (T − 1) % 3, level 1; monster tier T, config (T − 1)·5 | `S.monsterLine(T, (T−1)·5, pay)` |
| `tier<T>-lv8` | the same with soldier level 3 and config (T − 1)·5 + 4 | `S.monsterLine(T, (T−1)·5 + 4, pay)` |
| `giant<T>` (T = 1…3) | feature world, `featureTier: T`, soldier knight L3, boss at half of `RULES.boss.hp[T − 1]` | `S.undeadLord`, `S.lordHp(hp, max)` |
| `chest-<kind>` | after a kill, the kind's chest beat (`dropped: true`) at t = 0.15 (the pop's peak) | — |

- [ ] **Step 1: Add the hook and the `art` group.**
- [ ] **Step 2: Run the whole verification** on your own dev server on 5181, stopped by PID afterwards:
  - `npx vitest run`
  - `npx tsc --noEmit`
  - `source tools/env.sh && node tools/legion-test.mjs http://localhost:5181`
  - `node tools/admin-test.mjs http://localhost:5181`
  - `node tools/perf-check.mjs http://localhost:5181`
  - `npm run build && node tools/e2e-test.mjs`

  Expected: every line PASS, perf medians ≤ 33 ms, the console clean.
- [ ] **Step 3: Look at every `shots/art-*.png`**, and at the existing boss and hit-feel shots, and fix what reads wrong: a halo or rim, a cropped or squashed picture, labels touching, a giant over the stats bar, a wrong facing. Fix it in the tool's table (rerun it, then the Task 1 tests) or in the scene, and rerun Step 2 after any change.
- [ ] **Step 4: Update README.md as listed under Files.** The "Art" paragraph covers the pipeline and its rerun command, the facing and override table, the size targets and caps, the preload, and that the drops are git-ignored.
- [ ] **Step 5: Commit.** Run `git add src/main.js tools/legion-test.mjs README.md` (the screenshots stay uncommitted). Message: `Browser shots of the owner's art at a phone's pixel ratio; README`
- [ ] **Step 6: Report** the shot paths (`shots/art-*.png`) and the giants' measured heights per size, for the owner to look at.
