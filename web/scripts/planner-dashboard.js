/* Read-only dashboard for the active semester. Planner tools continue to own schedule state. */
(function () {
  "use strict";
  const $ = id => document.getElementById(id);
  const tools = window.PlannerTools;
  const el = (tag, className, text = "") => Object.assign(document.createElement(tag), { className, textContent: text });
  const fingerprints = new Map();
  const files = new Map();
  let current = null;
  let queued = false;

  function workItems(snapshot, pending, reports) {
    const items = new Map();
    const reportKeys = new Set(reports.map(report => report.course + "::sess::" + report.id));
    for (const event of pending) {
      if (event.type !== "assignment") continue;
      items.set(event.slotKey || event.id, { ...event, kind: reportKeys.has(event.slotKey) ? "Lab report" : "Assignment" });
    }
    for (const assignment of snapshot.assignments) {
      const key = assignment.course + "::asgn::" + assignment.id;
      if (assignment.done) items.delete(key);
      else if (!items.has(key)) items.set(key, { ...assignment, kind: "Assignment" });
    }
    for (const report of reports) {
      const key = report.course + "::sess::" + report.id;
      if (report.done) items.delete(key);
      else if (!items.has(key)) items.set(key, { ...report, kind: "Lab report" });
    }
    return [...items.values()].sort((a, b) =>
      (a.date || "9999").localeCompare(b.date || "9999") || (a.time || "99:99").localeCompare(b.time || "99:99"));
  }

  function courseProgress(snapshot, outline, statusOf) {
    const topics = new Map(outline.map(course => [course.code, course.topics]));
    const markCounts = new Map();
    for (const mark of snapshot.marks) markCounts.set(mark.course, (markCounts.get(mark.course) || 0) + 1);
    return snapshot.courses.map(course => {
      const list = topics.get(course.code) || [];
      const statuses = list.map(topic => statusOf(course.code, topic.section));
      return {
        code: course.code, name: course.name, topics: list.length, marks: markCounts.get(course.code) || 0,
        done: statuses.filter(status => status === "ready").length,
        review: statuses.filter(status => status === "review").length,
        grade: window.CGPA?.gradeOf(snapshot.sem, course.code) || "",
      };
    });
  }

  function openView(view) {
    if (window.PlannerNav) window.PlannerNav.open(view);
    else document.querySelector('nav [data-view="' + view + '"]')?.click();
    const heading = $("view-" + view)?.querySelector("h2");
    if (heading) {
      heading.tabIndex = -1;
      heading.focus({ preventScroll: true });
    }
  }

  function openCourse(code, hasTopics) {
    if (hasTopics) {
      openView("study");
      window.Learn?.showTab("sections");
      window.Study?.selectCourse(current.snapshot.sem, code);
      $("study-course")?.focus();
      return;
    }
    openView("assessments");
    const card = [...document.querySelectorAll(".course-assess-card")].find(node => node.dataset.course === code);
    if (card) {
      card.tabIndex = -1;
      card.focus();
      card.scrollIntoView({ block: "nearest" });
    }
  }

  function button(label, action, className = "planner-button") {
    const node = el("button", className, label);
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function list(id, rows, empty, make, signature = rows) {
    const stamp = JSON.stringify(signature);
    if (fingerprints.get(id) === stamp) return;
    fingerprints.set(id, stamp);
    const target = $(id);
    target.replaceChildren(...(rows.length ? rows.map(make) : [el("li", "dashboard-empty", empty)]));
  }

  function entry(title, detail, tag) {
    const li = el("li", "dashboard-entry");
    const labels = el("div", "dashboard-entry-copy");
    labels.append(el("strong", "", title));
    if (detail) labels.append(el("small", "", detail));
    li.append(labels);
    if (tag) li.append(el("span", "dashboard-tag", tag));
    return li;
  }

  function dateText(date, today) {
    return !date ? "No due date" : date === today ? "Today" : tools.dateLabel(date);
  }

  function counts(snapshot, exams, work) {
    const values = [
      [snapshot.courses.length, "Courses"],
      [snapshot.courses.reduce((sum, course) => sum + (window.CGPA?.credits(course) || 0), 0), "Credits on the term plan"],
      [exams.length, "Assessments in 14 days"],
      [work.length, "Pending assignments and reports"],
    ];
    const stamp = JSON.stringify(values);
    if (fingerprints.get("counts") === stamp) return;
    fingerprints.set("counts", stamp);
    $("ov-counts").replaceChildren(...values.map(([value, label]) => {
      const card = el("div", "count-box");
      card.append(el("div", "num", String(value)), el("div", "lbl", label));
      return card;
    }));
  }

  function renderSchedule(snapshot, today, pending) {
    const exams = pending.filter(event => ["ct", "lab", "exam"].includes(event.type) && event.date >= today && event.date <= tools.shiftDate(today, 14));
    const reports = snapshot.courses.flatMap(course => window.Sessional?.workFor(snapshot.sem, course.code) || [])
      .filter(item => item.kind === "report");
    const work = workItems(snapshot, pending, reports);
    counts(snapshot, exams, work);

    const classes = tools.occurrenceList(snapshot.routine, snapshot.sem, today);
    list("ov-today", classes, "No classes today.", item =>
      entry(item.course, [item.start + "–" + item.end, item.place].filter(Boolean).join(" · "), item.moved ? "Moved" : item.extra ? "Extra class" : ""));
    const kinds = { ct: "Class test", lab: "Lab assessment", exam: "Exam" };
    list("ov-upcoming", exams, "No tests or exams in the next two weeks.", event =>
      entry([event.course, event.title].filter(Boolean).join(" · "),
        [dateText(event.date, today), event.time, event.place].filter(Boolean).join(" · "), kinds[event.type]), [today, exams]);
    list("dashboard-work", work, "No pending assignments or lab reports.", item => {
      const overdue = item.date && item.date < today;
      const row = entry([item.course, item.title].filter(Boolean).join(" · "),
        [item.kind, dateText(item.date, today), item.time].filter(Boolean).join(" · "), overdue ? "Overdue" : "");
      if (overdue) row.classList.add("dashboard-overdue");
      return row;
    }, [today, work]);
  }

  function renderCourses(snapshot) {
    const courses = courseProgress(snapshot, window.BUET_STUDY?.[snapshot.sem] || [],
      (code, section) => window.Study?.statusOf(code, section));
    list("dashboard-courses", courses, "No courses available for this term.", course => {
      const li = el("li", "dashboard-course");
      const body = el("div", "dashboard-course-copy");
      const label = [course.code, course.name].filter(Boolean).join(" · ");
      const title = button(label, () => openCourse(course.code, course.topics > 0), "dashboard-link");
      body.append(title);
      const facts = [];
      if (course.topics) {
        facts.push(course.done + " of " + course.topics + " topics done");
        if (course.review) facts.push(course.review + " to review");
      } else facts.push("No study topics for this course");
      if (course.marks) facts.push(course.marks + (course.marks === 1 ? " mark logged" : " marks logged"));
      if (course.grade) facts.push("Grade " + course.grade);
      body.append(el("small", "", facts.join(" · ")));
      li.append(body);
      if (course.topics) {
        const progress = document.createElement("progress");
        progress.value = course.done;
        progress.max = course.topics;
        progress.setAttribute("aria-label", course.code + " topics done");
        li.append(progress);
      }
      return li;
    }, [snapshot.sem, courses]);
  }

  function renderRecent(snapshot) {
    const recent = [...files.values()].filter(file => file.sem === snapshot.sem).reverse().slice(0, 4);
    list("dashboard-files", recent, "PDFs opened in this session appear here.", file => {
      const li = el("li");
      li.append(button(file.title, async () => {
        const status = $("dashboard-file-status");
        status.textContent = "";
        try {
          const opened = await file.open();
          if (opened === false) status.textContent = "Could not reopen this PDF. Open it again from Study or Academics.";
        } catch {
          status.textContent = "Could not reopen this PDF. Open it again from Study or Academics.";
        }
      }, "dashboard-link"));
      return li;
    }, [snapshot.sem, recent.map(({ id, title }) => [id, title])]);
    const codes = new Set(snapshot.courses.map(course => course.code));
    const sessions = (window.LearnStore?.listSessions() || []).map(session => ({
      id: session.id, title: session.title, kind: session.kind, code: session.section?.course || session.folder,
    })).filter(session => codes.has(session.code)).slice(0, 4);
    list("dashboard-lessons", sessions, "Course-linked Study lessons appear here.", session => {
      const li = el("li", "dashboard-entry");
      li.append(button(session.title, () => {
        openView("study");
        window.Learn?.showTab("sessions");
        window.Learn?.open(session.id);
      }, "dashboard-link"), el("span", "dashboard-tag", session.kind === "practice" ? "Practice" : "Lesson"));
      return li;
    }, [snapshot.sem, sessions]);
    const notebooks = (window.Notebooks?.list(snapshot.sem) || []).slice(0, 4);
    list("dashboard-notebooks", notebooks, "Saved notebook pages appear here.", note => {
      const li = el("li", "dashboard-entry");
      li.append(button(note.title, () => window.Notebooks?.open(note.id), "dashboard-link"),
        el("span", "dashboard-tag", note.course || "General"));
      return li;
    }, [snapshot.sem, notebooks.map(note => [note.id, note.title, note.course])]);
  }

  function render(snapshot, today, pending) {
    if (!$("dashboard-semester")) return;
    current = { snapshot, today, pending };
    if (!$("view-overview").classList.contains("active")) return;
    $("dashboard-semester").textContent = window.BUET_CATALOG?.SEMESTERS[snapshot.sem]?.label || snapshot.sem;
    renderSchedule(snapshot, today, pending);
    renderCourses(snapshot);
    renderRecent(snapshot);
  }

  function recordFile(file) {
    if (!file.sem || !file.id) return;
    const key = file.sem + "|" + file.id;
    files.delete(key);
    files.set(key, file);
    if (files.size > 24) files.delete(files.keys().next().value);
    fingerprints.delete("dashboard-files");
    if (current && $("view-overview").classList.contains("active")) renderRecent(current.snapshot);
  }

  function init() {
    if (!$("dashboard-semester")) return;
    for (const action of document.querySelectorAll("[data-dashboard-go]")) {
      action.addEventListener("click", () => openView(action.dataset.dashboardGo));
    }
    document.addEventListener("planner:notebooks-changed", () => {
      if (current && $("view-overview").classList.contains("active")) renderRecent(current.snapshot);
    });
    document.addEventListener("planner:store-change", ({ detail }) => {
      if (!/^bsd_(?:planner_tools|study|learn_sessions|cgpa|sessional)_v1$/.test(detail?.key) || queued) return;
      queued = true;
      Promise.resolve().then(() => {
        queued = false;
        if (current) tools.renderToday(current.snapshot);
      });
    });
  }

  function removeFile(sem, id) {
    if (files.delete(sem + "|" + id) && current && $("view-overview").classList.contains("active")) {
      renderRecent(current.snapshot);
    }
  }

  window.PlannerDashboard = Object.freeze({ render, recordFile, removeFile, workItems, courseProgress });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
