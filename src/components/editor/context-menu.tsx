"use client";

import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuSub,
  ContextMenuSubContent,
  ContextMenuSubTrigger,
  ContextMenuShortcut,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import { useEditorStore } from "@/lib/store";
import { readClipboardText, writeClipboardText } from "@/lib/clipboard";
import { Bold, Clipboard, Code, Copy, FileOutput, Italic, Scissors, Share2, SpellCheck, Strikethrough } from "lucide-react";

type EditableRange = { text: string; replace: (text: string) => void };

export function EditorContextMenu({ children, readInlineRange }: {
  children: React.ReactNode;
  readInlineRange?: () => EditableRange | null;
}) {
  const wrapSelection = useEditorStore((s) => s.wrapSelection);
  const editorView = useEditorStore((s) => s.editorView);
  const spellCheckEnabled = useEditorStore((s) => s.settings.spellCheck);
  const updateSettings = useEditorStore((s) => s.updateSettings);

  function readRange(): EditableRange | null {
    if (readInlineRange) return readInlineRange();
    if (!editorView) return null;
    const { doc, selection: { main: { from, to } } } = editorView.state;
    return {
      text: doc.sliceString(from, to),
      replace: (text) => {
        if (useEditorStore.getState().editorView !== editorView || editorView.state.doc !== doc) return;
        editorView.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
          userEvent: "input",
        });
        editorView.focus();
      },
    };
  }

  const handleCut = async () => {
    const range = readRange();
    if (!range?.text) return;
    try {
      await writeClipboardText(range.text);
      range.replace("");
    } catch {
      // Leave the selection intact when clipboard access is blocked.
    }
  };

  const handleCopy = async () => {
    const text = readRange()?.text;
    if (!text) return;
    try {
      await writeClipboardText(text);
    } catch {
      // Clipboard access may be blocked by the browser.
    }
  };

  const handlePaste = async () => {
    const range = readRange();
    if (!range) return;
    try {
      range.replace(await readClipboardText());
    } catch {
      // Leave the selection intact when clipboard access is blocked.
    }
  };

  return (
    <ContextMenu>
      <ContextMenuTrigger asChild>
        <div className="contents" onContextMenuCapture={(event) => {
          if (spellCheckEnabled && event.altKey) event.stopPropagation();
        }}>
          {children}
        </div>
      </ContextMenuTrigger>
      <ContextMenuContent aria-label="Editor actions">
        <ContextMenuItem onClick={handleCut}>
          <Scissors /> Cut
          <ContextMenuShortcut>Ctrl+X</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onClick={handleCopy}>
          <Copy /> Copy
          <ContextMenuShortcut>Ctrl+C</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onClick={handlePaste}>
          <Clipboard /> Paste
          <ContextMenuShortcut>Ctrl+V</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => wrapSelection("**", "**")}>
          <Bold /> Bold
          <ContextMenuShortcut>Ctrl+B</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onClick={() => wrapSelection("*", "*")}>
          <Italic /> Italic
          <ContextMenuShortcut>Ctrl+I</ContextMenuShortcut>
        </ContextMenuItem>
        <ContextMenuItem onClick={() => wrapSelection("~~", "~~")}>
          <Strikethrough /> Strikethrough
        </ContextMenuItem>
        <ContextMenuItem onClick={() => wrapSelection("`", "`")}>
          <Code /> Inline code
        </ContextMenuItem>
        {spellCheckEnabled && (
          <ContextMenuSub>
            <ContextMenuSubTrigger><SpellCheck /> Spelling</ContextMenuSubTrigger>
            <ContextMenuSubContent aria-label="Spelling">
              <ContextMenuLabel>Alt + right-click opens browser spelling suggestions.</ContextMenuLabel>
              <ContextMenuSeparator />
              <ContextMenuItem onSelect={() => updateSettings({ spellCheck: false })}>
                Disable spell check
              </ContextMenuItem>
            </ContextMenuSubContent>
          </ContextMenuSub>
        )}
        <ContextMenuSeparator />
        <ContextMenuItem onClick={() => document.dispatchEvent(new CustomEvent("open-share"))}>
          <Share2 /> Share note
        </ContextMenuItem>
        <ContextMenuItem onClick={() => document.dispatchEvent(new CustomEvent("open-export"))}>
          <FileOutput /> Export
        </ContextMenuItem>
      </ContextMenuContent>
    </ContextMenu>
  );
}
