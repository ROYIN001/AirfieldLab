# Airfield Lab — Don Mueang (VTBD)

Browser 3D airfield explorer and landing-training simulator for Bangkok Don Mueang International Airport.
Single page built from `src/` plus data files, three.js r186 loaded from jsDelivr. The owner (Thai) also
runs **Orbitlab**, a space-physics site; this project reuses Orbitlab's physics (US Standard Atmosphere 1976 port).

## Owner rules
- All user-facing UI text is Thai. Keep aviation terms (ILS, PAPI, RNP, TDZ, Vref) in English.
- Real-world facts must come from public sources and be cited in the UI or comments: AIP Thailand for the
  aerodrome, OpenStreetMap for layout (keep the "© OpenStreetMap contributors (ODbL)" credit in the footer).
- Military content: public sources only, generic depiction. No unit names, emblems or academy names. The cards of real
  types and the UI name no military user at all, not even generically (`test/cards.test.mjs`).
- Estimated values (building and tower heights, parked aircraft) must be labelled as estimates.
- Licences (research round 5 §11, round 1 §12): the OSM-derived files in `data/` are ODbL and listed in
  `data/LICENSE-DATA.md`. A new data file gets a row there, and a new JSON file in `data/` `source` and `license`
  fields (top level, or in `_meta` where a parameter card keeps its metadata). Its credit joins the footer of both
  panes (explore and train) when its data arrives, not before; the PNG snapshot stamps `SHOT_CREDIT`
  (`src/85-shot.js`), the ODbL notice and the link to the data that a screenshot needs. Never commit a source from §11 table 11.3 (GlobalBuildingAtlas, FABDEM, TanDEM-X, IVAO sector
  files, X-Plane CIFP, BMA BDCTL_POLYGON), an AIP chart or PDF, or GPL/LGPL text or a JSBSim file.
  `test/licenses.test.mjs` fails on the names in `forbidden_sources` (any case, in `data/`, `src/`, `tools/`, `test/`),
  on .tif/.tiff/.jp2/.pdf files and on GPL/LGPL or JSBSim text. Review keeps out the rest: an AIP chart in another
  format, and the two table 11.3 rows that are not on the list (3D-GloBFP, licence not checked; MERIT DEM, only
  under its ODbL option). Only the owner adds a file or pattern to `gpl_guard_allowlist` in
  `test/fixtures/license_policy.json`.

## Commands
- Build: `node build.mjs` → `dist/index.html`, and copies `data/` (sub-folders included) into `dist/`.
  `node build.mjs --preview <PR number>` builds a pull request's preview page into `dist-preview/pr-<n>/` and prints
  the Artifact `files` map (see "Preview each pull request").
- Aircraft cards (plan C1): `node tools/aircraft/build_cards.mjs [--check | --only <id>]` writes the six light-aircraft
  cards `data/aircraft/<id>.json` from `docs/research/02-light-aircraft/params-light.json`; `--check` writes nothing and
  exits 1 naming each card that differs (`test/cards.test.mjs` runs it). Never edit those six by hand: a change to
  `params-light.json`, to a reference row of a round 1 or round 2 topic file (it gives each `_meta.sources` entry its
  text and link), to round 2's `lm_lib.mjs`, `lm_card.mjs` or `lm_inertia.mjs` (type resolution, gear, inertia), to the
  generator, or to physics that moves the CL/Cm lines (the stall-warning solve flies the sim) regenerates them in the
  same PR, also when the PR is research-only (see Research CI). It never writes `trainer.json` and the cards do not
  depend on it, but it reads it through `test/harness.mjs`, so a broken trainer card stops it too (`tools/README.md`).
  Since plan C4 it also writes the seven airliner cards through `tools/aircraft/build_airliners.mjs` from round 3's
  `docs/research/03-airliners/params-<type>.json` (read only, never edited; every fix is made in the generator);
  `--check` and `--only` cover all thirteen. The same rule holds: never edit them by hand, and a change to a round 3
  params file, a round 3 reference row or the generator regenerates them in the same PR.
