"use client";

import { useRef, useCallback, useEffect, useState, type CSSProperties } from "react";
import { getTabWorkspaceId, useEditorStore } from "@/lib/store";
import { MarkdownEditor, MarkdownPreview, InlineMarkdownEditor, SelectionToolbar } from "@/components/editor";
import { GraphView } from "@/components/shell/graph-view";
import { WhiteboardView } from "@/components/shell/whiteboard";
import { MindmapView } from "@/components/shell/mindmap";
import { BoardDocument } from "@/components/workspace/board-document";
import { PdfEditorView } from "@/components/shell/pdf-editor";
import { Dashboard } from "@/components/shell/dashboard";
import { PaneResizeHandle } from "@/components/workspace/pane-resize-handle";
import { useLayoutSize } from "@/lib/use-layout-size";
import { getSplitLayout } from "@/lib/workbench-layout";
import { Link2 } from "lucide-react";

function syncMarkdownScroll(preview: HTMLElement, origin: "editor" | "preview") {
  const view = useEditorStore.getState().editorView;
  if (!view || view.scrollDOM.clientHeight === 0) return;
  const editor = view.scrollDOM;
  const editorMax = editor.scrollHeight - editor.clientHeight;
  const previewMax = preview.scrollHeight - preview.clientHeight;
  if (editorMax <= 0 || previewMax <= 0) return;
  const viewportTop = preview.getBoundingClientRect().top;
  const anchors = [{ editor: 0, preview: 0 }];
  for (const block of preview.querySelectorAll<HTMLElement>("article > [data-source-line]")) {
    const line = Number(block.dataset.sourceLine);
    if (line <= 1 || line > view.state.doc.lines) continue;
    const sourceTop = view.lineBlockAt(view.state.doc.line(line).from).top + view.documentPadding.top;
    const scale = preview.getBoundingClientRect().height / preview.offsetHeight || 1;
    const renderedTop = (block.getBoundingClientRect().top - viewportTop) / scale + preview.scrollTop;
    const last = anchors[anchors.length - 1];
    if (sourceTop > last.editor && renderedTop > last.preview && sourceTop < editorMax && renderedTop < previewMax) {
      anchors.push({ editor: sourceTop, preview: renderedTop });
    }
  }
  anchors.push({ editor: editorMax, preview: previewMax });
  const scrollTop = origin === "editor" ? editor.scrollTop : preview.scrollTop;
  const destination = origin === "editor" ? "preview" : "editor";
  const index = anchors.findIndex((anchor) => anchor[origin] >= scrollTop);
  if (index < 1) {
    (origin === "editor" ? preview : editor).scrollTop = index === 0 ? 0 : anchors.at(-1)![destination];
    return;
  }
  const [start, end] = [anchors[index - 1], anchors[index]];
  const fraction = (scrollTop - start[origin]) / (end[origin] - start[origin]);
  (origin === "editor" ? preview : editor).scrollTop = start[destination] + fraction * (end[destination] - start[destination]);
}

