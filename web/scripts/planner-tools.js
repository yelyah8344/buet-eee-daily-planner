(function () {
  "use strict";

  const storageKey = "bsd_planner_tools_v1";
  const defaults = { classes: false, tests: false, assignments: false, tuitions: false };
  const byId = id => document.getElementById(id);
  const isRecord = value => value && typeof value === "object" && !Array.isArray(value);
  const records = value => Array.isArray(value) ? value.filter(isRecord) : [];
  const dateAt = (date, time = "12:00") => new Date(date + "T" + time).getTime();

  function dateString(date) {
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return date.getFullYear() + "-" + month + "-" + day;
  }

  function shiftDate(date, days) {
    const shifted = new Date(dateAt(date));
    shifted.setDate(shifted.getDate() + days);
    return dateString(shifted);
  }

  function weekStart(date) {
    return shiftDate(date, -((new Date(dateAt(date)).getDay() + 1) % 7));
  }

  function dateLabel(date) {
    return new Date(dateAt(date)).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  }

  function validDate(value) {
    return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateString(new Date(dateAt(value))) === value;
  }

  function validTime(value) {
    return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
  }

  function normalize(raw) {
    const data = isRecord(raw) ? raw : {};
    return {
      changes: records(data.changes).filter(x => typeof x.sem === "string" && typeof x.id === "string" &&
        validDate(x.originalDate) && (x.cancelled === true || (validDate(x.date) && validTime(x.start) &&
        validTime(x.end) && x.start < x.end && typeof x.place === "string"))),
      // Keep saved plans in older backups and in account sync.
      plans: records(data.plans).filter(x => typeof x.sem === "string" && typeof x.event === "string" &&
        typeof x.course === "string" && Array.isArray(x.files) && x.files.length > 0 &&
        x.files.every(file => typeof file === "string") && Number.isInteger(x.days) && x.days >= 1 &&
        x.days <= 14 && Number.isInteger(x.minutes) && x.minutes >= 10 && x.minutes <= 120 &&
        Array.isArray(x.done)).map(x => ({ ...x, done: x.done.filter(i => Number.isInteger(i) && i >= 0 && i < x.days) })),
      grades: records(data.grades).filter(x => typeof x.sem === "string" && typeof x.course === "string" &&
        Number.isInteger(x.bestCt) && x.bestCt >= 0 && x.bestCt <= 4)
        .map(({ ctPoints, ...x }) => x),
      reminders: Object.fromEntries(Object.keys(defaults).map(key => [key, data.reminders?.[key] === true]))
    };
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
      const status = byId("status");
      if (status) status.textContent = "Could not save planner changes.";
      return false;
    }
  }

  function upsert(field, match, entry) {
    const list = state[field].filter(item => !match(item));
    return put({ ...state, [field]: entry ? [...list, entry] : list });
  }

  function occurrenceList(routine, sem, date, allChanges = state.changes) {
    const day = new Date(dateAt(date)).getDay();
    const changes = allChanges.filter(x => x.sem === sem);
    const entries = routine.filter(item => item.date ? item.date === date : item.day === day)
      .filter(item => !changes.some(x => x.id === item.id && x.originalDate === date))
      .map(item => ({ ...item, originalDate: date, date }));
    for (const change of changes) {
      if (change.cancelled || change.date !== date) continue;
      const base = routine.find(item => item.id === change.id);
      if (base) entries.push({ ...base, ...change, day, moved: true });
    }
    return entries.sort((a, b) => a.start.localeCompare(b.start));
  }

  function saveOccurrence(sem, id, date, fields) {
    return upsert("changes", x => x.sem === sem && x.id === id && x.originalDate === date,
      fields && { ...fields, sem, id, originalDate: date });
  }

  function discardOccurrences(sem, ids) {
    if (state.changes.some(x => x.sem === sem && ids.includes(x.id))) {
      put({ ...state, changes: state.changes.filter(x => x.sem !== sem || !ids.includes(x.id)) });
    }
  }

  function setOptions(select, options, placeholder) {
    const previous = select.value;
    const entries = options.map(([value, label]) => new Option(label, value));
    if (placeholder) entries.unshift(new Option(placeholder, ""));
    select.replaceChildren(...entries);
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  function action(label, handler) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "planner-button";
    button.textContent = label;
    button.addEventListener("click", handler);
    return button;
  }

  function item(label, ...controls) {
    const li = document.createElement("li");
    const text = document.createElement("span");
    text.textContent = label;
    li.append(text, ...controls);
    return li;
  }

  const eventKey = event => event.slotKey || event.id;
  const byDate = (a, b) => (a.date + (a.time || "23:59")).localeCompare(b.date + (b.time || "23:59"));

  function pendingEvents(snapshot) {
    const done = new Set(snapshot.assignments.filter(a => a.done).map(a => a.course + "::asgn::" + a.id));
    for (const key of window.Sessional?.doneKeys(snapshot.sem) || []) done.add(key);
    return snapshot.events.filter(e => validDate(e.date) && !done.has(e.slotKey)).sort(byDate);
  }

  function nextClass(snapshot, now) {
    const today = dateString(now);
    for (let i = 0; i < 15; i++) {
      const date = shiftDate(today, i);
      const entry = occurrenceList(snapshot.routine, snapshot.sem, date).find(x => dateAt(date, x.start) >= now);
      if (entry) return entry;
    }
    return null;
  }

  function assistantContext(snapshot) {
    const now = new Date();
    const today = dateString(now);
    const through = shiftDate(today, 13);
    const short = value => String(value || "").slice(0, 100);
    const classRecord = entry => ({
      course: short(entry.course), date: entry.date, start: entry.start, end: entry.end,
      room: short(entry.place), moved: !!entry.moved, extra: !!entry.extra
    });
    const next = nextClass(snapshot, now);
    const classes = [];
    for (let offset = 0; offset < 14; offset++) {
      const date = shiftDate(today, offset);
      for (const entry of occurrenceList(snapshot.routine, snapshot.sem, date)) classes.push(classRecord(entry));
    }
    const deadlines = pendingEvents(snapshot).filter(event => event.date <= through &&
      (event.date >= today || event.type === "assignment")).map(event => ({
        course: short(event.course), title: short(event.title), kind: event.type,
        date: event.date, time: event.time, room: short(event.place)
      }));
    return {
      semester: snapshot.sem, today, localTime: now.toTimeString().slice(0, 5), through,
      nextClass: next ? classRecord(next) : null,
      classes: classes.slice(0, 55), classCount: classes.length,
      deadlines: deadlines.slice(0, 15), deadlineCount: deadlines.length
    };
  }

  function renderToday(snapshot) {
    const now = new Date();
    const today = dateString(now);
    const next = nextClass(snapshot, now);
    byId("today-date").textContent = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });
    byId("today-next").textContent = next ? next.course + " · " + (next.date === today ? "Today" : dateLabel(next.date)) +
      " at " + next.start + (next.place ? " · " + next.place : "") : "No upcoming classes";
    window.PlannerDashboard?.render(snapshot, today, pendingEvents(snapshot));
  }

  function renderChanges(snapshot, start) {
    const end = shiftDate(start, 6);
    const within = date => date >= start && date <= end;
    const list = byId("routine-changes");
    const changes = state.changes.filter(x => x.sem === snapshot.sem && (within(x.originalDate) || within(x.date)))
      .sort((a, b) => a.originalDate.localeCompare(b.originalDate));
    list.replaceChildren();
    for (const change of changes) {
      const base = snapshot.routine.find(x => x.id === change.id);
      if (!base) continue;
      const label = base.course + " · " + dateLabel(change.originalDate) + " " + base.start +
        (change.cancelled ? " cancelled" : " → " + dateLabel(change.date) + " " + change.start +
          (change.place ? " · " + change.place : ""));
      list.append(item(label, action("Restore original", () => {
        if (saveOccurrence(snapshot.sem, base.id, change.originalDate, null)) {
          document.dispatchEvent(new Event("planner:routine-changed"));
        }
      })));
    }
    byId("routine-changes-wrap").hidden = !list.children.length;
  }

  function fillGradeInputs(snapshot) {
    const course = byId("grade-course").value;
    const config = state.grades.find(x => x.sem === snapshot.sem && x.course === course);
    const slots = snapshot.courses.find(c => c.code === course);
    byId("grade-best").value = config?.bestCt || 0;
    byId("grade-settings").hidden = !slots?.ctCount;
  }

  function courseMarkSummary(course, marks, bestCt) {
    const valid = marks.filter(mark => Number.isFinite(mark.earned) && Number.isFinite(mark.total) &&
      mark.total > 0 && mark.earned >= 0 && mark.earned <= mark.total);
    const slotNumbers = (type, count) => Array.from({ length: count }, (_, index) =>
      course.code + "::" + type + "::" + (index + 1));
    const ctKeys = slotNumbers("ct", course.ctCount);
    const labKeys = slotNumbers("lab", course.labCount);
    const bySlot = new Map(valid.filter(mark => mark.slotKey).map(mark => [mark.slotKey, mark]));
    const cts = ctKeys.map(key => bySlot.get(key)).filter(Boolean);
    const nonCts = valid.filter(mark => !ctKeys.includes(mark.slotKey));
    const count = bestCt || course.ctCount;
    const counted = cts.sort((a, b) => b.earned / b.total - a.earned / a.total).slice(0, count);
    const sum = (entries, key) => entries.reduce((total, mark) => total + mark[key], 0);
    const possible = sum(counted, "total");
    return {
      earned: sum(valid, "earned"),
      total: sum(valid, "total"),
      ungradedCt: course.ctCount - cts.length,
      ungradedLab: labKeys.filter(key => !bySlot.has(key)).length,
      countedCt: counted.length,
      adjustedEarned: sum(nonCts, "earned") + sum(counted, "earned"),
      adjustedTotal: sum(nonCts, "total") + possible
    };
  }

  // BUET letter cut-offs (percent) used as CT pace presets. Term finals are never shown,
  // so this only says what CT average keeps a course on pace for a grade.
  const ctLevels = [["A+", 80], ["A", 75], ["A-", 70], ["B+", 65], ["B", 60], ["B-", 55], ["C+", 50], ["C", 45], ["D", 40]];

  // Score each remaining CT needs (same fraction on each) for the best-N CT average to reach target.
  // scores: fractions 0..1 of graded CTs; target: percent. Average is over the N counted CTs.
  function ctTargetPlan(scores, ctCount, bestCt, target, remainingTotal) {
    const n = Math.min(bestCt || ctCount, ctCount);
    const remaining = Math.max(ctCount - scores.length, 0);
    if (!n || !(target > 0 && target <= 100)) return null;
    const avg = p => {
      const all = [...scores, ...Array(remaining).fill(p)].sort((a, b) => b - a).slice(0, n);
      return all.reduce((t, x) => t + x, 0) / n * 100;
    };
    const total = remainingTotal > 0 ? remainingTotal : 20;
    const base = { target, counted: n, remaining, total, current: scores.length ? avg(0) : null };
    const eps = 1e-9;
    if (avg(0) >= target - eps) return { ...base, status: "secured", needPct: 0, needMarks: 0 };
    if (!remaining) return { ...base, status: "missed", best: avg(0) };
    if (avg(1) < target - eps) return { ...base, status: "out-of-reach", best: avg(1) };
    let lo = 0, hi = 1;
    for (let i = 0; i < 50; i++) { const mid = (lo + hi) / 2; if (avg(mid) >= target - eps) hi = mid; else lo = mid; }
    const needMarks = Math.min(Math.ceil(hi * total * 2 - eps) / 2, total);
    return { ...base, status: "needed", needPct: hi * 100, needMarks };
  }

  function ctTargetText(plan, fmt) {
    if (!plan) return "";
    const counted = "best " + plan.counted + " CT average of " + fmt(plan.target) + "%";
    if (plan.status === "secured") return plan.remaining
      ? "Already on pace: the " + counted + " holds even with 0 on the remaining CTs."
      : "Reached: your " + counted + " is in.";
    if (plan.status === "missed") return "All CTs are graded; your best " + plan.counted + " average is " + fmt(plan.best) + "%.";
    if (plan.status === "out-of-reach") return "Out of reach: full marks on the remaining CTs gives " + fmt(plan.best) + "%.";
    return "Need " + fmt(plan.needMarks) + " / " + fmt(plan.total) + " (" + fmt(Math.ceil(plan.needPct)) + "%) on each of the " +
      plan.remaining + " remaining CT" + (plan.remaining === 1 ? "" : "s") + " for a " + counted + ".";
  }

  function renderCtTarget(snapshot, course, marks, grade) {
    const box = byId("ct-target");
    if (!box) return;
    box.hidden = !course?.ctCount;
    if (box.hidden) return;
    const ctKeys = Array.from({ length: course.ctCount }, (_, i) => course.code + "::ct::" + (i + 1));
    const cts = marks.filter(m => ctKeys.includes(m.slotKey) && Number.isFinite(m.earned) && m.total > 0 &&
      m.earned >= 0 && m.earned <= m.total);
    const seen = new Map(cts.map(m => [m.slotKey, m]));
    const graded = [...seen.values()];
    const target = Number.isFinite(grade?.ctTarget) && grade.ctTarget > 0 && grade.ctTarget <= 100 ? grade.ctTarget : 80;
    const select = byId("ct-target-level");
    setOptions(select, ctLevels.map(([letter, pct]) => [String(pct), letter + " pace · " + pct + "%"]));
    if (!ctLevels.some(([, pct]) => pct === target)) {
      select.append(new Option("Custom · " + target + "%", String(target)));
    }
    select.value = String(target);
    const plan = ctTargetPlan(graded.map(m => m.earned / m.total), course.ctCount, grade?.bestCt, target,
      graded.length ? graded[graded.length - 1].total : 20);
    const fmt = n => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
    const out = byId("ct-target-result");
    out.dataset.status = plan?.status || "";
    out.textContent = ctTargetText(plan, fmt);
  }

  function renderGrades(snapshot) {
    setOptions(byId("grade-course"), snapshot.courses.map(c => [c.code, c.code + " · " + c.name]));
    const course = snapshot.courses.find(c => c.code === byId("grade-course").value);
    if (!course) return;
    const grade = state.grades.find(x => x.sem === snapshot.sem && x.course === course.code);
    const marks = snapshot.marks.filter(x => x.course === course.code);
    const result = courseMarkSummary(course, marks, grade?.bestCt);
    const fmt = n => n.toLocaleString(undefined, { maximumFractionDigits: 2 });
    const quantity = (count, singular, plural) => count + " " + (count === 1 ? singular : plural);
    const list = byId("grade-summary");
    const rows = [
      item("Recorded total · " + fmt(result.earned) + " / " + fmt(result.total)),
      item(quantity(result.ungradedCt, "ungraded class test", "ungraded class tests") + " · " +
           quantity(result.ungradedLab, "ungraded lab test", "ungraded lab tests"))
    ];
    if (grade?.bestCt) rows.push(item(
      "Adjusted recorded total · " + fmt(result.adjustedEarned) + " / " + fmt(result.adjustedTotal) +
      " · " + quantity(result.countedCt, "CT counted", "CTs counted")));
    for (const mark of marks) rows.push(item(mark.title + " · " + fmt(mark.earned) + " / " + fmt(mark.total)));
    list.replaceChildren(...rows);
    renderCtTarget(snapshot, course, marks, grade);
  }

  let delivered = {};
  const pending = new Set();
  const sentKey = "bsd_planner_reminders_sent_v1";
  try { delivered = JSON.parse(BSDStore.getItem(sentKey)) || {}; }
  catch { /* Start a new delivery log if the local entry is unreadable. */ }

  async function sendReminder(body) {
    const invoke = window.__TAURI__?.core?.invoke;
    if (!invoke) throw new Error("Windows notifications require the installed app.");
    await invoke("show_planner_reminder", { body: body.slice(0, 300) });
  }

  function dueReminders(snapshot, tuitions, now) {
    const today = dateString(now);
    const dates = [today, shiftDate(today, 1)];
    const reminders = [];
    const add = (id, when, until, text) => {
      if (now >= when && now <= until) reminders.push({ id, text });
    };
    if (state.reminders.classes) {
      for (const date of dates) {
        for (const entry of occurrenceList(snapshot.routine, snapshot.sem, date)) {
          const start = dateAt(date, entry.start);
          add("class:" + JSON.stringify([snapshot.sem, entry.id, entry.originalDate, date, entry.start, entry.place]),
            start - 15 * 60_000, start + 5 * 60_000,
            (entry.moved ? "Class changed · " : "Class starting · ") + entry.course + " at " + entry.start +
            (entry.place ? " in " + entry.place : ""));
        }
        for (const change of state.changes.filter(x => x.sem === snapshot.sem && x.originalDate === date)) {
          const base = snapshot.routine.find(x => x.id === change.id);
          if (!base || (!change.cancelled && change.date === date)) continue;
          const start = dateAt(date, base.start);
          add("change:" + JSON.stringify([snapshot.sem, change.id, date, change.cancelled, change.date, change.start, change.place]),
            start - 15 * 60_000, start + 5 * 60_000,
            change.cancelled ? base.course + " at " + base.start + " has been cancelled." :
              base.course + " moved to " + dateLabel(change.date) + " at " + change.start +
              (change.place ? " in " + change.place : ""));
        }
      }
    }
    for (const event of pendingEvents(snapshot)) {
      const assignment = event.type === "assignment";
      if (assignment ? !state.reminders.assignments : !state.reminders.tests || !["ct", "lab", "exam"].includes(event.type)) continue;
      const start = dateAt(event.date, validTime(event.time) ? event.time : "09:00");
      const until = dateAt(event.date, "23:59");
      add("event:" + JSON.stringify([snapshot.sem, eventKey(event), event.date, event.time, event.place]),
        assignment || !event.time ? start : start - 60 * 60_000,
        assignment || !event.time ? until : start + 5 * 60_000,
        event.course + " · " + event.title + (event.time ? " at " + event.time : " today") +
        (event.place ? " in " + event.place : ""));
    }
    if (state.reminders.tuitions) {
      for (const tuition of tuitions) {
        if (tuition.currentDates?.length >= tuition.cycleDays) {
          reminders.push({ id: "tuition:" + JSON.stringify([tuition.id, tuition.history?.length ?? 0]),
            text: tuition.name + " · tuition payment due" });
        }
      }
    }
    return reminders;
  }

  function checkReminders(snapshot) {
    const now = new Date();
    for (const reminder of dueReminders(snapshot, window.TUITIONS?.getAll() || [], now)) {
      if (Object.hasOwn(delivered, reminder.id) || pending.has(reminder.id)) continue;
      pending.add(reminder.id);
      sendReminder(reminder.text).then(() => {
        delivered[reminder.id] = Date.now();
        const cutoff = Date.now() - 45 * 86_400_000;
        for (const [id, sent] of Object.entries(delivered)) {
          if (!id.startsWith("tuition:") && sent < cutoff) delete delivered[id];
        }
        try { BSDStore.setItem(sentKey, JSON.stringify(delivered)); }
        catch { /* Deduplicate in memory if desktop storage is full. */ }
      }).catch(error => {
        byId("reminder-feedback").textContent = window.PLANNER_WEB ? String(error?.message || error) : "Windows could not show a reminder.";
      }).finally(() => pending.delete(reminder.id));
    }
  }

  function refreshSettings() {
    for (const field of Object.keys(defaults)) byId("reminders-" + field).checked = state.reminders[field];
  }

  function init(getSnapshot) {
    refreshSettings();
    byId("grade-course").addEventListener("change", () => {
      const snapshot = getSnapshot();
      fillGradeInputs(snapshot);
      renderGrades(snapshot);
    });
    byId("grade-settings").addEventListener("submit", event => {
      event.preventDefault();
      const snapshot = getSnapshot();
      const course = byId("grade-course").value;
      const bestCt = +byId("grade-best").value;
      const current = state.grades.find(x => x.sem === snapshot.sem && x.course === course);
      if (upsert("grades", x => x.sem === snapshot.sem && x.course === course, { ...current, sem: snapshot.sem, course, bestCt })) {
        renderGrades(snapshot);
      }
    });
    byId("ct-target-level").addEventListener("change", () => {
      const snapshot = getSnapshot();
      const course = byId("grade-course").value;
      const current = state.grades.find(x => x.sem === snapshot.sem && x.course === course);
      const ctTarget = +byId("ct-target-level").value;
      if (upsert("grades", x => x.sem === snapshot.sem && x.course === course,
        { bestCt: 0, ...current, sem: snapshot.sem, course, ctTarget })) renderGrades(snapshot);
    });
    for (const field of Object.keys(defaults)) {
      const box = byId("reminders-" + field);
      box.addEventListener("change", () => {
        if (put({ ...state, reminders: { ...state.reminders, [field]: box.checked } })) checkReminders(getSnapshot());
        else refreshSettings();
      });
    }
    byId("reminder-test").addEventListener("click", async () => {
      const feedback = byId("reminder-feedback");
      try {
        await sendReminder(window.PLANNER_WEB ? "Browser reminders are ready." : "Windows reminders are ready.");
        feedback.textContent = "Test notification sent.";
      } catch (error) {
        feedback.textContent = window.PLANNER_WEB ? String(error?.message || error) : "Windows could not show a test notification.";
      }
    });
    const tick = () => {
      const snapshot = getSnapshot();
      renderToday(snapshot);
      checkReminders(snapshot);
    };
    window.addEventListener("focus", tick);
    setInterval(tick, 30_000);
  }

  window.PlannerTools = {
    dateString, validDate, shiftDate, weekStart, dateLabel, occurrenceList, saveOccurrence, discardOccurrences,
    assistantContext, renderToday, renderChanges, renderGrades, fillGradeInputs, ctTargetPlan, ctTargetText, init, checkReminders,
    getBackup: () => state,
    assistantChangesStorage: storageKey,
    adoptAssistantChanges: changes => { state = { ...state, changes }; },
    restoreBackup: data => {
      if (put(normalize(data))) refreshSettings();
    },
  };
})();
