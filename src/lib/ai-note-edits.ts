export type AiNoteChange = { before: string; after: string };
export type AiNoteEdit = {
  noteId: string;
  workspaceId: string;
  title: string;
  base: string;
  changes: AiNoteChange[];
  state: "proposed" | "applied" | "undone";
};

export const MAX_AI_NOTE_LENGTH = 60_000;

export function isFreeAiModelId(id: string) {
  return id === "openrouter/free" || id.endsWith(":free");
}

export function planAiNoteEdit(base: string, changes: AiNoteChange[]) {
  if (!changes.length || changes.length > 12 || base.length > MAX_AI_NOTE_LENGTH) return null;
  const ranges = [];
  for (const { before, after } of changes) {
    if (before === after || after.length > MAX_AI_NOTE_LENGTH || (!before && (base || changes.length !== 1))) return null;
    const from = base.indexOf(before);
    if (from < 0 || (before && base.indexOf(before, from + 1) !== -1)) return null;
    ranges.push({ from, to: from + before.length, insert: after });
  }
  ranges.sort((a, b) => a.from - b.from);
  let cursor = 0;
  let content = "";
  const lines = [];
  const originalLines = [];
  for (const range of ranges) {
    if (range.from < cursor) return null;
    content += base.slice(cursor, range.from);
    const start = content.split("\n").length;
    const originalStart = base.slice(0, range.from).split("\n").length;
    content += range.insert;
    lines.push({ start, end: start + range.insert.split("\n").length - 1 });
    originalLines.push({ start: originalStart, end: originalStart + base.slice(range.from, range.to).split("\n").length - 1 });
    cursor = range.to;
  }
  content += base.slice(cursor);
  return content.length <= MAX_AI_NOTE_LENGTH ? { content, ranges, lines, originalLines } : null;
}

export function readAiNoteProposal(text: string, base: string) {
  let value: unknown;
  try {
    value = JSON.parse(text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, "$1"));
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const { summary, changes } = value as { summary?: unknown; changes?: unknown };
  if (typeof summary !== "string" || !summary.trim() || !Array.isArray(changes) || changes.length > 12) return null;
  if (!changes.every((change) => change && typeof change.before === "string" && typeof change.after === "string")) return null;
  if (changes.length && !planAiNoteEdit(base, changes)) return null;
  const normalized = (changes as AiNoteChange[]).map((change) => ({ ...change, after: change.after.replace(/\r\n?/g, "\n") }));
  if (normalized.length && !planAiNoteEdit(base, normalized)) return null;
  return { summary: summary.trim().slice(0, 2000), changes: normalized };
}
