"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const scripts = ["schematic-model.js"];
const model = boot({ scripts }).window.SchematicModel;
const clean = value => JSON.parse(JSON.stringify(value));
const divider = "* Divider\nV1 in 0 12\nR1 in out 1k\nR2 out 0 2k\n.op\n.end";

test("schematic joins T junctions, ground and labels, but not bare crossings", () => {
  const d = model.empty();
  for (const [type, x, y, rot = 0] of [["V", 0, 0], ["R", 8, 0], ["R", 12, 4], ["R", 8, 4, 1], ["GND", 2, 2]]) {
    d.parts.push({ ...model.makePart(d, type, x, y), rot });
  }
  d.wires = [
    { x1: -2, y1: 0, x2: -2, y2: -4 }, { x1: -2, y1: -4, x2: 6, y2: -4 },
    { x1: 6, y1: -4, x2: 6, y2: 0 }, { x1: 2, y1: 0, x2: 2, y2: 2 },
    { x1: 10, y1: 0, x2: 10, y2: 4 }, { x1: 8, y1: 2, x2: 10, y2: 2 },
    { x1: 5, y1: 1, x2: 5, y2: 3 }, { x1: 4, y1: 2, x2: 6, y2: 2 },
  ];
  d.labels = [{ x: 6, y: 0, name: "IN" }, { x: 10, y: 2, name: "out" },
    { x: 14, y: 4, name: "GND" }, { x: 8, y: 6, name: "0" },
    { x: 4, y: 2, name: "Across" }, { x: 5, y: 1, name: "Down" }];
  const graph = model.connectivity(d);
  assert.equal(graph.nodeAt({ x: 8, y: 2 }), "out");
  assert.equal(graph.nodeAt({ x: 10, y: 3 }), "out");
  assert.equal(graph.nodeAt({ x: 14, y: 4 }), "0");
  assert.equal(graph.anchors.get("10,2").directions.size, 3);
  assert.equal(graph.nodeAt({ x: 4, y: 2 }), "across");
  assert.equal(graph.nodeAt({ x: 5, y: 1 }), "down");
  assert.match(model.netlist(d), /R3 out 0 1k/);
});

test("rotation and mirroring use the component's grid origin", () => {
  const p = { ...model.makePart(model.empty(), "NPN", 10, 20), rot: 1, mirror: true };
  assert.deepEqual(clean(model.pins(p)), [
    { x: 11, y: 18, name: "C" }, { x: 10, y: 22, name: "B" }, { x: 9, y: 18, name: "E" },
  ]);
});

test("all examples are wired sheets with grounded, visibly connected terminals", () => {
  for (const name of model.examples) {
    const doc = model.example(name);
    assert.ok(doc.wires.length, name);
    assert.ok(doc.parts.some(p => p.type === "GND"), name);
    const nets = model.connectivity(doc);
    assert.ok([...nets.anchors.values()].some(p => p.pins + p.directions.size >= 3), name);
    assert.doesNotThrow(() => model.netlist(doc), name);
    for (const part of doc.parts) {
      for (const pin of model.pins(part)) {
        assert.ok(nets.connected(pin), name + ": " + part.ref + " " + pin.name);
        assert.ok(doc.wires.some(wire => model.onWire(pin, wire)), name + ": " + part.ref + " " + pin.name);
      }
    }
  }
});

test("import attaches a visible label or ground position to every parsed terminal", () => {
  const doc = model.importNetlist(divider);
  for (const part of doc.parts) {
    for (const pin of model.pins(part)) {
      assert.ok(doc.labels.some(label => label.x === pin.x && label.y === pin.y && label.name && label.side));
    }
  }
  assert.equal(doc.labels.filter(label => label.name === "0").length, 2);
});

test("library search handles exact names, aliases, description words and groups", () => {
  assert.equal(model.searchParts("r")[0].name, "R");
  assert.equal(model.searchParts("VSIN")[0].value, "SIN(0 5 50)");
  assert.deepEqual(clean(model.searchParts("Q2N").map(p => p.name)), ["QNPN", "QPNP"]);
  assert.equal(model.searchParts("opamp", "Op-amps").length, 2);
  assert.equal(model.searchParts("", "Sources", "small-signal voltage")[0].name, "VAC");
  assert.equal(model.searchParts("VSIN", "Analog").length, 0);
});

test("placement increments references across variants, skipping existing refs case-insensitively", () => {
  const doc = model.empty();
  const place = name => {
    const entry = model.searchParts(name)[0];
    const part = model.makePart(doc, entry.type, 0, 0);
    doc.parts.push({ ...part, value: entry.value });
    return part.ref;
  };
  assert.equal(place("R"), "R1");
  doc.parts[0].ref = "r1";
  assert.equal(place("R"), "R2");
  assert.equal(place("VSIN"), "V1");
  assert.equal(place("VDC"), "V2");
  assert.equal(place("QNPN"), "Q1");
  assert.equal(place("QPNP"), "Q2");
  assert.equal(new Set(doc.parts.map(p => p.id)).size, doc.parts.length);
});

