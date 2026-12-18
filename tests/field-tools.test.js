"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["field-tools.js"] });
const {
  smithChart,
  fieldMap,
  antennaPattern,
  pnJunction,
  semiconductor,
  MATERIALS_300K
} = window.FieldTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

function cDiv(ar, ai, br, bi) {
  const d = br * br + bi * bi;
  return [(ar * br + ai * bi) / d, (ai * br - ar * bi) / d];
}

test("Smith chart solves Gamma, VSWR, Z_in, quarter-wave match, and single-stub matching", () => {
  const realLoad = smithChart({ z0: "50", zl: "200", distanceLambda: "0.25" });
  close(realLoad.zNorm.re, 4);
  close(realLoad.zNorm.im, 0);
  close(realLoad.gammaL.re, 0.6);
  close(realLoad.gammaL.im, 0);
  close(realLoad.vswr, 4);
  close(realLoad.returnLossDb, -20 * Math.log10(0.6));
  close(realLoad.zIn.re, 12.5);
  close(realLoad.zIn.im, 0, 1e-10);
  assert.equal(realLoad.qwMatch.direct, true);
  close(realLoad.qwMatch.zQuarterWave, 100);

  const complexLoad = smithChart({
    z0: "50",
    zl: "100 + j50",
    distanceLambda: "0.125",
    stubType: "shunt",
    stubTermination: "short"
  });
  close(complexLoad.zNorm.re, 2);
  close(complexLoad.zNorm.im, 1);
  close(complexLoad.gammaL.re, 0.4);
  close(complexLoad.gammaL.im, 0.2);
  close(complexLoad.gammaL.mag, Math.sqrt(0.2));
  assert.equal(complexLoad.qwMatch.direct, false);
  close(complexLoad.qwMatch.rMin, 50 / complexLoad.vswr);
  close(complexLoad.qwMatch.zQwMin, Math.sqrt(50 * complexLoad.qwMatch.rMin));

  // Verify both shunt short-circuited stub solutions actually match y_total = 1 + j0
  assert.equal(complexLoad.stubSolutions.length, 2);
  for (const sol of complexLoad.stubSolutions) {
    const t = Math.tan(2 * Math.PI * sol.dLambda);
    const [yRe, yIm] = cDiv(1 - 1 * t, 2 * t, 2, 1 + t);
    const bStub = -1 / Math.tan(2 * Math.PI * sol.lLambda);
    close(yRe, 1, 1e-10);
    close(yIm + bStub, 0, 1e-10);
  }

  // Verify series open-circuited stub matching on zNorm = 1 + j1
  const r1Series = smithChart({
    z0: "50",
    zl: "50 + j50",
    stubType: "series",
    stubTermination: "open"
  });
  assert.equal(r1Series.stubSolutions.length, 2);
  for (const sol of r1Series.stubSolutions) {
    const t = Math.tan(2 * Math.PI * sol.dLambda);
    const [zRe, zIm] = cDiv(1, 1 + t, 1 - t, t);
    const xStub = -1 / Math.tan(2 * Math.PI * sol.lLambda);
    close(zRe, 1, 1e-10);
    close(zIm + xStub, 0, 1e-10);
  }

  // Verify r_L = 1 shunt stub case where one solution is d = 0.25 lambda
  const r1Shunt = smithChart({
    z0: "50",
    zl: "50 + j50",
    stubType: "shunt",
    stubTermination: "short"
  });
  assert.equal(r1Shunt.stubSolutions.length, 2);
  assert.ok(r1Shunt.stubSolutions.some(sol => Math.abs(sol.dLambda - 0.25) < 1e-9 && Math.abs(sol.normImagAtStub - 1) < 1e-9));

  assert.throws(() => smithChart({ z0: "0", zl: "50" }), /greater than zero/);
  assert.throws(() => smithChart({ z0: "50", zl: "-10 + j20" }), /zero or positive/);
});

test("point charge and line current field map matches Coulomb and Biot-Savart laws", () => {
  const ke = 1 / (4 * Math.PI * 8.8541878128e-12);
  const mono = fieldMap({ mode: "charge", sources: "0 0 1n", probeX: "0", probeY: "1", span: "2", gridN: "9" });
  close(mono.probe.ex, 0, 1e-10);
  close(mono.probe.ey, ke * 1e-9, 1e-6);
  close(mono.probe.potential, ke * 1e-9, 1e-6);
  assert.ok(mono.grid.length > 0 && mono.grid.length <= 81);

  const dipole = fieldMap({ mode: "charge", sources: "1 0 1n\n-1 0 -1n", probeX: "0", probeY: "0" });
  close(dipole.probe.potential, 0, 1e-10);
  close(dipole.probe.ey, 0, 1e-10);
  close(dipole.probe.ex, -2 * ke * 1e-9, 1e-6);

  const wire = fieldMap({ mode: "current", sources: "0 0 5", probeX: "1", probeY: "0" });
  close(wire.probe.bx, 0, 1e-15);
  close(wire.probe.by, 1e-6, 1e-15);
  close(wire.probe.hMag, 5 / (2 * Math.PI), 1e-10);

  assert.throws(() => fieldMap({ mode: "charge", sources: "1 2 1n", probeX: "1", probeY: "2" }), /coincides/);
  assert.throws(() => fieldMap({ mode: "current", sources: "", probeX: "0", probeY: "1" }), /at least one/);
  assert.throws(() => fieldMap({ mode: "charge", sources: "0 0 1n", gridN: "25" }), /between 5 and 21/);
});

