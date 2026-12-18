"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const scripts = ["bsd-store.js", "planner-tools.js", "planner-dashboard.js"];
const plain = value => JSON.parse(JSON.stringify(value));

test("dashboard work merges linked records and retains undated unfinished items", () => {
  const { window } = boot({ scripts });
  const assignments = [
    { id: "a", course: "EEE 205", title: "Problem set", date: "2026-12-20", done: false },
    { id: "b", course: "EEE 205", title: "Reading submission", date: "", done: false },
    { id: "c", course: "EEE 205", title: "Submitted worksheet", date: "2026-12-12", done: true },
  ];
  const reports = [
    { id: "r", course: "EEE 206", title: "Lab report", date: "2026-12-10", done: false },
    { id: "s", course: "EEE 206", title: "Submitted report", date: "2026-12-11", done: true },
  ];
  const pending = [
    { id: "e1", type: "assignment", slotKey: "EEE 205::asgn::a", course: "EEE 205", title: "Problem set", date: "2026-12-20", time: "10:00" },
    { id: "e2", type: "assignment", slotKey: "EEE 205::asgn::c", course: "EEE 205", title: "Submitted worksheet", date: "2026-12-12" },
    { id: "e3", type: "assignment", slotKey: "EEE 206::sess::r", course: "EEE 206", title: "Lab report", date: "2026-12-10" },
    { id: "e4", type: "assignment", slotKey: "EEE 206::sess::s", course: "EEE 206", title: "Submitted report", date: "2026-12-11" },
    { id: "ct", type: "ct", course: "EEE 205", title: "CT 2", date: "2026-12-21" },
  ];
  const items = plain(window.PlannerDashboard.workItems({ assignments }, pending, reports));
  assert.deepEqual(items.map(item => [item.title, item.kind]), [
    ["Lab report", "Lab report"], ["Problem set", "Assignment"], ["Reading submission", "Assignment"],
  ]);
  assert.equal(items[1].time, "10:00");
});

test("dashboard course progress distinguishes done, review, and unavailable topics", () => {
  const { window } = boot({ scripts });
  const courses = [{ code: "EEE 205", name: "Energy Conversion II" }, { code: "EEE 206", name: "Energy Conversion II Lab" }];
  const marks = [{ course: "EEE 205" }, { course: "EEE 205" }];
  const outline = [{ code: "EEE 205", topics: [{ section: "1.1" }, { section: "1.2" }, { section: "1.3" }] }];
  const progress = window.PlannerDashboard.courseProgress({ sem: "L2T2", courses, marks }, outline,
    (_, section) => ({ "1.1": "ready", "1.2": "review" })[section]);
  assert.deepEqual(plain(progress.map(item => [item.code, item.topics, item.done, item.review, item.marks])),
    [["EEE 205", 3, 1, 1, 2], ["EEE 206", 0, 0, 0, 0]]);
});

test("planner backups retain saved study plans without including them in Assistant context", () => {
  const plan = { sem: "L2T2", course: "EEE 205", event: "exam", files: ["one", "two"],
    days: 3, minutes: 30, done: [1] };
  const { window } = boot({ scripts, storage: { bsd_planner_tools_v1: JSON.stringify({ plans: [plan] }) } });
  assert.deepEqual(plain(window.PlannerTools.getBackup().plans), [plan]);
  const snapshot = { sem: "L2T2", routine: [], assignments: [], events: [] };
  assert.equal(Object.hasOwn(window.PlannerTools.assistantContext(snapshot), "studyPlans"), false);
});
