"use client";
import { resolveDocumentLink } from "@/lib/document-links";

import React, { useMemo, useCallback, useEffect, useRef, useState, isValidElement, cloneElement } from "react";
import ReactMarkdown from "react-markdown";
import remarkBreaks from "remark-breaks";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkSupersub from "remark-supersub";
import { remarkDefinitionList, defListHastHandlers } from "remark-definition-list";
import rehypeHighlight from "rehype-highlight";
import rehypeKatex from "rehype-katex";
import rehypeRaw from "rehype-raw";
import rehypeSanitize from "rehype-sanitize";
import { markdownSanitizeSchema } from "@/lib/markdown-sanitize";
import "katex/dist/katex.min.css";
import { emojify } from "node-emoji";
import { useEditorStore } from "@/lib/store";
import { isTauri, openExternal } from "@/lib/tauri";
import type { Components } from "react-markdown";
import type { Element as HastElement, Root } from "hast";
import { AlertCircle, AlertTriangle, Info, Lightbulb, Pin } from "lucide-react";
import { markdownLanguage } from "@codemirror/lang-markdown";

// ── Backlink helpers ──────────────────────────────────────────────────────

export function extractBacklinks(content: string): string[] {
  const matches = content.matchAll(/\[\[([^\]]+)\]\]/g);
  const links: string[] = [];
  for (const m of matches) links.push(m[1]);
  return [...new Set(links)];
}

function normalizeTitle(title: string): string {
  return title.replace(/\.(md|canvas|mindmap|kanban|pdf)$/i, "");
}

// ── Admonition types ──────────────────────────────────────────────────────

const ADMONITION_TYPES = {
  NOTE: { color: "var(--primary)", Icon: Info, label: "Note" },
  TIP: { color: "var(--success)", Icon: Lightbulb, label: "Tip" },
  IMPORTANT: { color: "var(--primary)", Icon: Pin, label: "Important" },
  WARNING: { color: "var(--amber-foreground, #b27634)", Icon: AlertTriangle, label: "Warning" },
  CAUTION: { color: "var(--destructive)", Icon: AlertCircle, label: "Caution" },
};

function parseAdmonition(children: React.ReactNode): { type: string; content: React.ReactNode } | null {
  const childArr = Array.isArray(children) ? children : [children];
  if (childArr.length === 0) return null;
  const firstIdx = childArr.findIndex((c) => isValidElement(c));
  if (firstIdx === -1) return null;
  const first = childArr[firstIdx] as React.ReactElement<{ children?: React.ReactNode }>;
  const pChildren = first.props?.children;
  if (pChildren == null) return null;
  const textParts = Array.isArray(pChildren) ? pChildren : [pChildren];
  const firstText = textParts.find((p: unknown) => typeof p === "string") as string | undefined;
  if (!firstText) return null;
  const match = firstText.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*/i);
  if (!match) return null;
  const type = match[1].toUpperCase();
  const remainingText = firstText.slice(match[0].length);
  const newFirstParts = [remainingText, ...textParts.filter((p: unknown) => p !== firstText)].filter(Boolean);
  const newFirst = newFirstParts.length > 0
    ? cloneElement(first, {}, ...(newFirstParts.length === 1 ? [newFirstParts[0]] : newFirstParts))
    : null;
  const rest = childArr.slice(firstIdx + 1).filter(
    (c) => typeof c !== "string" || c.trim().length > 0
  );
  const content = newFirst ? [newFirst, ...rest] : rest;
  return { type, content };
}

// ── Mermaid diagram renderer ──────────────────────────────────────────────

let mermaidCounter = 0;

