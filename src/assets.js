// The asset manifest: the only place that maps game roles to art, so real art can replace the sprites later.
export const ASSETS = {
  soldiers: ['footman', 'armoured', 'deathKnight'], // type 0..2
  beasts: ['slime', 'wolf', 'boar', 'treant', 'bear'], // normal tiers 1..5
  demons: ['imp', 'hellhound', 'fiend', 'wraith', 'pitLord'], // Feature Spin tiers 1..5
  symbols: ['symFootman', 'symArmoured', 'symDeathKnight', 'symPortal', 'symSkull', 'symTombstone'], // SYMBOLS order
  chests: { heal: 'chestGreen', gold: 'chestGold', feature: 'chestPurple' },
  platform: 'platform',
};
