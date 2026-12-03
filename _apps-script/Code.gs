/**
 * ST&T (Sustainable Trade & Trace) 상담신청 접수 백엔드 - Google Apps Script
 *
 * 역할: 홈페이지 상담 폼 → Google Sheets 저장 → 대표 알림 메일 + 신청자 접수 확인 메일
 * 화면(홈페이지)은 GitHub Pages에서 제공합니다.
 *
 * 최초 1회: 편집기에서 setup() 실행 → 권한 승인 → 시트 자동 생성
 * 배포: 배포 → 새 배포 → 웹 앱 (실행: 나 / 액세스: 모든 사용자) → URL을 _src/site.json 의 apps_script_url 에 입력
 *
 * 알림 메일 주소·카카오 키는 공개 저장소에 올리지 않도록 "스크립트 속성"에 넣습니다.
 *   프로젝트 설정(톱니바퀴) → 스크립트 속성
 *   NOTIFY_EMAIL         알림 받을 메일 (쉼표로 여러 개)
 *   WEBAPP_URL           배포한 웹 앱 URL (…/exec)
 *   KAKAO_REST_KEY       카카오 REST API 키 (카톡 알림을 쓸 때만)
 *   KAKAO_CLIENT_SECRET  카카오 클라이언트 시크릿 (콘솔에서 사용 중일 때만)
 *   REPLY_TO             신청자 확인 메일의 회신 주소 (회사 메일 개설 후)
 *   SEND_FROM            신청자 확인 메일의 보내는 주소 (예: contact@stnt.co.kr).
 *                        Gmail 설정 → 계정 → "다른 주소에서 메일 보내기"에 먼저 등록되어 있어야 합니다.
 * 카카오 연결: 편집기에서 kakaoLoginLink() 실행 → 로그에 나온 주소를 열어 카카오 로그인·동의
 *   → "카카오톡 알림 연결 완료" 화면과 테스트 메시지가 오면 끝
 */

/* ===================== 설정 (여기만 바꾸면 사이트 전체에 반영) ===================== */
const CONFIG = {
  // 비워두면 setup() 실행 시 새 스프레드시트를 만들고 ID를 스크립트 속성에 저장합니다.
  SPREADSHEET_ID: '',
  SHEET_NAME: '상담신청',

  // 신규 상담 알림을 받을 주소. 스크립트 속성 NOTIFY_EMAIL 이 있으면 그 값을 씁니다.
  NOTIFY_EMAIL: '',
  // 신청자에게 접수 확인 메일 발송 여부
  SEND_AUTO_REPLY: true,

  // 메일에 표기되는 회사 정보 (확정 전 자리표시자)
  COMPANY: {
    name: 'ST&T 주식회사',
    nameEn: 'Sustainable Trade & Trace',
    bizNo: '809-81-03081',
    tel: '02-542-5444',
    email: 'contact@stnt.co.kr',
    kakao: 'https://pf.kakao.com/_RkxceX/chat', // 카카오톡 채널 채팅 URL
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
function doGet(e) {
  const p = (e && e.parameter) || {};
  if (p.code || p.error) return kakaoCallback_(p);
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
  try { kakaoNotify_(ticket, row); } catch (err) { console.error('kakao', err); }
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
  console.log('Gmail 보내는 주소: ' + GmailApp.getAliases().join(', ')); // 회사 주소 발신 권한 요청용
  UrlFetchApp.getRequest('https://kapi.kakao.com'); // 외부 요청 권한 요청용
  // 카카오 연결이 끊기지 않도록 매주 한 번 토큰을 갱신하는 트리거
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'kakaoKeepAlive')) {
    ScriptApp.newTrigger('kakaoKeepAlive').timeBased().everyWeeks(1).create();
  }
  console.log('알림 메일: ' + (notifyEmail_() || '(스크립트 속성 NOTIFY_EMAIL 을 넣어 주세요)'));
}

function prop_(k) { return PropertiesService.getScriptProperties().getProperty(k) || ''; }
function notifyEmail_() { return prop_('NOTIFY_EMAIL') || CONFIG.NOTIFY_EMAIL; }

