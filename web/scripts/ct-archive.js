/* User-entered CT question archive and combined CT + term-final past-question analytics. */
(function () {
  "use strict";

  const KEY = "bsd_ct_archive_v1";
  const MAX_QUESTIONS = 1500;
  const MAX_COURSE = 32;
  const MAX_YEAR = 16;
  const MAX_TEACHER = 80;
  const MAX_QNUM = 24;
  const MAX_TOPIC = 80;
  const MAX_CHAPTER = 80;
  const MAX_QUESTION_TEXT = 4000;
  const MAX_SOLUTION_TEXT = 6000;
  const MAX_IMAGE_CHARS = 350000;
  const MAX_TOTAL_IMAGE_CHARS = 4000000;
  const MAX_MARKS = 200;
  const MAX_CT_NUMBER = 10;
  const MAX_BULK_CHARS = 100000;
  const MAX_BULK_BLOCKS = 100;
  const MAX_LOOKBACK_YEARS = 30;
  const RECENCY_DECAY = 0.25;
  const UNDATED_RECENCY_WEIGHT = 0.25;
  const PRIORITY_FORMULA =
    "Priority Score = Frequency x Total Marks x Recency Weight, " +
    "where Recency Weight = 1 / (1 + 0.25 * (Reference Year - Last Asked Year)) " +
    "(0.25 if undated).";

  const DEFAULT_SEMS = ["L1T1", "L1T2", "L2T1", "L2T2", "L3T1", "L3T2", "L4T1", "L4T2"];
  const MATH_DELIMITERS = [
    { left: "$$", right: "$$", display: true },
    { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false },
    { left: "$", right: "$", display: false },
  ];

  const $ = id => document.getElementById(id);
  const val = id => {
    const value = $(id)?.value;
    return typeof value === "string" ? value : "";
  };
  const el = (tag, content = "", className = "") =>
    Object.assign(document.createElement(tag), { textContent: content, className });
  const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const normKey = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  const validSem = value => typeof value === "string" && /^L[1-4]T[12]$/.test(value.trim());
  const nowIso = () => new Date().toISOString();

  let idSeq = 0;
  function makeId() {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    idSeq += 1;
    return "ct-" + Date.now().toString(36) + "-" + idSeq.toString(36) + "-" + Math.random().toString(36).slice(2, 8);
  }

  function validateString(value, label, { required = false, max = 200 } = {}) {
    if (value === undefined || value === null) {
      if (required) throw new Error(label + " is required.");
      return "";
    }
    if (typeof value !== "string") throw new Error(label + " must be text.");
    const trimmed = value.trim();
    if (required && !trimmed) throw new Error(label + " cannot be empty.");
    if (trimmed.length > max) throw new Error(label + " must be " + max + " characters or fewer.");
    return trimmed;
  }

  function parseExamYear(value, strict = true) {
    const raw = typeof value === "string" ? value.trim() : "";
    const match = raw.match(/^(\d{4})(?:-(\d{2,4}))?$/);
    if (!match || raw.length > MAX_YEAR) {
      if (strict) throw new Error("Enter a valid year or session (for example 2024-25 or 2025).");
      return null;
    }
    const startYear = Number(match[1]);
    if (!Number.isInteger(startYear) || startYear < 1990 || startYear > 2100) {
      if (strict) throw new Error("Year must be between 1990 and 2100.");
      return null;
    }
    return { label: raw, startYear };
  }

  function parseCtNumber(value, strict = true) {
    const num = typeof value === "number" ? value : Number(String(value ?? "").trim());
    if (!Number.isInteger(num) || num < 1 || num > MAX_CT_NUMBER) {
      if (strict) throw new Error("CT number must be a whole number from 1 to " + MAX_CT_NUMBER + ".");
      return null;
    }
    return num;
  }

  function parseMarks(value, strict = true) {
    const raw = typeof value === "string" ? value.trim() : value;
    if (raw === "" || raw === null || raw === undefined) {
      if (strict) throw new Error("Marks are required.");
      return null;
    }
    const num = typeof raw === "number" ? raw : Number(raw);
    if (!Number.isFinite(num) || num <= 0 || num > MAX_MARKS) {
      if (strict) throw new Error("Marks must be a positive number up to " + MAX_MARKS + ".");
      return null;
    }
    return Math.round(num * 1000) / 1000;
  }

  function cleanImage(value, strict = true) {
    if (value === undefined || value === null || value === "") return "";
    if (typeof value !== "string") {
      if (strict) throw new Error("Image attachment must be a base64 data URL.");
      return "";
    }
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (trimmed.length > MAX_IMAGE_CHARS) {
      if (strict) throw new Error("Image attachment must be " + MAX_IMAGE_CHARS + " characters or fewer.");
      return "";
    }
    if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)) {
      if (strict) throw new Error("Image must be a PNG, JPEG, or WebP data URL.");
      return "";
    }
    return trimmed;
  }

  function cleanQuestionInput(raw, existing = null) {
    if (!isRecord(raw)) throw new Error("Question details are required.");
    const sem = validateString(raw.sem, "Level-term", { required: true, max: 8 }).toUpperCase();
    if (!validSem(sem)) throw new Error("Choose a valid level-term (L1T1 to L4T2).");
    const course = validateString(raw.course, "Course", { required: true, max: MAX_COURSE });
    const parsedYear = parseExamYear(raw.year, true);
    const ctNumber = parseCtNumber(raw.ctNumber, true);
    const teacher = validateString(raw.teacher, "Teacher", { required: false, max: MAX_TEACHER });
    const questionNumber = validateString(raw.questionNumber, "Question number", { required: true, max: MAX_QNUM });
    const topic = validateString(raw.topic, "Topic", { required: true, max: MAX_TOPIC });
    const chapter = validateString(raw.chapter, "Chapter", { required: false, max: MAX_CHAPTER });
    const marks = parseMarks(raw.marks, true);
    const question = validateString(raw.question, "Question text", { required: true, max: MAX_QUESTION_TEXT });
    const solution = validateString(raw.solution, "Solution", { required: false, max: MAX_SOLUTION_TEXT });
    const image = cleanImage(raw.image, true);
    const stamp = nowIso();
    return {
      id: existing?.id || makeId(),
      sem,
      course,
      year: parsedYear.label,
      startYear: parsedYear.startYear,
      ctNumber,
      teacher,
      questionNumber,
      topic,
      chapter,
      marks,
      question,
      solution,
      image,
      created: existing?.created || stamp,
      updated: stamp,
    };
  }

  function cleanStoredItem(raw) {
    if (!isRecord(raw)) return null;
    try {
      const id = validateString(raw.id, "ID", { required: true, max: 80 });
      const cleaned = cleanQuestionInput(raw, { id, created: typeof raw.created === "string" ? raw.created.slice(0, 32) : nowIso() });
      if (typeof raw.updated === "string" && raw.updated.trim()) cleaned.updated = raw.updated.trim().slice(0, 32);
      return cleaned;
    } catch {
      return null;
    }
  }

  function normalize(raw) {
    const questions = [];
    const seenIds = new Set();
    let totalImageChars = 0;
    for (const item of Array.isArray(raw?.questions) ? raw.questions : []) {
      if (questions.length >= MAX_QUESTIONS) break;
      const clean = cleanStoredItem(item);
      if (!clean || seenIds.has(clean.id)) continue;
      if (clean.image && totalImageChars + clean.image.length > MAX_TOTAL_IMAGE_CHARS) {
        clean.image = "";
      }
      totalImageChars += clean.image.length;
      seenIds.add(clean.id);
      questions.push(clean);
    }
    return { questions };
  }

  let state;
  try {
    state = normalize(JSON.parse(BSDStore.getItem(KEY)));
  } catch {
    state = normalize();
  }

  function persist(next) {
    try {
      BSDStore.setItem(KEY, JSON.stringify(next));
      state = next;
    } catch {
      throw new Error("Could not save CT archive data to storage.");
    }
  }

  const totalImages = list => list.reduce((sum, q) => sum + (q.image ? q.image.length : 0), 0);
  const findById = id => state.questions.find(q => q.id === id);

  function addQuestion(input) {
    if (state.questions.length >= MAX_QUESTIONS) {
      throw new Error("CT archive limit reached (" + MAX_QUESTIONS + " questions). Delete older questions first.");
    }
    const item = cleanQuestionInput(input);
    if (item.image && totalImages(state.questions) + item.image.length > MAX_TOTAL_IMAGE_CHARS) {
      throw new Error("CT image storage limit reached. Remove an existing image before attaching another.");
    }
    persist({ questions: [item, ...state.questions] });
    return structuredClone(item);
  }

  function updateQuestion(id, patch) {
    const existing = findById(id);
    if (!existing) throw new Error("Selected CT question was not found.");
    if (!isRecord(patch)) throw new Error("Question updates are required.");
    const merged = {
      sem: patch.sem !== undefined ? patch.sem : existing.sem,
      course: patch.course !== undefined ? patch.course : existing.course,
      year: patch.year !== undefined ? patch.year : existing.year,
      ctNumber: patch.ctNumber !== undefined ? patch.ctNumber : existing.ctNumber,
      teacher: patch.teacher !== undefined ? patch.teacher : existing.teacher,
      questionNumber: patch.questionNumber !== undefined ? patch.questionNumber : existing.questionNumber,
      topic: patch.topic !== undefined ? patch.topic : existing.topic,
      chapter: patch.chapter !== undefined ? patch.chapter : existing.chapter,
      marks: patch.marks !== undefined ? patch.marks : existing.marks,
      question: patch.question !== undefined ? patch.question : existing.question,
      solution: patch.solution !== undefined ? patch.solution : existing.solution,
      image: patch.image !== undefined ? patch.image : existing.image,
    };
    const updated = cleanQuestionInput(merged, existing);
    const others = state.questions.filter(q => q.id !== id);
    if (updated.image && totalImages(others) + updated.image.length > MAX_TOTAL_IMAGE_CHARS) {
      throw new Error("CT image storage limit reached. Remove an existing image before attaching another.");
    }
    persist({ questions: state.questions.map(q => (q.id === id ? updated : q)) });
    return structuredClone(updated);
  }

  function deleteQuestion(id) {
    if (!findById(id)) throw new Error("Selected CT question was not found.");
    persist({ questions: state.questions.filter(q => q.id !== id) });
    return true;
  }

  function listQuestions(filter = {}) {
    if (!isRecord(filter)) throw new Error("Filter must be an object.");
    const sem = filter.sem ? validateString(filter.sem, "Level-term", { max: 8 }).toUpperCase() : "";
    if (sem && !validSem(sem)) throw new Error("Choose a valid level-term (L1T1 to L4T2).");
    const course = filter.course ? validateString(filter.course, "Course", { max: MAX_COURSE }) : "";
    const year = filter.year ? validateString(filter.year, "Year", { max: MAX_YEAR }) : "";
    const ctNumber = filter.ctNumber !== undefined && filter.ctNumber !== ""
      ? parseCtNumber(filter.ctNumber, true) : null;
    const topic = filter.topic ? normKey(validateString(filter.topic, "Topic", { max: MAX_TOPIC })) : "";
    const topicExact = filter.topicExact ? normKey(validateString(filter.topicExact, "Topic", { max: MAX_TOPIC })) : "";
    const search = filter.search ? normKey(validateString(filter.search, "Search", { max: 120 })) : "";

    return state.questions
      .filter(q => {
        if (sem && q.sem !== sem) return false;
        if (course && normKey(q.course) !== normKey(course)) return false;
        if (year && q.year !== year) return false;
        if (ctNumber !== null && q.ctNumber !== ctNumber) return false;
        if (topicExact && normKey(q.topic) !== topicExact) return false;
        if (topic && !normKey(q.topic).includes(topic)) return false;
        if (search) {
          const hay = [q.course, q.year, "ct " + q.ctNumber, q.teacher, q.questionNumber, q.topic, q.chapter, q.question, q.solution]
            .join(" ").toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) =>
        b.startYear - a.startYear ||
        a.course.localeCompare(b.course) ||
        a.ctNumber - b.ctNumber ||
        a.questionNumber.localeCompare(b.questionNumber, undefined, { numeric: true }))
      .map(q => structuredClone(q));
  }

  function ctRef(item) {
    return { source: "ct", sem: item.sem, course: item.course, id: item.id };
  }

  function formatCtExamLabel(item) {
    const parts = [item.year, "CT " + item.ctNumber, "Q" + item.questionNumber, item.marks + (item.marks === 1 ? " mark" : " marks")];
    if (item.teacher) parts.push(item.teacher);
    return parts.join(" · ");
  }

  function lookupRef(ref) {
    if (!ref || ref.source !== "ct") return null;
    const item = findById(ref.id);
    if (!item || item.sem !== ref.sem || item.course !== ref.course) return null;
    return {
      question: {
        id: item.id,
        exam: formatCtExamLabel(item),
        q: item.question,
        a: item.solution,
        image: item.image,
        marks: item.marks,
        topic: item.topic,
        chapter: item.chapter,
        ctNumber: item.ctNumber,
        year: item.year,
        teacher: item.teacher,
        questionNumber: item.questionNumber,
      },
      ref: ctRef(item),
      chapter: item.chapter || item.topic,
      section: item.topic,
    };
  }

  const HEADER_MAP = {
    term: "sem",
    "level-term": "sem",
    sem: "sem",
    semester: "sem",
    course: "course",
    year: "year",
    session: "year",
    ct: "ctNumber",
    "ct number": "ctNumber",
    "ct no": "ctNumber",
    teacher: "teacher",
    "q#": "questionNumber",
    no: "questionNumber",
    number: "questionNumber",
    "question number": "questionNumber",
    topic: "topic",
    chapter: "chapter",
    marks: "marks",
    mark: "marks",
    question: "question",
    q: "question",
    solution: "solution",
    ans: "solution",
    answer: "solution",
  };

  function splitBulkBlocks(rawText) {
    if (/^\s*---+\s*$/m.test(rawText)) {
      return rawText.split(/^\s*---+\s*$/m).map(s => s.trim()).filter(Boolean);
    }
    const chunks = rawText.split(/\r?\n\s*\r?\n+/).map(s => s.trim()).filter(Boolean);
    if (chunks.length <= 1) return chunks;
    const startsWithHeader = chunk => {
      const firstLine = chunk.split(/\r?\n/)[0];
      const match = firstLine.match(/^([A-Za-z#-][A-Za-z0-9\s#-]{0,20}):\s*(.*)$/);
      return Boolean(match && HEADER_MAP[match[1].trim().toLowerCase()]);
    };
    if (chunks.every(startsWithHeader)) return chunks;
    return [rawText.trim()];
  }

  function parseBulkBlocks(rawText, defaults = {}) {
    if (typeof rawText !== "string") throw new Error("Bulk import text must be text.");
    if (rawText.length > MAX_BULK_CHARS) {
      throw new Error("Bulk import supports up to " + MAX_BULK_CHARS + " characters at once.");
    }
    const trimmed = rawText.trim();
    if (!trimmed) throw new Error("Paste at least one question block to import.");
    if (!isRecord(defaults)) throw new Error("Bulk import defaults must be an object.");

    const blocks = splitBulkBlocks(trimmed);
    if (!blocks.length) throw new Error("Paste at least one question block to import.");
    if (blocks.length > MAX_BULK_BLOCKS) {
      throw new Error("Import up to " + MAX_BULK_BLOCKS + " questions at a time.");
    }

    return blocks.map((block, index) => {
      const fields = {};
      const bodyLines = [];
      let activeMultiline = null;
      for (const rawLine of block.split(/\r?\n/)) {
        const match = rawLine.match(/^([A-Za-z#-][A-Za-z0-9\s#-]{0,20}):\s*(.*)$/);
        const mapped = match ? HEADER_MAP[match[1].trim().toLowerCase()] : null;
        if (mapped) {
          activeMultiline = mapped === "question" || mapped === "solution" ? mapped : null;
          fields[mapped] = match[2];
          continue;
        }
        if (activeMultiline) {
          fields[activeMultiline] = fields[activeMultiline]
            ? fields[activeMultiline] + "\n" + rawLine
            : rawLine;
        } else {
          bodyLines.push(rawLine);
        }
      }
      if (!fields.question && bodyLines.length) {
        fields.question = bodyLines.join("\n").trim();
      }
      const candidate = {
        sem: fields.sem ?? defaults.sem ?? "",
        course: fields.course ?? defaults.course ?? "",
        year: fields.year ?? defaults.year ?? "",
        ctNumber: fields.ctNumber ?? defaults.ctNumber ?? "",
        teacher: fields.teacher ?? defaults.teacher ?? "",
        questionNumber: fields.questionNumber ?? ("Q" + (index + 1)),
        topic: fields.topic ?? defaults.topic ?? "General",
        chapter: fields.chapter ?? defaults.chapter ?? "",
        marks: fields.marks ?? defaults.marks ?? "",
        question: fields.question ?? "",
        solution: fields.solution ?? "",
        image: "",
      };
      try {
        return cleanQuestionInput(candidate);
      } catch (error) {
        throw new Error("Block " + (index + 1) + ": " + error.message);
      }
    });
  }

  function duplicateKey(item) {
    return [
      item.sem,
      normKey(item.course),
      item.year,
      item.ctNumber,
      normKey(item.questionNumber),
      normKey(item.question),
    ].join("|");
  }

  function bulkImport(rawText, defaults = {}) {
    const parsed = parseBulkBlocks(rawText, defaults);
    const seen = new Set(state.questions.map(duplicateKey));
    const toAdd = [];
    let skipped = 0;
    for (const item of parsed) {
      const key = duplicateKey(item);
      if (seen.has(key)) {
        skipped += 1;
        continue;
      }
      seen.add(key);
      toAdd.push(item);
    }
    if (state.questions.length + toAdd.length > MAX_QUESTIONS) {
      throw new Error("Import would exceed the " + MAX_QUESTIONS + "-question archive limit.");
    }
    if (toAdd.length) {
      persist({ questions: [...toAdd.reverse(), ...state.questions] });
    }
    return {
      added: toAdd.length,
      skipped,
      questions: toAdd.map(q => structuredClone(q)),
    };
  }

  function parseMarksFromExam(exam) {
    if (typeof exam !== "string") return null;
    const match = exam.match(/(\d+(?:\.\d+)?)\s*marks?\b/i);
    if (!match) return null;
    const value = Number(match[1]);
    return Number.isFinite(value) && value >= 0 && value <= MAX_MARKS ? value : null;
  }

  function parseTermFinalYear(exam) {
    if (typeof exam !== "string") return { yearLabel: "", startYear: null };
    const m = exam.trim().match(/^(\d{4}(?:-\d{2,4})?)(?=\s|$)/);
    if (!m) return { yearLabel: "", startYear: null };
    const parsed = parseExamYear(m[1], false);
    return parsed ? { yearLabel: parsed.label, startYear: parsed.startYear } : { yearLabel: "", startYear: null };
  }

  function collectAnalyticsEntries(sem, course, source) {
    const entries = [];
    if (source === "all" || source === "ct") {
      for (const q of state.questions) {
        if (sem && q.sem !== sem) continue;
        if (course && normKey(q.course) !== normKey(course)) continue;
        entries.push({
          source: "ct",
          sem: q.sem,
          course: q.course,
          topic: q.topic,
          yearLabel: q.year,
          startYear: q.startYear,
          marks: q.marks,
          marksKnown: true,
        });
      }
    }
    if (source === "all" || source === "final") {
      const bank = window.BUET_TERM_FINALS || {};
      const sems = sem ? [sem] : Object.keys(bank);
      for (const s of sems) {
        const semCourses = bank[s] || {};
        const courseCodes = course
          ? Object.keys(semCourses).filter(code => normKey(code) === normKey(course))
          : Object.keys(semCourses);
        for (const code of courseCodes) {
          for (const chapter of semCourses[code]?.chapters || []) {
            for (const lesson of chapter.lessons || []) {
              const lessonTitle = typeof lesson.title === "string" ? lesson.title.trim() : "";
              const chapterLabel = typeof chapter.label === "string" ? chapter.label.trim() : "";
              const topic = lessonTitle && !/^all past questions$/i.test(lessonTitle)
                ? lessonTitle
                : (chapterLabel || "Uncategorized");
              for (const q of lesson.questions || []) {
                if (!q || typeof q.q !== "string" || !q.q.trim()) continue;
                const { yearLabel, startYear } = parseTermFinalYear(q.exam);
                const parsedMarks = parseMarksFromExam(q.exam);
                entries.push({
                  source: "final",
                  sem: s,
                  course: code,
                  topic,
                  yearLabel,
                  startYear,
                  marks: parsedMarks !== null ? parsedMarks : 0,
                  marksKnown: parsedMarks !== null,
                });
              }
            }
          }
        }
      }
    }
    return entries;
  }

  function computeAnalytics(options = {}) {
    if (!isRecord(options)) throw new Error("Analytics options must be an object.");
    const sem = options.sem ? validateString(options.sem, "Level-term", { max: 8 }).toUpperCase() : "";
    if (sem && !validSem(sem)) throw new Error("Choose a valid level-term (L1T1 to L4T2).");
    const course = options.course ? validateString(options.course, "Course", { max: MAX_COURSE }) : "";
    const source = options.source ? String(options.source).trim().toLowerCase() : "all";
    if (!["all", "ct", "final"].includes(source)) {
      throw new Error("Source must be all, ct, or final.");
    }
    const nRaw = options.nYears !== undefined && options.nYears !== "" ? options.nYears : 3;
    const nYears = typeof nRaw === "number" ? nRaw : Number(String(nRaw).trim());
    if (!Number.isInteger(nYears) || nYears < 1 || nYears > MAX_LOOKBACK_YEARS) {
      throw new Error("Lookback window N must be a whole number from 1 to " + MAX_LOOKBACK_YEARS + " years.");
    }

    let explicitRefYear = null;
    if (options.referenceYear !== undefined && options.referenceYear !== null && String(options.referenceYear).trim() !== "") {
      const refNum = typeof options.referenceYear === "number"
        ? options.referenceYear
        : Number(String(options.referenceYear).trim());
      if (!Number.isInteger(refNum) || refNum < 1990 || refNum > 2100) {
        throw new Error("Reference year must be a whole number between 1990 and 2100.");
      }
      explicitRefYear = refNum;
    }

    const entries = collectAnalyticsEntries(sem, course, source);
    let maxDatedYear = null;
    for (const entry of entries) {
      if (entry.startYear !== null && (maxDatedYear === null || entry.startYear > maxDatedYear)) {
        maxDatedYear = entry.startYear;
      }
    }
    const referenceYear = explicitRefYear !== null ? explicitRefYear : (maxDatedYear !== null ? maxDatedYear : new Date().getFullYear());
    const cutoffYear = referenceYear - nYears + 1;

    const topicMap = new Map();
    const yearMap = new Map();
    let ctQuestions = 0;
    let finalQuestions = 0;
    let totalMarks = 0;
    let unmarkedQuestions = 0;
    let unlabelledYearQuestions = 0;

    for (const entry of entries) {
      if (entry.source === "ct") ctQuestions += 1;
      else finalQuestions += 1;
      totalMarks += entry.marks;
      if (!entry.marksKnown) unmarkedQuestions += 1;

      const tKey = normKey(entry.topic) || "uncategorized";
      let tRec = topicMap.get(tKey);
      if (!tRec) {
        tRec = {
          topic: entry.topic || "Uncategorized",
          frequency: 0,
          ctCount: 0,
          finalCount: 0,
          totalMarks: 0,
          unmarkedCount: 0,
          lastYear: null,
        };
        topicMap.set(tKey, tRec);
      }
      tRec.frequency += 1;
      if (entry.source === "ct") tRec.ctCount += 1;
      else tRec.finalCount += 1;
      tRec.totalMarks += entry.marks;
      if (!entry.marksKnown) tRec.unmarkedCount += 1;
      if (entry.startYear !== null && (tRec.lastYear === null || entry.startYear > tRec.lastYear)) {
        tRec.lastYear = entry.startYear;
      }

      if (entry.startYear === null) {
        unlabelledYearQuestions += 1;
      } else {
        let yRec = yearMap.get(entry.startYear);
        if (!yRec) {
          yRec = {
            year: entry.startYear,
            yearLabel: entry.yearLabel || String(entry.startYear),
            ctCount: 0,
            finalCount: 0,
            totalCount: 0,
            totalMarks: 0,
          };
          yearMap.set(entry.startYear, yRec);
        }
        if (entry.source === "ct") yRec.ctCount += 1;
        else yRec.finalCount += 1;
        yRec.totalCount += 1;
        yRec.totalMarks += entry.marks;
      }
    }

    const round4 = v => Math.round(v * 10000) / 10000;
    const topics = [...topicMap.values()].map(t => {
      const yearsSince = t.lastYear === null ? null : Math.max(0, referenceYear - t.lastYear);
      const recencyWeight = yearsSince === null
        ? UNDATED_RECENCY_WEIGHT
        : 1 / (1 + RECENCY_DECAY * yearsSince);
      const roundedMarks = round4(t.totalMarks);
      const priorityScore = round4(t.frequency * t.totalMarks * recencyWeight);
      const notAskedRecently = t.lastYear === null || (referenceYear - t.lastYear >= nYears);
      return {
        topic: t.topic,
        frequency: t.frequency,
        ctCount: t.ctCount,
        finalCount: t.finalCount,
        totalMarks: roundedMarks,
        unmarkedCount: t.unmarkedCount,
        lastYear: t.lastYear,
        yearsSince,
        recencyWeight: round4(recencyWeight),
        priorityScore,
        notAskedRecently,
      };
    }).sort((a, b) =>
      b.priorityScore - a.priorityScore ||
      b.frequency - a.frequency ||
      b.totalMarks - a.totalMarks ||
      a.topic.localeCompare(b.topic)
    );

    const years = [...yearMap.values()]
      .map(y => ({ ...y, totalMarks: round4(y.totalMarks) }))
      .sort((a, b) => a.year - b.year);

    const notAskedTopics = topics
      .filter(t => t.notAskedRecently)
      .sort((a, b) => {
        if (a.lastYear === null && b.lastYear !== null) return 1;
        if (a.lastYear !== null && b.lastYear === null) return -1;
        if (a.lastYear !== b.lastYear) return a.lastYear - b.lastYear;
        return b.frequency - a.frequency || a.topic.localeCompare(b.topic);
      });

    return {
      sem,
      course,
      source,
      nYears,
      referenceYear,
      cutoffYear,
      formula: PRIORITY_FORMULA,
      totalQuestions: entries.length,
      ctQuestions,
      finalQuestions,
      totalMarks: round4(totalMarks),
      unmarkedQuestions,
      unlabelledYearQuestions,
      topics,
      years,
      notAskedTopics,
    };
  }

  function restoreBackup(raw) {
    if (!isRecord(raw) || !Array.isArray(raw.questions)) return false;
    persist(normalize(raw));
    return true;
  }

  // ── UI ──
  let editingId = "";
  let pendingImage = "";

  function renderMath(node) {
    if (typeof window.renderMathInElement !== "function" || !node || node.dataset.typeset) return;
    node.dataset.typeset = "1";
    try {
      window.renderMathInElement(node, { delimiters: MATH_DELIMITERS, throwOnError: false });
    } catch {
      // Keep raw LaTeX text when delimiters are malformed.
    }
  }

  function feedback(message) {
    const node = $("ct-feedback");
    if (node) node.textContent = message;
  }

  function analyticsStatus(message) {
    const node = $("ct-an-status");
    if (node) node.textContent = message;
  }

  function semList() {
    const order = window.BUET_CATALOG?.SEM_ORDER;
    return Array.isArray(order) && order.length ? order : DEFAULT_SEMS;
  }

  function semLabel(sem) {
    return window.BUET_CATALOG?.SEMESTERS?.[sem]?.label || sem.replace(/^L(\d)T(\d)$/, "L-$1 T-$2");
  }

  function catalogCourses(sem) {
    if (!sem) {
      const seen = new Set();
      const out = [];
      for (const s of semList()) {
        for (const c of window.BUET_CATALOG?.SEMESTERS?.[s]?.courses || []) {
          if (seen.has(c.code)) continue;
          seen.add(c.code);
          out.push(c);
        }
      }
      return out;
    }
    return window.BUET_CATALOG?.SEMESTERS?.[sem]?.courses || [];
  }

  function fillSelect(select, entries, blankLabel) {
    if (!select || typeof select.replaceChildren !== "function") return;
    const previous = select.value;
    const nodes = [];
    if (blankLabel !== null) nodes.push(new Option(blankLabel, ""));
    for (const [value, label] of entries) nodes.push(new Option(label, value));
    select.replaceChildren(...nodes);
    if (entries.some(([v]) => v === previous)) select.value = previous;
    else if (blankLabel !== null) select.value = "";
    else if (entries.length) select.value = entries[0][0];
  }

  function syncFormCourseSelect() {
    const sem = val("ct-sem");
    const courses = catalogCourses(sem).map(c => [c.code, c.code + " - " + c.name]);
    fillSelect($("ct-course"), courses, null);
  }

  function allKnownCourses(sem) {
    const map = new Map();
    for (const c of catalogCourses(sem)) map.set(c.code, c.code + " - " + c.name);
    for (const q of state.questions) {
      if (sem && q.sem !== sem) continue;
      if (!map.has(q.course)) map.set(q.course, q.course);
    }
    if (!sem || window.BUET_TERM_FINALS?.[sem]) {
      const bank = window.BUET_TERM_FINALS || {};
      const sems = sem ? [sem] : Object.keys(bank);
      for (const s of sems) {
        for (const code of Object.keys(bank[s] || {})) {
          if (!map.has(code)) map.set(code, code);
        }
      }
    }
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }

  function syncCtFilters() {
    const courseEntries = allKnownCourses("");
    fillSelect($("ct-filter-course"), courseEntries, "All courses");
    const years = [...new Set(state.questions.map(q => q.year))].sort().reverse();
    fillSelect($("ct-filter-year"), years.map(y => [y, y]), "All years");
    const cts = [...new Set(state.questions.map(q => q.ctNumber))].sort((a, b) => a - b);
    fillSelect($("ct-filter-ct"), cts.map(n => [String(n), "CT " + n]), "All CTs");
    const topicMap = new Map();
    for (const q of state.questions) {
      const k = normKey(q.topic);
      if (k && !topicMap.has(k)) topicMap.set(k, q.topic);
    }
    const topics = [...topicMap.values()].sort((a, b) => a.localeCompare(b));
    fillSelect($("ct-filter-topic"), topics.map(t => [t, t]), "All topics");
  }

  function updateImagePreview() {
    const wrap = $("ct-image-preview-wrap");
    const img = $("ct-image-preview");
    if (!wrap || !img) return;
    wrap.hidden = !pendingImage;
    img.src = pendingImage || "";
  }

  async function compressImageFile(file) {
    if (!file) return "";
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type)) {
      throw new Error("Choose a PNG, JPEG, or WebP image file.");
    }
    if (file.size > 15 * 1024 * 1024) {
      throw new Error("Choose an image under 15 MB.");
    }
    if (typeof createImageBitmap !== "function") {
      throw new Error("Image processing is unavailable in this environment.");
    }
    let bitmap;
    try {
      bitmap = await createImageBitmap(file);
    } catch {
      throw new Error(file.name + " could not be read as an image.");
    }
    try {
      for (const [maxSide, quality] of [[1200, 0.85], [900, 0.78], [640, 0.72]]) {
        const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const ctx = canvas.getContext("2d");
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        const url = canvas.toDataURL("image/jpeg", quality);
        if (url.length <= MAX_IMAGE_CHARS) return url;
      }
      throw new Error("Image is too large after compression. Choose a smaller screenshot.");
    } finally {
      bitmap.close?.();
    }
  }

  function resetForm() {
    editingId = "";
    pendingImage = "";
    const active = window.BUET_CATALOG?.active?.() || "L1T1";
    if ($("ct-sem")) $("ct-sem").value = active;
    syncFormCourseSelect();
    if ($("ct-year")) $("ct-year").value = "2024-25";
    if ($("ct-number")) $("ct-number").value = "1";
    if ($("ct-teacher")) $("ct-teacher").value = "";
    if ($("ct-qnum")) $("ct-qnum").value = "1(a)";
    if ($("ct-topic")) $("ct-topic").value = "General";
    if ($("ct-chapter")) $("ct-chapter").value = "";
    if ($("ct-marks")) $("ct-marks").value = "10";
    if ($("ct-question")) $("ct-question").value = "";
    if ($("ct-solution")) $("ct-solution").value = "";
    if ($("ct-image-file")) $("ct-image-file").value = "";
    updateImagePreview();
    if ($("ct-submit")) $("ct-submit").textContent = "Add CT question";
    if ($("ct-form-cancel")) $("ct-form-cancel").hidden = true;
  }

  function startEdit(item) {
    editingId = item.id;
    pendingImage = item.image || "";
    if ($("ct-sem")) $("ct-sem").value = item.sem;
    syncFormCourseSelect();
    const courseSel = $("ct-course");
    if (courseSel) {
      if (![...courseSel.options].some(o => o.value === item.course)) {
        courseSel.add(new Option(item.course, item.course));
      }
      courseSel.value = item.course;
    }
    if ($("ct-year")) $("ct-year").value = item.year;
    if ($("ct-number")) $("ct-number").value = String(item.ctNumber);
    if ($("ct-teacher")) $("ct-teacher").value = item.teacher || "";
    if ($("ct-qnum")) $("ct-qnum").value = item.questionNumber;
    if ($("ct-topic")) $("ct-topic").value = item.topic;
    if ($("ct-chapter")) $("ct-chapter").value = item.chapter || "";
    if ($("ct-marks")) $("ct-marks").value = String(item.marks);
    if ($("ct-question")) $("ct-question").value = item.question;
    if ($("ct-solution")) $("ct-solution").value = item.solution || "";
    if ($("ct-image-file")) $("ct-image-file").value = "";
    updateImagePreview();
    if ($("ct-submit")) $("ct-submit").textContent = "Save changes";
    if ($("ct-form-cancel")) $("ct-form-cancel").hidden = false;
    $("ct-question")?.focus();
  }

  function button(label, action) {
    const node = el("button", label, "planner-button");
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function renderList() {
    const list = $("ct-list");
    const status = $("ct-list-status");
    if (!list || !status) return;
    syncCtFilters();
    const filter = {
      course: val("ct-filter-course"),
      year: val("ct-filter-year"),
      ctNumber: val("ct-filter-ct"),
      topicExact: val("ct-filter-topic"),
      search: val("ct-filter-search"),
    };
    let rows = [];
    try {
      rows = listQuestions(filter);
    } catch (error) {
      status.textContent = error.message;
      list.replaceChildren();
      return;
    }
    status.textContent = state.questions.length
      ? rows.length + " of " + state.questions.length + (state.questions.length === 1 ? " CT question" : " CT questions")
      : "No CT questions saved yet. Add one above or import blocks.";
    list.replaceChildren(...rows.map((item, idx) => {
      const li = el("li", "", "tf-item");
      const head = el("p", semLabel(item.sem) + " · " + item.course + " · " + formatCtExamLabel(item), "tf-exam");
      const tagsText = "Topic: " + item.topic + (item.chapter ? " · Chapter: " + item.chapter : "");
      const tags = el("p", tagsText, "cgpa-hint");
      const qNode = el("div", item.question, "tf-q");
      renderMath(qNode);
      li.append(head, tags, qNode);

      if (item.image) {
        const fig = el("figure", "", "tf-fig");
        const img = document.createElement("img");
        img.src = item.image;
        img.alt = item.course + " CT " + item.ctNumber + " Q" + item.questionNumber;
        img.loading = "lazy";
        fig.append(img);
        li.append(fig);
      }

      if (item.solution) {
        const ans = el("div", item.solution, "tf-a");
        ans.hidden = true;
        ans.id = "ct-ans-" + idx;
        const reveal = button("Show answer", () => {
          ans.hidden = !ans.hidden;
          if (!ans.hidden) renderMath(ans);
          reveal.textContent = ans.hidden ? "Show answer" : "Hide answer";
          reveal.setAttribute("aria-expanded", String(!ans.hidden));
        });
        reveal.classList.add("tf-reveal");
        reveal.setAttribute("aria-expanded", "false");
        reveal.setAttribute("aria-controls", ans.id);
        li.append(reveal, ans);
      }

      const actions = el("div", "", "planner-actions tf-question-actions");
      const prepControls = window.ExamPrep?.bankControls ? window.ExamPrep.bankControls(ctRef(item)) : [];
      actions.append(
        ...prepControls,
        button("Edit", () => startEdit(item)),
        button("Delete", () => {
          if (!confirm("Delete " + item.course + " CT " + item.ctNumber + " Q" + item.questionNumber + "?")) return;
          try {
            deleteQuestion(item.id);
            if (editingId === item.id) resetForm();
            renderList();
            renderAnalytics();
            feedback("CT question deleted.");
          } catch (error) {
            feedback(error.message);
          }
        })
      );
      li.append(actions);
      return li;
    }));
  }

  function syncAnalyticsCourseSelect() {
    const sem = val("ct-an-sem");
    fillSelect($("ct-an-course"), allKnownCourses(sem), "All courses");
  }

  function renderAnalytics() {
    const summaryBox = $("ct-an-summary");
    const resultsBox = $("ct-an-results");
    if (!summaryBox || !resultsBox) return;
    summaryBox.replaceChildren();
    resultsBox.replaceChildren();

    let report;
    try {
      report = computeAnalytics({
        sem: val("ct-an-sem"),
        course: val("ct-an-course"),
        source: val("ct-an-source") || "all",
        nYears: val("ct-an-nyears") || "3",
        referenceYear: val("ct-an-refyear"),
      });
    } catch (error) {
      analyticsStatus(error.message);
      return;
    }

    const kpis = [
      [String(report.totalQuestions), "Total questions"],
      [String(report.ctQuestions) + " / " + String(report.finalQuestions), "CT / Term Final"],
      [String(window.PlannerPlots ? window.PlannerPlots.format(report.totalMarks) : report.totalMarks), "Recorded marks"],
      [String(report.topics.length), "Topics"],
      [String(report.notAskedTopics.length), "Not in last " + report.nYears + " yr"],
    ];
    for (const [num, lbl] of kpis) {
      const box = el("div", "", "count-box");
      box.append(el("span", num, "num"), el("span", lbl, "lbl"));
      summaryBox.append(box);
    }

    if (!report.totalQuestions) {
      analyticsStatus("No questions match this scope yet. Add CT questions or widen the course/term filter.");
      return;
    }

    analyticsStatus(
      "Reference year: " + report.referenceYear +
      ". Lookback window: " + report.cutoffYear + " to " + report.referenceYear +
      (report.unmarkedQuestions ? ". " + report.unmarkedQuestions + " archive entries have no printed marks (counted as 0 marks)." : ".")
    );

    resultsBox.append(el("p", report.formula, "cgpa-hint"));

    const plots = window.PlannerPlots;
    if (!plots) return;

    const drawnCanvases = [];
    if (report.years.length) {
      const yearPts = report.years.map(y => [y.year, y.totalCount]);
      const figYear = plots.chart("Questions per exam year", yearPts, {
        xLabel: "Exam start year",
        yLabel: "Questions",
        bars: true,
        xTick: v => String(Math.round(v)),
      });
      resultsBox.append(figYear);
      drawnCanvases.push(figYear.querySelector("canvas"));
    }

    const topPriority = report.topics.slice(0, 15);
    if (topPriority.length) {
      const prioPts = topPriority.map((t, i) => [i + 1, t.priorityScore]);
      const figPrio = plots.chart("Top topics by priority score (rank 1-" + topPriority.length + ")", prioPts, {
        xLabel: "Topic rank (see priority table)",
        yLabel: "Priority score",
        bars: true,
        xTick: v => "#" + Math.round(v),
      });
      resultsBox.append(figPrio);
      drawnCanvases.push(figPrio.querySelector("canvas"));
    }

    const topMarks = [...report.topics]
      .sort((a, b) => b.totalMarks - a.totalMarks || b.frequency - a.frequency || a.topic.localeCompare(b.topic))
      .slice(0, 15);
    if (topMarks.length) {
      const marksPts = topMarks.map((t, i) => [i + 1, t.totalMarks]);
      const figMarks = plots.chart("Marks per topic (top " + topMarks.length + ")", marksPts, {
        xLabel: "Topic rank (highest marks first)",
        yLabel: "Total marks",
        bars: true,
        xTick: v => "#" + Math.round(v),
      });
      resultsBox.append(figMarks);
      drawnCanvases.push(figMarks.querySelector("canvas"));
    }

    resultsBox.append(plots.table(
      "Topic frequency, marks, and priority score",
      ["Rank", "Topic", "Total Qs", "CT Qs", "Final Qs", "Total Marks", "Last Year", "Recency Wt", "Priority Score"],
      report.topics.map((t, i) => [
        i + 1,
        t.topic,
        t.frequency,
        t.ctCount,
        t.finalCount,
        t.totalMarks,
        t.lastYear !== null ? t.lastYear : "Undated",
        t.recencyWeight,
        t.priorityScore,
      ])
    ));

    if (report.notAskedTopics.length) {
      resultsBox.append(plots.table(
        "Topics not asked in the last " + report.nYears + (report.nYears === 1 ? " year" : " years") +
          " (" + report.cutoffYear + " to " + report.referenceYear + ")",
        ["Topic", "Last Asked Year", "Years Since", "Historical Qs", "Recorded Marks"],
        report.notAskedTopics.map(t => [
          t.topic,
          t.lastYear !== null ? t.lastYear : "Undated",
          t.yearsSince !== null ? t.yearsSince : "N/A",
          t.frequency,
          t.totalMarks,
        ])
      ));
    } else {
      resultsBox.append(el("p", "Every topic in this scope appeared within the last " + report.nYears + (report.nYears === 1 ? " year." : " years."), "cgpa-hint"));
    }

    if (report.years.length) {
      resultsBox.append(plots.table(
        "Questions and marks per year",
        ["Year", "CT Qs", "Final Qs", "Total Qs", "Recorded Marks"],
        report.years.map(y => [y.yearLabel, y.ctCount, y.finalCount, y.totalCount, y.totalMarks])
      ));
    }

    for (const canvas of drawnCanvases) {
      if (canvas) plots.draw(canvas);
    }
  }

  function init() {
    if (!$("ct-form")) return;

    const terms = semList().map(s => [s, semLabel(s)]);
    const active = window.BUET_CATALOG?.active?.() || "L1T1";
    fillSelect($("ct-sem"), terms, null);
    fillSelect($("ct-an-sem"), terms, "All terms");
    if ($("ct-sem")) $("ct-sem").value = active;
    if ($("ct-an-sem")) $("ct-an-sem").value = active;

    syncFormCourseSelect();
    syncAnalyticsCourseSelect();
    resetForm();

    $("ct-sem")?.addEventListener("change", syncFormCourseSelect);
    $("semester-select")?.addEventListener("change", () => {
      if (!editingId && $("ct-sem")) {
        $("ct-sem").value = window.BUET_CATALOG?.active?.() || active;
        syncFormCourseSelect();
      }
    });

    $("ct-image-file")?.addEventListener("change", async () => {
      const file = $("ct-image-file")?.files?.[0];
      if (!file) return;
      try {
        pendingImage = await compressImageFile(file);
        updateImagePreview();
        feedback("Image attached.");
      } catch (error) {
        if ($("ct-image-file")) $("ct-image-file").value = "";
        feedback(error.message);
      }
    });

    $("ct-image-clear")?.addEventListener("click", () => {
      pendingImage = "";
      if ($("ct-image-file")) $("ct-image-file").value = "";
      updateImagePreview();
    });

    $("ct-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const payload = {
          sem: val("ct-sem"),
          course: val("ct-course"),
          year: val("ct-year"),
          ctNumber: val("ct-number"),
          teacher: val("ct-teacher"),
          questionNumber: val("ct-qnum"),
          topic: val("ct-topic"),
          chapter: val("ct-chapter"),
          marks: val("ct-marks"),
          question: val("ct-question"),
          solution: val("ct-solution"),
          image: pendingImage,
        };
        if (editingId) {
          updateQuestion(editingId, payload);
          resetForm();
          feedback("CT question updated.");
        } else {
          addQuestion(payload);
          resetForm();
          feedback("CT question added.");
        }
        renderList();
        renderAnalytics();
      } catch (error) {
        feedback(error.message);
      }
    });

    $("ct-form-cancel")?.addEventListener("click", () => {
      resetForm();
      feedback("");
    });

    $("ct-bulk-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const defaults = {
          sem: val("ct-sem") || active,
          course: val("ct-course"),
          year: val("ct-year") || "2024-25",
          ctNumber: val("ct-number") || "1",
          teacher: val("ct-teacher"),
          topic: val("ct-topic") || "General",
          chapter: val("ct-chapter"),
          marks: val("ct-marks") || "10",
        };
        const result = bulkImport(val("ct-bulk-text"), defaults);
        if ($("ct-bulk-text")) $("ct-bulk-text").value = "";
        renderList();
        renderAnalytics();
        feedback(
          "Imported " + result.added + (result.added === 1 ? " CT question" : " CT questions") +
          (result.skipped ? " (" + result.skipped + " duplicate skipped)." : ".")
        );
      } catch (error) {
        feedback(error.message);
      }
    });

    for (const id of ["ct-filter-course", "ct-filter-year", "ct-filter-ct", "ct-filter-topic"]) {
      $(id)?.addEventListener("change", renderList);
    }
    $("ct-filter-search")?.addEventListener("input", renderList);

    $("ct-an-sem")?.addEventListener("change", () => {
      syncAnalyticsCourseSelect();
      renderAnalytics();
    });
    $("ct-an-course")?.addEventListener("change", renderAnalytics);
    $("ct-an-source")?.addEventListener("change", renderAnalytics);
    $("ct-an-form")?.addEventListener("submit", event => {
      event.preventDefault();
      renderAnalytics();
    });

    for (const tab of document.querySelectorAll('[data-exam-tab="ct"]')) {
      tab.addEventListener("click", renderList);
    }
    for (const tab of document.querySelectorAll('[data-exam-tab="analytics"]')) {
      tab.addEventListener("click", renderAnalytics);
    }

    document.addEventListener("planner:backup-restored", () => {
      try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
      catch { state = normalize(); }
      resetForm();
      renderList();
      renderAnalytics();
    });

    renderList();
    renderAnalytics();
  }

  window.CtArchive = Object.freeze({
    STORAGE_KEY: KEY,
    PRIORITY_FORMULA,
    LIMITS: Object.freeze({
      MAX_QUESTIONS,
      MAX_COURSE,
      MAX_YEAR,
      MAX_TEACHER,
      MAX_QNUM,
      MAX_TOPIC,
      MAX_CHAPTER,
      MAX_QUESTION_TEXT,
      MAX_SOLUTION_TEXT,
      MAX_IMAGE_CHARS,
      MAX_TOTAL_IMAGE_CHARS,
      MAX_MARKS,
      MAX_CT_NUMBER,
      MAX_BULK_CHARS,
      MAX_BULK_BLOCKS,
      MAX_LOOKBACK_YEARS,
      RECENCY_DECAY,
      UNDATED_RECENCY_WEIGHT,
    }),
    addQuestion,
    updateQuestion,
    deleteQuestion,
    listQuestions,
    parseBulkBlocks,
    bulkImport,
    computeAnalytics,
    lookupRef,
    ctRef,
    renderList,
    renderAnalytics,
    renderMath,
    getBackup: () => structuredClone(state),
    restoreBackup,
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
