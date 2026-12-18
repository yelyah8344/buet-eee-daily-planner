"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const { window } = boot({ scripts: ["learn-store.js", "engineering-tools.js"] });
const { circuit, math, dsp, control, logic } = window.EngineeringTools;
const close = (actual, expected, tolerance = 1e-8) => assert.ok(Math.abs(actual - expected) < tolerance, actual + " vs " + expected);

test("DC circuit solves voltage dividers and positive branch directions", () => {
  const { nodes, branches } = circuit("V1 in 0 12\nR1 in out 1k\nR2 out 0 2k");
  close(nodes[0][1], 12);
  close(nodes[1][1], 8);
  close(branches[0][2], -.004);
  close(branches[1][2], .004);
  close(branches[2][1], 8);
  close(circuit("I1 0 a 2m\nR1 a GND 1k").nodes[0][1], 2);
});
test("DC circuit rejects floating nodes, impossible sources, and invalid resistance", () => {
  assert.throws(() => circuit("R1 a b 5"), /ground|node 0/);
  assert.throws(() => circuit("V1 a 0 8\nV2 a 0 9"), /unique/);
  assert.throws(() => circuit("V1 a 0 5\nR1 b c 1k"), /unique/);
  assert.throws(() => circuit("R1 a 0 0"), /positive/);
});
test("math evaluates, differentiates, integrates and brackets roots using the safe expression parser", () => {
  close(math("sin(pi / 2)", "value", "0"), 1);
  close(math("x^3", "derivative", "2"), 12);
  close(math("x^2", "integral", "0", "3"), 9);
  close(math("x^2 - 2", "root", "1", "2"), Math.SQRT2);
  assert.throws(() => math("abs(x)", "derivative", "0"), /stable numerical derivative/);
  assert.throws(() => math("1/(x-1)", "root", "0", "2"), /undefined/);
  assert.throws(() => math("x^2 + 1", "root", "-2", "2"), /opposite signs/);
});
test("DFT reports the correct real spectrum, with DC and Nyquist counted once", () => {
  const signal = Array.from({ length: 16 }, (_, i) => 2 + 3 * Math.cos(2 * Math.PI * 2 * i / 16) + 4 * (-1) ** i);
  const { spectrum } = dsp(signal.join(" "), "16", "rectangular");
  close(spectrum[0][1], 2);
  close(spectrum[2][1], 3);
  close(spectrum[8][1], 4);
  close(spectrum[2][0], 2);
  assert.throws(() => dsp("1 2 3", "12", "hann"), /at least four/);
});
test("control step response matches undamped, critical and overdamped models", () => {
  const undamped = control("1", "2", "0");
  assert.equal(undamped.stable, false);
  close(undamped.step[25][1], 2);
  assert.equal(undamped.frequency[60][1], null);
  const critical = control("2", "1", "1");
  close(critical.step[0][1], 0);
  close(critical.step[150][1], 2 * (1 - 5 * Math.exp(-4)));
  close(critical.frequency[60][1], 0);
  const over = control("1", "3", "2");
  assert.ok(over.poles[0][0] < 0 && over.poles[1][0] < over.poles[0][0]);
  close(over.poles[0][0] * over.poles[1][0], 9);
  assert.ok(over.step.every(([, y], i) => i === 0 || y >= over.step[i - 1][1]));
});
test("logic evaluates a half adder, resolves forward references, and rejects feedback", () => {
  const result = logic("A,B", "SUM,CARRY", "SUM=XOR(A,B)\nCARRY=AND(A,T)\nT=BUF(B)");
  assert.deepEqual(JSON.parse(JSON.stringify(result.rows)), [[0,0,0,0], [0,1,1,0], [1,0,1,0], [1,1,0,1]]);
  assert.throws(() => logic("A", "Y", "Y=NOT(T)\nT=BUF(Y)"), /Feedback loop/);
  assert.throws(() => logic("A", "Y", "Y=AND(A, missing)"), /undefined/);
  assert.throws(() => logic("A", "Y", "Y=XOR(A)"), /wrong number/);
});

test("graphs sample the selected domain and break the line at undefined values", () => {
  const { graph } = window.EngineeringTools;
  const line = graph("2*x+1", "-2", "2");
  assert.equal(line.points.length, 401);
  assert.equal(line.points[0][1], -3);
  assert.equal(line.points[400][1], 5);
  assert.equal(line.plot.length, 401);
  const inverse = graph("1/x", "-1", "1");
  assert.equal(inverse.points[200][1], null);
  assert.ok(inverse.plot.some(([x, y]) => x === 0 && y === null));
  assert.ok(graph("1/(x-.003)", "-1", "1").plot.some(([x, y]) => Math.abs(x) < .01 && y === null));
  assert.throws(() => graph("sqrt(x)", "-2", "-1"), /no defined values/);
  assert.throws(() => graph("x", "2", "1"), /lower x bound/);
});
