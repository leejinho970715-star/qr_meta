import assets from "../dist/server/assets.js";
import {api,maintain} from "./api.js";
import {exhibitionPages} from "./urls.js";

const pageOrigin = new URL(exhibitionPages).origin;
const pageRoutes = new Set(["/api/state","/api/join","/api/pulse","/api/leave"]);
const pageCors = {"Access-Control-Allow-Origin":pageOrigin,"Vary":"Origin"};

function decodeBytes(encoded) {
  if (typeof Uint8Array.fromBase64 === "function") return Uint8Array.fromBase64(encoded);
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let i=0; i<binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export default {
  async fetch(request,env,context) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      const fromPage = pageRoutes.has(path) && request.headers.get("origin") === pageOrigin;
      if (fromPage && request.method === "OPTIONS") {
        return new Response(null,{status:204,headers:{
          ...pageCors,
          "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
          "Access-Control-Allow-Headers":"Content-Type",
          "Access-Control-Max-Age":"600"
        }});
      }
      try {
        const response = await api(request,env,promise => context.waitUntil(promise.catch(error => console.error(error.message))),fromPage ? pageOrigin : undefined);
        if (fromPage) for (const [name,value] of Object.entries(pageCors)) response.headers.set(name,value);
        return response;
      } catch (error) {
        console.error(error.message);
        return Response.json({message:"전시 서버에 잠시 연결할 수 없어요."},{status:503,headers:{"Cache-Control":"no-store",...(fromPage ? pageCors : {})}});
      }
    }
    const asset = Object.hasOwn(assets,path) ? assets[path] : null;
    if (!asset) return new Response("페이지를 찾을 수 없습니다.",{status:404});
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405});
    const [type,payload,binary] = asset;
    const body = request.method === "HEAD" ? null : binary ? decodeBytes(payload) : payload;
    return new Response(body,{
      headers:{"Content-Type":type,"Cache-Control":binary ? "public, max-age=3600" : "no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"}
    });
  },
  async scheduled(_event,env) { await maintain(env); }
};
