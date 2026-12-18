/* Offline models for Electromagnetics, Transmission Lines, Antennas, and Semiconductors. */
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

  const Q_E = 1.602176634e-19;
  const K_B = 1.380649e-23;
  const TEMP_K = 300;
  const VT_300 = (K_B * TEMP_K) / Q_E;
  const EPS0_M = 8.8541878128e-12;
  const EPS0_CM = 8.8541878128e-14;
  const MU0 = 4 * Math.PI * 1e-7;
  const KE_COULOMB = 1 / (4 * Math.PI * EPS0_M);
  const K_AMPERE = MU0 / (2 * Math.PI);

  const MATERIALS_300K = {
    si: { code: "Si", name: "Silicon (Si)", eg: 1.12, ni: 1.5e10, nc: 2.8e19, nv: 1.04e19, epsR: 11.7 },
    ge: { code: "Ge", name: "Germanium (Ge)", eg: 0.66, ni: 2.4e13, nc: 1.04e19, nv: 6.0e18, epsR: 16.0 },
    gaas: { code: "GaAs", name: "Gallium Arsenide (GaAs)", eg: 1.42, ni: 1.8e6, nc: 4.7e17, nv: 7.0e18, epsR: 12.9 }
  };

  const MAX_FIELD_SOURCES = 12;
  const MAX_ULA_ELEMENTS = 64;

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

  function positiveNumber(value, label, max = 1e25) {
    const num = parseNumber(value, label);
    if (!(num > 0) || !Number.isFinite(1 / num) || num > max) {
      throw new Error(label + " must be greater than zero" + (max < 1e25 ? " and at most " + max : "") + ".");
    }
    return num;
  }

  function nonnegativeNumber(value, label, max = 1e25) {
    const num = parseNumber(value, label);
    if (num < 0 || num > max) {
      throw new Error(label + " must be zero or positive" + (max < 1e25 ? " and at most " + max : "") + ".");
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

  const c = (re, im = 0) => ({ re: cleanZero(re), im: cleanZero(im) });
  const cAdd = (a, b) => c(a.re + b.re, a.im + b.im);
  const cSub = (a, b) => c(a.re - b.re, a.im - b.im);
  const cMul = (a, b) => c(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re);
  const cScale = (a, s) => c(a.re * s, a.im * s);
  const cAbs = a => Math.hypot(a.re, a.im);

  function cDiv(a, b, label = "Complex divisor") {
    const denom = b.re * b.re + b.im * b.im;
    if (!(denom > 0) || !Number.isFinite(denom)) {
      throw new Error(label + " cannot be zero.");
    }
    return c((a.re * b.re + a.im * b.im) / denom, (a.im * b.re - a.re * b.im) / denom);
  }

  function toPhasor(z) {
    const mag = cAbs(z);
    return {
      re: z.re,
      im: z.im,
      mag,
      deg: mag < 1e-15 ? 0 : cleanZero(Math.atan2(z.im, z.re) * 180 / Math.PI)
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
      const rad = deg * Math.PI / 180;
      return c(mag * Math.cos(rad), mag * Math.sin(rad));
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

  function wrapMod(value, period) {
    return ((value % period) + period) % period;
  }

  function getMaterial(code) {
    const key = String(code ?? "Si").trim().toLowerCase();
    const mat = MATERIALS_300K[key];
    if (!mat) throw new Error("Choose a supported semiconductor material (Si, Ge, or GaAs).");
    return mat;
  }

  // ── 1. Smith Chart & Impedance Matching ──

  function smithChartGeometry(gammaMag) {
    const steps = 72;
    const unitCircle = [];
    const swrCircle = [];
    for (let i = 0; i <= steps; i++) {
      const th = (2 * Math.PI * i) / steps;
      unitCircle.push([Math.cos(th), Math.sin(th)]);
      swrCircle.push([gammaMag * Math.cos(th), gammaMag * Math.sin(th)]);
    }
    const r1Circle = [];
    for (let i = 0; i <= steps; i++) {
      const th = (2 * Math.PI * i) / steps;
      r1Circle.push([0.5 + 0.5 * Math.cos(th), 0.5 * Math.sin(th)]);
    }
    const xArc = sign => {
      const pts = [];
      for (let i = 0; i <= 48; i++) {
        const r = Math.pow(i / 48, 2) * 30;
        const g = cDiv(c(r - 1, sign), c(r + 1, sign));
        pts.push([g.re, g.im]);
      }
      pts.push([1, 0]);
      return pts;
    };
    return {
      unitCircle,
      r1Circle,
      xPosArc: xArc(1),
      xNegArc: xArc(-1),
      swrCircle
    };
  }

  function smithChart(params = {}) {
    const z0 = positiveNumber(params.z0 ?? "50", "Characteristic impedance Z0");
    const zl = parseComplex(params.zl ?? "100 + j50", "Load impedance ZL");
    if (zl.re < 0) {
      throw new Error("Load resistance R_L must be zero or positive for a passive Smith chart.");
    }
    const distanceLambda = nonnegativeNumber(params.distanceLambda ?? "0.125", "Distance toward generator (d / lambda)", 100);
    const stubType = String(params.stubType ?? "shunt").trim().toLowerCase();
    if (stubType !== "shunt" && stubType !== "series") {
      throw new Error("Stub type must be shunt or series.");
    }
    const stubTermination = String(params.stubTermination ?? "short").trim().toLowerCase();
    if (stubTermination !== "short" && stubTermination !== "open") {
      throw new Error("Stub termination must be short or open.");
    }

    const zNorm = cDiv(zl, c(z0, 0), "Characteristic impedance");
    const yNorm = cAbs(zNorm) > 1e-15 ? cDiv(c(1, 0), zNorm) : null;
    const gammaL = toPhasor(cDiv(cSub(zNorm, c(1, 0)), cAdd(zNorm, c(1, 0))));
    const gammaMag = gammaL.mag;

    const vswr = gammaMag >= 1 - 1e-12 ? null : (1 + gammaMag) / (1 - gammaMag);
    const returnLossDb = gammaMag <= 1e-15 ? null : -20 * Math.log10(gammaMag);
    const mismatchLossDb = gammaMag >= 1 - 1e-12 ? null : -10 * Math.log10(1 - gammaMag * gammaMag);

    const twoBetaD = 4 * Math.PI * distanceLambda;
    const rot = c(Math.cos(-twoBetaD), Math.sin(-twoBetaD));
    const gammaIn = toPhasor(cMul(gammaL, rot));
    const denomIn = cSub(c(1, 0), gammaIn);
    const zInNorm = cAbs(denomIn) < 1e-12 ? null : cDiv(cAdd(c(1, 0), gammaIn), denomIn);
    const zIn = zInNorm ? cScale(zInNorm, z0) : null;

    const thetaRad = Math.atan2(gammaL.im, gammaL.re);
    const dVmaxLambda = gammaMag < 1e-15 ? 0 : wrapMod(thetaRad, 2 * Math.PI) / (4 * Math.PI);
    const dVminLambda = gammaMag < 1e-15 ? 0 : wrapMod(thetaRad - Math.PI, 2 * Math.PI) / (4 * Math.PI);

    let qwMatch = null;
    if (zl.re > 0 && vswr !== null) {
      if (Math.abs(zNorm.im) < 1e-9) {
        qwMatch = {
          direct: true,
          dToMatchLambda: 0,
          rReal: zl.re,
          zQuarterWave: Math.sqrt(z0 * zl.re),
          dVminLambda,
          rMin: z0 / vswr,
          zQwMin: Math.sqrt(z0 * (z0 / vswr)),
          dVmaxLambda,
          rMax: z0 * vswr,
          zQwMax: Math.sqrt(z0 * (z0 * vswr))
        };
      } else {
        const rMin = z0 / vswr;
        const rMax = z0 * vswr;
        const zQwMin = Math.sqrt(z0 * rMin);
        const zQwMax = Math.sqrt(z0 * rMax);
        const pickMin = dVminLambda <= dVmaxLambda;
        qwMatch = {
          direct: false,
          dToMatchLambda: pickMin ? dVminLambda : dVmaxLambda,
          rReal: pickMin ? rMin : rMax,
          zQuarterWave: pickMin ? zQwMin : zQwMax,
          dVminLambda,
          rMin,
          zQwMin,
          dVmaxLambda,
          rMax,
          zQwMax
        };
      }
    }

    const stubSolutions = [];
    if (zl.re > 0 && yNorm) {
      const u = stubType === "shunt" ? zNorm.re : yNorm.re;
      const v = stubType === "shunt" ? zNorm.im : yNorm.im;
      let tRoots;
      if (Math.abs(u - 1) < 1e-12) {
        tRoots = [-v / 2, Infinity];
      } else {
        const disc = Math.sqrt(u * ((u - 1) * (u - 1) + v * v));
        tRoots = [(v + disc) / (u - 1), (v - disc) / (u - 1)];
      }
      const usesCot = (stubType === "shunt" && stubTermination === "short") ||
                      (stubType === "series" && stubTermination === "open");
      for (const t of tRoots) {
        let dLam;
        let lineImag;
        if (!Number.isFinite(t)) {
          dLam = 0.25;
          lineImag = v;
        } else {
          let betaD = Math.atan(t);
          if (betaD < 0) betaD += Math.PI;
          dLam = wrapMod(betaD, Math.PI) / (2 * Math.PI);
          lineImag = (u * u * t - (1 - v * t) * (v + t)) / (u * u + (v + t) * (v + t));
        }
        const need = -lineImag;
        let betaL;
        if (usesCot) {
          betaL = Math.abs(need) < 1e-15 ? Math.PI / 2 : Math.atan(-1 / need);
        } else {
          betaL = Math.atan(need);
        }
        if (betaL < 0) betaL += Math.PI;
        const lLam = wrapMod(betaL, Math.PI) / (2 * Math.PI);
        stubSolutions.push({
          dLambda: cleanZero(dLam),
          lLambda: cleanZero(lLam),
          normImagAtStub: cleanZero(lineImag),
          stubImag: cleanZero(need)
        });
      }
      stubSolutions.sort((a, b) => a.dLambda - b.dLambda);
      stubSolutions.forEach((sol, idx) => { sol.index = idx + 1; });
    }

    return {
      z0,
      zl,
      zNorm,
      yNorm,
      gammaL,
      vswr,
      returnLossDb,
      mismatchLossDb,
      distanceLambda,
      gammaIn,
      zInNorm,
      zIn,
      dVmaxLambda,
      dVminLambda,
      qwMatch,
      stubType,
      stubTermination,
      stubSolutions,
      geometry: smithChartGeometry(gammaMag)
    };
  }

  // ── 2. Point Charge / Line Current 2D Field Map ──

  function parseFieldSources(sourceText, mode) {
    const rows = String(sourceText ?? "").split(/\r?\n/)
      .map((line, idx) => ({ text: line.replace(/#.*/, "").trim(), line: idx + 1 }))
      .filter(r => r.text);
    if (!rows.length) {
      throw new Error("Enter at least one " + (mode === "charge" ? "point charge" : "line current") + ".");
    }
    if (rows.length > MAX_FIELD_SOURCES) {
      throw new Error("Use up to " + MAX_FIELD_SOURCES + " sources.");
    }
    return rows.map(({ text, line }) => {
      const tokens = text.split(/[\s,;]+/).filter(Boolean);
      if (tokens.length !== 3) {
        throw new Error("Line " + line + " needs: x(m) y(m) " + (mode === "charge" ? "Q(C)" : "I(A)") + ".");
      }
      const x = rangeNumber(tokens[0], -100, 100, "Line " + line + " x coordinate");
      const y = rangeNumber(tokens[1], -100, 100, "Line " + line + " y coordinate");
      const value = parseNumber(tokens[2], "Line " + line + (mode === "charge" ? " charge Q" : " current I"));
      return { x, y, value };
    });
  }

  function evaluateFieldAt(x, y, sources, mode) {
    let fx = 0;
    let fy = 0;
    let scalar = 0;
    for (const s of sources) {
      const dx = x - s.x;
      const dy = y - s.y;
      const r2 = dx * dx + dy * dy;
      const r = Math.sqrt(r2);
      if (r < 1e-9) return null;
      if (mode === "charge") {
        const kq = KE_COULOMB * s.value;
        const invR3 = 1 / (r2 * r);
        fx += kq * dx * invR3;
        fy += kq * dy * invR3;
        scalar += kq / r;
      } else {
        const kI = K_AMPERE * s.value;
        fx += kI * (-dy / r2);
        fy += kI * (dx / r2);
        scalar += -kI * Math.log(r);
      }
    }
    const mag = Math.hypot(fx, fy);
    return {
      fx: cleanZero(fx),
      fy: cleanZero(fy),
      mag,
      angleDeg: mag === 0 ? 0 : cleanZero(Math.atan2(fy, fx) * 180 / Math.PI),
      scalar: cleanZero(scalar)
    };
  }

  function fieldMap(params = {}) {
    const mode = String(params.mode ?? "charge").trim().toLowerCase();
    if (mode !== "charge" && mode !== "current") {
      throw new Error("Field mode must be charge or current.");
    }
    const sources = parseFieldSources(params.sources, mode);
    const probeX = rangeNumber(params.probeX ?? "0", -100, 100, "Probe x");
    const probeY = rangeNumber(params.probeY ?? "0.5", -100, 100, "Probe y");
    const span = positiveNumber(params.span ?? "2", "Plot half-span (m)", 100);
    const gridN = intInRange(params.gridN ?? "11", 5, 21, "Grid resolution");

    const probeEval = evaluateFieldAt(probeX, probeY, sources, mode);
    if (!probeEval) {
      throw new Error("Probe point coincides with a source location. Move the probe away from the source.");
    }

    const grid = [];
    const singRadius = 0.04 * span;
    for (let iy = 0; iy < gridN; iy++) {
      const y = -span + (2 * span * iy) / (gridN - 1);
      for (let ix = 0; ix < gridN; ix++) {
        const x = -span + (2 * span * ix) / (gridN - 1);
        let tooClose = false;
        for (const s of sources) {
          if (Math.hypot(x - s.x, y - s.y) < singRadius) {
            tooClose = true;
            break;
          }
        }
        if (tooClose) continue;
        const val = evaluateFieldAt(x, y, sources, mode);
        if (val && Number.isFinite(val.mag)) {
          grid.push({ x, y, vx: val.fx, vy: val.fy, mag: val.mag, scalar: val.scalar });
        }
      }
    }

    const probe = mode === "charge"
      ? {
          x: probeX,
          y: probeY,
          ex: probeEval.fx,
          ey: probeEval.fy,
          eMag: probeEval.mag,
          angleDeg: probeEval.angleDeg,
          potential: probeEval.scalar
        }
      : {
          x: probeX,
          y: probeY,
          bx: probeEval.fx,
          by: probeEval.fy,
          bMag: probeEval.mag,
          hx: probeEval.fx / MU0,
          hy: probeEval.fy / MU0,
          hMag: probeEval.mag / MU0,
          angleDeg: probeEval.angleDeg,
          az: probeEval.scalar
        };

    return {
      mode,
      sources,
      probe,
      span,
      gridN,
      grid
    };
  }

  // ── 3. Antenna Radiation Pattern (Dipole & ULA) ──

  function simpsonIntegrate(fn, a, b, subdivisions) {
    const h = (b - a) / subdivisions;
    let sum = fn(a) + fn(b);
    for (let i = 1; i < subdivisions; i++) {
      sum += (i % 2 ? 4 : 2) * fn(a + i * h);
    }
    return (sum * h) / 3;
  }

  function computeBeamMetrics(samples) {
    let peakIdx = 0;
    for (let i = 1; i < samples.length; i++) {
      if (samples[i].norm > samples[peakIdx].norm) peakIdx = i;
    }
    const peakAngleDeg = samples[peakIdx].deg;
    const threshold = Math.SQRT1_2;

    let leftDeg = null;
    for (let i = peakIdx; i > 0; i--) {
      if (samples[i].norm >= threshold && samples[i - 1].norm < threshold) {
        const frac = (threshold - samples[i - 1].norm) / (samples[i].norm - samples[i - 1].norm);
        leftDeg = samples[i - 1].deg + frac * (samples[i].deg - samples[i - 1].deg);
        break;
      }
    }

    let rightDeg = null;
    for (let i = peakIdx; i < samples.length - 1; i++) {
      if (samples[i].norm >= threshold && samples[i + 1].norm < threshold) {
        const frac = (threshold - samples[i + 1].norm) / (samples[i].norm - samples[i + 1].norm);
        rightDeg = samples[i + 1].deg - frac * (samples[i + 1].deg - samples[i].deg);
        break;
      }
    }

    let hpbwDeg = null;
    if (leftDeg !== null && rightDeg !== null) {
      hpbwDeg = rightDeg - leftDeg;
    } else if (peakAngleDeg <= 1 && rightDeg !== null) {
      hpbwDeg = 2 * rightDeg;
    } else if (peakAngleDeg >= 179 && leftDeg !== null) {
      hpbwDeg = 2 * (180 - leftDeg);
    }

    let leftNullIdx = 0;
    for (let i = peakIdx - 1; i >= 1; i--) {
      if (samples[i].norm <= samples[i - 1].norm && samples[i].norm <= samples[i + 1].norm && samples[i].norm < 0.05) {
        leftNullIdx = i;
        break;
      }
    }
    let rightNullIdx = samples.length - 1;
    for (let i = peakIdx + 1; i <= samples.length - 2; i++) {
      if (samples[i].norm <= samples[i - 1].norm && samples[i].norm <= samples[i + 1].norm && samples[i].norm < 0.05) {
        rightNullIdx = i;
        break;
      }
    }

    let maxSll = 0;
    for (let i = 1; i < samples.length - 1; i++) {
      if (i >= leftNullIdx && i <= rightNullIdx) continue;
      if (samples[i].norm >= samples[i - 1].norm && samples[i].norm >= samples[i + 1].norm) {
        if (samples[i].norm > maxSll) maxSll = samples[i].norm;
      }
    }
    if (leftNullIdx === 0 && peakIdx > 0 && samples[0].norm > samples[1].norm && samples[0].norm > maxSll) {
      // ignore boundary if inside main lobe
    }
    const sidelobeLevelDb = maxSll > 1e-6 ? 20 * Math.log10(maxSll) : null;
    const fnbwDeg = (leftNullIdx > 0 && rightNullIdx < samples.length - 1)
      ? samples[rightNullIdx].deg - samples[leftNullIdx].deg
      : null;

    return { peakAngleDeg, hpbwDeg, fnbwDeg, sidelobeLevelDb };
  }

  function antennaPattern(params = {}) {
    const mode = String(params.mode ?? "dipole").trim().toLowerCase();
    if (mode !== "dipole" && mode !== "ula") {
      throw new Error("Choose antenna mode dipole or ula.");
    }

    if (mode === "dipole") {
      const lengthLambda = rangeNumber(params.lengthLambda ?? "0.5", 0.001, 5, "Dipole length (L / lambda)");
      const kL2 = Math.PI * lengthLambda;
      const rawPattern = theta => {
        const s = Math.sin(theta);
        if (Math.abs(s) < 1e-9) return 0;
        return Math.abs((Math.cos(kL2 * Math.cos(theta)) - Math.cos(kL2)) / s);
      };

      const rawSamples = [];
      let peak = 0;
      for (let idx = 0; idx <= 360; idx++) {
        const deg = idx * 0.5;
        const th = deg * Math.PI / 180;
        const r = rawPattern(th);
        if (r > peak) peak = r;
        rawSamples.push({ deg, th, r });
      }
      if (!(peak > 0)) throw new Error("Dipole radiation pattern is identically zero.");

      const samples = rawSamples.map(pt => {
        const norm = pt.r / peak;
        const db = norm > 1e-6 ? 20 * Math.log10(norm) : -120;
        return { deg: pt.deg, norm, db };
      });

      const integralNorm = simpsonIntegrate(th => {
        const n = rawPattern(th) / peak;
        return n * n * Math.sin(th);
      }, 0, Math.PI, 720);
      const directivity = 2 / integralNorm;
      const directivityDbi = 10 * Math.log10(directivity);

      const integralRaw = simpsonIntegrate(th => {
        const r = rawPattern(th);
        return r * r * Math.sin(th);
      }, 0, Math.PI, 720);
      const rRadCurrentAntinode = 60 * integralRaw;
      const sinHalf = Math.sin(kL2);
      const rIn = Math.abs(sinHalf) > 1e-3 ? rRadCurrentAntinode / (sinHalf * sinHalf) : null;

      const beam = computeBeamMetrics(samples);
      const polarPoints = [];
      for (let d = 0; d <= 360; d++) {
        const mirrorDeg = d <= 180 ? d : 360 - d;
        const idx = Math.round(mirrorDeg * 2);
        polarPoints.push({ deg: d, norm: samples[idx].norm, db: samples[idx].db });
      }

      return {
        mode: "dipole",
        lengthLambda,
        directivity,
        directivityDbi,
        rRad: rRadCurrentAntinode,
        rIn,
        peakAngleDeg: beam.peakAngleDeg,
        hpbwDeg: beam.hpbwDeg,
        fnbwDeg: beam.fnbwDeg,
        sidelobeLevelDb: beam.sidelobeLevelDb,
        cartesianDbPoints: samples.map(s => [s.deg, Math.max(-40, s.db)]),
        polarPoints
      };
    }

    const elements = intInRange(params.elements ?? "8", 2, MAX_ULA_ELEMENTS, "Number of elements N");
    const spacingLambda = rangeNumber(params.spacingLambda ?? "0.5", 0.01, 10, "Element spacing (d / lambda)");
    const phaseDeg = rangeNumber(params.phaseDeg ?? "0", -360, 360, "Progressive phase shift beta (deg)");
    const betaRad = phaseDeg * Math.PI / 180;

    const afPattern = theta => {
      const psi = 2 * Math.PI * spacingLambda * Math.cos(theta) + betaRad;
      const denom = Math.sin(0.5 * psi);
      if (Math.abs(denom) < 1e-10) return 1;
      return Math.abs(Math.sin(0.5 * elements * psi) / (elements * denom));
    };

    const samples = [];
    for (let idx = 0; idx <= 360; idx++) {
      const deg = idx * 0.5;
      const th = deg * Math.PI / 180;
      const norm = afPattern(th);
      const db = norm > 1e-6 ? 20 * Math.log10(norm) : -120;
      samples.push({ deg, norm, db });
    }

    const integralAf = simpsonIntegrate(th => {
      const f = afPattern(th);
      return f * f * Math.sin(th);
    }, 0, Math.PI, 720);
    const directivity = 2 / integralAf;
    const directivityDbi = 10 * Math.log10(directivity);

    const beam = computeBeamMetrics(samples);
    const polarPoints = [];
    for (let d = 0; d <= 360; d++) {
      const mirrorDeg = d <= 180 ? d : 360 - d;
      const idx = Math.round(mirrorDeg * 2);
      polarPoints.push({ deg: d, norm: samples[idx].norm, db: samples[idx].db });
    }

    const visiblePsiSpan = 4 * Math.PI * spacingLambda;
    const psiMin = betaRad - 2 * Math.PI * spacingLambda;
    const psiMax = betaRad + 2 * Math.PI * spacingLambda;
    const kMin = Math.ceil(psiMin / (2 * Math.PI) - 1e-9);
    const kMax = Math.floor(psiMax / (2 * Math.PI) + 1e-9);
    const principalMaximaCount = Math.max(1, kMax - kMin + 1);

    return {
      mode: "ula",
      elements,
      spacingLambda,
      phaseDeg,
      directivity,
      directivityDbi,
      peakAngleDeg: beam.peakAngleDeg,
      hpbwDeg: beam.hpbwDeg,
      fnbwDeg: beam.fnbwDeg,
      sidelobeLevelDb: beam.sidelobeLevelDb,
      gratingLobes: principalMaximaCount > 1,
      principalMaximaCount,
      visiblePsiSpan,
      cartesianDbPoints: samples.map(s => [s.deg, Math.max(-40, s.db)]),
      polarPoints
    };
  }

  // ── 4. PN Junction (Built-in potential, depletion width, I-V) ──

  function pnJunction(params = {}) {
    const mat = getMaterial(params.material ?? "Si");
    const na = positiveNumber(params.na ?? "1e17", "Acceptor doping Na (cm^-3)", 1e22);
    const nd = positiveNumber(params.nd ?? "1e15", "Donor doping Nd (cm^-3)", 1e22);
    const va = rangeNumber(params.va ?? "-2", -100, 2, "Applied voltage Va (V)");
    const area = positiveNumber(params.area ?? "1e-4", "Junction area A (cm^2)", 100);
    const isat = positiveNumber(params.isat ?? "1p", "Saturation current Is (A)", 1);
    const n = rangeNumber(params.n ?? "1", 1, 5, "Ideality factor n");

    const ni2 = mat.ni * mat.ni;
    if (na * nd <= ni2) {
      throw new Error("Doping product Na * Nd must exceed ni^2 at 300 K so a pn junction barrier forms.");
    }

    const vbi = VT_300 * Math.log((na * nd) / ni2);
    const epsS = mat.epsR * EPS0_CM;

    let depletionValid = false;
    let wCm = null;
    let xpCm = null;
    let xnCm = null;
    let eMax = null;
    let cj = null;
    if (va < vbi) {
      depletionValid = true;
      wCm = Math.sqrt((2 * epsS / Q_E) * (1 / na + 1 / nd) * (vbi - va));
      xpCm = wCm * (nd / (na + nd));
      xnCm = wCm * (na / (na + nd));
      eMax = (2 * (vbi - va)) / wCm;
      cj = (epsS * area) / wCm;
    }

    const expArg = Math.min(va / (n * VT_300), 60);
    const current = isat * (Math.exp(expArg) - 1);
    const rd = (n * VT_300) / (isat * Math.exp(expArg));

    const vLow = Math.min(-2, va);
    const vHigh = Math.min(0.85, Math.max(0.75, va));
    const ivCurve = [];
    for (let i = 0; i <= 100; i++) {
      const v = vLow + ((vHigh - vLow) * i) / 100;
      const arg = Math.min(v / (n * VT_300), 40);
      const idMa = isat * (Math.exp(arg) - 1) * 1000;
      if (Math.abs(idMa) <= 1e6) ivCurve.push([v, idMa]);
    }

    return {
      material: mat.code,
      materialName: mat.name,
      temperatureK: TEMP_K,
      vt: VT_300,
      ni: mat.ni,
      epsR: mat.epsR,
      na,
      nd,
      va,
      area,
      isat,
      n,
      vbi,
      depletionValid,
      wCm,
      wUm: wCm === null ? null : wCm * 1e4,
      xpCm,
      xpUm: xpCm === null ? null : xpCm * 1e4,
      xnCm,
      xnUm: xnCm === null ? null : xnCm * 1e4,
      eMax,
      cj,
      cjPf: cj === null ? null : cj * 1e12,
      current,
      currentMa: current * 1000,
      rd,
      ivCurve
    };
  }

  // ── 5. Carrier Concentration & Fermi Level (Si, Ge, GaAs at 300 K) ──

  function semiconductor(params = {}) {
    const mat = getMaterial(params.material ?? "Si");
    const nd = nonnegativeNumber(params.nd ?? "1e16", "Donor concentration Nd (cm^-3)", 1e22);
    const na = nonnegativeNumber(params.na ?? "0", "Acceptor concentration Na (cm^-3)", 1e22);

    const ni = mat.ni;
    const net = nd - na;
    let n0;
    let p0;
    if (net >= 0) {
      n0 = 0.5 * (net + Math.hypot(net, 2 * ni));
      p0 = (ni * ni) / n0;
    } else {
      p0 = 0.5 * (-net + Math.hypot(net, 2 * ni));
      n0 = (ni * ni) / p0;
    }

    const type = Math.abs(net) < 0.01 * ni
      ? "Intrinsic"
      : (net > 0 ? "n-type" : "p-type");

    const efMinusEi = VT_300 * Math.log(n0 / ni);
    const ecMinusEf = VT_300 * Math.log(mat.nc / n0);
    const efMinusEv = VT_300 * Math.log(mat.nv / p0);
    const degenerate = n0 > 0.1 * mat.nc || p0 > 0.1 * mat.nv;

    const sweepN = [];
    const sweepP = [];
    for (let i = 0; i <= 60; i++) {
      const logDop = 10 + (9 * i) / 60;
      const dop = Math.pow(10, logDop);
      const nSweep = 0.5 * (dop + Math.hypot(dop, 2 * ni));
      const pSweep = 0.5 * (dop + Math.hypot(dop, 2 * ni));
      sweepN.push([logDop, VT_300 * Math.log(nSweep / ni)]);
      sweepP.push([logDop, -VT_300 * Math.log(pSweep / ni)]);
    }

    return {
      material: mat.code,
      materialName: mat.name,
      temperatureK: TEMP_K,
      kT: VT_300,
      eg: mat.eg,
      ni,
      nc: mat.nc,
      nv: mat.nv,
      epsR: mat.epsR,
      nd,
      na,
      netDoping: net,
      type,
      n0,
      p0,
      massActionProduct: n0 * p0,
      efMinusEi,
      ecMinusEf,
      efMinusEv,
      degenerate,
      sweepN,
      sweepP
    };
  }

  window.FieldTools = Object.freeze({
    smithChart,
    fieldMap,
    antennaPattern,
    pnJunction,
    semiconductor,
    MATERIALS_300K: Object.freeze(MATERIALS_300K)
  });
})();
