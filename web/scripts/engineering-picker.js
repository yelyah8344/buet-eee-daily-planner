(function () {
  "use strict";

  const storageKey = "planner:eng-tools";

  function groups(selectEl) {
    return Array.from(selectEl.querySelectorAll("optgroup"), group => ({
      label: group.label,
      tools: Array.from(group.querySelectorAll("option"), option => ({
        value: option.value,
        label: option.label
      }))
    }));
  }

  function filter(toolGroups, query) {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return toolGroups.map(group => ({
      label: group.label,
      tools: group.tools.filter(tool => {
        const text = (group.label + " " + tool.label).toLowerCase();
        return words.every(word => text.includes(word));
      })
    })).filter(group => group.tools.length);
  }

  function pushRecent(list, value, max = 6) {
    return [...new Set([value, ...list])].slice(0, max);
  }

  function init(select, view) {
    const toolGroups = groups(select);
    const tools = new Map(toolGroups.flatMap(group => group.tools.map(tool => [tool.value, tool])));
    let saved;
    try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
    let recent = Array.isArray(saved?.recent)
      ? [...new Set(saved.recent.filter(value => tools.has(value)))].slice(0, 6)
      : [];
    if (tools.has(saved?.last)) select.value = saved.last;

    const picker = document.createElement("div");
    picker.id = "engineering-picker";
    picker.innerHTML = `
      <div class="engineering-picker-bar">
        <strong class="engineering-current-tool"></strong>
        <button type="button" aria-controls="engineering-picker-list" aria-expanded="false">Change tool</button>
        <input type="search" aria-label="Search engineering tools" aria-controls="engineering-picker-list">
      </div>
      <div id="engineering-picker-list" hidden></div>`;
    const [current, change, search] = picker.firstElementChild.children;
    const list = picker.lastElementChild;
    search.placeholder = "Search " + tools.size + " tools…";
    const selectLabel = select.closest("label");
    selectLabel.before(picker);
    selectLabel.hidden = true;

    const collapsed = new Set();
    function chips(entries) {
      const row = document.createElement("div");
      row.className = "engineering-chips";
      for (const tool of entries) {
        const chip = document.createElement("button");
        chip.type = "button";
        chip.dataset.tool = tool.value;
        chip.textContent = tool.label;
        chip.setAttribute("aria-pressed", String(tool.value === select.value));
        row.append(chip);
      }
      return row;
    }

    function render() {
      const searching = Boolean(search.value.trim());
      const matches = filter(toolGroups, search.value);
      list.replaceChildren();
      if (!searching && recent.length) {
        const label = document.createElement("p");
        label.textContent = "Recent";
        list.append(label, chips(recent.map(value => tools.get(value))));
      }
      for (const group of matches) {
        const section = document.createElement("details");
        const heading = document.createElement("summary");
        heading.textContent = group.label;
        section.open = searching || !collapsed.has(group.label);
        section.append(heading, chips(group.tools));
        heading.addEventListener("click", () => {
          if (section.open) collapsed.add(group.label);
          else collapsed.delete(group.label);
        });
        list.append(section);
      }
      if (!matches.length) {
        const empty = document.createElement("p");
        empty.setAttribute("role", "status");
        empty.textContent = "No matching tools.";
        list.append(empty);
      }
    }

    function setExpanded(expanded) {
      list.hidden = !expanded;
      change.setAttribute("aria-expanded", String(expanded));
      if (expanded) render();
    }

    function sync() {
      current.textContent = tools.get(select.value)?.label || "";
      if (tools.has(select.value)) {
        recent = pushRecent(recent, select.value);
        try { localStorage.setItem(storageKey, JSON.stringify({ last: select.value, recent })); } catch {}
      }
      search.value = "";
      setExpanded(false);
    }

    change.addEventListener("click", () => {
      setExpanded(list.hidden);
      if (!list.hidden) search.focus();
    });
    search.addEventListener("focus", () => { if (list.hidden) setExpanded(true); });
    search.addEventListener("click", () => { if (list.hidden) setExpanded(true); });
    search.addEventListener("input", () => setExpanded(true));
    list.addEventListener("click", event => {
      const chip = event.target.closest("button[data-tool]");
      if (!chip) return;
      select.value = chip.dataset.tool;
      select.dispatchEvent(new Event("change", { bubbles: true }));
      change.focus();
    });
    picker.addEventListener("keydown", event => {
      if (event.key === "Escape" && !list.hidden) {
        event.preventDefault();
        setExpanded(false);
        change.focus();
        return;
      }
      const direction = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[event.key];
      if (!direction || list.hidden || event.target.closest("summary") || event.target === change) return;
      if (event.target === search && event.key !== "ArrowDown") return;
      const buttons = [...list.querySelectorAll(".engineering-chips > button")].filter(chip => chip.getClientRects().length);
      if (!buttons.length) return;
      const index = buttons.indexOf(event.target);
      event.preventDefault();
      buttons[(index + direction + buttons.length) % buttons.length].focus();
    });
    document.addEventListener("keydown", event => {
      if (event.defaultPrevented || event.key !== "/" || event.ctrlKey || event.metaKey || event.altKey
          || !view.classList.contains("active") || document.querySelector("dialog[open]")
          || event.target.closest?.("input, select, textarea, [contenteditable]")) return;
      event.preventDefault();
      setExpanded(true);
      search.focus();
    });
    return sync;
  }

  window.EngineeringPicker = { groups, filter, pushRecent, init };
})();
