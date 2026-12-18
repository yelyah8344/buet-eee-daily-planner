"use strict";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const { window: { LabSheets } } = boot({ scripts: ["lab-sheets.js"] });

function sheet(term, course, group, slug, title = slug) {
  const folder = term.replace(/^L-(\d) T-(\d)$/, "L$1-T$2");
  return { term, course, group, title, file: `lab-sheets/${folder}/${course}/${slug}.pdf`, bytes: 100 };
}

const hardware = sheet("L-1 T-1", "EEE 102", "Hardware", "hardware-experiment-1", "Experiment 1");
const software = sheet("L-1 T-1", "EEE 102", "Software", "software-experiment-1", "Experiment 1");
const practice = sheet("L-1 T-1", "CSE 110", "", "practice-problems");
const later = sheet("L-2 T-2", "EEE 206", "", "experiment-1");
const entries = [hardware, software, practice, later];

test("lab sheet index groups entries by term, course and experiment type", () => {
  const index = LabSheets.groupIndex(entries);
  assert.deepEqual([...index.keys()], ["L-1 T-1", "L-2 T-2"]);
  const courses = index.get("L-1 T-1");
  assert.deepEqual([...courses.keys()], ["EEE 102", "CSE 110"]);
  assert.deepEqual([...courses.get("EEE 102").keys()], ["Hardware", "Software"]);
  assert.equal(courses.get("EEE 102").get("Software")[0], software);
  assert.equal(courses.get("CSE 110").get("")[0], practice);
});

test("lab sheet selection restores the file and falls back within the selected term and course", () => {
  const index = LabSheets.groupIndex(entries);
  const saved = { term: software.term, course: software.course, file: software.file };
  assert.equal(LabSheets.resolveSelection(index, saved).sheet, software);
  const moved = { ...software, file: "handbooks/" + software.file };
  assert.equal(LabSheets.resolveSelection(LabSheets.groupIndex([hardware, moved]), saved).sheet, moved);
  assert.equal(LabSheets.resolveSelection(index, { ...saved, file: later.file }).sheet, hardware);
  assert.equal(LabSheets.resolveSelection(index, { term: later.term, course: practice.course }).sheet, later);
  assert.equal(LabSheets.resolveSelection(index, { term: practice.term, course: practice.course }).sheet, practice);
});

test("lab sheet index ignores invalid rows and files outside the expected term and course", () => {
  const index = LabSheets.groupIndex([
    null,
    { ...hardware, file: "https://example.com/experiment.pdf" },
    { ...software, file: hardware.file.replace("hardware-experiment-1.pdf", "../experiment.pdf") },
    { ...practice, file: later.file },
    { ...later, group: "Other" },
    { ...later, bytes: 0 },
    { ...later, title: "" },
    later,
  ]);
  assert.deepEqual([...index.keys()], [later.term]);
  assert.equal(LabSheets.resolveSelection(index).sheet, later);
  assert.equal(LabSheets.resolveSelection(LabSheets.groupIndex("<html>")).sheet, undefined);
});

test("the desktop lab picker reads through the account and aborts a PDF request on sign-out", async () => {
  const calls = [];
  const opened = [];
  const make = () => ({ hidden: true, closest: () => true, focus() {}, append() {}, replaceChildren() {} });
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, make());
    return elements.get(id);
  };
  let signedIn = false;
  let resolveFile;
  const { window } = boot({ scripts: ["lab-sheets.js"], globals: {
    AbortController,
    async fetch() { assert.fail("lab sheets must use the account transport"); },
    PlannerAccount: {
      async fetchLabSheets(request) {
        calls.push(request);
        if (!signedIn) return null;
        if (!request.file) return [hardware];
        return new Promise(resolve => { resolveFile = resolve; });
      },
    },
    PlannerHandbookReader: { async open(request) { opened.push(request); } },
  } });
  window.document.getElementById = get;
  const tick = () => new Promise(resolve => setImmediate(resolve));
  const sessionChanged = () => window.document.dispatchEvent({ type: "planner:account-session" });
  await window.LabSheets.focus();
  assert.equal(get("lab-sheets").hidden, true);

  signedIn = true;
  sessionChanged();
  await window.LabSheets.focus();
  assert.equal(get("lab-sheets").hidden, false);
  const open = get("lab-sheets-open").onclick;
  open();
  assert.equal(calls.at(-1).file, "handbooks/" + hardware.file);
  resolveFile(new Uint8Array([37, 80, 68, 70, 45]));
  await tick();
  assert.equal(opened.length, 1);

  open();
  const pending = calls.at(-1).signal;
  signedIn = false;
  sessionChanged();
  assert.equal(pending.aborted, true);
  assert.equal(opened[0].signal.aborted, true);
  assert.equal(get("lab-sheets").hidden, true);
  resolveFile(new Uint8Array([37, 80, 68, 70, 45]));
  await tick();
  assert.equal(opened.length, 1);
});
