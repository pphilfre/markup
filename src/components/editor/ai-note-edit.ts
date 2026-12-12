"use client";

import { EditorView } from "@codemirror/view";
import { getTabWorkspaceId, useEditorStore } from "@/lib/store";
import { planAiNoteEdit, type AiNoteEdit } from "@/lib/ai-note-edits";

const highlightTimers = new WeakMap<HTMLElement, number>();

export function commitAiNoteEdit(edit: AiNoteEdit, undo: boolean): string | null {
  const state = useEditorStore.getState();
  const note = state.tabs.find((tab) => tab.id === edit.noteId && getTabWorkspaceId(tab) === edit.workspaceId);
  if (state.activeProfileId !== edit.workspaceId || !note || note.noteType !== "note") {
    return "This note is no longer available in the current workspace.";
  }
  if (state.activeTabId !== note.id || state.viewMode === "graph") return "Open the note before applying this edit.";
  const plan = planAiNoteEdit(edit.base, edit.changes);
  if (!plan || note.content !== (undo ? plan.content : edit.base)) {
    return undo
      ? "The note changed after this edit. Undo here would overwrite newer work."
      : "The note changed since this proposal. Ask for a new edit using its latest text.";
  }
  const view = state.activeTabId === note.id ? state.editorView : null;
  if (view && view.state.doc.toString() === note.content) {
    const changes = undo ? [{ from: 0, to: note.content.length, insert: edit.base }] : plan.ranges;
    view.dispatch({ changes, userEvent: undo ? "input.ai.undo" : "input.ai" });
  } else {
    state.updateContent(note.id, undo ? edit.base : plan.content);
  }
  if (state.activeTabId === note.id) {
    document.dispatchEvent(new CustomEvent("markup-ai-note-edit", { detail: note.id }));
    const total = (undo ? edit.base : plan.content).split("\n").length;
    const lines = (undo ? plan.originalLines : plan.lines).map(({ start, end }) => {
      return { start: Math.min(start, total), end: Math.min(end, total) };
    });
    flashChangedLines(note.id, lines);
  }
  return null;
}

function flashChangedLines(noteId: string, lines: { start: number; end: number }[]) {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  requestAnimationFrame(() => requestAnimationFrame(() => {
    const { activeTabId, editorView } = useEditorStore.getState();
    if (activeTabId !== noteId) return;
    const intersects = (start: number, end: number) => lines.some((range) => range.start <= end && range.end >= start);
    const rendered = [...document.querySelectorAll<HTMLElement>(
      "main .markdown-reading-sheet > [data-source-line], main .markdown-live-sheet > [data-live-line]",
    )].filter((element) => element.getClientRects().length && (
      element.dataset.sourceLine
        ? intersects(Number(element.dataset.sourceLine), Number(element.dataset.sourceEnd ?? element.dataset.sourceLine))
        : intersects(Number(element.dataset.liveLine), Number(element.dataset.liveLast))
    ));
    if (editorView) {
      const line = editorView.state.doc.line(Math.min(editorView.state.doc.lines, lines[0].start));
      editorView.dispatch({ effects: EditorView.scrollIntoView(line.from, { y: "nearest", yMargin: 36 }) });
    } else {
      rendered[0]?.scrollIntoView({ block: "nearest", behavior: reduced ? "instant" : "smooth" });
    }
    requestAnimationFrame(() => {
      if (useEditorStore.getState().activeTabId !== noteId) return;
      if (editorView && useEditorStore.getState().editorView === editorView) {
        for (const range of editorView.visibleRanges) {
          const first = editorView.state.doc.lineAt(range.from).number;
          const last = editorView.state.doc.lineAt(range.to).number;
          for (let index = first; index <= last; index++) {
            if (!intersects(index, index)) continue;
            const { node } = editorView.domAtPos(editorView.state.doc.line(index).from);
            const element = node instanceof HTMLElement ? node : node.parentElement;
            const line = element?.closest<HTMLElement>(".cm-line");
            if (line) rendered.push(line);
          }
        }
      }
      const changed = new Set(rendered);
      for (const element of changed) {
        window.clearTimeout(highlightTimers.get(element));
        element.classList.remove("ai-document-change");
      }
      requestAnimationFrame(() => {
        for (const element of changed) {
          if (!element.isConnected) continue;
          element.classList.add("ai-document-change");
          highlightTimers.set(element, window.setTimeout(() => element.classList.remove("ai-document-change"), 1500));
        }
      });
    });
  }));
}
