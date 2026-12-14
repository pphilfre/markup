"use client";

import { AccountTools } from "../account-tools";
import { useId, useRef, useState } from "react";
import {
  Check, ChevronDown, ChevronRight, Clock3, FileText, FileType, Folder, FolderOpen, FolderPlus,
  GitBranch, Home, Inbox, KanbanSquare, LogIn, LogOut, MoreHorizontal, Network, PenTool, Plus, SquareCheck, Trash2, Upload, X,
} from "lucide-react";
import { FileItem, FileTree, ProfileSelector } from "@/components/shell/file-tree";
import { getTabWorkspaceId, useEditorStore } from "@/lib/store";
import { requestWorkspaceImport } from "@/lib/workspace-file-import";
import { isTaskVisible } from "@/lib/projects";
import { useAuthState } from "@/components/convex-client-provider";
import { signIn, signOut } from "@/lib/tauri";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
  DropdownMenuLabel, DropdownMenuCheckboxItem,
  DropdownMenuRadioGroup, DropdownMenuRadioItem,
  DropdownMenuSub, DropdownMenuSubContent, DropdownMenuSubTrigger, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

const mainDestinations = [
  { page: "home", label: "Home", Icon: Home, shortcut: "Alt+Shift+1" },
  { page: "files", label: "Files", Icon: FileText, shortcut: null },
  { page: "recent", label: "Recent", Icon: Clock3, shortcut: "Alt+Shift+2" },
  { page: "tasks", label: "Tasks", Icon: SquareCheck, shortcut: "Alt+Shift+3" },
  { page: "unfiled", label: "Inbox", Icon: Inbox, shortcut: null },
  { page: "github", label: "GitHub repositories", Icon: GitBranch, shortcut: null },
] as const;

function useDestinations() {
  const order = useEditorStore(s => s.settings.sidebarOrder);
  return [...mainDestinations].sort((a,b) => {
    const rank = (page: string) => order?.includes(page) ? order.indexOf(page) : mainDestinations.length;
    return rank(a.page) - rank(b.page);
  });
}

export function SidebarPreferences() {
  const items = useDestinations();
  const hidden = useEditorStore(s => s.settings.hiddenDestinations) ?? [];
  const update = useEditorStore(s => s.updateSettings);
  function move(index: number, delta: number) {
    const next = items.map(item => item.page);
    next.splice(index + delta, 0, ...next.splice(index, 1));
    update({sidebarOrder: next});
  }
  return <fieldset className="grid gap-1 py-3 text-sm">
    <legend>Sidebar shortcuts</legend>
    {items.map(({page,label,Icon},index) => <div key={page} className="flex items-center gap-2">
      <label className="flex flex-1 items-center gap-2"><input type="checkbox" checked={!hidden.includes(page)}
        onChange={e => update({hiddenDestinations: e.target.checked ? hidden.filter(x => x !== page) : [...hidden,page]})}/>
        <Icon size={15}/>{label}</label>
      <button className="workspace-icon-button" aria-label={"Move "+label+" up"} disabled={!index} onClick={() => move(index,-1)}>↑</button>
      <button className="workspace-icon-button" aria-label={"Move "+label+" down"} disabled={index === items.length-1} onClick={() => move(index,1)}>↓</button>
    </div>)}
    <button className="workspace-text-button justify-self-start" onClick={() => update({sidebarOrder:[],hiddenDestinations:[]})}>Restore defaults</button>
  </fieldset>;
}

const fileTypes = [
  { type: "whiteboard", label: "Whiteboard", Icon: PenTool },
  { type: "mindmap", label: "Mind map", Icon: GitBranch },
  { type: "kanban", label: "Task board", Icon: KanbanSquare },
  { type: "pdf", label: "Import PDF", Icon: FileType },
] as const;

