import { applyLinePrefix } from "./markdown-format";
import { create } from "zustand";
import { subscribeWithSelector } from "zustand/middleware";
import { EditorView } from "@codemirror/view";
import { getCaptureContext, getCaptureFolder, projectSlice, type CaptureContext, type ProjectSlice } from "./project-actions";
import { applyBoardContent, DEFAULT_BOARD_COLUMNS, defaultDocumentMeta, migrateProjectData, parseProjectData, type DocumentSnapshot, type ProjectData, type Navigation } from "./projects";
import { setLocalSaveState } from "./save-state";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ViewMode = "editor" | "split" | "preview" | "graph" | "whiteboard" | "mindmap" | "kanban" | "pdf" | "inline";
export type Theme = "dark" | "light";
export type ThemeMode = "light" | "dark" | "system" | "solarized-light" | "nord-dark" | "catppuccin-mocha" | "catppuccin-latte" | "gruvbox-dark" | "gruvbox-light" | "tokyo-night" | "everforest-light" | "uwu";
export type NoteType = "note" | "whiteboard" | "mindmap" | "kanban" | "pdf";
export type NoteTemplateId = "blank" | "todo" | "calendar" | "moodboard";
export type TabOrigin = "online" | "local";

interface NoteTemplateDefinition {
  id: NoteTemplateId;
  label: string;
  description: string;
  titlePrefix: string;
  content: string;
}

export const NOTE_TEMPLATES: NoteTemplateDefinition[] = [
  {
    id: "blank",
    label: "Blank Note",
    description: "Start from an empty markdown file.",
    titlePrefix: "Untitled",
    content: "",
  },
  {
    id: "todo",
    label: "Todo List",
    description: "Track daily tasks and priorities.",
    titlePrefix: "Todo",
    content: `# Todo List

## Today
- [ ] Top priority
- [ ] Second priority
- [ ] Quick win

## This Week
- [ ]
- [ ]

## Notes
-`,
  },
  {
    id: "calendar",
    label: "Calendar",
    description: "Plan your month and upcoming events.",
    titlePrefix: "Calendar",
    content: `# Calendar

## Month Overview
| Mon | Tue | Wed | Thu | Fri | Sat | Sun |
| --- | --- | --- | --- | --- | --- | --- |
|     |     |     |     |     |     |     |
|     |     |     |     |     |     |     |
|     |     |     |     |     |     |     |
|     |     |     |     |     |     |     |
|     |     |     |     |     |     |     |

## Upcoming
-`,
  },
  {
    id: "moodboard",
    label: "Moodboard",
    description: "Collect visual direction, palette, and references.",
    titlePrefix: "Moodboard",
    content: `# Moodboard

## Vision
- Theme:
- Keywords:

## Color Palette
- Primary:
- Secondary:
- Accent:

## Inspiration
- [Reference 1](https://)
- [Reference 2](https://)

## Notes
-`,
  },
];

function getTemplate(templateId: NoteTemplateId): NoteTemplateDefinition {
  return NOTE_TEMPLATES.find((t) => t.id === templateId) ?? NOTE_TEMPLATES[0];
}

export interface CustomThemeColors {
  background?: string;
  foreground?: string;
  sidebar?: string;
  sidebarForeground?: string;
  popover?: string;
  popoverForeground?: string;
  border?: string;
  muted?: string;
  mutedForeground?: string;
  accent?: string;
  accentForeground?: string;
  primary?: string;
  primaryForeground?: string;
}

export interface Tab {
  id: string;
  title: string;
  content: string;
  workspaceId?: string;
  folderId: string | null; // null = root
  tags: string[]; // user-defined tags
  pinned: boolean;
  noteType: NoteType;
  customIcon?: string;  // lucide icon name
  iconColor?: string;   // hex color
  origin?: TabOrigin;
}

export interface Folder {
  id: string;
  name: string;
  color: string; // hex colour
  parentId: string | null;
  sortOrder: number;
}

function normalizeFolderSortOrders(folders: Folder[]): Folder[] {
  const byParent = new Map<string | null, Folder[]>();
  for (const folder of folders) {
    const key = folder.parentId ?? null;
    const list = byParent.get(key) ?? [];
    list.push(folder);
    byParent.set(key, list);
  }

  const nextSortOrder = new Map<string, number>();
  for (const list of byParent.values()) {
    const sorted = [...list].sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));
    sorted.forEach((folder, idx) => {
      nextSortOrder.set(folder.id, idx);
    });
  }

  return folders.map((folder) => {
    const normalizedParentId = folder.parentId ?? null;
    const sortOrder = nextSortOrder.get(folder.id);
    if (sortOrder === undefined) return { ...folder, parentId: normalizedParentId };
    if (folder.parentId === normalizedParentId && folder.sortOrder === sortOrder) return folder;
    return {
      ...folder,
      parentId: normalizedParentId,
      sortOrder,
    };
  });
}

function isFolderAncestor(
  folders: Folder[],
  ancestorId: string,
  childParentId: string | null
): boolean {
  if (!childParentId) return false;
  const parentById = new Map(folders.map((f) => [f.id, f.parentId]));
  let current: string | null = childParentId;
  while (current) {
    if (current === ancestorId) return true;
    current = parentById.get(current) ?? null;
  }
  return false;
}

export type WorkspacePresetId = "personal" | "work" | "school" | "custom";

export interface Profile {
  id: string;
  name: string;
  color: string;
  preset: WorkspacePresetId;
}

export interface Settings {
  fontFamily: string;
  fontSize: number; // px
  lineHeight: number;
  tabSize: number;
  editorMargin: number; // px horizontal padding
  accentColor: string; // hex
  hideMdExtensions: boolean;
  // Typography
  letterSpacing: number; // em
  maxLineWidth: number; // ch, 0 = unlimited
  showInvisibleCharacters: boolean;
  // Markdown
  autoCloseBrackets: boolean;
  autoCloseMarkdownFormatting: boolean;
  autoFormatLists: boolean;
  continueListOnEnter: boolean;
  spellCheck: boolean;
  autoPunctuation: boolean;
  suggestCorrectionsOnDoubleTap: boolean;
  smartQuotes: boolean;
  smartDashes: boolean;
  convertTabsToSpaces: boolean;
  // Editing
  wordWrap: boolean;
  highlightCurrentLine: boolean;
  highlightMatchingBrackets: boolean;
  cursorAnimation: "smooth" | "blink" | "none";
  multiCursorSupport: boolean;
  // Appearance - Theme
  themeMode: ThemeMode;
  customThemeColors: CustomThemeColors;
  // Appearance - UI
  sidebarPosition: "left" | "right";
  sidebarWidth: number; // px
  compactMode: boolean;
  showIconsInSidebar: boolean;
  sidebarOrder?: string[];
  hiddenDestinations?: string[];
  fileTreeOnly: boolean;
  showFileExtensions: boolean;
  iconTheme: "default" | "minimal" | "colorful";
  promptForTemplateOnNewFile: boolean;
  // Appearance - Editor Look
  codeBlockTheme: "github" | "monokai" | "dracula" | "nord" | "one-dark" | "solarized";
  headingStyle: "default" | "underlined" | "bordered" | "highlighted";
  linkStyle: "default" | "underlined" | "colored" | "button";
  checkboxStyle: "default" | "rounded" | "filled" | "minimal";
  // Custom fonts
  customFontFamily: string | null;
  // Panel sizes (px) — persisted, desktop only
  fileTreeWidth: number;
  splitRatio: number; // 0–1, fraction for editor in split view
}

