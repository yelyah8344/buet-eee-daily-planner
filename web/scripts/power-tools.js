/* Offline models for Power Systems and Electrical Machines. */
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

  const DEG = Math.PI / 180;
  const SQRT3 = Math.sqrt(3);
  const MAX_LOADFLOW_BUSES = 10;
  const MAX_LOADFLOW_BRANCHES = 45;
  const MAX_LOADFLOW_ITER = 100;
  const MAX_TX_LINE_KM = 2000;

  const cleanZero = x => (Object.is(x, -0) || Math.abs(x) === 0 ? 0 : x);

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

  function intInRange(value, min, max, label) {
    const num = parseNumber(value, label);
    if (!Number.isInteger(num) || num < min || num > max) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    return num;
  }

  function parsePf(value, label = "Power factor") {
    const pf = parseNumber(value, label);
    if (!(pf > 0) || pf > 1) {
      throw new Error(label + " must be greater than 0 and at most 1.");
    }
    return pf;
  }

  function parsePfType(value, pf) {
    const raw = String(value ?? "lagging").trim().toLowerCase();
    if (raw !== "lagging" && raw !== "leading" && raw !== "unity") {
      throw new Error("Power factor type must be lagging, leading, or unity.");
    }
    if (raw === "unity" || pf === 1) return "unity";
    return raw;
  }

  // ── Complex arithmetic ──

  const c = (re, im = 0) => ({ re: cleanZero(re), im: cleanZero(im) });
  const cAdd = (a, b) => c(a.re + b.re, a.im + b.im);
  const cSub = (a, b) => c(a.re - b.re, a.im - b.im);
  const cMul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const cScale = (a, s) => c(a.re * s, a.im * s);
  const cConj = a => c(a.re, -a.im);
  const cAbs = a => Math.hypot(a.re, a.im);
  const cArgDeg = a => {
    const mag = cAbs(a);
    return mag === 0 ? 0 : cleanZero(Math.atan2(a.im, a.re) / DEG);
  };
  const cPolar = (mag, deg) => c(mag * Math.cos(deg * DEG), mag * Math.sin(deg * DEG));

  function cDiv(a, b, label = "Complex divisor") {
    const denom = b.re * b.re + b.im * b.im;
    if (!(denom > 0) || !Number.isFinite(denom)) {
      throw new Error(label + " cannot be zero.");
    }
    return c((a.re * b.re + a.im * b.im) / denom, (a.im * b.re - a.re * b.im) / denom);
  }

  function cSqrt(z) {
    const r = cAbs(z);
    if (r === 0) return c(0, 0);
    const re = Math.sqrt((r + z.re) / 2);
    const imMag = Math.sqrt(Math.max(0, (r - z.re) / 2));
    return c(re, z.im < 0 ? -imMag : imMag);
  }

  function cCosh(z) {
    return c(Math.cosh(z.re) * Math.cos(z.im), Math.sinh(z.re) * Math.sin(z.im));
  }

  function cSinh(z) {
    return c(Math.sinh(z.re) * Math.cos(z.im), Math.cosh(z.re) * Math.sin(z.im));
  }

  function toPhasor(z) {
    const mag = cAbs(z);
    return {
      re: z.re,
      im: z.im,
      mag,
      deg: mag === 0 ? 0 : cleanZero(Math.atan2(z.im, z.re) / DEG)
    };
  }

  function parseComplex(value, label) {
    const raw = String(value ?? "").trim();
    if (!raw) throw new Error(label + " cannot be empty.");
    if (raw.includes("<")) {
      const parts = raw.split("<");
      if (parts.length !== 2) throw new Error(label + " polar form must look like r < theta.");
      const mag = parseNumber(parts[0], label + " magnitude");
      const deg = parseNumber(parts[1], label + " angle");
      return cPolar(mag, deg);
    }
    const compact = raw
      .replace(/\s*([+-])\s*/g, "$1")
      .replace(/(^|[+-])([ji])\s+(?=[\d.])/gi, "$1$2")
      .replace(/([\d.pnu\u00b5mkMG])\s+([ji])(?=$|[+-])/gi, "$1$2");
    if (/\s/.test(compact)) {
      throw new Error(label + " must be a complex number like a + jb or r < theta.");
    }
    const termRe = /([+-]?)([ji])((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[pnu\u00b5mkMG]?)|([+-]?)((?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?[pnu\u00b5mkMG]?)([ji]?)/gi;
    let pos = 0, re = 0, im = 0, terms = 0;
    while (pos < compact.length) {
      termRe.lastIndex = pos;
      const m = termRe.exec(compact);
      if (!m || m.index !== pos || m[0] === "" || (pos > 0 && !/^[+-]/.test(m[0]))) {
        throw new Error(label + " must be a complex number like a + jb or r < theta.");
      }
      if (m[2]) {
        const sign = m[1] === "-" ? -1 : 1;
        im += sign * (m[3] ? parseNumber(m[3], label + " imaginary part") : 1);
      } else if (m[5]) {
        const sign = m[4] === "-" ? -1 : 1;
        const val = sign * parseNumber(m[5], label);
        if (m[6]) im += val;
        else re += val;
      }
      pos = termRe.lastIndex;
      terms++;
      if (terms > 4) throw new Error(label + " has too many terms.");
    }
    return c(re, im);
  }

  function solveRealLinear(matrix, errorMessage) {
    const n = matrix.length;
    if (n === 0) return [];
    for (const row of matrix) {
      let maxVal = 0;
      for (let j = 0; j < n; j++) {
        const a = Math.abs(row[j]);
        if (a > maxVal) maxVal = a;
      }
      if (maxVal === 0 || !Number.isFinite(maxVal)) throw new Error(errorMessage);
      for (let j = 0; j <= n; j++) row[j] /= maxVal;
    }
    for (let i = 0; i < n; i++) {
      let pivot = i;
      for (let j = i + 1; j < n; j++) {
        if (Math.abs(matrix[j][i]) > Math.abs(matrix[pivot][i])) pivot = j;
      }
      if (Math.abs(matrix[pivot][i]) < 1e-12) throw new Error(errorMessage);
      [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
      const row = matrix[i];
      const diag = row[i];
      for (let j = i; j <= n; j++) row[j] /= diag;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const other = matrix[j];
        const factor = other[i];
        if (factor === 0) continue;
        for (let k = i; k <= n; k++) other[k] -= factor * row[k];
      }
    }
    const result = matrix.map(row => cleanZero(row[n]));
    if (result.some(v => !Number.isFinite(v))) throw new Error(errorMessage);
    return result;
  }

  // ── 1. Single-Phase Transformer (OC / SC tests, Regulation, Efficiency) ──

  function transformer(opts = {}) {
    const sRated = positiveNumber(opts.sRated, "Rated apparent power S", 1e12);
    const v1Rated = positiveNumber(opts.v1Rated, "Primary rated voltage V1", 1e7);
    const v2Rated = positiveNumber(opts.v2Rated, "Secondary rated voltage V2", 1e7);

    const ocSide = String(opts.ocSide || "secondary").trim().toLowerCase();
    const scSide = String(opts.scSide || "primary").trim().toLowerCase();
    if ((ocSide !== "primary" && ocSide !== "secondary") || (scSide !== "primary" && scSide !== "secondary")) {
      throw new Error("Test sides must be primary or secondary.");
    }

    const voc = positiveNumber(opts.voc, "Open-circuit voltage Voc", 1e7);
    const ioc = positiveNumber(opts.ioc, "Open-circuit current Ioc", 1e7);
    const poc = nonnegativeNumber(opts.poc, "Open-circuit power Poc", 1e12);
    if (poc > voc * ioc * (1 + 1e-9)) {
      throw new Error("Open-circuit power Poc cannot exceed Voc * Ioc.");
    }

    const vsc = positiveNumber(opts.vsc, "Short-circuit voltage Vsc", 1e7);
    const isc = positiveNumber(opts.isc, "Short-circuit current Isc", 1e7);
    const psc = nonnegativeNumber(opts.psc, "Short-circuit power Psc", 1e12);
    if (psc > vsc * isc * (1 + 1e-9)) {
      throw new Error("Short-circuit power Psc cannot exceed Vsc * Isc.");
    }

    const loadFraction = nonnegativeNumber(opts.loadFraction ?? 1, "Load fraction", 2);
    const pf = parsePf(opts.pf ?? 0.85, "Load power factor");
    const pfType = parsePfType(opts.pfType ?? "lagging", pf);

    const a = v1Rated / v2Rated;
    const a2 = a * a;

    const yOc = ioc / voc;
    const gOc = Math.min(yOc, poc / (voc * voc));
    const bOc = Math.sqrt(Math.max(0, yOc * yOc - gOc * gOc));
    const rcTest = gOc > 0 ? 1 / gOc : null;
    const xmTest = bOc > 0 ? 1 / bOc : null;

    const zScTest = vsc / isc;
    const rScTest = Math.min(zScTest, psc / (isc * isc));
    const xScTest = Math.sqrt(Math.max(0, zScTest * zScTest - rScTest * rScTest));

    const rc1 = rcTest === null ? null : (ocSide === "primary" ? rcTest : rcTest * a2);
    const xm1 = xmTest === null ? null : (ocSide === "primary" ? xmTest : xmTest * a2);
    const rc2 = rcTest === null ? null : (ocSide === "secondary" ? rcTest : rcTest / a2);
    const xm2 = xmTest === null ? null : (ocSide === "secondary" ? xmTest : xmTest / a2);

    const req1 = scSide === "primary" ? rScTest : rScTest * a2;
    const xeq1 = scSide === "primary" ? xScTest : xScTest * a2;
    const req2 = scSide === "secondary" ? rScTest : rScTest / a2;
    const xeq2 = scSide === "secondary" ? xScTest : xScTest / a2;

    const i2Rated = sRated / v2Rated;
    const i2Mag = loadFraction * i2Rated;
    const theta = pfType === "unity" ? 0 : Math.acos(pf);
    const i2Phasor = c(
      i2Mag * Math.cos(theta),
      pfType === "lagging" ? -i2Mag * Math.sin(theta) : pfType === "leading" ? i2Mag * Math.sin(theta) : 0
    );
    const v1Ref2 = cAdd(c(v2Rated, 0), cMul(i2Phasor, c(req2, xeq2)));
    const v1Ref2Mag = cAbs(v1Ref2);
    const voltageRegulationPct = ((v1Ref2Mag - v2Rated) / v2Rated) * 100;

    const pOut = loadFraction * sRated * pf;
    const pCore = rc1 !== null ? (v1Rated * v1Rated) / rc1 : 0;
    const pCu = i2Mag * i2Mag * req2;
    const pCuRated = i2Rated * i2Rated * req2;
    const efficiencyPct = pOut > 0 ? (pOut / (pOut + pCu + pCore)) * 100 : 0;

    const maxEffLoadFraction = pCuRated > 0 ? Math.sqrt(pCore / pCuRated) : null;
    let maxEfficiencyPct = null;
    if (maxEffLoadFraction !== null) {
      const pOutMax = maxEffLoadFraction * sRated * pf;
      const pCuMax = maxEffLoadFraction * maxEffLoadFraction * pCuRated;
      maxEfficiencyPct = pOutMax > 0 ? (pOutMax / (pOutMax + pCuMax + pCore)) * 100 : 0;
    }

    const efficiencyCurve = [];
    for (let i = 1; i <= 25; i++) {
      const frac = i * 0.05;
      const pO = frac * sRated * pf;
      const pC = frac * frac * pCuRated;
      const eff = pO > 0 ? (pO / (pO + pC + pCore)) * 100 : 0;
      efficiencyCurve.push([cleanZero(frac * 100), cleanZero(eff)]);
    }

    return {
      turnsRatio: a,
      primary: { rc: rc1, xm: xm1, req: req1, xeq: xeq1, zeq: Math.hypot(req1, xeq1) },
      secondary: { rc: rc2, xm: xm2, req: req2, xeq: xeq2, zeq: Math.hypot(req2, xeq2) },
      loadFraction,
      pf,
      pfType,
      i2Rated,
      i2Mag,
      v1Ref2: toPhasor(v1Ref2),
      voltageRegulationPct: cleanZero(voltageRegulationPct),
      pOut: cleanZero(pOut),
      pCore: cleanZero(pCore),
      pCu: cleanZero(pCu),
      pCuRated: cleanZero(pCuRated),
      efficiencyPct: cleanZero(efficiencyPct),
      maxEffLoadFraction,
      maxEfficiencyPct,
      efficiencyCurve
    };
  }

  // ── 2. DC Machine (Shunt / Separately Excited Torque-Speed) ──

  function dcMachine(opts = {}) {
    const mode = String(opts.mode || "shunt").trim().toLowerCase();
    if (mode !== "shunt" && mode !== "separately") {
      throw new Error("DC machine mode must be shunt or separately.");
    }
    const vt = positiveNumber(opts.vt, "Terminal voltage Vt", 1e6);
    const vf = mode === "shunt" ? vt : positiveNumber(opts.vf ?? vt, "Field voltage Vf", 1e6);
    const ra = positiveNumber(opts.ra, "Armature resistance Ra", 1e5);
    const rf = positiveNumber(opts.rf, "Field resistance Rf", 1e6);
    const kPhi = positiveNumber(opts.kPhi, "Machine flux constant K*Phi", 1e4);
    const pRot = nonnegativeNumber(opts.pRot ?? 0, "Rotational loss Prot", 1e9);
    const tauLoad = nonnegativeNumber(opts.tauLoad ?? 0, "Shaft load torque", 1e7);

    const ifield = vf / rf;
    const pField = vf * ifield;
    const omega0 = vt / kPhi;
    const n0Rpm = omega0 * 60 / (2 * Math.PI);
    const iaStart = vt / ra;
    const tauStart = kPhi * iaStart;

    const coefA = (kPhi * kPhi) / ra;
    const coefB = (kPhi * vt) / ra - tauLoad;
    const disc = coefB * coefB - 4 * coefA * pRot;
    if (!(coefB > 0) || disc < 0) {
      throw new Error("Load torque plus rotational losses exceed motor pull-out capability at this terminal voltage.");
    }
    const omega = (coefB + Math.sqrt(disc)) / (2 * coefA);
    if (!(omega > 0)) {
      throw new Error("Motor stalls under this load torque and rotational loss.");
    }
    const nRpm = omega * 60 / (2 * Math.PI);
    const ea = kPhi * omega;
    const ia = (vt - ea) / ra;
    const iLine = mode === "shunt" ? ia + ifield : ia;
    const tauInd = kPhi * ia;
    const pConv = ea * ia;
    const pOut = tauLoad * omega;
    const pCuArm = ia * ia * ra;
    const pIn = vt * ia + pField;
    const efficiencyPct = pIn > 0 ? (pOut / pIn) * 100 : 0;
    const speedRegulationPct = ((n0Rpm - nRpm) / nRpm) * 100;

    const curve = [];
    for (let i = 0; i <= 40; i++) {
      const t = tauStart * i / 40;
      const w = vt / kPhi - (ra / (kPhi * kPhi)) * t;
      curve.push([cleanZero(t), cleanZero(w * 60 / (2 * Math.PI))]);
    }

    return {
      mode,
      vt,
      vf,
      ifield,
      ia,
      iLine,
      ea,
      omega,
      nRpm,
      omega0,
      n0Rpm,
      iaStart,
      tauStart,
      tauInd,
      tauLoad,
      pIn,
      pField,
      pCuArm,
      pConv,
      pRot,
      pOut,
      efficiencyPct: cleanZero(efficiencyPct),
      speedRegulationPct: cleanZero(speedRegulationPct),
      torqueSpeedCurve: curve
    };
  }

  // ── 3. Three-Phase Induction Motor (Thevenin Equivalent, Torque-Speed) ──

  function inductionMotor(opts = {}) {
    const vLine = positiveNumber(opts.vLine, "Line-to-line voltage V_LL", 1e7);
    const freq = positiveNumber(opts.freq, "Supply frequency", 1000);
    const poles = intInRange(opts.poles, 2, 24, "Number of poles");
    if (poles % 2 !== 0) throw new Error("Number of poles must be an even integer.");

    const r1 = nonnegativeNumber(opts.r1, "Stator resistance R1", 1e5);
    const x1 = nonnegativeNumber(opts.x1, "Stator reactance X1", 1e5);
    const r2 = positiveNumber(opts.r2, "Rotor resistance R2", 1e5);
    const x2 = nonnegativeNumber(opts.x2, "Rotor reactance X2", 1e5);
    const xm = positiveNumber(opts.xm, "Magnetizing reactance Xm", 1e6);
    const slip = parseNumber(opts.slip, "Operating slip s");
    if (!(slip > 0) || slip > 2) {
      throw new Error("Operating slip s must be greater than 0 and at most 2.");
    }
    const pRot = nonnegativeNumber(opts.pRot ?? 0, "Core and rotational losses", 1e9);

    const nSync = 120 * freq / poles;
    const omegaSync = 2 * Math.PI * nSync / 60;
    const vPh = vLine / SQRT3;

    const z1 = c(r1, x1);
    const zM = c(0, xm);
    const zTh = cDiv(cMul(zM, z1), cAdd(zM, z1), "Thevenin magnetizing branch");
    const rTh = zTh.re;
    const xTh = zTh.im;
    const vThMag = vPh * xm / Math.hypot(r1, x1 + xm);

    const torqueAtSlip = s => {
      if (s <= 0) return 0;
      const denom = (rTh + r2 / s) ** 2 + (xTh + x2) ** 2;
      return (3 * vThMag * vThMag * (r2 / s)) / (omegaSync * denom);
    };

    const sMax = r2 / Math.hypot(rTh, xTh + x2);
    const tauMax = (3 * vThMag * vThMag) / (2 * omegaSync * (rTh + Math.hypot(rTh, xTh + x2)));
    const tauStart = torqueAtSlip(1);

    const zRotor = c(r2 / slip, x2);
    const zParallel = cDiv(cMul(zRotor, zM), cAdd(zRotor, zM), "Rotor-magnetizing branch");
    const zIn = cAdd(z1, zParallel);
    const i1 = cDiv(c(vPh, 0), zIn, "Input impedance");
    const i2 = cDiv(cMul(i1, zM), cAdd(zRotor, zM), "Rotor branch");
    const i1Mag = cAbs(i1);
    const i2Mag = cAbs(i2);
    const pf = cAbs(zIn) > 0 ? zIn.re / cAbs(zIn) : 0;

    const pIn = 3 * vPh * i1.re;
    const pScl = 3 * i1Mag * i1Mag * r1;
    const pAg = 3 * i2Mag * i2Mag * (r2 / slip);
    const pRcl = slip * pAg;
    const pConv = (1 - slip) * pAg;
    const pOut = pConv - pRot;
    const nRpm = (1 - slip) * nSync;
    const omegaM = (1 - slip) * omegaSync;
    const tauInd = torqueAtSlip(slip);
    const tauLoad = omegaM > 0 ? pOut / omegaM : 0;
    const efficiencyPct = pIn > 0 && pOut > 0 ? (pOut / pIn) * 100 : 0;

    const torqueSpeedCurve = [];
    for (let i = 0; i <= 100; i++) {
      const speed = nSync * i / 100;
      const s = 1 - i / 100;
      torqueSpeedCurve.push([cleanZero(speed), cleanZero(torqueAtSlip(s))]);
    }

    return {
      vPh,
      nSync,
      omegaSync,
      nRpm,
      omegaM,
      slip,
      zTh: { rTh, xTh, vThMag },
      i1: toPhasor(i1),
      i2: toPhasor(i2),
      pf: cleanZero(pf),
      sMax,
      tauMax,
      tauStart,
      tauInd,
      tauLoad,
      pIn,
      pScl,
      pAg,
      pRcl,
      pConv,
      pRot,
      pOut,
      efficiencyPct: cleanZero(efficiencyPct),
      torqueSpeedCurve
    };
  }

  // ── 4. Synchronous Machine (Round Rotor Power Angle) ──

  function synchronousMachine(opts = {}) {
    const mode = String(opts.mode || "generator").trim().toLowerCase();
    if (mode !== "generator" && mode !== "motor") {
      throw new Error("Synchronous machine mode must be generator or motor.");
    }
    const vLine = positiveNumber(opts.vLine, "Line-to-line terminal voltage V_LL", 1e7);
    const p3ph = nonnegativeNumber(opts.p3ph, "Three-phase active power P", 1e12);
    const pf = parsePf(opts.pf ?? 0.85, "Power factor");
    const pfType = parsePfType(opts.pfType ?? "lagging", pf);
    const xs = positiveNumber(opts.xs, "Synchronous reactance Xs", 1e5);
    const ra = nonnegativeNumber(opts.ra ?? 0, "Armature resistance Ra", 1e5);
    const freq = positiveNumber(opts.freq ?? 60, "Frequency", 1000);
    const poles = intInRange(opts.poles ?? 4, 2, 48, "Number of poles");
    if (poles % 2 !== 0) throw new Error("Number of poles must be an even integer.");

    const vPh = vLine / SQRT3;
    const iMag = p3ph / (SQRT3 * vLine * pf);
    const theta = pfType === "unity" ? 0 : Math.acos(pf);
    const ia = c(
      iMag * Math.cos(theta),
      pfType === "lagging" ? -iMag * Math.sin(theta) : pfType === "leading" ? iMag * Math.sin(theta) : 0
    );
    const zs = c(ra, xs);
    const drop = cMul(ia, zs);
    const ef = mode === "generator" ? cAdd(c(vPh, 0), drop) : cSub(c(vPh, 0), drop);
    const efMag = cAbs(ef);
    const deltaDeg = cArgDeg(ef);

    const s3ph = cScale(cMul(c(vPh, 0), cConj(ia)), 3);
    const q3ph = s3ph.im;
    const sMag = cAbs(s3ph);

    const zsMag = cAbs(zs);
    const thetaZ = Math.atan2(xs, ra);
    const powerAtDelta = deg => {
      const dRad = deg * DEG;
      if (mode === "generator") {
        return 3 * ((efMag * vPh / zsMag) * Math.cos(thetaZ - dRad) - (vPh * vPh / zsMag) * Math.cos(thetaZ));
      }
      return 3 * ((vPh * vPh / zsMag) * Math.cos(thetaZ) - (efMag * vPh / zsMag) * Math.cos(thetaZ - dRad));
    };

    const pMax = mode === "generator"
      ? 3 * (efMag * vPh / zsMag - (vPh * vPh / zsMag) * Math.cos(thetaZ))
      : 3 * ((vPh * vPh / zsMag) * Math.cos(thetaZ) + efMag * vPh / zsMag);
    const deltaPulloutDeg = mode === "generator" ? thetaZ / DEG : -(180 - thetaZ / DEG);

    const nSync = 120 * freq / poles;
    const omegaSync = 2 * Math.PI * nSync / 60;
    const torque = p3ph / omegaSync;
    const voltageRegulationPct = ((efMag - vPh) / vPh) * 100;

    const powerAngleCurve = [];
    const startDeg = mode === "generator" ? 0 : -180;
    const endDeg = mode === "generator" ? 180 : 0;
    for (let i = 0; i <= 90; i++) {
      const deg = startDeg + (endDeg - startDeg) * i / 90;
      powerAngleCurve.push([cleanZero(deg), cleanZero(powerAtDelta(deg))]);
    }

    return {
      mode,
      vPh,
      ia: toPhasor(ia),
      ef: toPhasor(ef),
      efLineEq: efMag * SQRT3,
      deltaDeg,
      p3ph,
      q3ph,
      s3ph: sMag,
      pf,
      pfType,
      pMax,
      deltaPulloutDeg: cleanZero(deltaPulloutDeg),
      nSync,
      omegaSync,
      torque,
      voltageRegulationPct: cleanZero(voltageRegulationPct),
      powerAngleCurve
    };
  }

  // ── 5. Per-Unit Conversion ──

  function perUnit(opts = {}) {
    const inputMode = String(opts.inputMode || "change_base").trim().toLowerCase();
    if (inputMode !== "change_base" && inputMode !== "from_ohms") {
      throw new Error("Per-unit input mode must be change_base or from_ohms.");
    }
    const systemType = String(opts.systemType || "three-phase").trim().toLowerCase();
    if (systemType !== "three-phase" && systemType !== "single-phase") {
      throw new Error("System type must be three-phase or single-phase.");
    }

    const sNew = positiveNumber(opts.sNew, "New base apparent power S_new", 1e12);
    const vNew = positiveNumber(opts.vNew, "New base voltage V_new", 1e7);
    const zIn = parseComplex(opts.zInput, "Impedance");

    const zBaseNew = (vNew * vNew) / sNew;
    const iBaseNew = systemType === "three-phase" ? sNew / (SQRT3 * vNew) : sNew / vNew;
    const yBaseNew = 1 / zBaseNew;

    if (inputMode === "from_ohms") {
      const zPuNew = cScale(zIn, 1 / zBaseNew);
      return {
        inputMode,
        systemType,
        sOld: null,
        vOld: null,
        sNew,
        vNew,
        zBaseOld: null,
        iBaseOld: null,
        zBaseNew,
        iBaseNew,
        yBaseNew,
        zActual: toPhasor(zIn),
        zPuOld: null,
        zPuNew: toPhasor(zPuNew)
      };
    }

    const sOld = positiveNumber(opts.sOld, "Old base apparent power S_old", 1e12);
    const vOld = positiveNumber(opts.vOld, "Old base voltage V_old", 1e7);
    const zBaseOld = (vOld * vOld) / sOld;
    const iBaseOld = systemType === "three-phase" ? sOld / (SQRT3 * vOld) : sOld / vOld;
    const zActual = cScale(zIn, zBaseOld);
    const factor = (sNew / sOld) * (vOld / vNew) ** 2;
    const zPuNew = cScale(zIn, factor);

    return {
      inputMode,
      systemType,
      sOld,
      vOld,
      sNew,
      vNew,
      zBaseOld,
      iBaseOld,
      zBaseNew,
      iBaseNew,
      yBaseNew,
      zActual: toPhasor(zActual),
      zPuOld: toPhasor(zIn),
      zPuNew: toPhasor(zPuNew)
    };
  }

  // ── 6. Three-Phase Balanced Wye / Delta Loads ──

  function threePhase(opts = {}) {
    const connection = String(opts.connection || "wye").trim().toLowerCase();
    if (connection !== "wye" && connection !== "delta") {
      throw new Error("Load connection must be wye or delta.");
    }
    const vLine = positiveNumber(opts.vLine, "Supply line-to-line voltage V_LL", 1e7);
    const zLoad = parseComplex(opts.zLoad, "Per-phase load impedance");
    if (zLoad.re < -1e-12 || cAbs(zLoad) === 0) {
      throw new Error("Load impedance must be nonzero with nonnegative resistance.");
    }
    const zLine = opts.zLine !== undefined && String(opts.zLine).trim() !== ""
      ? parseComplex(opts.zLine, "Line impedance")
      : c(0, 0);
    if (zLine.re < -1e-12) {
      throw new Error("Line resistance cannot be negative.");
    }

    const zYLoad = connection === "wye" ? zLoad : cScale(zLoad, 1 / 3);
    const zDeltaEquiv = cScale(zYLoad, 3);
    const zTotal = cAdd(zLine, zYLoad);
    if (cAbs(zTotal) === 0) {
      throw new Error("Total per-phase impedance cannot be zero.");
    }

    const vSourcePh = c(vLine / SQRT3, 0);
    const iLine = cDiv(vSourcePh, zTotal, "Total per-phase impedance");
    const vLoadYPh = cMul(iLine, zYLoad);
    const vLoadLineAB = cMul(vLoadYPh, cPolar(SQRT3, 30));

    const vPhaseLoad = connection === "wye" ? vLoadYPh : vLoadLineAB;
    const iPhaseLoad = connection === "wye" ? iLine : cDiv(vLoadLineAB, zLoad, "Delta load impedance");

    const sLoad3ph = cScale(cMul(vLoadYPh, cConj(iLine)), 3);
    const sSource3ph = cScale(cMul(vSourcePh, cConj(iLine)), 3);
    const iLineMag = cAbs(iLine);
    const pLineLoss = 3 * iLineMag * iLineMag * zLine.re;
    const qLineLoss = 3 * iLineMag * iLineMag * zLine.im;
    const pf = cAbs(zYLoad) > 0 ? Math.min(1, Math.max(0, zYLoad.re / cAbs(zYLoad))) : 0;
    const pfType = Math.abs(zYLoad.im) < 1e-12 ? "unity" : zYLoad.im > 0 ? "lagging" : "leading";

    return {
      connection,
      vLineSource: vLine,
      vPhaseSource: vLine / SQRT3,
      vLineLoad: toPhasor(vLoadLineAB),
      vPhaseLoad: toPhasor(vPhaseLoad),
      iLine: toPhasor(iLine),
      iPhase: toPhasor(iPhaseLoad),
      zYEquiv: toPhasor(zYLoad),
      zDeltaEquiv: toPhasor(zDeltaEquiv),
      pLoad: sLoad3ph.re,
      qLoad: sLoad3ph.im,
      sLoad: cAbs(sLoad3ph),
      pSource: sSource3ph.re,
      qSource: sSource3ph.im,
      sSource: cAbs(sSource3ph),
      pLineLoss,
      qLineLoss,
      pf,
      pfType
    };
  }

  // ── 7. Power Factor Correction ──

  function pfCorrection(opts = {}) {
    const systemType = String(opts.systemType || "three-phase").trim().toLowerCase();
    if (systemType !== "three-phase" && systemType !== "single-phase") {
      throw new Error("System type must be three-phase or single-phase.");
    }
    const pLoad = positiveNumber(opts.pLoad, "Real load power P", 1e12);
    const vRms = positiveNumber(opts.vRms, "RMS voltage", 1e7);
    const freq = positiveNumber(opts.freq ?? 50, "Frequency", 1000);
    const pfOld = parsePf(opts.pfOld, "Existing power factor");
    const pfOldType = parsePfType(opts.pfOldType ?? "lagging", pfOld);
    const pfNew = parsePf(opts.pfNew, "Target power factor");
    const pfNewType = parsePfType(opts.pfNewType ?? "lagging", pfNew);
    const bankConnection = String(opts.bankConnection || "delta").trim().toLowerCase();
    if (bankConnection !== "delta" && bankConnection !== "wye") {
      throw new Error("Three-phase bank connection must be delta or wye.");
    }

    const signOld = pfOldType === "leading" ? -1 : 1;
    const signNew = pfNewType === "leading" ? -1 : 1;
    const thetaOld = (pfOldType === "unity" ? 0 : Math.acos(pfOld)) * signOld;
    const thetaNew = (pfNewType === "unity" ? 0 : Math.acos(pfNew)) * signNew;

    const qOld = pLoad * Math.tan(thetaOld);
    const qNew = pLoad * Math.tan(thetaNew);
    const qComp = qOld - qNew; // Positive = capacitive VAR needed
    const omega = 2 * Math.PI * freq;

    let compensationKind = "none";
    let cPerPhase = 0;
    let lPerPhase = null;
    if (qComp > 1e-9) {
      compensationKind = "capacitive";
      if (systemType === "single-phase") {
        cPerPhase = qComp / (omega * vRms * vRms);
      } else if (bankConnection === "wye") {
        cPerPhase = qComp / (omega * vRms * vRms);
      } else {
        cPerPhase = qComp / (3 * omega * vRms * vRms);
      }
    } else if (qComp < -1e-9) {
      compensationKind = "inductive";
      const qInd = -qComp;
      if (systemType === "single-phase") {
        lPerPhase = (vRms * vRms) / (omega * qInd);
      } else if (bankConnection === "wye") {
        lPerPhase = (vRms * vRms) / (omega * qInd);
      } else {
        lPerPhase = (3 * vRms * vRms) / (omega * qInd);
      }
    }

    const sOld = pLoad / pfOld;
    const sNew = pLoad / pfNew;
    const denom = systemType === "three-phase" ? SQRT3 * vRms : vRms;
    const iOld = sOld / denom;
    const iNew = sNew / denom;
    const currentReductionPct = iOld > 0 ? (1 - iNew / iOld) * 100 : 0;
    const lossReductionPct = iOld > 0 ? (1 - (iNew / iOld) ** 2) * 100 : 0;

    return {
      systemType,
      bankConnection: systemType === "three-phase" ? bankConnection : "single-phase",
      pLoad,
      vRms,
      freq,
      pfOld,
      pfOldType,
      pfNew,
      pfNewType,
      qOld,
      qNew,
      qComp,
      compensationKind,
      cPerPhase,
      lPerPhase,
      sOld,
      sNew,
      iOld,
      iNew,
      currentReductionPct: cleanZero(currentReductionPct),
      lossReductionPct: cleanZero(lossReductionPct)
    };
  }

  // ── 8. Transmission Line (Short, Medium Nominal Pi, Long Exact ABCD) ──

  function transmissionLine(opts = {}) {
    const model = String(opts.model || "medium").trim().toLowerCase();
    if (model !== "short" && model !== "medium" && model !== "long") {
      throw new Error("Transmission line model must be short, medium, or long.");
    }
    const lengthKm = positiveNumber(opts.lengthKm, "Line length", MAX_TX_LINE_KM);
    const rPerKm = nonnegativeNumber(opts.rPerKm, "Series resistance r", 1e4);
    const xPerKm = nonnegativeNumber(opts.xPerKm, "Series reactance x", 1e4);
    const gPerKm = nonnegativeNumber(opts.gPerKm ?? 0, "Shunt conductance g", 1);
    const bPerKm = nonnegativeNumber(opts.bPerKm ?? 0, "Shunt susceptance b", 1);
    const vrLine = positiveNumber(opts.vrLine, "Receiving-end voltage V_R", 1e7);
    const pr3ph = nonnegativeNumber(opts.pr3ph, "Receiving-end power P_R", 1e12);
    const pf = parsePf(opts.pf ?? 0.9, "Receiving-end power factor");
    const pfType = parsePfType(opts.pfType ?? "lagging", pf);

    const zTotal = c(rPerKm * lengthKm, xPerKm * lengthKm);
    const yTotal = model === "short" ? c(0, 0) : c(gPerKm * lengthKm, bPerKm * lengthKm);

    let A, B, C, D;
    let zc = null;
    if (model === "short") {
      A = c(1, 0);
      B = zTotal;
      C = c(0, 0);
      D = c(1, 0);
    } else if (model === "medium") {
      const yz = cMul(yTotal, zTotal);
      A = cAdd(c(1, 0), cScale(yz, 0.5));
      B = zTotal;
      C = cMul(yTotal, cAdd(c(1, 0), cScale(yz, 0.25)));
      D = A;
    } else {
      if (cAbs(yTotal) === 0 || cAbs(zTotal) === 0) {
        A = c(1, 0);
        B = zTotal;
        C = yTotal;
        D = c(1, 0);
      } else {
        zc = cSqrt(cDiv(zTotal, yTotal, "Shunt admittance"));
        const gammaL = cSqrt(cMul(zTotal, yTotal));
        A = cCosh(gammaL);
        B = cMul(zc, cSinh(gammaL));
        C = cDiv(cSinh(gammaL), zc, "Characteristic impedance");
        D = A;
      }
    }

    const vrPh = c(vrLine / SQRT3, 0);
    const irMag = pr3ph / (SQRT3 * vrLine * pf);
    const theta = pfType === "unity" ? 0 : Math.acos(pf);
    const ir = c(
      irMag * Math.cos(theta),
      pfType === "lagging" ? -irMag * Math.sin(theta) : pfType === "leading" ? irMag * Math.sin(theta) : 0
    );

    const vsPh = cAdd(cMul(A, vrPh), cMul(B, ir));
    const isPh = cAdd(cMul(C, vrPh), cMul(D, ir));
    const vsLine = SQRT3 * cAbs(vsPh);
    const sSend = cScale(cMul(vsPh, cConj(isPh)), 3);
    const pSend = sSend.re;
    const qSend = sSend.im;
    const qRecv = 3 * vrPh.re * (-ir.im);
    const pLoss = pSend - pr3ph;
    const efficiencyPct = pSend > 0 ? (pr3ph / pSend) * 100 : (pr3ph === 0 ? 100 : 0);
    const aMag = cAbs(A);
    const voltageRegulationPct = aMag > 0 ? ((cAbs(vsPh) / aMag - vrPh.re) / vrPh.re) * 100 : 0;

    const z0Lossless = bPerKm > 0 && model !== "short" ? Math.sqrt(xPerKm / bPerKm) : null;
    const sil = z0Lossless ? (vrLine * vrLine) / z0Lossless : null;

    return {
      model,
      lengthKm,
      zTotal: toPhasor(zTotal),
      yTotal: toPhasor(yTotal),
      A: toPhasor(A),
      B: toPhasor(B),
      C: toPhasor(C),
      D: toPhasor(D),
      reciprocityError: cAbs(cSub(cSub(cMul(A, D), cMul(B, C)), c(1, 0))),
      vrLine,
      vrPh: toPhasor(vrPh),
      ir: toPhasor(ir),
      vsLine,
      vsPh: toPhasor(vsPh),
      is: toPhasor(isPh),
      pRecv: pr3ph,
      qRecv,
      pSend,
      qSend,
      pLoss,
      efficiencyPct: cleanZero(efficiencyPct),
      voltageRegulationPct: cleanZero(voltageRegulationPct),
      zc: zc ? toPhasor(zc) : null,
      z0Lossless,
      sil
    };
  }

  // ── 9. Symmetrical Components & Fault Analysis (3PH, SLG, LL, DLG) ──

  function faultAnalysis(opts = {}) {
    const faultType = String(opts.faultType || "slg").trim().toLowerCase();
    if (faultType !== "3ph" && faultType !== "slg" && faultType !== "ll" && faultType !== "dlg") {
      throw new Error("Fault type must be 3ph, slg, ll, or dlg.");
    }
    const vf = parseComplex(opts.vf ?? "1", "Pre-fault voltage Vf");
    if (cAbs(vf) === 0) throw new Error("Pre-fault voltage Vf cannot be zero.");
    const z1 = parseComplex(opts.z1, "Positive-sequence impedance Z1");
    const z2 = parseComplex(opts.z2, "Negative-sequence impedance Z2");
    if (cAbs(z1) === 0 || cAbs(z2) === 0) {
      throw new Error("Positive and negative sequence impedances Z1 and Z2 must be nonzero.");
    }
    const z0Raw = String(opts.z0 ?? "").trim();
    const z0Open = /^(inf|infinity|open)$/i.test(z0Raw);
    const z0 = z0Open ? null : parseComplex(z0Raw, "Zero-sequence impedance Z0");
    if (!z0Open && cAbs(z0) === 0) {
      throw new Error("Zero-sequence impedance Z0 cannot be zero (use small positive or inf for open).");
    }
    const zf = opts.zf !== undefined && String(opts.zf).trim() !== ""
      ? parseComplex(opts.zf, "Fault impedance Zf")
      : c(0, 0);
    if (zf.re < -1e-12) throw new Error("Fault resistance cannot be negative.");

    const sBase = positiveNumber(opts.sBase ?? "100M", "Base apparent power S_base", 1e12);
    const vBase = positiveNumber(opts.vBase ?? "13.8k", "Base L-L voltage V_base", 1e7);

    let ia0 = c(0, 0), ia1 = c(0, 0), ia2 = c(0, 0);
    if (faultType === "3ph") {
      ia1 = cDiv(vf, cAdd(z1, zf), "Fault loop impedance Z1 + Zf");
    } else if (faultType === "slg") {
      if (!z0Open) {
        const zTot = cAdd(cAdd(z1, z2), cAdd(z0, cScale(zf, 3)));
        ia1 = cDiv(vf, zTot, "Zero/positive/negative sequence impedance sum");
        ia2 = ia1;
        ia0 = ia1;
      }
    } else if (faultType === "ll") {
      ia1 = cDiv(vf, cAdd(cAdd(z1, z2), zf), "LL fault impedance Z1 + Z2 + Zf");
      ia2 = cScale(ia1, -1);
    } else {
      if (z0Open) {
        ia1 = cDiv(vf, cAdd(z1, z2), "DLG ungrounded impedance Z1 + Z2");
        ia2 = cScale(ia1, -1);
      } else {
        const z0g = cAdd(z0, cScale(zf, 3));
        const zPar = cDiv(cMul(z2, z0g), cAdd(z2, z0g), "Parallel Z2 || (Z0 + 3Zf)");
        ia1 = cDiv(vf, cAdd(z1, zPar), "DLG total impedance");
        const va1Tmp = cSub(vf, cMul(ia1, z1));
        ia2 = cDiv(cScale(va1Tmp, -1), z2, "Negative-sequence impedance");
        ia0 = cDiv(cScale(va1Tmp, -1), z0g, "Zero-sequence branch impedance");
      }
    }

    const va1 = cSub(vf, cMul(ia1, z1));
    const va2 = cScale(cMul(ia2, z2), -1);
    const va0 = z0Open ? c(0, 0) : cScale(cMul(ia0, z0), -1);

    const aOp = c(-0.5, Math.sqrt(3) / 2);
    const aOp2 = c(-0.5, -Math.sqrt(3) / 2);
    const reconstruct = (s0, s1, s2) => [
      cAdd(cAdd(s0, s1), s2),
      cAdd(cAdd(s0, cMul(aOp2, s1)), cMul(aOp, s2)),
      cAdd(cAdd(s0, cMul(aOp, s1)), cMul(aOp2, s2))
    ];

    const [ia, ib, ic] = reconstruct(ia0, ia1, ia2);
    const [va, vb, vc] = reconstruct(va0, va1, va2);
    const iGround = cScale(ia0, 3);

    const iBase = sBase / (SQRT3 * vBase);
    const vBasePh = vBase / SQRT3;
    const faultCurrentPu = faultType === "ll" ? cAbs(ib)
      : faultType === "dlg" ? Math.max(cAbs(ib), cAbs(ic))
      : cAbs(ia);
    const faultCurrentA = faultCurrentPu * iBase;
    const faultMva = faultCurrentPu * cAbs(vf) * (sBase / 1e6);

    return {
      faultType,
      iBase,
      vBasePh,
      sequenceCurrents: { i0: toPhasor(ia0), i1: toPhasor(ia1), i2: toPhasor(ia2) },
      sequenceVoltages: { v0: toPhasor(va0), v1: toPhasor(va1), v2: toPhasor(va2) },
      phaseCurrents: { a: toPhasor(ia), b: toPhasor(ib), c: toPhasor(ic) },
      phaseVoltages: { a: toPhasor(va), b: toPhasor(vb), c: toPhasor(vc) },
      groundCurrent: toPhasor(iGround),
      faultCurrentPu,
      faultCurrentA,
      faultMva
    };
  }

  // ── 10. AC Load Flow (Newton-Raphson, up to 10 buses) ──

  function parseBusType(raw, line) {
    const t = String(raw || "").trim().toUpperCase();
    if (t === "SLACK" || t === "SW" || t === "S") return "SLACK";
    if (t === "PV" || t === "GEN") return "PV";
    if (t === "PQ" || t === "LOAD") return "PQ";
    throw new Error("Bus line " + line + " type must be SLACK, PV, or PQ.");
  }

  function loadFlow(opts = {}) {
    const busLines = String(opts.buses ?? "").split(/\r?\n/)
      .map((text, idx) => ({ text: text.replace(/#.*/, "").trim(), line: idx + 1 }))
      .filter(r => r.text);
    if (!busLines.length) throw new Error("Enter at least one bus.");
    if (busLines.length > MAX_LOADFLOW_BUSES) {
      throw new Error("Load flow supports up to " + MAX_LOADFLOW_BUSES + " buses.");
    }

    const buses = [];
    const busIndex = new Map();
    let slackCount = 0;

    for (const { text, line } of busLines) {
      const tokens = text.split(/[\s,]+/).filter(Boolean);
      if (tokens.length !== 6) {
        throw new Error("Bus line " + line + " needs 6 fields: Bus Type V(pu) Angle(deg) P_net(pu) Q_net(pu).");
      }
      const id = tokens[0];
      const key = id.toLowerCase();
      if (busIndex.has(key)) throw new Error("Duplicate bus ID \"" + id + "\" on line " + line + ".");
      const type = parseBusType(tokens[1], line);
      if (type === "SLACK") slackCount++;
      const vMag = positiveNumber(tokens[2], "Bus " + id + " voltage magnitude", 2.5);
      if (vMag < 0.1) throw new Error("Bus " + id + " voltage magnitude must be at least 0.1 pu.");
      const angleDeg = parseNumber(tokens[3], "Bus " + id + " angle");
      const pSpec = parseNumber(tokens[4], "Bus " + id + " P_net");
      const qSpec = parseNumber(tokens[5], "Bus " + id + " Q_net");

      busIndex.set(key, buses.length);
      buses.push({
        index: buses.length,
        id,
        type,
        vMag,
        angle: angleDeg * DEG,
        pSpec,
        qSpec
      });
    }

    if (slackCount !== 1) {
      throw new Error("Load flow requires exactly one SLACK bus (found " + slackCount + ").");
    }

    const branchLines = String(opts.branches ?? "").split(/\r?\n/)
      .map((text, idx) => ({ text: text.replace(/#.*/, "").trim(), line: idx + 1 }))
      .filter(r => r.text);
    if (branchLines.length > MAX_LOADFLOW_BRANCHES) {
      throw new Error("Load flow supports up to " + MAX_LOADFLOW_BRANCHES + " branches.");
    }
    if (buses.length > 1 && !branchLines.length) {
      throw new Error("Enter branches connecting the buses.");
    }

    const n = buses.length;
    const Y = Array.from({ length: n }, () => Array.from({ length: n }, () => c(0, 0)));
    const adj = Array.from({ length: n }, () => []);
    const branches = [];

    for (const { text, line } of branchLines) {
      const tokens = text.split(/[\s,]+/).filter(Boolean);
      if (tokens.length < 4 || tokens.length > 5) {
        throw new Error("Branch line " + line + " needs 4 or 5 fields: From To R(pu) X(pu) [B_total(pu)].");
      }
      const fromIdx = busIndex.get(tokens[0].toLowerCase());
      const toIdx = busIndex.get(tokens[1].toLowerCase());
      if (fromIdx === undefined || toIdx === undefined) {
        throw new Error("Branch line " + line + " references an unknown bus.");
      }
      if (fromIdx === toIdx) {
        throw new Error("Branch line " + line + " must connect two different buses.");
      }
      const r = nonnegativeNumber(tokens[2], "Branch line " + line + " resistance R", 1e4);
      const x = parseNumber(tokens[3], "Branch line " + line + " reactance X");
      if (Math.hypot(r, x) < 1e-12) {
        throw new Error("Branch line " + line + " impedance R + jX cannot be zero.");
      }
      const bTotal = tokens.length === 5 ? nonnegativeNumber(tokens[4], "Branch line " + line + " charging B", 100) : 0;

      const ySeries = cDiv(c(1, 0), c(r, x));
      const yShuntHalf = c(0, bTotal * 0.5);

      Y[fromIdx][fromIdx] = cAdd(Y[fromIdx][fromIdx], cAdd(ySeries, yShuntHalf));
      Y[toIdx][toIdx] = cAdd(Y[toIdx][toIdx], cAdd(ySeries, yShuntHalf));
      Y[fromIdx][toIdx] = cSub(Y[fromIdx][toIdx], ySeries);
      Y[toIdx][fromIdx] = cSub(Y[toIdx][fromIdx], ySeries);

      adj[fromIdx].push(toIdx);
      adj[toIdx].push(fromIdx);
      branches.push({
        from: buses[fromIdx].id,
        to: buses[toIdx].id,
        fromIdx,
        toIdx,
        ySeries,
        yShuntHalf
      });
    }

    // Connectivity check from slack bus
    const slackIdx = buses.findIndex(b => b.type === "SLACK");
    const visited = new Set([slackIdx]);
    const queue = [slackIdx];
    while (queue.length) {
      const u = queue.shift();
      for (const v of adj[u]) {
        if (!visited.has(v)) {
          visited.add(v);
          queue.push(v);
        }
      }
    }
    if (visited.size !== n) {
      const missing = buses.find((_, idx) => !visited.has(idx));
      throw new Error("Bus \"" + missing.id + "\" is disconnected from the slack bus.");
    }

    const tol = positiveNumber(opts.tolerance ?? 1e-6, "Convergence tolerance", 1e-2);
    if (tol < 1e-10) throw new Error("Convergence tolerance must be at least 1e-10 pu.");
    const maxIter = intInRange(opts.maxIter ?? 25, 1, MAX_LOADFLOW_ITER, "Maximum iterations");

    const pBuses = buses.filter(b => b.type !== "SLACK").map(b => b.index);
    const qBuses = buses.filter(b => b.type === "PQ").map(b => b.index);
    const numP = pBuses.length;
    const numQ = qBuses.length;
    const dim = numP + numQ;

    function calcPowers() {
      const P = new Array(n).fill(0);
      const Q = new Array(n).fill(0);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < n; k++) {
          const theta = buses[i].angle - buses[k].angle;
          const g = Y[i][k].re;
          const b = Y[i][k].im;
          const vProd = buses[i].vMag * buses[k].vMag;
          P[i] += vProd * (g * Math.cos(theta) + b * Math.sin(theta));
          Q[i] += vProd * (g * Math.sin(theta) - b * Math.cos(theta));
        }
      }
      return { P, Q };
    }

    let iter = 0;
    let maxMismatch = 0;
    let powers = calcPowers();
    const mismatchHistory = [];

    if (dim > 0) {
      while (true) {
        const mismatches = [];
        maxMismatch = 0;
        for (const i of pBuses) {
          const dp = buses[i].pSpec - powers.P[i];
          mismatches.push(dp);
          if (Math.abs(dp) > maxMismatch) maxMismatch = Math.abs(dp);
        }
        for (const i of qBuses) {
          const dq = buses[i].qSpec - powers.Q[i];
          mismatches.push(dq);
          if (Math.abs(dq) > maxMismatch) maxMismatch = Math.abs(dq);
        }
        mismatchHistory.push([iter, cleanZero(maxMismatch)]);
        if (maxMismatch <= tol) break;
        if (iter >= maxIter) {
          throw new Error("Newton-Raphson did not converge within " + maxIter + " iterations (max mismatch " + maxMismatch.toExponential(3) + " pu).");
        }

        const J = Array.from({ length: dim }, () => new Array(dim + 1).fill(0));
        for (let r = 0; r < numP; r++) {
          const i = pBuses[r];
          for (let col = 0; col < numP; col++) {
            const k = pBuses[col];
            if (i === k) {
              J[r][col] = -powers.Q[i] - Y[i][i].im * buses[i].vMag * buses[i].vMag;
            } else {
              const theta = buses[i].angle - buses[k].angle;
              J[r][col] = buses[i].vMag * buses[k].vMag * (Y[i][k].re * Math.sin(theta) - Y[i][k].im * Math.cos(theta));
            }
          }
          for (let col = 0; col < numQ; col++) {
            const k = qBuses[col];
            if (i === k) {
              J[r][numP + col] = powers.P[i] / buses[i].vMag + Y[i][i].re * buses[i].vMag;
            } else {
              const theta = buses[i].angle - buses[k].angle;
              J[r][numP + col] = buses[i].vMag * (Y[i][k].re * Math.cos(theta) + Y[i][k].im * Math.sin(theta));
            }
          }
          J[r][dim] = mismatches[r];
        }

        for (let r = 0; r < numQ; r++) {
          const i = qBuses[r];
          for (let col = 0; col < numP; col++) {
            const k = pBuses[col];
            if (i === k) {
              J[numP + r][col] = powers.P[i] - Y[i][i].re * buses[i].vMag * buses[i].vMag;
            } else {
              const theta = buses[i].angle - buses[k].angle;
              J[numP + r][col] = -buses[i].vMag * buses[k].vMag * (Y[i][k].re * Math.cos(theta) + Y[i][k].im * Math.sin(theta));
            }
          }
          for (let col = 0; col < numQ; col++) {
            const k = qBuses[col];
            if (i === k) {
              J[numP + r][numP + col] = powers.Q[i] / buses[i].vMag - Y[i][i].im * buses[i].vMag;
            } else {
              const theta = buses[i].angle - buses[k].angle;
              J[numP + r][numP + col] = buses[i].vMag * (Y[i][k].re * Math.sin(theta) - Y[i][k].im * Math.cos(theta));
            }
          }
          J[numP + r][dim] = mismatches[numP + r];
        }

        const step = solveRealLinear(J, "Load flow Jacobian is singular. Check slack bus, PV/PQ setup, and branch impedances.");
        for (let r = 0; r < numP; r++) buses[pBuses[r]].angle += step[r];
        for (let r = 0; r < numQ; r++) {
          const idx = qBuses[r];
          buses[idx].vMag += step[numP + r];
          if (!(buses[idx].vMag > 0.05) || buses[idx].vMag > 5) {
            throw new Error("Load flow diverged: bus \"" + buses[idx].id + "\" voltage moved out of range.");
          }
        }
        iter++;
        powers = calcPowers();
      }
    } else {
      mismatchHistory.push([0, 0]);
    }

    const vPhasors = buses.map(b => cPolar(b.vMag, b.angle / DEG));
    const branchFlows = branches.map(br => {
      const vi = vPhasors[br.fromIdx];
      const vj = vPhasors[br.toIdx];
      const iFromTo = cAdd(cMul(cSub(vi, vj), br.ySeries), cMul(vi, br.yShuntHalf));
      const iToFrom = cAdd(cMul(cSub(vj, vi), br.ySeries), cMul(vj, br.yShuntHalf));
      const sFromTo = cMul(vi, cConj(iFromTo));
      const sToFrom = cMul(vj, cConj(iToFrom));
      const sLoss = cAdd(sFromTo, sToFrom);
      return {
        from: br.from,
        to: br.to,
        pFromTo: sFromTo.re,
        qFromTo: sFromTo.im,
        pToFrom: sToFrom.re,
        qToFrom: sToFrom.im,
        pLoss: sLoss.re,
        qLoss: sLoss.im
      };
    });

    const totalLoss = branchFlows.reduce(
      (acc, br) => ({ p: cleanZero(acc.p + br.pLoss), q: cleanZero(acc.q + br.qLoss) }),
      { p: 0, q: 0 }
    );

    return {
      converged: true,
      iterations: iter,
      maxMismatch: cleanZero(maxMismatch),
      mismatchHistory,
      buses: buses.map((b, i) => ({
        id: b.id,
        type: b.type,
        vMag: cleanZero(b.vMag),
        angleDeg: cleanZero(b.angle / DEG),
        pCalc: cleanZero(powers.P[i]),
        qCalc: cleanZero(powers.Q[i])
      })),
      branches: branchFlows,
      totalLoss
    };
  }

  window.PowerTools = Object.freeze({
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
  });
})();
