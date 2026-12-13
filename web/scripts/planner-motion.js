/* Tab-to-tab motion. A filled pill slides under the active tab, and the
   incoming page slides in from the side you're heading to (right for a tab
   further along, left for one before it). Study's sub-tabs do the same.
   The look lives in planner-refine.css (.nav-pill, html[data-nav-dir]).
   Nothing here changes data; with reduced motion the CSS turns it all off. */
(function () {
  "use strict";
  const root = document.documentElement;

  function setDir(list, from, to) {
    const a = list.indexOf(from), b = list.indexOf(to);
    if (a < 0 || b < 0 || a === b) return false;
    root.dataset.navDir = b > a ? "fwd" : "back";
    return true;
  }

  function initNav() {
    const nav = document.querySelector("nav");
    if (!nav) return;
    const pill = document.createElement("span");
    pill.className = "nav-pill";
    pill.setAttribute("aria-hidden", "true");
    nav.prepend(pill);
    root.classList.add("has-nav-pill");

    const tabs = () => [...nav.querySelectorAll("button[data-view]")];
    function move(instant) {
      const on = nav.querySelector("button[data-view].active");
      if (!on) { pill.style.opacity = "0"; return; }
      if (instant) pill.classList.add("no-anim");
      pill.style.opacity = "1";
      pill.style.width = on.offsetWidth + "px";
      pill.style.height = on.offsetHeight + "px";
      pill.style.transform = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
      if (instant) { void pill.offsetWidth; pill.classList.remove("no-anim"); }
    }

    // Capture runs before app.js swaps the .active class, so we still know where we came from.
    nav.addEventListener("click", e => {
      const btn = e.target.closest("button[data-view]");
      const was = nav.querySelector("button[data-view].active");
      if (btn && was && btn !== was) setDir(tabs(), was, btn);
    }, true);
    document.addEventListener("planner:view", () => requestAnimationFrame(() => move(false)));
    const syncGeometry = () => {
      root.style.setProperty("--nav-height", nav.offsetHeight + "px");
      move(true);
    };
    if (window.ResizeObserver) new ResizeObserver(syncGeometry).observe(nav);
    window.addEventListener("resize", syncGeometry);
    document.fonts?.ready?.then(syncGeometry);
    syncGeometry();
  }

  function initStudyTabs() {
    const bar = document.querySelector(".learn-tabs");
    if (!bar) return;
    bar.addEventListener("click", e => {
      const btn = e.target.closest("[data-study-tab]");
      const was = bar.querySelector("[data-study-tab].is-on, [data-study-tab][aria-selected=true]");
      if (btn && was && btn !== was) setDir([...bar.querySelectorAll("[data-study-tab]")], was, btn);
    }, true);
  }

  function start() { initNav(); initStudyTabs(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
