# BASTION PROTOCOL — DATA SHEET CÂN BẰNG (v0.1, bản nháp)

> Tài liệu đi kèm GDD `sci_fi_hardcore_fixed_path_tower_defense_gdd.md`. Phạm vi: chỉ số trụ, danh mục quái, đặc tả 40 wave, kinh tế, co giãn 1–4 người chơi.
> Mọi con số được kiểm bằng mô phỏng `td_sim.js` (Node, xem mục 8). **Phần lớn con số là suy luận thiết kế + tinh chỉnh bằng mô phỏng, không phải lấy trực tiếp từ game khác.** Mục 1 ghi rõ cái nào có nguồn.

---

## 0. Tóm tắt kết luận

1. **Plasma T4A (1.200 DPS) phá vỡ ma trận khắc chế.** Kể cả khi đánh Heavy (75%), nó vẫn vượt mọi trụ Kinetic. Đề xuất hạ xuống **550 DPS gốc** (tối đa 825 khi tăng dần), giá giữ nguyên.
2. **Tầm bắn tính bằng px quá lớn so với khung hình của hub.** Các game trong repo dùng khung **1280×720** (`games/*/game.json`). Railgun 900px phủ 70% chiều ngang. Đề xuất đổi sang đơn vị **ô lưới 40px** (lưới 32×18). Tầm bắn nằm trong khoảng 2,5–6 ô.
3. **Công thức co giãn của GDD quá nặng ở 4P.** Mỗi lane là riêng, nhưng tải trên một lane tăng **×3,04** (số lượng ×1,6, HP ×1,9). Mô phỏng: **thua 0/9** ở 4P. Đề xuất: Count +10% mỗi người, HP +15% mỗi người (tải ×1,69 ở 4P), Boss HP +5% mỗi người.
4. **EMP T1 sóng tròn 20 sát thương lên mọi quái trong tầm là quá mạnh.** Bot mô phỏng chỉ xây spam EMP T1. Đề xuất hạ xuống 8. Temporal Lock (choáng 1,2s mỗi 2s, 60% thời gian) có thể khóa cứng quái vĩnh viễn. Đề xuất 0,6s mỗi 2,5s, kèm miễn nhiễm 2s và Boss miễn choáng.
5. **Railgun xuyên toàn bộ quái thắng áp đảo trong mô phỏng.** Đề xuất giới hạn xuyên 4 mục tiêu, giảm 25% sát thương sau mỗi mục tiêu, tầm 5 ô.
6. **Đường cong HP: `BaseHP(W) = 60 + 2W² + 0,03W³`.** Thu nhập mỗi wave tăng gần tuyến tính, nên tổng vàng tăng theo ~W². HP cần tăng theo cùng nhịp. Đường cong mũ thuần (1,085–1,105) sai ở cả hai đầu: quá dễ ở W15–29 (bot ôm 5.000+ vàng không cần tiêu) và quá khó ở W40.
7. **Kinh tế:** vàng khởi đầu **400**, `ClearBonus(W) = 40 + 5W`, quỹ bounty mỗi wave (1 lane) = `24 + 9W`. Giữ nguyên lãi 10% và các mức trần của GDD. Từ W31, lãi chiếm ~40% thu nhập mỗi wave, đúng trụ cột "Greed vs Safety".
8. **Kết quả mô phỏng (9 biến thể bot cho mỗi cấu hình):**
   - Chiến thuật "giữ đủ ngưỡng lãi rồi chi vừa đủ" thắng 7–9/9 ở 1P–4P.
   - "Tiêu sạch mỗi wave" thua 0–1/9, chết quanh W20–23. Lãi suất là yếu tố quyết định.
   - Tăng HP thêm 15% thì còn 5–6/9. Biên an toàn cho người chơi giỏi khoảng 15%.

---

## 1. Nguồn tham khảo và mức độ tin cậy