export function MermaidBlock({ chart }: { chart: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [svg, setSvg] = useState<string>("");
  const [error, setError] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    mermaidCounter += 1;
    const renderId = `mermaid-${mermaidCounter}-${Date.now()}`;
    (async () => {
      try {
        const mermaid = (await import("mermaid")).default;
        const root = document.documentElement;
        const styles = getComputedStyle(root);
        const isDark = root.classList.contains("dark");
        const color = (name: string, fallback: string) => {
          const value = styles.getPropertyValue(name).trim();
          return /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
        };
        mermaid.initialize({
          startOnLoad: false,
          theme: "base",
          themeVariables: {
            darkMode: isDark,
            background: color("--background", isDark ? "#151518" : "#ffffff"),
            primaryColor: color("--accent", isDark ? "#322942" : "#eee5fa"),
            primaryTextColor: color("--foreground", isDark ? "#efedf3" : "#26232d"),
            primaryBorderColor: color("--primary", isDark ? "#c296fa" : "#67429b"),
            lineColor: color("--muted-foreground", isDark ? "#aba8b5" : "#625c6c"),
            fontFamily: styles.getPropertyValue("--font-geist-sans").trim(),
          },
          securityLevel: "strict",
          suppressErrorRendering: true,
        });
        const { svg: rendered } = await mermaid.render(renderId, chart);
        if (!cancelled) { setSvg(rendered); setError(""); }
      } catch (err) {
        if (!cancelled) { setError(err instanceof Error ? err.message : "Failed to render diagram"); setSvg(""); }
      } finally {
        document.getElementById(renderId)?.remove();
        document.getElementById(`d${renderId}`)?.remove();
      }
    })();
    return () => { cancelled = true; };
  }, [chart]);

  if (error) return (
    <div className="my-4 rounded-lg border border-red-500/30 bg-red-500/5 p-4 text-xs text-red-400">
      <p className="font-semibold mb-1">Mermaid Error</p>
      <pre className="whitespace-pre-wrap">{error}</pre>
    </div>
  );
  if (!svg) return (
    <div className="my-4 flex items-center justify-center rounded-lg border border-border p-8 text-xs text-muted-foreground">
      Rendering diagram…
    </div>
  );
  return (
    <div ref={containerRef} className="markdown-diagram"
      dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

// ── Pre-process content ───────────────────────────────────────────────────

/**
 * Pre-process raw markdown before passing to react-markdown:
 * - Convert ==text== to <mark>text</mark>
 * - Convert :emoji: shortcodes to actual emoji
 * - Convert definition blocks (term: definition) to dl/dt/dd
 */
function preprocessMarkdown(content: string): string {
  const format = (text: string) => emojify(
    text.replace(/\[\[([^\]\n]+)\]\]/g, (_, title) => `[${title}](#wiki/${encodeURIComponent(title)})`),
    { fallback: (name) => `:${name}:` },
  ).replace(/==([^=\n]+)==/g, "<mark>$1</mark>");
  let output = "";
  let offset = 0;
  markdownLanguage.parser.parse(content).iterate({
    enter(node) {
      if (!["InlineCode", "FencedCode", "CodeBlock"].includes(node.name)) return;
      output += format(content.slice(offset, node.from)) + content.slice(node.from, node.to);
      offset = node.to;
      return false;
    },
  });
  return output + format(content.slice(offset));
}

function documentBlocks({ live }: { live: boolean }) {
  return (tree: Root) => {
    function labelTasks(node: HastElement, line?: number) {
      const sourceLine = node.tagName === "li" ? node.position?.start.line ?? line : line;
      if (node.tagName === "input" && node.properties.type === "checkbox" && sourceLine) {
        node.properties.dataSourceLine = sourceLine;
      }
      for (const child of node.children) {
        if (child.type === "element") labelTasks(child, sourceLine);
      }
    }
    tree.children = tree.children.map((node) => {
      if (node.type !== "element") return node;
      labelTasks(node);
      if (!node.position) return node;
      const { start, end } = node.position;
      if (!live) {
        node.properties.dataSourceLine = start.line;
        node.properties.dataSourceEnd = end.line;
        return node;
      }
      return {
        type: "element",
        tagName: "div",
        properties: { dataLiveStart: start.line, dataLiveEnd: end.line, dataLiveKind: node.tagName },
        children: [node],
      } satisfies HastElement;
    });
  };
}

export function markdownSheetStyle(settings: { maxLineWidth: number; editorMargin: number; fontSize: number; lineHeight: number }): React.CSSProperties {
  return {
    "--markdown-measure": settings.maxLineWidth > 0 ? `${settings.maxLineWidth}ch` : "100%",
    "--markdown-gutter": `${settings.editorMargin}px`,
    "--markdown-size": `${settings.fontSize}px`,
    "--markdown-leading": settings.lineHeight,
  } as React.CSSProperties;
}

