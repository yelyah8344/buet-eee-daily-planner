/* Course flashcard decks, SM-2 daily review, topic mastery, and printable formula sheet. */
(function () {
  "use strict";

  const KEY = "bsd_revision_cards_v1";
  const MAX_DECKS = 60;
  const MAX_CARDS_PER_DECK = 300;
  const MAX_TOTAL_CARDS = 2000;
  const MAX_DECK_NAME = 80;
  const MAX_COURSE = 32;
  const MAX_TOPIC = 60;
  const MAX_FRONT = 1500;
  const MAX_BACK = 3000;
  const MAX_TAGS = 10;
  const MAX_TAG = 30;
  const MAX_BULK_LINES = 200;
  const MAX_BULK_CHARS = 50000;
  const MAX_NEW_LIMIT = 200;

  const DAY_MS = 86400000;
  const RELEARN_MS = 10 * 60000;
  const INITIAL_EASE = 2.5;
  const MIN_EASE = 1.3;
  const MAX_INTERVAL_DAYS = 3650;
  const QUALITY = Object.freeze({ 1: 2, 2: 3, 3: 4, 4: 5 });

  const DEFAULT_SEMS = ["L1T1", "L1T2", "L2T1", "L2T2", "L3T1", "L3T2", "L4T1", "L4T2"];
  const MATH_DELIMITERS = [
    { left: "\\[", right: "\\]", display: true },
    { left: "\\(", right: "\\)", display: false },
    { left: "$$", right: "$$", display: true },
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
  const clampText = (value, limit) => (typeof value === "string" ? value.trim().slice(0, limit) : "");
  const normKey = value => String(value || "").replace(/\s+/g, " ").trim().toLowerCase();
  const validSem = value => typeof value === "string" && /^L[1-4]T[12]$/.test(value.trim());
  const nowIso = (ms = Date.now()) => new Date(ms).toISOString();

  let idSequence = 0;
  function makeId(prefix) {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    idSequence += 1;
    return prefix + "-" + Date.now().toString(36) + "-" + idSequence.toString(36) + "-" + Math.random().toString(36).slice(2, 8);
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

  function cleanTags(rawTags, isFormula = false, strict = false) {
    let list;
    if (rawTags === undefined || rawTags === null || rawTags === "") {
      list = [];
    } else if (Array.isArray(rawTags)) {
      list = rawTags;
    } else if (typeof rawTags === "string") {
      list = rawTags.split(",");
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
      const tag = item.trim().toLowerCase();
      if (!tag) continue;
      if (strict && tag.length > MAX_TAG) {
        throw new Error("Each tag must be " + MAX_TAG + " characters or fewer.");
      }
      const clipped = tag.slice(0, MAX_TAG);
      if (seen.has(clipped)) continue;
      if (out.length >= MAX_TAGS) {
        if (strict) throw new Error("Use up to " + MAX_TAGS + " tags per card.");
        break;
      }
      seen.add(clipped);
      out.push(clipped);
    }
    if (isFormula && !seen.has("formula")) {
      if (out.length >= MAX_TAGS) {
        if (strict) throw new Error("Use up to " + MAX_TAGS + " tags per card.");
        out[MAX_TAGS - 1] = "formula";
      } else {
        out.push("formula");
      }
    }
    return out;
  }

  function cleanSm2(raw) {
    if (!isRecord(raw)) return null;
    const reps = Number.isInteger(raw.reps) && raw.reps >= 0 && raw.reps <= 100000 ? raw.reps : null;
    const interval = typeof raw.interval === "number" && Number.isFinite(raw.interval) && raw.interval >= 0 && raw.interval <= MAX_INTERVAL_DAYS
      ? raw.interval : null;
    const ease = typeof raw.ease === "number" && Number.isFinite(raw.ease) && raw.ease >= MIN_EASE && raw.ease <= 10
      ? Math.round(raw.ease * 10000) / 10000 : null;
    const lapses = Number.isInteger(raw.lapses) && raw.lapses >= 0 && raw.lapses <= 100000 ? raw.lapses : 0;
    const last = typeof raw.last === "string" && Number.isFinite(Date.parse(raw.last)) ? raw.last.slice(0, 32) : "";
    const due = typeof raw.due === "string" && Number.isFinite(Date.parse(raw.due)) ? raw.due.slice(0, 32) : "";
    if (reps === null || interval === null || ease === null || !due) return null;
    return { reps, interval, ease, lapses, last, due };
  }

  function normalize(raw) {
    const decks = [];
    const deckIds = new Set();
    for (const item of Array.isArray(raw?.decks) ? raw.decks : []) {
      if (decks.length >= MAX_DECKS) break;
      if (!isRecord(item)) continue;
      const id = clampText(item.id, 80);
      const sem = clampText(item.sem, 8);
      const course = clampText(item.course, MAX_COURSE);
      const name = clampText(item.name, MAX_DECK_NAME);
      if (!id || deckIds.has(id) || !validSem(sem) || !course || !name) continue;
      deckIds.add(id);
      decks.push({
        id,
        sem,
        course,
        name,
        created: clampText(item.created, 32),
        updated: clampText(item.updated, 32),
      });
    }

    const cards = [];
    const cardIds = new Set();
    const deckCounts = new Map();
    for (const item of Array.isArray(raw?.cards) ? raw.cards : []) {
      if (cards.length >= MAX_TOTAL_CARDS) break;
      if (!isRecord(item)) continue;
      const id = clampText(item.id, 80);
      const deckId = clampText(item.deckId, 80);
      const front = clampText(item.front, MAX_FRONT);
      const back = clampText(item.back, MAX_BACK);
      if (!id || cardIds.has(id) || !deckIds.has(deckId) || !front || !back) continue;
      const count = deckCounts.get(deckId) || 0;
      if (count >= MAX_CARDS_PER_DECK) continue;
      cardIds.add(id);
      deckCounts.set(deckId, count + 1);
      cards.push({
        id,
        deckId,
        front,
        back,
        topic: clampText(item.topic, MAX_TOPIC) || "General",
        tags: cleanTags(item.tags, false, false),
        sm2: cleanSm2(item.sm2),
        created: clampText(item.created, 32),
        updated: clampText(item.updated, 32),
      });
    }
    return { decks, cards };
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
      throw new Error("Could not save revision cards to storage.");
    }
  }

  const findDeck = id => state.decks.find(deck => deck.id === id);
  const findCard = id => state.cards.find(card => card.id === id);

  function createDeck(input) {
    if (!isRecord(input)) throw new Error("Deck details are required.");
    if (state.decks.length >= MAX_DECKS) {
      throw new Error("Deck limit reached (" + MAX_DECKS + " decks). Delete a deck before adding another.");
    }
    const fallbackSem = window.BUET_CATALOG?.active?.() || "L1T1";
    const semRaw = input.sem === undefined ? fallbackSem : validateString(input.sem, "Semester", { required: true, max: 8 });
    if (!validSem(semRaw)) throw new Error("Choose a valid semester (L1T1 to L4T2).");
    const course = validateString(input.course, "Course", { required: true, max: MAX_COURSE });
    const name = validateString(input.name, "Deck name", { required: true, max: MAX_DECK_NAME });
    const stamp = nowIso();
    const deck = {
      id: makeId("deck"),
      sem: semRaw,
      course,
      name,
      created: stamp,
      updated: stamp,
    };
    persist({ ...state, decks: [deck, ...state.decks] });
    return structuredClone(deck);
  }

  function updateDeck(id, patch) {
    const deck = findDeck(id);
    if (!deck) throw new Error("Selected deck was not found.");
    if (!isRecord(patch)) throw new Error("Deck updates are required.");
    const sem = patch.sem === undefined ? deck.sem : validateString(patch.sem, "Semester", { required: true, max: 8 });
    if (!validSem(sem)) throw new Error("Choose a valid semester (L1T1 to L4T2).");
    const course = patch.course === undefined ? deck.course : validateString(patch.course, "Course", { required: true, max: MAX_COURSE });
    const name = patch.name === undefined ? deck.name : validateString(patch.name, "Deck name", { required: true, max: MAX_DECK_NAME });
    const updated = { ...deck, sem, course, name, updated: nowIso() };
    persist({
      ...state,
      decks: state.decks.map(item => (item.id === id ? updated : item)),
    });
    return structuredClone(updated);
  }

  function deleteDeck(id) {
    if (!findDeck(id)) throw new Error("Selected deck was not found.");
    persist({
      decks: state.decks.filter(deck => deck.id !== id),
      cards: state.cards.filter(card => card.deckId !== id),
    });
    return true;
  }

  function listDecks(filter = {}) {
    if (!isRecord(filter)) throw new Error("Deck filter must be an object.");
    const sem = filter.sem ? validateString(filter.sem, "Semester", { max: 8 }) : "";
    if (sem && !validSem(sem)) throw new Error("Choose a valid semester (L1T1 to L4T2).");
    const course = filter.course ? validateString(filter.course, "Course", { max: MAX_COURSE }) : "";
    return state.decks
      .filter(deck => (!sem || deck.sem === sem) && (!course || deck.course === course))
      .sort((a, b) => b.updated.localeCompare(a.updated) || a.name.localeCompare(b.name))
      .map(deck => structuredClone(deck));
  }

  function addCard(input) {
    if (!isRecord(input)) throw new Error("Flashcard details are required.");
    const deckId = validateString(input.deckId, "Deck", { required: true, max: 80 });
    const deck = findDeck(deckId);
    if (!deck) throw new Error("Selected deck was not found.");
    const inDeck = state.cards.filter(card => card.deckId === deckId);
    if (inDeck.length >= MAX_CARDS_PER_DECK) {
      throw new Error("This deck reached the limit of " + MAX_CARDS_PER_DECK + " cards.");
    }
    if (state.cards.length >= MAX_TOTAL_CARDS) {
      throw new Error("Flashcard storage limit reached (" + MAX_TOTAL_CARDS + " cards).");
    }
    const front = validateString(input.front, "Front text", { required: true, max: MAX_FRONT });
    const back = validateString(input.back, "Back text", { required: true, max: MAX_BACK });
    const topic = validateString(input.topic, "Topic", { max: MAX_TOPIC }) || "General";
    const tags = cleanTags(input.tags, input.isFormula === true, true);
    const stamp = nowIso();
    const card = {
      id: makeId("card"),
      deckId,
      front,
      back,
      topic,
      tags,
      sm2: null,
      created: stamp,
      updated: stamp,
    };
    const nextDecks = state.decks.map(item => (item.id === deckId ? { ...item, updated: stamp } : item));
    persist({ decks: nextDecks, cards: [...state.cards, card] });
    return structuredClone(card);
  }

  function updateCard(id, patch) {
    const existing = findCard(id);
    if (!existing) throw new Error("Flashcard was not found.");
    if (!isRecord(patch)) throw new Error("Flashcard updates are required.");
    const front = patch.front === undefined ? existing.front : validateString(patch.front, "Front text", { required: true, max: MAX_FRONT });
    const back = patch.back === undefined ? existing.back : validateString(patch.back, "Back text", { required: true, max: MAX_BACK });
    const topic = patch.topic === undefined ? existing.topic : (validateString(patch.topic, "Topic", { max: MAX_TOPIC }) || "General");
    const baseTags = patch.tags === undefined ? existing.tags : patch.tags;
    const isFormula = patch.isFormula === undefined ? false : patch.isFormula === true;
    let tags = cleanTags(baseTags, isFormula, true);
    if (patch.isFormula === false) tags = tags.filter(tag => tag !== "formula");
    const stamp = nowIso();
    const updated = { ...existing, front, back, topic, tags, updated: stamp };
    persist({
      decks: state.decks.map(item => (item.id === existing.deckId ? { ...item, updated: stamp } : item)),
      cards: state.cards.map(item => (item.id === id ? updated : item)),
    });
    return structuredClone(updated);
  }

  function deleteCard(id) {
    const existing = findCard(id);
    if (!existing) throw new Error("Flashcard was not found.");
    const stamp = nowIso();
    persist({
      decks: state.decks.map(item => (item.id === existing.deckId ? { ...item, updated: stamp } : item)),
      cards: state.cards.filter(card => card.id !== id),
    });
    return true;
  }

  function listCards(deckId = "", filter = {}) {
    if (deckId && !findDeck(deckId)) throw new Error("Selected deck was not found.");
    const topic = filter.topic ? validateString(filter.topic, "Topic", { max: MAX_TOPIC }) : "";
    const tag = filter.tag ? validateString(filter.tag, "Tag", { max: MAX_TAG }).toLowerCase() : "";
    const query = typeof filter.query === "string" ? filter.query.trim().toLowerCase() : "";
    return state.cards
      .filter(card => (!deckId || card.deckId === deckId) &&
        (!topic || card.topic === topic) &&
        (!tag || card.tags.includes(tag)) &&
        (!query || [card.front, card.back, card.topic, card.tags.join(" ")].some(v => v.toLowerCase().includes(query))))
      .map(card => structuredClone(card));
  }

  function parseBulkLines(rawText) {
    if (typeof rawText !== "string") throw new Error("Bulk import input must be text.");
    if (rawText.length > MAX_BULK_CHARS) {
      throw new Error("Bulk import text must be " + MAX_BULK_CHARS + " characters or fewer.");
    }
    const rawLines = rawText.split(/\r?\n/);
    const parsed = [];
    for (let i = 0; i < rawLines.length; i++) {
      const rawLine = rawLines[i];
      if (!rawLine.trim()) continue;
      if (parsed.length >= MAX_BULK_LINES) {
        throw new Error("Import up to " + MAX_BULK_LINES + " cards at a time.");
      }
      const sep = rawLine.indexOf("|");
      if (sep < 0) {
        throw new Error("Line " + (i + 1) + " must separate front and back with | (front | back).");
      }
      const front = rawLine.slice(0, sep).trim();
      const back = rawLine.slice(sep + 1).trim();
      if (!front || !back) {
        throw new Error("Line " + (i + 1) + " needs non-empty front and back text.");
      }
      if (front.length > MAX_FRONT) {
        throw new Error("Line " + (i + 1) + " front text exceeds " + MAX_FRONT + " characters.");
      }
      if (back.length > MAX_BACK) {
        throw new Error("Line " + (i + 1) + " back text exceeds " + MAX_BACK + " characters.");
      }
      parsed.push({ front, back });
    }
    if (!parsed.length) {
      throw new Error("Enter at least one line in the format: front | back.");
    }
    return parsed;
  }

  function bulkImport(deckId, rawText, options = {}) {
    if (!findDeck(deckId)) throw new Error("Selected deck was not found.");
    if (!isRecord(options)) throw new Error("Import options must be an object.");
    const entries = parseBulkLines(rawText);
    const topic = validateString(options.topic, "Topic", { max: MAX_TOPIC }) || "General";
    const tags = cleanTags(options.tags, options.isFormula === true, true);
    const skipDuplicates = options.skipDuplicates !== false;

    const existingInDeck = state.cards.filter(card => card.deckId === deckId);
    const seenFronts = new Set(existingInDeck.map(card => normKey(card.front)));
    const stamp = nowIso();
    const addedCards = [];
    let skipped = 0;

    for (const entry of entries) {
      const key = normKey(entry.front);
      if (skipDuplicates && seenFronts.has(key)) {
        skipped += 1;
        continue;
      }
      if (existingInDeck.length + addedCards.length >= MAX_CARDS_PER_DECK) {
        throw new Error("Importing these cards would exceed the deck limit of " + MAX_CARDS_PER_DECK + " cards.");
      }
      if (state.cards.length + addedCards.length >= MAX_TOTAL_CARDS) {
        throw new Error("Importing these cards would exceed the total limit of " + MAX_TOTAL_CARDS + " cards.");
      }
      seenFronts.add(key);
      addedCards.push({
        id: makeId("card"),
        deckId,
        front: entry.front,
        back: entry.back,
        topic,
        tags: [...tags],
        sm2: null,
        created: stamp,
        updated: stamp,
      });
    }

    if (addedCards.length) {
      const nextDecks = state.decks.map(item => (item.id === deckId ? { ...item, updated: stamp } : item));
      persist({ decks: nextDecks, cards: [...state.cards, ...addedCards] });
    }
    return {
      added: addedCards.length,
      skipped,
      cards: structuredClone(addedCards),
    };
  }

  function sm2Next(prevSm2, rating, now = Date.now()) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 4) {
      throw new Error("Rating must be 1 (Again), 2 (Hard), 3 (Good), or 4 (Easy).");
    }
    if (typeof now !== "number" || !Number.isFinite(now)) {
      throw new Error("Review timestamp must be a finite number.");
    }
    const prev = cleanSm2(prevSm2) || { reps: 0, interval: 0, ease: INITIAL_EASE, lapses: 0 };
    const q = QUALITY[rating];
    const rawEase = prev.ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02));
    const ease = Math.max(MIN_EASE, Math.round(rawEase * 10000) / 10000);

    if (rating === 1) {
      return {
        reps: 0,
        interval: 0,
        ease,
        lapses: prev.lapses + 1,
        last: nowIso(now),
        due: nowIso(now + RELEARN_MS),
      };
    }

    const reps = prev.reps + 1;
    let interval;
    if (reps === 1) {
      interval = rating === 4 ? 4 : 1;
    } else if (reps === 2) {
      interval = rating === 2 ? 4 : rating === 3 ? 6 : 8;
    } else if (rating === 2) {
      interval = Math.max(prev.interval + 1, Math.round(prev.interval * 1.2));
    } else if (rating === 3) {
      interval = Math.max(prev.interval + 1, Math.round(prev.interval * ease));
    } else {
      interval = Math.max(prev.interval + 2, Math.round(prev.interval * ease * 1.3));
    }
    interval = Math.min(MAX_INTERVAL_DAYS, interval);

    return {
      reps,
      interval,
      ease,
      lapses: prev.lapses,
      last: nowIso(now),
      due: nowIso(now + interval * DAY_MS),
    };
  }

  function reviewCard(cardId, rating, now = Date.now()) {
    const existing = findCard(cardId);
    if (!existing) throw new Error("Flashcard was not found.");
    const next = sm2Next(existing.sm2, rating, now);
    const updated = { ...existing, sm2: next, updated: nowIso(now) };
    persist({
      ...state,
      cards: state.cards.map(card => (card.id === cardId ? updated : card)),
    });
    return { card: structuredClone(updated), next: structuredClone(next) };
  }

  function dailyQueue(deckId = "", now = Date.now(), newLimit = 20) {
    if (typeof now !== "number" || !Number.isFinite(now)) {
      throw new Error("Review timestamp must be a finite number.");
    }
    if (!Number.isInteger(newLimit) || newLimit < 0 || newLimit > MAX_NEW_LIMIT) {
      throw new Error("Daily new card limit must be an integer from 0 to " + MAX_NEW_LIMIT + ".");
    }
    if (deckId && !findDeck(deckId)) {
      throw new Error("Selected deck was not found.");
    }
    const pool = deckId ? state.cards.filter(card => card.deckId === deckId) : state.cards;
    const due = pool
      .filter(card => card.sm2 !== null && Date.parse(card.sm2.due) <= now)
      .sort((a, b) => Date.parse(a.sm2.due) - Date.parse(b.sm2.due));
    const fresh = pool.filter(card => card.sm2 === null).slice(0, newLimit);
    return structuredClone([...due, ...fresh]);
  }

  const isMastered = card => Boolean(card.sm2 && card.sm2.reps >= 2 && card.sm2.interval >= 6);

  function deckMastery(deckId, now = Date.now()) {
    if (!findDeck(deckId)) throw new Error("Selected deck was not found.");
    if (typeof now !== "number" || !Number.isFinite(now)) {
      throw new Error("Timestamp must be a finite number.");
    }
    const cards = state.cards.filter(card => card.deckId === deckId);
    const byTopic = new Map();
    let due = 0, newCount = 0, learning = 0, mastered = 0, easeSum = 0;

    for (const card of cards) {
      const topic = card.topic || "General";
      if (!byTopic.has(topic)) {
        byTopic.set(topic, { topic, total: 0, due: 0, newCount: 0, learning: 0, mastered: 0 });
      }
      const bucket = byTopic.get(topic);
      bucket.total += 1;
      const cardDue = !card.sm2 || Date.parse(card.sm2.due) <= now;
      if (cardDue) {
        due += 1;
        bucket.due += 1;
      }
      if (!card.sm2) {
        newCount += 1;
        bucket.newCount += 1;
        easeSum += INITIAL_EASE;
      } else if (isMastered(card)) {
        mastered += 1;
        bucket.mastered += 1;
        easeSum += card.sm2.ease;
      } else {
        learning += 1;
        bucket.learning += 1;
        easeSum += card.sm2.ease;
      }
    }

    const total = cards.length;
    const topics = [...byTopic.values()]
      .sort((a, b) => a.topic.localeCompare(b.topic))
      .map(item => ({
        ...item,
        masteryPct: item.total ? Math.round((item.mastered / item.total) * 100) : 0,
      }));

    return {
      deckId,
      total,
      due,
      newCount,
      learning,
      mastered,
      masteryPct: total ? Math.round((mastered / total) * 100) : 0,
      avgEase: total ? Math.round((easeSum / total) * 100) / 100 : null,
      topics,
    };
  }

  function formulaSheet(filter = {}) {
    if (!isRecord(filter)) throw new Error("Formula sheet filter must be an object.");
    const sem = filter.sem ? validateString(filter.sem, "Semester", { max: 8 }) : "";
    if (sem && !validSem(sem)) throw new Error("Choose a valid semester (L1T1 to L4T2).");
    const course = filter.course ? validateString(filter.course, "Course", { max: MAX_COURSE }) : "";
    const deckId = filter.deckId ? validateString(filter.deckId, "Deck", { max: 80 }) : "";
    if (deckId && !findDeck(deckId)) throw new Error("Selected deck was not found.");

    const deckMap = new Map(state.decks.map(deck => [deck.id, deck]));
    const grouped = new Map();
    let total = 0;

    for (const card of state.cards) {
      if (!card.tags.includes("formula")) continue;
      const deck = deckMap.get(card.deckId);
      if (!deck) continue;
      if (sem && deck.sem !== sem) continue;
      if (course && deck.course !== course) continue;
      if (deckId && deck.id !== deckId) continue;

      if (!grouped.has(deck.id)) {
        grouped.set(deck.id, {
          sem: deck.sem,
          course: deck.course,
          deckId: deck.id,
          deckName: deck.name,
          cards: [],
        });
      }
      grouped.get(deck.id).cards.push(structuredClone(card));
      total += 1;
    }

    const groups = [...grouped.values()].sort((a, b) =>
      a.sem.localeCompare(b.sem) || a.course.localeCompare(b.course) || a.deckName.localeCompare(b.deckName));
    for (const group of groups) {
      group.cards.sort((a, b) => a.topic.localeCompare(b.topic) || a.front.localeCompare(b.front));
    }
    return { total, groups };
  }

  function restoreBackup(raw) {
    if (!isRecord(raw) || !Array.isArray(raw.decks) || !Array.isArray(raw.cards)) return false;
    persist(normalize(raw));
    return true;
  }

  // ── UI ──
  let mode = "workspace";
  let selectedDeckId = "";
  let editingDeckId = "";
  let editingCardId = "";
  let reviewSession = null;

  function typeset(node) {
    if (typeof window.renderMathInElement !== "function" || !node || node.dataset.typeset) return;
    node.dataset.typeset = "1";
    try {
      window.renderMathInElement(node, { delimiters: MATH_DELIMITERS, throwOnError: false });
    } catch {
      // Keep raw text when math delimiters are malformed.
    }
  }

  function feedback(message) {
    const node = $("rev-feedback");
    if (node) node.textContent = message;
  }

  function button(label, listener, className = "planner-button") {
    const node = el("button", label, className);
    node.type = "button";
    node.addEventListener("click", listener);
    return node;
  }

  function semList() {
    const order = window.BUET_CATALOG?.SEM_ORDER;
    return Array.isArray(order) && order.length ? order : DEFAULT_SEMS;
  }

  function semLabel(sem) {
    return window.BUET_CATALOG?.SEMESTERS?.[sem]?.label || sem.replace(/^L(\d)T(\d)$/, "L-$1 T-$2");
  }

  function coursesForSem(sem) {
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
    if (entries.some(([value]) => value === previous)) select.value = previous;
    else if (blankLabel !== null) select.value = "";
    else if (entries.length) select.value = entries[0][0];
  }

  function formatInterval(days) {
    if (days <= 0) return "10 min";
    if (days === 1) return "1 day";
    return days + " days";
  }

  function syncCourseSelect(semId, courseId, blankLabel) {
    const sem = val(semId);
    const courses = coursesForSem(sem).map(c => [c.code, c.code + " - " + c.name]);
    fillSelect($(courseId), courses, blankLabel);
  }

  function setMode(nextMode) {
    mode = nextMode;
    const workspace = $("rev-workspace");
    const formulas = $("rev-formula-view");
    if (workspace) workspace.hidden = mode !== "workspace";
    if (formulas) formulas.hidden = mode !== "formulas";
    for (const node of document.querySelectorAll("[data-rev-tab]")) {
      node.setAttribute("aria-pressed", String(node.dataset.revTab === mode));
    }
    feedback("");
    if (mode === "formulas") renderFormulaSheet();
    else renderWorkspace();
  }

  function renderDeckList() {
    const list = $("rev-deck-list");
    if (!list) return;
    const sem = val("rev-filter-sem");
    const course = val("rev-filter-course");
    const decks = listDecks({ sem, course });
    if (selectedDeckId && !findDeck(selectedDeckId)) selectedDeckId = "";

    const rows = decks.map(deck => {
      const stats = deckMastery(deck.id);
      const li = el("li", "", "card rev-deck-row");
      if (deck.id === selectedDeckId) li.setAttribute("aria-current", "true");

      const head = el("div", "", "course-assess-head");
      const titleBox = el("div");
      const openBtn = button(deck.name, () => {
        selectedDeckId = deck.id;
        editingCardId = "";
        resetCardForm();
        renderWorkspace();
      }, "dashboard-link");
      if (deck.id === selectedDeckId) openBtn.setAttribute("aria-current", "true");
      titleBox.append(
        openBtn,
        el("div", semLabel(deck.sem) + " · " + deck.course, "course-assess-sub")
      );

      const badges = el("div", "", "course-assess-badges");
      badges.append(
        el("span", stats.total + (stats.total === 1 ? " card" : " cards"), "badge badge-assignment"),
        el("span", stats.due + " due", "badge badge-ct"),
        el("span", stats.masteryPct + "% mastered", "study-pill" + (stats.masteryPct >= 80 && stats.total ? " is-ready" : ""))
      );
      head.append(titleBox, badges);

      const actions = el("div", "", "planner-actions");
      actions.append(
        button("Edit", () => startDeckEdit(deck)),
        button("Delete", () => {
          const count = state.cards.filter(card => card.deckId === deck.id).length;
          if (!confirm('Delete deck "' + deck.name + '" and its ' + count + " cards?")) return;
          try {
            deleteDeck(deck.id);
            if (selectedDeckId === deck.id) selectedDeckId = "";
            if (editingDeckId === deck.id) resetDeckForm();
            if (reviewSession?.deckId === deck.id) reviewSession = null;
            renderWorkspace();
            feedback("Deck deleted.");
          } catch (error) {
            feedback(error.message);
          }
        })
      );

      li.append(head, actions);
      return li;
    });

    if (!rows.length) {
      rows.push(el("li", "No flashcard decks match this filter. Create a deck below.", "cgpa-hint"));
    }
    list.replaceChildren(...rows);
  }

  function startDeckEdit(deck) {
    editingDeckId = deck.id;
    const semSel = $("rev-deck-sem");
    const courseSel = $("rev-deck-course");
    if (semSel) semSel.value = deck.sem;
    syncCourseSelect("rev-deck-sem", "rev-deck-course", null);
    if (courseSel) {
      if (![...courseSel.options].some(opt => opt.value === deck.course)) {
        courseSel.add(new Option(deck.course, deck.course));
      }
      courseSel.value = deck.course;
    }
    if ($("rev-deck-name")) $("rev-deck-name").value = deck.name;
    if ($("rev-deck-submit")) $("rev-deck-submit").textContent = "Save deck";
    if ($("rev-deck-cancel")) $("rev-deck-cancel").hidden = false;
    $("rev-deck-name")?.focus();
  }

  function resetDeckForm() {
    editingDeckId = "";
    if ($("rev-deck-name")) $("rev-deck-name").value = "";
    if ($("rev-deck-submit")) $("rev-deck-submit").textContent = "Create deck";
    if ($("rev-deck-cancel")) $("rev-deck-cancel").hidden = true;
  }

  function startCardEdit(card) {
    editingCardId = card.id;
    if ($("rev-card-topic")) $("rev-card-topic").value = card.topic || "General";
    if ($("rev-card-tags")) $("rev-card-tags").value = card.tags.filter(t => t !== "formula").join(", ");
    if ($("rev-card-formula")) $("rev-card-formula").checked = card.tags.includes("formula");
    if ($("rev-card-front")) $("rev-card-front").value = card.front;
    if ($("rev-card-back")) $("rev-card-back").value = card.back;
    if ($("rev-card-submit")) $("rev-card-submit").textContent = "Save card";
    if ($("rev-card-cancel")) $("rev-card-cancel").hidden = false;
    $("rev-card-front")?.focus();
  }

  function resetCardForm() {
    editingCardId = "";
    if ($("rev-card-topic")) $("rev-card-topic").value = "General";
    if ($("rev-card-tags")) $("rev-card-tags").value = "";
    if ($("rev-card-formula")) $("rev-card-formula").checked = false;
    if ($("rev-card-front")) $("rev-card-front").value = "";
    if ($("rev-card-back")) $("rev-card-back").value = "";
    if ($("rev-card-submit")) $("rev-card-submit").textContent = "Add card";
    if ($("rev-card-cancel")) $("rev-card-cancel").hidden = true;
  }

  function renderReviewStage() {
    const stage = $("rev-review-stage");
    const setup = $("rev-review-setup");
    if (!stage || !setup) return;
    if (!reviewSession) {
      stage.hidden = true;
      stage.replaceChildren();
      setup.hidden = false;
      return;
    }
    setup.hidden = true;
    stage.hidden = false;

    if (!Array.isArray(reviewSession.queue) || reviewSession.index < 0 || reviewSession.index >= reviewSession.queue.length) {
      const doneBox = el("div", "", "tf-item");
      doneBox.append(
        el("h4", "Daily review complete"),
        el("p", "Reviewed " + reviewSession.reviewed + " " + (reviewSession.reviewed === 1 ? "card" : "cards") + " in this session.", "cgpa-hint"),
        button("Done", () => {
          reviewSession = null;
          renderWorkspace();
        })
      );
      stage.replaceChildren(doneBox);
      return;
    }

    const item = reviewSession.queue[reviewSession.index];
    const card = findCard(item.id);
    if (!card) {
      reviewSession.index += 1;
      renderReviewStage();
      return;
    }
    const deck = findDeck(card.deckId);
    const now = Date.now();

    const header = el("div", "", "exam-attempt-header");
    header.append(
      el("p", "Card " + (reviewSession.index + 1) + " of " + reviewSession.queue.length +
        (deck ? " · " + deck.course + " - " + deck.name : "")),
      button("End review", () => {
        reviewSession = null;
        renderWorkspace();
      })
    );

    const box = el("div", "", "tf-item");
    const meta = [card.topic || "General"];
    if (card.tags.length) meta.push("Tags: " + card.tags.join(", "));
    box.append(el("p", meta.join(" · "), "tf-exam"));

    const frontNode = el("div", card.front, "tf-q");
    box.append(frontNode);
    typeset(frontNode);

    if (!reviewSession.revealed) {
      const revealBtn = button("Show answer", () => {
        reviewSession.revealed = true;
        renderReviewStage();
      });
      revealBtn.classList.add("tf-reveal");
      box.append(revealBtn);
    } else {
      const backNode = el("div", card.back, "tf-a");
      box.append(backNode);
      typeset(backNode);

      const ratings = el("div", "", "planner-actions tf-question-actions");
      const labels = [
        [1, "Again"],
        [2, "Hard"],
        [3, "Good"],
        [4, "Easy"],
      ];
      for (const [rating, label] of labels) {
        const preview = sm2Next(card.sm2, rating, now);
        const btn = button(label + " (" + formatInterval(preview.interval) + ")", () => {
          try {
            reviewCard(card.id, rating, now);
            reviewSession.reviewed += 1;
            if (rating === 1) {
              reviewSession.queue.push(structuredClone(findCard(card.id)));
            }
            reviewSession.index += 1;
            reviewSession.revealed = false;
            renderReviewStage();
            renderDeckList();
            renderDeckDetail();
          } catch (error) {
            feedback(error.message);
          }
        });
        ratings.append(btn);
      }
      box.append(ratings);
    }

    stage.replaceChildren(header, box);
  }

  function renderDeckDetail() {
    const empty = $("rev-deck-empty");
    const detail = $("rev-deck-detail");
    if (!empty || !detail) return;
    const deck = selectedDeckId ? findDeck(selectedDeckId) : null;
    empty.hidden = Boolean(deck);
    detail.hidden = !deck;
    if (!deck) return;

    const mastery = deckMastery(deck.id);
    if ($("rev-detail-title")) $("rev-detail-title").textContent = deck.name;
    if ($("rev-detail-meta")) {
      $("rev-detail-meta").textContent =
        semLabel(deck.sem) + " · " + deck.course + " · " +
        mastery.total + " cards · " + mastery.due + " due · " +
        mastery.mastered + " mastered (" + mastery.masteryPct + "%)" +
        (mastery.avgEase !== null ? " · Avg ease " + mastery.avgEase.toFixed(2) : "");
    }

    const masteryList = $("rev-mastery-list");
    if (masteryList) {
      if (!mastery.topics.length) {
        masteryList.replaceChildren(el("li", "Add flashcards to track topic mastery.", "cgpa-hint"));
      } else {
        masteryList.replaceChildren(...mastery.topics.map(topic => {
          const li = el("li", "", "dashboard-course");
          const copy = el("div", "", "dashboard-course-copy");
          copy.append(
            el("strong", topic.topic),
            el("small", topic.mastered + " / " + topic.total + " mastered (" + topic.masteryPct + "%) · " + topic.due + " due")
          );
          const bar = el("progress");
          bar.max = 100;
          bar.value = topic.masteryPct;
          bar.setAttribute("aria-label", topic.topic + " mastery");
          li.append(copy, bar);
          return li;
        }));
      }
    }

    const query = val("rev-card-search");
    const cards = listCards(deck.id, { query });
    const cardsList = $("rev-cards-list");
    if (cardsList) {
      if (!cards.length) {
        cardsList.replaceChildren(el("li", query.trim() ? "No cards match this search." : "No cards in this deck yet.", "cgpa-hint"));
      } else {
        cardsList.replaceChildren(...cards.map((card, index) => {
          const li = el("li", "", "tf-item");
          const sm2Label = card.sm2
            ? "Interval: " + formatInterval(card.sm2.interval) + " · Ease: " + card.sm2.ease.toFixed(2) + " · Reps: " + card.sm2.reps
            : "New";
          const headText = "Card " + (index + 1) + " · " + (card.topic || "General") +
            (card.tags.length ? " · [" + card.tags.join(", ") + "]" : "") + " · " + sm2Label;
          const front = el("div", card.front, "tf-q");
          const back = el("div", card.back, "tf-a");
          typeset(front);
          typeset(back);
          const actions = el("div", "", "planner-actions tf-question-actions");
          actions.append(
            button("Edit", () => startCardEdit(card)),
            button("Delete", () => {
              if (!confirm("Delete this flashcard?")) return;
              try {
                deleteCard(card.id);
                if (editingCardId === card.id) resetCardForm();
                renderWorkspace();
                feedback("Flashcard deleted.");
              } catch (error) {
                feedback(error.message);
              }
            })
          );
          li.append(el("p", headText, "tf-exam"), front, back, actions);
          return li;
        }));
      }
    }
  }

  function renderWorkspace() {
    const scope = $("rev-review-scope");
    if (scope && scope.options?.length) {
      const hasDeck = Boolean(selectedDeckId && findDeck(selectedDeckId));
      const deckOpt = [...scope.options].find(opt => opt.value === "deck");
      if (deckOpt) deckOpt.disabled = !hasDeck;
      if (!hasDeck && scope.value === "deck") scope.value = "all";
    }
    renderDeckList();
    renderReviewStage();
    renderDeckDetail();
  }

  function syncFormulaFilters() {
    syncCourseSelect("rev-formula-sem", "rev-formula-course", "All courses");
    const sem = val("rev-formula-sem");
    const course = val("rev-formula-course");
    const decks = listDecks({ sem, course });
    fillSelect($("rev-formula-deck"), decks.map(d => [d.id, d.course + " - " + d.name]), "All decks");
  }

  function renderFormulaSheet() {
    const container = $("rev-formula-sheet");
    if (!container) return;
    const sem = val("rev-formula-sem");
    const course = val("rev-formula-course");
    const deckId = val("rev-formula-deck");
    let sheet;
    try {
      sheet = formulaSheet({ sem, course, deckId });
    } catch (error) {
      feedback(error.message);
      return;
    }

    const title = el("h3", "Formula sheet");
    const summaryParts = [sheet.total + (sheet.total === 1 ? " formula" : " formulas")];
    if (sem) summaryParts.push(semLabel(sem));
    if (course) summaryParts.push(course);
    const meta = el("p", summaryParts.join(" · "), "cgpa-hint");

    if (!sheet.groups.length) {
      container.replaceChildren(
        title,
        meta,
        el("p", 'No cards tagged "formula" match these filters. Tick "Tag as formula" when adding or importing cards.', "cgpa-hint")
      );
      return;
    }

    const groupNodes = sheet.groups.map(group => {
      const section = el("section", "", "rev-formula-group");
      section.append(el("h4", group.course + " - " + group.deckName + " (" + semLabel(group.sem) + ")"));
      const grid = el("ol", "", "tf-list rev-formula-grid");
      for (const card of group.cards) {
        const li = el("li", "", "tf-item");
        const front = el("div", card.front, "tf-q");
        const back = el("div", card.back, "tf-a");
        typeset(front);
        typeset(back);
        li.append(el("p", card.topic || "General", "tf-exam"), front, back);
        grid.append(li);
      }
      section.append(grid);
      return section;
    });

    container.replaceChildren(title, meta, ...groupNodes);
  }

  function printFormulaSheet() {
    if (mode !== "formulas") setMode("formulas");
    if (typeof document.body?.classList?.add === "function") {
      document.body.classList.add("rev-print-formulas");
    }
    const cleanup = () => {
      document.body?.classList?.remove("rev-print-formulas");
      window.removeEventListener("afterprint", cleanup);
    };
    if (typeof window.addEventListener === "function") {
      window.addEventListener("afterprint", cleanup);
    }
    if (typeof window.print === "function") {
      window.print();
    }
    setTimeout(cleanup, 1000);
  }

  function init() {
    if (!$("rev-deck-list")) return;

    const terms = semList().map(sem => [sem, semLabel(sem)]);
    const activeSem = window.BUET_CATALOG?.active?.() || "L1T1";
    fillSelect($("rev-filter-sem"), terms, "All terms");
    fillSelect($("rev-deck-sem"), terms, null);
    fillSelect($("rev-formula-sem"), terms, "All terms");
    if ($("rev-deck-sem")) $("rev-deck-sem").value = activeSem;

    syncCourseSelect("rev-filter-sem", "rev-filter-course", "All courses");
    syncCourseSelect("rev-deck-sem", "rev-deck-course", null);
    syncFormulaFilters();

    for (const tab of document.querySelectorAll("[data-rev-tab]")) {
      tab.addEventListener("click", () => setMode(tab.dataset.revTab));
    }

    $("rev-filter-sem")?.addEventListener("change", () => {
      syncCourseSelect("rev-filter-sem", "rev-filter-course", "All courses");
      renderWorkspace();
    });
    $("rev-filter-course")?.addEventListener("change", renderWorkspace);
    $("rev-deck-sem")?.addEventListener("change", () => syncCourseSelect("rev-deck-sem", "rev-deck-course", null));
    $("semester-select")?.addEventListener("change", () => {
      if (!editingDeckId && $("rev-deck-sem")) {
        $("rev-deck-sem").value = window.BUET_CATALOG?.active?.() || activeSem;
        syncCourseSelect("rev-deck-sem", "rev-deck-course", null);
      }
    });

    $("rev-deck-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const payload = {
          sem: val("rev-deck-sem"),
          course: val("rev-deck-course"),
          name: val("rev-deck-name"),
        };
        if (editingDeckId) {
          const updated = updateDeck(editingDeckId, payload);
          selectedDeckId = updated.id;
          resetDeckForm();
          feedback("Deck updated.");
        } else {
          const created = createDeck(payload);
          selectedDeckId = created.id;
          resetDeckForm();
          feedback("Deck created.");
        }
        renderWorkspace();
      } catch (error) {
        feedback(error.message);
      }
    });
    $("rev-deck-cancel")?.addEventListener("click", () => { resetDeckForm(); feedback(""); });

    $("rev-card-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (!selectedDeckId) throw new Error("Select or create a deck first.");
        const payload = {
          deckId: selectedDeckId,
          topic: val("rev-card-topic"),
          tags: val("rev-card-tags"),
          isFormula: Boolean($("rev-card-formula")?.checked),
          front: val("rev-card-front"),
          back: val("rev-card-back"),
        };
        if (editingCardId) {
          updateCard(editingCardId, payload);
          resetCardForm();
          feedback("Flashcard updated.");
        } else {
          addCard(payload);
          resetCardForm();
          feedback("Flashcard added.");
        }
        renderWorkspace();
      } catch (error) {
        feedback(error.message);
      }
    });
    $("rev-card-cancel")?.addEventListener("click", () => { resetCardForm(); feedback(""); });

    $("rev-bulk-form")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        if (!selectedDeckId) throw new Error("Select or create a deck first.");
        const result = bulkImport(selectedDeckId, val("rev-bulk-text"), {
          topic: val("rev-bulk-topic"),
          isFormula: Boolean($("rev-bulk-formula")?.checked),
        });
        if ($("rev-bulk-text")) $("rev-bulk-text").value = "";
        renderWorkspace();
        feedback("Imported " + result.added + (result.added === 1 ? " card" : " cards") +
          (result.skipped ? " (" + result.skipped + " duplicate skipped)." : "."));
      } catch (error) {
        feedback(error.message);
      }
    });

    $("rev-card-search")?.addEventListener("input", renderDeckDetail);

    $("rev-review-setup")?.addEventListener("submit", event => {
      event.preventDefault();
      try {
        const scope = val("rev-review-scope");
        const deckId = scope === "deck" ? selectedDeckId : "";
        if (scope === "deck" && !deckId) throw new Error("Select a deck first or switch scope to All decks.");
        const limitRaw = val("rev-new-limit").trim();
        const limit = Number(limitRaw);
        if (!limitRaw || !Number.isInteger(limit)) {
          throw new Error("Daily new card limit must be an integer from 0 to " + MAX_NEW_LIMIT + ".");
        }
        const queue = dailyQueue(deckId, Date.now(), limit);
        if (!queue.length) {
          feedback("No due or new cards are available in this queue right now.");
          return;
        }
        reviewSession = { deckId, queue, index: 0, revealed: false, reviewed: 0 };
        feedback("");
        renderReviewStage();
      } catch (error) {
        feedback(error.message);
      }
    });

    $("rev-formula-sem")?.addEventListener("change", () => { syncFormulaFilters(); renderFormulaSheet(); });
    $("rev-formula-course")?.addEventListener("change", () => {
      const sem = val("rev-formula-sem");
      const course = val("rev-formula-course");
      fillSelect($("rev-formula-deck"), listDecks({ sem, course }).map(d => [d.id, d.course + " - " + d.name]), "All decks");
      renderFormulaSheet();
    });
    $("rev-formula-deck")?.addEventListener("change", renderFormulaSheet);
    $("rev-formula-print")?.addEventListener("click", printFormulaSheet);

    for (const tab of document.querySelectorAll('[data-exam-tab="revision"]')) {
      tab.addEventListener("click", () => {
        if (mode === "formulas") { syncFormulaFilters(); renderFormulaSheet(); }
        else renderWorkspace();
      });
    }

    document.addEventListener("planner:backup-restored", () => {
      try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
      catch { state = normalize(); }
      reviewSession = null;
      resetDeckForm();
      resetCardForm();
      syncFormulaFilters();
      if (mode === "formulas") renderFormulaSheet();
      else renderWorkspace();
    });

    renderWorkspace();
  }

  window.RevisionCards = Object.freeze({
    STORAGE_KEY: KEY,
    LIMITS: Object.freeze({
      MAX_DECKS,
      MAX_CARDS_PER_DECK,
      MAX_TOTAL_CARDS,
      MAX_DECK_NAME,
      MAX_COURSE,
      MAX_TOPIC,
      MAX_FRONT,
      MAX_BACK,
      MAX_TAGS,
      MAX_TAG,
      MAX_BULK_LINES,
      MAX_BULK_CHARS,
      MAX_NEW_LIMIT,
      INITIAL_EASE,
      MIN_EASE,
      MAX_INTERVAL_DAYS,
    }),
    createDeck,
    updateDeck,
    deleteDeck,
    listDecks,
    addCard,
    updateCard,
    deleteCard,
    listCards,
    parseBulkLines,
    bulkImport,
    sm2Next,
    reviewCard,
    dailyQueue,
    deckMastery,
    formulaSheet,
    getBackup: () => structuredClone(state),
    restoreBackup,
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
