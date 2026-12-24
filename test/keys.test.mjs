// Keyboard handling (owner's research round 1, docs/research/01-flight-physics/11-input.md, T-I-07 and T-I-08).
// The decisions live in src/18-keys.js (KeyState); src/90-app.js only applies them, and the last test checks that it
// still does. Run: node --test test/keys.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const src = fs.readFileSync(new URL('../src/18-keys.js', import.meta.url), 'utf8');
const K = new Function('"use strict";\n' + src + '\nreturn { DEFAULT_KEYMAP, TOGGLE_ACTIONS, keymapProblems, resolveKey, isToggleEdge, KeyState };')();
const FLY = { train: true, flying: true };
const ev = (code, o = {}) => ({ code, repeat: false, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...o });

test('T-I-07: no modifier keys in the keymap; keys pressed with Ctrl, Meta or Alt do nothing', () => {
  assert.deepEqual(K.keymapProblems(K.DEFAULT_KEYMAP), []);
  assert.equal(K.resolveKey('KeyW', { ctrl: true }), null);
  assert.equal(K.resolveKey('KeyR', { meta: true }), null);
  // the check itself flags the old map (Shift/Ctrl throttle)
  assert.deepEqual(K.keymapProblems({ ShiftLeft: 'tu', ControlLeft: 'td', ControlRight: 'td' }), ['ControlLeft', 'ControlRight']);
  // through the handler: Ctrl+W, Ctrl+S, Cmd+R and Alt+D neither hold a key, fire a toggle nor block the browser
  const k = new K.KeyState();
  for (const e of [ev('KeyW', { ctrlKey: true }), ev('KeyS', { ctrlKey: true }), ev('KeyR', { metaKey: true }), ev('KeyD', { altKey: true })]) {
    const d = k.down(e, FLY);
    assert.ok(!d.fire && !d.prevent && d.act === null, e.code);
  }
  assert.equal(k.size, 0);
});

test('pressing Ctrl, Meta or Alt releases held flight keys; Shift does not', () => {
  const k = new K.KeyState();
  k.down(ev('KeyS'), FLY); assert.ok(k.has('dn'));
  k.down(ev('ShiftLeft', { shiftKey: true }), FLY); assert.ok(k.has('dn'), 'Shift keeps the held key'); assert.ok(k.has('fine'), 'and is held itself');
  k.down(ev('KeyD', { shiftKey: true }), FLY); assert.ok(k.has('rt'), 'a key pressed with Shift is a flight key');
  k.down(ev('ControlLeft', { ctrlKey: true }), FLY); assert.equal(k.size, 0, 'Ctrl releases it');
  k.down(ev('KeyA'), FLY); k.down(ev('AltLeft', { altKey: true }), FLY); assert.equal(k.size, 0, 'Alt releases it');
});

test('macOS: S held, Cmd pressed and released, no keyup for S arrives: nothing stays held', () => {
  const k = new K.KeyState();
  k.down(ev('KeyS'), FLY);
  k.down(ev('MetaLeft', { metaKey: true }), FLY);
  k.up(ev('MetaLeft'));   // the browser never sends the keyup of S released while Cmd was down
  assert.equal(k.size, 0);
  // Cmd's keyup releases held keys by itself (its keydown may have gone to another window)
  for (const code of ['MetaLeft', 'MetaRight', 'OSLeft']) {
    k.down(ev('KeyS'), FLY); assert.ok(k.has('dn'));
    k.up(ev(code)); assert.equal(k.size, 0, `keyup ${code}`);
  }
});

test('two keys held: releasing one keeps the other; toggles are never held; modifier codes clear on their own', () => {
  const k = new K.KeyState();
  k.down(ev('KeyW'), FLY); k.down(ev('KeyD'), FLY);
  assert.deepEqual([...k].sort(), ['rt', 'up']);
  k.up(ev('KeyD'));
  assert.deepEqual([...k], ['up'], 'releasing D keeps W');
  k.up(ev('KeyX')); assert.deepEqual([...k], ['up'], 'keyup of an unbound key changes nothing');
  // a toggle key is not a held key, even before its keyup
  k.down(ev('KeyC'), FLY); assert.deepEqual([...k], ['up']);
  k.up(ev('KeyC')); assert.deepEqual([...k], ['up']);
  // a key that arrives with a modifier flag releases what was held and is not added (the modifier is down)
  k.down(ev('KeyA', { ctrlKey: true }), FLY); assert.equal(k.size, 0);
  // modifier keys clear by their code alone: AltGr on Linux is AltRight with altKey false, and some browsers report
  // the Windows key as OSLeft / OSRight with metaKey false
  for (const code of ['ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight']) {
    k.down(ev('KeyS'), FLY); assert.ok(k.has('dn'));
    k.down(ev(code), FLY); assert.equal(k.size, 0, `keydown ${code}`);
  }
});

