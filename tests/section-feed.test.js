// Section updates (section-feed.js): which CR posts a student sees, and change badges.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window } = boot({ scripts: ["bsd-store.js", "section-feed.js"] });
const F = window.SECTION_FEED;

const post = (id, extra = {}) => ({ id, type: "ct", course: "EEE 205", date: "2026-12-20", time: "09:00", updatedAt: 1, ...extra });

test("students see their subgroup and whole-section posts, not other subgroups, hidden or past ones", () => {
  const state = {
    subgroup: "c2", hidden: ["h"],
    posts: [post("a"), post("c1", { subgroup: "C1" }), post("c2", { subgroup: "C2" }), post("h"), post("old", { date: "2026-12-01" })],
  };
  assert.deepEqual(F.visible(state, "2026-12-14").map(p => p.id), ["a", "c2"]);
});

test("without a subgroup, every subgroup's posts show", () => {
  const state = { subgroup: "", hidden: [], posts: [post("c1", { subgroup: "C1" }), post("c2", { subgroup: "C2" })] };
  assert.equal(F.visible(state, "2026-12-14").length, 2);
});

test("posts sort by date then time", () => {
  const state = { subgroup: "", hidden: [], posts: [post("late", { time: "14:00" }), post("next", { date: "2026-12-21", time: "08:00" }), post("early", { time: "08:00" })] };
  assert.deepEqual(F.visible(state, "2026-12-14").map(p => p.id), ["early", "late", "next"]);
});

test("a post the CR edited is marked changed, and stays marked until seen", () => {
  const first = F.merge([], [post("a")]);
  assert.equal(first[0].changed, false);
  const edited = F.merge(first, [post("a", { room: "ECE 302", updatedAt: 2 })]);
  assert.equal(edited[0].changed, true);
  assert.equal(edited[0].room, "ECE 302");
  assert.equal(F.merge(edited, [post("a", { room: "ECE 302", updatedAt: 2 })])[0].changed, true);
});

test("cancelled posts say so", () => {
  assert.equal(F.describe(post("a", { cancelled: true })).head, "Cancelled: Class test");
});

test("Dhaka's date rolls over at 6 PM UTC", () => {
  assert.equal(F.dhakaToday(Date.parse("2026-12-13T17:59:00Z")), "2026-12-13");
  assert.equal(F.dhakaToday(Date.parse("2026-12-13T18:00:00Z")), "2026-12-14");
});

test("lab subgroups are written C2-24; the batch only has to match when both sides give one", () => {
  assert.equal(F.normalizeGroup(" c2 24 "), "C2-24");
  assert.equal(F.normalizeGroup("c2-24"), "C2-24");
  assert.equal(F.normalizeGroup("C2"), "C2");
  assert.equal(F.groupMatches("C2", "C2-24"), true);
  assert.equal(F.groupMatches("C2-24", "C2-24"), true);
  assert.equal(F.groupMatches("C2-23", "C2-24"), false);
  assert.equal(F.groupMatches("C1/C2", "C2-24"), true);
  assert.equal(F.groupMatches("C1", "C2-24"), false);
  assert.equal(F.groupMatches("", "C2-24"), true);
  const state = { subgroup: "C2-24", hidden: [], posts: [post("mine", { subgroup: "C2-24" }), post("old", { subgroup: "C2-23" }), post("any", { subgroup: "C2" })] };
  assert.deepEqual(F.visible(state, "2026-12-14").map(p => p.id).sort(), ["any", "mine"]);
});

test("the section routine keeps whole-section classes and the student's own lab subgroup", () => {
  const routine = { term: "L2T2", updatedAt: 5, entries: [
    { course: "EEE 205", day: 0, start: "08:00", end: "08:50", place: "ECE 301", subgroup: "" },
    { course: "EEE 206", day: 1, start: "14:30", end: "17:00", place: "Lab 2", subgroup: "C1" },
    { course: "EEE 206", day: 2, start: "14:30", end: "17:00", place: "Lab 2", subgroup: "C2" },
    { course: "EEE 208", day: 3, start: "14:30", end: "17:00", place: "Lab 3", subgroup: "C1/C2" },
  ] };
  const mine = F.routineFor(routine, "C2-24");
  assert.deepEqual(mine.map(e => e.course + "/" + e.day), ["EEE 205/0", "EEE 206/2", "EEE 208/3"]);
  assert.equal("subgroup" in mine[0], false);
  assert.equal(F.routineFor(null, "C2").length, 0);
});
