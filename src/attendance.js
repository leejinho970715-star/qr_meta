import {all,json,readPayload,syncSheets} from "./api.js";

const pageSize = 40;
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function attendanceAccess(request,env,backendOrigin) {
  if (new URL(request.url).origin !== backendOrigin) return 403;
  const admin = env.ATTENDANCE_ADMIN_EMAIL?.trim().toLowerCase();
  if (!admin) return 503;
  const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  const id = request.headers.get("oai-authenticated-user-id");
  if (!id || !email) return 401;
  return email === admin ? 200 : 403;
}

export async function attendanceApi(request,env,defer) {
  const url = new URL(request.url);
  const db = env.DB;
  if (url.pathname === "/api/attendance/visits" && request.method === "GET") {
    const before = url.searchParams.get("before");
    const priorId = url.searchParams.get("id");
    if ((before !== null || priorId !== null) && (!/^\d+$/.test(before ?? "") || !Number.isSafeInteger(Number(before)) || !uuid.test(priorId ?? ""))) {
      return json({message:"페이지 번호가 올바르지 않습니다."},400);
    }
    const cursor = before === null ? [] : [Number(before),Number(before),priorId];
    const visits = await all(db,`SELECT id,name,arrived,departed,reason,
      CASE WHEN departed IS NULL THEN NULL ELSE CAST((departed-arrived)/1000 AS INTEGER) END AS seconds
      FROM visits WHERE reason IS NOT 'deleted'
      ${cursor.length ? "AND (arrived < ? OR (arrived = ? AND id > ?))" : ""}
      ORDER BY arrived DESC,id LIMIT ?`,...cursor,pageSize+1);
    const page = visits.slice(0,pageSize);
    const last = page.at(-1);
    const next = visits.length>pageSize ? {before:last.arrived,id:last.id} : null;
    return json({visits:page,next});
  }
  if (url.pathname === "/api/attendance/remove" && request.method === "POST") {
    if (request.headers.get("origin") !== url.origin) return json({message:"출결 관리 화면에서 다시 시도해 주세요."},403);
    const body = await readPayload(request);
    if (!Array.isArray(body?.ids) || !body.ids.length || body.ids.length>pageSize || !body.ids.every(id=>typeof id==="string"&&uuid.test(id))) {
      return json({message:"삭제할 방문 기록을 선택해 주세요."},400);
    }
    const ids = [...new Set(body.ids)];
    const placeholders = ids.map(()=>"?").join(",");
    const removed = await all(db,`UPDATE visits SET token='deleted:'||id,name='',arrived=0,seen=0,departed=0,reason='deleted',revision=revision+1
      WHERE reason IS NOT 'deleted' AND id IN (${placeholders}) RETURNING id`,...ids);
    defer(syncSheets(env));
    return json({removed:removed.length});
  }
  return json({message:"지원하지 않는 요청입니다."},405);
}