export const DEFAULT_SETTINGS: Settings = {
  fontFamily: "var(--font-geist-mono), ui-monospace, monospace",
  fontSize: 16,
  lineHeight: 1.5,
  tabSize: 2,
  editorMargin: 24,
  accentColor: "#a674e2",
  hideMdExtensions: false,
  // Typography
  letterSpacing: 0,
  maxLineWidth: 84,
  showInvisibleCharacters: false,
  // Markdown
  autoCloseBrackets: true,
  autoCloseMarkdownFormatting: true,
  autoFormatLists: true,
  continueListOnEnter: true,
  spellCheck: true,
  autoPunctuation: true,
  suggestCorrectionsOnDoubleTap: true,
  smartQuotes: false,
  smartDashes: false,
  convertTabsToSpaces: true,
  // Editing
  wordWrap: true,
  highlightCurrentLine: true,
  highlightMatchingBrackets: true,
  cursorAnimation: "smooth",
  multiCursorSupport: true,
  // Appearance - Theme
  themeMode: "dark",
  customThemeColors: {},
  // Appearance - UI
  sidebarPosition: "left",
  sidebarWidth: 44,
  compactMode: false,
  showIconsInSidebar: true,
  fileTreeOnly: false,
  showFileExtensions: true,
  iconTheme: "default",
  promptForTemplateOnNewFile: false,
  // Appearance - Editor Look
  codeBlockTheme: "github",
  headingStyle: "default",
  linkStyle: "default",
  checkboxStyle: "default",
  customFontFamily: null,
  // Panel sizes
  fileTreeWidth: 264,
  splitRatio: 0.5,
};

export const WORKSPACE_PRESETS: Array<{
  id: WorkspacePresetId;
  label: string;
  description: string;
  color: string;
  settings: Partial<Settings>;
}> = [
  {
    id: "personal",
    label: "Personal",
    description: "Balanced defaults for journaling, notes, and ideas.",
    color: "#7c3aed",
    settings: {
      themeMode: "dark",
      accentColor: "#7c3aed",
      fontSize: 14,
      lineHeight: 1.7,
      compactMode: false,
      spellCheck: true,
    },
  },
  {
    id: "work",
    label: "Work",
    description: "Focused and compact setup for productivity.",
    color: "#0f766e",
    settings: {
      themeMode: "dark",
      accentColor: "#0f766e",
      fontSize: 13,
      lineHeight: 1.6,
      compactMode: true,
      spellCheck: true,
      showInvisibleCharacters: false,
    },
  },
  {
    id: "school",
    label: "School",
    description: "Readable defaults for lectures and study notes.",
    color: "#2563eb",
    settings: {
      themeMode: "light",
      accentColor: "#2563eb",
      fontSize: 15,
      lineHeight: 1.8,
      compactMode: false,
      spellCheck: true,
      autoFormatLists: true,
    },
  },
  {
    id: "custom",
    label: "Custom",
    description: "Fully customized workspace setup.",
    color: "#f97316",
    settings: {},
  },
];

type WorkspaceTabSession = { openTabIds: string[]; activeTabId: string | null; viewMode: ViewMode };

export interface EditorState extends ProjectSlice {
  documentHistory: Record<string, DocumentSnapshot[]>;
  restoreSnapshot: (documentId: string, snapshotId: string) => void;
  tabs: Tab[];
  openTabIds: string[]; // IDs of tabs visible in the tab bar
  activeTabId: string | null;
  viewMode: ViewMode;
  inactiveWorkspaceTabs: Record<string, WorkspaceTabSession>;
  theme: Theme;
  _hydrated: boolean;

  // Folders
  folders: Folder[];
  createFolder: (name?: string, parentId?: string | null) => string;
  renameFolder: (id: string, name: string) => void;
  colorFolder: (id: string, color: string) => void;
  deleteFolder: (id: string) => void;
  reorderFolder: (folderId: string, targetFolderId: string) => void;
  moveFolderToParent: (folderId: string, parentId: string | null) => void;
  moveTabToFolder: (tabId: string, folderId: string | null) => void;
  moveTabToWorkspace: (tabId: string, workspaceId: string) => void;

  // Settings
  settings: Settings;
  workspaceSettings: Record<string, Settings>;
  updateSettings: (partial: Partial<Settings>) => void;
  updateWorkspaceSettings: (profileId: string, partial: Partial<Settings>) => void;

  // Profiles
  profiles: Profile[];
  activeProfileId: string;
  createProfile: (input: string | {
    name: string;
    color?: string;
    preset?: WorkspacePresetId;
    copyFromProfileId?: string;
    settings?: Partial<Settings>;
  }) => string;
  renameProfile: (id: string, name: string) => void;
  updateProfile: (id: string, partial: Partial<Pick<Profile, "name" | "color" | "preset">>) => void;
  duplicateProfileSettings: (sourceId: string, targetId: string) => void;
  deleteProfile: (id: string) => void;
  switchProfile: (id: string) => void;

  // File tree sidebar
  fileTreeOpen: boolean;
  toggleFileTree: () => void;

  // New note template prompt
  newTabTemplateDialogOpen: boolean;
  newTabTemplateContext: CaptureContext | null;
  requestCreateTab: (folderId?: string | null) => void;
  createTabFromTemplate: (templateId: NoteTemplateId) => void;
  closeTemplateDialog: () => void;

  // Ref to the live CodeMirror EditorView (not serialised)
  editorView: EditorView | null;
  setEditorView: (view: EditorView | null) => void;

  // Inline editor target (not serialised)
  inlineTextarea: HTMLTextAreaElement | null;
  setInlineTextarea: (el: HTMLTextAreaElement | null) => void;
  inlineSelection: { start: number; from: number; to: number } | null;
  setInlineSelection: (sel: { start: number; from: number; to: number } | null) => void;

  // Tab actions
  createTab: (folderId?: string | null) => void;
  createWhiteboard: (folderId?: string | null) => void;
  createMindmap: (folderId?: string | null) => void;
  createKanban: (folderId?: string | null) => void;
  createPdf: (folderId?: string | null) => void;
  closeTab: (id: string) => void;
  deleteTab: (id: string) => void;
  openTab: (id: string) => void;
  switchTab: (id: string) => void;
  goToDashboard: () => void;
  syncLocalTabToOnline: (localTabId: string) => void;
  updateContent: (id: string, content: string) => void;
  updateTitle: (id: string, title: string) => void;
  renameTab: (id: string, title: string) => void;
  setTabIcon: (id: string, icon?: string, color?: string) => void;

  // Tags
  addTag: (tabId: string, tag: string) => void;
  removeTag: (tabId: string, tag: string) => void;
  getAllTags: () => string[];
  tagColors: Record<string, string>;
  setTagColor: (tag: string, color: string) => void;

  // Pin
  togglePin: (tabId: string) => void;

  // View
  toggleView: () => void;
  setViewMode: (mode: ViewMode) => void;

  // Theme
  toggleTheme: () => void;

  // Zoom
  zoomLevel: number;
  setZoomLevel: (level: number) => void;

  // Local file sync (Tauri)
  localSyncFolder: string | null;
  setLocalSyncFolder: (folder: string | null) => void;

  // Server connection mode
  serverMode: "online" | "local";
  localServerUrl: string;
  setServerMode: (mode: "online" | "local") => void;
  setLocalServerUrl: (url: string) => void;

  // Editor helpers — smart, multi-line aware
  insertSnippet: (snippet: string) => void;
  insertLinePrefix: (prefix: string) => void;
  insertNoteLink: (tabId: string) => void;
  wrapSelection: (before: string, after: string) => void;

