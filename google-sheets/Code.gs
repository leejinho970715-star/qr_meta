const TAB = '방문 기록';
const HEADERS = ['방문 ID', '닉네임', '입장 시각 (KST)', '퇴장 시각 (KST)', '체류 시간 (초)', '종료 사유', '동기화 버전'];
const CONFIG = {sheetId:'',secretDigest:'',campUrl:''};

function initializeCampSheet() {
  const props = PropertiesService.getScriptProperties();
  const spreadsheet = CONFIG.sheetId ? SpreadsheetApp.openById(CONFIG.sheetId) : SpreadsheetApp.getActiveSpreadsheet();
  if (!spreadsheet) throw new Error('Google Sheets에서 이 스크립트를 열고 실행해 주세요.');
  if (!CONFIG.secretDigest && !props.getProperty('SHEETS_SECRET')) throw new Error('스크립트 속성에 SHEETS_SECRET을 추가해 주세요.');
  const sheet = spreadsheet.getSheetByName(TAB) || spreadsheet.insertSheet(TAB);
  if (sheet.getLastRow() && sheet.getRange(1,1,1,HEADERS.length).getValues()[0].join('|') !== HEADERS.join('|')) {
    throw new Error('기존 방문 기록 탭의 헤더가 다릅니다. 빈 시트를 사용해 주세요.');
  }
  if (!sheet.getLastRow()) {
    sheet.getRange(1,1,1,HEADERS.length).setValues([HEADERS]).setBackground('#f2f2f2').setFontWeight('bold');
    sheet.setFrozenRows(1);
    sheet.setColumnWidths(1,HEADERS.length,158);
    sheet.setColumnWidth(1,260);
    sheet.setColumnWidths(3,2,190);
    sheet.hideColumns(7);
  }
  spreadsheet.setSpreadsheetTimeZone('Asia/Seoul');
  props.setProperty('SHEET_ID',spreadsheet.getId());
}

function matchesSecret_(candidate, stored) {
  if (typeof candidate !== 'string' || candidate.length > 256) return false;
  if (!CONFIG.secretDigest) return Boolean(stored) && stored === candidate;
  const digest = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256,candidate,Utilities.Charset.UTF_8)
    .map(byte => (byte & 255).toString(16).padStart(2,'0')).join('');
  let difference = 0;
  for (let i=0; i<digest.length; i++) difference |= digest.charCodeAt(i) ^ CONFIG.secretDigest.charCodeAt(i);
  return difference === 0 && digest.length === CONFIG.secretDigest.length;
}

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  const secret = props.getProperty('SHEETS_SECRET');
  let body;
  try { body = JSON.parse(e.postData.contents); }
  catch (_) { return reply_({ok:false}); }
  if (!body || !matchesSecret_(body.secret,secret) || !Array.isArray(body.visits) || body.visits.length > 30) {
    return reply_({ok:false});
  }
  const lock = LockService.getScriptLock();
  lock.waitLock(8000);
  try {
    const sheet = SpreadsheetApp.openById(CONFIG.sheetId || props.getProperty('SHEET_ID')).getSheetByName(TAB);
    const count = sheet.getLastRow() - 1;
    const ids = count ? sheet.getRange(2,1,count,1).getValues().flat() : [];
    const rows = new Map(ids.map((id,index) => [id,index+2]));
    const added = [];
    for (const v of body.visits) {
      const row = rows.get(v.id);
      if (row && Number(sheet.getRange(row,7).getValue()) >= v.revision) continue;
      if (v.reason === 'deleted') {
        if (row) sheet.getRange(row,1,1,HEADERS.length).clearContent();
        continue;
      }
      const done = v.departed !== null;
      const reason = {left:'버튼 퇴장',closed:'페이지 닫힘',timeout:'연결 끊김'};
      const values = [
        v.id, "'" + v.name, new Date(v.arrived), done ? new Date(v.departed) : '',
        done ? Math.floor((v.departed-v.arrived)/1000) : '',
        done ? reason[v.reason] : '접속 중', v.revision
      ];
      if (row) sheet.getRange(row,1,1,HEADERS.length).setValues([values]);
      else added.push(values);
    }
    if (added.length) {
      const start = sheet.getLastRow()+1;
      const additional = start+added.length-1-sheet.getMaxRows();
      if (additional > 0) sheet.insertRowsAfter(sheet.getMaxRows(),additional);
      sheet.getRange(start,1,added.length,HEADERS.length).setValues(added);
      sheet.getRange(start,3,added.length,2).setNumberFormat('yyyy-mm-dd hh:mm:ss');
    }
    SpreadsheetApp.flush();
    return reply_({ok:true});
  } finally {
    lock.releaseLock();
  }
}

function installCampSyncTrigger() {
  const props = PropertiesService.getScriptProperties();
  if (!/^https:\/\//.test(CONFIG.campUrl || props.getProperty('CAMP_URL') || '')) throw new Error('스크립트 속성에 공개 캠프 주소 CAMP_URL을 넣어 주세요.');
  if (!ScriptApp.getProjectTriggers().some(trigger => trigger.getHandlerFunction() === 'syncCamp')) {
    ScriptApp.newTrigger('syncCamp').timeBased().everyMinutes(1).create();
  }
}

function syncCamp() {
  const props = PropertiesService.getScriptProperties();
  const url = (CONFIG.campUrl || props.getProperty('CAMP_URL')).replace(/\/+$/, '')+'/api/state';
  const result = UrlFetchApp.fetch(url,{muteHttpExceptions:true});
  if (result.getResponseCode() !== 200 || !Array.isArray(JSON.parse(result.getContentText()).active)) {
    throw new Error('캠프 서버가 동기화 요청을 확인하지 못했습니다.');
  }
}

function reply_(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}
