"use client";
import {
  AlertCircle,
  Check,
  Cloud,
  CloudOff,
  HardDrive,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useLocalSaveState } from "@/lib/save-state";
import { flushLocalSave, useEditorStore } from "@/lib/store";
import { triggerManualSync, useSyncState } from "@/lib/sync-state";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFileSaveState } from "@/lib/file-save-state";

export function SaveStatus({ compact = false, iconOnly = false }: { compact?: boolean; iconOnly?: boolean }) {
  const local = useLocalSaveState(),
    cloud = useSyncState(),
    files = useFileSaveState();
  const folder = useEditorStore((s) => s.localSyncFolder);
  const error =
    local.status === "error" ||
    cloud.status === "error" ||
    Boolean(folder && files.status === "error");
  const saving = local.status === "saving";
  const Icon = error ? AlertCircle : saving ? Loader2 : Check;
  const label =
    local.status === "error"
      ? "Device save failed"
      : error
        ? (cloud.status === "error" ? "Cloud sync failed" : "Folder sync failed")
        : saving
          ? "Saving to this device…"
          : local.status === "saved"
            ? cloud.status === "synced" ? "Cloud synced" : cloud.status === "syncing" ? "Syncing changes..." : "Saved on this device"
            : "Device storage ready";
  return (
    <Popover>
      <PopoverTrigger
        aria-label={label}
        title={label}
        className={`workspace-save-status${error ? " save-error" : ""}${compact ? " save-compact" : ""}`}
      >
        <Icon size={14} className={saving ? "animate-spin" : ""} />
        {!iconOnly && <span>{label}</span>}
      </PopoverTrigger>
      <PopoverContent aria-label="Save status" className="workspace-save-popover" align={compact ? "end" : "start"}>
        <h3>Save status</h3>
        <div>
          <HardDrive size={16} />
          <p>
            <strong>This device</strong>
            <span>
              {local.status === "error"
                ? local.error
                : local.savedAt
                  ? `Last saved at ${new Date(local.savedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
                  : "Autosave is on."}
            </span>
          </p>
        </div>
        {local.status === "error" && (
          <button onClick={() => void flushLocalSave().catch(() => {})}>
            <RefreshCw size={13} />
            Retry device save
          </button>
        )}
        <div>
          {cloud.status === "offline" ? (
            <CloudOff size={16} />
          ) : (
            <Cloud size={16} />
          )}
          <p>
            <strong>Cloud sync</strong>
            <span>
              {cloud.status === "error"
                ? "Sync failed."
                : cloud.status === "pending" ? "Waiting for a pause in editing"
                : cloud.status === "synced"
                  ? "Up to date"
                  : cloud.status === "syncing"
                    ? "Syncing changes…"
                    : cloud.status === "offline"
                      ? "Waiting for a connection"
                      : cloud.status === "disabled"
                        ? "Off"
                        : "Sign in to sync across devices."}
            </span>
          </p>
        </div>
        {cloud.status === "pending" && <button onClick={triggerManualSync}><RefreshCw size={13}/> Sync now</button>}
        {cloud.status === "error" && (
          <button onClick={triggerManualSync}>
            <RefreshCw size={13} />
            Retry cloud sync
          </button>
        )}
        {folder && (
          <div>
            <HardDrive size={16} />
            <p>
              <strong>Folder mirror</strong>
              <span>
                {files.status === "error"
                  ? files.error
                  : files.status === "saved"
                    ? "Last folder write completed"
                    : "Waiting for folder sync"}
              </span>
            </p>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
