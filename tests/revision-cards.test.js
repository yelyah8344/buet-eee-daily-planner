"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

let fixtures = 0;
function setup(storage = {}, extraGlobals = {}) {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: ["bsd-store.js", "revision-cards.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "rev-" + prefix + "-" + ++seq },
      BUET_CATALOG: {
        SEM_ORDER: ["L1T1", "L2T2"],
        SEMESTERS: {
          L1T1: { label: "L-1 T-1", courses: [{ code: "EEE 101", name: "Electrical Circuit I", theory: true }] },
          L2T2: { label: "L-2 T-2", courses: [{ code: "EEE 205", name: "Energy Conversion II", theory: true }] },
        },
        active: () => "L2T2",
      },
      ...extraGlobals,
    },
  });
}

function setupWithApp(storage = {}, extraGlobals = {}) {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "revision-cards.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "revapp-" + prefix + "-" + ++seq },
      ...extraGlobals,
    },
  });
}

const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + " vs " + expected);

test("starts empty with no invented academic content and validates deck CRUD", () => {
  const { window, localStorage } = setup();
  const rc = window.RevisionCards;

  assert.deepEqual(plain(rc.listDecks()), []);
  assert.deepEqual(plain(rc.listCards()), []);
  assert.equal(rc.formulaSheet().total, 0);

  const deck = rc.createDeck({ sem: "L2T2", course: "EEE 205", name: "Synchronous Machines" });
  assert.equal(deck.sem, "L2T2");
  assert.equal(deck.course, "EEE 205");
  assert.equal(deck.name, "Synchronous Machines");

  const updated = rc.updateDeck(deck.id, { name: "AC Machines" });
  assert.equal(updated.name, "AC Machines");

  const rebooted = setup({ bsd_revision_cards_v1: localStorage.getItem("bsd_revision_cards_v1") }).window.RevisionCards;
  assert.equal(rebooted.listDecks().length, 1);
  assert.equal(rebooted.listDecks()[0].name, "AC Machines");

  rc.addCard({ deckId: deck.id, front: "Ns", back: "120f/P" });
  assert.equal(rc.listCards(deck.id).length, 1);
  assert.equal(rc.deleteDeck(deck.id), true);
  assert.equal(rc.listDecks().length, 0);
  assert.equal(rc.listCards().length, 0);

  assert.throws(() => rc.createDeck({ sem: "L9T9", course: "EEE 205", name: "Bad" }), /semester/);
  assert.throws(() => rc.createDeck({ sem: "L2T2", course: " ", name: "Bad" }), /Course/);
  assert.throws(() => rc.createDeck({ sem: "L2T2", course: "EEE 205", name: "" }), /Deck name/);
  assert.throws(() => rc.createDeck({ sem: "L2T2", course: "EEE 205", name: "x".repeat(81) }), /80 characters/);
  assert.throws(() => rc.updateDeck("missing", { name: "New" }), /not found/);
  assert.throws(() => rc.deleteDeck("missing"), /not found/);
});

test("bulk import parses front | back lines, skips duplicates, and rejects malformed lines", () => {
  const { window } = setup();
  const rc = window.RevisionCards;
  const deck = rc.createDeck({ sem: "L1T1", course: "EEE 101", name: "Circuits" });

  const res = rc.bulkImport(
    deck.id,
    "Ohm's law | V = I * R\n\nMagnitude of impedance | |Z| = sqrt(R^2 + X^2)\nOhm's law | duplicate front\n",
    { topic: "Fundamentals", isFormula: true }
  );
  assert.equal(res.added, 2);
  assert.equal(res.skipped, 1);
  const cards = rc.listCards(deck.id);
  assert.equal(cards[0].topic, "Fundamentals");
  assert.deepEqual(plain(cards[0].tags), ["formula"]);
  assert.equal(cards[1].back, "|Z| = sqrt(R^2 + X^2)");

  assert.throws(() => rc.parseBulkLines("No pipe separator here"), /Line 1.*\|/);
  assert.throws(() => rc.parseBulkLines("Front only | "), /Line 1.*non-empty/);
  assert.throws(() => rc.parseBulkLines("   \n  "), /at least one line/);
  assert.throws(() => rc.parseBulkLines("a".repeat(50001)), /50000 characters/);
  const tooMany = Array.from({ length: 201 }, (_, i) => "q" + i + " | a" + i).join("\n");
  assert.throws(() => rc.parseBulkLines(tooMany), /200 cards/);
});

