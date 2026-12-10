"use client";

import { useEffect, useRef } from "react";
import { useEditorStore } from "./store";

export function readCanvasContent<T extends object>(tabId: string): Partial<T> {
  const content = useEditorStore.getState().tabs.find((tab) => tab.id === tabId)?.content;
  if (!content) return {};
  try {
    const data = JSON.parse(content);
    return data && typeof data === "object" ? data : {};
  } catch {
    return {};
  }
}

export function useCanvasContentSave(tabId: string, serialize: () => string) {
  const lastScheduled = useRef(serialize);
  const pending = useRef<{ serialize: () => string; timer: ReturnType<typeof setTimeout> } | null>(null);

  useEffect(() => {
    if (lastScheduled.current === serialize) return;
    lastScheduled.current = serialize;
    if (pending.current) clearTimeout(pending.current.timer);
    pending.current = {
      serialize,
      timer: setTimeout(() => {
        pending.current = null;
        useEditorStore.getState().updateContent(tabId, serialize());
      }, 800),
    };
  }, [serialize, tabId]);

  useEffect(() => () => {
    const save = pending.current;
    if (!save) return;
    clearTimeout(save.timer);
    pending.current = null;
    useEditorStore.getState().updateContent(tabId, save.serialize());
  }, [tabId]);
}
