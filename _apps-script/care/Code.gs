/**
 * ST&T 인증 케어(ISO 사후관리 구독) 백엔드 - Google Apps Script
 *
 * 화면: 홈페이지 stnt.co.kr/my/ (GitHub Pages). 이 스크립트는 로그인·회사·인증·입력·파일·결제·알림 데이터만 처리합니다.
 * 상담폼 스크립트와 분리된 "별도 프로젝트"로 만듭니다(고객 자료와 상담 데이터를 섞지 않기 위해).
 *
 * 설치(최초 1회)
 *  1) script.google.com → 새 프로젝트 "ST&T 인증 케어 API" → 이 파일 내용을 Code.gs 에 붙여넣기 → 저장
 *  2) 편집기에서 setup() 실행 → 권한 승인 → 스프레드시트 "ST&T 인증 케어 DB"와 드라이브 폴더 "ST&T 인증 케어 고객자료" 자동 생성
 *  3) 배포 → 새 배포 → 웹 앱 (실행: 나 / 액세스: 모든 사용자) → URL 을 홈페이지 _src/site.json 의 care_api_url 에 입력
 *  4) 편집기에서 setupTriggers() 실행 → 매일 오전 8시 할 일·심사 알림, 체험 종료 안내, 카드 정기결제
 *
 * 스크립트 속성(프로젝트 설정 → 스크립트 속성)
 *  ADMIN_EMAILS     관리자 이메일(쉼표 구분). 로그인하면 마이페이지에 "관리자" 탭이 보이고 요금제를 켜고 끌 수 있습니다.
 *  SEND_FROM        보내는 주소(예: contact@stnt.co.kr). Gmail "다른 주소에서 메일 보내기"에 등록되어 있어야 합니다.
 *  SITE_URL         https://stnt.co.kr/ (기본값)
 *  TEMPLATE_FOLDER_ID  ST&T 표준 절차서 원본(구글 문서) 폴더 ID. 신규 구축 고객의 "맞춤 초안 받기"가 이 폴더에서 문서번호(QM-00, QP-01…)로
 *                   시작하는 구글 문서를 복사해 {{회사명}} 등 자리표시를 채운 뒤 Word 파일로 고객 보관함에 넣습니다.
 *  TOSS_SECRET_KEY  토스페이먼츠 자동결제(빌링) 시크릿 키. PG 자동결제 계약 후에만 넣습니다. 비어 있으면 카드 결제는 꺼집니다.
 *  (SPREADSHEET_ID, ROOT_FOLDER_ID 는 setup()이 자동 저장)
 *
 * 보안 원칙: 모든 요청은 로그인 토큰으로 사용자를 확인하고, 회사 ID는 항상 서버의 회원 정보에서 꺼냅니다(화면이 보낸 회사 ID를 믿지 않음).
 *  고객 파일은 관리자 계정 드라이브의 비공개 폴더에 회사별로 저장되며, 공유 링크를 만들지 않습니다. 내려받기도 이 API를 거칩니다.
 */

const CARE = {
  VERSION: '2026-12-30 만료일 알림', // 관리자 화면 맨 위에 표시: 새 버전 배포 확인용
  SESSION_DAYS: 30,
  OTP_MIN: 10,
  MAX_FILE_MB: 10,
  TRIAL_DAYS: 14,
  BRAND: 'ST&T 인증 케어',
  TEL: '02-542-5444',
  BIZNO: '809-81-03081'
};

const TABS = {
  company: ['회사ID', '회사명', '사업자등록번호', '업종', '대표전화', '요금제', '상태', '체험종료일', '이용종료일', '결제주기', '결제방식', '가입일', '폴더ID', '세금계산서 메일', '메모', '대표자명', '사업장 주소', '업태', '종목', '세금계산서 담당자', '이용 제한', '제한 사유', '사업자등록증', '업태·종목(판독)'],
  user: ['이메일', '이름', '연락처', '회사ID', '역할', '상태', '가입일', '최근 로그인', '알림 수신', '약관 동의일', '광고 수신 동의'],
  cert: ['인증ID', '회사ID', '규격', '인증번호', '인증기관', '인증일', '만료일', '다음 심사일(지정)', '심사 구분(지정)', '인증 범위', '등록일', '수정일', '단계(cert/build)', '목표 인증 심사일', '상시 인원', '사업장', '현재 문서 수준'],
  apply: ['신청ID', '회사ID', '인증ID', '심사연도', '구분', '상태', '신청 내용(JSON)', '작성일', '수정일', '작성자', '확정 심사일', 'ST&T 메모', '심사비(원, 인증기관 청구)', '납부 안내(인증기관 계좌 등)', '납부 기한', '납부 상태', '세금계산서(인증기관 발행)', '인증기관(ST&T 지정)'],
  input: ['회사ID', '인증ID', '심사연도', '입력(JSON)', '수정일', '수정자'],
  file: ['파일ID', '회사ID', '인증ID', '심사연도', '분류', '파일명', '크기(byte)', '올린 사람', '올린 날', '종류'],
  log: ['일시', '회사ID', '이메일', '작업', '대상', '내용'],
  session: ['토큰 해시', '이메일', '만료', '생성'],
  pay: ['일시', '회사ID', '요금제', '주기', '금액', '방식', '상태', '주문번호', '비고'],
  alert: ['키', '발송일'],
  svc: ['신청ID', '회사ID', '서비스', '신청일', '신청자', '요청 내용', '상태', 'ST&T 안내', '수정일',
    '견적 금액(원, VAT 별도)', '소요기간', '견적 범위', '지급 조건', '견적 유효기한', '계약 동의(일시·동의자·조건 버전)', '착수 희망일', '결제 방법', '예약 메모', '견적함 항목']
};
const TAB_NAMES = { company: '회사', user: '회원', cert: '인증', input: '입력', file: '파일', log: '이력', session: '세션', pay: '결제', alert: '알림', apply: '심사신청', svc: '서비스신청' };

/* ===================== 진입점 ===================== */
function doGet() {
  return json_({ ok: true, service: 'ST&T care API' });
}

function doPost(e) {
  let out;
  try {
    const q = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    out = route_(q);
  } catch (err) {
    console.error(err && err.stack || err);
    out = { ok: false, message: err && err.userMsg ? err.userMsg : '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' };
  }
  return json_(out);
}

function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function fail_(msg) { const e = new Error(msg); e.userMsg = msg; throw e; }

// 동종업체 배제(2026-12-24 대표님 지시 "컨설턴트라는 단어가 들어간 자체가 안 된다")
// RIVAL_NAME: 회사명에 있으면 NAME_MODE 에 따라 'review'=가입은 받고 'ST&T 확인 중'(관리자 승인 전 회사 정보만), 'block'=가입 불가·기존 회사 이용 제한
// 2026-12-24: (주)동아컨설턴트가 실제로는 지질조사·그라우팅 공사업(정상 고객)으로 확인돼 회사명만으로 막지 않고 확인 보류로 바꿈. 관리자 '승인'=허용.
const NAME_MODE = 'review';
// RIVAL_IND: 업종에만 있으면 'ST&T 확인 중'으로 두고 관리자가 승인 또는 이용 제한
const RIVAL_NAME = /컨설턴트|컨설팅|consult|인증원|인증센터|인증기관|심사원|심사기관|certification|경영지도|품질경영원|행정사/i;
// RIVAL_BIZ: 체험 시작 때 올린 사업자등록증의 업태·종목에 있으면 대표님 승인 대기
const RIVAL_BIZ = /컨설팅|컨설턴트|자문|인증|심사|경영 ?지도|행정사/;
const RIVAL_IND = /컨설팅|컨설턴트|consult|인증 ?대행|인증 ?심사|경영 ?지도|경영 ?자문|행정사/i;
// 확인 중인 회사가 쓸 수 있는 요청(회사 정보 보기·고치기, 로그아웃)
const REVIEW_OK = { 'me': 1, 'auth.logout': 1, 'care.start': 1, 'company.save': 1, 'profile.save': 1, 'log.list': 1 };
function limitOf_(co) {
  if (!co) return '';
  const v = String(co[20] || '');
  if (v === '허용') return '';
  if (v) return v;
  // 'review' 모드에선 가입할 때만 표시하고(저장값), 이미 가입·이용 중인 회사는 회사명만으로 막지 않음
  return NAME_MODE === 'block' && RIVAL_NAME.test(String(co[1] || '')) ? '제한' : '';
}

function route_(q) {
  const a = String(q.action || '');
  if (a === 'auth.start') return authStart_(q);
  if (a === 'auth.verify') return authVerify_(q);
  if (a === 'auth.signup') return authSignup_(q);
  const me = session_(q.token);
  if (!me) return { ok: false, auth: false, message: '로그인이 만료되었습니다. 다시 로그인해 주세요.' };
  const lim = me.admin ? '' : limitOf_(me.co);
  if (lim === '제한') {
    if (a === 'auth.logout') return logout_(me, q);
    return { ok: a === 'me', limit: '제한', blocked: true, user: { email: me.email, name: me.name }, company: { name: me.co[1] },
      message: '이 회사 계정은 이용이 제한되었습니다. 문의: ' + CARE.TEL + ' · contact@stnt.co.kr' };
  }
  if (lim === '확인' && !REVIEW_OK[a]) return { ok: false, limit: '확인', message: '가입 확인 중입니다. ST&T가 영업일 1일 이내에 확인한 뒤 메일로 알려 드리면 바로 이용할 수 있습니다.' };
  const map = {
    'me': meGet_, 'auth.logout': logout_, 'apply.tax': applyTax_, 'company.save': companySave_, 'profile.save': profileSave_,
    'member.invite': memberInvite_, 'member.remove': memberRemove_, 'member.approve': memberApprove_, 'member.owner': memberOwner_,
    'cert.save': certSave_, 'cert.delete': certDelete_,
    'input.get': inputGet_, 'input.save': inputSave_,
    'cert.ocr': certOcr_, 'file.upload': fileUpload_, 'file.list': fileList_, 'file.get': fileGet_, 'file.delete': fileDelete_,
    'pack.save': packSave_, 'log.list': logList_,
    'apply.save': applySave_, 'apply.list': applyList_, 'doc.make': docMake_, 'doc.request': docRequest_, 'admin.apply': adminApply_, 'apply.paid': applyPaid_,
    'plan.request': planRequest_, 'pay.billing': payBilling_,
    'admin.list': adminList_, 'admin.plan': adminPlan_, 'admin.limit': adminLimit_,
    'care.start': careStart_, 'svc.request': svcRequest_, 'admin.svc': adminSvc_, 'svc.book': svcBook_
  };
  if (!map[a]) return { ok: false, message: '알 수 없는 요청입니다.' };
  return map[a](me, q);
}

/* ===================== 저장소 (스프레드시트) ===================== */
// 한 요청 안에서 스프레드시트·탭을 한 번만 엽니다(여러 번 열면 마이페이지가 느려짐).
let PROPS_ = null, SS_ = null; const SH_ = {};
function props_() { return PROPS_ || (PROPS_ = PropertiesService.getScriptProperties()); }
function ss_() {
  if (SS_) return SS_;
  const id = props_().getProperty('SPREADSHEET_ID');
  if (!id) fail_('아직 설치가 끝나지 않았습니다(관리자: setup 실행 필요).');
  return (SS_ = SpreadsheetApp.openById(id));
}
function sh_(k) {
  if (SH_[k]) return SH_[k];
  const ss = ss_();
  let s = ss.getSheetByName(TAB_NAMES[k]);
  if (!s) { s = ss.insertSheet(TAB_NAMES[k]); s.appendRow(TABS[k]); s.setFrozenRows(1); }
  else if (s.getLastColumn() < TABS[k].length) s.getRange(1, 1, 1, TABS[k].length).setValues([TABS[k]]); // 열이 늘어난 탭은 머리글만 보충
  return (SH_[k] = s);
}
function rows_(k) {
  const s = sh_(k), n = s.getLastRow();
  if (n < 2) return [];
  return s.getRange(2, 1, n - 1, TABS[k].length).getValues().map(function (r, i) { r._row = i + 2; return r; });
}
function clean_(v) {
  if (v instanceof Date || typeof v === 'number' || typeof v === 'boolean') return v;
  v = String(v == null ? '' : v).slice(0, 45000);
  return /^[=+\-@\t\r]/.test(v) ? "'" + v : v; // 수식 주입 방지
}
function append_(k, arr) { sh_(k).appendRow(arr.map(clean_)); }
function setRow_(k, row, arr) { sh_(k).getRange(row, 1, 1, arr.length).setValues([arr.map(clean_)]); }
function setCell_(k, row, col, v) { sh_(k).getRange(row, col).setValue(clean_(v)); }
function now_() { return new Date(); }
function ymd_(d) { return d ? Utilities.formatDate(new Date(d), 'Asia/Seoul', 'yyyy-MM-dd') : ''; }
function str_(v, n) { return String(v == null ? '' : v).trim().slice(0, n || 200); }
function lock_(fn) {
  const l = LockService.getScriptLock();
  if (!l.tryLock(15000)) fail_('접속이 많습니다. 잠시 후 다시 시도해 주세요.');
  try { return fn(); } finally { l.releaseLock(); }
}
function log_(cid, email, act, target, detail) {
  try { append_('log', [now_(), cid, email, act, target || '', str_(detail, 500)]); } catch (e) { console.error(e); }
}
function sha_(s) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, s, Utilities.Charset.UTF_8)
    .map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
}
function rand_() { return (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); }
function site_() { return (props_().getProperty('SITE_URL') || 'https://stnt.co.kr/').replace(/\/?$/, '/'); }
function admins_() { return (props_().getProperty('ADMIN_EMAILS') || '').toLowerCase().split(',').map(function (x) { return x.trim(); }).filter(String); }
function validEmail_(e) { return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) && e.length <= 120; }

