"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

let fixtures = 0;
function setup(storage) {
  const prefix = ++fixtures;
  let index = 0;
  return boot({
    scripts: ["bsd-store.js", "projects.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "id-" + prefix + "-" + ++index },
      BUET_CATALOG: {
        SEM_ORDER: ["L2T1", "L2T2"],
        SEMESTERS: {
          L2T1: { label: "L-2 T-1", courses: [{ code: "EEE 201", name: "Electronic Circuits I", theory: true }] },
          L2T2: { label: "L-2 T-2", courses: [{ code: "EEE 207", name: "Electronic Circuits II", theory: true }] },
        },
        active: () => "L2T2",
      },
    },
  });
}

const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, tol = 1e-9) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + " vs " + expected);

test("projects persist metadata, members as plain text, milestones, requirements, and BDT budget total", () => {
  const { window, localStorage } = setup();
  const P = window.PlannerProjects;

  const created = P.saveProject({
    title: " 5V Buck Converter ",
    sem: "L2T2",
    course: "EEE 207",
    description: "12V to 5V synchronous converter",
    members: "Taseen <script>alert(1)</script>, Rafi",
  });
  assert.equal(created.title, "5V Buck Converter");
  assert.equal(created.members, "Taseen <script>alert(1)</script>, Rafi");

  const ms = P.addMilestone(created.id, { title: "PCB Freeze", date: "2026-12-28" });
  assert.equal(ms.done, false);
  assert.equal(P.toggleMilestone(created.id, ms.id).done, true);

  const r1 = P.addRequirement(created.id, { text: "Ripple < 50 mV", done: true });
  const r2 = P.addRequirement(created.id, { text: "Efficiency >= 88%" });
  assert.equal(r1.done, true);
  assert.equal(r2.done, false);
  assert.equal(P.toggleRequirement(created.id, r2.id, true).done, true);

  P.addBudgetLine(created.id, { label: "PCB fabrication", amount: 1250 });
  P.addBudgetLine(created.id, { label: "Enclosure", amount: "450.5" });
  P.addBudgetLine(created.id, { label: "Connectors", amount: 299.5 });
  close(P.budgetTotal(created.id), 2000);

  const updated = P.saveProject({ id: created.id, title: "5V 2A Buck Converter", sem: "L2T2", course: "EEE 207" });
  assert.equal(updated.milestones.length, 1);
  assert.equal(updated.requirements.length, 2);
  assert.equal(updated.budget.length, 3);
  close(P.budgetTotal(updated), 2000);

  const rebooted = setup({ bsd_projects_v1: localStorage.getItem("bsd_projects_v1") }).window.PlannerProjects;
  assert.equal(rebooted.list().length, 1);
  assert.equal(rebooted.list("buck", "L2T2").length, 1);
  assert.equal(rebooted.list("", "L2T1").length, 0);
  close(rebooted.budgetTotal(created.id), 2000);
});

test("task board moves tasks across To do, Doing, Done and reorders within columns", () => {
  const { window } = setup();
  const P = window.PlannerProjects;
  const proj = P.saveProject({ title: "Line Follower" });

  const t1 = P.addTask(proj.id, { title: "Build sensor array", status: "todo" });
  const t2 = P.addTask(proj.id, { title: "Tune PID gains", status: "todo" });

  assert.equal(P.moveTask(proj.id, t1.id, "right").status, "doing");
  assert.equal(P.moveTask(proj.id, t1.id, "right").status, "done");
  assert.equal(P.moveTask(proj.id, t1.id, "right").status, "done");
  assert.equal(P.moveTask(proj.id, t1.id, "left").status, "doing");
  assert.equal(P.moveTask(proj.id, t1.id, "todo").status, "todo");

  const t3 = P.addTask(proj.id, { title: "Test motor driver", status: "todo" });
  P.moveTask(proj.id, t3.id, "up");
  P.moveTask(proj.id, t1.id, "down");
  const todoOrder = P.get(proj.id).tasks.filter(t => t.status === "todo").map(t => t.id);
  assert.deepEqual(plain(todoOrder), [t3.id, t1.id, t2.id]);
  P.moveTask(proj.id, t1.id, "up");
  assert.deepEqual(plain(P.get(proj.id).tasks.filter(t => t.status === "todo").map(t => t.id)), [t1.id, t3.id, t2.id]);

  assert.equal(P.removeTask(proj.id, t1.id), true);
  assert.equal(P.get(proj.id).tasks.length, 2);
  assert.equal(P.removeProject(proj.id), true);
  assert.equal(P.get(proj.id), null);
});

