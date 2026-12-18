/* Offline models for Signals, Sampling, Convolution, and FIR Filter Design. */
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

  const MAX_SEQ_LEN = 256;
  const MAX_SAMPLES_DEMO = 120;
  const MAX_FIR_TAPS = 201;
  const RESPONSE_POINTS = 257;

  const WINDOW_SPECS = {
    rectangular: { label: "Rectangular", mainLobe: "4*pi / N", peakSidelobeDb: -13.3, stopbandAttenDb: 21 },
    bartlett: { label: "Bartlett (triangular)", mainLobe: "8*pi / N", peakSidelobeDb: -26.5, stopbandAttenDb: 25 },
    hann: { label: "Hann", mainLobe: "8*pi / N", peakSidelobeDb: -31.5, stopbandAttenDb: 44 },
    hamming: { label: "Hamming", mainLobe: "8*pi / N", peakSidelobeDb: -42.7, stopbandAttenDb: 53 },
    blackman: { label: "Blackman", mainLobe: "12*pi / N", peakSidelobeDb: -58.1, stopbandAttenDb: 74 }
  };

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

  function parseSequence(input, label) {
    if (Array.isArray(input)) {
      if (input.length < 1 || input.length > MAX_SEQ_LEN) {
        throw new Error(label + " must have between 1 and " + MAX_SEQ_LEN + " samples.");
      }
      return input.map((v, i) => parseNumber(v, label + " sample " + (i + 1)));
    }
    const raw = String(input ?? "").trim();
    if (!raw) throw new Error("Enter at least one sample for " + label + ".");
    const tokens = raw.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 1 || tokens.length > MAX_SEQ_LEN) {
      throw new Error(label + " must have between 1 and " + MAX_SEQ_LEN + " samples.");
    }
    return tokens.map((tok, i) => parseNumber(tok, label + " sample " + (i + 1)));
  }

  // ── 1. Discrete Convolution (Linear & Circular) ──

  function convolve(params = {}) {
    const mode = String(params.mode ?? "linear").trim().toLowerCase();
    if (mode !== "linear" && mode !== "circular") {
      throw new Error("Convolution mode must be linear or circular.");
    }
    const x = parseSequence(params.x, "Sequence x[n]");
    const h = parseSequence(params.h, "Sequence h[n]");
    const nx0 = intInRange(params.nx0 ?? "0", -1000, 1000, "x[n] start index n_x0");
    const nh0 = intInRange(params.nh0 ?? "0", -1000, 1000, "h[n] start index n_h0");

    let ny0;
    let y;
    if (mode === "linear") {
      ny0 = nx0 + nh0;
      const lenY = x.length + h.length - 1;
      y = new Array(lenY).fill(0);
      for (let i = 0; i < x.length; i++) {
        for (let j = 0; j < h.length; j++) {
          y[i + j] += x[i] * h[j];
        }
      }
    } else {
      const nCirc = Math.max(x.length, h.length);
      ny0 = 0;
      y = new Array(nCirc).fill(0);
      for (let k = 0; k < nCirc; k++) {
        let sum = 0;
        for (let m = 0; m < x.length; m++) {
          const idx = ((k - m) % nCirc + nCirc) % nCirc;
          if (idx < h.length) sum += x[m] * h[idx];
        }
        y[k] = sum;
      }
    }

    y = y.map(cleanZero);
    const xPoints = x.map((val, i) => [nx0 + i, val]);
    const hPoints = h.map((val, i) => [nh0 + i, val]);
    const yPoints = y.map((val, i) => [ny0 + i, val]);
    const rows = y.map((val, i) => ({ n: ny0 + i, y: val }));

    let sumX = 0, energyX = 0;
    for (const v of x) { sumX += v; energyX += v * v; }
    let sumH = 0, energyH = 0;
    for (const v of h) { sumH += v; energyH += v * v; }
    let sumY = 0, energyY = 0;
    let peak = { n: ny0, value: y[0] };
    for (let i = 0; i < y.length; i++) {
      const v = y[i];
      sumY += v;
      energyY += v * v;
      if (Math.abs(v) > Math.abs(peak.value)) {
        peak = { n: ny0 + i, value: v };
      }
    }

    return {
      mode,
      nx0,
      nh0,
      ny0,
      x,
      h,
      y,
      xPoints,
      hPoints,
      yPoints,
      rows,
      sumX: cleanZero(sumX),
      sumH: cleanZero(sumH),
      sumY: cleanZero(sumY),
      energyX: cleanZero(energyX),
      energyH: cleanZero(energyH),
      energyY: cleanZero(energyY),
      peak
    };
  }

  // ── 2. Sampling and Aliasing Demo ──

  function sampling(params = {}) {
    const f0 = positiveNumber(params.signalFreq ?? "700", "Signal frequency f0 (Hz)", 1e9);
    const fs = positiveNumber(params.sampleRate ?? "1000", "Sample rate fs (Hz)", 1e9);
    const amplitude = positiveNumber(params.amplitude ?? "1", "Amplitude A", 1e6);
    const phaseDeg = rangeNumber(params.phaseDeg ?? "0", -360, 360, "Phase (deg)");
    const sampleCount = intInRange(params.sampleCount ?? "16", 4, MAX_SAMPLES_DEMO, "Number of samples");

    const fNyquist = fs / 2;
    const kFold = Math.round(f0 / fs);
    let fSigned = f0 - kFold * fs;
    if (Math.abs(fSigned) <= 1e-12 * fs) fSigned = 0;
    const inverted = fSigned < 0;
    const fAlias = cleanZero(Math.abs(fSigned));
    const aliasPhaseDeg = cleanZero(inverted ? -phaseDeg : phaseDeg);

    const atNyquist = Math.abs(f0 - fNyquist) <= 1e-12 * fs;
    const isAliased = !atNyquist && f0 > fNyquist;
    const status = atNyquist
      ? "At Nyquist rate (fs = 2 * f0, critical sampling)"
      : (isAliased ? "Aliased (fs < 2 * f0)" : "Sub-Nyquist (no aliasing)");

    const nyquistZone = Math.floor(f0 / fNyquist) + 1;
    const phiRad = phaseDeg * Math.PI / 180;
    const aliasPhiRad = aliasPhaseDeg * Math.PI / 180;
    const ts = 1 / fs;
    const duration = (sampleCount - 1) * ts;

    const samplePoints = [];
    const sampleRows = [];
    for (let n = 0; n < sampleCount; n++) {
      const t = n * ts;
      const val = cleanZero(amplitude * Math.cos(2 * Math.PI * f0 * t + phiRad));
      samplePoints.push([t, val]);
      sampleRows.push({ n, t, value: val });
    }

    const reconstructedPoints = [];
    const curveCount = 401;
    for (let i = 0; i < curveCount; i++) {
      const t = (i === curveCount - 1) ? duration : (duration * i / (curveCount - 1));
      const val = cleanZero(amplitude * Math.cos(2 * Math.PI * fAlias * t + aliasPhiRad));
      reconstructedPoints.push([t, val]);
    }

    const cyclesInWindow = f0 * duration;
    let originalPoints = null;
    if (cyclesInWindow <= 30) {
      const origCount = cyclesInWindow > 15 ? 601 : 401;
      originalPoints = [];
      for (let i = 0; i < origCount; i++) {
        const t = (i === origCount - 1) ? duration : (duration * i / (origCount - 1));
        const val = cleanZero(amplitude * Math.cos(2 * Math.PI * f0 * t + phiRad));
        originalPoints.push([t, val]);
      }
    }

    return {
      f0,
      fs,
      ts,
      amplitude,
      phaseDeg,
      sampleCount,
      duration,
      fNyquist,
      nyquistZone,
      fAlias,
      aliasPhaseDeg,
      inverted,
      isAliased,
      atNyquist,
      status,
      omegaNorm: 2 * Math.PI * f0 / fs,
      omegaAlias: 2 * Math.PI * fAlias / fs,
      cyclesInWindow,
      samplePoints,
      sampleRows,
      reconstructedPoints,
      originalPoints
    };
  }

  // ── 3. FIR Windowed-Sinc Filter Design ──

  function windowWeight(name, n, order) {
    if (order === 0) return 1;
    const x = n / order;
    if (name === "rectangular") return 1;
    if (name === "bartlett") return 1 - Math.abs(2 * x - 1);
    if (name === "hann") return 0.5 * (1 - Math.cos(2 * Math.PI * x));
    if (name === "hamming") return 0.54 - 0.46 * Math.cos(2 * Math.PI * x);
    if (name === "blackman") return 0.42 - 0.5 * Math.cos(2 * Math.PI * x) + 0.08 * Math.cos(4 * Math.PI * x);
    throw new Error("Choose a supported window function (rectangular, bartlett, hann, hamming, or blackman).");
  }

  function idealLowpassTap(m, wc) {
    if (m === 0) return wc / Math.PI;
    return Math.sin(wc * m) / (Math.PI * m);
  }

  function evaluateFirAt(h, omega) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < h.length; n++) {
      const ang = omega * n;
      re += h[n] * Math.cos(ang);
      im -= h[n] * Math.sin(ang);
    }
    const mag = Math.hypot(re, im);
    const db = mag > 1e-6 ? 20 * Math.log10(mag) : -120;
    return { re: cleanZero(re), im: cleanZero(im), mag, db };
  }

  function firDesign(params = {}) {
    const type = String(params.type ?? "lowpass").trim().toLowerCase();
    if (!["lowpass", "highpass", "bandpass", "bandstop"].includes(type)) {
      throw new Error("Filter type must be lowpass, highpass, bandpass, or bandstop.");
    }
    const winName = String(params.window ?? "hamming").trim().toLowerCase();
    if (!WINDOW_SPECS[winName]) {
      throw new Error("Choose a supported window function (rectangular, bartlett, hann, hamming, or blackman).");
    }
    const taps = intInRange(params.taps ?? "31", 3, MAX_FIR_TAPS, "Number of taps N");
    if ((type === "highpass" || type === "bandstop") && taps % 2 === 0) {
      throw new Error("High-pass and band-stop linear-phase FIR filters require an odd number of taps N (Type I).");
    }
    const fs = positiveNumber(params.fs ?? "1000", "Sample rate fs (Hz)", 1e12);
    const nyquist = fs / 2;
    const fc = positiveNumber(params.fc ?? "200", "Cutoff frequency fc (Hz)", nyquist);
    if (!(fc < nyquist)) {
      throw new Error("Cutoff frequency fc must be strictly less than Nyquist (fs / 2 = " + nyquist + " Hz).");
    }

    let fc2 = null;
    if (type === "bandpass" || type === "bandstop") {
      fc2 = positiveNumber(params.fc2 ?? "350", "Upper cutoff frequency fc2 (Hz)", nyquist);
      if (!(fc2 > fc && fc2 < nyquist)) {
        throw new Error("Upper cutoff frequency fc2 must satisfy fc < fc2 < fs / 2.");
      }
    }

    const order = taps - 1;
    const half = order / 2;
    const wc1 = 2 * Math.PI * fc / fs;
    const wc2 = fc2 !== null ? 2 * Math.PI * fc2 / fs : null;

    const ideal = [];
    const window = [];
    const coefficients = [];
    const impulsePoints = [];
    let energySum = 0;
    for (let n = 0; n < taps; n++) {
      const m = n - half;
      let hd;
      if (type === "lowpass") {
        hd = idealLowpassTap(m, wc1);
      } else if (type === "highpass") {
        hd = (m === 0 ? 1 : 0) - idealLowpassTap(m, wc1);
      } else if (type === "bandpass") {
        hd = idealLowpassTap(m, wc2) - idealLowpassTap(m, wc1);
      } else {
        hd = (m === 0 ? 1 : 0) - (idealLowpassTap(m, wc2) - idealLowpassTap(m, wc1));
      }
      const w = windowWeight(winName, n, order);
      const h = cleanZero(hd * w);
      ideal.push(cleanZero(hd));
      window.push(cleanZero(w));
      coefficients.push(h);
      impulsePoints.push([n, h]);
      energySum += h * h;
    }

    const magnitudePoints = [];
    const magnitudeDbPoints = [];
    for (let i = 0; i < RESPONSE_POINTS; i++) {
      const f = (nyquist * i) / (RESPONSE_POINTS - 1);
      const omega = 2 * Math.PI * f / fs;
      const resp = evaluateFirAt(coefficients, omega);
      magnitudePoints.push([f, resp.mag]);
      magnitudeDbPoints.push([f, Math.max(-100, resp.db)]);
    }

    const dcResp = evaluateFirAt(coefficients, 0);
    const nyquistResp = evaluateFirAt(coefficients, Math.PI);
    const fcResp = evaluateFirAt(coefficients, wc1);
    const fc2Resp = wc2 !== null ? evaluateFirAt(coefficients, wc2) : null;

    return {
      type,
      window: winName,
      windowSpec: WINDOW_SPECS[winName],
      taps,
      order,
      fs,
      nyquist,
      fc,
      fc2,
      groupDelaySamples: half,
      groupDelaySeconds: half / fs,
      ideal,
      windowWeights: window,
      coefficients,
      impulsePoints,
      magnitudePoints,
      magnitudeDbPoints,
      dcGain: dcResp.mag,
      dcGainDb: dcResp.db,
      nyquistGain: nyquistResp.mag,
      nyquistGainDb: nyquistResp.db,
      fcGainDb: fcResp.db,
      fc2GainDb: fc2Resp ? fc2Resp.db : null,
      energySum: cleanZero(energySum)
    };
  }

  window.SignalTools = Object.freeze({
    convolve,
    sampling,
    firDesign
  });
})();