| Nguồn | Lấy được gì | Dùng vào đâu |
|---|---|---|
| Kingdom Rush 6 (wikily.gg, trang *Damage and Armor*) | Sát thương nhận = sát thương × (1 − giáp%). Sát thương nổ chỉ tính **một nửa giáp**. Giảm giáp trừ theo điểm %, cộng dồn, **không xuống dưới 0**. Bách khoa KR6 chia giáp thành Low 1–30%, Medium 31–75%, High 76–99%. | Giới hạn trần cho Armor Melt. Chọn giá trị giáp Heavy 30–80 (công thức GDD A/(A+100) ⇒ giảm 23–44%, tương đương dải Low–Medium của KR). |
| Legion TD 2 (legiontd2.wiki.gg, *Attack & Defense Types*) | Hệ số khắc chế chỉ nằm trong **75%–125%** (vd Pierce +20% vs Swift, −20% vs Fortified). Immaterial nhận sát thương như nhau từ mọi loại đòn. | So sánh: ma trận GDD (25%–200%, chênh tới 8 lần) cứng hơn LTD2 rất nhiều. Đây là chủ ý (trụ cột "Hard Counter"), nhưng buộc mỗi wave phải lộ trước thành phần quái. Xem mục 9. |
| Defense Grid: The Awakening (Wikipedia, Giant Bomb) | Quái mang khiên phải bị phá khiên trước khi mất máu. Có 15 loại quái. Có quái bay (Dart máu giấy, Manta giáp dày). Decoy tàng hình cho quái xung quanh. Turtle thả quái con khi chết. | Mô hình khiên tách khỏi thân (Shield), Splitter, Airborne. Tàng hình để dành cho bản mở rộng. |
| Bloons TD 6 (Bloons Wiki, kết quả tìm kiếm) | BFB 700 máu, ZOMG 4.000 máu (Fortified gấp đôi). Regrow hồi lớp mỗi 3s. Camo không bị đa số trụ nhắm. Quái lớp MOAB thả quái con khi vỡ. **Không xác minh được** MOAB 200 / BAD 20.000 (bloonswiki chặn truy cập tự động). | Mỗi bậc boss mạnh hơn ~5–6 lần (BFB→ZOMG). Ý tưởng quái con sau khi vỡ (Splitter) và hồi khiên (Shield). |
| Element TD (forums.eletd.com) | Diễn đàn nhắc một hệ lãi cũ "3%, lên 5% từ wave 10", sau đó bị giảm. Không có số liệu hiện hành. | Chỉ để đối chiếu: lãi 10% của GDD cao hơn nhiều, nhưng có trần cứng nên không vỡ kinh tế (mục 6). |
| Green TD (WC3) | **Không tìm được** nguồn xác nhận cơ chế lãi của Green TD. Các biến thể trên Hive Workshop dùng "income bonus" khác nhau. | Giữ nguyên công thức của GDD. Không khẳng định nó giống bản gốc. |
| Sanctum | Chưa nghiên cứu (game dạng mê cung, ít liên quan đến đường cố định). | — |
| Repo `D:\WebGame\games\*\game.json` | Khung hình của các game hiện có là 1280×720. | Quy đổi tầm bắn px sang ô lưới. |

**Phần suy luận (không có nguồn):** toàn bộ hệ số HP, giáp và tốc độ của quái; công thức HP, bounty và ClearBonus; hệ số co giãn đề xuất; bảng trụ mới; hệ số phủ đường cong 1,3 trong mô phỏng. Tất cả được chọn để thỏa ràng buộc kinh tế và đã kiểm bằng mô phỏng, không phải lấy từ game khác.

---

## 2. Rà bảng trụ GDD

### 2.1. DPS trên mỗi vàng (tổng chi phí)

| Trụ | GDD: Tổng chi phí / DPS / DPS mỗi vàng | Đề xuất: Tổng chi phí / DPS / DPS mỗi vàng | Ghi chú |
|---|---|---|---|
| K T1 | 100 / 25 / 0,250 | 100 / 25 / 0,250 | Mốc chuẩn |
| K T2 | 250 / 64,7 / 0,259 | 250 / 66,7 / 0,267 | 2 viên × 30 |
| K T3 | 600 / 200 / **0,333** | 600 / 185,7 / 0,310 | GDD T3 hiệu quả hơn cả T4, khiến người chơi không muốn lên T4 |
| K T4A Railgun | 1.500 / 380 / 0,253 | 1.550 / 440 / 0,284 (đơn mục tiêu) | Giá trị thật nằm ở xuyên mục tiêu (≤4 mục tiêu, giảm 25% mỗi mục tiêu tiếp theo, ⇒ tối đa ×2,73) |
| K T4B Vulcan | 1.450 / 450 / 0,310 | 1.500 / 400 / 0,267 (tăng dần lên 640 = 0,427) | Chuyên đánh boss / mục tiêu đơn |
| P T1 | 125 / 40 / **0,320** | 125 / 33,3 / 0,267 | GDD: Plasma hiệu quả hơn Kinetic ở mọi tier ngay cả khi đánh Light |
| P T2 | 325 / 112 / 0,345 | 325 / 96 / 0,295 | |
| P T3 | 775 / 350 / **0,452** | 775 / 250 / 0,323 (tăng dần lên 375) | |
| P T4A Singularity | 1.875 / **1.200** / **0,640** | 1.875 / 550 / 0,293 (tăng dần lên 825) | **Lệch lớn nhất.** DPS mỗi vàng của GDD gấp 2,5 lần Kinetic T4. Ngay cả khi đánh Heavy (sở trường của Kinetic): 1.200×0,75 = 900, cộng thêm +75% tăng dần kế thừa từ T3 thì lên 1.575. Con số này vượt Vulcan GDD tăng tối đa (720×1,5 = 1.080). |
| P T4B Prismatic | 1.775 / 440 / 0,248 | 1.775 / 4×100 = 400 / 0,225 | Đa mục tiêu, khắc chế wave nhiều Shield |
| C T1–T4A | 0,155–0,202 | 0,135–0,177 | Hiệu suất thật = × số quái trúng (Swarm ~4–5 con) × 200% vs Swarm |
| C T4B Graviton | 2.250 / 150 / 0,067 | không đổi | Trụ khống chế (hút + giữ chân) |
| E T1 | 150 / 13,3 (sóng tròn, **đánh mọi quái trong tầm**) | 150 / 5,3 | Sát thương diện rộng ×N mục tiêu + làm chậm toàn đường ⇒ bot spam E1 |
| E T4A Temporal Lock | 2.050 / 125, choáng 1,2s mỗi 2s | 2.050 / 48, choáng 0,6s mỗi 2,5s | Choáng GDD chiếm 60% thời gian, lên diện rộng ⇒ khóa cứng quái |
| E T4B Overdrive Hub | +35% tốc bắn, +15% tầm | +30% tốc bắn, +10% tầm, **không cộng dồn** | +35% áp lên Plasma 4A GDD ⇒ 1.620 DPS từ 1 trụ |

