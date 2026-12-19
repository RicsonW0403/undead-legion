// The canvas renderer: draws a SceneState, and the beat being played over it (render(state, beat, t, speed): `speed` is
// the one the beat plays at, beatSpeed: the button's for the battle's beats, 1 for every other; no beat's beat ms depend on it).
//
// SceneState = { world: 'normal'|'feature', reels: number[9] | null, featureReels: number[9] | null,
//   soldier: SoldierView | null, queue: SoldierView[], monster: { tier, hp, maxHp, pay, protected } | null,
//   kills: number, stage: number, streak: number, total, featureTier: 0|1|2|3, banner: string | null, paused: [],
//   boss: { hp, maxHp, counter } | null, legion: { count, strength } | null, coffins: number }
// kills and stage are the current world's; total is in pay units (10,000 to the bet). Any missing field takes its default
// (src/playback.js initialState), and anything that cannot be drawn (a symbol, soldier type or tier out of range)
// is left out rather than thrown on.
//
// Beats (src/player.js): `state` is the state before the beat's event is applied, `beat` the event, `t` 0..1. Each
// beat draws the change its event makes: reels spin and stop left to right, a soldier rises in its type's glow, a
// monster walks in, a kill fades with its reward, chests drop and open, the forest burns into hell, a fallen soldier
// collapses and the next steps forward, and the round ends on a total banner. A kill's first chest bursts out of the
// breaking monster in its colour and arcs with a trail to land where it stood; each further chest drops the same way at the
// head of its own beat (one at a time), and then opens. A hit or counter (the Lord's too) winds up, lunges in and lands
// at TL's contact: the hit-stop (a warp of the beat's clock, beatClock), the battle window's shake, the struck body's
// coloured flash and glow, its knock-back with a squash, the slash (claws on a counter), a crit's star, bone debris, the
// red vignette of a counter and the spec's numbers; then the attacker steps back. A kill with a stage rise ahead, and
// the Armored Giant's rise, sweep a banner across the window (Part 3 Task 6, drawSweep: "STAGE 7" / "BOSS" and two lines).
// Everything is seeded by the beat and the kills (never Math.random). prefers-reduced-motion turns off the screen shake,
// the flashes and the hit-stop only (beatFx, beatClock).
//
// V7.2 Feature Spin (a `legion` beat sets state.legion; a V6.1 script has none and plays as it did): each winning spin
// raises its soldier with its type line only. Queued soldiers show "?" for their boosts, which are revealed when the
// soldier enters the fight (the first opening summon, each takeover): annotated, by its power-up (Part 3 Task 8,
// powerUp: after the overlay's enhancement wheel the ATK, HP and LEGION tokens fly into it, its numbers roll,
// READY FOR BATTLE, and it marches to the middle), else by popups beside it. Reinforcements walk to the
// back of the queue with a banner (after the War Horn's), and a Revival rises where its soldier fell and walks back.
// The Undead Lord (the Armored Giant, twice a monster's height) fills the lane right of the middle, where it rises;
// its bar spans the window's top (Part 3 Task 5: "UNDEAD LORD · TIER III" and its HP,
// "24,829 / 26,090", never a percentage, over the red fill and its pale ghost). It sinks back into the ground at its
// bossFall while the total rolls; the Feature result (cleared or failed) is the full-screen overlay's
// (src/overlay.js), drawn over the exitFeature beat while the normal world returns under it. A round capped at bossFall
// ends with the Lord gone (its HP is 0).
//
// Everything is drawn at an integer pixel scale chosen from the canvas size, with smoothing off, on a backing store of
// CSS size × devicePixelRatio, so pixels stay crisp. Two framed objects on a dark wall: the slot cabinet (an iron body
// with a winged ruby crest, the reels in three light column windows, a win marker under each column, and a lever on
// its right side) and the battle window (a stone frame with a purple edge; its top is the stats bar: Stage, Streak,
// Feature Spin and the round's total). Landscape: the cabinet on the left, the window on the right. Portrait: the
// cabinet above the window. The wall, the cabinet's body and the frame are painted once per size and world into an
// offscreen canvas; the reels, the lever, the stats and everything inside the window are drawn each frame, the
// window's contents clipped to its inside (only they shake in a battle beat; a spin shakes the cabinet alone, spinFx).
// The lever is pulled by each reels beat (leverFx) and looks ready (a ruby knob) while setLever(true) says a spin could
// start. A reels beat (TL.spin) spins the columns and stops them in turn with an overshoot; then a nudge, an empty
// spin's dim, a crystal near miss (column 3 slow in a purple frame, NO FEATURE) or a crystal win's purple frames and tier
// banner. The normal world's opening summon (R6, summonTimes) frames its winning cells in gold under a gold SUMMONED
// banner, turns them into orbs of light that merge at the reels' centre and arc into the window (drawn over everything,
// so the light crosses the window's edge), and lands its soldier there; level 3 adds slow motion, a letterbox and a dim.
// The lane has 5 stone platforms (Part 3 Task 9): an opening soldier lands on the leftmost and a monster rises on the
// rightmost, each then walks in (walkOf) and they fight either side of the middle one's centre (meetAt), MEET art px
// from it; the queue waits left of the leftmost, and its next soldier walks from there. Each fighter's labels are a health bar (a hit leaves a white "just
// lost" trail that drains; a heal shows its gain in pale green, then the bar fills to it), the HP number and a type
// line, standing over the fighter's head (the bar just over it) in the room the layout keeps for them.
import { ASSETS, horseRoars, stepOf } from './assets.js';
import { SHAKE, burst, hash, knock, land, rand, shakeAmp, sparks, trailValue } from './fx.js';
import { mult } from './format.js';
import { BEAT_MS, BIG_BOOST, SPEEDS, TL, TRAIL, beatClock, beatMs, chestOpens, featureBannerMs, giantTrail, powerPlan, powerShown, powerStats, readBoard, rewardPlan, sameBoost, spinStops, summonMoments, walkOf } from './playback.js';
import { overlayAt } from './overlay.js';
import { drawInBox, drawSprite, spriteInfo } from './sprites.js';
import { S } from './strings.js';

// The slot cabinet, in art px at the reel scale: a crest standing on the body's top, three column windows (each a
// 16 px symbol in an 18 px cell, three cells tall, inside a 1 px bevel), a ledge under them with a win marker per
// column, and the lever on the right (its 8 px knob overhangs the body's right edge).
const CELL = 18;
const COL_W = CELL + 2; // a column window with its bevel
const COL_H = 3 * CELL + 2;
const COL_X = [3, 25, 47]; // the column windows' left edges
const BODY_W = 70;
const BODY_Y = 7; // the body's top: the crest's top 7 rows stand above it
const COL_Y = BODY_Y + 4;
const LEDGE_Y = COL_Y + COL_H; // the win markers' ledge, 5 px, under the windows
const CAB_W = 75; // the body and the lever
const CAB_H = LEDGE_Y + 5; // 72: the crest, the body and the ledge
const CREST_X = 19; // the 32 px crest, centred on the body
const CREST_W = 32;
const CREST_H = COL_Y; // 11: its foot rests on the column windows' top (its top 4 rows stand on the body)
const LEVER_X = 67; // the knob's left column (8 px wide; the arm is its middle two, in a 4 px outline)
const PIVOT_Y = COL_Y + COL_H / 2; // the lever's pivot, level with the middle row
const ARM = 22; // pivot to the knob's centre
const LEVER_TAP_X = BODY_W - 3; // where the lever's tap target starts (the right reel's window ends there)
const LEVER_TAP = 44; // CSS px: the lever's tap target is at least this wide and tall
const FRAME = 4; // the battle window's frame, art px at the lane scale (its top is the stats bar)
const FIGHTER = 24; // a fighter's height (art px) at 1.0: the platforms' box, and the unit of the pictures' sizes
const SOLDIER_H = [1.0, 1.1, 1.2]; // a soldier's picture by level (fighter heights)
const MONSTER_H = [1.0, 1.08, 1.16, 1.24, 1.32]; // a monster's by config % 5 (Lv4..Lv8)
const TALLEST = 32; // art px: the tallest fighter, Math.ceil(1.32 × FIGHTER)
const SMALL_PHONE = 340; // CSS px: a scene at most this wide keeps the speed button in the top bar (createScene's placeSpeed)
const PLATFORM_W = 32;
const PLATFORM_H = 8;
const QUEUE_MARGIN = 8; // art px left of the first platform, where the queue stands (at least)
const QUEUE_MARGIN_MAX = 28;
const QUEUE_SHOWN = 2;
const MEET = 4; // art px from the middle platform's centre (L.meetX) to each fighter's front edge in a fight (Part 3 Task 9)
const GAP_MIN = 28;
const GAP_MAX = 46;
const LANE_MIN = QUEUE_MARGIN + 4 * GAP_MIN + PLATFORM_W; // 152 art px: platforms 28 apart at the tightest
const GIANT_H = 2.6; // an Armored Giant's height (fighter heights) where the window and its labels allow
const GIANT_MIN = 2.0; // width-based minimum, subject to available height
const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const PIXEL = 'Jersey, Impact, sans-serif'; // Part 3's new text (the demo's pixel face, src/fonts)

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** A picture's drawn size (device px) at `f` fighter heights: whole px, its aspect kept (as createScene's artAt). */
function pictureSize(info, f, s) {
  const h = Math.round(f * FIGHTER * s);
  return { w: Math.round((info.w * h) / info.h), h };
}


/**
 * Where everything goes, in device pixels, for a canvas of W×H device pixels. `lineRoom` (CSS px): in portrait, a
 * band kept free between the cabinet and the battle window for the page's line of text, when there is room for it
 * (the reels' size comes first).
 *
 * The cabinet is drawn at the reel scale `rs`, the battle window (its frame, and the lane inside it) at the lane scale
 * `s`. L.laneTop and L.hudH are the window's top and its stats bar, so the lane's inside starts at L.laneTop + L.hudH;
 * L.laneX and L.laneW are the inside's left and width, L.laneBottom its bottom.
 *
 * Landscape: the cabinet, then room for the lever's 44 px tap target with wall beside it, then the window. Portrait:
 * the cabinet at the top and the window under it; when the line's band would be short the crest stands one CSS px
 * per art px smaller (L.crestS, its foot where it was), so the cabinet is shorter and the reels keep their size. Of what is left
 * over, three quarters go to the window (more sky and ground) and the rest to the line's band.
 */
export function computeLayout(W, H, dpr, lineRoom = 0) {
  const css = px => Math.round(px * dpr);
  const pad = css(8);
  const landscape = W > H * 1.2;
  const font = s => css(clamp(Math.round((4 * s) / dpr + 3), 11, 16));
  const hudH = s => Math.round(font(s) * 1.9); // the stats bar along the window's top
  const labelsH = s => Math.round(font(s) * 3.2) + 4 * s;
  const below = s => 2 * s + Math.round(font(s) * 0.7); // ground under the platforms, for the queue's "+n"
  // The window's inside, at its least (a taller fighter's labels tighten where this is short: createScene's fitLabels).
  const laneH = s => labelsH(s) + (FIGHTER + PLATFORM_H + 4) * s + below(s);
  const winW = s => (LANE_MIN + 2 * FRAME) * s;
  const winH = s => hudH(s) + laneH(s) + FRAME * s;
  const my = css(landscape ? 2 : 4); // above and below the cabinet (its crest is near the top)
  const mx = landscape ? pad : css(6); // beside the cabinet
  // Balance the lever overhang with the same clearance left of the cabinet.
  const centeredWidth = BODY_W + 2 * (CAB_W - BODY_W);
  // Landscape: between the cabinet and the window, room for the lever's tap target (from LEVER_TAP_X) and 8 px of wall.
  const leverGap = k => Math.max(pad, css(LEVER_TAP + 8) - (CAB_W - LEVER_TAP_X) * k);

  let top = 1;
  for (let k = 12; k > 1; k--) {
    const fits = landscape
      ? CAB_W * k + leverGap(k) + winW(k) + 2 * pad <= W && CAB_H * k <= H - 2 * my && winH(k) <= H - 2 * my
      : winW(k) <= W && centeredWidth * k <= W - 2 * mx && CAB_H * k + winH(k) + 3 * my <= H;
    if (fits) { top = k; break; }
  }
  // The cabinet may be drawn larger than the lane when there is room (an integer scale of its own, up to 3 more).
  const reelScale = s => {
    for (let k = s + 3; k > s; k--) {
      const fits = landscape
        ? CAB_W * k + leverGap(k) + winW(s) + 2 * pad <= W && CAB_H * k <= H - 2 * my
        : centeredWidth * k <= W - 2 * mx && CAB_H * k + winH(s) + 3 * my <= H;
      if (fits) return k;
    }
    return s;
  };
  // The reels' size comes first: the lane gives up one step of its scale when that makes the cabinet larger.
  let s = top;
  let rs = reelScale(top);
  if (top > 1 && reelScale(top - 1) > rs) { s = top - 1; rs = reelScale(s); }

  // High-density portrait screens can fit many more reel pixels than lane pixels.
  // Grow into spare space without shrinking the fighters or the replay message.
  if (!landscape) {
    const byWidth = Math.floor((W - 2 * mx) / centeredWidth);
    const byHeight = Math.floor((H - winH(s) - 3 * my - css(lineRoom)) / CAB_H);
    rs = Math.max(rs, Math.min(byWidth, byHeight));
  }

  const L = { W, H, dpr, s, rs, crestS: rs, landscape, pad, font: font(s), hudH: hudH(s), labelsH: labelsH(s) };
  const win = {};
  if (landscape) {
    L.cabX = pad;
    L.cabY = Math.round((H - CAB_H * rs) / 2);
    win.x = L.cabX + CAB_W * rs + leverGap(rs);
    win.w = W - pad - win.x;
    win.y = clamp(Math.floor((H - winH(s)) / 2), my, pad);
    win.h = H - 2 * win.y;
  } else {
    const minH = winH(s);
    const lift = c => CREST_H * (rs - c); // how much shorter the cabinet is with its crest at scale c
    const spareAt = c => Math.max(0, H - CAB_H * rs + lift(c) - minH - 3 * my);
    const step = Math.max(1, Math.round(dpr)); // one CSS px per art px less
    if (spareAt(rs) < css(lineRoom) && rs - step >= 2 * step) L.crestS = rs - step;
    const spare = spareAt(L.crestS);
    // Leave up to three text rows for replay notices and give excess height to the battlefield.
    const room = Math.min(spare, css(lineRoom ? Math.max(62, lineRoom) : 0));
    const above = Math.min(css(12), Math.floor((spare - room) / 4));
    win.h = minH + spare - room - above;
    win.x = clamp(Math.floor((W - winW(s)) / 2), 0, pad);
    win.w = W - 2 * win.x;
    win.y = H - my - win.h;
    L.cabX = Math.round((W - BODY_W * rs) / 2);
    L.cabY = my + above - lift(L.crestS); // the art's origin (the crest's top is lift() below it)
  }
  L.cabTop = L.cabY + CREST_H * (rs - L.crestS); // the crest's top, the cabinet's highest pixel
  L.win = win;
  L.laneTop = win.y;
  L.laneX = win.x + FRAME * s;
  L.laneW = win.w - 2 * FRAME * s;
  L.laneBottom = win.y + win.h - FRAME * s;
  // Use spare sky for the prominent total without reducing the fighters' minimum room.
  const spareSky = Math.max(0, win.h - winH(s));
  L.hudH += Math.min(Math.floor(spareSky * 0.25), Math.max(0, Math.round(L.laneW * 0.066) - L.hudH));
  const inside = L.laneBottom - L.laneTop - L.hudH;
  const ground = below(s) + Math.round(clamp((inside - laneH(s)) * (landscape ? 0.45 : 0.3), 0, (landscape ? 40 : 24) * s));
  L.py = L.laneBottom - ground - (PLATFORM_H + 2) * s; // platform tops
  // The queue's room grows first (up to QUEUE_MARGIN_MAX), then the gaps between platforms.
  const laneArt = Math.floor(L.laneW / s);
  const margin = clamp(laneArt - 4 * GAP_MIN - PLATFORM_W - 2, QUEUE_MARGIN, QUEUE_MARGIN_MAX);
  L.gap = clamp(Math.floor((laneArt - margin - PLATFORM_W - 2) / 4), GAP_MIN, GAP_MAX);
  L.queueStep = Math.floor((margin + 4) / QUEUE_SHOWN);
  const groupW = (margin + 4 * L.gap + PLATFORM_W) * s;
  L.gx = L.laneX + Math.max(0, Math.round((L.laneW - groupW) / 2));
  L.platforms = [0, 1, 2, 3, 4].map(i => L.gx + (margin + i * L.gap) * s);
  L.meetX = L.platforms[2] + (PLATFORM_W / 2) * s; // where the fighters meet, and where their labels' halves part
  L.groundY = L.py + 4 * s; // the ground line in the backdrop, a little below the platform tops
  L.sp = L.laneW / 800; // device px per spec px (the spec's battlefield is 800 px wide)
  return L;
}

/** The least size a fighter's type line draws at: 9 CSS px, in whole device px. */
const typeLeast = L => Math.ceil(9 * L.dpr);
/**
 * A fighter's label block over its head (device px): the type line, the HP number, then its health bar (the spec's
 * 120×10) just over the head, a gap after each; `h` is the whole block with its three gaps.
 */
function labelBlock(L) {
  const barW = Math.round(120 * L.sp);
  const barH = Math.max(5, Math.round(14 * L.sp));
  const gap = Math.max(2, Math.round(L.font * 0.2));
  const numH = Math.round(L.font * 1.35);
  const typeSize = Math.max(Math.round(L.font * 0.8), typeLeast(L));
  const typeH = Math.round(typeSize * 1.35);
  return { barW, barH, gap, numH, typeSize, typeH, h: barH + numH + typeH + 3 * gap };
}

/**
 * The top of the fighters' labels over the tallest fighter (a Lv8 monster) on a platform at full size (device px). Where
 * the window is short (320×568) the labels close up instead (createScene's fitHeadRoom) and this lies above the stats
 * bar's bottom: callers keep clear of the labels as far as they can (bannerBand falls back to under the stats bar).
 */
const labelsTopOf = L => L.py + 2 * L.s - TALLEST * L.s - L.labelsH;

/**
 * Where a banner of `scale` (× the font) goes: { cy, h }, device px. It sits in the sky between the stats bar and the
 * fighters' labels, centred there when it fits, else just under the stats bar (as clear of the labels as it can be).
 */
export function bannerBand(L, scale = 1.6) {
  const h = Math.round(L.font * scale) * 2;
  const top = L.laneTop + L.hudH;
  const labels = labelsTopOf(L);
  const cy = labels - top >= h ? (top + labels) / 2 : top + h / 2;
  return { cy: Math.round(cy), h };
}

/**
 * The Armored Giant's bar (Part 3 Task 5, the demo's `boss`), device px: across the battle window's top under the stats
 * bar, from a margin in on the left to a margin in on the right, less the speed button's room while it is in the
 * window's corner (placeSpeed; 64 CSS px before it is measured). Its name row (the title on the left, "hp / max" on the
 * right, at `size` or less, centred on `nameY`) is over the track. `x`, `w`, `trackY`, `trackH`: the track's inside
 * (`w` 0 where it would be narrower than 4 fonts); round it a `border`, a `ring` and a glow as wide as the ring (`pad`
 * in all); `bottom`: under the glow, with a gap.
 */
function giantMeter(L) {
  const unit = Math.max(1, Math.round(L.dpr));
  // Centre the frame across 80% of the lane, shifting left only to clear the speed control.
  const speed = L.speedOut ? 0 : L.speedWidth || 64 * L.dpr;
  const frameW = Math.min(Math.round(L.laneW * 0.8), L.laneW - speed - L.pad);
  const border = Math.max(unit, Math.round(frameW * 0.005));
  const ring = Math.max(unit, Math.round(frameW * 0.003));
  const pad = border + 2 * ring;
  const x = L.laneX + Math.round(Math.min((L.laneW - frameW) / 2, L.laneW - speed - frameW)) + pad;
  const room = Math.floor(frameW - 2 * pad);
  const w = room >= 4 * L.font ? room : 0; // a lane too narrow for its title and HP draws none
  const top = L.laneTop + L.hudH + 3 * unit;
  const size = Math.max(Math.round(L.font * 0.95), Math.round(w * 0.036));
  const rowH = Math.round(size * 0.8);
  const trackY = top + rowH + unit + pad;
  const trackH = Math.max(Math.round(L.font * 0.7), Math.round(w * 0.032));
  return { unit, x, w, top, nameY: top + Math.round(rowH / 2), size, trackY, trackH, border, ring, pad,
    bottom: trackY + trackH + pad + 2 * unit };
}

/**
 * Fit the giant below its health bar (or the speed button, whichever reaches lower), with its feet on the walkway and
 * its front edge MEET art px right of the fighters' meeting point, as wide as the lane right of it allows.
 */
function giantBoxOf(L, tier) {
  const s = L.s;
  const info = spriteInfo(ASSETS.boss[tier - 1]) ?? { w: 1, h: 1, cols: [0, 0], top: 0, facing: 'front' };
  const feet = L.py + 2 * s;
  const gap = Math.max(2, Math.round(L.font * 0.15));
  const byTop = feet - (Math.max(giantMeter(L).bottom, L.laneTop + L.hudH + (L.speedHeight ?? 0)) + gap);
  const front = L.meetX + MEET * s;
  const byWidth = Math.floor(((L.laneX + L.laneW - front) * info.h) / info.w);
  const least = Math.round(GIANT_MIN * FIGHTER * s);
  const h = Math.min(byTop, Math.round(GIANT_H * FIGHTER * s), Math.max(least, byWidth));
  const w = Math.round((info.w * h) / info.h);
  const y = feet - h;
  const flip = info.facing === 'right'; // it faces left: mirrored only when its picture faces right
  const [a, b] = flip ? [info.w - 1 - info.cols[1], info.w - 1 - info.cols[0]] : info.cols;
  const kx = w / info.w;
  const x = Math.min(front - Math.round(a * kx), L.laneX + L.laneW - w); // (one at its least height may be too wide: it stays in the lane)
  return { x, y, k: h / info.h, flip, left: x + Math.round(a * kx), right: x + Math.round((b + 1) * kx), top: y + Math.round((info.top * h) / info.h), feet, w, h };
}

// ---------- backdrops, painted once per size and world into an offscreen canvas ----------

const SKY = {
  normal: ['#090d1a', '#0e1626', '#131f30', '#182838', '#1e3240', '#253c46'],
  feature: ['#090204', '#120407', '#1e060a', '#2c080b', '#3e0d0b', '#561808'],
};

/** The battle window's inside (device px), where the backdrop and the lane are drawn. */
const insideOf = L => ({ x: L.laneX, y: L.laneTop + L.hudH, w: L.laneW, h: L.laneBottom - L.laneTop - L.hudH });

/** The world's backdrop, the size of the battle window's inside (drawn at its top-left corner). */
function paintBackdrop(world, L, art) {
  const inside = insideOf(L);
  const c = document.createElement('canvas');
  c.width = Math.max(1, inside.w);
  c.height = Math.max(1, inside.h);
  const g = c.getContext('2d');
  const s = L.s;
  const gw = Math.ceil(inside.w / s) + 1;
  const gh = Math.ceil(inside.h / s) + 1;
  const ground = Math.floor((L.groundY - inside.y) / s);
  const px = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(x * s, y * s, w * s, h * s); };

  if (art?.naturalWidth) {
    // Anchor the paving to the fighters' feet independently of the window aspect ratio.
    const pavement = Math.round(art.naturalHeight * (world === 'normal' ? 221 / 320 : 231 / 320));
    const feet = L.py + 2 * s - inside.y;
    const width = Math.min(art.naturalWidth, Math.round(c.width * pavement / feet * 1.32));
    const left = Math.round((art.naturalWidth - width) * .7);
    g.imageSmoothingEnabled = false;
    g.drawImage(art, left, 0, width, pavement, 0, 0, c.width, feet);
    g.drawImage(art, left, pavement, width, art.naturalHeight - pavement, 0, feet, c.width, c.height - feet);
    return c;
  }

  // Sky in bands, dithered where one band meets the next.
  const sky = SKY[world];
  for (let y = 0; y < ground; y++) {
    const f = (y / ground) * sky.length;
    const band = Math.min(sky.length - 1, Math.floor(f));
    px(0, y, gw, 1, sky[band]);
    if (band < sky.length - 1 && f - band > 0.75) {
      for (let x = (y & 1); x < gw; x += 2) px(x, y, 1, 1, sky[band + 1]);
    }
  }

  if (world === 'normal') {
    // Stars and a moon.
    for (let i = 0; i < gw / 3; i++) {
      const x = Math.floor(hash(i * 7 + 1) * gw);
      const y = Math.floor(hash(i * 7 + 2) * ground * 0.55);
      px(x, y, 1, 1, hash(i * 7 + 3) > 0.7 ? '#c8d4f0' : '#5a6888');
    }
    const mx = Math.floor(gw * 0.82);
    const my = Math.floor(ground * 0.2) + 6;
    for (let dy = -6; dy <= 6; dy++) {
      const half = Math.floor(Math.sqrt(42 - dy * dy));
      px(mx - half, my + dy, half * 2 + 1, 1, '#d6dcc6');
    }
    px(mx - 2, my - 2, 2, 2, '#b8bea8');
    px(mx + 2, my + 1, 3, 2, '#b8bea8');
    px(mx - 3, my + 3, 1, 1, '#b8bea8');

    // Far pines, then mist, then nearer pines.
    pines(px, gw, ground - 3, 11, 14, 30, '#132028', 3);
    for (let i = 0; i < 8; i++) {
      g.fillStyle = `rgba(150, 180, 186, ${0.035 + 0.012 * i})`;
      g.fillRect(0, (ground - 14 + i) * s, gw * s, s);
    }
    pines(px, gw, ground + 1, 23, 26, 48, '#0a1216', 17);
    // The forest floor.
    px(0, ground, gw, gh - ground, '#121c0e');
    px(0, ground, gw, 1, '#2c4622');
    for (let x = 0; x < gw; x++) {
      const r = hash(x * 13 + 5);
      if (r > 0.55) px(x, ground - 1, 1, 1, '#2c4622');
      if (r > 0.85) px(x, ground - 2, 1, 1, '#24391c');
      for (let y = ground + 2; y < gh; y += 3) if (hash(x * 31 + y * 17) > 0.9) px(x, y, 1, 1, '#1c2814');
    }
    for (let i = 0; i < 5; i++) {
      g.fillStyle = `rgba(170, 196, 200, ${0.07 - 0.012 * i})`;
      g.fillRect(0, (ground - 4 + i) * s, gw * s, s);
    }
  } else {
    // Jagged rock far away, lava glow along the horizon, nearer rock, a cracked floor with lava in the cracks.
    rocks(px, gw, ground - 2, 30, '#1a080a', '#2e0e0c', 41);
    for (let i = 0; i < 12; i++) {
      g.fillStyle = `rgba(255, 96, 24, ${0.012 * i})`;
      g.fillRect(0, (ground - 12 + i) * s, gw * s, s);
    }
    rocks(px, gw, ground + 1, 16, '#0e0406', '#24090a', 97);
    px(0, ground, gw, gh - ground, '#170a0a');
    px(0, ground, gw, 1, '#3a1410');
    for (let x = 0; x < gw; x += 1) {
      for (let y = ground + 2; y < gh; y += 2) {
        const r = hash(x * 53 + y * 29);
        if (r > 0.985) { px(x, y, 3, 1, '#ff6a1a'); px(x + 1, y, 1, 1, '#ffc040'); }
        else if (r > 0.95) px(x, y, 1, 1, '#2a1010');
      }
    }
    g.fillStyle = 'rgba(255, 90, 20, .10)';
    g.fillRect(0, ground * s, gw * s, 2 * s);
  }
  return c;
}

/** A row of pine silhouettes standing on art row `base`. */
function pines(px, gw, base, step, minH, maxH, color, seed) {
  for (let i = -1, x = 0; x < gw + 10; i++) {
    const h = minH + Math.floor(hash(seed + i * 3) * (maxH - minH));
    const cx = x + Math.floor(hash(seed + i * 3 + 1) * 4);
    for (let r = 0; r < h; r++) {
      const half = Math.floor(r * 0.2 + (r % 7) * 0.45);
      px(cx - half, base - h + r, half * 2 + 1, 1, color);
    }
    px(cx - 1, base - 1, 3, 2, color);
    x += step + Math.floor(hash(seed + i * 3 + 2) * step * 0.6);
  }
}

/** Jagged rock along art row `base`, up to `maxH` tall, with a lit edge. */
function rocks(px, gw, base, maxH, color, edge, seed) {
  let h = maxH / 2;
  for (let x = 0; x < gw; x++) {
    const r = hash(seed + x);
    h = clamp(h + (r < 0.45 ? -2 : r < 0.9 ? 1 : 5), 3, maxH);
    if (hash(seed * 3 + x) > 0.97) h = maxH; // a spire
    px(x, base - Math.floor(h), 1, Math.floor(h), color);
    px(x, base - Math.floor(h), 1, 1, edge);
  }
}

// ---------- the room, the cabinet and the battle window's frame, painted once per size and world ----------

const IRON = { edge: '#1b1420', shade: '#382533', body: '#583948', lit: '#94635d', rivet: '#cf9b61', glint: '#ffe2a3' };
const STONE = { body: '#c1a074', lit: '#ffe5a3', shade: '#79503f', fleck: '#a7825e', band: '#322433', bandLit: '#745360' };
const BONE = { hi: '#ece4cc', mid: '#bdb197', lo: '#7a6f5c' };
const FRAME_GLOW = '#634332';
const CAB_GLOW = { normal: [231, 169, 78], feature: [255, 104, 54] };

/** Rings of `rgb` fading outwards around a box: a glow, painted once (no per-frame blur). */
function glowAround(g, x, y, w, h, unit, rgb, rings = 4, strength = 0.07) {
  for (let i = rings; i >= 1; i--) {
    g.fillStyle = `rgba(${rgb.join(', ')}, ${strength * (rings + 1 - i)})`;
    g.fillRect(x - i * unit, y - i * unit, w + 2 * i * unit, h + 2 * i * unit);
  }
}

function paintChrome(world, L) {
  const c = document.createElement('canvas');
  c.width = L.W;
  c.height = L.H;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  const s = L.s;
  // The room: a dark wall of faint stone courses.
  g.fillStyle = '#2b202e';
  g.fillRect(0, 0, L.W, L.H);
  const course = 8 * s;
  for (let y = 0, row = 0; y < L.H; y += course, row++) {
    g.fillStyle = '#201822';
    g.fillRect(0, y, L.W, s);
    for (let x = (row % 2) * 8 * s, k = 0; x < L.W; x += 16 * s, k++) {
      g.fillRect(x, y, s, course);
      if (hash(row * 131 + k * 7) > 0.7) { g.fillStyle = '#322333'; g.fillRect(x + s, y + s, 15 * s, course - s); g.fillStyle = '#201822'; }
    }
  }
  paintFrame(g, L);
  paintCabinet(g, L, CAB_GLOW[world] ?? CAB_GLOW.normal);
  return c;
}

/** The battle window: a carved parchment frame with a bronze edge, its top the stats bar's dark plate. */
function paintFrame(g, L) {
  const s = L.s;
  const { x, y, w, h } = L.win;
  const P = (px, py, pw, ph, color) => { g.fillStyle = color; g.fillRect(px, py, pw, ph); };
  glowAround(g, x, y, w, h, s, [225, 151, 68], 3, 0.04);
  P(x, y, w, h, IRON.edge);
  P(x + s, y + s, w - 2 * s, h - 2 * s, STONE.body);
  for (let py = y + s; py < y + h - s; py += s) {
    for (let px = x + s; px < x + w - s; px += s) {
      const r = hash(px * 7 + py * 13);
      if (r > 0.9) P(px, py, s, s, STONE.fleck);
      else if (r > 0.86) P(px, py, s, s, STONE.lit);
    }
  }
  P(x + s, y + s, w - 2 * s, s, STONE.lit);
  P(x + s, y + s, s, h - 2 * s, STONE.lit);
  P(x + s, y + h - 2 * s, w - 2 * s, s, STONE.shade);
  P(x + w - 2 * s, y + s, s, h - 2 * s, STONE.shade);
  // The bronze edge around the inside, and the stats bar's plate over the top.
  const top = L.laneTop + L.hudH;
  P(L.laneX - s, top - s, L.laneW + 2 * s, L.laneBottom - top + 2 * s, FRAME_GLOW);
  P(L.laneX, y + s, L.laneW, top - y - 2 * s, STONE.band);
  P(L.laneX, y + s, L.laneW, s, STONE.bandLit);
  // Bone studs down the sides: on the stats bar's level, then every 32 px, then at the bottom corners.
  const stud = (px, py) => { P(px, py, 2 * s, 2 * s, BONE.mid); P(px, py, s, s, BONE.hi); P(px + s, py + s, s, s, BONE.lo); };
  // Gold corner clasps and inset garnets.
  for (const x0 of [x, x+w-4*s]) {
    for (const y0 of [y,y+h-4*s]) {
      P(x0,y0,4*s,4*s,IRON.edge);
      P(x0+s,y0,2*s,4*s,'#c88c42');
      P(x0,y0+s,4*s,2*s,'#ffe1a1');
      P(x0+s,y0+s,2*s,2*s,'#882e39');
      P(x0+s,y0+s,s,s,'#ff9863');
    }
  }
  const ys = [];
  for (let py = top + 20 * s; py < L.laneBottom - 16 * s; py += 32 * s) ys.push(py);

  for (const py of ys) { stud(x + s, py); stud(x + w - 3 * s, py); }
}

