// Every word the player sees, in one place (English only).
export const S = {
  title: 'UNDEAD LEGION',
  balance: 'Balance',
  bet: 'Bet',
  win: 'Win',
  spin: 'Spin',
  auto: 'Auto',
  skip: 'Skip',
  speeds: ['1×', '2×', '4×'],
  soldiers: ['Footman', 'Armoured', 'Death Knight'],
  feature: 'Feature Spin',
  stage: (n) => `Stage ${n}`,
  sceneLabel: 'The reels and the battle lane',
};
Object.assign(S, {
  refunded: "This round couldn't be played. Your bet was returned.",
  won: (amount) => `You won ${amount}!`,
  bigWin: (amount) => `BIG WIN ${amount}!`,
  lost: 'The legion fell. No win.',
});
