"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AccountTools } from "../account-tools";
import { useDbMutation, useDbQuery } from "@/lib/db-hooks";
import { useAuthState } from "@/components/convex-client-provider";
import { signIn } from "@/lib/tauri";
import { useEditorStore } from "@/lib/store";
import { isTauri } from "@/lib/tauri";
import { writeClipboardText } from "@/lib/clipboard";
import { normalizeSlug } from "@/lib/site-slug";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Copy, ExternalLink, Check } from "lucide-react";

interface PublishDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  tabId?: string | null;
}

function getSiteOrigin(): string {
  if (typeof window === "undefined") return "";
  if (isTauri()) return "https://markup.freddiephilpot.dev";
  return window.location.origin;
}

export function PublishDialog({ open, onOpenChange, tabId }: PublishDialogProps) {
  const { isAuthenticated, user } = useAuthState();
  const userId = user?.id ?? null;

  const tabs = useEditorStore((s) => s.tabs);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const targetTabId = tabId ?? activeTabId;
  const tab = tabs.find((t) => t.id === targetTabId);
  const tabTitle = tab?.title ?? null;

  const existingSite = useDbQuery(
    "sites.getByOwnerTab",
    userId && targetTabId ? { ownerUserId: userId, tabId: targetTabId } : "skip"
  );

  const publish = useDbMutation("sites.publish");
  const unpublish = useDbMutation("sites.unpublish");

  const [slugInput, setSlugInput] = useState("");
  const normalizedSlug = useMemo(() => normalizeSlug(slugInput), [slugInput]);
  const [publishing, setPublishing] = useState(false);
  const [unpublishing, setUnpublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    const initial = existingSite?.slug ?? (tabTitle ? normalizeSlug(tabTitle.replace(/\.(md|canvas|mindmap|kanban|pdf)$/, "")) : "");
    queueMicrotask(() => {
      setSlugInput(initial);
      setError(null);
      setCopied(false);
    });
  }, [open, existingSite?.slug, tabTitle]);

  const siteUrl = existingSite?.slug ? `${getSiteOrigin()}/sites/${existingSite.slug}` : null;

  const handlePublish = useCallback(async () => {
    if (!userId || !tab || !targetTabId) return;
    setPublishing(true);
    setError(null);
    try {
      await publish({
        ownerUserId: userId,
        tabId: targetTabId,
        slug: slugInput,
        title: tab.title,
        content: tab.content,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to publish site.");
    } finally {
      setPublishing(false);
    }
  }, [publish, slugInput, tab, targetTabId, userId]);

  const handleUnpublish = useCallback(async () => {
    if (!userId || !targetTabId) return;
    setUnpublishing(true);
    setError(null);
    try {
      await unpublish({ ownerUserId: userId, tabId: targetTabId });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to unpublish site.");
    } finally {
      setUnpublishing(false);
    }
  }, [targetTabId, unpublish, userId]);

  const handleCopyLink = useCallback(async () => {
    if (!siteUrl) return;
    try {
      await writeClipboardText(siteUrl);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }, [siteUrl]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={isAuthenticated ? "workflow-dialog" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle>Publish to the web</DialogTitle>
          <DialogDescription>
            {isAuthenticated ? "Anyone with the URL can view the published page." : "Sign in to publish this note as a public page."}
          </DialogDescription>
        </DialogHeader>
        {isAuthenticated && (
          <div className="workflow-dialog-body popup-form">
            <div className="flex items-center gap-3 border-b pb-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted"><AccountTools/></span>
              <div className="min-w-0"><strong className="block truncate">{tab?.title}</strong>
              <small>{existingSite ? "Published · Update the public copy" : "Public page"} · {user?.firstName || "Your account"}</small></div>
            </div>
            <div className="popup-field">
              <Label htmlFor="site-slug">Site URL</Label>
              <div className="popup-file-name">
                <span>/sites/</span>
                <Input id="site-slug" value={slugInput} onChange={(event) => setSlugInput(event.currentTarget.value)}
                  placeholder="my-notes" />
              </div>
              <p className="popup-note">{getSiteOrigin()}/sites/{normalizedSlug || "…"}</p>
            </div>
            {siteUrl && (
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={handleCopyLink}>
                  {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy link"}
                </Button>
                <Button variant="outline" size="sm" asChild>
                  <a href={siteUrl} target="_blank" rel="noopener noreferrer"><ExternalLink /> Open site</a>
                </Button>
              </div>
            )}
            {error && <p role="alert" className="popup-error">{error}</p>}
          </div>
        )}
        <DialogFooter>
          {!isAuthenticated ? <Button onClick={() => signIn(() => window.location.reload())}>Sign in</Button> : (
            <>
              {existingSite?.slug && <Button variant="ghost" onClick={handleUnpublish} disabled={publishing || unpublishing}>
                {unpublishing ? "Unpublishing…" : "Unpublish"}
              </Button>}
              <Button onClick={handlePublish} disabled={!tab || publishing || unpublishing || normalizedSlug.length < 3}>
                {publishing ? "Publishing…" : existingSite ? "Update site" : "Publish"}
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
