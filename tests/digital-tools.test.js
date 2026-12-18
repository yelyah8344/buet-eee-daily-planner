"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["digital-tools.js"] });
const { convertNumber, minimiseBoolean, simulateSequential } = window.DigitalTools;

function evalTerm(term, vars, assignment) {
  if (term === "0") return 0;
  if (term === "1") return 1;
  const isSum = term.startsWith("(") && term.endsWith(")");
  const body = isSum ? term.slice(1, -1) : term;
  if (isSum) {
    const lits = body.split("+").map(s => s.trim());
    return lits.some(lit => {
      const neg = lit.endsWith("'");
      const name = neg ? lit.slice(0, -1) : lit;
      const val = assignment[vars.indexOf(name)];
      return neg ? 1 - val : val;
    }) ? 1 : 0;
  }
  const singleChar = vars.every(v => v.length === 1);
  let lits;
  if (singleChar) {
    lits = body.match(/[A-Za-z]'?/g) || [];
  } else {
    lits = body.split("*").map(s => s.trim());
  }
  return lits.every(lit => {
    const neg = lit.endsWith("'");
    const name = neg ? lit.slice(0, -1) : lit;
    const val = assignment[vars.indexOf(name)];
    return neg ? 1 - val : val;
  }) ? 1 : 0;
}

function assertBooleanCovers(res) {
  const n = res.variables.length;
  const mSet = new Set(res.minterms);
  const dSet = new Set(res.dontCares);
  for (let idx = 0; idx < (1 << n); idx++) {
    if (dSet.has(idx)) continue;
    const expected = mSet.has(idx) ? 1 : 0;
    const assign = res.variables.map((_, i) => (idx >> (n - 1 - i)) & 1);
    const sopVal = res.sopTerms.some(t => evalTerm(t, res.variables, assign) === 1) ? 1 : 0;
    const posVal = res.posTerms.every(t => evalTerm(t, res.variables, assign) === 1) ? 1 : 0;
    assert.equal(sopVal, expected, "SOP mismatch at minterm " + idx + " for " + res.sop);
    assert.equal(posVal, expected, "POS mismatch at minterm " + idx + " for " + res.pos);
  }
}

test("number converter matches textbook radix, two's complement, 8421 BCD, and Gray code values", () => {
  const neg13 = convertNumber("-13", "10", "8");
  assert.equal(neg13.decimal, "-13");
  assert.equal(neg13.binary, "-1101");
  assert.equal(neg13.octal, "-15");
  assert.equal(neg13.hex, "-D");
  assert.equal(neg13.twosComplement, "11110011");
  assert.equal(neg13.unsignedBinary, null);
  assert.equal(neg13.bcd, null);
  assert.equal(neg13.gray, null);

  const dec45 = convertNumber("45", "10", "8");
  assert.equal(dec45.binary, "101101");
  assert.equal(dec45.octal, "55");
  assert.equal(dec45.hex, "2D");
  assert.equal(dec45.twosComplement, "00101101");
  assert.equal(dec45.bcd, "0100 0101");
  assert.equal(dec45.gray, "00111011");

  const minSigned8 = convertNumber("10000000", "twos", "8");
  assert.equal(minSigned8.decimal, "-128");
  assert.equal(minSigned8.hex, "-80");

  assert.equal(convertNumber("1101", "twos", "4").decimal, "-3");
  assert.equal(convertNumber("0x2A", "16", "8").decimal, "42");
  assert.equal(convertNumber("0x2A", "16", "8").gray, "00111111");
  assert.equal(convertNumber("0010 0101", "bcd", "8").decimal, "25");
  assert.equal(convertNumber("0010 0101", "bcd", "8").hex, "19");
  assert.equal(convertNumber("0111", "gray", "4").decimal, "5");
  assert.equal(convertNumber("0111", "gray", "4").bcd, "0101");

  const unsignedOnly = convertNumber("200", "10", "8");
  assert.equal(unsignedOnly.twosComplement, null);
  assert.equal(unsignedOnly.unsignedBinary, "11001000");

  assert.throws(() => convertNumber("", "10", "8"), /Enter a number/);
  assert.throws(() => convertNumber("12.5", "10", "8"), /valid decimal/);
  assert.throws(() => convertNumber("102", "2", "8"), /binary/);
  assert.throws(() => convertNumber("78", "8", "8"), /octal/);
  assert.throws(() => convertNumber("1G", "16", "8"), /hexadecimal/);
  assert.throws(() => convertNumber("1101", "twos", "8"), /exactly 8 bits/);
  assert.throws(() => convertNumber("1010", "bcd", "8"), /Invalid 8421 BCD nibble/);
  assert.throws(() => convertNumber("101", "bcd", "8"), /multiple of 4 bits/);
  assert.throws(() => convertNumber("10", "10", "33"), /between 2 and 32/);
});

test("Boolean minimiser computes exact Quine-McCluskey SOP, POS, and Gray K-maps for 2 to 6 variables", () => {
  const or2 = minimiseBoolean("A, B", "1, 2, 3", "");
  assertBooleanCovers(or2);
  assert.equal(or2.sopTerms.length, 2);
  assert.equal(or2.pos, "(A + B)");
  assert.equal(or2.kmap.rowLabel, "A");
  assert.equal(or2.kmap.colLabel, "B");
  assert.deepEqual(
    JSON.parse(JSON.stringify(or2.kmap.cells.map(r => r.map(c => c.value)))),
    [["0", "1"], ["1", "1"]]
  );

  // 3-var: F(A, B, C) = sum(0, 2, 4, 5, 6) = C' + AB' = (A + C')(B' + C')
  const f3 = minimiseBoolean("A, B, C", "0, 2, 4, 5, 6", "");
  assertBooleanCovers(f3);
  assert.equal(f3.sopTerms.length, 2);
  assert.equal(f3.posTerms.length, 2);
  assert.equal(f3.kmap.rowLabel, "A");
  assert.equal(f3.kmap.colLabel, "BC");
  assert.deepEqual(
    JSON.parse(JSON.stringify(f3.kmap.cells.map(r => r.map(c => c.value)))),
    [["1", "0", "0", "1"], ["1", "1", "0", "1"]]
  );

  // 4-var with don't cares: F(A, B, C, D) = sum(1, 3, 7, 11, 15) + d(0, 2, 5)
  // Minimal SOP has 2 terms (4 literals); minimal POS is D(A' + C) (2 factors, 3 literals).
  const f4 = minimiseBoolean("A, B, C, D", "1, 3, 7, 11, 15", "0, 2, 5");
  assertBooleanCovers(f4);
  assert.equal(f4.sopTerms.length, 2);
  assert.equal(f4.posTerms.length, 2);
  assert.equal(f4.kmap.rowLabel, "AB");
  assert.equal(f4.kmap.colLabel, "CD");
  assert.equal(f4.kmap.cells[2][2].index, 15);
  assert.equal(f4.kmap.cells[2][2].value, "1");
  assert.equal(f4.kmap.cells[1][1].index, 5);
  assert.equal(f4.kmap.cells[1][1].value, "X");

  // Cyclic core without essential prime implicants: F(A, B, C) = sum(0, 1, 2, 5, 6, 7)
  const cyclic = minimiseBoolean("A, B, C", "0, 1, 2, 5, 6, 7", "");
  assertBooleanCovers(cyclic);
  assert.equal(cyclic.sopTerms.length, 3);
  assert.ok(cyclic.primeImplicants.every(pi => !pi.essential));

  // 5-variable and 6-variable exact Quine-McCluskey (no K-map above 4 variables)
  const f5 = minimiseBoolean("A, B, C, D, E", "0, 1, 2, 3, 16, 17, 18, 19", "");
  assertBooleanCovers(f5);
  assert.equal(f5.sop, "B'C'");
  assert.equal(f5.kmap, null);

  const f6 = minimiseBoolean("A, B, C, D, E, F", "0, 32, 63", "");
  assertBooleanCovers(f6);
  assert.equal(f6.sopTerms.length, 2);
  assert.equal(f6.kmap, null);

  // Constant 0 and constant 1
  const zero = minimiseBoolean("A, B", "", "0, 1");
  assert.equal(zero.sop, "0");
  assert.equal(zero.pos, "0");

  const one = minimiseBoolean("A, B", "0, 2", "1, 3");
  assert.equal(one.sop, "1");
  assert.equal(one.pos, "1");

  assert.throws(() => minimiseBoolean("A", "0", ""), /2 to 6/);
  assert.throws(() => minimiseBoolean("A, B, C, D, E, F, G", "0", ""), /2 to 6/);
  assert.throws(() => minimiseBoolean("A, a", "0", ""), /Duplicate/);
  assert.throws(() => minimiseBoolean("A, B", "4", ""), /between 0 and 3/);
  assert.throws(() => minimiseBoolean("A, B", "1, 2", "2, 3"), /both minterms and don't cares/);
});

test("sequential simulator handles D, JK, T, mixed flip-flops, state tables, and timing traces", () => {
  // 2-bit JK synchronous counter with enable X and carry output Y
  const jk = simulateSequential({
    flipFlops: "A, B",
    inputs: "X",
    outputs: "Y",
    initial: "0, 0",
    sequence: "1, 1, 1, 1, 0, 1",
    equations: "J_A = B & X\nK_A = B & X\nJ_B = X\nK_B = X\nY = A & B & X"
  });
  assert.equal(jk.stateTable.rows.length, 8);
  assert.deepEqual(JSON.parse(JSON.stringify(jk.finalState)), [0, 1]);
  assert.deepEqual(
    JSON.parse(JSON.stringify(jk.trace.map(r => r.nextState.join("")))),
    ["01", "10", "11", "00", "00", "01"]
  );
  assert.deepEqual(
    JSON.parse(JSON.stringify(jk.trace.map(r => r.outputs[0]))),
    [0, 0, 0, 1, 0, 0]
  );
  assert.equal(jk.waveform.cycles, 6);
  assert.equal(jk.waveform.signals[1].values.length, 7);

  // D flip-flop 2-stage shift register
  const dff = simulateSequential({
    flipFlops: "A, B",
    inputs: "X",
    outputs: "Y",
    initial: "00",
    sequence: "1, 0, 1, 1",
    equations: "D_A = X\nD_B = A\nY = B"
  });
  assert.deepEqual(
    JSON.parse(JSON.stringify(dff.trace.map(r => r.nextState.join("")))),
    ["10", "01", "10", "11"]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(dff.trace.map(r => r.outputs[0]))), [0, 0, 1, 0]);

  // Autonomous T flip-flop mod-4 counter (0 external inputs) with implicit AND and apostrophe NOT
  const tff = simulateSequential({
    flipFlops: "A, B",
    inputs: "",
    outputs: "Z",
    initial: "0, 0",
    sequence: "5",
    equations: "T_A = B\nT_B = 1\nZ = A'B'"
  });
  assert.equal(tff.stateTable.rows.length, 4);
  assert.deepEqual(
    JSON.parse(JSON.stringify(tff.trace.map(r => r.nextState.join("")))),
    ["01", "10", "11", "00", "01"]
  );
  assert.deepEqual(JSON.parse(JSON.stringify(tff.trace.map(r => r.outputs[0]))), [1, 0, 0, 0, 1]);

  // Mixed D, JK, T flip-flops with forward combinational helper reference
  const mixed = simulateSequential({
    flipFlops: "A, B, C",
    inputs: "X",
    outputs: "",
    initial: "101",
    sequence: "01",
    equations: "D_A = H\nH = B ^ X\nJ_B = A\nK_B = C'\nT_C = X + B"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(mixed.finalState)), [0, 1, 0]);

  // Multi-input sequence with gate function calls
  const twoIn = simulateSequential({
    flipFlops: "Q",
    inputs: "X, Y",
    outputs: "Z",
    initial: "0",
    sequence: "01, 11, 10",
    equations: "D_Q = AND(X, Y)\nZ = XOR(Q, Y)"
  });
  assert.deepEqual(JSON.parse(JSON.stringify(twoIn.trace.map(r => r.nextState[0]))), [0, 1, 0]);
  assert.deepEqual(JSON.parse(JSON.stringify(twoIn.trace.map(r => r.outputs[0]))), [1, 1, 1]);

  // Invalid inputs
  assert.throws(() => simulateSequential({
    flipFlops: "A", inputs: "X", initial: "0", sequence: "1",
    equations: "J_A = X"
  }), /both J_A and K_A/);
  assert.throws(() => simulateSequential({
    flipFlops: "A", inputs: "X", initial: "0", sequence: "1",
    equations: "D_A = X\nT_A = X"
  }), /cannot mix/);
  assert.throws(() => simulateSequential({
    flipFlops: "A", inputs: "X", initial: "0", sequence: "1",
    equations: "D_A = H\nH = NOT(G)\nG = BUF(H)"
  }), /Feedback loop/);
  assert.throws(() => simulateSequential({
    flipFlops: "A", inputs: "X", initial: "0", sequence: "1",
    equations: "D_A = MISSING"
  }), /undefined/);
  assert.throws(() => simulateSequential({
    flipFlops: "A, B", inputs: "X", initial: "0", sequence: "1",
    equations: "D_A = X\nD_B = A"
  }), /specify 2 bit/);
  assert.throws(() => simulateSequential({
    flipFlops: "A, B, C, D", inputs: "X, Y, Z", initial: "0000", sequence: "000",
    equations: "D_A = X\nD_B = Y\nD_C = Z\nD_D = A"
  }), /at most 6/);
  assert.throws(() => simulateSequential({
    flipFlops: "A", inputs: "", initial: "0", sequence: "65",
    equations: "T_A = 1"
  }), /between 1 and 64/);
});
