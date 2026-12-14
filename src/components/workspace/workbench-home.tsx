"use client";
import { requestWorkspaceImport } from "@/lib/workspace-file-import";

import { useMemo, useRef, useState } from "react";
import {
  FileText,
  PenTool,
  GitBranch,
  KanbanSquare,
  FileType,
  Plus,
  FolderOpen,
  MoreHorizontal,
  Archive,
  Search,
  X,
  ChevronDown,
} from "lucide-react";
import { getTabWorkspaceId, useEditorStore, type NoteType } from "@/lib/store";
import { openAppearance } from "../shell/file-tree";
import { getFolderPath, getWorkspaceFolders } from "@/lib/document-links";
import {
  isTaskVisible,
  titleWithoutExtension,
  PROJECT_COLORS,
} from "@/lib/projects";
import { DocumentRows, CreateMenu } from "./project-pages";
import { TaskRow, TaskView } from "./task-view";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
const TYPES: { type: NoteType; title: string; Icon: typeof FileText }[] = [
  { type: "note", title: "Note", Icon: FileText },
  { type: "whiteboard", title: "Whiteboard", Icon: PenTool },
  { type: "mindmap", title: "Mind map", Icon: GitBranch },
  { type: "kanban", title: "Task board", Icon: KanbanSquare },
  { type: "pdf", title: "PDF", Icon: FileType },
];
function CaptureTypes() {
  const create = useEditorStore((s) => s.createProjectDocument);
  return (
    <div className="home-capture" role="group" aria-label="Create a file">
      {TYPES.map(({ type, title, Icon }) => (
        <button key={type} onClick={() => type === "pdf" ? requestWorkspaceImport({ pdfOnly: true }) : create(type)} aria-label={type === "pdf" ? "Import PDF" : `New ${title.toLowerCase()}`}>
          <Icon size={16} aria-hidden />
          <span>{type === "pdf" ? "Import PDF" : title}</span>
        </button>
      ))}
    </div>
  );
}