  // Persistence
  hydrate: () => Promise<void>;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

let tabCounter = 0;
const createdDocumentIds = new Map<string, number>();

function newTab(
  folderId: string | null = null,
  noteType: NoteType = "note",
  templateId: NoteTemplateId = "blank",
  workspaceId: string = DEFAULT_PROFILE_ID
): Tab {
  tabCounter += 1;
  const documentId = crypto.randomUUID();
  createdDocumentIds.set(documentId, Date.now());
  const template = getTemplate(templateId);
  const prefix =
    noteType === "whiteboard"
      ? "Whiteboard"
      : noteType === "mindmap"
      ? "Mindmap"
      : noteType === "kanban"
      ? "Kanban"
      : noteType === "pdf"
      ? "PDF"
      : template.titlePrefix;
  const ext = noteType === "whiteboard" ? ".canvas" : noteType === "mindmap" ? ".mindmap" : noteType === "kanban" ? ".kanban" : noteType === "pdf" ? ".pdf" : ".md";
  return {
    id: documentId,
    title: `${prefix}-${tabCounter}${ext}`,
    content: noteType === "note"
      ? template.content
      : JSON.stringify(
          noteType === "whiteboard"
            ? { elements: [], canvasSettings: {} }
            : noteType === "mindmap"
            ? { nodes: [], connections: [], settings: {} }
            : noteType === "kanban"
            ? {
                version: 2,
                boardTitle: "Project Board",
                showCompleted: true,
                columns: DEFAULT_BOARD_COLUMNS.map((column) => ({ ...column, cards: [] })),
              }
            : { version: 1, fileName: null, source: "local", dataBase64: null, storageId: null, annotations: [] }
        ),
      workspaceId,
    folderId,
    tags: [],
    pinned: false,
    noteType,
    origin: "online",
  };
}

function getNoteLinkTitle(tab: Tab): string {
  return tab.title.replace(/\.(md|canvas|mindmap|kanban|pdf)$/i, "");
}

const FOLDER_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#f43f5e",
  "#f97316", "#eab308", "#22c55e", "#14b8a6",
  "#06b6d4", "#3b82f6",
];

export const DEFAULT_PROFILE_ID = "default";
const CUSTOM_FONT_CACHE_KEY = "markup-custom-font-cache-v1";

const PROFILE_COLOR_FALLBACKS = ["#7c3aed", "#0f766e", "#2563eb", "#f97316", "#ec4899", "#06b6d4"];

const DEFAULT_PROFILES: Profile[] = [
  { id: DEFAULT_PROFILE_ID, name: "Personal", color: "#7c3aed", preset: "personal" },
];

function getWorkspacePreset(id: WorkspacePresetId): (typeof WORKSPACE_PRESETS)[number] {
  return WORKSPACE_PRESETS.find((preset) => preset.id === id) ?? WORKSPACE_PRESETS[0];
}

function resolveWorkspaceSettings(
  presetId: WorkspacePresetId,
  baseSettings: Settings,
  extra?: Partial<Settings>
): Settings {
  const preset = getWorkspacePreset(presetId);
  return {
    ...DEFAULT_SETTINGS,
    ...baseSettings,
    ...preset.settings,
    ...(extra ?? {}),
  };
}

function normalizeProfile(profile: Profile | { id: string; name: string; color?: string; preset?: WorkspacePresetId }, index: number): Profile {
  const preset = profile.preset ?? "custom";
  return {
    id: profile.id,
    name: profile.name,
    color: profile.color ?? getWorkspacePreset(preset).color ?? PROFILE_COLOR_FALLBACKS[index % PROFILE_COLOR_FALLBACKS.length],
    preset,
  };
}

function normalizeWorkspaceSettings(
  workspaceSettings: Record<string, Settings> | undefined,
  profiles: Profile[],
  fallback: Settings
): Record<string, Settings> {
  const next: Record<string, Settings> = {};
  profiles.forEach((profile) => {
    const current = workspaceSettings?.[profile.id];
    next[profile.id] = {
      ...DEFAULT_SETTINGS,
      ...(current ?? fallback),
    };
  });
  return next;
}

export function getTabWorkspaceId(tab: Pick<Tab, "workspaceId">): string {
  return tab.workspaceId ?? DEFAULT_PROFILE_ID;
}

function viewModeForTab(tab: Tab | undefined, current: ViewMode): ViewMode {
  if (!tab) return "editor";
  if (tab.noteType !== "note") return tab.noteType;
  return current === "split" || current === "preview" || current === "inline" ? current : "editor";
}

function swapWorkspaceTabs(state: EditorState, workspaceId: string) {
  const tabIds = new Set(state.tabs.filter((tab) => getTabWorkspaceId(tab) === workspaceId).map((tab) => tab.id));
  const previous = state.inactiveWorkspaceTabs[workspaceId];
  const openTabIds = (previous?.openTabIds ?? []).filter((id) => tabIds.has(id));
  const activeTabId = previous?.activeTabId === null ? null
    : openTabIds.find((id) => id === previous?.activeTabId) ?? openTabIds[0] ?? null;
  const inactiveWorkspaceTabs = {
    ...state.inactiveWorkspaceTabs,
    [state.activeProfileId]: { openTabIds: state.openTabIds, activeTabId: state.activeTabId, viewMode: state.viewMode },
  };
  delete inactiveWorkspaceTabs[workspaceId];
  return { inactiveWorkspaceTabs, openTabIds, activeTabId, viewMode: previous?.viewMode ?? "editor" };
}

// ---------------------------------------------------------------------------
// Persistence helpers (IndexedDB via idb-keyval)
// ---------------------------------------------------------------------------

interface PersistedState {
  projectData: ProjectData;
  navigation: Navigation;
  documentHistory: Record<string, DocumentSnapshot[]>;
  tabs: Tab[];
  openTabIds: string[];
  activeTabId: string | null;
  viewMode: ViewMode;
  inactiveWorkspaceTabs?: Record<string, WorkspaceTabSession>;
  theme: Theme;
  folders: Folder[];
  settings: Settings;
  workspaceSettings: Record<string, Settings>;
  fileTreeOpen: boolean;
  profiles: Profile[];
  activeProfileId: string;
  tagColors: Record<string, string>;
  zoomLevel: number;
  localSyncFolder: string | null;
  serverMode?: "online" | "local";
  localServerUrl?: string;
}

async function saveToStorage(state: PersistedState) {
  const { set } = await import("idb-keyval");
  await set("markup-state", state);
}

async function loadFromStorage(): Promise<PersistedState | null> {
  const { get } = await import("idb-keyval");
  const result = await get("markup-state");
  return result ?? null;
}

// ---------------------------------------------------------------------------
// Store
// ---------------------------------------------------------------------------

