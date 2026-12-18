/* Career and Research workspace: skills tracker, applications tracker, Markdown CV export,
   and research paper library with safe BibTeX import/export, IEEE citation formatting, and literature review Markdown export. */
(function () {
  "use strict";

  const KEY = "bsd_career_research_v1";

  const APPLICATION_TYPES = Object.freeze([
    "internship",
    "scholarship",
    "competition",
    "higher study",
    "certification",
  ]);
  const APPLICATION_TYPE_LABELS = Object.freeze({
    internship: "Internship",
    scholarship: "Scholarship",
    competition: "Competition",
    "higher study": "Higher study",
    certification: "Certification",
  });

  const APPLICATION_STATUSES = Object.freeze([
    "planned",
    "applied",
    "interview",
    "accepted",
    "rejected",
  ]);
  const APPLICATION_STATUS_LABELS = Object.freeze({
    planned: "Planned",
    applied: "Applied",
    interview: "Interview",
    accepted: "Accepted",
    rejected: "Rejected",
  });

  const READ_STATUSES = Object.freeze(["to-read", "reading", "read"]);
  const READ_STATUS_LABELS = Object.freeze({
    "to-read": "To read",
    reading: "Reading",
    read: "Read",
  });

  const ENTRY_TYPES = Object.freeze([
    "article",
    "inproceedings",
    "conference",
    "book",
    "incollection",
    "phdthesis",
    "mastersthesis",
    "techreport",
    "misc",
    "unpublished",
  ]);

  const MAX_SKILLS = 150;
  const MAX_APPLICATIONS = 200;
  const MAX_PAPERS = 500;
  const MAX_BIBTEX_CHARS = 100000;
  const MAX_BIBTEX_ENTRIES = 100;
  const MAX_MACROS = 100;

  const MAX_SKILL_NAME = 80;
  const MAX_SKILL_CAT = 60;
  const MAX_SKILL_EVIDENCE = 400;

  const MAX_APP_TITLE = 140;
  const MAX_APP_ORG = 120;
  const MAX_APP_NOTES = 2000;
  const MAX_URL = 500;

  const MAX_CV_LINE = 160;
  const MAX_CV_BLOCK = 4000;

  const MAX_PAPER_KEY = 80;
  const MAX_PAPER_TITLE = 300;
  const MAX_PAPER_AUTHORS = 500;
  const MAX_PAPER_VENUE = 200;
  const MAX_PAPER_SHORT = 60;
  const MAX_PAPER_DOI = 160;
  const MAX_PAPER_NOTES = 4000;
  const MAX_TAGS = 15;
  const MAX_TAG_LEN = 40;

  const CV_FIELDS = Object.freeze([
    ["name", "Full name", MAX_CV_LINE],
    ["headline", "Headline", MAX_CV_LINE],
    ["email", "Email", MAX_CV_LINE],
    ["phone", "Phone", MAX_CV_LINE],
    ["location", "Location", MAX_CV_LINE],
    ["links", "Links", MAX_CV_BLOCK],
    ["summary", "Summary", MAX_CV_BLOCK],
    ["education", "Education", MAX_CV_BLOCK],
    ["experience", "Experience", MAX_CV_BLOCK],
    ["projects", "Projects", MAX_CV_BLOCK],
    ["awards", "Awards", MAX_CV_BLOCK],
    ["publications", "Publications", MAX_CV_BLOCK],
  ]);

  const $ = id => document.getElementById(id);
  const el = (tag, value = "", className = "") =>
    Object.assign(document.createElement(tag), { textContent: value, className });
  const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const nowIso = () => new Date().toISOString();
  const round2 = n => Math.round(n * 100) / 100;
  const round6 = n => Math.round(n * 1e6) / 1e6;

  function todayStr() {
    const d = new Date();
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + day;
  }

  let idSeq = 0;
  function makeId(prefix = "cr") {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    idSeq += 1;
    return prefix + "-" + Date.now().toString(36) + "-" + idSeq.toString(36);
  }

  function requireText(value, label, max) {
    if (typeof value !== "string") throw new Error(label + " must be text.");
    const trimmed = value.trim();
    if (!trimmed) throw new Error(label + " is required.");
    if (trimmed.length > max) throw new Error(label + " must be " + max + " characters or fewer.");
    return trimmed;
  }

  function optionalText(value, label, max) {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error(label + " must be text.");
    const trimmed = value.trim();
    if (trimmed.length > max) throw new Error(label + " must be " + max + " characters or fewer.");
    return trimmed;
  }

  function cleanSafeText(value, max) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
  }

  function validateLevel(value) {
    let n;
    if (typeof value === "number") n = value;
    else if (typeof value === "string" && value.trim()) n = Number(value.trim());
    else n = NaN;
    if (!Number.isInteger(n) || n < 1 || n > 5) {
      throw new Error("Skill level must be a whole number from 1 to 5.");
    }
    return n;
  }

  function validateDate(value, label, { required = false } = {}) {
    if (value === undefined || value === null || (typeof value === "string" && !value.trim())) {
      if (required) throw new Error(label + " is required in YYYY-MM-DD format.");
      return "";
    }
    if (typeof value !== "string") throw new Error(label + " must be a YYYY-MM-DD date.");
    const trimmed = value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
      throw new Error(label + " must be in YYYY-MM-DD format.");
    }
    const [y, m, d] = trimmed.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      throw new Error(label + " is not a valid calendar date.");
    }
    return trimmed;
  }

  function validateHttpUrl(value, label = "Link") {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error(label + " must be text.");
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (trimmed.length > MAX_URL) throw new Error(label + " must be " + MAX_URL + " characters or fewer.");
    if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) {
      throw new Error(label + " cannot contain spaces or control characters.");
    }
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
    if (!schemeMatch) throw new Error(label + " must be a valid http or https address.");
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      throw new Error(label + " must start with http:// or https://.");
    }
    if (!/^https?:\/\/(?:[^\s/?#@]+@)?(?:\[[0-9a-fA-F:]+\]|[^\s/?#:@]+)(?::\d{1,5})?(?:[/?#].*)?$/i.test(trimmed)) {
      throw new Error(label + " must be a valid http or https address.");
    }
    if (typeof URL === "function") {
      let parsed;
      try { parsed = new URL(trimmed); } catch {
        throw new Error(label + " must be a valid http or https address.");
      }
      if (parsed && typeof parsed.protocol === "string" && typeof parsed.href === "string") {
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error(label + " must start with http:// or https://.");
        }
        return parsed.href;
      }
    }
    return trimmed;
  }

  function cleanSafeUrl(value) {
    try { return validateHttpUrl(value); } catch { return ""; }
  }

  function validateApplicationType(value) {
    if (typeof value !== "string") {
      throw new Error("Application type must be internship, scholarship, competition, higher study, or certification.");
    }
    const norm = value.trim().toLowerCase().replace(/[_-]+/g, " ").replace(/\s+/g, " ");
    if (!APPLICATION_TYPES.includes(norm)) {
      throw new Error("Application type must be internship, scholarship, competition, higher study, or certification.");
    }
    return norm;
  }

  function validateApplicationStatus(value) {
    if (typeof value !== "string") {
      throw new Error("Application status must be planned, applied, interview, accepted, or rejected.");
    }
    const norm = value.trim().toLowerCase();
    if (!APPLICATION_STATUSES.includes(norm)) {
      throw new Error("Application status must be planned, applied, interview, accepted, or rejected.");
    }
    return norm;
  }

  function validateReadStatus(value) {
    if (typeof value !== "string") {
      throw new Error("Read status must be to-read, reading, or read.");
    }
    const norm = value.trim().toLowerCase();
    if (!READ_STATUSES.includes(norm)) {
      throw new Error("Read status must be to-read, reading, or read.");
    }
    return norm;
  }

  function validateEntryType(value) {
    if (value === undefined || value === null || value === "") return "article";
    if (typeof value !== "string") throw new Error("BibTeX entry type must be text.");
    const norm = value.trim().toLowerCase();
    if (!ENTRY_TYPES.includes(norm)) {
      throw new Error("Unsupported BibTeX entry type: " + norm + ".");
    }
    return norm;
  }

  function validateYear(value) {
    if (value === undefined || value === null) return "";
    const str = String(value).trim();
    if (!str) return "";
    if (!/^\d{4}$/.test(str)) {
      throw new Error("Publication year must be a 4-digit year between 1800 and 2100.");
    }
    const y = Number(str);
    if (y < 1800 || y > 2100) {
      throw new Error("Publication year must be a 4-digit year between 1800 and 2100.");
    }
    return str;
  }

  function cleanTags(raw, strict = false) {
    let list;
    if (raw === undefined || raw === null || raw === "") {
      list = [];
    } else if (Array.isArray(raw)) {
      list = raw;
    } else if (typeof raw === "string") {
      list = raw.split(/[;,]/);
    } else {
      if (strict) throw new Error("Tags must be a comma-separated string or list.");
      list = [];
    }
    const out = [];
    const seen = new Set();
    for (const item of list) {
      if (typeof item !== "string") {
        if (strict) throw new Error("Each tag must be text.");
        continue;
      }
      const trimmed = item.trim().replace(/\s+/g, " ");
      if (!trimmed) continue;
      if (trimmed.length > MAX_TAG_LEN) {
        if (strict) throw new Error("Each tag must be " + MAX_TAG_LEN + " characters or fewer.");
        continue;
      }
      const key = trimmed.toLowerCase();
      if (seen.has(key)) continue;
      if (out.length >= MAX_TAGS) {
        if (strict) throw new Error("Use up to " + MAX_TAGS + " tags per paper.");
        break;
      }
      seen.add(key);
      out.push(trimmed);
    }
    return out;
  }

  function emptyCvProfile() {
    const out = {};
    for (const [key] of CV_FIELDS) out[key] = "";
    return out;
  }

  function cleanCvProfile(raw, strict = false) {
    if (raw === undefined || raw === null) return emptyCvProfile();
    if (!isRecord(raw)) {
      if (strict) throw new Error("Enter CV profile fields.");
      return emptyCvProfile();
    }
    const out = {};
    for (const [key, label, max] of CV_FIELDS) {
      out[key] = strict ? optionalText(raw[key], label, max) : cleanSafeText(raw[key], max);
    }
    return out;
  }

  function cleanSkill(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("skill");
    const name = cleanSafeText(raw.name, MAX_SKILL_NAME);
    if (!name || seen.has(id)) return null;
    let level;
    try { level = validateLevel(raw.level); } catch { return null; }
    seen.add(id);
    return {
      id,
      name,
      category: cleanSafeText(raw.category, MAX_SKILL_CAT),
      level,
      evidence: cleanSafeText(raw.evidence, MAX_SKILL_EVIDENCE),
      updated: cleanSafeText(raw.updated, 32) || nowIso(),
    };
  }

  function cleanApplication(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("app");
    const title = cleanSafeText(raw.title, MAX_APP_TITLE);
    if (!title || seen.has(id)) return null;
    let type, status, deadline;
    try {
      type = validateApplicationType(raw.type);
      status = validateApplicationStatus(raw.status || "planned");
      deadline = validateDate(raw.deadline, "Deadline", { required: false });
    } catch { return null; }
    seen.add(id);
    return {
      id,
      title,
      organization: cleanSafeText(raw.organization, MAX_APP_ORG),
      type,
      deadline,
      status,
      link: cleanSafeUrl(raw.link),
      notes: cleanSafeText(raw.notes, MAX_APP_NOTES),
      updated: cleanSafeText(raw.updated, 32) || nowIso(),
    };
  }

  function cleanPaper(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("paper");
    const title = cleanSafeText(raw.title, MAX_PAPER_TITLE);
    if (!title || seen.has(id)) return null;
    let entryType, year, readStatus;
    try {
      entryType = validateEntryType(raw.entryType);
      year = validateYear(raw.year);
      readStatus = validateReadStatus(raw.readStatus || "to-read");
    } catch { return null; }
    seen.add(id);
    return {
      id,
      citeKey: cleanSafeText(raw.citeKey, MAX_PAPER_KEY),
      entryType,
      title,
      authors: cleanSafeText(raw.authors, MAX_PAPER_AUTHORS),
      venue: cleanSafeText(raw.venue, MAX_PAPER_VENUE),
      year,
      volume: cleanSafeText(raw.volume, MAX_PAPER_SHORT),
      issue: cleanSafeText(raw.issue, MAX_PAPER_SHORT),
      pages: cleanSafeText(raw.pages, MAX_PAPER_SHORT),
      doi: cleanSafeText(raw.doi, MAX_PAPER_DOI),
      url: cleanSafeUrl(raw.url),
      tags: cleanTags(raw.tags, false),
      readStatus,
      notes: cleanSafeText(raw.notes, MAX_PAPER_NOTES),
      updated: cleanSafeText(raw.updated, 32) || nowIso(),
    };
  }

  function cleanList(raw, limit, cleaner) {
    const out = [], seen = new Set();
    for (const item of Array.isArray(raw) ? raw : []) {
      if (out.length >= limit) break;
      const cleaned = cleaner(item, seen);
      if (cleaned) out.push(cleaned);
    }
    return out;
  }

  function normalize(raw) {
    return {
      skills: cleanList(raw?.skills, MAX_SKILLS, cleanSkill),
      applications: cleanList(raw?.applications, MAX_APPLICATIONS, cleanApplication),
      cvProfile: cleanCvProfile(raw?.cvProfile, false),
      papers: cleanList(raw?.papers, MAX_PAPERS, cleanPaper),
    };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
  catch { state = normalize(); }

  function put(next) {
    BSDStore.setItem(KEY, JSON.stringify(next));
    state = next;
    document.dispatchEvent(new Event("planner:career-research-changed"));
  }

  function mergeExisting(existing, raw) {
    if (!existing) return raw;
    const patch = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined) patch[key] = value;
    }
    return { ...existing, ...patch };
  }

  // ── Skills API ──
  function listSkills(search = "") {
    const q = String(search || "").trim().toLocaleLowerCase();
    return state.skills
      .filter(s => !q || [s.name, s.category, s.evidence].some(f => f.toLocaleLowerCase().includes(q)))
      .sort((a, b) => b.level - a.level || a.name.localeCompare(b.name))
      .map(s => structuredClone(s));
  }

  function saveSkill(raw) {
    if (!isRecord(raw)) throw new Error("Enter skill details.");
    const existingIdx = typeof raw.id === "string" && raw.id.trim()
      ? state.skills.findIndex(s => s.id === raw.id.trim()) : -1;
    const existing = existingIdx >= 0 ? state.skills[existingIdx] : null;
    if (!existing && state.skills.length >= MAX_SKILLS) {
      throw new Error("You can store up to " + MAX_SKILLS + " skills.");
    }
    const merged = mergeExisting(existing, raw);
    const next = {
      id: existing ? existing.id : makeId("skill"),
      name: requireText(merged.name, "Skill name", MAX_SKILL_NAME),
      category: optionalText(merged.category, "Skill category", MAX_SKILL_CAT),
      level: validateLevel(merged.level),
      evidence: optionalText(merged.evidence, "Evidence", MAX_SKILL_EVIDENCE),
      updated: nowIso(),
    };
    const skills = existing
      ? state.skills.map((item, i) => i === existingIdx ? next : item)
      : [next, ...state.skills];
    put({ ...state, skills });
    return structuredClone(next);
  }

  function removeSkill(id) {
    const next = state.skills.filter(s => s.id !== id);
    if (next.length === state.skills.length) return false;
    put({ ...state, skills: next });
    return true;
  }

  function skillSummary(skillsOverride) {
    const items = Array.isArray(skillsOverride) ? skillsOverride : state.skills;
    const byLevel = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    let count = 0;
    for (const item of items) {
      if (!item || !Number.isInteger(item.level) || item.level < 1 || item.level > 5) continue;
      byLevel[item.level] += 1;
      sum += item.level;
      count += 1;
    }
    const averageLevel = count ? round6(sum / count) : 0;
    const proficiencyPct = count ? round6((sum / (count * 5)) * 100) : 0;
    return { count, averageLevel, proficiencyPct, byLevel };
  }

  // ── Application Tracker API ──
  function daysUntil(deadline, todayOverride) {
    const target = validateDate(deadline, "Deadline", { required: true });
    const base = validateDate(todayOverride || todayStr(), "Reference date", { required: true });
    const [ty, tm, td] = base.split("-").map(Number);
    const [dy, dm, dd] = target.split("-").map(Number);
    return Math.round((Date.UTC(dy, dm - 1, dd) - Date.UTC(ty, tm - 1, td)) / 86400000);
  }

  function listApplications({ search = "", type = "", status = "" } = {}) {
    const q = String(search || "").trim().toLocaleLowerCase();
    const typeFilter = String(type || "").trim().toLowerCase();
    const statusFilter = String(status || "").trim().toLowerCase();
    return state.applications
      .filter(app => (!typeFilter || app.type === typeFilter) &&
        (!statusFilter || app.status === statusFilter) &&
        (!q || [app.title, app.organization, app.notes, app.type, app.status].some(f => f.toLocaleLowerCase().includes(q))))
      .sort((a, b) => (a.deadline || "9999-12-31").localeCompare(b.deadline || "9999-12-31") ||
        a.title.localeCompare(b.title))
      .map(app => structuredClone(app));
  }

  function saveApplication(raw) {
    if (!isRecord(raw)) throw new Error("Enter application details.");
    const existingIdx = typeof raw.id === "string" && raw.id.trim()
      ? state.applications.findIndex(a => a.id === raw.id.trim()) : -1;
    const existing = existingIdx >= 0 ? state.applications[existingIdx] : null;
    if (!existing && state.applications.length >= MAX_APPLICATIONS) {
      throw new Error("You can store up to " + MAX_APPLICATIONS + " applications.");
    }
    const merged = mergeExisting(existing, raw);
    const next = {
      id: existing ? existing.id : makeId("app"),
      title: requireText(merged.title, "Application title", MAX_APP_TITLE),
      organization: optionalText(merged.organization, "Organization", MAX_APP_ORG),
      type: validateApplicationType(merged.type),
      deadline: validateDate(merged.deadline, "Deadline", { required: false }),
      status: validateApplicationStatus(merged.status === undefined ? "planned" : merged.status),
      link: validateHttpUrl(merged.link, "Application link"),
      notes: optionalText(merged.notes, "Notes", MAX_APP_NOTES),
      updated: nowIso(),
    };
    const applications = existing
      ? state.applications.map((item, i) => i === existingIdx ? next : item)
      : [next, ...state.applications];
    put({ ...state, applications });
    return structuredClone(next);
  }

  function removeApplication(id) {
    const next = state.applications.filter(a => a.id !== id);
    if (next.length === state.applications.length) return false;
    put({ ...state, applications: next });
    return true;
  }

  function applicationSummary(appsOverride, todayOverride) {
    const items = Array.isArray(appsOverride) ? appsOverride : state.applications;
    const today = validateDate(todayOverride || todayStr(), "Reference date", { required: true });
    const byType = Object.fromEntries(APPLICATION_TYPES.map(t => [t, 0]));
    const byStatus = Object.fromEntries(APPLICATION_STATUSES.map(s => [s, 0]));
    let upcomingCount = 0;
    let overdueCount = 0;
    let nearestDeadline = null;
    for (const app of items) {
      if (!app) continue;
      if (byType[app.type] !== undefined) byType[app.type] += 1;
      if (byStatus[app.status] !== undefined) byStatus[app.status] += 1;
      if (!app.deadline) continue;
      const active = app.status === "planned" || app.status === "applied" || app.status === "interview";
      if (!active) continue;
      const diff = daysUntil(app.deadline, today);
      if (diff >= 0) {
        upcomingCount += 1;
        if (!nearestDeadline || app.deadline < nearestDeadline) nearestDeadline = app.deadline;
      } else {
        overdueCount += 1;
      }
    }
    return { total: items.length, byType, byStatus, upcomingCount, overdueCount, nearestDeadline };
  }

  // ── CV Profile & Markdown CV Export ──
  function getCvProfile() {
    return structuredClone(state.cvProfile);
  }

  function saveCvProfile(raw) {
    const next = cleanCvProfile(raw, true);
    put({ ...state, cvProfile: next });
    return structuredClone(next);
  }

  function exportCvMarkdown(profileOverride, { includeSkills = true, includePapers = false, skillsOverride, papersOverride } = {}) {
    const profile = profileOverride !== undefined ? cleanCvProfile(profileOverride, true) : state.cvProfile;
    const skills = Array.isArray(skillsOverride) ? skillsOverride : state.skills;
    const papers = Array.isArray(papersOverride) ? papersOverride : state.papers;
    const sections = [];

    if (profile.name) sections.push("# " + profile.name);
    if (profile.headline) sections.push(profile.headline);

    const contact = [profile.email, profile.phone, profile.location, profile.links].filter(Boolean);
    if (contact.length) sections.push(contact.join(" | "));

    if (profile.summary) sections.push("## Summary\n\n" + profile.summary);
    if (profile.education) sections.push("## Education\n\n" + profile.education);
    if (profile.experience) sections.push("## Experience\n\n" + profile.experience);
    if (profile.projects) sections.push("## Projects\n\n" + profile.projects);

    if (includeSkills && skills.length) {
      const lines = skills.map(s => {
        const cat = s.category ? "[" + s.category + "] " : "";
        const ev = s.evidence ? ": " + s.evidence : "";
        return "- " + cat + s.name + " (Level " + s.level + "/5)" + ev;
      });
      sections.push("## Skills\n\n" + lines.join("\n"));
    }

    if (profile.awards) sections.push("## Awards\n\n" + profile.awards);

    const pubLines = [];
    if (profile.publications) pubLines.push(profile.publications);
    if (includePapers && papers.length) {
      pubLines.push(papers.map((p, idx) => (idx + 1) + ". " + formatIeeeCitation(p)).join("\n"));
    }
    if (pubLines.length) sections.push("## Publications\n\n" + pubLines.join("\n\n"));

    if (!sections.length) {
      throw new Error("Enter at least one CV field or skill before exporting Markdown CV.");
    }
    return sections.join("\n\n") + "\n";
  }

  // ── Safe BibTeX Parser & Research Library ──
  function unescapeAndStripBraces(raw) {
    let out = "";
    for (let i = 0; i < raw.length; i++) {
      const ch = raw[i];
      if (ch === "\\" && i + 1 < raw.length) {
        const next = raw[i + 1];
        if (next === "{" || next === "}" || next === "&" || next === "%" || next === "_" || next === "#" || next === "$") {
          out += next;
          i++;
          continue;
        }
        if (next === '"' || next === "'" || next === "`" || next === "^" || next === "~") {
          // Keep base letter cleanly when simple LaTeX accent precedes a single char.
          continue;
        }
      }
      if (ch === "{" || ch === "}") continue;
      out += ch;
    }
    return out.replace(/\s+/g, " ").trim();
  }

  function skipWs(text, pos) {
    while (pos < text.length && /\s/.test(text[pos])) pos++;
    return pos;
  }

  function scanBalanced(text, pos, openChar, closeChar, citeKey) {
    let depth = 0;
    let out = "";
    const len = text.length;
    while (pos < len) {
      const ch = text[pos];
      if (ch === "\\" && pos + 1 < len) {
        out += ch + text[pos + 1];
        pos += 2;
        continue;
      }
      if (ch === openChar) {
        if (depth > 0) out += ch;
        depth++;
        pos++;
        continue;
      }
      if (ch === closeChar) {
        depth--;
        pos++;
        if (depth === 0) return { value: out, next: pos };
        out += ch;
        continue;
      }
      out += ch;
      pos++;
    }
    throw new Error("Unclosed '" + openChar + "' in BibTeX entry" + (citeKey ? " '" + citeKey + "'" : "") + ".");
  }

  function scanQuoted(text, pos, citeKey) {
    pos++; // skip opening "
    let depth = 0;
    let out = "";
    const len = text.length;
    while (pos < len) {
      const ch = text[pos];
      if (ch === "\\" && pos + 1 < len) {
        const next = text[pos + 1];
        if (next === '"') out += '"';
        else out += ch + next;
        pos += 2;
        continue;
      }
      if (ch === "{") { depth++; out += ch; pos++; continue; }
      if (ch === "}") {
        if (depth > 0) depth--;
        out += ch;
        pos++;
        continue;
      }
      if (ch === '"' && depth === 0) return { value: out, next: pos + 1 };
      out += ch;
      pos++;
    }
    throw new Error("Unclosed quote in BibTeX entry" + (citeKey ? " '" + citeKey + "'" : "") + ".");
  }

  function parseBibValue(text, pos, macros, citeKey) {
    const parts = [];
    while (pos < text.length) {
      pos = skipWs(text, pos);
      const ch = text[pos];
      if (ch === "{") {
        const res = scanBalanced(text, pos, "{", "}", citeKey);
        parts.push(res.value);
        pos = res.next;
      } else if (ch === '"') {
        const res = scanQuoted(text, pos, citeKey);
        parts.push(res.value);
        pos = res.next;
      } else {
        const start = pos;
        while (pos < text.length && /[a-zA-Z0-9_.:/-]/.test(text[pos])) pos++;
        if (pos === start) {
          throw new Error("Unexpected character in BibTeX value for entry '" + citeKey + "'.");
        }
        const token = text.slice(start, pos);
        const macro = macros.get(token.toLowerCase());
        parts.push(macro !== undefined ? macro : token);
      }
      const after = skipWs(text, pos);
      if (text[after] === "#") {
        pos = after + 1;
        continue;
      }
      pos = after;
      break;
    }
    return { value: parts.join(""), next: pos };
  }

  function parseBibtex(source) {
    if (typeof source !== "string") throw new Error("BibTeX input must be text.");
    if (source.length > MAX_BIBTEX_CHARS) {
      throw new Error("BibTeX input must be " + MAX_BIBTEX_CHARS + " characters or fewer.");
    }
    if (!source.trim()) throw new Error("Paste at least one BibTeX entry.");

    const macros = new Map([
      ["jan", "Jan."], ["feb", "Feb."], ["mar", "Mar."], ["apr", "Apr."],
      ["may", "May"], ["jun", "June"], ["jul", "July"], ["aug", "Aug."],
      ["sep", "Sep."], ["oct", "Oct."], ["nov", "Nov."], ["dec", "Dec."],
    ]);
    const entries = [];
    let pos = 0;
    const len = source.length;

    while (pos < len) {
      const at = source.indexOf("@", pos);
      if (at < 0) break;
      pos = at + 1;
      const typeStart = pos;
      while (pos < len && /[a-zA-Z]/.test(source[pos])) pos++;
      const rawType = source.slice(typeStart, pos).toLowerCase();
      if (!rawType) continue;

      pos = skipWs(source, pos);
      const openChar = source[pos];
      if (openChar !== "{" && openChar !== "(") {
        throw new Error("Expected '{' or '(' after @" + rawType + ".");
      }
      const closeChar = openChar === "{" ? "}" : ")";

      if (rawType === "comment" || rawType === "preamble") {
        pos = scanBalanced(source, pos, openChar, closeChar, rawType).next;
        continue;
      }

      if (rawType === "string") {
        const block = scanBalanced(source, pos, openChar, closeChar, "string");
        pos = block.next;
        const eq = block.value.indexOf("=");
        if (eq > 0 && macros.size < MAX_MACROS) {
          const macroKey = block.value.slice(0, eq).trim().toLowerCase();
          if (/^[a-zA-Z0-9_-]+$/.test(macroKey)) {
            const parsed = parseBibValue(block.value, eq + 1, macros, "string");
            macros.set(macroKey, parsed.value);
          }
        }
        continue;
      }

      if (entries.length >= MAX_BIBTEX_ENTRIES) {
        throw new Error("Import up to " + MAX_BIBTEX_ENTRIES + " BibTeX entries at a time.");
      }

      pos++; // skip { or (
      const keyStart = pos;
      while (pos < len && source[pos] !== "," && source[pos] !== closeChar) pos++;
      if (pos >= len || source[pos] !== ",") {
        throw new Error("BibTeX entry @" + rawType + " is missing a comma after its cite key.");
      }
      const citeKey = source.slice(keyStart, pos).trim().slice(0, MAX_PAPER_KEY);
      if (!citeKey || /\s/.test(citeKey)) {
        throw new Error("BibTeX entry @" + rawType + " needs a valid cite key without spaces.");
      }
      pos++; // skip comma

      const fields = {};
      while (pos < len) {
        pos = skipWs(source, pos);
        while (source[pos] === ",") {
          pos++;
          pos = skipWs(source, pos);
        }
        if (source[pos] === closeChar) {
          pos++;
          break;
        }
        if (pos >= len) {
          throw new Error("Unclosed BibTeX entry '" + citeKey + "'.");
        }
        const fStart = pos;
        while (pos < len && /[a-zA-Z0-9_-]/.test(source[pos])) pos++;
        const fieldName = source.slice(fStart, pos).toLowerCase();
        if (!fieldName) {
          throw new Error("Malformed field name in BibTeX entry '" + citeKey + "'.");
        }
        pos = skipWs(source, pos);
        if (source[pos] !== "=") {
          throw new Error("Expected '=' after field '" + fieldName + "' in BibTeX entry '" + citeKey + "'.");
        }
        pos++;
        const parsed = parseBibValue(source, pos, macros, citeKey);
        fields[fieldName] = unescapeAndStripBraces(parsed.value);
        pos = parsed.next;
      }

      const entryType = ENTRY_TYPES.includes(rawType) ? rawType : "misc";
      const title = requireText(fields.title || "", "Title in BibTeX entry '" + citeKey + "'", MAX_PAPER_TITLE);
      const rawYear = (fields.year || "").match(/\d{4}/)?.[0] || fields.year || "";
      const rawPages = (fields.pages || "").replace(/--+/g, "-");
      const rawDoi = (fields.doi || "").replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, "");
      entries.push({
        citeKey,
        entryType,
        title,
        authors: cleanSafeText(fields.author || fields.editor || "", MAX_PAPER_AUTHORS),
        venue: cleanSafeText(
          fields.journal || fields.booktitle || fields.publisher || fields.school || fields.institution || fields.howpublished || "",
          MAX_PAPER_VENUE
        ),
        year: validateYear(rawYear),
        volume: cleanSafeText(fields.volume || "", MAX_PAPER_SHORT),
        issue: cleanSafeText(fields.number || fields.issue || "", MAX_PAPER_SHORT),
        pages: cleanSafeText(rawPages, MAX_PAPER_SHORT),
        doi: cleanSafeText(rawDoi, MAX_PAPER_DOI),
        url: validateHttpUrl(fields.url || "", "URL in BibTeX entry '" + citeKey + "'"),
        tags: cleanTags(fields.keywords || fields.tags || "", false),
        notes: cleanSafeText(fields.note || fields.annote || "", MAX_PAPER_NOTES),
      });
    }

    if (!entries.length) throw new Error("No valid BibTeX entries found.");
    return entries;
  }

  function autoCiteKey(title, authors, year) {
    const firstAuthor = String(authors || "").split(/\s+and\s+/i)[0]?.trim() || "";
    let surname = "";
    if (firstAuthor.includes(",")) surname = firstAuthor.split(",")[0].trim();
    else {
      const parts = firstAuthor.split(/\s+/).filter(Boolean);
      surname = parts[parts.length - 1] || "";
    }
    const cleanSur = surname.toLowerCase().replace(/[^a-z0-9]/g, "") || "ref";
    const word = String(title || "").toLowerCase().split(/\s+/).find(w => /^[a-z0-9]{3,}$/.test(w)) || "paper";
    return (cleanSur + (year || "") + word).slice(0, MAX_PAPER_KEY);
  }

  function validatePaperInput(raw) {
    if (!isRecord(raw)) throw new Error("Enter paper details.");
    const title = requireText(raw.title, "Paper title", MAX_PAPER_TITLE);
    const authors = optionalText(raw.authors, "Authors", MAX_PAPER_AUTHORS);
    const year = validateYear(raw.year);
    const citeKey = optionalText(raw.citeKey, "Cite key", MAX_PAPER_KEY) || autoCiteKey(title, authors, year);
    return {
      citeKey,
      entryType: validateEntryType(raw.entryType),
      title,
      authors,
      venue: optionalText(raw.venue, "Venue", MAX_PAPER_VENUE),
      year,
      volume: optionalText(raw.volume, "Volume", MAX_PAPER_SHORT),
      issue: optionalText(raw.issue, "Issue", MAX_PAPER_SHORT),
      pages: optionalText(raw.pages, "Pages", MAX_PAPER_SHORT).replace(/--+/g, "-"),
      doi: optionalText(raw.doi, "DOI", MAX_PAPER_DOI).replace(/^https?:\/\/(?:dx\.)?doi\.org\//i, ""),
      url: validateHttpUrl(raw.url, "Paper URL"),
      tags: cleanTags(raw.tags, true),
      readStatus: validateReadStatus(raw.readStatus === undefined ? "to-read" : raw.readStatus),
      notes: optionalText(raw.notes, "Notes", MAX_PAPER_NOTES),
    };
  }

  function listPapers({ search = "", tag = "", readStatus = "" } = {}) {
    const q = String(search || "").trim().toLocaleLowerCase();
    const tagFilter = String(tag || "").trim().toLocaleLowerCase();
    const statusFilter = String(readStatus || "").trim().toLowerCase();
    return state.papers
      .filter(p => (!statusFilter || p.readStatus === statusFilter) &&
        (!tagFilter || p.tags.some(t => t.toLocaleLowerCase() === tagFilter)) &&
        (!q || [p.title, p.authors, p.venue, p.citeKey, p.notes, p.tags.join(" ")].some(f => f.toLocaleLowerCase().includes(q))))
      .sort((a, b) => (b.year || "").localeCompare(a.year || "") || a.title.localeCompare(b.title))
      .map(p => structuredClone(p));
  }

  function savePaper(raw) {
    if (!isRecord(raw)) throw new Error("Enter paper details.");
    const existingIdx = typeof raw.id === "string" && raw.id.trim()
      ? state.papers.findIndex(p => p.id === raw.id.trim()) : -1;
    const existing = existingIdx >= 0 ? state.papers[existingIdx] : null;
    if (!existing && state.papers.length >= MAX_PAPERS) {
      throw new Error("Paper library can hold up to " + MAX_PAPERS + " papers.");
    }
    const merged = mergeExisting(existing, raw);
    const validated = validatePaperInput(merged);
    const next = {
      id: existing ? existing.id : makeId("paper"),
      ...validated,
      updated: nowIso(),
    };
    const papers = existing
      ? state.papers.map((item, i) => i === existingIdx ? next : item)
      : [next, ...state.papers];
    put({ ...state, papers });
    return structuredClone(next);
  }

  function importBibtex(source, { tags = [], readStatus = "to-read" } = {}) {
    const parsed = parseBibtex(source);
    const defaultTags = cleanTags(tags, true);
    const defaultStatus = validateReadStatus(readStatus);
    const existingKeys = new Set(state.papers.map(p => p.citeKey.toLowerCase()).filter(Boolean));
    const existingTitles = new Set(state.papers.map(p => p.title.toLowerCase()));
    const added = [];
    let skipped = 0;

    for (const entry of parsed) {
      if (state.papers.length + added.length >= MAX_PAPERS) {
        throw new Error("Paper library limit of " + MAX_PAPERS + " papers reached.");
      }
      const keyLow = entry.citeKey.toLowerCase();
      const titleLow = entry.title.toLowerCase();
      if ((keyLow && existingKeys.has(keyLow)) || existingTitles.has(titleLow)) {
        skipped++;
        continue;
      }
      existingKeys.add(keyLow);
      existingTitles.add(titleLow);
      const mergedTags = cleanTags([...entry.tags, ...defaultTags], false);
      added.push({
        id: makeId("paper"),
        ...entry,
        tags: mergedTags,
        readStatus: defaultStatus,
        updated: nowIso(),
      });
    }

    if (added.length) {
      put({ ...state, papers: [...added, ...state.papers] });
    }
    return { added: added.length, skipped, papers: structuredClone(added) };
  }

  function removePaper(id) {
    const next = state.papers.filter(p => p.id !== id);
    if (next.length === state.papers.length) return false;
    put({ ...state, papers: next });
    return true;
  }

  function researchSummary(papersOverride) {
    const items = Array.isArray(papersOverride) ? papersOverride : state.papers;
    let toRead = 0, reading = 0, read = 0;
    const tagCounts = {};
    for (const p of items) {
      if (!p) continue;
      if (p.readStatus === "to-read") toRead++;
      else if (p.readStatus === "reading") reading++;
      else if (p.readStatus === "read") read++;
      for (const tag of Array.isArray(p.tags) ? p.tags : []) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      }
    }
    const total = items.length;
    const completionPct = total ? round6((read / total) * 100) : 0;
    return { total, toRead, reading, read, completionPct, tagCounts };
  }

  // ── IEEE Citation Formatter ──
  function toInitials(token) {
    if (!token) return "";
    if (/^[A-Za-z]\.(?:[A-Za-z]\.)+$/.test(token)) {
      return token.split(".").filter(Boolean).map(c => c.toUpperCase() + ".").join(" ");
    }
    if (token.includes("-")) {
      return token.split("-").filter(Boolean).map(part => part[0].toUpperCase() + ".").join("-");
    }
    return token[0].toUpperCase() + ".";
  }

  function formatSingleIeeeAuthor(raw) {
    const name = raw.trim();
    if (!name) return "";
    if (name.includes(",")) {
      const comma = name.indexOf(",");
      const last = name.slice(0, comma).trim();
      const rest = name.slice(comma + 1).trim();
      const given = rest ? rest.split(/\s+/).filter(Boolean).map(toInitials).join(" ") : "";
      return given ? given + " " + last : last;
    }
    const tokens = name.split(/\s+/).filter(Boolean);
    if (tokens.length === 1) return tokens[0];
    const last = tokens[tokens.length - 1];
    const given = tokens.slice(0, -1).map(toInitials).join(" ");
    return given + " " + last;
  }

  function formatIeeeAuthors(authorsStr) {
    if (!authorsStr || typeof authorsStr !== "string") return "";
    let rawList = authorsStr.split(/\s+and\s+/i).map(s => s.trim()).filter(Boolean);
    if (rawList.length === 1 && rawList[0].includes(";")) {
      rawList = rawList[0].split(";").map(s => s.trim()).filter(Boolean);
    }
    const formatted = rawList.map(formatSingleIeeeAuthor).filter(Boolean);
    if (!formatted.length) return "";
    if (formatted.length === 1) return formatted[0];
    if (formatted.length === 2) return formatted[0] + " and " + formatted[1];
    if (formatted.length <= 6) {
      return formatted.slice(0, -1).join(", ") + ", and " + formatted[formatted.length - 1];
    }
    return formatted[0] + " et al.";
  }

  function resolvePaper(paperOrId) {
    if (typeof paperOrId === "string") {
      const found = state.papers.find(p => p.id === paperOrId);
      if (!found) throw new Error("Paper not found.");
      return found;
    }
    if (isRecord(paperOrId) && typeof paperOrId.title === "string") return paperOrId;
    throw new Error("Paper not found.");
  }

  function formatIeeeCitation(paperOrId) {
    const p = resolvePaper(paperOrId);
    const authors = formatIeeeAuthors(p.authors || "");
    const title = String(p.title || "").trim().replace(/[.,]+$/, "");
    const venue = String(p.venue || "").trim().replace(/,+$/, "");
    const type = (p.entryType || "article").toLowerCase();
    const tail = [];

    if (type === "book") {
      if (venue) tail.push(venue);
      if (p.volume) tail.push("vol. " + p.volume);
      if (p.year) tail.push(p.year);
      if (p.doi) tail.push("doi: " + p.doi);
      const head = (authors ? authors + ", " : "") + title + ".";
      const tailStr = tail.join(", ").replace(/\.+$/, "");
      const body = tailStr ? head + " " + tailStr + "." : head;
      return !p.doi && !venue && p.url ? body + " [Online]. Available: " + p.url : body;
    }

    if (venue) {
      const prefix = (type === "inproceedings" || type === "conference" || type === "incollection") ? "in " : "";
      tail.push(prefix + venue);
    }
    if (p.volume) tail.push("vol. " + p.volume);
    if (p.issue) tail.push("no. " + p.issue);
    if (type === "inproceedings" || type === "conference") {
      if (p.year) tail.push(p.year);
      if (p.pages) tail.push("pp. " + p.pages);
    } else {
      if (p.pages) tail.push("pp. " + p.pages);
      if (p.year) tail.push(p.year);
    }
    if (p.doi) tail.push("doi: " + p.doi);

    const hasTail = tail.length > 0;
    const titlePart = '"' + title + (hasTail ? ',"' : '."');
    let out = (authors ? authors + ", " : "") + titlePart;
    if (hasTail) out += " " + tail.join(", ").replace(/\.+$/, "") + ".";
    if (!p.doi && p.url && (!venue || type === "misc" || type === "unpublished")) {
      out += " [Online]. Available: " + p.url;
    }
    return out;
  }

  // ── BibTeX Export ──
  function escapeBibValue(str) {
    return String(str ?? "").replace(/([{}])/g, "\\$1");
  }

  function exportBibtex(papersOverride) {
    const items = Array.isArray(papersOverride) ? papersOverride : state.papers;
    if (!items.length) throw new Error("Add at least one paper before exporting BibTeX.");
    const usedKeys = new Set();
    return items.map(p => {
      const type = p.entryType || "article";
      let baseKey = (p.citeKey || autoCiteKey(p.title, p.authors, p.year)).replace(/[^a-zA-Z0-9_.:-]/g, "");
      if (!baseKey) baseKey = "ref";
      let key = baseKey;
      let suffix = 2;
      while (usedKeys.has(key.toLowerCase())) {
        key = baseKey + "_" + suffix;
        suffix++;
      }
      usedKeys.add(key.toLowerCase());

      const venueField = (type === "inproceedings" || type === "conference" || type === "incollection") ? "booktitle"
        : type === "book" ? "publisher"
        : type === "techreport" ? "institution"
        : (type === "phdthesis" || type === "mastersthesis") ? "school"
        : (type === "misc" || type === "unpublished") ? "howpublished"
        : "journal";

      const pairs = [
        ["author", p.authors],
        ["title", p.title],
        [venueField, p.venue],
        ["year", p.year],
        ["volume", p.volume],
        ["number", p.issue],
        ["pages", p.pages],
        ["doi", p.doi],
        ["url", p.url],
        ["keywords", Array.isArray(p.tags) ? p.tags.join(", ") : ""],
        ["note", p.notes],
      ].filter(([, val]) => String(val || "").trim() !== "");

      const body = pairs.map(([k, v]) => "  " + k + " = {" + escapeBibValue(v) + "}").join(",\n");
      return "@" + type + "{" + key + ",\n" + body + "\n}";
    }).join("\n\n") + "\n";
  }

  // ── Literature Review Table Markdown Export ──
  function mdCell(value) {
    return String(value ?? "").replace(/\|/g, "\\|").replace(/\r?\n/g, " ");
  }

  function mdTable(headers, rows) {
    return [
      "| " + headers.map(mdCell).join(" | ") + " |",
      "| " + headers.map(() => "---").join(" | ") + " |",
      ...rows.map(row => "| " + row.map(mdCell).join(" | ") + " |"),
    ].join("\n");
  }

  function exportLiteratureReviewMarkdown(papersOverride) {
    const items = Array.isArray(papersOverride) ? papersOverride : state.papers;
    if (!items.length) throw new Error("Add at least one paper before exporting the literature review table.");
    const stats = researchSummary(items);
    const summaryLine = "Papers: " + stats.total +
      " | Read: " + stats.read +
      " | Reading: " + stats.reading +
      " | To read: " + stats.toRead +
      " (" + round2(stats.completionPct).toFixed(1) + "% read)";
    const table = mdTable(
      ["Cite Key", "Authors", "Year", "Title", "Venue", "Status", "Tags", "Notes"],
      items.map(p => [
        p.citeKey || "-",
        p.authors || "-",
        p.year || "-",
        p.title,
        p.venue || "-",
        READ_STATUS_LABELS[p.readStatus] || p.readStatus,
        Array.isArray(p.tags) && p.tags.length ? p.tags.join(", ") : "-",
        p.notes || "-",
      ])
    );
    return "# Literature Review\n\n" + summaryLine + "\n\n" + table + "\n";
  }

  // ── UI Wiring ──
  let activeTab = "career";
  let editingSkillId = null;
  let editingAppId = null;
  let editingPaperId = null;

  const feedback = msg => {
    const node = $("cr-status");
    if (node) node.textContent = msg;
  };

  function actionBtn(label, listener, ariaLabel) {
    const btn = el("button", label, "planner-button");
    btn.type = "button";
    if (ariaLabel) btn.setAttribute("aria-label", ariaLabel);
    btn.addEventListener("click", listener);
    return btn;
  }

  function downloadFile(filename, content, mime = "text/plain;charset=utf-8") {
    if (mime === "text/markdown;charset=utf-8" && window.LearnUI?.download) {
      window.LearnUI.download(filename, content);
      return;
    }
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  async function copyToClipboard(text, fallbackLabel) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      try {
        await navigator.clipboard.writeText(text);
        feedback(fallbackLabel + " copied to clipboard.");
        return;
      } catch { /* fall back to status/preview */ }
    }
    feedback(fallbackLabel + " ready in preview below.");
  }

  function safeLinkNode(url, label = "Open link") {
    if (!url || !/^https?:\/\//i.test(url)) return el("span", "-");
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = label;
    return a;
  }

  function showTab(tab) {
    activeTab = tab === "research" ? "research" : "career";
    for (const btn of document.querySelectorAll("[data-cr-tab]")) {
      btn.setAttribute("aria-pressed", String(btn.dataset.crTab === activeTab));
    }
    for (const panel of document.querySelectorAll("[data-cr-panel]")) {
      panel.hidden = panel.dataset.crPanel !== activeTab;
    }
  }

  function resetSkillForm() {
    editingSkillId = null;
    if ($("cr-skill-name")) $("cr-skill-name").value = "MATLAB / Simulink";
    if ($("cr-skill-category")) $("cr-skill-category").value = "Simulation";
    if ($("cr-skill-level")) $("cr-skill-level").value = "4";
    if ($("cr-skill-evidence")) $("cr-skill-evidence").value = "EEE 212 Numerical Technique Lab control models";
    if ($("cr-skill-submit")) $("cr-skill-submit").textContent = "Add skill";
    if ($("cr-skill-cancel")) $("cr-skill-cancel").hidden = true;
  }

  function resetAppForm() {
    editingAppId = null;
    if ($("cr-app-title")) $("cr-app-title").value = "Power Electronics Summer Intern";
    if ($("cr-app-org")) $("cr-app-org").value = "Example Energy Lab";
    if ($("cr-app-type")) $("cr-app-type").value = "internship";
    if ($("cr-app-deadline")) $("cr-app-deadline").value = "2026-12-31";
    if ($("cr-app-status")) $("cr-app-status").value = "planned";
    if ($("cr-app-link")) $("cr-app-link").value = "https://example.com/internship";
    if ($("cr-app-notes")) $("cr-app-notes").value = "Prepare buck converter portfolio and transcript.";
    if ($("cr-app-submit")) $("cr-app-submit").textContent = "Save application";
    if ($("cr-app-cancel")) $("cr-app-cancel").hidden = true;
  }

  function resetPaperForm() {
    editingPaperId = null;
    if ($("cr-paper-title")) $("cr-paper-title").value = "A Review of Bidirectional DC-DC Converters for Microgrids";
    if ($("cr-paper-authors")) $("cr-paper-authors").value = "A. Rahman and S. Hasan";
    if ($("cr-paper-type")) $("cr-paper-type").value = "article";
    if ($("cr-paper-venue")) $("cr-paper-venue").value = "IEEE Transactions on Power Electronics";
    if ($("cr-paper-year")) $("cr-paper-year").value = "2025";
    if ($("cr-paper-volume")) $("cr-paper-volume").value = "40";
    if ($("cr-paper-issue")) $("cr-paper-issue").value = "3";
    if ($("cr-paper-pages")) $("cr-paper-pages").value = "1120-1135";
    if ($("cr-paper-doi")) $("cr-paper-doi").value = "10.1109/TPEL.2025.00001";
    if ($("cr-paper-url")) $("cr-paper-url").value = "https://ieeexplore.ieee.org";
    if ($("cr-paper-key")) $("cr-paper-key").value = "rahman2025bidirectional";
    if ($("cr-paper-tags")) $("cr-paper-tags").value = "microgrid, dc-dc";
    if ($("cr-paper-status")) $("cr-paper-status").value = "to-read";
    if ($("cr-paper-notes")) $("cr-paper-notes").value = "Compares efficiency and zero-voltage switching across dual active bridge topologies.";
    if ($("cr-paper-submit")) $("cr-paper-submit").textContent = "Save paper";
    if ($("cr-paper-cancel")) $("cr-paper-cancel").hidden = true;
  }

  function renderSkills() {
    const list = $("cr-skills-list");
    const summaryEl = $("cr-skill-summary");
    if (!list) return;
    const items = listSkills();
    const stats = skillSummary(items);
    if (summaryEl) {
      summaryEl.textContent = stats.count
        ? stats.count + " skills | Mean level: " + stats.averageLevel.toFixed(2) + " / 5 (" + stats.proficiencyPct.toFixed(1) + "%)"
        : "No skills recorded yet.";
    }
    if (!items.length) {
      list.replaceChildren(el("li", "Add skills above to track proficiency and evidence.", "cgpa-hint"));
      return;
    }
    list.replaceChildren(...items.map(skill => {
      const li = el("li", "", "cr-item-card");
      const head = el("div", "", "cr-item-head");
      const titleWrap = el("div");
      titleWrap.append(el("strong", skill.name));
      if (skill.category) titleWrap.append(el("span", " [" + skill.category + "]", "cgpa-hint"));
      const badge = el("span", "Level " + skill.level + "/5", skill.level >= 4 ? "projects-ok-badge" : "badge badge-ct");
      head.append(titleWrap, badge);
      li.append(head);
      if (skill.evidence) li.append(el("p", skill.evidence, "cgpa-hint"));

      const acts = el("div", "", "planner-actions");
      const minus = actionBtn("-1", () => {
        try {
          saveSkill({ id: skill.id, level: skill.level - 1 });
          renderSkills();
          feedback("Updated skill level.");
        } catch (err) { feedback(err.message); }
      }, "Decrease level for " + skill.name);
      minus.disabled = skill.level <= 1;
      const plus = actionBtn("+1", () => {
        try {
          saveSkill({ id: skill.id, level: skill.level + 1 });
          renderSkills();
          feedback("Updated skill level.");
        } catch (err) { feedback(err.message); }
      }, "Increase level for " + skill.name);
      plus.disabled = skill.level >= 5;
      const edit = actionBtn("Edit", () => {
        editingSkillId = skill.id;
        $("cr-skill-name").value = skill.name;
        $("cr-skill-category").value = skill.category;
        $("cr-skill-level").value = String(skill.level);
        $("cr-skill-evidence").value = skill.evidence;
        $("cr-skill-submit").textContent = "Update skill";
        $("cr-skill-cancel").hidden = false;
        $("cr-skill-name")?.focus();
      }, "Edit " + skill.name);
      const del = actionBtn("Remove", () => {
        removeSkill(skill.id);
        if (editingSkillId === skill.id) resetSkillForm();
        renderSkills();
        feedback("Skill removed.");
      }, "Remove " + skill.name);
      acts.append(minus, plus, edit, del);
      li.append(acts);
      return li;
    }));
  }

  function renderApplications() {
    const list = $("cr-apps-list");
    const summaryEl = $("cr-app-summary");
    if (!list) return;
    const allApps = state.applications;
    const stats = applicationSummary(allApps);
    if (summaryEl) {
      summaryEl.textContent = stats.total
        ? stats.total + " total | Upcoming: " + stats.upcomingCount + " | Overdue: " + stats.overdueCount +
          (stats.nearestDeadline ? " | Nearest: " + stats.nearestDeadline : "")
        : "No applications tracked yet.";
    }

    const filtered = listApplications({
      search: $("cr-app-search")?.value || "",
      type: $("cr-app-filter-type")?.value || "",
      status: $("cr-app-filter-status")?.value || "",
    });
    if (!filtered.length) {
      list.replaceChildren(el("li", "No applications match this filter.", "cgpa-hint"));
      return;
    }

    const today = todayStr();
    list.replaceChildren(...filtered.map(app => {
      const li = el("li", "", "cr-item-card");
      const head = el("div", "", "cr-item-head");
      const titleWrap = el("div");
      titleWrap.append(el("strong", app.title));
      if (app.organization) titleWrap.append(el("span", " - " + app.organization, "cgpa-hint"));
      const badges = el("div", "", "planner-actions");
      badges.append(
        el("span", APPLICATION_TYPE_LABELS[app.type] || app.type, "badge badge-ct"),
        el("span", APPLICATION_STATUS_LABELS[app.status] || app.status,
          app.status === "accepted" ? "projects-ok-badge"
            : app.status === "rejected" ? "projects-short-badge"
            : "badge badge-other")
      );
      head.append(titleWrap, badges);
      li.append(head);

      if (app.deadline) {
        const diff = daysUntil(app.deadline, today);
        const dayText = diff === 0 ? "Due today" : diff > 0 ? diff + " days left" : Math.abs(diff) + " days ago";
        li.append(el("p", "Deadline: " + app.deadline + " (" + dayText + ")", "cgpa-hint"));
      }
      if (app.notes) li.append(el("p", app.notes, "cgpa-hint"));

      const acts = el("div", "", "planner-actions");
      if (app.link) acts.append(safeLinkNode(app.link, "Open link"));
      const statusSel = document.createElement("select");
      statusSel.setAttribute("aria-label", "Status for " + app.title);
      for (const s of APPLICATION_STATUSES) {
        statusSel.append(new Option(APPLICATION_STATUS_LABELS[s], s));
      }
      statusSel.value = app.status;
      statusSel.addEventListener("change", () => {
        try {
          saveApplication({ id: app.id, status: statusSel.value });
          renderApplications();
          feedback("Updated application status.");
        } catch (err) { feedback(err.message); }
      });

      const edit = actionBtn("Edit", () => {
        editingAppId = app.id;
        $("cr-app-title").value = app.title;
        $("cr-app-org").value = app.organization;
        $("cr-app-type").value = app.type;
        $("cr-app-deadline").value = app.deadline;
        $("cr-app-status").value = app.status;
        $("cr-app-link").value = app.link;
        $("cr-app-notes").value = app.notes;
        $("cr-app-submit").textContent = "Update application";
        $("cr-app-cancel").hidden = false;
        $("cr-app-title")?.focus();
      }, "Edit " + app.title);
      const del = actionBtn("Remove", () => {
        removeApplication(app.id);
        if (editingAppId === app.id) resetAppForm();
        renderApplications();
        feedback("Application removed.");
      }, "Remove " + app.title);
      acts.append(statusSel, edit, del);
      li.append(acts);
      return li;
    }));
  }

  function renderCvForm() {
    const profile = state.cvProfile;
    for (const [key] of CV_FIELDS) {
      const input = $("cr-cv-" + key);
      if (input) input.value = profile[key] || "";
    }
  }

  function readCvFormValues() {
    const raw = {};
    for (const [key] of CV_FIELDS) {
      raw[key] = $("cr-cv-" + key)?.value || "";
    }
    return raw;
  }

  function renderPapers() {
    const list = $("cr-papers-list");
    const summaryEl = $("cr-research-summary");
    const tagSel = $("cr-paper-filter-tag");
    if (!list) return;

    const stats = researchSummary(state.papers);
    if (summaryEl) {
      summaryEl.textContent = stats.total
        ? stats.total + " papers | Read: " + stats.read + " | Reading: " + stats.reading +
          " | To read: " + stats.toRead + " (" + stats.completionPct.toFixed(1) + "%)"
        : "No papers in library yet.";
    }

    if (tagSel) {
      const prev = tagSel.value;
      const tags = Object.keys(stats.tagCounts).sort((a, b) => a.localeCompare(b));
      tagSel.replaceChildren(new Option("All tags", ""), ...tags.map(t => new Option(t + " (" + stats.tagCounts[t] + ")", t)));
      if ([...tagSel.options].some(o => o.value === prev)) tagSel.value = prev;
    }

    const filtered = listPapers({
      search: $("cr-paper-search")?.value || "",
      tag: $("cr-paper-filter-tag")?.value || "",
      readStatus: $("cr-paper-filter-status")?.value || "",
    });
    if (!filtered.length) {
      list.replaceChildren(el("li", "No papers match this filter.", "cgpa-hint"));
      return;
    }

    list.replaceChildren(...filtered.map(paper => {
      const li = el("li", "", "cr-item-card");
      const head = el("div", "", "cr-item-head");
      const titleWrap = el("div");
      titleWrap.append(el("strong", paper.title));
      const meta = [paper.authors, paper.venue, paper.year].filter(Boolean).join(" | ");
      if (meta) titleWrap.append(el("p", meta, "cgpa-hint"));
      const badge = el("span", READ_STATUS_LABELS[paper.readStatus] || paper.readStatus,
        paper.readStatus === "read" ? "projects-ok-badge"
          : paper.readStatus === "reading" ? "badge badge-other"
          : "badge badge-ct");
      head.append(titleWrap, badge);
      li.append(head);

      const detailParts = [];
      if (paper.citeKey) detailParts.push("Key: " + paper.citeKey);
      if (paper.doi) detailParts.push("DOI: " + paper.doi);
      if (paper.tags.length) detailParts.push("Tags: " + paper.tags.join(", "));
      if (detailParts.length) li.append(el("p", detailParts.join(" | "), "cgpa-hint"));
      if (paper.notes) li.append(el("p", paper.notes));

      const citeBox = el("p", formatIeeeCitation(paper), "cr-cite-box cgpa-hint");
      li.append(citeBox);

      const acts = el("div", "", "planner-actions");
      if (paper.url) acts.append(safeLinkNode(paper.url, "Open link"));
      const statusSel = document.createElement("select");
      statusSel.setAttribute("aria-label", "Read status for " + paper.title);
      for (const s of READ_STATUSES) {
        statusSel.append(new Option(READ_STATUS_LABELS[s], s));
      }
      statusSel.value = paper.readStatus;
      statusSel.addEventListener("change", () => {
        try {
          savePaper({ id: paper.id, readStatus: statusSel.value });
          renderPapers();
          feedback("Updated read status.");
        } catch (err) { feedback(err.message); }
      });

      const copyCite = actionBtn("Copy IEEE citation", () => {
        const citation = formatIeeeCitation(paper);
        const preview = $("cr-research-preview");
        if (preview) {
          preview.value = citation;
          preview.hidden = false;
        }
        copyToClipboard(citation, "IEEE citation");
      }, "Copy IEEE citation for " + paper.title);

      const edit = actionBtn("Edit", () => {
        editingPaperId = paper.id;
        $("cr-paper-title").value = paper.title;
        $("cr-paper-authors").value = paper.authors;
        $("cr-paper-type").value = paper.entryType;
        $("cr-paper-venue").value = paper.venue;
        $("cr-paper-year").value = paper.year;
        $("cr-paper-volume").value = paper.volume;
        $("cr-paper-issue").value = paper.issue;
        $("cr-paper-pages").value = paper.pages;
        $("cr-paper-doi").value = paper.doi;
        $("cr-paper-url").value = paper.url;
        $("cr-paper-key").value = paper.citeKey;
        $("cr-paper-tags").value = paper.tags.join(", ");
        $("cr-paper-status").value = paper.readStatus;
        $("cr-paper-notes").value = paper.notes;
        $("cr-paper-submit").textContent = "Update paper";
        $("cr-paper-cancel").hidden = false;
        $("cr-paper-title")?.focus();
      }, "Edit " + paper.title);

      const del = actionBtn("Remove", () => {
        removePaper(paper.id);
        if (editingPaperId === paper.id) resetPaperForm();
        renderPapers();
        feedback("Paper removed.");
      }, "Remove " + paper.title);

      acts.append(statusSel, copyCite, edit, del);
      li.append(acts);
      return li;
    }));
  }

  function renderAll() {
    renderSkills();
    renderApplications();
    renderCvForm();
    renderPapers();
  }

  function init() {
    if (!$("view-career-research")) return;

    for (const btn of document.querySelectorAll("[data-cr-tab]")) {
      btn.addEventListener("click", () => showTab(btn.dataset.crTab));
    }

    $("cr-skill-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        saveSkill({
          id: editingSkillId || undefined,
          name: $("cr-skill-name").value,
          category: $("cr-skill-category").value,
          level: $("cr-skill-level").value,
          evidence: $("cr-skill-evidence").value,
        });
        const wasEdit = Boolean(editingSkillId);
        resetSkillForm();
        renderSkills();
        feedback(wasEdit ? "Skill updated." : "Skill added.");
      } catch (err) { feedback(err.message); }
    });
    $("cr-skill-cancel")?.addEventListener("click", () => {
      resetSkillForm();
      feedback("");
    });

    $("cr-app-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        saveApplication({
          id: editingAppId || undefined,
          title: $("cr-app-title").value,
          organization: $("cr-app-org").value,
          type: $("cr-app-type").value,
          deadline: $("cr-app-deadline").value,
          status: $("cr-app-status").value,
          link: $("cr-app-link").value,
          notes: $("cr-app-notes").value,
        });
        const wasEdit = Boolean(editingAppId);
        resetAppForm();
        renderApplications();
        feedback(wasEdit ? "Application updated." : "Application saved.");
      } catch (err) { feedback(err.message); }
    });
    $("cr-app-cancel")?.addEventListener("click", () => {
      resetAppForm();
      feedback("");
    });
    for (const id of ["cr-app-search", "cr-app-filter-type", "cr-app-filter-status"]) {
      $(id)?.addEventListener(id === "cr-app-search" ? "input" : "change", renderApplications);
    }

    $("cr-cv-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        saveCvProfile(readCvFormValues());
        feedback("CV profile fields saved.");
      } catch (err) { feedback(err.message); }
    });

    $("cr-cv-export")?.addEventListener("click", () => {
      try {
        const saved = saveCvProfile(readCvFormValues());
        const includeSkills = $("cr-cv-include-skills") ? $("cr-cv-include-skills").checked : true;
        const includePapers = $("cr-cv-include-papers") ? $("cr-cv-include-papers").checked : false;
        const md = exportCvMarkdown(saved, { includeSkills, includePapers });
        const preview = $("cr-cv-preview");
        if (preview) {
          preview.value = md;
          preview.hidden = false;
        }
        downloadFile("cv.md", md, "text/markdown;charset=utf-8");
        feedback("Markdown CV exported.");
      } catch (err) { feedback(err.message); }
    });

    $("cr-cv-copy")?.addEventListener("click", () => {
      try {
        const saved = saveCvProfile(readCvFormValues());
        const includeSkills = $("cr-cv-include-skills") ? $("cr-cv-include-skills").checked : true;
        const includePapers = $("cr-cv-include-papers") ? $("cr-cv-include-papers").checked : false;
        const md = exportCvMarkdown(saved, { includeSkills, includePapers });
        const preview = $("cr-cv-preview");
        if (preview) {
          preview.value = md;
          preview.hidden = false;
        }
        copyToClipboard(md, "Markdown CV");
      } catch (err) { feedback(err.message); }
    });

    $("cr-bib-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const res = importBibtex($("cr-bib-input").value, {
          tags: $("cr-bib-tags")?.value || "",
          readStatus: $("cr-bib-status")?.value || "to-read",
        });
        renderPapers();
        feedback("Imported " + res.added + " paper(s)" + (res.skipped ? " (" + res.skipped + " duplicate skipped)." : "."));
      } catch (err) { feedback(err.message); }
    });

    $("cr-paper-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        savePaper({
          id: editingPaperId || undefined,
          title: $("cr-paper-title").value,
          authors: $("cr-paper-authors").value,
          entryType: $("cr-paper-type").value,
          venue: $("cr-paper-venue").value,
          year: $("cr-paper-year").value,
          volume: $("cr-paper-volume").value,
          issue: $("cr-paper-issue").value,
          pages: $("cr-paper-pages").value,
          doi: $("cr-paper-doi").value,
          url: $("cr-paper-url").value,
          citeKey: $("cr-paper-key").value,
          tags: $("cr-paper-tags").value,
          readStatus: $("cr-paper-status").value,
          notes: $("cr-paper-notes").value,
        });
        const wasEdit = Boolean(editingPaperId);
        resetPaperForm();
        renderPapers();
        feedback(wasEdit ? "Paper updated." : "Paper saved.");
      } catch (err) { feedback(err.message); }
    });
    $("cr-paper-cancel")?.addEventListener("click", () => {
      resetPaperForm();
      feedback("");
    });

    for (const id of ["cr-paper-search", "cr-paper-filter-tag", "cr-paper-filter-status"]) {
      $(id)?.addEventListener(id === "cr-paper-search" ? "input" : "change", renderPapers);
    }

    $("cr-export-bib")?.addEventListener("click", () => {
      try {
        const bib = exportBibtex(listPapers({
          search: $("cr-paper-search")?.value || "",
          tag: $("cr-paper-filter-tag")?.value || "",
          readStatus: $("cr-paper-filter-status")?.value || "",
        }));
        const preview = $("cr-research-preview");
        if (preview) {
          preview.value = bib;
          preview.hidden = false;
        }
        downloadFile("references.bib", bib, "text/plain;charset=utf-8");
        feedback("BibTeX exported.");
      } catch (err) { feedback(err.message); }
    });

    $("cr-export-lit-md")?.addEventListener("click", () => {
      try {
        const md = exportLiteratureReviewMarkdown(listPapers({
          search: $("cr-paper-search")?.value || "",
          tag: $("cr-paper-filter-tag")?.value || "",
          readStatus: $("cr-paper-filter-status")?.value || "",
        }));
        const preview = $("cr-research-preview");
        if (preview) {
          preview.value = md;
          preview.hidden = false;
        }
        downloadFile("literature-review.md", md, "text/markdown;charset=utf-8");
        feedback("Literature review Markdown exported.");
      } catch (err) { feedback(err.message); }
    });

    document.addEventListener("planner:backup-restored", () => {
      editingSkillId = null;
      editingAppId = null;
      editingPaperId = null;
      renderAll();
    });

    showTab("career");
    renderAll();
  }

  window.CareerResearch = Object.freeze({
    KEY,
    APPLICATION_TYPES,
    APPLICATION_STATUSES,
    READ_STATUSES,
    ENTRY_TYPES,
    listSkills,
    saveSkill,
    removeSkill,
    skillSummary,
    listApplications,
    saveApplication,
    removeApplication,
    applicationSummary,
    daysUntil,
    getCvProfile,
    saveCvProfile,
    exportCvMarkdown,
    parseBibtex,
    importBibtex,
    listPapers,
    savePaper,
    removePaper,
    researchSummary,
    formatIeeeAuthors,
    formatIeeeCitation,
    exportBibtex,
    exportLiteratureReviewMarkdown,
    validateHttpUrl,
    getBackup: () => structuredClone(state),
    restoreBackup(raw) {
      if (!isRecord(raw)) return false;
      const hasAny = ["skills", "applications", "cvProfile", "papers"].some(k => raw[k] !== undefined);
      if (!hasAny) return false;
      if (raw.skills !== undefined && !Array.isArray(raw.skills)) return false;
      if (raw.applications !== undefined && !Array.isArray(raw.applications)) return false;
      if (raw.papers !== undefined && !Array.isArray(raw.papers)) return false;
      if (raw.cvProfile !== undefined && !isRecord(raw.cvProfile)) return false;
      put(normalize(raw));
      return true;
    },
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
