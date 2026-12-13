// Section routine (app.js applySectionRoutine): fills a term's routine from the section feed,
// replaces the previous section classes, and never touches the student's own classes.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const own = { id: "own1", course: "EEE 207", day: 4, start: "10:00", end: "10:50", place: "" };
const cls = (course, day, start, end) => ({ course, day, start, end, place: "ECE 301" });

test("section classes go in, a newer routine replaces them, own classes stay", () => {
  const h = boot({ storage: { bsd_active_sem_v1: "L2T2", bsd_routine_v1: JSON.stringify([own]) } });
  const R = h.window.BSD_ROUTINE;
  assert.equal(R.applySection("L2T2", [cls("EEE 205", 0, "08:00", "08:50"), cls("EEE 207", 4, "10:00", "10:50")]), 1, "duplicate of own class skipped");
  let routine = JSON.parse(h.localStorage.getItem("bsd_routine_v1"));
  assert.deepEqual(routine.map(r => r.course + (r.fromSection ? "*" : "")).sort(), ["EEE 205*", "EEE 207"]);
  assert.equal(R.applySection("L2T2", [cls("EEE 209", 2, "09:00", "09:50")]), 1);
  routine = JSON.parse(h.localStorage.getItem("bsd_routine_v1"));
  assert.deepEqual(routine.map(r => r.course).sort(), ["EEE 207", "EEE 209"]);
});

test("another term's routine is filled without switching the planner to it", () => {
  const h = boot({ storage: { bsd_active_sem_v1: "L2T2" } });
  assert.equal(h.window.BSD_ROUTINE.applySection("L2T1", [cls("EEE 201", 1, "08:00", "08:50"), cls("bad", 9, "08:00", "08:50")]), 1);
  assert.equal(JSON.parse(h.localStorage.getItem("bsd_routine_v1_L2T1")).length, 1);
  assert.equal(h.snapshot().sem, "L2T2");
  assert.equal(h.window.BSD_ROUTINE.applySection("NOPE", [cls("x", 1, "08:00", "08:50")]), 0);
});