test("temperature and decade DC sweeps round trip, with a runnable deck per sample", () => {
  const doc = model.importNetlist(divider);
  doc.analysis = { kind: "dc", src: "V1", scale: "dec", start: "1", stop: "100", step: "2", temperature: "40" };
  const compiled = model.compile(doc, true);
  assert.equal(compiled.runs.length, 5);
  assert.match(compiled.runs[1], /\.dc V1 3\.16227766017 3\.16227766017 1/);
  assert.match(compiled.bias, /\.temp 40\n\.op/);
  assert.deepEqual(clean(model.importNetlist(model.netlist(doc)).analysis), doc.analysis);
});

test("schematic reports missing ground, floating terminals, duplicate refs and ideal loops", () => {
  const noGround = model.importNetlist(divider.replaceAll(" 0 ", " common "));
  assert.throws(() => model.netlist(noGround), /ground/i);
  assert.throws(() => model.netlist(model.importNetlist(divider.replace("R2 out", "R2 dangling"))), /floating/i);
  assert.throws(() => model.netlist(model.importNetlist(divider.replace("R2", "r1"))), /duplicate/i);
  assert.throws(() => model.netlist(model.importNetlist(divider.replace(".op", "V2 in 0 6\n.op"))), /voltage-source loop/i);
  const missing = model.importNetlist(divider);
  missing.parts[0].value = "";
  assert.throws(() => model.netlist(missing), /missing value/i);
  const excessive = model.empty();
  excessive.wires = Array(2001).fill({ x1: 0, x2: 1, y1: 0, y2: 0 });
  assert.throws(() => model.serialize(excessive), /limit/i);
  excessive.wires = [{ x1: 0, x2: 1, y1: 0, y2: 1 }];
  assert.throws(() => model.parse(excessive), /horizontal or vertical/i);
});

test("import, export and reimport preserve supported circuit statements and extra lines", () => {
  const source = "* Filters\nV1 in 0 DC 0 AC 1\nR1 in 2 1k\nL1 2 3 2m\nC1 3 0 4u\nI1 3 0 DC 1m\n" +
    "D1 3 0 DLAB\nQ1 2 3 0 QNPN\nM1 2 3 0 0 PLAB W=5u L=1u\nE1 4 0 3 0 2\nG1 4 0 3 0 1m\n" +
    "X1 4 0 3 unknown gain=2\n.subckt unknown a b c params: gain=1\nE2 c b a b {gain}\n.ends\n" +
    "  .options reltol=0.001\n.ac dec 40 1 100k\n.end";
  const first = model.importNetlist(source);
  assert.deepEqual(model.importNetlist(source), first);
  const text = model.netlist(first);
  const second = model.importNetlist(text);
  assert.deepEqual(clean(first.parts.map(({ ref, type, value, params }) => ({ ref, type, value, params }))),
    clean(second.parts.map(({ ref, type, value, params }) => ({ ref, type, value, params }))));
  assert.deepEqual(clean(second.analysis), { kind: "ac", scale: "dec", n: "40", start: "1", stop: "100k" });
  assert.match(text, /^  \.options reltol=0.001$/m);
  assert.match(text, /^\.model QNPN NPN/m);
  assert.match(text, /^E2 c b a b \{gain\}$/m);
  assert.equal(model.netlist(second).match(/^\.model QNPN /gm).length, 1);
  assert.deepEqual(clean(model.parse(model.serialize(first))), clean(first));
});

test("Planner JSON backup exports the local Circuit Lab key and restores saved documents", () => {
  const key = "planner:circuit-lab";
  let exported;
  const setup = () => boot({
    scripts: ["bsd-store.js", "planner-tools.js", "app.js", "schematic-model.js", "schematic-editor.js"],
    globals: { crypto, Blob: class { constructor(parts) { exported = parts[0]; } },
      FileReader: class { readAsText(text) { this.onload({ target: { result: text } }); } } },
  });
  const from = setup(), to = setup();
  const data = { lastOpen: "lab", schematics: [{ id: "lab", name: "Divider", doc: model.importNetlist(divider) }] };
  from.window.CircuitLab.restoreBackup(data);
  from.window.__BSD_TEST__.exportData();
  const backup = JSON.parse(exported);
  assert.equal(backup[key].lastOpen, "lab");
  to.window.__BSD_TEST__.importData(exported);
  assert.deepEqual(JSON.parse(to.localStorage.getItem(key)), clean(data));
  delete backup[key];
  to.window.__BSD_TEST__.importData(JSON.stringify(backup));
  assert.equal(to.window.CircuitLab.getBackup().schematics.length, 1);
});
