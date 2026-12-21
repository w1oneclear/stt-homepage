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
 * 규제 브리핑 메일(홈페이지 /calendar/ 구독): 편집기에서 setupDigest() 1회 실행 → 매주 월요일 오전 9시 발송
 *   구독자는 같은 스프레드시트의 "구독자" 탭에 쌓이고, 해지하면 상태가 "해지"로 바뀝니다.
 * 맞춤 리포트(자가진단·계산기 결과 리포트) 신청은 같은 스프레드시트의 "리포트신청" 탭에 쌓이고,
 *   신청자에게 리포트 링크 메일, 대표에게 알림 메일·카카오톡이 갑니다.
 * 인증 일정 알림(홈페이지 /reminder/): 편집기에서 setupReminders() 1회 실행 → 매일 오전 8시 알림, 매주 월요일 8시 30분 만료 임박 목록
 *   신청은 같은 스프레드시트의 "일정알림" 탭에 쌓이고, 해지하면 행이 삭제됩니다.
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
  if (p.unsub) return unsubscribe_(p);
  if (p.rmoff || p.rmnoad) return rmLink_(p);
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
    result = data.action === 'subscribe' ? subscribe_(data) : data.action === 'resource' ? requestResource_(data) :
      data.action === 'report' ? requestReport_(data) : data.action === 'reminder' ? rmRegister_(data) : submitInquiry(data);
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
  // 홈 견적함·견적 비교 신청은 "영업일 1일 이내 소요기간·견적 회신" 약속 문구로 안내 (2026-12-19 대표님)
  const isQuote = /^\[(견적함 요청|견적 비교 신청)\]/.test(String(f.message || ''));
  // 홈 '예상견적 바로 받기': 계산된 예상견적을 그대로 메일로 (2026-12-21 대표님)
  const isEst = /^\[예상견적\]/.test(String(f.message || ''));
  const items = isQuote ? String(f.message).split('\n')[0].replace(/^\[[^\]]+\]\s*/, '') : '';
  const opt = {
    to: f.email,
    name: 'ST&T',
    subject: isEst ? '[ST&T] ' + f.company + ' 예상견적을 보내 드립니다 (' + ticket + ')' : '[ST&T] ' + (isQuote ? '견적 요청' : '상담신청') + '이 접수되었습니다 (' + ticket + ')',
    htmlBody:
      '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421">' +
      '<p>' + esc_(f.name) + '님, 안녕하세요. ST&amp;T입니다.</p>' +
      (isEst
        ? '<p>요청하신 <b>' + esc_(f.company) + '</b>의 예상견적입니다. (' + ticket + ')</p>' +
          '<p style="background:#F5F6F9;padding:12px 14px;border-radius:8px">' + esc_(String(f.message).replace(/^\[예상견적\]\s*/, '')).replace(/\n/g, '<br>') + '</p>' +
          '<p>예상견적은 참고용입니다. 정식 견적서(금액·소요기간)는 사업자등록번호로 가입한 기업 회원에게 영업일 1일 이내에 보내 드립니다: ' +
          '<a href="https://stnt.co.kr/my/?cart=1">기업 회원 정식 견적 받기</a><br>담당 컨설턴트가 확인 연락을 드리겠습니다.</p>'
        : isQuote
        ? '<p><b>' + esc_(f.company) + '</b>의 견적 요청(' + ticket + ')이 정상 접수되었습니다.<br>' +
          '요청 서비스: ' + esc_(items) + '<br>' +
          'ST&amp;T 컨설턴트가 직접 검토해 <b>영업일 기준 1일 이내에 소요기간과 견적서</b>를 보내 드립니다. ' +
          '상시 인원·사업장 수·현재 문서 수준을 알려 주시면 더 정확한 견적을 드릴 수 있습니다.</p>'
        : '<p><b>' + esc_(f.company) + '</b>의 상담신청(' + ticket + ')이 정상 접수되었습니다.<br>' +
          '담당 컨설턴트가 영업일 기준 1일 이내에 연락드리겠습니다.</p>') +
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


/* ===================== 규제 브리핑 메일 구독 (/calendar/) ===================== */
const SUB_SHEET = '구독자';
const SUB_HEADERS = ['이메일', '회사명', '구독일시', '상태', '해지일시', '해지토큰', '수신동의', '유입 페이지', '최근 발송'];
const DIGEST_SOURCE = 'https://stnt.co.kr/calendar.json';

function subSheet_() {
  const ss = getSheet_().getParent();
  let sh = ss.getSheetByName(SUB_SHEET);
  if (!sh) {
    sh = ss.insertSheet(SUB_SHEET);
    sh.appendRow(SUB_HEADERS);
    sh.getRange(1, 1, 1, SUB_HEADERS.length).setFontWeight('bold').setBackground('#141421').setFontColor('#FFD710');
    sh.setFrozenRows(1);
  }
  return sh;
}

function subscribe_(f) {
  if (f.website) return { ok: true };
  const email = String(f.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  if (!f.agree) return { ok: false, message: '수신 동의가 필요합니다.' };
  const cache = CacheService.getScriptCache(), ck = 'subs_' + Utilities.base64EncodeWebSafe(email).slice(0, 200);
  if (cache.get(ck)) return { ok: true };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, message: '접속이 많습니다. 잠시 후 다시 시도해 주세요.' };
  let token;
  try {
    const sh = subSheet_(), now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
    const vals = sh.getDataRange().getValues();
    const i = vals.findIndex((r, k) => k > 0 && String(r[0]).toLowerCase() === email);
    token = Utilities.getUuid().replace(/-/g, '');
    const row = [email, f.company, now, '구독', '', token, '동의(' + now + ')', f.source, ''].map(safeCell_);
    if (i > 0) sh.getRange(i + 1, 1, 1, row.length).setValues([row]); else sh.appendRow(row);
    cache.put(ck, '1', 60);
  } finally { lock.releaseLock(); }
  try {
    sendAsCompany_({ to: email, name: 'ST&T', subject: '[ST&T] 수출 규제·지원사업 브리핑 구독이 완료되었습니다',
      htmlBody: mailWrap_('<p>안녕하세요. ST&amp;T입니다.</p><p>수출 규제·지원사업 주간 브리핑 구독이 완료되었습니다. 매주 월요일 오전, 이번 주 챙길 규제 일정과 새로 나온 공고·지원사업을 정리해 보내 드립니다.</p>' +
        '<p>캘린더 앱에서 일정을 바로 보고 싶으시면 <a href="https://stnt.co.kr/calendar/">규제 캘린더</a>에서 구독할 수 있습니다.</p>', email, token) });
  } catch (err) { console.error('sub mail', err); }
  return { ok: true };
}

function unsubscribe_(p) {
  const html = msg => HtmlService.createHtmlOutput('<div style="font-family:sans-serif;padding:40px;text-align:center"><h2>' + msg +
    '</h2><p><a href="https://stnt.co.kr/">ST&amp;T 홈페이지로</a></p></div>').setTitle('ST&T 구독 해지');
  const sh = subSheet_(), vals = sh.getDataRange().getValues(), email = String(p.unsub).toLowerCase();
  const i = vals.findIndex((r, k) => k > 0 && String(r[0]).toLowerCase() === email && String(r[5]) === String(p.t || ''));
  if (i < 1) return html('해지 링크가 올바르지 않습니다. contact@stnt.co.kr 로 알려 주시면 바로 처리해 드립니다.');
  sh.getRange(i + 1, 4, 1, 2).setValues([['해지', Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss')]]);
  return html('구독이 해지되었습니다. 그동안 받아 주셔서 감사합니다.');
}

/** 메일 공통 틀: 정보통신망법상 전송자 명칭·연락처·수신거부 방법 표시 */
function mailWrap_(body, email, token) {
  const C = CONFIG.COMPANY, url = prop_('WEBAPP_URL');
  const unsub = url ? url + '?unsub=' + encodeURIComponent(email) + '&t=' + token : 'mailto:' + C.email + '?subject=' + encodeURIComponent('구독 해지');
  return '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421;max-width:640px">' + body +
    '<hr style="border:0;border-top:1px solid #e4e6ec;margin:24px 0"><p style="font-size:12px;color:#7a7c8c">' +
    '본 메일은 수신에 동의하신 분께 보내는 광고성 정보입니다. 수신을 원하지 않으시면 <a href="' + unsub + '">여기에서 수신거부</a>하실 수 있습니다.<br>' +
    C.name + ' | 사업자등록번호 ' + C.bizNo + ' | ' + C.tel + ' | ' + C.email + ' | https://stnt.co.kr</p></div>';
}

/** 최초 1회 수동 실행: 매주 월요일 오전 9시(서울) 브리핑 트리거 등록 + 권한 요청 */
function setupDigest() {
  subSheet_();
  UrlFetchApp.getRequest(DIGEST_SOURCE);
  if (!ScriptApp.getProjectTriggers().some(t => t.getHandlerFunction() === 'sendWeeklyDigest')) {
    ScriptApp.newTrigger('sendWeeklyDigest').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(9).inTimezone('Asia/Seoul').create();
  }
  console.log('주간 브리핑 트리거 등록 완료. 오늘 남은 메일 발송량: ' + MailApp.getRemainingDailyQuota());
}

/** 편집기에서 실행: 브리핑을 알림 주소(NOTIFY_EMAIL)로만 미리 보내 봅니다. */
function digestPreview() { sendWeeklyDigest(true); }

function sendWeeklyDigest(previewOnly) {
  const res = UrlFetchApp.fetch(DIGEST_SOURCE, { muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('일정 데이터(' + DIGEST_SOURCE + ')를 읽지 못했습니다. 응답 코드 ' + res.getResponseCode() + '. 홈페이지 반영 후 다시 실행해 주세요.');
  const data = JSON.parse(res.getContentText());
  const today = new Date(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') + 'T00:00:00');
  const days = d => Math.round((new Date(d + 'T00:00:00') - today) / 86400000);
  const soon = data.events.filter(e => days(e.d) >= 0 && days(e.d) <= 45);
  const fresh = data.notices.filter(n => days(n.date) >= -7);
  if (!soon.length && !fresh.length) return;
  const li = (t, sub, url) => '<li style="margin-bottom:10px"><a href="' + url + '" style="color:#141421;font-weight:700">' + esc_(t) + '</a><br><span style="color:#4a4b5c">' + esc_(sub) + '</span></li>';
  const md = d => d.slice(5).replace('-', '.');
  const body = '<p style="font-size:18px;font-weight:800">이번 주 수출 규제·지원사업 브리핑</p>' +
    (soon.length ? '<p style="font-weight:700;margin-top:20px">다가오는 일정 (45일 이내)</p><ul style="padding-left:18px">' +
      soon.map(e => li('D-' + days(e.d) + ' · ' + md(e.d) + ' ' + e.name, e.what + ' (' + e.region + ')', e.url)).join('') + '</ul>' : '') +
    (fresh.length ? '<p style="font-weight:700;margin-top:20px">새로 나온 공고·지원사업</p><ul style="padding-left:18px">' +
      fresh.map(n => li((n.type === 'program' ? '[지원사업] ' : '[공고] ') + n.title, n.summary, n.url)).join('') + '</ul>' : '') +
    '<p style="margin-top:20px"><a href="https://stnt.co.kr/calendar/" style="background:#FFD710;color:#141421;padding:10px 18px;border-radius:8px;font-weight:700;text-decoration:none">전체 일정 보기</a> ' +
    '<a href="https://stnt.co.kr/diagnosis/" style="margin-left:8px;color:#2F568E">우리 회사 해당 규제 진단</a></p>' +
    '<p style="color:#7a7c8c;font-size:12px">공식 공고를 요약한 참고 정보입니다. 일정은 각 기관 원문이 우선합니다.</p>';
  const subject = '(광고) [ST&T] 수출 규제·지원사업 브리핑 ' + Utilities.formatDate(today, 'Asia/Seoul', 'MM.dd');
  if (previewOnly === true) {
    MailApp.sendEmail({ to: notifyEmail_(), subject: '[미리보기] ' + subject, htmlBody: mailWrap_(body, 'preview@example.com', 'x') });
    return;
  }
  const sh = subSheet_(), vals = sh.getDataRange().getValues();
  const stamp = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm');
  for (let k = 1; k < vals.length; k++) {
    if (vals[k][3] !== '구독') continue;
    if (MailApp.getRemainingDailyQuota() < 5) { console.error('일일 발송 한도 도달, 남은 구독자는 다음 실행 때 발송'); break; }
    try {
      sendAsCompany_({ to: vals[k][0], name: 'ST&T', subject: subject, htmlBody: mailWrap_(body, vals[k][0], vals[k][5]) });
      sh.getRange(k + 1, 9).setValue(stamp);
    } catch (err) { console.error('digest', vals[k][0], err); }
  }
}


/* ===================== 무료 자료 신청 (/resources/) ===================== */
const RES_SHEET = '자료신청';
const RESOURCES = {
  'checklist-2027': { name: '2027 수출 규제 대응 체크리스트', url: 'https://stnt.co.kr/assets/docs/stt-2027-export-regulation-checklist.pdf' }
};

function requestResource_(f) {
  if (f.website) return { ok: true };
  const doc = RESOURCES[f.doc];
  const email = String(f.email || '').trim().toLowerCase();
  if (!doc) return { ok: false, message: '자료를 찾을 수 없습니다.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  if (!String(f.company || '').trim()) return { ok: false, message: '회사명을 입력해 주세요.' };
  if (!f.agree) return { ok: false, message: '개인정보 수집·이용 동의가 필요합니다.' };
  const ss = getSheet_().getParent();
  let sh = ss.getSheetByName(RES_SHEET);
  if (!sh) {
    sh = ss.insertSheet(RES_SHEET);
    sh.appendRow(['신청일시', '자료', '이메일', '회사명', '수집 동의', '광고 수신 동의', '유입 페이지']);
    sh.getRange(1, 1, 1, 7).setFontWeight('bold').setBackground('#141421').setFontColor('#FFD710');
    sh.setFrozenRows(1);
  }
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  sh.appendRow([now, doc.name, email, f.company, '동의', f.marketing ? '동의' : '미동의', f.source].map(safeCell_));
  try {
    sendAsCompany_({ to: email, name: 'ST&T', subject: '[ST&T] 요청하신 자료: ' + doc.name,
      htmlBody: '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421;max-width:640px"><p>안녕하세요. ST&amp;T입니다.</p>' +
        '<p>요청하신 <b>' + esc_(doc.name) + '</b>를 보내 드립니다.</p>' +
        '<p><a href="' + doc.url + '" style="background:#FFD710;color:#141421;padding:10px 18px;border-radius:8px;font-weight:700;text-decoration:none">PDF 내려받기</a></p>' +
        '<p>우리 회사에 해당하는 규제는 <a href="https://stnt.co.kr/diagnosis/">규제 영향 자가진단</a>에서 1분 만에 확인할 수 있고, 궁금한 점은 이 메일에 회신하시거나 <a href="https://stnt.co.kr/contact/">상담신청</a>을 남겨 주세요.</p>' +
        '<p style="font-size:12px;color:#7a7c8c">' + CONFIG.COMPANY.name + ' | ' + CONFIG.COMPANY.email + ' | https://stnt.co.kr</p></div>',
      replyTo: prop_('REPLY_TO') || prop_('SEND_FROM') || undefined });
  } catch (err) { console.error('resource mail', err); }
  if (f.marketing) { try { subscribe_({ email: email, company: f.company, agree: true, source: f.source + ' (자료실)' }); } catch (err) { console.error('res sub', err); } }
  return { ok: true, url: doc.url };
}


/* ===================== 맞춤 리포트 신청 (/diagnosis/, /calculator/) ===================== */
const REP_SHEET = '리포트신청';
const REP_HEADERS = ['신청일시', '리포트', '이메일', '회사명', '결과 요약', '리포트 링크', '수집 동의', '광고 수신 동의', '유입 페이지', '진행상태', '메모'];
const REPORTS = {
  diagnosis: { name: '맞춤 규제 대응 리포트', path: 'https://stnt.co.kr/diagnosis/' },
  calculator: { name: '맞춤 인증 로드맵 리포트', path: 'https://stnt.co.kr/calculator/' }
};

function requestReport_(f) {
  if (f.website) return { ok: true };
  const rep = REPORTS[f.kind];
  const email = String(f.email || '').trim().toLowerCase();
  const company = String(f.company || '').trim().slice(0, 100);
  if (!rep) return { ok: false, message: '리포트를 찾을 수 없습니다.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  if (!company) return { ok: false, message: '회사명을 입력해 주세요.' };
  if (!f.agree) return { ok: false, message: '개인정보 수집·이용 동의가 필요합니다.' };
  // 리포트 링크는 우리 사이트의 해당 도구 주소만 허용 (다른 주소를 메일로 보내는 데 악용 방지)
  let link = String(f.link || '');
  if (link.indexOf(rep.path) !== 0 || link.length > 1500 || /[<>"'\s]/.test(link)) link = rep.path;
  const summary = String(f.summary || '').slice(0, 1000);
  const cache = CacheService.getScriptCache(), ck = 'rep_' + f.kind + '_' + Utilities.base64EncodeWebSafe(email).slice(0, 180);
  if (cache.get(ck)) return { ok: true };
  const ss = getSheet_().getParent();
  let sh = ss.getSheetByName(REP_SHEET);
  if (!sh) {
    sh = ss.insertSheet(REP_SHEET);
    sh.appendRow(REP_HEADERS);
    sh.getRange(1, 1, 1, REP_HEADERS.length).setFontWeight('bold').setBackground('#141421').setFontColor('#FFD710');
    sh.setFrozenRows(1); sh.setColumnWidth(5, 360);
    sh.getRange(2, 10, 2000, 1).setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(STATUS_OPTIONS, true).build());
  }
  const now = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
  sh.appendRow([now, rep.name, email, company, summary, link, '동의', f.marketing ? '동의' : '미동의', f.source, '신규', ''].map(safeCell_));
  cache.put(ck, '1', 60);
  try {
    sendAsCompany_({ to: email, name: 'ST&T', subject: '[ST&T] 요청하신 ' + rep.name + '를 보내 드립니다',
      htmlBody: '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421;max-width:640px"><p>안녕하세요. ST&amp;T입니다.</p>' +
        '<p><b>' + esc_(company) + '</b>의 <b>' + esc_(rep.name) + '</b>를 보내 드립니다. 아래 버튼을 누르면 입력하신 조건 그대로 리포트가 열리고, 화면의 <b>PDF로 저장</b>을 누르면 파일로 보관할 수 있습니다.</p>' +
        '<p><a href="' + link + '" style="background:#FFD710;color:#141421;padding:10px 18px;border-radius:8px;font-weight:700;text-decoration:none">리포트 열기</a></p>' +
        (summary ? '<p style="background:#F5F6F9;border-radius:8px;padding:12px 14px;color:#4A4B5C">' + esc_(summary).replace(/ \| /g, '<br>') + '</p>' : '') +
        '<p>결과를 바탕으로 실제 적용 여부와 준비 순서를 확인하고 싶으시면 이 메일에 회신하시거나 <a href="https://stnt.co.kr/contact/">무료 상담</a>을 신청해 주세요.</p>' +
        '<p style="font-size:12px;color:#7a7c8c">리포트는 공개 자료를 바탕으로 한 참고용이며 법적 판단을 대신하지 않습니다.<br>' + CONFIG.COMPANY.name + ' | ' + CONFIG.COMPANY.email + ' | https://stnt.co.kr</p></div>',
      replyTo: prop_('REPLY_TO') || prop_('SEND_FROM') || undefined });
  } catch (err) { console.error('report mail', err); }
  try {
    const to = notifyEmail_();
    if (to) MailApp.sendEmail({ to: to, replyTo: email, subject: '[ST&T 리포트 신청] ' + company + ' / ' + rep.name,
      htmlBody: '<div style="font-family:sans-serif;font-size:14px;color:#141421"><h2 style="margin:0 0 12px">맞춤 리포트 신청이 들어왔습니다</h2>' +
        '<p>회사: <b>' + esc_(company) + '</b><br>이메일: ' + esc_(email) + '<br>리포트: ' + esc_(rep.name) + '<br>광고 수신: ' + (f.marketing ? '동의' : '미동의') + '</p>' +
        '<p style="background:#F5F6F9;padding:12px">' + esc_(summary) + '</p><p><a href="' + link + '">고객이 본 리포트 열기</a> · <a href="' + ss.getUrl() + '">시트 열기</a></p></div>' });
  } catch (err) { console.error('report admin', err); }
  try {
    const token = kakaoAccessToken_();
    if (token) kakaoSend_(token, '[ST&T 리포트 신청]\n회사: ' + company + '\n리포트: ' + rep.name + '\n' + summary.slice(0, 90));
  } catch (err) { console.error('report kakao', err); }
  if (f.marketing) { try { subscribe_({ email: email, company: company, agree: true, source: String(f.source || '') + ' (리포트)' }); } catch (err) { console.error('rep sub', err); } }
  return { ok: true };
}


/* ===================== 인증 만료·심사 일정 알림 (/reminder/) =====================
 * 화면(app.js)이 계산한 일정 목록을 받아 '일정알림' 탭에 저장하고, 매일 오전 8시에 알림 시점이 된 일정을 메일로 보냅니다.
 * 최초 1회: 편집기에서 setupReminders() 실행 → 매일 08시 알림·매주 월요일 08시 30분 '만료 임박 목록'(대표님용) 트리거 등록
 * 광고성 정보(상담 안내)는 '광고 수신 동의'한 분에게만 넣고 제목에 (광고) 표기. 미동의자는 순수 일정 알림만 보냅니다.
 */
const RM_SHEET = '일정알림';
const RM_HEADERS = ['등록일시', '상태', '회사명', '담당자명', '이메일', '보유 인증', '입력값', '일정(JSON)', '광고 수신 동의',
  '광고동의 일시', '광고동의 안내일', '토큰', '유입 페이지', '최근 발송', '다음 일정', '메모'];
const RM_SOURCE = 'https://stnt.co.kr/reminder.json';
const RM_PAGE = 'https://stnt.co.kr/reminder/';
const RM_CERTS = ['iso9001', 'iso14001', 'iso45001', 'iso27001', 'iso27701', 'iso37001', 'iso42001', 'iso50001', 'aeo', 'cbam', 'fda', 'mocra'];

function rmSheet_() {
  const ss = getSheet_().getParent();
  let sh = ss.getSheetByName(RM_SHEET);
  if (!sh) {
    sh = ss.insertSheet(RM_SHEET);
    sh.appendRow(RM_HEADERS);
    sh.getRange(1, 1, 1, RM_HEADERS.length).setFontWeight('bold').setBackground('#141421').setFontColor('#FFD710');
    sh.setFrozenRows(1); sh.setColumnWidth(8, 200); sh.setColumnWidth(15, 320);
  }
  return sh;
}

const rmNow_ = () => Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss');
const rmToday_ = () => new Date(Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd') + 'T00:00:00');
const rmDays_ = (d, t) => Math.round((new Date(d + 'T00:00:00') - t) / 86400000);
const rmDot_ = d => d.replace(/-/g, '.');

/** 화면에서 받은 일정 검증: 형식·개수·길이 제한 (악용 방지) */
function rmClean_(events) {
  if (!Array.isArray(events)) return [];
  return events.slice(0, 120).map(e => ({
    d: String(e.d || ''), c: String(e.c || ''), t: String(e.t || '').slice(0, 90), k: String(e.k || '').slice(0, 20),
    n: String(e.n || '').slice(0, 120),
    a: (Array.isArray(e.a) ? e.a : []).map(Number).filter(n => n >= 0 && n <= 500 && Math.floor(n) === n).slice(0, 6)
  })).filter(e => /^\d{4}-\d{2}-\d{2}$/.test(e.d) && RM_CERTS.indexOf(e.c) >= 0 && e.t && e.a.length);
}

function rmRegister_(f) {
  if (f.website) return { ok: true };
  const email = String(f.email || '').trim().toLowerCase();
  const company = String(f.company || '').trim().slice(0, 100), name = String(f.name || '').trim().slice(0, 50);
  if (!company) return { ok: false, message: '회사명을 입력해 주세요.' };
  if (!name) return { ok: false, message: '담당자명을 입력해 주세요.' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  if (!f.agree) return { ok: false, message: '개인정보 수집·이용 동의가 필요합니다.' };
  const ev = rmClean_(f.events);
  if (!ev.length) return { ok: false, message: '알림을 보낼 일정이 없습니다. 인증과 날짜를 확인해 주세요.' };
  const input = String(f.input || '').replace(/[^\w:,\-]/g, '').slice(0, 400);
  const certs = Array.from(new Set(ev.map(e => e.c))).join(', ');
  const cache = CacheService.getScriptCache(), ck = 'rm_' + Utilities.base64EncodeWebSafe(email).slice(0, 180);
  if (cache.get(ck)) return { ok: false, message: '방금 신청이 접수되었습니다. 1분 뒤 다시 시도해 주세요.' };
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return { ok: false, message: '접속이 많습니다. 잠시 후 다시 시도해 주세요.' };
  let token, isNew;
  try {
    const sh = rmSheet_(), vals = sh.getDataRange().getValues(), now = rmNow_();
    const i = vals.findIndex((r, k) => k > 0 && String(r[4]).toLowerCase() === email);
    isNew = i < 1;
    const old = isNew ? null : vals[i];
    token = old && old[11] ? String(old[11]) : Utilities.getUuid().replace(/-/g, '');
    const mkt = !!f.marketing;
    const mktAt = mkt ? (old && old[8] === '동의' && old[9] ? old[9] : now) : '';
    const today = rmToday_(), next = ev.find(e => rmDays_(e.d, today) >= 0);
    const row = [isNew ? now : old[0], '알림중', company, name, email, certs, input, JSON.stringify(ev), mkt ? '동의' : '미동의',
      mktAt, mkt && old ? old[10] : '', token, f.source, old ? old[13] : '', next ? next.d + ' ' + next.t : '', old ? old[15] : ''].map(safeCell_);
    if (isNew) sh.appendRow(row); else sh.getRange(i + 1, 1, 1, row.length).setValues([row]);
    cache.put(ck, '1', 60);
  } finally { lock.releaseLock(); }
  // 신청 확인 메일: 다가오는 일정 6건
  try {
    const today = rmToday_(), up = ev.filter(e => rmDays_(e.d, today) >= 0).slice(0, 6);
    const body = '<p>' + esc_(name) + '님, 안녕하세요. ST&amp;T입니다.</p><p><b>' + esc_(company) + '</b>의 인증 일정 알림 ' + (isNew ? '신청이 완료되었습니다' : '정보가 수정되었습니다') +
      '. 아래 일정의 기한 전에 미리 메일로 알려 드립니다.</p>' + rmList_(up, today) +
      '<p>' + rmBtn_(rmEditUrl_(input), '전체 일정 보기·수정') + '</p>';
    sendAsCompany_({ to: email, name: 'ST&T', subject: '[ST&T 알림] 인증 일정 알림 ' + (isNew ? '신청이 완료되었습니다' : '정보가 수정되었습니다'),
      htmlBody: rmWrap_(body, email, token, false, input), replyTo: prop_('REPLY_TO') || prop_('SEND_FROM') || undefined });
  } catch (err) { console.error('rm confirm', err); }
  try {
    const to = notifyEmail_();
    if (to) MailApp.sendEmail({ to: to, replyTo: email, subject: '[ST&T 일정알림 ' + (isNew ? '신규' : '수정') + '] ' + company + ' / ' + certs,
      htmlBody: '<div style="font-family:sans-serif;font-size:14px;color:#141421"><p>회사: <b>' + esc_(company) + '</b> · 담당: ' + esc_(name) + ' · ' + esc_(email) +
        '<br>보유 인증: ' + esc_(certs) + '<br>광고 수신: ' + (f.marketing ? '동의(영업 연락 가능)' : '<b>미동의(영업 목적 연락 불가)</b>') + '</p>' +
        rmList_(ev.filter(e => rmDays_(e.d, rmToday_()) >= 0).slice(0, 5), rmToday_()) + '<p><a href="' + getSheet_().getParent().getUrl() + '">시트 열기</a></p></div>' });
  } catch (err) { console.error('rm admin', err); }
  if (f.marketing) { try { subscribe_({ email: email, company: company, agree: true, source: String(f.source || '') + ' (일정알림)' }); } catch (err) { console.error('rm sub', err); } }
  return { ok: true };
}

const rmEditUrl_ = input => RM_PAGE + (input ? '?c=' + input : '') + '#rm-tool';
const rmBtn_ = (url, t) => '<a href="' + url + '" style="background:#FFD710;color:#141421;padding:10px 18px;border-radius:8px;font-weight:700;text-decoration:none;display:inline-block">' + esc_(t) + '</a>';
function rmList_(evs, today) {
  if (!evs.length) return '';
  return '<table style="border-collapse:collapse;width:100%;font-size:14px;margin:8px 0 16px">' + evs.map(e => {
    const n = rmDays_(e.d, today);
    return '<tr><td style="padding:8px 10px;border-bottom:1px solid #e4e6ec;white-space:nowrap;font-weight:700">' + rmDot_(e.d) + '</td>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #e4e6ec;white-space:nowrap;color:' + (n <= 30 ? '#B23A0B' : '#2F568E') + ';font-weight:800">' + (n === 0 ? 'D-DAY' : 'D-' + n) + '</td>' +
      '<td style="padding:8px 10px;border-bottom:1px solid #e4e6ec">' + esc_(e.t) + (e.n ? '<br><span style="color:#7a7c8c;font-size:12px">' + esc_(e.n) + '</span>' : '') + '</td></tr>';
  }).join('') + '</table>';
}

/** 알림 메일 공통 틀. ad=true(광고 수신 동의자)일 때만 상담 안내 + 광고 표기 + 광고 수신거부 링크 */
function rmWrap_(body, email, token, ad, input) {
  const C = CONFIG.COMPANY, url = prop_('WEBAPP_URL');
  const q = '=' + encodeURIComponent(email) + '&t=' + token;
  const off = url ? url + '?rmoff' + q : 'mailto:' + C.email + '?subject=' + encodeURIComponent('일정 알림 해지');
  const noad = url ? url + '?rmnoad' + q : 'mailto:' + C.email + '?subject=' + encodeURIComponent('광고 수신 거부');
  return '<div style="font-family:sans-serif;font-size:14px;line-height:1.7;color:#141421;max-width:640px">' + body +
    (ad ? '<div style="background:#141421;color:#fff;border-radius:10px;padding:16px 18px;margin-top:20px"><b style="color:#FFD710">갱신·사후심사 준비, ST&amp;T가 도와 드립니다</b><br>' +
      '<span style="color:#d6d7de">심사 일정·준비 범위와 인증기관·컨설팅 견적 비교까지 무료로 안내해 드립니다. 이 메일에 회신하시거나 ' +
      '<a href="https://stnt.co.kr/contact/?ref=reminder-mail" style="color:#FFD710">무료 상담 신청</a>을 남겨 주세요.</span></div>' : '') +
    '<hr style="border:0;border-top:1px solid #e4e6ec;margin:24px 0"><p style="font-size:12px;color:#7a7c8c">' +
    (ad ? '본 메일에는 광고 수신에 동의하신 분께 드리는 광고성 정보가 포함되어 있습니다. <a href="' + noad + '">광고성 정보 수신거부</a>(일정 알림은 계속) · '
      : '본 메일은 신청하신 인증 일정 알림입니다. ') +
    '<a href="' + rmEditUrl_(input) + '">일정 수정</a> · <a href="' + off + '">알림 해지(정보 즉시 삭제)</a><br>' +
    '예상 일정은 국제 기준·고시를 바탕으로 계산한 참고값이며, 실제 일정은 인증기관·관세청 안내가 우선합니다.<br>' +
    C.name + ' | 사업자등록번호 ' + C.bizNo + ' | ' + C.tel + ' | ' + C.email + ' | https://stnt.co.kr</p></div>';
}

/** 메일 하단 링크: 알림 해지(행 삭제) / 광고 수신만 거부 */
function rmLink_(p) {
  const html = m => HtmlService.createHtmlOutput('<div style="font-family:sans-serif;padding:40px;text-align:center"><h2>' + m +
    '</h2><p><a href="https://stnt.co.kr/reminder/">인증 일정 알림 페이지로</a></p></div>').setTitle('ST&T 일정 알림');
  const email = String(p.rmoff || p.rmnoad || '').toLowerCase();
  const sh = rmSheet_(), vals = sh.getDataRange().getValues();
  const i = vals.findIndex((r, k) => k > 0 && String(r[4]).toLowerCase() === email && String(r[11]) === String(p.t || ''));
  if (i < 1) return html('링크가 올바르지 않거나 이미 처리되었습니다. contact@stnt.co.kr 로 알려 주시면 바로 처리해 드립니다.');
  if (p.rmoff) { sh.deleteRow(i + 1); return html('일정 알림이 해지되었고, 등록하신 정보는 삭제되었습니다.'); }
  sh.getRange(i + 1, 9, 1, 3).setValues([['미동의', '', '']]);
  return html('광고성 정보 수신을 거부했습니다. 인증 일정 알림은 계속 보내 드립니다.');
}

/** 최초 1회 수동 실행: 시트 생성 + 매일 08시 알림 + 매주 월 08:30 만료 임박 목록(대표님) 트리거 */
function setupReminders() {
  rmSheet_();
  UrlFetchApp.getRequest(RM_SOURCE);
  const have = ScriptApp.getProjectTriggers().map(t => t.getHandlerFunction());
  if (have.indexOf('sendReminders') < 0) ScriptApp.newTrigger('sendReminders').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Seoul').create();
  if (have.indexOf('sendRenewalLeads') < 0) ScriptApp.newTrigger('sendRenewalLeads').timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).nearMinute(30).inTimezone('Asia/Seoul').create();
  console.log('일정 알림 트리거 등록 완료. 오늘 남은 메일 발송량: ' + MailApp.getRemainingDailyQuota());
}

function rmPrep_() {
  try {
    const r = UrlFetchApp.fetch(RM_SOURCE, { muteHttpExceptions: true });
    if (r.getResponseCode() === 200) return JSON.parse(r.getContentText());
  } catch (err) { console.error('rm source', err); }
  return { prep: {}, certs: [] };
}

/** 매일 08시: 오늘이 알림 시점(기한 N일 전)인 일정을 회사별로 묶어 한 통씩 발송 */
function sendReminders() {
  const sh = rmSheet_(), vals = sh.getDataRange().getValues();
  if (vals.length < 2) return;
  const today = rmToday_(), data = rmPrep_(), names = {};
  (data.certs || []).forEach(c => { names[c.id] = c.name; });
  const stamp = rmNow_();
  for (let k = 1; k < vals.length; k++) {
    const r = vals[k];
    if (r[1] !== '알림중') continue;
    let ev = [];
    try { ev = JSON.parse(r[7] || '[]'); } catch (err) { continue; }
    const due = ev.filter(e => e.a.indexOf(rmDays_(e.d, today)) >= 0);
    const next = ev.find(e => rmDays_(e.d, today) >= 0);
    sh.getRange(k + 1, 15).setValue(next ? next.d + ' ' + next.t : '(남은 일정 없음 · 수정 요청 필요)');
    const ad = r[8] === '동의';
    // 광고 수신 동의 2년마다 동의 사실 안내 (정보통신망법 시행령 제62조의3)
    if (ad && r[9]) {
      const base = new Date(String(r[10] || r[9]).slice(0, 10) + 'T00:00:00');
      if ((today - base) / 86400000 >= 730 - 1) {
        try {
          sendAsCompany_({ to: r[4], name: 'ST&T', subject: '[ST&T] 광고성 정보 수신 동의 사실 안내',
            htmlBody: rmWrap_('<p>안녕하세요. ST&amp;T입니다.</p><p>귀하는 ' + esc_(String(r[9]).slice(0, 10)) + '에 ST&amp;T의 광고성 정보(상담·서비스 안내, 주간 규제 브리핑) 수신에 동의하셨습니다. 수신 동의를 유지하시려면 별도 조치가 필요 없으며, 원하지 않으시면 아래 링크로 거부하실 수 있습니다.</p>', r[4], r[11], true, r[6]) });
          sh.getRange(k + 1, 11).setValue(stamp);
        } catch (err) { console.error('rm consent notice', err); }
      }
    }
    if (!due.length) continue;
    if (MailApp.getRemainingDailyQuota() < 5) { console.error('일일 발송 한도 도달: 남은 회사의 오늘 알림은 발송되지 않았습니다. 시트 "최근 발송" 열을 확인해 주세요.'); break; }
    const first = due[0], n0 = rmDays_(first.d, today);
    const subject = (ad ? '(광고) ' : '') + '[ST&T 알림] ' + first.t + ' ' + (n0 === 0 ? 'D-DAY' : 'D-' + n0) + (due.length > 1 ? ' 외 ' + (due.length - 1) + '건' : '');
    const blocks = due.map(e => {
      const prep = (data.prep || {})[e.k] || [];
      return '<div style="border:1px solid #e4e6ec;border-left:4px solid #FFD710;border-radius:8px;padding:12px 14px;margin:10px 0">' +
        '<p style="margin:0;font-size:12px;font-weight:800;color:#2F568E">' + esc_(names[e.c] || e.c) + '</p>' +
        '<p style="margin:2px 0 6px;font-size:16px;font-weight:800">' + esc_(e.t) + ' · ' + rmDot_(e.d) + ' (' + (rmDays_(e.d, today) === 0 ? 'D-DAY' : 'D-' + rmDays_(e.d, today)) + ')</p>' +
        (e.n ? '<p style="margin:0 0 6px;color:#4a4b5c">' + esc_(e.n) + '</p>' : '') +
        (prep.length ? '<p style="margin:0;font-weight:700">지금 준비할 일</p><ul style="margin:4px 0 0;padding-left:18px">' + prep.map(x => '<li>' + esc_(x) + '</li>').join('') + '</ul>' : '') + '</div>';
    }).join('');
    const after = ev.filter(e => rmDays_(e.d, today) > 0 && due.indexOf(e) < 0).slice(0, 4);
    const body = '<p>' + esc_(r[3]) + '님, 안녕하세요. ST&amp;T 인증 일정 알림입니다.</p><p><b>' + esc_(r[2]) + '</b>의 다가오는 일정을 알려 드립니다.</p>' + blocks +
      (after.length ? '<p style="font-weight:700;margin-top:18px">이후 일정</p>' + rmList_(after, today) : '') +
      '<p>' + rmBtn_(rmEditUrl_(r[6]), '전체 일정 보기·캘린더 저장') + '</p>' +
      '<p style="color:#7a7c8c;font-size:12px">AEO 변동사항(대표자·소재지·관리책임자 변경 등)은 발생일부터 30일 이내에 보고해야 합니다. 인증을 갱신하셨다면 새 인증서 날짜로 일정을 수정해 주세요.</p>';
    try {
      sendAsCompany_({ to: r[4], name: 'ST&T', subject: subject, htmlBody: rmWrap_(body, r[4], r[11], ad, r[6]), replyTo: prop_('REPLY_TO') || prop_('SEND_FROM') || undefined });
      sh.getRange(k + 1, 14).setValue(stamp + ' ' + first.t);
    } catch (err) { console.error('rm send', r[4], err); }
  }
}

/** 편집기에서 실행: 첫 번째 등록 회사의 다음 알림을 알림 주소(NOTIFY_EMAIL)로만 미리 보내 봅니다. */
function reminderPreview() {
  const sh = rmSheet_(), vals = sh.getDataRange().getValues();
  if (vals.length < 2) { console.log('등록된 알림이 없습니다. 홈페이지 /reminder/ 에서 먼저 신청해 보세요.'); return; }
  const r = vals[1], today = rmToday_();
  const ev = JSON.parse(r[7] || '[]').filter(e => rmDays_(e.d, today) >= 0).slice(0, 6);
  MailApp.sendEmail({ to: notifyEmail_(), subject: '[미리보기] [ST&T 알림] ' + r[2], htmlBody: rmWrap_('<p>미리보기: ' + esc_(r[2]) + '의 다가오는 일정</p>' + rmList_(ev, today), 'preview@example.com', 'x', r[8] === '동의', r[6]) });
}

/** 매주 월 08:30: 90일 안에 만료·심사가 다가오는 등록 회사 목록을 대표님(NOTIFY_EMAIL)께 */
function sendRenewalLeads() {
  const to = notifyEmail_(); if (!to) return;
  const sh = rmSheet_(), vals = sh.getDataRange().getValues(), today = rmToday_(), rows = [];
  const key = /만료|갱신심사 신청|사후심사|제출 기한|갱신 마감|신고·인증서 제출/;
  for (let k = 1; k < vals.length; k++) {
    const r = vals[k]; if (r[1] !== '알림중') continue;
    let ev = []; try { ev = JSON.parse(r[7] || '[]'); } catch (err) { continue; }
    ev.filter(e => { const n = rmDays_(e.d, today); return n >= 0 && n <= 90 && key.test(e.t); })
      .forEach(e => rows.push({ n: rmDays_(e.d, today), e: e, r: r }));
  }
  if (!rows.length) return;
  rows.sort((a, b) => a.n - b.n);
  const td = 'padding:6px 10px;border:1px solid #e3e5ec';
  MailApp.sendEmail({ to: to, subject: '[ST&T 영업] 90일 내 만료·심사 임박 등록사 ' + rows.length + '건 (' + Utilities.formatDate(today, 'Asia/Seoul', 'MM.dd') + ')',
    htmlBody: '<div style="font-family:sans-serif;font-size:14px;color:#141421"><h2 style="margin:0 0 8px">90일 안에 만료·심사가 다가오는 등록 회사</h2>' +
      '<p style="color:#B23A0B"><b>광고 수신 미동의 회사에는 영업 목적의 연락(전화·메일)을 할 수 없습니다(정보통신망법 제50조).</b> 동의 회사만 연락하고, 미동의 회사는 알림 메일로만 안내됩니다.</p>' +
      '<table style="border-collapse:collapse;font-size:13px"><tr>' + ['D-day', '일자', '회사', '담당자·이메일', '일정', '광고 동의'].map(h => '<th style="' + td + ';background:#141421;color:#fff">' + h + '</th>').join('') + '</tr>' +
      rows.map(x => '<tr' + (x.r[8] === '동의' ? '' : ' style="color:#9a9cab"') + '><td style="' + td + ';font-weight:800">D-' + x.n + '</td><td style="' + td + '">' + rmDot_(x.e.d) + '</td><td style="' + td + '"><b>' + esc_(x.r[2]) + '</b></td><td style="' + td + '">' +
        esc_(x.r[3]) + '<br>' + esc_(x.r[4]) + '</td><td style="' + td + '">' + esc_(x.e.t) + '</td><td style="' + td + '">' + (x.r[8] === '동의' ? '동의' : '미동의') + '</td></tr>').join('') +
      '</table><p><a href="' + sh.getParent().getUrl() + '">시트 열기</a></p></div>' });
}
