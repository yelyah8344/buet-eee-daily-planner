"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

let fixtures = 0;
function setup(storage = {}) {
  const prefix = ++fixtures;
  let seq = 0;
  return boot({
    scripts: ["bsd-store.js", "career-research.js"],
    storage,
    globals: {
      crypto: { randomUUID: () => "cr-" + prefix + "-" + ++seq },
    },
  });
}

const plain = value => JSON.parse(JSON.stringify(value));
const close = (actual, expected, tol = 1e-6) =>
  assert.ok(Math.abs(actual - expected) < tol, actual + " vs " + expected);

test("skills tracker persists level 1..5, evidence, and computes exact mean and proficiency percentage", () => {
  const { window, localStorage } = setup();
  const CR = window.CareerResearch;

  assert.deepEqual(plain(CR.skillSummary()), {
    count: 0,
    averageLevel: 0,
    proficiencyPct: 0,
    byLevel: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  });

  const s1 = CR.saveSkill({ name: " MATLAB ", category: "Simulation", level: 4, evidence: "EEE 212 lab <script>x</script>" });
  const s2 = CR.saveSkill({ name: "SPICE", category: "Circuits", level: "5", evidence: "Buck converter transient model" });
  const s3 = CR.saveSkill({ name: "Verilog", level: 3, evidence: "Digital logic counter" });

  assert.equal(s1.name, "MATLAB");
  assert.equal(s1.evidence, "EEE 212 lab <script>x</script>");
  assert.equal(s2.level, 5);

  const summary = CR.skillSummary();
  assert.equal(summary.count, 3);
  close(summary.averageLevel, 4); // (4 + 5 + 3) / 3 = 4
  close(summary.proficiencyPct, 80); // (12 / 15) * 100 = 80
  assert.deepEqual(plain(summary.byLevel), { 1: 0, 2: 0, 3: 1, 4: 1, 5: 1 });

  CR.saveSkill({ id: s3.id, level: 2 });
  const updatedSummary = CR.skillSummary();
  close(updatedSummary.averageLevel, 11 / 3);
  close(updatedSummary.proficiencyPct, (11 / 15) * 100);

  const rebooted = setup({ bsd_career_research_v1: localStorage.getItem("bsd_career_research_v1") }).window.CareerResearch;
  assert.equal(rebooted.listSkills().length, 3);
  assert.equal(rebooted.listSkills("spice")[0].level, 5);

  assert.equal(rebooted.removeSkill(s1.id), true);
  assert.equal(rebooted.listSkills().length, 2);
});

test("application tracker handles all five types, UTC calendar daysUntil, filtering, and http/https links", () => {
  const { window } = setup();
  const CR = window.CareerResearch;

  assert.equal(CR.daysUntil("2026-12-31", "2026-12-15"), 16);
  assert.equal(CR.daysUntil("2024-03-01", "2024-02-28"), 2); // 2024 is a leap year
  assert.equal(CR.daysUntil("2026-12-10", "2026-12-15"), -5);

  CR.saveApplication({
    title: "Grid Lab Intern",
    organization: "DESCO",
    type: "internship",
    deadline: "2026-12-20",
    status: "applied",
    link: "https://example.com/intern",
    notes: "Submitted CV",
  });
  CR.saveApplication({
    title: "Graduate Fellowship",
    organization: "Example University",
    type: "higher study",
    deadline: "2026-12-31",
    status: "planned",
    link: "http://example.org/phd",
  });
  CR.saveApplication({
    title: "Merit Scholarship",
    type: "scholarship",
    deadline: "2026-12-10",
    status: "interview",
  });
  CR.saveApplication({
    title: "IEEE Robotics Contest",
    type: "competition",
    status: "accepted",
  });
  CR.saveApplication({
    title: "Embedded Cert",
    type: "certification",
    deadline: "2026-12-01",
    status: "rejected",
  });

  const stats = CR.applicationSummary(undefined, "2026-12-15");
  assert.equal(stats.total, 5);
  assert.equal(stats.upcomingCount, 2);
  assert.equal(stats.overdueCount, 1); // only active interview with 2026-12-10; rejected is excluded
  assert.equal(stats.nearestDeadline, "2026-12-20");
  assert.deepEqual(plain(stats.byType), {
    internship: 1,
    scholarship: 1,
    competition: 1,
    "higher study": 1,
    certification: 1,
  });

  assert.equal(CR.listApplications({ type: "higher study" }).length, 1);
  assert.equal(CR.listApplications({ status: "accepted" }).length, 1);
  assert.equal(CR.listApplications({ search: "desco" }).length, 1);
});

