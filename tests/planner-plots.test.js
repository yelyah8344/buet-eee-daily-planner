"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function loadPlots() {
  const labels = [];
  const ctx = {
    fillText: text => labels.push(String(text)),
    scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, stroke() {}, arc() {}, fill() {},
    save() {}, restore() {}, setLineDash() {},
    font: "", textAlign: "", fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
  };
  const document = {
    createElement: tag => ({
      tag, children: [], className: "", textContent: "",
      clientWidth: 480, width: 0, height: 0,
      setAttribute() {},
      append(...kids) { this.children.push(...kids); },
      getContext: () => ctx,
      getBoundingClientRect: () => ({ left: 0, width: 480 }),
    }),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const window = { devicePixelRatio: 1, addEventListener() {} };
  const sandbox = {
    document,
    window,
    getComputedStyle: () => ({ color: "#111", getPropertyValue: () => "#ccc" }),
  };
  vm.createContext(sandbox);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "web", "scripts", "planner-plots.js"), "utf8"), sandbox);
  return { plots: sandbox.window.PlannerPlots, labels };
}

test("xy charts snap axis ticks to nice round values", () => {
  const { plots, labels } = loadPlots();
  const figure = plots.chart("Mixed", [
    [0, -0.0001748], [0.5, 0.5497], [1, 0.6125], [1.5, 1.049], [2, 0.3],
  ], { xy: true, xLabel: "x", yLabel: "y" });
  plots.draw(figure.children.find(child => child.tag === "canvas"));
  for (const good of ["-0.2", "0", "0.2", "0.6", "0.8", "0.5", "1.5"]) {
    assert.ok(labels.includes(good), `missing nice tick label ${good}; got ${labels.join(",")}`);
  }
  for (const bad of ["0.5497", "0.6125", "1.049", "-0.0001748"]) {
    assert.ok(!labels.includes(bad), `unround label ${bad} is still drawn`);
  }
});

test("non-xy charts get nice y ticks and xAt inverts the snapped axis", () => {
  const { plots, labels } = loadPlots();
  const figure = plots.chart("Series", [[0, -0.0001748], [1, 0.5497], [2, 0.6125]], { xLabel: "t" });
  const canvas = figure.children.find(child => child.tag === "canvas");
  plots.draw(canvas);
  for (const good of ["-0.2", "0", "0.6", "1.5"]) {
    assert.ok(labels.includes(good), `missing nice tick label ${good}; got ${labels.join(",")}`);
  }
  for (const bad of ["-0.0001748", "0.5497", "0.6125"]) {
    assert.ok(!labels.includes(bad), `unround label ${bad} is still drawn`);
  }
  assert.ok(Math.abs(plots.xAt(canvas, 263) - 1) < 1e-9);
});
