/**
 * ST&T (Sustainable Trade & Trace) 상담신청 접수 백엔드 - Google Apps Script
 *
 * 역할: 홈페이지 상담 폼 → Google Sheets 저장 → 대표 알림 메일 + 신청자 접수 확인 메일
 * 화면(홈페이지)은 GitHub Pages에서 제공합니다.
 *
 * 최초 1회: 편집기에서 setup() 실행 → 권한 승인 → 시트 자동 생성
 * 배포: 배포 → 새 배포 → 웹 앱 (실행: 나 / 액세스: 모든 사용자) → URL을 _src/site.json 의 apps_script_url 에 입력
 */

/* ===================== 설정 (여기만 바꾸면 사이트 전체에 반영) ===================== */
const CONFIG = {
  // 비워두면 setup() 실행 시 새 스프레드시트를 만들고 ID를 스크립트 속성에 저장합니다.
  SPREADSHEET_ID: '',
  SHEET_NAME: '상담신청',

  // 신규 상담 알림을 받을 주소 (쉼표로 여러 개 가능)
  NOTIFY_EMAIL: 'contact@stnt.co.kr',
  // 신청자에게 접수 확인 메일 발송 여부
  SEND_AUTO_REPLY: true,

  // 메일에 표기되는 회사 정보 (확정 전 자리표시자)
  COMPANY: {
    name: 'ST&T 주식회사',
    nameEn: 'Sustainable Trade & Trace',
    bizNo: '000-00-00000',
    tel: '02-0000-0000',
    email: 'contact@stnt.co.kr',
    kakao: 'https://pf.kakao.com/',      // 카카오톡 채널 채팅 URL
    hours: '평일 09:00 - 18:00 (점심 12:00 - 13:00)',
    retention: '상담 종료 후 1년'
  }
};

const HEADERS = [
  '접수번호', '접수일시', '진행상태', '담당 컨설턴트',
  '회사명', '담당자명', '직책', '연락처', '이메일', '관심서비스',
  '사업자등록번호', '업종', '직원 수', '연매출', '수출입 현황', '보유 인증',
  '희망 일정', '연락 희망 시간', '문의 내용', '자가진단 결과', '유입 페이지', '개인정보 동의', '메모'
];
const STATUS_OPTIONS = ['신규', '연락완료', '상담중', '계약', '보류', '종료'];

/* ===================== 웹앱 진입점 ===================== */
/** 상태 확인용. 홈페이지 화면은 GitHub Pages가 제공하고, 이 스크립트는 상담 접수만 담당합니다. */
function doGet() {
  return ContentService.createTextOutput(JSON.stringify({ ok: true, service: 'ST&T inquiry API' }))
    .setMimeType(ContentService.MimeType.JSON);
}

/**
 * 홈페이지(GitHub Pages) 상담 폼이 fetch로 전송하는 엔드포인트.
 * Content-Type: text/plain 으로 JSON 문자열을 보내므로 CORS 사전요청 없이 동작합니다.
 */
function doPost(e) {
  let result;
  try {
    const data = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    result = submitInquiry(data);
  } catch (err) {
    result = { ok: false, message: '요청을 처리하지 못했습니다.' };
  }
  return ContentService.createTextOutput(JSON.stringify(result))
    .setMimeType(ContentService.MimeType.JSON);
}

/* ===================== 상담신청 처리 ===================== */
function submitInquiry(form) {
  form = form || {};

  // 1) 스팸 방지: 숨김 필드에 값이 있으면 봇으로 간주하고 조용히 성공 처리
  if (form.website) return { ok: true, ticket: 'OK' };

  // 2) 서버 측 검증
  const v = validate_(form);
  if (v) return { ok: false, message: v };

  // 3) 같은 이메일 1분 내 재제출 차단
  const cache = CacheService.getScriptCache();
  const key = 'sub_' + Utilities.base64EncodeWebSafe(String(form.email).toLowerCase()).slice(0, 200);
  if (cache.get(key)) return { ok: false, message: '방금 접수된 신청이 있습니다. 잠시 후 다시 시도해 주세요.' };

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, message: '접속이 많습니다. 잠시 후 다시 시도해 주세요.' };

  let ticket, row;
  try {
    const sheet = getSheet_();
    const now = new Date();
    ticket = 'STT-' + Utilities.formatDate(now, 'Asia/Seoul', 'yyMMdd') + '-' +
      ('000' + (sheet.getLastRow())).slice(-3);

    row = [
      ticket,
      Utilities.formatDate(now, 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss'),
      '신규', '',
      form.company, form.name, form.position, form.phone, form.email, list_(form.services),
      form.bizNo, form.industry, form.employees, form.revenue, form.trade, list_(form.certs),
      form.timeline, form.contactTime, form.message, form.diagnosis, form.source,
      form.agree ? '동의' : '', ''
    ].map(safeCell_);

    sheet.appendRow(row);
    cache.put(key, '1', 60);
  } finally {
    lock.releaseLock();
  }

  // 4) 메일 발송 (실패해도 접수는 유지)
  try { notifyAdmin_(ticket, row); } catch (err) { console.error('admin mail', err); }
  if (CONFIG.SEND_AUTO_REPLY) {
    try { replyApplicant_(ticket, form); } catch (err) { console.error('reply mail', err); }
  }

  return { ok: true, ticket: ticket };
}

