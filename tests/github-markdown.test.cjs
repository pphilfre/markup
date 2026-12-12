const {test} = require("node:test");
const assert = require("node:assert/strict");
const {readFileSync} = require("node:fs");
const ts = require("typescript");

const source = readFileSync(require.resolve("../src/lib/github-markdown.ts"), "utf8");
const domain = {exports: {}};
new Function("module", "exports", ts.transpileModule(source, {
  compilerOptions: {module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022},
}).outputText)(domain, domain.exports);
const {repositoryName, safeMarkdownPath, listMarkdown, readMarkdown, fingerprint} = domain.exports;

test("repository input accepts GitHub links and rejects arbitrary hosts and nested paths", () => {
  assert.equal(repositoryName("https://github.com/Example/Repo.git/"), "example/repo");
  assert.equal(repositoryName("Example/repo"), "example/repo");
  for (const input of ["https://example.com/a/b", "a/b/tree/main", "a/..", "a/b?token=1"]) {
    assert.throws(() => repositoryName(input));
  }
});

test("archive paths retain subdirectories and exclude traversal and special files", () => {
  assert.ok(safeMarkdownPath("docs/guide/Overview.MD"));
  for (const path of ["../README.md", "/a.md", "a\\b.md", ".git/config.md", "CON.md", "a.md.exe"]) {
    assert.equal(safeMarkdownPath(path), false);
  }
});

test("browse uses default branch, prioritises README and reads exact UTF-8 blob", async t => {
  const content = "# Héllo 🌍\r\n";
  const file = {type:"blob", mode:"100644", path:"README.md", sha:"abcd", size:20};
  const responses = [{default_branch:"feature/docs"}, {tree:[
    {...file, path:"docs/guide.md"}, {...file, mode:"120000"}, {...file, path:"file.png"}, file,
  ]}, {encoding:"base64", content:Buffer.from(content).toString("base64")}];
  const requests = [];
  t.mock.method(globalThis, "fetch", async url => {
    requests.push(url);
    return Response.json(responses.shift());
  });
  const signal = new AbortController().signal;
  const listing = await listMarkdown("a/b", "", signal);
  assert.deepEqual(listing.files.map(f => f.path), ["README.md", "docs/guide.md"]);
  assert.equal(await readMarkdown("a/b", listing.files[0], signal), content);
  assert.deepEqual(requests, ["https://api.github.com/repos/a/b", "https://api.github.com/repos/a/b/git/trees/feature%2Fdocs?recursive=1", "https://api.github.com/repos/a/b/git/blobs/abcd"]);
  assert.notEqual(await fingerprint(content), await fingerprint(content + "edit"));
});

test("rate limits and oversized imports surface actionable errors", async t => {
  t.mock.method(globalThis, "fetch", async () => new Response("", {status:429}));
  const signal = new AbortController().signal;
  await assert.rejects(listMarkdown("a/b", "", signal), /limited/);
  await assert.rejects(readMarkdown("a/b", {size:1000001}, signal), /1 MB/);
});