/** The slot cabinet's body: iron, rivets, the three recessed column windows, the win markers' ledge, the crest and the lever's plate. */
function paintCabinet(g, L, glowRgb, halo = true) {
  const r = L.rs;
  const ox = L.cabX;
  const oy = L.cabY;
  const P = (x, y, w, h, color) => { g.fillStyle = color; g.fillRect(ox + x * r, oy + y * r, w * r, h * r); };
  const bodyH = CAB_H - BODY_Y;
  if (halo) glowAround(g, ox, oy + BODY_Y * r, BODY_W * r, bodyH * r, L.s, glowRgb, 3, 0.06);
  // The body, its bevel and a brushed-iron grain.
  P(0, BODY_Y, BODY_W, bodyH, IRON.edge);
  P(1, BODY_Y + 1, BODY_W - 2, bodyH - 2, IRON.body);
  for (let y = BODY_Y + 2; y < CAB_H - 2; y++) {
    for (let x = 2; x < BODY_W - 2; x++) if (hash(x * 977 + y * 131) > 0.93) P(x, y, 1, 1, IRON.shade);
  }
  P(1, BODY_Y + 1, BODY_W - 2, 1, IRON.lit);
  P(1, BODY_Y + 1, 1, bodyH - 2, IRON.lit);
  P(1, CAB_H - 2, BODY_W - 2, 1, IRON.shade);
  P(BODY_W - 2, BODY_Y + 1, 1, bodyH - 2, IRON.shade);
  // The accent: a thin glowing line over the windows and along the ledge.
  const accent = `rgb(${glowRgb.map(v => Math.round(v * 0.45)).join(', ')})`;
  P(2, COL_Y - 1, BODY_W - 4, 1, accent);
  P(2, LEDGE_Y + 3, BODY_W - 4, 1, accent);
  // The column windows, sunk into the body: shadow on the top and left, light on the bottom and right.
  for (const x of COL_X) {
    P(x - 1, COL_Y - 1, COL_W + 2, COL_H + 2, IRON.edge);
    P(x, COL_Y, COL_W, COL_H, '#0e0b13');
    P(x, COL_Y + COL_H - 1, COL_W, 1, '#b88b72');
    P(x + COL_W - 1, COL_Y, 1, COL_H, '#b88b72');
    // The win marker under the column, unlit.
    markerAt(P, x, '#ae7660', IRON.edge);
  }
  // Rivets.
  const rivet = (x, y) => { P(x, y, 2, 2, IRON.rivet); P(x, y, 1, 1, IRON.glint); P(x + 1, y + 1, 1, 1, IRON.shade); };
  for (const x of [3, BODY_W - 5]) { rivet(x, BODY_Y + 1); rivet(x, LEDGE_Y + 1); }
  for (const x of [COL_X[1] - 2, COL_X[2] - 2]) rivet(x, LEDGE_Y + 1);
  // The lever's plate, bolted to the right side, with the slot the arm swings in.
  P(LEVER_X, PIVOT_Y - 9, 8, 18, IRON.edge);
  P(LEVER_X + 1, PIVOT_Y - 8, 6, 16, STONE.body);
  P(LEVER_X + 1, PIVOT_Y - 8, 6, 1, STONE.lit);
  P(LEVER_X + 1, PIVOT_Y - 8, 1, 16, STONE.lit);
  P(LEVER_X + 2, PIVOT_Y - 5, 4, 10, IRON.edge);
  rivet(LEVER_X + 3, PIVOT_Y - 8);
  rivet(LEVER_X + 3, PIVOT_Y + 6);
  // Twin brass rails and red enamel bosses on the cabinet shoulders.
  for (const u of [2,51]) {
    P(u, BODY_Y+1, 17, 1, '#d39251');
    P(u+1, BODY_Y, 15, 1, '#ffe29f');
    P(u+5, BODY_Y-1, 7, 1, '#a56c42');
    P(u+7, BODY_Y-2, 3, 4, '#5f302c');
    P(u+8, BODY_Y-2, 1, 3, '#ec7444');
  }
  // The crest, standing on the top (at its own scale, centred, its foot on the windows' top).
  const c = L.crestS;
  const cx0 = ox + CREST_X * r + (CREST_W * (r - c)) / 2;
  const cy0 = L.cabTop;
  drawSprite(g, 'cabinetCrest', cx0, cy0, c);
}

/** A column's win marker on the ledge: a small notch pointing up at the column, in `color`. */
function markerAt(P, colX, color, edge) {
  const cx = colX + COL_W / 2; // between two art px
  const y = LEDGE_Y;
  P(cx - 1, y, 2, 1, color);
  P(cx - 2, y + 1, 4, 1, color);
  P(cx - 3, y + 2, 6, 1, color);
  if (edge) P(cx - 3, y + 3, 6, 0, edge);
}

/** A framed cell (art px, its top-left at x, y) in `light` (CELL_LIGHT): the inset edge and the two-tone fill. */
function frameCell(P, x, y, light) {
  P(x, y, CELL, CELL, light.edge);
  P(x + 1, y + 1, CELL - 2, CELL / 2 - 1, light.fill[0]);
  P(x + 1, y + CELL / 2, CELL - 2, CELL / 2 - 1, light.fill[1]);
}
/** A framed cell's outer glow on context `g`: two rings in `light.glow` round it, 1 and 2 art px out, fading. */
function glowCell(g, P, x, y, light) {
  const base = g.globalAlpha;
  CELL_GLOW.forEach((a, k) => {
    const d = k + 1;
    g.globalAlpha = base * a;
    P(x - d, y - d, CELL + 2 * d, 1, light.glow);
    P(x - d, y + CELL - 1 + d, CELL + 2 * d, 1, light.glow);
    P(x - d, y - d + 1, 1, CELL + 2 * d - 2, light.glow);
    P(x + CELL - 1 + d, y - d + 1, 1, CELL + 2 * d - 2, light.glow);
  });
  g.globalAlpha = base;
}

// ---------- beats ----------

const clamp01 = v => clamp(v, 0, 1);
/** 0 until a, 1 from b, linear between: where t is inside the part [a, b] of a beat. */
const span = (t, a, b) => clamp01((t - a) / (b - a));
const easeIn = k => k * k;
const easeOut = k => 1 - (1 - k) * (1 - k);
const easeInOut = k => (k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k));
const lerp = (a, b, k) => a + (b - a) * k;
const num = (v, d = 0) => (Number.isFinite(v) ? v : d);
/** list[i] for an integer i in range, else null: a bad index from a state or an event draws nothing. */
const pick = (list, i) => (Number.isInteger(i) && i >= 0 && i < list.length ? list[i] : null);
const isObj = v => v != null && typeof v === 'object';
/** CSS cubic-bezier(x1, y1, x2, y2) as k (0..1) → eased value: its x solved by bisection. */
function cubicBezier(x1, y1, x2, y2) {
  const at = (a, b, u) => 3 * a * u * (1 - u) * (1 - u) + 3 * b * u * u * (1 - u) + u * u * u;
  return (k) => {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 24; i++) {
      const m = (lo + hi) / 2;
      if (at(x1, x2, m) < k) lo = m; else hi = m;
    }
    return at(y1, y2, (lo + hi) / 2);
  };
}
// Part 3's kill popup (demo `popups`): its flight to TOTAL eases in (the demo's cubic-bezier(.5, 0, .8, .4)); a burst
// coin's edge, face and shine; TOTAL's label, its number, and its flash.
const POPUP_FLY = cubicBezier(0.5, 0, 0.8, 0.4);
// The popup's way: it rises into the stats bar (there at `up` of the eased flight) before it has gone far across (from
// `across` on), since the page's speed button sits right under TOTAL in the window's corner and would hide it.
const POPUP_LEAD = { up: 0.7, across: 0.5 };
const RATE_SIZE = 0.65; // a flying rate's chip against its reward's number
const COIN_LOOK = { edge: '#8a5a00', face: '#f5b82e', shine: '#ffe58a' };
const HUD_TOTAL = { label: '#a89fb8', number: '#ffd04a', flash: '#fff3b0', bump: 1.12, flashMs: 250 };

// The reel drums: light inside, like a physical machine's; the drum darkens towards its top and bottom edges (it
// curves away).
const DRUM = { normal: '#e2d3b8', hell: '#dac2ac',
  curve: ['rgba(40, 28, 20, .42)', 'rgba(40, 28, 20, .24)', 'rgba(40, 28, 20, .1)'] };
// The spin (TL.spin, ms into a reels beat): the strip runs 2.6 demo px a ms on its 244 px cells; a near miss's purple
// frame on column 3 pulses every 400 ms (demo pulseCol) and its crystals ±7 % every 500 ms; the vignette comes and goes,
// and the crystals grey, over FADE_MS. Spinning symbols are stretched 1.6× tall at 50 % alpha.
const SPIN_CELLS = 2.6 / 244; // cells a ms
// A stop's (and the nudge's) overshoot, art px: the demo's proportion, 28 px of its 244 px cell (≈2 art px at any DPR;
// the scene uses this in place of TL.spin.overshoot's 8 spec px).
const OVERSHOOT = Math.round((CELL * 28) / 244);
const COL_FRAME_MS = 400;
const PULSE_MS = 500;
const PULSE = 0.07;
const FADE_MS = 150;
const DIM = { in: 100, out: 150, alpha: 0.3 }; // the empty spin's dim: in over 100 ms, back over the last 150
const BLUR = { stretch: 1.6, alpha: 0.5 };
const BUMP = 0.14; // a framed cell's symbol bumps to 1.14 (demo bump: up by 35 % of its 350 ms, then back)
const LOSER = 0.65; // losing cells dim to 35 % from the frames' start
const NEAR_VIGNETTE = 0.5; // the near miss's dark vignette over the whole scene's edges
const PURPLE_GLOW = '#b46aff';
const GRAY = { flash: 0.85, tint: '#9a96a0' }; // a near miss's crystals gone out: a grey silhouette over them
const GOLD_LIGHT = '#ffe9a0';
/**
 * A lit or framed cell (demo reels(): an inset frame, a warm fill and an outer glow): its 1 art px `edge`, its `fill`
 * (top half, bottom half) and the `glow` round it, 2 art px fading out. Gold for a soldier win, purple for crystals.
 */
const CELL_LIGHT = {
  gold: { edge: '#ffd04a', fill: ['#a8782a', '#7a5216'], glow: '#ffd04a' },
  purple: { edge: '#8a3ad8', fill: ['#ecd4ff', '#ecd4ff'], glow: PURPLE_GLOW },
};
const CELL_GLOW = [0.55, 0.25]; // the glow's two rings, 1 and 2 art px out

// Fractions of a beat (a hit's and a counter's timelines are TL's ms, src/playback.js).
const CHEST_POPUP = 0.38; // a chest's opening: its popups (the gold's multiplier, the feature chest's line) rise from here
const BURN = [0.05, 0.8]; // the forest burns into hell, bottom to top (the fire line is mid-screen at 0.5)
const GLOW = ['#f0dca0', '#86b8ff', '#5cf2ff']; // summon glow by soldier type
const CHEST_GLOW = { heal: '#4CFF7A', gold: '#FFCF4A', feature: '#C07BFF' }; // a chest's colour: its drop, trail and beam
const CHEST_KINDS = ['heal', 'gold', 'feature'];
const CHEST_OF = { heal: 'heal', gold: 'gold', featureChest: 'feature' }; // a chest beat's kind
const isChestKind = k => typeof k === 'string' && Object.hasOwn(CHEST_GLOW, k);
const CHEST = 16; // a chest picture's width, art px (its height in its own proportion)
const REVIVE_GLOW = '#b8f4ff';
/**
 * Part 3 Task 8 (the demo's soldier): the power-up's tokens (fill, ink), their auras (dark, mid, light) and flashes
 * (rgb), READY's gold; the flash's length and peaks (the demo's .45 and .5 at .8), the sparks (40 a token, over
 * `sparkMs`), the soldier's rise after the wheel (`rise`: an opening summon's, as legionSummon), the aura's size (× the
 * soldier's art), a token's pop (`pop`, to `peak`), and the least text size (CSS px).
 */
const POWER = {
  atk: { fill: '#ff8a2a', ink: '#07040a', aura: ['#a8400a', '#ff8a2a', '#fff3b0'], flash: [255, 138, 42] },
  hp: { fill: '#5fd16a', ink: '#07040a', aura: ['#1a6a2a', '#5fd16a', '#d8ffe0'], flash: [95, 209, 106] },
  legion: { fill: '#b46aff', ink: '#ffffff', aura: ['#5a2a9a', '#b46aff', '#fff3b0'], flash: [180, 106, 255] },
  plain: { fill: '#a89fb8', ink: '#07040a' }, // a token below ×1 (playback's plainToken): nothing celebrates it
  ready: { aura: ['#a87a10', '#ffd04a', '#fff6c8'], flash: [255, 208, 74] },
  flash: { ms: 350, token: 0.36, ready: 0.4 }, sparks: 40, sparkMs: 600, rise: 700, aura: { w: 1.9, h: 1.33 }, pop: 300, peak: 1.15, least: 9,
};
const TOKEN_EASE = cubicBezier(0.5, -0.3, 0.7, 1); // the demo's token transitions: a small wind-up, then in
const BONE_SHARD = '#E8E2CF'; // FX-08's debris (gold on a crit)
const CLAWS = { soul: '#8AFFC8', purple: '#C07BFF' }; // B4 / K6: soul-green, purple for the Lich King and the Lord

/**
 * The striker's way to its target and back (B2, K4) at animation ms `a`: `dx` device px towards the target (`reach` at
 * contact) and `rot` degrees. It steps back 8 spec px (× `sp`) to wind up, dashes in (ease-in) to contact, holds, and
 * returns over TL.hit.back. A Knight (type 2) rears −10° about its back foot instead, then dashes; at contact a Heavy
 * Armour (type 1) shield-bashes 10 px further for 100 ms and a Knight's lance thrusts 20.
 */
export function strikeMotion(a, type, reach, sp) {
  const T = TL.hit;
  const rear = T.windup + 20; // the Knight's 110 ms
  let dx;
  let rot = 0;
  if (a >= T.contact) {
    dx = reach * (1 - easeInOut(span(a, T.back[0], T.back[1])));
    const bash = type === 1 ? 10 : type === 2 ? 20 : 0;
    if (bash && a < T.contact + 100) dx += bash * sp * Math.sin((Math.PI * (a - T.contact)) / 100);
  } else if (type === 2) {
    const k = easeIn(span(a, rear, T.contact));
    rot = a < rear ? -10 * easeOut(a / rear) : -10 * (1 - k);
    dx = reach * k;
  } else {
    const back = -8 * sp;
    dx = a < T.windup ? back * easeOut(a / T.windup) : lerp(back, reach, easeIn(span(a, T.windup, T.contact)));
  }
  return { dx, rot };
}

/**
 * The counter's attacker (B4, K6) at animation ms `a`: `dx` device px towards the soldier and `sy`. It leans back 6 spec
 * px, stretching to 1.05, dashes to `reach` at contact, holds, and returns over TL.counter.back.
 */
export function counterMotion(a, reach, sp) {
  const T = TL.counter;
  if (a >= T.contact) return { dx: reach * (1 - easeInOut(span(a, T.back[0], T.back[1]))), sy: 1 };
  const back = -6 * sp;
  if (a < T.windup) {
    const k = easeOut(clamp01(a / T.windup));
    return { dx: back * k, sy: 1 + 0.05 * k };
  }
  const k = easeIn(span(a, T.windup, T.contact));
  return { dx: lerp(back, reach, k), sy: lerp(1.05, 1, k) };
}

/** FX-09's flash colours: a struck monster or Lord white (gold on a crit), the soldier red (green as a heal's gain shows). */
const TINT = { white: '#FFFFFF', crit: '#FFD34D', soldier: '#FF6060', heal: '#4CFF7A' };
const FLASH_MS = 150; // FX-09: a flash fades over 150 ms from contact (the soldier's red, a heal's green)
const STRUCK_MS = 60; // a struck monster or Giant is lit for 60 ms (the owner's timing document)
const VIGNETTE_MS = 250; // B4: the counter's red vignette
/**
 * The Armored Giant's bar and its hits (Part 3 Task 5, the demo's `boss`): the track and its rings, the red fill with
 * its stripes (28 of 32 red) and its light and dark rows, the pale ghost; the fill drops over `drop` ms from contact.
 * A crit: "CRIT!" level over its white number, both from the stop's end; the slash (`slashMs` from
 * contact); the red flash over the window under the words (`flash`: from the stop's end, `peak` alpha easing out).
 */
const GIANT = {
  ring: '#8a2020', border: '#07040a', track: '#2a0608', glow: 'rgba(255, 40, 30, .3)',
  fill: '#ff3a2a', stripe: '#c8201a', light: '#ff8a6a', dark: '#8a1010', ghost: '#fff3b0',
  title: '#ff3a2a', hp: '#efe6d2', crit: '#ff2a1a', number: '#ffffff', outline: '#07040a', slash: ['#ffffff', '#ffd04a'],
  drop: 120, slashMs: 220, flash: { ms: 260, peak: 0.95, rgb: '255, 58, 42' },
};
const FALL_GRAY = 0.65; // B9: the window desaturated to 35 %

// The normal world's opening summon (R6, TL.summon): the winning cells framed, the orbs, the flight and the landing.
const ORB = { r: 16, core: 0.45, spark: 3 }; // spec px: a cell's orb, its white core (× r), a trail spark's size
const ARC = 160; // spec px: the flight's arc peaks this far above the straight line
const SUMMON_DIM = 0.55; // level 3: the window dimmed 55 %
const LETTERBOX = 44; // level 3: the letterbox bars, spec px
const PILLAR = { ms: 400, colors: ['#dfe6f0', '#ffd04a'] }; // level 2 silver, level 3 gold
const RING_MS = 360; // the landing's ring grows to its radius over this
const SUMMON_GOLD = { fill: '#ffd04a', edge: '#07040a', text: '#07040a' }; // the SUMMONED banner (demo: gold, dark text)
/**
 * The sweeping banners (Part 3 Task 6, the demo's `banners`), in the demo's 1080-unit window: the band `h` tall, the
 * big word `word` px with two lines (`top`, `low` px, line height `lh`) `gap` px on its right, `edge`-unit borders in the
 * variant's colour, a `fade` (of the width at each side) to transparent at the edges, `outline` units round the word and
 * a `glow` in its colour. Variants: gold (stages 2–5), red (from stage 6), purple (the boss).
 */
const SWEEP = {
  h: 200, word: 130, top: 56, low: 60, lh: 0.9, gap: 40, edge: 6, fade: 0.2, steps: 8, outline: 7, glow: 30,
  least: 9, // the two small lines never draw under 9 CSS px, however short the window (320×568)
  over: 1.1, // it comes from, and goes to, 110 % of the window's width away
  fill: [7, 4, 10, 0.92], line: '#efe6d2', ink: '#07040a',
  gold: '#ffd04a', red: '#ff3a2a', purple: '#b46aff',
};
/**
 * An opening summon's moments, real ms into its beat (null for any other beat): playback's summonMoments, the one
 * timeline the beat's length, its slow motion and its sounds use too.
 */
export const summonTimes = summonMoments;
/**
 * The merged orb's way from `from` to `to` ({ x, y }, device px) at u (0..1): a quadratic arc whose middle stands `lift`
 * above the straight line's, lowered as needed so the arc never rises above `top`.
 */
export function orbPath(from, to, u, { lift = 0, top = -Infinity } = {}) {
  const mx = (from.x + to.x) / 2;
  const my = (from.y + to.y) / 2;
  // The arc's highest point for a control point at cy (y down): at the ends, or where its slope is 0.
  const highest = cy => {
    const den = from.y - 2 * cy + to.y;
    const k = den > 0 ? clamp01((from.y - cy) / den) : 0;
    return Math.min(from.y, to.y, (1 - k) ** 2 * from.y + 2 * k * (1 - k) * cy + k * k * to.y);
  };
  let cy = my - 2 * Math.max(0, lift);
  if (highest(cy) < top) {
    // the highest control point that keeps the arc at `top` or under it (highest() falls as cy falls)
    let lo = cy;
    let hi = my;
    for (let i = 0; i < 30; i++) {
      const c = (lo + hi) / 2;
      if (highest(c) < top) lo = c; else hi = c;
    }
    cy = Math.min(hi, my);
  }
  const k = clamp01(u);
  return { x: (1 - k) ** 2 * from.x + 2 * k * (1 - k) * mx + k * k * to.x, y: (1 - k) ** 2 * from.y + 2 * k * (1 - k) * cy + k * k * to.y };
}

/**
 * The beat's screen effects at progress t: `shake` (spec px of amplitude) and `rot` (degrees) for the battle window,
 * `flashSoldier` / `flashMonster` (0..1) in `tintSoldier` / `tintMonster` (the monster's is the Lord's too), `vignette`
 * (0..1, the counter's red edges) and `gray` (0..1, the window's desaturation: the fall's). A hit or counter's run on
 * the beat's animation ms (beatClock): from contact, held through the hit-stop. A chest landing in the lane shakes the
 * window (SHAKE.land: a kill's first chest as it lands (rewardPlan), a further chest at TL.drop.land), and TL.heal into a
 * heal's opening the soldier flashes green. The normal world's opening summon (summonTimes) adds three fields:
 * `flashWhite` (0..1, a white flash over the window), `dim` (0..1, the window darkened) and `letterbox` (spec px, the
 * bars' height); it shakes S1 / S2 / S3 by level from its landing and flashes the soldier in its type's colour (GLOW).
 * A bossHit adds `flashRed` (0..1, the window's red flash: a crit's, GIANT.flash).
 * `reduced` (the player's prefers-reduced-motion) turns off the shake and the flashes; the vignette, the grey, the dim
 * and the letterbox stay.
 */
export function beatFx(beat, t, reduced, speed = 1) {
  const fx = { shake: 0, rot: 0, flashSoldier: 0, flashMonster: 0, tintSoldier: TINT.white, tintMonster: TINT.white, vignette: 0, gray: 0 };
  if (!isObj(beat)) return fx;
  const k = num(t);
  const { ms, anim } = beatClock(beat, clamp01(k), reduced, speed);
  const shake = (level, since) => {
    const a = shakeAmp(level, since);
    fx.shake = a.px;
    fx.rot = a.deg;
  };
  const flash = since => (since >= 0 ? clamp01(1 - since / FLASH_MS) : 0);
  switch (beat.e) {
    case 'hit':
    case 'bossHit': {
      const since = anim - TL.hit.contact;
      fx.tintMonster = beat.crit ? TINT.crit : TINT.white;
      fx.flashMonster = since >= 0 && ms - TL.hit.contact < STRUCK_MS ? 1 : 0;
      if (since >= 0) shake(beat.crit ? SHAKE.S2 : SHAKE.S1, since);
      if (beat.e === 'bossHit') {
        // Task 5: a crit on the Giant flashes the window red once its stop is over (real ms)
        const after = ms - TL.hit.contact - TL.hit.bossCritStop;
        const on = beat.crit && after >= 0 && after < GIANT.flash.ms;
        fx.flashRed = on ? GIANT.flash.peak * (1 - easeOut(after / GIANT.flash.ms)) : 0;
      }
      break;
    }
    case 'counter':
    case 'bossCounter': {
      const since = anim - TL.counter.contact;
      fx.tintSoldier = TINT.soldier;
      fx.flashSoldier = flash(since);
      if (since >= 0) shake(SHAKE.S1, since);
      // the vignette in real ms (it is no flash and plays under reduced motion; contact falls at the same real ms)
      const real = ms - TL.counter.contact;
      fx.vignette = real >= 0 ? clamp01(1 - real / VIGNETTE_MS) : 0;
      break;
    }
    case 'monster':
      // B1: S1 as it breaks out of the ground
      shake(SHAKE.S1, anim);
      break;
    case 'kill':
      if (isChestKind(beat.ahead?.chests?.[0]) && anim >= rewardPlan(beat).chest.land) shake(SHAKE.land, anim - rewardPlan(beat).chest.land);
      break;
    case 'heal':
    case 'gold':
    case 'featureChest': {
      const dropped = beat.dropped === true;
      if (!dropped && anim >= TL.drop.land) shake(SHAKE.land, anim - TL.drop.land);
      if (beat.e === 'heal') {
        // FX-09 green as the bar shows the gain, TL.heal into the opening (after the chest's own drop)
        fx.tintSoldier = TINT.heal;
        fx.flashSoldier = flash(anim - chestOpens(beat) - TL.heal);
      }
      break;
    }
    case 'boss':
      if (ms >= TL.boss.quake[0] && ms < TL.boss.quake[1]) fx.shake = 2.5;
      fx.dim = 0.5 * Math.min(span(ms, 0, TL.boss.dim), 1 - span(ms, TL.boss.bar[0], TL.boss.bar[1]));
      if (isObj(beat.banner)) {
        // Task 6: S2 as the boss banner has landed (TL.banner.shake), over the rise's rumble while it is the larger
        const a = shakeAmp(SHAKE.S2, ms - TL.banner.shake);
        if (a.px > fx.shake) Object.assign(fx, { shake: a.px, rot: a.deg });
      }
      break;
    case 'bossFall':
      // in slow motion, then a white flash and it breaks up
      fx.flashMonster = ms < TL.bossFall.slow ? 0.25 : ms < TL.bossFall.flash ? 1 : 1 - span(ms, TL.bossFall.flash, TL.bossFall.flash + 300);
      if (ms >= TL.bossFall.slow && ms < TL.bossFall.flash + 500) fx.shake = 5;
      break;
    case 'fall':
      fx.flashSoldier = k < 0.25 ? 0.8 * (1 - k / 0.25) : 0;
      // B9: the window greys to 35 % saturation at once and gets its colour back over TL.fall.gray (real ms; no flash, so
      // it plays under reduced motion too)
      fx.gray = FALL_GRAY * (1 - span(ms, TL.fall.gray[0], TL.fall.gray[1]));
      break;
    case 'enterFeature':
      if (k >= 0.1 && k < BURN[1] - 0.1) fx.shake = 2.5;
      break;
    case 'takeover':
    case 'empower':
    case 'summon': {
      // Part 3 Task 8: a power-up flashes the window in each token's colour as it arrives, and gold for READY (not
      // under reduced motion).
      const plan = powerPlan(beat);
      if (plan) {
        fx.flashPower = powerFlash(plan, ms);
        break;
      }
      if (beat.e === 'takeover') break;
      // R6's landing (an opening summon with `from` only; any other summon is drawn as before and has no effects here),
      // in real ms (the slow motion is over by then): the window shakes S1 / S2 / S3 by level and the soldier flashes
      // its type's colour. Level 3: a 25 % white flash, and the dim and the letterbox, in over the hold after the merge
      // and out TL.summon.l3Clear after the landing (no flash, so they play under reduced motion).
      const T = summonTimes(beat);
      if (!T) break;
      const since = ms - T.land;
      Object.assign(fx, { flashWhite: 0, dim: 0, letterbox: 0, tintSoldier: pick(GLOW, beat.soldier?.type) ?? GLOW[0] });
      if (since >= 0) shake([SHAKE.S1, SHAKE.S2, SHAKE.S3][T.level - 1], since);
      fx.flashSoldier = flash(since);
      if (T.level === 3) {
        fx.flashWhite = 0.25 * flash(since);
        const clear = T.land + TL.summon.l3Clear;
        const on = span(ms, T.merge, T.flight) * (1 - span(ms, clear, clear + FADE_MS));
        fx.dim = SUMMON_DIM * on;
        fx.letterbox = LETTERBOX * on;
      }
      break;
    }
  }
  if (reduced) Object.assign(fx, { shake: 0, rot: 0, flashSoldier: 0, flashMonster: 0 }, 'flashWhite' in fx ? { flashWhite: 0 } : {},
    'flashRed' in fx ? { flashRed: 0 } : {}, 'flashPower' in fx ? { flashPower: null } : {});
  return fx;
}

/**
 * A power-up's window flash `ms` into its beat (powerPlan's `plan`): the last one begun, a token's arrival in its
 * colour or READY's gold, fading over POWER.flash.ms (at the plan's pace): { rgb, alpha }, or null.
 */
function powerFlash(plan, ms) {
  const starts = plan.tokens.filter(tk => !tk.plain).map(tk => ({ at: tk.arrive, rgb: POWER[tk.kind].flash, peak: POWER.flash.token }));
  if (plan.ready != null) starts.push({ at: plan.ready, rgb: POWER.ready.flash, peak: POWER.flash.ready });
  const age = f => (ms - f.at) * plan.pace;
  const on = starts.filter(f => age(f) >= 0 && age(f) < POWER.flash.ms).at(-1);
  return on ? { rgb: on.rgb, alpha: on.peak * (1 - age(on) / POWER.flash.ms) } : null;
}

/** ms into a reels beat at progress t, to the µs (so 150 / beatMs · beatMs is 150, not 149.99…). */
const spinMs = (beat, t, reduced, speed = 1) => Math.round(beatClock(beat, clamp01(num(t)), reduced, speed).ms * 1000) / 1000;
/**
 * A reels beat's board as the spin plays it: readBoard's, except in a Feature Spin reels beat (an old V6.1 round's),
 * which has no near miss (R4), crystal or soldier, and no crystal count (R7): it only spins and stops (a crystal board
 * there is an empty spin).
 */
function spinRead(cells, world) {
  const read = readBoard(cells);
  if (world !== 'feature') return read;
  const none = { nearMiss: false, soldierMiss: false, missLines: [] };
  return read.win === 3 ? { ...read, win: null, tier: 0, order: [], ...none } : { ...read, ...none };
}
/** Where a reels beat's columns stop (ms): the third 1.2 s late in a near miss, crystal or soldier. */
const stopsOf = spinStops;
/** The reels the welcome screen shows before the first round (display artwork only). */
const WELCOME_REELS = [0, 2, 1, 1, 3, 0, 4, 2, 5];
/** The verdict (ms): the last stop + 120 (a crystal win's frames start here). */
const VERDICT = TL.spin.stops[2] + TL.spin.verdict;
/** easeOutBack: past 1 by ~10 % (at k ≈ 0.6), then back to 1. */
const easeOutBack = (k, c = 1.70158) => 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2;

/**
 * The spin's cabinet effects at progress t of a reels beat (TL.spin, src/playback.js): `shake` (spec px of the cabinet's
 * shake: S1 as the lever is down at 150 ms, S1 × 0.5 at each column's stop, S2 at a crystal win's banner), `dim` (0..1,
 * an empty spin's 30 % darkening of the board, 1270–1520 ms), and a near miss's (from the second stop to the late
 * third): `vignette` (0..1, the scene's edges darkened 50 %), `colFrame` (0..1, column 3's pulsing purple frame),
 * `slowCol3` (column 3 at half speed), `pulse` (the two crystals' scale, 1 ± 0.07; a crystal win's after its banner)
 * and, once column 3 has stopped, `gray` (0..1, the two crystals gone out). A soldier near miss plays the same with the
 * two soldiers waiting on column 3 (they glow gold) and the frame gold (`colGold`). `reduced`: no shake; the rest plays.
 */
export function spinFx(beat, t, reduced, speed = 1) {
  const fx = { shake: 0, dim: 0, vignette: 0, colFrame: 0, colGold: false, slowCol3: false, pulse: 1, gray: 0 };
  if (!isObj(beat) || beat.e !== 'reels') return fx;
  const T = TL.spin;
  const ms = spinMs(beat, t, reduced, speed);
  const read = spinRead(beat.cells, beat.world);
  const hits = [[SHAKE.S1, T.lever[1], 1], ...stopsOf(read).map(at => [SHAKE.S1, at, 0.5])];
  if (read.win === 3) {
    const banner = featureBannerMs(read);
    hits.push([SHAKE.S2, banner, 1]);
    if (ms >= banner) fx.pulse = 1 + PULSE * Math.sin((2 * Math.PI * (ms - banner)) / PULSE_MS);
  }
  for (const [level, at, k] of hits) fx.shake = Math.max(fx.shake, k * shakeAmp(level, ms - at).px);
  if (read.nearMiss || read.soldierMiss) {
    const [a, z] = [T.stops[1], T.nearMiss.stop3];
    fx.colGold = read.soldierMiss;
    if (ms >= a && ms < z) {
      fx.slowCol3 = true;
      fx.colFrame = 0.7 + 0.3 * Math.cos((2 * Math.PI * (ms - a)) / COL_FRAME_MS);
      fx.pulse = 1 + PULSE * Math.sin((2 * Math.PI * (ms - a)) / PULSE_MS);
    }
    fx.vignette = ms < a ? 0 : ms < z ? span(ms, a, a + FADE_MS) : 1 - span(ms, z, z + FADE_MS);
    if (ms >= z) fx.gray = span(ms, z, z + FADE_MS);
  } else if (read.win == null) {
    const [a, z] = T.dim;
    fx.dim = ms > a && ms < z ? Math.min(span(ms, a, a + DIM.in), 1 - span(ms, z - DIM.out, z)) : 0;
  }
  if (reduced) fx.shake = 0;
  return fx;
}

/**
 * The lever at progress t of a beat: a reels beat (every round starts with one, however it was started) pulls it down
 * (TL.spin.lever, ease-in) and lets it back up (TL.spin.back, on a back curve: ~10 % past the top, so `swing` dips to
 * about −0.1, then 0). `swing` −0.1..1 (down at 1); `reduced` (prefers-reduced-motion): no swing, the knob lights instead.
 */
