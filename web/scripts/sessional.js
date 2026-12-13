(function () {
  "use strict";

  // Sessional (lab) work and class attendance, kept for every semester in one key.
  // Shapes: context/data-model.md. Rules and their sources: context/sessional.md.
  const storageKey = "bsd_sessional_v1";
  const KINDS = { report: "Report", quiz: "Lab quiz", viva: "Viva", project: "Project" };
  const STATUSES = { present: "Present", late: "Late", absent: "Absent", excused: "Excused" };

  // Confirmed by the BUET EEE UG OBE curriculum (2023): theory courses give 10% to class
  // participation, and attendance is recorded every class. Some courses let up to 3 classes
  // missed for a valid reason (with an email to the teacher) be considered.
  // GUESS (not in the curriculum; from other BUET department rule pages): 60% minimum
  // attendance and the 10-mark band table below. Late counts as attended (guess).
  const RULES = {
    minPct: 60,
    excusedLimit: 3,
    bands: [[90, 10], [85, 9], [80, 8], [75, 7], [70, 6], [65, 5], [60, 4]],
    guessed: ["minPct", "bands", "late"]
  };

  // Distribution of marks per sessional course, from the 2023 curriculum.
  const WEIGHTS = {
    "CSE 110": "Hands-on participation 10% · Lab and home assignments 60% · Quiz 30%",
    "CE 106": "Attendance 10% · Assignment 30% · Class assessment 20% · Quiz 40%",
    "PHY 102": "Class participation 10% · Continuous assessment 70% · Quiz 20%",
    "CHEM 114": "Attendance and class performance 20 · Report 30 · Quiz 40 · Viva 20 · Final 40 (of 150)",
    "EEE 202": "Hardware 50% and simulation 50%; each covers attendance, reports, performance (weights set by instructor)",
    "HUM 272": "Class participation 10% · Continuous assessment 20% · Final 70%",
    "ME 268": "Class participation 10% · Continuous assessment 50% · Final 40%",
    "EEE 304": "Class participation 10% · Reports and performance 10% · Lab test/viva/quiz 30% · Final project 50%",
    "EEE 306": "Class performance 10% · Lab reports 10% · Lab test/viva/quiz 30% · Final project 50%",
    "EEE 310": "Class participation 10% · Lab reports 10% · Lab test/viva/quiz 30% · Final project 50%",
    "EEE 312": "Class participation 10% · Reports and performance 10% · Lab test/viva/quiz 40% · Final project 40%",
    "EEE 316": "Class participation 5% · Lab reports 10% · Sessional performance 15% · Final quiz 25% · Final project 45%",
    "EEE 414": "Class participation 10% · Assignment 20% · Design project 50% · Quiz 20%",
    "EEE 416": "Class participation 10% · Lab reports 10% · Lab test/viva/quiz 30% · Final project 50%"
  };
  const THEORY_WEIGHTS = "Class participation 10% · Continuous assessment (CTs) 20% · Final exam 70%";

  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const records = value => Array.isArray(value) ? value.filter(isRecord) : [];
  const text = value => typeof value === "string" && value.trim() !== "";
  const validDate = value => window.PlannerTools.validDate(value);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  const optionalNumber = value => value === null || (Number.isFinite(value) && value >= 0);

  function validScore(x) {
    if (x.earned === null && x.total === null) return true;
    return optionalNumber(x.earned) && Number.isFinite(x.total) && x.total > 0 &&
      (x.earned === null || x.earned <= x.total);
  }

  function normalize(raw) {
    const data = isRecord(raw) ? raw : {};
    const seen = new Set();
    const attendance = records(data.attendance).filter(x => text(x.id) && text(x.sem) && text(x.course) &&
      validDate(x.date) && Object.hasOwn(STATUSES, x.status)).filter(x => {
      const key = x.sem + "|" + x.course + "|" + x.date;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).map(x => ({ id: x.id, sem: x.sem, course: x.course, date: x.date, status: x.status }));
    const work = records(data.work).map(x => ({
      id: x.id, sem: x.sem, course: x.course, kind: x.kind, title: x.title, date: x.date || "",
      done: x.done === true, earned: x.earned ?? null, total: x.total ?? null
    })).filter(x => text(x.id) && text(x.sem) && text(x.course) && Object.hasOwn(KINDS, x.kind) &&
      text(x.title) && (x.date === "" || validDate(x.date)) && validScore(x));
    return { attendance, work };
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
      if (status) status.textContent = "Could not save sessional changes.";
      return false;
    }
  }

  const byDate = (a, b) => a.date.localeCompare(b.date);
  const attendanceFor = (sem, course) =>
    state.attendance.filter(x => x.sem === sem && x.course === course).sort(byDate);
  const workFor = (sem, course) => state.work.filter(x => x.sem === sem && x.course === course);
  const workKey = item => item.course + "::sess::" + item.id;

  // status null removes the record for that date.
  function setAttendance(sem, course, date, status) {
    if (!text(sem) || !text(course) || !validDate(date)) return false;
    if (status !== null && !Object.hasOwn(STATUSES, status)) return false;
    const rest = state.attendance.filter(x => !(x.sem === sem && x.course === course && x.date === date));
    const old = state.attendance.find(x => x.sem === sem && x.course === course && x.date === date);
    const next = status === null ? rest : [...rest, { id: old?.id || uid(), sem, course, date, status }];
    return put({ ...state, attendance: next });
  }

  function bandMarks(pct) {
    const band = RULES.bands.find(([floor]) => pct >= floor);
    return band ? band[1] : 0;
  }

  // Excused classes beyond the limit count as absences; excused ones within it leave the
  // count of held classes.
  function attendanceSummary(sem, course) {
    const list = attendanceFor(sem, course);
    const count = status => list.filter(x => x.status === status).length;
    const attended = count("present") + count("late");
    const excusedAll = count("excused");
    const excused = Math.min(excusedAll, RULES.excusedLimit);
    const absent = count("absent") + excusedAll - excused;
    const held = attended + absent;
    if (!held) return { recorded: list.length, held, attended, absent, excused, pct: null, marks: null, level: "none", canMiss: null };
    const pct = attended * 100 / held;
    const canMiss = Math.max(0, Math.floor(attended * 100 / RULES.minPct - held));
    const level = pct < RULES.minPct ? "risk" : pct < RULES.minPct + 15 ? "warn" : "ok";
    return { recorded: list.length, held, attended, absent, excused, pct, marks: bandMarks(pct), level, canMiss };
  }

  function addWork(fields) {
    const { sem, course, kind } = fields || {};
    if (!text(sem) || !text(course) || !Object.hasOwn(KINDS, kind)) return null;
    const date = fields.date || "";
    if (date && !validDate(date)) return null;
    const n = workFor(sem, course).filter(x => x.kind === kind).length + 1;
    const title = text(fields.title) ? fields.title.trim() : KINDS[kind] + " " + n;
    const item = { id: uid(), sem, course, kind, title, date, done: false, earned: null, total: null };
    return put({ ...state, work: [...state.work, item] }) ? item : null;
  }

  // Returns the updated item, or null when the fields are invalid (nothing is saved).
  function updateWork(id, fields) {
    const current = state.work.find(x => x.id === id);
    if (!current) return null;
    const next = { ...current, ...fields, id, sem: current.sem, course: current.course };
    if (typeof next.title === "string") next.title = next.title.trim() || current.title;
    next.done = next.done === true;
    if (!Object.hasOwn(KINDS, next.kind) || (next.date !== "" && !validDate(next.date)) || !validScore(next)) return null;
    return put({ ...state, work: state.work.map(x => x.id === id ? next : x) }) ? next : null;
  }

  function removeWork(id) {
    const item = state.work.find(x => x.id === id);
    if (!item || !put({ ...state, work: state.work.filter(x => x.id !== id) })) return null;
    return item;
  }

  function doneKeys(sem) {
    return new Set(state.work.filter(x => x.sem === sem && x.done).map(workKey));
  }

  function workSummary(sem, course) {
    const list = workFor(sem, course);
    const scored = list.filter(x => x.earned !== null);
    return {
      count: list.length,
      done: list.filter(x => x.done).length,
      earned: scored.reduce((sum, x) => sum + x.earned, 0),
      total: scored.reduce((sum, x) => sum + x.total, 0)
    };
  }

  // Event type for Today and reminders: reports behave like assignments (can go overdue).
  const eventType = kind => kind === "report" ? "assignment" : "lab";

  /* ── Rendering (inside a course card on the Assessments tab) ── */

  function node(tag, props, children) {
    const element = document.createElement(tag);
    Object.assign(element, props || {});
    for (const child of children || []) if (child) element.appendChild(child);
    return element;
  }

  function input(type, value, props) {
    return node("input", { type, value: value ?? "", ...props });
  }

  function attendanceText(sum) {
    if (sum.pct === null) return sum.recorded ? "Only excused classes so far" : "No classes marked yet";
    const pct = Math.round(sum.pct * 10) / 10;
    return sum.attended + "/" + sum.held + " attended (" + pct + "%) · est. " + sum.marks + "/10 participation" +
      (sum.level === "risk" ? " · below " + RULES.minPct + "%" : " · can miss " + sum.canMiss + " more") +
      (sum.excused ? " · " + sum.excused + " excused" : "");
  }

  // hooks: {sem, course:{code}, sessional:bool, today, syncEvent, syncMark, refresh, setStatus}
  function renderCourse(card, hooks) {
    const { sem, course } = hooks;
    const wrap = node("div", { className: "assess-asgn-wrap sess-wrap" });

    // Attendance (every course)
    wrap.appendChild(node("div", { className: "assess-asgn-heading", textContent: "Attendance" }));
    const sum = attendanceSummary(sem, course.code);
    const line = node("div", { className: "sess-att-summary sess-" + sum.level, textContent: attendanceText(sum) });
    line.title = "Estimate only. 60% minimum and the 10-mark bands are guesses; check your course outline.";
    wrap.appendChild(line);
    const day = input("date", hooks.today, { title: "Class date" });
    const buttons = Object.keys(STATUSES).map(status => {
      const button = node("button", { type: "button", className: "sess-att-btn", textContent: STATUSES[status] });
      button.addEventListener("click", () => {
        if (setAttendance(sem, course.code, day.value, status)) {
          hooks.setStatus(course.code + " " + day.value + ": " + STATUSES[status].toLowerCase() + ".");
          hooks.refresh();
        } else hooks.setStatus("Pick a valid class date first.");
      });
      return button;
    });
    wrap.appendChild(node("div", { className: "sess-att-row" }, [day, ...buttons]));

    const history = attendanceFor(sem, course.code);
    if (history.length) {
      const details = node("details", { className: "sess-history" });
      details.appendChild(node("summary", { textContent: "Marked classes (" + history.length + ")" }));
      for (const entry of history.slice().reverse()) {
        const remove = node("button", { type: "button", className: "assess-asgn-del", textContent: "×", title: "Remove" });
        remove.addEventListener("click", () => {
          if (setAttendance(sem, course.code, entry.date, null)) hooks.refresh();
        });
        details.appendChild(node("div", { className: "sess-history-row" }, [
          node("span", { textContent: entry.date + " · " + STATUSES[entry.status] }), remove]));
      }
      wrap.appendChild(details);
    }

    // Lab work (sessional courses only)
    if (hooks.sessional) {
      const heading = node("div", { className: "assess-asgn-heading", textContent: "Lab work" });
      wrap.appendChild(heading);
      const weights = WEIGHTS[course.code];
      wrap.appendChild(node("div", { className: "scan-hint",
        textContent: weights ? "Curriculum 2023: " + weights : "Curriculum 2023: marks distribution set by the course instructor." }));
      for (const item of workFor(sem, course.code)) wrap.appendChild(workRow(item, hooks));
      const kind = node("select", { title: "Kind" }, Object.keys(KINDS).map(k => new Option(KINDS[k], k)));
      const title = input("text", "", { placeholder: "Title (optional)" });
      const due = input("date", "", { title: "Due or held on" });
      const add = node("button", { type: "button", textContent: "+ Lab work" });
      add.addEventListener("click", () => {
        const item = addWork({ sem, course: course.code, kind: kind.value, title: title.value, date: due.value });
        if (!item) { hooks.setStatus("Could not add lab work; check the date."); return; }
        if (item.date) hooks.syncEvent(workKey(item), course.code, eventType(item.kind), item.title, item.date, "", "");
        hooks.setStatus("Added " + item.title + " for " + course.code + ".");
        hooks.refresh();
      });
      wrap.appendChild(node("div", { className: "assess-asgn-add sess-add" }, [kind, title, due, add]));
    } else {
      wrap.appendChild(node("div", { className: "scan-hint", textContent: "Curriculum 2023: " + THEORY_WEIGHTS + ". Only CT marks are shared, if the teacher chooses; the final exam shows up only in the grade after the semester." }));
    }
    card.appendChild(wrap);
  }

  function workRow(item, hooks) {
    const key = workKey(item);
    const row = node("div", { className: "sess-work-row" + (item.done ? " is-done" : "") });
    const done = input("checkbox", "", { checked: item.done, title: "Mark done" });
    const label = node("span", { className: "sess-kind", textContent: KINDS[item.kind] });
    const title = input("text", item.title);
    const date = input("date", item.date);
    const earned = input("number", item.earned ?? "", { step: "any", min: "0", placeholder: "Score" });
    const total = input("number", item.total ?? "", { step: "any", min: "0.01", placeholder: "10" });
    const remove = node("button", { type: "button", className: "assess-asgn-del", textContent: "×", title: "Remove" });

    function saveMeta() {
      const next = updateWork(item.id, { title: title.value, date: date.value, done: done.checked });
      if (!next) { hooks.setStatus("Invalid date."); return; }
      Object.assign(item, next);
      row.classList.toggle("is-done", next.done);
      hooks.syncEvent(key, item.course, eventType(next.kind), next.title, next.date, "", "");
    }
    function saveScore() {
      if (earned.value !== "" && total.value === "") total.value = "10";
      const e = earned.value === "" ? null : Number(earned.value);
      const t = earned.value === "" ? null : Number(total.value);
      if (!updateWork(item.id, { earned: e, total: t })) {
        hooks.setStatus("Invalid mark: score must be between 0 and total.");
        return;
      }
      hooks.syncMark(key, item.course, item.title, earned.value, total.value, item.date);
    }
    done.addEventListener("change", saveMeta);
    title.addEventListener("change", saveMeta);
    date.addEventListener("change", saveMeta);
    earned.addEventListener("change", saveScore);
    total.addEventListener("change", saveScore);
    remove.addEventListener("click", () => {
      if (!removeWork(item.id)) return;
      hooks.syncEvent(key, item.course, eventType(item.kind), item.title, "", "", "");
      hooks.syncMark(key, item.course, item.title, "", "", "");
      hooks.refresh();
    });
    const scores = node("div", { className: "assess-marks-pair" }, [earned, node("span", { textContent: "/" }), total]);
    row.append(node("div", { className: "sess-work-head" }, [done, label, title, remove]),
      node("div", { className: "sess-work-detail" }, [date, scores]));
    return row;
  }

  window.Sessional = {
    KINDS, STATUSES, RULES, WEIGHTS, storageKey,
    attendanceFor, setAttendance, attendanceSummary, bandMarks,
    workFor, addWork, updateWork, removeWork, workSummary, workKey, doneKeys, eventType,
    renderCourse,
    getBackup: () => state,
    restoreBackup: data => put(normalize(data))
  };
})();
