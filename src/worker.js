import assets from "../dist/server/assets.js";
import {api,maintain} from "./api.js";

export default {
  async fetch(request,env,context) {
    const path = new URL(request.url).pathname;
    if (path.startsWith("/api/")) {
      try {
        return await api(request,env,promise => context.waitUntil(promise.catch(error => console.error(error.message))));
      } catch (error) {
        console.error(error.message);
        return Response.json({message:"전시 서버에 잠시 연결할 수 없어요."},{status:503,headers:{"Cache-Control":"no-store"}});
      }
    }
    const asset = Object.hasOwn(assets,path) ? assets[path] : null;
    if (!asset) return new Response("페이지를 찾을 수 없습니다.",{status:404});
    if (!["GET","HEAD"].includes(request.method)) return new Response(null,{status:405});
    return new Response(request.method==="HEAD" ? null : asset[1],{
      headers:{"Content-Type":asset[0],"Cache-Control":"no-cache","X-Content-Type-Options":"nosniff","Referrer-Policy":"same-origin"}
    });
  },
  async scheduled(_event,env) { await maintain(env); }
};
