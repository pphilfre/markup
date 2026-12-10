"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import { FileText, PenTool, GitBranch, KanbanSquare, FileType } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { getTabWorkspaceId, useEditorStore, type Tab } from "@/lib/store";

const OPEN_LINK_PICKER_EVENT = "open-link-picker";
const DEFAULT_TITLE = "Link to file";
const DEFAULT_DESCRIPTION = "Select a file to link.";

type LinkPickerEntry = {
  id: string;
  title: string;
  displayTitle: string;
  noteType: Tab["noteType"];
};

type LinkPickerRequest = {
  onPick?: (tabId: string) => void;
  title?: string;
  description?: string;
};

function getDisplayTitle(title: string): string {
  return title.replace(/\.(md|canvas|mindmap|kanban|pdf)$/i, "");
}

function getTypeLabel(noteType: Tab["noteType"]): string {
  if (noteType === "whiteboard") return "Whiteboard";
  if (noteType === "mindmap") return "Mind map";
  if (noteType === "kanban") return "Board";
  if (noteType === "pdf") return "PDF";
  return "Note";
}

function getTypeIcon(noteType: Tab["noteType"]) {
  if (noteType === "whiteboard") return PenTool;
  if (noteType === "mindmap") return GitBranch;
  if (noteType === "kanban") return KanbanSquare;
  if (noteType === "pdf") return FileType;
  return FileText;
}

export function LinkPicker() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [onPickOverride, setOnPickOverride] = useState<((tabId: string) => void) | null>(null);
  const [dialogTitle, setDialogTitle] = useState(DEFAULT_TITLE);
  const [dialogDescription, setDialogDescription] = useState(DEFAULT_DESCRIPTION);
  const inputRef = useRef<HTMLInputElement>(null);
  const resultsId = useId();
  const [currentIndex, setCurrentIndex] = useState(0);

  const tabs = useEditorStore((s) => s.tabs);
  const activeProfileId = useEditorStore((s) => s.activeProfileId);
  const insertNoteLink = useEditorStore((s) => s.insertNoteLink);

  useEffect(() => {
    const handler = (event: Event) => {
      const detail = (event as CustomEvent<LinkPickerRequest>).detail;
      setOpen(true);
      setQuery("");
      setCurrentIndex(0);
      setOnPickOverride(() => detail?.onPick ?? null);
      setDialogTitle(detail?.title ?? DEFAULT_TITLE);
      setDialogDescription(detail?.description ?? DEFAULT_DESCRIPTION);
      queueMicrotask(() => inputRef.current?.focus());
    };
    document.addEventListener(OPEN_LINK_PICKER_EVENT, handler as EventListener);
    return () => document.removeEventListener(OPEN_LINK_PICKER_EVENT, handler as EventListener);
  }, []);

  const noteTabs = useMemo(() => {
    return tabs
      .filter((tab) => getTabWorkspaceId(tab) === activeProfileId)
      .map((tab) => ({
        id: tab.id,
        title: tab.title,
        displayTitle: getDisplayTitle(tab.title),
        noteType: tab.noteType,
      }));
  }, [tabs, activeProfileId]);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = q
      ? noteTabs.filter((tab) =>
          tab.displayTitle.toLowerCase().includes(q) || tab.title.toLowerCase().includes(q)
        )
      : noteTabs;
    return filtered.sort((a, b) => a.displayTitle.localeCompare(b.displayTitle));
  }, [noteTabs, query]);
  const activeIndex = Math.min(currentIndex, Math.max(0, results.length - 1));

  const handlePick = (tab: LinkPickerEntry) => {
    if (onPickOverride) {
      onPickOverride(tab.id);
    } else {
      insertNoteLink(tab.id);
    }
    setOpen(false);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        setOpen(nextOpen);
        if (!nextOpen) {
          setOnPickOverride(null);
          setDialogTitle(DEFAULT_TITLE);
          setDialogDescription(DEFAULT_DESCRIPTION);
        }
      }}
    >
      <DialogContent className="workflow-dialog">
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription className={dialogDescription === DEFAULT_DESCRIPTION ? "sr-only" : undefined}>{dialogDescription}</DialogDescription>
          <Input ref={inputRef} value={query} aria-label="Search files" placeholder="Search files…"
            className="mt-2" role="combobox" aria-autocomplete="list" aria-controls={resultsId}
            aria-expanded={results.length > 0}
            aria-activedescendant={results[activeIndex] ? resultsId + "-" + activeIndex : undefined}
            onChange={(event) => { setQuery(event.target.value); setCurrentIndex(0); }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || !results.length) return;
              if (event.key === "Enter") {
                event.preventDefault();
                handlePick(results[activeIndex]);
              } else if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const next = Math.max(0, Math.min(results.length - 1, activeIndex + (event.key === "ArrowDown" ? 1 : -1)));
                setCurrentIndex(next);
                document.getElementById(resultsId + "-" + next)?.scrollIntoView({ block: "nearest" });
              }
            }} />
        </DialogHeader>
        <div className="workflow-dialog-body popup-link-results" id={resultsId} role="listbox" aria-label="Files">
          {results.length === 0 ? <p className="popup-note" role="status">No matching files.</p> : results.map((tab, index) => {
            const Icon = getTypeIcon(tab.noteType);
            return (
              <button key={tab.id} id={resultsId + "-" + index} type="button" role="option"
                aria-selected={activeIndex === index} className="popup-preset-row"
                tabIndex={-1} onMouseMove={() => setCurrentIndex(index)} onClick={() => handlePick(tab)}>
                <Icon size={15} />
                <span className="min-w-0 flex-1 truncate text-sm">{tab.displayTitle}</span>
                <span className="popup-note">{getTypeLabel(tab.noteType)}</span>
              </button>
            );
          })}
        </div>
      </DialogContent>
    </Dialog>
  );
}
