"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["control-tools.js"] });
const {
  polyRoots,
  routhHurwitz,
  transferFunction,
  stateSpace
} = window.ControlTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

function assertPolyClose(actual, expected, tolerance = 1e-10) {
  assert.equal(actual.length, expected.length, actual + " vs " + expected);
  for (let i = 0; i < expected.length; i++) close(actual[i], expected[i], tolerance);
}

test("Transfer function finds exact poles, zeros, and Routh-Hurwitz stability verdicts including special cases", () => {
  // G(s) = (2s + 8) / ((s + 1)(s + 2)(s + 3))
  const tf = transferFunction({ num: "2, 8", den: "1, 6, 11, 6", kp: "1", ki: "0", kd: "0" });
  assert.equal(tf.poles.length, 3);
  close(tf.poles[0].re, -1); close(tf.poles[0].im, 0);
  close(tf.poles[1].re, -2); close(tf.poles[1].im, 0);
  close(tf.poles[2].re, -3); close(tf.poles[2].im, 0);
  assert.equal(tf.zeros.length, 1);
  close(tf.zeros[0].re, -4); close(tf.zeros[0].im, 0);
  assert.equal(tf.stability, "Stable");
  assert.equal(tf.routh.signChanges, 0);
  assertPolyClose(tf.routh.firstColumn, [1, 6, 10, 6]);

  // Unstable with 2 RHP poles: (s + 2)(s^2 - s + 4) = s^3 + s^2 + 2s + 8
  const rUnstable = routhHurwitz("1, 1, 2, 8");
  assert.equal(rUnstable.signChanges, 2);
  assert.equal(rUnstable.rhpPoles, 2);
  assert.equal(rUnstable.verdict, "Unstable");

  // All-zero row, marginally stable: (s + 2)(s^2 + 4) = s^3 + 2s^2 + 4s + 8
  const rMarginal = routhHurwitz("1, 2, 4, 8");
  assert.equal(rMarginal.hasZeroRow, true);
  assert.equal(rMarginal.signChanges, 0);
  assert.equal(rMarginal.verdict, "Marginally stable");

  // All-zero row, unstable (repeated poles on jw axis): (s^2 + 1)^2 = s^4 + 2s^2 + 1
  const rRepeatedJw = routhHurwitz("1, 0, 2, 0, 1");
  assert.equal(rRepeatedJw.hasZeroRow, true);
  assert.equal(rRepeatedJw.verdict, "Unstable");

  // Zero in first column only (epsilon method): s^4 + s^3 + 2s^2 + 2s + 3
  const rEps = routhHurwitz("1, 1, 2, 2, 3");
  assert.equal(rEps.hasEpsilon, true);
  assert.equal(rEps.signChanges, 2);
  assert.equal(rEps.verdict, "Unstable");

  // Degree 8 polynomial: (s^2 + 2s + 2)(s^2 + 4s + 5)(s^2 + 6s + 10)(s^2 + 8s + 17)
  const deg8 = transferFunction({
    num: "1",
    den: "1, 20, 174, 860, 2649, 5240, 6576, 4880, 1700",
    kp: "1", ki: "0", kd: "0"
  });
  assert.equal(deg8.poles.length, 8);
  assert.equal(deg8.stability, "Stable");
  close(deg8.poles[0].re, -1, 1e-6);
  close(Math.abs(deg8.poles[0].im), 1, 1e-6);
  close(deg8.poles[6].re, -4, 1e-6);
  close(Math.abs(deg8.poles[6].im), 1, 1e-6);

  // Degree 8: s^8 - 1 (3 RHP roots)
  const roots8 = polyRoots("1 0 0 0 0 0 0 0 -1");
  assert.equal(roots8.length, 8);
  close(roots8[0].re, 1, 1e-10);
  assert.equal(routhHurwitz("1 0 0 0 0 0 0 0 -1").verdict, "Unstable");
});