export const useEditorStore = create<EditorState>()(
  subscribeWithSelector((set, get) => ({
    ...projectSlice(set, get),
    documentHistory: {},
    restoreSnapshot: (documentId, snapshotId) => {
      const s = get(), tab = s.tabs.find((tab) => tab.id === documentId);
      const snapshot = s.documentHistory[documentId]?.find((entry) => entry.id === snapshotId);
      if (!tab || !snapshot) return;
      const safety: DocumentSnapshot = { id: crypto.randomUUID(), title: tab.title, content: tab.content, savedAt: Date.now(), reason: "restore" };
      set({ documentHistory: { ...s.documentHistory, [documentId]: [safety, ...s.documentHistory[documentId]].slice(0, 10) } });
      get().updateContent(documentId, snapshot.content);
      get().renameTab(documentId, snapshot.title);
    },
    tabs: [],
    openTabIds: [],
    activeTabId: null,
    viewMode: "editor",
    inactiveWorkspaceTabs: {},
    theme: "dark",
    editorView: null,
    inlineTextarea: null,
    inlineSelection: null,
    _hydrated: false,
    folders: [],
    settings: { ...DEFAULT_SETTINGS },
    workspaceSettings: {
      [DEFAULT_PROFILE_ID]: { ...DEFAULT_SETTINGS },
    },
    fileTreeOpen: true,
    newTabTemplateDialogOpen: false,
    newTabTemplateContext: null,
    profiles: [...DEFAULT_PROFILES],
    activeProfileId: DEFAULT_PROFILE_ID,
    tagColors: {},
    zoomLevel: 100,
    localSyncFolder: null,
    serverMode: "online" as "online" | "local",
    localServerUrl: "",

    setEditorView: (view) => set({ editorView: view }),
    setInlineTextarea: (el) => set({ inlineTextarea: el }),
    setInlineSelection: (sel) => set({ inlineSelection: sel }),

    // ── Folders ────────────────────────────────────────────────────────
    createFolder: (name, parentId = null) => {
      const id = crypto.randomUUID();
      const { folders } = get();
      const folderName = name ?? "New Folder";
      const siblingCount = folders.filter((f) => (f.parentId ?? null) === (parentId ?? null)).length;
      const color = FOLDER_COLORS[folders.length % FOLDER_COLORS.length];
      set({
        folders: [
          ...folders,
          { id, name: folderName, color, parentId, sortOrder: siblingCount },
        ],
      });
      return id;
    },

    renameFolder: (id, name) =>
      set((s) => ({
        folders: s.folders.map((f) => (f.id === id ? { ...f, name } : f)),
      })),

    colorFolder: (id, color) =>
      set((s) => ({
        folders: s.folders.map((f) => (f.id === id ? { ...f, color } : f)),
      })),

    deleteFolder: (id) =>
      set((s) => {
        const toDelete = new Set<string>();
        const queue: string[] = [id];
        while (queue.length) {
          const current = queue.pop();
          if (!current || toDelete.has(current)) continue;
          toDelete.add(current);
          s.folders.forEach((f) => {
            if (f.parentId === current) queue.push(f.id);
          });
        }

        return {
          folders: normalizeFolderSortOrders(s.folders.filter((f) => !toDelete.has(f.id))),
          tabs: s.tabs.map((t) => (t.folderId && toDelete.has(t.folderId) ? { ...t, folderId: null } : t)),
        };
      }),

    reorderFolder: (folderId, targetFolderId) =>
      set((s) => {
        if (folderId === targetFolderId) return {};

        const moving = s.folders.find((f) => f.id === folderId);
        const target = s.folders.find((f) => f.id === targetFolderId);
        if (!moving || !target) return {};

        const nextParentId = target.parentId ?? null;
        if (isFolderAncestor(s.folders, moving.id, nextParentId)) return {};

        const movedFolder: Folder = { ...moving, parentId: nextParentId };
        const siblings = s.folders
          .filter((f) => (f.parentId ?? null) === nextParentId && f.id !== moving.id)
          .sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));

        const targetIndex = siblings.findIndex((f) => f.id === target.id);
        const insertAt = targetIndex >= 0 ? targetIndex : siblings.length;
        siblings.splice(insertAt, 0, movedFolder);

        const nextFolders = s.folders.map((f) => {
          if (f.id === movedFolder.id) return movedFolder;
          const siblingIndex = siblings.findIndex((sibling) => sibling.id === f.id);
          if (siblingIndex === -1) return f;
          return { ...f, sortOrder: siblingIndex, parentId: nextParentId };
        });

        return { folders: normalizeFolderSortOrders(nextFolders) };
      }),

    moveFolderToParent: (folderId, parentId) =>
      set((s) => {
        const moving = s.folders.find((f) => f.id === folderId);
        if (!moving) return {};

        const nextParentId = parentId ?? null;
        if (isFolderAncestor(s.folders, moving.id, nextParentId)) return {};

        const siblings = s.folders
          .filter((f) => (f.parentId ?? null) === nextParentId && f.id !== moving.id)
          .sort((a, b) => (a.sortOrder - b.sortOrder) || a.name.localeCompare(b.name));
        const movedFolder: Folder = { ...moving, parentId: nextParentId, sortOrder: siblings.length };

        const nextFolders = s.folders.map((f) => (f.id === folderId ? movedFolder : f));
        return { folders: normalizeFolderSortOrders(nextFolders) };
      }),

    moveTabToFolder: (tabId, folderId) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tabId ? { ...t, folderId } : t
        ),
      })),

    moveTabToWorkspace: (tabId, workspaceId) =>
      set((s) => {
        const targetWorkspaceExists = s.profiles.some((profile) => profile.id === workspaceId);
        if (!targetWorkspaceExists) return {};

        const tab = s.tabs.find((item) => item.id === tabId);
        if (!tab) return {};
        if (getTabWorkspaceId(tab) === workspaceId) return {};

        const nextTabs = s.tabs.map((item) =>
          item.id === tabId ? { ...item, workspaceId } : item
        );

        const tabVisibleInCurrentWorkspace = workspaceId === s.activeProfileId;
        const nextOpenTabIds = tabVisibleInCurrentWorkspace
          ? (s.openTabIds.includes(tabId) ? s.openTabIds : [...s.openTabIds, tabId])
          : s.openTabIds.filter((id) => id !== tabId);
        const nextActiveTabId = s.activeTabId === tabId && !tabVisibleInCurrentWorkspace
          ? (nextOpenTabIds[0] ?? null)
          : s.activeTabId;

        return {
          tabs: nextTabs,
          projectData: {
            ...s.projectData,
            documents: { ...s.projectData.documents, [tabId]: { ...(s.projectData.documents[tabId] ?? defaultDocumentMeta(tabId)), projectId: null, updatedAt: Date.now() } },
            boards: s.projectData.boards[tabId] ? { ...s.projectData.boards, [tabId]: { ...s.projectData.boards[tabId], projectId: null, workspaceId, updatedAt: Date.now() } } : s.projectData.boards,
            tasks: Object.fromEntries(Object.entries(s.projectData.tasks).map(([id, task]) => [id, task.boardId === tabId ? { ...task, workspaceId, projectId: null, updatedAt: Date.now() } : task])),
          },
          openTabIds: nextOpenTabIds,
          activeTabId: nextActiveTabId,
        };
      }),

    // ── Settings ───────────────────────────────────────────────────────
    updateSettings: (partial) =>
      set((s) => {
        const nextSettings = { ...s.settings, ...partial };
        return {
          settings: nextSettings,
          workspaceSettings: {
            ...s.workspaceSettings,
            [s.activeProfileId]: nextSettings,
          },
        };
      }),

    updateWorkspaceSettings: (profileId, partial) =>
      set((s) => {
        const nextForProfile: Settings = {
          ...DEFAULT_SETTINGS,
          ...(s.workspaceSettings[profileId] ?? s.settings),
          ...partial,
        };
        return {
          workspaceSettings: {
            ...s.workspaceSettings,
            [profileId]: nextForProfile,
          },
          ...(profileId === s.activeProfileId ? { settings: nextForProfile } : {}),
        };
      }),

    // ── Profiles ───────────────────────────────────────────────────────
    createProfile: (input) => {
      const id = crypto.randomUUID();
      set((s) => {
        const base = typeof input === "string" ? { name: input } : input;
        const preset = base.preset ?? "personal";
        const settingsFromProfile = base.copyFromProfileId
          ? s.workspaceSettings[base.copyFromProfileId]
          : null;
        const nextSettings = resolveWorkspaceSettings(
          preset,
          settingsFromProfile ?? s.workspaceSettings[s.activeProfileId] ?? s.settings,
          base.settings
        );

        const profile: Profile = {
          id,
          name: (base.name || "New Workspace").trim() || "New Workspace",
          color: base.color ?? getWorkspacePreset(preset).color,
          preset,
        };

        return {
          profiles: [...s.profiles, profile],
          workspaceSettings: {
            ...s.workspaceSettings,
            [id]: nextSettings,
          },
        };
      });
      return id;
    },

    renameProfile: (id, name) =>
      set((s) => ({
        profiles: s.profiles.map((p) => (p.id === id ? { ...p, name } : p)),
      })),

    updateProfile: (id, partial) =>
      set((s) => {
        const updatedProfiles = s.profiles.map((profile) => {
          if (profile.id !== id) return profile;
          const nextPreset = partial.preset ?? profile.preset;
          const nextColor = partial.color ?? profile.color;
          return {
            ...profile,
            ...partial,
            preset: nextPreset,
            color: nextColor,
          };
        });

        let workspaceSettings = s.workspaceSettings;
        const currentProfile = s.profiles.find((profile) => profile.id === id);
        if (currentProfile && partial.preset && partial.preset !== currentProfile.preset) {
          workspaceSettings = {
            ...workspaceSettings,
            [id]: resolveWorkspaceSettings(partial.preset, workspaceSettings[id] ?? s.settings),
          };
        }

        const result: Partial<EditorState> = {
          profiles: updatedProfiles,
          workspaceSettings,
        };

        if (id === s.activeProfileId && workspaceSettings[id]) {
          result.settings = workspaceSettings[id];
        }

        return result;
      }),

    duplicateProfileSettings: (sourceId, targetId) =>
      set((s) => {
        const source = s.workspaceSettings[sourceId];
        if (!source) return {};
        const nextSettings = {
          ...DEFAULT_SETTINGS,
          ...source,
        };
        return {
          workspaceSettings: {
            ...s.workspaceSettings,
            [targetId]: nextSettings,
          },
          ...(targetId === s.activeProfileId ? { settings: nextSettings } : {}),
        };
      }),

    deleteProfile: (id) => {
      const { profiles, activeProfileId, workspaceSettings, inactiveWorkspaceTabs, openTabIds, tabs } = get();
      if (profiles.length <= 1) return; // can't delete last
      const next = profiles.filter((p) => p.id !== id);
      const fallbackId = activeProfileId === id ? next[0].id : activeProfileId;
      const nextSessions = { ...inactiveWorkspaceTabs };
      delete nextSessions[id];
      if (activeProfileId === id) delete nextSessions[fallbackId];
      const fallbackTabIds = new Set(tabs.filter((tab) => getTabWorkspaceId(tab) === fallbackId).map((tab) => tab.id));

      const nextWorkspaceSettings = { ...workspaceSettings };
      delete nextWorkspaceSettings[id];
      if (!nextWorkspaceSettings[fallbackId]) {
        nextWorkspaceSettings[fallbackId] = { ...DEFAULT_SETTINGS };
      }

      set({
        profiles: next,
        navigation: { page: "home", projectId: null },
        projectData: {
          ...get().projectData,
          projects: Object.fromEntries(Object.entries(get().projectData.projects).map(([key, project]) => [key, project.workspaceId === id ? { ...project, workspaceId: fallbackId, updatedAt: Date.now() } : project])),
          tasks: Object.fromEntries(Object.entries(get().projectData.tasks).map(([key, task]) => [key, task.workspaceId === id ? { ...task, workspaceId: fallbackId, updatedAt: Date.now() } : task])),
          boards: Object.fromEntries(Object.entries(get().projectData.boards).map(([key, board]) => [key, board.workspaceId === id ? { ...board, workspaceId: fallbackId, updatedAt: Date.now() } : board])),
          trash: Object.fromEntries(Object.entries(get().projectData.trash).map(([key, entry]) => [key, getTabWorkspaceId(entry.document) === id ? { ...entry, document: { ...entry.document, workspaceId: fallbackId }, updatedAt: Date.now() } : entry])),
        },
        tabs: tabs.map((tab) => (getTabWorkspaceId(tab) === id ? { ...tab, workspaceId: fallbackId } : tab)),
        activeProfileId: fallbackId,
        inactiveWorkspaceTabs: nextSessions,
        openTabIds: activeProfileId === id
          ? [...new Set([...(inactiveWorkspaceTabs[fallbackId]?.openTabIds ?? []).filter((tabId) => fallbackTabIds.has(tabId)), ...openTabIds])]
          : openTabIds,
        workspaceSettings: nextWorkspaceSettings,
        settings: nextWorkspaceSettings[fallbackId],
      });
    },

    switchProfile: (id) =>
      set((s) => {
        if (s.activeProfileId === id || !s.profiles.some((profile) => profile.id === id)) return s;
        const session = swapWorkspaceTabs(s, id);
        const activeTab = s.tabs.find((tab) => tab.id === session.activeTabId);

        const nextSettings = {
          ...DEFAULT_SETTINGS,
          ...(s.workspaceSettings[id] ?? s.settings),
        };

        return {
          activeProfileId: id,
          settings: nextSettings,
          workspaceSettings: {
            ...s.workspaceSettings,
            [id]: nextSettings,
          },
          ...session,
          viewMode: session.viewMode === "graph" ? "graph" : viewModeForTab(activeTab, session.viewMode),
          navigation: { page: "home", projectId: null },
          selectedTaskId: null,
          taskDraft: null,
          newTabTemplateDialogOpen: false,
          newTabTemplateContext: null,
        };
      }),

    // ── File tree ──────────────────────────────────────────────────────
    toggleFileTree: () => set((s) => ({ fileTreeOpen: !s.fileTreeOpen })),

    // ── New note template prompt ───────────────────────────────────────
    requestCreateTab: (folderId) => {
      const s = get();
      const context = getCaptureContext(s, folderId ?? undefined);
      set({ newTabTemplateContext: context, newTabTemplateDialogOpen: s.settings.promptForTemplateOnNewFile });
      if (!s.settings.promptForTemplateOnNewFile) get().createTabFromTemplate("blank");
    },

    createTabFromTemplate: (templateId) => {
      const s = get();
      const context = s.newTabTemplateContext ?? getCaptureContext(s);
      const tab = newTab(getCaptureFolder(s, context), "note", templateId, s.activeProfileId);
      set((state) => ({
        tabs: [...state.tabs, tab],
        openTabIds: [...state.openTabIds, tab.id],
        activeTabId: tab.id,
        viewMode: state.viewMode === "split" ? "split" : "editor",
        newTabTemplateDialogOpen: false,
        newTabTemplateContext: null,
      }));
      if (context.projectId) get().assignDocument(tab.id, context.projectId);
    },

    closeTemplateDialog: () => set({ newTabTemplateDialogOpen: false, newTabTemplateContext: null }),

    // ── Hydrate ────────────────────────────────────────────────────────
    hydrate: async () => {
      const saved = await loadFromStorage();
      if (saved) {
        // Preserve the untouched legacy snapshot before the first domain migration.
        if (!saved.projectData) {
          const { get: read, set: write } = await import("idb-keyval");
          if (!(await read("markup-backup-before-projects-v1"))) await write("markup-backup-before-projects-v1", saved);
        }
        const maxNum = saved.tabs.reduce((max, t) => {
          const m = t.title.match(/-(\d+)\.(md|canvas|mindmap|kanban|pdf)$/i);
          return m ? Math.max(max, parseInt(m[1], 10)) : max;
        }, 0);
        tabCounter = maxNum;

        const cachedCustomFont =
          typeof window !== "undefined"
            ? window.localStorage.getItem(CUSTOM_FONT_CACHE_KEY)
            : null;
        const mergedSettings: Settings = {
          ...DEFAULT_SETTINGS,
          ...(saved.settings ?? {}),
        };
        if (cachedCustomFont) {
          const hasSavedCustomFont = Boolean(mergedSettings.customFontFamily);
          const usesDefaultFont = mergedSettings.fontFamily === DEFAULT_SETTINGS.fontFamily;
          if (!hasSavedCustomFont || usesDefaultFont) {
            mergedSettings.customFontFamily = cachedCustomFont;
            mergedSettings.fontFamily = cachedCustomFont;
          }
        }

        const hydratedProfiles = (saved.profiles?.length ? saved.profiles : [...DEFAULT_PROFILES]).map((profile, index) =>
          normalizeProfile(profile, index)
        );
        const hydratedActiveProfileId = hydratedProfiles.some((profile) => profile.id === saved.activeProfileId)
          ? (saved.activeProfileId as string)
          : hydratedProfiles[0].id;
        const hydratedWorkspaceSettings = normalizeWorkspaceSettings(saved.workspaceSettings, hydratedProfiles, mergedSettings);
        const activeWorkspaceSettings = hydratedWorkspaceSettings[hydratedActiveProfileId] ?? mergedSettings;

        const normalizedTabs = saved.tabs.map((t) => ({
          ...t,
          workspaceId: getTabWorkspaceId(t) || hydratedActiveProfileId,
          folderId: t.folderId ?? null,
          tags: t.tags ?? [],
          pinned: t.pinned ?? false,
          noteType: (t as Tab & { noteType?: NoteType }).noteType ?? "note",
        }));

        const workspaceTabIds = new Set(
          normalizedTabs
            .filter((tab) => getTabWorkspaceId(tab) === hydratedActiveProfileId)
            .map((tab) => tab.id)
        );
        const normalizedOpenTabIds = (saved.openTabIds ?? normalizedTabs.map((t) => t.id)).filter((tabId) => workspaceTabIds.has(tabId));
        const normalizedActiveTabId = saved.activeTabId === null ? null : saved.activeTabId && workspaceTabIds.has(saved.activeTabId)
          ? saved.activeTabId
          : (normalizedOpenTabIds[0] ?? null);

        const projectData = migrateProjectData(parseProjectData(saved.projectData), normalizedTabs);
        const savedProjectId = saved.navigation?.projectId;
        const navigation = saved.navigation && (!savedProjectId ||
          projectData.projects[savedProjectId]?.workspaceId === hydratedActiveProfileId)
          ? saved.navigation : { page: "home" as const, projectId: null };
        const active = normalizedTabs.find((tab) => tab.id === normalizedActiveTabId);
        set({
          projectData,
          navigation,
          documentHistory: saved.documentHistory ?? {},
          tabs: normalizedTabs,
          openTabIds: active && !normalizedOpenTabIds.includes(active.id)
            ? [...normalizedOpenTabIds, active.id] : normalizedOpenTabIds,
          activeTabId: normalizedActiveTabId,
          inactiveWorkspaceTabs: saved.inactiveWorkspaceTabs ?? {},
          viewMode: saved.viewMode === "graph" ? "graph" : viewModeForTab(active, saved.viewMode),
          theme: saved.theme ?? "dark",
          folders: saved.folders ?? [],
          settings: activeWorkspaceSettings,
          workspaceSettings: hydratedWorkspaceSettings,
          fileTreeOpen: saved.fileTreeOpen ?? true,
          profiles: hydratedProfiles,
          activeProfileId: hydratedActiveProfileId,
          tagColors: saved.tagColors ?? {},
          zoomLevel: saved.zoomLevel ?? 100,
          localSyncFolder: saved.localSyncFolder ?? null,
          serverMode: saved.serverMode ?? "online",
          localServerUrl: saved.localServerUrl ?? "",
          _hydrated: true,
        });
      } else {
        set({ _hydrated: true });
      }
    },

    createTab: (folderId = null) => {
      const tab = newTab(folderId, "note", "blank", get().activeProfileId);
      set((s) => {
        // Reset viewMode to editor for note-type tabs
        const vm = (s.viewMode === "graph" || s.viewMode === "preview" || s.viewMode === "whiteboard" || s.viewMode === "mindmap" || s.viewMode === "kanban" || s.viewMode === "pdf") ? "editor" : s.viewMode;
        return {
          tabs: [...s.tabs, tab],
          openTabIds: [...s.openTabIds, tab.id],
          activeTabId: tab.id,
          viewMode: vm,
        };
      });
    },

    createWhiteboard: (folderId = null) => {
      const tab = newTab(folderId, "whiteboard", "blank", get().activeProfileId);
      set((s) => ({
        tabs: [...s.tabs, tab],
        openTabIds: [...s.openTabIds, tab.id],
        activeTabId: tab.id,
        viewMode: "whiteboard" as ViewMode,
      }));
    },

    createMindmap: (folderId = null) => {
      const tab = newTab(folderId, "mindmap", "blank", get().activeProfileId);
      set((s) => ({
        tabs: [...s.tabs, tab],
        openTabIds: [...s.openTabIds, tab.id],
        activeTabId: tab.id,
        viewMode: "mindmap" as ViewMode,
      }));
    },

    createKanban: (folderId = null) => {
      const tab = newTab(folderId, "kanban", "blank", get().activeProfileId);
      set((s) => ({
        projectData: migrateProjectData(s.projectData, [tab]),
        tabs: [...s.tabs, tab],
        openTabIds: [...s.openTabIds, tab.id],
        activeTabId: tab.id,
        viewMode: "kanban" as ViewMode,
      }));
    },

    createPdf: (folderId = null) => {
      const tab = newTab(folderId, "pdf", "blank", get().activeProfileId);
      set((s) => ({
        tabs: [...s.tabs, tab],
        openTabIds: [...s.openTabIds, tab.id],
        activeTabId: tab.id,
        viewMode: "pdf" as ViewMode,
      }));
    },

    closeTab: (id) => {
      const { openTabIds, activeTabId, tabs, viewMode } = get();
      const idx = openTabIds.indexOf(id);
      if (idx === -1) return;

      const nextOpen = openTabIds.filter((tid) => tid !== id);

      let nextActive = activeTabId;
      if (activeTabId === id) {
        if (nextOpen.length === 0) {
          nextActive = null;
        } else if (idx >= nextOpen.length) {
          nextActive = nextOpen[nextOpen.length - 1];
        } else {
          nextActive = nextOpen[idx];
        }
      }

      set({
        openTabIds: nextOpen,
        activeTabId: nextActive,
        viewMode: nextActive === activeTabId || viewMode === "graph"
          ? viewMode : viewModeForTab(tabs.find((tab) => tab.id === nextActive), viewMode),
      });
    },

    goToDashboard: () => get().navigate("home"),

    deleteTab: (id) => {
      const { tabs, openTabIds, activeTabId, projectData, viewMode } = get();
      const document = tabs.find((tab) => tab.id === id);
      if (!document) return;
      const now = Date.now();
      const next = tabs.filter((t) => t.id !== id);
      const nextOpen = openTabIds.filter((tid) => tid !== id);

      let nextActive = activeTabId;
      if (activeTabId === id) {
        if (nextOpen.length === 0) {
          nextActive = null;
        } else {
          const idx = openTabIds.indexOf(id);
          nextActive = idx >= nextOpen.length ? nextOpen[nextOpen.length - 1] : nextOpen[idx];
        }
      }

      set({ tabs: next, openTabIds: nextOpen, activeTabId: nextActive,
        viewMode: nextActive === activeTabId || viewMode === "graph"
          ? viewMode : viewModeForTab(next.find((tab) => tab.id === nextActive), viewMode),
        projectData: { ...projectData, trash: { ...projectData.trash, [id]: { id, document, deletedAt: now, updatedAt: now } } },
      });
    },

    openTab: (id) => {
      set((s) => {
        const tab = s.tabs.find((t) => t.id === id);
        if (!tab) return {};

        const tabWorkspaceId = getTabWorkspaceId(tab);
        const workspaceExists = s.profiles.some((profile) => profile.id === tabWorkspaceId);
        const nextActiveProfileId = workspaceExists ? tabWorkspaceId : s.activeProfileId;
        const session = nextActiveProfileId === s.activeProfileId ? s : swapWorkspaceTabs(s, nextActiveProfileId);
        const baseOpenTabs = session.openTabIds;
        const nextOpenTabIds = baseOpenTabs.includes(id) ? baseOpenTabs : [...baseOpenTabs, id];

        return {
          activeProfileId: nextActiveProfileId,
          navigation: nextActiveProfileId === s.activeProfileId ? s.navigation : { page: "home", projectId: null },
          selectedTaskId: null,
          taskDraft: null,
          projectData: { ...s.projectData, documents: { ...s.projectData.documents, [id]: { ...(s.projectData.documents[id] ?? defaultDocumentMeta(id)), lastOpenedAt: Date.now() } } },
          settings: s.workspaceSettings[nextActiveProfileId] ?? s.settings,
          inactiveWorkspaceTabs: session.inactiveWorkspaceTabs,
          openTabIds: nextOpenTabIds,
          activeTabId: id,
          viewMode: viewModeForTab(tab, session.viewMode),
        };
      });
    },

    switchTab: (id) => get().openTab(id),

    syncLocalTabToOnline: (localTabId) =>
      set((s) => {
        const local = s.tabs.find((t) => t.id === localTabId);
        if (!local || local.origin !== "local") return {};

        const tab: Tab = {
          ...local,
          id: crypto.randomUUID(),
          workspaceId: getTabWorkspaceId(local),
          folderId: null,
          tags: [],
          pinned: false,
          origin: "online",
        };

        let vm = s.viewMode;
        if (tab.noteType === "whiteboard") vm = "whiteboard";
        else if (tab.noteType === "mindmap") vm = "mindmap";
        else if (tab.noteType === "kanban") vm = "kanban";
        else if (tab.noteType === "pdf") vm = "pdf";
        else if (vm === "graph" || vm === "whiteboard" || vm === "mindmap" || vm === "kanban" || vm === "pdf") vm = "editor";

        return {
          tabs: [...s.tabs, tab],
          openTabIds: s.openTabIds.includes(tab.id) ? s.openTabIds : [...s.openTabIds, tab.id],
          activeTabId: tab.id,
          viewMode: vm,
        };
      }),

    updateContent: (id, content) => set((s) => {
      const tab = s.tabs.find((tab) => tab.id === id);
      if (!tab || tab.content === content) return {};
      const now = Date.now(), meta = s.projectData.documents[id] ?? defaultDocumentMeta(id);
      const history = s.documentHistory[id] ?? [];
      const snapshot = tab.noteType === "note" && tab.content.length > 0 && tab.content.length <= 200_000 && (!history[0] || now - history[0].savedAt >= 60_000);
      const projectData = tab.noteType === "kanban" ? applyBoardContent(s.projectData, { ...tab, content }) : s.projectData;
      return {
        tabs: s.tabs.map((tab) => tab.id === id ? { ...tab, content } : tab),
        projectData: { ...projectData, documents: { ...projectData.documents, [id]: { ...meta, updatedAt: now } } },
        ...(snapshot ? { documentHistory: { ...s.documentHistory, [id]: [{ id: crypto.randomUUID(), title: tab.title, content: tab.content, savedAt: now, reason: "edit" as const }, ...history].slice(0, 10) } } : {}),
      };
    }),

    updateTitle: (id, title) => get().renameTab(id, title),

    renameTab: (id, title) => set((s) => ({
      tabs: s.tabs.map((tab) => tab.id === id ? { ...tab, title } : tab),
      projectData: { ...s.projectData, documents: { ...s.projectData.documents, [id]: { ...(s.projectData.documents[id] ?? defaultDocumentMeta(id)), updatedAt: Date.now() } } },
    })),

    setTabIcon: (id, icon, color) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === id ? { ...t, customIcon: icon, iconColor: color } : t
        ),
      })),

    // ── Tags ───────────────────────────────────────────────────────────
    addTag: (tabId, tag) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tabId && !t.tags.includes(tag)
            ? { ...t, tags: [...t.tags, tag] }
            : t
        ),
      })),

    removeTag: (tabId, tag) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tabId
            ? { ...t, tags: t.tags.filter((tg) => tg !== tag) }
            : t
        ),
      })),

    getAllTags: () => {
      const { tabs, activeProfileId } = get();
      const tagSet = new Set<string>();
      tabs
        .filter((t) => t.origin !== "local" && getTabWorkspaceId(t) === activeProfileId)
        .forEach((t) => t.tags.forEach((tag) => tagSet.add(tag)));
      return Array.from(tagSet).sort();
    },

    setTagColor: (tag, color) =>
      set((s) => ({
        tagColors: { ...s.tagColors, [tag]: color },
      })),

    togglePin: (tabId) =>
      set((s) => ({
        tabs: s.tabs.map((t) =>
          t.id === tabId ? { ...t, pinned: !t.pinned } : t
        ),
      })),

    toggleView: () => {
      const s = get(), tab = s.tabs.find((tab) => tab.id === s.activeTabId);
      if (!tab || tab.noteType !== "note") return;
      const cycle: ViewMode[] = ["editor", "inline", "split", "preview"];
      set({ viewMode: cycle[(cycle.indexOf(s.viewMode) + 1) % cycle.length] });
    },
    setViewMode: (mode) => {
      const tab = get().tabs.find((tab) => tab.id === get().activeTabId);
      if (mode === "graph") { set({ viewMode: mode }); return; }
      if (!tab) return;
      if (tab.noteType === "note" && ["editor", "inline", "split", "preview"].includes(mode)) set({ viewMode: mode });
      else if (tab.noteType === mode) set({ viewMode: mode });
    },

    toggleTheme: () =>
      set((s) => ({
        theme: s.theme === "dark" ? "light" : "dark",
      })),

    setZoomLevel: (level) => set({ zoomLevel: Math.max(50, Math.min(200, level)) }),

    setLocalSyncFolder: (folder) => set({ localSyncFolder: folder }),

    setServerMode: (mode) => set({ serverMode: mode }),
    setLocalServerUrl: (url) => set({ localServerUrl: url }),

    // Raw snippet insert
    insertSnippet: (snippet) => {
      const { editorView } = get();
      if (editorView) {
        const { from, to } = editorView.state.selection.main;
        const selected = editorView.state.sliceDoc(from, to);

        const text = snippet.includes("$SEL")
          ? snippet.replace("$SEL", selected)
          : snippet + selected;

        editorView.dispatch({
          changes: { from, to, insert: text },
          selection: { anchor: from + text.length },
        });
        editorView.focus();
        return;
      }

      editInlineSelection(get(), (value, from, to) => {
        const selected = value.slice(from, to);
        const text = snippet.includes("$SEL") ? snippet.replace("$SEL", selected) : snippet + selected;
        const anchor = from + text.length;
        return [value.slice(0, from) + text + value.slice(to), anchor, anchor];
      });
    },

    // Smart line-prefix insert
    insertLinePrefix: (prefix) => {
      const { editorView } = get();
      if (editorView) {
        const state = editorView.state;
        const { from, to } = state.selection.main;

        const startLine = state.doc.lineAt(from);
        const endLine = state.doc.lineAt(to);

        const lines: string[] = [];
        for (let i = startLine.number; i <= endLine.number; i++) {
          const line = state.doc.line(i);
          lines.push(applyLinePrefix(line.text, prefix, i - startLine.number));
        }

        const replacement = lines.join("\n");
        editorView.dispatch({
          changes: { from: startLine.from, to: endLine.to, insert: replacement },
          selection: { anchor: startLine.from + replacement.length },
        });
        editorView.focus();
        return;
      }

      editInlineSelection(get(), (value, from, to) => {
        const start = from === 0 ? 0 : value.lastIndexOf("\n", from - 1) + 1;
        const nextBreak = value.indexOf("\n", to);
        const end = nextBreak === -1 ? value.length : nextBreak;
        const replacement = value.slice(start, end).split("\n")
          .map((line, index) => applyLinePrefix(line, prefix, index)).join("\n");
        const anchor = from === to ? start + Math.min(prefix.length, replacement.length) : start + replacement.length;
        return [value.slice(0, start) + replacement + value.slice(end), from === to ? anchor : start, anchor];
      });
    },

    insertNoteLink: (tabId) => {
      const s = get();
      const target = s.tabs.find((t) => t.id === tabId);
      if (!target) return;

      const linkText = `[${getNoteLinkTitle(target).replace(/[\[\]]/g, "") }](#note/${encodeURIComponent(target.id)})`;

      if (s.editorView) {
        const { from, to } = s.editorView.state.selection.main;
        s.editorView.dispatch({
          changes: { from, to, insert: linkText },
          selection: { anchor: from + linkText.length },
        });
        s.editorView.focus();
        return;
      }

      editInlineSelection(s, (value, from, to) => {
        const anchor = from + linkText.length;
        return [value.slice(0, from) + linkText + value.slice(to), anchor, anchor];
      });
    },

    // Wrap selection
    wrapSelection: (before, after) => {
      const { editorView } = get();
      if (editorView) {
        const { from, to } = editorView.state.selection.main;
        const beforeLen = before.length;
        const afterLen = after.length;

        const textBefore = from >= beforeLen ? editorView.state.sliceDoc(from - beforeLen, from) : "";
        const textAfter = editorView.state.sliceDoc(to, to + afterLen);

        if (textBefore === before && textAfter === after) {
          editorView.dispatch({
            changes: [
              { from: from - beforeLen, to: from, insert: "" },
              { from: to, to: to + afterLen, insert: "" },
            ],
            selection: { anchor: from - beforeLen, head: to - beforeLen },
          });
        } else {
          const selected = editorView.state.sliceDoc(from, to);
          const text = `${before}${selected}${after}`;
          editorView.dispatch({
            changes: { from, to, insert: text },
            selection: { anchor: from + beforeLen, head: from + beforeLen + selected.length },
          });
        }
        editorView.focus();
        return;
      }

      editInlineSelection(get(), (value, from, to) => {
        const selected = value.slice(from, to);
        if (from >= before.length && value.slice(from - before.length, from) === before && value.slice(to, to + after.length) === after) {
          return [value.slice(0, from - before.length) + selected + value.slice(to + after.length), from - before.length, to - before.length];
        }
        return [value.slice(0, from) + before + selected + after + value.slice(to), from + before.length, to + before.length];
      });
    },
  }))
);

