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
  const baseline = useRef(useEditorStore.getState().tabs.find((tab) => tab.id === tabId)?.content);
  const commit = (serializeDraft: () => string) => {
    const state = useEditorStore.getState();
    const tab = state.tabs.find((tab) => tab.id === tabId);
    if (!tab) return;
    const content = serializeDraft();
    if (tab.content !== baseline.current && tab.content !== content) {
      // Preserve both versions; a delayed draft must never replace a synced file.
      const history = state.documentHistory[tabId] ?? [];
      if (!history.some((entry) => entry.content === content)) {
        useEditorStore.setState({ documentHistory: { ...state.documentHistory, [tabId]: [
          { id: crypto.randomUUID(), title: tab.title, content, savedAt: Date.now(), reason: "conflict" as const }, ...history,
        ].slice(0, 10) } });
      }
      return;
    }
    baseline.current = content;
    state.updateContent(tabId, content);
  };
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
        commit(serialize);
      }, 800),
    };
  }, [serialize, tabId]);

  useEffect(() => () => {
    const save = pending.current;
    if (!save) return;
    clearTimeout(save.timer);
    pending.current = null;
    commit(save.serialize);
  }, [tabId]);
}
