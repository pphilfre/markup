"use client";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, ChevronDown, ChevronRight, List, Menu, PanelLeft, PanelRight, Pencil, Search, Sparkles, SquareX, Star, X, Settings } from "lucide-react";
import { useNavigationHistory } from "@/lib/use-navigation-history";
import { getTabWorkspaceId, useEditorStore, type Tab } from "@/lib/store";
import { RepositoryBrowser } from "../shell/repository-dialog";
import { titleWithoutExtension } from "@/lib/projects";
import { requestWorkspaceImport } from "@/lib/workspace-file-import";
import { getFolderPath, getFolderTrail } from "@/lib/document-links";
import { useAiChatStore } from "@/lib/ai-chat-store";
import { useLayoutSize } from "@/lib/use-layout-size";
import { getWorkbenchLayout, MIN_NAVIGATION_WIDTH } from "@/lib/workbench-layout";
import { AiChatPanel } from "@/components/shell/ai-chat-panel";
import { MainContent } from "@/components/shell/main-content";
import { SpotlightSearch } from "@/components/shell/spotlight-search";
import { ShareDialog } from "@/components/shell/share-dialog";
import { ExportDialog } from "@/components/shell/export-dialog";
import { PublishDialog } from "@/components/shell/publish-dialog";
import { OrgPanel } from "@/components/shell/org-panel";
import { ProfileSelector, TabFileIcon } from "@/components/shell/file-tree";
import { Navigator } from "./navigator";
import { CreateMenu, NewProjectDialog, ProjectPages } from "./project-pages";
import { TaskDrawer } from "./task-view";
import { DocumentActions, EditorToolbar } from "./editor-toolbar";
import { SaveStatus } from "./save-status";
import { DocumentContext } from "./document-inspector";
import { PaneResizeHandle } from "./pane-resize-handle";
import { DropdownMenu, DropdownMenuContent, DropdownMenuLabel, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { ContextMenu, ContextMenuContent, ContextMenuItem, ContextMenuSeparator, ContextMenuTrigger } from "@/components/ui/context-menu";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const destinations = { github: "GitHub repositories", home: "Home", files: "Files", recent: "Recent", tasks: "Tasks", unfiled: "Inbox", trash: "Trash", overview: "Project", notes: "Notes", resources: "Resources" };

export function AppShell() {
  const history = useNavigationHistory();
  const [newProject, setNewProject] = useState(false),
    [navigationOpen, setNavigationOpen] = useState(false);
  const [fileScopes, setFileScopes] = useState<Record<string, string>>({});
  const [renameId, setRenameId] = useState<string | null>(null);
  const [action, setAction] = useState<"share" | "export" | "publish" | null>(
    null,
  );
  const activeId = useEditorStore((s) => s.activeTabId),
    tabs = useEditorStore((s) => s.tabs),
    openIds = useEditorStore((s) => s.openTabIds),
    workspaceId = useEditorStore((s) => s.activeProfileId),
    mode = useEditorStore((s) => s.viewMode),
    sidebarOpen = useEditorStore((s) => s.fileTreeOpen);
  const fileTreeWidth = useEditorStore((s) => s.settings.fileTreeWidth);
  const setFileScope = (scope: string) =>
    setFileScopes((previous) => ({ ...previous, [workspaceId]: scope }));
  const sidebarPosition = useEditorStore((s) => s.settings.sidebarPosition);
  const project = useEditorStore((s) =>
    s.navigation.projectId
      ? s.projectData.projects[s.navigation.projectId]
      : null,
  );
  const aiOpen = useAiChatStore((s) => s.panelOpen),
    setAiOpen = useAiChatStore((s) => s.setPanelOpen);
  const folders = useEditorStore((s) => s.folders);
  const page = useEditorStore((s) => s.navigation.page);
  const folderId = useEditorStore((s) => s.navigation.folderId);
  const documentProject = useEditorStore((s) => {
    const id = activeId && s.projectData.documents[activeId]?.projectId;
    return id ? s.projectData.projects[id] : undefined;
  });
  const [inspectorOpen, setInspectorOpen] = useState<boolean | null>(null);
  const [navigationPreview, setNavigationPreview] = useState<number | null>(null);
  const { ref: shell, width } = useLayoutSize<HTMLDivElement>();
  const zoom = useEditorStore((s) => s.zoomLevel) / 100;
  const layout = getWorkbenchLayout(width, navigationPreview ?? fileTreeWidth, sidebarOpen);
  const navigationButton = useRef<HTMLButtonElement>(null);
  const inspectorButton = useRef<HTMLButtonElement>(null);
  const aiButton = useRef<HTMLButtonElement>(null);
  const afterInspectorClose = useRef<(() => void) | null>(null);
  const tabList = useRef<HTMLDivElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const documentActionsButton = useRef<HTMLButtonElement>(null);
  const [tabsOverflow, setTabsOverflow] = useState(false);
  const active = tabs.find((tab) => tab.id === activeId && getTabWorkspaceId(tab) === workspaceId);
  const currentProject = active ? documentProject : project;
  const projectOverview = !active && page === "overview" && Boolean(project);
  const showInspector = Boolean(active && mode !== "graph" && !aiOpen &&
    (inspectorOpen ?? (active.noteType === "note" && width >= 1240 && layout.inspectorCanDock)));
  const folderPath = mode === "graph"
    ? []
    : getFolderTrail(active?.folderId ?? (!active && page === "files" ? folderId : undefined), folders)
      .filter((folder) => folder.id !== currentProject?.folderId);
  const openFolder = !active && page === "files" ? folderPath.at(-1) : undefined;
  const parentFolders = openFolder ? folderPath.slice(0, -1) : folderPath;
  const showSuffix = useEditorStore(s => s.settings.showFileExtensions && !s.settings.hideMdExtensions);
  const currentLabel = mode === "graph" ? "Knowledge graph"
    : (active && !showSuffix ? titleWithoutExtension(active.title) : active?.title) ?? openFolder?.name ?? (projectOverview ? project?.name : destinations[page]);
  const opened = openIds.flatMap((id) => {
    const tab = tabs.find((tab) => tab.id === id);
    return tab && getTabWorkspaceId(tab) === workspaceId ? [tab] : [];
  });
  const hasSelectedTab = Boolean(active && mode !== "graph");
  const panelId = hasSelectedTab ? "workspace-document-panel" : undefined;
  const focusCurrentTab = () => {
    requestAnimationFrame(() => {
      const target = tabList.current?.querySelector<HTMLElement>('[role="tab"][tabindex="0"]');
      (target || searchButton.current)?.focus();
    });
  };
  const closeDocument = (id: string) => {
    useEditorStore.getState().closeTab(id);
    focusCurrentTab();
  };
  const closeAction = (open: boolean) => {
    if (open) return;
    setAction(null);
    requestAnimationFrame(() => (documentActionsButton.current ?? searchButton.current)?.focus());
  };
  const closeOtherDocuments = (id: string) => {
    const state = useEditorStore.getState();
    if (state.activeTabId && state.activeTabId !== id && mode !== "graph") state.openTab(id);
    for (const tab of opened) {
      if (tab.id !== id) state.closeTab(tab.id);
    }
    focusCurrentTab();
  };
  useEffect(() => {
    const projectHandler = () => setNewProject(true),
      share = () => setAction("share"),
      exp = () => setAction("export"),
      publish = () => setAction("publish");
    document.addEventListener("create-project", projectHandler);
    document.addEventListener("open-share", share);
    document.addEventListener("open-export", exp);
    document.addEventListener("open-publish", publish);
    return () => {
      document.removeEventListener("create-project", projectHandler);
      document.removeEventListener("open-share", share);
      document.removeEventListener("open-export", exp);
      document.removeEventListener("open-publish", publish);
    };
  }, []);
  useEffect(() => {
    const toggleNavigation = () => {
      if (layout.navigationIsDrawer) setNavigationOpen((open) => !open);
      else useEditorStore.getState().toggleFileTree();
    };
    document.addEventListener("toggle-workspace-navigation", toggleNavigation);
    return () => document.removeEventListener("toggle-workspace-navigation", toggleNavigation);
  }, [layout.navigationIsDrawer]);

  useEffect(() => {
    if (layout.navigationIsDrawer) return;
    const frame = requestAnimationFrame(() => {
      setNavigationOpen(false);
      setNavigationPreview(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [layout.navigationIsDrawer]);

  useEffect(() => {
    const list = tabList.current;
    if (!list) return;
    if (!hasSelectedTab) list.scrollLeft = 0;
    const updateEdges = () => {
      list.toggleAttribute("data-scrolled-start", list.scrollLeft > 1);
      list.toggleAttribute("data-scrolled-end", list.scrollLeft + list.clientWidth < list.scrollWidth - 1);
    };
    const measure = () => {
      setTabsOverflow(list.scrollWidth > list.clientWidth + 1);
      updateEdges();
      const activeTab = list.querySelector('[aria-selected="true"], [data-tab-rename]')?.closest(".workspace-tab");
      if (!activeTab) return;
      const bounds = list.getBoundingClientRect();
      const tabBounds = activeTab.getBoundingClientRect();
      if (tabBounds.right > bounds.right) list.scrollLeft += (tabBounds.right - bounds.right) / zoom;
      else if (tabBounds.left < bounds.left) list.scrollLeft -= (bounds.left - tabBounds.left) / zoom;
    };
    const observer = new ResizeObserver(measure);
    list.addEventListener("scroll", updateEdges, { passive: true });
    observer.observe(list);
    list.querySelectorAll(".workspace-tab").forEach((tab) => observer.observe(tab));
    return () => {
      observer.disconnect();
      list.removeEventListener("scroll", updateEdges);
    };
  }, [activeId, hasSelectedTab, openIds, renameId, zoom]);

  return (
    <div
      ref={shell}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        requestWorkspaceImport({ files: Array.from(event.dataTransfer.files) });
      }}
      className={`workspace-shell markup-workbench${sidebarPosition === "right" ? " workbench-sidebar-right" : ""}`}
    >
        <div
          className="workspace-desktop-sidebar"
          style={{ width: layout.navigationWidth }}
          hidden={layout.navigationIsDrawer || !sidebarOpen}
        >
          <Navigator onCreateProject={() => setNewProject(true)} fileScope={fileScopes[workspaceId]} onScopeChange={setFileScope} />
          <PaneResizeHandle
            className="workbench-sidebar-resize"
            label="Resize navigation"
            axis="x"
            value={layout.navigationWidth}
            min={MIN_NAVIGATION_WIDTH}
            max={layout.maxNavigationWidth}
            step={10}
            unitsPerPixel={(sidebarPosition === "right" ? -1 : 1) / zoom}
            onPreview={setNavigationPreview}
            onCommit={(next) => useEditorStore.getState().updateSettings({ fileTreeWidth: next })}
          />
        </div>
      <div className="workspace-main">
        <header className="workbench-header">
          {layout.navigationIsDrawer && <button
            ref={navigationButton}
            className="workspace-icon-button workbench-drawer-toggle"
            aria-label="Open workspace navigation"
            aria-haspopup="dialog"
            aria-expanded={navigationOpen}
            onClick={() => setNavigationOpen(true)}
          >
            <Menu size={19} />
          </button>}
          {!sidebarOpen && !layout.navigationIsDrawer && <div className="navigator-space-switcher collapsed-workspace"><ProfileSelector/></div>}
          <div className="workbench-history" role="group" aria-label="Navigation history">
            <button className="workspace-icon-button" aria-label="Go back" title="Go back (Alt+Left)" aria-keyshortcuts="Alt+ArrowLeft" disabled={!history.back} onClick={() => history.move("back")}><ArrowLeft size={17} /></button>
            <button className="workspace-icon-button" aria-label="Go forward" title="Go forward (Alt+Right)" aria-keyshortcuts="Alt+ArrowRight" disabled={!history.forward} onClick={() => history.move("forward")}><ArrowRight size={17} /></button>
          </div>
          <nav className="workbench-location" aria-label="Breadcrumb">
            {((currentProject && !projectOverview && mode !== "graph") || openFolder || parentFolders.length > 0) && (
            <div className="breadcrumb-ancestors">
            {currentProject && !projectOverview && mode !== "graph" && (
              <>
                <button title={currentProject.name} onClick={() => useEditorStore.getState().navigate("overview", currentProject.id)}>
                  {currentProject.name}
                </button>
                <ChevronRight size={12} aria-hidden />
              </>
            )}
            {openFolder && (
              <>
                <button onClick={() => useEditorStore.getState().navigate("files")}>Files</button>
                <ChevronRight size={12} aria-hidden />
              </>
            )}
            {parentFolders.map((folder) => (
              <span key={folder.id} className="breadcrumb-folder">
                <button title={folder.name} onClick={() => useEditorStore.getState().navigate("files", null, folder.id)}>
                  {folder.name}
                </button>
                <ChevronRight size={12} aria-hidden />
              </span>
            ))}
            </div>
            )}
            <span className="breadcrumb-current" aria-current="page" title={currentLabel}>
              {currentLabel}
            </span>
          </nav>
          <button
            ref={searchButton}
            className="workbench-search"
            aria-label="Search workspace"
            aria-keyshortcuts="Control+K Meta+K"
            onClick={() =>
              document.dispatchEvent(new CustomEvent("open-spotlight"))
            }
          >
            <Search size={16} aria-hidden />
            <span>Search workspace</span>
            <kbd aria-hidden>{typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd>
          </button>
          <div className="workbench-header-actions">
            <button
              ref={aiButton}
              className={"workspace-icon-button workbench-ai" + (aiOpen ? " is-active" : "")}
              aria-label="Markup AI"
              title="Markup AI"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen(!aiOpen)}
            >
              <Sparkles size={19} />
            </button>
            {!layout.navigationIsDrawer && <button
              className="workspace-icon-button workbench-sidebar-toggle"
              aria-label={sidebarOpen ? "Hide navigation" : "Show navigation"}
              aria-pressed={sidebarOpen}
              title="Toggle navigation (Alt+B)"
              onClick={() => useEditorStore.getState().toggleFileTree()}
            >
              <PanelLeft size={20} style={{ transform: sidebarPosition === "right" ? "scaleX(-1)" : undefined }}>
                {sidebarOpen && <path d="M4 3h5v18H4Q3 21 3 19V5Q3 3 4 3" stroke="none" fill="currentColor"/>}
              </PanelLeft>
            </button>}
            {active && mode !== "graph" && (
              <button
                ref={inspectorButton}
                className="workspace-icon-button workbench-inspector-toggle"
                aria-label="Document inspector"
                aria-pressed={showInspector}
                title={showInspector ? "Hide inspector" : "Show inspector"}
                onClick={() => {
                  if (aiOpen) setAiOpen(false);
                  setInspectorOpen(!showInspector);
                }}
              >
                <PanelRight size={20}>{showInspector && <path d="M15 3h5q1 0 1 2v14q0 2-2 2h-4Z" fill="currentColor" stroke="none"/>}</PanelRight>
              </button>
            )}
            <button className="workspace-icon-button workbench-settings" title="Settings (Alt+S)" aria-label="Settings" aria-haspopup="dialog"
              onClick={(event) => document.dispatchEvent(new CustomEvent("open-settings", {
                detail: { open: true, trigger: event.currentTarget },
              }))}>
              <Settings size={18} />
            </button>
            {hasSelectedTab && active && width >= 1000 && (
              <DocumentActions tab={active} trigger={documentActionsButton} onRename={() => setRenameId(active.id)}
                onAction={setAction} onClose={() => closeDocument(active.id)} labelled />
            )}
            <CreateMenu iconOnly />
          </div>
        </header>
        {opened.length > 0 && (
          <div className="workbench-tabbar">
            <div
              className="workspace-tabs"
              ref={tabList}
              role="tablist"
              aria-label="Open documents"
              onKeyDown={(event) => {
                if (!(event.target instanceof HTMLElement) || event.target.getAttribute("role") !== "tab") return;
                const buttons = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
                const index = buttons.indexOf(event.target as HTMLButtonElement);
                const destination = {
                  ArrowLeft: (index + buttons.length - 1) % buttons.length,
                  ArrowRight: (index + 1) % buttons.length,
                  Home: 0,
                  End: buttons.length - 1,
                }[event.key];
                if (destination === undefined) return;
                event.preventDefault();
                const nextTab = buttons[destination];
                nextTab?.click();
                requestAnimationFrame(() => nextTab?.focus());
              }}
            >
              {opened.map((tab, index) => (
                <DocumentTab
                  key={tab.id}
                  tab={tab}
                  active={hasSelectedTab && tab.id === activeId}
                  tabStop={hasSelectedTab ? tab.id === activeId : index === 0}
                  panelId={panelId}
                  location={getFolderPath(tab.folderId, folders)}
                  editing={renameId === tab.id}
                  onRename={() => setRenameId(tab.id)}
                  onEndRename={() => setRenameId(null)}
                  onClose={() => closeDocument(tab.id)}
                  onCloseOthers={opened.length > 1 ? () => closeOtherDocuments(tab.id) : undefined}
                />
              ))}
            </div>
            <div className="workbench-tab-actions">
            {opened.length > 1 && (tabsOverflow || width < 1000) && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="workspace-icon-button workbench-open-tabs" aria-label="List open documents" title="List open documents"><List size={17} /><ChevronDown size={12} /></button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="workbench-open-tabs-menu">
                  <DropdownMenuLabel>Open documents</DropdownMenuLabel>
                  <DropdownMenuRadioGroup value={hasSelectedTab ? activeId ?? "" : ""} onValueChange={(id) => useEditorStore.getState().openTab(id)}>
                  {opened.map((tab) => {
                    const location = getFolderPath(tab.folderId, folders);
                    return (
                      <DropdownMenuRadioItem key={tab.id} value={tab.id} className="open-document-option"
                        title={location ? `${tab.title} — ${location}` : tab.title}>
                        <TabFileIcon tab={tab} />
                        <span><strong>{showSuffix ? tab.title : titleWithoutExtension(tab.title)}</strong>{location && <small>{location}</small>}</span>
                      </DropdownMenuRadioItem>
                    );
                  })}
                  </DropdownMenuRadioGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
            {hasSelectedTab && active && (
              <>
                <button className="workspace-icon-button workbench-favourite"
                  aria-label={active.pinned ? "Remove from favourites" : "Add to favourites"}
                  aria-pressed={active.pinned}
                  title={active.pinned ? "Remove from favourites" : "Add to favourites"}
                  onClick={() => useEditorStore.getState().togglePin(active.id)}>
                  <Star size={16} />
                </button>
                {width < 1000 && <DocumentActions tab={active} trigger={documentActionsButton} onRename={() => setRenameId(active.id)}
                  onAction={setAction} onClose={() => closeDocument(active.id)} />}
              </>
            )}
            </div>
          </div>
        )}
        <div className="workbench-body">
          <div
            className="workspace-content"
            id={panelId}
            role={panelId ? "tabpanel" : undefined}
            aria-labelledby={panelId ? `document-tab-${activeId}` : undefined}
          >
            {mode === "graph" ? (
              <MainContent />
            ) : active ? (
              <>
                {active.noteType === "note" && <EditorToolbar />}
                <MainContent key={active.id} />
              </>
            ) : (
              <div className="workbench-page-scroll" key={workspaceId + ":" + page}>
                {page === "github" ? <RepositoryBrowser workspace={workspaceId}/> : <ProjectPages onCreateProject={() => setNewProject(true)} />}
              </div>
            )}
          </div>
          {showInspector && layout.inspectorCanDock && (
            <DocumentContext key={activeId} width={layout.inspectorWidth} onClose={() => setInspectorOpen(false)} />
          )}
        </div>
        <footer className="workbench-status">
          {active?.noteType === "note" && mode !== "graph" && (
            <>
              <span>{active.content.trim() ? active.content.trim().split(/\s+/).length.toLocaleString() : 0} words</span>
              <span className="workbench-status-type">Markdown</span>
            </>
          )}
          <SaveStatus compact />
        </footer>
      </div>
      <AiChatPanel docked={layout.aiCanDock} maxWidth={layout.maxAiWidth} zoom={zoom} trigger={aiButton} />
      <Dialog open={showInspector && !layout.inspectorCanDock} onOpenChange={(open) => { if (!open) setInspectorOpen(false); }}>
        <DialogContent
          placement="edge"
          className="workbench-inspector-dialog"
          showCloseButton={false}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            const action = afterInspectorClose.current;
            afterInspectorClose.current = null;
            if (action) action();
            else if (document.activeElement === document.body) inspectorButton.current?.focus();
          }}
        >
          <DialogTitle className="sr-only">Document inspector</DialogTitle>
          <DialogDescription className="sr-only">Outline, links and file properties.</DialogDescription>
          <DocumentContext
            key={activeId}
            onClose={() => setInspectorOpen(false)}
            onNavigate={(action) => {
              afterInspectorClose.current = action;
              setInspectorOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
      <SpotlightSearch />
      <TaskDrawer />
      <OrgPanel />
      <NewProjectDialog
        open={newProject}
        onClose={() => setNewProject(false)}
      />
      <Dialog open={layout.navigationIsDrawer && navigationOpen} onOpenChange={setNavigationOpen}>
        <DialogContent
          placement="edge"
          className="workspace-mobile-navigation"
          data-side={sidebarPosition}
          showCloseButton={false}
          onEscapeKeyDown={(event) => {
            if (event.target instanceof HTMLElement && event.target.closest(".navigator-folder-form")) event.preventDefault();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            if (!document.activeElement || document.activeElement === document.body) navigationButton.current?.focus();
          }}
        >
          <DialogHeader className="sr-only">
            <DialogTitle>Workspace navigation</DialogTitle>
            <DialogDescription className="sr-only">
              Browse your files, projects, and folders.
            </DialogDescription>
          </DialogHeader>
          <Navigator
            fileScope={fileScopes[workspaceId]}
            onScopeChange={setFileScope}
            onCreateProject={() => {
              setNavigationOpen(false);
              setNewProject(true);
            }}
            onNavigate={() => setNavigationOpen(false)}
          />
        </DialogContent>
      </Dialog>
      {action === "share" && (
        <ShareDialog open onOpenChange={closeAction} />
      )}
      {action === "export" && (
        <ExportDialog open onOpenChange={closeAction} />
      )}
      {action === "publish" && (
        <PublishDialog open onOpenChange={closeAction} />
      )}
    </div>
  );
}
function DocumentTab({ tab, active, tabStop, panelId, location, editing, onRename, onEndRename, onClose, onCloseOthers }: {
  tab: Tab; active: boolean; tabStop: boolean; panelId?: string; location: string; editing: boolean;
  onRename: () => void; onEndRename: () => void; onClose: () => void; onCloseOthers?: () => void;
}) {
  const tabButton = useRef<HTMLButtonElement>(null);
  const renameInput = useRef<HTMLInputElement>(null);
  const menuRename = useRef(false);
  const hideExtensions = useEditorStore((s) => s.settings.hideMdExtensions || !s.settings.showFileExtensions);
  const commit = (name: string) => {
    const value = name.trim();
    if (value) {
      const extension = {
        note: ".md",
        whiteboard: ".canvas",
        mindmap: ".mindmap",
        kanban: ".kanban",
        pdf: ".pdf",
      }[tab.noteType];
      useEditorStore
        .getState()
        .renameTab(tab.id, titleWithoutExtension(value) + extension);
    }
    onEndRename();
  };
  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => {
      renameInput.current?.focus();
      renameInput.current?.select();
    });
    return () => cancelAnimationFrame(frame);
  }, [editing]);
  return (
    <ContextMenu>
    <ContextMenuTrigger asChild>
    <div data-note-type={tab.noteType} className={`workspace-tab${active ? " active" : ""}`}>
      {editing ? (
        <input
          ref={renameInput}
          data-tab-rename
          id={`document-tab-${tab.id}`}
          aria-label="Rename document"
          defaultValue={titleWithoutExtension(tab.title)}
          onBlur={(event) => commit(event.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.nativeEvent.isComposing || (e.key !== "Enter" && e.key !== "Escape")) return;
            e.preventDefault();
            if (e.key === "Enter") commit(e.currentTarget.value);
            else onEndRename();
            requestAnimationFrame(() => tabButton.current?.focus());
          }}
        />
      ) : (
        <button
          ref={tabButton}
          id={`document-tab-${tab.id}`}
          role="tab"
          aria-selected={active}
          aria-controls={active ? panelId : undefined}
          aria-keyshortcuts="F2 Delete"
          aria-describedby={location ? `document-location-${tab.id}` : undefined}
          tabIndex={tabStop ? 0 : -1}
          onClick={() => useEditorStore.getState().openTab(tab.id)}
          onDoubleClick={onRename}
          onKeyDown={(event) => {
            if (event.key === "F2") {
              event.preventDefault();
              onRename();
            } else if (event.key === "Delete") {
              event.preventDefault();
              onClose();
            }
          }}
          title={location ? `${tab.title} — ${location}` : tab.title}
        >
          <TabFileIcon tab={tab} className="file-type-icon" />
          <span>{hideExtensions ? titleWithoutExtension(tab.title) : tab.title}</span>
        </button>
      )}
      {location && <span id={`document-location-${tab.id}`} className="sr-only">{location}</span>}
      <button
        className="workspace-tab-close"
        aria-label={`Close ${tab.title}`}
        title={`Close ${tab.title}`}
        tabIndex={tabStop ? 0 : -1}
        onClick={onClose}
      >
        <X size={12} />
      </button>
    </div>
    </ContextMenuTrigger>
    <ContextMenuContent aria-label="Document tab actions" onCloseAutoFocus={(event) => {
      if (!menuRename.current) return;
      menuRename.current = false;
      event.preventDefault();
      onRename();
    }}>
      <ContextMenuItem onSelect={() => { menuRename.current = true; }}><Pencil size={15} /> Rename document</ContextMenuItem>
      <ContextMenuItem variant={tab.pinned ? "destructive" : "default"} onSelect={() => useEditorStore.getState().togglePin(tab.id)}>
        <Star size={15} /> {tab.pinned ? "Remove from favourites" : "Add to favourites"}
      </ContextMenuItem>
      <ContextMenuSeparator />
      <ContextMenuItem onSelect={onClose}><X size={15} /> Close tab</ContextMenuItem>
      <ContextMenuItem disabled={!onCloseOthers} onSelect={onCloseOthers}><SquareX size={15} /> Close other tabs</ContextMenuItem>
    </ContextMenuContent>
    </ContextMenu>
  );
}
