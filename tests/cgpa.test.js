// CGPA tracker: BUET scale, credit-weighted term GPA and CGPA, target planning,
// grade sheet import, and JSON backup wiring. All grades here are made up.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const L1T1 = ["EEE 101", "EEE 102", "CSE 109", "CSE 110", "CE 106", "PHY 121", "MATH 157", "MATH 159"];
const close = (actual, expected, msg) => assert.ok(Math.abs(actual - expected) < 1e-9, `${msg}: ${actual} != ${expected}`);

test("credits follow the 2023 term tables (theory 3, sessional 1.5, thesis 3)", () => {
  const { window } = boot();
  const { SEMESTERS, SEM_ORDER } = window.BUET_CATALOG;
  for (const sem of SEM_ORDER) {
    const total = SEMESTERS[sem].courses.reduce((sum, c) => sum + window.CGPA.credits(c), 0);
    assert.equal(total, SEMESTERS[sem].totalCredits, sem);
  }
});

test("term GPA is credit weighted; CGPA uses points, not the average of term GPAs", () => {
  const C = boot().window.CGPA;
  const l1t1 = { "EEE 101": "A", "EEE 102": "B+", "CSE 109": "A+", "CSE 110": "A-", "CE 106": "B", "PHY 121": "A", "MATH 157": "C+", "MATH 159": "A+" };
  for (const [course, grade] of Object.entries(l1t1)) assert.ok(C.setGrade("L1T1", course, grade));
  // 3*3.75 + 1.5*3.25 + 3*4 + 1.5*3.5 + 1.5*3 + 3*3.75 + 3*2.5 + 3*4 = 68.625 over 19.5
  close(C.termSummary("L1T1").gpa, 68.625 / 19.5, "L1T1 GPA");
  assert.equal(C.termSummary("L1T1").earned, 19.5);
  assert.ok(C.setGrade("L1T2", "EEE 105", "A+"));
  assert.ok(C.setGrade("L1T2", "EEE 106", "A+"));
  const all = C.overall();
  close(all.cgpa, (68.625 + 3 * 4 + 1.5 * 4) / 24, "CGPA");
  assert.equal(all.earned, 24);
  assert.equal(all.terms, 2);
});

test("F counts in neither GPA nor earned credits; I/X/W carry no point", () => {
  const C = boot().window.CGPA;
  C.setGrade("L2T1", "EEE 201", "A");
  C.setGrade("L2T1", "EEE 203", "F");
  C.setGrade("L2T1", "EEE 202", "W");
  C.setGrade("L2T1", "EEE 211", "I");
  const t = C.termSummary("L2T1");
  assert.equal(t.gpa, 3.75);
  assert.equal(t.earned, 3);
  assert.equal(t.failed, 1);
  assert.equal(t.pending, 1);
});

test("setGrade rejects unknown grades and courses outside the term; '' removes", () => {
  const C = boot().window.CGPA;
  assert.equal(C.setGrade("L1T1", "EEE 101", "A++"), false);
  assert.equal(C.setGrade("L1T1", "EEE 105", "A"), false, "EEE 105 is L1T2");
  assert.equal(C.setGrade("L9T9", "EEE 101", "A"), false);
  assert.ok(C.setGrade("L1T1", "EEE 101", "A"));
  assert.ok(C.setGrade("L1T1", "EEE 101", "B"));
  assert.equal(C.gradeOf("L1T1", "EEE 101"), "B");
  assert.ok(C.setGrade("L1T1", "EEE 101", ""));
  assert.equal(C.gradeOf("L1T1", "EEE 101"), "");
});

test("target plan gives the GPA needed over the next ungraded term", () => {
  const C = boot().window.CGPA;
  for (const c of L1T1) C.setGrade("L1T1", c, "A"); // 3.75 over 19.5
  assert.ok(C.setTarget(3.8));
  let p = C.targetPlan();
  assert.equal(p.nextSem, "L1T2");
  assert.equal(p.nextCredits, 19.5);
  close(p.needed, 3.85, "needed");
  assert.equal(p.status, "reachable");
  p = C.targetPlan(4);
  close(p.needed, 4.25, "4.00 after a 3.75 term");
  assert.equal(p.status, "out-of-reach");
});

test("target plan flags out-of-reach and any-pass targets", () => {
  const C = boot().window.CGPA;
  for (const c of L1T1) C.setGrade("L1T1", c, "B"); // 3.00
  let p = C.targetPlan(3.9);
  assert.equal(p.status, "out-of-reach");
  close(p.best, 3.5, "best after a 4.00 term");
  p = C.targetPlan(2.4);
  assert.equal(p.status, "any-pass");
  assert.equal(C.setTarget(4.5), false);
  assert.ok(C.setTarget(""));
  assert.equal(C.targetPlan(), null);
});

