# Undead Legion: hit feel, health bars, sprites and the V7.2 effects spec

Date: 2026-12-14. Status: design, awaiting approval.

## Intent

The game plays correctly but feels light: a hit is a small flash and a number, chests pop up, and most moments have
no sound of their own. The owner wants it to feel like a finished slot-battler: hits that land hard, health you can
read at a glance, monsters that look like what they are, and every moment of a round (spin, summon, fight, chest,
Feature Spin, Boss, big win) staged with its own effect and sound.

Three sources set what "finished" means:

- **The effects spec**: `.orca/drops/UndeadLegion_特效音效动画_完整规格_V7.2.docx`. Its extracted text is
  `.orca/drops/UndeadLegion_FX_spec_V7.2.txt`; sections and IDs below (R1, B2, C1, FX-06, L-20, S1 …) are that
  document's. It is the authority for timings, colours, sizes, effects and sounds, except where this design overrides
  it.
- **Video 1, hit feel**: `.orca/drops/WhatsApp Video 2026-12-14 at 5.48.46 PM.mp4` (frames:
  `.orca/drops/video-hitfeel-frames.png`). It stacks six layers on one sword hit: (1) hit-stop, a ~0.1 s freeze on
  contact; (2) screen shake that decays; (3) the struck body flashes pure white for a frame or two; (4) knockback with
  an elastic squash-and-stretch; (5) a particle burst and a damage number that pops (crits bigger, with a ring); (6)
  layered hit sound (thump + crack + swish) with the pitch varied ±10 % each time.
- **Video 2, health bars**: `.orca/drops/WhatsApp Video 2026-12-14 at 5.48.49 PM.mp4` (frames:
  `.orca/drops/video-hpbar-frames.png`). Damage takes the bar down at once and leaves a white "just lost" segment that
  drains away half a beat later; a heal shows the gained part in green first, then the bar fills up to it. (Its third
  idea, shields, has nothing in this game to attach to and is out.)

## Decisions (made with the owner on 2026-12-14)

1. **Four parts, built in this order**, each with its own plan and build: Part 1 hit feel, health bars and the
   chest drop; Part 2 spin and summon (the line rule, the nudge, the spec's R1–R7); Part 3 sprites and reel symbols;
   Part 4 the rest of the spec's effects and sound. (Revised 2026-12-14: spin and summon moved ahead of the sprites.)
2. **Every effect, at a brisker pace** (revised 2026-12-14; the owner chose this over the spec's timings once the
   real cost was measured: the spec's timelines make rounds about 1.8× longer, a kill with the next monster's rise
   ~1.4 s → ~2.8 s and a kill with a chest ~2 s → ~5 s). Keep every layer and effect the spec names, in its order and
   colours, but shorten the waits between them and overlap where they don't compete (e.g. the coins fly to the win
   counter while the next monster rises), so a round at 1× takes about **1.2× today's length** (the 90th percentile
   of seeds 1–2000 is 12.1 s today; aim for ≈ 14.5 s, no more than 15.5 s). The spec's timings are the shape, not the
   clock. The 2× and 4× speeds stay. Chests get the spec's speed modes: 1× = normal, 2× = fast (×0.5), 4× = skip (no
   reveal; a small icon and the result over the battle for 0.9 s).
