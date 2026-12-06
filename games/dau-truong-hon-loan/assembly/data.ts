// Data tables: heroes, abilities, augments ("Lõi"). All gameplay numbers live here.

// ---------- Hero base stats (stride HS_STRIDE) ----------
export const HS_HP: i32 = 0;
export const HS_HPL: i32 = 1;
export const HS_POW: i32 = 2;
export const HS_POWL: i32 = 3;
export const HS_ARM: i32 = 4;
export const HS_ARML: i32 = 5;
export const HS_RANGE: i32 = 6;
export const HS_ATKCD: i32 = 7;
export const HS_SPEED: i32 = 8;
export const HS_RADIUS: i32 = 9;
export const HS_RANGED: i32 = 10;
export const HS_PSPEED: i32 = 11;
export const HS_STRIDE: i32 = 12;

// hp, hp/lvl, power, power/lvl, armor, armor/lvl, range, attack cd, speed, radius, ranged, projectile speed
export const HERO_STATS: StaticArray<f32> = [
  640, 95, 58, 4.5, 30, 3, 75, 0.85, 170, 22, 0, 0,     // 0 Kiếm Vương
  520, 80, 52, 5, 18, 2.5, 420, 1.0, 152, 20, 1, 800,   // 1 Hỏa Pháp Sư
  540, 85, 60, 5.5, 20, 2.5, 480, 0.75, 160, 20, 1, 1000, // 2 Xạ Thủ Gió
  780, 115, 48, 3.5, 40, 4, 80, 1.1, 155, 26, 0, 0,     // 3 Hộ Vệ Đá
  540, 85, 46, 4, 22, 2.5, 450, 1.0, 155, 20, 1, 850,   // 4 Linh Mục Ánh Sáng
  560, 85, 64, 5.5, 24, 2.5, 72, 0.7, 178, 20, 0, 0,    // 5 Sát Thủ Bóng Đêm
  540, 82, 50, 5, 20, 2.5, 430, 1.0, 152, 20, 1, 850,   // 6 Băng Nữ
  560, 85, 56, 5, 20, 2.5, 520, 1.15, 148, 21, 1, 900,  // 7 Pháo Thủ
];

export const HERO_COLOR: StaticArray<i32> = [0xf5c542, 0xff6a2a, 0x6ef0a0, 0xb08a64, 0xfff2a8, 0x9b5cff, 0x7fd8ff, 0xff9f40];

export const HERO_NAME: StaticArray<string> = [
  "Kiếm Vương", "Hỏa Pháp Sư", "Xạ Thủ Gió", "Hộ Vệ Đá",
  "Linh Mục Ánh Sáng", "Sát Thủ Bóng Đêm", "Băng Nữ", "Pháo Thủ",
];
export const HERO_ROLE: StaticArray<string> = [
  "Đấu sĩ", "Pháp sư", "Xạ thủ", "Đỡ đòn", "Hỗ trợ", "Sát thủ", "Pháp sư", "Xạ thủ",
];
export const HERO_BLURB: StaticArray<string> = [
  "Lướt chém, khiên thép, xoáy kiếm; chiêu cuối đập đất làm choáng.",
  "Cầu lửa nổ lan, vùng lửa, dịch chuyển; chiêu cuối gọi thiên thạch.",
  "Tên xuyên thấu, cuồng phong tăng tốc, lộn né; chiêu cuối mưa tên.",
  "Đá choáng, khiên che cả đội, rung chấn; chiêu cuối húc lao choáng.",
  "Tia sáng làm chậm, hồi máu đồng đội, khiên thánh; chiêu cuối đại hồi phục.",
  "Phi dao, lướt bóng, ẩn tốc; chiêu cuối kết liễu kẻ yếu máu.",
  "Băng tiễn làm chậm, trói băng, giáp băng; chiêu cuối bão tuyết.",
  "Đạn nổ, pháo kích, lùi né; chiêu cuối đại pháo xuyên bản đồ.",
];

// ---------- Abilities (4 per hero, stride AB_STRIDE) ----------
export const K_PROJ: i32 = 1;   // skillshot projectile(s)
export const K_DASH: i32 = 2;   // dash / blink toward aim
export const K_ZONE: i32 = 3;   // delayed area at aim point
export const K_NOVA: i32 = 4;   // instant area around self
export const K_SHIELD: i32 = 5; // shield self (+allies)
export const K_HEAL: i32 = 6;   // heal self + allies (+speed)
export const K_BUFF: i32 = 7;   // attack/move speed buff

export const F_PIERCE: i32 = 1;
export const F_EXECUTE: i32 = 2;
export const F_ALLIES: i32 = 4;
export const F_BLINK: i32 = 8;

