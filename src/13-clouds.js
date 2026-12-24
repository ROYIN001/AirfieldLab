// ───────────────────────── Clouds of a weather state as plain data: layers, Cb and TCU cells, lightning (pure) ─────────
// Plan P7 (research R4-11, docs/research/04-weather.md §2.5, §5.2, §7.2, §7.6, §8.2). No DOM, no three.js. This file stands
// before 15-geo.js, 19-weather.js and 20-flight.js, so their names (RUNWAYS, wxGroup, Wind …) are used inside functions only.
// Picture only: nothing here reaches the flight. A number with no source is an estimate of ours (ค่าประมาณ).
//
// Sources:
//   [CA]  WMO-No. 407, International Cloud Atlas, vol. I, 1975, https://cloudatlas.wmo.int/docs/wmo_407_en-v1.pdf: levels
//         II.2.1.2 (tropics: low to 2 km = 6,500 ft, middle 2–8 km, high 6–18 km); vertical extent II.5.2.4 Ac (a sheet) under
//         500 m, .7 Sc 500–1,000 m, .8 St ten to several hundred m, .9 Cu mediocris a few hundred m to about 2 km, Cu
//         congestus sometimes over 5 km, .10 Cb 3–15 km, its top often over 10 km.
//   [B06] Berg et al. 2006, 16th ARM Science Team Meeting, https://arm.gov/publications/proceedings/conf16/extended_abs/berg_lk.pdf:
//         fair-weather Cu over land: chord exponential with a mean of about 1 km, thickness 0.25 to 2 times the chord.
//   [V24] De Vera et al. 2024, Atmos. Chem. Phys. 24, 5603, https://acp.copernicus.org/articles/24/5603/2024/: Cu of the
//         tropical western Pacific: clouds under 1.6 km across make half of the cover.
//   [A3]  ICAO Annex 3, 16th ed. (Amendment 74), App. 3, 4.4.2.6: VC = "between approximately 8 and 16 km of the aerodrome
//         reference point", https://old.wmo.int/extranet/pages/prog/www/ISS/Meetings/CT-MTDCF-ET-DRC_Geneva2008/Annex3_16ed_AMD74.pdf
//         (the 21st ed. of 2025 no longer prints it). FAA Order JO 7900.5E, 9.7: 5 to 10 statute miles, the same ring,
//         https://www.faa.gov/documentLibrary/media/Order/Order_JO_7900.5E.pdf
//   [KN]  KNMI, WR2010-04, https://cdn.knmi.nl/knmi/pdf/bibliotheek/knmipubWR/WR2010-04.pdf, and WR2015-01, …/WR2015-01.pdf: how near a CB or TCU must
//         stand to be reported is read differently, from "a circle of 15 km radius around the airport" to all the way at which "both cloud top and cloud base
//         can be observed"; KNMI's own automatic report takes the 15 km. UK CAA, CAP 746, https://caa.co.uk/publication/download/12602: CB and TCU are
//         reported whatever their base, with no distance given.
//   [TH]  Environment Canada, https://www.canada.ca/en/environment-climate-change/services/lightning/science/how-thunder-sounds.html: thunder is heard
//         from as far as 20 km or as near as 8 km; US National Weather Service, https://www.weather.gov/safety/lightning-science-thunder: about 10 miles.
//   [M21] Mahavik and Tantanee 2021, Geographia Technica 16(1), 48, https://mail.technicalgeography.org/pdf/1_2021/05_mahavik.pdf:
//         TRMM radar 1998–2013 over inland Indochina: mean height of the storms above 13 km for intense mesoscale systems, close
//         to 10 km for smaller ones before the monsoon; the highest over 18 km. No figure for Bangkok alone was found.
//   [J99] Johnson et al. 1999, J. Climate 12, 2397, https://scispace.com/papers/trimodal-characteristics-of-tropical-convection-422p62evzn:
//         tropical echo tops gather near 2 km, 5 km (congestus) and 15–16 km (cumulonimbus).
//   [S17] Stull, Practical Meteorology, §14.1, https://geo.libretexts.org/Bookshelves/Meteorology_and_Climate_Science/Practical_Meteorology_(Stull)/14%3A_Thunderstorm_Fundamentals/14.00%3A_Section_1-
//         a cell is about 10 km across; the anvil reaches furthest the way the upper wind blows.
//   [CU]  Chulalongkorn University repository, https://cuir.car.chula.ac.th/bitstream/123456789/13575/1/Phuwieng_Pr.pdf: in
//         the south-west monsoon Asia has an anticyclone at 200 hPa over Tibet and easterlies to its south (no speed, no figure
//         for Bangkok).
//   [L14] Beirle et al. 2014, Nat. Hazards Earth Syst. Sci. 14, 2715, https://ntrs.nasa.gov/api/citations/20140008795/downloads/20140008795.pdf,
//         table 3: LIS 1998–2012, mean duration of a flash in the tropics 0.27 s.
//   [W98] Williams et al. 1998, https://ntrs.nasa.gov/api/citations/19980236669/downloads/19980236669.pdf: the many small
//         storms peak at 1 to 10 flashes a minute.
//   [WC]  WCAG 2.2, 2.3.1: nothing flashes more than three times in any one second,
//         https://www.w3.org/WAI/WCAG22/Understanding/three-flashes-or-below-threshold.html

const CLOUD_MAX = 3;      // layers and cells handed to the shader, each
const CLOUD_MID_FT = 6500;   // where the middle level starts in the tropics [CA]

// Look by kind, `sc` for the st of a BKN or OVC base of 1,000 ft and more. thick: vertical extent, m, inside the ranges of
// [CA]; cell: how much cloud a line through the layer meets in one go, m, averaged over the cloudy part of the line. Cu: half
// of the cover in clouds under 1.6 km [V24], a mean chord of 1 km [B06]. The rest is ค่าประมาณ.
const CLOUD_LOOK = {
  st: { thick: 200, cell: 1400 }, sc: { thick: 600, cell: 3000 }, cu: { thick: 700, cell: 1400 }, ac: { thick: 400, cell: 500 },
};
// The same length on the pattern of each kind (cloudNoise below), in widths of its texture (measured by test/clouds.test.mjs, mean of the two
// directions); OVC has no gaps, so it takes BKN's. cell / CLOUD_LEN is the width the texture should have on the sky, held to 4–12 km: narrower and
// its pattern repeats in view, wider and it blurs (ค่าประมาณ). At the limits a cloud is not the length above: FEW cu 880 m, BKN st 2 km, BKN ac 1.4 km.
const CLOUD_LEN = { st: { FEW: 0.117, SCT: 0.192, BKN: 0.515, OVC: 0.515 }, cu: { FEW: 0.073, SCT: 0.118, BKN: 0.349, OVC: 0.349 }, ac: { FEW: 0.069, SCT: 0.116, BKN: 0.355, OVC: 0.355 } };
const CLOUD_TILE = [4000, 12000];

