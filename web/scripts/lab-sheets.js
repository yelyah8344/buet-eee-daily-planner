(function () {
  "use strict";

  const LAST = "planner:lab-sheets:last";
  const $ = id => document.getElementById(id);

  function groupIndex(entries) {
    const terms = new Map();
    if (!Array.isArray(entries)) return terms;
    for (const sheet of entries) {
      const term = /^L-([1-4]) T-([12])$/.exec(sheet?.term);
      if (!term || typeof sheet.course !== "string" || !/^[A-Z]{2,5} \d{3}$/.test(sheet.course) ||
        !["", "Hardware", "Software"].includes(sheet.group) || typeof sheet.title !== "string" || !sheet.title.trim() ||
        typeof sheet.file !== "string" || !Number.isSafeInteger(sheet.bytes) || sheet.bytes <= 0) continue;
      const prefix = `lab-sheets/L${term[1]}-T${term[2]}/${sheet.course}/`;
      const asset = sheet.file.replace(/^handbooks\//, "");
      if (!asset.startsWith(prefix) || !/^[a-z0-9-]+\.pdf$/.test(asset.slice(prefix.length))) continue;
      if (!terms.has(sheet.term)) terms.set(sheet.term, new Map());
      const courses = terms.get(sheet.term);
      if (!courses.has(sheet.course)) courses.set(sheet.course, new Map());
      const groups = courses.get(sheet.course);
      if (!groups.has(sheet.group)) groups.set(sheet.group, []);
      groups.get(sheet.group).push(sheet);
    }
    return terms;
  }

  function resolveSelection(index, last = {}) {
    const terms = [...index.keys()];
    const term = index.has(last.term) ? last.term : terms[0];
    const termCourses = index.get(term);
    const courses = termCourses ? [...termCourses.keys()] : [];
    const course = termCourses?.has(last.course) ? last.course : courses[0];
    const groups = termCourses?.get(course) ?? new Map();
    const sheets = [...groups.values()].flat();
    const savedFile = typeof last.file === "string" ? last.file.replace(/^handbooks\//, "") : "";
    const sheet = sheets.find(entry => entry.file.replace(/^handbooks\//, "") === savedFile) ?? sheets[0];
    return { terms, term, courses, course, groups, sheet };
  }

  let loading, account;

  function load() {
    if (!loading) {
      account ??= new AbortController();
      const { signal } = account;
      loading = loadCard(signal).then(card => {
        if (!card && !signal.aborted) loading = null;
        return card;
      });
    }
    return loading;
  }

  async function loadCard(signal) {
    const card = $("lab-sheets");
    if (!card) return null;
    let index;
    try {
      index = groupIndex(await window.PlannerAccount?.fetchLabSheets({ signal }));
    } catch {
      return null;
    }
    if (!index.size || signal.aborted) return null;

    const term = $("lab-sheets-term");
    const course = $("lab-sheets-course");
    const experiment = $("lab-sheets-experiment");
    const open = $("lab-sheets-open");
    const download = $("lab-sheets-download");
    const status = $("lab-sheets-status");
    let selection;

    function render(last) {
      selection = resolveSelection(index, last);
      term.replaceChildren(...selection.terms.map(label => new Option(label)));
      term.value = selection.term;
      course.replaceChildren(...selection.courses.map(label => new Option(label)));
      course.value = selection.course;
      experiment.replaceChildren();
      for (const [group, sheets] of selection.groups) {
        const options = sheets.map(sheet => new Option(sheet.title, sheet.file));
        if (group) {
          const optgroup = document.createElement("optgroup");
          optgroup.label = group;
          optgroup.append(...options);
          experiment.append(optgroup);
        } else {
          experiment.append(...options);
        }
      }
      const file = selection.sheet.file;
      experiment.value = file;
      status.textContent = "";
      try {
        localStorage.setItem(LAST, JSON.stringify({ term: term.value, course: course.value, file }));
      } catch {
        // The picker still works when local storage is unavailable.
      }
    }

    term.onchange = () => render({ term: term.value });
    course.onchange = () => render({ term: term.value, course: course.value });
    experiment.onchange = () => render({ term: term.value, course: course.value, file: experiment.value });
    async function readSheet(save) {
      const sheet = selection.sheet;
      open.disabled = download.disabled = true;
      status.textContent = save ? "Downloading PDF…" : "Opening PDF…";
      try {
        const data = await window.PlannerAccount.fetchLabSheets({ file: "handbooks/" + sheet.file.replace(/^handbooks\//, ""), signal });
        if (signal.aborted) return;
        if (!data) throw new Error("PDF unavailable");
        if (selection.sheet !== sheet || !card.closest(".view.active")) return;
        const fileName = "buet-lab-sheet-" + sheet.file.split("/").pop();
        if (save) {
          const url = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
          const release = () => URL.revokeObjectURL(url);
          signal.addEventListener("abort", release, { once: true });
          setTimeout(() => { release(); signal.removeEventListener("abort", release); }, 30000);
          const link = document.createElement("a");
          link.href = url;
          link.download = fileName;
          link.click();
        } else {
          await window.PlannerHandbookReader.open({
            title: sheet.course + " · " + sheet.title,
            fileName,
            data,
            signal,
          });
        }
        if (!signal.aborted) status.textContent = "";
      } catch {
        if (!signal.aborted && selection.sheet === sheet) status.textContent = "Could not load this lab sheet. Check your connection and BUET EEE sign-in.";
      } finally {
        if (!signal.aborted) open.disabled = download.disabled = false;
      }
    }
    open.onclick = () => void readSheet(false);
    download.onclick = () => void readSheet(true);
    open.disabled = download.disabled = false;

    let last;
    try {
      last = JSON.parse(localStorage.getItem(LAST));
    } catch {
      // An unreadable saved selection falls back to the first sheet.
    }
    render(last || {});
    card.hidden = false;
    return card;
  }

  async function focus() {
    const card = await load();
    if (card?.closest(".view.active")) card.focus();
  }

  document.addEventListener("planner:view", event => {
    if (event.detail === "laboratory") load();
  });
  document.addEventListener("planner:account-session", () => {
    account?.abort();
    account = loading = null;
    const card = $("lab-sheets");
    if (!card) return;
    card.hidden = true;
    if (card.closest(".view.active")) void load();
  });
  window.LabSheets = Object.freeze({ groupIndex, resolveSelection, focus });
})();