test("Markdown CV export builds strictly from fields the user typed and omits blank sections", () => {
  const { window } = setup();
  const CR = window.CareerResearch;

  assert.throws(() => CR.exportCvMarkdown(), /at least one CV field/i);

  CR.saveCvProfile({
    name: "Nadia Karim",
    email: "nadia@eee.buet.ac.bd",
    education: "B.Sc. in EEE, BUET",
  });
  const md = CR.exportCvMarkdown();
  assert.equal(md, "# Nadia Karim\n\nnadia@eee.buet.ac.bd\n\n## Education\n\nB.Sc. in EEE, BUET\n");
  assert.equal(md.includes("## Experience"), false);
  assert.equal(md.includes("## Summary"), false);
  assert.equal(md.includes("## Skills"), false);
  assert.equal(md.includes("## Publications"), false);

  CR.saveSkill({ name: "C++", category: "Programming", level: 4, evidence: "Embedded firmware" });
  const mdWithSkills = CR.exportCvMarkdown(undefined, { includeSkills: true });
  assert.ok(mdWithSkills.includes("## Skills\n\n- [Programming] C++ (Level 4/5): Embedded firmware"));
  const mdWithoutSkills = CR.exportCvMarkdown(undefined, { includeSkills: false });
  assert.equal(mdWithoutSkills.includes("## Skills"), false);
});

test("safe BibTeX parser handles nested braces, macros, comments, and round-trips through BibTeX export", () => {
  const { window } = setup();
  const CR = window.CareerResearch;

  const bib = `
@comment{ignore this block {with nested braces}}
@preamble{"ignored"}
@string{tpel = "IEEE Trans. Power Electron."}

@article{mohan2024dab,
  author = {Mohan, Ned and Rashid, Muhammad H.},
  title = {{Dual Active Bridge} Converters for {DC} Microgrids},
  journal = tpel,
  year = 2024,
  volume = {39},
  number = {4},
  pages = {4100--4112},
  doi = {https://doi.org/10.1109/TPEL.2024.1001},
  url = {https://ieeexplore.ieee.org/document/1001},
  keywords = {microgrid, dab, microgrid}
}

@inproceedings(lee2025grid,
  author = "Jane Lee and John A. Smith and Richard Roe",
  title = "Control of \\"Inverter\\" Systems",
  booktitle = {Proc. IEEE PES Gen. Meet.},
  year = {2025},
  pages = {10--15}
)
`;

  const imported = CR.importBibtex(bib, { tags: "power", readStatus: "reading" });
  assert.equal(imported.added, 2);
  assert.equal(imported.skipped, 0);

  const dup = CR.importBibtex(bib);
  assert.equal(dup.added, 0);
  assert.equal(dup.skipped, 2);

  const papers = CR.listPapers();
  assert.equal(papers.length, 2);
  const lee = papers.find(p => p.citeKey === "lee2025grid");
  const mohan = papers.find(p => p.citeKey === "mohan2024dab");
  assert.equal(mohan.venue, "IEEE Trans. Power Electron.");
  assert.equal(mohan.pages, "4100-4112");
  assert.equal(mohan.doi, "10.1109/TPEL.2024.1001");
  assert.deepEqual(plain(mohan.tags), ["microgrid", "dab", "power"]);
  assert.equal(lee.title, 'Control of "Inverter" Systems');

  const exportedBib = CR.exportBibtex();
  const reparsed = CR.parseBibtex(exportedBib);
  assert.equal(reparsed.length, 2);
  assert.equal(reparsed.find(p => p.citeKey === "mohan2024dab").title, "Dual Active Bridge Converters for DC Microgrids");
});

