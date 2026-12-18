(function (root) {
  "use strict";

  function addNumerics(math, model, api) {
    const { rows, numericRows, flat, shape, scalar, array, vector, column, fromFlat, map, element,
      str, is, cast, limits, call } = model;
    const { simple, define, multi, filled, dims, bySlices, roots } = api;

    function magic(n) {
      n = Math.floor(math.re(flat(n)[0]));
      if (n < 1) return array([]);
      limits(n, n);
      if (n === 2) return array([[1, 3], [4, 2]]);
      if (n % 2) {
        return filled((r, c) => n * ((r + c + (n + 1) / 2) % n) + (r + 2 * c + 1) % n + 1)(n);
      }
      if (n % 4 === 0) return filled((r, c) => {
        const value = n * r + c + 1;
        return r % 4 === c % 4 || r % 4 + c % 4 === 3 ? n * n + 1 - value : value;
      })(n);
      const half = n / 2, k = (half - 1) / 2, seed = rows(magic(half)), block = half ** 2;
      const result = seed.map(row => row.concat(row.map(x => x + 2 * block)))
        .concat(seed.map(row => row.map(x => x + 3 * block).concat(row.map(x => x + block))));
      for (let r = 0; r < half; r++) {
        for (let c = 0; c < n; c++) {
          const swapLeft = c < k && !(r === k && c === 0) || r === k && c === k;
          if (swapLeft || c > n - k) [result[r][c], result[r + half][c]] = [result[r + half][c], result[r][c]];
        }
      }
      return array(result);
    }

    const conjugateDot = (x, y) => x.reduce((sum, v, i) => math.add(sum, math.multiply(math.conj(v), y[i])), 0);
    const norm = v => v.reduce((n, x) => Math.hypot(n, math.abs(x)), 0);
    const scale = (v, k) => v.map(x => math.multiply(x, k));
    const asMatrix = cols => array(cols.length ? math.transpose(cols) : []);
    const identity = n => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => Number(i === j)));

    // One-sided Jacobi rotations orthogonalize A's columns and accumulate the right singular vectors.
    function decomposition(v, vectors = true) {
      const [m, n] = shape(v), k = Math.min(m, n);
      if (!k) return { sigma: [], left: [], right: [] };
      const a = numericRows(v);
      const max = a.reduce((max, row) => row.reduce((p, x) => Math.max(p, math.abs(x)), max), 0);
      if (!Number.isFinite(max)) throw new Error("SVD requires finite matrix entries");
      if (m < n) {
        const flipped = decomposition(array(math.transpose(a).map(row => row.map(x => math.conj(x)))), vectors);
        return { sigma: flipped.sigma, left: flipped.right, right: flipped.left };
      }
      const work = math.transpose(a).map(col => max ? col.map(x => math.divide(x, max)) : col);
      const right = vectors ? identity(n) : [];
      for (let sweep = 0; sweep < 80; sweep++) {
        let changed = false;
        for (let p = 0; p < n - 1; p++) for (let q = p + 1; q < n; q++) {
          const x = work[p], y = work[q], u = norm(x), w = norm(y);
          const cross = conjugateDot(x, y), magnitude = math.abs(cross);
          if (magnitude <= 4 * Number.EPSILON * u * w) continue;
          const tau = (w * w - u * u) / (2 * magnitude);
          const tangent = (tau < 0 ? -1 : 1) / (Math.abs(tau) + Math.hypot(1, tau));
          const c = 1 / Math.hypot(1, tangent), s = tangent * c;
          const phase = math.conj(math.divide(cross, magnitude));
          const rotate = cols => {
            const a = cols[p], b = scale(cols[q], phase);
            cols[p] = a.map((x, i) => math.subtract(math.multiply(c, x), math.multiply(s, b[i])));
            cols[q] = a.map((x, i) => math.add(math.multiply(s, x), math.multiply(c, b[i])));
          };
          rotate(work);
          if (vectors) rotate(right);
          changed = true;
        }
        if (!changed) break;
      }
      const order = work.map((col, i) => ({ i, magnitude: norm(col) })).sort((a, b) => b.magnitude - a.magnitude);
      const sigma = order.map(x => x.magnitude * max);
      if (!vectors) return { sigma };
      const cutoff = Number.EPSILON * Math.max(m, n) * order[0].magnitude;
      const left = order.filter(x => x.magnitude > cutoff).map(x => work[x.i].map(v => math.divide(v, x.magnitude)));
      // Complete the left basis for zero singular values and rectangular matrices.
      for (let i = 0; i < m && left.length < m; i++) {
        let basis = Array.from({ length: m }, (_, j) => Number(j === i));
        for (let pass = 0; pass < 2; pass++) {
          for (const u of left) {
            const projection = scale(u, conjugateDot(u, basis));
            basis = basis.map((x, j) => math.subtract(x, projection[j]));
          }
        }
        const length = norm(basis);
        if (length > 1e-10) left.push(scale(basis, 1 / length));
      }
      return { sigma, left, right: order.map(x => right[x.i]) };
    }
    define("svd", ([v, mode], count) => {
      const { sigma, left, right } = decomposition(v, count > 1);
      if (count <= 1) return column(sigma);
      const [m, n] = shape(v), k = sigma.length;
      const economy = mode === 0 || mode !== undefined && str(mode) === "econ";
      const u = economy ? left.slice(0, k) : left;
      const w = economy ? right.slice(0, k) : right;
      const s = filled((r, c) => r === c ? sigma[r] : 0)(economy ? k : m, economy ? k : n);
      return multi(count, [asMatrix(u), s, asMatrix(w)]);
    });

    function gradientSlice(values, spacing) {
      if (values.length < 2) return values.map(() => 0);
      const coordinates = flat(spacing);
      if (coordinates.length !== 1 && coordinates.length !== values.length) throw new Error("Spacing must match the dimension");
      return values.map((_, i) => {
        const lo = Math.max(0, i - 1), hi = Math.min(values.length - 1, i + 1);
        const delta = coordinates.length === 1 ? (hi - lo) * coordinates[0] : coordinates[hi] - coordinates[lo];
        return math.divide(math.subtract(values[hi], values[lo]), delta);
      });
    }
    define("gradient", ([v, h = 1, k = h], count) => {
      if (shape(v).includes(1)) return multi(count, [bySlices(v, dims(v), data => gradientSlice(data, h)), filled(() => 0)(...shape(v))]);
      return multi(count, [bySlices(v, 2, data => gradientSlice(data, h)), bySlices(v, 1, data => gradientSlice(data, k))]);
    });

    define("filter", ([num, den, signal, initial, dim], count) => {
      const denominator = flat(den), numerator = flat(num), a0 = denominator[0];
      if (!numerator.length || !denominator.length || math.abs(a0) === 0) throw new Error("Filter requires coefficients and nonzero a(1)");
      const order = Math.max(numerator.length, denominator.length) - 1;
      const b = Array.from({ length: order + 1 }, (_, i) => math.divide(numerator[i] ?? 0, a0));
      const a = Array.from({ length: order + 1 }, (_, i) => math.divide(denominator[i] ?? 0, a0));
      const d = dims(signal, dim), initialData = initial === undefined ? [] : flat(initial), final = [];
      const channels = d === 1 ? shape(signal)[1] : d === 2 ? shape(signal)[0] : flat(signal).length;
      if (initialData.length && initialData.length !== order && initialData.length !== order * channels)
        throw new Error("Initial conditions must match the filter order and channels");
      const output = bySlices(signal, d, samples => {
        const offset = initialData.length === order * channels && channels > 1 ? final.length * order : 0;
        const state = Array.from({ length: order }, (_, i) => initialData[offset + i] ?? 0);
        const values = samples.map(x => {
          const y = math.add(math.multiply(b[0], x), state[0] ?? 0);
          for (let i = 0; i < order; i++) {
            state[i] = math.subtract(math.add(state[i + 1] ?? 0, math.multiply(b[i + 1], x)), math.multiply(a[i + 1], y));
          }
          return y;
        });
        final.push(state);
        return values;
      });
      return multi(count, [output, d === 1 ? asMatrix(final) : array(final)]);
    });

    function quotientRemainder(a, b) {
      const remainder = a.slice(), count = Math.max(0, a.length - b.length + 1), quotient = [];
      for (let i = 0; i < count; i++) {
        const factor = math.divide(remainder[i], b[0]);
        quotient.push(factor);
        b.forEach((x, j) => { remainder[i + j] = math.subtract(remainder[i + j], math.multiply(factor, x)); });
      }
      return [quotient, remainder.slice(count)];
    }
    define("residue", ([b, a], count) => {
      const den = flat(a), num = flat(b);
      while (den.length && math.abs(den[0]) === 0) den.shift();
      if (!den.length) throw new Error("Denominator must be nonzero");
      const [direct, rem] = quotientRemainder(num, den);
      if (den.length === 1) return multi(count, [column([]), column([]), vector(direct)]);
      const groups = [];
      for (const p of flat(roots(vector(den)))) {
        const group = groups.find(g => math.abs(math.subtract(p, g.pole)) <= 2e-5 * Math.max(1, math.abs(p), math.abs(g.pole)));
        if (!group) groups.push({ pole: p, count: 1 });
        else { group.pole = math.divide(math.add(math.multiply(group.pole, group.count), p), ++group.count); }
      }
      const basis = [], poles = [];
      for (const { pole, count: multiplicity } of groups) {
        let polynomial = den;
        for (let i = 0; i < multiplicity; i++) {
          [polynomial] = quotientRemainder(polynomial, [1, math.unaryMinus(pole)]);
          basis.push(Array(den.length - 1 - polynomial.length).fill(0).concat(polynomial));
          poles.push(pole);
        }
      }
      const residual = Array(Math.max(0, den.length - 1 - rem.length)).fill(0).concat(rem);
      const residues = math.lusolve(math.transpose(basis), residual).flat();
      return multi(count, [column(residues), column(poles), vector(direct)]);
    });

    function combinations(v, k) {
      k = scalar(k);
      if (!Number.isSafeInteger(k) || k < 0) throw new Error("Selection size must be a nonnegative integer");
      const values = flat(v);
      if (values.length === 1) return math.combinations(values[0], k);
      const n = values.length;
      if (k > n) return array([]);
      limits(math.combinations(n, k), k);
      if (!k) return array([[]]);
      const indices = Array.from({ length: k }, (_, i) => i), result = [];
      while (true) {
        result.push(indices.map(i => values[i]));
        let position = k - 1;
        while (position >= 0 && indices[position] === n - k + position) position--;
        if (position < 0) return array(result);
        indices[position]++;
        for (let j = position + 1; j < k; j++) indices[j] = indices[j - 1] + 1;
      }
    }
    function primes(n) {
      n = Math.floor(scalar(n));
      if (!Number.isSafeInteger(n) || n > 1e7) throw new Error("Prime limit must be finite and at most 10000000");
      if (n < 2) return vector([]);
      const sieve = new Uint8Array(n + 1), result = [];
      for (let i = 2; i <= n; i++) {
        if (sieve[i]) continue;
        result.push(i);
        for (let j = i * i; j <= n; j += i) sieve[j] = 1;
      }
      limits(1, result.length);
      return vector(result);
    }

    const round = x => Math.sign(x) * Math.round(Math.abs(x));
    function castResult(a, b, value) {
      const type = is(a, "typed") ? a.type : is(b, "typed") ? b.type : null;
      return type ? cast(type, value) : value;
    }
    const binaryInteger = (a, b, fn) => castResult(a, b, element(a, b, (x, y) => {
      if (![x, y].every(Number.isSafeInteger)) throw new Error("Expected integer operands");
      return Number(fn(BigInt(x), BigInt(y)));
    }));
    const encode = (v, base, width = 0) => {
      if (!Number.isSafeInteger(width) || width < 0 || width > 1024) throw new Error("Invalid minimum width");
      const data = flat(v).map(x => {
        if (!Number.isSafeInteger(x)) throw new Error("Expected integers");
        const bits = is(v, "typed") ? Number(v.type.match(/\d+$/)?.[0]) : x >= -128 ? 8 : x >= -32768 ? 16 : x >= -2147483648 ? 32 : 64;
        const number = x < 0 ? BigInt.asUintN(bits, BigInt(x)) : BigInt(x);
        return number.toString(base).toUpperCase();
      });
      const digits = data.reduce((n, s) => Math.max(n, s.length), width);
      limits(data.length, digits);
      if (data.length <= 1) return (data[0] ?? "").padStart(digits, "0");
      return cast("char", array(data.map(s => Array.from(s.padStart(digits, "0")))));
    };
    const decode = (v, base) => {
      const strings = is(v, "typed") && v.type === "char" ? rows(v).map(row => row.join("")) : is(v, "cell") ? flat(v).map(str) : [str(v)];
      return column(strings.map(value => {
        const s = value.trim();
        const valid = base === 2 ? /^(?:0b)?[01]+$/i : /^(?:0x)?[\da-f]+$/i;
        if (!valid.test(s)) throw new Error("Invalid base-" + base + " digits");
        return parseInt(s.replace(base === 2 ? /^0b/i : /^0x/i, ""), base);
      }));
    };
    const phase = x => x / (2 * Math.PI) - Math.floor(x / (2 * Math.PI));
    simple({
      magic, expm: v => {
        const [m, n] = shape(v);
        if (m !== n) throw new Error("Matrix must be square");
        return m === 0 ? array([]) : array(math.expm(numericRows(v)).toArray());
      },
      orth: (v, tolerance) => {
        const { left, sigma } = decomposition(v);
        const tol = tolerance ?? Math.max(...shape(v)) * Number.EPSILON * (sigma[0] ?? 0);
        const cols = left.filter((_, i) => sigma[i] > tol);
        return cols.length ? asMatrix(cols) : array(fromFlat([], shape(v)[0], 0));
      },
      cond: (v, p = 2) => {
        if (p === 2) {
          const { sigma } = decomposition(v, false);
          return sigma.length ? sigma[0] / sigma.at(-1) || Infinity : 0;
        }
        if (p !== 1 && p !== Infinity && str(p) !== "fro") throw new Error("Unsupported condition-number norm");
        const a = numericRows(v);
        const matrixNorm = data => {
          if (str(p) === "fro") return norm(data.flat());
          const slices = p === 1 ? math.transpose(data) : data;
          return slices.reduce((max, row) => Math.max(max, row.reduce((sum, x) => sum + math.abs(x), 0)), 0);
        };
        let inverse;
        try { inverse = math.inv(a); } catch { return Infinity; }
        return matrixNorm(a) * matrixNorm(inverse);
      },
      nthroot: (v, degree) => element(v, degree, (x, n) => {
        if (x < 0 && (!Number.isInteger(n) || n % 2 === 0) || n === 0) throw new Error("No real root for these values");
        return (x < 0 ? -1 : 1) * Math.abs(x) ** (1 / n);
      }),
      hypot: (a, b) => element(a, b, (x, y) => Math.hypot(math.abs(x), math.abs(y))),
      deg2rad: v => map(v, x => x * (Math.PI / 180)), rad2deg: v => map(v, x => x * (180 / Math.PI)),
      factorial: v => map(v, x => {
        if (x < 0 || !Number.isInteger(x)) throw new Error("Expected nonnegative integer values");
        return x > 170 ? Infinity : math.factorial(x);
      }),
      nchoosek: combinations, primes,
      isprime: v => map(v, x => Number.isSafeInteger(x) && x > 1 && math.isPrime(x)),
      gcd: (a, b) => element(a, b, math.gcd), lcm: (a, b) => element(a, b, math.lcm),
      heaviside: v => map(v, x => Number.isNaN(x) ? NaN : x < 0 ? 0 : x > 0 ? 1 : 0.5),
      sinc: v => map(v, x => x === 0 ? 1 : Number.isInteger(x) ? 0 : Math.sin(Math.PI * x) / (Math.PI * x)),
      sawtooth: (v, width = 1) => element(v, width, (x, w) => {
        if (w < 0 || w > 1) throw new Error("Width must be between 0 and 1");
        const t = phase(x);
        return t < w ? 2 * t / w - 1 : 1 - 2 * (t - w) / (1 - w);
      }),
      square: (v, duty = 50) => element(v, duty, (x, d) => {
        if (d < 0 || d > 100) throw new Error("Duty cycle must be between 0 and 100");
        return phase(x) < d / 100 ? 1 : -1;
      }),
      idivide: (a, b, mode = "fix") => {
        const fn = { fix: Math.trunc, floor: Math.floor, ceil: Math.ceil, round }[str(mode)];
        if (!fn) throw new Error("Invalid integer division rounding mode");
        return castResult(a, b, element(a, b, (x, y) => fn(x / y)));
      },
      bitand: (a, b) => binaryInteger(a, b, (x, y) => x & y),
      bitor: (a, b) => binaryInteger(a, b, (x, y) => x | y),
      bitxor: (a, b) => binaryInteger(a, b, (x, y) => x ^ y),
      bitshift: (a, b) => binaryInteger(a, b, (x, y) => {
        const width = is(a, "typed") ? BigInt(a.type.match(/\d+$/)?.[0] ?? 53) : 53n;
        const shifted = y >= width ? 0n : y <= -width ? x < 0 ? -1n : 0n : y >= 0 ? x << y : x >> -y;
        return is(a, "typed") && a.type.startsWith("int") ? BigInt.asIntN(Number(width), shifted) : BigInt.asUintN(Number(width), shifted);
      }),
      dec2bin: (v, width) => encode(v, 2, width), bin2dec: v => decode(v, 2),
      dec2hex: (v, width) => encode(v, 16, width), hex2dec: v => decode(v, 16)
    });

    define("fminsearch", function* ([fn, initial, options], count, env) {
      const start = flat(initial);
      const n = start.length, size = shape(initial);
      if (!n || !start.every(Number.isFinite)) throw new Error("Expected a finite initial point");
      limits(n + 1, n);
      if (options !== undefined && !is(options, "struct")) throw new Error("Options must be a struct");
      const { TolX = 1e-7, TolFun = 1e-7, MaxIter = 200 * n, MaxFunEvals = 200 * n } = options?.data ?? {};
      if (![TolX, TolFun, MaxIter, MaxFunEvals].every(x => Number.isFinite(x) && x > 0)) throw new Error("Search limits and tolerances must be positive");
      let evaluations = 0, iterations = 0, converged = false;
      function* point(x) {
        const value = scalar(yield* call(fn, [array(fromFlat(x, ...size))], 1, env));
        evaluations++;
        if (typeof value !== "number") throw new Error("Objective must return a real scalar");
        return { x, value: Number.isNaN(value) ? Infinity : value };
      }
      const simplex = [yield* point(start)];
      for (let i = 0; i < n; i++) simplex.push(yield* point(start.map((x, j) => j !== i ? x : x === 0 ? 0.00025 : x * 1.05)));
      const order = (a, b) => a.value - b.value;
      while (iterations < MaxIter && evaluations < MaxFunEvals) {
        simplex.sort(order);
        const best = simplex[0], worst = simplex[n];
        if (simplex.every(v => Math.abs(v.value - best.value) <= TolFun &&
            v.x.every((x, j) => Math.abs(x - best.x[j]) <= TolX))) { converged = true; break; }
        const centroid = start.map((_, i) => simplex.slice(0, n).reduce((sum, v) => sum + v.x[i] / n, 0));
        const along = (target, alpha) => centroid.map((x, i) => x + alpha * (target[i] - x));
        const reflection = yield* point(along(worst.x, -1));
        if (reflection.value < best.value) {
          const expansion = yield* point(along(worst.x, -2));
          simplex[n] = expansion.value < reflection.value ? expansion : reflection;
        } else if (reflection.value < simplex[n - 1].value) simplex[n] = reflection;
        else {
          const outside = reflection.value < worst.value;
          const contraction = yield* point(along(worst.x, outside ? -0.5 : 0.5));
          if (contraction.value < (outside ? reflection.value : worst.value)) simplex[n] = contraction;
          else for (let i = 1; i <= n; i++) simplex[i] = yield* point(best.x.map((x, j) => x + 0.5 * (simplex[i].x[j] - x)));
        }
        iterations++;
      }
      const [best] = simplex.sort(order);
      return multi(count, [array(fromFlat(best.x, ...size)), best.value, Number(converged),
        model.tagged("struct", { iterations, funcCount: evaluations, algorithm: "Nelder-Mead simplex" })]);
    });
  }

  if (typeof module === "object" && module.exports) module.exports = addNumerics;
  else root.NumLabNumerics = addNumerics;
})(globalThis);
