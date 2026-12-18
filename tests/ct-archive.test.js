"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const SAMPLE_TERM_FINALS = {
  L2T2: {
    "EEE 205": {
      chapters: [
        {
          label: "Ch 1: Transformers",
          lessons: [
            {
              id: "1.1",
              title: "Equivalent Circuit",
              questions: [
                { id: "tf1", exam: "2023-24 Q1(a) · 10 marks", q: "Find $R_{eq}$." },
                { id: "tf2", exam: "2021-22 Q2(b) · 15 marks", q: "Compute efficiency." },
              ],
            },
          ],
        },
        {
          label: "Ch 2: DC Machines",
          lessons: [
            {
              id: "2.1",
              title: "All past questions",
              questions: [
                { id: "tf3", exam: "2020-21 Q3(a) · 12 marks", q: "Derive torque equation." },
              ],
            },
          ],
        },
      ],
    },
  },
};

const TINY_PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

let fixtures = 0;
function setup(storage = {}, extraGlobals = {}) {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: ["bsd-store.js", "term-final-practice.js", "exam-prep.js", "ct-archive.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "ct-" + prefix + "-" + ++seq },
      BUET_TERM_FINALS: structuredClone(SAMPLE_TERM_FINALS),
      BUET_CATALOG: {
        SEM_ORDER: ["L1T1", "L2T2"],
        SEMESTERS: {
          L1T1: { label: "L-1 T-1", courses: [{ code: "EEE 101", name: "Electrical Circuit I", theory: true }] },
          L2T2: { label: "L-2 T-2", courses: [{ code: "EEE 205", name: "Energy Conversion II", theory: true }] },
        },
        active: () => "L2T2",
      },
      ...extraGlobals,
    },
  });
}

function setupWithApp(storage = {}, extraGlobals = {}) {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "term-final-practice.js", "exam-prep.js", "ct-archive.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "ctapp-" + prefix + "-" + ++seq },
      BUET_TERM_FINALS: structuredClone(SAMPLE_TERM_FINALS),
      ...extraGlobals,
    },
  });
}

const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + " vs " + expected);

test("starts empty without seeded questions, validates CRUD, and persists across reload", () => {
  const { window, localStorage } = setup();
  const ct = window.CtArchive;

  assert.deepEqual(plain(ct.listQuestions()), []);

  const created = ct.addQuestion({
    sem: "L2T2",
    course: "EEE 205",
    year: "2024-25",
    ctNumber: 1,
    teacher: "Dr. Rahman",
    questionNumber: "1(a)",
    topic: "Equivalent Circuit",
    chapter: "Ch 1: Transformers",
    marks: 10,
    question: "Find the per-unit impedance $Z_{pu}$ of a $10\\text{ kVA}$ transformer.",
    solution: "$Z_{base} = V^2 / S$.",
    image: TINY_PNG,
  });

  assert.equal(created.sem, "L2T2");
  assert.equal(created.course, "EEE 205");
  assert.equal(created.startYear, 2024);
  assert.equal(created.ctNumber, 1);
  assert.equal(created.marks, 10);
  assert.equal(created.image, TINY_PNG);

  const updated = ct.updateQuestion(created.id, { marks: 12.5, teacher: "Prof. Karim" });
  assert.equal(updated.marks, 12.5);
  assert.equal(updated.teacher, "Prof. Karim");
  assert.equal(updated.question, created.question);

  const rebooted = setup({ bsd_ct_archive_v1: localStorage.getItem("bsd_ct_archive_v1") }).window.CtArchive;
  assert.equal(rebooted.listQuestions().length, 1);
  assert.equal(rebooted.listQuestions()[0].marks, 12.5);

  assert.equal(ct.deleteQuestion(created.id), true);
  assert.equal(ct.listQuestions().length, 0);

  // Validation checks
  const validBase = {
    sem: "L2T2",
    course: "EEE 205",
    year: "2024-25",
    ctNumber: 2,
    questionNumber: "1",
    topic: "Transformers",
    marks: 10,
    question: "State Faraday's law.",
  };
  assert.throws(() => ct.addQuestion({ ...validBase, sem: "L9T9" }), /level-term/);
  assert.throws(() => ct.addQuestion({ ...validBase, course: "  " }), /Course/);
  assert.throws(() => ct.addQuestion({ ...validBase, year: "abc" }), /year or session/);
  assert.throws(() => ct.addQuestion({ ...validBase, year: "1980" }), /1990 and 2100/);
  assert.throws(() => ct.addQuestion({ ...validBase, ctNumber: 0 }), /CT number/);
  assert.throws(() => ct.addQuestion({ ...validBase, ctNumber: 11 }), /CT number/);
  assert.throws(() => ct.addQuestion({ ...validBase, marks: 0 }), /Marks/);
  assert.throws(() => ct.addQuestion({ ...validBase, marks: -5 }), /Marks/);
  assert.throws(() => ct.addQuestion({ ...validBase, marks: 201 }), /Marks/);
  assert.throws(() => ct.addQuestion({ ...validBase, topic: "" }), /Topic/);
  assert.throws(() => ct.addQuestion({ ...validBase, question: "   " }), /Question text/);
  assert.throws(() => ct.addQuestion({ ...validBase, image: "https://example.com/a.png" }), /PNG, JPEG, or WebP/);
  assert.throws(() => ct.addQuestion({ ...validBase, image: "data:image/svg+xml;base64,AAAA" }), /PNG, JPEG, or WebP/);
  assert.throws(() => ct.updateQuestion("missing", { marks: 5 }), /not found/);
  assert.throws(() => ct.deleteQuestion("missing"), /not found/);
});