// Bases for what a report leaves out, ft (ค่าประมาณ): a CB at the usual 1,800 ft (§5.2), an obscured sky of unknown depth
// (VV///) at 100 ft, the one VV of VTBD that the research prints (§10.5 MET-7).
const CLOUD_CB_FT = 1800, CLOUD_VV_FT = 100;

// Base of the lowest cloud when no report gives one, ft (OD-CLOUDBASE; both rules are ค่าประมาณ). 'metar': the median of
// VTBD's METARs by T − Td (§2.5: 2,000 ft under 12 °C, 2,500 ft at 12–14, 3,000 ft from 15). Those are whole degrees, so what
// lies between 14 and 15 belongs to the middle step. 'lcl': the lifting condensation level, never under 100 ft.
function cloudBaseFt(oatC, dewC, rule = 'metar') {
  const d = oatC - dewC;
  if (rule === 'lcl') return Math.max(100, lclM(oatC, dewC) / FT);
  return d < 12 ? 2000 : d < 15 ? 2500 : 3000;
}

// The seed of a state's picture (FNV-1a over what no slider changes), so one state always gives one picture and a change of
// wind, visibility or cloud amount leaves the storms where they are. 1 for the default day.
function cloudSeed(s) {
  if (!s) return 1;
  let h = 0x811c9dc5;
  for (const c of [s.station, s.month, s.day, s.localMin, s.oat_C, s.dew_C, s.qnh_hPa].join('|')) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193) >>> 0;
  return h;
}

// The velocity a layer drifts with, [east, north] m/s, at h metres: the mean wind of the flight (Wind.mean, 20-flight.js:
// the log law up to 300 m, constant above) from the reported direction. Its speed aloft is ค่าประมาณ, and the turn of the
// wind with height is left out; calm = no drift.
function cloudDrift(wind, h) {
  if (!wind || !(wind.kt > 0)) return [0, 0];
  const [n, e] = new Wind({ fromDeg: wind.fromDeg, kt: wind.kt }).mean(h);
  return [e, n];
}

// ── The scene ──
// cloudScene(state, opts): what the sky holds. state: a WeatherState (19-weather.js), read and never changed, or null for the
// default day. The same input gives the same output, always fresh plain data. opts, all optional:
//   cover     default day only: the slider, an amount ('SCT') or a cover (0…1.05, cloudZ); 0 or null = clear
//   oatC dewC default day only: °C, for the fallback base (WX_DEFAULT)
//   wind      default day only: { fromDeg, kt } for the drift (none = no drift)
//   rule      'metar' or 'lcl', the base where none is reported (cloudBaseFt, cloudReported)
//   features  what the quality level draws (a row of QUALITY_BUILT). With 'clouds:flat' only the lowest layer and no cell; with
//             'clouds:layers' (or without features) up to three layers and three cells
// Returns { layers, cells, rest: { layers, cells }, seed }: `layers` from low to high, `cells` the storm of the report first,
// `rest` what was reported and is not drawn, seed a whole number for the drawing's own noise.
// A layer:
//   amt        'FEW' 'SCT' 'BKN' 'OVC': its own amount, not the sum with those below it. VV is OVC
//   cover      the cover (cloudZ) that hides 1.5/8, 3/8, 6/8 or 8/8 of the sky (WX_COVER); on the default day
//              the slider's own, and amt the nearest name
//   base_m     m above the ground: the reported base exactly (a METAR's height is above the aerodrome, the ground is y = 0)
//   thick_m    m; the top stays under the next layer's base, so layers never overlap
//   kind       'st' base under 1,000 ft, or BKN and OVC under 6,500 ft · 'cu' FEW and SCT under 6,500 ft, any CB or TCU layer ·
//              'ac' from 6,500 ft up (also what stands so high that it would be cirrus)
//   tile_m     m on the sky that one width of the noise texture should cover
//   off        [east, north] m: where the pattern of this layer starts, so two layers do not have their gaps in one place
//   drift      [east, north] m/s
//   cb         'CB', 'TCU' or null: the type reported with the layer; its towers are in `cells`
//   amtEst, baseEst   true when no report gave the amount (then FEW, the usual one) or the base (then a fallback, or what a random day stands for)
// A cell (a tower that stands still):
//   type       'CB' or 'TCU'
//   dist_m, brg_deg   from the ARP to its middle, true bearing
//   e, n       the same place, m from the ARP (render x = e, z = −n)
//   r_m        radius of the tower, and of the rain under it
//   base_m, top_m     m above the ground
//   anvil      null (TCU) or { base_m, r_m, lean: [east, north] m }: a disc up to top_m, its middle moved by lean
//   rain       true: a curtain from the base to the ground
//   flash      true: this one holds the lightning of cbFlash (TS or VCTS in the report, or in its TREND)
//   baseEst    true when no report gave the base
//   seed       0…1, for the shape
function cloudScene(state, { cover = null, oatC, dewC, wind = null, rule = 'metar', features = null } = {}) {
  const seed = cloudSeed(state), T = state ? state.oat_C : oatC ?? WX_DEFAULT.oatC, Td = state ? state.dew_C : dewC ?? WX_DEFAULT.dewC;
  const list = (state ? cloudReported(state, rule) : cloudSlider(cover, cloudBaseFt(T, Td, rule))).sort((a, b) => a.base_ft - b.base_ft);
  // two groups at one base are one layer: the larger amount, and CB before TCU
  const one = list.reduce((out, c) => {
    const p = out.at(-1);
    if (!p || p.base_ft !== c.base_ft) return [...out, c];
    const big = c.cover > p.cover ? c : p;
    return [...out.slice(0, -1), { ...big, cb: [p.cb, c.cb].includes('CB') ? 'CB' : p.cb ?? c.cb }];
  }, []);
  const layers = one.map((c, i) => {
    const low = c.base_ft < CLOUD_MID_FT || c.fall, full = c.amt === 'BKN' || c.amt === 'OVC';   // a fallback stands for the lowest cloud, however dry the air (LCL)
    const kind = c.cb ? 'cu' : !low ? 'ac' : c.base_ft < 1000 || full ? 'st' : 'cu', look = CLOUD_LOOK[kind === 'st' && c.base_ft >= 1000 ? 'sc' : kind];
    const base_m = c.base_ft * FT, gap = i + 1 < one.length ? one[i + 1].base_ft * FT - base_m : Infinity, thick_m = Math.min(look.thick, 0.9 * gap);
    const tile_m = clamp(look.cell / CLOUD_LEN[kind][c.amt], ...CLOUD_TILE), rnd = makeRng(seed + i * 7919);
    return { amt: c.amt, cover: c.cover, base_m, thick_m, kind, tile_m, off: [rnd() * 10 * tile_m, rnd() * 10 * tile_m],   // the pattern repeats after 10 widths
      drift: cloudDrift(state ? state.wind : wind, base_m + thick_m / 2), cb: c.cb, amtEst: c.amtEst, baseEst: c.baseEst };
  });
  const cells = state ? cbCells(state, cloudStorms(state, rule), seed) : [], many = !features || features.includes('clouds:layers') || features.includes('clouds:volume');
  const drawn = many ? cloudPick(layers) : layers.slice(0, 1);
  return { layers: drawn, cells: many ? cells : [], rest: { layers: layers.filter((l) => !drawn.includes(l)), cells: many ? [] : cells }, seed };
}

