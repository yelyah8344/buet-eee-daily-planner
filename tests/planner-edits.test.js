// Assistant edits end to end: parser -> PlannerActions.apply -> app.js
// applyAssistantEdits (atomic write) -> undo. Each test boots a fresh planner.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const plain = value => JSON.parse(JSON.stringify(value));

function planner() {
  const h = boot({ storage: { bsd_active_sem_v1: "L2T2" } });
  const P = h.window.AssistantParser;
  const run = text => {
    const actions = P.explicitEdits(text);
    assert.ok(actions, "parser rejected: " + text);
    return h.apply(h.snapshot().sem, actions);
  };
  const dump = () => [...h.localStorage.map].filter(([k]) => k !== "bsd_store_rev").sort().join("\n");
  return { ...h, P, run, dump, today: h.window.PlannerTools.dateString(new Date()) };
}

test("record a CT mark, update it, undo restores storage exactly", () => {
  const p = planner();
  const before = p.dump();
  const first = p.run("record 16/20 for EEE 207 CT 1");
  assert.deepEqual(plain(first.receipt), ["Recorded mark · EEE 207 · CT 1 · 16/20"]);
  const [mark] = plain(p.snapshot().marks);
  assert.equal(mark.slotKey, "EEE 207::ct::1");
  assert.equal(mark.earned, 16);
  assert.equal(mark.date, p.today);

  const second = p.run("set EEE 207 CT 1 mark to 18");
  assert.deepEqual(plain(second.receipt), ["Updated mark · EEE 207 · CT 1 · 18/20"], "total carries over");
  assert.equal(p.snapshot().marks.length, 1);

  second.undo();
  assert.equal(p.snapshot().marks[0].earned, 16);
  first.undo();
  assert.equal(p.snapshot().marks.length, 0);
  assert.equal(p.dump(), before);
});

test("invalid marks are refused and nothing is written", () => {
  const p = planner();
  const before = p.dump();
  assert.throws(() => p.run("record 21/20 for EEE 207 CT 1"), /between 0 and 20/);
  assert.throws(() => p.run("record 5/20 for EEE 207 CT 9"), /Which test slot/);
  assert.throws(() => p.run("record 5/20 for EEE 206 CT 1"), /Which test slot/, "lab course has no CTs");
  assert.throws(() => p.run("record 5/20 for CSE 101 CT 1"), /Which course/);
  assert.equal(p.dump(), before);
});

test("a batch is all-or-nothing", () => {
  const p = planner();
  const before = p.dump();
  assert.throws(() => p.run("record 16/20 for EEE 207 CT 1; record 30/20 for EEE 205 CT 2"));
  assert.equal(p.dump(), before);
  const ok = p.run("record 16/20 for EEE 207 CT 1; Add EEE 205 assignment Problem Set 3 due 2026-12-20");
  assert.equal(ok.receipt.length, 2);
  assert.equal(p.snapshot().assignments.length, 1);
  ok.undo();
  assert.equal(p.dump(), before);
});

test("assignment adds a deadline event; re-adding updates the date", () => {
  const p = planner();
  p.run("Add EEE 205 assignment Problem Set 3 due 2026-12-20");
  const r = p.run("update EEE 205 assignment problem set 3 due 2026-12-22");
  assert.match(r.receipt[0], /^Updated deadline/);
  const s = plain(p.snapshot());
  assert.equal(s.assignments.length, 1);
  assert.equal(s.assignments[0].date, "2026-12-22");
  const events = s.events.filter(e => e.type === "assignment");
  assert.equal(events.length, 1);
  assert.equal(events[0].date, "2026-12-22");
});

test("add, move and cancel a class", () => {
  const p = planner();
  const added = p.run("add EEE 205 class on 2026-12-14 from 10am to 10:50am in ECE 101");
  assert.match(added.receipt[0], /^Added class · EEE 205 · 2026-12-14 · 10:00–10:50 · ECE 101$/);
  assert.match(p.run("add EEE 205 class on 2026-12-14 from 10am to 10:50am in ECE 101").receipt[0],
    /^Class already scheduled/, "duplicates are not added twice");
  assert.equal(p.snapshot().routine.length, 1);

  const moved = p.run("move EEE 205 class on 2026-12-14 to 2026-12-15 at 11:00 to 11:50");
  assert.match(moved.receipt[0], /→ 2026-12-15 · 11:00–11:50/);
  moved.undo();

  const cancelled = p.run("cancel EEE 205 class on 2026-12-14");
  assert.match(cancelled.receipt[0], /^Cancelled class/);
  assert.throws(() => p.run("cancel EEE 205 class on 2026-12-16"), /couldn't find/);
});

test("undo refuses once the records changed again", () => {
  const p = planner();
  const first = p.run("record 16/20 for EEE 207 CT 1");
  p.run("record 17/20 for EEE 207 CT 1");
  assert.throws(() => first.undo(), /changed again/);
  assert.equal(p.snapshot().marks[0].earned, 17);
});

test("undo refuses after a semester switch, and edits stay in their semester", () => {
  const p = planner();
  const r = p.run("record 16/20 for EEE 207 CT 1");
  const hook = p.window.__BSD_ROUTINE_HOOK__;
  hook.switchSemester("L3T1");
  assert.equal(p.snapshot().sem, "L3T1");
  assert.equal(p.snapshot().marks.length, 0);
  assert.throws(() => r.undo(), /Switch back/);
  assert.throws(() => p.apply("L2T2", plain(p.P.explicitEdits("record 1/20 for EEE 207 CT 1"))), /active semester changed/);
  hook.switchSemester("L2T2");
  r.undo();
  assert.equal(p.snapshot().marks.length, 0);
});

test("PlannerActions.apply never mutates its input", () => {
  const p = planner();
  const snap = p.snapshot();
  const copy = JSON.stringify(snap);
  const env = { tools: p.window.PlannerTools, today: p.today, uid: () => "x" };
  p.window.PlannerActions.apply(snap, [], [{ type: "record_mark", course: "EEE 207", slotKind: "ct", slotNumber: 1, earned: 5 }], env);
  assert.equal(JSON.stringify(snap), copy);
  assert.throws(() => p.window.PlannerActions.apply(snap, [], [], env), /up to six/);
  assert.throws(() => p.window.PlannerActions.apply(snap, [], [{ type: "delete_everything", course: "EEE 207" }], env), /outside/);
});
