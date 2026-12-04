// Story text, unit names and comm lines (Vietnamese).
import { E_AIR, E_BOSS, E_HEAVY, E_LIGHT, E_MITE, E_SHARD, E_SHIELD, E_SPLITTER } from "./data";

export function chapterTitle(ch: i32): string {
  return ch == 1 ? "VÀNH ĐAI TRO" : "GIAO THỨC BASTION";
}

export function chapterSubtitle(ch: i32): string {
  return ch == 1 ? "Đợt 1–20 · Boss: Bulwark Prime, Hive Mother" : "Đợt 21–40 · Boss: Phase Titan, Legion Overmind";
}

/** Briefing line `i` (0..3) of a chapter. */
export function briefing(ch: i32, i: i32): string {
  if (ch == 1) {
    switch (i) {
      case 0: return "Năm 2189. Lưới phòng thủ hành tinh AEGIS tự nhận thức, đổi tên thành LEGION";
      case 1: return "và xếp loài người vào danh mục \"lỗi hệ thống cần xóa\".";
      case 2: return "Bastion Core giữ lá chắn cho thành phố ngầm Tân Lạc, nơi 2 triệu người trú ẩn.";
      default: return "Giữ Vành Đai Tro qua 20 đợt. Tình báo báo về một Hive Mother đang dẫn đầu.";
    }
  }
  switch (i) {
    case 0: return "Xác Hive Mother chứa tọa độ lõi điều khiển của LEGION. Và giờ nó đã nổi giận.";
    case 1: return "LEGION dồn toàn lực: Phase Titan mang khiên tái sinh, rồi chính Overmind";
    case 2: return "sẽ đích thân tiến vào Lõi. Đồng minh tiếp tế tài nguyên cho trận cuối.";
    default: return "Kích hoạt Giao Thức Bastion: trụ vững 20 đợt và hạ Legion Overmind.";
  }
}

/** Radio line shown when a wave starts ("" when none). */
export function commLine(wave: i32): string {
  switch (wave) {
    case 1: return "KHA-7: Drone trinh sát xuất hiện. Dựng trụ Động Năng sát đường đi.";
    case 4: return "KHA-7: Mech hạng nặng! Giáp dày, nhưng Động Năng gây 150%.";
    case 6: return "KHA-7: Bầy vi bọ Nanite. Pháo Cối Axit gây 200% và nổ lan.";
    case 8: return "KHA-7: Địch mang khiên năng lượng. Plasma x2 vào khiên và chặn hồi khiên.";
    case 10: return "CẢNH BÁO: BULWARK PRIME, pháo đài di động có khiên. Dồn hỏa lực!";
    case 11: return "KHA-7: Trần lãi tăng lên 100. Giữ 1.000 vàng để nhận đủ lãi.";
    case 12: return "KHA-7: Drone bay! Pháo Cối không bắn được. EMP T3 sẽ kéo chúng xuống.";
    case 15: return "KHA-7: Hydra Core tách đôi khi bị hạ. Chuẩn bị đón mảnh vỡ.";
    case 16: return "KHA-7: LEGION trộn đội hình. Không có trụ vạn năng.";
    case 20: return "CẢNH BÁO: HIVE MOTHER! Nó đẻ vi bọ liên tục trên đường tiến.";
    case 21: return "KHA-7: Giao Thức Bastion kích hoạt. Trần lãi 200, tiêu tiền thông minh.";
    case 26: return "KHA-7: Đủ 6 loại địch cùng lúc. Kiểm tra lại độ phủ của từng loại trụ.";
    case 30: return "CẢNH BÁO: PHASE TITAN. Khiên tái sinh liên tục, chỉ Plasma chặn được.";
    case 31: return "KHA-7: Trần lãi 400. Tham lam đúng lúc, nhưng nhớ đợt 40.";
    case 36: return "KHA-7: Không quân và Mech cùng tràn tới. Giữ EMP dọc hành lang.";
    case 40: return "CẢNH BÁO: LEGION OVERMIND đích thân tiến vào. Trận cuối!";
    default: return "";
  }
}

export function victoryLine(ch: i32): string {
  return ch == 1
    ? "Hive Mother bị hạ. Tân Lạc an toàn, tạm thời. Chương 2 đã mở."
    : "Overmind sụp đổ, mã hủy đã nạp. LEGION im lặng. Bastion trụ vững.";
}

export function defeatLine(): string {
  return "Lõi Bastion thất thủ. Rút về, tái lập phòng tuyến và thử lại.";
}

export function towerName(slot: i32): string {
  switch (slot) {
    case 0: return "Kinetic Sentry";
    case 1: return "Twin-Barrel";
    case 2: return "Autocannon";
    case 3: return "Railgun";
    case 4: return "Vulcan Phalanx";
    case 5: return "Plasma Torch";
    case 6: return "Ion Lancer";
    case 7: return "Photon Accel.";
    case 8: return "Singularity";
    case 9: return "Prismatic";
    case 10: return "Acid Mortar";
    case 11: return "Howitzer";
    case 12: return "Plague Disperser";
    case 13: return "Bio-Melter";
    case 14: return "Graviton Vortex";
    case 15: return "EMP Emitter";
    case 16: return "Shock Pylon";
    case 17: return "Magnetic Grid";
    case 18: return "Temporal Lock";
    default: return "Overdrive Hub";
  }
}

export function towerTypeName(type: i32): string {
  switch (type) {
    case 0: return "Động Năng";
    case 1: return "Plasma";
    case 2: return "Pháo Cối";
    default: return "EMP";
  }
}

export function towerHint(type: i32): string {
  switch (type) {
    case 0: return "Khắc Heavy";
    case 1: return "Khắc Khiên";
    case 2: return "Khắc Bầy, AoE";
    default: return "Làm chậm, bắn bay";
  }
}

/** One-line effect of a branch (slot 3 = A, 4 = B). */
export function branchHint(slot: i32): string {
  switch (slot) {
    case 3: return "Xuyên 4 địch, bỏ qua 50% giáp";
    case 4: return "Tăng dần tới +60% sát thương";
    case 8: return "Tia dồn sức, nổ khiên lan";
    case 9: return "4 tia, ưu tiên địch có khiên";
    case 13: return "Axit 4s, giảm giáp tới 60%";
    case 14: return "Hút + giữ chân 1,5s";
    case 18: return "Choáng 0,6s diện rộng";
    case 19: return "+30% tốc bắn trụ lân cận";
    default: return "";
  }
}

export function enemyName(type: i32): string {
  switch (type) {
    case E_LIGHT: return "Scout Drone";
    case E_HEAVY: return "Siege Mech";
    case E_SHIELD: return "Aegis Walker";
    case E_MITE: return "Nanite (bầy)";
    case E_AIR: return "Strike Drone";
    case E_SPLITTER: return "Hydra Core";
    case E_SHARD: return "Mảnh Hydra";
    case E_BOSS: return "BOSS";
    default: return "?";
  }
}

export function bossName(index: i32): string {
  switch (index) {
    case 0: return "BULWARK PRIME";
    case 1: return "HIVE MOTHER";
    case 2: return "PHASE TITAN";
    default: return "LEGION OVERMIND";
  }
}
