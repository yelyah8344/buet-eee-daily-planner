// Offline natural-language reader for the assistant. No model, no network:
// it fixes typos against a small vocabulary, then pulls the pieces it needs
// (course, date, time, score, test slot, title) out of the sentence in any
// order. Returns planner actions, a direct answer, or one follow-up question.
(function () {
  "use strict";

  const DAYS = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
  const MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august",
    "september", "october", "november", "december"];
  const NUMBER_WORDS = {one: 1, two: 2, three: 3, four: 4, five: 5, first: 1, second: 2, third: 3, fourth: 4, fifth: 5,
    "1st": 1, "2nd": 2, "3rd": 3, "4th": 4, "5th": 5};

  // Shorthand that is too far from the real word for typo correction.
  const SHORTHAND = {
    tmrw: "tomorrow", tmr: "tomorrow", tmrow: "tomorrow", tmrrw: "tomorrow", "2moro": "tomorrow", "2morrow": "tomorrow",
    tomo: "tomorrow", tom: "tomorrow", tdy: "today", "2day": "today", tonite: "tonight", tonight: "today",
    hw: "homework", asgn: "assignment", assgn: "assignment", assn: "assignment", asmt: "assignment", assign: "assignment",
    lec: "lecture", cls: "class", clas: "class", sched: "schedule", resched: "reschedule",
    pls: "please", plz: "please", pl: "please", nxt: "next", wk: "week",
    whats: "what is", "what's": "what is", wats: "what is", wat: "what", wht: "what", whn: "when",
    "when's": "when is", "where's": "where is", "i've": "i have", "dont": "do not", "don't": "do not",
    min: "minutes", mins: "minutes", minute: "minutes", hr: "hours", hrs: "hours", hour: "hours", h: "hours",
    mon: "monday", tue: "tuesday", tues: "tuesday", wed: "wednesday", thu: "thursday", thur: "thursday",
    thurs: "thursday", fri: "friday", sat: "saturday", sun: "sunday",
    jan: "january", feb: "february", mar: "march", apr: "april", jun: "june", jul: "july", aug: "august",
    sep: "september", sept: "september", oct: "october", nov: "november", dec: "december",
    canceled: "cancelled", cancel: "cancel", postponed: "postpone", rescheduled: "reschedule", moved: "move",
    sessional: "lab", practical: "lab", outta: "out of", u: "you", r: "are", ur: "your",
  };

  // Words worth snapping a typo to. Course-name words are added per call.
  const VOCAB = [
    "add", "schedule", "record", "log", "enter", "save", "update", "change", "set", "put", "register", "create", "make", "note",
    "cancel", "cancelled", "move", "reschedule", "postpone", "prepone", "shift", "delay",
    "class", "classes", "lecture", "extra", "makeup", "routine",
    "assignment", "assignments", "homework", "report", "submission", "submit", "project", "deadline", "deadlines", "due",
    "mark", "marks", "score", "scored", "got", "obtained", "received", "earned", "result", "results",
    "test", "tests", "quiz", "exam", "exams", "lab",
    "today", "tomorrow", "yesterday", "every", "next", "this", "coming", "week", "weekly", "after",
    ...DAYS, ...MONTHS, "minutes", "hours", "from", "until", "till", "between", "room",
    "what", "when", "where", "which", "show", "list", "tell", "have", "upcoming", "pending", "remaining", "left", "please",
    "hello", "help", "thanks",
  ];
  const VOCAB_SET = new Set(VOCAB);

  // Plain English and BUET words that must never be "corrected".
  const KEEP = new Set(("a an the i me my mine you your it its is are was were be been am do does did done have has had " +
    "to of in on at for by with from and or but not no so as if then than that this these those there here " +
    "what when where who which why how can could would will shall should may might must please pls " +
    "out up down off over into onto per about any all some each my our we us they them he she his her " +
    "ct cts lab labs quiz eee cse me ce math hum phy chem ece oab ipe ws name called titled named due also " +
    "set get got sit sat run ran new old one two three four five six seven eight nine ten each other " +
    "problem problems sheet chapter chapters part page pages read reading write writing study notes").split(/\s+/));

  function distance(a, b) {
    if (Math.abs(a.length - b.length) > 2) return 3;
    const d = Array.from({length: a.length + 1}, (_, i) => [i, ...Array(b.length).fill(0)]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[a.length][b.length];
  }

  // Snap one lowercase word to the vocabulary when it is a near miss.
  function correctWord(word, vocab) {
    if (SHORTHAND[word]) return SHORTHAND[word];
    if (!/^[a-z]+$/.test(word) || word.length < 4 || KEEP.has(word) || vocab.has(word)) return word;
    const limit = word.length >= 7 ? 2 : 1;
    let best = null, bestScore = limit + 1, tie = false;
    for (const candidate of vocab) {
      if (Math.abs(candidate.length - word.length) > limit) continue;
      const score = distance(word, candidate);
      if (score < bestScore) { best = candidate; bestScore = score; tie = false; }
      else if (score === bestScore && candidate !== best) tie = true;
    }
    return best && !tie ? best : word;
  }

  // Tokens keep the user's original spelling (for titles) next to the fixed one.
  function tokenize(text, vocab) {
    const spaced = text.replace(/[‘’]/g, "'").replace(/[“”]/g, '"')
      .replace(/([A-Za-z])(\d)/g, "$1 $2").replace(/(\d)(?!(?:st|nd|rd|th|am|pm|a\.m|p\.m)\b)([A-Za-z])/g, "$1 $2")
      .replace(/([,!?()])/g, " $1 ");
    const tokens = [];
    for (const raw of spaced.split(/\s+/)) {
      const orig = raw.replace(/^[.,!?()"']+|[.,!?()"']+$/g, "");
      if (!orig) continue;
      const fixed = correctWord(orig.toLowerCase(), vocab);
      fixed.split(" ").forEach((word, i) => tokens.push({orig: i ? "" : orig, word}));
    }
    let at = 0;
    for (const token of tokens) { token.start = at; at += token.word.length + 1; }
    return tokens;
  }

  const iso = (y, m, d) => [y, String(m).padStart(2, "0"), String(d).padStart(2, "0")].join("-");
  function shift(date, days) {
    const [y, m, d] = date.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d + days));
    return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  }
  const validDate = date => {
    const [y, m, d] = date.split("-").map(Number);
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  };
  const weekdayOf = date => new Date(date + "T12:00Z").getUTCDay();
  const toMinutes = value => Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const fromMinutes = total => String(Math.floor(total / 60)).padStart(2, "0") + ":" + String(total % 60).padStart(2, "0");

  // A clock time. Without am/pm, BUET hours decide: 8-11 is morning, 12-7 is afternoon.
  function clock(hour, minute, meridiem) {
    let h = Number(hour);
    const m = Number(minute || 0);
    if (h > 23 || m > 59) return null;
    const period = (meridiem || "").replace(/\./g, "");
    if (period) {
      if (h < 1 || h > 12) return null;
      h = h % 12 + (period === "pm" ? 12 : 0);
    } else if (h >= 1 && h <= 7) h += 12;
    return fromMinutes(h * 60 + m);
  }

  // Remove every match of re from the working text, blanking the span so
  // token offsets stay valid, and hand each match to fn.
  function take(state, re, fn) {
    state.text = state.text.replace(re, (...args) => {
      const match = args[0];
      const named = typeof args[args.length - 1] === "object";
      const groups = named ? args[args.length - 1] : {};
      const offset = args[args.length - (named ? 3 : 2)];
      if (fn(groups, match, offset) === false) return match;
      for (const token of state.tokens) {
        if (token.start >= offset && token.start < offset + match.length) token.used = true;
      }
      return " ".repeat(match.length);
    });
  }

  function courseWords(course) {
    return course.name.toLowerCase().replace(/\blaboratory\b/g, "lab").split(/[^a-z0-9]+/)
      .filter(word => word && !["and", "of", "the", "for", "in"].includes(word))
      .map(word => ({i: "1", ii: "2", iii: "3", iv: "4"})[word] || word);
  }

  function findCourse(state, courses) {
    const words = new Set(state.tokens.map(t => t.word));
    const depts = [...new Set(courses.map(c => c.code.split(/\s+/)[0].toLowerCase()))];
    let found = null, problem = null;
    take(state, /\b(?<dept>[a-z]{2,5})\s*-?\s*(?<num>\d{3})\b/g, ({dept, num}) => {
      if (found) return false;
      const near = depts.find(d => d === dept) || (!KEEP.has(dept) && depts.find(d => dept.length > 2 && distance(d, dept) === 1));
      if (!near) return false;
      found = courses.find(c => c.code.replace(/\s+/g, "").toLowerCase() === near + num);
      if (!found) problem = near.toUpperCase() + " " + num + " isn’t one of this semester’s courses.";
      return !!found;
    });
    if (found || problem) return {course: found, problem};
    take(state, /(?<![\d:./-])\b(?<num>\d{3})\b(?![:./-]\d)/g, ({num}) => {
      if (found) return false;
      const hits = courses.filter(c => c.code.endsWith(num));
      if (hits.length === 1) found = hits[0];
      return hits.length === 1;
    });
    if (found) return {course: found};
    // By name: every name word present, roman numerals as digits.
    const wantLab = words.has("lab");
    const scored = courses.map(course => {
      const name = courseWords(course);
      const text = name.filter(w => !/^\d$/.test(w) && w !== "lab");
      const number = name.find(w => /^\d$/.test(w));
      const hit = text.filter(w => words.has(w));
      if (!text.length || (hit.length < text.length && !hit.some(w => !GENERIC.has(w)))) return null;
      if (number && !words.has(number) && courses.some(o => o !== course && courseWords(o).join(" ").replace(/ \d( |$)/, "$1") ===
        name.join(" ").replace(/ \d( |$)/, "$1"))) return {course, score: 0};
      return {course, score: hit.length + (number && words.has(number) ? 1 : 0) +
        (/laboratory/i.test(course.name) === wantLab ? 0.5 : 0)};
    }).filter(Boolean).sort((a, b) => b.score - a.score);
    if (!scored.length) return {};
    if (scored[0].score === 0 || (scored[1] && scored[1].score === scored[0].score)) {
      return {problem: "Which course do you mean: " + scored.filter(s => s.score === scored[0].score || !scored[0].score)
        .map(s => s.course.code + " " + s.course.name).join(" or ") + "?"};
    }
    const used = new Set([...courseWords(scored[0].course)]);
    for (const token of state.tokens) if (used.has(token.word) && token.word !== "lab") token.used = true;
    return {course: scored[0].course};
  }

  function findDates(state, ctx) {
    const dates = [];
    const add = (date, offset, extra = {}) => validDate(date) && dates.push({date, offset, ...extra,
      to: /\b(?:to|till|until|into)\s*$/.test(state.text.slice(0, offset))});
    const dayAlt = DAYS.join("|");
    const monthAlt = MONTHS.join("|");
    const yearFor = (m, d) => {
      const year = Number(ctx.today.slice(0, 4));
      const candidate = iso(year, m, d);
      return candidate < shift(ctx.today, -60) ? iso(year + 1, m, d) : candidate;
    };
    take(state, /\b(?<y>\d{4})-(?<m>\d{1,2})-(?<d>\d{1,2})\b/g, ({y, m, d}, _, at) => add(iso(y, m, d), at));
    take(state, new RegExp(String.raw`\b(?<d>\d{1,2})\s*(?:st|nd|rd|th)?\s+(?:of\s+)?(?<mon>${monthAlt})(?:\s+(?<y>\d{4}))?\b`, "g"),
      ({d, mon, y}, _, at) => add(y ? iso(y, MONTHS.indexOf(mon) + 1, d) : yearFor(MONTHS.indexOf(mon) + 1, d), at));
    take(state, new RegExp(String.raw`\b(?<mon>${monthAlt})\s+(?<d>\d{1,2})(?:st|nd|rd|th)?(?:,?\s+(?<y>\d{4}))?\b`, "g"),
      ({d, mon, y}, _, at) => add(y ? iso(y, MONTHS.indexOf(mon) + 1, d) : yearFor(MONTHS.indexOf(mon) + 1, d), at));
    take(state, /\b(?:the\s+)?day after tomorrow\b/g, (_, __, at) => add(shift(ctx.today, 2), at));
    take(state, /\bin\s+(?<n>\d{1,2})\s+days?\b/g, ({n}, _, at) => add(shift(ctx.today, Number(n)), at));
    take(state, /\b(?<w>today|tomorrow|yesterday)(?:'s|s)?\b/g, ({w}, _, at) =>
      add(shift(ctx.today, w === "today" ? 0 : w === "tomorrow" ? 1 : -1), at));
    take(state, new RegExp(String.raw`\b(?:(?<every>every|each)\s+)?(?<which>next|this|coming)?\s*(?<day>${dayAlt})(?<plural>s)?\b`, "g"),
      ({every, which, day, plural}, _, at) => {
        const target = DAYS.indexOf(day);
        const ahead = (target - weekdayOf(ctx.today) + 7) % 7;
        const recurring = !!every || (!!plural && !which);
        add(shift(ctx.today, ahead || (which === "this" ? 0 : 7)), at, {weekday: target, recurring});
      });
    return dates.sort((a, b) => a.offset - b.offset);
  }

  function findScore(state) {
    let score = null;
    take(state, /(?<![\d:-])\b(?<earned>\d+(?:\.\d+)?)\s*(?:\/|out of|of)\s*(?<total>\d+(?:\.\d+)?)\b/g, ({earned, total}) => {
      if (score) return false;
      score = {earned: Number(earned), total: Number(total)};
    });
    return score;
  }

  function findSlot(state) {
    let slot = null;
    const num = String.raw`(?<n>\d|one|two|three|four|five)`;
    const kinds = String.raw`(?<kind>ct|class test|lab test|lab quiz|quiz|test)`;
    const ord = String.raw`(?<o>first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th)`;
    for (const re of [
      new RegExp(String.raw`\b${kinds}\s*(?:no\.?|number|#|-)?\s*${num}\b`, "g"),
      new RegExp(String.raw`\b${ord}\s+${kinds}\b`, "g"),
    ]) {
      take(state, re, ({kind, n, o}) => {
        if (slot) return false;
        const number = NUMBER_WORDS[n] || NUMBER_WORDS[o] || Number(n);
        if (kind === "quiz" || kind === "lab quiz") slot = {title: (kind === "quiz" ? "Quiz " : "Lab quiz ") + number};
        else slot = {slotKind: kind === "lab test" ? "lab" : "ct", slotNumber: number, plainTest: kind === "test"};
      });
    }
    return slot;
  }

  function findTimes(state) {
    const T = (p) => String.raw`(?<${p}h>\d{1,2})(?:[:.](?<${p}m>\d{2}))?\s*(?<${p}p>[ap]\.?m\.?)?`;
    const times = [];
    take(state, new RegExp(String.raw`(?:\b(?:from|between)\s+)?\b${T("a")}\s*(?:-|–|to|till|until|and)\s*${T("b")}(?![\d/])`, "g"),
      (g, match, at) => {
        if (/\band\b/.test(match) && !/between/.test(match)) return false;
        let ap = g.ap?.replace(/\./g, ""), bp = g.bp?.replace(/\./g, "");
        if (!ap && bp && Number(g.ah) <= Number(g.bh) && Number(g.ah) !== 12) ap = bp;
        const start = clock(g.ah, g.am, ap), end = clock(g.bh, g.bm, bp);
        if (!start || !end) return false;
        times.push({start, end, offset: at, to: false});
      });
    take(state, new RegExp(String.raw`(?:\b(?<lead>at|from|to|by|@|starting|start)\s+)?\b${T("c")}(?![\d/])`, "g"), (g, match, at) => {
      if (!g.lead && !g.cp && !g.cm) return false;
      const start = clock(g.ch, g.cm, g.cp?.replace(/\./g, ""));
      if (!start) return false;
      times.push({start, offset: at, to: g.lead === "to"});
    });
    let minutes = 0;
    take(state, /\b(?:for\s+)?(?:(?<n>\d+(?:\.\d+)?)|an?|one)\s*(?<unit>minutes|hours)\b|\bhalf an hours?\b/g, ({n, unit}, match) => {
      minutes = /half/.test(match) ? 30 : Math.round((n ? Number(n) : 1) * (unit === "hours" ? 60 : 1));
    });
    return {times: times.sort((a, b) => a.offset - b.offset), minutes};
  }

  function findRoom(state, courses) {
    let room;
    const codes = new Set(courses.map(c => c.code.replace(/\s+/g, "").toLowerCase()));
    take(state, /\b(?:in\s+|at\s+)?room\s+(?<r>[a-z]{0,5}\s*-?\s*\d{1,4}[a-z]?)\b|\b(?:in|at)\s+(?<b>[a-z]{2,5})\s*-?\s*(?<n>\d{2,4})\b/g,
      ({r, b, n}, match) => {
        if (room) return false;
        if (b && (codes.has(b + n) || /^(?:ct|test|quiz|lab)$/.test(b))) return false;
        const original = state.tokens.filter(t => t.start >= state.text.indexOf(match) && !t.used);
        room = r ? r.toUpperCase().replace(/\s+/g, " ").trim() : b.toUpperCase() + " " + n;
        void original;
      });
    return room;
  }

  const GENERIC = new Set(["engineering", "electrical", "electronic", "electronics", "circuit", "circuits", "system", "systems",
    "introduction", "fundamentals", "basic", "applied", "analysis", "design", "theory"]);

  const has = (words, list) => list.some(w => words.has(w));

  function understandClause(text, ctx, quoted) {
    const courses = ctx.courses || [];
    const vocab = new Set([...VOCAB_SET, ...courses.flatMap(c => courseWords(c).filter(w => w.length > 3))]);
    const tokens = tokenize(text, vocab);
    const words = new Set(tokens.map(t => t.word));
    const state = {tokens, text: tokens.map(t => t.word).join(" ")};
    const leadToken = tokens.find(t => !["please", "can", "could", "would", "will", "you", "kindly", "hey", "ok", "okay", "i", "want", "to", "need"].includes(t.word));
    const lead = leadToken?.word || "";

    const dates = findDates(state, ctx);
    const score = findScore(state);
    const slot = findSlot(state);
    const room = findRoom(state, courses);
    const {course, problem} = findCourse(state, courses);
    const {times, minutes} = findTimes(state);

    const markWords = has(words, ["mark", "marks", "score", "scored", "got", "obtained", "received", "earned", "record", "log", "result"]);
    const cancelWords = has(words, ["cancel", "cancelled", "off"]) || /\bno (?:class|lecture)\b/.test(state.text) || /\bwon'?t be (?:a )?class\b/.test(text.toLowerCase());
    const moveWords = has(words, ["move", "reschedule", "postpone", "prepone", "shift", "delay"]) ||
      (words.has("change") && has(words, ["class", "lecture"]));
    const assignmentWords = has(words, ["assignment", "homework", "report", "submission", "submit", "project", "deadline", "due"]);
    const classWords = has(words, ["class", "classes", "lecture", "extra", "makeup", "routine"]);
    const editVerb = ["add", "schedule", "record", "log", "enter", "save", "update", "change", "set", "put", "register", "create",
      "make", "note", "cancel", "move", "reschedule", "postpone", "shift", "got", "scored", "obtained", "earned", "received"].includes(lead);
    const question = !editVerb && (/\?\s*$/.test(text) || ["what", "when", "where", "which", "show", "list", "tell", "do", "does",
      "is", "are", "any", "how", "whats", "hello", "hi", "hey", "help", "next", "thanks"].includes(lead));

    if (editVerb) leadToken.used = true;
    const looksLikeEdit = editVerb || score || times.length || moveWords || cancelWords ||
      (assignmentWords && dates.length && !question) || (slot && (markWords || /\b\d+(?:\.\d+)?\b/.test(state.text) || dates.length) && !question);
    if (question || !looksLikeEdit) {
      return answer(state, words, dates, course, ctx);
    }

    const need = question => ({ask: question});
    if (problem) return need(problem);

    // Marks
    if (score || (markWords && slot)) {
      let earned = score?.earned, total = score?.total;
      if (earned == null) {
        const lone = state.text.match(/(?<![\d:])\b(\d+(?:\.\d+)?)\b(?![:\d])/);
        if (lone) earned = Number(lone[1]);
      }
      if (!course) return need("Which course was that mark for? Give the course code, like EEE 205.");
      if (earned == null) return need("What mark did you get?");
      let title = slot?.title;
      if (!slot) {
        const rest = leftover(state, quoted, ["mark", "marks", "score", "scored", "got", "record", "log", "result", "for", "in", "on", "my", "a", "an", "the", "i", "of"]);
        if (!rest) return need("Which test was that? For example CT 1, lab test 2 or quiz 3.");
        title = rest;
      }
      const action = {type: "record_mark", course: course.code, earned};
      if (slot?.slotKind) {
        if (slot.plainTest && (course.labCount || 0) > 0 && !(course.ctCount > 0)) slot.slotKind = "lab";
        Object.assign(action, {slotKind: slot.slotKind, slotNumber: slot.slotNumber});
      } else action.title = title;
      if (total != null) action.total = total;
      return {actions: [action]};
    }

    // Cancel / move an existing class
    if (cancelWords || moveWords) {
      if (!course) return need("Which course’s class? Give the course code, like EEE 205.");
      const toDate = dates.find(d => d.to);
      const fromDate = dates.find(d => d !== toDate);
      const originalTime = times.length > 1 || (times.length === 1 && cancelWords) ? times[0] : null;
      const upcoming = (ctx.classes || []).filter(c => c.course === course.code &&
        (!fromDate || c.date === fromDate.date) && (!originalTime || c.start === originalTime.start) &&
        (c.date > ctx.today || c.start >= (ctx.now || "00:00") || fromDate));
      const original = upcoming[0];
      if (!original) {
        return need("I couldn’t find an upcoming " + course.code + " class" + (fromDate ? " on " + fromDate.date : "") +
          ". Which date is it on?");
      }
      const base = {course: course.code, originalDate: original.date, originalStart: original.start};
      if (cancelWords && !moveWords) return {actions: [{type: "cancel_class", ...base}], notes: noteFor(original, fromDate)};
      const target = times.length > 1 ? times[times.length - 1] : times.find(t => !originalTime || t !== originalTime);
      const action = {type: "move_class", ...base};
      if (toDate) action.date = toDate.date;
      else if (fromDate && !target && !room) action.date = fromDate.date;
      if (target) {
        action.start = target.start;
        const length = toMinutes(original.end) - toMinutes(original.start);
        action.end = target.end || fromMinutes(toMinutes(target.start) + (minutes || length));
      }
      if (room) action.room = room;
      if (action.date == null && action.start == null && action.room == null) {
        return need("Where should I move the " + course.code + " class on " + original.date + "? Give a new date, time or room.");
      }
      if (action.date == null) action.date = original.date;
      return {actions: [action], notes: noteFor(original, fromDate)};
    }

    // Assignments and scheduled tests
    if (assignmentWords || (slot && !times.length && dates.length) || (slot && dates.length && !classWords)) {
      if (!course) return need("Which course is it for? Give the course code, like EEE 205.");
      const date = dates[dates.length - 1]?.date;
      if (slot && !assignmentWords) {
        if (!date) return need("What date is " + course.code + " " + (slot.title || "the test") + "?");
        const action = {type: "schedule_assessment", course: course.code, date};
        if (slot.slotKind) Object.assign(action, {slotKind: slot.slotKind, slotNumber: slot.slotNumber});
        else action.title = slot.title;
        if (times[0]) action.start = times[0].start;
        if (room) action.room = room;
        return {actions: [action]};
      }
      if (!date) return need("When is the " + course.code + " assignment due?");
      const title = quoted || leftover(state, null, ["assignment", "homework", "due", "deadline", "submit", "submission", "by", "on", "for",
        "is", "the", "a", "an", "my", "new", "called", "titled", "named", "of", "to"]) ||
        (words.has("report") ? "Report" : words.has("project") ? "Project" : words.has("homework") ? "Homework" : "Assignment");
      return {actions: [{type: "add_assignment", course: course.code, title, date}]};
    }

    // New classes
    if (classWords || times.length) {
      if (!course) return need("Which course is the class for? Give the course code, like EEE 205.");
      if (!times.length) return need("What time is the " + course.code + " class? For example 10am to 10:50.");
      const when = dates[0];
      if (!when) return need("Which day is the " + course.code + " class? Say a date, a weekday, or “every Monday”.");
      const start = times[0].start;
      const assumed = !times[0].end && !minutes;
      const end = times[0].end || fromMinutes(toMinutes(start) + (minutes || (/laboratory/i.test(course.name) ? 150 : 50)));
      const action = when.recurring
        ? {type: "add_class", course: course.code, recurring: true, weekday: when.weekday, start, end}
        : {type: "add_class", course: course.code, date: when.date, recurring: false, weekday: -1, start, end};
      if (room) action.room = room;
      return {actions: [action], notes: assumed ? ["I assumed it ends at " + end + "."] : []};
    }

    return answer(state, words, dates, course, ctx);
  }

  function noteFor(original, fromDate) {
    return fromDate ? [] : ["I used the next " + original.course + " class, on " + original.date + " at " + original.start + "."];
  }

  // Unused original words, in order, as a title.
  function leftover(state, quoted, skip) {
    if (quoted) return quoted;
    const drop = new Set([...skip, "please", "can", "you", "could", "would", "i", "have", "an", "it", "and", "with", "at", "class",
      "course", "test", "ct"]);
    const words = state.tokens.filter(t => !t.used && t.orig && !drop.has(t.word) && !/^[,.;:!?]$/.test(t.orig)).map(t => t.orig);
    return words.join(" ").trim();
  }

  // Questions the planner can answer from its own data.
  function answer(state, words, dates, course, ctx) {
    const fmt = c => c.course + " " + c.start + "–" + c.end + (c.room ? " · " + c.room : "");
    const label = date => date === ctx.today ? "today" : date === shift(ctx.today, 1) ? "tomorrow" :
      DAYS[weekdayOf(date)][0].toUpperCase() + DAYS[weekdayOf(date)].slice(1, 3) + " " + date.slice(5);
    const classes = (ctx.classes || []).filter(c => !course || c.course === course.code);
    const asksDue = has(words, ["due", "deadline", "deadlines", "assignment", "assignments", "homework", "test", "tests", "exam",
      "exams", "quiz", "pending", "upcoming", "ct", "cts", "submit", "submission"]);
    const asksClass = has(words, ["class", "classes", "lecture", "routine", "schedule"]);
    if (words.has("next") && (asksClass || !asksDue)) {
      const next = classes.find(c => c.date > ctx.today || c.start >= (ctx.now || "00:00"));
      return {answer: next ? "Your next " + (course ? course.code + " " : "") + "class is " + label(next.date) + ": " + fmt(next) + "."
        : "No " + (course ? course.code + " " : "") + "classes in the next two weeks."};
    }
    if (asksDue) {
      const until = dates[0]?.date || shift(ctx.today, words.has("today") ? 0 : course ? 60 : 7);
      const items = (ctx.deadlines || []).filter(d => (!course || d.course === course.code) && d.date <= until);
      if (!items.length) return {answer: "Nothing due" + (course ? " for " + course.code : "") + " through " + label(until) + "."};
      return {answer: "Due through " + label(until) + ":\n" + items.map(d => "• " + (d.date < ctx.today ? "Overdue · " : "") +
        label(d.date) + (d.time ? " " + d.time : "") + " · " + d.course + " · " + d.title).join("\n")};
    }
    if (asksClass || dates.length) {
      const date = dates[0]?.date || ctx.today;
      const list = classes.filter(c => c.date === date);
      return {answer: list.length ? "Classes " + label(date) + ":\n" + list.map(c => "• " + fmt(c)).join("\n")
        : "No " + (course ? course.code + " " : "") + "classes " + label(date) + "."};
    }
    if (has(words, ["hello", "hi", "hey", "help", "thanks"])) return {answer: HELP};
    return null;
  }

  const HELP = "I work offline and understand everyday wording, typos included. Try things like:\n" +
    "\u2022 got 17/20 in eee205 ct1\n\u2022 extra class for 207 tmrw 10-10:50\n\u2022 cancel tomorrow's 209 class\n" +
    "\u2022 move my 205 class to monday 3pm\n\u2022 eee 207 assignment problem set 4 due friday\n" +
    "\u2022 what's due this week? / when is my next class?";

  // Splits "do this and do that; then this" into clauses that start with a verb.
  function clauses(text) {
    const parts = [];
    const quotes = [];
    const masked = text.replace(/"([^"]*)"|“([^”]*)”/g, (_, a, b) => { quotes.push((a ?? b).trim()); return "\u0000" + (quotes.length - 1) + "\u0000"; });
    const verbs = "add|schedule|record|log|put|set|cancel|move|reschedule|postpone|shift|i got|got|scored|also";
    for (const part of masked.split(new RegExp(String.raw`;|\.\s+(?=[a-z])|\bthen\b|,?\s+and\s+(?=(?:please\s+)?(?:${verbs})\b)|,\s+(?=(?:${verbs})\b)`, "i"))) {
      if (!part || !part.trim()) continue;
      let quoted = null;
      const plain = part.replace(/\u0000(\d+)\u0000/g, (_, i) => { quoted = quotes[Number(i)]; return " "; });
      parts.push({text: plain.trim(), quoted});
    }
    return parts;
  }

  // ctx: {courses, today "YYYY-MM-DD", now "HH:MM", classes[], deadlines[]}
  function understand(text, ctx) {
    const pieces = clauses(String(text || "").trim());
    if (!pieces.length) return null;
    const actions = [], notes = [];
    for (const {text: clause, quoted} of pieces) {
      const result = understandClause(clause, ctx, quoted);
      if (!result) return pieces.length > 1 && actions.length ? {ask: "I didn’t understand “" + clause + "”."} : null;
      if (result.ask || result.answer) {
        if (pieces.length === 1 || (!actions.length && result.answer)) return result;
        return result.ask ? result : {ask: "I can do one question or a list of changes at a time."};
      }
      actions.push(...result.actions);
      notes.push(...(result.notes || []));
    }
    return actions.length ? {actions, notes} : null;
  }

  window.AssistantNLU = Object.freeze({understand, HELP, correctWord: w => correctWord(w, VOCAB_SET), distance});
})();
