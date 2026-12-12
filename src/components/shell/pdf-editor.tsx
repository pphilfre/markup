"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import dynamic from "next/dynamic";
import { CloudUpload, Ellipsis, FileDown, FileText, HardDrive, Loader2, Upload, X } from "lucide-react";
import "pdfjs-annotation-extension-for-react/style";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuthState } from "@/components/convex-client-provider";
import { useDbMutation, useDbQueryStatus } from "@/lib/db-hooks";
import { useEditorStore } from "@/lib/store";
import { useLayoutSize } from "@/lib/use-layout-size";
import { cn } from "@/lib/utils";
import { getDbProvider } from "@/lib/db-provider";
import { getDesktopToken, isTauri, signIn } from "@/lib/tauri";

// Types are imported lazily to avoid static resolution of the optional package at build time.
type IAnnotationStore = import("pdfjs-annotation-extension-for-react").IAnnotationStore;
type PdfAnnotatorProps = import("pdfjs-annotation-extension-for-react").PdfAnnotatorProps;

const PdfAnnotator = dynamic<PdfAnnotatorProps>(
  async () => {
    const mod = await import("pdfjs-annotation-extension-for-react");
    const worker = (globalThis as typeof globalThis & {
      pdfjsLib?: { GlobalWorkerOptions?: { workerSrc: string } };
    }).pdfjsLib?.GlobalWorkerOptions;
    const encodedWorker = "data:text/javascript;base64,";
    if (worker?.workerSrc.startsWith(encodedWorker)) {
      // The annotator bundles its matching worker. Use a blob URL allowed by the app's CSP.
      const bytes = fromBase64(worker.workerSrc.slice(encodedWorker.length));
      worker.workerSrc = URL.createObjectURL(new Blob([toArrayBuffer(bytes)], { type: "text/javascript" }));
    }
    return mod.PdfAnnotator;
  },
  { ssr: false, loading: () => (
    <div className="flex h-full items-center justify-center gap-2 text-sm text-muted-foreground" role="status">
      <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden /> Preparing PDF viewer…
    </div>
  ) }
);

interface PdfTabData {
  version: number;
  fileName: string | null;
  source: "local" | "online";
  dataBase64: string | null;
  storageId: string | null;
  annotations: IAnnotationStore[];
}

interface PdfActionsProps {
  save: () => void;
  exportToExcel: (fileName?: string) => void;
  exportToPdf: (fileName?: string) => void;
  getAnnotations: () => IAnnotationStore[];
}

const EMPTY_PDF_DATA: PdfTabData = {
  version: 1,
  fileName: null,
  source: "local",
  dataBase64: null,
  storageId: null,
  annotations: [],
};

function parsePdfTabData(content: string): PdfTabData {
  try {
    const parsed = JSON.parse(content) as Partial<PdfTabData>;
    if (!parsed || typeof parsed !== "object") return EMPTY_PDF_DATA;
    const normalizedSource =
      parsed.source === "online" || (parsed.source as string) === "convex" ? "online" : "local";
    return {
      version: 1,
      fileName: typeof parsed.fileName === "string" ? parsed.fileName : null,
      source: normalizedSource,
      dataBase64: typeof parsed.dataBase64 === "string" ? parsed.dataBase64 : null,
      storageId: typeof parsed.storageId === "string" ? parsed.storageId : null,
      annotations: Array.isArray(parsed.annotations) ? parsed.annotations : [],
    };
  } catch {
    return EMPTY_PDF_DATA;
  }
}

function normalizePdfTitle(name: string): string {
  const trimmed = name.trim();
  if (!trimmed) return "Document.pdf";
  return trimmed.toLowerCase().endsWith(".pdf") ? trimmed : `${trimmed}.pdf`;
}

function fileNameWithoutExt(name: string): string {
  return name.replace(/\.pdf$/i, "");
}

function toBase64(data: ArrayBuffer): string {
  const bytes = new Uint8Array(data);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const chunk = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...chunk);
  }
  return btoa(binary);
}

function fromBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

