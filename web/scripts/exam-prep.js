/* Saved sets and self-reviewed mock exams for the bundled term-final archive. */
(function () {
  "use strict";

  const KEY = "bsd_exam_prep_v1";
  const LIMIT_SETS = 40, LIMIT_ITEMS = 60, LIMIT_MISTAKES = 150;
  const $ = id => document.getElementById(id);
  const archive = window.TermFinals;
  const el = (tag, content = "", className = "") => Object.assign(document.createElement(tag), { textContent: content, className });
  const text = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
  const picked = new Map();
  let initialized = false, pane = "bank", activeSet = "", attempt = null, clock = null;

  function cleanRef(raw) {
    const sem = text(raw?.sem, 4), course = text(raw?.course, 30), id = text(raw?.id, 120);
    if (!(/^L[1-4]T[12]$/.test(sem) && course && id)) return null;
    return raw?.source === "ct" ? { source: "ct", sem, course, id } : { sem, course, id };
  }

  function unique(input, limit, clean, key) {
    const result = [];
    const seen = new Set();
    for (const raw of Array.isArray(input) ? input : []) {
      const item = clean(raw);
      if (!item) continue;
      const id = key(item);
      if (seen.has(id)) continue;
      seen.add(id);
      result.push(item);
      if (result.length === limit) break;
    }
    return result;
  }

  function normalize(raw) {
    const sets = unique(raw?.sets, LIMIT_SETS, entry => {
      const id = text(entry?.id, 80), name = text(entry?.name, 80);
      const refs = unique(entry?.refs, LIMIT_ITEMS, cleanRef, archive.refKey);
      return id && name && refs.length ? { id, name, refs } : null;
    }, entry => entry.id);
    const mistakes = unique(raw?.mistakes, LIMIT_MISTAKES, entry => {
      const ref = cleanRef(entry?.ref);
      return ref ? { ref, note: text(entry.note, 2000), reviewed: entry.reviewed === true } : null;
    }, entry => archive.refKey(entry.ref));
    return { sets, mistakes };
  }

  let state;
  try { state = normalize(JSON.parse(BSDStore.getItem(KEY))); }
  catch { state = normalize(); }

  function persist(next) {
    try {
      BSDStore.setItem(KEY, JSON.stringify(next));
      state = next;
      return true;
    } catch { return false; }
  }

  function saveSet(name, refs) {
    const title = text(name, 80);
    const questions = unique(refs, LIMIT_ITEMS, cleanRef, archive.refKey).filter(ref => archive.lookup(ref));
    if (!title || !questions.length || state.sets.length >= LIMIT_SETS) return null;
    const set = { id: crypto.randomUUID(), name: title, refs: questions };
    return persist({ ...state, sets: [set, ...state.sets] }) ? set : null;
  }

  const findMistake = ref => state.mistakes.find(item => archive.refKey(item.ref) === archive.refKey(ref));

  function saveMistake(ref, change = {}) {
    const existing = findMistake(ref);
    if (!existing && (state.mistakes.length >= LIMIT_MISTAKES || !archive.lookup(ref))) return false;
    const mistake = { ref, note: text(change.note ?? existing?.note, 2000), reviewed: change.reviewed ?? existing?.reviewed ?? false };
    const mistakes = existing ? state.mistakes.map(item => item === existing ? mistake : item) : [mistake, ...state.mistakes];
    return persist({ ...state, mistakes });
  }

  function button(label, action) {
    const node = el("button", label, "planner-button");
    node.type = "button";
    node.addEventListener("click", action);
    return node;
  }

  function feedback(message) { $("exam-feedback").textContent = message; }

  function updatePicked() {
    $("exam-pick-count").textContent = String(picked.size) + (picked.size === 1 ? " question selected" : " questions selected");
    $("exam-save-set").hidden = !picked.size || (pane !== "bank" && pane !== "ct");
  }

  function mistakeButton(ref) {
    const node = button("Save to mistakes", () => {
      if (!saveMistake(ref)) {
        feedback("Could not save the question. The mistake notebook can hold up to " + LIMIT_MISTAKES + " entries.");
        return;
      }
      sync();
      feedback("Question saved to the mistake notebook.");
    });
    function sync() {
      node.disabled = !!findMistake(ref);
      node.textContent = node.disabled ? "Saved to mistakes" : "Save to mistakes";
    }
    sync();
    return node;
  }

  function bankControls(ref) {
    const key = archive.refKey(ref);
    const pick = button("Select question", () => {
      if (picked.has(key)) picked.delete(key);
      else if (picked.size < LIMIT_ITEMS) picked.set(key, ref);
      else {
        feedback("A practice set can contain up to " + LIMIT_ITEMS + " questions.");
        return;
      }
      sync();
      updatePicked();
      feedback("");
    });
    function sync() {
      const included = picked.has(key);
      pick.textContent = included ? "Deselect question" : "Select question";
      pick.setAttribute("aria-pressed", String(included));
    }
    sync();
    return [pick, mistakeButton(ref)];
  }

  function setPane(value) {
    pane = value;
    for (const node of document.querySelectorAll("[data-exam-panel]")) node.hidden = node.dataset.examPanel !== pane;
    for (const node of document.querySelectorAll("[data-exam-tab]")) {
      node.setAttribute("aria-pressed", String(node.dataset.examTab === pane));
    }
    feedback("");
    updatePicked();
    if (pane === "bank") archive.renderList();
    if (pane === "ct") window.CtArchive?.renderList?.();
    if (pane === "sets") renderSets();
    if (pane === "mistakes") renderMistakes();
  }

  function listQuestions(node, rows, prefix) {
    node.replaceChildren(...rows.map((row, index) => archive.questionNode(row, {
      index, idPrefix: prefix, controls: [mistakeButton(row.ref)],
    })));
  }

  const remaining = (deadline, now = Date.now()) => Math.max(0, Math.ceil((deadline - now) / 1000));

  function stopClock() {
    if (clock !== null) clearInterval(clock);
    clock = null;
  }

  function updateTimer() {
    if (!attempt || attempt.finished) return;
    const seconds = remaining(attempt.deadline);
    if (!seconds) { finishMock(true); return; }
    const minutes = Math.floor(seconds / 60);
    $("exam-countdown").textContent = minutes + ":" + String(seconds % 60).padStart(2, "0");
  }

  function finishMock(expired) {
    if (!attempt || attempt.finished) return;
    attempt.finished = true;
    attempt.expired = expired;
    stopClock();
    if (pane === "sets") renderSets();
  }

  function startMock(set, rows, minutes) {
    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 180 || !rows.length) {
      feedback("Enter a duration from 1 to 180 minutes.");
      return;
    }
    attempt = { title: set.name, rows, deadline: Date.now() + minutes * 60_000, index: 0, responses: new Map() };
    renderSets();
    clock = setInterval(updateTimer, 250);
  }

  function showAttempt() {
    const target = $("exam-attempt");
    const { title, rows, index, responses } = attempt;
    target.hidden = false;
    target.replaceChildren(el("h3", title));
    if (attempt.finished) {
      target.append(el("p", (attempt.expired ? "Time is up." : "Mock finished.") + " " +
        responses.size + " of " + rows.length + " questions answered. Compare your work with the answers where available.", "cgpa-hint"));
      const questions = el("ol", "", "tf-list");
      listQuestions(questions, rows, "mock-review-");
      rows.forEach((row, i) => {
        const answer = responses.get(i);
        const detail = el("details");
        detail.append(el("summary", "Your work"), el("p", answer || "No response entered.", "exam-answer-text"));
        questions.children[i].append(detail);
      });
      target.append(button("Return to saved sets", () => { attempt = null; renderSets(); }), questions);
      return;
    }
    const timer = el("p", "", "exam-countdown");
    timer.id = "exam-countdown";
    timer.setAttribute("role", "timer");
    timer.setAttribute("aria-label", "Time remaining");
    timer.setAttribute("aria-live", "off");
    const header = el("div", "", "exam-attempt-header");
    header.append(el("p", "Question " + (index + 1) + " of " + rows.length), timer);
    const question = el("ol", "", "tf-list");
    question.append(archive.questionNode(rows[index], { index, reveal: false }));
    const label = el("label", "", "exam-work-label");
    const input = el("textarea");
    input.maxLength = 4000;
    input.rows = 5;
    input.value = responses.get(index) || "";
    input.addEventListener("input", () => {
      if (!remaining(attempt.deadline)) { finishMock(true); return; }
      if (input.value.trim()) responses.set(index, input.value);
      else responses.delete(index);
    });
    label.append(el("span", "Your work"), input);
    const actions = el("div", "", "planner-actions");
    const move = (caption, change) => button(caption, () => {
      if (!remaining(attempt.deadline)) { finishMock(true); return; }
      attempt.index += change;
      showAttempt();
    });
    const prev = move("Previous question", -1), next = move("Next question", 1);
    prev.disabled = index === 0;
    next.disabled = index === rows.length - 1;
    const navigator = el("select");
    navigator.setAttribute("aria-label", "Jump to question");
    navigator.replaceChildren(...rows.map((_, i) => new Option(String(i + 1), String(i))));
    navigator.value = String(index);
    navigator.addEventListener("change", () => {
      if (!remaining(attempt.deadline)) { finishMock(true); return; }
      attempt.index = Number(navigator.value);
      showAttempt();
    });
    actions.append(prev, navigator, next, button("Finish mock", () => finishMock(!remaining(attempt.deadline))));
    target.append(header, question, label, actions);
    updateTimer();
  }

  function renderSets() {
    const details = $("exam-set-detail"), list = $("exam-sets-list"), run = $("exam-attempt");
    list.hidden = !!attempt;
    details.hidden = !!attempt;
    run.hidden = !attempt;
    if (attempt) { showAttempt(); return; }
    run.replaceChildren();
    list.replaceChildren(...state.sets.map(set => {
      const row = el("li", "", "exam-set-row");
      row.append(button(set.name, () => { activeSet = set.id; renderSets(); }), el("span", set.refs.length + " questions", "cgpa-hint"));
      return row;
    }));
    if (!state.sets.length) list.append(el("li", "Select questions in the bank to save a practice set.", "cgpa-hint"));
    const selected = state.sets.find(set => set.id === activeSet);
    details.replaceChildren();
    if (!selected) return;
    const rows = selected.refs.map(archive.lookup).filter(Boolean);
    const header = el("div", "", "exam-attempt-header");
    const remove = button("Delete set", () => {
      if (!confirm('Delete the practice set "' + selected.name + '"?')) return;
      if (!persist({ ...state, sets: state.sets.filter(set => set.id !== selected.id) })) { feedback("Could not remove the set."); return; }
      activeSet = "";
      renderSets();
    });
    header.append(el("h3", selected.name), remove);
    details.append(header);
    if (selected.refs.length > rows.length) {
      details.append(el("p", (selected.refs.length - rows.length) + " questions are unavailable in this edition of the bank.", "cgpa-hint"));
    }
    if (!rows.length) return;
    const form = el("form", "", "planner-actions exam-timer-form");
    const label = el("label"), minutes = el("input");
    minutes.type = "number";
    minutes.min = "1";
    minutes.max = "180";
    minutes.step = "1";
    minutes.value = "30";
    minutes.required = true;
    label.append(el("span", "Mock duration (minutes)"), minutes);
    const start = el("button", "Start timed mock");
    start.type = "submit";
    form.append(label, start);
    form.addEventListener("submit", event => { event.preventDefault(); startMock(selected, rows, Number(minutes.value)); });
    const questions = el("ol", "", "tf-list");
    listQuestions(questions, rows, "set-review-");
    details.append(form, el("p", "Mock responses stay in this app session.", "cgpa-hint"), questions);
  }

  function renderMistakes() {
    const list = $("exam-mistake-list");
    const filter = $("exam-mistake-filter").value;
    const entries = state.mistakes.filter(item => !filter || item.reviewed === (filter === "reviewed"));
    list.replaceChildren(...entries.map((item, i) => {
      const li = el("li", "", "card");
      const row = archive.lookup(item.ref);
      const details = el("details");
      const suffix = item.reviewed ? " · reviewed" : "";
      details.append(el("summary", item.ref.course + " · " + (row?.question.exam || "Archived question") + suffix));
      details.addEventListener("toggle", () => {
        if (!details.open || details.children.length > 1) return;
        if (row) {
          const question = el("ol", "", "tf-list");
          question.append(archive.questionNode(row, { index: i, idPrefix: "mistake-answer-" }));
          details.append(question);
        } else details.append(el("p", "This question is unavailable in this edition of the bank."));
        const label = el("label", "", "exam-work-label"), note = el("textarea");
        note.rows = 3;
        note.maxLength = 2000;
        note.value = item.note;
        label.append(el("span", "What to review"), note);
        const actions = el("div", "", "planner-actions");
        const update = change => {
          if (!saveMistake(item.ref, { note: note.value, ...change })) { feedback("Could not save the mistake entry."); return false; }
          feedback("Mistake notebook updated.");
          return true;
        };
        const toggle = button(item.reviewed ? "Mark to revisit" : "Mark reviewed", () => {
          const reviewed = !findMistake(item.ref).reviewed;
          if (!update({ reviewed })) return;
          if (filter) renderMistakes();
          else {
            toggle.textContent = reviewed ? "Mark to revisit" : "Mark reviewed";
            details.firstChild.textContent = item.ref.course + " · " + (row?.question.exam || "Archived question") + (reviewed ? " · reviewed" : "");
          }
        });
        actions.append(button("Save review note", () => update({})), toggle, button("Remove mistake", () => {
          if (!confirm("Remove this question and note from the mistake notebook?")) return;
          if (!persist({ ...state, mistakes: state.mistakes.filter(other => archive.refKey(other.ref) !== archive.refKey(item.ref)) })) {
            feedback("Could not remove the mistake entry."); return;
          }
          renderMistakes();
        }));
        details.append(label, actions);
      });
      li.append(details);
      return li;
    }));
    if (!entries.length) list.append(el("li", "No mistakes in this view.", "cgpa-hint"));
  }

  function init() {
    if (!$("exam-tabs")) return;
    initialized = true;
    for (const node of document.querySelectorAll("[data-exam-tab]")) node.addEventListener("click", () => setPane(node.dataset.examTab));
    $("exam-mistake-filter").addEventListener("change", renderMistakes);
    $("exam-clear-picked").addEventListener("click", () => {
      picked.clear();
      updatePicked();
      archive.renderList();
      window.CtArchive?.renderList?.();
    });
    $("exam-save-set").addEventListener("submit", event => {
      event.preventDefault();
      const title = $("exam-set-name");
      if (state.sets.length >= LIMIT_SETS) { feedback("Remove a saved set before creating another."); return; }
      const saved = saveSet(title.value, [...picked.values()]);
      if (!saved) { feedback("Could not save the set. Check its name and selected questions."); return; }
      picked.clear();
      title.value = "";
      activeSet = saved.id;
      updatePicked();
      setPane("sets");
      feedback("Practice set saved.");
    });
    updatePicked();
    document.addEventListener("planner:backup-restored", () => setPane(pane));
  }

  window.ExamPrep = Object.freeze({
    bankControls, saveSet, saveMistake, remaining,
    getBackup: () => structuredClone(state),
    restoreBackup(raw) {
      if (!raw || !Array.isArray(raw.sets) || !Array.isArray(raw.mistakes)) return false;
      if (!persist(normalize(raw))) return false;
      if (initialized) { picked.clear(); updatePicked(); }
      return true;
    },
  });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