**Nguyên tắc đề xuất (suy luận):**
- DPS mỗi vàng đơn mục tiêu của trụ đa dụng (Kinetic) tăng nhẹ theo tier: 0,25 → 0,31. Lên tier trả thưởng vì tiết kiệm ô xây.
- T4 không vượt T3 về DPS mỗi vàng thô. Giá trị của T4 đến từ cơ chế riêng: xuyên, tăng dần, đa tia.
- Trụ chuyên biệt (Plasma) có DPS mỗi vàng thô ≈ Kinetic, nhưng ×2 khi đánh khiên. Đó là "khắc chế cứng", không phải "trụ vạn năng".

### 2.2. Bảng trụ đề xuất (đơn vị ô 40px; khung 1280×720 = lưới 32×18)

| Trụ | Giá | Tổng | Sát thương | Chu kỳ | DPS | Tầm (ô / px) | Hiệu ứng |
|---|---|---|---|---|---|---|---|
| **Kinetic T1** Sentry | 100 | 100 | 25 | 1,00s | 25 | 3,0 / 120 | — |
| **K T2** Twin-Barrel | 150 | 250 | 2×30 | 0,90s | 66,7 | 3,25 / 130 | Bắn 2 viên |
| **K T3** Autocannon | 350 | 600 | 130 | 0,70s | 185,7 | 3,5 / 140 | Viên thứ 4 gây choáng **0,3s**; miễn choáng 2s sau đó; Boss miễn |
| **K T4A** Railgun | 950 | 1.550 | 1.100 | 2,50s | 440 | 5,0 / 200 | Xuyên **≤4** quái, giảm 25% sau mỗi quái; bỏ qua 50% giáp Heavy |
| **K T4B** Vulcan | 900 | 1.500 | 40 | 0,10s | 400→640 | 3,5 / 140 | +2% sát thương mỗi phát trúng cùng mục tiêu, tối đa +60%; mất khi đổi mục tiêu |
| **Plasma T1** Torch | 125 | 125 | 10 | 0,30s | 33,3 | 2,75 / 110 | Ưu tiên quái có khiên |
| **P T2** Ion Lancer | 200 | 325 | 24 | 0,25s | 96 | 3,0 / 120 | Chặn hồi khiên 3s |
| **P T3** Photon | 450 | 775 | 50 | 0,20s | 250→375 | 3,25 / 130 | +10% mỗi giây giữ tia trên cùng mục tiêu, tối đa +50% |
| **P T4A** Singularity | 1.100 | 1.875 | 110 | 0,20s | **550→825** | 3,75 / 150 | Như T3; khi khiên vỡ: nổ 50% khiên tối đa trong bán kính 1,5 ô |
| **P T4B** Prismatic | 1.000 | 1.775 | 4×25 | 0,25s | 4×100 | 3,25 / 130 | 4 tia độc lập, ưu tiên quái có khiên, chặn hồi khiên |
| **Mortar T1** Acid | 175 | 175 | 60 | 2,50s | 24×N | 1,5–5,0 / 60–200 | Bán kính nổ 1,25 ô (50px); **không bắn được quái bay** |
| **C T2** Howitzer | 275 | 450 | 140 | 2,30s | 61×N | 1,5–5,25 | Bán kính 1,5 ô |
| **C T3** Plague | 550 | 1.000 | 320 | 2,00s | 160×N | 1,25–5,5 | Bán kính 1,75 ô; vũng độc 2s, 25 DPS |
| **C T4A** Melter | 1.200 | 2.200 | 700 | 1,80s | 389×N | 1,25–5,75 | Bán kính 2 ô; vũng 4s, 40 DPS; **−15% giáp mỗi giây, trần −60% (Boss −30%)**, vĩnh viễn |
| **C T4B** Graviton | 1.250 | 2.250 | 450 | 3,00s | 150×N | 1,25–5,5 | Bán kính 2,5 ô; hút về tâm + giữ chân 1,5s (Boss: chậm 50% trong 1,5s) |
| **EMP T1** Emitter | 150 | 150 | **8** (diện rộng) | 1,50s | — | 2,5 / 100 | Chậm 25% trong 1,5s |
| **E T2** Shock Pylon | 250 | 400 | 50 nảy qua 3 quái | 1,30s | — | 2,75 / 110 | Chậm 35% |
| **E T3** Magnetic Grid | 500 | 900 | 130 nảy qua 3 quái | 1,10s | — | 3,0 / 120 | Chậm 45%; **kéo quái bay xuống đất 3s** (Mortar bắn được) |
| **E T4A** Temporal Lock | 1.150 | 2.050 | **120** (diện rộng) | **2,50s** | — | 3,25 / 130 | Choáng **0,6s**; miễn choáng 2s; Boss: chậm thay vì choáng |
| **E T4B** Overdrive Hub | 1.050 | 1.950 | 0 | — | — | 3,0 / 120 | +30% tốc bắn, +10% tầm; mỗi trụ chỉ nhận 1 Hub |

