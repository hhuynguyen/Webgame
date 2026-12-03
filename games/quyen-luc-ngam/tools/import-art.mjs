// One-off importer for the card/coin artwork: node tools/import-art.mjs <folder with the source jpgs>
// Writes web-sized assets into ../assets (cards as JPEG, coins as transparent PNG).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const SRC = process.argv[2];
if (!SRC) throw new Error('usage: node tools/import-art.mjs <source folder>');
const OUT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets');
fs.mkdirSync(OUT, { recursive: true });

const CARD_W = 360;
const CARD_H = 645;
const COIN_SIZE = 160;

const CARDS = {
  'duke.jpg': 'Creating_game_character_card_design_760ac7cf.jpg',
  'assassin.jpg': 'Assassin_character_game_card_design_5d426bdd.jpg',
  'captain.jpg': 'Creating_character_card_design_a5c8e38c.jpg',
  'ambassador.jpg': 'Character_card_design_with_text_660db858.jpg',
  'contessa.jpg': 'Creating_game_character_card_design_1b4bc201.jpg',
  'inquisitor.jpg': 'Creating_game_card_character_design_5e5becb4.jpg',
  'back.jpg': 'Coup_boardgame_card_back_design_13ba7b42.jpg',
};

const COINS = {
  'coin.png': 'Metal_coin_design_for_game_37d53974.jpg',
  'coin-eagle.png': 'Thiết_kế_đồng_xu_board_55152baf.jpg',
};

for (const [out, src] of Object.entries(CARDS)) {
  await sharp(path.join(SRC, src))
    .resize(CARD_W, CARD_H, { fit: 'cover' })
    .jpeg({ quality: 82, mozjpeg: true })
    .toFile(path.join(OUT, out));
}

// The coin sits centered on a grey backdrop: crop it and cut a circular alpha mask.
const mask = Buffer.from(
  `<svg width="${COIN_SIZE}" height="${COIN_SIZE}"><circle cx="${COIN_SIZE / 2}" cy="${COIN_SIZE / 2}" r="${COIN_SIZE / 2 - 1}" fill="#fff"/></svg>`,
);
for (const [out, src] of Object.entries(COINS)) {
  await sharp(path.join(SRC, src))
    .extract({ left: 42, top: 346, width: 684, height: 684 })
    .resize(COIN_SIZE, COIN_SIZE)
    .composite([{ input: mask, blend: 'dest-in' }])
    .png({ compressionLevel: 9 })
    .toFile(path.join(OUT, out));
}

for (const file of fs.readdirSync(OUT)) {
  console.log(file, fs.statSync(path.join(OUT, file)).size, 'bytes');
}
