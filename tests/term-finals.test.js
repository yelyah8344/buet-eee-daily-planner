// Term Final Practice: Term > Course > Chapter > Lesson tree and question lookup.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const SCRIPTS = ["bsd-store.js", "handbooks-manifest.js", "planner-tools.js", "sessional.js", "app.js", "cgpa.js", "study-catalog.js", "term-finals.js", "term-final-practice.js"];

test("terms with questions come in curriculum order", () => {
  const { window: w } = boot({ scripts: SCRIPTS });
  const terms = w.TermFinals.terms();
  assert.ok(terms.includes("L2T2"));
  const order = w.BUET_CATALOG.SEM_ORDER;
  assert.deepEqual([...terms], [...order.filter(t => terms.includes(t))]);
});

test("L2T2 lessons are the Study tab's sections under their handbook chapter", () => {
  const { window: w } = boot({ scripts: SCRIPTS });
  const tree = w.TermFinals.tree("L2T2");
  assert.deepEqual([...tree.map(c => c.code)], ["EEE 205", "EEE 207", "EEE 209", "MATH 357", "ME 267"]);
  const study = new Set(w.BUET_STUDY.L2T2.flatMap(c => c.topics.map(t => c.code + "/" + t.section)));
  for (const c of tree) for (const ch of c.chapters) for (const l of ch.lessons) {
    assert.ok(study.has(c.code + "/" + l.section), c.code + " " + l.section);
    assert.equal(Number(l.section.split(".")[0]), Number(ch.label.match(/^Ch (\d+)/)[1]), c.code + " " + l.section);
  }
  assert.equal(tree[0].chapters[1].label, "Ch 2: Synchronous Machines");
  assert.equal(tree[0].title, "Energy Conversion II");
});

test("every question in every term has an id, exam tag and text, and ids are unique per course", () => {
  const { window: w } = boot({ scripts: SCRIPTS });
  for (const [sem, courses] of Object.entries(w.BUET_TERM_FINALS)) {
    assert.ok(w.BUET_CATALOG.SEMESTERS[sem], sem);
    for (const [code, course] of Object.entries(courses)) {
      const ids = new Set();
      for (const ch of course.chapters) for (const l of ch.lessons) for (const q of l.questions) {
        assert.ok(q.q.trim() && q.exam && q.id, sem + " " + code + " " + q.id);
        assert.match(q.exam, /\d{4}-\d{2} Q\d/);
        assert.ok(!ids.has(q.id), "duplicate " + q.id);
        ids.add(q.id);
      }
    }
  }
});

test("questionsFor finds a lesson's questions and skips blanks", () => {
  const { window: w } = boot({ scripts: SCRIPTS });
  w.BUET_TERM_FINALS.L1T1 = { "EEE 101": { chapters: [{ label: "Ch 1: DC", lessons: [{ id: "1.1", title: "All past questions",
    questions: [{ id: "x", exam: "2019-20 Q1(a)", q: "Find R.", a: "4 Ω" }, { id: "y", exam: "2019-20 Q1(b)", q: " " }] }] }] } };
  assert.equal(w.TermFinals.questionsFor("L1T1", "EEE 101", "1.1").length, 1);
  assert.equal(w.TermFinals.questionsFor("L1T1", "EEE 101", "9.9").length, 0);
  const course = w.TermFinals.tree("L1T1")[0];
  assert.equal(course.title, "Electrical Circuit I");
  assert.equal(course.chapters[0].lessons[0].count, 1);
});

test("every handbook figure a question names ships as an SVG, and no figure placeholder is left", () => {
  const fs = require("node:fs");
  const path = require("node:path");
  const { window: w } = boot({ scripts: SCRIPTS });
  const all = w.BUET_TERM_FINALS;
  const used = new Set();
  let placeholders = 0;
  for (const sem in all) for (const code in all[sem]) for (const ch of all[sem][code].chapters)
    for (const l of ch.lessons) for (const q of l.questions) for (const t of [q.q, q.a || ""]) {
      for (const m of t.matchAll(/\[\[fig:([^|\]]+)/g)) used.add(m[1]);
      if (t.includes("[Figure in the handbook]")) placeholders++;
    }
  assert.ok(used.size > 1000, "figures referenced: " + used.size);
  assert.equal(placeholders, 0);
  const dir = path.join(__dirname, "..", "web", "assets", "term-figures");
  for (const key of used) {
    assert.match(key, /^[A-Z]+\d+\/[\w.-]+\.svg$/);
    assert.ok(fs.existsSync(path.join(dir, key)), key);
  }
});

test("a figure line becomes an image part with its caption, and text around it stays", () => {
  const { window: w } = boot({ scripts: SCRIPTS });
  const parts = w.TermFinals.parts("Find \\(I\\) in the circuit.\n[[fig:EEE207/exam-2018-19-001.svg|Fig for Q 1(b)]]\nAssume ideal op-amp.");
  assert.equal(parts.length, 3);
  assert.equal(parts[0], "Find \\(I\\) in the circuit.");
  assert.equal(parts[1].src, "assets/term-figures/EEE207/exam-2018-19-001.svg");
  assert.equal(parts[1].caption, "Fig for Q 1(b)");
  assert.equal(parts[2], "Assume ideal op-amp.");
  assert.equal(w.TermFinals.parts("[[fig:../x.svg|bad]]").length, 0);
  assert.deepEqual([...w.TermFinals.parts("plain text")], ["plain text"]);
});
