# ซอยซอมบี้

เกมยิงซอมบี้ 3D มุมมองเฉียงจากด้านบน เล่นบนเว็บคนเดียวหรือกับเพื่อนได้สูงสุด 4 คน ทั้งคอมและมือถือ

## เริ่มเล่น

ต้องมี Node.js 20.19 ขึ้นไป

```bash
npm install
```

```bash
npm run dev
```

เปิด http://localhost:5173

## เล่นกับเพื่อน

1. กด **สร้างห้องชวนเพื่อน**
2. กด **ส่งลิงก์ชวนเพื่อน** หรือบอกรหัส 4 ตัว
3. เพื่อนเปิดลิงก์ ใส่ชื่อ กดเข้าเล่น ไม่ต้องสมัครสมาชิก

เพื่อนเข้ากลางเกมได้ และถ้าเจ้าของห้องออก เกมจะย้ายเจ้าของห้องให้เองแล้วเล่นต่อ

`npm run dev` ให้เล่นกับคนใน Wi-Fi เดียวกันได้ (ใช้ที่อยู่ Network ที่ขึ้นใน terminal) ถ้าจะเล่นกับเพื่อนนอกบ้านต้องนำขึ้นเว็บก่อน

## นำขึ้นเว็บด้วย Cloudflare

ไฟล์เกมและเซิร์ฟเวอร์ห้องอยู่ใน Worker ตัวเดียวกัน ตั้งค่าไว้แล้วใน `wrangler.jsonc`

**จากเครื่องตัวเอง**

```bash
npx wrangler login
```

```bash
npm run deploy
```

**ให้ขึ้นเองทุกครั้งที่ push:** ใน Cloudflare เลือก Workers & Pages, Create, เชื่อม repo นี้ แล้วใส่ Deploy command เป็น `npx wrangler deploy` ชื่อ Worker ต้องตรงกับ `name` ใน `wrangler.jsonc` (`zombie-onweb`)

ระบบห้องใช้ Durable Objects จึงต้องเปิดผ่าน Worker ตัวจริง ลิงก์ preview ของแต่ละ branch จะไม่มีให้

## ปุ่มควบคุม

| คอมพิวเตอร์ | |
| --- | --- |
| W A S D | เดิน |
| เมาส์, คลิกซ้าย | เล็ง, ยิง |
| คลิกขวา หรือ F | ตีใกล้ |
| 1 2 3 หรือล้อเมาส์ | สลับอาวุธ |
| Space หรือ Shift | พุ่งหลบ |
| R, G, Q | รีโหลด, ระเบิดมือ, Adrenaline |
| X | วางป้อมปืน |
| 4 5 6 | เลือกการ์ดพลังหลังจบเวฟ |
| E | เปิดร้าน ชุบเพื่อน เปิดกับดัก |
| T หรือคลิกกลาง | ปักหมุดบอกเพื่อน |
| N | เริ่มเวฟเลย |
| M | ปิดเปิดเสียง |
| Esc | หยุดเกม |

**มือถือ:** ลากนิ้วฝั่งซ้ายเพื่อเดิน กดปุ่มยิงค้างให้เกมเล็งเอง หรือลากปุ่มยิงเพื่อเล็งเอง แตะแผนที่เพื่อปักหมุด

## ใส่โมเดลและเสียงจริง

โมเดลในเกมปั้นด้วยสคริปต์ใน `tools/art` ส่วนเสียงสังเคราะห์ด้วยโค้ด อยากเปลี่ยนชิ้นไหนก็วางไฟล์ตามชื่อแล้วรันใหม่ ไม่ต้องแก้โค้ด ไฟล์ที่ไม่มีหรือเสียจะใช้ของในตัวแทน

**โมเดล:** `assets/models/<ชื่อ>.glb`

| ชนิด | ชื่อไฟล์ |
| --- | --- |
| ผู้เล่น | `player` |
| ซอมบี้ | `walker` `runner` `brute` `spitter` `bloater` `golden` `titan` `pret` `krasue` |
| อาวุธ | `m4` `mp5` `spas` `ak` `awm` `m249` `flame` `bangfai` `m1911` `magnum` `uzi` `knife` `bat` `eto` `axe` |
| ของในฉาก | `barrel` `taxi` `taxig` `sedan` `tuktuk` `crate` `sandbag` `jersey` `lamp` `pole` `tree` `planter` `stall` `vending` `dumpster` `panel` `tent` `container` `flood` `shrine` `pump` `foodtruck` `clock` `tires` |

- ตัวละคร: หันหน้าไปทาง +Z ขนาดเท่าไรก็ได้ เกมปรับความสูงให้ ชื่อคลิปท่าทางต้องมีคำว่า `idle` `walk` `run` `attack` `death`
- อาวุธและของในฉาก: 1 หน่วย = 1 เมตร ของในฉากให้ฐานอยู่ที่ y = 0

**เสียง:** `assets/audio/<ชื่อ>.mp3` หรือ `.ogg`

| ชนิด | ชื่อไฟล์ |
| --- | --- |
| ปืน | `shot_m4` `shot_awm` `shot_flame` `shot_mp5` `shot_uzi` `shot_m1911` `shot_magnum` `shot_ak` `shot_m249` `shot_spas` `shot_bangfai` `reload_out` `reload_in` `shell_in` `pump` `dry` `shell` |
| ระเบิดและการโจมตี | `explosion` `boom_acid` `swing` `hit_flesh` `hit_melee` `hit_wall` `hit_metal` |
| ซอมบี้ | `zombie_a` `zombie_b` `zombie_c` `zombie_attack` `zombie_die` `runner` `boss_roar` `krasue` `spit` `splash` `slam` |
| ผู้เล่น | `hurt` `down` `revive` `heartbeat` `footstep` `pickup` `coin` `buy` `drink` |
| เหตุการณ์ | `wave_start` `wave_clear` `siren` `alarm` `zap` `supply` `barrier_hit` `barrier_down` `barrier_up` `adren_ready` `adren_on` |

รายชื่อครบอยู่ใน `src/audio/synth.ts`

## ปั้นโมเดลใหม่

ไม่ต้องทำถ้าแค่เล่นหรือ build ไฟล์ที่อบเสร็จอยู่ใน `assets/` แล้ว ต้องมี Python 3.13 กับแพ็กเกจ `bpy`, `numpy`, `pillow`

```bash
python tools/art/sets.py assets/sets cars
```

เปลี่ยน `cars` เป็น `props` `big` `weapons` ได้ ส่วนหน้าตึกใช้ `python tools/art/sets.py assets/tex facades` ใส่ `GEO=1` ข้างหน้าเพื่อดูแต่รูปทรงแบบเร็ว

## ที่มาของโมเดล

- รูปร่างคนพื้นฐาน: MakeHuman (CC0)
- ท่าเดิน วิ่ง ตี ล้ม: Mesh2Motion (CC0)
- เสื้อผ้า อุปกรณ์ อาวุธ รถ ตึก พื้นถนน และ texture ทั้งหมด สร้างในโปรเจกต์นี้

## คำสั่งอื่น

`npm test` รันเทสต์, `npm run build` สร้างไฟล์จริงใน `dist/`, `npm run build:solo` สร้างรุ่นเล่นคนเดียวที่วางบนโฮสต์ไฟล์นิ่งได้ใน `dist-single/`

กฎและโครงสร้างโค้ดอยู่ใน `CLAUDE.md`