/* ===================== 메일 ===================== */
function notifyAdmin_(ticket, row) {
  const rows = HEADERS.map((h, i) => row[i] ?
    '<tr><th style="text-align:left;padding:6px 12px;background:#f4f5f8;border:1px solid #e3e5ec;white-space:nowrap">' + esc_(h) +
    '</th><td style="padding:6px 12px;border:1px solid #e3e5ec">' + esc_(row[i]).replace(/\n/g, '<br>') + '</td></tr>' : '').join('');
  const sheetUrl = getSheet_().getParent().getUrl();
  const to = notifyEmail_();
  if (!to) return;
  MailApp.sendEmail({
    to: to,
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
  const opt = {
    to: f.email,
    name: 'ST&T',
    subject: '[ST&T] 상담신청이 접수되었습니다 (' + ticket + ')',
    htmlBody:
      '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421">' +
      '<p>' + esc_(f.name) + '님, 안녕하세요. ST&amp;T입니다.</p>' +
      '<p><b>' + esc_(f.company) + '</b>의 상담신청(' + ticket + ')이 정상 접수되었습니다.<br>' +
      '담당 컨설턴트가 영업일 기준 1일 이내에 연락드리겠습니다.</p>' +
      '<p>관심서비스: ' + esc_(list_(f.services)) + '</p>' +
      '<p style="color:#666">급한 문의는 ' + C.tel + ' (' + C.hours + ')로 연락 주세요.</p>' +
      '<p>ST&amp;T 주식회사 | Sustainable Trade &amp; Trace</p></div>'
  };
  // 회신 주소: 스크립트 속성 REPLY_TO, 없으면 SEND_FROM. 둘 다 없으면 이 스크립트 계정 주소로 회신됩니다.
  const replyTo = prop_('REPLY_TO') || prop_('SEND_FROM');
  if (replyTo) opt.replyTo = replyTo;
  sendAsCompany_(opt);
}

/** SEND_FROM 이 Gmail "다른 주소에서 메일 보내기"로 등록돼 있으면 그 주소로, 아니면 기본 계정으로 보냅니다. */
function sendAsCompany_(opt) {
  const from = prop_('SEND_FROM');
  if (from) {
    try {
      if (GmailApp.getAliases().indexOf(from) >= 0) {
        GmailApp.sendEmail(opt.to, opt.subject, '', { htmlBody: opt.htmlBody, name: opt.name, replyTo: opt.replyTo, from: from });
        return;
      }
      console.error('SEND_FROM 이 Gmail 보내는 주소로 등록되지 않았습니다: ' + from);
    } catch (err) { console.error('gmail send', err); }
  }
  MailApp.sendEmail(opt);
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* ===================== 카카오톡 알림 (나에게 보내기, 무료) ===================== */
const KAKAO_AUTH = 'https://kauth.kakao.com/oauth';

/** 편집기에서 실행: 카카오 로그인 주소를 로그에 출력합니다. 이 주소를 열어 로그인·동의하면 연결됩니다. */
function kakaoLoginLink() {
  const key = prop_('KAKAO_REST_KEY'), url = prop_('WEBAPP_URL');
  if (!key || !url) throw new Error('스크립트 속성에 KAKAO_REST_KEY 와 WEBAPP_URL 을 먼저 넣어 주세요.');
  const state = Utilities.getUuid();
  PropertiesService.getScriptProperties().setProperty('KAKAO_STATE', state);
  const link = KAKAO_AUTH + '/authorize?response_type=code&scope=talk_message' +
    '&client_id=' + encodeURIComponent(key) + '&redirect_uri=' + encodeURIComponent(url) + '&state=' + state;
  console.log('아래 주소를 브라우저에서 여세요:\n' + link);
  return link;
}

/** 카카오 로그인 후 돌아오는 요청 처리 (state 값이 맞을 때만 토큰 저장) */
function kakaoCallback_(p) {
  const props = PropertiesService.getScriptProperties();
  const ok = (msg) => HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width"><p style="font:16px sans-serif;padding:24px">' + esc_(msg) + '</p>');
  const state = props.getProperty('KAKAO_STATE');
  if (!state || p.state !== state) return ok('연결 요청이 유효하지 않습니다. 편집기에서 kakaoLoginLink()를 다시 실행해 주세요.');
  props.deleteProperty('KAKAO_STATE');
  if (p.error) return ok('카카오 동의가 취소되었습니다: ' + p.error);
  const t = kakaoToken_({ grant_type: 'authorization_code', code: p.code, redirect_uri: prop_('WEBAPP_URL') });
  if (!t.refresh_token) return ok('토큰을 받지 못했습니다: ' + JSON.stringify(t).slice(0, 300));
  props.setProperty('KAKAO_REFRESH_TOKEN', t.refresh_token);
  kakaoSend_(t.access_token, '[ST&T] 카카오톡 알림이 연결되었습니다. 이제 홈페이지 상담신청이 들어오면 이 채팅방으로 알려드립니다.');
  return ok('카카오톡 알림 연결 완료. 카카오톡 "나와의 채팅"에 테스트 메시지가 도착했는지 확인해 주세요.');
}

function kakaoToken_(params) {
  params.client_id = prop_('KAKAO_REST_KEY');
  const secret = prop_('KAKAO_CLIENT_SECRET');
  if (secret) params.client_secret = secret;
  const res = UrlFetchApp.fetch(KAKAO_AUTH + '/token', { method: 'post', payload: params, muteHttpExceptions: true });
  return JSON.parse(res.getContentText() || '{}');
}

/** 저장된 refresh token으로 access token을 받고, 새 refresh token이 오면 교체합니다. */
function kakaoAccessToken_() {
  const rt = prop_('KAKAO_REFRESH_TOKEN');
  if (!rt || !prop_('KAKAO_REST_KEY')) return '';
  const t = kakaoToken_({ grant_type: 'refresh_token', refresh_token: rt });
  if (t.refresh_token) PropertiesService.getScriptProperties().setProperty('KAKAO_REFRESH_TOKEN', t.refresh_token);
  if (!t.access_token) console.error('kakao token', JSON.stringify(t));
  return t.access_token || '';
}

function kakaoSend_(token, text) {
  const tpl = {
    object_type: 'text',
    text: String(text).slice(0, 200),
    link: { web_url: 'https://stnt.co.kr', mobile_web_url: 'https://stnt.co.kr' },
    button_title: '홈페이지'
  };
  const res = UrlFetchApp.fetch('https://kapi.kakao.com/v2/api/talk/memo/default/send', {
    method: 'post', headers: { Authorization: 'Bearer ' + token },
    payload: { template_object: JSON.stringify(tpl) }, muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) console.error('kakao send', res.getResponseCode(), res.getContentText());
}

/** 새 상담신청 알림. row 순서는 HEADERS 와 같습니다. */
function kakaoNotify_(ticket, row) {
  const token = kakaoAccessToken_();
  if (!token) return;
  kakaoSend_(token, '[ST&T 상담신청] ' + ticket + '\n회사: ' + row[4] + '\n담당: ' + row[5] + ' ' + row[6] +
    '\n연락처: ' + row[7] + '\n관심: ' + row[9] + '\n자세한 내용은 알림 메일·시트에서 확인하세요.');
}

/** 매주 실행(트리거): 상담이 없어도 카카오 연결이 만료되지 않도록 토큰을 갱신합니다. */
function kakaoKeepAlive() { kakaoAccessToken_(); }

/** 편집기에서 실행: 연결 상태를 확인하는 테스트 메시지를 보냅니다. */
function kakaoTest() {
  const token = kakaoAccessToken_();
  if (!token) throw new Error('카카오 연결이 안 되어 있습니다. kakaoLoginLink()부터 실행해 주세요.');
  kakaoSend_(token, '[ST&T] 카카오톡 알림 테스트 메시지입니다.');
}