export function Navigator({
  onCreateProject,
  onNavigate,
  fileScope,
  onScopeChange,
}: {
  onCreateProject: () => void;
  onNavigate?: () => void;
  fileScope?: string;
  onScopeChange: (projectId: string) => void;
}) {
  const destinations = useDestinations();
  const hidden = useEditorStore(s => s.settings.hiddenDestinations);
  const data = useEditorStore((s) => s.projectData);
  const tabs = useEditorStore((s) => s.tabs);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const mode = useEditorStore((s) => s.viewMode);
  const navigation = useEditorStore((s) => s.navigation);
  const navigate = useEditorStore((s) => s.navigate);
  const showIcons = useEditorStore((s) => s.settings.showIconsInSidebar);
  const treeOnly = useEditorStore((s) => s.settings.fileTreeOnly);
  const iconTheme = useEditorStore((s) => s.settings.iconTheme);
  const hideExtensions = useEditorStore((s) => s.settings.hideMdExtensions || !s.settings.showFileExtensions);
  const { isAuthenticated, user } = useAuthState();
  const accountButton = useRef<HTMLButtonElement>(null);
  const accountName = [user?.firstName, user?.lastName].filter(Boolean).join(" ") || user?.email || "Account";
  const initials = accountName.split(/[\s@]+/).slice(0, 2).map((part) => part.charAt(0)).join("").toUpperCase();
  const [filesExpanded, setFilesExpanded] = useState(true);
  const [folderDraft, setFolderDraft] = useState<string | null>(null);
  const [draftWorkspace, setDraftWorkspace] = useState(workspaceId);
  if (draftWorkspace !== workspaceId) { setDraftWorkspace(workspaceId); setFolderDraft(null); }
  const folderTrigger = useRef<HTMLButtonElement>(null);
  const filesToggle = useRef<HTMLButtonElement>(null);
  const filesId = useId();
  const projects = Object.values(data.projects).filter(
    (project) => project.workspaceId === workspaceId && !project.archivedAt,
  );
  const scope = projects.find((project) => project.id === fileScope);
  const favourites = tabs.filter((tab) => tab.pinned && getTabWorkspaceId(tab) === workspaceId);
  const openTasks = Object.values(data.tasks).filter((task) =>
    task.workspaceId === workspaceId && task.status !== "done" && isTaskVisible(task, data),
  ).length;
  const go = (page: typeof navigation.page, projectId: string | null = null) => {
    navigate(page, projectId);
    onNavigate?.();
  };
  const chooseScope = (id: string) => {
    onScopeChange(id);
    setFilesExpanded(true);
    setFolderDraft(null);
  };
  const closeFolderDraft = () => {
    setFolderDraft(null);
    folderTrigger.current?.focus();
  };
  const openFolderDraft = () => {
    setFilesExpanded(true);
    setFolderDraft("");
  };
  return (
    <aside className="markup-navigator" data-tree-only={treeOnly || undefined} data-hide-navigation-icons={!showIcons || undefined} data-icon-theme={iconTheme} aria-label="Workspace navigation">
      <div className="navigator-brand">
        <div className="markup-wordmark">
          <span className="markup-symbol" aria-hidden="true">M</span>
          <span>Markup</span>
        </div>
        <div className="navigator-brand-actions">
          {isAuthenticated ? (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button ref={accountButton} className="navigator-account" aria-label="Account menu" title={accountName}>
                  <span aria-hidden><AccountTools fallback={initials}/></span>
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuLabel className="max-w-60 truncate">{accountName}</DropdownMenuLabel>
                <DropdownMenuItem onSelect={() => {
                  onNavigate?.();
                  document.dispatchEvent(new CustomEvent("open-settings", {
                    detail: { open: true, section: "user", trigger: accountButton.current },
                  }));
                }}>Account settings</DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => signOut(() => window.location.reload())}><LogOut /> Sign out</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          ) : (
            <button className="navigator-sign-in" onClick={() => signIn(() => window.location.reload())}>
              <LogIn size={15} aria-hidden /> Sign in
            </button>
          )}
          {onNavigate && (
            <button className="workspace-icon-button sidebar-close" aria-label="Close navigation" onClick={onNavigate}>
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
      </div>
      <div className="navigator-space-switcher"><ProfileSelector onWorkspaceChanged={onNavigate} /></div>
      <div className="navigator-scroll">
      {!treeOnly && <nav className="navigator-destinations" aria-label="Main destinations">
        {destinations.filter(item => !hidden?.includes(item.page)).map(({ page, label, Icon, shortcut }) => (
          <button key={page} aria-keyshortcuts={shortcut ?? undefined} onClick={() => go(page)} aria-current={!activeTabId && mode !== "graph" && navigation.page === page ? "page" : undefined}>
            <Icon size={17} aria-hidden />
            <span>{label}</span>
            {page === "tasks" && openTasks > 0 && <span className="navigator-task-count" aria-label={openTasks + " open tasks"}>{openTasks}</span>}
            {shortcut && <kbd aria-hidden title={shortcut}>{shortcut.replace("+Shift+", "+⇧")}</kbd>}
          </button>
        ))}

      </nav>}
      {!treeOnly && favourites.length > 0 && <details className="navigator-favourites" open>
        <summary><ChevronDown size={14} aria-hidden /> <span>Favourites</span></summary>
        <div className="navigator-favourites-list">
          {favourites.map((tab) => (
            <FileItem
              key={tab.id}
              favourite
              tab={tab}
              isActive={activeTabId === tab.id && mode !== "graph"}
              onSwitch={() => { useEditorStore.getState().openTab(tab.id); onNavigate?.(); }}
              onClose={() => useEditorStore.getState().deleteTab(tab.id)}
              hideMd={hideExtensions}
              mobile={Boolean(onNavigate)}
            />
          ))}
        </div>
      </details>}
      <section className="navigator-workspace" aria-label="Workspace files">
        <FileTree
          embedded
          mobile={Boolean(onNavigate)}
          onMobileClose={onNavigate}
          projectScope={scope?.id}
          itemsExpanded={filesExpanded}
          itemsId={filesId}
          onRequestFolder={openFolderDraft}
          renderHeader={(treeOptions) => (
            <>
        <div className="navigator-section-row">
          <button ref={filesToggle} className="navigator-section-toggle" aria-controls={filesId} aria-expanded={filesExpanded}
            title={scope?.name ?? "Workspace files"} onClick={() => {
              if (filesExpanded) setFolderDraft(null);
              setFilesExpanded(!filesExpanded);
            }}>
            {filesExpanded ? <ChevronDown size={14} aria-hidden /> : <ChevronRight size={14} aria-hidden />}
            <span>{scope?.name ?? "Workspace files"}</span>
          </button>
          <button className="workspace-icon-button" aria-label="New note in sidebar" title="New note" onClick={() => { useEditorStore.getState().requestCreateTab(scope?.folderId); onNavigate?.(); }}><FileText size={16} /></button>
          <button className="workspace-icon-button" aria-label="Import from device" title="Import from device" onClick={() => requestWorkspaceImport({ folderId: scope?.folderId })}><Upload size={16} /></button>
          <button ref={folderTrigger} className="workspace-icon-button" title="New folder" aria-label="New folder" onClick={openFolderDraft}><FolderPlus size={16} /></button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button className="workspace-icon-button" aria-label="File tree actions" title="File tree actions"><MoreHorizontal size={16} /></button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => { useEditorStore.getState().requestCreateTab(scope?.folderId); onNavigate?.(); }}><Plus /> New note</DropdownMenuItem>
              <DropdownMenuSub>
                <DropdownMenuSubTrigger><FileText /> Other file types</DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {fileTypes.map(({ type, label, Icon }) => (
                    <DropdownMenuItem key={type} onSelect={() => {
                      if (type === "pdf") requestWorkspaceImport({ folderId: scope?.folderId, pdfOnly: true });
                      else useEditorStore.getState().createProjectDocument(type, undefined, scope?.folderId);
                      onNavigate?.();
                    }}><Icon />{label}</DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
              <DropdownMenuItem onSelect={() => { go("github"); }}><GitBranch/> GitHub repositories</DropdownMenuItem>
              <DropdownMenuItem onSelect={onCreateProject}><Folder /> New project</DropdownMenuItem>
              <DropdownMenuSeparator />
              {treeOptions}
              <DropdownMenuSeparator />
              <DropdownMenuCheckboxItem checked={treeOnly} onCheckedChange={(fileTreeOnly) => useEditorStore.getState().updateSettings({ fileTreeOnly })}>
                File tree only
              </DropdownMenuCheckboxItem>
              {projects.length > 0 && (
                <DropdownMenuSub>
                  <DropdownMenuSubTrigger><FolderOpen /> Show files from</DropdownMenuSubTrigger>
                  <DropdownMenuSubContent>
                    <DropdownMenuRadioGroup value={scope?.id ?? ""} onValueChange={chooseScope}>
                      <DropdownMenuRadioItem value="">All files</DropdownMenuRadioItem>
                      {projects.map((project) => (
                        <DropdownMenuRadioItem key={project.id} value={project.id}>{project.name}</DropdownMenuRadioItem>
                      ))}
                    </DropdownMenuRadioGroup>
                  </DropdownMenuSubContent>
                </DropdownMenuSub>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {scope && filesExpanded && (
          <button className="navigator-clear-scope" onClick={() => {
            chooseScope("");
            filesToggle.current?.focus();
          }}><X size={13} aria-hidden /> Clear project filter</button>
        )}
        {folderDraft !== null && filesExpanded && (
          <form className="navigator-folder-form" onSubmit={(event) => {
            event.preventDefault();
            if (!folderDraft.trim()) return;
            useEditorStore.getState().createFolder(folderDraft.trim(), scope?.folderId);
            closeFolderDraft();
          }} onKeyDown={(event) => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            event.stopPropagation();
            closeFolderDraft();
          }}>
            <Folder size={15} aria-hidden />
            <input autoFocus aria-label="Folder name" placeholder="Folder name" maxLength={120}
              value={folderDraft} onChange={(event) => setFolderDraft(event.target.value)} />
            <button type="submit" className="workspace-icon-button" aria-label="Create folder" title="Create folder" disabled={!folderDraft.trim()}><Check size={15} /></button>
            <button type="button" className="workspace-icon-button" aria-label="Cancel new folder" title="Cancel" onClick={closeFolderDraft}><X size={15} /></button>
          </form>
        )}
            </>
          )}
        />
      </section>
      </div>
      <nav className="navigator-footer navigator-utilities" aria-label="Workspace tools">
        <button aria-current={mode === "graph" ? "page" : undefined} onClick={() => {
          useEditorStore.getState().setViewMode("graph");
          onNavigate?.();
        }}><Network size={15} /> Graph</button>
        <button aria-current={!activeTabId && mode !== "graph" && navigation.page === "trash" ? "page" : undefined}
          onClick={() => go("trash")}><Trash2 size={15} /> Trash</button>
      </nav>
    </aside>
  );
}
