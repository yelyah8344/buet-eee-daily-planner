"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["power-tools.js"] });
const {
  transformer,
  dcMachine,
  inductionMotor,
  synchronousMachine,
  perUnit,
  threePhase,
  pfCorrection,
  transmissionLine,
  faultAnalysis,
  loadFlow
} = window.PowerTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

test("transformer extracts OC/SC equivalent circuit, phasor regulation, and max efficiency", () => {
  const out = transformer({
    sRated: "20k",
    v1Rated: "2400",
    v2Rated: "240",
    ocSide: "secondary",
    voc: "240",
    ioc: "1.0",
    poc: "120",
    scSide: "primary",
    vsc: "120",
    isc: String(25 / 3),
    psc: "250",
    loadFraction: "1",
    pf: "0.8",
    pfType: "lagging"
  });

  close(out.turnsRatio, 10);
  close(out.secondary.rc, 480);
  close(out.secondary.xm, 480 / Math.sqrt(3));
  close(out.primary.rc, 48000);
  close(out.primary.req, 3.6);
  close(out.primary.zeq, 14.4);
  close(out.primary.xeq, Math.sqrt(194.4));
  close(out.secondary.req, 0.036);
  close(out.secondary.xeq, Math.sqrt(194.4) / 100);

  close(out.pOut, 16000);
  close(out.pCore, 120);
  close(out.pCu, 250);
  close(out.efficiencyPct, (16000 / 16370) * 100);
  close(out.maxEffLoadFraction, Math.sqrt(120 / 250));

  const i2 = 250 / 3;
  const xeq2 = Math.sqrt(194.4) / 100;
  const v1Ref2Re = 240 + i2 * 0.8 * 0.036 + i2 * 0.6 * xeq2;
  const v1Ref2Im = i2 * 0.8 * xeq2 - i2 * 0.6 * 0.036;
  const expectedVr = ((Math.hypot(v1Ref2Re, v1Ref2Im) - 240) / 240) * 100;
  close(out.voltageRegulationPct, expectedVr, 1e-7);

  assert.throws(() => transformer({
    sRated: "20k", v1Rated: "2400", v2Rated: "240",
    voc: "240", ioc: "1", poc: "300", vsc: "120", isc: "8", psc: "200"
  }), /exceed/);
  assert.throws(() => transformer({
    sRated: "20k", v1Rated: "2400", v2Rated: "240",
    voc: "240", ioc: "1", poc: "120", vsc: "120", isc: "8", psc: "1000"
  }), /exceed/);
  assert.throws(() => transformer({
    sRated: "0", v1Rated: "2400", v2Rated: "240",
    voc: "240", ioc: "1", poc: "120", vsc: "120", isc: "8", psc: "200"
  }), /greater than zero/);
});

test("DC machine computes shunt and separately excited torque-speed operating points", () => {
  const shunt = dcMachine({
    mode: "shunt",
    vt: "250",
    ra: "0.2",
    rf: "125",
    kPhi: "1.2",
    pRot: "0",
    tauLoad: "60"
  });
  close(shunt.ifield, 2);
  close(shunt.ia, 50);
  close(shunt.iLine, 52);
  close(shunt.ea, 240);
  close(shunt.omega, 200);
  close(shunt.nRpm, 200 * 60 / (2 * Math.PI));
  close(shunt.n0Rpm, (250 / 1.2) * 60 / (2 * Math.PI));
  close(shunt.tauStart, 1500);
  close(shunt.pOut, 12000);
  close(shunt.pIn, 13000);
  close(shunt.efficiencyPct, (12000 / 13000) * 100);
  assert.equal(shunt.torqueSpeedCurve.length, 41);

  const sep = dcMachine({
    mode: "separately",
    vt: "250",
    vf: "125",
    ra: "0.2",
    rf: "125",
    kPhi: "1.2",
    pRot: "400",
    tauLoad: "60"
  });
  close(sep.ifield, 1);
  close(sep.pField, 125);
  close(sep.pConv - 400, sep.pOut, 1e-8);
  close(sep.pOut, 60 * sep.omega, 1e-8);

  assert.throws(() => dcMachine({
    mode: "shunt", vt: "250", ra: "0.2", rf: "125", kPhi: "1.2", pRot: "0", tauLoad: "2000"
  }), /pull-out/);
  assert.throws(() => dcMachine({
    mode: "shunt", vt: "250", ra: "0", rf: "125", kPhi: "1.2"
  }), /greater than zero/);
});

