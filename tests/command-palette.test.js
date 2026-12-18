"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { boot, ROOT } = require("./harness");

let fixtures = 0;
function setup() {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: [
      "bsd-store.js",
      "planner-tools.js",
      "sessional.js",
      "app.js",
      "notebooks.js",
      "projects.js",
      "career-research.js",
      "revision-cards.js",
      "command-palette.js",
    ],
    globals: {
      crypto: { randomUUID: () => "cp-" + prefix + "-" + ++seq },
    },
  });
}

test("searches views, every Engineering Tools panel, courses, notebooks, projects, papers, and decks without writing storage", () => {
  const { window, localStorage } = setup();
  const cp = window.CommandPalette;

  window.Notebooks.save({
    title: "Thevenin Equivalence Notes",
    sem: "L1T1",
    course: "EEE 101",
    body: "Open-circuit voltage and short-circuit current",
    links: [],
  });
  window.PlannerProjects.saveProject({
    title: "Synchronous Buck Converter",
    sem: "L3T2",
    course: "EEE 315",
    members: "Taseen",
  });
  window.CareerResearch.savePaper({
    title: "Dual Active Bridge Efficiency Analysis",
    authors: "A. Rahman",
    venue: "IEEE TPEL",
    year: "2025",
    citeKey: "rahman2025dab",
  });
  window.RevisionCards.createDeck({
    sem: "L2T2",
    course: "EEE 205",
    name: "Transformer Phasors",
  });

  const beforeStorage = JSON.stringify([...localStorage.map.entries()]);

  const items = cp.collectItems();
  const categories = new Set(items.map(item => item.category));
  for (const cat of cp.CATEGORIES) {
    assert.ok(categories.has(cat), "Missing category: " + cat);
  }
  assert.equal(items.filter(item => item.category === "engineering").length, cp.ENGINEERING_TOOLS.length);
  assert.deepEqual(
    Array.from(cp.ENGINEERING_TOOLS.filter(tool => tool.subject === "Circuits"), tool => tool.id),
    ["circuitlab"]
  );
  assert.ok(cp.search("schematic simulator", { category: "engineering" }).some(item => item.id === "circuitlab"));

  assert.ok(cp.search("dashboard", { category: "view" }).some(item => item.id === "overview"));
  assert.ok(cp.search("smith", { category: "engineering" }).some(item => item.id === "smith"));
  assert.ok(cp.search("load flow", { category: "engineering" }).some(item => item.id === "loadflow"));
  assert.ok(cp.search("EEE 205", { category: "course" }).some(item => item.code === "EEE 205"));
  assert.ok(cp.search("Thevenin", { category: "notebook" }).some(item => item.title.includes("Thevenin")));
  assert.ok(cp.search("Buck Converter").every(item => item.category !== "project"), "hidden section must not be offered");
  assert.ok(cp.search("rahman2025dab").every(item => item.category !== "paper"), "hidden section must not be offered");
  assert.ok(cp.search("Transformer Phasors", { category: "deck" }).some(item => item.title === "Transformer Phasors"));
  assert.ok(cp.search("ieee tpel dab").every(item => item.category !== "paper"), "hidden section must not be offered");

  const retired = ["diode", "bjt", "mosfet", "opamp", "filter"];
  assert.ok(items.every(item => item.category !== "engineering" || !retired.includes(item.id)));

  const afterStorage = JSON.stringify([...localStorage.map.entries()]);
  assert.equal(afterStorage, beforeStorage);
});

test("opens, closes, jumps cleanly, and validates invalid queries and options", () => {
  const { window } = setup();
  const cp = window.CommandPalette;

  assert.equal(cp.isOpen(), false);
  assert.equal(cp.open("schematic simulator"), true);
  assert.equal(cp.isOpen(), true);
  cp.close();
  assert.equal(cp.isOpen(), false);

  const circuitLab = cp.search("schematic simulator", { category: "engineering" })[0];
  assert.equal(cp.jumpTo(circuitLab), true);
  assert.equal(cp.jumpTo("view:overview"), true);

  assert.throws(() => cp.search(123), /must be text/);
  assert.throws(() => cp.search("x".repeat(201)), /200 characters/);
  assert.throws(() => cp.search("ac", { limit: 0 }), /from 1 to 100/);
  assert.throws(() => cp.search("ac", { limit: 101 }), /from 1 to 100/);
  assert.throws(() => cp.search("ac", { category: "unknown" }), /Invalid search category/);
  assert.throws(() => cp.jumpTo(null), /valid search result/);
  assert.throws(() => cp.open(42), /must be text/);
});

test("index.html groups #engineering-tool options by subject and defaults to Circuit Lab", () => {
  const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
  const selectMatch = html.match(/<select id="engineering-tool"[^>]*>([\s\S]*?)<\/select>/);
  assert.ok(selectMatch, "Could not find #engineering-tool select in index.html");
  const selectInner = selectMatch[1];

  const optgroups = [...selectInner.matchAll(/<optgroup\s+label="([^"]+)">([\s\S]*?)<\/optgroup>/g)];
  assert.ok(optgroups.length >= 8, "Expected subject optgroups in #engineering-tool");

  for (const [, label, options] of optgroups) {
    assert.match(options, /<option\b/, "Empty optgroup: " + label);
  }

  // Ensure no <option> sits outside an <optgroup>.
  const withoutGroups = selectInner.replace(/<optgroup[\s\S]*?<\/optgroup>/g, "");
  assert.equal(/<option\b/.test(withoutGroups), false, "All #engineering-tool options should be inside optgroups");

  const optionValues = [...selectInner.matchAll(/<option\s+value="([^"]+)"/g)].map(m => m[1]);
  const { window } = setup();
  const expectedValues = JSON.parse(JSON.stringify(
    window.CommandPalette.ENGINEERING_TOOLS.map(t => t.id)
  ));
  assert.equal(optionValues[0], "circuitlab");
  assert.deepEqual(optionValues, expectedValues);
});
