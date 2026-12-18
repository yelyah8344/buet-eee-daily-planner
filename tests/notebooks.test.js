"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
let fixtures = 0;
function setup(storage) {
  const prefix = ++fixtures;
  let index = 0;
  return boot({ scripts: ["bsd-store.js", "notebooks.js"], storage,
    globals: {
      crypto: { randomUUID: () => "note-" + prefix + "-" + ++index },
      BUET_CATALOG: { SEM_ORDER: ["L2T2"], SEMESTERS: { L2T2: { label: "L2-T2", courses: [] } }, active: () => "L2T2" },
    } });
}
const plain = value => JSON.parse(JSON.stringify(value));

test("notebooks persist links, provide backlinks, and prune links on deletion", () => {
  const { window, localStorage } = setup();
  const n = window.Notebooks;
  const a = n.save({ title: " A ", sem: "L2T2", course: "EEE 205", body: "# Induction" });
  const b = n.save({ title: "B", sem: "L2T2", body: "Review induction", links: [a.id, a.id, "missing"] });
  assert.equal(a.title, "A");
  assert.deepEqual(plain(b.links), [a.id]);
  assert.deepEqual(plain(n.backlinks(a.id).map(note => note.id)), [b.id]);
  assert.equal(n.list("L2T2", "EEE 205", "induction").length, 1);
  assert.equal(n.list("L1T1", "", "induction").length, 0);
  const reboot = setup({ bsd_notebooks_v1: localStorage.getItem("bsd_notebooks_v1") }).window.Notebooks;
  assert.equal(reboot.getBackup().notes.length, 2);
  n.remove(a.id);
  assert.deepEqual(plain(n.getBackup().notes[0].links), []);
});

test("notebook backups keep stable source references and accept only the expected shape", () => {
  const { window } = setup();
  const n = window.Notebooks;
  assert.equal(n.restoreBackup({ other: [] }), false);
  n.save({ title: "PDF note", sem: "L1T1", body: "\\[V=IR\\]", source: { type: "pdf", id: "book", label: "Circuit book", page: 4 } });
  const backup = plain(n.getBackup());
  const target = setup().window.Notebooks;
  assert.equal(target.restoreBackup(backup), true);
  assert.deepEqual(plain(target.getBackup()), backup);
  assert.throws(() => target.save({ title: "Missing semester", sem: "L9T9" }), /semester/);
  const lesson = target.save({ title: "Lesson note", sem: "L2T2", source: { type: "lesson", id: "session", label: "Motor lesson" } });
  assert.equal(lesson.source.type, "lesson");
});

test("notebook history restores a revision and keeps the replaced save available", () => {
  const { window } = setup();
  const n = window.Notebooks;
  const original = n.save({ title: "Original", sem: "L2T2", course: "EEE 205", body: "First", source: { type: "pdf", id: "book", label: "Book", page: 4 } });
  const edited = n.save({ ...original, title: "Edited", sem: "L1T1", course: "EEE 101", body: "Second", source: null });
  assert.equal(edited.history.length, 1);
  assert.equal(edited.history[0].body, "First");
  assert.equal(n.save(edited).history.length, 1);
  const restored = n.restoreVersion(edited.id, 0);
  assert.equal(restored.id, original.id);
  assert.equal(restored.title, "Original");
  assert.equal(restored.course, "EEE 205");
  assert.equal(restored.source.page, 4);
  assert.deepEqual(plain(restored.history.map(entry => entry.body)), ["Second", "First"]);
  assert.throws(() => n.restoreVersion(restored.id, 99), /unavailable/);
});

test("older notebook backups can omit history and snapshots are bounded per page", () => {
  const { window } = setup();
  const n = window.Notebooks;
  assert.equal(n.restoreBackup({notes: [{id:"legacy", title:"Legacy", sem:"L2T2", body:"Old"}]}), true);
  let page = n.getBackup().notes[0];
  assert.deepEqual(plain(page.history), []);
  for (let i = 0; i < 12; i++) page = n.save({ ...page, body: "Revision " + i });
  assert.equal(page.history.length, 8);
  assert.equal(page.history[0].body, "Revision 10");
  const backup = plain(n.getBackup());
  assert.equal(n.restoreBackup(backup), true);
  assert.deepEqual(plain(n.getBackup()), backup);
});

test("notebook ink validates physical bounds and survives a version restore", () => {
  const { window } = setup();
  const n = window.Notebooks;
  const ink = [{ points: [[20.4, 30.1, .554], [50, 60, .5], [1001, 4, .6], [3, 3, 2]] }];
  const first = n.save({ title: "Circuit sketch", sem: "L2T2", ink });
  assert.deepEqual(plain(first.ink), [{ points: [[20, 30, .55], [50, 60, .5]] }]);
  const cleared = n.save({ ...first, ink: [] });
  assert.equal(cleared.ink.length, 0);
  assert.deepEqual(plain(cleared.history[0].ink), plain(first.ink));
  const reloaded = setup().window.Notebooks;
  assert.equal(reloaded.restoreBackup(plain(n.getBackup())), true);
  const restored = reloaded.restoreVersion(first.id, 0);
  assert.deepEqual(plain(restored.ink), plain(first.ink));
  assert.deepEqual(plain(restored.history[0].ink), []);
});
