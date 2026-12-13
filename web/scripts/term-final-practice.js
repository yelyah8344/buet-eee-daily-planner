(function () {
  "use strict";

  // Term Final Practice tab: Term > Course > Chapter > Lesson dropdowns, then that lesson's past
  // term-final questions with each answer hidden until revealed. Data: term-finals.js
  // (generated from the handbooks; semester > course > chapters > lessons > questions).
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
  function fillRich(node, text) {
    for (const p of parts(text)) {
      if (typeof p === "string") { node.append(p); continue; }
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

  const plural = n => n + (n === 1 ? " question" : " questions");

  function renderList() {
    const sem = $("tf-term").value;
    const code = $("tf-course").value;
    const section = $("tf-lesson").value;
    const list = $("tf-questions");
    const status = $("tf-status");
    list.textContent = "";
    if (!sem || !code || !section) {
      status.textContent = terms().length ? "Choose a course, chapter and lesson." : "No past term-final questions yet.";
      return;
    }
    const qs = questionsFor(sem, code, section);
    const answered = qs.filter(x => typeof x.a === "string" && x.a.trim()).length;
    status.textContent = qs.length ? plural(qs.length) + ", " + answered + " with a handbook answer" : "No past term-final questions for this lesson.";
    qs.forEach((item, i) => {
      const li = document.createElement("li");
      li.className = "tf-item";
      const head = document.createElement("p");
      head.className = "tf-exam";
      head.textContent = "Q" + (i + 1) + (item.exam ? " · " + item.exam : "");
      const q = document.createElement("div");
      q.className = "tf-q";
      fillRich(q, item.q);
      li.append(head, q);
      typeset(q);
      const answer = document.createElement("div");
      answer.className = "tf-a";
      answer.hidden = true;
      answer.id = "tf-a-" + i;
      if (typeof item.a === "string" && item.a.trim()) fillRich(answer, item.a);
      else answer.textContent = "The handbook has no answer for this question yet.";
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "planner-button tf-reveal";
      btn.textContent = "Show answer";
      btn.setAttribute("aria-expanded", "false");
      btn.setAttribute("aria-controls", answer.id);
      btn.addEventListener("click", () => {
        answer.hidden = !answer.hidden;
        if (!answer.hidden) typeset(answer);
        btn.textContent = answer.hidden ? "Show answer" : "Hide answer";
        btn.setAttribute("aria-expanded", String(!answer.hidden));
      });
      li.append(btn, answer);
      list.appendChild(li);
    });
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
    fill(chapterSel, (course?.chapters || []).map(c => [String(c.index), c.label]), "Choose a chapter");
    const chapter = course?.chapters.find(c => String(c.index) === chapterSel.value);
    const lessonSel = $("tf-lesson");
    fill(lessonSel, (chapter?.lessons || []).map(l =>
      [l.section, (/^\d+\.\d+$/.test(l.section) && chapter.lessons.length > 1 ? l.section + " " : "") + l.title + " (" + l.count + ")"]), "Choose a lesson");
    if (chapter && chapter.lessons.length === 1) lessonSel.value = chapter.lessons[0].section;
    renderList();
  }

  function init() {
    if (!$("tf-course")) return;
    $("tf-term").addEventListener("change", () => { termChosen = true; render(); });
    for (const id of ["tf-course", "tf-chapter", "tf-lesson"]) $(id).addEventListener("change", render);
    document.addEventListener("planner:view", e => { if (e.detail === "practice") render(); });
    render();
  }

  window.TermFinals = { terms, tree, questionsFor, parts, render };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
