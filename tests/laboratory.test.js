"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const { window } = boot({ scripts: ["planner-plots.js", "laboratory.js"] });
const { parseMeasurements, analyze, markdown } = window.Laboratory;
const copy = value => JSON.parse(JSON.stringify(value));
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + " vs " + b);

test("measurement import accepts CSV and TSV with optional labels and preserves zeros", () => {
  assert.deepEqual(copy(parseMeasurements("\uFEFFTime\tVoltage\r\n0\t0\r\n1.5\t3")), { headers: ["Time", "Voltage"], points: [[0, 0], [1.5, 3]] });
  assert.deepEqual(copy(parseMeasurements("1,2\n2,4").headers), ["x", "y"]);
  assert.throws(() => parseMeasurements("t,v\n1,2\n3,"), /Line 3/);
  assert.throws(() => parseMeasurements("t,v\n1,2,3\n3,4"), /exactly two/);
});

test("linear regression, error and independent uncertainty agree with hand calculations", () => {
  const result = analyze([[1, 3], [2, 5], [3, 7]], 4, 0.6);
  close(result.meanY, 5);
  close(result.deviation, 2);
  close(result.standardError, 2 / Math.sqrt(3));
  close(result.slope, 2);
  close(result.intercept, 1);
  close(result.r2, 1);
  close(result.difference, 1);
  close(result.percentError, 25);
  close(result.combined, Math.hypot(2 / Math.sqrt(3), .6 / Math.sqrt(12)));
  assert.equal(analyze([[7, 2], [7, 4]], 0, null).fit, null);
  assert.equal(analyze([[7, 2], [7, 4]], 0, null).percentError, null);
  assert.throws(() => analyze([[1, 2], [2, 4]], null, -1), /cannot be negative/);
});

test("lab report includes results and opt-in raw data with Markdown-safe delimiters", () => {
  const config = {
    title: "Ohm's law", aim: "Measure resistance.", headers: ["X | input", "Y"], points: [[1, 2], [2, 4]],
    rows: [["Slope", "2"]], includeData: true, conclusion: "The fit is linear."
  };
  const report = markdown(config);
  assert.match(report, /^# Ohm's law\n/);
  assert.match(report, /## Results[\s\S]*\| Slope \| 2 \|/);
  assert.ok(report.includes("| X \\| input | Y |"));
  assert.ok(report.includes("## Conclusion\n\nThe fit is linear."));
  assert.ok(!markdown({ ...config, includeData: false }).includes("## Measurements"));
});
