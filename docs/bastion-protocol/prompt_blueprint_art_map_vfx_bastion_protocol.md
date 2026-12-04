# BASTION PROTOCOL — ART & MAP DESIGN PROMPT BLUEPRINT

> **Tài liệu chuẩn hóa:** Dùng trực tiếp cho các công cụ AI tạo ảnh (Midjourney v6, Stable Diffusion XL, DALL-E 3) và đặc tả quy chuẩn VFX/Sprite Sheet cho lập trình viên engine 2D / 2.5D.
> 
> **Quy chuẩn kỹ thuật chung:**
> - Khung hình: $1280 \times 720$ px
> - Lưới bản đồ: $32 \times 18$ ô (mỗi ô $40 \times 40$ px)
> - Góc nhìn: Isometric 2.5D / Top-down Stylized Sci-Fi Hardcore
> - Quy chuẩn đường đi: Lane riêng 36 ô (65%) + Đoạn hội tụ Lõi 19 ô (35%)

---

## 1. STYLE TILE & ART DIRECTION (PROMPT GỐC ĐỊNH HÌNH PHONG CÁCH)

Dán đoạn tiền tố (prefix) này vào trước mọi prompt để đảm bảo đồng nhất Art Style:

```text
Sci-fi hardcore tower defense game asset, industrial grimdark cybernetic aesthetics, Starcraft and Defense Grid inspired, clean silhouette, readable game asset on neutral dark background, 2.5D isometric view, high contrast edge lighting, unreal engine 5 render style, hyper-detailed textures, octane render, 8k --no photorealistic human face, low quality, cartoon childish
```

---

## 2. BẢN DỰNG MAP CHO 2 CHƯƠNG (LEVEL ENVIRONMENT PROMPTS)

### CHƯƠNG 1: "SECTOR ZERO - QUẶNG LÒNG ĐẤT & VỎ BỌC CÔNG NGHIỆP" (W1 – W20)
*Bối cảnh: Trạm khai thác năng lượng sâu dưới lòng đất, đường ray vận chuyển quặng, ống dẫn plasma rò rỉ, kim loại rỉ sét kết hợp đèn cảnh báo vàng cam.*

#### A. Prompt tổng thể Map (Full Map View / Concept Art)
```text
Isometric game map design for sci-fi tower defense game, resolution 1280x720 aspect ratio, underground industrial refinery outpost, grid layout 32x18 tiles, visible defined winding dirt and steel pathways for creeps, distinct non-walkable elevated metallic platforms for tower placement, glowing industrial hazard yellow and emergency orange lights, leaking pipes, steam vents, abandoned mining drill tracks, the paths converge into a central heavily fortified Reactor Core at the bottom-right, gritty textured surfaces, clean gameplay readability --ar 16:9 --v 6.0
```

#### B. Prompt Tileset & Modular Assets
* **Mặt đường quái đi (Walkable Lane):**
  ```text
  Top-down seamless floor tileset, industrial sci-fi pathway, worn heavy grating steel plates, scratched metal borders, dark carbon-coated ground with subtle glowing yellow guide stripes, high readability for game entities --v 6.0
  ```
* **Bệ đặt trụ (Tower Placement Sockets - 40x40px):**
  ```text
  Isometric sci-fi tower foundation pad, modular mechanical socket, octagonal reinforced titanium plate, 4 magnetic corner locks, pulsing standby cyan LED ring, game asset isolated on dark background --v 6.0
  ```
* **Mục tiêu phòng thủ (The Reactor Core):**
  ```text
  Isometric sci-fi thermal reactor core, hexagonal energy bunker, thick reinforced blast doors, glowing molten orange plasma containment sphere, warning signs, heavy cabling rooted into ground, high durability structure, game goal target --v 6.0
  ```

---

### CHƯƠNG 2: "ORBITAL BREACH - HÀNH LANG QUỸ ĐẠO & TRẠM LƯU TRỮ LÕI" (W21 – W40)
*Bối cảnh: Trạm không gian quỹ đạo bị xé toạc, sàn kính cường lực nhìn xuống tầng bình lưu, kim loại trắng/bạc, dây cáp lộ thiên, ánh sáng xanh cyan lạnh lẽo và tím hư vô.*

