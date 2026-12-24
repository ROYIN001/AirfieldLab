// ───────────────────────── Weather panel (DOM): scenes, month and time, pasted METAR, the weather in use ─────────────
// Plan items B10 and B11 (docs/research/04-weather.md §8, §13). One panel in each pane (explore, training setup); both show
// the one WeatherState of the page (app.wxs in 90-app.js), which 19-weather.js builds and words in Thai. A pasted report is
// untrusted text: everything enters the page as text nodes, never as HTML.

// AWC Data API: the latest VTBD report as plain text (checked 2026-12-23). It sends no CORS header (§4.1), so the page
// cannot read it itself: the viewer opens it and copies the line.
const WX_METAR_URL = 'https://aviationweather.gov/api/data/metar?ids=VTBD';

function wxEl(tag, cls = '', text = '') { const e = document.createElement(tag); if (cls) e.className = cls; if (text) e.textContent = text; return e; }

// api: state() the state in use or null; set(state) uses it, false when refused (a training flight is running); clock() the
// scene's { month 1–12, min }; runway() the runway in use; features the row of QUALITY_BUILT of the level (28-quality.js); clouds(rule) the scene of cloudScene
// (13-clouds.js) for a rule of cloudBaseFt, by default the one chosen; base() and setBase(rule) that choice; still() true when the device asks for less motion.
// open: the details of the weather in use start open. look: turns the camera to the storm of the scene (the pane that has a free camera); without it no button.
function mountWeather(host, api, { open = false, look = null } = {}) {
  const btn = (cls, text, fn) => { const b = wxEl('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };

  // the default day and the scenes
  const cards = wxEl('div', 'cards');
  for (const s of [null, ...WX_SCENES.map((c) => sceneState(c.id))]) {
    const b = btn('', '', () => api.set(s)), mon = s && !s.label.includes(WX_MONTH_TH[s.month - 1]) ? WX_MONTH_TH[s.month - 1] + ' · ' : '';
    b.dataset.scene = s ? s.id : '';
    b.append(wxEl('b', '', s ? s.label : 'วันทั่วไป'), wxEl('em', '', s ? wxClock(s.localMin) : 'ค่าเริ่มต้น'),
      wxEl('span', '', s ? `${mon}ลม ${wxWindTh(s)} · ทัศนวิสัย ${wxVisTh(s.visibility_m)}` : 'ทัศนวิสัยและเมฆตามแถบเลื่อนในหน้าสำรวจ · ลมตามที่เลือกไว้'));
    cards.append(b);
  }

  // the statistics of a month, at the time of the scene clock; the month follows the clock until the viewer picks one
  const month = wxEl('select'), time = wxEl('span', 'readout'), stats = wxEl('div', 'row'), two = wxEl('div', 'btns');
  let picked = null;
  month.setAttribute('aria-label', 'เดือนของสถิติอากาศ');
  WX_MONTH_TH.forEach((m, i) => { const o = wxEl('option', '', m); o.value = String(i + 1); month.append(o); });
  month.onchange = () => { picked = +month.value; };
  const climo = (rng) => { const c = api.clock(), m = picked ?? c.month; picked = null; api.set(climoState(m, c.min, { rng })); };
  stats.append(wxEl('span', 'lbl', 'สถิติของเดือน'), month, time);
  two.append(btn('ghost', 'ค่าเฉลี่ยของเดือนและเวลานี้', () => climo(null)), btn('ghost', 'สุ่มหนึ่งวัน', () => climo(Math.random)));

  // a report of the viewer's own
  const paste = wxEl('details'), box = wxEl('textarea'), err = wxEl('p', 'err'), note = wxEl('div', 'note'), use = wxEl('div', 'row'), link = wxEl('a', '', 'เปิดรายงานล่าสุดของดอนเมือง');
  let mine = null, last = null;   // the state made from this box, while it is in use, and the state shown: the box's warnings and error go when another takes its place
  box.rows = 3; box.maxLength = 20000; box.spellcheck = false; box.placeholder = 'METAR VTBD 011400Z 23015KT 9000 -RA FEW018CB SCT040 BKN080 27/25 Q1006';
  for (const [k, v] of [['aria-label', 'ข้อความ METAR หรือ SPECI'], ['autocapitalize', 'characters'], ['autocomplete', 'off'], ['autocorrect', 'off']]) box.setAttribute(k, v);
  err.setAttribute('role', 'alert'); note.setAttribute('role', 'status');
  link.href = WX_METAR_URL; link.target = '_blank'; link.rel = 'noopener';
  use.append(btn('ghost', 'ใช้ METAR นี้', () => {
    const r = readReport(box.value);
    err.textContent = r.error ?? ''; note.replaceChildren();
    if (!r.state || !api.set(r.state)) return;
    mine = r.state;
    note.append(...[`ใช้รายงานนี้แล้ว: ${wxTimeTh(mine)} (เวลาไทย)`, ...r.warnings].map((w) => wxEl('p', '', w)));
  }), link);
  paste.append(wxEl('summary', '', 'วาง METAR จริง'), box, use, err, note,
    wxEl('p', 'hint', 'เปิดลิงก์ คัดลอกข้อความทั้งบรรทัด แล้ววางในช่องนี้ · ใช้เพื่อการฝึกในเกมเท่านั้น'));

  // the base of clouds where no report gives one (owner decision OD-CLOUDBASE, 04-weather.md §2.5)
  const low = wxEl('div', 'base'), seg = wxEl('div', 'seg'), says = wxEl('p', 'hint'), name = wxEl('span', 'lbl', 'ฐานเมฆเมื่อไม่มีรายงาน');
  for (const [rule, text] of [['metar', 'สถิติสนาม'], ['lcl', 'คำนวณจากอุณหภูมิ (LCL)']]) { const b = btn('', text, () => api.setBase(rule)); b.dataset.base = rule; seg.append(b); }
  seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', name.textContent); low.append(name, seg, says);
  // what the choice does now: the base used and what the other rule would give, or why it changes nothing
  function baseSays() {
    const of = (rule) => { const c = api.clouds(rule); return [...c.layers, ...c.rest.layers]; }, now = of(api.base()), alt = of(api.base() === 'lcl' ? 'metar' : 'lcl').filter((l) => l.baseEst);
    const mine = now.find((l) => l.baseEst && !alt.some((o) => o.base_m === l.base_m)), other = mine && (alt.find((o) => o.amt === mine.amt) ?? alt[0]);
    if (mine) return `ตอนนี้ชั้นเมฆ ${mine.amt} มีฐานราว ${wxFt(mine.base_m / FT)}${other ? ` · ถ้าใช้อีกแบบได้ราว ${wxFt(other.base_m / FT)}` : ''} (ค่าประมาณ)`;
    if (now.some((l) => l.baseEst)) return 'ฐานเมฆที่ไม่มีในรายงานของอากาศนี้เป็นค่าประมาณคงที่ ตัวเลือกนี้จึงไม่มีผล';
    return `อากาศที่ใช้อยู่${now.length ? 'มีฐานเมฆครบแล้ว' : api.clouds().cells.length ? 'มีเพียงเมฆ CB/TCU' : 'ไม่มีเมฆ'} ตัวเลือกนี้จึงไม่มีผล`;
  }

  // the weather in use, and what of it the scene does not show (always in sight, also with the details closed)
  const now = wxEl('details'), title = wxEl('summary'), list = wxEl('dl'), raw = wxEl('p', 'raw'), foot = wxEl('p', 'hint'), undrawn = wxEl('p', 'hint lines'), storm = look && btn('ghost', '', look);
  now.open = open; now.append(title, raw, list, foot);

  host.replaceChildren(cards, stats, two, paste, low, now, ...(storm ? [storm] : []), undrawn);

  function refresh() {
    const s = api.state(), c = api.clock();
    for (const b of cards.children) b.setAttribute('aria-pressed', String(b.dataset.scene === (s ? s.id : '')));
    if (picked === null) month.value = String(c.month);
    time.textContent = `เวลา ${wxClock(c.min)}`;
    if (mine && s !== mine) { mine = null; note.replaceChildren(); }
    if (s !== last) { last = s; err.textContent = ''; }
    title.textContent = `อากาศที่ใช้อยู่: ${s ? s.label : 'วันทั่วไป'}`;
    raw.textContent = s && s.raw ? s.raw.slice(0, 400) + (s.raw.length > 400 ? ' …' : '') : '';
    const look = { features: api.features, rule: api.base() }, rows = s ? wxText(s, look) : [], src = rows.find((r) => r.key === 'source');
    if (s) {
      // the scene clock may have been moved since: the weather stays that of its own time
      const at = rows.find((r) => r.key === 'time'), moved = c.month !== s.month;
      if (moved || c.min !== s.localMin) at.value += ` · ฉากอยู่ที่ ${moved ? WX_MONTH_TH[c.month - 1] + ' ' : ''}${wxClock(c.min)}`;
      rows.splice(rows.findIndex((r) => r.key === 'vis'), 0, { key: 'rwy', label: 'ทางวิ่งที่แนะนำ', value: api.runway() });
    }
    list.replaceChildren(...rows.filter((r) => r !== src).flatMap((r) => [wxEl('dt', '', r.label), wxEl('dd', '', r.value)]));
    undrawn.textContent = s ? wxNotDrawn(s, api.features, { rule: api.base(), still: api.still() }) : '';
    for (const b of seg.children) b.setAttribute('aria-pressed', String(b.dataset.base === api.base()));
    says.textContent = baseSays();
    if (storm) { const c = api.clouds().cells; storm.hidden = !c.length; storm.textContent = `หันกล้องไปทาง ${c[0]?.type ?? 'CB'} ในฉาก`; }
    foot.textContent = s ? `แหล่งข้อมูล: ${src.value}`
      : `อุณหภูมิ ${WX_DEFAULT.oatC} °C จุดน้ำค้าง ${WX_DEFAULT.dewC} °C QNH ${Math.floor(WX_DEFAULT.qnh)} hPa (ค่าประมาณของวันทั่วไป)`;
  }
  return { refresh };
}

// The cells the briefing gains while a weather state is in use: visibility, RVR of the runway chosen, weather, clouds, VMC or
// IMC (with the gate the Evaluator adds), and its footnote, which names the state's source in place of the default day's.
// ownWind: the wind is the state's own. startFt: the wheel height the flight starts at (Evaluator.ra0): a gate above it is not judged.
// rule: the base of clouds where no report gives one (cloudBaseFt, 13-clouds.js).
function wxBrief(el, s, rwyId, ownWind, startFt, rule = 'metar') {
  const val = (k) => wxText(s, { rule }).find((r) => r.key === k).value, foot = el.lastElementChild, rvr = metarRvrFor(s, rwyId);
  const vis = val('vis'), pair = rvr && vis.length < 12;   // a long text ('ตั้งแต่ 10 กม. (…)', a directional minimum) takes the whole row
  const cell = (k, v, col) => { const d = wxEl('div', 't'); d.style.gridColumn = col; d.append(wxEl('small', '', k), wxEl('b', '', v)); foot.before(d); };
  cell('ทัศนวิสัย', vis, pair ? 'span 1' : '1 / -1');
  if (rvr) cell(`RVR ทาง ${rwyId}`, wxRvrTh(rvr).replace(/^\S+ (= )?/, ''), pair ? 'span 2' : '1 / -1');   // without the end the report names
  cell('อากาศ', val('wx'), '1 / -1');
  cell('เมฆ', val('cloud'), '1 / -1');
  cell('VMC/IMC', val('rules') + (!wxImc(s, rule) ? '' : startFt >= 1000 ? ' · เพิ่มจุดตรวจความเสถียรที่ 1,000 ft' : ' · จุดตรวจความเสถียรที่ 1,000 ft จะไม่ได้ตรวจ เพราะเที่ยวนี้เริ่มต่ำกว่านั้น ถ้าต้องการให้เริ่มที่ 4 NM'), '1 / -1');
  foot.firstElementChild.textContent = `${s.label} · ${val('source')}${ownWind ? '' : ' · ลมมาจากตัวเลือกลม ไม่ใช่ลมของสภาพอากาศนี้'}`;
}
