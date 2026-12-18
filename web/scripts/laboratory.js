/* Offline two-column measurements, uncertainty estimates and Markdown reports. */
(function () {
  "use strict";
  const MAX_ROWS = 1000;
  const MAX_TEXT = 100000;
  const $ = id => document.getElementById(id);

  function field(value, label) {
    const x = typeof value === "string" && value.trim() ? Number(value) : NaN;
    if (!Number.isFinite(x) || Math.abs(x) > 1e100) throw new Error(label + " must be a finite number of magnitude at most 10¹⁰⁰.");
    return x;
  }

  function parseMeasurements(text) {
    if (text.length > MAX_TEXT) throw new Error("Use a smaller CSV or TSV file.");
    const lines = text.replace(/^\uFEFF/, "").trim().split(/\r?\n/).map((value, i) => ({
      value: value.trim(), line: i + 1
    })).filter(row => row.value);
    if (lines.length === 0) throw new Error("Enter two columns of measurements.");
    const delimiter = lines[0].value.includes("\t") ? "\t" : ",";
    const entries = lines.map(({ value, line }) => {
      const cells = value.split(delimiter).map(cell => cell.trim().replace(/^"(.*)"$/, "$1"));
      if (cells.length !== 2) throw new Error("Line " + line + " must contain exactly two columns.");
      return { cells, line };
    });
    const names = entries[0].cells;
    const hasHeader = names.every(name => name && Number.isNaN(Number(name)) && /\p{L}/u.test(name));
    const headers = hasHeader ? entries.shift().cells.map(name => name.slice(0, 50)) : ["x", "y"];
    if (entries.length < 2 || entries.length > MAX_ROWS) throw new Error("Enter 2 to " + MAX_ROWS + " measurement rows.");
    const points = entries.map(({ cells, line }) => cells.map(cell => field(cell, "Line " + line + " value")));
    return { headers, points };
  }

  function analyze(points, reference, resolution) {
    const n = points.length;
    const [originX, originY] = points[0];
    const meanX = originX + points.reduce((sum, [x]) => sum + (x - originX) / n, 0);
    const meanY = originY + points.reduce((sum, [, y]) => sum + (y - originY) / n, 0);
    let xx = 0, yy = 0, xy = 0;
    for (const [x, y] of points) {
      const dx = x - meanX, dy = y - meanY;
      xx += dx * dx; yy += dy * dy; xy += dx * dy;
    }
    if (resolution !== null && resolution < 0) throw new Error("Instrument resolution cannot be negative.");
    const deviation = Math.sqrt(yy / (n - 1));
    const standardError = deviation / Math.sqrt(n);
    const instrument = resolution === null ? null : resolution / Math.sqrt(12);
    const combined = instrument === null ? null : Math.hypot(standardError, instrument);
    const difference = reference === null ? null : meanY - reference;
    const percentError = reference === null || reference === 0 ? null : Math.abs(difference / reference) * 100;
    const slope = xx > 0 ? xy / xx : null;
    const intercept = slope === null ? null : meanY - slope * meanX;
    const correlation = xx > 0 && yy > 0 ? xy / Math.sqrt(xx) / Math.sqrt(yy) : null;
    const r2 = correlation === null ? null : Math.min(1, correlation ** 2);
    let fit = null;
    if (Number.isFinite(slope) && Number.isFinite(intercept)) {
      const x = points.map(point => point[0]);
      fit = [Math.min(...x), Math.max(...x)].map(value => [value, meanY + slope * (value - meanX)]);
      if (fit.some(([, y]) => !Number.isFinite(y))) fit = null;
    }
    return { n, meanY, deviation, standardError, instrument, combined, difference,
      percentError, slope: fit ? slope : null, intercept: fit ? intercept : null, r2: fit ? r2 : null, fit };
  }

  function markdown({ title, aim, method, discussion, conclusion, headers, points, rows, includeData }) {
    const trim = value => String(value || "").trim();
    const cell = value => String(value).replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
    const table = (head, items) => [
      "| " + head.map(cell).join(" | ") + " |",
      "| " + head.map(() => "---").join(" | ") + " |",
      ...items.map(row => "| " + row.map(cell).join(" | ") + " |")
    ].join("\n");
    const parts = ["# " + (trim(title).replace(/\s+/g, " ") || "Lab report")];
    for (const [heading, content] of [["Aim", aim], ["Method", method]]) {
      if (trim(content)) parts.push("## " + heading + "\n\n" + trim(content));
    }
    if (rows.length) parts.push("## Results\n\n" + table(["Statistic", "Value"], rows));
    if (includeData && points.length) parts.push("## Measurements\n\n" + table(headers, points));
    for (const [heading, content] of [["Discussion", discussion], ["Conclusion", conclusion]]) {
      if (trim(content)) parts.push("## " + heading + "\n\n" + trim(content));
    }
    return parts.join("\n\n") + "\n";
  }

  function init() {
    if (!$("view-laboratory")) return;
    const { format, table, chart, draw } = window.PlannerPlots;
    const data = $("lab-data"), file = $("lab-file"), result = $("lab-result"), status = $("lab-status");
    const report = $("lab-report"), preview = $("lab-preview"), reportStatus = $("lab-report-status");
    let analyzed = null;

    $("lab-analysis").addEventListener("input", () => {
      analyzed = null;
      result.replaceChildren();
      preview.hidden = true;
      status.textContent = "";
      reportStatus.textContent = "";
    });
    file.addEventListener("change", async () => {
      const selected = file.files[0];
      if (!selected) return;
      if (selected.size > MAX_TEXT) { status.textContent = "Use a CSV or TSV file under 100 KB."; return; }
      try {
        const contents = await selected.text();
        if (file.files[0] !== selected) return;
        data.value = contents;
        data.dispatchEvent(new Event("input", { bubbles: true }));
        status.textContent = "Loaded " + selected.name + ".";
      } catch { status.textContent = "Could not read the measurement file."; }
    });
    $("lab-analysis").addEventListener("submit", event => {
      event.preventDefault();
      result.replaceChildren();
      analyzed = null;
      try {
        const measurements = parseMeasurements(data.value);
        const optional = (id, label) => $(id).value.trim() ? field($(id).value, label) : null;
        const reference = optional("lab-reference", "Reference value");
        const resolution = optional("lab-resolution", "Instrument resolution");
        const stats = analyze(measurements.points, reference, resolution);
        const rows = [
          ["Measurements", stats.n], ["Mean " + measurements.headers[1], stats.meanY],
          ["Sample standard deviation", stats.deviation], ["Standard error of the mean", stats.standardError]
        ];
        if (reference !== null) {
          rows.push(["Reference value", reference], ["Absolute error of the mean", Math.abs(stats.difference)]);
          rows.push(["Percent error", stats.percentError === null ? "Undefined at a zero reference" : format(stats.percentError) + "%"]);
        }
        if (resolution !== null) {
          rows.push(["Instrument resolution", resolution], ["Instrument standard uncertainty", stats.instrument], ["Combined standard uncertainty", stats.combined]);
        }
        if (stats.fit) {
          rows.push(["Least-squares slope", stats.slope], ["Intercept", stats.intercept], ["R²", stats.r2 ?? "Undefined for constant y"]);
        }
        const points = [...measurements.points].sort(([a], [b]) => a - b);
        const graph = chart(stats.fit ? "Measurements with least-squares fit" : "Measurements", points, {
          xLabel: measurements.headers[0], yLabel: measurements.headers[1], scatter: true, fit: stats.fit
        });
        result.append(graph, table("Analysis", ["Statistic", "Value"], rows));
        draw(graph.querySelector("canvas"));
        status.textContent = stats.fit ? "Analysis complete. The dashed line is the least-squares fit."
          : "Analysis complete. A linear fit requires variation in x.";
        analyzed = { ...measurements, rows: rows.map(([label, value]) => [label, format(value)]) };
        preview.value = "";
        preview.hidden = true;
      } catch (error) {
        status.textContent = error.message;
      }
    });

    function renderReport() {
      const fields = new FormData(report);
      const draft = markdown({
        title: fields.get("title"), aim: fields.get("aim"), method: fields.get("method"),
        discussion: fields.get("discussion"), conclusion: fields.get("conclusion"),
        headers: analyzed?.headers || [], points: analyzed?.points || [],
        rows: analyzed?.rows || [], includeData: fields.has("include-data")
      });
      preview.value = draft;
      preview.hidden = false;
      return draft;
    }

    report.addEventListener("input", () => { preview.hidden = true; reportStatus.textContent = ""; });
    report.addEventListener("submit", event => {
      event.preventDefault();
      renderReport();
      reportStatus.textContent = analyzed ? "Preview includes the current measurement analysis." : "Preview contains your written report sections.";
    });
    $("lab-download").addEventListener("click", () => {
      if (!report.reportValidity()) return;
      const url = URL.createObjectURL(new Blob([renderReport()], { type: "text/markdown;charset=utf-8" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = "lab-report.md";
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10000);
      reportStatus.textContent = "Report prepared as lab-report.md.";
    });
  }

  window.Laboratory = Object.freeze({ parseMeasurements, analyze, markdown });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
