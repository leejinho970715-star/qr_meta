import {all,json,readPayload} from "./api.js";

const cookieName = "__Host-unloop_attendance";
const sessionSeconds = 8 * 60 * 60;
const attemptWindowMs = 5 * 60 * 1000;
const attemptLimit = 30;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2,"0")).join("");

export function attendanceConfigured(env) {
  return Boolean(env.ATTENDANCE_PASSWORD && env.ATTENDANCE_SESSION_KEY?.length >= 32);
}

function sessionKey(env) {
  return crypto.subtle.importKey("raw",encoder.encode(env.ATTENDANCE_SESSION_KEY),{name:"HMAC",hash:"SHA-256"},false,["sign","verify"]);
}

function sessionCookie(value,seconds) {
  return cookieName+"="+value+"; Path=/; Max-Age="+seconds+"; Secure; HttpOnly; SameSite=Strict";
}

export async function hasAttendanceSession(request,env) {
  const cookie = request.headers.get("cookie")?.split(";").map(part=>part.trim()).find(part=>part.startsWith(cookieName+"="));
  const match = /^(\d{10,12})\.([0-9a-f]{64})$/.exec(cookie?.slice(cookieName.length+1) ?? "");
  if (!match || Number(match[1]) <= Math.floor(Date.now()/1000)) return false;
  const signature = Uint8Array.from(match[2].match(/../g),byte=>parseInt(byte,16));
  return crypto.subtle.verify("HMAC",await sessionKey(env),signature,encoder.encode("session:"+match[1]+":"+env.ATTENDANCE_PASSWORD));
}

export async function attendanceSession(request,env) {
  if (request.method !== "POST") return json({message:"지원하지 않는 요청입니다."},405);
  const url = new URL(request.url);
  if (request.headers.get("origin") !== url.origin) return json({message:"출결 관리 화면에서 다시 시도해 주세요."},403);
  if (url.pathname === "/api/attendance/logout") {
    const response = json({signedIn:false});
    response.headers.set("Set-Cookie",sessionCookie("",0));
    return response;
  }

  const body = await readPayload(request);
  if (typeof body?.password !== "string" || !body.password) return json({message:"비밀번호를 입력해 주세요."},400);
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS attendance_login_limit (
    id INTEGER PRIMARY KEY CHECK(id = 1), window INTEGER NOT NULL, attempts INTEGER NOT NULL
  )`).bind().run();
  const window = Math.floor(Date.now()/attemptWindowMs);
  const [limit] = await all(env.DB,`INSERT INTO attendance_login_limit (id,window,attempts) VALUES (1,?,1)
    ON CONFLICT(id) DO UPDATE SET window=excluded.window,
    attempts=CASE WHEN attendance_login_limit.window=excluded.window THEN attendance_login_limit.attempts+1 ELSE 1 END
    WHERE attendance_login_limit.window<>excluded.window OR attendance_login_limit.attempts<?
    RETURNING attempts`,window,attemptLimit);
  if (!limit) {
    const response = json({message:"비밀번호 입력 시도가 너무 많습니다. 잠시 뒤 다시 시도해 주세요."},429);
    response.headers.set("Retry-After",String(Math.ceil(((window+1)*attemptWindowMs-Date.now())/1000)));
    return response;
  }

  const key = await sessionKey(env);
  const proof = await crypto.subtle.sign("HMAC",key,encoder.encode("password:"+env.ATTENDANCE_PASSWORD));
  if (!await crypto.subtle.verify("HMAC",key,proof,encoder.encode("password:"+body.password))) {
    return json({message:"비밀번호가 올바르지 않습니다."},401);
  }
  const expires = Math.floor(Date.now()/1000)+sessionSeconds;
  const signature = await crypto.subtle.sign("HMAC",key,encoder.encode("session:"+expires+":"+env.ATTENDANCE_PASSWORD));
  const response = json({signedIn:true});
  response.headers.set("Set-Cookie",sessionCookie(expires+"."+hex(signature),sessionSeconds));
  return response;
}
