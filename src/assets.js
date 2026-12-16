// The asset manifest: the only place that maps game roles to art, so real art can replace the sprites later.
const TYPES = ['infantry', 'heavyArmour', 'knight'];
export const ASSETS = {
  soldiers: TYPES.map(t => [1, 2, 3].map(level => `soldier-${t}-${level}`)), // [type 0..2][level 1..3]: the owner's pictures
  // [tier 1..5][config % 5 = 0..4]: Slime, Skeleton, Zombie, Demon, Death Knight at Lv4..Lv8, the same in both modes
  monsters: [1, 2, 3, 4, 5].map(tier => [4, 5, 6, 7, 8].map(lv => `monster-${tier}-${lv}`)),
  boss: ['boss-1', 'boss-2', 'boss-3'], // [tier 1..3]: the owner's Armored Giants
  coffin: 'coffin',
  // SYMBOLS order: the owner's pictures of the three soldiers' symbols, then the violet feature orb and, for both blanks
  // (skull and tombstone, which pay and summon nothing), one recessed charcoal X
  symbols: ['sym-infantry', 'sym-heavyArmour', 'sym-knight', 'symCrystal', 'symBlank', 'symBlank'],
  chests: { heal: 'chest-heal', gold: 'chest-gold', feature: 'chest-feature' }, // the original symbols, animated during reward beats
  platform: 'platform',
};

// Monster configurations cycle through the five in-game levels, 4 through 8.
export const stepOf = m => (Number.isInteger(m?.config) ? ((m.config % 5) + 5) % 5 : 0);
export function horseRoars(monster) {
  return monster?.tier === 5 && [1, 2, 3].includes(stepOf(monster));
}