test("filters by course, year, CT number, topic, and keyword search", () => {
  const { window } = setup();
  const ct = window.CtArchive;

  ct.addQuestion({
    sem: "L2T2", course: "EEE 205", year: "2024-25", ctNumber: 1,
    questionNumber: "1", topic: "Transformers", marks: 10, question: "Draw phasor diagram.",
  });
  ct.addQuestion({
    sem: "L2T2", course: "EEE 205", year: "2023-24", ctNumber: 2,
    teacher: "Dr. Ali", questionNumber: "2", topic: "Induction Motor", marks: 8, question: "Find slip.",
  });
  ct.addQuestion({
    sem: "L1T1", course: "EEE 101", year: "2024-25", ctNumber: 1,
    questionNumber: "1", topic: "Thevenin Theorem", marks: 15, question: "Find $R_{th}$.",
  });

  assert.equal(ct.listQuestions({ course: "EEE 205" }).length, 2);
  assert.equal(ct.listQuestions({ year: "2024-25" }).length, 2);
  assert.equal(ct.listQuestions({ ctNumber: 2 }).length, 1);
  assert.equal(ct.listQuestions({ topic: "induction" }).length, 1);
  assert.equal(ct.listQuestions({ topicExact: "Induction" }).length, 0);
  assert.equal(ct.listQuestions({ topicExact: "Induction Motor" }).length, 1);
  assert.equal(ct.listQuestions({ search: "Dr. Ali" }).length, 1);
  assert.throws(() => ct.listQuestions({ ctNumber: 99 }), /CT number/);
});

test("bulk paste import parses blocks, applies defaults, skips duplicates, and rejects invalid blocks atomically", () => {
  const { window } = setup();
  const ct = window.CtArchive;

  const pasted = [
    "Q#: 1(a)",
    "Topic: Nodal Analysis",
    "Marks: 10",
    "Question: Find node voltage $V_a$.",
    "Line 2 of question.",
    "Solution: Apply KCL at node $a$.",
    "---",
    "Course: EEE 205",
    "Term: L2T2",
    "Year: 2023-24",
    "CT: 2",
    "Q#: 2",
    "Topic: Transformers",
    "Marks: 15",
    "Question: Calculate core loss.",
  ].join("\n");

  const res = ct.bulkImport(pasted, {
    sem: "L1T1",
    course: "EEE 101",
    year: "2024-25",
    ctNumber: "1",
  });
  assert.equal(res.added, 2);
  assert.equal(res.skipped, 0);
  assert.equal(ct.listQuestions().length, 2);

  // Duplicate block in a subsequent import is skipped.
  const dupRes = ct.bulkImport("Q#: 1(a)\nTopic: Nodal Analysis\nMarks: 10\nQuestion: Find node voltage $V_a$.\nLine 2 of question.", {
    sem: "L1T1",
    course: "EEE 101",
    year: "2024-25",
    ctNumber: "1",
  });
  assert.equal(dupRes.added, 0);
  assert.equal(dupRes.skipped, 1);

  // Atomic rejection: if block 2 is invalid, block 1 is not added.
  assert.throws(() => ct.bulkImport(
    "Q#: 3\nMarks: 5\nQuestion: Valid first block.\n---\nQ#: 4\nMarks: -2\nQuestion: Bad marks.",
    { sem: "L1T1", course: "EEE 101", year: "2024-25", ctNumber: "1" }
  ), /Block 2: Marks/);
  assert.equal(ct.listQuestions().length, 2);

  assert.throws(() => ct.bulkImport("   ", { sem: "L1T1", course: "EEE 101", year: "2024-25", ctNumber: "1" }), /at least one/);
  assert.throws(() => ct.parseBulkBlocks("x".repeat(100001)), /100000 characters/);
  const tooMany = Array.from({ length: 101 }, (_, i) => "Marks: 5\nQuestion: Q" + i).join("\n---\n");
  assert.throws(() => ct.parseBulkBlocks(tooMany, { sem: "L1T1", course: "EEE 101", year: "2024-25", ctNumber: "1" }), /100 questions/);
});

