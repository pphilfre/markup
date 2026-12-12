export type MarkdownBlob = { path: string; sha: string; size: number };

export function repositoryName(input: string) {
  const name = input.trim().replace(/^https:\/\/github\.com\//i, "").replace(/\/$/, "").replace(/\.git$/i, "");
  if (!/^[\w-]+\/[\w.-]+$/.test(name) || /^\.+$/.test(name.split("/")[1])) {
    throw new Error("Enter owner/repository or a GitHub repository URL.");
  }
  return name.toLowerCase();
}

export function safeMarkdownPath(path: string) {
  return /\.(md|markdown|mdown)$/i.test(path) && path.split("/").every(part =>
    part && !/[. ]$/.test(part) && !/[\\:*?"<>|]/.test(part) &&
    !/^(?:\.git|__proto__|con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(part) &&
    !Array.from(part).some(c => c.charCodeAt(0) < 32));
}

async function github(path: string, signal: AbortSignal) {
  const result = await fetch("https://api.github.com/repos/" + path, { signal, credentials: "omit" });
  if (result.status === 404) throw new Error("Check the repository and branch. Only public repositories are supported.");
  if (result.status === 403 || result.status === 429) throw new Error("GitHub limited this request. Try again later.");
  if (!result.ok) throw new Error("GitHub could not load this repository (" + result.status + ").");
  return result.json();
}

export async function listMarkdown(name: string, ref: string, signal: AbortSignal) {
  const branch: string = ref.trim() || (await github(name, signal)).default_branch;
  const result = await github(name + "/git/trees/" + encodeURIComponent(branch) + "?recursive=1", signal);
  const files: MarkdownBlob[] = result.tree.filter((entry: MarkdownBlob & {type: string; mode: string}) =>
    entry.type === "blob" && entry.mode.startsWith("100") && safeMarkdownPath(entry.path));
  files.sort((a,b) => Number(/^readme\.md$/i.test(b.path)) - Number(/^readme\.md$/i.test(a.path)) || a.path.localeCompare(b.path));
  return { name, branch, files, truncated: Boolean(result.truncated) };
}

export async function readMarkdown(name: string, file: MarkdownBlob, signal: AbortSignal) {
  if (file.size > 1_000_000) throw new Error("Choose a Markdown file smaller than 1 MB.");
  const blob = await github(name + "/git/blobs/" + file.sha, signal);
  if (blob.encoding !== "base64") throw new Error("Unsupported GitHub file encoding.");
  const bytes = Uint8Array.from(atob(blob.content), c => c.charCodeAt(0));
  if (bytes.includes(0)) throw new Error("This file contains binary data.");
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(bytes);
}

export async function fingerprint(content: string) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(content));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
}
