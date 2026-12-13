// CT target helper in planner-tools.js: what each remaining CT needs for a best-N CT average.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const T = boot().window.PlannerTools;
const fmt = n => String(Math.round(n * 100) / 100);

test("best 3 of 4 with two graded CTs: uniform score needed on the rest", () => {
  // 16/20 and 12/20 graded, target 80%: top 3 of {0.8, 0.6, p, p} >= 0.8 -> 0.8 + 2p >= 2.4 -> p = 0.8
  const plan = T.ctTargetPlan([0.8, 0.6], 4, 3, 80, 20);
  assert.equal(plan.status, "needed");
  assert.equal(plan.remaining, 2);
  assert.ok(Math.abs(plan.needPct - 80) < 1e-6);
  assert.equal(plan.needMarks, 16);
  assert.match(T.ctTargetText(plan, fmt), /Need 16 \/ 20 \(80%\) on each of the 2 remaining CTs/);
});

test("needed marks round up to the next half mark", () => {
  // all 4 counted, one graded at 15/20, target 77%: 0.75 + 3p >= 3.08 -> p = 0.7767 -> 15.53 -> 16
  const plan = T.ctTargetPlan([0.75], 4, 0, 77, 20);
  assert.equal(plan.status, "needed");
  assert.equal(plan.needMarks, 16);
  assert.ok(plan.needMarks / 20 >= plan.needPct / 100);
});

test("dropping a weak CT: a bad mark does not count under best 3", () => {
  const plan = T.ctTargetPlan([0.2], 4, 3, 80, 20);
  assert.ok(Math.abs(plan.needPct - 80) < 1e-6, "the 20% CT is the one dropped");
});

test("secured, out of reach, missed and reached", () => {
  const secured = T.ctTargetPlan([1, 1, 1], 4, 3, 80, 20);
  assert.equal(secured.status, "secured");
  assert.match(T.ctTargetText(secured, fmt), /Already on pace/);
  const far = T.ctTargetPlan([0.1, 0.1, 0.1], 4, 3, 80, 20);
  assert.equal(far.status, "out-of-reach");
  assert.ok(Math.abs(far.best - 40) < 1e-6, "(1 + .1 + .1) / 3");
  const missed = T.ctTargetPlan([0.5, 0.5, 0.5, 0.5], 4, 3, 80, 20);
  assert.equal(missed.status, "missed");
  const reached = T.ctTargetPlan([0.9, 0.9, 0.9, 0.5], 4, 3, 80, 20);
  assert.equal(reached.status, "secured");
  assert.match(T.ctTargetText(reached, fmt), /Reached/);
});

test("no CTs graded yet: every CT needs the target", () => {
  const plan = T.ctTargetPlan([], 4, 3, 70, 20);
  assert.equal(plan.current, null);
  assert.equal(plan.needMarks, 14);
});

test("no CT slots or a bad target gives no plan", () => {
  assert.equal(T.ctTargetPlan([], 0, 0, 80, 20), null);
  assert.equal(T.ctTargetPlan([0.5], 4, 3, 0, 20), null);
  assert.equal(T.ctTargetPlan([0.5], 4, 3, 120, 20), null);
});

test("the saved CT target survives a backup restore next to the grading rule", () => {
  const tools = boot().window.PlannerTools;
  tools.restoreBackup({ grades: [{ sem: "L2T2", course: "EEE 203", bestCt: 3, ctPoints: 0, ctTarget: 75 }] });
  const saved = tools.getBackup().grades[0];
  assert.equal(saved.ctTarget, 75);
  assert.equal(saved.bestCt, 3);
});
