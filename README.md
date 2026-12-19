# Undead Legion

A 3×3 reel summons one undead soldier, which then fights an endless line of monsters by itself until it dies,
earning a reward for each kill. After pressing Spin the player makes no decisions. **Demo coins only** in local mode;
in platform mode the coins are the games site's shared wallet (the same balance as the other games), and the game runs
inside game-hub's iframe. The game is not for real money: real-money play needs an independent maths and compliance
review (see "RTP").

The rules are V7.2's: V6.1 plus Conquest and a Boss fight against the Armored Giant (the sheet is not in the repo). The V7.2 design
(`docs/superpowers/specs/2026-12-12-undead-legion-v72-design.md`) extends the V6.1 design
(`docs/superpowers/specs/2026-12-11-undead-legion-v61-design.md`) and the first design
(`docs/superpowers/specs/2026-12-10-undead-legion-design.md`); every table is in `spec/undead-legion-settings.json`;
the measured return is in `docs/rtp/2026-12-19-shared-power-up.md`; deploying is `docs/deploy.md`.

```
npm install
npm run dev        # http://localhost:5178 (the page and the game's API; game-hub's platform runs on 5173)
npm test           # unit and server tests (the server tests start their own throwaway Postgres)
npm run build      # type-check and bundle to dist/ (the game and the stand-in admin page)
npm start          # the production server on dist/ (port 8787)
npm run db         # a local Postgres for development (port 54333); prints the DATABASE_URL to put in .env
```

## Modes

- **Local mode** (no `.env`, or `?mode=local`): the whole game runs in the browser (`src/local-backend.js`) with
  1,000,000 demo coins saved in `localStorage` (`undead-legion-local-v2`). "+1,000 demo coins" appears only in local
  mode, and only while the balance is below the smallest bet. The rules are the sheet's, or the stand-in admin page's
  test rules (`undead-legion-test-rules-v2`). Other saved settings: `undead-legion-mute-v1`,
  `undead-legion-speed-v1`, `undead-legion-bet-v1`. A V5.9 save (`-local-v1`) or V5.9 test rules are ignored.
  For testers, the Auto menu also has "Test: force a Feature Spin": Tier 1, Tier 2 or Tier 3 makes the next spin open
  on that Feature Spin, and "From a chest" makes it a soldier whose first kill drops a Feature Spin chest. Each costs
  the bet like any spin. Platform mode has no such triggers.
- **Platform mode** (`DATABASE_URL`, `PLATFORM_URL` and `PLATFORM_GAME_KEY` set): game-hub opens Undead Legion in an
  iframe with a one-time `?launch=` token (the session is kept in `undead-legion-session-v1`). The server plays every
  round, stores it with its event script in Postgres and moves coins only through the platform's wallet API. There
  are no free coins. Inside the iframe the page posts `hub:loading` while it starts, `hub:ready` once the machine (or a
  message instead of it) is drawn, `hub:balance` (once per round, after it has finished playing
  and been marked seen) and `hub:close` (the ⌂ button) to the hub's origin, and the server sends `frame-ancestors 'self' <hub origin>`. See
  `.env.example`. In production `DATABASE_URL` is the `undead_legion` database in game-hub's Neon project, under its
  own SQL-created role (`docs/deploy.md`); locally `npm run db`.
