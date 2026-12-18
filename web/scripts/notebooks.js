/* Course notebooks. Markdown is rendered by the same escaped renderer used in Study. */
(function () {
  "use strict";

  const KEY = "bsd_notebooks_v1";
  const MAX_PAGES = 120, MAX_BODY = 16000, MAX_TOTAL_BODY = 480000, MAX_LINKS = 30;
  const MAX_VERSIONS = 8, MAX_HISTORY_CHARS = 300000;
  const SKETCH = Object.freeze({ width: 1000, height: 560 });
  const MAX_INK_POINTS = 2500, MAX_TOTAL_INK = 320000;
  let sketchPad, historyPad;
  const $ = id => document.getElementById(id);
  const el = (tag, value = "", className = "") => Object.assign(document.createElement(tag), { textContent: value, className });
  const text = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
  const semester = value => /^L[1-4]T[12]$/.test(value || "") ? value : "";
  const now = () => new Date().toISOString();

  function sourceOf(raw) {
    const id = text(raw?.id, 100), label = text(raw?.label, 160);
    if (!id || !label) return null;
    if (raw.type === "lesson") return { type: "lesson", id, label };
    if (raw.type === "pdf" && Number.isSafeInteger(raw.page) && raw.page > 0) {
      return { type: "pdf", id, label, page: raw.page };
    }
    return null;
  }

  function cleanInk(raw) {
    let remaining = MAX_INK_POINTS;
    const ink = [];
    for (const stroke of Array.isArray(raw) ? raw.slice(0, MAX_INK_POINTS) : []) {
      if (!remaining) break;
      const points = (Array.isArray(stroke?.points) ? stroke.points.slice(0, remaining) : [])
        .filter(point => Array.isArray(point) && point.length === 3 && point.every(Number.isFinite) &&
          point[0] >= 0 && point[0] <= SKETCH.width && point[1] >= 0 && point[1] <= SKETCH.height &&
          point[2] >= 0 && point[2] <= 1)
        .map(([x, y, pressure]) => [Math.round(x), Math.round(y), Math.round(pressure * 100) / 100]);
      if (!points.length) continue;
      ink.push({ points });
      remaining -= points.length;
    }
    return ink;
  }

  const inkSize = notes => notes.reduce((count, note) => count + JSON.stringify(note.ink).length, 0);

  function cleanNote(raw) {
    const id = text(raw?.id, 100), title = text(raw?.title, 120), sem = semester(raw?.sem);
    if (!id || !title || !sem) return null;
    const links = [...new Set((Array.isArray(raw.links) ? raw.links : [])
      .map(link => text(link, 100)).filter(link => link && link !== id))].slice(0, MAX_LINKS);
    return {
      id, title, sem, course: text(raw.course, 32),
      body: typeof raw.body === "string" ? raw.body.slice(0, MAX_BODY) : "",
      source: sourceOf(raw.source), links, ink: cleanInk(raw.ink),
      updated: text(raw.updated, 28), created: text(raw.created, 28),
    };
  }

  function revision({ title, sem, course, body, source, links, ink, updated }) {
    return { title, sem, course, body, source, links, ink, updated };
  }

  function content(note) {
    const { updated, ...fields } = revision(note);
    return JSON.stringify(fields);
  }

  function limitHistory(notes) {
    // Keep the most recent snapshots across all pages, without consuming the live-page allowance.
    const snapshots = notes.flatMap(note => note.history || []).sort((a, b) => b.updated.localeCompare(a.updated));
    const keep = new Set();
    let size = 0;
    for (const snapshot of snapshots) {
      size += JSON.stringify(snapshot).length;
      if (size > MAX_HISTORY_CHARS) break;
      keep.add(snapshot);
    }
    return notes.map(note => note.history?.length ? { ...note, history: note.history.filter(item => keep.has(item)) } : note);
  }

  function normalize(raw) {
    const notes = [], ids = new Set();
    let size = 0;
    for (const item of Array.isArray(raw?.notes) ? raw.notes : []) {
      if (notes.length === MAX_PAGES) break;
      const note = cleanNote(item);
      if (!note || ids.has(note.id) || size + note.body.length > MAX_TOTAL_BODY) continue;
      size += note.body.length;
      ids.add(note.id);
      note.history = (Array.isArray(item.history) ? item.history : []).slice(0, MAX_VERSIONS)
        .map(snapshot => cleanNote({ ...snapshot, id: note.id })).filter(Boolean).map(revision);
      notes.push(note);
    }
    for (const note of notes) note.links = note.links.filter(id => ids.has(id));
    return { notes: limitHistory(notes) };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
  catch { state = normalize(); }

  const byId = id => state.notes.find(note => note.id === id);
  const list = (sem = "", course = "", search = "") => {
    const query = search.trim().toLocaleLowerCase();
    return state.notes.filter(note => (!sem || note.sem === sem) && (!course || note.course === course) &&
      (!query || [note.title, note.course, note.body].some(value => value.toLocaleLowerCase().includes(query))))
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title));
  };
  const backlinks = id => list().filter(note => note.links.includes(id));

  function put(next) {
    BSDStore.setItem(KEY, JSON.stringify(next));
    state = next;
    document.dispatchEvent(new Event("planner:notebooks-changed"));
  }

  function save(raw) {
    const existing = byId(raw.id);
    const stamp = now();
    const note = cleanNote({ ...raw, id: existing?.id || crypto.randomUUID(), created: existing?.created || stamp, updated: stamp });
    if (!note) throw new Error("Enter a title and choose a semester.");
    const notes = state.notes.filter(item => item.id !== note.id);
    if (notes.length >= MAX_PAGES || notes.reduce((size, item) => size + item.body.length, note.body.length) > MAX_TOTAL_BODY) {
      throw new Error("The notebook storage limit is reached. Export or shorten some pages before saving.");
    }
    if (inkSize([note, ...notes]) > MAX_TOTAL_INK) throw new Error("Notebook sketches are at the storage limit. Reduce a sketch before saving.");
    note.links = note.links.filter(id => !!byId(id));
    if (existing && content(existing) === content(note)) return existing;
    note.history = existing ? [revision(existing), ...(existing.history || [])].slice(0, MAX_VERSIONS) : [];
    const next = limitHistory([note, ...notes]);
    put({ notes: next });
    return next[0];
  }

  function restoreVersion(id, index) {
    const snapshot = byId(id)?.history?.[index];
    if (!Number.isInteger(index) || !snapshot) throw new Error("This notebook version is unavailable.");
    return save({ ...snapshot, id });
  }

  function remove(id) {
    put({ notes: state.notes.filter(note => note.id !== id).map(note =>
      note.links.includes(id) ? { ...note, links: note.links.filter(link => link !== id) } : note) });
  }

  let draft = null, dirty = false;
  const feedback = message => { $("notebooks-status").textContent = message; };

  function action(label, listener) {
    const button = el("button", label, "planner-button");
    button.type = "button";
    button.addEventListener("click", listener);
    return button;
  }

  function options(select, entries, blank) {
    const previous = select.value;
    select.replaceChildren(...(blank ? [new Option(blank, "")] : []), ...entries.map(([value, label]) => new Option(label, value)));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  function courseOptions(id, sem, blank) {
    const courses = window.BUET_CATALOG?.SEMESTERS[sem]?.courses || [];
    options($(id), courses.map(course => [course.code, course.code + " · " + course.name]), blank);
  }

  function renderList() {
    const notes = list($("notebooks-filter-term").value, $("notebooks-filter-course").value, $("notebooks-search").value);
    const target = $("notebooks-list");
    target.replaceChildren(...notes.map(note => {
      const li = el("li");
      const link = action(note.title, () => open(note.id));
      if (draft?.id === note.id) link.setAttribute("aria-current", "true");
      li.append(link, el("small", note.course || "General", "cgpa-hint"));
      return li;
    }));
    if (!notes.length) target.append(el("li", "No pages match this view.", "cgpa-hint"));
  }

  function changed() {
    dirty = true;
    feedback("Unsaved changes.");
  }

  function showGraph(output, expression, from, to) {
    const { points, plot } = window.EngineeringTools.graph(expression, from, to);
    const chart = window.PlannerPlots.chart("Function graph", plot, { xLabel: "x", yLabel: "f(x)" });
    const label = el("label", "Inspect sample");
    const probe = el("input");
    probe.type = "range";
    probe.min = "0";
    probe.max = String(points.length - 1);
    probe.value = String(Math.floor(points.length / 2));
    label.append(probe);
    const value = el("p", "", "cgpa-hint");
    function inspect() {
      const [x, y] = points[Number(probe.value)];
      const pair = "x = " + window.PlannerPlots.format(x) + " · f(x) = " + (y === null ? "undefined" : window.PlannerPlots.format(y));
      value.textContent = pair;
      probe.setAttribute("aria-valuetext", pair);
    }
    probe.addEventListener("input", inspect);
    output.append(chart, label, value);
    window.PlannerPlots.draw(chart.querySelector("canvas"));
    inspect();
  }

  function runnablePreview(body) {
    const rendered = window.LearnUI.md(body);
    for (const code of rendered.querySelectorAll("pre > code[data-notebook-block]")) {
      const kind = code.dataset.notebookBlock;
      const container = el("div", "", "notebook-runner");
      const controls = el("div", "", "planner-actions");
      const output = el("div", "", "notebook-block-output");
      output.setAttribute("role", "status");
      const axisField = (caption, value) => {
        const label = el("label", caption), input = el("input");
        input.type = "text";
        input.inputMode = "decimal";
        input.value = value;
        input.maxLength = 30;
        label.append(input);
        controls.append(label);
        return input;
      };
      const x = kind === "calc" ? axisField("Value of x", "0") : null;
      const from = kind === "plot" ? axisField("Lower x bound", "-6.28") : null;
      const to = kind === "plot" ? axisField("Upper x bound", "6.28") : null;
      const labels = { calc: "Run calculation", circuit: "Solve DC circuit", plot: "Plot function" };
      const run = action(labels[kind], () => {
        output.replaceChildren();
        try {
          const source = code.textContent.trim();
          if (kind === "calc") {
            if (source.length > 200) throw new Error("Use an expression of up to 200 characters.");
            const result = window.EngineeringTools.math(source, "value", x.value);
            output.textContent = "Result: " + window.PlannerPlots.format(result);
          } else if (kind === "plot") {
            showGraph(output, source, from.value, to.value);
          } else {
            if (source.length > 6000) throw new Error("Use a netlist of up to 6,000 characters.");
            const { nodes, branches } = window.EngineeringTools.circuit(source);
            output.append(window.PlannerPlots.table("Node voltages", ["Node", "Voltage (V)"], nodes),
              window.PlannerPlots.table("Branch results", ["Component", "Voltage (V)", "Current (A)"], branches));
          }
        } catch (error) { output.textContent = error.message; }
      });
      for (const input of [x, from, to].filter(Boolean)) input.addEventListener("keydown", event => {
        if (event.key === "Enter") { event.preventDefault(); run.click(); }
      });
      controls.append(run);
      container.append(controls, output);
      code.parentElement.after(container);
    }
    return rendered;
  }

  function preview() {
    $("notebooks-preview").replaceChildren(draft?.body.trim()
      ? runnablePreview(draft.body)
      : el("p", "Write a note to see its formatted preview.", "cgpa-hint"));
  }

  function previewVersion() {
    const selected = $("notebooks-version-select").value;
    const item = selected ? byId(draft?.id)?.history?.[Number(selected)] : null;
    $("notebooks-version-restore").disabled = !item;
    const preview = $("notebooks-version-preview");
    preview.replaceChildren();
    $("notebooks-version-ink").hidden = !item?.ink.length;
    historyPad?.setInk(item?.ink || []);
    if (!item) return;
    const term = window.BUET_CATALOG?.SEMESTERS[item.sem]?.label || item.sem;
    preview.append(el("h4", item.title), el("p", [term, item.course].filter(Boolean).join(" · "), "cgpa-hint"),
      item.body.trim() ? window.LearnUI.md(item.body) : el("p", "This version has no body text.", "cgpa-hint"));
  }

  function renderHistory() {
    $("notebooks-history").hidden = !draft.id;
    const history = byId(draft.id)?.history || [];
    const select = $("notebooks-version-select");
    options(select, history.map((item, index) => {
      const time = Date.parse(item.updated);
      const stamp = Number.isFinite(time) ? new Date(time).toLocaleString() : "Date unavailable";
      return [String(index), stamp + " · " + item.title];
    }), "Choose a saved version");
    select.value = history.length ? "0" : "";
    select.disabled = !history.length;
    $("notebooks-history-empty").hidden = !!history.length;
    previewVersion();
  }

  function renderLinks() {
    const outgoing = $("notebooks-links"), incoming = $("notebooks-backlinks");
    const existing = draft.links.map(byId).filter(Boolean);
    outgoing.replaceChildren(...existing.map(note => {
      const row = el("li");
      const unlink = action("Unlink", () => { draft.links = draft.links.filter(id => id !== note.id); changed(); renderLinks(); });
      unlink.setAttribute("aria-label", "Unlink " + note.title);
      row.append(action(note.title, () => open(note.id)), unlink);
      return row;
    }));
    const inbound = draft.id ? backlinks(draft.id) : [];
    incoming.replaceChildren(...inbound.map(note => {
      const row = el("li");
      row.append(action(note.title, () => open(note.id)));
      return row;
    }));
    if (!existing.length) outgoing.append(el("li", "No linked pages.", "cgpa-hint"));
    if (!inbound.length) incoming.append(el("li", "No other pages link here yet.", "cgpa-hint"));
    const available = list().filter(note => note.id !== draft.id && !draft.links.includes(note.id));
    const select = $("notebooks-link-select");
    options(select, available.map(note => [note.id, note.title + " · " + (note.course || note.sem)]), "Choose a page");
    select.disabled = !available.length || draft.links.length >= MAX_LINKS;
    $("notebooks-link-add").disabled = select.disabled;
  }

  function renderSource() {
    const target = $("notebooks-source"), source = draft.source;
    target.replaceChildren();
    target.hidden = !source;
    if (!source) return;
    const label = source.label + (source.type === "pdf" ? " · page " + source.page : "");
    const link = action(label, async () => {
      try {
        if (source.type === "pdf") await window.AcademicLibrary.openSource(source.id, source.page);
        else {
          if (!window.LearnStore.getSession(source.id)) throw new Error("This Study lesson is unavailable.");
          if (window.PlannerNav) window.PlannerNav.open("study");
          else document.querySelector('nav [data-view="study"]')?.click();
          window.Learn.showTab("sessions");
          window.Learn.open(source.id);
        }
      } catch (error) { feedback(error.message); }
    });
    target.append(el("span", "Source", "cgpa-hint"), link);
  }

  function renderEditor() {
    $("notebooks-empty").hidden = !!draft;
    $("notebooks-editor").hidden = !draft;
    if (!draft) return;
    $("notebooks-title").value = draft.title;
    $("notebooks-note-term").value = draft.sem;
    courseOptions("notebooks-note-course", draft.sem, "General (no course)");
    $("notebooks-note-course").value = draft.course;
    $("notebooks-body").value = draft.body;
    $("notebooks-delete").hidden = !draft.id;
    sketchPad?.setInk(draft.ink || []);
    const points = (draft.ink || []).reduce((count, stroke) => count + stroke.points.length, 0);
    showSketchCount(points);
    renderSource();
    renderLinks();
    renderHistory();
    preview();
  }

  function openDraft(note, unsaved = false) {
    if (dirty && !confirm("Discard unsaved changes to this notebook page?")) return false;
    draft = { ...note, links: [...(note.links || [])] };
    dirty = unsaved;
    $("notebooks-history").open = false;
    $("notebooks-sketch").open = !!draft.ink?.length;
    $("notebooks-filter-term").value = draft.sem;
    courseOptions("notebooks-filter-course", draft.sem, "All courses");
    $("notebooks-filter-course").value = "";
    $("notebooks-search").value = "";
    if (window.PlannerNav) window.PlannerNav.open("notebooks");
    else document.querySelector('nav [data-view="notebooks"]')?.click();
    renderEditor();
    renderList();
    feedback(dirty ? "Unsaved changes." : "");
    $("notebooks-title").focus();
    return true;
  }

  function open(id) {
    if (draft?.id === id) {
      if (window.PlannerNav) window.PlannerNav.open("notebooks");
      else document.querySelector('nav [data-view="notebooks"]')?.click();
      return true;
    }
    const note = byId(id);
    return note ? openDraft(note) : false;
  }

  function blank(sem, course = "") {
    const options = window.BUET_CATALOG.SEMESTERS[sem]?.courses || [];
    return { title: "", body: "", sem, course: options.some(item => item.code === course) ? course : "", links: [], source: null, ink: [] };
  }

  function fromLesson(lesson) {
    const course = lesson.section?.course || lesson.folder;
    const catalog = window.BUET_CATALOG, active = catalog.active();
    const term = [active, ...catalog.SEM_ORDER].find(sem =>
      catalog.SEMESTERS[sem]?.courses.some(item => item.code === course)) || active;
    return openDraft({
      ...blank(term, course), title: lesson.title.slice(0, 120),
      source: { type: "lesson", id: lesson.id, label: lesson.title },
    }, true);
  }

  function fromPdf(item, page, note) {
    return openDraft({
      ...blank(item.term, item.course), title: (item.title + " · p. " + page).slice(0, 120),
      body: note, source: { type: "pdf", id: item.id, label: item.title, page },
    }, true);
  }

  function showSketchCount(count) {
    $("notebooks-sketch-status").textContent = count >= MAX_INK_POINTS ? "Sketch is full. Erase a stroke to make room."
      : count ? "Sketch goes into the page when saved." : "";
  }

  function init() {
    if (!$("view-notebooks")) return;
    sketchPad = window.StudyDraw?.createPad({ sheet: SKETCH, maxPoints: MAX_INK_POINTS, label: "Notebook sketch pad" });
    historyPad = window.StudyDraw?.createPad({ sheet: SKETCH, readOnly: true, label: "Sketch from saved version" });
    const sketch = $("notebooks-sketch-pad");
    sketchPad?.mount(sketch);
    historyPad?.mount($("notebooks-version-ink"));
    sketch.addEventListener("study-draw:change", event => {
      if (!draft) return;
      draft.ink = sketchPad.getInk();
      showSketchCount(event.detail.points);
      changed();
    });
    const catalog = window.BUET_CATALOG;
    const terms = catalog.SEM_ORDER.map(sem => [sem, catalog.SEMESTERS[sem].label]);
    const filter = $("notebooks-filter-term");
    options(filter, terms);
    options($("notebooks-note-term"), terms);
    filter.value = catalog.active();
    function changeFilter() { courseOptions("notebooks-filter-course", filter.value, "All courses"); renderList(); }
    changeFilter();
    $("semester-select").addEventListener("change", () => { filter.value = catalog.active(); changeFilter(); });
    filter.addEventListener("change", changeFilter);
    $("notebooks-filter-course").addEventListener("change", renderList);
    $("notebooks-search").addEventListener("input", renderList);
    $("notebooks-new").addEventListener("click", () => openDraft(blank(filter.value, $("notebooks-filter-course").value)));
    $("notebooks-title").addEventListener("input", event => { draft.title = event.target.value; changed(); });
    $("notebooks-note-term").addEventListener("change", event => {
      draft.sem = event.target.value;
      courseOptions("notebooks-note-course", draft.sem, "General (no course)");
      draft.course = $("notebooks-note-course").value;
      changed();
    });
    $("notebooks-note-course").addEventListener("change", event => { draft.course = event.target.value; changed(); });
    let previewTimer;
    $("notebooks-body").addEventListener("input", event => {
      draft.body = event.target.value;
      changed();
      clearTimeout(previewTimer);
      previewTimer = setTimeout(preview, 120);
    });
    $("notebooks-link-add").addEventListener("click", () => {
      const target = $("notebooks-link-select").value;
      if (!target || draft.links.includes(target) || draft.links.length >= MAX_LINKS) return;
      draft.links.push(target);
      changed();
      renderLinks();
    });
    for (const button of document.querySelectorAll("[data-notebook-insert]")) {
      button.addEventListener("click", () => {
        const input = $("notebooks-body"), insertions = {
          heading: "## Heading\n", equation: "\\[\nE = mc^2\n\\]", list: "- Item\n",
          calc: "\n```calc\nsqrt(3^2 + 4^2)\n```\n",
          plot: "\n```plot\nsin(x)\n```\n",
          circuit: "\n```circuit\nV1 in 0 12\nR1 in out 1k\nR2 out 0 2k\n```\n",
        };
        const snippet = insertions[button.dataset.notebookInsert];
        if (input.value.length + snippet.length - (input.selectionEnd - input.selectionStart) > MAX_BODY) return;
        input.setRangeText(snippet, input.selectionStart, input.selectionEnd, "end");
        input.dispatchEvent(new Event("input"));
        input.focus();
      });
    }
    $("notebooks-editor").addEventListener("submit", event => {
      event.preventDefault();
      try {
        draft = structuredClone(save(draft));
        dirty = false;
        if (filter.value !== draft.sem) {
          filter.value = draft.sem;
          courseOptions("notebooks-filter-course", draft.sem, "All courses");
        }
        const courseFilter = $("notebooks-filter-course");
        if (courseFilter.value !== draft.course) courseFilter.value = "";
        renderEditor();
        renderList();
        feedback("Notebook page saved.");
      } catch (error) { feedback(error.message); }
    });
    $("notebooks-version-select").addEventListener("change", previewVersion);
    $("notebooks-version-restore").addEventListener("click", () => {
      const selected = $("notebooks-version-select").value;
      if (!draft?.id || !selected) return;
      if (dirty && !confirm("Discard unsaved changes and restore the selected version?")) return;
      try {
        draft = structuredClone(restoreVersion(draft.id, Number(selected)));
        dirty = false;
        filter.value = draft.sem;
        courseOptions("notebooks-filter-course", draft.sem, "All courses");
        $("notebooks-filter-course").value = "";
        renderEditor();
        renderList();
        feedback("Notebook version restored.");
      } catch (error) { feedback(error.message); }
    });
    $("notebooks-delete").addEventListener("click", () => {
      if (!confirm("Delete this notebook page?")) return;
      try {
        remove(draft.id);
        draft = null;
        dirty = false;
        renderEditor();
        renderList();
        feedback("Notebook page deleted.");
      } catch (error) { feedback(error.message); }
    });
    $("notebooks-export").addEventListener("click", () => {
      if (!draft.title.trim()) { feedback("Enter a page title before exporting."); $("notebooks-title").focus(); return; }
      const label = draft.title.trim().replace(/[\\/:*?"<>|\r\n]/g, " ").slice(0, 80).trim() || "Notebook page";
      const parts = ["# " + draft.title.trim().replace(/\s+/g, " "), draft.body];
      if (draft.source) parts.push("Source: " + draft.source.label + (draft.source.type === "pdf" ? " (PDF page " + draft.source.page + ")" : ""));
      if (draft.links.length) parts.push("## Related notes\n" + draft.links.map(byId).filter(Boolean).map(note => "- " + note.title).join("\n"));
      window.LearnUI.download(label + ".md", parts.join("\n\n") + "\n");
      feedback("Markdown export prepared.");
    });
    document.addEventListener("planner:backup-restored", () => { renderList(); renderEditor(); });
  }

  window.Notebooks = Object.freeze({
    list, save, remove, backlinks, open, fromLesson, fromPdf, restoreVersion,
    getBackup: () => structuredClone(state),
    restoreBackup(raw) {
      if (!Array.isArray(raw?.notes)) return false;
      const next = normalize(raw);
      if (inkSize(next.notes) > MAX_TOTAL_INK) throw new Error("This backup exceeds notebook sketch storage.");
      put(next);
      if (draft?.id && !dirty) draft = structuredClone(byId(draft.id) || null);
      return true;
    },
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
