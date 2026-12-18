/* Engineering projects: metadata, task board, milestones, requirements, BDT budget, BOM, and personal component inventory. */
(function () {
  "use strict";

  const KEY = "bsd_projects_v1";
  const TASK_STATUSES = Object.freeze(["todo", "doing", "done"]);
  const TASK_LABELS = Object.freeze({ todo: "To do", doing: "Doing", done: "Done" });

  const MAX_PROJECTS = 60;
  const MAX_TITLE = 120;
  const MAX_COURSE = 32;
  const MAX_DESCRIPTION = 4000;
  const MAX_MEMBERS = 1000;
  const MAX_TASKS = 150;
  const MAX_MILESTONES = 60;
  const MAX_REQUIREMENTS = 100;
  const MAX_BUDGET_LINES = 100;
  const MAX_BOM_ITEMS = 200;
  const MAX_INVENTORY = 500;
  const MAX_ITEM_TEXT = 200;
  const MAX_PART_NAME = 120;
  const MAX_PART_VALUE = 60;
  const MAX_PART_PACKAGE = 60;
  const MAX_URL = 500;
  const MAX_QTY = 1e6;
  const MAX_MONEY = 1e9;

  const $ = id => document.getElementById(id);
  const el = (tag, value = "", className = "") => Object.assign(document.createElement(tag), { textContent: value, className });
  const isRecord = value => Boolean(value) && typeof value === "object" && !Array.isArray(value);
  const now = () => new Date().toISOString();
  const round6 = n => Math.round(n * 1e6) / 1e6;
  const formatBdt = n => Number(n || 0).toFixed(2);
  const formatQty = n => String(round6(Number(n || 0)));
  const normPartText = value => String(value || "").trim().replace(/\s+/g, " ").toLowerCase();
  const partKey = item => [normPartText(item.name), normPartText(item.value), normPartText(item.package)].join("\u0000");

  let idSeq = 0;
  function makeId(prefix = "proj") {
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

  function validateDate(value, label) {
    if (typeof value !== "string") throw new Error(label + " must be a YYYY-MM-DD date.");
    const trimmed = value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) throw new Error(label + " must be in YYYY-MM-DD format.");
    const [y, m, d] = trimmed.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
      throw new Error(label + " is not a valid calendar date.");
    }
    return trimmed;
  }

  function validateNumber(value, label, { min = 0, max = MAX_MONEY, allowZero = true } = {}) {
    let n;
    if (typeof value === "number") n = value;
    else if (typeof value === "string" && value.trim()) n = Number(value.trim());
    else n = NaN;
    if (!Number.isFinite(n)) throw new Error(label + " must be a finite number.");
    if (allowZero ? n < min : n <= min) {
      throw new Error(!allowZero && min === 0 ? label + " must be greater than zero." : label + " must be at least " + min + ".");
    }
    if (n > max) throw new Error(label + " must be at most " + max + ".");
    return round6(n);
  }

  function validateDatasheetUrl(value) {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") throw new Error("Datasheet URL must be text.");
    const trimmed = value.trim();
    if (!trimmed) return "";
    if (trimmed.length > MAX_URL) throw new Error("Datasheet URL must be " + MAX_URL + " characters or fewer.");
    if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) throw new Error("Datasheet URL cannot contain spaces or control characters.");
    const schemeMatch = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(trimmed);
    if (!schemeMatch) throw new Error("Datasheet URL must be a valid http or https address.");
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      throw new Error("Datasheet URL must start with http:// or https://.");
    }
    if (!/^https?:\/\/(?:[^\s/?#@]+@)?(?:\[[0-9a-fA-F:]+\]|[^\s/?#:@]+)(?::\d{1,5})?(?:[/?#].*)?$/i.test(trimmed)) {
      throw new Error("Datasheet URL must be a valid http or https address.");
    }
    if (typeof URL === "function") {
      let parsed;
      try { parsed = new URL(trimmed); } catch {
        throw new Error("Datasheet URL must be a valid http or https address.");
      }
      // harness.js stubs URL as a dummy function returning {}; only use parsed properties from a real URL instance.
      if (parsed && typeof parsed.protocol === "string" && typeof parsed.href === "string") {
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
          throw new Error("Datasheet URL must start with http:// or https://.");
        }
        return parsed.href;
      }
    }
    return trimmed;
  }

  function validateSemester(value) {
    if (value === undefined || value === null || value === "") return "";
    if (typeof value !== "string" || !/^L[1-4]T[12]$/.test(value.trim())) {
      throw new Error("Choose a valid semester or leave term blank.");
    }
    return value.trim();
  }

  function validateStatus(value) {
    if (!TASK_STATUSES.includes(value)) {
      throw new Error("Task status must be To do, Doing, or Done.");
    }
    return value;
  }

  function cleanSafeText(value, limit) {
    return typeof value === "string" ? value.trim().slice(0, limit) : "";
  }

  function cleanSafeUrl(value) {
    try { return validateDatasheetUrl(value); } catch { return ""; }
  }

  function cleanTask(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("task");
    const title = cleanSafeText(raw.title, MAX_ITEM_TEXT);
    const status = TASK_STATUSES.includes(raw.status) ? raw.status : null;
    if (!title || !status || seen.has(id)) return null;
    seen.add(id);
    return { id, title, status };
  }

  function cleanMilestone(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("ms");
    const title = cleanSafeText(raw.title, MAX_ITEM_TEXT);
    let date;
    try { date = validateDate(raw.date, "Milestone date"); } catch { return null; }
    if (!title || seen.has(id)) return null;
    seen.add(id);
    return { id, title, date, done: raw.done === true };
  }

  function cleanRequirement(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("req");
    const text = cleanSafeText(raw.text, MAX_ITEM_TEXT);
    if (!text || seen.has(id)) return null;
    seen.add(id);
    return { id, text, done: raw.done === true };
  }

  function cleanBudgetLine(raw, seen) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId("bud");
    const label = cleanSafeText(raw.label, MAX_ITEM_TEXT);
    let amount;
    try { amount = validateNumber(raw.amount, "Amount", { min: 0, max: MAX_MONEY, allowZero: true }); } catch { return null; }
    if (!label || seen.has(id)) return null;
    seen.add(id);
    return { id, label, amount };
  }

  function cleanPart(raw, seen, { allowZeroQty = false, prefix = "part" } = {}) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100) || makeId(prefix);
    const name = cleanSafeText(raw.name, MAX_PART_NAME);
    if (!name || seen.has(id)) return null;
    let quantity, unitPrice;
    try {
      quantity = validateNumber(raw.quantity, "Quantity", { min: 0, max: MAX_QTY, allowZero: allowZeroQty });
      unitPrice = validateNumber(raw.unitPrice ?? 0, "Unit price", { min: 0, max: MAX_MONEY, allowZero: true });
    } catch { return null; }
    seen.add(id);
    return {
      id,
      name,
      value: cleanSafeText(raw.value, MAX_PART_VALUE),
      package: cleanSafeText(raw.package, MAX_PART_PACKAGE),
      quantity,
      unitPrice,
      datasheetUrl: cleanSafeUrl(raw.datasheetUrl),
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

  function cleanProject(raw) {
    if (!isRecord(raw)) return null;
    const id = cleanSafeText(raw.id, 100);
    const title = cleanSafeText(raw.title, MAX_TITLE);
    if (!id || !title) return null;
    const sem = typeof raw.sem === "string" && /^L[1-4]T[12]$/.test(raw.sem.trim()) ? raw.sem.trim() : "";
    const stamp = now();
    return {
      id,
      title,
      sem,
      course: cleanSafeText(raw.course, MAX_COURSE),
      description: cleanSafeText(raw.description, MAX_DESCRIPTION),
      members: cleanSafeText(raw.members, MAX_MEMBERS),
      tasks: cleanList(raw.tasks, MAX_TASKS, cleanTask),
      milestones: cleanList(raw.milestones, MAX_MILESTONES, cleanMilestone),
      requirements: cleanList(raw.requirements, MAX_REQUIREMENTS, cleanRequirement),
      budget: cleanList(raw.budget, MAX_BUDGET_LINES, cleanBudgetLine),
      bom: cleanList(raw.bom, MAX_BOM_ITEMS, (item, seen) => cleanPart(item, seen, { allowZeroQty: false, prefix: "bom" })),
      created: cleanSafeText(raw.created, 32) || stamp,
      updated: cleanSafeText(raw.updated, 32) || stamp,
    };
  }

  function normalize(raw) {
    const projects = [], seenProjects = new Set();
    for (const item of Array.isArray(raw?.projects) ? raw.projects : []) {
      if (projects.length >= MAX_PROJECTS) break;
      const project = cleanProject(item);
      if (!project || seenProjects.has(project.id)) continue;
      seenProjects.add(project.id);
      projects.push(project);
    }
    const inventory = cleanList(raw?.inventory, MAX_INVENTORY, (item, seen) =>
      cleanPart(item, seen, { allowZeroQty: true, prefix: "inv" }));
    return { projects, inventory };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
  catch { state = normalize(); }

  function put(next) {
    BSDStore.setItem(KEY, JSON.stringify(next));
    state = next;
    document.dispatchEvent(new Event("planner:projects-changed"));
  }

  const findProjectIndex = id => state.projects.findIndex(project => project.id === id);

  function requireProject(id) {
    const idx = findProjectIndex(id);
    if (idx < 0) throw new Error("Project not found.");
    return { idx, project: state.projects[idx] };
  }

  function replaceProject(idx, nextProject) {
    const projects = state.projects.map((item, i) => i === idx ? nextProject : item);
    put({ ...state, projects });
    return structuredClone(nextProject);
  }

  function list(search = "", sem = "") {
    const query = String(search || "").trim().toLocaleLowerCase();
    const semFilter = String(sem || "").trim();
    return state.projects
      .filter(project => (!semFilter || project.sem === semFilter) &&
        (!query || [project.title, project.course, project.description, project.members]
          .some(field => field.toLocaleLowerCase().includes(query))))
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.title.localeCompare(b.title))
      .map(project => structuredClone(project));
  }

  function get(id) {
    const project = state.projects.find(item => item.id === id);
    return project ? structuredClone(project) : null;
  }

  function validatePartInput(raw, { allowZeroQty = false } = {}) {
    if (!isRecord(raw)) throw new Error("Enter component details.");
    return {
      name: requireText(raw.name, "Component name", MAX_PART_NAME),
      value: optionalText(raw.value, "Component value", MAX_PART_VALUE),
      package: optionalText(raw.package, "Component package", MAX_PART_PACKAGE),
      quantity: validateNumber(raw.quantity, allowZeroQty ? "Quantity in stock" : "Quantity needed", {
        min: 0, max: MAX_QTY, allowZero: allowZeroQty,
      }),
      unitPrice: validateNumber(raw.unitPrice ?? 0, "Unit price (BDT)", {
        min: 0, max: MAX_MONEY, allowZero: true,
      }),
      datasheetUrl: validateDatasheetUrl(raw.datasheetUrl),
    };
  }

  function saveProject(raw) {
    if (!isRecord(raw)) throw new Error("Enter project details.");
    const existingIdx = typeof raw.id === "string" && raw.id.trim() ? findProjectIndex(raw.id.trim()) : -1;
    const existing = existingIdx >= 0 ? state.projects[existingIdx] : null;
    if (!existing && state.projects.length >= MAX_PROJECTS) {
      throw new Error("You can store up to " + MAX_PROJECTS + " projects. Delete a project before adding another.");
    }
    const stamp = now();
    const next = {
      id: existing ? existing.id : makeId("proj"),
      title: requireText(raw.title, "Project title", MAX_TITLE),
      sem: validateSemester(raw.sem),
      course: optionalText(raw.course, "Course", MAX_COURSE),
      description: optionalText(raw.description, "Description", MAX_DESCRIPTION),
      members: optionalText(raw.members, "Team members", MAX_MEMBERS),
      tasks: raw.tasks !== undefined ? cleanList(raw.tasks, MAX_TASKS, cleanTask) : structuredClone(existing?.tasks || []),
      milestones: raw.milestones !== undefined ? cleanList(raw.milestones, MAX_MILESTONES, cleanMilestone) : structuredClone(existing?.milestones || []),
      requirements: raw.requirements !== undefined ? cleanList(raw.requirements, MAX_REQUIREMENTS, cleanRequirement) : structuredClone(existing?.requirements || []),
      budget: raw.budget !== undefined ? cleanList(raw.budget, MAX_BUDGET_LINES, cleanBudgetLine) : structuredClone(existing?.budget || []),
      bom: raw.bom !== undefined ? cleanList(raw.bom, MAX_BOM_ITEMS, (item, seen) => cleanPart(item, seen, { allowZeroQty: false, prefix: "bom" })) : structuredClone(existing?.bom || []),
      created: existing ? existing.created : stamp,
      updated: stamp,
    };
    if (existing) {
      return replaceProject(existingIdx, next);
    }
    put({ ...state, projects: [next, ...state.projects] });
    return structuredClone(next);
  }

  function removeProject(id) {
    const idx = findProjectIndex(id);
    if (idx < 0) return false;
    put({ ...state, projects: state.projects.filter(item => item.id !== id) });
    return true;
  }

  function addTask(projectId, raw) {
    const { idx, project } = requireProject(projectId);
    if (project.tasks.length >= MAX_TASKS) {
      throw new Error("A project can hold up to " + MAX_TASKS + " tasks.");
    }
    const task = {
      id: makeId("task"),
      title: requireText(raw?.title, "Task title", MAX_ITEM_TEXT),
      status: raw?.status === undefined ? "todo" : validateStatus(raw.status),
    };
    replaceProject(idx, { ...project, tasks: [...project.tasks, task], updated: now() });
    return structuredClone(task);
  }

  function moveTask(projectId, taskId, target) {
    const { idx, project } = requireProject(projectId);
    const tasks = project.tasks.map(t => ({ ...t }));
    const taskIndex = tasks.findIndex(t => t.id === taskId);
    if (taskIndex < 0) throw new Error("Task not found.");
    const task = tasks[taskIndex];
    const validTargets = ["todo", "doing", "done", "left", "right", "up", "down"];
    if (!validTargets.includes(target)) {
      throw new Error("Task move target must be To do, Doing, Done, left, right, up, or down.");
    }
    let changed = false;
    if (target === "todo" || target === "doing" || target === "done") {
      if (task.status !== target) {
        task.status = target;
        changed = true;
      }
    } else if (target === "left" || target === "right") {
      const col = TASK_STATUSES.indexOf(task.status);
      const nextCol = target === "left" ? col - 1 : col + 1;
      if (nextCol >= 0 && nextCol < TASK_STATUSES.length) {
        task.status = TASK_STATUSES[nextCol];
        changed = true;
      }
    } else {
      const sameColIndices = [];
      tasks.forEach((t, i) => { if (t.status === task.status) sameColIndices.push(i); });
      const pos = sameColIndices.indexOf(taskIndex);
      const swapPos = target === "up" ? pos - 1 : pos + 1;
      if (swapPos >= 0 && swapPos < sameColIndices.length) {
        const a = sameColIndices[pos], b = sameColIndices[swapPos];
        [tasks[a], tasks[b]] = [tasks[b], tasks[a]];
        changed = true;
      }
    }
    if (changed) replaceProject(idx, { ...project, tasks, updated: now() });
    return structuredClone(task);
  }

  function removeTask(projectId, taskId) {
    const { idx, project } = requireProject(projectId);
    const nextTasks = project.tasks.filter(t => t.id !== taskId);
    if (nextTasks.length === project.tasks.length) throw new Error("Task not found.");
    replaceProject(idx, { ...project, tasks: nextTasks, updated: now() });
    return true;
  }

  function addMilestone(projectId, raw) {
    const { idx, project } = requireProject(projectId);
    if (project.milestones.length >= MAX_MILESTONES) {
      throw new Error("A project can hold up to " + MAX_MILESTONES + " milestones.");
    }
    const milestone = {
      id: makeId("ms"),
      title: requireText(raw?.title, "Milestone title", MAX_ITEM_TEXT),
      date: validateDate(raw?.date, "Milestone date"),
      done: raw?.done === true,
    };
    replaceProject(idx, { ...project, milestones: [...project.milestones, milestone], updated: now() });
    return structuredClone(milestone);
  }

  function toggleMilestone(projectId, milestoneId, done) {
    const { idx, project } = requireProject(projectId);
    const found = project.milestones.find(m => m.id === milestoneId);
    if (!found) throw new Error("Milestone not found.");
    const updated = { ...found, done: done === undefined ? !found.done : Boolean(done) };
    const milestones = project.milestones.map(m => m.id === milestoneId ? updated : m);
    replaceProject(idx, { ...project, milestones, updated: now() });
    return structuredClone(updated);
  }

  function removeMilestone(projectId, milestoneId) {
    const { idx, project } = requireProject(projectId);
    const next = project.milestones.filter(m => m.id !== milestoneId);
    if (next.length === project.milestones.length) throw new Error("Milestone not found.");
    replaceProject(idx, { ...project, milestones: next, updated: now() });
    return true;
  }

  function addRequirement(projectId, raw) {
    const { idx, project } = requireProject(projectId);
    if (project.requirements.length >= MAX_REQUIREMENTS) {
      throw new Error("A project can hold up to " + MAX_REQUIREMENTS + " requirements.");
    }
    const req = {
      id: makeId("req"),
      text: requireText(raw?.text, "Requirement", MAX_ITEM_TEXT),
      done: raw?.done === true,
    };
    replaceProject(idx, { ...project, requirements: [...project.requirements, req], updated: now() });
    return structuredClone(req);
  }

  function toggleRequirement(projectId, reqId, done) {
    const { idx, project } = requireProject(projectId);
    const found = project.requirements.find(r => r.id === reqId);
    if (!found) throw new Error("Requirement not found.");
    const updated = { ...found, done: done === undefined ? !found.done : Boolean(done) };
    const requirements = project.requirements.map(r => r.id === reqId ? updated : r);
    replaceProject(idx, { ...project, requirements, updated: now() });
    return structuredClone(updated);
  }

  function removeRequirement(projectId, reqId) {
    const { idx, project } = requireProject(projectId);
    const next = project.requirements.filter(r => r.id !== reqId);
    if (next.length === project.requirements.length) throw new Error("Requirement not found.");
    replaceProject(idx, { ...project, requirements: next, updated: now() });
    return true;
  }

  function addBudgetLine(projectId, raw) {
    const { idx, project } = requireProject(projectId);
    if (project.budget.length >= MAX_BUDGET_LINES) {
      throw new Error("A project can hold up to " + MAX_BUDGET_LINES + " budget lines.");
    }
    const line = {
      id: makeId("bud"),
      label: requireText(raw?.label, "Budget item", MAX_ITEM_TEXT),
      amount: validateNumber(raw?.amount, "Budget amount (BDT)", { min: 0, max: MAX_MONEY, allowZero: true }),
    };
    replaceProject(idx, { ...project, budget: [...project.budget, line], updated: now() });
    return structuredClone(line);
  }

  function removeBudgetLine(projectId, lineId) {
    const { idx, project } = requireProject(projectId);
    const next = project.budget.filter(b => b.id !== lineId);
    if (next.length === project.budget.length) throw new Error("Budget line not found.");
    replaceProject(idx, { ...project, budget: next, updated: now() });
    return true;
  }

  function resolveProject(projectOrId) {
    if (typeof projectOrId === "string") return requireProject(projectOrId).project;
    if (isRecord(projectOrId) && typeof projectOrId.title === "string") return projectOrId;
    throw new Error("Project not found.");
  }

  function budgetTotal(projectOrId) {
    const project = resolveProject(projectOrId);
    return round6((project.budget || []).reduce((sum, line) => sum + Number(line.amount || 0), 0));
  }

  function addBomItem(projectId, raw) {
    const { idx, project } = requireProject(projectId);
    if (project.bom.length >= MAX_BOM_ITEMS) {
      throw new Error("A project bill of materials can hold up to " + MAX_BOM_ITEMS + " parts.");
    }
    const part = validatePartInput(raw, { allowZeroQty: false });
    const item = { id: makeId("bom"), ...part };
    replaceProject(idx, { ...project, bom: [...project.bom, item], updated: now() });
    return structuredClone(item);
  }

  function mergeExisting(existing, raw) {
    if (!existing) return raw;
    const patch = {};
    for (const [key, value] of Object.entries(raw)) {
      if (value !== undefined) patch[key] = value;
    }
    return { ...existing, ...patch };
  }

  function updateBomItem(projectId, itemId, raw) {
    if (!isRecord(raw)) throw new Error("Enter component details.");
    const { idx, project } = requireProject(projectId);
    const existing = project.bom.find(b => b.id === itemId);
    if (!existing) throw new Error("BOM part not found.");
    const part = validatePartInput(mergeExisting(existing, raw), { allowZeroQty: false });
    const updated = { id: existing.id, ...part };
    const bom = project.bom.map(b => b.id === itemId ? updated : b);
    replaceProject(idx, { ...project, bom, updated: now() });
    return structuredClone(updated);
  }

  function removeBomItem(projectId, itemId) {
    const { idx, project } = requireProject(projectId);
    const next = project.bom.filter(b => b.id !== itemId);
    if (next.length === project.bom.length) throw new Error("BOM part not found.");
    replaceProject(idx, { ...project, bom: next, updated: now() });
    return true;
  }

  function listInventory(search = "") {
    const query = String(search || "").trim().toLocaleLowerCase();
    return state.inventory
      .filter(item => !query || [item.name, item.value, item.package].some(v => v.toLocaleLowerCase().includes(query)))
      .map(item => structuredClone(item));
  }

  function saveInventoryItem(raw) {
    if (!isRecord(raw)) throw new Error("Enter component inventory details.");
    const existingIdx = typeof raw.id === "string" && raw.id.trim()
      ? state.inventory.findIndex(item => item.id === raw.id.trim()) : -1;
    if (existingIdx < 0 && state.inventory.length >= MAX_INVENTORY) {
      throw new Error("Personal inventory can hold up to " + MAX_INVENTORY + " components.");
    }
    const existing = existingIdx >= 0 ? state.inventory[existingIdx] : null;
    const merged = mergeExisting(existing, raw);
    const part = validatePartInput(merged, { allowZeroQty: true });
    const item = { id: existing ? existing.id : makeId("inv"), ...part };
    const inventory = existing
      ? state.inventory.map((entry, i) => i === existingIdx ? item : entry)
      : [...state.inventory, item];
    put({ ...state, inventory });
    return structuredClone(item);
  }

  function removeInventoryItem(id) {
    const next = state.inventory.filter(item => item.id !== id);
    if (next.length === state.inventory.length) return false;
    put({ ...state, inventory: next });
    return true;
  }

  function evaluateBom(projectOrId, inventoryOverride) {
    const project = resolveProject(projectOrId);
    const inventoryList = Array.isArray(inventoryOverride) ? inventoryOverride : state.inventory;
    const stockMap = new Map();
    for (const inv of inventoryList) {
      const k = partKey(inv);
      stockMap.set(k, round6((stockMap.get(k) || 0) + Number(inv.quantity || 0)));
    }
    const items = (project.bom || []).map(part => {
      const qty = Number(part.quantity || 0);
      const price = Number(part.unitPrice || 0);
      const inStock = round6(stockMap.get(partKey(part)) || 0);
      const shortage = round6(Math.max(0, qty - inStock));
      const lineTotal = round6(qty * price);
      const shortageCost = round6(shortage * price);
      return {
        ...structuredClone(part),
        inStock,
        shortage,
        short: shortage > 0,
        lineTotal,
        shortageCost,
      };
    });
    const totalCost = round6(items.reduce((sum, item) => sum + item.lineTotal, 0));
    const shortageCount = items.filter(item => item.short).length;
    const shortageCost = round6(items.reduce((sum, item) => sum + item.shortageCost, 0));
    return { items, totalCost, shortageCount, shortageCost };
  }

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

  function exportPortfolioMarkdown(projectOrId, inventoryOverride) {
    const project = resolveProject(projectOrId);
    const bomReport = evaluateBom(project, inventoryOverride);
    const totalBudget = budgetTotal(project);
    const parts = ["# " + project.title.replace(/\s+/g, " ")];
    const meta = [];
    if (project.sem) {
      const semLabel = window.BUET_CATALOG?.SEMESTERS?.[project.sem]?.label || project.sem;
      meta.push("Term: " + semLabel);
    }
    if (project.course) meta.push("Course: " + project.course);
    if (meta.length) parts.push(meta.join(" | "));
    if (project.description) parts.push("## Description\n\n" + project.description);
    if (project.members) parts.push("## Team members\n\n" + project.members);

    if (project.requirements?.length) {
      parts.push("## Requirements checklist\n\n" +
        project.requirements.map(r => "- [" + (r.done ? "x" : " ") + "] " + r.text).join("\n"));
    }

    if (project.milestones?.length) {
      const sorted = [...project.milestones].sort((a, b) => a.date.localeCompare(b.date));
      parts.push("## Milestones\n\n" + mdTable(
        ["Date", "Milestone", "Status"],
        sorted.map(m => [m.date, m.title, m.done ? "Done" : "Pending"])
      ));
    }

    if (project.tasks?.length) {
      const sections = TASK_STATUSES.map(status => {
        const list = project.tasks.filter(t => t.status === status);
        return "### " + TASK_LABELS[status] + "\n" + (list.length ? list.map(t => "- " + t.title).join("\n") : "- None");
      });
      parts.push("## Task board\n\n" + sections.join("\n\n"));
    }

    if (project.budget?.length) {
      parts.push("## Budget (BDT)\n\n" + mdTable(
        ["Item", "Amount (BDT)"],
        project.budget.map(b => [b.label, formatBdt(b.amount)])
      ) + "\n\nTotal budget: " + formatBdt(totalBudget) + " BDT");
    }

    if (bomReport.items.length) {
      parts.push("## Bill of materials\n\n" + mdTable(
        ["Name", "Value", "Package", "Needed", "In Stock", "Short", "Unit Price (BDT)", "Line Total (BDT)", "Datasheet"],
        bomReport.items.map(item => [
          item.name,
          item.value || "-",
          item.package || "-",
          formatQty(item.quantity),
          formatQty(item.inStock),
          item.short ? formatQty(item.shortage) : "0",
          formatBdt(item.unitPrice),
          formatBdt(item.lineTotal),
          item.datasheetUrl || "-",
        ])
      ) + "\n\nEstimated BOM total: " + formatBdt(bomReport.totalCost) +
        " BDT | Short parts: " + bomReport.shortageCount +
        " (Shortage cost: " + formatBdt(bomReport.shortageCost) + " BDT)");
    }

    return parts.join("\n\n") + "\n";
  }

  function csvCell(value) {
    const str = String(value ?? "");
    return /[",\r\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
  }

  function exportBomCsv(projectOrId, inventoryOverride) {
    const project = resolveProject(projectOrId);
    const bomReport = evaluateBom(project, inventoryOverride);
    const header = ["Name", "Value", "Package", "Quantity", "In Stock", "Short", "Unit Price (BDT)", "Line Total (BDT)", "Datasheet URL"];
    const rows = bomReport.items.map(item => [
      item.name,
      item.value,
      item.package,
      formatQty(item.quantity),
      formatQty(item.inStock),
      formatQty(item.shortage),
      formatBdt(item.unitPrice),
      formatBdt(item.lineTotal),
      item.datasheetUrl,
    ]);
    return [header, ...rows].map(row => row.map(csvCell).join(",")).join("\n") + "\n";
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

  // ── UI State & Rendering ──
  let activeId = null;
  let creating = false;
  let dirty = false;

  const feedback = message => {
    const node = $("projects-status");
    if (node) node.textContent = message;
  };

  function actionBtn(label, listener, ariaLabel) {
    const button = el("button", label, "planner-button");
    button.type = "button";
    if (ariaLabel) button.setAttribute("aria-label", ariaLabel);
    button.addEventListener("click", listener);
    return button;
  }

  function options(select, entries, blank) {
    if (!select) return;
    const previous = select.value;
    select.replaceChildren(...(blank ? [new Option(blank, "")] : []), ...entries.map(([value, label]) => new Option(label, value)));
    if ([...select.options].some(option => option.value === previous)) select.value = previous;
  }

  function courseOptions(id, sem, blank) {
    const courses = sem ? (window.BUET_CATALOG?.SEMESTERS?.[sem]?.courses || []) : [];
    options($(id), courses.map(course => [course.code, course.code + " · " + course.name]), blank);
  }

  function renderSidebarList() {
    const target = $("projects-list");
    if (!target) return;
    const items = list($("projects-search")?.value || "", $("projects-filter-term")?.value || "");
    target.replaceChildren(...items.map(project => {
      const li = el("li");
      const btn = actionBtn(project.title, () => openProject(project.id));
      if (!creating && activeId === project.id) btn.setAttribute("aria-current", "true");
      li.append(btn, el("small", [project.course, project.sem].filter(Boolean).join(" · ") || "General", "cgpa-hint"));
      return li;
    }));
    if (!items.length) target.append(el("li", "No projects match this view.", "cgpa-hint"));
  }

  function renderTaskBoard(project) {
    const board = $("projects-board");
    if (!board) return;
    board.replaceChildren(...TASK_STATUSES.map(status => {
      const col = el("section", "", "projects-column");
      col.dataset.status = status;
      const tasksInCol = project.tasks.filter(t => t.status === status);
      const heading = el("h4", TASK_LABELS[status] + " (" + tasksInCol.length + ")");
      const ul = el("ul", "", "projects-task-list");
      ul.setAttribute("role", "list");
      if (!tasksInCol.length) {
        ul.append(el("li", "No tasks here.", "cgpa-hint"));
      } else {
        tasksInCol.forEach((task, index) => {
          const li = el("li", "", "projects-task-card");
          li.tabIndex = 0;
          li.dataset.taskId = task.id;
          li.setAttribute("aria-label", task.title + ", " + TASK_LABELS[status] +
            ". Press Left or Right arrow to move column, Up or Down to reorder.");

          const moveAndFocus = direction => {
            if ((direction === "left" && status === "todo") ||
                (direction === "right" && status === "done") ||
                (direction === "up" && index === 0) ||
                (direction === "down" && index === tasksInCol.length - 1)) {
              feedback("Task \"" + task.title + "\" is already at that edge.");
              return;
            }
            try {
              const moved = moveTask(project.id, task.id, direction);
              renderWorkspace();
              renderSidebarList();
              const refocused = [...($("projects-board")?.querySelectorAll("[data-task-id]") || [])]
                .find(node => node.dataset.taskId === task.id);
              if (refocused) refocused.focus();
              feedback("Updated task \"" + moved.title + "\" (" + TASK_LABELS[moved.status] + ").");
            } catch (err) { feedback(err.message); }
          };

          li.addEventListener("keydown", event => {
            if (event.target.closest("input, textarea, select")) return;
            if (event.key === "ArrowLeft") { event.preventDefault(); moveAndFocus("left"); }
            else if (event.key === "ArrowRight") { event.preventDefault(); moveAndFocus("right"); }
            else if (event.key === "ArrowUp") { event.preventDefault(); moveAndFocus("up"); }
            else if (event.key === "ArrowDown") { event.preventDefault(); moveAndFocus("down"); }
          });

          const titleSpan = el("span", task.title, "projects-task-title");
          const actions = el("div", "", "planner-actions projects-task-actions");
          const prevBtn = actionBtn("Prev", () => moveAndFocus("left"), "Move " + task.title + " to previous column");
          prevBtn.disabled = status === "todo";
          const nextBtn = actionBtn("Next", () => moveAndFocus("right"), "Move " + task.title + " to next column");
          nextBtn.disabled = status === "done";
          const upBtn = actionBtn("Up", () => moveAndFocus("up"), "Move " + task.title + " up");
          upBtn.disabled = index === 0;
          const downBtn = actionBtn("Down", () => moveAndFocus("down"), "Move " + task.title + " down");
          downBtn.disabled = index === tasksInCol.length - 1;
          const delBtn = actionBtn("Remove", () => {
            try {
              removeTask(project.id, task.id);
              renderWorkspace();
              renderSidebarList();
              feedback("Task removed.");
            } catch (err) { feedback(err.message); }
          }, "Remove " + task.title);

          actions.append(prevBtn, nextBtn, upBtn, downBtn, delBtn);
          li.append(titleSpan, actions);
          ul.append(li);
        });
      }
      col.append(heading, ul);
      return col;
    }));
  }

  function renderMilestones(project) {
    const ul = $("projects-milestones-list");
    if (!ul) return;
    const sorted = [...project.milestones].sort((a, b) => a.date.localeCompare(b.date));
    if (!sorted.length) {
      ul.replaceChildren(el("li", "No milestones added yet.", "cgpa-hint"));
      return;
    }
    ul.replaceChildren(...sorted.map(ms => {
      const li = el("li");
      const label = el("label", "", "projects-check-label");
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = ms.done;
      chk.addEventListener("change", () => {
        try {
          toggleMilestone(project.id, ms.id, chk.checked);
          renderWorkspace();
          feedback("Milestone updated.");
        } catch (err) { feedback(err.message); }
      });
      const textSpan = el("span", ms.date + " · " + ms.title, ms.done ? "projects-item-done" : "");
      label.append(chk, textSpan);
      const del = actionBtn("Remove", () => {
        try {
          removeMilestone(project.id, ms.id);
          renderWorkspace();
          feedback("Milestone removed.");
        } catch (err) { feedback(err.message); }
      }, "Remove milestone " + ms.title);
      li.append(label, del);
      return li;
    }));
  }

  function renderRequirements(project) {
    const ul = $("projects-req-list");
    const summary = $("projects-req-summary");
    if (!ul) return;
    const met = project.requirements.filter(r => r.done).length;
    if (summary) summary.textContent = met + " of " + project.requirements.length + " requirements met.";
    if (!project.requirements.length) {
      ul.replaceChildren(el("li", "No requirements added yet.", "cgpa-hint"));
      return;
    }
    ul.replaceChildren(...project.requirements.map(req => {
      const li = el("li");
      const label = el("label", "", "projects-check-label");
      const chk = document.createElement("input");
      chk.type = "checkbox";
      chk.checked = req.done;
      chk.addEventListener("change", () => {
        try {
          toggleRequirement(project.id, req.id, chk.checked);
          renderWorkspace();
          feedback("Requirement updated.");
        } catch (err) { feedback(err.message); }
      });
      const textSpan = el("span", req.text, req.done ? "projects-item-done" : "");
      label.append(chk, textSpan);
      const del = actionBtn("Remove", () => {
        try {
          removeRequirement(project.id, req.id);
          renderWorkspace();
          feedback("Requirement removed.");
        } catch (err) { feedback(err.message); }
      }, "Remove requirement " + req.text);
      li.append(label, del);
      return li;
    }));
  }

  function renderBudget(project) {
    const ul = $("projects-budget-list");
    const totalEl = $("projects-budget-total");
    if (!ul) return;
    if (!project.budget.length) {
      ul.replaceChildren(el("li", "No budget lines added yet.", "cgpa-hint"));
    } else {
      ul.replaceChildren(...project.budget.map(line => {
        const li = el("li");
        const span = el("span", line.label + ": " + formatBdt(line.amount) + " BDT");
        const del = actionBtn("Remove", () => {
          try {
            removeBudgetLine(project.id, line.id);
            renderWorkspace();
            feedback("Budget line removed.");
          } catch (err) { feedback(err.message); }
        }, "Remove budget line " + line.label);
        li.append(span, del);
        return li;
      }));
    }
    if (totalEl) totalEl.textContent = "Total budget: " + formatBdt(budgetTotal(project)) + " BDT";
  }

  function safeLinkNode(url) {
    if (!url || !/^https?:\/\//i.test(url)) return el("span", "-");
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    a.textContent = "Datasheet";
    return a;
  }

  function renderBom(project) {
    const wrap = $("projects-bom-table");
    const summaryEl = $("projects-bom-summary");
    if (!wrap) return;
    const report = evaluateBom(project);
    if (summaryEl) {
      summaryEl.textContent = "BOM total: " + formatBdt(report.totalCost) + " BDT · Short parts: " +
        report.shortageCount + " (Shortage cost: " + formatBdt(report.shortageCost) + " BDT)";
    }
    if (!report.items.length) {
      wrap.replaceChildren(el("p", "No BOM components added yet.", "cgpa-hint"));
      return;
    }
    const table = document.createElement("table");
    const headRow = table.createTHead().insertRow();
    for (const heading of ["Name", "Value", "Package", "Needed", "In stock", "Status", "Unit (BDT)", "Line (BDT)", "Datasheet", "Action"]) {
      const th = el("th", heading);
      th.scope = "col";
      headRow.append(th);
    }
    const tbody = table.createTBody();
    for (const item of report.items) {
      const tr = tbody.insertRow();
      for (const cellText of [
        item.name,
        item.value || "-",
        item.package || "-",
        formatQty(item.quantity),
        formatQty(item.inStock),
      ]) {
        tr.insertCell().textContent = cellText;
      }
      const statusCell = tr.insertCell();
      statusCell.append(el("span", item.short ? "Short " + formatQty(item.shortage) : "In stock",
        item.short ? "projects-short-badge" : "projects-ok-badge"));
      tr.insertCell().textContent = formatBdt(item.unitPrice);
      tr.insertCell().textContent = formatBdt(item.lineTotal);
      tr.insertCell().append(safeLinkNode(item.datasheetUrl));
      tr.insertCell().append(actionBtn("Remove", () => {
        try {
          removeBomItem(project.id, item.id);
          renderWorkspace();
          feedback("BOM part removed.");
        } catch (err) { feedback(err.message); }
      }, "Remove BOM part " + item.name));
    }
    wrap.replaceChildren(table);
  }

  function renderInventory() {
    const wrap = $("projects-inv-table");
    if (!wrap) return;
    const items = listInventory();
    if (!items.length) {
      wrap.replaceChildren(el("p", "Your personal component inventory is empty.", "cgpa-hint"));
      return;
    }
    const table = document.createElement("table");
    const headRow = table.createTHead().insertRow();
    for (const heading of ["Name", "Value", "Package", "In stock", "Unit (BDT)", "Datasheet", "Actions"]) {
      const th = el("th", heading);
      th.scope = "col";
      headRow.append(th);
    }
    const tbody = table.createTBody();
    for (const item of items) {
      const tr = tbody.insertRow();
      tr.insertCell().textContent = item.name;
      tr.insertCell().textContent = item.value || "-";
      tr.insertCell().textContent = item.package || "-";
      tr.insertCell().textContent = formatQty(item.quantity);
      tr.insertCell().textContent = formatBdt(item.unitPrice);
      tr.insertCell().append(safeLinkNode(item.datasheetUrl));
      const actCell = tr.insertCell();
      const acts = el("div", "", "planner-actions");
      const minus = actionBtn("-1", () => {
        try {
          saveInventoryItem({ id: item.id, quantity: Math.max(0, round6(item.quantity - 1)) });
          renderInventory();
          if (!creating && activeId && get(activeId)) renderBom(get(activeId));
          feedback("Updated inventory quantity.");
        } catch (err) { feedback(err.message); }
      }, "Decrease quantity of " + item.name);
      minus.disabled = item.quantity <= 0;
      const plus = actionBtn("+1", () => {
        try {
          saveInventoryItem({ id: item.id, quantity: round6(item.quantity + 1) });
          renderInventory();
          if (!creating && activeId && get(activeId)) renderBom(get(activeId));
          feedback("Updated inventory quantity.");
        } catch (err) { feedback(err.message); }
      }, "Increase quantity of " + item.name);
      const del = actionBtn("Remove", () => {
        removeInventoryItem(item.id);
        renderInventory();
        if (!creating && activeId && get(activeId)) renderBom(get(activeId));
        feedback("Component removed from inventory.");
      }, "Remove " + item.name + " from inventory");
      acts.append(minus, plus, del);
      actCell.append(acts);
    }
    wrap.replaceChildren(table);
  }

  function renderWorkspace() {
    const project = !creating && activeId ? get(activeId) : null;
    const show = creating || Boolean(project);
    if ($("projects-empty")) $("projects-empty").hidden = show;
    if ($("projects-workspace")) $("projects-workspace").hidden = !show;
    if (!show) return;

    if (creating) {
      $("projects-title").value = "5V Buck Converter";
      $("projects-term").value = $("projects-filter-term")?.value || "";
      courseOptions("projects-course", $("projects-term").value, "General (no course)");
      $("projects-course").value = "";
      $("projects-description").value = "Design and test a 12V to 5V 2A synchronous buck converter prototype.";
      $("projects-members").value = "Member 1, Member 2";
      $("projects-delete").hidden = true;
      $("projects-subpanels").hidden = true;
      return;
    }

    if (!dirty) {
      $("projects-title").value = project.title;
      $("projects-term").value = project.sem || "";
      courseOptions("projects-course", project.sem || "", "General (no course)");
      $("projects-course").value = project.course || "";
      $("projects-description").value = project.description || "";
      $("projects-members").value = project.members || "";
    }
    $("projects-delete").hidden = false;
    $("projects-subpanels").hidden = false;

    renderTaskBoard(project);
    renderMilestones(project);
    renderRequirements(project);
    renderBudget(project);
    renderBom(project);
  }

  function openProject(id) {
    if (dirty && !confirm("Discard unsaved project details?")) return false;
    const project = get(id);
    if (!project) return false;
    activeId = project.id;
    creating = false;
    dirty = false;
    renderWorkspace();
    renderSidebarList();
    feedback("");
    return true;
  }

  function startNewProject() {
    if (dirty && !confirm("Discard unsaved project details?")) return false;
    activeId = null;
    creating = true;
    dirty = false;
    renderWorkspace();
    renderSidebarList();
    feedback("Enter project details and save to add tasks, milestones, budget, and BOM.");
    $("projects-title")?.focus();
    $("projects-title")?.select?.();
    return true;
  }

  function init() {
    if (!$("view-projects")) return;
    const catalog = window.BUET_CATALOG;
    const terms = (catalog?.SEM_ORDER || []).map(sem => [sem, catalog.SEMESTERS?.[sem]?.label || sem]);
    options($("projects-filter-term"), terms, "All terms");
    options($("projects-term"), terms, "General (no term)");
    courseOptions("projects-course", $("projects-term")?.value || "", "General (no course)");

    $("projects-filter-term")?.addEventListener("change", renderSidebarList);
    $("projects-search")?.addEventListener("input", renderSidebarList);
    $("projects-new")?.addEventListener("click", startNewProject);

    for (const id of ["projects-title", "projects-description", "projects-members"]) {
      $(id)?.addEventListener("input", () => {
        dirty = true;
        feedback("Unsaved project details.");
      });
    }
    $("projects-term")?.addEventListener("change", event => {
      courseOptions("projects-course", event.target.value, "General (no course)");
      dirty = true;
      feedback("Unsaved project details.");
    });
    $("projects-course")?.addEventListener("change", () => {
      dirty = true;
      feedback("Unsaved project details.");
    });

    $("projects-meta-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const saved = saveProject({
          id: creating ? undefined : activeId,
          title: $("projects-title").value,
          sem: $("projects-term").value,
          course: $("projects-course").value,
          description: $("projects-description").value,
          members: $("projects-members").value,
        });
        activeId = saved.id;
        creating = false;
        dirty = false;
        renderWorkspace();
        renderSidebarList();
        feedback("Project saved.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-delete")?.addEventListener("click", () => {
      if (creating || !activeId) return;
      if (!confirm("Delete this project?")) return;
      removeProject(activeId);
      activeId = null;
      creating = false;
      dirty = false;
      renderWorkspace();
      renderSidebarList();
      feedback("Project deleted.");
    });

    $("projects-export-md")?.addEventListener("click", () => {
      try {
        if (creating || !activeId) throw new Error("Save the project before exporting.");
        const project = get(activeId);
        const md = exportPortfolioMarkdown(project);
        const slug = project.title.replace(/[\\/:*?"<>|\r\n]/g, " ").trim().slice(0, 80) || "project-portfolio";
        downloadFile(slug + ".md", md, "text/markdown;charset=utf-8");
        feedback("Markdown portfolio exported.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-export-csv")?.addEventListener("click", () => {
      try {
        if (creating || !activeId) throw new Error("Save the project before exporting.");
        const project = get(activeId);
        const csv = exportBomCsv(project);
        const slug = project.title.replace(/[\\/:*?"<>|\r\n]/g, " ").trim().slice(0, 80) || "project-bom";
        downloadFile(slug + "-bom.csv", csv, "text/csv;charset=utf-8");
        feedback("CSV BOM exported.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-task-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (creating || !activeId) throw new Error("Save the project first.");
        addTask(activeId, {
          title: $("projects-task-title").value,
          status: $("projects-task-status").value,
        });
        renderWorkspace();
        renderSidebarList();
        feedback("Task added.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-milestone-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (creating || !activeId) throw new Error("Save the project first.");
        addMilestone(activeId, {
          title: $("projects-milestone-title").value,
          date: $("projects-milestone-date").value,
        });
        renderWorkspace();
        renderSidebarList();
        feedback("Milestone added.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-req-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (creating || !activeId) throw new Error("Save the project first.");
        addRequirement(activeId, { text: $("projects-req-text").value });
        renderWorkspace();
        renderSidebarList();
        feedback("Requirement added.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-budget-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (creating || !activeId) throw new Error("Save the project first.");
        addBudgetLine(activeId, {
          label: $("projects-budget-label").value,
          amount: $("projects-budget-amount").value,
        });
        renderWorkspace();
        renderSidebarList();
        feedback("Budget line added.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-bom-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (creating || !activeId) throw new Error("Save the project first.");
        addBomItem(activeId, {
          name: $("projects-bom-name").value,
          value: $("projects-bom-value").value,
          package: $("projects-bom-package").value,
          quantity: $("projects-bom-qty").value,
          unitPrice: $("projects-bom-price").value,
          datasheetUrl: $("projects-bom-url").value,
        });
        renderWorkspace();
        renderSidebarList();
        feedback("BOM part added.");
      } catch (err) { feedback(err.message); }
    });

    $("projects-inv-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        saveInventoryItem({
          name: $("projects-inv-name").value,
          value: $("projects-inv-value").value,
          package: $("projects-inv-package").value,
          quantity: $("projects-inv-qty").value,
          unitPrice: $("projects-inv-price").value,
          datasheetUrl: $("projects-inv-url").value,
        });
        renderInventory();
        if (!creating && activeId && get(activeId)) renderBom(get(activeId));
        feedback("Component saved to personal inventory.");
      } catch (err) { feedback(err.message); }
    });

    document.addEventListener("planner:backup-restored", () => {
      if (activeId && !get(activeId)) activeId = null;
      if (!activeId) activeId = list()[0]?.id || null;
      creating = false;
      dirty = false;
      renderSidebarList();
      renderWorkspace();
      renderInventory();
    });

    const first = list()[0];
    if (first) activeId = first.id;
    renderSidebarList();
    renderWorkspace();
    renderInventory();
  }

  window.PlannerProjects = Object.freeze({
    KEY,
    TASK_STATUSES,
    list,
    get,
    saveProject,
    removeProject,
    addTask,
    moveTask,
    removeTask,
    addMilestone,
    toggleMilestone,
    removeMilestone,
    addRequirement,
    toggleRequirement,
    removeRequirement,
    addBudgetLine,
    removeBudgetLine,
    budgetTotal,
    addBomItem,
    updateBomItem,
    removeBomItem,
    listInventory,
    saveInventoryItem,
    removeInventoryItem,
    evaluateBom,
    exportPortfolioMarkdown,
    exportBomCsv,
    validateDatasheetUrl,
    getBackup: () => structuredClone(state),
    restoreBackup(raw) {
      if (!isRecord(raw) || !Array.isArray(raw.projects)) return false;
      if (raw.inventory !== undefined && !Array.isArray(raw.inventory)) return false;
      const next = normalize(raw);
      put(next);
      if (activeId && !next.projects.some(p => p.id === activeId)) {
        activeId = null;
        dirty = false;
      }
      return true;
    },
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
