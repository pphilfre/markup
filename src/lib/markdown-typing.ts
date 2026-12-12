import type { Settings } from "./store";

type TypingSettings = Pick<Settings,
  "autoCloseMarkdownFormatting" | "autoPunctuation" | "smartQuotes" | "smartDashes">;

export function markdownTypingEdit(
  settings: TypingSettings,
  before: string,
  selected: string,
  key: string,
  after = "",
) {
  if (settings.autoCloseMarkdownFormatting && selected && /^[*_~`]$/.test(key)) {
    const marker = key === "~" ? "~~" : key;
    return { back: 0, text: marker + selected + marker, cursor: marker.length + selected.length };
  }
  if (selected) return null;

  const ticks = before.match(/(?<!\\)`+/g) ?? [];
  let openTicks = 0;
  for (const run of ticks) { if (!openTicks) openTicks = run.length; else if (run.length === openTicks) openTicks = 0; }
  if (openTicks || /\]\([^)]*$/.test(before)) return null;
  if (settings.autoPunctuation && key === " " && /[A-Za-z0-9\])"'] $/.test(before)) {
    return { back: 1, text: ". ", cursor: 2 };
  }
  // Leave Markdown prefixes, code spans and link destinations alone.

  if (settings.smartQuotes && (key === '"' || key === "'") && !before.endsWith("\\")) {
    const closing = /[^\s([{]$/.test(before);
    const text = key === '"' ? (closing ? "”" : "“") : (closing ? "’" : "‘");
    return { back: 0, text, cursor: 1 };
  }
  if (settings.smartDashes && key === "-") {
    if (/\S-$/.test(before)) return { back: 1, text: "—", cursor: 1 };
    if (before.endsWith("—")) return { back: 1, text: "–", cursor: 1 };
  }
  if (settings.autoCloseMarkdownFormatting && /^[*_~]$/.test(key)) {
    const pair = key.repeat(2);
    const continuingClose = before.endsWith(key) && after.startsWith(key);
    const closing = after.startsWith(pair) || continuingClose;
    if (closing && before.includes(pair) && !before.endsWith(pair)) {
      return { back: 0, text: "", cursor: 1 };
    }
    if (before.endsWith(key) && (before.length === 1 || /\s.$/.test(before)) && !after.startsWith(key)) {
      return { back: 0, text: key.repeat(3), cursor: 1 };
    }
  }
  return null;
}

export function markdownListBreak(line: string, continueList: boolean, formatLists: boolean) {
  if (!continueList) return null;
  const match = /^(\s*)([-*+]|(\d{1,9})[.)]) (\[[ xX]\] )?/.exec(line);
  if (!match) return null;
  const [prefix, indent, marker, number, checkbox] = match;
  const next = number !== undefined && formatLists ? Math.min(999999999, Number(number) + 1) + marker.slice(-1) : marker;
  return { empty: line.trim() === prefix.trim(), prefix: indent + next + (checkbox ? " [ ] " : " ") };
}
