(function () {
  "use strict";
  const byId = id => document.getElementById("assistant-" + id);
  const invoke = window.__TAURI__?.core?.invoke;
  const provider = byId("provider");
  const input = byId("prompt");
  const transcript = byId("transcript");
  const threads = new Map();
  const questions = new Map();
  const undoByThread = new Map();
  let snapshot;
  let editPlanner;
  let pending = false;
  let ready = false;

  const title = () => provider.selectedOptions[0].textContent.trim();
  const semester = () => snapshot?.().sem || "L2T2";
  const threadKey = () => semester() + ":" + provider.value;
  const thread = () => threads.get(threadKey()) || [];
  const offline = () => provider.value === "offline";
  const gemini = () => provider.value === "gemini";
  const studyGemini = () => provider.value === "study-gemini";
  const web = window.PLANNER_WEB === true;
  let accountVersion = 0;
  let availabilityCheck = 0;
  let geminiMode;
  let studyKey = false;
  let studyKeyCheck = 0;
  let modeChosen = false;

  function notice(message, error = false) {
    byId("feedback").textContent = message;
    byId("feedback").classList.toggle("assistant-error", error);
  }

  function updateControls() {
    const canSend = offline() || studyGemini() ? !!snapshot : ready;
    byId("send").disabled = pending || !canSend;
    byId("send").textContent = studyGemini() ? "Run offline" : "Send";
    byId("ask-gemini").hidden = !studyGemini();
    byId("ask-gemini").disabled = pending || !studyKey;
    byId("study-settings").hidden = !studyGemini();
    byId("clear").disabled = pending || !thread().length;
    byId("provider").disabled = pending;
    byId("undo").hidden = !undoByThread.has(threadKey());
    byId("undo").disabled = pending;
    const hideProvider = offline() || studyGemini();
    for (const id of ["assistant-settings", "assistant-options"]) {
      const el = document.getElementById(id);
      if (el) el.hidden = hideProvider;
    }
  }

  function render(extra) {
    const messages = extra ? [...thread(), extra] : thread();
    transcript.replaceChildren(...messages.map(({role, content, source}) => {
      const entry = document.createElement("article");
      entry.className = "assistant-message is-" + role;
      const label = document.createElement("strong");
      label.textContent = role === "user" ? "You" : source || title();
      const text = document.createElement("p");
      text.textContent = content;
      entry.append(label, text);
      return entry;
    }));
    byId("examples").hidden = messages.length > 0;
    transcript.hidden = !messages.length;
    transcript.scrollTop = transcript.scrollHeight;
    updateControls();
  }

  // Local AI state comes from the setup controls in Settings: it starts an installed
  // Ollama and offers the model download.
  function showSetup(s) {
    byId("local-status").textContent = s.text;
    if (!offline() && !gemini() && !studyGemini()) {
      ready = s.phase === "ready";
      byId("status").textContent = s.text;
    }
    const next = window.AISetup?.next();
    byId("setup").hidden = !next;
    if (next) byId("setup").textContent = next.label;
    updateControls();
  }

  async function checkConnection() {
    if (!window.AISetup) { byId("local-status").textContent = "Local AI needs the installed Windows planner."; return; }
    showSetup(await window.AISetup.check());
  }

  async function checkGemini() {
    const check = ++availabilityCheck;
    const result = await window.PlannerAccount?.webAssistant().catch(() => null);
    if (check !== availabilityCheck) return;
    if (result?.available && !geminiMode) {
      geminiMode = document.createElement("option");
      geminiMode.value = "gemini";
      geminiMode.textContent = "Gemini (Workspace)";
      provider.append(geminiMode);
      if (offline() && !modeChosen && !pending) {
        provider.value = "gemini";
        selectProvider();
      }
    }
  }

  async function checkStudyKey() {
    const check = ++studyKeyCheck;
    const keys = await invoke("learn_keys_status").catch(() => null);
    if (check !== studyKeyCheck) return;
    studyKey = keys?.gemini === true;
    if (studyKey && !modeChosen && !pending && !studyGemini()) {
      provider.value = "study-gemini";
      selectProvider();
    }
    if (studyGemini()) {
      byId("status").textContent = studyKey ? "" : "Connect Google Gemini in Study tutor settings to ask study questions.";
      updateControls();
    }
  }

  function accountChanged() {
    accountVersion++;
    if (geminiMode) {
      const wasGemini = gemini();
      geminiMode.remove();
      geminiMode = null;
      for (const map of [threads, questions, pendingOffline, undoByThread]) {
        for (const key of map.keys()) if (key.endsWith(":gemini")) map.delete(key);
      }
      if (wasGemini) {
        provider.value = "offline";
        selectProvider();
      }
    }
    void checkGemini();
  }

  function limitContext(context) {
    if (!context) return null;
    const bytes = new TextEncoder();
    while (bytes.encode(JSON.stringify(context)).length > 17000) {
      const lists = [context.classes, context.deadlines];
      const largest = lists.filter(list => list?.length).sort((a,b) => b.length - a.length)[0];
      if (!largest) break;
      largest.pop();
      context.truncated = true;
    }
    return context;
  }

  function editIntent(text, continuing) {
    const request = text.trim();
    const command = /^(?:(?:please|kindly)\s+|(?:can|could|would|will) you\s+|(?:i want you to|i need you to)\s+)*(?:add|schedule|record|log|enter|save|update|change|move|reschedule|cancel|set|put|correct|register)\b/i;
    const score = /^(?:i (?:got|scored|earned|received)|my (?:score|mark) (?:is|was))\b/i;
    const info = /^(?:what|when|where|which|why|how|who|show|list|explain|summarize|check|do i|did i|is there|are there|help me|never mind|stop|don.t|do not|skip|ignore)\b/i;
    return command.test(request) || score.test(request) || (continuing && !info.test(request) && !request.endsWith("?"));
  }

  function to24hTime(raw) {
    const m = String(raw || "").trim().match(/^(\d{1,2})(?::([0-5]\d))?\s*([ap]\.?m\.?)?$/i);
    if (!m) return null;
    let h = Number(m[1]);
    const min = m[2];
    const period = (m[3] || "").toLowerCase();
    if (period) {
      if (h < 1 || h > 12) return null;
      h = (h % 12) + (period.startsWith("p") ? 12 : 0);
    } else {
      if (min == null || h > 23) return null;
    }
    return String(h).padStart(2, "0") + ":" + (min || "00");
  }

  // "eee  207" -> "EEE 207": the action contract wants the catalog's exact code.
  const canonicalCourse = raw => String(raw).replace(/\s+/g, "").toUpperCase().replace(/(?=\d)/, " ");
  const CLOCK = String.raw`\d{1,2}(?::[0-5]\d)?\s*(?:[AaPp]\.?[Mm]\.?)?`;

  function explicitTestMark(text) {
    const body = text.trim().replace(/[.!]$/, "").match(
      /^(?:please\s+)?(?:record|log|enter|save|add|update|correct|change|set|put|i got|i scored|i earned|i received)\s+(?:my\s+)?(.+)$/i
    )?.[1];
    if (!body) return null;
    const score = String.raw`(?<earned>\d+(?:\.\d+)?)(?:\s*(?:/|out of)\s*(?<total>\d+(?:\.\d+)?))?`;
    const course = String.raw`(?<course>[A-Z]{2,6}\s*\d{3})`;
    const slot = String.raw`(?<kind>CT|class test|lab test)\s*#?\s*(?<index>\d+)`;
    const mark = String.raw`(?:\s+(?:mark|score))?`;
    const join = String.raw`\s+(?:to|as|is|at)\s+`;
    const target = String.raw`\s+(?:for|in|on)\s+`;
    const standalone = String.raw`(?<title>[^;]+?)`;
    const formats = [
      score + target + course + String.raw`\s+` + slot,
      score + target + slot + target + course,
      course + String.raw`\s+` + slot + mark + join + score,
      score + target + standalone
    ];
    for (const fmt of formats) {
      const m = body.match(new RegExp("^" + fmt + "$", "i"))?.groups;
      if (!m) continue;
      if (m.kind) {
        return {
          type: "record_mark", course: canonicalCourse(m.course),
          slotKind: /^lab/i.test(m.kind) ? "lab" : "ct",
          slotNumber: Number(m.index), earned: Number(m.earned),
          total: m.total == null ? undefined : Number(m.total)
        };
      }
      const cleaned = m.title.replace(/\bmy\s+/i, "").trim();
      const cMatch = cleaned.match(/\b([A-Z]{2,6}\s*\d{3})\b/i);
      if (!cMatch) return null;
      const label = cleaned.replace(cMatch[0], " ").replace(/\s+/g, " ").trim();
      if (!label || /^(?:CT|class\s*test|lab\s*test)(?:\s*#?\s*\d+)?$/i.test(label)) return null;
      return {
        type: "record_mark", course: canonicalCourse(cMatch[1]), title: label,
        earned: Number(m.earned), total: m.total == null ? undefined : Number(m.total)
      };
    }
    return null;
  }

  function explicitClass(text) {
    const body = text.trim().replace(/[.!]$/, "");
    const tools = window.PlannerTools;
    const today = tools.dateString(new Date());
    const days = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
    const resolveDate = v => {
      const l = v.toLowerCase();
      return l === "today" ? today : l === "tomorrow" ? tools.shiftDate(today, 1) : v;
    };
    const nextWeekday = name => {
      const target = days.indexOf(name.toLowerCase());
      const cur = new Date().getDay();
      return tools.shiftDate(today, (target - cur + 7) % 7 || 7);
    };
    const room = String.raw`(?:\s+(?:in|at|room)\s+(?<room>[^;,.]+))?`;
    const course = String.raw`(?<course>[A-Z]{2,6}\s*\d{3})`;
    const verb = String.raw`^(?:please\s+)?(?:add|schedule)\s+(?:(?:an?\s+)?(?:recurring\s+|make[- ]?up\s+|extra\s+)?(?:class\s+(?:for\s+)?)?)?`;
    const timeTok = String.raw`\d{1,2}(?::[0-5]\d)?\s*(?:[AaPp]\.?[Mm]\.?)?`;
    const timeRange = String.raw`(?<start>` + timeTok + String.raw`)\s*(?:to|–|-)\s*(?<end>` + timeTok + String.raw`)`;
    const patterns = [
      new RegExp(verb + course + String.raw`\s+(?:class\s+)?(?:(?:on\s+)?(?<date>\d{4}-\d{2}-\d{2}|today|tomorrow)|every\s+(?<day>Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday))\s+(?:from\s+)?` + timeRange + room + "$", "i"),
      new RegExp(verb + course + String.raw`\s+(?:class\s+)?on\s+(?<weekday>Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)\s+(?:from\s+)?` + timeRange + room + "$", "i")
    ];
    for (const pat of patterns) {
      const m = body.match(pat)?.groups;
      if (!m || /\band\b/i.test(m.room || "")) continue;
      const start = to24hTime(m.start);
      const end = to24hTime(m.end);
      if (!start || !end) continue;
      let date, recurring = false, weekday = -1;
      if (m.day) { weekday = days.indexOf(m.day.toLowerCase()); recurring = true; }
      else if (m.weekday) { weekday = days.indexOf(m.weekday.toLowerCase()); date = nextWeekday(m.weekday); }
      else if (m.date) { date = resolveDate(m.date); }
      return {
        type: "add_class", course: canonicalCourse(m.course), date, recurring, weekday,
        start, end, room: m.room
      };
    }
    return null;
  }

  function explicitClassChange(text) {
    const body = text.trim().replace(/[.!]$/, "");
    const match = body.match(new RegExp(
      String.raw`^(?:please\s+)?(?<verb>cancel|move|reschedule)\s+(?:(?:my|the)\s+)?(?<course>[A-Z]{2,6}\s*\d{3})\s+class\s+(?:on\s+)?(?<originalDate>\d{4}-\d{2}-\d{2}|today|tomorrow)(?:\s+at\s+(?<originalStart>` +
      CLOCK + String.raw`))?(?<destination>.*)$`, "i"))?.groups;
    if (!match) return null;
    const tools = window.PlannerTools;
    const today = tools.dateString(new Date());
    const date = value => value?.toLowerCase() === "today" ? today :
      value?.toLowerCase() === "tomorrow" ? tools.shiftDate(today, 1) : value;
    const originalDate = date(match.originalDate);
    const originalStart = match.originalStart == null ? undefined : to24hTime(match.originalStart);
    if (originalStart === null) return null;
    const base = {course:canonicalCourse(match.course), originalDate, originalStart};
    if (match.verb.toLowerCase() === "cancel") return match.destination.trim() ? null : {type:"cancel_class", ...base};
    const move = match.destination.match(new RegExp(
      String.raw`^\s+to\s+(?<date>\d{4}-\d{2}-\d{2}|today|tomorrow)(?:\s+at\s+(?<start>` + CLOCK +
      String.raw`)\s*(?:to|–|-)\s*(?<end>` + CLOCK + String.raw`))?(?:\s+in\s+(?<room>[^;,.]+))?$`, "i"))?.groups;
    if (!move || /\band\b/i.test(move.room || "")) return null;
    const result = {type:"move_class", ...base, ...move, date:date(move.date)};
    if (move.start != null) {
      result.start = to24hTime(move.start);
      result.end = to24hTime(move.end);
      if (!result.start || !result.end) return null;
    }
    return result;
  }

  function explicitAssignment(text) {
    const body = text.trim().replace(/[.!]$/, "");
    const tools = window.PlannerTools;
    const today = tools.dateString(new Date());
    const days = ["sunday","monday","tuesday","wednesday","thursday","friday","saturday"];
    const resolveDate = v => {
      const l = v.toLowerCase();
      if (l === "today") return today;
      if (l === "tomorrow") return tools.shiftDate(today, 1);
      const wi = days.indexOf(l);
      if (wi >= 0) return tools.shiftDate(today, (wi - new Date().getDay() + 7) % 7 || 7);
      return v;
    };
    const course = String.raw`(?<course>[A-Z]{2,6}\s*\d{3})`;
    const title = String.raw`(?<title>"[^"]+"|[^";]+?)`;
    const deadline = String.raw`\s+due\s+(?<date>\d{4}-\d{2}-\d{2}|today|tomorrow|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday)$`;
    const verb = String.raw`^(?:please\s+)?(?:add|schedule|update)\s+`;
    const patterns = [
      new RegExp(verb + course + String.raw`\s+assignment\s+` + title + deadline, "i"),
      new RegExp(verb + String.raw`(?:an?\s+)?assignment\s+for\s+` + course + String.raw`\s+(?:called|titled|named)\s+` + title + deadline, "i"),
      new RegExp(verb + String.raw`assignment\s+` + title + String.raw`\s+for\s+` + course + deadline, "i")
    ];
    for (const pat of patterns) {
      const m = body.match(pat)?.groups;
      if (!m) continue;
      let t = m.title.trim();
      if (t.startsWith('"') && t.endsWith('"') && t.length >= 2) t = t.slice(1, -1).trim();
      if (!t || /"/.test(t)) return null;
      return { type: "add_assignment", course: canonicalCourse(m.course), title: t, date: resolveDate(m.date) };
    }
    return null;
  }

  function explicitEdits(text) {
    const trimmed = text.trim();
    const parts = [];
    let last = 0;
    const splitRe = /"[^"]*"|;\s*|,?\s+and\s+(?=(?:please\s+)?(?:add|schedule|record|log|enter|save|update|correct|change|set|put|cancel|move|reschedule)\b)/gi;
    let m;
    while ((m = splitRe.exec(trimmed)) !== null) {
      if (m[0].startsWith('"')) continue;
      parts.push(trimmed.slice(last, m.index));
      last = splitRe.lastIndex;
    }
    parts.push(trimmed.slice(last));
    const actions = [];
    for (const part of parts) {
      const clause = part.trim();
      if (!clause) return null;
      const action = explicitTestMark(clause) || explicitClass(clause) || explicitClassChange(clause) || explicitAssignment(clause);
      if (!action) return null;
      actions.push(action);
    }
    return actions.length ? actions : null;
  }

  function statedTimes(text) {
    const result = new Set();
    const pattern = /(?<![\d:])(?<hour>\d{1,2})(?::(?<minute>[0-5]\d)\s*(?<meridiem>[ap]\.?m\.?)?|\s*(?<shortMeridiem>[ap]\.?m\.?))(?![\w:])/gi;
    for (const match of text.matchAll(pattern)) {
      const {hour, minute, meridiem, shortMeridiem} = match.groups;
      const period = (meridiem || shortMeridiem || "").toLowerCase();
      let h = Number(hour);
      if (period && h >= 1 && h <= 12) h = h % 12 + (period.startsWith("p") ? 12 : 0);
      else if (period || h > 23) continue;
      result.add(String(h).padStart(2, "0") + ":" + (minute || "00"));
    }
    return result;
  }

  function checkEditDetails(actions, evidence, courses) {
    const times = statedTimes(evidence);
    const duration = evidence.match(/\b(?:for\s+)?(\d+)\s*(minutes?|mins?|hours?|hrs?)\b/i);
    const minutes = duration ? Number(duration[1]) * (/^h/i.test(duration[2]) ? 60 : 1) : 0;
    const toMinutes = value => typeof value === "string" && /^\d{2}:\d{2}$/.test(value)
      ? Number(value.slice(0, 2)) * 60 + Number(value.slice(3)) : NaN;
    const lower = evidence.toLowerCase();
    const compact = lower.replace(/\s+/g, "");
    const dates = new Set(evidence.match(/\b\d{4}-\d{2}-\d{2}\b/g) || []);
    const tools = window.PlannerTools;
    const today = tools.dateString(new Date());
    if (/\btoday\b/i.test(evidence)) dates.add(today);
    if (/\btomorrow\b/i.test(evidence)) dates.add(tools.shiftDate(today, 1));
    for (const action of actions) {
      const course = courses.find(value => value.code.replace(/\s+/g, "").toLowerCase() ===
        String(action?.course || "").replace(/\s+/g, "").toLowerCase() ||
        value.name.toLowerCase() === String(action?.course || "").toLowerCase());
      if (!course || (!compact.includes(course.code.replace(/\s+/g, "").toLowerCase()) && !lower.includes(course.name.toLowerCase()))) {
        throw new Error("Which course should I change? Give its course code.");
      }
      if (action.type === "move_class") {
        if (action.start != null && !times.has(action.start)) throw new Error("What time is the new start?");
        if (action.end != null && !times.has(action.end) && !(action.start != null && minutes > 0 && toMinutes(action.end) === toMinutes(action.start) + minutes)) throw new Error("What time is the new end?");
        if (action.room != null && action.room !== "" && !lower.replace(/\s+/g, "").includes(action.room.toLowerCase().replace(/\s+/g, ""))) throw new Error("Which room?");
        if (action.date != null && dates.size > 0 && !/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/.test(lower) && !dates.has(action.date)) throw new Error("What date?");
        continue;
      }
      if (action.type !== "add_class") continue;
      if (!times.has(action.start) || (!times.has(action.end) &&
          !(minutes > 0 && toMinutes(action.start) + minutes === toMinutes(action.end)))) {
        throw new Error("What are the class start and end times? Give both times, or give a start time and duration.");
      }
      const namedDay = /\b(?:today|tomorrow|Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|January|February|March|April|May|June|July|August|September|October|November|December)\b/i;
      if (!namedDay.test(evidence) && !/\b\d{1,4}[-/]\d{1,2}[-/]\d{1,4}\b/.test(evidence)) {
        throw new Error("What date or recurring weekday should I use for the class?");
      }
      if (!action.recurring && dates.size === 1 && !dates.has(action.date)) {
        throw new Error("Which exact date should I use for the new class?");
      }
    }
  }

  function editReply(text) {
    try {
      const candidate = text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, "");
      const result = JSON.parse(candidate);
      if (typeof result?.reply !== "string" || !Array.isArray(result.actions)) throw new Error();
      return result;
    } catch {
      throw new Error("I couldn’t read a valid planner change. Try again with the course and details.");
    }
  }

  const OFFLINE_EXAMPLES = [
    "got 17/20 in eee205 ct1",
    "extra class for 205 tmrw 10-10:50",
    "what's due this week?"
  ];
  const pendingOffline = new Map();

  function offlineContext(current) {
    const context = window.PlannerTools.assistantContext(current);
    return {courses: current.courses, today: context.today, now: context.localTime,
      classes: context.classes, deadlines: context.deadlines};
  }

  // Strict command formats first, then the typo-tolerant reader (assistant-nlu.js).
  // A follow-up answer ("10 to 10:50") is read together with the question it answers.
  function readOffline(text, key, current) {
    const strict = explicitEdits(text);
    if (strict) {
      checkEditDetails(strict, text, current.courses);
      return {actions: strict};
    }
    const nlu = window.AssistantNLU;
    const context = offlineContext(current);
    const earlier = pendingOffline.get(key);
    let result = nlu.understand(text, context);
    if (earlier && (!result || result.ask)) result = nlu.understand(earlier + " " + text, context) || result;
    pendingOffline.delete(key);
    if (result?.ask) pendingOffline.set(key, earlier && !result.actions ? earlier + " " + text : text);
    return result || {answer: "I couldn\u2019t work out what to do with that. " + nlu.HELP};
  }

  const AI_EXAMPLES = [
    "When is my next class?",
    "What\u2019s due this week?",
    "Help me plan my next study session."
  ];
  const STUDY_EXAMPLES = ["Explain how a transformer works.", "How do I use the Laplace transform to solve a differential equation?"];

  function sendOffline(question, fallbackMessage = "") {
    const key = threadKey();
    const current = snapshot();
    const next = { role: "user", content: question.trim(), localOnly: true };
    input.value = "";
    render(next);
    try {
      const result = readOffline(next.content, key, current);
      let answer;
      if (result.actions?.length) {
        const update = editPlanner(current.sem, result.actions);
        if (update.undo) undoByThread.set(key, update.undo);
        answer = [...update.receipt, ...(result.notes || [])].join("\n");
      } else {
        answer = result.ask ? result.ask + " No changes were saved." : result.answer;
      }
      const messages = [...(threads.get(key) || []), next, { role: "assistant", content: answer,
        source: "Offline commands", localOnly: true }];
      threads.set(key, messages.slice(-24));
      notice(fallbackMessage);
    } catch (error) {
      if (!input.value) input.value = question;
      notice(error.message || String(error), true);
    } finally {
      render();
    }
  }

  async function askStudyGemini(question) {
    const content = question.trim();
    if (!content || pending || !studyGemini() || !studyKey) return;
    if (snapshot && (explicitEdits(content) || pendingOffline.has(threadKey()))) {
      sendOffline(question, "Handled on this device.");
      return;
    }
    const key = threadKey();
    const next = { role: "user", content };
    const messages = [...(threads.get(key) || []).filter(message => !message.localOnly).slice(-6), next];
    pending = true;
    input.value = "";
    notice("Asking Gemini…");
    render(next);
    let timer;
    try {
      const ui = window.LearnUI;
      const tutor = ui.modelFor("main");
      const model = tutor.startsWith("gemini:") ? tutor : "gemini:gemini-3.5-flash-lite";
      const answer = await ui.chat({
        model,
        system: "Answer general electrical engineering and study questions clearly. You cannot access or change the user's planner. For requests about personal records, ask the user to use Run offline.",
        messages: messages.map(({role, content}) => ({ role, content: content.slice(0, 1800) })),
        onTicket: ticket => { timer = setTimeout(() => ui.cancel(ticket), 20000); },
      });
      if (key !== threadKey()) return;
      const turns = [...(threads.get(key) || []), next, { role: "assistant", content: answer }];
      threads.set(key, turns.slice(-24));
      notice("");
    } catch {
      if (key === threadKey() && snapshot) sendOffline(question, "Gemini is unavailable. Used offline commands.");
    } finally {
      clearTimeout(timer);
      pending = false;
      render();
    }
  }

  async function send(question) {
    if (pending || !question.trim() || !snapshot) return;
    if (offline() || studyGemini()) { sendOffline(question); return; }
    if (!ready) return;
    pending = true;
    input.value = "";
    const key = threadKey();
    const current = snapshot();
    const cloud = gemini();
    const version = accountVersion;
    const stillActive = () => !cloud || (version === accountVersion && key === threadKey());
    const next = { role: "user", content: question.trim() };
    const editing = editIntent(next.content, questions.has(key));
    const evidence = [questions.get(key), next.content].filter(Boolean).join("\n").slice(-5500);
    if (!editing) questions.delete(key);
    notice(cloud ? "Asking Gemini\u2026" : "Thinking on this PC\u2026");
    render(next);
    try {
      let context = byId("context").checked ? window.PlannerTools.assistantContext(current) : undefined;
      if (editing || cloud) {
        context = { today: window.PlannerTools.dateString(new Date()), ...context };
        if (cloud || byId("context").checked) {
          context.courseCodes = current.courses.map(({code,name}) => ({code,name}));
        }
      }
      const previous = (threads.get(key) || []).filter(message => !message.localOnly);
      const history = [...previous.slice(-6), next].map(({role, content}) => ({
        role, content: content.slice(0, 1800)
      }));
      const direct = !cloud && editing && explicitEdits(next.content);
      let answer, cloudProposal;
      if (cloud) {
        try {
          cloudProposal = await window.PlannerAccount.webAssistant({ messages: history, context: limitContext(context) });
          if (!cloudProposal || typeof cloudProposal.reply !== "string" || !Array.isArray(cloudProposal.actions)) {
            throw new Error("Gemini is unavailable.");
          }
        } catch (error) {
          if (stillActive()) sendOffline(question, error.status === 429
            ? "Gemini reached its limit. Used offline commands."
            : "Gemini is unavailable. Used offline commands.");
          return;
        }
        if (!stillActive()) return;
        answer = cloudProposal.reply;
      } else {
        answer = direct ? "" : await invoke("assistant_ask", {
          messages: history, context: limitContext(context), editMode: editing
        });
      }
      if (editing) {
        const proposal = cloud ? cloudProposal : direct ? {reply:"", actions:direct} : editReply(answer);
        answer = proposal.reply.trim();
        questions.delete(key);
        if (editing && proposal.actions.length) {
          try {
            checkEditDetails(proposal.actions, evidence, current.courses);
            const update = editPlanner(current.sem, proposal.actions);
            if (update.undo) undoByThread.set(key, update.undo);
            answer = update.receipt.join("\n");
          } catch (error) {
            questions.set(key, evidence);
            answer = (error.message || String(error)) + " No changes were saved.";
          }
        } else if (proposal.needsDetails === true || answer.includes("?")) {
          questions.set(key, evidence);
        }
        if (!answer) answer = "What would you like to change? No changes were saved.";
      } else if (cloud && cloudProposal.actions.length) {
        answer = "What would you like to change? No changes were saved.";
      }
      const messages = [...(threads.get(key) || []), next, {role:"assistant", content:answer}];
      threads.set(key, messages.slice(-24));
      if (threadKey() === key) notice("");
    } catch (error) {
      if (threadKey() === key) {
        if (!input.value) input.value = question;
        notice(error.message || String(error), true);
      }
    } finally {
      pending = false;
      render();
    }
  }

  function selectProvider() {
    if (offline()) {
      ready = false;
      byId("status").textContent = "";
      byId("disclosure").textContent = "Write it however you like, typos included. It\u2019s read on this device and applied straight to your planner; Undo reverts the last change. No data leaves this device.";
      notice("");
      const ex = byId("examples");
      ex.replaceChildren(...OFFLINE_EXAMPLES.map(t => {
        const b = document.createElement("button");
        b.type = "button"; b.className = "planner-button"; b.textContent = t; return b;
      }));
      render();
      return;
    }
    ready = gemini();
    byId("context").checked = !gemini() && !studyGemini();
    byId("status").textContent = "";
    byId("disclosure").textContent = gemini()
      ? "Gemini receives your message and recent chat. Select the checkbox to also share upcoming classes and deadlines. Choose Offline commands to keep requests on this device."
      : studyGemini()
        ? "Ask Gemini sends your study question and recent Gemini messages to Google using your Study key. Keep personal information out of Gemini messages. Use Run offline for classes, marks, and assignments."
        : "Qwen runs free on this computer via Ollama. No API key or paid subscription is needed.";
    notice("");
    const ex = byId("examples");
    ex.replaceChildren(...(studyGemini() ? STUDY_EXAMPLES : AI_EXAMPLES).map(t => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "planner-button"; b.textContent = t; return b;
    }));
    render();
    if (studyGemini() && !studyKey) byId("status").textContent = "Connect Google Gemini in Study tutor settings to ask study questions.";
    if (!gemini() && !studyGemini()) void checkConnection();
  }

  byId("setup").addEventListener("click", async () => {
    const next = window.AISetup?.next();
    if (next) await next.run();
  });
  window.AISetup?.subscribe(showSetup);
  byId("clear").addEventListener("click", () => {
    threads.delete(threadKey());
    pendingOffline.delete(threadKey());
    questions.delete(threadKey());
    notice("");
    render();
  });
  byId("undo").addEventListener("click", () => {
    const key = threadKey();
    try {
      undoByThread.get(key)?.();
      undoByThread.delete(key);
      notice("Undid the last planner change.");
      updateControls();
    } catch (error) {
      notice(error.message || String(error), true);
    }
  });
  function openSettings() {
    if (window.PlannerNav) window.PlannerNav.open("settings");
    else document.querySelector('[data-view="settings"]')?.click();
  }
  byId("settings").addEventListener("click", openSettings);
  byId("study-settings").addEventListener("click", () => {
    openSettings();
    document.getElementById("learn-settings")?.scrollIntoView({ block: "start" });
  });
  byId("ask-gemini").addEventListener("click", () => void askStudyGemini(input.value));
  byId("refresh").addEventListener("click", () => void checkConnection());
  provider.addEventListener("change", () => {
    modeChosen = true;
    selectProvider();
    if (studyGemini()) void checkStudyKey();
  });
  byId("form").addEventListener("submit", event => {
    event.preventDefault();
    void send(input.value);
  });
  input.addEventListener("keydown", event => {
    if (event.key === "Enter" && event.ctrlKey) byId("form").requestSubmit();
  });
  byId("examples").addEventListener("click", event => {
    const button = event.target.closest("button");
    if (button) { input.value = button.textContent.trim(); input.focus(); }
  });
  let lastSeenSemester = "";
  document.addEventListener("planner:assistant-data", event => {
    snapshot = event.detail.snapshot;
    editPlanner = event.detail.apply;
    const currentSemester = semester();
    if (currentSemester !== lastSeenSemester) {
      lastSeenSemester = currentSemester;
      notice("");
    }
    if (document.getElementById("view-assistant").classList.contains("active")) render();
    else if (offline() || studyGemini()) updateControls();
  });
  document.addEventListener("planner:view", event => {
    if (event.detail === "settings" && !web) void checkConnection();
    if (event.detail === "assistant") {
      render();
      if (web && !geminiMode) void checkGemini();
      if (invoke) void checkStudyKey();
      if (!web && !offline() && !studyGemini()) void checkConnection();
    }
  });
  for (const control of [byId("setup"), byId("refresh")]) control.disabled = !invoke;
  if (invoke) {
    byId("study-mode").hidden = false;
    byId("study-mode").disabled = false;
  }
  if (web) {
    byId("local-mode").remove();
    document.addEventListener("planner:account-session", accountChanged);
    window.addEventListener("online", () => { if (!geminiMode) void checkGemini(); });
  }
  selectProvider();
  // Pure parser functions, exposed for the Node test suite (tests/). No UI uses this.
  window.AssistantParser = Object.freeze({readOffline, editIntent, to24hTime, explicitEdits, statedTimes, checkEditDetails});
})();
