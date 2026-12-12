const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { preparePdfWorker } = require("../scripts/prepare-pdf-worker.cjs");

test("PDF worker is emitted locally and matches the annotator's bundled API version", () => {
  const { source, destination } = preparePdfWorker();
  assert.deepEqual(fs.readFileSync(destination), fs.readFileSync(source));
  const entry = require.resolve("pdfjs-annotation-extension-for-react");
  const directory = path.dirname(entry);
  const bundles = fs.readdirSync(directory).filter((file) => /^index-.*\.js$/.test(file));
  const bundle = bundles.map((file) => fs.readFileSync(path.join(directory, file), "utf8"))
    .find((text) => text.includes("apiVersion:"));
  const apiVersion = bundle.match(/apiVersion:\s*"([\d.]+)"/)[1];
  assert.ok(fs.readFileSync(destination, "utf8").includes(apiVersion));
  const policy = JSON.parse(fs.readFileSync(path.resolve(__dirname, "../src-tauri/tauri.conf.json"), "utf8")).app.security.csp;
  assert.match(policy, /worker-src 'self'/);
});