export const AB_KIND: i32 = 0;
export const AB_CD: i32 = 1;
export const AB_DMG: i32 = 2;
export const AB_RATIO: i32 = 3;
export const AB_RANGE: i32 = 4;
export const AB_RADIUS: i32 = 5;
export const AB_AREA: i32 = 6;
export const AB_SPEED: i32 = 7;
export const AB_DELAY: i32 = 8;
export const AB_STUN: i32 = 9;
export const AB_SLOW: i32 = 10;
export const AB_SLOWT: i32 = 11;
export const AB_COUNT: i32 = 12;
export const AB_FLAGS: i32 = 13;
export const AB_VAL: i32 = 14;
export const AB_VAL2: i32 = 15;
export const AB_DUR: i32 = 16;
export const AB_STRIDE: i32 = 17;

// kind, cd, dmg, ratio, range, radius, area, speed, delay, stun, slow, slowT, count, flags, val, val2, dur
export const ABILITIES: StaticArray<f32> = [
  // 0 Kiếm Vương
  2, 7, 70, 0.9, 280, 44, 0, 1200, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  5, 12, 0, 1.2, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 90, 0, 3,
  4, 8, 60, 0.8, 0, 150, 0, 0, 0, 0, 0.3, 1.5, 1, 0, 0, 0, 0,
  4, 55, 160, 1.6, 0, 230, 0, 0, 0, 1.2, 0, 0, 1, 0, 0, 0, 0,
  // 1 Hỏa Pháp Sư
  1, 4, 85, 1.0, 800, 22, 70, 760, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  3, 9, 100, 1.1, 700, 130, 0, 0, 0.7, 0, 0.4, 1.5, 1, 0, 0, 0, 0,
  2, 14, 0, 0, 300, 0, 0, 0, 0, 0, 0, 0, 1, 8, 0, 0, 0,
  3, 60, 280, 2.2, 900, 220, 0, 0, 1.1, 0.8, 0, 0, 1, 0, 0, 0, 0,
  // 2 Xạ Thủ Gió
  1, 6, 80, 1.1, 950, 20, 0, 1300, 0, 0, 0, 0, 1, 1, 0, 0, 0,
  7, 13, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0.7, 0.25, 4,
  2, 9, 0, 0, 230, 0, 0, 1000, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  1, 50, 120, 1.0, 900, 24, 0, 1100, 0, 0, 0.4, 1.5, 5, 0, 0, 0, 0,
  // 3 Hộ Vệ Đá
  1, 9, 70, 0.6, 650, 28, 0, 900, 0, 1.0, 0, 0, 1, 0, 0, 0, 0,
  5, 14, 0, 2.0, 0, 260, 0, 0, 0, 0, 0, 0, 1, 4, 140, 0, 4,
  4, 8, 50, 0.6, 0, 200, 0, 0, 0, 0, 0.5, 2, 1, 0, 0, 0, 0,
  2, 55, 150, 1.0, 520, 50, 170, 1100, 0, 1.5, 0, 0, 1, 0, 0, 0, 0,
  // 4 Linh Mục Ánh Sáng
  1, 6, 75, 0.9, 750, 24, 0, 850, 0, 0, 0.35, 2, 1, 0, 0, 0, 0,
  6, 11, 0, 1.4, 0, 320, 0, 0, 0, 0, 0, 0, 1, 0, 90, 0, 0,
  5, 12, 0, 1.3, 0, 320, 0, 0, 0, 0, 0, 0, 1, 4, 100, 0, 3,
  6, 60, 0, 2.5, 0, 450, 0, 0, 0, 0, 0, 0, 1, 0, 250, 0.3, 3,
  // 5 Sát Thủ Bóng Đêm
  1, 5, 90, 1.1, 550, 20, 0, 1400, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  2, 8, 80, 1.0, 320, 46, 0, 1500, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  7, 12, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0.5, 0.4, 3,
  4, 45, 200, 1.8, 0, 160, 0, 0, 0, 0, 0, 0, 1, 2, 0, 0, 0,
  // 6 Băng Nữ
  1, 5, 80, 0.95, 820, 26, 0, 900, 0, 0, 0.5, 2, 1, 0, 0, 0, 0,
  3, 11, 70, 0.7, 650, 120, 0, 0, 0.5, 1.2, 0, 0, 1, 0, 0, 0, 0,
  5, 13, 0, 1.6, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 120, 0, 3,
  4, 55, 180, 1.6, 0, 300, 0, 0, 0, 0, 0.6, 3, 1, 0, 0, 0, 0,
  // 7 Pháo Thủ
  1, 6, 90, 1.0, 850, 24, 110, 700, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  3, 10, 110, 1.0, 750, 140, 0, 0, 0.9, 0, 0.3, 1, 1, 0, 0, 0, 0,
  2, 10, 40, 0.5, 260, 40, 0, 1000, 0, 0, 0, 0, 1, 0, 0, 0, 0,
  1, 60, 300, 2.0, 2000, 40, 160, 1500, 0, 0, 0, 0, 1, 0, 0, 0, 0,
];

