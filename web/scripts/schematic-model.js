/* Circuit Lab document validation, connectivity, and SPICE translation. Coordinates are grid units. */
(function () {
  "use strict";
  const pair = [[-2, 0, "+"], [2, 0, "−"]];
  const bjt = [[2, -1, "C"], [-2, 0, "B"], [2, 1, "E"]];
  const fet = [[2, -1, "D"], [-2, 0, "G"], [2, 1, "S"], [0, 2, "B"]];
  const opamp = [[-2, -1, "+"], [-2, 1, "−"], [2, 0, "OUT"]];
  const control = [...pair, [-1, 2, "C+"], [1, 2, "C−"]];
  const library = Object.freeze({
    R: ["Resistor", "R", "1k", pair, "M-20 0H-12L-9 -6 -3 6 3 -6 9 6 12 0H20"],
    C: ["Capacitor", "C", "1u", pair, "M-20 0H-4M-4 -9V9M4 -9V9M4 0H20"],
    L: ["Inductor", "L", "1m", pair, "M-20 0H-12Q-8 -13 -4 0Q0 -13 4 0Q8 -13 12 0H20"],
    V: ["Voltage source", "V", "DC 5", pair, "M-20 0H-10M10 0H20M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0M-7 0H-1M-4 -3V3M2 0H7"],
    I: ["Current source", "I", "DC 1m", pair, "M-20 0H-10M10 0H20M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0M-6 0H6L2 -4M6 0L2 4"],
    D: ["Diode", "D", "DLAB", pair, "M-20 0H-7M-7 -7L7 0 -7 7ZM7 -7V7M7 0H20"],
    NPN: ["NPN transistor", "Q", "QNPN", bjt, "M-20 0H-7M-7 -10V10M-7 -4L9 -10H20M-7 4L9 10H20M4 4L9 10H2"],
    PNP: ["PNP transistor", "Q", "QPNP", bjt, "M-20 0H-7M-7 -10V10M-7 -4L9 -10H20M-7 4L9 10H20M1 3L-5 5 0 10"],
    NMOS: ["NMOS", "M", "NLAB", fet, "M-20 0H-7M-7 -11V11M-2 -10V10M-2 -8H8V-10H20M-2 8H8V10H20M-2 0H0V20M0 0L5 -4"],
    PMOS: ["PMOS", "M", "PLAB", fet, "M-20 0H-12M-12 0A2.5 2.5 0 1 0 -7 0A2.5 2.5 0 1 0 -12 0M-7 -11V11M-2 -10V10M-2 -8H8V-10H20M-2 8H8V10H20M-2 0H0V20M0 0L-4 -4"],
    OPAMP: ["Powered op-amp", "X", "LABOA5", [...opamp, [0, -2, "V+"], [0, 2, "V−"]], "M-20 -10H-12M-20 10H-12M-12 -17L16 0 -12 17ZM16 0H20M0 -20V-10M0 20V10M-10 -9H-5M-7.5 -11.5V-6.5M-10 9H-5"],
    OPAMP3: ["Three-pin op-amp", "X", "LABOA3", opamp, "M-20 -10H-12M-20 10H-12M-12 -17L16 0 -12 17ZM16 0H20M-10 -9H-5M-7.5 -11.5V-6.5M-10 9H-5"],
    E: ["VCVS", "E", "2", control, "M-20 0H-10M-10 0L0 -10 10 0 0 10ZM10 0H20M-10 20V10M10 20V10M-7 0H-1M-4 -3V3M2 0H7"],
    G: ["VCCS", "G", "1m", control, "M-20 0H-10M-10 0L0 -10 10 0 0 10ZM10 0H20M-10 20V10M10 20V10M-6 0H6L2 -4M6 0L2 4"],
    X: ["Subcircuit", "X", "", [], "M-13 -13H13V13H-13Z"],
    GND: ["Ground", "", "", [[0, 0, "0"]], "M0 0V8M-9 8H9L0 17Z"],
    LABEL: ["Net label", "", "out", [[0, 0, "Net"]], "M0 0H8M8 -7H31V7H8Z"],
  });
  const models = {
    DLAB: [".model DLAB D(IS=5e-9 N=1.8 RS=0.6 CJO=4p TT=5n)"],
    QNPN: [".model QNPN NPN(IS=7e-15 BF=150 VAF=75 IKF=0.12 RB=15 CJE=9p CJC=4p TF=350p TR=50n)"],
    QPNP: [".model QPNP PNP(IS=8e-15 BF=120 VAF=50 IKF=0.08 RB=20 CJE=11p CJC=5p TF=450p TR=70n)"],
    NLAB: [".model NLAB NMOS(LEVEL=1 VTO=1.5 KP=120u LAMBDA=0.02 GAMMA=0.4 PHI=0.65)"],
    PLAB: [".model PLAB PMOS(LEVEL=1 VTO=-1.5 KP=55u LAMBDA=0.025 GAMMA=0.4 PHI=0.65)"],
    LABOA3: [".subckt LABOA3 ip im out", "Rinput ip im 10meg",
      "Egain gain 0 ip im 100k", "Rpole gain pole 1k", "Cpole pole 0 15.915u",
      "Ebuffer buf 0 pole 0 1", "Rout buf out 25", ".ends LABOA3"],
    LABIDEAL: [".subckt LABIDEAL ip im out", "Egain out 0 ip im 100meg", ".ends LABIDEAL"],
    LABOA5: [".subckt LABOA5 ip im out vp vm", "Rinput ip im 10meg",
      "Egain gain 0 ip im 100k", "Rpole gain pole 1k", "Cpole pole 0 15.915u",
      "Bbuffer buf 0 V=max(V(vm),min(V(vp),V(pole)))", "Rout buf out 25", ".ends LABOA5"],
  };
  const maxText = 262144;
  const empty = () => ({ version: 1, parts: [], wires: [], labels: [], analysis: { kind: "op" }, extraLines: [] });
  const key = ({ x, y }) => x + "," + y;
  const word = /^[a-z0-9_.$:!#-]+$/i;
  const coordinate = n => Number.isInteger(n) && Math.abs(n) <= 10000;
  const point = p => p && coordinate(p.x) && coordinate(p.y);
  const ends = w => [{ x: w.x1, y: w.y1 }, { x: w.x2, y: w.y2 }];
  const onWire = (p, w) => w.x1 === w.x2
    ? p.x === w.x1 && p.y >= Math.min(w.y1, w.y2) && p.y <= Math.max(w.y1, w.y2)
    : p.y === w.y1 && p.x >= Math.min(w.x1, w.x2) && p.x <= Math.max(w.x1, w.x2);
  const text = (s, max) => typeof s === "string" && s.length <= max && !/[\x00-\x08\x0a-\x1f\x7f]/.test(s);
  const fail = message => { throw new Error(message); };
  const pins = p => {
    const offsets = p.type === "X" ? Array.from({ length: p.params.count },
      (_, i) => [i % 2 ? 2 : -2, Math.floor(i / 2) * 2, String(i + 1)]) : library[p.type][3];
    return offsets.map(([x, y, name]) => {
      if (p.mirror) x = -x;
      for (let i = 0; i < p.rot; i++) [x, y] = [-y, x];
      return { x: p.x + x, y: p.y + y, name };
    });
  };
  function makePart(doc, type, x, y) {
    const [, prefix, value] = library[type];
    let n = 1;
    while (doc.parts.some(p => p.ref.toUpperCase() === prefix + n)) n++;
    const ids = new Set(doc.parts.map(part => part.id));
    let sequence = doc.parts.length + 1;
    while (ids.has("p" + sequence)) sequence++;
    return { id: "p" + sequence,
      type, x, y, rot: 0, mirror: false, ref: prefix ? prefix + n : "", value,
      params: { spice: type === "NMOS" || type === "PMOS" ? "W=10u L=1u" : "" } };
  }

  function validate(doc) {
    if (!doc || doc.version !== 1 || (doc.title !== undefined && !text(doc.title, 200)) ||
        !Array.isArray(doc.parts) || !Array.isArray(doc.wires) ||
        !Array.isArray(doc.labels) || !Array.isArray(doc.extraLines) || !doc.analysis ||
        doc.parts.length > 400 || doc.wires.length > 2000 || doc.labels.length > 3200 ||
        doc.extraLines.length > 2000) fail("Invalid schematic or document limits exceeded.");
    const ids = new Set();
    for (const p of doc.parts) {
      if (!point(p) || !Object.hasOwn(library, p.type) || !text(p.id, 80) || !p.id || ids.has(p.id) ||
          !text(p.ref, 80) || !text(p.value, 1000) || ![0, 1, 2, 3].includes(p.rot) ||
          typeof p.mirror !== "boolean" || !p.params || !text(p.params.spice, 1000) ||
          (p.type === "X" && (!Number.isInteger(p.params.count) || p.params.count < 1 || p.params.count > 16))) {
        fail("Invalid component in schematic.");
      }
      ids.add(p.id);
    }
    for (const w of doc.wires) {
      if (!w || !ends(w).every(point) || (w.x1 === w.x2) === (w.y1 === w.y2)) fail("Wires must be nonzero horizontal or vertical segments.");
    }
    for (const label of doc.labels) {
      if (!point(label) || !text(label.name, 80) || !word.test(label.name) ||
          (label.side !== undefined && !["left", "right", "up", "down"].includes(label.side))) fail("Invalid net label.");
    }
    if (doc.notes !== undefined && (!Array.isArray(doc.notes) || doc.notes.length > 400 ||
        doc.notes.some(note => !point(note) || !text(note.value, 200)))) fail("Invalid schematic text.");
    if (doc.markers !== undefined && (!Array.isArray(doc.markers) || doc.markers.length > 64 ||
        doc.markers.some(marker => !point(marker) || !["voltage", "current", "difference"].includes(marker.kind) ||
          (marker.kind === "current" && (!text(marker.id, 80) || !Number.isInteger(marker.pin) || marker.pin < 0 || marker.pin > 15)) ||
          (marker.kind === "difference" && !point(marker.negative))))) fail("Invalid schematic marker.");
    const fields = ["kind", "src", "start", "stop", "step", "scale", "n", "tstep", "tstop", "tstart", "tmax", "temperature"];
    if (!["op", "dc", "ac", "tran"].includes(doc.analysis.kind) ||
        Object.entries(doc.analysis).some(([k, v]) => !fields.includes(k) || !text(v, 80)) ||
        doc.extraLines.some(line => !text(line, 4000) || /^\s*\.end(?:\s|$)/i.test(line))) fail("Invalid analysis or extra SPICE lines.");
    return doc;
  }

  function serialize(doc) {
    const encoded = JSON.stringify(validate(doc));
    if (encoded.length > maxText) fail("Schematic exceeds the 256 KiB document limit.");
    return encoded;
  }

  function parse(encoded) {
    const source = typeof encoded === "string" ? encoded : serialize(encoded);
    if (source.length > maxText) fail("Schematic exceeds the 256 KiB document limit.");
    return validate(JSON.parse(source));
  }

  function unionFind() {
    const parent = new Map();
    const root = k => {
      if (!parent.has(k)) parent.set(k, k);
      let r = k;
      while (parent.get(r) !== r) r = parent.get(r);
      while (k !== r) { const next = parent.get(k); parent.set(k, r); k = next; }
      return r;
    };
    return { root, join(a, b) { parent.set(root(a), root(b)); } };
  }

  function connectivity(doc) {
    const uf = unionFind(), anchors = new Map(), pinMap = new Map();
    const add = p => {
      const k = key(p);
      if (!anchors.has(k)) anchors.set(k, { x: p.x, y: p.y, pins: 0, labels: 0, directions: new Set() });
      return anchors.get(k);
    };
    const labels = doc.labels.slice();
    for (const p of doc.parts) {
      const positions = pins(p);
      pinMap.set(p.id, positions);
      positions.forEach(q => add(q).pins++);
      if (p.type === "GND" || p.type === "LABEL") labels.push({ ...positions[0], name: p.type === "GND" ? "0" : p.value });
    }
    for (const label of labels) add(label).labels++;
    for (const w of doc.wires) {
      const [a, b] = ends(w);
      add(a); add(b);
      uf.join(key(a), key(b));
    }
    // Only anchors (ends, terminals, labels) create a junction at an intersection.
    for (const p of anchors.values()) {
      for (const w of doc.wires) {
        if (!onWire(p, w)) continue;
        uf.join(key(p), key(ends(w)[0]));
        if (p.x > Math.min(w.x1, w.x2)) p.directions.add("left");
        if (p.x < Math.max(w.x1, w.x2)) p.directions.add("right");
        if (p.y > Math.min(w.y1, w.y2)) p.directions.add("up");
        if (p.y < Math.max(w.y1, w.y2)) p.directions.add("down");
      }
    }
    const names = new Map(), explicit = new Map(), terminalCounts = new Map();
    const normalize = name => /^(0|gnd)$/i.test(name) ? "0" : name.toLowerCase();
    for (const label of labels) {
      if (!word.test(label.name)) continue;
      const name = normalize(label.name);
      if (explicit.has(name)) uf.join(explicit.get(name), key(label));
      else explicit.set(name, key(label));
    }
    for (const [name, pos] of explicit) {
      const root = uf.root(pos);
      if (name === "0" || !names.has(root)) names.set(root, name);
    }
    let index = 1;
    for (const p of doc.parts) {
      if (p.type === "GND" || p.type === "LABEL") continue;
      for (const pos of pinMap.get(p.id)) {
        const root = uf.root(key(pos));
        terminalCounts.set(root, (terminalCounts.get(root) || 0) + 1);
      }
    }
    for (const k of anchors.keys()) {
      const r = uf.root(k);
      if (names.has(r)) continue;
      let name;
      do { name = "N" + String(index++).padStart(3, "0"); } while (explicit.has(name.toLowerCase()));
      names.set(r, name);
    }
    return { anchors, pinMap, hasGround: explicit.has("0"),
      nodeAt: p => {
        if (anchors.has(key(p))) return names.get(uf.root(key(p)));
        const wire = doc.wires.find(w => onWire(p, w));
        return wire ? names.get(uf.root(key(ends(wire)[0]))) : undefined;
      },
      connected: p => {
        const r = uf.root(key(p));
        return names.get(r) === "0" || terminalCounts.get(r) > 1;
      } };
  }

  const suffixes = { t: 1e12, g: 1e9, meg: 1e6, k: 1e3, mil: 25.4e-6, m: 1e-3, u: 1e-6, n: 1e-9, p: 1e-12, f: 1e-15, a: 1e-18 };
  function number(s) {
    const match = /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(meg|mil|[tgkmunpfa])?$/i.exec(s || "");
    return match ? Number(match[1]) * (suffixes[match[2]?.toLowerCase()] ?? 1) : NaN;
  }
  function analysisCard(a, refs) {
    const issues = () => fail("Enter a valid " + a.kind.toUpperCase() + " analysis range and step.");
    const finite = values => values.every(s => Number.isFinite(number(s)));
    if (a.kind === "op") return ".op";
    if (a.kind === "dc") {
      if (!refs.has(a.src?.toLowerCase())) fail("Choose an independent voltage or current source for the DC sweep.");
      const [start, stop, step] = [a.start, a.stop, a.step].map(number);
      if (a.scale === "dec") {
        const decades = Math.log10(stop / start);
        if (!finite([a.start, a.stop, a.step]) || start <= 0 || stop <= start ||
            !Number.isInteger(step) || step < 1 || decades * step > 1000) issues();
        const values = Array.from({ length: Math.floor(decades * step + 1e-10) + 1 },
          (_, i) => +(start * 10 ** (i / step)).toPrecision(12));
        if (Math.abs(values.at(-1) / stop - 1) > 1e-10) values.push(stop);
        return values.map(value => [".dc", a.src, value, value, 1].join(" "));
      }
      const count = (stop - start) / step;
      if ((a.scale && a.scale !== "lin") || !finite([a.start, a.stop, a.step]) ||
          !Number.isFinite(count) || count <= 0 || count > 50000) issues();
      return [".dc", a.src, a.start, a.stop, a.step].join(" ");
    }
    if (a.kind === "ac") {
      if (!["dec", "oct", "lin"].includes(a.scale) || !/^\d+$/.test(a.n) || +a.n < 1 || +a.n > 10000 ||
          !finite([a.start, a.stop]) || number(a.start) <= 0 || number(a.stop) <= number(a.start)) issues();
      const axis = a.scale === "dec" ? Math.log10 : Math.log2;
      if (a.scale !== "lin" && +a.n * (axis(number(a.stop)) - axis(number(a.start))) > 50000) issues();
      return [".ac", a.scale, a.n, a.start, a.stop].join(" ");
    }
    if (!finite([a.tstep, a.tstop, a.tstart || "0", a.tmax || a.tstep]) || number(a.tstep) <= 0 ||
        number(a.tstop) <= number(a.tstart || "0") || number(a.tstart || "0") < 0 ||
        number(a.tmax || a.tstep) <= 0 || number(a.tstop) / Math.min(number(a.tstep), number(a.tmax || a.tstep)) > 50000) issues();
    const fields = [".tran", a.tstep, a.tstop];
    if (a.tstart || a.tmax) fields.push(a.tstart || "0");
    if (a.tmax) fields.push(a.tmax);
    return fields.join(" ");
  }

  function compile(doc, measure = false) {
    serialize(doc);
    const nets = connectivity(doc), refs = new Set(), sources = unionFind();
    const lines = [doc.title || "Circuit Lab schematic"], used = new Set(), sensors = [], voltageNodes = new Set(["0"]);
    const electrical = doc.parts.filter(p => library[p.type][1]);
    if (!nets.hasGround) fail("Add a ground connection (node 0).");
    if (!electrical.length) fail("Add at least one circuit component.");
    for (const p of electrical) {
      const ref = p.ref.toLowerCase(), prefix = library[p.type][1];
      if (!word.test(ref) || !ref.startsWith(prefix.toLowerCase())) fail("Reference must start with " + prefix + " for " + library[p.type][0] + ".");
      if (/^v__cl/i.test(ref)) fail("References starting with V__CL are reserved for current probes.");
      if (refs.has(ref)) fail("Duplicate reference " + p.ref + ".");
      refs.add(ref);
    }
    for (const label of doc.parts.filter(p => p.type === "LABEL")) {
      if (!word.test(label.value)) fail("Enter a valid net label.");
    }
    const extra = doc.extraLines.join("\n");
    const extraTerminals = new Set();
    let subcircuit = false;
    const pinCounts = { B: 2, F: 2, H: 2, J: 3, O: 4, S: 4, T: 4, U: 3, W: 2, Z: 3 };
    for (const raw of doc.extraLines) {
      const [ref, ...args] = raw.trim().split(/\s+/);
      if (/^\.subckt$/i.test(ref)) subcircuit = true;
      if (/^\.ends$/i.test(ref)) subcircuit = false;
      const count = pinCounts[ref[0]?.toUpperCase()];
      if (!subcircuit && count && args.length > count) {
        args.slice(0, count).forEach(node => extraTerminals.add(node.toLowerCase()));
      }
    }
    const supplied = new Set(doc.extraLines.flatMap(line => {
      const match = /^\s*\.(model|subckt)\s+(\S+)/i.exec(line);
      return match ? [match[2].toUpperCase()] : [];
    }));
    for (const [index, p] of electrical.entries()) {
      const value = p.value.trim();
      if (!value) fail("Missing value for " + p.ref + ".");
      if (/^[*$]/.test(value) || /[;\r\n]/.test(value + p.params.spice)) fail("Invalid value for " + p.ref + ".");
      const positions = nets.pinMap.get(p.id);
      const nodes = positions.map(q => {
        const node = nets.nodeAt(q);
        if (!nets.connected(q) && !extraTerminals.has(node.toLowerCase())) fail("Floating pin " + q.name + " on " + p.ref + ".");
        if (/^__cl/i.test(node)) fail("Net names starting with __CL are reserved for current probes.");
        voltageNodes.add(node);
        return node;
      });
      if (p.type === "V" || p.type === "E") {
        const [a, b] = nodes;
        if (sources.root(a) === sources.root(b)) fail("Voltage-source loop at " + p.ref + ".");
        sources.join(a, b);
      }
      const model = value.toUpperCase();
      if (Object.hasOwn(models, model) && !supplied.has(model)) used.add(model);
      const terminals = nodes.map((node, pin) => {
        if (!measure) return node;
        const sensor = "V__CL" + index + "_" + pin, internal = "__cl" + index + "_" + pin;
        lines.push([sensor, node, internal, "0"].join(" "));
        sensors.push({ id: p.id, pin, ref: p.ref, name: "i(" + sensor.toLowerCase() + ")" });
        return internal;
      });
      lines.push([p.ref, ...terminals, value, p.params.spice.trim()].filter(Boolean).join(" "));
    }
    for (const name of used) lines.push(...models[name]);
    if (extra) lines.push(extra);
    if (measure) {
      const saved = [...voltageNodes].filter(n => n !== "0").map(n => "v(" + n + ")")
        .concat(sensors.map(s => s.name));
      for (let i = 0; i < saved.length; i += 20) lines.push(".save " + saved.slice(i, i + 20).join(" "));
    }
    if (doc.analysis.temperature?.trim()) {
      const temperature = number(doc.analysis.temperature);
      if (!Number.isFinite(temperature) || temperature <= -273.15) fail("Enter a temperature above absolute zero in °C.");
      lines.push(".temp " + temperature);
    }
    const independent = new Set(electrical.filter(p => p.type === "V" || p.type === "I").map(p => p.ref.toLowerCase()));
    const card = analysisCard(doc.analysis, independent);
    const deck = (...cards) => [...lines, ...cards, ".end", ""].join("\n");
    const exportCards = Array.isArray(card) ? [
      ["* Circuit Lab decade sweep", doc.analysis.src, doc.analysis.start, doc.analysis.stop, doc.analysis.step].join(" "), ...card,
    ] : [card];
    return { text: deck(...exportCards), runs: Array.isArray(card) ? card.map(c => deck(c)) : null,
      bias: deck(".op"), nets, sensors };
  }

  function importNetlist(source) {
    if (typeof source !== "string" || source.length > maxText) fail("Netlist exceeds the 256 KiB document limit.");
    const doc = empty();
    const input = source.split(/\r?\n/);
    let inSub = false, count = 0, hasAnalysis = false, decade = false;
    let temperature;
    const modelKinds = new Map();
    for (const line of input) {
      const m = /^\s*\.model\s+(\S+)\s+(npn|pnp|nmos|pmos)\b/i.exec(line);
      if (m) modelKinds.set(m[1].toLowerCase(), m[2].toUpperCase());
    }
    for (let i = 0; i < input.length; i++) {
      const original = input[i], line = original.trim();
      if (!line) continue;
      const tokens = line.split(/\s+/), [ref, ...args] = tokens, card = ref.toLowerCase();
      if (card === ".subckt") inSub = true;
      if (inSub) {
        doc.extraLines.push(original);
        if (card === ".ends") inSub = false;
        continue;
      }
      if (card === ".end") continue;
      const logSweep = /^\* Circuit Lab decade sweep (\S+) (\S+) (\S+) (\S+)$/i.exec(line);
      if (logSweep && !hasAnalysis) {
        const [, src, start, stop, step] = logSweep;
        doc.analysis = { kind: "dc", scale: "dec", src, start, stop, step };
        hasAnalysis = decade = true;
        continue;
      }
      if (decade && card === ".dc" && args[0]?.toLowerCase() === doc.analysis.src.toLowerCase() && args[1] === args[2]) continue;
      if (card === ".temp" && args.length === 1 && Number.isFinite(number(args[0]))) {
        temperature = args[0];
        continue;
      }
      if ([".op", ".dc", ".ac", ".tran"].includes(card)) {
        const kind = card.slice(1);
        const names = { op: [], dc: ["src", "start", "stop", "step"], ac: ["scale", "n", "start", "stop"],
          tran: ["tstep", "tstop", "tstart", "tmax"] }[kind];
        if (hasAnalysis || args.length > names.length) { doc.extraLines.push(original); continue; }
        hasAnalysis = true;
        doc.analysis = { kind };
        names.forEach((name, j) => { if (args[j] !== undefined) doc.analysis[name] = name === "scale" ? args[j].toLowerCase() : args[j]; });
        continue;
      }
      const letter = ref[0].toUpperCase();
      let pinCount = { R: 2, C: 2, L: 2, V: 2, I: 2, D: 2, Q: 3, M: 4, E: 4, G: 4 }[letter];
      let type = letter;
      if (letter === "X") {
        const parameter = args.findIndex(t => t.includes("=") || /^params:$/i.test(t));
        pinCount = (parameter < 0 ? args.length : parameter) - 1;
        if (pinCount === 3 && /^(laboa3|labideal)$/i.test(args[pinCount])) type = "OPAMP3";
        if (pinCount === 5 && /^laboa5$/i.test(args[pinCount])) type = "OPAMP";
      }
      // SPICE's first physical line is normally a title. Also accept title-free
      // snippets when that line has a recognizable device reference and operands.
      if (i === 0 && /^[a-z0-9]/i.test(line) && !/\d/.test(ref) &&
          (!pinCount || args.length <= pinCount ||
          ("RCLVEGI".includes(letter) && !/^[+-.\d{(]|^(?:DC|AC|PULSE|SIN)\b/i.test(args[pinCount])))) {
        doc.title = original;
        continue;
      }
      if (!pinCount || pinCount > 16 || !word.test(ref) || args.length <= pinCount ||
          !args.slice(0, pinCount).every(node => word.test(node))) {
        doc.extraLines.push(original);
        continue;
      }
      if (letter === "Q") type = modelKinds.get(args[3].toLowerCase()) || (/pnp|3906/i.test(args[3]) ? "PNP" : "NPN");
      if (letter === "M") type = modelKinds.get(args[4].toLowerCase()) || (/^p/i.test(args[4]) ? "PMOS" : "NMOS");
      if (!Object.hasOwn(library, type) || (type === "X" && pinCount < 1)) { doc.extraLines.push(original); continue; }
      const row = Math.floor(count / 5);
      const p = makePart(doc, type, 8 + count % 5 * 20, 6 + row * 24);
      p.ref = ref;
      p.value = letter === "V" || letter === "I" ? args.slice(pinCount).join(" ") : args[pinCount];
      p.params = { spice: letter === "V" || letter === "I" ? "" : args.slice(pinCount + 1).join(" ") };
      if (type === "X") p.params.count = pinCount;
      if (input[i + 1]?.trimStart().startsWith("+")) {
        const continuation = [];
        while (input[i + 1]?.trimStart().startsWith("+")) continuation.push(input[++i].trimStart().slice(1).trim());
        p.params.spice = [p.params.spice, ...continuation].filter(Boolean).join(" ");
      }
      pins(p).forEach((pos, j) => {
        const side = pos.x < p.x ? "left" : pos.x > p.x ? "right" : pos.y < p.y ? "up" : "down";
        const { x, y } = pos;
        doc.labels.push({ x, y, name: args[j], side });
      });
      doc.parts.push(p);
      count++;
      if (count > 400) fail("Netlist exceeds the 400 component limit.");
    }
    if (temperature !== undefined) doc.analysis.temperature = temperature;
    return parse(doc);
  }

  const partGroups = {
    Analog: [["R"], ["C"], ["L"], ["E"], ["G"]],
    Sources: [
      ["VDC", "V", "DC 5", "Constant voltage source", "DC voltage"],
      ["VAC", "V", "DC 0 AC 1", "Small-signal AC voltage source"],
      ["VSIN", "V", "SIN(0 5 50)", "Sinusoidal voltage source", "sine"],
      ["VPULSE", "V", "PULSE(0 5 0 1u 1u 1m 2m)", "Pulse voltage source", "square step"],
      ["IDC", "I", "DC 1m", "Constant current source"],
      ["IAC", "I", "DC 0 AC 1m", "Small-signal AC current source"],
    ],
    Semiconductors: [["D"], ["QNPN", "NPN", "QNPN", "NPN bipolar transistor", "Q2N Q2N2222 2N2222"],
      ["QPNP", "PNP", "QPNP", "PNP bipolar transistor", "Q2N Q2N3906 2N3906"],
      ["MNMOS", "NMOS"], ["MPMOS", "PMOS"]],
    "Op-amps": [["OPAMP"], ["OPAMP3", "OPAMP3", "LABIDEAL", "Idealized three-pin op-amp", "operational amplifier"]],
    Special: [["GND"], ["Label", "LABEL"]],
  };
  const catalog = Object.entries(partGroups).flatMap(([group, items]) =>
    items.map(([name, type = name, value = library[type][2], description = library[type][0], aliases = ""]) =>
      Object.freeze({ group, name, type, value, description, aliases })));

  function searchParts(query = "", group = "", description = "") {
    const name = query.trim().toLowerCase();
    const words = description.toLowerCase().trim().split(/\s+/).filter(Boolean);
    return catalog.filter(part => (!group || part.group === group) &&
      (!name || [part.name, part.description, part.aliases].some(value => value.toLowerCase().includes(name))) &&
      words.every(word => part.description.toLowerCase().includes(word)))
      .sort((a, b) => Number(b.name.toLowerCase() === name) - Number(a.name.toLowerCase() === name));
  }

  // Coordinates describe physical sheets. Labels only name nets or identify supply rails.
  const examples = Object.freeze([
    "Voltage divider", "RC low-pass", "RLC step", "Half-wave rectifier",
    "CE BJT amplifier", "CE BJT amplifier (operating point)", "Inverting op-amp",
  ]);
  function example(name) {
    if (!examples.includes(name)) fail("Unknown Circuit Lab example.");
    const doc = { ...empty(), title: name };
    const part = (type, x, y, value, rot = 0) => {
      const item = makePart(doc, type, x, y);
      doc.parts.push({ ...item, value: value ?? item.value, rot });
    };
    const wire = (...points) => points.slice(1).forEach(([x2, y2], i) => {
      const [x1, y1] = points[i];
      doc.wires.push({ x1, y1, x2, y2 });
    });
    const label = (name, x, y, side = "up") => doc.labels.push({ name, x, y, side });
    const ac = (n, start, stop) => ({ kind: "ac", scale: "dec", n, start, stop });
    if (name.startsWith("CE BJT")) {
      part("V", 4, 12, "12", 1); part("V", 10, 20, "DC 0 AC 1", 1);
      part("R", 22, 8, "56k", 1); part("R", 22, 20, "10k", 1);
      part("R", 32, 8, "3.3k", 1); part("R", 32, 21, "680", 1);
      part("C", 16, 15, "10u"); part("NPN", 30, 15); part("C", 39, 12, "10u");
      part("R", 46, 19, "10k", 1); part("GND", 27, 25);
      wire([4, 10], [4, 3], [32, 3], [32, 6]); wire([22, 3], [22, 6]);
      wire([10, 18], [10, 15], [14, 15]); wire([18, 15], [28, 15]);
      wire([22, 10], [22, 18]); wire([32, 10], [32, 14]); wire([32, 12], [37, 12]);
      wire([32, 16], [32, 19]); wire([41, 12], [46, 12], [46, 17]);
      wire([4, 14], [4, 25], [46, 25], [46, 21]); wire([10, 22], [10, 25]);
      wire([22, 22], [22, 25]); wire([32, 23], [32, 25]);
      label("vcc", 16, 3); label("in", 10, 15, "left"); label("base", 24, 15);
      label("collector", 32, 12, "up"); label("emitter", 32, 18, "right"); label("out", 43, 12, "down");
      if (!name.includes("operating point")) doc.analysis = ac("30", "10", "1meg");
    } else if (name === "Inverting op-amp") {
      part("V", 5, 17, "DC 0 AC 1", 1); part("V", 9, 30, "15", 1); part("V", 20, 30, "-15", 1);
      part("R", 15, 13, "10k"); part("R", 32, 21, "100k"); part("OPAMP", 28, 12);
      part("R", 44, 17, "10k", 1); part("GND", 27, 25); part("GND", 14, 35); part("GND", 24, 10);
      wire([5, 15], [5, 13], [13, 13]); wire([17, 13], [26, 13]);
      wire([21, 13], [21, 21], [30, 21]); wire([34, 21], [39, 21], [39, 12]);
      wire([30, 12], [44, 12], [44, 15]); wire([5, 19], [5, 25], [44, 25], [44, 19]);
      wire([26, 11], [25, 11], [25, 10], [24, 10]);
      wire([28, 10], [28, 7]); wire([28, 14], [28, 16]);
      wire([9, 28], [9, 26]); wire([20, 28], [20, 26]);
      wire([9, 32], [9, 35], [20, 35], [20, 32]);
      label("vp", 28, 7); label("vm", 28, 16, "right");
      label("vp", 9, 26, "right"); label("vm", 20, 26, "left");
      label("in", 9, 13, "down"); label("out", 42, 12, "down"); label("inv", 21, 13);
      doc.analysis = ac("40", "10", "1meg");
    } else {
      const divider = name === "Voltage divider", rc = name === "RC low-pass", rlc = name === "RLC step";
      const right = rlc ? 38 : 30;
      part("V", 6, 12, divider ? "12" : rc ? "DC 0 AC 1" : rlc ? "PULSE(0 1 0 1n 1n 10m 20m)" : "SIN(0 5 50)", 1);
      part(divider || rc || rlc ? "R" : "D", 17, 5, rlc ? "40" : undefined);
      part(rc || rlc ? "C" : "R", right, 12, divider ? "2k" : undefined, 1);
      if (rlc) part("L", 28, 5, "10m");
      part("GND", 18, 19);
      wire([6, 10], [6, 5], [15, 5]);
      if (rlc) { wire([19, 5], [26, 5]); wire([30, 5], [right, 5]); label("mid", 22, 5); }
      else wire([19, 5], [right, 5]);
      wire([right, 5], [right, 10]);
      wire([6, 14], [6, 19], [right, 19], [right, 14]);
      label("in", 10, 5, "down"); label("out", right - 4, 5, "down");
      if (rc) doc.analysis = ac("60", "10", "100k");
      if (rlc) doc.analysis = { kind: "tran", tstep: "2u", tstop: "4m" };
      if (!divider && !rc && !rlc) doc.analysis = { kind: "tran", tstep: "50u", tstop: "60m" };
    }
    return doc;
  }

  window.SchematicModel = Object.freeze({ library, partGroups: Object.keys(partGroups), searchParts, examples, example,
    empty, pins, makePart, ends, onWire, connectivity, compile, netlist: doc => compile(doc).text,
    importNetlist, serialize, parse });
})();
