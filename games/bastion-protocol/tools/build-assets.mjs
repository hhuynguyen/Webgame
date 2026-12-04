// Cuts the painted source sheets (docs/bastion-protocol/art/src) into game sprites:
//   games/bastion-protocol/assets/*.png   sprite files (drawn at half their pixel size)
//   games/bastion-protocol/assembly/sprites.ts   generated asset ids and draw sizes
//   games/bastion-protocol/game.json      "assets" list
// Run from the repo root: node games/bastion-protocol/tools/build-assets.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const GAME_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.resolve(GAME_DIR, '../../docs/bastion-protocol/art/src');
const OUT = path.join(GAME_DIR, 'assets');
const SUPER = 2; // files are stored at 2x their on-canvas size
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.png') || f.endsWith('.jpg')) fs.unlinkSync(path.join(OUT, f));

/** @typedef {{ data: Buffer, width: number, height: number }} Raw */

/** @returns {Promise<Raw>} RGBA pixels with the background removed. */
async function loadSheet(file) {
  const { data, info } = await sharp(path.join(SRC, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const keyed = data[0] > 200 && data[1] < 60 && data[2] > 200 && data[3] > 250; // magenta chroma sheet
  for (let i = 0; i < data.length; i += 4) {
    let a = data[i + 3];
    if (keyed) {
      const r = data[i], g = data[i + 1], b = data[i + 2];
      const dist = Math.hypot(255 - r, g, 255 - b);
      a = Math.round(Math.max(0, Math.min(1, (dist - 70) / 90)) * 255);
      if (a < 255) {
        // despill: pull the magenta cast out of soft edges
        const m = Math.min(r, b);
        if (m > g) {
          data[i] = Math.max(g, r - (m - g) * 0.85);
          data[i + 2] = Math.max(g, b - (m - g) * 0.85);
        }
      }
    }
    data[i + 3] = a < 40 ? 0 : a;
  }
  return { data, width: info.width, height: info.height };
}

/** Bounding boxes of separate sprites, merged when closer than `gap` px, in reading order. */
function findSprites(img, gap, expected, rows) {
  const { data, width, height } = img;
  const seen = new Uint8Array(width * height);
  const boxes = [];
  const stack = [];
  for (let start = 0; start < width * height; start++) {
    if (seen[start] || data[start * 4 + 3] < 128) continue;
    let x0 = width, y0 = height, x1 = 0, y1 = 0, area = 0;
    stack.push(start);
    seen[start] = 1;
    while (stack.length) {
      const p = stack.pop();
      const x = p % width, y = (p - x) / width;
      area++;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
        const q = ny * width + nx;
        if (!seen[q] && data[q * 4 + 3] >= 128) { seen[q] = 1; stack.push(q); }
      }
    }
    if (area > 60) boxes.push({ x0, y0, x1, y1, area });
  }
  let merged = true;
  while (merged) {
    merged = false;
    for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length && !merged; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x0 - gap <= b.x1 && b.x0 - gap <= a.x1 && a.y0 - gap <= b.y1 && b.y0 - gap <= a.y1) {
        boxes[i] = { x0: Math.min(a.x0, b.x0), y0: Math.min(a.y0, b.y0), x1: Math.max(a.x1, b.x1), y1: Math.max(a.y1, b.y1), area: a.area + b.area };
        boxes.splice(j, 1);
        merged = true;
      }
    }
  }
  const big = boxes.filter((b) => b.area > 1500);
  if (big.length !== expected) throw new Error(`expected ${expected} sprites, found ${big.length}`);
  const rowH = height / rows;
  big.sort((a, b) => Math.floor((a.y0 + a.y1) / 2 / rowH) - Math.floor((b.y0 + b.y1) / 2 / rowH) || a.x0 - b.x0);
  return big;
}

