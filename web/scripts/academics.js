/* Past question analytics for Academics. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const el = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
  function examStats(sem, course) {
    const years = new Map();
    const chapters = course.chapters.map(chapter => {
      let count = 0;
      for (const lesson of chapter.lessons) {
        for (const question of window.TermFinals.questionsFor(sem, course.code, lesson.section)) {
          const year = window.TermFinals.examYear(question) || "Unlabelled";
          years.set(year, (years.get(year) || 0) + 1);
          count++;
        }
      }
      return [chapter.label, count];
    });
    return { chapters, years: [...years].sort(([a], [b]) => b.localeCompare(a)) };
  }

  function countsTable(caption, label, rows) {
    const table = document.createElement("table");
    const head = table.createTHead().insertRow();
    const body = table.createTBody();
    table.createCaption().textContent = caption;
    for (const heading of [label, "Entries"]) {
      const cell = el("th", heading);
      cell.scope = "col";
      head.append(cell);
    }
    for (const [name, count] of rows) {
      const row = body.insertRow();
      const cell = el("th", name);
      cell.scope = "row";
      row.append(cell, el("td", String(count)));
    }
    return table;
  }

  function init() {
    if (!$("academics-heading")) return;
    const term = $("academics-term"), course = $("academics-course");
    const tableArea = $("academics-stats"), statsStatus = $("academics-stats-status");
    function renderStats(refreshCourses) {
      const courses = window.TermFinals.tree(term.value);
      if (refreshCourses) {
        course.replaceChildren(...courses.map(item => new Option(
          item.title ? item.code + " · " + item.title : item.code, item.code
        )));
        course.disabled = !courses.length;
      }
      tableArea.replaceChildren();
      const selected = courses.find(item => item.code === course.value);
      if (!selected) {
        statsStatus.textContent = "No past questions are indexed for this term.";
        return;
      }
      const { chapters, years } = examStats(term.value, selected);
      const total = chapters.reduce((sum, [, count]) => sum + count, 0);
      statsStatus.textContent = total + " question entries in the archive. One exam question may have several parts.";
      if (!total) return;
      tableArea.append(countsTable("By chapter", "Chapter", chapters), countsTable("By exam year", "Exam year", years));
    }

    const catalog = window.BUET_CATALOG;
    for (const id of catalog.SEM_ORDER) term.add(new Option(catalog.SEMESTERS[id].label, id));
    term.value = catalog.active();
    renderStats(true);
    term.addEventListener("change", () => renderStats(true));
    course.addEventListener("change", () => renderStats(false));
    $("semester-select").addEventListener("change", () => {
      term.value = catalog.active();
      renderStats(true);
    });

    for (const button of document.querySelectorAll("[data-academics-link]")) {
      button.addEventListener("click", () => {
        const view = button.dataset.academicsLink;
        if (window.PlannerNav) window.PlannerNav.open(view);
        else document.querySelector('nav [data-view="' + view + '"]')?.click();
        const heading = $("view-" + view).querySelector("h2");
        heading.tabIndex = -1;
        heading.focus();
      });
    }

  }

  window.Academics = Object.freeze({ examStats });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