test("induction motor Thevenin model matches power balance and pullout torque", () => {
  const out = inductionMotor({
    vLine: "460",
    freq: "60",
    poles: "4",
    r1: "0.641",
    x1: "1.106",
    r2: "0.332",
    x2: "0.464",
    xm: "26.3",
    slip: "0.022",
    pRot: "2200"
  });
  close(out.nSync, 1800);
  close(out.nRpm, 1760.4);
  const vPh = 460 / Math.sqrt(3);
  const expectedVth = vPh * 26.3 / Math.hypot(0.641, 1.106 + 26.3);
  close(out.zTh.vThMag, expectedVth);
  close(out.pIn - out.pScl, out.pAg, 1e-7);
  close(out.pRcl, 0.022 * out.pAg, 1e-7);
  close(out.pConv, (1 - 0.022) * out.pAg, 1e-7);
  close(out.pOut, out.pConv - 2200, 1e-7);
  close(out.tauInd, out.pAg / out.omegaSync, 1e-8);

  const atPullout = inductionMotor({
    vLine: "460", freq: "60", poles: "4",
    r1: "0.641", x1: "1.106", r2: "0.332", x2: "0.464", xm: "26.3",
    slip: out.sMax, pRot: "0"
  });
  close(atPullout.tauInd, out.tauMax, 1e-8);
  assert.equal(out.torqueSpeedCurve.length, 101);

  assert.throws(() => inductionMotor({
    vLine: "460", freq: "60", poles: "3", r1: "0.5", x1: "1", r2: "0.3", x2: "0.5", xm: "25", slip: "0.02"
  }), /even integer/);
  assert.throws(() => inductionMotor({
    vLine: "460", freq: "60", poles: "4", r1: "0.5", x1: "1", r2: "0.3", x2: "0.5", xm: "25", slip: "0"
  }), /greater than 0/);
});

test("synchronous machine solves round-rotor generator and motor power angle", () => {
  const gen = synchronousMachine({
    mode: "generator",
    vLine: "480",
    p3ph: "40k",
    pf: "0.8",
    pfType: "lagging",
    xs: "1.0",
    ra: "0",
    freq: "60",
    poles: "4"
  });
  const vPh = 480 / Math.sqrt(3);
  const iaMag = 40000 / (Math.sqrt(3) * 480 * 0.8);
  close(gen.vPh, vPh);
  close(gen.ia.mag, iaMag);
  close(gen.q3ph, 30000, 1e-7);
  close(gen.deltaPulloutDeg, 90);
  close(gen.pMax, 3 * gen.ef.mag * vPh / 1.0, 1e-7);
  close(gen.pMax * Math.sin(gen.deltaDeg * Math.PI / 180), 40000, 1e-7);

  const motor = synchronousMachine({
    mode: "motor",
    vLine: "480",
    p3ph: "40k",
    pf: "0.8",
    pfType: "leading",
    xs: "1.0",
    ra: "0",
    freq: "60",
    poles: "4"
  });
  assert.ok(motor.deltaDeg < 0);
  assert.ok(motor.q3ph < 0);
  close(-3 * motor.ef.mag * vPh * Math.sin(motor.deltaDeg * Math.PI / 180), 40000, 1e-7);

  assert.throws(() => synchronousMachine({
    mode: "generator", vLine: "480", p3ph: "40k", pf: "0", xs: "1"
  }), /greater than 0/);
  assert.throws(() => synchronousMachine({
    mode: "generator", vLine: "480", p3ph: "40k", pf: "0.8", xs: "0"
  }), /greater than zero/);
});