- Run: `python3 -m http.server 8080 -d dist`, open http://localhost:8080 (needs HTTP: the page fetches its data).
- Tests (Node ≥ 22, no dependencies, `node:test` + `node:assert/strict`): `node --test "test/**/*.test.mjs"`
  (quote the glob: a bare `node --test` would also run `test/shots.mjs`, `test/harness.mjs`, `test/lib/*.mjs` and
  the research scripts under `docs/research/` whose names match Node's default test patterns).
  One line per file; what each checks, against which source and at which tolerance, stands in its head comment, its test
  titles and its assertions, and so do the research test ids (grep the id). Files with no time take 10 s or less:
  - `geo`, `aip` (`RWY_DATA`, the derived geometry and the AIP facts in the UI text against
    `test/fixtures/aip_vtbd_current.json`), `obstacles` (AD 2.10, DVOR/DME), `papi` (the three sitings, ILS and PAPI at the
    antenna and the eye, every type's eye, antenna and wheels), `lights`, `siting` (17 s, the trees and buildings of the
    real data), `visibility`, `skylut` (9 s, plan P6: the sky's numbers, tables, uniforms and fallback against published values
    and the Monte Carlo reference of `test/lib/skymc.mjs`, whose fixture `test/fixtures/sky_reference.json` holds the
    coefficients it was made with: after a change to them `node test/lib/skymc.mjs`, 4 threads, about 8 min. It runs no shader:
    the `ci` and `sky` screenshot sets do), `clouds` (plan P7, the scene as data: every report printed in `04-weather.md`, bases,
    amounts as shares of the pattern, storms clear of the runway lanes and of every type's circuit, at most three flashes a second), `layers` and `cb`
    (`CloudSystem` and `CbTowers` on a stand-in for three.js: what the shaders get, the draw order, the texture readings of a pixel,
    the flash gate; no shader runs: the `ci` and `cloud` screenshot sets measure the picture).
  - `flight` (start trim, `setParked` of every card, the trainer's autoland in each wind on 21R), `runways` (calm and `xl` on
    the four ends), `gpsag` (the antenna on the beam: through the Vapp → Vref bleed, and on the airliners up to the flare),
    `autoland` (1 min, the airliners' own laws and ground spoilers: research T-O-*, sampled winds, limits, bounce, hand-overs,
    ASSIST, robustness; its header says what is a known gap), `assist` (a robot pilot in ASSIST and
    DIRECT), `direct` (the pilot's trim, hand-overs, actuators; known gap T-C-12, 0.183 s for 0.10 s through the key ramp),
    `stall`, `modes`, `controls` (nz, ny), `numerics` (time step, interpolation, pause), `trim`, `weather` (air and wind),
    `levers` (1 min, the flap and gear levers: each card's table and times, limits and warnings, clean starts flown by a robot, a landing without wheels; it also flies every type beside origin/main until main has the levers itself).
  - `aircraft` (reader, leaf format of every card, `Aircraft.step` ≤ 20 µs), `cards` (the six light cards, the generator's
    `--check`, the selector), `kias`, `speeds` (`SPD`, `Approach`), `r3cards` (the airliner cards; `AIRLINER_AUTOLAND`, the
    Autopilot's regression table: no crash, main wheels first; and the Thai notes that follow it), `airliner` (trims; `GAPS` waits for plan K1, `UNREAD` for K4;
    `AIRLINER_LOCK_PRINT=1` prints its pins), `types` (25 s, the research's flight tests on every type and the regression lock
    `LOCK`, `AUTOLAND` and `DEFERRED`; `TYPES_LOCK_PRINT=1` prints the numbers for a physics PR that moves them on purpose).
  - `eval` (40 s, the 41 rules, gates, score, go-around, debrief and the page beside a flight; an inactive rule fails the test
    once the model has its signal), `circuit` (10 s, geometry, no flight), `circuit_flight` (1 min, a robot flies the HUD's cue
    round every type's circuit; known gap `SHORT`), `circuit_off` (30 s, off the drawn path), `wxstate` (17 s; it cuts functions
    out of `90-app.js` between text marks: move the marks when that code moves), `metar`.
  - `keys`, `input`, `page` (the assembled script, element ids, the pixels of the land-use maps, what a build and a preview hold),
    `flow` (the page around a flight: `87-flow.js` and the lines of `90-app.js` that use it), `start` (the stop messages, the
    guard script, errors in the frame loop, a lost WebGL context), `shots`, `model` (the trainer's 3D model
    against its SHA-256 and the card, through the whole loader; a bad file leaves the drawn trainer), `typemodel` (the other types'
    own models, with the trainer's file standing in: legs, change of type, a file that fails; helpers in `test/lib/model.mjs`), `model-c172s` (the 172's own model against both 172
    cards, and its control wheels), `model-da42` (the DA42 NG's and the DA42 TAE 125's own models against their cards; the legs inside the skin and clear of the doors), `model-da40`
    (its file against both DA40 cards and through the rig), `model-atr72` (the ATR 72-600's own model against its card; its struts in one
    piece, the legs inside the skin when up, the nose leg clear of its doors all the way), `model-a320` (both A320 models against their cards;
    folded legs inside the skin, no tyre through a door at any point of the travel, links and stays in one piece), `model-b738` (the 737-800's
    own model against its card; the parts its row turns, the legs in the belly), `licenses`
    (credits, AIRAC cycle, forbidden sources, GPL guard), `watch`, `register`, `oracle` (below).
  - `quality` (`28-quality.js`, `87-meter.js` and their wiring, on stand-ins for WebGL and the DOM: the level table against
    04-weather.md §7.6, low's city as a subset of medium's, every line of `src/` that reads the quality level: a new one is added
    there, after checking that it gates nothing a trainee needs; `QUALITY_BUILT` is pinned per level, so a plan item that draws a new
    feature moves it).
  - The cockpit: `panel` (10 s, the instrument state of every type against its flight, its pointers and mode line; every
    screen for every type and state on a recording 2D context: finite figures, no maker's name), `panel-boeing` (the 737's displays), `look` (the head), `cockpit` (25 s, each row of
    `COCKPITS` against its model file: screens, levers, covers, clicks, what the looks show, the near plane), `cabin` (the light solver and the materials that read it).
  Autoland score floors sit at or just under the measured values and are not lowered to get green (plan D3's new rules lowered `xl` of the trainer and three
  light types on purpose, `XL_FLOOR` in `types`; the assist robot's floor is a loose 50); touchdown points and every mode value have regression bands.
  A physics change that moves them updates the test in the same PR.
  `test/lib/` is for tests only: `fstd.mjs` (`trim`, `linearise`, `modes`), `rcard.mjs` (`researchCard(id)`, a card in memory for a
  round 2 type with no file in `data/aircraft/`), the robots `stall_recovery.mjs`, `circuit_robot.mjs` and
  `lever_robot.mjs`, `panel.mjs` (the screens without a browser), `png.mjs`, `oracle.mjs`.
  The oracle flies from the state, `AC` numbers and field elevation recorded in its fixture, so tuning `AC` (the
  card) or retrimming `setApproach` does not touch it; a change to the terms of `Aircraft.deriv`, a new or renamed
  numeric `AC` field, or `AC.engines` other than one engine along body +x through the CG (the oracle checks it), needs
  the same change in `tools/jsbsim/make_model.py` and a fixture regenerated from a committed tree
  (`python tools/jsbsim/run_cases.py`, offline, Python ≥ 3.10, `pip install jsbsim==1.3.3`; `tools/jsbsim/README.md`).
  `step` and `atmosphere` are not mirrored: JSBSim flies its own US 1976 atmosphere, so an atmosphere change that
  moves the density at 230–310 m (humid air) must leave the oracle on the dry ISA. It does not cover ground effect,
  the stall blend, the gear or the airliners' ground spoilers (0 in the air, null on the trainer; the test asserts both); a
  change to the α̇ estimate in `updateAir` alone needs no new fixture.
  `ORACLE_AC_FROZEN=1` also compares `AC` with the fixture's numbers, for a change that should keep them; since plan D2 it
  fails by design on the nine the trainer took from trainer_r2 (CD0, K, aStall, aStallFlap, aWarn, aWarnFlap, eta, idle, Vs0),
  so run it before and after such a change and compare (`tools/jsbsim/README.md`).
  `test/harness.mjs` evaluates `10-atmo.js + 12-skylut.js + 13-clouds.js + 15-geo.js + 18-keys.js + 19-eval.js + 19-weather.js + 20-flight.js + 21-metar.js + 22-circuit.js +
  23-levers.js + 24-panel.js + 25-input.js + 26-look.js + 28-quality.js` with
  `new Function` in strict mode and calls `setAircraft` with `data/aircraft/trainer.json` before any test runs (its `return` line
  names what `M` holds: add a new function there); other tests evaluate `17-siting.js`, `22-types.js`, `85-shot.js` and `87-flow.js`
  the same way, so those nineteen files must stay DOM-free. `32-cabin.js`, `39-skylut.js`, `40-sky.js`, `41-clouds.js`, `42-cb.js`, `48-data.js`, `60-lights.js`, `81-` to `83-panel-*.js`, `84-cockpit*.js`, `86-wxui.js` and `87-meter.js`
  may use three.js and the DOM inside their functions, never at the top level; `80-hud.js` makes one `THREE.Vector3` there and may use nothing else.
  Since plan B3 `AC` is empty until `setAircraft` runs, so a script that evaluates `src/*.js` itself with
  `new Function` instead of importing `test/harness.mjs` (several in `docs/research/01-flight-physics/scripts/`, e.g.
  `e4_autoland.mjs`) stops in `Aircraft.deriv` on `AC.engines`: have it return `setAircraft` too and call
  `setAircraft(JSON.parse(fs.readFileSync('data/aircraft/trainer.json', 'utf8')))` after evaluating, or run it on the
  commit it cites (`git archive`). The research scripts themselves stay as they are.
- Screenshots: `node test/shots.mjs <set> [--dist <built page>] [--out <dir>] [--pin <three-pin.mjs>]` (Playwright +
  Chrome, SwiftShader; sets `ci`, `explore`, `train`, `layout`, `phone`, `final`, `vtbd`, `vis`, `wx` (11 images of the
  weather panel and scenes), `quality` (20 images, about 5 min: the three quality levels by day and night, then the frame
  meter and its report on a desktop and on a phone upright and on its side; only this set starts Chromium with
  `--enable-webgl-developer-extensions`, which SwiftShader needs for the GPU timer; the harness still stores `balanced`
  unless told otherwise, so it can drive a build from before plan P1), `sky` (29 images, about 8 min: the physical sky
  by hour and visibility, after the checks below at medium and high), `cloud` (33 images, about 12 min: the base of the clouds
  measured at every level, the four scenes, a closed layer from below, inside and above, a CB by day and night, a device without
  half floats), `cockpit` (38 images, about 8 min, not in CI: the pilot's seat of the eight models by day and night, levers on their way, a phone
  upright, on its side and full screen), `all`). It builds the
  working tree into `.cache/shots-dist` unless `--dist` is given, writes PNGs to `shots/`, and serves three.js from
  `.cache/three-<version>` (downloaded once by `test/lib/three-pin.mjs`, through `HTTPS_PROXY` when set, and checked
  against pinned SHA-256s; `--pin` adds another build's pin). Math.random is seeded and starts again at each flight
  the harness starts, so training flights draw the same turbulence seed in every run and in both builds; the demo
  flight in explore, cloud drift and flashing lights follow the time since load and differ between runs. Playwright is
  not a repo dependency: it is found in `node_modules/` or on `NODE_PATH`; `SHOTS_CHROME=chrome` uses the installed
  Google Chrome. It exits 1 if the page does not load, throws, logs an error, misses a file or asks for an unpinned
  three.js file. The `sky` set, and the `ci` set unless `--dist` is given, also run the shaders of the sky and exit 1
  when they differ from `src/12-skylut.js` (the tables read back, within 1.2 %; pixels of the dome and of hazed objects
  toward and away from a low sun), when the clouds FEW, SCT and BKN differ from the sky in their gaps by 7 L* or less
  (2 to 32° up in eight directions, 20 km, at 12:00, 15:00 and 17:30 of 15 February; `cloudProbe`), or when the page drew the
  analytic sky (on 2026-12-24: tables at most 0.80 %, dome 1.7 %, haze 0.6 %, screen 2.3 %, clouds at least 8.3 L*). The `ci` set
  (again without `--dist`) and the `cloud` set also exit 1 when a layer hangs more than 100 ft from the base of its report in the
  picture (`cloudBase`: `ci` OVC008 and FEW018 at medium, `cloud` eight skies), and `cloud` when the aircraft vanishes over a closed deck,
  a line crosses the picture, a storm stands at the wrong distance, does not stand out from the sky, has a foot less than 6 L* darker than the horizon on
  any side, or shows too little in its own view (`stormShare`), or its flash does not show or fills the view. `ci` and `cockpit` (without `--dist`) also
  click the trainer's flap lever and exit 1 when it or the cockpit screens do not move (`seatWorks`, about 15 s), `cockpit` also when a control lies on another (`seatPlaces`).
  `.github/workflows/shots.yml` runs the `ci` set (5 images, about 3 min) on the PR and on its base
  (with the base's pin) for pull requests that touch `src/`, `data/`, `build.mjs` or the harness (`test/harness.mjs` and
  `test/lib/skymc.mjs` included), and keeps them as the Actions
  artifact `shots-pr-<n>` (`before/`, `after/`); a push to main that changes the pin refreshes the three.js cache for
  all PRs. SwiftShader draws on the CPU: compare the images by eye, never time them.
- Watch (plan A10, network, not in CI; `tools/watch/README.md`): `node tools/watch/watch.mjs aip` compares AD 2 VTBD of
  every eAIP edition newer than the fixture's with the one before it, checks every fixture value in each (from an
  issue recorded with an overlay `fixture` in `meta.next_issues` on, the overlaid values), and lists the
  SUPs and AICs not yet in `tools/watch/reviewed.json`; `due` (offline) gives the next AIRAC dates, the recheck date
  (it warns from the day that package is published, 42 days ahead) and the register's; `aip` and `due` exit 1 from the date such an
  issue takes effect until the repo is moved to it; `register --pdf <file>` reads a
  CAAT aircraft register (the site blocks scripts, so the owner downloads it) and compares it with the committed rows.
  Exit 0 nothing to do, 1 action needed, 2 could not decide. Reports and cached pages go to `.cache/watch/` (AIP text,
  never committed).

## Source layout (concatenated in this order into the `/*__APP__*/` marker of `src/template.html`)
| file | role |
|---|---|
| 00-head.js | three.js imports (OrbitControls, BufferGeometryUtils) |
| 10-atmo.js | pure: constants (KT, FT, NM, DEG, RAD, G0), USSA-1976 `atmosphere(h, isaDev, qnh, dewC, hDew)`, humid air (`satVap`, `relHumidity`, `dewPoint`, `fieldPressure`, `airDensity`, `densityAltitudeFt(ρ)`, `pressureAltitudeFt`; old rule `densityAltitudeDryFt`), NOAA sun position (refraction to its last branch), the analytic sky's radiance, MOR visibility (`morBeta`, `hazeDepth`, `hazeDepthUp`, `skyHazeBeta`, `sunHazeT`) |
| 12-skylut.js | pure: the physical sky (plan P6): constants and sources (`SKYLUT`), the haze of a visibility (`skyAir`, `hazeH`), ray march and tables, exposure and white of the eye (`skyDay`), late dusk (`skyNight`), closed overcast (`skyClosed`), sunlight and sky light (`skyLights`); the JavaScript twins of the GLSL of 39-skylut.js (marked `[GLSL]`) |
| 13-clouds.js | pure: the clouds of a weather state as data (plan P7): `cloudScene(state, opts)` (layers, CB and TCU cells, what is left out), `cloudBaseFt` (the base no report gives), `cloudReported`, `cloudPick`, the runway lanes and distances of the storms (`CB`, `cbCells`), their body (`cbBody`, `cbNoise`), the pattern of the layers (`cloudNoise`, `cloudZ`, `cloudShape`, `cloudRho`) and their light (`cloudLight`), `cloudPack` (arrays for the shaders), the lightning (`cbFlash`, `CbFlashGate`); sources in its header. It stands before 15-geo.js, 19-weather.js and 20-flight.js: their names inside functions only |
| 15-geo.js | pure: ARP, local projection `llToNE`/`neToLL`, `PAPI_GEOM`, `papiFromMEHT` and `PAPI_MEHT_ANG`, `RWY_DATA` from AIP (with `thrElev`, `declared`, LOC/GP/DME), derived `RUNWAYS` and `RWY_END[id]` (`gpST`: the GP mast), `ARP.pub`, `MAGVAR`/`magHeading`, `brgText`, wind cones `WDI`/`WDI_POS`, `OBSTACLES` (AD 2.10) and `DVOR` with `dvorReadout(n, e, h)` (radial °M, slant DME NM) and `radialText` (R-001…R-360) |
| 17-siting.js | pure: where something tall may stand: obstacle limitation surfaces `olsHeight(e, n)`, approach light lanes `alsLaneOf`, `ALS` (length and spacing per system), `RWY_PAD`, `TWY_W`, `SiteIndex` (clearances from buildings, decks, aprons, taxiways, water, the DVOR circle; the land-use class under a point), the estimated shapes `OBSTACLE_SIZE`/`obstacleBox` and `DVOR_SIZE`, `STATIONS` and `stationSites(af)`, `mappedSite`, `placeTrees`, `siteBuildings` (`buildingProblem`, `groundShare`); also `rwyST`, `rwyEN`, `onAnyRunway`, `pointInPoly`, `nearestOnLine`, `lineLength`, `pointAlong` |
| 18-keys.js | pure: `DEFAULT_KEYMAP` (physical key codes), `TOGGLE_ACTIONS`, `resolveKey`, `keymapProblems`, `isToggleEdge`, `KeyState` (held keys + keydown/keyup decisions + `frame()` with sub-frame taps; `app.keys`) |
| 19-eval.js | pure: the landing evaluation (plan D3): `EV_TH` (thresholds and sources), `EV_LEVEL` (PPL/CPL), `evWindow(aim, level)`, `evLevelTh` (the standard in Thai), `evGateList`, `evGateItems`, `evBand`, `EV_RULES` (the 41 rules with their Thai texts), `EV_OFF` (the rules that wait for a signal, with the plan item), `EV_OFF_AT`, `evDetect`, `evScore`, `evText`, `evHead`, `evPraise` (a go-around after a failed gate), `evDev` (a LOC or G/S deviation in words), `evOver` (a flap or gear limit exceeded, in words), `evEyeWheel` |
| 19-weather.js | pure: climate tables of VTBD (`WX_NORMALS`, `WX_TS`, `WX_PM25`, `WX_HOURLY`, `WX_MONTHLY`), `windOnRunway`, `runwayInUse`, `runwayWhy` (its Thai reason), haze from PM2.5 and humidity (`hazeMor`, `hazePm25`), the weather state from `sceneState(id)` (`WX_SCENES`), `climoState(month, min, { rng })`, `metarState`, `readReport(text)` (the paste box) and `wxEdit`; to the simulator `wxAir`, `wxWind`, `wxW20`, `wxWindVar`, `wxImc(s, rule)`; the amounts of cloud `WX_COVER`; Thai text `wxText`, `wxSkyTh`, `wxCellsTh`, `wxAmtTh`, `wxNotDrawn`. It stands before 20-flight.js and 21-metar.js, so only its functions use their names, nothing at the top level |
| 20-flight.js | pure: `FIELD` + active-runway frame (`setActiveRunway(id)`), `PAPI` and `papiSeen`, `Wind` (shear + Dryden), `AC` (empty until `setAircraft(card, opts)` fills it from an aircraft card; `acFromCard`, `inertiaInverse`; `AC.K_CL_offset` of the drag polar), `table1`/`table2` (clamped tables), `toSI`/`UNIT_SI` (card units), `pctMAC`/`armAtPctMAC`, `engineLoads`, `eyeAboveBeam`, `eyeAboveWheels`, `PAPI_SITINGS` + `setPapiSiting(mode)` (called by `setAircraft`, so the `ils` siting follows the type flown, airliners included), `SPD` (Vref, VLS, VS1g, V2min, VAPP by mass, configuration and wind; `AC.spd`) and `Approach` (the speeds one flight flies), `Aircraft` (6-DOF), `Autopilot`, `PilotLaws`, `Evaluator`, `Recorder`, `SCENARIOS`, `Flight` |
| 21-metar.js | pure: METAR/SPECI decoder `parseMetar` (research round 4 §3, OD-METAR: our own decoder; TAF not read), and the helpers `metarCeilingFt`, `metarRvrFor`, `metarGustSigmaKt`, `metarRainMmh`, `metarRunway`, `metarIssuedMs`; `19-weather.js` makes the weather state from its result |
| 22-circuit.js | pure: traffic circuits (plan D6, research round 2 §09.1–§09.2): `circuitFor(endId, typeId, opt)` for the trainer and the light types on `VTBD_CIRCUITS` (21L/03R east, 03L/21R west, both as the AIP; 800 ft, turboprop 1,000 ft (our reading, ค่าประมาณ); สถานการณ์สมมติ), `makeCircuit`, `circuitTarget` (height, KIAS, flaps, track, heading, bank), `legAt`, `turnCue`, `circuitPoints`, `windLeg`, `circuitAir` (wind and TAS of an `Aircraft`; they size the turns and the downwind offset, so draw, score and brief the one circuit made with them); base where the 3° final starts at 400 ft (`baseRule: 'gate'`); `CircuitRun` leads one flight round it; `circuitMap`, `circuitBrief`; `circuitRefused` (why none can be flown, in Thai); signatures in its header |
| 22-types.js | pure: `AIRCRAFT_TYPES` (selector order), `AIRLINER_TYPES` (plan C4, behind รุ่นทดลอง), `typeInfo` (Thai card, lede, notes from the card's `thai_fleet`; `airlinerInfo` for the airliners), `EXP_SWITCH`/`EXP_NOTES`, `massOptions`/`ratingOptions`/`ratingName`, `modelSpec` (generic model fit), `CAB_NOTE`/`CAB_GUEST` (what works in the cockpit) |
| 23-levers.js | pure: the flap and gear levers (plan G3): `leversFrom` (builds `AC.levers`), `levMove` (travel), `levHold` (the speed of a detent), `levConfig` (`Flight.config`: positions and warnings), `levLimit`, `LEV_TH`, `LEV_CLEAN_MIN` and `cleanRefused` (from where a clean start is offered) |
| 24-panel.js | pure: `panelState(fl, …)`, everything the cockpit screens show, read from the flight and never written to it; `PN_TYPE` and `PN_ENG` (limits, arcs, engine gauges per type, with sources), `PN_NOTE_TH` |
| 25-input.js | pure: `INPUT_CFG` (estimates from research §11), calibration and dead-zone helpers, `shapeAxis` / `shapeLever`, `keyRamp` + `KeyAxis`, `readPad` (W3C standard gamepad), `Arbiter` (last-moved source wins) + `InputAxis` (no jump on a switch), `TiltStick` (phone tilt), `PilotInput` (one frame from keys, pad, touch and tilt; `app.pin`) |
| 26-look.js | pure: `LookAround`, the pilot's head: aims, presets, drag, zoom, limits (`LOOK`), critically damped; `away()` 0…1 |
| 28-quality.js | pure: the quality table `QUALITY` (low, medium, high; `panel` scales the cockpit screens), `QUALITY_BUILT`, `qualityKey`, the thinning of low's city and trees (`thinCity`, `thinTrees`, `runwayGap`); of the frame meter: `MeterStats`, `MeterSet`, `GpuMeter`, `meterFigures`, `meterCells`, `meterReport` |
| 30-render.js | render frame `RW` (follows the active runway through `globalThis.__onRwy`), `W3(e,n,y)`, shared uniforms `SU`, shader patching `enhance()` (fog = MOR haze, `HAZE_GLSL`; `SKY_PRELUDE`, where the physical sky puts its own haze), what clouds do to everything else (`CLOUD_GLSL`: shadows `cloudShadowW` and `cbSun`, the lights they hide `cloudClear` and `cbClear`, the cloud round the eye `uCldIn`; one uniform array `uCld`), `Batch` |
| 32-cabin.js | the light inside the cockpits: the solver `cabinSolve` (pure), `lightCabin(model)` (hooked into `openModel`), `cabinShadow(ac)`, `cabinNormals` (wrong normals in the A320 files), the flood light `CABIN_UNIFORMS.uCabBright` |
| 39-skylut.js | the physical sky on the GPU (`SkyLut`): the tables, the GLSL twins, the dome, the haze chunk of every surface and its own sky for the image-based light; three.js inside functions only |
| 40-sky.js | `SkySystem`: the analytic sky or the tables of 39-skylut.js (by quality level), the analytic sky's horizon fog palette, sun light, image-based light and shadow box (`frame(…, ac, close)`: `close` is the cockpit's own small box); it owns the `CloudSystem` and gives each layer the light at its height |
| 41-clouds.js | `CloudSystem`: the layers drawn, one slab each (`CLOUD_STEPS`: the steps of each quality level, with the texture readings they cost in its header), their light from the top down, the draw order round the aircraft; three.js inside functions only |
| 42-cb.js | `CbTowers`: CB and TCU ray marched into a small picture of their own that is laid on the page's, with anvil, rain curtain and lightning; three.js inside functions only |
| 48-data.js | loads `vtbd_af.json`, `land_in.png`, `land_out.png`, `city.json` and the aircraft card `aircraft/trainer.json` (90-app.js hands it to `setAircraft`); every fetch is `no-cache` (Pages caches files 10 min, so a new page would read old cards); progress stops at the first failed file, whose Thai error names it; `loadCards` (the other types' cards, beside `loadData`; never rejects, a failed card disables its entry, and one with no answer in `CARD_WAIT_MS` (30 s) has failed; the airliner cards only once รุ่นทดลอง is on); `startErrorTh` (why the page cannot start, in Thai) |
| 50-airfield.js | land-use bake on the GPU + ground shader, runway marking shader (per runway), taxiways, aprons, hold lines, terminal, towers, navaids, PAPI housings (one group per end, moved by `placePapi`), approach light stands, windsocks, masts, the AD 2.10 obstacles and the DVOR (`drawDeclared`) |
| 55-city.js | instanced city buildings (those that pass `siteBuildings`), OSM footprints, tollway / SRT viaduct / BTS (`VIADUCT` deck sizes) + stations from `stationSites`, trees from `placeTrees`, parked airliners |
| 60-lights.js | point-sprite lights with directional colour (`LightSet`); `airfieldLights(field, data)` is the whole lighting layout as data, `alsStands(E)` the approach light stands, `taxiEdgeLights(af)` the places of the taxiway edge lights, `papiOffset(E)` and `papiPlace(pp)` where an end's PAPI housings stand, `papiLightAt(pp)` where a PAPI light stands, `buildAirfieldLights` draws the lights (its `placePapi` moves the PAPI lights) |
| 70-aircraft.js | trainer model, control-surface and gear animation; `fit(spec)` fits it to another type (raised to the card's wheels, flap angle, fixed gear, twin nacelles), `inCockpit` |
| 71-model.js | the trainer's Blender model: a small GLB reader for `data/models/trainer.json` and `dressTrainer(ac)`, which puts the model's parts into the rig of 70-aircraft.js (same `pose`, `spin`, `fit`, `inCockpit`) and adds gear doors, retraction jacks, strut travel, wheel spin and lit instruments. It wraps `buildAircraft`, so the page starts with the drawn trainer and changes over when the file arrives; any error keeps the drawn one, is logged and told in Thai (`noModelTh`). The cockpit screens in the files are a fixed picture (dashes); 84-cockpit.js puts the live ones over them (`COCKPITS`, `COCKPIT_GUESTS`, `ac.cockpit`, null when there is none); then the models of the other types: a row per model in `TYPE_MODELS` (added by `72-model-….js` and on, contract in the comments there), loaded when the type is first chosen (it does not wait for the trainer's file), shown in place of the generic model by `dressTypes(ac)` (`ac.typeReady`; `ac.viewScale`, a row's own, is the room the outside cameras of 90-app.js give it: chase and free stand back, tower and side widen); a late change to the generic rig goes through `ac.aside` |
| 72-model-c172s.js | the 172's row of `TYPE_MODELS` (`data/models/c172s.json`, both 172 cards) and its two control wheels, which turn with the ailerons and slide with the elevator |
| 73-model-da40.js | the `TYPE_MODELS` row of the DA40 180 and the DA40 D (`models/da40.json`) |
| 74-model-da42.js | the two DA42 rows of `TYPE_MODELS` (`data/models/da42ng.json` and `data/models/da42_tae125.json`), which share one description because both airframes move alike: the raked nose strut, the dampers of the main legs, and the cockpit view, where the model moves so that the seat is under the card's eye |
| 75-model-atr72.js | the ATR 72-600's row of `TYPE_MODELS` (`data/models/atr72_600.json`; `viewScale: 1.5`): the long front nose doors that open only while the leg moves, the flap over each main leg, the shock absorbers and retraction struts of the main legs, and the same move of the model in the cockpit view |
| 77-model-a320.js | two rows of `TYPE_MODELS`, the A320ceo's and the A320neo's (`data/models/a320ceo.json`, `a320neo.json`; an airliner without a row keeps the generic model), with one rig: leaning legs, side stays, torque links, belly and nose doors, slats, a second pair of flaps, and the cockpit view as on the DA42 NG |
| 78-model-b738.js | the 737-800's row of `TYPE_MODELS` (`data/models/b738.json`; `viewScale: 2.2`: room for the outside cameras; `fan: true`: its fans stay in sight where a propeller becomes a disc): the inner flaps, both elevators, the slats, the torque links and the drag strut of the nose leg, and the cockpit view as on the DA42 NG |
| 80-hud.js | conformal HUD (`drawHUD`; it fades as the pilot looks away, and its scales stand above the panel's edge), ILS/PAPI widget, debrief charts, the circuit map (`circuitSvg`) |
| 81-panel-kit.js | what every cockpit screen is drawn with on a 2D canvas: the registry `PANELS` and `pkPanel(id, …)`, `kitLayer` (the parts that stay), text, tapes, arcs, compass; colours after FAA AC 25-11B |
| 82-panel-ga.js | the screens of the light types and the trainer (glass cockpit, round gauges, `tr_…`) |
| 83-panel-….js | the airliners' screens: `-boeing` (`b_…`), `-airbus` (`a_…`), `-atr` (`t_…`) |
| 84-cockpit.js | `buildCockpit(row, file, …)`: cuts screens and levers out of a model file at load, draws the screens, moves the levers, says what a click meets; its head says how to add a row |
| 84-cockpit-….js | a row of `COCKPITS` per model file: `-trainer`, `-c172s` (both 172s), `-da40` (both DA40s), `-da42` (two rows), `-atr`, `-b738`, `-a320` (ceo and neo) |
| 85-shot.js | pure: `SHOT_CREDIT` and `stampCredit(g, w, h)`, the credit drawn into the PNG snapshot (ODbL 4.3 and 4.6) |
| 86-wxui.js | the weather panel of both panes (`mountWeather`), with the choice of the cloud base and, in explore, the button that turns the camera to the storm, and the weather cells of the briefing (`wxBrief`); text nodes only, never HTML |
| 87-flow.js | pure: the decisions of the page around a flight: `viewScroll`, `ilsWidgetX`, `thrIgnored`, `awake` (screen wake lock), `flightTitle`, `replayText`, `cueTh`, `startCam`, `cueEdge`, `hudSpeeds` (under the airspeed, for 80-hud.js); of the cockpit the looks (`LOOK_NAMES`, `lookChips`), `cabState`, `hudFade`, `lookFov`, a hand on a lever (`LEVER_ACT`, `leverNo`, `leverPull`, …), `leverView`, `cfgRow`, `warnCall` (the warning word), `panelReplay` |
| 87-meter.js | the frame meter's bar, its two switches and the 10 s measurement with its report (`mountMeter`); text nodes only |
| 90-app.js | UI, camera presets and hotspots (Thai), input, training flow, aircraft type selector (AC is switched only by `useType`; explore always flies the trainer), the pilot's seat (looking round, levers under the mouse and finger, the buttons on the picture), stall-warning horn (Web Audio), frame loop |

`src/template.html` holds a second, classic script before the module, in ES5 so that it runs where the module cannot: it shows
the one message over the picture (`__step` progress, `__ready` first frame, `__stop` failure, `__resume`; an error of another script shows there only until the module runs), offers a reload after
25 s or a failure, and keeps the tabs and the panel `inert` until the first frame. No `on*` attribute on any tag. The
`modulepreload` lines move with the three.js pin (`shots`). A lost WebGL context, or 30 frames in a row that throw, pauses the
flight and calls `__stop`; when the context comes back `field.rebake()` and `sky.updateEnv(true)` draw again what is drawn once into a
render target: anything new of that kind must be added there. The 3D picture is not drawn while it is scrolled out of sight
(phone); the flight, the HUD and the panel go on, the frame meter counts no frame and starts again when the picture is back
(`app.looks`).

## Frames and units
- Physics: NED metres, origin at the ARP (13°54′51.74″N 100°36′20.49″E), d down, ground at d = 0. Body FRD,
  quaternion body→NED, SI units internally.
- Render: x = east, y = up, z = −north. Data JSON coordinates are `[e, n]` metres from the ARP.
- Bearings are true everywhere except what a pilot reads: the HUD tape, the strip's HDG and the brief's runway course are
  magnetic (`magHeading`, AIP MAG VAR 0°43′W, 2025); wind stays true (°T, as METAR). `thrElev` is shown, not flown
  (flat ground at `FIELD.elev`).
- `RWY_END[id]`: `thr` [n,e], `u` landing direction, `r` right normal, `lda`, `aim` (GP origin = RDH / tan 3°),
  `papi` (the PAPI distance in use, an estimate: one of `papiSites` { aip, tc, ils }, the three sitings, see "PAPI
  siting" below; `aip` is solved from the AIP MEHT in the drawn geometry: `PAPI_GEOM` light height 0.64 m, 2°50′ unit
  33 m outside the edge), `locDist`, `appr.kind` ILS or RNP (03R is RNP with a synthetic 3° path).
- Body points (FRD from the CG, estimates, card `airframe.geometry`): `AC.eye` (cockpit camera, PAPI colours) and
  `AC.gsAnt` (ILS receiver).
  ILS deviations and the autopilot use the antenna, PAPI uses the eye. LOC 1 dot = atan(105 m / locDist) / 2
  per runway (0.75° on 21R/03L, 0.89° on 21L), G/S 1 dot 0.36°. With the `aip` siting the trainer on the ILS sees
  the PAPI read low in the last 0.7 km (21R/21L) to 1.3 km (03L) because DMK's MEHT is 3.3–5.1 m above the beam over
  the threshold (real, AIP-derived); earlier with `tc`; not with `ils`, which puts the PAPI's 3° line on the
  eye path of the aircraft flown (each type's own, airliners included). The trainer's eye is 1.3 m above its antenna;
  the plan C1 cards put the antenna at the eye (no source gives its place), so with `aip` or `tc` their PAPI reads
  lower still (from 1,128 m on the 21R ILS with `aip`, the trainer from about 705 m).
- Per type (plan C7, research round 3 task item 6, R3-6; `05-airport-geometry.md` §3.5.6–§3.5.9): the airliner cards'
  eye and glide-slope antenna come from the manufacturers' approach distances (H1 eye to wheel path, H2 eye to antenna
  path, H antenna to wheel path) at a reference attitude: the 737 at its FD pitch 3.2° [D3], the ATR at 0°, the A320
  family at 2.5° (owner decision OD-A320-PITCH, a temporary estimate), the A330 at 3.0° (the research's estimate).
  `tools/aircraft/build_airliners.mjs` `eyeAntenna`: the Airbus eye keeps the research's x and y and its z is refitted
  so that H1 is Airbus's 2023 figure (OD-A330-VISUAL: the A330's 11.34 m, not the 2021 issue's 10.82 m). H4 then lands within 0.06 m of Airbus's; the 737 and ATR eyes are the research's. The antenna stands on the centre line, x = x_eye on an
  Airbus (no station), 0.989 m ahead of the eye on the 737 (gsAntenna_pos_STA, from Boeing's H − H3), 2.1 m ahead on the ATR
  (the research's assumption), and its z puts its path H2 under the eye's: z_ant = z_eye + (H2 + dx·(sin ρ + cos ρ·tan θ))
  / (cos ρ − sin ρ·tan θ), the exact form of the research's z_ant = z_eye + H2. With the antenna on the beam the main
  wheels cross each threshold at the research's RDH − H within 0.05 m (A320ceo 11.58, 737 12.21, A330 7.90 m on 21R), and
  on the 21R ILS at the trimmed pitch the `aip` PAPI reads low from 490–507 m (A320 family), 632 m (737), 822 m (ATR) and 207 m
  (A330) before the threshold. The research's T-D-07 (its ideal PAPI at 405 m, the 2°50′ edge, its tables' ρ) gives
  591 m (A320ceo), 738 m (737) and 276 m (A330), so the sim's low reading starts 88, 106 and 69 m nearer the threshold:
  the sim's PAPI stands at 384.8 m (P-01) and each type flies its own trimmed pitch (T-D-07 has no ATR or A321 row). The cockpit camera
  (`AC.eye`), the PAPI colours (`air.eye`) and the gear (`AC.gear`, the research's contact points) were already per type.
  `Aircraft.setParked` stands each type on its own gear (the static equilibrium of `AC.gear`, solved with `newtonSolve`
  in `deriv()`): the airliners' parked CG height is within 0.12 m of the research's `cg_height_parked`.
  With the `ils` PAPI siting each type has its own PAPI distance, since `setAircraft` re-solves the siting for the
  type's eye and antenna (21R: light cards 301.8, ATR 318.8, trainer 325.0, 737 330.4, A320 family 337.3–338.2, A330 355.1 m;
  `papi` P-14); an airliner's mass and rating do not move it.

## Flight model (current state)
- Generic two-seat turboprop trainer (fictional): m 2250 kg, S 16.3 m², b 10.2 m, P 700 kW, static thrust 11.5 kN.
  Plan D2 (research round 2 task item 15, OD-TYPES) gave its card points 1–5 of the proposal trainer_r2
  (`07-turboprop-trainers.md` §07.10.2): CD0 0.03527, K 0.08901, aStall 18.07°, aStallFlap −1.94°, eta 1.266 (a stand-in
  until plan F3's propeller, not an efficiency), idle thrust 0, VS0 67.5 kt; Vref 88 and Vapp 95 stay. Measured:
  best glide L/D 11.3 at 113 kt, also at idle, Vy 139 kt with 4,035 fpm, V_SR UP/T-O/LDG 77.3/72.9/69.3 kt, takeoff to
  50 ft 554 m, landing from 50 ft with full braking 676 m. Points
  6–10 (Ixx, elevator travel, wheels) are research item 27; 11 (beta in flight idle) waits for F3; 12, a T/O detent, came with plan G3 (20°, VS1 75.3 kt, VMO 300 kt).
  It is the default and the only aircraft of the explore mode. The training pane also offers (plan C1, research
  round 2 task item 10, owner decision OD-TYPES) the six light aircraft Thai civil schools fly: `c172s`, `c172r`,
  `da42ng`, `da42_tae125`, `da40d`, `da40_180` (no DA40 NG: no Thai civil school has one, T-LS-11). The selector
  (`#typeList`, `src/22-types.js`) shows each type's Vref and Vapp (KIAS, whole knots; plan C3) and its Thai civil schools, counts and
  bases from the card's `thai_fleet` (CAAT register of 9 Jul 2026 [LS1]), labels every real type สถานการณ์สมมติ
  (T-LS-11 (ค)) and saves the choice per viewer (`afl-type`). One global `AC`: `useType(id)` in 90-app.js is the only
  switch after start (`setAircraft` + `ac3.fit(modelSpec(...))`, then the PAPI housings, lights and pin placed again for
  the `ils` siting), `setMode` puts the trainer back for explore and the
  chosen type for training, and a type changes only in the setup pane, so a Flight only advances under its own type.
  A type with a row in `TYPE_MODELS` flies under its own model, which stays visible in the cockpit view with only the
  left pilot hidden (on the DA40s both), and its Thai notes are `OWN_MODEL_NOTE` and `CAB_NOTE`. Every other type (now the A321ceo, A321neo and A330-300) keeps the trainer's model, fitted (raised
  to the card's wheels, its landing flap angle, fixed gear, nacelles where the card has several engines) and hidden in the cockpit view
  of a real type; a Thai note says the picture is generic.
- Experimental airliners (plan C4, research round 3 R3-1, R3-C5, R3-C6, R3-2, R3-39; owner decisions OD-LEMAC,
  OD-SOURCES, OD-RATINGS): the training pane's Thai switch "รุ่นทดลอง" (`#chkExp`, saved per viewer as `afl-exp`, off
  by default) adds the seven airliner cards (`a320ceo`, `b737_800`, `a320neo`, `a330_300`, `a321neo`, `atr72_600`, `a321ceo`)
  to the selector, each labelled รุ่นทดลอง and ค่าประมาณ (OD-SOURCES); the
  cards load lazily (`loadCards`) the first time it is on, and failed ones again at the next switch-on (the start waits for them
  only when the saved type is an airliner). Explore stays on the trainer. OD-RATINGS: a type starts at
  its card's default mass (`training_mass`: the research's `default_sim` MLW, the ATR its maximum MLW 22,350 kg) and
  default engine rating; the setup pane offers the card's `mass_options` and `turbofan.ratings_offered`
  (`setAircraft(card, { mass, rating })`; a rating scales T0 and P by the ratio of its F00 to the default's), with a
  Thai note that airlines do not publish the rating they fly; the CFM56-7B classes are flat rated to 30 °C. Reader
  (legacy mode on today's equations): `aero.legacy` and `propulsion.legacy`, the round 3 units through `toSI`, Vref/Vapp/
  VS0 from the mass tables (`{ axes: { mass_kg, flap? }, data }`, kt CAS, read with `table1` at the mass in the
  landing detent's column), `_na` honoured (a needed path marked `_na` throws, an optional one is skipped). The drag
  polar's offset is the card's `AC.K_CL_offset` (`K·φGE·(CL − K_CL_offset)²`; 0.15 when a card gives none, as before,
  so the trainer and the six light cards are bit-identical; the ATR and 737 legacy sets give 0). OD-LEMAC: the A321
  LEMAC is FAA TCDS A28NM's Sta 700.85 in (the research estimated the A320's LEMAC plus a 4.27 m plug, 19.53 m STA),
  the 737-800's BA 627.1 in; both low confidence. Nothing in `src/` reads `airframe.cg.LEMAC_x`: the A321 FRD
  positions (wheels, engines, the eye's x and y) stay the research's, measured from its CG at 25 % MAC on its own LEMAC
  (19.53 m STA), and only the eye's z was refitted (plan C7). Moving them onto the TCDS LEMAC waits until the A321
  datum is confirmed (03-airliners.md conflict 5); no plan item holds it. Each card carries the research's `_na` plus the generator's rules, and `_deferred` (paths waiting for a
  later plan); every `r3_merge.mjs --coverage` gap is in one of them (`test/r3cards.test.mjs`). The HUD of an airliner
  reads KCAS (no `speeds.ias_cas`), and so do the brief, the live gate row, the instrument strip's speed tile (labelled CAS kt) and the debrief's speeds (`spdUnit` in
  `90-app.js`). Approach speeds (plan C5, below): the HUD, the Autopilot and the Evaluator use `Flight.appr`, no longer
  the fixed `AC.Vref`. **Autoland** (the laws below; plans M2, parts of M1, M5 and L4, pulled forward): every type lands with
  its own Autopilot. Seed 5, default mass (`AIRLINER_AUTOLAND` in `r3cards`): calm on the four ends no crash, no bounce,
  391–545 m, 169–177 fpm, 3.3–5.7 kt under VAPP, score 89–93 (ATR 96); `head`, `xr`, `xl` no crash, 374–541 m, 86–245 fpm,
  85–100. Over 60 seeds each (420 flights per wind, no crash) `head` scores 89–100 and `xr` 77–100; `xl` on 21R 31–100, median
  81–88 per type, 5–10 % of them under 60 (all but one for the 300 ft gate), and the ATR's stall horn sounds above 20 ft
  in a third. Monte Carlo inside HW 25, TW 10, XW 15 kt (200 per type): no crash, mean 394–513 m, mean sink 175–222 fpm,
  0.5–6 % over 360 fpm, bounces up to 1.0 m (1.4 m once in 1,400 more flights), the ATR's tail touches in 1 %. Known limits:
  - Moderate turbulence (W20 30 kt, 100 per type): no crash, but 8–32 % of touchdowns over 360 fpm, bounces up to 2.4 m
    (A330), ATR 2 % tail strikes and 4 % near-stall events.
  - Late hand-back to the Autopilot (700 robot flights per height, every type, mass and end, the stick held off centre for the
    2–4 s before): at 60 m no crash; at 20 m none under 900 fpm of sink, 10 of 213 above; at 12 m none under 700 fpm, 9 of
    187 at 700–900, a third at 900–1,100, nearly all above. Out of a dive in calm air it reaches the runway from 1,500 fpm
    at 45 m and 2,000 fpm at 65 m; from 2,000 fpm at 45 m it touches 240–600 m short and the A330 crashes (known gap). In
    `autoland` the A330 handed back at 20 m with a high sink touches 20 m short at 781 fpm (pinned known gap). There is no
    automatic go-around (the page says so).
  - Against the research: in wind the touchdown is about 7–9 kt under VAPP on average (A320neo `xl` 12.8; T-O-10 asks
    ± 5, which the whole A320 family also misses in calm air (5.5–5.7 kt)); an ATR in gusts stays near its stall horn, since
    only Vref + 5 of its wind factor is left at the flare, and one in 100 with a gust of 12 kt in a light tail wind lands at 700 m or more; calm flare sink about 0.87 m/s (research 0.76); A320ceo calm at
    491 m (T-K-08 380 ± 60); ATR at 20.4 t about 104 kt (T-K-09 96–101).
  - ATR 72-600: the real one has no autoland and no autothrottle; the sim's is a demonstration only (Thai note, in sight).
  - Scoring: until plan M3 an airliner is judged by its own `Approach` (gates VAPP −5/+10, ground speed mini included), a
    sink limit of 1,000 fpm and the light aircraft's window and touchdown rules, so calm jet autolands are all
    `long_landing` (the setup and the debrief say so).
  - Derotation: the nose wheel touches at 2.3–2.7 °/s (ATR 1.45; the research proposes 1.6), up to 719 kN on it (A330), and
    the 737's skips once for about 0.4 s: the linear nose strut (plan E2).
  - ASSIST uses the type's pitch and roll gains; its autothrottle, rudder and rollout are the trainer's.

  Gear: `gear.legacy` is built once at the card's default mass (the research's strut k and c, or where it gives none k from
  the static deflection and c from ζ 0.6), and the struts
  do not follow a mass chosen in the setup pane (only the inertia does; a Thai note says so; plan E2 rescales them); the stroke where the research gives none (the Airbus nose and main struts, the ATR nose strut) is an
  estimate, static deflection / 0.3. The 3D model is the trainer's (known gap, in no plan item), except those of the ATR 72-600, the
  A320ceo, the A320neo and the 737-800, which have their own (`models/atr72_600.json`, `a320ceo.json`, `a320neo.json`, `b738.json`).
- Aircraft data (plan B3, research round 1 task list item 8, `12-other-sims.md` §12.14 task 3, `05-turbofan.md`
  task 1): the numbers live in fourteen cards in `data/aircraft/`, `trainer.json`, the six of plan C1 and the seven
  airliners of plan C4 (generated by `tools/aircraft/build_cards.mjs`, never edited by hand), one leaf `{v, u, scope, src, conf, est, note}` per value
  (`schema.md`, round 2 `schema-ext.md` paths; `_meta.sources` lists every `src` code with its link). `const AC = {}`
  until `setAircraft(card, opts)` fills it (`acFromCard(card, opts)` reads the card's direct paths; on every card it
  gives the same numbers as round 2's `lm_card.mjs` `buildAC` on its 51 fields, but unlike `buildAC` it takes speeds
  unrounded and needs `Ixz` (`buildAC` takes 0); `Iinv` from `inertiaInverse`). Reader rules of plan C1: a `kt CAS`
  speed is taken as written; a `kt IAS` speed (the POH figure; most of the six) goes to kt CAS through the landing
  detent's row (largest `flap_deg`) of `speeds.ias_cas` with `table1`, clamped at the row's ends, never extrapolated
  (keyed `{ <detent>: [[KIAS, KCAS], …] }` or lm_lib's `{ axes: { flap, KIAS }, data }`); any other unit throws. A
  derivative is a number or an object per configuration: the first numeric of [`opts.config`, approach, landing,
  cruise, clean], else the first numeric key (the page passes no `opts`; tests pass `{ config: 'cruise' }`). The UI
  rounds the speeds for display (`fmt`). `setAircraft` keeps the one `AC` object, overwrites
  its fields and adds new ones with `Object.defineProperty` (plain assignment of many keys slows every step). The page calls it after `loadData` (a bad card stops the start with a
  Thai message that names only the card path, `error.path`; the English message goes to the console), the harness at
  load. `AC.engines` (`[{ pos, dir }]`, FRD, from `propulsion.layout`): `deriv` shares
  `thr·thrustAvail(V)` equally among them and adds each one's force and moment `pos × F` through `engineLoads`
  (sums start at −0, so the trainer's one engine along +x gives exactly T on x and no moment: bit for bit as before).
  `table1`/`table2` (clamped, T-S-07): `table1` converts kt IAS (plan C1) and reads the airliners' mass tables (plan C4); `table2` is not yet used by a card.
- Approach speeds (plan C5, research round 3 task item 3, R3-3): `SPD` and `Approach` in `src/20-flight.js`, with the
  generator's `speeds.approach_rule` on the seven airliner cards (`tools/aircraft/build_airliners.mjs`; `AL:C5`). The
  card's mass tables are read with `table1` (clamped, never extrapolated): `speeds.VREF_kt` holds every column the
  research gives (the 737's flaps 30 and 40, the Airbus VLS of each CONF), `speeds.VS0_kt` every flap column,
  `speeds.VAPP_kt` the landing one. `AC.spd` (a property that is not enumerable, like `AC.kias`; `setAircraft` keeps it)
  is `{ kind, land, rule, ref, stall, app, vfe, gs }`; a card without a rule is `{ kind: 'fixed' }`: the trainer and the six
  light cards fly `AC.Vref` / `AC.Vapp`, with half the reported gust on Vapp (`evGustAdd`) only when the throttle is in hand,
  kept to the threshold (`Keep`; HUD "Vref 88+6"). Rules, in kt: **Boeing** (737-800; FCTM 2013) with the autothrottle on Vref + 5; off, Vref + max(5, ½ steady headwind + the whole
  gust), at most Vref + 20 (`OD-WIND-ADDITIVE`, the default) or + 15 (the option `windCap: 15`, labelled unconfirmed) and at
  most VFE − 5; the gust part is kept to touchdown (`keep`). `Approach.target` bleeds the whole additive
  (Boeing's, the Airbus APPR COR and ground speed mini, the ATR's WF) between 61 and 15 m of wheel height, the trainer's
  POH rule. The airliners' Autopilot does not: it flies `target(Infinity)` down to its retard height; only the ATR's wind
  factor goes off there too, down to Vref + 5 kt (our estimate: with a whole reported gust left it floated to 900 m). `speeds` checks
  the 737 and A320ceo touchdown speeds, T-K-07, T-K-08, calm. Known gap: ASSIST's autothrottle still bleeds an airliner
  before the flare, where the research keeps Vref + 5 (Boeing) or VAPP + the mini (Airbus) into it (plan M5; an owner
  question). A flight on an Airbus
  card starts trimmed at VAPP plus the ground speed mini at its start height (`Flight` constructor).
  `OD-737-VREF`: Vref = 1.23 VS1g (the card's table). **Airbus** VAPP = VLS + clamp(headwind / 3, 5, 15), VLS from the
  card's CG ≥ 25 % table (1.23 VS1g, an estimate, where a CONF has no column); the ground speed mini adds
  k·max(0, headwind now − headwind at the tower) while the autothrottle flies (k 1 on A320ceo and A321ceo, 0.33 on the neo
  types, and on the A330 from 1 to 0.33 over 25 s below 400 ft: a linear blend, an estimate; it reads the mean wind, so the
  Dryden gusts are not compensated by it, a simplification the research does not make: plan M5, the A/THR). **ATR** VAPP = max(VmHB30 +
  WF, VMCL), WF = min(15, max(headwind / 3, gust)), VmHB30 = VREF = max(1.23 VSR30, VMCL 98 kt): the table's rows, except
  between 16,000 and 18,000 kg where the definition is used (the floor ends at 17,124 kg). ICAO approach category from Vat (A < 91, B < 121, C < 141, D < 166, E < 211 kt);
  V2min = 1.13 VS1g. `OD-A321NEO-CLMAX`: CLmax FULL 3.05 (category C at MLW). The reported gust
  (`Flight` option `gust`) is by default the wind's own: 0 in the four fixed scenarios, the METAR's in a weather state. No scenario
  reaches the 15 kt cap: there is no switch for it on the page. The
  wind is the scenario's at the tower (a whole-degree direction, so 03L's 10 kt `head` is 9.99996 kt). The HUD, the brief and the type card
  print `VLS` (Airbus) or `Vref` and the approach speed (`VAPP` on an Airbus, `Vapp` otherwise; the HUD reads `SPD` while another speed is to be flown); the brief's band is that of the
  500 ft gate, ground speed mini included (`Approach.brief`); the FMA and the gate row use the same `Approach`;
  mass changes follow (`setAircraft` with a mass). The light cards have no mass option.
- Airliner trims (plan C6, research round 3 task item 4, R3-4; `test/airliner.test.mjs`): every airliner trims in the
  landing configuration on a 3° path at every mass the page offers, inside its control limits, throttle 0.15–0.34, θ
  −0.28° (ATR) to 2.54° (A330). Against the research: the ATR, the 737 and the A330's attitude pass; the A320 family sits
  at 1.2–1.3° at the research's masses (0.4–1.3° across the offered masses; the research's 1.5 −1.0/+2.0 passes,
  owner decision OD-A320-PITCH's temporary 2.5° (± 1.0°, our tolerance) does not: K1 retunes it); the A330's thrust is a quarter low (legacy polar, K1). The airliner cards' `_deferred` `validation.*`
  (only `validation.classification.hqClassCategory`, the MIL-F-8785C class) now points at plan N4.
- KIAS (plan C3, research round 2 task item 12, R2-12): the sim flies CAS (`air.ias` is EAS, equal to CAS to 0.1 % below
  3,000 ft and 200 kt); the HUD, the instrument strip, the brief, the debrief, the Recorder and the Evaluator use the
  KIAS a real indicator reads. `AC.kias` (a property that is not enumerable, so `Object.keys(AC)`, JSON and `{...AC}` are
  as before; `setAircraft` keeps it, null without a table) holds `{ Vref, Vapp, Vs0 (KIAS), rows: [{ f, kias[], kcas[] }] }`,
  one row per detent of the card's `speeds.ias_cas` at its flap position f (lift increment over the landing detent's,
  research `flapMap`); `iasToCas(T, f, kias)` and `casToIas(T, f, kcas)` read it (T = `AC.kias`): linear inside a row;
  between two rows the CAS of both mixed by f; outside a row's points an estimate (ค่าประมาณ): in proportion to the
  origin below the first point, a constant difference above the last. `Aircraft.kias()` is the KIAS now (at `this.flaps`),
  `speedsKias()` the card's Vref, Vapp, Vs0 in KIAS (`AC.kias` or, with no table, `AC` itself). The trainer has no table:
  KIAS = KCAS, bit for bit. The Evaluator's gates, speed at 50 ft and
  touchdown speed `td.ias` compare the KIAS of the HUD with the flight's Vapp and Vref in KIAS, the POH figures the HUD prints (the C172S's
  61 KIAS, not its 63.9 KCAS): one scale for the pilot. The Autopilot and PilotLaws fly CAS against the flight's `Approach` (plan C5: for the trainer and the six light cards it is
  `AC.Vref` / `AC.Vapp`, bit for bit), and the stall horn and `'stall'` event keep their 40 kt CAS cut-off. The stall end of the table: the POH's
  Fig 5-1 starts at 40 or 50 KIAS, above the stall, so `tools/aircraft/build_cards.mjs` `anchorStallRows` makes the stall
  pair of `speeds.stall_table` (forward CG, 0° bank, [KIAS, KCAS]) the first point of a row when it is at or below the
  row's first KIAS, dropping the Fig 5-1 points it contradicts (C152 flaps 30: 35 KIAS = 43 KCAS; C172R white arc 33 KIAS; the DA cards have no pair cells, unchanged). A leaf that gains a point has `est: true`
  (the line from the stall pair to the next Fig 5-1 point is an interpolation, not a POH figure). Known gap: the stall table's
  banked cells (45°, 60°) are a power-off calibration; the sim reads them 4 to 8 KIAS above the POH's (C172S 61 / 76
  against 57 / 68 KIAS), diagnostic in `test/types.test.mjs` T-LC-03. Reader rules added: every row of the table is
  checked (positive, KIAS strictly ascending, KCAS not descending) and must name a detent.
  The trainer-era constants in the code still apply to every type (plan C1 R4; per-type values are later work):
  the wingtip strike at 15.5° bank and the flare at 4.5–9 m.
- Linear stability derivatives in `AC`, stall by Beard–McLain blending (M = 55, the trainer's α_stall 18.07°, −1.94° with flaps),
  ground effect, spring-damper gear with tanh tyre friction, RK4 at 240 Hz.
- Trim (plan B2, research round 1 task list item 11, `12-other-sims.md` §12.14 task 6): `Aircraft.trim({ h, n, e, tas,
  gammaA, chi })` runs `newtonSolve` (finite-difference Jacobian, partial pivoting, step halving; pure, also for a
  solver that builds a type from its performance, T-S-06) on u̇, ẇ, q̇ for α, δe, throttle, wings level, β 0, so
  everything in `deriv()` is in balance (residual ~1e-10).
  Throttle needed outside idle…1: held at the limit, γa solved instead (`limited`). Non-zero v̇, ṗ, ṙ (asymmetric
  thrust, plan F3) add μ (bank about the velocity), δa, δr at β 0; skipped when zero, so the symmetric trim stays
  exact, and the throttle limits are checked again after them. Mean wind only (gust state set aside). `ok` also needs
  the surfaces inside their limits, the wheels clear and dCL/dα > 0 (`why` names what failed): below the trimmed 1-g
  stall (about 77.3 kt clean, 72.9 kt flaps 0.5, 69.3 kt landing flaps) there is no trim, and Newton's other roots
  (past CLmax, or on the nose wheel in ground effect) are refused. `limited`, `gammaA` hold only when `ok`.
  `setApproach` keeps its crab and glide-path kinematics and calls it. `test/lib/fstd.mjs` keeps its own trim for the
  modes tests.
- Frame loop (research round 1 §9.4 and §9.7, T-N-07…T-N-09): `Flight.advance(realDt)` is a fixed-step accumulator
  (ε 1e-9 s, at most 24 steps per frame, backlog beyond one step dropped, returns the steps). The constructor and
  `tick()` keep the previous state (`xPrev`, `sPrev`; `Aircraft.setApproach`/`setParked` bump `ac.gen`, and
  `renderPose()` then restarts from the new state), and `Flight.renderPose()` lerps position and surfaces and nlerps
  attitude at α = acc/dt; the aircraft and cameras draw it (at most 1/240 s behind), the HUD reads the latest state. `qNlerp` is shared with `Recorder.at`. The other
  tests step with `tick()`; only `numerics` goes through `advance`.
- Stall warning by α (`AC.aWarn` 11.43°, `aWarnFlap` −3.25°/flap, so 8.18° with landing flaps; estimates, solved again for
  plan D2's CLmax by the rule of research T-A-07): 7.0 kt above the stall at every flap position (≥ 5 kt, 14 CFR 23.207). The
  generator solves each light aircraft's angles the same way on
  the sim's blended lift curve (trimmed, 1-g EAS at the training mass, 7.00 kt above the 1-g stall at flaps 0 and 1,
  6.99–7.02 kt at every detent): c172s 10.50°/−0.92 (9.58° landing), c172r 10.48°/−0.92 (9.56°), da42ng 9.16°/−3.22
  (5.94°), da42_tae125 9.59°/−3.21 (6.38°), da40d 10.02°/−7.18 (2.84°), da40_180 10.17°/−7.75 (2.42°). `Evaluator.stallHorn` comes on at once, goes off 0.5° below after
  at least 0.5 s, and is off on the ground; it drives the horn and the HUD STALL word.
- Load factor `air.nz` / `air.ny` (g, body axes) from the specific force (aero + thrust + gear, no gravity), set in
  `updateAir()` (research round 1 task 5, T-C-01): cos θ cos φ in unaccelerated flight (≈ 1 near
  level, 0.978 at θ 12°), 1 when parked; ny + = to the right (ny < 0 when β > 0). Only the cockpit screens
  read it (G, the Airbus speed limits, the slip ball in the air; HUD, Evaluator and Recorder do not); at touchdown the linear gear damper makes it peak at first contact
  (1.8 g at 130 fpm, 2.2 g at 200 fpm), so keep it out of scoring and hard-landing checks until the new strut model
  (`07-gear.md` task 1); on the ground ny carries the velocity-based tyre side force (`07-gear.md` §7.0, §7.12 task 3)
  and reaches 0.27–0.44 g after a touchdown in wind (21R autoland, seed 5: 0.44 g in `xr`, 0.28 g in `xl` (0.31 in the
  rollout), 0.27 g in `head`, against ≤ 0.11 g in the air), so the ball rests on the ground, and a side-load use waits for that tyre model too.
- Air (plan A8, research round 4 §6.1–6.2, §13 item 1): `Aircraft.atm(h)` gives the ISA pressure profile scaled to
  QNH, ISA lapse + isaDev, and humid air from the dew point measured at the field (constant mixing ratio, capped at
  saturation); lift, drag and air data use it. Thrust (`thrustAvail(V)`) sees the air only through TAS: shaft power
  is right as it is (flat rated to 37 °C, `01-flight-physics/04-turboprop.md`), and the static-thrust ρ term (≈ρ^{1/3}
  by momentum theory, steeper in the BEM of `03-propeller.md` §3.2 and T-P-02; −0.5 % to −1.8 % at the default
  weather) waits for the propeller model (plan F3), which should take its air from `Aircraft.atm(h)`.
  `Flight` takes `oatC`, `qnh`, `dewC`; `WX_DEFAULT` (20-flight.js, ค่าประมาณ) is OAT 31 °C, QNH 1009.3 hPa (annual
  mean of the VTBD METARs 2016–2025, `docs/research/data/vtbd-metar-climo.json`), dew point 22.8 °C (annual mean at
  11 LT, the hour nearest 31 °C): ρ 1.1437 kg/m³ (−1.4 % against dry ISA), RH 62 %, DA 2,300 ft in the briefing.
  `new Flight({ qnh: 1013.25, dewC: null })` and a bare `new Aircraft()` keep the old dry ISA air bit for bit.
  `app.wx` in 90-app.js feeds the briefing and the flights (`setWeather` sets it, see "Weather state" below).
- Wind (plan A9, research round 4 §6.3–6.4 and §13 item 3, round 1 `08-wind.md` §8.7): mean wind by the neutral log
  law U(h) = U10·ln(h/z0)/ln(10/z0) from the 10 m wind, h = CG height clipped to z0…300 m (0 below z0, constant above
  300 m), z0 0.05 m (round 1 default, ค่าประมาณ; `WIND_PROFILE`; `z0: null` = default, outside 0…10 m throws a RangeError);
  `law: 'power'` keeps the old 1/7 rule for tests. `GUST_FACTOR_3S` (§6.4, WND-7) is unused.
  Against 1/7 it is weaker below 10 m (0.776 against 0.844 × U10 at 10 ft) and stronger above (1.080 against 1.062 at
  50 ft). Turbulence: MIL-F-8785C Dryden, first-order (exact form is plan F1), intensity `W20` (kt) set apart from the
  mean wind (`Wind.lowAlt(hft, W20)`, h clipped to 10…1000 ft, σw = 0.1·W20), so calm air can be turbulent:
  `Flight({ W20 })` overrides the scenario's `W20` (null or absent = the scenario's, 0 = none); `windW20(spec)` (used
  by Flight, Wind and the scenario card) gives a spec with no W20 but a `turb` (the explore demo, research scripts)
  the old turb·0.932·kt. `Wind.turb` is the equivalent old turb (0 with no mean wind), kept only for research scripts
  that rebuild a Wind from it (`s9_turbclock.mjs`). SCENARIOS: calm 0 (no
  turbulence), head 5.59, xr 7.45, xl 22.36 kt (all light). Kept by
  choice: §6.4's daytime light-wind estimate max(U10, 5) would give head and xr 10 kt (owner
  to choose). A weather state's own W20 travels inside its wind (`wxWind`). The HUD wind (`mean(max(h, 1))`) reads 0.62 × U10 when parked.
- Autopilot: LOC/GS tracking, flare, decrab, rollout, braking. A card without `afcs.laws` (trainer, light types) flies
  the trainer's law, bit for bit. In APP a speed-bleed feed-forward (glide-path fix,
  2026-12-01, `test/gpsag.test.mjs`) adds to the pitch bias `thBias` the change of the lift coefficient the weight needs,
  CL_W = 2W/(ρV²S), over the trimmed lift slope CLα − CLδe·Cmα/Cmδe, with V a TAS that follows the inertial speed's
  changes at once and the air data over 5 s (a complementary filter; the 5 s is an estimate, to keep most gusts out),
  only while the target is under its far value (the Vapp → Vref bleed below 61 m of wheel height), so an approach flown
  at one speed (Vref = Vapp: da42ng, da40d, da40_180, the ATR in calm air and `xr`) is bit-identical, and
  `Flight.setPilot('ap')` resets it on a hand-back. In that law's flare a full throttle closes in `AC.thrClose` s
  (plan D2; also ASSIST's auto-throttle from 6 m down and on the runway; not enumerable): 2.5, or the card's `afcs.autoland.retard.close_s`, 5 on
  the trainer (estimate, our own tuning): with idle thrust 0 the old rate
  costs `xl` 2 to 3 points (21R 78, under `flight`'s floor of 80) and every landing is
  4 to 30 m shorter. `PilotLaws`: ASSIST (attitude command, auto-rudder,
  auto-throttle) and DIRECT (surface deflections from a trimmed rest position).
- Airliner laws (`Autopilot.updateType`, `typeGains`; `09-afcs-autoland.md` §3.9.9, `10-fctm-technique.md`): no `if` on a
  type id; the numbers are the card leaves `afcs.laws` (`afcsLaws` in `build_airliners.mjs`; `AC.afcs`, not enumerable),
  ค่าประมาณ unless the note cites a source. Gains by pole placement on the type's own derivatives (pitch 3.2 × its short
  period, ATR 2.8). One path loop for approach and flare (sink command, fed-forward vertical acceleration, pull up to
  0.3 g, push 0.15 g); below the beam it levels off at most, it never climbs back to it. Flare: the autoland uses round 3's
  heights, 737 50 ft with h_B 12 ft, Airbus 4 s of sink within 45–60 ft, sink 0.762 m/s at the wheels; the ATR's 30 ft is the
  A320's height, our estimate (its pilots flare at 20 ft). Flying by hand has no flare law of its own. SPEED
  autothrust with anti-windup, retard 27 / 30 / 20 ft (737 / Airbus / ATR) to idle at the predicted touchdown; LOC with
  5° of bank below 50 ft, ALIGN, derotation, rollout with rudder and nose wheel; in a bounce never above the touchdown
  attitude, never nose wheel first (the nose floor comes in between 10 and 3 ft, or it lifts an ATR that still has its gust
  speed). `setPilot('ap')` restarts every filter and keeps the elevator on a steady path; out of a dive or a pull-up the
  command goes to the elevator's stop at once and the surface follows at its own rate, which is wanted (nz at most 1.8 in the air).
- Ground spoilers (`Aircraft.groundSpoilers`, `AC.spoil`, not enumerable; null on the ATR, trainer and light types),
  whoever flies: armed in the air with the gear down, out with both mains on the ground and idle (737 also above 60 kt),
  in 0.6 s (737) or 1.43 s (Airbus); the 737's source says 60 kt or idle, asking for both is our choice; they stay out in a
  bounce and are stowed by thrust or above 10 ft. No lever and no
  pitching moment; the A330 uses the A320's coefficients. Which parts are sourced is in the card note.
- DIRECT trim (plan D1, research round 1 task list item 13, owner decision OD-AUTOTRIM): `trimDe` is where the elevator
  rests with the stick centred and takes no stick travel (y ±1 = the stops, linear on each side). Only `input.trim` (+ =
  nose up) moves it, at `TRIM_RATE` 0.5°/s (estimate, until plan E1's trim tab); there is no auto-trim, ASSIST is the help
  for beginners (the setup hint says so). `PilotLaws.takeOver()` starts the laws from the present state at each hand-over to
  the pilot: the elevator command does not step in ASSIST or DIRECT, calm or in wind. In DIRECT the deflection of a stick or
  pedal already held comes in, and the aileron and rudder the other law left go out, at the keys' own ramps (`HOLD_IN`, pitch
  0.5, roll and yaw 1.0 of the travel per second, estimate; `stick()`). Not smoothed: ASSIST's own wings-level and rudder
  laws, and the Autopilot's path correction when it takes over (large far off the path). An airliner's trim should move its
  stabilizer (T-S-13, plans L1 and L2).
- Actuators (plan D1): `AC.act` = `{ de, da, dr }`, each `{ rate (rad/s), tau (s) }` from the card's `controls.actuators`
  (`{ rate_dps, tau_s }` per surface, required), flown by `Aircraft.actuators`; not enumerable, like `AC.kias`: it is outside
  `deriv` and the oracle flies surface angles, so the fixture stays. Every card has the old 70 / 80 / 60 °/s and lag 0
  (estimates; bit-identical autolands). The research's airliner values wait for plan L1: 737 50 / 50 / 66 °/s and 0.05 s, A320
  family 40 °/s and 0.06 s, ATR 60 / 80 / 60. With the per-type laws they hardly move a seed-5 autoland (≤ 5 m, 30 fpm, one
  point); re-check `omega_ratio` in moderate turbulence then.
- Evaluator (plan D3, research round 2 task item 16 and round 3 item 8; it only watches: the trajectories are the same to the
  bit): `Evaluator(appr, { rec, level, imc, circuit, thTrim, xw })` in `20-flight.js` feeds the rules of `19-eval.js`. Gates at 500 and 300 ft
  of wheel height (AFH [LH1]), 1,000 ft too with the Flight option `imc` (an IMC weather state), only 300 ft in a circuit
  (below): speed Vapp −5/+10 kt (CPL +5) as the mean of the last
  3 s (estimate: a gust of a moment is not an unstable approach), half the reported gust more on the top on `fixed` cards while the Autopilot or the
  autothrottle flies (`Approach.target` adds none of it then: change both together, an owner question); after a change of hands
  the band opens to the new speeds at once and closes to them over 15 s (`hand_s`, estimate), sink ≤ 1,000 fpm, bank ≤ 15°, 1 dot,
  gear and flaps. Score as before (sink 40, position 25, centre line 15, speed 10, attitude 10) less the points of the findings,
  at most 40 after a critical one and 35 after a crash; position is full from 30 m (estimate) before the GP origin `FIELD.aim` to 400 ft
  (PPL) or 200 ft (CPL) beyond it (FAA ACS): 21R 284–436 / 284–375 m, 03R 261–413 m; speed is judged at 50 ft, Vref −5 to Vapp +10
  (the research's Vapp −5 there would take 4 points from the trainer and the da42_tae125, which cross at the POH's Vref), and the touchdown at Vapp −5 or less.
  The trainee picks PPL or CPL in the setup (`afl-level`, default PPL; brief and debrief show it). The debrief shows three findings
  with what to do next time, the rest folded, and what cannot be checked yet: 5 rules (carb heat 2, mixture, takeoff 2;
  plans J1, J2, M4; `gear_up` and, by the lever, `ga_flaps_dump` are judged since plan G3). Two variants are ours: `unstable_300` with `moved` (landing flaps raised after
  the 300 ft gate, 10 points) and `gear_up` with `late` (gear not locked at the ground). Two rules differ from the research's: `dir_control`'s 2 m/s counts when moving away, 2 m or more off the centre
  line, and 3 m/s (estimate) on the way back or near it; a go-around is full power held or, at any power, a climb of 100 ft that leaves the path 2 dots above
  (estimates), so it also works with the autothrottle on, the page's default, which leaves `ga_pitch_first` and `ga_no_climb` unjudged and
  brings the power up slowly (about 10 s; the setup says so). Before those 100 ft `Flight.leaving` (climbing after a lowest point under 500 ft, 30 ft over it and 1 dot high, estimates)
  turns the HUD's cue from the descent to a climb of at most 3° (`Flight.cue`, drawn only: ASSIST and the Autopilot use `guide`). `ev.thr` holds the wheels, eye and white PAPI lights over the threshold and the
  wheels with the eye at MEHT; `papiWhy` (text `evPapiTh`) says why the eye saw fewer than 2 white: a PAPI placed by MEHT, an aircraft low on the path, or both.
  A finding is timed and charged from its first sample and tells the furthest of all its times, with the height there; a crash gives its cause (`evCrash`). 8 m beyond an edge or the far end of the
  runway (`FIELD.rwyLen`; the overrun half is ours), on the wheels, the flight ends as an `excursion` with no stopping distance. The `'stall'` event (σ (`air.stall`) > 0.25 or α > α_stall(flaps) − 4°) is not scored. `Recorder` (10 Hz) also
  keeps φ, θ, β, crab, drift, GS, wheels, horn, `ar` (ASSIST moves the rudder: no `skid_turn`), the two levers (`fc`, `gc`) and, for a replay's cockpit, who flew, the
  commanded speed, trim, the pilot's stick, rudder and brake and the ground spoilers. A new flag or text field goes into `REC_HOLD`, or `Recorder.at` mixes it.
- Traffic circuits (plan D6, research round 2 task item 17): the setup's "รูปแบบการฝึก" offers วงจรฝึก 21L/03R and 03L/21R beside the
  straight-in approach (`circuitRefused`: disabled for airliners, `CIRCUIT_NONE`, and in a weather state below). `Flight({ circuit: { type, card } })` starts trimmed and crabbed abeam
  the middle of the runway and holds one `CircuitRun` (`run`), drawn for its own air and mean wind, which gives the HUD, the brief, the
  panel `#circ`, the debrief map and the Evaluator the leg, height, KIAS, flaps and next turn; the ILS and PAPI displays return on
  final. The pilot flies: the Autopilot is refused until final, 2 dots and 30° of track (`apRefused`). The flaps follow the legs by
  themselves until the pilot moves the lever, each step down only 3 kt under its VFE (`LEV.auto`); a press the same way within 5 s takes that step over and adds none (`LEV.same`; estimates). `Approach.leg` gives the autothrottle the speed of the leg, with `Approach.own` at most 2 kt under Vapp on final, calm. Base and crosswind are
  where the pilot turns (`legAt`: `dx`; a late base keeps its height until the 3° path meets it), an orbit or a turn too close in stays
  downwind (`LEG_AT.join`), and a go-around climbs straight on to 300 ft below the circuit height. The Evaluator reads
  `leg`: callouts and the 300 ft gate (glide path 2.5°–3.5°, `gsMax`, also for the path findings) from the turn onto base, threshold and go-around from the turn onto final; bank counts below 300 ft, fast
  and slow on final below 300 ft; low on the path once it was met; a crash on a leg has no score; after a go-around the next approach is judged by itself (`nextPass`, `passes`). Full stop only. A flight without
  `circuit` is the same to the bit. Robot, calm, ASSIST: trainer 369 / 352 m and c172s 303 / 285 m on 21L / 03R, score 100, bank
  ≤ 25.9°, ≤ 16 m off the path; in 10 kt 15 of 56 land up to 13 m short of the window; in `xl` c172s 21L 313 m (score 57), trainer 03R 254 m (35, short and very hard). Our estimates: the
  numbers of the cue and of `legAt` (`CIRCUIT_FLY`, `LEG_AT`), the leg speeds without a POH figure, the DA40s' 20° of bank up to the turn onto downwind (`climbBankDeg`; at 25° the
  stall horn sounded for 5 to 7 s) and 25° after it. Known gap: final overshot by 400 m needs a go-around; the cue does not call it.
- Verified (`test/runways.test.mjs` and `flight`, the trainer with plan D2's card, seed 5, A8 default weather, A9 log-law
  wind), autoland on 21R/21L/03L/03R: calm 100/100/100/100 at 341.5/335.7/347.3/318.2 m; 10 kt `head` 100 on every end at
  329.3/324.0/335.8/305.4 m, though it touches down at Vref − 9.4 to − 10.2 kt, as
  the log law sheds the headwind in the last 50 ft (the debrief shows the figure; for the flare re-tune E5); `xr` 97 on every end; the 15 kt gusty `xl`
  80/80/80/78 at 389.1/388.4/395.0/320.9 m, 6–7 m off the centre line and then back to it at 3.3–4.3 m/s in the rollout (`dir_control`, 0.2–0.3 g sideways;
  E5). Over seeds 7–206 (score range, median, mean): `head` on 03L
  97–100, 100, 99.7; `xr` on 03L 91–97, 96, 95.8; `xl` on 21R 17–97, 80, 79.9 (`dir_control` on 69, horn above 20 ft 53, side load 42, a bounce 21, one over 5 ft 5,
  near stall 2). Over the 1,000 seeds the app draws (7–1006) `xl` on 21R crashes once at 5,500 m (seed 597) and twice at the app's 5,556 m (36, 433).
  Every crash is a bounce in ROLLOUT (16 to 24 ft up
  after the touchdown, down again at 950 to 1,130 fpm), which the trainer's law cannot recover (plan E5). Calm has no turbulence, so
  its scores do not depend on the seed. Explore's demo flight (1,700 and 5,600 m out, 0 to 25 kt from four directions, 336
  flights): no crash. Mean crosswind at 50/30/10 ft: xl 16.2/14.8/11.6 kt, xr 10.8/9.8/7.8.
  The stall horn chirps in the gusty crosswind because the autopilot flies Vref with no gust allowance: on 21R in 559 of the
  1,000 `xl` flights, 276 above 20 ft and 131 above 50 ft; with seed 5 on no runway end. Round 2's
  `stall_warning` check counts anything above 20 ft. Open for the owner: a Vref gust additive, or a 5 kt margin (α_warn 9.18° with flaps).
- Verified per type (`test/types.test.mjs` and `eval`, seed 5, each card at its training
  mass, plan D3's Evaluator), autoland scores 21R/21L/03L/03R: calm 100 on the c172s, c172r and da42_tae125 and 96 on the da42ng, da40d and da40_180 (they
  touch 4.2–4.4 kt under Vref = Vapp, full marks ask for 5), no finding; the gusty crosswind `xl`: c172s 76/76/78/74,
  c172r 48/48/52/73, da42ng 84/82/84/67, da42_tae125 71/75/78/74, da40d 69/67/70/70,
  da40_180 40/40/40/39; no crash, no `'stall'` event. What they lose is true of the flight (`XL` in `eval`): the horn above 20 ft, more than 10° off the heading
  or `dir_control`'s speed across the runway in the rollout, drift at the touchdown, a skip; the da40_180 drops to 56.7 KIAS at 926 ft, within 5 kt of VS0 (critical). Over
  seeds 5–34 on 21R the c172r is unstable at 300 ft in 5 of 30 (57.7–59.9 KIAS, floor 60). The
  horn in `xl`: none on the DA42s, up to 31–36 ft on the c172s and 61–66 ft on the
  c172r, and from about
  930 ft on both DA40s (10–13 s in all), whose landing flaps leave only
  about 2.5–3.2° of α between the trimmed approach and the 7 kt warning angle (`setApproach` 5,500 m out: α −0.13°
  against 2.42° on da40_180, −0.32° against 2.84° on da40d; 5.5–6.8° on the other four), with the autopilot flying
  Vref with no gust additive (the owner's open choice above matters most for them). Bands: `AUTOLAND` in `types`.

## Sky, haze and visibility (current)
- The visibility choice (500 m to 40 km, default 20 km) is MOR (WMO-No. 8; research round 4 §6.8): total green
  extinction β = ln20 / V at the ground, Beer–Lambert on the distance to the camera, the haze thinning as exp(−h / H).
  H = `hazeH(V)`: 700 m at 2 km or less, rising in 100 m steps to 1,600 m at 8 km or more (from 1,800 AERONET/METAR pairs
  of two sites 27 km apart; an estimate, ค่าประมาณ; the script is not kept). `SkySystem.setWeather` alone sets
  `SU.uHazeH`, at every quality level, and everything reads it.
- **Low draws the analytic sky; medium and high the physical one** (plan P6, `12-skylut.js`, `39-skylut.js`; `QUALITY`
  field `sky`). A device that cannot draw into half floats gets the analytic sky at every level (the level's hint and the
  meter's report say so). The choice is made once, before a shader compiles.
- Analytic sky (`10-atmo.js`, `40-sky.js`): grey haze. The fog, the clouds and the light sprites call `hazeDepth`; the sky
  dome and the direct sunlight (`sunHazeT`) use `hazeDepthUp`. Sky, clouds and sunlight take only the haze beyond a 20 km
  day (estimate), so 20 and 40 km look as their model alone does. The ground of the image-based light (`uGround`,
  `SkySystem.applySunHaze`) is lit by that sunlight and by the sky through the haze, so in fog the aircraft's undersides
  see grey ground.
- Physical sky: our own code from Hillaire 2020 (no code of it or of another renderer). Rayleigh (8 km) and ozone as the
  paper (red ozone 2.76e-6 for a screen's red), round Earth, sunlight and sky light from the same air (so
  `applySunHaze` takes nothing more and the fog palette is not filled). Sunlight, ambient, clouds, image-based light,
  haze and sky change together; `setWeather({ relight: false })` when `setTime` follows at once.
  - **Haze by colour:** extinction ∝ λ^−1.45 at 620 / 550 / 460 nm, albedo 0.90, Henyey–Greenstein g 0.66 (AERONET
    Bangkok, level 2.0, 2019–2025; credited in both footers); grey fog at 1 km and less (albedo 1, g 0.866, OPAC), mixed
    up to 5 km (ค่าประมาณ). Green is exactly ln20 / V, so a black object at V on a level path at the ground keeps 5 %
    (about 5.5 % of luminance, 8 % of red, 2 % of blue in dry haze). Airfield light sprites keep the green value only
    (`hazeDepth`), so a light is seen as far, and the PAPI has the same colours, at every level.
  - **Scattering:** a table Ψ solved with the light of every height, the delta-Eddington split (share g² counted as not
    scattered), and terms fitted to the Monte Carlo reference (`skyGlowG`, `skyGlowLow`, `skyLost`, `skyUp`). The page's
    scale `sunE` 19 keeps the analytic sky's noon.
  - **Exposure** keeps the page's formula, 0.5·(15 / L)^0.36 (0.3…7). In the sky's own scale (`skyDay`): below the light of
    a 45° sun, picture brightness follows the cube root of the light (Stevens; its use for a whole scene is an estimate),
    so a 2.5° sun is drawn at about 23 % of noon; this stops at 3.4 lx (end of civil twilight). **White:** the bluer light
    under a low sun is taken for white (von Kries, share L / (L + 100 lx), CIECAM02; ค่าประมาณ). A soft shoulder
    (`skyGlare`, from 0.5, by the brightest colour; ค่าประมาณ) acts on sky, haze, sun's disc and mirrored sky only.
  - **Night** is the analytic sky's floor and city glow. Its late dusk comes in from −3.3° to −8° (`skyNight`; no bright
    band opposite the sun).
  - **Closed overcast** (the lowest OVC layer, VV included, not at night; `skyClosed`, `uSkyShut`): haze and horizon under its base
    take the grey of its underside and the sun's disc is gone, in rain and haze of 1,500 m and more as well as in clear air; it
    goes out from 1,500 m down to 800 m, because fog and a VV sky are white already. From above the clouds the sky is clear. The
    image-based light turns as grey by 0.8 of the share of the sky that all layers hide, and keeps its strength.
  - **Clouds against the sky** (`skyBesideK`; estimates, ค่าประมาณ): a cloud takes the shoulder of the sky behind it, and before a bright
    sky its contrast to that sky is raised before the tone curve, whose flat end pressed the two into one white (`SKY_BESIDE`;
    less for a coloured cloud, so that sunset clouds stay peach), and it keeps no more of its colour than the tone curve leaves that sky
    (`skyBleach`; else undersides turn olive). Before a dark sky and the ground it has a shoulder of its own (`cloudLook`, 41-clouds.js). The hazy sky itself is right: 12 to 40° up at 15:00 and 17:30 of 15 January it is 0.92–1.06 of the
    Monte Carlo reference. The clouds themselves are in "Clouds and storms".
  - **Tables:** column 128×64 and Ψ 64×32 (32-bit float, made in JavaScript: a few ms in Node, 15 ms once per haze
    height); sky view 200×100 (medium 96×50), redrawn when sun or haze change or the camera's height by more than 0.5 %
    (at least 1 m); haze atlas 32×32×32 (medium 32×32×16) to 60 km, redrawn when the camera moves, running into the dome
    over 46–59 km; a 96×50 sky view from the ground for the image-based light. A new or renamed function changes both
    12-skylut.js and its GLSL twin. A lost context redraws them (own listeners in 39-skylut.js, 40-sky.js and, for the storms' picture, 42-cb.js); the
    page's handler then bakes the ground again and makes the image-based light.
- Against the Monte Carlo reference (`skylut` prints it, 2026-12-24; rms of ln ratio, high / low sun): sky 0.037 / 0.074 at
  40 km, 0.046 / 0.063 at 20 km, 0.075 / 0.075 at 5 km, 0.097 / 0.152 at 3 km, 0.13–0.17 at 1 km and less; a sun of 18°
  0.043 (20 km), 0.083 (5 km), 0.157 (1.5 km); haze in front of objects 0.82–1.16 of the reference; horizon from 820 m
  within 9 %; dusk at −4.85° 0.14–0.17.
- Known gaps: at dusk in 20 km the sky 2° up is 15–28 % too dark; red toward a 2.5° sun is about a third low in 1–3 km;
  the sides of 500 m–1 km fog are 1.4–1.5 times too bright; the light in 200 m fog is about a quarter low; the late dusk is
  later than the reference by choice (away from the sun, 40 and 20 km: 1.6–2.8 times at −7°, 2.8–4.7 at −8°); at 40 km the
  glow over the set sun brightens again by about 4 L* between −0.5° and −6°, where it should only fade; the
  exposure knows nothing of clouds, so the ground under an overcast is darker by its shadow only; fog with the sun at −4° is one even
  blue. No GPU time is measured on a real device.
- three.js applies fog after tone mapping and the sRGB encode, so either haze is put in front of `colorspace_fragment`
  instead: it mixes in display-linear light (a black object at V keeps its contrast on screen) with a tone-mapped haze
  colour (full haze matches the sky behind).
- The HUD's green has a dark edge (no glow), at every level: a bright haze is nearly as light as the green.
- Airfield lights are on at night and by day at 5 statute miles or less: the FAA rule for approach lights by day
  (JO 7110.65BB para 3-4-5), used for all airfield lights because no Thai or ICAO day threshold was found in a public
  source.

## Clouds and storms (current)
- Plan P7 (research R4-11, `04-weather.md` §2.5, §5.2, §7.2, §7.6, §8.2). A picture only: no wind, turbulence or score comes from a
  cloud, and only IMC goes by the base drawn (`wxImc`, "Weather state"). `cloudScene` (`13-clouds.js`) makes plain data of a weather
  state or of the default day's slider, the same for the same input; `41-clouds.js` and `42-cb.js` draw it.
- **What each level draws:** low the lowest layer; medium and high up to three layers and three CB or TCU. Of more layers the lowest
  one and the ceiling stay, then what lies under the ceiling (`cloudPick`). The panel names in Thai what is left out (`wxNotDrawn`).
- **Bases:** as reported (a METAR's height is above the aerodrome, the ground is y = 0); in the picture within 14 ft (24 bases at the
  three levels, 2026-12-24; `cloudBase`, limit 100 ft). Where no report gives a base (owner decision OD-CLOUDBASE) the panel's choice
  "ฐานเมฆเมื่อไม่มีรายงาน" does, stored as `afl-cloudbase`, both rules ค่าประมาณ: `metar` (สถิติสนาม, the default), VTBD's medians by
  T − Td, 2,000 ft under 12 °C, 2,500 ft under 15, else 3,000 ft; `lcl`, 125 m for each °C, at least 100 ft. The default day has 2,000
  or 3,363 ft. The same under both rules: a CB with no base 1,800 ft, VV/// 100 ft, and the storm, rain and fog of a random day.
- **Amounts:** the slider has the steps of a METAR, ไม่มี / FEW / SCT / BKN / OVC, on the default day (it starts at FEW, the usual
  lowest layer of VTBD) and on a weather state. `WX_COVER` hides 1.5, 3, 6 and 8 oktas straight up; an observer sees the sides of the
  clouds too, so more than 5° up the picture has (low / medium / high) FEW 1.7 / 1.9 / 2.2, SCT 3.0 / 3.5 / 3.8, BKN 5.5 / 6.1 / 6.3
  (base 2,000 ft, mean over the sky and ten skies, 2026-12-24).
- **Layers:** a slab by kind (st 200 m thick, sc 600, cu 700, ac 400), drifting with the reported wind, lit by the sun and sky at its
  height less what the layers above it take, by the sky on the sun's side (`uWest`), and at night by Bangkok from below (`uCity`, 20 km off on
  200°). The lowest two shade the ground, a third dims the sunlight. A layer hides what is behind it, the airfield lights too, and an eye
  inside a cloud sees 55 to 100 m. A pixel with cloud costs 7 / 13 / 18 texture readings a layer (low / medium / high; `layers` holds the
  count). At medium and high the steps lie on shells round the eye, and one of the readings (`CLOUD_RING_M`) stands for everything beyond
  the last of them; the heaps push the surface out more than in (`cldHeap`), or they cut holes; tops stop at `CLOUD_ROOM` of the
  thickness, or the lid of the slab cuts them flat; from inside a broken layer the clouds of that one reading are blurred, paler and soft at
  the foot (`LOOSE`), or they boil as the eye moves.
- **CB and TCU:** one for FEW, two for SCT, three for BKN and OVC. Where they stand and how high they go no report says (ค่าประมาณ, and the
  panel's row "CB/TCU ในฉาก" says so): the middle of the storm of a TS 7.5–8 km from the ARP, of a VCTS up to 14 km with the whole tower
  beyond 8 (ICAO Annex 3: 8–16 km), of any other CB 11.5–15.5 km, of a TCU 9–12 km; tops 11–15 km, a TCU 4.5–6.5 km. The middle stands at
  least 30° off the runway axis, and tower and rain keep off 2.5 km either side of every extended centre line (3.3 km for a TS at the
  field, which clears the circuit of every type in up to 25 kt of crosswind); an anvil (1.9–2.3 tower radii) may reach over it. The place
  comes from a hash of the report: no slider moves a storm or takes it away (`cb` of the state).
- **Lightning** only with a TS or VCTS in the report or a TS in its TREND, about four flashes a minute, at most three in any second
  (WCAG 2.3.1; `CbFlashGate` holds it on the clock of the wall, whatever that clock does), none with `prefers-reduced-motion`.
- **Camera:** the overview stands 150 m under the lowest layer that would hide the field, at most 820 m up (460 m on the default day);
  under SCT or more with a base below 170 m the page shows the runway view instead. A camera that a new layer shuts off from the field
  comes down under it (`cloudView`). The view `storm`, from the panel's button "หันกล้องไปทาง CB ในฉาก", looks at the first storm with an
  angle that takes in the top of its tower and the middle of its anvil, and the near edge of the anvil where 74° hold it (`stormView`, 46–74°; it runs
  out of the picture for nearly every TS at the field and 2 to 4 in 10 other CB), with more ground under it on a phone, whose buttons lie there
  (`stormLow`), and a message says how far off it stands and what may hide it (`lookAtStorm`).
- Measured on 2026-12-24 (`ci`, `sky` and `cloud` sets): cloud against its gaps at least 8.3 L* at medium and 11.6 at high (`cloudProbe`); a
  storm 11 km off before the sun's side of the sky at noon 26 L* (foot) to 13 (top) darker than the sky, its foot 8 to 10 L* darker than the
  horizon on the other sides; at noon in 13 km of visibility a CB with no thunder changes 11 % of the view `storm` (7 % under BKN080), a TCU
  4 %; a flash of the evening scene's storm changes 14 % of the view `storm` and 9 % of the approach view; going down into a closed deck
  the chase view keeps at least 71 % of the aircraft.
- Known gaps:
  - Front-lit storms are one flat white, with little shape in the body.
  - Under a BKN or OVC at medium distance the foot of a storm shows only in scraps between the near clouds and reads as a rain shaft; in
    10 km of visibility it is faint. A near cumulus of the report's own FEW can hide a storm for minutes.
  - Small clouds far off are still flat pads, at low all of them; from inside a layer low ends them at 3 km (`CLOUD_WAY_M`).
  - From inside a broken layer a thin light or dark line follows a near cloud's edge over the far ones, and clouds still change a little as
    the eye passes them; just over a layer a few near clouds end on a soft but level foot.
  - At high a fold stands on a cloud here and there (07:00, 21R approach); inside a low OVC the brightness steps at the horizon.
  - Between 5 and 15° up SCT hides 4.6 oktas at medium and 5.5 at high, so toward the horizon it reads as BKN.
  - At night, from over a FEW or SCT and within about 9° of level, up to half of the airfield lights behind a cloud of the picture still show (`cloudClear`).
  - In more than 25 kt of crosswind the trainer's downwind reaches the edge of the storm of a TS at the field (a picture only).
  - The storm of `ts_sep_evening` (11.8 km off, night) shows only in its flashes, and the overview looks the other way.
  - A device without half floats keeps the layers and storms of its level, but draws the aircraft black (the image-based light, older than P7).
  - One wind for all heights; no cirrus of its own (it is drawn as ac).
- Estimates (ค่าประมาณ): thickness, size, pattern and light of the clouds, their speed aloft and the shade they give; the number, shape, rain and
  light of the storms, their lean (toward 230–270° from May to October, else 50–90°) and the rate of the lightning. The header of `13-clouds.js`
  has the sources of the ranges.

## Weather state (current)
- Plans B10 and B11 (research round 4, `04-weather.md` §2, §3, §6.4, §6.8, §8, §9). `app.wxs` in 90-app.js is the one
  WeatherState (§8.1; plain data, never mutated) or null, the default day (`WX_DEFAULT`, the viewer's sliders and
  winds), which flies as before. A state is a scene, the statistics of a month and time (`climoState`: the typical day,
  or one random day), a pasted METAR, or a slider's edit of one. `setWeather(state)` is the only switch.
- Scenes (`WX_SCENES`, the presets of §9; 21R in all four). Autoland of the trainer, seed 5, then seeds 1–40 (5,500 m; no
  crash, no near-stall event, touchdowns 288–365 m):
  - `cool_jan_morning_haze`: 15 Jan 07:00, 060°/3 kt, 4,000 m BR (IMC), W20 3 kt. 100 at 339.3 m; 100.
  - `fog_feb_dawn`: METAR of 3 Feb 2025 06:30 LT, 110°/3 kt, 500 m FG, RVR 400 m (IMC), W20 3 kt. 100 at 341.5 m; 99–100.
  - `ts_sep_evening`: METAR of 1 Sep 2024 21:00 LT, 230°/15 kt, 9 km -RA, CB, W20 15 kt. 93 at 341.3 m; 89–100, median 97.
  - `hot_apr_afternoon`: 15 Apr 15:00, 180°/8 kt, 10 km, 35.8 °C, DA 2,902 ft, W20 15 kt. 97 at 321.9 m; 85–100, median 99.
- It sets the air of every flight and the briefing (`wxAir`), the wind (`wxWind`: direction, mean, W20, gust above the
  mean), the visibility and the clouds (`cloudScene`, "Clouds and storms"), the airfield lights, the scene clock, the runway in use
  (`runwayInUse`, the old rule) and a fifth training wind "ลมตามสภาพอากาศ" (key `wx`, chosen at once; read a wind by
  `scnOf(key)`, not `SCENARIOS[key]`). The four fixed winds then fly in the state's air. A VRB or nnnVnnn direction
  wanders (`wxWindVar`): once per physics step, 45 s time constant, own generator, so the turbulence draws do not change; each
  recorded sample keeps its crosswind (`windVaries`), and a circuit keeps the headings and banks of the mean direction.
- IMC (`wxImc(s, rule)`: under 5 km, or a ceiling under 1,500 ft at the base drawn, so also that of an LCL; the state's own `imc` is the one of the rule `metar`; ICAO Annex 2 §4.2, AIP ENR 1.2) adds the 1,000 ft gate to every training
  flight, with the fixed winds too (not judged when the flight starts lower: from 2 nm, and most airliners on the Autopilot from 3 nm; the brief says so),
  and no circuit is flown (`CIRCUIT_IMC`). Nor is one in a wind that asks for over 45° of crab (`maxCrabDeg`, an estimate: at 48° the
  robot lost the path): in the default air the DA40s from 30 kt, the C172s 34, the da42_tae125 36. The setup then flies straight in and says why; the choice returns with the weather. From W20 30 kt (`WX_ROUGH_W20`, an estimate from autolands in 19-weather.js: measure it again when the Autopilot changes) it calls the landing a danger, whatever is flown. A circuit takes the end that lands the way of the runway in use.
- W20 (`wxW20`, §6.4; the largest that applies, at most 45 kt): TS or VCTS 30; a reported gust through σu = (G − U) / 3;
  hot afternoon 15 (11–17 LT, 32 °C or more, no ceiling or rain), also in calm air; at most 5 kt of wind in fog or at
  19–08 LT, the wind itself; else max(U10, 5).
- A random day keeps the hourly shares of low visibility, BR, HZ, rain and storms and the month's wind rose; no gusts.
- Paste box (`readReport`): METAR or SPECI with a wind, or with an issue time and a visibility or temperature; TAF, NIL
  and other text get a Thai error. Of several reports the newest is used, VTBD's own first; another aerodrome's is flown
  at Don Mueang with a warning. Missing groups come from the statistics and are named (`filled`), except the clouds of a fog report (none); 9999 and CAVOK take the
  haze model's visibility, 10–40 km; wind is held to 40 kt, gust to 60 kt, visibility to 50 m–40 km. The text is
  untrusted: `textContent` only. The page cannot fetch a report (no CORS header; live METAR is plan H7), so it links to it.
  Never commit raw archive METARs: tests quote those printed in 04-weather.md or invented ones.
- UI: refused while a training flight or its result is on; a slider edits a copy (`wxEdit`) and never `visIdx` or
  `cloudIdx`; "วันทั่วไป" gives back the viewer's wind, visibility, cloud, training wind, runway and clock (the last three
  unless changed since). A new state under 2,000 m, or with a layer too low for the overview, moves the overview and approach views to the
  runway view. A change of the cloud base makes the setup's flight again: it may be IMC now.
- Stored and said in Thai (`wxNotDrawn`), not simulated: rain (P8; only the curtain under a CB is drawn), braking by RWYCC (E3),
  TREND (but for the lightning of a TS in it), fog top; and by quality level the clouds that are not drawn. Always 0 or null: thermal (H4), microburst (H1). H6 replaces `runwayInUse`.
- Estimates: W20, the haze constants, the limits above, the 45 s, ± 90° for VRB, the spreads and wet-bulb rule of a random
  day, and most values of the two scenes with no METAR. Sources, credited in both footers: IEM METARs 2016–2025, WMO
  normals 1991–2020 (station 48456), PM2.5 of Fold et al. 2020 (CC BY 4.0).

## Quality levels and meter (current)
- Plan P1 (research R4-14, `04-weather.md` §7.6). Three levels in `QUALITY` (`28-quality.js`), chosen with `#segQ`
  (ต่ำ / กลาง / สูง, hint line under it; a choice reloads the page) and stored as `afl-quality`; where the browser keeps nothing
  for the page (storage blocked) the address carries it over the reload (`#q=low`). `qualityKey`: a stored
  `balanced` (the name of medium before P1) reads as medium; with nothing valid stored, medium on touch devices and high
  elsewhere, as before. But for the sky and haze (plan P6) and the clouds (P7), medium draws what `balanced` drew and high what `high` drew.
  `resize()` takes the screen's pixel ratio up to the level's cap, also after a zoom or a move to another screen
  (`drawFrame` asks in every frame).

  | | low | medium | high |
  |---|---|---|---|
  | pixel ratio cap | 1 | 1.25 | 2 |
  | sky and haze | analytic | physical: sky 96×50, haze 32²×16 | physical: 200×100, 32³ |
  | clouds | the lowest layer | up to 3 layers, CB and TCU | the same, finer |
  | shadow map | 1024 | 2048 | 4096 |
  | cockpit screens, scale of the canvas | 0.5 | 0.75 | 1 |
  | land-use bake, inner / outer | 0.5 / 0.6 | 0.5 / 0.6 | 1 / 1 |
  | apron flood lights (the mast lamps stay) | 2 | 4 | 4 |
  | generated buildings / trees drawn | 16,829 / 3,695 | 54,772 / 7,390 | 89,851 / 16,627 |

- Low thins medium's city and trees after the siting rules and with no random draw, so both are subsets and the parked
  aircraft do not change: each generated building has its own limit, 0.75 to 1.25 × 1,500 m from the runway pavement by
  its place in the list (one limit ends the city on a straight line), and every second tree of each kind is drawn. No
  level removes runways and their markings, airfield lights, PAPI, windsocks, taxiways, the terminal, mapped buildings,
  viaducts, stations or the HUD. The medium/high difference in density stays in `placeTrees` and `buildCity`.
- **Not built yet:** the table also holds the weather features of §7.6 for later plan items; `QUALITY_BUILT` names what
  each level draws (low the analytic sky and one layer of cloud, `clouds:flat`; medium and high the LUT sky with aerial perspective and
  `clouds:layers`), and the UI and documents name no other. `aerial` is no switch of its own: it comes with the LUT sky.
  Missing: volumetric clouds (`volume` of high in the table: until its ray marching is built high draws medium's layers in finer steps; the CB
  and TCU are ray marched already), rain but for the curtain under a CB, drops on the glass and the wet runway's reflections (P8), and
  light shafts. `budgetMs` (1 / 3 / 6 ms of GPU time a frame for those
  features, ค่าประมาณ) is what the meter holds today's sky and clouds against. No level's budget or frame rate has been
  measured on a real GPU or phone, and SwiftShader timings say nothing about one: never pin or quote them.
- Frame meter ("แสดงตัววัดความลื่น", `#chkMeter` in the explore pane and `#chkMeterT` at the bottom of the training pane,
  one setting, `afl-meter`, off by default; off = no query object and no call to WebGL): a bar along the bottom edge of
  the picture with the level, fps (from the mean frame), median and p95 frame ms, script ms, GPU ms of the frame and of
  sky + clouds against the budget, and the canvas size. The camera buttons always move up over it, the pin card and the
  instrument strip too except on a phone on its side with a one-line bar, the touch controls only over a two-line bar, and
  the HUD's localizer scale stays at least 12 px above the camera buttons (`hudLocY`). The bar takes two lines when its
  cells do not fit on one, and drops the size when two are not enough (measured; it goes back only when the width changes). It
  lies under every other overlay. Slower than 60 fps = the mean frame more than 5 % over 1/60 s (the median would hide
  missed vsyncs). Frames over 1 s are not counted.
- GPU time comes from `EXT_disjoint_timer_query_webgl2`, one label a frame in turn (`frame`, `sky`, `clouds`, so a later
  part adds its key to `METER_PARTS` and its mesh). `sky` is two queries in one frame, the tables before the picture and
  the dome inside it, summed, and `clouds` one for the storms' own picture and one for each cloud mesh (at most 24 queries alive); reading the haze and
  the cloud shadows in other surfaces is in `frame` only, and the image-based light's table is not timed. By the browsers' own source (read 2026-12-23, cited in
  `28-quality.js`) only Chrome and Edge on computers report it by default; elsewhere the meter shows frame and script
  time and says so in Thai.
- "วัด 10 วินาที" gives a plain Thai report (smoothness first, then the budget; level, size, GPU name when the browser
  gives it, view or flight) in a read-only box with a copy button; the text stays selectable when the clipboard is
  blocked, and the box does not hold the flight keys. Nothing is sent anywhere. It opens by itself except during a
  flight, where the button reads "ดูรายงาน" (a flight starting under an open report puts it back there); Escape closes it.
  A change of mode, view, training state or camera, pause or time warp, flight, picture size, time of day, visibility,
  cloud, cloud base or weather starts the 10 s again; a hidden tab ends it; it also ends after 30 s of wall time.

## Siting and airfield lights (current)
- Trees (from land-use classes) and generated city buildings know nothing about the airport, so `17-siting.js` drops
  the ones that cannot stand where they fall. The trees that stay are the same trees as before (the random stream is
  used the same way); mapped buildings (OSM footprints) are never dropped. The rules:
  - Obstacle limitation surfaces of ICAO Annex 14 Vol I, Chapter 4 (Tables 4-1 and 4-2, code 4 instrument runway;
    Thailand files no difference, AIP GEN 1.7): approach 2 % then 2.5 % from 60 m before each threshold (the displaced
    THR 21L included), take-off climb 2 % from the end of the 150 m clearway (AIP AD 2.12), transitional 14.3 %, inner
    horizontal 45 m, conical 5 %. The ground is flat, and the strip is taken as wide as the approach inner edge
    (280 m; the declared strips are narrower). Annex 14 has a new Chapter 4 that applies from 21 Nov 2030.
  - Approach light lanes: nothing within 60 m of the centre line along each system (Annex 14, 5.3.4; lengths from
    AIP AD 2.14: 03L 420 m, 21R 900 m, 03R 300 m, 21L 900 m).
  - Clearances: 43.5 m from a taxiway centre line and 40 m from a stand taxilane (Annex 14 Table 3-1, code letter
    E), 7.5 m from an apron (3.13.6), and our own choices: half a crown from a building, a whole crown from a viaduct
    deck or station, one map cell (2.5 m) plus the crown from water. A generated building also goes when its centre
    is in water or on a bank line, when a fifth of its footprint (`WET_MAX`) is on water, when a third of its
    footprint (`ROAD_MAX`) is on a road or railway of the land-use map, or when any of nine points of its outline is
    on a mapped building, under a deck or a station roof, or in a lane. `groundShare` samples the footprint; a sample
    on a cell border (within a micrometre of it) counts half for each side (`SiteIndex.eachClassAt`), so a house gets the
    same answer on either side of a road or a canal. A building beside a road stays, and for roads the centre is
    not asked: the city data puts no centre inside a road cell, only on a cell border.
  - The AD 2.10 obstacles (generic shapes, `OBSTACLE_SIZE`: mast 2.5 m wide on a 6 m base, building 30 × 30 m, all
    estimates; height as published) and a 100 m circle round the DVOR/DME (`DVOR_SIZE.clear`, our choice) are in the
    index too: no generated building or tree there (plan D5).
  - The index (`mappedSite`) holds the stations and the footbridge before anything is placed; `buildCity` does not
    keep it (with every building in it, it is 35 to 55 MB).
  - Measured on 2026-12-23 (medium quality): 7,390 of 9,911 trees and 54,772 of 57,895 generated buildings stay
    (high quality: 16,627 of 24,029 and 89,851 of 94,612). `test/siting.test.mjs` pins these counts. One kept building of the medium
    quality has a twentieth or more of its footprint beyond a road (6 %, beyond a lane that turns under it), and one
    more of the high quality (a quarter, where two lanes meet corner to corner under it). Ground that hangs on by a neck under half a metre wide counts as beyond, and by one
    up to 0.9 m it may, by the slant of the neck (the test reads the ground at points a quarter of a metre apart).
    The wood before THR 03R (OpenStreetMap) stays from about 700 m before the threshold, where it is under the 2 %
    surfaces; single trees on farm land stay from about 490 m.
- Runway and approach lights follow AIP AD 2.14 for what each end has and Annex 14, 5.3 for the layout: threshold
  lights 3 m apart, green toward the approach only (THR 21L is displaced: a one-way green row with wing bars at the
  threshold, red end lights at the pavement end); edge lights 60 m, red before THR 21L, yellow over the last 600 m;
  centre line lights on 03L/21R; touchdown zone lights on 21R with 18 m between the rows; CAT II red side rows in
  line with them and a 150 m crossbar; flashing lights on 21R beyond 300 m and on 21L beyond the pavement.
  Approach lights over pavement are inset: before THR 21L, and over the 60 m pad the runway mesh draws beyond every
  paved end (`RWY_PAD`; the picture's own, the AIP declares no stopway). Beyond it they stand on `alsStands`: one
  cross-arm per group of lights (`alsArms`), 0.9 m high at the end of the pad and rising 1.2 % outward (up to 11 m
  at 900 m before THR 21R, 6.8 m before THR 21L). A flashing light stays lit 40 ms (`SFL_FLASH`) so that no flash
  falls between two frames.
- Taxiway edge lights: AIP AD 2.15 (AIRAC 29 OCT 2026; research round 5, `5a-aip.md`: table B4 has edge lights on
  every taxiway, the JSON block of that section gives them as blue), so `taxiEdgeLights(af)` walks every taxiway
  polyline of `vtbd_af.json`, whatever its tag: a light on each side every 45 m, the stations centred on each line (a
  short connector has a pair in its middle, and the layout is the same whichever way a line was drawn), 0.6 m outside
  the edge of the 23 m `TWY_W` (Annex 14, 5.3.18), square to the run of the line over 25 m (the vector lines have
  jogs). An edge light never stands on pavement: none within `TWY_W / 2` of any taxiway centre line (junctions), on an
  apron or within 3 m of an apron outline (`APRON_EDGE`), so the side of a taxiway that runs along an apron is dark. A
  place that falls on the pavement of one joining taxiway moves to the corner where the two edges meet, if that corner
  is within 3 m of the line's own edge (`TWY_EDGE.out`, the 3 m of 5.3.18; 22 lights stand at such corners). No two lights stand within 7.5 m of each other (`TWY_EDGE.gap`:
  where two lines set a light for the same corner under 7.5 m apart, one stands); 417 lights, at 424 of
  the 942 places, and no bare edge is dark over more than 51 m measured straight across (`test/lights.test.mjs`
  follows every edge a quarter of a metre at a time).
  Round a patch of grass between taxiways the edge has no light over about 100 m at three junctions (no straight
  part of it over 35 m; left as it is).
  One of them stands inside a mapped water outline beside a taxiway (a data overlap, as before). Not drawn: the
  taxiway centre line lights of TWY D, E, F, J, O, R, S and C (south) (the vector lines carry no names; research
  round 5 has them in `tw_names.json`, not yet in the page data) and the intermediate holding position lights along
  TWY C.
- Obstacle lights of the five AD 2.10 obstacles (all > 45 m, all lighted per AIP): Annex 14 6.2 (checked against
  EASA CS-ADR-DSN Issue 6 Q.846, Q.848(c)(d), Table Q-1) medium intensity at the top and a second level at half height
  (≤ 52 m apart); flashing red on the masts, fixed red on the buildings, low intensity at a mast's middle, four corners per building (the type of each is not published: estimates). Category 0.
- Estimates in the lighting: the 30 m spacing of the 420 m simple system on 03L (60 m is also allowed), stand
  heights and their rise, the wing bars at 21L (the AIP column was not read), that the 900 m of the 21L system are
  measured from the displaced threshold (so its first 350 m are inset in the runway), the number of lights in a
  barrette, the 1.5 m between the lights of the 300 m crossbar and the places of the 150 m crossbar lights, the 60 m
  between touchdown zone barrettes, the 0.6 m of edge lights outside the edge (`EDGE_OUT`), the length of a flash
  and the 15 ms between one flashing light and the next, the 45 m between taxiway edge lights, the 3 m kept from an
  apron and the 7.5 m under which two taxiway edge lights count as one. Estimates in the siting: every taxiway is
  taken 23 m wide (AIP AD 2.8 gives 23 to 50 m), and the positions of the three stations carry no recorded source
  (research round 5, `5c-city.md`, has the Red Line station 656 m from the one drawn: to be checked).

## PAPI siting (current)
- AIP AD 2.14 gives MEHT but no PAPI distance, so where the PAPI stand is a trainee's choice in the training setup
  ("ตำแหน่งไฟ PAPI", stored as `afl-papi`; research round 3, `03-airliners/05-airport-geometry.md` §3.5.8, conflicts
  2 and 3, task R3-7). `setPapiSiting(mode)` in `20-flight.js` sets `FIELD.papiSiting`, every `RWY_END[id].papi` and
  `PAPI.s`; the page then calls `field.placePapi()` (each end's housings are a group of their own, built at the
  threshold) and `lights.placePapi()` (rewrites the PAPI entries of the light positions), with no reload.
  - `aip` (default, "ตาม AIP"): the eye at MEHT over the threshold sees the 2°50′ unit at 2°50′ (`PAPI_MEHT_ANG.aip`;
    STAC uses θ − 10′ = 2°50′ too): 424.9 / 384.8 / 373.1 / 376.0 m (03L/21R/03R/21L).
  - `tc` ("มุม 2°48′"): the same solve at M = B − 2′ = 2°48′ (Transport Canada AC 302-009, whose worked example
    reproduces only with 2°48′): 430.1 / 389.6 / 377.7 / 380.6 m. This is the research's conflict 2 (which angle sets
    the distance from MEHT). Research T-D-07 is a separate check (`papi` P-11): the distance fixed at 405 m and the
    lower edge of the on-slope moved from 2°50′ to 2°48′, a 737-800W on the 21R ILS leaves it 738 and 548 m out.
  - `ils` ("ตรงกับ ILS"): D = aim + (H2 − 0.64 m) / tan 3°, H2 = `eyeAboveBeam(AC, 0)` = 1.2135 m, the eye's height
    above the path at its own place when the antenna is on it: 330.8 / 325.0 / 301.7 / 319.2 m, 10.9 to 11.0 m beyond
    the glide-path origin, for the trainer; recomputed at every call. `AC` is empty until the first `setAircraft`
    (plan B3), so `20-flight.js` has no top-level call: `setAircraft` calls `setPapiSiting(FIELD.papiSiting)`, and the
    page's `useType` then places the housings, the lights and the hotspot pin again. This is the eye-to-antenna
    harmonisation of Transport Canada AC 302-009; FAA JO 6850.2B ¶502 puts the PAPI at the distance of the GS virtual
    source ±30 ft (±10 m), adding 300 ft only for height group 4, so for the trainer this siting stands about 11 m
    beyond FAA's placement. The plan C1 cards put the antenna at the eye (H2 = 0), so with them `ils` stands 12.2 m
    short of the glide-path origin (21R 301.8 m), about 2 m short of FAA's −10 m. The experimental airliners (plan
    C7: H2 at 0° pitch from each card's eye and antenna, 0.890 m for the ATR 72-600 to 2.792 m for the A330-300; the
    manufacturers' H2 at the reference attitudes are 0.89 to 2.78 m, the 737's 1.433 m against 1.495 m) put it 4.8 to 41.1 m
    beyond the glide-path origin (21R 318.8 to 355.1 m; `papi` P-14): "matched to the ILS of the aircraft flown"
    for them too, as the setup hint says; their mass and engine rating (the setup's choices, which go through
    `useType` as well) do not move the eye or the antenna, so not the PAPI. Not the published
    configuration (the UI says so); on 03R it matches the synthetic RNP path. It is solved in the vertical plane along
    the track, so over the threshold an eye on its path sees the 2°50′ unit 6.7′ to 7.3′ above its setting and the
    3°10′ unit 11.9′ to 12.4′ below (21R: 6.7′ and 12.4′; 10′ and 10′ far out), still 2 white.
- Measured on calm autolands of the trainer, seed 5 (plan D2's card): fewer than 2 white from
  709 / 661 / 1,273 / 917 m out (21R/21L/03L/03R) with `aip` and from 788 / 735 / 1,360 / 994 m with `tc` (the MEHT geometry,
  not the flight), and with `ils` 2 white from 2 NM to every threshold and over it, the
  antenna at most 0.09 m under the beam on the way and 0.02–0.03 m under it over the threshold. `papi` P-06 pins for `ils` 2
  white at 2 NM, never fewer than 2 (`drop` null) and 2 white over the threshold on every end; `gpsag` holds the antenna to
  the beam. The live hint
  "บน ILS ช่วงท้าย PAPI แสดงต่ำได้ ให้ยึด ILS" shows only when the siting is not `ils`; farther from the PAPI than the
  visibility (`papiDist`) the text says it cannot be seen yet and the drawn lights are grey.

## Controls (current)
- Keyboard (physical keys, `KeyboardEvent.code`, so a Thai layout works; map in `src/18-keys.js`): W/S or ↑/↓
  pitch, A/D or ←/→ roll, Q/E rudder, = / - (or PageUp/PageDown, Numpad 9/3) throttle, [ / ] (or
  Home/End, Numpad 7/1) trim nose down/up in DIRECT, B brake, F / V flaps one detent out / in, G gear, C camera, T take control, P pause and go on, R restart; in the cockpit J/L/I/K turn the head while held,
  O looks ahead, U at the panel and back, H switches the HUD, N the landing light. No Ctrl, Meta or Alt in the map: pressing one releases every held flight key
  and keys pressed with one are ignored. Ctrl (the old throttle-down key) with W made Ctrl+W, which closes the
  Chrome tab before the page can block it (research round 1 §11.4.5). On macOS, Cmd's keyup also releases held keys
  (the browser sends no keyup for a key released while Cmd is down). All but the held flight and head keys act once per press (key repeat
  ignored); while flying, bound keys and Space (which has no job; in a replay too) do not scroll the page; a control clicked with the mouse gives
  the focus up, so Space and Enter cannot press it again, and one reached by Tab still answers to them; held keys are released when the window loses focus or
  the tab is hidden. Hiding the tab during a training flight also pauses it (warp 0, touch controls released). Every pause shows
  "หยุดชั่วคราว — กด P เพื่อบินต่อ" (touch: "หยุดชั่วคราว — แตะข้อความนี้เพื่อบินต่อ"; a tap on the
  message resumes, as the button พัก/บินต่อ on the picture does; it sits above the instrument strip) until the flight runs again or
  ends (another message may replace it for its 2.6 s, then it comes back), and never resumes by itself. A pause goes on at the speed
  it had (`app.train.warpRun`); a new flight starts at ×1. Escape closes an open place card, else leaves full screen (not from a box, slider or list, which keep it); `setFs`
  makes the tabs and the panel `inert` while it is on, and a result or the end of a replay turns it off. The key list is one
  text (`#keyHelp`), copied into the flight pane. Keys ramp
  linearly with frame time and self-centre (`src/25-input.js`, research round 1
  §11.4.2): pitch 0.5/s up and 2.5/s back, roll 1.0/3.0, rudder 1.0/2.0, faster when the opposite key undoes a
  deflection; Shift held halves the rate and the travel (fine mode); a key pressed and released between two frames
  still counts for one frame.
- Camera at the start (`startCam`): a flight by hand, circuits included, starts in the cockpit, where the HUD's circles are (owner's choice,
  2026-12-24), one on the Autopilot and the setup's picture behind the aircraft; then the camera the viewer picked (`pickCam`: button, C, pad) in this visit, for a hand
  flight only one picked in a hand flight or its setup; the orbit camera is no pick. Taking over from the Autopilot keeps the camera; the message says where
  the circles are. Where the pink circle is not whole in the picture (a phone upright, full screen, in a crosswind) the HUD draws a pink arrow at the edge (`cueEdge`).
- Gamepad (W3C Gamepad API, read once per frame in `readInputs`, the lowest-index standard pad; only the "standard"
  mapping drives the aircraft, other devices wait for a binding page): left stick roll and pitch (scaled radial dead
  zone 0.08, expo 0.5), triggers rudder (right − left), right stick up/down throttle rate 0.5/s, bumpers brakes,
  A/✕ take control, B/○ camera (also between flights, like C), Start pause. Browsers list no pad until a button is
  pressed. A pad lost while it flies the aircraft pauses the flight. D-pad down/up trims nose up/down,
  right/left moves the flaps out/in, Y the gear; the right stick held sideways looks aside, R3 looks ahead, L3 at the panel. Split brakes are read but wait for the model.
- Mouse in the cockpit: a drag turns the head, the wheel zooms, a double click looks ahead. A click on a lever steps it, a drag moves flaps, gear or throttle,
  and the trim runs while it is pressed (DIRECT). Touch: one finger looks, two zoom, a double tap looks ahead, and levers have a wider edge for a finger. Every camera
  has buttons for flaps and gear on the picture (`#levers`); the cockpit has buttons for its looks, HUD and lights (`#looks`), upper left from a window of 1260 × 600 px up, else in a row over the camera buttons.
- Keyboard, pad and touch stick share an axis (`InputAxis` in `src/25-input.js`, research §11.5.4): the source that
  moved last controls it. A key counts as moving only when it goes down (its ramp and self-centring do not), a finger
  when it touches or moves the stick, a stick when it leaves the centre or moves by more than 0.02. Switching never
  makes the value jump: keys continue from the current value, and the output runs to a stick's value at the axis's
  return rate (pitch 2.5/s, roll 3/s, rudder 2/s) before following it.
- Touch: virtual stick, throttle rail, brake button; in DIRECT also hold-to-trim buttons ▲ เงย / ▼ ก้ม around the trim
  readout (`#trm`, shown on every device; ▲ = elevator trimmed nose up; compact in a portrait window and in one 720 px high or less; one that is
  both also drops the circuit map above the throttle rail). In a stacked window 480 px high
  or less (a phone on its side) a finger that moves up or down on the training picture pans the page (`touch-action: pan-y`, not with the orbit camera,
  in full screen or in the cockpit view, where it turns the head; `.ctl` stays `none`), and 44 px of the page stay in sight.
- Phone tilt (option "บังคับด้วยการเอียงโทรศัพท์" in the training setup, shown on touch devices in a secure context;
  `TiltStick` in `src/25-input.js`; not in the research report: geometry from the W3C DeviceOrientation Event spec,
  numbers are estimates sourced in the file): replaces the touch stick for roll and pitch, as source 3 of `InputAxis`.
  The pose when a flight starts, when control is taken over, or when the circle (now an indicator) is held still for
  0.6 s becomes the centre, in the screen frame of that moment; a display rotation later does not change the mapping.
  Screen angle: `window.orientation` first, then `screen.orientation.angle`, never the viewport's shape (tablets can
  be landscape-natural); gravity picks the sign, and the other quarter turn only for `screen.orientation` and a phone
  held up like a wheel across the browser's axis (`window.orientation` is never overruled). Grip from how far the
  screen is raised (`tiltGrip`, wheelFrom 40°): 40°–140° 'wheel' (turn about the screen's normal is roll; its roll is
  floored within 20° of flat or face-down, past full pitch travel), near flat 'tray' (tilt about the up axis is roll),
  screen down overhead 'under' (as the tray; pitch runs on through face-down). The edge that goes down is the bank side; the top edge
  toward the player is pull. Full deflection at 30° roll / 20° pitch, dead zone 2°, expo 0.3, smoothing 0.06 s.
  Chrome sends no event while the phone is still, so the last reading is kept (no stale cut-off); a hidden page drops
  the reading and keeps the centre. A screen wake lock is held in every running flight and replay (`awake`), tilt or not. iOS asks permission from the tap
  (Safari remembers a refusal until it is closed); a frame whose Permissions Policy blocks the sensors, or no reading
  within 2 s, turns the option off with a Thai message. Whether the claude.ai artifact viewer allows the sensors has
  not been checked on a phone (it is a cross-origin frame and offers no device-motion capability, so probably not).
- Stall-warning horn (Web Audio, starts after the first click or key press in the training mode, never in explore;
  silent when paused, outside a flight or with the tab hidden; the audio context is suspended after 2 s outside a
  running flight, a paused one included; continuous on slow frames, and fades out by itself 2.5 frame intervals
  (0.25–1 s) after frames stop); checkbox `#chkHorn` in the flight pane turns it off (saved per viewer; flight keys
  still work while it has focus); no key.

## Cockpit (current)
- Plan G3 and the flap lever of G5. **Levers** (`23-levers.js`; `AC.levers`, not enumerable, from the card's `controls.flap_lever` and `gear.retract`):

  | | detents | flaps, full travel | gear |
  |---|---|---|---|
  | trainer | UP, T/O, LDG | 6 s | 6 s |
  | C172S, C172R | 0, 10, 20, 30 | 9 s | fixed |
  | DA40s | UP, T/O, LDG | 8 s | fixed |
  | DA42s | UP, APP, LDG | 9 s | 8 s |
  | ATR 72-600 | 0, 15, 30 | 16 s | 10 s |
  | 737-800 | UP, 1, 2, 5, 10, 15, 25, 30, 40 | 22 s | 14 s |
  | A320 family; A330 | 0, 1, 2, 3, FULL | 33–34 s; 41 s | 15.6 s; 16 s |

  Times are estimates (ค่าประมาณ) but for the A320's gear (DLR, elib 214681). VFE, VLO and VLE are the cards'. `Flight.setFlap`, `flapStep`, `setGear` and `toggleGear`
  return `{ ok, th }`. They are refused while the Autopilot flies and after the flight, the gear also where it is fixed; on the ground it does not come up (squat switch). A speed over a limit is told, not prevented:
  a warning from ½ kt over, an event `over` in the debrief after 1 s (`watchLimits`; not scored; none for the flaps a circuit moves under the autothrottle). `Flight.config()` has positions and warnings (gear up below
  500 ft or with landing flaps, `vfe`, `vlo`, `vle`).
- Gear that is not down and locked (position under 0.98) carries nothing: the aircraft comes down on its belly (`gear.belly`), a crash with the cause `gear`: not out, raised too soon or still on its way.
- Once the pilot has the flap lever the autothrottle holds the speed of the detent (`levHold`: at least 10 kt over the stall warning, always 5 kt under VFE) and comes to Vapp with the landing flaps. The Autopilot
  takes over only with gear and landing flaps out (`apRefused` says why not).
- **Start** (`#segStart`): a flight starts configured for landing, bit for bit as before plan G3, unless the pilot picks ตั้งเอง (`Flight({ config: 'clean' })`): trimmed on the
  3° path, gear up, flaps at the lever's `start` (UP; 737 5, Airbus 2, ATR 15) or the next one that idle can hold, flown by hand. `cleanRefused(dist, circuit, { imc })` says why not. Least distance (`LEV_CLEAN_MIN`, estimates by the lever robot): 2 NM with a fixed gear, 3 NM for the trainer, the DA42s and the ATR,
  4 NM for the jets; in IMC (1,000 ft gate) 4 NM, and no jets. The choice is not stored.
- **Screens:** `panelState` reads the flight, the drawers (`pkPanel`) draw it. Speeds are the HUD's unit, headings °M, altitude MSL on QNH; the LOC and G/S are flagged outside
  their ICAO Annex 10 coverage. Engine, fuel and temperature figures are estimates from the throttle, with a lag, until plan F3 (`PN_NOTE_TH`, in `#cabHelp` and `#cabEst`);
  the published ends of the scales are cited in `PN_ENG`. No maker's name on a screen (`panel` fails on it). The ATR's marks for what the real one lacks (autothrottle, autoland) are boxed SIM; its display colours are our estimate.
- **Mode line** (`S.modes`): in a go-around (`Flight.leaving`) SRS and GA TRK (Airbus), TO/GA (Boeing) or GA (others; ATR ค่าประมาณ), and the pitch bar asks for no lower nose than the pilot
  holds from Vapp − 5 kt up; until `leaving` is set (4 to 8 s after the pull) they still show the approach. In a landing by hand G/S stays lit under 15 m of wheel height
  (estimate) after its pointer has gone. RETARD (Airbus THR IDLE) stands from where the throttle closes, ROLLOUT only while the Autopilot or ASSIST steers.
- **Model files** stay as they are (the tests check their SHA-256). A row of `COCKPITS` says which triangles are a screen or a lever; `buildCockpit` cuts them out at load. A part whose
  count of triangles differs stays a picture, with one warning, and fails `cockpit`. Covers hide what some files let into the cabin (struts, wheel roots): check both again with a new
  model file. Parts with `inside: true` are drawn in the cockpit view only (covers that would show through the skin; `cockpit` sends rays through the slits they close), with `outside: true` in the others (the back of the pilot's seat). Lever travels are estimates, but for the 172's flap lever (POH section 7). `round: true` cuts a round dial out of a square face. At most two screens are drawn again in a frame (at first all), each at its own rate.
- The A321ceo, A321neo and A330-300 have no model: in the cockpit view they borrow the A320ceo's flight deck (`COCKPIT_GUESTS`, `CAB_GUEST`) with their own values.
- **Looking round** (`LookAround`): ahead again at a new flight, type or cockpit; each row has its own looks (`home` มองตรงไป; `levers`, on the ATR, 737 and A320 also `gear` คันล้อ, show their lever free)
  and in `look.tall` one of the pilot's own PFD for an upright phone. The near plane goes from 0.12 m to 0.05 m as the head turns, or posts and sills are cut open. The HUD fades as the head turns away (`hudFade`); H switches it off
  (in a flight and on its result; never stored) and the strip then shows speed, V/S and heading too. The small ILS display is not drawn over a working cockpit. The strip takes no pointer in the cockpit view (it lay, unseen, over levers). On an upright
  phone turned to the panel the lever buttons stand 50 px from the top, and each `look.tall.panel` starts its PFD below them (`cockpit` reads the place from the template).
- **Light** (`32-cabin.js`): sky, sun off the walls and the glow of the screens through the real windows, worked out after load in slices of about 5 ms; only the cockpit's materials read it,
  and only while the camera is inside. A new cockpit material needs `model.cabin.light(mat)`. At night there are a panel light (`afl-cab`), a soft floor lamp
  and a landing light, which leaves the cabin dark in the cockpit view; at dusk the lamps shine more (`uCabEmit`). Set by eye (ค่าประมาณ): `CABIN_LOOK`
  (tones, lamps, the displays' glass) and `MODEL_GLOW`.
- **Replay** moves screens, levers, mode line and stick from the Recorder's samples (`panelReplay`) and sums the fuel from them (`pnBurnt`). Not recorded: gusts, load factor, flight director, brake temperature, the landing light's switch.
- The live criteria (`gateRows`) wait in grey in a go-around; the strip's speed is green within 10 kt of the HUD's SPD while the flaps are short of landing.
- Known gaps: a clean start of a C172 from 2 NM in a 5 to 10 kt tail wind can fail the 500 ft gate, and an A321's from 4 NM can pass 1,000 fpm just under 1,000 ft; 737 flaps 30 and Airbus CONF 3 are no landing configuration and the lever has no 1+F; between UP and landing the stall and the speeds come from one lift
  increment and are too high (up to 27 kt over the card tables); the gear gives no pitching moment; no speed brake lever; every other knob, the overhead panel
  and the radios are pictures; no reflection or tint in the windows.

## Research reports (docs/research/)
- The owner's 5-round research program lives in `docs/research/`: `01-flight-physics.md`, `02-light-aircraft.md`,
  `03-airliners.md`, `04-weather.md`, `05-airport-city.md` (each file appears when its round's pull request is
  merged). Each report cites its sources with licences, marks
  estimates (ค่าประมาณ), gives test cases with expected values, and ends with "สิ่งที่ Claude Code ควรทำ".
- Round 1 is split: the summary and prioritised task list are in `01-flight-physics.md`; the 12 topic files,
  the parameter schema (`schema.md`), the merged JSON (`params-trainer.json`) and the computation scripts are in
  `01-flight-physics/`. Parameters use the leaf format `{v, u, scope, src, conf, est, note}`; scopes `aircraft`,
  `engine`, `propeller`, `gear` are per aircraft type (rounds 2–3 fill them), `environment` and `sim` are shared.
- Round 2 (light aircraft and trainers) is split the same way in `02-light-aircraft/`. `schema-ext.md` adds
  per-type cards keyed by type id (`c172s`, `da40ng`, `da42ng`, `pc9m`, `t6a`, ...) with `_inherits` for variants,
  shared with round 3. `params-light.json` is merged by `scripts/lm_merge.mjs`; `scripts/lm_lib.mjs` `loadType(id)`
  resolves a card, and `scripts/lm_card.mjs` `buildAC(card)` / `applyAC(M, ac)` load it into the current sim for tests.
  The card owns `speeds.VREF_kt` / `VAPP_kt`; handling (08) and procedures (09) quote it. Of its task list, items 1–12
  (9 is `tools/watch`), 15 (points 1–5), 16, 17 and 23 are done and 19 is checked; 7a and 19a are open. After editing any JSON block,
  `node docs/research/02-light-aircraft/scripts/lm_merge.mjs --coverage --dry --strict` must report 0 warnings
  (`--strict` exits 1 on any warning, and on a card with round-1 per-type paths neither filled nor in `_na`); then run
  it without `--dry` to rewrite `params-light.json` and commit it (CI checks that the file is up to date).
- Research CI: `.github/workflows/research.yml` runs `node docs/research/02-light-aircraft/scripts/lm_ci.mjs` on
  changes to `docs/research/**` (lm_merge --strict, params-light.json up to date, lm_selftest, ls_tests, lh_tests,
  lo_tests; fails if a run changes a file in the repo). The scripts that fly
  cards run against the simulator commit pinned in `02-light-aircraft/scripts/sim-snapshot.json` (src/,
  test/harness.mjs and, when the pinned commit has it, data/aircraft/ extracted to a temp folder through
  `AIRFIELDLAB_ROOT`; from plan B3 on the harness needs the card beside it), so a physics PR does not move them;
  results go to `$LM_OUT_DIR`, never into the repo. `lm_ci.mjs --root .` runs the same checks on the working tree;
  its selftest fails there on T-LM-01 and T-LM-24, which want `AC` to be round 1's trainer (plan D2), and on T-LM-32's copy of the
  old score (plan D3; 127 of 130 pass), and `lo_tests` on T-LO-20, which records the old gate, until the pin moves; the pinned run (what CI does) passes. With `--root .` every card flown through
  `applyAC` also keeps the loaded trainer's `AC.thrClose` 5 s (touchdown 2–4 m, stop 6–9 m longer on the C172S and
  PC-9 M): set `M.AC.thrClose = 2.5` for them when the pin moves.
  After a physics change, re-pin the commit and move the expected values in one PR (`lm_selftest` T-LM-32 checks
  that the scripts' copies of `stallBlend` and `Evaluator.score` still match the pinned sim). The plan C1 cards are not
  pinned: a research PR that changes `params-light.json`, a reference row of a topic file or `lm_lib.mjs`,
  `lm_card.mjs` or `lm_inertia.mjs` also runs `node tools/aircraft/build_cards.mjs` and commits the cards it rewrites;
  `research.yml` does not run `--check`, but `pages.yml` runs `test/cards.test.mjs` on every pull request into `main`.
- Round 3 (airliners: ATR 72-600, 737-800, A320/A321 ceo and neo, A330-300) follows the same split:
  `03-airliners.md` holds the summary, conflicts and the task list; `03-airliners/` holds 10 topic files, one
  merged parameter file per type (`params-<type>.json`, plus `params-common-airliner.json`), the per-type
  summary `schema.md`, the round-1 schema extension `schema-ext.md` (new categories airframe, speeds, performance,
  propulsion, controls, afcs, ops; `_inherits` for neo and A321 variants) and the scripts in `scripts/`
  (`r3_merge.mjs` rebuilds the JSON from the topic files, `r3_schema.mjs` rebuilds `schema.md`).
  Round 3 keeps scope by meaning and gives airliner speeds as mass tables or rules, unlike round 2's card rules,
  so do not run round 2's `lm_merge --strict` on round 3's `params-*.json`. Plan C4 turns them into the airliner
  cards with `tools/aircraft/build_airliners.mjs` (through `build_cards.mjs`); `r3_merge.mjs --dry --coverage` may be
  run read-only to compare its gaps with the cards' `_na` and `_deferred`.
- Read the relevant report before changing physics, input or data. Physics changes
  follow the approved development plan and go through a pull request (below).

## Next phase (owner's request): control feel and flight-physics realism
The approved development plan (its item codes, E5 or M2, are used here and in the code) orders this work; it is not in the
repository, so ask the owner for it. The task list at the end of `docs/research/01-flight-physics.md` refines most of the
list below, and the research reports cite it by number. Each item gets a Node test before tuning by feel in the browser:
1. Input: differential brakes, sensitivity settings (key ramps, gamepad, trim, flap and gear levers are done).
2. Propeller/engine: thrust from power and advance ratio with an efficiency curve, turbine spool-up lag,
   torque, P-factor and slipstream yaw/roll.
3. Control effectiveness with dynamic pressure and slipstream; trim and stick-force model.
4. Configuration changes: lift, drag and pitching moment of each detent and of the gear (travel times and speed limits are done).
5. Stall behaviour: wing drop and departure; buffet cue.
6. Ground handling: speed-limited nosewheel steering, better tyre model, wet runway.
7. Validation against reference trainer numbers: stall speeds, best-rate climb, glide ratio, takeoff and landing
   distances, and the linearised modes (short period, phugoid, Dutch roll, spiral).

## Data provenance (data/)
- Runways, lights, navaids: AIP Thailand AD 2 VTBD, AIRAC 29 OCT 2026 (AMDT 11/26, https://aip.caat.or.th). The values
  are unchanged since AIRAC 14 MAY 2026 and in the 26 NOV and 24 DEC 2026 cycles (research round 5 §1 and 5D, and
  `tools/watch`). **Due 21 JAN 2027** (AMDT 01/27, published, not yet in force): surveyed threshold coordinates (03R
  moves 8.9 m, the others ≤ 1.5 m), threshold and TDZ elevations, geoid undulation and slopes; move `RWY_DATA`, the
  current fixture and the cycle texts to it from `test/fixtures/aip_vtbd_2027-01-21.json` on that date (`watch.mjs due`
  says when; its `switch` lists the steps and the tests that move). By those coordinates 03R/21L is 3,508.6 m long against
  the declared 3,500 m, so the owner first chooses which of the two is drawn. Check again before AIRAC 18 FEB 2027 with
  `node tools/watch/watch.mjs aip`, and record each SUP and AIC read in `tools/watch/reviewed.json`.
  `test/fixtures/aip_vtbd_current.json` holds the published values (numbers only, © CAAT): `test/aip.test.mjs` checks
  `RWY_DATA` against it, and `test/licenses.test.mjs` (T-K05) checks that the footer, the source comment of
  `src/15-geo.js` and this line cite its cycle. For a new cycle, update the fixture first.
- Taxiways, aprons, buildings, water, golf course, land use: OpenStreetMap map renders captured and vectorised,
  mostly by the scripts in `tools/` (the source captures and a few steps are not included, see the "made by" column
  of `data/LICENSE-DATA.md`; regenerate only if the layout must change).
- AD 2.10 obstacles and DVOR/DME BKK: AIP coordinates written as DMS in `src/15-geo.js` (values in the fixture's
  `obstacles_ad2_10` and `navaids`); the DME antenna 13.9 m above ground (elevation 16.58 m in the 2021
  issue less the field's) and the station declination (`MAGVAR`; AD 2.19 and ENR 4.1 give none) are estimates, so the radial shown
  is one too (1–2° from the AIP's own).
- `city.json`: base64 records, generated buildings (9 bytes each) and street lights (5 bytes each); the artifact
  host refuses `.bin`, so binary data travels inside JSON.
- `aircraft/trainer.json` (plan B3): the fictional trainer's parameters, written from the `AC` numbers `src/20-flight.js`
  held before, in the form of the round 2 trainer card; since plan D2 the polar, stall angles, power, idle and VS0 are round
  2's trainer_r2 (`LP2`, `LP16`, `LP19`, `LP27`); plan G3 added the T/O detent, `controls.flap_lever`, `gear.retract`, VS1 and VMO (`AL:G3`). Every value is an estimate of the project with its sources in
  `_meta.sources` (`R1:V19` the old `AC`, `LM0` the few assumptions round 2's fixture added: length, flap angle, MTOW,
  engine position); the repo's own data under MIT (`data/LICENSE-DATA.md`, its own table), no OpenStreetMap data, so
  it adds no footer credit. `_meta` carries `source` and `license`. A card in `data/aircraft/` resolves its `src`
  codes through `_meta.sources`, not through round 2's `lm_lib.validate`, which warns seven times on the trainer by
  design (the `_meta.note` says so): `training_mass` stays the fixture's plain number, not D3's
  `{kg, empty_kg, crew_kg, fuel_kg}` (no source to split it), and `R3:D3`, `AL:A5`, `AL:D1` and `AL:D2` are not R2-03 code forms.
- The six light-aircraft cards `aircraft/<id>.json` (plan C1): generated by
  `tools/aircraft/build_cards.mjs` from the round 2 cards in `docs/research/02-light-aircraft/params-light.json` (48
  copied paths: what `acFromCard` reads, the speed table `speeds.ias_cas`, the flap detents, and the identity, MTOW,
  length and gear layout, which the selector text and round 2's helpers use; then the generated stall-warning angles,
  `gear.legacy` where the research card has none, the antenna at the eye, `controls.actuators`, `controls.flap_lever` and, on the DA42s, `gear.retract`, and the Thai `thai_fleet` leaf of civil
  schools and clubs). Each value names its sources and confidence; estimates say ค่าประมาณ. The repository's own
  compilation under MIT, manufacturer, authority and register figures used as cited numbers only; no OpenStreetMap
  data, so no footer credit. On the two C172 cards the eye point, gear stations, track and spring rates and the flap
  drag and pitch increments (`aero.flaps.detents` dCD0/dCm0, which `aero.legacy` carries as CDflap/Cmflap) are numbers
  read from the JSBSim `c172r` model (LB3, cited, no file or text copied; plan C1 R1). No FlightGear number and no
  LB19 code reaches a card. `belly_m` in `gear.retract` (`BELLY` in both generators) is measured on the repo's own 3D models: measure it again when a model changes (`levers`). The DA40 wheel
  stations and eye x are worked from the AFM wheelbase and seat station (the generator and the cards' notes say how).
- `models/trainer.json`: the fictional trainer's 3D model, made in Blender by a script of the project that is not in this
  repository, sized from `aircraft/trainer.json`; original shape, no maker's mark, MIT. Shapes the card does not give are
  estimates. Its paint is an unofficial Royal Thai Air Force trainer scheme (national roundel and flag; keep unit badges,
  royal emblems and real serial numbers off it), see `data/LICENSE-DATA.md`. A `.glb` is not a type the artifact host
  takes, so the binary travels as base64 inside JSON. A change to the card's span, length, wing area, eye, antenna, engine
  or wheel points needs a new model (`test/model.test.mjs` says so).
- `models/c172s.json`: the 172's 3D model, made the same way from `aircraft/c172s.json` and shown for the R too (its card is
  7.5 cm longer and names a propeller an inch smaller; its span, wing area and points are the same). Where the card and the real aeroplane differ
  (track 2.18 m against 2.55 m) the model follows the card. Paint: the air force's T-41D scheme as seen in photographs, at the
  owner's request of 2026-12-24; invented numbers, the same limits as the trainer's, and the page's own text stays neutral.
  `test/model-c172s.test.mjs` says when a card change needs a new model.
- `models/da42ng.json`: the DA42 NG's 3D model, made the same way from `aircraft/da42ng.json`, with the shape measured on
  the flight manual's drawing and on photographs. Two points of the card do not fit that shape, so the model departs from
  them: at the card's engine point (0.15 m below the CG) the manual's 1.87 m propeller would reach the ground, so the hubs
  stand where the drawing has them (0.115 m above it); and the card's eye is above the real canopy, so the datum stays on
  the card and the seat is brought to it in the cockpit view only. Paint: the air force's scheme for the type as seen in
  photographs, at the owner's request of 2026-12-24; roundel, flag, stripes and an invented number only, never a unit badge or a
  royal emblem, and the page's own text stays neutral. `test/model-da42.test.mjs` says when a card change needs a new model.
- `models/da42_tae125.json`: the 3D model of the DA42 with the TAE 125 engines, from `aircraft/da42_tae125.json`: the NG
  model's airframe with this version's engine cowls, air inlets, exhausts, 1.87 m propellers and instrument panel, and
  wider plates on the main legs. The panel follows the drawing in this version's flight manual, the cowls photographs of
  the air force's own aircraft (estimates). It departs from the card at the same two points as the NG's. Paint: the air
  force's first, white and blue scheme for this version, under the same limits as the NG's; the number and the serial are
  invented. The NG keeps the later scheme, so the two are told apart at a glance. Same test file.
- `models/da40.json`: the 3D model of the DA40 180 and the DA40 D, also made by a Blender script outside this repository,
  from `aircraft/da40_180.json` and measurements on two flight manuals' drawings and photographs (estimates; named in
  `data/LICENSE-DATA.md`). Its paint is an unofficial Royal Thai Air Force DA40 NG scheme under the same limits as the
  trainer's. Two card values the model does not follow or draw: the propeller hub (0.05 m under the CG in
  `propulsion.layout`, where the blades would strike the ground; the model's stands 0.27 m above the CG) and the
  glide-slope antenna point, which lies at the pilot's eye.
- `models/atr72_600.json`: the ATR 72-600's 3D model, made the same way from `aircraft/atr72_600.json`, with the shape measured
  on the maker's three-view of the same airframe and on photographs. Three points of the card (estimates) do not fit that shape:
  at the engine point (0.30 m above the CG) the 3.93 m propeller would reach the ground with the struts in, so the hubs stand
  where the drawing has them (1.52 m above the CG, 2.56 m ahead of it); the card's eye is 0.83 m ahead of the seat, inside the
  nose under the foot of the windscreen, so the seat is brought to it in the cockpit view only; and the glide-slope antenna point
  is 0.7 m ahead of the nose. The model keeps the last two as datum points. Paint: the air force's scheme for the type as seen in photographs, at the owner's request of
  2026-12-24; roundel, flag, stripes, service title and an invented number only, never a unit badge or a royal emblem, and the
  page's own text stays neutral. `test/model-atr72.test.mjs` says when a card change needs a new model.
- `models/a320ceo.json`, `models/a320neo.json`: the 3D models of the A320 with CFM56 engines and fences and of the A320neo with
  LEAP engines and sharklets, made the same way from their cards, with the shape measured on the maker's airport planning manual
  (numbers only; estimates elsewhere). Where the cards do not fit that shape the models depart from them: the engines hang where
  the drawing has them, a third of a metre above the cards' engine point and half a metre behind it; the cards' eye lies at the roof, so the seat is brought
  to it in the cockpit view only; and the neo spans 35.80 m over its sharklets while the card keeps 34.10 m as the reference span.
  Paint: the air force's scheme for its A319 and A320 as seen in photographs, at the owner's request of 2026-12-24. Both
  combinations are invented: it has no A320neo, and its A320s have sharklets (the fences are its A319's). Service name, roundel, flag and invented numbers only, never a unit badge or a royal
  emblem, and the page's own text stays neutral. `test/model-a320.test.mjs` says when a card change needs a new model.
- `models/b738.json`: the 737-800's 3D model (with blended winglets), also made by a Blender script outside this repository, from
  `aircraft/b737_800.json`, the published dimensions of the maker's airport planning document and measurements on drawings and photographs
  (named in `data/LICENSE-DATA.md`). Span, length, eye, antenna, wheels and engine line are the card's, and 25 % of the published
  mean chord (3.96 m) falls on the card's CG; the wing's area without the inner trailing edge extension comes to 122 m² against the card's 124.6 m². The
  card's eye is 0.16 m below the eye of the seated pilot, so the seat is brought to it in the cockpit view only. The slats'
  timing, the leg's working and the flight deck are estimates. Paint: the scheme of the air force's 737-800s as seen in photographs, at the owner's request of
  2026-12-24, under the same limits as the trainer's: an invented number, never a unit badge, a royal emblem or a royal
  cypher, and the page's own text stays neutral. `test/model-b738.test.mjs` says when a card change needs a new model.
- Licences: `vtbd_af.json`, `land_in.png`, `land_out.png` and `city.json` are derived from OpenStreetMap and
  available under the ODbL 1.0 (`data/LICENSE-DATA.md`, which `node build.mjs` copies into `dist/` with them).
  Both JSON files carry top-level `source` and `license` fields (added on 2026-11-26; `tools/assemble.py` writes
  them into `vtbd_af.json`, the packer of `city.json` is not kept), so `legacy_data_without_fields` in the policy is
  empty. The code (every script, those in `docs/research/` included) and the repo's own text are under MIT
  (`LICENSE`, the owner's choice on 2026-11-25); the files in `data/` follow `data/LICENSE-DATA.md`, data files and
  quoted material in `docs/research/` that state their own licence (ODbL, CC BY 4.0, Copernicus) keep it, and AIP
  values are used as numbers with CAAT cited.

## Working in the cloud (Claude Code on the web)
- The owner works from the cloud so their computer can stay off. The GitHub Pages site shows `main`; a pull request
  is tried on its own claude.ai preview (below). `.github/workflows/pages.yml` runs all tests and the build for pull
  requests into `main` (a check on the PR, nothing deployed; that build, of the PR merged into `main`, is kept as
  the Actions artifact `dist-pr-<n>` for 14 days) and for every push to `main`, which then deploys. The job stops
  after 15 min. One-time setup in the repo: Settings → Pages → Source: GitHub Actions.
- Work on a branch and open a pull request for anything that changes the flight model, so the owner can try it
  before merging.

### Preview each pull request
Pages deploys only `main`, so the owner tries a pull request on a private claude.ai artifact of its own build.
1. On the PR's branch (merge `main` in first if it is behind), `node build.mjs --preview <PR number>`. It writes
   `dist-preview/pr-<n>/`: the page with "พรีวิว PR #n" in its title and a badge beside the brand, nothing else
   changed (`test/page.test.mjs`), and every file under `data/`. It prints the `files` map for step 2.
2. Publish `dist-preview/pr-<n>/index.html` with the Artifact tool, with that `files` map and
   `capabilities: {downloads: true}` (the PNG button), as a new private artifact. A folder per PR gives each preview
   its own file path, so one conversation never redeploys another PR's preview or the live slug (f3207a70…).
3. Put the link, the commit it was built from and what to try under "ลองก่อน merge" at the top of the PR body
   (`.github/pull_request_template.md`). After a push that changes the page or its data, build again and publish to
   the same artifact (same file path in the same conversation, or its URL as `url` in a later one).

## Publishing
- Live as a claude.ai artifact (multi-file: index.html + every file in `data/` at its path, now 28 files: the four
  OSM data files `vtbd_af.json`, `land_in.png`, `land_out.png`, `city.json`, `aircraft/trainer.json` (plan B3: the page
  does not start without it), the six light-aircraft cards (a missing one only disables its entry), the seven airliner
  cards (loaded only once รุ่นทดลอง is on), the 3D models `models/trainer.json` (a missing one keeps the drawn trainer), `models/c172s.json`, `models/da42ng.json`,
  `models/da42_tae125.json`, `models/da40.json`, `models/atr72_600.json`, `models/a320ceo.json`, `models/a320neo.json` and `models/b738.json` (a missing one keeps the generic picture), and `LICENSE-DATA.md`), title "Airfield Lab ดอนเมือง VTBD", slug f3207a70-5bd7-43d8-a606-a2b9b946413a, `downloads`
  capability declared for the PNG snapshot button.
- The earlier fictional-airfield prototype is a separate artifact (827d3f8b-1c74-4a51-b9e5-6ef7ea33b59c).
- Pull request previews are separate private artifacts titled "พรีวิว PR #n · Airfield Lab ดอนเมือง VTBD". The live
  artifact is always republished from a plain `node build.mjs` (`dist/`), never from `dist-preview/`.
