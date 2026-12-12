"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { CheckCheck, Link2 } from "lucide-react";
import { useEditorStore } from "@/lib/store";

const OPEN_LINK_PICKER_EVENT = "open-link-picker";

type ToolbarPosition = {
  x: number;
  y: number;
  above: boolean;
};

/** Keep the toolbar within the viewport beside the active selection. */
function getToolbarPosition(x: number, top: number, bottom: number): ToolbarPosition {
  const width = Math.min(200, window.innerWidth - 16);
  const above = top >= 44 || bottom + 44 > window.innerHeight;
  return {
    x: Math.min(window.innerWidth - width - 8, Math.max(8, x - width / 2)),
    y: above ? Math.min(window.innerHeight - 8, Math.max(40, top - 6)) : Math.max(8, bottom + 6),
    above,
  };
}

/** Show document actions beside an active Markdown selection. */
export function SelectionToolbar() {
  const editorView = useEditorStore((s) => s.editorView);
  const inlineSelection = useEditorStore((s) => s.inlineSelection);
  const inlineTextarea = useEditorStore((s) => s.inlineTextarea);

  const [position, setPosition] = useState<ToolbarPosition | null>(null);
  useEffect(() => {
    const element = editorView?.dom ?? inlineTextarea;
    if (!element) return undefined;
    let frame = 0;
    /** Measure the selection against the visible editor before placing the toolbar. */
    const measure = () => {
      if (editorView?.hasFocus) {
        const { from, to } = editorView.state.selection.main;
        const coords = from !== to ? editorView.coordsAtPos(to) : null;
        const pane = editorView.scrollDOM.getBoundingClientRect();
        setPosition(coords && coords.bottom >= pane.top && coords.top <= pane.bottom
          ? getToolbarPosition(coords.left, coords.top, coords.bottom)
          : null);
      } else if (inlineSelection && inlineTextarea && inlineTextarea === document.activeElement && inlineSelection.from !== inlineSelection.to) {
        const rect = inlineTextarea.getBoundingClientRect();
        const pane = inlineTextarea.closest(".markdown-live-scroll")?.getBoundingClientRect();
        setPosition(pane && rect.bottom > pane.top && rect.top < pane.bottom
          ? getToolbarPosition(rect.left + 108, Math.max(rect.top, pane.top), Math.min(rect.bottom, pane.bottom))
          : null);
      } else {
        setPosition(null);
      }
    };
    /** Coalesce viewport and editor events into one measurement per frame. */
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(measure);
    };
    const editorEvents = ["mouseup", "keyup", "touchend", "focusin", "focusout"];
    for (const event of editorEvents) element.addEventListener(event, schedule);
    window.addEventListener("scroll", schedule, true);
    window.addEventListener("resize", schedule);
    const observer = new ResizeObserver(schedule);
    observer.observe(element);
    schedule();

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      for (const event of editorEvents) element.removeEventListener(event, schedule);
      window.removeEventListener("scroll", schedule, true);
      window.removeEventListener("resize", schedule);
    };
  }, [editorView, inlineSelection, inlineTextarea]);

  if (!position || (!editorView && !inlineTextarea)) return null;

  return createPortal(
    <div
      role="group"
      aria-label="Selection actions"
      className="app-popover-surface fixed z-40 flex w-[min(200px,calc(100dvw-16px))] items-center justify-center gap-1 p-1 text-xs"
      style={{ left: position.x, top: position.y, transform: position.above ? "translateY(-100%)" : undefined }}
    >
        <button
          type="button"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => document.dispatchEvent(new CustomEvent(OPEN_LINK_PICKER_EVENT))}
          className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <Link2 className="h-3 w-3" />
          Link file
        </button>
        <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => useEditorStore.getState().createTaskFromSelection()} className="flex items-center gap-1 rounded-md px-2 py-1.5 text-xs text-muted-foreground hover:text-foreground hover:bg-muted"><CheckCheck className="h-3 w-3" />Create task</button>
    </div>,
    document.body,
  );
}