export function WorkbenchHome({
  onCreateProject,
}: {
  onCreateProject: () => void;
}) {
  const data = useEditorStore((s) => s.projectData),
    tabs = useEditorStore((s) => s.tabs),
    workspaceId = useEditorStore((s) => s.activeProfileId),
    navigate = useEditorStore((s) => s.navigate);
  const [archive, setArchive] = useState(false);
  const docs = tabs.filter((tab) => getTabWorkspaceId(tab) === workspaceId);
  const recent = docs.filter((tab) => data.documents[tab.id]?.lastOpenedAt)
    .sort(
      (a, b) =>
        (data.documents[b.id]?.lastOpenedAt ?? 0) -
        (data.documents[a.id]?.lastOpenedAt ?? 0),
    )
    .slice(0, 8);
  const pinned = docs.filter((tab) => tab.pinned).slice(0, 5);
  const projects = Object.values(data.projects).filter(
    (project) =>
      project.workspaceId === workspaceId && !!project.archivedAt === archive,
  );
  const due = Object.values(data.tasks)
    .filter(
      (task) =>
        task.workspaceId === workspaceId &&
        isTaskVisible(task, data) &&
        task.status !== "done" &&
        task.dueDate,
    )
    .sort((a, b) => a.dueDate!.localeCompare(b.dueDate!))
    .slice(0, 5);
  return (
    <div className="workspace-page workbench-home">
      <h1 className="sr-only">Home</h1>
      <CaptureTypes />
      <div className="home-content-grid">
        <div>
          {pinned.length > 0 && (
            <section>
              <div className="workspace-section-heading"><h2>Favourites</h2></div>
              <DocumentRows documents={pinned} showProject />
            </section>
          )}
          <section>
            <div className="workspace-section-heading">
              <h2>Recent files</h2>
              <button
                className="workspace-text-button"
                onClick={() => navigate("recent")}
              >
                View all recent
              </button>
            </div>
            {recent.length ? (
              <DocumentRows documents={recent} showProject showLastOpened />
            ) : (
              <div className="home-empty">
                <FileText size={18} aria-hidden />
                <p>Files you open appear here.</p>
              </div>
            )}
          </section>
        </div>
        <div>
          <section>
            <div className="workspace-section-heading">
              <h2>{archive ? "Archived projects" : "Projects"}</h2>
              {!archive && (
                <button className="workspace-text-button" onClick={onCreateProject}>
                  <Plus size={15} aria-hidden /> New project
                </button>
              )}
            </div>
            <div className="home-projects">
              {projects.map((project) => (
                <div key={project.id}>
                  <FolderOpen size={18} style={{ color: project.color }} />
                  <button onClick={() => navigate("overview", project.id)}>
                    {project.name}
                  </button>
                  {archive && (
                    <button
                      className="workspace-text-button"
                      onClick={() =>
                        useEditorStore
                          .getState()
                          .updateProject(project.id, { archivedAt: null })
                      }
                    >
                      Restore
                    </button>
                  )}
                </div>
              ))}
            </div>
            {!projects.length && (
              <div className="home-empty">
                <FolderOpen size={18} aria-hidden />
                <p>{archive ? "No archived projects." : "Group related files and tasks in a project."}</p>
              </div>
            )}
            <button
              className="workspace-text-button mt-4"
              onClick={() => setArchive(!archive)}
            >
              {archive ? "Active projects" : "Archived projects"}
            </button>
          </section>
          {due.length > 0 && (
            <section>
              <div className="workspace-section-heading"><h2>Due next</h2></div>
              {due.map((task) => (
                <TaskRow key={task.id} task={task} />
              ))}
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

export function ProjectOverviewV2() {
  const showSuffix = useEditorStore(s => s.settings.showFileExtensions && !s.settings.hideMdExtensions);
  const id = useEditorStore((s) => s.navigation.projectId),
    data = useEditorStore((s) => s.projectData),
    tabs = useEditorStore((s) => s.tabs),
    update = useEditorStore((s) => s.updateProject),
    navigate = useEditorStore((s) => s.navigate);
  const [settings, setSettings] = useState(false),
    [editingGoal, setEditingGoal] = useState(false);
  const project = id ? data.projects[id] : null;
  if (!project)
    return (
      <div className="workspace-page">
        <h1>Project unavailable</h1>
        <Button onClick={() => navigate("home")}>Home</Button>
      </div>
    );
  const docs = tabs.filter((tab) => data.documents[tab.id]?.projectId === id),
    boards = docs.filter((tab) => tab.noteType === "kanban");
  const tasks = Object.values(data.tasks).filter(
    (task) => task.projectId === id && isTaskVisible(task, data),
  );
  const progress = tasks.filter((task) => task.status === "in-progress");
  const overdue = tasks.filter(
    (task) =>
      task.status !== "done" &&
      task.dueDate &&
      task.dueDate < new Date().toLocaleDateString("en-CA"),
  );
  const attention = [
    ...new Map(
      [...overdue, ...progress].map((task) => [task.id, task]),
    ).values(),
  ].slice(0, 6);
  const recent = [...docs]
    .sort(
      (a, b) =>
        (data.documents[b.id]?.updatedAt ?? 0) -
        (data.documents[a.id]?.updatedAt ?? 0),
    )
    .slice(0, 8);
  return (
    <div className="workspace-page project-overview">
      <div className="workbench-page-title">
        <h1>{project.name}</h1>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              className="workspace-icon-button"
              aria-label="Project options"
            >
              <MoreHorizontal size={18} />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            <DropdownMenuItem onClick={() => setSettings(true)}>
              Project settings
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setEditingGoal(true)}>
              Edit project goal
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={() => {
                update(project.id, { archivedAt: Date.now() });
                navigate("home");
              }}
            >
              <Archive size={14} />
              Archive project
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {editingGoal ? (
        <label className="workspace-field project-goal">
          Project goal
          <textarea
            autoFocus
            defaultValue={project.description}
            rows={2}
            onBlur={(event) => {
              update(project.id, { description: event.target.value });
              setEditingGoal(false);
            }}
          />
        </label>
      ) : project.description ? (
        <button
          className="project-goal-text"
          onClick={() => setEditingGoal(true)}
        >
          {project.description}
        </button>
      ) : (
        <button
          className="workspace-text-button project-goal-empty"
          onClick={() => setEditingGoal(true)}
        >
          Add a project goal
        </button>
      )}
      <CaptureTypes />
      {boards.length > 0 && <div className="project-board-shortcuts">
        {boards.map((board) => (
          <button
            key={board.id}
            onClick={() => useEditorStore.getState().openTab(board.id)}
          >
            <KanbanSquare size={16} />
            {showSuffix ? board.title : titleWithoutExtension(board.title)}
          </button>
        ))}
      </div>}
      {attention.length > 0 && (
        <section>
          <h2>Needs attention</h2>
          {attention.map((task) => (
            <TaskRow key={task.id} task={task} />
          ))}
        </section>
      )}
      <div className="home-content-grid">
        <section>
          <div className="workspace-section-heading">
            <h2>Files</h2>
            <button className="workspace-text-button" onClick={() => navigate("files", project.id)}>
              View files
            </button>
          </div>
          {recent.length ? (
            <DocumentRows documents={recent} />
          ) : (
            <p className="workspace-muted-note">No files in this project</p>
          )}
        </section>
        <section>
          <div className="workspace-section-heading">
            <h2>Tasks</h2>
            <button
              className="workspace-text-button"
              onClick={() => navigate("tasks", project.id)}
            >
              All tasks ({tasks.length})
            </button>
          </div>
          <TaskView projectId={project.id} compact />
        </section>
      </div>
      <Dialog open={settings} onOpenChange={setSettings}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Project settings</DialogTitle>
            <DialogDescription className="sr-only">
              Edit the project name and colour.
            </DialogDescription>
          </DialogHeader>
          <label className="workspace-field">
            Name
            <input
              defaultValue={project.name}
              onBlur={(event) =>
                update(project.id, { name: event.target.value })
              }
            />
          </label>
          <div className="project-colors">
            {PROJECT_COLORS.map((color) => (
              <button
                key={color}
                style={{ background: color }}
                aria-label={`Colour ${color}`}
                aria-pressed={project.color === color}
                onClick={() => update(project.id, { color })}
              />
            ))}
          </div>
          <DialogFooter><Button onClick={() => setSettings(false)}>Done</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export function WorkspaceLibrary({ inbox = false }: { inbox?: boolean }) {
  const tabs = useEditorStore((s) => s.tabs),
    data = useEditorStore((s) => s.projectData),
    folders = useEditorStore((s) => s.folders),
    workspaceId = useEditorStore((s) => s.activeProfileId);
  const requestedFolderId = useEditorStore((s) => s.navigation.folderId);
  const projectId = useEditorStore((s) => s.navigation.projectId);
  const navigate = useEditorStore((s) => s.navigate);
  const workspaceFolders = useMemo(
    () => getWorkspaceFolders(folders, data.projects, workspaceId),
    [folders, data.projects, workspaceId],
  );
  const folderId = !inbox && workspaceFolders.some((folder) => folder.id === requestedFolderId) ? requestedFolderId : undefined;
  const [query, setQuery] = useState(""),
    [selection, setSelection] = useState({ folderId, workspaceId, ids: [] as string[] }),
    [type, setType] = useState("all"),
    [newFolder, setNewFolder] = useState<string | null>(null),
    [feedback, setFeedback] = useState<{ text: string; folderId?: string } | null>(null);
  const selectionMatches = selection.folderId === folderId && selection.workspaceId === workspaceId;
  if (!selectionMatches) setSelection({ folderId, workspaceId, ids: [] });
  const selected = new Set(selectionMatches ? selection.ids : []);
  const filterRef = useRef<HTMLInputElement>(null);
  const selectAllRef = useRef<HTMLButtonElement>(null);
  const moveTrigger = useRef<HTMLButtonElement>(null);
  const createFolderAfterMenu = useRef(false);
  const setSelected = (ids: string[]) => setSelection({ folderId, workspaceId, ids });
  const search = query.trim().toLowerCase();
  const folderOptions = useMemo(() => workspaceFolders.map((folder) => ({
    ...folder, path: getFolderPath(folder.id, workspaceFolders),
  })).sort((a, b) => a.path.localeCompare(b.path)), [workspaceFolders]);
  const docs = useMemo(() => {
    const projectFolderIds = new Set(Object.values(data.projects).map((project) => project.folderId));
    const inboxFolders = new Set(folders.filter((folder) =>
      !folder.parentId && folder.name === "Inbox" && !projectFolderIds.has(folder.id),
    ).map((folder) => folder.id));
    return tabs.filter((tab) =>
      getTabWorkspaceId(tab) === workspaceId &&
      (!folderId || tab.folderId === folderId) &&
      (!projectId || data.documents[tab.id]?.projectId === projectId) &&
      (!inbox || (!data.documents[tab.id]?.projectId &&
        (!tab.folderId || inboxFolders.has(tab.folderId)))) &&
      (type === "all" || tab.noteType === type) &&
      `${tab.title} ${tab.tags.join(" ")}`.toLowerCase().includes(search),
    );
  }, [tabs, workspaceId, inbox, data.documents, data.projects, folders, type, search, folderId, projectId]);
  const groups = useMemo(() => {
    const map = new Map<string, typeof docs>();
    for (const tab of docs) {
      const key = tab.folderId ?? "root";
      const group = map.get(key);
      if (group) group.push(tab);
      else map.set(key, [tab]);
    }
    return [...map].sort(([a], [b]) =>
      (getFolderPath(a, folders) || "Loose files").localeCompare(getFolderPath(b, folders) || "Loose files"),
    );
  }, [docs, folders]);
  const selectedFiles = docs.filter((tab) => selected.has(tab.id));
  const selectedIds = selectedFiles.map((tab) => tab.id);
  const allSelected = docs.length > 0 && selectedIds.length === docs.length;
  const hasFilters = Boolean(search || type !== "all");
  const projects = Object.values(data.projects).filter((project) => project.workspaceId === workspaceId && !project.archivedAt);
  const fileCount = (count: number) => `${count} ${count === 1 ? "file" : "files"}`;
  const focusFileTools = () => requestAnimationFrame(() => {
    const button = selectAllRef.current;
    if (moveTrigger.current) moveTrigger.current.focus();
    else if (button && !button.disabled) button.focus();
    else filterRef.current?.focus();
  });
  const move = (targetId: string, path: string) => {
    const moving = selectedFiles.filter((tab) => tab.folderId !== targetId);
    if (!moving.length) return;
    for (const tab of moving) useEditorStore.getState().moveTabToFolder(tab.id, targetId);
    setFeedback({ text: `Moved ${fileCount(moving.length)} to ${path}.`, folderId: targetId });
    setSelected([]);
  };
  const assign = (projectId: string) => {
    const project = data.projects[projectId];
    if (!project) return;
    for (const id of selectedIds) useEditorStore.getState().assignDocument(id, projectId);
    setFeedback({ text: `Assigned ${fileCount(selectedIds.length)} to ${project.name}.` });
    setSelected([]);
  };
  const clearFilters = () => {
    setQuery("");
    setType("all");
    setSelected([]);
  };
  return (
    <div className="workspace-page workspace-library">
      <div className="workbench-page-title">
        <h1>{inbox ? "Inbox" : "Files"}</h1>
        <div className="workspace-library-actions"><Button size="sm" variant="outline" onClick={() => requestWorkspaceImport({ folderId })}>Import files</Button><CreateMenu /></div>
      </div>
      <div className="document-library-tools workspace-file-filters">
        <div className="workspace-search-field">
          <Search size={15} aria-hidden />
          <input
            ref={filterRef}
            placeholder="Filter by name or tag"
            aria-label="Filter files"
            value={query}
            onChange={(event) => { setQuery(event.target.value); setSelected([]); setFeedback(null); }}
          />
          {query && <button type="button" aria-label="Clear file search" onClick={() => {
            setQuery("");
            setSelected([]);
            setFeedback(null);
            filterRef.current?.focus();
          }}><X size={14} aria-hidden /></button>}
        </div>
        {!inbox && (
          <select
            className="workspace-select"
            aria-label="Filter by folder"
            value={folderId ?? ""}
            onChange={(event) => {
              navigate("files", null, event.target.value || undefined);
              setSelected([]);
              setFeedback(null);
            }}
          >
            <option value="">All folders</option>
            {folderOptions.map((folder) => (
              <option key={folder.id} value={folder.id}>
                {folder.path}
              </option>
            ))}
          </select>
        )}
        <select
          className="workspace-select"
          aria-label="File type"
          value={type}
          onChange={(event) => { setType(event.target.value); setSelected([]); setFeedback(null); }}
        >
          <option value="all">All types</option>
          {TYPES.map((entry) => (
            <option key={entry.type} value={entry.type}>
              {entry.title}
            </option>
          ))}
        </select>
        <button
          ref={selectAllRef}
          className="workspace-text-button"
          disabled={!docs.length}
          onClick={() => { setSelected(allSelected ? [] : docs.map((tab) => tab.id)); setFeedback(null); }}
        >
          {allSelected ? "Clear selection" : "Select all"}
        </button>
      </div>
      {selectedIds.length > 0 && (
        <div className="file-bulk-actions">
          <strong aria-live="polite">{selectedIds.length} selected</strong>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button ref={moveTrigger} variant="outline" size="sm">Move to folder<ChevronDown size={13} aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="library-destination-menu" onCloseAutoFocus={(event) => {
              if (!createFolderAfterMenu.current) return;
              createFolderAfterMenu.current = false;
              event.preventDefault();
              setNewFolder("");
            }}>
              <DropdownMenuItem onSelect={() => { createFolderAfterMenu.current = true; }}><Plus size={15} aria-hidden />New folder…</DropdownMenuItem>
              {folderOptions.length > 0 && <DropdownMenuSeparator />}
              {folderOptions.map((folder) => (
                <DropdownMenuItem key={folder.id} disabled={selectedFiles.every((tab) => tab.folderId === folder.id)}
                  onSelect={() => { move(folder.id, folder.path); focusFileTools(); }}>
                  <span className="min-w-0 truncate" title={folder.path}>{folder.path}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
          {projects.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="sm">Assign to project<ChevronDown size={13} aria-hidden /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="library-destination-menu">
              {projects.map((project) => (
                <DropdownMenuItem key={project.id} onSelect={() => { assign(project.id); focusFileTools(); }}>
                  <span className="min-w-0 truncate">{project.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>}
          {!allSelected && <button className="workspace-text-button" onClick={() => { setSelected([]); selectAllRef.current?.focus(); }}>Clear selection</button>}
        </div>
      )}
      <Dialog open={newFolder !== null} onOpenChange={(open) => { if (!open) setNewFolder(null); }}>
        <DialogContent onCloseAutoFocus={(event) => {
          event.preventDefault();
          focusFileTools();
        }}>
          <DialogHeader>
            <DialogTitle>Move to a new folder</DialogTitle>
            <DialogDescription>Create a top-level folder for {fileCount(selectedIds.length)}.</DialogDescription>
          </DialogHeader>
          <form className="library-create-folder" onSubmit={(event) => {
            event.preventDefault();
            const name = newFolder?.trim();
            if (!name || !selectedIds.length) return;
            const folder = workspaceFolders.find((folder) => folder.name === name && !folder.parentId);
            move(folder?.id ?? useEditorStore.getState().createFolder(name), name);
            setNewFolder(null);
          }}>
            <label>Folder name<input className="workspace-select" value={newFolder ?? ""} onChange={(event) => setNewFolder(event.target.value)} /></label>
            <div><Button type="button" variant="outline" onClick={() => setNewFolder(null)}>Cancel</Button>
              <Button disabled={!newFolder?.trim() || !selectedIds.length}>Move files</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <div className="file-operation-status">
        <span role="status">{feedback?.text}</span>
        {feedback?.folderId && <button className="workspace-text-button" onClick={() => {
          clearFilters();
          navigate("files", null, feedback.folderId);
          setFeedback(null);
        }}>View folder</button>}
      </div>
      {groups.map(([folderId, items]) => (
        <section className="library-folder-group" key={folderId}>
          <h2>
            {folderId !== "root" ? <button aria-label={"Change colour of "+getFolderPath(folderId,folders)} onClick={() => openAppearance(folderId)}>
              <FolderOpen size={16} style={{color: folders.find(folder => folder.id === folderId)?.color}} />
            </button> : <FolderOpen size={16}/>}
            {getFolderPath(folderId, folders) || "Loose files"}
            <span>{items.length}</span>
          </h2>
          <DocumentRows documents={items} showProject selection={{ ids: selected, onChange: (id, checked) => {
            setSelected(checked ? [...selected, id] : [...selected].filter((selectedId) => selectedId !== id));
            setFeedback(null);
          } }} />
        </section>
      ))}
      {!docs.length && (
        <div className="workspace-empty-inline">
          <FolderOpen size={24} aria-hidden />
          <h3>{hasFilters ? "No matching files" : folderId ? "No files in this folder" : inbox ? "Inbox is clear" : "No files yet"}</h3>
          {hasFilters && (
            <button className="workspace-text-button" onClick={clearFilters}>Clear filters</button>
          )}
        </div>
      )}
    </div>
  );
}

export function TaskBoardsBar({ projectId }: { projectId: string | null }) {
  const showSuffix = useEditorStore(s => s.settings.showFileExtensions && !s.settings.hideMdExtensions);
  const tabs = useEditorStore((s) => s.tabs),
    folders = useEditorStore((s) => s.folders),
    data = useEditorStore((s) => s.projectData),
    workspaceId = useEditorStore((s) => s.activeProfileId);
  const boards = tabs.filter(
    (tab) =>
      tab.noteType === "kanban" &&
      getTabWorkspaceId(tab) === workspaceId &&
      (!projectId || data.documents[tab.id]?.projectId === projectId),
  );
  if (!boards.length) return null;
  return (
    <div className="project-board-shortcuts task-board-links">
      {boards.map((board) => {
        const location = getFolderPath(board.folderId, folders);
        const name = showSuffix ? board.title : titleWithoutExtension(board.title);
        return (
          <button key={board.id} onClick={() => useEditorStore.getState().openTab(board.id)}
            title={location || undefined} aria-label={location ? `${name} in ${location}` : undefined}>
            <KanbanSquare size={15} aria-hidden />
            {name}
          </button>
        );
      })}
    </div>
  );
}
