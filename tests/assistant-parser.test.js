// Offline command parser in assistant.js (window.AssistantParser).
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot();
const P = window.AssistantParser;
const T = window.PlannerTools;
const today = T.dateString(new Date());
const tomorrow = T.shiftDate(today, 1);
const plain = value => JSON.parse(JSON.stringify(value)); // vm objects -> this realm

test("to24hTime", () => {
  assert.equal(P.to24hTime("10:00"), "10:00");
  assert.equal(P.to24hTime("9:05"), "09:05");
  assert.equal(P.to24hTime("2pm"), "14:00");
  assert.equal(P.to24hTime("2:30 p.m."), "14:30");
  assert.equal(P.to24hTime("12am"), "00:00");
  assert.equal(P.to24hTime("12pm"), "12:00");
  assert.equal(P.to24hTime("10"), null, "bare hour without am/pm is ambiguous");
  assert.equal(P.to24hTime("13pm"), null);
  assert.equal(P.to24hTime("24:00"), null);
  assert.equal(P.to24hTime(""), null);
});

test("record a CT mark, all phrasings", () => {
  const want = { type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 16, total: 20 };
  for (const text of [
    "record 16/20 for EEE 207 CT 1",
    "Record 16 out of 20 for EEE 207 CT 1.",
    "record 16/20 for CT 1 in EEE 207",
    "set EEE 207 CT 1 mark to 16/20",
    "I got 16/20 in EEE 207 CT #1",
    "please log my 16 / 20 for EEE 207 class test 1",
  ]) assert.deepEqual(plain(P.explicitEdits(text)), [want], text);
});

test("lab test mark, decimal score, missing total", () => {
  assert.deepEqual(plain(P.explicitEdits("record 8.5 for EEE 206 lab test 2")),
    [{ type: "record_mark", course: "EEE 206", slotKind: "lab", slotNumber: 2, earned: 8.5 }]);
});

test("free-title mark", () => {
  assert.deepEqual(plain(P.explicitEdits("record 9/10 for EEE 205 quiz 2")),
    [{ type: "record_mark", course: "EEE 205", title: "quiz 2", earned: 9, total: 10 }]);
  assert.equal(P.explicitEdits("record 9/10 for quiz 2"), null, "no course code");
});

test("add classes: one-off, recurring, next weekday", () => {
  assert.deepEqual(plain(P.explicitEdits("Add EEE 205 class tomorrow from 10:00 to 10:50")), [{
    type: "add_class", course: "EEE 205", date: tomorrow, recurring: false, weekday: -1,
    start: "10:00", end: "10:50",
  }]);
  const [weekly] = plain(P.explicitEdits("add a recurring class for EEE 209 every Monday 2pm to 3pm in ECE 205"));
  assert.deepEqual(weekly, { type: "add_class", course: "EEE 209", recurring: true, weekday: 1,
    start: "14:00", end: "15:00", room: "ECE 205" });
  const [next] = plain(P.explicitEdits("schedule ME 267 on Sunday 8:00 to 8:50"));
  assert.equal(next.weekday, 0);
  assert.ok(next.date > today && next.date <= T.shiftDate(today, 7));
  assert.equal(P.explicitEdits("add EEE 205 class tomorrow from 10 to 11"), null, "ambiguous bare hours");
});

test("move and cancel a class", () => {
  assert.deepEqual(plain(P.explicitEdits("cancel EEE 205 class on 2026-12-14 at 10:00")),
    [{ type: "cancel_class", course: "EEE 205", originalDate: "2026-12-14", originalStart: "10:00" }]);
  assert.deepEqual(plain(P.explicitEdits("move my EEE 205 class today to tomorrow at 11:00 to 11:50 in ECE 101")), [{
    type: "move_class", course: "EEE 205", originalDate: today, date: tomorrow,
    start: "11:00", end: "11:50", room: "ECE 101",
  }]);
  assert.equal(P.explicitEdits("cancel EEE 205 class today to tomorrow"), null);
});

test("assignments, three phrasings, quoted titles", () => {
  const want = { type: "add_assignment", course: "EEE 205", title: "Problem Set 3", date: tomorrow };
  for (const text of [
    "Add EEE 205 assignment Problem Set 3 due tomorrow",
    "add an assignment for EEE 205 called \"Problem Set 3\" due tomorrow",
    "add assignment Problem Set 3 for EEE 205 due tomorrow",
  ]) assert.deepEqual(plain(P.explicitEdits(text)), [want], text);
});

test("batches split on ; and 'and <verb>', not inside quotes", () => {
  const actions = plain(P.explicitEdits(
    "record 16/20 for EEE 207 CT 1; add EEE 205 assignment \"Read; summarise\" due 2026-12-20 and cancel EEE 209 class today"));
  assert.deepEqual(actions.map(a => a.type), ["record_mark", "add_assignment", "cancel_class"]);
  assert.equal(actions[1].title, "Read; summarise");
  assert.equal(P.explicitEdits("record 16/20 for EEE 207 CT 1; what is due?"), null, "one bad clause fails the batch");
  assert.equal(P.explicitEdits(""), null);
});

test("unrelated text is not a command", () => {
  for (const text of ["When is my next class?", "hello", "record something", "add stuff"]) {
    assert.equal(P.explicitEdits(text), null, text);
  }
});

