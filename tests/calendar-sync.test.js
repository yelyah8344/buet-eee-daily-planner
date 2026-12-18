"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");

function setup(storage = {}) {
  return boot({
    scripts: ["bsd-store.js", "planner-tools.js", "sessional.js", "app.js", "calendar-sync.js"],
    storage,
  });
}

const plain = value => JSON.parse(JSON.stringify(value));

test("Google Calendar import preserves Dhaka time, moved classes and all-day deadlines", () => {
  const { window } = setup();
  const events = plain(window.CalendarSync.buildGoogleEvents({
    sem: "L2T2",
    routine: [{ id: "intro", course: "EEE 205", day: 6, start: "10:00", end: "11:00", place: "Lab 1" }],
    changes: [{ id: "intro", originalDate: "2026-12-19", date: "2026-12-20", start: "12:00", end: "13:00" }],
    events: [{ id: "report", course: "EEE 205", type: "assignment", date: "2026-12-24", title: "Report, draft" }],
  }, { termStart: "2026-12-19", termEnd: "2027-01-02" }));
  assert.equal(events.length, 3);
  assert.deepEqual(events[0].start, { dateTime: "2026-12-19T10:00:00+06:00", timeZone: "Asia/Dhaka" });
  assert.equal(events[0].recurrence[1], "EXDATE;TZID=Asia/Dhaka:20261219T100000");
  assert.equal(events[1].start.dateTime, "2026-12-20T12:00:00+06:00");
  assert.equal(events[2].summary, "EEE 205: Report, draft");
  assert.deepEqual(events[2].end, { date: "2026-12-25" });
});

test("RFC 5545 text escaping, unescaping, and 75-octet UTF-8 line folding round-trip cleanly", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  const raw = "Lab; Report, Part 1\\2\nRoom 301";
  const escaped = cs.escapeText(raw);
  assert.equal(escaped, "Lab\\; Report\\, Part 1\\\\2\\nRoom 301");
  assert.equal(cs.unescapeText(escaped, false), raw);
  assert.equal(cs.unescapeText(escaped, true), "Lab; Report, Part 1\\2 Room 301");

  // 80 ASCII chars must fold at 75 octets.
  const longAscii = "SUMMARY:" + "A".repeat(72);
  const foldedAscii = cs.foldLine(longAscii);
  const asciiParts = foldedAscii.split("\r\n");
  assert.equal(asciiParts.length, 2);
  assert.equal(cs.utf8ByteLength(asciiParts[0]), 75);
  assert.equal(asciiParts[1], " " + "A".repeat(5));

  // Multi-byte UTF-8 (3 bytes per Bengali character) must never split a character across lines.
  const bengaliLine = "SUMMARY:" + "ক".repeat(30); // 8 + 90 = 98 UTF-8 bytes
  const foldedUtf8 = cs.foldLine(bengaliLine);
  for (const part of foldedUtf8.split("\r\n")) {
    assert.ok(cs.utf8ByteLength(part) <= 75, "Line exceeded 75 octets: " + cs.utf8ByteLength(part));
    assert.ok(!part.includes("\uFFFD"), "Line split a UTF-8 character");
  }
  const unfolded = cs.unfoldLines("BEGIN:VCALENDAR\r\n" + foldedUtf8 + "\r\nEND:VCALENDAR\r\n");
  assert.equal(unfolded[1], bengaliLine);
});

test("inferTermBounds derives term window from known semester dates or 16-week default", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  // Empty data: Tue 2026-12-15 -> BUET week starts Sat 2026-12-12, +111 days = Fri 2027-04-02 (112 days inclusive).
  const emptyBounds = cs.inferTermBounds({ sem: "L2T2" }, { today: "2026-12-15" });
  assert.equal(emptyBounds.termStart, "2026-12-12");
  assert.equal(emptyBounds.termEnd, "2027-04-02");
  assert.equal(cs.diffDays(emptyBounds.termStart, emptyBounds.termEnd), 111);
  assert.equal(emptyBounds.source, "default-16-weeks");

  // Known marks + Term Final exam bound the term accurately.
  const knownBounds = cs.inferTermBounds({
    sem: "L2T2",
    marks: [{ date: "2026-09-05" }],
    events: [{ type: "exam", date: "2026-12-28" }],
  }, { today: "2026-10-01" });
  assert.equal(knownBounds.termStart, "2026-09-05");
  assert.equal(knownBounds.termEnd, "2026-12-28");
  assert.equal(knownBounds.source, "inferred-exam");
});

