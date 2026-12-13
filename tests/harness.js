// Loads the real frontend scripts into a Node vm with a stub DOM, so tests run
// the shipped code (no copies, no bundler, no npm test deps).
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SCRIPTS_DIR = path.join(__dirname, "..", "web", "scripts");

// A stub that absorbs any DOM access: every property is another stub, calls
// return stubs, it iterates as empty and stringifies as "".
function stub() {
  const cache = new Map();
  const target = function () {};
  return new Proxy(target, {
    get(_, prop) {
      if (prop === Symbol.toPrimitive) return () => "";
      if (prop === Symbol.iterator) return function* () {};
      if (prop === "then") return undefined;
      if (prop === "length") return 0;
      if (prop === "checked" || prop === "disabled") return false;
      if (cache.has(prop)) return cache.get(prop);
      const child = stub();
      cache.set(prop, child);
      return child;
    },
    set(_, prop, value) { cache.set(prop, value); return true; },
    apply() { return stub(); },
    construct() { return stub(); },
  });
}

class MemoryStorage {
  constructor(seed = {}) { this.map = new Map(Object.entries(seed)); }
  get length() { return this.map.size; }
  key(i) { return [...this.map.keys()][i] ?? null; }
  getItem(k) { return this.map.has(k) ? this.map.get(k) : null; }
  setItem(k, v) { this.map.set(k, String(v)); }
  removeItem(k) { this.map.delete(k); }
  clear() { this.map.clear(); }
}

// Boots bsd-store, planner-tools, sessional, app, cgpa, planner-actions and assistant in one
// context. Returns the window plus the hooks app.js hands to the assistant.
function boot({ storage = {}, scripts, globals = {} } = {}) {
  const listeners = new Map();
  const captured = {};
  const document = stub();
  document.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, []);
    listeners.get(type).push(fn);
  };
  document.dispatchEvent = event => {
    if (event && event.type === "planner:assistant-data") Object.assign(captured, event.detail);
    for (const fn of listeners.get(event?.type) || []) fn(event);
    return true;
  };

  const localStorage = new MemoryStorage(storage);
  const window = {
    localStorage, document,
    addEventListener() {}, removeEventListener() {},
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    // Unref timers so a pending retry (bsd-store) never keeps the test process alive.
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), clearTimeout, setInterval: () => 0, clearInterval() {},
    requestAnimationFrame: () => 0,
  };
  class CustomEvent { constructor(type, init) { this.type = type; this.detail = init?.detail; } }
  class Event { constructor(type) { this.type = type; } }
  const context = vm.createContext(Object.assign(window, {
    window, self: window, globalThis: window, console, structuredClone,
    CustomEvent, Event, Notification: stub(), Option: function () { return stub(); }, Image: function () { return stub(); }, navigator: { userAgent: "node" },
    location: { href: "file:///index.html", search: "" },
    alert() {}, confirm: () => true, prompt: () => null,
    getComputedStyle: () => stub(), ResizeObserver: class { observe() {} },
    MutationObserver: class { observe() {} }, IntersectionObserver: class { observe() {} },
    Blob: class {}, URL: Object.assign(function () {}, { createObjectURL: () => "", revokeObjectURL() {} }),
  }, globals));

  const files = scripts || ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "cgpa.js", "planner-actions.js", "assistant-nlu.js", "assistant.js"];
  for (const file of files) {
    vm.runInContext(fs.readFileSync(path.join(SCRIPTS_DIR, file), "utf8"), context, { filename: file });
  }
  return { window, localStorage, snapshot: captured.snapshot, apply: captured.apply };
}

module.exports = { boot, stub, MemoryStorage };
