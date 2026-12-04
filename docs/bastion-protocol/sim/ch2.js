const S = require('./td_sim.js');
const [P, mode, gold, sw = 21, ew = 40] = process.argv.slice(2);
let wins = 0; const deaths = [];
for (const spotTax of [30, 80, 150]) for (const center of [14, 20, 26]) {
  const log = S.play(+P, mode, 'bank', { spotTax, center, startWave: +sw, endWave: +ew, startGold: +gold });
  const d = log.find(l => l.dead); if (!d) wins++; else deaths.push(d.dead);
}
console.log(`P${P} ${mode} W${sw}-${ew} gold=${gold}: wins ${wins}/9 deaths[${deaths.join(',')}]`);
