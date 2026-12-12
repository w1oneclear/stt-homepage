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
 *  TOSS_SECRET_KEY  토스페이먼츠 자동결제(빌링) 시크릿 키. PG 자동결제 계약 후에만 넣습니다. 비어 있으면 카드 결제는 꺼집니다.
 *  (SPREADSHEET_ID, ROOT_FOLDER_ID 는 setup()이 자동 저장)
 *
 * 보안 원칙: 모든 요청은 로그인 토큰으로 사용자를 확인하고, 회사 ID는 항상 서버의 회원 정보에서 꺼냅니다(화면이 보낸 회사 ID를 믿지 않음).
 *  고객 파일은 관리자 계정 드라이브의 비공개 폴더에 회사별로 저장되며, 공유 링크를 만들지 않습니다. 내려받기도 이 API를 거칩니다.
 */

const CARE = {
  SESSION_DAYS: 30,
  OTP_MIN: 10,
  MAX_FILE_MB: 10,
  TRIAL_DAYS: 14,
  BRAND: 'ST&T 인증 케어',
  TEL: '02-542-5444',
  BIZNO: '809-81-03081'
};

const TABS = {
  company: ['회사ID', '회사명', '사업자등록번호', '업종', '대표전화', '요금제', '상태', '체험종료일', '이용종료일', '결제주기', '결제방식', '가입일', '폴더ID', '세금계산서 메일', '메모'],
  user: ['이메일', '이름', '연락처', '회사ID', '역할', '상태', '가입일', '최근 로그인', '알림 수신', '약관 동의일', '광고 수신 동의'],
  cert: ['인증ID', '회사ID', '규격', '인증번호', '인증기관', '인증일', '만료일', '다음 심사일(지정)', '심사 구분(지정)', '인증 범위', '등록일', '수정일'],
  input: ['회사ID', '인증ID', '심사연도', '입력(JSON)', '수정일', '수정자'],
  file: ['파일ID', '회사ID', '인증ID', '심사연도', '분류', '파일명', '크기(byte)', '올린 사람', '올린 날', '종류'],
  log: ['일시', '회사ID', '이메일', '작업', '대상', '내용'],
  session: ['토큰 해시', '이메일', '만료', '생성'],
  pay: ['일시', '회사ID', '요금제', '주기', '금액', '방식', '상태', '주문번호', '비고'],
  alert: ['키', '발송일']
};
const TAB_NAMES = { company: '회사', user: '회원', cert: '인증', input: '입력', file: '파일', log: '이력', session: '세션', pay: '결제', alert: '알림' };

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

function route_(q) {
  const a = String(q.action || '');
  if (a === 'auth.start') return authStart_(q);
  if (a === 'auth.verify') return authVerify_(q);
  if (a === 'auth.signup') return authSignup_(q);
  const me = session_(q.token);
  if (!me) return { ok: false, auth: false, message: '로그인이 만료되었습니다. 다시 로그인해 주세요.' };
  const map = {
    'me': meGet_, 'auth.logout': logout_, 'company.save': companySave_, 'profile.save': profileSave_,
    'member.invite': memberInvite_, 'member.remove': memberRemove_,
    'cert.save': certSave_, 'cert.delete': certDelete_,
    'input.get': inputGet_, 'input.save': inputSave_,
    'file.upload': fileUpload_, 'file.list': fileList_, 'file.get': fileGet_, 'file.delete': fileDelete_,
    'pack.save': packSave_, 'log.list': logList_,
    'plan.request': planRequest_, 'pay.billing': payBilling_,
    'admin.list': adminList_, 'admin.plan': adminPlan_
  };
  if (!map[a]) return { ok: false, message: '알 수 없는 요청입니다.' };
  return map[a](me, q);
}