/** Apply a formatting command to the active Live block. Selection is relative to the textarea. */
function editInlineSelection(
  state: ReturnType<typeof useEditorStore.getState>,
  edit: (value: string, from: number, to: number) => [value: string, from: number, to: number],
) {
  const { inlineSelection, inlineTextarea, activeTabId, tabs } = state;
  const tab = tabs.find((item) => item.id === activeTabId);
  if (!inlineSelection || !inlineTextarea || !tab) return;
  const { start, from, to } = inlineSelection;
  const value = inlineTextarea.value;
  let end = start;
  let normalized = "";
  while (end < tab.content.length && normalized.length < value.length) {
    const char = tab.content[end++];
    if (char === "\r" && tab.content[end] === "\n") end++;
    normalized += char === "\r" ? "\n" : char;
  }
  if (normalized !== value) return;
  const [replacement, nextFrom, nextTo] = edit(value, from, to);
  state.updateContent(tab.id, tab.content.slice(0, start) + replacement + tab.content.slice(end));
  requestAnimationFrame(() => {
    if (useEditorStore.getState().inlineTextarea !== inlineTextarea) return;
    inlineTextarea.focus();
    inlineTextarea.setSelectionRange(nextFrom, nextTo);
    state.setInlineSelection({ start, from: nextFrom, to: nextTo });
  });
}