- Which mode: the page asks `GET /api/status`. No answer means local mode, except inside an iframe or with a
  `?launch=` token: there the page tries 3 times, then (or if the server isn't in platform mode) shows "Something went
  wrong. Open Undead Legion again from the games site." It never falls back to demo coins inside the hub; only
  `?mode=local` forces local mode.

| URL parameter | Does |
|---|---|
| `?mode=local` | local mode even when a server is configured |
| `?launch=…` | platform mode: the games site's one-time launch token (removed from the address bar once used). A launch that can't be redeemed also removes the session stored in this browser, and the page says "Open Undead Legion from the games site" |
| `?force=…` | local mode only: replays a recorded set of draws in order (made by `tools/force-round.mjs`), for tests |
| `?beat=N` | local mode only: pauses playback at beat N of the round (screenshots) |
| `?speed=1\|2\|4` | local mode only: starts at that playback speed |
| `?scene=forest\|hell` | local mode only: a static sample scene (the forest, or a tier-3 Feature Spin in hell) instead of the game |

There is no `?auto` parameter. In server mode every test parameter is ignored.

## The game

- **The screen.** Two framed pieces on a dark wall: a pixel-art slot cabinet (a crowned skull between grave candles on
  top, the reels in three light column windows with a win marker under each, a lever on its right side) and the battle
  window (a stone frame with a purple edge, its top a stats bar: the kill streak and its rate, Stage, Feature Spin, the round's total).
  Landscape puts the cabinet left of the window, portrait above it. Tapping the lever is Spin, with the same cost and
  rules; its knob is ruby when a spin could start (stone when not), and every round's reels beat swings it (not under reduced motion).
  The lever's tap target is at least 44×44 px (in landscape, with wall between it and the window). On a small phone
  (320×568) the crest stands one scale smaller to leave a band for the result line, and the Auto / Manual Battle dialog
  covers the battle window, not the reels. Banners sit in the window's sky above the fighters' labels.
- **The spin and the summon.** The reels beat is a lever pull, then the columns stopping one by one (950, 1150 and 1350
  ms, each with a small overshoot). A soldier win and a Feature Spin always show a **line** of their symbol (the result
  is drawn first, so the line changes no odds); sometimes reel 3 stops a cell
  off and slides into it (the **nudge**). Two crystals on a row or diagonal of the first two columns make a near miss: column 3
  runs slow in a purple frame and ends on "NO FEATURE"; three or more crystals frame in purple and show the Feature
  Spin tier. The same soldier in the first two columns of a row or diagonal, on a losing board, is a soldier near miss,
  played as the crystal one in gold: the two soldiers glow, column 3 runs slow in a gold frame, then they grey out (no
  caption). A soldier win then plays the summon: the winning cells frame in gold one by one, the banner names the
  soldier and its level, the cells turn to light that merges and arcs to the battle window, and the soldier lands
  (level 2 and up with a pillar; level 3 with letterbox bars, slow motion and "ALL NINE!") and walks in to the middle.
  While a round plays the Spin button is **STOP** (it skips the round, as the S and Esc keys do; a 400 ms guard keeps a
  tap from changing meaning under the finger); in a Manual boss fight it stays Strike, and the
  Auto button beside it is **SKIP**. While Auto runs it is the one stop button: ■ STOP over the spins left ("Auto · 9");
  its press ends Auto, and the round still playing goes on with STOP. Until the columns start the
  reels keep the board that was on screen.
- **One soldier per spin.** The reels decide the opening: a soldier (Infantry, Heavy Armour or Knight, level 1 to 3),
  a Feature Spin (tier 1 to 3), or a blank. A blank round pays nothing. The reels are laid out after the result is known.
- **The soldier fights alone.** It attacks first; a monster whose HP is at most the attack dies at once. Otherwise
  every attack has an 8.00% chance to crit and kill; if it does not, the monster loses HP and hits back with the HP it
  has left. The soldier dies at 0 HP, which ends the round.
- **The first monster always falls.** While a world's kill count is below its protected count (2 in the normal
  world, 5 in Feature Spin), a new monster is chosen only from those the current soldier can kill in one hit,
  when there is one.
- **Kill streak.** A soldier's kills in a row multiply each kill's reward: ×1.00, ×1.00, ×1.10, ×1.25, ×1.50, then
  ×2.00 from the 6th kill on (`streak`, in hundredths). The streak multiplies a gold chest's payout too. It resets
  when a soldier dies for good (a revived Feature Spin soldier keeps it), and a paused normal world keeps its soldier's count during Feature Spin.
- **Kills and stages.** Each kill pays the monster's reward at once. Stage = ⌊kills ÷ 3⌋ + 1 in the normal world (÷ 5 in
  Feature Spin). From stage 6 monster HP and rewards grow 1.30× per stage, without limit.
