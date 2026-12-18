(function () {
  "use strict";

  // Study tab › My notes.
  // Knowledge: claims (propositions) and reasoning chains from sessions and imported notes,
  // grouped by source and folder, as a list or a graph; pick claims to teach, practise or card.
  const L = window.LearnStore;
  const byId = id => document.getElementById(id);
  const U = () => window.LearnUI;
  const IMPORT_EXT = /\.(txt|md|markdown|rst|org|adoc|tex|pdf)$/i;

  let picked = new Set();
  let query = "";
  let view = "list";
  let focusProp = "";
  const setStatus = msg => { const s = byId("knowledge-status"); if (s) s.textContent = msg || ""; };

  // ── Review dialog: edit drafted claims (one per line) before they are saved ──
  let reviewing = null;
  function review({ title, claims, confusions, onSave, showConfusions = true }) {
    reviewing = { claims, onSave };
    byId("learn-review-heading").textContent = title;
    byId("learn-review-claims").value = claims.map(c => c.text).join("\n");
    byId("learn-review-confusions").value = (confusions || []).join("\n");
    byId("learn-review-confusions-wrap").hidden = !showConfusions;
    byId("learn-review-hint").textContent = claims.length ? "One note per line. Edit, delete or add lines as you like." : "Nothing was found. Add your own lines if you like.";
    byId("learn-review").showModal();
  }
  function reviewedClaims(drafted, texts) {
    return texts.map((text, i) => {
      const at = drafted.findIndex(c => c.text === text);
      const from = at < 0 ? [] : (drafted[at].from || []).map(f => texts.indexOf(drafted[f]?.text)).filter(f => f >= 0 && f < i);
      return { text, from };
    });
  }
  function saveReview() {
    if (!reviewing) return;
    const lines = id => byId(id).value.split("\n").map(t => t.replace(/\s+/g, " ").trim()).filter(Boolean).map(t => t.slice(0, 300));
    const claims = reviewedClaims(reviewing.claims, lines("learn-review-claims"));
    if (claims.length) reviewing.onSave(claims, lines("learn-review-confusions").slice(0, 6));
    reviewing = null;
    renderKnowledge();
  }

  // ── Notes import ──
  let importing = false;
  async function importFiles(files) {
    if (importing) return;
    const list = [...files].filter(f => {
      if (!IMPORT_EXT.test(f.name)) { setStatus(f.name + ": only .txt .md .tex .pdf .rst .org .adoc files can be imported."); return false; }
      if (f.size > 25 * 1024 * 1024) { setStatus(f.name + " is over 25 MB."); return false; }
      return true;
    });
    importing = true;
    try {
      for (const file of list) {
        setStatus("Reading " + file.name + "…");
        let text;
        if (/\.pdf$/i.test(file.name)) text = await U().pdfText(await file.arrayBuffer());
        else { text = await file.text(); if (text.slice(0, 8192).includes("\u0000")) { setStatus(file.name + " is not a text file."); continue; } }
        const chunks = L.chunkText(text);
        if (!chunks.length) { setStatus(file.name + " has no readable text (scanned PDFs need OCR first)."); continue; }
        const all = [];
        for (const [i, chunk] of chunks.entries()) {
          setStatus("Reading notes from " + file.name + " (" + (i + 1) + " of " + chunks.length + ")…");
          try {
            const raw = await U().chatJson({ system: L.prompt("notes"), schema: "claims", model: U().modelFor("cheap"), messages: [{ role: "user", content: "Notes from " + file.name + ":\n\n" + chunk }] });
            const got = L.cleanClaims(raw, 20).claims;
            const offset = all.length;
            all.push(...got.map(c => ({ text: c.text, from: c.from.map(f => f + offset) })));
          } catch (error) { setStatus(file.name + " part " + (i + 1) + ": " + (error?.message || error)); }
        }
        setStatus("");
        await new Promise(resolve => review({
          title: "Import " + file.name, claims: all, showConfusions: false,
          onSave: claims => { L.addClaims({ kind: "notes", ref: "file:" + file.name, title: file.name, folder: byId("knowledge-folder-in")?.value.trim() || "" }, claims); setStatus("Imported " + claims.length + " claims from " + file.name + "."); },
        }) || byId("learn-review").addEventListener("close", resolve, { once: true }));
      }
    } finally { importing = false; renderKnowledge(); }
  }

  // ── Knowledge pane ──
  function sourceLabel(s) { return { session: "Lesson", notes: "Notes", section: "Topic notes" }[s.kind] + ": " + s.title; }

  function propRow(p) {
    const { el, button } = U();
    const g = L.getGraph();
    const li = el("li", "learn-prop" + (p.id === focusProp ? " is-focus" : ""));
    li.dataset.prop = p.id;
    const cb = el("input");
    cb.type = "checkbox"; cb.checked = picked.has(p.id);
    cb.setAttribute("aria-label", "Pick claim");
    cb.addEventListener("change", () => { if (cb.checked) picked.add(p.id); else picked.delete(p.id); renderPickBar(); });
    const text = U().md(p.text, "learn-prop-text");
    li.append(cb, text);
    const because = g.chains.filter(c => c.conclusion === p.id);
    for (const c of because) li.append(el("p", "learn-chain", "because " + c.premises.map(x => g.props.find(q => q.id === x)?.text || "?").join(" + ")));
    const tools = el("span", "learn-prop-tools");
    tools.append(button("Edit", () => { const t = prompt("Edit claim", p.text); if (t && L.editProp(p.id, t)) renderKnowledge(); }, "learn-mini"),
      button("Delete", () => { if (confirm("Delete this note?")) { L.deleteProp(p.id); picked.delete(p.id); renderKnowledge(); } }, "learn-mini"));
    li.append(tools);
    return li;
  }

  function matches(p) { return !query || p.text.toLowerCase().includes(query.toLowerCase()); }

  function renderList(box) {
    const { el, button } = U();
    const g = L.getGraph();
    const folders = new Map();
    for (const s of g.sources) { const f = s.folder || "No folder"; if (!folders.has(f)) folders.set(f, []); folders.get(f).push(s); }
    const nodes = [];
    for (const [folder, sources] of [...folders].sort((a, b) => a[0] === "No folder" ? 1 : b[0] === "No folder" ? -1 : a[0].localeCompare(b[0]))) {
      const fd = el("details", "learn-folder");
      fd.open = true;
      fd.append(el("summary", "", folder));
      for (const s of sources) {
        const props = g.props.filter(p => p.sources.includes(s.id) && matches(p));
        if (query && !props.length) continue;
        const sd = el("details", "learn-source");
        sd.open = !!query || g.sources.length <= 6 || props.some(p => p.id === focusProp);
        const sum = el("summary", "", sourceLabel(s) + " (" + props.length + ")");
        sd.append(sum);
        const bar = el("div", "planner-actions learn-source-tools");
        bar.append(button("Pick all", () => { props.forEach(p => picked.add(p.id)); renderKnowledge(); }, "learn-mini"));
        if (s.kind === "session" && s.ref.startsWith("session:")) bar.append(button("Open lesson", () => { window.Learn.showTab("sessions"); window.Learn.open(s.ref.slice(8)); }, "learn-mini"));
        bar.append(button("Folder", () => { const f = prompt("Folder for " + s.title, s.folder); if (f !== null) { L.setSourceFolder(s.id, f); renderKnowledge(); } }, "learn-mini"),
          button("Delete source", () => { if (confirm("Delete " + s.title + " and the notes that came only from it?")) { L.deleteSource(s.id); renderKnowledge(); } }, "learn-mini"));
        sd.append(bar);
        if (s.confusions?.length) sd.append(el("p", "cgpa-hint", "Still unclear: " + s.confusions.join("; ")));
        const ul = el("ul", "learn-props");
        ul.append(...props.map(propRow));
        sd.append(ul);
        fd.append(sd);
      }
      if (fd.children.length > 1) nodes.push(fd);
    }
    if (!nodes.length) nodes.push(el("p", "cgpa-hint", g.props.length ? "No notes match." : "No notes yet. Press Save to my notes in a lesson, or add notes from a file."));
    box.replaceChildren(...nodes);
  }

  function renderGraph(box) {
    const { el, svgNode } = U();
    const g = L.getGraph();
    const props = g.props.filter(matches).slice(-400);
    if (!props.length) { box.replaceChildren(el("p", "cgpa-hint", "Nothing to draw yet.")); return; }
    const ids = new Set(props.map(p => p.id));
    const chains = g.chains.filter(c => ids.has(c.conclusion));
    const W = Math.max(640, Math.min(1400, 120 * Math.sqrt(props.length) * 2)), H = Math.round(W * 0.62);
    const { pts, edges } = L.graphLayout(props, chains, W, H);
    const svg = svgNode("svg", { viewBox: `0 0 ${W} ${H}`, class: "learn-graph", role: "img", "aria-label": "Knowledge graph" });
    const defs = svgNode("defs");
    const marker = svgNode("marker", { id: "kg-arrow", viewBox: "0 0 10 10", refX: 14, refY: 5, markerWidth: 6, markerHeight: 6, orient: "auto" });
    marker.append(svgNode("path", { d: "M0 0L10 5L0 10z", class: "study-map-arrowhead" }));
    defs.append(marker);
    svg.append(defs);
    for (const [a, b] of edges) svg.append(svgNode("line", { x1: pts[a].x, y1: pts[a].y, x2: pts[b].x, y2: pts[b].y, class: "study-map-edge", "marker-end": "url(#kg-arrow)" }));
    const sourceIndex = new Map(g.sources.map((s, i) => [s.id, i]));
    props.forEach((p, i) => {
      const c = svgNode("circle", { cx: pts[i].x, cy: pts[i].y, r: picked.has(p.id) ? 8 : 6, class: "learn-node hue-" + ((sourceIndex.get(p.sources[0]) || 0) % 6) + (picked.has(p.id) ? " is-picked" : ""), tabindex: 0 });
      c.append(svgNode("title", {}, p.text));
      const choose = () => { focusProp = p.id; detail.replaceChildren(propRow(p)); };
      c.addEventListener("click", choose);
      c.addEventListener("keydown", e => { if (e.key === "Enter") choose(); });
      svg.append(c);
    });
    const detail = el("ul", "learn-props learn-graph-detail");
    detail.append(el("li", "cgpa-hint", "Click a dot to read the note. Arrows show which idea leads to which."));
    const wrap = el("div", "learn-graph-wrap");
    wrap.append(svg);
    box.replaceChildren(wrap, detail);
  }

  function renderPickBar() {
    const bar = byId("knowledge-pick");
    if (!bar) return;
    const { el, button } = U();
    bar.hidden = !picked.size;
    if (!picked.size) return;
    const text = () => L.propsText([...picked]);
    bar.replaceChildren(el("span", "", picked.size + " picked"),
      button("Teach me these", () => window.Learn.startFromMaterial({ kind: "teach", text: text(), goal: "Understand these ideas and how they connect." })),
      button("Practise these", () => window.Learn.startFromMaterial({ kind: "practice", text: text(), goal: "Problems that need these ideas." })),
      button("Clear", () => { picked.clear(); renderKnowledge(); }, "planner-button"));
  }

  function renderKnowledge() {
    const box = byId("knowledge-body");
    if (!box) return;
    const g = L.getGraph();
    picked = new Set([...picked].filter(id => g.props.some(p => p.id === id)));
    byId("knowledge-counts").textContent = g.props.length + (g.props.length === 1 ? " note" : " notes") + " saved";
    for (const b of document.querySelectorAll("[data-kview]")) b.classList.toggle("is-on", b.dataset.kview === view);
    if (view === "graph") renderGraph(box); else renderList(box);
    renderPickBar();
  }

  function init() {
    if (!byId("knowledge-body")) return;
    byId("knowledge-search").addEventListener("input", e => { query = e.target.value; renderKnowledge(); });
    for (const b of document.querySelectorAll("[data-kview]")) b.addEventListener("click", () => { view = b.dataset.kview; renderKnowledge(); });
    const input = byId("knowledge-file");
    byId("knowledge-import").addEventListener("click", () => input.click());
    input.addEventListener("change", () => { const files = [...input.files]; input.value = ""; void importFiles(files); });
    const drop = byId("learn-pane-knowledge");
    drop.addEventListener("dragover", e => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); drop.classList.add("is-drop"); } });
    drop.addEventListener("dragleave", () => drop.classList.remove("is-drop"));
    drop.addEventListener("drop", e => { e.preventDefault(); drop.classList.remove("is-drop"); void importFiles(e.dataTransfer.files); });
    byId("learn-review-form").addEventListener("submit", saveReview);
    byId("learn-review-cancel").addEventListener("click", () => { reviewing = null; byId("learn-review").close(); });
    // Older per-section Study notes join the graph once, as section sources.
    try {
      if (!BSDStore.getItem("bsd_learn_notes_migrated_v1")) {
        const old = JSON.parse(BSDStore.getItem("bsd_study_notes_v1")) || {};
        for (const [key, entry] of Object.entries(old)) {
          const [, code, section] = key.split("/");
          if (!entry?.claims?.length) continue;
          const c = window.BUET_STUDY?.L2T2?.find(x => x.code === code);
          const t = c?.topics.find(x => x.section === section);
          L.addClaims({ kind: "section", ref: "section:" + code + "/" + section, title: code + " " + section + (t ? " " + t.title : ""), folder: code, section: code + "/" + section, confusions: entry.confusions || [] },
            entry.claims.map(x => ({ text: x.text, from: x.from || [] })));
        }
        BSDStore.setItem("bsd_learn_notes_migrated_v1", "true");
      }
    } catch { /* nothing to migrate */ }
    document.addEventListener("planner:backup-restored", () => renderKnowledge());
  }

  window.LearnKnowledge = { render: renderKnowledge, review, reviewedClaims };
  init();
})();
