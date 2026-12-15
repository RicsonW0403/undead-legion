# Undead Legion: the owner's art (design)

Date: 2026-12-15. Status: for approval. Follows FX Part 1 (`2026-12-14-undead-legion-fx-design.md`) and replaces its Part 3
("sprites and symbols, redrawn from the V7.2 spec"): the owner has supplied their own art instead.

## Intent

The owner dropped a full art set in `.orca/drops/` and wants it in the game, in place of our hand-made palette sprites, before
Part 2 (spin and summon). It is their game's look: the soldiers, monsters, boss, chests and soldier symbols must look like their
pictures, crisp, at our sizes and in our layouts.

The art:

| folder | what | form |
|---|---|---|
| `Soldiers_Pixel_9_HD/` | Infantry, Heavy Armour, Knight × Level 1, 2, 3 (each level drawn differently) | 1024×1024 RGB, an opaque dark rounded-square backdrop to cut away; "fake pixel" (big blocks, slightly blurred) |
| `Undead_Legion_Monsters_Lv1-8/` | Slime, Skeleton, Zombie, Demon, Death Knight × Lv1–8, plus a collection sheet | per-picture RGB slices of the sheet (795–870 wide, 231–615 tall) on a dark purple backdrop with a soft floor shadow |
| `Undead_Legion_Armored_Giant_Bosses_Transparent/` | Armored Giant Boss 1, 2, 3 | 1254×1254 RGBA, transparent |
| `Chest_Symbols_Pixel_Set/` | Green, Golden, Legendary Purple chest (drawn open, the gold one full of coins) | 1312×1199 RGBA |
| `Slot_Symbols_Pixel_Set/` | Soldier_Sword, Heavy_Shield, Knight_Horse_Head (the three soldier reel symbols) | 1312×1199 RGBA |
| `Undead_Legion_3x3_Maps/` | two full-screen mockups, Sunny Kingdom and Hellfire | 1672×941 RGB, UI and fighters baked in: a look to match, not assets |

## Decisions (the owner's)

1. Soldiers: one picture per type and level (9). No level indicator anywhere (already true since FX Part 1).
2. Monsters: the family is the tier: tier 1 Slime, 2 Skeleton, 3 Zombie, 4 Demon, 5 Death Knight. The five monsters of a tier
   (`config % 5` = 0..4) use Lv4, Lv5, Lv6, Lv7, Lv8. Lv1–3 are unused. Their names change to match.
