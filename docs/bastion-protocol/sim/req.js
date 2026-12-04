// minimal build value (sim-greedy, from scratch) needed to clear wave w with 0 leak
const S = require('./td_sim.js');
const { TOWERS } = S;
const [w, P = 1, margin = 1.0] = process.argv.slice(2).map(Number);
const sp = (() => { const s = []; for (let x = 4; x <= 34; x += 3) s.push(x); return s.concat(P === 1 ? [38, 41, 44, 47, 50, 53] : [39, 45, 51]); })();
const defOf = (type, tier, br) => TOWERS[type].tiers[tier < 3 ? tier : (br === 'A' ? 3 : 4)];
const test = S.buildWave(w, P, 'prop', margin);
let towers = [], value = 0;
for (let g = 0; g < 120; g++) {
  const r = S.simWave(towers, test, P);
  if (r.leakCore === 0) break;
  const used = new Set(towers.map(x => x.s));
  const free = sp.filter(s => !used.has(s)).sort((a, b) => Math.abs(a - 20) - Math.abs(b - 20));
  const acts = [];
  if (free.length) for (const t of Object.keys(TOWERS)) acts.push({ build: t, s: free[0], cost: TOWERS[t].tiers[0].cost });
  towers.forEach((x, i) => { if (x.tier >= 3) return; const nx = x.tier < 2 ? [[x.tier + 1, null]] : [[3, 'A'], [3, 'B']]; for (const [nt, br] of nx) { if (x.type === 'E' && br === 'B') continue; acts.push({ i, nt, br, cost: defOf(x.type, nt, br).cost }); } });
  let best = null, bs = -Infinity;
  for (const a of acts) {
    const t2 = towers.map(x => ({ ...x }));
    if (a.build) t2.push({ type: a.build, tier: 0, br: null, s: a.s, def: TOWERS[a.build].tiers[0] });
    else { const x = t2[a.i]; x.tier = a.nt; x.br = a.br; x.def = defOf(x.type, a.nt, a.br); }
    const r2 = S.simWave(t2, test, P);
    const eff = a.cost + (a.build ? 400 * used.size / sp.length : 0);
    const sc = (r.leakEHP - r2.leakEHP) / eff;
    if (sc > bs) { bs = sc; best = { a, t2 }; }
  }
  if (!best) break;
  towers = best.t2; value += best.a.cost;
}
const ok = S.simWave(towers, test, P).leakCore === 0;
console.log(JSON.stringify({ w, P, value, ok, build: towers.map(x => x.type + (x.tier + 1) + (x.br || '')).sort().join(' ') }));
