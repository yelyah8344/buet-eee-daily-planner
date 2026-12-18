"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { SpiceEngine, SchematicModel } = boot({
  scripts: ["schematic-model.js", "spice-engine.js"],
  globals: { URL: class {} },
}).window;
let simulator;
async function run(lines) {
  if (!simulator) {
    const { Simulation } = await import("../node_modules/eecircuit-engine/dist/eecircuit-engine.mjs");
    simulator = new Simulation();
    await simulator.start();
  }
  const schematic = SchematicModel.importNetlist("* Engine smoke test\n" + lines);
  const compiled = SchematicModel.compile(schematic, true);
  simulator.setNetList(compiled.text);
  const output = await simulator.runSim();
  assert.ok(output?.data?.length, simulator.getError().join("\n"));
  return { ...SpiceEngine.normalize(output), sensors: compiled.sensors };
}
const get = (r, name) => r.vectors.find(v => v.name === name).values;
const near = (xs, target) => xs.reduce((best, n, i) => Math.abs(n - target) < Math.abs(xs[best] - target) ? i : best, 0);

test("offline SPICE engine runs operating point, DC sweep, AC Bode and transient sequentially", { timeout: 15000 }, async t => {
  await t.test("12 V divider gives 8 V and 4 mA through the upper resistor", async () => {
    const r = await run("V1 in 0 12\nR1 in out 1k\nR2 out 0 2k\n.op");
    assert.equal(r.kind, "op");
    assert.ok(Math.abs(get(r, "v(out)")[0] - 8) < 1e-9);
    const sensor = r.sensors.find(s => s.ref === "R1" && s.pin === 0);
    assert.ok(Math.abs(get(r, sensor.name)[0] - 0.004) < 1e-10);
  });
  await t.test("DC sweep follows the selected independent source", async () => {
    const r = await run("V1 in 0 0\nR1 in out 1k\nR2 out 0 2k\n.dc V1 0 12 3");
    assert.equal(r.kind, "dc");
    assert.equal(get(r, "v(out)").length, 5);
    assert.ok(Math.abs(get(r, "v(out)").at(-1) - 8) < 1e-9);
  });
  await t.test("1 ms RC low-pass gives -3 dB and -45 degrees near 159 Hz", async () => {
    const r = await run("V1 in 0 DC 0 AC 1\nR1 in out 1k\nC1 out 0 1u\n.ac dec 60 10 100k");
    assert.equal(r.kind, "ac");
    const i = near(get(r, "frequency").map(v => v.re), 1 / (2 * Math.PI * .001));
    const v = get(r, "v(out)")[i];
    assert.ok(Math.abs(20 * Math.log10(Math.hypot(v.re, v.im)) + 3.01) < .1);
    assert.ok(Math.abs(Math.atan2(v.im, v.re) * 180 / Math.PI + 45) < 1);
  });
  await t.test("1 ms RC step reaches 63% of its final voltage at 1 ms", async () => {
    const r = await run("V1 in 0 PULSE(0 1 0 1n 1n 10m 20m)\nR1 in out 1k\nC1 out 0 1u\n.tran 5u 5m");
    assert.equal(r.kind, "tran");
    const i = near(get(r, "time"), .001);
    assert.ok(Math.abs(get(r, "v(out)")[i] - (1 - Math.exp(-1))) < .003);
  });
});