test("Step and impulse responses match exact analytical solutions for first, second, and biproper systems", () => {
  // G(s) = 4 / (s + 2): y_step(t) = 2(1 - e^-2t), h(t) = 4e^-2t
  const firstOrder = transferFunction({ num: "4", den: "1, 2", kp: "1", ki: "0", kd: "0" });
  close(firstOrder.dcGain, 2);
  assert.equal(firstOrder.hasImpulseDelta, false);
  for (const [t, y] of firstOrder.step) close(y, 2 * (1 - Math.exp(-2 * t)), 1e-10);
  for (const [t, h] of firstOrder.impulse) close(h, 4 * Math.exp(-2 * t), 1e-10);
  close(firstOrder.stepMetrics.overshootPct, 0);
  close(firstOrder.stepMetrics.riseTime, Math.log(3), 0.02);
  close(firstOrder.stepMetrics.settlingTime, -Math.log(0.02) / 2, 0.03);

  // Biproper: G(s) = (s + 3) / (s + 2) = 1 + 1/(s + 2)
  const biproper = transferFunction({ num: "1, 3", den: "1, 2", kp: "1", ki: "0", kd: "0" });
  assert.equal(biproper.hasImpulseDelta, true);
  close(biproper.impulseDelta, 1);
  close(biproper.step[0][1], 1);
  for (const [t, y] of biproper.step) close(y, 1.5 - 0.5 * Math.exp(-2 * t), 1e-10);
  for (const [t, h] of biproper.impulse) close(h, Math.exp(-2 * t), 1e-10);

  // Underdamped 2nd-order: G(s) = 4 / (s^2 + 2s + 4) -> wn = 2, zeta = 0.5, wd = sqrt(3)
  const secondOrder = transferFunction({ num: "4", den: "1, 2, 4", kp: "1", ki: "0", kd: "0" });
  const wd = Math.sqrt(3);
  for (const [t, y] of secondOrder.step) {
    const exact = 1 - Math.exp(-t) * (Math.cos(wd * t) + Math.sin(wd * t) / wd);
    close(y, exact, 1e-10);
  }
  const exactOvershoot = 100 * Math.exp(-Math.PI / wd);
  close(secondOrder.stepMetrics.overshootPct, exactOvershoot, 0.05);
  close(secondOrder.stepMetrics.peakTime, Math.PI / wd, 0.05);
});

test("Bode gain/phase margins and Nyquist points match textbook values", () => {
  // G(s) = 10 / (s^3 + 6s^2 + 11s + 6): w_pc = sqrt(11), G(jw_pc) = -1/6, GM = 6
  const tf3 = transferFunction({ num: "10", den: "1, 6, 11, 6", kp: "1", ki: "0", kd: "0" });
  close(tf3.bode.wpc, Math.sqrt(11), 1e-7);
  close(tf3.bode.gainMargin, 6, 1e-6);
  close(tf3.bode.gainMarginDb, 20 * Math.log10(6), 1e-6);
  assert.ok(tf3.bode.wgc > 0 && tf3.bode.phaseMargin > 0);
  close(tf3.nyquist.points[0].omega, 0);
  close(tf3.nyquist.points[0].re, 10 / 6);
  close(tf3.nyquist.points[0].im, 0);

  // Type-1: G(s) = 1 / (s(s + 1)(s + 2)) -> w_pc = sqrt(2), GM = 6
  const type1 = transferFunction({ num: "1", den: "1, 3, 2, 0", kp: "1", ki: "0", kd: "0" });
  close(type1.bode.wpc, Math.sqrt(2), 1e-7);
  close(type1.bode.gainMargin, 6, 1e-6);
  assert.ok(type1.bode.phaseMargin > 52 && type1.bode.phaseMargin < 55);
  assert.equal(type1.nyquist.clipped, true);

  // First-order with gain 2: G(s) = 2 / (s + 1) -> w_gc = sqrt(3), PM = 120 deg, GM = infinite (null)
  const p2 = transferFunction({ num: "2", den: "1, 1", kp: "1", ki: "0", kd: "0" });
  close(p2.bode.wgc, Math.sqrt(3), 1e-7);
  close(p2.bode.phaseMargin, 120, 1e-5);
  assert.equal(p2.bode.gainMargin, null);
  assert.equal(p2.bode.wpc, null);

  // Always < 0 dB: G(s) = 1 / (s + 2) -> both margins infinite (null)
  const small = transferFunction({ num: "1", den: "1, 2", kp: "1", ki: "0", kd: "0" });
  assert.equal(small.bode.gainMargin, null);
  assert.equal(small.bode.phaseMargin, null);
});

