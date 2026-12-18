"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["signal-tools.js"] });
const { convolve, sampling, firDesign } = window.SignalTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

test("discrete convolution computes exact linear and circular outputs with shifted indices", () => {
  const lin = convolve({ x: "1, 2, 3, 4", nx0: "-1", h: "1, 1, 1", nh0: "2", mode: "linear" });
  assert.equal(lin.ny0, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(lin.y)), [1, 3, 6, 9, 7, 4]);
  assert.deepEqual(JSON.parse(JSON.stringify(lin.yPoints)), [[1, 1], [2, 3], [3, 6], [4, 9], [5, 7], [6, 4]]);
  close(lin.sumX * lin.sumH, lin.sumY, 1e-12);
  close(lin.sumY, 30, 1e-12);
  close(lin.energyY, 192, 1e-12);
  assert.equal(lin.peak.n, 4);
  close(lin.peak.value, 9, 1e-12);

  const circ = convolve({ x: "1, 2, 3, 4", h: "1, 0, 1, 0", mode: "circular" });
  assert.equal(circ.ny0, 0);
  assert.deepEqual(JSON.parse(JSON.stringify(circ.y)), [4, 6, 4, 6]);

  assert.throws(() => convolve({ x: "", h: "1, 2" }), /at least one sample/);
  assert.throws(() => convolve({ x: "1, abc", h: "1" }), /finite number/);
  assert.throws(() => convolve({ x: Array(257).fill(1).join(","), h: "1" }), /between 1 and 256/);
  assert.throws(() => convolve({ x: "1, 2", h: "1", mode: "corr" }), /linear or circular/);
});

test("sampling demo computes Nyquist, aliasing frequency, and phase inversion accurately", () => {
  const sub = sampling({ signalFreq: "200", sampleRate: "1000", amplitude: "2", phaseDeg: "30", sampleCount: "10" });
  assert.equal(sub.isAliased, false);
  assert.equal(sub.atNyquist, false);
  close(sub.fNyquist, 500);
  close(sub.fAlias, 200);
  close(sub.aliasPhaseDeg, 30);
  assert.equal(sub.inverted, false);
  close(sub.samplePoints[0][1], Math.sqrt(3), 1e-12);
  close(sub.samplePoints[1][1], 2 * Math.cos((2 * Math.PI * 200) / 1000 + Math.PI / 6), 1e-12);

  const aliasedFlip = sampling({ signalFreq: "700", sampleRate: "1000", amplitude: "1", phaseDeg: "30", sampleCount: "12" });
  assert.equal(aliasedFlip.isAliased, true);
  assert.equal(aliasedFlip.inverted, true);
  close(aliasedFlip.fAlias, 300);
  close(aliasedFlip.aliasPhaseDeg, -30);
  for (let n = 0; n < aliasedFlip.samplePoints.length; n++) {
    const t = n / 1000;
    close(aliasedFlip.samplePoints[n][1], Math.cos(2 * Math.PI * 300 * t - Math.PI / 6), 1e-11);
  }

  const aliasedDirect = sampling({ signalFreq: "1200", sampleRate: "1000", phaseDeg: "30", sampleCount: "8" });
  assert.equal(aliasedDirect.isAliased, true);
  assert.equal(aliasedDirect.inverted, false);
  close(aliasedDirect.fAlias, 200);
  close(aliasedDirect.aliasPhaseDeg, 30);

  const nyq = sampling({ signalFreq: "500", sampleRate: "1000" });
  assert.equal(nyq.atNyquist, true);
  assert.equal(nyq.isAliased, false);

  assert.throws(() => sampling({ signalFreq: "0", sampleRate: "1000" }), /greater than zero/);
  assert.throws(() => sampling({ signalFreq: "100", sampleRate: "1000", sampleCount: "3" }), /between 4 and 120/);
  assert.throws(() => sampling({ signalFreq: "100", sampleRate: "1000", phaseDeg: "400" }), /between -360 and 360/);
});

test("FIR windowed-sinc designs match textbook coefficients and passband/stopband behavior", () => {
  const rect = firDesign({ type: "lowpass", window: "rectangular", taps: "5", fs: "1000", fc: "250" });
  close(rect.coefficients[0], 0, 1e-12);
  close(rect.coefficients[1], 1 / Math.PI, 1e-12);
  close(rect.coefficients[2], 0.5, 1e-12);
  close(rect.coefficients[3], 1 / Math.PI, 1e-12);
  close(rect.coefficients[4], 0, 1e-12);
  close(rect.groupDelaySamples, 2);
  close(rect.groupDelaySeconds, 0.002);
  close(rect.dcGain, 0.5 + 2 / Math.PI, 1e-12);

  const lp = firDesign({ type: "lowpass", window: "hamming", taps: "31", fs: "1000", fc: "200" });
  for (let i = 0; i < 15; i++) close(lp.coefficients[i], lp.coefficients[30 - i], 1e-12);
  assert.ok(Math.abs(lp.dcGain - 1) < 0.02);
  assert.ok(lp.nyquistGainDb < -40);

  const hp = firDesign({ type: "highpass", window: "hamming", taps: "31", fs: "1000", fc: "250" });
  assert.ok(hp.dcGainDb < -40);
  assert.ok(Math.abs(hp.nyquistGain - 1) < 0.02);

  const bp = firDesign({ type: "bandpass", window: "hann", taps: "41", fs: "1000", fc: "150", fc2: "350" });
  assert.ok(bp.dcGainDb < -35);
  assert.ok(bp.nyquistGainDb < -35);
  const midBp = bp.magnitudePoints[Math.floor(bp.magnitudePoints.length / 2)][1];
  assert.ok(Math.abs(midBp - 1) < 0.03);

  const bs = firDesign({ type: "bandstop", window: "blackman", taps: "41", fs: "1000", fc: "150", fc2: "350" });
  assert.ok(Math.abs(bs.dcGain - 1) < 0.02);
  assert.ok(Math.abs(bs.nyquistGain - 1) < 0.02);
  const midBs = bs.magnitudeDbPoints[Math.floor(bs.magnitudeDbPoints.length / 2)][1];
  assert.ok(midBs < -40);

  assert.throws(() => firDesign({ type: "highpass", taps: "30", fs: "1000", fc: "250" }), /odd number of taps/);
  assert.throws(() => firDesign({ type: "bandstop", taps: "20", fs: "1000", fc: "150", fc2: "350" }), /odd number of taps/);
  assert.throws(() => firDesign({ type: "lowpass", taps: "31", fs: "1000", fc: "500" }), /Nyquist/);
  assert.throws(() => firDesign({ type: "bandpass", taps: "31", fs: "1000", fc: "300", fc2: "200" }), /fc < fc2/);
  assert.throws(() => firDesign({ type: "lowpass", taps: "2", fs: "1000", fc: "200" }), /between 3 and 201/);
});
