/* One-time, user-authorized import from the browser to the primary Google Calendar. */
(function () {
  "use strict";
  const scope = "https://www.googleapis.com/auth/calendar.events.owned";
  const api = "https://www.googleapis.com/calendar/v3/calendars/primary/events?sendUpdates=none";

  async function eventId(uid) {
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(uid));
    return "buet" + Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  }

  async function importEvents(events, token, onProgress) {
    const result = { added: 0, existing: 0, failed: 0, stopped: "" };
    for (const { uid, ...event } of events) {
      let response;
      try {
        response = await fetch(api, {
          method: "POST",
          headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
          body: JSON.stringify({ ...event, id: await eventId(uid) }),
          credentials: "omit",
        });
      } catch {
        result.stopped = "Connection interrupted";
        break;
      }
      if (response.ok) result.added++;
      else if (response.status === 409) result.existing++;
      else if (response.status === 401 || response.status === 403) {
        result.stopped = "Google Calendar access was refused or expired";
        break;
      } else if (response.status === 429 || response.status >= 500) {
        result.stopped = "Google Calendar is temporarily unavailable";
        break;
      } else result.failed++;
      onProgress?.(result.added + result.existing + result.failed);
    }
    return result;
  }

  function loadGoogleIdentity() {
    if (window.google?.accounts?.oauth2) return Promise.resolve(window.google.accounts.oauth2);
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "https://accounts.google.com/gsi/client";
      script.onload = () => window.google?.accounts?.oauth2
        ? resolve(window.google.accounts.oauth2)
        : reject(new Error("Google sign-in did not load."));
      script.onerror = () => reject(new Error("Google sign-in did not load."));
      document.head.append(script);
    });
  }

  async function init() {
    if (!window.PLANNER_WEB) return;
    const card = document.getElementById("cal-google-card");
    const button = document.getElementById("cal-google-import");
    const status = document.getElementById("cal-google-status");
    if (!card || !button || !status) return;
    card.hidden = false;
    status.textContent = "Checking Google Calendar setup…";

    let clientId;
    try {
      const response = await fetch("/api/config", { cache: "no-store" });
      if (!response.ok) throw new Error();
      ({ googleCalendarClientId: clientId } = await response.json());
    } catch {
      status.textContent = "Could not check Google Calendar setup. Refresh to try again.";
      return;
    }
    if (!clientId) {
      status.textContent = "Direct import is waiting for Google Calendar setup.";
      return;
    }

    let oauth;
    try { oauth = await loadGoogleIdentity(); }
    catch (error) { status.textContent = error.message; return; }
    status.textContent = "";
    button.disabled = false;
    button.addEventListener("click", () => {
      const finish = message => {
        status.textContent = message;
        button.disabled = false;
      };

      try {
        const events = window.CalendarSync.googleEventsForActiveTerm();
        if (!events.length) {
          finish("There are no classes or dated events to add for this semester.");
          return;
        }
        button.disabled = true;
        status.textContent = "Choose your Google account and allow Calendar access.";
        oauth.initTokenClient({
          client_id: clientId,
          scope,
          include_granted_scopes: false,
          error_callback: () => finish("Google sign-in was closed or blocked. Try again."),
          callback: async reply => {
            if (!reply?.access_token || !oauth.hasGrantedAllScopes(reply, scope)) {
              finish("Google Calendar permission is required to add events.");
              return;
            }
            status.textContent = "Adding " + events.length + " calendar entries…";
            const result = await importEvents(events, reply.access_token, count => {
              status.textContent = "Processed " + count + " of " + events.length + " calendar entries…";
            });
            let message = "Added " + result.added + ". Already in Google Calendar: " + result.existing + ".";
            if (result.failed) message += " Could not add " + result.failed + ".";
            if (result.stopped) message += " " + result.stopped + ". Try again to finish.";
            finish(message);
          },
        }).requestAccessToken({ prompt: "select_account" });
      } catch (error) { finish(error.message); }
    });
  }

  window.GoogleCalendarImport = Object.freeze({ importEvents });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else void init();
})();