3. **Keep English and our layouts.** All text stays English (new strings in `S`), and the portrait/landscape layouts
   of the cabinet + battle window stay. From the spec take colours, sizes, timings, effects and sounds, not its
   1280×720 landscape-only screen or its Chinese copy. Its banner texts are translated (e.g. 暴击 秒杀! → "Critical!
   One hit!").
4. **Both blank reel symbols stay** (the odds use Skull and Tombstone); both are redrawn in the spec's grey "blank"
   style, so they read as blanks but stay distinct.
5. **Every health bar** (soldier, monster, Undead Lord) gets the white "just lost" trail, and a chest heal gets the
   green preview before the bar fills. No shields.
6. **Video 1's extras go in** although the spec does not list them: squash-and-stretch on the struck body, and a
   ±10 % pitch variation on hit sounds.
7. **Fighter sizes follow the spec**: monsters ×1.00 / 1.08 / 1.16 / 1.24 / 1.32 by tier, the Undead Lord ×2.6 (of a
   tier-1 monster), each capped so it still fits the battle window at 320×568.
8. **Soldiers get a health bar** (the spec's 1 "血条": soldier green #4CFF7A, monster purple #C07BFF, the number
   under it, then "type level · ATK n" / "name-n · pay").
9. **The chest comes out of the monster** (overrides C1's "falls from 160 px above"). As the monster breaks apart the
   chest bursts out of its body with a flash of the chest's colour, arcs up and over (about one monster-height high)
   to the middle of the lane with a glowing trail (a soft streak plus sparks that shrink and fade in ~0.3 s), lands
   with a squash and a ring of its colour, and settles. Colours: **yellow for gold, green for heal, purple for
   Feature**. Several chests from one kill come out one after another, never together.
   The round's whole event script is known when it starts, so the kill beat looks ahead: it knows which chests
   follow it (and whether the next monster starts a new stage, for B8's banner) and starts the first chest's burst
   while the monster is still breaking apart.
10. **The landed chest grows into the centred reveal, "but not too big"**: it scales up from where it landed to the
    middle of the battle window (not the whole screen), and the spec's shake / open / reel / result (C1, 4.3, C2)
    play there. The reveal panel is at most 300 CSS px wide and 85 % of the battle window's width, whichever is
    smaller, and the chest in it at most twice its lane size. (These limits are the builder's starting point; the
    owner may tune them.)
11. **Summons need 3 in a line** (added 2026-12-14). A soldier result is shown with at least three of its symbol in a
    line (a row, a column or a diagonal); with a line in place, every other copy of that symbol on the board counts
    toward the level as today (3–5 level 1, 6–8 level 2, 9 level 3). *(Since 2026-12-19 a Feature Spin's crystals make a line too, by the layout alone: the odds are the same.)* Crystals still count anywhere (Feature Spin is not
    a summon). The result is drawn first and the board laid out after it, as now, so the odds and the RTP do not
    change; the server's board layout and the board check change, and a board showing 3+ of a soldier symbol with no
    line is not a valid board.
12. **The nudge** (added 2026-12-14). On a soldier win where reels 1 and 2 have put two of the symbol in a row and
    reel 3 completes that line, reel 3 stops one cell off and then slides into place. It plays only when the round
    really is that win, never on a blank.
13. **The summon is a band of light from the reels** (added 2026-12-14; the spec's R6): the winning cells turn into
    light that flies to the battlefield and becomes the soldier. Part 2.

### Added 2026-12-16: the owner's UI animation demo

The owner's demo "Undead Legion UI 动画示范" is copied to `docs/superpowers/specs/2026-12-16-ui-demo/`
(`index.html`, `wheel.html`, `soldier.html`; the art and the font they load are already in `src/art/` and `src/fonts/`).
Every screen in it is taken **except "Feature 入场"** (the Feature Spin intro).

14. **The demo is final.** Where its timings, colours, sizes or texts differ from the V7.2 spec or an earlier decision,
    the demo wins. The game stays English and keeps both layouts (decision 3). Levels and tiers stay "Lv1" and
    "Tier 3" (not the demo's "I / III"); the new screens' titles and banners are in capitals, as in the demo.
15. **Where the screens go.**
    - Full-screen overlays (a dark veil over the whole game, not the demo's hellfire picture): the big win, MAX WIN, the
      Feature result, Buy Feature and the enhancement wheel.
    - Inside the battle window: the kill popups, the boss bar and crits, the stage banners and the soldier power-up.
    - In place: the reels and the SPIN button.
16. **Round length is 20 s (replaces decision 2's 15.5 s).** The owner chose clarity: "longer time allows players to see
    clearer what they are getting". Effects hold the round instead of overlapping the next beat, so the kill popup and
    the stage banner lengthen their beats. Part 2's spin and summon use the spec's full timings. The 90th percentile of
    seeds 1–2000 at 1× must be at most 20 s. The 2× and 4× speeds stay for players who want it faster.
    - 2026-12-17: the owner found it too fast ("slow the game process down", "everything") and chose 50 % slower:
      every beat of a round plays `PACE` = 1.5 times its beat ms in real time at every speed (`realMs(beatMs, speed)`
      = beat ms × 1.5 / speed, `src/playback.js`), its animation and sounds with it. Beat ms stay the design's units.
      The limit is now 30 s: the 90th percentile of seeds 1–2000 at 1×, in real ms, must be at most 30 s. The Boss
      fight's 10 s choice and 8 s Strike, Auto's waits and the idle SPIN button keep their real time.
    - 2026-12-18: the owner raised the limit from 30 s to 33 s (the same 90th percentile, real ms), so each fighter keeps
      a clear half-second walk-in to the middle of the window (Part 3). It measures 32,865 ms.
17. **Part 2 also takes the demo's "转轴" (reels) and "SPIN 按钮" (SPIN button).**
    - The reels: losing cells dim to 35 %; winning cells get a gold frame and bounce twice, 120 ms apart; then the
      banner "INFANTRY LV1 SUMMONED!". This replaces R5's count label. A crystal near miss gives column 3 a pulsing
      purple frame, slows it for 1.2 s, then shows "NO FEATURE · 2 CRYSTALS".
    - The SPIN button: breathes a glow at idle (1.6 s), sinks 4 px when pressed (80 ms), and becomes STOP while a round
      plays. STOP does what Skip does, and the floating Skip button goes. The WIN box glows and counts up as money comes
      in. The control bar keeps its layout.
18. **Part 3 is the owner's UI animations** (the old Part 3, the sprites, was done as Art A). It is built after Part 2
    and planned once Part 2 is built. Where it overlaps Part 4's spec items, it replaces them.
    - **Big win:** tiers BIG WIN 10× / MEGA WIN 50× / EPIC WIN 200× / LEGENDARY 1,000×, in the demo's colours, emblems,
      rays, coin and gem rain, flashes, and shake from EPIC. The count lasts min(9 s, 2.5 s + 2 s · log₁₀ win). A tap or
      STOP jumps to the result. It plays in place of the end banner on a round that wins ≥ 10×, and replaces the spec's
      Big / Huge / Super Win (K9), boss wins included. At 2× it runs twice as fast; at 4× it shows the final number and
      tier for 0.9 s. It has sounds: ticks while counting and a fanfare per tier-up.
      - 2026-12-18, correcting the line above: since the owner's 2026-12-17 request the speed button speeds up only the
        battle, so the big win (and every other full-screen screen but a takeover's short wheel) plays at 1× and counts in
        full at every speed; there is no 4× short cut. While it counts, the stats bar behind it hides TOTAL, so the win is not
        given away; the same for MAX WIN and the Feature result.
    - **One big win per round:** it plays before a Feature result, counting the Feature Spin's win when that is ≥ 10×.
      At the round's end it plays again only if the round total reached a higher tier, counting on from the earlier
      number.
    - **MAX WIN at the 5,000× cap**, instead of the big win and today's "Max Win" banner: the screen turns red,
      lightning and a shake, "MAX WIN" slams down, the number races to 5,000× in 1.6 s, coin rain and coin piles, "THE
      LEGION CONQUERS" and "MAXIMUM WIN REACHED". It ends on a tap or after 10 s, so Auto never waits longer.
    - **Kill popups, replacing Part 1's flying coins:** "+0.92×" pops over the monster with a chip above it ("STREAK 4
      ×1.25", gold below streak 6 and red from 6; "GOLD CHEST ×10"). It holds 0.4 s, flies to TOTAL in the stats bar,
      and TOTAL bumps to 112 %, flashes white and counts up.
      **Changed by the owner, 2026-12-19:** the streak and its rate always show at the battle window's top left (first in
      the stats bar) instead of on the chip. After a kill the monster's own reward pops; the streak's rate flies to it and
      multiplies it; the reward then waits while the kill's chests drop and play their effects; a gold chest's rate flies
      to it and multiplies it too; only then does it fly to TOTAL. The gold chest's multiplier is no longer shown before
      it opens. Plain kills keep their timing and the round stays within the 33 s limit (p90 at 1×).
      Also 2026-12-19: a purple chest in Feature Spin and the War Horn spin the reels for their soldier, as the opening legion's are, at the
      battle's speed; it lands on the soldier the round drew, with no empty spin after it.
      Also 2026-12-19: every time in the game is the owner's timing document's (2026-12-19-timing-document.md), which wins
      over the times in this design; no STOP: Spin is SKIP while a round
      plays (the round only) and the Auto button ends Auto; SKIP in Auto's place in a Manual fight.
      Also 2026-12-19: every soldier of a Feature Spin shares the first one's power-up (a rules change), so there is one wheel
      per Feature Spin, spun once the whole opening legion has risen from hellfire; a later soldier takes over with its tokens only, and no "?" is shown over the queue.
    - **Feature result:** "BOSS DEFEATED", then rows 0.35 s apart: MONSTERS SLAIN · n, BOSS REWARD, GIANT'S TREASURE
      (flipping ×? → its value; this is now the treasure reveal), BOSS TOTAL. Then TOTAL WIN rolls up, and COLLECT
      breathes, ending on a tap or after 3 s. The Giant's fall still plays before it, but the "Armored Giant falls!" and
      "Clear Prize … · Giant's Treasure …" banners go. A failed Feature Spin gets "THE LEGION FALLS" in grey-red with
      MONSTERS SLAIN, a dimmed "BOSS · hp / max HP LEFT" row (or "KILLS k / quota" when the Giant was never reached) and
      TOTAL WIN. This replaces today's failure banner.
    - **The Armored Giant's bar** replaces the owner's boss meter: full width at the top of the battle window,
      "ARMORED GIANT · TIER n" and "hp / max". The red fill drops first; a white ghost catches up after 0.4 s over 0.5 s.
      A crit shows "CRIT!", a slash, a big shake and a 60 ms pause; a normal hit shows a white number and a small shake.
    - **Stage banners:** they sweep in from the left (0.3 s), hold 1 s, and sweep out right (0.3 s).
      - Stages 2–5: "STAGE n · NEW STAGE · MORE TIER-k MONSTERS", where k is the highest monster tier the stage adds.
      - From stage 6: "STAGE n · MONSTERS GROW STRONGER · REWARD ×m · HP ×m", in red, with m the stage multiplier.
      - The boss: "BOSS · THE ARMORED GIANT AWAKENS · REWARD n× · TREASURE UP TO ×5", in purple, with a shake.
      - 2026-12-18 (the owner): they run along the bottom of the battle window, over the ground, not across its middle, where
        they hid the soldier's head, the Giant's chest and, at 320×568, the HP number.
    - **Buy Feature cards:** three cards pop in 0.12 s apart, each with the tier's Giant, SOLDIERS, KILLS TO BOSS, BOSS
      REWARD and the price as a breathing button. The selected card grows to 105 % and glows. Keep today's warning and
      show no RTP figure.
    - **The enhancement wheel and the soldier power-up** replace the boost popups when a Feature Spin soldier enters the
      fight.
      - The wheel has two rings: outer ATK for 3.6 s, inner HP for 4.8 s, turning opposite ways, with wedges sized by
        the real odds.
      - In the power-up, the ATK, HP and LEGION tokens fly into the soldier one by one. Its numbers roll, its HP bar
        stretches, then "READY FOR BATTLE" shows and it marches in.
      - The first soldier of a Feature Spin gets the full show. Later ones get the wheel at double speed and a short
        power-up.
      - 2026-12-18 (the owner): the HP bar no longer stretches; a "SOLDIER POWER-UP" panel in the middle of the window
        shows the sums as they land, under bigger tokens. "CRIT!" stands level, and the total is a framed plaque.
      - 2026-12-18 (the owner): the full show plays twice as fast, about 13 s real instead of 26, so both wheels now turn at
        the same speed (the spins above take 1.8 s and 2.4 s of beat time). The wheel's numbers read upright at the bottom,
        at the pointer (the demo's are upside down there), and its hub says "TIER 3", not "TIER III". A LEGION token below ×1
        is plain grey: it flies in and the numbers roll down, with no flash, sparks, aura, growth or chime.

## Goals

- Every hit, counter, crit and kill carries all six of video 1's layers, at the spec's values where it has them
  (hit-stop 80 ms on a crit and 250 ms on the Lord's fall; S1–S4 shake; FX-06 slash, FX-07 crit star, FX-08 debris,
  FX-09 flash, FX-10 bone shards, FX-11 souls; L-20–L-29).
- Health is readable at a glance for both fighters, and every change to it is visible (trail / green preview).
- The chest drop of decision 9 on every chest, in its colour.
- The monsters, soldiers, Lord and symbols match the spec's descriptions (1.1, 1.2, the symbol row of 1); the Rotting
  Corpse and the Ghoul in particular are redrawn from scratch so they read as a corpse and a ghoul.
- Each spec moment (R1–R7, B1–B9, C1–C2, F1–F10, K1–K10, P1) has its effect and its L-xx sound.

## Non-goals

- No change to the engine's results, the odds, the RTP or the API. Everything is presentation, except decision 11's
  board layout and board check on the server.
- No shields, no background music, no ambient sound bed (the spec marks ambient sound as a suggestion; left out).
- No new settings beyond what exists (the speed button and the mute button cover the spec's speed and sound
  switches).
- The admin page and the paytable are unchanged.

## Anti-goals (would be a failure even if it works)

- **An animation that changes or hints at changing a result.** The server decides everything; near-miss staging (R4,
  C2) plays only when the board or the chest's stop cell really is next to the bigger result, and the stop cell is
  drawn uniformly among the cells of the result (spec 11).
- **Manual Battle that looks skill-based**: no timing bars, perfect-hit hints or charge rings (spec K2).
- **A replay that looks different from the live round**: the same round played back (history replay, any speed) must
  draw the same frames.
- **Spins that feel sluggish**: a spin that wins nothing stays within the spec's 0.4 s after the last column stops.
- **Effects that hide the reels or the controls**, or stutter on a phone (the perf check's budget holds).

## Constraints

- **Rendering stays a pure function of (state, beat, t)**, as `src/scene.js` is today: particles, sparks, debris and
  trails are seeded (the existing `hash()` style) from the beat and its index, never from `Math.random()` or wall-clock
  state. That is what keeps replay and the test hooks (`?beat`, `pauseAt`) exact. An effect that outlives its beat
  (the Lord's 1.5 s bar trail, FX-16) carries what it needs in the playback state or the player, and still draws the
  same at any speed.
- **Hit-stop and slow motion are time warps inside a beat** (the beat's local t is remapped), not a global clock
  pause, so beat lengths stay the sum of their parts and the speeds still divide them.
- **prefers-reduced-motion** keeps its rule: no screen shake, white flashes, hit-stop or slow motion; everything else
  plays.
- **Shake is regional**: the cabinet shakes only for slot events, the battle window only for battle events (spec 10);
  the cap banner is the one full-screen banner.
- **Banners stay inside the battle window** and off the reels (spec 10), using the layout's existing `bannerBand`.
- **Sound** is synthesised Web Audio, as `src/sfx.js` does now, one function per L-xx (or per chest kind for
  L-40–L-48), honouring the mute button and the first-tap unlock.
- Code style: semicolons in `src/`, none in `server/` and `tests/`. Tests in vitest and `tools/legion-test.mjs` as
  today; all existing suites keep passing, with timing assertions updated where the spec lengthens a beat.
- Each part lands as its own commits on master; nothing is pushed without the owner's OK.

## Approaches considered

- **Extend the current renderer (chosen).** Keep `scene.js` as a pure function of beat and t, add a seeded effects
  helper (particles, trails, shake, time warps) beside it, lengthen `BEAT_MS` to the spec, and grow `sfx.js`. It keeps
  replay, the test hooks and the perf budget, and every existing test stays meaningful.
- **A stateful particle engine** (spawn on events, simulate per frame). More natural for particles, but replay and
  `?beat` snapshots would no longer be exact, and it would need a second source of truth for timing. Rejected.
- **A game engine or effects library.** Far more than this needs, a new dependency, and a rewrite of a working
  renderer. Rejected.

## Part 1: hit feel, health bars, chest drop

Scope: the battle beats (spec 3: B1–B9, and their Feature twins F4, F5's fall, K4–K6), plus the chest drop of
decision 9.

- **Six layers on every hit** (video 1, at the spec's numbers):
  - hit-stop: B3 crit 80 ms; K7's 250 ms belongs to Part 4. Video 1 also gives a normal hit a short freeze; the
    builder picks a value that feels right but no more than 50 ms.
  - shake: S1 on a hit, a counter or a monster's rise; S2 on a crit (spec 10's values).
  - flash: FX-09, white on a monster, gold on a crit, red on the soldier, green on a heal.
  - knockback with squash-and-stretch: the monster 10 px and back in 180 ms; the soldier 12 px; the Lord 4 px.
  - particles: the FX-06 slash arc (white, gold and thicker on a crit), the FX-07 crit star and FX-08 debris; damage
    numbers pop and rise (24 / 32–44 / 28 px per the spec).
  - layered sound: L-20 swing + L-21 impact (+30 ms) + a low thump, each pitched ±10 %; L-22 crit, L-23 / L-24
    counter.
- **Strike and counter motion** per B2 / B4: wind-up, dash to 70 px (soldier) / 80 px (monster) in front of the foe,
  strike, return, with the per-type moves of 1.1 (the Knight rears 150 ms first, Heavy Armour shield-bashes 10 px).
- **Kill** per B5–B6: FX-10 14 bone shards with gravity that stop on the ground, FX-11 24 souls rising, the gold
  "+pay" number, FX-12 six coins flying to the win counter, L-25 / L-26, the streak line and L-27.
- **Monster rise** per B1 (from the ground, 14 dirt clods, a ripple, L-13); **stage banner** per B8 (L-28);
  **soldier fall** per B9 (falls back −80°, dust, desaturate, slow motion ×0.5 for 400 ms, L-29).
- **Health bars** (decisions 5 and 8): a bar under each fighter's feet (the spec's 120×10, scaled to the layout), the
  number under it, then the type line. Damage drops the bar at once and leaves the white trail, which drains after a
  short delay; a heal shows the green gain, then the bar fills to it. The Lord keeps its bar at the top of the window,
  with the same trail (FX-16, 1.5 s). The builder places the labels below the feet as the spec says, or above the head
  where the window is too short (320×568), whichever leaves both readable.
- **Chest drop** (decision 9) on every chest kill, before the chest's existing opening plays. The opening itself stays
  as today until Part 4 replaces it with the reveal.

## Part 2: spin and summon

Decisions 11–13, and the spec's R1–R7 as listed under Part 4's "Spin", "Summon" and "Crystal Feature Spin"
bullets (which move here), at decision 2's pace.

## Part 3: sprites and reel symbols

- **Monsters** per spec 1.2, facing left, idle bob 1.5 px over ~1.6 s:
  - Skeleton Soldier: bone white #E8E2CF, three ribs, a bone club, two soul-green eyes.
  - Rotting Corpse, **from scratch**: a shambling zombie, green-grey rotting flesh #5A7A4A, both arms reaching
    forward, torn rags, exposed bone and ribs, a slack jaw, hunched and lopsided.
  - Ghoul, **from scratch**: gaunt and crouched low, grey-green skin stretched over bone, long arms with three long
    claws each, a wide fanged mouth, soul-green eyes, a predator's pose.
  - Death Knight: black iron #22242C, a red eye slit #FF3030, a dark red cape, a long sword.
  - Lich King: a dark purple robe #2A1440, a gold crown, a staff with a purple glow that grows when it attacks.
  - Undead Lord (Boss): a black-purple robe, a spiked gold crown, a purple cape, a crystal staff; purple eyes.
  Sizes per decision 7. The builder may move monsters to 48×48 at res 2 (as the soldiers are) for the detail the
  descriptions need.
- **Soldiers** per spec 1.1: Infantry (blue tunic #3A5A9A, a round shield in the left hand, a long sword); Heavy
  Armour (silver-grey plate #9AA6B4, a full helm with a black slit, a big shield, a war hammer); Knight (red riding
  gear #B04030, a helmet with a red plume, a brown warhorse, a lance). **Level colours** on belt and helmet: level 1
  copper #C08A50, level 2 silver #D8DEE8 with a thin silver ground ring (60 %), level 3 gold #FFD34D with a gold ring
  and three halos drifting up (1.2 s period). The soldiers breathe 1.5 px as the monsters bob.
- **Reel symbols** per the spec's symbol row: Infantry, a blue ring #5AA0FF with a slanted sword; Heavy Armour, a
  silver ring #B8C4D0 with a cross shield; Knight, a red ring #FF6A4A with a plumed helmet; Crystal, a purple crystal
  with a skull inside and its own purple glow; Skull and Tombstone, grey "blank" designs (decision 4; the spec's blank
  is grey crossed bones, so one of them is grey crossed bones).
- **Coffins** stay; **chests** follow 4.1's look (wood #7A4A22 / #6A3D1A, dark outline #2A1608, two metal bands, a
  front lock glowing the chest's colour: green #4CFF7A, gold #FFCF4A, purple #C07BFF).

## Part 4: the rest of the spec

- **Spin** R1–R5: the lever pull (L-01), fast reels with motion blur (L-02), columns stopping at 750 / 950 / 1150 ms
  with an 8 px overshoot (L-03, rising C3 / E3 / G3), the empty-spin dim (L-04, within 0.4 s), the crystal near-miss
  R4 only when the board really shows two crystals in the first two columns (L-05 / L-06), and win-cell counting
  (L-07).
- **Summon** R6: orbs fly from the winning cells, merge, arc to the soldier's spot with a trail (FX-02 / FX-03), the
  soldier drops in with a ring, splash and (level 2+) a light pillar (FX-01 / FX-04 / FX-05); level 3 adds letterbox
  bars, a dim, slow motion, a white flash and a banner (L-08–L-11).
- **Crystal Feature Spin** R7 (L-12).
- **The chest reveal** C1, 4.3, 4.4, C2, sized per decision 10: the cylinder reel built from the rules' weights (200
  cells for gold, 100 for heal, Feature tier and the Lord's treasure; cell counts from the weights, the order shuffled
  once and the same for everyone, the stop cell uniform among the result's cells, deterministic per round so a replay
  stops on the same cell), the rays and pillar (FX-14), the per-kind particles (FX-15), the three chest sound sets
  (L-40–L-48), and the speed modes of decision 2. In Feature Spin a purple chest shows "Reinforcement +1" without a
  reel (F8). Buying a Feature Spin plays the purple chest with its reel stopping on the bought tier (P1, L-60).
- **Feature Spin** F1–F10: the purple transition with fog and letterbox (L-12, L-50), the coffin reveal (L-51–L-53),
  the strength roll-up (L-54), the next soldier stepping in, the Revival (L-55), the horn (L-56), the wipe-out banner,
  and the way back to the normal world.
- **Boss** K1–K10: the Lord's rise (L-57), its bar with the trail, the Auto / Manual dialog (L-58; it must keep "the
  result is the same as Auto"), the Strike button, hits, ×3 crits and counters, the fall (hit-stop 250 ms, S4, slow
  motion ×0.3, 160 sparks, L-57 + L-59), the treasure reel (K8), the big-win count (K9: "Big Win" under 300×, "Huge
  Win" 300–999×, "Super Win" from 1000×, 80 falling coins) and the 5,000× cap banner (K10).
- **Atmosphere**: the moon turning purple in Feature Spin, two layers of drifting fog and rising soul sparks on the
  battlefield (seeded, per the constraint above), the cabinet's soul lamp (60 % breathing, 100 % while spinning,
  purple in Feature Spin).
- **The win counter** bumps 1.25× as money comes in and turns red at the 5,000× cap; the streak label is orange from
  2 and red from 6.

## Left to the builder

- How the effects helper is split across files and named.
- Exact particle counts and sizes where the spec gives none, the normal-hit freeze (≤ 50 ms), curve shapes, and how
  sizes scale with the layout's art scale.
- Where the labels go at 320×568 (below the feet or above the head), within the readability rule.
- How a Part 1 kill that also drops chests sequences its beats, as long as chests come one after another and the next
  monster rises only after the last chest.
- How to keep the tests meaningful as beats lengthen (timing assertions move with `BEAT_MS`).

## Done when

- The spec's acceptance list (12) holds, read with this design's overrides: each moment has its effect and sound at
  the spec's timings and colours; the three chests differ in colour, particles and sound; reel cell counts match 4.3
  and the stop cell is uniform among the result's cells; the speed modes and mute work; chests never overlap; the
  Lord's bar shows numbers only and keeps its trail, and doesn't heal between soldiers; the Auto / Manual dialog says
  the result is the same as Auto, picks Auto after 15 s, and Manual strikes by itself after 8 s; a no-win spin ends
  within 0.4 s of the last column stopping.
- Video 1's six layers can be seen on a normal hit and a crit, and video 2's trail and green preview on the bars.
- The chest leaves the monster with its coloured trail and grows into the reveal.
- All test suites pass, the perf check holds, and the owner has looked at screenshots of each part.
