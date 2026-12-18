/* Circuit Lab trace expressions and Probe display. */
(function () {
  "use strict";
  const complex = value => typeof value === "number" ? { re: value, im: 0 } : value;
  const pair = (re, im = 0) => ({ re, im });
  const magnitude = a => Math.hypot(a.re, a.im);
  const db = a => 20 * Math.log10(magnitude(a));
  const phase = a => Math.atan2(a.im, a.re) * 180 / Math.PI;
  const functions = {
    db: a => pair(db(a)), p: a => pair(phase(a)), m: a => pair(magnitude(a)),
    abs: a => pair(magnitude(a)), sqrt: a => {
      const r = magnitude(a);
      return pair(Math.sqrt(Math.max(0, (r + a.re) / 2)),
        (a.im < 0 ? -1 : 1) * Math.sqrt(Math.max(0, (r - a.re) / 2)));
    },
  };
  const binary = {
    "+": (a, b) => pair(a.re + b.re, a.im + b.im),
    "-": (a, b) => pair(a.re - b.re, a.im - b.im),
    "*": (a, b) => pair(a.re * b.re - a.im * b.im, a.re * b.im + a.im * b.re),
    "/": (a, b) => {
      const scale = b.re * b.re + b.im * b.im;
      return pair((a.re * b.re + a.im * b.im) / scale, (a.im * b.re - a.re * b.im) / scale);
    },
  };

  function parseExpression(source, vectors) {
    if (!source.trim() || source.length > 512) throw new Error("Enter a trace expression up to 512 characters.");
    const names = new Map([...vectors].map(([name, values]) => [name.toLowerCase().replace(/\s+/g, "").replaceAll("−", "-"), values]));
    const tokens = [];
    let rest = source.replaceAll("−", "-").trim();
    while (rest) {
      const token = /^(?:[vi]\(\s*[a-z\d_.$:!#-]+(?:\s*,\s*[^()\s]+)?\s*\)|[vi]-sweep\b|(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?|[a-z_][a-z\d_]*|[+*/()-])/i.exec(rest)?.[0];
      if (!token || tokens.length >= 160) throw new Error("Invalid trace expression near " + rest.slice(0, 24) + ".");
      tokens.push(token.toLowerCase().replace(/\s+/g, ""));
      rest = rest.slice(token.length).trimStart();
    }
    let index = 0;
    function take(token) {
      if (tokens[index] !== token) return false;
      index++;
      return true;
    }
    function close() {
      if (!take(")")) throw new Error("Expected a closing parenthesis.");
    }
    function primary() {
      if (take("+")) return primary();
      if (take("-")) {
        const operand = primary();
        return i => { const a = operand(i); return pair(-a.re, -a.im); };
      }
      if (take("(")) {
        const inside = expression();
        close();
        return inside;
      }
      const token = tokens[index++];
      if (Object.hasOwn(functions, token) && take("(")) {
        const operand = expression();
        close();
        return i => functions[token](operand(i));
      }
      if (token && /^[\d.]/.test(token)) {
        const value = pair(Number(token));
        return () => value;
      }
      if (names.has(token)) return i => complex(names.get(token)[i]) ?? pair(NaN);
      throw new Error(token ? "Unknown vector or function " + token + "." : "Expected a vector or a number.");
    }
    function chain(read, operators) {
      let left = read();
      while (operators.includes(tokens[index])) {
        const operation = binary[tokens[index++]], a = left, b = read();
        left = i => operation(a(i), b(i));
      }
      return left;
    }
    const product = () => chain(primary, ["*", "/"]);
    const expression = () => chain(product, ["+", "-"]);
    const read = expression();
    if (index !== tokens.length) throw new Error("Unexpected token " + tokens[index] + ".");
    return read;
  }

  const colors = ["#1789b2", "#cc623f", "#8562d3", "#008c64", "#be5596", "#a66c13", "#527cd2", "#a16b87"];
  const color = index => colors[index % colors.length];
  const units = { voltage: "V", current: "A", frequency: "Hz", time: "s" };
  const prefixes = { "-12": "p", "-9": "n", "-6": "µ", "-3": "m", 0: "", 3: "k", 6: "M", 9: "G", 12: "T" };
  function format(value, unit = "") {
    if (!Number.isFinite(value)) return "—";
    if (!value) return ("0 " + unit).trim();
    const exponent = 3 * Math.floor(Math.log10(Math.abs(value)) / 3);
    if (Math.abs(exponent) > 12 || unit === "dB" || unit === "°") return (+value.toPrecision(4) + " " + unit).trim();
    return (+(value / 10 ** exponent).toPrecision(4) + " " + prefixes[exponent] + unit).trim();
  }
  const html = (tag, value = "") => Object.assign(document.createElement(tag), { textContent: value });
  const svg = (tag, attrs, value = "") => {
    const el = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [name, attr] of Object.entries(attrs)) el.setAttribute(name, attr);
    el.textContent = value;
    return el;
  };
  const axis = (log = false) => ({ log, min: "", max: "" });
  const panel = log => ({ traces: [], x: axis(log), ys: [axis()], zoom: null });
  const finite = values => {
    let low = Infinity, high = -Infinity;
    for (const value of values) if (Number.isFinite(value)) { low = Math.min(low, value); high = Math.max(high, value); }
    return [low, high];
  };
  const mapped = (value, log) => log ? Math.log10(value) : value;

  function domain(values, settings) {
    const [low, high] = finite(values.map(value => mapped(value, settings.log)));
    const start = settings.min === "" ? low : mapped(+settings.min, settings.log);
    const stop = settings.max === "" ? high : mapped(+settings.max, settings.log);
    if (!Number.isFinite(start) || !Number.isFinite(stop)) return [0, 1];
    if (start === stop) {
      const pad = Math.abs(start) * .08 || 1;
      return [start - pad, stop + pad];
    }
    return start < stop ? [start, stop] : [stop, start];
  }

  function create(container, ui) {
    let result, vectors, x, xs, xLabel, xUnit, useLog;
    let panels = [], active = 0, dark = true, cursorOn = false, cursor = [0, 0], cursorTarget = 0, area = false;
    const chartWidth = 900, chartHeight = 310, left = 102, right = 798, top = 22, bottom = 258;
    const activePanel = () => panels[active];
    const allTraces = () => panels.flatMap(p => p.traces);

    function trace(expression, label, colorIndex, y = 0, conversion = "", units = "", owner = activePanel()) {
      if (!owner || owner.traces.some(t => t.label === label && t.y === y)) return;
      const read = parseExpression(expression, vectors);
      const convert = conversion === "db" ? db : conversion === "phase" ? phase : a => a.re;
      owner.traces.push({ expression, label, colorIndex: colorIndex ?? allTraces().length, y, conversion, units,
        values: xs.map((_, i) => convert(read(i))) });
    }

    function setResult(next, options = {}) {
      result = next; area = false; active = 0;
      if (!result) { container.replaceChildren(); return; }
      useLog = Boolean(options.log);
      panels = [panel(useLog)];
      vectors = new Map(result.vectors.map(v => [v.name, v.values]));
      for (const [alias, name] of options.aliases || []) if (vectors.has(name)) vectors.set(alias, vectors.get(name));
      x = result.vectors.find(v => ["time", "frequency"].includes(v.type)) || result.vectors[0];
      xs = result.kind === "op" ? [0] : x.values.map(v => complex(v).re);
      vectors.set("v(0)", xs.map(() => 0));
      xUnit = units[x.type] || (x.name.includes("i-sweep") ? "A" : result.kind === "dc" ? "V" : "");
      xLabel = { time: "Time", frequency: "Frequency", dc: "Source sweep", op: "Sample" }[x.type] ||
        (result.kind === "dc" ? "Source sweep" : result.kind === "op" ? "Sample" : x.name);
      cursor = [0, Math.max(0, xs.length - 1)];
      markers(options.markers || [], options.fallback);
    }

    function markers(items, fallback) {
      if (!result) return;
      for (const p of panels) p.traces = p.traces.filter(t => !t.marker);
      const output = items.length ? items : fallback ? [fallback] : [];
      const separateCurrents = result.kind !== "ac" && output.some(t => t.unit === "A") && output.some(t => t.unit === "V");
      const owner = panels[0];
      if (separateCurrents && owner.ys.length === 1) { owner.ys.push(axis()); owner.zoom = null; }
      for (const t of output) {
        const count = owner.traces.length;
        const ac = result.kind === "ac";
        trace(t.expression, t.label, t.color, separateCurrents && t.unit === "A" ? 1 : 0, ac ? "db" : "", ac ? "dB" : t.unit, owner);
        if (count !== owner.traces.length) owner.traces.at(-1).marker = true;
      }
      render();
    }

    function bounds(p) {
      return p.zoom || { x: domain(xs, p.x), ys: p.ys.map((settings, i) =>
        domain(p.traces.filter(t => t.y === i).flatMap(t => t.values), settings)) };
    }

    function nearest(p, value) {
      let chosen = 0, distance = Infinity;
      for (const [i, x] of xs.entries()) {
        const d = Math.abs(mapped(x, p.x.log) - value);
        if (d < distance) { chosen = i; distance = d; }
      }
      return chosen;
    }

    function paint(p, index) {
      const d = bounds(p);
      const chart = svg("svg", { viewBox: "0 0 " + chartWidth + " " + chartHeight, class: "cl-chart",
        role: "img", "aria-label": "Simulation plot " + (index + 1) });
      const map = (value, [min, max], a, b) => a + (b - a) * (value - min) / (max - min);
      const toX = value => map(mapped(value, p.x.log), d.x, left, right);
      const toY = (value, i) => map(mapped(value, p.ys[i].log), d.ys[i], bottom, top);
      const unmap = (value, settings) => settings.log ? 10 ** value : value;
      const line = (x1, y1, x2, y2, attrs = {}) => svg("line", { x1, y1, x2, y2, ...attrs });
      const tick = (x, y, text, anchor = "middle") => svg("text", { x, y, "text-anchor": anchor }, text);
      const clip = svg("clipPath", { id: "cl-plot-clip-" + index });
      clip.append(svg("rect", { x: left, y: top, width: right - left, height: bottom - top }));
      chart.append(clip);
      const yUnits = p.ys.map((_, i) => [...new Set(p.traces.filter(t => t.y === i).map(t => t.units).filter(Boolean))].join(" / "));
      const ticks = (range, settings) => {
        const [lo, hi] = range;
        if (settings.log && hi - lo >= 2) {
          const stride = Math.max(1, Math.ceil((hi - lo) / 7));
          const values = [];
          for (let v = Math.ceil(lo); v <= hi; v += stride) values.push(v);
          return values;
        }
        return Array.from({ length: 6 }, (_, i) => lo + (hi - lo) * i / 5);
      };
      for (const v of ticks(d.x, p.x)) {
        const x = map(v, d.x, left, right);
        chart.append(line(x, top, x, bottom, { class: "cl-chart-grid" }), tick(x, bottom + 18, format(unmap(v, p.x), xUnit)));
      }
      for (const [i, yAxis] of p.ys.entries()) {
        if (i && !p.traces.some(t => t.y === i)) continue;
        for (const v of ticks(d.ys[i], yAxis)) {
          const y = map(v, d.ys[i], bottom, top);
          if (!i) chart.append(line(left, y, right, y, { class: "cl-chart-grid" }));
          chart.append(tick(i ? right + 8 : left - 8, y + 4, format(unmap(v, yAxis), yUnits[i]), i ? "start" : "end"));
        }
        chart.append(svg("text", { transform: "translate(" + (i ? chartWidth - 12 : 12) + " " + (top + bottom) / 2 + ") rotate(-90)",
          "text-anchor": "middle" }, yUnits[i] ? "Y" + (i + 1) + " (" + yUnits[i] + ")" : "Y" + (i + 1)));
      }
      chart.append(svg("rect", { x: left, y: top, width: right - left, height: bottom - top, class: "cl-chart-border" }),
        tick((left + right) / 2, 300, xLabel + (xUnit ? " (" + xUnit + ")" : "")));
      const curves = svg("g", { "clip-path": "url(#cl-plot-clip-" + index + ")" });
      for (const t of p.traces) {
        const tone = color(t.colorIndex);
        let d = "", connected = false;
        const stride = Math.max(1, Math.ceil(xs.length / 5000));
        for (let i = 0; i < xs.length; i++) {
          const x = toX(xs[i]), y = toY(t.values[i], t.y);
          if (!Number.isFinite(x) || !Number.isFinite(y)) { connected = false; continue; }
          if (i % stride && i !== xs.length - 1) continue;
          if (xs.length === 1) curves.append(svg("circle", { cx: x, cy: y, r: 4, fill: tone }));
          else d += (connected ? "L" : "M") + x.toFixed(2) + " " + y.toFixed(2);
          connected = true;
        }
        curves.append(svg("path", { d, stroke: tone, class: "cl-curve", "stroke-dasharray": t.conversion === "phase" ? "6 3" : "" }));
      }
      if (cursorOn) cursor.forEach((i, j) => {
        const x = toX(xs[i]);
        if (!Number.isFinite(x) || x < left || x > right) return;
        curves.append(line(x, top, x, bottom, { class: "cl-chart-cursor", "stroke-dasharray": j ? "2 3" : "7 3" }),
          tick(x + (j ? -4 : 4), top + 14, "A" + (j + 1), j ? "end" : "start"));
      });
      chart.append(curves);
      const point = e => {
        const at = chart.createSVGPoint();
        at.x = e.clientX; at.y = e.clientY;
        return at.matrixTransform(chart.getScreenCTM().inverse());
      };
      let start, box;
      chart.addEventListener("pointerdown", e => {
        const at = point(e);
        if (at.x < left || at.x > right || at.y < top || at.y > bottom) return;
        active = index;
        if (area) {
          start = at;
          box = svg("rect", { class: "cl-chart-area" });
          chart.append(box);
          chart.setPointerCapture(e.pointerId);
        } else if (cursorOn) {
          cursor[e.shiftKey ? 1 : cursorTarget] = nearest(p, map(at.x, [left, right], ...d.x));
          render();
        }
      });
      chart.addEventListener("pointermove", e => {
        if (!start) return;
        const at = point(e);
        for (const [name, value] of Object.entries({ x: Math.min(start.x, at.x), y: Math.min(start.y, at.y),
          width: Math.abs(at.x - start.x), height: Math.abs(at.y - start.y) })) box.setAttribute(name, value);
      });
      chart.addEventListener("pointerup", e => {
        if (!start) return;
        const at = point(e);
        const clamp = (v, a, b) => Math.max(a, Math.min(v, b));
        if (Math.abs(at.x - start.x) > 8 && Math.abs(at.y - start.y) > 8) {
          const x = [start.x, at.x].sort((a, b) => a - b).map(v => map(clamp(v, left, right), [left, right], ...d.x));
          const ys = d.ys.map(range => [start.y, at.y].sort((a, b) => b - a)
            .map(v => map(clamp(v, top, bottom), [bottom, top], ...range)));
          if (x[0] < x[1] && ys.every(y => y[0] < y[1])) p.zoom = { x, ys };
          area = false;
        }
        start = null; box.remove(); render();
      });
      chart.addEventListener("pointercancel", () => { start = null; box?.remove(); });
      if (area || cursorOn) chart.classList.add("cl-chart-target");
      return chart;
    }

    function cursorRows(table) {
      table.tBodies[0]?.remove();
      const body = table.createTBody();
      for (const t of [{ label: xLabel, values: xs, units: xUnit }, ...activePanel().traces]) {
        const row = body.insertRow(), a = t.values[cursor[0]], b = t.values[cursor[1]];
        const th = html("th", t.label); th.scope = "row"; row.append(th);
        for (const value of [a, b, b - a]) row.insertCell().textContent = format(value, t.units);
      }
    }

    function readout() {
      const section = html("section"), controls = html("div");
      const table = html("table"), header = table.createTHead().insertRow();
      section.className = "cl-cursors"; controls.className = "cl-bar";
      const chooser = ui.field(controls, "Click moves", String(cursorTarget), { tag: "select", choices: { 0: "A1", 1: "A2" } });
      chooser.addEventListener("change", () => { cursorTarget = +chooser.value; });
      cursor.forEach((i, j) => {
        const input = ui.field(controls, "A" + (j + 1), i);
        input.type = "range"; input.min = 0; input.max = xs.length - 1; input.value = i;
        input.dataset.cursor = j;
        input.addEventListener("input", () => {
          cursor[j] = +input.value;
          container.querySelectorAll(".cl-chart").forEach((chart, index) => chart.replaceWith(paint(panels[index], index)));
          cursorRows(table);
        });
      });
      section.append(controls);
      for (const label of ["Quantity", "A1", "A2", "A2 − A1"]) {
        const th = html("th", label); th.scope = "col"; header.append(th);
      }
      cursorRows(table);
      section.append(table);
      return section;
    }

    function render() {
      if (!result) return;
      const focus = document.activeElement?.dataset.cursor;
      container.replaceChildren();
      container.classList.toggle("cl-probe-dark", dark);
      container.classList.toggle("cl-probe-cursors", cursorOn);
      const controls = html("div"); controls.className = "cl-bar cl-probe-controls";
      if (panels.length > 1) {
        const input = ui.field(controls, "Active plot", String(active), {
          tag: "select", choices: Object.fromEntries(panels.map((_, i) => [i, "Plot " + (i + 1)])),
        });
        input.addEventListener("change", () => { active = +input.value; render(); });
      }
      if (area) controls.append(html("span", "Drag an area on the plot to zoom."));
      container.append(controls);
      for (const [i, p] of panels.entries()) {
        const figure = html("figure"), legend = html("figcaption");
        figure.className = "cl-plot";
        figure.append(paint(p, i));
        for (const t of p.traces) {
          const label = html("span", t.label + (t.units ? " (" + t.units + ")" : ""));
          const sample = svg("svg", { width: 14, height: 9, "aria-hidden": true });
          sample.append(svg("path", { d: "M0 4.5H14", stroke: color(t.colorIndex), "stroke-width": 3 }));
          label.prepend(sample);
          legend.append(label);
        }
        if (!p.traces.length) legend.append(html("span", "Use Trace → Add trace to select a vector."));
        figure.append(legend);
        container.append(figure);
      }
      if (cursorOn) container.append(readout());
      if (focus !== undefined) container.querySelector('[data-cursor="' + focus + '"]')?.focus({ preventScroll: true });
    }

    function requireResult(callback) {
      return () => { if (!result) throw new Error("Run a simulation to open Probe."); callback(); };
    }
    function add() {
      ui.openDialog("Add Traces");
      const p = activePanel();
      const { form, finish } = ui.formFor(() => {
        const conversion = display.value, y = Number(yAxis.value);
        const formula = expression.value.trim();
        const unit = conversion === "phase" ? "°" : conversion === "db" ? "dB" :
          /^db\(/i.test(formula) ? "dB" : /^p\(/i.test(formula) ? "°" :
          units[result.vectors.find(v => v.name === formula.toLowerCase())?.type] || "";
        trace(formula, formula, undefined, y, conversion, unit);
        render();
      });
      const filter = ui.field(form, "Filter vectors", "");
      const select = ui.field(form, "Simulation vectors", "", { tag: "select" });
      select.size = 7;
      const expression = ui.field(form, "Trace expression", "", { max: 512 });
      expression.placeholder = "V(out)/V(in)";
      const display = ui.field(form, "Display", result.kind === "ac" ? "db" : "real",
        { tag: "select", choices: { real: "Value / real part", db: "Magnitude (dB)", phase: "Phase (degrees)" } });
      expression.addEventListener("input", () => {
        if (/\b(?:DB|P|M|ABS|sqrt)\s*\(/i.test(expression.value)) display.value = "real";
      });
      const yAxis = ui.field(form, "Vertical axis", "0", {
        tag: "select", choices: Object.fromEntries(p.ys.map((_, i) => [i, "Y" + (i + 1)])),
      });
      const list = () => {
        select.replaceChildren(...[...vectors.keys()].filter(n => n.toLowerCase().includes(filter.value.trim().toLowerCase()))
          .map(n => new Option(n, n)));
      };
      filter.addEventListener("input", list);
      select.addEventListener("change", () => { expression.value = select.value; });
      list(); finish("Add trace"); filter.focus();
    }

    function settings() {
      ui.openDialog("Axis settings");
      const p = activePanel(), controls = [];
      const { form, finish } = ui.formFor(() => {
        const axes = controls.map(({ scale, min, max }) => {
          const a = { log: scale.value === "log", min: min.value.trim(), max: max.value.trim() };
          if ([a.min, a.max].some(v => v !== "" && (!Number.isFinite(+v) || (a.log && +v <= 0))) ||
              (a.min && a.max && +a.min >= +a.max)) throw new Error("Enter an increasing axis range. Log limits must be positive.");
          return a;
        });
        [p.x, ...p.ys] = axes;
        p.zoom = null; render();
      });
      for (const [i, a] of [p.x, ...p.ys].entries()) {
        const group = html("fieldset");
        group.append(html("legend", i ? "Y" + i + " axis" : "X axis"));
        controls.push({
          scale: ui.field(group, "Scale", a.log ? "log" : "linear", { tag: "select", choices: { linear: "Linear", log: "Logarithmic" } }),
          min: ui.field(group, "Minimum (blank for auto)", a.min),
          max: ui.field(group, "Maximum (blank for auto)", a.max),
        });
        form.append(group);
      }
      finish("Apply");
    }

    function zoom(factor) {
      const p = activePanel(), d = bounds(p);
      const scale = ([lo, hi]) => [(lo + hi) / 2 - (hi - lo) * factor / 2, (lo + hi) / 2 + (hi - lo) * factor / 2];
      p.zoom = { x: scale(d.x), ys: d.ys.map(scale) }; render();
    }

    function exportCsv() {
      const traces = allTraces();
      const csv = s => '"' + s.replaceAll('"', '""') + '"';
      const columns = traces.flatMap(t => {
        if (result.kind !== "ac" || t.conversion !== "db") return [[t.label, i => t.values[i]]];
        const read = parseExpression(t.expression, vectors);
        return [[t.label + " real", i => read(i).re], [t.label + " imaginary", i => read(i).im],
          [t.label + " magnitude (dB)", i => t.values[i]], [t.label + " phase (deg)", i => phase(read(i))]];
      });
      const rows = [[result.kind === "op" ? "Sample" : x.name, ...columns.map(([label]) => label)].map(csv).join(",")];
      xs.forEach((value, i) => rows.push([value, ...columns.map(([, read]) => {
        const sample = read(i);
        return Number.isFinite(sample) ? sample : "";
      })].join(",")));
      ui.download(rows.join("\r\n"), "csv", "text/csv");
    }

    const actions = {
      traceAdd: add, traceClear: () => { panels.forEach(p => { p.traces = []; }); render(); },
      axes: settings, axisAdd: () => {
        const p = activePanel();
        if (p.ys.length > 1) throw new Error("This plot already has a second Y axis.");
        p.ys.push(axis()); p.zoom = null; render();
      },
      plotAdd: () => {
        if (panels.length >= 8) throw new Error("Probe supports up to eight plots.");
        panels.push(panel(useLog)); active = panels.length - 1; render();
      },
      plotFit: () => { const p = activePanel(); p.zoom = null; p.x.min = p.x.max = ""; p.ys.forEach(a => { a.min = a.max = ""; }); render(); },
      plotArea: () => { area = !area; render(); },
      plotIn: () => zoom(.75), plotOut: () => zoom(4 / 3),
      cursors: () => { cursorOn = !cursorOn; render(); },
      background: () => { dark = !dark; render(); }, csv: exportCsv,
    };
    return { setResult, markers, actions: Object.fromEntries(Object.entries(actions).map(([name, fn]) => [name, requireResult(fn)])) };
  }

  window.CircuitProbe = Object.freeze({ parseExpression, create, format, color });
})();
