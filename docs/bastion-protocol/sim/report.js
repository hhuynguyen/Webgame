const S = require('./td_sim.js');
const { CFG, ARCH, BOSS, COMP } = S;
const names = { L: 'Light', H: 'Heavy', S: 'Shield', M: 'Swarm(pack5)', A: 'Air', X: 'Splitter' };
let out = '| W | BaseHP | Slots | Thành phần (số con, 1P) | Bounty/slot | Σ Bounty | ClearBonus | Cap | EHP sóng (1P) |\n|---|---|---|---|---|---|---|---|---|\n';
for (let w = 1; w <= 40; w++) {
  const wave = S.buildWave(w, 1, 'prop');
  const cnt = {}; for (const s of wave.spawns) { const k = s.e.k; cnt[k] = (cnt[k] || 0) + 1; }
  const parts = Object.entries(cnt).map(([k, n]) => k === 'B' ? `**BOSS ${BOSS[w].name}**` : k === 'M' ? `${n / 5}×Swarm(5)` : `${n} ${names[k]}`).join(', ');
  const ehp = wave.spawns.reduce((a, s) => a + s.e.hp + s.e.sh + (s.e.split ? s.e.split * s.e.splitHP : 0), 0);
  const tb = wave.spawns.reduce((a, s) => a + s.e.bounty + (s.e.split ? s.e.split * s.e.splitB : 0), 0);
  out += `| ${w} | ${CFG.baseHP(w)} | ${CFG.slots(w)} | ${parts} | ${(CFG.waveBounty(w) / CFG.slots(w)).toFixed(1)} | ${tb} | ${CFG.clearBonus(w)} | ${CFG.cap(w)} | ${Math.round(ehp)} |\n`;
}
console.log(out);
// trajectories
for (const P of [1, 4]) {
  S.CFG.hpScale = 1;
  const log = S.play(P, 'prop', 'bank');
  let t = `\n### Quỹ đạo bot P=${P}\n| W | Chi | Bounty(+assist) | Lãi | Clear | Gold cuối | Giá trị trụ | Leak | Core |\n|---|---|---|---|---|---|---|---|---|\n`;
  for (const l of log) if (!l.dead && (l.w % 5 === 0 || l.w <= 2 || l.leak > 0)) t += `| ${l.w} | ${l.spent} | ${l.bounty} | ${l.interest} | ${l.clear} | ${l.gold} | ${l.value} | ${Math.round(l.leak)} | ${l.coreHP} |\n`;
  t += `\nBuild W40: ${log[log.length - 1].build}\n`;
  console.log(t);
}
