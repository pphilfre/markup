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
import { FolderOpen, ChevronLeft, ChevronRight, FileText, Upload, BookOpen } from "lucide-react";
import { Cloud, Laptop, Check, GitBranch } from "lucide-react";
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
  const [confirmed, confirm] = useState(false);
  const [replay, setReplay] = useState(false);
  const cloud = getDbProvider() === "convex";
  const endpoint = process.env.NEXT_PUBLIC_CONVEX_URL;
  const available = !cloud || Boolean(endpoint);
  const [error, setError] = useState("");


  useEffect(() => {
    const show = () => {
      setReplay(Boolean(localStorage.getItem(FIRST_RUN_STORAGE_KEY) || useEditorStore.getState().tabs.length));
      confirm(true);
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
  const chooseSyncFolder = async () => {
    const { open } = await import("@tauri-apps/plugin-dialog");
    const folder = await open({ directory: true, title: "Choose where to save your files" });
    if (typeof folder === "string") useEditorStore.getState().setLocalSyncFolder(folder);
  };
  if (!hydrated || !open) return null;

  const stages = ["Sync", "Appearance", "First document"];
  return <Dialog open onOpenChange={(value) => { if (!value && replay) close(); }}>
    <DialogContent placement="edge" showCloseButton={false} className="setup-page inset-0">
      <header><strong>Markup</strong><ol>{stages.map((name,i) =>
        <li key={name} aria-current={step === i ? "step" : undefined}>
          {i < step ? <Check size={14}/> : i+1}<span>{name}</span>
        </li>)}</ol>{replay ? <Button variant="ghost" onClick={close}>Exit</Button> : <span/>}</header>
      <div className="setup-stage" key={step}>
        <div className="setup-art" aria-hidden>
          {step === 0 && <><Laptop/><i/><b><Cloud/></b><i/><FolderOpen/></>}
          {step === 1 && <div className="setup-sheets"><b/><b/><b><BookOpen/></b></div>}
          {step === 2 && <div className="setup-manuscript"><strong># First draft</strong><span>Write in Markdown.</span><span>Link a note with [[ ]]</span></div>}
        </div>
        <DialogHeader>
          <DialogTitle className="setup-heading">{["Where will your notes live?", "Make room for writing", "Open your first document"][step]}</DialogTitle>
          <DialogDescription>{[
            "Choose where to save your notes. You can start writing without an account.",
            "Choose a theme to preview it here. You can change it later in Appearance.",
            "Start a note, import your files or open a Markdown file from GitHub.",
          ][step]}</DialogDescription>
        </DialogHeader>
        {step === 0 && <>
          <button className="setup-server" aria-pressed={confirmed} onClick={() => confirm(true)}>
            <Cloud/><span><strong>{cloud ? available ? "Sync with Markup Cloud" : "Device storage" : "Sync with your workspace"}</strong>
            <small>{!available ? "Server unavailable in this build. Continue with device storage." : isAuthenticated ? "Signed in. Sync is enabled for this account." : "Sign in to sync across devices. Until then, notes stay here."}</small></span>
            <span className="setup-check">{confirmed && <Check size={16}/>}</span>
          </button>
          {available && !isAuthenticated && <button className="setup-server" aria-pressed={!confirmed} onClick={() => confirm(false)}><Laptop/><span><strong>Only on this device</strong><small>Keep notes here until you sign in. Clearing browser data may erase them.</small></span><span className="setup-check">{!confirmed && <Check size={16}/>}</span></button>}
          <div className="flex flex-wrap gap-2">
          {isTauri() && <Button variant="outline" onClick={() => void chooseSyncFolder().catch(() => setError("Couldn’t open the folder picker. Try again."))}><FolderOpen/> {localSyncFolder ? "Change local folder" : "Choose local folder"}</Button>}
          </div>
          {localSyncFolder && <small className="break-all">{localSyncFolder}</small>}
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
            <button onClick={() => { close(); useEditorStore.getState().navigate("github"); }}><GitBranch size={20}/><span><strong>Open a GitHub repository</strong><small>Edit a public repository’s Markdown and export your changes.</small></span></button>
            <button onClick={() => { close(); useEditorStore.getState().createTabFromTemplate("blank"); }}><FileText size={20} /><span><strong>Write your first note</strong><small>A blank page, ready for whatever is on your mind.</small></span></button>
            <button onClick={() => { close(); requestWorkspaceImport(); }}><Upload size={20} /><span><strong>Bring your files</strong><small>Import notes, PDFs, boards, and more from your device.</small></span></button>
            <button onClick={() => { close(); document.dispatchEvent(new CustomEvent("open-settings", { detail: { open: true, section: "guide" } })); }}><BookOpen size={20} /><span><strong>Learn as you go</strong><small>Find writing tips and keyboard shortcuts in the guide.</small></span></button>
          </div>
          <p className="text-xs text-muted-foreground">Press Ctrl/Cmd+N to create a note. Type [[ to link another note, or hover over a file in the sidebar to add a tag.</p>
        </>}
        {error && <p role="alert" className="popup-error">{error}</p>}
      </div>
      <DialogFooter className="setup-footer">
        {step > 0 && <Button variant="ghost" onClick={() => setStep(step - 1)}><ChevronLeft/> Back</Button>}
        {step === 2 ? <Button onClick={close}>Explore workspace</Button> :
          <Button onClick={() => {
            if (!step && cloud && confirmed) useEditorStore.getState().setServerMode("online");
            if (!step && available && confirmed && !isAuthenticated) {
              void signIn(() => window.location.reload());
              return;
            }
            setError("");
            setStep(step + 1);
          }}>{step === 0 ? available && confirmed ? isAuthenticated ? "Continue with cloud" : "Sign in to sync" : "Continue on this device" : "Continue"} <ChevronRight/></Button>}
      </DialogFooter>
    </DialogContent>
  </Dialog>;
}