test("per-unit conversion handles base change and Ohm-to-pu conversion", () => {
  const changed = perUnit({
    inputMode: "change_base",
    systemType: "three-phase",
    sOld: "10M",
    vOld: "13.8k",
    sNew: "100M",
    vNew: "13.2k",
    zInput: "0.02 + j0.10"
  });
  close(changed.zBaseOld, 19.044);
  close(changed.zBaseNew, 1.7424);
  const factor = 10 * (13.8 / 13.2) ** 2;
  close(changed.zPuNew.re, 0.02 * factor);
  close(changed.zPuNew.im, 0.10 * factor);
  close(changed.zActual.re, 0.02 * 19.044);

  const fromOhms = perUnit({
    inputMode: "from_ohms",
    systemType: "single-phase",
    sNew: "10k",
    vNew: "200",
    zInput: "2 + j4"
  });
  close(fromOhms.zBaseNew, 4);
  close(fromOhms.zPuNew.re, 0.5);
  close(fromOhms.zPuNew.im, 1.0);

  assert.throws(() => perUnit({
    inputMode: "change_base", sOld: "10M", vOld: "0", sNew: "100M", vNew: "13.2k", zInput: "0.1"
  }), /greater than zero/);
  assert.throws(() => perUnit({
    inputMode: "from_ohms", sNew: "10M", vNew: "13.2k", zInput: "10 20"
  }), /complex/);
});

test("three-phase solver computes balanced Delta and Wye loads with feeder drop", () => {
  const delta = threePhase({
    connection: "delta",
    vLine: "400",
    zLoad: "12 + j16",
    zLine: "0"
  });
  close(delta.iPhase.mag, 20);
  close(delta.iLine.mag, 20 * Math.sqrt(3));
  close(delta.pLoad, 14400);
  close(delta.qLoad, 19200);
  close(delta.sLoad, 24000);
  close(delta.pf, 0.6);
  assert.equal(delta.pfType, "lagging");
  close(delta.zYEquiv.re, 4);
  close(delta.zYEquiv.im, 16 / 3);

  const wye = threePhase({
    connection: "wye",
    vLine: "400",
    zLoad: "4 + j3",
    zLine: "1 + j1"
  });
  const expectedI = (400 / Math.sqrt(3)) / Math.hypot(5, 4);
  close(wye.iLine.mag, expectedI);
  close(wye.pLineLoss, 3 * expectedI * expectedI * 1);
  close(wye.pLoad, 3 * expectedI * expectedI * 4);
  close(wye.pSource, wye.pLoad + wye.pLineLoss, 1e-8);

  assert.throws(() => threePhase({ connection: "wye", vLine: "400", zLoad: "-5 + j2" }), /nonnegative/);
  assert.throws(() => threePhase({ connection: "wye", vLine: "400", zLoad: "0" }), /nonzero/);
});

test("power factor correction sizes Delta/Wye capacitor banks and current reduction", () => {
  const delta = pfCorrection({
    systemType: "three-phase",
    bankConnection: "delta",
    pLoad: "50k",
    vRms: "400",
    freq: "50",
    pfOld: "0.7",
    pfOldType: "lagging",
    pfNew: "0.95",
    pfNewType: "lagging"
  });
  const qOld = 50000 * Math.tan(Math.acos(0.7));
  const qNew = 50000 * Math.tan(Math.acos(0.95));
  const qComp = qOld - qNew;
  close(delta.qComp, qComp);
  close(delta.cPerPhase, qComp / (3 * 2 * Math.PI * 50 * 400 * 400));
  close(delta.currentReductionPct, (1 - 0.7 / 0.95) * 100);
  close(delta.lossReductionPct, (1 - (0.7 / 0.95) ** 2) * 100);

  const wye = pfCorrection({
    systemType: "three-phase",
    bankConnection: "wye",
    pLoad: "50k",
    vRms: "400",
    freq: "50",
    pfOld: "0.7",
    pfOldType: "lagging",
    pfNew: "0.95",
    pfNewType: "lagging"
  });
  close(wye.cPerPhase, 3 * delta.cPerPhase, 1e-12);

  assert.throws(() => pfCorrection({
    pLoad: "50k", vRms: "400", freq: "50", pfOld: "1.2", pfNew: "0.95"
  }), /at most 1/);
});

