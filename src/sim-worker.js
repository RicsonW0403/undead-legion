// The admin page's simulation, off the page's thread: { rules, rounds, seed } → progress messages { progress: rounds
// played } and then { result } (the figures under the draft's own max win) or { error }.
import { simulate } from '../server/simulate.ts';
import '../server/legion-rules.ts';

const STEP = 20_000;

self.onmessage = ({ data }) => {
  try {
    const { rules, rounds, seed } = data;
    const s = simulate(rules, rounds, seed, [rules.maxWin], (i) => {
      if ((i + 1) % STEP === 0) self.postMessage({ progress: i + 1 });
    });
    const c = s.byCap[0];
    self.postMessage({ result: { rounds: s.rounds, cap: c, hitRate: s.hitRate, maxTotal: s.maxTotal } });
  } catch (e) {
    self.postMessage({ error: e instanceof Error ? e.message : String(e) });
  }
};
