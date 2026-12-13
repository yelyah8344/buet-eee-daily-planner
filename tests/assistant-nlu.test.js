// Typo-tolerant offline reader (assistant-nlu.js): loose wording -> planner actions.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["assistant-nlu.js"] });
const N = window.AssistantNLU;
const plain = value => JSON.parse(JSON.stringify(value));

// Friday 2026-12-11, noon.
const courses = [
  { code: "EEE 205", name: "Energy Conversion II", ctCount: 4, labCount: 0 },
  { code: "EEE 206", name: "Energy Conversion II Laboratory", ctCount: 0, labCount: 2 },
  { code: "EEE 207", name: "Electronic Circuits II", ctCount: 4, labCount: 0 },
  { code: "EEE 209", name: "Engineering Electromagnetics", ctCount: 4, labCount: 0 },
  { code: "MATH 357", name: "Probability and Statistics", ctCount: 4, labCount: 0 },
];
const ctx = {
  courses, today: "2026-12-11", now: "12:00",
  classes: [
    { course: "EEE 205", date: "2026-12-13", start: "09:00", end: "09:50", room: "ECE 101" },
    { course: "EEE 209", date: "2026-12-13", start: "10:00", end: "10:50" },
  ],
  deadlines: [{ course: "EEE 207", title: "Problem Set 3", date: "2026-12-14" }],
};
const read = text => plain(N.understand(text, ctx));
const one = text => {
  const result = read(text);
  assert.ok(result?.actions?.length === 1, text + " => " + JSON.stringify(result));
  return result.actions[0];
};

test("typos snap to known words, shorthand expands", () => {
  assert.equal(N.correctWord("recrod"), "record");
  assert.equal(N.correctWord("assignmnt"), "assignment");
  assert.equal(N.correctWord("tmrw"), "tomorrow");
  assert.equal(N.correctWord("cancle"), "cancel");
  assert.equal(N.correctWord("problem"), "problem", "real words stay");
});

test("marks in loose word order", () => {
  const want = { type: "record_mark", course: "EEE 205", earned: 17, slotKind: "ct", slotNumber: 1, total: 20 };
  for (const text of ["i got 17 out of 20 in eee205 ct1", "eee 205 ct-1: 17/20", "recrod 17/20 for EEE 205 CT 1",
    "17 of 20 in first ct of energy conversion 2"]) assert.deepEqual(one(text), want, text);
  assert.deepEqual(one("eee 207 ct 3 marks 18"), { type: "record_mark", course: "EEE 207", earned: 18, slotKind: "ct", slotNumber: 3 });
  assert.equal(one("probabilty ct 1 18/20").course, "MATH 357");
  assert.equal(one("16/20 in lab test 1 of energy conversion lab").course, "EEE 206");
});

test("new classes with guessed BUET hours and default length", () => {
  assert.deepEqual(one("add extra clas for eee 205 tmrw 10-10:50"), { type: "add_class", course: "EEE 205",
    date: "2026-12-12", recurring: false, weekday: -1, start: "10:00", end: "10:50" });
  assert.deepEqual(one("electromagnetics class every monday 2-3pm in ECE 205"), { type: "add_class", course: "EEE 209",
    recurring: true, weekday: 1, start: "14:00", end: "15:00", room: "ECE 205" });
  const result = read("add a class for 205 on sunday at 11");
  assert.equal(result.actions[0].end, "11:50");
  assert.match(result.notes[0], /assumed/);
});

test("cancel and move use the next matching class", () => {
  assert.deepEqual(one("cancle eee205 class"), { type: "cancel_class", course: "EEE 205", originalDate: "2026-12-13", originalStart: "09:00" });
  assert.deepEqual(one("my eee 205 class on sunday is cancelled").originalDate, "2026-12-13");
  assert.deepEqual(one("move eee 205 class to monday at 3pm"), { type: "move_class", course: "EEE 205",
    originalDate: "2026-12-13", originalStart: "09:00", date: "2026-12-14", start: "15:00", end: "15:50" });
  assert.deepEqual(one("reschedule sunday's 209 class to 2-3pm"), { type: "move_class", course: "EEE 209",
    originalDate: "2026-12-13", originalStart: "10:00", date: "2026-12-13", start: "14:00", end: "15:00" });
});

test("assignments and test dates", () => {
  assert.deepEqual(one("assignmnt for eee 207 problem set 4 due friday"),
    { type: "add_assignment", course: "EEE 207", title: "problem set 4", date: "2026-12-18" });
  assert.deepEqual(one("eee 207 homework due 20 dec"), { type: "add_assignment", course: "EEE 207", title: "Homework", date: "2026-12-20" });
  assert.equal(one('add an assignment "Lab Report; draft" for eee 205 due 2026-12-20').title, "Lab Report; draft");
  assert.deepEqual(one("eee 209 ct 2 on next tuesday"),
    { type: "schedule_assessment", course: "EEE 209", date: "2026-12-15", slotKind: "ct", slotNumber: 2 });
});

test("several changes in one message", () => {
  const result = read("add eee 205 class tomorrow 10 to 10:50 and record 17/20 for eee 207 ct 1");
  assert.deepEqual(result.actions.map(a => a.type), ["add_class", "record_mark"]);
});

test("questions are answered from planner data", () => {
  assert.match(read("when is my next clas").answer, /EEE 205 09:00/);
  assert.match(read("whats due this week").answer, /Problem Set 3/);
  assert.match(read("what classes do i have on sunday").answer, /EEE 209/);
  assert.match(read("hello").answer, /offline/);
});

test("missing details become one question, unknown courses are named", () => {
  assert.match(read("add class for eee 205").ask, /What time/);
  assert.match(read("got 17/20 in ct 1").ask, /Which course/);
  assert.match(read("record 17/20 for eee 305 ct 1").ask, /EEE 305 isn.t one of/);
});

test("offline send end to end: follow-up answers, apply, undo", () => {
  const h = boot({ storage: { bsd_active_sem_v1: "L2T2" } });
  const P = h.window.AssistantParser;
  const key = "k";
  const current = h.snapshot();
  const ask = P.readOffline("got 17/20 in ct 1", key, current);
  assert.match(ask.ask, /Which course/);
  const done = P.readOffline("eee 207", key, current);
  assert.deepEqual(plain(done.actions), [{ type: "record_mark", course: "EEE 207", earned: 17, slotKind: "ct", slotNumber: 1, total: 20 }]);
  const update = h.apply(current.sem, done.actions);
  assert.deepEqual(plain(update.receipt), ["Recorded mark · EEE 207 · CT 1 · 17/20"]);
  update.undo();
  assert.equal(h.snapshot().marks.length, 0);
  assert.deepEqual(plain(P.readOffline("Record 17 out of 20 for EEE 205 CT 1", key, current).actions)[0].course, "EEE 205",
    "strict formats still work");
});
