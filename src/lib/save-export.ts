import { isTauri } from "@/lib/tauri";

export async function saveExport(blob: Blob, filename: string) {
  if (isTauri()) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const { writeFile } = await import("@tauri-apps/plugin-fs");
    const filePath = await save({
      defaultPath: filename,
      filters: [{ name: "Files", extensions: [filename.split(".").pop() || "*"] }],
    });
    if (!filePath) return false;
    await writeFile(filePath, new Uint8Array(await blob.arrayBuffer()));
    return true;
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

