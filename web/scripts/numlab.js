(function () {
  "use strict";
  const { numeric, el, editor, library, textDownload, download } = window.ProgrammingLabs;
  const byId = id => document.getElementById("num-" + id);
  const examples = {
    "RC step response": { code: `R = 1000;
C = 10e-6;
H = tf(1, [R*C 1]);
close all
step(H, linspace(0, .05, 300))
title('RC step response'); ylabel('Voltage (V)');` },
    "Second-order low-pass Bode plot": { code: `w0 = 2*pi*1000;
Q = 0.707;
H = tf(w0^2, [1 w0/Q w0^2]);
close all
bode(H)` },
    "Node-voltage matrix": { code: `% Conductance matrix (S) and injected node currents (A)
A = [0.003 -0.001; -0.001 0.005];
b = [0.010; 0.004];
v = A\\b
residual = A*v - b` },
    "FFT of a noisy sine": { code: `fs = 1024; N = 1024;
t = (0:N-1)/fs;
y = sin(2*pi*80*t) + 0.2*randn(1,N);
Y = fft(y);
f = (0:N/2-1)*fs/N;
close all
plot(f, abs(Y(1:N/2))*2/N);
title('Single-sided spectrum'); xlabel('Frequency (Hz)'); ylabel('Amplitude');
grid on` },
    "RLC transient with ode45": { code: `R = 12; L = .05; C = 100e-6;
f = @(t,y) [y(2)/C; (1 - y(1) - R*y(2))/L];
[t,y] = ode45(f, [0 .05], [0; 0]);
close all
plot(t, y(:,1), 'b-o');
title('Series RLC step'); xlabel('Time (s)'); ylabel('Capacitor voltage (V)');
grid on` },
    "Polynomial fit": { code: `x = 0:5;
y = [1 1.7 3.9 7.1 12.4 18.2];
p = polyfit(x, y, 2)
xx = linspace(0, 5, 200);
close all
plot(x, y, 'ro', xx, polyval(p,xx), 'b-');
legend('Samples','Quadratic fit');
xlabel('x'); ylabel('y');
grid on` }
  };
  const plotColors = { r: "#c04550", b: "#3778b9", g: "#358468", k: "#555555", m: "#ac559b", c: "#28869a", y: "#9e761f", w: "#aaaaaa" };
  const darkPlotColors = { r: "#ef8391", b: "#79b8f0", g: "#6cba9b", k: "#b7b2ac", m: "#db91cb", c: "#69becd", y: "#e2b76a", w: "#e5dfd8" };
  const palette = ["b", "r", "g", "m", "c", "y"];

  function ticks(min, max, logarithmic, count) {
    const span = max - min;
    if (!Number.isFinite(span) || span <= 0) return [];
    if (logarithmic && span >= 1) {
      const step = Math.max(1, Math.ceil(span / count));
      const start = Math.ceil(min);
      const length = Math.min(count + 1, Math.floor((max - start) / step + 1e-9) + 1);
      return Array.from({ length }, (_, i) => start + i * step);
    }
    // Round steps (1, 2 or 5 x 10^n) so labels read 0, 0.2, 0.4 ... instead of 0.6125.
    const raw = span / Math.max(1, count);
    const power = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 5, 10].map(m => m * power).find(s => s >= raw * (1 - 1e-9));
    const out = [];
    for (let k = Math.ceil(min / step - 1e-9); k * step <= max + step * 1e-9; k++) {
      const t = Number((k * step).toPrecision(12));
      out.push(Math.abs(t) < step * 1e-6 ? 0 : t);
    }
    return out;
  }

  function renderFigure(canvas, figure) {
    const width = canvas.clientWidth;
    if (!width) return;
    const [nr, nc] = figure.grid;
    const height = nr * 232;
    const ratio = Math.min(2, devicePixelRatio || 1);
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    canvas.style.height = height + "px";
    const ctx = canvas.getContext("2d");
    ctx.scale(ratio, ratio);
    const style = getComputedStyle(canvas);
    const ink = style.color;
    const line = style.getPropertyValue("--c-line").trim();
    const colors = document.documentElement.dataset.theme === "dark" ? darkPlotColors : plotColors;
    ctx.fillStyle = style.getPropertyValue("--c-surface").trim();
    ctx.fillRect(0, 0, width, height);
    ctx.font = "11px system-ui";
    for (const [index, axis] of Object.entries(figure.axes)) {
      const x0 = ((index - 1) % nc) * width / nc, y0 = Math.floor((index - 1) / nc) * 232;
      const w = width / nc;
      const left = x0 + 55, right = x0 + w - 15, top = y0 + 42, bottom = y0 + 188;
      if (right <= left) continue;
      const xLog = axis.series.some(s => s.kind === "semilogx" || s.kind === "loglog");
      const yLog = axis.series.some(s => s.kind === "semilogy" || s.kind === "loglog");
      const tx = xLog ? Math.log10 : x => x;
      const ty = yLog ? Math.log10 : y => y;
      let xmin = Infinity, xmax = -Infinity, ymin = Infinity, ymax = -Infinity;
      const series = axis.series.map(s => {
        const points = s.x.map((x, i) => [tx(x), ty(s.y[i])]);
        for (const [x, y] of points) if (Number.isFinite(x) && Number.isFinite(y)) {
          xmin = Math.min(xmin, x); xmax = Math.max(xmax, x);
          ymin = Math.min(ymin, y); ymax = Math.max(ymax, y);
        }
        if (!yLog && ["bar", "stem"].includes(s.kind)) { ymin = Math.min(0, ymin); ymax = Math.max(0, ymax); }
        return { ...s, points };
      });
      function domain(limits, a, b, convert) {
        const custom = limits?.map(convert);
        if (custom?.length === 2 && custom.every(Number.isFinite) && custom[0] < custom[1]) return custom;
        if (!Number.isFinite(a) || !Number.isFinite(b)) return [0, 1];
        const pad = a === b ? .5 : (b - a) * .05;
        return [a - pad, b + pad];
      }
      [xmin, xmax] = domain(axis.xlim, xmin, xmax, tx);
      [ymin, ymax] = domain(axis.ylim, ymin, ymax, ty);
      const px = x => left + (x - xmin) / (xmax - xmin) * (right - left);
      const py = y => bottom - (y - ymin) / (ymax - ymin) * (bottom - top);
      const label = (x, log) => Number((log ? 10 ** x : x).toPrecision(4)).toString();
      ctx.fillStyle = ink;
      ctx.textAlign = "left";
      ctx.fillText(axis.title || "", left, y0 + 17, right - left);
      ctx.fillText(axis.ylabel || "", left, top - 8, right - left);
      ctx.textAlign = "center";
      ctx.fillText(axis.xlabel || "", (left + right) / 2, y0 + 225, right - left);
      ctx.strokeStyle = line;
      ctx.strokeRect(left, top, right - left, bottom - top);
      for (const x of ticks(xmin, xmax, xLog, Math.min(8, Math.max(2, Math.floor((right - left) / 75))))) {
        if (axis.grid) {
          ctx.beginPath();
          ctx.moveTo(px(x), top); ctx.lineTo(px(x), bottom);
          ctx.stroke();
        }
        ctx.textAlign = px(x) < left + 12 ? "left" : px(x) > right - 12 ? "right" : "center";
        ctx.fillText(label(x, xLog), px(x), bottom + 16);
      }
      for (const y of ticks(ymin, ymax, yLog, 4)) {
        if (axis.grid) {
          ctx.beginPath();
          ctx.moveTo(left, py(y)); ctx.lineTo(right, py(y)); ctx.stroke();
        }
        ctx.textAlign = "right";
        ctx.fillText(label(y, yLog), left - 5, py(y) + 4, left - x0 - 8);
      }
      ctx.save();
      ctx.beginPath(); ctx.rect(left, top, right - left, bottom - top); ctx.clip();
      const traceColor = (s, i) => colors[s.spec.match(/[rbkmgcyw]/)?.[0] || palette[i % palette.length]];
      series.forEach((s, i) => {
        const marker = s.spec.match(/[o.+x*s^dv]/)?.[0];
        const dash = s.spec.includes("--") ? [6, 4] : s.spec.includes(":") ? [2, 4] : [];
        const connect = !marker || /[-:]/.test(s.spec);
        ctx.strokeStyle = ctx.fillStyle = traceColor(s, i);
        ctx.lineWidth = 1.6;
        ctx.setLineDash(dash);
        ctx.beginPath();
        let previous = false;
        for (const [x, y] of s.points) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) { previous = false; continue; }
          const a = px(x), b = py(y), zero = py(Math.max(ymin, Math.min(ymax, 0)));
          if (s.kind === "bar") {
            const bw = Math.min(28, Math.max(2, (right - left) / s.points.length * .7));
            ctx.fillRect(a - bw / 2, Math.min(b, zero), bw, Math.abs(b - zero));
          } else if (s.kind === "stem") {
            ctx.moveTo(a, zero); ctx.lineTo(a, b);
          } else if (connect) {
            if (previous) ctx.lineTo(a, b); else ctx.moveTo(a, b);
          }
          previous = true;
        }
        ctx.stroke();
        ctx.setLineDash([]);
        if (marker || s.kind === "stem") for (const [x, y] of s.points) {
          if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
          const a = px(x), b = py(y);
          ctx.beginPath();
          if (marker === "+" || marker === "x" || marker === "*") {
            const diagonal = marker === "x";
            ctx.moveTo(a - 3, b - (diagonal ? 3 : 0)); ctx.lineTo(a + 3, b + (diagonal ? 3 : 0));
            ctx.moveTo(a + (diagonal ? 3 : 0), b - 3); ctx.lineTo(a - (diagonal ? 3 : 0), b + 3);
          } else if (marker === "s") ctx.rect(a - 3, b - 3, 6, 6);
          else ctx.arc(a, b, marker === "." ? 1 : 3, 0, 2 * Math.PI);
          ctx.stroke();
        }
      });
      ctx.restore();
      let legendX = left;
      axis.legend?.forEach((legend, i) => {
        if (!series[i] || legendX >= right) return;
        ctx.fillStyle = traceColor(series[i], i);
        ctx.fillRect(legendX, y0 + 194, 10, 3);
        ctx.textAlign = "left";
        ctx.fillStyle = ink;
        ctx.fillText(legend, legendX + 14, y0 + 199, Math.max(1, right - legendX - 14));
        legendX += 26 + ctx.measureText(legend).width;
      });
    }
  }

  let readyView = false;
  function init() {
    const panel = byId("panel"), code = byId("code"), log = byId("output"), prompt = byId("command");
    if (!panel) return;
    const stop = byId("stop"), status = byId("status"), progress = byId("progress"), run = byId("run");
    const work = byId("vars"), details = byId("value"), figures = byId("figures"), canvas = byId("canvas");
    const edit = editor(code, byId("lines"));
    const files = library({
      store: numeric, panel, examples, status: text => { byId("file-status").textContent = text; },
      current: () => ({ code: code.value }),
      open: item => { code.value = item?.code ?? ""; edit.sync(); }
    });
    function importScript() {
      const input = byId("import");
      const file = input.files[0];
      input.value = "";
      if (!file) return;
      if (file.size > 200 * 1024) { byId("file-status").textContent = "Scripts can hold up to 200 KB."; return; }
      file.text().then(text => files.openDraft({ code: text }))
        .catch(error => { byId("file-status").textContent = error.message; });
    }
    byId("import").onchange = importScript;
    byId("export").onclick = () => textDownload((files.name() || "script").replace(/\.m$/i, "") + ".m", code.value);

    let worker, pending, timer, phase = "idle", plots = [], currentFigure = 0;
    let inputRequest, remaining, deadline;
    const marker = prompt.previousElementSibling;
    const history = [];
    let historyIndex = 0;
    function append(text) {
      if (text.startsWith("\f")) { log.textContent = ""; text = text.slice(1); }
      log.textContent = (log.textContent + text).slice(-200000);
      log.scrollTop = log.scrollHeight;
    }
    function draw() {
      const fig = plots.find(item => item.id === currentFigure);
      canvas.hidden = !fig;
      byId("png").disabled = !fig;
      byId("figure-empty").hidden = !!fig;
      if (!fig) return;
      canvas.setAttribute("aria-label", Object.values(fig.axes).map(axis => axis.title || axis.ylabel).filter(Boolean).join(", ") || "Figure " + fig.id);
      renderFigure(canvas, fig);
    }
    function showPlots(next) {
      plots = next;
      if (!plots.some(fig => fig.id === currentFigure)) currentFigure = plots[0]?.id;
      figures.replaceChildren(...plots.map(fig => {
        const btn = el("button", "Figure " + fig.id, "planner-button");
        btn.type = "button";
        btn.setAttribute("aria-pressed", String(fig.id === currentFigure));
        btn.onclick = () => { currentFigure = fig.id; showPlots(plots); };
        return btn;
      }));
      draw();
    }
    function showWorkspace(vars) {
      details.textContent = "";
      work.replaceChildren(...vars.map(variable => {
        const row = el("tr");
        const button = el("button", variable.name, "code-lab-variable");
        button.type = "button";
        button.onclick = () => { details.textContent = variable.display; };
        const name = el("td"); name.append(button);
        row.append(name, el("td", variable.size), el("td", variable.class), el("td", variable.value.replace(/\n/g, " · ").slice(0, 48)));
        return row;
      }));
    }
    function state(next, text) {
      phase = next;
      status.textContent = text;
      run.disabled = ["running", "loading", "input"].includes(next);
      stop.disabled = !run.disabled;
      stop.textContent = next === "loading" ? "Cancel" : "Stop";
      progress.hidden = next !== "loading";
      prompt.readOnly = next === "running";
    }
    function resetPrompt() {
      prompt.value = inputRequest.draft;
      inputRequest = undefined;
      marker.textContent = ">>";
      prompt.setAttribute("aria-label", "Command");
      prompt.placeholder = "Enter a command";
    }
    function startRunTimer() {
      deadline = performance.now() + remaining;
      timer = setTimeout(() => shutdown("Time limit reached. The workspace was cleared."), remaining);
    }
    function shutdown(text) {
      clearTimeout(timer);
      if (inputRequest) { append("\n"); resetPrompt(); }
      worker?.terminate(); worker = null; pending = null;
      showWorkspace([]); showPlots([]);
      state("idle", text);
    }
    function start() {
      if (worker) return;
      state("loading", "Loading … (0.7 MB, first time only)");
      const current = new Worker("scripts/numlab-worker.js");
      worker = current;
      timer = setTimeout(() => shutdown("Numeric engine load timed out. Run again to retry."), 30000);
      current.onmessage = ({ data }) => {
        if (current !== worker) return;
        clearTimeout(timer);
        if (data.type === "ready") {
          state("ready", "Ready");
          if (pending) { const next = pending; pending = null; execute(next.code, next.offset); }
        } else if (data.type === "load-error") shutdown(data.message);
        else if (data.type === "input-request") {
          remaining = Math.max(0, deadline - performance.now());
          append(data.out + data.prompt);
          inputRequest = { id: data.id, draft: prompt.value };
          prompt.value = "";
          prompt.setAttribute("aria-label", data.prompt.trim() || "Script input");
          prompt.placeholder = "Type a response and press Enter";
          marker.textContent = "?";
          state("input", "Waiting for input");
          prompt.focus();
        } else if (data.type === "result") {
          append(data.out + (data.err ? data.err + "\n" : ""));
          showWorkspace(data.vars); showPlots(data.plots);
          state("ready", data.err ? "Stopped at an error" : "Finished");
        }
      };
      current.onerror = event => shutdown(event.message || "Unable to start Numeric Lab.");
    }
    function execute(source, offset = 0) {
      if (!source.trim() || phase === "running" || phase === "input") return;
      if (!worker || phase === "loading") { pending = { code: source, offset }; start(); return; }
      const seconds = Math.min(60, Math.max(1, Number(byId("limit").value) || 10));
      worker.postMessage({ type: "run", code: source, offset });
      state("running", "Running");
      remaining = seconds * 1000;
      startRunTimer();
    }
    run.onclick = () => execute(code.value);
    stop.onclick = () => shutdown("Cancelled. The workspace was cleared.");
    byId("clear").onclick = () => { if (!run.disabled) execute("clear"); };
    byId("png").onclick = () => {
      const fig = plots.find(item => item.id === currentFigure);
      if (!fig) return;
      draw();
      download("figure-" + fig.id + ".png", canvas.toDataURL("image/png"));
    };
    code.addEventListener("keydown", event => {
      if (!(event.ctrlKey || event.metaKey) || event.key !== "Enter") return;
      event.preventDefault();
      if (event.shiftKey) execute(code.value.slice(code.selectionStart, code.selectionEnd), code.value.slice(0, code.selectionStart).split("\n").length - 1);
      else execute(code.value);
    });
    prompt.addEventListener("keydown", event => {
      if (phase === "input") {
        if (event.key === "Enter") {
          event.preventDefault();
          const answer = prompt.value, id = inputRequest.id;
          append(answer + "\n");
          resetPrompt();
          worker.postMessage({ type: "input-response", id, answer });
          state("running", "Running");
          startRunTimer();
        }
        return;
      }
      if (event.key === "Enter" && prompt.value.trim() && phase !== "running") {
        event.preventDefault();
        const command = prompt.value;
        append(">> " + command + "\n");
        history.push(command);
        if (history.length > 100) history.shift();
        historyIndex = history.length;
        prompt.value = "";
        execute(command);
      } else if (["ArrowUp", "ArrowDown"].includes(event.key)) {
        event.preventDefault();
        historyIndex = Math.min(history.length, Math.max(0, historyIndex + (event.key === "ArrowUp" ? -1 : 1)));
        prompt.value = history[historyIndex] ?? "";
      }
    });
    new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-theme-palette"] });
    new ResizeObserver(draw).observe(canvas.parentElement);
    window.NumericCodeLab.open = () => { if (!readyView) { readyView = true; start(); } draw(); };
  }
  window.NumericCodeLab = { open() {} };
  document.addEventListener("DOMContentLoaded", init);
})();