#### A. Prompt tổng thể Map
```text
Isometric game level design for hardcore tower defense, high-orbit space citadel station, 1280x720 frame layout, 32x18 tile grid. Clean sleek titanium alloy walkways with glass floor segments looking down into planet atmosphere, 4 symmetrical outer lanes converging into an elevated Sanctum Data Core. Neon cyan energy conduits, exposed server columns, vacuum breach sparks, floating debris barriers acting as obstacles, tactical choke points, high contrast visual hierarchy --ar 16:9 --v 6.0
```

#### B. Prompt Tileset & Modular Assets
* **Mặt đường quái đi:**
  ```text
  Seamless isometric path texture, clean brushed titanium deck, reinforced plexiglass panels showing blue planetary clouds beneath, edge rails with pulsing neon cyan runway strips --v 6.0
  ```
* **Bệ đặt trụ:**
  ```text
  High-tech sci-fi tower mounting socket, white composite armor, blue superconductor cooling pipes, holographic holographic targeting reticle projected upward, game asset --v 6.0
  ```
* **Mục tiêu phòng thủ (Sanctum Quantum Core):**
  ```text
  Isometric quantum supercomputer core, monolithic floating hyper-cube encased in blue electric containment fields, rotating rings, zero-gravity cooling conduits, holy tech design, defense objective hub --v 6.0
  ```

---

## 3. THIẾT KẾ TRỤ VŨ KHÍ & HIỆU ỨNG TIA BẮN (TOWERS & WEAPON VFX)

### 3.1. NHÁNH KINETIC (ĐẠN CƠ HỌC - SÁT THƯƠNG VẬT LÝ)

#### 1. K T1: Sentry Gun
* **Trụ:**
  ```text
  Isometric game asset, kinetic sentry turret tier 1, single heavy 20mm automated barrel, sturdy tripod base, olive drab matte military metal, front iron shield, ammunition belt feeding from bottom drum --v 6.0
  ```
* **Đạn & VFX:**
  * *VFX:* Lóe sáng đầu nòng (Muzzle Flash) hình nón màu vàng cam rực; vệt đạn đạo (Tracer Line) màu vàng nhạt kéo dài $15$ px; tia lửa kim loại khi va chạm.
  ```text
  VFX asset sprite, bright yellow-orange muzzle flash burst, sharp mechanical bullet tracer trail, metal spark impact particle, 2D game asset on black background --v 6.0
  ```

#### 2. K T2: Twin-Barrel
* **Trụ:**
  ```text
  Isometric dual-barrel autocannon turret, tier 2 upgrade, reinforced chassis, twin synchronized long rifled barrels, dual ammo containers, motorized heavy recoil dampers --v 6.0
  ```
* **Đạn & VFX:** 2 vệt đạn song song nhịp so le; khói xả đầu nòng mỏng; vỏ đạn đồng văng ra từ hông súng.

#### 3. K T3: Autocannon
* **Trụ:**
  ```text
  Isometric heavy tri-barrel rotary autocannon, tier 3, motorized housing, armor-plated turret head, target-tracking radar antenna on top, muzzle compensator --v 6.0
  ```
* **Đạn & VFX (Có cơ chế Stun 0.3s):**
  * *Viên thứ 4 (Gây choáng):* Đạn gắn tụ điện cao áp phát ánh sáng vàng trắng chói lòa; khi trúng đích tạo sóng chấn động vòng tròn nhỏ (Concussive shockwave ring, r = $20$ px) kèm icon choáng xoay trên đầu quái.

#### 4. K T4A: Railgun (Bắn xuyên $\le 4$ quái)
* **Trụ:**
  ```text
  Isometric experimental hyper-velocity railgun turret, massive magnetic accelerator rails, exposed glowing blue induction coils, heavy power capacitors, matte black angular armor --v 6.0
  ```
* **Đạn & VFX (Beam xuyên thấu):**
  * *Tia bắn:* Không dùng đạn rời; một chùm tia năng lượng siêu tốc thẳng tắp (Hyper-dense blue rod) phát ra trong $0.1$ s, để lại vòng xoắn ốc điện từ (Spiral helix ring trail) dọc theo quỹ đạo.
  * *Hiệu ứng trúng:* Mỗi lần xuyên qua 1 quái, độ sáng và bề rộng tia giảm $25\%$ (tối đa qua 4 mục tiêu).