test("transmission line computes Short, Medium Pi, and Long hyperbolic ABCD models", () => {
  const shortLine = transmissionLine({
    model: "short",
    lengthKm: "40",
    rPerKm: "0.15",
    xPerKm: "0.5",
    gPerKm: "0",
    bPerKm: "3u",
    vrLine: "132k",
    pr3ph: "40M",
    pf: "0.8",
    pfType: "lagging"
  });
  close(shortLine.A.re, 1);
  close(shortLine.B.re, 6);
  close(shortLine.B.im, 20);
  close(shortLine.C.mag, 0);
  close(shortLine.reciprocityError, 0);
  const ir = 40e6 / (Math.sqrt(3) * 132000 * 0.8);
  close(shortLine.ir.mag, ir);
  close(shortLine.pLoss, 3 * ir * ir * 6, 1e-4);
  close(shortLine.pSend, 40e6 + shortLine.pLoss, 1e-4);

  const mediumLine = transmissionLine({
    model: "medium",
    lengthKm: "200",
    rPerKm: "0.1",
    xPerKm: "0.4",
    gPerKm: "0",
    bPerKm: "3u",
    vrLine: "220k",
    pr3ph: "150M",
    pf: "0.9",
    pfType: "lagging"
  });
  close(mediumLine.reciprocityError, 0, 1e-12);
  // A = 1 + (j0.0006)*(20 + j80)/2 = (1 - 0.024) + j0.006 = 0.976 + j0.006
  close(mediumLine.A.re, 0.976);
  close(mediumLine.A.im, 0.006);

  const longLine = transmissionLine({
    model: "long",
    lengthKm: "300",
    rPerKm: "0.05",
    xPerKm: "0.35",
    gPerKm: "0",
    bPerKm: "4u",
    vrLine: "400k",
    pr3ph: "300M",
    pf: "0.95",
    pfType: "lagging"
  });
  close(longLine.reciprocityError, 0, 1e-12);
  assert.ok(longLine.zc !== null);

  assert.throws(() => transmissionLine({
    model: "short", lengthKm: "2500", rPerKm: "0.1", xPerKm: "0.4", vrLine: "132k", pr3ph: "10M", pf: "0.9"
  }), /2000/);
});

