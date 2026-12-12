"use client";

import { useCallback, useEffect, useState } from "react";
import { getTabWorkspaceId, useEditorStore, type EditorState } from "./store";
import { VisitHistory } from "./navigation-history";

function location(state: EditorState) {
  return { workspaceId: state.activeProfileId, tabId: state.activeTabId,
    navigation: state.navigation, graph: state.viewMode === "graph" };
}
type Visit = ReturnType<typeof location>;
function visitKey(visit: Visit) {
  return JSON.stringify([visit.workspaceId, visit.graph ? "graph" : visit.tabId ?? visit.navigation]);
}

export function useNavigationHistory() {
  const [history] = useState(() => new VisitHistory(location(useEditorStore.getState()), visitKey));
  const [available, setAvailable] = useState({ back: false, forward: false });
  const [restoring] = useState(() => ({ current: false }));
  const refresh = useCallback(() => setAvailable({ back: history.canGoBack, forward: history.canGoForward }), [history]);
  useEffect(() => useEditorStore.subscribe((state, previous) => {
    if (restoring.current) return;
    if (!previous._hydrated) { history.reset(location(state)); return; }
    if (visitKey(location(state)) === visitKey(location(previous))) return;
    history.visit(location(state));
    refresh();
  }), [history, refresh, restoring]);

  const move = useCallback((direction: "back" | "forward") => {
    const state = useEditorStore.getState();
    const visit = history.move(direction, (entry) =>
      state.profiles.some((profile) => profile.id === entry.workspaceId) &&
      (!entry.tabId || state.tabs.some((tab) => tab.id === entry.tabId && getTabWorkspaceId(tab) === entry.workspaceId)) &&
      (Boolean(entry.tabId) || entry.graph || (
        (!entry.navigation.projectId || Boolean(state.projectData.projects[entry.navigation.projectId])) &&
        (!entry.navigation.folderId || state.folders.some((folder) => folder.id === entry.navigation.folderId)))));
    if (visit) {
      restoring.current = true;
      try {
        state.switchProfile(visit.workspaceId);
        if (visit.tabId) useEditorStore.getState().openTab(visit.tabId);
        else useEditorStore.getState().navigate(visit.navigation.page, visit.navigation.projectId, visit.navigation.folderId);
        if (visit.graph) useEditorStore.setState({ viewMode: "graph" });
      } finally { restoring.current = false; }
    }
    refresh();
  }, [history, refresh, restoring]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      move(event.key === "ArrowLeft" ? "back" : "forward");
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [move]);
  return { ...available, move };
}