/* ===================== 로그인 (이메일 인증번호) ===================== */
function authStart_(q) {
  const email = str_(q.email, 120).toLowerCase();
  if (!validEmail_(email)) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  const c = CacheService.getScriptCache(), k = 'otp_' + sha_(email);
  if (c.get(k + '_wait')) return { ok: false, message: '인증번호를 방금 보냈습니다. 1분 뒤에 다시 요청해 주세요.' };
  const hour = +(c.get(k + '_h') || 0);
  if (hour >= 8) return { ok: false, message: '요청이 너무 많습니다. 1시간 뒤에 다시 시도해 주세요.' };
  const code = ('00000' + Math.floor(Math.random() * 1e6)).slice(-6);
  c.put(k, JSON.stringify({ h: sha_(code + email), n: 0 }), CARE.OTP_MIN * 60);
  c.put(k + '_wait', '1', 60);
  c.put(k + '_h', String(hour + 1), 3600);
  mail_(email, '[ST&T 인증 케어] 로그인 인증번호 ' + code,
    '<p>ST&amp;T 인증 케어 로그인 인증번호입니다.</p><p style="font-size:28px;font-weight:800;letter-spacing:4px">' + code + '</p>' +
    '<p>' + CARE.OTP_MIN + '분 안에 입력해 주세요. 직접 요청하지 않았다면 이 메일은 무시하셔도 됩니다.</p>');
  return { ok: true };
}

function authVerify_(q) {
  const email = str_(q.email, 120).toLowerCase(), code = str_(q.code, 6);
  const c = CacheService.getScriptCache(), k = 'otp_' + sha_(email), raw = c.get(k);
  if (!raw) return { ok: false, message: '인증번호가 만료되었습니다. 다시 받아 주세요.' };
  const o = JSON.parse(raw);
  if (o.n >= 5) { c.remove(k); return { ok: false, message: '5번 틀려 인증번호가 취소되었습니다. 다시 받아 주세요.' }; }
  if (o.h !== sha_(code + email)) { o.n++; c.put(k, JSON.stringify(o), CARE.OTP_MIN * 60); return { ok: false, message: '인증번호가 맞지 않습니다.' }; }
  c.remove(k);
  const u = rows_('user').filter(function (r) { return String(r[0]).toLowerCase() === email && r[5] !== '삭제'; })[0];
  if (!u) {
    const ticket = rand_();
    c.put('signup_' + ticket, email, 1800);
    return { ok: true, signup: ticket, email: email };
  }
  if (u[5] === '승인 대기') return { ok: false, message: '회사 관리자의 가입 승인을 기다리고 있습니다. 승인되면 메일로 알려 드립니다.' };
  return lock_(function () {
    if (u[5] === '초대') setCell_('user', u._row, 6, '사용');
    setCell_('user', u._row, 8, now_());
    return { ok: true, token: newSession_(email) };
  });
}