#### 5. K T4B: Vulcan (Tăng tốc độ/sát thương lên boss)
* **Trụ:**
  ```text
  Isometric 6-barrel heavy vulcan minigun fortress tower, overheating glowing red barrels, massive hydraulic base, dual coolant liquid injection tubes, ultra-fast motorized drum --v 6.0
  ```
* **Đạn & VFX (Ramp-up Effect):**
  * *Hiệu ứng bắn:* Luồng đạn dày đặc gần như nối liền thành tia sáng cam đặc; đầu nòng đổi màu từ xám sang đỏ rực (Heat Glow Heatmap) theo thời gian xả đạn lên cùng một mục tiêu.

---

### 3.2. NHÁNH PLASMA (PHÁ KHIÊN - SÁT THƯƠNG NHIỆT HẠCH)

#### 1. P T1: Torch
* **Trụ:**
  ```text
  Isometric plasma torch turret, magnetic lens nozzle, glowing purple plasma reservoir canister, insulated ceramic plating, sleek high-tech design --v 6.0
  ```
* **Đạn & VFX:** Bắn chùm xung plasma hình giọt nước màu tím lục lam (Violet-cyan plasma bolt); khi chạm khiên tạo mạng lưới hồ quang lan trên bề mặt khiên.

#### 2. P T2: Ion Lancer (Chặn hồi khiên)
* **Trụ:**
  ```text
  Isometric ion lancer turret, long needle-like magnetic emitter, twin stabilization fins, pulsating violet energy core exposed in mid-section --v 6.0
  ```
* **Đạn & VFX:** Tia laser ion màu tím đậm bắn ngắt quãng; quái trúng đòn bị bao phủ bởi lớp tĩnh điện tím (Ionized Debuff) trong 3 giây ngăn thanh khiên hồi phục.

#### 3. P T3: Photon
* **Trụ:**
  ```text
  Isometric continuous photon beam projector tower, spherical focusing crystal floating between three magnetic prongs, intense radiant magenta glow, heat dissipation vents --v 6.0
  ```
* **Đạn & VFX:** Tia laser liền mạch (Continuous Beam) màu tím hồng; đường kính tia dày lên và chớp sáng mãnh liệt hơn mỗi giây duy trì trên một mục tiêu (tăng tối đa $+50\%$).

#### 4. P T4A: Singularity (Nổ khiên vỡ)
* **Trụ:**
  ```text
  Isometric singularity core weapon, miniature contained black hole sphere inside anti-gravity stabilizer rings, dark purple gravitational distortions, void aesthetic --v 6.0
  ```
* **Đạn & VFX (Shield Vaporize Nova):**
  * *Tia bắn:* Tia trọng lực màu đen viền tím đậm.
  * *Hiệu ứng nổ:* Khi khiên quái vỡ, kích hoạt một vụ nổ sóng xung kích hình cầu bán kính $1.5$ ô ($60$ px), hút các mảnh vỡ vào tâm rồi nổ tung thành bụi sao tím.

#### 5. P T4B: Prismatic (4 tia độc lập)
* **Trụ:**
  ```text
  Isometric prismatic beam array tower, high-grade crystalline prism dome, four automated orbital mirror lenses floating around the main spire, clean white and gold alloy housing --v 6.0
  ```
* **Đạn & VFX:** Bắn ra đồng thời 4 tia plasma mảnh độc lập nhắm vào 4 quái có khiên khác nhau; các tia khúc xạ đổi hướng liên tục.

---

### 3.3. NHÁNH MORTAR / CHEMICAL (SÁT THƯƠNG NỔ & DIỆN RỘNG AOE)

#### 1. C T1: Acid Mortar
* **Trụ:**
  ```text
  Isometric chemical artillery mortar, stubby angled barrel, hazard yellow plating with corrosive acid corrosion marks, pressurized sludge tank on the side --v 6.0
  ```
* **Đạn & VFX:** Đạn pháo bay theo đường parabol vòng cung; điểm tiếp đất để lại vũng axit màu xanh lá dạ quang (Toxic Green Sludge, r = $50$ px) bốc khói axit trong $2$ giây.

