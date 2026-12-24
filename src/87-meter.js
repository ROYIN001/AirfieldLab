// ───────────────────────── Frame meter (DOM): the bar at the bottom of the picture and the 10 s measurement ─────────────
// Plan item P1. The statistics, the GPU timer and the words are in 28-quality.js. The bar is one line along the bottom edge
// (two where the cells need them) and the camera buttons above it move up, with the HUD's localizer scale (hudLocY) above
// them, so it never lies over the HUD, the instruments, the FMA, the touch controls, a pin's card or a message. Everything
// stays in the page: the report is text for the viewer to copy. Text nodes only, never HTML.

// viewport: the picture's element. meshes: { label: mesh or list of them } of the weather parts, timed around their own draw. level: key of
// QUALITY; note: what the report adds to it, or ''. boxes: the check boxes that switch it (both panes). store: { get, set } of
// the page (afl-meter). key(): what makes the scene (view, mode, size, time of day, weather, flight), a list of fixed length
// whose items are compared one by one; place(): the scene in Thai for the report. flying(): a training flight is under way, so
// the report waits for a press. toast(text): the page's message line.
function mountMeter(viewport, { renderer, meshes, level, note = '', boxes, store, key, place, flying, toast }) {
  const btn = (cls, text, fn) => { const b = wxEl('button', cls, text); b.type = 'button'; b.onclick = fn; return b; };
  const bar = wxEl('div', 'ov meter'), cells = wxEl('div', 'cells'), go = btn('', '', press);
  bar.setAttribute('role', 'group'); bar.setAttribute('aria-label', 'ตัววัดความลื่น'); bar.append(cells, go);

  // the report: a read-only text box, so the text can be selected where a sandboxed frame blocks the clipboard
  const card = wxEl('div', 'ov mrep'), box = wxEl('textarea'), said = wxEl('p', 'hint'), row = wxEl('div', 'btns');
  card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'รายงานความลื่น'); said.setAttribute('role', 'status');
  box.readOnly = true; box.rows = 14; box.spellcheck = false; box.setAttribute('aria-label', 'ข้อความรายงาน');
  const copyBtn = btn('primary', 'คัดลอก', copy);
  row.append(copyBtn, btn('ghost', 'ปิด', closeReport)); card.append(box, said, row);
  // on the page, not the card: a report that opened by itself leaves the focus where the viewer has it
  document.addEventListener('keydown', (e) => { if (shown && e.key === 'Escape') { closeReport(); e.stopPropagation(); } });   // it closes the report only, not full screen too (90-app.js, on the window)

  const live = new MeterSet(), gpu = new GpuMeter(renderer.getContext(), (label, ms) => { live.addGpu(label, ms); run?.set.addGpu(label, ms); });
  // run: the measurement under way; report: a finished one the viewer has not opened; shown: the card is on the picture;
  // dead: the WebGL context is lost, so the frames are empty and none counts; left: a measurement ended with the tab hidden
  let on = false, last = null, t0 = 0, drawn = 0, scene = [], run = null, report = '', shown = false, dead = false, left = false, flew = false, width = 0;

  const where = () => { const c = renderer.domElement; return { level, w: c.width, h: c.height, pr: renderer.getPixelRatio() }; };
  const newRun = () => ({ set: new MeterSet(METER_N * 5), ms: 0, t0: null });   // 5 × 600: the whole 10 s on a 240 Hz screen
  // One line; two (.m2) when the cells do not fit on it; without the size of the picture (.tight) when they do not fit on
  // two. It goes back only when the width of the picture changes: the camera buttons must not move up and down with a digit.
  function fit() {
    const cl = viewport.classList, over = () => cells.scrollHeight > cells.clientHeight + 4;
    if (viewport.clientWidth !== width) { width = viewport.clientWidth; cl.remove('m2', 'tight'); }
    for (const c of ['m2', 'tight']) if (!cl.contains(c) && over()) cl.add(c);
  }
  function show() {   // twice a second
    cells.replaceChildren(...meterCells(meterFigures(live, where(), gpu.supported)).map((c) => {
      const s = wxEl('span', c.state || ''); s.dataset.k = c.k;
      if (c.label) s.append(wxEl('small', '', c.label));
      s.append(wxEl('b', '', c.text)); if (c.unit) s.append(wxEl('small', '', c.unit));
      return s;
    }));
    // what a press does, with the seconds left while it measures
    const t = run ? `หยุดวัด · ${Math.max(0, Math.ceil((METER_RUN_MS - run.ms) / 1000))}` : report ? 'ดูรายงาน' : 'วัด 10 วินาที';
    if (go.textContent !== t) go.textContent = t;
    fit();
  }
  // another picture: the figures start again, and so does the measurement under way
  function again() {
    live.reset(); gpu.drop();
    if (run) { run = newRun(); toast('ภาพเปลี่ยนระหว่างวัด เริ่มนับ 10 วินาทีใหม่'); }
  }
  function press(e) {
    if (e?.detail > 0) go.blur();   // clicked with the mouse: Space and Enter are free again, as with the page's own buttons
    if (run) run = null;
    else if (report) openReport(true);
    else { closeReport(); live.reset(); gpu.drop(); run = newRun(); }
    show();
  }
  function finish() {
    const seconds = run.ms / 1000, gl = renderer.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpuName = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER) ?? '');
    report = meterReport(meterFigures(run.set, where(), gpu.supported), { place: place(), gpuName, seconds, note });
    run = null;
    const wait = flying(); toast('วัดความลื่นเสร็จแล้ว' + (wait ? ' กด "ดูรายงาน" ที่แถบด้านล่างของภาพ' : ''));   // read out too: #toast is a status
    if (!wait) openReport(false);
  }
  function openReport(focus) {
    box.value = report; report = ''; said.textContent = ''; viewport.append(card); shown = true;
    if (focus) copyBtn.focus();
  }
  function closeReport() { card.remove(); shown = false; }
  async function copy() {
    let ok = true;
    try { await navigator.clipboard.writeText(box.value); } catch (e) {   // blocked, or no clipboard in this frame
      box.focus(); box.select();
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      if (ok) copyBtn.focus();   // out of the text again; it stays selected and in focus only where the viewer must copy it
    }
    said.textContent = ok ? 'คัดลอกแล้ว' : 'หน้านี้คัดลอกให้ไม่ได้ เลือกข้อความไว้ให้แล้ว กด Ctrl+C (⌘C) หรือแตะค้างแล้วเลือกคัดลอก';
  }

  function set(want) {
    for (const b of boxes) b.checked = want;
    if (want === on) return;
    on = want; last = null; run = null; report = ''; scene = []; live.reset();
    viewport.classList.toggle('metered', on);
    if (on) {
      gpu.start(); viewport.append(bar);
      for (const [k, a] of Object.entries(meshes)) for (const m of [a].flat()) { m.onBeforeRender = () => gpu.begin(k); m.onAfterRender = () => gpu.end(k); }
      show();
    } else {
      gpu.stop(); bar.remove(); closeReport();
      for (const m of Object.values(meshes).flat()) { delete m.onBeforeRender; delete m.onAfterRender; }   // back to three.js's empty ones
    }
  }
  for (const b of boxes) b.onchange = (e) => { store.set('afl-meter', e.target.checked ? '1' : '0'); set(e.target.checked); };
  // nothing is measured while the tab is hidden: the frame that spans it does not count, and a measurement is given up,
  // which the page says when it shows again
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) { if (left) toast('หยุดวัดแล้วเพราะออกจากหน้านี้ กดวัดใหม่ได้'); left = false; return; }
    last = null;
    if (run) { run = null; left = true; show(); }
  });
  // The events, not only GpuMeter's own look at the context: a hidden tab can lose and get back its context with no frame between.
  renderer.domElement.addEventListener('webglcontextlost', () => { dead = true; gpu.lose(); });
  renderer.domElement.addEventListener('webglcontextrestored', () => { dead = false; last = null; again(); });
  set(store.get('afl-meter', '0') === '1');

  return {
    // now: the frame's time stamp, first thing in the frame
    frame(now) {
      if (!on || dead) return;
      t0 = performance.now();
      const fly = flying();
      if (fly && !flew && shown) { report = box.value; closeReport(); show(); }   // a flight starts under an open report: it waits behind the button again
      flew = fly;
      const k = key(), dt = last === null ? NaN : now - last; last = now;
      if (k.some((v, i) => v !== scene[i])) { scene = k; again(); }
      else {
        live.frame.push(dt);
        if (run) {
          run.t0 ??= now;
          if (run.set.frame.push(dt)) run.ms += dt;
          // by the clock too: frames of over a second count for nothing
          if (run.ms >= METER_RUN_MS || now - run.t0 > 3 * METER_RUN_MS) { finish(); show(); drawn = now; }
        }
      }
      gpu.frame();
      if (now - drawn > 500) { drawn = now; show(); }
    },
    begin: (label) => gpu.begin(label), end: (label) => gpu.end(label),
    done() { if (!on || dead) return; gpu.close(); const ms = performance.now() - t0; live.script.push(ms); run?.set.script.push(ms); },   // last thing in the frame
  };
}