// The layers of a state in its own order, its VV last: { amt, cover, base_ft, cb, amtEst, baseEst, fall }. No report gives a base marked `est` (19-weather.js):
// true is the usual lowest cloud, whose base the rule gives (fall: such a base, also in place of `///`); 'fixed' is what a random day stands for, the same
// under both rules. The text of the weather panel, VMC or IMC and the flights are made from this too, so they say what the picture shows.
function cloudReported(s, rule = 'metar') {
  const out = s.clouds.map(cloudGroup(s, rule));
  // 0 ft is how a state keeps VV/// (metarState), and a VV000 with it
  if (s.vv_ft !== null) out.push({ amt: 'OVC', cover: WX_COVER.OVC, base_ft: s.vv_ft || CLOUD_VV_FT, cb: null, amtEst: false, baseEst: !s.vv_ft, fall: false });
  return out;
}
const cloudGroup = (s, rule) => ({ amt, base_ft, type, est = false }) => {
  const low = est === true || (base_ft === null && type !== 'CB');
  return { amt: amt ?? 'FEW', cover: WX_COVER[amt ?? 'FEW'], base_ft: low ? cloudBaseFt(s.oat_C, s.dew_C, rule) : base_ft ?? CLOUD_CB_FT, cb: type ?? null, amtEst: amt === null, baseEst: !!est || base_ft === null, fall: low || base_ft === null };
};
// The CB and TCU groups the towers stand for: those of the clouds, and those of a report whose clouds the viewer's slider replaced (`cb` of the state,
// wxEdit), so the slider never takes a storm away. Each with its own amount: two layers at one base are one layer above, but not one storm.
const cloudStorms = (s, rule) => [...s.clouds, ...(s.cb ?? [])].filter((c) => c.type).map(cloudGroup(s, rule)).sort((a, b) => a.base_ft - b.base_ft).map((c) => ({ ...c, base_m: c.base_ft * FT }));
// The default day: one layer. A threshold is kept as it is and named after the nearest amount.
function cloudSlider(cover, low) {
  const c = typeof cover === 'string' ? WX_COVER[cover] : cover;
  if (!(c >= 0.01)) return [];
  const amt = Object.keys(WX_COVER).reduce((a, b) => (Math.abs(WX_COVER[b] - c) < Math.abs(WX_COVER[a] - c) ? b : a));
  return [{ amt, cover: c, base_ft: low, cb: null, amtEst: false, baseEst: true, fall: true }];
}
// Which three of more layers are drawn: the ceiling (the lowest BKN or OVC) and the lowest layer always, then what lies under the ceiling, the largest
// amount first. A layer over the ceiling, which hardly shows from below, goes first of all, then a CB or TCU layer no larger than another: its cells show
// it. From §3.2: of FEW008 SCT018CB BKN040 BKN070 the last goes, of FEW007 FEW018CB SCT040 BKN080 the CB.
function cloudPick(layers) {
  if (layers.length <= CLOUD_MAX) return layers;
  const ceil = layers.findIndex((l) => l.amt === 'BKN' || l.amt === 'OVC'), low = layers.findIndex((l) => !l.cb), rank = (l) => { const i = layers.indexOf(l); return i === ceil ? 0 : i === low ? 1 : ceil < 0 || i < ceil ? 2 : 3; };
  const keep = [...layers].sort((a, b) => rank(a) - rank(b) || b.cover - a.cover || !!a.cb - !!b.cb || a.base_m - b.base_m).slice(0, CLOUD_MAX);
  return layers.filter((l) => keep.includes(l));
}