test("IEEE citation formatter, reading completion percent, and Markdown literature review table match exact outputs", () => {
  const { window } = setup();
  const CR = window.CareerResearch;

  const p1 = CR.savePaper({
    citeKey: "rashid2024",
    entryType: "article",
    authors: "Muhammad H. Rashid and Ned Mohan",
    title: "Soft-Switching Buck Converter",
    venue: "IEEE Trans. Power Electron.",
    volume: "39",
    issue: "4",
    pages: "4100-4112",
    year: "2024",
    doi: "10.1109/TPEL.2024.1001",
    readStatus: "read",
    tags: "dc-dc, soft-switching",
    notes: "Efficiency 96.4% | ZVS range\nNext line",
  });
  const p2 = CR.savePaper({
    citeKey: "smith2025",
    entryType: "inproceedings",
    authors: "Smith, John A. and Doe, Jane and Roe, Richard",
    title: "Grid-Forming Inverter Control",
    venue: "Proc. IEEE PES Gen. Meet.",
    year: "2025",
    pages: "1-5",
    readStatus: "reading",
  });
  const p3 = CR.savePaper({
    citeKey: "oppenheim2010",
    entryType: "book",
    authors: "Alan V. Oppenheim and Ronald W. Schafer",
    title: "Discrete-Time Signal Processing",
    venue: "Prentice Hall",
    year: "2010",
    readStatus: "to-read",
  });
  const p4 = CR.savePaper({
    citeKey: "many2023",
    entryType: "article",
    authors: "A. One and B. Two and C. Three and D. Four and E. Five and F. Six and G. Seven",
    title: "Wide-Bandgap Devices",
    venue: "IEEE Access",
    year: "2023",
    readStatus: "to-read",
  });

  assert.equal(
    CR.formatIeeeCitation(p1.id),
    'M. H. Rashid and N. Mohan, "Soft-Switching Buck Converter," IEEE Trans. Power Electron., vol. 39, no. 4, pp. 4100-4112, 2024, doi: 10.1109/TPEL.2024.1001.'
  );
  assert.equal(
    CR.formatIeeeCitation(p2.id),
    'J. A. Smith, J. Doe, and R. Roe, "Grid-Forming Inverter Control," in Proc. IEEE PES Gen. Meet., 2025, pp. 1-5.'
  );
  assert.equal(
    CR.formatIeeeCitation(p3.id),
    "A. V. Oppenheim and R. W. Schafer, Discrete-Time Signal Processing. Prentice Hall, 2010."
  );
  assert.equal(
    CR.formatIeeeCitation(p4.id),
    'A. One et al., "Wide-Bandgap Devices," IEEE Access, 2023.'
  );

  const summary = CR.researchSummary();
  assert.equal(summary.total, 4);
  assert.equal(summary.read, 1);
  assert.equal(summary.reading, 1);
  assert.equal(summary.toRead, 2);
  close(summary.completionPct, 25); // (1 / 4) * 100 = 25

  const md = CR.exportLiteratureReviewMarkdown();
  assert.ok(md.includes("# Literature Review"));
  assert.ok(md.includes("Papers: 4 | Read: 1 | Reading: 1 | To read: 2 (25.0% read)"));
  assert.ok(md.includes("| rashid2024 | Muhammad H. Rashid and Ned Mohan | 2024 | Soft-Switching Buck Converter | IEEE Trans. Power Electron. | Read | dc-dc, soft-switching | Efficiency 96.4% \\| ZVS range Next line |"));
});

