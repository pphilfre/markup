"use client";

import { useEditorStore } from "@/lib/store";
import { useLayoutSize } from "@/lib/use-layout-size";
import { TaskView } from "./task-view";

export function BoardDocument() {
  const id = useEditorStore((state) => state.activeTabId);
  const readable = useEditorStore((state) => !!(id && state.projectData.boards[id]));
  const { ref, width } = useLayoutSize<HTMLDivElement>();
  return (
    <div ref={ref} className="workbench-page-scroll">
      {id && width > 0 && (
        <div className="workspace-page">
          {readable ? <TaskView key={id} boardId={id} initialView={width < 520 ? "list" : "board"} />
            : <p role="alert">This board could not be read. Its original contents have been preserved.</p>}
        </div>
      )}
    </div>
  );
}
