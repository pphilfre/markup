"use client";

import {
  createContext, useContext, useEffect, useLayoutEffect, useRef, useState,
  type ComponentPropsWithoutRef, type KeyboardEvent, type MouseEvent,
} from "react";
import { markdownLanguage } from "@codemirror/lang-markdown";
import type { ExtraProps } from "react-markdown";
import { useEditorStore } from "@/lib/store";
import { markdownListBreak, markdownTypingEdit } from "@/lib/markdown-typing";
import { EditorContextMenu } from "./context-menu";
import { MarkdownPreview, markdownSheetStyle } from "./markdown-preview";

type Block = { first: number; last: number; kind: string };
const CLOSING_BRACKETS: Partial<Record<string, string>> = { "(": ")", "[": "]", "{": "}" };
type Edit = Block & {
  source: string;
  start: number;
  tail: number;
  anchor: number;
};

const LiveContext = createContext<{
  edit: Edit | null;
  open: (block: Block, textBeforeCaret?: string, atStart?: boolean) => void;
} | null>(null);

function renderedTextBeforeCaret(event: MouseEvent<HTMLElement>) {
  const position = document.caretPositionFromPoint?.(event.clientX, event.clientY);
  const caret = document.caretRangeFromPoint?.(event.clientX, event.clientY);
  if (!caret && position) {
    const range = document.createRange();
    if (!event.currentTarget.contains(position.offsetNode)) return;
    range.setStart(event.currentTarget, 0);
    range.setEnd(position.offsetNode, position.offset);
    return range.toString();
  }
  if (!caret || !event.currentTarget.contains(caret.startContainer)) return;
  const range = document.createRange();
  range.setStart(event.currentTarget, 0);
  range.setEnd(caret.startContainer, caret.startOffset);
  return range.toString();
}

function LiveBlock({ node, children, ...props }: ComponentPropsWithoutRef<"div"> & ExtraProps) {
  const live = useContext(LiveContext);
  const first = Number(node?.properties.dataLiveStart);
  const last = Number(node?.properties.dataLiveEnd);
  const kind = String(node?.properties.dataLiveKind ?? "");
  if (!live || !Number.isFinite(first) || !Number.isFinite(last)) return <div {...props}>{children}</div>;

  const block = { first, last, kind };
  if (live.edit && first > live.edit.first && last <= live.edit.last) return null;
  const editing = live.edit?.first === first && live.edit.kind === kind;
  return (
    <div
      className="markdown-live-block"
      data-live-line={first}
      data-live-last={last}
      data-live-kind={kind}
      data-editing={editing || undefined}
      tabIndex={editing ? undefined : 0}
      onClick={(event) => {
        if (editing || (event.target as Element).closest("a, button, input, textarea, select")) return;
        if (window.getSelection()?.type === "Range") return;
        live.open(block, renderedTextBeforeCaret(event));
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        live.open(block, undefined, true);
      }}
    >
      {editing && live.edit ? <LiveInput edit={live.edit} /> : children}
    </div>
  );
}

const InputContext = createContext<{
  content: string;
  change: (value: string) => void;
  close: () => void;
  navigate: (direction: -1 | 1) => boolean;
  backspace: () => boolean;
} | null>(null);

