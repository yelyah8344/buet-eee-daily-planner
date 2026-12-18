/* Accessible Ctrl+K command palette: read-only jump across views, Engineering Tools panels,
   courses, notebooks, projects, papers, and flashcard decks. Stores nothing. */
(function () {
  "use strict";

  const MAX_QUERY = 200;
  const MAX_LIMIT = 100;
  const MAX_ITEMS = 2000;
  const DEFAULT_LIMIT = 40;

  const CATEGORIES = Object.freeze([
    "view",
    "engineering",
    "course",
    "notebook",
    "deck",
  ]);

  const CATEGORY_LABELS = Object.freeze({
    view: "View",
    engineering: "Engineering Tool",
    course: "Course",
    notebook: "Notebook",
    project: "Project",
    paper: "Paper",
    deck: "Flashcard Deck",
  });

  const DEFAULT_VIEWS = Object.freeze([
    { id: "overview", label: "Dashboard" },
    { id: "routine", label: "Routine" },
    { id: "assessments", label: "Assessments" },
    { id: "results", label: "Results" },
    { id: "tuitions", label: "Tuitions" },
    { id: "academics", label: "Academics" },
    { id: "engineering", label: "Engineering Tools" },
    { id: "laboratory", label: "Laboratory" },
    { id: "programming", label: "Programming" },
    { id: "practice", label: "Term Final Practice" },
    { id: "study", label: "Study" },
    { id: "notebooks", label: "Notebooks" },
    { id: "assistant", label: "Assistant" },
    { id: "settings", label: "Settings" },
  ]);

  const ENGINEERING_TOOLS = Object.freeze([
    { id: "circuitlab", label: "Circuit Lab (schematic simulator)", subject: "Circuits" },
    { id: "dsp", label: "DSP visualizer", subject: "Signals, Systems & DSP" },
    { id: "convolution", label: "Discrete convolution (linear / circular)", subject: "Signals, Systems & DSP" },
    { id: "sampling", label: "Sampling and aliasing demo", subject: "Signals, Systems & DSP" },
    { id: "fir", label: "FIR windowed-sinc filter design", subject: "Signals, Systems & DSP" },
    { id: "control", label: "Control system analyzer", subject: "Control Systems" },
    { id: "tf", label: "Transfer function analyzer", subject: "Control Systems" },
    { id: "statespace", label: "State-space analyzer", subject: "Control Systems" },
    { id: "logic", label: "Digital logic simulator", subject: "Digital Logic" },
    { id: "numconv", label: "Number system converter", subject: "Digital Logic" },
    { id: "kmap", label: "Boolean minimiser and K-map", subject: "Digital Logic" },
    { id: "sequential", label: "Sequential logic simulator", subject: "Digital Logic" },
    { id: "math", label: "Mathematical solver", subject: "Mathematics & Numerical Methods" },
    { id: "matrix", label: "Matrix solver", subject: "Mathematics & Numerical Methods" },
    { id: "complex", label: "Complex calculator", subject: "Mathematics & Numerical Methods" },
    { id: "ode", label: "ODE solver (RK4)", subject: "Mathematics & Numerical Methods" },
    { id: "stats", label: "Statistics and probability", subject: "Mathematics & Numerical Methods" },
    { id: "transformer", label: "Transformer (OC/SC tests)", subject: "Power Systems & Machines" },
    { id: "dcmachine", label: "DC machine (shunt / separate)", subject: "Power Systems & Machines" },
    { id: "induction", label: "Induction motor (Thevenin)", subject: "Power Systems & Machines" },
    { id: "syncmachine", label: "Synchronous machine (round rotor)", subject: "Power Systems & Machines" },
    { id: "perunit", label: "Per-unit conversion", subject: "Power Systems & Machines" },
    { id: "threephase", label: "Three-phase Wye/Delta loads", subject: "Power Systems & Machines" },
    { id: "pfcorrection", label: "Power factor correction", subject: "Power Systems & Machines" },
    { id: "txline", label: "Transmission line (ABCD)", subject: "Power Systems & Machines" },
    { id: "fault", label: "Fault analysis (sequence networks)", subject: "Power Systems & Machines" },
    { id: "loadflow", label: "Load flow (Newton-Raphson)", subject: "Power Systems & Machines" },
    { id: "modulation", label: "Modulation (AM, FM, BPSK, QPSK, 16-QAM)", subject: "Communication & Information Theory" },
    { id: "ber", label: "BER (theory vs seeded simulation)", subject: "Communication & Information Theory" },
    { id: "infotheory", label: "Information theory (entropy, capacity, Huffman)", subject: "Communication & Information Theory" },
    { id: "smith", label: "Smith chart and impedance matching", subject: "Electromagnetics & Antennas" },
    { id: "fieldmap", label: "Point charge / line current field map", subject: "Electromagnetics & Antennas" },
    { id: "antenna", label: "Antenna pattern (dipole, linear array)", subject: "Electromagnetics & Antennas" },
    { id: "pnjunction", label: "PN junction (Vbi, depletion, I-V)", subject: "Semiconductor Devices" },
    { id: "semiconductor", label: "Semiconductor carriers and Fermi level (300 K)", subject: "Semiconductor Devices" },
    { id: "unitconv", label: "Unit converter (EEE and SI)", subject: "EEE Utilities & Reference" },
    { id: "constants", label: "Scientific constants (CODATA 2022)", subject: "EEE Utilities & Reference" },
    { id: "resistor", label: "Resistor colour code (4, 5, 6 band)", subject: "EEE Utilities & Reference" },
    { id: "eseries", label: "E12 / E24 / E96 value and divider finder", subject: "EEE Utilities & Reference" },
    { id: "formulas", label: "EEE formula library", subject: "EEE Utilities & Reference" },
  ]);

  const $ = id => document.getElementById(id);
  const el = (tag, text = "", className = "") =>
    Object.assign(document.createElement(tag), { textContent: text, className });
  const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);

  function navLabel(btn) {
    const textNode = [...(btn.childNodes || [])].find(node => node.nodeType === 3 && node.textContent.trim());
    return (textNode ? textNode.textContent : btn.textContent || "").trim();
  }

  function semLabel(sem) {
    return window.BUET_CATALOG?.SEMESTERS?.[sem]?.label || sem || "";
  }

  function collectViews() {
    const buttons = [...document.querySelectorAll("nav button[data-view]")];
    const source = buttons.length
      ? buttons.map(btn => ({ id: btn.dataset.view, label: navLabel(btn) })).filter(v => v.id && v.label)
      : DEFAULT_VIEWS;
    return source.map(v => ({
      uid: "view:" + v.id,
      category: "view",
      badge: CATEGORY_LABELS.view,
      id: v.id,
      title: v.label,
      subtitle: "Planner section",
      keywords: v.id + " " + v.label + " tab view",
    }));
  }

  function collectEngineeringTools() {
    const domOpts = [...document.querySelectorAll("#engineering-tool option")];
    const source = domOpts.length
      ? domOpts.map(opt => ({
          id: opt.value,
          label: opt.textContent.trim(),
          subject: opt.parentElement?.tagName === "OPTGROUP" ? opt.parentElement.label.trim() : "Engineering Tools",
        })).filter(t => t.id && t.label)
      : ENGINEERING_TOOLS;
    return source.map(t => ({
      uid: "engineering:" + t.id,
      category: "engineering",
      badge: CATEGORY_LABELS.engineering,
      id: t.id,
      title: t.label,
      subtitle: t.subject,
      keywords: t.id + " " + t.label + " " + t.subject + " engineering tool",
    }));
  }

  function collectCourses() {
    const catalog = window.BUET_CATALOG;
    const semesters = catalog?.SEMESTERS || window.__BSD_TEST__?.SEMESTERS || {};
    const order = catalog?.SEM_ORDER || Object.keys(semesters);
    const activeSem = catalog?.active?.() || "";
    const out = [];
    for (const sem of order) {
      const info = semesters[sem];
      if (!info || !Array.isArray(info.courses)) continue;
      for (const course of info.courses) {
        if (!course?.code) continue;
        const term = info.label || sem;
        const kind = course.theory ? "Theory" : "Sessional";
        out.push({
          uid: "course:" + sem + ":" + course.code,
          category: "course",
          badge: CATEGORY_LABELS.course,
          id: course.code,
          sem,
          code: course.code,
          title: course.code + " - " + (course.name || course.code),
          subtitle: term + (sem === activeSem ? " (Active term)" : "") + " · " + kind,
          keywords: [sem, term, course.code, course.code.replace(/\s+/g, ""), course.name, kind].filter(Boolean).join(" "),
        });
      }
    }
    return out;
  }

  function collectNotebooks() {
    if (typeof window.Notebooks?.list !== "function") return [];
    return window.Notebooks.list().map(note => ({
      uid: "notebook:" + note.id,
      category: "notebook",
      badge: CATEGORY_LABELS.notebook,
      id: note.id,
      sem: note.sem,
      course: note.course || "",
      title: note.title || "Untitled page",
      subtitle: [note.course || "General", semLabel(note.sem)].filter(Boolean).join(" · "),
      keywords: [note.title, note.course, note.sem, semLabel(note.sem), (note.body || "").slice(0, 120)].filter(Boolean).join(" "),
    }));
  }

  function collectProjects() {
    if (typeof window.PlannerProjects?.list !== "function") return [];
    return window.PlannerProjects.list().map(project => ({
      uid: "project:" + project.id,
      category: "project",
      badge: CATEGORY_LABELS.project,
      id: project.id,
      sem: project.sem || "",
      course: project.course || "",
      title: project.title,
      subtitle: [project.course || "General", semLabel(project.sem), project.members].filter(Boolean).join(" · "),
      keywords: [project.title, project.course, project.sem, project.members, (project.description || "").slice(0, 120)].filter(Boolean).join(" "),
    }));
  }

  function collectPapers() {
    if (typeof window.CareerResearch?.listPapers !== "function") return [];
    return window.CareerResearch.listPapers().map(paper => ({
      uid: "paper:" + paper.id,
      category: "paper",
      badge: CATEGORY_LABELS.paper,
      id: paper.id,
      citeKey: paper.citeKey || "",
      title: paper.title,
      subtitle: [paper.authors, paper.venue, paper.year].filter(Boolean).join(" · ") || "Research paper",
      keywords: [paper.title, paper.authors, paper.venue, paper.year, paper.citeKey, paper.doi, ...(paper.tags || [])].filter(Boolean).join(" "),
    }));
  }

  function collectDecks() {
    if (typeof window.RevisionCards?.listDecks !== "function") return [];
    return window.RevisionCards.listDecks().map(deck => ({
      uid: "deck:" + deck.id,
      category: "deck",
      badge: CATEGORY_LABELS.deck,
      id: deck.id,
      sem: deck.sem,
      course: deck.course,
      title: deck.name,
      subtitle: [deck.course, semLabel(deck.sem)].filter(Boolean).join(" · "),
      keywords: [deck.name, deck.course, deck.sem, semLabel(deck.sem)].filter(Boolean).join(" "),
    }));
  }

  function collectItems() {
    return [
      ...collectViews(),
      ...(window.CourseBooks?.available() ? [{
        uid: "view:books",
        category: "view",
        badge: CATEGORY_LABELS.view,
        id: "books",
        title: "Books",
        subtitle: "Academics",
        keywords: "books textbooks chapters reading list",
      }] : []),
      {
        uid: "view:lab-sheets",
        category: "view",
        badge: CATEGORY_LABELS.view,
        id: "lab-sheets",
        title: "Lab sheets",
        subtitle: "Laboratory",
        keywords: "lab sheets laboratory experiments pdf",
      },
      ...[["numeric", "Numeric Lab", "matrix numerical plots"], ["cpp", "C/C++ Lab", "clang compiler code"]].map(([tab, title, keywords]) => ({
        uid: "view:programming-" + tab,
        category: "view",
        badge: CATEGORY_LABELS.view,
        id: "programming-" + tab,
        title,
        subtitle: "Programming",
        keywords,
      })),
      ...collectEngineeringTools(),
      ...collectCourses(),
      ...collectNotebooks(),
      // Projects and Career and Research are hidden for now, so their items are not offered.
      ...collectDecks(),
    ].slice(0, MAX_ITEMS);
  }

  function scoreItem(item, qLower, tokens) {
    if (!qLower) return 1;
    const title = item.title.toLowerCase();
    const sub = item.subtitle.toLowerCase();
    const kw = item.keywords.toLowerCase();
    const haystack = title + " " + sub + " " + kw;
    for (const token of tokens) {
      if (!haystack.includes(token)) return 0;
    }

    let base = 150;
    if (title === qLower) base = 1000;
    else if (title.startsWith(qLower)) base = 750;
    else if (title.includes(qLower)) base = 550 - Math.min(80, title.indexOf(qLower));
    else if (sub.includes(qLower)) base = 350 - Math.min(60, sub.indexOf(qLower));

    let tokenScore = 0;
    for (const token of tokens) {
      const titleIdx = title.indexOf(token);
      if (titleIdx >= 0) {
        const boundary = titleIdx === 0 || /[^a-z0-9]/.test(title[titleIdx - 1]) ? 20 : 0;
        tokenScore += 60 + boundary - Math.min(25, titleIdx * 0.5);
        continue;
      }
      const subIdx = sub.indexOf(token);
      if (subIdx >= 0) {
        tokenScore += 25 - Math.min(10, subIdx * 0.25);
        continue;
      }
      tokenScore += 10;
    }

    return base + tokenScore - Math.min(20, title.length * 0.25);
  }

  function search(query = "", options = {}) {
    if (typeof query !== "string") throw new Error("Search query must be text.");
    if (query.length > MAX_QUERY) {
      throw new Error("Search query must be " + MAX_QUERY + " characters or fewer.");
    }
    if (!isRecord(options)) throw new Error("Search options must be an object.");

    const category = options.category === undefined || options.category === "" ? "" : options.category;
    if (category && !CATEGORIES.includes(category)) {
      throw new Error("Invalid search category.");
    }

    let limit = DEFAULT_LIMIT;
    if (options.limit !== undefined) {
      if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > MAX_LIMIT) {
        throw new Error("Search limit must be a whole number from 1 to " + MAX_LIMIT + ".");
      }
      limit = options.limit;
    }

    const qLower = query.trim().toLowerCase();
    const tokens = qLower ? qLower.split(/\s+/).filter(Boolean) : [];
    const items = collectItems().filter(item => !category || item.category === category);

    if (!tokens.length) return items.slice(0, limit);

    const scored = [];
    for (const item of items) {
      const score = scoreItem(item, qLower, tokens);
      if (score > 0) scored.push({ item, score });
    }
    scored.sort((a, b) => b.score - a.score || a.item.title.localeCompare(b.item.title));
    return scored.slice(0, limit).map(entry => entry.item);
  }

  function focusElement(node, options) {
    if (!node || node.disabled || node.hidden || typeof node.focus !== "function") return false;
    node.focus(options);
    return true;
  }

  function openView(view) {
    if (window.PlannerNav) window.PlannerNav.open(view);
    else document.querySelector('nav button[data-view="' + view + '"]')?.click();
    const heading = $("view-" + view)?.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      focusElement(heading, { preventScroll: true });
    }
  }

  function jumpTo(itemOrUid) {
    const item = typeof itemOrUid === "string"
      ? collectItems().find(entry => entry.uid === itemOrUid)
      : itemOrUid;
    if (!isRecord(item) || !CATEGORIES.includes(item.category)) {
      throw new Error("Choose a valid search result to open.");
    }

    if (item.category === "view") {
      if (item.id === "books") {
        if (!window.CourseBooks?.available()) return false;
        openView("academics");
        window.CourseBooks.focus();
      } else if (item.id === "lab-sheets") {
        openView("laboratory");
        window.LabSheets?.focus();
      } else if (item.id === "programming-numeric" || item.id === "programming-cpp") {
        window.ProgrammingLabs?.select(item.id.slice("programming-".length), false);
        openView("programming");
      } else {
        openView(item.id);
      }
      return true;
    }

    if (item.category === "engineering") {
      openView("engineering");
      const select = $("engineering-tool");
      if (select) {
        select.value = item.id;
        select.dispatchEvent(new Event("change"));
      }
      const panel = document.querySelector('[data-engineering-panel="' + item.id + '"]');
      const candidates = panel?.querySelectorAll?.("input:not([disabled]), textarea:not([disabled]), select:not([disabled]), button:not([disabled])") || [];
      for (const candidate of candidates) {
        if (!candidate.closest?.("[hidden]") && focusElement(candidate)) break;
      }
      return true;
    }

    if (item.category === "course") {
      if (window.Study?.selectCourse?.(item.sem, item.code)) {
        openView("study");
        window.Learn?.showTab?.("sections");
        focusElement($("study-course"));
        return true;
      }
      const activeSem = window.BUET_CATALOG?.active?.() || "";
      if (item.sem && activeSem !== item.sem) {
        const semSel = $("semester-select");
        if (semSel) {
          semSel.value = item.sem;
          semSel.dispatchEvent(new Event("change"));
        } else {
          window.__BSD_ROUTINE_HOOK__?.switchSemester?.(item.sem);
        }
      }
      openView("assessments");
      const card = [...document.querySelectorAll(".course-assess-card")].find(node => node.dataset.course === item.code);
      if (card) {
        card.tabIndex = -1;
        focusElement(card);
        card.scrollIntoView?.({ block: "nearest" });
      }
      return true;
    }

    if (item.category === "notebook") {
      if (window.Notebooks?.open?.(item.id)) return true;
      openView("notebooks");
      return true;
    }

    if (item.category === "project") {
      openView("projects");
      const termFilter = $("projects-filter-term");
      const searchInput = $("projects-search");
      if (termFilter && termFilter.value !== "") {
        termFilter.value = "";
        termFilter.dispatchEvent(new Event("change"));
      }
      if (searchInput && searchInput.value !== "") {
        searchInput.value = "";
        searchInput.dispatchEvent(new Event("input"));
      }
      const projects = window.PlannerProjects?.list?.() || [];
      const index = projects.findIndex(p => p.id === item.id);
      const buttons = [...document.querySelectorAll("#projects-list li button")];
      const targetBtn = index >= 0 && buttons[index] ? buttons[index] : buttons.find(b => b.textContent === item.title);
      targetBtn?.click();
      return true;
    }

    if (item.category === "paper") {
      openView("career-research");
      document.querySelector('[data-cr-tab="research"]')?.click();
      const tagFilter = $("cr-paper-filter-tag");
      const statusFilter = $("cr-paper-filter-status");
      const searchInput = $("cr-paper-search");
      if (tagFilter && tagFilter.value !== "") {
        tagFilter.value = "";
        tagFilter.dispatchEvent(new Event("change"));
      }
      if (statusFilter && statusFilter.value !== "") {
        statusFilter.value = "";
        statusFilter.dispatchEvent(new Event("change"));
      }
      if (searchInput) {
        searchInput.value = item.citeKey || item.title;
        searchInput.dispatchEvent(new Event("input"));
        focusElement(searchInput);
      }
      return true;
    }

    if (item.category === "deck") {
      openView("practice");
      document.querySelector('[data-exam-tab="revision"]')?.click();
      document.querySelector('[data-rev-tab="workspace"]')?.click();
      const semFilter = $("rev-filter-sem");
      const courseFilter = $("rev-filter-course");
      if (semFilter && semFilter.value !== "") {
        semFilter.value = "";
        semFilter.dispatchEvent(new Event("change"));
      }
      if (courseFilter && courseFilter.value !== "") {
        courseFilter.value = "";
        courseFilter.dispatchEvent(new Event("change"));
      }
      const decks = window.RevisionCards?.listDecks?.() || [];
      const index = decks.findIndex(d => d.id === item.id);
      const buttons = [...document.querySelectorAll("#rev-deck-list .rev-deck-row .dashboard-link")];
      const targetBtn = index >= 0 && buttons[index] ? buttons[index] : buttons.find(b => b.textContent === item.title);
      targetBtn?.click();
      return true;
    }

    return false;
  }

  // ── Accessible Dialog UI ──
  let dialogOpen = false;
  let results = [];
  let activeIndex = -1;
  let lastFocus = null;

  function ensureDialog() {
    let dialog = $("command-palette-dialog");
    if (dialog) return dialog;
    dialog = document.createElement("dialog");
    dialog.id = "command-palette-dialog";
    dialog.className = "planner-dialog cmd-palette-dialog";
    dialog.setAttribute("aria-labelledby", "cmd-palette-title");

    const head = el("div", "", "cmd-palette-head");
    const title = el("h2", "Quick jump", "cmd-palette-heading");
    title.id = "cmd-palette-title";
    const closeBtn = el("button", "Close", "planner-button");
    closeBtn.type = "button";
    closeBtn.id = "cmd-palette-close";
    head.append(title, closeBtn);

    const label = document.createElement("label");
    label.className = "cmd-palette-search-label";
    label.append(el("span", "Search views, tools, courses, notebooks, projects, papers, and flashcard decks"));
    const input = document.createElement("input");
    input.id = "cmd-palette-input";
    input.type = "search";
    input.maxLength = MAX_QUERY;
    input.autocomplete = "off";
    input.spellcheck = false;
    input.placeholder = "Type a view, tool, course code, note, project, paper, or deck";
    input.setAttribute("role", "combobox");
    input.setAttribute("aria-autocomplete", "list");
    input.setAttribute("aria-expanded", "true");
    input.setAttribute("aria-controls", "cmd-palette-results");
    label.append(input);

    const status = el("p", "", "cgpa-hint");
    status.id = "cmd-palette-status";
    status.setAttribute("role", "status");

    const list = el("ul", "", "cmd-palette-results");
    list.id = "cmd-palette-results";
    list.setAttribute("role", "listbox");
    list.setAttribute("aria-label", "Search results");

    dialog.append(head, label, status, list);
    document.body?.appendChild?.(dialog);
    return dialog;
  }

  function syncSelection() {
    const list = $("cmd-palette-results");
    const input = $("cmd-palette-input");
    if (!list || !input) return;
    const options = [...list.children];
    options.forEach((opt, idx) => {
      const selected = idx === activeIndex;
      opt.setAttribute("aria-selected", String(selected));
      if (selected) opt.scrollIntoView?.({ block: "nearest" });
    });
    if (activeIndex >= 0 && options[activeIndex]) {
      input.setAttribute("aria-activedescendant", options[activeIndex].id);
    } else {
      input.removeAttribute("aria-activedescendant");
    }
  }

  function renderResults(queryOverride) {
    const input = $("cmd-palette-input");
    const list = $("cmd-palette-results");
    const status = $("cmd-palette-status");
    if (!input || !list) return;

    const query = typeof queryOverride === "string"
      ? queryOverride
      : (typeof input.value === "string" ? input.value : "");

    try {
      results = search(query);
      activeIndex = results.length ? 0 : -1;
      if (status) {
        status.textContent = results.length
          ? results.length + (results.length === 1 ? " result" : " results") + " (Enter to jump, Up/Down to move)"
          : "No matching views, tools, courses, or items.";
      }
      list.replaceChildren(...results.map((item, idx) => {
        const li = el("li", "", "cmd-palette-item");
        li.id = "cmd-palette-opt-" + idx;
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(idx === activeIndex));
        const copy = el("div", "", "cmd-palette-copy");
        copy.append(el("span", item.title, "cmd-palette-title"), el("span", item.subtitle, "cmd-palette-sub"));
        li.append(copy, el("span", item.badge, "cmd-palette-badge"));
        li.addEventListener("click", () => {
          close();
          jumpTo(item);
        });
        return li;
      }));
      syncSelection();
    } catch (err) {
      if (status) status.textContent = err.message;
      list.replaceChildren();
    }
  }

  function open(initialQuery = "") {
    if (typeof initialQuery !== "string") throw new Error("Initial query must be text.");
    const dialog = ensureDialog();
    bindDialogEvents(dialog);
    if (!dialogOpen) lastFocus = document.activeElement;
    dialogOpen = true;
    const input = $("cmd-palette-input");
    if (input) input.value = initialQuery;
    if (typeof dialog.showModal === "function") {
      if (!dialog.open) dialog.showModal();
    } else {
      dialog.open = true;
      dialog.hidden = false;
    }
    renderResults(initialQuery);
    input?.focus?.();
    input?.select?.();
    return true;
  }

  function close() {
    const dialog = $("command-palette-dialog");
    dialogOpen = false;
    if (dialog) {
      if (typeof dialog.close === "function" && dialog.open) dialog.close();
      else {
        dialog.open = false;
        dialog.hidden = true;
      }
    }
    if (lastFocus && document.contains?.(lastFocus)) {
      lastFocus.focus?.({ preventScroll: true });
    }
    lastFocus = null;
  }

  function bindDialogEvents(dialog) {
    if (!dialog || dialog.dataset?.bound === "1") return;
    if (dialog.dataset) dialog.dataset.bound = "1";

    $("cmd-palette-close")?.addEventListener("click", close);
    dialog.addEventListener("cancel", event => {
      event.preventDefault();
      close();
    });
    dialog.addEventListener("click", event => {
      if (event.target === dialog) close();
    });

    const input = $("cmd-palette-input");
    input?.addEventListener("input", () => renderResults());
    input?.addEventListener("keydown", event => {
      if (event.key === "ArrowDown") {
        event.preventDefault();
        if (!results.length) return;
        activeIndex = (activeIndex + 1) % results.length;
        syncSelection();
      } else if (event.key === "ArrowUp") {
        event.preventDefault();
        if (!results.length) return;
        activeIndex = (activeIndex - 1 + results.length) % results.length;
        syncSelection();
      } else if (event.key === "Enter") {
        if (activeIndex >= 0 && results[activeIndex]) {
          event.preventDefault();
          const chosen = results[activeIndex];
          close();
          jumpTo(chosen);
        }
      } else if (event.key === "Escape") {
        event.preventDefault();
        close();
      }
    });
  }

  function init() {
    const dialog = $("command-palette-dialog");
    if (dialog) bindDialogEvents(dialog);
    document.addEventListener("planner:books-availability", () => {
      if (dialogOpen) renderResults();
    });

    for (const btn of document.querySelectorAll("[data-command-palette]")) {
      btn.addEventListener("click", () => open(""));
    }

    document.addEventListener("keydown", event => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey &&
          typeof event.key === "string" && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (dialogOpen) close();
        else open("");
      }
    });
  }

  window.CommandPalette = Object.freeze({
    CATEGORIES,
    CATEGORY_LABELS,
    ENGINEERING_TOOLS,
    collectItems,
    search,
    jumpTo,
    open,
    close,
    isOpen: () => dialogOpen,
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
