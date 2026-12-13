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