test("parseSheet reads pasted result tables and trusts the grade point", () => {
  const C = boot().window.CGPA;
  const rows = C.parseSheet([
    "Course No\tCourse Title\tCredit Hours\tGrade\tGrade Point",
    "EEE 101\tElectrical Circuits I\t3.00\tA+\t4.00",
    "EEE102 Electrical Circuits I Laboratory 1.50 A - 3.50",
    "CSE 109 Computer Programming 3.00 A 3.75",
    "MATH 157 Calculus I 3.00 B 3.25",
    "HUM 277 Fundamentals of Economics 3.00 F 0.00",
    "PHY 121 Waves and Oscillations 3.00 3.50",
    "GPA: 3.87",
  ].join("\n"));
  assert.deepEqual([...rows.map(r => r.code + " " + r.grade)], ["EEE 101 A+", "EEE 102 A-", "CSE 109 A", "MATH 157 B+", "HUM 277 F", "PHY 121 A-"]);
});

test("importSheet detects the term, maps HUM choices, and reports unknown courses", () => {
  const C = boot().window.CGPA;
  const res = C.importSheet("EEE 105 Electrical Circuits II 3.00 A 3.75\nHUM 277 Fundamentals of Economics 3.00 A+ 4.00\nEEE 999 Mystery 3.00 A 3.75");
  assert.equal(res.sem, "L1T2");
  assert.equal(res.applied, 2);
  assert.deepEqual([...res.unmatched], ["EEE 999"]);
  assert.equal(C.gradeOf("L1T2", "HUM 127/277/137"), "A+");
  assert.equal(C.importSheet("nothing here").applied, 0);
});

test("ocrLines rebuilds rows from word boxes", () => {
  const C = boot().window.CGPA;
  const w = (text, x, y) => ({ text, x, y, w: 20, h: 12 });
  const out = C.ocrLines([w("A+", 300, 41), w("EEE", 10, 40), w("101", 40, 42), w("3.00", 250, 40), w("4.00", 350, 40), w("CSE", 10, 70), w("109", 40, 70)]);
  assert.equal(out.split("\n")[0], "EEE 101 3.00 A+ 4.00");
});

test("grades persist and survive JSON export/import", () => {
  let exported;
  const globals = { Blob: class { constructor(parts) { exported = parts.join(""); } } };
  const first = boot({ globals });
  first.window.CGPA.setGrade("L2T2", "EEE 207", "A-");
  first.window.CGPA.setTarget(3.5);
  first.window.__BSD_TEST__.exportData();
  const data = JSON.parse(exported);
  assert.deepEqual(JSON.parse(JSON.stringify(data.cgpa)), { grades: [{ sem: "L2T2", course: "EEE 207", grade: "A-" }], target: 3.5 });

  const reloaded = boot({ storage: { bsd_cgpa_v1: first.localStorage.getItem("bsd_cgpa_v1") } }).window.CGPA;
  assert.equal(reloaded.gradeOf("L2T2", "EEE 207"), "A-");

  class FileReader { readAsText(file) { this.onload({ target: { result: file } }); } }
  const second = boot({ globals: { FileReader } });
  second.window.__BSD_TEST__.importData(JSON.stringify(data));
  assert.equal(second.window.CGPA.gradeOf("L2T2", "EEE 207"), "A-");
  const old = { ...data }; delete old.cgpa;
  second.window.__BSD_TEST__.importData(JSON.stringify(old));
  assert.equal(second.window.CGPA.gradeOf("L2T2", "EEE 207"), "A-", "older exports leave grades alone");
});

test("termIn reads level/term headings in the forms result pages and OCR give", () => {
  const C = boot().window.CGPA;
  assert.equal(C.termIn("Level-2 Term-1 Result"), "L2T1");
  assert.equal(C.termIn("Level 1, Term II"), "L1T2");
  assert.equal(C.termIn("L-4 T-2"), "L4T2");
  assert.equal(C.termIn("L3T1"), "L3T1");
  assert.equal(C.termIn("Total credits 3.00"), null);
});

test("importSheet splits a transcript at term headings and saves each term", () => {
  const C = boot().window.CGPA;
  const res = C.importSheet([
    "Level-1 Term-1",
    "EEE 101 Electrical Circuits I 3.00 A+ 4.00",
    "CSE 109 Computer Programming 3.00 A 3.75",
    "Level-1 Term-2",
    "EEE 105 Electrical Circuits II 3.00 B+ 3.25",
  ].join("\n"));
  assert.equal(res.applied, 3);
  assert.deepEqual([...res.terms.map(t => t.sem + ":" + t.applied)], ["L1T1:2", "L1T2:1"]);
  assert.equal(C.gradeOf("L1T1", "EEE 101"), "A+");
  assert.equal(C.gradeOf("L1T2", "EEE 105"), "B+");
});

test("parseSheet ignores table-border noise from OCR", () => {
  const C = boot().window.CGPA;
  const rows = C.parseSheet("|EEE 201 | Electronic Circuits | [3.00 |A+ ~~ |4.00]\n|EEE 205 | Energy Conversion 11{3.00 |B |3.00]");
  assert.deepEqual([...rows.map(r => r.code + " " + r.grade + " " + r.credits)], ["EEE 201 A+ 3", "EEE 205 B 3"]);
});