// ── Cb and TCU ──
// How many: FEW 1, SCT 2, BKN and OVC 3 (§8.2: 1–3 cells), at most three in all, CB before TCU. Where the middle of a cell
// stands, m from the ARP:
//   near  TS at the aerodrome: inside the 8 km that count as "at the aerodrome" [A3], as near as the lanes below allow
//   vc    VCTS: 8–16 km [A3], the whole tower beyond 8 km; its middle within 14 km (ค่าประมาณ), so that it still shows
//   far   any other CB, no thunder heard: no rule says how far it may stand, and observers take 15 km or as far as they see its base [KN]. So round those
//         15 km, where thunder is often not heard any more [TH]: on average a little farther than a VCTS. Twice as far off
//         nothing of it shows in the 10 km of visibility of a usual report
//   tcu   a TCU, which is half as big and vanishes in the haze first: on average a little farther than a storm with thunder (TS and VCTS)
// None of them depends on the visibility: a slider would move the storm. Where the report's TREND has a TS, the first CB has lightning already: a storm
// that will be heard soon.
// r: radius of the tower, about 10 km across [S17], a TCU half of it; the TS at the field a little less, or it would reach the circuits. top: heights drawn evenly from this range. Cb: radar
// tops of about 10 and 13 km [M21] and 15–16 km [J99], where the cloud itself stands a little higher; TCU: 5 km [J99].
// anvil: its depth, m, its radius in tower radii, and how far the upper wind moves its middle, in its own radii.
// All of it but [A3] is ค่าประมาณ.
const CB = {
  count: { FEW: 1, SCT: 2, BKN: 3, OVC: 3 }, near: [7500, 8000], vc: [8000, 14000], far: [11500, 15500], tcu: [9000, 12000],
  r: { near: [3200, 3800], CB: [3500, 4500], TCU: [2250, 2750] }, top: { CB: [11000, 15000], TCU: [4500, 6500] }, deep: { CB: 5000, TCU: 2000 },
  anvil: { deep: 2500, r: [1.9, 2.3], lean: 0.5 },
  // The lanes of the approach and the departure: the middle of a tower stands at least 30° off them, seen from the ARP (its edge comes nearer, to 12° from a storm
  // 15 km off), and no tower and no rain touches a strip of 2.5 km either side of each extended centre line. The four runway ends share one direction (28.7° /
  // 208.7°, taken as parallel: they differ by 0.03°), so the lanes are the same whatever runway is in use. An anvil, 8 km up
  // and more, may reach over them. The TS at the field keeps off 3.3 km: so the circuit of every type (22-circuit.js) is clear of it up to 25 kt of crosswind,
  // which carries the downwind of the trainer 3.2 km out; any other tower is clear of them all in 30 kt too. (ค่าประมาณ)
  lane: { deg: 30, half: 2500, near: 3300 },
};
// The way the upper wind blows (degrees true, towards), u 0…1: from May to October toward the west to south-west, the south-west monsoon with its easterlies at
// 200 hPa on the south-east side of the Tibetan high [CU], round which the air goes clockwise; in the other months toward the east to north-east. Months, angles
// and the west wind are ค่าประมาณ. The lanes leave a storm only the east and the west of the field, so an anvil that blows due east or west is seen end on, as the
// cap of a mushroom; the turn of up to 40° shows its side.
const cbUpper = (month, u) => (month >= 5 && month <= 10 ? 270 : 90) - 40 * u;
// The smallest angle, degrees at the ARP, between the runway axis and a tower of radius r_m whose middle is dist_m away
function cbOffAxis(dist_m, r_m, half = CB.lane.half) {
  const aside = Math.max(...RUNWAYS.map((R) => Math.abs(R.p0[0] * R.r[0] + R.p0[1] * R.r[1])));   // the further runway's distance from the ARP
  return Math.max(CB.lane.deg, Math.asin(Math.min(1, (half + aside + r_m) / dist_m)) * RAD);
}

function cbCells(state, storms, seed) {
  const rnd = makeRng(seed ^ 0x9e3779b9), mix = ([a, b], u) => a + (b - a) * u, disc = (d, deg) => [d * Math.sin(deg * DEG), d * Math.cos(deg * DEG)];
  const thunder = (codes) => codes.map(wxGroup).filter((g) => g && g.desc === 'TS'), ts = thunder(state.wx), near = ts.some((g) => g.int !== 'VC'), soon = state.trend.some((b) => thunder(b.wx).length);
  let from = [...storms].sort((a, b) => a.cb.localeCompare(b.cb));   // CB before TCU
  // thunder without a CB in the report: the TCU has become one, or a CB at the usual base
  if (ts.length && from[0]?.cb !== 'CB') from = [from.length ? { ...from[0], cb: 'CB' } : { cb: 'CB', amt: 'FEW', base_m: CLOUD_CB_FT * FT, baseEst: true }, ...from.slice(1)];
  // The storm of the report stands on the side of the runways the upper wind blows to, any other on the side the seed gives; the second cell on the other side.
  // So the anvil of a TS at the field leans away from the field; that of a VCTS, whose bearing is freer, somewhat toward it about one time in five (cbUpper).
  // The third shares the side of the first, or that of the second when the first is a TS so near the field that it fills its side: the one of the two stands in
  // the third of the arc between the lanes at one end, the third cell in the sixth at the other end, so that no two towers meet.
  const line = RWY_END['21R'].hdg, to = cbUpper(state.month, rnd()), away = Math.sin((to - line) * DEG) > 0 ? 1 : -1;
  const pick = rnd() < 0.5 ? 1 : -1, side = ts.length ? away : pick, third = rnd() < 0.5 ? 0 : 2;
  return from.flatMap((l) => Array(CB.count[l.amt]).fill(l)).slice(0, CLOUD_MAX).map((l, i) => {
    const type = l.cb, flash = i === 0 && type === 'CB' && (ts.length > 0 || soon), at = near && i === 0, r_m = mix(at ? CB.r.near : CB.r[type], rnd());
    const dist_m = mix(type === 'TCU' ? CB.tcu : at ? CB.near : i > 0 || !ts.length ? CB.far : [CB.vc[0] + r_m, CB.vc[1]], rnd());
    const u = rnd(), arc = i === 2 ? (third ? u / 6 : 1 - u / 6) : i === (near ? 1 : 0) ? (third + u) / 3 : u, off = cbOffAxis(dist_m, r_m, at ? CB.lane.near : CB.lane.half);
    const brg_deg = wrap360(line + (i === 1 || (i === 2 && near) ? -side : side) * mix([off, 180 - off], arc)), [e, n] = disc(dist_m, brg_deg);
    const top_m = Math.max(mix(CB.top[type], rnd()), l.base_m + CB.deep[type]), ra = r_m * mix(CB.anvil.r, rnd());
    const anvil = type === 'CB' ? { base_m: top_m - CB.anvil.deep, r_m: ra, lean: disc(ra * CB.anvil.lean, to) } : null;
    return { type, dist_m, brg_deg, e, n, r_m, base_m: l.base_m, top_m, anvil, rain: type === 'CB', flash, baseEst: l.baseEst, seed: rnd() };
  });
}