/* ===================== 저장소 (스프레드시트) ===================== */
function props_() { return PropertiesService.getScriptProperties(); }
function ss_() {
  const id = props_().getProperty('SPREADSHEET_ID');
  if (!id) fail_('아직 설치가 끝나지 않았습니다(관리자: setup 실행 필요).');
  return SpreadsheetApp.openById(id);
}
function sh_(k) { return ss_().getSheetByName(TAB_NAMES[k]); }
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
  if (biz && biz.length !== 10) return { ok: false, message: '사업자등록번호 10자리를 확인해 주세요.' };
  if (!q.agreeTerms || !q.agreePrivacy) return { ok: false, message: '이용약관과 개인정보 수집·이용에 동의해 주세요.' };
  return lock_(function () {
    if (rows_('user').some(function (r) { return String(r[0]).toLowerCase() === email && r[5] !== '삭제'; })) return { ok: false, message: '이미 가입된 이메일입니다. 로그인해 주세요.' };
    const cid = 'C' + Utilities.formatDate(now_(), 'Asia/Seoul', 'yyMMdd') + rand_().slice(0, 6).toUpperCase();
    const trialEnd = new Date(Date.now() + CARE.TRIAL_DAYS * 864e5);
    const folder = DriveApp.getFolderById(props_().getProperty('ROOT_FOLDER_ID')).createFolder(cid + '_' + company.replace(/[\\/:*?"<>|]/g, ''));
    append_('company', [cid, company, biz ? biz.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3') : '', str_(q.industry, 60), str_(q.tel, 20), 'trial', '체험', ymd_(trialEnd), '', '', '', now_(), folder.getId(), email, '']);
    append_('user', [email, name, str_(q.phone, 20), cid, 'owner', '사용', now_(), now_(), 'Y', now_(), q.agreeMkt ? 'Y' : 'N']);
    log_(cid, email, '가입', company, '체험 ' + CARE.TRIAL_DAYS + '일 시작');
    c.remove('signup_' + str_(q.ticket, 80));
    notifyAdmin_('[인증 케어] 신규 가입: ' + company, '<p>' + esc_(company) + ' / ' + esc_(name) + ' / ' + esc_(email) + ' / ' + esc_(str_(q.phone, 20)) + '</p><p>체험 종료일 ' + ymd_(trialEnd) + '</p>');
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
  try { c.put('schema', JSON.stringify(s), 21600); } catch (e) { /* 100KB 넘으면 캐시 생략 */ }
  return s;
}
function plan_(co) {
  const s = schema_(), id = co[5] === 'trial' ? 'trial' : co[5];
  const p = s.plans.filter(function (x) { return x.id === id; })[0] || { id: 'trial', name: '무료 체험', stds: 1, users: 3, gb: 1 };
  if (id === 'trial') { p.id = 'trial'; p.name = '무료 체험'; p.stds = 1; p.users = 3; p.gb = 1; }
  const end = id === 'trial' ? co[7] : co[8];
  const active = co[6] !== '정지' && (!end || ymd_(end) >= ymd_(now_()));
  return { id: p.id, name: p.name, stds: p.stds, users: p.users, gb: p.gb, end: ymd_(end), active: active, status: co[6], cycle: co[9], method: co[10] };
}
function needActive_(me) {
  if (!plan_(me.co).active) fail_('이용 기간이 끝났습니다. 마이페이지 > 요금제에서 이용을 이어가 주세요. 저장된 자료 보기·내려받기는 계속 가능합니다.');
}
function needOwner_(me) { if (me.role !== 'owner' && !me.admin) fail_('회사 관리자(최초 가입자)만 할 수 있습니다.'); }

/* ===================== 내 정보·회사 ===================== */
function certObj_(r) {
  return { id: r[0], std: r[2], certNo: r[3], body: r[4], issue: ymd_(r[5]), expiry: ymd_(r[6]), nextAudit: ymd_(r[7]), nextType: r[8], scope: r[9], updated: ymd_(r[11]) };
}
function meGet_(me) {
  const co = me.co, users = rows_('user').filter(function (r) { return r[3] === me.cid && r[5] !== '삭제'; });
  const certs = rows_('cert').filter(function (r) { return r[1] === me.cid; }).map(certObj_);
  const inputs = {};
  rows_('input').forEach(function (r) { if (r[0] === me.cid) inputs[r[1] + '|' + r[2]] = { updated: ymd_(r[4]), data: safeJSON_(r[3]) }; });
  const used = rows_('file').filter(function (r) { return r[1] === me.cid; }).reduce(function (a, r) { return a + (+r[6] || 0); }, 0);
  return {
    ok: true,
    user: { email: me.email, name: me.name, phone: me.phone, role: me.role, admin: me.admin, notify: me.userRow[8] !== 'N' },
    company: { id: co[0], name: co[1], bizNo: co[2], industry: co[3], tel: co[4], taxEmail: co[13], joined: ymd_(co[11]) },
    plan: plan_(co), used: used,
    members: users.map(function (r) { return { email: r[0], name: r[1], role: r[4], status: r[5], last: ymd_(r[7]) }; }),
    certs: certs, inputs: inputs,
    card: !!props_().getProperty('TOSS_SECRET_KEY')
  };
}
function safeJSON_(s) { try { return JSON.parse(s || '{}'); } catch (e) { return {}; } }

function companySave_(me, q) {
  needOwner_(me);
  return lock_(function () {
    const r = rows_('company').filter(function (x) { return x[0] === me.cid; })[0];
    const biz = str_(q.bizNo, 12).replace(/[^0-9]/g, '');
    if (biz && biz.length !== 10) return { ok: false, message: '사업자등록번호 10자리를 확인해 주세요.' };
    setCell_('company', r._row, 2, str_(q.name, 80) || r[1]);
    setCell_('company', r._row, 3, biz ? biz.replace(/(\d{3})(\d{2})(\d{5})/, '$1-$2-$3') : '');
    setCell_('company', r._row, 4, str_(q.industry, 60));
    setCell_('company', r._row, 5, str_(q.tel, 20));
    const tax = str_(q.taxEmail, 120);
    if (tax && !validEmail_(tax)) return { ok: false, message: '세금계산서 메일 주소를 확인해 주세요.' };
    setCell_('company', r._row, 14, tax);
    log_(me.cid, me.email, '회사 정보 수정', '', '');
    return { ok: true };
  });
}
function profileSave_(me, q) {
  return lock_(function () {
    setCell_('user', me.userRow._row, 2, str_(q.name, 40) || me.name);
    setCell_('user', me.userRow._row, 3, str_(q.phone, 20));
    setCell_('user', me.userRow._row, 9, q.notify ? 'Y' : 'N');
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
  if (!/^\d{4}-\d{2}-\d{2}$/.test(c.issue || '')) return { ok: false, message: '인증일(현재 인증서 발급일)을 입력해 주세요.' };
  return lock_(function () {
    const mine = rows_('cert').filter(function (r) { return r[1] === me.cid; });
    const row = [c.id || '', me.cid, c.std, str_(c.certNo, 60), str_(c.body, 80), c.issue, c.expiry || '', c.nextAudit || '', str_(c.nextType, 30), str_(c.scope, 500), '', now_()];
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

/* ===================== 관리자 ===================== */
function adminList_(me) {
  if (!me.admin) return { ok: false, message: '관리자만 볼 수 있습니다.' };
  const users = rows_('user'), certs = rows_('cert'), pays = rows_('pay');
  return {
    ok: true,
    companies: rows_('company').map(function (r) {
      const own = users.filter(function (u) { return u[3] === r[0] && u[4] === 'owner'; })[0];
      return { id: r[0], name: r[1], bizNo: r[2], plan: r[5], status: r[6], trialEnd: ymd_(r[7]), end: ymd_(r[8]), cycle: r[9], method: r[10], joined: ymd_(r[11]),
        owner: own ? own[1] + ' ' + own[0] : '', certs: certs.filter(function (c) { return c[1] === r[0]; }).map(function (c) { return c[2]; }).join(', ') };
    }),
    requests: pays.filter(function (p) { return p[6] === '신청'; }).map(function (p) { return { at: ymd_(p[0]), cid: p[1], plan: p[2], cycle: p[3], amount: p[4], row: p._row }; })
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
  const users = rows_('user'), certs = rows_('cert'), inputs = {};
  rows_('input').forEach(function (r) { inputs[r[0] + '|' + r[1] + '|' + r[2]] = safeJSON_(r[3]); });
  const marks = [];
  rows_('company').forEach(function (co) {
    const p = plan_(co), to = users.filter(function (u) { return u[3] === co[0] && u[5] === '사용' && u[8] !== 'N'; }).map(function (u) { return u[0]; });
    if (!to.length) return;
    const items = [];
    if (co[5] === 'trial') {
      const left = CareCalc.diff(CareCalc.d0(ymd_(co[7])), CareCalc.d0(ymd_(today)));
      if (left === 3 && !sent[co[0] + '|trial3']) { items.push('<li><b>무료 체험이 3일 뒤(' + ymd_(co[7]) + ') 끝납니다.</b> 자동 결제는 되지 않으며, 이어서 쓰시려면 요금제를 선택해 주세요.</li>'); marks.push(co[0] + '|trial3'); }
    }
    if (p.active) certs.filter(function (c) { return c[1] === co[0]; }).forEach(function (c) {
      const cert = certObj_(c), na = CareCalc.nextAudit(cert, today);
      if (!na) return;
      const std = (s.standards.filter(function (x) { return x.id === cert.std; })[0] || {}).name || cert.std;
      const ad = CareCalc.diff(CareCalc.d0(na.date), CareCalc.d0(ymd_(today)));
      if ([90, 30, 7].indexOf(ad) > -1 && !sent[c[0] + '|audit|' + na.date + '|' + ad]) {
        items.push('<li><b>' + esc_(std) + ' ' + esc_(na.type) + ' D-' + ad + '</b> (' + na.date + (na.set ? '' : ', 예상일') + ')</li>');
        marks.push(c[0] + '|audit|' + na.date + '|' + ad);
      }
      const data = inputs[co[0] + '|' + c[0] + '|' + na.date.slice(0, 4)] || {};
      CareCalc.tasks(s, cert, data, today).forEach(function (t) {
        if (t.done) return;
        const key = c[0] + '|' + t.id + '|' + t.due + '|' + t.dday;
        const due = [14, 3, 0].indexOf(t.dday) > -1, over = t.dday < 0 && t.dday >= -60 && dow === 1;
        if ((due || over) && !sent[key]) {
          items.push('<li>' + esc_(std) + ' · ' + esc_(t.title) + ' <span style="color:' + (t.dday < 0 ? '#c62828' : '#2F568E') + '">' + (t.dday < 0 ? '기한 ' + (-t.dday) + '일 지남' : t.dday === 0 ? '오늘 마감' : 'D-' + t.dday) + '</span> (' + t.due + ', ' + esc_(t.form) + ')</li>');
          marks.push(key);
        }
      });
    });
    if (!items.length) return;
    to.forEach(function (email) {
      try {
        mail_(email, '[ST&T 인증 케어] ' + co[1] + ' 인증 관리 알림 ' + items.length + '건',
          '<p>' + esc_(co[1]) + '의 절차서 기준 할 일과 심사 일정을 알려 드립니다.</p><ul>' + items.join('') + '</ul>' +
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
    schema.tasks.forEach(function (k) {
      var dues = [];
      if (k.rel != null) dues.push([addD(A, k.rel), '']);
      if (k.cal) for (var y = from.getFullYear(); y <= A.getFullYear(); y++) dues.push([new Date(y, k.cal[0] - 1, k.cal[1]), y + '년']);
      if (k.quarter != null) for (var y2 = from.getFullYear(); y2 <= A.getFullYear(); y2++) for (var q = 1; q <= 4; q++) dues.push([addD(new Date(y2, q * 3, 0), k.quarter), y2 + '년 ' + q + '분기', q]);
      if (k.half != null) for (var y3 = from.getFullYear(); y3 <= A.getFullYear(); y3++) { dues.push([addD(new Date(y3, 6, 0), k.half), y3 + '년 상반기', 'h1']); dues.push([addD(new Date(y3, 12, 0), k.half), y3 + '년 하반기', 'h2']); }
      dues.forEach(function (du) {
        var d = du[0]; if (d < from || d > A) return;
        if (k.sec === '*std' && !stdSecs.length) return;
        var done;
        if (k.sec === '*std') done = stdSecs.every(function (s) { return secDone(schema, s, data); });
        else if (k.quarter != null) done = ((data && data.objectives && data.objectives.rows) || []).some(function (r) { return r && String(r[1 + du[2]] || '').trim(); });
        else if (k.half != null) done = filled(((data && data.analysis) || {})[du[2]]);
        else if (k.sec) done = secDone(schema, k.sec, data);
        else done = false;
        out.push({ id: k.id + (du[1] ? '-' + du[1] : ''), title: k.title + (du[1] ? ' (' + du[1] + ')' : ''), form: k.form, sec: k.sec === '*std' ? (stdSecs[0] || '') : k.sec, basis: k.basis, due: iso(d), dday: diff(d, t), done: !!done });
      });
    });
    out.sort(function (a, b) { return a.due < b.due ? -1 : a.due > b.due ? 1 : 0; });
    return out;
  }
  function progress(schema, cert, data) {
    var std = schema.standards.filter(function (x) { return x.id === cert.std; })[0]; if (!std) return 0;
    var r = std.sections.map(function (s) { return secRate(schema, s, data); });
    return Math.round(100 * r.reduce(function (a, b) { return a + b; }, 0) / r.length);
  }
  return { d0: d0, iso: iso, addM: addM, addD: addD, diff: diff, nextAudit: nextAudit, tasks: tasks, secDone: secDone, secRate: secRate, progress: progress, filled: filled };
})();
