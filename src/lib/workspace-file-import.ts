import type { NoteType, Tab } from "./store";

export const WORKSPACE_IMPORT_EVENT = "workspace-import-files";
export type WorkspaceImportRequest = { files?: File[]; folderId?: string | null; pdfOnly?: boolean };

export function requestWorkspaceImport(detail: WorkspaceImportRequest = {}) {
  document.dispatchEvent(new CustomEvent(WORKSPACE_IMPORT_EVENT, { detail }));
}

const FILE_TYPES: Record<string, NoteType> = {
  ".md": "note",
  ".markdown": "note",
  ".txt": "note",
  ".canvas": "whiteboard",
  ".mindmap": "mindmap",
  ".kanban": "kanban",
  ".pdf": "pdf",
};

export const WORKSPACE_IMPORT_ACCEPT = Object.keys(FILE_TYPES).join(",");

async function readPdf(file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!bytes.length) throw new Error("The PDF is empty.");
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(index, index + 0x8000));
  }
  return JSON.stringify({
    version: 1,
    fileName: file.name,
    source: "local",
    dataBase64: btoa(binary),
    storageId: null,
    annotations: [],
  });
}

export async function readWorkspaceFile(file: File, workspaceId: string): Promise<Tab> {
  const extension = file.name.match(/\.[^.]+$/)?.[0] ?? "";
  const noteType = FILE_TYPES[extension.toLowerCase()];
  if (!noteType) throw new Error("Unsupported file type.");
  const title = file.name.slice(0, -extension.length) + (noteType === "note" ? ".md" : extension.toLowerCase());
  return {
    id: crypto.randomUUID(),
    title,
    content: noteType === "pdf" ? await readPdf(file) : await file.text(),
    workspaceId,
    folderId: null,
    tags: [],
    pinned: false,
    noteType,
    origin: noteType === "pdf" ? "local" : "online",
  };
}