test("buildIcs exports Asia/Dhaka VTIMEZONE, bounded weekly RRULEs, changes, assessments, stable UIDs, and category filters", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  const data = {
    sem: "L2T2",
    semLabel: "L-2 T-2",
    courses: [
      { code: "EEE 205", name: "Energy Conversion II" },
      { code: "EEE 206", name: "Energy Conversion II Laboratory" },
    ],
    routine: [
      { id: "r-sun", course: "EEE 205", day: 0, start: "09:00", end: "10:00", place: "ECE 301" },
      { id: "r-extra", course: "EEE 205", day: 5, start: "11:00", end: "12:00", place: "ECE 302", extra: true, date: "2026-09-18" },
    ],
    changes: [
      { sem: "L2T2", id: "r-sun", originalDate: "2026-09-13", cancelled: true },
      { sem: "L2T2", id: "r-sun", originalDate: "2026-09-20", date: "2026-09-21", start: "10:00", end: "11:00", place: "ECE 401" },
    ],
    events: [
      { id: "e-ct", slotKey: "EEE 205::ct::1", course: "EEE 205", type: "ct", title: "CT 1", date: "2026-09-10", time: "10:00", place: "ECE 301" },
      { id: "e-exam", course: "EEE 205", type: "exam", title: "Term Final", date: "2026-09-26", time: "09:00", place: "Exam Hall" },
      { id: "e-lab", slotKey: "EEE 206::lab::1", course: "EEE 206", type: "lab", title: "Lab Test 1", date: "2026-09-22", time: "23:45", place: "Machine Lab" },
      { id: "e-other", course: "EEE 205", type: "other", title: "Seminar", date: "2026-09-24", time: "", place: "" },
    ],
    assignments: [
      { id: "a1", course: "EEE 205", title: "Homework 1", date: "2026-09-19", done: false },
    ],
    sessionalWork: [
      { id: "w1", sem: "L2T2", course: "EEE 206", kind: "report", title: "Exp 1 Report", date: "2026-09-25", done: false },
    ],
  };

  const out1 = cs.buildIcs(data, {
    termStart: "2026-09-05",
    termEnd: "2026-09-26",
    dtstamp: "20260901T000000Z",
  });
  const out2 = cs.buildIcs(data, {
    termStart: "2026-09-05",
    termEnd: "2026-09-26",
    dtstamp: "20260910T120000Z",
  });

  // 1 weekly routine + 1 extra + 1 moved + 4 events + 1 assignment + 1 sessional report = 9 VEVENTs
  assert.equal(out1.eventCount, 9);
  assert.deepEqual(plain(out1.countsByCategory), {
    routine: 3, ct: 1, exam: 1, lab: 1, assignment: 2, other: 1,
  });

  // Every line obeys 75-octet folding.
  for (const physicalLine of out1.ics.split("\r\n")) {
    assert.ok(cs.utf8ByteLength(physicalLine) <= 75, "Line > 75 octets: " + physicalLine);
  }

  const unfolded = cs.unfoldLines(out1.ics);
  assert.ok(unfolded.includes("TZID:Asia/Dhaka"));
  assert.ok(unfolded.includes("TZOFFSETFROM:+0600"));
  assert.ok(unfolded.includes("TZOFFSETTO:+0600"));
  // First Sunday on/after Sat 2026-09-05 is Sun 2026-09-06; 2026-09-26 23:59:59 +06:00 = 2026-09-26 17:59:59Z
  assert.ok(unfolded.includes("DTSTART;TZID=Asia/Dhaka:20260906T090000"));
  assert.ok(unfolded.includes("RRULE:FREQ=WEEKLY;BYDAY=SU;UNTIL=20260926T175959Z"));
  assert.ok(unfolded.includes("EXDATE;TZID=Asia/Dhaka:20260913T090000"));
  assert.ok(unfolded.includes("EXDATE;TZID=Asia/Dhaka:20260920T090000"));
  // Timed durations: CT 30m (10:00->10:30), Exam 180m (09:00->12:00), Lab 60m crossing midnight (23:45->00:45 next day)
  assert.ok(unfolded.includes("DTSTART;TZID=Asia/Dhaka:20260910T100000"));
  assert.ok(unfolded.includes("DTEND;TZID=Asia/Dhaka:20260910T103000"));
  assert.ok(unfolded.includes("DTSTART;TZID=Asia/Dhaka:20260926T090000"));
  assert.ok(unfolded.includes("DTEND;TZID=Asia/Dhaka:20260926T120000"));
  assert.ok(unfolded.includes("DTSTART;TZID=Asia/Dhaka:20260922T234500"));
  assert.ok(unfolded.includes("DTEND;TZID=Asia/Dhaka:20260923T004500"));
  // All-day assignment uses exclusive next day DTEND
  assert.ok(unfolded.includes("DTSTART;VALUE=DATE:20260919"));
  assert.ok(unfolded.includes("DTEND;VALUE=DATE:20260920"));

  // Stable UIDs across re-exports with different DTSTAMPs.
  const uids1 = unfolded.filter(l => l.startsWith("UID:"));
  const uids2 = cs.unfoldLines(out2.ics).filter(l => l.startsWith("UID:"));
  assert.deepEqual(uids1, uids2);
  assert.equal(new Set(uids1).size, 9);

  // Category selection filters properly.
  const filtered = cs.buildIcs(data, {
    termStart: "2026-09-05",
    termEnd: "2026-09-26",
    categories: ["ct", "exam"],
  });
  assert.equal(filtered.eventCount, 2);
  assert.deepEqual(plain(filtered.countsByCategory), {
    routine: 0, ct: 1, exam: 1, lab: 0, assignment: 0, other: 0,
  });
});