/** Turret pivot: centre of the thick body, not of the barrel. */
function bodyPivot(img, box) {
  const thick = [];
  for (let x = box.x0; x <= box.x1; x++) {
    let n = 0;
    for (let y = box.y0; y <= box.y1; y++) if (img.data[(y * img.width + x) * 4 + 3] >= 128) n++;
    thick.push(n);
  }
  const max = Math.max(...thick);
  let sx = 0, sw = 0;
  thick.forEach((n, i) => { if (n >= max * 0.6) { sx += i * n; sw += n; } });
  return { px: box.x0 + sx / sw, py: (box.y0 + box.y1) / 2 };
}

/**
 * Writes a square sprite centred on (px, py) with half-extent `half` (source px),
 * scaled so it is `drawSize` canvas px on screen. Returns the draw size.
 */
async function writeSprite(img, box, px, py, half, drawSize, name) {
  const side = Math.ceil(half * 2);
  const left = Math.round(px - half), top = Math.round(py - half);
  const sq = Buffer.alloc(side * side * 4);
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const sx = left + x, sy = top + y;
    if (sx < box.x0 - 4 || sy < box.y0 - 4 || sx > box.x1 + 4 || sy > box.y1 + 4) continue;
    if (sx < 0 || sy < 0 || sx >= img.width || sy >= img.height) continue;
    img.data.copy(sq, (y * side + x) * 4, (sy * img.width + sx) * 4, (sy * img.width + sx) * 4 + 4);
  }
  const px2 = Math.max(4, Math.round(drawSize * SUPER));
  await sharp(sq, { raw: { width: side, height: side, channels: 4 } }).resize(px2, px2).png({ compressionLevel: 9, palette: false }).toFile(path.join(OUT, name + '.png'));
  return drawSize;
}

const halfOf = (box, px, py) => Math.max(px - box.x0, box.x1 - px, py - box.y0, box.y1 - py) + 6;

const assets = [];
const consts = [];
const add = (name, file, size) => {
  consts.push(`export const ${name}: i32 = ${assets.length};`);
  assets.push(`assets/${file}`);
  if (size !== undefined) consts.push(`export const ${name}_SIZE: f32 = ${size.toFixed(1)};`);
};

