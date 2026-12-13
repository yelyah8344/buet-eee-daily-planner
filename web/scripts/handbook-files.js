/* Device-local PDFs for Study in both builds. Uses the website's existing IndexedDB format. */
(function () {
  "use strict";
  const MAX_HANDBOOK_BYTES = 200 * 1024 * 1024;
  let dbPromise = null;
  function db() {
    if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
      const req = indexedDB.open("buet-planner-web", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error("This browser blocked local storage for the planner."));
    });
    return dbPromise;
  }
  async function idb(mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error || new Error("Local storage failed."));
    });
  }
  const idbGet = key => idb("readonly", s => s.get(key));
  const idbSet = (key, value) => idb("readwrite", s => s.put(value, key));
  const idbKeys = () => idb("readonly", s => s.getAllKeys());
  const handbookId = course => "handbook:" + String(course || "").replace(/\s+/g, "").toUpperCase();
  window.PlannerHandbookFiles = Object.freeze({
    async add(files) {
      const saved = [];
      for (const file of files) {
        const code = file.name.replace(/\.pdf$/i, "").replace(/\s+/g, "").toUpperCase();
        if (!/\.pdf$/i.test(file.name) || !/^[A-Z]{2,5}\d{3}$/.test(code)) continue;
        if (file.size > MAX_HANDBOOK_BYTES) continue;
        await idbSet(handbookId(code), await file.arrayBuffer());
        saved.push(code);
      }
      return saved;
    },
    async list() {
      return (await idbKeys()).filter(k => String(k).startsWith("handbook:")).map(k => String(k).slice(9)).sort();
    },
    read: code => idbGet(handbookId(code)),
  });
})();
