// bsd-store.js: file-backed storage with a localStorage mirror.
"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const tick = () => new Promise(resolve => setImmediate(resolve));

function store({ bootData, storage = {}, failSave = false } = {}) {
  const saves = [];
  const invoke = async (cmd, args) => {
    assert.equal(cmd, "storage_save");
    saves.push(JSON.parse(JSON.stringify(args)));
    if (failSave) throw new Error("disk full");
  };
  const globals = bootData === undefined ? {} : { __BSD_STORE_BOOT__: bootData, __TAURI__: { core: { invoke } } };
  const h = boot({ storage, scripts: ["bsd-store.js"], globals });
  return { S: h.window.BSDStore, ls: h.localStorage, saves };
}

test("browser preview: localStorage only, no saves", async () => {
  const { S, ls, saves } = store({ storage: { bsd_x_v1: "1", other: "y" } });
  assert.equal(S.getItem("bsd_x_v1"), "1");
  assert.equal(S.getItem("other"), null, "only bsd_ keys are loaded");
  S.setItem("bsd_y_v1", 2);
  assert.equal(ls.getItem("bsd_y_v1"), "2");
  assert.equal(S.status().fileMode, false);
  await tick();
  assert.equal(saves.length, 0);
});

test("first run migrates localStorage into the file", async () => {
  const { S, saves } = store({ bootData: { status: "missing", rev: 0, data: {} }, storage: { bsd_x_v1: "old" } });
  await tick();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].migrate, true);
  assert.deepEqual(saves[0].data, { bsd_x_v1: "old" });
  assert.equal(S.getItem("bsd_x_v1"), "old");
});

test("file data wins when it is at least as new, and is mirrored", async () => {
  const { S, ls, saves } = store({
    bootData: { status: "ok", rev: 5, data: { bsd_x_v1: "file" } },
    storage: { bsd_x_v1: "stale", bsd_store_rev: "3" },
  });
  assert.equal(S.getItem("bsd_x_v1"), "file");
  assert.equal(ls.getItem("bsd_x_v1"), "file");
  await tick();
  assert.equal(saves.length, 0, "nothing dirty, nothing saved");
});

test("newer localStorage edits win over the file", async () => {
  const { S, saves } = store({
    bootData: { status: "ok", rev: 2, data: { bsd_x_v1: "file" } },
    storage: { bsd_x_v1: "newer", bsd_store_rev: "4" },
  });
  assert.equal(S.getItem("bsd_x_v1"), "newer");
  await tick();
  assert.equal(saves.length, 1);
  assert.equal(saves[0].migrate, false);
  assert.equal(saves[0].rev, 4);
});

test("recovered file is rewritten from the good copy", async () => {
  const { saves } = store({ bootData: { status: "recovered", rev: 7, data: { bsd_x_v1: "backup" } } });
  await tick();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].data, { bsd_x_v1: "backup" });
});

test("writes bump rev, skip no-op writes, and removeItem deletes", async () => {
  const { S, ls, saves } = store({ bootData: { status: "ok", rev: 1, data: {} } });
  S.setItem("bsd_a_v1", "1");
  await tick();
  S.setItem("bsd_a_v1", "1");
  await tick();
  assert.equal(saves.length, 1, "same value is not saved again");
  assert.equal(S.status().rev, 2);
  S.removeItem("bsd_a_v1");
  await tick();
  assert.equal(S.getItem("bsd_a_v1"), null);
  assert.equal(ls.getItem("bsd_a_v1"), null);
  assert.deepEqual(saves.at(-1).data, {});
  assert.equal(ls.getItem("bsd_store_rev"), "3");
});

test("a failed save keeps the data pending", async () => {
  const { S } = store({ bootData: { status: "ok", rev: 1, data: {} }, failSave: true });
  S.setItem("bsd_a_v1", "1");
  await tick(); await tick();
  assert.equal(S.status().pending, true);
  assert.equal(S.getItem("bsd_a_v1"), "1");
});

test("sync replacement saves a single desktop snapshot and mirrors deletions", async () => {
  const { S, ls, saves } = store({
    bootData: { status: "ok", rev: 5, data: { bsd_old: "remove", bsd_device_only: "local" } },
  });
  await S.replaceSnapshot({ bsd_new: "remote", bsd_device_only: "ignored" }, new Set(["bsd_device_only"]));
  assert.deepEqual(saves.map(x => [x.rev, x.data]), [[6, { bsd_device_only: "local", bsd_new: "remote" }]]);
  assert.equal(ls.getItem("bsd_old"), null);
  assert.equal(ls.getItem("bsd_store_rev"), "6");
  assert.equal(S.status().pending, false);
});

test("sync replacement retains the local snapshot when desktop storage fails", async () => {
  const { S, ls } = store({
    bootData: { status: "ok", rev: 3, data: { bsd_original: "local" } }, failSave: true,
  });
  await assert.rejects(S.replaceSnapshot({ bsd_original: "remote" }, new Set()), /could not be saved/);
  assert.equal(S.getItem("bsd_original"), "local");
  assert.equal(ls.getItem("bsd_original"), "local");
});

test("recovery notice names the backup when the backup is used", async () => {
  const { S } = store({ bootData: { status: "recovered", rev: 3, data: { bsd_x_v1: "b" },
    source: "C:\\d\\planner-data.prev.json", aside: "C:\\d\\planner-data.corrupt-1.json" } });
  assert.equal(S.status().source, "backup");
  assert.match(S.notice(), /kept as C:\\d\\planner-data\.corrupt-1\.json/);
  assert.match(S.notice(), /Restored from C:\\d\\planner-data\.prev\.json/);
});

test("recovery prefers newer localStorage and says so truthfully", async () => {
  const { S, saves } = store({
    bootData: { status: "recovered", rev: 0, data: { bsd_x_v1: "old" },
      source: "C:\\d\\planner-data.prev.json", aside: "C:\\d\\planner-data.corrupt-1.json" },
    storage: { bsd_x_v1: "newer", bsd_store_rev: "1" },
  });
  assert.equal(S.getItem("bsd_x_v1"), "newer");
  assert.equal(S.status().source, "local");
  assert.doesNotMatch(S.notice(), /prev\.json/);
  assert.match(S.notice(), /internal copy/);
  await tick();
  assert.equal(saves.length, 1);
  assert.deepEqual(saves[0].data, { bsd_x_v1: "newer" });
});

test("corrupt file with nothing to recover says the planner started empty", async () => {
  const { S } = store({ bootData: { status: "corrupt", aside: "C:\\d\\x.json" } });
  assert.match(S.notice(), /started empty/);
});

test("routine loads have no notice", async () => {
  const { S } = store({ bootData: { status: "ok", rev: 1, data: {} } });
  assert.equal(S.notice(), "");
});