test("fault analysis computes 3PH, SLG, LL, and DLG sequence and phase quantities", () => {
  const base = { vf: "1", z1: "j0.15", z2: "j0.15", z0: "j0.08", zf: "0", sBase: "100M", vBase: "13.8k" };

  const f3ph = faultAnalysis({ ...base, faultType: "3ph" });
  close(f3ph.faultCurrentPu, 1 / 0.15);
  close(f3ph.phaseVoltages.a.mag, 0);
  close(f3ph.phaseVoltages.b.mag, 0);

  const slg = faultAnalysis({ ...base, faultType: "slg" });
  close(slg.sequenceCurrents.i1.im, -1 / 0.38);
  close(slg.faultCurrentPu, 3 / 0.38);
  close(slg.phaseVoltages.a.mag, 0);
  close(slg.phaseCurrents.b.mag, 0);
  close(slg.phaseCurrents.c.mag, 0);

  const ll = faultAnalysis({ ...base, faultType: "ll" });
  close(ll.sequenceCurrents.i0.mag, 0);
  close(ll.phaseCurrents.a.mag, 0);
  close(ll.faultCurrentPu, Math.sqrt(3) / 0.30);
  close(ll.phaseVoltages.b.re, -0.5);
  close(ll.phaseVoltages.c.re, -0.5);

  const dlg = faultAnalysis({ ...base, faultType: "dlg" });
  close(dlg.phaseVoltages.b.mag, 0);
  close(dlg.phaseVoltages.c.mag, 0);
  close(dlg.groundCurrent.mag, 3 * (0.25806451612903225 / 0.08), 1e-7);

  const openZero = faultAnalysis({ ...base, z0: "inf", faultType: "slg" });
  close(openZero.faultCurrentPu, 0);

  assert.throws(() => faultAnalysis({ ...base, z1: "0", faultType: "3ph" }), /nonzero/);
  assert.throws(() => faultAnalysis({ ...base, zf: "-0.1", faultType: "slg" }), /negative/);
});

test("Newton-Raphson load flow solves 2-bus analytical case and 3-bus Slack/PV/PQ network", () => {
  const twoBus = loadFlow({
    buses: "1 SLACK 1.0 0 0 0\n2 PQ 1.0 0 -0.5 0",
    branches: "1 2 0 0.2 0",
    tolerance: "1e-9",
    maxIter: "20"
  });
  const expectedDeltaRad = 0.5 * Math.asin(-0.2);
  const expectedV2 = Math.cos(expectedDeltaRad);
  close(twoBus.buses[1].angleDeg, expectedDeltaRad * 180 / Math.PI, 1e-7);
  close(twoBus.buses[1].vMag, expectedV2, 1e-8);
  close(twoBus.buses[0].pCalc, 0.5, 1e-8);
  close(twoBus.buses[0].qCalc, (Math.sin(expectedDeltaRad) ** 2) / 0.2, 1e-8);

  const threeBus = loadFlow({
    buses: "1 SLACK 1.05 0 0 0\n2 PV 1.04 0 0.8 0\n3 PQ 1.0 0 -1.2 -0.5",
    branches: "1 2 0.02 0.06 0.06\n1 3 0.08 0.24 0.05\n2 3 0.06 0.18 0.04",
    tolerance: "1e-8",
    maxIter: "25"
  });
  assert.equal(threeBus.converged, true);
  assert.ok(threeBus.maxMismatch < 1e-8);
  close(threeBus.buses[1].vMag, 1.04);
  close(threeBus.buses[1].pCalc, 0.8, 1e-8);
  close(threeBus.buses[2].pCalc, -1.2, 1e-8);
  close(threeBus.buses[2].qCalc, -0.5, 1e-8);
  const sumP = threeBus.buses.reduce((s, b) => s + b.pCalc, 0);
  const sumQ = threeBus.buses.reduce((s, b) => s + b.qCalc, 0);
  close(sumP, threeBus.totalLoss.p, 1e-8);
  close(sumQ, threeBus.totalLoss.q, 1e-8);

  assert.throws(() => loadFlow({
    buses: "1 PV 1.0 0 0 0\n2 PQ 1.0 0 -0.5 0",
    branches: "1 2 0.02 0.1"
  }), /one SLACK/);

  assert.throws(() => loadFlow({
    buses: "1 SLACK 1.0 0 0 0\n2 PQ 1.0 0 -0.5 0\n3 PQ 1.0 0 -0.2 0",
    branches: "1 2 0.02 0.1"
  }), /disconnected/);

  const elevenBuses = Array.from({ length: 11 }, (_, i) => (i + 1) + (i === 0 ? " SLACK 1 0 0 0" : " PQ 1 0 -0.1 0")).join("\n");
  assert.throws(() => loadFlow({ buses: elevenBuses, branches: "1 2 0.01 0.1" }), /up to 10/);
});
