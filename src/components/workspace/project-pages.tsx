"use client";
import { requestWorkspaceImport } from "@/lib/workspace-file-import";


import { useRef, useState, type FormEvent } from "react";
import {
  Star,
  CheckCheck,
  FileText,
  FolderOpen,
  GitBranch,
  KanbanSquare,
  MoreHorizontal,
  PenTool,
  Plus,
  RotateCcw,
  Search,
  Trash2,
  FileType,
  Upload,
} from "lucide-react";
import {
  getTabWorkspaceId,
  useEditorStore,
  type NoteType,
  type Tab,
} from "@/lib/store";
import { TabFileIcon, openAppearance } from "@/components/shell/file-tree";
import { titleWithoutExtension } from "@/lib/projects";
import { getFolderPath } from "@/lib/document-links";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  WorkbenchHome,
  ProjectOverviewV2,
  WorkspaceLibrary,
  TaskBoardsBar,
} from "./workbench-home";
import { TaskView } from "./task-view";

export const DOCUMENT_ICONS = {
  note: FileText,
  whiteboard: PenTool,
  mindmap: GitBranch,
  kanban: KanbanSquare,
  pdf: FileType,
};
export function CreateMenu({
  label = "New note",
  onCreated,
  iconOnly = false,
}: {
  label?: string;
  onCreated?: () => void;
  iconOnly?: boolean;
}) {
  const createDocument = useEditorStore((s) => s.createProjectDocument);
  const afterMenuClose = useRef<(() => void) | null>(null);
  const create = (type?: NoteType, template?: string) => {
    if (type === "pdf") requestWorkspaceImport({ pdfOnly: true });
    else createDocument(type, template);
    onCreated?.();
  };
  const createFromMenu = (type?: NoteType, template?: string) => {
    afterMenuClose.current = () => create(type, template);
  };
  return (
    <div className="workspace-create-menu">
      {!iconOnly && <Button size="sm" onClick={() => create()}>
        <Plus size={15} />
        {label}
      </Button>}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="sm"
            aria-label={iconOnly ? "Create document" : "More creation options"}
            title={iconOnly ? "Create document" : undefined}
            className={iconOnly ? "workbench-create-toggle" : "create-menu-more"}
          >
            {iconOnly ? <><Plus size={17} /><span>New</span></> : <MoreHorizontal size={16} />}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" onCloseAutoFocus={(event) => {
          const action = afterMenuClose.current;
          afterMenuClose.current = null;
          if (!action) return;
          event.preventDefault();
          action();
        }}>
          {iconOnly && <DropdownMenuItem onSelect={() => createFromMenu()}>
            <FileText size={15} /> New note
          </DropdownMenuItem>}
          {(["whiteboard", "mindmap", "kanban", "pdf"] as NoteType[]).map(
            (type) => {
              const Icon = DOCUMENT_ICONS[type];
              return (
                <DropdownMenuItem key={type} onSelect={() => createFromMenu(type)}>
                  <Icon size={15} />
                  {type === "kanban"
                    ? "Task board"
                    : type === "mindmap"
                      ? "Mind map"
                      : type === "pdf"
                        ? "Import PDF"
                        : "Whiteboard"}
                </DropdownMenuItem>
              );
            },
          )}
          <DropdownMenuItem onSelect={() => { afterMenuClose.current = () => requestWorkspaceImport(); }}><Upload size={15} /> Import files</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuSub>
            <DropdownMenuSubTrigger><FileText size={15} /> Note templates</DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem onSelect={() => createFromMenu("note", "brief")}>Project brief</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => createFromMenu("note", "meeting")}>Meeting notes</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => createFromMenu("note", "decision")}>Decision log</DropdownMenuItem>
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
export function NewProjectDialog({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const [name, setName] = useState("");
  const [brief, setBrief] = useState(true);
  const create = useEditorStore((s) => s.createProject);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (create(name, brief)) {
      setName("");
      onClose();
    }
  };
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <DialogContent className="workspace-project-dialog">
        <DialogHeader>
          <DialogTitle>New project</DialogTitle>
          <DialogDescription className="sr-only">Name the project and choose whether to include a brief.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="workspace-project-form">
          <label className="workspace-field">
            Project name
            <input
              autoFocus
              placeholder="e.g. Website refresh"
              maxLength={100}
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </label>
          <label className="workspace-checkbox">
            <input
              type="checkbox"
              checked={brief}
              onChange={(e) => setBrief(e.target.checked)}
            />
            Start with a project brief
          </label>
          <Button type="submit" disabled={!name.trim()}>
            Create project
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
export function ProjectPages({
  onCreateProject,
}: {
  onCreateProject: () => void;
}) {
  const navigation = useEditorStore((s) => s.navigation);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  if (navigation.page === "tasks")
    return (
      <div className="workspace-page workspace-page-wide">
        <PageHeading title="Tasks">
          <Button size="sm" onClick={() => useEditorStore.getState().createProjectDocument("kanban")}>
            <Plus size={15} /> New board
          </Button>
        </PageHeading>
        <TaskBoardsBar projectId={navigation.projectId} />
        <TaskView
          key={navigation.projectId ?? workspaceId}
          projectId={navigation.projectId ?? undefined}
        />
      </div>
    );
  if (navigation.page === "recent") return <RecentDocuments />;
  if (navigation.page === "trash") return <TrashPage />;
  if (navigation.page === "files" || navigation.page === "unfiled")
    return <WorkspaceLibrary key={workspaceId + ":" + navigation.page} inbox={navigation.page === "unfiled"} />;
  if (["notes", "resources"].includes(navigation.page))
    return <DocumentLibrary />;
  if (navigation.projectId)
    return <ProjectOverviewV2 key={navigation.projectId} />;
  return <WorkbenchHome onCreateProject={onCreateProject} />;
}
function RecentDocuments() {
  const tabs = useEditorStore((s) => s.tabs);
  const metadata = useEditorStore((s) => s.projectData.documents);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  const recent = tabs
    .filter((tab) => getTabWorkspaceId(tab) === workspaceId && metadata[tab.id]?.lastOpenedAt)
    .sort((a, b) => (metadata[b.id]?.lastOpenedAt ?? 0) - (metadata[a.id]?.lastOpenedAt ?? 0));
  return (
    <section className="workspace-page">
      <PageHeading title="Recent documents" description="Files you have opened in this workspace." />
      {recent.length ? <DocumentRows documents={recent} showProject showLastOpened /> : (
        <p className="workspace-muted-note">Open a file to see it here.</p>
      )}
    </section>
  );
}

export function PageHeading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="workspace-page-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      {children}
    </div>
  );
}
function DocumentLibrary() {
  const navigation = useEditorStore((s) => s.navigation);
  const data = useEditorStore((s) => s.projectData);
  const tabs = useEditorStore((s) => s.tabs);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState("updated");
  const title =
    navigation.page === "unfiled"
      ? "Unfiled"
      : navigation.page === "resources"
        ? "Resources"
        : "Notes";
  const documents = tabs
    .filter(
      (tab) =>
        getTabWorkspaceId(tab) === workspaceId &&
        (data.documents[tab.id]?.projectId ?? null) === navigation.projectId &&
        (navigation.page === "unfiled" ||
          (navigation.page === "notes"
            ? tab.noteType === "note"
            : tab.noteType !== "note")) &&
        `${tab.title} ${tab.tags.join(" ")} ${tab.noteType === "note" ? tab.content : ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    )
    .sort((a, b) =>
      sort === "name"
        ? a.title.localeCompare(b.title)
        : (data.documents[b.id]?.updatedAt ?? 0) -
          (data.documents[a.id]?.updatedAt ?? 0),
    );
  return (
    <div className="workspace-page">
      <PageHeading
        title={title}
        description={
          navigation.page === "unfiled"
            ? "Capture first. Organise when you’re ready."
            : navigation.page === "notes"
              ? "The thinking behind the work."
              : "Boards, canvases, and references for this project."
        }
      >
        <CreateMenu />
      </PageHeading>
      <div className="document-library-tools">
        <label className="workspace-search-field">
          <Search size={16} />
          <input
            placeholder={`Search ${title.toLowerCase()}…`}
            aria-label={`Search ${title.toLowerCase()}`}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <select
          className="workspace-select"
          aria-label="Sort documents"
          value={sort}
          onChange={(e) => setSort(e.target.value)}
        >
          <option value="updated">Last modified</option>
          <option value="name">Name</option>
        </select>
      </div>
      {documents.length ? (
        <DocumentRows documents={documents} showProject />
      ) : (
        <div className="workspace-empty-inline">
          <FolderOpen size={25} />
          <h3>{query ? "No matching documents" : "Nothing here yet"}</h3>
          <p>
            {query
              ? "Try a different word or clear your search."
              : "Create a note or move an existing document here."}
          </p>
        </div>
      )}
    </div>
  );
}
export function DocumentRows({
  documents,
  showProject = false,
  showLastOpened = false,
  selection,
}: {
  documents: Tab[];
  showProject?: boolean;
  showLastOpened?: boolean;
  selection?: { ids: ReadonlySet<string>; onChange: (id: string, checked: boolean) => void };
}) {
  const open = useEditorStore((s) => s.openTab);
  const showSuffix = useEditorStore(s => s.settings.showFileExtensions && !s.settings.hideMdExtensions);
  const assign = useEditorStore((s) => s.assignDocument);
  const remove = useEditorStore((s) => s.deleteTab);
  const pin = useEditorStore((s) => s.togglePin);
  const data = useEditorStore((s) => s.projectData);
  const folders = useEditorStore((s) => s.folders);
  return (
    <div className="document-list">
      {documents.map((tab) => {

        const meta = data.documents[tab.id];
        const project = meta?.projectId ? data.projects[meta.projectId] : null;
        const location = (selection ? project?.name : getFolderPath(tab.folderId, folders) || project?.name);
        const date = showLastOpened ? meta?.lastOpenedAt : meta?.updatedAt;
        return (
          <div key={tab.id} className="document-row" data-selected={selection?.ids.has(tab.id) || undefined}>
            {selection && <input className="document-row-check" type="checkbox" aria-label={`Select ${tab.title}`}
              checked={selection.ids.has(tab.id)} onChange={(event) => selection.onChange(tab.id, event.target.checked)} />}
            <TabFileIcon tab={tab} className="document-type-icon size-[18px]" />
            <button className="document-row-main" onClick={() => open(tab.id)}>
              <strong>{showSuffix ? tab.title : titleWithoutExtension(tab.title)}</strong>
              {showProject && (
                <span title={location}>
                  {location ||
                    (tab.noteType === "note"
                      ? "Note"
                      : tab.noteType === "kanban"
                        ? "Task board"
                        : tab.noteType === "mindmap"
                          ? "Mind map"
                          : tab.noteType === "pdf"
                            ? "PDF"
                            : "Whiteboard")}
                </span>
              )}
            </button>
            {tab.pinned && <span aria-label="Favourite" title="Favourite"><Star size={13} className="text-muted-foreground" aria-hidden /></span>}
            <span className="document-date">
              {date
                ? new Date(date).toLocaleDateString(undefined, {
                    month: "short",
                    day: "numeric",
                  })
                : ""}
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button
                  aria-label={`Options for ${tab.title}${showProject && location ? ` in ${location}` : ""}`}
                  className="workspace-icon-button"
                >
                  <MoreHorizontal size={17} />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => open(tab.id)}>
                  Open document
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => openAppearance(tab.id)}>Change icon and colour</DropdownMenuItem>
                <DropdownMenuItem variant={tab.pinned ? "destructive" : "default"} onClick={() => pin(tab.id)}>
                  {tab.pinned ? "Remove from favourites" : "Add to favourites"}
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                {Object.values(data.projects).some(({ workspaceId, archivedAt }) => workspaceId === getTabWorkspaceId(tab) && !archivedAt) && (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>Move to project</DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="library-destination-menu">
                      {project && <DropdownMenuItem onSelect={() => assign(tab.id, null)}>No project</DropdownMenuItem>}
                      {Object.values(data.projects)
                        .filter((destination) => destination.workspaceId === getTabWorkspaceId(tab) && !destination.archivedAt)
                        .map((destination) => (
                          <DropdownMenuItem key={destination.id} disabled={destination.id === project?.id}
                            onSelect={() => assign(tab.id, destination.id)}>
                            <span className="truncate">{destination.name}</span>
                          </DropdownMenuItem>
                        ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                )}
                {project?.archivedAt && <DropdownMenuItem variant="destructive" onSelect={() => assign(tab.id, null)}>Remove from project</DropdownMenuItem>}
                <DropdownMenuItem
                  variant="destructive"
                  onClick={() => remove(tab.id)}
                >
                  <Trash2 size={14} />
                  Move to trash
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        );
      })}
    </div>
  );
}
function TrashPage() {
  const data = useEditorStore((s) => s.projectData);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  const restore = useEditorStore((s) => s.restoreDocument);
  const purge = useEditorStore((s) => s.purgeDocument);
  const update = useEditorStore((s) => s.updateTask);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState("");
  const deleteTrigger = useRef<HTMLButtonElement>(null);
  const entries = Object.values(data.trash)
    .filter((entry) => getTabWorkspaceId(entry.document) === workspaceId)
    .sort((a, b) => b.deletedAt - a.deletedAt);
  const tasks = Object.values(data.tasks).filter(
    (task) => task.workspaceId === workspaceId && task.deletedAt,
  ).sort((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
  const confirming = confirmId ? entries.find((entry) => entry.id === confirmId) : undefined;
  return (
    <div className="workspace-page">
      <PageHeading
        title="Trash"
        description="Restore deleted documents and tasks."
      />
      <div className="file-operation-status"><span role="status">{feedback}</span></div>
      {!entries.length && !tasks.length && (
        <div className="workspace-empty-inline">
          <Trash2 size={25} />
          <h3>Nothing in the trash</h3>
          <p>Deleted documents and tasks will appear here.</p>
        </div>
      )}
      {entries.map((entry) => {
        const Icon = DOCUMENT_ICONS[entry.document.noteType] ?? FileText;
        return (
        <div key={entry.id} className="document-row">
          <Icon size={18} className="document-type-icon" aria-hidden />
          <div className="document-row-main">
            <strong>{titleWithoutExtension(entry.document.title)}</strong>
            <span>
              Deleted {new Date(entry.deletedAt).toLocaleDateString()}
            </span>
          </div>
          <button
            className="workspace-text-button"
            aria-label={`Restore ${entry.document.title}`}
            onClick={() => { restore(entry.id); setFeedback(`Restored ${entry.document.title}.`); }}
          >
            <RotateCcw size={14} />
            Restore
          </button>
          <button
            className="workspace-icon-button"
            aria-label={`Delete ${entry.document.title} permanently`}
            onClick={(event) => { deleteTrigger.current = event.currentTarget; setConfirmId(entry.id); }}
          >
            <Trash2 size={15} />
          </button>
        </div>
        );
      })}
      {tasks.map((task) => (
        <div key={task.id} className="document-row">
          <CheckCheck size={18} className="document-type-icon" aria-hidden />
          <div className="document-row-main">
            <strong>{task.title}</strong>
            <span>Task · Deleted {new Date(task.deletedAt!).toLocaleDateString()}</span>
          </div>
          <button
            className="workspace-text-button"
            aria-label={`Restore task ${task.title}`}
            onClick={() => { update(task.id, { deletedAt: null }); setFeedback(`Restored task ${task.title}.`); }}
          >
            <RotateCcw size={14} />
            Restore
          </button>
        </div>
      ))}
      <Dialog
        open={!!confirmId}
        onOpenChange={(open) => {
          if (!open) setConfirmId(null);
        }}
      >
        <DialogContent onCloseAutoFocus={(event) => {
          if (!deleteTrigger.current?.isConnected) return;
          event.preventDefault();
          deleteTrigger.current.focus();
        }}>
          <DialogHeader>
            <DialogTitle>Delete this document permanently?</DialogTitle>
            <DialogDescription>
              {confirming?.document.title} will be removed from Trash permanently.
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button autoFocus variant="outline" onClick={() => setConfirmId(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (confirming) {
                  purge(confirming.id);
                  setFeedback(`Deleted ${confirming.document.title} permanently.`);
                }
                setConfirmId(null);
              }}
            >
              Delete permanently
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
