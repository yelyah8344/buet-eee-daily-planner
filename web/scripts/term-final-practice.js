(function () {
  "use strict";

  // Term-final archive filters and the question renderer shared with practice sets.
  const $ = id => document.getElementById(id);
  const bank = () => window.BUET_TERM_FINALS || {};
  const valid = q => q && typeof q.q === "string" && q.q.trim();

  // Semesters that have questions, in curriculum order.
  function terms() {
    const order = window.BUET_CATALOG?.SEM_ORDER || Object.keys(bank()).sort();
    return order.filter(sem => Object.keys(bank()[sem] || {}).length);
  }

  function termLabel(sem) {
    return window.BUET_CATALOG?.SEMESTERS?.[sem]?.label || sem.replace(/^L(\d)T(\d)$/, "L-$1 T-$2");
  }

  function courseTitle(sem, code) {
    const c = window.BUET_CATALOG?.SEMESTERS?.[sem]?.courses?.find(x => x.code === code);
    return c ? c.name : "";
  }

  // [{ code, title, chapters: [{ index, label, lessons: [{ section, title, count }] }] }]
  function tree(sem) {
    return Object.entries(bank()[sem] || {}).map(([code, course]) => ({
      code, title: courseTitle(sem, code),
      chapters: (course.chapters || []).map((ch, i) => ({
        index: i + 1, label: ch.label,
        lessons: (ch.lessons || []).map(l => ({ section: l.id, title: l.title, count: (l.questions || []).filter(valid).length })),
      })),
    }));
  }

  function questionsFor(sem, code, section) {
    for (const ch of bank()[sem]?.[code]?.chapters || []) {
      const lesson = (ch.lessons || []).find(l => l.id === section);
      if (lesson) return (lesson.questions || []).filter(valid);
    }
    return [];
  }

  const examYear = question => question.exam?.match(/^\d{4}-\d{2}(?=\s|$)/)?.[0] || "";
  const reference = (sem, course, id) => ({ sem, course, id });
  const refKey = ref => ref?.source === "ct"
    ? JSON.stringify(["ct", ref.sem, ref.course, ref.id])
    : JSON.stringify([ref.sem, ref.course, ref.id]);
  const hasAnswer = question => typeof question.a === "string" && !!question.a.trim();

  function matching({ sem, course, chapter = "", section = "", year = "" }) {
    const chapters = bank()[sem]?.[course]?.chapters || [];
    return chapters.flatMap((item, index) => {
      if (chapter && Number(chapter) !== index + 1) return [];
      return (item.lessons || []).flatMap(lesson => {
        if (section && section !== lesson.id) return [];
        return (lesson.questions || []).filter(q => valid(q) && (!year || examYear(q) === year)).map(q => ({
          question: q, ref: reference(sem, course, q.id), chapter: item.label, section: lesson.title,
        }));
      });
    });
  }

  function years(sem, course) {
    return [...new Set(matching({ sem, course }).map(row => examYear(row.question)).filter(Boolean))].sort().reverse();
  }

  function lookup(ref) {
    if (ref?.source === "ct") return window.CtArchive?.lookupRef?.(ref) || null;
    const { sem, course, id } = ref;
    for (const chapter of bank()[sem]?.[course]?.chapters || []) {
      for (const lesson of chapter.lessons || []) {
        const question = (lesson.questions || []).find(q => valid(q) && q.id === id);
        if (question) return { question, ref, chapter: chapter.label, section: lesson.title };
      }
    }
    return null;
  }

  function fill(select, items, placeholder) {
    const previous = select.value;
    select.textContent = "";
    const blank = document.createElement("option");
    blank.value = "";
    blank.textContent = placeholder;
    select.appendChild(blank);
    for (const [value, text] of items) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = text;
      select.appendChild(opt);
    }
    select.value = items.some(([v]) => v === previous) ? previous : "";
    select.disabled = !items.length;
  }

  const MATH = [
    { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false },
    { left: "\\begin{align*}", right: "\\end{align*}", display: true },
  ];
  function typeset(node) {
    if (typeof window.renderMathInElement !== "function" || node.dataset.typeset) return;
    node.dataset.typeset = "1";
    try { window.renderMathInElement(node, { delimiters: MATH, throwOnError: false }); } catch { /* keep the LaTeX text */ }
  }

  // Handbook figures arrive as their own line: [[fig:CODE/name.svg|caption]]. The SVGs ship in assets/term-figures.
  const FIG = /\[\[fig:([A-Za-z0-9_./-]+\.svg)(?:\|([^\]]*))?\]\]/g;
  // Splits question/answer text into plain-text runs and figures ({ src, caption }).
  function parts(text) {
    const out = [];
    let last = 0;
    for (const m of String(text).matchAll(FIG)) {
      const before = text.slice(last, m.index).replace(/\n+$/, "");
      if (before) out.push(before);
      last = m.index + m[0].length;
      if (text[last] === "\n") last++;
      if (!m[1].includes("..")) out.push({ src: "assets/term-figures/" + m[1], caption: m[2] || "" });
    }
    const rest = String(text).slice(last);
    if (rest) out.push(rest);
    return out;
  }
  // Tables arrive as two or more consecutive lines of cells joined by " | " (the importer's
  // flattening of LaTeX tabulars). A "|" inside \( \) or \[ \] maths is not a cell break.
  function cells(line) {
    const out = [];
    let depth = 0, cur = "";
    for (let i = 0; i < line.length; i++) {
      const two = line.slice(i, i + 2);
      if (two === "\\(" || two === "\\[") { depth++; cur += two; i++; continue; }
      if (two === "\\)" || two === "\\]") { depth = Math.max(0, depth - 1); cur += two; i++; continue; }
      if (line[i] === "|" && !depth) { out.push(cur.trim()); cur = ""; continue; }
      cur += line[i];
    }
    out.push(cur.trim());
    return out;
  }
  const isRow = line => / \| |^\| /.test(line) && cells(line).length > 1;
  // Splits a text run into plain text and tables ({ rows }).
  function tables(text) {
    const lines = text.split("\n"), out = [];
    let buf = [];
    const flush = () => { if (buf.length) out.push(buf.join("\n")); buf = []; };
    for (let i = 0; i < lines.length; i++) {
      let j = i;
      while (j < lines.length && isRow(lines[j])) j++;
      if (j - i >= 2) {
        flush();
        out.push({ rows: lines.slice(i, j).map(cells) });
        i = j - 1;
      } else buf.push(lines[i]);
    }
    flush();
    return out;
  }
  function tableNode(rows) {
    const width = Math.max(...rows.map(r => r.length));
    // Wide two-row tables label their rows in the first column; taller ones have a header row.
    const headRow = rows.length > 2;
    const wrap = document.createElement("div");
    wrap.className = "tf-table-wrap";
    const table = document.createElement("table");
    table.className = "tf-table";
    rows.forEach((row, r) => {
      const tr = document.createElement("tr");
      for (let c = 0; c < width; c++) {
        const cell = document.createElement(headRow ? (r === 0 ? "th" : "td") : (c === 0 ? "th" : "td"));
        cell.textContent = row[c] || "";
        tr.appendChild(cell);
      }
      table.appendChild(tr);
    });
    wrap.appendChild(table);
    return wrap;
  }
  function fillRich(node, text) {
    for (const p of parts(text)) {
      if (typeof p === "string") {
        for (const t of tables(p)) {
          if (typeof t === "string") node.append(t);
          else node.appendChild(tableNode(t.rows));
        }
        continue;
      }
      const fig = document.createElement("figure");
      fig.className = "tf-fig";
      const img = document.createElement("img");
      img.src = p.src;
      img.alt = p.caption || "Figure";
      img.loading = "lazy";
      img.decoding = "async";
      fig.appendChild(img);
      if (p.caption) {
        const cap = document.createElement("figcaption");
        cap.textContent = p.caption;
        fig.appendChild(cap);
      }
      node.appendChild(fig);
    }
  }

  function questionNode(row, options = {}) {
    const { index = 0, idPrefix = "tf-a-", reveal = true, controls = [] } = options;
    const { question, ref } = row;
    const li = document.createElement("li");
    li.className = "tf-item";
    const head = document.createElement("p");
    head.className = "tf-exam";
    head.textContent = "Item " + (index + 1) + " · " + ref.course + (question.exam ? " · " + question.exam : "");
    const q = document.createElement("div");
    q.className = "tf-q";
    if (ref?.source === "ct") {
      q.textContent = question.q;
      if (question.image) {
        const fig = document.createElement("figure");
        fig.className = "tf-fig";
        const img = document.createElement("img");
        img.src = question.image;
        img.alt = "Question attachment";
        img.loading = "lazy";
        fig.appendChild(img);
        q.appendChild(fig);
      }
      li.append(head, q);
      if (window.CtArchive?.renderMath) window.CtArchive.renderMath(q);
      else typeset(q);
    } else {
      fillRich(q, question.q);
      li.append(head, q);
      typeset(q);
    }

    if (reveal) {
      const answer = document.createElement("div");
      answer.className = "tf-a";
      answer.hidden = true;
      answer.id = idPrefix + index;
      if (hasAnswer(question)) {
        if (ref?.source === "ct") answer.textContent = question.a;
        else fillRich(answer, question.a);
      } else {
        answer.textContent = ref?.source === "ct"
          ? "No solution saved for this CT question yet."
          : "The handbook has no answer for this question yet.";
      }
      const button = document.createElement("button");
      button.type = "button";
      button.className = "planner-button tf-reveal";
      button.textContent = "Show answer";
      button.setAttribute("aria-expanded", "false");
      button.setAttribute("aria-controls", answer.id);
      button.addEventListener("click", () => {
        answer.hidden = !answer.hidden;
        if (!answer.hidden) {
          if (ref?.source === "ct" && window.CtArchive?.renderMath) window.CtArchive.renderMath(answer);
          else typeset(answer);
        }
        button.textContent = answer.hidden ? "Show answer" : "Hide answer";
        button.setAttribute("aria-expanded", String(!answer.hidden));
      });
      li.append(button, answer);
    }
    if (controls.length) {
      const actions = document.createElement("div");
      actions.className = "planner-actions tf-question-actions";
      actions.append(...controls);
      li.append(actions);
    }
    return li;
  }

  const PAGE_SIZE = 20;
  let archivePage = 0;
  const plural = n => n + (n === 1 ? " question" : " questions");

  function renderList() {
    const sem = $("tf-term").value;
    const course = $("tf-course").value;
    const year = $("tf-year").value;
    const list = $("tf-questions");
    const status = $("tf-status");
    list.replaceChildren();
    $("tf-pages").hidden = true;
    if (!sem || !course) {
      status.textContent = terms().length ? "Choose a course to browse its questions." : "No past term-final questions yet.";
      return;
    }
    const rows = matching({ sem, course, year, chapter: $("tf-chapter").value, section: $("tf-lesson").value });
    if (year) rows.sort((a, b) => a.question.exam.localeCompare(b.question.exam, undefined, { numeric: true }));
    if (!rows.length) {
      status.textContent = "No questions match these filters.";
      return;
    }
    const lastPage = Math.floor((rows.length - 1) / PAGE_SIZE);
    archivePage = Math.min(archivePage, lastPage);
    const first = archivePage * PAGE_SIZE, last = Math.min(rows.length, first + PAGE_SIZE);
    const answered = rows.filter(row => hasAnswer(row.question)).length;
    status.textContent = plural(rows.length) + ", " + answered + " with a handbook answer.";
    if (lastPage) {
      $("tf-pages").hidden = false;
      $("tf-page-label").textContent = (first + 1) + "–" + last + " of " + rows.length;
      $("tf-previous").disabled = archivePage === 0;
      $("tf-next").disabled = archivePage === lastPage;
    }
    rows.slice(first, last).forEach((row, index) => list.append(questionNode(row, {
      index: index + first,
      controls: window.ExamPrep?.bankControls(row.ref) || [],
    })));
  }

  let termChosen = false;
  function render() {
    const termSel = $("tf-term");
    const ts = terms();
    if (!termChosen) {
      const active = window.BUET_CATALOG?.active?.();
      termSel.value = "";
      fill(termSel, ts.map(t => [t, termLabel(t)]), "Choose a term");
      termSel.value = ts.includes(active) ? active : (ts[0] || "");
    } else {
      fill(termSel, ts.map(t => [t, termLabel(t)]), "Choose a term");
    }
    const courses = tree(termSel.value);
    const courseSel = $("tf-course");
    fill(courseSel, courses.map(c => [c.code, c.code + (c.title ? " " + c.title : "")]), "Choose a course");
    const course = courses.find(c => c.code === courseSel.value);
    const chapterSel = $("tf-chapter");
    fill(chapterSel, (course?.chapters || []).map(c => [String(c.index), c.label]), "All chapters");
    const chapter = course?.chapters.find(c => String(c.index) === chapterSel.value);
    const lessonSel = $("tf-lesson");
    fill(lessonSel, (chapter?.lessons || []).map(l =>
      [l.section, (/^\d+\.\d+$/.test(l.section) && chapter.lessons.length > 1 ? l.section + " " : "") + l.title + " (" + l.count + ")" ]), "All lessons");
    const yearSel = $("tf-year");
    fill(yearSel, years(termSel.value, courseSel.value).map(year => [year, year]), "All exam years");
    renderList();
  }

  function init() {
    if (!$("tf-course")) return;
    const reset = () => { archivePage = 0; render(); };
    $("tf-term").addEventListener("change", () => {
      termChosen = true;
      for (const id of ["tf-course", "tf-chapter", "tf-lesson", "tf-year"]) $(id).value = "";
      reset();
    });
    $("tf-course").addEventListener("change", () => {
      for (const id of ["tf-chapter", "tf-lesson", "tf-year"]) $(id).value = "";
      reset();
    });
    $("tf-chapter").addEventListener("change", () => { $("tf-lesson").value = ""; reset(); });
    for (const id of ["tf-lesson", "tf-year"]) $(id).addEventListener("change", reset);
    $("tf-previous").addEventListener("click", () => { archivePage = Math.max(0, archivePage - 1); renderList(); });
    $("tf-next").addEventListener("click", () => { archivePage++; renderList(); });
    document.addEventListener("planner:view", e => { if (e.detail === "practice") render(); });
    render();
  }

  window.TermFinals = { terms, tree, questionsFor, parts, matching, examYear, years, lookup, refKey, questionNode, render, renderList };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