**Quy tắc chung đề xuất:**
- Hiệu ứng làm chậm **không cộng dồn**, chỉ lấy hiệu ứng mạnh nhất. Boss chỉ nhận ½ hiệu ứng làm chậm.
- Choáng có thời gian miễn nhiễm 2s.
- Kinetic, Plasma và EMP bắn được quái bay. Mortar thì không.

### 2.3. Các vấn đề khác trong GDD
- **Armor Melt "vĩnh viễn 15%/s" không có trần.** Sau 7s, quái Heavy về 0 giáp, và một Melter vô hiệu hóa toàn bộ loại giáp. Đề xuất trần −60% (Boss −30%), tham khảo quy tắc giảm giáp của Kingdom Rush: cộng dồn, không xuống dưới 0.
- **Choáng của Kinetic T3 cộng dồn theo số trụ.** 4 trụ T3 tạo choáng gần như liên tục. Thời gian miễn choáng 2s xử lý được việc này.
- **Bán trụ hoàn 75% + lãi 10%:** đã kiểm, không khai thác được. Bán trụ trị giá X mất 0,25X, trong khi lãi tối đa 0,1X và còn bị trần chặn. Thời gian tháo dỡ 3s của GDD là đủ.
- **Quái bay chưa có quy tắc nhắm mục tiêu.** Đề xuất: Mortar không bắn được quái bay, EMP T3+ kéo quái bay xuống đất. Đây là lớp khắc chế thứ 5, ngoài ma trận giáp.
- **Loại giáp Energy Shield:** đề xuất coi là **lớp khiên riêng** (giống Defense Grid), không phải loại giáp của thân. Khi khiên còn, sát thương dùng cột Energy Shield. Khi khiên vỡ, dùng loại giáp của thân. Cách này làm cơ chế "hồi khiên" và "Vaporize Core" có nghĩa.

---

## 3. Danh mục quái (archetype)

Chỉ số tính theo `BaseHP(W)` = máu của 1 Light ở wave W, ở chế độ 1P. Tốc độ tính bằng ô/giây (1 ô = 40px). Đường đi: lane riêng 36 ô + đoạn hội tụ 19 ô = 55 ô (tỉ lệ 65/35 như GDD).

| Archetype | Tên | HP | Loại giáp (giá trị) | Tốc độ | Slot | Bounty (×B_slot) | Trừ Lõi | Ghi chú / khắc chế |
|---|---|---|---|---|---|---|---|---|
| **Light** | Scout Drone | 1,0× | Light (⌊W/4⌋) | 1,6 (64px/s) | 1 | ×1,0 | 1 | Kinetic, EMP |
| **Heavy** | Siege Mech | 2,6× | Heavy (30+W, trần 80) | 0,8 | 2 | ×2,0 | 2 | Kinetic (150%, Railgun bỏ qua 50% giáp) |
| **Shield** | Aegis Walker | Thân 0,9× + **khiên 1,2×** | Thân Light (⌊W/4⌋); khiên Energy Shield (0) | 1,1 | 2 | ×2,0 | 1 | Khiên hồi **8%/s** sau 3s không trúng đòn. Plasma T2+ chặn hồi 3s. |
| **Swarm** | Nanite Mite | 0,22× mỗi con, **gói 5 con** cách nhau 0,15s | Swarm (0) | 1,8 | 2 / gói | ×0,4 mỗi con | **1/3 mỗi con** (cộng dồn) | Mortar (200% × nhiều mục tiêu). Trụ đơn mục tiêu bị quá tải. |
| **Airborne** | Strike Drone | 0,8× | Light (5+⌊W/5⌋) | 1,4; bay tắt góc (quãng đường ×0,8) | 1 | ×1,2 | 1 | Mortar **không bắn được**; EMP T3+ kéo xuống đất 3s |
| **Splitter** | Hydra Core | 1,6× | Heavy (15+⌊W/2⌋, trần 60) | 1,0 | 2 | ×1,4 | 2 | Khi chết tách thành **2 Shard**: 0,55× HP, Light 0, tốc độ 1,4, bounty ×0,3, trừ Lõi 1. Railgun và Mortar xử lý tốt. |

**EHP mỗi slot** gần bằng nhau (~1,0–1,3× BaseHP) nên tỉ lệ slot quyết định độ khó. Riêng Swarm có EHP thấp (0,55×/slot) nhưng **số lượng** lớn, nên bài toán là khả năng nhắm mục tiêu chứ không phải DPS.

### 3.1. Boss (mỗi lane 1 con, xuất hiện cuối wave)

HP boss = hệ số × `BaseHP(W)` × (1 + 0,05(P−1)). Boss miễn choáng, chỉ nhận ½ hiệu ứng làm chậm, và chịu Armor Melt tối đa −30%.

| W | Tên | HP | Khiên | Giáp Heavy | Tốc độ | Trừ Lõi | Bounty | Cơ chế | HP 1P |
|---|---|---|---|---|---|---|---|---|---|
| 10 | **Bulwark Prime** | 12× | 4× | 50 | 0,5 | 5 | 150 | Mech nặng có khiên (hồi 3%/s sau 3s). Kiểm tra Kinetic + Plasma đầu tiên. | 3.480 + 1.160 |
| 20 | **Hive Mother** | 12× | 0 | 60 | 0,5 | 7 | 300 | Mỗi 8s đẻ 4 Mite. Hộ tống: Swarm + Air. Kiểm tra AoE + chống không. | 13.200 |
| 30 | **Phase Titan** | 8× | 4× | 70 | 0,55 | 8 | 500 | Hồi khiên **liên tục 2%/s** trừ khi bị Plasma chặn. Kiểm tra Plasma bắt buộc. | 21.360 + 10.680 |
| 40 | **Legion Overmind** | 7× | 3× | 60 | 0,45 | 10 | 0 (wave cuối) | Mỗi 6s đẻ 5 Mite. Hộ tống đủ 4 loại. Kiểm tra tổng hợp. | 36.260 + 15.540 |

