/* Offline RFC 5545 (.ics) calendar export and import for BUET EEE Workspace (Asia/Dhaka, UTC+06:00). */
(function () {
  "use strict";

  const TIMEZONE = "Asia/Dhaka";
  const UTC_OFFSET_MINUTES = 360;
  const MAX_ICS_CHARS = 500000;
  const MAX_ICS_LINES = 25000;
  const MAX_VEVENTS = 500;
  const MAX_OCCURRENCES = 500;
  const MAX_PER_RULE_OCCURRENCES = 400;
  const MAX_TERM_DAYS = 366;
  const MAX_TEXT_LEN = 500;
  const MAX_TITLE_LEN = 120;
  const MAX_PLACE_LEN = 120;
  const MAX_COURSE_LEN = 32;

  const CATEGORIES = Object.freeze(["routine", "ct", "exam", "lab", "assignment", "other"]);
  const EVENT_TYPES = Object.freeze(["ct", "lab", "assignment", "exam", "other"]);
  const DEFAULT_DURATIONS_MIN = Object.freeze({ ct: 30, lab: 60, exam: 180, assignment: 60, other: 60 });
  const ICS_DAYS = Object.freeze(["SU", "MO", "TU", "WE", "TH", "FR", "SA"]);
  const ICS_DAY_TO_NUM = Object.freeze({ SU: 0, MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6 });

  const CATEGORY_LABELS = Object.freeze({
    routine: "Class routine",
    ct: "Class test",
    exam: "Term final / exam",
    lab: "Lab session / test",
    assignment: "Assignment",
    other: "Other assessment",
  });

  const WINDOWS_TZ_OFFSETS = Object.freeze({
    "bangladesh standard time": 360,
    "utc": 0,
    "coordinated universal time": 0,
    "gmt standard time": 0,
    "india standard time": 330,
  });

  const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const pad2 = n => String(n).padStart(2, "0");
  const normText = value => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();

  function parseYmd(value, label = "Date") {
    if (typeof value !== "string") throw new Error(label + " must be in YYYY-MM-DD format.");
    const trimmed = value.trim();
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (!match) throw new Error(label + " must be in YYYY-MM-DD format.");
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const dt = new Date(Date.UTC(year, month - 1, day));
    if (dt.getUTCFullYear() !== year || dt.getUTCMonth() !== month - 1 || dt.getUTCDate() !== day) {
      throw new Error(label + " is not a valid calendar date.");
    }
    return { year, month, day, ymd: trimmed };
  }

  function isValidYmd(value) {
    try { parseYmd(value); return true; } catch { return false; }
  }

  function formatYmd(year, month, day) {
    return String(year).padStart(4, "0") + "-" + pad2(month) + "-" + pad2(day);
  }

  function parseHm(value, label = "Time") {
    if (typeof value !== "string") throw new Error(label + " must be in HH:MM format.");
    const trimmed = value.trim();
    const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(trimmed);
    if (!match) throw new Error(label + " must be in 24-hour HH:MM format.");
    const hour = Number(match[1]);
    const minute = Number(match[2]);
    return { hour, minute, totalMinutes: hour * 60 + minute, hm: trimmed };
  }

  function isValidHm(value) {
    try { parseHm(value); return true; } catch { return false; }
  }

  function shiftYmd(ymd, deltaDays) {
    if (!Number.isInteger(deltaDays)) throw new Error("Day offset must be an integer.");
    const { year, month, day } = parseYmd(ymd, "Date");
    const dt = new Date(Date.UTC(year, month - 1, day + deltaDays));
    return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function diffDays(startYmd, endYmd) {
    const a = parseYmd(startYmd, "Start date");
    const b = parseYmd(endYmd, "End date");
    const tA = Date.UTC(a.year, a.month - 1, a.day);
    const tB = Date.UTC(b.year, b.month - 1, b.day);
    return Math.round((tB - tA) / 86400000);
  }

  function dayOfWeek(ymd) {
    const { year, month, day } = parseYmd(ymd, "Date");
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  }

  function weekStartSat(ymd) {
    const offset = (dayOfWeek(ymd) + 1) % 7;
    return shiftYmd(ymd, -offset);
  }

  function dhakaToday(nowMs = Date.now()) {
    if (!Number.isFinite(nowMs)) throw new Error("Timestamp must be a finite number.");
    const dt = new Date(nowMs + UTC_OFFSET_MINUTES * 60000);
    return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
  }

  function validateTermRange(termStart, termEnd) {
    const s = parseYmd(termStart, "Term start").ymd;
    const e = parseYmd(termEnd, "Term end").ymd;
    const span = diffDays(s, e);
    if (span < 0) throw new Error("Term end date must be on or after term start date.");
    if (span > MAX_TERM_DAYS) {
      throw new Error("Term span cannot exceed " + MAX_TERM_DAYS + " days.");
    }
    return { termStart: s, termEnd: e, spanDays: span };
  }

  function inferTermBounds(data = {}, options = {}) {
    if (data !== null && data !== undefined && !isRecord(data)) {
      throw new Error("Planner data must be an object.");
    }
    const src = data || {};
    const today = options.today ? parseYmd(options.today, "Today").ymd : dhakaToday();
    const sem = typeof src.sem === "string" ? src.sem.trim() : "";

    const dates = [];
    const pushDate = d => {
      if (typeof d === "string" && isValidYmd(d.trim())) dates.push(d.trim());
    };

    if (Array.isArray(src.routine)) {
      for (const r of src.routine) if (r && r.date) pushDate(r.date);
    }
    let hasExam = false;
    if (Array.isArray(src.events)) {
      for (const ev of src.events) {
        if (!ev) continue;
        if (isValidYmd(ev.date)) {
          pushDate(ev.date);
          if (ev.type === "exam") hasExam = true;
        }
      }
    }
    if (Array.isArray(src.marks)) {
      for (const m of src.marks) if (m) pushDate(m.date);
    }
    if (Array.isArray(src.assignments)) {
      for (const a of src.assignments) if (a) pushDate(a.date);
    }
    if (Array.isArray(src.changes)) {
      for (const c of src.changes) {
        if (!c || (sem && c.sem && c.sem !== sem)) continue;
        pushDate(c.originalDate);
        if (!c.cancelled) pushDate(c.date);
      }
    }
    if (Array.isArray(src.sessionalWork)) {
      for (const w of src.sessionalWork) {
        if (!w || (sem && w.sem && w.sem !== sem)) continue;
        pushDate(w.date);
      }
    }

    if (dates.length === 0) {
      const termStart = weekStartSat(today);
      const termEnd = shiftYmd(termStart, 111);
      return { termStart, termEnd, source: "default-16-weeks", knownDatesCount: 0 };
    }

    dates.sort();
    const minDate = dates[0];
    const maxDate = dates[dates.length - 1];
    let termStart = minDate <= today ? minDate : today;
    const min16w = shiftYmd(termStart, 111);
    let termEnd = hasExam ? maxDate : (maxDate > min16w ? maxDate : min16w);
    if (diffDays(termStart, termEnd) > MAX_TERM_DAYS) {
      termStart = shiftYmd(termEnd, -MAX_TERM_DAYS);
    }
    return {
      termStart,
      termEnd,
      source: hasExam ? "inferred-exam" : "inferred-dates",
      knownDatesCount: dates.length,
    };
  }

  function charUtf8Bytes(cp) {
    if (cp <= 0x7f) return 1;
    if (cp <= 0x7ff) return 2;
    if (cp <= 0xffff) return 3;
    return 4;
  }

  function utf8ByteLength(str) {
    let total = 0;
    for (const ch of String(str || "")) {
      total += charUtf8Bytes(ch.codePointAt(0));
    }
    return total;
  }

  // RFC 5545 Section 3.1: fold lines at 75 octets using CRLF + single SPACE, without splitting UTF-8 characters.
  function foldLine(line) {
    const text = String(line ?? "").replace(/\r?\n/g, " ");
    if (!text) return "";
    const out = [];
    let chunk = "";
    let bytes = 0;
    for (const ch of text) {
      const cb = charUtf8Bytes(ch.codePointAt(0));
      if (bytes > 0 && bytes + cb > 75) {
        out.push(chunk);
        chunk = " " + ch;
        bytes = 1 + cb;
      } else {
        chunk += ch;
        bytes += cb;
      }
    }
    if (chunk) out.push(chunk);
    return out.join("\r\n");
  }

  function unfoldLines(icsText) {
    if (typeof icsText !== "string" || !icsText.trim()) {
      throw new Error("Calendar data must be a non-empty .ics string.");
    }
    if (icsText.length > MAX_ICS_CHARS) {
      throw new Error("The .ics file exceeds the " + MAX_ICS_CHARS + " character safety limit.");
    }
    const normalized = icsText.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    const unfolded = normalized.replace(/\n[ \t]/g, "");
    const rawLines = unfolded.split("\n");
    const lines = [];
    for (const line of rawLines) {
      if (!line) continue;
      lines.push(line);
      if (lines.length > MAX_ICS_LINES) {
        throw new Error("The .ics file has too many lines (limit " + MAX_ICS_LINES + ").");
      }
    }
    return lines;
  }

  function escapeText(value) {
    const clean = String(value ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
    return clean
      .replace(/\\/g, "\\\\")
      .replace(/\r\n|\r|\n/g, "\\n")
      .replace(/;/g, "\\;")
      .replace(/,/g, "\\,");
  }

  function unescapeText(value, singleLine = false) {
    const unescaped = String(value ?? "").replace(/\\([\\;,nN])/g, (_, ch) => {
      if (ch === "n" || ch === "N") return singleLine ? " " : "\n";
      return ch;
    });
    const cleaned = unescaped.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "");
    return singleLine ? cleaned.replace(/\s+/g, " ").trim() : cleaned.trim();
  }

  const ymdCompact = ymd => ymd.replace(/-/g, "");
  const hmCompact = hm => hm.replace(/:/g, "");

  function formatUtcStamp(input) {
    if (input === undefined || input === null || input === "") {
      const d = new Date();
      return String(d.getUTCFullYear()).padStart(4, "0") +
        pad2(d.getUTCMonth() + 1) +
        pad2(d.getUTCDate()) + "T" +
        pad2(d.getUTCHours()) +
        pad2(d.getUTCMinutes()) +
        pad2(d.getUTCSeconds()) + "Z";
    }
    if (input instanceof Date) {
      if (Number.isNaN(input.getTime())) throw new Error("Invalid DTSTAMP date.");
      return formatUtcStamp(input.toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z");
    }
    if (typeof input === "string" && /^\d{8}T\d{6}Z$/.test(input.trim())) {
      return input.trim();
    }
    throw new Error("DTSTAMP must be a Date or YYYYMMDDTHHMMSSZ string.");
  }

  // RFC 5545 Section 3.3.10: UNTIL for a TZID DTSTART must be UTC DATE-TIME.
  // End of termEnd (23:59:59 Asia/Dhaka, UTC+06:00) is 17:59:59Z on termEnd.
  function untilUtcStamp(termEndYmd) {
    const { year, month, day } = parseYmd(termEndYmd, "Term end");
    const utcMs = Date.UTC(year, month - 1, day, 23, 59, 59) - UTC_OFFSET_MINUTES * 60000;
    const dt = new Date(utcMs);
    return String(dt.getUTCFullYear()).padStart(4, "0") +
      pad2(dt.getUTCMonth() + 1) +
      pad2(dt.getUTCDate()) + "T" +
      pad2(dt.getUTCHours()) +
      pad2(dt.getUTCMinutes()) +
      pad2(dt.getUTCSeconds()) + "Z";
  }

  function sanitizeUidPart(value) {
    const cleaned = String(value || "").trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
    return cleaned || "item";
  }

  function addMinutesToDateTime(ymd, hm, deltaMinutes) {
    const { year, month, day } = parseYmd(ymd, "Date");
    const { hour, minute } = parseHm(hm, "Time");
    const total = Date.UTC(year, month - 1, day, hour, minute, 0) + deltaMinutes * 60000;
    const dt = new Date(total);
    return {
      ymd: formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()),
      hm: pad2(dt.getUTCHours()) + ":" + pad2(dt.getUTCMinutes()),
    };
  }

  function normalizeExportCategories(categories) {
    if (categories === undefined || categories === null) return new Set(CATEGORIES);
    const chosen = new Set();
    if (Array.isArray(categories)) {
      for (const c of categories) {
        if (!CATEGORIES.includes(c)) throw new Error("Unknown export category: " + c);
        chosen.add(c);
      }
    } else if (isRecord(categories)) {
      for (const [k, v] of Object.entries(categories)) {
        if (!CATEGORIES.includes(k)) throw new Error("Unknown export category: " + k);
        if (v === true) chosen.add(k);
      }
    } else {
      throw new Error("Export categories must be a list or selection map.");
    }
    if (chosen.size === 0) throw new Error("Select at least one category to export.");
    return chosen;
  }

  function buildVTimezoneLines() {
    return [
      "BEGIN:VTIMEZONE",
      "TZID:" + TIMEZONE,
      "X-LIC-LOCATION:" + TIMEZONE,
      "BEGIN:STANDARD",
      "TZOFFSETFROM:+0600",
      "TZOFFSETTO:+0600",
      "TZNAME:+06",
      "DTSTART:19700101T000000",
      "END:STANDARD",
      "END:VTIMEZONE",
    ];
  }

  function buildIcs(data, options = {}, onEvent) {
    if (!isRecord(data)) throw new Error("Planner export data must be an object.");
    const sem = typeof data.sem === "string" && data.sem.trim() ? data.sem.trim() : "L2T2";
    const semLabel = typeof data.semLabel === "string" && data.semLabel.trim() ? data.semLabel.trim() : sem;
    const inferred = inferTermBounds({ ...data, sem }, { today: options.today });
    const { termStart, termEnd } = validateTermRange(
      options.termStart !== undefined ? options.termStart : inferred.termStart,
      options.termEnd !== undefined ? options.termEnd : inferred.termEnd
    );
    const cats = normalizeExportCategories(options.categories);
    const dtstamp = formatUtcStamp(options.dtstamp);
    const calName = typeof options.calendarName === "string" && options.calendarName.trim()
      ? options.calendarName.trim().slice(0, 120)
      : "BUET EEE " + semLabel;

    const courseNames = new Map();
    if (Array.isArray(data.courses)) {
      for (const c of data.courses) {
        if (c && typeof c.code === "string" && typeof c.name === "string") {
          courseNames.set(c.code, c.name);
        }
      }
    }

    const lines = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//BUET EEE Workspace//Calendar Sync//EN",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH",
      "X-WR-CALNAME:" + escapeText(calName),
      "X-WR-TIMEZONE:" + TIMEZONE,
      ...buildVTimezoneLines(),
    ];

    const countsByCategory = { routine: 0, ct: 0, exam: 0, lab: 0, assignment: 0, other: 0 };
    let eventCount = 0;

    const usedUids = new Set();
    function uniqueUid(baseUid) {
      if (!usedUids.has(baseUid)) {
        usedUids.add(baseUid);
        return baseUid;
      }
      let suffix = 2;
      while (usedUids.has(baseUid + "-" + suffix)) suffix += 1;
      const finalUid = baseUid + "-" + suffix;
      usedUids.add(finalUid);
      return finalUid;
    }

    function pushVEvent(props) {
      if (eventCount >= MAX_VEVENTS) {
        throw new Error("Export exceeds the " + MAX_VEVENTS + " event safety limit.");
      }
      lines.push("BEGIN:VEVENT");
      for (const prop of props) {
        if (prop) lines.push(prop);
      }
      lines.push("END:VEVENT");
      eventCount += 1;
      if (onEvent) onEvent(props.filter(Boolean));
    }

    const changes = Array.isArray(data.changes)
      ? data.changes.filter(c => c && (!c.sem || c.sem === sem) && isValidYmd(c.originalDate))
      : [];

    if (cats.has("routine") && Array.isArray(data.routine)) {
      const untilStr = untilUtcStamp(termEnd);
      for (let i = 0; i < data.routine.length; i++) {
        const entry = data.routine[i];
        if (!entry || typeof entry.course !== "string" || !entry.course.trim()) continue;
        const course = entry.course.trim().slice(0, MAX_COURSE_LEN);
        const start = parseHm(entry.start, "Routine start time").hm;
        const end = parseHm(entry.end, "Routine end time").hm;
        if (start >= end) throw new Error("Routine end time must be after start time for " + course + ".");
        const place = typeof entry.place === "string" ? entry.place.trim().slice(0, MAX_PLACE_LEN) : "";
        const courseName = courseNames.get(course) || "";
        const summary = courseName ? course + " - " + courseName : course;
        const uidToken = sanitizeUidPart(entry.id || (course + "-" + entry.day + "-" + start));

        if (entry.date) {
          const d = parseYmd(entry.date, "Extra class date").ymd;
          if (d < termStart || d > termEnd) continue;
          const change = entry.id ? changes.find(c => c.id === entry.id && c.originalDate === d) : null;
          if (change && change.cancelled) continue;
          const useDate = change && isValidYmd(change.date) ? change.date : d;
          const useStart = change && isValidHm(change.start) ? change.start : start;
          const useEnd = change && isValidHm(change.end) ? change.end : end;
          const usePlace = change && typeof change.place === "string" ? change.place.trim().slice(0, MAX_PLACE_LEN) : place;
          if (useDate < termStart || useDate > termEnd) continue;
          const extraUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-extra-" + uidToken) + "@buet.eee.local";
          pushVEvent([
            "UID:" + extraUid,
            "DTSTAMP:" + dtstamp,
            "SEQUENCE:0",
            "DTSTART;TZID=" + TIMEZONE + ":" + ymdCompact(useDate) + "T" + hmCompact(useStart) + "00",
            "DTEND;TZID=" + TIMEZONE + ":" + ymdCompact(useDate) + "T" + hmCompact(useEnd) + "00",
            "SUMMARY:" + escapeText(summary + " (Extra class)"),
            usePlace ? "LOCATION:" + escapeText(usePlace) : null,
            "DESCRIPTION:" + escapeText("Semester: " + semLabel + "\nCategory: Extra class"),
            "CATEGORIES:CLASS,ROUTINE",
            "X-BUET-COURSE:" + escapeText(course),
            "X-BUET-TYPE:routine",
          ]);
          countsByCategory.routine += 1;
          continue;
        }

        const dayNum = Number(entry.day);
        if (!Number.isInteger(dayNum) || dayNum < 0 || dayNum > 6) {
          throw new Error("Routine weekday must be an integer 0..6 for " + course + ".");
        }
        const offset = (dayNum - dayOfWeek(termStart) + 7) % 7;
        const firstDate = shiftYmd(termStart, offset);
        if (firstDate > termEnd) continue;

        const matchingChanges = entry.id
          ? changes.filter(c =>
            c.id === entry.id && c.originalDate >= firstDate && c.originalDate <= termEnd && dayOfWeek(c.originalDate) === dayNum
          )
          : [];
        const exdates = matchingChanges.map(c =>
          "EXDATE;TZID=" + TIMEZONE + ":" + ymdCompact(c.originalDate) + "T" + hmCompact(start) + "00"
        );

        const routineUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-routine-" + uidToken) + "@buet.eee.local";
        pushVEvent([
          "UID:" + routineUid,
          "DTSTAMP:" + dtstamp,
          "SEQUENCE:0",
          "DTSTART;TZID=" + TIMEZONE + ":" + ymdCompact(firstDate) + "T" + hmCompact(start) + "00",
          "DTEND;TZID=" + TIMEZONE + ":" + ymdCompact(firstDate) + "T" + hmCompact(end) + "00",
          "RRULE:FREQ=WEEKLY;BYDAY=" + ICS_DAYS[dayNum] + ";UNTIL=" + untilStr,
          ...exdates,
          "SUMMARY:" + escapeText(summary),
          place ? "LOCATION:" + escapeText(place) : null,
          "DESCRIPTION:" + escapeText("Semester: " + semLabel + "\nCategory: Weekly class routine"),
          "CATEGORIES:CLASS,ROUTINE",
          "X-BUET-COURSE:" + escapeText(course),
          "X-BUET-TYPE:routine",
        ]);
        countsByCategory.routine += 1;

        for (const ch of matchingChanges) {
          if (ch.cancelled) continue;
          if (!isValidYmd(ch.date) || !isValidHm(ch.start) || !isValidHm(ch.end) || ch.start >= ch.end) continue;
          if (ch.date < termStart || ch.date > termEnd) continue;
          const mPlace = typeof ch.place === "string" ? ch.place.trim().slice(0, MAX_PLACE_LEN) : place;
          const movedUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-moved-" + uidToken + "-" + ch.originalDate) + "@buet.eee.local";
          pushVEvent([
            "UID:" + movedUid,
            "DTSTAMP:" + dtstamp,
            "SEQUENCE:0",
            "DTSTART;TZID=" + TIMEZONE + ":" + ymdCompact(ch.date) + "T" + hmCompact(ch.start) + "00",
            "DTEND;TZID=" + TIMEZONE + ":" + ymdCompact(ch.date) + "T" + hmCompact(ch.end) + "00",
            "SUMMARY:" + escapeText(summary + " (Moved)"),
            mPlace ? "LOCATION:" + escapeText(mPlace) : null,
            "DESCRIPTION:" + escapeText("Moved from " + ch.originalDate + " " + start + "\nSemester: " + semLabel),
            "CATEGORIES:CLASS,ROUTINE",
            "X-BUET-COURSE:" + escapeText(course),
            "X-BUET-TYPE:routine",
          ]);
          countsByCategory.routine += 1;
        }
      }
    }

    const seenSlotKeys = new Set();
    if (Array.isArray(data.events)) {
      for (let i = 0; i < data.events.length; i++) {
        const ev = data.events[i];
        if (!ev) continue;
        const type = EVENT_TYPES.includes(ev.type) ? ev.type : "other";
        if (ev.slotKey) seenSlotKeys.add(String(ev.slotKey));
        if (!cats.has(type)) continue;
        const dateStr = parseYmd(ev.date, "Assessment date").ymd;
        const course = typeof ev.course === "string" ? ev.course.trim().slice(0, MAX_COURSE_LEN) : "";
        const title = typeof ev.title === "string" && ev.title.trim() ? ev.title.trim().slice(0, MAX_TITLE_LEN) : CATEGORY_LABELS[type];
        const place = typeof ev.place === "string" ? ev.place.trim().slice(0, MAX_PLACE_LEN) : "";
        const hasTime = typeof ev.time === "string" && ev.time.trim() !== "";
        const startHm = hasTime ? parseHm(ev.time, "Assessment time").hm : "";

        const uidBase = ev.slotKey
          ? "slot-" + sanitizeUidPart(ev.slotKey)
          : "event-" + sanitizeUidPart(ev.id || (course + "-" + type + "-" + dateStr + "-" + i));

        let dtLines;
        if (hasTime) {
          const dur = DEFAULT_DURATIONS_MIN[type] || 60;
          const endInfo = addMinutesToDateTime(dateStr, startHm, dur);
          dtLines = [
            "DTSTART;TZID=" + TIMEZONE + ":" + ymdCompact(dateStr) + "T" + hmCompact(startHm) + "00",
            "DTEND;TZID=" + TIMEZONE + ":" + ymdCompact(endInfo.ymd) + "T" + hmCompact(endInfo.hm) + "00",
          ];
        } else {
          dtLines = [
            "DTSTART;VALUE=DATE:" + ymdCompact(dateStr),
            "DTEND;VALUE=DATE:" + ymdCompact(shiftYmd(dateStr, 1)),
          ];
        }

        const summary = course ? course + ": " + title : title;
        const eventUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-" + uidBase) + "@buet.eee.local";
        pushVEvent([
          "UID:" + eventUid,
          "DTSTAMP:" + dtstamp,
          "SEQUENCE:0",
          ...dtLines,
          "SUMMARY:" + escapeText(summary),
          place ? "LOCATION:" + escapeText(place) : null,
          "DESCRIPTION:" + escapeText("Semester: " + semLabel + "\nCategory: " + CATEGORY_LABELS[type]),
          "CATEGORIES:" + escapeText(CATEGORY_LABELS[type].toUpperCase()),
          course ? "X-BUET-COURSE:" + escapeText(course) : null,
          "X-BUET-TYPE:" + type,
        ]);
        countsByCategory[type] += 1;
      }
    }

    if (cats.has("assignment") && Array.isArray(data.assignments)) {
      for (let i = 0; i < data.assignments.length; i++) {
        const a = data.assignments[i];
        if (!a || !isValidYmd(a.date)) continue;
        const course = typeof a.course === "string" ? a.course.trim().slice(0, MAX_COURSE_LEN) : "";
        const slotKey = course + "::asgn::" + a.id;
        if (seenSlotKeys.has(slotKey)) continue;
        seenSlotKeys.add(slotKey);
        const title = typeof a.title === "string" && a.title.trim() ? a.title.trim().slice(0, MAX_TITLE_LEN) : "Assignment";
        const summary = course ? course + ": " + title : title;
        const asgnUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-slot-" + sanitizeUidPart(slotKey)) + "@buet.eee.local";
        pushVEvent([
          "UID:" + asgnUid,
          "DTSTAMP:" + dtstamp,
          "SEQUENCE:0",
          "DTSTART;VALUE=DATE:" + ymdCompact(a.date.trim()),
          "DTEND;VALUE=DATE:" + ymdCompact(shiftYmd(a.date.trim(), 1)),
          "SUMMARY:" + escapeText(summary),
          "DESCRIPTION:" + escapeText("Semester: " + semLabel + "\nCategory: Assignment" + (a.done ? "\nStatus: Completed" : "")),
          "CATEGORIES:ASSIGNMENT",
          course ? "X-BUET-COURSE:" + escapeText(course) : null,
          "X-BUET-TYPE:assignment",
        ]);
        countsByCategory.assignment += 1;
      }
    }

    if (Array.isArray(data.sessionalWork)) {
      for (let i = 0; i < data.sessionalWork.length; i++) {
        const w = data.sessionalWork[i];
        if (!w || (w.sem && w.sem !== sem) || !isValidYmd(w.date)) continue;
        const course = typeof w.course === "string" ? w.course.trim().slice(0, MAX_COURSE_LEN) : "";
        const slotKey = course + "::sess::" + w.id;
        if (seenSlotKeys.has(slotKey)) continue;
        seenSlotKeys.add(slotKey);
        const mappedType = w.kind === "report" ? "assignment" : "lab";
        if (!cats.has(mappedType)) continue;
        const title = typeof w.title === "string" && w.title.trim() ? w.title.trim().slice(0, MAX_TITLE_LEN) : "Lab work";
        const summary = course ? course + ": " + title : title;
        const sessUid = uniqueUid("buet-planner-" + sanitizeUidPart(sem) + "-slot-" + sanitizeUidPart(slotKey)) + "@buet.eee.local";
        pushVEvent([
          "UID:" + sessUid,
          "DTSTAMP:" + dtstamp,
          "SEQUENCE:0",
          "DTSTART;VALUE=DATE:" + ymdCompact(w.date.trim()),
          "DTEND;VALUE=DATE:" + ymdCompact(shiftYmd(w.date.trim(), 1)),
          "SUMMARY:" + escapeText(summary),
          "DESCRIPTION:" + escapeText("Semester: " + semLabel + "\nCategory: Sessional " + (w.kind || "lab")),
          "CATEGORIES:" + escapeText(mappedType.toUpperCase()),
          course ? "X-BUET-COURSE:" + escapeText(course) : null,
          "X-BUET-TYPE:" + mappedType,
        ]);
        countsByCategory[mappedType] += 1;
      }
    }

    lines.push("END:VCALENDAR");
    const ics = lines.map(foldLine).join("\r\n") + "\r\n";
    return { ics, eventCount, countsByCategory, termStart, termEnd };
  }

  // Split content line outside double quotes into { name, params, value }.
  function parseContentLine(line) {
    let inQuotes = false;
    let colonIdx = -1;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ":" && !inQuotes) { colonIdx = i; break; }
    }
    if (colonIdx <= 0) return null;
    const head = line.slice(0, colonIdx);
    const value = line.slice(colonIdx + 1);

    const parts = [];
    let start = 0;
    inQuotes = false;
    for (let i = 0; i < head.length; i++) {
      const ch = head[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === ";" && !inQuotes) {
        parts.push(head.slice(start, i));
        start = i + 1;
      }
    }
    parts.push(head.slice(start));

    const name = parts[0].trim().toUpperCase();
    if (!name) return null;
    const params = {};
    for (let i = 1; i < parts.length; i++) {
      const eq = parts[i].indexOf("=");
      if (eq <= 0) continue;
      const pKey = parts[i].slice(0, eq).trim().toUpperCase();
      let pVal = parts[i].slice(eq + 1).trim();
      if (pVal.startsWith('"') && pVal.endsWith('"') && pVal.length >= 2) {
        pVal = pVal.slice(1, -1);
      }
      params[pKey] = pVal;
    }
    return { name, params, value };
  }

  function parseUtcOffsetMinutes(raw) {
    const m = /^([+-])(\d{2})(\d{2})(?:\d{2})?$/.exec(String(raw || "").trim());
    if (!m) return null;
    const sign = m[1] === "-" ? -1 : 1;
    const h = Number(m[2]);
    const min = Number(m[3]);
    if (h > 14 || min > 59) return null;
    return sign * (h * 60 + min);
  }

  function wallPartsInTimeZone(utcMs, timeZone) {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const map = {};
    for (const part of fmt.formatToParts(new Date(utcMs))) {
      if (part.type !== "literal") map[part.type] = Number(part.value);
    }
    const hour = map.hour === 24 ? 0 : map.hour;
    return Date.UTC(map.year, map.month - 1, map.day, hour, map.minute, map.second);
  }

  function convertTzWallToDhaka(year, month, day, hour, minute, second, tzid, vtimezones) {
    const cleanTz = String(tzid || "").trim();
    const lowerTz = cleanTz.toLowerCase();
    if (!cleanTz || lowerTz === "asia/dhaka" || lowerTz === "bangladesh standard time") {
      return {
        date: formatYmd(year, month, day),
        time: pad2(hour) + ":" + pad2(minute),
        converted: true,
      };
    }
    if (lowerTz === "utc" || lowerTz === "gmt" || lowerTz === "etc/utc" || lowerTz === "etc/gmt") {
      const dhakaMs = Date.UTC(year, month - 1, day, hour, minute, second) + UTC_OFFSET_MINUTES * 60000;
      const dt = new Date(dhakaMs);
      return {
        date: formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()),
        time: pad2(dt.getUTCHours()) + ":" + pad2(dt.getUTCMinutes()),
        converted: true,
      };
    }

    // Try IANA timezone conversion via Intl first (handles DST accurately).
    try {
      const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second);
      const offset1 = wallPartsInTimeZone(guessUtc, cleanTz) - guessUtc;
      const approxUtc = guessUtc - offset1;
      const offset2 = wallPartsInTimeZone(approxUtc, cleanTz) - approxUtc;
      const exactUtc = guessUtc - offset2;
      const dhakaMs = exactUtc + UTC_OFFSET_MINUTES * 60000;
      const dt = new Date(dhakaMs);
      return {
        date: formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()),
        time: pad2(dt.getUTCHours()) + ":" + pad2(dt.getUTCMinutes()),
        converted: true,
      };
    } catch {
      // Fallback to VTIMEZONE offset declared inside the .ics file or known Windows TZ offsets.
      const offsetMin = vtimezones?.has(cleanTz)
        ? vtimezones.get(cleanTz)
        : WINDOWS_TZ_OFFSETS[lowerTz];
      if (Number.isFinite(offsetMin)) {
        const utcMs = Date.UTC(year, month - 1, day, hour, minute, second) - offsetMin * 60000;
        const dhakaMs = utcMs + UTC_OFFSET_MINUTES * 60000;
        const dt = new Date(dhakaMs);
        return {
          date: formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()),
          time: pad2(dt.getUTCHours()) + ":" + pad2(dt.getUTCMinutes()),
          converted: true,
        };
      }
      return {
        date: formatYmd(year, month, day),
        time: pad2(hour) + ":" + pad2(minute),
        converted: false,
      };
    }
  }

  function parseIcsDateTime(value, params = {}, vtimezones = new Map()) {
    const raw = String(value || "").trim();
    if (!raw) throw new Error("Missing date/time value in calendar event.");

    if (params.VALUE && params.VALUE.toUpperCase() === "DATE" || /^\d{8}$/.test(raw)) {
      const m = /^(\d{4})(\d{2})(\d{2})$/.exec(raw);
      if (!m) throw new Error("Invalid all-day DATE value: " + raw);
      const ymd = m[1] + "-" + m[2] + "-" + m[3];
      parseYmd(ymd, "Calendar date");
      return { date: ymd, time: "", allDay: true, tzUnknown: false };
    }

    const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})?(Z)?$/i.exec(raw);
    if (!m) throw new Error("Invalid DATE-TIME value: " + raw);
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    const second = m[6] ? Number(m[6]) : 0;
    parseYmd(formatYmd(year, month, day), "Calendar date");
    if (hour > 23 || minute > 59 || second > 59) {
      throw new Error("Invalid time component in DATE-TIME value: " + raw);
    }

    if (m[7]) {
      const dhakaMs = Date.UTC(year, month - 1, day, hour, minute, second) + UTC_OFFSET_MINUTES * 60000;
      const dt = new Date(dhakaMs);
      return {
        date: formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate()),
        time: pad2(dt.getUTCHours()) + ":" + pad2(dt.getUTCMinutes()),
        allDay: false,
        tzUnknown: false,
      };
    }

    if (params.TZID) {
      const res = convertTzWallToDhaka(year, month, day, hour, minute, second, params.TZID, vtimezones);
      return { date: res.date, time: res.time, allDay: false, tzUnknown: !res.converted };
    }

    return {
      date: formatYmd(year, month, day),
      time: pad2(hour) + ":" + pad2(minute),
      allDay: false,
      tzUnknown: false,
    };
  }

  function parseRrule(rawRrule, vtimezones) {
    const parts = String(rawRrule || "").trim().split(";").filter(Boolean);
    if (!parts.length) throw new Error("Empty RRULE.");
    const rule = { freq: "", interval: 1, count: null, untilDate: null, untilTime: null, byDay: null, wkst: "MO" };
    for (const part of parts) {
      const eq = part.indexOf("=");
      if (eq <= 0) throw new Error("Malformed RRULE segment: " + part);
      const key = part.slice(0, eq).trim().toUpperCase();
      const val = part.slice(eq + 1).trim().toUpperCase();
      if (key === "FREQ") {
        rule.freq = val;
      } else if (key === "INTERVAL") {
        const n = Number(val);
        if (!Number.isInteger(n) || n < 1 || n > 52) {
          throw new Error("RRULE INTERVAL must be an integer from 1 to 52.");
        }
        rule.interval = n;
      } else if (key === "COUNT") {
        const n = Number(val);
        if (!Number.isInteger(n) || n < 1 || n > 500) {
          throw new Error("RRULE COUNT must be an integer from 1 to 500.");
        }
        rule.count = n;
      } else if (key === "UNTIL") {
        const parsedUntil = parseIcsDateTime(val, {}, vtimezones);
        rule.untilDate = parsedUntil.date;
        rule.untilTime = parsedUntil.allDay ? "23:59" : parsedUntil.time;
      } else if (key === "BYDAY") {
        const items = val.split(",").filter(Boolean);
        if (!items.length) throw new Error("RRULE BYDAY cannot be empty.");
        rule.byDay = items.map(tok => {
          const code = tok.replace(/^[+-]?\d+/, "");
          if (!Object.hasOwn(ICS_DAY_TO_NUM, code)) {
            throw new Error("Unsupported RRULE BYDAY code: " + tok);
          }
          return ICS_DAY_TO_NUM[code];
        });
      } else if (key === "WKST") {
        if (!Object.hasOwn(ICS_DAY_TO_NUM, val)) {
          throw new Error("Unsupported RRULE WKST code: " + val);
        }
        rule.wkst = val;
      }
    }
    if (!rule.freq) throw new Error("RRULE is missing FREQ.");
    return rule;
  }

  function expandRrule(dtstart, rule, exdates, termStart, termEnd) {
    if (rule.freq !== "DAILY" && rule.freq !== "WEEKLY") {
      return {
        dates: dtstart.date >= termStart && dtstart.date <= termEnd && !exdates.has(dtstart.date)
          ? [dtstart.date]
          : [],
        unsupportedFreq: rule.freq,
      };
    }

    const dates = [];
    const startDate = dtstart.date;
    const pastUntil = curDate => {
      if (!rule.untilDate) return false;
      if (curDate > rule.untilDate) return true;
      if (curDate === rule.untilDate && !dtstart.allDay && dtstart.time && rule.untilTime && dtstart.time > rule.untilTime) {
        return true;
      }
      return false;
    };

    if (rule.freq === "DAILY") {
      const startStep = rule.count === null && startDate < termStart
        ? Math.max(0, Math.floor(diffDays(startDate, termStart) / rule.interval))
        : 0;
      for (let i = 0; i < MAX_PER_RULE_OCCURRENCES; i++) {
        const k = startStep + i;
        const curDate = shiftYmd(startDate, k * rule.interval);
        if (pastUntil(curDate) || curDate > termEnd) break;
        if (rule.count !== null && k >= rule.count) break;
        if (curDate >= termStart && !exdates.has(curDate)) dates.push(curDate);
      }
      return { dates, unsupportedFreq: null };
    }

    // WEEKLY
    const byDaySet = new Set(rule.byDay && rule.byDay.length ? rule.byDay : [dayOfWeek(startDate)]);
    const wkstNum = ICS_DAY_TO_NUM[rule.wkst || "MO"];
    const offsetFromWkst = (dayOfWeek(startDate) - wkstNum + 7) % 7;
    const week0Start = shiftYmd(startDate, -offsetFromWkst);
    const startWeek = rule.count === null && week0Start < termStart
      ? Math.max(0, Math.floor(diffDays(week0Start, termStart) / (rule.interval * 7)))
      : 0;
    let generated = 0;

    for (let wi = 0; wi < 600; wi++) {
      const w = startWeek + wi;
      const wStart = shiftYmd(week0Start, w * rule.interval * 7);
      if (wStart > termEnd || (rule.untilDate && wStart > rule.untilDate)) break;
      for (let d = 0; d < 7; d++) {
        const curDate = shiftYmd(wStart, d);
        if (curDate < startDate) continue;
        if (pastUntil(curDate) || curDate > termEnd) return { dates, unsupportedFreq: null };
        if (!byDaySet.has(dayOfWeek(curDate))) continue;
        generated += 1;
        if (rule.count !== null && generated > rule.count) return { dates, unsupportedFreq: null };
        if (generated > MAX_PER_RULE_OCCURRENCES) return { dates, unsupportedFreq: null };
        if (curDate >= termStart && !exdates.has(curDate)) dates.push(curDate);
      }
    }
    return { dates, unsupportedFreq: null };
  }

  function detectCourse(rawEvent, courses = [], fallbackCourse = "General") {
    if (rawEvent.buetCourse && rawEvent.buetCourse.trim()) {
      return rawEvent.buetCourse.trim().slice(0, MAX_COURSE_LEN);
    }
    const haystack = [rawEvent.summary, rawEvent.description].filter(Boolean).join(" ");
    for (const c of courses) {
      if (!c || typeof c.code !== "string") continue;
      const escaped = c.code.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s*");
      const re = new RegExp("(?:^|[^A-Z0-9])" + escaped + "(?:[^A-Z0-9]|$)", "i");
      if (re.test(haystack)) return c.code;
    }
    const generic = /\b(EEE|CSE|ME|CE|MATH|PHY|CHEM|HUM|IPE)\s*-?\s*(\d{3})\b/i.exec(haystack);
    if (generic) return generic[1].toUpperCase() + " " + generic[2];
    return String(fallbackCourse || "General").slice(0, MAX_COURSE_LEN);
  }

  function detectEventType(rawEvent, allDay) {
    if (rawEvent.buetType && EVENT_TYPES.includes(rawEvent.buetType.toLowerCase())) {
      return rawEvent.buetType.toLowerCase();
    }
    const text = [rawEvent.summary, rawEvent.categories].filter(Boolean).join(" ");
    if (/\b(ct|class\s*test|quiz)\b/i.test(text)) return "ct";
    if (/\b(lab|sessional|viva|experiment)\b/i.test(text)) return "lab";
    if (/\b(term\s*final|final\s*exam|midterm|exam)\b/i.test(text)) return "exam";
    if (/\b(assignment|homework|hw|report|submission|submit|task|deadline|due)\b/i.test(text)) return "assignment";
    return allDay ? "assignment" : "other";
  }

  function parseIcs(icsText, options = {}) {
    const lines = unfoldLines(icsText);
    const bounds = (options.termStart !== undefined || options.termEnd !== undefined)
      ? validateTermRange(options.termStart, options.termEnd)
      : inferTermBounds({}, { today: options.today });
    const { termStart, termEnd } = bounds;
    const courses = Array.isArray(options.courses) ? options.courses : [];
    const defaultCourse = typeof options.defaultCourse === "string" && options.defaultCourse.trim()
      ? options.defaultCourse.trim().slice(0, MAX_COURSE_LEN)
      : "General";
    const clipNonRecurring = options.clipNonRecurring === true;

    let sawCalendar = false;
    const stack = [];
    const vtimezones = new Map();
    let curTzId = "";
    let curVEvent = null;
    const rawEvents = [];
    const warnings = [];

    for (const line of lines) {
      const parsed = parseContentLine(line);
      if (!parsed) continue;
      const { name, params, value } = parsed;

      if (name === "BEGIN") {
        const comp = value.trim().toUpperCase();
        if (comp === "VCALENDAR") sawCalendar = true;
        stack.push(comp);
        if (comp === "VTIMEZONE") {
          curTzId = "";
        } else if (comp === "VEVENT" && stack.length === 2 && stack[0] === "VCALENDAR") {
          if (rawEvents.length >= MAX_VEVENTS) {
            throw new Error("The .ics file exceeds the " + MAX_VEVENTS + " VEVENT safety limit.");
          }
          curVEvent = {
            uid: "",
            summary: "",
            location: "",
            description: "",
            categories: "",
            dtstart: null,
            dtend: null,
            rrule: "",
            exdates: [],
            buetCourse: "",
            buetType: "",
          };
        }
        continue;
      }

      if (name === "END") {
        const comp = value.trim().toUpperCase();
        const top = stack.pop();
        if (comp === "VEVENT" && top === "VEVENT" && stack.length === 1 && curVEvent) {
          rawEvents.push(curVEvent);
          curVEvent = null;
        } else if (comp === "VTIMEZONE") {
          curTzId = "";
        }
        continue;
      }

      const currentComp = stack[stack.length - 1];
      if (stack.includes("VTIMEZONE")) {
        if (currentComp === "VTIMEZONE" && name === "TZID") {
          curTzId = unescapeText(value, true);
        } else if ((currentComp === "STANDARD" || currentComp === "DAYLIGHT") && name === "TZOFFSETTO" && curTzId) {
          const offsetMin = parseUtcOffsetMinutes(value);
          if (offsetMin !== null && !vtimezones.has(curTzId)) {
            vtimezones.set(curTzId, offsetMin);
          }
        }
        continue;
      }

      // Ignore VALARM or other nested subcomponents inside VEVENT.
      if (currentComp !== "VEVENT" || !curVEvent) continue;

      if (name === "UID") curVEvent.uid = unescapeText(value, true).slice(0, 200);
      else if (name === "SUMMARY") curVEvent.summary = unescapeText(value, true).slice(0, MAX_TITLE_LEN);
      else if (name === "LOCATION") curVEvent.location = unescapeText(value, true).slice(0, MAX_PLACE_LEN);
      else if (name === "DESCRIPTION") curVEvent.description = unescapeText(value, false).slice(0, MAX_TEXT_LEN);
      else if (name === "CATEGORIES") curVEvent.categories = unescapeText(value, true).slice(0, 200);
      else if (name === "DTSTART") curVEvent.dtstart = { value, params };
      else if (name === "DTEND") curVEvent.dtend = { value, params };
      else if (name === "RRULE") curVEvent.rrule = value.trim();
      else if (name === "EXDATE") {
        for (const item of value.split(",")) {
          if (item.trim()) curVEvent.exdates.push({ value: item.trim(), params });
        }
      } else if (name === "X-BUET-COURSE") {
        curVEvent.buetCourse = unescapeText(value, true).slice(0, MAX_COURSE_LEN);
      } else if (name === "X-BUET-TYPE") {
        curVEvent.buetType = unescapeText(value, true).slice(0, 24);
      }
    }

    if (!sawCalendar) {
      throw new Error("Not a valid .ics calendar file (missing VCALENDAR).");
    }

    const events = [];
    for (let i = 0; i < rawEvents.length; i++) {
      const raw = rawEvents[i];
      if (!raw.dtstart) {
        warnings.push("Skipped VEVENT #" + (i + 1) + " because DTSTART is missing.");
        continue;
      }
      const dtstart = parseIcsDateTime(raw.dtstart.value, raw.dtstart.params, vtimezones);
      if (dtstart.tzUnknown) {
        warnings.push("Unknown timezone '" + raw.dtstart.params.TZID + "' treated as local Asia/Dhaka time.");
      }
      let endTime = "";
      if (raw.dtend) {
        try {
          const dtend = parseIcsDateTime(raw.dtend.value, raw.dtend.params, vtimezones);
          const beforeStart = dtend.date < dtstart.date ||
            (dtend.date === dtstart.date && !dtend.allDay && !dtstart.allDay && dtend.time < dtstart.time);
          if (beforeStart) {
            warnings.push("Ignored DTEND earlier than DTSTART on VEVENT #" + (i + 1) + ".");
          } else if (!dtend.allDay) {
            endTime = dtend.time;
          }
        } catch {
          // Ignore malformed DTEND on import; start date/time is sufficient.
        }
      }

      const exdates = new Set();
      for (const ex of raw.exdates) {
        try { exdates.add(parseIcsDateTime(ex.value, ex.params, vtimezones).date); } catch {}
      }

      const title = raw.summary || "Calendar Event";
      const course = detectCourse(raw, courses, defaultCourse);
      const type = detectEventType(raw, dtstart.allDay);

      let occurrenceDates;
      let recurring = false;
      if (raw.rrule) {
        recurring = true;
        const rule = parseRrule(raw.rrule, vtimezones);
        const expanded = expandRrule(dtstart, rule, exdates, termStart, termEnd);
        if (expanded.unsupportedFreq) {
          warnings.push("RRULE frequency '" + expanded.unsupportedFreq + "' is not expanded automatically; kept base date if within term.");
        }
        occurrenceDates = expanded.dates;
      } else {
        occurrenceDates = (!clipNonRecurring || (dtstart.date >= termStart && dtstart.date <= termEnd))
          ? [dtstart.date]
          : [];
      }

      for (const occDate of occurrenceDates) {
        if (events.length >= MAX_OCCURRENCES) {
          warnings.push("Stopped after " + MAX_OCCURRENCES + " expanded events.");
          return { events, warnings, rawCount: rawEvents.length, termStart, termEnd };
        }
        events.push({
          uid: raw.uid,
          course,
          type,
          title,
          date: occDate,
          time: dtstart.allDay ? "" : dtstart.time,
          endTime,
          place: raw.location,
          allDay: dtstart.allDay,
          recurring,
        });
      }
    }

    return { events, warnings, rawCount: rawEvents.length, termStart, termEnd };
  }

  function dedupKey(ev) {
    return [
      normText(ev?.course),
      EVENT_TYPES.includes(ev?.type) ? ev.type : "other",
      normText(ev?.title),
      String(ev?.date || "").trim(),
      String(ev?.time || "").trim(),
      normText(ev?.place),
    ].join("\u0000");
  }

  function markDuplicates(importedEvents, existingEvents = []) {
    if (!Array.isArray(importedEvents)) throw new Error("Imported events must be an array.");
    if (!Array.isArray(existingEvents)) throw new Error("Existing events must be an array.");
    const seen = new Set(existingEvents.map(dedupKey));
    return importedEvents.map(ev => {
      const key = dedupKey(ev);
      const duplicate = seen.has(key);
      if (!duplicate) seen.add(key);
      return { ...ev, duplicate };
    });
  }

  function applyImportedEvents(selectedEvents, options = {}) {
    if (!Array.isArray(selectedEvents)) throw new Error("Selected events must be an array.");
    const addEvent = options.addEvent;
    if (typeof addEvent !== "function") {
      throw new Error("Planner event add function is not available.");
    }
    const existing = Array.isArray(options.existingEvents) ? options.existingEvents : [];
    const seen = new Set(existing.map(dedupKey));

    let added = 0;
    let skipped = 0;
    let failed = 0;

    for (let i = 0; i < selectedEvents.length; i++) {
      const item = selectedEvents[i];
      if (!isRecord(item)) throw new Error("Imported event #" + (i + 1) + " must be an object.");
      const course = typeof item.course === "string" && item.course.trim()
        ? item.course.trim().slice(0, MAX_COURSE_LEN)
        : "General";
      if (!EVENT_TYPES.includes(item.type)) {
        throw new Error("Imported event #" + (i + 1) + " has an unsupported type.");
      }
      const type = item.type;
      const title = typeof item.title === "string" ? item.title.trim().slice(0, MAX_TITLE_LEN) : "";
      if (!title) throw new Error("Imported event #" + (i + 1) + " is missing a title.");
      const dateStr = parseYmd(item.date, "Imported event #" + (i + 1) + " date").ymd;
      const timeStr = item.time === undefined || item.time === null || item.time === ""
        ? ""
        : parseHm(item.time, "Imported event #" + (i + 1) + " time").hm;
      const place = typeof item.place === "string" ? item.place.trim().slice(0, MAX_PLACE_LEN) : "";

      const normalized = { course, type, title, date: dateStr, time: timeStr, place };
      const key = dedupKey(normalized);
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      const ok = addEvent(course, type, title, dateStr, timeStr, place);
      if (ok) {
        seen.add(key);
        added += 1;
      } else {
        failed += 1;
      }
    }
    return { added, skipped, failed };
  }

  // Collect the active semester for Google Calendar.
  function readActiveData() {
    const sem = window.BUET_CATALOG?.active?.() ||
      (typeof BSDStore !== "undefined" && BSDStore.getItem("bsd_active_sem_v1")) || "L1T1";
    const semMeta = window.BUET_CATALOG?.SEMESTERS?.[sem];
    const state = window.__BSD_TEST__?.getState?.() || { routine: [], events: [], marks: [], assignments: [] };
    const changes = window.PlannerTools?.getBackup?.()?.changes || [];
    const courses = semMeta?.courses || [];
    const sessionalWork = window.Sessional
      ? courses.flatMap(c => window.Sessional.workFor(sem, c.code) || [])
      : [];
    return {
      sem,
      semLabel: semMeta?.label || sem,
      courses,
      routine: state.routine || [],
      events: state.events || [],
      marks: state.marks || [],
      assignments: state.assignments || [],
      changes,
      sessionalWork,
    };
  }

  function buildGoogleEvents(data, options) {
    const events = [];
    buildIcs(data, options, lines => {
      const event = { recurrence: [] };
      for (const line of lines) {
        const { name, params, value } = parseContentLine(line);
        if (name === "UID") event.uid = value;
        if (name === "SUMMARY") event.summary = unescapeText(value);
        if (name === "DESCRIPTION") event.description = unescapeText(value);
        if (name === "LOCATION") event.location = unescapeText(value);
        if (name === "RRULE" || name === "EXDATE") event.recurrence.push(line);
        if (name === "DTSTART" || name === "DTEND") {
          const { date, time, allDay } = parseIcsDateTime(value, params);
          event[name === "DTSTART" ? "start" : "end"] = allDay
            ? { date }
            : { dateTime: date + "T" + time + ":00+06:00", timeZone: TIMEZONE };
        }
      }
      if (!event.recurrence.length) delete event.recurrence;
      events.push(event);
    });
    return events;
  }

  window.CalendarSync = Object.freeze({
    TIMEZONE,
    UTC_OFFSET_MINUTES,
    MAX_ICS_CHARS,
    MAX_VEVENTS,
    MAX_OCCURRENCES,
    MAX_TERM_DAYS,
    CATEGORIES,
    EVENT_TYPES,
    DEFAULT_DURATIONS_MIN,
    parseYmd,
    parseHm,
    shiftYmd,
    diffDays,
    dayOfWeek,
    dhakaToday,
    inferTermBounds,
    utf8ByteLength,
    foldLine,
    unfoldLines,
    escapeText,
    unescapeText,
    buildIcs,
    buildGoogleEvents,
    googleEventsForActiveTerm: () => buildGoogleEvents(readActiveData()),
    parseIcs,
    markDuplicates,
    applyImportedEvents,
  });

})();
