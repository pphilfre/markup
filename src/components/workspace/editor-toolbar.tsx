"use client";
import { useRef, type RefObject } from "react";
import {
  CheckCheck, ChevronDown,
  Share2,
  FileOutput,
  MoreHorizontal,
  Globe,
  Trash2,
  FolderOpen,
  Pencil,
  X,
} from "lucide-react";
import { useEditorStore, type Tab, type ViewMode } from "@/lib/store";
import { EditorControls } from "./editor-controls";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
const editorModes: { id: ViewMode; label: string; description: string }[] = [
  { id: "inline", label: "Live", description: "Edit blocks inline as Markdown" },
  { id: "editor", label: "Source", description: "Edit the full Markdown source" },
  { id: "split", label: "Split", description: "Show source and preview together" },
  { id: "preview", label: "Preview", description: "Read the formatted document" },
];

export function EditorToolbar() {
  const view = useEditorStore((s) => s.viewMode);
  const setView = useEditorStore((s) => s.setViewMode);
  return (
    <div className="markdown-toolbar" data-reading={view === "preview" || undefined}>
      <div className="editor-modebar">
        <div className="editor-modes" role="group" aria-label="Editor view">
          {editorModes.map(({ id, label, description }) => (
            <button type="button" key={id} title={description} aria-pressed={view === id} onClick={() => setView(id)}>{label}</button>
          ))}
        </div>
      </div>
      {view !== "preview" && <EditorControls />}
    </div>
  );
}

export function DocumentActions({ tab, trigger, onRename, onClose, onAction, labelled = false }: {
  labelled?: boolean;
  tab: Tab;
  trigger: RefObject<HTMLButtonElement | null>;
  onRename: () => void;
  onClose: () => void;
  onAction: (action: "share" | "export" | "publish") => void;
}) {
  const projectId = useEditorStore((s) => s.projectData.documents[tab.id]?.projectId);
  const afterMenuClose = useRef<(() => void) | null>(null);
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button ref={trigger} className={labelled ? "workbench-document-options" : "workspace-icon-button"} title="Document actions" aria-label="Document actions">
          {labelled ? <>Actions <ChevronDown size={14} /></> : <MoreHorizontal size={17} />}
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="compact-actions" align="end" onCloseAutoFocus={(event) => {
        const action = afterMenuClose.current;
        afterMenuClose.current = null;
        if (!action) return;
        event.preventDefault();
        action();
      }}>
        <DropdownMenuItem onSelect={() => { afterMenuClose.current = onRename; }}><Pencil size={15} /> Rename document</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => useEditorStore.getState().navigate("files", null, tab.folderId ?? undefined)}>
          <FolderOpen size={15} /> Show in Files
        </DropdownMenuItem>
        {projectId && (
          <DropdownMenuItem onSelect={() => useEditorStore.getState().navigate("overview", projectId)}>
            <FolderOpen size={15} /> Open project
          </DropdownMenuItem>
        )}
        {tab.noteType === "note" && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => useEditorStore.getState().createTaskFromSelection(); }}>
            <CheckCheck size={15} /> Create task
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onAction("share"); }}><Share2 size={15} /> Share</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onAction("export"); }}><FileOutput size={15} /> Export</DropdownMenuItem>
        {tab.noteType === "note" && (
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => onAction("publish"); }}><Globe size={15} /> Publish</DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => { afterMenuClose.current = onClose; }}><X size={15} /> Close tab</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => useEditorStore.setState({ openTabIds: [], activeTabId: null }); }}><X size={15}/> Close all tabs</DropdownMenuItem>
        <DropdownMenuItem variant="destructive" onSelect={() => useEditorStore.getState().deleteTab(tab.id)}>
          <Trash2 size={15} /> Move to trash
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
