const S = require('./td_sim.js');
const [P, mode, strat, sc] = process.argv.slice(2); S.CFG.hpScale = +sc;
const res = [];
for (const spotTax of [30, 80, 150]) for (const center of [14, 20, 26]) {
  const log = S.play(+P, mode, strat, { spotTax, center });
  const d = log.find(l => l.dead); const rows = log.filter(l => !l.dead); const last = rows[rows.length - 1];
  res.push({ win: !d, wave: d ? d.dead : 41, core: d ? 0 : last.coreHP, cap: rows.filter(l => l.interest >= S.CFG.cap(l.w)).length });
}
const wins = res.filter(r => r.win).length;
const waves = res.map(r => r.wave).sort((a, b) => a - b);
console.log(`P${P} ${mode} ${strat} x${sc}: wins ${wins}/9, deathWave median ${waves[4] > 40 ? 'none' : 'W' + waves[4]}, worst W${waves[0]}, best-core ${Math.max(...res.map(r => r.core))}, capWaves median ${res.map(r => r.cap).sort((a, b) => a - b)[4]}`);
