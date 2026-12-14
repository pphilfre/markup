"use client";
import Image from "next/image";
import {useRef, useState} from "react";
import {useMutation,useQuery} from "convex/react";
import {api} from "../../convex/_generated/api";
import {useAuthState} from "./convex-client-provider";
import {getDbProvider} from "@/lib/db-provider";
import {useEditorStore} from "@/lib/store";
import {Button} from "./ui/button";

const url = process.env.NEXT_PUBLIC_CONVEX_URL;
const endpoint = process.env.NEXT_PUBLIC_CONVEX_SITE_URL ?? url?.replace(".convex.cloud",".convex.site");
const permissions = {
  read:"List and read notes", write:"Create and replace Markdown notes",
  graph:"Read graph titles and connections", link:"Add links between notes",
  profile:"Read account name and email"
};
const disabled = {read:false,write:false,graph:false,link:false,profile:false};

export function AccountTools({settings=false, fallback=""}: {settings?:boolean | "mcp"; fallback?:string}) {
  const {user,isAuthenticated} = useAuthState();
  const online = useEditorStore(s=>s.serverMode==="online");
  if (!isAuthenticated || !user || !online || !url || getDbProvider()!=="convex") return settings === "mcp" ? <p>AI connections require a synced Convex workspace.</p> : settings ? null : <>{fallback}</>;
  return <CloudTools id={user.id} initials={fallback || (user.firstName || user.email).slice(0,1).toUpperCase()} settings={settings}/>;
}

function CloudTools({id,initials,settings}:{id:string;initials:string;settings:boolean | "mcp"}) {
  const user = useQuery(api.users.getByWorkosId,{workosId:id});
  const avatar = useMutation(api.users.setAvatar);
  const configure = useMutation(api.users.configureMcp);
  const workspace = useEditorStore(s=>s.activeProfileId);
  const name = useEditorStore(s=>s.profiles.find(p=>p.id===s.activeProfileId)?.name);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [colour,setColour] = useState("#6552b8");
  const picker = useRef<HTMLInputElement>(null);
  const [copied,setCopied] = useState(false);
  const image = user?.avatar ? <Image unoptimized width={192} height={192} src={user.avatar} className="markup-avatar" alt="Profile"/> : initials;
  if (!settings) return <>{image}</>;
  if (!user) return <p role="status">Loading account…</p>;
  const grant = user.mcp?.workspace===workspace ? user.mcp : disabled;
  async function run(action:()=>Promise<unknown>) {
    setError(""); setBusy(true);
    try { await action(); } catch { setError("Couldn’t save. Check your connection and try again."); }
    finally {setBusy(false);}
  }
  async function picture(file?:File) {
    const canvas = document.createElement("canvas");
    canvas.width=canvas.height=192;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle=colour;
    ctx.fillRect(0,0,192,192);
    if (file) {
      if(file.size>10000000 || !/^image\/(jpeg|webp|png)$/.test(file.type)) return setError("Choose a JPG, PNG or WebP up to 10 MB.");
      const bitmap=await createImageBitmap(file);
      const size=Math.min(bitmap.width,bitmap.height);
      ctx.drawImage(bitmap,(bitmap.width-size)/2,(bitmap.height-size)/2,size,size,0,0,192,192);
      bitmap.close();
    } else {
      ctx.fillStyle="white";ctx.font="600 96px sans-serif";ctx.textAlign="center";ctx.textBaseline="middle";
      ctx.fillText(initials,96,100);
    }
    await avatar({avatar:canvas.toDataURL("image/jpeg",0.82)});
  }
  if (settings === "mcp") return <fieldset disabled={busy} className="grid min-w-0 gap-4 text-sm">
    <p>Add this server to your AI assistant, then sign in with your Markup account.</p>
    <div className="flex min-w-0 items-center gap-2">
      <input aria-label="MCP server URL" className="min-w-0 flex-1 rounded-md border bg-muted p-2 font-mono text-xs" readOnly onFocus={e=>e.target.select()} value={endpoint+"/mcp"}/>
      <Button size="sm" variant="outline" onClick={async()=>{
        try {await navigator.clipboard.writeText(endpoint+"/mcp");setCopied(true);setTimeout(()=>setCopied(false),2000);}
        catch {setError("Select the server URL and copy it manually.");}
      }}>{copied ? "Copied" : "Copy URL"}</Button>
    </div>
    <div><h3>Access to {name || workspace}</h3>
      <p className="mt-1 text-xs text-muted-foreground">All connected assistants share these permissions. Enabling access here replaces access to any other workspace.</p>
    </div>
    <div className="divide-y border-y">
      {Object.entries(permissions).map(([key,label])=><label key={key} className="flex cursor-pointer items-center justify-between gap-3 py-3">
        {label}
        <input type="checkbox" className="settings-switch" role="switch" checked={grant[key as keyof typeof permissions]} onChange={e=>{
          const next={...grant,workspace,[key]:e.target.checked}; void run(()=>configure(next));
        }}/>
      </label>)}
    </div>
    <Button variant="outline" className="justify-self-start" disabled={!Object.keys(disabled).some(k=>user.mcp?.[k as keyof typeof permissions])} onClick={()=>run(()=>configure({...disabled,workspace}))}>Disable all AI access</Button>
    {error && <p role="alert">{error}</p>}
  </fieldset>;

  return <fieldset disabled={busy} className="min-w-0 border-b pb-5 text-sm">
    <div className="flex items-center gap-4">
      <div className="profile-thumbnail">{image}</div>
      <div className="min-w-0">
        <h3>Profile picture</h3>
        <p className="mt-1 text-xs text-muted-foreground">Shown on shared notes and published pages.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input hidden ref={picker} type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>{
            const file=e.target.files?.[0]; e.target.value=""; if(file) void run(()=>picture(file));
          }}/>
          <Button variant="outline" size="sm" onClick={()=>picker.current?.click()}>{user.avatar ? "Change photo" : "Upload photo"}</Button>
          {user.avatar && <Button size="sm" variant="ghost" onClick={()=>run(()=>avatar({avatar:""}))}>Remove</Button>}
        </div>
      </div>
    </div>
    <div className="mt-4 flex flex-wrap items-center gap-2">{["#6552b8","#256391","#15685a","#a74455"].map(c=>
      <button key={c} aria-label={"Monogram "+c} aria-pressed={colour===c} onClick={()=>setColour(c)} style={{background:c}} className="size-7 rounded-full text-white aria-pressed:ring-2 ring-offset-2 ring-foreground">{initials}</button>)}
      <Button variant="ghost" size="sm" onClick={()=>run(()=>picture())}>Use monogram</Button>
    </div>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