#### 2. C T2: Howitzer
* **Trụ:**
  ```text
  Isometric heavy chemical howitzer, reinforced recoil piston legs, long artillery barrel, automated shell loader arm, hazard stripes --v 6.0
  ```
* **Đạn & VFX:** Đạn pháo hạng nặng phát nổ bán kính $1.5$ ô ($60$ px); sóng nổ hóa chất màu xanh sẫm kèm khói bụi đen bốc cao.

#### 3. C T3: Plague Launcher
* **Trụ:**
  ```text
  Isometric bio-hazard plague projector, bio-incubator glass pod with boiling green pathogen, multi-tube mortar rack, rusted industrial frame --v 6.0
  ```
* **Đạn & VFX:** Vụ nổ tạo đám mây bào tử độc lục bảo (Emerald spore cloud, $2$ giây, $25$ DPS); quái bước qua bị dính hiệu ứng nhỏ giọt axit xanh.

#### 4. C T4A: Melter (Bào mòn giáp vĩnh viễn)
* **Trụ:**
  ```text
  Isometric nano-acid melter siege engine, dual chemical silos, heavy catalyst injector, smoking nozzle, dark industrial steel with warning biohazard decals --v 6.0
  ```
* **Đạn & VFX (Armor Melt):**
  * Vũng dung dịch nano bốc cháy âm ỉ $4$ giây; lớp giáp quái bước qua chuyển sang trạng thái nóng chảy đỏ rực (Molten debuff) kèm ký hiệu giáp bị nứt vỡ hiển thị phía trên.

#### 5. C T4B: Graviton (Hút & giữ chân)
* **Trụ:**
  ```text
  Isometric graviton anomaly mortar, heavy downward-pointing emitter ring, pulsing dark blue gravity field generator, reinforced shock-absorber anchors --v 6.0
  ```
* **Đạn & VFX:** Bắn ra quả cầu hấp dẫn tạo xoáy lốc chân không (Gravity Vortex, r = $2.5$ ô = $100$ px); các quái vật nhỏ bị kéo giật lùi về tâm xoáy và giữ đứng im trong $1.5$ s.

---

### 3.4. NHÁNH EMP (KHỐNG CHẾ & LÀM CHẬM)

#### 1. E T1: Emitter
* **Trụ:**
  ```text
  Isometric EMP pulse tower tier 1, central tesla coil rod, metallic dome emitter, blue electrical capacitor bank at base --v 6.0
  ```
* **Đạn & VFX:** Mỗi $1.5$ s phát ra một sóng xung kích tròn mỏng màu xanh điện (Cyan shockwave ripple, r = $100$ px); quái trúng sóng bị bao phủ bởi các tia sét nhỏ li ti, giảm $25\%$ tốc độ.

#### 2. E T2: Shock Pylon (Sét nảy)
* **Trụ:**
  ```text
  Isometric shock pylon tower, twin high-voltage prongs, sparking arc electrodes, insulated ceramic base rings --v 6.0
  ```
* **Đạn & VFX:** Phóng tia sét xanh dương nảy qua 3 mục tiêu gần nhau; âm thanh chập điện giòn giã; hiệu ứng khựng nhẹ của quái vật.

#### 3. E T3: Magnetic Grid (Kéo quái bay xuống đất)
* **Trụ:**
  ```text
  Isometric high-power magnetic grid pylon, four elevated magnetic dishes aimed skyward, intense blue-white ionic sparks, heavy generator grid --v 6.0
  ```
* **Đạn & VFX (Grounding Effect):**
  * Khi kích hoạt, tạo mạng lưới từ trường chụp xuống quái bay; quái bay xuất hiện dây xích từ trường xanh nối thẳng xuống mặt đất, hạ độ cao xuống bằng quái bộ trong 3 giây.

#### 4. E T4A: Temporal Lock (Choáng diện rộng)
* **Trụ:**
  ```text
  Isometric chronos temporal stasis tower, floating gyroscopic rings spinning around a frozen blue crystal core, temporal distortion wave aura --v 6.0
  ```
* **Đạn & VFX:** Phát xung thời gian làm không gian xung quanh chuyển sang màu xám/bạc trong $0.6$ s; animation di chuyển của toàn bộ quái vật trong vùng bị đông cứng hoàn toàn.