test("BOM compares against personal component inventory and computes exact shortages and costs", () => {
  const { window } = setup();
  const P = window.PlannerProjects;
  const proj = P.saveProject({ title: "Oscillator Lab" });

  const inv1 = P.saveInventoryItem({
    name: "Resistor",
    value: "10k",
    package: "0805",
    quantity: 6,
    unitPrice: 2,
    datasheetUrl: "https://example.com/r.pdf",
  });
  P.saveInventoryItem({
    name: "NE555",
    value: "Timer",
    package: "DIP-8",
    quantity: 3,
    unitPrice: 25,
    datasheetUrl: "http://example.com/ne555.pdf",
  });
  P.saveInventoryItem({
    name: "LED",
    value: "Red",
    package: "5mm",
    quantity: 0,
    unitPrice: 3,
  });

  P.addBomItem(proj.id, {
    name: " resistor ",
    value: "10K",
    package: "0805",
    quantity: 10,
    unitPrice: 2,
    datasheetUrl: "https://example.com/r.pdf",
  });
  P.addBomItem(proj.id, {
    name: "NE555",
    value: "Timer",
    package: "DIP-8",
    quantity: 2,
    unitPrice: 25,
    datasheetUrl: "https://example.com/ne555.pdf",
  });
  P.addBomItem(proj.id, {
    name: "Capacitor",
    value: "100nF",
    package: "0805",
    quantity: 5,
    unitPrice: 4,
    datasheetUrl: "",
  });

  const report = P.evaluateBom(proj.id);
  assert.equal(report.items.length, 3);
  assert.equal(report.items[0].inStock, 6);
  assert.equal(report.items[0].shortage, 4);
  assert.equal(report.items[0].short, true);
  close(report.items[0].lineTotal, 20);
  close(report.items[0].shortageCost, 8);

  assert.equal(report.items[1].inStock, 3);
  assert.equal(report.items[1].shortage, 0);
  assert.equal(report.items[1].short, false);
  close(report.items[1].lineTotal, 50);

  assert.equal(report.items[2].inStock, 0);
  assert.equal(report.items[2].shortage, 5);
  assert.equal(report.items[2].short, true);
  close(report.items[2].lineTotal, 20);
  close(report.items[2].shortageCost, 20);

  close(report.totalCost, 90);
  assert.equal(report.shortageCount, 2);
  close(report.shortageCost, 28);

  P.saveInventoryItem({ id: inv1.id, quantity: 12 });
  const updatedReport = P.evaluateBom(proj.id);
  assert.equal(updatedReport.items[0].shortage, 0);
  assert.equal(updatedReport.shortageCount, 1);
  close(updatedReport.shortageCost, 20);

  const bomId = updatedReport.items[2].id;
  P.updateBomItem(proj.id, bomId, { quantity: 3, unitPrice: 10 });
  const afterBomEdit = P.evaluateBom(proj.id);
  assert.equal(afterBomEdit.items[2].shortage, 3);
  close(afterBomEdit.items[2].lineTotal, 30);
  close(afterBomEdit.totalCost, 100);
  close(afterBomEdit.shortageCost, 30);
});

test("Markdown portfolio and CSV BOM exports include expected fields and RFC 4180 escaping", () => {
  const { window } = setup();
  const P = window.PlannerProjects;
  const proj = P.saveProject({
    title: "Solar MPPT",
    sem: "L2T2",
    course: "EEE 207",
    description: "Perturb and observe MPPT",
    members: "A, B",
  });
  P.addRequirement(proj.id, { text: "Track peak power", done: true });
  P.addMilestone(proj.id, { title: "Bench test", date: "2026-12-20", done: false });
  P.addTask(proj.id, { title: "Measure ripple", status: "doing" });
  P.addBudgetLine(proj.id, { label: "Panel", amount: 1500 });
  P.addBomItem(proj.id, {
    name: 'MOSFET, "Logic"',
    value: "IRLZ44N",
    package: "TO-220",
    quantity: 2,
    unitPrice: 65,
    datasheetUrl: "https://example.com/irlz44n.pdf",
  });

  const md = P.exportPortfolioMarkdown(proj.id);
  assert.ok(md.includes("# Solar MPPT"));
  assert.ok(md.includes("## Team members\n\nA, B"));
  assert.ok(md.includes("- [x] Track peak power"));
  assert.ok(md.includes("| 2026-12-20 | Bench test | Pending |"));
  assert.ok(md.includes("### Doing\n- Measure ripple"));
  assert.ok(md.includes("Total budget: 1500.00 BDT"));
  assert.ok(md.includes("Estimated BOM total: 130.00 BDT | Short parts: 1"));

  const csv = P.exportBomCsv(proj.id);
  const lines = csv.trim().split("\n");
  assert.equal(lines[0], "Name,Value,Package,Quantity,In Stock,Short,Unit Price (BDT),Line Total (BDT),Datasheet URL");
  assert.equal(lines[1], '"MOSFET, ""Logic""",IRLZ44N,TO-220,2,0,2,65.00,130.00,https://example.com/irlz44n.pdf');
});

