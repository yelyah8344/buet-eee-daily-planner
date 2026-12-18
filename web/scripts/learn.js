(function () {
  "use strict";

  // Study tab › Sessions: Guided teaching and practice sessions.
  // Teach: measure (probe) → plan (dependency map) → teach with question cards.
  // Practice: committed problem + hidden solution, hints, conclude, next problem.
  // Also: side questions on selected text, Cite, attachments, drawings, diagrams, interactive
  // demos, stop/retry, long-session summaries, per-session model, find, Markdown export.
  // Data and prompts: learn-store.js. Knowledge graph: learn-knowledge.js.
  const L = window.LearnStore;
  const invoke = window.__TAURI__?.core?.invoke;
  const byId = id => document.getElementById(id);

  // ── Small DOM helpers (shared with learn-knowledge.js) ──
  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }
  function button(label, onClick, className, title) {
    const b = el("button", className || "planner-button", label);
    b.type = "button";
    if (title) b.title = title;
    b.addEventListener("click", onClick);
    return b;
  }
  // A help-page link. The desktop app asks Windows to open it in the default browser (only
  // the pages learn_open_link knows); the website opens it in a new tab.
  const HELP_LINKS = { "gemini-key": "https://aistudio.google.com/apikey", ollama: "https://ollama.com/" };
  function helpLink(key, text) {
    const a = el("a", "learn-help-link", text);
    a.href = HELP_LINKS[key];
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    if (!window.PLANNER_WEB && invoke) a.addEventListener("click", e => {
      e.preventDefault();
      invoke("learn_open_link", { link: key }).catch(error => setStatus(String(error)));
    });
    return a;
  }
  // A paragraph of plain text with links: parts are strings or nodes.
  function hint(...parts) {
    const p = el("p", "cgpa-hint");
    p.append(...parts);
    return p;
  }
  const escapeHtml = t => String(t).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

  // Minimal, safe Markdown: the text is escaped first, so only these tags can appear.
  const MATH_DELIMS = [
    { left: "$$", right: "$$", display: true }, { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false }, { left: "$", right: "$", display: false },
  ];
  function mdHtml(text) {
    const keep = [];
    const hold = s => "\u0000" + (keep.push(s) - 1) + "\u0000";
    let src = escapeHtml(text || "");
    src = src.replace(/```([a-z0-9]*)\n?([\s\S]*?)```/gi, (_, language, code) => {
      const kind = language.toLowerCase();
      const block = kind === "calc" || kind === "circuit" || kind === "plot" ? ' data-notebook-block="' + kind + '"' : "";
      return hold("<pre><code" + block + ">" + code.replace(/\n$/, "") + "</code></pre>");
    });
    src = src.replace(/\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|\$[^$\n]+?\$/g, m => hold(m));
    src = src.replace(/`([^`\n]+)`/g, (_, c) => hold("<code>" + c + "</code>"));
    const inline = s => s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/(^|[^*\w])\*([^*\n]+)\*(?!\w)/g, "$1<em>$2</em>");
    const out = [];
    let list = null;
    const closeList = () => { if (list) { out.push("</" + list + ">"); list = null; } };
    for (const raw of src.split("\n")) {
      const lineText = raw.trimEnd();
      let m;
      if (!lineText.trim()) { closeList(); continue; }
      if ((m = /^(#{1,4})\s+(.*)$/.exec(lineText))) { closeList(); out.push("<h" + (m[1].length + 3 > 6 ? 6 : m[1].length + 3) + ">" + inline(m[2]) + "</h" + (m[1].length + 3 > 6 ? 6 : m[1].length + 3) + ">"); continue; }
      if ((m = /^\s*[-*•]\s+(.*)$/.exec(lineText))) { if (list !== "ul") { closeList(); out.push("<ul>"); list = "ul"; } out.push("<li>" + inline(m[1]) + "</li>"); continue; }
      if ((m = /^\s*\d+[.)]\s+(.*)$/.exec(lineText))) { if (list !== "ol") { closeList(); out.push("<ol>"); list = "ol"; } out.push("<li>" + inline(m[1]) + "</li>"); continue; }
      if ((m = /^&gt;\s?(.*)$/.exec(lineText))) { closeList(); out.push("<blockquote>" + inline(m[1]) + "</blockquote>"); continue; }
      closeList();
      out.push("<p>" + inline(lineText) + "</p>");
    }
    closeList();
    return out.join("").replace(/<\/p><p>/g, "<br>").replace(/\u0000(\d+)\u0000/g, (_, i) => keep[Number(i)]);
  }
  function md(text, className) {
    const box = el("div", "learn-md" + (className ? " " + className : ""));
    box.innerHTML = mdHtml(text);
    if (typeof window.renderMathInElement === "function") {
      try { window.renderMathInElement(box, { delimiters: MATH_DELIMS, throwOnError: false }); } catch { /* keep LaTeX text */ }
    }
    return box;
  }

  function svgNode(tag, attrs, text) {
    const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, v);
    if (text !== undefined) node.textContent = text;
    return node;
  }

  // Copies an SVG from the model through an element/attribute allowlist (no scripts, links,
  // images, styles or foreignObject). Returns an <svg> element or null.
  function safeSvg(source) {
    let doc;
    try { doc = new DOMParser().parseFromString(String(source).replace(/^[\s\S]*?(<svg[\s>])/i, "$1"), "image/svg+xml"); } catch { return null; }
    const root = doc.documentElement;
    if (!root || root.nodeName.toLowerCase() !== "svg" || doc.getElementsByTagName("parsererror").length) return null;
    const copy = node => {
      const name = node.nodeName.toLowerCase();
      if (!L.SVG_TAGS.includes(name)) return null;
      const out = document.createElementNS("http://www.w3.org/2000/svg", name);
      for (const attr of [...node.attributes]) {
        const a = attr.name.toLowerCase(), v = attr.value;
        if (!L.SVG_ATTRS.includes(a) || /url\((?!#)|javascript:|expression/i.test(v)) continue;
        out.setAttribute(attr.name, v);
      }
      for (const child of node.childNodes) {
        if (child.nodeType === 3) out.append(document.createTextNode(child.nodeValue));
        else if (child.nodeType === 1) { const c = copy(child); if (c) out.append(c); }
      }
      return out;
    };
    const svg = copy(root);
    if (!svg) return null;
    svg.removeAttribute("width"); svg.removeAttribute("height");
    svg.setAttribute("class", "learn-visual-svg");
    return svg;
  }

  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: type || "text/markdown" }));
    a.download = name;
    document.body.append(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  // ── Model calls ──
  let ticket = Date.now(); // stays ahead of tickets used before a page reload
  const modelFor = role => {
    const s = L.getSettings();
    return (role === "cheap" && s.cheap) || s.main || models.fallback || "";
  };

  // One call; returns the reply text. `schema` names a LearnStore schema (or null for text).
  async function chat({ system, messages, schema, model, onTicket }) {
    if (!invoke) throw new Error("The tutor works in the installed Windows planner or on the planner website.");
    const t = ++ticket;
    onTicket?.(t);
    if (!model && !modelFor("main")) await loadModels();
    const m = model || modelFor("main");
    if (!m) throw new Error("Open Settings and connect an AI tutor for Study first.");
    return invoke("learn_chat", {
      system: schema ? system + "\n" + L.schemaHint(schema) : system,
      messages, format: schema ? L.formatFor(m, schema) : null, model: m, effort: L.getSettings().effort, ticket: t,
    });
  }
  const stop = t => { if (invoke && t) invoke("learn_cancel", { ticket: t }).catch(() => {}); };

  async function chatJson(opts) {
    const text = await chat(opts);
    let data = L.parseJson(text);
    if (data) return data;
    const retry = await chat({ ...opts, messages: [...opts.messages, { role: "assistant", content: text.slice(0, 4000) }, { role: "user", content: "That was not a complete JSON object. Reply again, shorter, with the JSON object only." }] });
    data = L.parseJson(retry);
    if (!data) throw new Error("The AI didn't give a usable answer. Try again, or choose another AI in Settings.");
    return data;
  }

  // ── State ──
  let current = null;       // session id on screen
  let pane = "list";        // "new" | "session" | "list"
  const live = new Map();   // id → { busy, ticket, error, images:[], files:[] }
  let pendingMaterial = null; // { text, title } from the knowledge pane
  let models = { groups: {}, ollama: [], fallback: "" };
  let filter = "";
  let findText = "";
  let side = null;          // { sessionId, index, quote }
  const state = id => { if (!live.has(id)) live.set(id, { busy: false, ticket: 0, error: "", images: [], files: [] }); return live.get(id); };
  const setStatus = msg => { const s = byId("view-settings")?.classList.contains("active") ? byId("learn-settings-status") : byId("learn-status"); if (s) s.textContent = msg || ""; };

  const PROVIDER_LABELS = { chatgpt: "ChatGPT", claude: "Claude", openai: "OpenAI key", anthropic: "Anthropic key", gemini: "Gemini key", openrouter: "OpenRouter key" };
  const modelLabel = id => { const m = /^([a-z]+):(.+)$/.exec(id || ""); return m && PROVIDER_LABELS[m[1]] ? m[2] + " (" + PROVIDER_LABELS[m[1]] + ")" : id ? id + " (Ollama Cloud)" : "connect one first"; };

  async function loadModels(refresh) {
    if (!invoke) return;
    try {
      const r = await invoke("learn_models", { refresh: !!refresh });
      models = { ...r, groups: r.groups || {}, ollama: r.ollama || [], fallback: r.default || "" };
    } catch { models = { groups: {}, ollama: [], fallback: "" }; }
  }

  function modelSelect(value, onChange, allowEmpty) {
    const sel = el("select", "learn-model");
    sel.setAttribute("aria-label", "Model");
    if (allowEmpty) sel.append(new Option(allowEmpty, ""));
    const seen = new Set();
    const add = (v, label) => { if (!v || seen.has(v)) return; seen.add(v); sel.append(new Option(label || modelLabel(v), v)); };
    for (const [p, list] of Object.entries(models.groups)) {
      for (const m of list) add(p + ":" + m);
      if (p !== "claude") add(p + ":", PROVIDER_LABELS[p] + ": type a model id…");
    }
    for (const m of models.ollama) add(m);
    if (!window.PLANNER_WEB) add("cloud:", "Ollama Cloud: type a model id…");
    add(value);
    sel.value = value || "";
    sel.addEventListener("change", () => {
      let v = sel.value;
      if (/^[a-z]+:$/.test(v)) {
        const id = prompt("Model id for " + (v === "cloud:" ? "Ollama Cloud, for example gpt-oss:120b" : PROVIDER_LABELS[v.slice(0, -1)]));
        if (!id || !id.trim()) { sel.value = value || ""; return; }
        v = v === "cloud:" ? L.cloudModelId(id.trim()) : v + id.trim();
        add(v); sel.value = v;
      }
      onChange(v);
    });
    return sel;
  }

  // ── Sidebar ──
  function renderSidebar() {
    const list = byId("learn-session-list");
    if (!list) return;
    const q = filter.toLowerCase();
    const sessions = L.listSessions().filter(s => !q || (s.title + " " + s.goal + " " + s.folder).toLowerCase().includes(q));
    const groups = new Map();
    for (const s of sessions) { const f = s.folder || "No folder"; if (!groups.has(f)) groups.set(f, []); groups.get(f).push(s); }
    const nodes = [];
    for (const [folder, items] of [...groups].sort((a, b) => a[0] === "No folder" ? 1 : b[0] === "No folder" ? -1 : a[0].localeCompare(b[0]))) {
      const box = el("details", "learn-folder");
      box.open = true;
      box.append(el("summary", "", folder + " (" + items.length + ")"));
      const ul = el("ul");
      for (const s of items) {
        const li = el("li");
        const b = button(s.title, () => open(s.id), "learn-session-link" + (s.id === current ? " is-current" : ""));
        b.title = (s.kind === "practice" ? "Practice" : "Teach") + " · updated " + s.updated.slice(0, 16).replace("T", " ");
        const badge = el("span", "learn-kind is-" + s.kind, s.kind === "practice" ? "P" : "T");
        b.prepend(badge);
        if (state(s.id).busy) b.append(el("span", "learn-busy-dot", "●"));
        b.addEventListener("contextmenu", e => { e.preventDefault(); lessonMenu(s, e.clientX, e.clientY); });
        li.append(b);
        ul.append(li);
      }
      box.append(ul);
      nodes.push(box);
    }
    if (!nodes.length) nodes.push(el("p", "cgpa-hint", filter ? "No lessons match." : "No lessons yet. Press New lesson, or Teach me on a topic."));
    list.replaceChildren(...nodes);
  }

  // Right-click menu on a lesson in the sidebar: Open or Delete.
  function deleteLesson(s) {
    if (!confirm("Delete the lesson " + s.title + "? This can't be undone.")) return;
    L.deleteSession(s.id);
    if (current === s.id) { current = null; pane = "list"; }
    render();
  }

  function lessonMenu(s, x, y) {
    document.querySelector(".learn-menu")?.remove();
    const menu = el("div", "learn-menu");
    menu.setAttribute("role", "menu");
    const close = () => { menu.remove(); document.removeEventListener("pointerdown", outside, true); document.removeEventListener("keydown", esc, true); };
    const outside = e => { if (!menu.contains(e.target)) close(); };
    const esc = e => { if (e.key === "Escape") close(); };
    const item = (label, fn, cls) => { const b = button(label, () => { close(); fn(); }, "learn-menu-item" + (cls ? " " + cls : "")); b.setAttribute("role", "menuitem"); return b; };
    menu.append(item("Open", () => open(s.id)), item("Delete lesson", () => deleteLesson(s), "is-danger"));
    document.body.append(menu);
    const r = menu.getBoundingClientRect();
    menu.style.left = Math.min(x, innerWidth - r.width - 8) + "px";
    menu.style.top = Math.min(y, innerHeight - r.height - 8) + "px";
    menu.querySelector("button").focus();
    setTimeout(() => { document.addEventListener("pointerdown", outside, true); document.addEventListener("keydown", esc, true); });
  }

  // ── New-session form ──
  function renderNew(main) {
    const form = el("form", "card learn-new");
    form.append(el("h3", "", "New session"));
    const kind = el("div", "learn-seg");
    let chosen = pendingMaterial?.kind || "teach";
    const kinds = [["teach", "Teach me"], ["practice", "Practice"]].map(([v, label]) => {
      const b = button(label, () => { chosen = v; kinds.forEach(x => x.classList.toggle("is-on", x.dataset.v === chosen)); goalLabel.firstChild.textContent = v === "teach" ? "What do you want to understand?" : "What do you want to practise?"; }, "learn-seg-btn");
      b.dataset.v = v;
      b.classList.toggle("is-on", v === chosen);
      return b;
    });
    kind.append(...kinds);
    const goalLabel = el("label");
    goalLabel.append(el("span", "", chosen === "teach" ? "What do you want to understand?" : "What do you want to practise?"));
    const goal = el("textarea");
    goal.rows = 3; goal.maxLength = 2000; goal.required = true;
    goal.placeholder = "e.g. why a synchronous motor's power factor changes with field current";
    goalLabel.append(goal);
    const matLabel = el("label");
    matLabel.append(el("span", "", "Anything to work from? (optional): paste notes or a problem"));
    const material = el("textarea");
    material.rows = 4; material.maxLength = 8000;
    if (pendingMaterial) { material.value = pendingMaterial.text; goal.value = pendingMaterial.goal || ""; }
    matLabel.append(material);
    const row = el("div", "learn-row");
    const folderLabel = el("label");
    folderLabel.append(el("span", "", "Folder"));
    const folder = el("input");
    folder.maxLength = 60;
    folder.value = pendingMaterial?.folder || "";
    folder.setAttribute("list", "learn-folders");
    const datalist = el("datalist");
    datalist.id = "learn-folders";
    for (const f of new Set(L.listSessions().map(s => s.folder).filter(Boolean))) datalist.append(new Option(f));
    folderLabel.append(folder, datalist);
    let model = L.getSettings().main;
    const pick = el("label");
    pick.append(el("span", "", "AI"), modelSelect(model, v => { model = v; }, "Default: " + modelLabel(modelFor("main"))));
    row.append(folderLabel, pick);
    const submit = el("button", "", "Start");
    submit.type = "submit";
    form.append(kind, goalLabel, matLabel, row, submit);
    form.addEventListener("submit", event => {
      event.preventDefault();
      const g = goal.value.trim();
      if (!g) return;
      const s = L.createSession({ kind: chosen, title: g.split("\n")[0].slice(0, 120), goal: g, material: material.value.trim(), folder: folder.value.trim(), model });
      pendingMaterial = null;
      current = s.id; pane = "session";
      render();
      void turn(s.id, { role: "user", auto: true, text: chosen === "practice" ? "Start practice: pose the first problem." : "Start: find out what I already know about this." });
    });
    main.replaceChildren(form);
    goal.focus();
  }

  // ── Session view ──
  function open(id) { current = id; pane = "session"; findText = ""; render(); }

  function render() {
    renderSidebar();
    const main = byId("learn-main");
    if (!main) return;
    const s = current && L.getSession(current);
    if (pane === "new") return renderNew(main);
    if (!s) { main.replaceChildren(el("p", "cgpa-hint learn-empty", "Pick a lesson on the left, or press New lesson. In Teach me, the tutor first asks a few questions to see what you already know, then explains step by step. In Practice, it gives you problems and shows the solution at the end.")); return; }
    renderSession(main, s);
  }

  function header(s) {
    const head = el("div", "learn-head");
    const title = el("h3", "learn-title", s.title);
    title.title = "Click to rename";
    title.tabIndex = 0;
    const rename = () => {
      const t = prompt("Session name", s.title);
      if (t && t.trim()) { s.title = t.trim(); L.putSession(s, false); render(); }
    };
    title.addEventListener("click", rename);
    title.addEventListener("keydown", e => { if (e.key === "Enter") rename(); });
    const tools = el("div", "planner-actions learn-tools");
    tools.append(modelSelect(s.model, v => { s.model = v; L.putSession(s, false); }, "Default: " + modelLabel(modelFor("main"))));
    const folderBtn = button("Folder", () => {
      const f = prompt("Folder for this session (empty for none)", s.folder);
      if (f !== null) { s.folder = f.trim(); L.putSession(s, false); renderSidebar(); }
    });
    tools.append(folderBtn,
      button("Find", () => { const box = byId("learn-find"); box.hidden = !box.hidden; if (!box.hidden) box.querySelector("input").focus(); }, "planner-button", "Find in this session (Ctrl+F)"),
      button("Save to my notes", () => void extract(s.id), "planner-button", "Save the main points of this lesson to My notes"),
      button("Create notebook page", () => window.Notebooks?.fromLesson(s), "planner-button", "Create a notebook page linked to this lesson"),
      button("Export", () => download(s.title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80) + ".md", L.exportMarkdown(L.getSession(s.id))), "planner-button", "Save this lesson as a text file"),
      button("Delete", () => { if (confirm("Delete the session " + s.title + "?")) { L.deleteSession(s.id); current = null; pane = "list"; render(); } }));
    head.append(title, tools);
    return head;
  }

  function planMap(s) {
    const box = el("details", "learn-plan");
    box.open = true;
    const sum = el("summary", "", "Plan" + (s.step ? " · now on " + (s.plan.find(p => p.id === s.step)?.label || s.step) : ""));
    box.append(sum);
    if (s.startPoint) box.append(md("Starting point: " + s.startPoint, "cgpa-hint"));
    const { pos, cols, rows } = L.planLayout(s.plan);
    const NW = 170, NH = 52, GX = 40, GY = 14, P = 12;
    const w = P * 2 + cols * NW + (cols - 1) * GX, h = P * 2 + rows * NH + (rows - 1) * GY;
    const svg = svgNode("svg", { viewBox: "0 0 " + w + " " + h, width: w, height: h, role: "img", "aria-label": "Lesson plan" });
    const defs = svgNode("defs");
    const marker = svgNode("marker", { id: "learn-arrow", viewBox: "0 0 10 10", refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: "auto" });
    marker.append(svgNode("path", { d: "M0 0L10 5L0 10z", class: "study-map-arrowhead" }));
    defs.append(marker);
    svg.append(defs);
    const xy = id => { const p = pos.get(id); return { x: P + p.col * (NW + GX), y: P + p.row * (NH + GY) }; };
    for (const p of s.plan) for (const n of p.needs) {
      const a = xy(n), b = xy(p.id);
      svg.append(svgNode("path", { d: `M${a.x + NW} ${a.y + NH / 2}C${a.x + NW + 20} ${a.y + NH / 2} ${b.x - 20} ${b.y + NH / 2} ${b.x - 2} ${b.y + NH / 2}`, class: "study-map-edge", "marker-end": "url(#learn-arrow)" }));
    }
    for (const p of s.plan) {
      const { x, y } = xy(p.id);
      const st = p.id === s.step ? "is-current" : s.visited.includes(p.id) ? "is-ready" : "is-open";
      const g = svgNode("g", { class: "study-map-node learn-plan-node " + st });
      g.append(svgNode("title", {}, p.label));
      g.append(svgNode("rect", { x, y, width: NW, height: NH, rx: 9 }));
      const words = p.label.split(" ");
      let l1 = "", l2 = "";
      for (const wd of words) { if ((l1 + " " + wd).trim().length <= 24 && !l2) l1 = (l1 + " " + wd).trim(); else l2 = (l2 + " " + wd).trim(); }
      if (l2.length > 24) l2 = l2.slice(0, 23) + "…";
      g.append(svgNode("text", { x: x + 8, y: y + 20 }, l1));
      if (l2) g.append(svgNode("text", { x: x + 8, y: y + 38 }, l2));
      svg.append(g);
    }
    const scroll = el("div", "learn-plan-scroll");
    scroll.append(svg);
    box.append(scroll);
    return box;
  }

  function practiceBar(s) {
    const bar = el("div", "learn-practice-bar");
    const count = r => s.results.filter(x => x === r).length;
    bar.append(el("span", "pill study-pill", "Problems " + (s.problem?.count || 0)), el("span", "pill study-pill is-ready", "Solved " + count("solved")),
      el("span", "pill study-pill", "Partly " + count("partial")), el("span", "pill study-pill is-review", "Not yet " + count("unsolved")));
    if (s.problem && !s.problem.open) bar.append(button("Next problem", () => void turn(s.id, { role: "user", text: "Next problem, please." }), "", "Pose the next problem"));
    if (s.problem?.open) bar.append(button("Show solution", () => void turn(s.id, { role: "user", text: "I'd like to stop here: please conclude and show the solution.", gaveUp: true })));
    return bar;
  }

  function choiceLabel(q, i) { return L.choiceLetter(i) + ") " + q.options[i]; }

  // Learner-visible option order, shuffled once per question and kept for the session view.
  const orders = new WeakMap();
  function optionOrder(q) {
    if (!orders.has(q)) {
      const idx = q.options.map((_, i) => i);
      if (L.getSettings().shuffle) for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
      orders.set(q, idx);
    }
    return orders.get(q);
  }

  function answeredCard(q, a) {
    const box = el("div", "learn-answered");
    if (q.type === "choice") {
      const ul = el("ul", "learn-options is-done");
      q.options.forEach((o, i) => {
        const li = el("li", (i === q.correct ? "is-correct" : "") + (i === a.choice ? " is-picked" : ""));
        li.append(md(choiceLabel(q, i)));
        ul.append(li);
      });
      box.append(ul);
    } else if (a.response) box.append(el("p", "learn-label", "Your answer"), md(a.response));
    if (q.type === "recall" && q.answer) box.append(el("p", "learn-label", "Reference answer"), md(q.answer));
    if (q.explanation && q.type !== "open") box.append(el("p", "learn-label", "Explanation"), md(q.explanation));
    const meta = [];
    if (a.confidence >= 0) meta.push("Confidence: " + L.CONFIDENCE[a.confidence]);
    if (q.type === "choice") meta.push(a.correct ? "Correct" : "Not correct");
    if (meta.length) box.append(el("p", "cgpa-hint", meta.join(" · ")));
    if (a.thinking) box.append(el("p", "learn-label", "Your thinking"), md(a.thinking));
    return box;
  }

  // The open question dock: options, confidence, thinking, submit.
  function questionDock(s, q) {
    const dock = el("form", "card learn-dock");
    dock.append(el("p", "learn-label", q.type === "choice" ? "Choose an answer" : q.type === "recall" ? "Answer from memory" : "Your answer"));
    dock.append(md(q.prompt, "learn-q-prompt"));
    let picked = -1, confidence = -1;
    let response = null;
    if (q.type === "choice") {
      const ul = el("div", "learn-options");
      const btns = [];
      optionOrder(q).forEach((i, shown) => {
        const b = button("", () => { picked = i; btns.forEach(x => x.classList.toggle("is-picked", x === b)); }, "learn-option");
        b.append(el("span", "learn-key", String(shown + 1)), md(q.options[i]));
        b.dataset.index = String(i);
        btns.push(b);
        ul.append(b);
      });
      dock.append(ul);
    } else {
      response = el("textarea", "learn-response");
      response.rows = 3; response.maxLength = 4000;
      response.placeholder = q.type === "recall" ? "Write the answer as you remember it" : "Your answer";
      dock.append(response);
    }
    const conf = el("div", "learn-confidence");
    conf.append(el("span", "learn-label", "Confidence"));
    const confBtns = L.CONFIDENCE.map((label, i) => button(label, () => { confidence = i; confBtns.forEach(x => x.classList.toggle("is-on", x === confBtns[i])); }, "learn-seg-btn"));
    conf.append(...confBtns);
    const thinking = el("textarea", "learn-thinking");
    thinking.rows = 2; thinking.maxLength = 4000;
    thinking.placeholder = "Thinking: your reasoning, what you're unsure of, your reaction (optional)";
    thinking.dataset.cite = "1";
    const submit = el("button", "", "Submit");
    submit.type = "submit";
    dock.append(conf, thinking, submit);
    dock.addEventListener("submit", event => {
      event.preventDefault();
      if (state(s.id).busy) return;
      const r = response ? response.value.trim() : "";
      if (q.type === "choice" && picked < 0) { setStatus("Pick an option first."); return; }
      if (q.type !== "choice" && !r && !thinking.value.trim()) { setStatus("Write an answer or your thinking first."); return; }
      const answer = { type: q.type, choice: picked, correct: q.type === "choice" ? picked === q.correct : null, confidence, thinking: thinking.value.trim(), response: r };
      setStatus("");
      void turn(s.id, { role: "user", text: L.answerText(q, answer), answer });
    });
    dock.addEventListener("keydown", event => {
      if (q.type !== "choice" || event.target.tagName === "TEXTAREA") return;
      const n = Number(event.key);
      if (n >= 1 && n <= q.options.length) { event.preventDefault(); dock.querySelectorAll(".learn-option")[n - 1]?.click(); }
    });
    return dock;
  }

  function messageView(s, m, index) {
    const art = el("article", "learn-msg is-" + m.role);
    art.dataset.index = String(index);
    if (m.role === "user") {
      if (m.answer) return null; // shown inside the answered card
      art.append(el("strong", "", "You"), md(m.text));
      for (const f of m.files || []) art.append(el("span", "pill learn-file", (f.image ? "Image: " : "File: ") + f.name));
      if (m.drawing) art.append(el("span", "pill learn-file", "Drawing attached"));
      return art;
    }
    const d = m.data;
    art.append(el("strong", "", "Tutor"));
    if (d.message) art.append(md(d.message));
    if (d.problem) { const p = el("div", "learn-problem"); p.append(el("p", "learn-label", "Problem " + (problemNumber(s, index) || "")), md(d.problem.statement)); art.append(p); }
    if (d.hint) { const h = el("div", "learn-hint"); h.append(el("p", "learn-label", "Hint"), md(d.hint)); art.append(h); }
    if (d.conclude) {
      const c = el("div", "learn-conclude is-" + d.conclude.outcome);
      c.append(el("p", "learn-label", { solved: "Solved", partial: "Partly solved", unsolved: "Not solved yet" }[d.conclude.outcome]), md(d.conclude.feedback));
      if (d.revealed) { const det = el("details", "learn-solution"); det.open = true; det.append(el("summary", "", "Solution"), md(d.revealed)); c.append(det); }
      art.append(c);
    }
    if (d.question) {
      const next = s.messages[index + 1];
      if (next?.role === "user" && next.answer) { art.append(md(d.question.prompt, "learn-q-prompt")); art.append(answeredCard(d.question, next.answer)); }
      else if (index !== s.messages.length - 1) art.append(md(d.question.prompt, "learn-q-prompt"));
    }
    if (d.probe_done && d.start_point) art.append(md("Starting point found: " + d.start_point, "cgpa-hint"));
    for (const v of m.visuals || []) {
      const fig = el("figure", "learn-visual");
      const svg = safeSvg(v.svg);
      if (svg) fig.append(svg); else fig.append(el("p", "cgpa-hint", "The diagram could not be shown safely."));
      if (v.caption) fig.append(el("figcaption", "", v.caption));
      art.append(fig);
    }
    for (const demo of m.demos || []) art.append(demoView(demo));
    const tools = el("div", "learn-msg-tools");
    const sideCount = (m.side || []).filter(x => x.role === "user").length;
    tools.append(
      button(sideCount ? "Side questions (" + sideCount + ")" : "Ask", () => openSide(s.id, index, ""), "learn-mini", "Ask a side question about this step"),
      button("Diagram", () => void makeVisual(s.id, index), "learn-mini", "Draw a diagram for this message"),
      button("Demo", () => void makeDemo(s.id, index), "learn-mini", "Build an interactive plot for this message"));
    art.append(tools);
    return art;
  }

  function problemNumber(s, index) {
    let n = 0;
    for (let i = 0; i <= index; i++) if (s.messages[i].role === "assistant" && s.messages[i].data.problem) n++;
    return n;
  }

  function renderSession(main, s) {
    const st = state(s.id);
    const nodes = [header(s)];
    const goal = el("p", "cgpa-hint learn-goal", (s.kind === "practice" ? "Practice · " : s.phase === "probe" ? "Measuring what you know · " : s.goalReached ? "Goal reached · " : "Teaching · ") + "Goal: " + (s.goal || s.title));
    nodes.push(goal);
    const find = el("div", "learn-find");
    find.id = "learn-find";
    find.hidden = !findText;
    const fi = el("input");
    fi.type = "search"; fi.placeholder = "Find in this session"; fi.value = findText;
    const count = el("span", "cgpa-hint");
    fi.addEventListener("input", () => { findText = fi.value; highlight(count); });
    fi.addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); jumpFind(); } if (e.key === "Escape") { findText = ""; fi.value = ""; find.hidden = true; highlight(count); } });
    find.append(fi, count);
    nodes.push(find);
    if (s.kind === "teach" && s.plan.length) nodes.push(planMap(s));
    if (s.kind === "practice") nodes.push(practiceBar(s));
    const log = el("div", "learn-log");
    log.id = "learn-log";
    log.setAttribute("role", "log");
    if (s.summary) { const d = el("details", "learn-summary"); d.append(el("summary", "", "Earlier part of this session (summarised)"), el("p", "", s.summary)); log.append(d); }
    s.messages.forEach((m, i) => { if (m.role === "user" && m.auto) return; const v = messageView(s, m, i); if (v) log.append(v); });
    if (st.busy) log.append(el("p", "study-wait", "Thinking…"));
    if (st.error) {
      const err = el("div", "learn-error");
      err.append(el("p", "", st.error), button("Retry", () => void retry(s.id)));
      log.append(err);
    }
    nodes.push(log);
    const last = s.messages[s.messages.length - 1];
    if (!st.busy && last?.role === "assistant" && last.data.question) nodes.push(questionDock(s, last.data.question));
    nodes.push(composer(s));
    main.replaceChildren(...nodes);
    if (findText) highlight(count);
    log.scrollTop = log.scrollHeight;
    if (side?.sessionId === s.id) renderSide();
  }

  function highlight(count) {
    const log = byId("learn-log");
    if (!log) return;
    let n = 0;
    for (const m of log.querySelectorAll(".learn-msg")) {
      const hit = !!findText && m.textContent.toLowerCase().includes(findText.toLowerCase());
      m.classList.toggle("is-found", hit);
      if (hit) n++;
    }
    if (count) count.textContent = findText ? n + " message" + (n === 1 ? "" : "s") : "";
  }
  let findPos = -1;
  function jumpFind() {
    const hits = [...document.querySelectorAll("#learn-log .is-found")];
    if (!hits.length) return;
    findPos = (findPos + 1) % hits.length;
    hits[findPos].scrollIntoView({ block: "center", behavior: "smooth" });
  }

  function composer(s) {
    const st = state(s.id);
    const form = el("form", "learn-composer");
    const ta = el("textarea", "learn-prompt");
    ta.id = "learn-prompt";
    ta.rows = 2; ta.maxLength = 6000;
    ta.dataset.cite = "1";
    ta.placeholder = s.kind === "practice" ? "Your working, a question, or 'next problem' (Ctrl+Enter sends)" : "Reply, ask, or push back on the plan (Ctrl+Enter sends)";
    ta.addEventListener("keydown", e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); form.requestSubmit(); } });
    const chips = el("div", "learn-chips");
    const drawn = () => window.StudyDraw?.hasInk();
    const renderChips = () => {
      chips.replaceChildren(...st.files.map((f, i) => {
        const chip = el("span", "pill learn-file", (f.image ? "Image: " : "File: ") + f.name + " ");
        chip.append(button("×", () => { st.files.splice(i, 1); renderChips(); }, "learn-x", "Remove"));
        return chip;
      }));
    };
    renderChips();
    const fileInput = el("input");
    fileInput.type = "file"; fileInput.multiple = true; fileInput.hidden = true;
    fileInput.accept = "image/png,image/jpeg,.pdf,.txt,.md,.markdown,.tex,.rst,.org,.adoc,.csv";
    fileInput.addEventListener("change", async () => {
      for (const file of fileInput.files) {
        try { st.files.push(await readAttachment(file)); } catch (error) { setStatus(String(error.message || error)); }
      }
      fileInput.value = "";
      renderChips();
    });
    const drawBox = byId("study-draw");
    const actions = el("div", "planner-actions");
    const send = el("button", "", "Send");
    send.type = "submit";
    send.disabled = st.busy;
    actions.append(send);
    if (st.busy) actions.append(button("Stop", () => stop(st.ticket), "planner-button", "Stop the model"));
    actions.append(button("Attach", () => fileInput.click(), "planner-button", "Attach images, PDFs or text files"));
    const drawToggle = button(drawBox && !drawBox.hidden ? "Hide drawing" : "Draw", () => {
      drawBox.hidden = !drawBox.hidden;
      drawToggle.textContent = drawBox.hidden ? "Draw" : "Hide drawing";
      if (!drawBox.hidden) window.StudyDraw?.resize();
    }, "planner-button", "Draw your working for the tutor to read");
    if (drawBox) actions.append(drawToggle);
    form.append(ta, chips, fileInput);
    if (drawBox) form.append(drawBox);
    form.append(actions);
    form.addEventListener("submit", event => {
      event.preventDefault();
      if (st.busy) return;
      const image = drawn() ? window.StudyDraw.exportPng() : null;
      const text = ta.value.trim() || (image ? "Here is my working." : st.files.length ? "Please look at the attached file." : "");
      if (!text) return;
      const images = [...st.files.filter(f => f.image).map(f => f.data), ...(image ? [image] : [])];
      const msg = { role: "user", text, files: st.files.map(f => ({ name: f.name, text: f.text || "", image: !!f.image })), drawing: !!image };
      st.images = images;
      st.files = [];
      if (image) window.StudyDraw.reset();
      void turn(s.id, msg);
    });
    return form;
  }

  // Reads an attachment: images become downscaled JPEG/PNG base64; PDFs and text become text.
  async function readAttachment(file) {
    if (file.size > 25 * 1024 * 1024) throw new Error(file.name + " is over 25 MB.");
    if (/^image\/(png|jpeg)$/.test(file.type)) return { name: file.name, image: true, data: await imageBase64(file) };
    if (/\.pdf$/i.test(file.name)) return { name: file.name, text: (await pdfText(await file.arrayBuffer())).slice(0, 12000) };
    const text = await file.text();
    if (text.slice(0, 8192).includes("\u0000")) throw new Error(file.name + " is not a text file.");
    return { name: file.name, text: text.slice(0, 12000) };
  }

  async function imageBase64(file, max = 1600) {
    // Not an <img> with a blob: URL, which the app's content security policy blocks.
    let img;
    try { img = await createImageBitmap(file); } catch { throw new Error(file.name + " could not be read as an image."); }
    const scale = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
    const ctx = c.getContext("2d");
    ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    img.close();
    return c.toDataURL("image/jpeg", 0.88).split(",")[1];
  }

  // Plain text of a PDF (PDF.js, no OCR). Image-only pages give no text.
  async function pdfText(buffer, maxPages = 200) {
    const asset = p => new URL("vendor/pdfjs/" + p, location.href).href;
    const pdfjs = await import(asset("pdf.min.mjs"));
    if (!pdfjs.GlobalWorkerOptions.workerSrc) pdfjs.GlobalWorkerOptions.workerSrc = asset("pdf.worker.min.mjs");
    const task = pdfjs.getDocument({ data: new Uint8Array(buffer), cMapUrl: asset("cmaps/"), standardFontDataUrl: asset("standard_fonts/"), wasmUrl: asset("wasm/"), iccUrl: asset("iccs/"), isEvalSupported: false });
    const pdf = await task.promise;
    try {
      const pages = [];
      for (let n = 1; n <= Math.min(pdf.numPages, maxPages); n++) {
        const content = await (await pdf.getPage(n)).getTextContent();
        let text = "", lastY = null;
        for (const it of content.items) {
          const y = it.transform?.[5];
          if (lastY !== null && y !== undefined && Math.abs(y - lastY) > 2) text += "\n";
          text += it.str || "";
          if (it.hasEOL) text += "\n";
          lastY = y ?? lastY;
        }
        pages.push(text.trim());
      }
      return pages.join("\n\n");
    } finally { void task.destroy(); }
  }

  // ── One tutor turn ──
  async function extrasFor(s) {
    if (!s.section || !window.Study) return {};
    const out = { known: L.sectionKnown(s.section.course, s.section.section) || window.Study.knownText?.(s.section.course, s.section.section) || "" };
    const st = state(s.id);
    if (st.excerpt === undefined) {
      try { const found = await window.Study.excerptFor?.(s.section.course, s.section.section); st.excerpt = found?.text || ""; }
      catch { st.excerpt = ""; }
    }
    out.excerpt = st.excerpt;
    return out;
  }

  // Undelivered side questions become a note on the next main message.
  function takeSideNotes(s) {
    const lines = [];
    for (const m of s.messages) for (const x of m.side || []) {
      if (x.delivered) continue;
      lines.push((x.role === "user" ? "Q: " : "A: ") + x.text.slice(0, 600));
      x.delivered = true;
    }
    return lines.join("\n").slice(0, 5000);
  }

  async function turn(id, userMsg) {
    const st = state(id);
    let s = L.getSession(id);
    if (!s || st.busy) return;
    const note = takeSideNotes(s);
    if (note) userMsg.side = note;
    userMsg.at = new Date().toISOString();
    s.messages.push(userMsg);
    s = L.putSession(s);
    st.error = ""; st.busy = true;
    render();
    try {
      await compactIfLong(id);
      s = L.getSession(id);
      const extras = await extrasFor(s);
      const messages = L.modelMessages(s);
      const images = st.images;
      if (images.length && messages.length) messages[messages.length - 1].images = images;
      const model = images.length && L.getSettings().vision ? L.getSettings().vision : s.model || modelFor("main");
      const schema = s.kind === "practice" ? "practice" : "teach";
      const raw = await chatJson({ system: L.systemFor(s, extras), messages, schema, model, onTicket: t => { st.ticket = t; } });
      const data = s.kind === "practice" ? L.cleanPractice(raw) : L.cleanTeach(raw);
      if (!data || (s.kind === "teach" && s.phase === "teach" && !data.message && !data.question)) throw new Error("The AI's answer was empty. Try again, or choose another AI in Settings.");
      s = L.getSession(id);
      const wasProbe = s.phase === "probe";
      L.applyReply(s, data);
      s = L.putSession(s);
      st.images = []; // kept until now so Retry sends them again
      st.busy = false;
      render();
      // Measure → teach handoff: the tutor builds the plan straight away.
      if (wasProbe && s.phase === "teach") await turn(id, { role: "user", auto: true, text: "Thanks. Now make the plan from my starting point to the goal and begin teaching." });
    } catch (error) {
      st.error = String(error?.message || error);
      if (st.error === "Stopped.") st.error = "Stopped. Retry to ask again.";
    } finally {
      st.busy = false;
      if (current === id) render(); else renderSidebar();
    }
  }

  async function retry(id) {
    const s = L.getSession(id);
    if (!s) return;
    const last = s.messages[s.messages.length - 1];
    if (!last || last.role !== "user") { state(id).error = ""; render(); return; }
    s.messages.pop();
    L.putSession(s, false);
    await turn(id, last);
  }

  // Summarises the older part of a long session so the model keeps the thread.
  async function compactIfLong(id) {
    const s = L.getSession(id);
    const cut = L.compactionCut(s);
    if (!cut) return;
    const text = L.transcriptText(s, s.compactedUpTo, cut);
    let summary;
    try { summary = await chat({
      system: L.prompt("compact"), model: modelFor("cheap") || s.model,
      messages: [{ role: "user", content: (s.summary ? "Earlier summary:\n" + s.summary + "\n\n" : "") + "Transcript:\n" + text.slice(-30000) }], onTicket: t => { state(id).ticket = t; },
    }); } catch (error) {
      if (String(error?.message || error) === "Stopped.") throw error;
      return; // the session still fits in a request; the next turn tries again
    }
    const fresh = L.getSession(id);
    fresh.summary = summary.slice(0, 2000);
    fresh.compactedUpTo = cut;
    L.putSession(fresh, false);
  }

  // ── Diagrams and demos ──
  function messageForTools(s, index) {
    const d = s.messages[index]?.data;
    return d ? [d.message, d.problem?.statement, d.question?.prompt, d.hint].filter(Boolean).join("\n\n") : "";
  }

  async function makeVisual(id, index) {
    const s = L.getSession(id);
    const st = state(id);
    if (!s || st.busy) return;
    st.busy = true; render(); setStatus("Drawing a diagram…");
    try {
      const raw = await chatJson({ system: L.prompt("visual"), schema: "visual", model: s.model || modelFor("main"),
        messages: [{ role: "user", content: "Topic: " + (s.goal || s.title) + "\n\nTutor message:\n" + messageForTools(s, index) }], onTicket: t => { st.ticket = t; } });
      const svg = typeof raw.svg === "string" ? raw.svg : "";
      if (!safeSvg(svg)) throw new Error("The model's diagram was not a usable SVG. Try again or use a stronger model.");
      const fresh = L.getSession(id);
      const m = fresh.messages[index];
      m.visuals = [...(m.visuals || []), { svg, caption: String(raw.caption || "") }];
      L.putSession(fresh, false);
      setStatus("");
    } catch (error) { setStatus(String(error?.message || error)); }
    finally { st.busy = false; render(); }
  }

  async function makeDemo(id, index) {
    const s = L.getSession(id);
    const st = state(id);
    if (!s || st.busy) return;
    st.busy = true; render(); setStatus("Building an interactive demo…");
    try {
      const raw = await chatJson({ system: L.prompt("demo"), schema: "demo", model: s.model || modelFor("main"),
        messages: [{ role: "user", content: "Topic: " + (s.goal || s.title) + "\n\nTutor message:\n" + messageForTools(s, index) }], onTicket: t => { st.ticket = t; } });
      const demo = L.cleanDemo(raw);
      if (!demo) throw new Error("The model's demo had no plottable curve. Try again.");
      const fresh = L.getSession(id);
      const m = fresh.messages[index];
      m.demos = [...(m.demos || []), demo];
      L.putSession(fresh, false);
      setStatus("");
    } catch (error) { setStatus(String(error?.message || error)); }
    finally { st.busy = false; render(); }
  }

  const COLORS = ["#791f33", "#2b6cb0", "#2f855a"];
  function demoView(demo) {
    const box = el("figure", "learn-demo");
    if (demo.title) box.append(el("figcaption", "", demo.title));
    const values = Object.fromEntries(demo.params.map(p => [p.name, p.value]));
    const W = 520, H = 260, P = 40;
    const svg = svgNode("svg", { viewBox: `0 0 ${W} ${H}`, class: "learn-demo-plot", role: "img", "aria-label": demo.title || "Interactive plot" });
    const draw = () => {
      let series;
      try { series = L.sampleDemo(demo, values); } catch { return; }
      const ys = series.flat().map(p => p[1]).filter(v => v !== null);
      let lo = Math.min(...ys), hi = Math.max(...ys);
      if (!Number.isFinite(lo) || !Number.isFinite(hi)) { lo = -1; hi = 1; }
      if (hi - lo < 1e-12) { hi += 1; lo -= 1; }
      const sx = x => P + (x - demo.xmin) / (demo.xmax - demo.xmin) * (W - P - 10);
      const sy = y => H - P + 10 - (y - lo) / (hi - lo) * (H - P - 10);
      const nodes = [svgNode("line", { x1: P, y1: H - P + 10, x2: W - 10, y2: H - P + 10, class: "learn-axis" }), svgNode("line", { x1: P, y1: 10, x2: P, y2: H - P + 10, class: "learn-axis" })];
      const fmt = v => Math.abs(v) >= 1e4 || (Math.abs(v) < 1e-2 && v !== 0) ? v.toExponential(1) : +v.toFixed(3) + "";
      nodes.push(svgNode("text", { x: P - 4, y: 16, class: "learn-tick", "text-anchor": "end" }, fmt(hi)), svgNode("text", { x: P - 4, y: H - P + 10, class: "learn-tick", "text-anchor": "end" }, fmt(lo)),
        svgNode("text", { x: P, y: H - P + 26, class: "learn-tick" }, fmt(demo.xmin)), svgNode("text", { x: W - 10, y: H - P + 26, class: "learn-tick", "text-anchor": "end" }, fmt(demo.xmax)),
        svgNode("text", { x: (W + P) / 2, y: H - 4, class: "learn-tick", "text-anchor": "middle" }, demo.xlabel), svgNode("text", { x: 12, y: (H - P) / 2, class: "learn-tick", transform: `rotate(-90 12 ${(H - P) / 2})`, "text-anchor": "middle" }, demo.ylabel));
      if (lo < 0 && hi > 0) nodes.push(svgNode("line", { x1: P, y1: sy(0), x2: W - 10, y2: sy(0), class: "learn-zero" }));
      series.forEach((pts, i) => {
        let d = "", pen = false;
        for (const [x, y] of pts) { if (y === null) { pen = false; continue; } d += (pen ? "L" : "M") + sx(x).toFixed(1) + " " + sy(y).toFixed(1); pen = true; }
        nodes.push(svgNode("path", { d, fill: "none", stroke: COLORS[i % 3], "stroke-width": 2 }));
      });
      svg.replaceChildren(...nodes);
    };
    const legend = el("p", "learn-legend");
    demo.curves.forEach((c, i) => { const s = el("span", "", "— " + (c.label || c.expr)); s.style.color = COLORS[i % 3]; legend.append(s); });
    const sliders = el("div", "learn-sliders");
    for (const p of demo.params) {
      const lab = el("label");
      const out = el("output", "", String(values[p.name]));
      const input = el("input");
      Object.assign(input, { type: "range", min: p.min, max: p.max, step: p.step, value: p.value });
      input.addEventListener("input", () => { values[p.name] = Number(input.value); out.textContent = input.value; draw(); });
      lab.append(el("span", "", p.label), input, out);
      sliders.append(lab);
    }
    draw();
    box.append(svg, legend, sliders);
    return box;
  }

  // ── Side questions: a floating panel per tutor message ──
  function openSide(sessionId, index, quote) {
    side = { sessionId, index, quote: quote || "" };
    renderSide();
    byId("learn-side-input")?.focus();
  }

  function renderSide() {
    const panel = byId("learn-side");
    if (!panel) return;
    const s = side && L.getSession(side.sessionId);
    panel.hidden = !s;
    if (!s) return;
    const m = s.messages[side.index];
    if (!m || m.role !== "assistant") { panel.hidden = true; return; }
    const log = byId("learn-side-log");
    const items = (m.side || []).map(x => {
      const a = el("div", "learn-side-msg is-" + x.role);
      if (x.quote) a.append(el("blockquote", "", x.quote));
      a.append(md(x.text));
      return a;
    });
    if (side.quote) { const q = el("blockquote", "learn-side-quote", side.quote); items.push(q); }
    if (side.busy) items.push(el("p", "study-wait", "Thinking…"));
    if (!items.length) items.push(el("p", "cgpa-hint", "Ask anything about this step. The answer stays here and doesn't move the lesson on; the tutor sees it on your next reply."));
    log.replaceChildren(...items);
    log.scrollTop = log.scrollHeight;
  }

  async function askSide(text) {
    if (!side || side.busy) return;
    const s = L.getSession(side.sessionId);
    const m = s?.messages[side.index];
    if (!m) return;
    const q = { role: "user", text, quote: side.quote, delivered: false };
    m.side = [...(m.side || []), q];
    L.putSession(s, false);
    const { sessionId, index } = side;
    side.quote = ""; side.busy = true;
    renderSide();
    try {
      const lesson = L.transcriptText(s, 0, index + 1, { hideOpen: true }).slice(-12000);
      const thread = (m.side || []).map(x => ({ role: x.role, content: (x.quote ? "About this passage: \"" + x.quote + "\"\n" : "") + x.text }));
      const reply = await chat({ system: L.prompt("base") + "\n" + L.prompt("side") + "\n\nLesson so far (quoted reference data):\n\"\"\"\n" + lesson + "\n\"\"\"", messages: thread, model: s.model || modelFor("main") });
      const fresh = L.getSession(sessionId);
      const fm = fresh.messages[index];
      fm.side = [...(fm.side || []), { role: "assistant", text: reply, delivered: false }];
      L.putSession(fresh, false);
    } catch (error) { setStatus(String(error?.message || error)); }
    finally { if (side) side.busy = false; renderSide(); if (current === sessionId) render(); }
  }

  // Selection toolbar: Ask (side question with the quote) and Cite (quote into your answer).
  let lastField = null;
  function initSelection() {
    const bar = byId("learn-selbar");
    document.addEventListener("focusin", e => { if (e.target?.dataset?.cite) lastField = e.target; });
    document.addEventListener("mouseup", () => setTimeout(() => {
      const sel = window.getSelection();
      const text = sel ? String(sel).trim() : "";
      const log = byId("learn-log");
      if (!text || !log || !sel.anchorNode || !log.contains(sel.anchorNode)) { bar.hidden = true; return; }
      const msg = sel.anchorNode.parentElement?.closest(".learn-msg");
      const rect = sel.getRangeAt(0).getBoundingClientRect();
      bar.style.left = Math.max(8, rect.left + rect.width / 2 - 60) + "px";
      bar.style.top = Math.max(8, rect.top - 40) + "px";
      bar.hidden = false;
      bar.dataset.quote = text.slice(0, 600);
      bar.dataset.index = msg?.classList.contains("is-assistant") ? msg.dataset.index : "";
    }, 0));
    byId("learn-sel-ask").addEventListener("click", () => {
      const s = L.getSession(current);
      let index = Number(bar.dataset.index);
      if (!s) return;
      if (!(index >= 0)) index = s.messages.map(m => m.role).lastIndexOf("assistant");
      bar.hidden = true;
      if (index >= 0) openSide(s.id, index, bar.dataset.quote);
    });
    byId("learn-sel-cite").addEventListener("click", () => {
      const field = lastField && document.contains(lastField) ? lastField : byId("learn-prompt");
      bar.hidden = true;
      if (!field) return;
      const quote = "> " + bar.dataset.quote.replace(/\n/g, "\n> ") + "\n";
      field.value = (field.value ? field.value.replace(/\s*$/, "\n") : "") + quote;
      field.focus();
    });
  }

  // ── Save to knowledge (claims + reasoning chains, reviewed before saving) ──
  async function extract(id) {
    const s = L.getSession(id);
    const st = state(id);
    if (!s || st.busy) return;
    if (s.messages.filter(m => m.role === "user" && !m.auto).length < 1) { setStatus("Answer at least one question before saving notes."); return; }
    st.busy = true; render(); setStatus("Picking out the main points…");
    try {
      const raw = await chatJson({ system: L.prompt("extract"), schema: "claims", model: modelFor("cheap") || s.model,
        messages: [{ role: "user", content: "Goal: " + (s.goal || s.title) + (s.summary ? "\nEarlier summary: " + s.summary : "") + "\n\nTranscript:\n" + L.transcriptText(s).slice(-40000) }], onTicket: t => { st.ticket = t; } });
      const draft = L.cleanClaims(raw, 15);
      setStatus("");
      window.LearnKnowledge?.review({
        title: "Save to knowledge: " + s.title, claims: draft.claims, confusions: draft.confusions,
        onSave: (claims, confusions) => {
          L.addClaims({ kind: "session", ref: "session:" + s.id, title: s.title, folder: s.folder, section: s.section ? s.section.course + "/" + s.section.section : "", confusions }, claims);
          const fresh = L.getSession(id); fresh.extracted = true; L.putSession(fresh, false);
          setStatus("Saved " + claims.length + " note" + (claims.length === 1 ? "" : "s") + " to My notes.");
        },
      });
    } catch (error) { setStatus(String(error?.message || error)); }
    finally { st.busy = false; render(); }
  }

  // ── Settings pane: model roles, provider keys, editable prompts ──
  async function renderSettings() {
    const box = byId("learn-settings");
    if (!box) return;
    await loadModels(true);
    const st = L.getSettings();
    const roles = el("div", "card");
    roles.id = "learn-set-models";
    roles.append(el("h3", "", "Step 2 · Choose your tutor"), el("p", "cgpa-hint", "Pick which AI teaches you. Only the ones you connected above show up here. What you type in a lesson is sent to that AI."));
    const row = el("div", "learn-row");
    for (const [key, label] of [["main", "Tutor"], ["cheap", "Notes helper"], ["vision", "Reads your pictures and drawings"]]) {
      const lab = el("label");
      lab.append(el("span", "", label), modelSelect(st[key], v => L.setSettings({ [key]: v }), key === "main" ? "Default: " + modelLabel(models.fallback) : "Same as Tutor"));
      row.append(lab);
    }
    const effort = el("label");
    const effortSel = el("select");
    for (const [v, t] of [["low", "Quick answers"], ["medium", "Balanced"], ["high", "Careful (slower)"]]) effortSel.append(new Option(t, v));
    effortSel.value = st.effort;
    effortSel.addEventListener("change", () => L.setSettings({ effort: effortSel.value }));
    effort.append(el("span", "", "How carefully it thinks"), effortSel);
    row.append(effort);
    const shuffle = el("label", "learn-check");
    const cb = el("input"); cb.type = "checkbox"; cb.checked = st.shuffle;
    cb.addEventListener("change", () => L.setSettings({ shuffle: cb.checked }));
    shuffle.append(cb, document.createTextNode(" Mix up the order of answer choices"));
    roles.append(row, shuffle);

    const links = el("div", "card");
    links.id = "learn-set-connect";
    links.append(el("h3", "", "Step 1 · Connect an AI"), el("p", "cgpa-hint", "Already pay for ChatGPT or Claude? Press Install, then Sign in, and log in with your usual account in the browser. The planner never sees your password."));
    for (const [p, label, plan] of [
      ["chatgpt", "ChatGPT", "a ChatGPT plan"],
      ["claude", "Claude", "a Claude Pro or Max plan"]]) {
      const c = models[p] || {};
      const r = el("div", "learn-key-row");
      const hint = c.signedIn ? "Connected." : c.installed ? "Almost there: press Sign in." : "For people with " + plan + ".";
      r.append(el("span", "learn-key-name", label + (c.signedIn ? " ✓" : "")), el("span", "cgpa-hint", hint));
      const action = c.installed ? "signin" : "install";
      const b = button(!c.installed ? "Install" : c.signedIn ? "Sign in again" : "Sign in", async () => {
        if (!invoke) return;
        b.disabled = true;
        setStatus(action === "install" ? "Installing " + label + "'s program. A window shows the progress…" : "Opening " + label + " sign-in…");
        try {
          await invoke("learn_cli_setup", { provider: p, action });
          setStatus(action === "install" ? label + "'s program is installed. Now press Sign in." : "Finish signing in in the window that opened, close it, then press Check again.");
        } catch (error) { setStatus(String(error)); }
        if (action === "install") void renderSettings(); else b.disabled = false;
      });
      r.append(b);
      links.append(r);
    }
    links.append(button("Check again", () => void renderSettings()));
    // The website can't install or run the ChatGPT/Claude programs; keys only.
    if (window.PLANNER_WEB) links.hidden = true;

    const keys = el("div", "card");
    keys.id = "learn-set-keys";
    keys.append(el("h3", "", "No paid plan? Use Gemini for free"),
      hint("1. Open ", helpLink("gemini-key", "aistudio.google.com/apikey"), " in your browser and sign in with Google. 2. Press Create API key and copy it. 3. Paste it next to Google Gemini below and press Save. It's free, with daily limits."),
      el("p", "cgpa-hint", window.PLANNER_WEB
        ? "A key works like a password: keep it private. It stays locked in this browser, goes only to that AI company, and is never put in your backups. Use your own device, not a shared one."
        : "A key works like a password: keep it private. It stays locked on this PC and is never put in your backups."));
    let status = {};
    if (invoke) { try { status = await invoke("learn_keys_status"); } catch { /* none */ } }
    for (const [p, label] of [["gemini", "Google Gemini"], ["openai", "OpenAI"], ["anthropic", "Anthropic"], ["openrouter", "OpenRouter"]]) {
      const r = el("form", "learn-key-row");
      const input = el("input");
      input.type = "password"; input.autocomplete = "off"; input.maxLength = 400;
      input.placeholder = status[p] ? "Saved (type to replace)" : "Paste key";
      input.setAttribute("aria-label", label + " API key");
      const saveBtn = el("button", "", "Save"); saveBtn.type = "submit";
      r.append(el("span", "learn-key-name", label + (status[p] ? " ✓" : "")), input, saveBtn);
      if (status[p]) r.append(button("Remove", async () => { await invoke("learn_key_set", { provider: p, key: "" }); void renderSettings(); }));
      r.addEventListener("submit", async e => {
        e.preventDefault();
        if (!invoke) return;
        try { await invoke("learn_key_set", { provider: p, key: input.value }); setStatus(label + " key saved."); void renderSettings(); }
        catch (error) { setStatus(String(error)); }
      });
      keys.append(r);
    }

    const prompts = el("details", "card planner-panel learn-advanced");
    prompts.id = "learn-set-advanced";
    prompts.append(el("summary", "", "Advanced (most people can skip this)"),
      ...(window.PLANNER_WEB ? [] : [hint("Ollama Cloud: run ollama signin, then pick Ollama Cloud in a model list. It may need credits on ", helpLink("ollama", "ollama.com"), ".")]),
      el("h4", "", "Tutor instructions"),
      el("p", "cgpa-hint", "These tell the tutor how to behave. Edit them if you like; Reset brings back the original."));
    for (const [k, label] of Object.entries(L.PROMPT_LABELS)) {
      if (k === "cards") continue;
      const det = el("details", "learn-prompt-edit");
      det.append(el("summary", "", label + (L.prompt(k) !== L.DEFAULT_PROMPTS[k] ? " (edited)" : "")));
      const ta = el("textarea");
      ta.rows = 6; ta.maxLength = 6000; ta.value = L.prompt(k);
      det.append(ta, el("div", "planner-actions"));
      det.lastChild.append(
        button("Save", () => { if (L.setPrompt(k, ta.value)) { setStatus("Prompt saved."); void renderSettings(); } }),
        button("Reset", () => { L.setPrompt(k, ""); void renderSettings(); }));
      prompts.append(det);
    }
    const sc = el("div", "card");
    sc.append(el("h3", "", "Shortcuts"), el("p", "cgpa-hint", "Ctrl+Enter sends · 1–6 pick an option in a question · Ctrl+F searches a lesson · Esc closes the side panel · Windows voice typing (Win+H) works in every text box."));
    box.replaceChildren(links, keys, roles, sc, prompts);
  }

  // ── Sub-tabs inside Study ──
  let tab = "sections";
  function showTab(name) {
    tab = name;
    for (const b of document.querySelectorAll("[data-study-tab]")) { const on = b.dataset.studyTab === name; b.classList.toggle("is-on", on); b.setAttribute("aria-selected", String(on)); }
    for (const p of document.querySelectorAll("[data-study-pane]")) p.hidden = p.dataset.studyPane !== name;
    if (name === "sessions") { void loadModels().then(render); }
    if (name === "knowledge") window.LearnKnowledge?.render();
  }

  // ── Entry points for the Sections list and the Knowledge tab ──
  function startForSection(course, topic, mode) {
    const s = L.createSession({ kind: mode === "practice" ? "practice" : "teach", title: course.code + " " + topic.section + " " + topic.title, goal: topic.goal,
      folder: course.code, section: { course: course.code, section: topic.section }, model: L.getSettings().main });
    showTab("sessions");
    current = s.id; pane = "session";
    render();
    void turn(s.id, { role: "user", auto: true, text: mode === "practice" ? "Start practice: pose the first problem." : "Start: find out what I already know about this." });
  }
  function latestForSection(code, section) { return L.listSessions().find(s => s.section?.course === code && s.section?.section === section) || null; }
  function resumeSection(code, section) { const s = latestForSection(code, section); if (s) { showTab("sessions"); open(s.id); } }
  function startFromMaterial(info) { pendingMaterial = info; showTab("sessions"); pane = "new"; render(); }

  function init() {
    if (!byId("learn-main")) return;
    // Older plain-chat tutor sessions move into the session list once.
    try {
      const old = JSON.parse(BSDStore.getItem("bsd_study_sessions_v1"));
      const titleFor = (code, section) => { const c = window.BUET_STUDY?.L2T2?.find(x => x.code === code); const t = c?.topics.find(x => x.section === section); return t ? code + " " + section + " " + t.title : ""; };
      L.migrateOldSessions(old, titleFor);
    } catch { /* nothing to migrate */ }
    for (const b of document.querySelectorAll("[data-study-tab]")) b.addEventListener("click", () => showTab(b.dataset.studyTab));
    byId("learn-new").addEventListener("click", () => { pane = "new"; current = null; render(); });
    byId("learn-search").addEventListener("input", e => { filter = e.target.value; renderSidebar(); });
    byId("learn-side-close").addEventListener("click", () => { side = null; renderSide(); });
    byId("learn-side-form").addEventListener("submit", e => {
      e.preventDefault();
      const input = byId("learn-side-input");
      const text = input.value.trim();
      if (!text) return;
      input.value = "";
      void askSide(text);
    });
    byId("learn-side-input").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); byId("learn-side-form").requestSubmit(); } });
    initSelection();
    document.addEventListener("keydown", e => {
      if (tab !== "sessions" || !byId("learn-main")?.offsetParent) return;
      if (e.key === "Escape" && side) { side = null; renderSide(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f" && current && pane === "session") {
        e.preventDefault();
        const box = byId("learn-find");
        if (box) { box.hidden = false; box.querySelector("input").focus(); }
      }
    });
    document.addEventListener("planner:view", e => {
      if (e.detail === "study") showTab(tab);
      if (e.detail === "settings") void renderSettings();
    });
    document.addEventListener("planner:backup-restored", () => render());
  }

  window.LearnUI = { el, button, md, mdHtml, svgNode, safeSvg, download, chat, chatJson, modelFor, pdfText, setStatus, escapeHtml, imageBase64, cancel: stop };
  window.Learn = { startForSection, resumeSection, latestForSection, startFromMaterial, showTab, render, open };
  init();
})();