- **Chests**, rolled on every kill in this order: green (heal, 25.00%: +60 to +400 HP, no cap), gold (17.90%: the
  kill's reward ×2, ×3, ×5, ×10, ×25 or ×50) and purple (Feature Spin, 0.1085%; 0.60% inside Feature Spin).
- **Feature Spin** has two phases. It is entered from the reels, a purple chest or a buy, at tier 1, 2 or 3.
  - **Conquest.** The tier's table (`featureSoldiers.count`) draws 1 to 4 opening soldiers; each opening soldier takes
    **Legion Strength** (`featureSoldiers.strength`, by tier and count; a lone soldier is stronger than each of four),
    and an attack floor (`minAtk`). One **Boost** (HP and ATK, each ×2 to ×12, from the tier's own row of weights) is drawn
    as the Feature Spin starts and shared by every soldier in it, Reinforcements too (the owner, 2026-12-19). The soldiers fight the
    Feature Spin monsters (the same undead, in hell) in turn: a soldier who falls leaves its wounded monster to the next.
    A purple chest adds a Reinforcement (the shared Boost, no Legion Strength) to the back of the queue:
    the reels spin and land on the soldier who joins (the spin only shows the soldier already drawn). When the kills reach the
    tier's quota (15 / 25 / 35, `boss.quota`) the Boss fight starts.
  - **Boss fight.** The soldiers trade blows with the **Armored Giant** (HP 4,320 / 9,890 / 26,090; it strikes back for
    300 / 450 / 600). Each turn the **War Horn** may bring a Reinforcement (`boss.hornPpm`; the reels spin for it too), then the soldier strikes
    (a crit does ×3 damage). When the Giant falls the round wins the **Clear Prize** (217× / 532× / 1,101×) times the
    **Giant's Treasure** (×1 to ×5, drawn), and Feature Spin ends. If every soldier falls first it ends with only what was won.
  - **Revival.** A fallen soldier that has not come back before returns once (15%, `revival`) at the back of the
    queue with 50% of its summoned HP and 50% of its attack, and keeps its streak.
  - **Auto Battle / Manual Battle.** Before the Giant appears the page asks (10 s, then Auto Battle); in Manual Battle
    each hit waits for **Strike**. The result is the same either way: it only sets the pace.
  - When Feature Spin ends the normal world resumes with a fresh monster if it came from a purple chest; a round that
    opened on Feature Spin ends there.
- **Buy Feature.** The Buy Feature button (in the bottom panel beside Spin, showing the cheapest tier's cost) opens a
  dialog with three cards: Feature Spin tier 1, 2 or 3 for **95×, 248× or 524×** the bet. Each card has the tier's
  Armored Giant, SOLDIERS (how many it can bring), KILLS TO BOSS, BOSS REWARD (the Clear Prize) and a price button with
  the cost in coins, all from the live rules; the card under the pointer or the keyboard grows to 1.05× and glows, and
  its price breathes. Under them a note says that most buys win back less than their price. A buy skips the opening
  draw and plays like a spin (the debit is `bet × price`, the win is paid against that cost); Auto never buys. A tier's
  button is disabled when the balance can't cover it. A buy usually wins back less than it cost (a tier returns about
  94.5 to 94.7% of its price on average). `buyFeature.enabled` switches it off (markets that don't allow it): the
  server answers a buy 400 `buy_off`, and BUY is hidden once the page has the new rules (local mode: at once; server
  mode: after a reload, or when it meets a refused buy, which refetches them). Request: `POST /api/legion/spins { key,
  bet, buy?, price? }` with `buy` 1, 2 or 3 and `price` the × the bet the page showed; another price is refused 400
  `price_changed` (nothing debited).
- **The cap.** A round pays at most 5,000.00× the bet (`maxWin` 500,000). The payment that reaches the cap (a kill, a gold
  chest or the Clear Prize) is cut to fit and ends the round at once, even in the Boss fight.
- **Money.** Bets are whole coins: 1, 2, 3, 4, 5, 6, 8, 10, 15, 20, 25. The win is `floor(bet × total / 10,000)` cents,
  where `total` is in pay units (10,000 to the bet, so `0.4300×` is 4,300), rounded down once per round: at a 1-coin
  bet a round can lose under 1 cent. The server debits the bet, plays the round, stores it
  and credits the win, so money moves once per round (`bet:` and `win:` transactions).
- **A round that cannot be played is refunded.** If the engine cannot finish a round (it only happens with rules that
  never end), the spin stores no events and the bet (a buy's cost) is credited back, marked `refunded`. A spin refused for balance is
  `void` and costs nothing. If the wallet is down, a spin waits (`debiting` or `paying`) and is retried by the next
  request and every minute, with the same transaction ids, so nothing is charged or paid twice.
- **Playback.** The page shows the stored events one beat at a time. The 1× / 2× / 4× button speeds up only the battle
  (`BATTLE_BEATS`, `beatSpeed` in `src/playback.js`): the hits, kills, monsters, chests and stage banners, the fight
  with the Giant, and the Feature Spin soldiers who take over, fall, revive or come as Reinforcements (a later soldier's
  short wheel and a Reinforcement's slot spin too). The other spins, the opening summons, the way into Feature Spin and every other full-screen screen always
  play at 1×. The button sits in the battle window's top-right corner, or in the top bar on a phone up to 340 px wide or
  wherever it would cover the monster's HP. **STOP** (the Spin button while
  a round plays; the S and Esc keys) jumps to the end and shows the total. **Auto** plays 10, 25, 50 or 100 spins and
  stops early when a round entered Feature Spin (the stop comes after that round has played, Feature Spin included),
  when the balance is below the bet, when a round wins 100× the bet or more, on an error (a spin that failed, or a
  round that couldn't be saved as shown), on a refunded round, and when Stop is pressed. The balance and the win are
  held back until the round has been shown, and the next spin waits until it has been saved as shown. After a reload an
  unseen round replays from the start, with no new spin. A replay (after a reload, or from History) plays the stored
  events, but what the screens quote from the rules (a stage's multiplier, the boss banner's reward, the wheel's odds,
  the treasure flip's values) is from the current rules, not the round's own.
- **Game feel.** The stats bar always starts with the kill streak and the rate it pays ("STREAK 6 ×2": pale at ×1, gold, red from 6 kills). Entering Feature Spin lasts longer at higher tiers
  (2, 2.15 and 2.3 s). Every soldier of its opening legion rises from a burst of hellfire and waits on the left; once the
  whole legion stands, the wheel spins for it. A round that wins less
  than it cost has no celebration, jingle or win line (just "Won back X").
- **Scenes.** The normal world is a forest and Feature Spin is hell, both with the same undead monsters. The fighters,
  the Armored Giants, the chests and the soldiers' reel symbols are the owner's pictures (see Art below); the rest of
  the art is pixel art drawn in code (`src/sprites.js`), all behind an asset manifest (`src/assets.js`).

### Art

The owner's art is imported, not drawn in code. `tools/import-art.mjs` reads the owner's drops in `.orca/drops/`
(git-ignored: only the output is committed), cuts each picture from its backdrop, finds its pixel grid, scales it down
to its own pixels and writes `src/art/<name>.png` and `src/art/manifest.json` (size, the drawn columns, top and feet
rows, facing, grid). Every pixel's alpha is 0 or 255. The output is never edited by hand: rerun
`source tools/env.sh && node tools/import-art.mjs` (`--only name,…` for some) and look at its contact sheet. The tool's
table holds one entry per picture: its source, the facing it was drawn with, and the overrides where the general cut
needs help (an inset or a crop, the pixel rows where no grid shows); its pure steps are `tools/art-pipeline.mjs`,
unit-tested. Pictures and roles:

- **Soldiers** by type and level (`soldier-<type>-<level>`), drawn 1.0 / 1.1 / 1.2 fighter heights at L1 / L2 / L3,
  facing right. **Monsters** by tier and config: Slime, Skeleton, Zombie, Demon and Death Knight (tier 1 to 5), each at
  Lv4 to Lv8 by `config % 5` (`monster-<tier>-<lv>`), 1.00 to 1.32 fighter heights, facing left; their lines read
  "Zombie Lv6 · 1.01×". A monster wider than half the lane is scaled down to that width; a monster or giant is moved
  left so its right edge stays in the lane.
- **The Armored Giant** of each boss tier (`boss-1` to `boss-3`; it was the Undead Lord) stands up to 2.6 fighter heights,
  at least 2.0 (or its width in the lane's right half, if more) unless the stats bar and the boss meter under it leave
  less: the window's height wins (about 2.1 at 390×844, 1.9 at 320×568 and 844×390 at DPR 3), facing left.
- **Chests** (`chest-heal`, `-gold`, `-feature`), 16 art px wide, and the three soldiers' **reel symbols**
  (`sym-*`), each filling its 16×16 reel cell. Both blank symbols (Skull and Tombstone, which pay and summon nothing)
  draw as one grey X; the Feature Spin symbol is the owner's crystal.
- **Facing.** A picture is mirrored only when its manifest `facing` is the wrong way for its role (soldiers right,
  monsters and giants left); a `front` picture, a chest and a symbol never are.
- **Sizes.** A picture is drawn `round(f × 24 × scale)` device px tall in fighter heights `f`, its width in proportion,
  whole device px, smoothing off, at any scale (`drawSprite`'s `size`). Its hit, crit and heal flashes follow its alpha.
- **Animation.** The owner's sprite sheets in `src/art/motion/` (6 idle and 6 attack frames for every soldier, monster
  and giant, made by `tools/animate-art.mjs`; each chest's opening, by `tools/animate-chests.mjs`): the idle frames
  loop on the clock (still under reduced motion), the attack frames follow the beat, and a landed chest plays its
  opening as its beat goes on, then fades.
- **Preload.** Before it starts, the page waits for the still pictures (`loadArt`), the two backgrounds and the pixel
  face (Jersey), each for at most 8 s. A picture that fails, or has no answer by then, is logged and draws nothing,
  and the game goes on; one that arrives later is drawn from then on, and the scene is drawn again as a late
  background or the face arrives. The motion sheets start loading once the still pictures have settled; until a sheet
  has loaded, its picture stands still.

### Playback

Each event of the script is a beat (`src/playback.js` gives its length at 1× in beat ms, and plays it in
real time divided by the speed: `realMs(beatMs, speed)`; `src/scene.js` and, for the full-screen screens, `src/overlay.js`
draw it from the state before it, the event and its progress t, seeded, never `Math.random`), so a replay at any speed,
STOP, `?beat=N` and `__legion.show(n, t)` draw the same beat: everything it moves is in the same place. Only the
ambient embers and the fighters' idle frames follow the clock instead. The design is
`docs/superpowers/specs/2026-12-14-undead-legion-fx-design.md`. The times are the owner's timing document's
(`docs/superpowers/specs/2026-12-19-timing-document.md`), as seen at 1×.

- **The fighters meet in the middle.** A new fighter walks in from its side, its labels with it and a footstep on each
  step (`walkOf`): the opening soldier once it has landed and a monster once it has risen, each over 500 ms; a soldier
  taking over from its place in the queue, over 800 ms, or over the march of its power-up. The two stop face to
  face in the middle of the window, so a blow is a short lunge, not a dash across the lane. The Armored Giant rises
  where it fights.
- **Hit feel.** A hit (the counter, the Giant's too) winds up, lunges, lands at contact and steps back. The
  hit-stop at contact (40 ms, 60 on a crit) is a time warp inside the beat (`beatClock`), not a clock pause, so the
  speeds still divide the beat. Only the battle window shakes, for battle events: S1 on a hit, a counter or a monster
  breaking out of the ground, S2 on a crit, a small one as a chest lands. The struck body flashes (a monster white,
  gold on a crit; the soldier red) and is knocked back with a squash; a slash round it (claws across the soldier on a
  counter, with a red vignette), a crit's gold star and "CRIT!", bone debris, and the damage number (−n)
  over the head. A blow and a counter last 300 ms each, so a number floats on for its 900 ms (a crit's 1100) through the
  beats after it (`marks` in the state).
- **Health bars.** Over each fighter's head: its bar, its HP number and its type line ("Infantry · ATK 60",
  "Zombie Lv6 · 1.01×": the family and its art level, Lv4 to Lv8 by config). A hit leaves a white "just lost"
  trail that drains; a heal shows its gain in pale green first, then the bar fills to it. At 320×568 in a Boss fight
  the soldier's line drops its ATK for room.
- **The kill.** The monster breaks into bone shards and fades as souls rise and coins burst out of it. Its own reward
  ("+2.43×") pops up over it. Once the streak pays more than ×1, its rate ("×2") flies from the stats bar's top left
  into the reward and multiplies it ("+4.86×"). A reward whose kill drops no chest then flies to TOTAL; one that does
  waits where it is (`held` in the state) while its chests drop and open, one by one: a heal fills the bar, a gold
  chest's rate ("×10") flies up into the reward and multiplies it, a Feature Spin chest announces itself. Only after the
  last one does it fly to TOTAL, clear of the speed button; TOTAL shows the old total until then, and takes the new one
  with a flash and a bump to 1.12×. A kill's beat ends as its reward lands, so the bump plays on into the next beat
  (`payIn`), except before the Armored Giant. `rewardPlan(beat)` in `src/playback.js` has every step's time.
- **The stage banners** sweep from the left along the bottom of the battle window, over the ground, hold 1 s and leave
  to the right. They cover no fighter, name or HP: where the ground is short (320×568) the band is as low as its 9 px
  lines allow. In landscape the page's own line ("Replaying your last round") lies there too, and hides while one
  passes. A kill that raises the stage brings one, with the stats bar's new stage: for stages 2 to 5 in gold ("STAGE
  2", "NEW STAGE", "MORE TIER-2 MONSTERS"), from stage 6 in red ("STAGE 7", "MONSTERS GROW STRONGER", "REWARD ×1.69 ·
  HP ×1.69": that stage's multiplier). The boss banner is purple ("BOSS", "THE ARMORED GIANT AWAKENS", and the tier's
  Clear Prize and highest Treasure) and comes as the window darkens and the Giant rises.
- **The Boss fight.** The Giant's bar runs across the top of the battle window, with "ARMORED GIANT · TIER n" and its HP.
  A hit drops the red at once; a pale ghost of what was lost stays 0.4 s, then drains over 0.5 s. A hit shows a white
  number; a crit a slash across the Giant, a red flash and "CRIT!" over its number. It falls in slow motion,
  flashes white and breaks up before its pay rolls into TOTAL.
- **The enhancement wheel and the power-up.** In a Feature Spin, once the whole opening legion has risen (the
  `empower` beat, which `playbackBeats` adds), the first soldier gets the full one: a full-screen
  wheel spins its ATK multiplier on the outer ring and its HP multiplier on the inner one, each wedge as wide as its
  chance for the tier, and lands on the two it drew (the numbers read upright at the bottom, at the pointer). Then, in
  the battle window, the ATK, HP and (unless it is ×1) LEGION tokens fly into the soldier one by one, its numbers roll
  from its base stats to its own (a "SOLDIER POWER-UP" panel in the middle keeps the sums: base, multiplier, result,
  then "Both stats ×1.20"), "READY FOR BATTLE" shows and it marches in. Each token brings a flash, sparks, an
  aura and a chime, but a LEGION token below ×1, which makes the soldier weaker, is plain grey: the numbers roll down
  and that is all. The full one takes 14 s (12.8 without a LEGION token), always at 1× (`TL.power`).
  Each token lights the soldiers in the queue too: they share it. Each later soldier that takes over
  has the same boost, so there is no second wheel: its tokens fly in at once, at the battle's speed (2.3 s at
  1×); a revived soldier gets none. (In a round from before 2026-12-19, watched from History, each soldier had its own
  boost: a "?" over it in the queue, and a short wheel as it took over.) The wheel takes the taps on the whole page (a tap jumps to its result, then to its end); after it
  every button works, and a tap on the battle window skips ahead (to READY FOR BATTLE, then to the end).
- **The Feature result** closes a Feature Spin, full screen. "BOSS DEFEATED": MONSTERS SLAIN, BOSS REWARD (the Clear
  Prize), GIANT'S TREASURE (flipping through the Treasure's values to the one drawn) and BOSS TOTAL come one by one;
  "THE LEGION FALLS": MONSTERS SLAIN and the Giant's HP left (or the kills, if it never came). Then TOTAL WIN counts up
  and COLLECT shows. It goes on by itself 3 s after COLLECT, or on a tap. (A V6.1 Feature Spin watched from
  History has neither the wheel nor this result.)
- **The round's end.** By what the round won, × the bet:
  - under 10×: the "Total" banner in the battle window (none for a round that won nothing: the next spin follows at
    once);
  - 10× or more: the **big win**, full screen. The number counts up through BIG WIN (10×), MEGA WIN (50×), EPIC WIN
    (200×) and LEGENDARY (1,000×), each with its colour, emblem and rain of coins, for 3, 5, 7 or 9 s by the
    tier it reaches, then holds for 1.5 to 2.5 s. A Feature Spin that won 10× or more has its own before its Feature result; the round's end
    then plays one only if the total reached a higher tier, counting on from there. A buy that won less than its price
    never has one;
  - the 5,000× cap: **MAX WIN** instead: a red screen with lightning, a race to 5,000× in 1.6 s and coin piles. It
    opens in 3.5 s and stays 10 s.
  - While a screen counts a win (these two and the Feature result), the stats bar behind it hides TOTAL, so it does not
    give the win away.
  - A tap on a full-screen screen jumps to its result, the next one goes on; the tap never reaches the button under it.
    STOP is under the screen then, but S and Esc still skip the round. For 400 ms after a tap that closes a screen or
    ends the round, SPIN, the lever and STOP ignore presses (S and Esc do not), so a quick third tap neither starts a paid
    spin nor skips the rest of a Feature Spin.
- **Rise and fall.** A monster rises out of the ground with a ripple before its labels show. A fallen soldier tips
  over in slow motion (the fall's first 300 ms at half speed) and fades as the window turns grey.
- **The chest drop.** Once the kill's reward is up (and multiplied by its streak), its first chest bursts out where the
  monster broke in its colour (heal green, gold, Feature Spin purple), arcs with a trail and lands in the lane inside the
  kill's beat; each further chest drops the same way
  at the head of its own beat, one at a time, then opens. The flying chest passes in front of the reward.
- **Sounds.** `src/cues.js` lists each beat's sounds (pure, tested) from the spec's L-xx, layered at contact; each
  plays at a pitch of ±10 % seeded by the beat and layer, so a replay sounds the same. `src/sfx.js` synthesises them
  (Web Audio) and honours mute. A tab in the background lets sounds already scheduled play out (the reel drone, at
  most 3.5 s); STOP (or S / Esc) and mute cut them.
- **Pace.** Since 2026-12-19 every time is the owner's timing document's, as seen at 1× (from 2026-12-17 to then rounds
  played 50 % slower: `PACE` was 1.5, now 1). Over seeds 1–2000 the 90th percentile of a round at 1× (`timeline` over the
  beats the player plays, `playbackBeats(events)`) is 20.2 s; a test pins it at 21 s or less.
- **`annotate(events, rules)`** gives the beats their look-ahead without changing the script: a kill learns the chests
  after it (`ahead.chests`), a stage rise (`ahead.stage`) and whether the Armored Giant comes next (`ahead.boss`),
  which set its length and what it draws; the end its big win or MAX WIN, a Feature Spin's exit its result, the boss
  its banner, and a soldier entering the fight its wheel and power-up; the first chest is marked `dropped` (its kill
  already dropped it), the last one `pays` (the reward goes to TOTAL in its beat), and chests between a stage kill and its monster carry `stageAhead`. It is applied wherever beats
  are drawn or timed (`player.play`, the `?beat` pause, `__legion.show(n, t)`), so they all draw and time the same
  beats; `spin.events` stays raw.
- prefers-reduced-motion turns off the screen shake, the flashes, the hit-stop, the slow motion, the SPIN button's
  breathing and the WIN roll (the pops, slams, counts, sweeps, walks and the wheel still play); contact still falls at
  the same moment, so the impact sound matches.

### Tables

Probabilities are in ppm (out of 1,000,000, shown in the admin page as a percentage with up to 4 decimals); pays,
multipliers, the cap, the growth and the streak are in hundredths of the bet; round totals and event money are in pay
units (10,000 to the bet). The full tables are in `spec/undead-legion-settings.json`, and the Paytable panel in the
game shows them for the live rules.

| Opening | L1 | L2 | L3 |
|---|---|---|---|
| Infantry | 8.74% | 3.12% | 0.62% |
| Heavy Armour | 5.08% | 1.82% | 0.36% |
| Knight | 2.07% | 0.74% | 0.15% |
| Feature Spin tier 1 / 2 / 3 | 0.0585% | 0.0243% | 0.0072% |

Blank: 77.21%. A soldier opening is 22.70% of spins and a Feature Spin opening 0.09%.

| Soldier | HP | Attack L1 / L2 / L3 |
|---|---|---|
| Infantry | 180 | 60 / 140 / 250 |
| Heavy Armour | 320 | 110 / 210 / 320 |
| Knight | 480 | 160 / 260 / 400 |

| Monster tier | Normal HP / reward (×) | Feature Spin HP / reward (×) |
|---|---|---|
| 1 | 50 to 150 / 0.23 to 0.44 | 75 to 225 / 0.27 to 0.81 |
| 2 | 180 to 230 / 0.49 to 0.57 | 270 to 345 / 0.97 to 1.24 |
| 3 | 300 to 385 / 0.67 to 0.78 | 450 to 578 / 1.62 to 2.07 |
| 4 | 400 to 500 / 0.80 to 0.91 | 600 to 750 / 2.16 to 2.70 |
| 5 | 520 to 615 / 0.93 to 1.03 | 780 to 923 / 2.80 to 3.32 |

Feature Spin soldiers draw their type (60 / 30 / 10%) and level (60 / 30 / 10%) independently; the one HP and
attack boost they share comes from the tier's row:

| Feature Spin tier | ×2 | ×4 | ×6 | ×8 | ×10 | ×12 |
|---|---|---|---|---|---|---|
| 1 | 60% | 25% | 10% | 5% | 0 | 0 |
| 2 | 26% | 40% | 22% | 9% | 3% | 0 |
| 3 | 0 | 11% | 35% | 30% | 15% | 9% |

A purple chest's Feature Spin tier is 65% / 27% / 8%. Stage 1 draws the five monster tiers evenly; stages 2 to 5 favour
their own tier (24.53%).

### RTP

The sheet's V7.2 targets are **94.81%** total, **66.40%** normal and **28.40%** Feature Spin, and each Buy Feature
returns under 95% of its price. The shared power-up (2026-12-19) is the owner's change to the sheet, and raised the tier 3
price from 512× to 524×. Measured with `node tools/simulate.mjs 100000000 1 --caps=500000` and, per tier,
`node tools/simulate.mjs 10000000 1 --buy=T` (seed 1; the report is `docs/rtp/2026-12-19-shared-power-up.md`, the sheet's
own rules are in `docs/rtp/2026-12-12-v7.2.md`):

| | measured (± 1 se) | V7.2 sheet |
|---|---|---|
| total | 94.61% ± 0.15% | 94.81% |
| normal | 66.41% ± 0.03% | 66.40% |
| Feature Spin | 28.20% ± 0.14% | 28.40% |
| Buy tier 1 / 2 / 3 mean (prices 95× / 248× / 524×) | 88.961× / 233.657× / 495.642× | 90.0 / 235.0 / 484.5× |
| Buy tier 1 / 2 / 3 RTP | 93.643% / 94.217% / 94.588% | 94.7 / 94.7 / 94.6% (at 512×) |

- **Only the tier 3 price was changed for the return.** Every table is the sheet's. The 5,000× cap was reached by 29
  rounds in the 100M spins; 0.20% of bought tier 3 rounds reached it.
- **Cash RTP.** Money is rounded down once per round, so at the smallest bet (1 coin) the return is 94.56% (the
  simulator prints it): the rounding costs 0.05 points, less at bigger bets.
- **Not for real money.** The source says real-money use needs an independent maths and compliance review. This game
  is for demo coins and the games site's play coins only, and its figures have had no such review.

## Server

Errors are `{ error, code? }` with the HTTP status. Player routes need `x-session-token` (401 `no_session`).

| Endpoint | Does |
|---|---|
| `GET /api/status` | `{ platform, hub? }`; 503 while the database can't be reached (the health check) |
| `POST /api/session { launch }` | redeems game-hub's launch token → a game session token, the player and the balance |
| `GET /api/legion/me` | player, balance, live rules, spins still waiting, the last spin, the newest unseen round with its events |
| `POST /api/legion/spins { key, bet, buy?, price? }` | debit the bet (a buy: `bet × price`), play the round and return it with its events. `bet` must be one of the live bet steps and `buy` 1, 2 or 3 (else 400 `bad_spin`; 400 `buy_off` when Buy Feature is off); a buy also sends `price` (the × the bet it showed), which must equal the live `buyFeature.price[buy - 1]` (else 400 `price_changed`, nothing made or debited); a repeated `key` returns the original spin before any of these checks; 429 `too_many_open` after 5 spins waiting on the wallet |
| `GET /api/legion/spins/:id` | one spin and the balance (poll it while `debiting` or `paying`) |
| `POST /api/legion/spins/:id/seen` | marks the round as shown once, so a reload doesn't replay it |
| `GET /api/legion/spins?before=` | the player's history, newest first, 20 a page, without events |
| `/api/admin/*` | game-hub's admin (below) |

Wallet moves use `tx_id` `bet:<tx_ref>` and `win:<tx_ref>` with a random `tx_ref` per spin and the wallet `ref`
`undead legion spin <id>`; the platform ignores a repeat. Balances and payouts are cents; `total`, `normal` and
`feature` are in pay units (10,000 to the bet); a spin's `cost` is in cents. Spin statuses: `debiting` → `paying` → `settled`, `debiting` → `settled` (payout
0), or `debiting` → `void`.

Admin routes are called server to server by game-hub with `x-admin-key` (`ADMIN_SERVICE_KEY`), `x-admin-email` and
`x-admin-role`. There is no admin table and no team routes here; with no `ADMIN_SERVICE_KEY` every `/api/admin/*`
path is a 404. A missing or wrong key is 401 `bad_admin_key`; a missing or empty `x-admin-email`, one over 200
characters, or a missing or unknown `x-admin-role` is 401 `bad_admin`; a role below the route's minimum is 403
`forbidden`.

| Admin route | Minimum role |
|---|---|
| `GET /api/admin/me` | viewer |
| `GET /api/admin/rules` (rules, defaults, version, updatedAt) | viewer |
| `GET /api/admin/rules/history` | viewer |
| `PUT /api/admin/rules` (`{ rules, version, note? }`; 409 `stale_version`) | admin |
| `POST /api/admin/rules/history/:id/restore` (`{ version }`) | admin |

Roles rank viewer < admin < owner. Every save is a new revision; a spin keeps the rules it was played under.
The rules have no closed-form return, so the admin API reports none: use the simulator.

**The stand-in admin page** (`/admin.html`) edits every V7.2 field (including "Boss & Legion") in the sheet's units (percentages with up to 4
decimals, ×, coins; the Buy Feature switch is a checkbox, the boost weights a 3 × 6 grid) with live checks, and runs
the simulator in a worker: "Normal spins" or "Buy tier 1/2/3", showing the buy mean and Buy Feature RTP against the
targets. In local mode it saves test rules for this browser's game. In platform mode its fields are
prefilled from the *local* rules, not the live server rules: fetch the live ones with `GET /api/admin/rules` before
building a `PUT`.

## Code

| File | What |
|---|---|
| `server/legion-rules.ts` | the V7.2 rules as one object, stage multipliers, weighted picks, checks, seeded random source |
| `server/engine.ts` | plays one round from a labelled draw function and records its event script |
| `server/reels.ts` | lays out the 3×3 reels after the result is drawn |
| `server/simulate.ts` | the seeded Monte Carlo simulator (return with standard errors, cap hits, `--buy=T`) |
| `server/spins.ts` | spins through the platform wallet: debit, play, store, credit, retries and refunds |
| `server/legion-api.ts` | the player routes (`/api/legion/*`) |
| `server/admin-api.ts`, `server/rules-store.ts` | the admin routes and the versioned rules |
| `server/api.ts`, `server/sessions.ts`, `server/platform-client.ts` | status and session routes, player sessions, the platform wallet client |
| `server/app.ts`, `server/http.ts`, `server/ratelimit.ts` | the HTTP handler and headers, shared helpers, the rate limiter |
| `server/db.ts`, `server/index.ts` | Postgres and the tables; the production entry point |
| `src/main.js` | picks the mode, builds the page and wires the game |
| `src/rounds.js`, `src/game.js` | the state behind the page (Spin, Auto, bet, speed, top-up, load) and its rules without the DOM |
| `src/playback.js`, `src/player.js` | the event script as scene states and beats (timelines, `annotate`); plays them with speeds and STOP (skip) |
| `src/scene.js`, `src/sprites.js`, `src/assets.js` | the canvas renderer, the pixel art and the image sprites, the art manifest |
| `src/art/` | the owner's pictures as imported (`<name>.png`, `manifest.json`), their sprite sheets (`motion/`) and the kingdom background |
| `src/overlay.js` | the full-screen screens over the page: the big win, MAX WIN, the Feature result, the enhancement wheel |
| `src/fx.js` | the effects' seeded maths: shake levels, time warps, particle bursts, sparks, bar trails, knock-back |
| `src/cues.js` | each beat's sounds (which `src/sfx.js` sound, when, at what pitch), pure so it is tested |
| `src/ui.js`, `src/paytable.js`, `src/history.js`, `src/strings.js`, `src/format.js`, `src/style.css` | controls, Paytable, History, every string, coin and multiplier formats, styles |
| `src/local-backend.js`, `src/server-backend.js` | the two backends with one interface |
| `src/hub.js`, `src/sfx.js`, `src/random.js` | the hub messages, synthesized sound, browser draws |
| `admin.html`, `src/admin.js`, `src/admin-model.js`, `src/admin.css`, `src/sim-worker.js` | the stand-in admin page, its form model, styles and simulation worker |
| `scripts/dev-db.ts` | `npm run db`: a local Postgres |
| `Dockerfile`, `compose.yaml`, `render.yaml`, `.env.example` | packaging: `docker compose up --build` runs the built server with its own Postgres on port 8787 |
| `render.static.yaml` | a Render static site in local mode, for user testing (`docs/deploy.md`) |

## Tools

Playwright tools print PASS/FAIL. On this machine source `tools/env.sh` first (Chromium's libraries). The browser
tools other than `e2e-test.mjs` need the dev server up (`npm run dev`).

| Tool | Does |
|---|---|
| `tools/env.sh` | sets the Chromium path and libraries for Playwright |
| `node tools/simulate.mjs [rounds] [seed] [--caps=…] [--rules=file.json] [--payouts=file.u32]` | measured vs target return per cap, with standard errors |
| `node tools/force-round.mjs [shape] [maxSeed]` | finds a seeded round of that shape and prints a `?force=` string and the beats worth a screenshot. Shapes: `long`, `takeover`, `chest`, `feature`, `boss`, `bossFail`, `revive`, `horn`, and for the hit feel `crit` (a normal-world crit), `counter` (a monster's counter), `stage` (a kill with a stage rise), `woundedHeal` (a heal on a wounded soldier whose pale-green gain covers at least 25% of the bar); for Part 3's screens `bigWin`, `mega` and `epic` (a round whose only big win ends on that tier), `legendary` (a tier 3 Feature Spin that fells the Giant and wins 1,000× or more; it looks through seeds 1–200000), `bossFail3` (a tier 3 one that fails) and `legionUp` (a first Feature Spin soldier with a Legion Strength above ×1) |
| `node tools/legion-test.mjs` | the local game in a browser: forced wins, reloads during and after playback, Auto stops, layout, the Boss fight, the hit feel (frames held at a ms into a beat; `shots/fx-*.png`), and the art at a phone's pixel ratio (DPR 3, at 390×844, 844×390 and 320×568: each monster tier at Lv4 and Lv8, the three giants with their heights, the three chests; `shots/art-*.png`), and every Part 3 screen at the same sizes (`shots/part3-<screen>-<phase>-<size>.png`) |
| `node tools/perf-check.mjs` | a long round plays smoothly at 4×, and STOP in Feature Spin lands on the end banner |
| `node tools/admin-test.mjs` | the stand-in admin page changes the open game's rules; bad tables are refused |
| `node tools/e2e-test.mjs` | platform mode inside a stand-in hub (after `npm run build`): the wallet moves by −bet and +win |
| `node tools/import-art.mjs [--only name,…] [--sheet path]` | imports the owner's art from `.orca/drops/` into `src/art/` (pictures and manifest) and writes a contact sheet; its pure steps are `tools/art-pipeline.mjs` |
| `node tools/shot.mjs <url> <out.png> [WxH]` | a screenshot (no arguments: the scene set in `shots/`) |
