(function () {
  "use strict";

  // Study tab: handbook-section routes (study-catalog.js), per-section progress and
  // the user's reading lists. The tutor is in learn.js.
  // Shapes: context/data-model.md.
  const storageKey = "bsd_study_v1";
  const TERMS = ["L1T1", "L1T2", "L2T1", "L2T2", "L3T1", "L3T2", "L4T1", "L4T2"];
  const STATUS = { ready: "Done", review: "Revise again" };
  const MAX_TURNS = 20;

  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const invoke = window.__TAURI__?.core?.invoke;
  // Terms with study routes, in curriculum order. The Study tab shows one term at a time
  // (opening on the planner's active term); course codes are unique across terms.
  const studyTerms = () => TERMS.filter(t => window.BUET_STUDY?.[t]?.length);
  let sem = "";
  const currentTerm = () => {
    if (sem) return sem;
    const terms = studyTerms(), active = window.BUET_CATALOG?.active?.();
    return terms.includes(active) ? active : terms[0] || "L1T1";
  };
  const catalog = term => (window.BUET_STUDY && window.BUET_STUDY[term || currentTerm()]) || [];
  const termOf = code => studyTerms().find(t => window.BUET_STUDY[t].some(c => c.code === code)) || currentTerm();
  const findTopic = (code, section) => {
    const course = catalog(termOf(code)).find(c => c.code === code);
    const topic = course && course.topics.find(t => t.section === section);
    return topic ? { course, topic } : null;
  };
  const progressKey = (code, section) => termOf(code) + "/" + code + "/" + section;

  function normalize(raw) {
    const data = isRecord(raw) ? raw : {};
    const progress = {};
    if (isRecord(data.progress)) {
      for (const [key, value] of Object.entries(data.progress)) {
        if (typeof key === "string" && key.length <= 60 && Object.hasOwn(STATUS, value)) progress[key] = value;
      }
    }
    const root = typeof data.root === "string" ? data.root.trim().slice(0, 400) : "";
    // Study folders of other terms; `root` stays the L-2 T-2 folder (older data has only it).
    const roots = {};
    if (isRecord(data.roots)) {
      for (const [term, value] of Object.entries(data.roots)) {
        if (TERMS.includes(term) && term !== "L2T2" && typeof value === "string" && value.trim()) roots[term] = value.trim().slice(0, 400);
      }
    }
    return { progress, root, roots };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(storageKey))); }
  catch { state = normalize(); }

  // ── Tutor session persistence (bsd_study_sessions_v1) ──
  const SESSIONS_KEY = "bsd_study_sessions_v1";
  const MAX_SESSIONS = 10;
  const MAX_MESSAGES = 40;
  const MAX_CONTENT_BYTES = 8192;

  function openingPrompt(mode) {
    return mode === "practice" ? "Start a practice session for this section." : "Start guided study for this section.";
  }

  function sanitizeContent(value) {
    if (typeof value !== "string" || !value.trim()) return "";
    let bytes = 0;
    let end = 0;
    for (const character of value) {
      const point = character.codePointAt(0);
      bytes += point < 128 ? 1 : point < 2048 ? 2 : point < 65536 ? 3 : 4;
      if (bytes > MAX_CONTENT_BYTES) break;
      end += character.length;
    }
    return value.slice(0, end);
  }

  function normalizeSessionRecord(raw) {
    if (!isRecord(raw)) return null;
    const mode = raw.mode === "practice" || raw.mode === "guided" ? raw.mode : null;
    if (!mode) return null;
    if (!Array.isArray(raw.messages) || raw.messages.length === 0) return null;
    const messages = [];
    for (const m of raw.messages) {
      if (!isRecord(m)) continue;
      const role = m.role === "user" || m.role === "assistant" ? m.role : null;
      if (!role) continue;
      const content = sanitizeContent(typeof m.content === "string" ? m.content : "");
      if (!content) continue;
      messages.push({ role, content });
    }
    if (messages.length === 0) return null;
    const trimmed = messages.slice(-MAX_MESSAGES);
    return { mode, messages: trimmed };
  }

  function loadSessions() {
    try {
      const raw = JSON.parse(BSDStore.getItem(SESSIONS_KEY));
      if (!isRecord(raw)) return {};
      const result = {};
      for (const [key, value] of Object.entries(raw)) {
        const [sem, code, section, extra] = key.split("/");
        if (extra !== undefined || !findTopic(code, section) || sem !== termOf(code)) continue;
        const record = normalizeSessionRecord(value);
        if (record) result[key] = record;
      }
      return Object.fromEntries(Object.entries(result).slice(-MAX_SESSIONS));
    } catch { return {}; }
  }

  let sessions = loadSessions();

  function saveSession(code, section, mode, messages) {
    if (!findTopic(code, section)) return false;
    const record = normalizeSessionRecord({ mode, messages });
    if (!record) return false;
    const key = progressKey(code, section);
    const refreshCards = !hasSession(code, section);
    const next = { ...sessions };
    delete next[key];
    next[key] = record;
    const keys = Object.keys(next);
    if (keys.length > MAX_SESSIONS) delete next[keys[0]];
    try {
      BSDStore.setItem(SESSIONS_KEY, JSON.stringify(next));
      sessions = next;
      if (refreshCards) void render();
      return true;
    } catch {
      setStatus("Could not save the tutor session.");
      return false;
    }
  }

  function getSession(code, section) {
    const key = progressKey(code, section);
    const record = sessions[key];
    if (!record) return null;
    return { mode: record.mode, messages: record.messages.map(m => ({ role: m.role, content: m.content })) };
  }

  function hasSession(code, section) {
    return !!sessions[progressKey(code, section)];
  }

  // ── Session notes (bsd_study_notes_v1): claims the learner established + open confusions ──
  const NOTES_KEY = "bsd_study_notes_v1";
  const MAX_CLAIMS = 12;
  const MAX_CONFUSIONS = 6;
  const MAX_NOTE = 200;
  const MAX_KNOWN = 1500;

  const noteText = value => typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, MAX_NOTE) : "";

  function normalizeNotes(raw) {
    const out = {};
    if (!isRecord(raw)) return out;
    for (const [key, entry] of Object.entries(raw)) {
      const [sem, code, section] = key.split("/");
      if (!findTopic(code, section) || sem !== termOf(code) || !isRecord(entry)) continue;
      const claims = [];
      for (const claim of Array.isArray(entry.claims) ? entry.claims : []) {
        const text = noteText(isRecord(claim) ? claim.text : claim);
        if (!text || claims.some(c => c.text.toLowerCase() === text.toLowerCase())) continue;
        const from = (isRecord(claim) && Array.isArray(claim.from) ? claim.from : [])
          .filter(i => Number.isInteger(i) && i >= 0 && i < claims.length);
        claims.push({ text, from: [...new Set(from)] });
      }
      const confusions = [...new Set((Array.isArray(entry.confusions) ? entry.confusions : []).map(noteText).filter(Boolean))];
      if (!claims.length && !confusions.length) continue;
      const dropped = Math.max(0, claims.length - MAX_CLAIMS);
      out[key] = {
        claims: claims.slice(dropped).map((c, i) => ({ text: c.text, from: c.from.map(f => f - dropped).filter(f => f >= 0 && f < i) })),
        confusions: confusions.slice(-MAX_CONFUSIONS),
        updated: typeof entry.updated === "string" ? entry.updated.slice(0, 30) : "",
      };
    }
    return out;
  }

  let notes;
  try { notes = normalizeNotes(JSON.parse(BSDStore.getItem(NOTES_KEY))); }
  catch { notes = {}; }

  function putNotes(next) {
    const clean = normalizeNotes(next);
    try {
      BSDStore.setItem(NOTES_KEY, JSON.stringify(clean));
      notes = clean;
      return true;
    } catch {
      setStatus("Could not save study notes.");
      return false;
    }
  }

  function getNotes(code, section) {
    const entry = notes[progressKey(code, section)];
    return entry ? structuredClone(entry) : { claims: [], confusions: [], updated: "" };
  }

  // Adds reviewed claims to the section's notes after the old ones (duplicates dropped, oldest
  // trimmed at the cap). Confusions are replaced: the latest session says what is still unclear.
  function addNotes(code, section, claims, confusions) {
    if (!findTopic(code, section)) return false;
    const key = progressKey(code, section);
    const old = notes[key] || { claims: [], confusions: [] };
    const offset = old.claims.length;
    const added = (Array.isArray(claims) ? claims : []).map(c => isRecord(c)
      ? { text: c.text, from: (Array.isArray(c.from) ? c.from : []).map(f => f + offset) }
      : { text: c, from: [] });
    return putNotes({ ...notes, [key]: {
      claims: [...old.claims, ...added],
      confusions: Array.isArray(confusions) ? confusions : old.confusions,
      updated: new Date().toISOString(),
    } });
  }

  function clearNotes(code, section) {
    const next = { ...notes };
    delete next[progressKey(code, section)];
    return putNotes(next);
  }

  // Reference text for tutor_ask "known": this section's notes, newest claims first, ≤1500 chars.
  // Prerequisites from the catalog's `needs`: "1.1" (same course) or "EEE 209/3.1".
  function prereqs(code, section) {
    const found = findTopic(code, section);
    return (found?.topic.needs || []).map(ref => {
      const cut = ref.lastIndexOf("/");
      return cut < 0 ? { code, section: ref } : { code: ref.slice(0, cut), section: ref.slice(cut + 1) };
    }).filter(ref => findTopic(ref.code, ref.section));
  }

  // This section's notes (newest claims first, then open confusions), then claims saved for its
  // prerequisites, cut at 1500 chars.
  function knownText(code, section) {
    const entry = notes[progressKey(code, section)];
    const lines = entry ? [...entry.claims].reverse().map(c => "- " + c.text) : [];
    if (entry?.confusions.length) lines.push("Still unclear last time:", ...entry.confusions.map(c => "- " + c));
    for (const ref of prereqs(code, section)) {
      const pre = notes[progressKey(ref.code, ref.section)];
      if (!pre?.claims.length) continue;
      lines.push("From prerequisite " + ref.code + " " + ref.section + ":", ...[...pre.claims].reverse().map(c => "- " + c.text));
    }
    let out = "";
    for (const line of lines) {
      if (out.length + line.length + 1 > MAX_KNOWN) break;
      out += (out ? "\n" : "") + line;
    }
    return out;
  }

  function put(next) {
    try {
      BSDStore.setItem(storageKey, JSON.stringify(next));
      state = next;
      return true;
    } catch {
      setStatus("Could not save study progress.");
      return false;
    }
  }

  function statusOf(code, section) { return state.progress[progressKey(code, section)] || ""; }

  function setProgress(code, section, status) {
    if (!findTopic(code, section) || (status && !Object.hasOwn(STATUS, status))) return false;
    const progress = { ...state.progress };
    if (status) progress[progressKey(code, section)] = status;
    else delete progress[progressKey(code, section)];
    return put({ ...state, progress });
  }

  // Use the saved folder or infer it from the L-2 T-2 folder name.
  function rootFor(term) {
    term = term || currentTerm();
    if (term === "L2T2") return state.root;
    if (state.roots[term]) return state.roots[term];
    const folder = term.replace(/^L(\d)T(\d)$/, "L$1-T$2");
    return /L2-T2/.test(state.root) ? state.root.replace(/L2-T2/g, folder) : "";
  }

  function setRoot(root, term) {
    term = term || currentTerm();
    const value = typeof root === "string" ? root.trim().slice(0, 400) : "";
    if (term === "L2T2") return put({ ...state, root: value });
    const roots = { ...state.roots };
    if (value) roots[term] = value; else delete roots[term];
    return put({ ...state, roots });
  }

  function counts() {
    const all = catalog().flatMap(c => c.topics.map(t => statusOf(c.code, t.section)));
    return {
      total: all.length,
      ready: all.filter(s => s === "ready").length,
      review: all.filter(s => s === "review").length,
      open: all.filter(s => !s).length,
    };
  }

  // Both builds can import individual handbook PDFs by course code.
  function mountHandbooks() {
    const field = document.querySelector(".study-root");
    const save = byId("study-root-save");
    if (!field || !save || !window.PlannerHandbookFiles) return;
    if (window.PLANNER_WEB) { field.hidden = true; save.hidden = true; }
    const input = el("input");
    input.type = "file"; input.accept = ".pdf,application/pdf"; input.multiple = true; input.hidden = true;
    const add = button("Add handbook PDFs", () => input.click());
    add.id = "study-handbooks";
    add.title = "Pick handbook PDFs named by course, like EEE205.pdf. They stay on this device.";
    input.addEventListener("change", async () => {
      const files = [...input.files];
      input.value = "";
      if (!files.length) return;
      try {
        const saved = await window.PlannerHandbookFiles.add(files);
        handbookCache = { key: "", data: null };
        sectionPages.clear();
        const all = await window.PlannerHandbookFiles.list();
        setStatus(saved.length
          ? "Added " + saved.join(", ") + ". Handbooks on this device: " + all.join(", ") + "."
          : "Name each file by its course code, like EEE205.pdf, then add it again.");
      } catch (error) { setStatus(String(error?.message || error)); }
    });
    save.after(add, input);
  }

  // ── Handbook text (PDF.js, loaded on demand) ──
  const sectionPages = new Map();

  // An imported or configured handbook takes precedence over the bundled copy.
  // ("<term folder>\\2-2 Handbooks\\EEE205.pdf"); the last one read is kept in memory.
  let handbookCache = { key: "", data: null };
  async function handbookData(code) {
    const root = window.PLANNER_WEB ? "" : rootFor(termOf(code));
    const key = root + "|" + code;
    if (handbookCache.key !== key) {
      let bytes = null;
      try {
        bytes = await window.PlannerHandbookFiles?.read(code);
      } catch { /* a configured folder or bundled handbook may still be available */ }
      if (!bytes && invoke && root) {
        try { bytes = await invoke("study_handbook", { root, course: code }); } catch { /* missing folder handbook */ }
      }
      handbookCache = { key, data: bytes ? new Uint8Array(bytes) : null };
    }
    // PDF.js takes ownership of the buffer it is given, so hand it a copy.
    return handbookCache.data ? handbookCache.data.slice() : null;
  }

  async function excerptFor(code, topic) {
    if (topic.noText) return { text: "", note: "This section is mostly page images and tables, so the tutor gets no handbook text. Describe the figure or table you are working from." };
    const data = await handbookData(code);
    const bundled = window.BUET_HANDBOOKS?.[termOf(code)]?.[code]?.file;
    if (!data && !bundled) return { text: "", note: window.PLANNER_WEB
      ? "No handbook PDF for this course yet. Press Add handbook PDFs and pick a file named like " + code.replace(/\s+/g, "") + ".pdf so the tutor can read it."
      : "Add the course PDF with Add handbook PDFs or set this term's study folder so the tutor can read it." };
    const asset = path => new URL("vendor/pdfjs/" + path, location.href).href;
    const pdfjs = await import(asset("pdf.min.mjs"));
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
    const task = pdfjs.getDocument({
      ...(data ? { data } : { url: new URL(bundled, location.href).href }),
      cMapUrl: asset("cmaps/"), standardFontDataUrl: asset("standard_fonts/"),
      wasmUrl: asset("wasm/"), iccUrl: asset("iccs/"), isEvalSupported: false,
    });
    const pdf = await task.promise;
    try {
      const pattern = headingPattern(topic);
      const pageText = async n => (await (await pdf.getPage(n)).getTextContent()).items.map(i => i.str || "").join(" ").replace(/\s+/g, " ").trim();
      for (let n = 1; n <= pdf.numPages; n++) {
        const text = await pageText(n);
        if (isContentsPage(text)) continue;
        const match = pattern.exec(text);
        if (!match) continue;
        sectionPages.set(code + "/" + topic.section, n);
        let body = text.slice(match.index);
        if (n < pdf.numPages) body += " " + await pageText(n + 1);
        return { text: body.slice(0, 6000), page: n };
      }
      return { text: "", note: "The section heading was not found in the handbook text." };
    } finally {
      void task.destroy();
    }
  }

  // "2.2 Synchronous motors": section number then the heading's first word (`heading`, or the
  // title's first word), so worked problems numbered like sections ("2.2 Chapman, Problem 4-1")
  // do not match.
  function headingPattern(topic) {
    const word = topic.heading || (topic.title.match(/^[A-Za-z0-9-]+/) || [""])[0];
    const esc = value => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp("(^|\\s)" + esc(topic.section) + "\\s+" + esc(word), "i");
  }

  // A table of contents lists every section with dot leaders; skip it.
  const isContentsPage = text => /(\.\s){5,}/.test(text);

  // Reading list files are numbered "07. Title.pdf" or "7. Title- Author.pdf"; a number can
  // have several files (a book chapter and its solutions).
  function readingFor(files, number) {
    return (files || []).filter(name => {
      const m = /^(\d+)\.\s/.exec(name);
      return m && Number(m[1]) === number;
    });
  }

  // ── Rendering ──
  const byId = id => document.getElementById(id);
  let selected = "";
  let readingCache = { root: "", course: "", files: null };
  const clearReading = () => { readingCache = { root: "", course: "", files: null }; handbookCache = { key: "", data: null }; };
  let session = null;

  function setStatus(message) {
    const el = byId("study-status");
    if (el) el.textContent = message || "";
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function button(label, onClick, className) {
    const b = el("button", className || "planner-button", label);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  }

  async function readingFiles(code) {
    const root = rootFor(termOf(code));
    if (!invoke || !root || window.PLANNER_WEB) return null;
    if (readingCache.root === root && readingCache.course === code) return readingCache.files;
    let files = null;
    try { files = await invoke("study_reading_list", { root, course: code }); }
    catch (error) { setStatus(String(error)); }
    readingCache = { root, course: code, files };
    return files;
  }

  function renderCounts() {
    const box = byId("study-counts");
    if (!box) return;
    const c = counts();
    box.replaceChildren(...[["Topics", c.total], ["Done", c.ready], ["Revise again", c.review], ["Not started", c.open]].map(([label, value]) => {
      const card = el("div", "count-box");
      card.append(el("div", "num", String(value)), el("div", "lbl", label));
      return card;
    }));
  }

  const termLabel = term => window.BUET_CATALOG?.SEMESTERS?.[term]?.label || term.replace(/^L(\d)T(\d)$/, "L-$1 T-$2");

  async function render() {
    const select = byId("study-course");
    const list = byId("study-topics");
    if (!select || !list) return;
    const term = currentTerm();
    const termSelect = byId("study-term");
    if (termSelect) {
      const terms = studyTerms();
      if ([...termSelect.options].map(o => o.value).join() !== terms.join()) {
        termSelect.replaceChildren(...terms.map(t => new Option(termLabel(t), t)));
      }
      termSelect.value = term;
    }
    const courses = catalog(term);
    if (!selected || !courses.some(c => c.code === selected)) selected = courses[0]?.code || "";
    const wanted = courses.map(c => c.code).join();
    if (select.dataset.courses !== wanted) {
      select.replaceChildren(...courses.map(c => new Option(c.code + " · " + c.title, c.code)));
      select.dataset.courses = wanted;
    }
    select.value = selected;
    const root = byId("study-root");
    if (root && document.activeElement !== root) root.value = rootFor(term);
    renderCounts();
    const course = courses.find(c => c.code === selected);
    if (!course) { list.replaceChildren(); return; }
    const files = await readingFiles(course.code);
    if (course.code !== selected) return;
    list.replaceChildren(...course.topics.map(topic => topicCard(course, topic, files)));
    renderMap(course);
  }

  function topicCard(course, topic, files) {
    const status = statusOf(course.code, topic.section);
    const li = el("li", "card study-topic" + (status ? " is-" + status : ""));
    li.dataset.section = topic.section;
    const head = el("div", "study-topic-head");
    head.append(el("h3", "", topic.section + "  " + topic.title));
    if (status) head.append(el("span", "pill study-pill is-" + status, STATUS[status]));
    li.append(head, el("p", "study-goal", topic.goal));

    const saved = getNotes(course.code, topic.section);
    if (saved.claims.length || saved.confusions.length) {
      const box = el("details", "study-notes");
      box.append(el("summary", "", "Your notes (" + saved.claims.length + ")"));
      if (saved.claims.length) {
        const list = el("ul");
        list.append(...saved.claims.map(c => el("li", "", c.text)));
        box.append(list);
      }
      if (saved.confusions.length) {
        box.append(el("p", "study-label", "Still unclear"));
        const list = el("ul", "study-confusions");
        list.append(...saved.confusions.map(c => el("li", "", c)));
        box.append(list);
      }
      box.append(button("Clear notes", () => {
        if (confirm("Delete the saved notes for " + course.code + " " + topic.section + "?") && clearNotes(course.code, topic.section)) void render();
      }));
      li.append(box);
    }

    const actions = el("div", "planner-actions study-actions");
    const resume = button("Resume", () => window.Learn?.resumeSection(course.code, topic.section));
    resume.disabled = !window.Learn?.latestForSection(course.code, topic.section);
    actions.append(resume);
    actions.append(
      button("Teach me", () => window.Learn?.startForSection(course, topic, "teach")),
      button("Practice", () => window.Learn?.startForSection(course, topic, "practice")),
    );
    const mark = el("select", "study-mark");
    mark.setAttribute("aria-label", "Status of " + course.code + " " + topic.section);
    mark.append(new Option("Not started", ""), ...Object.entries(STATUS).map(([v, label]) => new Option(label, v)));
    mark.value = status;
    mark.addEventListener("change", () => { if (setProgress(course.code, topic.section, mark.value)) void render(); });
    actions.append(mark);
    li.append(actions);
    return li;
  }

  // ── Knowledge map: one column per chapter, sections as nodes coloured by status, arrows from
  // each prerequisite. Prerequisites in other courses are listed under the node. ──
  const NODE_W = 150, NODE_H = 46, COL_GAP = 46, ROW_GAP = 18, PAD = 28;
  let mapOpen = false;

  function mapLayout(course) {
    const chapters = [...new Set(course.topics.map(t => t.section.split(".")[0]))];
    const nodes = course.topics.map(t => {
      const col = chapters.indexOf(t.section.split(".")[0]);
      const row = course.topics.filter(o => o.section.split(".")[0] === t.section.split(".")[0]).indexOf(t);
      return { topic: t, x: PAD + col * (NODE_W + COL_GAP), y: PAD + row * (NODE_H + ROW_GAP + 14) };
    });
    const edges = [];
    for (const node of nodes) {
      for (const ref of prereqs(course.code, node.topic.section)) {
        const from = ref.code === course.code && nodes.find(n => n.topic.section === ref.section);
        if (from) edges.push({ from, to: node });
      }
    }
    const width = PAD * 2 + chapters.length * NODE_W + (chapters.length - 1) * COL_GAP;
    const height = PAD * 2 + Math.max(...nodes.map(n => n.y)) + NODE_H + 14;
    return { nodes, edges, width, height };
  }

  function svg(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function renderMap(course) {
    const box = byId("study-map");
    if (!box) return;
    box.hidden = !mapOpen;
    if (!mapOpen || !course) return;
    const { nodes, edges, width, height } = mapLayout(course);
    const root = svg("svg", { viewBox: "0 0 " + width + " " + height, width, height, role: "img", "aria-label": course.code + " section map" });
    const defs = svg("defs");
    const marker = svg("marker", { id: "study-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto-start-reverse" });
    marker.append(svg("path", { d: "M0 0L10 5L0 10z", class: "study-map-arrowhead" }));
    defs.append(marker);
    root.append(defs);
    for (const { from, to } of edges) {
      const sameCol = from.x === to.x;
      const x1 = sameCol ? from.x + NODE_W / 2 : from.x + NODE_W, y1 = sameCol ? from.y + NODE_H : from.y + NODE_H / 2;
      const x2 = sameCol ? to.x + NODE_W / 2 : to.x, y2 = sameCol ? to.y : to.y + NODE_H / 2;
      // Same column: a straight drop for neighbours; a bow out to the left when skipping rows.
      const skip = sameCol && to.y - from.y > NODE_H + ROW_GAP + 20;
      const d = skip ? `M${from.x} ${from.y + NODE_H / 2}C${from.x - 30} ${from.y + NODE_H / 2} ${to.x - 30} ${to.y + NODE_H / 2} ${to.x - 2} ${to.y + NODE_H / 2}`
        : sameCol ? `M${x1} ${y1}L${x2} ${y2 - 2}` : `M${x1} ${y1}C${x1 + 24} ${y1} ${x2 - 24} ${y2} ${x2 - 2} ${y2}`;
      root.append(svg("path", { d, class: "study-map-edge", "marker-end": "url(#study-arrow)" }));
    }
    for (const node of nodes) {
      const t = node.topic;
      const status = statusOf(course.code, t.section) || "open";
      const saved = getNotes(course.code, t.section).claims.length;
      const g = svg("g", { class: "study-map-node is-" + status, tabindex: 0, role: "button",
        "aria-label": course.code + " " + t.section + " " + t.title + ", " + (STATUS[status] || "Not started") + (saved ? ", " + saved + " notes" : "") });
      g.append(svg("title", {}, t.section + " " + t.title));
      g.append(svg("rect", { x: node.x, y: node.y, width: NODE_W, height: NODE_H, rx: 9 }));
      const label = t.title.length > 22 ? t.title.slice(0, 21) + "…" : t.title;
      g.append(svg("text", { x: node.x + 9, y: node.y + 18, class: "study-map-num" }, t.section + (saved ? "  · " + saved + " notes" : "")));
      g.append(svg("text", { x: node.x + 9, y: node.y + 35 }, label));
      const outside = prereqs(course.code, t.section).filter(r => r.code !== course.code);
      if (outside.length) g.append(svg("text", { x: node.x + 2, y: node.y + NODE_H + 12, class: "study-map-ext" }, "needs " + outside.map(r => r.code + " " + r.section).join(", ")));
      const open = () => {
        const card = byId("study-topics")?.querySelector('[data-section="' + t.section + '"]');
        if (!card) return;
        card.scrollIntoView({ block: "center", behavior: "smooth" });
        card.classList.add("is-flash");
        setTimeout(() => card.classList.remove("is-flash"), 1200);
      };
      g.addEventListener("click", open);
      g.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); } });
      root.append(g);
    }
    const legend = el("p", "cgpa-hint study-map-legend", "Arrows point from a prerequisite to the section that builds on it. Click a section to jump to it.");
    box.replaceChildren(root, legend);
  }

  // Lines the learner kept unchanged keep the tutor's "derived from" links; edited lines lose them.
  function reviewedClaims(drafted, texts) {
    return texts.map((text, i) => {
      const index = drafted.findIndex(c => c.text === text);
      const from = index < 0 ? [] : (drafted[index].from || [])
        .map(f => texts.indexOf(drafted[f]?.text)).filter(f => f >= 0 && f < i);
      return { text, from };
    });
  }

  function init() {
    if (!byId("view-study")) return;
    byId("study-course").addEventListener("change", event => { selected = event.target.value; void render(); });
    byId("study-term")?.addEventListener("change", event => {
      if (!studyTerms().includes(event.target.value)) return;
      sem = event.target.value;
      selected = "";
      setStatus("");
      void render();
    });
    mountHandbooks();
    byId("study-root-save").addEventListener("click", () => {
      if (setRoot(byId("study-root").value)) { clearReading(); setStatus("Folder saved for " + termLabel(currentTerm()) + "."); void render(); }
    });
    window.StudyDraw?.mount(byId("study-draw"));
    byId("study-map-toggle").addEventListener("click", () => {
      mapOpen = !mapOpen;
      byId("study-map-toggle").textContent = mapOpen ? "Hide map" : "Show map";
      byId("study-map-toggle").setAttribute("aria-expanded", String(mapOpen));
      renderMap(catalog().find(c => c.code === selected));
    });
    document.addEventListener("planner:view", event => {
      if (event.detail !== "study") return;
      void render();
    });
    document.addEventListener("planner:backup-restored", () => void render());
  }

  window.Study = {
    statusOf, setProgress, setRoot, rootFor, counts,
    terms: studyTerms, term: currentTerm, termOf, headingPattern, isContentsPage, readingFor,
    setTerm: term => { if (!studyTerms().includes(term)) return false; sem = term; selected = ""; void render(); return true; },
    topicTitle: (code, section) => { const found = findTopic(code, section); return found ? code + " " + section + " " + found.topic.title : ""; },
    getSession, saveSession, getNotes, addNotes, clearNotes, knownText, reviewedClaims, prereqs, mapLayout,
    root: () => rootFor(),
    excerptFor: (code, section) => { const found = findTopic(code, section); return found ? excerptFor(code, found.topic) : Promise.resolve({ text: "" }); },
    render: () => void render(),
    getBackup: () => ({ ...structuredClone(state), notes: structuredClone(notes) }),
    // Older backups have no notes: keep the current ones.
    restoreBackup: raw => put(normalize(raw)) && (!isRecord(raw) || raw.notes === undefined || putNotes(raw.notes)),
  };
  init();
})();