test("Root locus asymptotes and closed-loop branches satisfy D(s) + K N(s) = 0", () => {
  // G(s) = 1 / (s(s + 2)(s + 4)) = 1 / (s^3 + 6s^2 + 8s)
  const tf = transferFunction({ num: "1", den: "1, 6, 8, 0", kp: "1", ki: "0", kd: "0" });
  const rl = tf.rootLocus;
  assert.equal(rl.branches.length, 3);
  assert.equal(rl.asymptotes.excess, 3);
  close(rl.asymptotes.centroid, -2);
  assertPolyClose(rl.asymptotes.anglesDeg, [60, 180, 300]);

  // Verify every point on every branch is a root of D(s) + K N(s) = 0.
  for (const branch of rl.branches) {
    for (const pt of branch) {
      if (pt.re === null) continue;
      // Evaluate (s^3 + 6s^2 + 8s + K) at s = pt.re + j*pt.im
      const r = pt.re, im = pt.im;
      const s2r = r * r - im * im, s2i = 2 * r * im;
      const s3r = s2r * r - s2i * im, s3i = s2r * im + s2i * r;
      const valR = s3r + 6 * s2r + 8 * r + pt.k;
      const valI = s3i + 6 * s2i + 8 * im;
      assert.ok(Math.hypot(valR, valI) < 1e-6 * Math.max(1, pt.k), "Residual too large at K=" + pt.k);
    }
  }
});

test("Unity-feedback PID closed loop matches analytical T(s) and tracks step setpoint", () => {
  // Plant 1 / (s + 2) with PI (Kp = 3, Ki = 4, Kd = 0) -> T(s) = (3s + 4) / (s^2 + 5s + 4)
  const pi = transferFunction({ num: "1", den: "1, 2", kp: "3", ki: "4", kd: "0" });
  assertPolyClose(pi.pid.num, [3, 4]);
  assertPolyClose(pi.pid.den, [1, 5, 4]);
  assert.equal(pi.pid.stability, "Stable");
  close(pi.pid.poles[0].re, -1);
  close(pi.pid.poles[1].re, -4);
  close(pi.pid.dcGain, 1);

  // Plant 1 / (s^2 + 3s + 2) with full PID (Kp = 4, Ki = 2, Kd = 1)
  // T(s) = (s^2 + 4s + 2) / (s^3 + 4s^2 + 6s + 2)
  const pid = transferFunction({ num: "1", den: "1, 3, 2", kp: "4", ki: "2", kd: "1" });
  assertPolyClose(pid.pid.num, [1, 4, 2]);
  assertPolyClose(pid.pid.den, [1, 4, 6, 2]);
  assert.equal(pid.pid.stability, "Stable");
  close(pid.pid.dcGain, 1);
  close(pid.pid.step.at(-1)[1], 1, 1e-2);
});

