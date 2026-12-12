"use client";
import { useRef } from "react";
import {
  Bold, Italic, Underline, Superscript, Subscript, Undo2, Redo2,
  ChevronDown, Strikethrough, Heading, List, ListOrdered, CheckSquare,
  Quote, Code2, Link, Image as ImageIcon, Table, MoreHorizontal, CheckCheck,
} from "lucide-react";
import { redo, undo } from "@codemirror/commands";
import { useEditorStore } from "@/lib/store";
import { useLayoutSize } from "@/lib/use-layout-size";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export function EditorControls() {
  const wrap = useEditorStore((s) => s.wrapSelection);
  const prefix = useEditorStore((s) => s.insertLinePrefix);
  const snippet = useEditorStore((s) => s.insertSnippet);
  const insertBlock = (markdown: string) => snippet(`\n\n${markdown}\n\n`);
  const view = useEditorStore((s) => s.editorView);
  const { ref: workbar, width } = useLayoutSize<HTMLDivElement>();
  const ranCommand = useRef(false);
  const compact = width < (view ? 490 : 425);
  const showInsertTools = width >= (view ? 730 : 660);
  const withSelection = (action: () => void) => {
    const state = useEditorStore.getState();
    if (state.editorView || state.inlineTextarea) {
      action();
      return;
    }
    const live = [...document.querySelectorAll<HTMLElement>(".markdown-live-scroll")].find((element) => element.clientWidth > 0);
    if (!live) return;
    live.dispatchEvent(new Event("focus-live-markdown"));
    const tabId = state.activeTabId;
    requestAnimationFrame(() => {
      if (useEditorStore.getState().activeTabId === tabId) action();
    });
  };
  const runMenuCommand = (action: () => void) => {
    ranCommand.current = true;
    withSelection(action);
  };
  const returnFocus = (event: Event) => {
    if (!ranCommand.current) return;
    ranCommand.current = false;
    event.preventDefault();
  };
  const linkDocument = () => document.dispatchEvent(new CustomEvent("open-link-picker"));
  const webLink = () => snippet("[$SEL](https://)");
  const createTask = () => useEditorStore.getState().createTaskFromSelection();
  const textTools = [
    { label: "Bold", Icon: Bold, action: () => wrap("**", "**") },
    { label: "Italic", Icon: Italic, action: () => wrap("*", "*") },
  ];
  const formattingTools = [
    { label: "Underline", Icon: Underline, action: () => wrap("<u>", "</u>") },
    { label: "Strikethrough", Icon: Strikethrough, action: () => wrap("~~", "~~") },
    { label: "Bullet list", Icon: List, action: () => prefix("- ") },
    { label: "Numbered list", Icon: ListOrdered, action: () => prefix("1. ") },
    { label: "Checklist", Icon: CheckSquare, action: () => prefix("- [ ] ") },
    { label: "Blockquote", Icon: Quote, action: () => prefix("> ") },
    { label: "Code block", Icon: Code2, action: () => insertBlock("```\n$SEL\n```") },
  ];
  const insertTools = [
    { label: "Superscript", Icon: Superscript, action: () => wrap("^", "^") },
    { label: "Subscript", Icon: Subscript, action: () => wrap("~", "~") },
    { label: "Image", Icon: ImageIcon, action: () => snippet("![$SEL](https://)") },
    { label: "Table", Icon: Table, action: () => insertBlock("| Heading | Heading |\n| --- | --- |\n| Cell | Cell |") },
  ];
  const overflowTools = [
    ...(compact ? formattingTools : []),
    ...(showInsertTools ? [] : insertTools),
  ];

  return (
    <div className="editor-workbar" ref={workbar} data-compact={compact || undefined}>
      <div className="editor-control-strip" role="group" aria-label="Formatting tools">
        {view && (
          <>
            <button title="Undo" aria-label="Undo" onMouseDown={(e) => e.preventDefault()} onClick={() => { undo(view); view.focus(); }}><Undo2 size={16} /></button>
            <button title="Redo" aria-label="Redo" onMouseDown={(e) => e.preventDefault()} onClick={() => { redo(view); view.focus(); }}><Redo2 size={16} /></button>
            <span className="editor-control-divider" aria-hidden />
          </>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button title="Heading level" aria-label="Heading level" className="editor-heading-control" onMouseDown={(e) => e.preventDefault()}>
              <Heading size={15} /><span>Heading</span><ChevronDown size={11} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" onCloseAutoFocus={returnFocus}>
            <DropdownMenuItem onSelect={() => runMenuCommand(() => prefix(""))}>Paragraph</DropdownMenuItem>
            {[1, 2, 3, 4, 5, 6].map((level) => (
              <DropdownMenuItem key={level} onSelect={() => runMenuCommand(() => prefix("#".repeat(level) + " "))}>
                <span className="w-7 font-medium">H{level}</span>Heading {level}
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
        {textTools.map(({ label, Icon, action }) => (
          <button key={label} title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => withSelection(action)}>
            <Icon size={16} />
          </button>
        ))}
        <span className="editor-control-divider editor-secondary-tool" aria-hidden />
        {formattingTools.map(({ label, Icon, action }) => (
          <button key={label} className="editor-secondary-tool" title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => withSelection(action)}>
            <Icon size={16} />
          </button>
        ))}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button title="Insert link" aria-label="Insert link" onMouseDown={(e) => e.preventDefault()}>
              <Link size={16} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent onCloseAutoFocus={returnFocus}>
            <DropdownMenuItem onSelect={() => runMenuCommand(linkDocument)}>Link a document</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => runMenuCommand(webLink)}>Web link</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
        {showInsertTools && (
          <>
            <span className="editor-control-divider" aria-hidden />
            {insertTools.map(({ label, Icon, action }) => (
              <button key={label} title={label} aria-label={label} onMouseDown={(e) => e.preventDefault()} onClick={() => withSelection(action)}>
                <Icon size={16} />
              </button>
            ))}
            <button className="editor-new-task" title="Create a task from selection, or add a new task" onMouseDown={(e) => e.preventDefault()} onClick={createTask}>
              <CheckCheck size={16} /><span>Task</span>
            </button>
          </>
        )}
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button title="More formatting options" aria-label="More formatting options" className="editor-overflow-menu" onMouseDown={(e) => e.preventDefault()}>
            <MoreHorizontal size={17} />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={returnFocus}>
          {overflowTools.length > 0 && (
            <>
              {overflowTools.map(({ label, Icon, action }) => (
                <DropdownMenuItem key={label} onSelect={() => runMenuCommand(action)}>
                  <Icon size={16} />{label}
                </DropdownMenuItem>
              ))}
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuItem onSelect={() => runMenuCommand(() => insertBlock("---"))}>Horizontal rule</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => runMenuCommand(() => wrap("$", "$"))}>Inline maths</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => runMenuCommand(() => insertBlock("$$\n$SEL\n$$"))}>Maths block</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => runMenuCommand(() => wrap("==", "=="))}>Highlight</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={createTask}><CheckCheck size={15} />New linked task</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
