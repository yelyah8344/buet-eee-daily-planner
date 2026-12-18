// Study tab: catalog shape, progress storage and backup round trip.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const SCRIPTS = ["bsd-store.js", "handbooks-manifest.js", "planner-tools.js", "sessional.js", "app.js", "cgpa.js", "study-catalog.js", "study.js"];
const start = storage => boot({ scripts: SCRIPTS, storage: { bsd_active_sem_v1: "L2T2", ...storage } }).window;

test("a fresh profile opens at L-1 T-1 and honors an explicitly saved term", () => {
  const fresh = boot({ scripts: SCRIPTS }).window;
  assert.equal(fresh.BUET_CATALOG.active(), "L1T1");
  assert.equal(fresh.Study.term(), "L1T1");
  const returning = start({ bsd_active_sem_v1: "L1T2" });
  assert.equal(returning.BUET_CATALOG.active(), "L1T2");
  assert.equal(returning.Study.term(), "L1T2");
});

test("catalog has the five L2T2 theory courses, 37 sections, each matching a handbook chapter", () => {
  const w = start();
  const courses = w.BUET_STUDY.L2T2;
  assert.deepEqual([...courses.map(c => c.code)], ["EEE 205", "EEE 207", "EEE 209", "MATH 357", "ME 267"]);
  assert.equal(courses.reduce((n, c) => n + c.topics.length, 0), 37);
  for (const c of courses) {
    const chapters = w.BUET_HANDBOOKS.L2T2[c.code].chapters;
    for (const t of c.topics) {
      assert.match(t.section, /^\d+\.\d+$/);
      assert.ok(t.goal && t.title && Array.isArray(t.reading), c.code + " " + t.section);
      assert.ok(chapters.some(ch => ch.index === Number(t.section.split(".")[0])), c.code + " " + t.section + " chapter");
    }
  }
  assert.equal(w.Study.counts().total, 37);
});

test("progress saves, clears and rejects unknown sections or statuses", () => {
  const w = start();
  assert.ok(w.Study.setProgress("EEE 207", "1.2", "review"));
  assert.equal(w.Study.statusOf("EEE 207", "1.2"), "review");
  assert.equal(w.Study.setProgress("EEE 207", "9.9", "ready"), false);
  assert.equal(w.Study.setProgress("EEE 207", "1.2", "done"), false);
  const saved = JSON.parse(w.localStorage.getItem("bsd_study_v1"));
  assert.equal(saved.progress["L2T2/EEE 207/1.2"], "review");
  assert.ok(w.Study.setProgress("EEE 207", "1.2", ""));
  assert.equal(w.Study.statusOf("EEE 207", "1.2"), "");
  assert.equal(w.Study.counts().open, 37);
});

test("backup round trip normalizes bad input", () => {
  const w = start();
  w.Study.setProgress("ME 267", "4.2", "ready");
  const backup = w.Study.getBackup();
  const other = start();
  assert.ok(other.Study.restoreBackup({ ...backup, progress: { ...backup.progress, "x": "nope" } }));
  assert.equal(other.Study.statusOf("ME 267", "4.2"), "ready");
  assert.deepEqual([...Object.keys(other.Study.getBackup().progress)], ["L2T2/ME 267/4.2"]);
  assert.ok(other.Study.restoreBackup(null));
  assert.equal(other.Study.counts().ready, 0);
});

test("session write and reload", () => {
  const w = start();
  assert.ok(w.Study.saveSession("EEE 205", "1.1", "guided", [
    { role: "user", content: "Hello" },
    { role: "assistant", content: "Hi there" },
  ]));
  const s = w.Study.getSession("EEE 205", "1.1");
  assert.equal(s.mode, "guided");
  assert.equal(s.messages.length, 2);
  assert.equal(s.messages[0].content, "Hello");
  assert.equal(s.messages[1].content, "Hi there");
  const w2 = start({ bsd_study_sessions_v1: w.localStorage.getItem("bsd_study_sessions_v1") });
  const s2 = w2.Study.getSession("EEE 205", "1.1");
  assert.equal(s2.mode, "guided");
  assert.equal(s2.messages.length, 2);
});

