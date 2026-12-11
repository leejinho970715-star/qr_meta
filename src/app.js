import QRCode from "qrcode";
import {mountWorld} from "./world.js";

const byId = id => document.getElementById(id);
const apiOrigin = document.querySelector('meta[name="unloop-api-origin"]').content || location.origin;
const entryUrl = document.querySelector('meta[name="unloop-entry-url"]').content;
const apiUrl = action => new URL("/api/"+action,apiOrigin);
const connection = byId("connection");
const dialog = byId("joinDialog");
const qrDialog = byId("qrDialog");
const form = byId("joinForm");
const nickname = byId("nickname");
const submit = byId("joinSubmit");
const leave = byId("leaveButton");
const join = byId("joinButton");
const demoToggle = byId("demoToggle");
const storageKey = "dalbit-visit";
const demoStorageKey = "unloop-demo-avatars";
const clock = new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",hourCycle:"h23",hour:"2-digit",minute:"2-digit",second:"2-digit"});
const fullDate = new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"medium",timeStyle:"medium"});
let member = null;
try { member = JSON.parse(sessionStorage.getItem(storageKey)); } catch {}
let showDemo = false;
try { showDemo = localStorage.getItem(demoStorageKey) === "1"; } catch {}
let joinToken = null;
let link = "";
let last = null;
let toastTimer;
let networkBusy = false;
let world;

try {
  world = mountWorld(byId("world"));
  byId("stagePreview").hidden = false;
  renderVisitors();
} catch (error) {
  console.warn("3D 화면을 초기화하지 못했습니다.",error);
  byId("worldError").hidden = false;
  document.querySelector(".camera").hidden = true;
  byId("stageHelp").hidden = true;
}

function renderVisitors(active = last?.active) {
  if (!world) return;
  const preview = showDemo && active?.length === 0;
  world.setVisitors(active ?? [],member?.id,preview);
  demoToggle.textContent = showDemo ? "기본 캐릭터 숨기기" : "기본 캐릭터 표시";
  byId("demoNote").hidden = !preview;
}

function setMember(value) {
  member = value;
  try {
    if (value) sessionStorage.setItem(storageKey,JSON.stringify(value));
    else sessionStorage.removeItem(storageKey);
  } catch {}
  join.hidden = Boolean(value);
  leave.hidden = !value;
  renderVisitors();
}
setMember(member);

function toast(message) {
  const element = byId("toast");
  element.textContent = message;
  element.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { element.hidden = true; },3400);
}

function openJoin() {
  if (member || dialog.open) return;
  byId("joinError").hidden = true;
  dialog.showModal();
  nickname.focus();
}

function openQr() {
  if (!member && !qrDialog.open) qrDialog.showModal();
}

async function request(action, data) {
  const response = await fetch(apiUrl(action),{
    ...(data ? {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)} : {}),
    cache:"no-store",
    signal:AbortSignal.timeout(8000)
  });
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("전시 서버에 연결할 수 없어요.");
  const result = await response.json();
  if (!response.ok) throw Object.assign(new Error(result.message),{status:response.status,expired:result.expired});
  return result;
}

function timeSpent(seconds) {
  const hours = Math.floor(seconds/3600);
  const minutes = Math.floor(seconds/60)%60;
  const parts = [];
  if (hours) parts.push(hours+"시간");
  if (minutes) parts.push(minutes+"분");
  parts.push(seconds%60+"초");
  return parts.join(" ");
}

function eventRow(event) {
  const closing = event.type === "leave";
  const row = document.createElement("div");
  row.className = "event " + event.type;
  const icon = document.createElement("span");
  icon.className = "event-icon";
  icon.setAttribute("aria-hidden","true");
  icon.textContent = closing ? "−" : "+";
  const body = document.createElement("div");
  const name = document.createElement("span");
  name.className = "event-name";
  name.textContent = event.name;
  const meta = document.createElement("span");
  meta.className = "event-meta";
  meta.textContent = closing ? (event.reason === "timeout" ? "연결 끊김" : "퇴장")+" · "+timeSpent(event.seconds) : "입장";
  const time = document.createElement("time");
  time.dateTime = new Date(event.at).toISOString();
  time.title = fullDate.format(event.at)+" KST";
  time.textContent = clock.format(event.at);
  body.append(name,meta);
  row.append(icon,body,time);
  return row;
}

function renderEntry(base) {
  const destination = new URL(base);
  destination.searchParams.set("join","1");
  if (destination.href === link) return;
  link = destination.href;
  const directLink = byId("entryLink");
  directLink.href = link;
  directLink.hidden = false;
  const colors = {dark:"#191827",light:"#fff7e9"};
  for (const [id,width] of [["qr",132],["entryQr",224]]) {
    QRCode.toCanvas(byId(id),link,{width,margin:4,errorCorrectionLevel:"M",color:colors})
      .catch(() => toast("QR 코드를 만들 수 없어요. 입장 링크를 사용해 주세요."));
  }
}