export function MarkdownPreview({
  id,
  onScroll,
  content: contentProp,
  standalone,
  split = false,
  liveBlock,
}: {
  id?: string;
  onScroll?: (e: React.UIEvent<HTMLDivElement>) => void;
  content?: string;
  standalone?: boolean;
  split?: boolean;
  liveBlock?: Components["div"];
} = {}) {
  const activeTabId = useEditorStore((s) => s.activeTabId);
  const tabs = useEditorStore((s) => s.tabs);
  const switchTab = useEditorStore((s) => s.switchTab);
  const updateContent = useEditorStore((s) => s.updateContent);
  const settings = useEditorStore((s) => s.settings);

  const activeTab = standalone ? null : tabs.find((t) => t.id === activeTabId);
  const rawContent = contentProp ?? activeTab?.content ?? "";

  // Backlinks
  const backlinks = useMemo(() => {
    if (!activeTab || standalone || split || liveBlock) return [];
    const titleNoExt = normalizeTitle(activeTab.title);
    return tabs.filter((t) => {
      if (t.id === activeTab.id) return false;
      const refs = extractBacklinks(t.content);
      return refs.some(
        (ref) =>
          ref.toLowerCase() === titleNoExt.toLowerCase() ||
          ref.toLowerCase() === activeTab.title.toLowerCase()
      );
    });
  }, [tabs, activeTab, standalone, split, liveBlock]);

  const handleBacklinkClick = useCallback(
    (title: string) => {
      const target = tabs.find((t) => {
        if ((t.workspaceId ?? "default") !== useEditorStore.getState().activeProfileId) return false;
        const tTitle = normalizeTitle(t.title);
        return tTitle.toLowerCase() === title.toLowerCase() || t.title.toLowerCase() === title.toLowerCase();
      });
      if (target) switchTab(target.id);
    },
    [tabs, switchTab]
  );

  // Pre-process: wiki-links + emoji + highlight marks
  const processedContent = useMemo(() => preprocessMarkdown(rawContent), [rawContent]);

  // Checkbox toggle handler
  const handleCheckboxToggle = useCallback(
    (sourceLine: number | undefined, checked: boolean) => {
      if (!activeTab) return;
      const lines = activeTab.content.split("\n");

      const index = (sourceLine ?? 0) - 1;
      const marker = /^(\s*(?:>\s*)*(?:[-*+]|\d+[.)])\s+\[)[ xX](\])/;
      if (index < 0 || !marker.test(lines[index] ?? "")) return;
      lines[index] = lines[index].replace(marker, (_, prefix, suffix) => prefix + (checked ? "x" : " ") + suffix);
      updateContent(activeTab.id, lines.join("\n"));
    },
    [activeTab, updateContent]
  );

  const handleExternalLinkClick = useCallback(
    async (event: React.MouseEvent<HTMLAnchorElement>, href?: string) => {
      if (!href) return;

      if (isTauri()) {
        event.preventDefault();
        await openExternal(href);
        return;
      }

      // Preserve explicit modifier behavior for web clients.
      if (event.metaKey || event.ctrlKey) {
        event.preventDefault();
        window.open(href, "_blank", "noopener,noreferrer");
      }
    },
    []
  );

  // Custom components
  const components = useMemo<Components>(
    () => {
      const heading = (Tag: "h1" | "h2" | "h3" | "h4" | "h5" | "h6"): Components["h1"] =>
        function DocumentHeading({ node, ...props }) {
          return <Tag {...props} tabIndex={-1} data-document-line={node?.position?.start.line} />;
        };

      return {
        div: liveBlock,
        h1: heading("h1"), h2: heading("h2"), h3: heading("h3"),
        h4: heading("h4"), h5: heading("h5"), h6: heading("h6"),
        pre: ({ children, node, ...props }) => isValidElement<{ className?: string }>(children) && children.props.className?.split(" ").includes("language-mermaid")
          ? <div data-source-line={node?.properties.dataSourceLine} data-source-end={node?.properties.dataSourceEnd}>{children}</div> : <pre {...props}>{children}</pre>,
        // Code blocks: mermaid diagrams + syntax highlighting scoped to pre>code
        code: ({ className, children, ...props }) => {
          const match = /language-(\w+)/.exec(className || "");
          // Only render mermaid for block code (inside pre)
          if (match && match[1] === "mermaid") {
            let chart = String(children).replace(/\n$/, "");
            if (!chart.includes("\n") && chart.includes("  ")) {
              chart = chart.replace(/ {2,}/g, "\n");
            }
            return <MermaidBlock chart={chart} />;
          }
          return <code className={className} {...props}>{children}</code>;
        },

        // Backlinks
        a: ({ href, children, ...props }) => {
          if (href?.startsWith("#note/")) {
            const state = useEditorStore.getState();
            const target = resolveDocumentLink(href, state.tabs, state.activeProfileId);
            return <button type="button" disabled={!target} className="text-primary underline underline-offset-2" title={target ? target.title : "This document is not available in this workspace"} onClick={() => { if (target) useEditorStore.getState().openTab(target.id); }}>{children}</button>;
          }
          if (href?.startsWith("#wiki/")) {
            let title: string;
            try { title = decodeURIComponent(href.slice("#wiki/".length)); }
            catch { return <span aria-disabled="true">{children}</span>; }
            const available = tabs.some((tab) => (tab.workspaceId ?? "default") === useEditorStore.getState().activeProfileId &&
              [normalizeTitle(tab.title), tab.title].some((name) => name.toLowerCase() === title.toLowerCase()));
            return (
              <button
                type="button" disabled={!available}
                onClick={(e) => { e.preventDefault(); handleBacklinkClick(title); }}
                className="inline-flex items-center gap-0.5 rounded px-1 py-0.5 text-sm font-medium transition-colors"
                style={{ background: "color-mix(in srgb, var(--primary) 10%, transparent)", color: "var(--primary)" }}
              >
                <span className="opacity-60">[[</span>{children}<span className="opacity-60">]]</span>
              </button>
            );
          }
          // Footnote back-reference — same page scroll
          if (href?.startsWith("#")) {
            return (
              <a
                href={href}
                {...props}
                onClick={(e) => {
                  e.preventDefault();
                  const id = href.slice(1);
                  const target = document.getElementById(id) ?? document.getElementById(`user-content-${id}`);
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                {children}
              </a>
            );
          }
          return (
            <a
              href={href}
              {...props}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                void handleExternalLinkClick(e, href);
              }}
            >
              {children}
            </a>
          );
        },

        // Admonitions via blockquotes
        blockquote: ({ children, node, ...props }) => {
          const admonition = parseAdmonition(children);
          if (admonition) {
            const config = ADMONITION_TYPES[admonition.type as keyof typeof ADMONITION_TYPES];
            if (config) {
              return (
                <div className="admonition markdown-callout" data-source-line={node?.properties.dataSourceLine} data-source-end={node?.properties.dataSourceEnd}
                  style={{ borderInlineStartColor: config.color, background: `color-mix(in srgb, ${config.color} 8%, var(--background))` }}>
                  <div className="mb-1 flex items-center gap-1.5 font-semibold text-sm" style={{ color: config.color }}>
                    <config.Icon size={15} aria-hidden /><span>{config.label}</span>
                  </div>
                  <div>{admonition.content}</div>
                </div>
              );
            }
          }
          return <blockquote {...props}>{children}</blockquote>;
        },

        // Clickable checkboxes in preview
        input: ({ type, checked, node, ...props }) => {
          if (type === "checkbox") {
            const sourceLine = Number(node?.properties.dataSourceLine) || node?.position?.start.line;
            return (
              <input
                {...props}
                type="checkbox"
                checked={checked}
                disabled={!activeTab || !sourceLine}
                onChange={(e) => handleCheckboxToggle(sourceLine, e.target.checked)}
              />
            );
          }
          return <input type={type} {...props} />;
        },

        // Definition list support
        dl: ({ children, ...props }) => <dl className="my-4 space-y-2" {...props}>{children}</dl>,
        dt: ({ children, ...props }) => {
          // Try to find matching dd sibling via parent traversal — simplified: just render with dashed underline
          return (
            <dt className="font-medium border-b border-dashed border-current/40 inline-block pb-0.5 cursor-help" {...props}>
              {children}
            </dt>
          );
        },
        dd: ({ children, ...props }) => <dd className="ml-4 text-muted-foreground text-sm mt-0.5" {...props}>{children}</dd>,
      };
    },
    [activeTab, tabs, handleBacklinkClick, handleCheckboxToggle, handleExternalLinkClick, liveBlock]
  );

  if (!standalone && !activeTab) {
    return (
      <div className="flex flex-1 items-center justify-center text-muted-foreground">
        <p className="text-sm">No tab open</p>
      </div>
    );
  }

  if (!liveBlock && !rawContent.trim()) {
    return (
      <div id={id} className={split ? "markdown-split-empty" : "flex flex-1 items-center justify-center text-muted-foreground"}>
        <p className="text-sm">{split ? "Start writing in Source to see the preview." : "Nothing to preview"}</p>
      </div>
    );
  }

  const renderedDocument = (
    <ReactMarkdown
          remarkPlugins={[
            [remarkGfm, { singleTilde: false }],
            remarkBreaks,
            remarkMath,
            remarkSupersub,
            remarkDefinitionList,
          ]}
          rehypePlugins={[
            rehypeRaw,
            [rehypeSanitize, markdownSanitizeSchema],
            rehypeHighlight,
            rehypeKatex,
            [documentBlocks, { live: Boolean(liveBlock) }],
          ]}
          remarkRehypeOptions={{ handlers: defListHastHandlers, allowDangerousHtml: true }}
          components={components}
        >
          {processedContent}
    </ReactMarkdown>
  );

  if (liveBlock) return renderedDocument;

  return (
    <div id={id} onScroll={onScroll} className="markdown-reading-scroll min-w-0 flex-1 overflow-auto">
      <article className="markdown-body markdown-reading-sheet" style={markdownSheetStyle(settings)}>
        {renderedDocument}

        {/* Backlinks section */}
        {!split && backlinks.length > 0 && (
          <div className="mt-8 border-t border-border pt-4">
            <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Backlinks
            </h4>
            <div className="flex flex-wrap gap-2">
              {backlinks.map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => switchTab(tab.id)}
                  className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs transition-colors hover:bg-muted"
                >
                  <span className="opacity-60">←</span>
                  {settings.showFileExtensions && !settings.hideMdExtensions ? tab.title : tab.title.replace(/\.(md|canvas|mindmap|kanban|pdf)$/i, "")}
                </button>
              ))}
            </div>
          </div>
        )}
      </article>
    </div>
  );
}
