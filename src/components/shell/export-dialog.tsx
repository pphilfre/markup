"use client";

import { useState, useMemo } from "react";
import DOMPurify from "dompurify";
import { getTabWorkspaceId, useEditorStore } from "@/lib/store";
import { isTauri } from "@/lib/tauri";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";

type ExportFormat = "md" | "json" | "html" | "pdf";
type ExportScope = "current" | "all";
type PdfOrientation = "portrait" | "landscape";

interface ExportOptions {
  format: ExportFormat;
  scope: ExportScope;
  fontSize: string;
  scale: string;
  pdfOrientation: PdfOrientation;
  includeMetadata: boolean;
  customFilename: string;
}

interface ExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Extension map for each format
const FORMAT_EXT: Record<ExportFormat, string> = {
  md: ".md",
  json: ".json",
  html: ".html",
  pdf: ".pdf",
};

/** Strip known note extensions from a title */
function stripNoteExt(title: string): string {
  return title.replace(/\.(md|canvas|mindmap|kanban|pdf)$/, "");
}

// ---------------------------------------------------------------------------
// Full-featured HTML generation with syntax highlighting, admonitions,
// footnotes, math, and multi-page PDF support
// ---------------------------------------------------------------------------

function generateHtml(
  title: string,
  content: string,
  fontSize: number,
  pdfOrientation: PdfOrientation = "portrait"
): string {
  const escapedTitle = title.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  // The same fragment feeds downloaded HTML and the in-app print frame.
  const article = DOMPurify.sanitize(markdownToRichHtml(content), {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ["style", "form"],
    FORBID_ATTR: ["style"],
    ALLOW_DATA_ATTR: false,
  });
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapedTitle}</title>
  <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/styles/github.min.css" integrity="sha384-eFTL69TLRZTkNfYZOLM+G04821K1qZao/4QLJbet1pP4tcF+fdXq/9CdqAbWRl/L" crossorigin="anonymous">
  <script src="https://cdnjs.cloudflare.com/ajax/libs/highlight.js/11.9.0/highlight.min.js" integrity="sha384-F/bZzf7p3Joyp5psL90p/p89AZJsndkSoGwRpXcZhleCWhd8SnRuoYo4d0yirjJp" crossorigin="anonymous"></script>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.css" integrity="sha384-n8MVd4RsNIU0tAv4ct0nTaAbDJwPJzDEaqSD1odI+WdtXRGWt2kTvGFasHpSy3SV" crossorigin="anonymous">
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/katex.min.js" integrity="sha384-XjKyOOlGwcjNTAIQHIpgOno0Hl1YQqzUOEleOLALmuqehneUG+vnGctmUb0ZY0l8" crossorigin="anonymous"></script>
  <script defer src="https://cdn.jsdelivr.net/npm/katex@0.16.9/dist/contrib/auto-render.min.js"
    integrity="sha384-+VBxd3r6XgURycqtZ117nYw44OOcIax56Z4dCRWbxyPt0Koah1uHoK0o4+/RRE05"
    crossorigin="anonymous"
    onload="renderMathInElement(document.body, {delimiters:[{left:'$$',right:'$$',display:true},{left:'$',right:'$',display:false}]})"></script>
  <style>
    * { margin: 0; padding: 0; box-sizing: border-box; }
    @page { size: A4 ${pdfOrientation}; margin: 2cm; }
    @media print {
      html, body { margin: 0; padding: 0; }
      pre { page-break-inside: avoid; }
      h1, h2, h3, h4, h5, h6 { page-break-after: avoid; }
      table { page-break-inside: avoid; }
      .admonition { page-break-inside: avoid; }
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
      font-size: ${fontSize}px;
      line-height: 1.7;
      color: #1a1a1a;
      max-width: 800px;
      margin: 0 auto;
      padding: 2rem;
    }
    h1, h2, h3, h4, h5, h6 { margin: 1.5em 0 0.5em; font-weight: 600; line-height: 1.3; }
    h1 { font-size: 2em; border-bottom: 2px solid #eee; padding-bottom: 0.3em; }
    h2 { font-size: 1.5em; border-bottom: 1px solid #eee; padding-bottom: 0.2em; }
    h3 { font-size: 1.25em; }
    h4 { font-size: 1.1em; }
    p { margin: 0.8em 0; }
    code {
      background: #f5f5f5; padding: 0.2em 0.4em; border-radius: 3px;
      font-family: 'SF Mono', Monaco, 'Cascadia Code', monospace; font-size: 0.88em;
    }
    pre {
      background: #f6f8fa; padding: 1em 1.2em; border-radius: 8px;
      overflow-x: auto; margin: 1em 0; border: 1px solid #e1e4e8;
    }
    pre code { background: none; padding: 0; font-size: 0.9em; }
    blockquote {
      border-left: 4px solid #ddd; padding: 0.5em 1em; margin: 1em 0; color: #555;
      background: #fafafa; border-radius: 0 4px 4px 0;
    }
    ul, ol { padding-left: 2em; margin: 0.8em 0; }
    li { margin: 0.3em 0; }
    table { border-collapse: collapse; width: 100%; margin: 1em 0; }
    th, td { border: 1px solid #ddd; padding: 0.5em 0.8em; text-align: left; }
    th { background: #f5f5f5; font-weight: 600; }
    tr:nth-child(even) { background: #fafafa; }
    hr { border: none; border-top: 2px solid #eee; margin: 2em 0; }
    a { color: #0366d6; text-decoration: none; }
    a:hover { text-decoration: underline; }
    img { max-width: 100%; border-radius: 4px; }
    .task-list-item { list-style: none; margin-left: -1.5em; }
    .task-list-item input { margin-right: 0.5em; }
    del { color: #888; }
    mark { background: #fff3cd; padding: 0.1em 0.2em; border-radius: 2px; }
    sup { font-size: 0.75em; vertical-align: super; line-height: 0; }
    sub { font-size: 0.75em; vertical-align: sub; line-height: 0; }
    /* Admonitions */
    .admonition { border-left: 4px solid; border-radius: 0 6px 6px 0; padding: 0.8em 1em; margin: 1em 0; }
    .admonition-title { font-weight: 600; font-size: 0.9em; margin-bottom: 0.4em; display: flex; align-items: center; gap: 0.4em; }
    .admonition-note { border-color: #3b82f6; background: #eff6ff; }
    .admonition-note .admonition-title { color: #3b82f6; }
    .admonition-tip { border-color: #22c55e; background: #f0fdf4; }
    .admonition-tip .admonition-title { color: #22c55e; }
    .admonition-important { border-color: #8b5cf6; background: #f5f3ff; }
    .admonition-important .admonition-title { color: #8b5cf6; }
    .admonition-warning { border-color: #f97316; background: #fff7ed; }
    .admonition-warning .admonition-title { color: #f97316; }
    .admonition-caution { border-color: #ef4444; background: #fef2f2; }
    .admonition-caution .admonition-title { color: #ef4444; }
    /* Footnotes */
    .footnotes { margin-top: 2em; padding-top: 1em; border-top: 1px solid #eee; font-size: 0.88em; color: #555; }
    .footnotes ol { padding-left: 1.5em; }
    sup a { color: #0366d6; text-decoration: none; font-size: 0.8em; }
  </style>
</head>
<body>
  <article>${article}</article>
  <script>
    document.addEventListener('DOMContentLoaded', function() {
      document.querySelectorAll('pre code').forEach(function(el) {
        hljs.highlightElement(el);
      });
    });
  </script>
</body>
</html>`;
}

const ADMONITION_META: Record<string, { icon: string; label: string }> = {
  NOTE: { icon: "ℹ️", label: "Note" },
  TIP: { icon: "💡", label: "Tip" },
  IMPORTANT: { icon: "📌", label: "Important" },
  WARNING: { icon: "⚠️", label: "Warning" },
  CAUTION: { icon: "🔴", label: "Caution" },
};

/** Convert markdown to rich HTML supporting admonitions, footnotes, tables, task lists */
function markdownToRichHtml(md: string): string {
  // Collect footnote definitions
  const footnotes = new Map<string, string>();
  const fnOrder: string[] = [];

  // Extract footnote definitions [^id]: text
  const processed = md.replace(/^\[\^([^\]]+)\]:\s*(.+)$/gm, (_m, id, text) => {
    footnotes.set(id, text);
    return "";
  });

  let html = processed
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

  // Fenced code blocks
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_m, lang, code) => {
    const cls = lang ? ` class="language-${lang}"` : "";
    return `<pre><code${cls}>${code.trim()}</code></pre>`;
  });

  // Inline code
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>");

  // Headings
  for (let i = 6; i >= 1; i--) {
    const hashes = "#".repeat(i);
    html = html.replace(new RegExp(`^${hashes}\\s+(.+)$`, "gm"), `<h${i}>$1</h${i}>`);
  }

  // Bold + Italic
  html = html.replace(/\*\*\*(.+?)\*\*\*/g, "<strong><em>$1</em></strong>");
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>");
  html = html.replace(/~~(.+?)~~/g, "<del>$1</del>");
  // Highlight ==text==
  html = html.replace(/==([^=\n]+)==/g, "<mark>$1</mark>");
  // Superscript X^2^
  html = html.replace(/\^([^^]+)\^/g, "<sup>$1</sup>");
  // Subscript H~2~O (single tilde, not double)
  html = html.replace(/(?<!~)~([^~\n]+)~(?!~)/g, "<sub>$1</sub>");
  html = html.replace(/\[\^([^\]]+)\]/g, (_m, id) => {
    if (!fnOrder.includes(id)) fnOrder.push(id);
    const num = fnOrder.indexOf(id) + 1;
    return `<sup><a href="#fn-${id}" id="fnref-${id}">[${num}]</a></sup>`;
  });

  // Images and links
  html = html.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, '<img src="$2" alt="$1" />');
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>');

  // Horizontal rules
  html = html.replace(/^---$/gm, "<hr />");

  // Task lists
  html = html.replace(/^- \[x\]\s+(.+)$/gm, '<li class="task-list-item"><input type="checkbox" checked disabled /> $1</li>');
  html = html.replace(/^- \[ \]\s+(.+)$/gm, '<li class="task-list-item"><input type="checkbox" disabled /> $1</li>');

  // Tables (GFM)
  html = html.replace(/((?:^\|.+\|\n)+)/gm, (tableBlock) => {
    const rows = tableBlock.trim().split("\n");
    if (rows.length < 2) return tableBlock;
    const headerCells = rows[0].split("|").filter((_, i, a) => i > 0 && i < a.length - 1).map((c) => `<th>${c.trim()}</th>`).join("");
    const bodyRows = rows.slice(2).map((row) => {
      const cells = row.split("|").filter((_, i, a) => i > 0 && i < a.length - 1).map((c) => `<td>${c.trim()}</td>`).join("");
      return `<tr>${cells}</tr>`;
    }).join("\n");
    return `<table><thead><tr>${headerCells}</tr></thead><tbody>${bodyRows}</tbody></table>`;
  });

  // Admonitions (GitHub-style blockquotes: > [!TYPE])
  html = html.replace(/^&gt;\s*\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*\n((?:^&gt;.*\n?)*)/gim, (_m, type, body) => {
    const meta = ADMONITION_META[type.toUpperCase()];
    if (!meta) return _m;
    const content = body.replace(/^&gt;\s?/gm, "").trim();
    const cls = `admonition-${type.toLowerCase()}`;
    return `<div class="admonition ${cls}"><div class="admonition-title">${meta.icon} ${meta.label}</div><div>${content}</div></div>`;
  });

  // Regular blockquotes
  html = html.replace(/^&gt;\s+(.+)$/gm, "<blockquote><p>$1</p></blockquote>");

  // Unordered lists
  html = html.replace(/^[-*]\s+(.+)$/gm, "<li>$1</li>");
  // Ordered lists
  html = html.replace(/^\d+\.\s+(.+)$/gm, "<li>$1</li>");

  // Paragraphs
  html = html
    .split("\n\n")
    .map((block) => {
      const trimmed = block.trim();
      if (!trimmed) return "";
      if (/^<(h[1-6]|pre|blockquote|li|hr|img|table|div|ul|ol)/.test(trimmed)) return trimmed;
      return `<p>${trimmed.replace(/\n/g, "<br />")}</p>`;
    })
    .join("\n");

  // Wrap consecutive <li> items in <ul>
  html = html.replace(/((?:<li[^>]*>[\s\S]*?<\/li>\s*)+)/g, "<ul>$1</ul>");

  // Append footnotes section
  if (fnOrder.length > 0) {
    const fnItems = fnOrder.map((id) => {
      const text = footnotes.get(id) ?? "";
      return `<li id="fn-${id}">${text} <a href="#fnref-${id}">↩</a></li>`;
    }).join("\n");
    html += `\n<div class="footnotes"><h4>Footnotes</h4><ol>${fnItems}</ol></div>`;
  }

  return html;
}

function generateJson(
  title: string,
  content: string,
  includeMetadata: boolean,
  tags?: string[],
  folderId?: string | null,
): string {
  const data: Record<string, unknown> = { title, content };
  if (includeMetadata) {
    data.tags = tags ?? [];
    data.folderId = folderId ?? null;
    data.exportedAt = new Date().toISOString();
  }
  return JSON.stringify(data, null, 2);
}

// ---------------------------------------------------------------------------
// Print helper — renders full markdown in a hidden iframe and calls print()
// ---------------------------------------------------------------------------

function printContent(
  title: string,
  content: string,
  fontSize: number,
  scale: number,
  pdfOrientation: PdfOrientation
) {
  const html = generateHtml(title, content, fontSize, pdfOrientation);
  const iframe = document.createElement("iframe");
  iframe.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:none;";
  document.body.appendChild(iframe);
  const doc = iframe.contentDocument || iframe.contentWindow?.document;
  if (!doc) return;
  doc.open();
  doc.write(html);
  if (scale !== 1) {
    const s = doc.createElement("style");
    s.textContent = `body { transform: scale(${scale}); transform-origin: top left; width: ${100 / scale}%; }`;
    doc.head.appendChild(s);
  }
  doc.close();
  // Wait for external resources (highlight.js, katex) to load
  setTimeout(() => {
    iframe.contentWindow?.print();
    setTimeout(() => document.body.removeChild(iframe), 2000);
  }, 800);
}

const exportFormatNames: Record<ExportFormat, string> = {
  md: "Markdown",
  json: "JSON",
  html: "HTML",
  pdf: "PDF",
};

const originalExtensions = { whiteboard: ".canvas", mindmap: ".mindmap", kanban: ".kanban" };

function safeFilename(name: string) {
  return name.replace(/[<>:"/\\|?*\x00-\x1f]/g, "-").replace(/[. ]+$/, "") || "Untitled";
}

async function saveExport(blob: Blob, filename: string) {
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

/** Export notes as documents or download an editable copy of a board. */
export function ExportDialog({ open, onOpenChange }: ExportDialogProps) {
  const allTabs = useEditorStore((s) => s.tabs);
  const workspaceId = useEditorStore((s) => s.activeProfileId);
  const tabs = useMemo(() => allTabs.filter((tab) => getTabWorkspaceId(tab) === workspaceId), [allTabs, workspaceId]);
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const activeTab = tabs.find((tab) => tab.id === activeTabId);
  const notes = tabs.filter((tab) => tab.noteType === "note");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [options, setOptions] = useState<ExportOptions>({
    format: "md",
    scope: "current",
    fontSize: "14",
    scale: "100",
    pdfOrientation: "portrait",
    includeMetadata: false,
    customFilename: "",
  });

  const update = (partial: Partial<ExportOptions>) => {
    setOptions((previous) => ({ ...previous, ...partial }));
    setError("");
  };

  const scope = activeTab ? options.scope : "all";
  const targets = scope === "current" && activeTab ? [activeTab] : notes;
  const first = targets[0];
  const originalType = scope === "current" && activeTab && activeTab.noteType !== "note" && activeTab.noteType !== "pdf"
    ? activeTab.noteType : null;
  const usePdfEditor = scope === "current" && activeTab?.noteType === "pdf";
  const bulk = targets.length > 1;
  const print = !originalType && options.format === "pdf" && !bulk;
  const extension = originalType ? originalExtensions[originalType] : FORMAT_EXT[options.format];
  const outputType = options.format === "pdf" && bulk ? "html" : options.format;
  const fontSize = Math.max(8, Math.min(32, Number(options.fontSize) || 14));
  const scale = Math.max(50, Math.min(200, Number(options.scale) || 100)) / 100;

  const handleExport = async () => {
    if (!first || busy || usePdfEditor) return;
    setBusy(true);
    setError("");
    try {
      if (print) {
        printContent(first.title, first.content, fontSize, scale, options.pdfOrientation);
        onOpenChange(false);
        return;
      }

      const render = (tab: typeof first) => {
        if (outputType === "json") return generateJson(tab.title, tab.content, options.includeMetadata, tab.tags, tab.folderId);
        if (outputType === "html") return generateHtml(tab.title, tab.content, fontSize, options.format === "pdf" ? options.pdfOrientation : undefined);
        return tab.content;
      };

      if (bulk) {
        const JSZip = (await import("jszip")).default;
        const zip = new JSZip();
        const names = new Set<string>();
        for (const tab of targets) {
          const base = safeFilename(stripNoteExt(tab.title));
          let name = base + FORMAT_EXT[outputType];
          for (let suffix = 2; names.has(name.toLowerCase()); suffix++) {
            name = base + " (" + suffix + ")" + FORMAT_EXT[outputType];
          }
          names.add(name.toLowerCase());
          zip.file(name, render(tab));
        }
        const blob = await zip.generateAsync({ type: "blob" });
        if (await saveExport(blob, "markup-notes-" + (options.format === "pdf" ? "print" : outputType) + ".zip")) onOpenChange(false);
      } else {
        const base = options.customFilename.trim().replace(/\.(md|json|html|pdf|canvas|mindmap|kanban)$/i, "");
        const content = originalType ? first.content : render(first);
        const mime = originalType || outputType === "json" ? "application/json" : outputType === "html" ? "text/html" : "text/markdown";
        const blob = new Blob([content], { type: mime });
        if (await saveExport(blob, safeFilename(base || stripNoteExt(first.title)) + extension)) onOpenChange(false);
      }
    } catch {
      setError("The export couldn’t be saved. Try again.");
    } finally {
      setBusy(false);
    }
  };

  const close = () => {
    if (busy) return;
    setError("");
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent className="workflow-dialog" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>Export</DialogTitle>
          <DialogDescription className="truncate" title={activeTab?.title}>
            {scope === "current" && activeTab ? activeTab.title : "Markdown notes in this workspace"}
          </DialogDescription>
        </DialogHeader>
        <form id="export-form" className="workflow-dialog-body popup-form" noValidate onSubmit={(event) => {
          event.preventDefault();
          void handleExport();
        }}>
          <div className="popup-field">
            <Label htmlFor="export-scope">Files</Label>
            <select id="export-scope" value={scope} onChange={(event) => update({
              scope: event.currentTarget.value as ExportScope, customFilename: "",
            })} className="popup-native-select" disabled={busy}>
              {activeTab && <option value="current">This document</option>}
              <option value="all">All Markdown notes ({notes.length})</option>
            </select>
          </div>
          {usePdfEditor ? (
            <p className="popup-note">Use <strong>Export PDF</strong> in the PDF toolbar to save the file with its annotations.</p>
          ) : (
            <>
              {!originalType && (
                <div className="popup-field">
                  <Label htmlFor="export-format">Format</Label>
                  <select id="export-format" value={options.format} onChange={(event) => update({
                    format: event.currentTarget.value as ExportFormat,
                  })} className="popup-native-select" disabled={busy}>
                    {(Object.keys(exportFormatNames) as ExportFormat[]).map((format) => (
                      <option value={format} key={format}>
                        {format === "pdf" && bulk ? "Print-ready HTML" : exportFormatNames[format]}
                      </option>
                    ))}
                  </select>
                  {bulk && <p className="popup-note">
                    {options.format === "pdf" ? "Downloads a ZIP of pages you can print individually." : "Downloads all files in one ZIP."}
                  </p>}
                  {print && first && <p className="popup-note">Choose Save as PDF in the print dialog.</p>}
                </div>
              )}
              {targets.length === 1 && !print && (
                <div className="popup-field">
                  <Label htmlFor="export-filename">File name</Label>
                  <div className="popup-file-name">
                    <Input id="export-filename" placeholder={stripNoteExt(first.title)}
                      value={options.customFilename} onChange={(event) => update({ customFilename: event.currentTarget.value })}
                      disabled={busy} />
                    <span>{extension}</span>
                  </div>
                </div>
              )}
              {!originalType && (options.format === "pdf" || options.format === "html") && (
                <details className="popup-options">
                  <summary>{options.format === "pdf" ? "Page settings" : "Appearance"}</summary>
                  <div className="popup-options-grid">
                    <div className="popup-field">
                      <Label htmlFor="export-font-size">Font size (px)</Label>
                      <Input id="export-font-size" type="number" min={8} max={32} value={options.fontSize} disabled={busy}
                        onChange={(event) => update({ fontSize: event.currentTarget.value })} />
                    </div>
                    {options.format === "pdf" && (
                      <div className="popup-field">
                        <Label htmlFor="export-orientation">Orientation</Label>
                        <select id="export-orientation" value={options.pdfOrientation} className="popup-native-select" disabled={busy}
                          onChange={(event) => update({ pdfOrientation: event.currentTarget.value as PdfOrientation })}>
                          <option value="portrait">Portrait</option>
                          <option value="landscape">Landscape</option>
                        </select>
                      </div>
                    )}
                    {print && (
                      <div className="popup-field">
                        <Label htmlFor="export-scale">Scale (%)</Label>
                        <Input id="export-scale" type="number" min={50} max={200} value={options.scale} disabled={busy}
                          onChange={(event) => update({ scale: event.currentTarget.value })} />
                      </div>
                    )}
                  </div>
                </details>
              )}
              {!originalType && options.format === "json" && (
                <div className="popup-switch-row">
                  <Label htmlFor="export-metadata">Include tags and folder</Label>
                  <Switch id="export-metadata" checked={options.includeMetadata}
                    onCheckedChange={(includeMetadata) => update({ includeMetadata })} disabled={busy} />
                </div>
              )}
            </>
          )}
          {!first && <p className="popup-note">This workspace has no Markdown notes to export.</p>}
          {error && <p className="popup-error" role="alert">{error}</p>}
        </form>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={close} disabled={busy}>{usePdfEditor ? "Done" : "Cancel"}</Button>
          {!usePdfEditor && <Button type="submit" form="export-form" disabled={!first || busy}>
            {busy ? "Preparing…" : print ? "Open print dialog" : bulk ? "Download ZIP" : "Export file"}
          </Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
