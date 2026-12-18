/* Offline models for the planner's Engineering Tools. */
(function () {
  "use strict";

  const scales = { p: 1e-12, n: 1e-9, u: 1e-6, "µ": 1e-6, m: 1e-3, k: 1e3, M: 1e6, G: 1e9 };
  function number(value, label) {
    const match = String(value).trim().match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)([pnuµmkMG]?)$/i);
    const result = match && Number(match[1]) * (match[2] ? scales[match[2]] : 1);
    if (!Number.isFinite(result)) throw new Error(label + " must be a finite number.");
    return result;
  }

  function lines(source, limit) {
    const rows = String(source).split(/\r?\n/).map((text, index) => ({
      text: text.replace(/#.*/, "").trim(), line: index + 1
    })).filter(row => row.text);
    if (rows.length > limit) throw new Error("Use up to " + limit + " lines.");
    return rows;
  }

  function linearSystem(matrix) {
    const n = matrix.length;
    for (const row of matrix) {
      const scale = Math.max(...row.slice(0, n).map(Math.abs));
      if (scale === 0 || !Number.isFinite(scale)) throw new Error("The circuit has a floating node or redundant source.");
      for (let j = 0; j <= n; j++) row[j] /= scale;
    }
    for (let i = 0; i < n; i++) {
      let pivot = i;
      for (let j = i + 1; j < n; j++) if (Math.abs(matrix[j][i]) > Math.abs(matrix[pivot][i])) pivot = j;
      if (Math.abs(matrix[pivot][i]) < 1e-12) throw new Error("The circuit has no unique, numerically stable DC solution. Check ground and ideal sources.");
      [matrix[i], matrix[pivot]] = [matrix[pivot], matrix[i]];
      const row = matrix[i];
      const coefficient = row[i];
      for (let j = i; j <= n; j++) row[j] /= coefficient;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const other = matrix[j];
        const factor = other[i];
        for (let k = i; k <= n; k++) other[k] -= factor * row[k];
      }
    }
    const result = matrix.map(row => row[n]);
    if (result.some(value => !Number.isFinite(value))) throw new Error("The circuit solution is outside the supported numeric range.");
    return result;
  }

  const nodeName = name => /^(gnd|0)$/i.test(name) ? "0" : name.toLowerCase();

  function readCircuit(source) {
    const parts = lines(source, 60).map(({ text, line }) => {
      const [id, positive, negative, magnitude, extra] = text.split(/\s+/);
      const kind = id[0].toUpperCase();
      if (!/^[RVI][\w.-]*$/i.test(id) || !positive || !negative || magnitude === undefined || extra !== undefined) {
        throw new Error("Line " + line + " needs a name starting with R, V or I, two nodes, and a value.");
      }
      const value = number(magnitude, "Line " + line + " value");
      const a = nodeName(positive), b = nodeName(negative);
      if (a === b) throw new Error("Line " + line + " must connect two different nodes.");
      if (kind === "R" && (value <= 0 || !Number.isFinite(1 / value))) throw new Error("Line " + line + " needs a positive component value.");
      return { id, a, b, kind, value };
    });
    if (!parts.length) throw new Error("Enter a circuit netlist.");
    if (new Set(parts.map(part => part.id.toLowerCase())).size !== parts.length) throw new Error("Use unique component names.");
    const allNodes = new Set(parts.flatMap(part => [part.a, part.b]));
    if (!allNodes.delete("0")) throw new Error("Connect the circuit to node 0 or GND.");
    const nodes = [...allNodes];
    return { parts, nodes, ids: new Map(nodes.map((name, index) => [name, index])),
      order: nodes.length + parts.filter(part => part.kind === "V").length };
  }

  function nodal({ parts, nodes, ids, order }) {
    const matrix = Array.from({ length: order }, () => new Array(order + 1).fill(0));
    function stamp(row, column, coefficient) {
      if (row !== undefined && column !== undefined) matrix[row][column] += coefficient;
    }
    let sourceIndex = nodes.length;
    for (const part of parts) {
      const a = ids.get(part.a), b = ids.get(part.b);
      if (part.kind === "I") {
        stamp(a, order, -part.value); stamp(b, order, part.value);
      } else if (part.kind === "V") {
        stamp(a, sourceIndex, 1); stamp(b, sourceIndex, -1);
        stamp(sourceIndex, a, 1); stamp(sourceIndex, b, -1);
        stamp(sourceIndex, order, part.value);
        sourceIndex++;
      } else {
        const conductance = 1 / part.value;
        stamp(a, a, conductance); stamp(b, b, conductance);
        stamp(a, b, -conductance); stamp(b, a, -conductance);
      }
    }
    const solution = linearSystem(matrix);
    return { solution, voltage: node => solution[ids.get(node)] ?? 0 };
  }

  // Kept for runnable DC blocks in Notebooks.
  function circuit(source) {
    const circuit = readCircuit(source);
    const { voltage, solution } = nodal(circuit);
    let sourceIndex = circuit.nodes.length;
    return {
      nodes: circuit.nodes.map(name => [name, voltage(name)]),
      branches: circuit.parts.map(part => {
        const drop = voltage(part.a) - voltage(part.b);
        const current = part.kind === "R" ? drop / part.value : part.kind === "I" ? part.value : solution[sourceIndex++];
        return [part.id, drop, current];
      })
    };
  }

  function math(expression, mode, from, to) {
    const evaluate = window.LearnStore.compileExpr(expression, []);
    const at = x => {
      const value = evaluate({ x });
      if (!Number.isFinite(value)) throw new Error("The expression is undefined at x = " + x.toPrecision(7) + ".");
      return value;
    };
    const a = number(from, mode === "value" || mode === "derivative" ? "x" : "Lower bound");
    if (mode === "value") return at(a);
    if (mode === "derivative") {
      const h = Math.max(1, Math.abs(a)) * 1e-5;
      const left = at(a - h), middle = at(a), right = at(a + h);
      const dl = (middle - left) / h, dr = (right - middle) / h;
      const refined = (at(a + h / 2) - at(a - h / 2)) / h;
      const slope = (dl + dr) / 2;
      if (Math.abs(dl - dr) > .002 * Math.max(1, Math.abs(refined)) ||
          Math.abs(refined - slope) > .001 * Math.max(1, Math.abs(refined))) {
        throw new Error("A stable numerical derivative could not be estimated here.");
      }
      return (4 * refined - slope) / 3;
    }
    const b = number(to, "Upper bound");
    if (a >= b || !Number.isFinite(b - a)) throw new Error("Enter a lower bound smaller than the upper bound.");
    if (mode === "integral") {
      function simpson(subdivisions) {
        const step = (b - a) / subdivisions;
        let sum = at(a) + at(b);
        for (let i = 1; i < subdivisions; i++) sum += (i % 2 ? 4 : 2) * at(a + i * step);
        return sum * step / 3;
      }
      const rough = simpson(256), fine = simpson(512);
      if (!Number.isFinite(fine) || Math.abs(fine - rough) > .001 * Math.max(1, Math.abs(fine))) {
        throw new Error("The integral did not converge at this resolution. Try a smaller interval.");
      }
      return fine;
    }
    if (mode !== "root") throw new Error("Choose a calculation.");
    let lo = a, hi = b, flo = at(lo), fhi = at(hi);
    if (flo === 0) return lo;
    if (fhi === 0) return hi;
    if (Math.sign(flo) === Math.sign(fhi)) throw new Error("Choose bounds where the function has opposite signs.");
    const tolerance = 1e-9 * Math.max(1, Math.min(Math.abs(flo), Math.abs(fhi)));
    for (let i = 0; i < 100; i++) {
      const x = lo + (hi - lo) / 2, fx = at(x);
      if (Math.abs(fx) <= tolerance) return x;
      if (x === lo || x === hi) break;
      if (Math.sign(fx) === Math.sign(flo)) { lo = x; flo = fx; }
      else hi = x;
    }
    throw new Error("Could not verify a root. Check that the function is continuous on the interval.");
  }

  function graph(expression, from, to) {
    if (expression.length > 200) throw new Error("Use an expression of up to 200 characters.");
    const lower = number(from, "Lower x bound"), upper = number(to, "Upper x bound");
    const width = upper - lower;
    if (!(width > 0) || !Number.isFinite(width)) throw new Error("Enter a lower x bound smaller than the upper bound.");
    const evaluate = window.LearnStore.compileExpr(expression, []);
    const at = x => {
      const value = evaluate({ x });
      return Number.isFinite(value) ? value : null;
    };
    const points = Array.from({ length: 401 }, (_, index) => {
      const x = index === 400 ? upper : lower + (index / 400) * width;
      return [x, at(x)];
    });
    const plot = [];
    for (const [i, point] of points.entries()) {
      const previous = points[i - 1];
      if (previous && previous[1] !== null && point[1] !== null) {
        const midX = previous[0] / 2 + point[0] / 2, midY = at(midX);
        const expected = previous[1] / 2 + point[1] / 2;
        const crossesZero = (previous[1] < 0 && point[1] > 0) || (previous[1] > 0 && point[1] < 0);
        if (midY === null || (crossesZero && Math.abs(midY - expected) > Math.max(Math.abs(previous[1]), Math.abs(point[1])) / 2)) {
          plot.push([midX, null]);
        }
      }
      plot.push(point);
    }
    if (!points.some(([, y]) => y !== null)) throw new Error("The expression has no defined values at the sampled points.");
    return { points, plot };
  }

  function dsp(source, rate, windowName) {
    const fs = number(rate, "Sample rate");
    if (fs <= 0) throw new Error("Sample rate must be positive.");
    const tokens = source.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > 1024) throw new Error("Enter between 2 and 1024 samples.");
    const samples = tokens.map((token, i) => number(token, "Sample " + (i + 1)));
    const n = samples.length;
    if (windowName === "hann" && n < 4) throw new Error("Use at least four samples with the Hann window.");
    const weights = samples.map((_, i) => windowName === "hann" ? .5 * (1 - Math.cos(2 * Math.PI * i / n)) : 1);
    const sum = weights.reduce((total, w) => total + w, 0);
    const signal = samples.map((y, i) => [i / fs, y]);
    const spectrum = Array.from({ length: Math.floor(n / 2) + 1 }, (_, k) => {
      let re = 0, im = 0;
      for (let i = 0; i < n; i++) {
        const phase = 2 * Math.PI * k * i / n;
        re += samples[i] * weights[i] * Math.cos(phase);
        im -= samples[i] * weights[i] * Math.sin(phase);
      }
      const edge = k === 0 || k * 2 === n;
      return [k / n * fs, Math.hypot(re, im) / sum * (edge ? 1 : 2)];
    });
    if (signal.some(([x]) => !Number.isFinite(x)) || spectrum.some(([, y]) => !Number.isFinite(y))) {
      throw new Error("Sample values or rate are outside the supported numeric range.");
    }
    return { signal, spectrum };
  }

  function control(gainText, frequencyText, dampingText) {
    const gain = number(gainText, "DC gain");
    const wn = number(frequencyText, "Natural frequency");
    const zeta = number(dampingText, "Damping ratio");
    if (wn < 1e-6 || wn > 1e6 || zeta < 0 || zeta > 100 || Math.abs(gain) > 1e12) {
      throw new Error("Use ωₙ between 10⁻⁶ and 10⁶ rad/s, ζ from 0 to 100, and |K| up to 10¹².");
    }
    let poles, duration, response;
    if (zeta < 1) {
      const d = Math.sqrt(1 - zeta * zeta);
      poles = [[-zeta * wn, d * wn], [-zeta * wn, -d * wn]];
      duration = 12 * Math.PI / wn;
      response = u => 1 - Math.exp(-zeta * u) * (Math.cos(d * u) + zeta * Math.sin(d * u) / d);
    } else if (zeta === 1) {
      poles = [[-wn, 0], [-wn, 0]];
      duration = 8 / wn;
      response = u => 1 - (1 + u) * Math.exp(-u);
    } else {
      const fast = zeta + Math.sqrt(zeta * zeta - 1), slow = 1 / fast;
      poles = [[-slow * wn, 0], [-fast * wn, 0]];
      duration = 8 / (slow * wn);
      response = u => 1 - (fast * Math.exp(-slow * u) - slow * Math.exp(-fast * u)) / (fast - slow);
    }
    const step = Array.from({ length: 301 }, (_, i) => {
      const t = duration * i / 300;
      return [t, gain * response(wn * t)];
    });
    const frequency = Array.from({ length: 121 }, (_, i) => {
      const exponent = -2 + i / 30, ratio = 10 ** exponent;
      const magnitude = Math.abs(gain) / Math.hypot(1 - ratio ** 2, 2 * zeta * ratio);
      return [Math.log10(wn) + exponent, magnitude > 0 && Number.isFinite(magnitude) ? 20 * Math.log10(magnitude) : null];
    });
    return { poles, stable: zeta > 0, step, frequency };
  }

  const gates = {
    NOT: [1, x => 1 - x], BUF: [1, x => x], AND: [2, (a, b) => a & b],
    OR: [2, (a, b) => a | b], XOR: [2, (a, b) => a ^ b],
    NAND: [2, (a, b) => 1 - (a & b)], NOR: [2, (a, b) => 1 - (a | b)],
    XNOR: [2, (a, b) => 1 - (a ^ b)]
  };
  function logic(inputText, outputText, source) {
    const parseNames = text => text.trim().toUpperCase().split(/[\s,]+/).filter(Boolean);
    const valid = name => /^[A-Z][A-Z0-9_]{0,19}$/.test(name);
    const inputs = parseNames(inputText), outputs = parseNames(outputText);
    if (inputs.length < 1 || inputs.length > 8 || outputs.length < 1 || outputs.length > 8) {
      throw new Error("Use 1 to 8 input names and 1 to 8 output names.");
    }
    for (const names of [inputs, outputs]) {
      if (names.some(name => !valid(name)) || new Set(names).size !== names.length) throw new Error("Use unique signal names starting with a letter.");
    }
    const definitions = new Map();
    for (const { text, line } of lines(source, 48)) {
      const parts = text.toUpperCase().match(/^(\w+)\s*=\s*(\w+)\s*\(([^()]*)\)$/);
      if (!parts || !valid(parts[1])) throw new Error("Line " + line + " must look like Y = AND(A, B).");
      const [, name, type, args] = parts;
      const operands = args.split(",").map(arg => arg.trim());
      const gate = gates[type];
      if (!gate || operands.length !== gate[0]) throw new Error("Line " + line + " has an unknown gate or the wrong number of inputs.");
      if (inputs.includes(name) || definitions.has(name)) throw new Error("Signal " + name + " has multiple definitions.");
      definitions.set(name, { run: gate[1], operands });
    }
    const ready = new Set([...inputs, "0", "1"]), visiting = new Set(), order = [];
    function visit(name) {
      if (ready.has(name)) return;
      if (visiting.has(name)) throw new Error("Feedback loop at " + name + ". This simulator is for combinational logic.");
      const def = definitions.get(name);
      if (!def) throw new Error("Signal " + name + " is undefined.");
      visiting.add(name);
      def.operands.forEach(visit);
      visiting.delete(name);
      ready.add(name);
      order.push([name, def]);
    }
    definitions.forEach((_, name) => visit(name));
    outputs.forEach(visit);
    const rows = Array.from({ length: 2 ** inputs.length }, (_, i) => {
      const values = new Map([["0", 0], ["1", 1]]);
      inputs.forEach((name, j) => values.set(name, (i >> (inputs.length - j - 1)) & 1));
      for (const [name, def] of order) values.set(name, def.run(...def.operands.map(key => values.get(key))));
      return [...inputs, ...outputs].map(name => values.get(name));
    });
    return { labels: [...inputs, ...outputs], rows };
  }

  window.EngineeringTools = Object.freeze({ circuit, math, graph, dsp, control, logic });
})();