#### 5. E T4B: Overdrive Hub (Buff đồng minh)
* **Trụ:**
  ```text
  Isometric tactical command uplink hub, high-gain communication dish, holographic command radar projection, glowing gold and cyan power distribution cables on ground --v 6.0
  ```
* **Đạn & VFX:** Không tấn công; phát ra 4 đường cáp quang sáng vàng dưới nền đất nối đến các trụ lân cận; các trụ nhận buff tỏa hào quang vàng nhạt (Gold Overdrive Glow) ở nòng súng.

---

## 4. BỘ HÌNH ẢNH & HIỆU ỨNG QUÁI VẬT (CREEPS & BOSSES)

### 4.1. CÁC ARCHETYPE QUÁI THƯỜNG

```text
[DÙNG CHUNG CHO QUÁI]: Isometric game sprite concept, alien cybernetic hybrid organism, readable silhouette, walk cycle frame view, isolated on dark plain background --v 6.0
```

#### 1. Light (Scout Drone)
* **Hình ảnh:**
  ```text
  Fast light scout drone, tripod insectoid mechanical legs, light carbon-fiber shell, single red optical sensor eye, agile low profile --v 6.0
  ```
* **VFX Di chuyển/Chết:** Động cơ phụt tia xanh nhỏ phía sau; khi chết phát nổ thành mảnh vụn nhựa/carbon nhỏ, biến mất sau $0.5$ s.

#### 2. Heavy (Siege Mech)
* **Hình ảnh:**
  ```text
  Massive siege quadruped mech, bulky heavy reactive armor plating, reinforced industrial chassis, hydraulic pistons, smoking exhaust pipes on back, slow intimidating posture --v 6.0
  ```
* **VFX Di chuyển/Chết:** Mỗi bước chân dậm xuống tạo chấn động bụi đất nhỏ ($10$ px); khi trúng đạn Kinetic tóe tia lửa lớn; khi chết phát nổ thành khối cầu lửa cam đậm và để lại xác sắt cháy âm ỉ $2$ giây.

#### 3. Shield (Aegis Walker)
* **Hình ảnh:**
  ```text
  Bipedal armored walker carrying an active energy shield projector, hexagonal barrier emitter on chest, polished chrome plating --v 6.0
  ```
* **VFX Khiên & Hồi khiên:**
  * Lớp khiên năng lượng hình elip bán trong suốt màu xanh dương bao bọc quanh thân.
  * *Hồi khiên:* Khi không bị bắn sau $3$ giây, khiên phát sáng chớp nhẹ và các hạt năng lượng màu xanh tụ dần về thân xe.
  * *Khiên vỡ:* Vỡ vụn thành các mảnh lục giác tan biến vào không khí.

#### 4. Swarm (Nanite Mite - Đi theo bầy 5 con)
* **Hình ảnh:**
  ```text
  Swarm of tiny robotic arachnid nanite mites, glowing green acid abdomen, metallic claws, scuttling group formation, small scale --v 6.0
  ```
* **VFX Di chuyển/Chết:** Bò nhanh theo cụm sít sao; khi trúng Mortar nổ văng thành các vệt axit xanh lá nhỏ dính trên mặt đường.

#### 5. Airborne (Strike Drone - Quái bay)
* **Hình ảnh:**
  ```text
  Sleek airborne fighter drone, twin delta wings, jet thruster nozzles, hovering chassis, glossy stealth black plating, flying altitude shadow cast on the ground below --v 6.0
  ```
* **VFX Bay:** Luồng nhiệt mờ ảo (heat shimmer) dưới đuôi phản lực; bóng đen (Shadow Sprite) in rõ ràng dưới mặt đất cách thân $30$ px; khi bị EMP T3 kéo xuống, bóng hợp nhất với thân và quái tiếp đất bằng bụng.

#### 6. Splitter (Hydra Core)
* **Hình ảnh:**
  ```text
  Segmented armored bi-pedal construct, volatile glowing unstable core visible through metal ribcage, bulky upper torso --v 6.0
  ```
