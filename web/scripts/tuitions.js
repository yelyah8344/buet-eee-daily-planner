(function () {
  "use strict";

  var STORAGE_KEY = "bsd_tuitions_v1";
  var tuitions = [];
  var calViews = {}; // per-tuition calendar view month map: id -> { year, month }

  function load() {
    try {
      var raw = BSDStore.getItem(STORAGE_KEY);
      if (raw) tuitions = JSON.parse(raw);
      if (!Array.isArray(tuitions)) tuitions = [];
    } catch (e) {
      tuitions = [];
    }
  }

  function save() {
    BSDStore.setItem(STORAGE_KEY, JSON.stringify(tuitions));
  }

  function todayStr() {
    var d = new Date();
    return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
  }

  function pad(n) {
    return n < 10 ? "0" + n : String(n);
  }

  function formatMoney(n) {
    if (n === 0) return "0";
    var parts = String(n).split(".");
    var intPart = parts[0];
    var decPart = parts.length > 1 ? "." + parts[1] : "";
    // Indian-style grouping for last 3 digits, then groups of 2
    if (intPart.length <= 3) return intPart + decPart;
    var last3 = intPart.slice(-3);
    var rest = intPart.slice(0, -3);
    var grouped = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",");
    return grouped + "," + last3 + decPart;
  }

  function setStatus(msg) {
    var el = document.getElementById("status");
    if (el) el.textContent = msg;
  }

  function genId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }

  // --- Form handling ---
  function handleFormSubmit(e) {
    e.preventDefault();
    var form = e.target;
    var nameVal = (form.elements.name.value || "").trim();
    var subjectVal = (form.elements.subject.value || "").trim();
    var amountVal = parseFloat(form.elements.amount.value);
    var cycleDaysVal = parseInt(form.elements.cycleDays.value, 10);

    if (!nameVal) {
      setStatus("Please enter a tuition name.");
      return;
    }
    if (isNaN(amountVal) || amountVal < 0) {
      setStatus("Please enter a valid non-negative amount.");
      return;
    }
    if (isNaN(cycleDaysVal) || cycleDaysVal < 1 || !Number.isInteger(cycleDaysVal)) {
      setStatus("Please enter a valid positive integer for cycle days.");
      return;
    }

    var t = {
      id: genId(),
      name: nameVal,
      subject: subjectVal,
      amount: amountVal,
      cycleDays: cycleDaysVal,
      currentDates: [],
      paidDates: [],
      history: []
    };
    tuitions.push(t);
    save();
    renderTuitions();
    renderOverview();
    form.reset();
    if (form.elements.cycleDays) form.elements.cycleDays.value = "12";
    setStatus("Tuition \"" + t.name + "\" added.");
  }

  // --- Edit tuition ---
  function editTuition(id) {
    var t = tuitions.find(function (x) { return x.id === id; });
    if (!t) return;

    var newName = prompt("Tuition name:", t.name);
    if (newName === null) return;
    newName = newName.trim();
    if (!newName) { setStatus("Name cannot be empty."); return; }

    var newAmountStr = prompt("Amount (৳):", String(t.amount));
    if (newAmountStr === null) return;
    var newAmount = parseFloat(newAmountStr);
    if (isNaN(newAmount) || newAmount < 0) { setStatus("Invalid amount."); return; }

    var newCycleStr = prompt("Cycle days:", String(t.cycleDays));
    if (newCycleStr === null) return;
    var newCycle = parseInt(newCycleStr, 10);
    if (isNaN(newCycle) || newCycle < 1 || !Number.isInteger(newCycle)) { setStatus("Invalid cycle days."); return; }

    t.name = newName;
    t.amount = newAmount;
    t.cycleDays = newCycle;
    save();
    renderTuitions();
    renderOverview();
    setStatus("Tuition \"" + t.name + "\" updated.");
  }

  // --- Remove tuition ---
  function removeTuition(id) {
    var t = tuitions.find(function (x) { return x.id === id; });
    if (!t) return;
    if (!confirm("Remove tuition \"" + t.name + "\"? This cannot be undone.")) return;
    tuitions = tuitions.filter(function (x) { return x.id !== id; });
    delete calViews[id];
    save();
    renderTuitions();
    renderOverview();
    setStatus("Tuition \"" + t.name + "\" removed.");
  }

  // --- Mark paid / settle cycle ---
  // Settles one cycle: the earliest cycleDays marked dates are paid, and any
  // days marked past the cycle (paid late) carry over into the next cycle.
  function settleCycle(t, paidAt) {
    var dates = t.currentDates.slice().sort();
    var size = t.cycleDays > 0 ? t.cycleDays : dates.length;
    var settled = dates.slice(0, size);
    var carried = dates.slice(size);

    t.history.push({
      id: genId(),
      paidAt: paidAt,
      amount: t.amount,
      days: settled.length,
      dates: settled
    });

    // Merge settled dates into paidDates (deduplicated)
    var paidSet = {};
    t.paidDates.forEach(function (d) { paidSet[d] = true; });
    settled.forEach(function (d) { paidSet[d] = true; });
    t.paidDates = Object.keys(paidSet).sort();

    t.currentDates = carried;
    return carried.length;
  }

  function markPaid(id) {
    var t = tuitions.find(function (x) { return x.id === id; });
    if (!t || t.currentDates.length === 0) return;

    var days = Math.min(t.currentDates.length, t.cycleDays > 0 ? t.cycleDays : t.currentDates.length);
    var extra = t.currentDates.length - days;
    var msg = "Record payment of ৳" + formatMoney(t.amount) + " for " + days + " days and start a new cycle?";
    if (extra > 0) msg += "\n\nThe " + extra + " extra day" + (extra === 1 ? "" : "s") + " will count toward the next cycle.";
    if (!confirm(msg)) return;

    var carried = settleCycle(t, todayStr());
    save();
    renderTuitions();
    renderOverview();
    setStatus("Payment recorded for \"" + t.name + "\". New cycle started" +
      (carried > 0 ? " with " + carried + " / " + t.cycleDays + " days already done." : "."));
  }

  // --- Calendar helpers ---
  function getCalView(id) {
    if (!calViews[id]) {
      var now = new Date();
      calViews[id] = { year: now.getFullYear(), month: now.getMonth() };
    }
    return calViews[id];
  }

  function setCalView(id, year, month) {
    calViews[id] = { year: year, month: month };
  }

  function daysInMonth(year, month) {
    return new Date(year, month + 1, 0).getDate();
  }

  function firstDayOfWeek(year, month) {
    return new Date(year, month, 1).getDay();
  }

  function dateStr(year, month, day) {
    return year + "-" + pad(month + 1) + "-" + pad(day);
  }

  var MONTH_NAMES = ["January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"];
  var DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

  // --- Render a single tuition card ---
  function renderCard(t) {
    var card = document.createElement("div");
    card.className = "tuition-card";
    card.setAttribute("data-id", t.id);

    // Header
    var header = document.createElement("div");
    header.className = "tuition-header";

    var titleSpan = document.createElement("span");
    titleSpan.className = "tuition-title";
    titleSpan.textContent = t.name;
    if (t.subject) {
      var subjSpan = document.createElement("span");
      subjSpan.className = "tuition-subject";
      subjSpan.textContent = " (" + t.subject + ")";
      titleSpan.appendChild(subjSpan);
    }
    header.appendChild(titleSpan);

    var btnGroup = document.createElement("span");
    btnGroup.className = "tuition-header-actions";

    var editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "btn btn-sm tuition-edit-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", function () { editTuition(t.id); });
    btnGroup.appendChild(editBtn);

    var removeBtn = document.createElement("button");
    removeBtn.type = "button";
    removeBtn.className = "btn btn-sm btn-danger tuition-remove-btn";
    removeBtn.textContent = "Remove";
    removeBtn.addEventListener("click", function () { removeTuition(t.id); });
    btnGroup.appendChild(removeBtn);

    header.appendChild(btnGroup);
    card.appendChild(header);

    // Cycle status bar
    var statusBar = document.createElement("div");
    statusBar.className = "tuition-cycle-status";

    var progressText = document.createElement("span");
    progressText.textContent = t.currentDates.length + " / " + t.cycleDays + " days \u2014 ৳" + formatMoney(t.amount) + " per cycle";
    statusBar.appendChild(progressText);

    var progressBar = document.createElement("div");
    progressBar.className = "tuition-progress";
    var progressFill = document.createElement("div");
    progressFill.className = "tuition-progress-fill";
    var pct = t.cycleDays > 0 ? Math.min(100, (t.currentDates.length / t.cycleDays) * 100) : 0;
    progressFill.style.width = pct + "%";
    progressBar.appendChild(progressFill);
    statusBar.appendChild(progressBar);

    if (t.currentDates.length >= t.cycleDays) {
      var dueBadge = document.createElement("span");
      dueBadge.className = "tuition-due-badge";
      dueBadge.textContent = "Payment Due! Cycle complete";
      statusBar.appendChild(dueBadge);

      var payBtnDue = document.createElement("button");
      payBtnDue.type = "button";
      payBtnDue.className = "btn btn-primary tuition-pay-btn is-due";
      payBtnDue.textContent = "Mark Paid & Start Next Cycle";
      payBtnDue.addEventListener("click", function () { markPaid(t.id); });
      statusBar.appendChild(payBtnDue);
    } else if (t.currentDates.length > 0) {
      var daysLeft = document.createElement("span");
      daysLeft.className = "tuition-days-left";
      daysLeft.textContent = (t.cycleDays - t.currentDates.length) + " days left";
      statusBar.appendChild(daysLeft);

      var settleBtn = document.createElement("button");
      settleBtn.type = "button";
      settleBtn.className = "btn btn-sm tuition-pay-btn";
      settleBtn.textContent = "Settle Cycle";
      settleBtn.addEventListener("click", function () { markPaid(t.id); });
      statusBar.appendChild(settleBtn);
    }

    card.appendChild(statusBar);

    // Calendar
    var calContainer = document.createElement("div");
    calContainer.className = "tuition-calendar";
    renderCalendar(calContainer, t);
    card.appendChild(calContainer);

    // Payment History (collapsible)
    var details = document.createElement("details");
    details.className = "tuition-history";

    var summary = document.createElement("summary");
    var totalPaid = 0;
    t.history.forEach(function (h) { totalPaid += h.amount; });
    summary.textContent = "Payment History (" + t.history.length + " cycles, total paid ৳" + formatMoney(totalPaid) + ")";
    details.appendChild(summary);

    if (t.history.length > 0) {
      var histList = document.createElement("ul");
      histList.className = "tuition-history-list";
      // Newest first
      for (var i = t.history.length - 1; i >= 0; i--) {
        var h = t.history[i];
        var li = document.createElement("li");
        li.textContent = h.paidAt + " \u2014 " + h.days + " days, ৳" + formatMoney(h.amount);
        histList.appendChild(li);
      }
      details.appendChild(histList);
    }

    card.appendChild(details);
    return card;
  }

  // --- Render calendar for a tuition ---
  function renderCalendar(container, t) {
    while (container.firstChild) container.removeChild(container.firstChild);

    var view = getCalView(t.id);
    var year = view.year;
    var month = view.month;

    // Controls
    var controls = document.createElement("div");
    controls.className = "cal-controls";

    var prevBtn = document.createElement("button");
    prevBtn.type = "button";
    prevBtn.className = "btn btn-sm cal-prev";
    prevBtn.textContent = "\u2039 Prev";
    prevBtn.addEventListener("click", function () {
      month--;
      if (month < 0) { month = 11; year--; }
      setCalView(t.id, year, month);
      renderTuitions();
    });
    controls.appendChild(prevBtn);

    var label = document.createElement("span");
    label.className = "cal-label";
    label.textContent = MONTH_NAMES[month] + " " + year;
    controls.appendChild(label);

    var nextBtn = document.createElement("button");
    nextBtn.type = "button";
    nextBtn.className = "btn btn-sm cal-next";
    nextBtn.textContent = "Next \u203A";
    nextBtn.addEventListener("click", function () {
      month++;
      if (month > 11) { month = 0; year++; }
      setCalView(t.id, year, month);
      renderTuitions();
    });
    controls.appendChild(nextBtn);

    var todayBtn = document.createElement("button");
    todayBtn.type = "button";
    todayBtn.className = "btn btn-sm cal-today";
    todayBtn.textContent = "Today";
    todayBtn.addEventListener("click", function () {
      var now = new Date();
      setCalView(t.id, now.getFullYear(), now.getMonth());
      renderTuitions();
    });
    controls.appendChild(todayBtn);

    container.appendChild(controls);

    // Calendar grid
    var grid = document.createElement("div");
    grid.className = "cal-grid";

    // Day-of-week headers
    for (var d = 0; d < 7; d++) {
      var hdr = document.createElement("span");
      hdr.className = "cal-header-cell";
      hdr.textContent = DAY_LABELS[d];
      grid.appendChild(hdr);
    }

    var totalDays = daysInMonth(year, month);
    var startDay = firstDayOfWeek(year, month);
    var today = todayStr();

    // Build lookup sets for performance
    var currentSet = {};
    t.currentDates.forEach(function (ds) { currentSet[ds] = true; });
    var paidSet = {};
    t.paidDates.forEach(function (ds) { paidSet[ds] = true; });

    // Empty leading cells
    for (var e = 0; e < startDay; e++) {
      var emptyCell = document.createElement("span");
      emptyCell.className = "cal-empty";
      grid.appendChild(emptyCell);
    }

    // Day buttons
    for (var day = 1; day <= totalDays; day++) {
      var ds = dateStr(year, month, day);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cal-day";
      btn.textContent = String(day);

      if (currentSet[ds]) btn.classList.add("is-attended");
      if (paidSet[ds]) btn.classList.add("is-paid");
      if (ds === today) btn.classList.add("is-today");

      // Closure for day click
      (function (dateStrVal, tuitionId) {
        btn.addEventListener("click", function () {
          var tui = tuitions.find(function (x) { return x.id === tuitionId; });
          if (!tui) return;

          // Check if already paid
          if (tui.paidDates.indexOf(dateStrVal) !== -1) {
            setStatus("Date already settled in a paid cycle.");
            return;
          }

          var idx = tui.currentDates.indexOf(dateStrVal);
          if (idx !== -1) {
            tui.currentDates.splice(idx, 1);
          } else {
            tui.currentDates.push(dateStrVal);
            tui.currentDates.sort();
          }

          save();
          renderTuitions();
          renderOverview();

          if (tui.currentDates.length >= tui.cycleDays) {
            setStatus("Payment due for " + tui.name + " (" + tui.cycleDays + " days reached)!");
          } else {
            setStatus(tui.currentDates.length + " / " + tui.cycleDays + " days marked for " + tui.name + ".");
          }
        });
      })(ds, t.id);

      grid.appendChild(btn);
    }

    container.appendChild(grid);
  }

  // --- Render all tuitions ---
  function renderTuitions() {
    var list = document.getElementById("tuition-list");
    if (!list) return;
    while (list.firstChild) list.removeChild(list.firstChild);

    if (tuitions.length === 0) {
      var emptyMsg = document.createElement("p");
      emptyMsg.className = "empty-msg";
      emptyMsg.textContent = "No tuitions added yet.";
      list.appendChild(emptyMsg);
      return;
    }

    tuitions.forEach(function (t) {
      list.appendChild(renderCard(t));
    });
  }

  // --- Render overview ---
  function renderOverview() {
    var ul = document.getElementById("ov-tuitions");
    if (!ul) return;
    while (ul.firstChild) ul.removeChild(ul.firstChild);

    if (tuitions.length === 0) {
      var li = document.createElement("li");
      li.textContent = "No tuitions added yet.";
      ul.appendChild(li);
      return;
    }

    tuitions.forEach(function (t) {
      var li = document.createElement("li");
      li.className = "ov-tuition-item";
      li.textContent = t.name + " \u2014 " + t.currentDates.length + "/" + t.cycleDays + " days (\u09F3" + formatMoney(t.amount) + ")";

      if (t.currentDates.length >= t.cycleDays) {
        var badge = document.createElement("span");
        badge.className = "badge badge-exam";
        badge.textContent = "Payment Due";
        li.appendChild(document.createTextNode(" "));
        li.appendChild(badge);
      }

      ul.appendChild(li);
    });
  }

  // --- Public API ---
  window.TUITIONS = {
    getAll: function () { return tuitions; },
    setAll: function (arr) {
      if (Array.isArray(arr)) {
        tuitions = arr;
        save();
        renderTuitions();
        renderOverview();
      }
    },
    renderOverview: renderOverview,
    settleCycle: settleCycle
  };

  // --- Init ---
  function init() {
    load();

    var form = document.getElementById("tuition-form");
    if (form) {
      form.addEventListener("submit", handleFormSubmit);
    }

    renderTuitions();
    renderOverview();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