export function leverFx(beat, t, reduced, speed = 1) {
  if (!isObj(beat) || beat.e !== 'reels') return { swing: 0, flash: 0 };
  const T = TL.spin;
  const ms = spinMs(beat, t, reduced, speed);
  const p = ms < T.lever[1] ? easeIn(span(ms, T.lever[0], T.lever[1])) : 1 - easeOutBack(span(ms, T.back[0], T.back[1]));
  return reduced ? { swing: 0, flash: 0.6 * Math.max(0, p) } : { swing: p, flash: 0 };
}

/** Any value as a SceneState with every field present and of the right kind. */
function normalize(raw) {
  const s = isObj(raw) ? raw : {};
  const arr = v => (Array.isArray(v) ? v : []);
  return {
    world: s.world === 'feature' ? 'feature' : 'normal',
    reels: Array.isArray(s.reels) ? s.reels : null,
    featureReels: Array.isArray(s.featureReels) ? s.featureReels : null,
    soldier: isObj(s.soldier) ? s.soldier : null,
    queue: arr(s.queue).filter(isObj),
    monster: isObj(s.monster) ? s.monster : null,
    kills: num(s.kills),
    stage: num(s.stage, 1),
    streak: num(s.streak),
    streakMult: num(s.streakMult, 100),
    total: num(s.total),
    featureTier: num(s.featureTier),
    banner: typeof s.banner === 'string' ? s.banner : null,
    paused: arr(s.paused).filter(isObj),
    boss: isObj(s.boss) ? s.boss : null,
    legion: isObj(s.legion) ? s.legion : null,
    coffins: Math.max(0, Math.trunc(num(s.coffins))),
    bossTrail: isObj(s.bossTrail) ? s.bossTrail : null,
    boost: isObj(s.boost) ? s.boost : null,
    waiting: s.waiting === true,
    held: isObj(s.held) ? s.held : null,
    marks: { foe: isObj(s.marks?.foe) ? s.marks.foe : null, sol: isObj(s.marks?.sol) ? s.marks.sol : null },
    payIn: isObj(s.payIn) ? s.payIn : null,
  };
}

/** Whether (x, y), CSS px over the canvas, is on the lever of a scene's layout(). */
export function leverHit(layout, x, y) {
  const b = layout?.lever;
  return !!b && x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h;
}

// ---------- the scene ----------

/**
 * `reducedMotion`: true or false, or left out to follow prefers-reduced-motion. `now`: a clock for the ambient
 * embers and the fighters' idle frames only; everything a beat draws comes from (state, beat, t) alone, so the same
 * arguments at the same clock draw the same frame. `kingdom`, `hellfire`: the two worlds' background images (one that
 * has not loaded yet is painted in at the first frame after it has).
 */
