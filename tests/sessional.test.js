// Sessional (lab) work and attendance: storage, summaries, and the app.js wiring
// that turns lab work into slot events/marks for Today and course totals.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const plain = value => JSON.parse(JSON.stringify(value));

test("attendance upserts per date, summary counts late as attended, null removes", () => {
  const { window, localStorage } = boot();
  const S = window.Sessional;
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-01", "present"));
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-02", "late"));
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-03", "absent"));
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-03", "present"), "same date overwrites");
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-04", "absent"));
  assert.equal(S.attendanceFor("L2T2", "EEE 207").length, 4);
  let sum = S.attendanceSummary("L2T2", "EEE 207");
  assert.equal(sum.held, 4);
  assert.equal(sum.attended, 3);
  assert.equal(sum.pct, 75);
  assert.equal(sum.marks, 7);
  assert.equal(sum.canMiss, 1, "3/5 is still 60%");
  assert.ok(S.setAttendance("L2T2", "EEE 207", "2026-12-04", null));
  sum = S.attendanceSummary("L2T2", "EEE 207");
  assert.equal(sum.pct, 100);
  assert.equal(sum.level, "ok");
  assert.equal(S.attendanceSummary("L3T1", "EEE 207").level, "none", "other semesters untouched");
  assert.ok(localStorage.getItem(S.storageKey).includes("2026-12-03"));
});

test("attendance rejects bad dates and statuses", () => {
  const S = boot().window.Sessional;
  assert.equal(S.setAttendance("L2T2", "EEE 207", "2026-02-30", "present"), false);
  assert.equal(S.setAttendance("L2T2", "EEE 207", "2026-12-01", "skipped"), false);
  assert.equal(S.attendanceFor("L2T2", "EEE 207").length, 0);
});

test("excused classes leave the count up to the limit, then count as absences", () => {
  const S = boot().window.Sessional;
  S.setAttendance("L2T2", "EEE 208", "2026-11-01", "present");
  for (let d = 2; d <= 6; d++) S.setAttendance("L2T2", "EEE 208", "2026-11-0" + d, "excused");
  const sum = S.attendanceSummary("L2T2", "EEE 208");
  assert.equal(sum.excused, 3);
  assert.equal(sum.absent, 2);
  assert.equal(sum.held, 3);
  assert.equal(sum.level, "risk");
  assert.equal(sum.marks, 0);
});

test("attendance bands match the guessed table", () => {
  const S = boot().window.Sessional;
  assert.deepEqual([95, 90, 89.9, 85, 62, 60, 59.9].map(S.bandMarks), [10, 10, 9, 9, 4, 4, 0]);
});

test("lab work add, numbered default titles, score validation, remove", () => {
  const S = boot().window.Sessional;
  const a = S.addWork({ sem: "L2T2", course: "EEE 208", kind: "report", date: "2026-12-12" });
  const b = S.addWork({ sem: "L2T2", course: "EEE 208", kind: "report" });
  const v = S.addWork({ sem: "L2T2", course: "EEE 208", kind: "viva", title: "  Final viva " });
  assert.equal(a.title, "Report 1");
  assert.equal(b.title, "Report 2");
  assert.equal(v.title, "Final viva");
  assert.equal(S.addWork({ sem: "L2T2", course: "EEE 208", kind: "essay" }), null);
  assert.equal(S.addWork({ sem: "L2T2", course: "EEE 208", kind: "quiz", date: "12/12/2026" }), null);

  assert.equal(S.updateWork(a.id, { earned: 12, total: 10 }), null, "earned above total");
  assert.equal(S.updateWork(a.id, { earned: 8, total: null }), null, "total required with a score");
  assert.equal(S.updateWork(a.id, { earned: 8, total: 10, done: true }).done, true);
  assert.deepEqual(plain(S.workSummary("L2T2", "EEE 208")), { count: 3, done: 1, earned: 8, total: 10 });
  assert.deepEqual([...S.doneKeys("L2T2")], ["EEE 208::sess::" + a.id]);

  assert.equal(S.removeWork(b.id).id, b.id);
  assert.equal(S.workFor("L2T2", "EEE 208").length, 2);
});

