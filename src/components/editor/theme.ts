import { EditorView } from "@codemirror/view";
import { HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { tags } from "@lezer/highlight";

// drawSelection supplies the text fill, including secondary selections.
const selectionStyles = {
  "&.cm-focused > .cm-scroller > .cm-selectionLayer .cm-selectionBackground, & > .cm-scroller > .cm-selectionLayer .cm-selectionBackground": {
    backgroundColor: "var(--text-selection)",
  },
  "&.cm-has-selection .cm-activeLine": { backgroundColor: "transparent" },
  ".cm-selectionMatch, .cm-searchMatch": {
    backgroundColor: "transparent",
    textDecoration: "underline",
    textDecorationColor: "var(--primary)",
    textUnderlineOffset: "0.2em",
  },
  ".cm-searchMatch.cm-searchMatch-selected": { textDecoration: "none" },
  ".cm-searchMatch .cm-selectionMatch": { textDecoration: "none" },
  ".cm-panel.cm-search": {
    padding: "8px 32px 8px 12px",
    backgroundColor: "var(--card)",
    color: "var(--foreground)",
    fontSize: "13px",
    "& input, & button, & label": { margin: "3px 6px 3px 0" },
    "& .cm-button, & .cm-textfield": {
      minHeight: "28px",
      border: "1px solid var(--border)",
      borderRadius: "var(--chrome-radius)",
      background: "var(--background)",
      color: "var(--foreground)",
      fontSize: "13px",
    },
    "& .cm-button:hover": { background: "var(--surface-hover)" },
    "& .cm-textfield": { maxWidth: "100%", paddingInline: "8px" },
    "& .cm-textfield:focus-visible": {
      borderColor: "var(--ring)",
      boxShadow: "0 0 0 1px var(--ring)",
      outline: "none",
    },
    "& label": { fontSize: "12px" },
    "& [name=close]": { top: "9px", right: "8px", margin: "0", padding: "0 5px" },
  },
};

// ---------------------------------------------------------------------------
// Dark theme
// ---------------------------------------------------------------------------

export const darkTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "transparent",
      color: "oklch(0.985 0 0)",
    },
    ".cm-content": {
      caretColor: "oklch(0.985 0 0)",
      padding: "16px 0",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "oklch(0.985 0 0)",
      borderLeftWidth: "2px",
    },
    ".cm-activeLine": {
      backgroundColor: "oklch(1 0 0 / 3%)",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "oklch(0.556 0 0)",
      border: "none",
      paddingRight: "8px",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "oklch(0.708 0 0)",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "oklch(0.269 0 0)",
      border: "none",
      color: "oklch(0.708 0 0)",
    },
    ".cm-tooltip": {
      backgroundColor: "oklch(0.205 0 0)",
      border: "1px solid oklch(1 0 0 / 10%)",
      borderRadius: "6px",
    },
    ".cm-tooltip-autocomplete": {
      "& > ul > li[aria-selected]": {
        backgroundColor: "oklch(0.269 0 0)",
      },
    },
    ".cm-scroller": {
      overflow: "auto",
    },
    ...selectionStyles,
  },
  { dark: true }
);

export const darkHighlightStyle = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.keyword, color: "oklch(0.7 0.15 300)" },
    { tag: tags.comment, color: "oklch(0.556 0 0)", fontStyle: "italic" },
    { tag: tags.string, color: "oklch(0.75 0.15 150)" },
    { tag: tags.number, color: "oklch(0.8 0.15 80)" },
    { tag: tags.heading, color: "oklch(0.9 0 0)" },
    { tag: tags.heading1, color: "oklch(0.9 0 0)" },
    { tag: tags.heading2, color: "oklch(0.9 0 0)" },
    { tag: tags.heading3, color: "oklch(0.9 0 0)" },
    { tag: tags.emphasis, color: "oklch(0.85 0.05 60)" },
    { tag: tags.strong, color: "oklch(0.92 0 0)" },
    { tag: tags.link, color: "oklch(0.7 0.18 250)" },
    { tag: tags.url, color: "oklch(0.6 0.12 250)" },
    { tag: tags.monospace, color: "oklch(0.75 0.15 150)" },
    { tag: tags.strikethrough, color: "oklch(0.556 0 0)" },
    { tag: tags.quote, color: "oklch(0.708 0 0)" },
    { tag: tags.meta, color: "oklch(0.556 0 0)" },
    { tag: tags.processingInstruction, color: "oklch(0.7 0.15 300)" },
  ])
);

// ---------------------------------------------------------------------------
// Light theme
// ---------------------------------------------------------------------------

export const lightTheme = EditorView.theme(
  {
    "&": {
      backgroundColor: "transparent",
      color: "oklch(0.145 0 0)",
    },
    ".cm-content": {
      caretColor: "oklch(0.145 0 0)",
      padding: "16px 0",
    },
    ".cm-cursor, .cm-dropCursor": {
      borderLeftColor: "oklch(0.145 0 0)",
      borderLeftWidth: "2px",
    },
    ".cm-activeLine": {
      backgroundColor: "oklch(0 0 0 / 3%)",
    },
    ".cm-gutters": {
      backgroundColor: "transparent",
      color: "oklch(0.556 0 0)",
      border: "none",
      paddingRight: "8px",
    },
    ".cm-activeLineGutter": {
      backgroundColor: "transparent",
      color: "oklch(0.35 0 0)",
    },
    ".cm-foldPlaceholder": {
      backgroundColor: "oklch(0.95 0 0)",
      border: "none",
      color: "oklch(0.556 0 0)",
    },
    ".cm-tooltip": {
      backgroundColor: "oklch(1 0 0)",
      border: "1px solid oklch(0 0 0 / 12%)",
      borderRadius: "6px",
    },
    ".cm-tooltip-autocomplete": {
      "& > ul > li[aria-selected]": {
        backgroundColor: "oklch(0.97 0 0)",
      },
    },
    ".cm-scroller": {
      overflow: "auto",
    },
    ...selectionStyles,
  },
  { dark: false }
);

export const lightHighlightStyle = syntaxHighlighting(
  HighlightStyle.define([
    { tag: tags.keyword, color: "oklch(0.45 0.2 300)" },
    { tag: tags.comment, color: "oklch(0.556 0 0)", fontStyle: "italic" },
    { tag: tags.string, color: "oklch(0.45 0.18 150)" },
    { tag: tags.number, color: "oklch(0.5 0.18 50)" },
    { tag: tags.heading, color: "oklch(0.2 0 0)" },
    { tag: tags.heading1, color: "oklch(0.2 0 0)" },
    { tag: tags.heading2, color: "oklch(0.2 0 0)" },
    { tag: tags.heading3, color: "oklch(0.2 0 0)" },
    { tag: tags.emphasis, color: "oklch(0.45 0.08 50)" },
    { tag: tags.strong, color: "oklch(0.2 0 0)" },
    { tag: tags.link, color: "oklch(0.45 0.22 250)" },
    { tag: tags.url, color: "oklch(0.5 0.15 250)" },
    { tag: tags.monospace, color: "oklch(0.45 0.18 150)" },
    { tag: tags.strikethrough, color: "oklch(0.556 0 0)" },
    { tag: tags.quote, color: "oklch(0.45 0 0)" },
    { tag: tags.meta, color: "oklch(0.556 0 0)" },
    { tag: tags.processingInstruction, color: "oklch(0.45 0.2 300)" },
  ])
);
