"use client";

import { useEffect, useRef, useState } from "react";
import { get, set } from "idb-keyval";
import { Download, FileText, GitBranch } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useEditorStore } from "@/lib/store";
import { saveExport } from "@/lib/save-export";
import { fingerprint, listMarkdown, readMarkdown, repositoryName, safeMarkdownPath, type MarkdownBlob } from "@/lib/github-markdown";

type Link = { path: string; id: string; original: string };
type Repo = { name: string; branch: string; folder?: string; links: Link[] };
type Listing = Awaited<ReturnType<typeof listMarkdown>>;
const label = (repo: Repo) => repo.name + " @ " + repo.branch;

function WorkingTree({files, render, prefix = ""}: {
  files: MarkdownBlob[];
  render: (file: MarkdownBlob) => React.ReactNode;
  prefix?: string;
}) {
  const directories = new Map<string, MarkdownBlob[]>();
  const leaves: MarkdownBlob[] = [];
  for (const file of files) {
    const path = file.path.slice(prefix.length);
    if (!path.includes("/")) { leaves.push(file); continue; }
    const name = path.split("/")[0];
    if (!directories.has(name)) directories.set(name, []);
    directories.get(name)!.push(file);
  }
  return <div>{Array.from(directories, ([name, children]) =>
    <details key={name} open><summary className="cursor-pointer py-1.5 font-medium">{name} <small>{children.length}</small></summary>
      <div className="ml-2 border-l pl-3"><WorkingTree files={children} render={render} prefix={prefix + name + "/"}/></div>
    </details>)}{leaves.map(render)}</div>;
}