// ---------------------------------------------------------------------------
// Auto-persist
// ---------------------------------------------------------------------------

let persistTimeout: ReturnType<typeof setTimeout> | null = null;
let pendingSave: Promise<void> = Promise.resolve();
let saveRevision = 0;

function confirmUnsavedChanges(event: BeforeUnloadEvent) {
  event.preventDefault();
  event.returnValue = true;
}

export function flushLocalSave() {
  if (persistTimeout) clearTimeout(persistTimeout);
  persistTimeout = null;
  const s = useEditorStore.getState();
  if (!s._hydrated) return pendingSave;
  const revision = ++saveRevision;
  const slice: PersistedState = {
    projectData: s.projectData, navigation: s.navigation, documentHistory: s.documentHistory,
    tabs: s.tabs, openTabIds: s.openTabIds, activeTabId: s.activeTabId, viewMode: s.viewMode,
    inactiveWorkspaceTabs: s.inactiveWorkspaceTabs,
    theme: s.theme, folders: s.folders, settings: s.settings, workspaceSettings: s.workspaceSettings,
    fileTreeOpen: s.fileTreeOpen, profiles: s.profiles, activeProfileId: s.activeProfileId,
    tagColors: s.tagColors, zoomLevel: s.zoomLevel, localSyncFolder: s.localSyncFolder,
    serverMode: s.serverMode, localServerUrl: s.localServerUrl,
  };
  if (typeof window !== "undefined") window.addEventListener("beforeunload", confirmUnsavedChanges);
  setLocalSaveState({ status: "saving", error: null });
  pendingSave = pendingSave.catch(() => {}).then(() => saveToStorage(slice)).then(() => {
    if (revision !== saveRevision) return;
    if (typeof window !== "undefined") window.removeEventListener("beforeunload", confirmUnsavedChanges);
    setLocalSaveState({ status: "saved", savedAt: Date.now(), error: null });
  }).catch((error: unknown) => {
    if (revision === saveRevision) {
      setLocalSaveState({ status: "error", error: error instanceof Error ? error.message : "Device storage is unavailable." });
    }
    throw error;
  });
  return pendingSave;
}

