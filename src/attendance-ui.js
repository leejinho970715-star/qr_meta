const byId = id => document.getElementById(id);
const all = byId("selectAll");
const remove = byId("remove");
const status = byId("attendanceStatus");
const rows = byId("visitRows");
const previous = byId("previous");
const next = byId("next");
const confirmRemoval = byId("removeDialog");
const login = byId("attendanceLogin");
const password = byId("attendancePassword");
const loginButton = byId("attendanceLoginButton");
const loginStatus = byId("attendanceLoginStatus");
const logout = byId("attendanceLogout");
const authenticatedSections = ["attendanceLinks","attendanceTitle","attendanceInstructions","attendanceRecords"].map(byId);
const date = new Intl.DateTimeFormat("ko-KR",{timeZone:"Asia/Seoul",dateStyle:"short",timeStyle:"medium"});
const cursors = [null];
let pageIndex = 0;
let nextCursor = null;
let busy = false;

function checkboxes() {
  return [...rows.querySelectorAll("input[type=checkbox]")];
}

function selection() {
  const inputs = checkboxes();
  const checked = inputs.filter(input=>input.checked);
  all.checked = Boolean(inputs.length) && checked.length === inputs.length;
  all.indeterminate = checked.length > 0 && !all.checked;
  all.disabled = busy || inputs.length === 0;
  remove.disabled = busy || checked.length === 0;
  previous.disabled = busy || pageIndex === 0;
  next.disabled = busy || !nextCursor;
  return checked.map(input=>input.value);
}

async function request(path,options) {
  const response = await fetch("/api/attendance/"+path,{cache:"no-store",...options});
  if (!response.headers.get("content-type")?.includes("application/json")) throw new Error("운영자 페이지를 새로고침해 주세요.");
  const result = await response.json();
  if (!response.ok) {
    if (response.status === 401 && path !== "login") showLogin();
    throw Object.assign(new Error(result.message),{status:response.status});
  }
  return result;
}

function showLogin() {
  authenticatedSections.forEach(section=>{section.hidden = true;});
  rows.replaceChildren();
  cursors.splice(1);
  pageIndex = 0;
  nextCursor = null;
  login.hidden = false;
  password.focus();
}

function showRecords() {
  login.hidden = true;
  authenticatedSections.forEach(section=>{section.hidden = false;});
}

function post(path,body) {
  return request(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
}

function rowFor(visit) {
  const row = document.createElement("tr");
  const box = document.createElement("input");
  box.type = "checkbox";
  box.value = visit.id;
  box.setAttribute("aria-label",visit.name+" 방문 선택");
  row.insertCell().append(box);
  const departed = visit.departed === null ? "접속 중" : date.format(visit.departed);
  for (const value of [visit.name,date.format(visit.arrived),departed,visit.seconds === null ? "—" : visit.seconds+"초"]) {
    row.insertCell().textContent = value;
  }
  return row;
}

async function load(index,message) {
  busy = true;
  selection();
  status.textContent = "방문 기록을 불러오는 중입니다.";
  try {
    const params = cursors[index] ? "?"+new URLSearchParams(cursors[index]) : "";
    const result = await request("visits"+params);
    pageIndex = index;
    nextCursor = result.next;
    rows.replaceChildren(...result.visits.map(rowFor));
    status.textContent = message || (result.visits.length ? "이 페이지에 "+result.visits.length+"건 표시됨" : "방문 기록이 없습니다.");
    showRecords();
  } catch (error) {
    status.textContent = error.message;
    if (byId("attendanceRecords").hidden) {
      showLogin();
      loginStatus.textContent = error.status === 401 && !byId("attendanceOpening").hidden ? "" : error.message;
    }
  } finally {
    byId("attendanceOpening").hidden = true;
    busy = false;
    selection();
  }
}

rows.addEventListener("change",selection);
all.addEventListener("change",() => {
  for (const input of checkboxes()) input.checked = all.checked;
  selection();
});
previous.addEventListener("click",() => load(pageIndex-1));
next.addEventListener("click",() => {
  cursors[pageIndex+1] = nextCursor;
  load(pageIndex+1);
});
remove.addEventListener("click",() => {
  byId("removeDetails").textContent = selection().length+"건을 삭제합니다. 선택한 방문은 전시 기록에서 사라집니다.";
  confirmRemoval.returnValue = "";
  confirmRemoval.showModal();
});
confirmRemoval.addEventListener("close",async () => {
  if (confirmRemoval.returnValue !== "remove" || busy) return;
  const ids = selection();
  busy = true;
  selection();
  try {
    const {removed} = await request("remove",{
      method:"POST",
      headers:{"Content-Type":"application/json"},
      body:JSON.stringify({ids})
    });
    cursors.splice(1);
    await load(0,removed+"건을 삭제했습니다.");
  } catch (error) {
    status.textContent = error.message;
    busy = false;
    selection();
  }
});
login.addEventListener("submit",async event => {
  event.preventDefault();
  loginButton.disabled = true;
  loginStatus.textContent = "";
  try {
    await post("login",{password:password.value});
    password.value = "";
    await load(0);
  } catch (error) {
    loginStatus.textContent = error.message;
    password.select();
  } finally {
    loginButton.disabled = false;
  }
});
logout.addEventListener("click",async () => {
  logout.disabled = true;
  try {
    await post("logout",{});
    loginStatus.textContent = "";
    showLogin();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    logout.disabled = false;
  }
});
load(0);
