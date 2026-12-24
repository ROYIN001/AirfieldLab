// ───────────────────────── The 172's own 3D model ─────────────────────────
// Row of TYPE_MODELS (71-model.js). One airframe serves both 172 cards: they share span, wing area, eye, wheel and engine
// points. The control wheels are the only parts the common rig does not turn: 4° for each degree of aileron (70° each way
// at the cards' stops) and up to 11 cm of slide with the elevator.
const YOKE_X = 0.406;   // where the file has the hubs with the elevator neutral
TYPE_MODELS.push({
  file: 'models/c172s.json', types: ['c172s', 'c172r'], parts: ['nose_oleo', 'yokeL', 'yokeR'],
  extra(N, { de = 0, da = 0 }) { for (const y of [N.yokeL, N.yokeR]) { y.rotation.x = da * 4; y.position.x = YOKE_X + de * 0.22; } },
});