// Metadata is reconciled after imports and remote hydration as well as normal creation.
useEditorStore.subscribe((state, previous) => {
  if (!state._hydrated) return;
  let projectData = state.projectData;
  if (state.tabs !== previous.tabs) {
    projectData = migrateProjectData(projectData, state.tabs);
    for (const tab of state.tabs) {
      const createdAt = createdDocumentIds.get(tab.id);
      if (createdAt) {
        createdDocumentIds.delete(tab.id);
        projectData = { ...projectData, documents: { ...projectData.documents, [tab.id]: { ...projectData.documents[tab.id], createdAt, updatedAt: createdAt } } };
      }
    }
  }
  if (state.activeTabId && state.activeTabId !== previous.activeTabId) {
    const meta = projectData.documents[state.activeTabId] ?? defaultDocumentMeta(state.activeTabId);
    projectData = { ...projectData, documents: { ...projectData.documents, [state.activeTabId]: { ...meta, lastOpenedAt: Date.now() } } };
  }
  if (projectData !== state.projectData) useEditorStore.setState({ projectData });
});

useEditorStore.subscribe((s, previous) => {
  if (!s._hydrated) return;
  if (s.inactiveWorkspaceTabs === previous.inactiveWorkspaceTabs && s.tabs === previous.tabs && s.projectData === previous.projectData && s.navigation === previous.navigation && s.openTabIds === previous.openTabIds && s.activeTabId === previous.activeTabId && s.settings === previous.settings && s.profiles === previous.profiles && s.folders === previous.folders && s.viewMode === previous.viewMode && s.theme === previous.theme && s.documentHistory === previous.documentHistory && s.workspaceSettings === previous.workspaceSettings && s.fileTreeOpen === previous.fileTreeOpen && s.activeProfileId === previous.activeProfileId && s.tagColors === previous.tagColors && s.zoomLevel === previous.zoomLevel && s.localSyncFolder === previous.localSyncFolder && s.serverMode === previous.serverMode && s.localServerUrl === previous.localServerUrl) return;
  if (persistTimeout) clearTimeout(persistTimeout);
  saveRevision += 1;
  if (typeof window !== "undefined") window.addEventListener("beforeunload", confirmUnsavedChanges);
  setLocalSaveState({ status: "saving", error: null });
  persistTimeout = setTimeout(() => { void flushLocalSave().catch(() => {}); }, 200);
});
if (typeof window !== "undefined") {
  const flushScheduledSave = () => {
    if (persistTimeout) void flushLocalSave().catch(() => {});
  };
  window.addEventListener("pagehide", flushScheduledSave);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") flushScheduledSave(); });
}