export function PdfEditorView() {
  const { ref: pane, width } = useLayoutSize<HTMLDivElement>();
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId));
  const updateContent = useEditorStore((s) => s.updateContent);
  const updateTitle = useEditorStore((s) => s.updateTitle);
  const closeTab = useEditorStore((s) => s.closeTab);
  const appearance = useEditorStore((s) => s.theme);

  const { isAuthenticated, isLoading: isLoadingAuth, user } = useAuthState();
  const userId = user?.id ?? null;
  const isPostgresProvider = getDbProvider() === "postgres";

  const generateUploadUrl = useDbMutation("pdfFiles.generateUploadUrl");
  const upsertPdfFile = useDbMutation("pdfFiles.upsert");
  const { data: remoteFileUrl, error: fileUrlError, retry: retryFileUrl } = useDbQueryStatus(
    "pdfFiles.getFileUrl",
    userId && activeTabId ? { userId, tabId: activeTabId } : "skip"
  );

  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<string>("");
  const [remotePdfData, setRemotePdfData] = useState<number[] | null>(null);
  const [isLoadingRemotePdf, setIsLoadingRemotePdf] = useState(false);
  const [remoteError, setRemoteError] = useState("");
  const [remoteRetry, setRemoteRetry] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const tabData = useMemo(() => parsePdfTabData(activeTab?.content ?? ""), [activeTab?.content]);

  const needsRemoteFile = tabData.source === "online" && !tabData.dataBase64;
  const missingRemoteFile = needsRemoteFile && !!userId && remoteFileUrl === null;

  const writeTabData = useCallback(
    (next: PdfTabData) => {
      if (!activeTabId) return;
      updateContent(activeTabId, JSON.stringify(next));
    },
    [activeTabId, updateContent]
  );

  const setTabOrigin = useCallback((origin: "local" | "online") => {
    if (!activeTabId) return;
    useEditorStore.setState((s) => ({
      tabs: s.tabs.map((t) => (t.id === activeTabId ? { ...t, origin } : t)),
    }));
  }, [activeTabId]);

  useEffect(() => {
    if (!activeTabId || !userId) return;
    if (tabData.source === "online") return;
    if (tabData.dataBase64) return;
    if (!remoteFileUrl) return;

    writeTabData({
      ...tabData,
      source: "online",
    });
    setTabOrigin("online");
  }, [activeTabId, remoteFileUrl, setTabOrigin, tabData, userId, writeTabData]);

  useEffect(() => {
    if (!activeTabId || !userId || tabData.source !== "online" || tabData.dataBase64) {
      setIsLoadingRemotePdf(false);
      setRemotePdfData(null);
      return;
    }

    if (remoteFileUrl === undefined) {
      return;
    }

    if (!remoteFileUrl) {
      setIsLoadingRemotePdf(false);
      setRemotePdfData(null);
      return;
    }

    const controller = new AbortController();

    const loadRemotePdf = async () => {
      setIsLoadingRemotePdf(true);
      setRemotePdfData(null);
      setRemoteError("");

      try {
        let lastError: Error | null = null;

        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const headers: HeadersInit | undefined =
              isPostgresProvider && isTauri()
                ? (() => {
                    const token = getDesktopToken();
                    return token ? { Authorization: `Bearer ${token}` } : undefined;
                  })()
                : undefined;
            const response = await fetch(remoteFileUrl, {
              cache: "no-store",
              signal: controller.signal,
              headers,
              ...(isPostgresProvider ? { credentials: "include" } : {}),
            });
            if (!response.ok) {
              throw new Error(`Failed to download online PDF (${response.status}).`);
            }

            const buffer = await response.arrayBuffer();
            if (buffer.byteLength <= 0) {
              throw new Error("Online PDF is empty (0 bytes). Please re-upload the file.");
            }

            if (controller.signal.aborted) return;
            setRemotePdfData(Array.from(new Uint8Array(buffer)));
            setStatus("");
            return;
          } catch (err) {
            if (controller.signal.aborted) return;
            lastError = err instanceof Error ? err : new Error("Failed to load online PDF.");
          }
        }

        throw lastError ?? new Error("Failed to load online PDF.");
      } catch (err) {
        if (controller.signal.aborted) return;
        setRemotePdfData(null);
        const message = err instanceof Error ? err.message : "Failed to load online PDF.";
        setRemoteError(message);
      } finally {
        if (!controller.signal.aborted) {
          setIsLoadingRemotePdf(false);
        }
      }
    };

    void loadRemotePdf();

    return () => controller.abort();
  }, [
    activeTabId,
    remoteFileUrl,
    remoteRetry,
    tabData.dataBase64,
    tabData.source,
    userId,
    isPostgresProvider,
  ]);

  const uploadFileOnline = useCallback(
    async (file: File): Promise<string> => {
      if (!userId || !activeTabId) throw new Error("You need to be signed in to save online.");
      if (file.size <= 0) throw new Error("Cannot upload an empty PDF file.");

      const uploadUrl = await generateUploadUrl({});
      const uploadTarget = isPostgresProvider
        ? (() => {
            const resolved = new URL(uploadUrl, window.location.origin);
            resolved.searchParams.set("userId", userId);
            resolved.searchParams.set("tabId", activeTabId);
            resolved.searchParams.set("fileName", file.name);
            return resolved.toString();
          })()
        : uploadUrl;
      const headers: Record<string, string> = {
        "Content-Type": file.type || "application/pdf",
      };
      if (isPostgresProvider && isTauri()) {
        const token = getDesktopToken();
        if (token) {
          headers.Authorization = `Bearer ${token}`;
        }
      }
      const uploadResult = await fetch(uploadTarget, {
        method: "POST",
        headers,
        ...(isPostgresProvider ? { credentials: "include" } : {}),
        body: file,
      });

      if (!uploadResult.ok) {
        throw new Error("Upload failed.");
      }

      const body = (await uploadResult.json()) as { storageId?: string };
      if (!body.storageId) {
        throw new Error("Upload did not return a storageId.");
      }

      await upsertPdfFile({
        userId,
        tabId: activeTabId,
        storageId: body.storageId,
        fileName: file.name,
        mimeType: file.type || "application/pdf",
        size: file.size,
      });

      return body.storageId;
    },
    [activeTabId, generateUploadUrl, upsertPdfFile, userId, isPostgresProvider]
  );

  const importPdfFile = useCallback(
    async (file: File) => {
      if (!activeTabId) return;
      setBusy(true);
      setStatus("");

      try {
        const fileName = normalizePdfTitle(file.name);
        if (!file.size) throw new Error("Choose a PDF file that contains data.");

        if (isAuthenticated && userId) {
          const storageId = await uploadFileOnline(file);
          writeTabData({
            version: 1,
            fileName,
            source: "online",
            storageId,
            dataBase64: null,
            annotations: missingRemoteFile ? tabData.annotations : [],
          });
          setTabOrigin("online");
          if (!missingRemoteFile) updateTitle(activeTabId, fileName);
          setStatus("Saved online.");
          return;
        }

        const base64 = toBase64(await file.arrayBuffer());
        writeTabData({
          version: 1,
          fileName,
          source: "local",
          storageId: null,
          dataBase64: base64,
          annotations: [],
        });
        setTabOrigin("local");
        updateTitle(activeTabId, fileName);
        setStatus("Saved locally.");
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to import PDF.";
        setStatus(message);
      } finally {
        setBusy(false);
      }
    },
    [activeTabId, isAuthenticated, missingRemoteFile, setTabOrigin, tabData.annotations, updateTitle, uploadFileOnline, userId, writeTabData]
  );

  const handleImportChange = useCallback(
    async (event: ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = "";
      if (!file) return;
      await importPdfFile(file);
    },
    [importPdfFile]
  );

  const saveOnline = useCallback(async () => {
    if (!isAuthenticated || !userId) {
      setStatus("Sign in to save online.");
      return;
    }
    if (!activeTabId) return;

    if (tabData.source === "online") {
      setStatus("Already saved online.");
      return;
    }
    if (!tabData.dataBase64) {
      setStatus("Import a PDF first.");
      return;
    }

    setBusy(true);
    setStatus("");

    try {
      const bytes = fromBase64(tabData.dataBase64);
      const fileName = normalizePdfTitle(tabData.fileName ?? activeTab?.title ?? "Document.pdf");
      const file = new File([toArrayBuffer(bytes)], fileName, { type: "application/pdf" });
      const storageId = await uploadFileOnline(file);

      writeTabData({
        ...tabData,
        source: "online",
        storageId,
        dataBase64: null,
        fileName,
      });
      setTabOrigin("online");
      setStatus("Saved online.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save online.";
      setStatus(message);
    } finally {
      setBusy(false);
    }
  }, [activeTab?.title, activeTabId, isAuthenticated, setTabOrigin, tabData, uploadFileOnline, userId, writeTabData]);

  const saveLocal = useCallback(async () => {
    if (!activeTabId) return;

    if (!tabData.dataBase64 && (!remotePdfData || remotePdfData.length === 0)) {
      setStatus("Wait for the online PDF to load before saving locally.");
      return;
    }

    if (!tabData.dataBase64 && tabData.source !== "online") {
      setStatus("Import a PDF first.");
      return;
    }

    setBusy(true);
    setStatus("");

    try {
      let nextBase64 = tabData.dataBase64;

      if (!nextBase64 && tabData.source === "online" && remotePdfData && remotePdfData.length > 0) {
        nextBase64 = toBase64(toArrayBuffer(Uint8Array.from(remotePdfData)));
      }

      if (!nextBase64) {
        throw new Error("No PDF data available to save locally.");
      }

      const fileName = normalizePdfTitle(tabData.fileName ?? activeTab?.title ?? "Document.pdf");
      writeTabData({
        ...tabData,
        source: "local",
        storageId: null,
        dataBase64: nextBase64,
        fileName,
      });
      setTabOrigin("local");
      setStatus("Saved locally.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to save locally.";
      setStatus(message);
    } finally {
      setBusy(false);
    }
  }, [activeTab?.title, activeTabId, remotePdfData, setTabOrigin, tabData, writeTabData]);

  const saveAnnotations = useCallback((annotations: IAnnotationStore[]) => {
    writeTabData({ ...tabData, annotations });
    setStatus(tabData.source === "online" ? "Saved online." : "Saved locally.");
  }, [tabData, writeTabData]);

  const compactToolbar = width < 950;
  const hasDownloadBytes = !!tabData.dataBase64 || !!remotePdfData?.length;
  const canSaveOnline = isAuthenticated && tabData.source !== "online";
  const annotatorActions = useMemo(() => {
    const Actions = ({ save, exportToPdf }: PdfActionsProps) => {
      const openPicker = () => inputRef.current?.click();
      const exportPdf = () => exportToPdf(fileNameWithoutExt(activeTab?.title ?? "document"));
      const close = () => { if (activeTabId) closeTab(activeTabId); };
      return (
        <div className="flex items-center gap-1.5">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={handleImportChange}
          />
          <Button
            variant="outline"
            size={compactToolbar ? "icon-sm" : "sm"}
            onClick={save}
            disabled={busy}
            aria-label="Save annotations"
            title="Save annotations"
          >
            <CloudUpload />
            {!compactToolbar && "Save"}
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" size="icon-sm" aria-label="PDF actions"><Ellipsis /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={openPicker} disabled={busy}><Upload /> Import PDF</DropdownMenuItem>
              <DropdownMenuItem onSelect={saveLocal} disabled={busy || !hasDownloadBytes}><HardDrive /> Save on device</DropdownMenuItem>
              <DropdownMenuItem onSelect={saveOnline} disabled={busy || !canSaveOnline}><CloudUpload /> Save online</DropdownMenuItem>
              <DropdownMenuItem onSelect={exportPdf} disabled={busy}><FileDown /> Export PDF</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem onSelect={close}><X /> Close PDF</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    };

    Actions.displayName = "PdfAnnotatorActions";
    return Actions;
  }, [activeTab?.title, activeTabId, busy, canSaveOnline, closeTab, compactToolbar, handleImportChange, hasDownloadBytes, saveLocal, saveOnline]);

  const pdfData = useMemo(() => {
    if (tabData.dataBase64) {
      try {
        // Use number[] for local payloads to avoid ambiguous string parsing in the PDF loader.
        return Array.from(fromBase64(tabData.dataBase64));
      } catch {
        return undefined;
      }
    }
    if (tabData.source === "online" && remotePdfData && remotePdfData.length > 0) {
      return remotePdfData;
    }
    return undefined;
  }, [remotePdfData, tabData.dataBase64, tabData.source]);
  const hasPdf = Boolean(pdfData && pdfData.length > 0);
  const waitingForPdf = isLoadingRemotePdf || (needsRemoteFile && (isLoadingAuth || (!!userId && remoteFileUrl === undefined && !fileUrlError)));
  const needsSignIn = needsRemoteFile && !userId;
  const downloadFailed = needsRemoteFile && (!!fileUrlError || (!!remoteFileUrl && !!remoteError));

  if (!activeTabId) {
    return null;
  }

  return (
    <div ref={pane} className="relative flex h-full w-full min-w-0 flex-col overflow-hidden bg-background">
      {!hasPdf ? (
        <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center">
          <input
            ref={inputRef}
            type="file"
            accept="application/pdf,.pdf"
            className="hidden"
            onChange={handleImportChange}
          />
          {waitingForPdf ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status">
              <Loader2 className="h-4 w-4 motion-safe:animate-spin" aria-hidden /> Loading PDF…
            </div>
          ) : (
            <>
              <FileText size={24} className="text-muted-foreground" aria-hidden />
              <div className="grid max-w-sm gap-1.5">
                <h2 className="text-base font-semibold">
                  {missingRemoteFile ? "Online PDF unavailable" : needsSignIn ? "Sign in to open this PDF"
                    : downloadFailed ? "PDF download failed" : "Import a PDF"}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {missingRemoteFile ? "Choose the original PDF to reconnect it and keep your annotations."
                    : needsSignIn ? "This file is stored in your online workspace."
                    : downloadFailed ? (fileUrlError ? "Could not look up the online PDF. Retry or choose the original file." : remoteError)
                    : "Choose a PDF to start annotating."}
                </p>
              </div>
              {needsSignIn ? (
                <Button onClick={() => signIn(() => window.location.reload())}>Sign in</Button>
              ) : downloadFailed ? (
                <div className="flex gap-2">
                  <Button onClick={() => { retryFileUrl(); setRemoteRetry((attempt) => attempt + 1); }}>Retry download</Button>
                  <Button variant="outline" disabled={busy} onClick={() => inputRef.current?.click()}>Choose original PDF</Button>
                </div>
              ) : (
                <Button onClick={() => inputRef.current?.click()} disabled={busy} className="gap-1.5">
                  {busy ? <Loader2 className="h-4 w-4 motion-safe:animate-spin" /> : <Upload className="h-4 w-4" />}
                  {missingRemoteFile ? "Choose original PDF" : "Choose PDF"}
                </Button>
              )}
              {status && <p role="status" className="text-xs text-muted-foreground">{status}</p>}
            </>
          )}
        </div>
      ) : (
        <>
          <PdfAnnotator
            title={activeTab?.title ?? "PDF Editor"}
            appearance={appearance}
            locale="en-US"
            user={{ id: userId ?? "local-user", name: user?.firstName ?? user?.email ?? "Local User" }}
            {...(pdfData ? { data: pdfData } : {})}
            initialAnnotations={tabData.annotations}
            actions={annotatorActions}
            onSave={saveAnnotations}
            layoutStyle={{ width: "100%", height: "100%" }}
            enableNativeAnnotations
            defaultShowAnnotationsSidebar={width >= 1100}
          />
          <div
            className={cn(
              "pointer-events-none absolute bottom-3 left-3 rounded-md border border-border bg-background/90 px-2 py-1 text-[11px] text-muted-foreground shadow",
              status ? "opacity-100" : "opacity-0"
            )}
          >
            {status}
          </div>
        </>
      )}
    </div>
  );
}