function LiveInput({ edit }: { edit: Edit }) {
  const live = useContext(InputContext)!;
  const settings = useEditorStore((s) => s.settings);
  const ref = useRef<HTMLTextAreaElement>(null);
  const value = live.content.slice(edit.start, live.content.length - edit.tail);
  const updateSelection = (input: HTMLTextAreaElement) => {
    useEditorStore.getState().setInlineSelection({
      start: edit.start, from: input.selectionStart, to: input.selectionEnd,
    });
  };

  useLayoutEffect(() => {
    const input = ref.current;
    if (!input) return;
    input.focus({ preventScroll: true });
    input.setSelectionRange(edit.anchor, edit.anchor);
    const state = useEditorStore.getState();
    state.setInlineTextarea(input);
    state.setInlineSelection({ start: edit.start, from: input.selectionStart, to: input.selectionEnd });
    return () => {
      if (useEditorStore.getState().inlineTextarea !== input) return;
      state.setInlineTextarea(null);
      state.setInlineSelection(null);
    };
  }, [edit]);

  function handleKey(event: KeyboardEvent<HTMLTextAreaElement>) {
    const input = event.currentTarget;
    const { selectionStart: from, selectionEnd: to } = input;
    if (event.nativeEvent.isComposing) return;
    if (event.key === "Escape") {
      event.preventDefault();
      const target = input.closest<HTMLElement>(".markdown-live-block") ?? input.closest<HTMLElement>(".markdown-live-scroll");
      live.close();
      requestAnimationFrame(() => target?.focus({ preventScroll: true }));
      return;
    }
    const key = event.key.toLowerCase();
    if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && (key === "b" || key === "i")) {
      event.preventDefault();
      updateSelection(input);
      const marker = key === "b" ? "**" : "*";
      useEditorStore.getState().wrapSelection(marker, marker);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (from === to && from === 0 && event.key === "Backspace" && live.backspace()) {
      event.preventDefault();
      return;
    }
    if (!event.shiftKey && from === to && from === 0 && (event.key === "ArrowLeft" || event.key === "ArrowUp") && live.navigate(-1)) {
      event.preventDefault();
    }
    if (!event.shiftKey && from === to && to === value.length && (event.key === "ArrowRight" || event.key === "ArrowDown") && live.navigate(1)) {
      event.preventDefault();
    }
    if (edit.kind === "pre") return;
    let syntax = markdownLanguage.parser.parse(value).resolveInner(from, -1);
    while (syntax.parent) {
      if (["FencedCode", "CodeBlock", "InlineCode"].includes(syntax.name)) return;
      syntax = syntax.parent;
    }
    const before = value.slice(value.lastIndexOf("\n", from - 1) + 1, from);
    const after = value.slice(to);
    const applyEdit = (back: number, text: string, offset: number) => {
      event.preventDefault();
      live.change(value.slice(0, from - back) + text + after);
      requestAnimationFrame(() => {
        const cursor = from - back + offset;
        input.setSelectionRange(cursor, cursor);
        updateSelection(input);
      });
    };
    if (event.key === "Enter" && !event.shiftKey && from === to && (!after || after.startsWith("\n"))) {
      const list = markdownListBreak(before, settings.continueListOnEnter, settings.autoFormatLists);
      if (list) {
        const text = list.empty ? "" : "\n" + list.prefix;
        applyEdit(list.empty ? before.length : 0, text, text.length);
      }
      return;
    }
    if (event.key.length === 1) {
      const change = markdownTypingEdit(settings, before, value.slice(from, to), event.key, after);
      if (change) {
        applyEdit(change.back, change.text, change.cursor);
        return;
      }
      if (settings.autoCloseBrackets) {
        const closing = CLOSING_BRACKETS[event.key];
        if (closing && (from !== to || !after || /^[\s)\]}]/.test(after))) {
          applyEdit(0, event.key + value.slice(from, to) + closing, to - from + 1);
        } else if (from === to && /^[)\]}]$/.test(event.key) && after.startsWith(event.key)) {
          applyEdit(0, "", 1);
        }
      }
    }
  }

  return (
    <EditorContextMenu readInlineRange={() => {
      const input = ref.current;
      if (!input) return null;
      const { value, selectionStart: from, selectionEnd: to } = input;
      return {
        text: value.slice(from, to),
        replace: (text) => {
          if (ref.current !== input || input.value !== value) return;
          live.change(value.slice(0, from) + text + value.slice(to));
          requestAnimationFrame(() => {
            const cursor = from + text.length;
            input.focus({ preventScroll: true });
            input.setSelectionRange(cursor, cursor);
            updateSelection(input);
          });
        },
      };
    }}>
      <textarea
        ref={ref}
        className="markdown-live-input"
        data-document-line={edit.first}
        rows={1}
        value={value}
        onChange={(event) => {
          live.change(event.currentTarget.value);
          updateSelection(event.currentTarget);
        }}
        onSelect={(event) => updateSelection(event.currentTarget)}
        onBlur={(event) => {
          if (event.relatedTarget instanceof Element && event.relatedTarget.closest(".editor-workbar, [role='menu'], [role='dialog']")) return;
          live.close();
        }}
        onKeyDown={handleKey}
        aria-label={live.content.trim() ? `Markdown block starting on line ${edit.first}` : "Markdown editor"}
        placeholder={live.content.trim() ? undefined : "Write in Markdown…"}
        spellCheck={settings.spellCheck}
        wrap={settings.wordWrap ? "soft" : "off"}
        style={{ tabSize: settings.tabSize }}
        autoCorrect={settings.spellCheck && settings.suggestCorrectionsOnDoubleTap ? "on" : "off"}
        autoCapitalize={settings.autoPunctuation ? "sentences" : "off"}
      />
    </EditorContextMenu>
  );
}