Hệ số boss (theo BaseHP) giảm dần qua các wave vì BaseHP tăng theo ~W³ ở cuối game. Mức tăng HP thực tế giữa các bậc boss là ×2,8 / ×2,2 / ×1,6. BTD6 tăng mạnh hơn (BFB→ZOMG ×5,7), nhưng ở đây cả boss lẫn kinh tế đều nằm trong 40 wave, không phải freeplay.

---

## 4. Công thức wave

| Đại lượng | Công thức | Lý do |
|---|---|---|
| `BaseHP(W)` | **60 + 2W² + 0,03W³** | Thu nhập mỗi wave ≈ tuyến tính ⇒ tổng vàng ≈ W². Phần W³ bù cho trần lãi tăng gấp đôi ở W21/W31 và cho việc hiệu suất trụ tăng khi lên T4. Đã khớp bằng mô phỏng (mục 8). |
| `Slots(W)` (= BaseCount) | **round(10 + 0,6W)** (11 → 34) | Số quái tăng chậm. Độ khó chủ yếu nằm ở HP, để không làm tràn khả năng nhắm mục tiêu. |
| Số quái loại k | round(Slots × tỉ lệ_k / slot_k) × hệ số Count(P) | Wave boss: hộ tống chiếm 60% số slot. |
| Khoảng cách spawn | Light 0,8s · Heavy 1,4s · Shield 1,1s · Swarm 1,2s/gói · Air 0,9s · Splitter 1,5s | Xen kẽ theo cụm 3 con mỗi loại. |
| Quỹ bounty mỗi lane | **B(W) = 24 + 9W**; `B_slot = B(W) / Slots(W)` (3,0 → 11,3) | Bounty của từng con = round(B_slot × hệ số bounty của archetype). |
| `BaseClearBonus(W)` | **40 + 5W** (45 → 240) | Mỗi người chơi nhận như nhau, không co giãn theo P. |
| Vàng khởi đầu | **400** | Bản 300 làm W1–3 quá chật (bot rò rỉ ở 4P). |
| Lãi | Giữ nguyên GDD: 10%, trần 50/100/200/400 | Ngưỡng đạt trần 500/1.000/2.000/4.000 xấp xỉ 25–35% tổng vàng đã kiếm được tại W10/W20/W30/W40. Mức giữ lại này hợp lý. |

### 4.1. Mốc giới thiệu quái
- W1–3 Light.
- **W4 Heavy.**
- **W6 Swarm.**
- **W8 Shield.**
- **W10 Boss 1.**
- **W12 Airborne.**
- **W15 Splitter.**
- W16 lần đầu trộn 4 loại.
- **W20 Boss 2.**
- W26 lần đầu trộn đủ 6 loại.
- **W30 Boss 3.**
- **W40 Boss cuối.**

Nhịp: mỗi wave có 1–2 loại chiếm ưu thế (≥50% số slot), để người chơi phải đổi hoặc bổ sung trụ khắc chế. Cứ 5 wave lại có một wave trộn đều.

### 4.2. Bảng 40 wave (1P; tự sinh từ `td_sim.js`)
Cột "EHP sóng" = tổng HP + khiên + HP của Shard, **chưa** tính giáp.