test("SM-2 scheduling matches hand-checkable textbook ease and interval equations", () => {
  const { window } = setup();
  const rc = window.RevisionCards;
  const DAY = 86400000;
  const t0 = Date.UTC(2026, 0, 1, 12, 0, 0);

  // Good (3 -> q=4): 1st = 1d, 2nd = 6d, 3rd = round(6 * 2.5) = 15d; ease stays 2.5.
  const s1 = rc.sm2Next(null, 3, t0);
  assert.equal(s1.reps, 1);
  assert.equal(s1.interval, 1);
  close(s1.ease, 2.5);
  assert.equal(Date.parse(s1.due), t0 + 1 * DAY);

  const s2 = rc.sm2Next(s1, 3, t0 + 1 * DAY);
  assert.equal(s2.reps, 2);
  assert.equal(s2.interval, 6);
  close(s2.ease, 2.5);
  assert.equal(Date.parse(s2.due), t0 + 7 * DAY);

  const s3 = rc.sm2Next(s2, 3, t0 + 7 * DAY);
  assert.equal(s3.reps, 3);
  assert.equal(s3.interval, 15);
  close(s3.ease, 2.5);
  assert.equal(Date.parse(s3.due), t0 + 22 * DAY);

  // Hard (2 -> q=3) from s2: ease = 2.5 - 0.14 = 2.36, interval = round(6 * 1.2) = 7d.
  const hard = rc.sm2Next(s2, 2, t0 + 7 * DAY);
  assert.equal(hard.reps, 3);
  assert.equal(hard.interval, 7);
  close(hard.ease, 2.36);

  // Easy (4 -> q=5) from s2: ease = 2.5 + 0.10 = 2.60, interval = round(6 * 2.60 * 1.3) = 20d.
  const easy = rc.sm2Next(s2, 4, t0 + 7 * DAY);
  assert.equal(easy.reps, 3);
  assert.equal(easy.interval, 20);
  close(easy.ease, 2.6);

  // Again (1 -> q=2) from s3: ease = 2.5 - 0.32 = 2.18, reps = 0, lapses = 1, interval = 0 (10 min).
  const again = rc.sm2Next(s3, 1, t0 + 22 * DAY);
  assert.equal(again.reps, 0);
  assert.equal(again.lapses, 1);
  assert.equal(again.interval, 0);
  close(again.ease, 2.18);
  assert.equal(Date.parse(again.due), t0 + 22 * DAY + 10 * 60000);

  // Ease is clamped at 1.30 on repeated lapses.
  const lowEase = rc.sm2Next({ reps: 1, interval: 1, ease: 1.4, lapses: 0, last: new Date(t0).toISOString(), due: new Date(t0).toISOString() }, 1, t0);
  close(lowEase.ease, 1.3);

  assert.throws(() => rc.sm2Next(null, 0, t0), /Rating/);
  assert.throws(() => rc.sm2Next(null, 5, t0), /Rating/);
  assert.throws(() => rc.sm2Next(null, 3, NaN), /timestamp/);
});

