"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const scripts = ["bsd-store.js", "handbooks-manifest.js", "planner-tools.js", "sessional.js", "app.js", "term-final-practice.js", "academics.js"];

test("analytics groups the same valid entries shown in Term Final Practice", () => {
  const { window } = boot({ scripts });
  window.BUET_TERM_FINALS = { L2T2: { "EEE 207": { chapters: [
    { label: "Op-amps", lessons: [{ id: "1.1", questions: [
      { exam: "2019-20 Q1(a)", q: "Find the gain." },
      { exam: "2019-20 Q1(b)", q: "Find the bandwidth." },
      { exam: "2020-21 Q3(a)", q: " " }
    ] }] },
    { label: "Filters", lessons: [{ id: "2.1", questions: [
      { exam: "2020-21 Q5(a)", q: "Find the cutoff." },
      { q: "Draw the response." }
    ] }] }
  ] } } };
  const [course] = window.TermFinals.tree("L2T2");
  const stats = window.Academics.examStats("L2T2", course);
  assert.deepEqual(JSON.parse(JSON.stringify(stats.chapters)), [["Op-amps", 2], ["Filters", 2]]);
  assert.deepEqual(JSON.parse(JSON.stringify(stats.years)), [["Unlabelled", 1], ["2020-21", 1], ["2019-20", 2]]);
});