function MarkdownSplit({ style }: { style: CSSProperties }) {
  const splitRatio = useEditorStore((s) => s.settings.splitRatio ?? 0.5);
  const zoom = useEditorStore((s) => s.zoomLevel) / 100;
  const { ref: container, width, height } = useLayoutSize<HTMLElement>();
  const { stacked, minimum, maximum } = getSplitLayout(width, height);
  const [previewRatio, setPreviewRatio] = useState<number | null>(null);
  const [syncScroll, setSyncScroll] = useState(true);
  const ratio = Math.max(minimum, Math.min(maximum, previewRatio ?? Math.round(splitRatio * 100)));
  const length = stacked ? height : width;

  // Synced scroll state — shared between editor and preview
  const scrollingRef = useRef<"editor" | "preview" | null>(null);
  const scrollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const onEditorScroll = useCallback(() => {
    if (!syncScroll || scrollingRef.current === "preview") return;
    scrollingRef.current = "editor";
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => { scrollingRef.current = null; }, 100);
    const previewEl = container.current?.querySelector<HTMLElement>("#sync-preview");
    if (previewEl) syncMarkdownScroll(previewEl, "editor");
  }, [container, syncScroll]);

  const onPreviewScroll = useCallback((e: React.UIEvent<HTMLDivElement>) => {
    if (!syncScroll || scrollingRef.current === "editor") return;
    scrollingRef.current = "preview";
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
    scrollTimeoutRef.current = setTimeout(() => { scrollingRef.current = null; }, 100);
    syncMarkdownScroll(e.currentTarget, "preview");
  }, [syncScroll]);

  useEffect(() => () => {
    if (scrollTimeoutRef.current) clearTimeout(scrollTimeoutRef.current);
  }, []);

  const tracks = `minmax(0, ${ratio}fr) 6px minmax(0, ${100 - ratio}fr)`;
  return (
    <main
      ref={container}
      className="markdown-split-view"
      data-stacked={stacked || undefined}
      style={{ ...style, [stacked ? "gridTemplateRows" : "gridTemplateColumns"]: tracks }}
    >
      <SelectionToolbar />
      <div className="markdown-split-source">
        <div className="markdown-pane-header"><span>Source</span></div>
        <MarkdownEditor onScroll={onEditorScroll} />
      </div>
      <PaneResizeHandle
        className="markdown-split-handle"
        label="Resize editor and preview"
        axis={stacked ? "y" : "x"}
        value={ratio}
        min={minimum}
        max={maximum}
        step={5}
        unitsPerPixel={100 / Math.max(1, (length - 6) * zoom)}
        unit="%"
        onPreview={setPreviewRatio}
        onCommit={(next) => useEditorStore.getState().updateSettings({ splitRatio: next / 100 })}
      />
      <div className="markdown-split-preview">
        <div className="markdown-pane-header">
          <span>Preview</span>
          <button
            type="button"
            className="markdown-scroll-sync"
            aria-label="Sync scrolling"
            aria-pressed={syncScroll}
            title={syncScroll ? "Scroll source and preview separately" : "Sync source and preview scrolling"}
            onClick={() => {
              if (!syncScroll) {
                const preview = container.current?.querySelector<HTMLElement>("#sync-preview");
                if (preview) syncMarkdownScroll(preview, "editor");
              }
              setSyncScroll(!syncScroll);
            }}
          >
            <Link2 size={15} aria-hidden />
          </button>
        </div>
        <MarkdownPreview id="sync-preview" onScroll={onPreviewScroll} split />
      </div>
    </main>
  );
}

export function MainContent() {
  const viewMode = useEditorStore((s) => s.viewMode);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeProfileId = useEditorStore((s) => s.activeProfileId);
  const activeTab = useEditorStore((s) => s.tabs.find((t) => t.id === s.activeTabId && getTabWorkspaceId(t) === activeProfileId));
  const settings = useEditorStore((s) => s.settings);

  // Build style overrides from settings
  const editorStyle: React.CSSProperties = {
    fontSize: settings.fontSize,
    lineHeight: settings.lineHeight,
  };

  if (viewMode === "graph") {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <GraphView />
      </main>
    );
  }

  if (activeTab?.noteType === "whiteboard") {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <WhiteboardView key={activeTab.id} tabId={activeTab.id} />
      </main>
    );
  }

  if (activeTab?.noteType === "mindmap") {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <MindmapView key={activeTab.id} tabId={activeTab.id} />
      </main>
    );
  }

  if (activeTab?.noteType === "kanban") {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <BoardDocument key={activeTabId} />
      </main>
    );
  }

  if (activeTab?.noteType === "pdf") {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <PdfEditorView key={activeTabId} />
      </main>
    );
  }

  if (!activeTabId || !activeTab) {
    return (
      <main className="flex flex-1 overflow-hidden bg-background">
        <Dashboard />
      </main>
    );
  }

  if (viewMode === "split") return <MarkdownSplit style={editorStyle} />;

  return (
    <main className="flex flex-1 flex-col overflow-hidden bg-background" style={editorStyle}>
      <SelectionToolbar />
      {viewMode === "editor" ? (
        <>
          <MarkdownEditor />
        </>
      ) : viewMode === "inline" ? (
        <>
          <InlineMarkdownEditor />
        </>
      ) : (
        <MarkdownPreview />
      )}
    </main>
  );
}