test("parseIcs handles unfolding, UTC, TZID, custom VTIMEZONE, all-day events, VALARM isolation, and RRULE expansion", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VTIMEZONE",
    "TZID:Custom/Plus0530",
    "BEGIN:STANDARD",
    "TZOFFSETFROM:+0530",
    "TZOFFSETTO:+0530",
    "END:STANDARD",
    "END:VTIMEZONE",
    // 1) UTC crossing midnight into Asia/Dhaka (+6h): 2026-12-15 18:30Z -> 2026-12-16 00:30, with nested VALARM
    "BEGIN:VEVENT",
    "UID:utc-1",
    "DTSTART:20261215T183000Z",
    "DTEND:20261215T193000Z",
    "SUMMARY:EEE 205 CT 2\\, Ch. 3",
    "LOCATION:ECE\\; 301",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "SUMMARY:Alarm should be ignored",
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    // 2) TZID=America/New_York in winter (UTC-5 -> +11h to Asia/Dhaka): 09:00 EST -> 20:00 Dhaka
    "BEGIN:VEVENT",
    "UID:ny-1",
    "DTSTART;TZID=America/New_York:20261215T090000",
    "SUMMARY:EEE 207 Guest Lecture",
    "END:VEVENT",
    // 3) Custom VTIMEZONE (+05:30 -> +00:30 to Asia/Dhaka): 12:00 -> 12:30
    "BEGIN:VEVENT",
    "UID:custom-1",
    "DTSTART;TZID=Custom/Plus0530:20261216T120000",
    "SUMMARY:MATH 357 Lab Quiz",
    "END:VEVENT",
    // 4) All-day assignment event
    "BEGIN:VEVENT",
    "UID:allday-1",
    "DTSTART;VALUE=DATE:20261220",
    "DTEND;VALUE=DATE:20261221",
    "SUMMARY:ME 267 Problem Set",
    "END:VEVENT",
    // 5) Folded DAILY RRULE with INTERVAL=2 and COUNT=4
    "BEGIN:VEVENT",
    "UID:daily-1",
    "DTSTART;TZID=Asia/Dhaka:20261201T080000",
    "RRULE:FREQ=DAILY;INTERVAL=2;COUNT=4",
    "SUMM",
    " ARY:EEE 205 Study Session",
    "END:VEVENT",
    // 6) WEEKLY RRULE with BYDAY=TU,TH and COUNT=5, starting Tue 2026-12-01, one EXDATE
    "BEGIN:VEVENT",
    "UID:weekly-1",
    "DTSTART;TZID=Asia/Dhaka:20261201T140000",
    "RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=5",
    "EXDATE;TZID=Asia/Dhaka:20261208T140000",
    "SUMMARY:EEE 206 Lab Session",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const parsed = cs.parseIcs(ics, {
    termStart: "2026-12-01",
    termEnd: "2026-12-31",
    courses: [{ code: "EEE 205" }, { code: "EEE 206" }, { code: "EEE 207" }, { code: "MATH 357" }, { code: "ME 267" }],
  });

  assert.equal(parsed.rawCount, 6);
  // 1 + 1 + 1 + 1 + 4 + (5 - 1 excluded) = 12 events
  assert.equal(parsed.events.length, 12);

  assert.deepEqual(plain(parsed.events[0]), {
    uid: "utc-1",
    course: "EEE 205",
    type: "ct",
    title: "EEE 205 CT 2, Ch. 3",
    date: "2026-12-16",
    time: "00:30",
    endTime: "01:30",
    place: "ECE; 301",
    allDay: false,
    recurring: false,
  });
  assert.equal(parsed.events[1].date, "2026-12-15");
  assert.equal(parsed.events[1].time, "20:00");
  assert.equal(parsed.events[1].course, "EEE 207");

  assert.equal(parsed.events[2].date, "2026-12-16");
  assert.equal(parsed.events[2].time, "12:30");
  assert.equal(parsed.events[2].course, "MATH 357");
  assert.equal(parsed.events[2].type, "ct"); // "Quiz" -> ct

  assert.equal(parsed.events[3].date, "2026-12-20");
  assert.equal(parsed.events[3].time, "");
  assert.equal(parsed.events[3].allDay, true);
  assert.equal(parsed.events[3].type, "assignment");

  const dailyDates = plain(parsed.events.filter(e => e.uid === "daily-1").map(e => e.date));
  assert.deepEqual(dailyDates, ["2026-12-01", "2026-12-03", "2026-12-05", "2026-12-07"]);

  const weeklyDates = plain(parsed.events.filter(e => e.uid === "weekly-1").map(e => e.date));
  assert.deepEqual(weeklyDates, ["2026-12-01", "2026-12-03", "2026-12-10", "2026-12-15"]);
});

