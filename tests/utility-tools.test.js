"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["utility-tools.js"] });
const {
  convertUnit,
  CODATA_2022_CONSTANTS,
  searchConstants,
  decodeResistor,
  encodeResistor,
  E_SERIES,
  nearestEValue,
  dividerPairs,
  FORMULAS,
  searchFormulas
} = window.UtilityTools;

const close = (actual, expected, tolerance = 1e-8) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, actual + " vs " + expected);

test("unit converter handles EEE, SI, dBm/dBW, and temperature conversions accurately", () => {
  close(convertUnit({ category: "voltage", value: "2.5", fromUnit: "kV", toUnit: "mV" }).result, 2500000);
  close(convertUnit({ category: "frequency", value: "60", fromUnit: "Hz", toUnit: "RPM" }).result, 3600);
  close(convertUnit({ category: "frequency", value: "60", fromUnit: "Hz", toUnit: "rad/s" }).result, 120 * Math.PI);
  close(convertUnit({ category: "power", value: "1", fromUnit: "W", toUnit: "dBm" }).result, 30);
  close(convertUnit({ category: "power", value: "1", fromUnit: "W", toUnit: "dBW" }).result, 0);
  close(convertUnit({ category: "power", value: "20", fromUnit: "dBm", toUnit: "mW" }).result, 100);
  close(convertUnit({ category: "energy", value: "1", fromUnit: "kWh", toUnit: "J" }).result, 3.6e6);
  close(convertUnit({ category: "energy", value: "1", fromUnit: "eV", toUnit: "J" }).result, 1.602176634e-19, 1e-30);
  close(convertUnit({ category: "length", value: "100", fromUnit: "mil", toUnit: "mm" }).result, 2.54);

  close(convertUnit({ category: "temperature", value: "100", fromUnit: "C", toUnit: "K" }).result, 373.15);
  close(convertUnit({ category: "temperature", value: "100", fromUnit: "C", toUnit: "F" }).result, 212);
  close(convertUnit({ category: "temperature", value: "100", fromUnit: "C", toUnit: "R" }).result, 671.67);
  close(convertUnit({ category: "temperature", value: "-40", fromUnit: "C", toUnit: "F" }).result, -40);

  assert.throws(() => convertUnit({ category: "temperature", value: "-300", fromUnit: "C", toUnit: "K" }), /absolute zero/);
  assert.throws(() => convertUnit({ category: "power", value: "-5", fromUnit: "W", toUnit: "dBm" }), /strictly positive/);
  assert.throws(() => convertUnit({ category: "unknown", value: "1" }), /unit category/);
  assert.throws(() => convertUnit({ category: "voltage", value: "1", fromUnit: "V", toUnit: "A" }), /valid source and target/);
});

test("CODATA 2022 constants provide updated values and filter by search query and category", () => {
  assert.ok(CODATA_2022_CONSTANTS.length >= 30);
  const bySymbol = new Map(CODATA_2022_CONSTANTS.map(c => [c.symbol, c.value]));
  close(bySymbol.get("c"), 299792458, 1e-12);
  close(bySymbol.get("h"), 6.62607015e-34, 1e-44);
  close(bySymbol.get("e"), 1.602176634e-19, 1e-30);
  close(bySymbol.get("k_B"), 1.380649e-23, 1e-34);
  close(bySymbol.get("eps_0"), 8.8541878188e-12, 1e-21);
  close(bySymbol.get("mu_0"), 1.25663706127e-6, 1e-16);
  close(bySymbol.get("Z_0"), 376.730313412, 1e-9);

  const perm = searchConstants("permittivity", "Electromagnetism");
  assert.equal(perm.matchCount, 1);
  assert.equal(perm.items[0].symbol, "eps_0");

  const planck = searchConstants("planck", "Quantum & Atomic");
  assert.equal(planck.matchCount, 2);

  assert.throws(() => searchConstants("a".repeat(101)), /100 characters/);
});

