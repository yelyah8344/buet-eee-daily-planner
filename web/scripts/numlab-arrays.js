(function (root) {
  "use strict";

  function addArrays(math, model, api) {
    const { is, classOf, shape, rows, flat, scalar, array, vector, column, fromFlat, str, cast,
      call, concat, limits, tagged, truth } = model;
    const { simple, define, multi, dims, bySlices, filled } = api;
    const text = v => typeof v === "string" || is(v, "str");
    const chars = (v, value) => is(v, "str") ? tagged("str", value) : value;
    const isVector = v => shape(v).includes(1);
    const sameShape = (v, data) => {
      if (is(v, "cell")) return tagged("cell", data);
      if (is(v, "typed")) return cast(v.type, array(data));
      if (typeof v === "string" && data.length === 1) return data[0].join("");
      return array(data);
    };
    const shift = (i, k, n) => ((i - k) % n + n) % n;
    function rotate(v, count = 1) {
      if (!Number.isInteger(count)) throw new Error("Rotation count must be an integer");
      const [m, n] = shape(v), data = rows(v);
      const turn = shift(0, -count, 4);
      if (turn === 0) return v;
      if (turn === 2) return sameShape(v, data.slice().reverse().map(row => row.slice().reverse()));
      return sameShape(v, fromFlat([], n, m).map((row, r) => row.map((_, c) =>
        turn === 1 ? data[c][n - 1 - r] : data[m - 1 - c][r])));
    }
    function circular(v, amount, dim) {
      const [m, n] = shape(v);
      const shifts = dim === undefined && flat(amount).length > 1 ? flat(amount)
        : (dim ?? dims(v)) === 1 ? [scalar(amount), 0] : (dim ?? dims(v)) === 2 ? [0, scalar(amount)] : [0, 0];
      if (shifts.length > 2 || !shifts.every(Number.isInteger) || dim !== undefined && (!Number.isInteger(dim) || dim < 1))
        throw new Error("Use integer shifts and a positive integer dimension");
      const data = rows(v);
      return sameShape(v, data.map((row, r) => row.map((_, c) => data[shift(r, shifts[0], m)][shift(c, shifts[1], n)])));
    }

    // Use exact keys for set membership and the same ordering for each set operation.
    const key = v => JSON.stringify(Array.isArray(v) ? ["row", v.map(key)]
      : text(v) ? ["text", str(v)] : v?.isComplex && v.im !== 0 ? ["complex", key(v.re), key(v.im)]
        : ["number", String(Number(v?.isComplex ? v.re : v))]);
    function compare(a, b) {
      if (text(a) && text(b)) return str(a) < str(b) ? -1 : str(a) > str(b) ? 1 : 0;
      if (a?.isComplex || b?.isComplex) return compare(math.abs(a), math.abs(b)) || compare(math.arg(a), math.arg(b));
      if (Number.isNaN(a)) return Number.isNaN(b) ? 0 : 1;
      if (Number.isNaN(b)) return -1;
      return a < b ? -1 : a > b ? 1 : 0;
    }
    const order = (a, b, columns) => {
      for (const c of columns) {
        const difference = compare(a[Math.abs(c) - 1], b[Math.abs(c) - 1]);
        if (difference) return Math.sign(c) * difference;
      }
      return 0;
    };
    const rowColumns = n => Array.from({ length: n }, (_, i) => i + 1);
    const entriesOf = (v, byRow) => byRow ? rows(v) : flat(v);
    const orderOf = (byRow, v) => byRow ? (a, b) => order(a, b, rowColumns(shape(v)[1])) : compare;
    function collect(values, last = false) {
      const result = new Map();
      values.forEach((value, i) => {
        const id = key(value), index = i + 1;
        if (!result.has(id) || last) result.set(id, { id, value, index });
      });
      return result;
    }
    const rebuild = (values, byRow, v, rowVector) => sameShape(v, byRow ? values : rowVector ? [values] : values.map(x => [x]));
    function setOptions(args) {
      const options = args.map(str);
      if (options.some(x => !["rows", "stable", "sorted", "first", "last"].includes(x))) throw new Error("Invalid set option");
      return { byRow: options.includes("rows"), stable: options.includes("stable"), last: options.includes("last") };
    }
    define("unique", ([v, ...options], count) => {
      const { byRow, stable, last } = setOptions(options);
      const values = entriesOf(v, byRow), entries = [...collect(values, last).values()];
      const cmp = orderOf(byRow, v);
      if (!stable) entries.sort((a, b) => cmp(a.value, b.value));
      const index = new Map(entries.map(({ id }, i) => [id, i + 1]));
      return multi(count, [rebuild(entries.map(x => x.value), byRow, v, shape(v)[0] === 1),
        column(entries.map(x => x.index)), column(values.map(x => index.get(key(x))))]);
    });
    for (const operation of ["ismember", "setdiff", "union", "intersect"]) define(operation, ([a, b, ...options], count) => {
      const { byRow, stable } = setOptions(options);
      if (byRow && shape(a)[1] !== shape(b)[1] && flat(a).length && flat(b).length) throw new Error("Column counts must agree");
      const left = entriesOf(a, byRow), right = entriesOf(b, byRow), second = collect(right);
      if (operation === "ismember") {
        const indices = left.map(value => second.get(key(value))?.index ?? 0);
        const size = byRow ? [left.length, 1] : shape(a);
        return multi(count, [array(fromFlat(indices.map(Boolean), ...size)), array(fromFlat(indices, ...size))]);
      }
      const first = collect(left);
      let entries = [...first.values()];
      if (operation === "setdiff") entries = entries.filter(x => !second.has(x.id));
      if (operation === "intersect") entries = entries.filter(x => second.has(x.id));
      if (operation === "union") entries.push(...[...second.values()].filter(x => !first.has(x.id)));
      const cmp = orderOf(byRow, left.length ? a : b);
      if (!stable) entries.sort((x, y) => cmp(x.value, y.value));
      const i = entries.filter(x => first.has(x.id)).map(x => first.get(x.id).index);
      const j = entries.filter(x => second.has(x.id) && (operation !== "union" || !first.has(x.id))).map(x => second.get(x.id).index);
      const rowVector = shape(a)[0] === 1 && (operation === "setdiff" || shape(b)[0] === 1);
      return multi(count, [rebuild(entries.map(x => x.value), byRow, a, rowVector), column(i), column(j)]);
    });
    define("sortrows", ([v, cols], count) => {
      const n = shape(v)[1], keys = cols === undefined ? rowColumns(n) : flat(cols);
      if (keys.some(c => !Number.isInteger(c) || !c || Math.abs(c) > n)) throw new Error("Invalid sort column");
      const data = rows(v).map((row, i) => ({ row, index: i + 1 })).sort((a, b) => order(a.row, b.row, keys));
      return multi(count, [sameShape(v, data.map(x => x.row)), column(data.map(x => x.index))]);
    });
    define("mode", ([v, dim], count) => {
      const results = [];
      const mode = bySlices(v, dims(v, dim), values => {
        const counts = new Map();
        for (const value of values) {
          const id = key(value);
          if (!counts.has(id)) counts.set(id, { value, frequency: 0 });
          counts.get(id).frequency++;
        }
        const ordered = [...counts.values()].sort((a, b) => b.frequency - a.frequency || compare(a.value, b.value));
        const frequency = ordered[0]?.frequency ?? 0;
        results.push({ frequency, tied: column(ordered.filter(x => x.frequency === frequency).map(x => x.value)) });
        return [ordered[0]?.value ?? NaN];
      });
      return multi(count, [mode, array(fromFlat(results.map(x => x.frequency), ...shape(mode))),
        tagged("cell", fromFlat(results.map(x => x.tied), ...shape(mode)))]);
    });

    function binIndex(edges, v, separateLast) {
      if (Number.isNaN(v) || v < edges[0] || v > edges.at(-1)) return 0;
      if (v === edges.at(-1)) return edges.length - Number(!separateLast);
      let lo = 0, hi = edges.length - 1;
      while (hi - lo > 1) {
        const mid = Math.floor((lo + hi) / 2);
        if (v < edges[mid]) hi = mid;
        else lo = mid;
      }
      return lo + 1;
    }
    function edgesFor(edges) {
      const values = flat(edges);
      if (values.length < 2 || values.some((x, i) => Number.isNaN(x) || i && x <= values[i - 1]))
        throw new Error("Bin edges must increase strictly");
      return values;
    }
    define("histc", ([v, edges, dim], count) => {
      const e = edgesFor(edges);
      const bins = rows(v).map(row => row.map(x => binIndex(e, x, true)));
      const result = bySlices(array(bins), dims(v, dim), items => {
        const counts = Array(e.length).fill(0);
        for (const index of items) if (index) counts[index - 1]++;
        return counts;
      });
      return multi(count, [result, array(bins)]);
    });
    define("histcounts", ([v, edges], count) => {
      const values = flat(v);
      let e;
      if (edges !== undefined && flat(edges).length > 1) e = edgesFor(edges);
      else {
        const finite = values.filter(Number.isFinite);
        let min = finite.reduce((a, b) => Math.min(a, b), Infinity);
        let max = finite.reduce((a, b) => Math.max(a, b), -Infinity);
        if (!finite.length) { min = 0; max = 1; }
        if (min === max) { min -= 0.5; max += 0.5; }
        const bins = edges === undefined ? Math.max(1, Math.ceil(Math.log2(finite.length || 1) + 1)) : scalar(edges);
        if (bins < 1) throw new Error("Number of bins must be positive");
        limits(1, bins + 1);
        e = Array.from({ length: bins + 1 }, (_, i) => i === bins ? max : min + (max - min) * i / bins);
      }
      const indices = values.map(x => binIndex(e, x, false));
      const totals = Array(e.length - 1).fill(0);
      for (const i of indices) if (i) totals[i - 1]++;
      return multi(count, [vector(totals), vector(e), array(fromFlat(indices, ...shape(v)))]);
    });
    define("accumarray", function* ([subs, values, size, fn, fill = 0], _, env) {
      const locations = rows(subs);
      if (locations[0]?.length > 2 || locations.flat().some(x => !Number.isSafeInteger(x) || x < 1))
        throw new Error("Use one or two columns of positive integer subscripts");
      const entries = flat(values);
      if (entries.length !== 1 && entries.length !== locations.length) throw new Error("Counts of subscripts and values must agree");
      const required = locations.reduce(([m, n], [r, c = 1]) => [Math.max(m, r), Math.max(n, c)], [0, 0]);
      const [m, n = 1] = size === undefined || !flat(size).length ? required : flat(size);
      limits(m, n);
      if (m < required[0] || n < required[1]) throw new Error("Requested size is smaller than the subscripts");
      const cells = new Map();
      locations.forEach(([r, c = 1], i) => {
        const index = r - 1 + (c - 1) * m;
        if (!cells.has(index)) cells.set(index, []);
        cells.get(index).push(entries[entries.length === 1 ? 0 : i]);
      });
      const data = Array(m * n).fill(fill);
      for (const [i, items] of cells) data[i] = fn === undefined || !flat(fn).length
        ? items.reduce((a, b) => math.add(a, b), 0) : yield* call(fn, [column(items)], 1, env);
      return array(fromFlat(data, m, n));
    });

    simple({
      class: classOf, isa: (v, type) => classOf(v) === str(type) || str(type) === "numeric" && /^(double|single|u?int)/.test(classOf(v)),
      isrow: v => shape(v)[0] === 1, iscolumn: v => shape(v)[1] === 1,
      isvector: isVector, isscalar: v => shape(v).every(n => n === 1), ismatrix: () => true,
      rot90: rotate, circshift: circular,
      fftshift: (v, dim) => dim === undefined ? circular(v, vector(shape(v).map(n => Math.floor(n / 2))))
        : circular(v, Math.floor((shape(v)[dim - 1] ?? 1) / 2), dim),
      ifftshift: (v, dim) => dim === undefined ? circular(v, vector(shape(v).map(n => -Math.floor(n / 2))))
        : circular(v, -Math.floor((shape(v)[dim - 1] ?? 1) / 2), dim),
      randi: (bounds, m, n) => {
        const range = flat(bounds);
        const [lo, hi] = range.length === 1 ? [1, range[0]] : range;
        if (range.length > 2 || ![lo, hi, hi - lo + 1].every(Number.isSafeInteger) || lo > hi)
          throw new Error("Random integer bounds must be ordered integers");
        return filled(() => lo + Math.floor(Math.random() * (hi - lo + 1)))(m, n);
      },
      nnz: v => flat(v).filter(truth).length,
      assert: (condition, message = "Assertion failed", ...args) => {
        if (!truth(condition)) api.invoke("error", [message, ...args]);
      },
      int2str: v => rows(v).map(row => row.map(x => Number.isFinite(+x) ?
        String(Math.sign(x) * Math.round(Math.abs(x))) : model.realText(+x)).join("  ")).join("\n"),
      strjoin: (v, separator = " ") => flat(v).map(str).join(str(separator)),
      strtrim: v => is(v, "cell") ? tagged("cell", rows(v).map(row => row.map(x => str(x).trim()))) : chars(v, str(v).trim()),
      strfind: (v, pattern) => {
        const needle = str(pattern);
        const find = value => {
          const s = str(value), indices = [];
          if (needle) for (let i = s.indexOf(needle); i >= 0; i = s.indexOf(needle, i + 1)) indices.push(i + 1);
          return vector(indices);
        };
        return is(v, "cell") ? tagged("cell", rows(v).map(row => row.map(find))) : find(v);
      },
      regexprep: (v, pattern, replacement, ...options) => {
        const flags = (options.some(x => str(x).toLowerCase() === "once") ? "" : "g") +
          (options.some(x => str(x).toLowerCase() === "ignorecase") ? "i" : "");
        const replace = value => chars(value, str(value).replace(new RegExp(str(pattern), flags), str(replacement)));
        return is(v, "cell") ? tagged("cell", rows(v).map(row => row.map(replace))) : replace(v);
      },
      cell: (m = 0, n) => {
        [m, n] = flat(m).length === 2 && n === undefined ? flat(m) : [scalar(m), n === undefined ? scalar(m) : scalar(n)];
        limits(m, n);
        return { kind: "cell", data: fromFlat([], m, n, array([])), dimensions: [m, n] };
      },
      cell2mat: v => {
        if (!is(v, "cell")) throw new Error("Expected a cell array");
        const result = concat(rows(v).map(row => concat(row, 2)), 1);
        return flat(v).length && flat(v).every(x => typeof x === "string") ? cast("char", result) : result;
      },
      struct: (...args) => {
        if (args.length % 2) throw new Error("Use field names paired with values");
        const fields = [];
        for (let i = 0; i < args.length; i += 2) {
          if (!text(args[i]) || !/^[A-Za-z]\w*$/.test(str(args[i]))) throw new Error("Invalid field name");
          fields.push([str(args[i]), args[i + 1]]);
        }
        const cells = fields.map(([, v]) => v).filter(v => is(v, "cell") && flat(v).length !== 1);
        const make = (r, c) => tagged("struct", Object.fromEntries(fields.map(([k, v]) =>
          [k, is(v, "cell") ? flat(v).length === 1 ? v.data[0][0] : v.data[r][c] : v])));
        if (!cells.length) return make(0, 0);
        const [m, n] = shape(cells[0]);
        if (cells.some(v => shape(v)[0] !== m || shape(v)[1] !== n)) throw new Error("Cell dimensions must agree");
        return { ...array(fromFlat([], m, n).map((row, r) => row.map((_, c) => make(r, c))), false), type: "struct", dimensions: [m, n] };
      },
      rmfield: (v, fields) => {
        const keys = (is(fields, "cell") ? flat(fields) : [fields]).map(str);
        const remove = value => {
          if (!is(value, "struct") || keys.some(k => !Object.hasOwn(value.data, k))) throw new Error("Unrecognized struct field");
          return tagged("struct", Object.fromEntries(Object.entries(value.data).filter(([k]) => !keys.includes(k))));
        };
        return is(v, "array") ? { ...v, data: rows(v).map(row => row.map(remove)) } : remove(v);
      }
    });
    for (const type of ["int8", "int16", "int32", "uint8", "uint16", "uint32", "double", "single", "logical", "char"])
      define(type, ([v]) => cast(type, v));
    for (const [name, method] of Object.entries({ contains: "includes", startsWith: "startsWith", endsWith: "endsWith" }))
      define(name, ([v, patterns, flag, ignore]) => {
        const lower = flag !== undefined && str(flag).toLowerCase() === "ignorecase" && truth(ignore);
        const normalize = input => lower ? str(input).toLowerCase() : str(input);
        const list = (is(patterns, "cell") ? flat(patterns) : [patterns]).map(normalize);
        const test = value => list.some(pattern => normalize(value)[method](pattern));
        return is(v, "cell") ? array(rows(v).map(row => row.map(test))) : test(v);
      });
    for (const name of ["cellfun", "arrayfun"]) define(name, function* ([fn, ...args], count, env) {
      const option = args.findIndex(v => text(v) && str(v).toLowerCase() === "uniformoutput");
      const uniform = option === -1 || truth(args[option + 1]);
      if (option !== -1) args = args.slice(0, option);
      if (!args.length || name === "cellfun" && args.some(v => !is(v, "cell"))) throw new Error("Expected compatible input arrays");
      const [m, n] = shape(args[0]);
      if (args.some(v => shape(v)[0] !== m || shape(v)[1] !== n)) throw new Error("Input array sizes must agree");
      const data = args.map(flat), outputs = Array.from({ length: Math.max(1, count) }, () => []);
      for (let i = 0; i < m * n; i++) {
        const result = yield* call(fn, data.map(v => v[i]), outputs.length, env);
        const values = is(result, "multi") ? result.data : [result];
        if (values.length < outputs.length) throw new Error("Too many output arguments");
        outputs.forEach((out, j) => {
          if (uniform && (is(values[j], "cell") || flat(values[j]).length !== 1))
            throw new Error("Use UniformOutput, false for non-scalar results");
          out.push(values[j]);
        });
      }
      return multi(count, outputs.map(out => uniform ? array(fromFlat(out, m, n)) : tagged("cell", fromFlat(out, m, n))));
    });
    define("meshgrid", ([x, y = x], count) => {
      const xr = flat(x), yr = flat(y);
      limits(yr.length, xr.length);
      return multi(count, [array(yr.map(() => xr.slice())), array(yr.map(v => xr.map(() => v)))]);
    });
  }

  if (typeof module === "object" && module.exports) module.exports = addArrays;
  else root.NumLabArrays = addArrays;
})(globalThis);
