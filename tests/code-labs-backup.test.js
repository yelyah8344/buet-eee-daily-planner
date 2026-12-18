"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { boot, MemoryStorage } = require("./harness");
const { makeStore } = require("../web/scripts/programming-labs");

const scripts = ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "programming-labs.js"];
const numeric = { scripts: [{ name: "RC", code: "t = 0:3;", updated: 1 }], lastOpen: "RC" };
const cpp = { programs: [{ name: "Sum", lang: "c", code: "int main(void) { return 0; }", stdin: "3\n1 2 3", updated: 2 }], lastOpen: "Sum" };
const plain = value => JSON.parse(JSON.stringify(value));
class FileReader { readAsText(file) { this.onload({ target: { result: file } }); } }

test("ordinary planner backups export and restore both saved lab libraries", () => {
  let serialized;
  class Blob { constructor(parts) { serialized = parts.join(""); } }
  const { window } = boot({ scripts, globals: { Blob, TextEncoder } });
  window.ProgrammingLabs.numeric.restoreBackup(numeric);
  window.ProgrammingLabs.cpp.restoreBackup(cpp);
  window.__BSD_TEST__.exportData();
  const backup = JSON.parse(serialized);
  assert.deepEqual(backup["planner:numlab"], numeric);
  assert.deepEqual(backup["planner:cpp-lab"], cpp);

  const { window: fresh } = boot({ scripts, globals: { FileReader, TextEncoder } });
  let restored = 0;
  for (const key of ["planner:numlab", "planner:cpp-lab"])
    fresh.document.addEventListener(key + "-restored", () => { restored++; });
  fresh.__BSD_TEST__.importData(serialized);
  assert.deepEqual(plain(fresh.ProgrammingLabs.numeric.getBackup()), numeric);
  assert.deepEqual(plain(fresh.ProgrammingLabs.cpp.getBackup()), cpp);
  assert.equal(restored, 2);

  const legacy = { ...backup };
  delete legacy["planner:numlab"];
  delete legacy["planner:cpp-lab"];
  fresh.__BSD_TEST__.importData(JSON.stringify(legacy));
  assert.equal(restored, 2);
  assert.deepEqual(plain(fresh.ProgrammingLabs.cpp.getBackup()), cpp);
});

test("both libraries enforce 200 entries and 200 KiB per program in UTF-8", () => {
  for (const [kind, list, state] of [["numeric", "scripts", numeric], ["cpp", "programs", cpp]]) {
    const store = makeStore(kind, new MemoryStorage());
    const template = state[list][0];
    const items = Array.from({ length: 200 }, (_, i) => ({ ...template, name: "File " + i }));
    const exact = { ...state, lastOpen: null, [list]: items };
    assert.equal(store.validateBackup(exact)[list].length, 200);
    assert.throws(() => store.validateBackup({ ...exact, [list]: [...items, template] }), /up to 200 files/);
    const code = "é".repeat(100 * 1024);
    const atCap = { ...template, code, ...(kind === "cpp" ? { stdin: "" } : {}) };
    assert.doesNotThrow(() => store.validateBackup({ ...state, [list]: [atCap] }));
    const overCap = kind === "cpp" ? { ...atCap, stdin: "1" } : { ...atCap, code: code + "1" };
    assert.throws(() => store.restoreBackup({ ...state, [list]: [overCap] }), /200 KB/);
    assert.deepEqual(store.getBackup(), { [list]: [], lastOpen: null });
  }
});

test("planner validates both lab payloads before restoring either", () => {
  let serialized;
  class Blob { constructor(parts) { serialized = parts.join(""); } }
  const { window } = boot({ scripts, globals: { Blob, FileReader, TextEncoder } });
  window.ProgrammingLabs.numeric.restoreBackup(numeric);
  window.ProgrammingLabs.cpp.restoreBackup(cpp);
  window.__BSD_TEST__.exportData();
  const bad = JSON.parse(serialized);
  bad["planner:numlab"] = { scripts: [], lastOpen: null };
  bad["planner:cpp-lab"].programs[0].lang = "python";
  window.__BSD_TEST__.importData(JSON.stringify(bad));
  assert.deepEqual(plain(window.ProgrammingLabs.numeric.getBackup()), numeric);
  assert.deepEqual(plain(window.ProgrammingLabs.cpp.getBackup()), cpp);
});