test("round-trip export and import integrates with window.BSD_EVENTS.add and skips exact duplicates", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  // Switch to L2T2 and add one pre-existing CT event via app.js's existing function.
  window.__BSD_ROUTINE_HOOK__.switchSemester("L2T2");
  assert.equal(window.BSD_EVENTS.add("EEE 205", "ct", "CT 1", "2026-09-10", "10:00", "ECE 301"), true);

  // Export weekly Sunday routine for 2026-09-05..2026-09-26 with 1 cancelled occurrence on 2026-09-13.
  const exported = cs.buildIcs({
    sem: "L2T2",
    routine: [{ id: "r1", course: "EEE 205", day: 0, start: "09:00", end: "10:00", place: "ECE 301" }],
    changes: [{ sem: "L2T2", id: "r1", originalDate: "2026-09-13", cancelled: true }],
  }, { termStart: "2026-09-05", termEnd: "2026-09-26" });

  // Parse the exported routine back: 3 Sundays in range minus 1 EXDATE = 2 occurrences (Sep 6, Sep 20).
  const parsedRoutine = cs.parseIcs(exported.ics, { termStart: "2026-09-05", termEnd: "2026-09-26" });
  assert.deepEqual(plain(parsedRoutine.events.map(e => e.date)), ["2026-09-06", "2026-09-20"]);

  // Import an external .ics with 1 exact duplicate of CT 1, 1 Term Final exam, and 2 identical assignments.
  const externalIcs = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:ext-1",
    "DTSTART;TZID=Asia/Dhaka:20260910T100000",
    "SUMMARY:CT 1",
    "LOCATION:ECE 301",
    "X-BUET-COURSE:EEE 205",
    "X-BUET-TYPE:ct",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ext-2",
    "DTSTART;TZID=Asia/Dhaka:20260928T090000",
    "SUMMARY:EEE 205 Term Final Exam",
    "LOCATION:Exam Hall",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ext-3",
    "DTSTART;VALUE=DATE:20260918",
    "SUMMARY:EEE 207 Assignment 2",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:ext-4",
    "DTSTART;VALUE=DATE:20260918",
    "SUMMARY:EEE 207 Assignment 2",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");

  const parsedExt = cs.parseIcs(externalIcs, {
    termStart: "2026-09-01",
    termEnd: "2026-09-30",
    courses: window.__BSD_ROUTINE_HOOK__.getActiveCourses(),
  });
  const marked = cs.markDuplicates(parsedExt.events, window.__BSD_TEST__.getState().events);
  assert.deepEqual(plain(marked.map(m => m.duplicate)), [true, false, false, true]);

  const result = cs.applyImportedEvents(marked, {
    existingEvents: window.__BSD_TEST__.getState().events,
    addEvent: window.BSD_EVENTS.add,
  });
  assert.deepEqual(plain(result), { added: 2, skipped: 2, failed: 0 });
  assert.equal(window.__BSD_TEST__.getState().events.length, 3);
  assert.equal(window.__BSD_TEST__.getState().events[1].type, "exam");
  assert.equal(window.__BSD_TEST__.getState().events[2].type, "assignment");
});

