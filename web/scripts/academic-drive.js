(function () {
  "use strict";
  const account = window.PlannerAccount;
  const card = document.getElementById("course-drive");
  const list = document.getElementById("course-drive-folders");
  const status = document.getElementById("course-drive-status");
  const desktop = !window.PLANNER_WEB && window.__TAURI__?.core?.invoke;
  if (!account || !card || !list || !status) return;

  let pending;
  async function refresh() {
    pending?.abort();
    const request = new AbortController();
    pending = request;
    card.hidden = true;
    list.replaceChildren();
    status.textContent = "";
    try {
      const data = await account.fetchDriveFolders({ signal: request.signal });
      if (request.signal.aborted || !Array.isArray(data?.folders)) return;
      for (const folder of data.folders) {
        if (typeof folder?.id !== "string" || !/^[\w-]{1,128}$/.test(folder.id)) continue;
        const item = document.createElement("li");
        const link = document.createElement("a");
        link.textContent = folder.term;
        link.href = "https://drive.google.com/drive/folders/" + folder.id;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        if (desktop) link.addEventListener("click", async event => {
          event.preventDefault();
          try {
            await desktop("learn_open_link", { link: "drive-folder:" + folder.id });
          } catch {
            if (!request.signal.aborted) status.textContent = "Windows could not open Google Drive.";
          }
        });
        item.append(link);
        list.append(item);
      }
      card.hidden = !list.childElementCount;
    } catch {
      // Keep the card hidden if the session cannot be verified.
    }
  }

  document.addEventListener("planner:account-session", refresh);
  document.addEventListener("planner:view", event => {
    if (event.detail === "academics") refresh();
  });
  refresh();
})();