3. Boss: the three Armored Giants replace the Undead Lord, one per boss tier (1, 2, 3). It is called **"Armored Giant"**
   everywhere a player or the admin reads it (battle labels and banners, the Boss fight dialog, paytable and rules, history,
   the admin page's labels). Code identifiers (`boss`, `lord`, `drawLord`, `bossHit`, rules keys) stay.
4. Chests: the pictures are used as they are (open). The chest flies, lands and sits as the picture; its "opening" becomes a
   glow and a bounce-pop, then the reward shows as today. No closed picture.
5. Reel symbols: Infantry, Heavy Armour and Knight use the three pictures; Crystal, Skull and Tombstone keep ours.
6. The maps are the look to match: Sunny Kingdom is the normal world, Hellfire the Feature world. Repainted in code, our layout
   kept. (Second plan, see Scope.)
7. Kept as they are (no new art): coffin and its lid, platform, cabinet crest, lever, Crystal / Skull / Tombstone.

## Scope: two plans

- **Art A (this design's first plan): the sprites.** Import tool, image sprites in the game, soldiers by level, monsters by tier
  and config, the three bosses, chests, three soldier symbols, sizes, names and strings. Shippable alone: the battle looks like
  the owner's characters on today's backgrounds.
- **Art B (second plan): backgrounds and cabinet** repainted to the two mockups (sky, castle, waterfall, forest and stone walk by
  day; red sky, blood moon, lava falls, skull-gate castle and crystals in the Feature world; the cabinet's surroundings). Written
  after Art A ships, from this design's decision 6.

Non-goals: Part 2 (spin, summon, line rule, nudge), Part 4 (reveal, Feature/Boss effects, big win), any engine, odds, RTP,
server or API change. Anti-goal: blurry, smeared or haloed sprites; a picture cropped or squashed so it no longer reads as the
owner's drawing.

## Approaches (the how: my call, as the owner talks outcomes)

1. **Committed small PNGs + a manifest (chosen).** A one-off Node tool, run by us, decodes each drop picture (in headless
   Chromium through Playwright, already a dev dependency: no new package), cuts the backdrop away, finds the picture's true pixel
   grid, and writes a crisp small PNG at that grid (e.g. a soldier around 30–40 px a side) to `src/art/`, plus
   `src/art/manifest.json` with each sprite's size, opaque column span, top row and feet row. The game imports the PNGs through
   Vite (hashed URLs), preloads them before the first battle frame, and draws them with smoothing off. Keeps the colours and
   detail of the owner's art; tiny files; reproducible.
2. Convert to our palette strings (≤ 16 colours) in `sprites.js`. Rejected: the pictures use far more than 16 colours; quantising
   loses their shading.
3. Ship the big pictures and scale them down at run time. Rejected: 1–2 MB each, smoothing makes them blurry, nearest-neighbour
   from a blurred source makes them noisy.

## Design (Art A)

**Import (`tools/import-art.mjs`, run by hand, output committed).** For each picture:
- Backdrop: transparent pictures keep their alpha (threshold it to 0/1). For the opaque ones, flood-fill from the border every
  pixel within a tolerance of the backdrop colour (sampled at the corners; for the monster slices also the soft floor shadow),
  so a dark outline inside the character is never eaten.
- Grid: estimate the block size from the run lengths of equal colour along rows and columns; downscale by taking each block's
  most common opaque colour (not the average: no blur). Trim to the opaque bounds, keep the feet on the bottom row. Where no
  consistent block size shows (blurred or uneven pictures, e.g. Knight Level 3, Demon Lv8), the fallback is the same
  most-common-colour downscale to a chosen pixel height, set per picture in the tool's override table; the contact sheet and
  the owner's look at the shots are the acceptance check.
- Output: `src/art/<name>.png` + its manifest entry. Names: `soldier-<type>-<level>`, `monster-<tier>-<lv>`, `boss-<tier>`,
  `chest-<kind>`, `sym-<type>`. The tool prints a contact sheet to the scratchpad for a look before committing.

**Sprites in the game.** `src/assets.js` stays the one map from roles to art; it gains the image sprites
(`soldiers[type][level-1]`, `monsters[tier-1][config%5]`, `boss[tier-1]`). `drawSprite` and the helpers that read a sprite's
size, columns and top (`spriteCols`, `spriteTop`, `rowSpans`, `artBox`, `hasSprite`) work the same for a palette sprite and an
image sprite, reading image sizes from the manifest, so scene code and its tests don't care which it is. The tint cache paints a
tinted silhouette from the image's alpha, as it does today. Until the images have loaded the scene draws nothing for them (the
first battle frame comes after the preload); tests use the manifest and a stand-in image.

**Facing.** The import tool has a small table, filled in by eye from the contact sheet, giving each picture's facing: `right`,
`left` or `front`. Soldiers are drawn facing right and monsters and giants facing left: a picture is mirrored only when it faces
the wrong way; a front-facing picture is never mirrored. The FX (dash, knock-back, claws) already go by the fighter's side of the
lane, not by its picture, so they need no change.

**Sizes (FX design decision 7).** An image sprite's pixel is its own, not the scene's art pixel: it is drawn at the exact scale
that gives its target device height (`target fighter heights × FIGHTER × L.s` ÷ its rows), with smoothing off. At phone pixel
ratios that is 2–5 device px per sprite pixel, so the ≤ 1 device px unevenness of a non-integer nearest-neighbour scale doesn't
show, and the levels' size steps are kept exactly. (My call, settling the builder check's question 1: whole multiples would make
Levels 1–3 the same size on small screens.) The helpers that report a sprite's box (`spriteCols`, `spriteTop`, `artBox`, …) take
that scale into account, so callers keep working in device px. Targets, in fighter heights (`FIGHTER` = 24 art px):
- soldiers: 1.0 for Level 1, 1.1 for Level 2, 1.2 for Level 3 (the Knight is wider; its height rules);
- monsters: by art level Lv4 1.00 → Lv8 1.32 (the spec's ×1.00–1.32), so the strongest config of a tier is the biggest;
- the giants: 2.6 fighter heights (spec), capped so they fit the window with their labels at every size; never below 2.0 (if
  2.0 doesn't fit, the lane grows rather than the giant shrinking further);
- chests 16 art px wide in the lane (as today), symbols filling today's reel cell.

Height is the rule. Width cap: a monster or giant wider than the room from the lane's middle to its right edge (the soldier's
half stays clear, and the chest's landing spot on platform 2 with it) is scaled down to fit that width. Flames, glow and wings
are part of the owner's drawing and are kept where they are opaque; translucent glow is thresholded at 50 % alpha.
The labels, the reach and dash maths, the bars, the chest landing spot, the hit boxes of FX Part 1 all read the drawn box, so
they follow the new sizes; the layout's head room (`labelsH`) grows if Level 3 / Lv8 need it.

**Names and strings.** `S.monsters = ['Slime', 'Skeleton', 'Zombie', 'Demon', 'Death Knight']`; a monster's line shows its art
level instead of `-n`: "Zombie Lv6 · 0.40×" (Lv = 4 + `config % 5`). Every player- and admin-facing "Undead Lord" / "Lord"
becomes "Armored Giant" / "Giant" (including the paytable, the rules text and the admin labels; the boss banner reads e.g.
"Armored Giant · 26,090 HP"). The FX spec's per-family effect colours keep working by tier (tier 5's purple claws and ripple now
belong to the Death Knight's purple flames).

**Chests.** The landed chest is the picture; the existing lid animation is replaced by a glow in the chest's colour and a
bounce-pop (scale 1 → 1.15 → 1 over the opening's first 30 %), then the popups and the gold roll as today.

**Checks.** Unit tests: the manifest covers every role (9 soldiers, 25 monsters, 3 giants, 3 chests, 3 symbols) and every entry's
size; `drawSprite` draws an image sprite with smoothing off at a whole multiple; sizes per level; names; the existing scene tests
pass on the new boxes. Browser: legion-test's shots at the three sizes (new art in normal play, Feature, a Boss fight per tier,
each chest), perf median ≤ 33 ms, e2e and admin pass. The owner looks at the shots.

**Renaming scope.** "Armored Giant" replaces "Undead Lord" in every string a player or the admin reads: `src/strings.js`
(battle, dialog, banners, paytable, rules, history), the admin page's labels (`src/admin-model.js`, `src/admin.js`), and the
README's prose. Server code has no player-facing boss text; its comments, identifiers, event names and rules keys stay.
Screenshots are regenerated by the browser checks and, as always, never committed.

**Shipping.** Art A goes to the test site when it's done, on today's backgrounds; it is a step, not the final look. No extra
contrast pass between the parts unless the owner asks after seeing it.

## Left to the builder

The exact tolerance and block-size estimate per picture (checked by eye on the contact sheet), the preload's wiring in
`main.js`, how the manifest is typed for `tsc`, and the multiples that best hit the size targets at each screen size.

## Risks

- Block-size estimation on blurred "fake pixel" pictures can be off by one: the contact sheet and the owner's look are the
  check; a per-picture override in the tool fixes it.
- The Lv8 monsters and the giants are big: at 320×568 they may crowd the labels; the size cap and the layout's head room cover it.
