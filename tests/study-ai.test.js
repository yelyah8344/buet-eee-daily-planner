"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("./harness");
const { window } = boot({ scripts: ["learn-store.js", "learn.js", "study-ai.js"] });
const { output } = window.StudyAI;
const pages = [{ page: 6, content: "Electric ﬂux\n through a closed surface." }];
test("textbook answers display only with citations verifiably present in the selected pages", () => {
  const valid = { page: 6, quote: "Electric flux through a closed surface." };
  const { answer, citations } = output({
    response: "The surface is closed [p. 6].",
    citations: [valid, valid, { page: 7, quote: valid.quote }, { page: 6, quote: "A false quote." }]
  }, "textbook", pages);
  assert.equal(answer, "The surface is closed [p. 6].");
  assert.equal(citations.length, 1);
  assert.equal(citations[0].quote, valid.quote);
  assert.throws(() => output({ response: "The surface is closed [p. 7].", citations: [valid] }, "textbook", pages), /verifiable/);
  assert.throws(() => output({ response: "The surface is closed.", citations: [] }, "textbook", pages), /verifiable/);
});

test("practice requires solutions for the requested questions and keeps them separate", () => {
  const exercise = { question: "Find R.", solution: "R = 10 Ω." };
  const data = output({ response: "Unused solution", exercises: [exercise] }, "practice", [], 1);
  assert.equal(data.answer, undefined);
  assert.equal(data.exercises[0].solution, exercise.solution);
  assert.throws(() => output({ exercises: [exercise] }, "practice", [], 2), /incomplete/);
  assert.throws(() => output({}, "equation"), /no answer/);
});

test("Study AI uses the tutor provider schema", () => {
  const schema = window.LearnStore.formatFor("gemini:test", "workspace");
  assert.equal(schema.properties.citations.items.properties.page.type, "integer");
  assert.match(window.LearnStore.schemaHint("workspace"), /"exercises"/);
});
