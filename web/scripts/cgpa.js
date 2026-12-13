(function () {
  "use strict";

  // CGPA tracker: one letter grade per course per term, entered when BUET publishes results.
  // Shapes: context/data-model.md. Scale, credits and rules with sources: context/results.md.
  const storageKey = "bsd_cgpa_v1";

  // BUET undergraduate scale (cse.buet.ac.bd/academics/ug_eval). F counts toward neither
  // earned credits nor GPA; I, X, S, U, W carry no grade point.
  const POINTS = { "A+": 4, "A": 3.75, "A-": 3.5, "B+": 3.25, "B": 3, "B-": 2.75, "C+": 2.5, "C": 2.25, "D": 2, "F": 0 };
  const NO_POINT = { I: "Incomplete", X: "Continuation", S: "Satisfactory", U: "Unsatisfactory", W: "Withdrawal" };
  const GRADES = [...Object.keys(POINTS), ...Object.keys(NO_POINT)];
  const MIN_CGPA = 2.2; // to graduate, 2023 EEE curriculum 13.5
  const PASS_GP = 2;    // D, the lowest passing grade

  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const text = value => typeof value === "string" && value.trim() !== "";
  const catalog = () => window.BUET_CATALOG?.SEMESTERS || {};
  const order = () => window.BUET_CATALOG?.SEM_ORDER || [];
  const round2 = x => Math.round(x * 100 + 1e-9) / 100;
  const fmt = x => x === null ? "–" : round2(x).toFixed(2);

  // 2023 curriculum term tables: theory 3.0, sessional 1.5, thesis (EEE 400) 3.0 per term.
  function credits(course) {
    if (!course) return 0;
    if (course.code === "EEE 400") return 3;
    return course.theory ? 3 : 1.5;
  }

  function normalize(raw) {
    const data = isRecord(raw) ? raw : {};
    const seen = new Set();
    const grades = (Array.isArray(data.grades) ? data.grades : []).filter(x => isRecord(x) &&
      text(x.sem) && text(x.course) && GRADES.includes(x.grade)).filter(x => {
      const key = x.sem + "|" + x.course;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(x => ({ sem: x.sem, course: x.course, grade: x.grade }));
    const target = Number.isFinite(data.target) && data.target > 0 && data.target <= 4 ? data.target : null;
    return { grades, target };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(storageKey))); }
  catch { state = normalize(); }

  function put(next) {
    try {
      BSDStore.setItem(storageKey, JSON.stringify(next));
      state = next;
      return true;
    } catch {
      const status = document.getElementById("status");
      if (status) status.textContent = "Could not save results.";
      return false;
    }
  }

  const gradeOf = (sem, course) => state.grades.find(x => x.sem === sem && x.course === course)?.grade || "";

  // grade "" removes it. Only catalog courses of that term are accepted.
  function setGrade(sem, course, grade) {
    const term = catalog()[sem];
    if (!term || !term.courses.some(c => c.code === course)) return false;
    if (grade !== "" && !GRADES.includes(grade)) return false;
    const rest = state.grades.filter(x => !(x.sem === sem && x.course === course));
    return put({ ...state, grades: grade === "" ? rest : [...rest, { sem, course, grade }] });
  }

  function setTarget(value) {
    const n = value === null || value === "" ? null : Number(value);
    if (n !== null && !(Number.isFinite(n) && n > 0 && n <= 4)) return false;
    return put({ ...state, target: n });
  }

  // Sums for one term: gpaCredits/points cover graded A+..D (F excluded, per the BUET rule).
  function termTotals(sem) {
    const term = catalog()[sem];
    const t = { registered: 0, earned: 0, gpaCredits: 0, points: 0, graded: 0, courses: 0, failed: 0, pending: 0 };
    if (!term) return t;
    for (const course of term.courses) {
      t.courses++;
      const grade = gradeOf(sem, course.code);
      if (!grade) continue;
      const cr = credits(course);
      t.graded++;
      if (grade in POINTS) t.registered += cr;
      if (grade === "F") { t.failed++; continue; }
      if (grade in POINTS) {
        t.earned += cr;
        t.gpaCredits += cr;
        t.points += cr * POINTS[grade];
      } else if (grade === "I" || grade === "X") t.pending++;
    }
    return t;
  }

  function termSummary(sem) {
    const t = termTotals(sem);
    return { ...t, gpa: t.gpaCredits ? t.points / t.gpaCredits : null };
  }

  function overall() {
    let gpaCredits = 0, points = 0, earned = 0, last = -1;
    order().forEach((sem, i) => {
      const t = termTotals(sem);
      if (t.graded) last = i;
      gpaCredits += t.gpaCredits;
      points += t.points;
      earned += t.earned;
    });
    const terms = order().filter(sem => termTotals(sem).graded).length;
    return { gpaCredits, points, earned, terms, lastIndex: last, cgpa: gpaCredits ? points / gpaCredits : null };
  }

  // GPA needed over the next ungraded term to bring CGPA up (or down) to target.
  function targetPlan(target = state.target) {
    if (!(Number.isFinite(target) && target > 0 && target <= 4)) return null;
    const all = overall();
    const nextSem = order()[all.lastIndex + 1];
    if (!nextSem) return { target, nextSem: null, cgpa: all.cgpa };
    const term = catalog()[nextSem];
    const n = term.courses.reduce((sum, c) => sum + credits(c), 0);
    const needed = (target * (all.gpaCredits + n) - all.points) / n;
    const best = (all.points + 4 * n) / (all.gpaCredits + n);
    let status = "reachable";
    if (needed > 4 + 1e-9) status = "out-of-reach";
    else if (needed <= PASS_GP) status = "any-pass";
    return { target, nextSem, nextCredits: n, needed, best, cgpa: all.cgpa, status };
  }

  /* ── Grade sheet import (pasted text or Windows OCR of a screenshot) ── */

  // Course codes in a catalog entry, e.g. "HUM 127/277/137" -> HUM 127, HUM 277, HUM 137.
  function codesOf(code) {
    const m = /^([A-Z]+) (\d{3}(?:\/\d{3})*)$/.exec(code);
    return m ? m[2].split("/").map(n => m[1] + " " + n) : [code];
  }

  // One result per line with a course number and a grade: "EEE 101 Electrical Circuits I 3.00 A+ 4.00".
  // When a grade point follows the letter, it wins (digits survive OCR better than + and -).
  function parseSheet(raw) {
    const rows = [];
    const lines = String(raw || "").split(/\r?\n/);
    for (let line of lines) {
      line = line.replace(/[–—−]/g, "-").replace(/\s+/g, " ").trim();
      const code = /\b([A-Z]{2,4}) ?(\d{3})\b/.exec(line);
      if (!code) continue;
      const tail = line.slice(code.index + code[0].length).replace(/\b([ABC]) ([+-])(?=\s|$)/g, "$1$2");
      // "credits [letter] point" (OCR often drops the lone letter) or "credits letter".
      const re = /(\d(?:\.\d{1,2})?) (?:([ABC][+-]?|[DFIXSUW]) )?(\d\.\d{2})(?=\s|$)|(\d(?:\.\d{1,2})?) ([ABC][+-]?|[DFIXSUW])(?=\s|$)/g;
      let hit = null, m;
      while ((m = re.exec(tail))) hit = m;
      if (!hit) continue;
      const letter = hit[2] || hit[5] || "";
      let grade = letter;
      if (hit[3] !== undefined) {
        const gp = Number(hit[3]);
        const byPoint = Object.keys(POINTS).find(g => POINTS[g] === gp);
        if (byPoint && (gp > 0 || letter === "" || letter === "F")) grade = byPoint;
      }
      if (!GRADES.includes(grade)) continue;
      rows.push({ code: code[1] + " " + code[2], grade, credits: Number(hit[1] ?? hit[4]) });
    }
    return rows;
  }

  // Picks the term whose catalog matches the most parsed codes (or the given one).
  function matchSheet(rows, sem) {
    const pick = sem && catalog()[sem] ? [sem] : order();
    let best = null;
    for (const id of pick) {
      const matched = [], unmatched = [];
      for (const row of rows) {
        const course = catalog()[id].courses.find(c => codesOf(c.code).includes(row.code));
        if (course) matched.push({ course: course.code, grade: row.grade });
        else unmatched.push(row.code);
      }
      if (!best || matched.length > best.matched.length) best = { sem: id, matched, unmatched };
    }
    return best;
  }

  function importSheet(raw, sem) {
    const rows = parseSheet(raw);
    const found = rows.length ? matchSheet(rows, sem) : null;
    if (!found || !found.matched.length) return { sem: null, applied: 0, unmatched: rows.map(r => r.code) };
    const touched = new Set(found.matched.map(x => x.course));
    const rest = state.grades.filter(x => !(x.sem === found.sem && touched.has(x.course)));
    const added = found.matched.map(x => ({ sem: found.sem, course: x.course, grade: x.grade }));
    if (!put({ ...state, grades: [...rest, ...added] })) return { sem: null, applied: 0, unmatched: [] };
    return { sem: found.sem, applied: added.length, unmatched: found.unmatched };
  }

  // Windows OCR returns words with boxes; rebuild text lines by vertical position.
  function ocrLines(words) {
    const list = (words || []).filter(w => w && text(w.text)).sort((a, b) => (a.y + a.h / 2) - (b.y + b.h / 2));
    const lines = [];
    for (const w of list) {
      const mid = w.y + w.h / 2;
      const line = lines.find(l => Math.abs(l.mid - mid) < Math.max(6, w.h * 0.6));
      if (line) line.words.push(w);
      else lines.push({ mid, words: [w] });
    }
    return lines.map(l => l.words.sort((a, b) => a.x - b.x).map(w => w.text).join(" ")).join("\n");
  }

  // Result-page screenshots are small and carry a grey "Not Official" watermark. Scaling up
  // 3x and keeping only dark pixels lets Windows OCR read every row (checked on real sheets).
  async function prepareImage(file) {
    const bitmap = await createImageBitmap(file);
    const scale = Math.max(1, Math.min(3, 4000 / Math.max(bitmap.width, bitmap.height)));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const px = img.data;
    for (let i = 0; i < px.length; i += 4) {
      const v = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2] < 120 ? 0 : 255;
      px[i] = px[i + 1] = px[i + 2] = v;
      px[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    bitmap.close?.();
    return canvas.toDataURL("image/png");
  }

  async function ocrImage(file) {
    const invoke = window.__TAURI__?.core?.invoke;
    if (!invoke) throw new Error("Screenshot import needs the desktop app (Windows OCR). Paste the text instead.");
    const dataUrl = await prepareImage(file);
    const parsed = JSON.parse(await invoke("ocr_routine_images", { items: [["sheet", dataUrl]] }));
    const first = Array.isArray(parsed) ? parsed[0] : parsed;
    return ocrLines(first?.words);
  }

  /* ── Rendering (#view-results) ── */

  function make(tag, props, ...kids) {
    const node = document.createElement(tag);
    Object.assign(node, props || {});
    for (const kid of kids) if (kid !== null && kid !== undefined) node.append(kid);
    return node;
  }

  function countBox(num, label) {
    return make("div", { className: "count-box" }, make("div", { className: "num", textContent: num }), make("div", { className: "lbl", textContent: label }));
  }

  function planText(plan) {
    if (!plan) return "Set a target CGPA to see the GPA you need next term.";
    if (!plan.nextSem) return "All eight terms have grades. Final CGPA " + fmt(plan.cgpa) + ".";
    const label = catalog()[plan.nextSem].label;
    const base = (plan.cgpa === null ? "With no grades yet, " : "From CGPA " + fmt(plan.cgpa) + ", ") +
      "reaching " + fmt(plan.target) + " needs GPA " + fmt(Math.max(plan.needed, 0)) + " in " + label + " (" + plan.nextCredits + " credits).";
    if (plan.status === "out-of-reach") return base + " That is above 4.00, so not possible in one term. A perfect 4.00 would give CGPA " + fmt(plan.best) + ".";
    if (plan.status === "any-pass") return base + " Passing every course (D or better) is enough.";
    return base;
  }

  function renderTerm(sem, openByDefault) {
    const term = catalog()[sem];
    const sum = termSummary(sem);
    const head = make("summary", null,
      make("span", { className: "cgpa-term-name", textContent: term.label }),
      make("span", { className: "cgpa-term-gpa", textContent: sum.gpa === null ? "No grades" : "GPA " + fmt(sum.gpa) }),
      make("span", { className: "cgpa-term-meta", textContent: sum.graded + "/" + sum.courses + " graded · " + sum.earned + " cr earned" }));
    const body = make("tbody");
    for (const course of term.courses) {
      const select = make("select", { className: "cgpa-grade", ariaLabel: "Grade for " + course.code });
      select.append(make("option", { value: "", textContent: "–" }));
      for (const g of GRADES) select.append(make("option", { value: g, textContent: g in POINTS ? g + " (" + POINTS[g].toFixed(2) + ")" : g + " · " + NO_POINT[g] }));
      select.value = gradeOf(sem, course.code);
      select.addEventListener("change", () => { if (setGrade(sem, course.code, select.value)) render(); });
      const grade = gradeOf(sem, course.code);
      const gp = grade in POINTS ? POINTS[grade].toFixed(2) : "–";
      body.append(make("tr", grade === "F" ? { className: "is-fail" } : null,
        make("td", { textContent: course.code }), make("td", { textContent: course.name }),
        make("td", { className: "num", textContent: credits(course).toFixed(2) }),
        make("td", null, select), make("td", { className: "num", textContent: gp })));
    }
    const table = make("table", { className: "cgpa-table" },
      make("thead", null, make("tr", null, ...["Course", "Title", "Credits", "Grade", "Point"].map(h => make("th", { textContent: h })))), body);
    const details = make("details", { className: "card cgpa-term", open: openByDefault }, head, make("div", { className: "cgpa-scroll" }, table));
    if (sum.failed) details.append(make("p", { className: "cgpa-note", textContent: "F is not counted in GPA or earned credits. A core course must be repeated (best grade B)." }));
    return details;
  }

  function render() {
    const view = document.getElementById("view-results");
    if (!view || !view.classList || !view.classList.contains("active")) return;
    const all = overall();
    const counts = document.getElementById("cgpa-counts");
    if (counts) {
      counts.replaceChildren(countBox(fmt(all.cgpa), "CGPA"), countBox(String(all.earned), "Credits earned"),
        countBox(String(all.terms), "Terms graded"), countBox(fmt(targetPlan()?.needed ?? null), "GPA needed next"));
    }
    const plan = document.getElementById("cgpa-plan");
    if (plan) {
      const p = targetPlan();
      plan.textContent = planText(p);
      plan.dataset.status = p?.status || "";
    }
    const below = document.getElementById("cgpa-min-note");
    if (below) below.hidden = !(all.cgpa !== null && all.cgpa < MIN_CGPA);
    const list = document.getElementById("cgpa-terms");
    if (list) {
      const next = order()[all.lastIndex + 1];
      list.replaceChildren(...order().map(sem => renderTerm(sem, termTotals(sem).graded > 0 || sem === next)));
    }
  }

  function showImport(message) {
    const out = document.getElementById("cgpa-import-status");
    if (out) out.textContent = message;
  }

  function importMessage(result) {
    if (!result.applied) return "No grades found. Each line needs a course number and a letter grade, like \"EEE 101 ... 3.00 A+ 4.00\".";
    const label = catalog()[result.sem].label;
    return "Saved " + result.applied + " grade" + (result.applied === 1 ? "" : "s") + " to " + label + "." +
      (result.unmatched.length ? " Not in " + label + ": " + result.unmatched.join(", ") + ". Enter those by hand." : "");
  }

  function init() {
    const target = document.getElementById("cgpa-target");
    const form = document.getElementById("cgpa-target-form");
    if (target && state.target !== null) target.value = state.target.toFixed(2);
    form?.addEventListener("submit", event => {
      event.preventDefault();
      // The input's min/max/step block bad values before submit; empty clears the target.
      if (setTarget(target.value)) render();
    });
    document.getElementById("cgpa-import-form")?.addEventListener("submit", event => event.preventDefault());
    document.getElementById("cgpa-import-paste")?.addEventListener("click", () => {
      const box = document.getElementById("cgpa-import-text");
      const sem = document.getElementById("cgpa-import-term")?.value || "";
      const result = importSheet(box?.value, sem);
      showImport(importMessage(result));
      if (result.applied && box) box.value = "";
      render();
    });
    const file = document.getElementById("cgpa-import-image");
    file?.addEventListener("change", async () => {
      const picked = file.files && file.files[0];
      if (!picked) return;
      showImport("Reading the screenshot…");
      try {
        const textOut = await ocrImage(picked);
        const sem = document.getElementById("cgpa-import-term")?.value || "";
        const result = importSheet(textOut, sem);
        showImport(importMessage(result));
        if (!result.applied) {
          const box = document.getElementById("cgpa-import-text");
          if (box) box.value = textOut;
          showImport(importMessage(result) + " The OCR text is in the box above: fix it and press Import text.");
        }
      } catch (err) {
        showImport(err.message || "Screenshot import failed.");
      }
      file.value = "";
      render();
    });
    const termSelect = document.getElementById("cgpa-import-term");
    if (termSelect && termSelect.options && termSelect.options.length <= 1) {
      for (const sem of order()) termSelect.append(make("option", { value: sem, textContent: catalog()[sem].label }));
    }
    document.addEventListener("planner:view", event => { if (event.detail === "results") render(); });
    document.addEventListener("planner:backup-restored", render);
  }

  window.CGPA = {
    storageKey, POINTS, GRADES, MIN_CGPA, credits, gradeOf, setGrade, setTarget,
    termSummary, overall, targetPlan, parseSheet, importSheet, ocrLines, render,
    getBackup: () => structuredClone(state),
    restoreBackup: raw => put(normalize(raw))
  };

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
