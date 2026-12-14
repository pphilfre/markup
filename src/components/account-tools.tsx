"use client";
import Image from "next/image";
import {useState} from "react";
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

export function AccountTools({settings=false, fallback=""}: {settings?:boolean; fallback?:string}) {
  const {user,isAuthenticated} = useAuthState();
  const online = useEditorStore(s=>s.serverMode==="online");
  if (!isAuthenticated || !user || !online || !url || getDbProvider()!=="convex") return settings ? null : <>{fallback}</>;
  return <CloudTools id={user.id} initials={fallback || (user.firstName || user.email).slice(0,1).toUpperCase()} settings={settings}/>;
}

function CloudTools({id,initials,settings}:{id:string;initials:string;settings:boolean}) {
  const user = useQuery(api.users.getByWorkosId,{workosId:id});
  const avatar = useMutation(api.users.setAvatar);
  const configure = useMutation(api.users.configureMcp);
  const workspace = useEditorStore(s=>s.activeProfileId);
  const name = useEditorStore(s=>s.profiles.find(p=>p.id===s.activeProfileId)?.name);
  const [error,setError] = useState("");
  const [busy,setBusy] = useState(false);
  const [colour,setColour] = useState("#6552b8");
  const image = user?.avatar ? <Image unoptimized width={192} height={192} src={user.avatar} className="size-full rounded-full object-cover" alt="Profile"/> : initials;
  if (!settings) return <>{image}</>;
  if (!user) return null;
  const grant = user.mcp?.workspace===workspace ? user.mcp : disabled;
  async function run(action:()=>Promise<unknown>) {
    setError(""); setBusy(true);
    try { await action(); } catch { setError("Couldn’t save. Check your connection or try a smaller image."); }
    finally {setBusy(false);}
  }
  async function picture(file?:File) {
    const canvas = document.createElement("canvas");
    canvas.width=canvas.height=192;
    const ctx=canvas.getContext("2d")!;
    ctx.fillStyle=colour;
    ctx.fillRect(0,0,192,192);
    if (file) {
      if(file.size>10000000 || !/^image\/(jpeg|webp|png)$/.test(file.type)) throw Error();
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
  return <fieldset disabled={busy} className="grid gap-3 text-sm">
    <div className="flex items-center gap-3">
      <div className="grid size-12 shrink-0 place-items-center rounded-full bg-muted">{image}</div>
      <label>Profile picture<input type="file" accept="image/jpeg,image/png,image/webp" className="block max-w-full text-xs" onChange={e=>{
        const file=e.target.files?.[0]; e.target.value=""; if(file) void run(()=>picture(file));
      }}/></label>
    </div>
    <div className="flex flex-wrap items-center gap-2">{["#6552b8","#256391","#15685a","#a74455"].map(c=>
      <button key={c} aria-label={"Monogram "+c} aria-pressed={colour===c} onClick={()=>setColour(c)} style={{background:c}} className="size-7 rounded-full text-white aria-pressed:ring-2 ring-offset-2 ring-foreground">{initials}</button>)}
      <Button variant="outline" size="sm" onClick={()=>run(()=>picture())}>Use monogram</Button>
      {user.avatar && <Button size="sm" variant="ghost" onClick={()=>run(()=>avatar({avatar:""}))}>Remove</Button>}
    </div>
    <small>Visible on shared notes and published pages, including existing links.</small>
    <details className="rounded-lg border p-3">
      <summary className="cursor-pointer font-medium">Connect an AI assistant via MCP</summary>
      <div className="mt-3 grid gap-3">
        <p>Add this remote server in your assistant and sign in with your Markup account.</p>
        <input className="w-full rounded border p-2" aria-label="MCP server URL" readOnly onFocus={e=>e.target.select()} value={endpoint+"/mcp"}/>
        <p>All authorised assistants share these permissions for {name || workspace}. Enabling access here replaces access to any other workspace.</p>
        {Object.entries(permissions).map(([key,label])=><label key={key} className="flex items-center gap-2">
          <input type="checkbox" checked={grant[key as keyof typeof permissions]} onChange={e=>{
            const next={...grant,workspace,[key]:e.target.checked}; void run(()=>configure(next));
          }}/>{label}</label>)}
        <Button variant="outline" onClick={()=>run(()=>configure({...disabled,workspace}))}>Disable all AI access</Button>
      </div>
    </details>
    {error && <p role="alert">{error}</p>}
  </fieldset>;
}
