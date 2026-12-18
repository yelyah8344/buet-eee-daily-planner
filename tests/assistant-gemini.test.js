"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const vm = require("node:vm");
const { ROOT } = require("./harness");
const { join } = require("node:path");

function assistant(web = true) {
  const elements = new Map();
  const node = () => ({
    value: "", textContent: "", handlers: {}, classList: { toggle() {}, contains: () => false },
    append() {}, replaceChildren() {}, remove() {},
    addEventListener(type, fn) { this.handlers[type] = fn; },
  });
  const document = {
    events: {},
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, node());
      return elements.get(id);
    },
    addEventListener(type, fn) { this.events[type] = fn; },
    createElement: node,
  };
  const get = id => document.getElementById("assistant-" + id);
  const provider = get("provider");
  provider.value = "offline";
  provider.selectedOptions = [{ textContent: "Assistant" }];
  const courses = [{ code: "EEE 205", name: "Energy Conversion" }];
  const writes = [];
  const payloads = [];
  const tutorCalls = [];
  const state = { signedIn: false, sem: "L2T2", reply: null, studyKey: false, studyModel: "", studyReply: "" };
  const window = {
    PLANNER_WEB: web,
    addEventListener() {},
    __TAURI__: { core: { async invoke(command) {
      assert.equal(command, "learn_keys_status");
      return { gemini: state.studyKey };
    } } },
    LearnUI: {
      modelFor: () => state.studyModel,
      async chat(request) {
        tutorCalls.push(request);
        if (!state.studyReply) throw new Error("Unavailable");
        return state.studyReply;
      },
    },
    PlannerAccount: { async webAssistant(payload) {
      if (payload === undefined) return { available: state.signedIn };
      payloads.push(payload);
      return state.reply();
    } },
    PlannerTools: {
      dateString: () => "2026-12-18",
      assistantContext: () => { throw new Error("Schedule sharing should be off"); },
    },
  };
  vm.runInNewContext(readFileSync(join(ROOT, "scripts", "assistant.js"), "utf8"), { window, document, TextEncoder, setTimeout, clearTimeout });
  document.events["planner:assistant-data"]({ detail: {
    snapshot: () => ({ sem: state.sem, courses }),
    apply(sem, actions) {
      writes.push({ sem, action: actions[0] });
      return { receipt: ["Saved"] };
    },
  } });
  const tick = () => new Promise(resolve => setImmediate(resolve));
  async function signIn(signedIn = true) {
    state.signedIn = signedIn;
    document.events["planner:account-session"]();
    await tick();
  }
  function submit(text) {
    get("prompt").value = text;
    get("form").handlers.submit({ preventDefault() {} });
  }
  function askGemini(text) {
    get("prompt").value = text;
    get("ask-gemini").handlers.click();
  }
  async function openAssistant() {
    document.events["planner:view"]({ detail: "assistant" });
    await tick();
  }
  return { state, writes, payloads, tutorCalls, get, signIn, submit, askGemini, openAssistant, tick };
}

test("BUET sign-in defaults to Gemini, validates edits, and falls back locally on quota", async () => {
  const h = assistant();
  const mark = "record 17/20 for EEE 205 CT 1";
  assert.equal(h.get("provider").value, "offline");
  await h.signIn();
  assert.equal(h.get("provider").value, "gemini");
  h.state.reply = () => ({ reply: "", needsDetails: false, actions: [
    { type: "record_mark", course: "EEE 205", earned: 17, total: 20, slotKind: "ct", slotNumber: 1 },
  ] });
  h.submit(mark);
  await h.tick();
  assert.equal(h.writes[0].sem, "L2T2");
  assert.equal(h.writes[0].action.earned, 17);
  assert.equal(h.payloads[0].context.classes, undefined);

  h.state.reply = () => { throw Object.assign(new Error("quota"), { status: 429 }); };
  h.submit("record 18/20 for EEE 205 CT 2");
  await h.tick();
  assert.equal(h.writes[1].action.earned, 18);
  assert.match(h.get("feedback").textContent, /Used offline commands/);

  let resolve;
  h.state.reply = () => new Promise(r => { resolve = r; });
  h.submit(mark);
  await h.tick();
  assert.equal(h.payloads[2].messages.some(m => m.content.includes("18/20")), false);
  await h.signIn(false);
  resolve({ reply: "", actions: [h.writes[0].action] });
  await h.tick();
  assert.equal(h.get("provider").value, "offline");
  assert.equal(h.writes.length, 2);
});

test("the desktop reuses the Study key and Gemini model, and sends only the study conversation", async () => {
  const h = assistant(false);
  await h.openAssistant();
  assert.equal(h.get("provider").value, "offline");
  assert.equal(h.get("ask-gemini").disabled, true);
  h.state.studyKey = true;
  h.state.studyModel = "gemini:gemini-custom";
  h.state.studyReply = "A transformer uses mutual induction.";
  await h.openAssistant();
  assert.equal(h.get("provider").value, "study-gemini");
  assert.equal(h.get("ask-gemini").disabled, false);
  h.submit("record 17/20 for EEE 205 CT 1");
  assert.equal(h.writes[0].action.earned, 17);
  h.askGemini("Explain mutual induction.");
  await h.tick();
  assert.equal(h.tutorCalls[0].model, "gemini:gemini-custom");
  assert.equal(h.tutorCalls[0].messages.length, 1);
  assert.equal(h.tutorCalls[0].messages[0].content, "Explain mutual induction.");
  h.askGemini("record 18/20 for EEE 205 CT 2");
  await h.tick();
  assert.equal(h.writes[1].action.earned, 18);
  assert.equal(h.tutorCalls.length, 1);
  assert.equal(h.payloads.length, 0);

  h.state.studyKey = false;
  await h.openAssistant();
  assert.equal(h.get("ask-gemini").disabled, true);
  assert.equal(h.get("send").disabled, false);
});