test("State-space computes eigenvalues, controllability/observability ranks, and transfer function", () => {
  // SISO controllable & observable with feedthrough D = 3
  const siso = stateSpace({
    a: "0 1\n-2 -3",
    b: "0\n1",
    c: "1 2",
    d: "3"
  });
  assert.equal(siso.n, 2);
  close(siso.eigenvalues[0].re, -1);
  close(siso.eigenvalues[1].re, -2);
  assert.equal(siso.stability, "Stable");
  assert.equal(siso.controllabilityRank, 2);
  assert.equal(siso.controllable, true);
  assert.equal(siso.observabilityRank, 2);
  assert.equal(siso.observable, true);
  assertPolyClose(siso.transferFunction.num, [3, 11, 7]);
  assertPolyClose(siso.transferFunction.den, [1, 3, 2]);

  // Uncontrollable, observable
  const unctrb = stateSpace({ a: "-1 0\n0 -2", b: "1\n0", c: "1 1", d: "0" });
  assert.equal(unctrb.controllabilityRank, 1);
  assert.equal(unctrb.controllable, false);
  assert.equal(unctrb.observabilityRank, 2);
  assert.equal(unctrb.observable, true);
  assertPolyClose(unctrb.transferFunction.num, [1, 2]);
  assertPolyClose(unctrb.transferFunction.den, [1, 3, 2]);

  // Controllable, unobservable
  const unobsv = stateSpace({ a: "-1 0\n0 -2", b: "1\n1", c: "1 0", d: "0" });
  assert.equal(unobsv.controllabilityRank, 2);
  assert.equal(unobsv.controllable, true);
  assert.equal(unobsv.observabilityRank, 1);
  assert.equal(unobsv.observable, false);

  // Widely scaled diagonal eigenvalues still give exact controllability rank
  const stiffCtrb = stateSpace({ a: "-1000 0; 0 -1", b: "1; 1", c: "1 1", d: "0" });
  assert.equal(stiffCtrb.controllabilityRank, 2);

  // MIMO 3-state, 2-input, 2-output
  const mimo = stateSpace({
    a: "-1 0 0\n0 -2 0\n0 0 -3",
    b: "1 0\n0 1\n1 1",
    c: "1 0 0\n0 1 1",
    d: "0 0\n0 0"
  });
  assert.equal(mimo.controllabilityRank, 3);
  assert.equal(mimo.observabilityRank, 3);
  assertPolyClose(mimo.transferFunction.den, [1, 6, 11, 6]);
  assertPolyClose(mimo.transferFunction.numerators[0][0], [1, 5, 6]);
  assertPolyClose(mimo.transferFunction.numerators[0][1], [0]);
});

test("Transfer function and state-space reject invalid, oversized, improper, and mismatched inputs", () => {
  assert.throws(() => transferFunction({ num: "", den: "1, 2", kp: "1", ki: "0", kd: "0" }), /empty/);
  assert.throws(() => transferFunction({ num: "0, 0", den: "1, 2", kp: "1", ki: "0", kd: "0" }), /identically zero/);
  assert.throws(() => transferFunction({ num: "1", den: "0, 0", kp: "1", ki: "0", kd: "0" }), /identically zero/);
  assert.throws(() => transferFunction({ num: "1", den: "5", kp: "1", ki: "0", kd: "0" }), /between 1 and 8/);
  assert.throws(() => transferFunction({ num: "1", den: "1 2 3 4 5 6 7 8 9 10", kp: "1", ki: "0", kd: "0" }), /between 1 and 8/);
  assert.throws(() => transferFunction({ num: "1, 2, 3", den: "1, 2", kp: "1", ki: "0", kd: "0" }), /proper/);
  assert.throws(() => transferFunction({ num: "1, x", den: "1, 2", kp: "1", ki: "0", kd: "0" }), /finite number/);
  assert.throws(() => transferFunction({ num: "1", den: "1, 2", kp: "0", ki: "0", kd: "0" }), /nonzero PID/);
  assert.throws(() => transferFunction({ num: "1, 2", den: "1, 3", kp: "1", ki: "0", kd: "1" }), /strictly proper/);

  assert.throws(() => stateSpace({ a: "1 2 3\n4 5 6", b: "1\n2", c: "1 2 3", d: "0" }), /square/);
  const a9 = Array.from({ length: 9 }, () => "1 0 0 0 0 0 0 0 0").join("\n");
  assert.throws(() => stateSpace({ a: a9, b: "1", c: "1", d: "0" }), /at most 8 rows/);
  assert.throws(() => stateSpace({ a: "0 1\n-2 -3", b: "0 1", c: "1 0", d: "0" }), /2 rows/);
  assert.throws(() => stateSpace({ a: "0 1\n-2 -3", b: "0\n1", c: "1\n0", d: "0" }), /2 columns/);
  assert.throws(() => stateSpace({ a: "0 1\n-2 -3", b: "0\n1", c: "1 0", d: "0 0" }), /1x1/);
});
