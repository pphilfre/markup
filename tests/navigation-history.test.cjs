const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
require.extensions[".ts"] = (module, filename) => module._compile(
  ts.transpileModule(fs.readFileSync(filename, "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, filename);
const { VisitHistory } = require("../src/lib/navigation-history.ts");

test("a backlink visit can be retraced in both directions", () => {
  const history = new VisitHistory("note-a", (id) => id);
  history.visit("note-b");
  history.visit("note-c");
  assert.equal(history.move("back", () => true), "note-b");
  assert.equal(history.move("back", () => true), "note-a");
  assert.equal(history.move("forward", () => true), "note-b");
  assert.equal(history.move("forward", () => true), "note-c");
  assert.equal(history.canGoForward, false);
});

test("repeated visits are ignored and a new destination clears the forward path", () => {
  const history = new VisitHistory("home", (id) => id);
  history.visit("a");
  history.visit("a");
  assert.equal(history.move("back", () => true), "home");
  history.visit("b");
  assert.equal(history.canGoForward, false);
  assert.equal(history.move("back", () => true), "home");
  assert.equal(history.canGoBack, false);
});

test("deleted files and workspaces are skipped without losing valid destinations", () => {
  const history = new VisitHistory("home", (id) => id);
  history.visit("deleted");
  history.visit("current");
  assert.equal(history.move("back", (id) => id !== "deleted"), "home");
  assert.equal(history.move("forward", () => true), "current");
  history.reset("new-workspace");
  assert.equal(history.canGoBack, false);
  assert.equal(history.canGoForward, false);
});

test("long sessions retain only the most recent 100 destinations", () => {
  const history = new VisitHistory(0, String);
  for (let i = 1; i <= 150; i++) history.visit(i);
  let destination;
  for (let i = 0; i < 100; i++) destination = history.move("back", () => true);
  assert.equal(destination, 50);
  assert.equal(history.move("back", () => true), null);
});
