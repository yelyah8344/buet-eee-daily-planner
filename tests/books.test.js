"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

const chapters = ["10. First in manifest", "02. Second in manifest"].map(title => ({
  key: "L2-T2/EEE 205/" + title + ".pdf", term: "L-2 T-2", course: "EEE 205", title, size: 1,
}));

function setup(web = true) {
  const listeners = new Map();
  function node() {
    const events = new Map();
    return {
      children: [], hidden: true, isConnected: true, focused: false,
      append(...children) { this.children.push(...children); },
      replaceChildren(...children) { this.children = children; this.value = children[0]?.value; },
      addEventListener(name, fn) { events.set(name, fn); },
      click() { return events.get("click")(); },
      closest() { return this; },
      focus() { this.focused = true; },
    };
  }
  const ids = new Map(["course-books", "books-term", "books-course", "books-chapters", "books-status"].map(id => [id, node()]));
  const bytes = new ArrayBuffer(1);
  const opened = [];
  const views = [];
  let access = "signed-out";
  let fileStatus = 200;
  const document = {
    readyState: "loading",
    getElementById: id => ids.get(id),
    querySelectorAll: () => [],
    createElement: node,
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(event) {
      return Promise.all((listeners.get(event.type) || []).map(fn => fn(event)));
    },
  };
  const { window } = boot({
    scripts: ["command-palette.js", "books.js"],
    globals: {
      document, PLANNER_WEB: web, AbortController,
      Option: class { constructor(value) { this.value = value; } },
      PlannerAccount: {
        async fetchBooks({ bookKey }) {
          if (access === "signed-out") return null;
          if (access === "denied") return new Response(null, { status: 403 });
          if (bookKey === undefined) return Response.json(chapters);
          assert.equal(bookKey, chapters[0].key);
          return new Response(fileStatus === 200 ? bytes : null, { status: fileStatus });
        },
      },
      PlannerHandbookReader: { open: options => opened.push(options) },
      PlannerNav: { open: view => views.push(view) },
    },
  });
  return {
    window, ids, opened, views,
    session(state) {
      access = state;
      return document.dispatchEvent({ type: "planner:account-session" });
    },
    denyFile() { fileStatus = 403; },
  };
}

test("Books and its Ctrl+K entry appear only after the web session receives the manifest", async () => {
  const { window, ids, session, views } = setup();
  const panel = ids.get("course-books");
  const hasShortcut = () => window.CommandPalette.search("books").some(item => item.uid === "view:books");
  for (const state of ["signed-out", "denied"]) {
    await session(state);
    assert.equal(panel.hidden, true);
    assert.equal(hasShortcut(), false);
  }
  await session("allowed");
  assert.equal(panel.hidden, false);
  assert.equal(hasShortcut(), true);
  window.CommandPalette.jumpTo("view:books");
  assert.deepEqual(views, ["academics"]);
  assert.equal(panel.focused, true);
  const folders = ids.get("books-chapters").children;
  assert.equal(folders.length, 1);
  const [summary, list] = folders[0].children;
  assert.deepEqual(summary.children.map(part => part.textContent), ["EEE 205", "2 books"]);
  assert.deepEqual(list.children.map(row => row.children[0].textContent), chapters.map(chapter => chapter.title));

  const desktop = setup(false);
  await desktop.session("allowed");
  assert.equal(desktop.ids.get("course-books").hidden, true);
  assert.equal(desktop.window.CourseBooks, undefined);
});

test("Books passes in-memory bytes to the reader with downloads disabled and clears access on denial", async () => {
  const { window, ids, opened, session, denyFile } = setup();
  await session("allowed");
  const button = ids.get("books-chapters").children[0].children[1].children[0].children[0];
  await button.click();
  assert.equal(opened[0].data.byteLength, 1);
  assert.equal(opened[0].allowDownload, false);
  assert.equal(opened[0].signal.aborted, false);
  denyFile();
  await button.click();
  assert.equal(opened.length, 1);
  assert.equal(opened[0].signal.aborted, true);
  assert.equal(ids.get("course-books").hidden, true);
  assert.equal(window.CourseBooks.available(), false);
});