export function InlineMarkdownEditor() {
  const tab = useEditorStore((s) => s.tabs.find(({ id }) => id === s.activeTabId));
  return tab ? <LiveDocument key={tab.id} id={tab.id} content={tab.content} /> : null;
}

function LiveDocument({ id, content }: { id: string; content: string }) {
  const settings = useEditorStore((s) => s.settings);
  const [edit, setEdit] = useState<Edit | null>(null);
  const sheet = useRef<HTMLElement>(null);
  const [expectedContent, setExpectedContent] = useState(content);
  if (content !== expectedContent) {
    setExpectedContent(content);
    if (edit) setEdit(null);
  }
  const source = edit?.source ?? content;
  useEffect(() => {
    const reset = (event: Event) => {
      if ((event as CustomEvent<string>).detail === id) setEdit(null);
    };
    document.addEventListener("markup-ai-note-edit", reset);
    return () => document.removeEventListener("markup-ai-note-edit", reset);
  }, [id]);

  function open(block: Block, textBeforeCaret?: string, atStart = false) {
    const current = useEditorStore.getState().tabs.find((tab) => tab.id === id)?.content ?? content;
    // Read the rendered snapshot when moving directly between blocks after a multiline edit.
    const lines = source.split("\n");
    const afterEdit = edit && block.first > edit.last;
    const shift = afterEdit ? current.length - edit.source.length : 0;
    const start = lines.slice(0, block.first - 1).reduce((offset, line) => offset + line.length + 1, 0) + shift;
    const end = block.kind === "end" || edit?.first === block.first
      ? current.length - (block.kind === "end" ? 0 : edit?.tail ?? 0)
      : Math.min(current.length, start + lines.slice(block.first - 1, block.last).join("\n").length);
    const lineShift = afterEdit ? current.slice(0, start).split("\n").length - block.first : 0;
    const value = current.slice(start, end);
    const text = textBeforeCaret?.trimEnd();
    const fragment = text?.split(/\s+/).slice(-3).join(" ");
    const match = fragment ? value.indexOf(fragment) : -1;
    const lastWord = fragment?.split(/\s+/).at(-1) ?? "";
    const wordMatch = lastWord ? value.indexOf(lastWord) : -1;
    const anchor = atStart || textBeforeCaret === "" ? 0 : match >= 0
      ? match + fragment!.length : wordMatch >= 0 ? wordMatch + lastWord.length : value.length;
    setEdit({
      ...block, first: block.first + lineShift, last: block.last + lineShift,
      source: current, start, tail: current.length - end, anchor,
    });
  }

  function openEnd() {
    const blocks = sheet.current?.querySelectorAll<HTMLElement>("[data-live-line]");
    const last = blocks?.[blocks.length - 1];
    const lastLine = source.split("\n").length;
    if (last && Number(last.dataset.liveLast) === lastLine) {
      open({ first: Number(last.dataset.liveLine), last: lastLine, kind: last.dataset.liveKind ?? "" });
    } else {
      open({ first: lastLine, last: lastLine, kind: "end" });
    }
  }

  const close = () => setEdit(null);
  const navigate = (direction: -1 | 1) => {
    const blocks = Array.from(sheet.current?.querySelectorAll<HTMLElement>("[data-live-line]") ?? []);
    const index = blocks.findIndex((block) => Number(block.dataset.liveLine) === edit?.first);
    const node = blocks[index < 0 ? blocks.length - 1 : index + direction];
    if (node) {
      open({ first: Number(node.dataset.liveLine), last: Number(node.dataset.liveLast), kind: node.dataset.liveKind ?? "" }, undefined, direction === 1);
      return true;
    }
    return false;
  };

  return (
    <div
      ref={(element) => {
        if (!element) return;
        const focus = () => {
          const input = useEditorStore.getState().inlineTextarea;
          if (input && element.contains(input)) input.focus({ preventScroll: true });
          else openEnd();
        };
        element.addEventListener("focus-live-markdown", focus);
        return () => element.removeEventListener("focus-live-markdown", focus);
      }}
      className="markdown-live-scroll markdown-reading-scroll flex-1 overflow-auto"
      tabIndex={-1}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("text/tab-id")) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "link";
        }
      }}
      onDrop={(event) => {
        const tabId = event.dataTransfer.getData("text/tab-id");
        if (!tabId) return;
        event.preventDefault();
        const state = useEditorStore.getState();
        if (state.inlineSelection) {
          state.insertNoteLink(tabId);
        } else {
          openEnd();
          requestAnimationFrame(() => useEditorStore.getState().insertNoteLink(tabId));
        }
      }}
    >
      <article ref={sheet} className="markdown-body markdown-reading-sheet markdown-live-sheet" style={markdownSheetStyle(settings)}>
        <LiveContext.Provider value={{ edit, open }}>
          <InputContext.Provider value={{
            content, close, navigate,
            backspace: () => {
              if (!edit || edit.start === 0) return false;
              const current = useEditorStore.getState().tabs.find((tab) => tab.id === id)?.content ?? content;
              const previous = Array.from(sheet.current?.querySelectorAll<HTMLElement>("[data-live-line]") ?? [])
                .findLast((block) => Number(block.dataset.liveLine) < edit.first);
              const first = Number(previous?.dataset.liveLine ?? edit.first);
              const start = previous ? edit.source.split("\n").slice(0, first - 1).reduce((sum, line) => sum + line.length + 1, 0) : edit.start - 1;
              if (current[edit.start - 1] !== "\n") return false;
              const next = current.slice(0, edit.start - 1) + current.slice(edit.start);
              setExpectedContent(next);
              useEditorStore.getState().updateContent(id, next);
              setEdit({ ...edit, first, start, kind: previous?.dataset.liveKind ?? edit.kind, anchor: edit.start - 1 - start });
              return true;
            },
            change: (value) => {
              if (!edit) return;
              const current = useEditorStore.getState().tabs.find((tab) => tab.id === id)?.content;
              if (current !== expectedContent) { setEdit(null); return; }
              const next = content.slice(0, edit.start) + value + content.slice(content.length - edit.tail);
              setExpectedContent(next);
              useEditorStore.getState().updateContent(id, next);
            },
          }}>
            <MarkdownPreview content={source} liveBlock={LiveBlock} />
            {edit?.kind === "end" ? <LiveInput edit={edit} /> : (
              <button type="button" className="markdown-live-end" onClick={openEnd} aria-label={source.trim() ? "Edit end of document" : "Write in Markdown"}>
                {!source.trim() && "Write in Markdown…"}
              </button>
            )}
          </InputContext.Provider>
        </LiveContext.Provider>
      </article>
    </div>
  );
}
