// Compiles every games/<id>/game.wat into games/<id>/game.wasm.
// Games written in Rust/C/AssemblyScript can skip this and ship game.wasm directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import wabtInit from 'wabt';

const GAMES_DIR = path.dirname(fileURLToPath(import.meta.url));
const wabt = await wabtInit();

let built = 0;
for (const entry of fs.readdirSync(GAMES_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === 'node_modules') continue;
  const watFile = path.join(GAMES_DIR, entry.name, 'game.wat');
  if (!fs.existsSync(watFile)) continue;

  const module = wabt.parseWat(watFile, fs.readFileSync(watFile, 'utf8'));
  try {
    module.validate();
    const { buffer } = module.toBinary({});
    fs.writeFileSync(path.join(GAMES_DIR, entry.name, 'game.wasm'), buffer);
    console.log(`[games] ${entry.name}/game.wasm (${buffer.length} bytes)`);
    built++;
  } finally {
    module.destroy();
  }
}
console.log(`[games] built ${built} module(s)`);