function render(data) {
  if (JSON.stringify(last?.active) !== JSON.stringify(data.active)) {
    renderVisitors(data.active);
    byId("stageCount").textContent = data.active.length;
  }
  if (JSON.stringify(last?.events) !== JSON.stringify(data.events)) {
    byId("activity").replaceChildren(...data.events.map(eventRow));
    byId("emptyActivity").hidden = data.events.length > 0;
  }
  byId("sheetsStatus").textContent = {
    unconfigured:"Google Sheets 미연결",
    scheduled:"Google Sheets 약 5분마다 갱신",
    ready:"Google Sheets 첫 동기화 대기 중",
    synced:"Google Sheets 동기화됨",
    retry:"Google Sheets 재시도 중"
  }[data.sheets];
  renderEntry(entryUrl || data.joinOrigin);
  last = data;
}

async function refresh() {
  if (networkBusy) return;
  networkBusy = true;
  try {
    const data = await request("state");
    render(data);
    connection.dataset.state = "online";
    connection.lastElementChild.textContent = "실시간 연결";
  } catch {
    connection.dataset.state = "offline";
    connection.lastElementChild.textContent = "재연결 중";
  } finally {
    networkBusy = false;
  }
}

async function heartbeat() {
  const current = member;
  if (!current) return;
  try { await request("pulse",{token:current.token}); }
  catch (error) {
    if (error.status === 410 && member === current) {
      setMember(null);
      toast("연결이 끊겨 방문이 종료됐어요. 다시 입장할 수 있어요.");
      refresh();
    }
  }
}

join.addEventListener("click",openQr);
demoToggle.addEventListener("click",() => {
  showDemo = !showDemo;
  try { localStorage.setItem(demoStorageKey,showDemo ? "1" : "0"); } catch {}
  renderVisitors();
});
byId("closeQrDialog").addEventListener("click",() => qrDialog.close());
byId("closeDialog").addEventListener("click",() => { if (!submit.disabled) dialog.close(); });
dialog.addEventListener("cancel",event => { if (submit.disabled) event.preventDefault(); });
form.addEventListener("submit",async event => {
  event.preventDefault();
  if (submit.disabled) return;
  submit.disabled = true;
  const errorBox = byId("joinError");
  errorBox.hidden = true;
  try {
    joinToken ??= Array.from(crypto.getRandomValues(new Uint8Array(32)),byte => byte.toString(16).padStart(2,"0")).join("");
    const visitor = await request("join",{name:nickname.value,token:joinToken});
    setMember({...visitor,token:joinToken});
    joinToken = null;
    dialog.close();
    toast(visitor.name+"님, UNLOOP에 오신 것을 환영해요!");
    refresh();
  } catch (error) {
    if (error.expired) joinToken = null;
    errorBox.textContent = error.status ? error.message : "연결이 불안정해요. 잠시 후 다시 시도해 주세요.";
    errorBox.hidden = false;
  } finally {
    submit.disabled = false;
  }
});

leave.addEventListener("click",async () => {
  if (!member || leave.disabled) return;
  leave.disabled = true;
  try {
    await request("leave",{token:member.token});
    setMember(null);
    toast("전시 공간에서 퇴장했어요.");
    refresh();
  } catch {
    toast("퇴장을 확인할 수 없어요. 다시 시도해 주세요.");
  } finally {
    leave.disabled = false;
  }
});

addEventListener("pagehide",() => {
  if (!member) return;
  const data = JSON.stringify({token:member.token,reason:"closed"});
  if (!navigator.sendBeacon?.(apiUrl("leave"),data)) {
    fetch(apiUrl("leave"),{method:"POST",body:data,keepalive:true}).catch(() => {});
  }
  setMember(null);
});
addEventListener("pageshow",event => { if (event.persisted) refresh(); });
document.addEventListener("visibilitychange",() => {
  if (!document.hidden) { heartbeat(); refresh(); }
});

byId("copyButton").addEventListener("click",async () => {
  if (!link) return toast("전시 서버에 연결한 뒤 다시 시도해 주세요.");
  try {
    if (navigator.clipboard) await navigator.clipboard.writeText(link);
    else {
      const field = document.createElement("textarea");
      field.value = link;
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.append(field);
      field.select();
      const copied = document.execCommand("copy");
      field.remove();
      if (!copied) throw new Error("Copy unavailable");
    }
    toast("입장 링크를 복사했어요.");
  } catch { prompt("입장 링크를 복사하세요.",link); }
});
for (const control of document.querySelectorAll("[data-camera]")) {
  control.addEventListener("click",() => world?.cameraAction(control.dataset.camera));
}

if (entryUrl) renderEntry(entryUrl);
refresh();
heartbeat();
setInterval(refresh,2200);
setInterval(heartbeat,12000);
if (new URLSearchParams(location.search).get("join") === "1") openJoin();
else if (location.protocol === "https:") openQr();
