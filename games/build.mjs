// Builds every game plugin into games/<id>/game.wasm:
//   games/<id>/assembly/index.ts  -> AssemblyScript (asc)
//   games/<id>/game.wat           -> WebAssembly Text (wabt)
// Games written in Rust/C can skip both and ship game.wasm directly.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import asc from 'assemblyscript/asc';
import wabtInit from 'wabt';

const GAMES_DIR = path.dirname(fileURLToPath(import.meta.url));
const wabt = await wabtInit();

async function buildAssemblyScript(dir, entry) {
  const out = path.join(dir, 'game.wasm');
  const { error, stderr } = await asc.main([
    entry,
    '--outFile', out,
    '--runtime', 'stub', // no GC: games must allocate only at init
    '--optimizeLevel', '3',
    '--shrinkLevel', '1',
    '--noAssert',
  ]);
  if (error) {
    console.error(stderr.toString());
    throw new Error(`asc failed for ${entry}: ${error.message}`);
  }
  return fs.statSync(out).size;
}

function buildWat(dir, watFile) {
  const module = wabt.parseWat(watFile, fs.readFileSync(watFile, 'utf8'));
  try {
    module.validate();
    const { buffer } = module.toBinary({});
    fs.writeFileSync(path.join(dir, 'game.wasm'), buffer);
    return buffer.length;
  } finally {
    module.destroy();
  }
}

let built = 0;
for (const entry of fs.readdirSync(GAMES_DIR, { withFileTypes: true })) {
  if (!entry.isDirectory() || entry.name === 'node_modules') continue;
  const dir = path.join(GAMES_DIR, entry.name);
  const asEntry = path.join(dir, 'assembly', 'index.ts');
  const watFile = path.join(dir, 'game.wat');

  let size;
  if (fs.existsSync(asEntry)) size = await buildAssemblyScript(dir, asEntry);
  else if (fs.existsSync(watFile)) size = buildWat(dir, watFile);
  else continue;

  console.log(`[games] ${entry.name}/game.wasm (${size} bytes)`);
  built++;
}
console.log(`[games] built ${built} module(s)`);