export const ABILITY_NAME: StaticArray<string> = [
  "Lướt Kiếm", "Khiên Thép", "Xoáy Kiếm", "Địa Chấn",
  "Cầu Lửa", "Vùng Lửa", "Dịch Chuyển", "Thiên Thạch",
  "Tên Xuyên", "Cuồng Phong", "Lộn Né", "Mưa Tên",
  "Đá Tảng", "Khiên Đá", "Rung Chấn", "Húc Lao",
  "Tia Sáng", "Hồi Phục", "Khiên Thánh", "Đại Hồi Phục",
  "Phi Dao", "Lướt Bóng", "Ẩn Tốc", "Kết Liễu",
  "Băng Tiễn", "Trói Băng", "Giáp Băng", "Bão Tuyết",
  "Đạn Nổ", "Pháo Kích", "Lùi Né", "Đại Pháo",
];

/** Reads one ability field. */
export function ab(hero: i32, slot: i32, field: i32): f32 {
  return ABILITIES[(hero * 4 + slot) * AB_STRIDE + field];
}

/** Reads one hero stat. */
export function hs(hero: i32, field: i32): f32 {
  return HERO_STATS[hero * HS_STRIDE + field];
}

// ---------- Augments ("Lõi") ----------
export const RAR_SILVER: i32 = 0;
export const RAR_GOLD: i32 = 1;
export const RAR_PRISM: i32 = 2;
export const RARITY_COLOR: StaticArray<i32> = [0xc8d0dc, 0xffc94a, 0xe07cff];
export const RARITY_NAME: StaticArray<string> = ["Bạc", "Vàng", "Lăng Kính"];
/** Rarity offered at pick 0..3 (levels 1, 5, 9, 13). */
export const PICK_RARITY: StaticArray<i32> = [1, 0, 2, 1];
export const PICK_LEVEL: StaticArray<i32> = [1, 5, 9, 13];
export const REROLLS_PER_GAME: i32 = 2;

export const A_POWER: i32 = 0;
export const A_ARMOR: i32 = 1;
export const A_SWIFT: i32 = 2;
export const A_QUICK: i32 = 3;
export const A_THICK: i32 = 4;
export const A_REGEN: i32 = 5;
export const A_CALM: i32 = 6;
export const A_VAMP: i32 = 7;
export const A_HASTE: i32 = 8;
export const A_THUNDER: i32 = 9;
export const A_SPELLSHIELD: i32 = 10;
export const A_EXECUTE: i32 = 11;
export const A_GLASS: i32 = 12;
export const A_THORNS: i32 = 13;
export const A_GUARDIAN: i32 = 14;
export const A_GIANT: i32 = 15;
export const A_FIRE: i32 = 16;
export const A_MULTI: i32 = 17;
export const A_ULT: i32 = 18;
export const A_ECHO: i32 = 19;
export const A_STORM: i32 = 20;
export const N_AUGS: i32 = 21;

export const AUG_RARITY: StaticArray<i32> = [0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2, 2];
/** Bot preference (higher = better). */
export const AUG_BOT_SCORE: StaticArray<i32> = [6, 5, 4, 5, 7, 4, 5, 8, 7, 6, 6, 6, 7, 5, 9, 9, 8, 7, 7, 6, 8];

export const AUG_NAME: StaticArray<string> = [
  "Cường Lực", "Da Thép", "Bước Gió", "Tay Nhanh", "Máu Dày", "Hồi Sinh Lực", "Tâm Tĩnh",
  "Ma Cà Rồng", "Thời Gian Gấp", "Sấm Ba Nhịp", "Khiên Phép", "Đao Phủ", "Pháo Thủy Tinh", "Gai Nhọn",
  "Thần Hộ Mệnh", "Khổng Lồ", "Vòng Lửa", "Đa Đạn", "Tối Thượng Vô Tận", "Tiếng Vọng", "Bão Tốc",
];
export const AUG_DESC1: StaticArray<string> = [
  "+15% sức mạnh", "+25 giáp", "+12% tốc chạy", "+25% tốc đánh", "+300 máu tối đa", "Hồi 1,5% máu", "-15% hồi chiêu",
  "Hút 15% máu từ", "-30% hồi chiêu", "Mỗi đòn đánh thứ 3", "Dùng kỹ năng nhận", "+35% sát thương lên", "+40% sức mạnh", "Phản 25% sát thương",
  "Khi nhận đòn chí mạng:", "+600 máu, +15% sức", "Đốt kẻ địch quanh mình", "Kỹ năng phóng đạn", "-60% hồi chiêu", "Kỹ năng Space tự", "+30% tốc chạy",
];
export const AUG_DESC2: StaticArray<string> = [
  "", "", "", "", "", "mỗi giây", "mọi kỹ năng",
  "mọi sát thương gây ra", "mọi kỹ năng", "phóng sét lan 3 mục tiêu", "khiên (4 giây/lần)", "kẻ địch dưới 40% máu", "nhưng -20% máu tối đa", "nhận từ tướng địch",
  "bất tử 2s + hồi 35% máu", "mạnh, to gấp rưỡi", "mỗi giây", "bắn thêm 2 viên", "chiêu cuối (X)", "lặp lại sau 0,5 giây", "+40% tốc đánh",
];