| W | BaseHP | Slots | Thành phần (số con, 1P) | Bounty/slot | Σ Bounty | ClearBonus | Cap | EHP sóng (1P) |
|---|---|---|---|---|---|---|---|---|
| 1 | 62 | 11 | 11 Light | 3.0 | 33 | 45 | 50 | 682 |
| 2 | 68 | 11 | 11 Light | 3.8 | 44 | 50 | 50 | 748 |
| 3 | 79 | 12 | 12 Light | 4.3 | 48 | 55 | 50 | 948 |
| 4 | 94 | 12 | 8 Light, 2 Heavy | 5.0 | 60 | 60 | 50 | 1241 |
| 5 | 114 | 13 | 4 Heavy, 5 Light | 5.3 | 69 | 65 | 50 | 1756 |
| 6 | 138 | 14 | 4×Swarm(5), 6 Light | 5.6 | 76 | 70 | 50 | 1435 |
| 7 | 168 | 14 | 7 Light, 4 Heavy | 6.2 | 90 | 75 | 50 | 2923 |
| 8 | 203 | 15 | 5 Shield, 6 Light | 6.4 | 101 | 80 | 50 | 3349 |
| 9 | 244 | 15 | 6 Light, 2 Heavy, 2×Swarm(5), 2 Shield | 7.0 | 128 | 85 | 50 | 4294 |
| 10 | 290 | 16 | 5 Light, 2 Heavy, **BOSS Bulwark Prime** | 7.1 | 213 | 90 | 50 | 7598 |
| 11 | 342 | 17 | 6 Heavy, 5 Light | 7.2 | 119 | 95 | 100 | 7045 |
| 12 | 400 | 17 | 10 Air, 7 Light | 7.8 | 146 | 100 | 100 | 6000 |
| 13 | 464 | 18 | 6×Swarm(5), 3 Shield | 7.8 | 138 | 105 | 100 | 5986 |
| 14 | 534 | 18 | 5 Shield, 4 Heavy | 8.3 | 153 | 110 | 100 | 11161 |
| 15 | 611 | 19 | 6 Splitter, 8 Light | 8.4 | 172 | 115 | 100 | 14786 |
| 16 | 695 | 20 | 5 Light, 3 Heavy, 3 Shield, 3×Swarm(5) | 8.4 | 187 | 120 | 100 | 15568 |
| 17 | 785 | 20 | 10 Air, 5 Shield | 8.8 | 200 | 125 | 100 | 14523 |
| 18 | 883 | 21 | 6 Heavy, 4×Swarm(5) | 8.9 | 188 | 130 | 100 | 17660 |
| 19 | 988 | 21 | 5 Splitter, 5 Shield | 9.3 | 190 | 135 | 100 | 23712 |
| 20 | 1100 | 22 | 5×Swarm(5), 4 Air, **BOSS Hive Mother** | 9.3 | 444 | 140 | 100 | 22770 |
| 21 | 1220 | 23 | 8 Shield, 7 Light | 9.3 | 215 | 145 | 200 | 29036 |
| 22 | 1347 | 23 | 7×Swarm(5), 9 Air | 9.7 | 248 | 150 | 200 | 20070 |
| 23 | 1483 | 24 | 8 Heavy, 4 Splitter | 9.6 | 228 | 155 | 200 | 46863 |
| 24 | 1627 | 24 | 10 Air, 4 Shield, 4 Heavy | 10.0 | 280 | 160 | 200 | 43604 |
| 25 | 1779 | 25 | 8 Splitter, 5×Swarm(5) | 10.0 | 260 | 165 | 200 | 48211 |
| 26 | 1939 | 26 | 4 Light, 3 Heavy, 3 Shield, 2×Swarm(5), 4 Air, 2 Splitter | 9.9 | 288 | 170 | 200 | 56037 |
| 27 | 2108 | 26 | 10 Heavy, 3 Shield | 10.3 | 273 | 175 | 200 | 68088 |
| 28 | 2287 | 27 | 7 Shield, 14 Air | 10.2 | 308 | 180 | 200 | 59233 |
| 29 | 2474 | 27 | 7×Swarm(5), 7 Splitter | 10.6 | 287 | 185 | 200 | 65808 |
| 30 | 2670 | 28 | 5 Shield, 3 Heavy, **BOSS Phase Titan** | 10.5 | 668 | 190 | 200 | 80901 |
| 31 | 2876 | 29 | 17 Air, 6 Heavy | 10.4 | 347 | 195 | 400 | 83979 |
| 32 | 3091 | 29 | 6 Splitter, 6 Shield, 3 Heavy | 10.8 | 324 | 200 | 400 | 113131 |
| 33 | 3316 | 30 | 9×Swarm(5), 6 Heavy | 10.7 | 306 | 205 | 400 | 84558 |
| 34 | 3551 | 30 | 9 Shield, 6 Splitter | 11.0 | 324 | 210 | 400 | 124640 |
| 35 | 3796 | 31 | 3 Light, 3 Heavy, 3 Shield, 3×Swarm(5), 5 Air, 2 Splitter | 10.9 | 332 | 215 | 400 | 113121 |
| 36 | 4052 | 32 | 8 Heavy, 16 Air | 10.9 | 384 | 220 | 400 | 136147 |
| 37 | 4318 | 32 | 6 Shield, 5×Swarm(5), 5 Splitter | 11.2 | 342 | 225 | 400 | 136449 |
| 38 | 4594 | 33 | 13 Air, 5 Heavy, 5 Shield | 11.1 | 389 | 230 | 400 | 155737 |
| 39 | 4882 | 33 | 4 Heavy, 4 Shield, 3×Swarm(5), 5 Air, 2 Splitter | 11.4 | 373 | 235 | 400 | 153783 |
| 40 | 5180 | 34 | 3 Heavy, 3 Shield, 4 Air, 2 Splitter, **BOSS Legion Overmind** | 11.3 | 238 | 240 | 400 | 169386 |

Bản dữ liệu dạng JSON có thể sinh từ cùng script (`buildWave(w, P, mode)`) khi viết engine.

---

## 5. Co giãn theo số người chơi

| | GDD | **Đề xuất** |
|---|---|---|
| Count mỗi lane | ×(1 + 0,20(P−1)) | ×(1 + **0,10**(P−1)) |
| HP quái thường | ×(1 + 0,30(P−1)) | ×(1 + **0,15**(P−1)) |
| HP boss | (như quái thường) | ×(1 + **0,05**(P−1)) |
| Tải EHP mỗi lane ở 4P | **×3,04** | ×1,69 (boss ×1,15) |
| CoreHP | 30 + 15(P−1) | giữ nguyên |
| Bounty mỗi con | — | không co giãn (tổng bounty tăng theo Count) |

