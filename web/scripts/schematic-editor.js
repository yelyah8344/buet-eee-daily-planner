/* SVG Circuit Lab workbench. Uses grid coordinates from SchematicModel. */
(function () {
  "use strict";
  const storageKey = "planner:circuit-lab";
  const Model = window.SchematicModel;
  const engine = window.SpiceEngine;
  const library = Model.library;
  const clone = value => JSON.parse(JSON.stringify(value));
  const blank = () => ({ lastOpen: null, schematics: [] });
  const storeLimit = 2 * 1024 * 1024;

  function validateBackup(data) {
    if (!data || !Array.isArray(data.schematics) || data.schematics.length > 100 ||
        JSON.stringify(data).length > storeLimit) throw new Error("Invalid Circuit Lab library or library size limit exceeded.");
    const ids = new Set();
    for (const item of data.schematics) {
      if (!item || typeof item.id !== "string" || !item.id || item.id.length > 80 || ids.has(item.id) ||
          typeof item.name !== "string" || !item.name.trim() || item.name.length > 100) {
        throw new Error("Invalid saved schematic name or identifier.");
      }
      Model.parse(item.doc);
      ids.add(item.id);
    }
    if (data.lastOpen !== null && !ids.has(data.lastOpen)) throw new Error("Invalid last open schematic.");
    return data;
  }

  function getBackup() {
    const data = localStorage.getItem(storageKey);
    return data === null ? blank() : validateBackup(JSON.parse(data));
  }

  function restoreBackup(data, fromImport = false) {
    localStorage.setItem(storageKey, JSON.stringify(validateBackup(data)));
    if (fromImport) document.dispatchEvent(new Event("planner:circuit-lab-restored"));
  }

  window.CircuitLab = Object.freeze({ getBackup, restoreBackup, validateBackup });

  const icons = {
    new: "M5 2h8l4 4v12H5z M13 2v4h4 M8 12h6m-3-3v6",
    open: "M2 6V4h6l2 2h7v3 M2 6v11h14l3-8H6z",
    save: "M3 2h12l3 3v13H3z M6 2v6h9V2 M6 18v-7h9v7 M12 4v2",
    undo: "M7 4 2 9l5 5 M3 9h9a5 5 0 0 1 5 5v2",
    redo: "M13 4l5 5-5 5 M17 9H8a5 5 0 0 0-5 5v2",
    zoomIn: "M13 13l5 5 M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M6 9h6m-3-3v6",
    zoomOut: "M13 13l5 5 M15 9a6 6 0 1 1-12 0 6 6 0 1 1 12 0 M6 9h6",
    fit: "M2 7V2h5 M13 2h5v5 M18 13v5h-5 M7 18H2v-5 M6 6h8v8H6z",
    parts: "M2 10h3l2-5 3 10 3-10 2 5h3 M10 2v2m0 12v2",
    wire: "M3 3v9h9v5h5 M1 1h4v4H1z M15 15h4v4h-4z",
    label: "M2 15h4l4-5 M9 7V3h9v8H9z M11 8l2-3 2 3",
    ground: "M10 2v9m-7 0h14l-7 7z",
    rotate: "M4 5a7 7 0 1 1-1 8 M3 2v5h5",
    mirror: "M9 3v14 M2 15l4-10v10z M18 15 12 5v10z",
    analysis: "M4 4h12v12H4z M7 8h6m-6 4h6 M9 6v4m3 0v4",
    run: "M6 3l11 7-11 7z",
    voltage: "M3 17l5-5 M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M10 5l2 4 2-4",
    current: "M3 17l5-5 M17 7a5 5 0 1 1-10 0 5 5 0 1 1 10 0 M12 5v4",
    biasV: "M2 4h16v12H2z M7 7l3 6 3-6",
    biasI: "M2 4h16v12H2z M8 7h4m-2 0v6m-2 0h4",
    select: "M4 2l12 9-6 1-2 6z",
    text: "M3 5h14m-7 0v12m-4 0h8 M3 8V5m14 0v3",
  };

  const svgNS = "http://www.w3.org/2000/svg";
  function svgElement(tag, attrs, value) {
    const el = document.createElementNS(svgNS, tag);
    for (const [name, attr] of Object.entries(attrs)) el.setAttribute(name, attr);
    if (value !== undefined) el.textContent = value;
    return el;
  }
  const html = (tag, value) => Object.assign(document.createElement(tag), { textContent: value });
  function icon(name) {
    const graphic = svgElement("svg", { viewBox: "0 0 20 20", width: 18, height: 18, "aria-hidden": "true" });
    graphic.append(svgElement("path", { d: icons[name], fill: "none", stroke: "currentColor",
      "stroke-width": 1.4, "stroke-linecap": "round", "stroke-linejoin": "round" }));
    return graphic;
  }
  const same = (a, b) => a.x === b.x && a.y === b.y;
  const offset = (p, d) => ({ x: p.x + d.x, y: p.y + d.y });
  const delta = (a, b) => ({ x: a.x - b.x, y: a.y - b.y });
  const pointKey = p => p.x + "," + p.y;
  const newId = () => crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2);
  function segments(a, b) {
    const bend = { x: b.x, y: a.y };
    return [[a, bend], [bend, b]].filter(([p, q]) => !same(p, q)).map(([p, q]) =>
      ({ x1: p.x, y1: p.y, x2: q.x, y2: q.y }));
  }

  function reroute(a, b, previous) {
    if (a.x === b.x || a.y === b.y) return segments(a, b);
    if (previous.x1 === previous.x2) {
      const y = Math.round((a.y + b.y) / 2);
      return [...segments(a, { x: a.x, y }), ...segments({ x: a.x, y }, { x: b.x, y }),
        ...segments({ x: b.x, y }, b)];
    }
    const x = Math.round((a.x + b.x) / 2);
    return [...segments(a, { x, y: a.y }), ...segments({ x, y: a.y }, { x, y: b.y }),
      ...segments({ x, y: b.y }, b)];
  }

  function setup(root, tool) {
    root.innerHTML = '<div class="cl-title"><strong data-cl="name"></strong><button type="button" data-cl="full">Full screen</button></div>' +
      '<div class="cl-menubar" data-cl="menus" role="menubar" aria-label="Circuit Lab menus"></div>' +
      '<div class="cl-toolbar" data-cl="toolbar" role="group" aria-label="Schematic commands"></div>' +
      '<div class="cl-workspace"><div class="cl-tabs" role="tablist" aria-label="Circuit Lab windows">' +
      '<button type="button" id="cl-sheet-tab" role="tab" aria-controls="cl-sheet">Schematic</button>' +
      '<button type="button" id="cl-probe-tab" role="tab" aria-controls="cl-probe">Probe</button></div>' +
      '<div id="cl-sheet" class="cl-editor" role="tabpanel" aria-labelledby="cl-sheet-tab">' +
      '<div class="cl-drawing-tools" role="group" aria-label="Drawing tools"></div><div class="cl-viewport"></div></div>' +
      '<div id="cl-probe" class="cl-probe" role="tabpanel" aria-labelledby="cl-probe-tab" hidden>' +
      '<div class="cl-menubar" data-cl="probeMenus" role="menubar" aria-label="Probe menus"></div>' +
      '<div class="cl-results" data-cl="results"></div></div></div>' +
      '<div class="cl-status"><span data-cl="coords" aria-label="Grid coordinates"></span>' +
      '<span role="status" aria-live="polite" data-cl="status"></span><span data-cl="analysis"></span>' +
      '<span data-cl="count"></span><span data-cl="mode"></span></div><dialog class="cl-dialog"></dialog>';
    const find = name => root.querySelector('[data-cl="' + name + '"]');
    const status = message => { find("status").textContent = message; };
    const Probe = window.CircuitProbe;
    const viewport = root.querySelector(".cl-viewport"), sheet = root.querySelector("#cl-sheet");
    const dialog = root.querySelector(".cl-dialog"), probeTab = root.querySelector("#cl-probe-tab");
    const sheetTab = root.querySelector("#cl-sheet-tab"), probePane = root.querySelector("#cl-probe");
    const canvas = svgElement("svg", { class: "cl-canvas", tabindex: 0, role: "group", "aria-label": "Schematic canvas" });
    const grid = svgElement("pattern", { id: "cl-grid", width: 10, height: 10, patternUnits: "userSpaceOnUse" });
    grid.append(svgElement("circle", { cx: 0, cy: 0, r: .62, fill: "#8893a4" }),
      svgElement("circle", { cx: 10, cy: 0, r: .62, fill: "#8893a4" }),
      svgElement("circle", { cx: 0, cy: 10, r: .62, fill: "#8893a4" }),
      svgElement("circle", { cx: 10, cy: 10, r: .62, fill: "#8893a4" }));
    const defs = svgElement("defs", {});
    defs.append(grid);
    const background = svgElement("rect", { width: "100%", height: "100%", fill: "url(#cl-grid)", class: "cl-grid" });
    const world = svgElement("g", {}), overlay = svgElement("g", { class: "cl-overlay", "pointer-events": "none" });
    canvas.append(defs, background, world, overlay);
    viewport.append(canvas);
    let libraryState;
    try { libraryState = getBackup(); } catch (error) { status(error.message); libraryState = blank(); }
    let current = libraryState.schematics.find(item => item.id === libraryState.lastOpen);
    let doc = current ? Model.parse(current.doc) : Model.empty();
    let name = current?.name || "Untitled schematic";
    let savedId = current?.id || null, savedSnapshot = Model.serialize(doc);
    let mode = "select", placing = null, rotation = 0, mirrored = false, wireStart = null, markerStart = null;
    let lastPart = Model.searchParts("R")[0], libraryFilter = "", showGrid = true, biasV = false, biasI = false;
    let openTab = "sheet", zoomStart = null, output = "", bias = null, resultOptions;
    let dialogSession;
    let selection = new Set(), past = [], future = [], clipboard = null, press, lastClick, space = false;
    let pan = { x: 30, y: 30 }, scale = 1, cursor = { x: 4, y: 4 }, pointer = false;
    let graph = null, result = null, running = false, loading = false, welcomed = false;
    let needsFit = false;

    function button(text, callback, parent) {
      const b = html("button", text);
      b.type = "button";
      b.addEventListener("click", () => attempt(callback));
      parent.append(b);
      return b;
    }

    function attempt(callback) {
      try { callback(); } catch (error) { status(error.message); }
    }

    function openDialog(title, style = "") {
      if (dialog.open) dialog.close();
      dialogSession?.abort();
      dialogSession = new AbortController();
      const heading = html("h3", title);
      heading.id = "cl-dialog-title";
      dialog.replaceChildren(heading);
      dialog.setAttribute("aria-labelledby", heading.id);
      dialog.dataset.layout = style;
      dialog.showModal();
    }
    dialog.addEventListener("close", () => {
      if (!dialog.open) dialogSession?.abort();
    });
    dialog.addEventListener("keydown", e => {
      if (e.key === "Escape" && !dialog.matches(":modal")) {
        e.preventDefault(); e.stopPropagation(); dialog.close(); canvas.focus();
      }
    });

    function field(parent, label, value, options = {}) {
      const wrapper = html("label", label);
      const control = document.createElement(options.tag || "input");
      if (options.choices) {
        for (const [key, text] of Object.entries(options.choices)) control.append(new Option(text, key));
      }
      if (options.max) control.maxLength = options.max;
      control.value = value ?? "";
      control.spellcheck = false;
      wrapper.append(control);
      parent.append(wrapper);
      return control;
    }

    function formFor(callback) {
      const form = html("form", ""), feedback = html("p", "");
      feedback.setAttribute("role", "alert");
      form.addEventListener("submit", e => {
        e.preventDefault();
        try { callback(); dialog.close(); } catch (error) { feedback.textContent = error.message; }
      });
      dialog.append(form);
      return { form, finish(label, close = "Cancel") {
        form.append(feedback);
        const actions = html("div", "");
        actions.className = "cl-bar";
        const submit = html("button", label);
        submit.type = "submit";
        actions.append(submit);
        button(close, () => dialog.close(), actions);
        form.append(actions);
      } };
    }

    const probe = Probe.create(find("results"), { field, openDialog, formFor, download });
    function switchTab(tab) {
      if (tab === "probe" && !result) { status("Run a simulation to open Probe."); return; }
      openTab = tab;
      for (const [key, control, pane] of [["sheet", sheetTab, sheet], ["probe", probeTab, probePane]]) {
        const visible = tab === key;
        control.setAttribute("aria-selected", String(visible));
        control.tabIndex = visible ? 0 : -1;
        pane.hidden = !visible;
      }
      if (tab === "sheet" && needsFit && viewport.clientWidth) fit();
    }
    sheetTab.addEventListener("click", () => switchTab("sheet"));
    probeTab.addEventListener("click", () => switchTab("probe"));
    sheetTab.parentElement.addEventListener("keydown", e => {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      switchTab(e.key === "Home" ? "sheet" : e.key === "End" ? "probe" : openTab === "probe" ? "sheet" : "probe");
      (openTab === "sheet" ? sheetTab : probeTab).focus();
    });
    const selected = (kind, id) => selection.has(kind + ":" + id);
    const setMode = (next, part = null) => {
      switchTab("sheet");
      mode = next; placing = part; wireStart = null; markerStart = null; zoomStart = null; lastClick = null;
      if (next === "place") { rotation = 0; mirrored = false; }
      render(); canvas.focus();
    };

    function invalidate() {
      if (running) engine.cancel("Schematic changed. Run it again.");
      result = null; graph = null; bias = null;
      probe.setResult(null); switchTab("sheet");
    }

    function record(next, keepResults = false) {
      const before = Model.serialize(doc), after = Model.serialize(next);
      if (before === after) return;
      past.push(before);
      if (past.length > 100) past.shift();
      future = [];
      doc = next;
      if (keepResults) updateMarkers();
      else invalidate();
      render();
    }

    function history(from, to) {
      if (!from.length) return;
      to.push(Model.serialize(doc));
      doc = Model.parse(from.pop());
      selection.clear(); wireStart = null;
      invalidate(); render();
    }

    function load(next, title, id = null) {
      doc = next; name = title; savedId = id; savedSnapshot = Model.serialize(doc); output = "";
      past = []; future = []; selection.clear(); wireStart = null; mode = "select"; placing = null;
      invalidate(); fit();
    }

    function replaceAllowed() {
      return savedSnapshot === Model.serialize(doc) || window.confirm("Discard unsaved schematic changes?");
    }

    function fit() {
      if (!viewport.clientWidth) { needsFit = true; render(); return; }
      needsFit = false;
      const points = doc.parts.flatMap(p => [p, ...Model.pins(p)]).concat(doc.wires.flatMap(Model.ends), doc.labels, doc.notes || []);
      if (!points.length) {
        pan = { x: 30, y: 30 }; scale = 1;
      } else {
        const minX = Math.min(...points.map(p => p.x)), maxX = Math.max(...points.map(p => p.x));
        const minY = Math.min(...points.map(p => p.y)), maxY = Math.max(...points.map(p => p.y));
        const w = viewport.clientWidth, h = viewport.clientHeight;
        scale = Math.max(.18, Math.min(1.5, (w - 120) / Math.max(10, (maxX - minX) * 10),
          (h - 90) / Math.max(10, (maxY - minY) * 10)));
        pan = { x: w / 2 - (minX + maxX) * 5 * scale, y: h / 2 - (minY + maxY) * 5 * scale };
      }
      render();
    }

    function zoom(next, point) {
      const newScale = Math.min(4, Math.max(.18, next));
      pan = { x: point.x - (point.x - pan.x) * newScale / scale,
        y: point.y - (point.y - pan.y) * newScale / scale };
      scale = newScale; renderView();
    }
    function renderView() {
      const transform = "translate(" + pan.x + " " + pan.y + ") scale(" + scale + ")";
      world.setAttribute("transform", transform);
      overlay.setAttribute("transform", transform);
      grid.setAttribute("patternTransform", transform);
    }

    function wireElement(w, attrs = {}) {
      return svgElement("line", { x1: w.x1 * 10, y1: w.y1 * 10, x2: w.x2 * 10, y2: w.y2 * 10, ...attrs });
    }

    function partElement(p) {
      const [title, , , , shape] = library[p.type];
      const g = svgElement("g", { transform: "translate(" + p.x * 10 + " " + p.y * 10 + ")",
        class: "cl-part" + (selected("part", p.id) ? " cl-selected" : ""),
        "data-key": "part:" + p.id, tabindex: 0, role: "button", "aria-label": [p.ref, title, p.value].filter(Boolean).join(" ") });
      g.append(svgElement("title", {}, [p.ref, title, p.value].filter(Boolean).join(" ")));
      g.append(svgElement("rect", { x: -16, y: -16, width: 32, height: 32, class: "cl-part-hit" }));
      const symbol = svgElement("g", { transform: "rotate(" + (p.rot * 90) + ") scale(" + (p.mirror ? -1 : 1) + " 1)" });
      if (p.type !== "LABEL") symbol.append(svgElement("path", { d: shape, class: "cl-symbol" }));
      if (p.type === "V" && /^(sin|pulse|ac)\b/i.test(p.value)) {
        const wave = /^pulse/i.test(p.value) ? "M-7 3h3v-6h5v6h5" : "M-7 0q3-8 7 0t7 0";
        symbol.replaceChildren(svgElement("path", { class: "cl-symbol", d:
          "M-20 0H-10M10 0H20M-10 0A10 10 0 1 0 10 0A10 10 0 1 0 -10 0" }),
        svgElement("path", { class: "cl-symbol", d: wave, transform: "scale(" + (p.mirror ? -1 : 1) + " 1) rotate(" + (-p.rot * 90) + ")" }));
      }
      if (p.type === "X") {
        const basePins = Model.pins({ ...p, x: 0, y: 0, rot: 0, mirror: false });
        const lastY = basePins.at(-1).y * 10;
        symbol.replaceChildren(svgElement("rect", { x: -13, y: -13, width: 26, height: lastY + 26, class: "cl-symbol" }));
        for (const pin of basePins) symbol.append(svgElement("path", {
          d: "M" + pin.x * 10 + " " + pin.y * 10 + "H" + Math.sign(pin.x) * 13, class: "cl-symbol" }));
      }
      g.append(symbol);
      for (const [i, pin] of Model.pins(p).entries()) {
        const c = svgElement("circle", { cx: (pin.x - p.x) * 10, cy: (pin.y - p.y) * 10,
          r: 2.6, class: "cl-pin", "data-pin": i, "aria-label": (p.ref || title) + " pin " + pin.name });
        c.append(svgElement("title", {}, pin.name)); g.append(c);
      }
      if (p.type === "GND") g.append(svgElement("text", { x: 11, y: 17 }, "0"));
      else if (p.type === "LABEL") {
        const sides = ["right", "down", "left", "up"];
        g.append(netBox({ x: 0, y: 0, name: p.value, side: sides[(p.rot + (p.mirror ? 2 : 0)) % 4] }));
      }
      else {
        const side = p.rot % 2 || ["NPN", "PNP", "NMOS", "PMOS", "OPAMP"].includes(p.type);
        const value = p.value.length > 26 ? p.value.slice(0, 24) + "…" : p.value;
        [p.ref, value].forEach((line, i) => g.append(svgElement("text", {
          x: side ? 16 : 0, y: side ? -3 + 13 * i : -29 + 13 * i,
          "text-anchor": side ? "start" : "middle", class: "cl-part-caption", "pointer-events": "none",
        }, line)));
      }
      return g;
    }

    function netBox(label) {
      const g = svgElement("g", { transform: "translate(" + label.x * 10 + " " + label.y * 10 + ")" });
      const side = label.side || "up";
      const x = side === "left" ? -12 : side === "right" ? 12 : 0;
      const y = side === "up" ? -12 : side === "down" ? 12 : 0;
      if (/^(0|gnd)$/i.test(label.name)) {
        g.append(svgElement("path", { class: "cl-symbol", d: side === "left" || side === "right"
          ? "M0 0H" + x + "v5m-6 0h12l-6 7z" : library.GND[4] }),
        svgElement("text", { x: side === "left" ? x - 15 : x + 8, y: 16 }, "0"));
      } else {
        const width = Math.max(22, label.name.length * 7 + 8);
        const at = x < 0 ? x - width : x || -width / 2;
        g.append(svgElement("path", { class: "cl-label-leader", d: "M0 0L" + x + " " + y }),
          svgElement("rect", { x: at, y: y - 8, width, height: 16, class: "cl-net-box" }),
          svgElement("text", { x: at + width / 2, y: y + 4, "text-anchor": "middle" }, label.name));
      }
      g.append(svgElement("circle", { r: 5, class: "cl-anchor-hit" }));
      return g;
    }

    function markerPoint(marker, drawing = doc) {
      if (marker.kind !== "current") return marker;
      const part = drawing.parts.find(p => p.id === marker.id);
      return part && Model.pins(part)[marker.pin];
    }

    function flag(point, letter, tone, slot = 0) {
      const flag = svgElement("g", { class: "cl-marker", transform: "translate(" + point.x * 10 + " " + point.y * 10 + ")" });
      const x = (slot % 2 ? -1 : 1) * (16 + Math.floor(slot / 2) * 13), y = -25 - Math.floor(slot / 2) * 13;
      const side = Math.sign(x);
      flag.append(svgElement("path", { d: "M0 0L" + x + " " + y + "M0 0l" + (3 * side) + " -8 " + (5 * side) + " 4z", stroke: tone }),
        svgElement("circle", { cx: x, cy: y, r: 9, stroke: tone }),
        svgElement("text", { x, y: y + 3.5, "text-anchor": "middle", fill: tone, class: "cl-marker-letter" }, letter));
      return flag;
    }

    function modeLabel() {
      if (mode === "place") return "Place " + (placing.type === "X" ? "X" : Model.makePart(doc, placing.type, 0, 0).ref || placing.name);
      return { select: "Select", wire: "Wire", voltage: "Voltage marker", current: "Current marker",
        difference: markerStart ? "Differential −" : "Differential +", text: "Place text", zoom: "Zoom area" }[mode];
    }

    function renderOverlay() {
      overlay.replaceChildren();
      find("coords").textContent = "X " + cursor.x + "  Y " + cursor.y;
      find("mode").textContent = "Cmd: " + modeLabel();
      if (wireStart) for (const w of segments(wireStart, cursor)) overlay.append(wireElement(w, { class: "cl-preview" }));
      if (zoomStart || (press?.dragged && press.type === "box")) {
        const a = zoomStart || press.start, b = cursor;
        overlay.append(svgElement("rect", { x: Math.min(a.x, b.x) * 10, y: Math.min(a.y, b.y) * 10,
          width: Math.abs(b.x - a.x) * 10, height: Math.abs(b.y - a.y) * 10, class: "cl-selection-box" }));
      }
      if (mode === "place" && placing && pointer) {
        const part = { ...Model.makePart(doc, placing.type, cursor.x, cursor.y), value: placing.value,
          id: "preview", rot: rotation, mirror: mirrored };
        const ghost = partElement(part);
        ghost.removeAttribute("tabindex"); ghost.removeAttribute("data-key");
        ghost.setAttribute("aria-hidden", "true"); ghost.classList.add("cl-ghost");
        overlay.append(ghost);
      }
      if (markerStart) overlay.append(flag(markerStart, "+", Probe.color(doc.markers?.length || 0)));
      if (mode !== "select" && (pointer || document.activeElement === canvas)) {
        overlay.append(svgElement("circle", { cx: cursor.x * 10, cy: cursor.y * 10, r: 4, class: "cl-crosshair" }));
      }
    }

    function renderScene(drawing = doc) {
      const nets = Model.connectivity(drawing);
      const fragment = document.createDocumentFragment();
      drawing.wires.forEach((w, i) => {
        const g = svgElement("g", { "data-key": "wire:" + i, class: "cl-wire" + (selected("wire", i) ? " cl-selected" : "") });
        g.append(wireElement(w, { class: "cl-wire-hit" }), wireElement(w, { class: "cl-wire-line" }));
        fragment.append(g);
      });
      for (const p of nets.anchors.values()) {
        if (p.directions.size + p.pins >= 3 && p.directions.size) {
          fragment.append(svgElement("circle", { cx: p.x * 10, cy: p.y * 10, r: 3.2, class: "cl-junction" }));
        }
      }
      drawing.parts.forEach(p => fragment.append(partElement(p)));
      drawing.labels.forEach((label, i) => {
        const g = svgElement("g", { class: "cl-label" + (selected("label", i) ? " cl-selected" : ""),
          transform: "translate(" + label.x * 10 + " " + label.y * 10 + ")", "data-key": "label:" + i,
          tabindex: 0, role: "button", "aria-label": "Net label " + label.name });
        g.append(netBox({ ...label, x: 0, y: 0 }));
        fragment.append(g);
      });
      (drawing.notes || []).forEach((note, i) => fragment.append(svgElement("text", {
        x: note.x * 10, y: note.y * 10, class: "cl-sheet-text" + (selected("note", i) ? " cl-selected" : ""),
        "data-key": "note:" + i, role: "button", tabindex: 0, "aria-label": "Text: " + note.value,
      }, note.value)));
      const markerSlots = new Map();
      const drawFlag = (point, label, color) => {
        const key = pointKey(point), slot = markerSlots.get(key) || 0;
        markerSlots.set(key, slot + 1);
        fragment.append(flag(point, label, color, slot));
      };
      (drawing.markers || []).forEach((marker, i) => {
        const point = markerPoint(marker, drawing);
        if (!point) return;
        const color = Probe.color(i);
        drawFlag(point, marker.kind === "current" ? "I" : marker.kind === "difference" ? "+" : "V", color);
        if (marker.negative) drawFlag(marker.negative, "−", color);
      });
      if (drawing === doc && bias && (biasV || biasI)) {
        const reading = (point, value, units, offsetY) => {
          if (!Number.isFinite(value)) return;
          const text = Probe.format(value, units), x = point.x * 10 + 7, y = point.y * 10 + offsetY;
          const g = svgElement("g", { class: "cl-reading" });
          g.append(svgElement("rect", { x: x - 3, y: y - 11, width: text.length * 7 + 5, height: 15 }),
            svgElement("text", { x, y }, text));
          fragment.append(g);
        };
        const annotated = new Set();
        if (biasV) for (const point of [...doc.labels, ...nets.anchors.values()]) {
          const node = nets.nodeAt(point);
          if (annotated.has(node)) continue;
          const value = node === "0" ? 0 : bias.vectors.find(v => v.name === "v(" + node?.toLowerCase() + ")")?.values[0];
          annotated.add(node);
          reading(point, value, "V", 21);
        }
        if (biasI) for (const sensor of graph.sensors.filter(s => s.pin === 0)) {
          const point = graph.nets.pinMap.get(sensor.id)[0];
          reading(point, bias.vectors.find(v => v.name === sensor.name)?.values[0], "A", 39);
        }
      }
      const focused = document.activeElement?.getAttribute("data-key");
      world.replaceChildren(fragment);
      if (focused && root.contains(canvas)) {
        [...world.querySelectorAll("[tabindex]")].find(el => el.getAttribute("data-key") === focused)?.focus({ preventScroll: true });
      }
      renderOverlay();
    }

    function render() {
      find("analysis").textContent = analysisNames[doc.analysis.kind];
      find("name").textContent = "Circuit Lab – " + name + (Model.serialize(doc) === savedSnapshot ? "" : "*");
      const parts = doc.parts.filter(p => library[p.type][1]).length;
      find("count").textContent = parts + (parts === 1 ? " part" : " parts");
      const pressed = { select: mode === "select", wire: mode === "wire", voltage: mode === "voltage",
        current: mode === "current", label: placing?.type === "LABEL", ground: placing?.type === "GND",
        text: mode === "text", grid: showGrid, biasV, biasI };
      for (const control of root.querySelectorAll("[data-action]")) {
        const key = control.dataset.action;
        if (Object.hasOwn(pressed, key) && control.closest(".cl-toolbar, .cl-drawing-tools")) {
          control.setAttribute("aria-pressed", String(pressed[key]));
        }
        if (["grid", "biasV", "biasI"].includes(key) && control.getAttribute("role")?.startsWith("menuitem")) {
          control.setAttribute("role", "menuitemcheckbox");
          control.setAttribute("aria-checked", String(pressed[key]));
        }
        control.disabled = ({ undo: !past.length, redo: !future.length, run: running,
          cancel: !running && !loading, output: !output })[key] || false;
      }
      background.setAttribute("visibility", showGrid ? "visible" : "hidden");
      probeTab.disabled = !result;
      canvas.dataset.mode = mode;
      renderView(); renderScene();
    }

    function selectedTarget(target) {
      return target.closest("[data-key]")?.getAttribute("data-key") || null;
    }

    function position(e) {
      const rect = canvas.getBoundingClientRect();
      const screen = { x: e.clientX - rect.left, y: e.clientY - rect.top };
      const gridPoint = { x: Math.round((screen.x - pan.x) / (10 * scale)),
        y: Math.round((screen.y - pan.y) / (10 * scale)) };
      const target = e.target.closest?.("[data-pin]");
      const hit = selectedTarget(e.target);
      if (target) {
        const p = doc.parts.find(p => "part:" + p.id === hit);
        if (p) return { screen, gridPoint: Model.pins(p)[Number(target.dataset.pin)] };
      }
      if (hit?.startsWith("label:")) {
        const label = doc.labels[Number(hit.slice(6))];
        if (label) return { screen, gridPoint: { x: label.x, y: label.y } };
      }
      if (hit?.startsWith("wire:")) {
        const w = doc.wires[Number(hit.slice(5))];
        if (w) {
          const clamp = (n, a, b) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), n));
          return { screen, gridPoint: { x: clamp(gridPoint.x, w.x1, w.x2), y: clamp(gridPoint.y, w.y1, w.y2) } };
        }
      }
      return { screen, gridPoint };
    }

    function place(at) {
      const next = clone(doc);
      const item = { ...Model.makePart(doc, placing.type, at.x, at.y), value: placing.value, rot: rotation, mirror: mirrored };
      if (placing.type === "LABEL") {
        openDialog("Place net label");
        const { form, finish } = formFor(() => {
          const sides = ["right", "down", "left", "up"];
          next.labels.push({ x: at.x, y: at.y, side: sides[(rotation + (mirrored ? 2 : 0)) % 4], name: input.value.trim() });
          record(next);
        });
        const input = field(form, "Net name", item.value, { max: 80 });
        finish("Place label"); input.focus(); input.select();
      } else {
        next.parts.push(item);
        selection = new Set(["part:" + item.id]);
        record(next);
      }
    }

    function wire(at) {
      if (!wireStart) { wireStart = at; renderOverlay(); return; }
      if (same(wireStart, at)) { wireStart = null; renderOverlay(); return; }
      const next = clone(doc);
      next.wires.push(...segments(wireStart, at));
      record(next);
      wireStart = at; renderOverlay();
    }

    function putText(at, index) {
      const next = clone(doc);
      const notes = next.notes ||= [];
      openDialog(index === undefined ? "Place text" : "Edit text");
      const { form, finish } = formFor(() => {
        const value = input.value.trim();
        if (!value) throw new Error("Enter text for the schematic.");
        notes[index ?? notes.length] = { ...at, value };
        record(next);
      });
      const input = field(form, "Text", notes[index]?.value, { max: 200 });
      finish("OK"); input.focus();
    }

    function usePoint(at, target, pin) {
      if (mode === "place") place(at);
      else if (mode === "wire") wire(at);
      else if (mode === "text") putText(at);
      else if (mode === "zoom") {
        if (!zoomStart) { zoomStart = at; renderOverlay(); return; }
        const x = Math.abs(at.x - zoomStart.x), y = Math.abs(at.y - zoomStart.y);
        if (x && y) {
          scale = Math.min(4, Math.max(.18, Math.min((viewport.clientWidth - 24) / (10 * x), (viewport.clientHeight - 24) / (10 * y))));
          pan = { x: viewport.clientWidth / 2 - (at.x + zoomStart.x) * 5 * scale,
            y: viewport.clientHeight / 2 - (at.y + zoomStart.y) * 5 * scale };
          setMode("select");
        }
      } else if (["voltage", "current", "difference"].includes(mode)) addMarker(target, at, pin);
    }

    function moveDrawing(drawing, shift, transformed = new Map()) {
      const next = clone(drawing);
      const mapping = new Map();
      const fixed = new Set();
      for (const [i, p] of drawing.parts.entries()) {
        if (transformed.has(p.id) || selected("part", p.id)) {
          const target = transformed.get(p.id) || offset(p, shift);
          next.parts[i] = { ...p, ...target };
          Model.pins(p).forEach((q, j) => mapping.set(pointKey(q), { before: q, after: Model.pins(next.parts[i])[j] }));
        } else {
          Model.pins(p).forEach(q => fixed.add(pointKey(q)));
        }
      }
      drawing.labels.forEach((label, i) => {
        const attached = mapping.get(pointKey(label));
        if (selected("label", i)) next.labels[i] = { ...label, ...offset(label, shift) };
        else if (attached && !fixed.has(pointKey(label))) next.labels[i] = { ...label, x: attached.after.x, y: attached.after.y };
      });
      drawing.notes?.forEach((note, i) => {
        if (selected("note", i)) next.notes[i] = { ...note, ...offset(note, shift) };
      });
      const movedWires = [], added = [];
      for (const [i, w] of drawing.wires.entries()) {
        const [a, b] = Model.ends(w);
        const [m, n] = [mapping.get(pointKey(a)), mapping.get(pointKey(b))];
        if (selected("wire", i)) {
          const [p, q] = [offset(a, shift), offset(b, shift)];
          movedWires.push(...segments(p, q));
          if (!m && (fixed.has(pointKey(a)) || drawing.wires.some((other, j) => i !== j && !selected("wire", j) && Model.onWire(a, other)))) added.push(...segments(a, p));
          if (!n && (fixed.has(pointKey(b)) || drawing.wires.some((other, j) => i !== j && !selected("wire", j) && Model.onWire(b, other)))) added.push(...segments(b, q));
          continue;
        }
        const joint = p => drawing.wires.some((other, j) => i !== j && Model.onWire(p, other));
        const preserveA = m && (fixed.has(pointKey(a)) || joint(a));
        const preserveB = n && (fixed.has(pointKey(b)) || joint(b));
        movedWires.push(...reroute(m && !preserveA ? m.after : a, n && !preserveB ? n.after : b, w));
      }
      for (const { before, after } of mapping.values()) {
        const touching = drawing.wires.filter(w => Model.onWire(before, w));
        if (fixed.has(pointKey(before)) || touching.length > 1 ||
            touching.some(w => !Model.ends(w).some(p => same(p, before)))) added.push(...segments(before, after));
      }
      next.wires = movedWires.concat(added);
      return next;
    }

    canvas.addEventListener("pointerdown", e => attempt(() => {
      if (e.button !== 0 && e.button !== 1) return;
      const { screen, gridPoint } = position(e);
      cursor = gridPoint; pointer = true;
      const target = selectedTarget(e.target);
      if (e.button === 1 || space) {
        press = { type: "pan", screen, pan: { ...pan } };
      } else if (mode !== "select") {
        e.preventDefault();
        canvas.focus();
        usePoint(gridPoint, target, e.target.closest("[data-pin]")?.dataset.pin);
        return;
      } else if (target) {
        if (e.shiftKey) {
          if (selection.has(target)) selection.delete(target); else selection.add(target);
        } else if (!selection.has(target)) selection = new Set([target]);
        if (selection.has(target)) press = { type: "move", target, screen, start: gridPoint, shift: { x: 0, y: 0 } };
        else renderScene();
      } else {
        if (!e.shiftKey) selection.clear();
        press = { type: "box", screen, start: gridPoint };
      }
      if (press) {
        e.preventDefault();
        canvas.focus();
        canvas.setPointerCapture(e.pointerId);
      }
    }));

    canvas.addEventListener("pointermove", e => {
      const { screen, gridPoint } = position(e);
      cursor = gridPoint; pointer = true;
      if (press) {
        const motion = delta(screen, press.screen);
        if (Math.hypot(motion.x, motion.y) > 3) press.dragged = true;
        if (press.type === "pan") {
          pan = offset(press.pan, motion); renderView();
        } else if (press.type === "move" && press.dragged) {
          press.shift = { x: Math.round(motion.x / (10 * scale)), y: Math.round(motion.y / (10 * scale)) };
          renderScene(moveDrawing(doc, press.shift));
        }
      }
      renderOverlay();
    });

    canvas.addEventListener("pointerup", e => attempt(() => {
      const ended = press;
      press = null;
      if (!ended) return;
      if (ended.type === "move" && ended.dragged) {
        record(moveDrawing(doc, ended.shift));
        selection = new Set([...selection].filter(key => !key.startsWith("wire:")));
      }
      if (ended.type === "box" && ended.dragged) {
        const a = ended.start, b = cursor;
        const inside = p => p.x >= Math.min(a.x, b.x) && p.x <= Math.max(a.x, b.x) &&
          p.y >= Math.min(a.y, b.y) && p.y <= Math.max(a.y, b.y);
        doc.parts.forEach(p => { if (inside(p)) selection.add("part:" + p.id); });
        doc.labels.forEach((p, i) => { if (inside(p)) selection.add("label:" + i); });
        doc.notes?.forEach((p, i) => { if (inside(p)) selection.add("note:" + i); });
        doc.wires.forEach((w, i) => { if (Model.ends(w).every(inside)) selection.add("wire:" + i); });
      }
      render();
      if (ended.type === "move" && !ended.dragged && !e.shiftKey) {
        [...world.querySelectorAll("[tabindex]")].find(el => el.getAttribute("data-key") === ended.target)?.focus();
        const time = performance.now();
        if (lastClick?.target === ended.target && time - lastClick.time < 450) {
          lastClick = null;
          edit(ended.target);
        } else lastClick = { target: ended.target, time };
      } else lastClick = null;
    }));

    canvas.addEventListener("pointercancel", () => { press = null; render(); });
    canvas.addEventListener("pointerleave", () => { pointer = false; renderOverlay(); });
    canvas.addEventListener("contextmenu", e => {
      if (mode === "select") return;
      e.preventDefault(); setMode("select");
    });
    canvas.addEventListener("dblclick", () => {
      if (mode === "wire") { wireStart = null; renderOverlay(); }
    });
    canvas.addEventListener("wheel", e => {
      e.preventDefault();
      zoom(scale * Math.exp(-e.deltaY / 430), position(e).screen);
    }, { passive: false });

    function edit(target) {
      if (!target) return;
      const next = clone(doc);
      const [kind, id] = target.split(":");
      if (kind === "label" || kind === "wire") {
        openDialog("Net name");
        const wire = kind === "wire" ? next.wires[Number(id)] : null;
        const graph = Model.connectivity(next);
        const anchor = wire ? (Model.onWire(cursor, wire) ? cursor : Model.ends(wire)[0]) : next.labels[Number(id)];
        const existing = kind === "label" ? [Number(id)] : next.labels.flatMap((label, index) => {
          if (graph.nodeAt(label) !== graph.nodeAt(anchor)) return [];
          return [index];
        });
        const { form, finish } = formFor(() => {
          const name = input.value.trim();
          if (existing.length) {
            existing.forEach(i => { if (name) next.labels[i].name = name; });
            if (!name) next.labels = next.labels.filter((_, i) => !existing.includes(i));
          } else if (name) next.labels.push({ x: anchor.x, y: anchor.y, name, side: "up" });
          record(next);
        });
        const input = field(form, "Net name", next.labels[existing[0]]?.name, { max: 80 });
        finish("OK"); input.focus(); input.select();
      } else if (kind === "note") {
        putText(next.notes[Number(id)], Number(id));
      } else if (kind === "part") {
        const item = next.parts.find(p => p.id === id);
        if (!item || item.type === "GND") return;
        openDialog("Attributes", "attributes");
        const table = html("table"), head = table.createTHead().insertRow(), rows = table.createTBody();
        for (const label of ["Name", "Value"]) { const th = html("th", label); th.scope = "col"; head.append(th); }
        const { form, finish } = formFor(() => {
          if (ref) item.ref = ref.value.trim();
          item.value = value.value.trim(); item.params.spice = params?.value.trim() || "";
          record(next);
        });
        form.append(table);
        const attribute = (label, value, max = 1000) => {
          const row = rows.insertRow(), name = html("th", label), input = html("input", "");
          name.scope = "row"; row.append(name);
          input.setAttribute("aria-label", label); input.value = value; input.maxLength = max; input.spellcheck = false;
          row.insertCell().append(input);
          return input;
        };
        const ref = item.ref ? attribute("REFDES", item.ref, 80) : null;
        const value = attribute(/^(D|NPN|PNP|NMOS|PMOS|X|OPAMP3?)$/.test(item.type) ? "MODEL" : "VALUE", item.value);
        const params = item.type === "LABEL" ? null : attribute("Extra SPICE", item.params.spice);
        if (item.type === "V" || item.type === "I") {
          const wave = /\b(SIN|PULSE)\s*\(([^)]*)\)/i.exec(value.value);
          const fields = wave?.[1].toUpperCase() === "PULSE" ? ["V1", "V2", "TD", "TR", "TF", "PW", "PER"]
            : ["VOFF", "VAMPL", "FREQ", "TD", "THETA", "PHASE"];
          const dc = attribute("DC", /\bDC\s+([^\s()]+)/i.exec(value.value)?.[1] ||
            (/^[^\s()]+$/.test(value.value) ? value.value : ""), 80);
          const ac = attribute("AC", /\bAC\s+([^\s()]+(?:\s+[+\-.\d][^\s()]*)?)/i.exec(value.value)?.[1] || "", 80);
          const waveValues = wave ? wave[2].trim().split(/[ ,]+/) : [];
          const parameters = wave ? fields.map((name, i) => attribute(name, waveValues[i] || "", 80)) : [];
          const recombine = () => {
            const values = parameters.map(control => control.value.trim());
            while (values.length && !values.at(-1)) values.pop();
            value.value = [dc.value.trim() && "DC " + dc.value.trim(), ac.value.trim() && "AC " + ac.value.trim(),
              wave && values.length && wave[1].toUpperCase() + "(" + values.map(v => v || "0").join(" ") + ")"].filter(Boolean).join(" ");
          };
          [dc, ac, ...parameters].forEach(input => input.addEventListener("input", recombine));
          value.addEventListener("input", () => {
            const updatedWave = /\b(SIN|PULSE)\s*\(([^)]*)\)/i.exec(value.value);
            dc.value = /\bDC\s+([^\s()]+)/i.exec(value.value)?.[1] || (/^[^\s()]+$/.test(value.value) ? value.value : "");
            ac.value = /\bAC\s+([^\s()]+(?:\s+[+\-.\d][^\s()]*)?)/i.exec(value.value)?.[1] || "";
            parameters.forEach((control, i) => { control.value = updatedWave?.[2].trim().split(/[ ,]+/)[i] || ""; });
          });
        }
        finish("OK"); value.focus(); value.select();
      }
    }

    function transform(kind) {
      if (mode === "place") {
        if (kind === "rotate") rotation = (rotation + 1) % 4;
        else mirrored = !mirrored;
        renderOverlay(); return;
      }
      const updated = new Map(doc.parts.filter(p => selected("part", p.id)).map(p => [p.id,
        kind === "rotate" ? { rot: (p.rot + 1) % 4 } : { mirror: !p.mirror }]));
      if (updated.size) {
        record(moveDrawing(doc, { x: 0, y: 0 }, updated));
        selection = new Set([...selection].filter(key => !key.startsWith("wire:")));
        render();
      }
    }

    function deleteSelection() {
      const next = clone(doc);
      next.parts = next.parts.filter(p => !selected("part", p.id));
      if (next.notes) next.notes = next.notes.filter((_, i) => !selected("note", i));
      if (next.markers) next.markers = next.markers.filter(m => m.kind !== "current" || next.parts.some(p => p.id === m.id));
      next.wires = next.wires.filter((w, i) => !selected("wire", i));
      const pins = next.parts.flatMap(p => Model.pins(p));
      const removedPins = doc.parts.filter(p => selected("part", p.id)).flatMap(p => Model.pins(p));
      next.labels = next.labels.filter((p, i) => !selected("label", i) &&
        (!removedPins.some(q => same(p, q)) || pins.some(q => same(p, q)) || next.wires.some(w => Model.onWire(p, w))));
      selection.clear(); record(next);
    }

    function copySelection() {
      const parts = doc.parts.filter(p => selected("part", p.id));
      const pinPoints = parts.flatMap(p => Model.pins(p));
      const labels = doc.labels.filter((p, i) => selected("label", i) || pinPoints.some(q => same(p, q)));
      const wires = doc.wires.filter((w, i) => selected("wire", i));
      const notes = (doc.notes || []).filter((_, i) => selected("note", i));
      if (!parts.length && !labels.length && !wires.length && !notes.length) return false;
      clipboard = clone({ parts, wires, labels, notes });
      status("Selection copied.");
      return true;
    }

    function pasteSelection() {
      if (!clipboard) return;
      const next = clone(doc), copied = clipboard.parts.concat(clipboard.labels, clipboard.notes, clipboard.wires.flatMap(Model.ends));
      const shift = { x: cursor.x - Math.min(...copied.map(p => p.x)), y: cursor.y - Math.min(...copied.map(p => p.y)) };
      const keys = new Set();
      for (const p of clipboard.parts) {
        const position = offset(p, shift);
        const newPart = Model.makePart(next, p.type, position.x, position.y);
        next.parts.push({ ...p, x: newPart.x, y: newPart.y, id: newPart.id, ref: newPart.ref });
        keys.add("part:" + newPart.id);
      }
      for (const w of clipboard.wires) {
        keys.add("wire:" + next.wires.length);
        const [a, b] = Model.ends(w).map(p => offset(p, shift));
        next.wires.push(...segments(a, b));
      }
      for (const label of clipboard.labels) {
        keys.add("label:" + next.labels.length);
        next.labels.push({ ...label, ...offset(label, shift) });
      }
      for (const note of clipboard.notes) {
        const notes = next.notes ||= [];
        keys.add("note:" + notes.length);
        notes.push({ ...note, ...offset(note, shift) });
      }
      record(next); selection = keys; render();
    }

    const analysisNames = { op: "Bias Point", dc: "DC Sweep", ac: "AC Sweep", tran: "Transient" };
    const defaults = { op: {}, dc: { src: "V1", scale: "lin", start: "0", stop: "5", step: "0.1" },
      ac: { scale: "dec", n: "40", start: "10", stop: "100k" },
      tran: { tstep: "10u", tstop: "10m", tstart: "", tmax: "" } };
    const fieldNames = { src: "Source", start: "Start", stop: "End", step: "Increment",
      scale: "Sweep type", n: "Points", tstep: "Print step", tstop: "Final time",
      tstart: "Start saving at (optional)", tmax: "Maximum step (optional)" };
    function analysisSetup() {
      openDialog("Simulation Settings");
      const settings = Object.fromEntries(Object.entries(defaults).map(([kind, fields]) => [kind, { ...fields }]));
      Object.assign(settings[doc.analysis.kind], doc.analysis);
      delete settings[doc.analysis.kind].kind;
      delete settings[doc.analysis.kind].temperature;
      let active = doc.analysis.kind, page = active, temperature = doc.analysis.temperature || "";
      const { form, finish } = formFor(() => {
        const next = clone(doc);
        next.analysis = { ...settings[active], kind: active };
        if (temperature) next.analysis.temperature = temperature;
        record(next);
      });
      const tabs = html("div", ""), fields = html("div", ""), summary = html("p", "");
      tabs.className = "cl-tabs"; tabs.setAttribute("role", "tablist");
      tabs.setAttribute("aria-label", "Simulation settings");
      fields.setAttribute("role", "tabpanel"); fields.id = "cl-settings-fields";
      form.append(tabs, summary, fields);
      const choices = { ...analysisNames, options: "Options" };
      for (const [key, title] of Object.entries(choices)) {
        const tab = button(title, () => { page = key; if (key !== "options") active = key; show(); }, tabs);
        tab.id = "cl-settings-" + key;
        tab.dataset.page = key;
        tab.setAttribute("role", "tab"); tab.setAttribute("aria-controls", fields.id);
      }
      tabs.addEventListener("keydown", e => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
        const items = [...tabs.children], count = items.length;
        const index = items.indexOf(e.target);
        const next = e.key === "Home" ? 0 : e.key === "End" ? count - 1 :
          (index + (e.key === "ArrowRight" ? 1 : -1) + count) % count;
        e.preventDefault(); items[next].click(); items[next].focus();
      });
      const show = () => {
        fields.replaceChildren();
        fields.setAttribute("aria-labelledby", "cl-settings-" + page);
        for (const tab of tabs.children) {
          tab.tabIndex = page === tab.dataset.page ? 0 : -1;
          tab.setAttribute("aria-selected", String(page === tab.dataset.page));
        }
        summary.textContent = "Active analysis: " + analysisNames[active];
        if (page === "options") {
          const input = field(fields, "Temperature (°C, blank for simulator default)", temperature, { max: 80 });
          input.addEventListener("input", () => { temperature = input.value.trim(); });
          return;
        }
        if (page === "op") { fields.append(html("p", "Calculate the steady-state node voltages and terminal currents.")); return; }
        const values = settings[page];
        for (const [key, value] of Object.entries(values)) {
          const spacing = page === "ac" ? { lin: "Linear", dec: "Decade", oct: "Octave" } : { lin: "Linear", dec: "Decade" };
          const input = field(fields, key === "step" && values.scale === "dec" ? "Points per decade" : fieldNames[key],
            value, key === "scale" ? { tag: "select", choices: spacing } : { max: 80 });
          input.addEventListener("input", () => {
            values[key] = input.value.trim();
            if (key === "scale" && page === "dc") { show(); fields.querySelector("select").focus(); }
          });
        }
      };
      show(); finish("OK"); tabs.querySelector('[aria-selected="true"]').focus();
    }

    function partBrowser() {
      openDialog("Part Browser", "parts");
      const layout = html("div", ""), search = html("div", ""), preview = html("div", ""), commands = html("div", "");
      layout.className = "cl-parts-layout"; search.className = "cl-parts-search"; preview.className = "cl-parts-preview";
      commands.className = "cl-part-actions";
      const name = field(search, "Part Name", lastPart.name, { max: 80 });
      const description = field(search, "Description Search", "", { max: 80 });
      description.closest("label").className = "cl-part-description-search";
      const partList = field(layout, "Part list", "", { tag: "select" });
      partList.size = 9; partList.closest("label").className = "cl-part-list";
      const library = field(preview, "Library", libraryFilter, { tag: "select",
        choices: { "": "All libraries", ...Object.fromEntries(Model.partGroups.map(group => [group, group])) } });
      const symbol = svgElement("svg", { viewBox: "-35 -32 70 68", class: "cl-part-preview-svg", role: "img" });
      const detail = html("output", ""); detail.setAttribute("aria-live", "polite");
      const libraryName = html("p", "");
      preview.append(symbol, detail, libraryName);
      layout.prepend(search); layout.append(preview, commands);
      dialog.append(layout);
      let records = [], chosen = lastPart, basic = false;
      const place = close => {
        if (!chosen) return;
        lastPart = chosen;
        if (close || dialog.matches(":modal")) dialog.close();
        if (!close && !dialog.open) dialog.show();
        setMode("place", chosen);
        status("Place " + chosen.name + " on the sheet.");
      };
      const placeButton = button("Place", () => place(false), commands);
      const closeButton = button("Place & Close", () => place(true), commands);
      button("Close", () => { dialog.close(); if (mode === "place") canvas.focus(); }, commands);
      button("Libraries…", () => library.focus(), commands);
      const basicButton = button("Basic", () => {
        basic = !basic;
        description.closest("label").hidden = basic;
        if (basic) description.value = "";
        basicButton.textContent = basic ? "Advanced" : "Basic";
        refresh();
      }, commands);
      button("Help", () => {
        detail.textContent = "Search by part name or description. Place & Close starts placement on the sheet.";
      }, commands);
      function select(part) {
        chosen = part;
        symbol.replaceChildren();
        if (part) {
          const p = { ...Model.makePart(Model.empty(), part.type, 0, 0), value: part.value };
          const shape = partElement(p).querySelector("g");
          symbol.append(shape);
        }
        symbol.setAttribute("aria-label", part ? part.name + " symbol" : "No symbol");
        detail.textContent = part?.description || "No matching parts.";
        libraryName.textContent = part?.group || "";
        placeButton.disabled = closeButton.disabled = !part;
      }
      function refresh(keep = "") {
        records = Model.searchParts(name.value, library.value, description.value);
        partList.replaceChildren(...records.map(part => new Option(part.name, part.name)));
        const part = records.find(record => record.name === keep) || records[0];
        partList.value = part?.name || "";
        select(part);
      }
      name.addEventListener("input", () => refresh());
      description.addEventListener("input", () => refresh());
      library.addEventListener("change", () => { libraryFilter = library.value; name.value = ""; refresh(); });
      partList.addEventListener("change", () => {
        const part = records.find(part => part.name === partList.value);
        select(part);
        if (part) name.value = part.name;
      });
      partList.addEventListener("dblclick", () => place(true));
      dialog.addEventListener("keydown", e => {
        if (e.key === "Enter" && [name, description, partList].includes(e.target)) { e.preventDefault(); place(true); }
      }, { signal: dialogSession.signal });
      name.value = "";
      refresh(lastPart.name);
      name.value = lastPart.name; name.focus(); name.select();
    }

    function openSaved() {
      openDialog("Open schematic");
      const { schematics } = getBackup();
      if (!schematics.length) dialog.append(html("p", "No saved schematics."));
      for (const item of schematics) {
        const row = html("div", "");
        row.className = "cl-bar";
        button(item.name, () => {
          if (!replaceAllowed()) return;
          restoreBackup({ ...getBackup(), lastOpen: item.id });
          load(Model.parse(item.doc), item.name, item.id); dialog.close();
        }, row);
        const remove = button("Delete saved copy", () => {
          if (!window.confirm("Delete the saved schematic " + item.name + "?")) return;
          const data = getBackup();
          restoreBackup({ lastOpen: data.lastOpen === item.id ? null : data.lastOpen,
            schematics: data.schematics.filter(entry => entry.id !== item.id) });
          row.remove();
          if (savedId === item.id) { savedId = null; savedSnapshot = ""; render(); }
        }, row);
        remove.setAttribute("aria-label", "Delete saved copy of " + item.name);
        dialog.append(row);
      }
      button("Close", () => dialog.close(), dialog);
    }

    function save(saveAs = false) {
      const persist = title => {
        const data = getBackup(), snapshot = Model.serialize(doc);
        const id = (!saveAs && savedId) || newId();
        const item = { id, name: title, doc: JSON.parse(snapshot) };
        const index = data.schematics.findIndex(x => x.id === id);
        if (index < 0) data.schematics.push(item); else data.schematics[index] = item;
        data.lastOpen = id;
        restoreBackup(data);
        name = title; savedId = id; savedSnapshot = snapshot;
        render(); status("Schematic saved on this device.");
      };
      if (!saveAs && savedId) { persist(name); return; }
      openDialog(saveAs ? "Save schematic as" : "Save schematic");
      const { form, finish } = formFor(() => {
        const title = input.value.trim();
        if (!title) throw new Error("Enter a name for this schematic.");
        persist(title);
      });
      const input = field(form, "Schematic name", name, { max: 100 });
      finish("Save"); input.focus(); input.select();
    }

    function importFile() {
      if (!replaceAllowed()) return;
      openDialog("Import SPICE netlist");
      const { form, finish } = formFor(() => {
        if (!source.value.trim()) throw new Error("Paste or choose a netlist first.");
        load(Model.importNetlist(source.value), file.files[0]?.name.replace(/\.[^.]+$/, "") || "Imported schematic");
        status("Netlist imported.");
      });
      const file = field(form, "Choose a .cir or .net file", "");
      file.type = "file"; file.accept = ".cir,.net,.txt,text/plain";
      const source = field(form, "SPICE text", "", { tag: "textarea", max: 262144 });
      source.rows = 10;
      file.addEventListener("change", async () => {
        try {
          const chosen = file.files[0];
          if (chosen?.size > 262144) throw new Error("Netlist exceeds the 256 KiB document limit.");
          if (chosen) source.value = await chosen.text();
        } catch (error) { status(error.message); }
      });
      finish("Import"); source.focus();
    }

    function download(data, extension, type) {
      const blob = data instanceof Blob ? data : new Blob([data], { type });
      const url = URL.createObjectURL(blob), anchor = html("a", "");
      anchor.href = url;
      anchor.download = "circuit-lab-" + (name.replace(/[^\p{L}\p{N} _-]/gu, "_").slice(0, 70) || "schematic") + "." + extension;
      document.body.append(anchor); anchor.click(); anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function exportDrawing(png) {
      const copy = svgElement("svg", {});
      const bounds = world.getBBox();
      const width = Math.max(60, Math.ceil(bounds.width + 40)), height = Math.max(60, Math.ceil(bounds.height + 40));
      copy.setAttribute("viewBox", [bounds.x - 20, bounds.y - 20, width, height].join(" "));
      copy.setAttribute("width", width); copy.setAttribute("height", height);
      const rect = svgElement("rect", { x: bounds.x - 20, y: bounds.y - 20, width, height, fill: "#fff" });
      const diagram = world.cloneNode(true);
      diagram.removeAttribute("transform");
      diagram.querySelectorAll(".cl-wire-hit, .cl-part-hit").forEach(el => el.remove());
      const rules = svgElement("style", {}, ".cl-symbol,.cl-label-leader,.cl-net-box{stroke:#2145ac;fill:none;stroke-width:1.5}" +
        ".cl-wire-line{stroke:#187d50;stroke-width:1.5}.cl-pin,.cl-anchor-hit{visibility:hidden}.cl-junction{fill:#2145ac}" +
        "text{font:12px system-ui,sans-serif}text:not(.cl-marker-letter){fill:#2145ac}.cl-marker circle,.cl-marker path{fill:white}" +
        ".cl-reading rect{fill:#fff4cb;stroke:#97752e}.cl-reading text{fill:#392a13}.cl-net-box{fill:white}");
      copy.append(rules, rect, diagram);
      const source = new XMLSerializer().serializeToString(copy);
      if (!png) { download(source, "svg", "image/svg+xml"); return; }
      const image = new Image();
      const url = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(source);
      image.onload = () => {
        const bitmap = html("canvas", ""), ratio = Math.min(2, 4096 / Math.max(width, height));
        bitmap.width = Math.ceil(width * ratio); bitmap.height = Math.ceil(height * ratio);
        bitmap.getContext("2d").drawImage(image, 0, 0, bitmap.width, bitmap.height);
        bitmap.toBlob(blob => { if (blob) download(blob, "png", "image/png"); else status("PNG export failed."); });
      };
      image.onerror = () => status("PNG export failed.");
      image.src = url;
    }

    function markerTraces() {
      if (!result || !graph) return [];
      const expressions = new Set(result.vectors.map(v => v.name));
      expressions.add("v(0)");
      const voltage = point => "v(" + graph.nets.nodeAt(point)?.toLowerCase() + ")";
      return (doc.markers || []).flatMap((marker, color) => {
        if (marker.kind === "current") {
          const s = graph.sensors.find(s => s.id === marker.id && s.pin === marker.pin);
          if (!s || !expressions.has(s.name)) return [];
          const pin = graph.nets.pinMap.get(s.id)[s.pin].name;
          return [{ expression: s.name, label: "I(" + s.ref + ", " + pin + ")", color, unit: "A" }];
        }
        const positive = voltage(marker), negative = marker.negative && voltage(marker.negative);
        if (!expressions.has(positive) || (negative && !expressions.has(negative))) return [];
        const expression = negative ? positive + " - " + negative : positive;
        return [{ expression, label: expression.toUpperCase(), color, unit: "V" }];
      });
    }

    function updateMarkers() {
      if (result) probe.markers(markerTraces(), resultOptions.fallback);
    }

    function addMarker(target, at, pin) {
      const nets = Model.connectivity(doc);
      const next = clone(doc), markers = next.markers ||= [];
      if (mode === "current") {
        if (!target?.startsWith("part:") || !doc.parts.some(p => p.id === target.slice(5) && library[p.type][1])) {
          status("Choose a component terminal."); return;
        }
        const id = target.slice(5);
        if (pin === undefined) pin = nets.pinMap.get(id).findIndex(p => same(p, at));
        if (+pin < 0) { status("Choose a component terminal."); return; }
        if (markers.some(marker => marker.kind === mode && marker.id === id && marker.pin === +pin)) return;
        markers.push({ ...at, kind: mode, id, pin: +pin });
      } else {
        const node = nets.nodeAt(at);
        if (node === undefined) { status("Choose a wire or connected pin."); return; }
        if (mode === "difference" && !markerStart) {
          markerStart = at; status("Choose the negative reference net."); renderOverlay(); return;
        }
        if (mode === "difference") {
          if (nets.nodeAt(markerStart) === node) { status("Choose a different reference net."); return; }
          markers.push({ ...markerStart, kind: mode, negative: at }); markerStart = null;
        } else {
          if (markers.some(marker => marker.kind === mode && nets.nodeAt(marker) === node)) return;
          markers.push({ ...at, kind: mode });
        }
      }
      record(next, true);
      status("Marker placed.");
    }

    async function run() {
      if (running) return;
      let compiled;
      try { compiled = Model.compile(doc, true); } catch (error) { status(error.message); return; }
      running = true; result = null; bias = null; graph = compiled;
      const simulatedDoc = doc;
      output = "Circuit Lab simulation output\n";
      probe.setResult(null); switchTab("sheet"); render();
      status(loading ? "Loading simulator (20 MB, first time only)…" : "Running simulation…");
      const runDeck = async (deck, title) => {
        output += "\n" + title + "\n" + deck;
        const response = await engine.run(deck);
        if (response.info) output += "\n" + response.info + "\n";
        if (response.errors.length) output += "\n" + response.errors.join("\n") + "\n";
        return response;
      };
      try {
        let response;
        if (compiled.runs) {
          for (const [i, deck] of compiled.runs.entries()) {
            if (graph !== compiled) return;
            if (i % 10 === 0) status("Running DC sweep " + (i + 1) + " / " + compiled.runs.length + "…");
            const sample = await runDeck(deck, "DC sweep point " + (i + 1));
            if (!response) response = sample;
            else {
              for (const v of response.vectors) v.values.push(...sample.vectors.find(s => s.name === v.name).values);
              response.errors.push(...sample.errors);
            }
          }
        } else response = await runDeck(compiled.text, analysisNames[simulatedDoc.analysis.kind]);
        if (graph !== compiled) return;
        if (response.kind === "op") bias = response;
        else {
          try { bias = await runDeck(compiled.bias, "Bias point"); }
          catch (error) {
            if (/cancel|changed/i.test(error.message)) throw error;
            output += "\nBias point: " + error.message + "\n";
          }
        }
        if (graph !== compiled) return;
        result = response;
        const defaultVector = response.vectors.find(v => v.name === "v(out)") || response.vectors.find(v => v.type === "voltage");
        resultOptions = {
          log: ["ac", "dc"].includes(response.kind) && simulatedDoc.analysis.scale !== "lin" && (response.kind === "ac" || Boolean(compiled.runs)),
          aliases: compiled.sensors.map(s => ["i(" + s.ref + "," + compiled.nets.pinMap.get(s.id)[s.pin].name + ")", s.name]),
          markers: markerTraces(),
          fallback: defaultVector && { expression: defaultVector.name, label: defaultVector.name.toUpperCase(), color: 0, unit: "V" },
        };
        probe.setResult(result, resultOptions);
        if (response.kind !== "op" || resultOptions.markers.length) switchTab("probe");
        status(response.errors.length ? "Simulation complete with messages. See the output file." : "Simulation complete.");
      } catch (error) {
        output += "\n" + error.message + "\n";
        status(error.message);
      } finally {
        running = false; render();
      }
    }

    function outputFile() {
      openDialog("Simulation Output", "output");
      const pre = html("pre", output); pre.tabIndex = 0; dialog.append(pre);
      button("Close", () => dialog.close(), dialog);
      pre.focus();
    }

    function loadExample(title) {
      if (!replaceAllowed()) return;
      load(Model.example(title), title);
      status(title + " loaded.");
    }

    function selectAll() {
      selection = new Set([
        ...doc.parts.map(p => "part:" + p.id), ...doc.wires.map((_, i) => "wire:" + i),
        ...doc.labels.map((_, i) => "label:" + i), ...(doc.notes || []).map((_, i) => "note:" + i),
      ]);
      render(); canvas.focus();
    }

    function chosenAttributes() {
      const key = [...selection][0];
      if (!key) { status("Select a component, wire, or label first."); return; }
      edit(key);
    }

    function toggleBias(kind) {
      if (kind === "voltage") biasV = !biasV;
      else biasI = !biasI;
      switchTab("sheet"); render();
      if (!bias && (biasV || biasI)) status("Run a simulation to calculate the bias point.");
    }

    function shortcutsHelp() {
      openDialog("Circuit Lab Shortcuts");
      const list = html("dl", "");
      for (const [keys, text] of [
        ["Ctrl+G / Ctrl+P", "Get new part"], ["Ctrl+W", "Draw a wire"], ["Ctrl+R / Ctrl+F", "Rotate / flip"],
        ["F11 / F5", "Simulate"], ["Ctrl+S / Ctrl+Shift+S", "Save / Save As"],
        ["Ctrl+Z / Ctrl+Y", "Undo / redo"], ["Ctrl+X / C / V", "Cut / copy / paste"],
        ["Ctrl+A / Delete", "Select all / delete"], ["Esc / right-click", "End placement or wiring"],
        ["Wheel", "Zoom"], ["Middle-drag / Space-drag", "Pan"], ["Arrow keys / Enter", "Move grid cursor / apply tool"],
      ]) list.append(html("dt", keys), html("dd", text));
      dialog.append(list); button("Close", () => dialog.close(), dialog);
    }

    function fullScreen() {
      const full = root.classList.toggle("cl-full");
      document.documentElement.classList.toggle("cl-full-open", full);
      find("full").textContent = full ? "Exit full screen" : "Full screen";
      find("full").setAttribute("aria-pressed", String(full));
      if (openTab === "sheet") fit();
      else needsFit = true;
    }

    const midpoint = () => ({ x: viewport.clientWidth / 2, y: viewport.clientHeight / 2 });
    const pick = name => setMode("place", Model.searchParts(name).find(p => p.name === name));
    const actions = {
      new: () => { if (replaceAllowed()) { load(Model.empty(), "Untitled schematic"); status("New schematic."); } },
      open: openSaved, save: () => save(), saveAs: () => save(true), import: importFile,
      export: () => download(Model.netlist(doc), "cir", "text/plain"),
      svg: () => exportDrawing(false), png: () => exportDrawing(true),
      rotate: () => transform("rotate"), mirror: () => transform("mirror"), delete: deleteSelection,
      cut: () => { if (copySelection()) deleteSelection(); }, copy: copySelection, paste: pasteSelection,
      selectAll, attributes: chosenAttributes,
      undo: () => history(past, future), redo: () => history(future, past),
      fit: () => { switchTab("sheet"); fit(); },
      zoomIn: () => { switchTab("sheet"); zoom(scale * 1.25, midpoint()); },
      zoomOut: () => { switchTab("sheet"); zoom(scale / 1.25, midpoint()); },
      zoomArea: () => { setMode("zoom"); status("Choose two opposite corners of the zoom area."); },
      grid: () => { showGrid = !showGrid; render(); },
      biasV: () => toggleBias("voltage"), biasI: () => toggleBias("current"),
      biasBoth: () => { biasV = biasI = !biasV || !biasI; switchTab("sheet"); render(); },
      select: () => setMode("select"), parts: partBrowser, wire: () => setMode("wire"),
      label: () => pick("Label"), ground: () => pick("GND"), text: () => setMode("text"),
      analysis: analysisSetup, run,
      cancel: () => { engine.cancel(); status("Simulation cancelled."); },
      output: outputFile,
      voltage: () => setMode("voltage"), current: () => setMode("current"), difference: () => setMode("difference"),
      markersClear: () => { markerStart = null; record({ ...doc, markers: [] }, true); },
      sheet: () => switchTab("sheet"), probe: () => switchTab("probe"), full: fullScreen, help: shortcutsHelp,
      ...probe.actions,
    };

    const exampleItems = Model.examples.map(title => [title, () => loadExample(title)]);
    const menus = [
      ["File", [["New", "new"], ["Open…", "open"], ["Save", "save", "Ctrl+S"], ["Save As…", "saveAs"],
        ["Import Netlist…", "import"], ["Export Netlist", "export"], ["Export SVG", "svg"], ["Export PNG", "png"], ["Examples", exampleItems]]],
      ["Edit", [["Undo", "undo", "Ctrl+Z"], ["Redo", "redo", "Ctrl+Y"], ["Cut", "cut", "Ctrl+X"],
        ["Copy", "copy", "Ctrl+C"], ["Paste", "paste", "Ctrl+V"], ["Delete", "delete", "Del"],
        ["Select All", "selectAll", "Ctrl+A"], ["Attributes…", "attributes"]]],
      ["Draw", [["Get New Part…", "parts", "Ctrl+G"], ["Wire", "wire", "Ctrl+W"], ["Net Label", "label"],
        ["Ground", "ground"], ["Text", "text"], ["Rotate", "rotate", "Ctrl+R"], ["Flip", "mirror", "Ctrl+F"]]],
      ["Navigate", [["Schematic", "sheet"], ["Probe", "probe"], ["Select", "select"]]],
      ["View", [["Zoom In", "zoomIn"], ["Zoom Out", "zoomOut"], ["Zoom Fit", "fit"], ["Zoom Area", "zoomArea"],
        ["Grid", "grid"], ["Bias Voltages", "biasV"], ["Bias Currents", "biasI"]]],
      ["Options", [["Grid", "grid"], ["Simulation Settings…", "analysis"]]],
      ["Analysis", [["Setup…", "analysis"], ["Simulate", "run", "F11"], ["Cancel", "cancel"],
        ["Display Results on Schematic", "biasBoth"], ["View Output File", "output"]]],
      ["Tools", [["Part Browser…", "parts"], ["View Output File", "output"]]],
      ["Markers", [["Mark Voltage/Level", "voltage"], ["Mark Current into Pin", "current"],
        ["Mark Voltage Differential", "difference"], ["Clear All", "markersClear"]]],
      ["Window", [["Schematic", "sheet"], ["Probe", "probe"], ["Toggle Full Screen", "full"]]],
      ["Help", [["Shortcuts", "help"]]],
    ];
    const probeMenus = [
      ["Trace", [["Add trace…", "traceAdd"], ["Delete all", "traceClear"]]],
      ["Plot", [["Axis settings…", "axes"], ["Add Y axis", "axisAdd"], ["Add plot to window", "plotAdd"]]],
      ["View", [["Zoom fit", "plotFit"], ["Zoom area", "plotArea"], ["Zoom in", "plotIn"], ["Zoom out", "plotOut"],
        ["Switch plot background", "background"]]],
      ["Tools", [["Cursor", "cursors"], ["Export CSV", "csv"]]],
    ];

    let closeMenus = null;
    function menuBar(parent, definitions) {
      const tops = [];
      function branch(group, [label, entries], top) {
        const wrap = html("div", ""), popup = html("div", ""), trigger = html("button", label);
        wrap.className = top ? "cl-menu-wrap" : "cl-submenu-wrap";
        popup.className = "cl-menu";
        popup.setAttribute("role", "menu");
        popup.setAttribute("aria-label", label);
        popup.hidden = true;
        trigger.type = "button"; trigger.tabIndex = top && !tops.length ? 0 : -1;
        trigger.setAttribute("role", "menuitem");
        trigger.setAttribute("aria-haspopup", "menu"); trigger.setAttribute("aria-expanded", "false");
        const children = [];
        for (const [text, action, keys] of entries) {
          if (Array.isArray(action)) children.push(branch(popup, [text, action], false));
          else {
            const item = html("button", text);
            item.type = "button"; item.tabIndex = -1; item.setAttribute("role", "menuitem");
            if (keys) item.append(html("kbd", keys));
            if (typeof action === "string") item.dataset.action = action;
            item.addEventListener("click", () => {
              closeMenus?.(true);
              attempt(typeof action === "function" ? action : actions[action]);
            });
            item.addEventListener("keydown", e => {
              if (e.key !== "Enter" && e.key !== " ") return;
              e.preventDefault(); e.stopPropagation(); item.click();
            });
            popup.append(item); children.push({ trigger: item });
          }
        }
        if (!top) {
          const arrow = html("span", "›"); arrow.setAttribute("aria-hidden", "true"); trigger.append(arrow);
        }
        wrap.append(trigger, popup); group.append(wrap);
        const close = () => {
          trigger.setAttribute("aria-expanded", "false"); popup.hidden = true;
          children.forEach(child => child.close?.());
        };
        const move = (from, offset) => {
          const items = children.map(child => child.trigger).filter(item => !item.disabled);
          if (items.length) items[(from + offset + items.length) % items.length].focus();
        };
        const open = last => {
          if (top) {
            closeMenus?.(false);
            tops.forEach(item => { item.trigger.tabIndex = item.trigger === trigger ? 0 : -1; });
            closeMenus = focus => { close(); closeMenus = null; if (focus) trigger.focus(); };
          } else siblings().filter(item => item.trigger !== trigger).forEach(item => item.close?.());
          popup.hidden = false; trigger.setAttribute("aria-expanded", "true");
          if (!top) popup.classList.toggle("cl-menu-left", popup.getBoundingClientRect().right > window.innerWidth);
          move(last ? 0 : -1, last ? -1 : 1);
        };
        const siblings = () => [...group.children].map(el => el.menuBranch).filter(Boolean);
        trigger.addEventListener("click", () => {
          if (popup.hidden) open(false);
          else if (top) closeMenus?.(true);
          else { close(); trigger.focus(); }
        });
        trigger.addEventListener("keydown", e => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault(); e.stopPropagation(); trigger.click(); return;
          }
          const use = ["ArrowDown", "ArrowUp"].includes(e.key) && top || e.key === "ArrowRight" && !top;
          if (use) { e.preventDefault(); e.stopPropagation(); open(e.key === "ArrowUp"); return; }
          if (top && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) {
            e.preventDefault();
            const i = tops.findIndex(item => item.trigger === trigger);
            const next = tops[e.key === "Home" ? 0 : e.key === "End" ? tops.length - 1 :
              (i + (e.key === "ArrowRight" ? 1 : -1) + tops.length) % tops.length];
            tops.forEach(item => { item.trigger.tabIndex = item === next ? 0 : -1; });
            if (!popup.hidden) next.open(false); else next.trigger.focus();
          }
        });
        popup.addEventListener("keydown", e => {
          const items = children.map(child => child.trigger).filter(item => !item.disabled);
          const from = items.indexOf(e.target);
          if (from < 0) return;
          if (e.key === "Escape" || e.key === "ArrowLeft" && !top) {
            e.preventDefault(); e.stopPropagation();
            if (top) closeMenus?.(true);
            else { close(); trigger.focus(); }
          } else if (["ArrowDown", "ArrowUp", "Home", "End"].includes(e.key)) {
            e.preventDefault(); e.stopPropagation();
            move(e.key === "Home" ? -1 : e.key === "End" ? 0 : from, ["ArrowUp", "End"].includes(e.key) ? -1 : 1);
          } else if (top && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
            e.preventDefault(); e.stopPropagation();
            const i = tops.findIndex(item => item.trigger === trigger);
            tops[(i + (e.key === "ArrowRight" ? 1 : -1) + tops.length) % tops.length].open(false);
          }
        });
        wrap.menuBranch = { trigger, close, open };
        return wrap.menuBranch;
      }
      for (const entry of definitions) tops.push(branch(parent, entry, true));
      parent.addEventListener("focusout", e => { if (e.relatedTarget && !parent.contains(e.relatedTarget)) closeMenus?.(false); });
    }
    menuBar(find("menus"), menus); menuBar(find("probeMenus"), probeMenus);
    document.addEventListener("pointerdown", e => {
      if (!e.target.closest(".cl-menubar")) closeMenus?.(false);
    });

    function tools(parent, groups) {
      for (const items of groups) {
        const group = html("div", ""); group.className = "cl-tool-group";
        for (const [key, label] of items) {
          const control = button("", actions[key], group);
          control.dataset.action = key; control.title = label; control.setAttribute("aria-label", label);
          control.append(icon(key));
        }
        parent.append(group);
      }
    }
    tools(find("toolbar"), [
      [["new", "New"], ["open", "Open"], ["save", "Save"]],
      [["undo", "Undo"], ["redo", "Redo"]],
      [["zoomIn", "Zoom in"], ["zoomOut", "Zoom out"], ["fit", "Zoom fit"]],
      [["parts", "Get new part (Ctrl+G)"], ["wire", "Wire (Ctrl+W)"], ["label", "Net label"], ["ground", "Ground"],
        ["rotate", "Rotate (Ctrl+R)"], ["mirror", "Flip (Ctrl+F)"]],
      [["analysis", "Simulation settings"], ["run", "Simulate (F11)"]],
      [["voltage", "Voltage marker"], ["current", "Current marker"], ["biasV", "Bias voltages"], ["biasI", "Bias currents"]],
    ]);
    tools(root.querySelector(".cl-drawing-tools"), [[["select", "Select"], ["wire", "Draw wire"], ["label", "Place net label"],
      ["ground", "Place ground"], ["text", "Place text"]]]);
    find("full").addEventListener("click", fullScreen);

    document.addEventListener("keydown", e => {
      if (root.hidden || !root.closest(".view").classList.contains("active") ||
          (dialog.open && (dialog.matches(":modal") || dialog.contains(e.target)))) return;
      if (e.defaultPrevented) return;
      if (e.key === "F5" || e.key === "F11") { e.preventDefault(); void run(); return; }
      if (e.target.closest?.("input, select, textarea, [contenteditable]")) return;
      const modifier = e.ctrlKey || e.metaKey, key = e.key.toLowerCase();
      if (key === "escape" && closeMenus) { e.preventDefault(); closeMenus(true); return; }
      const shortcuts = { w: actions.wire, r: actions.rotate, m: actions.mirror, delete: actions.delete,
        escape: () => {
          if (openTab === "probe") { switchTab("sheet"); canvas.focus(); }
          else if (mode !== "select") setMode("select");
          else if (root.classList.contains("cl-full")) fullScreen();
        } };
      const modified = { z: e.shiftKey ? actions.redo : actions.undo, y: actions.redo,
        c: copySelection, v: pasteSelection, x: actions.cut, s: e.shiftKey ? actions.saveAs : actions.save,
        a: selectAll, g: partBrowser, p: partBrowser, w: actions.wire, r: actions.rotate, f: actions.mirror };
      if (!root.contains(e.target) && !["g", "p", "w", "escape"].includes(key)) return;
      const callback = (modifier ? modified : shortcuts)[key];
      if (callback) { e.preventDefault(); attempt(callback); return; }
      if (key === " " && canvas.contains(e.target)) { e.preventDefault(); space = true; }
      const directions = { arrowup: [0, -1], arrowdown: [0, 1], arrowleft: [-1, 0], arrowright: [1, 0] };
      if (directions[key] && e.target === canvas) {
        const [x, y] = directions[key];
        e.preventDefault(); cursor = offset(cursor, { x, y }); pointer = true; renderOverlay();
      }
      if (key === "enter" && canvas.contains(e.target)) {
        e.preventDefault();
        attempt(() => {
          const target = selectedTarget(e.target);
          if (mode !== "select") usePoint(cursor, target, e.target.closest("[data-pin]")?.dataset.pin);
          else if (target) edit(target);
        });
      }
    });
    document.addEventListener("keyup", e => { if (e.key === " ") space = false; });
    window.addEventListener("blur", () => { space = false; });
    document.addEventListener("planner:circuit-lab-restored", () => {
      const backed = getBackup(), item = backed.schematics.find(item => item.id === backed.lastOpen);
      load(item ? Model.parse(item.doc) : Model.empty(), item?.name || "Untitled schematic", item?.id || null);
    });

    function activate() {
      if (root.hidden || !root.closest(".view").classList.contains("active")) {
        if (root.classList.contains("cl-full")) fullScreen();
        return;
      }
      if (needsFit) fit();
      if (welcomed) return;
      welcomed = true; loading = true; fit();
      status("Loading simulator (20 MB, first time only)…");
      engine.preload().then(() => {
        if (!running && find("status").textContent.startsWith("Loading simulator")) status("Simulator ready.");
      }, error => status(error.message)).finally(() => { loading = false; render(); });
    }
    tool.addEventListener("change", activate);
    document.addEventListener("planner:view", activate);
    switchTab("sheet"); render(); activate();
  }

  document.addEventListener("DOMContentLoaded", () => {
    const root = document.querySelector('[data-engineering-panel="circuitlab"]');
    if (root) setup(root, document.getElementById("engineering-tool"));
  });
})();
