/* Offline models for Communication Systems and Information Theory. */
(function () {
  "use strict";

  const SCALES = {
    p: 1e-12,
    n: 1e-9,
    u: 1e-6,
    "\u00b5": 1e-6,
    m: 1e-3,
    k: 1e3,
    M: 1e6,
    G: 1e9
  };

  const MAX_CONSTELLATION_SYMBOLS = 2000;
  const MAX_BER_POINTS = 25;
  const MAX_BER_BITS_PER_POINT = 20000;
  const MAX_BER_TOTAL_BITS = 200000;
  const MAX_HUFFMAN_SYMBOLS = 32;
  const WAVEFORM_POINTS = 401;

  const cleanZero = x => (Object.is(x, -0) || x === 0 ? 0 : x);

  function parseNumber(value, label) {
    const raw = String(value ?? "").trim();
    const match = raw.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)([pnu\u00b5mkMG]?)$/);
    if (!match) {
      throw new Error(label + " must be a finite number (optional suffix: p, n, u, m, k, M, G).");
    }
    const scale = match[2] ? SCALES[match[2]] : 1;
    const result = Number(match[1]) * scale;
    if (!Number.isFinite(result) || Math.abs(result) > 1e30) {
      throw new Error(label + " is outside the supported numeric range.");
    }
    return cleanZero(result);
  }

  function positiveNumber(value, label, max = 1e15) {
    const num = parseNumber(value, label);
    if (!(num > 0) || !Number.isFinite(1 / num) || num > max) {
      throw new Error(label + " must be greater than zero" + (max < 1e15 ? " and at most " + max : "") + ".");
    }
    return num;
  }

  function nonnegativeNumber(value, label, max = 1e15) {
    const num = parseNumber(value, label);
    if (num < 0 || num > max) {
      throw new Error(label + " must be zero or positive" + (max < 1e15 ? " and at most " + max : "") + ".");
    }
    return num;
  }

  function rangeNumber(value, min, max, label) {
    const num = parseNumber(value, label);
    if (num < min || num > max) {
      throw new Error(label + " must be between " + min + " and " + max + ".");
    }
    return num;
  }

  function intInRange(value, min, max, label) {
    const num = parseNumber(value, label);
    if (!Number.isInteger(num) || num < min || num > max) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    return num;
  }

  function makeRng(seed) {
    let a = (seed >>> 0) || 0x6d2b79f5;
    return function next() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function gaussianPair(rng) {
    const u1 = Math.max(1e-12, rng());
    const u2 = rng();
    const mag = Math.sqrt(-2 * Math.log(u1));
    const angle = 2 * Math.PI * u2;
    return [mag * Math.cos(angle), mag * Math.sin(angle)];
  }

  function erfc(x) {
    if (!Number.isFinite(x)) {
      if (x > 0) return 0;
      if (x < 0) return 2;
      return NaN;
    }
    if (x === 0) return 1;
    if (x < 0) return 2 - erfc(-x);
    if (x <= 2.6) {
      let term = x;
      let sum = x;
      const x2 = x * x;
      for (let n = 1; n <= 60; n++) {
        term *= -x2 / n;
        const delta = term / (2 * n + 1);
        sum += delta;
        if (Math.abs(delta) < 1e-16 * Math.abs(sum)) break;
      }
      const val = 1 - (2 / Math.sqrt(Math.PI)) * sum;
      return val < 0 ? 0 : val;
    }
    if (x > 27) return 0;
    let f = 0;
    for (let n = 80; n >= 1; n--) {
      f = (0.5 * n) / (x + f);
    }
    return Math.exp(-x * x) / (Math.sqrt(Math.PI) * (x + f));
  }

  function qfunc(x) {
    return 0.5 * erfc(x / Math.SQRT2);
  }

  function buildConstellation(mode) {
    if (mode === "bpsk") {
      return {
        m: 2,
        bitsPerSymbol: 1,
        points: [
          { label: "0", bits: [0], i: -1, q: 0 },
          { label: "1", bits: [1], i: 1, q: 0 }
        ]
      };
    }
    if (mode === "qpsk") {
      const s = 1 / Math.SQRT2;
      return {
        m: 4,
        bitsPerSymbol: 2,
        points: [
          { label: "00", bits: [0, 0], i: -s, q: -s },
          { label: "01", bits: [0, 1], i: -s, q: s },
          { label: "11", bits: [1, 1], i: s, q: s },
          { label: "10", bits: [1, 0], i: s, q: -s }
        ]
      };
    }
    const levels = [-3, -1, 1, 3];
    const gray = [[0, 0], [0, 1], [1, 1], [1, 0]];
    const norm = Math.sqrt(10);
    const points = [];
    for (let xi = 0; xi < 4; xi++) {
      for (let qi = 0; qi < 4; qi++) {
        const bits = [...gray[xi], ...gray[qi]];
        points.push({
          label: bits.join(""),
          bits,
          i: levels[xi] / norm,
          q: levels[qi] / norm
        });
      }
    }
    return { m: 16, bitsPerSymbol: 4, points };
  }

  function theoreticalBer(scheme, ebN0Lin) {
    if (scheme === "bpsk" || scheme === "qpsk") {
      return qfunc(Math.sqrt(2 * ebN0Lin));
    }
    if (scheme === "qam16") {
      const alpha = Math.sqrt(0.8 * ebN0Lin);
      return Math.max(0, 0.75 * qfunc(alpha) + 0.5 * qfunc(3 * alpha) - 0.25 * qfunc(5 * alpha));
    }
    if (scheme === "fsk_coherent") {
      return qfunc(Math.sqrt(ebN0Lin));
    }
    if (scheme === "fsk_noncoherent") {
      return 0.5 * Math.exp(-0.5 * ebN0Lin);
    }
    if (scheme === "dpsk") {
      return 0.5 * Math.exp(-ebN0Lin);
    }
    throw new Error("Choose a supported modulation scheme.");
  }

  function modulation(params = {}) {
    const mode = String(params.mode ?? "am").trim().toLowerCase();
    if (mode === "am") {
      const ac = positiveNumber(params.ac ?? "1", "Carrier amplitude Ac");
      const fc = positiveNumber(params.fc ?? "20", "Carrier frequency fc");
      const fm = positiveNumber(params.fm ?? "2", "Message frequency fm");
      const mu = nonnegativeNumber(params.modIndex ?? "0.5", "Modulation index mu", 5);
      const cycles = intInRange(params.cycles ?? "2", 1, 5, "Message cycles");
      const duration = (fc / fm <= 40) ? (cycles / fm) : (20 / fc);
      const waveformPoints = [];
      const upperEnvelopePoints = [];
      const lowerEnvelopePoints = [];
      for (let idx = 0; idx < WAVEFORM_POINTS; idx++) {
        const t = (idx === WAVEFORM_POINTS - 1) ? duration : (duration * idx / (WAVEFORM_POINTS - 1));
        const env = ac * (1 + mu * Math.cos(2 * Math.PI * fm * t));
        const s = env * Math.cos(2 * Math.PI * fc * t);
        waveformPoints.push([t, cleanZero(s)]);
        upperEnvelopePoints.push([t, cleanZero(env)]);
        lowerEnvelopePoints.push([t, cleanZero(-env)]);
      }
      const pc = 0.5 * ac * ac;
      const psb = 0.5 * pc * mu * mu;
      const pTotal = pc + psb;
      const efficiencyPct = (mu * mu) / (2 + mu * mu) * 100;
      return {
        mode: "am",
        kind: "waveform",
        ac,
        fc,
        fm,
        mu,
        cycles,
        duration,
        pc,
        psb,
        pTotal,
        efficiencyPct,
        bandwidth: 2 * fm,
        aMax: ac * (1 + mu),
        aMin: ac * (1 - mu),
        overmodulated: mu > 1,
        waveformPoints,
        upperEnvelopePoints,
        lowerEnvelopePoints
      };
    }

    if (mode === "fm") {
      const ac = positiveNumber(params.ac ?? "1", "Carrier amplitude Ac");
      const fc = positiveNumber(params.fc ?? "20", "Carrier frequency fc");
      const fm = positiveNumber(params.fm ?? "2", "Message frequency fm");
      const deltaF = nonnegativeNumber(params.deltaF ?? "6", "Frequency deviation delta_f");
      const cycles = intInRange(params.cycles ?? "2", 1, 5, "Message cycles");
      const beta = deltaF / fm;
      const carsonBw = 2 * (deltaF + fm);
      const pTotal = 0.5 * ac * ac;
      const duration = (fc / fm <= 40) ? (cycles / fm) : (20 / fc);
      const waveformPoints = [];
      const instFreqPoints = [];
      for (let idx = 0; idx < WAVEFORM_POINTS; idx++) {
        const t = (idx === WAVEFORM_POINTS - 1) ? duration : (duration * idx / (WAVEFORM_POINTS - 1));
        const s = ac * Math.cos(2 * Math.PI * fc * t + beta * Math.sin(2 * Math.PI * fm * t));
        const fi = fc + deltaF * Math.cos(2 * Math.PI * fm * t);
        waveformPoints.push([t, cleanZero(s)]);
        instFreqPoints.push([t, cleanZero(fi)]);
      }
      return {
        mode: "fm",
        kind: "waveform",
        ac,
        fc,
        fm,
        deltaF,
        beta,
        carsonBw,
        pTotal,
        regime: beta < 0.3 ? "Narrowband FM (NBFM)" : "Wideband FM (WBFM)",
        cycles,
        duration,
        waveformPoints,
        instFreqPoints
      };
    }

    if (mode === "bpsk" || mode === "qpsk" || mode === "qam16") {
      const ebN0Db = rangeNumber(params.ebN0Db ?? "10", -20, 40, "Eb/N0 (dB)");
      const symbols = intInRange(params.symbols ?? "400", 1, MAX_CONSTELLATION_SYMBOLS, "Number of symbols");
      const seed = intInRange(params.seed ?? "42", 0, 2147483647, "PRNG seed");
      const { m, bitsPerSymbol, points } = buildConstellation(mode);
      const ebN0Lin = Math.pow(10, ebN0Db / 10);
      const esN0Db = ebN0Db + 10 * Math.log10(bitsPerSymbol);
      const sigma = Math.sqrt(1 / (2 * bitsPerSymbol * ebN0Lin));
      const rng = makeRng(seed);

      const receivedPoints = [];
      let symbolErrors = 0;
      let bitErrors = 0;
      for (let s = 0; s < symbols; s++) {
        const txIdx = Math.floor(rng() * m);
        const tx = points[txIdx];
        const [nI, nQ] = gaussianPair(rng);
        const rI = tx.i + sigma * nI;
        const rQ = tx.q + sigma * nQ;
        receivedPoints.push([rI, rQ]);

        let bestIdx = 0;
        let bestDist = Infinity;
        for (let j = 0; j < m; j++) {
          const di = rI - points[j].i;
          const dq = rQ - points[j].q;
          const d2 = di * di + dq * dq;
          if (d2 < bestDist) {
            bestDist = d2;
            bestIdx = j;
          }
        }
        if (bestIdx !== txIdx) {
          symbolErrors++;
          const rxBits = points[bestIdx].bits;
          for (let b = 0; b < bitsPerSymbol; b++) {
            if (tx.bits[b] !== rxBits[b]) bitErrors++;
          }
        }
      }

      const berTheory = theoreticalBer(mode, ebN0Lin);
      let serTheory = berTheory;
      if (mode === "qpsk") {
        const pAxis = qfunc(Math.sqrt(2 * ebN0Lin));
        serTheory = 1 - (1 - pAxis) * (1 - pAxis);
      } else if (mode === "qam16") {
        const pAxis = 1.5 * qfunc(Math.sqrt(0.8 * ebN0Lin));
        serTheory = 1 - (1 - pAxis) * (1 - pAxis);
      }
      const totalBits = symbols * bitsPerSymbol;
      return {
        mode,
        kind: "constellation",
        m,
        bitsPerSymbol,
        ebN0Db,
        esN0Db,
        sigma,
        symbols,
        seed,
        idealPoints: points,
        receivedPoints,
        bitErrors,
        symbolErrors,
        totalBits,
        berSim: bitErrors / totalBits,
        serSim: symbolErrors / symbols,
        berTheory,
        serTheory
      };
    }

    throw new Error("Choose a valid modulation mode (AM, FM, BPSK, QPSK, or 16-QAM).");
  }

  function simulateSchemePoint(scheme, ebN0Lin, bitsPerPoint, rng) {
    if (scheme === "bpsk") {
      const sigma = Math.sqrt(1 / (2 * ebN0Lin));
      let errors = 0;
      for (let i = 0; i < bitsPerPoint; i += 2) {
        const [g0, g1] = gaussianPair(rng);
        const b0 = rng() < 0.5 ? -1 : 1;
        if ((b0 + sigma * g0) * b0 < 0) errors++;
        if (i + 1 < bitsPerPoint) {
          const b1 = rng() < 0.5 ? -1 : 1;
          if ((b1 + sigma * g1) * b1 < 0) errors++;
        }
      }
      return { bitErrors: errors, simulatedBits: bitsPerPoint };
    }

    if (scheme === "qpsk" || scheme === "qam16") {
      const { m, bitsPerSymbol, points } = buildConstellation(scheme);
      const syms = Math.ceil(bitsPerPoint / bitsPerSymbol);
      const sigma = Math.sqrt(1 / (2 * bitsPerSymbol * ebN0Lin));
      let errors = 0;
      for (let s = 0; s < syms; s++) {
        const txIdx = Math.floor(rng() * m);
        const tx = points[txIdx];
        const [g0, g1] = gaussianPair(rng);
        const rI = tx.i + sigma * g0;
        const rQ = tx.q + sigma * g1;
        let bestIdx = 0;
        let bestDist = Infinity;
        for (let j = 0; j < m; j++) {
          const di = rI - points[j].i;
          const dq = rQ - points[j].q;
          const d2 = di * di + dq * dq;
          if (d2 < bestDist) {
            bestDist = d2;
            bestIdx = j;
          }
        }
        if (bestIdx !== txIdx) {
          const rxBits = points[bestIdx].bits;
          for (let b = 0; b < bitsPerSymbol; b++) {
            if (tx.bits[b] !== rxBits[b]) errors++;
          }
        }
      }
      return { bitErrors: errors, simulatedBits: syms * bitsPerSymbol };
    }

    if (scheme === "fsk_coherent") {
      const sigma = Math.sqrt(1 / (2 * ebN0Lin));
      let errors = 0;
      for (let i = 0; i < bitsPerPoint; i++) {
        const bit = rng() < 0.5 ? 0 : 1;
        const [g0, g1] = gaussianPair(rng);
        const r0 = (bit === 0 ? 1 : 0) + sigma * g0;
        const r1 = (bit === 1 ? 1 : 0) + sigma * g1;
        const det = r1 > r0 ? 1 : 0;
        if (det !== bit) errors++;
      }
      return { bitErrors: errors, simulatedBits: bitsPerPoint };
    }

    if (scheme === "fsk_noncoherent") {
      const sigma = Math.sqrt(1 / (2 * ebN0Lin));
      let errors = 0;
      for (let i = 0; i < bitsPerPoint; i++) {
        const bit = rng() < 0.5 ? 0 : 1;
        const phi = 2 * Math.PI * rng();
        const [g0r, g0i] = gaussianPair(rng);
        const [g1r, g1i] = gaussianPair(rng);
        const c0 = bit === 0 ? Math.cos(phi) : 0;
        const s0 = bit === 0 ? Math.sin(phi) : 0;
        const c1 = bit === 1 ? Math.cos(phi) : 0;
        const s1 = bit === 1 ? Math.sin(phi) : 0;
        const e0 = (c0 + sigma * g0r) ** 2 + (s0 + sigma * g0i) ** 2;
        const e1 = (c1 + sigma * g1r) ** 2 + (s1 + sigma * g1i) ** 2;
        const det = e1 > e0 ? 1 : 0;
        if (det !== bit) errors++;
      }
      return { bitErrors: errors, simulatedBits: bitsPerPoint };
    }

    if (scheme === "dpsk") {
      const sigma = Math.sqrt(1 / (2 * ebN0Lin));
      let errors = 0;
      let prevSym = 1;
      const [gp0, gp1] = gaussianPair(rng);
      let prevRxRe = prevSym + sigma * gp0;
      let prevRxIm = sigma * gp1;
      for (let i = 0; i < bitsPerPoint; i++) {
        const bitSign = rng() < 0.5 ? 1 : -1;
        const curSym = prevSym * bitSign;
        const [g0, g1] = gaussianPair(rng);
        const curRxRe = curSym + sigma * g0;
        const curRxIm = sigma * g1;
        const metric = curRxRe * prevRxRe + curRxIm * prevRxIm;
        const detSign = metric >= 0 ? 1 : -1;
        if (detSign !== bitSign) errors++;
        prevSym = curSym;
        prevRxRe = curRxRe;
        prevRxIm = curRxIm;
      }
      return { bitErrors: errors, simulatedBits: bitsPerPoint };
    }

    throw new Error("Choose a supported modulation scheme.");
  }

  function ber(params = {}) {
    const scheme = String(params.scheme ?? "bpsk").trim().toLowerCase();
    const validSchemes = ["bpsk", "qpsk", "qam16", "fsk_coherent", "fsk_noncoherent", "dpsk"];
    if (!validSchemes.includes(scheme)) {
      throw new Error("Choose a supported BER scheme (BPSK, QPSK, 16-QAM, coherent FSK, non-coherent FSK, or DPSK).");
    }
    const snrStartDb = rangeNumber(params.snrStartDb ?? "0", -10, 30, "Start Eb/N0 (dB)");
    const snrStopDb = rangeNumber(params.snrStopDb ?? "12", -10, 30, "Stop Eb/N0 (dB)");
    if (!(snrStopDb > snrStartDb)) {
      throw new Error("Stop Eb/N0 (dB) must be greater than Start Eb/N0 (dB).");
    }
    const points = intInRange(params.points ?? "13", 2, MAX_BER_POINTS, "SNR points");
    const bitsPerPoint = intInRange(params.bitsPerPoint ?? "5000", 100, MAX_BER_BITS_PER_POINT, "Bits per SNR point");
    if (points * bitsPerPoint > MAX_BER_TOTAL_BITS) {
      throw new Error("Total simulated bits (points * bits per point) must be at most " + MAX_BER_TOTAL_BITS + ".");
    }
    const seed = intInRange(params.seed ?? "12345", 0, 2147483647, "PRNG seed");
    const rng = makeRng(seed);

    const rows = [];
    for (let i = 0; i < points; i++) {
      const ebN0Db = snrStartDb + (snrStopDb - snrStartDb) * i / (points - 1);
      const ebN0Lin = Math.pow(10, ebN0Db / 10);
      const berTheory = theoreticalBer(scheme, ebN0Lin);
      const { bitErrors, simulatedBits } = simulateSchemePoint(scheme, ebN0Lin, bitsPerPoint, rng);
      const berSim = bitErrors / simulatedBits;
      rows.push({
        ebN0Db,
        berTheory,
        berSim,
        bitErrors,
        simulatedBits,
        logBerTheory: berTheory > 0 ? Math.log10(berTheory) : null,
        logBerSim: berSim > 0 ? Math.log10(berSim) : null
      });
    }

    return {
      scheme,
      snrStartDb,
      snrStopDb,
      points,
      bitsPerPoint,
      seed,
      rows
    };
  }

  function h2(p) {
    if (p <= 0 || p >= 1) return 0;
    return -p * Math.log2(p) - (1 - p) * Math.log2(1 - p);
  }

  function entropyHuffman(symbolsInput) {
    const raw = String(symbolsInput ?? "").trim();
    if (!raw) throw new Error("Enter at least two symbol probabilities.");
    const tokens = raw.split(/[\r\n,;]+/).map(s => s.trim()).filter(Boolean);
    if (tokens.length < 2 || tokens.length > MAX_HUFFMAN_SYMBOLS) {
      throw new Error("Enter between 2 and " + MAX_HUFFMAN_SYMBOLS + " symbols.");
    }

    const items = [];
    const seen = new Set();
    let probSum = 0;
    tokens.forEach((tok, idx) => {
      const m = tok.match(/^([^:=]+)\s*[:=]\s*(.+)$/);
      const symbol = m ? m[1].trim() : "S" + (idx + 1);
      const probText = m ? m[2].trim() : tok;
      if (!symbol) throw new Error("Symbol " + (idx + 1) + " name cannot be empty.");
      if (seen.has(symbol)) throw new Error("Duplicate symbol name \"" + symbol + "\".");
      seen.add(symbol);
      const p = positiveNumber(probText, "Probability for " + symbol, 1);
      if (p > 1) throw new Error("Probability for " + symbol + " must be at most 1.");
      probSum += p;
      items.push({ symbol, prob: p, order: idx });
    });

    if (Math.abs(probSum - 1) > 1e-4) {
      throw new Error("Symbol probabilities must sum to 1 (got " + Number(probSum.toPrecision(6)) + ").");
    }
    for (const item of items) item.prob /= probSum;

    let queue = items.map(item => ({
      prob: item.prob,
      order: item.order,
      symbol: item.symbol,
      left: null,
      right: null
    }));
    let nextOrder = items.length;
    while (queue.length > 1) {
      queue.sort((a, b) => (a.prob - b.prob) || (a.order - b.order));
      const left = queue.shift();
      const right = queue.shift();
      queue.push({
        prob: left.prob + right.prob,
        order: nextOrder++,
        symbol: null,
        left,
        right
      });
    }

    const codeMap = new Map();
    function walk(node, prefix) {
      if (node.symbol !== null) {
        codeMap.set(node.symbol, prefix || "0");
        return;
      }
      walk(node.left, prefix + "0");
      walk(node.right, prefix + "1");
    }
    walk(queue[0], "");

    let entropy = 0;
    let avgLength = 0;
    let kraftSum = 0;
    const rows = items.map(item => {
      const code = codeMap.get(item.symbol);
      const len = code.length;
      entropy -= item.prob * Math.log2(item.prob);
      avgLength += item.prob * len;
      kraftSum += Math.pow(2, -len);
      return {
        symbol: item.symbol,
        prob: item.prob,
        code,
        length: len,
        selfInfo: -Math.log2(item.prob)
      };
    });

    let variance = 0;
    for (const r of rows) {
      variance += r.prob * (r.length - avgLength) ** 2;
    }
    const maxEntropy = Math.log2(rows.length);
    const efficiencyPct = avgLength > 0 ? (entropy / avgLength) * 100 : 100;
    const redundancy = avgLength - entropy;

    return {
      mode: "source",
      symbols: rows,
      entropy,
      maxEntropy,
      avgLength,
      efficiencyPct,
      redundancy,
      kraftSum,
      variance
    };
  }

  function bscCapacity(crossoverProb, inputProb = "0.5") {
    const p = rangeNumber(crossoverProb, 0, 1, "Crossover probability p");
    const px1 = rangeNumber(inputProb === "" ? "0.5" : inputProb, 0, 1, "Input probability P(X=1)");
    const conditionalEntropy = h2(p);
    const capacity = 1 - conditionalEntropy;
    const py1 = px1 * (1 - p) + (1 - px1) * p;
    const outputEntropy = h2(py1);
    const mutualInfo = Math.max(0, outputEntropy - conditionalEntropy);
    const curve = [];
    for (let i = 0; i <= 100; i++) {
      const x = i / 100;
      curve.push([x, 1 - h2(x)]);
    }
    return {
      mode: "bsc",
      p,
      px1,
      py1,
      capacity,
      conditionalEntropy,
      outputEntropy,
      mutualInfo,
      curve
    };
  }

  function shannonCapacity(bandwidth, snrValue, snrUnit = "db") {
    const bw = positiveNumber(bandwidth, "Bandwidth B");
    const unit = String(snrUnit ?? "db").trim().toLowerCase();
    let snrDb;
    let snrLinear;
    if (unit === "db") {
      snrDb = rangeNumber(snrValue, -100, 150, "SNR (dB)");
      snrLinear = Math.pow(10, snrDb / 10);
    } else if (unit === "linear") {
      snrLinear = positiveNumber(snrValue, "Linear SNR", 1e15);
      snrDb = 10 * Math.log10(snrLinear);
    } else {
      throw new Error("Choose SNR unit in dB or linear.");
    }
    const spectralEfficiency = Math.log2(1 + snrLinear);
    const capacity = bw * spectralEfficiency;
    const ebN0MinLinear = spectralEfficiency > 1e-12
      ? (Math.pow(2, spectralEfficiency) - 1) / spectralEfficiency
      : Math.LN2;
    const ebN0MinDb = 10 * Math.log10(ebN0MinLinear);
    const shannonLimitDb = 10 * Math.log10(Math.LN2);

    const curve = [];
    for (let i = 0; i <= 100; i++) {
      const db = -10 + 50 * (i / 100);
      const lin = Math.pow(10, db / 10);
      curve.push([db, bw * Math.log2(1 + lin)]);
    }

    return {
      mode: "shannon",
      bandwidth: bw,
      snrDb,
      snrLinear,
      capacity,
      spectralEfficiency,
      ebN0MinLinear,
      ebN0MinDb,
      shannonLimitDb,
      curve
    };
  }

  function infoTheory(params = {}) {
    const mode = String(params.mode ?? "source").trim().toLowerCase();
    if (mode === "source") {
      return entropyHuffman(params.symbols);
    }
    if (mode === "bsc") {
      return bscCapacity(params.crossoverProb ?? "0.1", params.inputProb ?? "0.5");
    }
    if (mode === "shannon") {
      return shannonCapacity(params.bandwidth ?? "1M", params.snr ?? "20", params.snrUnit ?? "db");
    }
    throw new Error("Choose a valid information theory mode (source, BSC, or Shannon).");
  }

  window.CommTools = Object.freeze({
    modulation,
    ber,
    infoTheory,
    entropyHuffman,
    bscCapacity,
    shannonCapacity,
    qfunc
  });
})();
