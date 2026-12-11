import assets from "../dist/server/assets.js";
import {api,maintain} from "./api.js";
import {exhibitionPages,exhibitionServer,exhibitionVercel} from "./urls.js";
import {attendanceApi,attendanceAccess} from "./attendance.js";

const publicOrigins = new Set([exhibitionPages,exhibitionVercel].map(link=>new URL(link).origin));
const pageRoutes = new Set(["/api/state","/api/join","/api/pulse","/api/leave"]);
const backendOrigin = new URL(exhibitionServer).origin;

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
    const attendancePage = path === "/attendance";
    const attendanceRoute = path.startsWith("/api/attendance/");
    if (attendancePage || attendanceRoute) {
      const access = attendanceAccess(request,env,backendOrigin);
      if (access !== 200) {
        if (attendancePage && access === 401) return new Response(null,{status:302,headers:{Location:"/signin-with-chatgpt?return_to=%2Fattendance","Cache-Control":"no-store"}});
        const message = access === 503 ? "운영자 출결 관리가 설정되지 않았습니다." : "출결 관리에는 운영자 계정이 필요합니다.";
        return attendanceRoute ? Response.json({message},{status:access,headers:{"Cache-Control":"no-store"}})
          : new Response(message,{status:access,headers:{"Content-Type":"text/plain; charset=utf-8","Cache-Control":"no-store"}});
      }
      if (attendanceRoute) {
        try {
          return await attendanceApi(request,env,promise => context.waitUntil(promise.catch(error => console.error(error.message))));
        } catch (error) {
          console.error(error.message);
          return Response.json({message:"출결 기록을 처리하지 못했습니다."},{status:503,headers:{"Cache-Control":"no-store"}});
        }
      }
    }
    if (path.startsWith("/api/")) {
      const pageOrigin = request.headers.get("origin");
      const fromPage = pageRoutes.has(path) && publicOrigins.has(pageOrigin);
      const pageCors = {"Access-Control-Allow-Origin":pageOrigin,"Vary":"Origin"};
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
      headers:{"Content-Type":type,"Cache-Control":attendancePage ? "no-store" : binary ? "public, max-age=3600" : "no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin",...(attendancePage ? {"X-Robots-Tag":"noindex","X-Frame-Options":"DENY"} : {})}
    });
  },
  async scheduled(_event,env) { await maintain(env); }
};
