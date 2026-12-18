"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["comm-tools.js"] });
const {
  modulation,
  ber,
  infoTheory,
  entropyHuffman,
  bscCapacity,
  shannonCapacity,
  qfunc
} = window.CommTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

test("Q-function matches textbook Gaussian tail values across series and continued-fraction regimes", () => {
  close(qfunc(0), 0.5, 1e-12);
  close(qfunc(1), 0.15865525393145705, 1e-12);
  close(qfunc(2), 0.02275013194817921, 1e-12);
  close(qfunc(4), 0.0000316712418331199, 1e-12);
  close(qfunc(-1), 1 - qfunc(1), 1e-12);
});

test("AM and FM modulation compute exact power, efficiency, modulation index, and Carson bandwidth", () => {
  const am = modulation({ mode: "am", ac: "2", fc: "20", fm: "2", modIndex: "0.5", cycles: "2" });
  assert.equal(am.waveformPoints.length, 401);
  close(am.pc, 2);
  close(am.psb, 0.25);
  close(am.pTotal, 2.25);
  close(am.efficiencyPct, (0.25 / 2.25) * 100);
  close(am.bandwidth, 4);
  close(am.aMax, 3);
  close(am.aMin, 1);
  assert.equal(am.overmodulated, false);
  close(am.waveformPoints[0][1], 3);

  const overAm = modulation({ mode: "am", ac: "1", fc: "20", fm: "2", modIndex: "1.5" });
  assert.equal(overAm.overmodulated, true);

  const fm = modulation({ mode: "fm", ac: "2", fc: "20", fm: "2", deltaF: "10", cycles: "2" });
  close(fm.beta, 5);
  close(fm.carsonBw, 24);
  close(fm.pTotal, 2);
  assert.equal(fm.regime, "Wideband FM (WBFM)");
  close(fm.waveformPoints[0][1], 2);
  close(fm.instFreqPoints[0][1], 30);

  assert.throws(() => modulation({ mode: "am", ac: "0", fc: "20", fm: "2", modIndex: "0.5" }), /greater than zero/);
  assert.throws(() => modulation({ mode: "am", ac: "1", fc: "20", fm: "2", modIndex: "-0.1" }), /zero or positive/);
  assert.throws(() => modulation({ mode: "unknown" }), /valid modulation mode/);
});

test("BPSK, QPSK, and 16-QAM constellations have unit symbol energy and deterministic seeded AWGN", () => {
  for (const mode of ["bpsk", "qpsk", "qam16"]) {
    const out = modulation({ mode, ebN0Db: "10", symbols: "300", seed: "42" });
    const avgEs = out.idealPoints.reduce((acc, p) => acc + p.i * p.i + p.q * p.q, 0) / out.idealPoints.length;
    close(avgEs, 1, 1e-12);
    assert.equal(out.receivedPoints.length, 300);

    const repeat = modulation({ mode, ebN0Db: "10", symbols: "300", seed: "42" });
    assert.deepEqual(JSON.parse(JSON.stringify(out.receivedPoints)), JSON.parse(JSON.stringify(repeat.receivedPoints)));
  }

  const qam = modulation({ mode: "qam16", ebN0Db: "10", symbols: "200", seed: "7" });
  close(qam.sigma, Math.sqrt(1 / 80), 1e-12);
  close(qam.esN0Db, 10 + 10 * Math.log10(4), 1e-12);

  const clean = modulation({ mode: "qpsk", ebN0Db: "40", symbols: "200", seed: "99" });
  assert.equal(clean.bitErrors, 0);
  assert.equal(clean.symbolErrors, 0);

  assert.throws(() => modulation({ mode: "bpsk", ebN0Db: "10", symbols: "2001", seed: "1" }), /between 1 and 2000/);
  assert.throws(() => modulation({ mode: "qpsk", ebN0Db: "50", symbols: "100", seed: "1" }), /between -20 and 40/);
});

