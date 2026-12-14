"use client";

import { useEffect, useRef, useCallback } from "react";
import { Annotation, EditorState, Compartment, Transaction } from "@codemirror/state";
import { EditorView, ViewUpdate, keymap, lineNumbers, highlightActiveLine, highlightActiveLineGutter, drawSelection, rectangularSelection, highlightWhitespace } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap, indentWithTab } from "@codemirror/commands";
import { Prec } from "@codemirror/state";
import { deleteMarkupBackward, insertNewlineContinueMarkup, markdown, markdownLanguage } from "@codemirror/lang-markdown";
import { languages } from "@codemirror/language-data";
import { bracketMatching, indentOnInput, indentUnit, syntaxTree, foldGutter, foldKeymap, HighlightStyle, syntaxHighlighting } from "@codemirror/language";
import { searchKeymap, highlightSelectionMatches } from "@codemirror/search";
import { closeBrackets, closeBracketsKeymap } from "@codemirror/autocomplete";
import { tags } from "@lezer/highlight";
import { useEditorStore, type Settings } from "@/lib/store";
import { markdownListBreak, markdownTypingEdit } from "@/lib/markdown-typing";
import { darkTheme, darkHighlightStyle, lightTheme, lightHighlightStyle } from "./theme";
import { EditorContextMenu } from "./context-menu";

const fromStore = Annotation.define<boolean>();

function smartListKeymap(settings: Settings) {
  return Prec.high(keymap.of([{
    key: "Enter",
    run: (view) => {
      if (settings.autoFormatLists) return insertNewlineContinueMarkup(view);
      const { from, to } = view.state.selection.main;
      const line = view.state.doc.lineAt(from);
      if (from !== to || from !== line.to) return false;
      const next = markdownListBreak(line.text, settings.continueListOnEnter, settings.autoFormatLists);
      if (!next) return false;
      const insert = next.empty ? "" : "\n" + next.prefix;
      view.dispatch({
        changes: { from: next.empty ? line.from : from, to, insert },
        selection: { anchor: next.empty ? line.from : from + insert.length },
        userEvent: "input",
      });
      return true;
    },
  }, { key: "Backspace", run: deleteMarkupBackward }]));
}

// ── Plain Enter — always insert a newline (runs at low priority, after list handler) ──

function plainEnterKeymap() {
  return keymap.of([
    {
      key: "Enter",
      run: (view: EditorView) => {
        const { from, to } = view.state.selection.main;
        view.dispatch({
          changes: { from, to, insert: "\n" },
          selection: { anchor: from + 1 },
        });
        return true;
      },
    },
  ]);
}