test("resistor colour code decodes and encodes 4, 5, and 6 band resistors", () => {
  const r4 = decodeResistor({ bands: "4", band1: "yellow", band2: "violet", multiplier: "red", tolerance: "gold" });
  close(r4.resistanceOhms, 4700);
  close(r4.tolerancePct, 5);
  close(r4.minOhms, 4465);
  close(r4.maxOhms, 4935);
  assert.equal(r4.tempcoPpm, null);

  const r5 = decodeResistor({ bands: "5", band1: "brown", band2: "black", band3: "black", multiplier: "red", tolerance: "brown" });
  close(r5.resistanceOhms, 10000);
  close(r5.tolerancePct, 1);

  const r6 = decodeResistor({
    bands: "6", band1: "red", band2: "violet", band3: "green",
    multiplier: "brown", tolerance: "blue", tempco: "orange"
  });
  close(r6.resistanceOhms, 2750);
  close(r6.tolerancePct, 0.25);
  assert.equal(r6.tempcoPpm, 15);

  const e4 = encodeResistor({ bands: "4", resistance: "4.7k", tolerancePct: "5" });
  assert.deepEqual(JSON.parse(JSON.stringify(e4.bandEntries.map(b => b.colour))), ["Yellow", "Violet", "Red", "Gold"]);
  close(e4.encodedOhms, 4700);

  const e4Low = encodeResistor({ bands: "4", resistance: "0.22", tolerancePct: "5" });
  assert.deepEqual(JSON.parse(JSON.stringify(e4Low.bandEntries.map(b => b.colour))), ["Red", "Red", "Silver", "Gold"]);
  close(e4Low.encodedOhms, 0.22, 1e-12);

  const e6 = encodeResistor({ bands: "6", resistance: "2.75k", tolerancePct: "0.25", tempcoPpm: "15" });
  assert.deepEqual(JSON.parse(JSON.stringify(e6.bandEntries.map(b => b.colour))), ["Red", "Violet", "Green", "Brown", "Blue", "Orange"]);
  close(e6.encodedOhms, 2750);

  assert.throws(() => decodeResistor({ bands: "4", band1: "black", band2: "red", multiplier: "brown", tolerance: "gold" }), /Band 1/);
  assert.throws(() => decodeResistor({ bands: "4", band1: "pink", band2: "red", multiplier: "brown", tolerance: "gold" }), /Unknown colour/);
  assert.throws(() => encodeResistor({ bands: "4", resistance: "0.01", tolerancePct: "5" }), /between 0.1 Ohm/);
  assert.throws(() => encodeResistor({ bands: "4", resistance: "1k", tolerancePct: "3" }), /standard band/);
});

test("E12/E24/E96 nearest value and voltage divider pair finder match IEC 60063", () => {
  assert.equal(E_SERIES.E12.length, 12);
  assert.equal(E_SERIES.E24.length, 24);
  assert.equal(E_SERIES.E96.length, 96);

  const n12 = nearestEValue({ series: "E12", target: "4.85k" });
  close(n12.nearest, 4700);
  close(n12.errorOhms, -150);

  const n24 = nearestEValue({ series: "E24", target: "4.95k" });
  close(n24.nearest, 5100);

  const n96 = nearestEValue({ series: "E96", target: "4.95k" });
  close(n96.nearest, 4990);

  const halfDiv = dividerPairs({ series: "E12", vin: "10", vout: "5", minR: "1k", maxR: "10k", topN: "5" });
  close(halfDiv.pairs[0].vout, 5, 1e-12);
  close(halfDiv.pairs[0].errorPct, 0, 1e-12);
  assert.equal(halfDiv.pairs[0].r1, halfDiv.pairs[0].r2);

  const div33 = dividerPairs({ series: "E24", vin: "5", vout: "3.3", minR: "1k", maxR: "100k", topN: "8" });
  assert.equal(div33.pairs.length, 8);
  const best = div33.pairs[0];
  close(best.vout, 5 * best.r2 / (best.r1 + best.r2), 1e-12);
  assert.ok(Math.abs(best.errorPct) < 0.2);

  assert.throws(() => nearestEValue({ series: "E48", target: "1k" }), /E12, E24, or E96/);
  assert.throws(() => dividerPairs({ series: "E24", vin: "5", vout: "5", minR: "1k", maxR: "10k" }), /strictly less than Vin/);
  assert.throws(() => dividerPairs({ series: "E24", vin: "5", vout: "3.3", minR: "100k", maxR: "1k" }), /at least R_min/);
  assert.throws(() => dividerPairs({ series: "E24", vin: "5", vout: "3.3", minR: "1", maxR: "1G" }), /8 decades/);
});

test("EEE formula library holds about 60 grouped formulas and searches accurately", () => {
  assert.ok(FORMULAS.length >= 55 && FORMULAS.length <= 75);
  const all = searchFormulas("", "all");
  assert.equal(all.matchCount, FORMULAS.length);
  assert.equal(all.subjects.length, 8);

  const nyq = searchFormulas("Nyquist", "all");
  assert.ok(nyq.matchCount >= 1);
  assert.ok(nyq.items.some(f => f.name.includes("Nyquist")));

  const ctl = searchFormulas("", "Control Systems");
  assert.equal(ctl.matchCount, 8);
  assert.ok(ctl.items.every(f => f.subject === "Control Systems"));

  assert.throws(() => searchFormulas("x".repeat(101)), /100 characters/);
});
