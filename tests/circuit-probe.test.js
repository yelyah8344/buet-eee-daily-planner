"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const { parseExpression } = boot({ scripts: ["circuit-probe.js"] }).window.CircuitProbe;
const vectors = new Map([
  ["v(in)", [2]], ["v(out)", [{ re: 0, im: 2 }]], ["time", [1]], ["i(R1, +)", [.001]],
]);
const read = expression => parseExpression(expression, vectors)(0);

test("Probe expression parser evaluates precedence, unary signs and complex voltage ratios", () => {
  assert.equal(read("2 + 3 * (time−-1)").re, 8);
  assert.equal(read("V(out)/V(in)").im, 1);
  assert.equal(read("V(in)-V(out)").re, 2);
  assert.equal(read("I(R1, +)*1000").re, 1);
});

test("Probe expression functions handle complex and signed inputs", () => {
  assert.equal(read("DB(V(out)/V(in))").re, 0);
  assert.equal(read("P(V(out)/V(in))").re, 90);
  assert.equal(read("M(V(out))").re, 2);
  assert.equal(read("ABS(-V(in))").re, 2);
  assert.equal(read("sqrt(-4)").im, 2);
  assert.equal(read("sqrt(V(out))").re, 1);
});

test("Probe expression parser rejects invalid syntax, unknown vectors and code", () => {
  for (const expression of ["", "V(missing)", "1 +", "(2*3", "2 3", "alert(1)", "window.eval(1)",
    "V(in);1", "(".repeat(200) + "1" + ")".repeat(200)]) {
    assert.throws(() => read(expression), /expression|vector|parenthesis|token/, expression);
  }
  assert.ok(Number.isNaN(read("1/0").re));
});
