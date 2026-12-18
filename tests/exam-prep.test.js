"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

function setup(storage) {
  let sequence = 0;
  const { window } = boot({
    scripts: ["bsd-store.js", "term-final-practice.js", "exam-prep.js"],
    globals: { crypto: { randomUUID: () => "set-" + ++sequence } }, storage,
  });
  window.BUET_TERM_FINALS = {
    L2T2: {
      "EEE 205": { chapters: [
        { label: "Chapter A", lessons: [{ id: "1.1", title: "First lesson", questions: [
          { id: "a1", exam: "2023-24 Q1(a)", q: "Find x.", a: "3" },
          { id: "a2", exam: "2021-22 Q2(a)", q: "Find y." },
          { id: "empty", exam: "2024-25 Q2(a)", q: " " },
        ] }] },
        { label: "Chapter B", lessons: [{ id: "2.1", title: "Second lesson", questions: [
          { id: "b1", exam: "2023-24 Q8(b)", q: "Explain z." },
        ] }] },
      ] },
    },
  };
  return window;
}
const plain = value => JSON.parse(JSON.stringify(value));
const a = { sem: "L2T2", course: "EEE 205", id: "a1" };
const b = { sem: "L2T2", course: "EEE 205", id: "b1" };

test("exam year filtering combines with course, chapter, and lesson without inventing labels", () => {
  const { TermFinals: archive } = setup();
  assert.deepEqual(plain(archive.years(a.sem, a.course)), ["2023-24", "2021-22"]);
  assert.deepEqual(plain(archive.matching({ ...a, year: "2023-24" }).map(row => row.ref)), [a,b]);
  assert.deepEqual(plain(archive.matching({ ...a, year: "2023-24", chapter: "2", section: "2.1" }).map(row => row.ref)), [b]);
  assert.equal(archive.matching({ ...a, year: "2021-22", chapter: "2" }).length, 0);
  assert.equal(archive.lookup({ ...a, id: "missing" }), null);
});

test("practice sets persist unique references and reject exam workspaces without both arrays", () => {
  const { ExamPrep: prep, BSDStore } = setup();
  const result = prep.saveSet(" Winding review ", [a, a, b, { ...b, id: "unknown" }]);
  assert.equal(result.name, "Winding review");
  assert.deepEqual(plain(result.refs), [a,b]);
  const reload = setup({ bsd_exam_prep_v1: BSDStore.getItem("bsd_exam_prep_v1") });
  assert.deepEqual(plain(reload.ExamPrep.getBackup()), { sets: [plain(result)], mistakes: [] });
  assert.equal(prep.restoreBackup({ sets: [] }), false);
  assert.equal(prep.getBackup().sets.length, 1);
});

test("mistake entries reuse question references and save manual review state", () => {
  const { ExamPrep: prep } = setup();
  assert.equal(prep.saveMistake(a), true);
  assert.equal(prep.saveMistake(a, { note: "Recheck sign convention.", reviewed: true }), true);
  assert.equal(prep.saveMistake({ ...b, id: "unknown" }), false);
  assert.deepEqual(plain(prep.getBackup().mistakes), [
    { ref: a, note: "Recheck sign convention.", reviewed: true },
  ]);
});

test("mock time is based on a deadline and cannot go below zero", () => {
  const { ExamPrep: prep } = setup();
  assert.equal(prep.remaining(61000, 1000), 60);
  assert.equal(prep.remaining(61000, 60999), 1);
  assert.equal(prep.remaining(61000, 99000), 0);
});