test("odd spacing is absorbed and the course code stays canonical", () => {
  assert.deepEqual(plain(P.explicitEdits("record  16/20  for  EEE  207  CT  1")),
    [{ type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 16, total: 20 }],
    "double spaces around the course code must not leak into it");
  assert.deepEqual(plain(P.explicitEdits("set   EEE 207   CT 1   mark to   16/20")),
    [{ type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 16, total: 20 }]);
  assert.deepEqual(plain(P.explicitEdits("cancel EEE 205 class on  2026-12-14  at  10:00")),
    [{ type: "cancel_class", course: "EEE 205", originalDate: "2026-12-14", originalStart: "10:00" }]);
  assert.deepEqual(plain(P.explicitEdits(
    "move  my  EEE 205  class today  to  tomorrow  at  11:00 to 11:50  in  ECE 101")), [{
    type: "move_class", course: "EEE 205", originalDate: today, date: tomorrow,
    start: "11:00", end: "11:50", room: "ECE 101",
  }]);
  assert.deepEqual(plain(P.explicitEdits(
    "record 16/20 for EEE 207 CT 1;   add   EEE 205 assignment   \"Read chapters 4-5\"   due   2026-12-20")), [
    { type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 16, total: 20 },
    { type: "add_assignment", course: "EEE 205", title: "Read chapters 4-5", date: "2026-12-20" },
  ]);
});

test("lowercase course codes resolve to the canonical code", () => {
  const cases = [
    ["record 16/20 for eee 207 ct 1",
      { type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 16, total: 20 }],
    ["add eee 205 class tomorrow from 10:00 to 10:50",
      { type: "add_class", course: "EEE 205", date: tomorrow, recurring: false, weekday: -1,
        start: "10:00", end: "10:50" }],
    ["cancel eee 209 class on 2026-12-14 at 10:00",
      { type: "cancel_class", course: "EEE 209", originalDate: "2026-12-14", originalStart: "10:00" }],
    ["add an assignment for eee 205 called \"Lab Report 1\" due 2026-12-20",
      { type: "add_assignment", course: "EEE 205", title: "Lab Report 1", date: "2026-12-20" }],
  ];
  for (const [text, want] of cases) assert.deepEqual(plain(P.explicitEdits(text)), [want], text);
});

test("p.m., a.m., 12pm and 12am in class commands", () => {
  assert.deepEqual(plain(P.explicitEdits("add EEE 205 class tomorrow from 12pm to 1:30pm")), [{
    type: "add_class", course: "EEE 205", date: tomorrow, recurring: false, weekday: -1,
    start: "12:00", end: "13:30",
  }]);
  const [sunday] = plain(P.explicitEdits("schedule EEE 205 on Sunday from 2 p.m. to 3:30 p.m."));
  assert.equal(sunday.weekday, 0);
  assert.equal(sunday.start, "14:00");
  assert.equal(sunday.end, "15:30");
  assert.ok(sunday.date > today && sunday.date <= T.shiftDate(today, 7));
  assert.deepEqual(plain(P.explicitEdits("add EEE 206 class on 2026-12-15 from 9 a.m. to 10:15 a.m.")), [{
    type: "add_class", course: "EEE 206", date: "2026-12-15", recurring: false, weekday: -1,
    start: "09:00", end: "10:15",
  }]);
  assert.deepEqual(plain(P.explicitEdits("add a recurring class for EEE 209 every Monday 12am to 1am")), [{
    type: "add_class", course: "EEE 209", recurring: true, weekday: 1, start: "00:00", end: "01:00",
  }]);
  assert.deepEqual(plain(P.explicitEdits("cancel EEE 205 class on 2026-12-14 at 2pm")),
    [{ type: "cancel_class", course: "EEE 205", originalDate: "2026-12-14", originalStart: "14:00" }],
    "cancel should accept the am/pm times add accepts");
});

test("phrasings that must stay null", () => {
  for (const text of [
    "record 16/20",                                // score with no course or assessment
    "record 16/20 for EEE 207 CT",                // CT with no slot number
    "move EEE 205 to tomorrow at 11:00",          // missing the word "class"
    "add EEE 205 assignment Problem Set 3",       // no due date
    "add EEE 205 class yesterday from 10:00 to 10:50", // "yesterday" is not a supported date word
    "add EEE 205 class tomorrow from 10:00 to 10:50 in ECE 101 and 205", // room must not contain "and"
  ]) assert.equal(P.explicitEdits(text), null, text);
});

test("editIntent", () => {
  assert.ok(P.editIntent("Please record 16/20 for EEE 207 CT 1"));
  assert.ok(P.editIntent("could you move my class"));
  assert.ok(P.editIntent("I got 18 in CT 2"));
  assert.ok(!P.editIntent("What is due this week?"));
  assert.ok(P.editIntent("10:00 to 10:50", true), "a follow-up answer continues an edit");
  assert.ok(!P.editIntent("never mind", true));
  assert.ok(!P.editIntent("which room?", true));
});

test("statedTimes", () => {
  assert.deepEqual([...P.statedTimes("from 9am to 10:30 then 2:15 pm, not 25:00 or 10")].sort(),
    ["09:00", "10:30", "14:15"]);
});

test("move accepts am/pm times and canonical course codes", () => {
  assert.deepEqual(plain(P.explicitEdits("move eee205 class on 2026-12-14 at 10am to 2026-12-15 at 2pm to 2:50 p.m.")), [{
    type: "move_class", course: "EEE 205", originalDate: "2026-12-14", originalStart: "10:00",
    date: "2026-12-15", start: "14:00", end: "14:50",
  }]);
  assert.equal(P.explicitEdits("move EEE 205 class on 2026-12-14 to 2026-12-15 at 13pm to 2pm"), null);
});