test("independent sections do not interfere", () => {
  const w = start();
  assert.ok(w.Study.saveSession("EEE 205", "1.1", "guided", [{ role: "user", content: "A" }]));
  assert.ok(w.Study.saveSession("EEE 207", "1.2", "practice", [{ role: "user", content: "B" }]));
  assert.equal(w.Study.getSession("EEE 205", "1.1").messages[0].content, "A");
  assert.equal(w.Study.getSession("EEE 207", "1.2").messages[0].content, "B");
});

test("repeat save replaces last session for same section", () => {
  const w = start();
  w.Study.saveSession("EEE 205", "1.1", "guided", [{ role: "user", content: "First" }]);
  w.Study.saveSession("EEE 205", "1.1", "practice", [{ role: "user", content: "Second" }]);
  const s = w.Study.getSession("EEE 205", "1.1");
  assert.equal(s.mode, "practice");
  assert.equal(s.messages[0].content, "Second");
});

test("session caps keep 40 messages and the 10 most recently saved topics", () => {
  const w = start();
  const topics = w.BUET_STUDY.L2T2.flatMap(c => c.topics.map(t => [c.code, t.section]));
  const say = content => [{ role: "user", content }];
  for (const topic of topics.slice(0, 10)) assert.ok(w.Study.saveSession(...topic, "guided", say("Initial")));
  const messages = Array.from({ length: 50 }, (_, i) => ({ role: "user", content: "M" + i }));
  assert.ok(w.Study.saveSession(...topics[0], "practice", messages));
  assert.ok(w.Study.saveSession(...topics[10], "practice", say("New")));
  const saved = w.localStorage.getItem("bsd_study_sessions_v1");
  assert.equal(Object.keys(JSON.parse(saved)).length, 10);
  const restarted = start({ bsd_study_sessions_v1: saved });
  assert.equal(restarted.Study.getSession(...topics[1]), null);
  const kept = restarted.Study.getSession(...topics[0]).messages;
  assert.equal(kept.length, 40);
  assert.equal(kept[0].content, "M10");
  assert.equal(kept.at(-1).content, "M49");
  assert.equal(w.Study.saveSession("EEE 999", "1.1", "guided", say("Ignore")), false);
});

test("session load applies caps to oversized storage and preserves Unicode", () => {
  const topics = start().BUET_STUDY.L2T2.flatMap(c => c.topics.map(t => [c.code, t.section])).slice(0, 11);
  const messages = Array.from({ length: 42 }, (_, i) => ({ role: "user", content: "M" + i }));
  messages.at(-1).content = "é".repeat(4097);
  const raw = Object.fromEntries(topics.map(([course, section]) => ["L2T2/" + course + "/" + section, { mode: "guided", messages }]));
  const w = start({ bsd_study_sessions_v1: JSON.stringify(raw) });
  assert.equal(w.Study.getSession(...topics[0]), null);
  const loaded = w.Study.getSession(...topics[10]).messages;
  assert.equal(loaded.length, 40);
  assert.equal(loaded[0].content, "M2");
  assert.equal(loaded.at(-1).content, "é".repeat(4096));
  assert.equal(start({ bsd_study_sessions_v1: "bad JSON" }).Study.getSession(...topics[10]), null);
});

test("malformed records do not crash load", () => {
  const bad = JSON.stringify({
    "L2T2/EEE 205/1.1": { mode: "guided", messages: [{ role: "user", content: "ok" }] },
    "L2T2/EEE 999/1.1": { mode: "guided", messages: [{ role: "user", content: "bad course" }] },
    "L2T2/EEE 207/1.2": null,
    "L2T2/MATH 357/1.2": { mode: "unknown", messages: [] },
    "L2T2/ME 267/4.2": { mode: "practice", messages: [{ role: "invalid", content: "x" }] },
  });
  const w = start({ bsd_study_sessions_v1: bad });
  assert.ok(w.Study.getSession("EEE 205", "1.1"));
  assert.equal(w.Study.getSession("EEE 999", "1.1"), null);
  assert.equal(w.Study.getSession("EEE 207", "1.2"), null);
  assert.equal(w.Study.getSession("MATH 357", "1.2"), null);
  assert.equal(w.Study.getSession("ME 267", "4.2"), null);
});

