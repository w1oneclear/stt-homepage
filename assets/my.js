/* ST&T 인증 케어 마이페이지 (stnt.co.kr/my/) — 로그인 후 회사·인증·연도별 자료·보관함·알림·요금제 관리 */
(function () {
  'use strict';
  var CFG = window.STT || {}, API = CFG.careApi || '', DEMO = !API, PRE = DEMO || CFG.careOpen === false; // PRE: 정식 오픈 전(사전 신청만)
  var root = document.getElementById('myApp'); if (!root) return;
  var SCHEMA = null, ME = null, TOKEN = '', STATE = { view: 'home', cert: '', year: '', tab: 'input', sec: '' };
  var TK = 'stt_care_token';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var h = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var won = function (n) { return Number(n || 0).toLocaleString('ko-KR'); };
  var today = function () { var t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  var stdOf = function (id) { return SCHEMA.standards.filter(function (x) { return x.id === id; })[0] || { name: id, full: '', sections: [] }; };
  var certOf = function (id) { return (ME.certs || []).filter(function (c) { return c.id === id; })[0]; };
  var ddayTxt = function (n) { return n === 0 ? 'D-DAY' : n > 0 ? 'D-' + n : (-n) + '일 지남'; };
  var mb = function (b) { return b > 1048576 ? (b / 1048576).toFixed(1) + 'MB' : Math.max(1, Math.round(b / 1024)) + 'KB'; };

  /* ---------- API (백엔드 없으면 이 브라우저 안의 체험 저장소) ---------- */
  function call(action, data) {
    data = data || {}; data.action = action; data.token = TOKEN;
    if (DEMO) return Promise.resolve(Demo.run(action, data));
    return fetch(API, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(data) })
      .then(function (r) { return r.json(); })
      .catch(function () { return { ok: false, message: '서버에 연결하지 못했습니다. 인터넷 연결을 확인해 주세요.' }; })
      .then(function (r) { if (r && r.auth === false) { logoutLocal(); } return r; });
  }
  function toast(msg, bad) {
    var t = $('#myToast'); if (!t) { t = document.createElement('div'); t.id = 'myToast'; t.className = 'my-toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg; t.className = 'my-toast on' + (bad ? ' bad' : ''); clearTimeout(t._t); t._t = setTimeout(function () { t.className = 'my-toast'; }, 3200);
  }
  function busy(btn, on, txt) { if (!btn) return; if (on) { btn._t = btn.textContent; btn.disabled = true; btn.textContent = txt || '처리 중…'; } else { btn.disabled = false; if (btn._t) btn.textContent = btn._t; } }

  /* ---------- 시작 ---------- */
  // 빠르게 열기: 서버 응답을 기다리지 않고 지난번 화면을 먼저 보여 주고, 최신 정보가 오면 바뀐 경우에만 다시 그림
  var MK = 'stt_care_me';
  function meCache(r) { try { if (r) localStorage.setItem(MK, JSON.stringify({ t: TOKEN.slice(-12), at: Date.now(), me: r })); else localStorage.removeItem(MK); } catch (e) { /* 무시 */ } }
  function meCached() { try { var c = JSON.parse(localStorage.getItem(MK) || 'null'); return c && c.t === TOKEN.slice(-12) && Date.now() - c.at < 7 * 864e5 ? c.me : null; } catch (e) { return null; } }
  function start() {
    try { TOKEN = localStorage.getItem(TK) || ''; } catch (e) { TOKEN = ''; }
    var qs = new URLSearchParams(location.search), pay = qs.get('authKey') && TOKEN;
    var meP = TOKEN && !pay && !DEMO ? call('me') : null; // 화면 자료(care.json)와 동시에 요청
    if (TOKEN && !pay && !DEMO) root.innerHTML = '<div class="my-pad my-loading" role="status"><span class="my-spin"></span>마이페이지를 여는 중입니다…</div>';
    fetch((CFG.root || '../') + 'care.json?v=' + (CFG.careVer || '')).then(function (r) { return r.json(); }).then(function (s) {
      SCHEMA = s;
      if (pay) return payReturn(qs);
      if (TOKEN) return load(false, meP); else loginView(qs.get('signup') ? 'signup-hint' : '');
    }).catch(function () { root.innerHTML = '<div class="my-pad"><p>화면을 불러오지 못했습니다. 새로고침해 주세요.</p></div>'; });
  }
  function load(keep, meP) {
    var shown = false, c = !keep && !DEMO ? meCached() : null;
    if (c) { ME = c; applyKb(c); shown = true; route(); }
    return (meP || call('me')).then(function (r) {
      if (r && r.limit === '제한') { meCache(null); return limitedView(r); }
      if (!r || !r.ok) { meCache(null); if (r && r.auth === false) return; loginView(); if (r && r.message) toast(r.message, 1); return; }
      var same = shown && JSON.stringify(r) === JSON.stringify(c);
      ME = r; applyKb(r); if (!DEMO) meCache(r); memberLead();
      if (same) return;
      if (!keep && !shown) route(); else render();
    });
  }
  // 절차서별 가이드(왜·어떻게·예시)는 공개 파일에 없고, 로그인한 체험·유료 회원에게 서버가 내려줌
  function applyKb(r) { if (r && r.kb && r.kb.guide && SCHEMA) SCHEMA.guide = r.kb.guide; }
  // 이용 제한된 회사: 자료는 보관, 화면은 안내만
  function limitedView(r) {
    ME = null; headerLogin(true); document.title = '마이페이지 | ST&T';
    root.innerHTML = '<div class="my-pad my-limited"><h1 class="my-h1">이용이 제한된 계정입니다</h1><p class="my-muted">' + h((r.company || {}).name || '') + ' 계정은 이용약관 제3조 ③에 따라 마이페이지 이용이 제한되었습니다. 착오라고 생각되시면 아래로 문의해 주세요.</p>' +
      '<p>' + h(r.message || '') + '</p><button class="btn btn-line-d" type="button" id="limOut">로그아웃</button></div>';
    $('#limOut').addEventListener('click', function () { call('auth.logout').then(logoutLocal, logoutLocal); });
  }
  function logoutLocal() { TOKEN = ''; ME = null; meCache(null); try { localStorage.removeItem(TK); } catch (e) { /* 무시 */ } headerLogin(false); location.hash = ''; loginView(); }
  // 상단 메뉴 '로그인'을 로그인 상태에서는 '로그아웃'으로 바꿈
  function headerLogin(on) { if (window.sttLoginHeader) window.sttLoginHeader(on); }

  /* ---------- 로그인·가입 ---------- */
  function loginView(hint) {
    document.title = (hint === 'signup-hint' ? '회원가입' : '로그인') + ' | ST&T 인증 케어';
    root.innerHTML = '<div class="my-login">' +
      '<div class="my-login-side"><p class="eyebrow">ST&amp;T MY PAGE · 무료 회원</p><h1>우리 회사 인증·규제 관리,<br>마이페이지 한곳에서</h1>' +
      '<ul class="my-login-pts"><li><b>회사 정보는 한 번만</b>가입 때 넣은 회사 정보가 상담·견적·심사 신청서에 그대로 쓰입니다. 담당자마다 본인 이메일로 함께 씁니다.</li>' +
      '<li><b>서비스 신청·진행 현황</b>ISO·AEO·CBAM·ESG·공급망·해외인증 상담과 견적을 신청하고, 진행 상태를 화면과 메일로 받습니다.</li>' +
      '<li><b>최신 소식·무료 도구</b>다가오는 규제 시행일과 지원사업 마감을 모아 보고, 무료 도구 상세 리포트를 바로 받습니다.</li>' +
      '<li><b>ISO 인증 케어(구독)</b>할 일 안내, 실행 자료 보관, 심사 대응 자료 자동 편성. 원할 때 14일 무료 체험을 시작합니다.</li></ul>' +
      '<a class="my-link-w" href="' + (CFG.root || '../') + 'care/">서비스·요금 안내 보기 →</a></div>' +
      '<div class="my-login-box" id="loginBox"></div></div>';
    var ck = cartGet();
    if (ck.length) $('.my-login-side').insertAdjacentHTML('afterbegin', '<div class="my-cart-hint"><b>견적함 ' + ck.length + '개</b> ' + h(ck.map(function (x) { return x.name; }).join(', ')) +
      '<span>정식 견적서는 기업 회원(사업자등록번호 가입)에게 영업일 1일 이내에 드립니다. 로그인하거나 무료로 가입하면 견적 확인·계약 동의·착수 예약까지 마이페이지에서 이어집니다.</span><a href="' + (CFG.root || '../') + 'contact/?type=cart&items=' + ck.map(function (x) { return x.id; }).join(',') + '">가입 없이 상담만 요청</a></div>');
    stepEmail(hint);
  }
  function demoNote() { return DEMO ? '<p class="my-demo">체험 화면입니다. 입력한 내용은 이 브라우저에만 저장되고 서버로 보내지 않습니다. 인증번호는 <b>000000</b> 입니다.</p>' : ''; }
  // 로그인·회원가입 탭 (mode: 'login' | 'signup')
  function authTabs(mode) {
    return '<div class="my-atabs" role="tablist"><button type="button" role="tab" data-amode="login" class="' + (mode === 'login' ? 'on' : '') + '" aria-selected="' + (mode === 'login') + '">로그인</button>' +
      '<button type="button" role="tab" data-amode="signup" class="' + (mode === 'signup' ? 'on' : '') + '" aria-selected="' + (mode === 'signup') + '">' + (PRE ? '사전 신청' : '회원가입') + '</button></div>';
  }
  function bindTabs() { $$('[data-amode]').forEach(function (b) { b.addEventListener('click', function () { if (b.dataset.amode === 'signup') stepJoin(); else stepEmail(); }); }); }
  function joinSteps(n) {
    return '<ol class="my-jsteps">' + ['정보 입력', '이메일 인증', '가입 완료'].map(function (t, i) { return '<li class="' + (i + 1 < n ? 'js-done' : i + 1 === n ? 'js-on' : '') + '"><span>' + (i + 1) + '</span>' + t + '</li>'; }).join('') + '</ol>';
  }
  function stepEmail(hint, email) {
    if (hint === 'signup-hint') return stepJoin();
    var b = $('#loginBox');
    b.innerHTML = authTabs('login') + '<h2>로그인</h2><p class="my-muted">가입한 이메일로 인증번호를 받아 로그인합니다. 비밀번호는 없습니다.</p>' + demoNote() +
      '<form id="fEmail" class="my-form"><label>이메일<input type="email" name="email" required autocomplete="email" placeholder="name@company.co.kr" value="' + h(email || '') + '"></label>' +
      '<button class="btn btn-navy btn-block" type="submit">인증번호 받기</button></form>' +
      '<p class="my-switch">아직 회원이 아니신가요? <button type="button" class="btn-text" data-amode="signup">' + (PRE ? '정식 오픈 사전 신청' : '무료 회원가입') + '</button></p>' +
      (DEMO ? '<button class="btn btn-y btn-block my-mt" id="demoSeed" type="button">예시 회사로 바로 둘러보기</button>' : '') +
      '';
    bindTabs();
    $('#fEmail').addEventListener('submit', function (e) {
      e.preventDefault(); var em = this.email.value.trim(), btn = $('button', this); busy(btn, 1, '보내는 중…');
      call('auth.start', { email: em }).then(function (r) { busy(btn, 0); if (r && r.ok) stepCode(em, 'login'); else toast((r && r.message) || '보내지 못했습니다.', 1); });
    });
    if ($('#demoSeed')) $('#demoSeed').addEventListener('click', function () { var r = Demo.seed(); TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (e) { /* 무시 */ } load(); });
  }
  // 회원가입 1단계: 정보·약관 먼저 받고 이메일 인증으로 넘어감
  var JOIN = null;
  // 서버 연결 전(체험 모드): 실제 가입 대신 사전 신청(상담폼)으로 안내. 가입 화면은 '미리 보기'로만
  function stepPre() {
    var b = $('#loginBox'), R = CFG.root || '../';
    b.innerHTML = authTabs('signup') + '<h2>정식 오픈 사전 신청</h2>' +
      '<p class="my-muted">인증 케어는 정식 오픈을 준비하고 있습니다. 지금은 실제 회원가입을 받지 않고, 사전 신청을 받아 오픈할 때 담당자가 직접 연락드립니다. 사전 신청한 회사에는 오픈 후 14일 무료 체험을 안내해 드립니다.</p>' +
      '<ul class="my-pre-pts"><li>보유 인증(규격·만료일) 또는 새로 받을 인증을 적어 주시면 맞는 요금제를 안내해 드립니다.</li><li>신청만으로 결제·계약이 되지 않습니다.</li></ul>' +
      '<a class="btn btn-y btn-block" href="' + R + 'contact/?type=care">사전 신청하기</a>' +
      (DEMO ? '<p class="my-pre-or">어떤 화면인지 먼저 보고 싶다면</p><button class="btn btn-navy btn-block" id="preSeed" type="button">예시 회사로 둘러보기 (체험 화면)</button>' : '') +
      '<button class="btn-text my-pre-view" id="demoJoin" type="button">' + (DEMO ? '회원가입 화면 미리 보기 (저장되지 않음)' : 'ST&amp;T 시험 운영용 회원가입') + '</button>' +
      '<p class="my-switch">이미 회원이신가요? <button type="button" class="btn-text" data-amode="login">로그인</button></p>';
    bindTabs();
    if ($('#preSeed')) $('#preSeed').addEventListener('click', function () { var r = Demo.seed(); TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (e) { /* 무시 */ } load(); });
    $('#demoJoin').addEventListener('click', function () { stepJoin('', true); });
  }
  function stepJoin(email, preview) {
    if (PRE && !preview) return stepPre();
    var b = $('#loginBox'), R = CFG.root || '../', v = JOIN || {};
    b.innerHTML = authTabs('signup') + '<h2>무료 회원가입</h2>' + joinSteps(1) +
      '<p class="my-muted">가입은 무료이며 결제 정보를 받지 않습니다. 담당자 본인 이메일로 가입합니다. 회사를 처음 등록하면 가입한 분이 회사 관리자가 되고, 이미 등록된 회사(같은 사업자등록번호)면 그 회사 관리자에게 가입 신청이 가서 승인 후 함께 쓸 수 있습니다.</p>' + demoNote() +
      '<form id="fJoin" class="my-form"><label>이메일 (로그인 아이디)<input type="email" name="email" required autocomplete="email" placeholder="name@company.co.kr" value="' + h(email || v.email || '') + '"></label>' +
      '<div class="my-2col"><label>이름<input name="name" required maxlength="40" autocomplete="name" value="' + h(v.name || '') + '"></label><label>휴대폰<input name="phone" maxlength="20" inputmode="tel" placeholder="010-0000-0000" value="' + h(v.phone || '') + '"></label></div>' +
      '<label>회사명<input name="company" required maxlength="80" autocomplete="organization" value="' + h(v.company || '') + '"></label>' +
      '<div class="my-2col"><label>사업자등록번호<input name="bizNo" required maxlength="12" placeholder="000-00-00000" value="' + h(v.bizNo || '') + '"></label><label>업종<input name="industry" maxlength="60" placeholder="예: 자동차 부품 제조" value="' + h(v.industry || '') + '"></label></div>' +
      '<p class="my-hint my-hint-row">회사가 이미 가입돼 있으면(같은 사업자등록번호) 회사 관리자 승인 후 함께 씁니다.</p>' +
      '<div class="my-agree"><label class="my-agree-all"><input type="checkbox" id="agAll"> <span><b>전체 동의</b></span></label>' +
      '<label><input type="checkbox" name="agreeTerms" required' + (v.agreeTerms ? ' checked' : '') + '> <span>[필수] <a href="' + R + 'terms/" target="_blank">이용약관</a> 동의</span></label>' +
      '<label><input type="checkbox" name="agreePrivacy" required' + (v.agreePrivacy ? ' checked' : '') + '> <span>[필수] 개인정보 수집·이용 동의 (이메일·이름·연락처·회사 정보, 탈퇴 시까지 보관) <a href="' + R + 'privacy/#care" target="_blank">자세히</a></span></label>' +
      '<label><input type="checkbox" name="agreeBiz" required' + (v.agreeBiz ? ' checked' : '') + '> <span>[필수] 우리 회사는 인증·경영 컨설팅업, 인증·심사기관이 아닙니다 (<a href="' + R + 'terms/#rival" target="_blank">약관 제3조 ③</a>)</span></label>' +
      '<label><input type="checkbox" name="agreeMkt"' + (v.agreeMkt ? ' checked' : '') + '> <span>[선택] 인증·규제 소식과 상담 안내 메일 수신</span></label></div>' +
      '<button class="btn btn-y btn-block" type="submit">이메일 인증번호 받기</button></form>' +
      '<p class="my-switch">이미 회원이신가요? <button type="button" class="btn-text" data-amode="login">로그인</button></p>';
    bindTabs();
    var f = $('#fJoin'), boxes = $$('input[type=checkbox][name]', f);
    $('#agAll').checked = boxes.every(function (x) { return x.checked; });
    $('#agAll').addEventListener('change', function () { var on = this.checked; boxes.forEach(function (x) { x.checked = on; }); });
    boxes.forEach(function (x) { x.addEventListener('change', function () { $('#agAll').checked = boxes.every(function (y) { return y.checked; }); }); });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', f);
      if (String(f.bizNo.value).replace(/[^0-9]/g, '').length !== 10) return toast('사업자등록번호 10자리를 확인해 주세요.', 1);
      JOIN = { email: f.email.value.trim(), name: f.name.value.trim(), phone: f.phone.value.trim(), company: f.company.value.trim(), bizNo: f.bizNo.value.trim(), industry: f.industry.value.trim(),
        agreeTerms: f.agreeTerms.checked, agreePrivacy: f.agreePrivacy.checked, agreeBiz: f.agreeBiz.checked, agreeMkt: f.agreeMkt.checked };
      busy(btn, 1, '보내는 중…');
      call('auth.start', { email: JOIN.email }).then(function (r) { busy(btn, 0); if (r && r.ok) stepCode(JOIN.email, 'signup'); else toast((r && r.message) || '보내지 못했습니다.', 1); });
    });
  }
  function stepCode(email, mode) {
    var b = $('#loginBox'), sign = mode === 'signup';
    b.innerHTML = authTabs(sign ? 'signup' : 'login') + '<h2>' + (sign ? '이메일 인증' : '인증번호 입력') + '</h2>' + (sign ? joinSteps(2) : '') +
      '<p class="my-muted"><b>' + h(email) + '</b> 로 보낸 6자리 숫자를 입력해 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>' + demoNote() +
      '<form id="fCode" class="my-form"><label>인증번호<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="my-otp"></label>' +
      '<button class="btn btn-navy btn-block" type="submit">' + (sign ? '인증하고 가입하기' : '로그인') + '</button><button class="btn-text" type="button" id="back">' + (sign ? '입력한 정보 고치기' : '이메일 다시 입력') + '</button></form>';
    bindTabs();
    $('#fCode').code.focus();
    $('#back').addEventListener('click', function () { if (sign) stepJoin('', true); else stepEmail('', email); });
    $('#fCode').addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', this); busy(btn, 1);
      call('auth.verify', { email: email, code: this.code.value.trim() }).then(function (r) {
        if (!r || !r.ok) { busy(btn, 0); return toast((r && r.message) || '확인하지 못했습니다.', 1); }
        if (r.signup) {
          if (!sign || !JOIN) { busy(btn, 0); toast(PRE ? '가입된 계정이 없습니다. 정식 오픈 전이라 사전 신청을 받고 있습니다.' : '가입된 계정이 없습니다. 회원가입을 진행해 주세요.', 1); return stepJoin(email); }
          return doSignup(r.signup, btn);
        }
        busy(btn, 0);
        if (sign) toast('이미 가입된 이메일이라 로그인했습니다.');
        JOIN = null; TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (er) { /* 무시 */ } load();
      });
    });
  }
  function doSignup(ticket, btn) {
    var q = {}; Object.keys(JOIN).forEach(function (k) { q[k] = JOIN[k]; }); q.ticket = ticket;
    call('auth.signup', q).then(function (r) {
      busy(btn, 0); if (!r || !r.ok) { toast((r && r.message) || '가입하지 못했습니다.', 1); return stepJoin('', true); }
      JOIN = null;
      if (r.pending) {
        $('#loginBox').innerHTML = authTabs('signup') + '<h2>가입 신청을 보냈습니다</h2>' + joinSteps(3) + '<div class="my-pending"><p><b>' + h(r.company) + '</b>은(는) 이미 가입된 회사입니다. 회사 관리자에게 가입 승인 요청 메일을 보냈습니다. 승인되면 메일로 알려 드리고, 그때부터 이 이메일로 로그인해 회사 자료를 함께 관리할 수 있습니다.</p><p class="my-muted my-sm">관리자가 누구인지 모르면 사내에 확인하거나 ST&amp;T(' + h(CFG.tel || '02-542-5444') + ')로 연락해 주세요.</p><button class="btn btn-navy" type="button" id="pendBack">처음 화면으로</button></div>';
        bindTabs(); $('#pendBack').addEventListener('click', function () { stepEmail(); }); return;
      }
      TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (er) { /* 무시 */ }
      if (new URLSearchParams(location.search).get('care')) {
        toast('가입을 마쳤습니다. 사업자등록증을 올리면 ISO 인증 케어 체험이 시작됩니다.'); location.hash = '#/care'; return load();
      }
      toast('가입을 마쳤습니다. 마이페이지 홈에서 필요한 서비스를 골라 보세요.'); location.hash = '#/home'; load();
    });
  }

  /* ---------- 라우팅 ---------- */
  function route() {
    var m = (location.hash || '').replace(/^#\/?/, '').split('/');
    STATE.view = m[0] || 'home'; STATE.cert = ''; 
    if (STATE.view === 'logout') { if (TOKEN) { call('auth.logout').then(logoutLocal, logoutLocal); } else { location.hash = ''; loginView(); } return; }
    if (STATE.view === 'cert') { STATE.cert = m[1] || ''; STATE.year = m[2] || ''; STATE.tab = m[3] || 'input'; STATE.sec = m[4] || ''; if (!certOf(STATE.cert)) STATE.view = 'home'; }
    render();
  }
  window.addEventListener('hashchange', function () { if (ME) route(); });
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function shell(main) {
    var p = ME.plan, nav = [['home', '마이페이지 홈'], ['care', p.free ? 'ISO 인증 케어 시작' : 'ISO 인증 케어']];
    if (!p.free) { (ME.certs || []).forEach(function (c) { nav.push(['cert/' + c.id, '· ' + stdOf(c.std).name]); }); nav.push(['files', '· 자료 보관함']); }
    nav = nav.concat([['log', '이력'], ['company', '회사·구성원'], ['plan', '요금제·결제']]);
    if (ME.user.admin) nav.push(['admin', '관리자']);
    var cur = STATE.view === 'cert' ? 'cert/' + STATE.cert : STATE.view;
    var left = p.id === 'trial' ? CareCalc.diff(CareCalc.d0(p.end), today()) : null;
    var badge = p.free ? '<span class="my-badge">무료 회원</span>' : !p.active ? '<span class="my-badge bad">이용 기간 종료</span>' : p.id === 'trial' ? '<span class="my-badge">무료 체험 D-' + Math.max(0, left) + '</span>' : '<span class="my-badge ok">' + h(p.name) + ' · ' + h(p.end) + '까지</span>';
    return (DEMO ? '<div class="my-demo-bar">체험 화면 · 입력한 내용은 이 브라우저에만 저장됩니다 · <a href="' + (CFG.root || '../') + 'care/">서비스 안내</a></div>' : '') +
      '<div class="my-shell"><aside class="my-side"><div class="my-co"><b>' + h(ME.company.name) + '</b>' + badge + '<small>' + h(ME.user.name) + ' · ' + (ME.user.role === 'owner' ? '회사 관리자' : '구성원') + ' · <button class="btn-text my-out-top" type="button" data-logout>로그아웃</button></small></div>' +
      '<nav class="my-nav" aria-label="마이페이지">' + nav.map(function (n) { return '<a href="#/' + n[0] + '"' + (cur === n[0] ? ' class="on" aria-current="page"' : '') + '>' + h(n[1]) + '</a>'; }).join('') +
      (p.free ? '' : '<a href="#/cert-new" class="my-add">+ 인증 등록</a>') + '</nav></aside>' +
      '<section class="my-main">' + (!p.active && !p.free ? '<div class="my-warn">이용 기간이 끝나 입력·편성·업로드가 멈췄습니다. 저장된 자료 보기와 내려받기는 계속 됩니다. <a href="#/plan">요금제 선택</a></div>' : '') + main + '</section></div>';
  }
  function render() {
    var v = STATE.view, html, bk = v;
    if (ME.plan.free && /^(care|cert|cert-new|cert-edit|files)$/.test(v)) { html = careStartView(); bk = 'carestart'; }
    else if (v === 'care') html = homeView();
    else if (v === 'cert') html = certView();
    else if (v === 'cert-new' || v === 'cert-edit') html = certForm(v === 'cert-edit' ? certOf((location.hash.split('/')[2] || '')) : null);
    else if (v === 'files') html = filesView();
    else if (v === 'log') html = '<h1 class="my-h1">이력</h1><p class="my-muted">입력 저장, 파일 올림·내려받기, 자료 편성, 구성원·요금제 변경이 모두 남습니다.</p><div id="logBox" class="my-card">불러오는 중…</div>';
    else if (v === 'company') html = companyView();
    else if (v === 'plan') html = planView();
    else if (v === 'admin' && ME.user.admin) html = '<h1 class="my-h1">관리자</h1><div id="adminBox">불러오는 중…</div>';
    else { html = hubView(); bk = 'home'; }
    if (ME.company && ME.company.limit === '확인') html = '<div class="my-warn my-review" role="status">' + (ME.company.bizUp
      ? '<b>사업자등록증 확인 중입니다.</b> ST&amp;T가 영업일 1일 이내에 업태·종목을 확인한 뒤 메일로 알려 드립니다. 그 전에는 회사 정보만 보고 고칠 수 있습니다.'
      : '<b>업종 확인이 필요합니다.</b> 회사명이나 업종에 컨설팅·인증 관련 말이 있어 확인 후 열어 드립니다. <a href="#/care">ISO 인증 케어</a>에서 사업자등록증을 올리시면 업태·종목을 확인해 바로 시작됩니다.') + '</div>' + html;
    root.innerHTML = shell(html);
    document.title = '마이페이지 | ST&T';
    $$('[data-logout]').forEach(function (b) { b.addEventListener('click', function () { call('auth.logout').then(logoutLocal, logoutLocal); }); });
    headerLogin(true);
    bind[bk] && bind[bk]();
    var ds = $('#demoSeed2'); if (ds) ds.addEventListener('click', function () { if (!window.confirm('예시 회사 계정으로 바꿔 둘러볼까요? 지금 회사에 입력한 내용은 이 브라우저에 그대로 남습니다.')) return; var r = Demo.seed(); TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (e) { /* 무시 */ } location.hash = '#/care'; load(); });
    window.scrollTo(0, 0);
  }
  var bind = {};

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

  /* ---------- 대시보드 ---------- */
  function certSummary(c) {
    var na = CareCalc.nextAudit(c, today()), y = na ? na.date.slice(0, 4) : String(new Date().getFullYear());
    var inp = (ME.inputs[c.id + '|' + y] || {}).data || {};
    return { na: na, year: y, data: inp, tasks: CareCalc.tasks(SCHEMA, c, inp, today()), pct: CareCalc.progress(SCHEMA, c, inp) };
  }
  function homeView() {
    if (!ME.certs.length) return '<h1 class="my-h1">ISO 인증 케어 시작</h1>' +
      '<div class="my-empty"><h2>어떤 상황인지 골라 주세요</h2><p>ISO 인증이 이미 있는 회사와 아직 없는 회사 모두 여기서 시작합니다. 규격마다 따로 고를 수 있습니다(예: 9001은 보유, 27001은 신규 구축).</p>' +
        '<div class="my-start"><a class="my-start-card" href="#/cert-new"><span class="my-tag">인증 있음</span><b>보유 인증 등록</b><span>인증서의 인증일·만료일만 넣으면 사후심사·갱신심사 날짜와 그 전에 해야 할 일을 절차서 기준으로 계산합니다.</span><em>보유 인증 등록하기 →</em></a>' +
        '<a class="my-start-card build" href="#/cert-new/build"><span class="my-tag my-tag-b">인증 전</span><b>신규 구축 시작</b><span>목표 심사일만 정하면 진단 → 절차서 제정 → 요구사항 실행(운영 기록) → 내부심사·경영검토 → 최초 인증심사 신청까지 로드맵을 만들어 드립니다.</span><em>신규 구축 시작하기 →</em></a></div>' +
        (DEMO ? '<p class="my-muted my-sm my-mt">먼저 예시로 보고 싶으시면 <button type="button" class="btn-text" id="demoSeed2">예시 회사로 둘러보기</button>(보유 인증 ISO 9001 + 신규 구축 ISO 27001)</p>' : '') + '</div>';
    var all = [];
    var cards = ME.certs.map(function (c) {
      var s = certSummary(c), std = stdOf(c.std), dd = s.na ? CareCalc.diff(CareCalc.d0(s.na.date), today()) : null;
      s.tasks.forEach(function (t) { if (!t.done) { t.cert = c; t.year = s.year; all.push(t); } });
      var open = s.tasks.filter(function (t) { return !t.done && t.dday <= 30; }).length;
      return '<a class="my-cert" href="#/cert/' + c.id + '/' + s.year + '"><span class="my-cert-k">' + (c.mode === 'build' ? '<em class="my-tag-b">신규 구축</em> ' : '') + h(std.full) + '</span><b>' + h(std.name) + '</b>' +
        (s.na ? '<span class="my-cert-na">' + h(s.na.type) + ' <em class="' + (dd < 0 ? 'bad' : dd <= 30 ? 'warn' : '') + '">' + ddayTxt(dd) + '</em><small>' + h(s.na.date) + (s.na.set ? ' 확정' : ' 예상') + '</small></span>' : '') +
        '<span class="my-bar"><i style="width:' + s.pct + '%"></i></span><span class="my-cert-f"><span>' + (c.mode === 'build' ? '구축 기록 ' : s.year + '년 심사 자료 ') + s.pct + '%</span><span>' + (open ? '30일 내 할 일 ' + open + '건' : '임박한 할 일 없음') + '</span></span></a>';
    }).join('');
    all.sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    var near = all.filter(function (t) { return t.dday <= 45; }).slice(0, 12);
    return '<h1 class="my-h1">ISO 인증 케어 대시보드</h1><p class="my-muted">다음 심사까지 남은 기간과 올해 자료 준비율, 절차서 기준 할 일을 한눈에 봅니다. 기한 14일 전·3일 전·당일에 메일로도 알려 드립니다.</p>' +
      '<div class="my-dash"><div class="my-certs">' + cards + '<a class="my-cert my-cert-add" href="#/cert-new"><b>+ 인증 추가</b><span class="my-muted">규격을 더 관리하려면 등록하세요. 요금제별 관리 규격 수: 셀프 1종 · 케어 2종 · 프리미엄 3종 이상</span></a></div>' +
      '<div class="my-card my-dash-t"><h2 class="my-h2">다가오는 할 일 <small>지난 일·45일 이내</small></h2>' + taskList(near, true) + '</div></div>';
  }
  function taskList(list, withCert) {
    if (!list.length) return '<p class="my-muted">지금 챙길 할 일이 없습니다.</p>';
    return '<ul class="my-tasks">' + list.map(function (t) {
      var c = t.cert || certOf(STATE.cert), y = t.year || STATE.year, base = '#/cert/' + c.id + '/' + y + '/';
      var link = base + 'guide/' + encodeURIComponent(t.id);
      return '<li class="' + (t.done ? 'done' : t.dday < 0 ? 'over' : t.dday <= 14 ? 'soon' : '') + '"><span class="my-dd">' + (t.done ? '완료' : ddayTxt(t.dday)) + '</span>' +
        '<a href="' + link + '"><b>' + h(t.title) + '</b><small>' + (withCert ? h(stdOf(c.std).name) + ' · ' : '') + h(t.due) + ' · 기록 ' + (t.inputDone ? '✓' : '–') + (t.evReq ? ' · 실행 자료 ' + t.evGot + '/' + t.evReq : '') + ' · 근거 ' + h(t.basis) + '</small></a></li>';
    }).join('') + '</ul>';
  }

  /* ---------- 인증 등록·수정 ---------- */
  function certForm(c) {
    c = c || {};
    var opts = SCHEMA.standards.map(function (s) { return '<option value="' + s.id + '"' + (c.std === s.id ? ' selected' : '') + '>' + h(s.name + ' ' + s.full) + '</option>'; }).join('');
    var b = c.mode === 'build' || (!c.id && /cert-new\/build/.test(location.hash));
    return '<h1 class="my-h1">' + (c.id ? '인증 정보 수정' : '인증 등록') + '</h1><p class="my-muted">이미 인증이 있으면 <b>보유 인증</b>, 아직 없으면 <b>신규 구축</b>을 고르세요. 신규 구축은 목표 시기에서 거꾸로 문서 구축 → 요구사항 실행(운영 기록) → 내부심사·경영검토 → 인증 심사 일정을 만들어 드립니다.</p>' +
      '<form id="fCert" class="my-card my-form"><div class="my-pm my-mode"><label><input type="radio" name="mode" value="cert"' + (b ? '' : ' checked') + '> 보유 인증(사후관리)</label><label><input type="radio" name="mode" value="build"' + (b ? ' checked' : '') + '> 신규 구축(인증 전)</label></div>' +
      '<div class="my-ocr" data-for="cert"><div><b>인증서 파일만 올리세요</b><p class="my-sm my-muted">PDF나 사진을 올리면 규격, 인증번호, 인증일, 만료일, 인증 범위를 읽어 아래 칸에 채워 드립니다. 채워진 값을 인증서와 비교해 확인만 하고 저장하세요. 원본 인증서는 보관함에 함께 저장됩니다.</p><p class="my-ocr-msg" id="ocrMsg" hidden></p></div>' +
      '<label class="btn btn-y">인증서 올리기<input type="file" class="sr" id="certOcr" accept="application/pdf,image/*"></label></div>' +
      '<div class="my-2col"><label>규격<select name="std" required' + (c.id ? ' disabled' : '') + '><option value="">선택</option>' + opts + '</select></label>' +
      '<label data-for="cert">인증번호<input name="certNo" maxlength="60" value="' + h(c.certNo) + '"></label>' +
      '<label data-for="build">목표 인증 시기(희망)<input type="date" name="target" value="' + h(c.target) + '"></label></div>' +
      '<div class="my-2col" data-for="cert"><label>인증기관 <small class="my-muted">(인증서에 적힌 곳, 선택)</small><input name="body" maxlength="80" value="' + h(c.body) + '"></label><label>인증 범위<input name="scope" maxlength="500" value="' + h(c.scope) + '"></label></div>' +
      '<div data-for="build" class="my-build-q"><p class="my-hint">보통 착수부터 4~6개월 걸립니다. 운영 기록이 2~3개월 이상 쌓인 뒤 인증 심사를 받습니다. 아래는 아는 만큼만 적으셔도 됩니다. 심사비 견적과 심사 진행은 ST&amp;T가 안내해 드립니다.</p>' +
      '<div class="my-2col"><label>상시 인원(대략)<input name="staff" maxlength="20" inputmode="numeric" placeholder="예: 35" value="' + h(c.staff) + '"></label><label>사업장(위치·개수)<input name="sites" maxlength="200" placeholder="예: 본사 1곳(서울), 공장 1곳(화성)" value="' + h(c.sites) + '"></label></div>' +
      '<label>주요 업무 범위(가안)<input name="scope2" maxlength="500" placeholder="예: 자동차용 플라스틱 부품 제조" value="' + h(c.scope) + '"></label>' +
      '<label>지금 갖춘 문서 수준<select name="docLevel">' + ['', '거의 없음(처음 시작)', '일부 있음(사내 규정·업무 매뉴얼 등)', '다른 ISO 인증 문서가 있음'].map(function (x) { return '<option value="' + x + '"' + ((c.docLevel || '') === x ? ' selected' : '') + '>' + (x || '선택') + '</option>'; }).join('') + '</select></label></div>' +
      '<div class="my-3col" data-for="cert"><label>인증일(발급일)<input type="date" name="issue" value="' + h(c.issue) + '"></label><label>만료일<input type="date" name="expiry" value="' + h(c.expiry) + '"></label>' +
      '<label>다음 심사일(확정 시)<input type="date" name="nextAudit" value="' + h(c.nextAudit) + '"></label></div>' +
      '<label data-for="cert">심사 구분(확정 시)<select name="nextType"><option value="">자동 계산</option>' + ['1차 사후심사', '2차 사후심사', '갱신심사', '특별심사'].map(function (x) { return '<option' + (c.nextType === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<div class="my-row"><button class="btn btn-navy" type="submit">저장</button>' + (c.id && ME.user.role === 'owner' ? '<button class="btn-text my-del" type="button" id="certDel">이 인증 삭제</button>' : '') + '</div></form>';
  }
  bind['cert-new'] = bind['cert-edit'] = function () {
    var f = $('#fCert'), id = STATE.view === 'cert-edit' ? location.hash.split('/')[2] : '';
    var sync = function () { var b = f.mode.value === 'build'; $$('[data-for]', f).forEach(function (x) { x.hidden = x.dataset.for !== (b ? 'build' : 'cert'); }); };
    $$('input[name=mode]', f).forEach(function (r) { r.addEventListener('change', sync); }); sync();
    var oc = $('#certOcr', f);
    if (oc) oc.addEventListener('change', function () {
      var file = this.files && this.files[0], msg = $('#ocrMsg', f); if (!file) return;
      if (file.size > 10 * 1048576) return toast('10MB 이하 파일을 올려 주세요.', 1);
      msg.hidden = false; msg.className = 'my-ocr-msg'; msg.textContent = '인증서를 읽는 중입니다… (10~20초)';
      var rd = new FileReader();
      rd.onload = function () {
        call('cert.ocr', { name: file.name, mime: file.type, b64: String(rd.result).split(',')[1] || '' }).then(function (r) {
          if (!r || !r.ok) { msg.className = 'my-ocr-msg bad'; msg.textContent = (r && r.message) || '읽지 못했습니다. 직접 입력해 주세요.'; return; }
          var F = r.fields || {}, got = [];
          var put = function (name, v, label) { var el = f[name]; if (!el || !v || el.disabled) return; el.value = v; el.classList.add('my-auto'); got.push(label); };
          put('std', F.std, '규격'); put('certNo', F.certNo, '인증번호'); put('issue', F.issue, '인증일'); put('expiry', F.expiry, '만료일'); put('scope', F.scope, '인증 범위'); put('body', F.body, '인증기관');
          msg.className = 'my-ocr-msg ' + (got.length ? 'ok' : 'bad');
          msg.textContent = (got.length ? got.join(', ') + '을(를) 채웠습니다. 노란 칸을 인증서와 비교해 확인한 뒤 저장해 주세요.' : '값을 찾지 못했습니다. 직접 입력해 주세요.') + (r.message ? ' ' + r.message : '');
        });
      };
      rd.readAsDataURL(file);
    });
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', f); busy(btn, 1);
      var bm = f.mode.value === 'build';
      var c = bm ? { id: id, std: id ? certOf(id).std : f.std.value, mode: 'build', target: f.target.value, scope: f.scope2.value, staff: f.staff.value, sites: f.sites.value, docLevel: f.docLevel.value }
        : { id: id, std: id ? certOf(id).std : f.std.value, certNo: f.certNo.value, body: f.body.value, scope: f.scope.value, issue: f.issue.value, expiry: f.expiry.value, nextAudit: f.nextAudit.value, nextType: f.nextType.value, mode: 'cert' };
      call('cert.save', { cert: c }).then(function (r) { busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '저장하지 못했습니다.', 1); toast('저장했습니다.'); load(1).then(function () { go('#/cert/' + r.id); }); });
    });
    if ($('#certDel')) $('#certDel').addEventListener('click', function () {
      if (!window.confirm('이 인증을 목록에서 지울까요? 입력한 내용과 파일은 보관함에 남습니다.')) return;
      call('cert.delete', { id: id }).then(function (r) { if (!r || !r.ok) return toast((r && r.message) || '삭제하지 못했습니다.', 1); load(1).then(function () { go('#/care'); }); });
    });
  };

  /* ---------- 인증 상세: 입력·할 일·자료 편성·파일 ---------- */
  var DATA = {}, FILES = [], saveTimer = null;
  function certView() {
    var c = certOf(STATE.cert), s = certSummary(c), std = stdOf(c.std);
    if (!STATE.year) STATE.year = s.year;
    if (!location.hash.split('/')[4]) STATE.tab = 'guide';
    var years = {}; years[s.year] = 1; years[String(+s.year - 1)] = 1; years[String(+s.year + 1)] = 1;
    Object.keys(ME.inputs).forEach(function (k) { if (k.indexOf(c.id + '|') === 0) years[k.split('|')[1]] = 1; });
    var yopts = Object.keys(years).sort().map(function (y) { return '<a class="my-yr' + (y === STATE.year ? ' on" aria-current="true' : '') + '" href="#/cert/' + c.id + '/' + y + '/' + STATE.tab + '">' + y + '년' + (y === s.year ? '<small>' + (s.na ? h(s.na.type) : '심사') + '</small>' : +y < +s.year ? '<small>지난 기록</small>' : '<small>다음</small>') + '</a>'; }).join('');
    var ynote = STATE.year === s.year ? '<b>' + h(STATE.year) + '년</b> 자료를 보고 있습니다' + (s.na ? ' · 이번 심사: ' + h(s.na.type) + ' ' + h(s.na.date) : '') : +STATE.year < +s.year ? '<b>' + h(STATE.year) + '년</b> 지난 기록을 보고 있습니다 · 이번 심사 자료는 <a href="#/cert/' + c.id + '/' + s.year + '/' + STATE.tab + '">' + h(s.year) + '년</a>' : '<b>' + h(STATE.year) + '년</b> 다음 해 자료를 미리 보고 있습니다 · 이번 심사 자료는 <a href="#/cert/' + c.id + '/' + s.year + '/' + STATE.tab + '">' + h(s.year) + '년</a>';
    var tabs = c.mode === 'build' ? [['guide', '이번에 할 일'], ['road', '구축 로드맵'], ['docs', '문서 구축'], ['input', '운영 기록 입력'], ['apply', '심사 신청'], ['pack', '심사 대응 자료'], ['files', '증빙 파일']]
      : [['guide', '이번에 할 일'], ['input', '자료 입력'], ['tasks', '전체 일정'], ['pack', '심사 대응 자료 편성'], ['apply', '심사 신청'], ['files', '증빙 파일']];
    if (!tabs.some(function (t) { return t[0] === STATE.tab; })) STATE.tab = tabs[0][0];
    var base = '#/cert/' + c.id + '/' + STATE.year + '/';
    return '<div class="my-ch"><div><p class="my-k">' + h(std.full) + (c.certNo ? ' · ' + h(c.certNo) : '') + (c.body ? ' · ' + h(c.body) : '') + '</p><h1 class="my-h1">' + h(std.name) + '</h1>' +
      '<p class="my-muted">' + (c.mode === 'build' ? '<em class="my-tag-b">신규 구축</em> 목표 ' + h(c.target) : '인증일 ' + h(c.issue)) + (c.expiry ? ' · 만료 ' + h(c.expiry) : '') + (s.na ? ' · 다음 <b>' + h(s.na.type) + ' ' + h(s.na.date) + '</b>' + (s.na.set ? '(확정)' : '(예상)') : '') + ' · <a href="#/cert-edit/' + c.id + '">인증 정보 수정</a></p></div><div class="my-years" role="group" aria-label="심사 연도 선택"><span>심사 연도</span>' + yopts + '</div></div>' +
      '<p class="my-ynote' + (STATE.year === s.year ? '' : ' other') + '">' + ynote + '</p>' +
      '<div class="my-tabs" role="tablist">' + tabs.map(function (t) { return '<a role="tab" href="' + base + t[0] + '"' + (STATE.tab === t[0] ? ' class="on" aria-selected="true"' : '') + '>' + t[1] + '</a>'; }).join('') + '</div>' +
      '<div id="certBody" class="my-loading">불러오는 중…</div>';
  }
  bind.cert = function () {
    var c = certOf(STATE.cert);
    Promise.all([call('input.get', { certId: c.id, year: STATE.year }), call('file.list', { certId: c.id, year: STATE.year })]).then(function (rs) {
      DATA = (rs[0] && rs[0].data) || {}; FILES = (rs[1] && rs[1].files) || [];
      ME.inputs[c.id + '|' + STATE.year] = { data: DATA, updated: rs[0] && rs[0].updated };
      var b = $('#certBody'); b.className = '';
      if (STATE.tab === 'guide') { b.innerHTML = guideTab(c); bindGuide(c); }
      else if (STATE.tab === 'tasks' || STATE.tab === 'road') b.innerHTML = c.mode === 'build' ? roadTab(c) : tasksTab(c);
      else if (STATE.tab === 'docs') { b.innerHTML = docsTab(c); bindDocs(c); }
      else if (STATE.tab === 'apply') { b.innerHTML = '<div class="my-loading">불러오는 중…</div>'; applyTab(c); }
      else if (STATE.tab === 'pack') { b.innerHTML = packTab(c); bindPack(c); }
      else if (STATE.tab === 'files') { b.innerHTML = filesBlock(c, STATE.year, ''); bindFiles(c, STATE.year); }
      else { b.innerHTML = inputTab(c, rs[0]); bindInput(c); }
    });
  };
  function tasksTab(c) {
    var na = CareCalc.nextAudit(c, today()), t = CareCalc.tasks(SCHEMA, c, DATA, today());
    if (na && na.date.slice(0, 4) !== STATE.year) return '<div class="my-card"><p class="my-muted">할 일은 다음 심사(' + h(na.date) + ') 기준으로 계산합니다. ' + h(na.date.slice(0, 4)) + '년을 선택해 주세요.</p></div>';
    return '<div class="my-card"><h2 class="my-h2">' + (na ? h(na.type) + ' ' + h(na.date) + '까지의 할 일' : '할 일') + '</h2><p class="my-muted">ST&amp;T 표준 절차서(QP-01~04)의 작성 주기와 규격 요구사항을 기준으로, 심사일에서 거꾸로 계산했습니다. 항목을 누르면 할 일 안내가 열리고, 기록을 입력하고 실행 자료를 올리면 완료됩니다.</p>' + taskList(t) + '</div>';
  }
  function fieldHtml(sid, f, v) {
    var id = 'f_' + sid + '_' + f.k, req = f.req ? ' <em class="my-req">필수</em>' : '', hint = f.hint ? '<small class="my-hint">' + h(f.hint) + '</small>' : '';
    if (f.t === 'table') {
      var rows = (v && v.length ? v : [[]]);
      return '<div class="my-field my-tbl" data-k="' + f.k + '"><span class="my-lab">' + h(f.label) + req + '</span>' + hint + '<div class="my-tbl-wrap"><table><thead><tr>' + f.cols.map(function (x) { return '<th>' + h(x) + '</th>'; }).join('') + '<th></th></tr></thead><tbody>' +
        rows.map(function (r) { return tblRow(f, r); }).join('') + '</tbody></table></div><button type="button" class="my-addrow">+ 행 추가</button></div>';
    }
    var ctl;
    if (f.t === 'textarea') ctl = '<textarea id="' + id + '" data-k="' + f.k + '" rows="3">' + h(v) + '</textarea>';
    else if (f.t === 'select') ctl = '<select id="' + id + '" data-k="' + f.k + '"><option value="">선택</option>' + f.options.map(function (o) { return '<option' + (o === v ? ' selected' : '') + '>' + h(o) + '</option>'; }).join('') + '</select>';
    else ctl = '<input id="' + id + '" data-k="' + f.k + '" type="' + (f.t === 'date' ? 'date' : f.t === 'number' ? 'number' : 'text') + '" value="' + h(v) + '"' + (f.t === 'number' ? ' min="0"' : '') + '>';
    return '<div class="my-field"><label for="' + id + '" class="my-lab">' + h(f.label) + req + '</label>' + hint + ctl + '</div>';
  }
  function tblRow(f, r) { return '<tr>' + f.cols.map(function (x, i) { return '<td><input aria-label="' + h(x) + '" value="' + h((r || [])[i]) + '"></td>'; }).join('') + '<td><button type="button" class="my-delrow" aria-label="행 삭제">×</button></td></tr>'; }
  function inputTab(c, meta) {
    var std = stdOf(c.std), cur = STATE.sec && std.sections.indexOf(STATE.sec) > -1 ? STATE.sec : std.sections[0];
    var list = std.sections.map(function (sid) {
      var s = SCHEMA.sections[sid], r = CareCalc.secRate(SCHEMA, sid, DATA), n = FILES.filter(function (f) { return f.cat === sid; }).length;
      return '<a href="#/cert/' + c.id + '/' + STATE.year + '/input/' + sid + '" class="' + (sid === cur ? 'on' : '') + '"><i class="my-dot ' + (r >= 1 ? 'ok' : r > 0 ? 'mid' : '') + '"></i><span><b>' + h(s.title) + '</b><small>' + h(s.form) + (n ? ' · 파일 ' + n : '') + '</small></span></a>';
    }).join('');
    var s = SCHEMA.sections[cur], v = DATA[cur] || {};
    return '<div class="my-input"><nav class="my-secs" aria-label="입력 항목">' + list + '<p class="my-muted my-sm">준비율 ' + CareCalc.progress(SCHEMA, c, DATA) + '% · 마지막 저장 ' + h((meta && meta.updated) || '-') + '</p></nav>' +
      '<form class="my-card my-sec-form" id="fSec" data-sec="' + cur + '"><p class="my-k">' + h(s.form) + ' · 조항 ' + h(s.clause) + '</p><h2 class="my-h2">' + h(s.title) + '</h2><p class="my-help">' + h(s.help) + '</p>' +
      s.fields.map(function (f) { return fieldHtml(cur, f, v[f.k]); }).join('') +
      '<div class="my-upl"><b>이 항목 증빙 파일</b><span class="my-muted">교육 사진·출석부, 내부심사 체크리스트, 회의록 등 원본을 올려 두면 자료 편성 때 첨부 목록에 들어갑니다.</span>' +
      '<ul class="my-files-mini">' + FILES.filter(function (f) { return f.cat === cur; }).map(function (f) { return '<li><button type="button" class="my-dl" data-id="' + h(f.id) + '">' + h(f.name) + '</button> <small>' + mb(f.size) + '</small></li>'; }).join('') + '</ul>' +
      '<label class="btn btn-sm btn-line-d">파일 올리기<input type="file" class="sr" id="secFile" multiple></label></div>' +
      '<div class="my-row my-save"><span id="saveState" class="my-muted">입력하면 자동 저장됩니다</span><button class="btn btn-navy" type="submit">저장</button></div></form></div>';
  }
  function collect(form) {
    var sid = form.dataset.sec, s = SCHEMA.sections[sid], o = {};
    s.fields.forEach(function (f) {
      if (f.t === 'table') {
        o[f.k] = $$('.my-tbl[data-k="' + f.k + '"] tbody tr', form).map(function (tr) { return $$('input', tr).map(function (i) { return i.value.trim(); }); })
          .filter(function (r) { return r.some(String); });
      } else { var el = $('[data-k="' + f.k + '"]', form); o[f.k] = el ? el.value.trim() : ''; }
    });
    return o;
  }
  function bindInput(c) {
    var form = $('#fSec'), sid = form.dataset.sec;
    var save = function (manual) {
      clearTimeout(saveTimer); DATA[sid] = collect(form);
      $('#saveState').textContent = '저장 중…';
      call('input.save', { certId: c.id, year: STATE.year, data: DATA, section: manual ? SCHEMA.sections[sid].title : '' }).then(function (r) {
        if (!r || !r.ok) { $('#saveState').textContent = '저장 실패'; return toast((r && r.message) || '저장하지 못했습니다.', 1); }
        $('#saveState').textContent = '저장됨 ' + new Date().toTimeString().slice(0, 5);
        ME.inputs[c.id + '|' + STATE.year] = { data: DATA, updated: r.updated };
        var a = $('.my-secs a.on .my-dot'), rr = CareCalc.secRate(SCHEMA, sid, DATA); if (a) a.className = 'my-dot ' + (rr >= 1 ? 'ok' : rr > 0 ? 'mid' : '');
        if (manual) toast('저장했습니다.');
      });
    };
    form.addEventListener('input', function () { $('#saveState').textContent = '입력 중…'; clearTimeout(saveTimer); saveTimer = setTimeout(function () { save(0); }, 1500); });
    form.addEventListener('submit', function (e) { e.preventDefault(); save(1); });
    form.addEventListener('click', function (e) {
      var t = e.target;
      if (t.classList.contains('my-addrow')) { var f = SCHEMA.sections[sid].fields.filter(function (x) { return x.k === t.parentNode.dataset.k; })[0]; $('tbody', t.parentNode).insertAdjacentHTML('beforeend', tblRow(f, [])); }
      if (t.classList.contains('my-delrow')) { var tr = t.closest('tr'), tb = tr.parentNode; tr.parentNode.removeChild(tr); if (!tb.children.length) { var f2 = SCHEMA.sections[sid].fields.filter(function (x) { return x.k === tb.closest('.my-tbl').dataset.k; })[0]; tb.insertAdjacentHTML('beforeend', tblRow(f2, [])); } form.dispatchEvent(new Event('input')); }
      if (t.classList.contains('my-dl')) download(t.dataset.id);
    });
    $('#secFile').addEventListener('change', function () { upload(this.files, c.id, STATE.year, sid, function () { bind.cert(); }); });
  }

  /* ---------- 심사 대응 자료 편성 ---------- */
  var DAY_CHECK = ['유효한 인증서 사본과 인증 범위', '경영시스템 매뉴얼·절차서 최신본(개정 이력 포함)', '조직도와 책임·권한표', '지난 외부심사 보고서와 부적합 시정조치 결과',
    '적용 법규 목록과 준수 평가 기록', '심사 당일 참석자(대표이사·책임자·부서장)와 현장 동선', '원본 기록(교육 출석부, 회의록, 점검표 등) 비치 위치'];
  function packTab(c) {
    var std = stdOf(c.std), rows = std.sections.map(function (sid) {
      var s = SCHEMA.sections[sid], r = CareCalc.secRate(SCHEMA, sid, DATA), n = FILES.filter(function (f) { return f.cat === sid; }).length;
      return '<tr><td>' + h(s.form) + '</td><td><a href="#/cert/' + c.id + '/' + STATE.year + '/input/' + sid + '">' + h(s.title) + '</a></td><td>' + (r >= 1 ? '<span class="my-ok">작성 완료</span>' : r > 0 ? '<span class="my-mid">일부 작성</span>' : '<span class="my-no">작성 필요</span>') + '</td><td>' + (n || '-') + '</td></tr>';
    }).join('');
    var packs = FILES.filter(function (f) { return f.cat === 'pack'; });
    return '<div class="my-card"><h2 class="my-h2">' + h(STATE.year) + '년 ' + h(std.name) + ' 심사 대응 자료</h2>' +
      '<p class="my-muted">입력한 내용을 ST&amp;T 표준 양식 순서대로 한 묶음으로 편성합니다. 비어 있는 필수 항목은 빨간 <b>【작성 필요】</b>로 표시되니, 심사 전에 채우거나 원본 기록으로 보완하세요. 이 시스템은 입력하지 않은 활동을 한 것처럼 만들지 않습니다.</p>' +
      '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>양식</th><th>항목</th><th>상태</th><th>증빙 파일</th></tr></thead><tbody>' + rows + '</tbody></table></div>' +
      '<div class="my-row my-gap my-mt"><button class="btn btn-navy" id="pView" type="button">미리보기·인쇄(PDF)</button><button class="btn btn-line-d" id="pWord" type="button">Word(.doc) 내려받기</button>' +
      '<button class="btn btn-y" id="pSave" type="button">보관함에 PDF로 저장</button></div></div>' +
      '<div class="my-card"><h2 class="my-h2">저장된 편성본</h2>' + (packs.length ? '<ul class="my-files-mini">' + packs.map(function (f) { return '<li><button type="button" class="my-dl" data-id="' + h(f.id) + '">' + h(f.name) + '</button> <small>' + h(f.at) + ' · ' + h(f.by) + '</small></li>'; }).join('') + '</ul>' : '<p class="my-muted">아직 저장한 편성본이 없습니다. 저장할 때마다 날짜별로 남아 이력처럼 비교할 수 있습니다.</p>') + '</div>';
  }
  function packHtml(c) {
    var std = stdOf(c.std), na = CareCalc.nextAudit(c, today()), now = new Date();
    var miss = '<span class="miss">【작성 필요】</span>';
    var val = function (f, v) {
      if (f.t === 'table') {
        var rows = (v || []).filter(function (r) { return r && r.some(String); });
        if (!rows.length) return f.req ? miss : '-';
        return '<table class="t"><thead><tr>' + f.cols.map(function (x) { return '<th>' + h(x) + '</th>'; }).join('') + '</tr></thead><tbody>' + rows.map(function (r) { return '<tr>' + f.cols.map(function (x, i) { return '<td>' + h(r[i] || '') + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody></table>';
      }
      return CareCalc.filled(v) ? h(v).replace(/\n/g, '<br>') : f.req ? miss : '-';
    };
    var sum = std.sections.map(function (sid) { var s = SCHEMA.sections[sid], r = CareCalc.secRate(SCHEMA, sid, DATA); return '<tr><td>' + h(s.form) + '</td><td>' + h(s.title) + '</td><td>' + h(s.clause) + '</td><td>' + (r >= 1 ? '완료' : r > 0 ? '<b style="color:#b26a00">일부</b>' : '<b style="color:#c62828">작성 필요</b>') + '</td></tr>'; }).join('');
    var body = std.sections.map(function (sid, i) {
      var s = SCHEMA.sections[sid], v = DATA[sid] || {}, fl = FILES.filter(function (f) { return f.cat === sid; });
      return '<section class="pg"><h2>' + (i + 1) + '. ' + h(s.title) + ' <small>' + h(s.form) + ' · ' + h(std.name) + ' ' + h(s.clause) + '</small></h2><p class="help">' + h(s.help) + '</p>' +
        '<table class="kv">' + s.fields.map(function (f) { return '<tr><th>' + h(f.label) + '</th><td>' + val(f, v[f.k]) + '</td></tr>'; }).join('') + '</table>' +
        '<p class="att"><b>첨부 증빙</b> ' + (fl.length ? fl.map(function (f) { return h(f.name); }).join(', ') : '없음(원본 기록 위치를 확인하세요)') + '</p></section>';
    }).join('');
    var css = '*{box-sizing:border-box}body{font-family:"Noto Sans KR",Pretendard,"Malgun Gothic",sans-serif;color:#141421;margin:0;padding:28px 34px;font-size:12.5px;line-height:1.6;word-break:keep-all}' +
      'h1{font-size:24px;margin:0 0 4px}h2{font-size:16px;border-bottom:2px solid #141421;padding-bottom:6px;margin:26px 0 8px}h2 small{font-size:11px;color:#7a7c8c;font-weight:500;margin-left:6px}' +
      'table{border-collapse:collapse;width:100%}th,td{border:1px solid #d7d9e0;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f5f6f9;font-weight:700}.kv th{width:30%}' +
      '.t th{background:#eef1f7}.help{color:#4a4b5c;margin:0 0 8px}.att{margin:6px 0 0;color:#4a4b5c}.miss{color:#c62828;font-weight:800}.cover{border:2px solid #141421;padding:22px 24px;margin-bottom:14px}' +
      '.cover p{margin:2px 0}.note{font-size:11px;color:#7a7c8c;margin-top:24px}.pg{break-inside:auto}@media print{body{padding:0}h2{break-after:avoid}.pg{break-before:auto}}';
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + h(ME.company.name + ' ' + std.name + ' ' + STATE.year + ' 심사 대응 자료') + '</title><style>' + css + '</style></head><body>' +
      '<div class="cover"><p style="color:#2F568E;font-weight:700">' + h(std.name) + ' ' + h(std.full) + '</p><h1>' + h(STATE.year) + '년 심사 대응 자료</h1>' +
      '<p><b>회사</b> ' + h(ME.company.name) + (c.certNo ? ' · <b>인증번호</b> ' + h(c.certNo) : '') + (c.body ? ' · <b>인증기관</b> ' + h(c.body) : '') + '</p>' +
      '<p><b>심사</b> ' + (na ? h(na.type) + ' ' + h(na.date) + (na.set ? '' : '(예상)') : '-') + ' · <b>인증 범위</b> ' + h(c.scope || (DATA.basic && DATA.basic.scope) || '-') + '</p>' +
      '<p><b>편성일</b> ' + CareCalc.iso(now) + ' · <b>편성자</b> ' + h(ME.user.name) + ' · <b>준비율</b> ' + CareCalc.progress(SCHEMA, c, DATA) + '%</p></div>' +
      '<h2>작성 현황</h2><table><thead><tr><th>양식</th><th>항목</th><th>조항</th><th>상태</th></tr></thead><tbody>' + sum + '</tbody></table>' + body +
      '<section class="pg"><h2>' + (std.sections.length + 1) + '. 심사 당일 준비 체크리스트</h2><table>' + DAY_CHECK.map(function (x) { return '<tr><td style="width:28px">☐</td><td>' + h(x) + '</td></tr>'; }).join('') + '</table></section>' +
      '<p class="note">이 자료는 ' + h(ME.company.name) + '이(가) 입력한 사실을 ST&amp;T 표준 양식 순서로 정리한 것입니다. 심사에서는 원본 기록과 대조하므로, 내용이 실제 활동과 같은지 확인한 뒤 사용하세요. 작성: ST&amp;T 인증 케어(stnt.co.kr/care/)</p></body></html>';
  }
  function bindPack(c) {
    var name = ME.company.name + '_' + stdOf(c.std).name.replace(/[\\/:*?"<>|]/g, '') + '_' + STATE.year + '_심사대응자료_' + CareCalc.iso(new Date());
    $('#pView').addEventListener('click', function () {
      var w = window.open('', '_blank'); if (!w) return toast('팝업이 막혀 있습니다. 팝업을 허용해 주세요.', 1);
      w.document.open(); w.document.write(packHtml(c).replace('</body>', '<script>setTimeout(function(){print()},400)<\/script></body>')); w.document.close();
    });
    $('#pWord').addEventListener('click', function () { saveBlob(new Blob(['﻿' + packHtml(c)], { type: 'application/msword' }), name + '.doc'); });
    $('#pSave').addEventListener('click', function () {
      var btn = this; busy(btn, 1, 'PDF 만드는 중…');
      call('pack.save', { certId: c.id, year: STATE.year, name: name, html: packHtml(c) }).then(function (r) { busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '저장하지 못했습니다.', 1); toast('보관함에 저장했습니다.'); bind.cert(); });
    });
    $$('.my-dl', $('#certBody')).forEach(function (b) { b.addEventListener('click', function () { download(b.dataset.id); }); });
  }

  /* ---------- 파일 ---------- */
  function catName(cat) { return cat === 'pack' ? '자료 편성본' : cat === 'cert' ? '인증서 원본' : SCHEMA.sections[cat] ? SCHEMA.sections[cat].title : '기타'; }
  function filesBlock(c, year, all) {
    var list = all ? FILES : FILES.filter(function (f) { return f.cat !== 'pack'; });
    var opts = '<option value="etc">기타</option>' + (c ? stdOf(c.std).sections.map(function (s) { return '<option value="' + s + '">' + h(SCHEMA.sections[s].title) + '</option>'; }).join('') : '');
    return '<div class="my-card"><div class="my-row my-gap"><label class="my-inline">분류 <select id="upCat">' + opts + '</select></label><label class="btn btn-navy btn-sm">파일 올리기<input type="file" class="sr" id="upFile" multiple></label>' +
      '<span class="my-muted my-sm">파일 하나 10MB까지 · 사용 ' + mb(ME.used || 0) + ' / ' + ME.plan.gb + 'GB</span></div>' +
      (list.length ? '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>파일명</th>' + (all ? '<th>인증·연도</th>' : '') + '<th>분류</th><th>크기</th><th>올린 사람·일시</th><th></th></tr></thead><tbody>' + list.map(function (f) {
        var cc = certOf(f.certId);
        return '<tr><td><button type="button" class="my-dl" data-id="' + h(f.id) + '">' + h(f.name) + '</button></td>' + (all ? '<td>' + h(cc ? stdOf(cc.std).name : '-') + ' · ' + h(f.year) + '</td>' : '') + '<td>' + h(catName(f.cat)) + '</td><td>' + mb(f.size) + '</td><td>' + h(f.by) + '<br><small>' + h(f.at) + '</small></td><td><button type="button" class="my-rm" data-id="' + h(f.id) + '" aria-label="삭제">삭제</button></td></tr>';
      }).join('') + '</tbody></table></div>' : '<p class="my-muted">아직 올린 파일이 없습니다.</p>') + '</div>';
  }
  function bindFiles(c, year) {
    var box = $('#certBody') || $('#filesBox');
    $('#upFile').addEventListener('change', function () { upload(this.files, c ? c.id : ($('#upCert') ? $('#upCert').value : ''), year || ($('#upYear') ? $('#upYear').value : ''), $('#upCat').value, function () { c ? bind.cert() : bind.files(); }); });
    $$('.my-dl', box).forEach(function (b) { b.addEventListener('click', function () { download(b.dataset.id); }); });
    $$('.my-rm', box).forEach(function (b) { b.addEventListener('click', function () {
      if (!window.confirm('이 파일을 지울까요?')) return;
      call('file.delete', { id: b.dataset.id }).then(function (r) { if (!r || !r.ok) return toast((r && r.message) || '지우지 못했습니다.', 1); toast('지웠습니다.'); c ? bind.cert() : bind.files(); });
    }); });
  }
  function upload(files, certId, year, cat, done) {
    files = Array.prototype.slice.call(files || []); if (!files.length) return;
    var n = 0;
    var next = function () {
      var f = files[n++]; if (!f) { toast('올렸습니다.'); load(1); return; }
      if (f.size > 10 * 1048576) { toast(f.name + ': 10MB를 넘어 올리지 못했습니다.', 1); return next(); }
      toast('올리는 중… ' + f.name);
      var rd = new FileReader();
      rd.onload = function () { call('file.upload', { certId: certId, year: year, cat: cat, name: f.name, mime: f.type, b64: String(rd.result).split(',')[1] || '' }).then(function (r) { if (!r || !r.ok) toast((r && r.message) || '올리지 못했습니다.', 1); next(); }); };
      rd.readAsDataURL(f);
    };
    next();
  }
  function saveBlob(blob, name) { var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000); }
  function download(id) {
    toast('내려받는 중…');
    call('file.get', { id: id }).then(function (r) {
      if (!r || !r.ok) return toast((r && r.message) || '내려받지 못했습니다.', 1);
      var bin = atob(r.b64), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
      saveBlob(new Blob([u], { type: r.mime || 'application/octet-stream' }), r.name);
    });
  }
  function filesView() {
    return '<h1 class="my-h1">자료 보관함</h1><p class="my-muted">연도별 증빙과 자료 편성본이 회사 보관함에 모입니다. 회사 구성원만 볼 수 있고, 올림·내려받기·삭제는 이력에 남습니다.</p><div id="filesBox" class="my-loading">불러오는 중…</div>';
  }
  bind.files = function () {
    call('file.list', {}).then(function (r) {
      FILES = (r && r.files) || [];
      var b = $('#filesBox'); b.className = '';
      var co = (ME.certs || []).map(function (c) { return '<option value="' + c.id + '">' + h(stdOf(c.std).name) + '</option>'; }).join('');
      var y = new Date().getFullYear();
      b.innerHTML = '<div class="my-row my-gap my-mb"><label class="my-inline">인증 <select id="upCert"><option value="">공통</option>' + co + '</select></label><label class="my-inline">연도 <select id="upYear">' + [y - 1, y, y + 1].map(function (x) { return '<option' + (x === y ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label></div>' + filesBlock(null, '', 1);
      bindFiles(null, '');
    });
  };
  bind.log = function () {
    call('log.list', {}).then(function (r) {
      var l = (r && r.logs) || [], b = $('#logBox');
      b.innerHTML = l.length ? '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>일시</th><th>사용자</th><th>작업</th><th>대상</th><th>내용</th></tr></thead><tbody>' +
        l.map(function (x) { return '<tr><td>' + h(x.at) + '</td><td>' + h(x.email) + '</td><td>' + h(x.act) + '</td><td>' + h(x.target) + '</td><td>' + h(x.detail) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="my-muted">아직 이력이 없습니다.</p>';
    });
  };

  /* ---------- 회사·구성원·내 정보 ---------- */
  function companyView() {
    var co = ME.company, own = ME.user.role === 'owner', dis = own ? '' : ' disabled', pend = ME.members.filter(function (m) { return m.status === '승인 대기'; });
    return '<h1 class="my-h1">회사·구성원</h1>' + (own && pend.length ? '<div class="my-warn">가입 신청 ' + pend.length + '건이 있습니다. 같은 회사 담당자가 맞는지 확인하고 아래 구성원 표에서 승인해 주세요.</div>' : '') +
      '<div class="my-grid2"><form id="fCo" class="my-card my-form"><h2 class="my-h2">회사 정보</h2>' + (own ? '' : '<p class="my-muted">회사 정보는 회사 관리자만 고칠 수 있습니다.</p>') +
      '<label>회사명<input name="name" maxlength="80" value="' + h(co.name) + '"' + dis + '></label><div class="my-2col"><label>사업자등록번호<input name="bizNo" value="' + h(co.bizNo) + '"' + dis + '></label><label>대표전화<input name="tel" value="' + h(co.tel) + '"' + dis + '></label></div>' +
      '<label>업종<input name="industry" value="' + h(co.industry) + '"' + dis + '></label>' +
      '<h3 class="my-h3" id="taxinfo">세금계산서 발행 정보</h3><p class="my-help">심사비 세금계산서는 인증기관이, 인증 케어 구독료 세금계산서는 ST&amp;T(에스티앤티 주식회사)가 이 정보로 발행합니다. 심사 신청을 접수할 때 ST&amp;T가 인증기관에 그대로 전달합니다. 사업자등록증과 같게 적어 주세요.</p>' +
      '<div class="my-2col"><label>대표자명<input name="ceo" maxlength="40" value="' + h(co.ceo) + '"' + dis + '></label><label>세금계산서 받을 메일 <b class="my-req">필수</b><input type="email" name="taxEmail" value="' + h(co.taxEmail) + '"' + dis + '></label></div>' +
      '<label>사업장 주소<input name="addr" maxlength="200" value="' + h(co.addr) + '"' + dis + '></label>' +
      '<div class="my-2col"><label>업태<input name="bizType" maxlength="60" placeholder="예: 제조업" value="' + h(co.bizType) + '"' + dis + '></label><label>종목<input name="bizItem" maxlength="100" placeholder="예: 자동차 부품" value="' + h(co.bizItem) + '"' + dis + '></label></div>' +
      '<label>세금계산서 담당자(이름·연락처)<input name="taxContact" maxlength="80" placeholder="예: 재무팀 김회계 02-000-0000" value="' + h(co.taxContact) + '"' + dis + '></label>' +
      (own ? '<button class="btn btn-navy" type="submit">저장</button>' : '') + '</form>' +
      '<form id="fMe" class="my-card my-form"><h2 class="my-h2">내 정보</h2><p class="my-muted">' + h(ME.user.email) + '</p><label>이름<input name="name" value="' + h(ME.user.name) + '"></label><label>휴대폰<input name="phone" value="' + h(ME.user.phone) + '"></label>' +
      '<label class="my-check"><input type="checkbox" name="notify"' + (ME.user.notify ? ' checked' : '') + '> 할 일·심사 일정 알림 메일 받기</label>' +
      '<label class="my-check"><input type="checkbox" name="mkt"' + (ME.user.mkt ? ' checked' : '') + '> 인증·규제 소식과 상담 안내 메일 받기(광고성 정보, 선택)</label><button class="btn btn-navy" type="submit">저장</button></form></div>' +
      '<div class="my-card"><h2 class="my-h2">구성원 <small>' + ME.members.length + ' / ' + (ME.plan.users > 90 ? '무제한' : ME.plan.users + '명') + '</small></h2><p class="my-muted">담당자마다 본인 이메일로 로그인합니다. 초대하거나, 담당자가 같은 사업자등록번호로 가입 신청하면 승인해 주세요. 퇴사자는 삭제하면 바로 로그인이 막히고, 올린 자료와 이력은 회사에 그대로 남습니다. 회사 관리자가 바뀌면 "관리자 넘기기"를 써 주세요.</p>' +
      '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>이메일</th><th>이름</th><th>역할</th><th>상태</th><th>최근 로그인</th><th></th></tr></thead><tbody>' + ME.members.map(function (m) {
        return '<tr><td>' + h(m.email) + '</td><td>' + h(m.name) + '</td><td>' + (m.role === 'owner' ? '회사 관리자' : '구성원') + '</td><td>' + h(m.status) + '</td><td>' + h(m.last || '-') + '</td><td>' + (own && m.status === '승인 대기' ? '<button type="button" class="btn btn-sm btn-navy" data-appr="' + h(m.email) + '">승인</button> <button type="button" class="btn-text" data-rej="' + h(m.email) + '">거절</button>' :
          own && m.role !== 'owner' ? (m.status === '사용' ? '<button type="button" class="btn-text" data-own="' + h(m.email) + '">관리자 넘기기</button> ' : '') + '<button type="button" class="my-rm" data-email="' + h(m.email) + '">삭제</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      (own ? '<form id="fInv" class="my-row my-gap my-mt"><input type="email" name="email" required placeholder="초대할 이메일" class="my-inp"><input name="name" placeholder="이름" class="my-inp my-inp-s"><button class="btn btn-navy btn-sm" type="submit">초대 메일 보내기</button></form>' : '') + '</div>';
  }
  bind.company = function () {
    var f = $('#fCo');
    f.addEventListener('submit', function (e) { e.preventDefault(); call('company.save', { name: f.name.value, bizNo: f.bizNo.value, tel: f.tel.value, industry: f.industry.value, taxEmail: f.taxEmail.value, ceo: f.ceo.value, addr: f.addr.value, bizType: f.bizType.value, bizItem: f.bizItem.value, taxContact: f.taxContact.value }).then(done); });
    var m = $('#fMe');
    m.addEventListener('submit', function (e) { e.preventDefault(); call('profile.save', { name: m.name.value, phone: m.phone.value, notify: m.notify.checked, mkt: m.mkt.checked }).then(done); });
    if ($('#fInv')) $('#fInv').addEventListener('submit', function (e) { e.preventDefault(); var t = this; call('member.invite', { email: t.email.value, name: t.name.value }).then(done); });
    $$('[data-appr]').forEach(function (b) { b.addEventListener('click', function () { call('member.approve', { email: b.dataset.appr, ok: true }).then(done); }); });
    $$('[data-rej]').forEach(function (b) { b.addEventListener('click', function () { if (window.confirm(b.dataset.rej + ' 가입 신청을 거절할까요?')) call('member.approve', { email: b.dataset.rej, ok: false }).then(done); }); });
    $$('[data-own]').forEach(function (b) { b.addEventListener('click', function () { if (window.confirm(b.dataset.own + '님에게 회사 관리자를 넘길까요? 넘기면 나는 구성원이 됩니다.')) call('member.owner', { email: b.dataset.own }).then(done); }); });
    $$('.my-rm[data-email]').forEach(function (b) { b.addEventListener('click', function () { if (window.confirm(b.dataset.email + ' 구성원을 삭제할까요?')) call('member.remove', { email: b.dataset.email }).then(done); }); });
    function done(r) { if (!r || !r.ok) return toast((r && r.message) || '처리하지 못했습니다.', 1); toast('저장했습니다.'); load(1); }
  };

  /* ---------- 요금제·결제 ---------- */
  var CYCLE = 'month';
  function planView() {
    var p = ME.plan, own = ME.user.role === 'owner';
    var cards = SCHEMA.plans.map(function (x) {
      var price = CYCLE === 'year' ? x.year : x.month, cur = p.id === x.id && p.active;
      return '<div class="my-plan' + (x.tag ? ' hot' : '') + '">' + (x.tag ? '<span class="my-plan-tag">' + h(x.tag) + '</span>' : '') + '<h3>' + h(x.name) + '</h3><p class="my-price"><b>' + won(price) + '</b>원 / ' + (CYCLE === 'year' ? '연' : '월') + ' <small>VAT 별도</small></p>' +
        '<ul>' + x.pts.map(function (t) { return '<li>' + h(t) + '</li>'; }).join('') + '</ul>' +
        (own ? '<button class="btn ' + (x.tag ? 'btn-y' : 'btn-navy') + ' btn-block" data-plan="' + x.id + '" type="button">' + (cur ? '이용 기간 연장' : '이 요금제로 신청') + '</button>' : '') + '</div>';
    }).join('');
    return '<h1 class="my-h1">요금제·결제</h1>' +
      '<div class="my-card my-now"><div><span class="my-k">현재</span><b>' + h(p.name) + '</b> ' + (p.end ? '· ' + h(p.end) + '까지' : '') + (p.active ? '' : ' <span class="my-badge bad">종료</span>') + '</div>' +
      '<div class="my-muted">규격 ' + ME.certs.length + ' / ' + (p.stds > 8 ? '무제한' : p.stds + '종') + ' · 구성원 ' + ME.members.length + ' / ' + (p.users > 90 ? '무제한' : p.users + '명') + ' · 보관 ' + mb(ME.used || 0) + ' / ' + p.gb + 'GB</div></div>' +
      '<div class="my-cyc" role="group" aria-label="결제 주기"><button type="button" data-c="month"' + (CYCLE === 'month' ? ' class="on"' : '') + '>월간</button><button type="button" data-c="year"' + (CYCLE === 'year' ? ' class="on"' : '') + '>연간(2개월 할인)</button></div>' +
      '<div class="my-plans">' + cards + '</div>' +
      '<p class="my-muted my-sm">연간 요금제는 세금계산서 발행 후 계좌이체로 결제합니다. 카드 자동결제는 ' + (ME.card && CFG.tossKey ? '등록한 카드로 매 주기 자동 결제되며 언제든 해지할 수 있습니다.' : 'PG 계약 후 열립니다.') + ' 인증기관 심사비는 포함되지 않으며, 심사비 세금계산서는 인증기관이 따로 발행합니다(이 화면의 세금계산서는 ST&amp;T 구독료 건입니다). 해지·환불 기준은 <a href="' + (CFG.root || '../') + 'terms/">이용약관</a>을 따릅니다.</p>' +
      '<div id="payBox"></div>';
  }
  bind.plan = function () {
    $$('.my-cyc button').forEach(function (b) { b.addEventListener('click', function () { CYCLE = b.dataset.c; render(); }); });
    $$('[data-plan]').forEach(function (b) { b.addEventListener('click', function () { payForm(b.dataset.plan); }); });
  };
  function payForm(planId) {
    var x = SCHEMA.plans.filter(function (p) { return p.id === planId; })[0], amt = CYCLE === 'year' ? x.year : x.month, card = ME.card && CFG.tossKey;
    var box = $('#payBox');
    box.innerHTML = '<form id="fPay" class="my-card my-form"><h2 class="my-h2">' + h(x.name) + ' ' + (CYCLE === 'year' ? '연간' : '월간') + ' · ' + won(Math.round(amt * 1.1)) + '원 (VAT 포함)</h2>' +
      '<div class="my-pm"><label><input type="radio" name="m" value="invoice" checked> 세금계산서·계좌이체</label>' + (card ? '<label><input type="radio" name="m" value="card"> 카드 자동결제</label>' : '<label class="off"><input type="radio" disabled> 카드 자동결제 (준비 중)</label>') + '</div>' +
      '<label>세금계산서 받을 메일<input type="email" name="taxEmail" value="' + h(ME.company.taxEmail) + '"></label><label>요청 사항<input name="memo" maxlength="300" placeholder="예: 발행일 지정, 담당자"></label>' +
      '<button class="btn btn-y" type="submit">신청하기</button></form>';
    box.scrollIntoView({ behavior: 'smooth' });
    $('#fPay').addEventListener('submit', function (e) {
      e.preventDefault(); var f = this, btn = $('button', f);
      if (f.m.value === 'card') return cardPay(planId);
      busy(btn, 1);
      call('plan.request', { plan: planId, cycle: CYCLE, taxEmail: f.taxEmail.value, memo: f.memo.value }).then(function (r) {
        busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '신청하지 못했습니다.', 1);
        box.innerHTML = '<div class="my-card"><h2 class="my-h2">신청을 받았습니다</h2><p>영업일 1일 안에 세금계산서와 입금 계좌를 메일로 보내 드립니다. 입금이 확인되면 이용 기간이 바로 연장됩니다.</p></div>';
      });
    });
  }
  function cardPay(planId) {
    var s = document.createElement('script'); s.src = 'https://js.tosspayments.com/v2/standard';
    s.onload = function () {
      var back = location.origin + location.pathname + '?plan=' + planId + '&cycle=' + CYCLE;
      window.TossPayments(CFG.tossKey).payment({ customerKey: 'stt-' + ME.company.id }).requestBillingAuth({
        method: 'CARD', successUrl: back, failUrl: back + '&fail=1', customerEmail: ME.user.email, customerName: ME.company.name
      }).catch(function (e) { toast((e && e.message) || '카드 등록을 취소했습니다.', 1); });
    };
    document.head.appendChild(s);
  }
  function payReturn(qs) {
    history.replaceState(null, '', location.pathname + '#/plan');
    if (qs.get('fail')) { toast('카드 등록에 실패했습니다.', 1); return load(); }
    call('pay.billing', { authKey: qs.get('authKey'), plan: qs.get('plan'), cycle: qs.get('cycle') }).then(function (r) {
      toast(r && r.ok ? '결제가 완료되었습니다.' : (r && r.message) || '결제하지 못했습니다.', !(r && r.ok)); load();
    });
  }

  /* ---------- 관리자 ---------- */
  bind.admin = function () {
    call('admin.list', {}).then(function (r) {
      var b = $('#adminBox'); if (!r || !r.ok) { b.textContent = (r && r.message) || '불러오지 못했습니다.'; return; }
      var popts = SCHEMA.plans.map(function (p) { return '<option value="' + p.id + '">' + h(p.name) + '</option>'; }).join('');
      b.innerHTML = '<p class="my-muted my-sm">서버(Apps Script) 버전: <b>' + h(r.apiVer || '이전 버전(2026-12-30 만료일 알림 전)') + '</b></p><div class="my-card"><h2 class="my-h2">결제 신청 <small>' + r.requests.length + '건</small></h2>' + (r.requests.length ? '<table class="my-stat"><thead><tr><th>신청일</th><th>회사</th><th>요금제</th><th>금액</th><th></th></tr></thead><tbody>' +
        r.requests.map(function (q) { var co = r.companies.filter(function (c) { return c.id === q.cid; })[0] || {}; return '<tr><td>' + h(q.at) + '</td><td>' + h(co.name) + '</td><td>' + h(q.plan) + ' ' + (q.cycle === 'year' ? '연간' : '월간') + '</td><td>' + won(q.amount) + '원</td><td><button class="btn btn-sm btn-navy" data-ok="' + h(q.cid) + '" data-plan="' + h(q.plan) + '" data-cycle="' + h(q.cycle) + '" data-row="' + q.row + '">입금 확인·켜기</button></td></tr>'; }).join('') + '</tbody></table>' : '<p class="my-muted">대기 중인 신청이 없습니다.</p>') + '</div>' +
        '<div class="my-card"><h2 class="my-h2">가입 회사 <small>' + r.companies.length + '곳</small></h2><div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>회사</th><th>이용 상태(동종업 확인)</th><th>관리자</th><th>규격</th><th>요금제·상태</th><th>기간</th><th>변경</th></tr></thead><tbody>' +
        r.companies.slice().sort(function (a, b2) { var o = { '확인': 0, '제한': 2 }; return (o[a.limit] == null ? 1 : o[a.limit]) - (o[b2.limit] == null ? 1 : o[b2.limit]); }).map(function (c) { return '<tr' + (c.limit === '확인' ? ' class="my-tr-warn"' : '') + '><td>' + h(c.name) + '<br><small>' + h(c.bizNo) + ' · ' + h(c.industry || '업종 미입력') + ' · 가입 ' + h(c.joined) + '</small></td>' +
          '<td>' + (c.limit === '제한' ? '<b class="my-no">이용 제한</b>' : c.limit === '확인' ? '<b class="my-no">가입 확인 중</b>' : '<span class="my-ok">정상</span>') + (c.limitWhy ? '<br><small>' + h(c.limitWhy) + '</small>' : '') + '<br>' +
            (c.bizFile ? '<small>등록증: ' + h(c.bizText || '') + ' <a href="' + h(c.bizFile) + '" target="_blank" rel="noopener">보기</a></small><br>' : '') +
            (c.limit === '확인' ? '<button class="btn btn-sm btn-navy" data-lim="allow" data-cid="' + h(c.id) + '">승인' + (c.bizFile && c.plan === 'free' ? '(체험 시작)' : '') + '</button> ' : '') +
            (c.limit === '제한' ? '<button class="btn btn-sm btn-line-d" data-lim="' + (c.limitSet === '제한' ? 'clear' : 'allow') + '" data-cid="' + h(c.id) + '">' + (c.limitSet === '제한' ? '제한 해제' : '예외 허용') + '</button>' : '<button class="btn btn-sm btn-line-d" data-lim="block" data-cid="' + h(c.id) + '">이용 제한</button>') + '</td><td>' + h(c.owner) + '</td><td>' + h(c.certs) + '</td><td>' + h(c.plan) + ' · ' + h(c.status) + '</td><td>' + h(c.plan === 'trial' ? '체험 ' + c.trialEnd : c.plan === 'free' ? '무료 회원' : c.end) + '</td>' +
          '<td><select data-p="' + h(c.id) + '">' + popts + '</select> <select data-cy="' + h(c.id) + '"><option value="year">연간</option><option value="month">월간</option></select> <button class="btn btn-sm btn-navy" data-set="' + h(c.id) + '">연장</button> <button class="btn-text" data-stop="' + h(c.id) + '">정지</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
      var sst = ((SCHEMA.hub || {}).status || []), svcN = function (id) { var x = ((SCHEMA.hub || {}).services || []).filter(function (s) { return s.id === id; })[0]; return x ? x.name : id; };
      b.insertAdjacentHTML('afterbegin', '<div class="my-card"><h2 class="my-h2">서비스 상담·견적 신청 <small>' + (r.svcs || []).length + '건</small></h2><p class="my-muted">마이페이지 홈에서 들어온 컨설팅 신청입니다. 상태와 안내 문구를 저장하면 고객 화면과 메일(신청자)에 반영됩니다.</p>' +
        ((r.svcs || []).length ? '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>신청일·회사</th><th>서비스·요청 내용</th><th>상태</th><th>견적(금액·기간·범위·지급·유효기한)</th><th>ST&amp;T 안내(고객에게 보임)</th><th></th></tr></thead><tbody>' +
        r.svcs.map(function (q) { var co = r.companies.filter(function (c) { return c.id === q.cid; })[0] || {}; return '<tr data-sv="' + h(q.id) + '"><td>' + h(q.at) + '<br><b>' + h(co.name) + '</b><br><small>' + h(co.bizNo) + ' · ' + h(q.by) + '</small></td><td><b>' + h(q.items || svcN(q.svc)) + '</b><br><small>' + h(q.memo || '-').replace(/\n/g, '<br>') + '</small>' + (q.agreed ? '<br><small class="my-ok">동의: ' + h(q.agreed) + '<br>착수 희망 ' + h(q.start) + ' · ' + h(q.pay) + (q.bookMemo ? ' · ' + h(q.bookMemo) : '') + '</small>' : '') + '</td>' +
          '<td><select data-sf="status">' + sst.map(function (s) { return '<option' + (s === q.status ? ' selected' : '') + '>' + h(s) + '</option>'; }).join('') + '</select></td>' +
          '<td class="my-qf"><input data-sf="amount" inputmode="numeric" placeholder="금액(원, VAT 별도)" value="' + h(q.amount == null ? '' : q.amount) + '"><input data-sf="period" placeholder="소요기간 예: 4~5개월" value="' + h(q.period || '') + '"><textarea data-sf="scope" rows="2" placeholder="견적 범위">' + h(q.scope || '') + '</textarea><input data-sf="terms" placeholder="지급 조건 예: 착수 50%·완료 50%" value="' + h(q.terms || '') + '"><input type="date" data-sf="valid" title="견적 유효기한" value="' + h(q.valid || '') + '"></td><td><input data-sf="note" value="' + h(q.note || '') + '" placeholder="예: 12/20 견적서 메일 발송"></td><td><button class="btn btn-sm btn-navy" data-svsave="' + h(q.id) + '">저장</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="my-muted">들어온 신청이 없습니다.</p>') + '</div>');
      $$('[data-svsave]', b).forEach(function (x) { x.addEventListener('click', function () {
        var tr = x.closest('tr'), o = { id: x.dataset.svsave }; $$('[data-sf]', tr).forEach(function (i) { o[i.dataset.sf] = i.value; });
        call('admin.svc', o).then(function (rr) { toast(rr && rr.ok ? '반영했습니다.' : (rr && rr.message) || '실패', !(rr && rr.ok)); });
      }); });
      var ast = SCHEMA.apply.status.map(function (s) { return '<option>' + h(s) + '</option>'; }).join('');
      b.insertAdjacentHTML('afterbegin', '<div class="my-card"><h2 class="my-h2">심사 신청 접수 대행 <small>' + (r.applies || []).length + '건 진행 중</small></h2><p class="my-muted">심사 기관을 정해 접수한 뒤 상태·확정 심사일·심사비 견적(고객이 심사 기관에 직접 납부)·납부 계좌를 넣고 저장하면 고객 화면과 메일에 반영됩니다. "일정 확정"이면 고객 인증의 다음 심사일이 확정일로 바뀝니다.</p>' +
        ((r.applies || []).length ? '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>회사·규격</th><th>구분·희망일·심사 기관</th><th>상태</th><th>확정 심사일</th><th>심사비(원)·납부 안내·기한</th><th>세금계산서(인증기관 발행)</th><th>ST&amp;T 메모</th><th></th></tr></thead><tbody>' +
        r.applies.map(function (a) { var co = r.companies.filter(function (c) { return c.id === a.cid; })[0] || {}; return '<tr data-ap="' + h(a.id) + '"><td>' + h(co.name) + '<br><small>' + h(stdOf(a.std).name) + ' · ' + h(a.created) + '</small></td><td>' + h(a.kind) + '<br><small>희망 ' + h(a.data.want || '-') + '</small><input data-f="cb" placeholder="심사 기관(ST&amp;T 지정)" value="' + h(a.cb || '') + '"></td>' +
          '<td><select data-f="status">' + ast.replace('<option>' + h(a.status) + '</option>', '<option selected>' + h(a.status) + '</option>') + '</select></td><td><input type="date" data-f="date" value="' + h(a.date) + '"></td>' +
          '<td><input data-f="fee" placeholder="금액" value="' + h(a.fee || '') + '"><input data-f="payInfo" placeholder="은행·계좌·예금주" value="' + h(a.payInfo || '') + '"><input type="date" data-f="payDue" value="' + h(a.payDue || '') + '"><small>' + h(a.paid || '') + '</small></td>' +
          '<td>' + (/^(수령 확인|확인 요청)/.test(a.tax || '') ? '<small class="' + (/^확인 요청/.test(a.tax) ? 'my-no' : 'my-ok') + '">' + h(a.tax) + '</small><input type="hidden" data-f="tax" value="">' : '<select data-f="tax">' + ['', '발행 요청함', '발행됨'].map(function (t) { return '<option value="' + t + '"' + ((a.tax || '') === t ? ' selected' : '') + '>' + (t || '미요청') + '</option>'; }).join('') + '</select>') +
          '<button type="button" class="btn-text" data-taxcopy="' + h(a.id) + '">발행 정보 복사</button></td>' +
          '<td><input data-f="memo" value="' + h(a.memo || '') + '"></td><td><button class="btn btn-sm btn-navy" data-apsave="' + h(a.id) + '">저장</button></td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="my-muted">진행 중인 신청이 없습니다.</p>') + '</div>');
      $$('[data-taxcopy]', b).forEach(function (x) { x.addEventListener('click', function () {
        var a = r.applies.filter(function (y) { return y.id === x.dataset.taxcopy; })[0], co = r.companies.filter(function (c) { return c.id === a.cid; })[0] || {};
        var t = taxRows(co).map(function (z) { return z[0] + ': ' + (z[1] || '(미입력)'); }).join('\n');
        (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('발행 정보를 복사했습니다. 인증기관 메일·신청서에 붙여 넣으세요.'); }, function () { window.prompt('복사해 쓰세요', t); });
      }); });
      $$('[data-apsave]', b).forEach(function (x) { x.addEventListener('click', function () {
        var tr = x.closest('tr'), o = { id: x.dataset.apsave }; $$('[data-f]', tr).forEach(function (i) { o[i.dataset.f] = i.value; }); if ($('input[type=hidden][data-f=tax]', tr)) delete o.tax;
        call('admin.apply', o).then(function (rr) { toast(rr && rr.ok ? '반영했습니다.' : (rr && rr.message) || '실패', !(rr && rr.ok)); load(1); });
      }); });
      var act = function (o) { call('admin.plan', o).then(function (x) { toast(x && x.ok ? '반영했습니다.' : (x && x.message) || '실패', !(x && x.ok)); bind.admin(); }); };
      $$('[data-ok]', b).forEach(function (x) { x.addEventListener('click', function () { act({ cid: x.dataset.ok, plan: x.dataset.plan, cycle: x.dataset.cycle, payRow: x.dataset.row }); }); });
      $$('[data-set]', b).forEach(function (x) { x.addEventListener('click', function () { var id = x.dataset.set; act({ cid: id, plan: $('[data-p="' + id + '"]', b).value, cycle: $('[data-cy="' + id + '"]', b).value }); }); });
      $$('[data-lim]', b).forEach(function (x) { x.addEventListener('click', function () {
        var op = x.dataset.lim, co = r.companies.filter(function (c) { return c.id === x.dataset.cid; })[0] || {}, why = '';
        if (op === 'block') { why = window.prompt(co.name + ' 이용을 제한합니다. 자료는 지우지 않고, 이 회사 구성원은 로그인해도 안내 화면만 봅니다.\n사유(관리자만 봄):', '동종업(인증·경영 컨설팅)'); if (why === null) return; }
        call('admin.limit', { cid: x.dataset.cid, op: op, why: why }).then(function (rr) { toast(rr && rr.ok ? '반영했습니다.' : (rr && rr.message) || '실패', !(rr && rr.ok)); bind.admin(); });
      }); });
      $$('[data-stop]', b).forEach(function (x) { x.addEventListener('click', function () { if (window.confirm('이 회사 이용을 정지할까요?')) act({ cid: x.dataset.stop, op: 'stop' }); }); });
    });
  };

  /* ---------- 신규 구축: 로드맵·문서 구축 ---------- */
  function roadTab(c) {
    var na = CareCalc.nextAudit(c, today()), t = CareCalc.tasks(SCHEMA, c, DATA, today()), ph = [];
    t.forEach(function (x) { if (ph.indexOf(x.phase) < 0) ph.push(x.phase); });
    var done = t.filter(function (x) { return x.done; }).length;
    return '<div class="my-card"><h2 class="my-h2">' + h(stdOf(c.std).name) + ' 인증 구축 로드맵 <small>목표 ' + (na ? h(na.date) + (na.set ? ' 확정' : ' 희망') : '-') + ' · ' + done + '/' + t.length + ' 완료</small></h2>' +
      '<p class="my-muted">절차서를 만들고(문서 구축) 그 절차대로 실제로 운영한 기록을 쌓은 뒤(요구사항 실행) 내부심사·경영검토를 거쳐 심사 기관 심사를 받습니다. 항목을 누르면 왜·어떻게 하는지 안내가 열리고, 기록을 입력하고 실행 자료를 올리면 완료됩니다.</p>' +
      '<div class="my-road">' + ph.map(function (p) {
        var it = t.filter(function (x) { return x.phase === p; }), d = it.filter(function (x) { return x.done; }).length;
        return '<section><h3>' + h(p) + ' <small>' + d + '/' + it.length + '</small></h3><span class="my-bar"><i style="width:' + Math.round(100 * d / it.length) + '%"></i></span>' + taskList(it) + '</section>';
      }).join('') + '</div></div>';
  }
  function docsTab(c) {
    var docs = CareCalc.docsFor(SCHEMA, c.std), D = DATA._docs || {}, files = FILES.filter(function (f) { return f.cat === '_docs'; });
    return '<div class="my-card"><h2 class="my-h2">문서 구축 <small>' + docs.filter(function (d) { return (D[d.code] || {}).st === '제정'; }).length + '/' + docs.length + ' 제정</small></h2>' +
      '<p class="my-muted"><b>맞춤 초안 받기</b>를 누르면 ST&amp;T 표준 절차서에 회사명·인증 범위·책임자(운영 기록 입력의 "기본 정보")가 들어간 Word 파일이 증빙 파일함에 저장됩니다. 회사 실정에 맞게 고친 뒤 대표이사 승인을 받고 <b>제정 완료</b>를 표시하세요. 표준 원본이 없는 문서는 <b>작성 지원 요청</b>으로 ST&amp;T 컨설턴트가 돕습니다.</p>' +
      '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>문서번호</th><th>문서</th><th>상태</th><th>작업</th><th>제정(승인)일</th></tr></thead><tbody>' + docs.map(function (d) {
        var s = D[d.code] || {}, st = s.st === '제정' ? '<span class="my-ok">제정 완료</span>' : s.st === '초안' ? '<span class="my-mid">초안 생성</span>' : s.st === '요청' ? '<span class="my-mid">작성 지원 요청</span>' : '<span class="my-no">미착수</span>';
        return '<tr><td>' + h(d.code) + '</td><td>' + h(d.name) + '</td><td>' + st + '</td><td>' + (d.tpl ? '<button type="button" class="btn btn-sm btn-navy" data-make="' + h(d.code) + '">맞춤 초안 받기</button>' : '<button type="button" class="btn btn-sm btn-line-d" data-req="' + h(d.code) + '">작성 지원 요청</button>') + '</td>' +
          '<td><input type="date" class="my-dt" data-done="' + h(d.code) + '" value="' + h(s.date || '') + '" aria-label="' + h(d.name) + ' 제정일"></td></tr>';
      }).join('') + '</tbody></table></div>' +
      (files.length ? '<h3 class="my-h3">생성된 초안</h3><ul class="my-files-mini">' + files.map(function (f) { return '<li><button type="button" class="my-dl" data-id="' + h(f.id) + '">' + h(f.name) + '</button> <small>' + h(f.at) + '</small></li>'; }).join('') + '</ul>' : '') + '</div>';
  }
  function saveDocs(c, code, patch, msg) {
    DATA._docs = DATA._docs || {}; DATA._docs[code] = Object.assign({}, DATA._docs[code] || {}, patch);
    return call('input.save', { certId: c.id, year: STATE.year, data: DATA, section: msg }).then(function (r) { if (!r || !r.ok) toast((r && r.message) || '저장하지 못했습니다.', 1); else { ME.inputs[c.id + '|' + STATE.year] = { data: DATA, updated: r.updated }; bind.cert(); } });
  }
  function bindDocs(c) {
    var box = $('#certBody');
    $$('[data-make]', box).forEach(function (b) { b.addEventListener('click', function () {
      busy(b, 1, '만드는 중…');
      call('doc.make', { certId: c.id, year: STATE.year, code: b.dataset.make }).then(function (r) { busy(b, 0); if (!r || !r.ok) return toast((r && r.message) || '만들지 못했습니다.', 1); toast('초안을 증빙 파일함에 저장했습니다.'); saveDocs(c, b.dataset.make, { st: (DATA._docs && DATA._docs[b.dataset.make] && DATA._docs[b.dataset.make].st === '제정') ? '제정' : '초안' }, b.dataset.make + ' 초안 생성'); });
    }); });
    $$('[data-req]', box).forEach(function (b) { b.addEventListener('click', function () {
      call('doc.request', { certId: c.id, code: b.dataset.req }).then(function (r) { if (!r || !r.ok) return toast((r && r.message) || '요청하지 못했습니다.', 1); toast('ST&T에 작성 지원을 요청했습니다.'); saveDocs(c, b.dataset.req, { st: '요청' }); });
    }); });
    $$('[data-done]', box).forEach(function (i) { i.addEventListener('change', function () { saveDocs(c, i.dataset.done, i.value ? { st: '제정', date: i.value } : { st: '초안', date: '' }, i.dataset.done + ' 제정일 ' + (i.value || '삭제')); }); });
    $$('.my-dl', box).forEach(function (b) { b.addEventListener('click', function () { download(b.dataset.id); }); });
  }

  /* ---------- 심사 신청(ST&T 접수 대행) ---------- */
  var APPLY = [];
  function kindFor(c) { var na = CareCalc.nextAudit(c, today()); if (c.mode === 'build' || !na) return SCHEMA.apply.kinds[0]; return SCHEMA.apply.kinds.filter(function (k) { return k.indexOf(na.type) === 0; })[0] || SCHEMA.apply.kinds[1]; }
  // 세금계산서 발행 정보(공급받는자). 심사 기관에 전달하는 항목
  function taxRows(co) { return [['상호(법인명)', co.name], ['사업자등록번호', co.bizNo], ['대표자명', co.ceo], ['사업장 주소', co.addr], ['업태', co.bizType], ['종목', co.bizItem], ['세금계산서 받을 메일', co.taxEmail], ['세금계산서 담당자', co.taxContact]]; }
  function taxMiss(co) { return taxRows(co).filter(function (x, i) { return [0, 1, 6].indexOf(i) > -1 && !x[1]; }).map(function (x) { return x[0]; }); }
  function taxBox() {
    var co = ME.company, miss = taxMiss(co), opt = taxRows(co).filter(function (x, i) { return [2, 3, 4, 5].indexOf(i) > -1 && !x[1]; }).map(function (x) { return x[0]; });
    return '<div class="my-tax' + (miss.length ? ' warn' : '') + '"><div class="my-row"><b>세금계산서 발행 정보</b><a class="btn-text" href="#/company">회사 정보에서 고치기</a></div>' +
      '<p class="my-sm">' + taxRows(co).map(function (x) { return '<span>' + h(x[0]) + ' <b>' + h(x[1] || '미입력') + '</b></span>'; }).join('') + '</p>' +
      (miss.length ? '<p class="my-no my-sm">' + h(miss.join(', ')) + '을(를) 입력해야 신청할 수 있습니다. 심사 기관이 심사비 세금계산서를 발행할 때 필요합니다.</p>' : opt.length ? '<p class="my-muted my-sm">' + h(opt.join(', ')) + '도 채워 두면 다시 묻지 않습니다. 사업자등록증 사본을 요구하는 경우가 많으니 증빙 파일에 올려 두세요.</p>' : '<p class="my-muted my-sm">접수 때 ST&amp;T가 이 정보를 심사 기관에 전달해 세금계산서 발행을 요청합니다.</p>') + '</div>';
  }
  function applyTab(c) {
    call('apply.list', { certId: c.id }).then(function (r) {
      APPLY = (r && r.list) || [];
      var b = $('#certBody'); b.className = '';
      var cur = APPLY.filter(function (a) { return a.status === '작성 중'; })[0];
      b.innerHTML = '<div class="my-card"><h2 class="my-h2">심사 신청 <small>ST&amp;T 접수 대행</small></h2><p class="my-muted">최초 인증심사, 매년 사후심사, 3년차 갱신심사 신청서를 여기서 작성하세요. 흐름은 <b>신청 → ST&amp;T 견적 안내·접수 → 심사</b>입니다. ST&amp;T가 심사비를 비교해 낮은 수준으로 견적을 안내하고 심사 일정을 잡아 드립니다. 확정 심사일 기준으로 할 일·알림이 다시 계산됩니다. 심사비는 안내드린 계좌로 심사 기관에 직접 납부하고, 심사비 세금계산서도 심사 기관이 귀사 앞으로 발행합니다(인증 케어 구독료 세금계산서와는 별개).</p>' + taxBox() +
        (APPLY.filter(function (a) { return a.status !== '작성 중'; }).map(applyCard).join('') || '') + '</div>' + applyForm(c, cur);
      bindApply(c, cur);
    });
  }
  function applyCard(a) {
    var st = SCHEMA.apply.status, i = st.indexOf(a.status);
    return '<div class="my-apl"><div class="my-row"><b>' + h(a.kind) + '</b><span class="my-muted my-sm">신청 ' + h(a.created) + ' · ' + h(a.by) + '</span></div>' +
      '<ol class="my-step">' + st.slice(0, 5).map(function (s, k) { return '<li class="' + (a.status === '취소' ? '' : k < i ? 'ok' : k === i ? 'on' : '') + '">' + h(s) + '</li>'; }).join('') + '</ol>' +
      (a.status === '취소' ? '<p class="my-no">취소됨</p>' : '') + (a.date ? '<p>확정 심사일 <b>' + h(a.date) + '</b></p>' : '') + (a.memo ? '<p class="my-muted">ST&amp;T 안내: ' + h(a.memo) + '</p>' : '') +
      (a.fee ? feeBox(a) : '') +
      '<button type="button" class="btn-text my-left" data-print="' + h(a.id) + '">신청서 보기·인쇄</button></div>';
  }
  // 심사비 직접 납부 + 세금계산서 3단계 안내
  function feeBox(a) {
    var paid = String(a.paid || '').indexOf('납부 완료') === 0, tax = a.tax || '', got = /^수령 확인/.test(tax), asked = /^확인 요청/.test(tax);
    var s1 = tax ? 'ok' : 'on', s2 = paid ? 'ok' : 'on', s3 = got ? 'ok' : (paid || tax === '발행됨') ? 'on' : '';
    var taxNow = got ? h(tax) : asked ? h(tax) + ' · ST&amp;T가 심사 기관에 확인 중입니다' : tax === '발행됨' ? '심사 기관이 발행했다고 알려 왔습니다. ' + h(ME.company.taxEmail || '세금계산서 메일') + ' 받은편지함을 확인해 주세요' : tax === '발행 요청함' ? 'ST&amp;T가 발행 정보를 심사 기관에 전달했습니다' : '접수 때 ST&amp;T가 발행 정보를 심사 기관에 전달합니다';
    return '<div class="my-fee"><div class="my-row"><b>심사비 안내 (ST&amp;T 견적)</b><span>심사 기관에 직접 납부 · 세금계산서는 심사 기관 발행</span></div><ol class="my-feestep">' +
      '<li class="' + s1 + '"><b>① 발행 정보 전달</b><p>상호 ' + h(ME.company.name) + ' · 사업자등록번호 ' + h(ME.company.bizNo || '미입력') + ' · 받을 메일 ' + h(ME.company.taxEmail || '미입력') + '</p><p class="my-muted my-sm">' + (tax ? 'ST&amp;T가 심사 기관에 전달했습니다.' : '접수 때 ST&amp;T가 심사 기관에 전달합니다. 바뀐 정보는 <a href="#/company">회사 정보</a>에서 고쳐 주세요.') + '</p></li>' +
      '<li class="' + s2 + '"><b>② 심사비 납부</b><p><b>' + won(a.fee) + '원</b> (ST&amp;T 안내 견적) · ' + h(a.payInfo) + (a.payDue ? ' · 기한 <b>' + h(a.payDue) + '</b>' : '') + '</p>' +
        (paid ? '<p class="my-ok my-sm">' + h(a.paid) + '</p>' : '<p class="my-muted my-sm">입금자명은 회사 상호로 해 주세요. 납부 후 이체확인증을 증빙 파일에 올리고 버튼을 눌러 주세요.</p><button type="button" class="btn btn-sm btn-navy" data-paid="' + h(a.id) + '">납부 완료 알리기</button>') + '</li>' +
      '<li class="' + s3 + '"><b>③ 세금계산서 수령</b><p class="my-sm">' + taxNow + '</p>' +
        (got ? '' : '<p class="my-muted my-sm">공급자는 심사 기관, 공급받는자는 ' + h(ME.company.name) + '입니다. 발행 시점(입금 확인 후 또는 심사 완료 후)은 심사 기관마다 다릅니다. 받으면 증빙 파일에 올리고 "받음"을 눌러 주세요. 납부 후 14일이 지나도 오지 않으면 확인 요청을 눌러 주세요.</p>' +
          '<span class="my-row my-gap"><button type="button" class="btn btn-sm btn-navy" data-tax="ok" data-id="' + h(a.id) + '">세금계산서 받음</button>' + (asked ? '' : '<button type="button" class="btn btn-sm btn-line-d" data-tax="ask" data-id="' + h(a.id) + '">ST&amp;T에 확인 요청</button>') + '</span>') + '</li></ol></div>';
  }
  function applyForm(c, cur) {
    var d = cur ? cur.data : {}, basic = DATA.basic || {}, F = SCHEMA.apply.fields;
    var def = { kind: kindFor(c), staff: basic.staff || c.staff || '', sites: basic.sites || c.sites || '', scope: basic.scope || c.scope || '', prev: c.certNo ? c.certNo + ' · ' + (c.body || '') + (c.expiry ? ' · 만료 ' + c.expiry : '') : '', contact: ME.user.name + ' ' + (ME.user.phone || ME.user.email) };
    Object.keys(def).forEach(function (k) { if (d[k] == null || d[k] === '') d[k] = def[k]; });
    return '<form class="my-card my-sec-form" id="fApply"><h2 class="my-h2">' + (cur ? '작성 중인 신청서' : '새 신청서') + '</h2><p class="my-help">회사 정보와 운영 기록의 "기본 정보"를 미리 채웠습니다. 상시 인원·사업장·교대근무·범위에 따라 심사 일수(IAF MD 5)와 심사비가 정해지므로 정확히 적어 주세요. 심사 기관은 ST&amp;T가 정해 견적과 함께 안내합니다.</p>' +
      F.map(function (f) { return f.k === 'kind' ? fieldHtml('ap', { k: 'kind', label: f.label, t: 'select', req: 1, options: SCHEMA.apply.kinds }, d.kind) : fieldHtml('ap', f, d[f.k]); }).join('') +
      '<div class="my-row my-save"><span class="my-muted">임시 저장해 두고 나중에 이어서 쓸 수 있습니다.</span><span class="my-row my-gap"><button class="btn btn-line-d" type="button" id="apSave">임시 저장</button><button class="btn btn-y" type="submit">ST&amp;T에 심사 신청</button></span></div></form>';
  }
  function applyDoc(c, a) {
    var std = stdOf(c.std);
    return '<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + h(std.name + ' ' + a.kind + ' 신청서') + '</title><style>body{font-family:"Noto Sans KR","Malgun Gothic",sans-serif;padding:32px;font-size:13px;color:#141421}h1{font-size:22px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #d7d9e0;padding:8px;text-align:left;vertical-align:top}th{background:#f5f6f9;width:28%}</style></head><body>' +
      '<p style="color:#2F568E;font-weight:700">' + h(std.name) + ' ' + h(std.full) + '</p><h1>' + h(a.kind) + ' 신청서</h1><table><tr><th>신청 회사</th><td>' + h(ME.company.name) + ' (사업자등록번호 ' + h(ME.company.bizNo || '-') + ')</td></tr>' +
      SCHEMA.apply.fields.map(function (f) { return '<tr><th>' + h(f.label) + '</th><td>' + h(a.data[f.k] || '-').replace(/\n/g, '<br>') + '</td></tr>'; }).join('') +
      '<tr><th>접수 대행</th><td>ST&amp;T 인증 케어 (신청 ID ' + h(a.id || '-') + ', 작성 ' + h(a.created || CareCalc.iso(new Date())) + ')</td></tr></table>' +
      '<h2 style="font-size:16px;margin-top:24px">심사비 세금계산서 발행 정보 (공급받는자)</h2><table>' + taxRows(ME.company).map(function (x) { return '<tr><th>' + h(x[0]) + '</th><td>' + h(x[1] || '-') + '</td></tr>'; }).join('') + '</table>' +
      '<p style="color:#7a7c8c;font-size:11px;margin-top:16px">심사비는 ST&amp;T가 안내한 견적대로 신청 회사가 심사 기관에 직접 납부합니다. 심사비 세금계산서는 심사 기관이 위 정보로 신청 회사 앞으로 발행합니다.</p></body></html>';
  }
  function bindApply(c, cur) {
    var f = $('#fApply'), id = cur ? cur.id : '';
    var data = function () { var o = {}; SCHEMA.apply.fields.forEach(function (x) { var el = $('[data-k="' + x.k + '"]', f); o[x.k] = el ? el.value.trim() : ''; }); return o; };
    var send = function (submit, btn) {
      busy(btn, 1);
      var d = data();
      call('apply.save', { certId: c.id, year: STATE.year, id: id, data: d, submit: submit }).then(function (r) {
        busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '저장하지 못했습니다.', 1);
        id = r.id;
        DATA._apply = { id: r.id, kind: d.kind, status: r.status };
        call('input.save', { certId: c.id, year: STATE.year, data: DATA }).then(function () { ME.inputs[c.id + '|' + STATE.year] = { data: DATA }; });
        toast(submit ? 'ST&T에 심사 신청을 보냈습니다. 견적과 일정을 메일로도 안내해 드립니다.' : '임시 저장했습니다.');
        if (submit) applyTab(c);
      });
    };
    f.addEventListener('submit', function (e) { e.preventDefault(); var tm = taxMiss(ME.company); if (tm.length) { toast('세금계산서 발행 정보(' + tm.join(', ') + ')를 회사 정보에 먼저 입력해 주세요.', 1); return; } if (window.confirm('이 내용으로 ST&T에 심사 신청을 보낼까요? ST&T가 견적과 일정을 안내해 드립니다.')) send(true, $('button[type=submit]', f)); });
    $('#apSave').addEventListener('click', function () { send(false, this); });
    $$('[data-paid]').forEach(function (b) { b.addEventListener('click', function () { call('apply.paid', { id: b.dataset.paid }).then(function (r) { toast(r && r.ok ? 'ST&T에 납부 완료를 알렸습니다.' : (r && r.message) || '실패', !(r && r.ok)); applyTab(c); }); }); });
    $$('[data-tax]').forEach(function (b) { b.addEventListener('click', function () {
      var memo = b.dataset.tax === 'ask' ? window.prompt('ST&T에 남길 말(선택). 예: 납부 3주 지났는데 세금계산서가 안 왔어요', '') : '';
      if (memo === null) return;
      call('apply.tax', { id: b.dataset.id, op: b.dataset.tax, memo: memo }).then(function (r) { toast(r && r.ok ? (b.dataset.tax === 'ok' ? '세금계산서 수령을 기록했습니다.' : 'ST&T에 확인을 요청했습니다. 심사 기관에 확인해 알려 드립니다.') : (r && r.message) || '실패', !(r && r.ok)); applyTab(c); });
    }); });
    $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () {
      var a = APPLY.filter(function (x) { return x.id === b.dataset.print; })[0], w = window.open('', '_blank'); if (!w) return toast('팝업을 허용해 주세요.', 1);
      w.document.open(); w.document.write(applyDoc(c, a)); w.document.close();
    }); });
  }

  /* ---------- 이번에 할 일(가이드형): 할 일 → 왜·어떻게 → 실행 자료 업로드 ---------- */
  function guideTab(c) {
    var na = CareCalc.nextAudit(c, today()), t = CareCalc.tasks(SCHEMA, c, DATA, today());
    if (na && na.date.slice(0, 4) !== STATE.year) return '<div class="my-card"><p>할 일은 ' + h(na.type) + '(' + h(na.date) + ') 기준으로 안내합니다. <a href="#/cert/' + c.id + '/' + na.date.slice(0, 4) + '/guide">' + h(na.date.slice(0, 4)) + '년 할 일 보기</a></p></div>';
    var open = decodeURIComponent(STATE.sec || '');
    var over = t.filter(function (x) { return !x.done && x.dday < 0; }), now = t.filter(function (x) { return !x.done && x.dday >= 0 && x.dday <= 45; }),
      later = t.filter(function (x) { return !x.done && x.dday > 45; }), done = t.filter(function (x) { return x.done; });
    var first = open || ((over[0] || now[0] || later[0] || {}).id || '');
    var grp = function (title, cls, list, note) { return list.length ? '<section class="my-gg ' + cls + '"><h3>' + title + ' <small>' + list.length + '건' + (note ? ' · ' + note : '') + '</small></h3>' + list.map(function (x) { return guideCard(c, x, x.id === first); }).join('') + '</section>' : ''; };
    return '<div class="my-card my-guide"><h2 class="my-h2">' + (na ? h(na.type) + ' ' + h(na.date) + '까지 이번에 할 일' : '이번에 할 일') + ' <small>' + done.length + '/' + t.length + ' 완료</small></h2>' +
      '<p class="my-muted">무엇을 해야 할지 순서대로 안내합니다. 항목을 열어 <b>왜 하는지, 어떻게 하는지</b> 읽고 실제로 실행한 뒤, <b>기록을 입력하고 실행 자료를 올리면</b> 완료됩니다. 기한이 다가오면 메일로 알려 드립니다.</p>' +
      '<p class="my-note">실제로 한 활동의 결과물만 올려 주세요. 하지 않은 활동을 꾸민 기록은 심사에서 부적합이나 인증 취소 사유가 됩니다. 일정상 못 한 항목은 ST&amp;T와 상의해 주세요.</p>' +
      '<span class="my-bar my-bar-l"><i style="width:' + (t.length ? Math.round(100 * done.length / t.length) : 0) + '%"></i></span>' +
      grp('기한 지남', 'over', over, '먼저 처리해 주세요') + grp('지금 할 일', 'now', now, '45일 안') + grp('다가오는 일', 'later', later) + grp('완료', 'done', done) + '</div>';
  }
  function guideCard(c, x, isOpen) {
    var G = (SCHEMA.guide || {})[x.g] || {}, EV = ((DATA._ev || {})[x.id]) || {}, base = '#/cert/' + c.id + '/' + STATE.year + '/';
    var st = x.done ? '<span class="my-chip ok">완료</span>' : '<span class="my-chip ' + (x.dday < 0 ? 'bad' : x.dday <= 14 ? 'warn' : '') + '">' + ddayTxt(x.dday) + '</span>';
    var inLink = x.sec === '_apply' ? [base + 'apply', '심사 신청서 작성하기'] : x.sec === '_docs' ? [base + 'docs', '문서 구축 화면 열기'] : x.sec ? [base + 'input/' + x.sec, '기록 입력하기'] : [base + 'pack', '자료 편성 화면 열기'];
    var evs = G.ev || [], evOk = x.evReq && x.evGot === x.evReq;
    var inTxt = x.sec === '_apply' ? '신청서를 ST&amp;T에 보내면 완료됩니다.' : x.sec === '_docs' ? '필요한 문서를 모두 제정(승인)하면 완료됩니다.' : x.sec ? '필수 항목을 채우면 완료됩니다. 양식 ' + h(x.form) + ' 기준.' : '자료 묶음을 만들어 점검합니다.';
    return '<details class="my-gd' + (x.done ? ' done' : '') + '" id="g-' + h(encodeURIComponent(x.id)) + '"' + (isOpen ? ' open' : '') + '><summary>' + st + '<b>' + h(x.title) + '</b><small>' + h(x.due) + ' 까지 · 기록 ' + (x.inputDone ? '✓' : '–') + (x.evReq ? ' · 실행 자료 ' + x.evGot + '/' + x.evReq : '') + '</small></summary><div class="my-gd-body">' +
      (G.why ? '<div class="my-gd-why"><h4>왜 하나요?</h4><p>' + h(G.why) + '</p></div>' : '') +
      (G.how ? '<div class="my-gd-how"><h4>어떻게 하나요?</h4><ol>' + G.how.map(function (s) { return '<li>' + h(s) + '</li>'; }).join('') + '</ol></div>' : '') +
      (G.ex ? '<div class="my-gd-ex"><h4>예시</h4><p>' + h(G.ex) + '</p></div>' : '') +
      '<div class="my-gd-steps"><div class="my-gd-step' + (x.inputDone ? ' ok' : '') + '"><h4>① 기록 입력 ' + (x.inputDone ? '✓' : '') + '</h4><p class="my-sm my-muted">' + inTxt + '</p><a class="btn btn-sm btn-navy" href="' + inLink[0] + '">' + inLink[1] + ' →</a></div>' +
      (evs.length ? '<div class="my-gd-step' + (evOk ? ' ok' : '') + '"><h4>② 실행 자료 올리기 ' + (evOk ? '✓' : '') + '</h4><ul class="my-ev">' + evs.map(function (e) {
        var got = EV[e.k] || [];
        return '<li class="' + (got.length ? 'ok' : '') + '"><div><b>' + h(e.label) + '</b>' + (e.req ? ' <em class="my-req">필수</em>' : ' <small class="my-muted">선택</small>') +
          (got.length ? '<div class="my-ev-files">' + got.map(function (f) { return '<span><button type="button" class="my-dl" data-id="' + h(f.id) + '">' + h(f.name) + '</button><button type="button" class="my-ev-x" title="목록에서 빼기(파일은 보관함에 남음)" data-t="' + h(x.id) + '" data-k="' + h(e.k) + '" data-id="' + h(f.id) + '">×</button></span>'; }).join('') + '</div>' : '') + '</div>' +
          '<label class="btn btn-sm ' + (got.length ? 'btn-line-d' : 'btn-y') + '">' + (got.length ? '더 올리기' : '파일 올리기') + '<input type="file" class="sr" multiple data-evt="' + h(x.id) + '" data-evk="' + h(e.k) + '" data-sec="' + h(x.sec && x.sec.charAt(0) !== '_' ? x.sec : 'etc') + '"></label></li>';
      }).join('') + '</ul><p class="my-sm my-muted">사진, 스캔본, 엑셀, PDF 모두 됩니다(파일 하나 10MB까지). 올린 파일은 증빙 파일함에도 저장됩니다.</p></div>' : '') + '</div>' +
      '<p class="my-sm my-muted">근거: ' + h(x.basis) + '</p></div></details>';
  }
  function bindGuide(c) {
    var b = $('#certBody');
    var rerender = function (openId) { STATE.sec = encodeURIComponent(openId || ''); b.innerHTML = guideTab(c); bindGuide(c); };
    var saveEv = function () { return call('input.save', { certId: c.id, year: STATE.year, data: DATA }).then(function (r) { ME.inputs[c.id + '|' + STATE.year] = { data: DATA }; return r; }); };
    $$('input[data-evt]', b).forEach(function (inp) { inp.addEventListener('change', function () {
      var files = Array.prototype.slice.call(this.files || []), tid = inp.dataset.evt, k = inp.dataset.evk, sec = inp.dataset.sec, n = 0;
      if (!files.length) return;
      var next = function () {
        var f = files[n++];
        if (!f) { saveEv().then(function () { toast('실행 자료를 올렸습니다.'); rerender(tid); }); return; }
        if (f.size > 10 * 1048576) { toast(f.name + ': 10MB를 넘어 올리지 못했습니다.', 1); next(); return; }
        toast('올리는 중… ' + f.name);
        var rd = new FileReader();
        rd.onload = function () {
          call('file.upload', { certId: c.id, year: STATE.year, cat: sec, name: f.name, mime: f.type, b64: String(rd.result).split(',')[1] || '' }).then(function (r) {
            if (!r || !r.ok) { toast((r && r.message) || '올리지 못했습니다.', 1); next(); return; }
            DATA._ev = DATA._ev || {}; DATA._ev[tid] = DATA._ev[tid] || {};
            (DATA._ev[tid][k] = DATA._ev[tid][k] || []).push({ id: r.id || '', name: f.name, at: CareCalc.iso(new Date()) });
            next();
          });
        };
        rd.readAsDataURL(f);
      };
      next();
    }); });
    $$('.my-ev-x', b).forEach(function (x) { x.addEventListener('click', function () {
      var L = ((DATA._ev || {})[x.dataset.t] || {})[x.dataset.k] || [];
      DATA._ev[x.dataset.t][x.dataset.k] = L.filter(function (f) { return f.id !== x.dataset.id; });
      saveEv().then(function () { toast('목록에서 뺐습니다. 파일은 증빙 파일함에 남아 있습니다.'); rerender(x.dataset.t); });
    }); });
    $$('.my-dl', b).forEach(function (x) { x.addEventListener('click', function () { if (x.dataset.id) download(x.dataset.id); }); });
    var o = STATE.sec && document.getElementById('g-' + STATE.sec); if (o) o.scrollIntoView({ block: 'start' });
  }
  /* ---------- 견적함 → 견적 요청 → 견적 확인 → 간이계약 동의·착수 예약 (2026-12-19) ---------- */
  var HUB_OF = { 'ISO': 'iso', 'AEO 공인': 'aeo', 'CBAM': 'cbam', 'ESG': 'esg', '공급망 Trace': 'trace', '해외인증': 'global' };
  function cartGet() { try { return JSON.parse(localStorage.getItem('stt_cart') || '[]').filter(function (x) { return x && x.id; }); } catch (e) { return []; } }
  function cartSet(a) { try { localStorage.setItem('stt_cart', JSON.stringify(a)); } catch (e) { /* 무시 */ } }
  function sizeGet() { try { return localStorage.getItem('stt_size') || ''; } catch (e) { return ''; } }
  var FLOW = ['견적 요청', '견적 회신', '계약·착수 예약', '착수 확정', '진행·완료'];
  function flowStep(st) { return { '신청 접수': 0, '견적 안내': 1, '계약·예약 접수': 2, '착수 확정': 3, '진행 중': 4, '완료': 4 }[st] || 0; }
  function flowHtml(st) {
    var n = flowStep(st);
    return '<ol class="my-flow">' + FLOW.map(function (t, i) { return '<li class="' + (i < n ? 'f-done' : i === n ? 'f-now' : '') + '"><i>' + (i + 1) + '</i><span>' + h(t) + '</span></li>'; }).join('') + '</ol>';
  }
  function cartPanel() {
    var c = cartGet(); if (!c.length) return '';
    var R = CFG.root || '../', sz = sizeGet();
    return '<div class="my-card my-cart" id="myCart"><h2 class="my-h2">견적함 <small>' + c.length + '개 · 홈에서 담은 서비스</small></h2>' +
      '<ul class="my-cart-list">' + c.map(function (x) { return '<li><b>' + h(x.name) + '</b>' + (x.price ? '<small>예상 ' + h(x.price) + '</small>' : '') + '<button type="button" class="btn-text" data-cdrop="' + h(x.id) + '">빼기</button></li>'; }).join('') + '</ul>' +
      '<form class="my-form my-cart-f" id="cartForm"><div class="my-grid2">' +
      '<label>상시 인원 <input name="staff" value="' + h(sz) + '" placeholder="예: 11~30명"></label>' +
      '<label>사업장 수·위치 <input name="sites" placeholder="예: 본사 1곳(서울), 공장 1곳(화성)"></label>' +
      '<label>인증 범위(제품·서비스) <input name="scope" placeholder="예: 자동차용 사출 부품 제조"></label>' +
      '<label>희망 취득·완료 시기 <input name="when" placeholder="예: 2027년 6월까지"></label></div>' +
      '<label>요청 사항 <small class="my-muted">(선택) 바이어 요구 내용, 보유 인증, 예산 등</small><textarea name="memo" rows="2" maxlength="1500"></textarea></label>' +
      '<label class="my-chk"><input type="checkbox" name="cb" checked> 인증기관 심사비 견적도 함께 받기</label>' +
      '<p class="my-sm my-muted">회사 정보(' + h(ME.company.name) + ')와 함께 전달됩니다. ST&amp;T 컨설턴트가 직접 검토해 <b>영업일 1일 이내에 소요기간과 견적서</b>를 이 화면과 메일로 보내 드립니다. 요청만으로 계약·결제가 되지 않습니다.</p>' +
      '<div class="my-row my-gap"><button class="btn btn-y" type="submit">견적 요청 보내기</button><a class="btn-text" href="' + R + '#shop">서비스 더 담기</a></div></form></div>';
  }
  function quoteCard(s) {
    var R = CFG.root || '../', hub = SCHEMA.hub || {}, ct = hub.contract || {}, pays = hub.pay_methods || [];
    var svcN = (hubSvcs().filter(function (x) { return x.id === s.svc; })[0] || {}).name || s.svc;
    var head = '<div class="my-q-h"><div><span class="my-tag my-tag-b">견적 · ' + h(s.at) + ' 요청</span><b>' + h(s.items || svcN) + '</b></div><em class="my-chip' + (s.status === '완료' || s.status === '착수 확정' ? ' ok' : '') + '">' + h(s.status) + '</em></div>' + flowHtml(s.status);
    var quote = s.amount !== '' && s.amount != null ? '<dl class="my-q-dl"><dt>견적 금액</dt><dd><b class="my-q-amt">' + won(s.amount) + '원</b> <small>부가세 별도 · 인증기관 심사비 등 외부 비용 별도</small></dd>' +
      (s.period ? '<dt>소요기간</dt><dd>' + h(s.period) + '</dd>' : '') + (s.scope ? '<dt>견적 범위</dt><dd>' + h(s.scope).replace(/\n/g, '<br>') + '</dd>' : '') +
      (s.terms ? '<dt>지급 조건</dt><dd>' + h(s.terms) + '</dd>' : '') + (s.valid ? '<dt>유효기한</dt><dd>' + h(s.valid) + '까지</dd>' : '') + '</dl>' : '';
    var body = '';
    if (s.status === '신청 접수') body = '<p class="my-q-wait">ST&amp;T 컨설턴트가 검토하고 있습니다. <b>영업일 1일 이내</b>에 소요기간과 견적서를 이 화면과 메일로 보내 드립니다.</p>' + (s.memo ? '<p class="my-sm my-muted">요청 내용: ' + h(s.memo).replace(/\n/g, ' · ') + '</p>' : '');
    else if (s.status === '견적 안내' && quote) {
      var min = CareCalc.iso(CareCalc.addD(today(), 3));
      body = quote + (s.note ? '<p class="my-svc-st"><b>ST&amp;T 안내</b> ' + h(s.note) + '</p>' : '') +
        '<details class="my-terms"><summary>' + h(ct.title || '간이 계약 조건') + ' <small>' + h(ct.version || '') + '</small></summary><ol>' + (ct.terms || []).map(function (t) { return '<li><b>' + h(t[0]) + '</b> ' + h(t[1]) + '</li>'; }).join('') + '</ol></details>' +
        '<form class="my-form my-book" data-book="' + h(s.id) + '"><div class="my-grid2"><label>착수 희망일 <input type="date" name="start" min="' + min + '" value="' + min + '" required></label>' +
        '<fieldset class="my-pay"><legend>결제 방법</legend>' + pays.map(function (p, i) { return '<label><input type="radio" name="pay" value="' + h(p) + '"' + (i ? '' : ' checked') + '> ' + h(p) + '</label>'; }).join('') + '</fieldset></div>' +
        '<label>전달 사항 <small class="my-muted">(선택) 담당자, 일정 조건, 세금계산서 요청 등</small><textarea name="memo" rows="2" maxlength="1000"></textarea></label>' +
        '<label class="my-chk"><input type="checkbox" name="agree" required> 위 견적과 간이 계약 조건에 동의합니다. (동의 일시·동의자·조건 버전이 기록됩니다)</label>' +
        '<div class="my-row my-gap"><button class="btn btn-y" type="submit">동의하고 착수 예약</button><span class="my-sm my-muted">착수 확정 전에는 비용 없이 취소할 수 있습니다.</span></div></form>';
    } else if (s.status === '계약·예약 접수') body = quote + '<p class="my-q-ok">계약 동의·착수 예약을 받았습니다. 착수 희망일 <b>' + h(s.start) + '</b> · ' + h(s.pay) + '<br>ST&amp;T가 착수 일정을 확정하면 결제 안내와 함께 알려 드립니다.</p><p class="my-sm my-muted">동의 기록: ' + h(s.agreed) + '</p>';
    else body = quote + (s.start ? '<p class="my-sm">착수 ' + h(s.start) + ' · ' + h(s.pay) + '</p>' : '') + (s.note ? '<p class="my-svc-st"><b>ST&amp;T 안내</b> ' + h(s.note) + '</p>' : '') + (s.agreed ? '<p class="my-sm my-muted">동의 기록: ' + h(s.agreed) + '</p>' : '');
    return '<div class="my-card my-q" id="q-' + h(s.id) + '">' + head + body + '<a class="btn-text" href="' + R + 'guarantee/" target="_blank" rel="noopener">견적 비교 보장·인증 성과 보장 조건</a></div>';
  }
  function quoteSection() {
    var qs = (ME.svcs || []).filter(function (s) { return s.items || (s.amount !== '' && s.amount != null); }).sort(function (a, b) { return a.at < b.at ? 1 : -1; });
    var cp = cartPanel();
    if (!cp && !qs.length) return '';
    return '<h2 class="my-h2 my-mt">견적·계약</h2><p class="my-muted my-sm">견적 요청부터 견적 확인, 간이계약 동의, 착수 예약까지 이 화면에서 진행합니다.</p>' + cp + qs.map(quoteCard).join('');
  }
  bind.quote = function () {
    $$('[data-cdrop]').forEach(function (b) { b.addEventListener('click', function () { cartSet(cartGet().filter(function (x) { return x.id !== b.dataset.cdrop; })); render(); }); });
    var cf = $('#cartForm');
    if (cf) cf.addEventListener('submit', function (e) {
      e.preventDefault();
      var c = cartGet(), f = this, btn = $('button[type=submit]', f); if (!c.length) return;
      var hubs = []; c.forEach(function (x) { (x.hub || HUB_OF[(x.svc || '').split('|')[0]] || 'iso').split('|').forEach(function (k) { if (hubs.indexOf(k) < 0) hubs.push(k); }); });
      var items = c.map(function (x) { return x.name; }).join(', ');
      var memo = '[견적함 요청] ' + items + '\n상시 인원: ' + f.staff.value + '\n사업장: ' + f.sites.value + '\n인증 범위: ' + f.scope.value + '\n희망 시기: ' + f.when.value +
        '\n인증기관 심사비 견적: ' + (f.cb.checked ? '함께 요청' : '불필요') + (f.memo.value.trim() ? '\n요청 사항: ' + f.memo.value.trim() : '');
      busy(btn, 1, '보내는 중…');
      call('svc.request', { svc: hubs[0], items: items, memo: memo }).then(function (r) {
        busy(btn, 0);
        if (!r || !r.ok) return toast((r && r.message) || '요청하지 못했습니다.', 1);
        cartSet([]); toast('견적 요청을 보냈습니다. 영업일 1일 이내에 소요기간과 견적서를 보내 드립니다.'); load(1);
      });
    });
    $$('[data-book]').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault(); var btn = $('button[type=submit]', f);
        if (!f.agree.checked) return toast('간이 계약 조건에 동의해 주세요.', 1);
        var pay = ($('input[name=pay]:checked', f) || {}).value;
        busy(btn, 1, '예약하는 중…');
        call('svc.book', { id: f.dataset.book, start: f.start.value, pay: pay, memo: f.memo.value, agree: true }).then(function (r) {
          busy(btn, 0);
          if (!r || !r.ok) return toast((r && r.message) || '예약하지 못했습니다.', 1);
          toast('계약 동의·착수 예약을 받았습니다. 착수가 확정되면 알려 드립니다.'); load(1);
        });
      });
    });
  };

  /* ---------- 마이페이지 홈(무료 회원 허브) ---------- */
  var HUB = null; // 최신 소식(calendar.json) 캐시
  function hubSvcs() { return ((SCHEMA.hub || {}).services) || []; }
  function svcState(id) { return (ME.svcs || []).filter(function (x) { return x.svc === id && !x.items; }).sort(function (a, b) { return a.at < b.at ? 1 : -1; })[0]; }
  function coFill() {
    var c = ME.company, f = [['bizNo', '사업자등록번호'], ['industry', '업종'], ['tel', '대표전화'], ['ceo', '대표자명'], ['addr', '사업장 주소'], ['bizType', '업태'], ['bizItem', '종목'], ['taxEmail', '세금계산서 메일']];
    var miss = f.filter(function (x) { return !c[x[0]]; });
    return { pct: Math.round((f.length - miss.length) / f.length * 100), miss: miss.map(function (x) { return x[1]; }) };
  }
  function carePts() { return '<ul class="my-svc-pts"><li>절차서 기준 할 일과 방법·예시 안내</li><li>실행 자료 업로드·연도별 보관</li><li>사후·갱신심사 대응 자료 자동 편성</li><li>기한 전 메일 알림, 심사 신청 연결</li></ul>'; }
  function careCard() {
    var p = ME.plan, R = '#/care';
    if (p.free) return '<div class="my-svc my-svc-care"><span class="my-tag">구독 서비스</span><b>ISO 인증 케어</b><p>사후심사·갱신심사 할 일 안내, 실행 자료 보관, 심사 대응 자료 자동 편성, 기한 알림. 아직 인증이 없으면 신규 구축부터.</p>' +
      carePts() + '<button class="btn btn-y" type="button" id="careStart">14일 무료 체험 시작</button><small class="my-muted">체험 후 자동 결제 없음</small></div>';
    var left = p.id === 'trial' ? CareCalc.diff(CareCalc.d0(p.end), today()) : null;
    var st = !p.active ? '<em class="my-chip bad">이용 기간 종료</em>' : p.id === 'trial' ? '<em class="my-chip">무료 체험 D-' + Math.max(0, left) + '</em>' : '<em class="my-chip ok">' + h(p.name) + ' 이용 중</em>';
    var n = (ME.certs || []).length;
    return '<a class="my-svc my-svc-care on" href="' + R + '"><span class="my-tag">구독 서비스</span><b>ISO 인증 케어 ' + st + '</b><p>' + (n ? '관리 중인 규격 ' + n + '종 · 할 일과 심사 일정을 확인하세요.' : '보유 인증을 등록하거나 신규 구축을 시작하세요.') + '</p>' + carePts() + '<span class="my-more">인증 대시보드 →</span></a>';
  }
  function svcCard(x) {
    var s = svcState(x.id), R = CFG.root || '../';
    var st = s && s.status !== '완료' && s.status !== '보류';
    return '<div class="my-svc' + (st ? ' on' : '') + '"><span class="my-tag my-tag-b">컨설팅</span><b>' + h(x.name) + (s ? ' <em class="my-chip' + (s.status === '완료' ? ' ok' : '') + '">' + h(s.status) + '</em>' : '') + '</b><p>' + h(x.desc) + '</p>' +
      (s ? '<p class="my-svc-st">' + h(s.at) + ' 신청' + (s.updated && s.updated !== s.at ? ' · ' + h(s.updated) + ' 갱신' : '') + (s.note ? '<br><b>ST&amp;T 안내</b> ' + h(s.note) : '') + '</p>' : '') +
      '<div class="my-row my-gap my-svc-act">' + (st ? '' : '<button class="btn btn-navy btn-sm" type="button" data-svc="' + h(x.id) + '">' + (s ? '다시 신청' : '상담·견적 신청') + '</button>') +
      '<a class="btn-text" href="' + R + x.url + '" target="_blank" rel="noopener">서비스 소개</a></div><div class="my-svc-f" data-svcf="' + h(x.id) + '" hidden></div></div>';
  }
  function hubView() {
    var c = ME.company, cf = coFill(), R = CFG.root || '../';
    var tools = [['reminder/', '인증 만료·심사 일정 알림'], ['diagnosis/', '규제 영향 자가진단'], ['calculator/', '인증 기간·지원금 계산기'], ['calendar/', '규제·지원사업 캘린더'], ['industry/', '업종별 가이드'], ['resources/', '무료 자료실(PDF)']];
    return '<h1 class="my-h1">' + h(c.name) + ' 마이페이지</h1><p class="my-muted">회사 정보를 한 번 넣어 두면 상담·견적·심사 신청서에 그대로 쓰입니다. 필요한 서비스를 골라 신청하고 진행 현황을 여기서 확인하세요.</p>' +
      quoteSection() +
      '<h2 class="my-h2 my-mt">내 서비스</h2><p class="my-muted my-sm">컨설팅 신청은 결제가 아니라 상담·견적 요청입니다. 담당 컨설턴트가 영업일 1일 이내에 연락드리고, 견적·일정·진행 상태를 이 화면과 메일로 알려 드립니다.</p>' +
      '<div class="my-svcs">' + careCard() + hubSvcs().map(svcCard).join('') + '</div>' +
      '<div class="my-hub my-mt"><div class="my-hub-l">' +
      '<div class="my-card my-hub-co"><h2 class="my-h2">회사 기본정보 <small>' + cf.pct + '% 입력</small></h2>' +
        '<dl class="my-dl2"><dt>회사명</dt><dd>' + h(c.name) + '</dd><dt>사업자등록번호</dt><dd>' + h(c.bizNo || '-') + '</dd><dt>업종</dt><dd>' + h(c.industry || '-') + '</dd><dt>구성원</dt><dd>' + (ME.members || []).filter(function (m) { return m.status !== '승인 대기'; }).length + '명</dd></dl>' +
        '<span class="my-bar"><i style="width:' + cf.pct + '%"></i></span>' +
        (cf.miss.length ? '<p class="my-sm my-muted">아직 비어 있는 항목: ' + h(cf.miss.join(', ')) + '</p>' : '<p class="my-sm my-ok">모두 입력했습니다.</p>') +
        '<a class="btn btn-line-d btn-sm" href="#/company">회사 정보·구성원 관리</a></div>' +
      '<div class="my-card"><h2 class="my-h2">무료 도구 <small>회원 혜택</small></h2><p class="my-muted my-sm">로그인한 브라우저에서는 도구의 상세 리포트(PDF)가 이메일·회사명 입력 없이 바로 열립니다.</p>' +
        '<div class="my-tools">' + tools.map(function (t) { return '<a href="' + R + t[0] + '" target="_blank" rel="noopener">' + h(t[1]) + ' →</a>'; }).join('') + '</div></div></div>' +
      '<div class="my-card my-hub-news"><h2 class="my-h2">최신 규제·지원사업 소식</h2><div id="hubNews"><p class="my-muted">불러오는 중…</p></div>' +
        '<div class="my-row my-gap my-mt"><a class="btn-text" href="' + R + 'notices/">공고·지원사업 전체</a><a class="btn-text" href="' + R + 'calendar/">캘린더 구독</a></div></div>' +
      '</div>' +
      '';
  }
  function newsHtml(d) {
    var t0 = CareCalc.iso(today()), lim = CareCalc.iso(CareCalc.addD(today(), 120)), ind = String(ME.company.industry || '').replace(/\s/g, '');
    var K = { reg: '규제 시행', prog: '지원사업 마감', notice: '공고 기한' }, seen = {};
    var ev = (d.events || []).filter(function (e) { var key = String(e.name || e.title).slice(0, 18); if (e.d < t0 || e.d > lim || seen[key]) return false; seen[key] = 1; return true; }).map(function (e) { return { d: e.d, t: e.title, u: e.url, k: K[e.kind] || '일정' }; }), nt = [];
    var hit = function (x) { return ind && ind.length > 1 && x.t.replace(/\s/g, '').indexOf(ind.slice(0, 2)) > -1 ? 0 : 1; };
    var up = ev.concat(nt).sort(function (a, b) { return hit(a) - hit(b) || (a.d < b.d ? -1 : 1); }).slice(0, 5);
    var latest = (d.notices || []).filter(function (n) { return !seen[String(n.title).slice(0, 18)] && !(n.deadline && n.deadline >= t0); }).slice().sort(function (a, b) { return a.date < b.date ? 1 : -1; }).slice(0, 3);
    var li = function (x, k, dd) { return '<li><span class="my-dd">' + h(k) + '</span><a href="' + h(x.u || x.url) + '" target="_blank" rel="noopener"><b>' + h(x.t || x.title) + '</b><small>' + h(dd) + '</small></a></li>'; };
    return (up.length ? '<p class="my-sm my-k">다가오는 일정</p><ul class="my-tasks">' + up.map(function (x) { return li(x, x.k, x.d); }).join('') + '</ul>' : '') +
      (latest.length ? '<p class="my-sm my-k my-mt">새 소식</p><ul class="my-tasks">' + latest.map(function (n) { return li(n, '새 소식', n.date); }).join('') + '</ul>' : '') || '<p class="my-muted">새 소식이 없습니다.</p>';
  }
  bind.home = function () {
    var box = $('#hubNews');
    var paint = function () { if (box && HUB) box.innerHTML = newsHtml(HUB); };
    if (HUB) paint(); else fetch((CFG.root || '../') + 'calendar.json', { cache: 'no-cache' }).then(function (r) { return r.json(); }).then(function (d) { HUB = d; paint(); }, function () { if (box) box.innerHTML = '<p class="my-muted">소식을 불러오지 못했습니다.</p>'; });
    var cs = $('#careStart'); if (cs) cs.addEventListener('click', function () { go('#/care'); });
    bind.quote();
    $$('[data-svc]').forEach(function (b) { b.addEventListener('click', function () {
      var id = b.dataset.svc, f = $('[data-svcf="' + id + '"]'), x = hubSvcs().filter(function (s) { return s.id === id; })[0];
      f.hidden = false;
      f.innerHTML = '<form class="my-form"><label>요청 내용 <small class="my-muted">(선택) 대상 제품·사업장, 희망 시기, 바이어 요구 등</small><textarea name="memo" rows="3" maxlength="2000" placeholder="예) 내년 상반기까지 ' + h(x.name) + ' 필요, 바이어 요청 공문 있음"></textarea></label>' +
        '<p class="my-sm my-muted">회사 기본정보(' + h(ME.company.name) + ' · ' + h(ME.company.bizNo || '사업자번호 미입력') + ')와 신청자 연락처가 함께 전달됩니다.</p>' +
        '<div class="my-row my-gap"><button class="btn btn-y btn-sm" type="submit">신청 보내기</button><button class="btn-text" type="button" data-cancel>취소</button></div></form>';
      $('[data-cancel]', f).addEventListener('click', function () { f.hidden = true; f.innerHTML = ''; });
      $('form', f).addEventListener('submit', function (e) {
        e.preventDefault(); var btn = $('button[type=submit]', this); busy(btn, 1, '보내는 중…');
        call('svc.request', { svc: id, memo: this.memo.value }).then(function (r) { busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '신청하지 못했습니다.', 1); toast('신청을 보냈습니다. 담당자가 연락드립니다.'); load(1); });
      });
    }); });
  };
  function startCare(btn, then) {
    var fi = $('#bizFile'), file = fi && fi.files[0];
    if (fi && !file) { toast('사업자등록증 파일을 선택해 주세요.', 1); fi.focus(); return; }
    if (file && file.size > 10 * 1048576) return toast('파일은 10MB까지 올릴 수 있습니다.', 1);
    busy(btn, 1, file ? '등록증 확인 중…' : '시작하는 중…');
    var send = function (o) { return call('care.start', o); };
    var p = file ? new Promise(function (ok) { var rd = new FileReader(); rd.onload = function () { ok({ name: file.name, mime: file.type, b64: String(rd.result).split(',')[1] || '' }); }; rd.readAsDataURL(file); }).then(send) : send({});
    p.then(function (r) {
      busy(btn, 0);
      if (!r || !r.ok) return toast((r && r.message) || '시작하지 못했습니다.', 1);
      if (r.review) { toast(r.message); return load(1).then(function () { go('#/home'); }); }
      toast('ISO 인증 케어 14일 무료 체험을 시작했습니다. 보유 인증을 등록하거나 신규 구축을 시작하세요.');
      load(1).then(function () { go(then || '#/care'); });
    });
  }
  function careStartView() {
    return '<h1 class="my-h1">ISO 인증 케어</h1><div class="my-empty"><h2>14일 무료 체험으로 시작하세요</h2>' +
      '<p>ISO 인증이 있는 회사는 사후심사·갱신심사 준비를, 아직 없는 회사는 절차서 구축부터 요구사항 실행까지 할 일을 하나씩 안내합니다. 회사가 기록과 실행 자료를 올리면 그 해 심사 대응 자료가 표준 양식으로 묶입니다. 체험 후 자동 결제는 없습니다.</p>' +
      (ME.company && ME.company.limitSet === '허용' ? '' : '<div class="my-bizup"><label><b>사업자등록증</b> (PDF·사진, 필수)<input type="file" id="bizFile" accept="application/pdf,image/*"></label>' +
        '<p class="my-hint">업태·종목을 확인하는 데만 씁니다. 인증·경영 컨설팅업, 인증·심사기관은 이용할 수 없습니다(<a href="' + (CFG.root || '../') + 'terms/#rival" target="_blank">약관 제3조 ③</a>). 대부분 바로 시작되고, 확인이 필요한 경우 영업일 1일 이내에 열어 드립니다.</p></div>') +
      '<button class="btn btn-y" type="button" id="careStart2">14일 무료 체험 시작</button> <a class="btn-text" href="' + (CFG.root || '../') + 'care/" target="_blank" rel="noopener">서비스·요금 보기</a></div>';
  }
  bind.carestart = function () { var b = $('#careStart2'); if (b) b.addEventListener('click', function () { startCare(b, location.hash.indexOf('cert-new') > -1 ? location.hash : '#/care'); }); };
  // 로그인한 회원은 무료 도구 상세 리포트를 정보 입력 없이 바로 열람(app.js 의 stt_lead 와 같은 키)
  function memberLead() {
    try { if (!localStorage.getItem('stt_lead')) localStorage.setItem('stt_lead', JSON.stringify({ email: ME.user.email, company: ME.company.name, member: true })); } catch (e) { /* 무시 */ }
  }

  /* ---------- 체험 저장소 (백엔드 연결 전 화면 확인용, 이 브라우저에만 저장) ---------- */
  var Demo = (function () {
    var K = 'stt_care_demo', db;
    function L() { try { db = JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) { db = null; } db = db || { users: {}, cos: {}, certs: [], inputs: {}, files: [], logs: [], sessions: {}, pays: [] }; return db; }
    function S() { try { localStorage.setItem(K, JSON.stringify(db)); } catch (e) { /* 용량 초과 */ } }
    function id(p) { return p + Math.random().toString(36).slice(2, 10).toUpperCase(); }
    function now() { var d = new Date(); return CareCalc.iso(d) + ' ' + d.toTimeString().slice(0, 5); }
    function log(cid, email, act, t, d) { db.logs.push({ cid: cid, at: now(), email: email, act: act, target: t || '', detail: d || '' }); }
    function plan(co) {
      if (co.plan === 'free') return { id: 'free', name: '무료 회원', free: true, stds: 0, users: 10, gb: 0, end: '', active: false };
      var p = SCHEMA.plans.filter(function (x) { return x.id === co.plan; })[0], end = co.plan === 'trial' ? co.trialEnd : co.end;
      p = p ? { id: p.id, name: p.name, stds: p.stds, users: p.users, gb: p.gb } : { id: 'trial', name: '무료 체험', stds: 1, users: 3, gb: 1 };
      p.end = end; p.active = co.status !== '정지' && (!end || end >= CareCalc.iso(new Date())); return p;
    }
    function newCo(email, f) {
      var cid = id('C');
      var rv = /컨설팅|컨설턴트|consult|인증 ?대행|인증 ?심사|경영 ?지도|경영 ?자문|행정사/i.test(f.industry || '') || /컨설턴트|컨설팅|consult|인증원|인증센터|인증기관|심사원|심사기관|certification|경영지도|품질경영원|행정사/i.test(f.company || '');
      db.cos[cid] = { id: cid, name: f.company, bizNo: f.bizNo || '', industry: f.industry || '', tel: '', taxEmail: email, plan: 'free', status: '회원', trialEnd: '', end: '', joined: CareCalc.iso(new Date()), limit: rv ? '확인' : '', limitWhy: rv ? '자동 표시: 회사명·업종에 컨설팅·인증 관련 말 포함' : '' };
      db.users[email] = { email: email, name: f.name, phone: f.phone || '', cid: cid, role: 'owner', status: '사용', last: CareCalc.iso(new Date()), notify: true };
      log(cid, email, '가입', f.company, '무료 회원');
      var t = id('T'); db.sessions[t] = email; S(); return t;
    }
    function seed() {
      L(); var email = 'demo@example.co.kr';
      if (!db.users[email]) {
        newCo(email, { company: '예시산업(가상)', name: '김품질', bizNo: '000-00-00000', industry: '자동차 부품 제조' });
        var cid = db.users[email].cid, y = new Date().getFullYear(), k = id('K');
        Object.assign(db.cos[cid], { plan: 'trial', status: '체험', trialEnd: CareCalc.iso(CareCalc.addD(new Date(), SCHEMA.trialDays)), tel: '031-000-0000' });
        db.svcs = (db.svcs || []).concat([{ id: id('S'), cid: cid, svc: 'aeo', at: CareCalc.iso(new Date()), by: email, memo: '내년 AEO 공인 신청 검토(예시)', status: '견적 안내', note: '견적서를 메일로 보내 드렸습니다(예시)', updated: CareCalc.iso(new Date()) }]);
        Object.assign(db.cos[cid], { ceo: '홍길동(가상)', addr: '경기도 화성시 (예시 주소)', bizType: '제조업', bizItem: '자동차 부품', taxContact: '재무팀 이회계 (예시)' });
        db.certs.push({ id: k, cid: cid, std: 'iso9001', certNo: 'Q-0000(예시)', body: '예시인증원', issue: (y - 1) + '-03-15', expiry: (y + 2) + '-03-14', nextAudit: '', nextType: '', scope: '자동차용 플라스틱 사출 부품의 제조', updated: CareCalc.iso(new Date()) });
        var na = CareCalc.nextAudit(db.certs[db.certs.length - 1], new Date());
        db.inputs[k + '|' + na.date.slice(0, 4)] = { updated: CareCalc.iso(new Date()), data: {
          basic: { staff: '48', sites: '본사·공장(경기 화성)', scope: '자동차용 플라스틱 사출 부품의 제조', changes: '사출기 2대 추가, 품질팀장 변경', mr: '김품질 품질팀장' },
          objectives: { rows: [['출하 불량률 감소', '불량률 0.3% 이하', '0.35%', '0.31%', '', '', ''], ['납기 준수율', '98% 이상', '97.5%', '98.4%', '', '', '']] },
          competence: { evalDate: '', rows: [[CareCalc.iso(new Date(y, 1, 20)), '신입 품질 기초 교육', '생산팀 신입', '6', '사내 강사']] } } };
        db.certs.push({ id: id('K'), cid: cid, std: 'iso27001', mode: 'build', target: CareCalc.iso(CareCalc.addM(new Date(), 6)), certNo: '', body: '', issue: '', expiry: '', nextAudit: '', nextType: '', scope: '설계 데이터·고객 도면 관리', updated: CareCalc.iso(new Date()) });
        log(cid, email, '인증 등록', 'iso9001·iso27001(신규 구축)', '예시 데이터');
      }
      var t = id('T'); db.sessions[t] = email; S(); return { token: t };
    }
    function run(a, q) {
      L();
      if (a === 'auth.start') return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(q.email || '') ? { ok: true } : { ok: false, message: '이메일 주소를 확인해 주세요.' };
      if (a === 'auth.verify') {
        if (q.code !== '000000') return { ok: false, message: '체험 화면의 인증번호는 000000 입니다.' };
        var em = q.email.toLowerCase();
        if (!db.users[em]) return { ok: true, signup: 'demo:' + em, email: em };
        if (db.users[em].status === '승인 대기') return { ok: false, message: '회사 관리자의 가입 승인을 기다리고 있습니다. 승인되면 메일로 알려 드립니다.' };
        var t = id('T'); db.sessions[t] = em; db.users[em].status = '사용'; S(); return { ok: true, token: t };
      }
      if (a === 'auth.signup') {
        if (!q.name || !q.company) return { ok: false, message: '이름과 회사명을 입력해 주세요.' };
        if (!q.agreeTerms || !q.agreePrivacy || !q.agreeBiz) return { ok: false, message: '필수 동의에 체크해 주세요.' };
        var bz = String(q.bizNo || '').replace(/[^0-9]/g, ''), sameCo = bz && Object.keys(db.cos).map(function (k) { return db.cos[k]; }).filter(function (x) { return String(x.bizNo || '').replace(/[^0-9]/g, '') === bz; })[0];
        if (sameCo) { var em2 = q.ticket.slice(5); db.users[em2] = { email: em2, name: q.name, phone: q.phone || '', cid: sameCo.id, role: 'member', status: '승인 대기', last: '', notify: true }; log(sameCo.id, em2, '가입 신청', q.name); S(); return { ok: true, pending: true, company: sameCo.name }; }
        return { ok: true, token: newCo(q.ticket.slice(5), q) };
      }
      var email = db.sessions[q.token], u = email && db.users[email];
      if (!u) return { ok: false, auth: false, message: '다시 로그인해 주세요.' };
      var co = db.cos[u.cid];
      if (co.limit === '제한' && a !== 'auth.logout') return { ok: a === 'me', limit: '제한', company: { name: co.name }, message: '이 회사 계정은 이용이 제한되었습니다(체험 화면).' };
      if (co.limit === '확인' && !/^(me|auth\.logout|care\.start|company\.save|profile\.save|log\.list|admin\.)/.test(a)) return { ok: false, limit: '확인', message: '가입 확인 중입니다. ST&T가 영업일 1일 이내에 확인한 뒤 메일로 알려 드리면 바로 이용할 수 있습니다.' };
      var cid = co.id, p = plan(co), mine = function (arr) { return arr.filter(function (x) { return x.cid === cid; }); };
      var needActive = function () { return p.active ? null : { ok: false, message: '이용 기간이 끝났습니다. 요금제를 선택해 주세요.' }; };
      var used = mine(db.files).reduce(function (s, f) { return s + f.size; }, 0), r;
      switch (a) {
        case 'me':
          var inputs = {}; Object.keys(db.inputs).forEach(function (k) { if (mine(db.certs).some(function (c) { return k.indexOf(c.id + '|') === 0; })) inputs[k] = db.inputs[k]; });
          return { ok: true, user: { email: u.email, name: u.name, phone: u.phone, role: u.role, admin: u.role === 'owner', notify: u.notify, mkt: !!u.mkt }, company: co, plan: p, used: used,
            members: Object.keys(db.users).map(function (k) { return db.users[k]; }).filter(function (x) { return x.cid === cid && x.status !== '삭제'; }), certs: mine(db.certs), inputs: inputs, svcs: mine(db.svcs || []), card: false };
        case 'care.start':
          if (!p.free) return { ok: true, already: true };
          if (co.limit !== '허용' && !q.b64) return { ok: false, needBiz: true, message: '사업자등록증(PDF·사진)을 올려 주세요.' };
          if (q.b64) co.bizUp = true;
          if (/컨설팅|consult|인증/i.test(q.name || '')) { co.limit = '확인'; co.limitWhy = '등록증 업태·종목에 컨설팅·인증 관련 말(체험 화면: 파일 이름으로 흉내)'; co.bizFile = '#'; co.bizText = '업태 서비스 종목 경영컨설팅(예시)'; S(); return { ok: true, review: true, message: '사업자등록증을 받았습니다. ST&T가 영업일 1일 이내에 확인한 뒤 체험을 열어 드립니다.' }; }
          if (co.limit === '확인') { co.limit = '허용'; co.limitWhy = '사업자등록증 업태·종목 판독 통과'; }
          co.plan = 'trial'; co.status = '체험'; co.trialEnd = CareCalc.iso(CareCalc.addD(new Date(), SCHEMA.trialDays)); log(cid, email, '인증 케어 시작', '무료 체험 ' + SCHEMA.trialDays + '일'); S(); return { ok: true, trialEnd: co.trialEnd };
        case 'svc.request':
          var sv = (SCHEMA.hub.services || []).filter(function (x) { return x.id === q.svc; })[0];
          if (!sv) return { ok: false, message: '서비스를 선택해 주세요.' };
          db.svcs = db.svcs || [];
          if (!q.items && db.svcs.some(function (x) { return x.cid === cid && x.svc === q.svc && !x.items && x.status !== '완료' && x.status !== '보류'; })) return { ok: false, message: '이미 신청한 서비스입니다. 아래 진행 현황에서 확인해 주세요.' };
          db.svcs.push({ id: id('S'), cid: cid, svc: q.svc, at: CareCalc.iso(new Date()), by: email, memo: String(q.memo || '').slice(0, 2000), status: '신청 접수', note: '', updated: CareCalc.iso(new Date()), amount: '', items: String(q.items || '').slice(0, 1000) });
          log(cid, email, '서비스 신청', sv.name); S(); return { ok: true };
        case 'admin.svc':
          var so = (db.svcs || []).filter(function (x) { return x.id === q.id; })[0]; if (!so) return { ok: false, message: '신청을 찾지 못했습니다.' };
          var amt = String(q.amount == null ? '' : q.amount).replace(/[^0-9]/g, '');
          so.status = amt && q.status === '신청 접수' ? '견적 안내' : q.status; so.note = q.note || ''; so.updated = CareCalc.iso(new Date());
          if (q.amount != null) { so.amount = amt ? +amt : ''; so.period = q.period || ''; so.scope = q.scope || ''; so.terms = q.terms || ''; so.valid = q.valid || ''; }
          S(); return { ok: true };
        case 'svc.book':
          var sb = (db.svcs || []).filter(function (x) { return x.id === q.id && x.cid === cid; })[0];
          if (!sb || sb.status !== '견적 안내') return { ok: false, message: '견적을 받은 신청만 예약할 수 있습니다.' };
          if (q.agree !== true) return { ok: false, message: '간이계약 조건에 동의해 주세요.' };
          var ctv = (SCHEMA.hub || {}).contract || {};
          sb.status = '계약·예약 접수'; sb.start = q.start; sb.pay = q.pay; sb.bookMemo = q.memo || ''; sb.updated = CareCalc.iso(new Date());
          sb.agreed = now() + ' · ' + u.name + ' <' + email + '> · ' + (ctv.title || '') + ' ' + (ctv.version || '') + ' · 견적 ' + sb.amount + '원';
          log(cid, email, '간이계약 동의·착수 예약', sb.items || sb.svc); S(); return { ok: true };
        case 'auth.logout': delete db.sessions[q.token]; S(); return { ok: true };
        case 'company.save': ['name', 'bizNo', 'tel', 'industry', 'taxEmail', 'ceo', 'addr', 'bizType', 'bizItem', 'taxContact'].forEach(function (k) { co[k] = q[k] || co[k]; }); log(cid, email, '회사 정보 수정'); S(); return { ok: true };
        case 'profile.save': u.name = q.name || u.name; u.phone = q.phone; u.notify = !!q.notify; u.mkt = !!q.mkt; S(); return { ok: true };
        case 'member.invite':
          if (db.users[q.email]) return { ok: false, message: '이미 등록된 이메일입니다.' };
          db.users[q.email] = { email: q.email, name: q.name, cid: cid, role: 'member', status: '초대', last: '', notify: true }; log(cid, email, '구성원 초대', q.email); S(); return { ok: true };
        case 'member.approve':
          if (u.role !== 'owner') return { ok: false, message: '회사 관리자만 할 수 있습니다.' };
          var ap2 = db.users[q.email]; if (!ap2 || ap2.cid !== cid || ap2.status !== '승인 대기') return { ok: false, message: '가입 신청을 찾지 못했습니다.' };
          ap2.status = q.ok ? '사용' : '삭제'; log(cid, email, q.ok ? '가입 신청 승인' : '가입 신청 거절', q.email); S(); return { ok: true };
        case 'member.owner':
          if (u.role !== 'owner') return { ok: false, message: '회사 관리자만 할 수 있습니다.' };
          var to2 = db.users[q.email]; if (!to2 || to2.cid !== cid || to2.status !== '사용') return { ok: false, message: '로그인한 적 있는 구성원에게만 넘길 수 있습니다.' };
          to2.role = 'owner'; u.role = 'member'; log(cid, email, '회사 관리자 변경', q.email); S(); return { ok: true };
        case 'member.remove': if (db.users[q.email] && db.users[q.email].cid === cid) db.users[q.email].status = '삭제'; S(); return { ok: true };
        case 'cert.save':
          if ((r = needActive())) return r;
          var c = q.cert; if (!c.std) return { ok: false, message: '규격을 선택해 주세요.' }; if (c.mode === 'build' ? !c.target : !c.issue) return { ok: false, message: c.mode === 'build' ? '목표 인증 시기를 입력해 주세요.' : '인증일(현재 인증서 발급일)을 입력해 주세요.' };
          var old = mine(db.certs).filter(function (x) { return x.id === c.id; })[0];
          if (old) { Object.keys(c).forEach(function (k) { old[k] = c[k]; }); log(cid, email, '인증 수정', c.std); S(); return { ok: true, id: old.id }; }
          if (mine(db.certs).length >= p.stds) return { ok: false, message: '현재 요금제에서 관리할 수 있는 규격 수(' + p.stds + '종)를 넘었습니다. 요금제를 올려 주세요.' };
          c.id = id('K'); c.cid = cid; db.certs.push(c); log(cid, email, '인증 등록', c.std); S(); return { ok: true, id: c.id };
        case 'cert.delete': db.certs = db.certs.filter(function (x) { return !(x.id === q.id && x.cid === cid); }); log(cid, email, '인증 삭제'); S(); return { ok: true };
        case 'input.get': var it = db.inputs[q.certId + '|' + q.year]; return { ok: true, data: it ? it.data : {}, updated: it ? it.updated : '' };
        case 'input.save':
          if ((r = needActive())) return r;
          db.inputs[q.certId + '|' + q.year] = { data: q.data, updated: CareCalc.iso(new Date()) }; if (q.section) log(cid, email, '입력 저장', q.year, q.section); S(); return { ok: true, updated: CareCalc.iso(new Date()) };
        case 'cert.ocr':
          if ((r = needActive())) return r;
          var yy = new Date().getFullYear();
          db.files.push({ id: id('F'), cid: cid, certId: '', year: String(yy), cat: 'cert', name: '인증서_' + q.name, size: Math.round((q.b64 || '').length * 0.75), by: email, at: now(), kind: '인증서 원본', mime: q.mime, b64: (q.b64 || '').length < 2800000 ? q.b64 : '' });
          log(cid, email, '인증서 자동 인식(체험)', q.name); S();
          return { ok: true, fields: { std: 'iso9001', certNo: 'Q-0000(예시)', issue: (yy - 1) + '-03-15', expiry: (yy + 2) + '-03-14', scope: '(예시) 자동차용 플라스틱 부품의 제조', body: '예시인증원' },
            message: '체험 화면에서는 글자 인식 대신 예시 값으로 채웁니다. 실제 서비스에서는 올린 인증서를 읽어 채웁니다.' };
        case 'file.upload':
          if ((r = needActive())) return r;
          var size = Math.round((q.b64 || '').length * 0.75);
          if (size > 2 * 1048576) return { ok: false, message: '체험 화면에서는 2MB 이하 파일만 저장됩니다.' };
          db.files.push({ id: id('F'), cid: cid, certId: q.certId, year: String(q.year), cat: q.cat, name: q.name, size: size, by: email, at: now(), kind: '업로드', mime: q.mime, b64: q.b64 });
          log(cid, email, '파일 올림', q.name); S(); return { ok: true, id: db.files[db.files.length - 1].id };
        case 'file.list': return { ok: true, files: mine(db.files).filter(function (f) { return (!q.certId || f.certId === q.certId) && (!q.year || f.year === String(q.year)); }).map(function (f) { return { id: f.id, certId: f.certId, year: f.year, cat: f.cat, name: f.name, size: f.size, by: f.by, at: f.at, kind: f.kind }; }).reverse() };
        case 'file.get': var fg = mine(db.files).filter(function (f) { return f.id === q.id; })[0]; if (!fg) return { ok: false, message: '파일이 없습니다.' }; log(cid, email, '내려받기', fg.name); S(); return { ok: true, name: fg.name, mime: fg.mime, b64: fg.b64 };
        case 'file.delete': db.files = db.files.filter(function (f) { return !(f.id === q.id && f.cid === cid); }); log(cid, email, '파일 삭제'); S(); return { ok: true };
        case 'pack.save':
          if ((r = needActive())) return r;
          var b64 = btoa(unescape(encodeURIComponent(q.html)));
          db.files.push({ id: id('F'), cid: cid, certId: q.certId, year: String(q.year), cat: 'pack', name: q.name + '.html', size: q.html.length, by: email, at: now(), kind: '자동 편성', mime: 'text/html', b64: b64 });
          log(cid, email, '자료 편성', q.name, '체험 화면은 HTML로 저장(실서비스는 PDF)'); S(); return { ok: true };
        case 'apply.list': return { ok: true, list: (db.applies || []).filter(function (x) { return x.cid === cid && (!q.certId || x.certId === q.certId); }).slice().reverse() };
        case 'apply.save':
          if ((r = needActive())) return r;
          db.applies = db.applies || [];
          if (q.submit && (!co.bizNo || !co.taxEmail)) return { ok: false, message: '세금계산서 발행 정보(사업자등록번호·받을 메일)를 회사 정보에 먼저 입력해 주세요.' };
          if (q.submit) { var miss = SCHEMA.apply.fields.filter(function (f) { return f.req && !String(q.data[f.k] || '').trim(); }).map(function (f) { return f.label; }); if (miss.length) return { ok: false, message: '필수 항목을 채워 주세요: ' + miss.join(', ') }; }
          var ap = db.applies.filter(function (x) { return x.id === q.id && x.cid === cid; })[0];
          if (!ap) { ap = { id: id('A'), cid: cid, certId: q.certId, year: String(q.year), created: CareCalc.iso(new Date()), by: email, status: '작성 중' }; db.applies.push(ap); }
          ap.kind = q.data.kind; ap.data = q.data; ap.updated = CareCalc.iso(new Date()); if (q.submit) ap.status = 'ST&T 제출 요청';
          log(cid, email, q.submit ? '심사 신청(접수 대행 요청)' : '신청서 저장', ap.kind); S(); return { ok: true, id: ap.id, status: ap.status };
        case 'apply.tax': (db.applies || []).forEach(function (x) { if (x.id === q.id && x.cid === cid) x.tax = (q.op === 'ok' ? '수령 확인(고객 ' : '확인 요청(고객 ') + CareCalc.iso(new Date()) + ')'; }); log(cid, email, q.op === 'ok' ? '심사비 세금계산서 수령 확인' : '심사비 세금계산서 확인 요청'); S(); return { ok: true };
        case 'apply.paid': (db.applies || []).forEach(function (x) { if (x.id === q.id && x.cid === cid) x.paid = '납부 완료(고객 확인 ' + CareCalc.iso(new Date()) + ')'; }); log(cid, email, '심사비 납부 완료 표시'); S(); return { ok: true };
        case 'admin.apply':
          var aa = (db.applies || []).filter(function (x) { return x.id === q.id; })[0]; if (!aa) return { ok: false, message: '없음' };
          ['status', 'date', 'memo', 'payInfo', 'payDue', 'cb'].forEach(function (k) { if (q[k] != null) aa[k] = q[k]; }); if (q.tax != null && !/^(수령 확인|확인 요청)/.test(aa.tax || '')) aa.tax = q.tax; if (q.fee != null) aa.fee = String(q.fee).replace(/[^0-9]/g, ''); if (aa.fee && !aa.paid) aa.paid = '납부 대기';
          if (aa.status === '일정 확정' && aa.date) db.certs.forEach(function (c) { if (c.id === aa.certId) { c.nextAudit = aa.date; c.nextType = aa.kind.replace(/\(.*\)/, ''); } });
          var ik = aa.certId + '|' + aa.year; if (db.inputs[ik]) db.inputs[ik].data._apply = { id: aa.id, kind: aa.kind, status: aa.status };
          log(aa.cid, email, '심사 신청 상태 변경', aa.kind, aa.status); S(); return { ok: true };
        case 'doc.make':
          if ((r = needActive())) return r;
          var dc = SCHEMA.docs.filter(function (x) { return x.code === q.code; })[0], bs = ((db.inputs[q.certId + '|' + q.year] || {}).data || {}).basic || {};
          var dh = '<!doctype html><html lang="ko"><meta charset="utf-8"><body style="font-family:Malgun Gothic,sans-serif;padding:32px"><p style="color:#2F568E">' + h(co.name) + '</p><h1>' + h(dc.code + ' ' + dc.name) + '</h1><p>적용 범위: ' + h(bs.scope || '【작성 필요】') + '<br>책임자: ' + h(bs.mr || '【작성 필요】') + '</p><p style="background:#FFF7D1;padding:12px">체험 화면 예시입니다. 실서비스에서는 ST&amp;T 표준 절차서 원본(목적·적용 범위·책임과 권한·절차·관련 양식·기록 보존)에 회사명·범위·책임자가 반영된 Word(.docx) 파일이 생성됩니다.</p></body></html>';
          db.files.push({ id: id('F'), cid: cid, certId: q.certId, year: String(q.year), cat: '_docs', name: co.name + '_' + dc.code + '_' + dc.name + '_초안(체험).html', size: dh.length, by: email, at: now(), kind: '절차서 초안', mime: 'text/html', b64: btoa(unescape(encodeURIComponent(dh))) });
          log(cid, email, '절차서 초안 생성', dc.code); S(); return { ok: true };
        case 'doc.request': log(cid, email, '문서 작성 지원 요청', q.code); S(); return { ok: true };
        case 'log.list': return { ok: true, logs: mine(db.logs).slice().reverse() };
        case 'plan.request':
          db.pays.push({ cid: cid, at: CareCalc.iso(new Date()), plan: q.plan, cycle: q.cycle, amount: Math.round(SCHEMA.plans.filter(function (x) { return x.id === q.plan; })[0][q.cycle] * 1.1), row: db.pays.length + 1, st: '신청' });
          log(cid, email, '요금제 신청', q.plan, q.cycle); S(); return { ok: true };
        case 'admin.list':
          return { ok: true, requests: db.pays.filter(function (x) { return x.st === '신청'; }),
            applies: (db.applies || []).filter(function (x) { return ['작성 중', '취소'].indexOf(x.status) < 0 && (x.status !== '심사 완료' || (x.fee && !/^수령 확인/.test(x.tax || ''))); }).map(function (x) { var c3 = db.certs.filter(function (k) { return k.id === x.certId; })[0]; return Object.assign({ std: c3 ? c3.std : '' }, x); }),
            svcs: (db.svcs || []).filter(function (x) { return x.status !== '완료'; }), companies: Object.keys(db.cos).map(function (k) { var c2 = db.cos[k]; return { id: c2.id, name: c2.name, bizNo: c2.bizNo, plan: c2.plan, status: c2.status, trialEnd: c2.trialEnd, end: c2.end, joined: c2.joined, owner: '', taxEmail: c2.taxEmail, ceo: c2.ceo, addr: c2.addr, bizType: c2.bizType, bizItem: c2.bizItem, taxContact: c2.taxContact, industry: c2.industry, limit: c2.limit === '허용' ? '' : (c2.limit || ''), limitSet: c2.limit || '', bizFile: c2.bizFile || '', bizText: c2.bizText || '', limitWhy: c2.limitWhy || '', certs: db.certs.filter(function (x) { return x.cid === k; }).map(function (x) { return x.std; }).join(', ') }; }) };
        case 'admin.limit':
          var lc = db.cos[q.cid]; if (!lc) return { ok: false, message: '회사를 찾지 못했습니다.' };
          if (lc.id === cid) return { ok: false, message: 'ST&T 회사 계정은 제한할 수 없습니다.' };
          var wasRev = lc.limit === '확인'; lc.limit = { block: '제한', review: '확인', clear: '', allow: '허용' }[q.op] || ''; if (wasRev && lc.limit === '허용' && lc.bizFile && lc.plan === 'free') { lc.plan = 'trial'; lc.status = '체험'; lc.trialEnd = CareCalc.iso(CareCalc.addD(new Date(), SCHEMA.trialDays)); } lc.limitWhy = (q.why || (lc.limit ? '' : '관리자 승인')) + ' · ' + CareCalc.iso(new Date()); S(); return { ok: true };
        case 'admin.plan':
          var tc = db.cos[q.cid]; if (!tc) return { ok: false, message: '회사 없음' };
          if (q.op === 'stop') tc.status = '정지';
          else { var base = tc.end && tc.end >= CareCalc.iso(new Date()) ? CareCalc.d0(tc.end) : new Date(); tc.end = CareCalc.iso(CareCalc.addM(base, q.cycle === 'month' ? 1 : 12)); tc.plan = q.plan; tc.status = '이용'; db.pays.forEach(function (x) { if (String(x.row) === String(q.payRow)) x.st = '완료'; }); }
          S(); return { ok: true };
      }
      return { ok: false, message: '체험 화면에서 지원하지 않는 기능입니다.' };
    }
    return { run: run, seed: seed };
  })();

  start();
})();
