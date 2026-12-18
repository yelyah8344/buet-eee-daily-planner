/* Sign in with a BUET EEE email and keep the planner synced, end-to-end
   encrypted on the website and the Windows app.

   - Sign-in: an 8-digit code mailed to <id>@eee.buet.ac.bd (server/planner-accounts).
     If the server turns on Cloudflare Turnstile (GET /api/config gives a site key), the
     website shows the "I'm human" check before Send code. The Windows app can't show it,
     so it opens the website (#send-code) to send the code and takes the code back here.
   - Encryption: the student's sync passphrase -> PBKDF2-SHA256 (600k rounds, random salt)
     -> AES-GCM-256 key, made here and stored only as a non-extractable CryptoKey in this
     browser. The planner data is gzipped and encrypted before it leaves the page; the
     server stores ciphertext it cannot read. A forgotten passphrase cannot be recovered.
   - Never synced: tutor API keys and handbook PDFs (IndexedDB, not planner data), and the
     per-device keys in SKIP below.
   - Sync is whole-planner with a revision number. If this browser and another device both
     changed since the last sync, nothing is overwritten until the student picks a copy. */
(function () {
  "use strict";
  const desktop = !window.PLANNER_WEB && window.__TAURI__?.core?.invoke;
  if ((!window.PLANNER_WEB && !desktop) || !window.BSDStore?.snapshot) return;

  const API = "/api";
  const ITERATIONS = 600000;
  const MIN_PASSPHRASE = 10;
  const SKIP = new Set(["bsd_store_rev", "bsd_planner_reminders_sent_v1"]);
  // Keys that don't count as "this browser has planner data" on first sign-in.
  const TRIVIAL = new Set(["bsd_welcome_seen_v1", "bsd_appearance_v1", "bsd_active_sem_v1"]);
  const DEBOUNCE_MS = 5000;
  const POLL_MS = 5 * 60 * 1000;

  // ── tiny IndexedDB key-value store, separate from platform.js's ──
  let dbp = null;
  function idb(mode, fn) {
    if (!dbp) dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open("buet-planner-sync", 1);
      req.onupgradeneeded = () => req.result.createObjectStore("kv");
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(new Error("This browser blocked storage for sync."));
    });
    return dbp.then(d => new Promise((resolve, reject) => {
      const tx = d.transaction("kv", mode);
      const req = fn(tx.objectStore("kv"));
      tx.oncomplete = () => resolve(req?.result);
      tx.onerror = () => reject(tx.error);
    }));
  }
  const get = k => idb("readonly", s => s.get(k));
  const put = (k, v) => idb("readwrite", s => s.put(v, k));
  const del = k => idb("readwrite", s => s.delete(k));

  // ── bytes ──
  const enc = new TextEncoder(), dec = new TextDecoder();
  const b64 = bytes => { let s = ""; const u = new Uint8Array(bytes); for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); };
  const unb64 = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));
  async function pipe(bytes, stream) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer()); }
  const hex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, "0")).join("");

  // ── crypto ──
  async function deriveKey(passphrase, saltB64, kdf) {
    if (kdf.name !== "PBKDF2" || kdf.hash !== "SHA-256" || kdf.iterations < 300000) throw new Error("The synced data uses key settings this page doesn't trust.");
    const base = await crypto.subtle.importKey("raw", enc.encode(passphrase.normalize("NFC")), "PBKDF2", false, ["deriveKey"]);
    return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: unb64(saltB64), iterations: kdf.iterations },
      base, { name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  }
  const aad = email => enc.encode("buet-planner-vault-v1|" + email);
  async function seal(key, email, data) {
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const packed = await pipe(enc.encode(JSON.stringify({ v: 1, at: Date.now(), data })), new CompressionStream("gzip"));
    const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: aad(email) }, key, packed);
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function open(key, email, vault) {
    let plain;
    try { plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: unb64(vault.iv), additionalData: aad(email) }, key, unb64(vault.ct)); }
    catch { throw Object.assign(new Error("Wrong passphrase."), { wrongKey: true }); }
    const body = JSON.parse(dec.decode(await pipe(plain, new DecompressionStream("gzip"))));
    if (!body || body.v !== 1 || typeof body.data !== "object") throw new Error("Synced data is in a format this app can't read.");
    return body.data;
  }

  // ── planner data ──
  function portableStudy(value, localValue) {
    try {
      const data = JSON.parse(value);
      if (!data || typeof data !== "object" || Array.isArray(data)) return value;
      delete data.root;
      delete data.roots;
      if (localValue) {
        const local = JSON.parse(localValue);
        if (typeof local?.root === "string" && local.root) data.root = local.root;
        if (local?.roots && Object.keys(local.roots).length) data.roots = local.roots;
      }
      return JSON.stringify(data);
    } catch { return value; }
  }
  function filtered(data) {
    const result = {};
    for (const k of Object.keys(data).sort()) {
      if (k.startsWith("bsd_") && !SKIP.has(k) && typeof data[k] === "string") {
        result[k] = k === "bsd_study_v1" ? portableStudy(data[k]) : data[k];
      }
    }
    return result;
  }
  const snapshot = () => filtered(BSDStore.snapshot());
  const hashOf = async snap => hex(await crypto.subtle.digest("SHA-256", enc.encode(JSON.stringify(snap))));
  const hasRealData = snap => Object.keys(snap).some(k => !TRIVIAL.has(k) && !/_migrated_v1$/.test(k));

  async function applyAndReload(data, expected, vault) {
    if (JSON.stringify(snapshot()) !== JSON.stringify(expected)) {
      conflict = { remoteRev: vault.rev, updatedAt: vault.updatedAt, firstTime: acct.rev === undefined };
      setMessage("");
      return;
    }
    applying = true;
    try {
      const portable = filtered(data);
      const localStudy = BSDStore.getItem("bsd_study_v1");
      const next = { ...portable };
      if (localStudy || next.bsd_study_v1) next.bsd_study_v1 = portableStudy(next.bsd_study_v1 || "{}", localStudy);
      await BSDStore.replaceSnapshot(next, SKIP);
      acct.rev = vault.rev;
      acct.hash = await hashOf(portable);
      acct.syncedAt = Date.now();
      await save();
      location.reload();
    } catch (err) { applying = false; throw err; }
  }

  // ── server ──
  async function api(method, path, body, token) {
    const headers = { accept: "application/json" };
    if (body !== undefined) headers["content-type"] = "application/json";
    if (token) headers.authorization = "Bearer " + token;
    let status, data;
    try {
      if (desktop) ({ status, data } = await desktop("planner_account_request", { method, path, body, token }));
      else {
        const res = await fetch(API + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), credentials: "omit", cache: "no-store" });
        status = res.status;
        data = await res.json().catch(() => ({}));
      }
    } catch { throw Object.assign(new Error("Could not reach account sync. Check your connection and try again."), { offline: true }); }
    if (status === 401 && token) { await forget(); render(); }
    if (status < 200 || status >= 300) throw Object.assign(new Error(data?.error || "Server error (" + status + ")."), { status, data });
    return data;
  }

  // ── state ──
  // acct: { email, token, salt, kdf, rev, hash, syncedAt }  (rev/hash = last synced point on this browser)
  let acct = null, key = null, pendingEmail = "", conflict = null, busy = false, message = "", applying = false, timer = 0;
  async function save() { await put("account", acct); }
  function sessionChanged() {
    document.dispatchEvent(new Event("planner:account-session"));
  }

  async function forget() {
    acct = null; key = null; conflict = null; sessionChanged();
    await del("account"); await del("key");
  }

  function accountFetch(path, token, signal) {
    return fetch(API + path, {
      headers: { authorization: "Bearer " + token },
      credentials: "omit", cache: "no-store", signal,
    });
  }

  window.PlannerAccount = Object.freeze({
    async webAssistant(body) {
      const token = acct?.token;
      if (!window.PLANNER_WEB || !token) return null;
      const response = await fetch(API + "/assistant", {
        method: body === undefined ? "GET" : "POST",
        headers: { authorization: "Bearer " + token, "content-type": "application/json" },
        credentials: "omit", cache: "no-store", signal: AbortSignal.timeout(14000),
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (acct?.token !== token) return null;
      if (!response.ok) throw Object.assign(new Error("Gemini is unavailable."), { status: response.status });
      return response.json();
    },
    async fetchBooks({ bookKey, signal } = {}) {
      const token = acct?.token;
      if (!token || signal?.aborted) return null;
      const active = () => acct?.token === token && !signal?.aborted;
      if (!desktop) {
        const path = bookKey === undefined ? "/books" : "/books/file?" + new URLSearchParams({ key: bookKey });
        const response = await accountFetch(path, token, signal);
        return active() ? response : null;
      }
      if (bookKey === undefined) {
        const { status, data } = await desktop("planner_account_request", { method: "GET", path: "/books", token });
        if (!active()) return null;
        return status === 200 ? Response.json(data) : new Response(null, { status });
      }
      try {
        const bytes = await desktop("planner_course_book", { bookKey, token });
        return active() ? new Response(bytes, { headers: { "content-type": "application/pdf" } }) : null;
      } catch (error) {
        if (!active()) return null;
        if ([401, 403, 429].includes(error?.status)) return new Response(null, { status: error.status });
        throw error;
      }
    },
    async fetchDriveFolders({ signal } = {}) {
      const token = acct?.token;
      if (!token) return null;
      if (desktop) {
        const { status, data } = await desktop("planner_account_request", { method: "GET", path: "/drive-folders", token });
        return !signal?.aborted && acct?.token === token && status === 200 ? data : null;
      }
      const response = await accountFetch("/drive-folders", token, signal);
      return response.ok && acct?.token === token ? response.json() : null;
    },
    async fetchLabSheets({ file, signal } = {}) {
      const token = acct?.token;
      if (!token || signal?.aborted) return null;
      const active = () => acct?.token === token && !signal?.aborted;
      const path = "/lab-sheets";
      if (desktop) {
        if (file) {
          const bytes = await desktop("planner_lab_sheet", { file, token });
          return active() ? new Uint8Array(bytes) : null;
        }
        const { status, data } = await desktop("planner_account_request", { method: "GET", path, token });
        return active() && status === 200 ? data : null;
      }
      const route = file ? path + "/file?" + new URLSearchParams({ file }) : path;
      const response = await accountFetch(route, token, signal);
      if (!response.ok || !active()) return null;
      const data = file ? new Uint8Array(await response.arrayBuffer()) : await response.json();
      return active() ? data : null;
    },
  });

  async function syncNow() {
    if (!acct?.token || !key || busy || applying) return;
    busy = true; setMessage("Syncing…");
    try {
      const me = await api("GET", "/me", undefined, acct.token);
      const remote = me.vault;
      if (remote && remote.salt !== acct.salt) {
        key = null; await del("key"); acct.salt = remote.salt; acct.kdf = remote.kdf; await save();
        setMessage("Your sync passphrase was changed on another device. Enter the new one.");
        return;
      }
      if (!remote && acct.rev !== undefined && acct.rev !== null) {
        key = null; await del("key"); acct.salt = null; acct.rev = undefined; await save();
        setMessage("Your synced copy was deleted on another device. Make a passphrase to sync this browser again.");
        return;
      }
      const snap = snapshot();
      const h = await hashOf(snap);
      const remoteRev = remote ? remote.rev : null;
      const firstTime = acct.rev === undefined;
      const remoteChanged = firstTime ? !!remote : remoteRev !== acct.rev;
      const localChanged = firstTime ? true : h !== acct.hash;
      if (!remoteChanged && !localChanged) return done("Up to date.");
      if (!remoteChanged) return await upload(snap, h, remoteRev);
      if (!localChanged || (firstTime && !hasRealData(snap))) {
        const vault = await api("GET", "/vault", undefined, acct.token);
        const data = await open(key, acct.email, vault);
        if (await hashOf(filtered(data)) === h && JSON.stringify(snapshot()) === JSON.stringify(snap)) {
          acct.rev = vault.rev; acct.hash = h;
          return done("Up to date.");
        }
        return await applyAndReload(data, snap, vault);
      }
      conflict = { remoteRev, updatedAt: remote.updatedAt, firstTime };
      setMessage("");
    } catch (err) {
      if (err.wrongKey) { key = null; await del("key"); setMessage("This browser's saved key no longer opens your synced data. Enter your passphrase again."); }
      else setMessage(err.message);
    } finally { busy = false; refresh(); }
  }
  function done(text) { acct.syncedAt = Date.now(); save(); setMessage(text); }

  async function upload(snap, h, baseRev, salt = acct.salt, k = key) {
    const box = await seal(k, acct.email, snap);
    try {
      const r = await api("PUT", "/vault", { baseRev, salt, kdf: acct.kdf, ...box }, acct.token);
      acct.rev = r.rev; acct.hash = h; acct.salt = salt; acct.syncedAt = Date.now(); await save();
      setMessage("Synced.");
    } catch (err) {
      if (err.status === 409) { acct.rev = acct.rev === undefined ? undefined : -1; await save(); setMessage("Another device synced first. Checking again…"); setTimeout(syncNow, 500); return; }
      throw err;
    }
  }

  function schedule() { clearTimeout(timer); timer = setTimeout(syncNow, DEBOUNCE_MS); }
  document.addEventListener("planner:store-change", e => { if (!SKIP.has(e.detail?.key) && acct && key) schedule(); });
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") syncNow(); });
  setInterval(() => { if (document.visibilityState === "visible") syncNow(); }, POLL_MS);
  window.addEventListener("pagehide", () => { if (timer) { clearTimeout(timer); syncNow(); } });

  // ── "I'm human" check (Cloudflare Turnstile, only when the server has it set up) ──
  const DIGITS = 8;
  let config = null, human = null;
  async function serverConfig() {
    if (!config) config = api("GET", "/config").catch(error => {
      config = null;
      throw error;
    });
    return config;
  }
  function loadTurnstile() {
    if (window.turnstile) return Promise.resolve(window.turnstile);
    return new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true;
      s.onload = () => window.turnstile ? resolve(window.turnstile) : reject(new Error("The human check didn't load."));
      s.onerror = () => reject(new Error("The human check didn't load. Check your connection."));
      document.head.append(s);
    });
  }
  // Fills `box` with the widget when the server asks for it; remembers the token it gives.
  async function humanCheck(box) {
    human = null;
    const { turnstileSiteKey } = await serverConfig();
    if (!turnstileSiteKey || desktop) return;
    const ts = await loadTurnstile();
    human = { token: "", reset: () => {} };
    const id = ts.render(box, {
      sitekey: turnstileSiteKey, action: "send-code", theme: "auto",
      callback: t => { if (human) human.token = t; },
      "expired-callback": () => { if (human) human.token = ""; },
    });
    human.reset = () => { human.token = ""; ts.reset(id); };
  }

  // ── actions ──
  let lastEmail = "";
  async function sendCode(email) {
    email = email.trim().toLowerCase();
    if (!/^[a-z0-9._%+-]+@eee\.buet\.ac\.bd$/.test(email)) throw new Error("Use your BUET EEE email, like id@eee.buet.ac.bd.");
    lastEmail = email;
    if (desktop && (await serverConfig()).turnstileSiteKey) {
      await desktop("learn_open_link", { link: "send-code" });
      pendingEmail = email;
      setMessage("Complete the human check in your browser if prompted. Send a code to " + email + " there, then enter the code here.");
      return;
    }
    if (human && !human.token) throw new Error("Tick the \"I'm human\" box first.");
    try { await api("POST", "/auth/start", human ? { email, turnstile: human.token } : { email }); }
    finally { human?.reset(); }
    pendingEmail = email;
    setMessage("Code sent to " + email + ". Check Inbox and Junk." + (handoff ? " Type it in the Windows app." : ""));
  }
  // The Windows app opens the site at #send-code: go straight to this card.
  const handoff = !desktop && location.hash === "#send-code";

  async function verify(code) {
    const device = (navigator.userAgentData?.platform || navigator.platform || "browser").slice(0, 40);
    const r = await api("POST", "/auth/verify", { email: pendingEmail, code, device });
    acct = { email: r.email, token: r.token, salt: r.vault?.salt || null, kdf: r.vault?.kdf || null };
    sessionChanged();
    pendingEmail = ""; await save();
    setMessage(r.vault ? "Signed in. Enter your sync passphrase to open your synced planner." : "Signed in. Make a sync passphrase to turn on encrypted sync.");
  }

  async function unlock(passphrase) {
    const vault = await api("GET", "/vault", undefined, acct.token);
    const k = await deriveKey(passphrase, vault.salt, vault.kdf);
    await open(k, acct.email, vault); // throws "Wrong passphrase."
    key = k; acct.salt = vault.salt; acct.kdf = vault.kdf; await save(); await put("key", key);
    setMessage("");
    await syncNow();
  }

  async function create(passphrase, salt = b64(crypto.getRandomValues(new Uint8Array(16)))) {
    const kdf = { name: "PBKDF2", hash: "SHA-256", iterations: ITERATIONS };
    const k = await deriveKey(passphrase, salt, kdf);
    const snap = snapshot();
    const baseRev = acct.rev === undefined ? null : acct.rev;
    acct.kdf = kdf;
    key = k; await put("key", key);
    busy = true;
    try { await upload(snap, await hashOf(snap), baseRev, salt, k); } finally { busy = false; }
  }

  async function changePassphrase(passphrase) {
    await syncNow();
    if (conflict || !key) throw new Error("Sync first, then change the passphrase.");
    await create(passphrase);
    setMessage("Passphrase changed. Other devices will ask for the new one.");
  }

  async function startOver(passphrase) {
    await api("DELETE", "/vault", undefined, acct.token);
    acct.rev = null; acct.salt = null; await save();
    await create(passphrase);
    setMessage("Synced data replaced with this browser's planner, under the new passphrase.");
  }

  async function resolve(useRemote) {
    const c = conflict;
    if (!c || busy || applying) return;
    const snap = snapshot();
    busy = true;
    try {
      if (useRemote) {
        const vault = await api("GET", "/vault", undefined, acct.token);
        if (vault.rev !== c.remoteRev) {
          conflict = { ...c, remoteRev: vault.rev, updatedAt: vault.updatedAt };
          setMessage("The synced copy changed. Review your choice again.");
          return;
        }
        const data = await open(key, acct.email, vault);
        await applyAndReload(data, snap, vault);
      } else {
        conflict = null;
        await upload(snap, await hashOf(snap), c.remoteRev);
      }
    } finally { busy = false; refresh(); }

  }

  async function signOut(everywhere) {
    try { await api("POST", everywhere ? "/auth/logout-all" : "/auth/logout", {}, acct.token); } catch {}
    await forget();
    setMessage(everywhere ? "Signed out on every device. This browser keeps its planner data." : "Signed out. This browser keeps its planner data.");
  }

  async function deleteAccount() {
    await api("DELETE", "/account", undefined, acct.token);
    await forget();
    setMessage("Account and synced data deleted. This browser keeps its planner data.");
  }

  // ── UI: a card at the top of Settings ──
  let card = null;
  function setMessage(text) { message = text; const m = card?.querySelector("#sync-status"); if (m) m.textContent = text; }
  const h = (tag, props = {}, ...kids) => { const n = document.createElement(tag); for (const [k, v] of Object.entries(props)) { if (k === "class") n.className = v; else if (k in n) n[k] = v; else n.setAttribute(k, v); } n.append(...kids.filter(Boolean)); return n; };
  const btn = (text, onclick) => h("button", { type: "button", class: "planner-button", textContent: text, onclick });
  const field = (label, input) => h("label", {}, h("span", { textContent: label }), input);
  function run(fn) {
    return async (...args) => {
      card.querySelectorAll("button,input").forEach(b => (b.disabled = true));
      try { await fn(...args); } catch (err) { setMessage(err.message); }
      finally { render(); }
    };
  }
  function form(onsubmit, ...kids) {
    const f = h("form", { class: "planner-actions" }, ...kids);
    f.addEventListener("submit", e => { e.preventDefault(); onsubmit(f); });
    return f;
  }
  const ago = ms => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? "just now" : m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : new Date(ms).toLocaleDateString(); };

  function passphraseForm(kind) {
    const p1 = h("input", { type: "password", autocomplete: "new-password", minLength: MIN_PASSPHRASE, required: true });
    const p2 = h("input", { type: "password", autocomplete: "new-password", required: true });
    return form(run(async () => {
      if (p1.value.length < MIN_PASSPHRASE) throw new Error("Use at least " + MIN_PASSPHRASE + " characters. A short sentence works well.");
      if (p1.value !== p2.value) throw new Error("The two passphrases don't match.");
      if (kind === "change") await changePassphrase(p1.value);
      else if (kind === "reset") {
        if (!confirm("This deletes your synced data and replaces it with this browser's planner, under the new passphrase. Other devices keep their own copies. Continue?")) return;
        await startOver(p1.value);
      } else await create(p1.value);
    }), field(kind === "create" ? "New sync passphrase" : "New passphrase", p1), field("Type it again", p2),
      h("button", { type: "submit", class: "planner-button", textContent: kind === "create" ? "Turn on sync" : kind === "reset" ? "Start over" : "Change passphrase" }));
  }

  // After background syncs, redraw the card only if its state changed, so typing isn't lost.
  let shown = "";
  const viewOf = () => [!!acct, !!key, !!conflict, pendingEmail, !!acct?.salt].join("|");
  function refresh() {
    if (!card) return;
    if (viewOf() !== shown) return render();
    if (acct && key && !handoff) card.querySelector("#sync-hint").textContent = readyHint();
    card.querySelector("#sync-status").textContent = message;
    hints();
  }
  const localCopy = desktop ? "this PC" : "this browser";
  const readyHint = () => "Signed in as " + acct.email + ". Encrypted sync is on" + (acct.syncedAt ? "; last synced " + ago(acct.syncedAt) : "") + ".";

  function render() {
    if (!card) return;
    shown = viewOf();
    const body = card.querySelector("#sync-body");
    body.replaceChildren();
    const hint = card.querySelector("#sync-hint");
    if (!acct || handoff) {
      hint.textContent = handoff ? "Send a sign-in code for the Windows app with your BUET EEE email."
        : "Sign in with your BUET EEE email to sync your planner across devices. It is encrypted with a passphrase only you know, so nobody else, not even the planner's server, can read it.";
      if (!pendingEmail) {
        const email = h("input", { type: "email", autocomplete: "email", placeholder: "id@eee.buet.ac.bd", required: true, spellcheck: false, value: lastEmail });
        const check = h("div", { class: "sync-human" });
        const send = h("button", { type: "submit", class: "planner-button", textContent: "Send code" });
        body.append(form(run(() => sendCode(email.value)), field("BUET EEE email", email), check, send));
        if (desktop) {
          serverConfig().then(cfg => {
            if (cfg.turnstileSiteKey) send.textContent = "Get code in browser";
          }).catch(() => {});
        } else {
          humanCheck(check).catch(err => setMessage(err.message));
        }
      } else {
        const code = h("input", { inputMode: "numeric", autocomplete: "one-time-code", pattern: "\\d{" + DIGITS + "}", maxLength: DIGITS, required: true, placeholder: "e.g. 12345678" });
        if (!acct) {
          body.append(form(run(() => verify(code.value)), field(DIGITS + "-digit code", code), h("button", { type: "submit", class: "planner-button", textContent: "Sign in" })));
          setTimeout(() => code.focus(), 0);
        }
        body.append(h("div", { class: "planner-actions" }, btn("Send a new code", run(async () => {
          // With the human check on (website), a new code needs a fresh tick: back to the form.
          if (!desktop && (await serverConfig()).turnstileSiteKey) { lastEmail = pendingEmail; pendingEmail = ""; render(); return; }
          await sendCode(pendingEmail);
        })), btn("Use another email", () => { lastEmail = pendingEmail = ""; setMessage(""); render(); })));
      }
    } else if (!key) {
      hint.textContent = "Signed in as " + acct.email + ".";
      if (acct.salt) {
        const pass = h("input", { type: "password", autocomplete: "current-password", required: true });
        body.append(form(run(() => unlock(pass.value)), field("Sync passphrase", pass), h("button", { type: "submit", class: "planner-button", textContent: "Open synced planner" })));
        const forgot = h("details", {}, h("summary", { textContent: "Forgot the passphrase?" }),
          h("p", { class: "cgpa-hint", textContent: "Nobody can recover it, because only you ever had it. You can start over: your synced copy is deleted and this browser's planner is uploaded under a new passphrase." }),
          passphraseForm("reset"));
        body.append(forgot);
      } else {
        body.append(h("p", { class: "cgpa-hint", textContent: "Make a passphrase you will remember. Your planner is encrypted with it before it leaves this browser. If you forget it, the synced copy can't be opened by anyone, including you; your data on each device stays." }),
          passphraseForm("create"));
      }
      body.append(h("div", { class: "planner-actions" }, btn("Sign out", run(() => signOut(false)))));
    } else {
      hint.textContent = readyHint();
      if (conflict) {
        body.append(h("p", { textContent: conflict.firstTime
          ? "This browser already has planner data, and so does your account. Which copy should both keep?"
          : "This browser and another device both changed the planner since the last sync. Which copy should both keep?" }),
          h("div", { class: "planner-actions" },
            btn("Use the synced copy", run(async () => { if (confirm("Replace this browser's planner with the synced copy?")) await resolve(true); })),
            btn("Keep this browser's copy", run(async () => { if (confirm("Replace the synced copy with this browser's planner?")) await resolve(false); })),
            btn("Export JSON first", () => document.getElementById("export-btn")?.click())));
      } else {
        body.append(h("div", { class: "planner-actions" }, btn("Sync now", run(syncNow)), btn("Sign out", run(() => signOut(false)))));
      }
      body.append(h("details", {}, h("summary", { textContent: "More" }),
        h("p", { class: "cgpa-hint", textContent: "Change the passphrase:" }), passphraseForm("change"),
        h("div", { class: "planner-actions" },
          btn("Sign out on every device", run(() => signOut(true))),
          btn("Delete my account", run(async () => { if (confirm("Delete your account and the synced copy? Planner data on each device stays.")) await deleteAccount(); })))));
    }
    card.querySelector("#sync-status").textContent = message;
    hints();
  }

  // platform.js says data stays in this browser; with sync on that's no longer the whole story.
  function hints() {
    const on = !!(acct && key);
    const backup = document.getElementById("backup-hint");
    if (backup) backup.textContent = on
      ? "Encrypted sync keeps your planner and Study data in your account too. A JSON backup is still a good extra copy (tutor API keys are never in it); Import restores it here or in the Windows app."
      : "Your planner is saved on " + localCopy + ". Sign in above to sync it, or export a JSON backup.";
  }

  function mount() {
    const grid = document.querySelector("#settings .settings-grid") || document.querySelector(".settings-grid");
    if (!grid) return;
    card = h("section", { class: "card", id: "sync-card", "aria-labelledby": "sync-heading" },
      h("h3", { id: "sync-heading", textContent: "Account and sync" }),
      h("p", { class: "cgpa-hint", id: "sync-hint" }),
      h("div", { id: "sync-body" }),
      h("p", { class: "cgpa-hint", id: "sync-status", role: "status" }));
    grid.prepend(card);
    render();
    if (handoff) {
      document.querySelector('[data-view="settings"]')?.click();
      setMessage("Send your sign-in code from here, then type it in the Windows app.");
      card.scrollIntoView({ block: "start" });
    }
  }

  (async () => {
    try { acct = (await get("account")) || null; key = acct ? (await get("key")) || null : null; } catch (err) { message = err.message; }
    sessionChanged();
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
    if (acct && key) syncNow();
  })();

  // For tests.
  window.__PlannerSync = { snapshot, hashOf, seal, open, deriveKey };
})();
