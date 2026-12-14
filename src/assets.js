// The asset manifest: the only place that maps game roles to art, so real art can replace the sprites later.
export const ASSETS = {
  soldiers: ['infantry', 'heavyArmour', 'knight'], // type 0..2
  monsters: ['skeletonSoldier', 'rottingCorpse', 'ghoul', 'deathKnight', 'lichKing'], // tiers 1..5, the same in both modes
  boss: 'undeadLord',
  coffin: 'coffin',
  symbols: ['symInfantry', 'symHeavyArmour', 'symKnight', 'symCrystal', 'symSkull', 'symTombstone'], // SYMBOLS order
  chests: { heal: 'chestGreen', gold: 'chestGold', feature: 'chestPurple' },
  platform: 'platform',
};