test("CT questions integrate with ExamPrep practice sets, timed mocks, and mistake notebook", () => {
  const { window } = setup();
  const ct = window.CtArchive;
  const tf = window.TermFinals;
  const prep = window.ExamPrep;

  const q1 = ct.addQuestion({
    sem: "L2T2",
    course: "EEE 205",
    year: "2024-25",
    ctNumber: 1,
    questionNumber: "1(a)",
    topic: "Equivalent Circuit",
    marks: 10,
    question: "Determine $R_{eq}$ for $R_1 = 2\\,\\Omega$.",
    solution: "$R_{eq} = 4\\,\\Omega$.",
    image: TINY_PNG,
  });

  const ctRef = ct.ctRef(q1);
  const tfRef = { sem: "L2T2", course: "EEE 205", id: "tf1" };
  assert.notEqual(tf.refKey(ctRef), tf.refKey({ sem: "L2T2", course: "EEE 205", id: q1.id }));

  const lookedUp = tf.lookup(ctRef);
  assert.ok(lookedUp);
  assert.equal(lookedUp.question.q, q1.question);
  assert.equal(lookedUp.question.image, TINY_PNG);

  const savedSet = prep.saveSet("Mixed CT + Final Mock", [ctRef, ctRef, tfRef]);
  assert.ok(savedSet);
  assert.equal(savedSet.refs.length, 2);
  assert.equal(savedSet.refs[0].source, "ct");
  assert.equal(savedSet.refs[1].source, undefined);

  assert.equal(prep.saveMistake(ctRef, { note: "Recheck turns ratio.", reviewed: false }), true);
  assert.equal(prep.getBackup().mistakes.length, 1);

  // Verify questionNode renders CT row cleanly with stub DOM
  assert.doesNotThrow(() => tf.questionNode(lookedUp, { index: 0, reveal: true, controls: prep.bankControls(ctRef) }));
  assert.doesNotThrow(() => tf.questionNode(lookedUp, { index: 0, reveal: false }));
});