test("stored data survives a reload and invalid records are dropped", () => {
  const first = boot();
  first.window.Sessional.setAttendance("L2T2", "ME 268", "2026-12-01", "present");
  const item = first.window.Sessional.addWork({ sem: "L2T2", course: "ME 268", kind: "quiz" });
  const raw = JSON.parse(first.localStorage.getItem("bsd_sessional_v1"));
  raw.work.push({ id: "x", sem: "L2T2", course: "ME 268", kind: "quiz", title: "Bad", date: "", earned: 5, total: 2 });
  raw.attendance.push({ id: "y", sem: "L2T2", course: "ME 268", date: "2026-12-01", status: "absent" });
  const second = boot({ storage: { bsd_sessional_v1: JSON.stringify(raw) } }).window.Sessional;
  assert.deepEqual(plain(second.workFor("L2T2", "ME 268").map(x => x.id)), [item.id]);
  assert.deepEqual(plain(second.attendanceFor("L2T2", "ME 268")).map(x => x.status), ["present"], "duplicate date dropped");
});

test("app wiring: sessional only for lab courses; lab work dates and scores become slot records", () => {
  const { window } = boot();
  const T = window.__BSD_TEST__;
  const S = window.Sessional;
  const courses = T.SEMESTERS.L2T2.courses;
  const hooksFor = code => {
    const course = courses.find(c => c.code === code);
    return T.sessionalHooks(course, T.courseSlotConfig(course));
  };
  assert.equal(hooksFor("EEE 208").sessional, true);
  assert.equal(hooksFor("EEE 207").sessional, false);
  const thesis = T.SEMESTERS.L4T1.courses.find(c => c.code === "EEE 400");
  assert.equal(T.sessionalHooks(thesis, T.courseSlotConfig(thesis)).sessional, false);

  const hooks = hooksFor("EEE 208");
  const item = S.addWork({ sem: "L2T2", course: "EEE 208", kind: "report", date: "2026-12-20" });
  const key = S.workKey(item);
  hooks.syncEvent(key, "EEE 208", S.eventType(item.kind), item.title, item.date, "", "");
  assert.ok(hooks.syncMark(key, "EEE 208", item.title, "9", "10", item.date));
  const state = T.getState();
  const event = state.events.find(e => e.slotKey === key);
  assert.equal(event.type, "assignment");
  assert.equal(state.marks.find(m => m.slotKey === key).earned, 9);

  hooks.syncEvent(key, "EEE 208", "assignment", item.title, "", "", "");
  hooks.syncMark(key, "EEE 208", item.title, "", "", "");
  assert.equal(T.getState().events.some(e => e.slotKey === key), false);
  assert.equal(T.getState().marks.some(m => m.slotKey === key), false);
});

test("backup restore normalizes sessional data", () => {
  const S = boot().window.Sessional;
  S.restoreBackup({ attendance: [{ id: "a", sem: "L1T1", course: "EEE 102", date: "2026-01-05", status: "present" }], work: "nope" });
  assert.equal(S.attendanceFor("L1T1", "EEE 102").length, 1);
  assert.equal(S.getBackup().work.length, 0);
});

test("a lab work score refreshes the course rollup pill", () => {
  const { window } = boot();
  const T = window.__BSD_TEST__;
  const course = T.SEMESTERS.L2T2.courses.find(c => c.code === "EEE 208");
  const pill = { textContent: "No marks yet" };
  const hooks = T.sessionalHooks(course, T.courseSlotConfig(course), pill);
  const item = window.Sessional.addWork({ sem: "L2T2", course: "EEE 208", kind: "quiz", date: "2026-12-20" });
  const key = window.Sessional.workKey(item);
  assert.equal(hooks.syncMark(key, "EEE 208", item.title, "8", "10", item.date), true);
  assert.equal(pill.textContent, "8 / 10 (80.0%)");
  assert.equal(hooks.syncMark(key, "EEE 208", item.title, "12", "10", item.date), false, "invalid score leaves the pill");
  assert.equal(pill.textContent, "8 / 10 (80.0%)");
  hooks.syncMark(key, "EEE 208", item.title, "", "", "");
  assert.equal(pill.textContent, "No marks yet");
});