test("invalid inputs, unsafe URLs, malformed BibTeX, and invalid backups throw or sanitize safely", () => {
  const { window } = setup();
  const CR = window.CareerResearch;

  assert.throws(() => CR.saveSkill({ name: "  ", level: 3 }), /Skill name/i);
  assert.throws(() => CR.saveSkill({ name: "MATLAB", level: 0 }), /1 to 5/);
  assert.throws(() => CR.saveSkill({ name: "MATLAB", level: 6 }), /1 to 5/);
  assert.throws(() => CR.saveSkill({ name: "MATLAB", level: 3.5 }), /1 to 5/);

  assert.throws(() => CR.saveApplication({ title: "Intern", type: "freelance" }), /Application type/i);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", status: "unknown" }), /Application status/i);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", deadline: "2026-02-30" }), /calendar date/i);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", deadline: "31-12-2026" }), /YYYY-MM-DD/);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", link: "javascript:alert(1)" }), /http:\/\/ or https:\/\//);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", link: "data:text/html,hi" }), /http:\/\/ or https:\/\//);
  assert.throws(() => CR.saveApplication({ title: "Intern", type: "internship", link: "not a url" }), /spaces|valid http/i);

  assert.throws(() => CR.savePaper({ title: "Paper", year: "1799" }), /1800 and 2100/);
  assert.throws(() => CR.savePaper({ title: "Paper", year: "abcd" }), /1800 and 2100/);
  assert.throws(() => CR.savePaper({ title: "Paper", readStatus: "skimmed" }), /Read status/i);
  assert.throws(() => CR.savePaper({ title: "Paper", url: "file:///C:/secret.pdf" }), /http:\/\/ or https:\/\//);
  assert.throws(() => CR.exportLiteratureReviewMarkdown([]), /at least one paper/i);
  assert.throws(() => CR.exportBibtex([]), /at least one paper/i);

  assert.throws(() => CR.parseBibtex("   "), /at least one BibTeX/i);
  assert.throws(() => CR.parseBibtex("a".repeat(100001)), /100000 characters/);
  assert.throws(() => CR.parseBibtex("@article{k1, title = {Unclosed"), /Unclosed '{'/);
  assert.throws(() => CR.parseBibtex('@article{k1, title = "Unclosed}'), /Unclosed quote/);
  assert.throws(() => CR.parseBibtex("@article{k1}"), /missing a comma/i);
  assert.throws(() => CR.parseBibtex("@article{k1, author = {Doe}}"), /missing a title|required/i);
  assert.throws(() => CR.parseBibtex("@article{k1, title = {T}, url = {javascript:alert(1)}}"), /http:\/\/ or https:\/\//);

  assert.equal(CR.restoreBackup({ other: [] }), false);
  assert.equal(CR.restoreBackup({ skills: "bad" }), false);

  const ok = CR.restoreBackup({
    skills: [{ id: "s1", name: "PCB", level: 4 }],
    applications: [{ id: "a1", title: "Lab Intern", type: "internship", status: "applied", link: "javascript:alert(1)" }],
    cvProfile: { name: "Test User" },
    papers: [{ id: "p1", title: "Paper", url: "file:///C:/test.pdf", readStatus: "read" }],
  });
  assert.equal(ok, true);
  assert.equal(CR.listApplications()[0].link, "");
  assert.equal(CR.listPapers()[0].url, "");
});

test("app backup export and import preserve CareerResearch data and keep legacy imports safe", () => {
  let exportedText = "";
  class FakeBlob {
    constructor(parts) { exportedText = parts.join(""); }
  }
  const env = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "career-research.js"],
    globals: {
      Blob: FakeBlob,
      crypto: { randomUUID: () => "app-cr-" + Math.random().toString(36).slice(2, 8) },
    },
  });
  const CR = env.window.CareerResearch;
  CR.saveSkill({ name: "Control Systems", level: 5, evidence: "EEE 317" });
  CR.saveApplication({ title: "Summer Research", type: "higher study", deadline: "2026-12-25", status: "applied" });
  CR.saveCvProfile({ name: "Taseen", education: "BUET EEE" });
  CR.savePaper({ title: "Grid Control", authors: "A. Author", year: "2025", readStatus: "read" });

  env.window.__BSD_TEST__.exportData();
  const backupObj = JSON.parse(exportedText);
  assert.equal(backupObj.careerResearch.skills.length, 1);
  assert.equal(backupObj.careerResearch.applications.length, 1);
  assert.equal(backupObj.careerResearch.cvProfile.name, "Taseen");
  assert.equal(backupObj.careerResearch.papers.length, 1);

  const target = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "career-research.js"],
    globals: {
      FileReader: class {
        readAsText() { this.onload({ target: { result: exportedText } }); }
      },
    },
  });
  target.window.__BSD_TEST__.importData({});
  assert.equal(target.window.CareerResearch.listSkills()[0].name, "Control Systems");
  assert.equal(target.window.CareerResearch.listApplications()[0].type, "higher study");
  assert.equal(target.window.CareerResearch.getCvProfile().education, "BUET EEE");
  assert.equal(target.window.CareerResearch.listPapers()[0].title, "Grid Control");

  const withoutCr = JSON.parse(exportedText);
  delete withoutCr.careerResearch;
  const legacyText = JSON.stringify(withoutCr);
  const legacyTarget = boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "career-research.js"],
    globals: {
      FileReader: class {
        readAsText() { this.onload({ target: { result: legacyText } }); }
      },
    },
  });
  legacyTarget.window.CareerResearch.saveSkill({ name: "Existing Skill", level: 3 });
  legacyTarget.window.__BSD_TEST__.importData({});
  assert.equal(legacyTarget.window.CareerResearch.listSkills()[0].name, "Existing Skill");
});
