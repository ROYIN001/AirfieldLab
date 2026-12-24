// ───────────────────────── Weather state: scenes, climate and METAR → simulator (pure, no DOM, no three.js) ─────────
// Plan items B10 and B11, owner's research round 4 (docs/research/04-weather.md: §2 climate, §3 METAR, §6.3–6.8 physics,
// §8 WeatherState and its mapping table, §9 presets, §10 tests). One WeatherState (§8.1), plain data that is never
// mutated, comes from a scene (sceneState), the statistics of a month and hour (climoState), a pasted report
// (metarState, readReport) or the viewer's sliders (wxEdit); wxAir, wxWind, wxWindVar, runwayInUse and cloudScene (13-clouds.js) hand it to
// the flight and the sky, wxText to the panel. The file stands before 20-flight.js and 21-metar.js: only functions here
// use their names, nothing at the top level.
// The clouds are drawn (plan P7: 13-clouds.js), and wxNotDrawn says which are left out. Not simulated yet, only stored and said: rain (P8), braking by RWYCC
// (E3), the TREND timeline; no thermal (H4) and no microburst (H1).

// ── Climate of VTBD ──
// WMO Climatological Standard Normals 1991–2020, station 48456 Don Muang Airport (WMO Member Nations 2023, NOAA NCEI
// accession 0253808, https://ncei.noaa.gov/archive/accession/0253808; §2.2, §9 `climo`), January to December: mean daily
// maximum and minimum (°C), rain (mm).
const WX_NORMALS = {
  tmax: [32.1, 33.6, 34.9, 35.8, 35.0, 34.1, 33.5, 33.3, 33.1, 32.6, 32.3, 31.6],
  tmin: [22.9, 24.1, 25.8, 26.7, 26.7, 26.5, 26.3, 26.1, 25.6, 25.4, 24.5, 22.9],
  precip_mm: [15.8, 11.5, 50.1, 91.7, 213.8, 190.7, 180.0, 183.4, 300.0, 192.4, 33.3, 11.6],
};
// Thunderstorms 2016–2025, IEM autoplot #170 (days a month with TS or VCTS) and #87 (hours with TS by local hour, all
// years added; the hourly split is of medium confidence) (§2.3, §9 `wx_iem_2016_2025`).
const WX_TS = {
  days: [0.3, 1.5, 3.1, 6.7, 12.4, 9.0, 8.2, 7.9, 13.3, 10.3, 2.3, 0.4],
  hourCount: [51, 48, 39, 33, 37, 27, 13, 6, 11, 10, 23, 38, 63, 96, 119, 139, 125, 111, 102, 110, 94, 67, 64, 54],
};
// PM2.5 in Bangkok by month, µg/m³ (Fold et al. 2020, IJERPH 17:7298, table 2, CC BY 4.0; §2.7, §9 `haze`): 2012–2018.
const WX_PM25 = [40.8, 39.1, 31.0, 26.7, 17.9, 18.0, 18.1, 17.4, 18.2, 26.6, 28.8, 39.8];
// Copied from docs/research/data/vtbd-metar-climo.json (174,872 VTBD METARs 2016–2025, Iowa Environmental Mesonet
// archive, worked by tools/climo); test/wxstate.test.mjs compares every number with that file. Rows = months, columns =
// local hours 00…23. These measured means stand in for the Parton–Logan curve of §13 item 4: the same purpose, better
// source. FU_pct is left out (two reports in ten years).
const WX_HOURLY = {
  T: [   // T_mean
    [25.9, 25.4, 24.9, 24.5, 24.2, 23.8, 23.5, 23.6, 24.8, 26.6, 28.2, 29.5, 30.4, 31, 31.3, 31.4, 31.3, 30.7, 29.6, 28.7, 28.1, 27.5, 26.9, 26.4],
    [26.8, 26.4, 26.1, 25.7, 25.3, 25, 24.8, 24.8, 26, 27.8, 29.5, 30.8, 31.8, 32.4, 32.9, 32.9, 32.7, 32.1, 30.9, 29.6, 28.8, 28.2, 27.7, 27.3],
    [28.3, 28, 27.7, 27.5, 27.3, 27.1, 26.9, 27.1, 28.5, 30.2, 31.7, 32.8, 33.6, 34.1, 34.3, 34.3, 34, 33.2, 31.8, 30.5, 29.7, 29.3, 28.9, 28.6],
    [29.1, 28.8, 28.6, 28.4, 28.1, 27.9, 27.8, 28.5, 29.8, 31.3, 32.5, 33.6, 34.2, 34.6, 34.7, 34.5, 34.2, 33.5, 32.2, 31.1, 30.4, 30, 29.7, 29.3],
    [28.8, 28.5, 28.3, 28.1, 27.9, 27.7, 27.7, 28.5, 29.8, 31, 32.2, 32.9, 33.4, 33.6, 33.7, 33.6, 33.3, 32.6, 31.6, 30.6, 30, 29.6, 29.3, 29],
    [28.5, 28.3, 28, 27.8, 27.6, 27.5, 27.5, 28.3, 29.5, 30.8, 31.7, 32.4, 32.8, 33.1, 33.2, 33.1, 32.6, 32, 31, 29.9, 29.3, 29, 28.8, 28.7],
    [27.9, 27.7, 27.5, 27.3, 27.2, 27, 27, 27.7, 28.7, 29.9, 30.8, 31.5, 32, 32.3, 32.4, 32.3, 31.9, 31.1, 30.1, 29.3, 28.8, 28.5, 28.4, 28.2],
    [27.9, 27.7, 27.5, 27.3, 27.1, 27, 27, 27.6, 28.7, 29.9, 30.9, 31.6, 32.1, 32.5, 32.7, 32.6, 31.9, 31.2, 30, 29.2, 28.7, 28.4, 28.3, 28.1],
    [27.2, 27, 26.8, 26.7, 26.5, 26.3, 26.3, 26.9, 28.1, 29.2, 30.2, 31, 31.5, 31.7, 31.8, 31.7, 31.2, 30.5, 29.5, 28.7, 28.2, 27.8, 27.6, 27.4],
    [27.1, 26.9, 26.7, 26.5, 26.3, 26.1, 26.1, 26.6, 27.8, 29, 30, 30.8, 31.2, 31.4, 31.3, 31.1, 30.7, 30, 29.2, 28.6, 28.2, 27.9, 27.5, 27.3],
    [26.9, 26.5, 26.2, 25.9, 25.7, 25.4, 25.2, 25.8, 27.1, 28.4, 29.6, 30.4, 31, 31.4, 31.5, 31.4, 31, 30.2, 29.4, 28.8, 28.4, 28, 27.6, 27.2],
    [25.8, 25.3, 24.9, 24.6, 24.2, 23.9, 23.7, 23.9, 25.2, 26.8, 28.2, 29.3, 30.1, 30.6, 30.9, 31, 30.7, 30, 29.1, 28.4, 27.9, 27.3, 26.8, 26.3],
  ],
  Td: [   // Td_mean
    [20.1, 20.2, 20.2, 20.3, 20.2, 20.1, 20, 19.9, 20, 19.9, 19.7, 19.3, 18.9, 18.7, 18.5, 18.4, 18.3, 18.3, 18.6, 19.1, 19.4, 19.7, 19.9, 20],
    [21.8, 21.9, 22, 22, 22, 22, 21.9, 21.9, 21.9, 21.6, 21.1, 20.7, 20.3, 20, 19.7, 19.6, 19.5, 19.6, 19.8, 20.4, 20.8, 21.1, 21.4, 21.7],
    [24.4, 24.4, 24.5, 24.5, 24.4, 24.4, 24.4, 24.5, 24.5, 24.1, 23.6, 23, 22.6, 22.4, 22.2, 22.1, 22.1, 22.1, 22.3, 22.9, 23.4, 23.8, 24.1, 24.4],
    [25, 25.1, 25.1, 25.2, 25.2, 25.2, 25.2, 25.3, 25.2, 24.8, 24.3, 23.9, 23.6, 23.4, 23.2, 23, 22.9, 22.8, 23, 23.5, 24, 24.4, 24.7, 24.9],
    [25.3, 25.2, 25.2, 25.2, 25.1, 25.1, 25.2, 25.4, 25.2, 25.1, 24.8, 24.6, 24.4, 24.3, 24.2, 24.1, 24.1, 24.2, 24.3, 24.5, 24.8, 25, 25.2, 25.2],
    [24.7, 24.6, 24.5, 24.5, 24.5, 24.5, 24.5, 24.6, 24.5, 24.3, 24.1, 23.9, 23.9, 23.9, 24, 23.9, 24, 24.1, 24.2, 24.4, 24.6, 24.7, 24.7, 24.7],
    [24.5, 24.5, 24.4, 24.3, 24.3, 24.3, 24.3, 24.4, 24.4, 24.3, 24.1, 24, 23.9, 23.9, 23.9, 24, 24.1, 24.2, 24.3, 24.3, 24.4, 24.4, 24.5, 24.5],
    [24.5, 24.4, 24.4, 24.3, 24.2, 24.2, 24.2, 24.3, 24.3, 24.3, 24.1, 24, 23.9, 23.9, 23.9, 24, 24, 24.1, 24.3, 24.4, 24.6, 24.6, 24.7, 24.7],
    [24.9, 24.8, 24.8, 24.7, 24.7, 24.6, 24.6, 24.8, 24.8, 24.8, 24.7, 24.6, 24.4, 24.4, 24.4, 24.4, 24.4, 24.4, 24.5, 24.7, 24.8, 24.9, 24.9, 24.9],
    [24.5, 24.5, 24.6, 24.5, 24.5, 24.5, 24.5, 24.7, 24.6, 24.5, 24.3, 24.1, 24, 23.9, 23.8, 23.7, 23.8, 23.8, 23.9, 24.1, 24.2, 24.3, 24.4, 24.4],
    [22.4, 22.4, 22.4, 22.4, 22.4, 22.3, 22.2, 22.4, 22.3, 22.3, 22.1, 21.9, 21.8, 21.8, 21.7, 21.6, 21.6, 21.6, 21.7, 21.9, 22.1, 22.2, 22.2, 22.3],
    [19.9, 19.9, 19.9, 19.8, 19.6, 19.5, 19.4, 19.5, 19.4, 19.3, 19.2, 19.2, 19.1, 19, 19, 18.9, 18.8, 18.9, 19.1, 19.4, 19.6, 19.6, 19.7, 19.7],
  ],
  kt: [   // wind_mean_kt
    [4, 3.8, 3.5, 3.4, 3.3, 3.3, 3.4, 3.7, 4.4, 5.1, 5.5, 5.9, 6.6, 6.7, 6.5, 6.4, 6.3, 6.2, 5.6, 5, 4.8, 4.8, 4.6, 4.2],
    [5.1, 4.6, 4.1, 3.8, 3.5, 3.2, 3.4, 3.7, 4.7, 5.7, 6.2, 6.6, 6.8, 7, 6.9, 6.9, 6.6, 6.7, 6.7, 6.1, 5.7, 5.5, 5.6, 5.4],
    [6.8, 6.2, 5.5, 5, 4.5, 4.2, 4.2, 4.5, 5.6, 6.4, 6.7, 6.8, 7.1, 7.4, 7.6, 7.8, 7.9, 8.1, 8.1, 7.8, 7.8, 7.7, 7.5, 7.2],
    [6.6, 6.1, 5.6, 5.2, 4.7, 4.3, 4.2, 4.5, 5.6, 6, 6.4, 6.6, 7, 7.2, 7.8, 8, 8.2, 8.3, 8.2, 7.7, 7.7, 7.6, 7.4, 6.9],
    [5.1, 4.9, 4.7, 4.3, 4.2, 4, 3.8, 4.4, 5.2, 5.7, 6.2, 6.5, 6.8, 7.5, 7.7, 7.6, 7.7, 7.6, 7.6, 7.2, 6.6, 6.3, 6.1, 5.4],
    [5.4, 5, 4.8, 4.3, 4, 3.9, 4.1, 4.6, 5.5, 6.6, 7.3, 7.7, 8, 8.2, 8.3, 8.3, 8.5, 8.4, 8.4, 7.6, 6.8, 6.2, 5.9, 5.7],
    [5.4, 5.2, 4.9, 4.6, 4.5, 4.4, 4.4, 4.9, 5.7, 6.7, 7.5, 8.1, 8.7, 8.9, 8.9, 8.9, 8.8, 8.8, 8.5, 7.5, 6.7, 6.2, 6, 5.8],
    [5.6, 5.3, 5.1, 4.9, 4.6, 4.4, 4.5, 4.8, 5.8, 6.8, 7.6, 8, 8.4, 8.7, 8.6, 8.8, 8.8, 8.7, 8.5, 7.5, 6.7, 6.1, 5.7, 5.5],
    [4.6, 4.4, 4.1, 3.9, 3.7, 3.5, 3.6, 3.9, 4.6, 5.4, 5.9, 6.4, 7, 7.2, 7.4, 7.4, 7.5, 7.5, 6.8, 6.3, 5.8, 5.3, 4.7, 4.5],
    [3.5, 3.3, 3.3, 3.2, 3.5, 3.2, 3.3, 3.7, 4.4, 4.8, 5, 5.4, 6, 6.6, 6.7, 6.8, 6.6, 6.3, 5.5, 4.9, 4.6, 4.3, 4.1, 3.8],
    [4.1, 3.8, 3.8, 3.9, 3.8, 3.9, 3.8, 4, 5, 5.3, 5.6, 6, 6.3, 6.7, 6.8, 7, 7.1, 6.8, 6, 5.1, 4.8, 4.6, 4.3, 4.1],
    [4.4, 4.2, 4.1, 4, 4.2, 4.2, 4.1, 4.2, 5, 5.2, 5.3, 5.7, 6.2, 6.5, 6.6, 6.6, 6.7, 6.7, 5.8, 4.9, 4.6, 4.6, 4.7, 4.6],
  ],
  from: [   // wind_vector_from_deg
    [62, 51, 35, 41, 38, 43, 50, 59, 69, 79, 80, 85, 79, 76, 70, 71, 65, 61, 47, 339, 309, 311, 325, 6],
    [183, 179, 171, 153, 133, 115, 104, 103, 107, 119, 126, 124, 124, 124, 136, 145, 159, 165, 175, 191, 194, 191, 188, 186],
    [187, 184, 180, 174, 163, 152, 141, 131, 143, 163, 175, 178, 182, 184, 189, 193, 189, 182, 178, 182, 188, 190, 188, 189],
    [186, 185, 180, 175, 163, 153, 143, 137, 153, 178, 189, 194, 193, 194, 192, 195, 190, 185, 180, 183, 185, 186, 185, 185],
    [190, 192, 189, 186, 180, 171, 170, 162, 181, 205, 215, 220, 221, 220, 221, 219, 206, 196, 191, 189, 189, 194, 195, 191],
    [218, 222, 225, 229, 224, 225, 223, 221, 230, 235, 240, 242, 246, 246, 244, 239, 232, 220, 211, 207, 206, 210, 212, 218],
    [226, 227, 229, 229, 230, 230, 227, 225, 232, 236, 242, 247, 252, 255, 251, 250, 245, 233, 222, 221, 221, 223, 225, 227],
    [230, 229, 230, 230, 232, 229, 226, 226, 231, 236, 241, 247, 251, 252, 254, 247, 240, 230, 222, 219, 217, 217, 222, 227],
    [228, 232, 237, 237, 238, 236, 234, 227, 235, 247, 254, 262, 268, 267, 267, 262, 245, 234, 224, 219, 214, 218, 222, 224],
    [316, 340, 324, 336, 353, 349, 8, 20, 30, 30, 32, 38, 41, 28, 21, 15, 5, 17, 44, 95, 90, 81, 81, 32],
    [22, 22, 23, 22, 19, 18, 18, 23, 34, 41, 45, 49, 49, 46, 41, 37, 34, 29, 23, 18, 24, 24, 23, 24],
    [15, 17, 19, 17, 19, 20, 25, 27, 40, 52, 53, 49, 47, 40, 37, 35, 34, 29, 21, 12, 8, 11, 13, 15],
  ],
  steady: [   // wind_vector_steadiness
    [0.1, 0.12, 0.19, 0.3, 0.43, 0.51, 0.53, 0.53, 0.56, 0.57, 0.52, 0.5, 0.5, 0.49, 0.42, 0.41, 0.38, 0.33, 0.19, 0.12, 0.18, 0.15, 0.09, 0.04],
    [0.57, 0.56, 0.54, 0.48, 0.42, 0.48, 0.56, 0.66, 0.67, 0.63, 0.55, 0.47, 0.42, 0.4, 0.34, 0.31, 0.29, 0.34, 0.41, 0.47, 0.48, 0.49, 0.53, 0.56],
    [0.87, 0.86, 0.85, 0.81, 0.76, 0.75, 0.74, 0.75, 0.74, 0.75, 0.72, 0.66, 0.62, 0.61, 0.65, 0.71, 0.73, 0.77, 0.8, 0.84, 0.85, 0.87, 0.87, 0.89],
    [0.79, 0.77, 0.72, 0.65, 0.63, 0.6, 0.57, 0.57, 0.55, 0.57, 0.6, 0.56, 0.58, 0.55, 0.55, 0.63, 0.7, 0.75, 0.76, 0.82, 0.84, 0.82, 0.82, 0.83],
    [0.65, 0.61, 0.55, 0.46, 0.38, 0.32, 0.36, 0.37, 0.42, 0.48, 0.52, 0.5, 0.47, 0.46, 0.47, 0.49, 0.57, 0.61, 0.64, 0.69, 0.7, 0.7, 0.67, 0.68],
    [0.71, 0.67, 0.67, 0.66, 0.62, 0.61, 0.54, 0.56, 0.67, 0.76, 0.78, 0.78, 0.74, 0.71, 0.68, 0.68, 0.67, 0.67, 0.72, 0.72, 0.76, 0.74, 0.77, 0.74],
    [0.7, 0.72, 0.71, 0.7, 0.71, 0.69, 0.67, 0.66, 0.71, 0.76, 0.81, 0.8, 0.8, 0.76, 0.75, 0.73, 0.69, 0.68, 0.68, 0.73, 0.74, 0.71, 0.73, 0.73],
    [0.77, 0.78, 0.77, 0.77, 0.76, 0.71, 0.7, 0.69, 0.75, 0.79, 0.8, 0.81, 0.79, 0.76, 0.74, 0.71, 0.69, 0.68, 0.7, 0.74, 0.74, 0.75, 0.76, 0.75],
    [0.57, 0.57, 0.54, 0.51, 0.47, 0.42, 0.41, 0.39, 0.42, 0.53, 0.55, 0.55, 0.51, 0.51, 0.48, 0.47, 0.44, 0.41, 0.46, 0.49, 0.54, 0.52, 0.53, 0.55],
    [0.08, 0.13, 0.18, 0.25, 0.31, 0.31, 0.35, 0.37, 0.38, 0.35, 0.3, 0.33, 0.35, 0.31, 0.29, 0.24, 0.23, 0.16, 0.12, 0.06, 0.09, 0.12, 0.11, 0.05],
    [0.59, 0.62, 0.64, 0.66, 0.71, 0.73, 0.71, 0.71, 0.72, 0.71, 0.66, 0.66, 0.68, 0.63, 0.6, 0.58, 0.58, 0.56, 0.51, 0.5, 0.49, 0.52, 0.53, 0.55],
    [0.67, 0.7, 0.7, 0.71, 0.72, 0.72, 0.67, 0.66, 0.68, 0.69, 0.66, 0.67, 0.62, 0.6, 0.61, 0.65, 0.64, 0.59, 0.5, 0.52, 0.55, 0.6, 0.63, 0.65],
  ],
  low5: [   // vis_lt5000_pct
    [0.33, 0.32, 0.49, 0.65, 1.62, 3.4, 7.13, 20.19, 18.15, 11.33, 5.17, 0.48, 0.16, 0.16, 0, 0.16, 0, 0.32, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0.18, 0.53, 2.66, 8.5, 21.75, 18.62, 9.89, 1.77, 0.18, 0, 0, 0.18, 0.35, 0, 0.35, 0, 0, 0.18, 0, 0, 0.18],
    [0.16, 0.16, 0, 0.16, 0.16, 0.16, 2.92, 7.65, 5.67, 2.28, 0.16, 0.32, 0.16, 0.33, 0.65, 0.32, 0.33, 0, 0, 0, 0, 0, 0, 0],
    [0.17, 0.17, 0.34, 0.33, 0.17, 0.5, 3.02, 4.69, 2.17, 1, 0.83, 0, 0.17, 0.83, 1.17, 1, 0.67, 0.33, 0.17, 0.17, 0, 0.17, 0, 0],
    [0.16, 0.32, 0.32, 0.16, 0.65, 0, 1.14, 0.81, 0.65, 0.32, 0.48, 0.48, 0.65, 1.13, 1.29, 1.46, 0.32, 1.13, 0.97, 0.49, 0.32, 0, 0.81, 0.32],
    [0, 0, 0.17, 0.33, 0.17, 0.17, 0.17, 0.17, 0, 0, 0.17, 0.33, 0.33, 0.33, 0.83, 0.83, 0.5, 0.33, 1.5, 1.01, 0.33, 0.33, 0, 0.33],
    [0.16, 0.48, 0.32, 0, 0, 0, 0.32, 0.16, 0.16, 0.32, 0.16, 0.16, 0.48, 0.32, 1.13, 0.65, 0.65, 2.42, 2.26, 0.65, 0.32, 0.16, 0, 0],
    [0.32, 0.16, 0, 0, 0, 0, 0.16, 0.49, 0.32, 0.32, 0, 0.16, 0.16, 0.81, 0.16, 0.32, 1.62, 1.77, 2.26, 0.65, 0.81, 0.32, 0.16, 0.65],
    [0.83, 0.83, 0.5, 0.17, 0.34, 0.84, 1.34, 2.5, 0.83, 0.83, 0.5, 0.17, 1.17, 0.5, 0.67, 0.83, 1.33, 1.84, 1.67, 1, 1.51, 1.17, 0.33, 0.33],
    [0.32, 0.16, 0.49, 0.32, 0.32, 0.49, 1.14, 1.46, 0.97, 0.32, 0.32, 0.32, 0.81, 1.62, 0.49, 1.29, 0.16, 0.97, 0.48, 0.16, 0.32, 0.48, 0.16, 0.49],
    [0.17, 0, 0, 0, 0, 0, 2.34, 2.68, 1.17, 0.17, 0, 0, 0, 0, 0, 0.17, 0.33, 0.17, 0.17, 0, 0.33, 0.17, 0, 0],
    [0, 0.65, 0.65, 0.65, 0.65, 1.29, 2.91, 7.43, 6.61, 2.1, 0.97, 0.16, 0.16, 0.32, 0.32, 0.32, 0, 0, 0.32, 0.16, 0.16, 0.48, 0, 0],
  ],
  br: [   // BR_pct
    [0.65, 0.65, 0.49, 1.78, 3.9, 8.27, 16.37, 27.95, 23.5, 14.56, 6.79, 3.23, 0.65, 0, 0, 0, 0, 0, 0.16, 0.32, 0, 0, 0.32, 0.65],
    [0.71, 0.89, 1.06, 1.24, 3.37, 7.64, 14.16, 28.7, 24.82, 13.43, 3.89, 0.71, 0, 0.35, 0.35, 0.18, 0.18, 0, 0, 0, 0, 0.18, 0.35, 0.35],
    [0.32, 0.16, 0, 0.16, 0.49, 1.46, 6.66, 13.19, 7.78, 3.25, 0.16, 0.16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.32],
    [0.17, 0.33, 0.67, 0.67, 0.83, 1.34, 7.71, 8.71, 5.02, 1.5, 0.67, 0.17, 0, 0, 0.17, 0, 0, 0, 0.33, 0, 0, 0, 0, 0],
    [0, 0, 0, 0.16, 0.49, 0, 3.58, 2.76, 0.97, 0.16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.33, 0.33, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0.32, 0.32, 0.32, 0.81, 0.65, 0.48, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.48, 0.97, 0.32, 0.16, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0.17, 0.17, 0.17, 0.84, 1, 3.34, 3.84, 2.5, 1.34, 0.67, 0, 0, 0, 0, 0, 0, 0.17, 0.33, 0, 0, 0, 0, 0],
    [0, 0.32, 0.49, 0.65, 0.97, 1.13, 5.04, 5.66, 2.74, 1.13, 0, 0.16, 0.16, 0, 0.16, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0.17, 0.83, 1.67, 4.68, 7.2, 3.01, 0.84, 0.33, 0.17, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0.32, 1.13, 1.45, 1.78, 1.78, 2.26, 6.15, 11.95, 8.55, 4.03, 1.3, 0.48, 0.16, 0.32, 0.32, 0.32, 0.48, 0.65, 0.65, 0.48, 0.16, 0.32, 0.32, 0.48],
  ],
  hz: [   // HZ_pct
    [0, 0, 0.16, 0.32, 0.32, 0, 0.32, 1.13, 1.94, 3.07, 2.1, 0.65, 0.16, 0, 0, 0, 0, 0, 0.32, 0.16, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.35, 1.43, 2.13, 3, 1.06, 0.35, 0.35, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.32, 0.81, 0.97, 0.81, 0.48, 0, 0.32, 0.33, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0.33, 0.5, 0.17, 0, 0, 0, 0, 0, 0.17, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.17, 0, 0, 0, 0, 0.17, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0.16, 0.32, 0.65, 1.13, 0.32, 0.32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ],
  ra: [   // RA_pct
    [0.33, 0.32, 0.81, 0.97, 1.79, 1.94, 1.3, 1.78, 0.97, 0.65, 1.29, 1.29, 0.65, 0.97, 1.29, 0.97, 0.65, 0.49, 0.32, 0.16, 0.65, 0.48, 0.49, 0.81],
    [0.53, 0.53, 0.53, 0.71, 0.89, 0.89, 0.18, 1.43, 1.42, 0.18, 0.53, 0.35, 0.53, 0.71, 0.89, 3.72, 2.3, 1.24, 0.53, 0.71, 0.53, 0.71, 0.71, 0.71],
    [0.49, 0.32, 0.33, 1.13, 1.46, 0.98, 0.81, 1.3, 0.81, 2.28, 1.94, 2.9, 3.08, 2.93, 3.58, 4.38, 1.63, 0.81, 0.49, 0.65, 0.65, 0.32, 0.81, 0],
    [2.67, 2.33, 1.84, 1.84, 1.17, 0.84, 1.34, 1.17, 2.34, 2.84, 2.33, 3.51, 4.83, 6.84, 7.68, 8.5, 5, 5.33, 4.34, 3, 2.51, 2, 2.34, 3.19],
    [8.1, 9.06, 8.24, 5.65, 5.67, 7.13, 5.2, 4.21, 4.05, 2.91, 4.2, 7.42, 7.92, 10, 12.58, 9.72, 11.02, 9.69, 11, 11.17, 10.36, 9.39, 8.09, 8.75],
    [10.18, 10, 12.04, 9.17, 8.85, 6.57, 3.85, 3.17, 2.83, 3, 2.5, 4.01, 4.84, 6.34, 7.01, 9, 11.35, 8.85, 11, 14.24, 14.33, 13.04, 11, 9.68],
    [15.99, 15.81, 14.86, 13.87, 9.71, 8.58, 8.56, 6.77, 4.85, 4.52, 5.01, 5.65, 6.79, 7.59, 9.52, 11.13, 12.76, 16.61, 19.39, 18.71, 17.9, 16.45, 15, 14.89],
    [18.42, 17.1, 14.35, 13.89, 8.41, 7.12, 6.45, 5.83, 4.2, 4.03, 3.57, 4.36, 5.01, 6.65, 7.94, 9.89, 14.05, 15.32, 19.06, 21.94, 19.84, 20.87, 18.39, 19.22],
    [20.53, 20.67, 22.37, 20.83, 17.65, 11.87, 10.7, 9.02, 6.33, 4.51, 5.37, 6.18, 8.19, 10.89, 10.5, 15.36, 15.33, 16.05, 19.9, 23.58, 25.42, 27.76, 26.25, 23.21],
    [10.21, 9.4, 9.58, 9.05, 8.75, 8.58, 7.32, 6.8, 4.68, 6.32, 4.71, 5.66, 7.43, 10.5, 11.22, 11.61, 12.26, 11.65, 12.44, 12.12, 14.19, 13.89, 12.1, 10.52],
    [2.84, 1.17, 2.18, 2.34, 1.5, 0.67, 0.67, 1.17, 0.67, 1.17, 1.17, 1.17, 1, 1.67, 2.84, 1.84, 3.17, 4.01, 3.34, 2.67, 3.85, 3.02, 3.18, 2.84],
    [1.13, 1.13, 0.81, 0.48, 0.48, 0.48, 1.29, 0.81, 0.97, 0.97, 0.81, 0.65, 0.65, 0.32, 0.65, 0.81, 1.45, 1.13, 0.81, 1.29, 1.13, 1.45, 1.45, 0.81],
  ],
  ts: [   // TS_pct
    [0, 0, 0, 0, 0, 0.32, 0.32, 0.16, 0, 0, 0, 0, 0.16, 0.16, 0, 0, 0, 0.16, 0, 0, 0, 0, 0, 0],
    [0.36, 0.35, 0.35, 0, 0, 0, 0, 0.18, 0.53, 0, 0, 0, 0, 0.35, 0.35, 2.12, 0.53, 0.53, 0.18, 0.18, 0.18, 0, 0.18, 0.35],
    [0.32, 0.32, 0.33, 0.49, 0.81, 0.33, 0, 0, 0.16, 0.33, 0.32, 0.65, 0.32, 0.65, 1.3, 1.78, 1.14, 0.33, 0.16, 0.32, 0.16, 0, 0, 0],
    [0.83, 0.5, 0.17, 0.17, 0.83, 0.67, 0, 0, 0, 0.5, 1, 1.84, 2.67, 4.01, 3.67, 4.5, 3.17, 2, 0.83, 0.83, 0.5, 0.5, 0.67, 1.01],
    [1.62, 1.62, 1.29, 0.65, 1.62, 1.62, 0.81, 0.81, 0.65, 0.65, 1.94, 2.74, 2.91, 5.81, 6.61, 6, 4.05, 2.26, 2.75, 3.4, 2.1, 1.78, 2.1, 1.46],
    [1.17, 2, 2.01, 1.5, 1.67, 0.67, 0.5, 0, 0.33, 0.33, 0.5, 0.84, 0.67, 1.34, 1.84, 2, 2.5, 2.17, 3.17, 3.35, 2.83, 2.68, 2.67, 1.84],
    [0.81, 1.61, 0.97, 0.16, 0.32, 0.49, 0, 0, 0, 0.32, 0.32, 0.32, 1.29, 1.78, 3.06, 2.58, 1.78, 3.39, 2.58, 2.1, 1.61, 0.81, 0.65, 0.81],
    [1.45, 0.48, 0.16, 0.65, 0.16, 0.16, 0.32, 0, 0.32, 0, 0.16, 0.48, 1.13, 1.46, 2.27, 0.49, 3.55, 3.23, 3.39, 3.06, 3.23, 2.1, 1.61, 0.97],
    [3.34, 2.17, 2, 0.83, 0.5, 0.67, 0.5, 0, 0.33, 0, 0.5, 0.83, 2.01, 2.85, 4, 4.84, 5.5, 5.85, 5.69, 5.69, 5.35, 2.68, 2.51, 3.34],
    [1.78, 1.94, 0.97, 1.45, 1.3, 0.65, 0.49, 0.32, 0.16, 0, 0.16, 0.16, 2.1, 4.04, 3.74, 5, 3.55, 2.91, 3.23, 2.42, 1.61, 2.91, 2.58, 1.13],
    [0.33, 0, 0.5, 0.17, 0, 0.17, 0.17, 0, 0, 0, 0, 0, 0, 0.33, 0.5, 0.67, 0.17, 1.17, 0.33, 0.33, 1, 1.34, 1, 0.33],
    [0.16, 0.16, 0, 0, 0.32, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.32, 0.32, 0, 0, 0, 0],
  ],
};
// The same file by month. rose: % of all reports by sector (30° wide, centred on 360, 030 … 330) and speed (WX_ROSE_KT);
// calm (00000KT) and VRB make up the rest of the 100 %. low…: % of reports under 5,000, 3,000, 1,500 and 1,000 m.
const WX_MONTHLY = {
  tmax: [31.8, 33.5, 35.1, 35.8, 35.1, 34.2, 33.3, 33.5, 32.9, 32.4, 32.1, 31.4],
  tmaxP95: [34, 36, 37, 39, 38, 36, 35, 36, 35, 34, 34, 34],
  qnh: [1012.2, 1012.1, 1010.1, 1008.8, 1007.5, 1007.1, 1006.6, 1006.8, 1007.7, 1009.5, 1011, 1012.4],
  qnhP05: [1008, 1008, 1006, 1005, 1004, 1004, 1003, 1003, 1004, 1005, 1007, 1009],
  qnhP95: [1017, 1017, 1014, 1013, 1011, 1010, 1010, 1010, 1011, 1013, 1014, 1017],
  calm: [8.61, 6.82, 2.51, 3.63, 6.32, 5.97, 5.26, 4.85, 7.99, 8.79, 7.24, 6.35],
  vrb: [5.92, 5.16, 3.25, 4.1, 4.43, 2.88, 2.87, 2.92, 5.26, 6.81, 5.8, 5.96],
  head03: [68.6, 42.86, 16.92, 19.64, 22.36, 11.44, 10.71, 9.56, 28.12, 63.92, 86.5, 90.53],
  low5: [2.92, 2.72, 0.9, 0.75, 0.6, 0.35, 0.47, 0.48, 0.92, 0.59, 0.33, 1.1],
  low3: [0.55, 0.68, 0.12, 0.15, 0.15, 0.17, 0.2, 0.18, 0.22, 0.14, 0.06, 0.17],
  low1500: [0.04, 0.11, 0.01, 0.03, 0.03, 0.03, 0.03, 0.02, 0.06, 0.03, 0.01, 0],
  low1000: [0.03, 0.07, 0.01, 0.01, 0.01, 0, 0.01, 0, 0.03, 0.01, 0, 0],
  noCloud: [34.33, 27.35, 8.92, 3.09, 0.55, 0.61, 0.2, 0.53, 0.5, 3.5, 14.13, 33.26],
  base: [3000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 2000, 3000],
  rose: [   // rose12_pct
    [[1.33, 4.68, 2.26, 0.44, 0, 0], [2.11, 4.57, 2.73, 0.15, 0, 0], [2.72, 5.37, 2.15, 0.13, 0, 0], [1.67, 4.76, 4.3, 0.96, 0.01, 0], [2.66, 6.36, 2.25, 0.13, 0, 0], [1.38, 2.44, 0.64, 0.03, 0, 0], [1.52, 4.22, 1.99, 0.21, 0, 0], [0.78, 2.73, 1.11, 0.18, 0, 0], [0.18, 0.87, 0.33, 0.03, 0, 0], [0.16, 0.9, 0.25, 0.01, 0, 0], [0.51, 2.4, 0.59, 0, 0, 0], [1.13, 5.58, 3.28, 0.31, 0, 0]],
    [[0.55, 1.76, 0.75, 0.05, 0, 0], [1.11, 2.46, 0.94, 0.02, 0, 0], [1.74, 3.94, 2.02, 0.3, 0, 0], [1.22, 3.7, 3.89, 1.26, 0.03, 0], [2.88, 6.75, 2.33, 0.28, 0, 0], [1.87, 3.69, 1.01, 0.03, 0, 0], [1.42, 9.58, 10.07, 0.85, 0, 0], [0.76, 4.7, 5.92, 0.63, 0, 0], [0.09, 0.84, 0.66, 0.04, 0, 0], [0.16, 0.68, 0.35, 0.03, 0, 0], [0.31, 1.51, 0.32, 0.04, 0, 0], [0.54, 2.35, 1.43, 0.18, 0, 0]],
    [[0.22, 0.51, 0.26, 0.01, 0.01, 0], [0.41, 0.89, 0.43, 0.02, 0, 0], [0.68, 1.58, 0.74, 0.14, 0.03, 0.01], [0.57, 2.37, 1.37, 0.18, 0.01, 0], [1.58, 5.61, 1.8, 0.12, 0.01, 0], [1.29, 6.04, 2.7, 0.11, 0, 0], [1.07, 11.88, 24.8, 2.95, 0, 0], [0.47, 4.75, 11.84, 2.06, 0.01, 0], [0.14, 0.77, 0.82, 0.11, 0.01, 0], [0.05, 0.47, 0.32, 0.03, 0, 0], [0.09, 0.49, 0.22, 0.05, 0, 0], [0.21, 0.73, 0.22, 0.01, 0, 0]],
    [[0.43, 0.83, 0.47, 0.12, 0.01, 0], [0.63, 1.14, 0.79, 0.2, 0.01, 0], [1.06, 1.76, 0.68, 0.14, 0.01, 0.01], [0.79, 2.14, 0.84, 0.16, 0, 0.01], [1.83, 4.82, 1.33, 0.16, 0.04, 0.01], [1.38, 4.87, 2.87, 0.31, 0.01, 0.01], [1.21, 8.85, 21.63, 3.92, 0.01, 0], [0.77, 4.33, 10.15, 2.39, 0.03, 0.01], [0.19, 1.45, 2.05, 0.26, 0.01, 0.01], [0.15, 0.97, 0.91, 0.12, 0.01, 0], [0.17, 0.72, 0.36, 0.04, 0, 0], [0.3, 0.78, 0.47, 0.07, 0.01, 0.01]],
    [[0.36, 0.78, 0.32, 0.03, 0.01, 0], [0.8, 1.26, 0.33, 0.07, 0, 0], [1.34, 1.69, 0.35, 0.07, 0.03, 0.01], [1.38, 2.37, 0.73, 0.16, 0.03, 0], [2.39, 5.45, 1.81, 0.3, 0.01, 0.01], [1.61, 4.24, 2.62, 0.33, 0.02, 0], [1.62, 6.21, 9.78, 1.56, 0, 0], [1.33, 5.97, 6.84, 1.73, 0.03, 0.01], [0.45, 3.22, 5.28, 1.29, 0.07, 0.01], [0.36, 2.2, 3.65, 1.31, 0.07, 0.01], [0.28, 1.2, 1.4, 0.28, 0.01, 0], [0.33, 1.1, 0.63, 0.09, 0.02, 0]],
    [[0.17, 0.4, 0.1, 0.03, 0.01, 0], [0.33, 0.2, 0.09, 0.02, 0, 0], [0.7, 0.58, 0.08, 0.01, 0, 0], [0.88, 1.2, 0.17, 0.03, 0.01, 0], [2.29, 3.07, 0.56, 0.03, 0, 0], [1.74, 2.57, 1.29, 0.19, 0.01, 0], [1.49, 5, 5.33, 0.8, 0, 0], [1.61, 7.8, 9.06, 1.91, 0.08, 0.01], [0.45, 6.3, 11.15, 2.36, 0.15, 0.03], [0.23, 4.21, 8.13, 2.93, 0.11, 0.02], [0.22, 1.12, 2.06, 0.54, 0.01, 0.01], [0.17, 0.54, 0.42, 0.1, 0.03, 0]],
    [[0.11, 0.37, 0.11, 0.03, 0, 0], [0.24, 0.28, 0.09, 0.01, 0, 0], [0.46, 0.65, 0.05, 0, 0, 0], [0.71, 1.12, 0.15, 0.01, 0, 0], [2.03, 2.5, 0.63, 0.03, 0, 0], [1.58, 2.55, 1.04, 0.12, 0, 0], [1.67, 4.46, 3.53, 0.38, 0, 0], [1.68, 7.85, 7.02, 1.22, 0.06, 0.02], [0.63, 7.57, 12.93, 3.6, 0.18, 0.03], [0.29, 3.58, 8.4, 6.22, 0.34, 0.02], [0.24, 1.12, 1.87, 0.69, 0.03, 0], [0.22, 0.59, 0.44, 0.11, 0.01, 0]],
    [[0.09, 0.31, 0.15, 0.01, 0, 0], [0.22, 0.32, 0.05, 0, 0, 0], [0.57, 0.38, 0.07, 0.02, 0, 0], [0.72, 0.73, 0.06, 0.01, 0, 0], [2.06, 2.26, 0.36, 0.08, 0.01, 0], [1.68, 2.26, 0.77, 0.07, 0.02, 0], [1.76, 4.49, 3.45, 0.72, 0, 0], [1.59, 8.44, 7.72, 1.62, 0.03, 0], [0.36, 7.54, 14.44, 3.67, 0.15, 0.01], [0.25, 3.5, 9.09, 4.28, 0.16, 0.01], [0.14, 1.14, 2.17, 0.67, 0.05, 0.01], [0.14, 0.77, 0.51, 0.06, 0, 0]],
    [[0.68, 1.53, 0.65, 0.05, 0, 0], [0.89, 1.34, 0.43, 0.08, 0.01, 0], [1.11, 1.49, 0.35, 0.04, 0.01, 0], [1.39, 1.78, 0.41, 0.05, 0.02, 0], [2.52, 3.68, 0.71, 0.05, 0, 0], [1.75, 2.9, 0.94, 0.14, 0.01, 0], [1.77, 3.73, 2.75, 0.49, 0, 0], [1.88, 5.45, 3.38, 0.64, 0.03, 0], [0.54, 5.61, 7.36, 1.48, 0.06, 0], [0.68, 4.21, 7.26, 2.41, 0.07, 0.01], [0.72, 3.09, 2.67, 0.56, 0.02, 0], [0.58, 2.75, 1.42, 0.11, 0.01, 0]],
    [[1.7, 4.16, 1.82, 0.23, 0, 0], [2.13, 5.47, 3.54, 0.29, 0.01, 0], [2.58, 5.29, 2.11, 0.13, 0.01, 0], [1.58, 3.59, 1.83, 0.27, 0.02, 0], [2.8, 4.11, 1.58, 0.13, 0.03, 0], [1.4, 2.22, 0.41, 0.09, 0, 0], [1.3, 2.03, 0.58, 0.12, 0, 0.01], [1.39, 2.6, 1.1, 0.17, 0.01, 0], [0.49, 2.43, 1.52, 0.26, 0.01, 0], [0.44, 2.89, 1.79, 0.28, 0.01, 0], [1.15, 3.87, 1.36, 0.06, 0, 0], [1.38, 5.31, 2.15, 0.16, 0, 0]],
    [[1.87, 6.06, 4.48, 0.81, 0.03, 0], [2.76, 10.45, 7.33, 1.07, 0.15, 0], [2.97, 7.51, 3.36, 0.2, 0.02, 0.01], [1.46, 4.17, 3.18, 0.47, 0.02, 0], [1.85, 3.66, 1.53, 0.13, 0.01, 0], [0.7, 0.69, 0.15, 0.02, 0, 0], [0.53, 0.49, 0.06, 0.02, 0, 0], [0.6, 0.88, 0.18, 0.08, 0, 0], [0.29, 0.64, 0.36, 0.03, 0, 0], [0.27, 1.08, 0.23, 0.01, 0, 0], [0.64, 2.36, 0.26, 0.01, 0, 0], [1.27, 6.23, 3.19, 0.11, 0, 0]],
    [[1.68, 7.24, 4.45, 0.52, 0, 0], [2.59, 9.64, 6.54, 0.63, 0, 0], [2.58, 7.13, 3.35, 0.18, 0, 0], [1.29, 4.73, 3.59, 0.37, 0, 0], [1.74, 5.01, 1.4, 0.05, 0, 0], [0.55, 0.63, 0.05, 0.01, 0, 0], [0.41, 0.48, 0.07, 0.01, 0, 0], [0.25, 0.44, 0.05, 0, 0, 0], [0.08, 0.16, 0.08, 0, 0, 0], [0.15, 0.48, 0.02, 0, 0, 0], [0.62, 2.85, 0.49, 0, 0, 0], [1.43, 8.63, 4.76, 0.26, 0, 0]],
  ],
};
const WX_ROSE_KT = [[1, 3], [4, 6], [7, 10], [11, 16], [17, 21], [22, 28]];   // the last class is open (22+): 28 is an estimate
// Median visibility (m) of the reports with each phenomenon (same file, vis_by_phenomenon_m)
const WX_VIS_MEDIAN = { FG: 500, '+RA': 2000, BR: 5000, HZ: 5000, TS: 8000, RA: 9000 };
// BR or HZ: the humidity between the two (rh_by_phenomenon_pct: BR 77.6 % at its 10th percentile, HZ 78.4 % at its 90th)
const WX_BR_RH = 78;
const WX_MONTH_TH = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const WX_TZ_MS = 7 * 3600e3;   // Thai time, UTC+7

// ── Small helpers ──
// Wind along and across a runway of true heading hdgDeg, kt: head + = headwind, cross + = from the right (WND-1…WND-3).
function windOnRunway(fromDeg, kt, hdgDeg) {
  const a = (fromDeg - hdgDeg) * DEG;
  return { head: kt * Math.cos(a), cross: kt * Math.sin(a) };
}
// The runway in use from the surface wind: 03L when the north-easterly gives it more than 3 kt of headwind, else 21R (AIP
// preferential). The page's old inUse(), moved here unchanged; plan item H6 replaces it.
const runwayInUse = (wind) => (windOnRunway(wind.fromDeg, wind.kt, RWY_END['03L'].hdg).head > 3 ? '03L' : '21R');
// The runway in use and why, in Thai: the wind along it (whole kt); a VRB wind (vrb) has none, its fromDeg only stands in for
// the simulator. 21R keeps up to 3 kt of tailwind by the rule above.
function runwayWhy(wind) {
  const id = runwayInUse(wind), kt = Math.round(wind.kt), h = Math.round(windOnRunway(wind.fromDeg, wind.kt, RWY_END[id].hdg).head);
  return `${id} · ${!kt ? 'ลมสงบ' : wind.vrb ? `ลมทิศไม่แน่นอน ${kt} kt` : h > 0 ? `ลมปะทะหน้า ${h} kt` : h < 0 ? `ลมส่งท้าย ${-h} kt (เล็กน้อย ยังใช้ได้)` : `ลมขวาง ${kt} kt`}`;
}

// Haze (§6.8; β = β_R + 1e-6·E·PM2.5·f(RH), f = ((100 − RH)/60)^−γ with RH held to 40…95 %; VIS-4…VIS-7). E 4 m²/g and
// γ 0.5 are estimates (ค่าประมาณ). It never makes fog by itself: FG takes the reported visibility.
const HAZE_MODEL = { betaR: 10.884e-6, E: 4.0, gamma: 0.5, rh0: 40, rhMax: 95 };
const hazeGrowth = (rh) => Math.pow((100 - clamp(rh, HAZE_MODEL.rh0, HAZE_MODEL.rhMax)) / (100 - HAZE_MODEL.rh0), -HAZE_MODEL.gamma);
const hazeBeta = (pm25, rh) => HAZE_MODEL.betaR + 1e-6 * HAZE_MODEL.E * pm25 * hazeGrowth(rh);   // 1/m
const hazeMor = (pm25, rh) => LN20 / hazeBeta(pm25, rh);                                          // MOR, m
const hazePm25 = (mor, rh) => Math.max(0, (morBeta(mor) - HAZE_MODEL.betaR) / (1e-6 * HAZE_MODEL.E * hazeGrowth(rh)));   // the PM2.5 that would give this MOR
// Lifting condensation level, m above the ground: 125 m per °C of T − Td (Lawrence 2005; §2.5, CLD-1). VTBD's reported
// bases sit at about 60 % of it (§2.5), so clouds take the reported or median base; the viewer may choose it for a base that no report gives (cloudBaseFt, 13-clouds.js).
const lclM = (tC, tdC) => 125 * Math.max(0, tC - tdC);

// Limits of a report the sim can use (our choice, ค่าประมาณ). A pressure or temperature outside its range counts as missing
// (QNH: about the lowest and highest sea-level pressures ever measured); a visibility is held to 50 m … 40 km, the
// clearest day of the page; a mean wind over 40 kt is held to 40 kt, because the log law makes it 66 kt at 300 m, the
// approach speed of the light aircraft (the strongest gust at VTBD in 2016–2025 was 48 kt, §2.6).
const WX_LIMIT = { qnh: [870, 1085], temp: [-60, 60], vis: [50, 40000], kt: 40, gust: 60 };

// ── Building a state ──
const wxGroup = (code) => metarWxGroup(code, METAR_RX.wx);
// at the aerodrome and over the whole of it (not VCFG, nor shallow or patchy fog): what can set the visibility
const wxHere = (g) => g.int !== 'VC' && !['MI', 'BC', 'PR'].includes(g.desc);
const wxObscures = (g) => wxHere(g) && g.ph.some((p) => ['FG', 'BR', 'HZ', 'FU'].includes(p));
const wxHazy = (codes) => codes.some((c) => ['BR', 'HZ', 'FU'].includes(c));
// Ceiling, ft: the vertical visibility, else the lowest BKN or OVC, else Infinity (metarCeilingFt on a state)
const wxCeilingFt = (s) => metarCeilingFt({ clouds: s.clouds, obscured: s.vv_ft !== null, vv_ft: s.vv_ft });

// Turbulence intensity by regime (§6.4 table and §9 byRegime_W20_kt_ESTIMATE; every number here is ค่าประมาณ), the
// largest that applies, at most 45 kt (MIL-F-8785C severe):
//   ts          thunderstorm at the field or in the vicinity (TS or VCTS now): 30 kt, the low end of 30–45
//   gust        a reported gust: σu = (G − U)/3 (metarGustSigmaKt), W20 from the MIL-F-8785C σu at 10 m (Wind.lowAlt)
//   convective  hot afternoon, 11–17 LT, T ≥ 32 °C (our threshold: §3.2 ค reports VRB05G16KT at 33 °C), no BKN, OVC or VV,
//               no rain: 15 kt, also with no mean wind (WND-10)
//   stable      a light wind (≤ 5 kt) in fog (the table's row is calm air with fog) or between 19 and 08 LT, when the
//               wind has dropped (§2.6): min(U10, 5)
//   mechanical  otherwise max(U10, 5): the §8.1 example, 15 kt at 21 LT, gives W20 15
function wxW20(s) {
  const g = s.wx.map(wxGroup).filter(Boolean), U = s.wind.kt, out = [];
  const stable = U <= 5 && (g.some((w) => wxHere(w) && w.ph.includes('FG')) || s.localMin < 8 * 60 || s.localMin >= 19 * 60);
  out.push(stable ? [Math.min(U, 5), 'stable'] : [Math.max(U, 5), 'mechanical']);
  if (s.localMin >= 11 * 60 && s.localMin < 17 * 60 && s.oat_C >= 32 && wxCeilingFt(s) === Infinity && !g.some((w) => w.int !== 'VC' && w.ph.some((p) => METAR_PRECIP.includes(p)))) out.push([15, 'convective']);
  const su = metarGustSigmaKt(s);
  if (su !== null) out.push([su / (Wind.lowAlt(10 / FT, 1).su / KT), 'gust']);
  if (g.some((w) => w.desc === 'TS')) out.push([30, 'ts']);
  const [W20, regime] = out.reduce((a, b) => (b[0] > a[0] ? b : a));
  return { W20kt: Math.min(W20, 45), regime };
}
// From this W20 on the setup pane calls the landing a danger: moderate turbulence (MIL-F-8785C). ค่าประมาณ from 20 straight-in
// autolands per wind of the trainer and the light types (10 of an airliner), 15 to 40 kt with gusts up to 20 kt more, along
// and across 21R, 23 and 24 Dec 2026. From 30 kt up a wind crashed up to 12 of 20 on c172s, da40d and da40_180, up to 3 on the
// others, and failed the pass mark in 4 to 20 of every one's. At 26 kt and less: up to 2 of 20. The airliners' own laws crashed
// the 737 only, from 35 kt across the runway (up to 8 of 10), but failed the pass mark in 1 of 3 from 30 kt up, 2 of 3 from 36
const WX_ROUGH_W20 = 30;

// The state from its measured parts (§8.1), with everything that follows from them: rain rate, haze, runway, turbulence
// and imc. pm25 null = the PM2.5 that matches the visibility under BR, HZ or FU (§8.2), else the month's mean.
// imc: ground visibility under 5 km or ceiling under 1,500 ft, the limits under which no VFR flight may land in a control
// zone without a clearance (ICAO Annex 2 §4.2; AIP Thailand ENR 1.2 §2, AIRAC 29 OCT 2026). A training flight in such a
// state is judged at 1,000 ft too (Flight option imc) and no circuit is flown in it (circuitRefused, 22-circuit.js).
function wxMake(p, pm25 = null) {
  const rh = Math.min(100, relHumidity(p.oat_C, p.dew_C)), now = { wx: p.wx.map(wxGroup).filter(Boolean), recent: p.recent.map((c) => metarWxGroup('RE' + c, METAR_RX.recent)).filter(Boolean) };
  const s = {
    id: p.id, source: p.source, label: p.label, station: p.station ?? 'VTBD', issued: p.issued ?? null, month: p.month, day: p.day ?? 15, localMin: p.localMin,
    qnh_hPa: p.qnh_hPa, oat_C: p.oat_C, dew_C: p.dew_C,
    wind: { fromDeg: 0, kt: 0, gustKt: null, varFrom: null, varTo: null, vrb: false, ...p.wind }, turbulence: null,
    visibility_m: p.visibility_m, visMin: p.visMin ?? null, rvr: p.rvr ?? [], wx: p.wx, rain_mmh: metarRainMmh(now),
    haze: { pm25: pm25 ?? (wxHazy(p.wx) ? hazePm25(p.visibility_m, rh) : WX_PM25[p.month - 1]), rh }, clouds: p.clouds, cb: p.cb ?? [], vv_ft: p.vv_ft ?? null,   // cb: the CB and TCU groups the cloud slider took out of clouds (wxEdit)
    runway: { ...metarRunway(now), waterDepth_mm: null }, recent: p.recent, trend: p.trend ?? [], hazards: { microburst: null },
    imc: false, filled: p.filled ?? [], raw: p.raw ?? null, edited: p.edited ?? false,
    visOp: p.visOp ?? '',   // 'P': the report gave only a lower bound (9999, CAVOK, P6SM)
  };
  s.turbulence = { ...wxW20(s), thermal: { wStar: 0, zi: 0 } };   // no thermal yet (plan H4)
  s.imc = s.visibility_m < 5000 || wxCeilingFt(s) < 1500;
  return s;
}
// The same limits on the clouds as the picture has them (rule: the viewer's choice for a base that no report gives, cloudReported): an overcast of the
// slider at an LCL of 700 ft is IMC to see, so the brief, the circuits and the gates of a flight go by this. Under 'metar' it is s.imc.
const wxCeiling = (s, rule = 'metar') => cloudReported(s, rule).filter((c) => c.amt === 'BKN' || c.amt === 'OVC').reduce((a, b) => (a && a.base_ft <= b.base_ft ? a : b), null);
const wxImc = (s, rule = 'metar') => s.visibility_m < 5000 || (wxCeiling(s, rule)?.base_ft ?? Infinity) < 1500;

// The obscuration code a visibility calls for (Annex 3 App. 3 as summarised in §3.3: FG under 1,000 m, BR 1,000–5,000 m,
// HZ and FU at most 5,000 m): takes away or changes the ones that no longer fit (freezing fog as fog, none twice), adds BR or
// HZ (by humidity) when nothing in the codes explains 5,000 m or less.
function wxFitCodes(codes, vis, rh) {
  const out = codes.filter((c) => vis <= 5000 || !wxObscures(wxGroup(c))).map((c) => (c === 'BR' && vis < 1000 ? 'FG' : /^(FZ)?FG$/.test(c) && vis >= 1000 ? 'BR' : c)).filter((c, i, a) => a.indexOf(c) === i);
  const why = out.map(wxGroup).some((g) => wxHere(g) && g.ph.length > 0);
  return vis > 5000 || why ? out : [...out, rh < WX_BR_RH ? 'HZ' : vis < 1000 ? 'FG' : 'BR'];
}

// ── The four scenes of §9 `presets` (microburst_training waits for plan H1). ──
// Two are the reports they come from (printed in §3.2, exact minute and day); the others are the preset's own numbers on
// day 15 at its localHour. hot_apr_afternoon's thermal (w* 2.0 m/s, zi 1,200 m) waits for plan H4: thermal stays 0.
// about: the end of the source line.
const WX_SCENES = [
  { id: 'cool_jan_morning_haze', label: 'เช้าฤดูหนาว หมอกน้ำค้างปนฝุ่น', month: 1, localMin: 7 * 60, qnh_hPa: 1012.5, oat_C: 23.2, dew_C: 21.5,
    wind: { fromDeg: 60, kt: 3 }, visibility_m: 4000, wx: ['BR'], clouds: [], recent: [], pm25: 60, about: 'ค่าประมาณของเช้าเดือนมกราคม' },
  { id: 'fog_feb_dawn', label: 'หมอกเช้ามืด กุมภาพันธ์', utc: Date.UTC(2025, 1, 2, 23, 30),
    report: 'VTBD 022330Z 11003KT 0500 R21/0400N FG SCT003 23/23 Q1010 BECMG TL0030 1500 BR', about: 'METAR จริงของดอนเมือง 3 ก.พ. 2025 06:30 น.' },
  { id: 'ts_sep_evening', label: 'ค่ำฤดูฝน ใกล้พายุฟ้าคะนอง', utc: Date.UTC(2024, 8, 1, 14, 0),
    report: 'VTBD 011400Z 23015KT 9000 -RA FEW018CB SCT040 BKN080 27/25 Q1006 TEMPO TL1450 4000 TSRA', about: 'METAR จริงของดอนเมือง 1 ก.ย. 2024 21:00 น.' },
  { id: 'hot_apr_afternoon', label: 'บ่ายร้อนจัด เมษายน', month: 4, localMin: 15 * 60, qnh_hPa: 1008.8, oat_C: 35.8, dew_C: 24.2,
    wind: { fromDeg: 180, kt: 8 }, visibility_m: 10000, wx: [], clouds: [{ amt: 'FEW', base_ft: 2000, type: null, est: true }], recent: [], about: 'อุณหภูมิ ค่าปกติเดือนเมษายน (WMO 1991–2020 สถานี 48456) · ฐานเมฆ มัธยฐาน METAR 2016–2025 · จุดน้ำค้าง ลม และทัศนวิสัยเป็นค่าประมาณ' },
];
function sceneState(id) {
  const c = WX_SCENES.find((x) => x.id === id);
  if (!c) throw new Error(`sceneState: no scene ${id}`);
  if (c.report) return { ...metarState(parseMetar(c.report), { refMs: c.utc }), id: c.id, source: 'scene', label: c.label };
  return wxMake({ ...c, wind: { ...c.wind }, wx: [...c.wx], recent: [], clouds: c.clouds.map((x) => ({ ...x })), source: 'scene' }, c.pm25);
}

// ── The statistics of a month and a time of day ──
// An hourly mean at minute `min` of the day: the reports of hour h are those of hh:00 and hh:30 (tools/climo), so its mean
// stands at hh:15; linear in between, round midnight.
function wxHourly(row, min) { const u = ((min - 15) / 60 + 24) % 24, i = Math.floor(u); return lerp(row[i], row[(i + 1) % 24], u - i); }
// The mean wind: speed of the scalar mean, direction of the mean vector (steadiness × speed towards each hour's direction,
// so 18 LT 047° and 19 LT 339° in January meet through north), to 10° as in a METAR (360 = north), whole kt.
function wxMeanWind(mi, min) {
  const comp = (f) => wxHourly(WX_HOURLY.from[mi].map((d, h) => WX_HOURLY.steady[mi][h] * WX_HOURLY.kt[mi][h] * f(d * DEG)), min);
  return { fromDeg: wrap360(Math.round(Math.atan2(comp(Math.sin), comp(Math.cos)) * RAD / 10) * 10) || 360, kt: Math.round(wxHourly(WX_HOURLY.kt[mi], min)) };
}
const wxR1 = (x) => Math.round(x * 10) / 10;

// The typical day of a month at a time of day, or with rng (a function giving 0…1) one random day (CLM-4). The typical day
// has the hourly mean T, Td and wind, the monthly mean QNH, no weather, the haze model's visibility at the month's PM2.5
// (held to 10–40 km) and FEW, the usual lowest layer (§2.5). est marks a base that no report gave, so the panel says ค่าประมาณ. true: the base of the
// lowest cloud, which the rule of cloudBaseFt gives in the picture and the texts (13-clouds.js), not the month's median kept here, so that one air has one
// base "of the statistics"; the median stands in the row of the month. 'fixed': what a storm, rain or fog of a random day stands for.
function climoState(month, localMin, { rng = null } = {}) {
  month = clamp(Math.round(month) || 1, 1, 12); localMin = ((Math.round(localMin) || 0) % 1440 + 1440) % 1440;
  const mi = month - 1, T = wxHourly(WX_HOURLY.T[mi], localMin), Td = Math.min(T, wxHourly(WX_HOURLY.Td[mi], localMin));
  const base = { source: 'climo', month, localMin, recent: [] }, few = [{ amt: 'FEW', base_ft: WX_MONTHLY.base[mi], type: null, est: true }];
  if (!rng) {
    const oat_C = wxR1(T), dew_C = wxR1(Td);
    return wxMake({ ...base, id: 'climo', label: `ค่าเฉลี่ยเดือน${WX_MONTH_TH[mi]}`, oat_C, dew_C, qnh_hPa: WX_MONTHLY.qnh[mi], wind: wxMeanWind(mi, localMin),
      visibility_m: Math.round(clamp(hazeMor(WX_PM25[mi], relHumidity(oat_C, dew_C)), 10000, WX_LIMIT.vis[1])), wx: [], clouds: few });
  }
  return wxMake({ ...base, id: 'climo-day', label: `สุ่มหนึ่งวันของเดือน${WX_MONTH_TH[mi]}`, day: 1 + Math.floor(rng() * 28), ...wxRandomDay(mi, localMin, T, Td, few, rng) });
}

// One random day. Frequencies by local hour, read for the hour itself: visibility under 5,000 m, its cause (BR, HZ or
// rain), BR and HZ as a whole (those left over stand at 5,000 m, their median; every other day has 6,000 m or more, so no
// code), rain and thunderstorm keep the shares of the table (a storm comes with its rain: TS never exceeds RA there); the
// class of a low visibility, calm, VRB, the wind rose, the clear sky and the spreads of QNH and T are the month's.
// Estimates (ค่าประมาณ): 5.5 % of the rain reports lie under 5,000 m (low5/RA of the table from May to October, 11–23 LT,
// when BR and HZ are all but absent), uniform within each class but the winds of 11 kt or more, PM2.5 day to day log-normal
// with σ 0.4, T at night with 0.6 of the spread of the daily maximum, Td ± 1.5 °C and at least 1 °C under T outside fog and
// rain. Rain, fog and mist move T and Td together to about the wet bulb of the air, taken a third of the way from Td to T
// (within 0.5 °C of Stull 2011 at every hourly mean of the table): 27/25 °C-like air in September rain (§3.2 ก), 25/24 °C
// on a dry February afternoon. No gust: a G group is in 0.31 % of the reports (§2.6).
function wxRandomDay(mi, localMin, T, Td, few, rng) {
  const H = WX_HOURLY, Mo = WX_MONTHLY, h = Math.floor(localMin / 60), hit = (pct) => rng() * 100 < pct;
  const pick = (w) => { let u = rng() * w.reduce((a, b) => a + b, 0), i = 0; while (i < w.length - 1 && (u -= w[i]) >= 0) i++; return i; };
  const spread = (lo, hi, sd) => clamp(gauss(rng) * sd, lo, hi), step = (x, d) => Math.floor(x / d) * d, fixed = (amt, base_ft, type = null) => ({ amt, base_ft, type, est: 'fixed' });
  // low visibility, its cause and class; rain, and then BR or HZ, outside it so that each as a whole keeps its share
  const low5 = H.low5[mi][h], br = H.br[mi][h], hz = H.hz[mi][h], ra = H.ra[mi][h], ts = H.ts[mi][h], rl = 0.055 * ra, sum = br + hz + rl;
  const low = hit(low5), cause = low ? (sum > 0 ? ['BR', 'HZ', 'RA'][pick([br, hz, rl])] : 'BR') : null;
  const rain = low ? cause === 'RA' : hit(100 * (ra - (sum > 0 ? low5 * rl / sum : 0)) / (100 - low5));
  const storm = rain && hit(100 * ts / ra), left = br + hz - (sum > 0 ? low5 * (br + hz) / sum : low5);
  const at5 = !low && !rain && hit(100 * Math.max(0, left) / (100 - low5 - ra)) ? ['BR', 'HZ'][pick([br, hz])] : null, haze = at5 ?? cause;
  // temperatures: the hour's mean with the day-to-day spread of the monthly maximum; then what the weather asks for
  const hot = clamp((T - WX_NORMALS.tmin[mi]) / (WX_NORMALS.tmax[mi] - WX_NORMALS.tmin[mi]), 0, 1);   // 0 at the coolest hour, 1 at the hottest
  let t = T + spread(-6, 6, lerp(0.6, 1, hot) * (Mo.tmaxP95[mi] - Mo.tmax[mi]) / 1.645), d = Math.min(t - 1, Td + spread(-5, 5, 1.5));
  const wet = d + (t - d) / 3;
  let vis = at5 ? 5000 : null, wx = [], clouds;
  if (low) {
    const c = pick([Mo.low5[mi] - Mo.low3[mi], Mo.low3[mi] - Mo.low1500[mi], Mo.low1500[mi] - Mo.low1000[mi], Mo.low1000[mi]]);
    const [a, b] = [[3000, 5000], [1500, 3000], [1000, 1500], [150, 1000]][c]; vis = a + rng() * (b - a);
    vis = step(vis, vis < 800 ? 50 : 100);   // the METAR steps of §3.3
  }
  if (rain) {
    if (t - d > 2) { t = wet + 1.2; d = wet - 0.4; }
    if (!low) vis = 7000 + 1000 * Math.floor(rng() * 4);   // 7,000 m, 9,000 m, 10,000 m: P10, median, P90 of the RA reports
    wx = [`${!low ? '-' : vis < 3000 ? '+' : ''}${storm ? 'TS' : ''}RA`];
    clouds = storm ? [fixed('FEW', 1800, 'CB'), fixed('SCT', 4000), fixed('BKN', 8000)] : [...few, fixed('BKN', 8000)];
  } else clouds = hit(Mo.noCloud[mi]) ? [] : few;
  const fog = haze === 'BR' && vis < 1000;
  if (fog) { t = d = wet; clouds = [fixed('SCT', 300)]; } else if (haze === 'BR' && t - d > 3) { t = wet + 1; d = wet - 1; } else if (haze === 'HZ') d = Math.min(d, t - 5);   // RH 100 %, ≥ 83 %, ≤ 75 %
  const oat_C = Math.round(t), dew_C = Math.min(oat_C, Math.round(d)), rh = relHumidity(oat_C, dew_C);
  if (vis === null) { vis = clamp(hazeMor(WX_PM25[mi] * Math.exp(gauss(rng) * 0.4), rh), 6000, WX_LIMIT.vis[1]); if (vis < 10000) vis = step(vis, 1000); }
  if (haze === 'HZ' || haze === 'BR') wx = [fog ? 'FG' : haze];
  // wind: the month's rose, its speed scaled to the hour's mean over the day's. From 11 kt up the hour does not scale it and
  // the draw leans to the low end of the class (the cube: ค่าประมาณ, fitted to the table's yearly shares of a crosswind of 10
  // and 15 kt or more, 1.70 and 0.095 %); uniform and scaled, as at first, gave 2 and 6 times those (§2.6)
  const sect = Mo.rose[mi].flat(), k = pick([Mo.calm[mi], Mo.vrb[mi], ...sect]), mean = wxMeanWind(mi, localMin);
  const f = H.kt[mi][h] / (H.kt[mi].reduce((a, b) => a + b, 0) / 24), speed = ([a, b]) => (a > 10 ? Math.round(a + rng() ** 3 * (b - a)) : clamp(Math.round((a + rng() * (b - a)) * f), 1, 10));
  let wind = { fromDeg: mean.fromDeg, kt: 0 };
  if (k === 1) wind = { fromDeg: mean.fromDeg, kt: speed(WX_ROSE_KT[0]), vrb: true };
  else if (k > 1) wind = { fromDeg: wrap360(Math.floor((k - 2) / 6) * 30 + 10 * (Math.floor(rng() * 3) - 1)) || 360, kt: speed(WX_ROSE_KT[(k - 2) % 6]) };
  if (fog) wind.kt = Math.min(wind.kt, 5);   // fog needs a calm layer (§6.4)
  return { oat_C, dew_C, qnh_hPa: Math.round(clamp(Mo.qnh[mi] + spread(-15, 15, (Mo.qnhP95[mi] - Mo.qnhP05[mi]) / 3.29), 999, 1023)),   // record 999…1023 hPa
    wind, visibility_m: Math.round(vis), wx: wxFitCodes(wx, vis, rh), clouds };
}

// ── A METAR (§8.2) ──
// Why a decoded report gives no state: 'empty', 'nil', 'none', or null. 'none': neither a wind group, nor an issue time with
// a visibility or a temperature (a year, a telephone number or a date alone reads as one of those two: 2026, 1155, 23/12).
const wxUnusable = (p) => (!p ? 'empty' : p.nil ? 'nil' : p.wind === null && (p.time === null || (p.visibility_m === null && p.oat_C === null)) ? 'none' : null);
const wxError = (why) => ({
  empty: 'ยังไม่มีข้อความ วาง METAR หรือ SPECI หนึ่งฉบับในช่องนี้',
  taf: 'นี่คือ TAF (พยากรณ์) ช่องนี้อ่านเฉพาะรายงานตรวจอากาศ METAR หรือ SPECI',
  nil: 'รายงานนี้เป็น NIL (สถานีไม่ได้ส่งข้อมูล) ใช้ฉบับอื่น',
  none: 'ข้อความนี้ไม่ใช่ METAR ที่ใช้ได้: ต้องมีลม หรือมีเวลาออกรายงานพร้อมทัศนวิสัยหรืออุณหภูมิ ตัวอย่าง: METAR VTBD 011400Z 23015KT 9000 -RA FEW018CB 27/25 Q1006',
}[why]);
function metarState(parsed, { refMs }) {
  const why = wxUnusable(parsed);
  if (why) throw new Error(wxError(why));
  const p = parsed, issued = metarIssuedMs(p, refMs), at = new Date((issued ?? refMs) + WX_TZ_MS);
  const month = at.getUTCMonth() + 1, localMin = at.getUTCHours() * 60 + at.getUTCMinutes(), C = climoState(month, localMin), filled = [];
  const ok = (x, [a, b]) => x !== null && x >= a && x <= b, take = (name, x, lim, alt) => { if (ok(x, lim)) return x; filled.push(name); return alt; };
  const codes = p.wx.map((w) => w.code), fog = p.wx.some((g) => wxHere(g) && g.ph.includes('FG'));
  // wind: true direction as reported; VRB and a missing direction take the hour's mean direction (for VRB the centre of
  // its variation, wxWindVar). A gust that does not exceed the mean is dropped.
  const w = p.wind || { fromDeg: null, kt: null, gustKt: null, vrb: false, varFrom: null, varTo: null };
  if (w.kt === null || (w.fromDeg === null && !w.vrb)) filled.push('wind');
  const kt = Math.min(w.kt ?? C.wind.kt, WX_LIMIT.kt), gust = w.gustKt === null ? null : Math.min(w.gustKt, WX_LIMIT.gust);
  const wind = { fromDeg: w.fromDeg ?? C.wind.fromDeg, kt, gustKt: gust > kt ? gust : null, varFrom: w.varFrom, varTo: w.varTo, vrb: w.vrb };
  // temperature and dew point; a lone dew point keeps the pair consistent
  const dewIn = ok(p.dew_C, WX_LIMIT.temp) ? p.dew_C : null, oat_C = take('temperature', p.oat_C, WX_LIMIT.temp, Math.max(C.oat_C, dewIn ?? -99));
  const dew_C = Math.min(oat_C, take('dew', dewIn, WX_LIMIT.temp, C.dew_C)), rh = relHumidity(oat_C, dew_C);
  // visibility: 9999, CAVOK, P6SM give the haze model's MOR between the reported lower bound and 40 km (§8.2 asks for a
  // draw in 10–40 km by PM2.5 and RH; this takes the model's value, so a report always gives the same scene). Missing: the
  // lowest RVR (P2000 is only a lower bound, so not that one), else, named in `filled`, the median of the reported
  // phenomenon or the statistics.
  let vis = p.visibility_m;
  if (vis === null) {
    const rvr = p.rvr.filter((r) => r.op !== 'P').map((r) => r.m).filter((m) => m !== null), med = p.wx.filter(wxHere).flatMap((x) => [x.int === '+' && x.ph.includes('RA') ? '+RA' : x.desc, ...x.ph]).map((c) => WX_VIS_MEDIAN[c]).filter(Boolean);
    if (!rvr.length) filled.push('visibility');
    vis = Math.min(...(rvr.length ? rvr : med.length ? med : [C.visibility_m]));
  } else if (p.visibilityOp === 'P') vis = clamp(hazeMor(WX_PM25[month - 1], rh), vis, WX_LIMIT.vis[1]);
  // clouds: CAVOK, NSC, NCD, SKC and CLR mean none; VV/// is an obscured sky of unknown depth (0 ft, as metarCeilingFt)
  const sky = p.sky !== null || p.clouds.length > 0 || p.obscured;
  if (!sky && !fog) filled.push('clouds');   // a fog report with no cloud group: none is made up
  return wxMake({
    id: 'metar', source: 'metar', label: `${p.type} ${p.station ?? 'ไม่ระบุสนาม'}`, station: p.station, issued: issued === null ? null : new Date(issued).toISOString(),
    month, day: at.getUTCDate(), localMin, qnh_hPa: take('qnh', p.qnh_hPa, WX_LIMIT.qnh, C.qnh_hPa), oat_C, dew_C, wind,
    visibility_m: Math.round(clamp(vis, ...WX_LIMIT.vis)), visOp: p.visibilityOp === 'P' ? 'P' : '', visMin: p.visMin && { ...p.visMin }, rvr: p.rvr.map((r) => ({ ...r })), wx: codes,
    clouds: sky ? p.clouds.map((c) => ({ ...c })) : fog ? [] : C.clouds, vv_ft: p.obscured ? p.vv_ft ?? 0 : null, recent: p.recent.map((r) => r.code),
    trend: p.trend.map((b) => ({ ...b, wx: b.wx.map((x) => x.code), clouds: b.clouds.map((c) => ({ ...c })), wind: b.wind && { ...b.wind } })), filled, raw: p.raw,
  });
}

// What the paste box calls. Several reports may come at once (new lines, '=', wrapped lines; the AWC API gives the newest
// first): each starts at [METAR|SPECI] [COR] CCCC ddhhmmZ, the newest usable one is taken, among Don Mueang's own when there
// are any (a COR before the report it corrects). A TAF is refused with its own message, skipped when a METAR stands beside
// it. Never throws on a string. Returns { state, parsed, count (METAR/SPECI found), warnings: [Thai], error: Thai or null }.
const WX_HEAD = /(?:^|[^A-Z0-9])((?:(?:METAR|SPECI|TAF) )?(?:(?:COR|AMD) )?[A-Z][A-Z0-9]{3} \d{6}Z)(?= |=|$)/g;
function readReport(text, refMs = Date.now()) {
  const none = (why, count = 0) => ({ state: null, parsed: null, count, warnings: [], error: wxError(why) });
  if (typeof text !== 'string') return none('empty');
  // one line, plain spaces and hyphens (a phone keyboard may write –RA), without the quotes, commas, colons, brackets and
  // full stops a report may be copied with (no group holds them), at most 20,000 characters
  const t = text.slice(0, 20000).toUpperCase().replace(/[\u2010-\u2015\u2212]/g, '-').replace(/["'`\u2018-\u201F,;:()[\]]+/g, ' ').replace(/\.+(?=\s|$)/g, ' ')
    .replace(/[\s\u200B-\u200D\uFEFF]+/g, ' ').trim();
  if (!t) return none('empty');
  const heads = [...t.matchAll(WX_HEAD)].map((m) => m.index + m[0].length - m[1].length);
  const parts = heads.length ? heads.map((a, i) => t.slice(a, heads[i + 1])) : t.split('=');
  const isTaf = (s) => /^TAF\b/.test(s) || /(^| )\d{4}\/\d{4}( |$)/.test(s.split(' RMK')[0]);   // a TAF has a validity group, 1606/1712
  const reps = parts.filter((s) => s.trim() && !isTaf(s.trim())).map((s) => parseMetar(s)).filter(Boolean), tafs = parts.filter((s) => isTaf(s.trim())).length;
  if (!reps.length) return none(tafs ? 'taf' : 'none');
  const when = (p) => metarIssuedMs(p, refMs) ?? -Infinity;
  const good = reps.filter((p) => !wxUnusable(p));
  if (!good.length) return none(tafs && reps.every((p) => wxUnusable(p) === 'none') ? 'taf' : reps.some((p) => p.nil) ? 'nil' : 'none', reps.length);
  const home = good.filter((x) => x.station === 'VTBD'), own = home.length > 0 && home.length < good.length;   // own: another aerodrome's report was passed over
  const p = (home.length ? home : good).reduce((a, b) => (when(b) > when(a) || (when(b) === when(a) && b.cor && !a.cor) ? b : a)), state = metarState(p, { refMs }), warnings = [];
  const lead = heads.length && heads[0] > 0 ? t.slice(0, heads[0]).split(' ').filter(Boolean) : [], odd = [...lead, ...p.unknown];
  if (reps.length > 1) warnings.push(`พบ ${reps.length} ฉบับ ใช้ฉบับล่าสุด${own ? 'ของ VTBD' : 'ที่อ่านได้'}`);
  if (tafs) warnings.push('ข้าม TAF (พยากรณ์) ใช้เฉพาะ METAR');
  if (p.station !== 'VTBD') warnings.push(p.station ? `รายงานของสนาม ${p.station} ไม่ใช่ดอนเมือง: ใช้อากาศนี้กับทางวิ่งและความสูงของดอนเมือง` : 'ไม่มีรหัสสนามในรายงาน ถือว่าเป็นของดอนเมือง');
  if (state.issued === null) warnings.push('ไม่มีเวลาออกรายงาน ใช้เวลาปัจจุบัน');
  if (odd.length) warnings.push(`ไม่รู้จัก ${odd.length} กลุ่ม (ไม่ได้ใช้): ${odd.slice(0, 6).map((x) => x.slice(0, 20)).join(' ')}${odd.length > 6 ? ' …' : ''}`);
  if (state.filled.length) warnings.push(`ไม่มีหรือใช้ไม่ได้ในรายงาน จึงใช้ค่าสถิติแทน: ${wxFilledTh(state)}`);
  if (p.visibility_m === null && !state.filled.includes('visibility')) warnings.push('ไม่มีทัศนวิสัยในรายงาน ใช้ RVR แทนทัศนวิสัย');
  if (p.missing.includes('wx')) warnings.push('สถานีไม่ได้รายงานลักษณะอากาศ (//)');
  if (p.wind && p.wind.kt > WX_LIMIT.kt) warnings.push(`ลม ${wxNum(p.wind.kt)} kt แรงเกินช่วงของซิม ใช้ ${WX_LIMIT.kt} kt`);
  if (p.wind && p.wind.gustKt > WX_LIMIT.gust) warnings.push(`ลมกระโชก ${wxNum(p.wind.gustKt)} kt แรงเกินช่วงของซิม ใช้ ${WX_LIMIT.gust} kt`);
  if (p.visibility_m !== null && p.visibilityOp !== 'P' && Math.round(p.visibility_m) !== state.visibility_m) warnings.push(`ทัศนวิสัย ${wxVisTh(p.visibility_m)} อยู่นอกช่วงของซิม ใช้ ${wxVisTh(state.visibility_m)}`);
  if (p.dew_C !== null && state.dew_C < p.dew_C && !state.filled.includes('dew')) warnings.push(`จุดน้ำค้าง ${p.dew_C} °C สูงกว่าอุณหภูมิ ใช้เท่ากับอุณหภูมิ`);
  if (p.windshear) warnings.push(`รายงานเตือน wind shear ${p.windshear.all ? 'ทุกทางวิ่ง' : 'ทางวิ่ง ' + p.windshear.rwys.join(', ')} (ซิมยังไม่จำลอง)`);
  return { state, parsed: p, count: reps.length, warnings, error: null };
}

// ── The viewer's sliders ──
// A new state with the wind { fromDeg, kt }, visibility_m or cloud (null, 'FEW', 'SCT', 'BKN', 'OVC') replaced. A new wind is
// steady (no gust, no variation); a new visibility drops RVR, the directional minimum and a VV it no longer supports, and
// changes the obscuration code with it (§3.3); a new cloud keeps the lowest base and what is said of it (none: est, the base of
// the rule). It is the layer over the field only: a CB or TCU of the report stands where it stood, kept in `cb`. A group replaced
// is no longer one of those filled from the statistics. The turbulence is worked again.
function wxEdit(state, { wind, visibility_m, cloud } = {}) {
  const s = { ...state, edited: true, label: state.edited ? state.label : state.label + ' (ปรับเอง)' }, newVis = visibility_m !== undefined;
  const known = state.clouds.filter((c) => c.base_ft !== null), at = known.length ? known.reduce((a, b) => (b.base_ft < a.base_ft ? b : a)) : state.clouds[0] ?? { base_ft: WX_MONTHLY.base[state.month - 1], est: true };
  if (wind) s.wind = { fromDeg: wind.fromDeg ?? state.wind.fromDeg, kt: wind.kt ?? state.wind.kt };
  if (newVis) Object.assign(s, { visibility_m, visOp: '', wx: wxFitCodes(state.wx, visibility_m, state.haze.rh), visMin: null, rvr: [], vv_ft: visibility_m < 1000 ? state.vv_ft : null });
  if (cloud !== undefined) Object.assign(s, { vv_ft: null, cb: [...state.clouds.filter((c) => c.type), ...state.cb], clouds: cloud === null ? [] : [{ amt: cloud, base_ft: at.base_ft, type: null, ...(at.est ? { est: at.est } : {}) }] });
  s.filled = state.filled.filter((k) => !((k === 'wind' && wind) || (k === 'visibility' && newVis) || (k === 'clouds' && cloud !== undefined)));
  return wxMake(s, newVis ? null : state.haze.pm25);
}

// ── To the simulator ──
const wxAir = (state) => (state ? { oatC: state.oat_C, qnh: state.qnh_hPa, dewC: state.dew_C } : { ...WX_DEFAULT });   // Flight options
// The `wind` option of Flight, Approach and windW20. gust: the reported gust less the mean, kt, for the wind additive of the
// airliners (Flight's own `gust` option reads it).
const wxWind = (state) => ({ label: wxWindTh(state), fromDeg: state.wind.fromDeg, kt: state.wind.kt, W20: state.turbulence.W20kt, gust: state.wind.gustKt === null ? 0 : state.wind.gustKt - state.wind.kt });

// Direction range of a varying wind (§8.2): { mid, lo, hi } in degrees about the mean direction. nnnVnnn runs clockwise from
// the first to the second, through north when it must; VRB has no range in the report: ± 90° (ค่าประมาณ). null = steady,
// also when the reported mean lies outside its own variation: such a report contradicts itself, and the flight is trimmed
// for the mean.
function wxWindRange({ wind: w }) {
  if (!(w.kt > 0)) return null;
  if (w.vrb) return { mid: w.fromDeg, lo: -90, hi: 90 };
  if (w.varFrom === null) return null;
  const width = wrap360(w.varTo - w.varFrom), off = wrap360(w.fromDeg - w.varFrom);
  return width > 0 && off <= width ? { mid: w.fromDeg, lo: -off, hi: width - off } : null;
}
// Lets the wind of a flight wander inside that range: an Ornstein–Uhlenbeck process about the mean direction with a time
// constant of 45 s (§8.2: 30–60 s, ค่าประมาณ) and σ a quarter of the range (ค่าประมาณ), held to the range. It moves
// fromDeg once per physics step (Aircraft.step calls wind.update once), so the frame rate does not matter, and draws from
// its own generator, so the Dryden sequence is unchanged. The flight starts on the mean direction, for which it was
// trimmed. The Approach needs nothing: hwTower is the reported wind, and its ground speed mini reads the wind that moves.
// A circuit keeps the line, headings and banks of the mean direction (circuitWind), and the debrief judges the ailerons on the
// roll by the crosswind of the moment (flight.windVaries). Returns true when the wind varies.
const WX_VAR_TAU = 45;
function wxWindVar(flight, state, seed = 1) {
  const R = wxWindRange(state), W = flight.ac.wind, step = W.update;
  if (!R) return false;
  const rng = makeRng(seed ^ 0x5bd1e995), sd = (R.hi - R.lo) / 4;
  let x = 0;
  W.update = function (dt, ...a) {
    const k = Math.exp(-dt / WX_VAR_TAU);
    x = clamp(x * k + sd * Math.sqrt(1 - k * k) * gauss(rng), R.lo, R.hi);
    this.fromDeg = wrap360(R.mid + x);
    step.call(this, dt, ...a);
  };
  return flight.windVaries = true;
}

// Sky cover: the number by which the page names an amount of cloud (cloudZ), that hides 1.5/8, 3/8, 6/8 and 8/8 of the sky, counting as covered where a line straight up is
// at least half blocked. 1.5, 3.5, 6 and 8 oktas are the middles of what a report means (§8.2), but an observer counts the whole dome of the sky, where the sides of a cumulus
// close the gaps low down. Counted in the picture more than 5° up, 16 places, low / medium / high: FEW 1.3 / 1.8 / 2.2 oktas, SCT 2.7 / 3.6 / 4.0 (with 3.5/8 straight up it was
// 3.3 / 4.3 / 4.7 and looked broken), BKN 5.7 / 6.5 / 6.7. cloudZ (13-clouds.js) turns the number into a threshold of the pattern the layers are drawn with; measured on it
// (test/clouds.test.mjs). An obscured sky (VV) is 8/8, and a layer without an amount FEW (cloudReported).
const WX_COVER = { FEW: 0.498, SCT: 0.59, BKN: 0.726, OVC: 1.05 };

// ── Thai text ──
const wxNum = (x) => Math.round(x).toLocaleString('en-US');
const wxDir3 = (d) => String(Math.round(d)).padStart(3, '0');
const wxClock = (min) => { const m = ((Math.round(min) % 1440) + 1440) % 1440; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')} น.`; };
// Present and recent weather, WMO-No. 306 code table 4678: every phenomenon and descriptor the decoder takes.
const WX_PH_TH = { DZ: 'ฝนละออง', RA: 'ฝน', SN: 'หิมะ', SG: 'หิมะเม็ด', PL: 'เม็ดน้ำแข็ง', GR: 'ลูกเห็บ', GS: 'ลูกเห็บเล็ก', UP: 'หยาดน้ำฟ้าไม่ทราบชนิด', BR: 'หมอกน้ำค้าง', FG: 'หมอก', FU: 'ควัน',
  VA: 'เถ้าภูเขาไฟ', DU: 'ฝุ่น', SA: 'ทราย', HZ: 'ฟ้าหลัว', PO: 'ลมหมุนฝุ่นทราย', SQ: 'ลมกระโชกฉับพลัน', FC: 'เมฆงวงช้าง', SS: 'พายุทราย', DS: 'พายุฝุ่น' };
const WX_DESC_TH = { MI: 'ตื้น', BC: 'เป็นหย่อม', PR: 'ปกคลุมบางส่วน', DR: 'ปลิวเรี่ยพื้น', BL: 'ฟุ้งกระจาย', SH: 'ซู่', FZ: 'เยือกแข็ง' };
function wxCodeTh(code) {
  const g = wxGroup(code);
  if (!g) return String(code);
  if (code === '+FC') return 'พายุงวงช้างหรือทอร์นาโด';
  const near = g.int === 'VC' ? 'บริเวณใกล้เคียง' : '', force = g.int === '-' ? 'เบา' : g.int === '+' ? (g.ph.some((p) => METAR_PRECIP.includes(p)) ? 'หนัก' : 'รุนแรง') : '';
  const ph = g.ph.map((p) => WX_PH_TH[p]).join('และ') || (g.desc === 'SH' ? 'ฝน' : '');
  return (g.desc === 'TS' ? `พายุฟ้าคะนอง${ph ? 'มี' + ph : ''}` : ph + (WX_DESC_TH[g.desc] || '')) + force + near;
}
const wxCodesTh = (codes) => codes.map((c) => `${wxCodeTh(c)} (${c})`).join(' · ');
function wxWindTh({ wind: w }) {
  if (w.kt === 0 && w.gustKt === null) return 'ลมสงบ';
  return `${w.vrb ? 'ทิศไม่แน่นอน' : wxDir3(w.fromDeg) + '°T'} ${wxNum(w.kt)} kt${w.gustKt === null ? '' : ` กระโชก ${wxNum(w.gustKt)} kt`}${w.varFrom === null ? '' : ` (แปรปรวน ${wxDir3(w.varFrom)}°–${wxDir3(w.varTo)}°T)`}`;
}
const wxWindCode = ({ wind: w }) => [w.vrb ? 'VRB' : `${wxDir3(w.fromDeg)}°T`, `${wxNum(w.kt)}${w.gustKt === null ? '' : 'G' + wxNum(w.gustKt)}`];   // ['230°T', '15'], ['VRB', '5G16']
const wxVisTh = (m) => (m < 5000 ? `${wxNum(m)} ม.` : `${wxNum(m / 1000)} กม.`);
const wxTimeTh = (s) => `${s.source === 'climo' && s.id === 'climo' ? '' : s.day + ' '}${WX_MONTH_TH[s.month - 1]} ${wxClock(s.localMin)}`;
// An amount of cloud, everywhere on the page in the same words: the Thai one first, then the code of the report, 'บางส่วน (SCT)'
const WX_AMT_TH = { FEW: 'เล็กน้อย', SCT: 'บางส่วน', BKN: 'มาก', OVC: 'เต็มฟ้า' }, wxAmtTh = (amt) => (WX_AMT_TH[amt] ? `${WX_AMT_TH[amt]} (${amt})` : 'ไม่ทราบปริมาณ');
const wxCloudsTh = (layers) => layers.map((c) => `${wxAmtTh(c.amt)} ${c.base_ft === null ? 'ไม่ทราบฐาน' : wxNum(c.base_ft) + ' ft'}${c.type ? ' ' + c.type : ''}`).join(' · ');
const WX_FILLED_TH = { wind: 'ลม', visibility: 'ทัศนวิสัย', clouds: 'เมฆ', temperature: 'อุณหภูมิ', dew: 'จุดน้ำค้าง', qnh: 'QNH' };
const wxFilledTh = (s) => s.filled.map((k) => WX_FILLED_TH[k]).join(' ');
const WX_COMPASS_TH = { N: 'เหนือ', NE: 'ตะวันออกเฉียงเหนือ', E: 'ตะวันออก', SE: 'ตะวันออกเฉียงใต้', S: 'ใต้', SW: 'ตะวันตกเฉียงใต้', W: 'ตะวันตก', NW: 'ตะวันตกเฉียงเหนือ' };
const WX_REGIME_TH = { ts: 'ใกล้พายุฟ้าคะนอง', gust: 'จากลมกระโชกที่รายงาน', convective: 'การพาความร้อนช่วงบ่าย', stable: 'อากาศใกล้พื้นนิ่ง', mechanical: 'ตามความเร็วลม' };
// one RVR group of the report: '21 = 400 ม. (คงที่)', '21 = 600–มากกว่า 2,000 ม. (กำลังแย่ลง)'
const WX_OP_TH = { P: 'มากกว่า ', M: 'ต่ำกว่า ' };
const wxRvrTh = (r) => `${r.rwy} ${r.m === null ? 'ไม่มีค่า' : `= ${WX_OP_TH[r.op] ?? ''}${wxNum(r.m)}${r.maxM === null ? '' : `–${WX_OP_TH[r.maxOp] ?? ''}${wxNum(r.maxM)}`} ม.${r.trend ? ` (${{ U: 'กำลังดีขึ้น', D: 'กำลังแย่ลง', N: 'คงที่' }[r.trend]})` : ''}`}`;
// one TREND block, times in Thai time
function wxTrendTh(b) {
  if (b.kind === 'NOSIG') return 'NOSIG ไม่มีการเปลี่ยนแปลงสำคัญใน 2 ชั่วโมง';
  const at = (min, word) => (min === null ? '' : ` ${word} ${wxClock(min + 420)}`), sky = [b.cavok ? 'CAVOK' : b.sky ? `ไม่มีเมฆสำคัญ (${b.sky})` : '', wxCloudsTh(b.clouds), b.obscured ? 'มองไม่เห็นท้องฟ้า' : ''].filter(Boolean).join(' ');
  const what = [b.wind && 'ลม ' + wxWindTh({ wind: { ...b.wind, kt: b.wind.kt ?? 0, fromDeg: b.wind.fromDeg ?? 0 } }), b.visibility_m !== null && !b.cavok && `ทัศนวิสัย ${b.visibilityOp === 'P' ? 'ตั้งแต่ ' : ''}${wxVisTh(b.visibility_m)}`,
    b.wx.length && wxCodesTh(b.wx), b.nsw && 'หมดปรากฏการณ์สำคัญ', sky].filter(Boolean).join(' · ');
  return `${b.kind === 'TEMPO' ? 'TEMPO ชั่วคราว' : 'BECMG เปลี่ยนเป็น'}${at(b.from, 'ตั้งแต่')}${at(b.at, 'เวลา')}${at(b.until, b.kind === 'BECMG' ? 'ภายใน' : 'ถึง')}: ${what || 'ไม่ระบุ'}`;
}
// Where the numbers come from (the licences of §11: METAR statistics and WMO normals cited, PM2.5 CC BY 4.0)
function wxSourceTh(s) {
  const pm = 'PM2.5 รายเดือน: Fold et al. 2020 (CC BY 4.0)';
  if (s.source === 'scene') return `ฉากตัวอย่าง · ${WX_SCENES.find((c) => c.id === s.id).about}`;
  if (s.source === 'climo') return `METAR ดอนเมือง 2016–2025 จาก Iowa Environmental Mesonet · ค่าปกติ WMO 1991–2020 สถานี 48456 · ${pm} · ค่าประมาณ ไม่ใช่พยากรณ์`;
  const d = s.issued && new Date(Date.parse(s.issued) + WX_TZ_MS);
  return `รายงานที่วางเอง (${s.label}) · ${d ? `ออก ${d.getUTCDate()} ${WX_MONTH_TH[d.getUTCMonth()]} ${d.getUTCFullYear()} ${wxClock(s.localMin)} (เวลาไทย) · รายงานบอกเพียงวันที่และเวลา เดือนและปีเป็นค่าที่ใกล้ปัจจุบันที่สุด` : 'ไม่มีเวลาออก'}${s.visibility_m > 9000 ? ' · ' + pm : ''}`;
}
// The clouds of the state as the picture has them (rule: the viewer's choice for a base that no report gives, cloudBaseFt): every number the report
// did not give says ค่าประมาณ
const WX_BASE_TH = { metar: 'สถิติสนาม', lcl: ' LCL' }, wxThunder = (codes) => codes.filter((c) => wxGroup(c)?.desc === 'TS'), wxFt = (ft) => `${wxNum(Math.round(ft / 100) * 100)} ft`;   // reports give whole hundreds
function wxSkyTh(s, rule = 'metar') {
  const used = cloudReported(s, rule), ft = (x) => wxFt(x.base_ft);
  const one = (c, u) => {
    const amt = wxAmtTh(c.amt) + (c.amt ? '' : ` (ฉากใช้เมฆ${WX_AMT_TH[u.amt]} ค่าประมาณ)`);
    return `${amt} ${c.base_ft === null ? `ไม่ทราบฐาน (ฉากใช้ ${ft(u)} ค่าประมาณ)` : u.fall ? `${ft(u)} (ฐานเป็นค่าประมาณจาก${WX_BASE_TH[rule]})` : u.baseEst ? `${ft(u)} (ค่าประมาณ)` : ft(u)}${c.type ? ' ' + c.type : ''}`;
  };
  // a storm stands in the picture without a layer too: a CB the slider left, or the one that thunder calls for (cbCells)
  const kept = s.cb.length ? cloudReported({ ...s, clouds: s.cb, vv_ft: null }, rule).map((u, i) => one(s.cb[i], u)) : [], ts = wxThunder(s.wx), alone = !kept.length && ts.length && !s.clouds.some((c) => c.type);
  const storm = [kept.length && `ห่างสนามออกไปยังมี ${kept.join(' · ')}`, alone && `มี CB ตามรหัส ${ts.join(' ')}`];
  if (s.vv_ft !== null) return [`มองไม่เห็นท้องฟ้า ทัศนวิสัยแนวตั้ง ${s.vv_ft ? ft(used.at(-1)) : `ต่ำกว่า 100 ft หรือไม่มีค่า (ฉากใช้ ${ft(used.at(-1))} ค่าประมาณ)`}`, ...storm].filter(Boolean).join(' · ');
  return [s.clouds.map((c, i) => one(c, used[i])).join(' · ') || (storm.some(Boolean) ? 'ไม่มีชั้นเมฆ' : 'ไม่มีเมฆที่ต้องรายงาน'), ...storm].filter(Boolean).join(' · ');
}
// Where the storms stand in the picture: no report gives it
function wxCellsTh(cells) {
  const way = Object.keys(WX_COMPASS_TH);
  return cells.length ? `${cells.map((c) => `${c.type} ทางทิศ${WX_COMPASS_TH[way[Math.round(c.brg_deg / 45) % 8]]} ห่างราว ${wxNum(c.dist_m / 1000)} กม. ยอดราว ${wxNum(Math.round(c.top_m / FT / 1000) * 1000)} ft`).join(' · ')} (จำนวน ตำแหน่ง และยอดเป็นค่าประมาณ) · ความมืด หมอก หรือเมฆชั้นล่างอาจบัง` : '';
}
// What of the state the picture leaves out, in Thai, '' when there is nothing to say: a line about the clouds that this quality level (features, a row of
// QUALITY_BUILT) does not draw, one about a CB layer that only its towers show, and one about what the simulator does not do yet. still: the viewer's device asks for less motion, so there is no lightning.
function wxNotDrawn(s, features = null, { rule = 'metar', still = false } = {}) {
  const { cells, rest } = cloudScene(s, { features, rule }), g = s.wx.map(wxGroup).filter(Boolean), flat = !!features && features.includes('clouds:flat');
  const storm = (list) => `เมฆ ${[...new Set(list.map((c) => c.type))].join(' และ ')}${list.some((c) => c.flash) ? ' และฟ้าแลบ' : ''}`;
  const name = (l) => `${wxAmtTh(l.amt)} ${wxFt(l.base_m / FT)}`, towers = rest.layers.filter((l) => l.cb && cells.length), left = [...rest.layers.filter((l) => !towers.includes(l)).map(name), rest.cells.length && storm(rest.cells)].filter(Boolean);
  const not = [s.vv_ft !== null && 'ความสูงยอดหมอก',
    g.some((w) => w.desc === 'SH' || w.ph.some((p) => METAR_PRECIP.includes(p))) && `ฝนและหยาดน้ำฟ้า${cells.some((c) => c.rain) ? ' (มีแต่ม่านฝนใต้ CB)' : ''}`,
    s.runway.wet && 'การเบรกบนทางวิ่งเปียก', s.trend.some((b) => b.kind !== 'NOSIG') && `แนวโน้ม TREND (แสดงเป็นข้อความ${!still && cells.some((c) => c.flash) && !wxThunder(s.wx).length ? 'และฟ้าแลบของ CB' : ''})`].filter(Boolean);
  return [left.length && `${flat ? 'คุณภาพระดับต่ำวาดเฉพาะเมฆชั้นล่างสุด' : `ฉากวาดเมฆได้ ${CLOUD_MAX} ชั้น`} จึงไม่มี: ${left.join(' · ')}`,
    towers.length && `วาดเป็นหอเมฆ ไม่ได้วาดเป็นชั้นเหนือสนาม: ${towers.map((l) => `${name(l)} ${l.cb}`).join(' · ')}`,
    still && cells.some((c) => c.flash) && 'ไม่มีฟ้าแลบ เพราะเครื่องนี้ตั้งให้ลดการเคลื่อนไหว', not.length && `ซิมยังไม่จำลอง: ${not.join(' · ')}`].filter(Boolean).join('\n');
}
// The state as rows { key, label, value } for the panel and the briefing; features and rule as in wxNotDrawn (without features no word of the storms in the picture).
function wxText(s, { features = null, rule = 'metar' } = {}) {
  const w = s.turbulence.W20kt, ceil = wxCeiling(s, rule), low = !!ceil && ceil.base_ft < 1500, est = !!ceil && ceil.baseEst && s.vv_ft === null, rows = [], add = (key, label, value) => { if (value) rows.push({ key, label, value }); };
  add('time', 'วันและเวลา', wxTimeTh(s));
  add('wind', 'ลม (ทิศจริง)', wxWindTh(s));
  add('vrb', 'ทิศที่ซิมใช้', s.wind.vrb && s.wind.kt > 0 && `แกว่ง ±90° รอบ ${wxDir3(s.wind.fromDeg)}° (ทิศเฉลี่ยของเดือนและเวลานี้ ค่าประมาณ)`);
  add('vis', 'ทัศนวิสัย', `${s.visOp === 'P' && s.visibility_m >= 10000 ? `ตั้งแต่ 10 กม. (ฉากใช้ ${wxVisTh(s.visibility_m)} ค่าประมาณ)` : wxVisTh(s.visibility_m)}${s.visMin ? ` · ทิศ${WX_COMPASS_TH[s.visMin.dir]} ${wxVisTh(s.visMin.m)}` : ''}`);
  add('rvr', 'RVR ทางวิ่ง', s.rvr.map(wxRvrTh).join(' · '));
  add('wx', 'อากาศ', s.wx.length ? wxCodesTh(s.wx) : s.source === 'metar' ? 'ไม่มีรหัสอากาศ' : 'ไม่มีปรากฏการณ์');   // a report's '//' is not "no weather"
  add('recent', 'เพิ่งผ่านไป', wxCodesTh(s.recent));
  add('cloud', 'เมฆ', wxSkyTh(s, rule));
  add('cb', 'CB/TCU ในฉาก', features && wxCellsTh(cloudScene(s, { features, rule }).cells));
  add('rules', 'VMC/IMC', wxImc(s, rule) ? `IMC (${[s.visibility_m < 5000 && 'ทัศนวิสัยต่ำกว่า 5 กม.', low && `เพดานเมฆ${est ? 'ที่เป็นค่าประมาณ' : ''}ต่ำกว่า 1,500 ft`].filter(Boolean).join(' และ')})` : est ? 'VMC (เพดานเมฆเป็นค่าประมาณ)' : 'VMC');
  add('temp', 'อุณหภูมิ/จุดน้ำค้าง', `${wxR1(s.oat_C)}/${wxR1(s.dew_C)} °C · ความชื้นสัมพัทธ์ ${wxNum(s.haze.rh)}%`);
  add('qnh', 'QNH', `${Math.floor(s.qnh_hPa)} hPa`);
  add('turb', 'ความปั่นป่วน', w > 0 ? `${w >= 45 ? 'รุนแรง' : w >= 30 ? 'ปานกลาง' : 'เล็กน้อย'} · ${WX_REGIME_TH[s.turbulence.regime]} (ค่าประมาณ)` : 'ไม่มี');
  add('haze', 'ฝุ่นเทียบเท่า PM2.5', wxHazy(s.wx) && `${wxNum(s.haze.pm25)} µg/m³ (ค่าประมาณ)`);
  add('runway', 'ผิวทางวิ่ง', s.runway.wet ? `เปียก${s.runway.cause === 'recent' ? ' (ฝนเพิ่งหยุด)' : ''} · RWYCC ${s.runway.rwycc} (ค่าประมาณ)` : '');
  add('trend', 'แนวโน้ม TREND', s.trend.map(wxTrendTh).join(' | '));
  if (s.source === 'climo') {
    const i = s.month - 1, h = Math.floor(s.localMin / 60);
    add('normal', 'ค่าปกติของเดือน', `สูงสุด/ต่ำสุดเฉลี่ย ${WX_NORMALS.tmax[i]}/${WX_NORMALS.tmin[i]} °C · ฝน ${WX_NORMALS.precip_mm[i]} มม. · พายุฟ้าคะนอง (TS/VCTS, METAR 2016–2025) ${WX_TS.days[i]} วัน (ชั่วโมงนี้ ${wxR1(100 * WX_TS.hourCount[h] / WX_TS.hourCount.reduce((a, b) => a + b, 0))}% ของชั่วโมงพายุทั้งปี) · ฐานเมฆต่ำสุด (มัธยฐานของเดือน) ${wxNum(WX_MONTHLY.base[i])} ft`);
    add('rwyShare', 'ลมปะทะหน้า', `RWY 03 ${wxR1(WX_MONTHLY.head03[i])}% · RWY 21 ${wxR1(100 - WX_MONTHLY.head03[i])}% ของรายงานที่ลมมีทิศ`);
  }
  add('filled', 'ใช้ค่าสถิติแทน', wxFilledTh(s));
  add('edited', 'หมายเหตุ', s.edited && 'ปรับค่าเองจากแถบเลื่อน');
  add('source', 'แหล่งข้อมูล', wxSourceTh(s) + (rule === 'lcl' && s.clouds.some((c) => c.est === true) ? ' · ฐานเมฆในฉากคำนวณจากอุณหภูมิ (LCL) ตามที่เลือก' : ''));
  return rows;
}