test("no JSON export includes sessions", () => {
  let exported = "";
  const w = boot({ scripts: SCRIPTS, globals: { Blob: class { constructor(parts) { exported = parts[0]; } } } }).window;
  w.Study.saveSession("EEE 205", "1.1", "guided", [{ role: "user", content: "Secret" }]);
  w.__BSD_TEST__.exportData();
  assert.ok(!exported.includes("Secret"));
  assert.ok(!exported.includes("bsd_study_sessions_v1"));
});

test("notes append, dedupe, cap at 12 and keep links pointing backwards", () => {
  const w = start();
  assert.ok(w.Study.addNotes("EEE 205", "2.2", [{ text: "Ef lags Vt in a motor", from: [] }, { text: "Overexcited means leading pf", from: [0] }], ["why Ef sin d is constant"]));
  let n = w.Study.getNotes("EEE 205", "2.2");
  assert.equal(n.claims.length, 2);
  assert.equal(n.claims[1].from[0], 0);
  w.Study.addNotes("EEE 205", "2.2", Array.from({ length: 12 }, (_, i) => ({ text: i === 0 ? "ef LAGS vt in a motor" : "claim " + i, from: i ? [i - 1] : [] })), []);
  n = w.Study.getNotes("EEE 205", "2.2");
  assert.equal(n.claims.length, 12);
  assert.equal(n.claims[0].text, "Overexcited means leading pf");
  assert.ok(n.claims.every((c, i) => c.from.every(f => f >= 0 && f < i)));
  assert.equal(n.confusions.length, 0);
  assert.equal(w.Study.addNotes("EEE 999", "1.1", ["x"], []), false);
});

test("known text lists newest claims first and stays under 1500 chars", () => {
  const w = start();
  w.Study.addNotes("MATH 357", "1.1", Array.from({ length: 12 }, (_, i) => "claim " + i + " " + "x".repeat(180)), ["unclear"]);
  const known = w.Study.knownText("MATH 357", "1.1");
  assert.ok(known.startsWith("- claim 11"));
  assert.ok(known.length <= 1500);
  assert.equal(w.Study.knownText("MATH 357", "2.1"), "");
});

test("reviewed claims keep links only between unchanged lines", () => {
  const w = start();
  const drafted = [{ text: "a", from: [] }, { text: "b", from: [0] }, { text: "c", from: [1] }];
  const out = JSON.parse(JSON.stringify(w.Study.reviewedClaims(drafted, ["a", "b edited", "c"])));
  assert.deepEqual(out, [{ text: "a", from: [] }, { text: "b edited", from: [] }, { text: "c", from: [] }]);
  const kept = JSON.parse(JSON.stringify(w.Study.reviewedClaims(drafted, ["a", "b", "new"])));
  assert.deepEqual(kept[1].from, [0]);
});

test("notes ride in the Study backup; older backups keep current notes", () => {
  const w = start();
  w.Study.addNotes("ME 267", "1.1", ["first law for a control volume"], []);
  const backup = JSON.parse(JSON.stringify(w.Study.getBackup()));
  assert.equal(backup.notes["L2T2/ME 267/1.1"].claims[0].text, "first law for a control volume");
  const other = start();
  other.Study.addNotes("EEE 209", "1.1", ["gradient points uphill"], []);
  assert.ok(other.Study.restoreBackup({ progress: {}, root: "" }));
  assert.equal(other.Study.getNotes("EEE 209", "1.1").claims.length, 1);
  assert.ok(other.Study.restoreBackup(backup));
  assert.equal(other.Study.getNotes("EEE 209", "1.1").claims.length, 0);
  assert.equal(other.Study.getNotes("ME 267", "1.1").claims.length, 1);
});

test("prerequisite links resolve, point backwards in study order and have no cycles", () => {
  const w = start();
  const courses = w.BUET_STUDY.L2T2;
  let links = 0;
  for (const c of courses) for (const t of c.topics) {
    for (const ref of w.Study.prereqs(c.code, t.section)) {
      links++;
      if (ref.code === c.code) assert.ok(Number(ref.section.replace(".", "")) < Number(t.section.replace(".", "")), c.code + " " + t.section + " <- " + ref.section);
    }
    assert.equal(w.Study.prereqs(c.code, t.section).length, (t.needs || []).length, "unresolved need in " + c.code + " " + t.section);
  }
  assert.equal(links, 37);
  assert.equal(JSON.stringify(w.Study.prereqs("EEE 205", "1.1")), JSON.stringify([{ code: "EEE 209", section: "3.1" }]));
});

