/* Appearance: Light / Warm gray / Dark / System appearance. Loaded in <head> so the first paint
   already has the right theme. "system" follows the Windows app theme (WebView2
   reports it through prefers-color-scheme). The choice is a device preference
   kept in BSDStore key bsd_appearance_v1; it is not part of the JSON export. */
(function () {
  "use strict";

  const KEY = "bsd_appearance_v1";
  const MODES = ["system", "light", "warm", "dark"];
  const media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  const root = document.documentElement;

  // BSDStore loads later (end of body), so the first read comes from the boot
  // data the Rust shell injects, or the localStorage mirror in the browser preview.
  function earlyRead() {
    let value = null;
    try { value = window.__BSD_STORE_BOOT__?.data?.[KEY] ?? null; } catch { /* no boot data */ }
    try {
      const ls = window.localStorage;
      const lsRev = Number(ls.getItem("bsd_store_rev")) || 0;
      const bootRev = Number(window.__BSD_STORE_BOOT__?.rev) || 0;
      if (value == null || lsRev > bootRev) value = ls.getItem(KEY) ?? value;
    } catch { /* storage blocked */ }
    return value;
  }

  function clean(value) { return MODES.includes(value) ? value : "system"; }

  let mode = clean(earlyRead());

  function resolved(m = mode) {
    if (m === "system") return media && media.matches ? "dark" : "light";
    return m;
  }

  // Keep the native title bar in step with an explicit choice (Tauri v2).
  function syncTitleBar() {
    try {
      const win = window.__TAURI__?.window?.getCurrentWindow?.();
      if (win && win.setTheme) win.setTheme(mode === "system" ? null : mode === "warm" ? "dark" : mode).catch(() => {});
    } catch { /* browser preview */ }
  }

  function paint() {
    const theme = resolved();
    root.dataset.theme = theme === "light" ? "light" : "dark";
    root.dataset.themePalette = theme;
    root.dataset.themeMode = mode;
    root.style.colorScheme = root.dataset.theme;
  }

  function reduceMotion() {
    return Boolean(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // Cross-fade the whole window on a change, unless the user asked for less motion.
  function apply(animate) {
    const before = root.dataset.themePalette;
    if (animate && before && before !== resolved() && document.startViewTransition && !reduceMotion()) {
      document.startViewTransition(paint);
    } else {
      paint();
    }
    syncTitleBar();
    const picker = document.getElementById("theme-select");
    const active = document.querySelector(`[data-appearance="${mode}"]`);
    if (picker && active) {
      const label = "Appearance: " + active.getAttribute("aria-label");
      picker.setAttribute("aria-label", label);
      picker.title = label;
      document.getElementById("theme-current-icon")?.setAttribute("href", "#theme-icon-" + mode);
      for (const choice of document.querySelectorAll("#theme-options [data-appearance]")) {
        choice.setAttribute("aria-pressed", String(choice === active));
      }
    }
  }

  function set(next) {
    mode = clean(next);
    try { window.BSDStore?.setItem(KEY, mode); } catch { /* reported by BSDStore */ }
    apply(true);
    window.dispatchEvent(new CustomEvent("planner:appearance", { detail: { mode, theme: resolved() } }));
  }

  if (media) {
    const onSystem = () => { if (mode === "system") apply(true); };
    if (media.addEventListener) media.addEventListener("change", onSystem);
    else if (media.addListener) media.addListener(onSystem);
  }

  paint();

  document.addEventListener("DOMContentLoaded", () => {
    // BSDStore is authoritative once loaded (it may hold a newer value).
    try { mode = clean(window.BSDStore?.getItem(KEY) ?? mode); } catch { /* keep early value */ }
    apply(false);
    const options = document.getElementById("theme-options");
    options?.addEventListener("click", event => {
      const choice = event.target.closest("[data-appearance]");
      if (!choice) return;
      set(choice.dataset.appearance);
      options.hidePopover();
      document.getElementById("theme-select")?.focus();
    });
  });
  window.addEventListener("planner:backup-restored", () => {
    try { mode = clean(window.BSDStore?.getItem(KEY) ?? mode); } catch { /* ignore */ }
    apply(true);
  });

  window.Appearance = { get mode() { return mode; }, get theme() { return resolved(); }, set, resolved };
})();