function validate_(f) {
  const req = { company: '회사명', name: '담당자명', phone: '연락처', email: '이메일' };
  for (const k in req) {
    if (!f[k] || !String(f[k]).trim()) return req[k] + '을(를) 입력해 주세요.';
    if (String(f[k]).length > 200) return req[k] + '이(가) 너무 깁니다.';
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email)) return '이메일 형식을 확인해 주세요.';
  if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(String(f.phone).replace(/\s/g, ''))) return '연락처 형식을 확인해 주세요.';
  if (!f.services || (Array.isArray(f.services) && !f.services.length)) return '관심서비스를 하나 이상 선택해 주세요.';
  if (f.bizNo && !isValidBizNo_(f.bizNo)) return '사업자등록번호를 확인해 주세요.';
  if (f.message && String(f.message).length > 3000) return '문의 내용은 3,000자 이내로 입력해 주세요.';
  if (!f.agree) return '개인정보 수집·이용에 동의해 주세요.';
  return '';
}

/** 사업자등록번호 체크섬 검증 (국세청 규칙) */
function isValidBizNo_(no) {
  const d = String(no).replace(/\D/g, '');
  if (d.length !== 10) return false;
  const w = [1, 3, 7, 1, 3, 7, 1, 3, 5];
  let sum = 0;
  for (let i = 0; i < 9; i++) sum += Number(d[i]) * w[i];
  sum += Math.floor((Number(d[8]) * 5) / 10);
  return (10 - (sum % 10)) % 10 === Number(d[9]);
}

function list_(v) { return Array.isArray(v) ? v.join(', ') : (v || ''); }

/** 수식 주입 방지 + 길이 제한 */
function safeCell_(v) {
  let s = v == null ? '' : String(v).slice(0, 5000);
  if (/^[=+\-@]/.test(s)) s = "'" + s;
  return s;
}

/* ===================== 시트 ===================== */
function getSheet_() {
  const props = PropertiesService.getScriptProperties();
  const id = CONFIG.SPREADSHEET_ID || props.getProperty('SPREADSHEET_ID');
  let ss;
  if (id) {
    ss = SpreadsheetApp.openById(id);
  } else {
    ss = SpreadsheetApp.create('ST&T 홈페이지 상담신청 DB');
    props.setProperty('SPREADSHEET_ID', ss.getId());
  }
  let sh = ss.getSheetByName(CONFIG.SHEET_NAME);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.SHEET_NAME);
    const first = ss.getSheets()[0];
    if (first.getName() !== CONFIG.SHEET_NAME && first.getLastRow() === 0) ss.deleteSheet(first);
  }
  if (sh.getLastRow() === 0) {
    sh.appendRow(HEADERS);
    sh.getRange(1, 1, 1, HEADERS.length)
      .setFontWeight('bold').setBackground('#141421').setFontColor('#FFD710');
    sh.setFrozenRows(1);
    sh.setColumnWidth(5, 160); sh.setColumnWidth(10, 220); sh.setColumnWidth(19, 320);
    const rule = SpreadsheetApp.newDataValidation().requireValueInList(STATUS_OPTIONS, true).build();
    sh.getRange(2, 3, 2000, 1).setDataValidation(rule);
  }
  return sh;
}

/** 최초 1회 수동 실행: 권한 승인 + 시트 생성 + 시트 주소 로그 출력 */
function setup() {
  const sh = getSheet_();
  console.log('상담신청 시트: ' + sh.getParent().getUrl());
  MailApp.getRemainingDailyQuota(); // 메일 권한 요청용
}

/* ===================== 메일 ===================== */
function notifyAdmin_(ticket, row) {
  const rows = HEADERS.map((h, i) => row[i] ?
    '<tr><th style="text-align:left;padding:6px 12px;background:#f4f5f8;border:1px solid #e3e5ec;white-space:nowrap">' + esc_(h) +
    '</th><td style="padding:6px 12px;border:1px solid #e3e5ec">' + esc_(row[i]).replace(/\n/g, '<br>') + '</td></tr>' : '').join('');
  const sheetUrl = getSheet_().getParent().getUrl();
  MailApp.sendEmail({
    to: CONFIG.NOTIFY_EMAIL,
    subject: '[ST&T 상담신청] ' + row[4] + ' / ' + row[9] + ' (' + ticket + ')',
    replyTo: row[8],
    htmlBody:
      '<div style="font-family:sans-serif;font-size:14px;color:#141421">' +
      '<h2 style="margin:0 0 12px">새 상담신청이 접수되었습니다</h2>' +
      '<table style="border-collapse:collapse">' + rows + '</table>' +
      '<p style="margin-top:16px"><a href="' + sheetUrl + '">상담신청 시트 열기</a></p></div>'
  });
}

function replyApplicant_(ticket, f) {
  const C = CONFIG.COMPANY;
  MailApp.sendEmail({
    to: f.email,
    name: 'ST&T',
    replyTo: C.email,
    subject: '[ST&T] 상담신청이 접수되었습니다 (' + ticket + ')',
    htmlBody:
      '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421">' +
      '<p>' + esc_(f.name) + '님, 안녕하세요. ST&amp;T입니다.</p>' +
      '<p><b>' + esc_(f.company) + '</b>의 상담신청(' + ticket + ')이 정상 접수되었습니다.<br>' +
      '담당 컨설턴트가 영업일 기준 1일 이내에 연락드리겠습니다.</p>' +
      '<p>관심서비스: ' + esc_(list_(f.services)) + '</p>' +
      '<p style="color:#666">급한 문의는 ' + C.tel + ' (' + C.hours + ')로 연락 주세요.</p>' +
      '<p>ST&amp;T 주식회사 | Sustainable Trade &amp; Trace</p></div>'
  });
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
