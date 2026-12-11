const timeout = 60_000;
const capacity = 80;
const cleanName = /^[\p{L}\p{N}\p{M}\p{Extended_Pictographic}\p{Emoji_Modifier}\u200D\uFE0F _.\-·]+$/u;
const validToken = /^[a-f0-9]{64}$/;
export const json = (body, status = 200) => Response.json(body, {
  status,
  headers: {"Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}
});
export const all = async (db, sql, ...params) => (await db.prepare(sql).bind(...params).all()).results;
const run = (db, sql, ...params) => db.prepare(sql).bind(...params).run();

function expire(db, now) {
  return run(db, "UPDATE visits SET departed=seen, reason='timeout', revision=revision+1 WHERE departed IS NULL AND seen<=?", now-timeout);
}

export async function syncSheets(env) {
  const {DB, SHEETS_WEBHOOK_URL, SHEETS_SECRET} = env;
  if (!SHEETS_WEBHOOK_URL || !SHEETS_SECRET) return;
  const pending = await all(DB, "SELECT id,name,arrived,departed,reason,revision FROM visits WHERE revision>synced ORDER BY arrived LIMIT 30");
  if (!pending.length) return;
  const now = Date.now();
  const lock = await all(DB, "UPDATE sheet_sync SET next_attempt=? WHERE id=1 AND next_attempt<=? RETURNING id", now+20_000,now);
  if (!lock.length) return;
  let ok = false;
  try {
    const result = await fetch(SHEETS_WEBHOOK_URL, {
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({secret:SHEETS_SECRET,visits:pending}),
      signal:AbortSignal.timeout(12_000)
    });
    if (!result.ok || (await result.json()).ok !== true) throw new Error("Sheets webhook did not confirm the update");
    await DB.batch(pending.map(({id,revision}) => DB.prepare("UPDATE visits SET synced=MAX(synced,?) WHERE id=?").bind(revision,id)));
    ok = true;
  } catch {
    console.warn("Google Sheets sync failed. The records remain queued.");
  }
  if (ok) await run(DB, "UPDATE sheet_sync SET next_attempt=0, last_success=?, last_error=NULL WHERE id=1",Date.now());
  else await run(DB, "UPDATE sheet_sync SET last_error=? WHERE id=1",Date.now());
}

export async function maintain(env) {
  await expire(env.DB,Date.now());
  await syncSheets(env);
}

export async function readPayload(request) {
  let size = 0;
  let payload = "";
  const stream = request.body?.getReader();
  if (!stream) return {};
  const decoder = new TextDecoder();
  try {
    while (true) {
      const {done,value} = await stream.read();
      if (done) break;
      size += value.length;
      if (size > 2048) { await stream.cancel(); return null; }
      payload += decoder.decode(value,{stream:true});
    }
    const body = JSON.parse(payload+decoder.decode());
    return body && typeof body === "object" && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export async function api(request, env, defer, pageOrigin) {
  const url = new URL(request.url);
  const path = url.pathname.slice(5);
  const state = path === "state";
  if (!["state","join","pulse","leave","sync"].includes(path)) return json({message:"페이지를 찾을 수 없습니다."},404);
  if (request.method !== (state ? "GET" : "POST")) return json({message:"지원하지 않는 요청입니다."},405);
  const {DB} = env;
  const now = Date.now();
  let body = {};
  if (!state) {
    const origin = request.headers.get("origin");
    if (origin && origin !== url.origin && origin !== pageOrigin) return json({message:"같은 사이트에서 다시 시도해 주세요."},403);
    body = await readPayload(request);
    if (!body) return json({message:"요청 내용을 읽을 수 없습니다."},400);
    if (path === "sync") {
      if (!env.SHEETS_SECRET || body.secret !== env.SHEETS_SECRET) return json({message:"인증이 필요합니다."},403);
      await maintain(env);
      return json({ok:true});
    }
    if (typeof body.token !== "string" || !validToken.test(body.token)) return json({message:"입장 정보가 올바르지 않습니다."},400);
  }
  await expire(DB,now);
  if (path === "join") {
    const name = typeof body.name === "string" ? body.name.normalize("NFC").trim().replace(/ +/g," ") : "";
    if (name.length > 32 || [...name].length > 16 || !cleanName.test(name) || !/[^\u200D\uFE0F_.\-·\s]/u.test(name)) {
      return json({message:"닉네임에 글자, 숫자 또는 이모지를 1~16자 입력해 주세요."},400);
    }
    const id = crypto.randomUUID();
    const members = await all(DB, `WITH RECURSIVE slots(n) AS (
      SELECT 0 UNION ALL SELECT n+1 FROM slots WHERE n+1<?
    )
    INSERT INTO visits(id,token,name,slot,arrived,seen)
    SELECT ?,?,?,n,?,? FROM slots WHERE n NOT IN (SELECT slot FROM visits WHERE departed IS NULL)
    ORDER BY n LIMIT 1 ON CONFLICT(token) DO NOTHING RETURNING id,name,arrived`, capacity,id,body.token,name,now,now);
    const [member] = members.length ? members : await all(DB,"SELECT id,name,arrived FROM visits WHERE token=? AND departed IS NULL",body.token);
    if (!member) {
      const [old] = await all(DB,"SELECT id FROM visits WHERE token=?",body.token);
      return json({message:old ? "이전 방문이 종료됐어요. 다시 입장해 주세요." : "전시 공간이 가득 찼어요. 잠시 후 다시 시도해 주세요.", expired:Boolean(old)},409);
    }
    defer(syncSheets(env));
    return json(member);
  }
  if (path === "pulse") {
    const [member] = await all(DB,"UPDATE visits SET seen=MAX(seen,?) WHERE token=? AND departed IS NULL RETURNING id",now,body.token);
    return member ? json({ok:true}) : json({message:"전시 방문이 종료됐어요."},410);
  }
  if (path === "leave") {
    await run(DB,"UPDATE visits SET departed=MAX(seen,?), reason=?, revision=revision+1 WHERE token=? AND departed IS NULL",now,body.reason==="closed" ? "closed" : "left",body.token);
    defer(syncSheets(env));
    return json({ok:true});
  }
  const [active,events,sync] = await Promise.all([
    all(DB,"SELECT id,name,slot FROM visits WHERE departed IS NULL ORDER BY arrived,id"),
    all(DB,`SELECT * FROM (
      SELECT id,name,arrived AS at,'join' AS type,NULL AS seconds,NULL AS reason FROM visits WHERE reason IS NOT 'deleted' ORDER BY arrived DESC LIMIT 30
    ) UNION ALL SELECT * FROM (
      SELECT id,name,departed AS at,'leave' AS type,CAST((departed-arrived)/1000 AS INTEGER) AS seconds,reason
      FROM visits WHERE departed IS NOT NULL AND reason IS NOT 'deleted' ORDER BY departed DESC LIMIT 30
    ) ORDER BY at DESC, type DESC, id LIMIT 30`),
    all(DB,"SELECT last_success,last_error FROM sheet_sync WHERE id=1")
  ]);
  const configured = Boolean(env.SHEETS_WEBHOOK_URL && env.SHEETS_SECRET);
  const fallback = env.SHEETS_SYNC_MODE === "scheduled" ? "scheduled" : "unconfigured";
  const status = configured ? (sync[0]?.last_error ? "retry" : sync[0]?.last_success ? "synced" : "ready") : fallback;
  defer(syncSheets(env));
  return json({active,events,sheets:status,joinOrigin:env.PUBLIC_URL || url.origin});
}
