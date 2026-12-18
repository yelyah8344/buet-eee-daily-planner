(function () {
  "use strict";

  // Drawing pad for the Study tutor: pen (pressure-sensitive), whole-stroke eraser, undo,
  // clear, and an optional grid. Ink is dark on light paper in both themes so the vision
  // model reads it the same way. Notebooks use a fixed coordinate sheet for stored ink.
  const MAX_EXPORT = 1280;
  const PAPER = "#fffdf8";
  const INK = "#1d1a1c";
  const GRID = "#e4ddd4";

  function createPad({ sheet = null, maxPoints = Infinity, readOnly = false,
    label = "Drawing pad. Draw your working with a pen or mouse." } = {}) {
    let canvas, ctx, box;
    let strokes = [];
    let history = [];
    let drawing = null;
    let pointer = null;
    let tool = "pen";
    let grid = true;

    const widthFor = p => 1.2 + 2.6 * (p > 0 ? p : 0.5);

    function size() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      const ratio = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(rect.width * ratio));
      canvas.height = Math.max(1, Math.round(rect.height * ratio));
      const width = sheet?.width || rect.width, height = sheet?.height || rect.height;
      ctx.setTransform(canvas.width / width, 0, 0, canvas.height / height, 0, 0);
      paint(ctx, width, height);
      if (drawing && !drawing.erase) drawStroke(ctx, drawing);
    }

    function paint(target, width, height) {
      target.fillStyle = PAPER;
      target.fillRect(0, 0, width, height);
      if (grid) {
        target.strokeStyle = GRID;
        target.lineWidth = 1;
        target.beginPath();
        for (let x = 24; x < width; x += 24) { target.moveTo(x + 0.5, 0); target.lineTo(x + 0.5, height); }
        for (let y = 24; y < height; y += 24) { target.moveTo(0, y + 0.5); target.lineTo(width, y + 0.5); }
        target.stroke();
      }
      target.strokeStyle = INK;
      target.fillStyle = INK;
      target.lineCap = "round";
      target.lineJoin = "round";
      for (const stroke of strokes) drawStroke(target, stroke);
    }

    function drawStroke(target, stroke) {
      const pts = stroke.points;
      if (pts.length === 1) {
        target.beginPath();
        target.arc(pts[0][0], pts[0][1], widthFor(pts[0][2]) / 2, 0, Math.PI * 2);
        target.fill();
        return;
      }
      for (let i = 1; i < pts.length; i++) {
        target.lineWidth = widthFor((pts[i - 1][2] + pts[i][2]) / 2);
        target.beginPath();
        target.moveTo(pts[i - 1][0], pts[i - 1][1]);
        target.lineTo(pts[i][0], pts[i][1]);
        target.stroke();
      }
    }

    function point(event) {
      const rect = canvas.getBoundingClientRect();
      const pressure = event.pointerType === "pen" ? event.pressure : 0.5;
      const x = event.clientX - rect.left, y = event.clientY - rect.top;
      if (!sheet) return [x, y, pressure];
      return [
        Math.round(Math.max(0, Math.min(sheet.width, x * sheet.width / rect.width))),
        Math.round(Math.max(0, Math.min(sheet.height, y * sheet.height / rect.height))),
        Math.round(pressure * 100) / 100,
      ];
    }

    // Distance from p to segment ab, for the whole-stroke eraser.
    function segmentDistance(p, a, b) {
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len)) : 0;
      return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
    }

    function hits(stroke, p) {
      const pts = stroke.points;
      if (pts.length === 1) return Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < 10;
      for (let i = 1; i < pts.length; i++) if (segmentDistance(p, pts[i - 1], pts[i]) < 10) return true;
      return false;
    }

    function erase(p) {
      const kept = strokes.filter(s => !hits(s, p));
      if (kept.length === strokes.length) return;
      checkpoint();
      strokes = kept;
      size();
      update();
    }

    const totalPoints = () => strokes.reduce((count, stroke) => count + stroke.points.length, 0);
    let remaining = Infinity;
    function checkpoint() {
      history.push(strokes);
      if (sheet && history.length > 32) history.shift();
    }

    function down(event) {
      if (pointer !== null || (event.button !== 0 && event.pointerType === "mouse")) return;
      const erasing = tool === "eraser" || event.buttons === 32;
      remaining = maxPoints - totalPoints();
      if (!erasing && remaining <= 0) return;
      pointer = event.pointerId;
      canvas.setPointerCapture(event.pointerId);
      event.preventDefault();
      const p = point(event);
      if (erasing) { drawing = { erase: true }; erase(p); return; }
      drawing = { points: [p] };
      drawStroke(ctx, drawing);
    }

    function move(event) {
      if (!drawing || pointer !== event.pointerId) return;
      event.preventDefault();
      const events = event.getCoalescedEvents ? event.getCoalescedEvents() : [event];
      for (const e of events.length ? events : [event]) {
        const p = point(e);
        if (drawing.erase) { erase(p); continue; }
        const last = drawing.points[drawing.points.length - 1];
        if (drawing.points.length >= remaining || Math.hypot(p[0] - last[0], p[1] - last[1]) < 0.8) continue;
        drawing.points.push(p);
        drawStroke(ctx, { points: [last, p] });
      }
    }

    function up(event) {
      if (!drawing || pointer !== event.pointerId) return;
      pointer = null;
      if (!drawing.erase && drawing.points.length) {
        checkpoint();
        strokes = [...strokes, { points: drawing.points }];
        update();
      }
      drawing = null;
    }

    function update() {
      if (!box) return;
      if (readOnly) return;
      box.querySelector("[data-draw=undo]").disabled = !history.length;
      box.querySelector("[data-draw=clear]").disabled = !strokes.length;
      box.dispatchEvent(new CustomEvent("study-draw:change", { detail: { ink: strokes.length > 0, points: totalPoints() } }));
    }

    function control(label, name, onClick) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "planner-button";
      b.textContent = label;
      b.dataset.draw = name;
      b.addEventListener("click", onClick);
      return b;
    }

    function setTool(next) {
      tool = next;
      for (const name of ["pen", "eraser"]) box.querySelector("[data-draw=" + name + "]").setAttribute("aria-pressed", String(tool === name));
    }

    function mount(container) {
      if (!container || box) return;
      box = container;
      const bar = document.createElement("div");
      bar.className = "planner-actions study-draw-bar";
      const gridLabel = document.createElement("label");
      const gridBox = document.createElement("input");
      gridBox.type = "checkbox";
      gridBox.checked = grid;
      gridBox.addEventListener("change", () => { grid = gridBox.checked; size(); });
      gridLabel.append(gridBox, " Grid");
      bar.append(
        control("Pen", "pen", () => setTool("pen")),
        control("Eraser", "eraser", () => setTool("eraser")),
        control("Undo", "undo", () => { if (history.length) { strokes = history.pop(); size(); update(); } }),
        control("Clear", "clear", () => clear()),
        gridLabel,
      );
      canvas = document.createElement("canvas");
      canvas.className = "study-draw-canvas";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", label);
      ctx = canvas.getContext("2d");
      if (readOnly) box.replaceChildren(canvas);
      else {
        canvas.addEventListener("pointerdown", down);
        canvas.addEventListener("pointermove", move);
        canvas.addEventListener("pointerup", up);
        canvas.addEventListener("pointercancel", up);
        canvas.addEventListener("lostpointercapture", up);
        box.replaceChildren(bar, canvas);
        setTool("pen");
      }
      new ResizeObserver(() => { if (!box.hidden) size(); }).observe(canvas);
      update();
    }

    function clear() {
      if (!strokes.length) return;
      checkpoint();
      strokes = [];
      size();
      update();
    }

    // Bare base64 PNG of the ink, cropped to the drawn area plus a margin, longest side ≤1280.
    function exportPng() {
      if (!strokes.length) return null;
      const xs = strokes.flatMap(s => s.points.map(p => p[0]));
      const ys = strokes.flatMap(s => s.points.map(p => p[1]));
      const rect = canvas.getBoundingClientRect();
      const left = Math.max(0, Math.min(...xs) - 24), top = Math.max(0, Math.min(...ys) - 24);
      const right = Math.min(sheet?.width || rect.width, Math.max(...xs) + 24);
      const bottom = Math.min(sheet?.height || rect.height, Math.max(...ys) + 24);
      const width = Math.max(48, right - left), height = Math.max(48, bottom - top);
      const scale = Math.min(2, MAX_EXPORT / Math.max(width, height));
      const out = document.createElement("canvas");
      out.width = Math.round(width * scale);
      out.height = Math.round(height * scale);
      const target = out.getContext("2d");
      target.setTransform(scale, 0, 0, scale, -left * scale, -top * scale);
      paint(target, right + 24, bottom + 24);
      return out.toDataURL("image/png").replace(/^data:image\/png;base64,/, "");
    }

    // After sending: empty the pad with no undo back to the sent ink.
    function setInk(ink, notify = false) {
      strokes = structuredClone(ink);
      history = [];
      drawing = null;
      pointer = null;
      if (canvas) size();
      if (notify) update();
      else if (!readOnly && box) {
        box.querySelector("[data-draw=undo]").disabled = true;
        box.querySelector("[data-draw=clear]").disabled = !strokes.length;
      }
    }

    return {
      mount, clear, exportPng, setInk,
      reset: () => setInk([], true),
      getInk: () => structuredClone(strokes),
      hasInk: () => strokes.length > 0,
      resize: () => { if (canvas) size(); },
    };
  }

  window.StudyDraw = { ...createPad(), createPad };
})();