// The body of a cell, for the shader of 42-cb.js: the main tower on the side the anvil goes, and lower ones in steps down to the other side, as new towers
// grow on one flank of a storm, so the foot is the broadest part and nothing stands on a waist; each foot inside r_m, so that the lanes above hold for the picture too (only high up the body leans over and spreads into the anvil).
// Each tower is an upright capsule with a round top.
//   t      CB_TOWERS times [x, z, radius, top], m from the middle of the cell (render axes) and above the ground
//   shear  [x, z] m by which the top of the body stands over from its foot, the way the anvil goes
// Rows, each drawn evenly within its range (ค่าประมาณ, set by eye): how far from the middle (r_m); on what side, degrees from the flank with the low towers;
// radius (r_m); height of the top, of the whole (0 base … 1 top_m)
const CB_BODY = {
  CB: [[0.28, 0.34, 160, 200, 0.6, 0.65, 1, 1], [0.34, 0.4, 50, 110, 0.5, 0.55, 0.78, 0.9], [0.42, 0.48, -110, -50, 0.47, 0.51, 0.62, 0.76], [0.52, 0.56, -20, 40, 0.42, 0.44, 0.44, 0.58],
    [0.58, 0.62, 60, 110, 0.36, 0.38, 0.34, 0.46], [0.58, 0.62, -100, -50, 0.36, 0.38, 0.26, 0.38], [0.66, 0.7, -10, 40, 0.28, 0.3, 0.14, 0.22], [0.56, 0.6, 120, 170, 0.38, 0.4, 0.4, 0.54]],
  TCU: [[0.18, 0.24, 150, 210, 0.66, 0.72, 1, 1], [0.32, 0.4, 30, 100, 0.52, 0.58, 0.74, 0.9], [0.4, 0.46, -100, -40, 0.46, 0.52, 0.56, 0.74], [0.5, 0.56, -20, 40, 0.38, 0.44, 0.42, 0.6],
    [0.56, 0.62, 60, 110, 0.32, 0.38, 0.32, 0.46], [0.6, 0.66, -80, -40, 0.28, 0.34, 0.26, 0.38], [0.66, 0.7, 0, 50, 0.24, 0.3, 0.2, 0.3], [0.62, 0.68, 120, 170, 0.26, 0.32, 0.24, 0.38]],
};
const CB_TOWERS = 8, CB_SHEAR = 0.3;
function cbBody(c) {
  const rnd = makeRng(Math.floor(c.seed * 4294967296)), mix = (a, b) => a + (b - a) * rnd(), H = c.top_m - c.base_m, a0 = 360 * rnd(), turn = rnd() < 0.5 ? 1 : -1;
  const to = c.anvil ? Math.atan2(...c.anvil.lean) * RAD : a0;   // the way the tops lean, degrees
  const at = (d, a) => [d * Math.sin(a * DEG), -d * Math.cos(a * DEG)];
  const t = CB_BODY[c.type].map(([d0, d1, s0, s1, r0, r1, h0, h1]) => { const d = mix(d0, d1) * c.r_m, a = to + 180 + turn * mix(s0, s1), r = mix(r0, r1) * c.r_m; return [...at(d, a), r, Math.max(c.base_m + H * mix(h0, h1), c.base_m + 1.2 * r)]; });
  return { t, shear: at(CB_SHEAR * c.r_m, to) };
}
// The heaps on it: one repeating block of noise, 1 at the middle of a heap and 0 in the deepest fold between two (Worley's cellular noise as in cloudNoise
// below, in three octaves), one byte a texel, made once and only when the first cell is drawn
const CB_NOISE = 64;
function cbNoise(S = CB_NOISE) {
  const rnd = makeRng(977), N = S * S * S, sum = new Float32Array(N);
  for (const [f, w] of [[4, 1], [8, 0.5], [16, 0.25]]) {
    const P = Float32Array.from({ length: 3 * f * f * f }, rnd), c = S / f, near = new Int32Array(27), nx = new Float32Array(81);
    for (let k = 0; k < f; k++) for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      let n = 0;   // the points of the 27 cells round this one
      for (let dk = -1; dk < 2; dk++) for (let dj = -1; dj < 2; dj++) for (let di = -1; di < 2; di++, n++) { near[n] = 3 * ((((k + dk + f) % f) * f + ((j + dj + f) % f)) * f + ((i + di + f) % f)); nx[3 * n] = di + P[near[n]]; nx[3 * n + 1] = dj + P[near[n] + 1]; nx[3 * n + 2] = dk + P[near[n] + 2]; }
      for (let z = 0; z < c; z++) for (let y = 0; y < c; y++) for (let x = 0, o = ((k * c + z) * S + j * c + y) * S + i * c; x < c; x++, o++) {
        let m = 9; for (let q = 0; q < 81; q += 3) { const a = nx[q] - x / c, b = nx[q + 1] - y / c, e = nx[q + 2] - z / c, d = a * a + b * b + e * e; if (d < m) m = d; }
        sum[o] += w * (1 - m);
      }
    }
  }
  let lo = Infinity, hi = -Infinity; for (const v of sum) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return Uint8Array.from(sum, (v) => Math.round((255 * (v - lo)) / (hi - lo)));
}

