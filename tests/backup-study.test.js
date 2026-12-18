// JSON backup carries all Study data (progress, notes, lessons, knowledge map, flashcards
// with FSRS state, tutor settings and prompts) and never a tutor API key.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const SCRIPTS = ["bsd-store.js", "handbooks-manifest.js", "planner-tools.js", "sessional.js", "app.js", "cgpa.js", "study-catalog.js", "study.js", "learn-store.js", "learn.js", "learn-knowledge.js"];
const SECRET = "sk-test-DO-NOT-EXPORT-1234567890";
const plain = v => JSON.parse(JSON.stringify(v));

function exportFrom(storage) {
  let exported = "";
  const w = boot({ scripts: SCRIPTS, storage: { bsd_active_sem_v1: "L2T2", ...storage }, globals: { Blob: class { constructor(parts) { exported = parts.join(""); } } } }).window;
  return { w, run: () => { w.__BSD_TEST__.exportData(); return exported; } };
}

function fill(w) {
  const L = w.LearnStore;
  assert.ok(w.Study.setProgress("EEE 205", "1.1", "ready"));
  assert.ok(w.Study.addNotes("EEE 205", "1.1", [{ text: "Slip is zero at synchronous speed", from: [] }], ["why rotor heats"]));
  const s = L.createSession({ kind: "teach", title: "Induction motors", goal: "Understand slip" });
  L.putSession({ ...s, messages: [{ role: "user", text: "What is slip?" }, { role: "assistant", data: { message: "Slip compares rotor and field speeds.", question: { type: "none" } } }] });
  L.addClaims({ kind: "section", ref: "section:EEE 205/1.1", title: "EEE 205 1.1", folder: "EEE 205", section: "EEE 205/1.1" },
    [{ text: "Torque peaks at breakdown slip", from: [] }]);
  const prop = L.getGraph().props[0];
  assert.ok(prop, "a knowledge map claim");
  assert.equal(L.addCards([{ prop: prop.id, q: "Where does torque peak?", a: "At breakdown slip" }]), 1);
  const card = L.getCards().cards[0];
  assert.ok(L.rateCard(card.id, 3, Date.parse("2026-12-01T00:00:00Z")));
  assert.ok(L.setSettings({ main: "claude:sonnet", effort: "high" }));
  const promptKey = Object.keys(L.DEFAULT_PROMPTS)[0];
  assert.ok(L.setPrompt(promptKey, "Explain like a BUET senior."));
  return { promptKey };
}

test("export holds every kind of Study data and no API key", () => {
  // A key smuggled into stored tutor settings (old or hand-edited data) must not leak out.
  const { w, run } = exportFrom({ bsd_learn_settings_v1: JSON.stringify({ main: "claude:sonnet", apiKey: SECRET, openai: SECRET }) });
  fill(w);
  const json = run();
  assert.ok(json.length > 0);
  assert.ok(!json.includes(SECRET), "API key in export");
  assert.ok(!/api_?key/i.test(json), "key field in export");
  const data = JSON.parse(json);
  assert.equal(data.study.progress["L2T2/EEE 205/1.1"], "ready");
  assert.ok(Object.values(data.study.notes).some(n => n.claims.some(c => /Slip is zero/.test(c.text))));
  assert.equal(data.learn.sessions.length, 1);
  assert.equal(data.learn.sessions[0].messages.length, 2);
  assert.ok(data.learn.graph.props.some(p => /breakdown slip/.test(p.text)));
  assert.equal(data.learn.cards.cards.length, 1);
  assert.ok(data.learn.cards.cards[0].fsrs, "FSRS state");
  assert.equal(data.learn.cards.log.length, 1);
  assert.equal(data.learn.settings.main, "claude:sonnet");
  assert.equal(Object.keys(data.learn.prompts).length, 1);
});

test("import restores all Study data on a fresh profile and redraws after it", () => {
  const { w, run } = exportFrom();
  const { promptKey } = fill(w);
  const json = run();
  const before = plain(w.LearnStore.getBackup());

  class FileReader { readAsText(file) { this.onload({ target: { result: file } }); } }
  const fresh = boot({ scripts: SCRIPTS, globals: { FileReader } }).window;
  // Views redraw on this event: by then the Study tutor data must already be in place.
  let seen = null;
  fresh.document.addEventListener("planner:backup-restored", () => { seen = fresh.LearnStore.listSessions().length; });
  const status = { textContent: "" }, byId = fresh.document.getElementById;
  fresh.document.getElementById = id => id === "status" ? status : byId(id);
  fresh.__BSD_TEST__.importData(json);
  assert.equal(status.textContent, "Data imported successfully.");
  assert.equal(seen, 1, "redraw saw restored lessons");

  assert.equal(fresh.Study.statusOf("EEE 205", "1.1"), "ready");
  assert.equal(fresh.Study.getNotes("EEE 205", "1.1").claims[0].text, "Slip is zero at synchronous speed");
  const after = plain(fresh.LearnStore.getBackup());
  assert.deepEqual(after.sessions, before.sessions);
  assert.deepEqual(after.graph, before.graph);
  assert.deepEqual(after.cards, before.cards);
  assert.equal(fresh.LearnStore.getSettings().effort, "high");
  assert.equal(fresh.LearnStore.prompt(promptKey), "Explain like a BUET senior.");
  // Saved for the next launch too, not only in memory.
  const reopened = boot({ scripts: SCRIPTS, storage: Object.fromEntries(fresh.localStorage.map) }).window;
  assert.equal(reopened.LearnStore.listSessions().length, 1);
  assert.equal(reopened.LearnStore.getCards().cards.length, 1);
});

test("an older backup without Study data keeps the Study data already here", () => {
  class FileReader { readAsText(file) { this.onload({ target: { result: file } }); } }
  const { w, run } = exportFrom();
  const data = JSON.parse(run());
  delete data.study; delete data.learn;
  const here = boot({ scripts: SCRIPTS, globals: { FileReader } }).window;
  here.LearnStore.createSession({ kind: "teach", title: "Keep me", goal: "x" });
  here.__BSD_TEST__.importData(JSON.stringify(data));
  assert.equal(here.LearnStore.listSessions()[0].title, "Keep me");
  void w;
});
