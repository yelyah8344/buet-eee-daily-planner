/* Handbook reader: a full-screen PDF viewer (PDF.js) for the Study tab, in both builds.
   PlannerHandbookReader.open({ title, fileName, data, page, findPage }) — data is the PDF's bytes;
   findPage(pdf) may return the page to open at (looked up after the document loads). */
(function () {
  "use strict";
  const asset = path => new URL("vendor/pdfjs/" + path, location.href).href;
  let pdfjsPromise = null;
  function pdfjs() {
    if (!pdfjsPromise) pdfjsPromise = import(asset("pdf.min.mjs")).then(lib => {
      if (!lib.GlobalWorkerOptions.workerSrc) lib.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
      return lib;
    }).catch(error => { pdfjsPromise = null; throw error; });
    return pdfjsPromise;
  }
  async function loadDocument(data) {
    const lib = await pdfjs();
    return lib.getDocument({
      data,
      cMapUrl: asset("cmaps/"), standardFontDataUrl: asset("standard_fonts/"),
      wasmUrl: asset("wasm/"), iccUrl: asset("iccs/"), isEvalSupported: false,
    });
  }
  const el = (tag, className, text) => {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
  };
  const btn = (label, title, onClick) => {
    const b = el("button", "hbr-btn", label);
    b.type = "button"; b.title = title; b.setAttribute("aria-label", title);
    b.addEventListener("click", onClick);
    return b;
  };

  function pageNotes({ annotations, update, notebook }, goTo, pageCount) {
    const details = el("details", "hbr-notes");
    const summary = el("summary", "", "Page notes and bookmarks");
    const bookmark = btn("Bookmark page", "Bookmark page", () => save({ bookmark: !annotations[page]?.bookmark }));
    const label = el("label", "hbr-note-label");
    const heading = el("span");
    const input = el("textarea");
    input.rows = 2;
    input.maxLength = 2000;
    label.append(heading, input);
    const saveButton = btn("Save note", "Save note", () => save({ note: input.value }));
    const status = el("p", "cgpa-hint");
    status.setAttribute("role", "status");
    const entries = el("div", "planner-actions hbr-note-links");
    const drafts = new Map();
    let page = 0, saving = false;
    input.addEventListener("input", () => drafts.set(page, input.value));
    details.append(summary, label, bookmark, saveButton);
    if (notebook) details.append(btn("Create notebook page", "Create notebook page", () => {
      if (page && notebook(page, input.value)) close();
    }));
    details.append(status, entries);

    function render() {
      heading.textContent = "Note for page " + page;
      input.value = drafts.get(page) ?? annotations[page]?.note ?? "";
      bookmark.setAttribute("aria-pressed", String(!!annotations[page]?.bookmark));
      bookmark.textContent = annotations[page]?.bookmark ? "Remove bookmark" : "Bookmark page";
      bookmark.setAttribute("aria-label", bookmark.textContent);
      entries.replaceChildren(...Object.keys(annotations).map(Number)
        .filter(n => n >= 1 && n <= pageCount).sort((a, b) => a - b)
        .map(n => btn("Page " + n + (annotations[n].bookmark ? " · bookmark" : " · note"),
          "Open annotated page " + n, () => goTo(n))));
    }

    async function save(change) {
      if (saving || !page) return;
      const target = page;
      saving = true;
      saveButton.disabled = bookmark.disabled = true;
      try {
        annotations = (await update(target, change)).annotations;
        if ("note" in change && drafts.get(target) === change.note) drafts.delete(target);
        status.textContent = "Saved on page " + target + ".";
        render();
      } catch (error) {
        status.textContent = error?.message || "Could not save this annotation.";
      } finally {
        saving = false;
        saveButton.disabled = bookmark.disabled = false;
      }
    }

    return {
      details,
      isEditing: target => details.contains(target),
      showPage(number) {
        if (page === number) return;
        page = number;
        status.textContent = "";
        render();
      },
    };
  }

  let current = null;
  let revision = 0;

  async function open({ title, fileName, data, page, findPage, reading, allowDownload = true, signal }) {
    if (signal?.aborted) return false;
    close();
    const request = revision;
    const blobUrl = allowDownload ? URL.createObjectURL(new Blob([data.slice()], { type: "application/pdf" })) : null;
    let task, pdf, first;
    try {
      task = await loadDocument(data);
      pdf = await task.promise;
      first = await pdf.getPage(1);
      if (request !== revision || signal?.aborted) {
        if (blobUrl) URL.revokeObjectURL(blobUrl);
        await task.destroy().catch(() => {});
        return false;
      }
    } catch (error) {
      if (blobUrl) URL.revokeObjectURL(blobUrl);
      await task?.destroy().catch(() => {});
      throw error;
    }
    const base = first.getViewport({ scale: 1 });

    const overlay = el("div", "hbr");
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    overlay.setAttribute("aria-label", title);
    const bar = el("div", "hbr-bar");
    const name = el("strong", "hbr-title", title);
    const pageInput = el("input", "hbr-page");
    pageInput.type = "number"; pageInput.min = "1"; pageInput.max = String(pdf.numPages); pageInput.value = "1";
    pageInput.setAttribute("aria-label", "Page");
    const pageOf = el("span", "hbr-count", "/ " + pdf.numPages);
    const zoomLabel = el("span", "hbr-zoom");
    const scroller = el("div", "hbr-pages");
    scroller.tabIndex = 0;

    const state = { pdf, task, overlay, blobUrl, scale: 1, fit: true, rendered: new Map(), observer: null, prevFocus: document.activeElement, onKey: null };
    current = state;
    if (signal) {
      state.signal = signal;
      state.onAbort = close;
      signal.addEventListener("abort", state.onAbort, { once: true });
    }

    const fitScale = () => Math.max(0.3, Math.min(3, (Math.min(scroller.clientWidth, 1000) - 32) / base.width));
    const setZoom = (scale, fit) => {
      const keep = state.laidOut ? currentPage() : 1;
      state.fit = !!fit;
      state.scale = Math.max(0.3, Math.min(4, scale));
      zoomLabel.textContent = Math.round(state.scale * 100) + "%";
      layout();
      state.laidOut = true;
      goTo(keep);
    };

    bar.append(
      name,
      el("span", "hbr-spacer"),
      btn("‹", "Previous page", () => goTo(currentPage() - 1)),
      pageInput, pageOf,
      btn("›", "Next page", () => goTo(currentPage() + 1)),
      btn("−", "Zoom out", () => setZoom(state.scale / 1.2)),
      zoomLabel,
      btn("+", "Zoom in", () => setZoom(state.scale * 1.2)),
      btn("Fit", "Fit to width", () => setZoom(fitScale(), true)),
    );
    if (blobUrl) {
      const download = el("a", "hbr-btn", "Download");
      download.href = blobUrl; download.download = fileName || "handbook.pdf";
      bar.append(download);
    }
    bar.append(btn("✕", "Close", close));
    const notes = reading && pageNotes(reading, goTo, pdf.numPages);
    if (notes) overlay.append(bar, notes.details, scroller);
    else overlay.append(bar, scroller);
    document.body.append(overlay);
    document.documentElement.classList.add("hbr-open");

    const slots = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const slot = el("div", "hbr-slot");
      slot.dataset.page = String(n);
      slots.push(slot);
    }
    scroller.append(...slots);

    function layout() {
      for (const slot of slots) {
        slot.style.width = Math.round(base.width * state.scale) + "px";
        slot.style.height = Math.round(base.height * state.scale) + "px";
      }
      // Drop drawn pages; a page still drawing at the old zoom sees its job is stale and stops.
      for (const [n, job] of state.rendered) { job.canvas?.remove(); state.rendered.delete(n); }
      for (const slot of slots) if (slot.dataset.visible === "1") void renderPage(slot);
    }

    async function renderPage(slot) {
      const n = Number(slot.dataset.page);
      if (state.rendered.has(n) || current !== state) return;
      const job = { canvas: null };
      state.rendered.set(n, job);
      const stale = () => current !== state || state.rendered.get(n) !== job;
      const drop = () => { if (state.rendered.get(n) === job) state.rendered.delete(n); };
      const scale = state.scale;
      try {
        const p = await pdf.getPage(n);
        if (stale()) return;
        const viewport = p.getViewport({ scale: scale * (window.devicePixelRatio || 1) });
        const canvas = el("canvas", "hbr-canvas");
        canvas.width = Math.floor(viewport.width); canvas.height = Math.floor(viewport.height);
        canvas.setAttribute("aria-label", "Page " + n);
        await p.render({ canvas, canvasContext: canvas.getContext("2d"), viewport }).promise;
        if (stale()) return;
        slot.style.height = Math.round(viewport.height / (window.devicePixelRatio || 1)) + "px";
        slot.replaceChildren(canvas);
        job.canvas = canvas;
      } catch { drop(); }
    }

    state.observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        entry.target.dataset.visible = entry.isIntersecting ? "1" : "";
        if (entry.isIntersecting) void renderPage(entry.target);
      }
    }, { root: scroller, rootMargin: "800px 0px" });
    slots.forEach(slot => state.observer.observe(slot));

    let trackPage = null;
    if (reading) {
      let last = 0, timer;
      const persist = (number, opened = false) => {
        clearTimeout(timer);
        return reading.savePage(number, opened).catch(() => {});
      };
      trackPage = (number, opened = false) => {
        notes.showPage(number);
        if (last === number && !opened) return;
        last = number;
        if (opened) return persist(number, true);
        else {
          clearTimeout(timer);
          timer = setTimeout(() => void persist(number), 300);
        }
      };
      state.flushPage = () => { if (last) void persist(last); };
    }

    let pageAnchor = null;
    function currentPage() {
      if (pageAnchor && Math.abs(scroller.scrollTop - pageAnchor.top) < 1) return pageAnchor.number;
      pageAnchor = null;
      const top = scroller.scrollTop + 40;
      let n = 1;
      for (const slot of slots) { if (slot.offsetTop - scroller.offsetTop <= top) n = Number(slot.dataset.page); else break; }
      return n;
    }
    function goTo(n) {
      n = Math.max(1, Math.min(pdf.numPages, Math.trunc(Number(n)) || 1));
      const slot = slots[n - 1];
      scroller.scrollTop = slot.offsetTop - scroller.offsetTop - 8;
      pageAnchor = { top: scroller.scrollTop, number: n };
      pageInput.value = String(n);
      trackPage?.(n);
    }
    scroller.addEventListener("scroll", () => {
      const number = currentPage();
      if (document.activeElement !== pageInput) pageInput.value = String(number);
      trackPage?.(number);
    }, { passive: true });
    pageInput.addEventListener("change", () => goTo(pageInput.value));
    window.addEventListener("resize", state.onResize = () => { if (state.fit) setZoom(fitScale(), true); });
    state.onKey = event => {
      if (event.key === "Escape") { event.preventDefault(); close(); }
      else if (event.target === pageInput || notes?.isEditing(event.target)) return;
      else if (event.key === "PageDown" || (event.key === "ArrowRight" && !event.altKey)) { event.preventDefault(); goTo(currentPage() + 1); }
      else if (event.key === "PageUp" || (event.key === "ArrowLeft" && !event.altKey)) { event.preventDefault(); goTo(currentPage() - 1); }
    };
    document.addEventListener("keydown", state.onKey);

    setZoom(fitScale(), true);
    scroller.focus();
    let start = page;
    if (!start && findPage) { try { start = await findPage(pdf); } catch { start = 0; } }
    if (current !== state) return false;
    if (start) goTo(start);
    await trackPage?.(Number(pageInput.value), true);
    return true;
  }

  function close() {
    revision++;
    const state = current;
    if (!state) return;
    current = null;
    state.flushPage?.();
    state.observer?.disconnect();
    document.removeEventListener("keydown", state.onKey);
    window.removeEventListener("resize", state.onResize);
    state.overlay.remove();
    document.documentElement.classList.remove("hbr-open");
    state.signal?.removeEventListener("abort", state.onAbort);
    if (state.blobUrl) URL.revokeObjectURL(state.blobUrl);
    void state.task.destroy().catch(() => {});
    if (state.prevFocus && state.prevFocus.focus) state.prevFocus.focus();
  }

  window.PlannerHandbookReader = Object.freeze({ open, close, loadDocument, isOpen: () => !!current });
})();