test("daily queue orders due cards ahead of new cards and deck mastery tracks topics", () => {
  const { window } = setup();
  const rc = window.RevisionCards;
  const DAY = 86400000;
  const t0 = Date.UTC(2026, 1, 1, 9, 0, 0);

  const deck = rc.createDeck({ sem: "L2T2", course: "EEE 205", name: "Machines" });
  const c1 = rc.addCard({ deckId: deck.id, topic: "Transformer", front: "Turns ratio", back: "V1/V2 = N1/N2", isFormula: true });
  const c2 = rc.addCard({ deckId: deck.id, topic: "Transformer", front: "Core loss test", back: "Open-circuit test" });
  const c3 = rc.addCard({ deckId: deck.id, topic: "Induction", front: "Slip formula", back: "s = (ns - nr)/ns", tags: ["formula"] });
  const c4 = rc.addCard({ deckId: deck.id, topic: "Induction", front: "Rotor freq", back: "fr = s * f" });

  // Review c1 twice (Good -> 1d, Good -> 6d => mastered), c3 twice (Good -> 1d, Good -> 6d => mastered), c2 once (Good -> 1d => learning).
  rc.reviewCard(c1.id, 3, t0);
  rc.reviewCard(c1.id, 3, t0 + 1 * DAY);
  rc.reviewCard(c3.id, 3, t0);
  rc.reviewCard(c3.id, 3, t0 + 1 * DAY);
  rc.reviewCard(c2.id, 3, t0);

  // At t0 + 2 days: c2 is due (due at t0 + 1d), c1 and c3 are not due (due at t0 + 7d), c4 is new.
  const queue = rc.dailyQueue(deck.id, t0 + 2 * DAY, 20);
  assert.deepEqual(plain(queue.map(c => c.id)), [c2.id, c4.id]);
  assert.deepEqual(plain(rc.dailyQueue(deck.id, t0 + 2 * DAY, 0).map(c => c.id)), [c2.id]);

  // Editing card text preserves SM-2 scheduling state.
  const edited = rc.updateCard(c1.id, { front: "Ideal transformer ratio" });
  assert.equal(edited.sm2.reps, 2);
  assert.equal(edited.sm2.interval, 6);

  assert.throws(() => rc.addCard({ deckId: "missing", front: "Q", back: "A" }), /not found/);
  assert.throws(() => rc.addCard({ deckId: deck.id, front: "", back: "A" }), /Front text/);
  assert.throws(() => rc.addCard({ deckId: deck.id, front: "Q", back: " " }), /Back text/);
  assert.throws(() => rc.updateCard("missing", { front: "Q" }), /not found/);
  assert.throws(() => rc.deleteCard("missing"), /not found/);

  const mastery = rc.deckMastery(deck.id, t0 + 2 * DAY);
  assert.equal(mastery.total, 4);
  assert.equal(mastery.mastered, 2);
  assert.equal(mastery.learning, 1);
  assert.equal(mastery.newCount, 1);
  assert.equal(mastery.due, 2);
  assert.equal(mastery.masteryPct, 50);
  close(mastery.avgEase, 2.5);
  assert.deepEqual(plain(mastery.topics.map(t => [t.topic, t.mastered, t.total, t.masteryPct])), [
    ["Induction", 1, 2, 50],
    ["Transformer", 1, 2, 50],
  ]);

  const tenWithDup = rc.addCard({
    deckId: deck.id,
    front: "Tagged card",
    back: "Answer",
    tags: ["t1", "t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"],
  });
  assert.equal(tenWithDup.tags.length, 10);
  assert.throws(() => rc.addCard({
    deckId: deck.id,
    front: "Too many tags",
    back: "Answer",
    tags: ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10", "t11"],
  }), /10 tags/);
  assert.throws(() => rc.addCard({
    deckId: deck.id,
    front: "Too many with formula",
    back: "Answer",
    tags: ["t1", "t2", "t3", "t4", "t5", "t6", "t7", "t8", "t9", "t10"],
    isFormula: true,
  }), /10 tags/);

  assert.throws(() => rc.dailyQueue("missing", t0, 10), /not found/);
  assert.throws(() => rc.dailyQueue(deck.id, t0, -1), /new card limit/);
  assert.throws(() => rc.deckMastery("missing", t0), /not found/);
});

test("formula sheet includes only formula-tagged cards and backup export/import round-trips", () => {
  let exported = "";
  const { window } = setupWithApp({}, {
    Blob: class { constructor(parts) { exported = parts[0]; } },
    FileReader: class { readAsText(text) { this.onload({ target: { result: text } }); } },
  });
  const rc = window.RevisionCards;

  const d1 = rc.createDeck({ sem: "L1T1", course: "EEE 101", name: "DC Circuits" });
  const d2 = rc.createDeck({ sem: "L2T2", course: "EEE 205", name: "Machines" });
  rc.addCard({ deckId: d1.id, topic: "Basics", front: "Power", back: "P = V*I", isFormula: true });
  rc.addCard({ deckId: d1.id, topic: "Basics", front: "KCL", back: "Sum of currents at node is 0" });
  rc.addCard({ deckId: d2.id, topic: "Sync", front: "Speed", back: "ns = 120*f/P", tags: ["Formula", "exam"] });

  const allFormulas = rc.formulaSheet();
  assert.equal(allFormulas.total, 2);
  assert.equal(rc.formulaSheet({ sem: "L2T2" }).total, 1);
  assert.equal(rc.formulaSheet({ course: "EEE 101" }).groups[0].cards[0].back, "P = V*I");

  window.__BSD_TEST__.exportData();
  const parsedExport = JSON.parse(exported);
  assert.equal(parsedExport.revisionCards.decks.length, 2);
  assert.equal(parsedExport.revisionCards.cards.length, 3);

  // Older backup without revisionCards preserves existing revision data.
  const withoutRev = { ...parsedExport, activeSemester: "L1T2" };
  delete withoutRev.revisionCards;
  window.__BSD_TEST__.importData(JSON.stringify(withoutRev));
  assert.equal(window.BUET_CATALOG.active(), "L1T2");
  assert.equal(rc.listDecks().length, 2);

  assert.throws(() => rc.formulaSheet({ sem: "L9T9" }), /semester/);

  // Fresh instance restores revisionCards from full JSON export.
  const fresh = setupWithApp({}, {
    FileReader: class { readAsText(text) { this.onload({ target: { result: text } }); } },
  }).window;
  fresh.__BSD_TEST__.importData(exported);
  assert.equal(fresh.RevisionCards.listDecks().length, 2);
  assert.equal(fresh.RevisionCards.listCards().length, 3);
  assert.equal(fresh.RevisionCards.formulaSheet().total, 2);

  assert.equal(fresh.RevisionCards.restoreBackup({ decks: [] }), false);
  assert.equal(fresh.RevisionCards.restoreBackup(null), false);
});
