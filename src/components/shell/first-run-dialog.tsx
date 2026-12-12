"use client";

import { useState, useCallback, useMemo, useEffect } from "react";
import { useEditorStore, type Settings } from "@/lib/store";
import { isTauri, signIn } from "@/lib/tauri";
import { useAuthState } from "@/components/convex-client-provider";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getDbProvider } from "@/lib/db-provider";
import { normalizeConvexServerUrl } from "@/lib/server-url";
import { FolderOpen, LogIn, ChevronLeft, ChevronRight, Check, Cloud, Server } from "lucide-react";
import { EditorGuideContent } from "@/components/shell/editor-guide-content";

const FIRST_RUN_STORAGE_KEY = "markup-first-run-tutorial-complete";
export const REPLAY_TUTORIAL_EVENT = "markup-replay-first-run-tutorial";

const TUTORIAL_THEMES: {
  label: string;
  description: string;
  value: Settings["themeMode"];
  preview: { bg: string; sidebar: string; text: string; accent: string };
}[] = [
  { label: "Light", description: "Clean white background", value: "light", preview: { bg: "#ffffff", sidebar: "#f5f5f5", text: "#1a1a1a", accent: "#7c3aed" } },
  { label: "Dark", description: "Classic dark theme", value: "dark", preview: { bg: "#1a1a1a", sidebar: "#242424", text: "#e5e5e5", accent: "#7c3aed" } },
  { label: "System", description: "Follows OS preference", value: "system", preview: { bg: "#e8e8e8", sidebar: "#d0d0d0", text: "#333333", accent: "#7c3aed" } },
  { label: "Solarized Light", description: "Warm, low-contrast palette", value: "solarized-light", preview: { bg: "#fdf6e3", sidebar: "#eee8d5", text: "#657b83", accent: "#268bd2" } },
  { label: "Nord Dark", description: "Arctic, north-bluish palette", value: "nord-dark", preview: { bg: "#2e3440", sidebar: "#3b4252", text: "#eceff4", accent: "#88c0d0" } },
  { label: "Catppuccin Mocha", description: "Soothing pastel dark theme", value: "catppuccin-mocha", preview: { bg: "#1e1e2e", sidebar: "#181825", text: "#cdd6f4", accent: "#cba6f7" } },
  { label: "Catppuccin Latte", description: "Soothing pastel light theme", value: "catppuccin-latte", preview: { bg: "#eff1f5", sidebar: "#e6e9ef", text: "#4c4f69", accent: "#8839ef" } },
  { label: "Gruvbox Dark", description: "Retro groove dark palette", value: "gruvbox-dark", preview: { bg: "#282828", sidebar: "#3c3836", text: "#ebdbb2", accent: "#d79921" } },
  { label: "Gruvbox Light", description: "Retro groove light palette", value: "gruvbox-light", preview: { bg: "#fbf1c7", sidebar: "#f2e5bc", text: "#3c3836", accent: "#b57614" } },
  { label: "Tokyo Night", description: "Vibrant city-lights dark theme", value: "tokyo-night", preview: { bg: "#1a1b26", sidebar: "#16161e", text: "#c0caf5", accent: "#7aa2f7" } },
  { label: "Everforest Light", description: "Natural, earthy light palette", value: "everforest-light", preview: { bg: "#fdf6e3", sidebar: "#f4f0d9", text: "#5c6a72", accent: "#8da101" } },
  { label: "uwu", description: "Cute, pastel pink vibes", value: "uwu", preview: { bg: "#fff1f8", sidebar: "#ffe4f2", text: "#3b0a2a", accent: "#ff4fa3" } },
];

const QUICK_FONTS: { label: string; value: string }[] = [
  { label: "System Mono", value: "var(--font-geist-mono), ui-monospace, monospace" },
  { label: "JetBrains Mono", value: "'JetBrains Mono', ui-monospace, monospace" },
  { label: "Sans", value: "var(--font-geist-sans), ui-sans-serif, sans-serif" },
];

