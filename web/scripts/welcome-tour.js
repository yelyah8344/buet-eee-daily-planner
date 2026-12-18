/* Welcome card and guided tutorials on the real UI.
   - First launch: one short card saying the Guide button shows what to do where.
   - Section guides: each tab (and each Study sub-tab) has its own splash and
     steps, opened from the floating "Guide" button on that page.
   Steps spotlight an actual control. "click" steps wait for the user to press
   it; the others say what to type or do there and go on with Next.
   The welcome shows once, remembered in BSDStore key bsd_welcome_seen_v1 (a
   device preference, not part of the JSON export).
   It reads and writes only that key, so planner data is untouched. */
(function () {
  "use strict";

  const KEY = "bsd_welcome_seen_v1";
  const nav = v => `nav [data-view="${v}"]`;
  const sub = t => `[data-study-tab="${t}"]`;

  const ICON = {
    today: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.3M12 19.2v2.3M4.6 4.6l1.6 1.6M17.8 17.8l1.6 1.6M2.5 12h2.3M19.2 12h2.3M4.6 19.4l1.6-1.6M17.8 6.2l1.6-1.6"/>',
    routine: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
    assessments: '<rect x="5" y="4.5" width="14" height="16.5" rx="2.5"/><path d="M9 4.5V3h6v1.5M8.5 11l2 2 4-4M8.5 17h7"/>',
    results: '<path d="M4 20.5h16M7 17v-5M12 17V7M17 17v-8"/>',
    tuitions: '<rect x="3" y="6.5" width="18" height="12" rx="3"/><circle cx="12" cy="12.5" r="2.6"/><path d="M6.5 9.5v.01M17.5 15.5v.01"/>',
    practice: '<path d="M14.5 4.5l5 5L9 20H4v-5z"/><path d="M12.5 6.5l5 5"/>',
    study: '<path d="M3 5.5c3-1.5 6-1.5 9 .5 3-2 6-2 9-.5V19c-3-1.5-6-1.5-9 .5-3-2-6-2-9-.5z"/><path d="M12 6v13.5"/>',
    sessions: '<path d="M4 5.5h16v10H9l-5 4z"/><path d="M8 10h8"/>',
    knowledge: '<circle cx="6" cy="7" r="2.3"/><circle cx="18" cy="6" r="2.3"/><circle cx="12" cy="17.5" r="2.3"/><path d="M8 8l2.8 7.4M16.5 7.8l-3.4 7.6M8.3 6.8l7.4-.6"/>',
    settings: '<circle cx="12" cy="12" r="3.2"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.5 5.5l2.1 2.1M16.4 16.4l2.1 2.1M5.5 18.5l2.1-2.1M16.4 7.6l2.1-2.1"/>',
    assistant: '<path d="M12 3l1.8 4.6L18.5 9l-4.7 1.6L12 15l-1.8-4.4L5.5 9l4.7-1.4z"/><path d="M18 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    projects: '<rect x="3.5" y="4.5" width="17" height="15" rx="2.5"/><path d="M9 4.5v15M15 4.5v15M3.5 10h17"/>',
    career: '<rect x="3.5" y="7" width="17" height="13" rx="2.5"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M3.5 12h17"/>',
    backup: '<path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.5 3.8 3.8 0 0 1-.3 7.5z"/><path d="M12 11v5.5M9.6 14l2.4 2.5 2.4-2.5"/>'
  };
  const svg = name => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${ICON[name] || ICON.today}</svg>`;

  /* Each section: where it lives, its splash text and its steps.
     Step fields: target, fallback, title, text, click, optional, open (open a <details>),
     web (on the website: false skips the step, an object replaces fields). */
  const SECTIONS = [
    { id: "today", view: "overview", icon: "today", name: "Dashboard",
      lead: "Your active semester, today's agenda, and quick access to workspace tools.",
      steps: [
        { target: ".today-summary", title: "Your next class",
          text: "The first card shows the active term, the date and your next scheduled class." },
        { target: "#ov-counts", title: "Check the semester overview",
          text: "See planned credits, upcoming assessments, and pending assignments and reports for this term." },
        { target: "#dashboard-agenda", title: "See today's classes",
          text: "Check today's scheduled classes, including moves and make-up classes." },
        { target: "#dashboard-progress", title: "See course progress",
          text: "Open a course from the list. Progress uses topics you marked done in Study." },
        { target: "#view-overview details.planner-panel", open: true, title: "Windows reminders",
          text: "Tick what you want reminders for. Press <b>Send test notification</b> to check they reach you." },
        { target: "#semester-select", title: "Pick your term",
          text: "Everything (routine, tests, courses) follows the term chosen here. Switch it when a new term starts." },
        { target: "#theme-select", title: "Choose a theme",
          text: "Choose Light, Warm gray, Dark, or Match Windows." },
        { target: '[data-view="settings"]', title: "Back up your data",
          text: "Open <b>Settings</b> to save or restore a JSON backup." }
      ] },

    { id: "routine", view: "routine", icon: "routine", name: "Routine",
      lead: "Your weekly class timetable, set up once from a screenshot and adjusted week by week.",
      steps: [
        { target: "#scan-dropzone", title: "Add your routine from a screenshot",
          text: "Drop, paste (Ctrl+V) or click <b>Choose Routine Image</b> to upload a picture of your routine. It’s read offline on your PC." },
        { target: "#scan-dropzone", title: "Check what it found",
          text: "A preview table appears. Untick anything wrong, fix a time if needed, then press <b>Add Selected to Routine</b>. Tick <b>Replace regular timetable</b> to start over." },
        { target: "#routine-form", fallback: "#routine-grid", title: "Add an extra class",
          text: "For a make-up or extra class, pick the course, date and time, then press <b>Add Extra Class</b>." },
        { target: "#routine-grid", title: "Change one week",
          text: "Click any class in the timetable to cancel it, move it or add a note for just that week. Changes are listed under the grid." },
        { target: "#week-next", fallback: "#routine-week", click: true, title: "Look ahead",
          text: "Click the arrow to see next week. <b>This week</b> brings you back." }
      ] },

    { id: "assessments", view: "assessments", icon: "assessments", name: "Assessments",
      lead: "Class tests, lab tests, assignments and attendance for every course, in one card each.",
      steps: [
        { target: ".course-assess-card", fallback: "#course-tracker-grid", title: "One card per course",
          text: "Each course lists its CTs (or lab tests). Type the date when a test is announced; it shows up in Today and in reminders." },
        { target: ".assess-slot-row", fallback: ".course-assess-card", title: "Log your score",
          text: "When you get a script back, type your <b>Score</b> and the total. It saves by itself and the course pill updates." },
        { target: ".assess-asgn-add", fallback: ".course-assess-card", title: "Assignments and attendance",
          text: "Add an assignment with a title and due date, then press <b>+ Assignment</b>. Below it, mark each class Present, Late, Absent or Excused." },
        { target: "#grade-panel", open: true, title: "Marks breakdown and CT target",
          text: "Pick a course and set how many CTs count (best 3 of 4, say). The CT target tells you what you need in the tests left." },
        { target: "#manual-assessments-wrap", title: "Anything else",
          text: "Open this for term final dates, custom events or marks a teacher shares outside the CT slots." }
      ] },

    { id: "results", view: "results", icon: "results", name: "Results",
      lead: "Your grades for every term, your CGPA and what you need to reach a target.",
      steps: [
        { target: "#cgpa-import-form", title: "Bring in your grades",
          text: "Press <b>Ctrl+V</b> on this tab to paste your grade sheet, as copied text or a screenshot, or drop it here. Grades and the term are filled in on their own." },
        { target: "#cgpa-terms", fallback: "#cgpa-counts", title: "Every term in one place",
          text: "Each term’s courses and grades are listed here. Change a grade any time and your GPA and CGPA update." },
        { target: "#cgpa-target-form", title: "Plan for a target CGPA",
          text: "Type the CGPA you want, such as 3.80, and press <b>Plan</b>. It works out the GPA you need from the terms left." },
        { target: "#cgpa-counts", title: "Your totals",
          text: "CGPA, credits done and terms recorded, always up to date." }
      ] },

    { id: "tuitions", view: "tuitions", icon: "tuitions", name: "Tuitions",
      lead: "Keep track of the tuitions you teach and when each payment is due.",
      steps: [
        { target: "#tuition-form", title: "Add a tuition",
          text: "Enter the student or place, the amount and how many days make one payment cycle, then press <b>Add Tuition</b>." },
        { target: "#tuition-list", title: "Track each payment",
          text: "Each tuition gets a card with a progress bar toward its next payment. Mark it paid when you get the money, and Today and reminders tell you when one is due." }
      ] },

    { id: "academics", view: "academics", icon: "study", name: "Academics",
      lead: "Find course materials, textbooks and past exams.",
      steps: [
        { target: ".academics-links", title: "Open your study tools",
          text: "Use these shortcuts for course materials and term-final questions." },
        { target: "#academics-stats-heading", title: "Explore past question coverage",
          text: "Choose a term and course to see question entries grouped by chapter and exam year." }
      ] },

    { id: "engineering", view: "engineering", icon: "results", name: "Engineering Tools",
      lead: "Solve DC and AC circuits, sweep frequencies, and explore signals, control systems and digital logic offline.",
      steps: [
        { target: "#engineering-picker", title: "Choose a tool",
          text: "Choose Circuit Lab to draw and simulate a schematic, or select another tool from the list." },
        { target: "[data-engineering-panel]:not([hidden])", title: "Enter your inputs",
          text: "Edit the example and run it to see the results. In Circuit Lab, use the Examples menu to load a circuit." }
      ] },

    { id: "laboratory", view: "laboratory", icon: "assessments", name: "Laboratory",
      lead: "Plot experimental measurements, estimate uncertainty, and build a lab report.",
      steps: [
        { target: "#lab-analysis", title: "Enter measurements",
          text: "Paste two columns of numbers or import a CSV or TSV file. Analyze them to see a graph, fit and statistics." },
        { target: "#lab-report", title: "Write and save a report",
          text: "Write the report and download the Markdown file with the current analysis." }
      ] },

    { id: "programming", view: "programming", icon: "study", name: "Programming",
      lead: "Run numerical scripts, plot results, or compile C and C++ on the website.",
      steps: [
        { target: ".code-lab-tablist", title: "Choose a lab",
          text: "Use Numeric Lab for calculations and plots. On the website, choose C/C++ Lab to compile and run a program." },
        { target: ".code-lab-panel:not([hidden]) [data-code-examples]", optional: true, title: "Start with an example",
          text: "Load an example into the editor and run it. Use Save to keep a copy in this browser." }
      ] },

    { id: "notebooks", view: "notebooks", icon: "study", name: "Notebooks",
      lead: "Write course notes, link related pages, and keep references to PDFs and Study lessons.",
      steps: [
        { target: "#notebooks-new", title: "Start a page",
          text: "Create a page in a term and optionally assign it to a course." },
        { target: "#notebooks-editor", fallback: "#notebooks-new", title: "Write and link notes",
          text: "Use Markdown and LaTeX, run graphs and calculations in the preview, or open Handwritten sketch to draw with a pen or mouse." },
        { target: "#notebooks-history", fallback: "#notebooks-new", title: "Recover a previous save",
          text: "Version history keeps earlier saved revisions so you can preview or restore them." }
      ] },

    { id: "practice", view: "practice", icon: "practice", name: "Term Final Practice",
      lead: "Real term-final questions from past years, sorted by course, chapter and lesson.",
      steps: [
        { target: "#tf-term", title: "Pick a term",
          text: "Every term from L-1 T-1 to L-2 T-2 is here. It starts on your current term." },
        { target: ".tf-controls", title: "Narrow it down",
          text: "Choose a course, then filter by chapter, lesson, or exam year. Select questions to build a practice set." },
        { target: ".tf-reveal", click: true, optional: true, title: "Check your answer",
          text: "Solve it on paper first, then click <b>Show answer</b> to check against the handbook answer." },
        { target: "#exam-tabs", title: "Practice and review",
          text: "Open a saved set for a timed mock or use the mistake notebook to log questions you want to revisit." }
      ] },

    { id: "study", view: "study", studyTab: "sections", icon: "study", name: "Study · Topics",
      lead: "Every topic of every course, and a tutor that teaches it to you.",
      steps: [
        { target: ".learn-tabs", title: "Find your study materials",
          text: "Use <b>Topics</b> to choose what to learn, <b>Lessons</b> for past lessons, and <b>My notes</b> for saved ideas. Connect a tutor in <b>Settings</b>." },
        { target: "#study-term", fallback: ".study-setup", title: "Choose your course",
          text: "Pick the term and the course you want to study." },
        { target: ".study-root", fallback: "#study-root", title: "Your files (optional)",
          web: false,
          text: "If you keep slides or books for this term in a folder on your PC, paste its location here and press <b>Save folder</b>. The tutor will use them. No folder? Skip this, the tutor still works." },
        { target: "#study-map-toggle", title: "See the map",
          text: "<b>Show map</b> shows which topics come first and how they connect." },
        { target: ".study-topic", fallback: "#study-topics", title: "Learn a topic",
          text: "Press <b>Teach me</b> for a lesson or <b>Practice</b> for problems. When you’re done, mark it <b>Done</b> or <b>Revise again</b>." }
      ] },

    { id: "settings", view: "settings", icon: "settings", name: "Settings",
      lead: "Manage backups and connect AI for the tutor or Assistant.",
      steps: [
        { target: "#backup-heading", title: "Back up or restore",
          text: "Use <b>Export JSON</b> to save a copy and <b>Import JSON</b> to restore it." },
        { target: "#local-ai-heading", web: false, title: "Optional local AI",
          text: "Check or set up Ollama here, then choose <b>Local Qwen</b> in Assistant." },
        { target: "#learn-set-connect", fallback: "#learn-settings", web: false, title: "Have ChatGPT or Claude?",
          text: "Press <b>Install</b>, then <b>Sign in</b>, and log in with your usual account. Then press <b>Check again</b>." },
        { target: "#learn-set-keys", fallback: "#learn-settings", title: "Or use Gemini for free",
          text: "No paid plan? Follow the three steps here to get a free Google Gemini key, paste it and press <b>Save</b>." },
        { target: "#learn-set-models", fallback: "#learn-settings", title: "Choose your tutor",
          text: "Pick the AI you connected in the <b>Tutor</b> box. You can leave the other boxes as they are." }
      ] },

    { id: "study-sessions", view: "study", studyTab: "sessions", icon: "sessions", name: "Study · Lessons",
      lead: "Every lesson with the tutor is saved, so you can carry on later.",
      steps: [
        { target: "#learn-new", title: "Start a lesson",
          text: "Press <b>New lesson</b> and say what you want to learn, or press <b>Teach me</b> on a topic." },
        { target: "#learn-main", title: "Learning with the tutor",
          text: "The tutor asks a few questions to see what you know, then explains step by step. Type your answers, tap a choice, or draw your working. Stuck on something small? Press <b>Ask</b> beside a message." },
        { target: "#learn-session-list", title: "Your past lessons",
          text: "Open any lesson to carry on. Press <b>Save to my notes</b> in a lesson to keep its main points." }
      ] },

    { id: "study-knowledge", view: "study", studyTab: "knowledge", icon: "knowledge", name: "Study · My notes",
      lead: "The main points you saved from lessons, all in one place.",
      steps: [
        { target: "#knowledge-import", title: "Add notes from a file",
          text: "Have notes in a PDF or text file? Press <b>Add notes from a file</b> and the main points are pulled out for you." },
        { target: "#knowledge-search", title: "Search",
          text: "Find any note by a word in it. Tick a few notes to start a new lesson from them." },
        { target: '[data-kview="graph"]', click: true, title: "See how ideas link",
          text: "Click <b>Graph</b> to see your notes as dots joined by arrows. <b>List</b> goes back." }
      ] },

    { id: "assistant", view: "assistant", icon: "assistant", name: "Assistant",
      lead: "Type what you need in plain words and the planner does it.",
      steps: [
        { target: "#assistant-provider", web: false, title: "Offline by default",
          text: "<b>Offline commands</b> needs no internet and no setup. Local Qwen is optional if you run Ollama." },
        { target: "#assistant-examples", fallback: "#assistant-prompt", title: "Try an example",
          text: "Click any example to send it, or use it as a pattern." },
        { target: "#assistant-prompt", title: "Type it in plain words",
          text: "Try “CT on EEE 205 next Sunday” or “what’s due this week?”. It copes with typos. If it changes something you didn’t want, press <b>Undo last change</b>." }
      ] }
  ];

  let root = null, hole = null, tip = null, card = null, shades = [];
  let plan = [];      // the running tutorial: a list of items
  let idx = 0;        // where we are in plan
  let target = null, raf = 0, lastFocus = null, token = 0, lastIdx = 0;

  const seen = () => { try { return window.BSDStore?.getItem(KEY) === "1"; } catch { return false; } };
  const markSeen = () => { try { window.BSDStore?.setItem(KEY, "1"); } catch { /* storage blocked */ } };
  const visible = el => el && el.getClientRects().length > 0 && !el.closest("[hidden]");
  const reduceMotion = () => Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  const shortName = sec => sec.name.replace("Study · ", "");

  function activeView() {
    const view = document.querySelector(".view.active");
    if (view?.id?.startsWith("view-")) return view.id.slice(5);
    return document.querySelector("nav [data-view].active")?.dataset.view || "overview";
  }
  function activeStudyTab() { return document.querySelector("[data-study-tab].is-on, [data-study-tab][aria-selected=true]")?.dataset.studyTab || "sections"; }

  function goTo(sec) {
    if (activeView() !== sec.view) {
      if (window.PlannerNav) window.PlannerNav.open(sec.view);
      else document.querySelector(nav(sec.view))?.click();
    }
    if (sec.studyTab && activeStudyTab() !== sec.studyTab) document.querySelector(sub(sec.studyTab))?.click();
  }

  /* The running plan is a list of items: {kind: "splash" | "section" | "step" | "done", sec, step}. */
  function stepsOf(sec) {
    if (!window.PLANNER_WEB) return sec.steps;
    return sec.steps.filter(step => step.web !== false).map(step => (step.web ? { ...step, ...step.web } : step));
  }

  function buildSection(sec) {
    const steps = stepsOf(sec);
    return [{ kind: "section", sec, solo: true }, ...steps.map(step => ({ kind: "step", sec, step })), { kind: "done", sec }];
  }

  function find(s) {
    for (const sel of [s.target, s.fallback]) {
      if (!sel) continue;
      const el = [...document.querySelectorAll(sel)].find(visible);
      if (el) return el;
    }
    return null;
  }

  // Wait up to ~1.2 s for a target that a view renders after it opens.
  function waitFor(s, cb) {
    const mine = ++token;
    let tries = 0;
    (function poll() {
      if (mine !== token || !root) return;
      const el = find(s);
      if (el || tries++ > 24) cb(el);
      else setTimeout(poll, 50);
    })();
  }

  /* ── cards: welcome, section intro, done ─────────────── */
  function showCard(item) {
    cancelAnimationFrame(raf);
    root.classList.add("wt-carded");
    root.classList.remove("wt-busy", "wt-wait-click");
    target = null;
    let html;
    if (item.kind === "splash") {
      html = `
        <div class="wt-glow" aria-hidden="true"></div>
        <img src="assets/buet-logo.png" alt="" class="wt-logo">
        <p class="wt-kicker">BUET EEE</p>
        <h2 id="wt-title">${window.PLANNER_WEB ? "Welcome to<br>BUET EEE Workspace" : "Welcome to your<br>Workspace"}</h2>
        <p class="wt-lead">Need help on any page? Press the <b>Guide</b> button in the bottom corner. It shows you what to do, and where.</p>
        <div class="wt-guide-demo" aria-hidden="true"><span class="wt-guide-q">?</span><span>Guide</span></div>
        <div class="wt-actions">
          <button type="button" class="wt-primary" data-wt="close">Got it</button>
        </div>`;
    } else if (item.kind === "section") {
      const sec = item.sec;
      html = `
        <div class="wt-glow" aria-hidden="true"></div>
        <div class="wt-icon" aria-hidden="true">${svg(sec.icon)}</div>
        <p class="wt-kicker">Guide</p>
        <h2 id="wt-title">${sec.name}</h2>
        <p class="wt-lead">${sec.lead}</p>
        <ol class="wt-learn">${stepsOf(sec).map((s, i) => `<li style="--i:${i}">${s.title}</li>`).join("")}</ol>
        <div class="wt-actions">
          <button type="button" class="wt-primary" data-wt="next">Start guide</button>
          <button type="button" class="wt-ghost" data-wt="close">Not now</button>
        </div>`;
    } else {
      html = `
        <div class="wt-glow" aria-hidden="true"></div>
        <div class="wt-check" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path class="wt-tick" d="M5 12.5l4.5 4.5L19 7.5"/></svg></div>
        <h2 id="wt-title">That’s ${shortName(item.sec)}</h2>
        <p class="wt-lead">Press <b>Guide</b> on this page any time to see it again.</p>
        <div class="wt-actions"><button type="button" class="wt-primary" data-wt="close">Done</button></div>`;
    }
    card.innerHTML = html;
    card.classList.remove("wt-card-in");
    void card.offsetWidth;
    card.classList.add("wt-card-in");
    card.querySelector(".wt-primary")?.focus({ preventScroll: true });
  }

  /* ── coach steps ──────────────────────────────────── */
  function showStep(item) {
    const s = item.step, sec = item.sec;
    root.classList.remove("wt-carded");
    root.classList.add("wt-busy");
    goTo(sec);
    waitFor(s, el => {
      if (!el) { // nothing to point at (e.g. no questions loaded): pass over it
        go(idx >= lastIdx ? idx + 1 : idx - 1);
        return;
      }
      if (s.open && el.tagName === "DETAILS") el.open = true;
      root.classList.remove("wt-busy");
      target = el;
      const tall = el.offsetHeight > window.innerHeight * 0.6;
      el.scrollIntoView({ block: tall ? "start" : "center", inline: "nearest", behavior: "auto" });
      if (!el.closest("nav, header")) { // keep it clear of the sticky tab bar
        const navBottom = document.querySelector("nav")?.getBoundingClientRect().bottom || 0;
        const top = el.getBoundingClientRect().top;
        if (top < navBottom + 16) window.scrollBy(0, top - navBottom - 16);
      }
      const secSteps = plan.filter(p => p.kind === "step" && p.sec === sec);
      const pos = secSteps.indexOf(item) + 1;
      const isTab = s.target.startsWith("nav") || s.target.includes("study-tab");
      tip.innerHTML = `
        <div class="wt-tip-bar"><span style="width:${(pos / secSteps.length) * 100}%"></span></div>
        <p class="wt-kicker"><span class="wt-mini">${svg(sec.icon)}</span>${sec.name} · ${pos} of ${secSteps.length}</p>
        <h3 id="wt-title">${s.title}</h3>
        <p>${s.text}</p>
        ${s.click ? `<p class="wt-hint"><span class="wt-hint-dot"></span>Click the highlighted ${isTab ? "tab" : "button"} to continue</p>` : ""}
        <div class="wt-tip-actions">
          ${idx > 1 ? `<button type="button" class="wt-ghost wt-sm" data-wt="back">Back</button>` : ""}
          <span class="wt-spacer"></span>
          <button type="button" class="wt-link" data-wt="close">Close</button>
          ${s.click
            ? `<button type="button" class="wt-ghost wt-sm" data-wt="next">Skip</button>`
            : `<button type="button" class="wt-primary wt-sm" data-wt="next">Next</button>`}
        </div>`;
      root.classList.toggle("wt-wait-click", Boolean(s.click));
      tip.classList.remove("wt-in");
      void tip.offsetWidth;
      tip.classList.add("wt-in");
      place();
      cancelAnimationFrame(raf);
      const loop = () => { place(); raf = requestAnimationFrame(loop); };
      raf = requestAnimationFrame(loop);
      (tip.querySelector(".wt-primary") || tip.querySelector('[data-wt="next"]'))?.focus({ preventScroll: true });
    });
  }

  // Position the spotlight, the four click-blocking shades and the tip.
  function place() {
    if (!target || !root) return;
    const item = plan[idx];
    if (item?.step && (!document.contains(target) || !visible(target))) target = find(item.step) || target;
    const pad = 8, r = target.getBoundingClientRect();
    const vw = window.innerWidth, vh = window.innerHeight;
    const x = Math.max(4, r.left - pad), y = Math.max(4, r.top - pad);
    const w = Math.max(0, Math.min(vw - 8, r.right + pad) - x), h = Math.max(0, Math.min(vh - 8, r.bottom + pad) - y);
    Object.assign(hole.style, { transform: `translate(${x}px,${y}px)`, width: w + "px", height: h + "px" });
    const [t, b, l, rr] = shades;
    Object.assign(t.style, { left: 0, top: 0, width: vw + "px", height: y + "px" });
    Object.assign(b.style, { left: 0, top: y + h + "px", width: vw + "px", height: Math.max(0, vh - y - h) + "px" });
    Object.assign(l.style, { left: 0, top: y + "px", width: x + "px", height: h + "px" });
    Object.assign(rr.style, { left: x + w + "px", top: y + "px", width: Math.max(0, vw - x - w) + "px", height: h + "px" });

    const tw = tip.offsetWidth, th = tip.offsetHeight, gap = 14;
    let ty = y + h + gap, side = "below";
    if (ty + th > vh - 8) { ty = y - th - gap; side = "above"; }
    if (ty < 8) { ty = Math.min(vh - th - 8, Math.max(8, y + h / 2 - th / 2)); side = "beside"; }
    const tx = side === "beside"
      ? (x + w + gap + tw < vw - 8 ? x + w + gap : Math.max(8, x - tw - gap))
      : Math.min(vw - tw - 8, Math.max(8, x + w / 2 - tw / 2));
    tip.style.transform = `translate(${Math.round(tx)}px,${Math.round(ty)}px)`;
    tip.dataset.side = side;
  }

  function go(to) {
    if (!root) return;
    lastIdx = idx;
    idx = Math.max(0, to);
    token++;
    if (idx >= plan.length) { close(); return; }
    const item = plan[idx];
    if (item.kind === "step") showStep(item);
    else showCard(item);
  }

  function close() {
    if (!root) return;
    token++;
    cancelAnimationFrame(raf);
    const el = root;
    root = null; target = null;
    document.removeEventListener("keydown", onKey, true);
    document.removeEventListener("click", onDocClick, true);
    window.removeEventListener("resize", place);
    el.classList.add("wt-leaving");
    setTimeout(() => el.remove(), 220);
    if (lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true });
  }

  // A press on the spotlit control finishes a click step (after the app handles it).
  function onDocClick(e) {
    if (!root) return;
    const item = plan[idx];
    if (item?.kind === "step" && item.step.click && target && target.contains(e.target)) {
      const at = idx;
      setTimeout(() => { if (root && idx === at) go(idx + 1); }, 80);
    }
  }

  function onKey(e) {
    if (!root) return;
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || "");
    if (e.key === "Escape") { e.preventDefault(); close(); }
    else if (!typing && e.key === "ArrowRight") { e.preventDefault(); go(idx + 1); }
    else if (!typing && e.key === "ArrowLeft" && idx > 0) { e.preventDefault(); go(idx - 1); }
  }

  function mount() {
    lastFocus = document.activeElement;
    root = document.createElement("div");
    root.className = "wt-root wt-carded";
    root.setAttribute("role", "dialog");
    root.setAttribute("aria-modal", "false");
    root.setAttribute("aria-labelledby", "wt-title");
    root.innerHTML = `
      <div class="wt-shade"></div><div class="wt-shade"></div><div class="wt-shade"></div><div class="wt-shade"></div>
      <div class="wt-hole" aria-hidden="true"></div>
      <div class="wt-tip" aria-live="polite"></div>
      <div class="wt-backdrop"><div class="wt-card"></div></div>`;
    shades = [...root.querySelectorAll(".wt-shade")];
    hole = root.querySelector(".wt-hole");
    tip = root.querySelector(".wt-tip");
    card = root.querySelector(".wt-card");
    root.addEventListener("click", e => {
      const b = e.target.closest("[data-wt]");
      if (!b) return;
      const a = b.dataset.wt;
      if (a === "next") go(idx + 1);
      else if (a === "back") go(idx - 1);
      else close();
    });
    document.addEventListener("keydown", onKey, true);
    document.addEventListener("click", onDocClick, true);
    window.addEventListener("resize", place);
    document.body.appendChild(root);
  }

  // First launch: one short welcome card pointing at the Guide button.
  function open() {
    if (root) return;
    markSeen(); // once opened it never pops up by itself again
    plan = [{ kind: "splash" }];
    mount();
    idx = 0; lastIdx = 0;
    go(0);
  }

  function openSection(id) {
    if (root) return;
    const sec = SECTIONS.find(s => s.id === id) || currentSection();
    plan = buildSection(sec);
    mount();
    goTo(sec);
    idx = 0; lastIdx = 0;
    go(0);
  }

  function currentSection() {
    const v = activeView();
    if (v === "study") {
      const t = activeStudyTab();
      return SECTIONS.find(s => s.view === "study" && s.studyTab === t) || SECTIONS.find(s => s.id === "study");
    }
    return SECTIONS.find(s => s.view === v && s.id !== "backup") || SECTIONS[0];
  }

  function addButtons() {
    if (!document.getElementById("wt-guide")) {
      const g = document.createElement("button");
      g.type = "button";
      g.id = "wt-guide";
      g.className = "wt-guide";
      g.innerHTML = `<span class="wt-guide-q" aria-hidden="true">?</span><span class="wt-guide-label">Guide</span>`;
      const label = () => { const s = currentSection(); g.title = "How " + s.name + " works"; g.setAttribute("aria-label", g.title); };
      label();
      document.addEventListener("planner:view", label);
      document.addEventListener("click", e => { if (e.target.closest?.("[data-study-tab]")) setTimeout(label, 0); });
      g.addEventListener("click", () => { if (!root) openSection(currentSection().id); });
      document.body.appendChild(g);
    }
  }

  function start() {
    addButtons();
    if (!seen()) setTimeout(open, 250);
  }

  window.PlannerWelcome = { open, openSection, sections: SECTIONS, KEY };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