test("known text adds prerequisite claims after the section's own notes", () => {
  const w = start();
  w.Study.addNotes("EEE 209", "3.1", ["inductance is flux linkage per ampere"], []);
  w.Study.addNotes("EEE 205", "1.1", ["coenergy gives torque at fixed current"], []);
  const known = w.Study.knownText("EEE 205", "1.1");
  assert.ok(known.indexOf("coenergy") < known.indexOf("From prerequisite EEE 209 3.1"));
  assert.ok(known.includes("- inductance is flux linkage per ampere"));
  assert.ok(w.Study.knownText("EEE 205", "2.1").includes("coenergy"));
  assert.equal(w.Study.knownText("EEE 205", "5.1"), "");
});

test("map layout puts each chapter in its own column and keeps same-course edges only", () => {
  const w = start();
  const course = w.BUET_STUDY.L2T2.find(c => c.code === "EEE 207");
  const map = w.Study.mapLayout(course);
  assert.equal(map.nodes.length, 8);
  assert.equal(new Set(map.nodes.map(n => n.x)).size, 3);
  assert.equal(map.edges.length, 10);
  const ee205 = w.Study.mapLayout(w.BUET_STUDY.L2T2[0]);
  assert.equal(ee205.edges.length, 4);
});

test("map edges leave the right edge, enter the left edge and never cross a box", () => {
  const w = start();
  const sample = d => {
    // Walk the path's straight runs (M/L/Q end points) and curves' end points densely enough for boxes 46px tall.
    const nums = d.match(/-?\d+(\.\d+)?/g).map(Number), pts = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i], nums[i + 1]]);
    const out = [];
    for (let i = 1; i < pts.length; i++) for (let k = 0; k <= 20; k++) {
      out.push([pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * k / 20, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * k / 20]);
    }
    return out;
  };
  let checked = 0;
  for (const courses of Object.values(w.BUET_STUDY)) for (const course of courses) {
    const map = w.Study.mapLayout(course);
    for (const e of map.edges) {
      checked++;
      const sameCol = e.from.x === e.to.x;
      const start0 = e.d.match(/^M(-?[\d.]+) (-?[\d.]+)/).slice(1).map(Number);
      if (!sameCol) assert.equal(start0[0], e.from.x + 150, course.code + " " + e.from.topic.section + " starts on the right edge");
      for (const [x, y] of sample(e.d)) for (const n of map.nodes) {
        const inside = x > n.x + 1 && x < n.x + 149 && y > n.y + 1 && y < n.y + 45;
        assert.ok(!inside, course.code + " " + e.from.topic.section + "->" + e.to.topic.section + " crosses " + n.topic.section);
      }
    }
  }
  assert.ok(checked > 20);
});

test("earlier terms have routes: L-1 T-1, L-1 T-2 and L-2 T-1 theory courses, sections unique, needs resolvable", () => {
  const w = start();
  assert.deepEqual([...w.Study.terms()], ["L1T1", "L1T2", "L2T1", "L2T2"]);
  const expect = {
    L1T1: ["CSE 109", "EEE 101", "MATH 157", "MATH 159", "PHY 121"],
    L1T2: ["EEE 105", "PHY 165", "CHEM 101", "MATH 257", "HUM 277"],
    L2T1: ["EEE 201", "EEE 203", "EEE 211", "MATH 259", "HUM 135"],
  };
  const seen = new Set();
  for (const [term, codes] of Object.entries(expect)) {
    const courses = w.BUET_STUDY[term];
    assert.deepEqual([...courses.map(c => c.code)], codes, term);
    for (const c of courses) {
      assert.ok(!seen.has(c.code), c.code + " appears in one term only");
      seen.add(c.code);
      assert.equal(w.Study.termOf(c.code), term);
      const sections = c.topics.map(t => t.section);
      assert.equal(new Set(sections).size, sections.length, c.code + " sections unique");
      for (const t of c.topics) {
        assert.match(t.section, /^\d+\.\d+$/);
        assert.ok(t.goal && t.title && t.heading && Array.isArray(t.reading), c.code + " " + t.section);
        for (const ref of t.needs || []) assert.ok(sections.includes(ref), c.code + " " + t.section + " needs " + ref);
      }
      assert.equal(w.Study.prereqs(c.code, c.topics[0].section).length, (c.topics[0].needs || []).length);
    }
  }
});