test("invalid inputs and oversized .ics payloads throw plain-language errors", () => {
  const { window } = setup();
  const cs = window.CalendarSync;

  assert.throws(() => cs.buildIcs(null), /object/);
  assert.throws(() => cs.buildIcs({ sem: "L2T2" }, { termStart: "2026-02-29", termEnd: "2026-03-10" }), /valid calendar date/);
  assert.throws(() => cs.buildIcs({ sem: "L2T2" }, { termStart: "2026-10-10", termEnd: "2026-10-01" }), /on or after/);
  assert.throws(() => cs.buildIcs({ sem: "L2T2" }, { termStart: "2026-01-01", termEnd: "2027-06-01" }), /366 days/);
  assert.throws(() => cs.buildIcs({ sem: "L2T2" }, { termStart: "2026-09-01", termEnd: "2026-09-30", categories: [] }), /at least one category/);
  assert.throws(() => cs.buildIcs({
    sem: "L2T2",
    routine: [{ id: "r", course: "EEE 205", day: 0, start: "10:00", end: "09:00" }],
  }, { termStart: "2026-09-01", termEnd: "2026-09-30" }), /after start time/);

  assert.throws(() => cs.parseIcs(""), /non-empty/);
  assert.throws(() => cs.parseIcs("BEGIN:VCALENDAR\r\n" + "A".repeat(cs.MAX_ICS_CHARS)), /safety limit/);
  assert.throws(() => cs.parseIcs("SUMMARY:Missing wrapper"), /missing VCALENDAR/);
  assert.throws(() => cs.parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260901T100000\r\nRRULE:FREQ=DAILY;COUNT=0\r\nEND:VEVENT\r\nEND:VCALENDAR"), /COUNT/);
  assert.throws(() => cs.parseIcs("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART:20260901T100000\r\nRRULE:FREQ=WEEKLY;BYDAY=XX\r\nEND:VEVENT\r\nEND:VCALENDAR"), /BYDAY/);
  assert.throws(() => cs.applyImportedEvents([{ course: "EEE 205", type: "ct", title: "", date: "2026-09-10" }], { addEvent: () => true }), /missing a title/);
  assert.throws(() => cs.applyImportedEvents([], { addEvent: null }), /not available/);
});
