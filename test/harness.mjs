import fs from 'fs';
// The pure (DOM-free) source files, evaluated in build order and in strict mode, as in the page (a
// <script type="module"> is always strict), so a missing const/let throws here as it would in the browser.
export const PURE = ['10-atmo.js', '12-skylut.js', '13-clouds.js', '15-geo.js', '18-keys.js', '19-eval.js', '19-weather.js', '20-flight.js', '21-metar.js', '22-circuit.js', '23-levers.js', '24-panel.js', '25-input.js', '26-look.js', '28-quality.js'];
const src = PURE.map(f => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
// The aircraft flown (plan B3): the page loads data/aircraft/trainer.json and calls setAircraft before any Aircraft
// exists; here the card is read from disk and set below, so M.AC holds the trainer as soon as this module is loaded.
export const AIRCRAFT_CARD = new URL('../data/aircraft/trainer.json', import.meta.url);
export const M = new Function('"use strict";\n' + src + `
return { FIELD, AC, setAircraft, acFromCard, table1, table2, toSI, UNIT_SI, pctMAC, armAtPctMAC, thrustAvail, stallBlend, iasToCas, casToIas, speedsKias, SPD, Approach, inertiaInverse, engineLoads, typeGains, TRIM_RATE, Aircraft, Flight, Evaluator, aWarnAt, Recorder, qNlerp, SCENARIOS, KT, FT, DEG, RAD, G0, papiSeen, papiDist, ilsAt, gpHeight, atmosphere, wrapPi, rwyLocal, PAPI, densityAltitudeFt, densityAltitudeDryFt, satVap, relHumidity, dewPoint, fieldPressure, airDensity, pressureAltitudeFt, WX_DEFAULT, sunPosition, setActiveRunway, RWY_END, RUNWAYS, llToNE, neToLL, ARP, MAGVAR, magHeading, brgText, THR_ELEV_SRC, WDI, WDI_POS, OBSTACLES, DVOR, dvorReadout, radialText, NM, windFrom, PAPI_GEOM, rwyToNED, eulerToQ, qToR, qToEuler, mulR, mulRT, Wind, logLaw, WIND_PROFILE, W20_PER_KT_LEGACY, windW20, GUST_FACTOR_3S, newtonSolve, qMul,
  clamp, KeyState, INPUT_CFG, calBipolar, calUnipolar, restStats, suggestDeadzone, detectAxis, dzAxial, dzRadial, circleToSquare,
  expoCurve, powCurve, shapeAxis, shapeLever, keyRamp, KeyAxis, keyDir, flapNotch, brakePair, parseGamepadId, padLabel, readPad,
  Arbiter, InputAxis, PilotInput, tiltUp, upOnScreen, tiltRecline, tiltAngles, tiltGrip, pickScreenAngle, tiltAxis, TiltStick, wrap360,
  LookAround, LOOK, LOOK_HOME, LOOK_LIMITS,
  papiFromMEHT, PAPI_MEHT_ANG, PAPI_SITINGS, eyeAboveBeam, eyeAboveWheels, setPapiSiting,
  EV_TH, EV_LEVEL, EV_RULES, EV_OFF, EV_OFF_AT, EV_WHY, EV_CAPS, evWindow, evGateList, evGustAdd, evLevelTh, evGateItems, evBand, evTouchdown, evDetect, evScore, evText, evHead, evPraise, evDev, evPts, evPapiTh, evCrash, evEyeWheel,
  CIRCUIT_LEGS, CIRCUIT_RULES, CIRCUIT_AIP, CIRCUIT_CLASS, CIRCUIT_TYPES, CIRCUIT_NONE, CIRCUIT_IMC, VTBD_CIRCUITS, turnRadius, turnBank, downwindOffset, pathSink, windLeg, circuitWind,
  makeCircuit, circuitTarget, circuitPoints, legAt, turnCue, circuitFlap, circuitAir, circuitRefused, bankLimit, circuitFor, CircuitRun, CIRCUIT_FLY, circuitMap, circuitBrief,
  LEV, LEV_TH, LEV_CLEAN_MIN, levStall, levSpeedOf, leversFrom, levPiece, levNear, levAt, levMove, levVfe, levHold, levConfig, levLimit, cleanRefused, evOver,
  parseMetar, metarCeilingFt, metarRvrFor, metarGustSigmaKt, metarRainMmh, metarRunway, metarIssuedMs,
  WX_NORMALS, WX_TS, WX_PM25, WX_HOURLY, WX_MONTHLY, WX_VIS_MEDIAN, WX_COVER, WX_VAR_TAU, WX_SCENES, WX_MONTH_TH, windOnRunway, runwayInUse, hazeBeta, hazeMor, hazePm25, lclM,
  sceneState, climoState, metarState, readReport, wxEdit, wxW20, WX_ROUGH_W20, wxCeilingFt, wxImc, wxAir, wxWind, wxWindRange, wxWindVar, WX_AMT_TH, wxAmtTh, runwayWhy, wxText, wxSkyTh, wxCellsTh, wxFt, WX_BASE_TH, wxCodeTh, wxWindTh, wxWindCode, wxClock, wxRvrTh, wxVisTh, wxTimeTh, wxNotDrawn, wxError,
  morBeta, hazeDepth, skyFull, sunColor, skyIrradianceUp, lum, smoothstep,
  SKYLUT, hazeShare, hazeSSA, hazeH, skyAir, skyAlt, skyHorizonMu, skyTopDist, skyGroundDist, skyOzone, skyColumn, skyColU, skyColV, skyColMu, skyColAlt, skyColumns, skyFetch, skyBeer, skySunVis,
  skyPhaseR, skyPhaseM, skySmooth, skyPeak, skyGlowG, skyGlowLow, skyMixB, skyPsiU, skyPsiV, skyPsiSunY, skyPsiAlt, skyPsi, skyPsiMatrix, skyPsiTable, skyLost, skyUp, skyLook, skyMarch, skyRadiance, skyPathT, skyFogColor, skyViewUV, skyViewDir,
  skyDay, skyScale, skyNight, skyClosed, skyAmbient, skyPage, skyViewTexel, skySunLight, skyIrradiance, skyLights,
  PN_TYPE, PN_ENG, PN_RANGES, PN_NOTE_TH, pnFixedN, pnSpeedAt, pnBugs, panelState,
  CLOUD_MAX, CLOUD_LOOK, CLOUD_LEN, CLOUD_TILE, cloudBaseFt, cloudSeed, cloudDrift, cloudScene, cloudReported, cloudPack, CLOUD_NOISE, CLOUD_SHAPE, cloudNoise, cloudNormInv, cloudZ, cloudShare, cloudShape, cloudMips, cloudAt, cloudTop, cloudRho, cloudThrough, cloudLight, CLOUD_LIT, CLOUD_BASE_SOFT, CLOUD_FOOT, CLOUD_WISP, CLOUD_DOME, CLOUD_DOME_K, CLOUD_DOME_0, CLOUD_SIDE, cloudIn, CLOUD_WIDE, CB, cbUpper, cbOffAxis, CB_BODY, CB_TOWERS, CB_SHEAR, cbBody, CB_NOISE, cbNoise, CbFlashGate, FLASH, cbFlash,
  QUALITY, QUALITY_BUILT, SKY_PLAIN, qualityKey, runwayGap, thinCity, thinTrees, METER_N, METER_SKIP_MS, METER_RUN_MS, METER_PARTS, METER_LABELS, MeterStats, MeterSet, GPU_POOL, GpuMeter, meterFigures, meterCells, meterReport };`)();
// setAircraft also re-solves the PAPI siting in use for the new aircraft's eye and antenna (setPapiSiting), so the
// `ils` siting exists from here on, as in the page.
M.setAircraft(JSON.parse(fs.readFileSync(AIRCRAFT_CARD, 'utf8')));