export function MarkdownEditor({ onScroll }: { onScroll?: (fraction: number) => void } = {}) {
  const onScrollRef = useRef(onScroll);
  useEffect(() => { onScrollRef.current = onScroll; }, [onScroll]);
  const containerRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const settingsCompartment = useRef(new Compartment());

  const activeTabId = useEditorStore((s) => s.activeTabId);
  const tabs = useEditorStore((s) => s.tabs);
  const updateContent = useEditorStore((s) => s.updateContent);
  const setEditorView = useEditorStore((s) => s.setEditorView);
  const insertNoteLink = useEditorStore((s) => s.insertNoteLink);
  const theme = useEditorStore((s) => s.theme);
  const settings = useEditorStore((s) => s.settings);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const activeTab = tabs.find((t) => t.id === activeTabId);

  const onContentChange = useCallback(
    (tabId: string) =>
      EditorView.updateListener.of((update: ViewUpdate) => {
        if (update.docChanged && !update.transactions.every((tr) => tr.annotation(fromStore))) {
          updateContent(tabId, update.state.doc.toString());
        }
      }),
    [updateContent]
  );

  const handleDragOver = useCallback((event: React.DragEvent<HTMLDivElement>) => {
    if (event.dataTransfer.types.includes("text/tab-id")) {
      event.preventDefault();
      event.dataTransfer.dropEffect = "link";
    }
  }, []);

  const handleDrop = useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      const tabId = event.dataTransfer.getData("text/tab-id");
      if (!tabId) return;
      event.preventDefault();

      const view = viewRef.current;
      if (view) {
        const pos = view.posAtCoords({ x: event.clientX, y: event.clientY });
        if (pos != null) {
          view.dispatch({ selection: { anchor: pos } });
        }
        view.focus();
      }

      insertNoteLink(tabId);
    },
    [insertNoteLink]
  );

  const buildSettingsExtensions = useCallback((s: Settings, appearance: "dark" | "light") => [
    ...(appearance === "dark"
      ? [darkTheme, darkHighlightStyle]
      : [lightTheme, lightHighlightStyle]),
    EditorView.theme({
      "&": {
        fontFamily: s.fontFamily,
        fontSize: s.fontSize + "px",
      },
      ".cm-content": {
        lineHeight: String(s.lineHeight),
        letterSpacing: s.letterSpacing + "em",
        ...(s.maxLineWidth > 0 ? { maxWidth: s.maxLineWidth + "ch", margin: "0 auto" } : {}),
      },
      ".cm-scroller": {
        fontFamily: "inherit",
        paddingInline: "min(" + s.editorMargin + "px, 5vw)",
        paddingBlock: "24px 40px",
      },
      // Fix: scope code block highlighting so it doesn't bleed past the closing fence
      ".cm-line .tok-string": { color: "inherit" },
      ...(s.cursorAnimation === "none"
        ? { ".cm-cursor": { animationName: "none" } }
        : s.cursorAnimation === "smooth"
        ? { ".cm-cursor": { transition: "left 80ms ease, top 80ms ease" } }
        : {}),
    }),
    EditorView.contentAttributes.of({
      "aria-label": "Markdown source",
      spellcheck: s.spellCheck ? "true" : "false",
      autocorrect: s.spellCheck && s.suggestCorrectionsOnDoubleTap ? "on" : "off",
      autocomplete: s.spellCheck && s.suggestCorrectionsOnDoubleTap ? "on" : "off",
      autocapitalize: s.autoPunctuation ? "sentences" : "off",
    }),
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text.length !== 1 || view.composing || view.state.selection.ranges.length !== 1) return false;
      const node = syntaxTree(view.state).resolveInner(from, -1);
      for (let current: typeof node | null = node; current; current = current.parent) {
        if (["FencedCode", "CodeBlock", "InlineCode"].includes(current.name)) return false;
      }
      const line = view.state.doc.lineAt(from);
      const edit = markdownTypingEdit(s, view.state.sliceDoc(line.from, from), view.state.sliceDoc(from, to),
        text, view.state.sliceDoc(to, Math.max(to, line.to)));
      if (!edit) return false;
      view.dispatch({
        changes: { from: from - edit.back, to, insert: edit.text },
        selection: { anchor: from - edit.back + edit.cursor },
        userEvent: "input.type",
      });
      return true;
    }),
    EditorState.allowMultipleSelections.of(s.multiCursorSupport),
    ...(s.multiCursorSupport ? [rectangularSelection()] : []),
    ...(s.highlightMatchingBrackets ? [bracketMatching()] : []),
    ...(s.autoCloseBrackets ? [closeBrackets(), Prec.high(keymap.of(closeBracketsKeymap))] : []),
    ...(s.autoFormatLists ? [indentOnInput()] : []),
    ...(s.continueListOnEnter ? [smartListKeymap(s)] : []),
    indentUnit.of(s.convertTabsToSpaces ? " ".repeat(s.tabSize) : "\t"),
    ...(s.wordWrap ? [EditorView.lineWrapping] : []),
    ...(s.highlightCurrentLine ? [highlightActiveLine(), highlightActiveLineGutter()] : []),
    ...(s.showInvisibleCharacters ? [highlightWhitespace()] : []),
    syntaxHighlighting(
      HighlightStyle.define([
        { tag: tags.heading, color: s.accentColor },
      ])
    ),
    EditorState.tabSize.of(s.tabSize),
  ], []);

  useEffect(() => {
    const view = viewRef.current;
    if (!view) return;
    view.dispatch({
      effects: settingsCompartment.current.reconfigure(buildSettingsExtensions(settings, theme)),
    });
  }, [settings, theme, buildSettingsExtensions]);

  useEffect(() => {
    if (!containerRef.current || !activeTab) return;

    const s = settingsRef.current;

    if (viewRef.current) {
      viewRef.current.destroy();
      viewRef.current = null;
    }

    settingsCompartment.current = new Compartment();

    const formattingKeymap = keymap.of([
      {
        key: "Mod-b",
        run: (view: EditorView) => {
          const { from, to } = view.state.selection.main;
          const sel = view.state.sliceDoc(from, to);
          const text = `**${sel}**`;
          view.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + 2, head: from + 2 + sel.length },
          });
          return true;
        },
      },
      {
        key: "Mod-i",
        run: (view: EditorView) => {
          const { from, to } = view.state.selection.main;
          const sel = view.state.sliceDoc(from, to);
          const text = `*${sel}*`;
          view.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + 1, head: from + 1 + sel.length },
          });
          return true;
        },
      },
    ]);

    const state = EditorState.create({
      doc: activeTab.content,
      extensions: [
        lineNumbers(),
        drawSelection(),
        EditorView.editorAttributes.compute(["selection"], (state) => ({
          class: state.selection.ranges.some((range) => !range.empty) ? "cm-has-selection" : "",
        })),
        foldGutter(),
        highlightSelectionMatches(),
        history(),
        formattingKeymap,
        // Plain Enter at normal priority — ensures newline always works
        plainEnterKeymap(),
        keymap.of([
          ...defaultKeymap,
          ...historyKeymap,
          ...searchKeymap,
          ...foldKeymap,
          indentWithTab,
        ]),
        markdown({ base: markdownLanguage, codeLanguages: languages, addKeymap: false }),
        settingsCompartment.current.of(buildSettingsExtensions(s, useEditorStore.getState().theme)),
        onContentChange(activeTab.id),
      ],
    });

    const view = new EditorView({
      state,
      parent: containerRef.current,
    });

    viewRef.current = view;
    setEditorView(view);
    if (!navigator.maxTouchPoints && !/Mac/.test(navigator.platform)) view.focus();

    let scrollHandler: (() => void) | null = null;
    if (onScroll) {
      const scroller = containerRef.current.querySelector(".cm-scroller") as HTMLElement | null;
      if (scroller) {
        scrollHandler = () => {
          const max = scroller.scrollHeight - scroller.clientHeight;
          const fraction = max > 0 ? scroller.scrollTop / max : 0;
          onScrollRef.current?.(fraction);
        };
        scroller.addEventListener("scroll", scrollHandler, { passive: true });
      }
    }

    // Capture ref for cleanup
    const container = containerRef.current;

    return () => {
      if (scrollHandler) {
        const scroller = container?.querySelector(".cm-scroller") as HTMLElement | null;
        scroller?.removeEventListener("scroll", scrollHandler);
      }
      view.destroy();
      viewRef.current = null;
      setEditorView(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab?.id]);

  useEffect(() => {
    const view = viewRef.current;
    const id = activeTab?.id;
    if (!view || !id) return;
    const stored = useEditorStore.getState().tabs.find((tab) => tab.id === id)?.content;
    if (stored === undefined) return;
    const latest = stored.replace(/\r\n?/g, "\n");
    const current = view.state.doc.toString();
    if (latest === current) return;
    let from = 0;
    let to = current.length;
    let newEnd = latest.length;
    while (from < to && from < newEnd && current[from] === latest[from]) from++;
    while (to > from && newEnd > from && current[to - 1] === latest[newEnd - 1]) {
      to--;
      newEnd--;
    }
    view.dispatch({
      changes: { from, to, insert: latest.slice(from, newEnd) },
      annotations: [Transaction.addToHistory.of(false), fromStore.of(true)],
    });
  }, [activeTab?.content, activeTab?.id]);

  if (!activeTab) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <div className="flex flex-col items-center gap-3">
          <p className="text-sm">No tab open</p>
          <p className="text-xs text-muted-foreground/60">
            Press{" "}
            <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-[10px]">
              Alt+T
            </kbd>{" "}
            to create a new tab
          </p>
        </div>
      </div>
    );
  }

  return (
    <EditorContextMenu>
      <div
        ref={containerRef}
        onDragOver={handleDragOver}
        onDrop={handleDrop}
        className="min-h-0 flex-1 overflow-hidden [&_.cm-editor]:h-full [&_.cm-editor]:outline-none"
      />
    </EditorContextMenu>
  );
}