test('throttle on = / − , PageUp / PageDown and Numpad 9 / 3, not on Shift or Ctrl; Shift is the fine mode', () => {
  for (const c of ['Equal', 'PageUp', 'Numpad9']) assert.equal(K.resolveKey(c), 'tu', c);
  for (const c of ['Minus', 'PageDown', 'Numpad3']) assert.equal(K.resolveKey(c), 'td', c);
  for (const c of ['ControlLeft', 'ControlRight']) assert.equal(K.resolveKey(c), null, c);
  for (const c of ['ShiftLeft', 'ShiftRight']) assert.equal(K.resolveKey(c), 'fine', c);   // research round 1 §11.4.4
  const k = new K.KeyState();
  k.down(ev('PageUp'), FLY); assert.ok(k.has('tu')); k.up(ev('PageUp')); assert.ok(!k.has('tu'));
  assert.equal(K.resolveKey('toString'), null);   // no inherited properties
});

test('elevator trim (plan D1, 11-input.md §11.4.3): [ Home Numpad 7 nose down, ] End Numpad 1 nose up, held keys that no other action uses', () => {
  for (const c of ['BracketLeft', 'Home', 'Numpad7']) assert.equal(K.resolveKey(c), 'nd', c);
  for (const c of ['BracketRight', 'End', 'Numpad1']) assert.equal(K.resolveKey(c), 'nu', c);
  assert.equal(K.resolveKey('BracketLeft', { meta: true }), null, 'Cmd+[ stays the browser\'s Back');
  const k = new K.KeyState();
  assert.deepEqual(k.down(ev('BracketRight'), FLY), { act: 'nu', fire: false, prevent: true });
  k.down(ev('BracketRight', { repeat: true }), FLY); assert.deepEqual([...k], ['nu'], 'held, whatever the key repeat does');
  k.up(ev('BracketRight')); assert.equal(k.size, 0); assert.deepEqual([...k.frame()], ['nu'], 'a tap shorter than a frame trims for one frame');
  assert.equal(new K.KeyState().down(ev('End'), { train: true, flying: false }).prevent, false, 'End still scrolls outside a flight');
  // one meaning per physical key: the source of the map holds no code twice (a later one would silently win)
  const body = src.slice(src.indexOf('const DEFAULT_KEYMAP = {'), src.indexOf('const TOGGLE_ACTIONS')).replace(/\/\/.*$/gm, '');
  const codes = [...body.matchAll(/([A-Za-z0-9]+): '/g)].map((m) => m[1]);
  assert.equal(codes.length, Object.keys(K.DEFAULT_KEYMAP).length); assert.equal(new Set(codes).size, codes.length, 'no key bound twice');
});

test('T-I-08: a held toggle key fires once (key repeat ignored), for C, T, P and R', () => {
  for (const code of ['KeyC', 'KeyT', 'KeyP', 'KeyR']) {
    const k = new K.KeyState();
    let fired = 0;
    if (k.down(ev(code), FLY).fire) fired++;
    for (let i = 0; i < 20; i++) if (k.down(ev(code, { repeat: true }), FLY).fire) fired++;
    k.up(ev(code));
    assert.equal(fired, 1, code);
    assert.equal(k.size, 0, `${code} is not a held key`);
  }
  // toggles only in training mode; Ctrl+C never
  const k = new K.KeyState();
  assert.equal(k.down(ev('KeyC'), { train: false, flying: false }).fire, false);
  assert.equal(k.down(ev('KeyC', { ctrlKey: true }), FLY).fire, false);
});

test('while flying, every bound key blocks the page default (no scrolling); otherwise nothing is blocked', () => {
  const k = new K.KeyState();
  for (const code of Object.keys(K.DEFAULT_KEYMAP)) assert.equal(k.down(ev(code), FLY).prevent, true, code);
  for (const code of ['ArrowDown', 'PageDown', 'KeyC']) assert.equal(new K.KeyState().down(ev(code), { train: true, flying: false }).prevent, false, code);
  assert.equal(k.down(ev('KeyZ'), FLY).prevent, false, 'unbound keys keep their default');
  // Space has no job in a flight, but must not scroll the page; on a button, link or box it keeps its own
  assert.deepEqual(k.down(ev('Space'), FLY), { act: null, fire: false, prevent: true }); assert.equal(k.down(ev('Space'), { ...FLY, control: true }).prevent, false); assert.equal(k.down(ev('Space'), { train: true, flying: false }).prevent, false);
});

test('every toggle and held action has a key', () => {
  const acts = new Set(Object.values(K.DEFAULT_KEYMAP));
  for (const a of ['up', 'dn', 'lt', 'rt', 'rl', 'rr', 'tu', 'td', 'br', 'fine', 'nd', 'nu', 'lookL', 'lookR', 'lookU', 'lookD', 'cam', 'take', 'pause', 'restart', 'flapDn', 'flapUp', 'gear', 'ahead', 'panel', 'hud', 'light']) assert.ok(acts.has(a), a);
  // the levers and the looks act once per press, also under key repeat; the head turns while its key is held
  const ks = new K.KeyState(), ctx = { train: true, flying: true };
  assert.deepEqual(ks.down(ev('KeyF'), ctx), { act: 'flapDn', fire: true, prevent: true }); assert.equal(ks.down(ev('KeyF', { repeat: true }), ctx).fire, false);
  assert.equal(ks.down(ev('KeyJ'), ctx).fire, false); assert.ok(ks.frame().has('lookL')); assert.ok(ks.frame().has('lookL'), 'held'); ks.up(ev('KeyJ')); assert.ok(!ks.frame().has('lookL'));
});

test('the key list of the setup (and of the flight, a copy of it): every key it names does what it says, and no action is left out', () => {
  const html = fs.readFileSync(new URL('../src/template.html', import.meta.url), 'utf8'), app = fs.readFileSync(new URL('../src/90-app.js', import.meta.url), 'utf8');
  const help = html.match(/<p class="hint" id="keyHelp">([\s\S]*?)<\/p>/)[1];
  const CODE = { '↑': 'ArrowUp', '↓': 'ArrowDown', '←': 'ArrowLeft', '→': 'ArrowRight', '=': 'Equal', '-': 'Minus', PgUp: 'PageUp', PgDn: 'PageDown', '[': 'BracketLeft', ']': 'BracketRight', Shift: 'ShiftLeft' };
  const said = help.split(' · ').map((s) => [s.replace(/<kbd>.*?<\/kbd>|[/]/g, '').replace(/^คีย์บอร์ด:/, '').trim(), [...s.matchAll(/<kbd>(.*?)<\/kbd>/g)].map((m) => K.resolveKey(CODE[m[1]] ?? (m[1].length === 1 ? 'Key' + m[1] : m[1])))]);
  const of = (word) => { const x = said.filter(([t]) => t.includes(word)); assert.equal(x.length, 1, word); return x[0][1].join(); };
  assert.deepEqual([of('ก้มเงย'), of('เอียง'), of('หางเสือ'), of('คันเร่ง'), of('trim'), of('เบรก'), of('กล้อง'), of('ออโต้ไพลอต'), of('พักบินต่อ'), of('เริ่มเที่ยวบินใหม่ทันที'), of('ทีละน้อย'), of('แฟลป'), of('เก็บล้อ'), of('หันมอง'), of('มองตรงไป'), of('แผงหน้าปัด'), of('HUD'), of('ไฟลงจอด')],
    ['up,dn,up,dn', 'lt,rt,lt,rt', 'rl,rr', 'tu,td,tu,td', 'nd,nu,nd,nu', 'br', 'cam', 'take', 'pause', 'restart', 'fine', 'flapDn,flapUp', 'gear', 'lookL,lookR,lookU,lookD', 'ahead', 'panel', 'hud', 'light']);
  assert.deepEqual([...new Set(said.flatMap((x) => x[1]))].sort(), [...new Set(Object.values(K.DEFAULT_KEYMAP))].sort());
  assert.match(html, /<details class="more" id="keysLive"><summary>ปุ่มบังคับ<\/summary><p class="hint"><\/p><\/details>/); assert.match(app, /\$\('#keysLive'\)\.hidden = isTouch; \$\('#keysLive p'\)\.append\(\.\.\.\$\('#keyHelp'\)\.cloneNode\(true\)\.childNodes\);/);
});

test('the app applies these decisions (src/90-app.js wiring)', () => {
  const app = fs.readFileSync(new URL('../src/90-app.js', import.meta.url), 'utf8');
  assert.match(app, /keys:\s*new KeyState\(\)/, 'app.keys is a KeyState');
  assert.match(app, /addEventListener\('keydown',[\s\S]{0,300}?app\.keys\.down\(e,/, 'keydown goes through app.keys.down');
  assert.match(app, /if \(k\.prevent\) e\.preventDefault\(\)/, 'keydown applies prevent');
  assert.match(app, /control: !!\(tg && tg\.closest && tg\.closest\('button, a, summary, input'\)\)/, 'and says when the key went to a control');
  assert.match(app, /if \(!k\.fire\) return;/, 'toggles only when fire');
  assert.match(app, /addEventListener\('keydown',[\s\S]{0,200}?!\/\^\(checkbox\|radio\)\$\/i\.test\(tg\.type\)/, 'a focused checkbox (#chkHorn) does not swallow flight keys');
  assert.match(app, /addEventListener\('keyup', \(e\) => app\.keys\.up\(e\)\)/, 'keyup goes through app.keys.up');
  assert.match(app, /addEventListener\('blur', \(\) => app\.keys\.clear\(\)\)/, 'blur clears');
  assert.match(app, /addEventListener\('visibilitychange', \(\) => \{ if \(document\.hidden\) app\.keys\.clear\(\); \}\)/, 'hidden tab clears');
  assert.doesNotMatch(app, /KEYMAP\[e\.code\]|e\.code === 'Key[CTPR]'/, 'no second key map or raw toggle checks in the app');
});
