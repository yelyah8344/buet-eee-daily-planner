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
      tx.onabort = () => reject(tx.error || new Error("Local storage failed."));
    });
  }
  const idbGet = key => idb("readonly", s => s.get(key));
  const idbSet = (key, value) => idb("readwrite", s => s.put(value, key));
  const idbKeys = () => idb("readonly", s => s.getAllKeys());
  const libraryKey = id => "library:metadata:" + id;
  const sourceKey = id => "library:source:" + id;
  const readingKey = id => "library:reading:" + id;
  const validPage = page => Number.isSafeInteger(page) && page > 0;
  const freshReading = () => ({ lastPage: 1, annotations: {} });

  // Read and update a document's reading state within one transaction so tabs can edit independently.
  async function updateReading(id, apply, openedAt) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction("kv", "readwrite");
      const store = tx.objectStore("kv");
      const request = store.get(readingKey(id));
      let updated = null;
      request.onsuccess = () => {
        if (!request.result) return;
        updated = apply(request.result);
        store.put(updated, readingKey(id));
        if (openedAt) {
          const metadata = store.get(libraryKey(id));
          metadata.onsuccess = () => {
            if (metadata.result) store.put({ ...metadata.result, lastOpened: openedAt }, libraryKey(id));
          };
        }
      };
      tx.oncomplete = () => updated ? resolve(updated) : reject(new Error("This PDF is no longer in the library."));
      tx.onabort = () => reject(tx.error || new Error("Could not save the reading changes."));
    });
  }

  window.PlannerLibraryFiles = Object.freeze({
    metadata: id => idbGet(libraryKey(id)),
    read: id => idbGet(sourceKey(id)),
    reading: async id => await idbGet(readingKey(id)) || freshReading(),
    setPage: (id, page, lastOpened) => {
      if (!validPage(page)) return Promise.reject(new Error("Invalid page."));
      return updateReading(id, state => ({ ...state, lastPage: page }), lastOpened);
    },
    setAnnotation: (id, page, change) => {
      if (!validPage(page)) return Promise.reject(new Error("Invalid page."));
      return updateReading(id, state => {
        const annotations = { ...state.annotations };
        const current = annotations[page] || {};
        const bookmark = change.bookmark ?? !!current.bookmark;
        const note = (change.note ?? current.note ?? "").trim().slice(0, 2000);
        if (bookmark || note) annotations[page] = { bookmark, note };
        else delete annotations[page];
        return { ...state, annotations };
      });
    },
  });

  let bundledList = null;
  function bundled() {
    if (!window.PLANNER_WEB) return Promise.resolve([]);
    if (!bundledList) bundledList = fetch("handbooks/index.json")
      .then(r => (r.ok ? r.json() : []))
      .then(list => (Array.isArray(list) ? list.map(String) : []))
      .catch(() => { bundledList = null; return []; });
    return bundledList;
  }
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
    // A PDF the learner added wins; the website then falls back to the handbooks it ships
    // (handbooks/index.json lists them, since a missing file would come back as index.html).
    async read(code) {
      const own = await idbGet(handbookId(code));
      if (own || !window.PLANNER_WEB) return own;
      const id = handbookId(code).slice(9);
      if (!(await bundled()).includes(id)) return null;
      const res = await fetch("handbooks/" + id + ".pdf");
      return res.ok ? res.arrayBuffer() : null;
    },
    // Course codes the website ships a handbook for ([] in the Windows app).
    bundled: () => bundled(),
  });
})();
