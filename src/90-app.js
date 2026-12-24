// ───────────────────────── App: modes, cameras, input, panels and the render loop ─────────────────────────
const $ = (s) => document.querySelector(s);
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };   // the same text again would lay the panel out again
const isTouch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const reduceMotion = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = { get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* storage unavailable */ } } };
const TZ = FIELD.tzH * 3600e3;
const localParts = (date) => { const d = new Date(date.getTime() + TZ); return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), min: d.getUTCHours() * 60 + d.getUTCMinutes() }; };
const makeDate = (y, m, d, min) => new Date(Date.UTC(y, m, d, 0, 0) - TZ + min * 60e3);
// the date box as [y, m, d]; null while it is empty or half typed. A Buddhist year (2543 to 2642) is read as its CE year
const readDateBox = (v) => { const [y, m, d] = v.split('-').map(Number), ce = y >= 2543 ? y - 543 : y; return ce >= 2000 && ce <= 2099 ? [ce, m, d] : null; };
const hhmm = (min) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(Math.floor(min % 60)).padStart(2, '0')}`;
const easeIO = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

// position relative to a runway end: s metres past its landing threshold (negative = on the approach), t metres right
function RE(id, s, t, y) { const E = RWY_END[id]; return [E.thr[1] + E.u[1] * s + E.r[1] * t, E.thr[0] + E.u[0] * s + E.r[0] * t, y]; }
// runway in use from the surface wind: 03 when the north-easterly gives a headwind on 03, otherwise 21 (19-weather.js)
const inUse = () => runwayInUse(app.wind);
const PTS = {};   // filled from the scene data in main()
// Height of the overview, m: 820, or 150 m under the lowest layer that would hide the field from there (nearer to the field then; from just under it every base
// stands on one line), 50 m at the least under a low one. A few clouds lower than that hide little and are looked over; 0: more than that, so low that there
// is no overview (setWeather and cloudView show the runway)
const OVERVIEW_M = 820, OVERVIEW_MIN_M = 120;
function overviewY(clouds) {
  const L = clouds?.layers.find((l) => { const k = cloudShare(l.cover); return k > (l.base_m - 50 < OVERVIEW_MIN_M ? 0.3 : 0.1); });
  return !L ? OVERVIEW_M : L.base_m - 50 < OVERVIEW_MIN_M ? 0 : clamp(L.base_m - 150, OVERVIEW_MIN_M, OVERVIEW_M);
}
// The view of explore after the clouds changed from `were` to `now`: null = stay, else the name of the view to go to. y: the height of the camera; own: it is
// where the viewer took it, not where the view put it. A camera that finds itself over a closed or half-closed layer it was not over before sees nothing of
// the field any more; one that was over the cloud already is there because the viewer wants it.
function cloudView(view, y, own, now, were) {
  const under = overviewY(now) ? 'overview' : 'runway', over = (c) => !!c?.layers.some((l) => cloudShare(l.cover) > 0.3 && y > l.base_m);
  if (view === 'storm') return !now?.cells.length ? under : now.cells[0].e === were?.cells[0]?.e ? null : view;
  if (view === 'overview' && !own) return under === 'runway' || Math.abs(overviewY(now) - y) > 1 ? under : null;
  return over(now) && !over(were) ? under : null;
}
// The view of the storm of the scene, from the far side of the field, 60 m up: the first storm from the ground to the top of its tower and the middle of its anvil, and to the near edge of the anvil
// where 74 degrees from edge to edge (fov) hold that: seldom for a TS at the field, whose anvil runs out of the picture. A wider angle would bend the field. low: degrees under the horizon (stormLow)
function stormView([c], low = 7) {
  const u = [c.e / c.dist_m, c.n / c.dist_m], A = c.anvil, near = c.dist_m + 900 + (A ? A.lean[0] * u[0] + A.lean[1] * u[1] - A.r_m : 0);
  const fov = clamp(low + 3 + Math.atan2(c.top_m, Math.max(near, 0.35 * c.dist_m)) * RAD, 46, 74);
  return { p: [-900 * u[0], -900 * u[1], 60], t: [-300 * u[0], -300 * u[1], 60 + 600 * Math.tan((fov / 2 - low) * DEG)], fov };
}
// the Thai point of the compass of (e, n) seen from the reference point, one of eight
function compass(e, n) { return ['ทางเหนือ', 'ทางตะวันออกเฉียงเหนือ', 'ทางตะวันออก', 'ทางตะวันออกเฉียงใต้', 'ทางใต้', 'ทางตะวันตกเฉียงใต้', 'ทางตะวันตก', 'ทางตะวันตกเฉียงเหนือ'][Math.round(wrap360(Math.atan2(e, n) * RAD) / 45) % 8]; }
// the AD 2.10 obstacle the hotspot shows (the one nearest to the field), and how far an obstacle is from the ARP
const OBST_SPOT = OBSTACLES.find((o) => o.id === 'mast61');
const obstKm = (o) => Math.hypot(o.e, o.n) / 1000;
const portrait = () => { const v = $('#viewport'); return v.clientWidth < v.clientHeight; };   // a card covers the lower part, not the left
// The buttons lie over the foot of the picture, on a phone over a tenth of it and more, up to a fifth on its side: so much more ground stands under a storm there, and the horizon over them. More than
// 13 degrees would push the top of a tower out
const stormLow = () => (portrait() ? 12 : $('#viewport').clientHeight <= 480 ? 13 : 7);
const PRESETS = {
  overview: { name: 'ภาพรวมสนาม', p: () => { const y = overviewY(app.clouds) || OVERVIEW_M, k = Math.max(0.5, y / OVERVIEW_M); return RE('03L', 1750 - 3250 * k, 120 - 1370 * k, y); }, t: () => RE('03L', 1750, 120, 0), fov: 46 },
  storm: { name: 'พายุ (CB/TCU) ในฉาก', p: () => stormView(app.clouds.cells).p, t: () => stormView(app.clouds.cells, stormLow()).t, get fov() { return stormView(app.clouds.cells, stormLow()).fov; } },
  approach: { name: 'บนแนวร่อน 3°', p: () => { const id = inUse(); return RE(id, -2600, 0, (2600 + RWY_END[id].aim) * Math.tan(3 * DEG) + 2); }, t: () => RE(inUse(), 450, 0, 0), fov: 36 },
  runway: { name: 'หัวทางวิ่ง 21R', p: () => RE('21R', -240, -14, 11), t: () => RE('21R', 900, 0, 0), fov: 46 },
  disp: { name: 'หัวทางวิ่ง 21L ที่เลื่อนเข้ามา', p: () => RE('21L', -520, 30, 30), t: () => RE('21L', 60, 0, 0), fov: 46 },
  papi: { name: 'ไฟ PAPI ทาง 21R', p: () => RE('21R', RWY_END['21R'].papi - 110, -50, 7), t: () => RE('21R', RWY_END['21R'].papi, -58, 0.6), fov: 42 },
  terminal: { name: 'อาคารผู้โดยสาร', p: () => RE('03L', 1180, -170, 160), t: () => RE('03L', 1760, -560, 8), fov: 50 },
  golf: { name: 'สนามกอล์ฟระหว่างทางวิ่ง', p: () => RE('03L', 380, 197, 75), t: () => RE('03L', 1700, 197, 0), fov: 50 },
  rail: { name: 'สถานีดอนเมืองและโทลล์เวย์', p: () => [PTS.station[0] - 330, PTS.station[1] - 160, 95], t: () => [PTS.station[0] + 40, PTS.station[1] + 40, 10], fov: 50 },
  toll: { name: 'ทางยกระดับอุตราภิมุข', p: () => [PTS.toll[0] - 330, PTS.toll[1] - 160, 95], t: () => [PTS.toll[0] + 20, PTS.toll[1] + 20, 10], fov: 50 },
  tower: { name: 'หอบังคับการบิน TWR-S', p: () => [PTS.tower[0] + 190, PTS.tower[1] - 40, 62], t: () => [PTS.tower[0], PTS.tower[1], 36], fov: 46 },
  ils: { name: 'สายอากาศ Localizer 21R', p: () => RE('21R', RWY_END['21R'].locDist - 170, 60, 22), t: () => RE('21R', RWY_END['21R'].locDist, 0, 2), fov: 46 },
  als: { name: 'ไฟนำร่อน CAT II ทาง 21R', p: () => RE('21R', -1150, -70, 26), t: () => RE('21R', -150, 0, 0), fov: 48 },
  gs: { name: 'เสา Glide path ทาง 21R', p: () => RE('21R', 230, -190, 16), t: () => RE('21R', ...RWY_END['21R'].gpST, 8), fov: 50 },
  sock: { name: 'ถุงลม', p: () => [PTS.sock[0] - 26, PTS.sock[1] - 22, 9], t: () => [PTS.sock[0], PTS.sock[1], 5.5], fov: 46 },
  hold: { name: 'จุดรอก่อนเข้าทางวิ่ง', p: () => [PTS.hold[0] - 40, PTS.hold[1] - 30, 14], t: () => [PTS.hold[0], PTS.hold[1], 0], fov: 48 },
  north: { name: 'บ่อน้ำด้านเหนือ', p: () => RE('21R', -300, -300, 260), t: () => [1150, 1900, 0], fov: 50 },
  mil: { name: 'ลานจอดฝั่งตะวันออก', p: () => RE('03R', 1300, 60, 110), t: () => RE('03R', 1800, 260, 5), fov: 50 },
  cargo: { name: 'คลังสินค้าด้านใต้', p: () => RE('03L', 80, -140, 90), t: () => RE('03L', 480, -430, 6), fov: 50 },
  obst: { name: 'สิ่งกีดขวางที่ประกาศใน AIP', p: () => [OBST_SPOT.e - 130, OBST_SPOT.n - 110, 72], t: () => (portrait() ? [OBST_SPOT.e - 10, OBST_SPOT.n + 12, 0] : [OBST_SPOT.e - 38, OBST_SPOT.n + 46, 34]), fov: 50 },   // the mast above the card (its pin clear of the view's name), or right of it
  dvor: { name: 'DVOR/DME BKK', p: () => [DVOR.e - 48, DVOR.n - 40, 24], t: () => [DVOR.e, DVOR.n, 4], fov: 46 },
  bts: { name: 'รถไฟฟ้าบนถนนพหลโยธิน', p: () => [PTS.bts[0] - 250, PTS.bts[1] - 200, 80], t: () => [PTS.bts[0], PTS.bts[1], 12], fov: 50 },
};
// the last sentence of the PAPI hotspot, one per siting (setPapiSiting in 20-flight.js; research round 3, task R3-7)
const PAPI_SPOT_T = {
  aip: 'ตอนนี้วางตาม AIP: คำนวณจาก MEHT ที่ AIP ประกาศ ซึ่งเหนือหัวทางวิ่งสูงกว่าแนวร่อน 3.3 ถึง 5.1 ม. เครื่องฝึกที่บินตาม ILS จึงเห็น PAPI แสดงต่ำในช่วงท้ายของการร่อน และเมื่อผ่านหัวทางวิ่งอาจเห็นแดงทั้งสี่ดวง',
  tc: 'ตอนนี้วางแบบ Transport Canada: คำนวณจาก MEHT ที่มุม 2°48′ (มุมของดวง 2°50′ ลบ 2′) PAPI จึงอยู่ไกลออกไปอีกราว 5 ม. และเครื่องฝึกที่บินตาม ILS เห็น PAPI ต่ำเร็วกว่าแบบตาม AIP',
  ils: 'ตอนนี้วางให้ตรงกับ ILS: แนว 3° ของ PAPI ทับทางที่ตาของเครื่องฝึกผ่านเมื่อสายอากาศอยู่บนแนวร่อน ตามหลักการประสาน PAPI กับ ILS ของ Transport Canada (AC 302-009) ที่เผื่อความสูงของตาเหนือสายอากาศ จึงอยู่เลยจุดกำเนิดแนวร่อนไปราว 11 ม. (FAA วาง PAPI ที่จุดกำเนิดแนวร่อน ±10 ม.) ถ้าบินอยู่บนแนวร่อนจะเห็นขาวสองแดงสองจนถึงหัวทางวิ่ง แต่ไม่ใช่การจัดวางตาม MEHT ที่ AIP ของดอนเมืองประกาศ',
};
const SPOTS = [
  { id: 'rwyL', n: 'ทางวิ่ง 03L/21R', p: () => RE('03L', 1850, 0, 0.5), v: 'overview', t: `ทางวิ่งฝั่งตะวันตกติดอาคารผู้โดยสาร ยาว 3,700 ม. กว้าง 60 ม. ทิศจริง ${brgText(RWY_END['03L'].hdg, 1)}° และ ${brgText(RWY_END['21R'].hdg, 1)}° (คำนวณจากพิกัดหัวทางวิ่ง) ทิศแม่เหล็ก ${brgText(magHeading(RWY_END['03L'].hdg), 1)}° และ ${brgText(magHeading(RWY_END['21R'].hdg), 1)}° (MAG VAR ${MAGVAR.text} ตาม AIP ปี ${MAGVAR.year}) เลขทางวิ่งและ course ในแผนภูมิใช้ทิศแม่เหล็ก มีไฟกึ่งกลางทุก 30 ม. ตลอดความยาว ปลายทั้งสองด้านเป็นผิวคอนกรีต (217 ม. ด้าน 03L และ 122 ม. ด้าน 21R) ส่วนกลางเป็นแอสฟัลต์`, f: ['3,700 × 60 ม.', 'ILS CAT II ทาง 21R', 'ILS CAT I ทาง 03L'] },
  { id: 'rwyR', n: 'ทางวิ่ง 03R/21L', p: () => RE('03R', 1750, 0, 0.5), v: 'overview', t: 'ทางวิ่งฝั่งตะวันออก ยาว 3,500 ม. กว้าง 45 ม. แนวกลางห่างจากทางวิ่ง 03L/21R ราว 394 ม. (คำนวณจากพิกัดหัวทางวิ่ง) ทาง 21L มี ILS CAT I ส่วนทาง 03R ใช้การร่อนแบบ RNP ทางวิ่งนี้ไม่มีไฟกึ่งกลาง', f: ['3,500 × 45 ม.', 'ILS ทาง 21L', 'RNP ทาง 03R'] },
  { id: 'disp', n: 'หัวทางวิ่ง 21L ที่เลื่อนเข้ามา', p: () => RE('21L', -175, 0, 0.5), v: 'disp', t: 'หัวทางวิ่ง 21L อยู่ลึกจากปลายผิวทาง 350 ม. เครื่องที่ลงทาง 21L จึงมีระยะลงจอด 3,150 ม. ช่วงก่อนหัวทางวิ่งใช้วิ่งขึ้นได้แต่ห้ามแตะพื้น ทาสีลูกศรชี้ไปยังเส้นหัวทางวิ่ง และไฟขอบช่วงนี้เป็นสีแดงเมื่อมองจากทิศที่ร่อนเข้า', f: ['เลื่อน 350 ม.', 'ระยะลงจอด 3,150 ม.', 'ไฟขอบสีแดง'] },
  { id: 'thr', n: 'เครื่องหมายหัวทางวิ่ง 21R', p: () => RE('21R', 25, 0, 0.5), v: 'runway', t: `ทางวิ่งกว้าง 60 ม. ใช้แถบหัวทางวิ่ง 16 แถบ (ทางวิ่งกว้าง 45 ม. ใช้ 12 แถบ) ถัดมาเป็นตัวอักษร R ที่บอกว่าเป็นทางวิ่งด้านขวาของคู่ขนาน แล้วจึงเป็นเลข 21 ที่มาจากทิศแม่เหล็กราว ${brgText(magHeading(RWY_END['21R'].hdg))}° ความสูงหัวทางวิ่งนี้คือ ${RWY_END['21R'].thrElev.toFixed(1)} ม. เหนือระดับน้ำทะเล (${THR_ELEV_SRC}) ส่วนพื้นในฉากเป็นพื้นราบ`, f: ['16 แถบ', 'R = ด้านขวา', 'เลขสูง 9 ม.'] },
  { id: 'aim', n: 'จุดเล็งและพื้นที่แตะพื้น', p: () => RE('21R', 425, -13, 0.5), v: 'runway', t: 'แถบใหญ่สองแถบเริ่มที่ 400 ม. จากหัวทางวิ่ง แถบคู่ทุก 150 ม. ลดจำนวนลง 3-3-2-2-1-1 จนถึง 1,050 ม. ทาง 21R ยังมีไฟฝังพื้นในพื้นที่แตะพื้นยาว 900 ม. ตาม AIP', f: ['จุดเล็ง 400 ม.', '3-3-2-2-1-1', 'ไฟ TDZ 900 ม.'] },
  { id: 'papi', n: 'ไฟ PAPI', p: () => RE('21R', RWY_END['21R'].papi, -58, 1.6), v: 'papi', t: () => 'ไฟ 4 ดวงทั้งสองข้างทางวิ่ง ตั้งมุม 2°30′ 2°50′ 3°10′ 3°30′ เห็นขาวสองแดงสองแปลว่าอยู่บนแนวร่อน 3° สีในภาพคำนวณจากมุมที่กล้องมองจริง AIP ประกาศความสูงตาเหนือหัวทางวิ่ง (MEHT) แต่ไม่ประกาศระยะจากหัวทางวิ่ง ระยะในฉากจึงเป็นค่าประมาณ และเลือกได้สามแบบในหน้าตั้งค่าการฝึก ' + PAPI_SPOT_T[FIELD.papiSiting], f: ['สองข้างทางวิ่ง', 'แนวร่อน 3°', 'MEHT 65.42 ft (21R)'] },
  { id: 'als', n: 'ไฟนำร่อน CAT II', p: () => RE('21R', -450, 0, 6), v: 'als', t: 'ทาง 21R มีไฟนำร่อนยาว 900 ม. แถบไฟขวางที่ 150 และ 300 ม. แถวไฟแดงสองข้างช่วงใกล้หัวทางวิ่ง และไฟกะพริบวิ่งเข้าหาทางวิ่ง ทาง 21L ยาว 900 ม. แบบ CAT I ส่วน 03L และ 03R เป็นแบบสั้น 420 และ 300 ม. ลองตั้งเวลาเป็นกลางคืนเพื่อดู', f: ['900 ม. (21R/21L)', 'ไฟกะพริบนำทาง', 'SALS 420/300 ม.'] },
  { id: 'loc', n: 'Localizer IBKK', p: () => { const l = llToNE(...RWY_END['21R'].appr.loc); return [l[1], l[0], 4]; }, v: 'ils', t: 'แถวสายอากาศ Localizer ของ ILS ทาง 21R ตั้งเลยปลายทางวิ่งด้าน 03L ออกไปราว 300 ม. ส่งสัญญาณแนวกลางทางวิ่งที่ความถี่ 109.3 MHz', f: ['IBKK 109.3 MHz', 'ILS CAT II'] },
  { id: 'gs', n: 'เสา Glide path 21R', p: () => RE('21R', ...RWY_END['21R'].gpST, 15.5), v: 'gs', t: 'เสาสายอากาศแนวร่อน 3° ห่างหัวทางวิ่ง 21R 333 ม. และเยื้องจากแนวกลาง 120 ม. ตาม AIP (ในฉากวางตามพิกัดสายอากาศใน AIP ซึ่งต่างจากค่านี้ไม่กี่เมตร) ความสูงของแนวร่อนเมื่อผ่านหัวทางวิ่ง (RDH) 54 ft', f: ['GP 332.0 MHz', 'RDH 54 ft'] },
  { id: 'term', n: 'อาคารผู้โดยสาร 1 และ 2', p: () => [PTS.term[0], PTS.term[1], 26], v: 'terminal', t: 'อาคาร 1 (ระหว่างประเทศ) อยู่ด้านเหนือ อาคาร 2 (ในประเทศ) อยู่ด้านใต้ ต่อกันเป็นแนวยาวขนานทางวิ่ง มีอาคารเทียบเครื่องบินยื่นออกไปหาลานจอด เลขหลุมจอดตามเลข pier เช่น 21–26 และ 31–36 ความสูงอาคารในฉากเป็นค่าประมาณ เครื่องบินที่จอดเป็นแบบทั่วไปไม่มีลายสายการบิน', f: ['อาคาร 1 ระหว่างประเทศ', 'อาคาร 2 ในประเทศ'] },
  { id: 'golf', n: 'สนามกอล์ฟกานตรัตน์', p: () => RE('03L', 1500, 197, 2), v: 'golf', t: 'สนามกอล์ฟ 18 หลุมในแถบหญ้าระหว่างทางวิ่งทั้งสอง แฟร์เวย์เรียงยาวขนานทางวิ่ง', f: ['18 หลุม', 'ระหว่างทางวิ่ง'] },
  // about 550 m: a footprint box of 296 × 503 m (docs/research/05-airport-city/5c-city.md, OpenStreetMap) along a line bearing about 028°
  { id: 'station', n: 'สถานีดอนเมือง (สายสีแดง)', p: () => [PTS.station[0], PTS.station[1], 26], v: 'rail', t: 'สถานียกระดับยาวราว 550 ม. (ค่าประมาณ) ชั้นล่างเป็นชานชาลารถไฟทางไกล ชั้นบนเป็นรถไฟฟ้าสายสีแดง มีทางเดินลอยฟ้าข้ามถนนวิภาวดีรังสิตไปอาคารผู้โดยสาร 1', f: ['ยาว ≈ 550 ม.', '8 ชานชาลา'] },
  { id: 'toll', n: 'ทางยกระดับอุตราภิมุข', p: () => [PTS.toll[0], PTS.toll[1], 17], v: 'toll', t: 'ดอนเมืองโทลล์เวย์ยกสูงราว 15 ม. เหนือถนนวิภาวดีรังสิต วิ่งขนานไปตามหน้าอาคารผู้โดยสาร ใต้ทางยกระดับเป็นถนนระดับพื้น', f: ['สูง ≈ 15 ม.', '6–8 ช่องจราจร'] },
  { id: 'twr', n: 'หอบังคับการบิน', p: () => [PTS.tower[0], PTS.tower[1], 52], v: 'tower', t: 'แผนผังสนามบินใน AIP มีหอบังคับการบินสองจุด คือ TWR-S ด้านใต้ และ TWR-N บนอาคาร AIS/MET ด้านเหนือ ไฟสัญญาณสนามบินอยู่บนยอด TWR-S กะพริบขาวสลับเขียวทุก 3 วินาที ความสูงของหอในฉากเป็นค่าประมาณ', f: ['หอ 118.1 MHz', 'ภาคพื้น 121.9 MHz', 'TWR-S · TWR-N'] },
  { id: 'north', n: 'บ่อน้ำด้านเหนือ', p: () => [1150, 1900, 3], v: 'north', t: 'บ่อน้ำขนาดใหญ่สามบ่อทางเหนือของปลายทางวิ่ง 21 ตามแผนที่ OpenStreetMap ทางซ้ายมือเป็นพื้นที่ซ่อมบำรุงอากาศยาน', f: ['3 บ่อ'] },
  { id: 'mil', n: 'ลานจอดฝั่งตะวันออก', p: () => RE('03R', 1800, 240, 6), v: 'mil', t: 'แผนผัง AIP ระบุพื้นที่ทางตะวันออกของทางวิ่ง 03R/21L เป็นลานจอดและอาคารของฝ่ายทหาร ในฉากนี้แสดงเป็นอาคารและลานจอดแบบทั่วไปเท่านั้น', f: ['แสดงแบบทั่วไป'] },
  { id: 'obst', n: 'สิ่งกีดขวาง AD 2.10', p: () => [OBST_SPOT.e, OBST_SPOT.n, OBST_SPOT.hgt + 3], v: 'obst', t: `AIP AD 2.10 ประกาศสิ่งกีดขวางรอบสนาม ${OBSTACLES.length} รายการ ทุกรายการมีไฟ (ในฉากเป็นไฟสีแดง) ในภาพคือเสาวิทยุ ${OBST_SPOT.hgt} ม. ${compass(OBST_SPOT.e, OBST_SPOT.n)}ของจุดอ้างอิงสนามบิน ${obstKm(OBST_SPOT).toFixed(1)} กม. ที่เหลือห่าง ${[Math.min, Math.max].map((f) => f(...OBSTACLES.filter((o) => o !== OBST_SPOT).map(obstKm)).toFixed(1)).join(' ถึง ')} กม. แนวร่อนเข้าและแนวไต่ออกไม่มีสิ่งกีดขวางประกาศไว้ ตำแหน่งและความสูงมาจาก AIP รูปทรง ความกว้าง และชนิดของไฟเป็นค่าประมาณ`, f: OBSTACLES.map((o) => `${o.type === 'mast' ? 'เสา' : 'อาคาร'} ${o.hgt} ม.`) },
  { id: 'dvor', n: 'DVOR/DME BKK', p: () => [DVOR.e, DVOR.n, DVOR.antH + 2], v: 'dvor', t: `สถานี DVOR/DME BKK ความถี่ ${DVOR.freq} MHz (CH ${DVOR.ch}) อยู่ก่อนถึงหัวทางวิ่ง 03L ${Math.round(-rwyST(RWY_END['03L'].rwy, DVOR.e, DVOR.n)[0])} ม. ห่างแนวกลางไปทางขวา ${Math.round(rwyST(RWY_END['03L'].rwy, DVOR.e, DVOR.n)[1])} ม. นักบินใช้อ้าง radial (ทิศแม่เหล็กจากสถานี) และระยะ DME เช่น จุดตรวจ VOR ของ AIP ที่จุดรอทางวิ่ง 21R บน TWY B (north) คือ R-023 ระยะ 2.2 NM บนแผงเครื่องวัดของโหมดฝึก radial เป็นค่าประมาณ ต่างจากค่าที่ประกาศได้ 1–2° เพราะ AIP AD 2.19 ไม่ได้ให้ค่า declination ของสถานี รูปทรงและขนาดของสถานีก็เป็นค่าประมาณ`, f: [`${DVOR.freq} MHz`, `CH ${DVOR.ch}`, 'H24'] },
  { id: 'sock', n: 'ถุงลม', p: () => [PTS.sock[0], PTS.sock[1], 7], v: 'sock', t: `AIP ระบุถุงลมห่างหัวทางวิ่ง ${WDI[0].end} ${WDI[0].s} ม. และห่างแนวกลาง ${WDI[0].left} ม. อยู่ระหว่างทางวิ่งสองเส้น อีกอันอยู่ทางซ้ายของหัวทางวิ่ง ${WDI[1].end} ห่างแนวกลาง ${WDI[1].left} ม. (AIP ไม่บอกระยะตามแนวทางวิ่ง ในฉากวางตรงหัวทางวิ่ง) มีไฟส่องตอนกลางคืน ในฉากถุงลมหันตามลมที่ตั้งไว้ในแผงด้านข้าง`, f: [`${WDI[0].s} ม. จาก THR ${WDI[0].end}`, 'กางเต็ม ≈ 15 kt'] },
  { id: 'hold', n: 'จุดรอก่อนเข้าทางวิ่ง', p: () => [PTS.hold[0], PTS.hold[1], 0.6], v: 'hold', t: 'เส้นเหลืองทึบสองเส้นอยู่ฝั่งทางขับ เส้นประสองเส้นอยู่ฝั่งทางวิ่ง ในฉากวางห่างแนวกลางทางวิ่ง 90 ม. ตามมาตรฐาน ICAO ห้ามล้ำเส้นทึบจนกว่าหอบังคับการบินอนุญาต', f: ['90 ม. (ICAO)', 'Pattern A'] },
  { id: 'cargo', n: 'คลังสินค้า', p: () => RE('03L', 480, -430, 12), v: 'cargo', t: 'อาคารคลังสินค้าและโรงเก็บอยู่ทางใต้ของอาคาร 2 ตามแผนผังสนามบินใน AIP ความสูงอาคารในฉากเป็นค่าประมาณจากขนาดฐาน', f: ['ด้านใต้ของสนาม'] },
  { id: 'bts', n: 'รถไฟฟ้าบนถนนพหลโยธิน', p: () => [PTS.bts[0], PTS.bts[1], 21], v: 'bts', t: 'ทางยกระดับรถไฟฟ้าสายสีเขียววิ่งบนถนนพหลโยธินทางตะวันออกของสนามบิน ในฉากมีสองสถานีใกล้สนาม', f: ['ทางยกระดับ', '2 สถานีในฉาก'] },
];

const app = {
  mode: 'explore', q: qualityKey(store.get('afl-quality', null) ?? /^#q=(\w+)$/.exec(location.hash)?.[1], isTouch),   // a level of QUALITY (28-quality.js); #q=low where the browser keeps nothing for the page
  view: 'overview', trainCam: 'chase', camPick: { any: null, man: null }, cueSaid: false, lookSaid: false, spot: null, looks: 0,   // camPick: the cameras the viewer picked in this visit (startCam); looks: how often the picture came back into sight
  wind: { fromDeg: 40, kt: 9 }, visIdx: 5, cloudIdx: 1,
  hud: store.get('afl-hud', '1') === '1', landing: true,   // the HUD (per viewer); the landing light of the aircraft flown
  train: { state: 'setup', scn: 'xr', dist: 5556, start: 'land', pilot: 'ap', assist: true, autoThr: true, warp: 1, warpRun: 1, rwy: '03L', type: 'trainer', scene: 'straight' },
  wx: { ...WX_DEFAULT },   // OAT, QNH, dew point of the flights and the briefing (setWeather sets them from app.wxs)
  wxs: null,               // the WeatherState in use (19-weather.js), null = the default day
  cloudBase: store.get('afl-cloudbase', 'metar') === 'lcl' ? 'lcl' : 'metar',   // the base of clouds that no report gives (cloudBaseFt, 13-clouds.js): the viewer's choice
  input: { x: 0, y: 0, rud: 0, thr: 0.25, brake: 0, trim: 0 }, keys: new KeyState(), pin: new PilotInput(), padIndex: null,
};
// visibility (MOR, m); 500 m to 3 km are the morning fog and haze of research round 4 (§1, §5.7)
const VIS = [500, 1500, 3000, 5000, 10000, 20000, 40000], VIS_T = ['500 ม.', '1.5 กม.', '3 กม.', '5 กม.', '10 กม.', '20 กม.', '40 กม.'];
// The steps of the cloud slider: the amounts of a METAR, on the default day and on a WeatherState alike. The default day has FEW, the usual lowest layer of VTBD
// (04-weather.md §2.5), at the base of the rule chosen (cloudBaseFt)
const CLOUD_AMT = [null, 'FEW', 'SCT', 'BKN', 'OVC'], CLOUD_T = CLOUD_AMT.map((a) => (a ? wxAmtTh(a) : 'ไม่มี'));

async function main() {
  patchShaderChunks();
  const viewport = $('#viewport'), canvas = $('#gl'), hud = $('#hud'), hctx = hud.getContext('2d');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  } catch (e) { throw Object.assign(new Error('เบราว์เซอร์นี้เปิด WebGL2 ไม่ได้ เปิดการเร่งด้วยฮาร์ดแวร์ (hardware acceleration) ในการตั้งค่าเบราว์เซอร์ หรือใช้ Chrome หรือ Safari รุ่นล่าสุด'), { th: true, cause: e }); }
  const Q = QUALITY[app.q];
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.6;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(48, 1, 0.5, 80000);
  SU.uNoise.value = makeNoiseTexture(256);
  const sky = new SkySystem(renderer, scene, Q), skyPlain = Q.sky === 'lut' && !sky.lut;   // skyPlain: this device cannot draw the sky of its level
  sky.sun.shadow.mapSize.set(Q.shadow, Q.shadow);
  const setMsg = window.__step;
  // the other aircraft types of the training pane (plan C1), fetched beside the scene data and checked at once; this
  // promise never rejects (a failed card disables its entry), and it is awaited after the trainer is set below
  const cardsP = loadCards(AIRCRAFT_TYPES.filter((id) => id !== 'trainer'), acFromCard);
  const data = await loadData((f) => setMsg(`กำลังโหลดข้อมูลสนามบินดอนเมือง… ${Math.round(f * 100)}%`));
  // the aircraft flown (plan B3): AC is empty until this runs, and no Flight or Aircraft exists before it
  // (acFromCard's English message goes to the console; the page names only the card path in error.path)
  try { setAircraft(data.aircraft); } catch (e) {
    console.error(e);
    throw Object.assign(new Error(`ข้อมูลเครื่องบินใน aircraft/trainer.json ใช้ไม่ได้${e.path ? ` (ค่าที่ขาดหรือผิดรูปแบบ: ${e.path})` : ''} ลองโหลดหน้านี้ใหม่`), { th: true });
  }
  // every type's card and what acFromCard made of it ({ error } for a card that failed); the saved choice (per viewer)
  // comes back when its card is good, else the trainer
  const TYPES = { trainer: { card: data.aircraft, ac: acFromCard(data.aircraft) }, ...(await cardsP) };
  // The experimental airliners (plan C4, AIRLINER_TYPES of 22-types.js): their cards are fetched only while the Thai
  // switch รุ่นทดลอง is on (remembered per viewer), and each flies at the mass and engine rating the viewer chose
  // (owner decision OD-RATINGS: the card's default until changed; not remembered between visits)
  app.train.exp = store.get('afl-exp', '0') === '1';
  app.train.opts = {};
  let linersP = null;
  const loadLiners = () => (linersP ??= loadCards(AIRLINER_TYPES, acFromCard).then((r) => {
    for (const [id, x] of Object.entries(r)) if (x.card || !TYPES[id]?.card) TYPES[id] = x;   // a retry never takes a good card away
    if (Object.values(r).some((x) => x.error)) linersP = null;   // a failure is tried again at the next switch-on
    return r;
  }));
  if (app.train.exp && AIRLINER_TYPES.includes(store.get('afl-type', 'trainer'))) await loadLiners();   // else they come behind the scene (showLiners)
  const isLiner = (id) => AIRLINER_TYPES.includes(id);
  // an airliner is judged by the light aircraft's standard until plan M3 gives it its own: say so wherever the standard is shown
  const levelNote = () => (isLiner(app.train.type) ? ' · เป็นเกณฑ์ของเครื่องบินเล็ก ใช้กับเครื่องบินโดยสารไปก่อน' : '');
  // the unit of a speed the training screens show (plan C4): an airliner card has no speeds.ias_cas, so its kias() is KCAS
  const spdUnit = (id = app.train.type) => (isLiner(id) ? 'KCAS' : 'KIAS');
  const typeOk = (id) => Object.hasOwn(TYPES, id) && !!TYPES[id].card && (!isLiner(id) || app.train.exp);
  // acFromCard's options for a type: {} for the trainer and the light aircraft (as before plan C4), the chosen mass and
  // rating for an airliner
  const typeOpts = (id) => {
    const o = (isLiner(id) && app.train.opts[id]) || {};
    return { ...(o.mass !== undefined ? { mass: o.mass } : {}), ...(o.rating !== undefined ? { rating: o.rating } : {}) };
  };
  app.train.type = store.get('afl-type', 'trainer');
  if (!typeOk(app.train.type)) app.train.type = 'trainer';
  app.train.level = store.get('afl-level', 'ppl');   // the standard the landing is judged by (plan D3)
  if (!Object.hasOwn(EV_LEVEL, app.train.level)) app.train.level = 'ppl';
  setMsg('กำลังสร้างสนามบินและเมืองรอบสนาม…');
  await new Promise((r) => requestAnimationFrame(r));
  setPapiSiting(store.get('afl-papi', 'aip'));   // where the PAPI stand: the trainee's last choice (training setup)
  const field = buildAirfield(scene, renderer, data, app.q);
  const city = buildCity(scene, data, field, app.q);
  const lights = buildAirfieldLights(scene, field, city, data);
  const ac3 = buildAircraft(); scene.add(ac3.group); ac3.quality = app.q;
  // The one place that switches the aircraft after start (one global AC, 20-flight.js): the card's numbers and the
  // generic model fitted to it (22-types.js modelSpec) or the type's own (71-model.js). A Flight advances only under the type it was built with:
  // setMode puts the trainer back for explore and the chosen type for training, and builds a new Flight for it.
  // setAircraft also re-solves the PAPI siting in use for the new eye and antenna (setPapiSiting; only `ils` moves), so
  // the housings, the light sprites and the hotspot pin are placed again, as a siting button does. An airliner's mass
  // and rating (chooseOpt) come here too; they do not move its eye or antenna (acFromCard reads both from the card's
  // geometry alone), so the PAPI stays where it was.
  let flownType = 'trainer';   // the type AC holds, named by the PAPI hint of the setup
  function useType(id) {
    const T = TYPES[id]; setAircraft(T.card, typeOpts(id)); ac3.fit(modelSpec(id, T.card, AC)); flownType = id;
    field.placePapi(); lights.placePapi();
    const sp = SPOTS.find((x) => x.id === 'papi'), P = sp.p(); sp.w = W3(P[0], P[1], P[2]);
    if (app.spot === 'papi') $('#cardP').textContent = spotText(sp);
  }
  // points of interest from the scene data
  {
    const hv = data.af.hall.flatMap((h) => h.o); PTS.term = [hv.reduce((s, p) => s + p[0], 0) / hv.length, hv.reduce((s, p) => s + p[1], 0) / hv.length];
    PTS.station = city.station; PTS.tower = [field.towerTop.x, -field.towerTop.z]; PTS.sock = field.sockPos[0];
    const holds = (field.holds || []).filter((h) => h.rwy === '03L/21R' && h.s > 1200 && h.s < 2800);
    const R = RUNWAYS[0], west = holds.filter((h) => rwyST(R, h.e, h.n)[1] < 0);
    const hp = (west[0] || holds[0] || (field.holds || [])[0] || { e: 0, n: 0 }); PTS.hold = [hp.e, hp.n];
    let best = null; for (const p of data.af.tollway) { const d = Math.hypot(p[0] - PTS.term[0], p[1] - PTS.term[1]); if (!best || d < best.d) best = { d, p }; } PTS.toll = best.p;
    const b = llToNE(13.9180, 100.6217); PTS.bts = [b[1], b[0]];
  }
  // apron flood lights (real lights on at night) on the masts mid-apron, four of them (two at the low level)
  const nightAmb = new THREE.HemisphereLight(0x9fb3ff, 0x262320, 0); scene.add(nightAmb);
  const R0 = RUNWAYS[0];
  const floods = field.masts.slice(Math.max(0, Math.floor(field.masts.length / 2) - Q.floods / 2)).slice(0, Q.floods).map(([e, n]) => {
    const L = new THREE.SpotLight(0xf3f1ff, 0, 0, 62 * DEG, 0.6, 2);
    L.position.set(e, 29.4, -n); L.target.position.set(e + R0.r[1] * 90, 0, -(n + R0.r[0] * 90)); scene.add(L, L.target); return L;
  });
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.maxPolarAngle = 89 * DEG; controls.minDistance = 4; controls.maxDistance = 30000;
  controls.zoomSpeed = 0.9; controls.rotateSpeed = 0.55;

  // ── time, weather ──
  const today = localParts(new Date());
  app.date = makeDate(today.y, today.m, today.d, 16 * 60 + 40);
  function applyTime() {
    sky.setTime(app.date);   // the light map follows in frame() (sky.updateEnv, at most every 250 ms)
    const lp = localParts(app.date);
    $('#inTime').value = lp.min; $('#outTime').textContent = hhmm(lp.min); $('#clkTime').textContent = hhmm(lp.min); $('#inTime').setAttribute('aria-valuetext', hhmm(lp.min) + ' น.');
    $('#inDate').value = `${lp.y}-${String(lp.m + 1).padStart(2, '0')}-${String(lp.d).padStart(2, '0')}`;
    const sp = sky.sunPos; $('#roElev').textContent = `${sp.elev.toFixed(1)}°`; $('#roAz').textContent = `${sp.az.toFixed(0)}°`;
    $('#clkSun').textContent = `${sp.elev.toFixed(0)}° · ${sp.az.toFixed(0)}°`;
    refreshWx();
  }
  // visibility (MOR, m) and cloud cover now: the weather state's, else the viewer's sliders
  const visNow = () => (app.wxs ? app.wxs.visibility_m : VIS[app.visIdx]);
  const cloudNow = (rule = app.cloudBase) => cloudScene(app.wxs, { cover: CLOUD_AMT[app.cloudIdx], ...app.wx, wind: app.wind, rule, features: QUALITY_BUILT[app.q] });
  const imcNow = () => !!app.wxs && wxImc(app.wxs, app.cloudBase);   // IMC by the clouds in the picture: the brief, the circuits and the gates of a flight go by it
  let cloudsWere = null;   // the clouds before the last change (keepOverview)
  function applyWeather(relight = true) {   // false before applyTime, which makes the light itself (3 to 50 ms)
    cloudsWere = app.clouds; app.clouds = cloudNow(); sky.setWeather({ clouds: app.clouds, visibility: visNow(), relight });
    $('#outVis').textContent = VIS_T[app.visIdx]; $('#outCloud').textContent = CLOUD_T[app.cloudIdx];
    $('#outWdir').textContent = `${String(app.wind.fromDeg).padStart(3, '0')}°T`; $('#outWkt').textContent = `${app.wind.kt} kt`;
    $('#roRwy').textContent = runwayWhy(app.wxs ? app.wxs.wind : app.wind);
    let vis = app.visIdx, cloud = app.cloudIdx;
    if (app.wxs) {   // the outputs print the state's own values, the sliders stand at the nearest step
      const got = cloudReported(app.wxs), top = ['OVC', 'BKN', 'SCT', 'FEW'].map((a) => got.find((c) => c.amt === a && !c.amtEst) ?? got.find((c) => c.amt === a)).find(Boolean), amt = top?.amt ?? null, far = (v) => Math.abs(Math.log(v / visNow()));
      vis = VIS.reduce((a, v, i) => (far(v) < far(VIS[a]) ? i : a), 0); cloud = CLOUD_AMT.indexOf(amt);
      $('#outVis').textContent = wxVisTh(visNow()); $('#outCloud').textContent = app.wxs.vv_ft !== null ? 'มองไม่เห็นฟ้า (VV)' : top?.amtEst ? `ไม่ทราบปริมาณ (ฉากใช้ ${amt})` : !top && cloudScene(app.wxs).cells.length ? 'มีแต่ CB/TCU' : CLOUD_T[cloud];
      [$('#outWdir').textContent, $('#outWkt').textContent] = wxWindCode(app.wxs).map((t, i) => (i ? t + ' kt' : t));
    }
    for (const [i, o] of [['#inWdir', '#outWdir'], ['#inWkt', '#outWkt'], ['#inVis', '#outVis'], ['#inCloud', '#outCloud']]) $(i).setAttribute('aria-valuetext', $(o).textContent);
    $('#inWdir').value = app.wind.fromDeg % 360; $('#inWkt').value = app.wind.kt; $('#inVis').value = vis; $('#inCloud').value = cloud;
  }
  const lightsOnF = () => (sky.state.night > 0.22 || visNow() <= LIGHTS_DAY_VIS_M ? 1 : 0);
  // The weather state in use (plans B10 and B11): a scene, the statistics, a pasted METAR or an edit of one, from the panels of
  // 86-wxui.js. It sets the air, wind, visibility, cloud and the scene clock, recommends the runway and a training wind of its
  // own, and starts new flights; null puts back the default day with the viewer's own wind, visibility, cloud (visIdx and
  // cloudIdx are never touched), clock (unless it was moved since), training wind and runway. edit: a slider moved, so the
  // clock and the training wind stay. Never under a running training flight: returns false.
  const wxPanels = [], refreshWx = () => { for (const p of wxPanels) p.refresh(); };
  let wxKeep = null;
  function setWeather(state, edit = false) {
    if (app.mode === 'train' && app.train.state !== 'setup') return false;
    if (!state && !app.wxs) return true;
    const T = app.train, was = inUse(), sameWay = circuitPick() && (circuitDef() || rwyMoved) && T.rwy.slice(0, 2) === was.slice(0, 2);
    const advised = app.wxs && (T.rwy === was || sameWay);   // the training runway is still the one recommended, or the end that lands the same way and has the circuit (flown, or refused since)
    if (state && !app.wxs) wxKeep = { wind: app.wind, scn: T.scn, rwy: T.rwy, date: app.date, set: null };
    const back = !state && app.date === wxKeep.set;   // the clock is still the one a state set (its handlers make a new Date)
    app.wxs = state; app.wx = wxAir(state);
    app.wind = state ? { fromDeg: state.wind.fromDeg, kt: state.wind.kt } : wxKeep.wind;
    if (state && !edit) {
      T.scn = 'wx'; T.rwy = inUse(); rwyMoved = false;
      app.date = wxKeep.set = state.source === 'metar' ? new Date(state.issued ?? Date.now()) : makeDate(localParts(app.date).y, state.month - 1, state.day, state.localMin);
    } else if (state) { if (advised) T.rwy = inUse(); } else {
      if (T.scn === 'wx') T.scn = wxKeep.scn;
      if (advised) T.rwy = wxKeep.rwy;
      if (back) app.date = wxKeep.date;
    }
    const clock = (state && !edit) || back;
    applyWeather(!clock); if (clock) applyTime(); else refreshWx();
    if (!edit || inUse() !== was) app.demo = null;   // the next frame of explore builds one
    // from high up or far out the field is lost in fog (an empty picture): look from the runway, as the wx screenshots do; and
    // the approach view follows the runway in use to its other end
    const blind = state && !edit && (state.visibility_m < 2000 || !overviewY(app.clouds)) && ['overview', 'approach'].includes(app.view);
    if (blind) app.view = 'runway';
    if (app.mode === 'explore' && (blind || (app.view === 'approach' && inUse() !== was))) setView(app.view); else keepOverview();
    if (app.mode === 'train') { fitRunway(); refreshSetup(); previewFlight(); }
    return true;
  }

  // ── camera handling ──
  const tween = { on: false }; let placed = null;   // placed: where the last view put the camera
  const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3();
  function flyTo(pr, instant = false) {
    const P = typeof pr.p === 'function' ? pr.p() : pr.p, Tg = typeof pr.t === 'function' ? pr.t() : pr.t;
    const p = W3(P[0], P[1], P[2]), t = W3(Tg[0], Tg[1], Tg[2]); placed = p;
    if (instant || reduceMotion) { camera.position.copy(p); controls.target.copy(t); camera.fov = pr.fov; camera.updateProjectionMatrix(); tween.on = false; return; }
    Object.assign(tween, { on: true, k: 0, dur: 1.6, p0: camera.position.clone(), t0: controls.target.clone(), f0: camera.fov, p1: p, t1: t, f1: pr.fov });
  }
  function setView(name, instant) {
    app.view = name; const pr = PRESETS[name]; if (!pr) return;
    controls.maxPolarAngle = (name === 'storm' ? 135 : 89) * DEG;   // the storm is looked up at
    $('#viewName').textContent = pr.name; flyTo(pr, instant); renderDock();
  }
  // The clouds changed: the overview goes to its new height, and a camera they would shut off from the field comes down under them (cloudView)
  function keepOverview() {
    const own = !placed || (!tween.on && camera.position.distanceTo(placed) > 1), to = cloudView(app.view, tween.on ? placed.y : camera.position.y, own, app.clouds, cloudsWere);
    if (app.mode !== 'explore') { if (app.view === 'storm' ? !app.clouds.cells.length : ['overview', 'approach'].includes(app.view) && !overviewY(app.clouds)) app.view = overviewY(app.clouds) ? 'overview' : 'runway'; return; }   // explore opens on it
    if (!to) return;
    if (to !== 'storm' && (to !== app.view || own)) { selectSpot(null); toast('เมฆใหม่บังสนามจากจุดที่กล้องอยู่ จึงย้ายกล้องลงมาใต้เมฆ', 3400); }
    setView(to);
  }
  function renderDock() {
    const dock = $('#dock'), now = app.mode === 'explore' ? app.view : app.trainCam;
    if (dock.dataset.mode === app.mode) { for (const b of dock.children) b.setAttribute('aria-pressed', String(b.dataset.id === now)); return; }   // the same buttons, so the keyboard and the sideways scroll stay where they are
    dock.dataset.mode = app.mode; dock.replaceChildren();
    const list = app.mode === 'explore'
      ? [['overview', 'ภาพรวม'], ['approach', 'แนวร่อน'], ['terminal', 'อาคารผู้โดยสาร'], ['runway', 'หัวทางวิ่ง'], ['golf', 'สนามกอล์ฟ'], ['rail', 'สถานี/โทลล์เวย์'], ['als', 'ไฟนำร่อน']]
      : [['chase', 'ไล่หลัง'], ['cockpit', 'ห้องนักบิน + HUD'], ['tower', 'จากหอบังคับการบิน'], ['side', 'ข้างทางวิ่ง'], ['free', 'หมุนรอบเครื่อง']];
    for (const [id, label] of list) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = label; b.dataset.id = id;
      b.setAttribute('aria-pressed', String(id === now));
      b.onclick = () => { if (app.mode === 'explore') { setView(id); selectSpot(null); } else pickCam(id); };
      dock.appendChild(b);
    }
  }
  const TRAIN_CAM_NAMES = { chase: 'กล้องไล่หลัง', cockpit: 'ห้องนักบิน · HUD', tower: 'มองจากหอบังคับการบิน', side: 'ข้างทางวิ่ง ใกล้จุดแตะพื้น', free: 'หมุนรอบเครื่อง' };
  // the fictional trainer seats two in tandem and its camera sits in the front seat; the plan C1 types seat side by side
  const trainCamName = (id) => (id === 'cockpit' && app.train.type === 'trainer' ? 'ห้องนักบินหน้า · HUD' : TRAIN_CAM_NAMES[id]);
  function setTrainCam(id) {
    app.trainCam = id; $('#viewName').textContent = trainCamName(id); renderDock();
    controls.enabled = id === 'free'; viewport.dataset.cam = id;
    if (id === 'free') { controls.target.copy(ac3.group.position); camera.position.copy(ac3.group.position).add(tmpV.set(-18, 7, 14).multiplyScalar(freeFar = ac3.viewScale || 1)); tween.on = false; camera.fov = 50; camera.updateProjectionMatrix(); }   // not the long lens the tower and side cameras leave behind
    seatUi(); chase.init = false; app.camWas = null;
  }
  // a camera the viewer picks (button, C, gamepad), not one the page turns to; for a hand flight only what is picked in one, or in its setup, counts;
  // the orbit camera is for a look round and leaves the last pick as it was
  function pickCam(id) {
    if (id !== 'free') { app.camPick.any = id; if ((app.train.state === 'setup' || app.train.state === 'fly') && app.flight && app.flight.pilot === 'man') app.camPick.man = id; }
    setTrainCam(id);
  }
  function replayOver() { if (app.camWas) setTrainCam(app.camWas); }   // the replay turned from the cockpit to the runway side: back, unless another camera was picked meanwhile
  const chase = { pos: new THREE.Vector3(), init: false };
  let freeFar = 1;   // the viewScale the free camera's distance was set for

  // ── hotspots: pins in the view + list in the panel + floating card ──
  const pinEls = SPOTS.map((sp, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'pin'; b.tabIndex = -1; b.setAttribute('aria-label', sp.n); b.setAttribute('aria-pressed', 'false');
    b.innerHTML = `<span><i>${i + 1}</i><b>${sp.n}</b></span>`; b.onclick = () => selectSpot(sp.id, true);
    $('#pins').appendChild(b); const P = sp.p(); sp.w = W3(P[0], P[1], P[2]); return b;
  });
  SPOTS.forEach((sp, i) => { const b = document.createElement('button'); b.type = 'button'; b.innerHTML = `<i>${String(i + 1).padStart(2, '0')}</i>${sp.n}`; b.setAttribute('aria-pressed', 'false'); b.onclick = () => { selectSpot(sp.id, true); intoSight(viewport); }; $('#spotList').appendChild(b); sp.li = b; });
  function spotText(sp) { return typeof sp.t === 'function' ? sp.t() : sp.t; }   // a spot's text may follow a setting (PAPI)
  function selectSpot(id, fly) {
    app.spot = id;
    SPOTS.forEach((sp, i) => { const on = sp.id === id; pinEls[i].setAttribute('aria-pressed', String(on)); sp.li.setAttribute('aria-pressed', String(on)); });
    const sp = SPOTS.find((x) => x.id === id);
    const card = $('#card');
    if (!sp) { card.hidden = true; return; }
    card.hidden = false;   // before its text, which a screen reader reads only from a card already shown
    $('#cardT').textContent = sp.n; $('#cardP').textContent = spotText(sp); $('#cardP').scrollTop = 0;
    $('#cardF').innerHTML = sp.f.map((x) => `<span>${x}</span>`).join('');
    if (fly) setView(sp.v);
  }
  const closeSpot = () => { const sp = SPOTS.find((x) => x.id === app.spot); selectSpot(null); if (sp) (isFs() ? $('#btnFs') : sp.li).focus({ preventScroll: true }); };   // the list is inert in full screen
  $('#cardX').onclick = closeSpot;   // Escape too (below, with full screen)

  // ── panels: explore controls ──
  const segTime = $('#segTime');
  for (const [lab, min] of [['เช้า', 6 * 60 + 35], ['กลางวัน', 12 * 60], ['เย็น', 17 * 60 + 35], ['กลางคืน', 19 * 60 + 40], ['ตอนนี้', -1]]) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = lab;
    b.onclick = () => { const lp = localParts(app.date); if (min < 0) app.date = new Date(); else app.date = makeDate(lp.y, lp.m, lp.d, min); applyTime(); };
    segTime.appendChild(b);
  }
  $('#inTime').oninput = (e) => { const lp = localParts(app.date); app.date = makeDate(lp.y, lp.m, lp.d, +e.target.value); applyTime(); };
  $('#inDate').onchange = (e) => { const p = readDateBox(e.target.value); if (!p) return; app.date = makeDate(p[0], p[1] - 1, p[2], localParts(app.date).min); applyTime(); };
  $('#inDate').onblur = (e) => { if (!readDateBox(e.target.value)) applyTime(); };   // left empty or half typed: the scene's date again
  $('#inWdir').oninput = (e) => { if (app.wxs) return void setWeather(wxEdit(app.wxs, { wind: { fromDeg: +e.target.value } }), true); const was = inUse(); app.wind.fromDeg = +e.target.value; applyWeather(); newEnd(was); };
  $('#inWkt').oninput = (e) => { if (app.wxs) return void setWeather(wxEdit(app.wxs, { wind: { kt: +e.target.value } }), true); const was = inUse(); app.wind.kt = +e.target.value; applyWeather(); newEnd(was); };
  function newEnd(was) { if (app.mode !== 'explore' || inUse() === was) return; app.demo = null; if (app.view === 'approach') setView('approach'); }   // the approach view follows the runway in use, as in setWeather
  $('#inVis').oninput = (e) => { if (app.wxs) return void setWeather(wxEdit(app.wxs, { visibility_m: VIS[+e.target.value] }), true); app.visIdx = +e.target.value; applyWeather(); };
  $('#inCloud').oninput = (e) => { if (app.wxs) return void setWeather(wxEdit(app.wxs, { cloud: CLOUD_AMT[+e.target.value] }), true); app.cloudIdx = +e.target.value; applyWeather(); refreshWx(); keepOverview(); };
  // the weather panel of each pane (86-wxui.js)
  const wxApi = { state: () => app.wxs, set: (s) => setWeather(s), clock: () => { const lp = localParts(app.date); return { month: lp.m + 1, min: lp.min }; }, runway: () => inUse(), features: QUALITY_BUILT[app.q], clouds: cloudNow, base: () => app.cloudBase, still: () => !!sky.clouds.cb?.calm?.matches,
    // the panel stands in explore and in the setup only, so no flight runs under a change of rule; the setup's flight is made again: a low overcast of the LCL is IMC
    setBase: (rule) => { app.cloudBase = rule; store.set('afl-cloudbase', rule); applyWeather(); refreshWx(); keepOverview(); if (app.mode === 'train') { fitRunway(); refreshSetup(); previewFlight(); } } };
  // The panel's button. A layer, a single near cloud, the haze or the dark can hide most of the storm (of one under a BKN only the base and the rain show): so say where it is
  function lookAtStorm() {
    const [c] = app.clouds.cells; setView('storm'); selectSpot(null); intoSight(viewport);
    toast(`${c.type} อยู่กลางภาพ ห่างราว ${wxNum(c.dist_m / 1000)} กม. (ค่าประมาณ) · ถ้ามองไม่เห็น อาจเป็นเพราะชั้นเมฆ หมอก หรือความมืดบังอยู่`, 5000);
  }
  wxPanels.push(mountWeather($('#wxExplore'), wxApi, { open: matchMedia('(min-width: 1001px)').matches, look: lookAtStorm }), mountWeather($('#wxTrain'), wxApi));   // details open beside the scene, closed under it (phone) and in the long training setup
  for (const b of $('#segQ').querySelectorAll('button')) {
    b.setAttribute('aria-pressed', String(b.dataset.q === app.q));
    b.title = QUALITY[b.dataset.q].hint;
    b.onclick = () => { if (b.dataset.q === app.q) return; store.set('afl-quality', b.dataset.q); if (store.get('afl-quality', null) !== b.dataset.q) location.replace('#q=' + b.dataset.q); toast('กำลังโหลดใหม่ตามคุณภาพที่เลือก…'); setTimeout(() => location.reload(), 300); };
  }
  $('#qHint').textContent = Q.hint + (skyPlain ? ` · แต่${SKY_PLAIN}` : '');
  // snapshot via the downloads capability (button appears only where saving is possible)
  (async () => {
    try {
      if (!window.claude || typeof window.claude.use !== 'function') return;
      const dl = await window.claude.use('downloads'); if (!dl) return;
      const btn = $('#btnShot'); btn.hidden = false;
      btn.onclick = () => {
        // as before every picture (drawFrame): on a phone this button stands far under the picture, and while that is out of sight nothing of it is drawn
        sky.updateLuts(camera); sky.clouds.draw(camera); renderer.render(scene, camera);
        // the picture is a Produced Work of the OSM-derived data: it carries the ODbL notice (src/85-shot.js)
        const src = renderer.domElement, shot = document.createElement('canvas');
        shot.width = src.width; shot.height = src.height;
        const g = shot.getContext('2d');
        g.drawImage(src, 0, 0);
        stampCredit(g, shot.width, shot.height);
        shot.toBlob(async (blob) => {
          if (!blob) return;
          try { await dl.save({ filename: `airfield-lab-${hhmm(localParts(app.date).min).replace(':', '')}.png`, data: blob }); toast('บันทึกภาพแล้ว'); }
          catch (err) { if (err && err.code !== 'declined') toast('บันทึกภาพไม่ได้ในหน้านี้'); }
        }, 'image/png');
      };
    } catch (e) { /* no capability */ }
  })();

  // ── panels: training ──
  // Aircraft type (plan C1, research round 2 task item 10): the trainer and the six light aircraft of data/aircraft/ in
  // the order of AIRCRAFT_TYPES (22-types.js). typeInfo writes the Thai text; school names come from the card, so they
  // are set as text, never as HTML. A card that failed to load shows its Thai error and cannot be chosen.
  // An airliner's text is that of the mass and rating chosen (acFromCard again with them).
  const typeInfoOf = (id) => { const T = TYPES[id] || {}; return typeInfo(id, T.card, T.card && isLiner(id) ? acFromCard(T.card, typeOpts(id)) : T.ac, !!typeModel(id)); };
  function fillTypeButton(b) {
    const id = b.dataset.type, wait = isLiner(id) && !TYPES[id]?.card && linersP;
    const T = wait ? { error: 'กำลังโหลด…' } : TYPES[id] || { error: isLiner(id) ? 'ยังไม่ได้โหลด' : `โหลด aircraft/${id}.json ไม่ได้` }, info = typeInfoOf(id);
    const nm = document.createElement('b'), em = document.createElement('em'), sp = document.createElement('span');
    nm.textContent = info.name; em.textContent = info.em; sp.textContent = T.card ? info.span : T.error;
    b.replaceChildren(nm, em, sp); b.disabled = !T.card;
  }
  for (const id of [...AIRCRAFT_TYPES, ...AIRLINER_TYPES]) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.type = id; b.setAttribute('aria-pressed', 'false');
    b.hidden = isLiner(id) && !app.train.exp;
    fillTypeButton(b);
    b.onclick = () => selectType(id);
    $('#typeList').appendChild(b);
  }
  // the switch รุ่นทดลอง: shows the airliners (fetching their cards the first time); off puts the trainer back if an
  // airliner was chosen
  $('#chkExp').checked = app.train.exp;
  async function showLiners() { const p = loadLiners(), fill = () => { for (const b of $('#typeList').children) if (isLiner(b.dataset.type)) fillTypeButton(b); }; fill(); await p; fill(); }
  if (app.train.exp) showLiners();
  $('#chkExp').onchange = async (e) => {
    app.train.exp = e.target.checked; store.set('afl-exp', app.train.exp ? '1' : '0');
    for (const b of $('#typeList').children) if (isLiner(b.dataset.type)) b.hidden = !app.train.exp;
    if (app.train.exp) await showLiners();
    else if (isLiner(app.train.type)) selectType('trainer');
    if (app.mode === 'train') refreshSetup();   // the cards may arrive after the user went back to explore, which flies the trainer
  };
  // an airliner's mass and engine rating (OD-RATINGS), offered by its card; a new choice rebuilds the preview flight
  function chooseOpt(key, v) {
    const id = app.train.type;
    if (!isLiner(id) || app.mode !== 'train' || app.train.state !== 'setup') return;
    app.train.opts[id] = { ...app.train.opts[id], [key]: v };
    useType(id); refreshSetup(); previewFlight();
  }
  function writeExpOpts() {
    const id = app.train.type, card = isLiner(id) && TYPES[id] ? TYPES[id].card : null;
    $('#expOpts').hidden = !card;
    if (!card) return;
    const seg = (el, list, cur, label, key) => {
      const at = [...el.children].indexOf(document.activeElement);   // the keyboard stays on the button pressed
      el.replaceChildren(...list.map((v) => {
        const b = document.createElement('button'); b.type = 'button'; b.textContent = label(v);
        b.setAttribute('aria-pressed', String(v === cur)); b.onclick = () => chooseOpt(key, v); return b;
      }));
      if (el.children[at]) el.children[at].focus({ preventScroll: true });
    };
    const ms = massOptions(card), rs = ratingOptions(card);
    seg($('#segMass'), ms, AC.m, (m) => `${m.toLocaleString('en-US')} kg`, 'mass');
    seg($('#segRating'), rs, (app.train.opts[id] && app.train.opts[id].rating) || rs[0], ratingName, 'rating');
    $('#ratingRow').hidden = !rs.length;
  }
  // A type is chosen only before a flight (the setup pane); in explore, which always flies the trainer, the choice is
  // only remembered for the next training flight (window.__app.setType of test/shots.mjs may call it there).
  function selectType(id) {
    if (!typeOk(id) || (app.mode === 'train' && app.train.state !== 'setup')) return false;
    app.train.type = id; store.set('afl-type', id);
    if (app.mode === 'train') { useType(id); fitRunway(); refreshSetup(); previewFlight(); $('#viewName').textContent = trainCamName(app.trainCam); }
    return true;
  }
  // the type's notes as lines of text, then its links (DOM nodes, not HTML built from card data)
  function writeTypeNote(info) {
    const el = $('#typeNote'); el.replaceChildren();
    info.notes.forEach((t) => { if (t === info.warn) return; if (el.firstChild) el.append(document.createElement('br')); el.append(t); });   // folded; what the Autopilot does with an airliner stays in sight
    $('#typeWarn').textContent = info.warn || ''; $('#typeWarn').hidden = !info.warn;
    info.links.forEach((l, i) => {
      el.append(i ? ' · ' : document.createElement('br'));
      const a = document.createElement('a'); a.href = l.href; a.target = '_blank'; a.rel = 'noopener'; a.textContent = l.text; el.append(a);
    });
    $('#typeMore').hidden = !info.notes.length && !info.links.length;
  }
  // The scene (plan D6): a straight-in approach or one of the circuits of 22-circuit.js, which the trainer and the light types
  // have; an airliner flies straight in whatever was chosen before, and so does every type in a weather state a circuit cannot
  // be flown in (circuitWhy: IMC, or too much wind). The choice stays when the type or the weather changes.
  const circuitPick = () => (CIRCUIT_TYPES[app.train.type] && VTBD_CIRCUITS.find((d) => d.id === app.train.scene)) || null;
  function circuitWhy() {
    const id = app.train.type; if (!app.wxs || imcNow()) return circuitRefused(id, { imc: !!app.wxs });
    return circuitRefused(id, { air: circuitAir(new Flight({ wind: scnOf(app.train.scn), ...app.wx }).ac, TYPES[id].card, id) });
  }
  const circuitDef = () => (circuitWhy() ? null : circuitPick());
  // the runway end in use, moved to one the circuit has: in a weather state the one that lands the same way
  let rwyMoved = false;   // it stands where a circuit put it, not where the viewer or the weather did
  function fitRunway() {
    const T = app.train, c = circuitDef(); if (c && !c.ends.includes(T.rwy)) { T.rwy = (app.wxs && c.ends.find((e) => e.slice(0, 2) === T.rwy.slice(0, 2))) || c.ends[0]; rwyMoved = true; }
    setActiveRunway(T.rwy); buildScnCards();
  }
  function pickRunway(id) { app.train.rwy = id; rwyMoved = false; setActiveRunway(id); buildScnCards(); refreshSetup(); previewFlight(); }
  for (const d of [{ id: 'straight', name: 'ร่อนตรง (straight-in)' }, ...VTBD_CIRCUITS]) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.s = d.id;
    b.innerHTML = `<b>${d.name}</b><em>${d.tag || ''}</em><span></span>`;
    b.onclick = () => { app.train.scene = d.id; fitRunway(); refreshSetup(); previewFlight(); };
    $('#sceneList').appendChild(b);
  }
  function writeScenes(circ) {
    const T = CIRCUIT_TYPES[app.train.type], why = circuitWhy(), held = why && circuitPick();
    for (const b of $('#sceneList').children) {
      const d = VTBD_CIRCUITS.find((x) => x.id === b.dataset.s);
      b.setAttribute('aria-pressed', String(b.dataset.s === (circ ? circ.id : 'straight'))); b.disabled = !!d && !!why;
      b.lastChild.textContent = !d ? 'เริ่มบน final ในแนวร่อน 3°' : why ? (d === VTBD_CIRCUITS[0] ? why : 'บินไม่ได้ตอนนี้ ด้วยเหตุผลเดียวกัน') : `ฝั่งตะวัน${d.side === 'E' ? 'ออก' : 'ตก'}ของสนาม · เริ่มกลาง downwind ที่ ${fmt(CIRCUIT_CLASS[T.cls].hP_ft)} ft`;
    }
    for (const b of $('#rwyList').children) b.disabled = !!circ && !circ.ends.includes(b.dataset.r);
    // a wind this rough is a danger for every type, straight in or round a circuit it still allows (WX_ROUGH_W20)
    const windy = windW20(scnOf(app.train.scn)) >= WX_ROUGH_W20 && 'ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง แม้ออโต้ไพลอตก็อาจกระแทกพื้นหรือออกนอกแนว ควรเลือกลมที่เบากว่า (ค่าประมาณจากการลองบินในซิม)';
    const txt = [circ && 'บิน downwind → base → final แล้วลงจอดเอง แผงมุมขวาบนบอกขา ความสูง ความเร็ว หัว และจุดเลี้ยวถัดไป', held && `เลือก${held.name} ไว้ แต่บินวงจรในอากาศนี้ไม่ได้ เที่ยวนี้จึงร่อนตรงแทน วงจรจะกลับมาเองเมื่ออากาศเปลี่ยน`, windy].filter(Boolean).join(' · ');
    $('#sceneTxt').textContent = txt; $('#sceneTxt').className = windy ? 'hint alert' : 'hint'; $('#sceneTxt').hidden = !txt; $('#distBlk').hidden = !!circ; $('#pilotTxt').hidden = !circ;
  }
  // the brief of the circuit the flight will fly: drawn for the same wind and air
  function writeCircBrief(circ) {
    const el = $('#circBrief'); el.hidden = !circ; if (!circ) return;
    const c = new Flight(flightOpts()).run.c, B = circuitBrief(c), LEG = { abeam: 'ข้างหัวทางวิ่ง' };
    el.innerHTML = `<h2>${B.title}</h2><svg class="cmap" viewBox="0 0 330 150" role="img" aria-label="แผนที่วงจร ขาร่อนลงไปทางขวา">${circuitSvg(c, 330, 150, 18, { labels: true })}</svg>`
      + `<table class="legs"><tr><th>ช่วง</th><th>หัว °M</th><th>ft</th><th>KIAS</th><th>แฟลป</th><th>เวลา</th></tr>${B.rows.map((r) => `<tr><td>${LEG[r.k] || r.k}</td><td>${r.hdg}</td><td>${fmt(r.ft)}</td><td>${r.kias}</td><td>${r.flaps}</td><td>${Math.floor(r.t / 60)}:${String(r.t % 60).padStart(2, '0')}</td></tr>`).join('')}</table>`
      + `<p class="hint">ค่าตอนเริ่มช่วง หัวรวมมุมแก้ลมแล้ว${scnOf(app.train.scn).vary ? ' ตามทิศลมเฉลี่ย ทิศลมจริงแกว่งไปมา ให้บินตามวงกลมบน HUD' : ''}</p><details class="more"><summary>หมายเหตุของวงจร ${B.notes.length} ข้อ</summary><ul>${B.notes.map((n) => `<li>${n}</li>`).join('')}</ul></details>`;
  }
  const RWY_INFO = {
    '21R': ['ILS CAT II · IBKK 109.3', '3,700 × 60 ม. · ไฟกึ่งกลางและ TDZ'],
    '21L': ['ILS CAT I · IDMG 110.3', 'หัวทางวิ่งเลื่อน 350 ม. · ระยะลงจอด 3,150 ม.'],
    '03L': ['ILS CAT I · IBKD 109.7', '3,700 × 60 ม. · ไฟนำร่อน 420 ม.'],
    '03R': ['RNP · แนวร่อนสังเคราะห์ 3°', '3,500 × 45 ม. · ไม่มีไฟกึ่งกลาง'],
  };
  for (const id of ['21R', '21L', '03L', '03R']) {
    const b = document.createElement('button'); b.type = 'button'; b.dataset.r = id;
    b.innerHTML = `<b>ทางวิ่ง ${id}</b><em>${RWY_INFO[id][0]}</em><span>${RWY_INFO[id][1]}</span>`;
    b.onclick = () => pickRunway(id);
    $('#rwyList').appendChild(b);
  }
  // PAPI siting (setPapiSiting in 20-flight.js): the housings, the light sprites, the pin and papiSeen move at once
  // (AC is the type chosen for training, so the hint names it: the eye of a plan C1 card is at its antenna, an airliner's
  // (plan C7) 1.00 to 2.79 m above it at 0° pitch, so 0.89 to 2.79 m above the beam when the antenna is on it)
  function papiSiteText(id) {
    const E = RWY_END[id], m = FIELD.papiSiting, d = `PAPI ทาง ${id} ห่างหัวทางวิ่ง ${E.papi.toFixed(1)} ม.`, onPath = E.appr.kind === 'ILS' ? 'บน ILS' : 'บนแนวร่อน RNP';
    const who = flownType === 'trainer' ? 'เครื่องฝึก' : ` ${typeInfoOf(flownType).name} `;   // a Latin name between spaces
    if (m === 'ils') return `${d} ค่าประมาณ: แนว 3° ของ PAPI ทับทางที่ตาของ${who}ผ่าน (ตาอยู่เหนือแนวร่อน ${eyeAboveBeam(AC, 0, FIELD.gs).toFixed(2)} ม.) เมื่อบินอยู่บน${E.appr.kind === 'ILS' ? 'แนวร่อน ILS' : 'แนวร่อน RNP 3° (ทางนี้ไม่มี ILS)'} จึงเห็นขาวสองแดงสองจนถึงหัวทางวิ่ง ตามหลักการของ Transport Canada (AC 302-009) ระยะเปลี่ยนตามแบบเครื่องบิน ตำแหน่งนี้ไม่ใช่การจัดวางตาม AIP`;
    if (m === 'tc') return `${d} ค่าประมาณ: AIP ประกาศ MEHT แต่ไม่ประกาศระยะ แบบนี้ใช้มุม 2°48′ ตาม Transport Canada จึงไกลกว่าแบบตาม AIP ${(E.papi - E.papiSites.aip).toFixed(1)} ม. ${onPath} จะเห็น PAPI ต่ำเร็วกว่าแบบตาม AIP`;
    const low = E.meht - (E.aim * Math.tan(FIELD.gs * DEG) + eyeAboveBeam(AC, 0, FIELD.gs));   // the eye of the type flown over the threshold, below MEHT
    return `${d} ค่าประมาณ: AIP ประกาศ MEHT แต่ไม่ประกาศระยะ ระยะนี้ทำให้ตาที่ความสูง MEHT เหนือหัวทางวิ่งเห็นดวง 2°50′ ที่มุม 2°50′ พอดี ${onPath} ตาของ${who}ผ่านหัวทางวิ่งต่ำกว่า MEHT ${low.toFixed(1)} ม. จึงเห็น PAPI ต่ำในช่วงท้าย`;
  }
  for (const b of $('#segPapi').querySelectorAll('button')) b.onclick = () => {
    store.set('afl-papi', setPapiSiting(b.dataset.papi));
    field.placePapi(); lights.placePapi();
    const sp = SPOTS.find((x) => x.id === 'papi'), P = sp.p(); sp.w = W3(P[0], P[1], P[2]);
    if (app.spot === 'papi') $('#cardP').textContent = spotText(sp);
    refreshSetup();
  };
  // the training winds: the four fixed scenarios and, while a weather state is in use, its own wind (key wx)
  const scnKeys = Object.keys(SCENARIOS);
  const scnOf = (k) => (k === 'wx' ? { ...wxWind(app.wxs), code: wxWindCode(app.wxs).join('/'), vary: wxWindRange(app.wxs) !== null, vrb: app.wxs.wind.vrb } : SCENARIOS[k]);
  const windTxt = (sc) => (!sc.kt ? 'สงบ' : sc.code ?? `${String(windFrom(sc)).padStart(3, '0')}°T/${sc.kt}`);
  // turbulence word from W20 against MIL-F-8785C light 15 / moderate 30 / severe 45 kt (01-flight-physics/08-wind.md §8.1,
  // §8.17 item 3): xl's 22 kt is light, not moderate
  const turbWord = (w) => (w >= 45 ? 'ปั่นป่วนรุนแรง' : w >= 30 ? 'ปั่นป่วนปานกลาง' : w > 0 ? 'ปั่นป่วนเล็กน้อย' : '');
  function buildScnCards() {
    const on = document.activeElement, held = on && on.closest && on.closest('#scnList') ? on.dataset.k : null;   // the keyboard stays on its card
    $('#scnList').innerHTML = '';
    for (const k of app.wxs ? ['wx', ...scnKeys] : scnKeys) {
      const sc = scnOf(k), from = windFrom(sc); const b = document.createElement('button'); b.type = 'button'; b.dataset.k = k;
      const xw = sc.kt * Math.sin((from - FIELD.rwyHdg) * DEG), hw = sc.kt * Math.cos((from - FIELD.rwyHdg) * DEG);
      const tw = turbWord(windW20(sc));
      // VRB: the direction wanders 90° to either side (wxWindVar), so the whole wind can come across
      const parts = sc.vrb ? `ลมขวางได้ถึง ${Math.round(sc.kt)} kt` : `${Math.round(hw) < 0 ? 'ลมส่งท้าย' : 'ลมปะทะหน้า'} ${Math.abs(Math.round(hw))} kt · ลมขวาง ${Math.abs(Math.round(xw))} kt`;
      b.innerHTML = `<b>${k === 'wx' ? 'ลมตามสภาพอากาศ' : sc.label}</b><em>${windTxt(sc)}${sc.kt ? ' kt' : ''}</em><span>${sc.kt ? `${parts}${tw ? ' · ' + tw : ''}${sc.vary ? ' · ทิศแปรปรวน' : ''}` : tw ? `ไม่มีลม · ${tw}` : 'ไม่มีลม ไม่มีความปั่นป่วน'}</span>`;
      b.onclick = () => { app.train.scn = k; const c = circuitDef(); if (c && !c.ends.includes(app.train.rwy)) fitRunway(); refreshSetup(); previewFlight(); };   // a circuit may come back with a weaker wind
      $('#scnList').appendChild(b); if (k === held) b.focus({ preventScroll: true });
    }
  }
  buildScnCards();
  for (const b of $('#segDist').querySelectorAll('button')) b.onclick = () => { app.train.dist = +b.dataset.d; refreshSetup(); previewFlight(); };
  for (const b of $('#segLevel').querySelectorAll('button')) b.onclick = () => { app.train.level = b.dataset.level; store.set('afl-level', app.train.level); refreshSetup(); };
  // How the aircraft is set at the start (plan G3): ready to land, as ever, or clean, where the pilot puts the gear and the flaps out on
  // the way in. That is for a hand flight, so choosing it chooses one; why it cannot be flown now is said beside it, and the choice waits
  for (const b of $('#segStart').querySelectorAll('button')) b.onclick = () => { app.train.start = b.dataset.start; if (app.train.start === 'clean') app.train.pilot = 'man'; refreshSetup(); previewFlight(); };
  function writeStart(circ) {
    const no = cleanRefused(app.train.dist, !!circ), on = cleanOn(circ), [land, clean] = $('#segStart').children, B = on ? cleanBrief(new Flight(flightOpts()), spdUnit(), imcNow() ? 1000 : EV_TH.gate_hi_ft) : null;
    clean.disabled = !!no; clean.textContent = AC.levers.gear.retract ? 'ตั้งเอง: ล้อเก็บ แฟลปยังไม่กาง' : 'ตั้งเอง: แฟลปยังไม่กาง'; clean.setAttribute('aria-pressed', String(on)); land.setAttribute('aria-pressed', String(!on));
    $('#cleanTxt').textContent = no ? (app.train.start === 'clean' ? `เลือกตั้งเองไว้ แต่เที่ยวนี้เริ่มแบบพร้อมลงจอด: ${no}` : `ตั้งเองยังไม่ได้: ${no}`) : on ? `เริ่มที่ ${B.start} ต้องครบ${B.by} ตามลำดับ ${B.todo}${app.train.autoThr ? ' · คันเร่งอัตโนมัติลดความเร็วให้ตามแฟลปที่เลือก' : ''}` : 'ตั้งเองคือบินเองและกางล้อกับแฟลประหว่างร่อน ให้ครบก่อนถึงจุดตรวจ';
    return B;
  }
  for (const b of $('#segPilot').querySelectorAll('button')) b.onclick = () => { app.train.pilot = b.dataset.p; refreshSetup(); previewFlight(); };
  $('#chkAssist').onchange = (e) => { app.train.assist = e.target.checked; if (!app.train.assist) { app.train.autoThr = false; $('#chkAt').checked = false; } refreshSetup(); previewFlight(); };
  $('#chkAt').onchange = (e) => { app.train.autoThr = e.target.checked; refreshSetup(); previewFlight(); };
  for (const b of $('#segWarp').querySelectorAll('button')) b.onclick = () => { app.train.warp = +b.dataset.w; refreshLive(); };
  const TR_TIMES = [['กลางวัน', 11 * 60], ['เย็น', 17 * 60 + 35], ['กลางคืน', 19 * 60 + 40]];
  for (const [lab, min] of TR_TIMES) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = lab; b.dataset.min = min;
    b.onclick = () => { const lp = localParts(app.date); app.date = makeDate(lp.y, lp.m, lp.d, min); applyTime(); refreshSetup(); };
    $('#segTrTime').appendChild(b);
  }
  function refreshSetup() {
    const info = typeInfoOf(app.train.type), circ = circuitDef();
    for (const b of $('#typeList').children) b.setAttribute('aria-pressed', String(b.dataset.type === app.train.type));
    writeScenes(circ); writeCircBrief(circ);
    const B = writeStart(circ);
    $('#trLede').textContent = circ ? info.lede.replace(/ เริ่มบนแนวร่อน.*$/, ' เริ่มกลางขา downwind บินระดับและ trim แล้ว') : B ? info.lede.replace(/ เริ่มบนแนวร่อน.*$/, ` เริ่มบนแนวร่อน 3° ${B.start} กางเองระหว่างเข้า`) : info.lede; writeTypeNote(info); writeExpOpts();
    for (const b of $('#typeList').children) if (isLiner(b.dataset.type) && b.dataset.type === app.train.type) fillTypeButton(b);   // its mass
    for (const b of $('#scnList').children) b.setAttribute('aria-pressed', String(b.dataset.k === app.train.scn));
    for (const b of $('#rwyList').children) b.setAttribute('aria-pressed', String(b.dataset.r === app.train.rwy));
    $('#trEyebrow').textContent = circ ? `${circ.name} · ทางวิ่ง ${FIELD.rwy} ดอนเมือง · ${circ.tag}` : `ฝึกร่อนลงจอด · ${FIELD.appr} ทางวิ่ง ${FIELD.rwy} ดอนเมือง`;
    for (const b of $('#segDist').children) b.setAttribute('aria-pressed', String(+b.dataset.d === app.train.dist));
    for (const b of $('#segPapi').children) b.setAttribute('aria-pressed', String(b.dataset.papi === FIELD.papiSiting));
    $('#papiSiteTxt').textContent = papiSiteText(app.train.rwy);
    for (const b of $('#segLevel').children) b.setAttribute('aria-pressed', String(b.dataset.level === app.train.level));
    const L = EV_LEVEL[app.train.level], W = evWindow(FIELD.aim, app.train.level);
    const man = !!circ || app.train.pilot === 'man';
    for (const b of $('#segPilot').children) { b.setAttribute('aria-pressed', String((b.dataset.p === 'man') === man)); b.disabled = !!circ && b.dataset.p === 'ap'; }
    const curMin = localParts(app.date).min;
    for (const b of $('#segTrTime').children) b.setAttribute('aria-pressed', String(Math.abs(+b.dataset.min - curMin) < 1));
    $('#chkAssist').disabled = !man; $('#chkAt').disabled = !man || !app.train.assist;
    const sc = scnOf(app.train.scn), wx = app.wx, qnh = wx.qnh ?? P0_HPA;   // no QNH = 1013.25 hPa, as in Flight
    // humid air at the field from QNH (research round 4, 04-weather.md §6.1, ATM-5); the old dry rule read ~420 ft low.
    // QNH is shown as a METAR gives it, rounded down to a whole hPa (ICAO Annex 3 App. 3)
    const da = densityAltitudeFt(airDensity(fieldPressure(qnh, FIELD.elev), wx.oatC, wx.dewC));
    // the runway as the AIP gives it: course magnetic (MAG VAR of AD 2.2), threshold elevation, declared distances (AD 2.13)
    const E = RWY_END[FIELD.rwy], D = E.declared;
    const rwyCells = [['ทางวิ่ง (course)', `${FIELD.rwy} · ${brgText(magHeading(FIELD.rwyHdg))}°M`],
      [`ความสูงหัวทางวิ่ง (${THR_ELEV_SRC})`, `${E.thrElev.toFixed(1)} ม. (${fmt(E.thrElev / FT)} ft) · ฉากใช้พื้นราบ`, 2],
      ['ระยะประกาศ (declared distances) ตาม AIP', `TORA ${fmt(D.tora)} · TODA ${fmt(D.toda)} · ASDA ${fmt(D.asda)} · LDA ${fmt(D.lda)} ม.`, 3]];
    // Vref (VLS on an Airbus card) and Vapp as the HUD shows them (plan C3: KIAS from the card's table; plan C5: the speeds the
    // flight will fly at this mass and in this wind, 'fixed' cards the card's own figures); whole knots
    const V = Approach.brief({ wind: sc, atOn: !man || app.train.autoThr });   // an Airbus: with its ground speed mini at 500 ft
    const vb = new Evaluator(V, { level: app.train.level }).speedBand(300);   // at the gates, before the speed comes down to Vref
    rwyCells.unshift([`ช่วงแตะพื้นเต็มคะแนน (${L.name})`, `${fmt(W.from)}–${fmt(W.to)} ม. จากหัวทางวิ่ง`, 2], [V.extra >= 0.5 ? 'ที่ 500 ft (รวม GS mini)' : 'ความเร็วที่จุดตรวจ', `${fmt(vb[0])}–${fmt(vb[1])} ${spdUnit()}`]); if (B) rwyCells.unshift(['ตั้งเครื่องเอง: เริ่มที่', B.start, 3], [`ต้องครบ${B.by}`, B.todo, 3]);
    $('#brief').innerHTML = [['แบบ', info.name, 2], ['มวล (ค่าประมาณ)', `${fmt(AC.m)} kg`], [V.label, `${fmt(V.Vref)} ${spdUnit()}`], [V.kind === 'airbus' ? 'VAPP' : V.kind === 'fixed' && V.Keep ? 'Vapp (รวม gust)' : 'Vapp', `${fmt(V.Vapp)} ${spdUnit()}`], ['แนวร่อน', `${FIELD.gs.toFixed(1)}°`], ['ลมผิวพื้น (ทิศจริง)', windTxt(sc)], ['อุณหภูมิ', `${fmt(wx.oatC)}°C`], ['จุดน้ำค้าง', wx.dewC == null ? '—' : `${fmt(wx.dewC)}°C`], ['QNH', `${Math.floor(qnh)} hPa`], ['ความชื้นสัมพัทธ์', wx.dewC == null ? '—' : `${fmt(relHumidity(wx.oatC, wx.dewC))}%`], ['Density altitude', `${fmt(Math.round(da / 100) * 100)} ft`], ...rwyCells]
      .map(([k, v, span]) => `<div${span ? ` style="grid-column: span ${span}"` : ''}><small>${k}</small><b>${v}</b></div>`).join('') + '<div style="grid-column: 1 / -1"><small>ค่าประมาณของวันทั่วไป: QNH เฉลี่ยทั้งปีและจุดน้ำค้างเฉลี่ยเวลา 11:00 น. จากสถิติ METAR ดอนเมือง 2016–2025 (Iowa Environmental Mesonet) · อุณหภูมิเป็นค่าเริ่มต้นของโปรแกรม</small></div>';
    $('#levelTxt').textContent = evLevelTh(app.train.level, V) + levelNote();
    $('#startTxt').textContent = [info.name, circ ? `${circ.name} ลง ${FIELD.rwy}` : `ร่อนตรง ${FIELD.rwy}`, app.wxs && app.wxs.label + (imcNow() ? ' (IMC)' : ''), visNow() < 5000 && `ทัศนวิสัย ${wxVisTh(visNow())}`, sc.label, man ? (app.train.assist ? 'บินเอง มีระบบช่วย' : 'บินเอง ควบคุมตรง') : 'ออโต้ไพลอต', B && (AC.levers.gear.retract ? 'กางล้อและแฟลปเอง' : 'กางแฟลปเอง')].filter(Boolean).join(' · ');
    if (app.wxs) wxBrief($('#brief'), app.wxs, app.train.rwy, app.train.scn === 'wx', imcNow() && startFt(), app.cloudBase);   // visibility, RVR, weather, cloud, source (86-wxui.js)
  }
  // who flies, and the type flown; for a real type the T-LS-11 (ค) label: a light aircraft at Don Mueang is a made-up scene
  function writeEyebrow() {
    if (!app.flight) return; const info = typeInfoOf(app.train.type);
    $('#liveEyebrow').textContent = (app.flight.pilot === 'ap' ? 'ออโต้ไพลอตกำลังบิน' : (app.flight.opts.assist ? 'บินเอง · มีระบบช่วย' : 'บินเอง · ควบคุมตรง')) + ` · ${info.name}${info.exp ? ' · รุ่นทดลอง' : info.real || app.flight.run ? ' · สถานการณ์สมมติ' : ''}`;
  }
  function refreshLive() { writeEyebrow(); if (app.train.warp) app.train.warpRun = app.train.warp; else if (app.train.state === 'fly') { pauseMsg = true; showPause(); } $('#btnPause').textContent = app.train.warp ? 'พัก' : 'บินต่อ'; for (const b of $('#segWarp').children) b.setAttribute('aria-pressed', String(+b.dataset.w === app.train.warp)); $('#btnTake').textContent = app.flight && app.flight.pilot === 'ap' ? 'รับช่วงบังคับเอง' : 'ให้ออโต้ไพลอตบิน'; }
  const toTop = () => { $('#panel').scrollTop = 0; window.scrollTo(0, 0); };   // a new pane starts at its heading (on a phone the page scrolls, not the panel)
  const intoSight = (el) => { const r = el.getBoundingClientRect(); window.scrollBy(0, viewScroll(r.top, r.bottom, innerHeight)); };   // the window only: scrollIntoView may scroll a page around this one
  function showTrainPane(which) { $('#trSetup').hidden = which !== 'setup'; $('#trLive').hidden = which !== 'fly'; $('#trResult').hidden = which !== 'result'; toTop(); }
  // Where the keyboard goes when a pane replaces the one it was in: the heading of the new pane, so a screen reader reads it.
  // Call before the change (a hidden control loses the focus) and the result after it; focus elsewhere on the page stays.
  const PANE_HEAD = { setup: '#trSetup h1', fly: '#liveTitle', result: '#trResult .score' };
  function paneFocus(which) { const on = document.activeElement, move = !on || on === document.body || on.closest('#trSetup, #trLive, #trResult, .vp-actions'); return () => { if (move) $(PANE_HEAD[which]).focus({ preventScroll: true }); }; }

  // ── flights ──
  let demoFirst = true;
  function newDemo() {
    setActiveRunway(inUse());
    const seed = Math.floor(Math.random() * 1e6), wind = app.wxs ? wxWind(app.wxs) : { fromDeg: app.wind.fromDeg, kt: app.wind.kt, turb: app.wind.kt > 12 ? 1.1 : 0.5 };
    const f = new Flight({ wind, pilot: 'ap', dist: demoFirst ? 1700 : 5600, seed, ...app.wx });
    if (app.wxs) wxWindVar(f, app.wxs, seed);
    demoFirst = false; return f;
  }
  function cleanOn(circ) { return app.train.start === 'clean' && app.train.pilot === 'man' && !cleanRefused(app.train.dist, !!circ); }   // the flight starts with the gear up and the flaps not yet out
  function flightOpts() { const sc = scnOf(app.train.scn), circ = circuitDef(); return { wind: sc, imc: imcNow(), circuit: circ ? { type: app.train.type, card: TYPES[app.train.type].card } : false, dist: app.train.dist, pilot: app.train.pilot, assist: app.train.assist, autoThr: app.train.autoThr, seed: 7 + Math.floor(Math.random() * 1000), oatC: app.wx.oatC, qnh: app.wx.qnh, dewC: app.wx.dewC, dh: app.train.pilot === 'man' ? 12 : 0, dtl: app.train.pilot === 'man' ? 40 : 0, config: cleanOn(circ) ? 'clean' : 'land' }; }
  function startFt() { const f = new Flight(flightOpts()); f.tick(f.dt); return f.ev.ra0; }   // the wheel height a flight of this setup starts at, ft
  function newTraining() { const o = flightOpts(), f = new Flight({ ...o, level: app.train.level }); if (app.train.scn === 'wx') wxWindVar(f, app.wxs, o.seed); return f; }   // a VRB or nnnVnnn wind wanders
  function previewFlight() {
    if (app.train.state !== 'setup') seat = null;   // back from a flight: the head looks ahead again
    setActiveRunway(app.train.rwy); app.flight = newTraining(); app.train.state = 'setup'; chase.init = false;
  }
  function startFlight() {
    if (app.tilt.want && !app.tilt.on) enableTilt();   // the option was kept from an earlier visit; this is a tap
    setActiveRunway(app.train.rwy);
    app.flight = newTraining();
    Object.assign(app.input, { x: 0, y: 0, rud: 0, thr: app.flight.ac.thr, brake: 0, trim: 0 }); app.pin.reset(); centreTilt(false);
    seat = null; app.train.state = 'fly'; app.train.warp = app.train.warpRun = 1; app.train.said = false; app.resultShown = false;
    const focus = paneFocus('fly'); showTrainPane('fly'); intoSight(viewport); focus(); refreshLive();
    const man = app.flight.pilot === 'man'; setTrainCam(startCam(app.camPick, man));
    updateCtlVisibility();
    if (man && !(app.trainCam === 'cockpit' && app.cueSaid) && !$('#toast').classList.contains('on')) { toast(cueNow(), 4500); app.cueSaid ||= app.trainCam === 'cockpit'; }   // in the cockpit once a visit: there the circles are in sight
  }
  function updateCtlVisibility() {
    const man = app.mode === 'train' && app.train.state === 'fly' && app.flight && app.flight.pilot === 'man';
    $('#btnPause').hidden = !(app.mode === 'train' && app.train.state === 'fly');
    $('#stick').classList.toggle('on', man); $('#brk').classList.toggle('on', man);
    $('#thr').classList.toggle('on', man && !(app.flight.opts.assist && app.flight.opts.autoThr));
    $('#trm').classList.toggle('on', man && !app.flight.opts.assist);   // the trim is the pilot's only in DIRECT
    trimUp();   // a button hidden while held gets no pointerup
    viewport.classList.toggle('manual', man); seatUi();
  }
  $('#btnStart').onclick = startFlight;
  $('#btnAgain').onclick = startFlight;
  $('#btnRestart').onclick = startFlight;
  $('#btnSetup').onclick = $('#btnLeave').onclick = () => { const focus = paneFocus('setup'); showTrainPane('setup'); focus(); previewFlight(); setTrainCam(startCam(app.camPick, false)); updateCtlVisibility(); };
  $('#btnTake').onclick = () => { if (!app.flight) return; const toMan = app.flight.pilot === 'ap'; const no = toMan ? '' : app.flight.apRefused(); if (no) { toast(no, 3400); return; } if (toMan) { app.flight.opts.assist = app.train.assist; app.flight.opts.autoThr = app.train.assist && app.train.autoThr; } app.flight.setPilot(toMan ? 'man' : 'ap'); app.input.thr = app.flight.ac.thr; if (toMan) centreTilt(false); refreshLive(); updateCtlVisibility(); if (toMan) intoSight(viewport); toast(toMan ? 'คุณบังคับเองแล้ว ' + cueNow() : 'ออโต้ไพลอตรับช่วงต่อ', toMan ? 4500 : 2600); };
  $('#btnReplay').onclick = () => {
    const f = app.flight; if (!f || !f.rec.f.length) return;
    app.train.state = 'replay'; app.replayT = Math.max(0, (f.ev.td ? f.ev.td.t : f.ac.t) - 28); app.replayEnd = f.rec.f[f.rec.f.length - 1].t;
    if (app.trainCam === 'cockpit' || app.trainCam === 'free') { const was = app.trainCam; setTrainCam('side'); app.camWas = was; } intoSight(viewport); toast(replayText(f));
  };

  // ── mode switching ──
  function setMode(m) {
    app.mode = m; $('#app').dataset.mode = m;
    $('#tabExplore').setAttribute('aria-selected', String(m === 'explore')); $('#tabTrain').setAttribute('aria-selected', String(m === 'train'));
    $('#paneExplore').hidden = m !== 'explore'; $('#paneTrain').hidden = m !== 'train';
    $('#pins').hidden = m !== 'explore'; $('#card').hidden = m !== 'explore' || !app.spot;
    $('#fma').hidden = m !== 'train'; $('#instr').hidden = m !== 'train';
    toTop();
    if (m === 'explore' && FIELD.rwy !== inUse()) app.demo = null;   // training left another runway active: the demo flight, laid out on the one in use, would steer for it
    if (m === 'explore') { useType('trainer'); controls.enabled = true; ac3.helmets[0].visible = true; setView(app.view === 'overview' || PRESETS[app.view] ? app.view : 'overview'); }
    else { useType(app.train.type); fitRunway(); showTrainPane('setup'); refreshSetup(); previewFlight(); setTrainCam(startCam(app.camPick, false)); }
    renderDock(); updateCtlVisibility();
  }
  // the tab that is open already does nothing: setMode would throw the flight or its result away
  $('#tabExplore').onclick = () => { if (app.mode !== 'explore') setMode('explore'); };
  $('#tabTrain').onclick = () => { if (app.mode !== 'train') setMode('train'); };
  // full screen covers the tabs and the panel, so they take no focus or press while it is on
  const isFs = () => viewport.classList.contains('fs');
  function setFs(on) {
    viewport.classList.toggle('fs', on); $('#btnFs').textContent = on ? 'ย่อจอ' : 'เต็มจอ'; $('.topbar').inert = $('#panel').inert = on;
    if (on && app.mode === 'train' && matchMedia('(max-width: 560px) and (orientation: portrait)').matches) toast('หมุนจอเป็นแนวนอนจะบินง่ายขึ้น', 4000);
  }
  $('#btnFs').onclick = () => setFs(!isFs());
  $('#btnPause').onclick = () => doAction('pause');
  window.addEventListener('keydown', (e) => { if (e.key !== 'Escape' || /^(input|select|textarea)$/i.test(e.target.tagName)) return; if (app.mode === 'explore' && app.spot) closeSpot(); else if (isFs()) setFs(false); });

  // ── input: keyboard (map and rules in 18-keys.js), gamepad and touch stick (shaped in 25-input.js), throttle, brake ──
  function doAction(act) {   // toggles from a key or a gamepad button
    if (act === 'cam') { const order = ['chase', 'cockpit', 'tower', 'side', 'free']; pickCam(order[(order.indexOf(app.trainCam) + 1) % order.length]); }
    if (act === 'take' && app.train.state === 'fly') $('#btnTake').click();
    if (act === 'pause' && app.train.state === 'fly') { app.train.warp = app.train.warp ? 0 : app.train.warpRun; refreshLive(); }
    if (act === 'restart' && app.train.state !== 'setup') startFlight();
    if (LEVER_ACT[act] && app.train.state === 'fly') say(LEVER_ACT[act](app.flight));
    if (act === 'ahead' && inSeat()) lookTo('home');
    if (act === 'panel' && inSeat()) lookTo('panel');
    if (act === 'hud') { app.hud = !app.hud; store.set('afl-hud', app.hud ? '1' : '0'); viewTools(); toast(`${app.hud ? 'เปิด' : 'ปิด'} HUD แล้ว${inSeat() ? (app.hud ? '' : ac3.cockpit ? ' บินตามแถบ flight director บนแผงหน้าปัดได้' : ' แผงหน้าปัดของแบบนี้ยังเป็นภาพนิ่ง') : ' (เห็นในกล้องห้องนักบิน)'}`); }
    if (act === 'light') { app.landing = !app.landing; viewTools(); toast(`${app.landing ? 'เปิด' : 'ปิด'}ไฟลงจอดแล้ว`); }
  }
  // Text fields, sliders and selects keep their keys; a checkbox (the #chkHorn mute in the flight pane) must not
  // swallow the flight keys after a click leaves focus on it, nor the read-only text of the meter's report.
  window.addEventListener('keydown', (e) => {
    const st = app.train.state;
    const tg = e.target;
    if (tg && (/^(select|textarea)$/i.test(tg.tagName) && !tg.readOnly || (/^input$/i.test(tg.tagName) && !/^(checkbox|radio)$/i.test(tg.type)))) return;
    const k = app.keys.down(e, { train: app.mode === 'train', flying: app.mode === 'train' && (st === 'fly' || (st === 'replay' && e.code === 'Space')), control: !!(tg && tg.closest && tg.closest('button, a, summary, input')) });
    if (k.prevent) e.preventDefault();   // arrows, PageUp/PageDown must not scroll the page while flying
    if (!k.fire) return;                 // held keys are tracked by app.keys; toggles fire once per press
    doAction(k.act);
  });
  window.addEventListener('keyup', (e) => app.keys.up(e));
  // after a mouse click or a tap (detail > 0) the control gives the focus up, or Space and Enter would press it again in the flight or the replay
  for (const q of ['#trLive', '#trResult', '#dock', '.vp-actions', '#levers', '#looks']) $(q).addEventListener('click', (e) => { const on = document.activeElement; if (e.detail > 0 && on && e.currentTarget.contains(on)) on.blur(); });
  window.addEventListener('blur', () => app.keys.clear());
  document.addEventListener('visibilitychange', () => { if (document.hidden) app.keys.clear(); });
  // Gamepads (W3C Gamepad): the browser lists none until a button is pressed (anti-fingerprinting), and getGamepads()
  // throws when the host page turns the "gamepad" permissions policy off. Only the standard layout drives the aircraft;
  // flight sticks, pedals and HOTAS report their axes in no fixed order and wait for a binding page.
  function listPads() {   // connected gamepads, or null when this page may not use them
    let pads;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch (e) { return null; }
    return Array.from(pads || []).filter((gp) => gp && gp.connected !== false);
  }
  const firstPad = () => { const l = listPads(); return (l && l.find((gp) => gp.mapping === 'standard')) || null; };
  const padName = (gp) => padLabel(gp.id) || 'จอยเกม';
  function refreshPadTxt() {
    const l = listPads(), std = l && l.find((gp) => gp.mapping === 'standard');
    $('#padTxt').textContent = !navigator.getGamepads ? 'จอยเกม: เบราว์เซอร์นี้ไม่รองรับ'
      : !l ? 'จอยเกม: หน้านี้ใช้จอยไม่ได้ เพราะเบราว์เซอร์หรือหน้าที่ฝังหน้านี้ไว้ไม่อนุญาต'
      : std ? `จอยเกม: ${padName(std)} พร้อมใช้`
      : l.length ? `จอยเกม: พบ ${padName(l[0])} แต่ยังใช้ไม่ได้ ใช้ได้กับจอยแบบ Xbox หรือ PlayStation`
      : 'จอยเกม: ต่อจอยแล้วกดปุ่มใดก็ได้บนจอยเพื่อเริ่มใช้';
  }
  window.addEventListener('gamepadconnected', (e) => {
    const gp = e.gamepad, used = firstPad(); refreshPadTxt();
    toast(gp.mapping !== 'standard' ? `พบ ${padName(gp)} แต่ยังใช้ไม่ได้ ใช้ได้กับจอยแบบ Xbox หรือ PlayStation`
      : used && used.index !== gp.index ? `พบจอย ${padName(gp)} แต่ตอนนี้ใช้ ${padName(used)} อยู่ ถอดจอยนั้นออกก่อนถ้าต้องการใช้จอยใหม่`
      : `พบจอย ${padName(gp)} · ก้านซ้ายบังคับเครื่อง ไกซ้าย/ขวาเป็นหางเสือ ก้านขวาเป็นคันเร่งเมื่อปิดคันเร่งอัตโนมัติ · D-pad ขวา/ซ้าย แฟลป`, 4200);
  });
  window.addEventListener('gamepaddisconnected', (e) => {
    refreshPadTxt();
    if (e.gamepad.index !== app.padIndex) return;
    app.padIndex = null;   // its last reading is gone with it, so no deflection stays behind
    if (app.mode === 'train' && app.train.state === 'fly' && app.flight.pilot === 'man' && app.pin.padUsed && app.train.warp) {
      app.train.warp = 0; refreshLive(); toast('จอยหลุดการเชื่อมต่อ หยุดเวลาไว้ก่อน กด P เพื่อบินต่อด้วยคีย์บอร์ด', 5000);
    } else toast('จอยหลุดการเชื่อมต่อ');
  });
  refreshPadTxt();
  $('#keysLive').hidden = isTouch; $('#keysLive p').append(...$('#keyHelp').cloneNode(true).childNodes);   // the setup's key list, at hand in the flight too
  $('#cabHelp').textContent = `ในห้องนักบิน: ${isTouch ? 'ลากนิ้วเพื่อหันมอง กางสองนิ้วเพื่อซูม แตะสองครั้งเพื่อมองหน้า แตะหรือลาก' : 'ลากเมาส์เพื่อหันมอง หมุนล้อเมาส์เพื่อซูม ดับเบิลคลิกเพื่อมองหน้า คลิกหรือลาก'}คันแฟลป คันล้อ คันเร่ง และ trim ได้ที่คันจริง ปุ่มอื่นเป็นเพียงภาพ · ${PN_NOTE_TH}`;
  const stick = $('#stick'), knob = $('#stickKnob'); const touchStick = { on: false, x: 0, y: 0 };
  const stickMove = (e) => { const r = stick.getBoundingClientRect(); const R = r.width / 2 - 20; let dx = e.clientX - (r.left + r.width / 2), dy = e.clientY - (r.top + r.height / 2); const l = Math.hypot(dx, dy); if (l > R) { dx *= R / l; dy *= R / l; } touchStick.x = dx / R; touchStick.y = dy / R; knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  // tilt mode: holding the circle still for 0.6 s re-centres (a quick touch, or a finger dragging it as if it were the
  // touch stick, could otherwise do it by accident mid-bank)
  let holdT = 0, holdAt = null;
  const holdEnd = () => { clearTimeout(holdT); holdAt = null; };
  stick.addEventListener('pointerdown', (e) => { if (app.tilt.on) { holdEnd(); holdAt = [e.clientX, e.clientY]; holdT = setTimeout(() => { holdAt = null; centreTilt(true); }, 600); return; } touchStick.on = true; stick.setPointerCapture(e.pointerId); stickMove(e); });
  stick.addEventListener('pointermove', (e) => { if (holdAt && Math.hypot(e.clientX - holdAt[0], e.clientY - holdAt[1]) > 12) holdEnd(); if (touchStick.on) stickMove(e); });
  const stickUp = () => { holdEnd(); touchStick.on = false; touchStick.x = touchStick.y = 0; knob.style.transform = ''; };
  stick.addEventListener('pointerup', stickUp); stick.addEventListener('pointercancel', stickUp); stick.addEventListener('pointerleave', holdEnd);
  // Phone tilt (W3C DeviceOrientation Event), an option in place of the touch stick: readings go to TiltStick
  // (25-input.js), and the pose when a flight starts, when control is taken over or when the circle is held becomes the
  // centre. The interface exists only in a secure context (https). requestPermission() must come from a tap: iOS 13+
  // asks there, Chrome 151+ answers at once while its default stays "allow". A cross-origin frame gets readings only
  // when its host delegates the sensors (allow="accelerometer; gyroscope; magnetometer"; Firefox never), so enabling
  // waits 2 s for a reading before giving up.
  const tilt = new TiltStick(), TILT_HELP = $('#tiltTxt').textContent;
  app.tilt = { on: false, want: store.get('afl-tilt', '0') === '1', stick: tilt, watch: 0 };
  // isSecureContext too: WebKit keeps the interface over http, where requestPermission() only ever answers "denied"
  const tiltCapable = window.isSecureContext === true && typeof DeviceOrientationEvent !== 'undefined' && (navigator.maxTouchPoints > 0 || matchMedia('(pointer: coarse)').matches);
  const framed = (() => { try { return window.top !== window.self; } catch (e) { return true; } })();
  const fpol = document.featurePolicy;   // Chromium only
  const sensorsBlocked = () => !!(fpol && fpol.allowsFeature && (!fpol.allowsFeature('accelerometer') || !fpol.allowsFeature('gyroscope')));
  const TILT_FRAMED = 'หน้านี้เปิดอยู่ในกรอบของอีกเว็บหนึ่งที่ไม่อนุญาตให้อ่านการเอียงโทรศัพท์ ลองเปิดหน้านี้โดยตรงในเบราว์เซอร์';
  // window.orientation first: on iOS it counts from portrait on iPad too, like the DeviceOrientation frame (WebKit
  // makes the iPad's screen.orientation count from landscape); TiltStick checks the angle against gravity anyway.
  // Not the viewport's shape: a tablet whose natural orientation is landscape reports 0 when held in landscape.
  function screenNow() {
    const so = screen.orientation, wo = window.orientation;
    return Number.isFinite(wo) ? { angle: wo, sure: true } : { angle: so && Number.isFinite(so.angle) ? so.angle : 0, sure: false };
  }
  // how to bank in the grip picked at the last centring (TiltStick.grip)
  const TILT_BANK = { wheel: 'หมุนโทรศัพท์แบบหมุนพวงมาลัยเพื่อเอียงเครื่อง', tray: 'กดขอบซ้ายหรือขวาลงเพื่อเอียงเครื่อง', under: 'กดขอบซ้ายหรือขวาลงเพื่อเอียงเครื่อง' };
  const onOrient = (e) => { tilt.sample(e.beta, e.gamma, performance.now() / 1000); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) tilt.lost(); });   // readings stop while hidden
  // Screen Wake Lock: a flight watched or flown by tilt, and a replay, need few touches, so the screen must not go dark
  let wakeLock = null, wakeBusy = false;
  async function keepAwake(want) {
    if (wakeBusy || !navigator.wakeLock || want === !!wakeLock) return;
    wakeBusy = true;
    try {
      if (want && document.visibilityState === 'visible') { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener('release', () => { wakeLock = null; }); }
      else if (!want) { const w = wakeLock; wakeLock = null; await w.release(); }
    } catch (e) { wakeLock = null; }
    wakeBusy = false;
  }
  setInterval(() => keepAwake(awake(app.mode, app.train.state, app.train.warp)), 1000);
  function refreshTilt() {
    $('#tiltRow').hidden = !tiltCapable; $('#chkTilt').checked = app.tilt.want;
    if (app.tilt.want) { $('#tiltTxt').textContent = TILT_HELP; $('#tiltTxt').hidden = false; } else if ($('#tiltTxt').textContent === TILT_HELP) $('#tiltTxt').hidden = true;
    stick.classList.toggle('tilt', app.tilt.on); stick.setAttribute('aria-label', app.tilt.on ? 'การเอียงโทรศัพท์ กดค้างเพื่อตั้งศูนย์' : 'คันบังคับ');
    if (!app.tilt.on) knob.style.transform = '';
  }
  function tiltFail(msg) {
    disableTilt(); app.tilt.want = false; store.set('afl-tilt', '0'); refreshTilt();
    $('#tiltTxt').textContent = msg; $('#tiltTxt').hidden = false; toast(msg, 6000);
    return false;
  }
  async function enableTilt() {   // call from a tap
    if (app.tilt.on) return true;
    const D = window.DeviceOrientationEvent;
    if (sensorsBlocked()) return tiltFail(TILT_FRAMED);
    try {
      if (D && typeof D.requestPermission === 'function' && (await D.requestPermission()) !== 'granted') return tiltFail(framed ? TILT_FRAMED : 'ไม่ได้รับอนุญาตให้อ่านการเอียง ถ้ากดไม่อนุญาตไปแล้ว เบราว์เซอร์จะจำไว้ ให้ปิดเบราว์เซอร์ให้สนิท (ปัดทิ้งในหน้าสลับแอป) แล้วเปิดหน้านี้ใหม่ แตะตัวเลือกนี้อีกครั้งและกดอนุญาต');
    } catch (e) { return tiltFail('ขออนุญาตอ่านการเอียงไม่สำเร็จ แตะตัวเลือกนี้อีกครั้ง'); }
    tilt.reset(); tilt.centre(screenNow());
    window.addEventListener('deviceorientation', onOrient);
    app.tilt.on = true; refreshTilt();
    clearTimeout(app.tilt.watch);
    app.tilt.watch = setTimeout(() => { if (app.tilt.on && !tilt.n) tiltFail(framed ? TILT_FRAMED : 'ไม่ได้รับค่าการเอียงจากเครื่อง เครื่องนี้อาจไม่มีเซนเซอร์ หรือปิดการเข้าถึงเซนเซอร์ไว้ในการตั้งค่าเว็บไซต์ของเบราว์เซอร์'); }, 2000);
    return true;
  }
  function disableTilt() { window.removeEventListener('deviceorientation', onOrient); clearTimeout(app.tilt.watch); app.tilt.on = false; tilt.reset(); refreshTilt(); keepAwake(false); }
  function centreTilt(byTap) { if (!app.tilt.on) return; tilt.centre(screenNow()); if (byTap) toast('ตั้งศูนย์การเอียงแล้ว ท่าที่ถืออยู่ตอนนี้คือคันอยู่กลาง' + (tilt.centred ? ' ' + TILT_BANK[tilt.grip] : ''), 3000); }
  $('#chkTilt').addEventListener('click', (e) => {
    app.tilt.want = e.target.checked; store.set('afl-tilt', app.tilt.want ? '1' : '0');
    if (app.tilt.want) enableTilt(); else disableTilt();
    refreshTilt();
  });
  refreshTilt();
  const rail = $('#thrRail'), tknob = $('#thrKnob'); let thrDrag = false;
  const thrSet = (e) => { const r = rail.getBoundingClientRect(); app.input.thr = clamp(1 - (e.clientY - r.top - 13) / (r.height - 26), 0, 1); };
  rail.addEventListener('pointerdown', (e) => { thrDrag = true; rail.setPointerCapture(e.pointerId); thrSet(e); });
  rail.addEventListener('pointermove', (e) => { if (thrDrag) thrSet(e); });
  rail.addEventListener('pointerup', () => (thrDrag = false)); rail.addEventListener('pointercancel', () => (thrDrag = false));
  const bb = $('#btnBrake'); let brakeHeld = false;
  bb.addEventListener('pointerdown', (e) => { brakeHeld = true; bb.classList.add('on'); bb.setPointerCapture(e.pointerId); });
  const brUp = () => { brakeHeld = false; bb.classList.remove('on'); }; bb.addEventListener('pointerup', brUp); bb.addEventListener('pointercancel', brUp);
  // elevator trim buttons (plan D1): press and hold (Space or Enter on a focused one too), 1 = nose up; the keys and the
  // D-pad give the same command
  let trimHeld = 0; const trimBtn = [];
  const trimUp = () => { trimHeld = 0; for (const b of trimBtn) b.classList.remove('on'); };
  for (const [id, d] of [['#btnTrimUp', 1], ['#btnTrimDn', -1]]) {
    const b = $(id), press = () => { trimUp(); trimHeld = d; b.classList.add('on'); }; trimBtn.push(b);
    b.addEventListener('pointerdown', (e) => { press(); b.setPointerCapture(e.pointerId); });
    for (const ev of ['pointerup', 'pointercancel', 'blur']) b.addEventListener(ev, trimUp);
    const key = (go) => (e) => { if (['Space', 'Enter', 'NumpadEnter'].includes(e.code)) { e.preventDefault(); go(); } };   // no other key: a flight key let go must not end a mouse hold
    b.addEventListener('keydown', key(press)); b.addEventListener('keyup', key(trimUp));
  }
  // where the elevator rests with the stick centred: ▲ trailing edge up (nose up), ▼ down
  const trimText = (de) => { const d = Math.round(-de * RAD * 10) / 10; return `TRIM ${d > 0 ? '▲' : d < 0 ? '▼' : ''}${Math.abs(d).toFixed(1)}°`; };
  // Auto-pause when the tab is hidden (research 01-flight-physics/09-numerics.md §9.4 and task 1 of §9.12; round 1
  // task list item 6): rAF stops while hidden [N9, N10], so stop the flight clock as the P key and the พัก button
  // do (warp 0), drop the touch stick, brake and trim buttons and throttle drag (app.keys.clear above drops the keys), and say
  // so in Thai when the tab shows again. Never resumes by itself: P, ×1, ×2, the button บินต่อ on the picture or a
  // tap on the message does. The message stays until the flight runs again or ends (frame()); another
  // message may replace it for its 2.6 s, then frame() puts it back (pauseMsg is the wish, toast._pause what is shown).
  const PAUSE_MSG = isTouch ? 'หยุดชั่วคราว — แตะข้อความนี้เพื่อบินต่อ' : 'หยุดชั่วคราว — กด P เพื่อบินต่อ';
  let pauseMsg = false;
  const showPause = () => { toast(PAUSE_MSG, Infinity); toast._pause = true; $('#toast').classList.add('tap'); };
  document.addEventListener('visibilitychange', () => {
    const flying = app.mode === 'train' && app.train.state === 'fly';
    if (document.hidden) { stickUp(); brUp(); trimUp(); thrDrag = false; if (flying && app.train.warp) { app.train.warp = 0; refreshLive(); } }
    else if (flying && !app.train.warp) { pauseMsg = true; showPause(); }
  });
  $('#toast').addEventListener('click', () => { if (toast._pause && app.train.state === 'fly' && !app.train.warp) { app.train.warp = app.train.warpRun; refreshLive(); } });
  // between flights (setup, replay, result) the gamepad's buttons still act, as C does on the keyboard
  function padButtons() {
    const gp = firstPad(); app.padIndex = gp ? gp.index : null;
    const p = app.pin.buttons(gp); padLook = p.look; for (const ev of p.events) doAction(ev);
  }
  // keys: held key actions this frame (app.keys.frame()); now: the frame time in ms
  function readInputs(dt, now, keys) {
    const I = app.input, gp = firstPad();
    app.padIndex = gp ? gp.index : null;
    const g = app.tilt.on ? tilt.read(dt) : null;
    const r = app.pin.update(dt, now / 1000, { keys, pad: gp, touch: touchStick.on ? touchStick : null, tilt: g, thr: I.thr, brake: brakeHeld, trim: trimHeld });
    if (g) { const R = stick.clientWidth / 2 - 20; knob.style.transform = `translate(${g.x * R}px, ${g.y * R}px)`; }   // the circle shows the tilt
    if (!app.train.said && app.train.warp && thrIgnored(app.flight, I.thr, r.thr)) { app.train.said = true; toast(AT_ON, 4000); }   // once per flight
    I.x = r.x; I.y = r.y; I.rud = r.rud; I.thr = r.thr; I.brake = r.brake; I.trim = r.trim; padLook = r.look;
    for (const ev of r.events) doAction(ev);   // gamepad buttons: take control, camera, pause, the levers, the looks
    tknob.style.top = `${(1 - I.thr) * (rail.clientHeight - 26)}px`; setText($('#thrTxt'), `THR ${Math.round(I.thr * 100)}%`);
  }

  // ── the cockpit view: looking round, the levers in the picture and beside it, HUD and lights ──
  const inSeat = () => app.mode === 'train' && app.trainCam === 'cockpit';
  const look = new LookAround(), lookList = $('#lookList'); let seat = null, lookAt = null, padLook = 0;
  // The head (26-look.js) sits down and looks ahead again with every flight, type and cockpit; the model of a type may arrive later
  function sitDown() {
    seat = { type: flownType, ck: ac3.cockpit }; look.seat((ac3.cockpit && ac3.cockpit.look) || LOOK_SIDES); lookAt = null;
    lookList.replaceChildren(...lookChips(look.presets).map(([id, name]) => { const b = document.createElement('button'); b.type = 'button'; b.dataset.id = id; b.textContent = name; b.onclick = () => lookTo(id); return b; }));
  }
  function lookTo(id) { if (id === 'home') look.ahead(); else look.toggle(id); if (reduceMotion) look.settle(); }   // the same one again: back to where the pilot looked before
  function turnHead(dt, keys) {
    if (!seat || seat.type !== flownType || seat.ck !== ac3.cockpit) sitDown();
    const on = (k) => (keys.has(k) ? 1 : 0); look.keys({ x: on('lookR') - on('lookL'), y: on('lookU') - on('lookD') }, dt); look.pad(padLook); look.update(dt, camera.aspect);
    if (look.at !== lookAt) { lookAt = look.at; for (const b of lookList.children) b.setAttribute('aria-pressed', String(b.dataset.id === lookAt)); }
  }
  const cueNow = () => cueTh(app.trainCam, isTouch, app.hud);
  // Where the panel begins straight ahead, seen from the seat: degrees under the straight look (90: no cockpit to look at), sought once
  // for each cockpit with rays through three columns of the picture. The HUD keeps above it, wherever the head turns
  const EDGE = new WeakMap(), edgeRay = new THREE.Raycaster(); edgeRay.far = 1.6;   // m: the nose of the aircraft beyond the glass is no panel
  function panelEdge() {
    const C = ac3.cockpit; if (!C) return 90; if (EDGE.has(C)) return EDGE.get(C);
    const solid = [], walk = (o) => { if (!o.visible) return; if (o.isMesh && !o.material.transparent) solid.push(o); o.children.forEach(walk); }; walk(ac3.group);
    const eye = new THREE.Vector3(AC.eye[0], -AC.eye[2], AC.eye[1]).applyMatrix4(ac3.group.matrixWorld), met = (deg, side) => { edgeRay.set(eye, seatDir(deg, side)); return edgeRay.intersectObjects(solid, false).length > 0; };
    let edge = 90; for (const side of [-5, 0, 5]) { let lo = 1, hi = 40; if (!met(hi, side)) continue; for (let k = 0; k < 8; k++) { const m = (lo + hi) / 2; if (met(m, side)) hi = m; else lo = m; } edge = Math.min(edge, hi); }
    EDGE.set(C, edge); return edge;
  }
  const seatDir = (down, side = 0) => { const e = -(3 + down) * DEG, a = side * DEG; return new THREE.Vector3(Math.cos(e) * Math.cos(a), Math.sin(e), Math.cos(e) * Math.sin(a)).transformDirection(ac3.group.matrixWorld); };
  const hudSill = () => { const d = panelEdge(), p = d < 90 && projectDir(camera, seatDir(d), W, H); return p ? p[1] : H; };
  const hudFloor = () => { const top = $('#looks').hidden ? 0 : $('#looks').offsetTop; return Math.min($('#dock').offsetTop, top > H / 2 ? top : H); };   // the row of looks stands over the camera buttons, or on a large picture in the sky

  // What the levers answer. Those of the flaps and the gear answer for themselves (Flight.setFlap, setGear)
  const AT_ON = 'คันเร่งอัตโนมัติถือความเร็วอยู่ ถ้าจะเร่งเอง ให้ปิดในหน้าตั้งค่าก่อนบิน';
  const say = (r) => { if (r.th) toast(r.th, 3400); showLevers(); return r.ok; };
  const LEVER_ACT = { flapDn: (f) => f.flapStep(1), flapUp: (f) => f.flapStep(-1), gear: (f) => f.toggleGear() };
  function leverNo(id) {   // why a hand on this lever of the cockpit moves nothing now, '' when it does
    const f = app.flight, o = f.opts, st = app.train.state;
    if (st !== 'fly') return { setup: 'กดเริ่มบินก่อน จึงใช้คันในห้องนักบินได้', replay: 'กำลังเล่นซ้ำ คันขยับตามที่บินไว้' }[st] || LEV_TH.over;
    if (LEVER_ID.has(id)) return '';
    return f.pilot === 'ap' ? 'ออโต้ไพลอตบินอยู่ รับช่วงบังคับเองก่อน' : id === 'thr' ? (o.assist && o.autoThr ? AT_ON : '') : o.assist ? 'ระบบช่วยบังคับ trim ให้อยู่แล้ว' : '';
  }
  const LEVER_ID = new Set(['flaps', 'gear']);

  // The pointer on the picture: on a lever of the model it works the lever, anywhere else it turns the head. Mouse and one finger drag,
  // two fingers zoom, twice at one place looks ahead. The controls over the picture take their own pointers.
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), fingers = new Map(); ray.far = 4;
  let grip = null, mouse = null, tap = null, lit = null;   // the lever held; where the mouse is; the last tap; the lever lit
  const place = (e) => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const leverAt = (x, y) => { ray.setFromCamera(ndc.set(x / W * 2 - 1, 1 - y / H * 2), camera); return ac3.cockpit.hit(ray); };
  function leverUnder(x, y, finger) {   // a finger covers what it presses, so the nearest lever up to 18 px beside it counts as well
    if (!ac3.cockpit) return null;
    let g = leverAt(x, y); for (const r of finger ? [9, 18] : []) for (let k = 0; k < 8 && !g; k++) g = leverAt(x + r * Math.cos(k * Math.PI / 4), y + r * Math.sin(k * Math.PI / 4));
    return g;
  }
  function takeLever(g, e, x, y) {
    const no = leverNo(g.id), L = AC.levers, f = app.flight; grip = { ...g, by: e.pointerId, x, y, no, slack: e.pointerType === 'mouse' ? 4 : 9, moved: false, t: performance.now() }; if (no) { toast(no, 3400); return; }
    grip.way = ac3.cockpit.travel(g.id, camera, W, H); grip.v = { flaps: f.lever.flap / L.land, gear: f.lever.gear, thr: app.input.thr }[g.id];
    if (g.id === 'trim') { trimUp(); trimHeld = g.side; }   // pressed and held, as the trim buttons
  }
  function pullLever(x, y) {
    const G = grip, dx = x - G.x, dy = y - G.y, f = app.flight; if (G.no || G.v === undefined || (!G.moved && Math.hypot(dx, dy) < G.slack)) return;
    G.moved = true; const v = leverDrag(G.way, G.v, dx, dy), to = Math.round(v * (G.id === 'flaps' ? AC.levers.land : 1));
    if (G.id === 'thr') app.input.thr = v;
    else if (to !== f.lever[G.id === 'flaps' ? 'flap' : 'gear'] && !say(G.id === 'flaps' ? f.setFlap(to) : f.setGear(to))) G.no = true;   // refused: said once
  }
  function dropLever(done) {
    const G = grip, f = app.flight; grip = null; if (G.no) return;
    if (G.id === 'trim') setTimeout(trimUp, Math.max(0, 300 - (performance.now() - G.t)));   // a short press still moves it by 0.15°
    else if (!done || G.moved) return;
    else if (G.id === 'thr') app.input.thr = clamp(app.input.thr + 0.1 * G.side, 0, 1);
    else say(G.id === 'flaps' ? f.flapStep(G.side) : f.toggleGear());
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (!inSeat() || e.button > 0) return;
    const [x, y] = place(e), g = grip || fingers.size ? null : leverUnder(x, y, e.pointerType !== 'mouse'); canvas.setPointerCapture(e.pointerId);
    if (g) return void takeLever(g, e, x, y);
    fingers.set(e.pointerId, { x, y, x0: x, y0: y, t: e.timeStamp, far: 0 });   // the time of the event, also where a slow frame hands it over late
    viewport.classList.add('drag');
  });
  canvas.addEventListener('pointermove', (e) => {
    const [x, y] = place(e), p = fingers.get(e.pointerId); if (e.pointerType === 'mouse') mouse = [x, y];
    if (grip && grip.by === e.pointerId) return void pullLever(x, y);
    if (!p || !inSeat()) return;
    const h = H * Math.tan(look.fov * DEG / 2) / Math.tan(camera.fov * DEG / 2), o = [...fingers.values()].find((q) => q !== p);   // h: as if the picture were as high as the look's own lens (lookFov)
    if (o) { const a = Math.hypot(p.x - o.x, p.y - o.y), b = Math.hypot(x - o.x, y - o.y); if (a > 20 && b > 20) look.zoom(a / b); look.drag((x - p.x) / 2, (y - p.y) / 2, W, h); } else look.drag(x - p.x, y - p.y, W, h);
    p.x = x; p.y = y; p.far = Math.max(p.far, Math.hypot(x - p.x0, y - p.y0));
  });
  for (const type of ['pointerup', 'pointercancel']) canvas.addEventListener(type, (e) => {
    const up = type === 'pointerup', p = fingers.get(e.pointerId), now = e.timeStamp; if (grip && grip.by === e.pointerId) return void dropLever(up);
    if (!p) return; fingers.delete(e.pointerId); if (!fingers.size) viewport.classList.remove('drag');
    if (!up || p.far > 8 || now - p.t > 300) tap = null;
    else if (tap && now - tap.t < 400 && Math.hypot(p.x - tap.x, p.y - tap.y) < 30) { tap = null; lookTo('home'); } else tap = { t: now, x: p.x, y: p.y };
  });
  for (const el of [canvas, $('#stick')]) el.addEventListener('pointerleave', () => { mouse = null; });
  // With a mouse the faint stick lets a lever under it through (a finger there means the stick)
  for (const type of ['pointermove', 'pointerdown']) $('#stick').addEventListener(type, (e) => {
    if (e.pointerType !== 'mouse' || !inSeat() || touchStick.on || grip) return; mouse = place(e); const g = type === 'pointerdown' && e.button === 0 && leverUnder(...mouse, false); if (!g) return;
    e.stopImmediatePropagation(); canvas.setPointerCapture(e.pointerId); takeLever(g, e, ...mouse);
  }, true);
  // the wheel, by pixels, lines or pages; a pinch on a touch pad comes as a wheel with Ctrl and small steps
  viewport.addEventListener('wheel', (e) => { if (!inSeat() || e.target.closest('.mrep')) return; e.preventDefault(); look.wheel(e.deltaY * [1, 33, 400][e.deltaMode] * (e.ctrlKey ? 6 : 1)); }, { passive: false });
  // once a frame, with the camera where it is drawn: the lever under the mouse shines and says what a click does
  function lightLever() {
    const g = !inSeat() || !ac3.cockpit ? null : grip || (mouse && !fingers.size ? leverAt(...mouse) : null), id = g ? g.id : null, tip = $('#levTip'), f = app.flight;
    if (ac3.cockpit && (id !== lit || seat?.ck !== ac3.cockpit)) ac3.cockpit.hover(id); lit = id;
    viewport.classList.toggle('on-lever', !!g); const txt = g && mouse ? leverTip(id, g.side, AC.levers, f.lever.flap, f.lever.gear) : ''; tip.hidden = !txt; if (!txt) return;
    setText(tip, txt); tip.classList.toggle('left', mouse[0] > W - 230); tip.style.left = `${mouse[0]}px`; tip.style.top = `${Math.min(mouse[1], H - 48)}px`;
  }

  // The lever buttons of a flight, in every camera and whoever flies; with the Autopilot flying they say why they do not move
  const levers = $('#levers'), lampBtn = $('#btnGear');
  for (const [id, act] of [['#btnFlapUp', 'flapUp'], ['#btnFlapDn', 'flapDn'], ['#btnGear', 'gear']]) $(id).onclick = () => doAction(act);
  function showLevers() {
    if (levers.hidden) return;
    const f = app.flight, L = AC.levers, c = f.config(), V = leverView(L, c, f.ac.flaps), no = !!f.leverNo(), label = (el, txt, off) => { if (el.getAttribute('aria-label') !== txt) el.setAttribute('aria-label', el.title = txt); el.setAttribute('aria-disabled', String(off)); };
    setText($('#lvName'), V.name); setText($('#lvDeg'), V.sub); $('#lvAt').style.width = `${V.at * 100}%`; $('#lvLever').style.left = `${V.lever * 100}%`; $('#lvFlap').classList.toggle('move', c.flapMoving);
    label($('#btnFlapUp'), `${V.up} (คีย์ V)`, no || c.flap === 0); label($('#btnFlapDn'), `${V.down} (คีย์ F)`, no || c.flap === L.land);
    lampBtn.hidden = !V.gear; if (V.gear) { lampBtn.dataset.s = V.gear; setText($('#lvGear'), V.gearTh); label(lampBtn, `${V.gearTh} กดเพื่อ${V.gearDo} (คีย์ G)`, no); }
  }

  // HUD, panel light and landing light: the two lights have a button in the picture at night only, when they show
  const CAB = [0, 0.5, 1, 1.5, 2], cab = CABIN_UNIFORMS.uCabBright; if (CAB.includes(+store.get('afl-cab', 1))) cab.value = +store.get('afl-cab', 1);
  $('#btnHud').onclick = () => doAction('hud'); $('#btnLand').onclick = $('#chkLand').onchange = () => doAction('light');
  $('#btnCab').onclick = () => { cab.value = CAB[(CAB.indexOf(cab.value) + 1) % CAB.length]; store.set('afl-cab', cab.value); viewTools(); };
  function viewTools() {
    const dark = sky.state.night > 0.22; $('#btnCab').hidden = $('#btnLand').hidden = !dark; setText($('#btnCab'), `ไฟแผง ${Math.round(cab.value * 100)}%`);
    $('#btnHud').setAttribute('aria-pressed', String(app.hud)); $('#btnLand').setAttribute('aria-pressed', String(app.landing)); $('#chkLand').checked = app.landing;
    viewport.classList.toggle('nohud', !app.hud && !ac3.cockpit);
  }
  // what belongs to the view and the state: called when either changes
  function seatUi() {
    const fly = app.mode === 'train' && app.train.state === 'fly'; $('#looks').hidden = !inSeat(); levers.hidden = !fly; viewport.classList.toggle('lev', fly); viewport.classList.toggle('auto', app.train.state !== 'setup' && app.flight?.pilot === 'ap');
    if (!inSeat()) { fingers.clear(); grip = mouse = tap = null; viewport.classList.remove('drag'); lightLever(); }
    showLevers(); viewTools();
  }

  // ── per-frame aircraft pose from the simulation ──
  const Rm = new Array(9), basis = new THREE.Matrix4(), fwdV = new THREE.Vector3(), upV = new THREE.Vector3(), rtV = new THREE.Vector3();
  let propAngle = 0;
  const rPose = { p: [0, 0, 0], q: [1, 0, 0, 0], de: 0, da: 0, dr: 0, flaps: 0, gearPos: 0, steer: 0 };   // Flight.renderPose output
  function poseFrom(x, q, surf, dt, running) {
    ned2w(x[0], x[1], x[2], ac3.group.position);
    qToR(q, Rm);
    fwdV.set(Rm[3], -Rm[6], -Rm[0]); upV.set(-Rm[5], Rm[8], Rm[2]); rtV.set(Rm[4], -Rm[7], -Rm[1]);
    basis.makeBasis(fwdV, upV, rtV); ac3.group.quaternion.setFromRotationMatrix(basis);
    ac3.pose(surf);
    propAngle += dt * (running ? 31 : 0); ac3.spin(propAngle, running);
  }

  // ── HUD helpers ──
  function toast(msg, ms = 2600) { const t = $('#toast'); toast._pause = false; t.classList.remove('tap'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast._h); if (ms < Infinity) toast._h = setTimeout(() => t.classList.remove('on'), ms); }
  let calloutUntil = 0;
  function callout(txt, warn = false, ms = 1100) { const c = $('#callout'); setText(c, txt); c.classList.toggle('warn', warn); c.classList.add('on'); calloutUntil = performance.now() + ms; }
  const CALL_TXT = { 1000: '1000', 500: '500', 400: '400', 300: '300', 200: 'MINIMUMS', 100: '100', 50: '50', 40: '40', 30: '30', 20: '20', 10: '10' };
  // ── Stall-warning horn (Web Audio): a continuous tone while f.ev.stallHorn is on. A continuous horn as in the C152
  //    [LH13] (docs/research/02-light-aircraft/08-handling.md); a visual cue alone is not enough (14 CFR 23.207(b)
  //    [A22]). Tone, filter and level are estimates (ค่าประมาณ): the research gives no frequency or waveform.
  //    Browsers start audio only after a user gesture, so the context is made or resumed on the first one in the
  //    training mode.
  //    The #chkHorn mute is per viewer (research 01-aero.md §1.6 proposes an off switch for every sound channel);
  //    14 CFR 23.207(f) allows a mute only on aerobatic types and asks it to re-arm, a certification rule that a
  //    trainer app does not have to copy. ──
  const horn = (() => {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const HZ = 1000, LP_HZ = 2800, LEVEL = 0.14, ATTACK = 0.012, RELEASE = 0.03;   // Hz, Hz, gain, s (time constants)
    let ctx = null, gain = null, on = false, muted = store.get('afl-horn', '1') === '0';
    let lastSet = 0, frameDt = 1 / 60, idleSince = null, lastResume = -1e9;
    // resume() and suspend() return promises that a browser may reject (e.g. resume outside a gesture); the next
    // gesture retries through unlock(), so a rejection is ignored.
    const ctxCall = (fn) => { try { const p = ctx[fn](); if (p && p.catch) p.catch(() => {}); } catch (e) { /* ignore */ } };
    const flying = () => app.mode === 'train' && app.train.state === 'fly' && app.train.warp > 0;   // a paused flight idles too
    function unlock() {
      // Only in the training mode: explore never sounds the horn, so it opens no audio device. The click on the start
      // button (or the R key) is a gesture in the training mode, so the context still starts on one.
      if (!Ctx || muted || app.mode !== 'train') return;
      try {
        if (!ctx) {
          ctx = new Ctx(); gain = ctx.createGain(); gain.gain.value = 0;
          const osc = ctx.createOscillator(), lp = ctx.createBiquadFilter();
          osc.type = 'square'; osc.frequency.value = HZ; lp.type = 'lowpass'; lp.frequency.value = LP_HZ;
          osc.connect(lp); lp.connect(gain); gain.connect(ctx.destination); osc.start();
        }
        if (ctx.state !== 'running' && !document.hidden) ctxCall('resume');
      } catch (e) { /* no audio: the HUD word still shows */ }
    }
    // Called every frame. While the horn is wanted, each call re-issues the attack and arms a release ahead on the
    // audio clock (2.5 frame intervals, 0.25–1 s), so the horn stays continuous on slow frames (23.207(c): until the
    // stall) and fades out by itself when frames stop without a visibilitychange (a claude.ai artifact runs in a
    // cross-origin iframe: scrolled out of view or display:none, rAF stops but the page stays 'visible'); the interval
    // is the last one measured, so a stop keeps the short fade. Ramps only (setTargetAtTime), so no clicks. Outside a
    // running flight (a paused one too, warp 0) the context is suspended after 2 s without the horn and resumed when a
    // flight is running again; P, ×1 and the tap on the pause message resume it inside their gesture through unlock().
    function set(want) {
      const nowMs = performance.now(), dtF = (nowMs - lastSet) / 1000; lastSet = nowMs;
      if (dtF > 0 && dtF < 5) frameDt = dtF;
      want = !!want && !muted && !document.hidden;
      if (!ctx) return;
      const g = gain.gain, t = ctx.currentTime;
      if (want) { const hold = Math.min(1, Math.max(0.25, 2.5 * frameDt)); g.cancelScheduledValues(t); g.setTargetAtTime(LEVEL, t, ATTACK); g.setTargetAtTime(0, t + hold, RELEASE); }
      else if (on) g.setTargetAtTime(0, t, RELEASE);
      on = want;
      if (want || flying()) {
        idleSince = null;
        if (ctx.state === 'suspended' && !muted && !document.hidden && nowMs - lastResume > 1000) { lastResume = nowMs; ctxCall('resume'); }
      } else if (idleSince == null) idleSince = nowMs;
      else if (nowMs - idleSince > 2000 && ctx.state === 'running') ctxCall('suspend');
    }
    function hide(h) {
      if (!ctx) return;
      if (h) {   // ramp down first, then suspend, so hiding the tab does not click
        on = false; gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.setTargetAtTime(0, ctx.currentTime, 0.005);
        setTimeout(() => { if (document.hidden) ctxCall('suspend'); }, 60);
      } else if (!muted && flying()) ctxCall('resume');
    }
    function mute(m) {
      muted = m; store.set('afl-horn', m ? '0' : '1');
      if (m) { set(false); if (ctx) setTimeout(() => { if (muted) ctxCall('suspend'); }, 150); }
      else unlock();   // the checkbox change runs inside the click, so the context may start or resume here
    }
    return { unlock, set, hide, mute, get muted() { return muted; } };
  })();
  for (const t of ['pointerdown', 'pointerup', 'keydown', 'touchend']) window.addEventListener(t, horn.unlock, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => horn.hide(document.hidden));   // rAF stops while hidden: silence it here
  $('#chkHorn').checked = !horn.muted;
  $('#chkHorn').onchange = (e) => horn.mute(!e.target.checked);
  // the live criteria and the gates the flight passed (500 and 300 ft, 1,000 ft too in IMC; Evaluator.gateFt, plan D3)
  const mRow = (n, v, i = '') => `<span>${n}</span><em>${v}</em><i>${i}</i>`;
  function gateRows(el, f, live) {
    const a = f.ac.air, rows = [], leg = live && f.run && !f.run.final && !f.ev.td ? f.run : null;
    if (leg) {   // a leg of a circuit: ±100 ft and ±10 kt of FAA ACS PA.III.B.S5 [LO36], the largest bank it was drawn for
      const { at, c } = leg, v = f.ac.kias(), dh = a.h - leg.height, bank = Math.abs(a.phi) * RAD;
      rows.push([`ความสูง ${fmt(leg.height / FT)} ft ±100`, Math.abs(dh) <= 100 * FT ? 'ok' : at.i < 3 && dh < 0 ? '' : 'bad', `${fmt(a.h / FT)} ft`]);
      rows.push([`ความเร็ว ${fmt(leg.kias)} ±10`, Math.abs(v - leg.kias) <= 10 ? 'ok' : 'bad', `${fmt(v)} ${spdUnit()}`]);
      rows.push([`เอียงไม่เกิน ${bankLimit(c, at.i)}°`, bank <= bankLimit(c, at.i) + 1 ? 'ok' : 'bad', `${fmt(bank)}°`]);
      rows.push(['ห่างเส้นวงจร', at.near ? 'ok' : 'bad', `${fmt(at.off)} ม.`]);
    } else if (live) {
      const [lo, hi] = f.ev.speedBand(a.hWheel), v = f.ac.kias(), bank = Math.abs(a.phi) * RAD, low = a.hWheel < (f.ev.circuit ? EV_TH.gate_lo_ft : EV_TH.gate_hi_ft) * FT, sink = a.hWheel < EV_TH.sink_low_ft * FT ? f.ev.profile().sinkLow : EV_TH.sink_max_fpm;
      const due = a.hWheel < (Math.max(...f.ev.gateFt) + 200) * FT, slow = !due && f.ac.flaps < 0.95;   // high above the first gate the gear and the flaps are no fault yet, nor the speed over what they are still to bring it down to
      rows.push(cfgRow(AC.levers, f.config(), f.ac.flaps, due));
      rows.push(['แนวกลาง (LOC)', Math.abs(a.locDots) <= 1 ? 'ok' : 'bad', evDev(a.locDots, 'ขวา', 'ซ้าย')]);
      const past = a.s > FIELD.aim - 50 || (AC.afcs && a.hWheel < f.ap.hFlare), deg = (d) => `${(FIELD.gs + d * FIELD.gsDot).toFixed(1)}°`;   // past: near the aim point, or in the flare of an airliner, which starts before it and leaves the beam; in a circuit the band of the PAPI
      rows.push([f.ev.circuit ? `แนวร่อน ${deg(-f.ev.gsMax)}–${deg(f.ev.gsMax)}` : 'แนวร่อน (G/S)', past ? '' : Math.abs(a.gsDots) <= f.ev.gsMax ? 'ok' : 'bad', past ? '—' : f.ev.circuit ? deg(a.gsDots) : evDev(a.gsDots, 'สูง', 'ต่ำ')]);
      rows.push([`ความเร็ว ${fmt(lo)}–${fmt(hi)}`, f.ev.td || (slow && v > hi) ? '' : v >= lo && v <= hi ? 'ok' : 'bad', `${fmt(v)} ${spdUnit()}`]);
      rows.push([`เอียงไม่เกิน ${EV_TH.bank_final_deg}°`, bank <= EV_TH.bank_final_deg ? 'ok' : low ? 'bad' : '', `${fmt(bank)}°`]);
      rows.push([`อัตราจม ≤ ${fmt(sink)} fpm`, a.vs / FT * 60 >= -sink ? 'ok' : 'bad', fmtVs(a.vs)]);
    }
    for (const g of f.ev.gateFt) {
      const G = f.ev.gates['g' + g], why = G ? Object.keys(G.items).filter((k) => !G.items[k]).map((k) => EV_WHY[k]) : [];
      rows.push([`ผ่าน ${fmt(g)} ft แบบเสถียร`, G ? (G.ok ? 'ok' : 'bad') : '', !G ? (f.ev.ra0 !== null && f.ev.ra0 < g ? 'ไม่ได้ตรวจ' : live ? 'ยังไม่ถึง' : '—') : G.ok ? 'ผ่าน' : 'ไม่ผ่าน', why.join(' ')]);
    }
    el.innerHTML = rows.map(([n, s, v, why]) => `<div class="gate" data-s="${s}"><span class="dot"></span><span>${n}</span><em>${v}</em>${why ? `<small>ผิดเกณฑ์: ${why}</small>` : ''}</div>`).join('');
  }
  // The findings of the 41 rules (evDetect), worst first: three with what to do next time, the rest folded, and the rules the
  // model cannot check yet named (EV_OFF)
  function showFindings(f, found, scored) {
    const auto = f.pilot === 'ap' && !f._everMan, { head, rest } = evHead(found), next = auto ? 'ถ้าบินเอง' : 'ครั้งหน้า';
    const li = (e) => { const x = evText(e), seen = [x.seen, e.h > 0 && !e.gate && ['final', 'base', 'any'].includes(EV_RULES[e.id].phase) ? `ที่ความสูง ${fmt(e.h)} ft` : ''].filter(Boolean).join(' · '); return `<li data-sev="${e.sev}"><b>${x.title}</b><i>${x.ded && scored ? '−' + x.ded : ''}</i>${seen ? `<span>${seen}</span>` : ''}<p>${next}: ${x.fix}</p></li>`; };
    const ga = f.ev.ga, praise = auto ? '' : evPraise(ga, f.ev.gates, found), none = ga ? 'go-around เรียบร้อย ไม่พบข้อผิดพลาด' : f.crashed ? 'ไม่พบข้อผิดพลาดก่อนกระแทกพื้น' : 'ไม่พบข้อผิดพลาดในเที่ยวนี้';
    // the rules without a signal, and with the autothrottle on the two of a go-around that need the throttle in the pilot's hand
    const off = [...Object.entries(EV_OFF).map(([id, o]) => [id, o.need]), ...(f._everMan && f.opts.assist && f.opts.autoThr ? Object.entries(EV_OFF_AT) : [])];
    $('#findH').textContent = auto ? 'สิ่งที่ตรวจพบ (ออโต้ไพลอตบิน)' : 'สิ่งที่ควรแก้';
    $('#finds').innerHTML = (praise ? `<p class="note good">${praise}</p>` : '') + (head.length ? `<ul class="finds">${head.map(li).join('')}</ul>` : `<p class="note">${none}</p>`)
      + (found.length ? `<p class="hint">เกณฑ์บางข้อเป็นค่าประมาณของโปรแกรม ความเร็ว จุดแตะพื้น มุมเอียง และจุดตรวจ ${f.ev.gateFt.map((g) => fmt(g)).join('/')} ft อ้างอิงคู่มือและมาตรฐานสอบบินของ FAA (AFH, ACS)</p>` : '')
      + (rest.length ? `<details class="more"><summary>อีก ${rest.length} ข้อ</summary><ul class="finds">${rest.map(li).join('')}</ul></details>` : '')
      + `<details class="more"><summary>สิ่งที่ยังตรวจไม่ได้ ${off.length} ข้อ</summary><ul>${off.map(([id, need]) => `<li>${evText({ id }).title}: ${need}</li>`).join('')}</ul></details>`;
  }
  // an event of the flight that no finding tells
  const eventTh = (e) => ({ stall: 'เกือบ stall: มุมปะทะเข้าใกล้มุม stall', excursion: e.over ? 'เลยปลายทางวิ่ง (overrun)' : 'ออกนอกทางวิ่ง', wingtip: 'ปลายปีกแตะพื้น', crash: evCrash(e), over: e.lim && evOver(e) }[e.k] || e.k);
  // The flown circuit from above and the approaches before the last one (plan D6; Evaluator.passes)
  function showCircuit(f) {
    const r = f.run, P = r ? f.ev.passes : []; $('#trackBlk').hidden = !r; $('#passBlk').hidden = !P.length; if (!r) return;
    $('#track').innerHTML = circuitSvg(r.c, 330, 150, 18, { labels: true, extra: (m) => `<path class="flown" d="${f.rec.f.filter((p, i) => i % 5 === 0).map((p, i) => { const [x, y] = m.at(p); return `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`; }).join('')}"/>` });
    $('#passes').innerHTML = P.map((p, i) => {
      const found = f.ev.findings(undefined, p), G = p.gates.g300, praise = evPraise(p.ga, p.gates, found), log = f.ev.events.filter((e) => e.t >= p.t0 && e.t < p.t1);
      return `<p class="note${praise ? ' good' : ''}"><b>ครั้งที่ ${i + 1}</b>: ${p.ga ? `go-around ที่ ${fmt(p.ga.h)} ft` : 'บินผ่านทางวิ่งโดยไม่แตะพื้น'} · จุดตรวจ 300 ft ${!G ? 'ยังไม่ถึง' : G.ok ? 'ผ่าน' : 'ไม่ผ่าน'}${praise ? `<br>${praise}` : ''}${log.map((e) => `<br>${eventTh(e)}`).join('')}</p>`
        + (found.length ? `<ul class="finds">${found.map((e) => { const x = evText(e); return `<li data-sev="${e.sev}"><b>${x.title}</b><i></i>${x.seen ? `<span>${x.seen}</span>` : ''}<p>ครั้งหน้า: ${x.fix}</p></li>`; }).join('')}</ul>` : '');
    }).join('');
  }
  // The wheels, the eye and the PAPI over the threshold, for a landing (research round 3 §3.5.8; Evaluator.overThreshold)
  function showThreshold(f) {
    const T = f.ev.td && f.ev.thr, m = (v) => `${v.toFixed(1)} ม. (${fmt(v / FT)} ft)`;
    $('#thrBlk').hidden = !T; if (!T) return;
    $('#thrRows').innerHTML = mRow('ล้อหลักสูงจากหัวทางวิ่ง', m(T.wheel)) + mRow('ตานักบินสูงจากหัวทางวิ่ง', m(T.eye)) + mRow('PAPI ที่ตาเห็นตรงนั้น', `ขาว ${T.whites} แดง ${4 - T.whites}`)
      + mRow(`ล้อ ถ้าตาผ่านที่ MEHT ${T.meht.toFixed(1)} ม.`, m(T.wheelAtMeht));
    $('#thrNote').textContent = `MEHT คือความสูงต่ำสุดของตาตรงนี้ที่ยังเห็น PAPI ไม่ต่ำ (AIP) · ตาอยู่เหนือล้อ ${T.h1.toFixed(1)} ม. (ค่าประมาณ) · เกณฑ์วางตำแหน่ง PAPI ของ ICAO Annex 14 (ไม่ใช่เกณฑ์ของนักบิน): เมื่อตาอยู่ที่ MEHT ล้อควรพ้นหัวทางวิ่ง ${T.need.want} ม. อย่างน้อย ${T.need.min} ม.`;
    $('#papiLow').hidden = !($('#papiLow').textContent = evPapiTh(f.ev.papiWhy()));   // few whites: the place of the PAPI, or an aircraft that really was low
  }
  function showResult() {
    setFs(false);   // first: the chart below is measured, and nobody sees a result behind the picture
    const f = app.flight, ev = f.ev, sc = ev.score(), td = ev.td, L = EV_LEVEL[ev.level], W = evWindow(FIELD.aim, ev.level);
    const focus = paneFocus('result');
    app.train.state = 'result'; showTrainPane('result'); updateCtlVisibility();
    $('#scRows').hidden = !sc;
    $('#scStd').textContent = `เกณฑ์ ${L.name} · ช่วงแตะพื้นเต็มคะแนน ${fmt(W.from)}–${fmt(W.to)} ม. จากหัวทางวิ่ง${levelNote()}`;
    if (!sc) {
      $('#scTotal').textContent = '—'; $('#scTotal').style.color = 'var(--dim)';
      $('#scGrade').textContent = f.crashed ? 'เครื่องบินกระแทกพื้น' : ev.ga ? 'go-around' : 'ไม่ได้แตะทางวิ่ง';
      const crash = ev.events.find((e) => e.k === 'crash');
      $('#scSub').textContent = `${crash ? evCrash(crash) + ' · ' : ev.ga && !f.crashed ? `เริ่มที่ ${fmt(ev.ga.h)} ft · ` : ''}ไม่มีคะแนนแตะพื้น`;
    } else {
      $('#scTotal').textContent = sc.total; $('#scTotal').style.color = sc.total >= 75 ? 'var(--good)' : sc.total >= 60 ? 'var(--warn)' : 'var(--bad)';
      $('#scGrade').textContent = f.crashed ? 'เครื่องบินเสียหาย' : sc.grade;
      $('#scSub').textContent = `จาก 100 คะแนน · ${f.pilot === 'ap' && !f._everMan ? 'ออโต้ไพลอต' : 'บินเอง'} · ${app.wxs ? app.wxs.label + ' · ' : ''}${scnOf(app.train.scn).label} · ${typeInfoOf(app.train.type).name}${f.run ? ` · ${f.run.c.def.name}` : ''}`;
      const P = Object.fromEntries(sc.parts.map((p) => [p.k, p]));
      const stop = ev.stopS != null ? ev.stopS - td.s : null, off = ev.events.find((e) => e.k === 'excursion' && e.t >= ev.t0), dv = Math.round(td.ias - f.appr.Vref);
      const rows = [
        ['อัตราจมตอนแตะพื้น', `${fmt(-td.vsFpm)} fpm`, P.sink],
        ['จุดแตะพื้นจากหัวทางวิ่ง', `${td.s < 0 ? 'ก่อนถึง ' : ''}${fmt(Math.abs(td.s))} ม.`, P.pos],
        ['ห่างเส้นกลาง', `${Math.abs(td.tl).toFixed(1)} ม. ${td.tl > 0.3 ? 'ขวา' : td.tl < -0.3 ? 'ซ้าย' : ''}`, P.cl],
        ['ความเร็วที่ 50 ft / ตอนแตะพื้น', `${ev.v50 ? fmt(ev.v50.ias) : '—'} / ${fmt(td.ias)} ${spdUnit()}`, P.spd],
        ['เอียง / ปัดหัว / ลอยข้าง', `${Math.abs(td.bank).toFixed(1)}° / ${Math.abs(td.crab).toFixed(1)}° / ${Math.abs(td.drift).toFixed(1)} ม./วิ`, P.att],
      ];
      // the points of the findings and the cap after a serious one, so that the rows add up to the total
      const raw = Math.round(Math.max(0, sc.parts.reduce((q, p) => q + p.pts, 0) - sc.ded));
      const known = new Set(sc.findings.map((e) => e.id));
      const S = P.spd, d1 = fmt(td.ias) === fmt(S.tdMax) ? 1 : 0, slowTd = td.ias > S.tdMax ? `แตะพื้นเร็วไป${d1 ? ` (${td.ias.toFixed(1)})` : ''} เต็มคะแนนต้องไม่เกิน ${S.tdMax.toFixed(d1)}` : '', note50 = [S.in50 ? '' : `ที่ 50 ft ควรอยู่ที่ ${fmt(S.lo)}–${fmt(S.hi)}`, slowTd].filter(Boolean).join(' · ');
      const why = new Map([[S, note50 && `${note50} ${spdUnit()}`], [P.pos, td.s < W.from ? `สั้นกว่าช่วงเต็มคะแนน ${fmt(W.from - td.s)} ม.` : td.s > W.to ? `ยาวกว่าช่วงเต็มคะแนน ${fmt(td.s - W.to)} ม.` : '']]);
      $('#scRows').innerHTML = rows.map(([n, v, p]) => mRow(n, v, `${evPts(p.pts)}/${p.max}`) + (why.get(p) ? `<small>${why.get(p)}</small>` : '') + `<div class="bar"><div style="width:${Math.max(0, p.pts) / p.max * 100}%"></div></div>`).join('')
        + (sc.ded ? mRow('หักจากสิ่งที่ตรวจพบ', '', `−${sc.ded}`) : '')
        + (sc.total < raw ? mRow('มีข้อร้ายแรง จำกัดคะแนนไว้ที่', '', sc.total) : '')
        + mRow(`ตอนแตะพื้นเทียบ ${f.appr.label}`, `${dv < 0 ? '−' : '+'}${Math.abs(dv)} kt`)
        + (stop != null ? mRow('ระยะวิ่งจนหยุด', `${fmt(stop)} ม.`) : off ? mRow(off.over ? 'เลยปลายทางวิ่งก่อนหยุด' : 'ออกนอกทางวิ่งก่อนหยุด', off.rest ? `หยุดที่ ${fmt(off.s)} ม.` : `ที่ ${fmt(off.s)} ม. ขณะ ${fmt(off.gs)} kt`) : '')
        + ev.events.filter((e) => e.t >= ev.t0 && !known.has(e.k)).map((e) => `<span style="color:var(--warn)">${eventTh(e)}</span><em></em><i></i>`).join('');
    }
    showFindings(f, sc ? sc.findings : ev.findings(), !!sc);
    showThreshold(f); showCircuit(f);
    gateRows($('#gatesR'), f, false);
    intoSight($('#trResult .ph')); focus();
    requestAnimationFrame(() => drawDebrief($('#chart'), f));
  }

  // ── resize ──
  let dpr = 1, W = 1, H = 1, ratio = 1;   // ratio: the screen's own pixel ratio at the last resize
  function resize() {
    const r = viewport.getBoundingClientRect(); W = Math.max(1, Math.floor(r.width)); H = Math.max(1, Math.floor(r.height));
    ratio = window.devicePixelRatio || 1; const pr = Math.min(ratio, Q.pr); if (pr !== renderer.getPixelRatio()) renderer.setPixelRatio(pr);
    renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
    dpr = Math.min(ratio, 2); hud.width = W * dpr; hud.height = H * dpr;
  }
  new ResizeObserver(resize).observe(viewport); resize();

  // ── the frame meter (87-meter.js), off until switched on in either pane ──
  const FLY_TXT = { setup: 'ก่อนเริ่มบิน', fly: 'กำลังบิน', result: 'หลังลงจอด', replay: 'เล่นซ้ำ' };
  const meter = mountMeter(viewport, {
    renderer, meshes: { sky: sky.dome, clouds: sky.clouds.meshes }, level: app.q, note: skyPlain ? SKY_PLAIN : '', boxes: [$('#chkMeter'), $('#chkMeterT')], store, toast,
    key: () => [app.mode, app.view, app.trainCam, app.train.state, app.train.warp, app.flight, canvas.width, canvas.height, +app.date, app.visIdx, app.cloudIdx, app.cloudBase, app.wxs, app.looks],
    place: () => `${app.mode === 'explore' ? `สำรวจ · ${PRESETS[app.view].name}` : `ฝึกบิน (${app.train.state === 'fly' && !app.train.warp ? 'หยุดชั่วคราว' : FLY_TXT[app.train.state]}) · ${trainCamName(app.trainCam)}`} · เวลาในฉาก ${hhmm(localParts(app.date).min)} · ทัศนวิสัย ${wxVisTh(visNow())}`,
    flying: () => app.mode === 'train' && app.train.state === 'fly',
  });

  // ── initial state ──
  applyWeather(false); applyTime();
  setMode('explore'); setView('overview', true);
  app.demo = newDemo();

  // The panel of a circuit (plan D6), in place of the ILS and PAPI widget until final: the leg, its height, speed, heading and
  // flaps, the next turn, and the aircraft on the map
  let circOf = null, circM = null;
  function circuitPanel(fl) {
    const r = fl && fl.run && !fl.ev.done && !fl.crashed ? fl.run : null, p = r && r.panel(fl.ac); $('#circ').hidden = !p; if (!p) return;
    if (circOf !== r.c) { circOf = r.c; circM = circuitMap(r.c, 184, 62, 7); $('#circMap').innerHTML = circuitSvg(r.c, 184, 62, 7, { extra: () => '<path class="ac" d="M7 0L-5 5L-2 0L-5 -5Z"/>' }); }
    $('#circMap').lastChild.setAttribute('transform', circuitAcXf(r.c, circM, fl.ac));
    $('#circLeg').textContent = p.leg; $('#circTgt').innerHTML = p.tgt.map((t) => `<span>${t}</span>`).join(''); $('#circCue').textContent = p.cue; $('#circ').classList.toggle('warn', p.warn);
  }

  const papiFar = (e) => papiDist(e[0], e[1], e[2]) > visNow();   // in the haze or fog the pilot cannot see the PAPI yet

  // ── the loop ──
  let last = performance.now(), t0 = last, frames = 0, uiT = 0, firstFrame = true;
  const shadowFocus = new THREE.Vector3();
  // on a phone the picture scrolls away above the panel: nothing is drawn while it is out of sight, the flight goes on
  let seen = true, hudOn = false;
  new IntersectionObserver((l) => { const was = seen; seen = l[l.length - 1].isIntersecting; if (seen && !was) app.looks++; }).observe(viewport);
  // the browser may take the graphics context away (memory pressure on a phone, a driver reset) and give it back later or never
  function stopFlight() { if (app.mode === 'train' && app.train.state === 'fly' && app.train.warp) { app.train.warp = 0; refreshLive(); } }
  let lost = false, bad = 0;   // bad: frames in a row that threw
  canvas.addEventListener('webglcontextlost', () => { lost = true; stopFlight(); window.__stop('การ์ดจอหยุดแสดงภาพชั่วคราว รอสักครู่ ถ้าภาพไม่กลับมาให้โหลดหน้านี้ใหม่'); });
  // three.js (its listener came first) sends the geometry and the textures again; what was drawn once into a texture is drawn again here
  canvas.addEventListener('webglcontextrestored', () => { lost = false; stopFlight(); if (bad >= 30) return; field.rebake(); sky.updateEnv(true); window.__resume(); });
  function frame(now) {
    requestAnimationFrame(frame);
    if (lost || bad >= 30) return;   // no picture: the flight and its clock wait too
    try { drawFrame(now); bad = 0; } catch (e) {
      if (!bad++) console.error(e);
      // the message first: the error may be in what stopFlight() calls
      if (bad === 30) { window.__stop(`หน้านี้หยุดทำงานเพราะข้อผิดพลาดของโปรแกรม โหลดใหม่เพื่อเริ่มอีกครั้ง (รายละเอียด: ${(e && e.message) || e})`); stopFlight(); }
    }
  }
  function drawFrame(now) {
    const draw = seen || firstFrame; if (draw) meter.frame(now);
    if ((window.devicePixelRatio || 1) !== ratio) resize();   // a move to a sharper screen changes the ratio and not the size of the picture
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    const T = (now - t0) / 1000;
    SU.uTime.value = T;
    const keys = app.keys.frame();   // held keys and taps since the last frame, read every frame so no tap goes stale
    if (app.mode === 'train' && app.train.state === 'fly' && !app.train.warp) pauseMsg = true;   // any pause says so: in full screen nothing else does
    if (pauseMsg && !(app.mode === 'train' && app.train.state === 'fly' && !app.train.warp)) {   // resumed, restarted or left: drop the pause message
      pauseMsg = false; if (toast._pause) { toast._pause = false; $('#toast').classList.remove('on', 'tap'); }
    } else if (pauseMsg && !$('#toast').classList.contains('on')) showPause();   // another message timed out while still paused
    let fl = null, running = true, recF = null;
    if (app.mode === 'explore') {
      const d = app.demo;
      if (!d || d.crashed || (d.finishedAt != null && d.ac.t - d.finishedAt > 7)) app.demo = newDemo();
      app.demo.advance(dt); fl = app.demo;
    } else {
      fl = app.flight;
      if (app.train.state !== 'fly') padButtons();
      if (app.train.state === 'fly') {
        readInputs(dt, now, keys);
        if (fl.pilot === 'man') Object.assign(fl.input, app.input);
        const prevTd = !!fl.ev.td, prevCall = fl.ev.lastCallout;
        fl.advance(dt * app.train.warp);
        if (fl.pilot === 'man') { fl._everMan = true; if (fl.opts.autoThr) app.input.thr = fl.input.thr; }
        if (!prevTd && fl.ev.td) { const td = fl.ev.td; toast(`แตะพื้น ${fmt(-td.vsFpm)} fpm · ห่างหัวทางวิ่ง ${fmt(td.s)} ม.`, 3800); }
        if (fl.ev.lastCallout && fl.ev.lastCallout !== prevCall && app.trainCam !== 'free') callout(fl.run ? fl.ev.lastCallout.v : CALL_TXT[fl.ev.lastCallout.v] || fl.ev.lastCallout.v, false, 900);   // a circuit has no minimums
        const bad = warnCall(fl, fl.config().warn, fl.lever.gear); if (bad) callout(bad, true, 400);
        if ((fl.finishedAt != null && fl.ac.t - fl.finishedAt > 2.5) || (fl.crashed && !app.resultShown)) { if (!app.resultShown) { app.resultShown = true; showResult(); } }
      } else if (app.train.state === 'replay') {
        app.replayT += dt; recF = fl.rec.at(app.replayT);
        if (app.replayT > app.replayEnd + 1.5) { app.train.state = 'result'; replayOver(); if (isFs()) { setFs(false); intoSight($('#trResult .ph')); } toast('จบการเล่นซ้ำ'); }
      }
      running = !fl.ev.done || fl.ac.thr > 0.06;
    }
    if (app.mode === 'train') $('#fma').hidden = $('#instr').hidden = app.train.state === 'replay';   // they show the flight as it ended, not the replay
    horn.set(app.mode === 'train' && app.train.state === 'fly' && app.train.warp > 0 && fl && !fl.crashed && fl.ev.stallHorn);
    // aircraft pose
    if (recF) poseFrom([recF.n, recF.e, recF.d], recF.q, { de: recF.de, da: recF.da, dr: recF.dr, flaps: recF.fl, gearPos: recF.gr, steer: 0 }, dt, true);
    else if (fl) { const r = fl.renderPose(rPose); poseFrom(r.p, r.q, r, dt, running); }   // interpolated pose (T-N-09); the HUD reads fl.ac
    ac3.group.updateMatrixWorld(true);
    const acPos = ac3.group.position;
    // camera
    camera.near = 0.5;
    ac3.inCockpit(false);
    ac3.discMat.uniforms.uA.value = app.mode === 'train' && app.trainCam === 'cockpit' ? 0.12 : 1;
    if (app.mode === 'explore' || (app.mode === 'train' && app.trainCam === 'free')) {
      if (tween.on) {
        tween.k = Math.min(1, tween.k + dt / tween.dur); const e = easeIO(tween.k);
        camera.position.lerpVectors(tween.p0, tween.p1, e); controls.target.lerpVectors(tween.t0, tween.t1, e); camera.fov = lerp(tween.f0, tween.f1, e); camera.updateProjectionMatrix();
        if (tween.k >= 1) tween.on = false;
      }
      if (app.mode === 'train') {
        const d = tmpV.copy(acPos).sub(controls.target); controls.target.add(d); camera.position.add(d);
        const far = ac3.viewScale || 1;   // another type was picked, or its model has just arrived: the same view from the new distance
        if (far !== freeFar) { camera.position.sub(controls.target).multiplyScalar(far / freeFar).add(controls.target); freeFar = far; }
      }
      controls.dampingFactor = 1 - Math.exp(-5 * dt);   // 0.08 a frame at 60 Hz, the same glide at any frame rate
      controls.update();
      if (camera.position.y < 1.5) camera.position.y = 1.5;
    } else {
      const fwdH = new THREE.Vector3(fwdV.x, 0, fwdV.z).normalize();
      const cam = app.trainCam, far = ac3.viewScale || 1;   // an airliner's own model is several times the trainer's size
      if (cam === 'chase') {
        const want = new THREE.Vector3().copy(acPos).addScaledVector(fwdH, -24 * far).add(new THREE.Vector3(0, 6.5 * far, 0));
        if (!chase.init) { chase.pos.copy(want); chase.init = true; }
        chase.pos.lerp(want, 1 - Math.exp(-dt * 2.6));
        camera.position.copy(chase.pos); camera.lookAt(new THREE.Vector3().copy(acPos).addScaledVector(fwdH, 14).add(new THREE.Vector3(0, 1.2, 0)));
        camera.fov = 50;
      } else if (cam === 'cockpit') {
        turnHead(dt, keys); const off = look.offset(); camera.near = lerp(0.12, 0.05, look.away());   // nearer as the head turns, or the frame, the sills and the seat beside it are cut open
        camera.position.set(AC.eye[0] + off[0], -AC.eye[2] + off[1], AC.eye[1] + off[2]).applyMatrix4(ac3.group.matrixWorld);   // pilot's eye (FRD → model x fwd, y up, z right), moved as the head turns about the neck
        camera.quaternion.copy(ac3.group.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.PI / 2, 0))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-3 * DEG, 0, 0))).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(look.pitch * DEG, -look.yaw * DEG, 0, 'YXZ')));
        camera.fov = lookFov(look.fov, look.away(), camera.aspect); ac3.inCockpit(true);   // the trainer hides its front helmet, a fitted type its whole model, a type with its own model only the left pilot
      } else if (cam === 'tower') {
        const p = field.towerCab.clone(); p.y += 1.4; const dir = tmpV.copy(acPos).sub(p); const dist = dir.length(); p.addScaledVector(dir.normalize(), 6.5);
        camera.position.copy(p); camera.lookAt(acPos); camera.fov = clamp(2 * Math.atan(16 * far / Math.max(dist, 1)) * RAD, 2.2, 50);
      } else if (cam === 'side') {
        const p = rw(560, -78, 2.2); camera.position.copy(p); const dist = p.distanceTo(acPos);
        camera.lookAt(acPos); camera.fov = clamp(2 * Math.atan(20 * far / Math.max(dist, 1)) * RAD, 3, 55);
      }
      camera.updateProjectionMatrix();
    }
    // the instruments and levers of the cockpit that is in sight (84-cockpit.js): the flight's, in a replay the recorded moment's
    if (inSeat()) {
      const o = { type: flownType, card: TYPES[flownType].card, date: app.date, night: sky.state.night };
      if (fl && ac3.cockpit) ac3.cockpit.update(recF ? panelReplay(fl, recF, o) : panelState(fl, o), dt);
      camera.updateMatrixWorld(); lightLever();
      if (!app.lookSaid && !$('#toast').classList.contains('on')) { app.lookSaid = true; toast(lookTh(isTouch, !!ac3.cockpit, !isFs() && matchMedia('(max-width: 1000px) and (max-height: 480px)').matches), 7000); }   // once a visit
    }
    // shadows around what the camera looks at
    let R;
    if (app.mode === 'explore') { shadowFocus.copy(controls.target); R = clamp(camera.position.distanceTo(controls.target) * 0.75, 60, 1500); }
    else if (app.trainCam === 'tower' || app.trainCam === 'side') { shadowFocus.copy(acPos).setY(0); R = 90; }
    else { shadowFocus.copy(acPos).setY(0); R = clamp(camera.position.distanceTo(acPos) * 1.2 + 25, 45, 600); }
    // in the cockpit view the shadow box closes in on the pilot's head (32-cabin.js)
    const near = app.mode === 'train' && app.trainCam === 'cockpit' ? cabinShadow(ac3) : null;
    if (near) { shadowFocus.copy(near.focus); R = near.R; }
    sky.frame(camera, shadowFocus, R, T, ac3.group.position, near);
    ac3.discMat.uniforms.uA.value *= sky.clouds.veil(camera.position.distanceTo(ac3.group.position));   // the disc has no haze of its own
    sky.updateEnv();
    renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, sky.state.exposure, 1 - Math.exp(-dt * 2.5));
    // lights and emissive surfaces
    const night = sky.state.night;
    const onAF = lightsOnF();
    const pxScale = (renderer.domElement.height / 2) / Math.tan(camera.fov * DEG / 2);
    for (const m of [lights.mat, ac3.lightMat]) {
      const u = m.uniforms; u.uTime.value = T; u.uDay.value = sky.state.day; u.uPx.value = pxScale;
      u.uOnAF.value = lerp(u.uOnAF.value, onAF, 1 - Math.exp(-dt * 3)); u.uNightF.value = night; u.uOnAC.value = 1; u.uGlow.value = night;
    }
    field.mats.window.emissiveIntensity = 0.09 * night; field.mats.interior.emissiveIntensity = 0.16 * night; field.mats.glass.emissiveIntensity = 0.06 * night;
    ac3.land.intensity = app.mode === 'train' && !app.landing ? 0 : 5200 * night * (fl && !fl.ev.done ? 1 : 0.2);
    for (const L of floods) L.intensity = 1100 * night;
    nightAmb.intensity = 0.11 * night;
    // windsocks and radar
    // the flight's resolved wind: a training scenario spec has rel, not fromDeg (reading the spec gave a NaN yaw)
    const sockWind = app.mode === 'train' && app.flight ? app.flight.ac.wind : app.wind;
    const yaw = yawFor(sockWind.fromDeg + 180), ext = clamp(sockWind.kt / 15, 0, 1);
    for (const s of field.dyn.socks) { s.grp.rotation.y = yaw + Math.sin(T * 1.3 + s.grp.position.x) * 0.06 * ext; s.pivot.rotation.z = -(1 - ext) * 72 * DEG + Math.sin(T * 7.0 + s.grp.position.z) * 0.035 * ext; }
    // pins
    if (app.mode === 'explore') {
      // declutter: nearest (and the selected one) first; skip any pin whose label would overlap a placed one
      const cand = [];
      for (let i = 0; i < SPOTS.length; i++) {
        const sp = SPOTS[i], d = camera.position.distanceTo(sp.w), p = projectPt(camera, sp.w, W, H);
        const own = sp.id === app.spot, half = (34 + sp.n.length * 7.5) / 2 + 4, ok = p && d < 6500 && p[0] > 16 && p[0] < W - 16 && p[1] > 30 && p[1] < H - 50;
        if (ok) cand.push({ i, d: sp.id === app.spot ? -1 : d, p, compact: (d > 1400 && !own) || p[0] < half || p[0] > W - half }); else pinEls[i].style.display = 'none';
      }
      cand.sort((a, b) => a.d - b.d);
      const placed = [];
      for (const c of cand) {
        const el = pinEls[c.i], w = c.compact ? 26 : 34 + SPOTS[c.i].n.length * 7.5, h = 26;
        const r = [c.p[0] - w / 2, c.p[1] - h - 8, c.p[0] + w / 2, c.p[1] - 8];
        if (placed.some((q) => r[0] < q[2] + 4 && r[2] > q[0] - 4 && r[1] < q[3] + 2 && r[3] > q[1] - 2)) { el.style.display = 'none'; continue; }
        placed.push(r); el.style.display = ''; el.classList.toggle('c', c.compact);
        el.style.left = `${c.p[0]}px`; el.style.top = `${c.p[1]}px`;
      }
      setText($('#roLights'), onAF ? 'เปิด' : 'ปิด (กลางวัน)');
    }
    // the tables of the physical sky for the camera as it is drawn (39-skylut.js) and the Cb that need them (42-cb.js), then the picture; the meter adds these to
    // the dome and the clouds inside the picture (one part a frame is timed, so of the two begins only one starts a query)
    if (draw) { meter.begin('frame'); meter.begin('sky'); sky.updateLuts(camera); meter.end('sky'); meter.begin('clouds'); sky.clouds.draw(camera); meter.end('clouds'); renderer.render(scene, camera); meter.end('frame'); }
    // HUD layer
    if (app.mode === 'train' || hudOn) hctx.clearRect(0, 0, hud.width, hud.height);
    hudOn = app.mode === 'train';
    if (app.mode === 'train' && fl) {
      const showAc = recF ? null : fl, away = inSeat() ? look.away() : 0, left = hudFade(away), step = String(Math.round(left.box * 20) / 20);
      if (viewport.style.getPropertyValue('--ahead') !== step) viewport.style.setProperty('--ahead', step);   // the strip and the touch controls fade with it (template)
      if (showAc && inSeat() && app.train.state !== 'setup' && (app.hud || ac3.cockpit)) { if (app.hud && left.sym > 0.01) drawHUD(hctx, hud.width, hud.height, dpr, camera, fl, fl.pilot === 'man' ? fl.cue(fl.guide()) : null, hudFloor() * dpr, { ...left, sill: hudSill() * dpr }); }
      else if (showAc && !(inSeat() && ac3.cockpit) && !(fl.run && !fl.run.final)) { const e = fl.ac.air.eye, over = [levers, $('#looks')].map((b) => (b.hidden || b.offsetTop > H / 2 ? 44 : b.offsetTop + b.offsetHeight));   // under what stands above it; a working panel shows it all itself
        drawILSWidget(hctx, ilsWidgetX(W, H, $('#thr').classList.contains('on')) * dpr, (Math.max(...over) + 6) * dpr, dpr, fl, papiFar(e) ? [-1, -1, -1, -1] : papiSeen(e[0], e[1], e[2])); }
    }
    if (performance.now() > calloutUntil) $('#callout').classList.remove('on');
    // DOM readouts at 10 Hz
    uiT += dt;
    if (uiT > 0.1) circuitPanel(app.mode === 'train' && !recF && (app.train.state === 'setup' || app.train.state === 'fly') ? fl : null);
    if (uiT > 0.1 && app.mode === 'train' && fl) {
      uiT = 0;
      const a = fl.ac.air, ias = fl.ac.kias(), V = fl.appr;   // KIAS and the flight's approach speeds in the HUD's unit (plan C3, C5)
      const iasEl = $('#iIas'); iasEl.textContent = fmt(ias);
      // the tile's unit follows spdUnit (review of plans C3–C7): an airliner's kias() is KCAS, so its label reads CAS
      const iasLbl = iasEl.previousElementSibling, iasTxt = spdUnit() === 'KCAS' ? 'CAS kt' : 'IAS kt'; if (iasLbl.textContent !== iasTxt) iasLbl.textContent = iasTxt;
      // green inside the band the flight is judged by: that of the gates on final, ±10 kt on a leg of a circuit
      const [lo, hi] = fl.run && !fl.run.final ? [fl.run.kias - 10, fl.run.kias + 10] : fl.ev.speedBand(a.hWheel); iasEl.className = fl.ev.td ? '' : ias >= lo && ias <= hi ? 'ok' : 'am';
      $('#iAlt').textContent = fmt(Math.max(0, a.hWheel / FT)); $('#iVs').textContent = fmtVs(a.vs);
      $('#iHdg').textContent = brgText(magHeading(a.psi * RAD));   // magnetic, as the HUD
      const vor = dvorReadout(fl.ac.x[0], fl.ac.x[1], -fl.ac.x[2]);   // DVOR/DME BKK: radial (°M) and slant distance
      $('#iVor').textContent = `${radialText(vor.radial)} · DME ${vor.dme.toFixed(1)} NM`;
      const leg = fl.run && !fl.run.final, past = !leg && a.s >= 0;
      $('#iDist').textContent = past ? `${fmt(a.s)} ม.` : `${((leg ? Math.hypot(a.s, a.t) : -a.s) / NM).toFixed(1)} NM`; setText($('#iDist').previousElementSibling, past ? 'เลย THR' : 'ถึง THR');
      const wm = fl.ac.wind.mean(Math.max(a.h, 1)); const wdir = wrap360(Math.atan2(-wm[1], -wm[0]) * RAD), wkt = Math.hypot(wm[0], wm[1]) / KT;
      $('#iWind').textContent = wkt < 0.5 ? 'สงบ' : `${String(Math.round(wdir / 10) * 10 % 360).padStart(3, '0')}/${fmt(wkt)}`;
      if (fl.pilot === 'man' && !fl.opts.assist) $('#trmTxt').textContent = trimText(fl.laws.trimDe);
      showLevers(); viewTools(); viewport.classList.toggle('aloft', app.train.state === 'fly' && !a.onGround && a.hWheel > 200 * FT);
      const ph = fl.phase(), out = ph === 'DONE' && fl.ev.events.find((e) => e.k === 'excursion' && e.t >= fl.ev.t0);
      const fma = fl.pilot === 'ap'
        ? [['A/P', ''], ph === 'APP' ? ['LOC', ''] : ['', ''], ph === 'APP' ? ['G/S', ''] : ph === 'FLARE' ? ['FLARE', ''] : ['ROLLOUT', ''], ['SPD ' + fmt(V.cmd), 'c']]
        : [['MAN', 'w'], [fl.opts.assist ? 'ASSIST' : 'DIRECT', 'a'], [fl.opts.autoThr ? 'A/THR SPD ' + fmt(V.cmd) : `THR ${Math.round(fl.ac.thr * 100)}%`, fl.opts.autoThr ? 'c' : 'w'], ['FD', 'c']];
      $('#fma').innerHTML = fma.filter(([t]) => t).map(([t, c]) => `<span class="${c}">${t}</span>`).join('');
      if (app.train.state === 'fly') {
        const no = fl.pilot === 'man' ? fl.apRefused() : ''; $('#btnTake').setAttribute('aria-disabled', String(!!no)); if ($('#btnTake').title !== no) $('#btnTake').title = no;
        gateRows($('#gates'), fl, true);
        $('#gatesH').textContent = leg ? 'เกณฑ์ของขานี้' : 'เกณฑ์แนวร่อนเสถียร';
        const e = a.eye, pw = papiSeen(e[0], e[1], e[2]);
        const nW = pw.filter((v) => v > 0.5).length, far = papiFar(e);
        // On the ILS the PAPI of Don Mueang reads low near the threshold: its MEHT (AIP AD 2.14) is 3.3 to 5.1 m above the ILS beam over the threshold, while
        // the trainer's eye is 1.3 m above its glide-slope antenna (research round 3, topic 3.5), each airliner's by its
        // manufacturer's H2 (0.9–2.8 m on the path, plan C7: tools/aircraft/build_airliners.mjs eyeAntenna), and the light
        // aircraft of plan C1 have the antenna at the eye (no source gives its place), so they read lower still. Not with
        // the siting matched to the ILS (it follows the aircraft flown, airliners included: setAircraft re-solves it).
        const onIls = FIELD.papiSiting !== 'ils' && FIELD.appr === 'ILS' && Math.abs(a.gsDots) < 0.5 && Math.abs(a.locDots) < 1 && nW < 2 && a.s > -1500;
        // in the flare of an airliner, which starts before the PAPI and leaves the path, the count without a verdict (as the G/S row)
        $('#papiTxt').textContent = leg ? 'ดู PAPI เมื่ออยู่บน final' : pw[0] < 0 ? 'ผ่านตำแหน่ง PAPI แล้ว' : far ? `ยังมองไม่เห็น PAPI (ทัศนวิสัย ${wxVisTh(visNow())})` : `ขาว ${nW} แดง ${4 - nW}${AC.afcs && a.hWheel < fl.ap.hFlare ? '' : ` · ${['ต่ำมาก', 'ต่ำเล็กน้อย', 'อยู่บนแนวร่อน', 'สูงเล็กน้อย', 'สูงมาก'][nW]}`}` + (onIls ? ' · บน ILS ช่วงท้าย PAPI แสดงต่ำได้ ให้ยึด ILS' : '');
        $('#liveTitle').textContent = flightTitle({ phase: ph, rwy: FIELD.rwy, ap: fl.pilot === 'ap', leaving: fl.leaving, off: out && eventTh(out) });
        // the trainer's law starts its flare at about 20 ft; a type with its own laws at its flare height (30 to 50 ft)
        const flareFt = AC.afcs ? Math.round(fl.ap.hFlare / FT / 10) * 10 : 20;
        $('#liveLede').textContent = fl.pilot === 'ap' ? `ออโต้ไพลอตบินตาม${FIELD.appr === 'ILS' ? 'สัญญาณ ILS' : 'แนวร่อน RNP 3°'} เริ่ม flare ที่ราว ${flareFt} ft จัดหัวให้ตรงทางวิ่งก่อนแตะพื้น แล้วเบรกจนหยุด` : (app.tilt.on ? `บังคับด้วยการเอียงโทรศัพท์: ${TILT_BANK[app.tilt.stick.grip]} เอียงขอบบนเข้าหาตัวเพื่อเงยหัว ออกจากตัวเพื่อกดหัว กดค้างที่วงกลมเพื่อตั้งศูนย์ใหม่` : isTouch ? 'ลากคันบังคับซ้ายล่าง: ซ้าย/ขวาเพื่อเอียง ลงเพื่อเงยหัว ขึ้นเพื่อกดหัว' : 'ใช้ลูกศรบังคับ ↑ กดหัว ↓ เงยหัว ←/→ เอียง') + (fl.opts.assist ? '' : ` · ถ้าต้องค้างคันไว้ ให้กด${isTouch ? 'ปุ่ม trim ▲ เงย หรือ ▼ ก้ม' : 'คีย์ trim ( [ = หัวลง, ] = หัวขึ้น )'} ค้างไว้จนปล่อยคันแล้วหัวนิ่ง`) + (fl.opts.assist && fl.opts.autoThr ? '' : isTouch ? ' · คันเร่งคือแถบทางขวา' : ' · คันเร่ง: คีย์ = เพิ่ม, - ลด · Q/E หางเสือ · B เบรก') + (fl.ac.air.onGround || (fl.lever.flap === AC.levers.land && fl.config().gearLocked) ? '' : isTouch ? ' · ปุ่มแฟลปและล้ออยู่มุมขวาบนของภาพ' : ` · แฟลป F กาง V เก็บ${AC.levers.gear.retract ? ' · ล้อ G' : ''}`) + ' · ' + cueNow();
      }
    }
    if (firstFrame) { firstFrame = false; window.__ready(); }
    frames++;
    if (draw) meter.done();
  }
  requestAnimationFrame(frame);
  window.__app = { app, scene, camera, controls, renderer, sky, field, city, cloudScene, setMode, setView, setTrainCam, startFlight, selectSpot, applyTime, applyWeather, makeDate, localParts, lights, ac3, setType: selectType, TYPES, setWeather, sceneState, climoState, readReport, flightOpts, look, panelEdge };
}

main().catch((e) => { console.error(e); window.__stop(startErrorTh(e, location.protocol)); });
