const { test } = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const ts = require("typescript");

const source = readFileSync(require.resolve("../src/lib/ai-note-edits.ts"), "utf8");
const domain = { exports: {} };
new Function("module", "exports", ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText)(domain, domain.exports);
const { isFreeAiModelId, planAiNoteEdit, readAiNoteProposal } = domain.exports;

test("only OpenRouter free variants and its free router pass the filter", () => {
  assert.equal(isFreeAiModelId("openrouter/free"), true);
  assert.equal(isFreeAiModelId("provider/model:free"), true);
  assert.equal(isFreeAiModelId("provider/free-sounding-model"), false);
  assert.equal(isFreeAiModelId("provider/model:free:other"), false);
});

test("edits preserve untouched Markdown and map highlights after multiline changes", () => {
  const base = "# Launch\n\nBefore.\n\n- Item";
  const result = planAiNoteEdit(base, [
    { before: "- Item", after: "- Updated" },
    { before: "Before.", after: "After.\nExtra." },
  ]);
  assert.equal(result.content, "# Launch\n\nAfter.\nExtra.\n\n- Updated");
  assert.deepEqual(result.lines, [{ start: 3, end: 4 }, { start: 6, end: 6 }]);
  assert.deepEqual(result.originalLines, [{ start: 3, end: 3 }, { start: 5, end: 5 }]);
});

test("unsafe partial or ambiguous batches are rejected", () => {
  assert.equal(planAiNoteEdit("same same", [{ before: "same", after: "changed" }]), null);
  assert.equal(planAiNoteEdit("one two", [{ before: "one two", after: "" }, { before: "two", after: "new" }]), null);
  assert.equal(planAiNoteEdit("one two", [{ before: "one", after: "new" }, { before: "missing", after: "new" }]), null);
  assert.equal(planAiNoteEdit("existing", [{ before: "", after: "new" }]), null);
  assert.equal(planAiNoteEdit("", [{ before: "", after: "# New note" }]).content, "# New note");
});

test("model output must contain a valid proposal or an explicit no-change response", () => {
  assert.equal(readAiNoteProposal("not JSON", "note"), null);
  assert.equal(readAiNoteProposal('{"summary":"Update","changes":[{"before":3,"after":"new"}]}', "note"), null);
  assert.deepEqual(readAiNoteProposal('{"summary":"Already concise","changes":[]}', "note"), { summary: "Already concise", changes: [] });
  const response = "```json\n" + JSON.stringify({ summary: "Update", changes: [{ before: "note", after: "new" }] }) + "\n```";
  assert.equal(readAiNoteProposal(response, "note").changes[0].after, "new");
});


test("AI replacements use the same line endings for review, apply and undo", () => {
  const proposal = readAiNoteProposal(JSON.stringify({ summary: "Expand", changes: [{ before: "A", after: "B\r\nC" }] }), "A");
  assert.equal(proposal.changes[0].after, "B\nC");
  assert.equal(planAiNoteEdit("A", proposal.changes).content, "B\nC");
});
