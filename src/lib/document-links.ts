import type { ProjectData, StoredDocument } from "./projects";
import type { Folder } from "./store";

export function getFolderTrail(folderId: string | null | undefined, folders: readonly Folder[]): Folder[] {
  const trail: Folder[] = [];
  const seen = new Set<string>();
  while (folderId && !seen.has(folderId)) {
    const folder = folders.find((entry) => entry.id === folderId);
    if (!folder) break;
    seen.add(folder.id);
    trail.unshift(folder);
    folderId = folder.parentId;
  }
  return trail;
}

export function getFolderPath(folderId: string | null | undefined, folders: readonly Folder[]): string {
  return getFolderTrail(folderId, folders).map((folder) => folder.name).join(" / ");
}

export function getWorkspaceFolders(
  folders: readonly Folder[],
  projects: ProjectData["projects"],
  workspaceId: string,
): Folder[] {
  const blocked = new Set(Object.values(projects)
    .filter((project) => project.workspaceId !== workspaceId)
    .flatMap((project) => project.folderId ? [project.folderId] : []));
  if (!blocked.size) return [...folders];

  const children = new Map<string, string[]>();
  for (const folder of folders) {
    if (!folder.parentId) continue;
    const siblings = children.get(folder.parentId) ?? [];
    siblings.push(folder.id);
    children.set(folder.parentId, siblings);
  }
  for (const id of blocked) {
    for (const child of children.get(id) ?? []) blocked.add(child);
  }
  return folders.filter((folder) => !blocked.has(folder.id));
}

export function extractDocumentIds(content: string): string[] {
  return [
    ...new Set(
      [...content.matchAll(/\]\(#note\/([^\s)]+)\)/g)].flatMap((match) => {
        try {
          return [decodeURIComponent(match[1])];
        } catch {
          return [];
        }
      }),
    ),
  ];
}
export function resolveDocumentLink(
  href: string,
  documents: StoredDocument[],
  workspaceId: string,
): StoredDocument | undefined {
  if (!href.startsWith("#note/")) return undefined;
  let id: string;
  try {
    id = decodeURIComponent(href.slice(6));
  } catch {
    return undefined;
  }
  return documents.find(
    (document) =>
      document.id === id && (document.workspaceId ?? "default") === workspaceId,
  );
}
