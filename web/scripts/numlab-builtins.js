(function (root) {
  "use strict";

  const extensions = typeof module === "object" && module.exports
    ? [require("./numlab-arrays"), require("./numlab-numerics"), require("./numlab-control")]
    : [root.NumLabArrays, root.NumLabNumerics, root.NumLabControl];

  function makeBuiltins(math, model, session) {
    const { is, rows, shape, flat, scalar, array, vector, column, fromFlat, str, map, truth, binary, transpose, concat,
      limits, tagged, format, classOf, numericRows, call, solve } = model;
    const { workspace, functions, emit } = session;
    const builtins = new Map();
    const multi = (count, values) => count > 1 ? tagged("multi", values) : values[0];
    const define = (name, fn) => builtins.set(name, fn);
    define("input", session.input);
    const simple = entries => {
      for (const [name, fn] of Object.entries(entries)) define(name, args => fn(...args));
    };
    const dimensions = (m = 1, n) => is(m, "array") ? flat(m) : [scalar(m), n === undefined ? scalar(m) : scalar(n)];
    const filled = fn => (m, n) => {
      [m, n] = dimensions(m, n);
      limits(m, n);
      return array(Array.from({ length: m }, (_, r) => Array.from({ length: n }, (_, c) => fn(r, c))));
    };
    const seq = (a, b, n = 100) => {
      limits(1, n);
      return vector(Array.from({ length: n }, (_, k) => n === 1 || k === n - 1 ? b : a + (b - a) * k / (n - 1)));
    };
    const dims = (v, dim) => {
      const [m] = shape(v);
      return dim ?? (m === 1 ? 2 : 1);
    };
    function bySlices(v, dim, fn) {
      if (dim === 1) {
        const data = rows(v);
        const results = (data[0] || []).map((_, c) => fn(data.map(row => row[c])));
        return array(results.length ? results[0].map((_, r) => results.map(col => col[r])) : []);
      }
      if (dim === 2) return array(rows(v).map(fn));
      return map(v, x => fn([x])[0]);
    }
    const reduce = fn => (v, dim) => bySlices(v, dims(v, dim), a => [fn(a)]);
    const scan = (fn, init) => (v, dim) => bySlices(v, dims(v, dim), a => {
      let acc = init;
      return a.map(x => (acc = fn(acc, x)));
    });
    const fold = (fn, init) => a => a.reduce((acc, x) => fn(acc, typeof x === "boolean" ? +x : x), init);
    function diag(v, k = 0) {
      const [m, n] = shape(v);
      if (m === 1 || n === 1) {
        const a = flat(v), size = a.length + Math.abs(k);
        return filled((r, c) => c - r === k ? a[Math.min(r, c)] : 0)(size);
      }
      const start = Math.max(-k, 0), stop = Math.min(m, n - k), data = rows(v);
      return column(Array.from({ length: Math.max(0, stop - start) }, (_, i) => data[i + start][i + start + k]));
    }
    function rref(input) {
      const data = input.map(row => row.slice());
      const columns = data[0]?.length || 0;
      const tolerance = Number.EPSILON * Math.max(data.length, columns) *
        data.reduce((acc, row) => row.reduce((max, x) => Math.max(max, math.abs(x)), acc), 0);
      const pivots = [];
      for (let c = 0, r = 0; c < columns && r < data.length; c++) {
        let pivot = r;
        for (let i = r + 1; i < data.length; i++) if (math.abs(data[i][c]) > math.abs(data[pivot][c])) pivot = i;
        if (math.abs(data[pivot][c]) <= tolerance) continue;
        [data[r], data[pivot]] = [data[pivot], data[r]];
        const divisor = data[r][c];
        data[r] = data[r].map(x => math.divide(x, divisor));
        for (let i = 0; i < data.length; i++) if (i !== r) {
          const factor = data[i][c];
          data[i] = data[i].map((x, j) => math.subtract(x, math.multiply(factor, data[r][j])));
        }
        pivots.push(c);
        r++;
      }
      return { data, pivots };
    }
    function chol(v) {
      const [m, n] = shape(v), a = numericRows(v);
      if (m !== n) throw new Error("Matrix must be square");
      const r = fromFlat([], n, n);
      for (let i = 0; i < n; i++) for (let j = i; j < n; j++) {
        let value = a[i][j];
        for (let k = 0; k < i; k++) value = math.subtract(value, math.multiply(math.conj(r[k][i]), r[k][j]));
        if (i === j && !(math.re(value) > 0)) throw new Error("Matrix must be positive definite");
        r[i][j] = i === j ? math.sqrt(math.re(value)) : math.divide(value, r[i][i]);
      }
      return array(r);
    }
    const poly = roots => flat(roots).reduce((p, x) => {
      const next = [1];
      for (let j = 1; j <= p.length; j++)
        next.push(math.subtract(p[j] ?? 0, math.multiply(p[j - 1], x)));
      return next;
    }, [1]);
    const horner = (p, x) => p.reduce((acc, c) => math.add(math.multiply(acc, x), c), 0);
    function roots(coefficients) {
      const p = flat(coefficients);
      while (p.length && math.abs(p[0]) === 0) p.shift();
      if (p.length < 2) return column([]);
      const n = p.length - 1;
      const companion = filled((r, c) => r === 0 ? math.divide(math.unaryMinus(p[c + 1]), p[0]) : c === r - 1 ? 1 : 0)(n);
      return column(n === 1 ? [companion] : math.eigs(numericRows(companion)).values);
    }
    function conv(a, b) {
      const x = flat(a), y = flat(b);
      const out = new Array(Math.max(0, x.length + y.length - 1)).fill(0);
      x.forEach((u, i) => y.forEach((v, j) => { out[i + j] = math.add(out[i + j], math.multiply(u, v)); }));
      return shape(a)[1] === 1 && shape(b)[1] === 1 ? column(out) : vector(out);
    }
    function cumulativeArea(x, y, dim) {
      if (y === undefined) { y = x; x = undefined; }
      const xv = x === undefined ? null : flat(x);
      return bySlices(y, dims(y, dim), data => {
        let area = 0;
        return data.map((value, i) => {
          if (!i) return 0;
          const h = xv ? xv.length === 1 ? xv[0] : xv[i] - xv[i - 1] : 1;
          area = math.add(area, math.multiply(h / 2, math.add(data[i - 1], value)));
          return area;
        });
      });
    }
    function numfmt(pattern, values) {
      let index = 0;
      return str(pattern).replace(/\\([nrt\\])/g, (_, c) => ({ n: "\n", r: "\r", t: "\t", "\\": "\\" })[c])
        .replace(/%([-+ 0]*)(\d*)(?:\.(\d+))?([%dfsgeEicuxX])/g, (_, flags, width, precision, type) => {
          if (type === "%") return "%";
          const v = values[index++];
          if (v === undefined) return "";
          const digits = Math.min(100, Number(precision ?? 6));
          let text = type === "s" ? str(v) : type === "c" ? typeof v === "string" ? v : String.fromCodePoint(v)
            : type === "f" ? Number(v).toFixed(digits)
              : /e/i.test(type) ? Number(v).toExponential(digits)
                : type === "g" ? String(Number(Number(v).toPrecision(digits || 1)))
                  : /x/i.test(type) ? (Number(v) >>> 0).toString(16)
                    : type === "u" ? String(Number(v) >>> 0) : String(Math.trunc(v));
          if (/[EX]/.test(type)) text = text.toUpperCase();
          if (/[+ ]/.test(flags) && Number(v) >= 0 && type !== "s") text = (flags.includes("+") ? "+" : " ") + text;
          width = Math.min(4096, Number(width));
          if (flags.includes("-")) return text.padEnd(width);
          if (flags.includes("0") && /^[+ -]/.test(text)) return text[0] + text.slice(1).padStart(Math.max(0, width - 1), "0");
          return text.padStart(width, flags.includes("0") ? "0" : " ");
        });
    }
    function formatArgs(pattern, args) {
      const values = args.flatMap(v => typeof v === "string" || is(v, "str") ? [v] : flat(v));
      const count = (str(pattern).match(/%(?:%|[-+ 0]*\d*(?:\.\d+)?[%dfsgeEicuxX])/g) || []).filter(x => x !== "%%").length;
      if (!count || values.length <= count) return numfmt(pattern, values);
      let result = "";
      for (let i = 0; i < values.length && result.length < 200000; i += count) result += numfmt(pattern, values.slice(i, i + count));
      return result;
    }

    simple({
      zeros: filled(() => 0), ones: filled(() => 1), eye: filled((r, c) => +(r === c)), rand: filled(Math.random),
      randn: filled(() => Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random())),
      pi: () => Math.PI, e: () => Math.E, Inf: () => Infinity, NaN: () => NaN, eps: (x = 1) => Number.EPSILON * 2 ** Math.floor(Math.log2(Math.abs(x) || 1)),
      i: () => math.complex(0, 1), j: () => math.complex(0, 1),
      true: filled(() => true), false: filled(() => false), linspace: seq,
      logspace: (a, b, n = 50) => map(seq(a, b, n), x => 10 ** x),
      length: v => flat(v).length ? Math.max(...shape(v)) : 0, numel: v => flat(v).length, ndims: () => 2, isempty: v => !flat(v).length,
      reshape: (v, m, n) => {
        if (is(m, "array") && flat(m).length === 2 && n === undefined) [m, n] = flat(m);
        const data = flat(v);
        if (is(m, "array") && !flat(m).length) m = data.length / n;
        if (is(n, "array") && !flat(n).length) n = data.length / m;
        limits(m, n);
        if (m * n !== data.length) throw new Error("Reshape must preserve the number of elements");
        const result = fromFlat(data, m, n);
        return is(v, "cell") ? tagged("cell", result) : array(result);
      },
      repmat: (v, m, n = m) => {
        if (is(m, "array")) [m, n] = flat(m);
        const [r, c] = shape(v), data = rows(v);
        return filled((i, j) => data[i % r][j % c])(r * m, c * n);
      },
      cat: (dim, ...args) => {
        if (dim !== 1 && dim !== 2) throw new Error("Concatenation supports dimensions 1 and 2");
        return concat(args, dim);
      },
      horzcat: (...v) => concat(v, 2), vertcat: (...v) => concat(v, 1), transpose, ctranspose: v => transpose(v, true),
      diag, trace: v => { const a = numericRows(v); return a.reduce((sum, row, i) => math.add(sum, row[i] ?? 0), 0); },
      triu: (v, k = 0) => array(rows(v).map((row, r) => row.map((x, c) => c - r >= k ? x : 0))),
      tril: (v, k = 0) => array(rows(v).map((row, r) => row.map((x, c) => c - r <= k ? x : 0))),
      fliplr: v => array(rows(v).map(row => row.slice().reverse())), flipud: v => array(rows(v).slice().reverse()),
      sum: reduce(fold(math.add, 0)), prod: reduce(fold(math.multiply, 1)), cumsum: scan(math.add, 0), cumprod: scan(math.multiply, 1),
      mean: reduce(a => math.divide(fold(math.add, 0)(a), a.length)), median: reduce(a => math.median(a)),
      std: (v, weight = 0, dim) => reduce(a => a.length === 1 ? 0 : math.std(a, weight ? "uncorrected" : "unbiased"))(v, dim),
      var: (v, weight = 0, dim) => reduce(a => a.length === 1 ? 0 : math.variance(a, weight ? "uncorrected" : "unbiased"))(v, dim),
      any: reduce(a => a.some(truth)), all: reduce(a => a.every(truth)),
      norm: (v, p = 2) => math.norm(shape(v).includes(1) ? flat(v) : numericRows(v), str(p) === "fro" ? "fro" : p),
      det: v => math.det(numericRows(v)), inv: v => array(math.inv(numericRows(v))), pinv: v => array(math.pinv(numericRows(v))),
      rank: v => rref(numericRows(v)).pivots.length, chol, kron: (a, b) => array(math.kron(numericRows(a), numericRows(b))),
      null: v => {
        const { data, pivots } = rref(numericRows(v));
        const [, n] = shape(v);
        const free = Array.from({ length: n }, (_, c) => c).filter(c => !pivots.includes(c));
        const basis = free.map(c => Array.from({ length: n }, (_, k) => k === c ? 1 : pivots.includes(k) ? math.unaryMinus(data[pivots.indexOf(k)][c]) : 0));
        const orthogonal = [];
        for (const col of basis) {
          let next = col;
          for (const q of orthogonal) {
            const projection = math.dot(q, next);
            next = next.map((x, k) => math.subtract(x, math.multiply(q[k], projection)));
          }
          const norm = math.norm(next);
          orthogonal.push(next.map(x => math.divide(x, norm)));
        }
        return array(fromFlat(orthogonal.flat(), n, free.length));
      },
      dot: (a, b) => shape(a).includes(1) && shape(b).includes(1) ? math.dot(flat(a), flat(b))
        : reduce(fold(math.add, 0))(binary(".*", map(a, math.conj), b)),
      cross: (a, b) => {
        if (shape(a).includes(1) && shape(b).includes(1)) {
          const result = math.cross(flat(a), flat(b));
          return shape(a)[0] === 1 ? vector(result) : column(result);
        }
        const [m, n] = shape(a);
        if (m === 3 && shape(b)[0] === m && shape(b)[1] === n)
          return array(fromFlat(math.transpose(rows(a)).flatMap((col, i) => math.cross(col, math.transpose(rows(b))[i])), m, n));
        if (n === 3 && shape(b)[0] === m && shape(b)[1] === n) return array(rows(a).map((row, r) => math.cross(row, rows(b)[r])));
        throw new Error("Cross product requires a dimension of length three");
      },
      mldivide: solve, mrdivide: (a, b) => binary("/", a, b),
      polyfit: (x, y, n) => {
        const xs = flat(x), ys = flat(y);
        limits(xs.length, n + 1);
        if (xs.length !== ys.length || xs.length <= n) throw new Error("Polynomial fit requires matching samples and more points than the degree");
        const design = xs.map(value => Array.from({ length: n + 1 }, (_, j) => value ** (n - j)));
        const { Q, R } = math.qr(design);
        const qty = math.multiply(math.transpose(Q), ys).slice(0, n + 1);
        return vector(math.usolve(R.slice(0, n + 1), qty).flat());
      },
      polyval: (p, x) => map(x, v => horner(flat(p), v)), roots, poly: v => vector(poly(v)), conv,
      interp1: (x, y, query, method = "linear", outside = NaN) => {
        const points = flat(x).map((u, i) => [u, flat(y)[i]]).sort((a, b) => a[0] - b[0]);
        if (points.length < 2 || flat(y).length !== points.length) throw new Error("Interpolation requires matching vectors with at least two samples");
        if (!["linear", "nearest", "previous", "next"].includes(str(method))) throw new Error("Unsupported interpolation method");
        return map(query, q => {
          let k = points.findIndex(([u]) => u >= q);
          if (k < 0 || q < points[0][0]) {
            if (str(outside) !== "extrap") return outside;
            k = k < 0 ? points.length - 1 : 1;
          }
          if (points[k][0] === q) return points[k][1];
          const [a, u] = points[k - 1], [b, v] = points[k];
          const fraction = (q - a) / (b - a);
          if (str(method) === "nearest") return fraction < .5 ? u : v;
          if (str(method) === "previous") return u;
          if (str(method) === "next") return v;
          return math.add(u, math.multiply(fraction, math.subtract(v, u)));
        });
      },
      cumtrapz: cumulativeArea,
      trapz: (x, y, dim) => {
        const v = y === undefined ? x : y;
        const d = dims(v, dim);
        return bySlices(cumulativeArea(x, y, d), d, data => [data.at(-1) ?? 0]);
      },
      diff: (v, n = 1, dim) => {
        limits(1, n);
        const d = dims(v, dim);
        for (let i = 0; i < n; i++) v = bySlices(v, d, data => data.slice(1).map((x, j) => math.subtract(x, data[j])));
        return v;
      },
      format: mode => { session.setFormat(mode === undefined ? undefined : str(mode)); },
      disp: v => { emit(format(v, true) + "\n"); },
      fprintf: (pattern, ...v) => { emit(formatArgs(pattern, v)); },
      sprintf: (pattern, ...v) => formatArgs(pattern, v),
      num2str: (v, fmt) => {
        if (typeof v === "string") return v;
        const trim = text => text.replace(/(\.\d*?)0+(?=e|$)/, "$1").replace(/\.(?=e|$)/, "");
        const number = x => {
          if (typeof fmt === "string" || is(fmt, "str")) return numfmt(fmt, [x]);
          if (typeof x === "boolean") x = Number(x);
          if (x?.isComplex) return number(x.re) + (x.im < 0 ? "-" : "+") + number(Math.abs(x.im)) + "i";
          if (fmt === undefined || !Number.isFinite(x)) return trim(model.realText(x));
          if (!Number.isInteger(fmt) || fmt < 1 || fmt > 100) throw new Error("Precision must be an integer from 1 to 100");
          return trim(x.toPrecision(fmt)).replace(/e([+-])(\d)$/, (_, sign, digit) => "e" + sign + "0" + digit);
        };
        const data = rows(v).map(row => row.map(number));
        return data.map(row => row.join(fmt === undefined || typeof fmt === "number" ? "  " : "").trim()).join("\n");
      },
      mat2str: (v, precision = 10) => {
        const text = rows(v).map(row => row.map(x => typeof x === "number" && Number.isFinite(x)
          ? String(Number(x.toPrecision(Math.max(1, Math.min(17, precision))))) : format(x)).join(" ")).join("; ");
        return is(v, "array") ? "[" + text + "]" : text;
      },
      str2double: v => {
        const text = str(v).trim();
        if (/^[+-]?inf$/i.test(text)) return text.startsWith("-") ? -Infinity : Infinity;
        return text && /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ? Number(text) : NaN;
      },
      str2num: v => {
        const text = str(v).trim().replace(/^\[|\]$/g, "");
        if (!/^[\d\s.,;+eE-]+$/.test(text)) return array([]);
        const data = text.split(";").map(row => row.trim().split(/[\s,]+/).map(Number));
        return data.every(row => row.length === data[0].length && row.every(Number.isFinite)) ? array(data) : array([]);
      },
      strcat: (...v) => v.map(x => typeof x === "string" ? x.trimEnd() : str(x)).join(""),
      strsplit: (v, delimiter) => tagged("cell", [delimiter === undefined ? str(v).trim().split(/\s+/) : str(v).split(str(delimiter))]),
      strrep: (v, from, to) => str(v).split(str(from)).join(str(to)),
      upper: v => is(v, "str") ? tagged("str", str(v).toUpperCase()) : str(v).toUpperCase(),
      lower: v => is(v, "str") ? tagged("str", str(v).toLowerCase()) : str(v).toLowerCase(),
      strcmp: (a, b) => str(a) === str(b), strcmpi: (a, b) => str(a).toLowerCase() === str(b).toLowerCase(),
      num2cell: v => tagged("cell", rows(v).map(row => row.slice())),
      isfield: (v, field) => is(v, "struct") && Object.hasOwn(v.data, str(field)),
      fieldnames: v => tagged("cell", Object.keys(v.data).map(name => [name])),
      clc: session.clc,
      isnumeric: v => /^(double|single|u?int(8|16|32))$/.test(classOf(v)), ischar: v => classOf(v) === "char", islogical: v => classOf(v) === "logical",
      iscell: v => is(v, "cell"), isstruct: v => is(v, "struct"),
      error: (message, ...v) => { throw new Error(formatArgs(message, v)); },
      warning: (message, ...v) => { emit("Warning: " + formatArgs(message, v) + "\n"); }
    });
    for (const name of ["abs", "sign", "sqrt", "exp", "log", "log10", "log2", "sin", "cos", "tan", "asin", "acos", "atan",
      "sinh", "cosh", "tanh", "floor", "ceil", "round", "fix", "real", "imag", "conj", "angle"]) {
      const fn = math[({ real: "re", imag: "im", angle: "arg" })[name] || name];
      define(name, ([v, places]) => map(v, x => places === undefined ? fn(x) : fn(x, places)));
    }
    for (const [name, fn] of Object.entries({ atan2: math.atan2, mod: math.mod, rem: (a, b) => b === 0 ? NaN : a % b }))
      define(name, ([a, b]) => model.element(a, b, fn));
    define("size", ([v, dim], count) => {
      const size = shape(v);
      return dim === undefined ? count > 1 ? tagged("multi", size) : vector(size) : size[dim - 1] ?? 1;
    });
    define("tic", (_, count) => {
      const start = session.tic();
      if (count) return start;
    });
    define("toc", ([start], count) => {
      const elapsed = session.toc(start);
      if (count) return elapsed;
      emit("Elapsed time is " + format(elapsed) + " seconds.\n");
    });
    for (const name of ["max", "min"]) define(name, ([v, second, dim], count) => {
      if (second !== undefined && flat(second).length) return model.element(v, second, math[name]);
      const d = dims(v, dim);
      const value = data => data.length ? data.reduce((a, b) => (name === "max" ? math.compare(b, a) > 0 : math.compare(b, a) < 0) ? b : a) : NaN;
      return multi(count, [bySlices(v, d, a => [value(a)]), bySlices(v, d, a => [a.indexOf(value(a)) + 1])]);
    });
    define("sort", ([v, dim, direction], count) => {
      if (typeof dim === "string" || is(dim, "str")) { direction = dim; dim = undefined; }
      const order = a => a.map((x, i) => ({ x, i })).sort((b, c) => math.compare(b.x, c.x) * (str(direction) === "descend" ? -1 : 1));
      return multi(count, [bySlices(v, dims(v, dim), a => order(a).map(b => b.x)), bySlices(v, dims(v, dim), a => order(a).map(b => b.i + 1))]);
    });
    define("find", ([v, limit, direction], count) => {
      let indices = flat(v).flatMap((x, i) => truth(x) ? [i] : []);
      if (limit !== undefined) indices = limit === 0 ? [] : str(direction) === "last" ? indices.slice(-limit) : indices.slice(0, limit);
      const [m] = shape(v);
      if (count > 1) return tagged("multi", [column(indices.map(i => i % m + 1)), column(indices.map(i => Math.floor(i / m) + 1)), column(indices.map(i => flat(v)[i]))]);
      return (m === 1 ? vector : column)(indices.map(i => i + 1));
    });
    define("eig", ([v], count) => {
      const result = math.eigs(numericRows(v));
      const d = flat(array([result.values]));
      return count > 1 ? tagged("multi", [array(math.transpose(result.eigenvectors.map(pair => pair.vector))), diag(vector(d))]) : column(d);
    });
    define("lu", ([v], count) => {
      const { L, U, p } = math.lup(numericRows(v));
      const left = count < 3 ? L.map((_, i) => L[p.indexOf(i)]) : L;
      return multi(count, [array(left), array(U), filled((r, c) => +(p[r] === c))(p.length)]);
    });
    define("qr", ([v], count) => {
      const { Q, R } = math.qr(numericRows(v));
      return count > 1 ? tagged("multi", [array(Q), array(R)]) : array(R);
    });
    define("deconv", ([a, b], count) => {
      const r = flat(a), d = flat(b);
      if (!d.length || !math.abs(d[0])) throw new Error("Invalid divisor polynomial");
      const q = [];
      for (let i = 0; i <= r.length - d.length; i++) {
        const value = math.divide(r[i], d[0]); q.push(value);
        d.forEach((x, j) => { r[i + j] = math.subtract(r[i + j], math.multiply(x, value)); });
      }
      return multi(count, [vector(q), vector(r)]);
    });
    for (const name of ["fft", "ifft"]) define(name, ([v, n, dim]) => bySlices(v, dims(v, dim), data => {
      if (n === undefined || is(n, "array") && !flat(n).length) n = data.length;
      limits(1, n);
      return n ? math[name](Array.from({ length: n }, (_, k) => data[k] ?? 0)) : [];
    }));
    define("clear", (names, _, env) => {
      if (!names.length || names.includes("all")) { env.clear(); if (env === workspace) functions.clear(); }
      else for (const name of names) env.delete(str(name));
    });
    define("exist", ([name, type], _, env) => env.has(str(name)) ? 1
      : str(type) === "var" ? 0 : functions.has(str(name)) ? 2 : builtins.has(str(name)) ? 5 : 0);
    define("who", (_, count, env) => {
      if (count) return tagged("cell", [[...env.keys()]]);
      emit([...env.keys()].join("  ") + "\n");
    });
    define("whos", (_, count, env) => {
      const items = [...env].map(([name, v]) => ({ name, size: vector(shape(v)), class: classOf(v) }));
      if (count) return items.length === 1 ? tagged("struct", items[0]) : tagged("cell", [items.map(item => tagged("struct", item))]);
      emit("Name                 Size        Class\n" + items.map(item =>
        item.name.padEnd(21) + flat(item.size).join("x").padEnd(12) + item.class).join("\n") + "\n");
    });

    define("fzero", function* ([fn, interval], _, env) {
      function* evalAt(x) { return scalar(yield* call(fn, [x], 1, env)); }
      const ends = flat(interval);
      let [a, b] = ends, fa = yield* evalAt(a), fb;
      if (!fa) return a;
      if (b === undefined) {
        let step = Math.max(.01, Math.abs(a) / 50);
        for (let i = 0; i < 50; i++, step *= 1.6) {
          b = a + step; fb = yield* evalAt(b);
          if (fa * fb <= 0) break;
          b = a - step; fb = yield* evalAt(b);
          if (fa * fb <= 0) break;
        }
      } else fb = yield* evalAt(b);
      if (!Number.isFinite(fa * fb) || fa * fb > 0) throw new Error("Root must be bracketed by a sign change");
      for (let k = 0; k < 100; k++) {
        const mid = (a + b) / 2, fm = yield* evalAt(mid);
        if (!fm || Math.abs(b - a) <= 1e-12 * Math.max(1, Math.abs(mid))) return mid;
        if (fa * fm < 0) b = mid;
        else { a = mid; fa = fm; }
      }
      throw new Error("Root solve did not converge");
    });
    define("integral", function* ([fn, a, b], _, env) {
      function* f(x) {
        const y = scalar(yield* call(fn, [x], 1, env));
        if (!Number.isFinite(y)) throw new Error("Integrand must be finite on the interval");
        return y;
      }
      function* adapt(a, b, fa, fm, fb, whole, tolerance, depth) {
        const mid = (a + b) / 2, l = yield* f((a + mid) / 2), r = yield* f((mid + b) / 2);
        const left = (mid - a) * (fa + 4 * l + fm) / 6, right = (b - mid) * (fm + 4 * r + fb) / 6;
        const error = left + right - whole;
        if (!depth || Math.abs(error) <= 15 * tolerance) return left + right + error / 15;
        return (yield* adapt(a, mid, fa, l, fm, left, tolerance / 2, depth - 1)) +
          (yield* adapt(mid, b, fm, r, fb, right, tolerance / 2, depth - 1));
      }
      if (!Number.isFinite(a) || !Number.isFinite(b)) throw new Error("Integral bounds must be finite");
      const fa = yield* f(a), fm = yield* f((a + b) / 2), fb = yield* f(b);
      const whole = (b - a) * (fa + 4 * fm + fb) / 6;
      return yield* adapt(a, b, fa, fm, fb, whole, 1e-9 * Math.max(1, Math.abs(whole)), 20);
    });
    define("ode45", function* ([fn, span, initial], count, env) {
      const targets = flat(span);
      if (targets.length < 2 || !targets.every(Number.isFinite)) throw new Error("Specify at least two finite integration times");
      const direction = Math.sign(targets.at(-1) - targets[0]);
      if (!direction || targets.some((v, i) => i && (v - targets[i - 1]) * direction <= 0)) throw new Error("Integration times must be strictly monotonic");
      let t = targets[0], y = flat(initial);
      const times = [t], series = [y];
      let step = (targets.at(-1) - t) / 25, iterations = 0;
      const table = [
        [1 / 5, [1 / 5]], [3 / 10, [3 / 40, 9 / 40]], [4 / 5, [44 / 45, -56 / 15, 32 / 9]],
        [8 / 9, [19372 / 6561, -25360 / 2187, 64448 / 6561, -212 / 729]],
        [1, [9017 / 3168, -355 / 33, 46732 / 5247, 49 / 176, -5103 / 18656]],
        [1, [35 / 384, 0, 500 / 1113, 125 / 192, -2187 / 6784, 11 / 84]]
      ];
      for (const target of targets.slice(1)) {
        while ((target - t) * direction > 0) {
          if (++iterations > 50000 || t + step === t) throw new Error("ODE solver could not reach the requested time");
          const h = Math.abs(step) > Math.abs(target - t) ? target - t : step;
          function* evaluate(time, state) {
            const result = flat(yield* call(fn, [time, column(state)], 1, env));
            if (result.length !== y.length || !result.every(Number.isFinite)) throw new Error("ODE derivative must match the initial state and be finite");
            return result;
          }
          const stages = [yield* evaluate(t, y)];
          const advance = weights => y.map((v, i) => v + h * weights.reduce((sum, w, j) => sum + w * stages[j][i], 0));
          for (const [c, weights] of table) stages.push(yield* evaluate(t + c * h, advance(weights)));
          const next = advance(table.at(-1)[1]);
          const estimate = advance([5179 / 57600, 0, 7571 / 16695, 393 / 640, -92097 / 339200, 187 / 2100, 1 / 40]);
          const error = next.reduce((worst, value, i) => Math.max(worst,
            Math.abs(value - estimate[i]) / (1e-8 + 1e-6 * Math.max(Math.abs(y[i]), Math.abs(value)))), 0);
          if (error <= 1) {
            t = h === target - t ? target : t + h; y = next;
            if (targets.length === 2 || t === target) { times.push(t); series.push(y); }
          }
          step = h * Math.min(5, Math.max(.2, .9 * error ** -.2));
        }
      }
      return multi(count, [column(times), array(series)]);
    });

    const axis = () => {
      const fig = session.figure();
      return fig.axes[fig.active] ??= { series: [], grid: false };
    };
    simple({
      figure: id => { if (id === undefined) session.newFigure(); else session.figure(typeof id === "string" ? Number(id) : id); },
      close: id => { session.close(is(id, "str") ? str(id) : id); },
      hold: mode => { const axes = axis(); axes.hold = mode === undefined ? !axes.hold : str(mode) === "on"; },
      grid: mode => { const axes = axis(); axes.grid = mode === undefined ? !axes.grid : str(mode) === "on"; },
      subplot: (m, n, index) => {
        if (![m, n, index].every(Number.isInteger) || Math.min(m, n, index) < 1 || index > m * n || m * n > 100) throw new Error("Invalid subplot");
        const fig = session.figure();
        fig.grid = [m, n]; fig.active = index;
      },
      title: label => { axis().title = str(label); }, xlabel: label => { axis().xlabel = str(label); }, ylabel: label => { axis().ylabel = str(label); },
      legend: (...labels) => { axis().legend = labels.map(str); },
      axis: value => { if (value !== undefined && typeof value !== "string") { const v = flat(value); axis().xlim = v.slice(0, 2); axis().ylim = v.slice(2); } },
      xlim: value => { axis().xlim = flat(value); }, ylim: value => { axis().ylim = flat(value); }
    });
    for (const kind of ["plot", "stem", "bar", "semilogx", "semilogy", "loglog"]) define(kind, args => {
      const axes = axis();
      if (!axes.hold) axes.series = [];
      const v = x => is(x, "str") || typeof x === "string";
      while (args.length) {
        const first = args.shift();
        const paired = args.length && !v(args[0]);
        const second = paired ? args.shift() : first;
        const spec = args.length && v(args[0]) ? str(args.shift()) : "";
        const cols = x => shape(x).includes(1) ? [flat(x)] : math.transpose(rows(x));
        const ys = cols(second), xs = paired ? cols(first) : [];
        ys.forEach((y, k) => {
          const x = xs[k] ?? xs[0] ?? y.map((_, j) => j + 1);
          if (x.length !== y.length) throw new Error("Plot vectors must have the same length");
          axes.series.push({ kind, spec, x: x.map(value => math.re(value)), y: y.map(value => math.re(value)) });
        });
      }
    });
    const api = { simple, define, multi, bySlices, dims, filled, roots, poly, horner, conv,
      invoke: (name, args) => builtins.get(name)(args, 0),
      currentFigure: () => session.figure() };
    for (const extend of extensions) extend(math, model, api);
    return builtins;
  }
  if (typeof module === "object" && module.exports) module.exports = makeBuiltins;
  else root.NumLabBuiltins = makeBuiltins;
})(globalThis);
