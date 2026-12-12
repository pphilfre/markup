"use client";

import { useState, useEffect } from "react";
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
import { FolderOpen, LogIn, ChevronLeft, ChevronRight, FileText, Upload, BookOpen } from "lucide-react";
import { SetupSteps } from "@/components/ui/setup-steps";
import { Switch } from "@/components/ui/switch";
import { requestWorkspaceImport } from "@/lib/workspace-file-import";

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

export function FirstRunDialog() {
  const hydrated = useEditorStore((s) => s._hydrated);
  const settings = useEditorStore((s) => s.settings);
  const updateSettings = useEditorStore((s) => s.updateSettings);
  const localSyncFolder = useEditorStore((s) => s.localSyncFolder);
  const { isAuthenticated } = useAuthState();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState(0);
  const [serverMode, setServerMode] = useState<"online" | "local">("online");
  const [serverUrl, setServerUrl] = useState("");
  const [error, setError] = useState("");
  const hasServerChoice = getDbProvider() === "convex";

  useEffect(() => {
    const show = () => {
      const state = useEditorStore.getState();
      setServerMode(state.serverMode);
      setServerUrl(state.localServerUrl);
      setError("");
      setStep(0);
      setOpen(true);
    };
    // Existing workspaces can replay setup from Settings without being interrupted.
    if (hydrated && !localStorage.getItem(FIRST_RUN_STORAGE_KEY) && useEditorStore.getState().tabs.length === 0) show();
    document.addEventListener(REPLAY_TUTORIAL_EVENT, show);
    return () => document.removeEventListener(REPLAY_TUTORIAL_EVENT, show);
  }, [hydrated]);

  const close = () => {
    localStorage.setItem(FIRST_RUN_STORAGE_KEY, "true");
    setOpen(false);
  };
  const next = () => {
    if (step === 0 && hasServerChoice) {
      if (serverMode === "local") { setError("Self-hosted authentication is not supported yet. Select Hosted cloud to continue."); return; }
      const url = useEditorStore.getState().localServerUrl;
      useEditorStore.setState({ serverMode, localServerUrl: url });
    }
    setStep(step + 1);
  };
  const chooseSyncFolder = async () => {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const folder = await open({ directory: true, title: "Choose where to save your files" });
    if (typeof folder === "string") useEditorStore.getState().setLocalSyncFolder(folder);
  };
  if (!hydrated || !open) return null;

  return <Dialog open onOpenChange={(value) => { if (!value) close(); }}>
    <DialogContent className="workflow-dialog tutorial-dialog">
      <DialogHeader>
        <DialogTitle>{["Welcome to Markup", "Find your focus", "Your first idea starts here"][step]}</DialogTitle>
        <DialogDescription>{[
          "A place to think, write, and connect your ideas. Let's make it yours in a couple of minutes.",
          "Choose a look you enjoy writing in. You can fine-tune everything in Settings later.",
          "Start small. Write a thought, bring in your notes, or take a look around.",
        ][step]}</DialogDescription>
      </DialogHeader>
      <SetupSteps labels={["Your space", "Appearance", "Get started"]} step={step} onChange={setStep} />
      <div className="workflow-dialog-body space-y-5">
        {step === 0 && <>
          <div className="setup-preview">
            <h3>Your notes, your pace</h3>
            <p>Capture a quick note, group ideas in folders, and follow links between them. Use the arrows beside the breadcrumbs to retrace your steps.</p>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div><p className="text-sm font-medium">Keep your devices in sync</p><p className="text-xs text-muted-foreground mt-1">{isAuthenticated ? "You're signed in and ready to sync." : "Sign in for cloud sync, or keep working on this device."}</p></div>
            {!isAuthenticated && <Button size="sm" variant="outline" onClick={() => signIn(() => window.location.reload())}><LogIn size={15} /> Sign in</Button>}
          </div>
          {isTauri() && <div className="space-y-2">
            <Button size="sm" variant="outline" onClick={() => void chooseSyncFolder().catch(() => setError("Couldn't open the folder picker. Try again."))}><FolderOpen size={15} />{localSyncFolder ? "Change local folder" : "Choose a local folder"}</Button>
            {localSyncFolder && <p className="text-xs text-muted-foreground break-all">{localSyncFolder}</p>}
          </div>}
          {hasServerChoice && <details className="text-sm">
            <summary className="cursor-pointer text-muted-foreground">Using your own sync server?</summary>
            <div className="popup-form mt-3">
              <label className="flex gap-2"><input type="radio" checked={serverMode === "online"} onChange={() => { setServerMode("online"); setError(""); }} /> Markup cloud</label>
              <label className="flex gap-2"><input type="radio" disabled checked={serverMode === "local"} onChange={() => setServerMode("local")} /> Self-hosted Convex</label>
              {serverMode === "local" && <input type="url" aria-label="Convex server address" value={serverUrl} onChange={(event) => { setServerUrl(event.target.value); setError(""); }} placeholder="https://convex.example.com" className="popup-native-select" />}
            </div>
          </details>}
        </>}
        {step === 1 && <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label="Theme">
            {TUTORIAL_THEMES.map((theme) => <button key={theme.value} aria-pressed={settings.themeMode === theme.value}
              onClick={() => updateSettings({ themeMode: theme.value })}
              className={cn("rounded-md border p-2 text-left", settings.themeMode === theme.value ? "border-primary bg-primary/10" : "border-border")}>
              <div className="mb-2 flex h-10 overflow-hidden rounded" style={{ background: theme.preview.bg }}>
                <div className="w-1/4" style={{ background: theme.preview.sidebar }} />
                <div className="flex-1 p-2 space-y-1"><div className="h-1 w-3/4 rounded" style={{ background: theme.preview.text }} /><div className="h-1 w-1/2 rounded" style={{ background: theme.preview.accent }} /></div>
              </div>
              <span className="text-xs font-medium">{theme.label}</span>
            </button>)}
          </div>
          <label className="setup-toggle"><span><strong>Just the file tree</strong><small>Keep navigation quiet and give your files more room.</small></span>
            <Switch checked={settings.fileTreeOnly} onCheckedChange={(fileTreeOnly) => updateSettings({ fileTreeOnly })} aria-label="File tree only" />
          </label>
        </>}
        {step === 2 && <>
          <div className="setup-action-list">
            <button onClick={() => { close(); useEditorStore.getState().createTabFromTemplate("blank"); }}><FileText size={20} /><span><strong>Write your first note</strong><small>A blank page, ready for whatever is on your mind.</small></span></button>
            <button onClick={() => { close(); requestWorkspaceImport(); }}><Upload size={20} /><span><strong>Bring your files</strong><small>Import notes, PDFs, boards, and more from your device.</small></span></button>
            <button onClick={() => { close(); document.dispatchEvent(new CustomEvent("open-settings", { detail: { open: true, section: "guide" } })); }}><BookOpen size={20} /><span><strong>Learn as you go</strong><small>Find writing tips and keyboard shortcuts in the guide.</small></span></button>
          </div>
          <p className="text-xs text-muted-foreground">Tip: Ctrl/Cmd+N creates a note. Use the file menu to organise it, add tags, or export it.</p>
        </>}
        {error && <p role="alert" className="popup-error">{error}</p>}
      </div>
      <DialogFooter className="justify-between">
        <Button variant="ghost" size="sm" onClick={close}>{step === 2 ? "Explore workspace" : "Set up later"}</Button>
        <div className="flex gap-2">
          {step > 0 && <Button size="sm" variant="ghost" onClick={() => setStep(step - 1)}><ChevronLeft size={15} /> Back</Button>}
          {step < 2 && <Button size="sm" onClick={next}>Continue <ChevronRight size={15} /></Button>}
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