export function FirstRunDialog() {
  const hydrated = useEditorStore((s) => s._hydrated);
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const localSyncFolder = useEditorStore((s) => s.localSyncFolder);
  const setLocalSyncFolder = useEditorStore((s) => s.setLocalSyncFolder);
  const { isAuthenticated, isLoading: authLoading } = useAuthState();

  // The guide is available on request from Settings; first use starts with the workspace.
  const [dismissed, setDismissed] = useState(true);
  const [step, setStep] = useState(0);
  const [serverMode, setServerMode] = useState<"online" | "local">("online");
  const [localUrlInput, setLocalUrlInput] = useState("");
  const [serverError, setServerError] = useState(false);
  const hasServerChoice = getDbProvider() === "convex";

  useEffect(() => {
    const onReplayTutorial = () => {
      localStorage.removeItem(FIRST_RUN_STORAGE_KEY);
      const current = useEditorStore.getState();
      setServerMode(current.serverMode);
      setLocalUrlInput(current.localServerUrl);
      setServerError(false);
      setStep(hasServerChoice ? 0 : 1);
      setDismissed(false);
    };
    document.addEventListener(REPLAY_TUTORIAL_EVENT, onReplayTutorial);
    return () => document.removeEventListener(REPLAY_TUTORIAL_EVENT, onReplayTutorial);
  }, [hasServerChoice]);

  const stepCount = 5;
  const shouldShow = hydrated && !dismissed;

  const markComplete = useCallback(() => {
    localStorage.setItem(FIRST_RUN_STORAGE_KEY, "true");
    setDismissed(true);
  }, []);

  const handleThemeModeChange = (themeMode: Settings["themeMode"]) => updateSettings({ themeMode });

  const finish = () => {
    markComplete();
    if (!hasServerChoice) return;
    const savedUrl = useEditorStore.getState().localServerUrl;
    const url = serverMode === "local" ? normalizeConvexServerUrl(localUrlInput) : savedUrl;
    if (url !== null) useEditorStore.setState({ serverMode, localServerUrl: url });
  };

  const chooseSyncFolder = useCallback(async () => {
    if (!isTauri()) return;
    try {
      const { open } = await import("@tauri-apps/plugin-dialog");
      const folder = await open({ directory: true, title: "Choose where to save your files" });
      if (folder) setLocalSyncFolder(folder as string);
    } catch {
      // user cancelled
    }
  }, [setLocalSyncFolder]);

  const stepTitle = useMemo(() => {
    if (step === 0) return "Sync server";
    if (step === 1) return "Account and storage";
    if (step === 2) return "Editor appearance";
    if (step === 3) return "Markdown";
    return "Keyboard shortcuts";
  }, [step]);

  if (!shouldShow) return null;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) markComplete(); }}>
      <DialogContent className="workflow-dialog tutorial-dialog">
        <DialogHeader>
          <DialogTitle>{stepTitle}</DialogTitle>
          <DialogDescription className="sr-only">Markup setup and editor guide.</DialogDescription>
        </DialogHeader>

        <div className="workflow-dialog-body tutorial-body" key={step}>
          {step === 0 && (
            <div className="popup-form">
              <div className="popup-preset-list" role="group" aria-label="Sync server">
                <button type="button" className="popup-preset-row" aria-pressed={serverMode === "online"}
                  onClick={() => { setServerMode("online"); setServerError(false); }}>
                  <Cloud size={17} /> <span>Hosted cloud</span>
                </button>
                <button type="button" className="popup-preset-row" aria-pressed={serverMode === "local"} disabled
                  title="Custom deployment authentication is not yet supported"
                  onClick={() => setServerMode("local")}>
                  <Server size={17} /> <span>Self-hosted Convex</span>
                </button>
              </div>
              {serverMode === "local" && (
                <div className="popup-field">
                  <label htmlFor="tutorial-server-url">Convex deployment URL</label>
                  <input id="tutorial-server-url" type="url" value={localUrlInput}
                    onChange={(event) => { setLocalUrlInput(event.currentTarget.value); setServerError(false); }}
                    placeholder="https://convex.example.com" className="popup-native-select"
                    aria-invalid={serverError} aria-describedby={serverError ? "tutorial-server-error" : undefined} />
                  {serverError && <p className="popup-error" id="tutorial-server-error" role="alert">Self-hosted authentication is not supported yet. Select Hosted cloud to continue.</p>}
                </div>
              )}
            </div>
          )}

          {/* ── Step 1: Sign-in + local sync folder ── */}
          {step === 1 && (
            <div className="space-y-4 h-full">
              <div className="rounded-md border border-border bg-card/50 p-4 space-y-3">
                <h4 className="text-sm font-semibold">Cloud sync</h4>
                <p className="text-xs text-muted-foreground">
                  Sync your notes across devices.
                </p>
                {!authLoading && (
                  isAuthenticated ? (
                    <div className="inline-flex items-center gap-2 rounded-md bg-primary/10 px-3 py-2 text-xs text-primary">
                      <Check className="h-3.5 w-3.5" />
                      Signed in
                    </div>
                  ) : (
                    <Button size="sm" onClick={() => signIn(() => window.location.reload())} className="gap-2">
                      <LogIn className="h-4 w-4" />
                      Sign in
                    </Button>
                  )
                )}
              </div>

              {isTauri() && (
                <div className="rounded-md border border-border bg-card/50 p-4 space-y-3">
                  <h4 className="text-sm font-semibold">Local file sync folder</h4>
                  <p className="text-xs text-muted-foreground">
                    Mirror files to a folder on this device.
                  </p>
                  <div className="flex items-center gap-2">
                    <Button size="sm" variant="outline" onClick={chooseSyncFolder} className="gap-2">
                      <FolderOpen className="h-4 w-4" />
                      {localSyncFolder ? "Change folder" : "Choose folder"}
                    </Button>
                    {localSyncFolder && (
                      <span className="text-[11px] text-muted-foreground truncate">{localSyncFolder}</span>
                    )}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── Step 2: Theme + font ── */}
          {step === 2 && (
            <div className="space-y-4 h-full">
              <div>
                <h4 className="text-sm font-semibold mb-2">Theme</h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {TUTORIAL_THEMES.map((option) => (
                    <button
                      key={option.value}
                      aria-pressed={settings.themeMode === option.value}
                      onClick={() => handleThemeModeChange(option.value)}
                      className={cn(
                        "relative rounded-md border p-2 text-left transition-colors",
                        settings.themeMode === option.value
                          ? "border-primary shadow-sm"
                          : "border-input hover:border-muted-foreground/40"
                      )}
                    >
                      <div
                        className="mb-2 h-10 rounded overflow-hidden flex"
                        style={{ background: option.preview.bg }}
                      >
                        <div className="w-1/4 h-full" style={{ background: option.preview.sidebar }} />
                        <div className="flex-1 p-1 space-y-1">
                          <div className="h-1.5 rounded-full w-3/4" style={{ background: option.preview.text, opacity: 0.7 }} />
                          <div className="h-1.5 rounded-full w-1/2" style={{ background: option.preview.accent }} />
                          <div className="h-1.5 rounded-full w-2/3" style={{ background: option.preview.text, opacity: 0.4 }} />
                        </div>
                      </div>
                      <p className="text-xs font-medium leading-none">{option.label}</p>
                      <p className="text-[10px] text-muted-foreground mt-0.5">{option.description}</p>
                      {settings.themeMode === option.value && (
                        <div className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-primary" />
                      )}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold mb-2">Code editor font</h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {QUICK_FONTS.map((option) => (
                    <button
                      key={option.label}
                      onClick={() => updateSettings({ fontFamily: option.value })}
                      className={cn(
                        "rounded-md border px-3 py-2 text-left text-xs transition-colors",
                        settings.fontFamily === option.value
                          ? "border-primary bg-primary/10 text-foreground"
                          : "border-input bg-background text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {option.label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold mb-2">Font size</h4>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={12}
                    max={22}
                    step={1}
                    value={settings.fontSize}
                    onChange={(e) => updateSettings({ fontSize: Number(e.target.value) })}
                    className="flex-1 h-1.5 accent-primary cursor-pointer"
                  />
                  <span className="text-xs text-muted-foreground w-12 text-right tabular-nums">
                    {settings.fontSize}px
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* ── Step 3: Markdown guide ── */}
          {step === 3 && (
            <EditorGuideContent compact className="pr-1" showMarkdownSection showKeybindsSection={false} />
          )}

          {/* ── Step 4: Keybind guide ── */}
          {step === 4 && (
            <EditorGuideContent compact className="pr-1" showMarkdownSection={false} showKeybindsSection />
          )}

        </div>

        <DialogFooter className="justify-between">
          <span className="popup-note">{step + (hasServerChoice ? 1 : 0)} of {stepCount - (hasServerChoice ? 0 : 1)}</span>
          <div className="flex flex-wrap gap-2">
            {step > (hasServerChoice ? 0 : 1) ? (
              <Button variant="ghost" size="sm" onClick={() => setStep((value) => value - 1)}>
                <ChevronLeft /> Back
              </Button>
            ) : <Button variant="ghost" size="sm" onClick={markComplete}>Skip</Button>}
            {step < stepCount - 1 ? (
              <Button size="sm" onClick={() => {
                if (step === 0 && serverMode === "local") {
                  setServerError(true);
                  return;
                }
                if (step === 0) useEditorStore.setState({ serverMode });
                setStep((value) => value + 1);
              }}>Next <ChevronRight /></Button>
            ) : <Button size="sm" onClick={finish}>Done</Button>}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
