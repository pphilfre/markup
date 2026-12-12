/* eslint-disable @typescript-eslint/no-require-imports -- Build helper also used by Node's CommonJS tests. */
const { copyFileSync, mkdirSync } = require("node:fs");
const path = require("node:path");

// Resolve from the annotator: its bundled PDF.js is a different version from
// the app's direct dependency. A same-origin file also works in Tauri WebView.
function preparePdfWorker(root = path.resolve(__dirname, "..")) {
  const annotator = require.resolve("pdfjs-annotation-extension-for-react", { paths: [root] });
  const pdfPackage = require.resolve("pdfjs-dist/package.json", { paths: [path.dirname(annotator)] });
  const source = path.join(path.dirname(pdfPackage), "build", "pdf.worker.min.mjs");
  const destination = path.join(root, "public", "pdf.worker.min.mjs");
  mkdirSync(path.dirname(destination), { recursive: true });
  copyFileSync(source, destination);
  return { source, destination };
}

module.exports = { preparePdfWorker };
