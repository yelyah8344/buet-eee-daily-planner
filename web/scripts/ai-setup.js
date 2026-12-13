(function () {
  "use strict";

  // Shared local-AI setup for the Assistant and Study tabs: finds Ollama, starts it when it is
  // installed but stopped, and downloads qwen3.5:9b with progress. Rust: assistant.rs ollama_*.
  // The website has no local AI (web/platform.js), so it counts as unavailable there.
  const invoke = window.PLANNER_WEB ? null : window.__TAURI__?.core?.invoke;
  const listen = window.__TAURI__?.event?.listen;
  const subscribers = new Set();
  let current = { phase: invoke ? "checking" : "unavailable", text: "", progress: null };
  let checking = null;
  let autoStarted = false;
  let pulling = false;

  const gb = bytes => (bytes / 1e9).toFixed(1) + " GB";

  function set(phase, text, progress = null) {
    current = { phase, text, progress };
    for (const fn of subscribers) fn(current);
  }

  // Phases: unavailable | checking | missing (no Ollama) | stopped | starting | nomodel |
  // pulling | ready | error.
  async function check() {
    if (!invoke) { set("unavailable", "Local AI needs the installed Windows planner."); return current; }
    if (pulling) return current;
    if (checking) return checking;
    checking = (async () => {
      set("checking", "Checking local AI…");
      try {
        let s = await invoke("ollama_state");
        if (!s.installed) { set("missing", "Install Ollama to use local AI (free, runs on this PC)."); return current; }
        if (!s.running && !autoStarted) {
          autoStarted = true;
          set("starting", "Starting Ollama…");
          await invoke("ollama_start");
          s = await invoke("ollama_state");
        }
        if (!s.running) { set("stopped", "Ollama is installed but not running."); return current; }
        if (!s.model) { set("nomodel", "Download the " + s.modelName + " model (about 6.6 GB, once)."); return current; }
        set("ready", "Qwen 3.5 9B · On this PC");
      } catch (error) {
        set("error", error?.message || String(error));
      } finally {
        checking = null;
      }
      return current;
    })();
    return checking;
  }

  async function start() {
    if (!invoke) return current;
    autoStarted = true;
    set("starting", "Starting Ollama…");
    try { await invoke("ollama_start"); }
    catch (error) { set("error", error?.message || String(error)); return current; }
    return check();
  }

  async function pull() {
    if (!invoke || pulling) return current;
    pulling = true;
    set("pulling", "Starting download…", 0);
    let unlisten = null;
    try {
      if (listen) {
        unlisten = await listen("ollama-pull", ({ payload }) => {
          const { status, completed, total } = payload || {};
          if (total && completed != null) {
            set("pulling", "Downloading model: " + gb(completed) + " of " + gb(total), Math.min(1, completed / total));
          } else if (status) {
            set("pulling", "Model download: " + status, current.progress);
          }
        });
      }
      await invoke("ollama_pull");
    } catch (error) {
      set("error", error?.message || String(error));
      return current;
    } finally {
      pulling = false;
      if (unlisten) unlisten();
    }
    return check();
  }

  async function openDownload() {
    try { await invoke("assistant_open_setup"); }
    catch (error) { set("error", error?.message || String(error)); }
  }

  // The button that moves setup forward from each phase, or null when nothing is needed.
  function action(phase) {
    return {
      missing: { label: "Get Ollama", run: openDownload },
      stopped: { label: "Start Ollama", run: start },
      nomodel: { label: "Download model", run: pull },
      error: { label: "Check again", run: () => { autoStarted = false; return check(); } },
    }[phase] || null;
  }

  // Renders a status line, an action button and a progress bar into `box`, kept in sync.
  function mount(box) {
    if (!box) return;
    const text = document.createElement("span");
    text.className = "ai-setup-text";
    text.setAttribute("role", "status");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "planner-button";
    const bar = document.createElement("progress");
    bar.max = 1;
    box.replaceChildren(text, btn, bar);
    const draw = s => {
      box.dataset.phase = s.phase;
      text.textContent = s.text;
      const next = action(s.phase);
      btn.hidden = !next;
      if (next) btn.textContent = next.label;
      bar.hidden = s.phase !== "pulling";
      if (s.progress == null) bar.removeAttribute("value"); else bar.value = s.progress;
    };
    btn.addEventListener("click", () => { const next = action(current.phase); if (next) void next.run(); });
    subscribers.add(draw);
    draw(current);
  }

  window.AISetup = {
    check, start, pull, mount,
    state: () => current,
    next: () => action(current.phase),
    ready: () => current.phase === "ready",
    subscribe: fn => { subscribers.add(fn); fn(current); return () => subscribers.delete(fn); },
  };
})();