test("progress, notes and folders are kept per term; L-2 T-2 keys are unchanged", () => {
  const w = start({ bsd_study_v1: JSON.stringify({ progress: {}, root: "C:\\BUET (1234567)\\L2-T2 (1234567)" }) });
  assert.equal(w.Study.term(), "L2T2");
  assert.ok(w.Study.setProgress("EEE 101", "3.1", "ready"));
  assert.ok(w.Study.setProgress("EEE 205", "1.1", "review"));
  const saved = JSON.parse(w.localStorage.getItem("bsd_study_v1"));
  assert.deepEqual(Object.keys(saved.progress).sort(), ["L1T1/EEE 101/3.1", "L2T2/EEE 205/1.1"]);
  assert.equal(w.Study.counts().total, 37);
  // Other terms' folders follow the L-2 T-2 folder until one is saved for them.
  assert.equal(w.Study.rootFor("L1T1"), "C:\\BUET (1234567)\\L1-T1 (1234567)");
  assert.ok(w.Study.setTerm("L2T1"));
  assert.equal(w.Study.term(), "L2T1");
  assert.equal(w.Study.counts().total, w.BUET_STUDY.L2T1.reduce((n, c) => n + c.topics.length, 0));
  assert.ok(w.Study.setRoot("D:\\Other 2-1"));
  assert.equal(w.Study.root(), "D:\\Other 2-1");
  assert.equal(w.Study.rootFor("L2T2"), "C:\\BUET (1234567)\\L2-T2 (1234567)");
  assert.equal(w.Study.setTerm("L4T2"), false);
  assert.ok(w.Study.addNotes("MATH 259", "5.1", ["Similar matrices share eigenvalues"], []));
  const other = start();
  assert.ok(other.Study.restoreBackup(w.Study.getBackup()));
  assert.equal(other.Study.statusOf("EEE 101", "3.1"), "ready");
  assert.equal(other.Study.rootFor("L2T1"), "D:\\Other 2-1");
  assert.equal(other.Study.getNotes("MATH 259", "5.1").claims[0].text, "Similar matrices share eigenvalues");
  assert.equal(other.Study.topicTitle("EEE 203", "2.4"), "EEE 203 2.4 Torque-speed characteristics and NEMA classes");
});

test("headings match the handbook text, skip contents pages; reading files match by number", () => {
  const w = start();
  const find = (code, section) => w.BUET_STUDY[w.Study.termOf(code)].find(c => c.code === code).topics.find(t => t.section === section);
  const pattern = w.Study.headingPattern(find("EEE 101", "4.1"));
  assert.ok(pattern.test("Chapter 4 Inductance, Capacitance 4.1 Principles A capacitor stores"));
  assert.ok(!pattern.test("4.12 Principles"));
  assert.ok(w.Study.headingPattern(find("MATH 259", "10.11")).test("10.11 Computed Tomography"));
  assert.ok(w.Study.headingPattern(find("EEE 205", "2.2")).test("2.2 Synchronous motors"));
  assert.ok(w.Study.isContentsPage("Contents 1 Basic Concepts 1.1 Principles . . . . . . . 1"));
  assert.ok(!w.Study.isContentsPage("1.1 Principles Charge q is measured in coulombs."));
  const files = ["1. Diode- Sedra, Smith.pdf", "1. Diode Solution- Sedra, Smith.pdf", "10. MOSFET 2- Boylestead.pdf", "00. EEE 101 Reading Guide.pdf", "07. Fields.pdf"];
  assert.deepEqual([...w.Study.readingFor(files, 1)], ["1. Diode- Sedra, Smith.pdf", "1. Diode Solution- Sedra, Smith.pdf"]);
  assert.deepEqual([...w.Study.readingFor(files, 0)], ["00. EEE 101 Reading Guide.pdf"]);
  assert.deepEqual([...w.Study.readingFor(files, 7)], ["07. Fields.pdf"]);
  assert.deepEqual([...w.Study.readingFor(null, 7)], []);
});