export function RepositoryBrowser({workspace}: {workspace: string}) {
  const key = "markup-repositories:" + workspace;
  const [changed, setChanged] = useState<Set<string>>(new Set());
  const [repos, setRepos] = useState<Repo[]>([]);
  const [selected, select] = useState("");
  const [listing, setListing] = useState<Listing>();
  const [query, search] = useState("");
  const [busy, setBusy] = useState("Reading saved repositories…");
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const tabs = useEditorStore(s => s.tabs);
  const repo = repos.find(r => label(r) === selected);
  useEffect(() => {
    let live = true;
    async function compare() {
      const changes = new Set<string>();
      for (const link of repo?.links ?? []) {
        const note = tabs.find(t => t.id === link.id);
        if (!live) return;
        if (note && await fingerprint(note.content) !== link.original) changes.add(link.id);
      }
      if (live) setChanged(changes);
    }
    void compare().catch(() => { if (live) setError("Unable to compare workspace copies."); });
    return () => { live = false; };
  }, [repo, tabs]);
  const linked = (repo?.links ?? []).flatMap(link => {
    const tab = tabs.find(t => t.id === link.id && (t.workspaceId ?? "default") === workspace);
    return tab ? [{ ...link, tab }] : [];
  });
  useEffect(() => {
    let live = true;
    get<Repo[]>(key).then(saved => {
      if (!live) return;
      setRepos(saved ?? []);
      if (saved?.length) select(label(saved[0]));
      setReady(true);
    }).catch(() => setError("Couldn’t read repository links on this device."))
      .finally(() => { if (live) setBusy(""); });
    return () => { live = false; controller.current?.abort(); };
  }, [key]);

  async function run(status: string, action: (signal: AbortSignal) => Promise<void>) {
    const request = new AbortController();
    controller.current = request;
    setError("");
    setBusy(status);
    const timeout = setTimeout(() => request.abort(), 30000);
    try { await action(request.signal); }
    catch (e) { setError(request.signal.aborted ? "Request timed out. Try again." : e instanceof Error ? e.message : "Try again."); }
    finally { clearTimeout(timeout); setBusy(""); }
  }

  async function remember(item: Repo) {
    const next = [item, ...repos.filter(r => label(r) !== label(item))];
    await set(key, next);
    setRepos(next);
    select(label(item));
  }

  function browse(input: string, ref: string) {
    void run("Finding Markdown files…", async signal => {
      const result = await listMarkdown(repositoryName(input), ref, signal);
      signal.throwIfAborted();
      const item = repos.find(r => r.name === result.name && r.branch === result.branch);
      await remember(item ?? {name: result.name, branch: result.branch, links: []});
      setListing(result);
      search("");
    });
  }

  function openNote(id: string) {
    useEditorStore.getState().openTab(id);
  }

  function importNote(source: Repo, file: MarkdownBlob) {
    void run("Opening " + file.path + "…", async signal => {
      const content = await readMarkdown(source.name, file, signal);
      const original = await fingerprint(content);
      signal.throwIfAborted();
      const state = useEditorStore.getState();
      if (state.activeProfileId !== workspace) return;
      const folder = source.folder && state.folders.some(f => f.id === source.folder)
        ? source.folder : state.createFolder(label(source));
      state.createTab(folder);
      const id = useEditorStore.getState().activeTabId!;
      state.renameTab(id, file.path);
      state.updateContent(id, content);
      await remember({...source, folder, links: [...source.links.filter(l => l.path !== file.path), {path: file.path, original, id}]});
      openNote(id);
    });
  }

  function exportChanges(source: Repo) {
    void run("Comparing workspace copies…", async signal => {
      const {default: Zip} = await import("jszip");
      const zip = new Zip();
      const paths = new Set<string>();
      for (const {path, original, tab} of linked) {
        if (await fingerprint(tab.content) === original) continue;
        if (!safeMarkdownPath(path) || paths.has(path.toLowerCase())) throw new Error("Conflicting file paths. Download the files individually.");
        paths.add(path.toLowerCase());
        zip.file(path, tab.content);
      }
      if (!paths.size) throw new Error("No changes since import.");
      const blob = await zip.generateAsync({type:"blob"});
      signal.throwIfAborted();
      await saveExport(blob, source.name.replace("/", "-") + "-changes.zip");
    });
  }

  const matches = listing?.files.filter(f => f.path.toLowerCase().includes(query.toLowerCase())) ?? [];
  return <main className="repository-screen">
    <h1 className="flex items-center gap-2"><GitBranch size={18}/> GitHub repositories</h1>
    <p>Open public Markdown files as workspace notes. Edits follow your sync settings. Repository links stay on this device. Nothing is pushed to GitHub.</p>
    <fieldset disabled={!!busy || !ready} className="repository-layout grid min-w-0 gap-3 text-sm">
      <form className="flex flex-wrap gap-2" onSubmit={event => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        browse(String(data.get("repo")), String(data.get("branch")));
      }}>
        <input required name="repo" aria-label="Public repository" placeholder="owner/repository or GitHub URL" className="min-w-0 flex-[2_1_200px] rounded-md border p-2"/>
        <input name="branch" aria-label="Branch" placeholder="Default branch" className="min-w-0 flex-[1_1_110px] rounded-md border p-2"/>
        <Button type="submit">Add repository</Button>
      </form>
      {repo && <>
        <div className="flex flex-wrap gap-2">
          <select className="min-w-0 flex-1 rounded-md border bg-background p-2" aria-label="Saved repositories" value={selected} onChange={e => {
            select(e.target.value); setListing(undefined); setError(""); search("");
          }}>{repos.map(r => <option key={label(r)}>{label(r)}</option>)}</select>
          <Button variant="outline" onClick={() => browse(repo.name, repo.branch)}>Browse files</Button>
          <Button variant="ghost" onClick={() => {
            if (!window.confirm("Remove this repository link? Notes will remain, but you’ll lose the link used to export changes.")) return;
            void run("Removing repository…", async () => {
              const remaining = repos.filter(r => r !== repo);
              await set(key, remaining);
              setRepos(remaining);
              select(remaining.length ? label(remaining[0]) : "");
              setListing(undefined);
            });
          }}>Remove</Button>
        </div>
        {linked.length > 0 && <>
          <div className="flex flex-wrap items-center justify-between gap-2"><strong>Workspace copies · {linked.filter(l => changed.has(l.id)).length} modified</strong>
            <Button size="sm" onClick={() => exportChanges(repo)}><Download/> Export changes (.zip)</Button>
          </div>
          <p className="text-xs text-muted-foreground">The ZIP includes files changed since import at their original paths. Reopening a copy keeps your edits.</p>
          <div className="max-h-40 overflow-auto">{linked.map(({path, tab}) => <div key={tab.id} className="flex items-center gap-2">
            <button className="flex-1 truncate rounded p-2 text-left hover:bg-muted" onClick={() => openNote(tab.id)}>{path}</button>{changed.has(tab.id) && <small className="rounded bg-accent px-2 py-1">Modified</small>}
            <Button variant="ghost" size="sm" aria-label={"Download " + path} onClick={() => run("Saving…", async () => {
              await saveExport(new Blob([tab.content], {type:"text/markdown"}), path.split("/").pop()!);
            })}><Download/></Button>
          </div>)}</div>
        </>}
        {listing && <section className="repository-tree grid content-start gap-3"><strong>Working tree · {repo.branch}</strong>
          <input aria-label="Filter Markdown files" placeholder="Filter by path…" className="rounded-md border p-2" value={query} onChange={e => search(e.target.value)}/>
          {listing.truncated && <p>GitHub returned a partial file list.</p>}
          <div className="overflow-auto">
            {!matches.length && <p>No matching Markdown files.</p>}
            <WorkingTree files={matches.slice(0,200)} render={file => {
              const copy = linked.find(link => link.path === file.path);
              return <button className="flex w-full items-center gap-2 rounded p-2 text-left hover:bg-muted" key={file.path}
                onClick={() => copy ? openNote(copy.id) : importNote(repo, file)}>
                <FileText size={15}/><span className="flex-1 break-all">{file.path.split("/").pop()}</span>{copy && <small>{changed.has(copy.id) ? "Modified" : "Open copy"}</small>}
              </button>;
            }}/>
            {matches.length > 200 && <p>Showing 200 of {matches.length}. Filter to narrow the list.</p>}
          </div>
        </section>}
      </>}
    </fieldset>
    {busy && <p role="status" className="model-wait"><span aria-hidden><i/><i/><i/></span>{busy}</p>}
    {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
  </main>;
}
