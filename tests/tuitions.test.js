// Tuition cycles (tuitions.js): days marked past the cycle length carry over.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot, stub } = require("./harness");

// Keep init() from rendering into the stub DOM (its "remove every child" loops never end there).
const document = stub();
document.readyState = "loading";
document.addEventListener = () => {};
const { window } = boot({ scripts: ["bsd-store.js", "tuitions.js"], globals: { document } });
const T = window.TUITIONS;
const plain = value => JSON.parse(JSON.stringify(value));
const days = n => Array.from({ length: n }, (_, i) => "2026-11-" + String(i + 1).padStart(2, "0"));

const tuition = marked => ({
  id: "t1", name: "Rafi", amount: 5000, cycleDays: 12,
  currentDates: marked, paidDates: [], history: [],
});

test("paying on day 14 of a 12-day cycle carries 2 days into the next cycle", () => {
  const t = tuition(days(14).reverse());
  assert.equal(T.settleCycle(t, "2026-11-14"), 2);
  assert.deepEqual(plain(t.currentDates), ["2026-11-13", "2026-11-14"]);
  assert.deepEqual(plain(t.paidDates), days(12));
  assert.equal(t.history.length, 1);
  assert.equal(t.history[0].days, 12);
  assert.deepEqual(plain(t.history[0].dates), days(12));
});

test("paying exactly on the last day, or early, carries nothing", () => {
  const full = tuition(days(12));
  assert.equal(T.settleCycle(full, "2026-11-12"), 0);
  assert.deepEqual(plain(full.currentDates), []);
  assert.equal(full.history[0].days, 12);

  const early = tuition(days(9));
  assert.equal(T.settleCycle(early, "2026-11-09"), 0);
  assert.equal(early.history[0].days, 9);
  assert.equal(early.paidDates.length, 9);
});
