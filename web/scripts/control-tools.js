/* Offline models for Transfer Function and State-Space Control Systems analysis. */
(function () {
  "use strict";

  const MAX_DEGREE = 8;
  const MAX_IO = 4;
  const MAX_TEXT_LEN = 4000;
  const MAX_TOKENS = 20;

  const cleanZero = x => (Object.is(x, -0) || x === 0 ? 0 : x);

  function finiteNumber(value, label) {
    const text = String(value ?? "").trim();
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text)) {
      throw new Error(label + " must be a finite number.");
    }
    const num = Number(text);
    if (!Number.isFinite(num) || Math.abs(num) > 1e100) {
      throw new Error(label + " must be a finite number of magnitude at most 1e100.");
    }
    return cleanZero(num);
  }

  function polyTrim(coeffs) {
    const out = coeffs.map(cleanZero);
    while (out.length > 1 && out[0] === 0) out.shift();
    return out.length ? out : [0];
  }

  function parsePoly(source, label) {
    if (Array.isArray(source)) {
      if (!source.length) throw new Error(label + " cannot be empty.");
      if (source.length > MAX_TOKENS) throw new Error(label + " has too many coefficients.");
      return polyTrim(source.map((v, i) => finiteNumber(v, label + " coefficient " + (i + 1))));
    }
    const raw = String(source ?? "");
    if (raw.length > MAX_TEXT_LEN) throw new Error(label + " input is too long.");
    const tokens = raw.trim().split(/[\s,;]+/).filter(Boolean);
    if (!tokens.length) throw new Error(label + " cannot be empty.");
    if (tokens.length > MAX_TOKENS) {
      throw new Error(label + " can contain at most " + MAX_TOKENS + " values.");
    }
    return polyTrim(tokens.map((tok, i) => finiteNumber(tok, label + " coefficient " + (i + 1))));
  }

  function parseMatrix(source, label, maxRows, maxCols) {
    if (Array.isArray(source)) {
      if (!source.length || !Array.isArray(source[0])) throw new Error(label + " must be a non-empty 2D array.");
      if (source.length > maxRows) throw new Error(label + " can have at most " + maxRows + " rows.");
      const cols = source[0].length;
      if (!cols || cols > maxCols) throw new Error(label + " must have 1 to " + maxCols + " columns.");
      return source.map((row, r) => {
        if (!Array.isArray(row) || row.length !== cols) {
          throw new Error(label + " row " + (r + 1) + " has mismatched column count.");
        }
        return row.map((v, c) => finiteNumber(v, label + " entry (" + (r + 1) + ", " + (c + 1) + ")"));
      });
    }
    const raw = String(source ?? "");
    if (raw.length > MAX_TEXT_LEN) throw new Error(label + " input is too long.");
    const rowsText = raw.split(/\r?\n|;/).map(r => r.trim()).filter(Boolean);
    if (!rowsText.length) throw new Error(label + " cannot be empty.");
    if (rowsText.length > maxRows) {
      throw new Error(label + " can have at most " + maxRows + " rows.");
    }
    let expectedCols = 0;
    return rowsText.map((rowText, rowIdx) => {
      const tokens = rowText.split(/[\s,]+/).filter(Boolean);
      if (!tokens.length) throw new Error(label + " row " + (rowIdx + 1) + " is empty.");
      if (tokens.length > maxCols) {
        throw new Error(label + " can have at most " + maxCols + " columns.");
      }
      if (!expectedCols) expectedCols = tokens.length;
      else if (tokens.length !== expectedCols) {
        throw new Error(label + " row " + (rowIdx + 1) + " has " + tokens.length + " columns, expected " + expectedCols + ".");
      }
      return tokens.map((tok, colIdx) => finiteNumber(tok, label + " entry (" + (rowIdx + 1) + ", " + (colIdx + 1) + ")"));
    });
  }

  function polyAdd(a, b) {
    const n = Math.max(a.length, b.length);
    const out = new Array(n).fill(0);
    for (let i = 0; i < a.length; i++) out[n - a.length + i] += a[i];
    for (let i = 0; i < b.length; i++) out[n - b.length + i] += b[i];
    return polyTrim(out);
  }

  function polyMul(a, b) {
    const out = new Array(a.length + b.length - 1).fill(0);
    for (let i = 0; i < a.length; i++) {
      for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
    }
    return polyTrim(out);
  }

  function polyEvalReal(p, x) {
    let acc = 0;
    for (let i = 0; i < p.length; i++) acc = acc * x + p[i];
    return cleanZero(acc);
  }

  function polyEvalComplex(p, re, im) {
    let accRe = 0, accIm = 0;
    for (let i = 0; i < p.length; i++) {
      const nextRe = accRe * re - accIm * im + p[i];
      const nextIm = accRe * im + accIm * re;
      accRe = nextRe;
      accIm = nextIm;
    }
    return { re: accRe, im: accIm };
  }

  function formatPoly(coeffs) {
    const p = polyTrim(coeffs);
    const deg = p.length - 1;
    if (p.length === 1 && p[0] === 0) return "0";
    const parts = [];
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (Math.abs(c) === 0) continue;
      const power = deg - i;
      const absC = Math.abs(c);
      const numText = String(Number(absC.toPrecision(6)));
      const coeffText = power > 0 && numText === "1" ? "" : numText;
      const varText = power === 0 ? "" : power === 1 ? "s" : "s^" + power;
      const term = coeffText + varText;
      if (!parts.length) {
        parts.push((c < 0 ? "-" : "") + term);
      } else {
        parts.push((c < 0 ? " - " : " + ") + term);
      }
    }
    return parts.join("") || "0";
  }

  // ── Matrix algebra, eigenvalues (balanced Hessenberg + Francis QR), and expm ──

  function matZeros(rows, cols) {
    return Array.from({ length: rows }, () => new Array(cols).fill(0));
  }

  function matEye(n) {
    const out = matZeros(n, n);
    for (let i = 0; i < n; i++) out[i][i] = 1;
    return out;
  }

  function matMul(a, b) {
    const r = a.length, inner = a[0].length, c = b[0].length;
    const out = matZeros(r, c);
    for (let i = 0; i < r; i++) {
      for (let k = 0; k < inner; k++) {
        const aik = a[i][k];
        if (aik === 0) continue;
        for (let j = 0; j < c; j++) out[i][j] += aik * b[k][j];
      }
    }
    return out;
  }

  function matSolveMatrix(a, rhs) {
    const n = a.length, m = rhs[0].length;
    const aug = a.map((row, i) => [...row, ...rhs[i]]);
    for (let i = 0; i < n; i++) {
      let pivot = i;
      for (let r = i + 1; r < n; r++) {
        if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
      }
      if (Math.abs(aug[pivot][i]) < 1e-14) {
        throw new Error("Matrix exponential solver encountered a singular Padé denominator.");
      }
      [aug[i], aug[pivot]] = [aug[pivot], aug[i]];
      const p = aug[i][i];
      for (let c = i; c < n + m; c++) aug[i][c] /= p;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const factor = aug[r][i];
        if (factor === 0) continue;
        for (let c = i; c < n + m; c++) aug[r][c] -= factor * aug[i][c];
      }
    }
    return aug.map(row => row.slice(n));
  }

  function matExpm(matrix) {
    const n = matrix.length;
    let normInf = 0;
    for (let i = 0; i < n; i++) {
      let rowSum = 0;
      for (let j = 0; j < n; j++) rowSum += Math.abs(matrix[i][j]);
      if (rowSum > normInf) normInf = rowSum;
    }
    if (!Number.isFinite(normInf)) throw new Error("System matrix values are outside the supported range.");
    if (normInf === 0) return matEye(n);

    const s = Math.max(0, Math.ceil(Math.log2(normInf / 0.5)));
    if (s > 40) throw new Error("System time constants exceed the supported exponential range.");
    const scale = 2 ** (-s);
    const x = matrix.map(row => row.map(v => v * scale));
    const eye = matEye(n);
    const x2 = matMul(x, x);
    const x4 = matMul(x2, x2);
    const x6 = matMul(x2, x4);

    // Padé [6/6] approximant coefficients.
    const c0 = 1, c1 = 0.5, c2 = 5 / 44, c3 = 1 / 66, c4 = 1 / 792, c5 = 1 / 15840, c6 = 1 / 665280;
    const uInner = matZeros(n, n);
    const v = matZeros(n, n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        uInner[i][j] = c1 * eye[i][j] + c3 * x2[i][j] + c5 * x4[i][j];
        v[i][j] = c0 * eye[i][j] + c2 * x2[i][j] + c4 * x4[i][j] + c6 * x6[i][j];
      }
    }
    const u = matMul(x, uInner);
    const left = matZeros(n, n);
    const right = matZeros(n, n);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        left[i][j] = v[i][j] - u[i][j];
        right[i][j] = v[i][j] + u[i][j];
      }
    }
    let result = matSolveMatrix(left, right);
    for (let k = 0; k < s; k++) result = matMul(result, result);
    return result;
  }

  function quadRoots2x2(a, b, c, d) {
    const halfTr = (a + d) / 2;
    const disc = ((a - d) * (a - d)) / 4 + b * c;
    if (disc >= 0) {
      const s = Math.sqrt(disc);
      return [
        { re: cleanZero(halfTr + s), im: 0 },
        { re: cleanZero(halfTr - s), im: 0 }
      ];
    }
    const s = Math.sqrt(-disc);
    return [
      { re: cleanZero(halfTr), im: cleanZero(s) },
      { re: cleanZero(halfTr), im: cleanZero(-s) }
    ];
  }

  function matrixEigenvalues(a) {
    const n = a.length;
    if (n === 1) return [{ re: cleanZero(a[0][0]), im: 0 }];
    if (n === 2) {
      return quadRoots2x2(a[0][0], a[0][1], a[1][0], a[1][1])
        .sort((u, v) => v.re - u.re || v.im - u.im);
    }

    let scale = 0;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) scale = Math.max(scale, Math.abs(a[i][j]));
    }
    if (scale === 0) return Array.from({ length: n }, () => ({ re: 0, im: 0 }));

    const h = a.map(row => row.map(v => v / scale));

    // Parlett-Reinsch diagonal similarity balancing using powers of 2.
    const radix = 2, sqrdx = 4;
    let balanced = false;
    for (let pass = 0; pass < 16 && !balanced; pass++) {
      balanced = true;
      for (let i = 0; i < n; i++) {
        let c = 0, r = 0;
        for (let j = 0; j < n; j++) {
          if (j === i) continue;
          c += Math.abs(h[j][i]);
          r += Math.abs(h[i][j]);
        }
        if (c === 0 || r === 0) continue;
        let g = r / radix, f = 1;
        const s = c + r;
        while (c < g) { f *= radix; c *= sqrdx; }
        g = r * radix;
        while (c > g) { f /= radix; c /= sqrdx; }
        if ((c + r) / f < 0.95 * s) {
          balanced = false;
          const invF = 1 / f;
          for (let j = 0; j < n; j++) h[i][j] *= invF;
          for (let j = 0; j < n; j++) h[j][i] *= f;
        }
      }
    }

    // Householder reduction to upper Hessenberg form.
    for (let k = 0; k < n - 2; k++) {
      const m = n - k - 1;
      let sumSq = 0;
      for (let i = k + 1; i < n; i++) sumSq += h[i][k] * h[i][k];
      const sigma = Math.sqrt(sumSq);
      if (sigma === 0) continue;
      const v0 = h[k + 1][k] + (h[k + 1][k] >= 0 ? sigma : -sigma);
      const u = new Array(m);
      u[0] = 1;
      let uSq = 1;
      for (let j = 1; j < m; j++) {
        u[j] = h[k + 1 + j][k] / v0;
        uSq += u[j] * u[j];
      }
      const beta = 2 / uSq;
      for (let col = k; col < n; col++) {
        let dot = 0;
        for (let j = 0; j < m; j++) dot += u[j] * h[k + 1 + j][col];
        for (let j = 0; j < m; j++) h[k + 1 + j][col] -= beta * dot * u[j];
      }
      for (let row = 0; row < n; row++) {
        let dot = 0;
        for (let j = 0; j < m; j++) dot += h[row][k + 1 + j] * u[j];
        for (let j = 0; j < m; j++) h[row][k + 1 + j] -= beta * dot * u[j];
      }
      for (let i = k + 2; i < n; i++) h[i][k] = 0;
    }

    // Francis implicit double-shift QR iteration.
    const rawRoots = [];
    let hi = n - 1, iter = 0;
    while (hi >= 0) {
      if (hi === 0) {
        rawRoots.push({ re: h[0][0], im: 0 });
        hi--;
        continue;
      }
      let lo = hi;
      while (lo > 0) {
        const tst = Math.abs(h[lo - 1][lo - 1]) + Math.abs(h[lo][lo]);
        if (Math.abs(h[lo][lo - 1]) <= 1e-14 * (tst || 1)) {
          h[lo][lo - 1] = 0;
          break;
        }
        lo--;
      }
      if (lo === hi) {
        rawRoots.push({ re: h[hi][hi], im: 0 });
        hi--;
        iter = 0;
        continue;
      }
      if (lo === hi - 1) {
        rawRoots.push(...quadRoots2x2(h[hi - 1][hi - 1], h[hi - 1][hi], h[hi][hi - 1], h[hi][hi]));
        hi -= 2;
        iter = 0;
        continue;
      }

      iter++;
      if (iter > 400) throw new Error("Eigenvalue solver did not converge for this system.");

      let tr, det;
      if (iter % 10 === 0) {
        const s = Math.abs(h[hi][hi - 1]) + Math.abs(h[hi - 1][hi - 2]);
        const p = 0.75 * s + h[hi][hi];
        tr = 2 * p;
        det = p * p + 0.4375 * s * s;
      } else {
        const aa = h[hi - 1][hi - 1], bb = h[hi - 1][hi];
        const cc = h[hi][hi - 1], dd = h[hi][hi];
        tr = aa + dd;
        det = aa * dd - bb * cc;
      }

      let x = h[lo][lo] * h[lo][lo] + h[lo][lo + 1] * h[lo + 1][lo] - tr * h[lo][lo] + det;
      let y = h[lo + 1][lo] * (h[lo][lo] + h[lo + 1][lo + 1] - tr);
      let z = h[lo + 1][lo] * h[lo + 2][lo + 1];

      for (let k = lo; k < hi; k++) {
        const r = Math.min(3, hi - k + 1);
        const vec = r === 3 ? [x, y, z] : [x, y];
        const norm = Math.hypot(...vec);
        if (norm > 0) {
          const v0 = vec[0] + (vec[0] >= 0 ? norm : -norm);
          const u = vec.map((val, idx) => (idx === 0 ? 1 : val / v0));
          const beta = 2 / u.reduce((sum, val) => sum + val * val, 0);
          const colStart = Math.max(lo, k - 1);
          for (let col = colStart; col <= hi; col++) {
            let dot = 0;
            for (let j = 0; j < r; j++) dot += u[j] * h[k + j][col];
            for (let j = 0; j < r; j++) h[k + j][col] -= beta * dot * u[j];
          }
          const rowEnd = Math.min(hi, k + r);
          for (let row = lo; row <= rowEnd; row++) {
            let dot = 0;
            for (let j = 0; j < r; j++) dot += h[row][k + j] * u[j];
            for (let j = 0; j < r; j++) h[row][k + j] -= beta * dot * u[j];
          }
        }
        if (k > lo) {
          h[k + 1][k - 1] = 0;
          if (r === 3) h[k + 2][k - 1] = 0;
        }
        if (k + 1 < hi) {
          x = h[k + 1][k];
          y = h[k + 2][k];
          z = k + 3 <= hi ? h[k + 3][k] : 0;
        }
      }
    }

    return rawRoots
      .map(({ re, im }) => {
        const reVal = cleanZero(re * scale);
        const imVal = im * scale;
        return {
          re: reVal,
          im: Math.abs(imVal) <= 1e-12 * Math.max(1, Math.abs(reVal)) ? 0 : cleanZero(imVal)
        };
      })
      .sort((u, v) => v.re - u.re || v.im - u.im);
  }

  function aberthRoots(monic) {
    const m = monic.length - 1;
    const cm = monic[m];
    const gamma = cm !== 0 ? Math.abs(cm) ** (1 / m) : 1;
    const scaled = monic.map((c, idx) => c / (gamma ** idx));

    const mu = -scaled[1] / m;
    let maxTerm = 1;
    for (let k = 1; k <= m; k++) {
      const term = Math.abs(scaled[k]) ** (1 / k);
      if (term > maxTerm) maxTerm = term;
    }
    const radius = Math.max(1, 2 * maxTerm);
    const z = Array.from({ length: m }, (_, j) => {
      const angle = (2 * Math.PI * j) / m + 0.13 + 0.07 * j;
      return { re: mu + radius * Math.cos(angle), im: radius * Math.sin(angle) };
    });

    let converged = false;
    for (let iter = 0; iter < 300; iter++) {
      let maxStep = 0;
      for (let j = 0; j < m; j++) {
        const zr = z[j].re, zi = z[j].im;
        let pRe = scaled[0], pIm = 0;
        let dRe = 0, dIm = 0;
        for (let i = 1; i <= m; i++) {
          const ndr = dRe * zr - dIm * zi + pRe;
          const ndi = dRe * zi + dIm * zr + pIm;
          dRe = ndr; dIm = ndi;
          const npr = pRe * zr - pIm * zi + scaled[i];
          const npi = pRe * zi + pIm * zr;
          pRe = npr; pIm = npi;
        }
        const zMag = Math.hypot(zr, zi);
        let pBound = 0;
        for (let i = 0; i <= m; i++) pBound = pBound * zMag + Math.abs(scaled[i]);
        if (Math.hypot(pRe, pIm) <= 1e-15 * Math.max(1, pBound)) continue;

        const dMag2 = dRe * dRe + dIm * dIm;
        if (dMag2 === 0 || !Number.isFinite(dMag2)) {
          z[j].re += 1e-5;
          z[j].im += 1e-5;
          maxStep = 1;
          continue;
        }
        const wRe = (pRe * dRe + pIm * dIm) / dMag2;
        const wIm = (pIm * dRe - pRe * dIm) / dMag2;

        let sRe = 0, sIm = 0;
        for (let l = 0; l < m; l++) {
          if (l === j) continue;
          const dx = zr - z[l].re, dy = zi - z[l].im;
          const d2 = dx * dx + dy * dy;
          if (d2 > 0) {
            sRe += dx / d2;
            sIm -= dy / d2;
          }
        }
        const denRe = 1 - (wRe * sRe - wIm * sIm);
        const denIm = -(wRe * sIm + wIm * sRe);
        const den2 = denRe * denRe + denIm * denIm;
        if (den2 === 0 || !Number.isFinite(den2)) continue;
        const stepRe = (wRe * denRe + wIm * denIm) / den2;
        const stepIm = (wIm * denRe - wRe * denIm) / den2;
        if (!Number.isFinite(stepRe) || !Number.isFinite(stepIm)) continue;
        z[j].re -= stepRe;
        z[j].im -= stepIm;
        const stepRatio = Math.hypot(stepRe, stepIm) / Math.max(1, zMag);
        if (stepRatio > maxStep) maxStep = stepRatio;
      }
      if (maxStep <= 1e-13) { converged = true; break; }
    }
    if (!converged || z.some(r => !Number.isFinite(r.re) || !Number.isFinite(r.im))) return null;
    return z.map(({ re, im }) => {
      const reVal = cleanZero(re * gamma);
      const imVal = im * gamma;
      return {
        re: reVal,
        im: Math.abs(imVal) <= 1e-11 * Math.max(1, Math.abs(reVal)) ? 0 : cleanZero(imVal)
      };
    });
  }

  function polyRoots(coeffs) {
    const p = (Array.isArray(coeffs) ? polyTrim(coeffs) : parsePoly(coeffs, "Polynomial")).slice();
    if (p.length <= 1) return [];
    const roots = [];
    while (p.length > 1 && p[p.length - 1] === 0) {
      p.pop();
      roots.push({ re: 0, im: 0 });
    }
    const m = p.length - 1;
    if (m === 1) {
      roots.push({ re: cleanZero(-p[1] / p[0]), im: 0 });
    } else if (m === 2) {
      roots.push(...quadRoots2x2(0, 1, -p[2] / p[0], -p[1] / p[0]));
    } else if (m >= 3) {
      const monic = p.map(c => c / p[0]);
      const aberth = aberthRoots(monic);
      if (aberth) {
        roots.push(...aberth);
      } else {
        const c = matZeros(m, m);
        for (let j = 0; j < m; j++) c[0][j] = -monic[j + 1];
        for (let j = 1; j < m; j++) c[j][j - 1] = 1;
        roots.push(...matrixEigenvalues(c));
      }
    }
    return roots.sort((u, v) => v.re - u.re || v.im - u.im);
  }

  function classifyStability(poles) {
    let rhp = 0;
    const jwPoles = [];
    for (const p of poles) {
      const mag = Math.max(1, Math.hypot(p.re, p.im));
      const tol = 1e-7 * mag;
      if (p.re > tol) rhp++;
      else if (Math.abs(p.re) <= tol) jwPoles.push(p);
    }
    if (rhp > 0) return { verdict: "Unstable", rhpCount: rhp, repeatedJw: false };
    if (jwPoles.length > 0) {
      let repeatedJw = false;
      for (let i = 0; i < jwPoles.length && !repeatedJw; i++) {
        for (let j = i + 1; j < jwPoles.length; j++) {
          const dist = Math.hypot(jwPoles[i].re - jwPoles[j].re, jwPoles[i].im - jwPoles[j].im);
          const scale = Math.max(1, Math.hypot(jwPoles[i].re, jwPoles[i].im));
          if (dist < 1e-4 * scale) { repeatedJw = true; break; }
        }
      }
      if (repeatedJw) return { verdict: "Unstable", rhpCount: 0, repeatedJw: true };
      return { verdict: "Marginally stable", rhpCount: 0, repeatedJw: false };
    }
    return { verdict: "Stable", rhpCount: 0, repeatedJw: false };
  }

  // ── Routh-Hurwitz array and stability verdict ──

  function routhHurwitz(denInput, precomputedPoles = null) {
    const den = Array.isArray(denInput) ? polyTrim(denInput) : parsePoly(denInput, "Denominator");
    const n = den.length - 1;
    if (n < 1 || n > MAX_DEGREE) {
      throw new Error("Denominator degree must be between 1 and " + MAX_DEGREE + ".");
    }
    const cols = Math.ceil((n + 1) / 2);
    const polyScale = Math.max(...den.map(Math.abs));
    const eps = 1e-6 * polyScale;

    const rows = Array.from({ length: n + 1 }, () => new Array(cols).fill(0));
    const notes = new Array(n + 1).fill("");
    const displayFirstCol = new Array(n + 1).fill(null);

    for (let k = 0; k < cols; k++) {
      rows[0][k] = 2 * k <= n ? den[2 * k] : 0;
      rows[1][k] = 2 * k + 1 <= n ? den[2 * k + 1] : 0;
    }

    let hasZeroRow = false;
    let hasEpsilon = false;

    for (let i = 2; i <= n; i++) {
      const prev2 = rows[i - 2];
      const pivot = rows[i - 1];
      const rowScale = Math.max(polyScale, ...pivot.map(Math.abs));
      const tol = 1e-11 * rowScale;

      if (pivot.every(v => Math.abs(v) <= tol)) {
        hasZeroRow = true;
        const auxDeg = n - (i - 2);
        for (let k = 0; k < cols; k++) {
          const power = auxDeg - 2 * k;
          pivot[k] = power > 0 ? power * prev2[k] : 0;
        }
        notes[i - 1] = "All-zero row replaced by dA/ds";
      } else if (Math.abs(pivot[0]) <= tol) {
        hasEpsilon = true;
        displayFirstCol[i - 1] = "0 (eps)";
        pivot[0] = eps;
        notes[i - 1] = "Zero pivot replaced by eps > 0";
      }

      const p0 = pivot[0];
      for (let k = 0; k < cols - 1; k++) {
        const val = (p0 * prev2[k + 1] - prev2[0] * pivot[k + 1]) / p0;
        rows[i][k] = Math.abs(val) <= 1e-13 * rowScale ? 0 : cleanZero(val);
      }
      rows[i][cols - 1] = 0;

      const nextScale = Math.max(...rows[i].map(Math.abs));
      if (nextScale > 0 && (nextScale > 1e6 * polyScale || nextScale < 1e-6 * polyScale)) {
        for (let k = 0; k < cols; k++) rows[i][k] = cleanZero(rows[i][k] / nextScale);
        notes[i] = (notes[i] ? notes[i] + "; " : "") + "Scaled by positive factor";
      }
    }

    const firstColumn = rows.map(r => cleanZero(r[0]));
    let signChanges = 0;
    let lastSign = 0;
    for (let i = 0; i <= n; i++) {
      const val = firstColumn[i];
      const rScale = Math.max(polyScale, ...rows[i].map(Math.abs));
      if (Math.abs(val) <= 1e-12 * rScale) continue;
      const sign = val > 0 ? 1 : -1;
      if (lastSign !== 0 && sign !== lastSign) signChanges++;
      lastSign = sign;
    }

    const poles = precomputedPoles || polyRoots(den);
    const poleClass = classifyStability(poles);
    let verdict = poleClass.verdict;
    if (signChanges > 0 && verdict !== "Unstable") verdict = "Unstable";

    const tableRows = rows.map((row, idx) => ({
      power: "s^" + (n - idx),
      values: row.map((v, colIdx) => (colIdx === 0 && displayFirstCol[idx] !== null ? displayFirstCol[idx] : cleanZero(v))),
      rawValues: row.slice(),
      note: notes[idx]
    }));

    return {
      rows: tableRows,
      firstColumn,
      signChanges,
      rhpPoles: Math.max(signChanges, poleClass.rhpCount),
      hasZeroRow,
      hasEpsilon,
      verdict,
      stable: verdict === "Stable"
    };
  }

  // ── Continuous-time simulation via ZOH augmented matrix exponential ──

  function toStateSpaceCanonical(num, den) {
    const n = den.length - 1;
    const d0 = den[0];
    const monicDen = den.map(c => c / d0);
    const normNum = new Array(n + 1).fill(0);
    for (let i = 0; i < num.length; i++) {
      normNum[n + 1 - num.length + i] = num[i] / d0;
    }
    const dff = cleanZero(normNum[0]);
    const a = matZeros(n, n);
    for (let j = 0; j < n; j++) a[0][j] = -monicDen[j + 1];
    for (let j = 1; j < n; j++) a[j][j - 1] = 1;
    const b = new Array(n).fill(0);
    b[0] = 1;
    const c = new Array(n).fill(0);
    for (let j = 0; j < n; j++) c[j] = normNum[j + 1] - dff * monicDen[j + 1];
    return { a, b, c, d: dff };
  }

  function chooseHorizon(poles) {
    const stableReal = [], unstableReal = [], freqs = [], nonZeroMags = [];
    for (const p of poles) {
      const mag = Math.hypot(p.re, p.im);
      if (mag > 1e-7) nonZeroMags.push(mag);
      if (Math.abs(p.im) > 1e-7) freqs.push(Math.abs(p.im));
      if (p.re < -1e-7) stableReal.push(-p.re);
      else if (p.re > 1e-7) unstableReal.push(p.re);
    }
    let horizon;
    if (unstableReal.length > 0) {
      horizon = 4 / Math.max(...unstableReal);
    } else if (stableReal.length > 0 && stableReal.length === poles.length) {
      const slowest = Math.min(...stableReal);
      horizon = 7 / slowest;
      if (freqs.length > 0) {
        const minFreq = Math.min(...freqs);
        horizon = Math.max(horizon, Math.min(20 / slowest, (8 * Math.PI) / minFreq));
      }
    } else if (freqs.length > 0) {
      horizon = (8 * Math.PI) / Math.min(...freqs);
    } else if (nonZeroMags.length > 0) {
      horizon = 7 / Math.min(...nonZeroMags);
    } else {
      horizon = 10;
    }
    return Math.max(1e-4, Math.min(1e4, horizon));
  }

  function stepMetrics(step, finalValue, stabilityVerdict) {
    if (stabilityVerdict !== "Stable" || finalValue === null) {
      return {
        finalValue,
        overshootPct: null,
        peakValue: null,
        peakTime: null,
        riseTime: null,
        settlingTime: null
      };
    }
    let peakValue = step[0][1], peakTime = step[0][0];
    if (finalValue > 0) {
      for (const [t, y] of step) if (y > peakValue) { peakValue = y; peakTime = t; }
    } else if (finalValue < 0) {
      for (const [t, y] of step) if (y < peakValue) { peakValue = y; peakTime = t; }
    } else {
      for (const [t, y] of step) if (Math.abs(y) > Math.abs(peakValue)) { peakValue = y; peakTime = t; }
    }

    if (finalValue === 0) {
      return { finalValue: 0, overshootPct: null, peakValue: cleanZero(peakValue), peakTime, riseTime: null, settlingTime: null };
    }

    const overshootPct = finalValue > 0
      ? Math.max(0, ((peakValue - finalValue) / finalValue) * 100)
      : Math.max(0, ((finalValue - peakValue) / Math.abs(finalValue)) * 100);

    const crossingTime = targetRatio => {
      for (let i = 1; i < step.length; i++) {
        const r0 = step[i - 1][1] / finalValue;
        const r1 = step[i][1] / finalValue;
        if ((r0 <= targetRatio && r1 >= targetRatio) || (r0 >= targetRatio && r1 <= targetRatio)) {
          const frac = r1 === r0 ? 0 : (targetRatio - r0) / (r1 - r0);
          return step[i - 1][0] + frac * (step[i][0] - step[i - 1][0]);
        }
      }
      return null;
    };
    const t10 = crossingTime(0.1);
    const t90 = crossingTime(0.9);
    const riseTime = t10 !== null && t90 !== null && t90 >= t10 ? cleanZero(t90 - t10) : null;

    const band = 0.02 * Math.abs(finalValue);
    let settlingTime = 0;
    if (Math.abs(step[step.length - 1][1] - finalValue) > band) {
      settlingTime = null;
    } else {
      for (let i = step.length - 2; i >= 0; i--) {
        if (Math.abs(step[i][1] - finalValue) > band) {
          const d0 = Math.abs(step[i][1] - finalValue) - band;
          const d1 = band - Math.abs(step[i + 1][1] - finalValue);
          const frac = (d0 + d1) > 0 ? d0 / (d0 + d1) : 1;
          settlingTime = cleanZero(step[i][0] + frac * (step[i + 1][0] - step[i][0]));
          break;
        }
      }
    }

    return {
      finalValue: cleanZero(finalValue),
      overshootPct: cleanZero(overshootPct),
      peakValue: cleanZero(peakValue),
      peakTime: cleanZero(peakTime),
      riseTime,
      settlingTime
    };
  }

  function simulateResponses(num, den, poles, stabilityVerdict) {
    const { a, b, c, d } = toStateSpaceCanonical(num, den);
    const n = den.length - 1;
    const horizon = chooseHorizon(poles);
    const steps = 240;
    const dt = horizon / steps;

    const aug = matZeros(n + 1, n + 1);
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) aug[i][j] = a[i][j] * dt;
      aug[i][n] = b[i] * dt;
    }
    const expAug = matExpm(aug);
    const phi = Array.from({ length: n }, (_, i) => expAug[i].slice(0, n));
    const gamma = Array.from({ length: n }, (_, i) => expAug[i][n]);

    const step = [];
    const impulse = [];
    let xs = new Array(n).fill(0);
    let xi = b.slice();

    for (let k = 0; k <= steps; k++) {
      const t = cleanZero(k * dt);
      let ys = d, yi = 0;
      for (let j = 0; j < n; j++) {
        ys += c[j] * xs[j];
        yi += c[j] * xi[j];
      }
      if (!Number.isFinite(ys) || !Number.isFinite(yi)) {
        throw new Error("Simulated response exceeded the supported numeric range.");
      }
      step.push([t, cleanZero(ys)]);
      impulse.push([t, cleanZero(yi)]);

      if (k < steps) {
        const nextXs = new Array(n).fill(0);
        const nextXi = new Array(n).fill(0);
        for (let i = 0; i < n; i++) {
          let ss = gamma[i], si = 0;
          for (let j = 0; j < n; j++) {
            ss += phi[i][j] * xs[j];
            si += phi[i][j] * xi[j];
          }
          nextXs[i] = ss;
          nextXi[i] = si;
        }
        xs = nextXs;
        xi = nextXi;
      }
    }

    const denScale = Math.max(...den.map(Math.abs));
    const d0Val = polyEvalReal(den, 0);
    const dcGain = Math.abs(d0Val) > 1e-12 * denScale ? cleanZero(polyEvalReal(num, 0) / d0Val) : null;

    return {
      horizon,
      dcGain,
      hasImpulseDelta: d !== 0,
      impulseDelta: d,
      step,
      impulse,
      metrics: stepMetrics(step, dcGain, stabilityVerdict)
    };
  }

  // ── Frequency response: Bode, gain/phase margins, and Nyquist ──

  function evalFreq(num, den, w) {
    const nVal = polyEvalComplex(num, 0, w);
    const dVal = polyEvalComplex(den, 0, w);
    const dMag = Math.hypot(dVal.re, dVal.im);
    let denAtW = 0;
    for (let i = 0; i < den.length; i++) denAtW = denAtW * w + Math.abs(den[i]);
    if (!Number.isFinite(dMag) || dMag === 0 || (denAtW > 0 && dMag <= 1e-12 * denAtW)) return null;
    const dMag2 = dVal.re * dVal.re + dVal.im * dVal.im;
    const re = (nVal.re * dVal.re + nVal.im * dVal.im) / dMag2;
    const im = (nVal.im * dVal.re - nVal.re * dVal.im) / dMag2;
    if (!Number.isFinite(re) || !Number.isFinite(im)) return null;
    const mag = Math.hypot(re, im);
    return { re: cleanZero(re), im: cleanZero(im), mag };
  }

  function frequencyBounds(poles, zeros) {
    const mags = poles.concat(zeros)
      .map(r => Math.hypot(r.re, r.im))
      .filter(m => m > 1e-7);
    const rMin = mags.length ? Math.min(...mags) : 0.1;
    const rMax = mags.length ? Math.max(...mags) : 10;
    let lowExp = Math.floor(Math.log10(rMin)) - 2;
    let highExp = Math.ceil(Math.log10(rMax)) + 2;
    if (highExp - lowExp < 4) { lowExp -= 1; highExp += 1; }
    lowExp = Math.max(-6, lowExp);
    highExp = Math.min(8, highExp);
    return [10 ** lowExp, 10 ** highExp];
  }

  function trailingZeroCount(p) {
    let k = 0;
    for (let i = p.length - 1; i >= 0 && p[i] === 0; i--) k++;
    return k;
  }

  function bodeAnalysis(num, den, poles, zeros) {
    const [wMin, wMax] = frequencyBounds(poles, zeros);
    const count = 241;
    const lowLog = Math.log10(wMin), highLog = Math.log10(wMax);

    const m = trailingZeroCount(num), r = trailingZeroCount(den);
    const cm = num[num.length - 1 - m], dr = den[den.length - 1 - r];
    const asymptote = (m - r) * 90 - (cm / dr < 0 ? 180 : 0);

    let prevPhase = null;
    const rows = [];
    const magnitudePoints = [];
    const phasePoints = [];

    for (let i = 0; i < count; i++) {
      const logW = lowLog + ((highLog - lowLog) * i) / (count - 1);
      const w = i === 0 ? wMin : i === count - 1 ? wMax : 10 ** logW;
      const g = evalFreq(num, den, w);
      if (!g || g.mag === 0) {
        rows.push({ omega: w, logOmega: logW, mag: g ? 0 : null, db: null, phaseDeg: null });
        magnitudePoints.push([logW, null]);
        phasePoints.push([logW, null]);
        prevPhase = null;
        continue;
      }
      const db = cleanZero(20 * Math.log10(g.mag));
      const rawDeg = Math.atan2(g.im, g.re) * (180 / Math.PI);
      let phaseDeg;
      if (prevPhase === null) {
        phaseDeg = rawDeg + 360 * Math.round((asymptote - rawDeg) / 360);
      } else {
        phaseDeg = rawDeg - 360 * Math.round((rawDeg - prevPhase) / 360);
      }
      phaseDeg = cleanZero(phaseDeg);
      prevPhase = phaseDeg;
      rows.push({ omega: w, logOmega: logW, mag: g.mag, db, phaseDeg });
      magnitudePoints.push([logW, db]);
      phasePoints.push([logW, phaseDeg]);
    }

    // Search a wide 1200-point grid for gain and phase crossovers.
    const sLow = Math.log10(Math.min(1e-6, wMin));
    const sHigh = Math.log10(Math.max(1e6, wMax));
    const sCount = 1201;
    const gainCrossovers = [];
    const phaseCrossovers = [];

    let prevS = null;
    for (let i = 0; i < sCount; i++) {
      const w = 10 ** (sLow + ((sHigh - sLow) * i) / (sCount - 1));
      const g = evalFreq(num, den, w);
      if (!g) { prevS = null; continue; }
      if (prevS) {
        // Gain crossover: |G(jw)| = 1
        if (prevS.mag > 0 && g.mag > 0) {
          const l0 = Math.log(prevS.mag), l1 = Math.log(g.mag);
          if (l0 === 0 || (l0 * l1 <= 0)) {
            let lo = prevS.w, hi = w, flo = l0;
            for (let it = 0; it < 48; it++) {
              const mid = Math.sqrt(lo * hi);
              const gm = evalFreq(num, den, mid);
              if (!gm || gm.mag <= 0) break;
              const fmid = Math.log(gm.mag);
              if (flo === 0 || (flo * fmid <= 0)) hi = mid;
              else { lo = mid; flo = fmid; }
            }
            const wgc = Math.sqrt(lo * hi);
            const gCross = evalFreq(num, den, wgc);
            if (gCross && Math.abs(gCross.mag - 1) < 1e-4) {
              const raw = Math.atan2(gCross.im, gCross.re) * (180 / Math.PI);
              let wrapped = ((raw % 360) + 360) % 360;
              if (wrapped === 0) wrapped = 360;
              const pm = cleanZero(wrapped - 180);
              if (!gainCrossovers.some(c => Math.abs(c.omega - wgc) < 1e-5 * wgc)) {
                gainCrossovers.push({ omega: wgc, phaseMargin: pm });
              }
            }
          }
        }
        // Phase crossover: Im(G(jw)) = 0 with Re(G(jw)) < 0
        if ((prevS.im === 0 || g.im === 0 || prevS.im * g.im <= 0) && (prevS.re < 0 || g.re < 0)) {
          let lo = prevS.w, hi = w, flo = prevS.im;
          for (let it = 0; it < 48; it++) {
            const mid = Math.sqrt(lo * hi);
            const gm = evalFreq(num, den, mid);
            if (!gm) break;
            if (flo === 0 || (flo * gm.im <= 0)) hi = mid;
            else { lo = mid; flo = gm.im; }
          }
          const wpc = Math.sqrt(lo * hi);
          const gCross = evalFreq(num, den, wpc);
          if (gCross && gCross.re < -1e-12 * Math.max(1, gCross.mag) && Math.abs(gCross.im) <= 1e-5 * Math.abs(gCross.re)) {
            const gm = cleanZero(-1 / gCross.re);
            const gmDb = cleanZero(20 * Math.log10(gm));
            if (!phaseCrossovers.some(c => Math.abs(c.omega - wpc) < 1e-5 * wpc)) {
              phaseCrossovers.push({ omega: wpc, gainMargin: gm, gainMarginDb: gmDb });
            }
          }
        }
      }
      prevS = { w, re: g.re, im: g.im, mag: g.mag };
    }

    const bestPM = gainCrossovers.length
      ? [...gainCrossovers].sort((a, b) => Math.abs(a.phaseMargin) - Math.abs(b.phaseMargin))[0]
      : null;
    const bestGM = phaseCrossovers.length
      ? [...phaseCrossovers].sort((a, b) => Math.abs(a.gainMarginDb) - Math.abs(b.gainMarginDb))[0]
      : null;

    return {
      wMin,
      wMax,
      rows,
      magnitudePoints,
      phasePoints,
      gainCrossovers,
      phaseCrossovers,
      wgc: bestPM ? bestPM.omega : null,
      phaseMargin: bestPM ? bestPM.phaseMargin : null,
      wpc: bestGM ? bestGM.omega : null,
      gainMargin: bestGM ? bestGM.gainMargin : null,
      gainMarginDb: bestGM ? bestGM.gainMarginDb : null
    };
  }

  function nyquistAnalysis(num, den, poles, zeros) {
    const [wMin, wMax] = frequencyBounds(poles, zeros);
    const hasJwPole = poles.some(p => Math.abs(p.re) <= 1e-5 * Math.max(1, Math.hypot(p.re, p.im)));

    const mags = poles.concat(zeros).map(r => Math.hypot(r.re, r.im)).filter(m => m > 1e-7);
    const refW = mags.length ? 0.3 * Math.min(...mags) : 0.3;
    const refG = evalFreq(num, den, refW);
    const hfGain = num.length === den.length ? Math.abs(num[0] / den[0]) : 0;
    const clipR = hasJwPole
      ? Math.min(500, Math.max(5, 5 * (refG ? refG.mag : 1), 5 * hfGain))
      : 1e6;

    const count = 240;
    const lowLog = Math.log10(wMin), highLog = Math.log10(wMax);
    const raw = [];
    if (!hasJwPole) {
      const g0 = evalFreq(num, den, 0);
      if (g0) raw.push({ omega: 0, re: g0.re, im: g0.im });
    }
    for (let i = 0; i <= count; i++) {
      const w = i === 0 ? wMin : i === count ? wMax : 10 ** (lowLog + ((highLog - lowLog) * i) / count);
      const g = evalFreq(num, den, w);
      if (g && g.mag <= clipR) raw.push({ omega: w, re: g.re, im: g.im });
      else raw.push({ omega: w, re: null, im: null });
    }

    const positivePoints = raw.map(pt => [pt.re, pt.im]);
    const negativePoints = raw.map(pt => [pt.re, pt.im === null ? null : cleanZero(-pt.im)]);
    return {
      points: raw,
      positivePoints,
      negativePoints,
      clipped: hasJwPole
    };
  }

  // ── Root locus (D(s) + K N(s) = 0 for K >= 0) ──

  function rootLocus(num, den, poles, zeros) {
    const n = den.length - 1, m = num.length - 1;
    const excess = n - m;
    const d0 = den[0], n0 = num[0];

    let asymptotes = null;
    let kMax;
    const scaleMags = poles.concat(zeros).map(r => Math.hypot(r.re, r.im));
    const rScale = Math.max(1, ...scaleMags);

    if (excess > 0) {
      const sumP = poles.reduce((s, p) => s + p.re, 0);
      const sumZ = zeros.reduce((s, z) => s + z.re, 0);
      const centroid = cleanZero((sumP - sumZ) / excess);
      const anglesDeg = Array.from({ length: excess }, (_, k) => cleanZero(((2 * k + 1) * 180) / excess));
      asymptotes = { excess, centroid, anglesDeg };
      const rTarget = 2.5 * Math.max(rScale, Math.abs(centroid));
      kMax = Math.max(20, Math.min(1e9, Math.abs(d0 / n0) * (rTarget ** excess)));
    } else {
      kMax = Math.max(100, Math.min(1e7, 1000 * Math.abs(d0 / n0)));
    }

    const gains = [0];
    const kMin = Math.min(1e-3, kMax * 1e-4);
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      gains.push(kMin * ((kMax / kMin) ** (i / steps)));
    }
    if (1 <= kMax && !gains.some(g => Math.abs(g - 1) < 1e-9)) gains.push(1);
    gains.sort((a, b) => a - b);

    const kCrit = excess === 0 && (n0 / d0) < 0 ? -d0 / n0 : null;
    const branches = Array.from({ length: n }, () => []);
    let prevRoots = poles.slice();
    for (let b = 0; b < n; b++) branches[b].push({ k: 0, re: prevRoots[b].re, im: prevRoots[b].im });

    for (let idx = 1; idx < gains.length; idx++) {
      const kVal = gains[idx];
      if (kCrit !== null && Math.abs(kVal - kCrit) <= 1e-5 * kCrit) {
        for (let b = 0; b < n; b++) branches[b].push({ k: kVal, re: null, im: null });
        continue;
      }
      const charPoly = polyAdd(den, num.map(c => c * kVal));
      if (charPoly.length - 1 !== n) {
        for (let b = 0; b < n; b++) branches[b].push({ k: kVal, re: null, im: null });
        continue;
      }
      const currRoots = polyRoots(charPoly);
      if (prevRoots.some(r => r.re === null)) {
        prevRoots = currRoots;
        for (let b = 0; b < n; b++) branches[b].push({ k: kVal, re: currRoots[b].re, im: currRoots[b].im });
        continue;
      }
      const pairs = [];
      for (let i = 0; i < n; i++) {
        for (let j = 0; j < n; j++) {
          const dr = prevRoots[i].re - currRoots[j].re;
          const di = prevRoots[i].im - currRoots[j].im;
          pairs.push({ i, j, d2: dr * dr + di * di });
        }
      }
      pairs.sort((a, b) => a.d2 - b.d2);
      const usedPrev = new Array(n).fill(false);
      const usedCurr = new Array(n).fill(false);
      const assigned = new Array(n);
      for (const pair of pairs) {
        if (usedPrev[pair.i] || usedCurr[pair.j]) continue;
        usedPrev[pair.i] = true;
        usedCurr[pair.j] = true;
        assigned[pair.i] = currRoots[pair.j];
      }
      prevRoots = assigned;
      for (let b = 0; b < n; b++) {
        branches[b].push({ k: kVal, re: assigned[b].re, im: assigned[b].im });
      }
    }

    const nominalChar = polyAdd(den, num);
    const nominalClosedLoopPoles = nominalChar.length > 1 ? polyRoots(nominalChar) : [];
    const plotPoints = [];
    for (let b = 0; b < branches.length; b++) {
      if (b > 0) plotPoints.push([null, null]);
      for (const pt of branches[b]) plotPoints.push([pt.re, pt.im]);
    }

    return {
      kMax,
      asymptotes,
      poles,
      zeros,
      nominalClosedLoopPoles,
      branches,
      plotPoints
    };
  }

  // ── Unity-feedback PID closed-loop step ──

  function pidClosedLoop(num, den, pidInput) {
    const kp = finiteNumber(pidInput?.kp ?? 1, "Proportional gain Kp");
    const ki = finiteNumber(pidInput?.ki ?? 0, "Integral gain Ki");
    const kd = finiteNumber(pidInput?.kd ?? 0, "Derivative gain Kd");
    if (Math.abs(kp) > 1e9 || Math.abs(ki) > 1e9 || Math.abs(kd) > 1e9) {
      throw new Error("PID gains must have magnitude at most 1e9.");
    }
    if (kp === 0 && ki === 0 && kd === 0) {
      throw new Error("Enter at least one nonzero PID gain (Kp, Ki, or Kd).");
    }

    const numDeg = num.length - 1, denDeg = den.length - 1;
    if (kd !== 0 && numDeg >= denDeg) {
      throw new Error("Derivative gain Kd requires a strictly proper plant (numerator degree less than denominator degree).");
    }

    const nc = ki !== 0 ? polyTrim([kd, kp, ki]) : polyTrim([kd, kp]);
    const dc = ki !== 0 ? [1, 0] : [1];

    const numCl = polyMul(nc, num);
    const denCl = polyAdd(polyMul(dc, den), numCl);
    const expectedDeg = denDeg + (ki !== 0 ? 1 : 0);
    const denScale = Math.max(...den.map(Math.abs));
    if (denCl.length <= 1 || Math.abs(denCl[0]) <= 1e-12 * denScale) {
      throw new Error("PID closed-loop characteristic polynomial degenerated (check Kd against leading coefficients).");
    }
    if (numCl.length === 1 && numCl[0] === 0) {
      throw new Error("Closed-loop numerator is identically zero.");
    }
    if (denCl.length - 1 > expectedDeg + 1) {
      throw new Error("Closed-loop order exceeds supported range.");
    }

    const poles = polyRoots(denCl);
    const stability = classifyStability(poles);
    const sim = simulateResponses(numCl, denCl, poles, stability.verdict);

    return {
      kp,
      ki,
      kd,
      num: numCl,
      den: denCl,
      poles,
      stability: stability.verdict,
      dcGain: sim.dcGain,
      step: sim.step,
      metrics: sim.metrics
    };
  }

  // ── Public Transfer Function entry point ──

  function transferFunction(numOrOpts, denArg, pidArg) {
    let numInput, denInput, pidInput;
    if (numOrOpts && typeof numOrOpts === "object" && !Array.isArray(numOrOpts)) {
      numInput = numOrOpts.num;
      denInput = numOrOpts.den;
      pidInput = { kp: numOrOpts.kp ?? 1, ki: numOrOpts.ki ?? 0, kd: numOrOpts.kd ?? 0 };
    } else {
      numInput = numOrOpts;
      denInput = denArg;
      pidInput = pidArg || { kp: 1, ki: 0, kd: 0 };
    }

    const num = parsePoly(numInput, "Numerator");
    const den = parsePoly(denInput, "Denominator");

    if (den.length === 1 && den[0] === 0) {
      throw new Error("Denominator polynomial cannot be identically zero.");
    }
    if (num.length === 1 && num[0] === 0) {
      throw new Error("Numerator polynomial cannot be identically zero.");
    }
    const denDeg = den.length - 1, numDeg = num.length - 1;
    if (denDeg < 1 || denDeg > MAX_DEGREE) {
      throw new Error("Denominator degree must be between 1 and " + MAX_DEGREE + ".");
    }
    if (numDeg > MAX_DEGREE) {
      throw new Error("Numerator degree must be at most " + MAX_DEGREE + ".");
    }
    if (numDeg > denDeg) {
      throw new Error("Transfer function must be proper (numerator degree " + numDeg + " exceeds denominator degree " + denDeg + ").");
    }

    const poles = polyRoots(den);
    const zeros = polyRoots(num);
    const routh = routhHurwitz(den, poles);
    const sim = simulateResponses(num, den, poles, routh.verdict);
    const bode = bodeAnalysis(num, den, poles, zeros);
    const nyquist = nyquistAnalysis(num, den, poles, zeros);
    const locus = rootLocus(num, den, poles, zeros);
    const pid = pidClosedLoop(num, den, pidInput);

    return {
      num,
      den,
      numText: formatPoly(num),
      denText: formatPoly(den),
      poles,
      zeros,
      routh,
      stability: routh.verdict,
      dcGain: sim.dcGain,
      hasImpulseDelta: sim.hasImpulseDelta,
      impulseDelta: sim.impulseDelta,
      step: sim.step,
      impulse: sim.impulse,
      stepMetrics: sim.metrics,
      bode,
      nyquist,
      rootLocus: locus,
      pid
    };
  }

  // ── State-Space: eigenvalues, controllability/observability rank, transfer function ──

  function matNormInf(m) {
    let best = 0;
    for (const row of m) {
      let s = 0;
      for (const v of row) s += Math.abs(v);
      if (s > best) best = s;
    }
    return best;
  }

  function matNormFrob(m) {
    let sum = 0;
    for (const row of m) for (const v of row) sum += v * v;
    return Math.sqrt(sum);
  }

  function scaledColumnRank(cols, nRows, colThreshold) {
    const nCols = cols.length;
    const mat = matZeros(nRows, nCols);
    for (let j = 0; j < nCols; j++) {
      let normSq = 0;
      for (let i = 0; i < nRows; i++) normSq += cols[j][i] * cols[j][i];
      const norm = Math.sqrt(normSq);
      if (norm <= colThreshold[j]) continue;
      for (let i = 0; i < nRows; i++) mat[i][j] = cols[j][i] / norm;
    }

    let globalMax = 0;
    for (let i = 0; i < nRows; i++) {
      for (let j = 0; j < nCols; j++) globalMax = Math.max(globalMax, Math.abs(mat[i][j]));
    }
    if (globalMax === 0) return 0;

    const tol = Math.max(nRows, nCols) * 1e-11 * globalMax;
    let rank = 0;
    const limit = Math.min(nRows, nCols);
    for (let k = 0; k < limit; k++) {
      let pr = k, pc = k, best = 0;
      for (let i = k; i < nRows; i++) {
        for (let j = k; j < nCols; j++) {
          const val = Math.abs(mat[i][j]);
          if (val > best) { best = val; pr = i; pc = j; }
        }
      }
      if (best <= tol) break;
      if (pr !== k) [mat[k], mat[pr]] = [mat[pr], mat[k]];
      if (pc !== k) {
        for (let i = 0; i < nRows; i++) [mat[i][k], mat[i][pc]] = [mat[i][pc], mat[i][k]];
      }
      const pivot = mat[k][k];
      for (let i = k + 1; i < nRows; i++) {
        const factor = mat[i][k] / pivot;
        if (factor === 0) continue;
        for (let j = k; j < nCols; j++) mat[i][j] -= factor * mat[k][j];
      }
      rank++;
    }
    return rank;
  }

  function faddeevTransfer(a, b, c, d) {
    const n = a.length, m = b[0].length, p = c.length;
    const alpha = 2 ** Math.ceil(Math.log2(Math.max(1, matNormInf(a))));
    const aScaled = a.map(row => row.map(v => v / alpha));

    const den = new Array(n + 1).fill(0);
    den[0] = 1;
    const adjMatrices = [];

    let mPrev = matZeros(n, n);
    for (let k = 1; k <= n; k++) {
      const mCurr = matZeros(n, n);
      if (k === 1) {
        for (let i = 0; i < n; i++) mCurr[i][i] = 1;
      } else {
        const amPrev = matMul(aScaled, mPrev);
        const aScaledCoeff = den[k - 1] / (alpha ** (k - 1));
        for (let i = 0; i < n; i++) {
          for (let j = 0; j < n; j++) {
            mCurr[i][j] = amPrev[i][j] + (i === j ? aScaledCoeff : 0);
          }
        }
      }
      const am = matMul(aScaled, mCurr);
      let trace = 0;
      for (let i = 0; i < n; i++) trace += am[i][i];
      const akScaled = -trace / k;
      den[k] = cleanZero(akScaled * (alpha ** k));
      adjMatrices.push(mCurr);
      mPrev = mCurr;
    }

    const normC = matNormFrob(c);
    const normB = matNormFrob(b);
    const numerators = Array.from({ length: p }, (_, i) => Array.from({ length: m }, (__, j) => {
      const poly = new Array(n + 1).fill(0);
      const dij = d[i][j];
      poly[0] = cleanZero(dij * den[0]);
      for (let k = 1; k <= n; k++) {
        const mScaled = adjMatrices[k - 1];
        let cmB = 0;
        for (let r = 0; r < n; r++) {
          for (let col = 0; col < n; col++) cmB += c[i][r] * mScaled[r][col] * b[col][j];
        }
        const scalePower = alpha ** (k - 1);
        const term = cmB * scalePower;
        const val = dij * den[k] + term;
        const tol = 1e-12 * (Math.abs(dij * den[k]) + normC * normB * scalePower);
        poly[k] = Math.abs(val) <= tol ? 0 : cleanZero(val);
      }
      return polyTrim(poly);
    }));

    return { den: polyTrim(den), numerators };
  }

  function stateSpace(aOrOpts, bArg, cArg, dArg) {
    let aIn, bIn, cIn, dIn;
    if (aOrOpts && typeof aOrOpts === "object" && !Array.isArray(aOrOpts)) {
      aIn = aOrOpts.a; bIn = aOrOpts.b; cIn = aOrOpts.c; dIn = aOrOpts.d;
    } else {
      aIn = aOrOpts; bIn = bArg; cIn = cArg; dIn = dArg;
    }

    const a = parseMatrix(aIn, "Matrix A", MAX_DEGREE, MAX_DEGREE);
    const n = a.length;
    if (a[0].length !== n) {
      throw new Error("Matrix A must be square (got " + n + "x" + a[0].length + ").");
    }
    const b = parseMatrix(bIn, "Matrix B", MAX_DEGREE, MAX_IO);
    if (b.length !== n) {
      throw new Error("Matrix B must have " + n + " rows to match A (got " + b.length + ").");
    }
    const m = b[0].length;
    const c = parseMatrix(cIn, "Matrix C", MAX_IO, MAX_DEGREE);
    if (c[0].length !== n) {
      throw new Error("Matrix C must have " + n + " columns to match A (got " + c[0].length + ").");
    }
    const p = c.length;
    const d = parseMatrix(dIn, "Matrix D", MAX_IO, MAX_IO);
    if (d.length !== p || d[0].length !== m) {
      throw new Error("Matrix D must be " + p + "x" + m + " to match C and B (got " + d.length + "x" + d[0].length + ").");
    }

    const eigenvalues = matrixEigenvalues(a);
    const stability = classifyStability(eigenvalues).verdict;

    const aNorm = Math.max(1, matNormInf(a));
    const bNorm = matNormFrob(b);
    const cNorm = matNormFrob(c);

    // Controllability matrix [B, A B, ..., A^{n-1} B]
    const ctrbCols = [];
    const ctrbTol = [];
    const ctrbMatrix = matZeros(n, n * m);
    let blockB = b.map(row => row.slice());
    for (let k = 0; k < n; k++) {
      const tol = 1e-12 * (aNorm ** k) * Math.max(1, bNorm);
      for (let j = 0; j < m; j++) {
        const col = blockB.map(row => row[j]);
        ctrbCols.push(col);
        ctrbTol.push(tol);
        for (let i = 0; i < n; i++) ctrbMatrix[i][k * m + j] = cleanZero(col[i]);
      }
      if (k + 1 < n) blockB = matMul(a, blockB);
    }
    const controllabilityRank = scaledColumnRank(ctrbCols, n, ctrbTol);

    // Observability matrix [C; C A; ...; C A^{n-1}] (rank via transpose columns)
    const obsvCols = [];
    const obsvTol = [];
    const obsvMatrix = matZeros(p * n, n);
    let blockC = c.map(row => row.slice());
    for (let k = 0; k < n; k++) {
      const tol = 1e-12 * (aNorm ** k) * Math.max(1, cNorm);
      for (let i = 0; i < p; i++) {
        const rowVec = blockC[i].slice();
        obsvCols.push(rowVec);
        obsvTol.push(tol);
        for (let j = 0; j < n; j++) obsvMatrix[k * p + i][j] = cleanZero(rowVec[j]);
      }
      if (k + 1 < n) blockC = matMul(blockC, a);
    }
    const observabilityRank = scaledColumnRank(obsvCols, n, obsvTol);

    const tf = faddeevTransfer(a, b, c, d);
    const channels = [];
    for (let i = 0; i < p; i++) {
      for (let j = 0; j < m; j++) {
        const numPoly = tf.numerators[i][j];
        channels.push({
          output: i + 1,
          input: j + 1,
          label: p === 1 && m === 1 ? "G(s)" : "G_" + (i + 1) + "," + (j + 1) + "(s)",
          num: numPoly,
          den: tf.den,
          numText: formatPoly(numPoly),
          denText: formatPoly(tf.den)
        });
      }
    }

    return {
      n,
      m,
      p,
      eigenvalues,
      stability,
      controllabilityRank,
      controllable: controllabilityRank === n,
      observabilityRank,
      observable: observabilityRank === n,
      controllabilityMatrix: ctrbMatrix,
      observabilityMatrix: obsvMatrix,
      transferFunction: {
        den: tf.den,
        denText: formatPoly(tf.den),
        numerators: tf.numerators,
        num: p === 1 && m === 1 ? tf.numerators[0][0] : null,
        numText: p === 1 && m === 1 ? formatPoly(tf.numerators[0][0]) : null,
        channels
      }
    };
  }

  window.ControlTools = Object.freeze({
    parsePoly,
    polyRoots,
    routhHurwitz,
    bodeAnalysis,
    nyquistAnalysis,
    rootLocus,
    pidClosedLoop,
    transferFunction,
    stateSpace,
    formatPoly
  });
})();