// ── The pattern of the layers ──
// One texture that repeats, made once: four fields, each with the values of a normal distribution over the texture (mean 0, spread
// 1, kept to ±CLOUD_NOISE.z and stored as 0…255), so that the share of the sky over any threshold is known without a count:
//   r  round heaps in groups (cumulus) · g detail for the edges, even over 0…1 · b small round cells (altocumulus) · a soft sheets
// A layer takes one of r, b, a and adds the sheets again, wide and turned (`macro`), with the weight k: without that second reading the
// eye finds the period of the texture from the air. Both are normal and do not repeat together, so their sum is normal too.
// Heaps are 1 − d² to the nearest of scattered points (Worley's cellular noise, SIGGRAPH 1996), sheets gradient noise (Perlin,
// SIGGRAPH 1985), both in octaves; written here from the definitions.
const CLOUD_NOISE = { size: 512, z: 3.2, macro: 0.23, turn: [0.8, 0.6] };
// By kind (all ค่าประมาณ, set by eye on the pictures). ch: the shares of r, b and a; k: weight of the wide sheets. Over a point the cloud stands
// from the base up to about the share √(1 − exp(−grow · x)) of the thickness, x = how far the pattern is over its threshold: round heaps with steep sides. relief: by how much of the
// thickness the top of a sheet goes up and down (its base a little, under CLOUD_FOOT). sigma: extinction, 1/m (0.05: a sight of 60 m inside the cloud);
// soft: m over which the edge thickens at the top and the sides.
const CLOUD_SHAPE = {
  st: { ch: [0, 0, 1], k: 1, grow: 4, relief: 0.4, sigma: 0.055, soft: 50 },
  cu: { ch: [1, 0, 0], k: 0.65, grow: 1, relief: 0, sigma: 0.05, soft: 35 },
  ac: { ch: [0, 1, 0], k: 1, grow: 1, relief: 0, sigma: 0.03, soft: 50 },
};
// The base thickens over CLOUD_BASE_SOFT m and a sheet's goes up and down by at most CLOUD_FOOT m, so a pilot loses the ground within 100 ft of
// the reported height (ค่าประมาณ)
const CLOUD_BASE_SOFT = 12, CLOUD_FOOT = 15;
const CLOUD_DOME = 0.5;    // how round the top of a heap is: near 0 its sides stand upright, at 1 and more they lean like a hill's (ค่าประมาณ)
const CLOUD_ROOM = 0.87;   // the share of the thickness the round tops reach, so that the heaps on them have room under the lid of the layer (ค่าประมาณ)
const CLOUD_WISP = 0.35;   // up to this far over the threshold a cloud is thin: the foot of its edge, and all of a small shred (ค่าประมาณ)
const CLOUD_SIDE = 300;    // m on the ground over which the pattern rises by 1, about, with the averages the layers are read from (measured: 250 to 340 for cu, 210 to 290 for st)
function cloudNoise(S = CLOUD_NOISE.size) {
  const N = S * S, rnd = makeRng(4021), sum = [0, 1, 2, 3].map(() => new Float32Array(N)), tmp = new Float32Array(N);
  const add = (w) => { let m = 0, v = 0; for (let i = 0; i < N; i++) m += tmp[i]; m /= N; for (let i = 0; i < N; i++) v += (tmp[i] - m) ** 2; v = 1 / Math.sqrt(v / N);   // each octave with the spread 1
    w.forEach((k, c) => { if (k) for (let i = 0; i < N; i++) sum[c][i] += k * v * (tmp[i] - m); }); };
  // octaves of heaps: weights for r, g, b, a
  for (const [f, ...w] of [[8, 1, 0, 0, 0], [16, 0.5, 1, 1, 0], [32, 0.25, 0.6, 0.35, 0], [64, 0, 0.36, 0, 0]]) {
    const px = new Float32Array(f * f), py = new Float32Array(f * f); for (let i = 0; i < f * f; i++) { px[i] = rnd(); py[i] = rnd(); }
    const c = S / f, qx = new Float64Array(9), qy = new Float64Array(9);
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) {
      for (let dj = -1, n = 0; dj < 2; dj++) for (let di = -1; di < 2; di++, n++) { const k = ((j + dj + f) % f) * f + ((i + di + f) % f); qx[n] = i + di + px[k]; qy[n] = j + dj + py[k]; }   // the points of the 9 cells round this one
      for (let y = 0; y < c; y++) for (let x = 0, o = (j * c + y) * S + i * c, v = j + y / c; x < c; x++, o++) { const u = i + x / c; let m = 1; for (let n = 0; n < 9; n++) { const a = qx[n] - u, b = qy[n] - v, d = a * a + b * b; if (d < m) m = d; } tmp[o] = 1 - m; }
    }
    add(w);
  }
  // octaves of sheets
  for (const [f, ...w] of [[7, 0.45, 0, 0.45, 1], [14, 0.22, 0, 0.22, 0.55], [28, 0.11, 0, 0.11, 0.3], [56, 0, 0, 0, 0.17], [112, 0, 0, 0, 0.09]]) {
    const gx = new Float32Array(f * f), gy = new Float32Array(f * f); for (let i = 0; i < f * f; i++) { const a = 2 * Math.PI * rnd(); gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const fade = (t) => t * t * t * (t * (6 * t - 15) + 10);
    for (let y = 0, o = 0; y < S; y++) for (let x = 0, v = (y * f) / S, j = Math.floor(v), q = v - j, wy = fade(q), r0 = j * f, r1 = ((j + 1) % f) * f; x < S; x++, o++) {
      const u = (x * f) / S, i = Math.floor(u), p = u - i, i1 = (i + 1) % f, wx = fade(p);
      const a = gx[r0 + i] * p + gy[r0 + i] * q, b = gx[r0 + i1] * (p - 1) + gy[r0 + i1] * q, c = gx[r1 + i] * p + gy[r1 + i] * (q - 1), d = gx[r1 + i1] * (p - 1) + gy[r1 + i1] * (q - 1);
      const e = a + (b - a) * wx; tmp[o] = e + (c + (d - c) * wx - e) * wy;
    }
    add(w);
  }
  // each field to the distribution it is read with, by the rank of its values (4,096 steps)
  const out = new Uint8Array(4 * N), B = 4096;
  sum.forEach((s, c) => {
    let lo = Infinity, hi = -Infinity; for (let i = 0; i < N; i++) { const v = s[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const n = new Float64Array(B + 1), k = B / (hi - lo) * (1 - 1e-6); for (let i = 0; i < N; i++) n[Math.floor((s[i] - lo) * k) + 1]++;
    for (let i = 1; i <= B; i++) n[i] += n[i - 1];
    const to = n.map((x) => { const u = clamp(x / N, 1e-5, 1 - 1e-5); return 255 * (c === 1 ? u : clamp(0.5 + cloudNormInv(u) / (2 * CLOUD_NOISE.z), 0, 1)); });
    for (let i = 0; i < N; i++) { const x = (s[i] - lo) * k, j = Math.floor(x); out[4 * i + c] = Math.round(to[j] + (to[j + 1] - to[j]) * (x - j)); }
  });
  return out;
}
// The value of a normal distribution under which the share p lies (P. J. Acklam's rational approximation, relative error under 1.2e-9)
function cloudNormInv(p) {
  const poly = (c, x) => c.reduce((a, b) => a * x + b), P = 0.02425;
  if (p > 1 - P) return -cloudNormInv(1 - p);
  if (p < P) { const q = Math.sqrt(-2 * Math.log(p)); return poly([-7.784894002430293e-3, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783], q) / poly([7.784695709041462e-3, 0.3224671290700398, 2.445134137142996, 3.754408661907416, 1], q); }
  const q = p - 0.5, r = q * q;
  return (q * poly([-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.3577518672690, -30.66479806614716, 2.506628277459239], r)) / poly([-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572, 1], r);
}
// The threshold of a cover (WX_COVER, or a step of the slider) in that pattern. A cover c is the number by which the page has always named an amount of
// cloud: the noise it had before plan P7 hid the sky where it was over 1.0866 − c. CLOUD_OLD keeps the distribution of that noise (its value at
// each point of a normal distribution, measured over its whole period), so every cover hides as much of the sky as it did, 1.5/8 for FEW and so on.
const CLOUD_OLD = [[-6, 0.02], [-3.719, 0.1013], [-3.09, 0.1386], [-2.326, 0.1931], [-1.645, 0.2531], [-1.282, 0.2903], [-0.674, 0.3605], [-0.253, 0.4149], [0, 0.4497], [0.253, 0.4865], [0.674, 0.5535], [0.842, 0.5812], [1.282, 0.6504], [1.645, 0.7016], [2.054, 0.7529], [2.326, 0.7842], [2.576, 0.8101], [3.09, 0.8561], [3.719, 0.9011], [6, 1.0866]];
function cloudZ(cover) {
  const n = 1.0866 - cover, i = clamp(CLOUD_OLD.findIndex(([, v]) => v >= n), 1, CLOUD_OLD.length - 1), [a, u] = CLOUD_OLD[i - 1], [b, v] = CLOUD_OLD[i];
  return n <= CLOUD_OLD[0][1] ? -6 : a + ((b - a) * (n - u)) / (v - u);
}
// and the share of the sky it hides, 0…1 (the tail of the normal distribution over z, Abramowitz and Stegun 26.2.17, error under 1e-7)
function cloudShare(cover) {
  if (!(cover >= 0.01)) return 0;
  const z = cloudZ(cover), t = 1 / (1 + 0.2316419 * Math.abs(z)), q = Math.exp(-z * z / 2) * 0.3989422804 * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? q : 1 - q;
}
// The averages of the texture over 2, 4, 8 … texels, as the graphics card makes them: what is left of the spread of r, b and a at each step (`sd`), so that a
// far cloud, read from the averages, keeps its share of the sky; and the sheets at step 3 (`wide`, from which the macro reading is made)
function cloudMips(d, S = CLOUD_NOISE.size) {
  const sd = [[], [], []]; let wide = null, n = S, a = [0, 2, 3].map((c) => Float32Array.from({ length: S * S }, (_, i) => d[4 * i + c] / 255 - 0.5));
  for (let l = 0; n >= 1; l++, n >>= 1) {
    if (l) a = a.map((f) => { const g = new Float32Array(n * n), w = 2 * n; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const o = 2 * y * w + 2 * x; g[y * n + x] = (f[o] + f[o + 1] + f[o + w] + f[o + w + 1]) / 4; } return g; });
    a.forEach((f, c) => sd[c].push(2 * CLOUD_NOISE.z * Math.sqrt(f.reduce((s, x) => s + x * x, 0) / f.length)));
    if (l === CLOUD_WIDE) wide = a[2];
  }
  return { sd, wide };
}
const CLOUD_WIDE = 3;
// A layer as the shaders take it (cloudX, 30-render.js; 41-clouds.js): z the threshold, set so that a line straight up is half blocked exactly where the pattern
// crosses the threshold of the cover; norm[l]: what makes the sum of the two readings normal again at step l of the averages.
function cloudShape(l, mips) {
  const S = { ...CLOUD_SHAPE[l.kind], H: l.thick_m, z: 0 }, tau = (x) => { let t = 0; for (let i = 0; i < 200; i++) t += cloudRho(S, x, (i + 0.5) / 200); return (t * S.sigma * S.H) / 200; };
  const z = cloudZ(l.cover); let a = 0, b = 1;
  for (let i = 0; i < 24; i++) { const m = (a + b) / 2; S.z = z - m; if (tau(m) < Math.LN2) a = m; else b = m; }
  if (mips) S.norm = mips.sd[0].map((_, i) => { const m = clamp(i - CLOUD_WIDE + 1, CLOUD_WIDE, mips.sd[0].length - 1), at = (c, j) => mips.sd[c][j]; return (2 * CLOUD_NOISE.z) / Math.max(0.05, Math.hypot(S.ch.reduce((s, w, c) => s + w * at(c, i), 0), S.k * at(2, m))); });
  return S;
}
// The top over a point where the pattern is x over the threshold, in shares of the thickness: 0 at the edge, below it outside the cloud, so that what goes over the edge
// can be told from what stays under it
const CLOUD_DOME_K = CLOUD_ROOM / (Math.hypot(1, CLOUD_DOME) - CLOUD_DOME), CLOUD_DOME_0 = CLOUD_DOME_K / (2 * CLOUD_DOME);   // so that the top reaches CLOUD_ROOM; its slope at the edge
const cloudTop = (S, x) => (x > 0 ? CLOUD_DOME_K * (Math.sqrt(1 - Math.exp(-S.grow * x) + CLOUD_DOME ** 2) - CLOUD_DOME) : CLOUD_DOME_0 * S.grow * x) * (1 - S.relief * smoothstep(1.5, -1.5, x + S.z));
// How far a height h under the top is from the outside of the cloud, m: straight up on the flat of a top, sideways on a steep side
const cloudIn = (S, x, h) => ((cloudTop(S, x) - h) * S.H) / Math.hypot(1, (S.H * CLOUD_DOME_0 * S.grow * Math.exp(-1.5 * S.grow * Math.max(x, 0))) / CLOUD_SIDE);
// The density, 0…1, at the share h of the thickness: between the foot and the top
function cloudRho(S, x, h) {
  const foot = S.relief > 0 ? (CLOUD_FOOT / S.H) * smoothstep(1.5, -1.5, x + S.z) : 0;
  return clamp(Math.min(cloudIn(S, x, h) / S.soft, ((h - foot) * S.H) / CLOUD_BASE_SOFT), 0, 1) * smoothstep(0, CLOUD_WISP, x);
}
// x at a place of the layer, [x, z] in widths of the texture (cloudX without the averages): for the air round the camera and for the tests
function cloudAt(S, d, wide, [u, v], n = CLOUD_NOISE.size) {
  const read = (f, N, x, y) => { x = x * N - 0.5; y = y * N - 0.5; const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, g = (p, q) => f((((j + q) % N + N) % N) * N + (((i + p) % N + N) % N)); return (g(0, 0) * (1 - a) + g(1, 0) * a) * (1 - b) + (g(0, 1) * (1 - a) + g(1, 1) * a) * b; };
  const [c, s] = CLOUD_NOISE.turn, m = CLOUD_NOISE.macro, w = n >> CLOUD_WIDE;
  return S.norm[0] * (read((o) => (S.ch[0] * d[4 * o] + S.ch[1] * d[4 * o + 2] + S.ch[2] * d[4 * o + 3]) / 255 - 0.5, n, u, v) + S.k * read((o) => wide[o], w, m * (c * u - s * v), m * (s * u + c * v))) - S.z;
}

// ── The light of a cloud ──
// Radiance of a place in a layer. sun: sunlight across the beam at the layer's height, amb: mean radiance of the sky over it, y: sine of the sun's height, up: optical depth of
// the cloud straight above the place, to: of the way toward the sun, side: 1 for a lone cloud … 0 for a closed layer. Sunlight comes through thick cloud as
// 1 / (1 + ¾ (1 − g) τ), the two-stream result for a cloud that absorbs nothing, with the asymmetry g = 0.85 of water drops; a broken
// layer gets more through its sides. The rest (0.26 of the beam from a lit face, near 0.82 / π, the least height of the sun, the ways of mixing) is ค่าประมาณ.
const CLOUD_LIT = { face: 0.26, deep: 0.1125, through: 0.75, low: 0.3, near: 8, amb: [0.32, 0.3], ambNear: 8 };
const cloudThrough = (tau, side) => 1 / (1 + CLOUD_LIT.deep * tau * (1 - 0.45 * side));
function cloudLight(sun, amb, y, up, to, side) {
  const C = CLOUD_LIT, T = cloudThrough(up, side), k = 1 - Math.exp(-to / C.near), s = C.face * (1 - k + k * Math.max(C.low, y) * C.through * T), a = 1 + (C.amb[0] + C.amb[1] * T - 1) * (1 - Math.exp(-up / C.ambNear));
  return sun.map((c, i) => c * s + amb[i] * a);
}

// ── For the shader ──
// The scene as flat arrays for `uniform vec4 name[3]` (three.js takes a plain array), in render axes: x = east, z = −north.
// A slot not used is all zeros: its cover (layA.x) or its radius (celA.z) is 0.
//   layA  cover · base m · top m · 1 / tile_m            layB  drift x, z m/s · off x, z m          kind  0 st, 1 cu, 2 ac
//   celA  x, z m · r_m · seed 0…1                        celB  base m · top m · anvil base m · anvil radius m (0, 0 = none)
//   celC  anvil lean x, z m · rain 0 or 1 · flash 0 or 1
// The place in the noise of the point (x, z) at t seconds: ((x, z) + off − drift · t) / tile_m, so the pattern moves with drift.
function cloudPack({ layers, cells }) {
  const fill = (list, f) => Array.from({ length: CLOUD_MAX }, (_, i) => (i < list.length ? f(list[i]) : [0, 0, 0, 0])).flat(), z = (x) => 0 - x;   // 0 − x: no −0
  return {
    layA: fill(layers, (l) => [l.cover, l.base_m, l.base_m + l.thick_m, 1 / l.tile_m]), layB: fill(layers, (l) => [l.drift[0], z(l.drift[1]), l.off[0], z(l.off[1])]),
    kind: Array.from({ length: CLOUD_MAX }, (_, i) => ['st', 'cu', 'ac'].indexOf(layers[i]?.kind ?? 'st')),
    celA: fill(cells, (c) => [c.e, z(c.n), c.r_m, c.seed]), celB: fill(cells, (c) => [c.base_m, c.top_m, c.anvil?.base_m ?? 0, c.anvil?.r_m ?? 0]),
    celC: fill(cells, (c) => [c.anvil?.lean[0] ?? 0, z(c.anvil?.lean[1] ?? 0), +c.rain, +c.flash]),
  };
}

// ── Lightning ──
// The light inside the storm at t seconds: { k: 0…1 brightness, x: −1…1 across the tower, y: 0…1 up it }. A pure function of
// time and seed. A picture has one storm that flashes (cell.flash), so one call a frame; two seeds at once would break the
// limit; seed is the scene's. t is real time, not the sped-up time of the simulator. still: true (prefers-reduced-motion) = no lightning.
// Time is cut into slots of FLASH.slot seconds; a slot holds one flash of one to three pulses or none, and the flash starts
// early enough that a dark second follows it. So no second ever holds more than three pulses [WC], each counted as a flash.
// A pulse is at full light for 50 ms (a frame at 20 fps cannot miss it) and gone after 200 ms, the pulses of a flash start
// 100 to 160 ms apart (real strokes come faster, this is easier on the eye), so a flash lasts about 0.3 s (0.27 s in [L14]).
// About four a minute, within the 1 to 10 of small storms [W98]. Rate, pulses and place are ค่าประมาณ.
const FLASH = { slot: 10, share: 0.65, on: 0.05, off: 0.2, gap: [0.1, 0.16], pulses: [0.5, 0.8], dark: 1, most: 3 };
function cbFlash(t, seed, still = false) {
  const out = { k: 0, x: 0, y: 0 }, i = Math.floor(t / FLASH.slot), rnd = makeRng(Math.imul(i, 0x9e3779b1) ^ seed);
  rnd();   // neighbouring seeds part after one draw
  if (still || !Number.isFinite(t) || rnd() >= FLASH.share) return out;
  const p = rnd(), n = p < FLASH.pulses[0] ? 1 : p < FLASH.pulses[1] ? 2 : 3;
  let at = rnd() * (FLASH.slot - FLASH.dark - 2 * FLASH.gap[1] - FLASH.off), k = 0;
  out.x = 2 * rnd() - 1; out.y = 0.25 + 0.5 * rnd();
  for (let j = 0; j < n; j++) {
    const d = t - i * FLASH.slot - at, a = j ? 0.5 + 0.5 * rnd() : 1;
    if (d >= 0 && d < FLASH.off) k = Math.max(k, a * (d < FLASH.on ? 1 : (1 - (d - FLASH.on) / (FLASH.off - FLASH.on)) ** 2));
    at += FLASH.gap[0] + (FLASH.gap[1] - FLASH.gap[0]) * rnd();
  }
  out.k = k;
  return out;
}
// The same as it is shown: every picture asks here, and here the limit is kept for good. cbFlash holds to it by itself only while its time runs evenly on; a
// clock may jump (a tab that was hidden), run back, or run fast, and a new report may come in the middle of a flash. So this counts what the screen really
// did: light that rises is a flash, and while FLASH.most of them began in the last second it does not rise again. A new storm (seed; null: none) first stays
// dark for a second. now: the clock on the wall, s, never that of the flight, which can be warped; still: the viewer asked for less motion.
class CbFlashGate {
  constructor() { this.own = 0; this.last = NaN; this.seed = null; this.dark = 0; this.k = 0; this.up = []; }
  at(now, seed, still = false) {
    // the gate's own clock only goes forward, by what the other one did
    if (now > this.last) this.own += now - this.last;
    if (Number.isFinite(now)) this.last = now;
    if (seed !== this.seed) { this.seed = seed; this.dark = this.own + FLASH.dark; }
    const f = cbFlash(now, seed ?? 0, still || seed === null || !Number.isFinite(now) || this.own < this.dark);
    this.up = this.up.filter((t) => this.own - t <= FLASH.dark + 0.05);
    if (f.k > this.k) { if (this.up.length < FLASH.most) this.up.push(this.own); else f.k = this.k; }
    this.k = f.k; return f;
  }
}
