(function () {
  "use strict";
  if (!window.PLANNER_WEB || !window.PlannerAccount) return;

  const $ = id => document.getElementById(id);
  const panel = $("course-books");
  const term = $("books-term");
  const chapters = $("books-chapters");
  const status = $("books-status");
  const terms = new Map();
  let access;

  function hide() {
    access?.abort();
    panel.hidden = true;
    terms.clear();
    for (const node of [term, chapters, status]) node.replaceChildren();
    document.dispatchEvent(new Event("planner:books-availability"));
  }

  async function open(book, button) {
    const { signal } = access;
    button.disabled = true;
    status.textContent = "Opening PDF…";
    try {
      const reply = await window.PlannerAccount.fetchBooks({ bookKey: book.key, signal });
      if (signal.aborted) return;
      if (!reply || reply.status === 401 || reply.status === 403) return hide();
      if (reply.status === 429) {
        status.textContent = "Book request limit reached. Try again later.";
        return;
      }
      if (!reply.ok) throw new Error("PDF unavailable");
      const data = await reply.arrayBuffer();
      if (!signal.aborted && button.isConnected && panel.closest(".view.active")) {
        await window.PlannerHandbookReader.open({
          title: book.title, fileName: book.key.split("/").pop(), data, allowDownload: false, signal,
        });
      }
      if (!signal.aborted && button.isConnected) status.textContent = "";
    } catch {
      if (!signal.aborted && button.isConnected) status.textContent = "Could not open this PDF. Try again.";
    } finally {
      button.disabled = false;
    }
  }

  function bookRow(book) {
    const row = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.className = "planner-button";
    button.textContent = book.title;
    button.addEventListener("click", () => open(book, button));
    row.append(button);
    return row;
  }

  // One closed folder per course; opening it shows that course's chapters.
  function chooseTerm() {
    status.textContent = "";
    chapters.replaceChildren(...[...terms.get(term.value)].map(([label, books]) => {
      const folder = document.createElement("details");
      folder.className = "books-folder";
      const summary = document.createElement("summary");
      const name = document.createElement("span");
      name.className = "books-folder-name";
      name.textContent = label;
      const count = document.createElement("span");
      count.className = "books-folder-count";
      count.textContent = books.length + (books.length === 1 ? " book" : " books");
      summary.append(name, count);
      const list = document.createElement("ul");
      list.className = "books-chapters";
      list.append(...books.map(bookRow));
      folder.append(summary, list);
      return folder;
    }));
  }

  async function refresh() {
    hide();
    access = new AbortController();
    const { signal } = access;
    let index;
    try {
      const reply = await window.PlannerAccount.fetchBooks({ signal });
      if (!reply?.ok) return;
      index = await reply.json();
    } catch { return; }
    if (signal.aborted || !Array.isArray(index) || !index.length) return;
    for (const book of index) {
      if (!terms.has(book.term)) terms.set(book.term, new Map());
      const courses = terms.get(book.term);
      if (!courses.has(book.course)) courses.set(book.course, []);
      courses.get(book.course).push(book);
    }
    term.replaceChildren(...[...terms.keys()].map(label => new Option(label)));
    chooseTerm();
    panel.hidden = false;
    document.dispatchEvent(new Event("planner:books-availability"));
  }

  term.addEventListener("change", chooseTerm);
  document.addEventListener("planner:account-session", refresh);
  window.CourseBooks = Object.freeze({
    available: () => !panel.hidden,
    focus() {
      if (!panel.hidden) panel.focus();
    },
  });
})();
