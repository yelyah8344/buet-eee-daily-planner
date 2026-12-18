(function (root) {
  "use strict";

  const precedence = { "||": 1, "&&": 2, "|": 3, "&": 4, "==": 5, "~=": 5, "<": 5, ">": 5, "<=": 5, ">=": 5,
    ":": 6, "+": 7, "-": 7, "*": 8, "/": 8, "\\": 8, ".*": 8, "./": 8, ".\\": 8, "^": 10, ".^": 10 };
  const failure = (line, message) => new Error("Line " + line + ": " + message);

  function lex(source, offset) {
    const tokens = [];
    let at = 0, line = offset + 1, spaced = false;
    const push = (type, value) => {
      tokens.push({ type, value, line, spaced });
      spaced = false;
    };
    while (at < source.length) {
      const rest = source.slice(at);
      const ch = source[at];
      if (ch === " " || ch === "\t" || ch === "\r") { at++; spaced = true; continue; }
      if (rest.startsWith("%{")) {
        const end = source.indexOf("%}", at + 2);
        if (end < 0) throw failure(line, "Unclosed block comment");
        line += (source.slice(at, end).match(/\n/g) || []).length;
        at = end + 2;
        spaced = true;
        continue;
      }
      if (ch === "%" || rest.startsWith("...")) {
        const next = source.indexOf("\n", at);
        at = next < 0 ? source.length : next;
        if (ch !== "%" && next >= 0) { at++; line++; spaced = true; }
        continue;
      }
      if (ch === "\n") { push("sep", "\n"); line++; at++; continue; }
      const prev = tokens.at(-1);
      const postfix = prev && !spaced && (["num", "id", "str"].includes(prev.type) || [")", "]", "}", "'", ".'"].includes(prev.value));
      if (ch === '"' || ch === "'" && !postfix) {
        let value = "";
        at++;
        while (at < source.length && source[at] !== "\n") {
          if (source[at] !== ch) { value += source[at++]; continue; }
          at++;
          if (source[at] !== ch) { push(ch === "'" ? "char" : "str", value); break; }
          value += ch;
          at++;
        }
        if (tokens.at(-1) === prev) throw failure(line, "Unclosed string");
        continue;
      }
      const number = rest.match(/^(?:\d+(?:\.(?![*/^\\']|\.\.)\d*)?|\.\d+)(?:[eE][+-]?\d+)?[ij]?/);
      const id = rest.match(/^[A-Za-z]\w*/);
      const op = rest.match(/^(?:\.[*/^\\']|[~<>=]=|&&|\|\||[+*/\\^~&|<>=:.,;()\[\]{}@'-])/);
      const match = number || id || op;
      if (!match) throw failure(line, "Unexpected character " + ch);
      push(number ? "num" : id ? "id" : "op", match[0]);
      at += match[0].length;
    }
    push("eof", "<end>");
    return tokens;
  }

  function parse(source, offset = 0) {
    const tokens = lex(source, offset);
    let index = 0;
    const peek = () => tokens[index];
    const is = value => peek().value === value && ["op", "id", "sep", "eof"].includes(peek().type);
    const take = () => tokens[index++];
    const accept = value => is(value) && take();
    const need = value => accept(value) || die("Expected " + value);
    const die = message => { throw failure(peek().line, message); };
    const id = () => peek().type === "id" ? take().value : die("Expected a name");
    const separator = () => is(";") || is(",") || is("\n");
    const skip = () => { while (separator()) take(); };

    function list(close, item) {
      const values = [];
      if (!is(close)) {
        do { values.push(item()); } while (accept(","));
      }
      need(close);
      return values;
    }

    function array(close) {
      const rows = [];
      let row = [];
      while (!is(close)) {
        if (is("<end>")) die("Expected " + close);
        if (accept(";") || accept("\n")) { if (row.length) rows.push(row); row = []; continue; }
        row.push(expression(0, true));
        if (!accept(",") && !separator() && !is(close) && !is("<end>") && !peek().spaced) die("Expected an array separator");
      }
      take();
      if (row.length) rows.push(row);
      return rows;
    }

    function expression(min = 0, inArray = false) {
      const token = take();
      const { value, line, type } = token;
      let node;
      if (type === "num") node = { kind: "number", value };
      else if (type === "char" || type === "str") node = { kind: type, value };
      else if (type === "id") node = { kind: "name", value };
      else if (value === "(") { node = expression(); need(")"); }
      else if (value === "[" || value === "{") node = { kind: value === "[" ? "matrix" : "cell", rows: array(value === "[" ? "]" : "}") };
      else if (value === ":") node = { kind: "all" };
      else if (["+", "-", "~"].includes(value)) node = { kind: "unary", op: value, arg: expression(9, inArray) };
      else if (value === "@") {
        node = accept("(") ? { kind: "lambda", params: list(")", id), body: expression() } : { kind: "handle", name: id() };
      } else throw failure(line, "Expected an expression");
      while (true) {
        if (!(inArray && peek().spaced) && (is("(") || is("{"))) {
          const braces = take().value === "{";
          node = { kind: "apply", target: node, braces, args: list(braces ? "}" : ")", () => expression()) };
        } else if (accept(".")) node = { kind: "field", target: node, name: id() };
        else if (is("'") || is(".'")) node = { kind: "unary", op: take().value, arg: node };
        else {
          const op = peek().value;
          const level = peek().type === "op" && precedence[op];
          if (!level || level < min) break;
          if (inArray && peek().spaced && ["+", "-"].includes(op) && !tokens[index + 1]?.spaced) break;
          take();
          const right = expression(level + 1, inArray);
          if (op === ":") {
            node = accept(":") ? { kind: "range", start: node, step: right, stop: expression(level + 1, inArray) }
              : { kind: "range", start: node, stop: right };
          } else node = { kind: "binary", op, left: node, right };
        }
      }
      return node;
    }

    function block(until = []) {
      const result = [];
      skip();
      while (!is("<end>") && !until.some(is)) {
        result.push(statement());
        if (!separator() && !is("<end>") && !until.some(is)) die("Expected a statement separator");
        skip();
      }
      return result;
    }

    function statement() {
      const line = peek().line;
      const head = peek().type === "id" ? peek().value : "";
      let node;
      if (head === "if") {
        take();
        const branches = [[expression(), block(["elseif", "else", "end"])]];
        while (accept("elseif")) branches.push([expression(), block(["elseif", "else", "end"])]);
        const otherwise = accept("else") ? block(["end"]) : [];
        need("end");
        node = { kind: "if", branches, otherwise };
      } else if (head === "for" || head === "while") {
        take();
        const name = head === "for" ? id() : null;
        if (name) need("=");
        const test = expression();
        const body = block(["end"]);
        need("end");
        node = { kind: head, name, test, body };
      } else if (head === "switch") {
        take();
        const test = expression();
        const branches = [];
        skip();
        while (accept("case")) branches.push([expression(), block(["case", "otherwise", "end"])]);
        const otherwise = accept("otherwise") ? block(["end"]) : [];
        need("end");
        node = { kind: "switch", test, branches, otherwise };
      } else if (head === "try") {
        take();
        const body = block(["catch", "end"]);
        let name, caught;
        if (accept("catch")) {
          name = peek().type === "id" && !is("end") ? id() : null;
          caught = block(["end"]);
        }
        need("end");
        node = { kind: "try", body, name, caught };
      } else if (head === "function") {
        take();
        let outputs = [], name;
        if (accept("[")) {
          while (!is("]")) { outputs.push(id()); accept(","); }
          need("]"); need("="); name = id();
        } else {
          name = id();
          if (accept("=")) { outputs = [name]; name = id(); }
        }
        const params = accept("(") ? list(")", id) : [];
        const body = block(["end", "function"]);
        accept("end");
        node = { kind: "function", name, params, outputs, body };
      } else if (["break", "continue", "return"].includes(head)) node = { kind: take().value };
      else if (["format", "hold", "grid", "close", "clear", "axis", "figure", "clc", "who", "whos"].includes(head) &&
        (tokens[index + 1].spaced && ["id", "num", "char", "str"].includes(tokens[index + 1].type) ||
          [";", ",", "\n", "<end>"].includes(tokens[index + 1].value))) {
        take();
        const args = [];
        while (["id", "num", "char", "str"].includes(peek().type)) args.push({ kind: "char", value: take().value });
        node = { kind: "expr", expr: { kind: "apply", target: { kind: "name", value: head }, args } };
      } else {
        const expr = expression();
        node = accept("=") ? { kind: "assign", target: expr, expr: expression() } : { kind: "expr", expr };
      }
      return { ...node, line, quiet: is(";") };
    }
    return block();
  }

  let math;
  const useMath = value => { math = value; };
  const tagged = (kind, data) => ({ kind, data });
  const is = (v, kind) => v?.kind === kind;
  const rows = v => is(v, "cell") || is(v, "array") || is(v, "typed") ? v.data
    : typeof v === "string" ? [Array.from(v)] : [[v]];
  const shape = v => v?.dimensions ?? [rows(v).length, rows(v)[0]?.length || 0];
  const colMajor = matrix => Array.from({ length: matrix[0]?.length || 0 }, (_, c) => matrix.map(row => row[c])).flat();
  const flat = v => colMajor(rows(v));
  const scalar = v => {
    if (is(v, "array") || is(v, "typed")) {
      if (flat(v).length === 1) return v.data[0][0];
      throw new Error("Expected a numeric scalar");
    }
    if (is(v, "cell") || typeof v === "string" || is(v, "str")) throw new Error("Expected a numeric scalar");
    return v;
  };
  function array(matrix, collapse = true) {
    if (matrix.length === 1 && matrix[0].length === 1 && collapse) return matrix[0][0];
    return tagged("array", matrix);
  }
  const vector = values => array([values]);
  const column = values => array(values.map(value => [value]));
  const fromFlat = (values, m, n, fill = 0) => Array.from({ length: m }, (_, r) =>
    Array.from({ length: n }, (_, c) => r + c * m < values.length ? values[r + c * m] : fill));
  const str = v => is(v, "str") ? v.data : typeof v === "string" ? v : format(v);
  const compare = (a, b) => typeof a === "string" || typeof b === "string" || is(a, "str") || is(b, "str")
    ? str(a) === str(b) : math.equal(a, b);
  const numeric = v => typeof v === "string" ? v.codePointAt(0) : typeof v === "boolean" ? +v : v;
  const numericRows = v => rows(v).map(row => row.map(numeric));
  const map = (v, fn) => is(v, "array") || is(v, "typed") || typeof v === "string" ? array(rows(v).map(row => row.map(fn))) : fn(v);
  const integerTypes = { int8: [-128, 127], int16: [-32768, 32767], int32: [-2147483648, 2147483647],
    uint8: [0, 255], uint16: [0, 65535], uint32: [0, 4294967295] };
  function cast(type, v) {
    if (type === "char" && (typeof v === "string" || is(v, "str"))) return str(v);
    const convert = x => {
      x = numeric(x);
      if (type === "double") return x;
      if (type === "single") return x?.isComplex ? math.complex(Math.fround(x.re), Math.fround(x.im)) : Math.fround(x);
      if (type === "logical") {
        if (x?.isComplex || Number.isNaN(x)) throw new Error("Cannot convert complex values or NaN to logical");
        return Boolean(x);
      }
      if (x?.isComplex) throw new Error("Expected real values");
      const [lo, hi] = integerTypes[type] ?? [0, 65535];
      const value = Math.min(hi, Math.max(lo, Math.sign(x) * Math.round(Math.abs(x)) || 0));
      return type === "char" ? String.fromCharCode(value) : value;
    };
    const data = rows(v).map(row => row.map(convert));
    if (type === "char") return data.length <= 1 ? data.flat().join("") : { kind: "typed", type, data };
    return type === "double" || type === "logical" && flat(v).length ? array(data) : { kind: "typed", type, data, dimensions: shape(v) };
  }
  const truth = v => flat(v).length > 0 && flat(v).every(x => x?.isComplex ? !!(x.re || x.im) : !!x);
  function element(a, b, fn) {
    const [am, an] = shape(a), [bm, bn] = shape(b);
    if (am !== bm && am !== 1 && bm !== 1 || an !== bn && an !== 1 && bn !== 1) throw new Error("Array sizes are incompatible");
    const ar = rows(a), br = rows(b);
    return array(fromFlat([], am === 1 ? bm : am, an === 1 ? bn : an).map((row, r) =>
      row.map((_, c) => fn(ar[am === 1 ? 0 : r][an === 1 ? 0 : c], br[bm === 1 ? 0 : r][bn === 1 ? 0 : c]))));
  }

  const limits = (m, n) => {
    if (!Number.isSafeInteger(m) || !Number.isSafeInteger(n) || m < 0 || n < 0 || m * n > 1e6 || m + n > 1e6)
      throw new Error("Invalid or too large array size");
  };
  const transpose = (v, conjugate = false) => {
    const [m, n] = shape(v);
    return array(fromFlat(rows(v).flat(), n, m).map(row => row.map(x => conjugate ? math.conj(numeric(x)) : x)));
  };
  function concat(blocks, dim) {
    if (!blocks.length) return array([]);
    let result = rows(blocks[0]).map(row => row.slice());
    for (const next of blocks.slice(1)) {
      const data = rows(next);
      if (!data.length || !data[0].length) continue;
      if (!result.length || !result[0].length) { result = data.map(row => row.slice()); continue; }
      if (dim === 1 && result[0].length === data[0].length) result.push(...data);
      else if (dim === 2 && result.length === data.length) result = result.map((row, r) => row.concat(data[r]));
      else throw new Error("Dimensions of arrays being concatenated are inconsistent");
    }
    return array(result);
  }

  function range(a, step, b) {
    a = scalar(a); step = scalar(step); b = scalar(b);
    if (!Number.isFinite(a) || !Number.isFinite(step) || !Number.isFinite(b) || step === 0) return vector([]);
    const count = Math.max(0, Math.floor((b - a) / step + 1e-12) + 1);
    limits(1, count);
    return vector(Array.from({ length: count }, (_, k) => a + k * step));
  }
  function positions(value, size, grow) {
    if (is(value, "all")) return Array.from({ length: size }, (_, i) => i);
    const values = flat(value);
    if (values.length && values.every(v => typeof v === "boolean")) {
      if (values.some((v, i) => v && i >= size)) throw new Error("Logical index is out of bounds");
      return values.flatMap((v, i) => v ? [i] : []);
    }
    if (values.some(v => !Number.isSafeInteger(v) || v < 1 || !grow && v > size))
      throw new Error("Indices must be positive integers or logical values within array bounds");
    return values.map(v => v - 1);
  }
  function indices(v, args, grow) {
    const [m, n] = shape(v);
    if (args.length === 1) return [positions(args[0], m * n, grow)];
    if (args.length === 2) return [positions(args[0], m, grow), positions(args[1], n, grow)];
    throw new Error("Use one or two indices");
  }

  function access(v, args, braces) {
    const [ri, ci] = indices(v, args, false);
    const data = rows(v);
    let result;
    if (ci) result = ri.map(r => ci.map(c => data[r][c]));
    else {
      const values = flat(v);
      const selected = ri.map(i => values[i]);
      const [m, n] = shape(v);
      const [im, jn] = shape(args[0]);
      const mask = flat(args[0]).every(x => typeof x === "boolean");
      if (is(args[0], "all") || (n === 1 && (im === 1 || jn === 1)) || mask && m !== 1) result = selected.map(x => [x]);
      else if (m === 1 && (im === 1 || jn === 1) || mask) result = [selected];
      else result = fromFlat(selected, im, jn);
    }
    if (is(v, "cell")) {
      if (!braces) return tagged("cell", result);
      if (result.flat().length !== 1) return tagged("multi", colMajor(result));
      return result[0][0];
    }
    if (braces) throw new Error("Brace indexing requires a cell array");
    if (typeof v === "string") return result.flat().join("");
    return is(v, "typed") ? cast(v.type, array(result)) : array(result);
  }

  function replace(v, args, value, braces) {
    const deletion = is(value, "array") && !flat(value).length;
    const [ri, ci] = indices(v, args, !deletion);
    const [m, n] = shape(v);
    const cell = braces || is(v, "cell");
    const fill = cell ? array([]) : typeof v === "string" ? " " : 0;
    let result;
    if (deletion && !braces) {
      if (!ci) {
        const rest = flat(v).filter((_, i) => !ri.includes(i));
        result = n === 1 && m !== 1 ? rest.map(x => [x]) : [rest];
      } else if (is(args[1], "all")) result = rows(v).filter((_, r) => !ri.includes(r));
      else if (is(args[0], "all")) result = rows(v).map(row => row.filter((_, c) => !ci.includes(c)));
      else throw new Error("Deletion requires a full row or column");
    } else {
      if (cell && !braces && !is(value, "cell")) throw new Error("Cell assignment with parentheses requires a cell array");
      const values = braces ? [value] : flat(value);
      const count = ci ? ri.length * ci.length : ri.length;
      if (values.length !== 1 && values.length !== count) throw new Error("Assignment sizes do not match");
      if (ci) {
        const rm = ri.reduce((max, i) => Math.max(max, i + 1), m);
        const cn = ci.reduce((max, i) => Math.max(max, i + 1), n);
        limits(rm, cn);
        result = Array.from({ length: rm }, (_, r) => Array.from({ length: cn }, (_, c) => rows(v)[r]?.[c] ?? fill));
        ci.forEach((c, j) => ri.forEach((r, i) => { result[r][c] = values[values.length === 1 ? 0 : i + j * ri.length]; }));
      } else {
        const resultFlat = flat(v);
        const size = ri.reduce((max, i) => Math.max(max, i + 1), resultFlat.length);
        const rm = n === 1 && m !== 1 ? size : m || 1;
        const cn = Math.ceil(size / (rm || 1));
        limits(rm, cn);
        while (resultFlat.length < size) resultFlat.push(fill);
        ri.forEach((i, k) => { resultFlat[i] = values[values.length === 1 ? 0 : k]; });
        result = fromFlat(resultFlat, rm, cn, fill);
      }
    }
    if (cell) return tagged("cell", result);
    if (typeof v === "string") return result.flat().join("");
    return is(v, "typed") ? cast(v.type, array(result)) : array(result);
  }

  const scalarOps = { "+": "add", "-": "subtract", "*": "multiply", "/": "divide", "^": "pow",
    "<": "smaller", ">": "larger", "<=": "smallerEq", ">=": "largerEq" };
  function solve(a, b) {
    if (!is(a, "array")) return element(b, a, math.divide);
    const left = numericRows(a), right = numericRows(b);
    if (left.length !== right.length) throw new Error("Matrix row counts must agree");
    if (left.length === left[0]?.length) {
      const columns = math.transpose(right).map(col => math.lusolve(left, col).flat());
      return array(math.transpose(columns));
    }
    return array(math.multiply(math.pinv(left), right));
  }
  function binary(op, a, b) {
    if (op === "*" && is(a, "array") && is(b, "array")) return array(math.multiply(numericRows(a), numericRows(b)));
    if (op === "^" && is(a, "array")) return array(math.pow(numericRows(a), scalar(b)));
    if (op === "\\") return solve(a, b);
    if (op === "/" && is(b, "array")) return transpose(solve(transpose(b, true), transpose(a, true)), true);
    if (op === "\\\\") return element(a, b, (x, y) => math.divide(numeric(y), numeric(x)));
    if (op === "==" || op === "~=") return element(a, b, (x, y) => compare(x, y) === (op === "=="));
    if (op === "&" || op === "|") return element(a, b, (x, y) => op === "&" ? truth(x) && truth(y) : truth(x) || truth(y));
    if (op === ".\\") return element(b, a, (x, y) => math.divide(numeric(x), numeric(y)));
    return element(a, b, (x, y) => math[scalarOps[op.replace(/^\./, "")]](numeric(x), numeric(y)));
  }

  function realText(value, long = false, fixed = false) {
    if (!Number.isFinite(value)) return Number.isNaN(value) ? "NaN" : value < 0 ? "-Inf" : "Inf";
    const magnitude = Math.abs(value);
    const scientific = magnitude >= 1e5 || magnitude > 0 && magnitude < 1e-4;
    if (scientific && (fixed || !Number.isSafeInteger(value))) {
      return value.toExponential(long ? 14 : 4).replace(/e([+-])(\d)$/, "e$10$2");
    }
    if (!fixed && Number.isInteger(value)) return String(value);
    if (long) return value.toPrecision(15);
    return value.toFixed(4);
  }

  function format(v, long = false, rawChar = false, fixed = false) {
    if (v === undefined) return "";
    if (typeof v === "number") return realText(v, long, fixed);
    if (typeof v === "boolean") return v ? "1" : "0";
    if (typeof v === "string") return rawChar ? v : "'" + v.replace(/'/g, "''") + "'";
    if (v?.isComplex) return v.im ? realText(v.re, long, true) + (v.im < 0 ? " - " : " + ") + realText(Math.abs(v.im), long, true) + "i" : realText(v.re, long, fixed);
    if (is(v, "str")) return rawChar ? v.data : '"' + v.data.replace(/"/g, '""') + '"';
    if (is(v, "tf")) {
      const polynomial = coefficients => coefficients.map((c, i) => {
        const exponent = coefficients.length - i - 1;
        if (!c) return "";
        const term = exponent ? (Math.abs(c) === 1 ? "" : realText(Math.abs(c), long)) + "s" +
          (exponent > 1 ? "^" + exponent : "") : realText(Math.abs(c), long);
        return (c < 0 ? " - " : " + ") + term;
      }).filter(Boolean).join("").replace(/^ [+-] /, sign => sign.includes("-") ? "-" : "") || "0";
      const num = polynomial(v.data.num), den = polynomial(v.data.den), width = Math.max(num.length, den.length);
      const center = x => " ".repeat(Math.floor((width - x.length) / 2)) + x;
      return [center(num), "-".repeat(width), center(den), "", "Continuous-time transfer function."].map(x => x ? "  " + x : "").join("\n");
    }
    if (is(v, "struct")) {
      const fields = Object.entries(v.data);
      return fields.length ? "  struct with fields:\n\n" + fields.map(([k, x]) => {
        const text = format(x, long);
        return "    " + k + ": " + (text.includes("\n") ? "[" + shape(x).join("×") + " " + classOf(x) + "]" : text);
      }).join("\n") : "  struct with no fields.";
    }
    if (is(v, "handle")) return "@" + (v.name || "(...)");
    if (is(v, "cell")) {
      const entries = rows(v).map(row => row.map(x => {
        const text = format(x, long);
        if (typeof x === "string" || is(x, "str")) return "{" + text + "}";
        if (!flat(x).length && classOf(x) === "double") return "{[]}";
        if (["double", "logical", "single", ...Object.keys(integerTypes)].includes(classOf(x)) && !text.includes("\n") && flat(x).length === 1)
          return "{[" + text + "]}";
        return "{" + shape(x).join("×") + " " + classOf(x) + "}";
      }));
      return "  " + shape(v).join("×") + " cell array" + (entries[0]?.length ? "\n" + aligned(entries, "    ", "    ") : "");
    }
    if (is(v, "typed") && v.type === "char") return rows(v).map(row => format(row.join(""), long, rawChar)).join("\n");
    if (is(v, "typed") && shape(v).every(d => d === 1)) return format(v.data[0][0], long, rawChar);
    const values = flat(v);
    if (!values.length) return "[]";
    const integers = values.every(x => typeof x === "boolean" || Number.isInteger(x) || !x?.isComplex && !Number.isFinite(x));
    let max = 0;
    for (const x of values) {
      const magnitude = x?.isComplex ? Math.max(Math.abs(x.re), Math.abs(x.im)) : Math.abs(x);
      if (Number.isFinite(magnitude)) max = Math.max(max, magnitude);
    }
    const exponent = !integers && max > 0 && (max >= 1e3 || max < 1e-2) ? Math.floor(Math.log10(max)) : 0;
    const scale = 10 ** exponent;
    const data = rows(v).map(row => row.map(x => {
      if (exponent) x = x?.isComplex ? { isComplex: true, re: x.re / scale, im: x.im / scale } : x / scale;
      return format(x, long, rawChar, !integers);
    }));
    if (!data.length || !data[0].length) return "[]";
    const header = exponent ? "   1.0e" + (exponent < 0 ? "-" : "+") + String(Math.abs(exponent)).padStart(2, "0") + " *\n\n" : "";
    return header + aligned(data, "    ", "    ");
  }
  function aligned(data, indent, gap) {
    const widths = data[0].map((_, c) => data.reduce((w, row) => Math.max(w, row[c].length), 0));
    return data.map(row => indent + row.map((x, c) => x.padStart(widths[c])).join(gap)).join("\n");
  }
  const classOf = v => is(v, "typed") ? v.type : typeof v === "string" ? "char" : typeof v === "boolean" ||
    is(v, "array") && flat(v).length && flat(v).every(x => typeof x === "boolean")
    ? "logical" : ({ cell: "cell", struct: "struct", str: "string", handle: "function_handle", tf: "tf" })[v?.kind] || "double";

  function create(engine) {
    useMath(engine);
    const workspace = new Map(), functions = new Map(), figures = new Map();
    let activeFigure = 0, output = "", timer = 0, depth = 0, long = false, interactive = false;
    const formatted = (value, rawChar) => format(value, long, rawChar);
    const named = (name, value) => {
      const content = formatted(value);
      const kind = classOf(value);
      if (kind === "struct") return name + " = \n" + content;
      if (kind === "cell") return name + " =\n" + content;
      if (kind === "tf" || is(value, "array") && flat(value).length || is(value, "typed") && flat(value).length > 1)
        return name + " =\n\n" + content;
      return name + " = " + content;
    };
    const emit = text => { if (output.length < 200000) output += String(text).slice(0, 200000 - output.length); };
    const context = { workspace, functions, figures, emit,
      setFormat: (mode = "short") => {
        if (mode !== "short" && mode !== "long") throw new Error("Use format short or format long");
        long = mode === "long";
      },
      clc: () => { output = "\f"; }, tic: () => { timer = Date.now(); return timer; }, toc: (start = timer) => (Date.now() - start) / 1000,
      figure: (id = activeFigure || 1) => {
        if (!Number.isInteger(id) || id < 1) throw new Error("Figure number must be a positive integer");
        activeFigure = id;
        if (!figures.has(id)) figures.set(id, { id, grid: [1, 1], active: 1, axes: {} });
        return figures.get(id);
      },
      newFigure: () => context.figure(Math.max(0, ...figures.keys()) + 1),
      close: id => {
        if (id === "all") figures.clear();
        else figures.delete(id === undefined ? activeFigure : Number(id));
        if (!figures.has(activeFigure)) activeFigure = [...figures.keys()].at(-1) ?? 0;
      },
      input: function* ([prompt = "", option], _, env) {
        if (!interactive) throw new Error("input is only available in the Numeric Lab UI");
        if (option !== undefined && str(option) !== "s") throw new Error("Use input(prompt) or input(prompt, 's')");
        const before = output;
        output = "";
        const answer = yield { prompt: str(prompt), out: before };
        if (option !== undefined) return answer;
        if (!answer.trim()) return array([]);
        const entered = parse(answer);
        if (entered.length !== 1 || entered[0].kind !== "expr") throw new Error("Enter a single expression");
        return yield* evaluate(entered[0].expr, env);
      }
    };
    let builtins;
    function get(name, env, end) {
      if (name === "end" && end !== undefined) return end;
      if (env.has(name)) return env.get(name);
      if (functions.has(name) || builtins.has(name)) return { kind: "handle", name };
      throw new Error("'" + name + "' undefined");
    }
    function* call(handle, args, count, env) {
      if (!is(handle, "handle")) throw new Error("Expected a function handle");
      if (++depth > 150) { depth--; throw new Error("Function nesting limit exceeded"); }
      try {
        if (handle.body) {
          const scope = new Map(handle.scope);
          handle.params.forEach((name, i) => { if (i < args.length) scope.set(name, args[i]); });
          return yield* evaluate(handle.body, scope);
        }
        const fn = functions.get(handle.name);
        if (!fn) {
          if (!builtins.has(handle.name)) throw new Error("'" + handle.name + "' undefined");
          const value = builtins.get(handle.name)(args, count, env);
          return value?.next ? yield* value : value;
        }
        const scope = new Map([["nargin", args.length], ["nargout", count]]);
        fn.params.forEach((name, i) => { if (i < args.length) scope.set(name, args[i]); });
        yield* execute(fn.body, scope);
        const values = fn.outputs.map(name => get(name, scope));
        return count > 1 ? tagged("multi", values) : values[0];
      } finally { depth--; }
    }
    function* argsFor(v, args, env) {
      const [m, n] = shape(v);
      const values = [];
      for (const [i, arg] of args.entries()) values.push(yield* evaluate(arg, env, args.length === 1 ? m * n : i === 0 ? m : n));
      return values;
    }
    function* evaluate(node, env, end, count = 1) {
      const ev = arg => evaluate(arg, env, end);
      function* list(nodes) {
        const values = [];
        for (const arg of nodes) values.push(yield* ev(arg));
        return values;
      }
      switch (node.kind) {
        case "number": return /[ij]$/.test(node.value) ? math.complex(0, parseFloat(node.value)) : Number(node.value);
        case "char": return node.value;
        case "str": return tagged("str", node.value);
        case "all": return tagged("all");
        case "name": {
          const value = get(node.value, env, end);
          return !env.has(node.value) && is(value, "handle") ? yield* call(value, [], count, env) : value;
        }
        case "matrix": {
          const blocks = [];
          for (const row of node.rows) blocks.push(yield* list(row));
          if (blocks.length === 1 && blocks[0].every(x => typeof x === "string")) return blocks[0].join("");
          return concat(blocks.map(row => concat(row, 2)), 1);
        }
        case "cell": {
          const data = [];
          for (const row of node.rows) data.push(yield* list(row));
          if (data.some(row => row.length !== data[0].length)) throw new Error("Cell rows must have the same length");
          return tagged("cell", data);
        }
        case "range": return range(yield* ev(node.start), node.step ? yield* ev(node.step) : 1, yield* ev(node.stop));
        case "unary": {
          const arg = yield* ev(node.arg);
          if (node.op === "'" || node.op === ".'") return transpose(arg, node.op === "'");
          return map(arg, x => node.op === "~" ? !truth(x) : node.op === "-" ? math.unaryMinus(numeric(x)) : numeric(x));
        }
        case "binary": {
          const a = yield* ev(node.left);
          if (node.op === "&&") return truth(a) && truth(yield* ev(node.right));
          if (node.op === "||") return truth(a) || truth(yield* ev(node.right));
          return binary(node.op, a, yield* ev(node.right));
        }
        case "lambda": return { kind: "handle", body: node.body, params: node.params, scope: new Map(env) };
        case "handle": return get(node.name, env, end);
        case "field": {
          const v = yield* ev(node.target);
          const field = value => {
            if (!is(value, "struct") || !Object.hasOwn(value.data, node.name)) throw new Error("Unrecognized field '" + node.name + "'");
            return value.data[node.name];
          };
          return is(v, "array") && classOf(v) === "struct" ? tagged("multi", flat(v).map(field)) : field(v);
        }
        case "apply": {
          const v = node.target.kind === "name" ? get(node.target.value, env, end) : yield* ev(node.target);
          return is(v, "handle") && !node.braces ? yield* call(v, yield* list(node.args), count, env)
            : access(v, yield* argsFor(v, node.args, env), node.braces);
        }
      }
    }
    function* assign(node, value, env) {
      const target = node.target;
      if (node.kind === "name") env.set(node.value, value);
      else if (node.kind === "field") {
        function* getFieldParent(part) {
          if (part.kind === "name" && !env.has(part.value)) return tagged("struct", {});
          if (part.kind !== "field") return yield* evaluate(part, env);
          const parent = yield* getFieldParent(part.target);
          if (!is(parent, "struct")) throw new Error("Field assignment requires a struct");
          return Object.hasOwn(parent.data, part.name) ? parent.data[part.name] : tagged("struct", {});
        }
        const previous = yield* getFieldParent(target);
        if (!is(previous, "struct")) throw new Error("Field assignment requires a struct");
        yield* assign(target, tagged("struct", { ...previous.data, [node.name]: value }), env);
      } else if (node.kind === "apply") {
        const previous = target.kind === "name" && !env.has(target.value) ? (node.braces ? tagged("cell", []) : array([])) : yield* evaluate(target, env);
        yield* assign(target, replace(previous, yield* argsFor(previous, node.args, env), value, node.braces), env);
      } else throw new Error("Invalid assignment target");
    }
    function* execute(statements, env) {
      for (const node of statements) {
        const ev = (expr, count) => evaluate(expr, env, undefined, count);
        let signal;
        try {
          switch (node.kind) {
            case "function": break;
            case "assign": {
              const targets = node.target.kind === "matrix" ? node.target.rows.flat() : [node.target];
              const result = yield* ev(node.expr, targets.length);
              const values = is(result, "multi") ? result.data : [result];
              if (values.length < targets.length) throw new Error("Too many output arguments");
              for (const [i, target] of targets.entries()) {
                yield* assign(target, values[i], env);
                if (!node.quiet) {
                  let name = target;
                  while (name.target) name = name.target;
                  display(name.value, env.get(name.value));
                }
              }
              break;
            }
            case "expr": {
              const value = yield* ev(node.expr, 0);
              if (value !== undefined) {
                if (node.expr.kind !== "name" || !env.has(node.expr.value)) env.set("ans", value);
                if (!node.quiet) display(node.expr.kind === "name" && env.has(node.expr.value) ? node.expr.value : "ans", value);
              }
              break;
            }
            case "if": {
              let body = node.otherwise;
              for (const [test, branch] of node.branches) {
                if (truth(yield* ev(test))) { body = branch; break; }
              }
              signal = yield* execute(body, env);
              break;
            }
            case "switch": {
              const test = yield* ev(node.test);
              let body = node.otherwise;
              for (const [expr, branch] of node.branches) {
                const v = yield* ev(expr);
                if ((is(v, "cell") ? flat(v) : [v]).some(sample => compare(test, sample))) { body = branch; break; }
              }
              signal = yield* execute(body, env);
              break;
            }
            case "try":
              try { signal = yield* execute(node.body, env); }
              catch (error) {
                if (!node.caught) throw error;
                if (node.name) env.set(node.name, tagged("struct", { message: error.message }));
                signal = yield* execute(node.caught, env);
              }
              break;
            case "for": {
              const data = rows(yield* ev(node.test));
              for (let c = 0; c < (data[0]?.length || 0); c++) {
                env.set(node.name, column(data.map(row => row[c])));
                signal = yield* execute(node.body, env);
                if (signal === "return") return signal;
                if (signal === "break") break;
              }
              signal = undefined;
              break;
            }
            case "while":
              while (truth(yield* ev(node.test))) {
                signal = yield* execute(node.body, env);
                if (signal === "return") return signal;
                if (signal === "break") break;
              }
              signal = undefined;
              break;
            default: return node.kind;
          }
        } catch (error) {
          if (/^Line \d+:/.test(error.message)) throw error;
          throw failure(node.line, error.message);
        }
        if (signal) return signal;
      }
    }
    function display(name, value) {
      emit(named(name, value) + "\n");
    }
    builtins = root.NumLabBuiltins(engine, { is, rows, shape, flat, scalar, array, vector, column, fromFlat, str, map, truth, binary,
      transpose, concat, limits, tagged, format: formatted, realText, classOf, numericRows, call, solve, element, cast }, context);
    function* program(source, offset) {
        output = "";
        let err = "";
        try {
          useMath(engine);
          const ast = parse(source, offset);
          for (const node of ast) if (node.kind === "function") functions.set(node.name, node);
          const flow = yield* execute(ast, workspace);
          if (flow && flow !== "return") throw new Error(flow + " must appear inside a loop");
        } catch (error) { err = error.message; }
        return { out: output, err, vars: [...workspace].map(([name, v]) => ({
          name, size: shape(v).join(" × "), class: classOf(v), value: formatted(v).slice(0, 200000),
          display: named(name, v).slice(0, 200000)
        })), plots: [...figures.values()] };
    }
    return {
      run(source, offset) { return program(source, offset).next().value; },
      async runInteractive(source, offset, requestInput) {
        interactive = true;
        const task = program(source, offset);
        try {
          let state = task.next();
          while (!state.done) {
            let answer;
            try { answer = await requestInput(state.value); }
            catch (error) { state = task.throw(error); continue; }
            state = task.next(answer);
          }
          return state.value;
        } finally { interactive = false; }
      }
    };
  }
  if (typeof module === "object" && module.exports) {
    root.NumLabBuiltins = require("./numlab-builtins");
    module.exports = { parse, create: (engine = require("mathjs")) => create(engine) };
  } else root.NumLab = { parse, create };
})(globalThis);