test("invalid inputs, unsafe datasheet URLs, and invalid backups are rejected with plain errors", () => {
  const { window } = setup();
  const P = window.PlannerProjects;
  const proj = P.saveProject({ title: "Validation Test" });

  assert.throws(() => P.saveProject({ title: "   " }), /title/i);
  assert.throws(() => P.saveProject({ title: "Bad sem", sem: "L9T9" }), /semester/i);
  assert.throws(() => P.addTask(proj.id, { title: "Task", status: "blocked" }), /To do, Doing, or Done/);
  assert.throws(() => P.addTask(proj.id, { title: "" }), /Task title/i);
  const task = P.addTask(proj.id, { title: "Valid" });
  assert.throws(() => P.moveTask(proj.id, task.id, "diagonal"), /move target/i);

  assert.throws(() => P.addMilestone(proj.id, { title: "Bad date", date: "2026-02-30" }), /calendar date/i);
  assert.throws(() => P.addMilestone(proj.id, { title: "Bad fmt", date: "30-12-2026" }), /YYYY-MM-DD/);
  assert.throws(() => P.addBudgetLine(proj.id, { label: "Fee", amount: -10 }), /at least 0/);
  assert.throws(() => P.addBudgetLine(proj.id, { label: "Fee", amount: "abc" }), /finite number/);

  assert.throws(() => P.addBomItem(proj.id, { name: "R", quantity: 0, unitPrice: 1 }), /greater than zero/);
  assert.throws(() => P.saveInventoryItem({ name: "R", quantity: -1, unitPrice: 1 }), /at least 0/);
  assert.throws(() => P.addBomItem(proj.id, { name: "R", quantity: 1, unitPrice: -5 }), /at least 0/);
  assert.throws(() => P.addBomItem(proj.id, {
    name: "IC",
    quantity: 1,
    unitPrice: 10,
    datasheetUrl: "javascript:alert(1)",
  }), /http:\/\/ or https:\/\//);
  assert.throws(() => P.saveInventoryItem({
    name: "IC",
    quantity: 1,
    unitPrice: 10,
    datasheetUrl: "data:text/plain,hi",
  }), /http:\/\/ or https:\/\//);
  assert.throws(() => P.saveInventoryItem({
    name: "IC",
    quantity: 1,
    unitPrice: 10,
    datasheetUrl: "not a url",
  }), /spaces|valid http/i);

  assert.equal(P.restoreBackup({ other: [] }), false);
  assert.equal(P.restoreBackup({ projects: [], inventory: "bad" }), false);

  const sanitized = P.restoreBackup({
    projects: [{
      id: "p1",
      title: "Imported",
      bom: [
        { id: "b1", name: "Part", quantity: 1, unitPrice: 5, datasheetUrl: "javascript:alert(1)" },
        { id: "b2", name: "SafePart", quantity: 1, unitPrice: 5, datasheetUrl: "https://example.com/ok.pdf" },
      ],
    }],
    inventory: [{ id: "i1", name: "Part", quantity: 0, unitPrice: 5, datasheetUrl: "file:///C:/secret" }],
  });
  assert.equal(sanitized, true);
  assert.equal(P.get("p1").bom[0].datasheetUrl, "");
  assert.equal(P.get("p1").bom[1].datasheetUrl, "https://example.com/ok.pdf");
  assert.equal(P.listInventory()[0].datasheetUrl, "");
});

test("app backup export and import preserve PlannerProjects data", () => {
  let exportedText = "";
  class FakeBlob {
    constructor(parts) { exportedText = parts.join(""); }
  }
  const env = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "projects.js"],
    globals: {
      Blob: FakeBlob,
      crypto: { randomUUID: () => "app-proj-" + Math.random().toString(36).slice(2, 8) },
    },
  });
  const P = env.window.PlannerProjects;
  const proj = P.saveProject({ title: "Smart Meter", members: "Nadia" });
  P.addBudgetLine(proj.id, { label: "CT sensor", amount: 420 });
  P.saveInventoryItem({ name: "ESP32", value: "DevKit", package: "Module", quantity: 2, unitPrice: 550 });

  env.window.__BSD_TEST__.exportData();
  const backupObj = JSON.parse(exportedText);
  assert.equal(backupObj.projects.projects.length, 1);
  assert.equal(backupObj.projects.inventory.length, 1);

  const target = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "projects.js"],
    globals: {
      FileReader: class {
        readAsText() { this.onload({ target: { result: exportedText } }); }
      },
    },
  });
  target.window.__BSD_TEST__.importData({});
  assert.equal(target.window.PlannerProjects.list()[0].title, "Smart Meter");
  close(target.window.PlannerProjects.budgetTotal(proj.id), 420);
  assert.equal(target.window.PlannerProjects.listInventory()[0].name, "ESP32");

  const withoutProjects = JSON.parse(exportedText);
  delete withoutProjects.projects;
  const legacyText = JSON.stringify(withoutProjects);
  const legacyTarget = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "projects.js"],
    globals: {
      FileReader: class {
        readAsText() { this.onload({ target: { result: legacyText } }); }
      },
    },
  });
  legacyTarget.window.PlannerProjects.saveProject({ title: "Existing Project" });
  legacyTarget.window.__BSD_TEST__.importData({});
  assert.equal(legacyTarget.window.PlannerProjects.list()[0].title, "Existing Project");
});