export function createScene(canvas, { reducedMotion, now = () => globalThis.performance?.now() ?? 0, lineRoom = 0, kingdom = null, hellfire: inferno = null } = {}) {
  const ctx = canvas.getContext('2d');
  let L = null;
  const backdrops = new Map();
  let cabinetHalo;
  const chromes = new Map(); // the room, the cabinet and the window's frame, per world
  let leverOn = false;
  let spd = 1; // the speed the beat being drawn plays at (render's 4th argument): its clock is beatMs(beat, spd)
  let reward = null; // this frame's kill reward { look, plan, at }, placed by drawLane; its flight is drawn by render over the stats bar
  let hudStreakAt = null; // where this frame's stats bar drew the streak's rate: its centre and its size { x, y, size }
  let hudTotalAt = null; // where this frame's stats bar drew its total's number: its centre { x, y }
  const motionQuery = reducedMotion === undefined ? globalThis.matchMedia?.('(prefers-reduced-motion: reduce)') : null;
  const reduced = () => (reducedMotion === undefined ? !!motionQuery?.matches : !!reducedMotion);

  function resize() {
    const dpr = globalThis.devicePixelRatio || 1;
    const r = canvas.getBoundingClientRect();
    const W = Math.max(1, Math.round(r.width * dpr));
    const H = Math.max(1, Math.round(r.height * dpr));
    if (canvas.width !== W) canvas.width = W;
    if (canvas.height !== H) canvas.height = H;
    ctx.imageSmoothingEnabled = false; // resizing the backing store resets it
    const area = canvas.closest?.('.play-area');
    L = computeLayout(W, H, dpr, lineRoom);
    if (area) placeSpeed(area, dpr);
    backdrops.clear();
    chromes.clear();
    cabinetHalo = null;
  }

  /**
   * The speed button: in the battle window's top-right corner (the owner's place: the labels, the banners and the boss
   * meter keep clear of it), or, on a small phone (at most SMALL_PHONE CSS px wide) or wherever it would reach down into
   * the fighters' labels, in the top bar before the mute button (as it was before), the window keeping no room for it.
   * Moved only when its place changes; its size in the window is measured there (remembered while it is out).
   */
  let speedInWindow = null; // [w, h] CSS px
  function placeSpeed(area, dpr) {
    const doc = canvas.ownerDocument ?? globalThis.document;
    const speed = doc?.getElementById?.('speed-btn');
    const mute = doc?.getElementById?.('mute-btn');
    const home = canvas.parentElement;
    if (!speed || !home) return;
    if (speed.parentElement === home || !speedInWindow) {
      if (speed.parentElement !== home) home.append(speed);
      speedInWindow = [speed.offsetWidth, speed.offsetHeight];
    }
    // Over the tallest monster, its type line can step aside from the button (drawLabels), its HP number and bar cannot.
    const B = labelBlock(L);
    const numberTop = labelsTopOf(L) + B.typeH + B.gap;
    const monsterRight = L.platforms[4] + (PLATFORM_W / 2) * L.s + B.barW / 2;
    const covers = L.laneTop + L.hudH + (speedInWindow[1] + 3) * dpr > numberTop && L.laneX + L.laneW - (speedInWindow[0] + 4) * dpr < monsterRight;
    const out = !!mute && (L.W / dpr <= SMALL_PHONE || covers);
    if (out) {
      if (speed.parentElement === home) mute.before(speed);
      L.speedOut = true;
      return;
    }
    if (speed.parentElement !== home) {
      home.append(speed);
      speedInWindow = [speed.offsetWidth, speed.offsetHeight];
    }
    L.speedWidth = (speedInWindow[0] + 8) * dpr;
    L.speedHeight = (speedInWindow[1] + 6) * dpr;
    L.speedBottom = L.laneTop + L.hudH + L.speedHeight;
    area.style.setProperty('--speed-top', (L.laneTop + L.hudH) / dpr + 'px');
    area.style.setProperty('--speed-right', (L.W - L.laneX - L.laneW) / dpr + 'px');
  }

  const landscapes = { normal: kingdom, feature: inferno };
  // Kept until the next resize; one painted without its landscape (still loading, or past boot's 8 s wait for it) is
  // painted again at the first frame after the landscape arrives.
  function backdrop(world) {
    const art = landscapes[world];
    let b = backdrops.get(world);
    if (!b || (!b.art && art?.naturalWidth)) backdrops.set(world, b = { canvas: paintBackdrop(world, L, art), art: !!art?.naturalWidth });
    return b.canvas;
  }
  function chrome(world) {
    if (!chromes.has(world)) chromes.set(world, paintChrome(world, L));
    return chromes.get(world);
  }

  // Bake both shadows once per layout so the light follows the crest and shoulders.
  function recruitmentHalo() {
    if (cabinetHalo) return cabinetHalo;
    const mask = document.createElement('canvas');
    mask.width = L.W;
    mask.height = L.H;
    paintCabinet(mask.getContext('2d'), L, CAB_GLOW.feature, false);
    cabinetHalo = document.createElement('canvas');
    cabinetHalo.width = L.W;
    cabinetHalo.height = L.H;
    const g = cabinetHalo.getContext('2d');
    for (const [color, blur] of [['#a628ff', 6], ['#cf65ff', 3], ['#f7d7ff', 1]]) {
      g.shadowColor = color;
      g.shadowBlur = blur * L.rs;
      g.drawImage(mask, 0, 0);
    }
    g.shadowColor = 'transparent';
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(mask, 0, 0);
    return cabinetHalo;
  }

  /** Runs draw() at `alpha` (multiplied into the current alpha). */
  function faded(alpha, draw) {
    if (alpha <= 0) return;
    ctx.save();
    ctx.globalAlpha *= Math.min(1, alpha);
    draw();
    ctx.restore();
  }
  const snap = v => Math.round(v / L.s) * L.s; // whole art pixels
  /** Spec font px to device px (the spec's 24 px is today's damage number, L.font × 1.3). */
  const specFont = px => Math.round((L.font * px) / 18.5);

  // ----- text: integer device pixels, a dark outline under light letters -----
  function text(str, x, y, { size = L.font, color = '#efe6d2', align = 'left', weight = 800, stroke = 'rgba(6, 4, 10, .9)', family = FONT, line = Math.max(2, Math.round(size / 4)) } = {}) {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    if (stroke) {
      ctx.lineJoin = 'round';
      ctx.lineWidth = line;
      ctx.strokeStyle = stroke;
      ctx.strokeText(str, Math.round(x), Math.round(y));
    }
    ctx.fillStyle = color;
    ctx.fillText(str, Math.round(x), Math.round(y));
  }
  const textWidth = (str, size = L.font, weight = 800, family = FONT) => {
    ctx.font = `${weight} ${size}px ${family}`;
    return Math.ceil(ctx.measureText(str).width);
  };
  /** A number or word floating up from (x, y) over part [a, 1] of the beat, fading at the end. */
  function popup(str, x, y, t, a, { size = Math.round(L.font * 1.3), color = '#ffffff', rise = 14, weight = 900, stroke, left = L.laneX } = {}) {
    if (t < a) return;
    const k = span(t, a, 1);
    const half = textWidth(str, size, weight) / 2 + L.pad;
    // Kept inside the window, and right of `left` where it fits there.
    const cx = Math.max(L.laneX + half, Math.min(Math.max(x, left + half), L.laneX + L.laneW - half));
    const floor = L.laneTop + L.hudH + Math.round(size * 0.6); // never over the HUD row
    faded(span(t, a, a + 0.06) * (1 - span(t, 0.8, 1)), () => {
      text(str, cx, Math.max(floor, y - snap(easeOut(k) * rise * L.s)), { size, color, align: 'center', weight, stroke });
    });
  }

  const lineGap = () => Math.max(1, Math.round(L.font * 0.1));
  /** A stack of floating lines' rows (each line's height by its size at the top of its pop), its height and its last row's. */
  function stackOf(lines) {
    const rows = lines.map(l => ({ ...l, size: l.size ?? specFont(24), weight: l.weight ?? 900 }))
      .map(r => ({ ...r, h: Math.round(r.size * Math.max(1, r.pop ?? 1) * 1.15) }));
    return { rows, h: rows.reduce((sum, r) => sum + r.h, 0) + (rows.length - 1) * lineGap(), last: rows[rows.length - 1].h };
  }
  /**
   * Where a stack whose top may go no higher than `ceil` starts (its last line's centre), so that it rises to `ceil`:
   * up to the full rise (`rise` spec px) lower, as far as the room down to the platforms' bottom allows.
   */
  function risingTo(lines, ceil, rise = 40) {
    const { h, last } = stackOf(lines);
    const drop = clamp(L.py + PLATFORM_H * L.s - (ceil + h), Math.round(20 * L.sp), Math.round(rise * L.sp));
    return ceil + drop + h - last / 2;
  }
  /**
   * Lines of floating text, top to bottom (`str`, and each its own `size`, `color`, `pop`, `weight`, and `family` and
   * `stroke` where not the default face), the last centred at (x, y), `age` ms after they appeared. Each pops to its
   * `pop` scale and back over the first 120 ms; together they rise `rise` spec px over `life` ms (ease-out) and fade
   * over its last quarter. Each line stays between `left` and `right` (device px; the lane, by default) where it fits,
   * and the stack's top no higher than `ceil` (under the stats bar by default).
   */
  function floatLines(lines, x, y, age, { life = 800, rise = 40, left = null, right = null, ceil = null } = {}) {
    if (!(age >= 0 && age < life) || !lines.length) return;
    const gap = lineGap();
    const { rows, h, last } = stackOf(lines);
    const ceiling = ceil ?? L.laneTop + L.hudH + gap;
    const start = Math.max(ceiling, y + last / 2 - h);
    const travel = Math.min(rise * L.sp, start - ceiling);
    let top = start - easeOut(age / life) * travel;
    faded(1 - span(age, life * 0.75, life), () => {
      for (const r of rows) {
        const px = !reduced() && age < 120 ? Math.round(r.size * (1 + ((r.pop ?? 1) - 1) * Math.sin((Math.PI * age) / 120))) : r.size;
        // Between `left` and `right` where it fits there, else anywhere in the lane (the lane wins: never clipped).
        const half = textWidth(r.str, px, r.weight, r.family) / 2;
        const laneLo = L.laneX + L.pad + half;
        const laneHi = Math.max(laneLo, L.laneX + L.laneW - L.pad - half);
        const lo = Math.max(laneLo, (left ?? -Infinity) + half);
        const hi = Math.min(laneHi, (right ?? Infinity) - half);
        faded(r.alpha ?? 1, () => {
          text(r.str, lo <= hi ? clamp(x, lo, hi) : clamp(x, laneLo, laneHi), top + r.h / 2,
            { size: px, color: r.color ?? '#ffffff', align: 'center', weight: r.weight, family: r.family, stroke: r.stroke });
        });
        top += r.h + gap;
      }
    });
  }
  /** FX-09's glow: a round light of radius `r` (device px) in `color` at strength `a`, as four nested discs. */
  function bodyGlow(x, y, r, color, a) {
    if (!(a > 0 && r > 0)) return;
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = color;
    ctx.globalAlpha = base * a * 0.11;
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(x, y, r * (1 - i * 0.22), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * FX-06's slash round (x, y), `age` ms after contact: an arc of radius `r` (device px) sweeping 125° over the top in
   * 90 ms, `thick` at its head tapering to nothing at its tail, over a wider faint glow in `glow` (so a white slash still
   * shows over a white flash); then it fades over 60 ms.
   */
  function slash(x, y, age, { r, thick, color, glow }) {
    const SWEEP = 90;
    const FADE = 60;
    if (!(age >= 0 && age < SWEEP + FADE)) return;
    const a0 = (-150 * Math.PI) / 180;
    const head = a0 + ((125 * Math.PI) / 180) * easeOut(Math.min(1, age / SWEEP));
    const base = ctx.globalAlpha;
    const fade = 1 - span(age, SWEEP, SWEEP + FADE);
    const N = 6;
    const seg = (head - a0) / N;
    ctx.save();
    ctx.strokeStyle = glow;
    ctx.globalAlpha = base * 0.45 * fade;
    ctx.lineWidth = Math.max(2, thick * 2.2);
    ctx.beginPath();
    ctx.arc(x, y, r, a0 + 2 * seg, head);
    ctx.stroke();
    ctx.strokeStyle = color;
    ctx.globalAlpha = base * fade;
    for (let i = 0; i < N; i++) {
      ctx.lineWidth = Math.max(1, (thick * (i + 1)) / N);
      ctx.beginPath();
      ctx.arc(x, y, r, a0 + i * seg, a0 + (i + 1) * seg);
      ctx.stroke();
    }
    ctx.restore();
  }

  /**
   * A crit's slash across the Armored Giant (the demo's): a stepped pixel diagonal from top right to bottom left, white
   * with a gold lower edge, 60 cells of about `size` / 60 device px square about (x, y), held for GIANT.slashMs from
   * contact (`age`: real ms since it).
   */
  function giantSlash(x, y, size, age) {
    if (!(age >= 0 && age < GIANT.slashMs)) return;
    const c = Math.max(1, Math.round(size / 60));
    const x0 = Math.round(x - 30 * c);
    const y0 = Math.round(y - 30 * c);
    ctx.save();
    GIANT.slash.forEach((color, k) => {
      const [from, w] = k === 0 ? [58, 3] : [61, 2];
      ctx.fillStyle = color;
      for (let i = 0; i < 60; i++) ctx.fillRect(x0 + (from - i) * c, y0 + i * c, w * c, 2 * c);
    });
    ctx.restore();
  }

  /** FX-07: a gold four-point star `size` device px across at (x, y), spinning half a turn and growing, gone in 350 ms. */
  function critStar(x, y, age, size) {
    const LIFE = 350;
    if (!(age >= 0 && age < LIFE)) return;
    const k = age / LIFE;
    const R = (size / 2) * (0.6 + 0.7 * easeOut(k));
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.translate(Math.round(x), Math.round(y));
    ctx.rotate(Math.PI * k);
    ctx.globalAlpha = base * (1 - span(k, 0.6, 1));
    // each arm in three steps narrowing to its point, gold with a pale core (it reads over a gold flash)
    for (const [color, f] of [[TINT.crit, 1], ['#FFF6D0', 0.45]]) {
      ctx.fillStyle = color;
      for (let arm = 0; arm < 4; arm++) {
        for (const [a, b, w] of [[0, 0.45, 0.36], [0.45, 0.75, 0.2], [0.75, 1, 0.08]]) ctx.fillRect(R * a * f, -(R * w * f) / 2, R * (b - a) * f, R * w * f);
        ctx.rotate(Math.PI / 2);
      }
    }
    ctx.restore();
  }

  /** FX-08: 8 thin shards (`burst` of `seed`) flying from (x, y) away from the attacker (`dir` 1: right, −1: left), 300 ms. */
  function debris(seed, x, y, age, dir, color) {
    if (!(age >= 0 && age < 300)) return;
    const parts = burst(seed, 8, age, { angle: [-70, 15], speed: [260, 520], gravity: 900, life: [220, 300], size: [8, 16], spin: 720 });
    const th = Math.max(1, Math.round(L.s * 0.75));
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = color;
    for (const p of parts) {
      if (p.alpha <= 0) continue;
      const len = Math.max(2 * th, Math.round(p.size * L.sp));
      ctx.save();
      ctx.translate(Math.round(x + dir * p.x * L.sp), Math.round(y + p.y * L.sp));
      ctx.rotate((dir * p.rot * Math.PI) / 180);
      ctx.globalAlpha = base * p.alpha;
      ctx.fillRect(-len / 2, -th / 2, len, th);
      ctx.restore();
    }
    ctx.restore();
  }

  function shockwave(x, y, age, seed) {
    if (!(age >= 0 && age < 300)) return;
    const k = age / 300;
    ctx.save();
    ctx.globalAlpha *= 1 - k;
    ctx.strokeStyle = CLAWS.purple;
    ctx.lineWidth = Math.max(1, Math.round((1 - k) * 7 * L.sp));
    ctx.beginPath();
    ctx.arc(x, y, (8 + 42 * easeOut(k)) * L.sp, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
    if (seed != null && !reduced()) debris(seed, x, y, age, -1, CLAWS.purple);
  }

  function wingGust(x, y, age, color) {
    if (!(age >= 0 && age < 240)) return;
    const k = age / 240;
    const travel = reduced() ? 0 : (12 - 36 * easeOut(k)) * L.sp;
    ctx.save();
    ctx.globalAlpha *= 1 - k;
    ctx.lineCap = 'round';
    for (const r of [30, 41]) {
      for (const [tint, thickness] of [[color, 6], ['#fffce5', 2]]) {
        ctx.strokeStyle = tint;
        ctx.lineWidth = Math.max(1, thickness * L.sp);
        ctx.beginPath();
        ctx.arc(x + travel + 32 * L.sp, y, r * L.sp, Math.PI - .67, Math.PI + .67);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** B4's claws at (x, y): three parallel arcs raked down across the body in 90 ms (`age` ms from contact), fading over 200 ms. */
  function claws(x, y, age, color) {
    const RAKE = 90;
    const FADE = 200;
    if (!(age >= 0 && age < RAKE + FADE)) return;
    const R = 40 * L.sp;
    const gap = Math.max(2, 9 * L.sp);
    // concentric arcs from the upper right to the lower left, their middles over (x, y)
    const cx = x + R * 0.64;
    const cy = y + R * 0.77;
    const a1 = (265 * Math.PI) / 180;
    const a0 = (195 * Math.PI) / 180;
    const head = a1 - (a1 - a0) * easeOut(Math.min(1, age / RAKE));
    const base = ctx.globalAlpha;
    const fade = 1 - span(age, RAKE, RAKE + FADE);
    const w = Math.max(2, Math.round(4 * L.sp));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineCap = 'round';
    for (const [alpha, width] of [[0.3, w * 2.5], [1, w]]) {
      ctx.globalAlpha = base * alpha * fade;
      ctx.lineWidth = width;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.arc(cx, cy, R + i * gap, head, a1);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  /** B4's red vignette on the window's edges, up to 30 % at `k` = 1: four nested frames, the edge under all four. */
  function vignette(k) {
    if (!(k > 0)) return;
    const { x, y, w, h } = insideOf(L);
    const band = Math.max(2, Math.round(Math.min(w, h) * 0.03));
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = '#FF3030';
    ctx.globalAlpha = base * k * 0.085; // 1 − (1 − 0.085)⁴ ≈ 0.3 where all four frames lie
    for (let i = 1; i <= 4; i++) {
      const d = band * i;
      ctx.fillRect(x, y, w, d);
      ctx.fillRect(x, y + h - d, w, d);
      ctx.fillRect(x, y + d, d, h - 2 * d);
      ctx.fillRect(x + w - d, y + d, d, h - 2 * d);
    }
    ctx.restore();
  }

  /** R6 level 3's letterbox: dark bars `px` spec px tall along the inside's top and bottom (unshaken). */
  function letterbox(px) {
    if (!(px > 0)) return;
    const { x, y, w, h } = insideOf(L);
    const bar = Math.min(Math.round(px * L.sp), Math.floor(h / 4));
    ctx.fillStyle = '#07040a';
    ctx.fillRect(x, y, w, bar);
    ctx.fillRect(x, y + h - bar, w, bar);
  }

  /** Spec px to device px for a particle: at least `least` device px (an art pixel), so it still reads. */
  const dot = (px, least = L.s) => Math.max(least, Math.round(px * L.sp));

  /**
   * FX-10: the monster breaks into `n` bone shards (`burst` of `seed`) from (x, y), `ms` into the kill: rectangles of 3–6
   * spec px, spinning, falling onto the ground at `floor` (device px) and lying there; `alpha` fades them.
   */
  function boneShards(seed, x, y, floor, ms, alpha, n = 14) {
    if (!(ms >= 0 && alpha > 0)) return;
    const parts = burst(seed, n, ms, { angle: [-165, -15], speed: [200, 420], gravity: 1100, floor: Math.max(0, (floor - y) / L.sp),
      life: [1e9, 1e9], size: [3, 6], spin: 540, fade: false });
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = BONE_SHARD;
    ctx.globalAlpha = base * alpha;
    for (const p of parts) {
      // (two art px long at least: smaller, a shard reads as one more soul)
      const w = dot(p.size, 2 * L.s);
      const h = Math.max(L.s, Math.round(w * 0.5));
      ctx.save();
      ctx.translate(Math.round(x + p.x * L.sp), Math.round(Math.min(floor - h / 2, y + p.y * L.sp)));
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();
  }

  /** FX-11: 24 souls rising from the body at (x, y) over TL.kill.souls, white turning soul-green as they go. */
  function souls(seed, x, y, ms) {
    const [from, to] = TL.kill.souls;
    if (!(ms >= from && ms < to)) return;
    const base = ctx.globalAlpha;
    ctx.save();
    for (let i = 0; i < 24; i++) {
      const r = j => rand(seed, 8 * i + j);
      const start = from + r(0) * 200;
      const life = (to - start) * (0.7 + 0.3 * r(1));
      const age = ms - start;
      if (!(age >= 0 && age < life)) continue;
      const k = age / life;
      const sx = x + ((r(2) * 2 - 1) * 24 + Math.sin(k * Math.PI * 2 + r(3) * 6) * 5) * L.sp;
      const sy = y + ((r(4) * 2 - 1) * 12 - easeOut(k) * (70 + 50 * r(5))) * L.sp;
      const size = dot(3 + 2 * r(6));
      ctx.fillStyle = k < 0.3 ? '#FFFFFF' : k < 0.6 ? '#C4FFE3' : CLAWS.soul;
      ctx.globalAlpha = base * (1 - span(k, 0.7, 1));
      ctx.fillRect(Math.round(sx - size / 2), Math.round(sy - size / 2), size, size);
    }
    ctx.restore();
  }

  /** B1's ripple: an ellipse in `color` growing round the feet at (x, y) for TL.rise.ripple ms, fading as it goes. */
  function ripple(x, y, ms, color) {
    const len = TL.rise.ripple;
    if (!(ms >= 0 && ms < len)) return;
    const k = ms / len;
    const rx = lerp(10, 70, easeOut(k)) * L.sp;
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = base * (1 - k);
    ctx.lineWidth = Math.max(1, Math.round(4 * L.sp));
    ctx.beginPath();
    ctx.ellipse(Math.round(x), Math.round(y), rx, rx * 0.28, 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  /**
   * FX-04: 14 clods out of the ground at the feet (x, y): 7 of dirt thrown up and falling back onto the ground, 7 glowing
   * points in `color` rising.
   */
  function clods(seed, x, y, ms, color) {
    if (!(ms >= 0)) return;
    const dirt = burst(seed, 7, ms, { angle: [-155, -25], speed: [140, 300], gravity: 1200, floor: 0, life: [460, 540], size: [4, 7], spin: 360 });
    const glowing = burst(seed + 1, 7, ms, { angle: [-120, -60], speed: [50, 130], life: [380, 520], size: [3, 5], stagger: 80 });
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = '#4a3826';
    for (const p of dirt) {
      if (p.alpha <= 0) continue;
      const w = dot(p.size, 2 * L.s);
      ctx.globalAlpha = base * p.alpha;
      ctx.fillRect(Math.round(x + p.x * L.sp - w / 2), Math.round(y + p.y * L.sp - w), w, w);
    }
    ctx.fillStyle = color;
    for (const p of glowing) {
      if (p.alpha <= 0) continue;
      const w = dot(p.size);
      const px = Math.round(x + p.x * L.sp - w / 2);
      const py = Math.round(y + p.y * L.sp - w);
      ctx.globalAlpha = base * p.alpha * 0.3;
      ctx.fillRect(px - w / 2, py - w / 2, 2 * w, 2 * w);
      ctx.globalAlpha = base * p.alpha;
      ctx.fillRect(px, py, w, w);
    }
    ctx.restore();
  }

  /** B9's dust: 10 grey puffs (α .5) spreading slowly from the fallen soldier's feet at (x, y), `ms` animation ms in. */
  function dust(seed, x, y, ms) {
    if (!(ms >= 0)) return;
    const base = ctx.globalAlpha;
    ctx.save();
    ctx.fillStyle = '#8a8478';
    for (let i = 0; i < 10; i++) {
      const r = j => rand(seed, 8 * i + j);
      const start = 60 + r(0) * 260;
      const life = 520 + r(1) * 260;
      const age = ms - start;
      if (!(age >= 0 && age < life)) continue;
      const k = age / life;
      const dir = i % 2 ? 1 : -1;
      const px = x + (dir * (6 + 26 * r(2)) * (0.3 + 0.7 * easeOut(k)) + (r(3) * 2 - 1) * 6) * L.sp;
      const py = y - (2 + 6 * r(4) + 14 * easeOut(k)) * L.sp;
      ctx.globalAlpha = base * 0.5 * (1 - easeIn(k));
      ctx.beginPath();
      ctx.arc(Math.round(px), Math.round(py), Math.max(L.s, lerp(5, 13, easeOut(k)) * L.sp), 0, 2 * Math.PI);
      ctx.fill();
    }
    ctx.restore();
  }

  /** B9: the battle window's inside greyed by `k` (0..1): a grey fill in 'saturation' (its hue and light stay). */
  function desaturate(k) {
    if (!(k > 0)) return;
    const { x, y, w, h } = insideOf(L);
    ctx.save();
    ctx.globalCompositeOperation = 'saturation';
    ctx.globalAlpha = Math.min(1, k);
    ctx.fillStyle = '#808080';
    ctx.fillRect(x, y, w, h);
    ctx.restore();
  }

  const shownHp = hp => String(Math.max(0, Math.round(num(hp))));

  // ----- the cabinet: reels and lever -----
  /**
   * The reels in the cabinet's three column windows, showing `cells`. Still (no `spin`), a winning board's cells are
   * lit (readBoard's order, so a stored board with no line lights every copy): gold, purple for crystals; and so is the
   * marker under their columns. `spin` { ms, fx, world } is a reels beat `ms` in (TL.spin) with its spinFx, from the
   * columns' start (render draws the board on screen before the spin, still, until then): each column spins (its
   * symbols stretched and faint) and stops on `cells`, landing low by the overshoot and settling; a nudge's column 3
   * stops one cell off and slides into place; a near miss's two crystals pulse and glow while column 3 runs slow in its
   * purple frame, then go grey; an empty spin's board dims; a crystal win's cells are framed in purple one by one from
   * the verdict, each bumping twice, the others dimmed. A soldier win shows its plain board (its frames are the
   * summon's). `summon` { ms, order, head, land } is an opening summon `ms` into its beat (summonTimes): its winning
   * cells (`order`) framed in gold one by one from 0 ms, each bumping twice, the others dimmed until the landing; from
   * `head` the winning cells are empty (they have left as orbs).
   */
  function drawReels(cells, hell, spin = null, summon = null) {
    const r = L.rs;
    const ox = L.cabX;
    const oy = L.cabY;
    const P = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(ox + x * r, oy + y * r, w * r, h * r); };
    const valid = list => (Array.isArray(list) && list.length === 9 ? list.map(c => (pick(ASSETS.symbols, c) ? c : null)) : null);
    const shown = valid(cells);
    const read = spin ? spinRead(cells, spin.world) : readBoard(cells);
    const T = TL.spin;
    const ms = spin ? num(spin.ms) : summon ? num(summon.ms) : 0;
    const fx = spin?.fx ?? spinFx(null, 0, true);
    const drum = hell ? DRUM.hell : DRUM.normal;
    const light = read.win === 3 && !summon ? CELL_LIGHT.purple : CELL_LIGHT.gold;
    // The lit cells and when each was framed (still: long ago); a crystal win's from the verdict, k·TL.spin.frame apart;
    // a summon's from 0 ms, k·TL.summon.frame apart.
    const framed = summon ? new Map(summon.order.map((i, k) => [i, k * TL.summon.frame]))
      : !spin ? new Map(read.order.map(i => [i, -Infinity]))
        : read.win === 3 && ms >= VERDICT ? new Map(read.order.map((i, k) => [i, VERDICT + k * T.frame])) : new Map();
    const losers = summon ? LOSER * (1 - span(ms, summon.land, summon.land + FADE_MS))
      : spin && read.win === 3 && ms >= VERDICT ? LOSER : 0;
    const gone = i => summon && ms >= summon.head && framed.has(i); // a winning cell its orb has left
    const glows = []; // the framed cells' places (art px), for their glow after the columns
    const stops = stopsOf(read);
    const waits = new Set(read.missLines.flatMap(l => l.slice(0, 2))); // a soldier near miss's two soldiers per line
    const over = OVERSHOOT;
    /** The bump of a cell framed `since` ms ago: 1 → 1.14 → 1 twice, TL.spin.bump each. */
    const bump = since => {
      if (!(since >= 0 && since < 2 * T.bump)) return 1;
      const k = (since % T.bump) / T.bump;
      return 1 + BUMP * (k < 0.35 ? easeOut(k / 0.35) : 1 - easeInOut((k - 0.35) / 0.65));
    };
    /**
     * Symbol `sym` in the cell whose top is device px `top`, scaled about its centre (`stretch` more tall); `gray` lays
     * a grey silhouette over it (drawSprite's flash, so no canvas filter is needed).
     */
    const symbolAt = (sym, x, top, { scale = 1, stretch = 1, alpha = 1, gray = 0 } = {}) => {
      const size = CHEST * r;
      const left = ox + (x + 1) * r;
      const opts = gray > 0 ? { alpha, flash: GRAY.flash * gray, tint: GRAY.tint } : { alpha };
      if (scale === 1 && stretch === 1) return drawInBox(ctx, ASSETS.symbols[sym], left, top + r, size, opts);
      ctx.save();
      ctx.translate(left + size / 2, top + r + size / 2);
      ctx.scale(scale, scale * stretch);
      drawInBox(ctx, ASSETS.symbols[sym], -size / 2, -size / 2, size, opts);
      ctx.restore();
    };
    /** How far column `col` has run at `at` ms, in cells (a near miss's column 3, either kind, at half speed from stop 2). */
    const travel = (col, at) => {
      const run = Math.max(0, at - T.spin);
      const slow = col === 2 && (read.nearMiss || read.soldierMiss) ? Math.max(0, at - T.stops[1]) : 0;
      return (run - slow / 2) * SPIN_CELLS + (at >= T.spin ? col * 0.37 : 0); // the columns out of step once they run
    };
    for (let col = 0; col < 3; col++) {
      const x = COL_X[col] + 1; // the window's inside: CELL wide, 3 CELL tall
      const y = COL_Y + 1;
      const top = oy + y * r;
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox + x * r, top, CELL * r, 3 * CELL * r);
      ctx.clip();
      P(x, y, CELL, 3 * CELL, drum);
      let lit = false;
      if (spin && ms < stops[col]) {
        // A strip of symbols running down the column: stretched and faint while it spins.
        const pos = travel(col, ms);
        const base = Math.floor(pos);
        const off = Math.round((pos - base) * CELL * r);
        const blur = { stretch: BLUR.stretch, alpha: BLUR.alpha };
        for (let k = -1; k < 3; k++) {
          const sym = Math.floor(hash((base - k) * 7 + col * 101) * ASSETS.symbols.length);
          symbolAt(sym, x, top + k * CELL * r + off, blur);
        }
      } else {
        // Stopped: it lands low by the overshoot and settles (TL.spin.settle).
        const since = spin ? ms - stops[col] : Infinity;
        const drop = since < T.settle ? Math.round(over * Math.sin((Math.PI * since) / T.settle) * r) : 0;
        // A nudge's column 3: one cell off until TL.spin.nudge[0], then it slides into place and lands past it, settling.
        const nudge = spin && col === 2 && read.nudge && ms < T.nudge[1] ? read.nudge : null;
        if (nudge) {
          const k = span(ms, T.nudge[0], T.nudge[1]);
          const p = k < 0.6 ? easeIn(k / 0.6) : 1 + (over / CELL) * Math.sin((Math.PI * (k - 0.6)) / 0.4);
          const down = nudge.dir === 'down';
          const strip = down ? [cells[2], ...nudge.col] : [...nudge.col, cells[8]];
          strip.forEach((sym, k2) => {
            const at = down ? k2 - 1 + p : k2 - p;
            if (pick(ASSETS.symbols, sym)) symbolAt(sym, x, top + Math.round(at * CELL * r) + drop);
          });
        } else {
          for (let row = 0; row < 3; row++) {
            const i = row * 3 + col;
            const sym = shown ? shown[i] : null;
            const cy = y + row * CELL;
            const at = framed.get(i);
            const empty = gone(i);
            const on = at !== undefined && ms >= at && !empty;
            if (at !== undefined && ms >= at) lit = true;
            if (on) {
              frameCell(P, x, cy, light);
              glows.push([x, cy]);
            }
            // A near miss's waiting pieces (its two crystals or two soldiers) and a crystal win's crystals pulse.
            const crystal = spin && sym === 3 && (read.nearMiss || read.win === 3);
            const waiting = crystal || (spin && read.soldierMiss && waits.has(i));
            if (waiting && fx.slowCol3) {
              // the near miss's waiting pieces glow (purple, or gold for soldiers) as they pulse
              ctx.save();
              ctx.globalAlpha = 0.25 + 2 * Math.abs(fx.pulse - 1);
              P(x, cy, CELL, CELL, read.soldierMiss ? CELL_LIGHT.gold.glow : PURPLE_GLOW);
              ctx.restore();
            }
            const scale = (on && (spin || summon) ? bump(ms - at) : 1) * (waiting ? fx.pulse : 1);
            const gray = waiting && (read.nearMiss || read.soldierMiss) ? fx.gray : 0;
            if (sym !== null && !empty) symbolAt(sym, x, top + row * CELL * r + drop, { scale, gray, alpha: 1 - 0.65 * gray });
            if (losers > 0 && at === undefined) P(x, cy, CELL, CELL, `rgba(7, 4, 10, ${losers})`);
          }
        }
      }
      if (fx.dim > 0) P(x, y, CELL, 3 * CELL, `rgba(0, 0, 0, ${DIM.alpha * fx.dim})`);
      // The drum curves away at its top and bottom.
      DRUM.curve.forEach((c, k) => { P(x, y + k, CELL, 1, c); P(x, y + 3 * CELL - 1 - k, CELL, 1, c); });
      ctx.restore();
      if (lit) {
        const mark = light.glow;
        markerAt(P, COL_X[col], mark);
        ctx.save();
        ctx.globalAlpha = 0.3;
        P(COL_X[col] + 6, LEDGE_Y - 1, 8, 4, mark);
        ctx.restore();
      }
    }
    // The framed cells' outer glow, outside the columns' clips (over the bevels and a neighbour's edge).
    for (const [x, cy] of glows) glowCell(ctx, P, x, cy, light);
    if (fx.colFrame > 0) {
      // A near miss: column 3's window in a purple frame, its glow pulsing (demo pulseCol); a soldier near miss's is gold.
      const fx0 = COL_X[2];
      const [edge, light] = fx.colGold ? [CELL_LIGHT.gold.edge, GOLD_LIGHT] : [PURPLE_GLOW, '#d8a0ff'];
      const ring = (d, alpha, c) => {
        ctx.globalAlpha = alpha;
        P(fx0 - d, COL_Y - d, COL_W + 2 * d, 1, c);
        P(fx0 - d, COL_Y + COL_H - 1 + d, COL_W + 2 * d, 1, c);
        P(fx0 - d, COL_Y - d + 1, 1, COL_H + 2 * d - 2, c);
        P(fx0 + COL_W - 1 + d, COL_Y - d + 1, 1, COL_H + 2 * d - 2, c);
      };
      ctx.save();
      ring(0, 1, edge);
      ring(-1, 0.6 * fx.colFrame, light);
      ring(1, 0.7 * fx.colFrame, light);
      ring(2, 0.35 * fx.colFrame, edge);
      ctx.restore();
    }
  }

  /**
   * The lever: `enabled` (a spin could start now) shows a ruby knob, else a stone one. `swing` (0..1) pulls it down
   * and back up: its knob passes the pivot (the arm foreshortened) to below it; a little under 0 it has swung back past
   * the top (the knob dips a little, foreshortened the other way). `flash` lights the knob.
   */
  function drawLever(enabled, swing, flash) {
    const r = L.rs;
    const ox = L.cabX;
    const oy = L.cabY;
    const P = (x, y, w, h, c) => { ctx.fillStyle = c; ctx.fillRect(ox + x * r, oy + y * r, w * r, h * r); };
    const knobTop = Math.round(PIVOT_Y - ARM * Math.cos(Math.PI * clamp(num(swing), -0.15, 1))) - 4;
    const a = Math.min(knobTop + 4, PIVOT_Y);
    const b = Math.max(knobTop + 4, PIVOT_Y);
    const ax = LEVER_X + 3; // the arm's two columns
    // The arm: a bone shaft in a dark outline, a bone collar under the knob, then the pivot's iron boss over its foot.
    P(ax - 1, a, 4, b - a, IRON.edge);
    P(ax, a, 1, b - a, enabled ? BONE.hi : '#6a6676');
    P(ax + 1, a, 1, b - a, enabled ? BONE.mid : '#4a4656');
    const collar = knobTop + (knobTop + 4 < PIVOT_Y ? 8 : -2);
    P(ax - 1, collar, 4, 2, IRON.edge);
    P(ax - 1, collar, 4, 1, enabled ? BONE.mid : '#5a5666');
    P(ax - 2, PIVOT_Y - 3, 6, 6, IRON.edge);
    P(ax - 1, PIVOT_Y - 2, 4, 4, enabled ? IRON.rivet : '#4a4454');
    P(ax - 1, PIVOT_Y - 2, 2, 1, enabled ? IRON.glint : '#6a6676');
    if (enabled) {
      ctx.save();
      ctx.globalAlpha = 0.22;
      P(LEVER_X, knobTop - 1, 8, 10, '#fa7644');
      P(LEVER_X - 1, knobTop, 10, 8, '#ff806a');
      ctx.restore();
    }
    drawSprite(ctx, enabled ? 'leverKnob' : 'leverKnobOff', ox + LEVER_X * r, oy + knobTop * r, r, { flash });
  }

  // ----- the lane -----
  /** Top-left device pixel of a fighter's 24×24 box standing on platform i. */
  const standAt = i => ({ x: L.platforms[i] + 4 * L.s, y: L.py + 2 * L.s - FIGHTER * L.s });
  /**
   * Where the 'soldier' or the 'monster' fights (Part 3 Task 9), as standAt: the two either side of L.meetX, the front
   * edge of `who`'s picture MEET art px from it (a 24×24 box's with no fighter, or no picture).
   */
  const meetAt = (side, who = null) => {
    const at = standAt(2);
    const box = (side === 'soldier' ? soldierArt(who, at) : monsterArt(who, at)) ?? boxAt(at);
    return { x: at.x + (side === 'soldier' ? L.meetX - MEET * L.s - box.right : L.meetX + MEET * L.s - box.left), y: at.y };
  };
  /**
   * A walk in (`w`, walkOf's) `ms` into its beat, over `way` device px (where it starts less where it fights): { dx (how
   * far it still is from there), dy (its bob: up 1 or 2 art px, seeded, then down on each footfall), k (0..1) }.
   */
  function walkIn(w, ms, way, seed = 0) {
    const k = w ? span(ms, w.from, w.to) : 1;
    if (k <= 0 || k >= 1) return { dx: k <= 0 ? way : 0, dy: 0, k };
    const step = k * w.steps.length;
    const lift = step % 1 < 0.5 ? 1 + Math.round(hash(seed + Math.floor(step))) : 0;
    return { dx: snap(way * (1 - k)), dy: lift ? -lift * L.s : 0, k };
  }
  /** Where queued soldier k stands (k may be fractional while the queue shuffles forward). */
  const queueAt = k => ({ x: Math.round(standAt(0).x - (k + 1) * L.queueStep * L.s), y: standAt(0).y });
  /** A soldier's level, 1..3 (anything else, an old state's missing one, is 1). */
  const levelOf = sol => ([1, 2, 3].includes(sol?.level) ? sol.level : 1);
  /** The picture of a soldier (by type and level) or a monster (its tier's family at its level), or null. */
  const soldierName = sol => (isObj(sol) ? pick(ASSETS.soldiers, sol.type)?.[levelOf(sol) - 1] ?? null : null);
  const monsterName = m => (isObj(m) ? pick(ASSETS.monsters, m.tier - 1)?.[stepOf(m)] ?? null : null);
  /**
   * Picture `name` standing with its feet on the bottom of the 24×24 box at `at` and centred on it, in device px:
   * { x, y, w, h } where it is drawn (whole px), `k` its scale (device px per picture px), `flip` whether it is
   * mirrored, `left`, `right` and `top` its art's edges and `feet` its bottom. A picture is `f` fighter heights tall and
   * at most `maxW` wide (then as tall as that width allows); a palette sprite has its own size. Its right edge stays at
   * `maxRight` or left of it. It is mirrored when it faces away from `face` ('left' or 'right'), never when it faces
   * the front. Null for an unknown name.
   */
  function artAt(name, f, face, at, { maxW = Infinity, maxRight = Infinity } = {}) {
    const info = spriteInfo(name);
    if (!info) return null;
    const s = L.s;
    const feet = Math.round(at.y + FIGHTER * s);
    let w, h, k;
    if (info.image) {
      ({ w, h } = pictureSize(info, f, s));
      if (w > maxW) {
        w = maxW;
        h = Math.round((info.h * maxW) / info.w);
      }
      k = h / info.h;
    } else {
      k = s / info.res;
      w = info.w * k;
      h = info.h * k;
    }
    const x = Math.round(Math.min(at.x + (FIGHTER * s) / 2 - w / 2, maxRight - w));
    const y = feet - h;
    const flip = info.facing !== 'front' && info.facing !== face;
    const [a, b] = flip ? [info.w - 1 - info.cols[1], info.w - 1 - info.cols[0]] : info.cols;
    const kx = w / info.w; // (across, a capped picture's scale is its width's)
    return { x, y, k, flip, left: x + Math.round(a * kx), right: x + Math.round((b + 1) * kx), top: y + Math.round((info.top * h) / info.h), feet, w, h };
  }
  /** A soldier's picture at `at` (artAt): 1.0, 1.1 or 1.2 fighter heights by level, facing right. */
  const soldierArt = (sol, at) => artAt(soldierName(sol),
    Math.min(SOLDIER_H[levelOf(sol) - 1], giant?.soldierCap ?? Infinity), 'right', at);
  /** A monster's picture at `at` (artAt): 1.00..1.32 fighter heights by level, facing left, no wider than the lane right of where it fights, and inside the lane. */
  const monsterArt = (m, at) => artAt(monsterName(m), MONSTER_H[stepOf(m)], 'left', at,
    { maxW: L.laneX + L.laneW - L.meetX - MEET * L.s, maxRight: L.laneX + L.laneW });
  /** The plain 24×24 box at `at`, as artAt gives it: where the sums go when there is no fighter (or no picture for it). */
  const boxAt = at => ({ x: at.x, y: at.y, k: L.s, flip: false, left: at.x, right: at.x + FIGHTER * L.s, top: at.y, feet: at.y + FIGHTER * L.s, w: FIGHTER * L.s, h: FIGHTER * L.s });
  /** A box moved by (dx, dy). */
  const moved = (box, dx, dy) => (dx || dy ? { ...box, x: box.x + dx, left: box.left + dx, right: box.right + dx, y: box.y + dy, top: box.top + dy, feet: box.feet + dy } : box);
  /** A box's art's middle, and its body's (half way from its head to its feet). */
  const mid = box => (box.left + box.right) / 2;
  const bodyY = box => Math.round((box.top + box.feet) / 2);
  const walkBob = (t, moving) => (moving ? (Math.floor(t * 14) % 2) * L.s : 0);

  // ----- the fighters' labels: a health bar, the HP number, the type line -----
  /** The type lines' size and the gap between the label rows this frame (drawLane fits them to the fighters it draws). */
  let typeSize = null;
  let labelGap = null;
  /** The front soldier's label block this frame (device px: the lane's left to soldierRightEdge, its labels' top to its head), or null. */
  let frontLabels = null;
  /** The area kept clear for the labels of the front soldier standing at `box` (frontLabels). */
  const labelsArea = box => ({ left: L.laneX, right: soldierRightEdge(), top: box.top - labelsOver() - L.font, bottom: box.top });
  /** The queue's "?" marks held back this frame until the front soldier is drawn (drawQueue), or null to draw at once. */
  let queueMarks = null;
  /** How far a label block reaches over its fighter's head (device px): its rows, the gaps between them and under it. */
  const labelsOver = (gap = labelGap ?? labelBlock(L).gap, size = typeSize ?? labelBlock(L).typeSize) => {
    const B = labelBlock(L);
    return B.barH + B.numH + Math.round(size * 1.35) + 3 * gap;
  };
  /** Where the front soldier's labels end at the most: short of where the fighters meet (the monster's start past it). */
  const soldierRightEdge = () => L.meetX - midGap();
  /** The widths the front soldier's and the monster's labels have. */
  const soldierRoom = () => soldierRightEdge() - (L.laneX + midGap());
  const monsterRoom = () => L.laneX + L.laneW - L.meetX - 2 * midGap();
  /** The room kept clear at the lane's edges and where the fighters meet, between the soldier's labels and the monster's. */
  const midGap = () => Math.max(2, Math.round(L.font * 0.3));
  /**
   * One size for the soldier's and the monster's type lines: L.font·0.8, made smaller (to 9·dpr at least) until every
   * line fits its room (soldierRoom(); `room` for the monster's: monsterRoom(), or what the speed button leaves of it).
   */
  function fitTypeSize(soldierLines, monsterLines, room) {
    const B = labelBlock(L);
    const solRoom = soldierRoom();
    const least = typeLeast(L);
    const over = size => soldierLines.some(str => textWidth(str, size) > solRoom) || monsterLines.some(str => textWidth(str, size) > room);
    let size = B.typeSize;
    while (size > least && over(size)) size--;
    return size;
  }
  /**
   * Where a fighter's head (`tops`: the drawn fighters' art tops) leaves less room under the stats bar than its labels
   * need (a Lv8 monster at 320×568), the label rows close up (to 1 px apart), then the type lines step down (to 9·dpr),
   * so no label enters the stats bar. The art keeps its size. Returns { gap, size }.
   */
  function fitHeadRoom(tops, size) {
    const B = labelBlock(L);
    const room = Math.min(...tops) - (L.laneTop + L.hudH);
    let gap = B.gap;
    while (gap > 1 && labelsOver(gap, size) > room) gap--;
    const least = typeLeast(L);
    while (size > least && labelsOver(gap, size) > room) size--;
    return { gap, size };
  }

  /**
   * A health bar centred on cx with its top at y: a 1 px frame, the empty part, the fill to `hp`, and from the fill's
   * end the white "just lost" trail to `trail` or the pale green gain to `gain`. Values are clamped to [0, max].
   * `w`, `h` and `empty` default to a fighter's bar.
   */
  function drawBar(cx, y, { hp, max, color, trail = null, gain = null, w, h, empty = '#2a1830' }) {
    const B = labelBlock(L);
    const bw = w ?? B.barW;
    const bh = h ?? B.barH;
    const m = Math.max(1, num(max, 1));
    const width = v => Math.round((bw * clamp(num(v), 0, m)) / m);
    const bx = Math.round(cx - bw / 2);
    const by = Math.round(y);
    // Stepped metal end caps, a dark lower lip and a recessed track.
    const rim = Math.max(1, Math.round(bh / 6));
    const band = (x, y, w, h, tint) => {
      ctx.fillStyle = tint;
      ctx.fillRect(bx + x, by + y, w, h);
    };
    band(-rim, -rim, bw + 2 * rim, bh + 2 * rim, '#110e19');
    band(-2 * rim, 0, bw + 4 * rim, bh, '#110e19');
    band(0, -rim, bw, rim, '#82768c');
    band(0, bh, bw, rim, '#17111f');
    for (const x of [-2 * rim, bw + rim]) {
      band(x, 0, rim, bh, '#716477');
      band(x, 0, rim, rim, '#ddd2be');
      band(x, bh - rim, rim, rim, '#403747');
    }
    ctx.fillStyle = empty;
    ctx.fillRect(bx, by, bw, bh);
    const fw = width(hp);
    if (fw > 0) {
      ctx.fillStyle = color;
      ctx.fillRect(bx, by, fw, bh);
      // Light catches the upper ridge and fades into the rounded underside.
      band(0, 0, fw, rim, 'rgba(255,255,255,.52)');
      band(0, rim, fw, rim, 'rgba(255,255,255,.18)');
      band(0, bh - 2 * rim, fw, rim, 'rgba(18,5,32,.24)');
      band(0, bh - rim, fw, rim, 'rgba(18,5,32,.53)');
      if (fw > 2 * rim) band(fw - rim, rim, rim, bh - 2 * rim, 'rgba(255,255,255,.35)');
    }
    if (fw < bw) {
      band(fw, 0, bw - fw, rim, 'rgba(0,0,0,.48)');
      band(fw, bh - rim, bw - fw, rim, 'rgba(255,255,255,.13)');
    }
    const gw = gain == null ? 0 : width(gain);
    if (gw > fw) {
      ctx.fillStyle = '#B8FFC8';
      ctx.fillRect(bx + fw, by, gw - fw, bh);
    }
    const tw = trail == null ? 0 : width(trail);
    if (tw > fw) {
      ctx.save();
      ctx.globalAlpha *= 0.9;
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(bx + fw, by, tw - fw, bh);
      ctx.restore();
    }
  }

  /**
   * A fighter's labels over the head of its picture (`box`, artAt's): the type line on top, the number, then the bar
   * just over the head, centred on the art. `side` keeps each row 'left' or 'right' of where the fighters meet, or
   * anywhere in the 'lane'; the type line steps aside alone (it is the widest), so the bar stays over its fighter.
   * `bar` and `number` may be null.
   */
  function drawLabels(box, side, { bar, number, type }) {
    const B = labelBlock(L);
    const size = typeSize ?? B.typeSize;
    const room = bar?.compactAtk ? L.laneW * 0.25 : side === 'left' ? soldierRoom() : side === 'right' ? monsterRoom() : L.laneW - 2 * midGap();
    let hpSize = L.font;
    if (number != null) {
      if (textWidth(number, hpSize) > room) number = number.replaceAll(' ', '').replaceAll(',', '');
      while (hpSize > 1 && textWidth(number, hpSize) > room) hpSize--;
    }
    const gap = midGap();
    const want = mid(box);
    // Too wide for its room: the soldier's keeps its left edge in the lane, the monster's its right edge.
    const centre = w => {
      const lo = (side === 'right' ? L.meetX + gap : L.laneX + gap) + w / 2;
      const hi = (side === 'left' ? soldierRightEdge() : L.laneX + L.laneW - gap) - w / 2;
      return Math.round(side === 'right' ? Math.min(hi, Math.max(lo, want)) : Math.max(lo, Math.min(hi, want)));
    };
    const cx = centre(Math.max(bar ? (bar.w ?? B.barW) : 0, number == null ? 0 : textWidth(number, hpSize)));
    const typeW = textWidth(type, size);
    let typeX = centre(typeW);
    const typeH = Math.round(size * 1.35);
    const gapH = labelGap ?? B.gap;
    if (giant?.compact && side === 'left' && bar && number) {
      const height = Math.round(1.15 * L.font);
      const y = box.top - height - midGap();
      const width = Math.min(room, Math.max(B.barW, textWidth(number, hpSize) + 2 * midGap()));
      const center = Math.max(L.laneX + midGap() + width / 2, Math.min(cx, soldierRightEdge() - width / 2));
      drawBar(center, y, { ...bar, h: height, w: width });
      text(number, center, y + height / 2, { size: hpSize, align: 'center' });
      text(type, typeX, y - typeH / 2 - 2 * L.dpr, { size, color: '#efe6d2', align: 'center' });
      return;
    }
    const rows = [{ h: typeH, draw: y => text(type, typeX, y + typeH / 2 + 1, { size, color: '#b8b0c8', align: 'center' }) }];
    if (number != null) rows.push({ h: B.numH, draw: y => text(number, cx, y + B.numH / 2 + 1, { size: hpSize, color: '#efe6d2', align: 'center' }) });
    if (bar) rows.push({ h: B.barH, draw: y => drawBar(cx, y, bar) });
    const blockH = rows.reduce((sum, r) => sum + r.h, 0) + (rows.length - 1) * gapH;
    let y = box.top - gapH - blockH;
    if (side === 'right' && y < L.speedBottom) {
      typeX = Math.min(typeX, Math.floor(L.laneX + L.laneW - L.speedWidth - typeW / 2));
    }
    for (const r of rows) {
      r.draw(y);
      y += r.h + gapH;
    }
  }

  /**
   * The soldier's labels: its bar (fill `hp`, with `trail` or `gain`), the HP
   * shown (the gain while it shows), and "type · ATK n". A soldier appearing on its platform shows its type alone.
   */
  function drawSoldierLabels(sol, box, { hp = sol.hp, trail = null, gain = null, typeOnly = false, compactAtk = false } = {}) {
    const side = mid(box) < L.meetX ? 'left' : 'lane';
    if (typeOnly) {
      drawLabels(box, side, { bar: null, number: null, type: S.soldierLine(sol.type, levelOf(sol)) });
      return;
    }
    const shown = gain ?? hp;
    // Overhealing can raise maxHp, but the displayed baseline stays at summon HP.
    const max = Math.max(1, num(sol.initialHp, num(sol.maxHp, num(sol.hp, 1))));
    // A line too long for its room even at the least size drops its ATK.
    const full = S.soldierLine(sol.type, levelOf(sol), shownHp(sol.atk));
    let type = compactAtk ? `${S.wheelTag.atk} ${shownHp(sol.atk)}` : full;
    if (side === 'left') {
      const size = typeSize ?? labelBlock(L).typeSize;
      if (textWidth(type, size) > soldierRoom()) type = full.replace(' · ', ' ');
      if (textWidth(type, size) > soldierRoom()) type = S.soldierLine(sol.type, levelOf(sol));
    }
    drawLabels(box, side, {
      bar: { hp, max, color: '#4CFF7A', trail, gain, compactAtk },
      number: S.lordHp(Math.max(0, Math.round(num(shown))), max),
      type,
    });
  }

  /** The monster's labels over its picture (`box`): its bar (with `trail`), the HP, and "name-n · pay". */
  function drawMonsterLabels(monster, box, { hp = monster.hp, trail = null } = {}) {
    const max = Math.max(1, num(monster.maxHp, num(monster.hp, 1)));
    drawLabels(box, 'right', {
      bar: { hp, max, color: '#C07BFF', trail },
      number: S.lordHp(Math.max(0, Math.round(num(hp))), max),
      type: S.monsterLine(monster.tier, monster.config, num(monster.pay)),
    });
  }

  /**
   * Runs draw() with a body (`box`: its art's left, right and feet) scaled by (sx, sy) about its feet's centre and turned
   * `rot` degrees about its back foot (`back` 'left' for the soldier, 'right' for a monster or the Lord, who face left).
   */
  function posed(box, back, { sx = 1, sy = 1, rot = 0 }, draw) {
    if (sx === 1 && sy === 1 && !rot) { draw(); return; }
    const cx = (box.left + box.right) / 2;
    ctx.save();
    ctx.translate(cx, box.feet);
    ctx.scale(sx, sy);
    ctx.translate(-cx, -box.feet);
    if (rot) {
      const bx = back === 'left' ? box.left : box.right;
      ctx.translate(bx, box.feet);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.translate(-bx, -box.feet);
    }
    draw();
    ctx.restore();
  }

  /**
   * A soldier at `at` (+dx, dy). `rise` (0..1) brings it up out of the ground, `labels` fades its labels (0 hides them); `hp`, `trail`, `gain`, `typeOnly` and `barW` (its bar's width) are its labels' (drawSoldierLabels).
   * `flash` lays its silhouette in `tint` over it; `sx`, `sy` scale it about its feet and `rot` turns it about its back
   * foot (degrees). `walk` (device px) moves it and its labels (its walk in); a lunge's `dx` leaves the labels where it
   * stands.
   */
  function drawSoldier(sol, at, { frame, walk = 0, dx = 0, dy = 0, alpha = 1, flash = 0, tint, sx = 1, sy = 1, rot = 0, labels = 1, hp, trail = null, gain = null, rise = 1, typeOnly = false, compactAtk = false } = {}) {
    const home = soldierArt(sol, at);
    if (!home) return;
    const rest = moved(home, walk, 0);
    drawFighter(soldierName(sol), rest, 'left', { frame, clock: home.x, dx, dy, alpha, flash, tint, sx, sy, rot, rise },
      labels > 0 ? () => faded(labels, () => drawSoldierLabels(sol, rest, { hp: hp ?? sol.hp, trail, gain, typeOnly, compactAtk })) : null);
  }

  /**
   * A fighter's picture `name` in its box at rest (`rest`, artAt's) moved by (dx, dy): `rise` (0..1) brings it up out
   * of the ground at its feet, else it is posed about its feet (`back`: its back foot's side), then `labels()` draws.
   * `clock`: where it stands once its walk is over, which offsets its idle cycle.
   */
  let onWalkway = false;
  function drawFighter(name, rest, back, { frame, clock, dx, dy, alpha, flash, tint, sx, sy, rot, rise }, labels) {
    const box = moved(rest, dx, dy);
    // The idle cycle runs on the clock, offset by where the fighter comes to rest (not where a walk has moved it).
    const look = { frame: reduced() || rise < 1 ? null : frame ?? Math.floor(now() / 180 + clock) % 6, flip: box.flip, flash, tint, size: [box.w, box.h] };
    faded(alpha, () => {
      if (onWalkway) {
        const s = L.s, x = Math.round(box.x + box.w / 2), r = Math.min(14*s, Math.round(box.w*.42));
        ctx.fillStyle = 'rgba(25,14,36,.35)';
        ctx.fillRect(x-r, rest.feet-s, r*2, 2*s);
        ctx.fillRect(x-r+3*s, rest.feet, Math.max(0, r*2-6*s), s);
      }
      if (rise < 1) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, L.W, rest.feet);
        ctx.clip();
        drawSprite(ctx, name, box.x, box.y + Math.round((1 - rise) * box.h), box.k, look);
        ctx.restore();
      } else {
        posed(box, back, { sx, sy, rot }, () => drawSprite(ctx, name, box.x, box.y, box.k, look));
      }
      if (labels) labels();
    });
  }

  /**
   * A monster at `at` (+dx, dy), facing left; the options as drawSoldier's (`rot` about its back foot, on the right;
   * `rise` (0..1) brings it up out of the ground at its feet).
   */
  function drawMonster(m, at, { frame, walk = 0, dx = 0, dy = 0, alpha = 1, flash = 0, tint, sx = 1, sy = 1, rot = 0, labels = 1, hp, trail = null, rise = 1 } = {}) {
    const home = monsterArt(m, at);
    if (!home) return;
    const rest = moved(home, walk, 0);
    drawFighter(monsterName(m), rest, 'right', { frame, clock: home.x, dx, dy, alpha, flash, tint, sx, sy, rot, rise },
      labels > 0 ? () => faded(labels, () => drawMonsterLabels(m, rest, { hp: hp ?? m.hp, trail })) : null);
  }

  /** A column of light in `color` rising from a fighter's feet, with sparks; `k` (0..1) is its strength. */
  function glow(at, color, k, t) {
    if (k <= 0) return;
    const s = L.s;
    const feet = at.y + FIGHTER * s;
    const cx = at.x + (FIGHTER * s) / 2;
    ctx.save();
    ctx.fillStyle = color;
    for (const [w, h, a] of [[22, 30, 0.16], [14, 34, 0.18], [6, 38, 0.22]]) {
      ctx.globalAlpha = a * k;
      ctx.fillRect(Math.round(cx - (w * s) / 2), feet - h * s, w * s, h * s);
    }
    ctx.globalAlpha = 0.55 * k;
    ctx.fillRect(Math.round(cx - 13 * s), feet - s, 26 * s, 2 * s);
    ctx.globalAlpha = 0.9 * k;
    for (let i = 0; i < 7; i++) {
      const x = Math.round(cx + (hash(i * 3 + 1) - 0.5) * 22 * s);
      const y = feet - Math.round(((hash(i * 3 + 2) * 30 + t * 40) % 34) * s) - 2 * s;
      ctx.fillRect(x, y, s, s);
    }
    ctx.restore();
  }

  /**
   * A chest picture's drawn size: CHEST art px wide (w device px), its height in the picture's proportion (h), and its
   * scale (k device px per image px). A picture missing from the manifest is square.
   */
  function chestSize(kind) {
    const info = spriteInfo(ASSETS.chests[kind]);
    const w = CHEST * L.s;
    return info ? { w, h: Math.round((info.h * w) / info.w), k: w / info.w } : { w, h: w, k: L.s };
  }

  /** Where a chest lands and opens: its top-left, where the monster stood (clear of the soldier in the middle), its feet on the walkway. */
  function chestAt(kind) {
    return { x: L.meetX + (MEET + (FIGHTER - CHEST) / 2) * L.s, y: L.py + 2 * L.s - chestSize(kind).h };
  }

  /**
   * Open the landed chest before its reward popup, then hold and fade the last pose.
   * The box stays anchored to the platform while the lid moves within the sheet.
   */
  function drawChest(kind, t, at) {
    const { w, h, k } = chestSize(kind);
    const { x, y } = at;
    faded(1 - span(t, 0.86, 1), () => {
      const frame = reduced() ? (t > 0 ? 11 : 0) : Math.min(11, Math.floor(t * 15));
      drawSprite(ctx, ASSETS.chests[kind], x, y, k, { size: [w, h], frame });
    });
    return { cx: x + w / 2, y };
  }

  /**
   * A chest coming out of a monster's body at `from` (its centre, device px) and dropping into the lane, `ms` animation
   * ms into its beat by { burst, land, end } (rewardPlan's chest or TL.drop). At `burst` a flash of its colour (α .8 → 0) and
   * a spray of it; then it arcs from there to chestAt() (the apex a fighter's height over the start, kept under the
   * stats bar), turning −15° → 0, with a streak behind it (its last 100 ms of path, α .35, 6 spec px wide) and sparks
   * shrinking and fading; at `land` it lands with a squash and a ring of its colour at its feet (300 ms). `seed` (the
   * kills and the chest's kind) seeds the spray and the sparks. Returns true once it has settled (by `end`: the caller
   * draws it resting, drawChest), false while this draws it or before it is out.
   */
  function chestDrop(kind, ms, { burst: out, land: down, end }, from, seed = 0) {
    if (!isChestKind(kind) || !(ms >= out - 60)) return false;
    const s = L.s;
    const color = CHEST_GLOW[kind];
    const base = ctx.globalAlpha;
    const f = ms - out;
    // The flash where it comes out (in over 60 ms, out over 200), and the spray.
    bodyGlow(from.x, from.y, 50 * L.sp, color, reduced() ? 0 : f < 0 ? 0.8 * (1 + f / 60) : 0.8 * (1 - f / 200));
    if (f < 0) return false;
    ctx.save();
    ctx.fillStyle = color;
    for (const p of burst(seed + 53, 10, f, { angle: [-170, -10], speed: [140, 300], gravity: 700, life: [220, 380], size: [3, 5] })) {
      if (p.alpha <= 0) continue;
      const w = dot(p.size);
      ctx.globalAlpha = base * p.alpha;
      ctx.fillRect(Math.round(from.x + p.x * L.sp - w / 2), Math.round(from.y + p.y * L.sp - w / 2), w, w);
    }
    ctx.restore();
    // The arc of its centre: from `from`, H over it at the apex, down to where it lands (y = y0 − 2Hw·u + Hw²·u²).
    const at = chestAt(kind);
    const { w: cw, h: ch, k: ck } = chestSize(kind);
    const to = { x: at.x + cw / 2, y: at.y + ch / 2 };
    const flight = down - out;
    const H = clamp(from.y - ch / 2 - (L.laneTop + L.hudH + 2 * s), 0, FIGHTER * s);
    const w = 1 + Math.sqrt(Math.max(0, 1 + (to.y - from.y) / Math.max(H, 1)));
    const path = g => {
      const u = clamp01(g / flight);
      return { x: lerp(from.x, to.x, u), y: H > 0 ? from.y - 2 * H * w * u + H * w * w * u * u : lerp(from.y, to.y, u) };
    };
    // The streak: its last 100 ms of path (shrinking into it as it lands).
    const f0 = Math.max(0, f - 100);
    const f1 = Math.min(f, flight);
    if (f1 > f0) {
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = base * 0.35;
      ctx.lineWidth = Math.max(1, Math.round(6 * L.sp));
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let g = f0; ; g = Math.min(g + 10, f1)) {
        const p = path(g);
        if (g === f0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
        if (g >= f1) break;
      }
      ctx.stroke();
      ctx.restore();
    }
    // The sparks it leaves on its way (none once it has landed), shrinking and fading.
    const LIFE = 300;
    ctx.save();
    ctx.fillStyle = color;
    for (const p of sparks(path, f, { every: 20, life: LIFE, seed: seed + 101, jitter: 3 * L.sp })) {
      if (f - (1 - p.k) * LIFE > flight + 1e-6) continue;
      const w = Math.max(1, Math.round((2 + 6 * p.k) * L.sp));
      ctx.globalAlpha = base * p.k;
      ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - w / 2), w, w);
    }
    ctx.restore();
    const name = ASSETS.chests[kind];
    if (f < flight) {
      // Flying, out of the body (from half its size), turning −15° → 0.
      const p = path(f);
      const pop = lerp(0.5, 1, easeOut(clamp01(f / 80)));
      ctx.save();
      ctx.translate(Math.round(p.x), Math.round(p.y));
      ctx.rotate((-15 * (1 - f / flight) * Math.PI) / 180);
      ctx.scale(pop, pop);
      drawSprite(ctx, name, -cw / 2, -ch / 2, ck, { size: [cw, ch], frame: 0 });
      ctx.restore();
      return false;
    }
    // Landed: the ring at its feet, and its squash.
    const g = f - flight;
    const feet = { x: to.x, y: at.y + ch };
    if (g < 300) {
      const k = g / 300;
      const r = 60 * L.sp * easeOut(k);
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha = base * 0.9;
      ctx.lineWidth = Math.max(0.5, 4 * L.sp * (1 - k));
      ctx.beginPath();
      ctx.ellipse(Math.round(feet.x), Math.round(feet.y), r, r * 0.28, 0, 0, 2 * Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    const sq = land(g, Math.min(120, end - down));
    if (sq.sx === 1 && sq.sy === 1) return true;
    ctx.save();
    ctx.translate(feet.x, feet.y);
    ctx.scale(sq.sx, sq.sy);
    drawSprite(ctx, name, -cw / 2, -ch, ck, { size: [cw, ch], frame: 0 });
    ctx.restore();
    return false;
  }

  /** The queue behind the soldier; `hidden` (a V7.2 Feature Spin) marks each soldier whose boosts are still hidden with "?": one whose
   *  power-up is not the Feature Spin's own (`boost`), so only in a round older than the shared power-up. */
  function drawQueue(queue, { slots, alphas, hidden = false, boost = null } = {}) {
    for (let k = queue.length - 1; k >= 0; k--) {
      const slot = slots ? slots[k] : k;
      if (slot === null || slot > QUEUE_SHOWN - 1 + 0.999) continue;
      const a = 0.7 * clamp01(QUEUE_SHOWN - slot) * (alphas ? alphas[k] : 1);
      const at = queueAt(slot);
      drawSoldier(queue[k], at, { alpha: a, labels: 0 });
      if (hidden && !queue[k].revived && !sameBoost(boost, queue[k])) {
        // Drawn once the front soldier is (queueMarks), so its picture never covers a mark; at the alpha it has now.
        const sol = queue[k], ga = ctx.globalAlpha;
        const mark = () => hiddenMark(sol, at, a / 0.7);
        if (queueMarks) queueMarks.push(() => faded(ga, mark)); else mark();
      }
    }
  }
  /**
   * "?" over the head of a queued soldier (standing at `at`): its boosts are revealed when it enters the fight. The
   * queue stands close behind the front soldier, so a head can reach the front soldier's labels (frontLabels): a "?"
   * that would touch them goes just under them instead, on its own soldier's body.
   */
  function hiddenMark(sol, at, alpha = 1) {
    const box = soldierArt(sol, at);
    if (!box) return;
    const x = mid(box);
    const halfW = Math.ceil(L.font * 0.4), halfH = Math.ceil(L.font * 0.6);
    let y = box.top - Math.round(L.font * 0.7);
    const f = frontLabels;
    if (f && x - halfW < f.right && f.left < x + halfW && y - halfH < f.bottom && f.top < y + halfH) {
      y = Math.min(f.bottom + midGap() + halfH, box.feet - halfH);
    }
    faded(alpha, () => text(S.boostHidden, x, y, { size: L.font, color: '#e0c8ff', align: 'center', weight: 900 }));
  }
  function drawQueueCount(n) {
    if (n > QUEUE_SHOWN) {
      text(`+${n - QUEUE_SHOWN}`, queueAt(0).x, L.py + (PLATFORM_H + 4) * L.s, { size: L.font, align: 'center' });
    }
  }

  // ----- V7.2: the Undead Lord -----
  /** The boss tier whose Armored Giant this frame draws: a boss beat's, else the Feature Spin's (anything not 1..3 is 1). */
  const giantTier = (st, b) => {
    const t = b?.e === 'boss' ? b.tier : st.featureTier;
    return [1, 2, 3].includes(t) ? t : 1;
  };
  let giant = null;
  const lordBox = () => giant?.box ?? giantBoxOf(L, 1);

  /** The Armored Giant's bar at this layout (giantMeter): its `bottom` is what the labels and numbers keep under. */
  const bossMeter = () => giantMeter(L);

  /**
   * The Armored Giant's bar (bossMeter; the demo's `boss`): its glow, the #8a2020 ring and the #07040a border round the
   * dark track; the pale ghost to `trail` behind the red fill to `fill` (its stripes, and its light and dark rows); over
   * it "UNDEAD LORD · TIER III" in red on the left and "hp / max" on the right, in Jersey with #07040a outlines (both
   * smaller where they would not fit side by side). Nothing in a lane too narrow for it.
   */
  function drawGiantBar(boss, hp, fill, trail) {
    const M = bossMeter();
    const { unit: u, x, w, trackY: y, trackH: h, border, ring } = M;
    if (w <= 0) return;
    const max = Math.max(1, num(boss.maxHp, 1));
    const width = v => Math.round((w * clamp(num(v), 0, max)) / max);
    const rect = (rx, ry, rw, rh, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(rx, ry, rw, rh);
    };
    ctx.save();
    const round = (d, color) => rect(x - d, y - d, w + 2 * d, h + 2 * d, color);
    round(M.pad, GIANT.glow);
    round(border + ring, GIANT.ring);
    round(border, GIANT.border);
    rect(x, y, w, h, GIANT.track);
    const fw = width(fill);
    const gw = trail == null ? 0 : width(trail);
    if (gw > fw) rect(x + fw, y, gw - fw, h, GIANT.ghost);
    if (fw > 0) {
      rect(x, y, fw, h, GIANT.fill);
      // Fixed divisions keep the segments stationary while the red fill drains.
      const stripe = Math.max(1, Math.round(w / (46 * 8)));
      for (let i = 1; i < 46; i++) {
        const sx = Math.round(i * w / 46) - stripe;
        if (sx >= fw) break;
        rect(x + sx, y, Math.min(stripe, fw - sx), h, GIANT.stripe);
      }
      const inset = Math.max(u, Math.round((h * 10) / 64));
      rect(x, y, fw, inset, GIANT.light);
      rect(x, y + h - inset, fw, inset, GIANT.dark);
    }
    ctx.restore();
    const title = S.giantBar(giant?.tier ?? 1);
    const maxStr = S.lordHp(max, max);
    const gap = Math.round(L.font * 0.6);
    let size = M.size;
    while (size > 1 && textWidth(title, size, 400, PIXEL) + gap + textWidth(maxStr, size, 400, PIXEL) > w) size--;
    const pixel = { size, weight: 400, stroke: GIANT.outline, family: PIXEL };
    text(title, x, M.nameY, { ...pixel, color: GIANT.title });
    text(S.lordHp(Math.max(0, Math.round(num(hp))), max), x + w, M.nameY, { ...pixel, align: 'right', color: GIANT.hp });
  }
  /**
   * The giant of this frame's tier, facing left: `rise` (0..1) brings it up out of the ground (and below 1 sinks it
   * back); `hp`: its bar's number, `fill`: its bar's red (as it drops), `trail`: its bar's ghost; `flash`, `tint`, `sx`,
   * `sy` and `rot` as drawSoldier's (it turns about its back foot, on the right). A picture that has not loaded draws
   * nothing; its bar still does.
   */
  function drawLord(boss, { frame, dx = 0, alpha = 1, flash = 0, tint, sx = 1, sy = 1, rot = 0, labels = 1, hp = boss.hp, fill = hp, trail = null, rise = 1 } = {}) {
    const box = lordBox();
    const name = ASSETS.boss[(giant?.tier ?? 1) - 1];
    const look = { frame: reduced() || rise < 1 ? null : frame ?? Math.floor(now() / 180 + box.x) % 6, flip: box.flip, flash, tint, size: [box.w, box.h] };
    faded(alpha, () => {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, L.W, box.feet);
      ctx.clip();
      posed({ left: box.left + dx, right: box.right + dx, feet: box.feet }, 'right', { sx, sy, rot },
        () => drawSprite(ctx, name, box.x + dx, box.y + Math.round((1 - rise) * box.h), box.k, look));
      ctx.restore();
      if (labels > 0) faded(labels, () => drawGiantBar(boss, hp, fill, trail));
    });
  }
  /** A dark purple column at the Lord's feet while it rises or falls. */
  function lordMist(k, t) {
    if (k <= 0) return;
    const s = L.s;
    const box = lordBox();
    glow({ x: Math.round((box.left + box.right) / 2 - (FIGHTER * s) / 2), y: L.py + 2 * s - FIGHTER * s }, '#9a40ff', k, t);
    ctx.save();
    ctx.globalAlpha = 0.5 * k;
    ctx.fillStyle = '#2a0a40';
    ctx.fillRect(box.left - 4 * s, L.py - s, box.right - box.left + 8 * s, 4 * s);
    ctx.restore();
  }

  /**
   * A V7.2 entry reveal beside where the soldier fights: its boosts (purple-gold at ×10 or more) and its Legion
   * Strength when it is not ×1, from part `from` of the beat.
   */
  function entryReveal(sol, st, t, from) {
    const s = L.s;
    const first = meetAt('soldier', sol);
    const strength = num(sol.strength, 100);
    const extra = strength !== 100 ? [num(st.legion?.count) === 1 ? S.loneSoldier(strength) : S.legionStrength(strength)] : [];
    const box = soldierArt(sol, first) ?? boxAt(first);
    multPopups(sol, box.right + 4 * s, box.top + 10 * s, t, pick(GLOW, sol.type) ?? GLOW[0], 'left', from, extra);
  }

  /**
   * A kill's reward as beat `b` (a kill, or a chest with the reward held over it) shows it: { before, after (its "+x×"
   * until the beat's rate reaches it, and from then on: what TOTAL gets), sizes (their scales: × 1, × 1.2 with a streak
   * below 6, × 1.4 from 6, × 1.6 multiplied by a gold chest), final (the widest it gets: { value, scale }, to place it
   * by, so it stays put as it grows), rate (the multiplier on its way: { str, fill, ink }, or null), monster }; or null.
   */
  function rewardOf(st, b) {
    const sized = (m, n) => (m > 100 ? (n >= 6 ? 1.4 : 1.2) : 1);
    const str = v => S.reward(mult(v));
    const look = (from, to, sizes, gold, rate, monster) => ({ before: str(from), after: str(to), sizes, rate, monster,
      final: gold > 100 ? { value: str(Math.round((to * gold) / 100)), scale: 1.6 } : { value: str(to), scale: sizes[1] } });
    if (b?.e === 'kill') {
      const m = num(b.mult, 100);
      const n = num(b.streak);
      const pay = num(b.pay);
      // The monster's own pay, before the streak (never over what is paid: the cap cuts the kill's pay).
      const own = Math.min(pay, st.monster ? num(st.monster.pay) : Math.round((pay * 100) / m));
      const rate = m > 100 ? { str: S.rate(m / 100), ...streakLook(n, m) } : null;
      return look(rate ? own : pay, pay, [1, sized(m, n)], num(b.ahead?.gold), rate, st.monster);
    }
    const held = st.held;
    if (!held || !Object.hasOwn(CHEST_OF, b?.e ?? '')) return null;
    const size = sized(num(held.mult, 100), num(held.streak));
    if (b.e === 'gold') {
      const to = num(held.pay) + num(b.extra);
      return look(num(held.pay), to, [size, 1.6], 0, { str: S.rate(num(b.mult) / 100), fill: '#ffd04a', ink: '#07040a' }, held.monster);
    }
    // Before its gold chest the reward keeps the place it will grow in; after it (the total tells) it is multiplied.
    const grown = num(st.total) - num(held.from);
    return grown > num(held.pay) ? look(grown, grown, [1.6, 1.6], 0, null, held.monster) : look(num(held.pay), num(held.pay), [size, size], num(held.gold), null, held.monster);
  }
  /** A streak multiplier's colours (hundredths `m`, kill `n` in a row): grey at ×1, gold below streak 6, red from 6. */
  function streakLook(n, m) {
    return m > 100 ? (n >= 6 ? { fill: '#ff3a2a', ink: '#ffffff' } : { fill: '#ffd04a', ink: '#07040a' }) : { fill: '#6a5e7a', ink: '#efe6d2' };
  }

  /**
   * Where a kill's reward stands: over the monster's drawn box `box` (it follows the monster wherever it is drawn), right
   * of the soldier's labels, sized and centred by its `final` look so that at its 1.18× peak it stays inside the battle
   * window, under the stats bar: { cx, cy, size (its number's at scale 1, device px) }.
   */
  function rewardAt(final, box) {
    const top = L.laneTop + L.hudH + L.pad;
    const bottom = L.laneBottom - L.pad;
    const left = L.laneX + L.pad;
    const right = L.laneX + L.laneW - L.pad;
    const PEAK = 1.18;
    // Give the kill multiplier more weight than the damage it replaces.
    let size = Math.max(specFont(42), Math.min(L.laneW * 0.08, (bottom - top) * 0.2));
    const wide = px => rewardWidth(final.value, px * final.scale) * PEAK;
    size *= Math.min(1, (right - left) / wide(size), (bottom - top) / (size * final.scale * PEAK));
    size *= clamp((right - soldierRightEdge() - midGap()) / wide(size), 0.7, 1); // a long one a little smaller, to clear the soldier's labels
    let hw = wide(size) / 2;
    const hh = (size * final.scale * PEAK) / 2;
    const target = Math.max(mid(box), soldierRightEdge() + midGap() + hw);
    let cx = clamp(target, left + hw, Math.max(left + hw, right - hw));
    let cy = clamp(box.top - 4 * L.s - hh / PEAK, top + hh, Math.max(top + hh, bottom - hh));
    // The speed button in the window's top right corner: a reward as high as it steps aside to its left (as the monster's
    // type line does), or goes below it where the window is too narrow. One that stands lower passes it on its left on its
    // way to TOTAL (besideSpeed).
    if (!L.speedOut && L.speedBottom > 0 && cx + hw > right - L.speedWidth && cy - hh < L.speedBottom) {
      if (right - L.speedWidth - left >= 2 * hw) {
        size *= clamp((right - L.speedWidth - soldierRightEdge() - midGap()) / wide(size), 0.7, 1);
        hw = wide(size) / 2;
        cx = Math.min(cx, right - L.speedWidth - hw);
      } else cy = clamp(L.speedBottom + L.pad + hh, top + hh, Math.max(top + hh, bottom - hh));
    }
    return { cx, cy, size };
  }
  /** The x a flying reward of half width `hw` keeps as it rises from `at` to `cy`: left of the speed button by the time it is as high. */
  function besideSpeed(at, cy, hw) {
    const most = L.laneX + L.laneW - L.pad - L.speedWidth - hw;
    if (L.speedOut || !(L.speedBottom > 0) || at.cx <= most) return at.cx;
    const way = at.cy - at.size - L.speedBottom;
    return lerp(at.cx, most, way > 0 ? clamp01((at.cy - cy) / way) : 1);
  }
  const rewardWidth = (str, px) => textWidth(str, Math.max(1, Math.round(px)), 400, PIXEL) + Math.round(px / 4);
  /** A pop's scale at k (0..1), from `from`: up to `peak` at 60 %, then back to `to`. */
  const popScale = (k, from = 0.2, to = 1, peak = 1.18) => (k < 0.6 ? lerp(from, peak, easeOut(k / 0.6)) : lerp(peak, to, easeInOut((k - 0.6) / 0.4)));

  /**
   * The kill's reward `ms` into the beat by its plan (rewardPlan): in a kill it pops over the monster; it swells into
   * its new amount as the beat's rate reaches it (light for 120 ms, not under reduced motion); it stands there, over its
   * chests too, until it flies to the stats bar's total `to` { x, y }, up first and then across (POPUP_LEAD), shrinking
   * to 0.4× (less if the stats bar is shorter than that) and fading to 0.2; gone once it lands. Until it flies it is
   * drawn in the lane (behind a chest flying out, R11); in its flight over the stats bar, unshaken.
   */
  function drawReward({ look, at, plan }, ms, to) {
    const { pop, token, toTotal } = plan;
    if ((pop && ms < pop[0]) || (toTotal && ms >= toTotal[1])) return;
    const grown = !token || ms >= token.fly[1];
    const str = grown ? look.after : look.before;
    let scale = look.sizes[grown ? 1 : 0];
    let alpha = 1;
    let { cx, cy } = at;
    if (pop && ms < pop[1]) {
      const k = span(ms, pop[0], pop[1]);
      scale *= popScale(k);
      alpha = Math.min(1, k / 0.6);
    } else if (token && grown && ms < token.swell[1]) {
      scale = popScale(span(ms, token.swell[0], token.swell[1]), look.sizes[0], scale, scale * 1.18);
    } else if (toTotal && ms >= toTotal[0]) {
      const u = POPUP_FLY(span(ms, toTotal[0], toTotal[1]));
      scale *= lerp(1, Math.min(0.4, L.hudH / (at.size * scale)), u); // no taller than the stats bar it lands in
      alpha = lerp(1, 0.2, u);
      cy = lerp(at.cy, to.y, easeOut(span(u, 0, POPUP_LEAD.up)));
      cx = lerp(besideSpeed(at, cy, rewardWidth(str, at.size * scale) / 2), to.x, easeIn(span(u, POPUP_LEAD.across, 1)));
    }
    if (!(alpha > 0)) return;
    const size = Math.max(1, Math.round(at.size * scale));
    // kept inside the window at this scale (the stats bar's total sits at its right edge)
    const hw = rewardWidth(str, size) / 2;
    cx = clamp(cx, L.laneX + hw, Math.max(L.laneX + hw, L.laneX + L.laneW - hw));
    cy = clamp(cy, L.laneTop + size / 2, Math.max(L.laneTop + size / 2, L.laneBottom - size / 2));
    const lit = token && grown && ms < token.fly[1] + 120 && !reduced();
    faded(alpha, () => text(str, cx, cy, { size, color: lit ? '#fff3b0' : '#ffd04a', align: 'center', weight: 400, stroke: '#07040a', family: PIXEL }));
  }

  /**
   * The rate flying into the reward: the streak's from the stats bar (`from` its place there { x, y, size }), across
   * under the bar first and then down; a gold chest's, which first pops over its chest. It fades into the number as it
   * lands.
   */
  function drawRate({ look, at, plan }, ms, from) {
    const T = plan.token;
    if (!T || !look.rate || ms >= T.fly[1] || ms < (T.pop ?? T.fly)[0]) return;
    const k = span(ms, T.fly[0], T.fly[1]);
    const big = at.size * RATE_SIZE;
    const size = lerp(from.size, big, easeOut(k)) * (T.pop && ms < T.pop[1] ? popScale(span(ms, T.pop[0], T.pop[1])) : 1);
    rateChip(look.rate, lerp(from.x, at.cx, T.pop ? easeInOut(k) : easeOut(k)), lerp(from.y, at.cy, easeIn(k)), size, 1 - 0.7 * span(k, 0.8, 1));
  }
  /** A rate's chip: `str` in `ink` on `fill` with a dark edge, centred on (cx, cy), kept inside the battle window. */
  function rateChip({ str, fill, ink }, cx, cy, px, alpha = 1) {
    const size = Math.max(1, Math.round(px));
    const bd = Math.max(1, Math.round(size * 0.14));
    const w = textWidth(str, size, 400, PIXEL) + 2 * (Math.round(size * 0.35) + bd);
    const h = size + 2 * (Math.round(size * 0.1) + bd);
    const x = Math.round(clamp(cx - w / 2, L.laneX, L.laneX + L.laneW - w));
    const y = Math.round(clamp(cy - h / 2, L.laneTop, L.laneBottom - h));
    faded(alpha, () => {
      ctx.fillStyle = '#07040a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = fill;
      ctx.fillRect(x + bd, y + bd, w - 2 * bd, h - 2 * bd);
      text(str, x + w / 2, y + h / 2, { size, color: ink, align: 'center', weight: 400, stroke: null, family: PIXEL });
    });
  }

  /**
   * The coins that burst at a kill, or out of a gold chest (demo `pt.burst`): `n` seeded coins from (x, y), `age` ms after they start, thrown
   * up and out, falling to the ground at `floor`; they stay in the lane under the stats bar and never fly to the total.
   */
  function coinBurst(seed, n, x, y, floor, age) {
    if (!(age >= 0)) return;
    const big = n > 18 ? 1.3 : 1;
    const parts = burst(seed, n, age, { angle: [200, 340], speed: [160 * L.sp * big, 460 * L.sp * big], gravity: 1500 * L.sp,
      floor: Math.max(0, floor - y), life: [700, 1000], size: [6 * L.sp, 10 * L.sp] });
    const top = L.laneTop + L.hudH;
    ctx.save();
    for (const p of parts) {
      if (!(p.alpha > 0)) continue;
      const c = Math.max(2, Math.round(p.size));
      const px = Math.round(x + p.x - c / 2);
      const py = Math.max(top + 1, Math.round(y + p.y - c / 2));
      ctx.globalAlpha = p.alpha;
      ctx.fillStyle = COIN_LOOK.edge;
      ctx.fillRect(px - 1, py - 1, c + 2, c + 2);
      ctx.fillStyle = COIN_LOOK.face;
      ctx.fillRect(px, py, c, c);
      ctx.fillStyle = COIN_LOOK.shine;
      ctx.fillRect(px, py, Math.max(1, Math.round(c / 3)), Math.max(1, Math.round(c / 3)));
    }
    ctx.restore();
  }

  /**
   * Sizes this frame's labels: the soldiers' and monsters' type lines the beat may draw share one size that fits their
   * room across, and the label rows close up where a fighter's head leaves them too little room under the stats bar.
   */
  function fitLabels(st, b) {
    const tier = giantTier(st, b);
    const meter = st.boss || b?.e === 'boss' ? bossMeter() : null;
    const available = meter ? L.py + 2 * L.s - meter.bottom : Infinity;
    const compact = available < SOLDIER_H[2] * FIGHTER * L.s + labelsOver(labelBlock(L).gap, labelBlock(L).typeSize);
    const soldierCap = compact ? (available - 2.9 * L.font) / (FIGHTER * L.s) : Infinity;
    giant = { tier, box: giantBoxOf(L, tier), compact, soldierCap };
    const sols = [];
    const mons = [];
    const tops = [];
    let monTop = Infinity;
    const solLine = sol => {
      if (!soldierName(sol)) return;
      sols.push(S.soldierLine(sol.type, levelOf(sol), shownHp(sol.atk)));
      const box = soldierArt(sol, standAt(0));
      if (box) tops.push(box.top);
    };
    const monLine = m => {
      if (!monsterName(m)) return;
      mons.push(S.monsterLine(m.tier, m.config, num(m.pay)));
      const box = monsterArt(m, standAt(4));
      if (box) tops.push(monTop = box.top);
    };
    solLine(st.soldier);
    if (b && isObj(b.soldier)) solLine(b.soldier);
    if (b?.e === 'takeover') solLine(st.queue.find(q => q.id === b.soldier));
    if (b?.e === 'exitFeature') solLine(st.paused[st.paused.length - 1]?.soldier);
    monLine(st.monster);
    if (b?.e === 'monster') monLine(b);
    labelGap = null;
    typeSize = null;
    // Beside the speed button the monster's type line ends short of it (drawLabels): it has to fit from the middle to there.
    const beside = monTop - labelsOver() < L.speedBottom;
    typeSize = fitTypeSize(sols, mons, monsterRoom() - (beside ? L.speedWidth - midGap() : 0));
    if (tops.length) ({ gap: labelGap, size: typeSize } = fitHeadRoom(tops, typeSize));
  }

  /** The lane: platforms, the queue, the soldier, the monster, and whatever the beat adds. Returns the HUD total. */
  function drawLane(st, b, t, fx) {
    const s = L.s;
    const e = b ? b.e : null;
    onWalkway = landscapes[st.world]?.naturalWidth;
    if (!onWalkway) for (const x of L.platforms) drawSprite(ctx, ASSETS.platform, x, L.py, s);
    let total = st.total;
    // On the way into Feature Spin the normal world fades; on the way out the Feature Spin world does.
    const worldFade = e === 'enterFeature' ? 1 - span(t, 0.15, 0.45) : e === 'exitFeature' ? 1 - span(t, 0.15, 0.45) : 1;
    // A V7.2 Feature Spin (it began with a legion beat): recruitment spins, hidden boosts, the entry reveal.
    const legion = !!st.legion && st.world === 'feature';
    // Part 3 Task 8: an annotated first opening soldier's or later fighter's wheel and power-up (powerPlan).
    const power = legion ? powerPlan(b) : null;
    powerLate = null;
    const walking = walkOf(b); // Part 3 Task 9: this beat's walk in, or null
    // Real and animation ms into the beat (beatClock): the bodies move, the bars drop and the flashes fade on the
    // animation's clock (held through the hit-stop); the trails, numbers and the strike's marks run in real ms from contact.
    const { ms, anim } = b ? beatClock(b, t, reduced(), spd) : { ms: 0, anim: 0 };
    // A chest beat: its kind, and its opening (0..1) after its own drop (none when its kill dropped it).
    const chest = e && Object.hasOwn(CHEST_OF, e) ? CHEST_OF[e] : null;
    const opening = chest ? span(anim, chestOpens(b), chestOpens(b) + BEAT_MS[e]) : 0;
    fitLabels(st, b);
    // Where the two fight (after fitLabels: it sizes the soldier beside a Giant).
    const first = meetAt('soldier', st.soldier);
    const last = meetAt('monster', st.monster);
    const lord = lordBox();
    // The fighters' art where they fight, and how far a strike or counter lunges: the gap between their front edges.
    const sol = st.soldier;
    const mon = st.monster;
    const solBox = soldierArt(sol, first) ?? boxAt(first);
    const monBox = monsterArt(mon, last) ?? boxAt(last);
    // Its labels stay over where it stands (whatever its pose): the queue's "?" keeps clear of them (hiddenMark).
    frontLabels = soldierName(sol) ? labelsArea(solBox) : null;
    const reachTo = target => Math.max(0, target.left - solBox.right);
    // The fourth attack cell lands at contact and holds through hit-stop.
    function attackFrame(contact) {
      if (anim < contact) return 6 + Math.floor(3 * anim / contact);
      return anim < contact + 90 ? 9 : anim < contact + 165 ? 10 : anim < contact + 245 ? 11 : 0;
    }
    const sinceHit = anim - TL.hit.contact;
    const sinceCounter = anim - TL.counter.contact;
    // The struck body's knock-back (out and back in 180 ms, with its squash), in animation ms from contact.
    const knocked = (since, px, dir) => {
      const k = knock(since);
      return { dx: dir * Math.round(k.push * px * L.sp), sx: k.sx, sy: k.sy };
    };
    // FX-09's glow on the struck body, the soldier's or a monster's (the Lord's is larger).
    const GLOW_R = 70;
    // A kill beat goes on from its killing hit, which ended mid-return (beatMs: after its hit-stop): `hitEnd` is that
    // hit's clock at its end (as this frame's reduced motion has it) and `struck` the ages since its contact now, in real
    // and animation ms, so its bar's trail, its marks, its number and the soldier's walk back carry on without a jump.
    const struckHit = e === 'kill' && mon ? { e: 'hit', monsterHp: 0, crit: !!mon.struck?.crit } : null;
    const hitEnd = struckHit ? beatClock(struckHit, 1, reduced(), spd) : null;
    const struck = hitEnd ? { real: hitEnd.ms - TL.hit.contact + ms, anim: hitEnd.anim - TL.hit.contact + anim } : null;

    // ----- the queue -----
    queueMarks = [];
    if (e === 'takeover') {
      const k = st.queue.findIndex(q => q.id === b.soldier);
      // It walks from its place in the queue to the middle, the queue closing up behind it. A power-up's soldier waits in
      // the queue through the wheel and powers up there first (its march is its walk).
      const m = easeInOut(span(ms, walking.from, walking.to));
      if (k >= 0 && power && ms < power.wheel.end) {
        drawQueue(st.queue, { hidden: legion, boost: st.boost });
        drawQueueCount(st.queue.length);
      } else if (k >= 0 && power) {
        drawQueue(st.queue, { slots: st.queue.map((_, j) => (j === k ? null : j > k ? j - m : j)), hidden: legion, boost: st.boost });
        drawQueueCount(st.queue.length - 1);
        powerUp(st, b, power, ms, st.queue[k], queueAt(Math.min(k, QUEUE_SHOWN)));
      } else if (k >= 0) {
        const slots = st.queue.map((_, j) => (j === k ? null : j > k ? j - m : j));
        drawQueue(st.queue, { slots, hidden: legion, boost: st.boost });
        drawQueueCount(st.queue.length - 1);
        const next = st.queue[k];
        const to = meetAt('soldier', next);
        const w = walkIn(walking, ms, queueAt(Math.min(k, QUEUE_SHOWN)).x - to.x, num(next.id));
        drawSoldier(next, to, { walk: w.dx, dy: w.dy, alpha: lerp(0.7, 1, w.k), labels: span(t, 0.8, 1) });
        if (legion && !st.queue[k].revived) entryReveal(st.queue[k], st, t, 0.35); // it enters the fight: its boosts are revealed (a revived soldier's were shown at its summon)
      } else {
        drawQueue(st.queue, { hidden: legion, boost: st.boost });
        drawQueueCount(st.queue.length);
      }
    } else if (st.waiting) {
      // The opening legion is rising: the first soldier stands at the queue's head, the others one place further back;
      // they close up as it marches off to the fight.
      const m = power ? easeInOut(span(ms, power.march[0], power.march[1])) : 0;
      drawQueue(st.queue, { slots: st.queue.map((_, j) => j + 1 - m), hidden: legion, boost: st.boost });
      if (st.queue.length + 1 - m > QUEUE_SHOWN) drawQueueCount(st.queue.length + (m < 1 ? 1 : 0));
      // They share its power-up: each token lights them too.
      for (const tk of power?.tokens ?? []) {
        const u = ((ms - tk.arrive) * power.pace) / 600;
        if (u < 0 || u >= 1 || tk.plain) continue;
        for (let j = 0; j < Math.min(st.queue.length, QUEUE_SHOWN - 1); j++) glow(queueAt(j + 1), POWER[tk.kind].fill, Math.sin(Math.PI * u) * 0.9, u);
      }
    } else {
      faded(worldFade, () => {
        drawQueue(st.queue, { hidden: legion, boost: st.boost });
        drawQueueCount(st.queue.length + ((e === 'summon' && b.queued) || e === 'revive' ? 1 : 0));
      });
    }

    // ----- the soldier -----
    const r6 = summonTimes(b);
    if (r6 && isObj(b.soldier)) {
      summonLanding(st, b, r6, ms, fx, t, walking);
    } else if (e === 'summon' && isObj(b.soldier) && legion) {
      legionSummon(st, b, t, ms, walking);
    } else if (st.waiting && sol) {
      if (power && ms >= power.wheel.end) powerUp(st, b, power, ms, sol, queueAt(0), { labels: span((ms - power.wheel.end) * power.pace, 0, 200) });
      else drawSoldier(sol, queueAt(0), { labels: 0 });
    } else if (e === 'summon' && isObj(b.soldier)) {
      const up = walking ? clamp01(ms / walking.from) : t; // it rises before it walks
      const rise = easeOut(span(up, 0.05, 0.6));
      const color = pick(GLOW, b.soldier.type) ?? GLOW[0];
      const glowK = Math.sin(Math.PI * span(up, 0, 0.95));
      const hellSummon = (b.world ?? st.world) === 'feature'; // Feature Spin soldiers rise from hellfire
      if (b.queued) {
        const slot = st.queue.length;
        if (slot < QUEUE_SHOWN) {
          const at = queueAt(slot);
          if (hellSummon) hellfire(at, t);
          glow(at, color, glowK * 0.8, t);
          drawSoldier(b.soldier, at, { alpha: 0.7, labels: 0, rise });
          const box = soldierArt(b.soldier, at) ?? boxAt(at);
          multPopups(b.soldier, mid(box), box.top - Math.round(L.font * 0.9), t, color);
        }
        if (sol) drawSoldier(sol, first);
      } else {
        const from = standAt(0);
        if (hellSummon) hellfire(from, up);
        glow(from, color, glowK, up);
        const to = meetAt('soldier', b.soldier);
        const w = walkIn(walking, ms, from.x - to.x, num(b.soldier.id));
        drawSoldier(b.soldier, to, { rise, walk: w.dx, dy: w.dy, labels: span(up, 0.6, 0.75) });
        const box = moved(soldierArt(b.soldier, to) ?? boxAt(to), w.dx, 0);
        multPopups(b.soldier, box.right + 4 * s, box.top + 10 * s, up, color, 'left');
      }
    } else if (sol) {
      const o = { flash: fx.flashSoldier, tint: fx.tintSoldier };
      if (e === 'hit' || e === 'bossHit') {
        o.frame = attackFrame(TL.hit.contact);
        const m = strikeMotion(anim, num(sol.type), reachTo(e === 'hit' ? monBox : lord), L.sp);
        o.dx = Math.round(m.dx);
        o.rot = m.rot;
      }
      if (hitEnd) {
        // B5: from where the killing hit left it, back to its place over TL.kill.soldierBack
        const from = strikeMotion(hitEnd.anim, num(sol.type), reachTo(monBox), L.sp).dx;
        o.dx = Math.round(from * (1 - easeInOut(span(ms, TL.kill.soldierBack[0], TL.kill.soldierBack[1]))));
      }
      if (e === 'counter' || e === 'bossCounter') {
        // The bar drops at contact and leaves the white trail; the soldier is knocked back 12 px in its red flash.
        if (anim >= TL.counter.contact) {
          o.hp = num(b.soldierHp, num(sol.hp));
          o.trail = trailValue(num(sol.hp), o.hp, ms - TL.counter.contact, TRAIL.fighter);
        }
        Object.assign(o, knocked(sinceCounter, 12, -1));
        bodyGlow(mid(solBox) + o.dx, bodyY(solBox), GLOW_R * L.sp, fx.tintSoldier, fx.flashSoldier);
      }
      if (e === 'heal') {
        glow(first, CHEST_GLOW.heal, Math.sin(Math.PI * span(opening, 0.35, 1)) * 0.9, opening);
        bodyGlow(mid(solBox), bodyY(solBox), GLOW_R * L.sp, fx.tintSoldier, fx.flashSoldier);
        // TL.heal into the chest's opening (after its drop, when its kill did not drop it) the gain shows, then the bar fills to it.
        const at = chestOpens(b) + TL.heal;
        if (anim >= at) {
          o.gain = num(b.soldierHp, num(sol.hp));
          o.hp = trailValue(num(sol.hp), o.gain, anim - at, TRAIL.gain);
        }
      }
      if (e === 'fall') {
        // B9: it tips back −80° about its back foot and sinks 8 px (ease-in, in the beat's slow motion), fades to 35 %,
        // then out by the beat's end; its labels go at once.
        const k = easeIn(span(anim, 0, TL.fall.tip));
        const [a, z] = TL.fall.fade;
        o.rot = -80 * k;
        o.dy = Math.round(8 * L.sp * k);
        o.labels = 1 - span(ms, 0, 150);
        o.alpha = anim < z ? lerp(1, 0.35, span(anim, a, z)) : 0.35 * (1 - span(anim, z, beatClock(b, 1, reduced(), spd).anim));
      }
      if (e === 'enterFeature' || e === 'exitFeature') { o.alpha = worldFade; o.labels = worldFade; }
      drawSoldier(sol, first, o);
      if (e === 'fall') dust((num(b.soldier) * 31 + st.kills * 101 + 11) | 0, mid(solBox), solBox.feet, anim);
    }
    if (e === 'revive' && isObj(b.soldier)) {
      // Revival: the fallen soldier rises again as a pale ghost where it fell, then walks to the back of the queue.
      const slot = st.queue.length;
      const to = queueAt(Math.min(slot, QUEUE_SHOWN));
      const m = easeInOut(span(t, 0.55, 0.95));
      const fell = meetAt('soldier', b.soldier);
      glow(fell, REVIVE_GLOW, Math.sin(Math.PI * span(t, 0, 0.6)), t);
      drawSoldier(b.soldier, fell, { rise: easeOut(span(t, 0.1, 0.45)), dx: snap(lerp(0, to.x - fell.x, m)), dy: -walkBob(t, m > 0 && m < 1),
        alpha: lerp(0.9, slot < QUEUE_SHOWN ? 0.7 : 0, m), labels: 0 });
    }

    // On the way out of Feature Spin the paused normal soldier comes back.
    if (e === 'exitFeature' && st.paused.length) {
      const back = st.paused[st.paused.length - 1];
      if (isObj(back.soldier)) {
        const k = span(t, 0.4, 0.7);
        const at = meetAt('soldier', back.soldier);
        glow(at, pick(GLOW, back.soldier.type) ?? GLOW[0], Math.sin(Math.PI * span(t, 0.35, 1)) * 0.7, t);
        drawSoldier(back.soldier, at, { rise: easeOut(k), alpha: k > 0 ? 1 : 0, labels: span(t, 0.7, 0.85) });
      }
    }

    // The queue's "?" marks, over the front soldier's picture where they overlap it.
    for (const mark of queueMarks) mark();
    queueMarks = null;

    // ----- the monster -----
    if (e === 'monster') {
      // B1: it rises out of the ground at the rightmost platform (as a summoned soldier does), throwing up clods, with a
      // ripple round its feet (purple for the Lich King); its labels come once it stands. Then it walks to the middle.
      const m = { tier: b.tier, config: b.config, hp: b.hp, maxHp: b.hp, pay: b.pay };
      const world = b.world ?? st.world;
      const box = monsterArt(m, standAt(4)) ?? boxAt(standAt(4));
      const to = meetAt('monster', m);
      const color = num(b.tier) === 5 ? CLAWS.purple : CLAWS.soul;
      ripple(mid(box), box.feet, anim, color);
      const w = walkIn(walking, ms, box.left - (monsterArt(m, to) ?? boxAt(to)).left, num(b.hp));
      drawMonster(m, to, { rise: easeOut(span(anim, 0, TL.rise.up)), walk: w.dx, dy: w.dy, labels: span(anim, TL.rise.labels[0], TL.rise.labels[1]) });
      clods((num(b.tier) * 31 + num(b.config) * 17 + num(b.hp) * 7 + st.kills * 101) | 0, mid(box), box.feet, anim, color);
    } else if (mon) {
      const o = { flash: fx.flashMonster, tint: fx.tintMonster };
      if (e === 'hit') {
        // The bar drops at contact and leaves the white trail; the monster is knocked back 10 px in its flash.
        if (anim >= TL.hit.contact) {
          o.hp = num(b.monsterHp, num(mon.hp));
          o.trail = trailValue(num(mon.hp), o.hp, ms - TL.hit.contact, TRAIL.fighter);
        }
        Object.assign(o, knocked(sinceHit, 10, 1));
        bodyGlow(mid(monBox) + o.dx, bodyY(monBox), GLOW_R * L.sp, fx.tintMonster, fx.flashMonster);
      }
      if (e === 'counter') {
        o.frame = attackFrame(TL.counter.contact);
        const m = counterMotion(anim, reachTo(monBox), L.sp);
        o.dx = -Math.round(m.dx);
        o.sy = m.sy;
      }
      if (e === 'kill') {
        // B5: it breaks up (the bone shards) and fades; its labels go first.
        o.alpha = 1 - span(ms, TL.kill.fade[0], TL.kill.fade[1]);
        o.labels = 1 - span(ms, 0, 150);
        // The killing blow's knock-back and flash run out, and its trail goes on from the HP before it.
        Object.assign(o, knocked(struck.anim, 10, 1));
        if (!reduced()) {
          o.tint = mon.struck?.crit ? TINT.crit : TINT.white;
          o.flash = struck.real < STRUCK_MS ? 1 : 0;
        }
        if (isObj(mon.struck)) o.trail = trailValue(num(mon.struck.from), num(mon.hp), struck.real, TRAIL.fighter);
        bodyGlow(mid(monBox) + o.dx, bodyY(monBox), GLOW_R * L.sp, o.tint, o.flash);
      }
      if (e === 'exitFeature') {
        // Feature Spin is over: the monster turns away and walks off to the right.
        o.dx = snap(easeIn(span(t, 0, 0.5)) * (L.W - last.x));
        o.alpha = 1 - span(t, 0.2, 0.5);
        o.labels = 1 - span(t, 0, 0.15);
      }
      drawMonster(mon, last, o);
    }

    // ----- the Undead Lord -----
    const boss = st.boss;
    if (e === 'boss') {
      const m = { hp: b.hp, maxHp: b.hp };
      const { rise, bar } = TL.boss;
      lordMist(Math.sin(Math.PI * span(ms, rise[0] - 200, rise[1] + 300)), t);
      drawLord(m, { rise: easeOut(span(ms, rise[0], rise[1])), labels: span(ms, bar[0], bar[0] + 100), fill: b.hp * easeOut(span(ms, bar[0], bar[1])) });
    } else if (boss && (num(boss.hp) > 0 || e === 'bossFall')) {
      // A Lord at 0 HP has fallen: only its bossFall beat draws it (a round capped there ends with it gone).
      const o = { flash: fx.flashMonster, tint: fx.tintMonster };
      // Its bar's ghost: an earlier hit's (st.bossTrail, aged by this beat's ms) until a bossHit's contact, which starts
      // a new one from the higher of the HP before it and the old ghost's top then (as playback's apply() does). From
      // contact the number shows the HP left and the red drops to it over GIANT.drop ms (real ms, through the stop).
      const hp0 = num(boss.hp);
      const old = st.bossTrail;
      const oldAt = when => giantTrail(num(old.from), hp0, num(old.age) + when);
      o.trail = old ? oldAt(ms) : null;
      if (e === 'bossHit') {
        if (anim >= TL.hit.contact) {
          o.hp = num(b.bossHp, hp0);
          o.fill = lerp(hp0, o.hp, span(ms, TL.hit.contact, TL.hit.contact + GIANT.drop));
          o.trail = giantTrail(Math.max(hp0, old ? oldAt(TL.hit.contact) : hp0), o.hp, ms - TL.hit.contact);
        }
        // Knocked back only 4 px, in a larger glow.
        Object.assign(o, knocked(sinceHit, 4, 1));
        bodyGlow(mid(lord) + o.dx, Math.round((lord.top + lord.feet) / 2), 130 * L.sp, fx.tintMonster, fx.flashMonster);
      }
      if (e === 'bossCounter') {
        o.frame = attackFrame(TL.counter.contact);
        const m = counterMotion(anim, reachTo(lord), L.sp);
        o.dx = -Math.round(m.dx);
        o.sy = m.sy;
      }
      if (e === 'bossFall') {
        // It sinks back into the ground it rose from.
        const { flash, gone } = TL.bossFall;
        lordMist(Math.sin(Math.PI * span(ms, flash, gone + 300)), t);
        o.rise = 1 - easeIn(span(ms, flash, gone));
        o.alpha = 1 - span(ms, lerp(flash, gone, 0.5), gone);
        o.labels = 1 - span(ms, 0, 250);
        o.hp = 0;
      }
      if (e === 'exitFeature') {
        // Feature Spin failed with the Lord standing: it fades as the world changes.
        o.alpha = 1 - span(t, 0, 0.3);
        o.labels = 1 - span(t, 0, 0.15);
      }
      drawLord(boss, o);
    }

    // ----- what the beat adds on top -----
    // A heal's number floats up beside the soldier's body, on its right, clear of its labels.
    const besideSoldier = { x: solBox.right + 4 * s, y: bodyY(solBox) };
    // A hit's and a counter's numbers rise from just over the struck fighter's labels.
    const numberAt = box => ({ x: mid(box), y: box.top - labelsOver() - Math.round(L.font * 0.8) });
    const aboveMonster = numberAt(monBox);
    const aboveSoldier = numberAt(solBox);
    // Where the monster stood (its body's centre, from the layout: by a chest beat it has gone).
    const stood = () => ({ x: last.x + (FIGHTER * s) / 2, y: last.y + (FIGHTER / 2) * s });
    // A chest beat's chest: unless its kill dropped it, it bursts out where the monster stood with 8 bone shards and
    // drops (TL.drop); then it opens at chestAt(). Its centre and top, for the popups.
    const openChest = () => {
      const at = chestAt(chest);
      if (b.dropped !== true) {
        const seed = st.kills * 3 + CHEST_KINDS.indexOf(chest);
        const from = stood();
        boneShards(seed, from.x, from.y, L.py + 2 * s, anim, 1 - span(anim, TL.drop.end, TL.drop.end + 300), 8);
        if (!chestDrop(chest, anim, TL.drop, from, seed)) return { cx: at.x + chestSize(chest).w / 2, y: at.y };
      }
      return drawChest(chest, opening, at);
    };
    // The Lord's damage numbers rise near the impact, to the left of its face.
    const onLord = { x: mid(lord) - (lord.right - lord.left) * 0.18, y: bodyY(lord) };
    // The strike's and the counter's marks: the slash, star and claws in real ms from contact (they play through the
    // hit-stop), the debris on the animation's clock (it waits out the freeze); seeded by the blow (its damage and the HP
    // it left) and the kills so far.
    const seedOf = (dmg, hp) => (num(dmg) * 31 + num(hp) * 17 + st.kills * 101) | 0;
    // At the struck body (`front`: its art's left edge, `y` its chest): the slash round it (centred a little towards the
    // striker, so its front shows over the gap between them), the crit's star on its front where the blow lands, and the
    // debris flying on from there. `age` / `animAge`: real and animation ms since contact.
    const strike = (front, x, y, crit, { age, animAge, seed }) => {
      if (age < 0) return;
      const look = crit ? { r: 60 * L.sp, thick: 16 * L.sp, color: TINT.crit, glow: '#FF9A2A' } : { r: 42 * L.sp, thick: 10 * L.sp, color: TINT.white, glow: '#8FD0FF' };
      slash(x - look.r * 0.35, y, age, look);
      if (crit) critStar(front + 2 * s, y - 2 * s, age, 32 * L.sp);
      debris(seed, x, y, animAge, 1, crit ? TINT.crit : BONE_SHARD);
    };
    const hitNow = { age: ms - TL.hit.contact, animAge: sinceHit, seed: b ? seedOf(b.dmg, b.monsterHp ?? b.bossHp ?? b.soldierHp) : 0 };
    // Keep the two lines level and scale them with the battlefield, even on wide displays.
    const hitLines = (dmg, crit, alpha = 1) => {
      const pixel = { weight: 400, family: PIXEL, stroke: GIANT.outline };
      const unit = Math.min(L.laneW, (L.laneBottom - L.laneTop - L.hudH) * 2.2);
      const amount = { ...pixel, alpha, str: S.lordDamage(Math.max(0, Math.round(num(dmg)))),
        size: Math.round(unit * (crit ? 0.062 : 0.049)), color: GIANT.number, pop: 1.12 };
      return crit ? [{ ...pixel, alpha, str: S.critShout, size: Math.round(unit * 0.09), color: GIANT.crit, pop: 1.15 }, amount] : [amount];
    };
    // A hit's or counter's numbers over the struck fighter's labels (`over`), when they rise their whole way under the
    // stats bar there; else (a short window, a tall fighter) over its body (`box`), on its side of the middle where they
    // fit, their top kept at `ceil` (the heads, and the Lord's labels: they never rise into any labels).
    const heads = Math.max(solBox.top, mon ? monBox.top : 0);
    const numbers = (lines, box, over, age, { ceil = heads, right = null, life }) => {
      const { h, last: lastH } = stackOf(lines);
      // Over the labels only when the stack can rise its whole way (floatLines' 40 spec px) there.
      if (over && over.y + lastH / 2 - h - Math.round(40 * L.sp) >= (boss ? bossMeter().bottom : L.laneTop + L.hudH) + lineGap()) floatLines(lines, over.x, over.y, age, { right, life });
      else if (!over) floatLines(lines, L.laneX + L.laneW / 2, risingTo(lines, ceil), age, { ceil, life });
      else floatLines(lines, mid(box), risingTo(lines, ceil), age,
        { left: box === solBox ? null : L.meetX + roomGap, right: box === solBox ? soldierRightEdge() : null, ceil, life });
    };
    // Preserve the killing blow's motion across the beat boundary, then fade it before the reward.
    // Any other number floats its whole time, on into the next beats (marks).
    const lifeFor = crit => (b?.e === 'hit' && b.monsterHp === 0 ? 800 : crit ? TL.marks.crit : TL.marks.dmg);
    const roomGap = midGap();
    // A counter's red number alone (R10: no caption under it; the rule is in the rulebook).
    const counterNumbers = (ceil, dmg = b.dmg, age = ms - TL.counter.contact) => numbers(
      [{ str: S.damage(shownHp(dmg)), size: specFont(24), color: TINT.soldier }], solBox, aboveSoldier, age,
      { ceil, right: soldierRightEdge(), life: TL.marks.dmg });
    /** A blow's number on the Giant (Task 5), `age` ms since it showed. */
    const giantNumbers = (dmg, crit, age) => {
      const lines = hitLines(dmg, crit);
      const ceil = Math.max(bossMeter().bottom, L.speedBottom ?? 0) + lineGap();
      // Reserve the widest line at peak size so the pair rises on one fixed axis.
      const half = Math.max(...lines.map(l => textWidth(l.str, Math.round(l.size * l.pop), l.weight, l.family))) / 2;
      const x = clamp(crit ? L.laneX + L.laneW * 0.54 : onLord.x,
        soldierRightEdge() + midGap() + half, L.laneX + L.laneW - L.pad - half);
      const rise = 60;
      floatLines(lines, x, Math.max(onLord.y, risingTo(lines, ceil, rise)), age, { ceil, rise, life: crit ? TL.marks.crit : TL.marks.dmg });
    };
    // The numbers of the beats before, still in the air (st.marks), until this beat's own takes their place.
    const { foe, sol: onSol } = st.marks;
    const counterCeil = Math.max(heads, boss ? bossMeter().bottom + lineGap() : 0);
    if (foe && !((e === 'hit' || e === 'bossHit') && ms >= TL.hit.contact)) {
      if (boss) giantNumbers(foe.dmg, foe.crit, foe.age + ms - (foe.crit ? TL.hit.bossCritStop : 0));
      else if (mon && e !== 'kill') numbers(hitLines(foe.dmg, foe.crit), monBox, foe.crit ? null : aboveMonster, foe.age + ms, { life: TL.marks.dmg });
    }
    if (onSol && sol && !((e === 'counter' || e === 'bossCounter') && ms >= TL.counter.contact)) counterNumbers(counterCeil, onSol.dmg, onSol.age + ms);

    const soldierBody = { x: mid(solBox), y: bodyY(solBox) };
    // A chest's popups keep right of where the fighters meet: off the soldier's labels.
    const left = L.meetX;
    // A kill's reward (rewardPlan): placed over its monster, also once a chest has taken the monster's place. It stands
    // in the lane behind a chest flying out; render draws its flight to TOTAL, and the streak's rate, over the stats bar.
    const look = rewardOf(st, b);
    if (look) {
      const box = look.monster ? monsterArt(look.monster, meetAt('monster', look.monster)) ?? monBox : monBox;
      reward = { look, plan: rewardPlan(b), at: rewardAt(look.final, box) };
      if (!(ms >= reward.plan.toTotal?.[0])) drawReward(reward, ms, null);
    }
    switch (e) {
      case 'hit': {
        // B2 / B3: the slash, debris and (a crit) the star at the monster's body; its number over its head, and a crit's
        // words over the number (a crit always kills a monster: its number goes on in the kill beat).
        const kx = knocked(sinceHit, 10, 1).dx;
        strike(monBox.left + kx, mid(monBox) + kx, bodyY(monBox), !!b.crit, hitNow);
        numbers(hitLines(b.dmg, b.crit), monBox, b.crit ? null : aboveMonster, ms - TL.hit.contact, { life: lifeFor(b.crit) });
        break;
      }
      case 'bossHit': {
        // K4 / K5 and Task 5 (the demo's `boss`), at the Giant as drawn (lordBox): a normal hit's slash and shards and
        // its white number; a crit's pixel slash for GIANT.slashMs from contact and its shards, then, once its stop is
        // over, "CRIT!" in red over its white number. Its damage grouped (the felling blow's
        // in full, as the event has it); Jersey with #07040a outlines.
        const kx = knocked(sinceHit, 4, 1).dx;
        const chest = Math.round(lord.top + (lord.feet - lord.top) * 0.4);
        if (b.crit) {
          giantSlash(mid(lord) + kx, chest, 0.75 * (lord.feet - lord.top), hitNow.age);
          debris(hitNow.seed, mid(lord) + kx, chest, hitNow.animAge, 1, TINT.crit);
        } else strike(lord.left + kx + 6 * s, mid(lord) + kx, chest, false, hitNow);
        if (fx.flashRed > 0) {
          // The crit's red flash (none with reduced motion) over the whole window but under its words, so CRIT! reads
          // from its first frame: overdrawn by the shake's reach, the window's clip keeps it inside.
          const reach = Math.ceil(10 * L.s);
          ctx.fillStyle = `rgba(${GIANT.flash.rgb}, ${fx.flashRed})`;
          ctx.fillRect(L.laneX - reach, L.laneTop + L.hudH - reach, L.laneW + 2 * reach, L.laneBottom - L.laneTop - L.hudH + 2 * reach);
        }
        giantNumbers(b.dmg, b.crit, ms - TL.hit.contact - (b.crit ? TL.hit.bossCritStop : 0));
        break;
      }
      case 'counter':
        if (horseRoars(mon)) shockwave(soldierBody.x, soldierBody.y, ms - TL.counter.contact);
        else if (mon?.tier === 4) wingGust(soldierBody.x, soldierBody.y, ms - TL.counter.contact,
          stepOf(mon) >= 3 ? '#ffaf32' : '#ff4d48');
        else claws(soldierBody.x, soldierBody.y, ms - TL.counter.contact, num(mon?.tier) === 5 ? CLAWS.purple : CLAWS.soul);
        counterNumbers(heads);
        break;
      case 'bossCounter':
        shockwave(soldierBody.x, soldierBody.y, ms - TL.counter.contact, hitNow.seed);
        counterNumbers(counterCeil);
        break;
      case 'bossFall':
        total = Math.round(lerp(st.total, num(b.total, st.total), easeOut(span(ms, TL.bossFall.pay[0], TL.bossFall.pay[1]))));
        break;
      case 'kill': {
        if (mon) {
          // The killing hit's marks and number go on (its star, its shards, "CRIT!"), where it left them.
          const crit = !!mon.struck?.crit;
          if (isObj(mon.struck)) {
            const kx = knocked(struck.anim, 10, 1).dx;
            strike(monBox.left + kx, mid(monBox) + kx, bodyY(monBox), crit,
              { age: struck.real, animAge: struck.anim, seed: seedOf(mon.struck.dmg, 0) });
            const damageAlpha = 1 - span(ms, TL.reward.pop[0] / 2, TL.reward.pop[0]);
            numbers(hitLines(mon.struck.dmg, crit, damageAlpha), monBox, crit ? null : aboveMonster, struck.real, { life: 800 });
          }
          // B5 / FX-10 / FX-11: the bone shards at once (on the ground, fading over the beat's last 200 ms), the souls.
          const y = bodyY(monBox);
          const end = beatMs(b, spd);
          boneShards(st.kills + 1, mid(monBox), y, monBox.feet, ms, 1 - span(ms, end - 200, end));
          souls(((st.kills + 1) * 13 + 5) | 0, mid(monBox), y, ms);
        }
        coinBurst(((st.kills + 1) * 31 + 7) | 0, 18, mid(monBox), bodyY(monBox), monBox.feet, ms - TL.reward.pop[0]);
        // Once the reward is up (and multiplied by its streak) the first chest ahead bursts out where the monster broke and
        // lands there, where it sits to the beat's end (R11: in front of the reward and its coins).
        const kind = b.ahead?.chests?.[0];
        if (isChestKind(kind)) {
          const from = mon ? { x: mid(monBox), y: bodyY(monBox) } : stood();
          if (chestDrop(kind, anim, rewardPlan(b).chest, from, (st.kills + 1) * 3 + CHEST_KINDS.indexOf(kind))) drawChest(kind, 0, chestAt(kind));
        }
        break;
      }
      // The chest beats: the chest drops first unless its kill dropped it, then opens; its popups at their fractions of the
      // opening. A gold chest bursts with coins and its rate flies into the reward (drawRate).
      case 'heal': {
        openChest();
        popup(S.healed(shownHp(b.amount)), besideSoldier.x, besideSoldier.y, opening, 0.4, { size: Math.round(L.font * 1.5), color: '#7cff8a', left });
        break;
      }
      case 'gold': {
        const c = openChest();
        const plan = rewardPlan(b);
        coinBurst((st.kills * 31 + 7) | 0, 60, c.cx, c.y, L.py + 2 * s, (ms - plan.token.pop[0]) * 1.1);
        if (reward) drawRate(reward, ms, { x: c.cx, y: c.y, size: reward.at.size * RATE_SIZE });
        break;
      }
      case 'featureChest': {
        const c = openChest();
        popup(st.world === 'feature' ? S.reinforcement : S.featureChest, c.cx, c.y - 4 * s, opening, CHEST_POPUP,
          { size: Math.round(L.font * 1.4), color: '#e0a8ff', rise: reward ? 6 : 18, left }); // under a reward held over it
        break;
      }
    }
    if (powerLate) powerLate(); // the power-up's tokens and READY, over the fighters
    return total;
  }

  /**
   * R6's landing, in the window, `ms` real ms into an opening summon (summonTimes `T`): nothing new until the drop
   * (a soldier already there stays); then the soldier drops 140 spec px over TL.summon.drop, fading in, and lands in its
   * type's colour: a ring out to 90 + level·30 spec px, 12 + level·8 clods and points of light, the flash (beatFx) and,
   * from level 2, a pillar of light (silver, level 3 gold). Its labels come after the landing; no text over its head.
   * Then it walks to the middle (`walking`, walkOf's).
   */
  function summonLanding(st, b, T, ms, fx, t, walking) {
    const s = L.s;
    if (ms < T.drop) {
      if (st.soldier) drawSoldier(st.soldier, meetAt('soldier', st.soldier));
      return;
    }
    const first = standAt(0);
    const to = meetAt('soldier', b.soldier);
    const w = walkIn(walking, ms, first.x - to.x, num(b.soldier.id));
    const color = pick(GLOW, b.soldier.type) ?? GLOW[0];
    const box = soldierArt(b.soldier, first) ?? boxAt(first);
    const x = Math.round(mid(box));
    const since = ms - T.land;
    if (T.level >= 2) pillar(x, box.feet, since, PILLAR.colors[T.level - 2]);
    landRing(x, box.feet, since, (90 + 30 * T.level) * L.sp, color);
    const k = span(ms, T.drop, T.land);
    bodyGlow(x, bodyY(box), 70 * L.sp, fx.tintSoldier, fx.flashSoldier);
    drawSoldier(b.soldier, to, { walk: w.dx, dy: w.dy - snap(140 * L.sp * (1 - easeIn(k))), alpha: k, frame: k < 1 ? 0 : undefined,
      flash: fx.flashSoldier, tint: fx.tintSoldier, labels: span(ms, T.land, T.land + FADE_MS) });
    landBurst(x, box.feet, since, 12 + 8 * T.level, color);
    multPopups(b.soldier, box.right + to.x + w.dx - first.x + 4 * s, box.top + 10 * s, t, color, 'left', T.land / T.end);
  }

  /** R6's landing ring: an ellipse round the feet (x, y) growing to radius `rad` (device px) over RING_MS, fading. */
  function landRing(x, y, since, rad, color) {
    if (!(since >= 0 && since < RING_MS)) return;
    const k = since / RING_MS;
    const rx = Math.max(1, rad * lerp(0.25, 1, easeOut(k)));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha *= 1 - easeIn(k);
    ctx.lineWidth = Math.max(L.s, Math.round(5 * L.sp));
    ctx.beginPath();
    ctx.ellipse(x, Math.round(y), rx, rx * 0.3, 0, 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  /** R6's pillar of light from the feet (x, y) up to the window's top, PILLAR.ms from the landing, narrowing as it fades. */
  function pillar(x, y, since, color) {
    if (!(since >= 0 && since < PILLAR.ms)) return;
    const k = since / PILLAR.ms;
    const top = insideOf(L).y;
    ctx.save();
    ctx.fillStyle = color;
    for (const [w, a] of [[48, 0.2], [30, 0.3], [12, 0.6]]) {
      const half = Math.max(L.s, snap((w * L.sp * (1 - 0.5 * k)) / 2));
      ctx.globalAlpha = a * (1 - easeIn(k));
      ctx.fillRect(x - half, top, 2 * half, y - top);
    }
    ctx.restore();
  }

  /** R6's landing burst at the feet (x, y): `n` clods of earth (even) and points of `color` light (odd), thrown up. */
  function landBurst(x, y, since, n, color) {
    if (!(since >= 0)) return;
    const parts = burst(611, n, since, { angle: [-165, -15], speed: [150, 380], gravity: 1100, floor: 0, life: [380, 620], size: [3, 6] });
    const base = ctx.globalAlpha;
    ctx.save();
    parts.forEach((p, i) => {
      if (p.alpha <= 0) return;
      const w = dot(p.size);
      ctx.globalAlpha = base * p.alpha;
      ctx.fillStyle = i % 2 ? color : '#4a3826';
      ctx.fillRect(Math.round(x + p.x * L.sp - w / 2), Math.round(y + p.y * L.sp - w), w, w);
    });
    ctx.restore();
  }

  /** A disc of radius `rad` (device px) at (x, y) in whole art px (L.s), row by row. */
  function disc(x, y, rad, color, alpha) {
    const u = L.s;
    const x0 = Math.round(x / u) * u;
    const y0 = Math.round(y / u) * u;
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    if (rad < u) {
      ctx.fillRect(x0 - u / 2, y0 - u / 2, u, u);
      return;
    }
    const n = Math.ceil(rad / u);
    for (let j = -n; j < n; j++) {
      const yc = (j + 0.5) * u;
      if (Math.abs(yc) > rad) continue;
      const hw = Math.round(Math.sqrt(rad * rad - yc * yc) / u) * u;
      if (hw > 0) ctx.fillRect(x0 - hw, y0 + j * u, 2 * hw, u);
    }
  }
  /**
   * An orb of light of radius `rad` (device px): a faint halo, a dark rim (so a pale orb still shows on the pale drums),
   * the body in `color`, a white core.
   */
  function orb(x, y, rad, color, alpha = 1) {
    if (!(alpha > 0 && rad > 0)) return;
    disc(x, y, rad * 1.4, color, 0.22 * alpha);
    disc(x, y, rad + L.s, '#2a1a0a', 0.4 * alpha);
    disc(x, y, rad, color, 0.9 * alpha);
    disc(x, y, rad * ORB.core, '#ffffff', alpha);
  }

  /**
   * R6's light, over the whole scene (`ms` real and `anim` animation ms into an opening summon, summonTimes `T`): from
   * `head` each winning cell (`order`) is an orb that flies, accelerating, to the reels' centre; at `merge` they are one
   * orb of radius 20 + level·10 with a ring; from `flight` it arcs (ARC spec px over the straight line, never off the
   * canvas's top) to over the soldier's stand, dropping sparks in the type's colour, its size going from the reels'
   * scale to the lane's; as the soldier drops it fades into it. Spec px are a cell's 88th at the reels (a cell's orb is
   * 0.36 of the cell across) and L.sp in the lane. The flight's progress is in animation ms (level 3's slow motion).
   */
  function drawOrbs(b, T, order, ms, anim) {
    const out = TL.summon.drop / 2; // the orb fades into the dropping soldier over this
    if (!(ms >= T.head && ms < T.drop + out)) return;
    const color = pick(GLOW, b.soldier?.type) ?? GLOW[0];
    const r = L.rs;
    const cellAt = i => ({ x: L.cabX + (COL_X[i % 3] + 1 + CELL / 2) * r, y: L.cabY + (COL_Y + 1 + Math.floor(i / 3) * CELL + CELL / 2) * r });
    const centre = cellAt(4);
    const reel = (CELL * r) / 88; // device px per spec px at the reels
    const big = 20 + 10 * T.level;
    ctx.save();
    if (ms < T.merge) {
      const u = easeIn(span(ms, T.head, T.merge));
      for (const i of order) {
        const c = cellAt(i);
        orb(lerp(c.x, centre.x, u), lerp(c.y, centre.y, u), ORB.r * reel, color);
      }
    } else if (ms < T.flight) {
      const since = ms - T.merge;
      orb(centre.x, centre.y, big * reel * lerp(0.7, 1, easeOut(span(since, 0, 120))), color);
      mergeRing(centre, big * reel, since, color);
    } else {
      // The flight, in animation ms from its start to the drop's.
      const at = v => beatClock(b, v / T.end, reduced(), spd).anim;
      const a0 = at(T.flight);
      const len = Math.max(1, at(T.drop) - a0);
      const box = isObj(b.soldier) ? soldierArt(b.soldier, standAt(0)) ?? boxAt(standAt(0)) : boxAt(standAt(0));
      const to = { x: mid(box), y: bodyY(box) - 140 * L.sp };
      const unit = u => lerp(reel, L.sp, u);
      const where = a => {
        const u = easeInOut(clamp01(a / len));
        return orbPath(centre, to, u, { lift: ARC * L.sp, top: big * unit(u) });
      };
      const a = clamp(anim - a0, 0, len);
      const u = easeInOut(a / len);
      if (ms < T.drop) {
        mergeRing(centre, big * reel, ms - T.merge, color);
        for (const p of sparks(where, a, { every: 16, life: 260, seed: 61, jitter: 8 * unit(u) })) {
          const w = Math.max(L.s, snap(ORB.spark * unit(u) * (0.6 + p.k)));
          ctx.globalAlpha = p.k;
          ctx.fillStyle = color;
          ctx.fillRect(Math.round(p.x - w / 2), Math.round(p.y - w / 2), w, w);
        }
        // the band of light behind it: smaller, fainter orbs along the last stretch of its way
        for (let j = 5; j >= 1; j--) {
          const p = where(a - j * 14);
          orb(p.x, p.y, big * unit(u) * (1 - j * 0.13), color, 0.5 * (1 - j / 6));
        }
      }
      const p = where(a);
      const fade = 1 - span(ms, T.drop, T.drop + out);
      orb(p.x, p.y, big * unit(u) * lerp(0.5, 1, fade), color, fade);
    }
    ctx.restore();
  }
  /** The merge's ring round (c.x, c.y): out from `rad` to twice it over TL.summon.toCentre ms, fading. */
  function mergeRing(c, rad, since, color) {
    const len = TL.summon.toCentre;
    if (!(since >= 0 && since < len)) return;
    const k = since / len;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = 1 - k;
    ctx.lineWidth = Math.max(L.s, Math.round(rad / 6));
    ctx.beginPath();
    ctx.arc(c.x, c.y, rad * lerp(1, 2, easeOut(k)), 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  // ----- Part 3 Task 8: the soldier's power-up (the demo's soldier) -----
  let powerLate = null; // this frame's power-up tokens and READY banner, drawn at the end of drawLane

  /**
   * The power-up (`plan`, powerPlan; beat `b`'s `power`) of soldier `sol` standing at `from`, `ms` into its beat: its
   * aura in the last token's colour (gold from READY) behind it, scaled 1.08 / 1.14 / 1.2 as the tokens arrive, its
   * labels rolling from its base ATK and HP to its own (powerShown); each token's 40 sparks from its body as it arrives
   * (a plain one's, below ×1, have none); over the march it walks to the middle, meetAt('soldier'). The tokens fly to
   * where it is drawn now, so they follow it wherever its place is. Every effect's age is in the design's ms: the
   * beat's × the plan's pace.
   */
  function powerUp(st, b, plan, ms, sol, from, { rise = 1, labels = 1 } = {}) {
    const stats = powerStats(b.power, sol);
    const shown = powerShown(plan, stats, ms);
    const view = { ...sol, atk: shown.atk, hp: shown.hp, initialHp: shown.hp, maxHp: shown.hp };
    const to = meetAt('soldier', view);
    const w = walkIn(walkOf(b), ms, from.x - to.x, num(sol.id)); // the demo's march is linear
    const rest = moved(soldierArt(view, to) ?? boxAt(to), w.dx, 0);
    const box = moved(rest, 0, w.dy);
    frontLabels = labelsArea(rest); // it is the front soldier now: the queue's "?" keeps clear of its labels
    const seed = (num(sol.id) * 131 + num(sol.atk) * 7 + num(sol.hp)) | 0;
    if (shown.aura) aura(box, shown.aura === 'ready' ? POWER.ready.aura : POWER[shown.aura].aura, ms * plan.pace, seed);
    const B = labelBlock(L);
    // The centred summary leaves the left quarter for the soldier's stats.
    const compactAtk = plan.full && ms < plan.march[0];
    drawSoldier(view, to, { walk: w.dx, dy: w.dy, sx: shown.scale, sy: shown.scale, rise, labels, compactAtk });
    plan.tokens.forEach((tk, i) => { if (!tk.plain) powerSparks(seed + 17 * (i + 1), mid(box), bodyY(box), (ms - tk.arrive) * plan.pace, POWER[tk.kind].fill); });
    const top = st.boss ? bossMeter().bottom : L.laneTop + L.hudH; // the tokens keep under the Giant's bar
    // Where the soldier's labels end on the right (drawLabels centres its widest row on the art, kept in the lane).
    const widest = Math.max(textWidth(S.soldierLine(view.type, levelOf(view), shownHp(view.atk)), typeSize ?? B.typeSize),
      textWidth(S.lordHp(shown.hp, shown.hp), L.font), B.barW);
    const labelsRight = Math.max(L.laneX + midGap() + widest / 2, mid(rest)) + widest / 2;
    powerLate = () => {
      const boost = plan.full ? boostLayout(top, labelsRight) : null;
      if (plan.full && ms < plan.march[0]) powerPanel(plan, stats, shown, b.power, ms, top, boost);
      powerTokens(plan, b.power, { x: mid(box), y: bodyY(box) }, box, ms, top, labelsRight, boost);
      if (plan.ready != null) readyBanner((ms - plan.ready) * plan.pace, top, boost);
    };
  }

  // The big, flying multiplier has its own scale independent of the summary.
  function boostLayout(top, labelsRight) {
    const edge = L.laneX + L.laneW - L.pad;
    const height = L.laneBottom - top - L.pad;
    const width = Math.floor(Math.min(L.laneW * 0.5, height * 1.35, Math.max(L.laneW * 0.39, edge - labelsRight - L.pad)));
    const fs = Math.floor(Math.min(width / 10.5, height / 8.5));
    return { x: L.laneX + L.laneW / 2, width, fs, y: top + (L.laneBottom - top) * 0.26 };
  }

  function powerPanel(plan, stats, shown, power, ms, top, boost) {
    const unit = L.dpr;
    const height = L.laneBottom - top;
    const fs = Math.floor(Math.min(height * 0.096, L.laneW * 0.41 / 8, L.font * 1.875));
    if (fs < 8 * unit) return;
    const width = Math.floor(Math.min(L.laneW * 0.44, 9.2 * fs));
    const x = Math.round(boost.x - width / 2), right = x + width, h = 5 * fs;
    const y = Math.round((top + L.laneBottom - h) / 2);
    const pad = Math.round(fs * 0.55);
    const active = plan.tokens.findIndex(t => ms >= t.at && ms < t.roll[1] + TL.power.wait[t.kind] / plan.pace);
    const legion = plan.tokens.find(t => t.kind === 'legion');
    const boosted = legion && ms >= legion.arrive;
    const lit = tk => (tk.plain ? POWER.plain : POWER[tk.kind]).fill; // a LEGION below ×1 is plain grey, as its token
    const label = (str, px, row, color, space, align = 'left') => {
      const size = Math.min(fs, Math.floor(fs * space / textWidth(str, fs, 400, PIXEL)));
      text(str, px, y + row * fs, { size, color, align, weight: 400, family: PIXEL, stroke: null });
    };
    const rect = (inset, color) => {
      ctx.fillStyle = color;
      ctx.fillRect(x + inset, y + inset, width - 2 * inset, h - 2 * inset);
    };
    rect(0, '#08040d');
    rect(unit, '#ffd04a');
    rect(2 * unit, '#1a0e27');
    label(S.soldierPower, x + pad, 0.83, '#ffd04a', width - 2 * pad);
    for (const [i, kind] of ['atk', 'hp'].entries()) {
      const row = 2 + i;
      const applied = ms >= plan.tokens[i].arrive;
      const formula = String(stats[kind][0]) + (applied ? ' ×' + power[kind] : '');
      const tint = POWER[kind].fill;
      label(kind.toUpperCase(), x + pad, row, tint, width * 0.16);
      label(formula, x + width * 0.45, row, '#d9cae7', width * 0.42, 'center');
      label(shown[kind].toLocaleString('en'), right - pad, row,
        active === i || (active === 2 && !legion.plain) ? tint : '#fff6df', width * 0.26, 'right');
    }
    ctx.fillStyle = '#52395b';
    ctx.fillRect(x + pad, y + 3.55 * fs, width - 2 * pad, unit);
    const step = plan.tokens[active];
    if (boosted) label(S.powerFactor(power.legion), x + pad, 4.15, legion.plain ? lit(legion) : '#d5adff', width - 2 * pad);
    else if (step) label(S.powerStep(active + 1, step.kind), x + pad, 4.15, lit(step), width - 2 * pad);
  }

  /** A token's word: "ATK ×8", "HP ×6", "LEGION ×1.20". */
  const tokenText = (kind, power) => (kind === 'atk' ? S.atkMult(power.atk) : kind === 'hp' ? S.hpMult(power.hp) : S.legionToken(power.legion));

  /**
   * The tokens in flight `ms` into a power-up (`plan`): each drops in from above over the plan's `enter` (popping 0.2 →
   * 1.15 → 1 over POWER.pop) to its place, then flies over its `fly` into `target` (the soldier's body as it is
   * drawn, its art `box`), shrinking to 0.3× and fading to 0.3. Tokens that come together (the short one's) stand side
   * by side (stacked where the window is too narrow). Their places: right of the soldier, clear of its labels (right
   * of `labelsRight`) where the lane has the room, under `top` (the stats bar or the Giant's bar) and clear of the
   * speed button; their words in Jersey, never under 9 CSS px at rest. Clipped to the window under `top`.
   */
  function powerTokens(plan, power, target, box, ms, top, labelsRight, boost) {
    const live = plan.tokens.filter(tk => ms >= tk.at && ms < tk.arrive);
    if (!live.length) return;
    const group = plan.tokens.filter(tk => tk.at === live[0].at);
    const least = Math.round(POWER.least * L.dpr);
    const left = L.laneX + L.pad, right = L.laneX + L.laneW - L.pad;
    const sizeOf = fs => {
      const bd = Math.max(1, Math.round(fs * 0.11)), padX = Math.round(fs * 0.34);
      const parts = group.map(tk => ({ tk, str: tokenText(tk.kind, power), w: textWidth(tokenText(tk.kind, power), fs, 400, PIXEL) + 2 * (padX + bd) }));
      return { fs, bd, h: Math.round(fs * 1.1) + 2 * bd, gap: Math.round(fs * 0.4), parts };
    };
    let m = sizeOf(Math.max(least, Math.round(boost ? Math.min(boost.fs * 1.35, (boost.y - top) / 1.7) : L.font * 1.25)));
    const rowW = g => g.parts.reduce((n, p) => n + p.w, 0) + g.gap * (g.parts.length - 1);
    while (m.fs > least && rowW(m) * POWER.peak > (boost?.width ?? right - left)) m = sizeOf(m.fs - 1);
    const row = rowW(m) * POWER.peak <= right - left;
    const W = row ? rowW(m) : Math.max(...m.parts.map(p => p.w));
    const H = row ? m.h : m.h * m.parts.length + m.gap * (m.parts.length - 1);
    // The group's place: its centre a soldier and a half right of the soldier, under `top`, kept in the window (at the
    // pop's peak) and clear of the speed button in the window's corner.
    const hw = (W * POWER.peak) / 2, hh = (H * POWER.peak) / 2;
    let cx = clamp(boost?.x ?? mid(box) + 1.5 * (box.right - box.left), left + hw, Math.max(left + hw, right - hw));
    if (!boost && right - (labelsRight + L.pad) >= 2 * hw) cx = Math.max(cx, labelsRight + L.pad + hw);
    let cy = boost ? Math.max(top + hh, boost.y - hh - boost.fs * 0.3) : top + L.pad + hh;
    if (!L.speedOut && L.speedBottom > 0 && cy - hh < L.speedBottom + L.pad && cx + hw > right - L.speedWidth - L.pad) {
      if (right - L.speedWidth - L.pad - left >= 2 * hw) cx = right - L.speedWidth - L.pad - hw;
      else cy = L.speedBottom + 2 * L.pad + hh;
    }
    const places = m.parts.map((p, i) => {
      if (!row) return { x: cx, y: cy - H / 2 + m.h / 2 + i * (m.h + m.gap) };
      const x0 = cx - W / 2 + m.parts.slice(0, i).reduce((n, q) => n + q.w + m.gap, 0);
      return { x: x0 + p.w / 2, y: cy };
    });
    ctx.save();
    ctx.beginPath();
    ctx.rect(L.laneX, top, L.laneW, L.laneBottom - top);
    ctx.clip();
    m.parts.forEach((p, i) => {
      const tk = p.tk;
      if (!(ms >= tk.at && ms < tk.arrive)) return;
      const since = ms - tk.at;
      const place = places[i];
      let x = place.x, y = place.y, sc = 1, alpha = 1;
      if (since < plan.enter) {
        y = lerp(top - m.h, place.y, TOKEN_EASE(since / plan.enter));
        const u = since / Math.min(POWER.pop, plan.enter);
        if (u < 0.6) { sc = lerp(0.2, POWER.peak, easeOut(u / 0.6)); alpha = u / 0.6; } else if (u < 1) sc = lerp(POWER.peak, 1, easeInOut((u - 0.6) / 0.4));
      } else {
        const u = TOKEN_EASE(clamp01((since - plan.enter) / plan.fly));
        x = lerp(place.x, target.x, u);
        y = lerp(place.y, target.y, u);
        sc = lerp(1, 0.3, u);
        alpha = lerp(1, 0.3, u);
      }
      const z = v => Math.max(1, Math.round(v * sc));
      const w = z(p.w), h = z(m.h), bd = z(m.bd);
      const look = tk.plain ? POWER.plain : POWER[tk.kind];
      faded(alpha, () => {
        const bx = Math.round(x - w / 2), by = Math.round(y - h / 2);
        ctx.fillStyle = '#07040a';
        ctx.fillRect(bx, by, w, h);
        ctx.fillStyle = look.fill;
        ctx.fillRect(bx + bd, by + bd, w - 2 * bd, h - 2 * bd);
        text(p.str, x, y, { size: z(m.fs), color: look.ink, align: 'center', weight: 400, stroke: null, family: PIXEL });
      });
    });
    ctx.restore();
  }

  /**
   * READY FOR BATTLE (the demo's banner) `since` ms after it came: cream on #07040a with a #07040a outline, in a gold
   * border with a glow, centred just below the HUD and clear of the speed button.
   */
  function readyBanner(since, top, boost) {
    if (!(since >= 0)) return;
    const str = S.readyForBattle;
    const least = Math.round(POWER.least * L.dpr);
    const dims = fs => {
      const bd = Math.max(1, Math.round(fs * 0.09));
      return { fs, bd, w: textWidth(str, fs, 400, PIXEL) + 2 * (Math.round(fs * 0.45) + bd), h: Math.round(fs * 1.15) + 2 * bd };
    };
    const fit = (room, floor) => {
      let d = dims(Math.max(least, Math.round(boost ? Math.min(boost.fs * 1.2, (boost.y - top) / 1.65) : L.font * 1.5)));
      while (d.fs > floor && d.w * POWER.peak > room) d = dims(d.fs - 1);
      return d;
    };
    const cx = L.laneX + L.laneW / 2;
    const right = L.laneX + L.laneW - L.pad;
    const available = boost?.width ?? L.laneW - 2 * L.pad;
    const besideSpeed = 2 * (right - (L.speedWidth || 0) - cx);
    const d = fit(!L.speedOut && besideSpeed > available * 0.7 ? Math.min(available, besideSpeed) : available, least);
    const u = since / TL.power.ready.pop;
    const sc = u < 0.6 ? lerp(0.2, POWER.peak, easeOut(u / 0.6)) : u < 1 ? lerp(POWER.peak, 1, easeInOut((u - 0.6) / 0.4)) : 1;
    const alpha = u < 0.6 ? u / 0.6 : 1;
    const hw = (d.w * POWER.peak) / 2, hh = (d.h * POWER.peak) / 2;
    // Leave a small gap below the HUD, capped by the summary at peak scale.
    const clearance = (boost?.y ?? L.laneBottom) - top - 2 * hh - 2 * L.dpr;
    const offset = Math.min(L.font, (L.laneBottom - top) * 0.045);
    let cy = top + hh + Math.max(2 * L.dpr, Math.min(clearance, offset));
    if (!L.speedOut && L.speedBottom > 0 && cy - hh < L.speedBottom + L.pad && cx + hw > right - L.speedWidth) cy = Math.max(cy, L.speedBottom + L.pad + hh);
    const z = v => Math.max(1, Math.round(v * sc));
    const w = z(d.w), h = z(d.h), bd = z(d.bd);
    const bx = Math.round(cx - w / 2), by = Math.round(cy - h / 2);
    faded(alpha, () => {
      for (const [k, a] of [[3, 0.12], [2, 0.2], [1, 0.3]]) {
        faded(a, () => { ctx.fillStyle = '#ffd04a'; ctx.fillRect(bx - k * bd, by - k * bd, w + 2 * k * bd, h + 2 * k * bd); });
      }
      ctx.fillStyle = '#ffd04a';
      ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = '#07040a';
      ctx.fillRect(bx + bd, by + bd, w - 2 * bd, h - 2 * bd);
      const fs = z(d.fs);
      text(str, cx, by + h / 2, { size: fs, color: '#efe6d2', align: 'center', weight: 400, stroke: '#07040a', family: PIXEL, line: Math.max(2, Math.round(fs / 8)) });
    });
  }

  /**
   * The demo's aura behind a powered-up soldier (its art `box`): pixel flame columns POWER.aura × its width and height
   * wide and tall, rising from its feet and waving with `ms`, light at the bottom, then its colour, dark at the tips
   * (`colors`: dark, mid, light), with a few seeded sparkles over it.
   */
  function aura(box, colors, ms, seed) {
    const s = L.s;
    const n = Math.max(6, Math.round((box.w * POWER.aura.w) / s));
    const H = box.h * POWER.aura.h;
    const x0 = Math.round(mid(box) - (n * s) / 2);
    const frame = ms / 16.7; // the demo's frames
    ctx.save();
    for (let i = 0; i < n; i++) {
      const u = (i * 70) / n; // the demo's 70 columns
      const d = Math.abs(i + 0.5 - n / 2) / (n / 2);
      if (d > 0.95) continue;
      const rows = Math.round(((H * (46 + Math.sin(u * 0.5 + frame * 0.3) * 12 + Math.sin(u * 0.17 - frame * 0.2) * 9)) / 70) * (1 - d * d) / s);
      for (const [a, z, color, alpha] of [[0, 0.3, colors[2], 0.79], [0.3, 0.7, colors[1], 0.64], [0.7, 1, colors[0], 0.49]]) {
        const y0 = Math.round(rows * a), y1 = Math.round(rows * z);
        if (y1 <= y0) continue;
        ctx.globalAlpha = alpha;
        ctx.fillStyle = color;
        ctx.fillRect(x0 + i * s, box.feet - y1 * s, s, (y1 - y0) * s);
      }
    }
    ctx.globalAlpha = 0.85;
    ctx.fillStyle = colors[2];
    const step = Math.floor(frame);
    for (let j = 0; j < 6; j++) {
      ctx.fillRect(x0 + Math.floor(rand(seed + step, 2 * j) * n) * s, Math.round(box.feet - H + rand(seed + step, 2 * j + 1) * H * 0.7), s, s);
    }
    ctx.restore();
  }

  /**
   * A token's 40 sparks (the demo's) from (x, y) `age` ms after it arrived: squares in its `color` with #07040a rims,
   * thrown out 60–260 demo px (a 1920 px stage, as the window's width), shrinking to 0.3× and fading over
   * POWER.sparkMs, eased out.
   */
  function powerSparks(seed, x, y, age, color) {
    if (!(age >= 0 && age < POWER.sparkMs)) return;
    const e = easeOut(age / POWER.sparkMs);
    const unit = (L.laneW / 1920) * 1.3;
    ctx.save();
    ctx.globalAlpha = 1 - e;
    for (let i = 0; i < POWER.sparks; i++) {
      const a = rand(seed, 2 * i) * Math.PI * 2;
      const r = (60 + rand(seed, 2 * i + 1) * 200) * unit * e;
      const size = Math.max(L.s, Math.round(14 * unit * (1 - 0.7 * e)));
      const rim = Math.max(1, Math.round(size * 0.2));
      const px = Math.round(x + Math.cos(a) * r - size / 2), py = Math.round(y + Math.sin(a) * r - size / 2);
      ctx.fillStyle = '#07040a';
      ctx.fillRect(px - rim, py - rim, size + 2 * rim, size + 2 * rim);
      ctx.fillStyle = color;
      ctx.fillRect(px, py, size, size);
    }
    ctx.restore();
  }

  /**
   * A summon in a V7.2 Feature Spin. An opening soldier rises from hellfire on its platform with its type line only and
   * walks back to the queue, the first one (`waits`) to its head, until the whole legion stands (the `empower` beat).
   * (One not annotated walks into the fight: `walking`, walkOf's, with the entry reveal.) A
   * Reinforcement walks in from the left to the back of the queue. Boosts stay hidden in the queue.
   */
  function legionSummon(st, b, t, ms, walking) {
    const sol = st.soldier;
    const color = pick(GLOW, b.soldier.type) ?? GLOW[0];
    const slot = st.queue.length + (st.waiting ? 1 : 0);
    const queueTo = queueAt(b.waits ? 0 : Math.min(slot, QUEUE_SHOWN));
    const queueAlpha = b.waits ? 1 : slot < QUEUE_SHOWN ? 0.7 : 0; // past the shown slots it joins the "+n" count
    if (sol) drawSoldier(sol, st.waiting ? queueAt(0) : meetAt('soldier', sol), st.waiting ? { labels: 0 } : {});
    if (st.coffins > 0) {
      const k = clamp(num(st.legion.count) - st.coffins, 0, 4);
      const at = standAt(k);
      const up = walking ? clamp01(ms / walking.from) : t; // it rises before it walks
      hellfire(at, up); // every one of them (the owner, 2026-12-19)
      glow(at, color, Math.sin(Math.PI * span(up, 0.1, 0.95)) * 0.9, up);
      const rise = easeOut(span(up, 0.15, 0.5));
      if (!b.queued && !b.waits) {
        // Into the fight, in the middle: the entry reveal.
        const to = meetAt('soldier', b.soldier);
        const w = walkIn(walking, ms, at.x - to.x, num(b.soldier.id));
        drawSoldier(b.soldier, to, { rise, walk: w.dx, dy: w.dy, labels: span(up, 0.45, 0.55), typeOnly: up < 0.55 });
        entryReveal(b.soldier, st, up, 0.55);
      } else {
        const m = easeInOut(span(t, 0.55, 0.95));
        const x = snap(lerp(at.x, queueTo.x, m));
        drawSoldier(b.soldier, at, { rise, dx: x - at.x, dy: -walkBob(t, m > 0 && m < 1), alpha: lerp(1, queueAlpha, m),
          labels: (1 - span(t, 0.5, 0.6)) * span(t, 0.35, 0.45), typeOnly: true });
        if (m >= 1 && queueAlpha > 0 && !b.waits && !sameBoost(st.boost, b.soldier)) hiddenMark(b.soldier, queueTo);
      }
      return;
    }
    // A Reinforcement (a purple chest in Conquest, or the War Horn's): it walks in to the back of the queue.
    const m = easeOut(span(t, 0.05, 0.85));
    const from = Math.max(L.laneX, queueAt(QUEUE_SHOWN + 1).x);
    const x = snap(lerp(from, queueTo.x, m));
    drawSoldier(b.soldier, queueTo, { dx: x - queueTo.x, dy: -walkBob(t, m < 1), alpha: span(t, 0, 0.2) * (m < 1 ? 0.8 : Math.max(queueAlpha, 1 - span(t, 0.85, 1))), labels: 0 });
    if (queueAlpha > 0 && !sameBoost(st.boost, b.soldier)) hiddenMark(b.soldier, queueTo, span(t, 0.7, 0.85));
  }

  /**
   * A Feature Spin soldier's multipliers ("HP ×4", "ATK ×2"), when it has any, popping up from part `from` of the
   * beat (its summon, or in V7.2 its entry into the fight); `extra` lines (Legion Strength) follow them.
   */
  function multPopups(sol, x, y, t, color, align = 'center', from = 0.5, extra = []) {
    const parts = [];
    // A boost of ×10 or more is purple-gold and 1.3× larger.
    const add = (str, m) => parts.push({ str, big: m >= BIG_BOOST });
    if (num(sol.hpMult, 100) > 100) add(S.hpMult(num(sol.hpMult) / 100), num(sol.hpMult));
    if (num(sol.atkMult, 100) > 100) add(S.atkMult(num(sol.atkMult) / 100), num(sol.atkMult));
    for (const str of extra) parts.push({ str, big: false });
    if (!parts.length || t < from) return;
    const size = Math.round(L.font * 1.05);
    const sizeOf = p => (p.big ? Math.round(size * 1.3) : size);
    const w = Math.max(...parts.map(p => textWidth(p.str, sizeOf(p), 900)));
    // Kept inside the window.
    const lo = L.laneX + L.pad;
    const hi = L.laneX + L.laneW - L.pad;
    const cx = align === 'center' ? clamp(x, lo + w / 2, Math.max(lo + w / 2, hi - w / 2)) : Math.min(x, hi - w);
    const line = Math.round(size * (parts.some(p => p.big) ? 1.6 : 1.25));
    // Centred lines grow upwards from y; left ones downwards, past the second line upwards too (kept off the platforms).
    const y0 = align === 'center' ? y - (parts.length - 1) * line : y - Math.max(0, parts.length - 2) * line;
    faded(span(t, from, from + 0.1), () => {
      parts.forEach((p, k) => text(p.str, cx, y0 + k * line,
        p.big ? { size: sizeOf(p), color: '#ffd04a', stroke: '#7a2cd0', align, weight: 900 } : { size, color, align, weight: 900 }));
    });
  }

  /** A burst of hellfire at a soldier's spot while it rises: a few flame columns that climb, flare and die down. */
  function hellfire(at, t) {
    const k = Math.sin(Math.PI * span(t, 0, 0.9));
    if (k <= 0) return;
    const s = L.s;
    const feet = at.y + FIGHTER * s;
    const cx = at.x + (FIGHTER * s) / 2;
    const reach = (14 + 20 * easeOut(span(t, 0, 0.6))) * s;
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const w = (3 + Math.floor(hash(i * 7 + 3) * 3)) * s;
      const h = Math.round(reach * (0.45 + 0.55 * hash(i * 7 + 4 + Math.floor(t * 8)))); // the tongues flicker
      ctx.globalAlpha = 0.85 * k;
      ctx.fillStyle = i % 3 === 0 ? '#ffc040' : i % 3 === 1 ? '#ff7a1a' : '#e0301a';
      ctx.fillRect(Math.round(cx + (i - 4) * 4 * s - w / 2), feet - h, w, h);
    }
    ctx.globalAlpha = 0.6 * k;
    ctx.fillStyle = '#ff5a1a';
    ctx.fillRect(Math.round(cx - 18 * s), feet - 2 * s, 36 * s, 3 * s);
    ctx.restore();
  }

  /** The end banner's celebration, only for a round that won back its cost: gold glints rising from the banner. */
  function celebrate(k) {
    const { cy } = bannerBand(L, 1.8);
    ctx.save();
    ctx.fillStyle = '#ffe7a0';
    for (let i = 0; i < 14; i++) {
      const x = Math.round(L.laneX + hash(i * 3 + 31) * L.laneW);
      const rise = ((hash(i * 3 + 32) * 0.5 + k * 0.9) % 1) * L.font * 3;
      ctx.globalAlpha = 0.9 * (1 - rise / (L.font * 3));
      ctx.fillRect(x, Math.round(cy - L.font * 0.5 - rise), L.s, L.s * 2);
    }
    ctx.restore();
  }

  /**
   * The stats bar: the kill streak in its own plaque at the window's top left, always there with the rate it pays
   * ("STREAK 6 ×2": grey at ×1, gold, red from 6; `lit`, 1 → 0, as a kill counts up), then the stage and tier, kept
   * clear of the upper-right total at its peak scale. `bump` (a reward landing): the total's `scale` about its right edge, and `flash` (1 → 0). `hidden`: the total's plaque is
   * left out, the rest where it was.
   */
  function drawHud(st, total, bump = null, hidden = false, lit = 0) {
    const cy = L.laneTop + Math.round(L.hudH / 2) + 1;
    const left = L.laneX + Math.round(L.font * 0.5);
    const edge = L.laneX + L.laneW - Math.round(L.font * 0.5);
    const items = [{ str: S.stage(st.stage), color: '#efe6d2' }];
    const feature = st.world === 'feature';
    if (feature) items.push({ str: S.feature, color: '#f0c0ff', pips: true });
    const shown = mult(total);
    let size = L.font;
    let csz = 0;
    let gap;
    let pip;
    const labelSize = big => Math.max(1, Math.round(big * 0.48));
    const inset = big => Math.round(big * 0.38);
    const totalW = big => textWidth(S.total, labelSize(big), 400, PIXEL)
      + textWidth(shown, big, 400, PIXEL) + 3 * inset(big);
    const chipStr = S.streakChip(st.streak, st.streakMult / 100);
    const streakW = sz => textWidth(chipStr, sz, 400, PIXEL) + 2 * Math.round(sz * 0.4);
    const widthAt = (sz, tsz) => {
      gap = Math.round(sz * 0.75);
      pip = Math.max(3, Math.round(sz * 0.42));
      return streakW(Math.max(sz, csz)) + gap + items.reduce((w, it) => w + textWidth(it.str, sz) + (it.pips ? Math.round(sz * 0.4) + 3 * (pip + 2) : 0), 0)
        + gap * items.length + totalW(Math.ceil(tsz * HUD_TOTAL.bump));
    };
    const least = Math.round(9 * L.dpr);
    let tsz = Math.max(1, Math.round(Math.min(L.laneW * 0.06, L.hudH * 0.82)));
    csz = Math.round(tsz * 0.85); // the streak's plaque: near TOTAL's size where there is room, the stage's at least
    while (csz > size && widthAt(size, tsz) > edge - left) csz--;
    while (size > least && widthAt(size, tsz) > edge - left) size--;
    const full = tsz;
    const shrink = () => { for (tsz = full; tsz > 1 && widthAt(size, tsz) > edge - left;) tsz--; };
    shrink();
    // A total that would end up smaller than 11 CSS px: the tier's pips alone say Feature Spin (the world shows it).
    if (feature && tsz < 11 * L.dpr) {
      items[items.length - 1].str = '';
      shrink();
    }
    widthAt(size, tsz);
    csz = Math.max(size, Math.min(csz, Math.round(L.hudH / 1.3)));
    let x = left;
    {
      const w = streakW(csz);
      const h = Math.min(L.hudH, Math.round(csz * 1.35));
      const line = Math.max(1, Math.round(csz * 0.07));
      const { fill } = streakLook(st.streak, st.streakMult);
      const y = Math.round(cy - h / 2);
      const bright = reduced() ? 0 : lit;
      ctx.fillStyle = '#07040a';
      ctx.fillRect(x, y, w, h);
      ctx.fillStyle = bright > 0 ? HUD_TOTAL.flash : fill;
      ctx.fillRect(x + line, y + line, w - 2 * line, h - 2 * line);
      ctx.fillStyle = '#1a0e27';
      ctx.fillRect(x + 2 * line, y + 2 * line, w - 4 * line, h - 4 * line);
      const color = bright > 0 ? HUD_TOTAL.flash : st.streakMult > 100 ? (st.streak >= 6 ? '#ff6a4a' : '#ffd04a') : '#efe6d2';
      text(chipStr, x + w / 2, cy, { size: csz, color, align: 'center', weight: 400, stroke: '#07040a', family: PIXEL });
      const rateW = textWidth(S.rate(st.streakMult / 100), csz, 400, PIXEL);
      hudStreakAt = { x: x + w - Math.round(csz * 0.4) - rateW / 2, y: cy, size: csz };
      x += w + gap;
    }
    items.forEach((it, k) => {
      if (k > 0) {
        // a bone dot between two items
        ctx.fillStyle = '#6a5e7a';
        ctx.fillRect(Math.round(x - gap / 2 - L.s / 2), cy - L.s, L.s, L.s);
      }
      if (it.str) text(it.str, x, cy, { size, color: it.color });
      x += textWidth(it.str, size);
      if (it.pips) {
        x += Math.round(size * 0.4);
        for (let p = 0; p < 3; p++) {
          ctx.fillStyle = p < st.featureTier ? '#e070ff' : '#3a2448';
          ctx.fillRect(x + p * (pip + 2), Math.round(cy - pip / 2), pip, pip);
        }
        x += 3 * (pip + 2);
      }
      x += gap;
    });
    hudTotalAt = { x: edge - inset(tsz) - textWidth(shown, tsz, 400, PIXEL) / 2, y: cy };
    if (hidden) return;
    // Scale the entire plaque inward from its right edge at impact.
    const big = Math.round(tsz * (bump?.scale ?? 1));
    const right = edge - inset(big);
    const labelRight = right - textWidth(shown, big, 400, PIXEL) - inset(big);
    const flash = bump && !reduced() ? bump.flash : 0;
    const w = totalW(big), h = Math.round(big * 1.25);
    const border = Math.max(1, Math.round(big * 0.055));
    const plate = (pad, color) => {
      if (w <= 2 * pad || h <= 2 * pad) return;
      ctx.fillStyle = color;
      ctx.fillRect(edge - w + pad, Math.round(cy - h / 2) + pad, w - 2 * pad, h - 2 * pad);
    };
    plate(0, '#07040a');
    plate(border, flash > 0 ? HUD_TOTAL.flash : '#efbd46');
    plate(2 * border, '#1a0e27');
    if (flash > 0) faded(0.3 * flash, () => plate(2 * border, HUD_TOTAL.flash));
    const pixel = { align: 'right', weight: 400, stroke: '#07040a', family: PIXEL };
    text(S.total, labelRight, cy, { ...pixel, size: labelSize(big), color: HUD_TOTAL.label });
    text(shown, right, cy, { ...pixel, size: big, color: flash > 0 ? HUD_TOTAL.flash : HUD_TOTAL.number });
  }

  function bannerFit(str, scale, padEm = 0) {
    const full = Math.round(L.font * scale);
    const { cy, h } = bannerBand(L, scale);
    const available = L.laneW - (cy - h / 2 < L.speedBottom ? L.speedWidth : 0);
    const size = Math.min(full, Math.floor((full * (available - 2 * L.pad)) / Math.max(1, textWidth(str, full, 900) + 2 * padEm * full)));
    return { cy, h, available, size };
  }

  const GOLD_PAD = 0.5; // a gold banner's padding each side, ems
  /** A gold banner's box (demo reels(): gold, a dark edge, dark letters), fit to its text: { x, y, w, h, line, cx, cy, size }. */
  function goldBox(str, scale) {
    const { cy, available, size } = bannerFit(str, scale, GOLD_PAD);
    const w = textWidth(str, size, 900) + 2 * Math.round(size * GOLD_PAD);
    const h = Math.round(size * 1.45);
    const cx = L.laneX + available / 2;
    return { x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w, h, line: Math.max(2, L.s), cx, cy, size };
  }
  function drawGoldBanner(str, scale = 1.6) {
    const g = goldBox(str, scale);
    ctx.fillStyle = SUMMON_GOLD.edge;
    ctx.fillRect(g.x - g.line, g.y - g.line, g.w + 2 * g.line, g.h + 2 * g.line);
    ctx.fillStyle = SUMMON_GOLD.fill;
    ctx.fillRect(g.x, g.y, g.w, g.h);
    text(str, g.cx, g.cy + 1, { size: g.size, align: 'center', weight: 900, color: SUMMON_GOLD.text, stroke: SUMMON_GOLD.fill });
  }

  /**
   * R6's banners, `ms` real ms into an opening summon (summonTimes `T`): S.summoned (gold) pops as the last cell is
   * framed and goes at the merge; at level 3, S.levelThreeBanner pops at the landing for the rest of the beat (1100 ms).
   */
  function summonBanners(b, T, ms) {
    const type = b.soldier?.type;
    if (!pick(S.soldiers, type)) return;
    const framed = (b.from.length - 1) * TL.summon.frame;
    if (ms < T.merge) faded(1 - span(ms, T.merge - FADE_MS, T.merge), () => popBanner(ms - framed, S.summoned(type, T.level), { gold: true }));
    if (T.level === 3 && ms >= T.land) faded(1 - span(ms, T.end - FADE_MS, T.end), () => popBanner(ms - T.land, S.levelThreeBanner(type), { gold: true }));
  }

  /** A band across the lane with `str` in it, its letters made smaller if it would not fit. Returns { cy, h }. */
  function drawBanner(str, { color = '#ffe7a0', edge = 'rgba(255, 208, 74, .5)', scale = 1.6 } = {}) {
    const { cy, h, available, size } = bannerFit(str, scale);
    const line = Math.max(1, Math.round(L.dpr));
    ctx.fillStyle = 'rgba(6, 4, 10, .78)';
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, h);
    ctx.fillStyle = edge;
    ctx.fillRect(L.laneX, cy - h / 2, L.laneW, line);
    ctx.fillRect(L.laneX, cy + h / 2 - line, L.laneW, line);
    text(str, L.laneX + available / 2, cy + 1, { size, align: 'center', weight: 900, color });
    return { cy, h };
  }

  /** The forest burning into hell from the bottom up: hell below the fire line, flames along it (inside the window). */
  function drawBurn(t, steady) {
    const s = L.s;
    const inside = insideOf(L);
    const bottom = inside.y + inside.h;
    const flame = 12 * s;
    const k = span(t, BURN[0], BURN[1]);
    const line = inside.y + Math.round(lerp(inside.h + flame, -flame, k) / s) * s;
    ctx.drawImage(backdrop('normal'), inside.x, inside.y);
    if (line < bottom) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(inside.x, line, inside.w, bottom - line);
      ctx.clip();
      ctx.drawImage(backdrop('feature'), inside.x, inside.y);
      ctx.restore();
    }
    if (k > 0 && k < 1) {
      // Tongues of fire, re-drawn a few times a beat (held still under reduced motion), and a glow above them.
      const seed = steady ? 0 : Math.floor(t * 30);
      ctx.fillStyle = 'rgba(255, 110, 30, .18)';
      ctx.fillRect(inside.x, line - 3 * flame, inside.w, 3 * flame);
      for (let x = inside.x; x < inside.x + inside.w; x += 2 * s) {
        const h = Math.round((3 + hash((x - inside.x) / s + seed * 977) * 9) * s);
        ctx.fillStyle = '#d8401a';
        ctx.fillRect(x, line - h, 2 * s, h + s);
        ctx.fillStyle = '#ff9a2a';
        ctx.fillRect(x, line - Math.round(h * 0.6), 2 * s, Math.round(h * 0.6) + s);
        ctx.fillStyle = '#ffe070';
        ctx.fillRect(x, line - Math.round(h * 0.25), s, Math.round(h * 0.25) + s);
      }
    }
  }

  /** Embers rising over hell, inside the window, on the ambient clock. */
  function drawEmbers() {
    const s = L.s;
    const inside = insideOf(L);
    const n = Math.floor((inside.w * inside.h) / (s * s * 260));
    const ground = Math.max(1, (L.groundY - inside.y) / s);
    const clock = now() / 1000;
    for (let i = 0; i < n; i++) {
      const x = Math.floor(hash(i * 5 + 11) * inside.w / s);
      const rate = 3 + hash(i * 5 + 15) * 6; // art px a second, rising
      const y = Math.floor((((hash(i * 5 + 12) * ground - clock * rate) % ground) + ground) % ground);
      ctx.fillStyle = hash(i * 5 + 13) > 0.6 ? '#ffc040' : '#ff5a1a';
      ctx.globalAlpha = 0.35 + 0.65 * hash(i * 5 + 14);
      ctx.fillRect(inside.x + x * s, inside.y + y * s, s, s);
    }
    ctx.globalAlpha = 1;
  }

  /**
   * Draws `state` with `beat` (a RoundEvent) animated at progress `t` (0..1) at `speed` (1, 2 or 4: the beat's clock). `state` is the state before the beat's
   * event is applied; the beat draws the change it makes. With no beat the state is drawn still. Never throws on a
   * state or beat that is missing fields or holds an index out of range: what cannot be drawn is left out.
   */
  function render(state, beat = null, t = 0, speed = 1) {
    if (!L) resize();
    spd = SPEEDS.includes(speed) ? speed : 1;
    reward = null;
    const st = normalize(state);
    const b = isObj(beat) && typeof beat.e === 'string' ? beat : null;
    const raw = Number.isFinite(t) ? clamp01(t) : 0;
    const e = b ? b.e : null;
    const k = raw;
    const fx = beatFx(b, raw, reduced(), spd);
    const sfx = spinFx(b, raw, reduced(), spd); // the cabinet's: a reels beat's
    const r6 = summonTimes(b); // the normal world's opening summon (R6), or null
    const r6ms = r6 ? beatClock(b, raw, reduced(), spd).ms : 0;
    const back = e === 'exitFeature' && st.paused.length > 0; // returning to the paused forest

    // The world the reels and the cabinet's glow are in (it changes halfway through the way in or out of Feature Spin).
    const hell = e === 'enterFeature' ? k >= 0.45 : back ? k < 0.4 : st.world === 'feature';
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(chrome(hell ? 'feature' : 'normal'), 0, 0);

    // The battle window: everything in it is kept inside it, and only it shakes.
    const inside = insideOf(L);
    ctx.save();
    ctx.beginPath();
    ctx.rect(inside.x, inside.y, inside.w, inside.h);
    ctx.clip();
    ctx.save();
    if (fx.shake > 0 || fx.rot !== 0) {
      // Spec px to whole device px (× 0.4 · s), a new offset every 16 animation ms, turned about the window's centre;
      // the backdrop is overdrawn so no edge shows.
      const step = Math.floor(beatClock(b, raw, reduced(), spd).anim / 16);
      const amp = fx.shake * 0.4 * L.s;
      const cx = inside.x + inside.w / 2;
      const cy = inside.y + inside.h / 2;
      ctx.fillStyle = '#000';
      ctx.fillRect(inside.x, inside.y, inside.w, inside.h);
      ctx.translate(cx, cy);
      ctx.rotate(((rand(step, 2) * 2 - 1) * fx.rot * Math.PI) / 180);
      ctx.translate(-cx + Math.round((rand(step, 1) * 2 - 1) * amp), -cy + Math.round((rand(step, 3) * 2 - 1) * amp));
    }
    if (e === 'enterFeature') {
      drawBurn(k, reduced());
      if (k >= BURN[1]) drawEmbers();
    } else if (back) {
      ctx.drawImage(backdrop('feature'), inside.x, inside.y);
      faded(span(k, 0.05, 0.45), () => ctx.drawImage(backdrop('normal'), inside.x, inside.y));
    } else {
      ctx.drawImage(backdrop(st.world), inside.x, inside.y);
      if (st.world === 'feature') drawEmbers();
    }
    if (fx.dim > 0) {
      // R6 level 3: the world dimmed (the platforms, the queue and the soldier stay lit)
      ctx.fillStyle = `rgba(0, 0, 0, ${fx.dim})`;
      ctx.fillRect(inside.x, inside.y, inside.w, inside.h);
    }
    const total = drawLane(st, b, k, fx);
    // Display artwork only. These units and reel faces never enter a round or replay.
    // Nothing played yet (the welcome screen, or a first round's reels beat).
    const idle = kingdom?.naturalWidth && !st.reels && !st.monster && !st.soldier && !hell && !st.total;
    const welcome = idle && !b;
    if (welcome) {
      drawSoldier({type:0, level:2}, standAt(0), {labels:0});
      drawSoldier({type:1, level:2}, standAt(1), {labels:0});
      drawMonster({tier:2, config:1}, standAt(3), {labels:0, dx:-10*L.s});
      drawMonster({tier:3, config:0}, standAt(4), {labels:0});
    }
    if (e === 'enterFeature' && k >= 0.62) {
      const tier = pick([1, 2, 3], num(b.tier) - 1);
      faded(span(k, 0.62, 0.72), () => drawBanner(tier ? S.tierBanner(tier) : S.feature,
        { color: '#f0c8ff', edge: 'rgba(200, 110, 255, .6)' }));
    }
    // A round that won nothing shows no end banner; one with a big win, or capped (MAX WIN), shows it on the overlay
    // (src/overlay.js) instead.
    if (e === 'end' && !b.big && !b.capped && num(b.total, st.total) > 0) {
      const sum = num(b.total, st.total);
      const str = S.totalBanner(mult(sum));
      // Below its cost the round gets the total, but no celebration (and a quieter colour).
      const won = sum > 0 && sum >= num(b.spent, 0);
      faded(span(k, 0, 0.2), () => drawBanner(str, won ? { scale: 1.8 } : { scale: 1.8, color: '#b8b0a0', edge: 'rgba(160, 150, 140, .4)' }));
      if (won && !reduced()) celebrate(k);
    }
    drawV72Banners(st, b, raw);
    if (st.banner) drawBanner(st.banner);
    ctx.restore();
    desaturate(fx.gray); // the whole inside (it does not shake)
    vignette(fx.vignette); // on the window's edges, which do not shake
    if (fx.flashPower) {
      // Part 3 Task 8: a power-up token's arrival, or READY, flashes the window in its colour
      const [r, g, bl] = fx.flashPower.rgb;
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${fx.flashPower.alpha.toFixed(3)})`;
      ctx.fillRect(inside.x, inside.y, inside.w, inside.h);
    }
    if (r6) {
      // R6: the white flash, the letterbox bars over it (unshaken, inside the window), then the gold banners over them
      if (fx.flashWhite > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${fx.flashWhite})`;
        ctx.fillRect(inside.x, inside.y, inside.w, inside.h);
      }
      letterbox(fx.letterbox);
      summonBanners(b, r6, r6ms);
    }
    ctx.restore();

    // The cabinet: the reels in their windows, and the lever (pulled by a reels beat). A spin shakes the cabinet only:
    // the chrome is drawn again at the shake's offset (a new one every 16 ms) inside the cabinet's rectangle, the reels
    // and lever with it.
    // The board on screen outside a spin; a reels beat keeps it, still, until its columns start (TL.spin.spin).
    const still = welcome || (e === 'reels' && idle) ? WELCOME_REELS
      : hell && !back ? st.featureReels ?? st.reels : st.reels;
    const spin = e === 'reels' ? { ms: spinMs(b, raw, reduced(), spd), fx: sfx, world: b.world } : null;
    const turning = spin && spin.ms >= TL.spin.spin;
    ctx.save();
    if (sfx.shake > 0) {
      const r = L.rs;
      const cab = { x: L.cabX, y: L.cabTop, w: CAB_W * r, h: L.cabY + CAB_H * r - L.cabTop };
      const step = Math.floor(spin.ms / 16);
      const amp = sfx.shake * 0.4 * L.s;
      ctx.beginPath();
      ctx.rect(cab.x, cab.y, cab.w, cab.h);
      ctx.clip();
      ctx.translate(Math.round((rand(step, 1) * 2 - 1) * amp), Math.round((rand(step, 3) * 2 - 1) * amp));
      ctx.drawImage(chrome(hell ? 'feature' : 'normal'), 0, 0); // all of it, so no unshifted edge shows inside the clip
    }
    const recruiting = b?.recruit || (hell && (e === 'legion' || st.coffins > 0));
    if (recruiting) {
      const pulse = reduced() ? 0.9 : 0.75 + 0.25 * Math.sin(Math.PI * raw) ** 2;
      const fade = e === 'legion' ? span(raw, 0, 0.35)
        : b?.recruit && readBoard(b.cells).win == null ? 1 - span(raw, 0.8, 1) : 1;
      faded(pulse * fade, () => ctx.drawImage(recruitmentHalo(), 0, 0));
    }

    const order = r6 ? b.from.filter(i => Number.isInteger(i) && i >= 0 && i < 9) : [];
    const r6Reels = r6 ? { ms: r6ms, order, head: r6.head, land: r6.land } : null;
    drawReels(turning ? b.cells : still, hell, turning ? spin : null, r6Reels);
    const pull = leverFx(b, raw, reduced(), spd);
    if (recruiting) {
      ctx.shadowColor = '#d577ff';
      ctx.shadowBlur = 2 * L.rs;
    }
    drawLever(leverOn || pull.swing !== 0, pull.swing, pull.flash); // in hand while it swings
    ctx.restore();

    // A kill's pay comes in with its reward: from the kill through its chests (st.held) TOTAL shows the old total, until
    // the reward lands (rewardPlan's toTotal), then the new one with its bump and flash, on into the next beat (st.payIn).
    const beatNow = b ? beatClock(b, raw, reduced(), spd).ms : 0;
    const plan = rewardPlan(b);
    const age = plan?.toTotal ? beatNow - plan.toTotal[1] : -1; // since this beat's landing (before it, or none: below 0)
    const pay = e === 'kill' ? { from: st.total, to: num(b.total, st.total), age }
      : st.held ? { from: num(st.held.from), to: num(b?.total, st.total), age }
        : st.payIn && num(st.payIn.age) + beatNow < TL.reward.bump ? { from: num(st.payIn.from), to: st.total, age: num(st.payIn.age) + beatNow } : null;
    const shown = pay ? (pay.age >= 0 ? pay.to : pay.from) : total;
    const since = pay ? pay.age : -1;
    const bk = since >= 0 && since < TL.reward.bump ? since / TL.reward.bump : null;
    const bump = bk == null ? null : {
      scale: bk < 0.35 ? lerp(1, HUD_TOTAL.bump, easeOut(bk / 0.35)) : lerp(HUD_TOTAL.bump, 1, easeInOut((bk - 0.35) / 0.65)),
      flash: since < HUD_TOTAL.flashMs ? 1 - since / HUD_TOTAL.flashMs : 0,
    };

    // The stats bar on the window's top.
    // R7 / R9: a kill with a stage rise ahead shows the new stage from when its banner comes in, the chests after it
    // (annotate's stageAhead) keep it, and the monster beat shows its own.
    const stageUp = e === 'kill' && b.ahead?.stage != null && raw * beatMs(b, spd) >= TL.kill.stage[0] ? b.ahead.stage
      : b?.stageAhead != null ? b.stageAhead : e === 'monster' ? b.stage : null;
    const hud = back && k >= 0.4
      ? { ...st, world: 'normal', featureTier: 0, stage: num(st.paused[st.paused.length - 1].stage, 1) }
      : stageUp != null ? { ...st, stage: num(stageUp, st.stage) } : st;
    // A kill beat already counts its own kill; the soldier must still be there to carry the streak.
    const [streak, streakMult] = e === 'kill' ? [num(b.streak, st.streak), num(b.mult, 100)]
      : back && k >= 0.4 ? [num(st.paused[st.paused.length - 1].streak), num(st.paused[st.paused.length - 1].streakMult, 100)]
        : st.soldier && !(e === 'summon' && !b.queued) ? [st.streak, st.streakMult] : [0, 100];
    // No TOTAL under a full-screen count (the big win, MAX WIN, the Feature result): it can be read through their veils,
    // and would give the win away. It is back as the screen ends.
    const counting = ['bigWin', 'maxWin', 'result'].includes(overlayAt(st, b, raw, spd)?.screen);
    drawHud({ ...hud, streak, streakMult }, shown, bump, counting, e === 'kill' ? clamp01(1 - beatNow / HUD_TOTAL.flashMs) : 0);
    // The reward flying to the stats bar's total, and the streak's rate flying from the bar to the reward, over it:
    // inside the battle window, unshaken.
    if (reward) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(L.laneX, L.laneTop, L.laneW, L.laneBottom - L.laneTop);
      ctx.clip();
      if (e === 'kill') drawRate(reward, beatNow, hudStreakAt);
      if (beatNow >= plan.toTotal?.[0]) drawReward(reward, beatNow, hudTotalAt);
      ctx.restore();
    }
    // Task 6: a stage's banner (with its kill) or the boss's, over the window (the flying popup too), unshaken
    drawSweep(b, raw);
    // R6: the light from the reels to the battlefield, over everything (it crosses the window's edge and its stats bar)
    if (r6) drawOrbs(b, r6, order, r6ms, beatClock(b, raw, reduced(), spd).anim);
    darkEdges(sfx.vignette); // a near miss's, over the whole scene (the cabinet and the window), unshaken
    ctx.restore();
  }

  /** A near miss's vignette: the scene's edges darkened, up to 50 % at `k` = 1 (five nested frames). */
  function darkEdges(k) {
    if (!(k > 0)) return;
    const band = Math.max(2, Math.round(Math.min(L.W, L.H) * 0.035));
    ctx.save();
    ctx.fillStyle = '#07040a';
    ctx.globalAlpha = k * (1 - (1 - NEAR_VIGNETTE) ** (1 / 5)); // 1 − (1 − a)⁵ = 50 % where all five lie
    for (let i = 1; i <= 5; i++) {
      const d = band * i;
      ctx.fillRect(0, 0, L.W, d);
      ctx.fillRect(0, L.H - d, L.W, d);
      ctx.fillRect(0, d, d, L.H - 2 * d);
      ctx.fillRect(L.W - d, d, d, L.H - 2 * d);
    }
    ctx.restore();
  }

  /**
   * A banner popping in (demo pop: from 0.2× and clear to 1.18× at 60 % of TL.spin.bump's 350 ms, then 1×) `since` ms
   * after it came, scaled about its band's centre; its peak no larger than keeps its text inside the window.
   */
  function popBanner(since, str, style) {
    if (!(since >= 0)) return;
    const k = clamp01(since / TL.spin.bump);
    const scale = style.scale ?? 1.6;
    const { cy, available, size } = bannerFit(str, scale, style.gold ? GOLD_PAD : 0);
    const wide = style.gold ? goldBox(str, scale).w : textWidth(str, size, 900);
    const peak = clamp(available / (wide + 2 * L.pad), 1, 1.18);
    const sc = k < 0.6 ? lerp(0.2, peak, easeOut(k / 0.6)) : lerp(peak, 1, easeInOut((k - 0.6) / 0.4));
    const cx = L.laneX + available / 2; // the text's centre
    faded(k < 0.6 ? k / 0.6 : 1, () => {
      ctx.translate(cx, cy);
      ctx.scale(sc, sc);
      ctx.translate(-cx, -cy);
      if (style.gold) drawGoldBanner(str, scale); else drawBanner(str, style);
    });
  }

  /**
   * The sweeping banner a beat shows (Part 3 Task 6): { color, word, top, low, at: [a, z] beat ms }, or null. A kill
   * with a stage rise ahead says annotate's `stageInfo` (stages 2–5: the new stage and its tier, gold; from 6: the
   * multiplier, red) over TL.kill.stage; the boss beat its `banner` (the reward and the highest Treasure, purple) over
   * TL.banner.boss. An unannotated beat has none.
   */
  function sweepOf(b) {
    if (b?.e === 'kill' && isObj(b.ahead?.stageInfo)) {
      const { stage, tier, mult: m } = b.ahead.stageInfo;
      if (!Number.isInteger(stage)) return null;
      if (Number.isFinite(m)) return { color: SWEEP.red, word: S.stageWord(stage), top: S.growStronger, low: S.stageMults(m), at: TL.kill.stage };
      if (Number.isInteger(tier)) return { color: SWEEP.gold, word: S.stageWord(stage), top: S.newStage, low: S.moreTier(tier), at: TL.kill.stage };
      return null;
    }
    if (b?.e === 'boss' && Number.isFinite(b.banner?.reward) && Number.isFinite(b.banner?.treasureMax)) {
      return { color: SWEEP.purple, word: S.bossWord, top: S.giantAwakens, low: S.bossOdds(b.banner.reward, b.banner.treasureMax), at: TL.banner.boss };
    }
    return null;
  }

  /**
   * A beat's sweeping banner at progress t (the demo's `banners`): a band across the window's full width, along its
   * bottom over the ground (the owner, 2026-12-18), so it covers no fighter, name or HP. It is 200 / 1080 of the window's
   * height (more where its two small lines would be under SWEEP.least CSS px), but no taller than the ground under the
   * platforms, down to the least its two lines fit in; only where even that is taller than the ground does it reach
   * further up, over the platforms' stone, then the feet. Dark fading to clear at its sides, with borders in its
   * colour; the big word, then its two lines on the right, made smaller together if they would not fit (the lines never
   * under SWEEP.least: the word gives). It sweeps in from the left over TL.banner.sweep (ease-out), holds, and sweeps out
   * right (ease-in), in beat ms (at the beat's speed), with reduced motion too (only the boss beat's shake goes:
   * beatFx). Clipped to the window. `sweeping` says whether this frame draws one.
   */
  let sweeping = false;
  function drawSweep(b, t) {
    sweeping = false;
    const v = sweepOf(b);
    if (!v) return;
    const ms = Math.round(t * beatMs(b, spd) * 1000) / 1000; // to the µs: 600 / 1900 · 1900 is 600
    const [a, z] = v.at;
    const sweep = TL.banner.sweep;
    if (!(ms >= a && ms < z)) return;
    const inside = insideOf(L);
    const W = inside.w;
    let dx = 0;
    if (ms < a + sweep) dx = -SWEEP.over * W * (1 - easeOut((ms - a) / sweep));
    else if (ms >= z - sweep) dx = SWEEP.over * W * easeIn((ms - (z - sweep)) / sweep);
    dx = Math.round(dx);
    if (dx <= -W || dx >= W) return; // wholly outside the window
    sweeping = true;
    // the demo's unit, at least what puts the smaller line at SWEEP.least CSS px, and never a band taller than the window
    const unit = Math.max(1, Math.round(L.dpr));
    const least = Math.ceil(SWEEP.least * L.dpr);
    const u = Math.min(inside.h / SWEEP.h, Math.max(inside.h / 1080, least / SWEEP.top));
    const edge = Math.max(unit, Math.round(SWEEP.edge * u));
    const rim = 2 * (edge + unit); // its borders, and a CSS px inside each
    const bottom = inside.y + inside.h;
    const ground = bottom - (L.py + PLATFORM_H * L.s); // under the platforms' stone
    const h = Math.min(inside.h, Math.max(Math.ceil(2 * SWEEP.lh * least) + rim, Math.min(Math.round(SWEEP.h * u), ground)));
    const top = bottom - h;
    const x = inside.x + dx;
    ctx.save();
    ctx.beginPath();
    ctx.rect(inside.x, inside.y, inside.w, inside.h);
    ctx.clip();
    // the band: SWEEP.fill, in steps (pixel style) to clear over SWEEP.fade of the width at each side
    const [r, g, bl, alpha] = SWEEP.fill;
    const side = Math.round(W * SWEEP.fade);
    const step = Math.max(1, Math.ceil(side / SWEEP.steps));
    for (let i = 0; i * step < side; i++) {
      ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${(alpha * (i + 0.5)) / SWEEP.steps})`;
      const w = Math.min(step, side - i * step);
      ctx.fillRect(x + i * step, top, w, h);
      ctx.fillRect(x + W - i * step - w, top, w, h);
    }
    ctx.fillStyle = `rgba(${r}, ${g}, ${bl}, ${alpha})`;
    ctx.fillRect(x + side, top, W - 2 * side, h);
    ctx.fillStyle = v.color;
    ctx.fillRect(x, top, W, edge);
    ctx.fillRect(x, top + h - edge, W, edge);
    // the word and its two lines, made smaller together until they fit the band, and the window less its padding
    const room = W - 2 * L.pad;
    const sizes = k => ({ word: clamp(Math.floor(SWEEP.word * u * k), 1, Math.max(1, h - 2 * edge)), top: Math.max(least, Math.floor(SWEEP.top * u * k)),
      low: Math.max(least, Math.floor(SWEEP.low * u * k)), gap: Math.round(SWEEP.gap * u * k) });
    const widths = f => {
      const word = textWidth(v.word, f.word, 400, PIXEL);
      const lines = Math.max(textWidth(v.top, f.top, 400, PIXEL), textWidth(v.low, f.low, 400, PIXEL));
      return { word, all: word + f.gap + lines };
    };
    let k = Math.min(1, (h - rim) / (SWEEP.lh * (SWEEP.top + SWEEP.low) * u), room / Math.max(1, widths(sizes(1)).all));
    while (k > 0.05 && widths(sizes(k)).all > room) k *= 0.97;
    const f = sizes(k);
    const wd = widths(f);
    const left = x + Math.round((W - wd.all) / 2);
    const cy = top + h / 2;
    // the lines' boxes are SWEEP.lh of their sizes tall, stacked about the band's centre
    const topH = SWEEP.lh * f.top, lowH = SWEEP.lh * f.low;
    const y0 = cy - (topH + lowH) / 2;
    const pixel = { weight: 400, family: PIXEL, stroke: SWEEP.ink };
    ctx.save();
    ctx.shadowColor = v.color;
    ctx.shadowBlur = Math.round(SWEEP.glow * u * k);
    text(v.word, left, cy, { ...pixel, size: f.word, color: v.color, line: Math.max(2, Math.round(2 * SWEEP.outline * u * k)) });
    ctx.restore();
    const lx = left + wd.word + f.gap;
    text(v.top, lx, y0 + topH / 2, { ...pixel, size: f.top, color: SWEEP.line, line: Math.max(2, Math.round(f.top / 8)) });
    text(v.low, lx, y0 + topH + lowH / 2, { ...pixel, size: f.low, color: v.color, line: Math.max(2, Math.round(f.low / 8)) });
    ctx.restore();
  }

  /** The banners of the V7.2 beats, over the lane (each fades in and out within its beat). */
  function drawV72Banners(st, b, t) {
    const e = b ? b.e : null;
    const inOut = (a = 0, z = 1) => span(t, a, a + 0.08) * (1 - span(t, z - 0.1, z));
    const PURPLE = { color: '#f0c8ff', edge: 'rgba(200, 110, 255, .6)' };
    switch (e) {
      case 'reels': {
        // R4: a near miss's "no feature" as column 3 stops; R7: the crystals' tier as their banner comes
        const read = spinRead(b.cells, b.world);
        const ms = spinMs(b, t, reduced(), spd);
        if (read.nearMiss) popBanner(ms - TL.spin.nearMiss.stop3, S.noFeature, { color: '#efe6d2', edge: 'rgba(150, 130, 180, .5)' });
        if (read.win === 3) popBanner(ms - featureBannerMs(read), S.featureTier(read.tier), PURPLE);
        break;
      }
      case 'legion': {
        const strength = num(b.strength, 100);
        faded(span(t, 0.15, 0.25), () => drawBanner(num(b.count) === 1 ? S.loneSoldier(strength) : S.legionStrength(strength), PURPLE));
        break;
      }
      case 'summon':
        if (st.legion && st.world === 'feature' && st.coffins === 0 && b.queued) faded(inOut(), () => drawBanner(S.reinforcement, PURPLE));
        break;
      case 'horn':
        faded(inOut(), () => drawBanner(S.warHorn, { color: '#ffe0a0', edge: 'rgba(230, 170, 70, .6)' }));
        break;
      case 'revive':
        faded(inOut(), () => drawBanner(S.revival, { color: '#d8f8ff', edge: 'rgba(160, 230, 255, .5)' }));
        break;
    }
  }

  /**
   * Where things are, in CSS px, so the page can place its line and dialog and find the lever; null before
   * resize(). `reels`: the whole cabinet (crest and lever too); `art`: the cabinet's art origin and px size (art px
   * (x, y) is at art.x + x·art.r, art.y + y·art.r); `symbols`: the three column windows; `lane`: the battle window's
   * inside (`top` is the window's top, over its stats bar; `ground` the platforms' bottom, `bottom` the inside's);
   * `bar`: the stats bar; `banner`: the end banner's band; `window`: the framed window (placeLine and the browser check
   * read it); `lever`: where a tap pulls
   * the lever (at least 44×44);
   * `lord`: where the Armored Giant stands, any tier's (its art, head to feet); `speed`: the speed
   * button in the window's corner (as style.css places it), or null when it is in the top bar.
   */
  function layout() {
    if (!L) return null;
    const c = v => v / L.dpr;
    const r = L.rs;
    // The lever's knob, arm and plate, widened to the right (as far as the free room goes) to a 44 px target.
    const lx = L.cabX + LEVER_TAP_X * r;
    const right = L.cabX + CAB_W * r;
    const free = L.landscape ? L.win.x - right : L.W - right;
    const tap = Math.round(LEVER_TAP * L.dpr);
    const lw = right - lx + clamp(tap - (right - lx), 0, Math.max(0, free - Math.round(2 * L.dpr)));
    const ly = L.cabY + (PIVOT_Y - ARM - 5) * r;
    const bottom = L.cabY + CAB_H * r;
    // Every tier's giant at its largest, whatever the tier.
    const giants = [1, 2, 3].map(t => giantBoxOf(L, t));
    const lord = { left: Math.min(...giants.map(g => g.left)), right: Math.max(...giants.map(g => g.right)),
      top: Math.min(...giants.map(g => g.top)), feet: Math.max(...giants.map(g => g.feet)) };
    const band = bannerBand(L, 1.8); // the end banner's
    const meter = giantMeter(L); // the Armored Giant's bar, glow included, with the gap under it
    return {
      landscape: L.landscape, width: c(L.W), height: c(L.H),
      reels: { x: c(L.cabX), y: c(L.cabTop), w: c(CAB_W * r), h: c(bottom - L.cabTop) },
      art: { x: c(L.cabX), y: c(L.cabY), r: c(r) },
      symbols: { x: c(L.cabX + (COL_X[0] - 1) * r), y: c(L.cabY + (COL_Y - 1) * r), w: c((COL_X[2] - COL_X[0] + COL_W + 2) * r), h: c((COL_H + 2) * r) },
      lane: { x: c(L.laneX), w: c(L.laneW), top: c(L.laneTop), ground: c(L.py + (PLATFORM_H + 2) * L.s), bottom: c(L.laneBottom) },
      bar: { x: c(L.laneX), y: c(L.laneTop), w: c(L.laneW), h: c(L.hudH) },
      window: { x: c(L.win.x), y: c(L.win.y), w: c(L.win.w), h: c(L.win.h) },
      lever: { x: c(lx), y: c(ly), w: c(lw), h: c(L.cabY + (PIVOT_Y + 8) * r - ly) },
      lord: { x: c(lord.left), y: c(lord.top), w: c(lord.right - lord.left), h: c(lord.feet - lord.top) },
      meter: { x: c(meter.x - meter.pad), y: c(meter.top), w: c(meter.w + 2 * meter.pad), h: c(meter.bottom - meter.top) },
      banner: { x: c(L.laneX), y: c(band.cy - band.h / 2), w: c(L.laneW), h: c(band.h) },
      speed: L.speedWidth && speedInWindow ? { x: c(L.laneX + L.laneW) - 4 - speedInWindow[0], y: c(L.laneTop + L.hudH) + 3, w: speedInWindow[0], h: speedInWindow[1] } : null,
    };
  }

  /** Whether the lever looks ready to pull (a spin could start now). Returns true when that changed: draw again then. */
  function setLever(on) {
    if (leverOn === !!on) return false;
    leverOn = !!on;
    return true;
  }

  return { render, resize, layout, setLever,
    /** Whether the last frame drew a sweeping banner along the window's bottom (drawSweep). */
    get sweeping() { return sweeping; } };
}