* **VFX Tách đôi (Split Mechanics):**
  * Khi máu về 0, thân chính nứt dọc phát ra ánh sáng vàng chói; thân nổ tung đẩy văng $2$ quái con (Shard: bọ kim loại nhỏ không giáp) nhảy bật sang hai bên mép đường rồi tiếp tục chạy.

---

### 4.2. BỘ TỨ BOSS CỦA 4 CHƯƠNG CHIẾN DỊCH

#### BOSS WAVE 10: Bulwark Prime
* **Hình ảnh:**
  ```text
  Epic boss mech, Bulwark Prime, massive walking fortress, layered thick reactive front shield plates, four heavy caterpillar track treads, twin plasma shielding pylons mounted on shoulders, hazard industrial paint job --v 6.0
  ```
* **VFX & Kỹ năng:** 
  * Vòm khiên bảo vệ màu xanh đậm cực dày; bước đi rung chuyển màn hình (Screen Shake nhẹ $1$ px).
  * Chống chịu: Đạn thường bắn vào mặt trước chỉ bật ra các tia lửa nhỏ, không làm suy giảm tốc độ.

#### BOSS WAVE 20: Hive Mother
* **Hình ảnh:**
  ```text
  Terrifying biomechanical queen boss, Hive Mother, bloated translucent abdomen pulsing with nanite eggs, multiple spider-like steel appendages, biomechanical breathing vents, dark purple alien chitin combined with cybernetics --v 6.0
  ```
* **VFX & Kỹ năng (Đẻ quái con):**
  * Mỗi $8$ s, phần bụng phồng to và mở các lỗ thoát cơ học, bắn ra $4$ bọc trứng màu xanh rớt xuống đường, nở ngay lập tức thành $4$ Mite bầy đàn.

#### BOSS WAVE 30: Phase Titan
* **Hình ảnh:**
  ```text
  Gigantic Phase Titan boss, colossal humanoid cybernetic construct, floating segmented obsidian armor plates connected by purple zero-point energy, glowing eye visor, reality-bending aura --v 6.0
  ```
* **VFX & Kỹ năng (Hồi khiên liên tục $2\%$/giây):**
  * Xung quanh thân liên tục có các luồng plasma tím xoay tròn hút vào ngực; quầng khiên tím chớp nháy liên tục trừ khi bị tia Plasma T2+ chiếu thẳng vào ngắt nhịp hồi.

#### BOSS WAVE 40: Legion Overmind (Boss cuối)
* **Hình ảnh:**
  ```text
  The ultimate boss, Legion Overmind, colossal hovering dreadnought fortress, intricate fractal mechanical armor, pulsing red core matrix, swarming drone escort bays, doomsday atmospheric lighting, god-tier sci-fi war engine --v 6.0
  ```
* **VFX & Kỹ năng tổng hợp:**
  * Khi di chuyển, tạo lực đẩy phản trọng lực khổng lồ thổi bay bụi đường; mỗi $6$ giây phóng ra $5$ Nanite Mite; xung quanh có $4$ drone bay hộ tống tạo vòng chắn bảo vệ; khi nhận sát thương chí tử chuyển sang giai đoạn quá tải nhiệt (Core Meltdown) nổ tung tạo sóng chấn động xóa sổ toàn bộ hiệu ứng trên màn hình.

---

## 5. HƯỚNG DẪN TỐI ƯU HÓA KHI ĐƯA VÀO CODE (DEVELOPER HANDOFF)

1. **Sprite Sheet Grid:**
   * Trụ tĩnh: Xuất ảnh tĩnh $80 \times 80$ px (kích thước render gấp đôi ô $40 \times 40$ px để tránh vỡ hình trên màn hình Retina/High-DPI).
   * Đầu xoay nòng súng: Tách riêng layer đế (Base) và layer nòng (Barrel) để xoay bằng code `Math.atan2(target.y - tower.y, target.x - tower.x)`.
2. **Hệ thống hạt VFX (Particle System Parameters):**
   * Ưu tiên dùng hạt hình học phẳng đơn giản (Additive Blending) cho các tia đạn Tracer và tia sét EMP để tối ưu hiệu năng trên trình duyệt web / WebGL.
   * Vũng độc Mortar / Lưới điện: Sử dụng Shader $2$ lớp (Lớp nền gợn sóng + lớp viền sáng).