function authSignup_(q) {
  const c = CacheService.getScriptCache(), email = c.get('signup_' + str_(q.ticket, 80));
  if (!email) return { ok: false, message: '인증 시간이 지났습니다. 처음부터 다시 진행해 주세요.' };
  const name = str_(q.name, 40), company = str_(q.company, 80), biz = str_(q.bizNo, 12).replace(/[^0-9]/g, '');
  if (!name || !company) return { ok: false, message: '이름과 회사명을 입력해 주세요.' };
  if (biz.length !== 10) return { ok: false, message: '사업자등록번호 10자리를 확인해 주세요.' };
  if (!q.agreeTerms || !q.agreePrivacy) return { ok: false, message: '이용약관과 개인정보 수집·이용에 동의해 주세요.' };
  if (!q.agreeBiz) return { ok: false, message: '인증·경영 컨설팅업, 인증·심사기관이 아님을 확인해 주세요.' };
  if (NAME_MODE === 'block' && RIVAL_NAME.test(company)) return { ok: false, message: '인증·경영 컨설팅, 인증·심사기관은 가입할 수 없습니다(이용약관 제3조 ③). 착오라면 ' + CARE.TEL + '로 문의해 주세요.' };
  return lock_(function () {
    if (rows_('user').some(function (r) { return String(r[0]).toLowerCase() === email && r[5] !== '삭제'; })) return { ok: false, message: '이미 가입된 이메일입니다. 로그인해 주세요.' };
    // 같은 사업자등록번호 회사가 이미 있으면 새 회사를 만들지 않고 그 회사에 가입 신청(회사 관리자 승인 후 사용)
    const same = biz && rows_('company').filter(function (r) { return String(r[2]).replace(/[^0-9]/g, '') === biz; })[0];
    if (same && limitOf_(same) === '제한') return { ok: false, message: '이 사업자등록번호로는 가입할 수 없습니다. 문의: ' + CARE.TEL };
    if (same) {
      append_('user', [email, name, str_(q.phone, 20), same[0], 'member', '승인 대기', now_(), '', 'Y', now_(), q.agreeMkt ? 'Y' : 'N']);
      log_(same[0], email, '가입 신청', name, '');
      rows_('user').filter(function (u) { return u[3] === same[0] && u[4] === 'owner' && u[5] === '사용'; }).forEach(function (o) {
        mail_(o[0], '[ST&T 인증 케어] ' + name + '님이 ' + same[1] + ' 가입을 신청했습니다',
          '<p>' + esc_(name) + ' (' + esc_(email) + ')님이 같은 사업자등록번호로 가입을 신청했습니다.</p><p>같은 회사 담당자가 맞으면 마이페이지 "회사·구성원"에서 승인해 주세요. 모르는 사람이면 거절하시면 됩니다.</p><p><a href="' + site_() + 'my/#/company">승인하러 가기</a></p>');
      });
      c.remove('signup_' + str_(q.ticket, 80));
      return { ok: true, pending: true, company: same[1] };
    }
    const cid = 'C' + Utilities.formatDate(now_(), 'Asia/Seoul', 'yyMMdd') + rand_().slice(0, 6).toUpperCase();
        const folder = DriveApp.getFolderById(props_().getProperty('ROOT_FOLDER_ID')).createFolder(cid + '_' + company.replace(/[\\/:*?"<>|]/g, ''));
    const rival = RIVAL_IND.test(str_(q.industry, 60)) || RIVAL_NAME.test(company);
    append_('company', [cid, company, biz ? biz.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3') : '', str_(q.industry, 60), str_(q.tel, 20), 'free', '회원', '', '', '', '', now_(), folder.getId(), email, '', '', '', '', '', '',
      rival ? '확인' : '', rival ? '자동 표시: 회사명·업종에 컨설팅·인증 관련 말 포함' : '']);
    append_('user', [email, name, str_(q.phone, 20), cid, 'owner', '사용', now_(), now_(), 'Y', now_(), q.agreeMkt ? 'Y' : 'N']);
    log_(cid, email, '가입', company, '무료 회원');
    c.remove('signup_' + str_(q.ticket, 80));
    notifyAdmin_('[인증 케어] 신규 가입' + (rival ? '(동종업 확인 필요)' : '') + ': ' + company, '<p>' + esc_(company) + ' / ' + esc_(name) + ' / ' + esc_(email) + ' / ' + esc_(str_(q.phone, 20)) + '</p><p>사업자등록번호 ' + esc_(biz) + ' · 업종 ' + esc_(str_(q.industry, 60)) + '</p>' +
      (rival ? '<p><b>회사명·업종에 컨설팅·인증 관련 말이 있어 "가입 확인 중"으로 두었습니다.</b> 회사 정보만 볼 수 있고 인증 케어·서비스 신청은 막혀 있습니다. 마이페이지 관리자 탭 "가입 회사"에서 <b>승인</b> 또는 <b>이용 제한</b>을 눌러 주세요.</p>' : '<p>무료 회원 가입(인증 케어는 시작 전)</p>'));
    return { ok: true, token: newSession_(email) };
  });
}

function newSession_(email) {
  const t = rand_();
  append_('session', [sha_(t), email, new Date(Date.now() + CARE.SESSION_DAYS * 864e5), now_()]);
  return t;
}

function session_(token) {
  token = str_(token, 100);
  if (token.length < 40) return null;
  const h = sha_(token), c = CacheService.getScriptCache(), hit = c.get('ses_' + h);
  let email = hit;
  if (!email) {
    const s = rows_('session').filter(function (r) { return r[0] === h; })[0];
    if (!s || new Date(s[2]) < now_()) return null;
    email = String(s[1]).toLowerCase();
    c.put('ses_' + h, email, 600);
  }
  const u = rows_('user').filter(function (r) { return String(r[0]).toLowerCase() === email && r[5] === '사용'; })[0];
  if (!u) return null;
  const co = rows_('company').filter(function (r) { return r[0] === u[3]; })[0];
  if (!co) return null;
  return { email: email, name: u[1], phone: u[2], cid: u[3], role: u[4], admin: admins_().indexOf(email) > -1, userRow: u, co: co, tokenHash: h };
}

function logout_(me) {
  lock_(function () {
    const s = rows_('session').filter(function (r) { return r[0] === me.tokenHash; })[0];
    if (s) sh_('session').deleteRow(s._row);
  });
  CacheService.getScriptCache().remove('ses_' + me.tokenHash);
  return { ok: true };
}

/* ===================== 요금제·이용 상태 ===================== */
function schema_() {
  const c = CacheService.getScriptCache(), hit = c.get('schema');
  if (hit) return JSON.parse(hit);
  const s = JSON.parse(UrlFetchApp.fetch(site_() + 'care.json', { muteHttpExceptions: true }).getContentText());
  if (!s.guide) s.guide = guide_() || {};
  try { c.put('schema', JSON.stringify(s), 21600); } catch (e) { /* 100KB 넘으면 캐시 생략 */ }
  return s;
}
// 절차서별 할 일 가이드(왜·어떻게·예시·실행 자료)는 공개 저장소·공개 care.json에 두지 않고
// 대표님 드라이브의 JSON 파일 'ST&T 인증 케어 가이드(비공개).json'(스크립트 속성 GUIDE_FILE_ID)에서 읽어 체험·유료 회원에게만 내려줍니다. (2026-12-24)
function guide_() {
  // 속성이 없으면 드라이브에서 파일 이름으로 찾아 속성에 저장합니다(파일 ID는 공개 저장소에 적지 않음).
  try {
    let id = props_().getProperty('GUIDE_FILE_ID');
    if (!id) {
      const it = DriveApp.getFilesByName('ST&T 인증 케어 가이드(비공개).json');
      if (!it.hasNext()) return null;
      id = it.next().getId(); props_().setProperty('GUIDE_FILE_ID', id);
    }
    return JSON.parse(DriveApp.getFileById(id).getBlob().getDataAsString('UTF-8'));
  } catch (e) { console.log('guide 읽기 실패: ' + e); return null; }
}
function plan_(co) {
  if (co[5] === 'free') return { id: 'free', name: '무료 회원', free: true, stds: 0, users: 10, gb: 0, end: '', active: false, status: co[6], cycle: '', method: '' };
  const s = schema_(), id = co[5] === 'trial' ? 'trial' : co[5];
  const p = s.plans.filter(function (x) { return x.id === id; })[0] || { id: 'trial', name: '무료 체험', stds: 1, users: 3, gb: 1 };
  if (id === 'trial') { p.id = 'trial'; p.name = '무료 체험'; p.stds = 1; p.users = 3; p.gb = 1; }
  const end = id === 'trial' ? co[7] : co[8];
  const active = co[6] !== '정지' && (!end || ymd_(end) >= ymd_(now_()));
  return { id: p.id, name: p.name, stds: p.stds, users: p.users, gb: p.gb, end: ymd_(end), active: active, status: co[6], cycle: co[9], method: co[10] };
}
function needActive_(me) {
  if (plan_(me.co).free) fail_('ISO 인증 케어를 먼저 시작해 주세요. 마이페이지 홈에서 14일 무료 체험을 시작할 수 있습니다.');
  if (!plan_(me.co).active) fail_('이용 기간이 끝났습니다. 마이페이지 > 요금제에서 이용을 이어가 주세요. 저장된 자료 보기·내려받기는 계속 가능합니다.');
}
function needOwner_(me) { if (me.role !== 'owner' && !me.admin) fail_('회사 관리자(최초 가입자)만 할 수 있습니다.'); }

/* ===================== 내 정보·회사 ===================== */
function certObj_(r) {
  return { id: r[0], std: r[2], certNo: r[3], body: r[4], issue: ymd_(r[5]), expiry: ymd_(r[6]), nextAudit: ymd_(r[7]), nextType: r[8], scope: r[9], updated: ymd_(r[11]), mode: r[12] === 'build' ? 'build' : 'cert', target: ymd_(r[13]), staff: r[14], sites: r[15], docLevel: r[16] };
}
function meGet_(me) {
  const co = me.co, users = rows_('user').filter(function (r) { return r[3] === me.cid && r[5] !== '삭제'; });
  const certs = rows_('cert').filter(function (r) { return r[1] === me.cid; }).map(certObj_);
  const inputs = {};
  rows_('input').forEach(function (r) { if (r[0] === me.cid) inputs[r[1] + '|' + r[2]] = { updated: ymd_(r[4]), data: safeJSON_(r[3]) }; });
  const used = rows_('file').filter(function (r) { return r[1] === me.cid; }).reduce(function (a, r) { return a + (+r[6] || 0); }, 0);
  return {
    ok: true,
    user: { email: me.email, name: me.name, phone: me.phone, role: me.role, admin: me.admin, notify: me.userRow[8] !== 'N', mkt: me.userRow[10] === 'Y' },
    company: { id: co[0], name: co[1], bizNo: co[2], industry: co[3], tel: co[4], taxEmail: co[13], joined: ymd_(co[11]), ceo: co[15], addr: co[16], bizType: co[17], bizItem: co[18], taxContact: co[19], limit: me.admin ? '' : limitOf_(co), limitSet: String(co[20] || ''), bizUp: !!co[22] },
    plan: plan_(co), used: used,
    members: users.map(function (r) { return { email: r[0], name: r[1], role: r[4], status: r[5], last: ymd_(r[7]) }; }),
    certs: certs, inputs: inputs,
    svcs: rows_('svc').filter(function (r) { return r[1] === me.cid; }).map(svcObj_),
    card: !!props_().getProperty('TOSS_SECRET_KEY'),
    apiVer: CARE.VERSION,
    kb: !plan_(co).free && !limitOf_(co) ? { guide: schema_().guide || {} } : null
  };
}
function safeJSON_(s) { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }

function companySave_(me, q) {
  needOwner_(me);
  return lock_(function () {
    const r = rows_('company').filter(function (x) { return x[0] === me.cid; })[0];
    const biz = str_(q.bizNo, 12).replace(/[^0-9]/g, '');
    if (biz.length !== 10) return { ok: false, message: '사업자등록번호 10자리를 확인해 주세요.' };
    setCell_('company', r._row, 2, str_(q.name, 80) || r[1]);
    setCell_('company', r._row, 3, biz ? biz.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3') : '');
    setCell_('company', r._row, 4, str_(q.industry, 60));
    setCell_('company', r._row, 5, str_(q.tel, 20));
    const tax = str_(q.taxEmail, 120);
    if (tax && !validEmail_(tax)) return { ok: false, message: '세금계산서 메일 주소를 확인해 주세요.' };
    setCell_('company', r._row, 14, tax);
    // 세금계산서 발행 정보(심사비는 인증기관이, 구독료는 ST&T가 이 정보로 발행)
    setCell_('company', r._row, 16, str_(q.ceo, 40)); setCell_('company', r._row, 17, str_(q.addr, 200));
    setCell_('company', r._row, 18, str_(q.bizType, 60)); setCell_('company', r._row, 19, str_(q.bizItem, 100)); setCell_('company', r._row, 20, str_(q.taxContact, 80));
    log_(me.cid, me.email, '회사 정보 수정', '', '');
    return { ok: true };
  });
}
function profileSave_(me, q) {
  return lock_(function () {
    setCell_('user', me.userRow._row, 2, str_(q.name, 40) || me.name);
    setCell_('user', me.userRow._row, 3, str_(q.phone, 20));
    setCell_('user', me.userRow._row, 9, q.notify ? 'Y' : 'N');
    if (q.mkt != null) setCell_('user', me.userRow._row, 11, q.mkt ? 'Y' : 'N'); // 소식·상담 안내(광고) 수신 동의
    return { ok: true };
  });
}
function memberInvite_(me, q) {
  needOwner_(me);
  const email = str_(q.email, 120).toLowerCase();
  if (!validEmail_(email)) return { ok: false, message: '이메일 주소를 확인해 주세요.' };
  return lock_(function () {
    const all = rows_('user'), mine = all.filter(function (r) { return r[3] === me.cid && r[5] !== '삭제'; });
    if (all.some(function (r) { return String(r[0]).toLowerCase() === email && r[5] !== '삭제'; })) return { ok: false, message: '이미 다른 회사 또는 우리 회사에 등록된 이메일입니다.' };
    if (mine.length >= plan_(me.co).users) return { ok: false, message: '현재 요금제의 사용자 수(' + plan_(me.co).users + '명)를 넘었습니다.' };
    append_('user', [email, str_(q.name, 40), '', me.cid, 'member', '초대', now_(), '', 'Y', '', 'N']);
    log_(me.cid, me.email, '구성원 초대', email, '');
    mail_(email, '[ST&T 인증 케어] ' + me.co[1] + ' 인증 관리에 초대되었습니다',
      '<p>' + esc_(me.name) + '님이 ' + esc_(me.co[1]) + '의 ISO 인증 관리 공간에 초대했습니다.</p>' +
      '<p><a href="' + site_() + 'my/">' + site_() + 'my/</a> 에서 이 이메일로 로그인하면 바로 함께 쓸 수 있습니다.</p>');
    return { ok: true };
  });
}
// 가입 신청 승인·거절(회사 관리자)
function memberApprove_(me, q) {
  needOwner_(me);
  const email = str_(q.email, 120).toLowerCase();
  return lock_(function () {
    const all = rows_('user'), r = all.filter(function (x) { return String(x[0]).toLowerCase() === email && x[3] === me.cid && x[5] === '승인 대기'; })[0];
    if (!r) return { ok: false, message: '가입 신청을 찾지 못했습니다.' };
    if (!q.ok) {
      setCell_('user', r._row, 6, '삭제'); log_(me.cid, me.email, '가입 신청 거절', email, '');
      mail_(email, '[ST&T 인증 케어] 가입 신청 결과', '<p>' + esc_(me.co[1]) + ' 관리자가 가입 신청을 승인하지 않았습니다. 회사 담당자가 맞다면 회사 관리자에게 문의해 주세요.</p>');
      return { ok: true };
    }
    const active = all.filter(function (x) { return x[3] === me.cid && (x[5] === '사용' || x[5] === '초대'); }).length;
    if (active >= plan_(me.co).users) return { ok: false, message: '현재 요금제의 사용자 수(' + plan_(me.co).users + '명)를 넘었습니다. 다른 구성원을 정리하거나 요금제를 올려 주세요.' };
    setCell_('user', r._row, 6, '사용'); log_(me.cid, me.email, '가입 신청 승인', email, '');
    mail_(email, '[ST&T 인증 케어] ' + me.co[1] + ' 가입이 승인되었습니다', '<p>이제 이메일 인증번호로 로그인해 회사 인증 자료를 함께 관리할 수 있습니다.</p><p><a href="' + site_() + 'my/">로그인하기</a></p>');
    return { ok: true };
  });
}
// 회사 관리자 넘기기(퇴사·담당 변경). 넘긴 사람은 구성원이 됩니다.
function memberOwner_(me, q) {
  needOwner_(me);
  const email = str_(q.email, 120).toLowerCase();
  if (email === me.email) return { ok: false, message: '이미 회사 관리자입니다.' };
  return lock_(function () {
    const r = rows_('user').filter(function (x) { return String(x[0]).toLowerCase() === email && x[3] === me.cid && x[5] === '사용'; })[0];
    if (!r) return { ok: false, message: '로그인한 적 있는 구성원에게만 넘길 수 있습니다.' };
    setCell_('user', r._row, 5, 'owner'); setCell_('user', me.userRow._row, 5, 'member');
    log_(me.cid, me.email, '회사 관리자 변경', me.email + ' → ' + email, '');
    mail_(email, '[ST&T 인증 케어] ' + me.co[1] + ' 회사 관리자가 되었습니다', '<p>' + esc_(me.name) + '님이 회사 관리자 권한을 넘겼습니다. 구성원 초대·승인·삭제와 회사 정보 수정을 할 수 있습니다.</p>');
    return { ok: true };
  });
}
function memberRemove_(me, q) {
  needOwner_(me);
  const email = str_(q.email, 120).toLowerCase();
  if (email === me.email) return { ok: false, message: '본인은 삭제할 수 없습니다.' };
  return lock_(function () {
    const r = rows_('user').filter(function (x) { return String(x[0]).toLowerCase() === email && x[3] === me.cid && x[5] !== '삭제'; })[0];
    if (!r) return { ok: false, message: '구성원을 찾지 못했습니다.' };
    setCell_('user', r._row, 6, '삭제');
    log_(me.cid, me.email, '구성원 삭제', email, '');
    return { ok: true };
  });
}

/* ===================== 인증 ===================== */
function certSave_(me, q) {
  needActive_(me);
  const c = q.cert || {}, s = schema_();
  if (!s.standards.some(function (x) { return x.id === c.std; })) return { ok: false, message: '규격을 선택해 주세요.' };
  const build = c.mode === 'build';
  if (!build && !/^\d{4}-\d{2}-\d{2}$/.test(c.issue || '')) return { ok: false, message: '인증일(현재 인증서 발급일)을 입력해 주세요.' };
  if (build && !/^\d{4}-\d{2}-\d{2}$/.test(c.target || '')) return { ok: false, message: '목표 인증 심사일(희망 시기)을 입력해 주세요.' };
  return lock_(function () {
    const mine = rows_('cert').filter(function (r) { return r[1] === me.cid; });
    const row = [c.id || '', me.cid, c.std, str_(c.certNo, 60), str_(c.body, 80), build ? '' : c.issue, build ? '' : (c.expiry || ''), c.nextAudit || '', str_(c.nextType, 30), str_(c.scope, 500), '', now_(), build ? 'build' : 'cert', build ? c.target : '', build ? str_(c.staff, 20) : '', build ? str_(c.sites, 200) : '', build ? str_(c.docLevel, 60) : ''];
    const old = c.id && mine.filter(function (r) { return r[0] === c.id; })[0];
    if (old) { row[10] = old[10]; setRow_('cert', old._row, row); log_(me.cid, me.email, '인증 수정', c.std, ''); return { ok: true, id: c.id }; }
    if (mine.length >= plan_(me.co).stds) return { ok: false, message: '현재 요금제에서 관리할 수 있는 규격 수(' + plan_(me.co).stds + '종)를 넘었습니다. 요금제를 올려 주세요.' };
    row[0] = 'K' + rand_().slice(0, 10).toUpperCase(); row[10] = now_();
    append_('cert', row);
    log_(me.cid, me.email, '인증 등록', c.std, c.certNo || '');
    return { ok: true, id: row[0] };
  });
}
function certDelete_(me, q) {
  needOwner_(me);
  return lock_(function () {
    const r = rows_('cert').filter(function (x) { return x[0] === q.id && x[1] === me.cid; })[0];
    if (!r) return { ok: false, message: '인증을 찾지 못했습니다.' };
    sh_('cert').deleteRow(r._row);
    log_(me.cid, me.email, '인증 삭제', r[2], '입력·파일은 보관됨');
    return { ok: true };
  });
}
function myCert_(me, id) {
  const r = rows_('cert').filter(function (x) { return x[0] === id && x[1] === me.cid; })[0];
  if (!r) fail_('인증을 찾지 못했습니다.');
  return r;
}

/* ===================== 연도별 입력 ===================== */
function inputGet_(me, q) {
  myCert_(me, q.certId);
  const r = rows_('input').filter(function (x) { return x[0] === me.cid && x[1] === q.certId && String(x[2]) === String(q.year); })[0];
  return { ok: true, data: r ? safeJSON_(r[3]) : {}, updated: r ? ymd_(r[4]) : '', by: r ? r[5] : '' };
}
function inputSave_(me, q) {
  needActive_(me);
  myCert_(me, q.certId);
  const year = str_(q.year, 4);
  if (!/^\d{4}$/.test(year)) return { ok: false, message: '심사 연도가 잘못되었습니다.' };
  const body = JSON.stringify(q.data || {});
  if (body.length > 45000) return { ok: false, message: '입력 내용이 너무 깁니다. 긴 내용은 파일로 올려 주세요.' };
  return lock_(function () {
    const r = rows_('input').filter(function (x) { return x[0] === me.cid && x[1] === q.certId && String(x[2]) === year; })[0];
    if (r) setRow_('input', r._row, [me.cid, q.certId, year, body, now_(), me.email]);
    else append_('input', [me.cid, q.certId, year, body, now_(), me.email]);
    if (q.section) log_(me.cid, me.email, '입력 저장', year + ' ' + q.certId, q.section);
    return { ok: true, updated: ymd_(now_()) };
  });
}

/* ===================== 파일 보관함 ===================== */
function folder_(me, year) {
  const root = DriveApp.getFolderById(me.co[12]), it = root.getFoldersByName(String(year));
  return it.hasNext() ? it.next() : root.createFolder(String(year));
}
// 인증서 자동 인식: 업로드한 PDF·사진을 구글 문서로 변환(OCR)해 글자를 읽고 CareCalc.parseCert 로 값을 찾습니다.
// 원본 인증서는 고객 자료 폴더에 보관하고, 변환용 임시 문서는 바로 휴지통으로 보냅니다.
function certOcr_(me, q) {
  needActive_(me);
  const name = str_(q.name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'certificate';
  const mime = str_(q.mime, 100);
  if (!/^(application\/pdf|image\/(jpeg|png|gif|bmp|webp))$/.test(mime)) return { ok: false, message: 'PDF 또는 사진(JPG·PNG) 파일을 올려 주세요.' };
  const bytes = Utilities.base64Decode(String(q.b64 || ''));
  if (!bytes.length || bytes.length > CARE.MAX_FILE_MB * 1048576) return { ok: false, message: '파일 하나는 ' + CARE.MAX_FILE_MB + 'MB까지 올릴 수 있습니다.' };
  const saved = storeFile_(me, '', String(new Date().getFullYear()), 'cert', '인증서_' + name, Utilities.newBlob(bytes, mime, name), '인증서 원본');
  let text = '';
  try { text = ocrText_(bytes, mime, name); } catch (e) {
    console.log('cert.ocr 실패: ' + e);
    return { ok: true, fields: {}, fileId: saved.id, message: '인증서 글자를 읽지 못했습니다. 직접 입력해 주세요. (원본은 보관함에 저장했습니다)' };
  }
  const fields = CareCalc.parseCert(text);
  log_(me.cid, me.email, '인증서 자동 인식', name, Object.keys(fields).filter(function (k) { return fields[k]; }).join(','));
  return { ok: true, fields: fields, fileId: saved.id };
}
// 드라이브 OCR(한국어)로 PDF·사진의 글자를 읽습니다. 임시 문서는 바로 지웁니다.
function ocrText_(bytes, mime, name) {
  let tmpId = '';
  try {
    const boundary = 'stt' + rand_().slice(0, 12);
    const meta = JSON.stringify({ name: 'OCR_' + name, mimeType: 'application/vnd.google-apps.document' });
    const head = Utilities.newBlob('--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' + meta + '\r\n--' + boundary + '\r\nContent-Type: ' + mime + '\r\n\r\n').getBytes();
    const tail = Utilities.newBlob('\r\n--' + boundary + '--').getBytes();
    const res = UrlFetchApp.fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&ocrLanguage=ko&fields=id', {
      method: 'post', contentType: 'multipart/related; boundary=' + boundary, payload: head.concat(bytes).concat(tail),
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 300) throw new Error('OCR ' + res.getResponseCode());
    tmpId = JSON.parse(res.getContentText()).id;
    return DocumentApp.openById(tmpId).getBody().getText();
  } finally {
    if (tmpId) try { DriveApp.getFileById(tmpId).setTrashed(true); } catch (e2) { /* 무시 */ }
  }
}
// 사업자등록증 글자에서 '업태' 이후(업태·종목 칸)를 잘라 동종업 여부를 봅니다.
function bizSeg_(text) {
  const t = String(text || '').replace(/\s+/g, ' '), i = t.search(/업\s?태/);
  return i < 0 ? '' : t.slice(i, i + 300).trim();
}

function fileUpload_(me, q) {
  needActive_(me);
  if (q.certId) myCert_(me, q.certId);
  const name = str_(q.name, 120).replace(/[\\/:*?"<>|]/g, '_') || 'file';
  const bytes = Utilities.base64Decode(String(q.b64 || ''));
  if (!bytes.length) return { ok: false, message: '빈 파일입니다.' };
  if (bytes.length > CARE.MAX_FILE_MB * 1048576) return { ok: false, message: '파일 하나는 ' + CARE.MAX_FILE_MB + 'MB까지 올릴 수 있습니다.' };
  if (/\.(exe|bat|cmd|sh|js|vbs|scr|msi|html?)$/i.test(name)) return { ok: false, message: '실행 파일·웹 문서는 올릴 수 없습니다.' };
  const used = rows_('file').filter(function (r) { return r[1] === me.cid; }).reduce(function (a, r) { return a + (+r[6] || 0); }, 0);
  if (used + bytes.length > plan_(me.co).gb * 1073741824) return { ok: false, message: '보관 용량(' + plan_(me.co).gb + 'GB)을 넘었습니다.' };
  return storeFile_(me, q.certId || '', str_(q.year, 4) || String(new Date().getFullYear()), str_(q.cat, 30) || 'etc', name, Utilities.newBlob(bytes, str_(q.mime, 100) || 'application/octet-stream', name), '업로드');
}
function storeFile_(me, certId, year, cat, name, blob, kind) {
  const f = folder_(me, year).createFile(blob.setName(name));
  return lock_(function () {
    append_('file', [f.getId(), me.cid, certId, year, cat, name, f.getSize(), me.email, now_(), kind]);
    log_(me.cid, me.email, kind === '자동 편성' ? '자료 편성' : '파일 올림', name, year + ' ' + cat);
    return { ok: true, id: f.getId() };
  });
}
function fileList_(me, q) {
  const list = rows_('file').filter(function (r) { return r[1] === me.cid && (!q.certId || r[2] === q.certId) && (!q.year || String(r[3]) === String(q.year)); })
    .map(function (r) { return { id: r[0], certId: r[2], year: String(r[3]), cat: r[4], name: r[5], size: +r[6], by: r[7], at: Utilities.formatDate(new Date(r[8]), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), kind: r[9] }; });
  list.sort(function (a, b) { return a.at < b.at ? 1 : -1; });
  return { ok: true, files: list };
}
function myFile_(me, id) {
  const r = rows_('file').filter(function (x) { return x[0] === id && x[1] === me.cid; })[0];
  if (!r) fail_('파일을 찾지 못했습니다.');
  return r;
}
function fileGet_(me, q) {
  const r = myFile_(me, q.id), b = DriveApp.getFileById(r[0]).getBlob();
  log_(me.cid, me.email, '내려받기', r[5], '');
  return { ok: true, name: r[5], mime: b.getContentType(), b64: Utilities.base64Encode(b.getBytes()) };
}
function fileDelete_(me, q) {
  const r = myFile_(me, q.id);
  if (r[7] !== me.email && me.role !== 'owner') return { ok: false, message: '올린 사람이나 회사 관리자만 지울 수 있습니다.' };
  return lock_(function () {
    try { DriveApp.getFileById(r[0]).setTrashed(true); } catch (e) { /* 이미 없음 */ }
    sh_('file').deleteRow(r._row);
    log_(me.cid, me.email, '파일 삭제', r[5], '휴지통 30일 보관');
    return { ok: true };
  });
}
// 화면에서 편성한 심사 대응 자료(HTML)를 PDF 로 바꿔 보관함에 저장
function packSave_(me, q) {
  needActive_(me);
  myCert_(me, q.certId);
  const html = String(q.html || '');
  if (html.length > 1500000) return { ok: false, message: '자료가 너무 큽니다.' };
  const name = str_(q.name, 120).replace(/[\\/:*?"<>|]/g, '_') + '.pdf';
  const pdf = Utilities.newBlob(html, 'text/html', 'pack.html').getAs('application/pdf');
  return storeFile_(me, q.certId, str_(q.year, 4), 'pack', name, pdf, '자동 편성');
}
function logList_(me) {
  const all = rows_('log').filter(function (r) { return r[1] === me.cid; }).slice(-300).reverse();
  return { ok: true, logs: all.map(function (r) { return { at: Utilities.formatDate(new Date(r[0]), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'), email: r[2], act: r[3], target: r[4], detail: r[5] }; }) };
}

/* ===================== 결제 ===================== */
function planPrice_(planId, cycle) {
  const p = schema_().plans.filter(function (x) { return x.id === planId; })[0];
  if (!p) fail_('요금제를 선택해 주세요.');
  return { p: p, amount: cycle === 'year' ? p.year : p.month };
}
// 세금계산서(계좌이체) 신청: 관리자에게 알리고, 입금 확인 후 관리자가 요금제를 켭니다.
function planRequest_(me, q) {
  needOwner_(me);
  const cycle = q.cycle === 'month' ? 'month' : 'year', pr = planPrice_(q.plan, cycle);
  const tax = str_(q.taxEmail, 120) || me.co[13];
  if (!validEmail_(tax)) return { ok: false, message: '세금계산서 받을 메일을 입력해 주세요.' };
  const vat = Math.round(pr.amount * 0.1);
  return lock_(function () {
    setCell_('company', me.co._row, 14, tax);
    append_('pay', [now_(), me.cid, pr.p.id, cycle, pr.amount + vat, '세금계산서', '신청', '', str_(q.memo, 300)]);
    log_(me.cid, me.email, '요금제 신청', pr.p.name, (cycle === 'year' ? '연간' : '월간') + ' ' + (pr.amount + vat) + '원(VAT 포함)');
    notifyAdmin_('[인증 케어] 요금제 신청: ' + me.co[1] + ' ' + pr.p.name,
      '<p>' + esc_(me.co[1]) + ' (' + esc_(me.co[2]) + ') / ' + esc_(me.name) + ' ' + esc_(me.email) + '</p><p>' + pr.p.name + ' ' + (cycle === 'year' ? '연간' : '월간') +
      ' ' + (pr.amount + vat).toLocaleString() + '원(VAT 포함) / 세금계산서 메일 ' + esc_(tax) + '</p><p>입금 확인 후 마이페이지 관리자 탭에서 요금제를 켜 주세요.</p>');
    mail_(me.email, '[ST&T 인증 케어] 요금제 신청이 접수되었습니다',
      '<p>' + esc_(me.co[1]) + ' ' + pr.p.name + ' 요금제(' + (cycle === 'year' ? '연간' : '월간') + ', ' + (pr.amount + vat).toLocaleString() + '원 VAT 포함) 신청을 받았습니다.</p>' +
      '<p>영업일 1일 안에 세금계산서와 입금 계좌를 ' + esc_(tax) + ' 로 보내 드립니다. 입금이 확인되면 바로 이용 기간이 연장됩니다. 문의 ' + CARE.TEL + '</p>');
    return { ok: true };
  });
}
// 토스페이먼츠 자동결제: 화면에서 카드 등록(requestBillingAuth) 후 돌아온 authKey 로 빌링키를 발급하고 첫 결제를 합니다.
function payBilling_(me, q) {
  needOwner_(me);
  const sk = props_().getProperty('TOSS_SECRET_KEY');
  if (!sk) return { ok: false, message: '카드 자동결제는 준비 중입니다. 세금계산서 결제를 이용해 주세요.' };
  const cycle = q.cycle === 'year' ? 'year' : 'month', pr = planPrice_(q.plan, cycle);
  const customerKey = 'stt-' + me.cid;
  const issue = toss_('/v1/billing/authorizations/issue', { authKey: str_(q.authKey, 300), customerKey: customerKey });
  if (!issue.billingKey) return { ok: false, message: '카드 등록에 실패했습니다: ' + (issue.message || '') };
  props_().setProperty('BILL_' + me.cid, issue.billingKey);
  return lock_(function () {
    const r = charge_(me.co, pr.p, cycle, issue.billingKey);
    if (!r.ok) return r;
    setCell_('company', me.co._row, 11, '카드');
    log_(me.cid, me.email, '카드 결제', pr.p.name, r.amount + '원');
    return { ok: true };
  });
}
function charge_(co, p, cycle, billingKey) {
  const amount = Math.round((cycle === 'year' ? p.year : p.month) * 1.1);
  const orderId = 'STT' + co[0] + Utilities.formatDate(now_(), 'Asia/Seoul', 'yyMMddHHmmss');
  const u = rows_('user').filter(function (r) { return r[3] === co[0] && r[4] === 'owner'; })[0];
  const res = toss_('/v1/billing/' + encodeURIComponent(billingKey), {
    customerKey: 'stt-' + co[0], amount: amount, orderId: orderId, orderName: 'ST&T 인증 케어 ' + p.name + (cycle === 'year' ? ' 연간' : ' 월간'),
    customerEmail: u ? u[0] : '', customerName: co[1]
  });
  const ok = res.status === 'DONE';
  append_('pay', [now_(), co[0], p.id, cycle, amount, '카드', ok ? '완료' : '실패', orderId, ok ? (res.receipt && res.receipt.url || '') : (res.message || '')]);
  if (!ok) return { ok: false, message: '결제에 실패했습니다: ' + (res.message || '카드사 응답 없음') };
  extend_(co, p.id, cycle, '카드');
  return { ok: true, amount: amount };
}
function toss_(path, body) {
  const sk = props_().getProperty('TOSS_SECRET_KEY');
  const r = UrlFetchApp.fetch('https://api.tosspayments.com' + path, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true, payload: JSON.stringify(body),
    headers: { Authorization: 'Basic ' + Utilities.base64Encode(sk + ':') }
  });
  try { return JSON.parse(r.getContentText()); } catch (e) { return { message: 'HTTP ' + r.getResponseCode() }; }
}
function extend_(co, planId, cycle, method) {
  const r = rows_('company').filter(function (x) { return x[0] === co[0]; })[0];
  const base = r[8] && ymd_(r[8]) >= ymd_(now_()) ? new Date(r[8]) : now_();
  const end = new Date(base); end.setMonth(end.getMonth() + (cycle === 'year' ? 12 : 1));
  setCell_('company', r._row, 6, planId); setCell_('company', r._row, 7, '이용');
  setCell_('company', r._row, 9, ymd_(end)); setCell_('company', r._row, 10, cycle); setCell_('company', r._row, 11, method);
}

/* ===================== 심사 신청(ST&T 접수 대행) ===================== */
// 고객이 신청서를 작성 → "ST&T에 접수 대행 요청" → 관리자가 인증기관에 접수하고 상태·확정일을 바꾸면 고객 화면·일정이 따라 바뀝니다.
function applyObj_(r) {
  return { id: r[0], certId: r[2], year: String(r[3]), kind: r[4], status: r[5], data: safeJSON_(r[6]), created: ymd_(r[7]), updated: ymd_(r[8]), by: r[9], date: ymd_(r[10]), memo: r[11], fee: r[12], payInfo: r[13], payDue: ymd_(r[14]), paid: r[15], tax: r[16], cb: r[17] };
}
// 인증기관에 전달할 세금계산서 발행 정보(공급받는자). 등록번호·수신 메일은 필수, 나머지는 인증기관 요청 시 필요.
function taxInfo_(co) {
  return [['상호(법인명)', co[1]], ['사업자등록번호', co[2]], ['대표자명', co[15]], ['사업장 주소', co[16]], ['업태', co[17]], ['종목', co[18]], ['세금계산서 받을 메일', co[13]], ['세금계산서 담당자', co[19]]];
}
function taxHtml_(co) {
  return '<table border="1" style="border-collapse:collapse;border-color:#e4e6ec">' + taxInfo_(co).map(function (x) { return '<tr><th align="left" style="padding:4px 8px;background:#f5f6f9">' + esc_(x[0]) + '</th><td style="padding:4px 8px">' + esc_(x[1] || '(미입력)') + '</td></tr>'; }).join('') + '</table>';
}
function applyList_(me, q) {
  return { ok: true, list: rows_('apply').filter(function (r) { return r[1] === me.cid && (!q.certId || r[2] === q.certId); }).map(applyObj_).reverse() };
}
function applySave_(me, q) {
  needActive_(me);
  const cert = myCert_(me, q.certId), d = q.data || {}, s = schema_();
  if (s.apply.kinds.indexOf(d.kind) < 0) return { ok: false, message: '신청 구분을 선택해 주세요.' };
  const body = JSON.stringify(d);
  if (body.length > 20000) return { ok: false, message: '신청 내용이 너무 깁니다.' };
  if (q.submit) {
    const miss = s.apply.fields.filter(function (f) { return f.req && !String(d[f.k] || '').trim(); }).map(function (f) { return f.label; });
    if (miss.length) return { ok: false, message: '필수 항목을 채워 주세요: ' + miss.join(', ') };
    if (!me.co[2] || !me.co[13]) return { ok: false, message: '세금계산서 발행 정보(사업자등록번호·받을 메일)를 회사 정보에 먼저 입력해 주세요. 인증기관이 심사비 세금계산서를 발행할 때 필요합니다.' };
  }
  return lock_(function () {
    const old = q.id && rows_('apply').filter(function (r) { return r[0] === q.id && r[1] === me.cid; })[0];
    if (old && ['작성 중', 'ST&T 제출 요청'].indexOf(old[5]) < 0) return { ok: false, message: '인증기관에 접수된 신청서는 고칠 수 없습니다. 변경은 ST&T에 연락해 주세요.' };
    const status = q.submit ? 'ST&T 제출 요청' : (old ? old[5] : '작성 중');
    const id = old ? old[0] : 'A' + Utilities.formatDate(now_(), 'Asia/Seoul', 'yyMMdd') + rand_().slice(0, 5).toUpperCase();
    const row = [id, me.cid, cert[0], str_(q.year, 4), d.kind, status, body, old ? old[7] : now_(), now_(), me.email, old ? old[10] : '', old ? old[11] : '', old ? old[12] : '', old ? old[13] : '', old ? old[14] : '', old ? old[15] : '', old ? old[16] : '', old ? old[17] : ''];
    if (old) setRow_('apply', old._row, row); else append_('apply', row);
    log_(me.cid, me.email, q.submit ? '심사 신청(접수 대행 요청)' : '신청서 저장', d.kind, id);
    if (q.submit) {
      const std = (s.standards.filter(function (x) { return x.id === cert[2]; })[0] || {}).name || cert[2];
      const rowsHtml = s.apply.fields.map(function (f) { return '<tr><th align="left" style="padding:4px 8px;background:#f5f6f9">' + esc_(f.label) + '</th><td style="padding:4px 8px">' + esc_(d[f.k] || '-').replace(/\n/g, '<br>') + '</td></tr>'; }).join('');
      notifyAdmin_('[인증 케어] 심사 신청 접수 대행 요청: ' + me.co[1] + ' ' + std + ' ' + d.kind,
        '<p>' + esc_(me.co[1]) + ' (' + esc_(me.co[2]) + ') · ' + esc_(me.name) + ' ' + esc_(me.email) + '</p><table border="1" style="border-collapse:collapse;border-color:#e4e6ec">' + rowsHtml + '</table>' +
        '<p><b>세금계산서 발행 정보</b>(접수 시 인증기관에 전달)</p>' + taxHtml_(me.co) +
        '<p>인증기관에 접수한 뒤 마이페이지 관리자 탭에서 상태와 확정 심사일을 바꿔 주세요. 발행 정보를 인증기관에 전달했으면 세금계산서 칸을 "발행 요청함"으로 바꿔 주세요. 신청 ID ' + id + '</p>');
      mail_(me.email, '[ST&T 인증 케어] ' + std + ' ' + d.kind + ' 신청을 받았습니다',
        '<p>' + esc_(me.co[1]) + '의 ' + esc_(std) + ' ' + esc_(d.kind) + ' 신청서를 받았습니다. ST&amp;T가 심사비 견적과 심사 일정을 안내하고 접수를 대행합니다. 일정이 확정되면 마이페이지와 메일로 알려 드립니다.</p><p>희망 심사일: ' + esc_(d.want || '-') + '</p>');
    }
    return { ok: true, id: id, status: status };
  });
}
function adminApply_(me, q) {
  if (!me.admin) return { ok: false, message: '관리자만 할 수 있습니다.' };
  const s = schema_();
  if (s.apply.status.indexOf(q.status) < 0) return { ok: false, message: '상태를 선택해 주세요.' };
  return lock_(function () {
    const r = rows_('apply').filter(function (x) { return x[0] === q.id; })[0];
    if (!r) return { ok: false, message: '신청서를 찾지 못했습니다.' };
    setCell_('apply', r._row, 6, q.status); setCell_('apply', r._row, 9, now_());
    if (q.date) setCell_('apply', r._row, 11, q.date);
    if (q.memo != null) setCell_('apply', r._row, 12, str_(q.memo, 500));
    // 심사비는 고객이 인증기관에 직접 납부: ST&T는 인증기관 청구 금액·계좌·기한만 안내
    if (q.fee != null) setCell_('apply', r._row, 13, String(q.fee).replace(/[^0-9]/g, ''));
    if (q.payInfo != null) setCell_('apply', r._row, 14, str_(q.payInfo, 300));
    if (q.payDue != null) setCell_('apply', r._row, 15, q.payDue);
    if (q.cb != null) setCell_('apply', r._row, 18, str_(q.cb, 80)); // 인증기관은 ST&T가 지정(고객에게 묻지 않음)
    if (q.fee && !r[15]) setCell_('apply', r._row, 16, '납부 대기');
    const taxSt = ['', '발행 요청함', '발행됨'].indexOf(q.tax) > -1 && String(r[16] || '').indexOf('수령 확인') !== 0 ? q.tax : null;
    if (taxSt != null && taxSt !== r[16]) setCell_('apply', r._row, 17, taxSt);
    // 일정 확정 → 인증의 다음 심사일·구분을 확정일로 바꿔 할 일·알림을 다시 계산
    if (q.status === '일정 확정' && /^\d{4}-\d{2}-\d{2}$/.test(q.date || '')) {
      const c = rows_('cert').filter(function (x) { return x[0] === r[2]; })[0];
      if (c) { setCell_('cert', c._row, 8, q.date); setCell_('cert', c._row, 9, String(r[4]).replace(/\(.*\)/, '')); }
    }
    // 고객 입력 데이터의 신청 상태도 맞춤(할 일 완료 판정에 씀)
    const inp = rows_('input').filter(function (x) { return x[0] === r[1] && x[1] === r[2] && String(x[2]) === String(r[3]); })[0];
    if (inp) { const d = safeJSON_(inp[3]); d._apply = { id: r[0], kind: r[4], status: q.status }; setCell_('input', inp._row, 4, JSON.stringify(d)); }
    log_(r[1], me.email, '심사 신청 상태 변경', r[4], q.status + (q.date ? ' ' + q.date : ''));
    const to = rows_('user').filter(function (u) { return u[3] === r[1] && u[4] === 'owner' && u[5] === '사용'; })[0];
    if (to) mail_(to[0], '[ST&T 인증 케어] 심사 신청 진행 상황: ' + q.status,
      '<p>' + esc_(r[4]) + ' 신청이 <b>' + esc_(q.status) + '</b> 단계가 되었습니다.' + (q.date ? ' 심사일: <b>' + esc_(q.date) + '</b>' : '') + '</p>' + (q.memo ? '<p>' + esc_(q.memo) + '</p>' : '') +
      (q.fee ? '<p><b>심사비 안내</b>(ST&amp;T 견적, 심사 기관에 직접 납부): ' + Number(String(q.fee).replace(/[^0-9]/g, '')).toLocaleString() + '원 · ' + esc_(q.payInfo || '') + (q.payDue ? ' · 기한 ' + esc_(q.payDue) : '') + '<br>입금자명은 회사 상호로 해 주세요. 납부 후 마이페이지에서 "납부 완료 알리기"를 눌러 주세요.</p>' +
       '<p><b>세금계산서</b>: 심사비 세금계산서는 인증기관(공급자)이 귀사(공급받는자) 앞으로 발행합니다. ST&amp;T가 접수 때 아래 발행 정보를 인증기관에 전달했습니다. 받으신 뒤 마이페이지 증빙 파일에 올리고 "세금계산서 받음"을 눌러 주세요. ST&amp;T 인증 케어 구독료 세금계산서(공급자 에스티앤티 주식회사)와는 별개입니다.</p>' + taxHtml_(rows_('company').filter(function (c) { return c[0] === r[1]; })[0] || []) : '') +
      (q.tax === '발행됨' && taxSt === '발행됨' ? '<p><b>인증기관이 심사비 세금계산서를 발행했다고 알려 왔습니다.</b> 받으신 메일함(' + esc_((rows_('company').filter(function (c) { return c[0] === r[1]; })[0] || [])[13] || '') + ')을 확인해 주세요.</p>' : '') +
      '<p><a href="' + site_() + 'my/">마이페이지에서 확인하기</a></p>');
    return { ok: true };
  });
}
// 고객: 세금계산서 받음(op 'ok') / 못 받음·ST&T에 확인 요청(op 'ask')
function applyTax_(me, q) {
  return lock_(function () {
    const r = rows_('apply').filter(function (x) { return x[0] === q.id && x[1] === me.cid; })[0];
    if (!r) return { ok: false, message: '신청서를 찾지 못했습니다.' };
    if (q.op === 'ok') {
      setCell_('apply', r._row, 17, '수령 확인(고객 ' + ymd_(now_()) + ')');
      log_(me.cid, me.email, '심사비 세금계산서 수령 확인', r[4], '');
    } else {
      setCell_('apply', r._row, 17, '확인 요청(고객 ' + ymd_(now_()) + ')');
      log_(me.cid, me.email, '심사비 세금계산서 확인 요청', r[4], str_(q.memo, 200));
      notifyAdmin_('[인증 케어] 심사비 세금계산서 확인 요청: ' + me.co[1],
        '<p>' + esc_(r[4]) + ' · ' + esc_(r[12]) + '원 · 납부 ' + esc_(r[15]) + '</p><p>고객 메모: ' + esc_(str_(q.memo, 200) || '-') + '</p><p>인증기관에 발행 여부를 확인하고, 아래 정보로 재발행을 요청해 주세요.</p>' + taxHtml_(me.co));
    }
    return { ok: true };
  });
}
function applyPaid_(me, q) {
  return lock_(function () {
    const r = rows_('apply').filter(function (x) { return x[0] === q.id && x[1] === me.cid; })[0];
    if (!r) return { ok: false, message: '신청서를 찾지 못했습니다.' };
    setCell_('apply', r._row, 16, '납부 완료(고객 확인 ' + ymd_(now_()) + ')');
    log_(me.cid, me.email, '심사비 납부 완료 표시', r[4], r[12] ? r[12] + '원' : '');
    notifyAdmin_('[인증 케어] 심사비 납부 완료 표시: ' + me.co[1], '<p>' + esc_(r[4]) + ' · ' + esc_(r[12]) + '원 · 이체확인증은 고객 보관함(증빙 파일)을 확인해 주세요.</p>');
    return { ok: true };
  });
}

/* ===================== 신규 구축: 절차서 맞춤 초안 ===================== */
function docMake_(me, q) {
  needActive_(me);
  const cert = myCert_(me, q.certId), s = schema_();
  const doc = (s.docs || []).filter(function (x) { return x.code === q.code && x.tpl; })[0];
  if (!doc) return { ok: false, message: '이 문서는 맞춤 초안이 없습니다. "작성 지원 요청"을 눌러 주세요.' };
  const fid = props_().getProperty('TEMPLATE_FOLDER_ID');
  if (!fid) return { ok: false, message: '표준 절차서 원본이 아직 연결되지 않았습니다(관리자: TEMPLATE_FOLDER_ID).' };
  const it = DriveApp.getFolderById(fid).getFilesByType(MimeType.GOOGLE_DOCS);
  let src = null;
  while (it.hasNext()) { const f = it.next(); if (f.getName().indexOf(doc.code) === 0) { src = f; break; } }
  if (!src) return { ok: false, message: doc.code + ' 원본을 찾지 못했습니다. ST&T에 문의해 주세요.' };
  const year = str_(q.year, 4) || String(new Date().getFullYear());
  const name = me.co[1] + '_' + doc.code + '_' + doc.name.replace(/[\\/:*?"<>|]/g, '') + '_초안';
  const copy = src.makeCopy(name, folder_(me, year));
  const d = DocumentApp.openById(copy.getId());
  const inp = rows_('input').filter(function (x) { return x[0] === me.cid && x[1] === cert[0] && String(x[2]) === year; })[0];
  const basic = (inp ? safeJSON_(inp[3]).basic : null) || {};
  const map = { '{{회사명}}': me.co[1], '{{인증범위}}': basic.scope || cert[9] || '', '{{경영시스템책임자}}': basic.mr || '', '{{품질책임자}}': basic.mr || '', '{{제정일}}': ymd_(now_()) };
  [d.getBody(), d.getHeader(), d.getFooter()].forEach(function (part) { if (part) Object.keys(map).forEach(function (k) { if (map[k]) part.replaceText(k.replace(/[{}]/g, '\\$&'), map[k]); }); });
  d.saveAndClose();
  const docx = UrlFetchApp.fetch('https://docs.google.com/document/d/' + copy.getId() + '/export?format=docx', { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } }).getBlob();
  copy.setTrashed(true);
  return storeFile_(me, cert[0], year, '_docs', name + '.docx', docx, '절차서 초안');
}
function docRequest_(me, q) {
  const cert = myCert_(me, q.certId), s = schema_();
  const doc = (s.docs || []).filter(function (x) { return x.code === q.code; })[0];
  if (!doc) return { ok: false, message: '문서를 찾지 못했습니다.' };
  log_(me.cid, me.email, '문서 작성 지원 요청', doc.code, doc.name);
  notifyAdmin_('[인증 케어] 문서 작성 지원 요청: ' + me.co[1] + ' ' + doc.name, '<p>' + esc_(me.co[1]) + ' · ' + esc_(cert[2]) + ' · ' + esc_(doc.code + ' ' + doc.name) + ' · 요청자 ' + esc_(me.name + ' ' + me.email) + '</p>');
  return { ok: true };
}

/* ===================== 무료 회원 허브: 인증 케어 시작·서비스 신청 ===================== */
// ISO 인증 케어 체험 시작: 사업자등록증을 받아 업태·종목을 읽고, 컨설팅·인증 관련이거나 읽지 못하면 대표님 승인 대기 (2026-12-24)
function trialOn_(row, cid, by, extra) {
  const end = new Date(Date.now() + CARE.TRIAL_DAYS * 864e5);
  setCell_('company', row, 6, 'trial'); setCell_('company', row, 7, '체험'); setCell_('company', row, 8, ymd_(end));
  log_(cid, by, '인증 케어 시작', '무료 체험 ' + CARE.TRIAL_DAYS + '일', extra || '');
  return ymd_(end);
}
function bizLink_(id) { return id ? 'https://drive.google.com/file/d/' + id + '/view' : ''; }
function careStart_(me, q) {
  if (!plan_(me.co).free) return { ok: true, already: true };
  if (String(me.co[20] || '') !== '허용') {
    const mime = str_(q.mime, 100), name = (str_(q.name, 120) || 'biz').replace(/[\\/:*?"<>|]/g, '_');
    if (!q.b64) return { ok: false, needBiz: true, message: '사업자등록증(PDF·사진)을 올려 주세요.' };
    if (!/^(application\/pdf|image\/(jpeg|png|gif|bmp|webp))$/.test(mime)) return { ok: false, message: '사업자등록증은 PDF 또는 사진(JPG·PNG)으로 올려 주세요.' };
    const bytes = Utilities.base64Decode(String(q.b64));
    if (!bytes.length || bytes.length > CARE.MAX_FILE_MB * 1048576) return { ok: false, message: '파일은 ' + CARE.MAX_FILE_MB + 'MB까지 올릴 수 있습니다.' };
    const saved = storeFile_(me, '', String(new Date().getFullYear()), 'biz', '사업자등록증_' + name, Utilities.newBlob(bytes, mime, name), '사업자등록증');
    let seg = '';
    try { seg = bizSeg_(ocrText_(bytes, mime, name)); } catch (e) { console.log('biz ocr 실패: ' + e); }
    const hold = !seg || RIVAL_BIZ.test(seg);
    return lock_(function () {
      const r = rows_('company').filter(function (x) { return x[0] === me.cid; })[0];
      setCell_('company', r._row, 23, saved.id); setCell_('company', r._row, 24, seg || '(읽지 못함)');
      const who = '<p>' + esc_(r[1]) + ' (사업자등록번호 ' + esc_(r[2]) + ') / ' + esc_(me.name) + ' / ' + esc_(me.email) + '</p><p>등록증 판독: ' + esc_(seg || '업태·종목을 읽지 못함') + '<br><a href="' + bizLink_(saved.id) + '">사업자등록증 보기</a></p>';
      if (hold) {
        setCell_('company', r._row, 21, '확인'); setCell_('company', r._row, 22, seg ? '등록증 업태·종목에 컨설팅·인증 관련 말' : '등록증 업태·종목을 읽지 못함');
        log_(me.cid, me.email, '인증 케어 체험 신청', '사업자등록증 확인 대기', seg);
        notifyAdmin_('[인증 케어] 체험 승인 필요: ' + r[1], who + '<p>마이페이지 관리자 탭 "가입 회사"에서 <b>승인</b>(체험 바로 시작) 또는 <b>이용 제한</b>을 눌러 주세요.</p>');
        return { ok: true, review: true, message: '사업자등록증을 받았습니다. ST&T가 영업일 1일 이내에 확인한 뒤 체험을 열어 드리고 메일로 알려 드립니다.' };
      }
      const was = limitOf_(r) === '확인'; // 회사명·업종으로 보류됐던 회사도 등록증 업태·종목이 깨끗하면 통과
      if (was) { setCell_('company', r._row, 21, '허용'); setCell_('company', r._row, 22, '사업자등록증 업태·종목 판독 통과 · ' + ymd_(now_())); }
      const end = trialOn_(r._row, me.cid, me.email, seg);
      notifyAdmin_('[인증 케어] 체험 시작' + (was ? '(등록증 확인으로 보류 해제)' : '') + ': ' + r[1], who + '<p>체험 종료일 ' + end + '</p>' + (was ? '<p>동종업이 맞으면 관리자 탭에서 "이용 제한"을 눌러 주세요.</p>' : ''));
      return { ok: true, trialEnd: end };
    });
  }
  return lock_(function () {
    const end = trialOn_(me.co._row, me.cid, me.email, '관리자 허용 회사');
    notifyAdmin_('[인증 케어] 체험 시작: ' + me.co[1], '<p>' + esc_(me.co[1]) + ' / ' + esc_(me.name) + ' / ' + esc_(me.email) + '</p><p>체험 종료일 ' + end + '</p>');
    return { ok: true, trialEnd: end };
  });
}
function svcObj_(r) {
  return { id: r[0], svc: r[2], at: ymd_(r[3]), memo: r[5], status: r[6], note: r[7], updated: ymd_(r[8]),
    amount: r[9] === '' || r[9] == null ? '' : Number(r[9]) || 0, period: r[10] || '', scope: r[11] || '', terms: r[12] || '', valid: ymd_(r[13]),
    agreed: r[14] || '', start: ymd_(r[15]), pay: r[16] || '', bookMemo: r[17] || '', items: r[18] || '' };
}
function svcName_(id) { const x = ((schema_().hub || {}).services || []).filter(function (s) { return s.id === id; })[0]; return x ? x.name : ''; }
function svcRequest_(me, q) {
  const name = svcName_(q.svc);
  if (!name) return { ok: false, message: '서비스를 선택해 주세요.' };
  const memo = str_(q.memo, 2000), items = str_(q.items, 1000); // items: 홈 견적함에서 담은 서비스(쉼표 구분)
  return lock_(function () {
    const open = !items && rows_('svc').filter(function (r) { return r[1] === me.cid && r[2] === q.svc && r[6] !== '완료' && r[6] !== '보류'; })[0];
    if (open) return { ok: false, message: '이미 신청한 서비스입니다. 아래 진행 현황에서 확인해 주세요.' };
    const id = 'S' + rand_().slice(0, 10).toUpperCase(), co = me.co;
    append_('svc', [id, me.cid, q.svc, now_(), me.email, memo, '신청 접수', '', now_(), '', '', '', '', '', '', '', '', '', items]);
    log_(me.cid, me.email, '서비스 신청', name, memo.slice(0, 200));
    notifyAdmin_('[마이페이지] 서비스 신청: ' + co[1] + ' · ' + name,
      '<p><b>' + esc_(name) + '</b>' + (items ? '<br>견적함: ' + esc_(items) : '') + '</p><p><b>약속: 영업일 1일 이내 소요기간·견적 회신</b> (관리자 탭에서 견적 금액·기간·범위 입력 → 고객 마이페이지·메일 반영)</p><p>' + esc_(co[1]) + ' (사업자등록번호 ' + esc_(co[2]) + ' · 업종 ' + esc_(co[3]) + ' · 대표전화 ' + esc_(co[4]) + ')</p>' +
      '<p>신청자 ' + esc_(me.name) + ' · ' + esc_(me.email) + ' · ' + esc_(me.phone || '') + '</p><p>요청 내용: ' + esc_(memo || '(없음)').replace(/\n/g, '<br>') + '</p>' +
      '<p>마이페이지 관리자 탭에서 상태(견적 안내·진행 중 등)와 안내 문구를 넣으면 고객 화면과 메일에 반영됩니다.</p>');
    mail_(me.email, '[ST&T] ' + name + ' 신청을 받았습니다',
      '<p>' + esc_(me.name) + '님, ' + esc_(co[1]) + '의 <b>' + esc_(name) + '</b> 상담·견적 신청을 받았습니다.</p>' + (items ? '<p>요청 서비스: ' + esc_(items) + '</p>' : '') + '<p>ST&amp;T 컨설턴트가 직접 검토해 <b>영업일 1일 이내에 소요기간과 견적서</b>를 마이페이지와 메일로 보내 드립니다. 견적을 확인한 뒤 마이페이지에서 간이계약 동의와 착수 예약까지 할 수 있습니다. 신청만으로 계약이나 결제가 되지 않습니다.</p>' +
      '<p>진행 현황은 <a href="' + site_() + 'my/">마이페이지</a> 홈에서 볼 수 있습니다.</p>');
    return { ok: true, id: id };
  });
}
function adminSvc_(me, q) {
  if (!me.admin) return { ok: false, message: '관리자만 할 수 있습니다.' };
  const st = ((schema_().hub || {}).status || []);
  if (st.indexOf(q.status) < 0) return { ok: false, message: '상태를 선택해 주세요.' };
  return lock_(function () {
    const r = rows_('svc').filter(function (x) { return x[0] === q.id; })[0];
    if (!r) return { ok: false, message: '신청을 찾지 못했습니다.' };
    const amount = String(q.amount == null ? '' : q.amount).replace(/[^0-9]/g, '');
    let status = q.status;
    if (amount && status === '신청 접수') status = '견적 안내'; // 견적 금액을 넣으면 자동으로 '견적 안내'
    const quoteNew = !!amount && String(r[9]) !== amount;
    const changed = r[6] !== status || r[7] !== str_(q.note, 1000) || quoteNew;
    setCell_('svc', r._row, 7, status); setCell_('svc', r._row, 8, str_(q.note, 1000)); setCell_('svc', r._row, 9, now_());
    if (q.amount != null) {
      setCell_('svc', r._row, 10, amount ? Number(amount) : ''); setCell_('svc', r._row, 11, str_(q.period, 100)); setCell_('svc', r._row, 12, str_(q.scope, 1500));
      setCell_('svc', r._row, 13, str_(q.terms, 300)); setCell_('svc', r._row, 14, str_(q.valid, 10));
    }
    q.status = status;
    log_(r[1], me.email, '서비스 신청 상태 변경', svcName_(r[2]), q.status);
    if (changed && q.notify !== false) {
      const co = rows_('company').filter(function (c) { return c[0] === r[1]; })[0];
      mail_(r[4], '[ST&T] ' + svcName_(r[2]) + ' 진행 현황: ' + q.status,
        '<p>' + esc_(co ? co[1] : '') + '의 <b>' + esc_(svcName_(r[2])) + '</b> 신청 상태가 <b>' + esc_(q.status) + '</b>(으)로 바뀌었습니다.</p>' +
        (q.note ? '<p>ST&amp;T 안내: ' + esc_(q.note) + '</p>' : '') +
        (quoteNew ? '<p><b>견적: ' + Number(amount).toLocaleString('ko-KR') + '원(부가세 별도)</b>' + (q.period ? ' · 소요기간 ' + esc_(q.period) : '') + (q.valid ? ' · 유효기한 ' + esc_(q.valid) : '') + '<br>마이페이지에서 견적 범위를 확인하고, 간이계약 동의와 착수일·결제 방법을 선택해 예약하실 수 있습니다.</p>' : '') +
        (status === '착수 확정' ? '<p>착수가 확정되었습니다. 결제 안내(세금계산서·계좌 또는 결제 링크)는 담당자가 따로 보내 드립니다.</p>' : '') +
        '<p><a href="' + site_() + 'my/">마이페이지에서 보기</a></p>');
    }
    return { ok: true };
  });
}

// 견적 확인 후 고객이 간이계약 조건에 전자 동의하고 착수 희망일·결제 방법을 골라 예약 (2026-12-19)
function svcBook_(me, q) {
  const hub = schema_().hub || {}, ct = hub.contract || {}, pays = hub.pay_methods || [];
  if (q.agree !== true) return { ok: false, message: '간이계약 조건에 동의해 주세요.' };
  if (pays.indexOf(q.pay) < 0) return { ok: false, message: '결제 방법을 선택해 주세요.' };
  const start = str_(q.start, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || start < ymd_(new Date())) return { ok: false, message: '착수 희망일을 오늘 이후로 선택해 주세요.' };
  return lock_(function () {
    const r = rows_('svc').filter(function (x) { return x[0] === q.id && x[1] === me.cid; })[0];
    if (!r) return { ok: false, message: '신청을 찾지 못했습니다.' };
    if (r[6] !== '견적 안내' || r[9] === '') return { ok: false, message: '견적을 받은 신청만 예약할 수 있습니다.' };
    if (r[13] && ymd_(r[13]) < ymd_(new Date())) return { ok: false, message: '견적 유효기한이 지났습니다. 다시 견적을 요청해 주세요.' };
    const rec = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm:ss') + ' · ' + me.name + ' <' + me.email + '> · ' +
      (ct.title || '간이 계약 조건') + ' ' + (ct.version || '') + ' · 견적 ' + r[9] + '원';
    setCell_('svc', r._row, 7, '계약·예약 접수'); setCell_('svc', r._row, 9, now_());
    setCell_('svc', r._row, 15, rec); setCell_('svc', r._row, 16, start); setCell_('svc', r._row, 17, q.pay); setCell_('svc', r._row, 18, str_(q.memo, 1000));
    const name = svcName_(r[2]), co = me.co, amt = Number(r[9]).toLocaleString('ko-KR');
    log_(me.cid, me.email, '간이계약 동의·착수 예약', name, rec);
    notifyAdmin_('[마이페이지] 계약 동의·착수 예약: ' + co[1] + ' · ' + name,
      '<p>' + esc_(co[1]) + '가 견적 ' + amt + '원(부가세 별도)에 간이계약 동의했습니다.</p><p>착수 희망일 ' + esc_(start) + ' · 결제 방법 ' + esc_(q.pay) + '</p>' +
      '<p>요청: ' + esc_(str_(q.memo, 1000) || '(없음)') + '</p><p>세금계산서 메일: ' + esc_(co[13] || '') + '</p>' +
      '<p>관리자 탭에서 상태를 "착수 확정"으로 바꾸면 고객에게 메일이 갑니다.</p>');
    mail_(me.email, '[ST&T] ' + name + ' 계약 동의·착수 예약을 받았습니다',
      '<p>' + esc_(me.name) + '님, ' + esc_(co[1]) + '의 <b>' + esc_(name) + '</b> 착수 예약을 받았습니다.</p>' +
      '<p>견적 ' + amt + '원(부가세 별도)' + (r[10] ? ' · 소요기간 ' + esc_(r[10]) : '') + '<br>착수 희망일 ' + esc_(start) + ' · 결제 방법 ' + esc_(q.pay) + '</p>' +
      '<p>동의 기록: ' + esc_(rec) + '</p><p>ST&amp;T가 착수 일정을 확정하면 결제 안내와 함께 알려 드립니다. 착수 확정 전에는 비용 없이 취소할 수 있습니다.</p>' +
      '<p><a href="' + site_() + 'my/">마이페이지에서 보기</a></p>');
    return { ok: true };
  });
}

/* ===================== 관리자 ===================== */
function adminList_(me) {
  if (!me.admin) return { ok: false, message: '관리자만 볼 수 있습니다.' };
  const users = rows_('user'), certs = rows_('cert'), pays = rows_('pay');
  return {
    ok: true, apiVer: CARE.VERSION,
    companies: rows_('company').map(function (r) {
      const own = users.filter(function (u) { return u[3] === r[0] && u[4] === 'owner'; })[0];
      return { id: r[0], name: r[1], bizNo: r[2], plan: r[5], status: r[6], trialEnd: ymd_(r[7]), end: ymd_(r[8]), cycle: r[9], method: r[10], joined: ymd_(r[11]),
        owner: own ? own[1] + ' ' + own[0] : '', taxEmail: r[13], ceo: r[15], addr: r[16], bizType: r[17], bizItem: r[18], taxContact: r[19], industry: r[3], limit: limitOf_(r), limitSet: r[20] || '', bizFile: bizLink_(r[22]), bizText: r[23] || '', limitWhy: r[21] || '', certs: certs.filter(function (c) { return c[1] === r[0]; }).map(function (c) { return c[2]; }).join(', ') };
    }),
    requests: pays.filter(function (p) { return p[6] === '신청'; }).map(function (p) { return { at: ymd_(p[0]), cid: p[1], plan: p[2], cycle: p[3], amount: p[4], row: p._row }; }),
    svcs: rows_('svc').filter(function (r) { return r[6] !== '완료' || ymd_(r[8]) >= ymd_(new Date(Date.now() - 30 * 864e5)); }).map(function (r) { const o = svcObj_(r); o.cid = r[1]; o.by = r[4]; return o; }),
    applies: rows_('apply').filter(function (a) { return a[5] !== '작성 중' && a[5] !== '취소' && (a[5] !== '심사 완료' || (a[12] && String(a[16] || '').indexOf('수령 확인') !== 0)); }).map(function (a) {
      const o = applyObj_(a), c = certs.filter(function (x) { return x[0] === a[2]; })[0]; o.cid = a[1]; o.std = c ? c[2] : ''; return o; })
  };
}
function adminPlan_(me, q) {
  if (!me.admin) return { ok: false, message: '관리자만 할 수 있습니다.' };
  return lock_(function () {
    const r = rows_('company').filter(function (x) { return x[0] === q.cid; })[0];
    if (!r) return { ok: false, message: '회사를 찾지 못했습니다.' };
    if (q.op === 'stop') { setCell_('company', r._row, 7, '정지'); }
    else {
      planPrice_(q.plan, q.cycle);
      extend_(r, q.plan, q.cycle === 'month' ? 'month' : 'year', '세금계산서');
      if (q.payRow) setCell_('pay', +q.payRow, 7, '완료');
    }
    log_(r[0], me.email, '관리자 요금제 변경', q.plan || '', q.op || '연장');
    return { ok: true };
  });
}

// 동종업체 이용 제한·해제·가입 승인 (2026-12-24 대표님 지시). 자료는 지우지 않고 로그인 후 화면만 막습니다.
function adminLimit_(me, q) {
  if (!me.admin) return { ok: false, message: '관리자만 할 수 있습니다.' };
  const op = { block: '제한', review: '확인', clear: '', allow: '허용' }[q.op];
  if (op == null) return { ok: false, message: '알 수 없는 작업입니다.' };
  return lock_(function () {
    const r = rows_('company').filter(function (x) { return x[0] === q.cid; })[0];
    if (!r) return { ok: false, message: '회사를 찾지 못했습니다.' };
    if (r[0] === me.cid) return { ok: false, message: 'ST&T 회사 계정은 제한할 수 없습니다.' };
    const before = limitOf_(r), why = str_(q.why, 300) || (op === '제한' ? '동종업(인증·경영 컨설팅 등) 이용 제한' : op === '허용' ? '관리자 예외 허용' : op === '' ? '관리자 승인' : '관리자 확인 요청');
    setCell_('company', r._row, 21, op); setCell_('company', r._row, 22, why + ' · ' + me.email + ' · ' + ymd_(now_()));
    log_(r[0], me.email, '관리자 이용 상태 변경', op || '정상', why);
    if (before && !limitOf_(Object.assign(r.slice(), { 20: op }))) { // 확인 중 → 승인되면 가입자에게 알림(등록증을 낸 회사는 체험도 바로 시작)
      const trial = r[22] && r[5] === 'free' ? trialOn_(r._row, r[0], me.email, '관리자 승인') : '';
      rows_('user').filter(function (u) { return u[3] === r[0] && u[5] === '사용'; }).forEach(function (u) {
        mail_(u[0], '[ST&T] 마이페이지 확인이 끝났습니다', '<p>' + esc_(r[1]) + '의 확인이 끝났습니다. ' + (trial ? '<b>ISO 인증 케어 14일 무료 체험이 시작되었습니다</b>(종료일 ' + trial + '). ' : '이제 ISO 인증 케어와 서비스 상담·견적 신청을 이용할 수 있습니다.') + '</p><p><a href="' + site_() + 'my/">마이페이지 열기</a></p>');
      });
    }
    return { ok: true };
  });
}

/* ===================== 메일 ===================== */
function esc_(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function mail_(to, subject, body) {
  const html = '<div style="font-family:Pretendard,\'Malgun Gothic\',sans-serif;font-size:14px;line-height:1.7;color:#141421;max-width:640px">' + body +
    '<hr style="border:0;border-top:1px solid #e4e6ec;margin:24px 0"><p style="color:#7a7c8c;font-size:12px">' + CARE.BRAND + ' · 에스티앤티 주식회사(사업자등록번호 ' + CARE.BIZNO + ') · ' + CARE.TEL + ' · <a href="' + site_() + 'care/">' + site_() + 'care/</a></p></div>';
  const from = props_().getProperty('SEND_FROM');
  const opt = { htmlBody: html, name: 'ST&T 인증 케어' };
  if (from) opt.from = from;
  try { GmailApp.sendEmail(to, subject, '', opt); } catch (e) { delete opt.from; GmailApp.sendEmail(to, subject, '', opt); }
}
function notifyAdmin_(subject, body) { admins_().forEach(function (a) { try { mail_(a, subject, body); } catch (e) { console.error(e); } }); }

/* ===================== 매일 알림 (트리거) ===================== */
// 절차서 기준 할 일: 기한 14일 전·3일 전·당일, 지난 할 일은 월요일마다. 심사일 90·30·7일 전. 체험 종료 3일 전.
function dailyCare() {
  const s = schema_(), today = new Date(), dow = Number(Utilities.formatDate(today, 'Asia/Seoul', 'u'));
  const sent = {}; rows_('alert').forEach(function (r) { sent[r[0]] = 1; });
  const users = rows_('user'), certs = rows_('cert'), applies = rows_('apply'), inputs = {};
  rows_('input').forEach(function (r) { inputs[r[0] + '|' + r[1] + '|' + r[2]] = safeJSON_(r[3]); });
  const marks = [];
  rows_('company').forEach(function (co) {
    const p = plan_(co), rcpt = users.filter(function (u) { return u[3] === co[0] && u[5] === '사용' && u[8] !== 'N'; });
    const to = rcpt.map(function (u) { return u[0]; }), mkt = {}; rcpt.forEach(function (u) { mkt[u[0]] = u[10] === 'Y'; }); // 광고 수신 동의(가입 시 선택)
    if (!to.length || limitOf_(co) === '제한') return;
    const items = [];
    if (co[5] === 'trial') {
      const left = CareCalc.diff(CareCalc.d0(ymd_(co[7])), CareCalc.d0(ymd_(today)));
      if (left === 3 && !sent[co[0] + '|trial3']) { items.push('<li><b>무료 체험이 3일 뒤(' + ymd_(co[7]) + ') 끝납니다.</b> 자동 결제는 되지 않으며, 이어서 쓰시려면 요금제를 선택해 주세요.</li>'); marks.push(co[0] + '|trial3'); }
    }
    applies.filter(function (a) { return a[1] === co[0] && a[12] && a[15] === '납부 대기' && a[14]; }).forEach(function (a) {
      const left = CareCalc.diff(CareCalc.d0(ymd_(a[14])), CareCalc.d0(ymd_(today))), key = a[0] + '|fee|' + left;
      if ([3, 0].indexOf(left) > -1 && !sent[key]) { items.push('<li><b>심사비 납부 기한 ' + (left ? 'D-' + left : '오늘') + '</b> ' + esc_(a[4]) + ' · ' + Number(a[12]).toLocaleString() + '원 · ' + esc_(a[13]) + '</li>'); marks.push(key); }
    });
    // 납부 완료 14일이 지나도 세금계산서 수령 확인이 없으면 한 번 안내
    applies.filter(function (a) { return a[1] === co[0] && a[12] && String(a[15]).indexOf('납부 완료') === 0 && !/^(수령 확인|확인 요청)/.test(String(a[16] || '')); }).forEach(function (a) {
      const m = String(a[15]).match(/\d{4}-\d{2}-\d{2}/), key = a[0] + '|tax14';
      if (m && CareCalc.diff(CareCalc.d0(ymd_(today)), CareCalc.d0(m[0])) >= 14 && !sent[key]) {
        items.push('<li><b>심사비 세금계산서를 받으셨나요?</b> ' + esc_(a[4]) + ' 심사비 납부 후 14일이 지났습니다. 받으셨으면 마이페이지에서 "세금계산서 받음"을, 아직이면 "ST&amp;T에 확인 요청"을 눌러 주세요. 인증기관에 재발행을 요청해 드립니다.</li>'); marks.push(key);
      }
    });
    // 심사일(90·30·7일 전)·인증서 만료일(180·90·30일 전) 알림은 체험이 끝난 회사에도 무료로 계속 보냄(2026-12-30 대표님 승인).
    // 절차서 기준 할 일 알림은 체험·유료 이용 중(p.active)인 회사만.
    certs.filter(function (c) { return c[1] === co[0]; }).forEach(function (c) {
      const cert = certObj_(c), na = CareCalc.nextAudit(cert, today);
      const std = (s.standards.filter(function (x) { return x.id === cert.std; })[0] || {}).name || cert.std;
      if (cert.mode !== 'build' && cert.expiry) {
        const ed = CareCalc.diff(CareCalc.d0(cert.expiry), CareCalc.d0(ymd_(today))), ek = c[0] + '|expiry|' + cert.expiry + '|' + ed;
        if ([180, 90, 30].indexOf(ed) > -1 && !sent[ek]) {
          items.push('<li><b>' + esc_(std) + ' 인증서 만료 D-' + ed + '</b> (' + cert.expiry + ') · 만료 전에 갱신심사를 마쳐야 인증이 끊기지 않습니다.' + (ed >= 90 ? ' 지금 갱신심사 일정을 잡을 때입니다.' : '') + '</li>');
          marks.push(ek);
        }
      }
      if (!na) return;
      const ad = CareCalc.diff(CareCalc.d0(na.date), CareCalc.d0(ymd_(today)));
      if ([90, 30, 7].indexOf(ad) > -1 && !sent[c[0] + '|audit|' + na.date + '|' + ad]) {
        items.push('<li><b>' + esc_(std) + ' ' + esc_(na.type) + ' D-' + ad + '</b> (' + na.date + (na.set ? '' : ', 예상일') + ')</li>');
        marks.push(c[0] + '|audit|' + na.date + '|' + ad);
      }
      if (!p.active) return;
      const data = inputs[co[0] + '|' + c[0] + '|' + na.date.slice(0, 4)] || {};
      CareCalc.tasks(s, cert, data, today).forEach(function (t) {
        if (t.done) return;
        const key = c[0] + '|' + t.id + '|' + t.due + '|' + t.dday;
        const due = [14, 3, 0].indexOf(t.dday) > -1, over = t.dday < 0 && t.dday >= -60 && dow === 1;
        if ((due || over) && !sent[key]) {
          items.push('<li>' + esc_(std) + ' · ' + esc_(t.title) + ' <span style="color:' + (t.dday < 0 ? '#c62828' : '#2F568E') + '">' + (t.dday < 0 ? '기한 ' + (-t.dday) + '일 지남' : t.dday === 0 ? '오늘 마감' : 'D-' + t.dday) + '</span> (' + t.due + ', ' + esc_(t.form) + ')' + (t.evReq ? ' · 실행 자료 ' + t.evGot + '/' + t.evReq + ' 제출' + (t.inputDone ? '' : ' · 기록 입력 전') : '') + '</li>');
          marks.push(key);
        }
      });
    });
    if (!items.length) return;
    to.forEach(function (email) {
      try {
        mail_(email, '[ST&T 인증 케어] ' + co[1] + ' 인증 관리 알림 ' + items.length + '건',
          '<p>' + esc_(co[1]) + (p.active ? '의 절차서 기준 할 일과 심사 일정을 알려 드립니다.' : '의 심사·인증서 만료 일정을 알려 드립니다.') + '</p><ul>' + items.join('') + '</ul>' +
          // 이용 종료 회사의 요금제·상담 안내는 광고성 정보로 볼 수 있어 광고 수신 동의 회원에게만(정보통신망법 제50조)
          (p.active ? '' : '<p>ISO 인증 케어 이용 기간이 끝나 절차서 기준 할 일 안내는 멈춰 있고, 심사 일정 알림만 무료로 계속 보내 드립니다.</p>' +
            (mkt[email] ? '<p>(광고) 심사 준비를 이어서 하시려면 마이페이지에서 요금제를 선택하시거나 ST&amp;T 상담(' + CARE.TEL + ')을 이용해 주세요. 광고성 안내를 그만 받으시려면 마이페이지 내 정보에서 소식·상담 안내 메일 수신을 해제해 주세요.</p>' : '')) +
          '<p><a href="' + site_() + 'my/" style="display:inline-block;background:#141421;color:#fff;padding:10px 18px;border-radius:8px;text-decoration:none">마이페이지에서 입력하기</a></p>' +
          '<p style="color:#7a7c8c;font-size:12px">알림을 끄려면 마이페이지 &gt; 내 정보에서 "알림 메일 받기"를 해제하세요.</p>');
      } catch (e) { console.error(e); }
    });
  });
  if (marks.length) lock_(function () { marks.forEach(function (k) { append_('alert', [k, now_()]); }); });
  renewCards_();
}
// 카드 자동결제 갱신: 이용종료일이 오늘이거나 지난 카드 결제 회사
function renewCards_() {
  if (!props_().getProperty('TOSS_SECRET_KEY')) return;
  const s = schema_();
  rows_('company').forEach(function (co) {
    if (co[10] !== '카드' || co[6] !== '이용' || !co[8] || ymd_(co[8]) > ymd_(now_())) return;
    const bk = props_().getProperty('BILL_' + co[0]), p = s.plans.filter(function (x) { return x.id === co[5]; })[0];
    if (!bk || !p) return;
    const r = charge_(co, p, co[9] || 'month', bk);
    if (!r.ok) notifyAdmin_('[인증 케어] 카드 자동결제 실패: ' + co[1], '<p>' + esc_(r.message) + '</p>');
  });
}

/* ===================== 설치 ===================== */
function setup() {
  const pr = props_();
  let ss;
  if (pr.getProperty('SPREADSHEET_ID')) ss = SpreadsheetApp.openById(pr.getProperty('SPREADSHEET_ID'));
  else { ss = SpreadsheetApp.create('ST&T 인증 케어 DB'); pr.setProperty('SPREADSHEET_ID', ss.getId()); }
  Object.keys(TABS).forEach(function (k) {
    let s = ss.getSheetByName(TAB_NAMES[k]);
    if (!s) s = ss.insertSheet(TAB_NAMES[k]);
    s.getRange(1, 1, 1, TABS[k].length).setValues([TABS[k]]).setFontWeight('bold').setBackground('#141421').setFontColor('#ffffff');
    s.setFrozenRows(1);
  });
  const d = ss.getSheetByName('Sheet1') || ss.getSheetByName('시트1');
  if (d && ss.getSheets().length > 1) ss.deleteSheet(d);
  if (!pr.getProperty('ROOT_FOLDER_ID')) pr.setProperty('ROOT_FOLDER_ID', DriveApp.createFolder('ST&T 인증 케어 고객자료').getId());
  if (!pr.getProperty('SITE_URL')) pr.setProperty('SITE_URL', 'https://stnt.co.kr/');
  console.log('완료. DB: ' + ss.getUrl() + ' / ADMIN_EMAILS 스크립트 속성에 관리자 이메일을 넣어 주세요.');
}
function setupTriggers() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dailyCare') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dailyCare').timeBased().everyDays(1).atHour(8).inTimezone('Asia/Seoul').create();
  // 오래된 세션 정리
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'cleanSessions') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('cleanSessions').timeBased().everyWeeks(1).onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(3).create();
  console.log('트리거 설정 완료');
}
function cleanSessions() {
  lock_(function () {
    const s = sh_('session'), r = rows_('session');
    for (let i = r.length - 1; i >= 0; i--) if (new Date(r[i][2]) < now_()) s.deleteRow(r[i]._row);
  });
}

/* ==== 인증 케어 일정 계산 (홈페이지 assets/my.js 와 Apps Script 가 같은 코드를 씁니다) ==== */
var CareCalc = (function () {
  function d0(s) { if (!s) return null; var p = String(s).slice(0, 10).split('-'); if (p.length < 3) return null; var d = new Date(+p[0], +p[1] - 1, +p[2]); return isNaN(d) ? null : d; }
  function iso(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function addM(d, m) { var x = new Date(d.getFullYear(), d.getMonth() + m, d.getDate()); if (x.getDate() !== d.getDate()) x.setDate(0); return x; }
  function addD(d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); }
  function diff(a, b) { return Math.round((a - b) / 864e5); }
  // 다음 심사: 지정일이 있으면 그 날, 없으면 인증일+12개월(1차 사후), +24개월(2차 사후), 만료 60일 전(갱신)
  function nextAudit(c, today) {
    var t = d0(today) || today;
    if (c.mode === 'build') { var tg = d0(c.nextAudit) || d0(c.target); return tg ? { date: iso(tg), type: c.nextType || '최초 인증심사', set: !!d0(c.nextAudit), build: true } : null; }
    if (c.nextAudit && d0(c.nextAudit) && diff(d0(c.nextAudit), t) >= -30) return { date: iso(d0(c.nextAudit)), type: c.nextType || '지정 심사', set: true };
    var s = d0(c.issue), e = d0(c.expiry);
    if (!s) return null;
    if (!e) e = addD(addM(s, 36), -1);
    var c1 = [[addM(s, 12), '1차 사후심사'], [addM(s, 24), '2차 사후심사'], [addD(e, -60), '갱신심사']];
    for (var i = 0; i < c1.length; i++) if (diff(c1[i][0], t) >= -30) return { date: iso(c1[i][0]), type: c1[i][1], set: false };
    return { date: iso(e), type: '만료', set: false, expired: diff(e, t) < 0 };
  }
  function filled(v) { return v != null && String(v).trim() !== '' && !(v instanceof Array && !v.some(function (r) { return r && r.some(function (x) { return String(x || '').trim(); }); })); }
  function secDone(schema, id, data) {
    var s = schema.sections[id]; if (!s) return true; var v = (data || {})[id] || {};
    return s.fields.every(function (f) { return !f.req || filled(v[f.k]); });
  }
  function secRate(schema, id, data) {
    var s = schema.sections[id], v = (data || {})[id] || {}, req = s.fields.filter(function (f) { return f.req; });
    return req.length ? req.filter(function (f) { return filled(v[f.k]); }).length / req.length : 1;
  }
  // 절차서 기준 할 일 목록 (심사일 A 기준 1년 주기)
  function tasks(schema, cert, data, today) {
    var na = nextAudit(cert, today); if (!na || na.type === '만료') return [];
    var A = d0(na.date), from = addD(A, -365), t0 = d0(cert.issue), t = d0(today) || today, std = schema.standards.filter(function (x) { return x.id === cert.std; })[0];
    if (!std) return [];
    if (t0 && t0 > from) from = t0;
    var out = [], stdSecs = std.sections.filter(function (x) { return schema.sections[x] && schema.sections[x].std; });
    var needDocs = docsFor(schema, cert.std), D = (data && data._docs) || {};
    (cert.mode === 'build' ? schema.buildTasks : schema.tasks).forEach(function (k) {
      var dues = [];
      if (k.rel != null) dues.push([addD(A, k.rel), '']);
      if (k.cal) for (var y = from.getFullYear(); y <= A.getFullYear(); y++) dues.push([new Date(y, k.cal[0] - 1, k.cal[1]), y + '년']);
      if (k.quarter != null) for (var y2 = from.getFullYear(); y2 <= A.getFullYear(); y2++) for (var q = 1; q <= 4; q++) dues.push([addD(new Date(y2, q * 3, 0), k.quarter), y2 + '년 ' + q + '분기', q]);
      if (k.half != null) for (var y3 = from.getFullYear(); y3 <= A.getFullYear(); y3++) { dues.push([addD(new Date(y3, 6, 0), k.half), y3 + '년 상반기', 'h1']); dues.push([addD(new Date(y3, 12, 0), k.half), y3 + '년 하반기', 'h2']); }
      dues.forEach(function (du) {
        var d = du[0]; if (d < from || d > A) return;
        if (k.sec === '*std' && !stdSecs.length) return;
        var done;
        if (k.sec === '_apply') done = !!(data && data._apply && data._apply.status && data._apply.status !== '작성 중' && data._apply.status !== '취소');
        else if (k.sec === '_docs') done = needDocs.length > 0 && needDocs.every(function (x) { return D[x.code] && D[x.code].st === '제정'; });
        else if (k.sec === '*std') done = stdSecs.every(function (s) { return secDone(schema, s, data); });
        else if (k.quarter != null) done = ((data && data.objectives && data.objectives.rows) || []).some(function (r) { return r && String(r[1 + du[2]] || '').trim(); });
        else if (k.half != null) done = filled(((data && data.analysis) || {})[du[2]]);
        else if (k.sec) done = secDone(schema, k.sec, data);
        else done = false;
        // 실행 자료(증빙) 업로드: 가이드의 필수 자료가 모두 올라와야 완료
        var iid = k.id + (du[1] ? '-' + du[1] : ''), G = (schema.guide && k.g) ? schema.guide[k.g] : null, EV = (data && data._ev && data._ev[iid]) || {};
        var evReq = G && G.ev ? G.ev.filter(function (e) { return e.req; }) : [], evGot = evReq.filter(function (e) { return EV[e.k] && EV[e.k].length; }).length;
        out.push({ phase: k.phase || '', id: iid, g: k.g || '', title: k.title + (du[1] ? ' (' + du[1] + ')' : ''), form: k.form, sec: k.sec === '*std' ? (stdSecs[0] || '') : k.sec, basis: k.basis, due: iso(d), dday: diff(d, t), inputDone: !!done, evReq: evReq.length, evGot: evGot, done: !!done && evGot === evReq.length });
      });
    });
    out.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    return out;
  }
  function docsFor(schema, std) { return (schema.docs || []).filter(function (x) { return x.std === 'all' || x.std.indexOf(std) > -1; }); }
  function progress(schema, cert, data) {
    var std = schema.standards.filter(function (x) { return x.id === cert.std; })[0]; if (!std) return 0;
    var r = std.sections.map(function (s) { return secRate(schema, s, data); });
    return Math.round(100 * r.reduce(function (a, b) { return a + b; }, 0) / r.length);
  }
  // 인증서 글자(OCR 결과)에서 규격·인증번호·인증일·만료일·범위·인증기관을 찾아 냅니다. 못 찾은 값은 비워 둡니다.
  function parseCert(text) {
    var T = String(text || '').replace(/\r/g, ''), one = T.replace(/\s+/g, ' '), out = {};
    var stds = [['iso27701', /27701/], ['iso27001', /27001/], ['iso42001', /42001/], ['iso37001', /37001/], ['iso50001', /50001/], ['iso45001', /45001|OHSAS\s*18001/i], ['iso14001', /14001/], ['iso9001', /9001/]];
    for (var i = 0; i < stds.length; i++) if (stds[i][1].test(one)) { out.std = stds[i][0]; break; }
    var no = one.match(/(?:인증\s*번호|등록\s*번호|Certificate\s*(?:No\.?|Number)|Cert\.?\s*No\.?|Registration\s*(?:No\.?|Number))\s*[:：.]?\s*([A-Z0-9]{1,6}[\s\-]?[A-Z0-9][A-Z0-9\-\/\.]{2,30})/i);
    if (no) out.certNo = no[1].replace(/[.\-\/]+$/, '');
    var MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
    var pad = function (n) { return ('0' + n).slice(-2); }, dates = [];
    var add = function (y, m, d, at) { y = +y; m = +m; d = +d; if (y > 1990 && y < 2100 && m >= 1 && m <= 12 && d >= 1 && d <= 31) dates.push({ v: y + '-' + pad(m) + '-' + pad(d), at: at }); };
    var re1 = /(\d{4})\s*[.\-\/년]\s*(\d{1,2})\s*[.\-\/월]\s*(\d{1,2})/g, m1;
    while ((m1 = re1.exec(one))) add(m1[1], m1[2], m1[3], m1.index);
    var re2 = /(\d{1,2})(?:st|nd|rd|th)?[\s\-]+([A-Za-z]{3})[a-z]*\.?[\s\-,]+(\d{4})/g, m2;
    while ((m2 = re2.exec(one))) if (MON[m2[2].toLowerCase()]) add(m2[3], MON[m2[2].toLowerCase()], m2[1], m2.index);
    var re3 = /([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})/g, m3;
    while ((m3 = re3.exec(one))) if (MON[m3[1].toLowerCase()]) add(m3[3], MON[m3[1].toLowerCase()], m3[2], m3.index);
    var near = function (re) { var best = null; one.replace(re, function (mm, a, b) { var p = typeof a === 'number' ? a : b; dates.forEach(function (x) { var dd = x.at - p; if (dd >= 0 && dd < 60 && (!best || dd < best.dd)) best = { v: x.v, dd: dd }; }); return mm; }); return best && best.v; };
    out.expiry = near(/(?:만료|유효\s*기간|유효기한|Expir\w*|Valid\s*(?:until|to|through)|Valid\w*\s*Date)/gi) || '';
    out.issue = near(/(?:인증일|최초\s*인증|발행일|발급일|등록일|Issue\s*Date|Date\s*of\s*(?:Issue|Certification)|Original\s*(?:Certification|Approval)|Certification\s*Date|Effective\s*Date|Initial\s*Certification)/gi) || '';
    var vs = dates.map(function (x) { return x.v; }).sort();
    if (!out.expiry && vs.length > 1) out.expiry = vs[vs.length - 1];
    if (!out.issue && vs.length) {
      var e = out.expiry ? d0(out.expiry) : null, cand = vs.filter(function (v) { return v !== out.expiry; });
      if (e) { var three = iso(addD(addM(e, -36), 1)); cand.sort(function (a, b) { return Math.abs(d0(a) - d0(three)) - Math.abs(d0(b) - d0(three)); }); }
      out.issue = cand[0] || '';
    }
    var sc = T.match(/(?:인증\s*범위|적용\s*범위|Scope(?:\s*of\s*(?:Certification|Registration|Supply))?)\s*[:：]?\s*([\s\S]{4,400}?)(?:\n\s*\n|인증\s*번호|Certificate\s*No|유효|Valid|인증일|Issue|$)/i);
    if (sc) out.scope = sc[1].replace(/\s+/g, ' ').trim().slice(0, 300);
    var bd = one.match(/([가-힣A-Za-z()]{2,20}(?:인증원|인증센터|품질원|표준협회|인증㈜|인증\(주\)))/) || one.match(/\b(KFQ|KSA|KMR|BSI|DNV|SGS|TÜV\s?\w*|TUV\s?\w*|Bureau Veritas|LRQA|Intertek|DQS|ICR|KAB|KTL|KTR|KCL|NQA)\b/i);
    if (bd) out.body = bd[1];
    return out;
  }
  return { parseCert: parseCert, docsFor: docsFor, d0: d0, iso: iso, addM: addM, addD: addD, diff: diff, nextAudit: nextAudit, tasks: tasks, secDone: secDone, secRate: secRate, progress: progress, filled: filled };
})();
