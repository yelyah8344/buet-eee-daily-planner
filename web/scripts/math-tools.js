/* Offline mathematical models for Matrix, Complex, ODE (RK4), and Statistics tools. */
(function () {
  "use strict";

  const MAX_MATRIX_DIM = 12;
  const MAX_TEXT_LEN = 12000;
  const MAX_EXPR_LEN = 200;
  const MAX_ODE_STEPS = 2000;
  const MAX_STATS_COUNT = 5000;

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

  function intInRange(value, min, max, label) {
    const num = finiteNumber(value, label);
    if (!Number.isInteger(num) || num < min || num > max) {
      throw new Error(label + " must be an integer between " + min + " and " + max + ".");
    }
    return num;
  }

  // ── Matrix algebra and eigenvalues ──

  function parseMatrix(source, label = "Matrix") {
    const raw = String(source ?? "");
    if (raw.length > MAX_TEXT_LEN) throw new Error(label + " input is too long.");
    const rowsText = raw.split(/\r?\n|;/).map(r => r.trim()).filter(Boolean);
    if (!rowsText.length) throw new Error(label + " cannot be empty.");
    if (rowsText.length > MAX_MATRIX_DIM) {
      throw new Error(label + " can have at most " + MAX_MATRIX_DIM + " rows.");
    }
    let expectedCols = 0;
    return rowsText.map((rowText, rowIdx) => {
      const tokens = rowText.split(/[\s,]+/).filter(Boolean);
      if (!tokens.length) throw new Error(label + " row " + (rowIdx + 1) + " is empty.");
      if (tokens.length > MAX_MATRIX_DIM) {
        throw new Error(label + " can have at most " + MAX_MATRIX_DIM + " columns.");
      }
      if (!expectedCols) expectedCols = tokens.length;
      else if (tokens.length !== expectedCols) {
        throw new Error(label + " row " + (rowIdx + 1) + " has " + tokens.length + " columns, expected " + expectedCols + ".");
      }
      return tokens.map((tok, colIdx) => finiteNumber(tok, label + " entry (" + (rowIdx + 1) + ", " + (colIdx + 1) + ")"));
    });
  }

  function parseVector(source, expectedLength, label = "Vector b") {
    const raw = String(source ?? "");
    if (raw.length > MAX_TEXT_LEN) throw new Error(label + " input is too long.");
    const tokens = raw.trim().split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== expectedLength) {
      throw new Error(label + " must contain " + expectedLength + " values to match the rows of A.");
    }
    return tokens.map((tok, i) => finiteNumber(tok, label + " entry " + (i + 1)));
  }

  const cloneMatrix = m => m.map(row => row.slice());

  function matrixAdd(a, b) {
    if (a.length !== b.length || a[0].length !== b[0].length) {
      throw new Error("Matrix addition requires A (" + a.length + "x" + a[0].length + ") and B (" + b.length + "x" + b[0].length + ") to have the same dimensions.");
    }
    return a.map((row, i) => row.map((v, j) => {
      const sum = v + b[i][j];
      if (!Number.isFinite(sum)) throw new Error("Matrix sum is outside the supported numeric range.");
      return cleanZero(sum);
    }));
  }

  function matrixMultiply(a, b) {
    const rows = a.length, inner = a[0].length, cols = b[0].length;
    if (inner !== b.length) {
      throw new Error("Matrix multiplication requires columns of A (" + inner + ") to equal rows of B (" + b.length + ").");
    }
    const out = Array.from({ length: rows }, () => new Array(cols).fill(0));
    for (let i = 0; i < rows; i++) {
      for (let j = 0; j < cols; j++) {
        let sum = 0;
        for (let k = 0; k < inner; k++) sum += a[i][k] * b[k][j];
        if (!Number.isFinite(sum)) throw new Error("Matrix product is outside the supported numeric range.");
        out[i][j] = cleanZero(sum);
      }
    }
    return out;
  }

  function requireSquare(a, name) {
    if (a.length !== a[0].length) {
      throw new Error(name + " requires a square matrix (got " + a.length + "x" + a[0].length + ").");
    }
    return a.length;
  }

  function matrixDeterminant(a) {
    const n = requireSquare(a, "Determinant");
    const m = cloneMatrix(a);
    const rowScale = m.map(row => Math.max(...row.map(Math.abs)));
    if (rowScale.some(s => s === 0)) return 0;
    let det = 1;
    for (let i = 0; i < n; i++) {
      let pivot = i;
      let bestRatio = Math.abs(m[i][i]) / rowScale[i];
      for (let r = i + 1; r < n; r++) {
        const ratio = Math.abs(m[r][i]) / rowScale[r];
        if (ratio > bestRatio) { bestRatio = ratio; pivot = r; }
      }
      if (Math.abs(m[pivot][i]) <= 1e-13 * rowScale[pivot]) return 0;
      if (pivot !== i) {
        [m[i], m[pivot]] = [m[pivot], m[i]];
        [rowScale[i], rowScale[pivot]] = [rowScale[pivot], rowScale[i]];
        det = -det;
      }
      const p = m[i][i];
      det *= p;
      for (let r = i + 1; r < n; r++) {
        const factor = m[r][i] / p;
        if (factor === 0) continue;
        for (let c = i; c < n; c++) m[r][c] -= factor * m[i][c];
      }
    }
    if (!Number.isFinite(det)) throw new Error("Determinant is outside the supported numeric range.");
    return cleanZero(det);
  }

  function matrixInverse(a) {
    const n = requireSquare(a, "Matrix inverse");
    const aug = a.map((row, i) => [
      ...row,
      ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))
    ]);
    const rowScale = a.map(row => Math.max(...row.map(Math.abs)));
    if (rowScale.some(s => s === 0)) throw new Error("Matrix is singular and has no inverse.");

    for (let i = 0; i < n; i++) {
      let pivot = i;
      let bestRatio = Math.abs(aug[i][i]) / rowScale[i];
      for (let r = i + 1; r < n; r++) {
        const ratio = Math.abs(aug[r][i]) / rowScale[r];
        if (ratio > bestRatio) { bestRatio = ratio; pivot = r; }
      }
      if (Math.abs(aug[pivot][i]) <= 1e-12 * rowScale[pivot]) {
        throw new Error("Matrix is singular and has no inverse.");
      }
      if (pivot !== i) {
        [aug[i], aug[pivot]] = [aug[pivot], aug[i]];
        [rowScale[i], rowScale[pivot]] = [rowScale[pivot], rowScale[i]];
      }
      const p = aug[i][i];
      for (let c = 0; c < 2 * n; c++) aug[i][c] /= p;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const factor = aug[r][i];
        if (factor === 0) continue;
        for (let c = 0; c < 2 * n; c++) aug[r][c] -= factor * aug[i][c];
      }
    }
    return aug.map(row => row.slice(n).map(v => {
      if (!Number.isFinite(v)) throw new Error("Matrix inverse is outside the supported numeric range.");
      return cleanZero(v);
    }));
  }

  function matrixRank(a) {
    const m = a.length, n = a[0].length;
    const mat = cloneMatrix(a);
    let globalMax = 0;
    for (let i = 0; i < m; i++) {
      for (let j = 0; j < n; j++) globalMax = Math.max(globalMax, Math.abs(mat[i][j]));
    }
    if (globalMax === 0) return 0;
    const tol = Math.max(m, n) * 1e-12 * globalMax;
    let rank = 0;
    const limit = Math.min(m, n);
    for (let k = 0; k < limit; k++) {
      let pr = k, pc = k, best = 0;
      for (let i = k; i < m; i++) {
        for (let j = k; j < n; j++) {
          const val = Math.abs(mat[i][j]);
          if (val > best) { best = val; pr = i; pc = j; }
        }
      }
      if (best <= tol) break;
      if (pr !== k) [mat[k], mat[pr]] = [mat[pr], mat[k]];
      if (pc !== k) {
        for (let i = 0; i < m; i++) [mat[i][k], mat[i][pc]] = [mat[i][pc], mat[i][k]];
      }
      const p = mat[k][k];
      for (let i = k + 1; i < m; i++) {
        const factor = mat[i][k] / p;
        if (factor === 0) continue;
        for (let j = k; j < n; j++) mat[i][j] -= factor * mat[k][j];
      }
      rank++;
    }
    return rank;
  }

  function matrixSolve(a, b) {
    const n = requireSquare(a, "Solving Ax = b");
    if (b.length !== n) {
      throw new Error("Vector b length (" + b.length + ") must equal matrix rows (" + n + ").");
    }
    const aug = a.map((row, i) => [...row, b[i]]);
    for (const row of aug) {
      const scale = Math.max(...row.slice(0, n).map(Math.abs));
      if (scale === 0 || !Number.isFinite(scale)) {
        throw new Error("System Ax = b has no unique solution (matrix A is singular).");
      }
      for (let j = 0; j <= n; j++) row[j] /= scale;
    }
    for (let i = 0; i < n; i++) {
      let pivot = i;
      for (let r = i + 1; r < n; r++) {
        if (Math.abs(aug[r][i]) > Math.abs(aug[pivot][i])) pivot = r;
      }
      if (Math.abs(aug[pivot][i]) < 1e-12) {
        throw new Error("System Ax = b has no unique solution (matrix A is singular or ill-conditioned).");
      }
      [aug[i], aug[pivot]] = [aug[pivot], aug[i]];
      const p = aug[i][i];
      for (let j = i; j <= n; j++) aug[i][j] /= p;
      for (let r = 0; r < n; r++) {
        if (r === i) continue;
        const factor = aug[r][i];
        if (factor === 0) continue;
        for (let j = i; j <= n; j++) aug[r][j] -= factor * aug[i][j];
      }
    }
    return aug.map(row => {
      if (!Number.isFinite(row[n])) throw new Error("System solution is outside the supported numeric range.");
      return cleanZero(row[n]);
    });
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
    const n = requireSquare(a, "Eigenvalues");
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
    let hi = n - 1;
    let iter = 0;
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
      if (iter > 400) throw new Error("Eigenvalue iteration did not converge for this matrix.");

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
      .map(({ re, im }) => ({
        re: cleanZero(re * scale),
        im: Math.abs(im) < 1e-12 ? 0 : cleanZero(im * scale)
      }))
      .sort((u, v) => v.re - u.re || v.im - u.im);
  }

  function matrix(operation, aSource, bSource = "") {
    const a = parseMatrix(aSource, "Matrix A");
    switch (operation) {
      case "add": return { kind: "matrix", value: matrixAdd(a, parseMatrix(bSource, "Matrix B")) };
      case "multiply": return { kind: "matrix", value: matrixMultiply(a, parseMatrix(bSource, "Matrix B")) };
      case "determinant": return { kind: "scalar", value: matrixDeterminant(a) };
      case "inverse": return { kind: "matrix", value: matrixInverse(a) };
      case "rank": return { kind: "scalar", value: matrixRank(a) };
      case "eigenvalues": return { kind: "eigenvalues", value: matrixEigenvalues(a) };
      case "solve": return { kind: "vector", value: matrixSolve(a, parseVector(bSource, a.length, "Vector b")) };
      default: throw new Error("Choose a valid matrix operation.");
    }
  }

  // ── Complex number calculator ──

  function parseComplex(input, angleUnit = "deg") {
    if (angleUnit !== "deg" && angleUnit !== "rad") {
      throw new Error("Angle unit must be Degrees or Radians.");
    }
    if (input && typeof input === "object" && !Array.isArray(input)) {
      const re = finiteNumber(input.re, "Real part");
      const im = finiteNumber(input.im, "Imaginary part");
      return { re, im };
    }
    let text = String(input ?? "").trim();
    if (!text) throw new Error("Enter a complex number.");
    if (text.length > 200) throw new Error("Complex number input is too long.");
    if (text.startsWith("(") && text.endsWith(")")) text = text.slice(1, -1).trim();

    const polarParts = text.split(/<|∠|@|\bcis\b/i);
    if (polarParts.length > 2) {
      throw new Error("Use at most one polar separator (<, angle symbol, @, or cis).");
    }
    if (polarParts.length === 2) {
      const mag = finiteNumber(polarParts[0], "Polar magnitude");
      if (mag < 0) throw new Error("Polar magnitude must be zero or positive.");
      let angleText = polarParts[1].trim();
      let degOverride = false;
      if (angleText.endsWith("°") || /deg$/i.test(angleText)) {
        degOverride = true;
        angleText = angleText.replace(/°$|deg$/i, "").trim();
      } else if (/rad$/i.test(angleText)) {
        angleText = angleText.replace(/rad$/i, "").trim();
      }
      const rawAngle = finiteNumber(angleText, "Polar angle");
      const rad = (degOverride || angleUnit === "deg") ? rawAngle * Math.PI / 180 : rawAngle;
      return {
        re: cleanZero(mag * Math.cos(rad)),
        im: cleanZero(mag * Math.sin(rad))
      };
    }

    const compact = text.replace(/\s+/g, "");
    if (!compact) throw new Error("Enter a complex number.");
    const termRe = /^([+-]?)(?:([ij])((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)|([ij])|((?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([ij]?))/i;
    let rest = compact;
    let re = 0, im = 0, count = 0;
    while (rest.length > 0) {
      const match = termRe.exec(rest);
      if (!match || !match[0]) {
        throw new Error("Invalid complex number. Use a + jb (e.g. 3 + 4j) or polar r < theta (e.g. 5 < 53.13).");
      }
      const sign = match[1];
      if (count > 0 && !sign) {
        throw new Error("Separate terms in a complex number with + or -.");
      }
      const s = sign === "-" ? -1 : 1;
      if (match[2]) {
        im += s * finiteNumber(match[3], "Imaginary part");
      } else if (match[4]) {
        im += s;
      } else {
        const num = finiteNumber(match[5], "Complex component");
        if (match[6]) im += s * num;
        else re += s * num;
      }
      rest = rest.slice(match[0].length);
      count++;
    }
    if (!Number.isFinite(re) || !Number.isFinite(im)) {
      throw new Error("Complex number is outside the supported numeric range.");
    }
    return { re: cleanZero(re), im: cleanZero(im) };
  }

  function formatComplexParts(re, im, angleUnit = "deg") {
    if (!Number.isFinite(re) || !Number.isFinite(im)) {
      throw new Error("Complex result is outside the supported numeric range.");
    }
    const r = cleanZero(re), i = cleanZero(im);
    const magnitude = Math.hypot(r, i);
    if (!Number.isFinite(magnitude)) {
      throw new Error("Complex result is outside the supported numeric range.");
    }
    const angleRad = magnitude ? cleanZero(Math.atan2(i, r)) : null;
    const angleDeg = angleRad === null ? null : cleanZero(angleRad * 180 / Math.PI);
    const angle = angleRad === null ? null : (angleUnit === "deg" ? angleDeg : angleRad);
    return {
      re: r,
      im: i,
      magnitude,
      angleRad,
      angleDeg,
      angle,
      angleUnit,
      conjugate: { re: r, im: cleanZero(-i) }
    };
  }

  function complex(operation, z1Input, z2Input = "", angleUnit = "deg") {
    const a = parseComplex(z1Input, angleUnit);
    if (operation === "convert") {
      return formatComplexParts(a.re, a.im, angleUnit);
    }
    const b = parseComplex(z2Input, angleUnit);
    let re, im;
    switch (operation) {
      case "add":
        re = a.re + b.re;
        im = a.im + b.im;
        break;
      case "subtract":
        re = a.re - b.re;
        im = a.im - b.im;
        break;
      case "multiply":
        re = a.re * b.re - a.im * b.im;
        im = a.re * b.im + a.im * b.re;
        break;
      case "divide": {
        const s = Math.max(Math.abs(b.re), Math.abs(b.im));
        if (s === 0) throw new Error("Cannot divide by zero.");
        const br = b.re / s, bi = b.im / s;
        const denom = br * br + bi * bi;
        re = ((a.re * br + a.im * bi) / s) / denom;
        im = ((a.im * br - a.re * bi) / s) / denom;
        break;
      }
      case "power": {
        const r = Math.hypot(a.re, a.im);
        if (r === 0) {
          if (b.im === 0 && b.re > 0) {
            re = 0; im = 0;
            break;
          }
          throw new Error("Zero cannot be raised to a zero, negative, or complex power.");
        }
        const theta = Math.atan2(a.im, a.re);
        if (b.im === 0) {
          const rn = Math.pow(r, b.re);
          const ang = theta * b.re;
          re = rn * Math.cos(ang);
          im = rn * Math.sin(ang);
        } else {
          const lnr = Math.log(r);
          const wr = b.re * lnr - b.im * theta;
          const wi = b.im * lnr + b.re * theta;
          const mag = Math.exp(wr);
          re = mag * Math.cos(wi);
          im = mag * Math.sin(wi);
        }
        break;
      }
      default:
        throw new Error("Choose a valid complex number operation.");
    }
    return formatComplexParts(re, im, angleUnit);
  }

  // ── ODE solver via RK4 using LearnStore.compileExpr ──

  function compileOdeExpr(expression, order) {
    const src = String(expression ?? "").trim();
    if (!src) throw new Error("Enter a differential equation right-hand side.");
    if (src.length > MAX_EXPR_LEN) throw new Error("Use an expression of up to " + MAX_EXPR_LEN + " characters.");
    const names = order === 2 ? ["y", "v", "yp", "dy"] : ["y"];
    try {
      return window.LearnStore.compileExpr(src, names);
    } catch (error) {
      const hint = order === 2 ? "Use x, y, and v (or yp) for y'." : "Use x and y with explicit * multiplication.";
      throw new Error("Invalid ODE expression (" + (error.message || "syntax error") + "). " + hint);
    }
  }

  function ode({ order = 1, expression, x0, x1, y0, dy0 = 0, steps = 100 }) {
    const ord = intInRange(order, 1, 2, "ODE order");
    const evaluate = compileOdeExpr(expression, ord);
    const startX = finiteNumber(x0, "Initial x0");
    const endX = finiteNumber(x1, "Final x1");
    if (endX <= startX) throw new Error("Final x1 must be greater than initial x0.");
    const initY = finiteNumber(y0, "Initial y(x0)");
    const initDy = ord === 2 ? finiteNumber(dy0, "Initial y'(x0)") : 0;
    const n = intInRange(steps, 1, MAX_ODE_STEPS, "RK4 steps");
    const h = (endX - startX) / n;

    const evalAt = (x, y, v) => {
      const val = ord === 2 ? evaluate({ x, y, v, yp: v, dy: v }) : evaluate({ x, y });
      if (!Number.isFinite(val) || Math.abs(val) > 1e100) {
        throw new Error("ODE became undefined or diverged near x = " + x.toPrecision(6) + ".");
      }
      return val;
    };

    const points = [[startX, initY]];
    const derivativePoints = ord === 2 ? [[startX, initDy]] : null;
    const rows = [{ x: startX, y: initY, dy: ord === 2 ? initDy : null }];
    let x = startX, y = initY, v = initDy;

    for (let i = 1; i <= n; i++) {
      if (ord === 1) {
        const k1 = evalAt(x, y, 0);
        const k2 = evalAt(x + h / 2, y + (h / 2) * k1, 0);
        const k3 = evalAt(x + h / 2, y + (h / 2) * k2, 0);
        const k4 = evalAt(x + h, y + h * k3, 0);
        y += (h / 6) * (k1 + 2 * k2 + 2 * k3 + k4);
      } else {
        const k1y = v;
        const k1v = evalAt(x, y, v);
        const k2y = v + (h / 2) * k1v;
        const k2v = evalAt(x + h / 2, y + (h / 2) * k1y, v + (h / 2) * k1v);
        const k3y = v + (h / 2) * k2v;
        const k3v = evalAt(x + h / 2, y + (h / 2) * k2y, v + (h / 2) * k2v);
        const k4y = v + h * k3v;
        const k4v = evalAt(x + h, y + h * k3y, v + h * k3v);
        y += (h / 6) * (k1y + 2 * k2y + 2 * k3y + k4y);
        v += (h / 6) * (k1v + 2 * k2v + 2 * k3v + k4v);
      }
      x = i === n ? endX : startX + i * h;
      if (!Number.isFinite(y) || Math.abs(y) > 1e100 || (ord === 2 && (!Number.isFinite(v) || Math.abs(v) > 1e100))) {
        throw new Error("ODE solution diverged near x = " + x.toPrecision(6) + ".");
      }
      const cy = cleanZero(y);
      points.push([x, cy]);
      if (ord === 2) {
        const cv = cleanZero(v);
        derivativePoints.push([x, cv]);
        rows.push({ x, y: cy, dy: cv });
      } else {
        rows.push({ x, y: cy, dy: null });
      }
    }

    return {
      order: ord,
      x0: startX,
      x1: endX,
      steps: n,
      stepSize: h,
      points,
      derivativePoints,
      rows,
      finalX: endX,
      finalY: cleanZero(y),
      finalDy: ord === 2 ? cleanZero(v) : null
    };
  }

  // ── Statistics and probability distributions ──

  function medianOfSorted(sorted) {
    const len = sorted.length;
    const mid = Math.floor(len / 2);
    return len % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function statsSummary(source) {
    const raw = String(source ?? "");
    if (raw.length > MAX_TEXT_LEN * 4) throw new Error("Data input is too long.");
    const tokens = raw.trim().split(/[\s,;]+/).filter(Boolean);
    if (!tokens.length || tokens.length > MAX_STATS_COUNT) {
      throw new Error("Enter between 1 and " + MAX_STATS_COUNT + " numeric values.");
    }
    const values = tokens.map((tok, i) => finiteNumber(tok, "Value " + (i + 1)));
    const n = values.length;
    const origin = values[0];
    const sum = values.reduce((acc, x) => acc + x, 0);
    const mean = origin + values.reduce((acc, x) => acc + (x - origin) / n, 0);
    let ss = 0;
    for (const x of values) {
      const dx = x - mean;
      ss += dx * dx;
    }
    if (!Number.isFinite(sum) || !Number.isFinite(ss)) {
      throw new Error("Values are outside the supported numeric range.");
    }
    const populationVariance = cleanZero(ss / n);
    const populationStdDev = Math.sqrt(populationVariance);
    const sampleVariance = n > 1 ? cleanZero(ss / (n - 1)) : null;
    const sampleStdDev = sampleVariance === null ? null : Math.sqrt(sampleVariance);
    const standardError = sampleStdDev === null ? null : sampleStdDev / Math.sqrt(n);

    const sorted = values.slice().sort((a, b) => a - b);
    const min = sorted[0], max = sorted[n - 1];
    const median = cleanZero(medianOfSorted(sorted));
    const q1 = n === 1 ? median : cleanZero(medianOfSorted(sorted.slice(0, Math.floor(n / 2))));
    const q3 = n === 1 ? median : cleanZero(medianOfSorted(sorted.slice(Math.ceil(n / 2))));
    return {
      count: n,
      sum: cleanZero(sum),
      mean: cleanZero(mean),
      median,
      min,
      max,
      range: cleanZero(max - min),
      q1,
      q3,
      iqr: cleanZero(q3 - q1),
      populationVariance,
      populationStdDev,
      sampleVariance,
      sampleStdDev,
      standardError
    };
  }

  function erfcAbs(x) {
    if (x === 0) return 1;
    if (x > 27) return 0;
    const x2 = x * x;
    if (x < 2.5) {
      let term = x, sum = x;
      for (let k = 1; k <= 120; k++) {
        term *= (2 * x2) / (2 * k + 1);
        sum += term;
        if (Math.abs(term) <= 1e-16 * Math.abs(sum)) break;
      }
      const erf = (2 / Math.sqrt(Math.PI)) * Math.exp(-x2) * sum;
      return Math.max(0, 1 - erf);
    }
    const tiny = 1e-300;
    let f = x, c = x, d = 0;
    for (let m = 1; m <= 200; m++) {
      const a = m / 2;
      d = x + a * d;
      if (Math.abs(d) < tiny) d = tiny;
      c = x + a / c;
      if (Math.abs(c) < tiny) c = tiny;
      d = 1 / d;
      const delta = c * d;
      f *= delta;
      if (Math.abs(delta - 1) < 1e-15) break;
    }
    return Math.exp(-x2) / (Math.sqrt(Math.PI) * f);
  }

  function normalCdf(z) {
    return z >= 0 ? 1 - 0.5 * erfcAbs(z / Math.SQRT2) : 0.5 * erfcAbs(-z / Math.SQRT2);
  }

  function normalProb(meanInput, stddevInput, xInput, upperInput = "") {
    const mean = finiteNumber(meanInput, "Mean");
    const stddev = finiteNumber(stddevInput, "Standard deviation");
    if (stddev <= 0) throw new Error("Standard deviation must be positive.");
    const x = finiteNumber(xInput, "Value x");
    const z = cleanZero((x - mean) / stddev);
    const pdf = Math.exp(-0.5 * z * z) / (stddev * Math.sqrt(2 * Math.PI));
    const cdf = normalCdf(z);
    const upperTail = normalCdf(-z);
    const twoTailed = Math.min(1, 2 * normalCdf(-Math.abs(z)));
    let interval = null, upper = null;
    if (String(upperInput ?? "").trim() !== "") {
      upper = finiteNumber(upperInput, "Upper bound b");
      if (upper < x) throw new Error("Upper bound b must be greater than or equal to x.");
      interval = Math.max(0, normalCdf((upper - mean) / stddev) - cdf);
    }
    return { mean, stddev, x, upper, z, pdf, cdf, upperTail, twoTailed, interval };
  }

  function logFactorialTable(maxN) {
    const table = new Float64Array(maxN + 1);
    for (let i = 2; i <= maxN; i++) table[i] = table[i - 1] + Math.log(i);
    return table;
  }

  function binomialProb(nInput, pInput, kInput) {
    const n = intInRange(nInput, 0, 10000, "Trials n");
    const p = finiteNumber(pInput, "Success probability p");
    if (p < 0 || p > 1) throw new Error("Success probability p must be between 0 and 1.");
    const k = intInRange(kInput, 0, n, "Success count k");

    const logFact = logFactorialTable(n);
    const pmfAt = i => {
      if (p === 0) return i === 0 ? 1 : 0;
      if (p === 1) return i === n ? 1 : 0;
      const logC = logFact[n] - logFact[i] - logFact[n - i];
      return Math.exp(logC + i * Math.log(p) + (n - i) * Math.log(1 - p));
    };

    const pmf = pmfAt(k);
    let less = 0;
    for (let i = 0; i < k; i++) less += pmfAt(i);
    let greater = 0;
    for (let i = k + 1; i <= n; i++) greater += pmfAt(i);

    const cdf = Math.min(1, less + pmf);
    const atLeast = Math.min(1, pmf + greater);
    const mean = cleanZero(n * p);
    const variance = cleanZero(n * p * (1 - p));
    const stddev = Math.sqrt(variance);

    const center = Math.round(mean);
    const halfSpan = Math.max(10, Math.ceil(5 * stddev));
    const start = n <= 100 ? 0 : Math.max(0, center - halfSpan);
    const stop = n <= 100 ? n : Math.min(n, center + halfSpan);
    const step = Math.max(1, Math.ceil((stop - start + 1) / 101));
    const distribution = [];
    for (let i = start; i <= stop; i += step) distribution.push([i, pmfAt(i)]);

    return { n, p, k, pmf, cdf, less, atLeast, greater, mean, variance, stddev, distribution };
  }

  function poissonProb(lambdaInput, kInput) {
    const lambda = finiteNumber(lambdaInput, "Rate lambda");
    if (lambda <= 0 || lambda > 10000) throw new Error("Rate lambda must be positive and at most 10000.");
    const k = intInRange(kInput, 0, 10000, "Event count k");

    const tailLimit = Math.max(k + 200, Math.ceil(lambda + 12 * Math.sqrt(lambda) + 20));
    const logFact = logFactorialTable(tailLimit);
    const logLambda = Math.log(lambda);
    const pmfAt = i => Math.exp(-lambda + i * logLambda - logFact[i]);

    const pmf = pmfAt(k);
    let less = 0;
    for (let i = 0; i < k; i++) less += pmfAt(i);
    let greater = 0;
    for (let i = k + 1; i <= tailLimit; i++) {
      const term = pmfAt(i);
      greater += term;
      if (i > lambda && term <= 1e-16 * (greater || 1)) break;
    }

    const cdf = Math.min(1, less + pmf);
    const atLeast = Math.min(1, pmf + greater);
    const stddev = Math.sqrt(lambda);

    const center = Math.round(lambda);
    const halfSpan = Math.max(10, Math.ceil(5 * stddev));
    const start = Math.max(0, center - halfSpan);
    const stop = Math.max(10, center + halfSpan);
    const step = Math.max(1, Math.ceil((stop - start + 1) / 101));
    const distribution = [];
    for (let i = start; i <= stop; i += step) distribution.push([i, pmfAt(i)]);

    return { lambda, k, pmf, cdf, less, atLeast, greater, mean: lambda, variance: lambda, stddev, distribution };
  }

  window.MathTools = Object.freeze({
    parseMatrix,
    parseVector,
    matrixAdd,
    matrixMultiply,
    matrixDeterminant,
    matrixInverse,
    matrixRank,
    matrixSolve,
    matrixEigenvalues,
    matrix,
    parseComplex,
    complex,
    ode,
    statsSummary,
    normalProb,
    binomialProb,
    poissonProb
  });
})();
