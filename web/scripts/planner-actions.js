(function () {
  "use strict";

  function fail(message) { throw new Error(message); }
  const matchText = text => String(text || "").trim().toLowerCase();
  const courseCode = text => matchText(text).replace(/\s+/g, "");
  const clean = (text, max) => typeof text === "string" ? text.trim().slice(0, max) : "";

  function date(value, label, tools) {
    if (!tools.validDate(value)) fail("What is the " + label + "? Please give a date.");
    return value;
  }

  function time(value, label) {
    if (typeof value !== "string" || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) {
      fail("What is the " + label + "? Please give a time such as 14:30.");
    }
    return value;
  }

  function getCourse(courses, requested) {
    const matches = courses.filter(course =>
      courseCode(course.code) === courseCode(requested) || matchText(course.name) === matchText(requested));
    if (matches.length !== 1) fail("Which course in the active semester should I use? Please provide its course code.");
    return matches[0];
  }

  function testSlot(course, action) {
    if (action.slotKind == null && action.slotNumber == null) return null;
    const kind = action.slotKind;
    const count = kind === "ct" ? course.ctCount : kind === "lab" ? course.labCount : 0;
    const number = action.slotNumber;
    if (!Number.isInteger(number) || number < 1 || number > count) {
      fail("Which test slot should I use for " + course.code + "? Available slots: " +
        course.ctCount + " class tests and " + course.labCount + " lab tests.");
    }
    return { key:course.code + "::" + kind + "::" + number, title:(kind === "ct" ? "CT " : "Lab Test ") + number, type:kind };
  }

  function changeClass(draft, course, action, env) {
    const tools = env.tools;
    const id = env.uid;
    const oneTime = action.type === "add_class" && action.recurring !== true;
    if (action.type === "add_class") {
      const day = oneTime
        ? new Date(date(action.date, "class date", tools) + "T12:00").getDay()
        : action.weekday;
      if (!Number.isInteger(day) || day < 0 || day > 6) fail("Which weekday should the recurring class use?");
      const start = time(action.start, "start time");
      const end = time(action.end, "end time");
      if (start >= end) fail("The class must end after it starts.");
      const place = clean(action.room, 120);
      const scheduled = oneTime ? action.date : undefined;
      const same = draft.routine.some(entry => entry.course === course.code && entry.day === day &&
        (entry.date || undefined) === scheduled && entry.start === start && entry.end === end && entry.place === place);
      if (!same) draft.routine.push({id:id(), course:course.code, day, start, end, place, extra:oneTime, date:scheduled});
      const label = oneTime ? scheduled : "every " + ["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"][day];
      return (same ? "Class already scheduled" : "Added class") + " · " + course.code + " · " + label +
        " · " + start + "–" + end + (place ? " · " + place : "");
    }

    const original = date(action.originalDate, "date of the existing class", tools);
    const originalStart = action.originalStart == null ? undefined : time(action.originalStart, "original start time");
    const candidates = tools.occurrenceList(draft.routine, draft.sem, original, draft.changes)
      .filter(entry => entry.course === course.code && (!originalStart || entry.start === originalStart));
    if (candidates.length !== 1) {
      fail(candidates.length ? "There are multiple " + course.code + " classes on " + original + ". Which start time should I use?"
        : "I couldn't find a matching " + course.code + " class on " + original + ". What date and start time are shown in Routine?");
    }
    const entry = candidates[0];
    if (!entry.id) {
      const base = draft.routine.find(item => item.course === entry.course && item.day === entry.day &&
        item.start === entry.start && item.end === entry.end && item.place === entry.place &&
        (!item.date || item.date === original));
      if (!base) fail("I couldn't identify that timetable entry.");
      entry.id = base.id = id();
    }
    const replacement = {sem:draft.sem, id:entry.id, originalDate:entry.originalDate};
    let receipt;
    if (action.type === "cancel_class") {
      replacement.cancelled = true;
      receipt = "Cancelled class · " + course.code + " · " + original + " · " + entry.start;
    } else {
      replacement.date = action.date == null ? original : date(action.date, "new class date", tools);
      replacement.start = action.start == null ? entry.start : time(action.start, "new start time");
      replacement.end = action.end == null ? entry.end : time(action.end, "new end time");
      replacement.place = action.room == null ? entry.place || "" : clean(action.room, 120);
      if (replacement.start >= replacement.end) fail("The class must end after it starts.");
      if (replacement.date === original && replacement.start === entry.start &&
          replacement.end === entry.end && replacement.place === (entry.place || "")) {
        fail("What date, time, or room should change for this class?");
      }
      receipt = "Moved class · " + course.code + " · " + original + " → " + replacement.date + " · " +
        replacement.start + "–" + replacement.end + (replacement.place ? " · " + replacement.place : "");
    }
    draft.changes = draft.changes.filter(change => change.sem !== draft.sem || change.id !== entry.id ||
      change.originalDate !== entry.originalDate);
    draft.changes.push(replacement);
    return receipt;
  }

  function recordMark(draft, course, action, env) {
    const slot = testSlot(course, action);
    const title = slot?.title || clean(action.title, 160);
    if (!title) fail("Which test slot or mark title should I use for " + course.code + "?");
    const matches = draft.marks.filter(mark => mark.course === course.code &&
      (slot ? mark.slotKey === slot.key : !mark.slotKey && matchText(mark.title) === matchText(title)));
    if (matches.length > 1) fail("More than one manual mark has that title. Please use a distinct title.");
    const previous = matches[0];
    const total = action.total ?? previous?.total ?? (slot ? 20 : undefined);
    if (typeof total !== "number" || !Number.isFinite(total) || total <= 0) fail("What is the mark out of?");
    const earned = action.earned;
    if (typeof earned !== "number" || !Number.isFinite(earned) || earned < 0 || earned > total) {
      fail("What mark did you earn out of " + total + "? It must be between 0 and " + total + ".");
    }
    const eventDate = slot && draft.events.find(event => event.slotKey === slot.key)?.date;
    const when = action.date == null ? previous?.date || eventDate || env.today : date(action.date, "mark date", env.tools);
    const record = { id:previous?.id || env.uid(), course:course.code, title, earned, total, date:when };
    if (slot) record.slotKey = slot.key;
    if (previous) Object.assign(previous, record);
    else draft.marks.push(record);
    return (previous ? "Updated mark" : "Recorded mark") + " · " + course.code + " · " + title + " · " + earned + "/" + total;
  }

  function upsertEvent(draft, record, env) {
    const existing = draft.events.find(item => record.slotKey ? item.slotKey === record.slotKey :
      !item.slotKey && item.course === record.course && item.type === record.type &&
      matchText(item.title) === matchText(record.title) && item.date === record.date);
    if (existing) Object.assign(existing, record);
    else draft.events.push({id:env.uid(), ...record});
  }

  function schedule(draft, course, action, env) {
    const dateValue = date(action.date, action.type === "add_assignment" ? "assignment deadline" : "assessment date", env.tools);
    if (action.type === "add_assignment") {
      const title = clean(action.title, 160);
      if (!title) fail("What is the assignment called?");
      const matches = draft.assignments.filter(item => item.course === course.code && matchText(item.title) === matchText(title));
      if (matches.length > 1) fail("More than one assignment has that title. Please use a distinct title.");
      const existing = matches[0];
      const item = existing || {id:env.uid(), course:course.code, title, earned:"", total:"", done:false};
      item.date = dateValue;
      if (!existing) draft.assignments.push(item);
      upsertEvent(draft, {course:course.code, title, type:"assignment", date:dateValue, time:"", place:"",
        slotKey:course.code + "::asgn::" + item.id}, env);
      return (existing ? "Updated deadline" : "Added assignment") + " · " + course.code + " · " + title + " · " + dateValue;
    }
    const slot = testSlot(course, action);
    const title = slot?.title || clean(action.title, 160);
    if (!title) fail("Which test slot or assessment title should I schedule?");
    const previous = slot && draft.events.find(event => event.slotKey === slot.key);
    const record = {course:course.code, title, type:slot?.type || "exam", date:dateValue,
      time:action.start == null ? previous?.time || "" : time(action.start, "assessment time"),
      place:action.room == null ? previous?.place || "" : clean(action.room, 120)};
    if (slot) {
      record.slotKey = slot.key;
      const mark = draft.marks.find(item => item.slotKey === slot.key);
      if (mark) mark.date = dateValue;
    }
    upsertEvent(draft, record, env);
    return "Scheduled assessment · " + course.code + " · " + title + " · " + dateValue +
      (record.time ? " · " + record.time : "") + (record.place ? " · " + record.place : "");
  }

  function apply(snapshot, changes, actions, env) {
    if (!Array.isArray(actions) || actions.length < 1 || actions.length > 6) {
      fail("Please send up to six planner changes at a time.");
    }
    const draft = structuredClone({ ...snapshot, changes });
    const receipt = actions.map(action => {
      if (!action || typeof action !== "object") fail("I couldn't read the requested change.");
      const course = getCourse(snapshot.courses, action.course);
      switch (action.type) {
        case "add_class":
        case "move_class":
        case "cancel_class": return changeClass(draft, course, action, env);
        case "record_mark": return recordMark(draft, course, action, env);
        case "schedule_assessment":
        case "add_assignment": return schedule(draft, course, action, env);
        default: fail("That edit is outside the assistant's planner actions.");
      }
    });
    return {draft, receipt};
  }

  window.PlannerActions = {apply};
})();
