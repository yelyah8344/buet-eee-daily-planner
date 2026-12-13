/* BSDStore: planner storage backed by a JSON file the Rust shell keeps in the
   app data folder (with rotating backups). Same sync API as localStorage.
   Every write is mirrored to localStorage, which is the fallback in the
   browser preview and lets an older app version still read the data. */
(function () {
  "use strict";

  const REV_KEY = "bsd_store_rev"; // localStorage-only marker, never saved to the file
  const boot = window.__BSD_STORE_BOOT__;
  const invoke = window.__TAURI__?.core?.invoke;
  const ls = (() => { try { return window.localStorage; } catch { return null; } })();

  function readLocal() {
    const out = new Map();
    if (!ls) return out;
    for (let i = 0; i < ls.length; i++) {
      const key = ls.key(i);
      if (key && key.startsWith("bsd_") && key !== REV_KEY) out.set(key, ls.getItem(key));
    }
    return out;
  }

  const lsRev = Number(ls?.getItem(REV_KEY)) || 0;
  const fileMode = Boolean(invoke && boot && boot.status !== "error");
  let data, rev, dirty = false, migrate = false, mirrorOk = true, source;

  if (fileMode && (boot.status === "ok" || boot.status === "recovered") && lsRev <= boot.rev) {
    data = new Map(Object.entries(boot.data));
    rev = boot.rev;
    source = boot.status === "ok" ? "file" : "backup";
    dirty = boot.status === "recovered"; // rewrite the main file from the good copy
    mirrorAll();
  } else {
    // No usable file yet (first run: migrate), or localStorage holds newer edits
    // (page reload, or the app closed before the last save finished).
    data = readLocal();
    rev = lsRev;
    source = "local";
    dirty = fileMode;
    migrate = fileMode && boot.status !== "ok" && boot.status !== "recovered";
  }

  // One-line notice for the status bar; empty when the load was routine.
  function bootNotice() {
    if (!boot) return "";
    if (boot.status === "error") return "Planner data is not being saved to a file: " + boot.message;
    if (boot.status !== "recovered" && boot.status !== "corrupt") return "";
    const head = "Your data file was damaged and was kept as " + boot.aside + ". ";
    if (source === "backup") return head + "Restored from " + boot.source + ".";
    if (data.size) return head + "Restored from the app's internal copy, which had your latest changes.";
    return head + "No readable copy was found, so the planner started empty. Use Import to restore a backup.";
  }
  const notice = bootNotice();

  function mirror(key, value) {
    if (!ls || !mirrorOk) return;
    try {
      if (value === null) ls.removeItem(key); else ls.setItem(key, value);
      ls.setItem(REV_KEY, String(rev));
    } catch {
      // A partial mirror must never look newer than the file.
      mirrorOk = false;
      try { ls.removeItem(REV_KEY); } catch {}
    }
  }

  function mirrorAll() {
    if (!ls) return;
    for (const [key, value] of data) mirror(key, value);
  }

  let saving = false, retryTimer = 0, inFlight;
  function report(message) {
    const text = "Could not save planner data: " + message;
    console.error(text);
    const status = document.getElementById("status");
    if (status) status.textContent = text;
    document.dispatchEvent(new CustomEvent("planner:storage-error", { detail: text }));
  }

  function persist() {
    if (saving) return inFlight;
    if (!fileMode || !dirty) return;
    saving = true;
    dirty = false;
    const wasMigrate = migrate;
    let failed = false;
    inFlight = invoke("storage_save", { data: Object.fromEntries(data), rev, migrate: wasMigrate })
      .then(() => { if (wasMigrate) migrate = false; return true; })
      .catch(error => {
        failed = true;
        dirty = true;
        report(String(error?.message || error));
        return false;
      })
      .finally(() => {
        saving = false;
        clearTimeout(retryTimer);
        if (failed) retryTimer = setTimeout(persist, 10000);
        else persist();
      });
    return inFlight;
  }

  function write(key, value) {
    key = String(key);
    if (value === null) { if (!data.has(key)) return; data.delete(key); }
    else {
      value = String(value);
      if (data.get(key) === value) return;
      data.set(key, value);
    }
    rev++;
    mirror(key, value);
    dirty = true;
    persist();
    // Account sync (website) listens for this to upload changes.
    try { document.dispatchEvent(new CustomEvent("planner:store-change", { detail: { key } })); } catch {}
  }

  async function replaceSnapshot(next, preserve) {
    const before = data, beforeRev = rev;
    const replacement = new Map([...before].filter(([key]) => preserve.has(key)));
    for (const [key, value] of Object.entries(next)) {
      if (key.startsWith("bsd_") && key !== REV_KEY && !preserve.has(key) && typeof value === "string") replacement.set(key, value);
    }
    data = replacement;
    rev++;
    if (!fileMode) {
      if (!ls) { data = before; rev = beforeRev; throw new Error("Local planner storage is unavailable."); }
      try {
        // Write updated values first so a quota error cannot delete unrelated records.
        for (const [key, value] of replacement) ls.setItem(key, value);
        for (const key of before.keys()) if (!replacement.has(key)) ls.removeItem(key);
        ls.setItem(REV_KEY, String(rev));
      } catch (error) {
        data = before; rev = beforeRev;
        for (const key of replacement.keys()) if (!before.has(key)) ls.removeItem(key);
        for (const [key, value] of before) ls.setItem(key, value);
        ls.setItem(REV_KEY, String(rev));
        throw error;
      }
      return;
    }
    dirty = true;
    // Drain the same serialized queue used by ordinary planner saves.
    while (dirty || saving) {
      if (await persist() === false) {
        if (data === replacement && rev === beforeRev + 1) { data = before; rev++; }
        throw new Error("The synced copy could not be saved on this PC.");
      }
    }
    for (const key of before.keys()) if (!data.has(key)) mirror(key, null);
    mirrorAll();
  }

  window.BSDStore = Object.freeze({
    getItem: key => (data.has(String(key)) ? data.get(String(key)) : null),
    setItem: (key, value) => write(key, value),
    removeItem: key => write(key, null),
    snapshot: () => Object.fromEntries(data),
    replaceSnapshot,
    status: () => ({ fileMode, boot: boot?.status || "none", source, notice, rev, pending: dirty || saving }),
    notice: () => notice
  });

  if (notice) console.warn(notice);
  persist();
})();
