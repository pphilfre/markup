import { internalMutation } from "./_generated/server";
import { v } from "convex/values";

const catalog = [
  ["list_notes","read","List Markdown document IDs and titles", ""],
  ["read_note","read","Read Markdown by ID", "id"],
  ["create_note","write","Create a Markdown note", "title content"],
  ["replace_note","write","Replace Markdown only if the original text still matches", "id original content"],
  ["get_graph","graph","List note titles, IDs and internal links", ""],
  ["link_notes","link","Append an internal link from id to target", "id target"],
  ["get_profile","profile","Read account name and email", ""],
] as const;

export const execute = internalMutation({
  args: {userId:v.string(), tool:v.optional(v.string()), input:v.record(v.string(),v.string())},
  handler: async (ctx,{userId, tool, input}) => {
    const user = await ctx.db.query("users").withIndex("by_workos_id",q=>q.eq("workosId",userId)).unique();
    const access = user?.mcp;
    const allowed = catalog.filter(([,permission])=>access?.[permission]);
    if (tool === undefined) return {tools:allowed.map(([name,,description,keys])=>{
      const required = keys ? keys.split(" ") : [];
      return {name,description,inputSchema:{type:"object",additionalProperties:false,required,
        properties:Object.fromEntries(required.map(key=>[key,{type:"string"}]))}};
    })};
    const match = allowed.find(([name])=>name===tool);
    if (!match || !access || !user) return {error:"Tool unavailable. Review permissions in Markup."};
    if (match[3].split(" ").some(k=>k && typeof input[k] !== "string")) return {error:"Missing argument"};
    if (tool === "get_profile") return {firstName:user.firstName,lastName:user.lastName,email:user.email};
    const workspace = access.workspace;
    if (tool === "create_note") {
      const title = input.title.trim().replace(/\.md$/i,"");
      if (!title || title.length > 200 || input.content.length > 180000) return {error:"Invalid title or note too long"};
      const id = crypto.randomUUID();
      await ctx.db.insert("tabs",{userId,tabId:id,workspaceId:workspace,title:title+".md",content:input.content,folderId:null,noteType:"note"});
      return {id};
    }
    if (tool === "list_notes" || tool === "get_graph") {
      const rows = await ctx.db.query("tabs").withIndex("by_user",q=>q.eq("userId",userId)).collect();
      const notes = rows.filter(t=>(t.workspaceId ?? "default")===workspace && (t.noteType ?? "note")==="note");
      const nodes = notes.map(t=>({id:t.tabId,title:t.title}));
      if (tool === "list_notes") return {nodes};
      const ids = new Set(nodes.map(n=>n.id));
      const titles = new Map(nodes.map(n=>[n.title.replace(/\.md$/i,"").toLowerCase(),n.id]));
      const edges = notes.flatMap(n=>Array.from(n.content.matchAll(/\]\(#note\/([^)]+)\)|\[\[([^\]|]+)(?:\|[^\]]*)?\]\]/g)).flatMap(m=>{
        const target = m[1] || titles.get(m[2].trim().replace(/\.md$/i,"").toLowerCase());
        return target && ids.has(target) ? [{source:n.tabId,target}] : [];
      }));
      return {nodes,edges};
    }
    const find = async (id:string) => {
      const tab = await ctx.db.query("tabs").withIndex("by_user_tab",q=>q.eq("userId",userId).eq("tabId",id)).unique();
      return tab && (tab.workspaceId ?? "default")===workspace && (tab.noteType ?? "note")==="note" ? tab : null;
    };
    const note = await find(input.id);
    if (!note) return {error:"Unknown note"};
    if (tool === "read_note") return {title:note.title,content:note.content};
    let content: string;
    if (tool === "link_notes") {
      const target = await find(input.target);
      if (!target || !/^[\w-]+$/.test(target.tabId)) return {error:"Unknown target"};
      const url = "(#note/"+target.tabId+")";
      if (note.content.includes(url)) return {ok:true};
      content = note.content+"\n\n["+target.title.replace(/\.md$/i,"").replace(/[\[\]\\\r\n]/g," ")+"]"+url;
    } else if (tool === "replace_note") {
      if (note.content !== input.original) return {error:"Note has changed. Read it again."};
      content = input.content;
    } else return {error:"Unknown tool"};
    if (content.length > 180000) return {error:"Note too long"};
    await ctx.db.patch(note._id,{content});
    return {ok:true};
  }
});
