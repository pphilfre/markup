"use client";
import { AccountTools } from "../account-tools";
import { SidebarPreferences } from "../workspace/navigator";

import { useState, useEffect, useRef, useCallback, useId, useMemo } from "react";
import {
  Cable,
  Settings,
  Check,
  Plus,
  X,
  Palette,
  User,
  Type,
  FileText,
  PenTool,
  Shield,
  Monitor,
  Eye,
  Database,
  Lock,
  Download,
  Upload,
  RotateCcw,
  HardDrive,
  Timer,
  Info,
  ExternalLink,
  BookOpenText,
  Server,
  Cloud,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { apiBase, getClientAuthToken, openExternal, signIn, isDocker, isTauri } from "@/lib/tauri";
import { useAuthState } from "@/components/convex-client-provider";
import { useEditorStore, flushLocalSave, DEFAULT_SETTINGS, type Settings as SettingsType, type Tab } from "@/lib/store";
import { migrateProjectData } from "@/lib/projects";
import { readWorkspaceFile, WORKSPACE_IMPORT_ACCEPT, WORKSPACE_IMPORT_EVENT, type WorkspaceImportRequest } from "@/lib/workspace-file-import";
import { getCaptureContext } from "@/lib/project-actions";
import { Dialog, DialogContent, DialogTitle, DialogDescription, DialogHeader, DialogFooter } from "@/components/ui/dialog";
import { EditorGuideContent } from "@/components/shell/editor-guide-content";
import { REPLAY_TUTORIAL_EVENT } from "@/components/shell/first-run-dialog";
import { WorkOsWidgets, UserProfile, UserSessions, UserSecurity } from "@workos-inc/widgets";
import { getUpdateState, subscribeToUpdateState, downloadUpdate, installUpdate } from "@/lib/tauri-updater";
import { checkForDockerUpdate, getDockerUpdateDocsUrl, getDockerUpdateState, subscribeToDockerUpdateState } from "@/lib/docker-updater";
import { getDbProvider } from "@/lib/db-provider";
import { normalizeConvexServerUrl } from "@/lib/server-url";
import packageJson from "../../../package.json";

// ---------------------------------------------------------------------------
// Sidebar sections
// ---------------------------------------------------------------------------

type SectionId = "mcp" | "general" | "user" | "appearance" | "typography" | "markdown" | "editing" | "guide" | "privacy" | "data" | "about" | "updates" | "server";

const SECTIONS: { id: SectionId; label: string; icon: typeof Settings; group: string }[] = [
  { id: "general", label: "General", icon: Palette, group: "Preferences" },
  { id: "appearance", label: "Appearance", icon: Eye, group: "Preferences" },
  { id: "editing", label: "Editing", icon: PenTool, group: "Editor" },
  { id: "typography", label: "Typography", icon: Type, group: "Editor" },
  { id: "markdown", label: "Markdown & rendering", icon: FileText, group: "Editor" },
  { id: "guide", label: "Guide & shortcuts", icon: BookOpenText, group: "Editor" },
  { id: "user", label: "Account", icon: User, group: "Workspace & account" },
  { id: "mcp", label: "AI connections (MCP)", icon: Cable, group: "Workspace & account" },
  { id: "privacy", label: "Privacy & security", icon: Lock, group: "Workspace & account" },
  { id: "data", label: "Files & storage", icon: Database, group: "Workspace & account" },
  { id: "server", label: "Server", icon: Server, group: "Application" },
  { id: "updates", label: "Updates", icon: Timer, group: "Application" },
  { id: "about", label: "About & contact", icon: Info, group: "Application" },
];

const SETTINGS_GROUPS = [...new Set(SECTIONS.map(({ group }) => group))];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const FONT_OPTIONS = [
  { label: "System Mono", value: "var(--font-geist-mono), ui-monospace, monospace" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', ui-monospace, monospace" },
  { label: "Fira Code", value: "'Fira Code', ui-monospace, monospace" },
  { label: "Source Code Pro", value: "'Source Code Pro', ui-monospace, monospace" },
  { label: "IBM Plex Mono", value: "'IBM Plex Mono', ui-monospace, monospace" },
  { label: "Sans-serif", value: "var(--font-geist-sans), ui-sans-serif, sans-serif" },
  { label: "Custom…", value: "__custom__" },
];

const SYSTEM_FONT_CACHE_KEY = "markup-system-font-cache-v1";

function readCachedSystemFonts(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(SYSTEM_FONT_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((font): font is string => typeof font === "string");
  } catch {
    return [];
  }
}

function writeCachedSystemFonts(fonts: string[]) {
  if (typeof window === "undefined" || fonts.length === 0) return;
  try {
    window.localStorage.setItem(SYSTEM_FONT_CACHE_KEY, JSON.stringify(fonts));
  } catch {
    // localStorage quota or privacy mode restrictions
  }
}

/** Load available fonts from the browser's Local Font Access API (if available) */
async function loadSystemFonts(): Promise<string[]> {
  const cached = readCachedSystemFonts();
  try {
    // @ts-expect-error - queryLocalFonts is not in TS types yet
    if (typeof window.queryLocalFonts !== "function") return cached;
    // @ts-expect-error - queryLocalFonts is not in TS types yet
    const fonts: { family: string }[] = await window.queryLocalFonts();
    const families = Array.from(new Set(fonts.map((f) => f.family))).sort();
    writeCachedSystemFonts(families);
    return families;
  } catch {
    return cached;
  }
}

const ACCENT_PRESETS = [
  "#7c3aed", "#6366f1", "#3b82f6", "#06b6d4", "#14b8a6",
  "#22c55e", "#eab308", "#f97316", "#f43f5e", "#ec4899",
];

// ---------------------------------------------------------------------------
// Small reusable controls
// ---------------------------------------------------------------------------

function RangeRow({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
}) {
  return (
    <label className="settings-range-row">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="h-1.5 w-full min-w-0 cursor-pointer accent-primary"
      />
      <span aria-hidden className="settings-range-value">
        {value}{unit}
      </span>
    </label>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  onChange,
}: {
  label: string;
  description?: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  const id = useId();
  return (
    <label className="settings-toggle-row" htmlFor={id}>
      <span>
        <span id={id + "-label"} className="settings-control-label">{label}</span>
        {description && (
          <span id={id + "-description"} className="settings-control-description">{description}</span>
        )}
      </span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        aria-labelledby={id + "-label"}
        aria-describedby={description ? id + "-description" : undefined}
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
        className="settings-switch"
      />
    </label>
  );
}

function SelectRow({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { label: string; value: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <label className="settings-select-row">
      <span>{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
}

// ---------------------------------------------------------------------------
// Section contents
// ---------------------------------------------------------------------------

function AccentPicker({ color, onChange }: { color: string; onChange: (color: string) => void }) {
  return (
    <div className="settings-accent-picker" role="group" aria-label="Accent color">
      {ACCENT_PRESETS.map((preset) => (
        <button key={preset} type="button" aria-label={"Accent color " + preset}
          aria-pressed={color === preset} onClick={() => onChange(preset)}
          style={{ backgroundColor: preset }}>
          {color === preset && <Check size={14} aria-hidden="true" />}
        </button>
      ))}
      <label data-selected={!ACCENT_PRESETS.includes(color)} style={{ backgroundColor: color }}>
        <Plus size={14} aria-hidden="true" />
        <input type="color" aria-label="Custom accent color" value={color}
          onChange={(event) => onChange(event.currentTarget.value)} />
      </label>
    </div>
  );
}

function GeneralSection({
  settings,
  update,
  reset,
}: {
  settings: SettingsType;
  update: (p: Partial<SettingsType>) => void;
  reset: () => void;
}) {
  return (
    <div className="settings-general">
      <div>
        <h3 className="text-sm font-semibold mb-1">Accent color</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Choose the color used for selections and primary actions.
        </p>
        <AccentPicker color={settings.accentColor} onChange={(accentColor) => update({ accentColor })} />
      </div>

      <Separator />

      <div className="settings-choice-row">
        <div>
          <h3>Theme</h3>
          <p>Choose a theme or follow your system preference.</p>
        </div>
        <div className="editor-modes" role="group" aria-label="Theme">
          {(["light", "dark", "system"] as const).map((mode) => (
            <button key={mode} aria-pressed={settings.themeMode === mode} onClick={() => update({ themeMode: mode })}>
              {mode === "light" ? "Light" : mode === "dark" ? "Dark" : "System"}
            </button>
          ))}
        </div>
      </div>

      <Separator />

      <div>
        <h3 className="text-sm font-semibold mb-2">Editor defaults</h3>
        <div className="settings-range-group">
          <RangeRow
            label="Font size"
            value={settings.fontSize}
            min={12}
            max={22}
            step={1}
            unit="px"
            onChange={(v) => update({ fontSize: v })}
          />
          <RangeRow
            label="Line height"
            value={settings.lineHeight}
            min={1.2}
            max={2.2}
            step={0.1}
            unit=""
            onChange={(v) => update({ lineHeight: Number(v.toFixed(1)) })}
          />
        </div>
      </div>

      <div className="settings-toggle-group">
        <ToggleRow
          label="Word wrap"
          description="Wrap long lines to keep writing readable"
          checked={settings.wordWrap}
          onChange={(v) => update({ wordWrap: v })}
        />
        <ToggleRow
          label="Spell check"
          description="Highlight misspellings while you type"
          checked={settings.spellCheck}
          onChange={(v) => update({ spellCheck: v })}
        />
        <ToggleRow
          label="Highlight current line"
          description="Keep cursor context easy to track"
          checked={settings.highlightCurrentLine}
          onChange={(v) => update({ highlightCurrentLine: v })}
        />
      </div>

      <Separator />

      <div className="settings-toggle-group">
        <ToggleRow
          label="Compact mode"
          description="Reduce spacing across the interface"
          checked={settings.compactMode}
          onChange={(v) => update({ compactMode: v })}
        />
        <ToggleRow
          label="Prompt for templates on new file"
          description="Show a template picker whenever you create a new note"
          checked={settings.promptForTemplateOnNewFile}
          onChange={(v) => update({ promptForTemplateOnNewFile: v })}
        />
        <ToggleRow
          label="Show file extensions"
          description="Show full filenames in the file tree"
          checked={settings.showFileExtensions && !settings.hideMdExtensions}
          onChange={(v) => update({ showFileExtensions: v, hideMdExtensions: !v })}
        />
      </div>

      <Separator />

      <div>
        <Button
          variant="ghost"
          size="sm"
          onClick={reset}
          className="text-xs text-muted-foreground hover:text-foreground"
        >
          Reset workspace preferences
        </Button>
      </div>
    </div>
  );
}

function UserSection({ initialTab }: { initialTab?: "profile" | "sessions" | "security" }) {
  const [widgetTab, setWidgetTab] = useState<"profile" | "sessions" | "security">(initialTab ?? "profile");
  const [credentials, setCredentials] = useState<{ token: string; sessionId: string | null } | null>(null);
  const [fetchFailed, setFetchFailed] = useState(false);
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    let active = true;
    const timeout = setTimeout(() => {
      active = false;
      setFetchFailed(true);
    }, 8000);

    getClientAuthToken().then((data) => {
      if (!active) return;
      if (data.accessToken) {
        setCredentials({ token: data.accessToken, sessionId: data.sessionId ?? null });
      } else {
        setFetchFailed(true);
      }
    }).catch(() => {
      if (active) setFetchFailed(true);
    }).finally(() => clearTimeout(timeout));

    return () => {
      active = false;
      clearTimeout(timeout);
    };
  }, [retryKey]);

  const retry = () => {
    setFetchFailed(false);
    setCredentials(null);
    setRetryKey((key) => key + 1);
  };
  const widgetOrigin = new URL(apiBase() || window.location.origin);
  const tabs: { id: "profile" | "sessions" | "security"; label: string; icon: typeof User }[] = [
    { id: "profile", label: "Profile", icon: User },
    { id: "sessions", label: "Sessions", icon: Monitor },
    { id: "security", label: "Security", icon: Shield },
  ];

  return (
    <div className="space-y-4">


      {/* Tab bar */}
      <div className="flex border-b border-border">
        {tabs.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            aria-pressed={widgetTab === id}
            onClick={() => setWidgetTab(id)}
            className={cn(
              "flex items-center gap-1.5 px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors",
              widgetTab === id
                ? "border-foreground text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground"
            )}
          >
            <Icon className="h-3.5 w-3.5" />
            {label}
          </button>
        ))}
      </div>

      {widgetTab === "profile" && <AccountTools settings/>}
      {credentials ? (
        <WorkOsWidgets
          apiHostname={widgetOrigin.hostname}
          port={widgetOrigin.port ? Number(widgetOrigin.port) : null}
          https={widgetOrigin.protocol === "https:"}
        >
          {widgetTab === "profile" && <UserProfile authToken={credentials.token} />}
          {widgetTab === "security" && <UserSecurity authToken={credentials.token} />}
          {widgetTab === "sessions" && (credentials.sessionId ? (
            <UserSessions authToken={credentials.token} currentSessionId={credentials.sessionId} />
          ) : (
            <p className="text-sm text-muted-foreground" role="status">Sign in again to manage your sessions.</p>
          ))}
        </WorkOsWidgets>
      ) : (
        <div className="settings-account-entry" role="status">
          <p className="text-muted-foreground">{fetchFailed ? "Account settings couldn’t load. Check your connection and try again." : "Loading account settings…"}</p>
          {fetchFailed && <Button variant="outline" size="sm" onClick={retry}>Retry</Button>}
        </div>
      )}
    </div>
  );
}

function TypographySection({
  settings,
  update,
}: {
  settings: SettingsType;
  update: (p: Partial<SettingsType>) => void;
}) {
  const [systemFonts, setSystemFonts] = useState<string[]>(readCachedSystemFonts);
  const [fontSearchQuery, setFontSearchQuery] = useState("");
  const [fontLoadState, setFontLoadState] = useState<"idle" | "loading" | "done">("idle");
  const isCustom = !FONT_OPTIONS.some((o) => o.value === settings.fontFamily);
  const [customPickerOpen, setCustomPickerOpen] = useState(false);
  const fontPreset = isCustom || customPickerOpen ? "__custom__" : settings.fontFamily;

  const browseFonts = async () => {
    setFontLoadState("loading");
    setSystemFonts(await loadSystemFonts());
    setFontLoadState("done");
  };

  const filteredFonts = useMemo(() => {
    if (!fontSearchQuery) return systemFonts;
    const q = fontSearchQuery.toLowerCase();
    return systemFonts.filter((f) => f.toLowerCase().includes(q));
  }, [systemFonts, fontSearchQuery]);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-muted-foreground mb-3">
          Choose fonts and spacing for your Markdown editors. Named fonts use the installed copy when available.
        </p>
      </div>

      <SelectRow
        label="Code editor font"
        value={fontPreset}
        options={FONT_OPTIONS}
        onChange={(v) => {
          if (v === "__custom__") {
            setCustomPickerOpen(true);
            setFontSearchQuery("");
          } else {
            setCustomPickerOpen(false);
            update({ fontFamily: v, customFontFamily: null });
          }
        }}
      />

      {fontPreset === "__custom__" && (
        <div className="space-y-2">
          <label className="text-xs text-muted-foreground" htmlFor="settings-custom-font">Custom font</label>
          <div>
            <Button variant="outline" size="sm" disabled={fontLoadState === "loading"} onClick={browseFonts}>
              {fontLoadState === "loading" ? "Loading fonts…" : "Browse installed fonts"}
            </Button>
          </div>

          {/* System font picker */}
          {systemFonts.length > 0 ? (
            <div className="space-y-1.5">
              <input
                type="text"
                aria-label="Search installed fonts"
                value={fontSearchQuery}
                onChange={(e) => setFontSearchQuery(e.target.value)}
                placeholder="Search fonts…"
                className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-xs outline-none focus:ring-1 focus:ring-ring"
              />
              <div className="max-h-40 overflow-y-auto rounded-md border border-input bg-background">
                {filteredFonts.length === 0 ? (
                  <p className="px-3 py-2 text-xs text-muted-foreground">No fonts found</p>
                ) : (
                  filteredFonts.map((font) => {
                    const val = `'${font}', ui-monospace, monospace`;
                    const active = settings.fontFamily === val || settings.customFontFamily === val;
                    return (
                      <button
                        key={font}
                        onClick={() => update({ fontFamily: val, customFontFamily: val })}
                        className={cn(
                          "w-full text-left px-3 py-1.5 text-xs transition-colors hover:bg-muted",
                          active && "bg-accent text-accent-foreground"
                        )}
                        style={{ fontFamily: font }}
                      >
                        {font}
                      </button>
                    );
                  })
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                {systemFonts.length} system fonts available
              </p>
            </div>
          ) : fontLoadState === "done" && (
            <p role="status" className="text-muted-foreground">Installed fonts are unavailable. Enter a font name below.</p>
          )}

          {/* Manual entry fallback */}
          <input
            id="settings-custom-font"
            type="text"
            value={settings.customFontFamily ?? (isCustom ? settings.fontFamily : "")}
            onChange={(event) => {
              const font = event.currentTarget.value;
              setCustomPickerOpen(true);
              update({ customFontFamily: font || null, fontFamily: font.trim() || DEFAULT_SETTINGS.fontFamily });
            }}
            placeholder='e.g. "Fira Code", ui-monospace, monospace'
            className="w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm outline-none focus:ring-1 focus:ring-ring"
          />
          {settings.fontFamily && (
            <p className="text-[11px] text-muted-foreground" style={{ fontFamily: settings.fontFamily }}>
              Preview: The quick brown fox jumps over the lazy dog
            </p>
          )}
        </div>
      )}

      <Separator />

      <div className="space-y-3">
        <RangeRow
          label="Font Size"
          value={settings.fontSize}
          min={10}
          max={24}
          step={1}
          unit="px"
          onChange={(v) => update({ fontSize: v })}
        />
        <RangeRow
          label="Line Height"
          value={settings.lineHeight}
          min={1.2}
          max={2.4}
          step={0.1}
          unit=""
          onChange={(v) => update({ lineHeight: v })}
        />
        <RangeRow
          label="Letter Spacing"
          value={settings.letterSpacing}
          min={-0.05}
          max={0.2}
          step={0.01}
          unit="em"
          onChange={(v) => update({ letterSpacing: v })}
        />
        <RangeRow
          label="Tab Size"
          value={settings.tabSize}
          min={1}
          max={8}
          step={1}
          unit=""
          onChange={(v) => update({ tabSize: v })}
        />
        <RangeRow
          label="Editor Margin"
          value={settings.editorMargin}
          min={0}
          max={80}
          step={4}
          unit="px"
          onChange={(v) => update({ editorMargin: v })}
        />
        <RangeRow
          label="Max Line Width"
          value={settings.maxLineWidth}
          min={0}
          max={200}
          step={10}
          unit="ch"
          onChange={(v) => update({ maxLineWidth: v })}
        />
      </div>

      <Separator />

      <ToggleRow
        label="Show invisible characters"
        description="Display spaces, tabs, and line breaks"
        checked={settings.showInvisibleCharacters}
        onChange={(v) => update({ showInvisibleCharacters: v })}
      />
    </div>
  );
}

function MarkdownSection({
  settings,
  update,
}: {
  settings: SettingsType;
  update: (p: Partial<SettingsType>) => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <h3 className="text-sm font-semibold mb-1">Markdown</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Customize markdown editing behaviour
        </p>
      </div>

      <div className="space-y-4">
        <ToggleRow
          label="Auto-close brackets"
          description="Insert matching parentheses, square brackets, and braces"
          checked={settings.autoCloseBrackets}
          onChange={(v) => update({ autoCloseBrackets: v })}
        />
        <ToggleRow
          label="Auto-close markdown formatting"
          description="Pair emphasis and strikethrough markers as you type"
          checked={settings.autoCloseMarkdownFormatting}
          onChange={(v) => update({ autoCloseMarkdownFormatting: v })}
        />
        <ToggleRow
          label="Auto-format lists"
          description="Increment numbers when continuing an ordered list"
          checked={settings.autoFormatLists}
          onChange={(v) => update({ autoFormatLists: v })}
        />
        <ToggleRow
          label="Continue list on Enter"
          description="Pressing Enter in a list continues the list marker"
          checked={settings.continueListOnEnter}
          onChange={(v) => update({ continueListOnEnter: v })}
        />
        <ToggleRow
          label="Spell check"
          description="Highlight misspelled words while typing"
          checked={settings.spellCheck}
          onChange={(v) => update({ spellCheck: v })}
        />
        <ToggleRow
          label="Auto punctuation"
          description="Convert a double-space after a word into a sentence period"
          checked={settings.autoPunctuation}
          onChange={(v) => update({ autoPunctuation: v })}
        />
        <ToggleRow
          label="Keyboard correction suggestions"
          description="Allow correction suggestions on keyboards that support them"
          checked={settings.suggestCorrectionsOnDoubleTap}
          onChange={(v) => update({ suggestCorrectionsOnDoubleTap: v })}
        />
        <ToggleRow
          label="Smart quotes"
          description='Convert straight quotes to "curly" quotes'
          checked={settings.smartQuotes}
          onChange={(v) => update({ smartQuotes: v })}
        />
        <ToggleRow
          label="Smart dashes"
          description="Convert -- to em dash and --- to en dash"
          checked={settings.smartDashes}
          onChange={(v) => update({ smartDashes: v })}
        />
        <ToggleRow
          label="Convert tabs to spaces"
          description="Insert spaces instead of tab characters"
          checked={settings.convertTabsToSpaces}
          onChange={(v) => update({ convertTabsToSpaces: v })}
        />
      </div>
    </div>
  );
}

function EditingSection({
  settings,
  update,
}: {
  settings: SettingsType;
  update: (p: Partial<SettingsType>) => void;
}) {
  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-muted-foreground mb-3">
          Configure editor behavior and visual feedback
        </p>
      </div>

      <div className="space-y-4">
        <ToggleRow
          label="Word wrap"
          description="Wrap long lines to fit the editor width"
          checked={settings.wordWrap}
          onChange={(v) => update({ wordWrap: v })}
        />
        <ToggleRow
          label="Highlight current line"
          description="Highlight the line the cursor is on"
          checked={settings.highlightCurrentLine}
          onChange={(v) => update({ highlightCurrentLine: v })}
        />
        <ToggleRow
          label="Highlight matching brackets"
          description="Show matching bracket pairs"
          checked={settings.highlightMatchingBrackets}
          onChange={(v) => update({ highlightMatchingBrackets: v })}
        />
        <ToggleRow
          label="Multi-cursor support"
          description="Allow multiple cursors with Alt+Click"
          checked={settings.multiCursorSupport}
          onChange={(v) => update({ multiCursorSupport: v })}
        />
      </div>

      <Separator />

      <SelectRow
        label="Cursor Animation"
        value={settings.cursorAnimation}
        options={[
          { label: "Blink", value: "blink" },
          { label: "Smooth", value: "smooth" },
          { label: "None", value: "none" },
        ]}
        onChange={(v) => update({ cursorAnimation: v as SettingsType["cursorAnimation"] })}
      />
    </div>
  );
}

function GuideSection() {
  return (
    <div className="space-y-4">
      <div className="rounded-md border border-border bg-card/50 p-3">
        <h3 className="text-sm font-semibold">Tutorial</h3>
        <p className="mt-1 text-xs text-muted-foreground">
          Replay the first-run setup walkthrough at any time.
        </p>
        <Button
          variant="outline"
          size="sm"
          className="mt-3 gap-1.5 text-xs"
          onClick={() => document.dispatchEvent(new CustomEvent(REPLAY_TUTORIAL_EVENT))}
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Replay tutorial
        </Button>
      </div>
      <EditorGuideContent />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Privacy & Security section
// ---------------------------------------------------------------------------

function PrivacySecuritySection() {
  const { isAuthenticated } = useAuthState();
  const [exportError, setExportError] = useState("");

  const exportDeviceData = async () => {
    setExportError("");
    try {
      await flushLocalSave();
      const { get } = await import("idb-keyval");
      const state = await get("markup-state");
      if (!state) return;
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "markup-device-data.json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch {
      setExportError("Device data couldn’t be exported. Try again.");
    }
  };

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3>Device data</h3>
        <p className="popup-note">Download the Markup data stored in this browser or desktop app as JSON.</p>
        <Button variant="outline" size="sm" onClick={exportDeviceData}><Download /> Export device data</Button>
        {exportError && <p role="alert" className="popup-error">{exportError}</p>}
      </div>
      {isAuthenticated && (
        <>
          <Separator />
          <div className="space-y-2">
            <h3>Account security</h3>
            <Button variant="outline" size="sm" onClick={() => document.dispatchEvent(new CustomEvent("open-settings", {
              detail: { open: true, userTab: "security" },
            }))}><Shield /> Manage account security</Button>
          </div>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Data section
// ---------------------------------------------------------------------------

function DataSection({
  reset,
  importing,
  importError,
  openImportPicker,
}: {
  reset: () => void;
  importing: boolean;
  importError: string;
  openImportPicker: () => void;
}) {
  const tabs = useEditorStore((s) => s.tabs);

  const handleExportNotes = useCallback(async () => {
    if (tabs.length === 0) return;
    const dataStr = JSON.stringify(
      tabs.map((t) => ({ title: t.title, content: t.content, tags: t.tags, noteType: t.noteType })),
      null,
      2
    );
    if (isTauri()) {
      try {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await save({ defaultPath: "markup-notes.json", filters: [{ name: "JSON", extensions: ["json"] }] });
        if (filePath) { await writeTextFile(filePath, dataStr); }
        return;
      } catch { /* fall through */ }
    }
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "markup-notes.json";
    a.click();
    URL.revokeObjectURL(url);
  }, [tabs]);

  const handleExportWorkspace = useCallback(async () => {
    const { get } = await import("idb-keyval");
    const state = await get("markup-state");
    if (!state) return;
    const dataStr = JSON.stringify(state, null, 2);
    if (isTauri()) {
      try {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await save({ defaultPath: "markup-workspace-backup.json", filters: [{ name: "JSON", extensions: ["json"] }] });
        if (filePath) { await writeTextFile(filePath, dataStr); }
        return;
      } catch { /* fall through */ }
    }
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "markup-workspace-backup.json";
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const handleBackupWorkspace = useCallback(async () => {
    await flushLocalSave();
    const { get } = await import("idb-keyval");
    const state = await get("markup-state");
    if (!state) return;
    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `markup-backup-${timestamp}.json`;
    const dataStr = JSON.stringify(state, null, 2);
    if (isTauri()) {
      try {
        const { save } = await import("@tauri-apps/plugin-dialog");
        const { writeTextFile } = await import("@tauri-apps/plugin-fs");
        const filePath = await save({ defaultPath: filename, filters: [{ name: "JSON", extensions: ["json"] }] });
        if (filePath) { await writeTextFile(filePath, dataStr); }
        return;
      } catch { /* fall through */ }
    }
    const blob = new Blob([dataStr], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }, []);

  const localSyncFolder = useEditorStore((s) => s.localSyncFolder);
  const setLocalSyncFolder = useEditorStore((s) => s.setLocalSyncFolder);

  const handleChooseSyncFolder = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const folder = await open({
        directory: true,
        title: "Choose local sync folder",
      });
      if (folder) {
        setLocalSyncFolder(folder as string);
      }
    } catch {
      // Dialog cancelled or not available
    }
  }, [setLocalSyncFolder]);

  useEffect(() => {
    const onExportNotes = () => {
      void handleExportNotes();
    };
    const onExportWorkspace = () => {
      void handleExportWorkspace();
    };
    const onBackupWorkspace = () => {
      void handleBackupWorkspace();
    };
    const onResetSettings = () => {
      reset();
    };
    const onChooseSyncFolder = () => {
      void handleChooseSyncFolder();
    };

    document.addEventListener("settings-export-notes", onExportNotes);
    document.addEventListener("settings-export-workspace", onExportWorkspace);
    document.addEventListener("settings-backup-workspace", onBackupWorkspace);
    document.addEventListener("settings-reset-settings", onResetSettings);
    document.addEventListener("settings-choose-sync-folder", onChooseSyncFolder);

    return () => {
      document.removeEventListener("settings-export-notes", onExportNotes);
      document.removeEventListener("settings-export-workspace", onExportWorkspace);
      document.removeEventListener("settings-backup-workspace", onBackupWorkspace);
      document.removeEventListener("settings-reset-settings", onResetSettings);
      document.removeEventListener("settings-choose-sync-folder", onChooseSyncFolder);
    };
  }, [
    handleBackupWorkspace,
    handleChooseSyncFolder,
    handleExportNotes,
    handleExportWorkspace,
    reset,
  ]);

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-muted-foreground mb-3">
          Export, import, and manage your workspace data
        </p>
      </div>

      {/* Local File Sync (Tauri only) */}
      {isTauri() && (
        <>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs text-foreground">Local File Sync</span>
              <p className="text-[11px] text-muted-foreground">
                {localSyncFolder
                  ? `Syncing to: ${localSyncFolder}`
                  : "Sync files to a local folder"}
              </p>
            </div>
            <div className="flex gap-1.5">
              <Button
                variant="outline"
                size="sm"
                onClick={handleChooseSyncFolder}
                className="gap-1.5 text-xs"
              >
                <HardDrive className="h-3.5 w-3.5" />
                {localSyncFolder ? "Change" : "Choose Folder"}
              </Button>
              {localSyncFolder && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setLocalSyncFolder(null)}
                  className="text-xs text-destructive hover:text-destructive"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
          <Separator />
        </>
      )}

      {/* Export notes */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs text-foreground">Export Notes</span>
          <p className="text-[11px] text-muted-foreground">Download all notes as JSON</p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportNotes} className="gap-1.5 text-xs">
          <Download className="h-3.5 w-3.5" />
          Export
        </Button>
      </div>

      <Separator />

      {/* Import files */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs text-foreground">Import Files</span>
          <p className="text-[11px] text-muted-foreground">Import .md, .canvas, .mindmap, .kanban, .pdf files</p>
        </div>
        <div>
          <Button
            variant="outline"
            size="sm"
            onClick={openImportPicker}
            disabled={importing}
            className="gap-1.5 text-xs"
          >
            <Upload className="h-3.5 w-3.5" />
            {importing ? "Importing…" : "Import"}
          </Button>
        </div>
      </div>
      {importError && <p role="alert" className="text-sm text-destructive">{importError}</p>}

      <Separator />

      {/* Export workspace */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs text-foreground">Export Workspace</span>
          <p className="text-[11px] text-muted-foreground">Download full workspace state</p>
        </div>
        <Button variant="outline" size="sm" onClick={handleExportWorkspace} className="gap-1.5 text-xs">
          <HardDrive className="h-3.5 w-3.5" />
          Export
        </Button>
      </div>

      <Separator />

      {/* Reset settings */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs text-foreground">Reset workspace preferences</span>
          <p className="text-[11px] text-muted-foreground">Restore default editor and appearance preferences for this workspace.</p>
        </div>
        <Button variant="outline" size="sm" onClick={reset} className="gap-1.5 text-xs text-destructive hover:text-destructive">
          <RotateCcw className="h-3.5 w-3.5" />
          Reset
        </Button>
      </div>

      <Separator />

      {/* Backup workspace */}
      <div className="flex items-center justify-between">
        <div>
          <span className="text-xs text-foreground">Backup Workspace</span>
          <p className="text-[11px] text-muted-foreground">Create a timestamped backup of everything</p>
        </div>
        <Button variant="outline" size="sm" onClick={handleBackupWorkspace} className="gap-1.5 text-xs">
          <Download className="h-3.5 w-3.5" />
          Backup
        </Button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Appearance section
// ---------------------------------------------------------------------------

const CODE_BLOCK_THEMES = [
  { label: "GitHub", value: "github" },
  { label: "Monokai", value: "monokai" },
  { label: "Dracula", value: "dracula" },
  { label: "Nord", value: "nord" },
  { label: "One Dark", value: "one-dark" },
  { label: "Solarized", value: "solarized" },
];

const HEADING_STYLES = [
  { label: "Default", value: "default" },
  { label: "Underlined", value: "underlined" },
  { label: "Bordered", value: "bordered" },
  { label: "Highlighted", value: "highlighted" },
];

const LINK_STYLES = [
  { label: "Default", value: "default" },
  { label: "Underlined", value: "underlined" },
  { label: "Colored", value: "colored" },
  { label: "Button", value: "button" },
];

const CHECKBOX_STYLES = [
  { label: "Default", value: "default" },
  { label: "Rounded", value: "rounded" },
  { label: "Filled", value: "filled" },
  { label: "Minimal", value: "minimal" },
];

const ICON_THEMES = [
  { label: "Default", value: "default" },
  { label: "Minimal", value: "minimal" },
  { label: "Colorful", value: "colorful" },
];

const BUILTIN_THEMES: { id: SettingsType["themeMode"]; label: string; description: string; preview: { bg: string; sidebar: string; text: string; accent: string } }[] = [
  {
    id: "light",
    label: "Light",
    description: "Clean white background",
    preview: { bg: "#ffffff", sidebar: "#f5f5f5", text: "#1a1a1a", accent: "#7c3aed" },
  },
  {
    id: "dark",
    label: "Dark",
    description: "Classic dark theme",
    preview: { bg: "#1a1a1a", sidebar: "#242424", text: "#e5e5e5", accent: "#7c3aed" },
  },
  {
    id: "system",
    label: "System",
    description: "Follows OS preference",
    preview: { bg: "#e8e8e8", sidebar: "#d0d0d0", text: "#333", accent: "#7c3aed" },
  },
  {
    id: "solarized-light",
    label: "Solarized Light",
    description: "Warm, low-contrast palette",
    preview: { bg: "#fdf6e3", sidebar: "#eee8d5", text: "#657b83", accent: "#268bd2" },
  },
  {
    id: "nord-dark",
    label: "Nord Dark",
    description: "Arctic, north-bluish palette",
    preview: { bg: "#2e3440", sidebar: "#3b4252", text: "#eceff4", accent: "#88c0d0" },
  },
  {
    id: "catppuccin-mocha",
    label: "Catppuccin Mocha",
    description: "Soothing pastel dark theme",
    preview: { bg: "#1e1e2e", sidebar: "#181825", text: "#cdd6f4", accent: "#cba6f7" },
  },
  {
    id: "catppuccin-latte",
    label: "Catppuccin Latte",
    description: "Soothing pastel light theme",
    preview: { bg: "#eff1f5", sidebar: "#e6e9ef", text: "#4c4f69", accent: "#8839ef" },
  },
  {
    id: "gruvbox-dark",
    label: "Gruvbox Dark",
    description: "Retro groove dark palette",
    preview: { bg: "#282828", sidebar: "#3c3836", text: "#ebdbb2", accent: "#d79921" },
  },
  {
    id: "gruvbox-light",
    label: "Gruvbox Light",
    description: "Retro groove light palette",
    preview: { bg: "#fbf1c7", sidebar: "#f2e5bc", text: "#3c3836", accent: "#b57614" },
  },
  {
    id: "tokyo-night",
    label: "Tokyo Night",
    description: "Vibrant city-lights dark theme",
    preview: { bg: "#1a1b26", sidebar: "#16161e", text: "#c0caf5", accent: "#7aa2f7" },
  },
  {
    id: "everforest-light",
    label: "Everforest Light",
    description: "Natural, earthy light palette",
    preview: { bg: "#fdf6e3", sidebar: "#f4f0d9", text: "#5c6a72", accent: "#8da101" },
  },
  {
    id: "uwu",
    label: "uwu",
    description: "Cute, pastel pink vibes",
    preview: { bg: "#fff1f8", sidebar: "#ffe4f2", text: "#3b0a2a", accent: "#ff4fa3" },
  },
];

const CUSTOM_COLOR_FIELDS: { key: keyof import("@/lib/store").CustomThemeColors; label: string }[] = [
  { key: "background", label: "Editor Background" },
  { key: "foreground", label: "Text Color" },
  { key: "sidebar", label: "Sidebar Background" },
  { key: "sidebarForeground", label: "Sidebar Text" },
  { key: "popover", label: "Menu Background" },
  { key: "border", label: "Border Color" },
  { key: "muted", label: "Muted Background" },
  { key: "mutedForeground", label: "Muted Text" },
  { key: "accent", label: "Highlight Background" },
  { key: "primary", label: "Primary Color" },
];

function AppearanceSection({
  settings,
  update,
}: {
  settings: SettingsType;
  update: (p: Partial<SettingsType>) => void;
}) {
  const sidebarVisible = useEditorStore((s) => s.fileTreeOpen);
  const [showCustomColors, setShowCustomColors] = useState(false);

  const customColors = settings.customThemeColors ?? {};
  const hasCustomColors = Object.values(customColors).some(Boolean);

  return (
    <div className="space-y-6">
      {/* ── Theme ─────────────────────────────────────────── */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Theme</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Choose your preferred color scheme
        </p>
      </div>

      {/* Theme cards */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {BUILTIN_THEMES.map((t) => (
          <button
            key={t.id}
            onClick={() => update({ themeMode: t.id })}
            aria-pressed={settings.themeMode === t.id}
            className={cn(
              "relative rounded-md border p-2.5 text-left transition-colors",
              settings.themeMode === t.id
                ? "border-primary bg-accent/30"
                : "border-input hover:border-muted-foreground/40"
            )}
          >
            {/* Mini preview */}
            <div
              className="mb-2 h-10 rounded overflow-hidden flex"
              style={{ background: t.preview.bg }}
            >
              <div className="w-1/4 h-full" style={{ background: t.preview.sidebar }} />
              <div className="flex-1 p-1 space-y-1">
                <div className="h-1.5 rounded-full w-3/4" style={{ background: t.preview.text, opacity: 0.7 }} />
                <div className="h-1.5 rounded-full w-1/2" style={{ background: t.preview.accent }} />
                <div className="h-1.5 rounded-full w-2/3" style={{ background: t.preview.text, opacity: 0.4 }} />
              </div>
            </div>
            <p className="text-sm font-medium">{t.label}</p>
            <p className="text-xs text-muted-foreground">{t.description}</p>
            {settings.themeMode === t.id && (
              <div className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary" />
            )}
          </button>
        ))}
      </div>

      <div>
        <h3 className="mb-2">Accent color</h3>
        <AccentPicker color={settings.accentColor} onChange={(accentColor) => update({ accentColor })} />
      </div>

      <Separator />

      {/* ── Custom Theme Colors ───────────────────────────── */}
      <div>
        <div className="flex items-center justify-between mb-1">
          <h3 className="text-sm font-semibold">Custom Colors</h3>
          <div className="flex items-center gap-2">
            {hasCustomColors && (
              <button
                onClick={() => update({ customThemeColors: {} })}
                className="text-[11px] text-muted-foreground hover:text-destructive transition-colors"
              >
                Reset
              </button>
            )}
            <button
              onClick={() => setShowCustomColors((v) => !v)}
              className="text-[11px] text-muted-foreground hover:text-foreground transition-colors"
            >
              {showCustomColors ? "Hide" : "Customize"}
            </button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground mb-3">
          Override individual colors for the current theme
        </p>

        {showCustomColors && (
          <div className="space-y-2">
            {CUSTOM_COLOR_FIELDS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3">
                <span className="text-xs text-muted-foreground flex-1">{label}</span>
                <div className="flex items-center gap-2">
                  {customColors[key] && (
                    <button
                      onClick={() => update({ customThemeColors: { ...customColors, [key]: undefined } })}
                      className="text-[10px] text-muted-foreground hover:text-destructive"
                    >
                      ×
                    </button>
                  )}
                  <label
                    className="relative h-6 w-10 rounded border border-input cursor-pointer overflow-hidden"
                    style={{ background: customColors[key] || "transparent" }}
                    title={customColors[key] || "Click to set"}
                  >
                    <input
                      type="color"
                      value={customColors[key] || "#000000"}
                      onChange={(e) =>
                        update({ customThemeColors: { ...customColors, [key]: e.target.value } })
                      }
                      className="absolute inset-0 cursor-pointer opacity-0"
                    />
                    {!customColors[key] && (
                      <span className="absolute inset-0 flex items-center justify-center text-[9px] text-muted-foreground">
                        +
                      </span>
                    )}
                  </label>
                  {customColors[key] && (
                    <span className="text-[10px] text-muted-foreground font-mono w-14">{customColors[key]}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Separator />

      {/* ── UI ────────────────────────────────────────────── */}
      <div>
        <h3 className="text-sm font-semibold mb-1">UI</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Customize the interface layout and behavior
        </p>
      </div>

      <div className="space-y-1.5">
        <label className="text-xs text-muted-foreground">Sidebar Position</label>
        <div className="flex gap-2">
          {(["left", "right"] as const).map((pos) => (
            <button
              key={pos}
              aria-pressed={settings.sidebarPosition === pos}
              onClick={() => update({ sidebarPosition: pos })}
              className={cn(
                "flex-1 rounded-md border px-3 py-2 text-xs font-medium capitalize transition-colors",
                settings.sidebarPosition === pos
                  ? "border-foreground bg-accent text-accent-foreground"
                  : "border-input bg-background text-muted-foreground hover:text-foreground hover:bg-muted"
              )}
            >
              {pos}
            </button>
          ))}
        </div>
      </div>

      <RangeRow
        label="Sidebar Width"
        value={settings.fileTreeWidth}
        min={220}
        max={440}
        step={10}
        unit="px"
        onChange={(v) => update({ fileTreeWidth: v })}
      />

      <div className="space-y-4">
        <ToggleRow
          label="Compact mode"
          description="Reduce padding and spacing across the UI"
          checked={settings.compactMode}
          onChange={(v) => update({ compactMode: v })}
        />
        <ToggleRow
          label="Show sidebar"
          description="Hide the entire desktop sidebar. Restore it with Alt+B or the navigation button."
          checked={sidebarVisible}
          onChange={(fileTreeOpen) => useEditorStore.setState({ fileTreeOpen })}
        />
        <SidebarPreferences />
        <ToggleRow
          label="File tree only"
          description="Hide the account, workspace switcher, and main destinations. You can also change this in the file tree menu."
          checked={settings.fileTreeOnly}
          onChange={(fileTreeOnly) => update({ fileTreeOnly })}
        />
        <ToggleRow
          label="Show icons in sidebar"
          description="Display icons next to sidebar items"
          checked={settings.showIconsInSidebar}
          onChange={(v) => update({ showIconsInSidebar: v })}
        />
        <ToggleRow
          label="Show file extensions"
          description="Display extensions for every file type"
          checked={settings.showFileExtensions && !settings.hideMdExtensions}
          onChange={(v) => update({ showFileExtensions: v, hideMdExtensions: !v })}
        />
      </div>

      <SelectRow
        label="Icon Theme"
        value={settings.iconTheme}
        options={ICON_THEMES}
        onChange={(v) => update({ iconTheme: v as SettingsType["iconTheme"] })}
      />

      <Separator />

      {/* ── Editor Look ──────────────────────────────────── */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Editor Look</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Customize how content appears in the preview
        </p>
      </div>

      <div className="space-y-4">
        <SelectRow
          label="Code Block Theme"
          value={settings.codeBlockTheme}
          options={CODE_BLOCK_THEMES}
          onChange={(v) => update({ codeBlockTheme: v as SettingsType["codeBlockTheme"] })}
        />
        <SelectRow
          label="Heading Style"
          value={settings.headingStyle}
          options={HEADING_STYLES}
          onChange={(v) => update({ headingStyle: v as SettingsType["headingStyle"] })}
        />
        <SelectRow
          label="Link Style"
          value={settings.linkStyle}
          options={LINK_STYLES}
          onChange={(v) => update({ linkStyle: v as SettingsType["linkStyle"] })}
        />
        <SelectRow
          label="Checkbox Style"
          value={settings.checkboxStyle}
          options={CHECKBOX_STYLES}
          onChange={(v) => update({ checkboxStyle: v as SettingsType["checkboxStyle"] })}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Updates section
// ---------------------------------------------------------------------------

function UpdatesSection() {
  const [updateState, setUpdateState] = useState(getUpdateState());
  const [dockerUpdateState, setDockerUpdateState] = useState(getDockerUpdateState());
  const isTauriEnv = isTauri();
  const isDockerEnv = isDocker();

  useEffect(() => {
    if (!isTauriEnv) return;
    const unsub = subscribeToUpdateState(() => setUpdateState(getUpdateState()));
    return unsub;
  }, [isTauriEnv]);

  useEffect(() => {
    if (!isDockerEnv) return;
    const unsub = subscribeToDockerUpdateState(() => setDockerUpdateState(getDockerUpdateState()));
    return unsub;
  }, [isDockerEnv]);

  const { status, info, error, downloadProgress } = updateState;
  const { status: dockerStatus, info: dockerInfo, error: dockerError } = dockerUpdateState;
  const currentVersion = packageJson.version;

  const statusLabel: Record<string, string> = {
    idle: "Not checked",
    checking: "Checking for updates…",
    "up-to-date": "You're up to date",
    available: `Update available: v${info?.version}`,
    downloading: `Downloading… ${downloadProgress !== null ? `${downloadProgress}%` : ""}`,
    ready: `Ready to install v${info?.version}`,
    error: `Error: ${error}`,
  };

  const dockerStatusLabel: Record<string, string> = {
    idle: "Not checked",
    checking: "Checking for updates…",
    "up-to-date": "You're up to date",
    available: `Docker update available: v${dockerInfo?.version}`,
    error: `Error: ${dockerError}`,
  };

  return (
    <div className="space-y-5">
      <div>
        <p className="text-xs text-muted-foreground mb-3">
          {isTauriEnv
            ? "Manage application updates"
            : isDockerEnv
            ? "Check for Docker image updates"
            : "Updates are managed automatically on the web."}
        </p>
      </div>

      <div className="rounded-md border border-border p-3 space-y-4">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Current Version</span>
          <span className="text-xs font-medium font-mono bg-muted px-1.5 py-0.5 rounded">v{currentVersion}</span>
        </div>

        {isTauriEnv && (
          <>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Status</span>
                <span className={cn(
                  "text-xs font-medium",
                  status === "up-to-date" && "text-green-400",
                  status === "available" && "text-yellow-400",
                  status === "ready" && "text-primary",
                  status === "error" && "text-destructive",
                )}>
                  {statusLabel[status] ?? status}
                </span>
              </div>
              
              {info?.body && (
                <p className="text-[11px] text-muted-foreground border-t border-border pt-2">
                  {info.body}
                </p>
              )}

              {status === "downloading" && downloadProgress !== null && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>Downloading update...</span>
                    <span>{downloadProgress}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${downloadProgress}%` }}
                    />
                  </div>
                </div>
              )}

              {status === "ready" && (
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[10px] text-muted-foreground">
                    <span>Installation ready</span>
                    <span>100%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-primary/20 overflow-hidden">
                    <div className="h-full bg-primary w-full" />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {isDockerEnv && (
          <>
            <Separator />
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Status</span>
                <span className={cn(
                  "text-xs font-medium",
                  dockerStatus === "up-to-date" && "text-green-400",
                  dockerStatus === "available" && "text-yellow-400",
                  dockerStatus === "error" && "text-destructive",
                )}>
                  {dockerStatusLabel[dockerStatus] ?? dockerStatus}
                </span>
              </div>

              {dockerInfo?.body && (
                <p className="text-[11px] text-muted-foreground border-t border-border pt-2">
                  {dockerInfo.body}
                </p>
              )}
            </div>
          </>
        )}
      </div>

      {isTauriEnv ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="text-xs gap-1.5"
              disabled={status === "checking" || status === "downloading"}
              onClick={() => {
                document.dispatchEvent(new CustomEvent("check-for-updates"));
              }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Check for Updates
            </Button>

            {status === "available" && (
              <Button
                variant="outline"
                size="sm"
                className="text-xs gap-1.5"
                onClick={downloadUpdate}
              >
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            )}

            {status === "ready" && (
              <Button
                size="sm"
                className="text-xs gap-1.5"
                onClick={installUpdate}
              >
                Restart & Install
              </Button>
            )}
          </div>

          <p className="text-[11px] text-muted-foreground">
            Updates are checked automatically on startup and downloaded in the background.
          </p>
        </>
      ) : isDockerEnv ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              size="sm"
              className="text-xs gap-1.5"
              disabled={dockerStatus === "checking"}
              onClick={() => checkForDockerUpdate()}
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Check for Updates
            </Button>

            {dockerStatus === "available" && (
              <Button
                variant="outline"
                size="sm"
                className="text-xs gap-1.5"
                onClick={() => openExternal(getDockerUpdateDocsUrl())}
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Update Instructions
              </Button>
            )}
          </div>

          <p className="text-[11px] text-muted-foreground">
            Docker updates require pulling the latest image and restarting the container.
          </p>
        </>
      ) : (
        <p className="text-xs text-muted-foreground">
          You are using the web version of Markup. Updates are applied automatically.
        </p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Server section
// ---------------------------------------------------------------------------

function ServerSection() {
  const savedMode = useEditorStore((s) => s.serverMode);
  const savedUrl = useEditorStore((s) => s.localServerUrl);
  const [mode, setMode] = useState(savedMode);
  const [urlInput, setUrlInput] = useState(savedUrl);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  if (getDbProvider() === "postgres") {
    return <p className="text-muted-foreground">This Markup instance uses PostgreSQL. The server administrator manages its connection.</p>;
  }

  const changed = mode !== savedMode || (mode === "local" && urlInput !== savedUrl);

  return (
    <form className="space-y-5" noValidate onSubmit={(event) => {
      event.preventDefault();
      if (mode === "local") { setError("Self-hosted sync requires custom deployment authentication, which is not available in this release."); return; }
      const url = savedUrl;
      if (url === null) {
        setError("Enter a Convex deployment URL beginning with http:// or https://.");
        return;
      }
      useEditorStore.setState({ serverMode: mode, localServerUrl: url });
      setUrlInput(url);
      setError("");
      setSaved(true);
    }}>
      <p className="text-muted-foreground">Choose the Convex deployment Markup uses for sync.</p>
      <fieldset className="settings-server-options">
        <legend className="sr-only">Sync server</legend>
        <label>
          <input type="radio" name="settings-server-mode" checked={mode === "online"} onChange={() => {
            setMode("online");
            setError("");
            setSaved(false);
          }} />
          <span><Cloud size={16} aria-hidden="true" /> Hosted cloud</span>
          <small>Use Markup’s hosted deployment.</small>
        </label>
        <label>
          <input type="radio" name="settings-server-mode" disabled checked={mode === "local"} onChange={() => {
            setMode("local");
            setSaved(false);
          }} />
          <span><Server size={16} aria-hidden="true" /> Self-hosted</span>
          <small>Unavailable until custom deployment authentication is supported.</small>
        </label>
      </fieldset>
      {mode === "local" && (
        <div className="settings-select-row">
          <label htmlFor="settings-server-url">Convex deployment URL</label>
          <input id="settings-server-url" type="url" value={urlInput} onChange={(event) => {
            setUrlInput(event.currentTarget.value);
            setError("");
            setSaved(false);
          }} aria-invalid={Boolean(error)} aria-describedby={error ? "settings-server-error" : undefined}
            placeholder="https://convex.example.com" className="rounded-md border border-input bg-background px-3 py-2" />
          {error && <p className="text-destructive" id="settings-server-error" role="alert">{error}</p>}
        </div>
      )}
      <Button type="submit" disabled={!changed && !(mode === "local" && !normalizeConvexServerUrl(urlInput))}>
        Apply server settings
      </Button>
      {saved && <p role="status" className="text-muted-foreground">Server settings saved.</p>}
    </form>
  );
}

// ---------------------------------------------------------------------------
// About & Contact
// ---------------------------------------------------------------------------

function AboutSection() {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-sm font-semibold mb-1">About Markup</h3>
        <p className="text-xs text-muted-foreground mb-4">
          A minimal, powerful markdown editor with whiteboards, mindmaps, and more.
        </p>
      </div>

      <div className="rounded-lg border border-border p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
            <User className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="text-sm font-medium">Made by Freddie Philpot</p>
            <p className="text-xs text-muted-foreground">Developer & Designer</p>
          </div>
        </div>

        <Separator />

        <div className="space-y-2">
          <a
            href="https://github.com/pphilfre"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
            <span>github.com/pphilfre</span>
          </a>
          <a
            href="https://freddiephilpot.dev"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted transition-colors"
          >
            <ExternalLink className="h-3.5 w-3.5 text-muted-foreground" />
            <span>freddiephilpot.dev</span>
          </a>
        </div>
      </div>

      <div className="text-[11px] text-muted-foreground space-y-1">
        <p>Built with Next.js, React, and Convex</p>
        <p>© {new Date().getFullYear()} Freddie Philpot. All rights reserved.</p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main settings panel
// ---------------------------------------------------------------------------

export function SettingsPanel() {
  const [open, setOpen] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const importInput = useRef<HTMLInputElement>(null);
  const importDestination = useRef<{ workspaceId: string; folderId?: string; projectId: string | null }>({ workspaceId: "", projectId: null });
  const importActive = useRef(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const importFiles = useCallback(async (files: File[], destination: typeof importDestination.current) => {
    if (!files.length || importActive.current) return;
    importActive.current = true;
    setImportError("");
    setImporting(true);
    const { workspaceId, folderId } = destination;
    try {
      const results = await Promise.allSettled(files.map((file) => readWorkspaceFile(file, workspaceId)));
      const documents: Tab[] = [];
      const failed: string[] = [];
      results.forEach((result, index) => {
        if (result.status === "fulfilled") documents.push(result.value);
        else failed.push(files[index].name);
      });
      if (documents.length) {
        if (!useEditorStore.getState().profiles.some((profile) => profile.id === workspaceId)) {
          setImportError("The destination workspace is unavailable. Switch workspaces and try again.");
          return;
        }
        const current = useEditorStore.getState();
        if (folderId && !current.folders.some((folder) => folder.id === folderId)) {
          setImportError("The destination folder was removed. Choose a destination and try again.");
          return;
        }
        const projectId = folderId ? getCaptureContext({ ...current, activeProfileId: workspaceId }, folderId).projectId : null;
        useEditorStore.setState((state) => {
          const target = state.folders.some((folder) => folder.id === folderId) ? folderId! : null;
          const imported = documents.map((item) => ({ ...item, folderId: target }));
          return { tabs: [...state.tabs, ...imported], projectData: migrateProjectData(state.projectData, imported) };
        });
        if (projectId) for (const item of documents) useEditorStore.getState().assignDocument(item.id, projectId);
        if (useEditorStore.getState().activeProfileId === workspaceId) {
          for (const document of documents) useEditorStore.getState().openTab(document.id);
        }
      }
      if (failed.length) setImportError(`Could not import: ${failed.join(", ")}.`);
    } catch {
      setImportError("Could not finish importing files. Check the workspace and try again.");
    } finally {
      importActive.current = false;
      setImporting(false);
    }
  }, []);

  const openImportPicker = useCallback(() => {
    const state = useEditorStore.getState();
    importDestination.current = { workspaceId: state.activeProfileId, ...getCaptureContext(state) };
    if (importActive.current || !importInput.current) return;
    setImportError("");
    importInput.current.accept = WORKSPACE_IMPORT_ACCEPT;
    importInput.current.click();
  }, []);
  useEffect(() => {
    const request = (event: Event) => {
      if (importActive.current) { setImportError("An import is already in progress. Please retry when it finishes."); return; }
      const detail = (event as CustomEvent<WorkspaceImportRequest>).detail;
      const state = useEditorStore.getState();
      const destination = { workspaceId: state.activeProfileId, ...(detail?.folderId === null ? { folderId: undefined, projectId: null } : getCaptureContext(state, detail?.folderId)) };
      if (detail?.files?.length) { void importFiles(detail.files, destination); return; }
      if (!importInput.current) return;
      importDestination.current = destination;
      setImportError("");
      importInput.current.accept = detail?.pdfOnly ? ".pdf,application/pdf" : WORKSPACE_IMPORT_ACCEPT;
      importInput.current.click();
    };
    document.addEventListener(WORKSPACE_IMPORT_EVENT, request);
    return () => document.removeEventListener(WORKSPACE_IMPORT_EVENT, request);
  }, [importFiles]);
  const sectionNav = useRef<HTMLElement>(null);
  const mobileSectionNav = useRef<HTMLSelectElement>(null);
  const settingsOpener = useRef<HTMLElement | null>(null);
  const [userTabOverride, setUserTabOverride] = useState<"profile" | "sessions" | "security" | null>(null);
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const { isAuthenticated } = useAuthState();

  useEffect(() => {
    if (!open) return;
    const nav = sectionNav.current;
    const revealSection = () => {
      nav?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
    };
    revealSection();
    const observer = new ResizeObserver(revealSection);
    if (nav) observer.observe(nav);
    return () => observer.disconnect();
  }, [activeSection, open]);


  // Listen for custom event
  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail as unknown;
      const d = detail && typeof detail === "object"
        ? detail as { open?: boolean; section?: SectionId; userTab?: "profile" | "sessions" | "security"; trigger?: HTMLElement }
        : null;
      const nextOpen = d ? d.open ?? true : !open;
      if (nextOpen && !open) {
        settingsOpener.current = d?.trigger ??
          (document.activeElement instanceof HTMLElement ? document.activeElement : null);
      }
      setOpen(nextOpen);
      if (d) {
        if (d.section) setActiveSection(d.section);
        if (d.userTab) {
          setActiveSection("user");
          setUserTabOverride(d.userTab);
        }
      }
    };
    document.addEventListener("open-settings", handler);
    return () => document.removeEventListener("open-settings", handler);
  }, [open]);

  // Listen for navigation event (e.g., sidebar "About" button)
  useEffect(() => {
    const handler = (e: Event) => {
      const section = (e as CustomEvent).detail as SectionId;
      if (section) setActiveSection(section);
    };
    document.addEventListener("settings-navigate", handler);
    return () => document.removeEventListener("settings-navigate", handler);
  }, []);

  const requestReset = useCallback(() => setResetOpen(true), []);

  const settingsContent = (
    <>
      {activeSection === "general" && (
        <GeneralSection
          settings={settings}
          update={updateSettings}
          reset={requestReset}
        />
      )}
      {activeSection === "mcp" && (isAuthenticated ? <AccountTools settings="mcp"/> : <div className="settings-account-entry"><p>Sign in to connect an assistant to your workspace.</p><Button onClick={() => signIn(() => window.location.reload())}>Sign in</Button></div>)}
      {activeSection === "user" && (
        isAuthenticated ? <UserSection
          key={userTabOverride ?? "user"}
          initialTab={userTabOverride ?? undefined}
        /> : (
          <div className="settings-account-entry">
            <p className="text-muted-foreground">Sign in to sync your workspace, share documents, and manage your account.</p>
            <Button onClick={() => signIn(() => window.location.reload())}>Sign in</Button>
          </div>
        )
      )}
      {activeSection === "appearance" && (
        <AppearanceSection
          settings={settings}
          update={updateSettings}
        />
      )}
      {activeSection === "typography" && (
        <TypographySection settings={settings} update={updateSettings} />
      )}
      {activeSection === "markdown" && (
        <MarkdownSection settings={settings} update={updateSettings} />
      )}
      {activeSection === "editing" && (
        <EditingSection settings={settings} update={updateSettings} />
      )}
      {activeSection === "guide" && <GuideSection />}
      {activeSection === "privacy" && <PrivacySecuritySection />}
      {activeSection === "data" && (
        <DataSection reset={requestReset} importing={importing} importError={importError} openImportPicker={openImportPicker} />
      )}
      {activeSection === "about" && <AboutSection />}
      {activeSection === "updates" && <UpdatesSection />}
      {activeSection === "server" && <ServerSection />}
    </>
  );

  return (
    <>
      <input ref={importInput} type="file" aria-label="Import workspace files" accept={WORKSPACE_IMPORT_ACCEPT} multiple onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        void importFiles(files, importDestination.current);
      }} hidden />
      {!open && importError && (
        <div role="alert" className="fixed bottom-16 right-4 z-40 flex max-w-sm items-start gap-3 rounded-md border border-border bg-popover p-3 text-sm shadow-lg">
          <p className="min-w-0 break-words">{importError}</p>
          <button type="button" aria-label="Dismiss import error" onClick={() => setImportError("")}><X size={16} /></button>
        </div>
      )}
      <Dialog open={open} onOpenChange={(next) => { setOpen(next); if (!next) setResetOpen(false); }}>
      <DialogContent className="workbench-settings-dialog" showCloseButton
        onOpenAutoFocus={(event) => {
          const current = sectionNav.current?.querySelector<HTMLButtonElement>('[aria-current="page"]');
          const target = current?.offsetWidth ? current : mobileSectionNav.current;
          if (!target) return;
          event.preventDefault();
          target.focus();
        }}
        onCloseAutoFocus={(event) => {
          const opener = settingsOpener.current;
          const target = opener?.isConnected ? opener : document.querySelector<HTMLButtonElement>(".workbench-settings");
          settingsOpener.current = null;
          if (target) {
            event.preventDefault();
            target.focus();
          }
        }}>
        <div className="settings-dialog-heading"><DialogTitle>Settings</DialogTitle></div>
        <DialogDescription className="sr-only">Workspace, editor, account, and storage preferences.</DialogDescription>
        <div className="settings-dialog-body">
          <label className="settings-mobile-nav">
            <span className="sr-only">Settings section</span>
            <select ref={mobileSectionNav} value={activeSection} onChange={(event) => setActiveSection(event.currentTarget.value as SectionId)}>
              {SETTINGS_GROUPS.map((group) => (
                <optgroup key={group} label={group}>
                  {SECTIONS.filter((section) => section.group === group).map(({ id, label }) => (
                    <option key={id} value={id}>{label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
          <nav ref={sectionNav} aria-label="Settings sections">
            {SETTINGS_GROUPS.map((group) => (
              <div className="settings-category" key={group}>
                <h3>{group}</h3>
                {SECTIONS.filter((section) => section.group === group).map(({ id, label, icon: Icon }) => (
                  <button key={id} aria-current={activeSection === id ? "page" : undefined} onClick={() => setActiveSection(id)}>
                    <Icon size={15} />{label}
                  </button>
                ))}
              </div>
            ))}
          </nav>
          <div className="settings-content" key={activeSection}>
            <h2>{SECTIONS.find(({ id }) => id === activeSection)?.label}</h2>
            {settingsContent}
          </div>
        </div>
      </DialogContent>
      </Dialog>
      <Dialog open={open && resetOpen} onOpenChange={setResetOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset workspace preferences?</DialogTitle>
            <DialogDescription>Restore default editor and appearance settings for this workspace.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="ghost" onClick={() => setResetOpen(false)}>Cancel</Button>
            <Button onClick={() => { updateSettings({ ...DEFAULT_SETTINGS }); setResetOpen(false); }}>Reset preferences</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