**Lý do:** mỗi người chơi giữ lane riêng với nguồn thu riêng. Thu nhập của một người ở 4P chỉ tăng nhờ hai thứ: Count (+30% bounty) và bounty hỗ trợ (15% × 3 lane ≈ +45% bounty, tức ~+25% tổng thu nhập). Họ không có thêm vàng để gánh tải lane ×3. Phần tăng thêm hợp lý chỉ là để bù cho đoạn hội tụ chung (đồng đội cùng xây) và cho thu nhập hỗ trợ.

Mô phỏng cho thấy:
- HP +10%: 4P còn dễ hơn 1P.
- HP +15%: 4P thắng 9/9.
- HP +20%: 4P thắng 4/9.

Nếu muốn "hardcore" hơn, dùng **+0,18–0,20**. Lưu ý mô phỏng giả định 4 người chơi giỏi như nhau, nên 4P thật sẽ khó hơn.

---

## 6. Kiểm tra kinh tế (bot thắng, 1P và 4P)

Bot "giữ ngưỡng lãi" chơi như sau:
- Trước mỗi wave, chạy thử wave đó với HP **×1,15**.
- Mua dần các nâng cấp có tỉ lệ "giảm EHP rò rỉ trên mỗi vàng" tốt nhất, cho tới khi wave thử không còn rò rỉ.
- Phần vàng còn lại để sinh lãi.


### P=1 (bot spotTax=80)
| W | Chi trước wave | Bounty(+assist) | Lãi | Clear | Gold sau wave | Giá trị trụ | Leak | Core |
|---|---|---|---|---|---|---|---|---|
| 1 | 400 | 33 | 3 | 45 | 81 | 400 | 0 | 30 |
| 2 | 0 | 44 | 12 | 50 | 187 | 400 | 0 | 30 |
| 5 | 0 | 69 | 42 | 65 | 536 | 500 | 0 | 30 |
| 10 | 250 | 213 | 50 | 90 | 890 | 1400 | 0 | 30 |
| 15 | 0 | 172 | 100 | 115 | 1510 | 2525 | 0 | 30 |
| 20 | 0 | 468 | 100 | 140 | 2593 | 3825 | 0 | 30 |
| 25 | 275 | 260 | 200 | 165 | 5324 | 4100 | 0 | 30 |
| 30 | 4500 | 668 | 118 | 190 | 1491 | 11575 | 0 | 30 |
| 35 | 0 | 332 | 400 | 215 | 5716 | 11575 | 0 | 30 |
| 40 | 6500 | 293 | 52 | 240 | 819 | 20975 | 0 | 30 |

Build W40: C1 C1 C1 C4A E1 E1 E3 K4A K4A K4A K4A P4A P4A P4B P4B P4B P4B


### P=4 (bot spotTax=80)
| W | Chi trước wave | Bounty(+assist) | Lãi | Clear | Gold sau wave | Giá trị trụ | Leak | Core |
|---|---|---|---|---|---|---|---|---|
| 1 | 400 | 60 | 6 | 45 | 111 | 400 | 0 | 75 |
| 2 | 0 | 80 | 19 | 50 | 260 | 400 | 0 | 75 |
| 5 | 150 | 121 | 50 | 65 | 625 | 650 | 0 | 75 |
| 10 | 950 | 319 | 50 | 90 | 659 | 2250 | 0 | 75 |
| 15 | 475 | 296 | 100 | 115 | 2457 | 2725 | 0 | 75 |
| 20 | 0 | 728 | 100 | 140 | 3034 | 5325 | 0 | 75 |
| 25 | 825 | 464 | 200 | 165 | 4765 | 7600 | 0 | 75 |
| 30 | 1750 | 998 | 200 | 190 | 6754 | 10550 | 0 | 75 |
| 35 | 0 | 498 | 400 | 215 | 10579 | 12500 | 0 | 75 |
| 40 | 2025 | 450 | 400 | 240 | 8493 | 20775 | 0 | 75 |

Build W40: C1 C4A C4A E3 E3 E3 K4A K4A K4A K4A P4A P4A P4B P4B


**Nhận xét:**
- Lãi đạt trần ở 26–33/40 wave (giá trị trung vị). Từ W31, lãi chiếm ~40% thu nhập mỗi wave.
- Lượng vàng chi ra dồn vào các wave boss (W30: 4.500 vàng, W40: 6.500 vàng). Ở các wave thường, bot giữ lại 1–2 lần ngưỡng lãi. Đây là nhịp "Greed vs Safety" mong muốn: boss phạt người chơi tham lam quá mức.
- Tổng tài sản lúc kết thúc ~21k vàng, tương đương 17 ô với nhiều trụ T4. Như vậy là vừa đủ chỗ, không bị thừa ô.
- 4P còn dư ~8k vàng ở W40, vì phiên bản trên dùng HP +0,10. Với HP +0,15 (đề xuất cuối) thì phần dư giảm.

---

## 7. Kết quả mô phỏng tổng hợp

Mỗi cấu hình chạy 9 biến thể bot (3 mức "phạt ô xây" × 3 vị trí cụm trụ):