// --- turret heads: one shared scale so tiers keep their relative size ---
{
  const img = await loadSheet('turrets.png');
  const boxes = findSprites(img, 24, 20, 4);
  const pivots = boxes.map((b) => bodyPivot(img, b));
  const halves = boxes.map((b, i) => halfOf(b, pivots[i].px, pivots[i].py));
  const scale = 40 / Math.max(...halves); // largest head reaches 40 px from its pivot
  const sizes = [];
  for (let i = 0; i < boxes.length; i++) {
    const s = await writeSprite(img, boxes[i], pivots[i].px, pivots[i].py, halves[i], halves[i] * 2 * scale, `head-${i}`);
    sizes.push(s);
    add(`IMG_HEAD_${i}`, `head-${i}.png`);
  }
  consts.push(`/** Draw size of each turret head (slot = type * 5 + tier column). */`);
  consts.push(`export const HEAD_SIZE: StaticArray<f32> = [${sizes.map((s) => s.toFixed(1)).join(', ')}];`);
}
// --- turret mounts, one per tower type ---
{
  const img = await loadSheet('bases.png');
  const boxes = findSprites(img, 24, 4, 1);
  for (let i = 0; i < 4; i++) {
    const b = boxes[i];
    await writeSprite(img, b, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, halfOf(b, (b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2), 36, `base-${i}`);
    add(`IMG_BASE_${i}`, `base-${i}.png`);
  }
}
// --- creeps (E_LIGHT..E_SHARD) ---
{
  const img = await loadSheet('creeps2.png');
  const boxes = findSprites(img, 16, 7, 1);
  const draw = [24, 40, 32, 16, 30, 38, 22];
  const sizes = [];
  for (let i = 0; i < 7; i++) {
    const b = boxes[i];
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    sizes.push(await writeSprite(img, b, cx, cy, halfOf(b, cx, cy), draw[i], `creep-${i}`));
    add(`IMG_CREEP_${i}`, `creep-${i}.png`);
  }
  consts.push(`export const CREEP_SIZE: StaticArray<f32> = [${sizes.map((s) => s.toFixed(1)).join(', ')}];`);
}
// --- bosses (wave 10/20/30/40) ---
{
  const img = await loadSheet('bosses.png');
  const boxes = findSprites(img, 24, 4, 1);
  for (let i = 0; i < 4; i++) {
    const b = boxes[i];
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    await writeSprite(img, b, cx, cy, halfOf(b, cx, cy), 76, `boss-${i}`);
    add(`IMG_BOSS_${i}`, `boss-${i}.png`);
  }
  consts.push('export const BOSS_SIZE: f32 = 76;');
}
// --- cores, one per chapter ---
{
  const img = await loadSheet('cores2.png');
  const boxes = findSprites(img, 24, 2, 1);
  for (let i = 0; i < 2; i++) {
    const b = boxes[i];
    const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
    await writeSprite(img, b, cx, cy, halfOf(b, cx, cy), 150, `core-${i + 1}`);
    add(`IMG_CORE_${i + 1}`, `core-${i + 1}.png`);
  }
  consts.push('export const CORE_SIZE: f32 = 150;');
}
// --- floor tiles: 2x2 swatches (path ch1, pad ch1 / path ch2, pad ch2) ---
{
  const file = path.join(SRC, 'tiles.png');
  const meta = await sharp(file).metadata();
  const q = Math.floor(meta.width / 2);
  const inset = 8;
  const tile = 40 * SUPER;
  for (let ch = 1; ch <= 2; ch++) {
    const top = (ch - 1) * q + inset;
    const path_ = sharp(file).extract({ left: inset, top, width: q - inset * 2, height: q - inset * 2 }).resize(tile, tile);
    await path_.clone().png().toFile(path.join(OUT, `path-v-${ch}.png`));
    await path_.clone().rotate(90).png().toFile(path.join(OUT, `path-h-${ch}.png`));
    // junction tile: the stripe-free middle of the plate
    await sharp(file).extract({ left: Math.round(q * 0.3), top, width: Math.round(q * 0.4), height: q - inset * 2 }).resize(tile, tile, { fit: 'fill' }).png().toFile(path.join(OUT, `path-x-${ch}.png`));
    await sharp(file).extract({ left: q + inset, top, width: q - inset * 2, height: q - inset * 2 }).resize(tile, tile).png().toFile(path.join(OUT, `pad-${ch}.png`));
    add(`IMG_PATH_V_${ch}`, `path-v-${ch}.png`);
    add(`IMG_PATH_H_${ch}`, `path-h-${ch}.png`);
    add(`IMG_PATH_X_${ch}`, `path-x-${ch}.png`);
    add(`IMG_PAD_${ch}`, `pad-${ch}.png`);
  }
}
// --- ground backgrounds: one 1920x1080 painting, tiled 2x2 over the 3840x2160 map ---
for (let ch = 1; ch <= 2; ch++) {
  await sharp(path.join(SRC, `ground-ch${ch}.png`)).resize(1920, 1080, { fit: 'cover' }).modulate({ brightness: 0.8 }).jpeg({ quality: 82 }).toFile(path.join(OUT, `ground-${ch}.jpg`));
  add(`IMG_GROUND_${ch}`, `ground-${ch}.jpg`);
}

if (assets.length > 64) throw new Error(`too many assets: ${assets.length}`);
const ts = `// GENERATED by tools/build-assets.mjs — do not edit by hand.
// Image ids index game.json "assets"; sizes are on-canvas pixels.
${consts.join('\n')}
export const ASSET_COUNT: i32 = ${assets.length};
`;
fs.writeFileSync(path.join(GAME_DIR, 'assembly', 'sprites.ts'), ts);
const manifestPath = path.join(GAME_DIR, 'game.json');
const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
manifest.assets = assets;
fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + '\n');
const bytes = fs.readdirSync(OUT).reduce((s, f) => s + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`[bastion assets] ${assets.length} files, ${(bytes / 1024).toFixed(0)} KiB`);