test("analytics match hand-checkable topic frequency, marks, recency-weighted priority, and lookback gaps", () => {
  const { window } = setup();
  const ct = window.CtArchive;

  ct.addQuestion({
    sem: "L2T2", course: "EEE 205", year: "2024-25", ctNumber: 1,
    questionNumber: "1", topic: "Equivalent Circuit", marks: 10, question: "CT1 Q1",
  });
  ct.addQuestion({
    sem: "L2T2", course: "EEE 205", year: "2024-25", ctNumber: 2,
    questionNumber: "1", topic: "Induction Motor", marks: 8, question: "CT2 Q1",
  });
  ct.addQuestion({
    sem: "L2T2", course: "EEE 205", year: "2022-23", ctNumber: 1,
    questionNumber: "2", topic: "Induction Motor", marks: 7, question: "Old CT Q2",
  });

  // Hand check with referenceYear = 2024, nYears = 3 (window 2022..2024):
  // Equivalent Circuit: F=3 (1 CT + 2 final), M=10+15+10=35, last=2024, w=1/(1+0.25*0)=1 -> score = 3*35*1 = 105
  // Induction Motor: F=2 (2 CT), M=8+7=15, last=2024, w=1 -> score = 2*15*1 = 30
  // Ch 2: DC Machines: F=1 (1 final), M=12, last=2020, w=1/(1+0.25*4)=0.5 -> score = 1*12*0.5 = 6
  const report = ct.computeAnalytics({ sem: "L2T2", course: "EEE 205", source: "all", nYears: 3, referenceYear: 2024 });

  assert.equal(report.totalQuestions, 6);
  assert.equal(report.ctQuestions, 3);
  assert.equal(report.finalQuestions, 3);
  assert.equal(report.totalMarks, 62);
  assert.equal(report.referenceYear, 2024);
  assert.equal(report.cutoffYear, 2022);

  assert.equal(report.topics[0].topic, "Equivalent Circuit");
  assert.equal(report.topics[0].frequency, 3);
  assert.equal(report.topics[0].totalMarks, 35);
  close(report.topics[0].recencyWeight, 1);
  close(report.topics[0].priorityScore, 105);

  assert.equal(report.topics[1].topic, "Induction Motor");
  assert.equal(report.topics[1].frequency, 2);
  assert.equal(report.topics[1].totalMarks, 15);
  close(report.topics[1].priorityScore, 30);

  assert.equal(report.topics[2].topic, "Ch 2: DC Machines");
  assert.equal(report.topics[2].frequency, 1);
  assert.equal(report.topics[2].totalMarks, 12);
  assert.equal(report.topics[2].lastYear, 2020);
  assert.equal(report.topics[2].yearsSince, 4);
  close(report.topics[2].recencyWeight, 0.5);
  close(report.topics[2].priorityScore, 6);

  assert.deepEqual(plain(report.notAskedTopics.map(t => t.topic)), ["Ch 2: DC Machines"]);
  assert.deepEqual(plain(report.years.map(y => [y.year, y.ctCount, y.finalCount, y.totalCount, y.totalMarks])), [
    [2020, 0, 1, 1, 12],
    [2021, 0, 1, 1, 15],
    [2022, 1, 0, 1, 7],
    [2023, 0, 1, 1, 10],
    [2024, 2, 0, 2, 18],
  ]);

  // Lookback boundary: nYears = 4 still flags 2020 (gap = 4 >= 4); nYears = 5 does not (gap = 4 < 5).
  assert.equal(ct.computeAnalytics({ sem: "L2T2", course: "EEE 205", nYears: 4, referenceYear: 2024 }).notAskedTopics.length, 1);
  assert.equal(ct.computeAnalytics({ sem: "L2T2", course: "EEE 205", nYears: 5, referenceYear: 2024 }).notAskedTopics.length, 0);

  // Source filter ("ct" only vs "final" only)
  assert.equal(ct.computeAnalytics({ sem: "L2T2", course: "EEE 205", source: "ct" }).totalQuestions, 3);
  assert.equal(ct.computeAnalytics({ sem: "L2T2", course: "EEE 205", source: "final" }).totalQuestions, 3);

  // Invalid analytics inputs
  assert.throws(() => ct.computeAnalytics({ nYears: 0 }), /Lookback/);
  assert.throws(() => ct.computeAnalytics({ nYears: 31 }), /Lookback/);
  assert.throws(() => ct.computeAnalytics({ nYears: 2.5 }), /Lookback/);
  assert.throws(() => ct.computeAnalytics({ source: "invalid" }), /Source/);
  assert.throws(() => ct.computeAnalytics({ referenceYear: 1989 }), /Reference year/);
  assert.throws(() => ct.computeAnalytics({ sem: "L9T9" }), /level-term/);
});

test("JSON backup export and import round-trip CT archive and examPrep CT references", () => {
  let exported = "";
  const { window } = setupWithApp({}, {
    Blob: class { constructor(parts) { exported = parts[0]; } },
    FileReader: class { readAsText(text) { this.onload({ target: { result: text } }); } },
  });

  const ct = window.CtArchive;
  const prep = window.ExamPrep;

  const q = ct.addQuestion({
    sem: "L2T2",
    course: "EEE 205",
    year: "2024-25",
    ctNumber: 1,
    questionNumber: "1(a)",
    topic: "Transformers",
    marks: 10,
    question: "Explain open-circuit test.",
  });
  prep.saveSet("CT Backup Set", [ct.ctRef(q)]);

  window.__BSD_TEST__.exportData();
  const parsed = JSON.parse(exported);
  assert.equal(parsed.ctArchive.questions.length, 1);
  assert.equal(parsed.examPrep.sets.length, 1);

  // Older backup without ctArchive preserves existing CT archive data.
  const legacy = { ...parsed, activeSemester: "L1T2" };
  delete legacy.ctArchive;
  window.__BSD_TEST__.importData(JSON.stringify(legacy));
  assert.equal(window.BUET_CATALOG.active(), "L1T2");
  assert.equal(ct.listQuestions().length, 1);

  // Fresh instance restores ctArchive and CT set references from full backup.
  const fresh = setupWithApp({}, {
    FileReader: class { readAsText(text) { this.onload({ target: { result: text } }); } },
  }).window;
  fresh.__BSD_TEST__.importData(exported);
  assert.equal(fresh.CtArchive.listQuestions().length, 1);
  assert.equal(fresh.CtArchive.listQuestions()[0].topic, "Transformers");
  const restoredSet = fresh.ExamPrep.getBackup().sets[0];
  assert.equal(restoredSet.refs[0].source, "ct");
  assert.ok(fresh.TermFinals.lookup(restoredSet.refs[0]));

  assert.equal(fresh.CtArchive.restoreBackup({}), false);
  assert.equal(fresh.CtArchive.restoreBackup(null), false);
});