test("antenna pattern matches half-wave dipole, short dipole, and ULA textbook directivity", () => {
  const halfWave = antennaPattern({ mode: "dipole", lengthLambda: "0.5" });
  close(halfWave.peakAngleDeg, 90, 1e-8);
  close(halfWave.directivity, 1.640922, 1e-4);
  close(halfWave.directivityDbi, 10 * Math.log10(1.640922), 1e-3);
  close(halfWave.rRad, 73.129, 0.05);
  close(halfWave.hpbwDeg, 78.08, 0.15);

  const shortDip = antennaPattern({ mode: "dipole", lengthLambda: "0.01" });
  close(shortDip.directivity, 1.5, 1e-3);
  close(shortDip.hpbwDeg, 90, 0.5);

  const ula = antennaPattern({ mode: "ula", elements: "8", spacingLambda: "0.5", phaseDeg: "0" });
  close(ula.peakAngleDeg, 90, 1e-8);
  close(ula.directivity, 8, 1e-3);
  assert.equal(ula.gratingLobes, false);
  assert.ok(ula.sidelobeLevelDb < -12 && ula.sidelobeLevelDb > -14);

  const grating = antennaPattern({ mode: "ula", elements: "4", spacingLambda: "1.5", phaseDeg: "0" });
  assert.equal(grating.gratingLobes, true);
  assert.ok(grating.principalMaximaCount > 1);

  assert.throws(() => antennaPattern({ mode: "dipole", lengthLambda: "0" }), /between 0.001 and 5/);
  assert.throws(() => antennaPattern({ mode: "ula", elements: "1", spacingLambda: "0.5" }), /between 2 and 64/);
  assert.throws(() => antennaPattern({ mode: "ula", elements: "65", spacingLambda: "0.5" }), /between 2 and 64/);
});

test("PN junction calculates built-in potential, depletion widths, capacitance, and Shockley I-V at 300 K", () => {
  const q = 1.602176634e-19;
  const kB = 1.380649e-23;
  const vt = (kB * 300) / q;
  const eps0Cm = 8.8541878128e-14;

  const eq = pnJunction({ material: "Si", na: "1e17", nd: "1e15", va: "0", area: "1e-4", isat: "1p", n: "1" });
  const expectedVbi = vt * Math.log((1e17 * 1e15) / (MATERIALS_300K.si.ni ** 2));
  close(eq.vbi, expectedVbi, 1e-10);
  close(eq.current, 0, 1e-18);
  close(eq.xpCm / eq.xnCm, 0.01, 1e-10);

  const rev = pnJunction({ material: "Si", na: "1e17", nd: "1e15", va: "-4", area: "1e-4", isat: "1p", n: "1" });
  const expectedW = Math.sqrt((2 * 11.7 * eps0Cm / q) * (1 / 1e17 + 1 / 1e15) * (expectedVbi + 4));
  close(rev.wCm, expectedW, 1e-10);
  close(rev.cj, 11.7 * eps0Cm * 1e-4 / expectedW, 1e-18);
  close(rev.eMax, (2 * (expectedVbi + 4)) / expectedW, 1e-4);

  const fwd = pnJunction({ material: "Si", na: "1e17", nd: "1e15", va: "0.6", area: "1e-4", isat: "1p", n: "1" });
  close(fwd.current, 1e-12 * (Math.exp(0.6 / vt) - 1), 1e-10);

  const beyond = pnJunction({ material: "Ge", na: "1e17", nd: "1e15", va: "1.0" });
  assert.equal(beyond.depletionValid, false);
  assert.equal(beyond.wCm, null);

  assert.throws(() => pnJunction({ material: "Ge", na: "1e10", nd: "1e10" }), /exceed ni\^2/);
  assert.throws(() => pnJunction({ material: "Si", na: "1e17", nd: "1e15", n: "0.5" }), /between 1 and 5/);
});

test("semiconductor equilibrium solves doped Si, Ge, and GaAs carriers and Fermi level at 300 K", () => {
  const kT = (1.380649e-23 * 300) / 1.602176634e-19;

  const intrinsicSi = semiconductor({ material: "Si", nd: "0", na: "0" });
  assert.equal(intrinsicSi.type, "Intrinsic");
  close(intrinsicSi.n0, 1.5e10, 1e2);
  close(intrinsicSi.p0, 1.5e10, 1e2);
  close(intrinsicSi.efMinusEi, 0, 1e-12);

  const nSi = semiconductor({ material: "Si", nd: "1e16", na: "0" });
  assert.equal(nSi.type, "n-type");
  close(nSi.n0, 1e16, 1e6);
  close(nSi.p0, 2.25e4, 1e-4);
  close(nSi.massActionProduct, 2.25e20, 1e10);
  close(nSi.efMinusEi, kT * Math.log(1e16 / 1.5e10), 1e-9);
  close(nSi.ecMinusEf, kT * Math.log(2.8e19 / nSi.n0), 1e-9);

  const compGaAs = semiconductor({ material: "GaAs", nd: "1e15", na: "3e15" });
  assert.equal(compGaAs.type, "p-type");
  close(compGaAs.p0, 2e15, 1e3);
  close(compGaAs.n0, (1.8e6 ** 2) / 2e15, 1e-10);
  assert.ok(compGaAs.efMinusEi < 0);

  const geNearIntrinsic = semiconductor({ material: "Ge", nd: "1e14", na: "0" });
  const expectedGeN = 0.5 * (1e14 + Math.hypot(1e14, 2 * 2.4e13));
  close(geNearIntrinsic.n0, expectedGeN, 1e4);
  close(geNearIntrinsic.p0, (2.4e13 ** 2) / expectedGeN, 1e4);

  assert.throws(() => semiconductor({ material: "SiC", nd: "1e16", na: "0" }), /supported semiconductor/);
  assert.throws(() => semiconductor({ material: "Si", nd: "-1e15", na: "0" }), /zero or positive/);
});
