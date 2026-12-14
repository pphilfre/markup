import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { createRemoteJWKSet, jwtVerify } from "jose";

const router = httpRouter();
const issuer = process.env.MCP_AUTHKIT_ISSUER?.replace(/\/$/,"");
const origin = process.env.CONVEX_SITE_URL;
const jwks = issuer && createRemoteJWKSet(new URL(issuer+"/oauth2/jwks"));
const metadata = "/.well-known/oauth-protected-resource/mcp";
router.route({path:metadata, method:"GET", handler:httpAction(async () =>
  issuer ? Response.json({resource:origin+"/mcp",authorization_servers:[issuer],bearer_methods_supported:["header"]})
    : new Response(null,{status:503}))});

router.route({path:"/mcp",method:"POST",handler:httpAction(async (ctx,request): Promise<Response> => {
  if (!issuer || !jwks || !origin) return new Response(null,{status:503});
  let userId: string;
  try {
    const token = request.headers.get("authorization")?.match(/^Bearer (\S+)$/i)?.[1];
    if (!token) throw Error();
    const {payload} = await jwtVerify(token,jwks,{issuer,audience:origin+"/mcp",requiredClaims:["exp","sub"]});
    if (!payload.sub || payload.sub_profile==="ai_agent") throw Error();
    userId = payload.sub;
  } catch {
    return new Response(null,{status:401,headers:{"WWW-Authenticate":'Bearer resource_metadata="'+origin+metadata+'"'}});
  }
  const message = await request.json().catch(()=>null);
  if (!message || message.jsonrpc!=="2.0" || typeof message.method!=="string") return new Response(null,{status:400});
  const {id,method,params} = message;
  if (id===undefined) return new Response(null,{status:202});
  const reply = (result:unknown) => Response.json({jsonrpc:"2.0",id,result});
  const error = (code:number,message:string) => Response.json({jsonrpc:"2.0",id,error:{code,message}});
  if (method==="initialize") return reply({protocolVersion:["2025-03-26","2025-06-18","2025-11-25"].includes(params?.protocolVersion)?params.protocolVersion:"2025-11-25",
    capabilities:{tools:{}},serverInfo:{name:"Markup",version:"1.0.0"}});
  if (method==="ping") return reply({});
  if (method!=="tools/list" && method!=="tools/call") return error(-32601,"Method not found");
  const tool = method==="tools/call" ? params?.name : undefined;
  const input = params?.arguments ?? {};
  if ((method==="tools/call" && typeof tool!=="string") || typeof input!=="object" || Array.isArray(input) ||
    Object.values(input).some(value=>typeof value!=="string")) return error(-32602,"Invalid arguments");
  try {
    const result = await ctx.runMutation(internal.tabs.assistantTool,{userId,tool,input});
    return tool===undefined ? reply(result) : reply({isError:"error" in result,content:[{type:"text",text:JSON.stringify(result)}]});
  } catch { return error(-32603,"Could not complete operation"); }
})});
export default router;