test("BER tool matches analytical AWGN curves and tracks seeded Monte Carlo simulation", () => {
  const bpsk = ber({ scheme: "bpsk", snrStartDb: "0", snrStopDb: "10", points: "6", bitsPerPoint: "10000", seed: "12345" });
  assert.equal(bpsk.rows.length, 6);
  const at10 = bpsk.rows[5];
  close(at10.ebN0Db, 10);
  close(at10.berTheory, qfunc(Math.sqrt(20)), 1e-12);

  const at4 = ber({ scheme: "bpsk", snrStartDb: "4", snrStopDb: "6", points: "2", bitsPerPoint: "20000", seed: "2026" });
  close(at4.rows[0].berTheory, qfunc(Math.sqrt(2 * Math.pow(10, 0.4))), 1e-12);
  assert.ok(Math.abs(at4.rows[0].berSim - at4.rows[0].berTheory) < 0.005);

  const fskCoh = ber({ scheme: "fsk_coherent", snrStartDb: "0", snrStopDb: "10", points: "2", bitsPerPoint: "1000", seed: "1" });
  close(fskCoh.rows[1].berTheory, qfunc(Math.sqrt(10)), 1e-12);

  const fskNon = ber({ scheme: "fsk_noncoherent", snrStartDb: "0", snrStopDb: "10", points: "2", bitsPerPoint: "1000", seed: "1" });
  close(fskNon.rows[1].berTheory, 0.5 * Math.exp(-5), 1e-12);

  const dpsk = ber({ scheme: "dpsk", snrStartDb: "0", snrStopDb: "10", points: "2", bitsPerPoint: "1000", seed: "1" });
  close(dpsk.rows[1].berTheory, 0.5 * Math.exp(-10), 1e-12);

  assert.throws(() => ber({ scheme: "bpsk", snrStartDb: "10", snrStopDb: "5" }), /greater than Start/);
  assert.throws(() => ber({ scheme: "bpsk", snrStartDb: "0", snrStopDb: "10", points: "20", bitsPerPoint: "15000" }), /200000/);
  assert.throws(() => ber({ scheme: "bad" }), /supported BER scheme/);
});

test("information theory computes entropy, prefix-free Huffman codes, BSC, and Shannon capacity", () => {
  const uniform = entropyHuffman("0.25, 0.25, 0.25, 0.25");
  close(uniform.entropy, 2, 1e-12);
  close(uniform.avgLength, 2, 1e-12);
  close(uniform.efficiencyPct, 100, 1e-12);
  close(uniform.kraftSum, 1, 1e-12);

  const huff = entropyHuffman("A:0.4, B:0.2, C:0.2, D:0.1, E:0.1");
  const expectedH = -(0.4 * Math.log2(0.4) + 0.4 * Math.log2(0.2) + 0.2 * Math.log2(0.1));
  close(huff.entropy, expectedH, 1e-12);
  close(huff.avgLength, 2.2, 1e-12);
  close(huff.kraftSum, 1, 1e-12);
  for (let i = 0; i < huff.symbols.length; i++) {
    for (let j = 0; j < huff.symbols.length; j++) {
      if (i !== j) assert.ok(!huff.symbols[j].code.startsWith(huff.symbols[i].code));
    }
  }

  const bsc0 = bscCapacity("0", "0.5");
  close(bsc0.capacity, 1, 1e-12);
  const bscHalf = bscCapacity("0.5", "0.5");
  close(bscHalf.capacity, 0, 1e-12);
  const bsc1 = infoTheory({ mode: "bsc", crossoverProb: "0.1", inputProb: "0.5" });
  const h01 = -0.1 * Math.log2(0.1) - 0.9 * Math.log2(0.9);
  close(bsc1.capacity, 1 - h01, 1e-12);
  close(bsc1.mutualInfo, bsc1.capacity, 1e-12);

  const shLin = shannonCapacity("1k", "15", "linear");
  close(shLin.capacity, 4000, 1e-12);
  close(shLin.spectralEfficiency, 4, 1e-12);

  const shDb = infoTheory({ mode: "shannon", bandwidth: "1M", snr: "10", snrUnit: "db" });
  close(shDb.capacity, 1e6 * Math.log2(11), 1e-6);

  assert.throws(() => entropyHuffman("A:0.5, B:0.2"), /sum to 1/);
  assert.throws(() => entropyHuffman("A:0.5, A:0.5"), /Duplicate/);
  assert.throws(() => bscCapacity("1.2"), /between 0 and 1/);
  assert.throws(() => shannonCapacity("0", "10", "db"), /greater than zero/);
});
