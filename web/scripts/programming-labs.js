(function (root) {
  "use strict";

  const maxFiles = 200;
  const maxBytes = 200 * 1024;
  const encoder = new TextEncoder();
  const specs = {
    numeric: { key: "planner:numlab", list: "scripts" },
    cpp: { key: "planner:cpp-lab", list: "programs" }
  };

  function makeStore(kind, storage, events) {
    const { key, list } = specs[kind];
    const blank = () => ({ [list]: [], lastOpen: null });
    function validateBackup(data) {
      if (!data || !Array.isArray(data[list]) || data[list].length > maxFiles)
        throw new Error("Invalid lab library. Save up to 200 files per lab.");
      const names = new Set();
      const files = data[list].map(item => {
        if (!item || typeof item.name !== "string" || !item.name.trim() || item.name.length > 120 ||
            names.has(item.name) || typeof item.code !== "string" || typeof item.updated !== "number" ||
            !Number.isFinite(item.updated) || kind === "cpp" && (!["c", "cpp"].includes(item.lang) || typeof item.stdin !== "string"))
          throw new Error("Invalid saved lab file.");
        if (encoder.encode(item.code).length + (kind === "cpp" ? encoder.encode(item.stdin).length : 0) > maxBytes)
          throw new Error("A saved lab file can hold up to 200 KB.");
        names.add(item.name);
        const { name, code, updated, lang, stdin } = item;
        return kind === "cpp" ? { name, code, updated, lang, stdin } : { name, code, updated };
      });
      if (data.lastOpen !== null && !names.has(data.lastOpen)) throw new Error("Invalid last open lab file.");
      return { [list]: files, lastOpen: data.lastOpen };
    }
    function getBackup() {
      const raw = storage.getItem(key);
      return raw === null ? blank() : validateBackup(JSON.parse(raw));
    }
    function restoreBackup(data, fromImport = false) {
      storage.setItem(key, JSON.stringify(validateBackup(data)));
      if (fromImport) events?.dispatchEvent(new Event(key + "-restored"));
    }
    return { key, list, getBackup, restoreBackup, validateBackup };
  }

  if (typeof module === "object" && module.exports) {
    module.exports = { makeStore };
    return;
  }

  const numeric = makeStore("numeric", localStorage, document);
  const cpp = makeStore("cpp", localStorage, document);
  const byId = id => document.getElementById(id);
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  function download(name, url) {
    if (!url) return;
    const link = el("a");
    link.href = url;
    link.download = name;
    link.click();
  }
  function textDownload(name, text) {
    const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
    download(name, url);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function editor(textarea, gutter) {
    let lineCount = 0;
    function sync() {
      const count = textarea.value.split("\n").length;
      if (count !== lineCount) {
        gutter.textContent = Array.from({ length: count }, (_, i) => i + 1).join("\n");
        lineCount = count;
      }
      gutter.scrollTop = textarea.scrollTop;
    }
    textarea.addEventListener("input", sync);
    textarea.addEventListener("scroll", sync);
    textarea.addEventListener("keydown", e => {
      if (e.key !== "Tab" || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      textarea.setRangeText("    ", textarea.selectionStart, textarea.selectionEnd, "end");
      sync();
    });
    function jump(line, col = 1) {
      const lines = textarea.value.split("\n");
      const row = Math.min(lines.length, Math.max(1, line));
      const start = lines.slice(0, row - 1).reduce((sum, next) => sum + next.length + 1, 0);
      const from = start + Math.min(lines[row - 1].length, Math.max(0, col - 1));
      textarea.focus();
      textarea.setSelectionRange(from, start + lines[row - 1].length);
      const lineHeight = parseFloat(getComputedStyle(textarea).lineHeight);
      textarea.scrollTop = Math.max(0, (row - 3) * lineHeight);
      sync();
    }
    sync();
    return { sync, jump };
  }

  function library({ store, panel, examples, current, open, status }) {
    const saved = panel.querySelector("[data-code-saved]");
    const examplePicker = panel.querySelector("[data-code-examples]");
    let active = null;
    let baseline = "";
    const snapshot = () => JSON.stringify(current());
    function apply(item) {
      active = item?.name ?? null;
      open(item);
      baseline = snapshot();
    }
    function discard() {
      return snapshot() === baseline || confirm("Discard edits to the current file?");
    }
    function read() {
      try { return store.getBackup(); }
      catch (error) { status(error.message); return null; }
    }
    function list(state) {
      saved.replaceChildren(new Option("Open saved file", ""));
      for (const item of state[store.list]) saved.append(new Option(item.name, item.name));
      saved.value = active ?? "";
    }
    function load(state, name) {
      const item = state[store.list].find(item => item.name === name);
      state.lastOpen = item?.name ?? null;
      store.restoreBackup(state);
      apply(item);
      list(state);
    }
    function update(action) {
      const state = read();
      if (!state) return;
      try { action(state); }
      catch (error) { status(error.name === "QuotaExceededError" ? "Browser storage is full. Export the file to keep a copy." : error.message); }
    }
    function nameFor(question, value) {
      const input = prompt(question, value ?? "");
      return input?.trim();
    }
    function save(state, rename = false) {
      if (rename && !active) { status("Save the file before renaming it."); return; }
      const name = rename || !active ? nameFor(rename ? "Rename file" : "Save file as", active) : active;
      if (!name) return;
      if (state[store.list].some(item => item.name === name && item.name !== active)) {
        status("A saved file already uses that name."); return;
      }
      const item = { ...current(), name, updated: Date.now() };
      const index = state[store.list].findIndex(item => item.name === active);
      if (index < 0) state[store.list].push(item);
      else state[store.list][index] = item;
      state.lastOpen = name;
      store.restoreBackup(state);
      active = name;
      baseline = snapshot();
      list(state);
      status("Saved " + name);
    }
    panel.querySelector("[data-code-new]").onclick = () => update(state => { if (discard()) load(state, null); });
    panel.querySelector("[data-code-save]").onclick = () => update(state => save(state));
    panel.querySelector("[data-code-rename]").onclick = () => update(state => save(state, true));
    panel.querySelector("[data-code-delete]").onclick = () => update(state => {
      if (!active || !confirm("Delete " + active + "?")) return;
      state[store.list] = state[store.list].filter(item => item.name !== active);
      load(state, null);
      status("Saved file deleted.");
    });
    saved.onchange = () => update(state => {
      if (discard() && saved.value) load(state, saved.value);
      else saved.value = active ?? "";
    });
    for (const label of Object.keys(examples)) examplePicker.append(new Option(label, label));
    examplePicker.onchange = () => update(state => {
      const example = examples[examplePicker.value];
      examplePicker.value = "";
      if (!example || !discard()) return;
      state.lastOpen = null;
      store.restoreBackup(state);
      apply({ ...example, name: null });
      list(state);
    });
    function restore() {
      const state = read();
      apply(state?.[store.list].find(item => item.name === state.lastOpen));
      if (state) list(state);
    }
    document.addEventListener(store.key + "-restored", restore);
    restore();
    return {
      name: () => active,
      openDraft(item) {
        if (!discard()) return;
        update(state => {
          load(state, null);
          open(item);
        });
      }
    };
  }

  function init() {
    const section = byId("view-programming");
    if (!section) return;
    const tabs = [...section.querySelectorAll("[data-code-tab]")];
    let selected = "numeric";
    function select(kind, activate = true) {
      selected = kind;
      tabs.forEach(tab => {
        const on = tab.dataset.codeTab === kind;
        tab.setAttribute("aria-selected", String(on));
        tab.tabIndex = on ? 0 : -1;
        byId(tab.getAttribute("aria-controls")).hidden = !on;
      });
      if (activate && section.classList.contains("active")) {
        if (kind === "numeric") window.NumericCodeLab.open();
        else window.CppCodeLab.open();
      }
    }
    tabs.forEach((tab, i) => {
      tab.addEventListener("click", () => select(tab.dataset.codeTab));
      tab.addEventListener("keydown", e => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        e.preventDefault();
        const next = tabs[e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + 1) % tabs.length];
        select(next.dataset.codeTab);
        next.focus();
      });
    });
    document.addEventListener("planner:view", e => { if (e.detail === "programming") select(selected); });
    root.ProgrammingLabs.select = select;
    select(selected);
  }

  root.ProgrammingLabs = { numeric, cpp, el, editor, library, download, textDownload };
  document.addEventListener("DOMContentLoaded", init);
})(globalThis);