| Cấu hình | Thắng | Wave chết (trung vị) | Ý nghĩa |
|---|---|---|---|
| 1P, giữ lãi, HP ×1,0 | 7/9 | — | Mục tiêu: người chơi giỏi thắng |
| 2P / 3P / 4P, giữ lãi (co giãn đề xuất) | 8/9 · 7/9 · 7/9 | — | Cân bằng giữa các quy mô |
| 4P, giữ lãi, HP +0,15/người | 9/9 | — | Vẫn dư sức. Có thể tăng lên +0,18. |
| 1P, giữ lãi, HP ×1,15 | 6/9 | — | Biên an toàn khoảng 15% |
| 1P, giữ lãi, HP ×0,9 | 9/9 | — | |
| 1P, "an toàn" (chạy thử với HP ×1,4, tiêu nhiều) | 4/9 | W40 | Tiêu quá tay làm mất lãi |
| 1P / 4P, **tiêu sạch** | **0/9 · 1/9** | **W23 · W23** | Lãi là bắt buộc. Trụ cột kinh tế hoạt động. |
| 4P, **co giãn GDD** | **0/9** | W39 (bot kém nhất chết ở W16) | Công thức GDD quá nặng |
| 2P, co giãn GDD | 7/9 | — | Ở 2P thì GDD vẫn chịu được |

### 7.1. Mô phỏng làm gì
- Mô phỏng theo bước thời gian 0,05s trên 1 lane. Ở nhiều người chơi, các lane được coi là đối xứng: rò rỉ ×P vào Lõi, thu nhập hỗ trợ = 15% × (P−1).
- Mô hình hóa:
  - Ma trận sát thương và công thức giáp của GDD.
  - Khiên tách lớp và hồi khiên.
  - Tăng dần của Plasma, tăng dần của Vulcan, xuyên của Railgun.
  - AoE và vũng độc của Mortar, Armor Melt, Graviton.
  - Diện rộng, nảy, làm chậm và choáng của EMP; Hub.
  - Quái bay và kéo xuống đất; Splitter; boss đẻ quái.
  - Lãi và trần lãi.

### 7.2. Giới hạn của mô phỏng
- Đường đi một chiều. Một trụ phủ được `2 × tầm × 1,3` ô đường (hệ số 1,3 cho khúc cua là giả định).
- Không mô phỏng:
  - Thời gian bay của đạn Mortar.
  - Phần +10% tầm của Hub.
  - Việc người chơi xây trụ chung ở đoạn hội tụ một cách không đối xứng.
  - Việc bán trụ.
- Bot tham lam phụ thuộc đường đi và khá nhiễu, nên dùng nhiều biến thể bot. Bot giỏi hơn người chơi trung bình ở chỗ biết trước thành phần wave, nhưng kém hơn ở bố trí trụ.
- **Cần playtest thật để chỉnh hệ số 1,3 và tầm bắn.**

---

## 8. Tệp mô phỏng
- Thư mục `docs/bastion-protocol/sim/` (chạy bằng `node` từ thư mục này).
- `td_sim.js`: toàn bộ dữ liệu (TOWERS, ARCH, BOSS, COMP, CFG) và mô phỏng.
  - `node td_sim.js prop bank`: in quỹ đạo 1P/4P.
- `ens.js <P> <prop|prop15|prop20|gdd> <bank|safe|spendall> <hpScale>`: chạy 9 biến thể bot.
- `req.js <W> <P>`: tìm giá trị trụ tối thiểu để qua wave W.
- `report.js`: sinh bảng 40 wave.

---

## 9. Quyết định còn mở (cần người thiết kế chốt)
1. **Hệ số HP khi co giãn:** +0,15 (dễ thở) hay +0,18–0,20 (hardcore).
2. **Có hiển thị trước thành phần wave kế tiếp không?** Ma trận 25–200% chỉ công bằng khi người chơi biết trước wave. Bot dùng thông tin này. Nếu không hiển thị, cần thu hẹp ma trận về khoảng ~50–150% (LTD2 dùng 75–125%).
3. **Quái bay đi theo đường hay bay thẳng tới Lõi?** Mô phỏng dùng phương án "theo đường, tắt góc ×0,8".
4. **Tàng hình** (Decoy của DG, Camo của BTD6): đề xuất làm modifier từ W25+, cần EMP để lộ diện. Chưa đưa vào bảng.
5. Wave 40 không có bounty: nếu có chế độ freeplay sau W40 thì cần định nghĩa HP W>40, ví dụ tiếp tục dùng công thức W³.

---

## Nguồn
- Kingdom Rush 6 — Damage and Armor: https://wikily.gg/kingdom-rush-6-genesis/damage-and-armor
- Legion TD 2 — Attack & Defense Types: https://legiontd2.wiki.gg/wiki/Armor_Types
- Defense Grid: The Awakening: https://en.wikipedia.org/wiki/Defense_Grid:_The_Awakening · https://www.giantbomb.com/defense-grid-the-awakening/3030-23311/
- Bloons TD 6: https://bloons.fandom.com/wiki/MOAB-class · https://www.bloonswiki.com/BFB_(BTD6) · https://www.bloonswiki.com/ZOMG_(BTD6) · https://www.bloonswiki.com/Regrow_Bloon_(BTD6) · https://www.bloonswiki.com/Camo_Bloon_(BTD6)
- Element TD forum (interest): https://forums.eletd.com/topic/95311-the-return-of-the-interest-rate-purchase
- Green TD Evolution (Hive Workshop): https://www.hiveworkshop.com/threads/green-td-evolution-v2-05.249982/
