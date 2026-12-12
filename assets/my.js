/* ST&T 인증 케어 마이페이지 (stnt.co.kr/my/) — 로그인 후 회사·인증·연도별 자료·보관함·알림·요금제 관리 */
(function () {
  'use strict';
  var CFG = window.STT || {}, API = CFG.careApi || '', DEMO = !API;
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
  function start() {
    fetch((CFG.root || '../') + 'care.json?v=' + (CFG.careVer || '')).then(function (r) { return r.json(); }).then(function (s) {
      SCHEMA = s;
      try { TOKEN = localStorage.getItem(TK) || ''; } catch (e) { TOKEN = ''; }
      var qs = new URLSearchParams(location.search);
      if (qs.get('authKey') && TOKEN) return payReturn(qs);
      if (TOKEN) return load(); else loginView(qs.get('signup') ? 'signup-hint' : '');
    }).catch(function () { root.innerHTML = '<div class="my-pad"><p>화면을 불러오지 못했습니다. 새로고침해 주세요.</p></div>'; });
  }
  function load(keep) {
    return call('me').then(function (r) {
      if (!r || !r.ok) { if (r && r.auth === false) return; loginView(); if (r && r.message) toast(r.message, 1); return; }
      ME = r; if (!keep) route(); else render();
    });
  }
  function logoutLocal() { TOKEN = ''; ME = null; try { localStorage.removeItem(TK); } catch (e) { /* 무시 */ } loginView(); }

  /* ---------- 로그인·가입 ---------- */
  function loginView(hint) {
    document.title = '로그인 | ST&T 인증 케어';
    root.innerHTML = '<div class="my-login">' +
      '<div class="my-login-side"><p class="eyebrow">ST&amp;T ISO CARE</p><h1>우리 회사 ISO 인증,<br>로그인해서 한곳에서 관리하세요</h1>' +
      '<ul class="my-login-pts"><li><b>입력만 하면 편성</b>회사만 아는 사실을 입력·업로드하면 그 해 사후심사·갱신심사 대응 자료가 표준 양식으로 묶입니다.</li>' +
      '<li><b>절차서 기준 알림</b>내부심사, 경영검토, 분기 목표 실적 같은 할 일을 기한 전에 메일로 알려 드립니다.</li>' +
      '<li><b>이력·자료 보관</b>누가 언제 무엇을 입력·저장했는지 남고, 연도별 증빙을 회사 보관함에 모아 둡니다.</li></ul>' +
      '<a class="my-link-w" href="' + (CFG.root || '../') + 'care/">서비스·요금 안내 보기 →</a></div>' +
      '<div class="my-login-box" id="loginBox"></div></div>';
    stepEmail(hint);
  }
  function demoNote() { return DEMO ? '<p class="my-demo">체험 화면입니다. 입력한 내용은 이 브라우저에만 저장되고 서버로 보내지 않습니다. 인증번호는 <b>000000</b> 입니다.</p>' : ''; }
  function stepEmail(hint) {
    var b = $('#loginBox');
    b.innerHTML = '<h2>로그인 · 무료 체험 시작</h2><p class="my-muted">회사 이메일로 인증번호를 받아 로그인합니다. 처음이면 인증 후 바로 가입(14일 무료 체험, 자동 결제 없음)으로 이어집니다.</p>' + demoNote() +
      '<form id="fEmail" class="my-form"><label>이메일<input type="email" name="email" required autocomplete="email" placeholder="name@company.co.kr"></label>' +
      '<button class="btn btn-navy btn-block" type="submit">인증번호 받기</button></form>' +
      (DEMO ? '<button class="btn btn-y btn-block my-mt" id="demoSeed" type="button">예시 회사로 바로 둘러보기</button>' : '') +
      (CFG.studio ? '<a class="my-staff" href="' + (CFG.root || '../') + 'studio/" rel="nofollow">ST&amp;T 직원용 인증 관리 프로그램</a>' : '');
    $('#fEmail').addEventListener('submit', function (e) {
      e.preventDefault(); var email = this.email.value.trim(), btn = $('button', this); busy(btn, 1, '보내는 중…');
      call('auth.start', { email: email }).then(function (r) { busy(btn, 0); if (r && r.ok) stepCode(email); else toast((r && r.message) || '보내지 못했습니다.', 1); });
    });
    if ($('#demoSeed')) $('#demoSeed').addEventListener('click', function () { var r = Demo.seed(); TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (e) { /* 무시 */ } load(); });
  }
  function stepCode(email) {
    var b = $('#loginBox');
    b.innerHTML = '<h2>인증번호 입력</h2><p class="my-muted"><b>' + h(email) + '</b> 로 보낸 6자리 숫자를 입력해 주세요. 메일이 안 보이면 스팸함도 확인해 주세요.</p>' + demoNote() +
      '<form id="fCode" class="my-form"><label>인증번호<input name="code" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" required autocomplete="one-time-code" class="my-otp"></label>' +
      '<button class="btn btn-navy btn-block" type="submit">확인</button><button class="btn-text" type="button" id="back">이메일 다시 입력</button></form>';
    $('#fCode').code.focus();
    $('#back').addEventListener('click', function () { stepEmail(); });
    $('#fCode').addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', this); busy(btn, 1);
      call('auth.verify', { email: email, code: this.code.value.trim() }).then(function (r) {
        busy(btn, 0);
        if (!r || !r.ok) return toast((r && r.message) || '확인하지 못했습니다.', 1);
        if (r.signup) return stepSignup(r.signup, email);
        TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (er) { /* 무시 */ } load();
      });
    });
  }
  function stepSignup(ticket, email) {
    var b = $('#loginBox'), R = CFG.root || '../';
    b.innerHTML = '<h2>회사 등록</h2><p class="my-muted">' + h(email) + ' 계정으로 회사를 등록합니다. 등록한 분이 회사 관리자가 되고, 나중에 구성원을 초대할 수 있습니다.</p>' +
      '<form id="fSign" class="my-form"><div class="my-2col"><label>이름<input name="name" required maxlength="40"></label><label>휴대폰<input name="phone" maxlength="20" inputmode="tel" placeholder="010-0000-0000"></label></div>' +
      '<label>회사명<input name="company" required maxlength="80"></label>' +
      '<div class="my-2col"><label>사업자등록번호<input name="bizNo" maxlength="12" placeholder="000-00-00000"></label><label>업종<input name="industry" maxlength="60" placeholder="예: 자동차 부품 제조"></label></div>' +
      '<div class="my-agree"><label><input type="checkbox" name="agreeTerms" required> <span>[필수] <a href="' + R + 'terms/" target="_blank">이용약관</a> 동의</span></label>' +
      '<label><input type="checkbox" name="agreePrivacy" required> <span>[필수] 개인정보 수집·이용 동의 (이메일·이름·연락처·회사 정보, 탈퇴 시까지 보관) <a href="' + R + 'privacy/#care" target="_blank">자세히</a></span></label>' +
      '<label><input type="checkbox" name="agreeMkt"> <span>[선택] 인증·규제 소식과 상담 안내 메일 수신</span></label></div>' +
      '<button class="btn btn-y btn-block" type="submit">14일 무료 체험 시작</button></form>';
    $('#fSign').addEventListener('submit', function (e) {
      e.preventDefault(); var f = this, btn = $('button', f); busy(btn, 1);
      call('auth.signup', { ticket: ticket, name: f.name.value, phone: f.phone.value, company: f.company.value, bizNo: f.bizNo.value, industry: f.industry.value,
        agreeTerms: f.agreeTerms.checked, agreePrivacy: f.agreePrivacy.checked, agreeMkt: f.agreeMkt.checked }).then(function (r) {
        busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '등록하지 못했습니다.', 1);
        TOKEN = r.token; try { localStorage.setItem(TK, TOKEN); } catch (er) { /* 무시 */ } toast('가입을 마쳤습니다. 먼저 보유한 인증을 등록해 주세요.'); load();
      });
    });
  }

  /* ---------- 라우팅 ---------- */
  function route() {
    var m = (location.hash || '').replace(/^#\/?/, '').split('/');
    STATE.view = m[0] || 'home'; STATE.cert = ''; 
    if (STATE.view === 'cert') { STATE.cert = m[1] || ''; STATE.year = m[2] || ''; STATE.tab = m[3] || 'input'; STATE.sec = m[4] || ''; if (!certOf(STATE.cert)) STATE.view = 'home'; }
    render();
  }
  window.addEventListener('hashchange', function () { if (ME) route(); });
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }

  function shell(main) {
    var p = ME.plan, nav = [['home', '대시보드']];
    (ME.certs || []).forEach(function (c) { nav.push(['cert/' + c.id, stdOf(c.std).name]); });
    nav = nav.concat([['files', '자료 보관함'], ['log', '이력'], ['company', '회사·구성원'], ['plan', '요금제·결제']]);
    if (ME.user.admin) nav.push(['admin', '관리자']);
    var cur = STATE.view === 'cert' ? 'cert/' + STATE.cert : STATE.view;
    var left = p.id === 'trial' ? CareCalc.diff(CareCalc.d0(p.end), today()) : null;
    var badge = !p.active ? '<span class="my-badge bad">이용 기간 종료</span>' : p.id === 'trial' ? '<span class="my-badge">무료 체험 D-' + Math.max(0, left) + '</span>' : '<span class="my-badge ok">' + h(p.name) + ' · ' + h(p.end) + '까지</span>';
    return (DEMO ? '<div class="my-demo-bar">체험 화면 · 입력한 내용은 이 브라우저에만 저장됩니다 · <a href="' + (CFG.root || '../') + 'care/">서비스 안내</a></div>' : '') +
      '<div class="my-shell"><aside class="my-side"><div class="my-co"><b>' + h(ME.company.name) + '</b>' + badge + '<small>' + h(ME.user.name) + ' · ' + (ME.user.role === 'owner' ? '회사 관리자' : '구성원') + '</small></div>' +
      '<nav class="my-nav" aria-label="마이페이지">' + nav.map(function (n) { return '<a href="#/' + n[0] + '"' + (cur === n[0] ? ' class="on" aria-current="page"' : '') + '>' + h(n[1]) + '</a>'; }).join('') +
      '<a href="#/cert-new" class="my-add">+ 인증 등록</a></nav><button class="btn-text my-out" id="logout" type="button">로그아웃</button></aside>' +
      '<section class="my-main">' + (!p.active ? '<div class="my-warn">이용 기간이 끝나 입력·편성·업로드가 멈췄습니다. 저장된 자료 보기와 내려받기는 계속 됩니다. <a href="#/plan">요금제 선택</a></div>' : '') + main + '</section></div>';
  }
  function render() {
    var v = STATE.view, html;
    if (v === 'cert') html = certView();
    else if (v === 'cert-new' || v === 'cert-edit') html = certForm(v === 'cert-edit' ? certOf((location.hash.split('/')[2] || '')) : null);
    else if (v === 'files') html = filesView();
    else if (v === 'log') html = '<h1 class="my-h1">이력</h1><p class="my-muted">입력 저장, 파일 올림·내려받기, 자료 편성, 구성원·요금제 변경이 모두 남습니다.</p><div id="logBox" class="my-card">불러오는 중…</div>';
    else if (v === 'company') html = companyView();
    else if (v === 'plan') html = planView();
    else if (v === 'admin' && ME.user.admin) html = '<h1 class="my-h1">관리자</h1><div id="adminBox">불러오는 중…</div>';
    else html = homeView();
    root.innerHTML = shell(html);
    document.title = '마이페이지 | ST&T 인증 케어';
    $('#logout').addEventListener('click', function () { call('auth.logout').then(logoutLocal); });
    bind[v] && bind[v]();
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

  /* ---------- 대시보드 ---------- */
  function certSummary(c) {
    var na = CareCalc.nextAudit(c, today()), y = na ? na.date.slice(0, 4) : String(new Date().getFullYear());
    var inp = (ME.inputs[c.id + '|' + y] || {}).data || {};
    return { na: na, year: y, data: inp, tasks: CareCalc.tasks(SCHEMA, c, inp, today()), pct: CareCalc.progress(SCHEMA, c, inp) };
  }
  function homeView() {
    if (!ME.certs.length) return '<h1 class="my-h1">' + h(ME.company.name) + ' 인증 관리</h1>' +
      '<div class="my-empty"><h2>먼저 보유한 ISO 인증을 등록해 주세요</h2><p>인증서에 적힌 인증일(발급일)과 만료일만 넣으면 다음 사후심사·갱신심사 날짜와, 절차서 기준으로 그 전에 해야 할 일을 자동으로 계산합니다.</p><a class="btn btn-y" href="#/cert-new">인증 등록하기</a></div>';
    var all = [];
    var cards = ME.certs.map(function (c) {
      var s = certSummary(c), std = stdOf(c.std), dd = s.na ? CareCalc.diff(CareCalc.d0(s.na.date), today()) : null;
      s.tasks.forEach(function (t) { if (!t.done) { t.cert = c; t.year = s.year; all.push(t); } });
      var open = s.tasks.filter(function (t) { return !t.done && t.dday <= 30; }).length;
      return '<a class="my-cert" href="#/cert/' + c.id + '/' + s.year + '"><span class="my-cert-k">' + h(std.full) + '</span><b>' + h(std.name) + '</b>' +
        (s.na ? '<span class="my-cert-na">' + h(s.na.type) + ' <em class="' + (dd < 0 ? 'bad' : dd <= 30 ? 'warn' : '') + '">' + ddayTxt(dd) + '</em><small>' + h(s.na.date) + (s.na.set ? ' 확정' : ' 예상') + '</small></span>' : '') +
        '<span class="my-bar"><i style="width:' + s.pct + '%"></i></span><span class="my-cert-f"><span>' + s.year + '년 심사 자료 ' + s.pct + '%</span><span>' + (open ? '30일 내 할 일 ' + open + '건' : '임박한 할 일 없음') + '</span></span></a>';
    }).join('');
    all.sort(function (a, b) { return a.due < b.due ? -1 : 1; });
    var near = all.filter(function (t) { return t.dday <= 45; }).slice(0, 12);
    return '<h1 class="my-h1">' + h(ME.company.name) + ' 인증 관리</h1><p class="my-muted">다음 심사까지 남은 기간과 올해 자료 준비율, 절차서 기준 할 일을 한눈에 봅니다. 기한 14일 전·3일 전·당일에 메일로도 알려 드립니다.</p>' +
      '<div class="my-dash"><div class="my-certs">' + cards + '<a class="my-cert my-cert-add" href="#/cert-new"><b>+ 인증 추가</b><span class="my-muted">규격을 더 관리하려면 등록하세요. 요금제별 관리 규격 수: 셀프 1종 · 케어 2종 · 프리미엄 3종 이상</span></a></div>' +
      '<div class="my-card my-dash-t"><h2 class="my-h2">다가오는 할 일 <small>지난 일·45일 이내</small></h2>' + taskList(near, true) + '</div></div>';
  }
  function taskList(list, withCert) {
    if (!list.length) return '<p class="my-muted">지금 챙길 할 일이 없습니다.</p>';
    return '<ul class="my-tasks">' + list.map(function (t) {
      var c = t.cert || certOf(STATE.cert), y = t.year || STATE.year, link = t.sec ? '#/cert/' + c.id + '/' + y + '/input/' + t.sec : '#/cert/' + c.id + '/' + y + '/pack';
      return '<li class="' + (t.done ? 'done' : t.dday < 0 ? 'over' : t.dday <= 14 ? 'soon' : '') + '"><span class="my-dd">' + (t.done ? '완료' : ddayTxt(t.dday)) + '</span>' +
        '<a href="' + link + '"><b>' + h(t.title) + '</b><small>' + (withCert ? h(stdOf(c.std).name) + ' · ' : '') + h(t.due) + ' · ' + h(t.form) + ' · 근거 ' + h(t.basis) + '</small></a></li>';
    }).join('') + '</ul>';
  }

  /* ---------- 인증 등록·수정 ---------- */
  function certForm(c) {
    c = c || {};
    var opts = SCHEMA.standards.map(function (s) { return '<option value="' + s.id + '"' + (c.std === s.id ? ' selected' : '') + '>' + h(s.name + ' ' + s.full) + '</option>'; }).join('');
    return '<h1 class="my-h1">' + (c.id ? '인증 정보 수정' : '인증 등록') + '</h1><p class="my-muted">인증서를 보고 입력해 주세요. 인증일은 현재 인증서의 발급(인증 결정)일입니다. 인증기관에서 심사 날짜를 받았다면 "다음 심사일"에 넣으면 그 날짜 기준으로 할 일을 다시 계산합니다.</p>' +
      '<form id="fCert" class="my-card my-form"><div class="my-2col"><label>규격<select name="std" required' + (c.id ? ' disabled' : '') + '><option value="">선택</option>' + opts + '</select></label>' +
      '<label>인증번호<input name="certNo" maxlength="60" value="' + h(c.certNo) + '"></label></div>' +
      '<div class="my-2col"><label>인증기관<input name="body" maxlength="80" value="' + h(c.body) + '" placeholder="예: OO인증원"></label><label>인증 범위<input name="scope" maxlength="500" value="' + h(c.scope) + '"></label></div>' +
      '<div class="my-3col"><label>인증일(발급일)<input type="date" name="issue" required value="' + h(c.issue) + '"></label><label>만료일<input type="date" name="expiry" value="' + h(c.expiry) + '"></label>' +
      '<label>다음 심사일(확정 시)<input type="date" name="nextAudit" value="' + h(c.nextAudit) + '"></label></div>' +
      '<label>심사 구분(확정 시)<select name="nextType"><option value="">자동 계산</option>' + ['1차 사후심사', '2차 사후심사', '갱신심사', '특별심사'].map(function (x) { return '<option' + (c.nextType === x ? ' selected' : '') + '>' + x + '</option>'; }).join('') + '</select></label>' +
      '<div class="my-row"><button class="btn btn-navy" type="submit">저장</button>' + (c.id && ME.user.role === 'owner' ? '<button class="btn-text my-del" type="button" id="certDel">이 인증 삭제</button>' : '') + '</div></form>';
  }
  bind['cert-new'] = bind['cert-edit'] = function () {
    var f = $('#fCert'), id = STATE.view === 'cert-edit' ? location.hash.split('/')[2] : '';
    f.addEventListener('submit', function (e) {
      e.preventDefault(); var btn = $('button[type=submit]', f); busy(btn, 1);
      var c = { id: id, std: id ? certOf(id).std : f.std.value, certNo: f.certNo.value, body: f.body.value, scope: f.scope.value, issue: f.issue.value, expiry: f.expiry.value, nextAudit: f.nextAudit.value, nextType: f.nextType.value };
      call('cert.save', { cert: c }).then(function (r) { busy(btn, 0); if (!r || !r.ok) return toast((r && r.message) || '저장하지 못했습니다.', 1); toast('저장했습니다.'); load(1).then(function () { go('#/cert/' + r.id); }); });
    });
    if ($('#certDel')) $('#certDel').addEventListener('click', function () {
      if (!window.confirm('이 인증을 목록에서 지울까요? 입력한 내용과 파일은 보관함에 남습니다.')) return;
      call('cert.delete', { id: id }).then(function (r) { if (!r || !r.ok) return toast((r && r.message) || '삭제하지 못했습니다.', 1); load(1).then(function () { go('#/home'); }); });
    });
  };

  /* ---------- 인증 상세: 입력·할 일·자료 편성·파일 ---------- */
  var DATA = {}, FILES = [], saveTimer = null;
  function certView() {
    var c = certOf(STATE.cert), s = certSummary(c), std = stdOf(c.std);
    if (!STATE.year) STATE.year = s.year;
    var years = {}; years[s.year] = 1; years[String(+s.year - 1)] = 1; years[String(+s.year + 1)] = 1;
    Object.keys(ME.inputs).forEach(function (k) { if (k.indexOf(c.id + '|') === 0) years[k.split('|')[1]] = 1; });
    var yopts = Object.keys(years).sort().map(function (y) { return '<option' + (y === STATE.year ? ' selected' : '') + '>' + y + '</option>'; }).join('');
    var tabs = [['input', '자료 입력'], ['tasks', '할 일·일정'], ['pack', '심사 대응 자료 편성'], ['files', '증빙 파일']];
    var base = '#/cert/' + c.id + '/' + STATE.year + '/';
    return '<div class="my-ch"><div><p class="my-k">' + h(std.full) + (c.certNo ? ' · ' + h(c.certNo) : '') + (c.body ? ' · ' + h(c.body) : '') + '</p><h1 class="my-h1">' + h(std.name) + ' <label class="my-year">심사 연도 <select id="yearSel">' + yopts + '</select></label></h1>' +
      '<p class="my-muted">인증일 ' + h(c.issue) + (c.expiry ? ' · 만료 ' + h(c.expiry) : '') + (s.na ? ' · 다음 <b>' + h(s.na.type) + ' ' + h(s.na.date) + '</b>' + (s.na.set ? '(확정)' : '(예상)') : '') + ' · <a href="#/cert-edit/' + c.id + '">인증 정보 수정</a></p></div></div>' +
      '<div class="my-tabs" role="tablist">' + tabs.map(function (t) { return '<a role="tab" href="' + base + t[0] + '"' + (STATE.tab === t[0] ? ' class="on" aria-selected="true"' : '') + '>' + t[1] + '</a>'; }).join('') + '</div>' +
      '<div id="certBody" class="my-loading">불러오는 중…</div>';
  }
  bind.cert = function () {
    var c = certOf(STATE.cert);
    $('#yearSel').addEventListener('change', function () { go('#/cert/' + c.id + '/' + this.value + '/' + STATE.tab); });
    Promise.all([call('input.get', { certId: c.id, year: STATE.year }), call('file.list', { certId: c.id, year: STATE.year })]).then(function (rs) {
      DATA = (rs[0] && rs[0].data) || {}; FILES = (rs[1] && rs[1].files) || [];
      ME.inputs[c.id + '|' + STATE.year] = { data: DATA, updated: rs[0] && rs[0].updated };
      var b = $('#certBody'); b.className = '';
      if (STATE.tab === 'tasks') b.innerHTML = tasksTab(c);
      else if (STATE.tab === 'pack') { b.innerHTML = packTab(c); bindPack(c); }
      else if (STATE.tab === 'files') { b.innerHTML = filesBlock(c, STATE.year, ''); bindFiles(c, STATE.year); }
      else { b.innerHTML = inputTab(c, rs[0]); bindInput(c); }
    });
  };
  function tasksTab(c) {
    var na = CareCalc.nextAudit(c, today()), t = CareCalc.tasks(SCHEMA, c, DATA, today());
    if (na && na.date.slice(0, 4) !== STATE.year) return '<div class="my-card"><p class="my-muted">할 일은 다음 심사(' + h(na.date) + ') 기준으로 계산합니다. ' + h(na.date.slice(0, 4)) + '년을 선택해 주세요.</p></div>';
    return '<div class="my-card"><h2 class="my-h2">' + (na ? h(na.type) + ' ' + h(na.date) + '까지의 할 일' : '할 일') + '</h2><p class="my-muted">ST&amp;T 표준 절차서(QP-01~04)의 작성 주기와 규격 요구사항을 기준으로, 심사일에서 거꾸로 계산했습니다. 해당 입력 항목을 채우면 자동으로 완료 처리됩니다.</p>' + taskList(t) + '</div>';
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
  function catName(cat) { return cat === 'pack' ? '자료 편성본' : SCHEMA.sections[cat] ? SCHEMA.sections[cat].title : '기타'; }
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
    var co = ME.company, own = ME.user.role === 'owner', dis = own ? '' : ' disabled';
    return '<h1 class="my-h1">회사·구성원</h1>' +
      '<div class="my-grid2"><form id="fCo" class="my-card my-form"><h2 class="my-h2">회사 정보</h2>' + (own ? '' : '<p class="my-muted">회사 정보는 회사 관리자만 고칠 수 있습니다.</p>') +
      '<label>회사명<input name="name" maxlength="80" value="' + h(co.name) + '"' + dis + '></label><div class="my-2col"><label>사업자등록번호<input name="bizNo" value="' + h(co.bizNo) + '"' + dis + '></label><label>대표전화<input name="tel" value="' + h(co.tel) + '"' + dis + '></label></div>' +
      '<label>업종<input name="industry" value="' + h(co.industry) + '"' + dis + '></label><label>세금계산서 받을 메일<input type="email" name="taxEmail" value="' + h(co.taxEmail) + '"' + dis + '></label>' +
      (own ? '<button class="btn btn-navy" type="submit">저장</button>' : '') + '</form>' +
      '<form id="fMe" class="my-card my-form"><h2 class="my-h2">내 정보</h2><p class="my-muted">' + h(ME.user.email) + '</p><label>이름<input name="name" value="' + h(ME.user.name) + '"></label><label>휴대폰<input name="phone" value="' + h(ME.user.phone) + '"></label>' +
      '<label class="my-check"><input type="checkbox" name="notify"' + (ME.user.notify ? ' checked' : '') + '> 할 일·심사 일정 알림 메일 받기</label><button class="btn btn-navy" type="submit">저장</button></form></div>' +
      '<div class="my-card"><h2 class="my-h2">구성원 <small>' + ME.members.length + ' / ' + (ME.plan.users > 90 ? '무제한' : ME.plan.users + '명') + '</small></h2><p class="my-muted">품질·환경·안전·보안 담당자를 초대하면 같은 회사 자료를 함께 입력하고 알림을 받습니다. 초대받은 분은 그 이메일로 로그인하면 됩니다.</p>' +
      '<div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>이메일</th><th>이름</th><th>역할</th><th>상태</th><th>최근 로그인</th><th></th></tr></thead><tbody>' + ME.members.map(function (m) {
        return '<tr><td>' + h(m.email) + '</td><td>' + h(m.name) + '</td><td>' + (m.role === 'owner' ? '회사 관리자' : '구성원') + '</td><td>' + h(m.status) + '</td><td>' + h(m.last || '-') + '</td><td>' + (own && m.role !== 'owner' ? '<button type="button" class="my-rm" data-email="' + h(m.email) + '">삭제</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' +
      (own ? '<form id="fInv" class="my-row my-gap my-mt"><input type="email" name="email" required placeholder="초대할 이메일" class="my-inp"><input name="name" placeholder="이름" class="my-inp my-inp-s"><button class="btn btn-navy btn-sm" type="submit">초대 메일 보내기</button></form>' : '') + '</div>';
  }
  bind.company = function () {
    var f = $('#fCo');
    f.addEventListener('submit', function (e) { e.preventDefault(); call('company.save', { name: f.name.value, bizNo: f.bizNo.value, tel: f.tel.value, industry: f.industry.value, taxEmail: f.taxEmail.value }).then(done); });
    var m = $('#fMe');
    m.addEventListener('submit', function (e) { e.preventDefault(); call('profile.save', { name: m.name.value, phone: m.phone.value, notify: m.notify.checked }).then(done); });
    if ($('#fInv')) $('#fInv').addEventListener('submit', function (e) { e.preventDefault(); var t = this; call('member.invite', { email: t.email.value, name: t.name.value }).then(done); });
    $$('.my-rm[data-email]').forEach(function (b) { b.addEventListener('click', function () { if (window.confirm(b.dataset.email + ' 구성원을 삭제할까요?')) call('member.remove', { email: b.dataset.email }).then(done); }); });
    function done(r) { if (!r || !r.ok) return toast((r && r.message) || '처리하지 못했습니다.', 1); toast('저장했습니다.'); load(1); }
  };

  /* ---------- 요금제·결제 ---------- */
  var CYCLE = 'year';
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
      '<div class="my-cyc" role="group" aria-label="결제 주기"><button type="button" data-c="year"' + (CYCLE === 'year' ? ' class="on"' : '') + '>연간(2개월 할인)</button><button type="button" data-c="month"' + (CYCLE === 'month' ? ' class="on"' : '') + '>월간</button></div>' +
      '<div class="my-plans">' + cards + '</div>' +
      '<p class="my-muted my-sm">연간 요금제는 세금계산서 발행 후 계좌이체로 결제합니다. 카드 자동결제는 ' + (ME.card && CFG.tossKey ? '등록한 카드로 매 주기 자동 결제되며 언제든 해지할 수 있습니다.' : 'PG 계약 후 열립니다.') + ' 인증기관 심사비는 포함되지 않습니다. 해지·환불 기준은 <a href="' + (CFG.root || '../') + 'terms/">이용약관</a>을 따릅니다.</p>' +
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
      b.innerHTML = '<div class="my-card"><h2 class="my-h2">결제 신청 <small>' + r.requests.length + '건</small></h2>' + (r.requests.length ? '<table class="my-stat"><thead><tr><th>신청일</th><th>회사</th><th>요금제</th><th>금액</th><th></th></tr></thead><tbody>' +
        r.requests.map(function (q) { var co = r.companies.filter(function (c) { return c.id === q.cid; })[0] || {}; return '<tr><td>' + h(q.at) + '</td><td>' + h(co.name) + '</td><td>' + h(q.plan) + ' ' + (q.cycle === 'year' ? '연간' : '월간') + '</td><td>' + won(q.amount) + '원</td><td><button class="btn btn-sm btn-navy" data-ok="' + h(q.cid) + '" data-plan="' + h(q.plan) + '" data-cycle="' + h(q.cycle) + '" data-row="' + q.row + '">입금 확인·켜기</button></td></tr>'; }).join('') + '</tbody></table>' : '<p class="my-muted">대기 중인 신청이 없습니다.</p>') + '</div>' +
        '<div class="my-card"><h2 class="my-h2">가입 회사 <small>' + r.companies.length + '곳</small></h2><div class="my-tbl-wrap"><table class="my-stat"><thead><tr><th>회사</th><th>관리자</th><th>규격</th><th>요금제·상태</th><th>기간</th><th>변경</th></tr></thead><tbody>' +
        r.companies.map(function (c) { return '<tr><td>' + h(c.name) + '<br><small>' + h(c.bizNo) + ' · 가입 ' + h(c.joined) + '</small></td><td>' + h(c.owner) + '</td><td>' + h(c.certs) + '</td><td>' + h(c.plan) + ' · ' + h(c.status) + '</td><td>' + h(c.plan === 'trial' ? '체험 ' + c.trialEnd : c.end) + '</td>' +
          '<td><select data-p="' + h(c.id) + '">' + popts + '</select> <select data-cy="' + h(c.id) + '"><option value="year">연간</option><option value="month">월간</option></select> <button class="btn btn-sm btn-navy" data-set="' + h(c.id) + '">연장</button> <button class="btn-text" data-stop="' + h(c.id) + '">정지</button></td></tr>'; }).join('') + '</tbody></table></div></div>';
      var act = function (o) { call('admin.plan', o).then(function (x) { toast(x && x.ok ? '반영했습니다.' : (x && x.message) || '실패', !(x && x.ok)); bind.admin(); }); };
      $$('[data-ok]', b).forEach(function (x) { x.addEventListener('click', function () { act({ cid: x.dataset.ok, plan: x.dataset.plan, cycle: x.dataset.cycle, payRow: x.dataset.row }); }); });
      $$('[data-set]', b).forEach(function (x) { x.addEventListener('click', function () { var id = x.dataset.set; act({ cid: id, plan: $('[data-p="' + id + '"]', b).value, cycle: $('[data-cy="' + id + '"]', b).value }); }); });
      $$('[data-stop]', b).forEach(function (x) { x.addEventListener('click', function () { if (window.confirm('이 회사 이용을 정지할까요?')) act({ cid: x.dataset.stop, op: 'stop' }); }); });
    });
  };

  /* ---------- 체험 저장소 (백엔드 연결 전 화면 확인용, 이 브라우저에만 저장) ---------- */
  var Demo = (function () {
    var K = 'stt_care_demo', db;
    function L() { try { db = JSON.parse(localStorage.getItem(K) || 'null'); } catch (e) { db = null; } db = db || { users: {}, cos: {}, certs: [], inputs: {}, files: [], logs: [], sessions: {}, pays: [] }; return db; }
    function S() { try { localStorage.setItem(K, JSON.stringify(db)); } catch (e) { /* 용량 초과 */ } }
    function id(p) { return p + Math.random().toString(36).slice(2, 10).toUpperCase(); }
    function now() { var d = new Date(); return CareCalc.iso(d) + ' ' + d.toTimeString().slice(0, 5); }
    function log(cid, email, act, t, d) { db.logs.push({ cid: cid, at: now(), email: email, act: act, target: t || '', detail: d || '' }); }
    function plan(co) {
      var p = SCHEMA.plans.filter(function (x) { return x.id === co.plan; })[0], end = co.plan === 'trial' ? co.trialEnd : co.end;
      p = p ? { id: p.id, name: p.name, stds: p.stds, users: p.users, gb: p.gb } : { id: 'trial', name: '무료 체험', stds: 1, users: 3, gb: 1 };
      p.end = end; p.active = co.status !== '정지' && (!end || end >= CareCalc.iso(new Date())); return p;
    }
    function newCo(email, f) {
      var cid = id('C'), te = CareCalc.iso(CareCalc.addD(new Date(), SCHEMA.trialDays));
      db.cos[cid] = { id: cid, name: f.company, bizNo: f.bizNo || '', industry: f.industry || '', tel: '', taxEmail: email, plan: 'trial', status: '체험', trialEnd: te, end: '', joined: CareCalc.iso(new Date()) };
      db.users[email] = { email: email, name: f.name, phone: f.phone || '', cid: cid, role: 'owner', status: '사용', last: CareCalc.iso(new Date()), notify: true };
      log(cid, email, '가입', f.company, '체험 ' + SCHEMA.trialDays + '일 시작');
      var t = id('T'); db.sessions[t] = email; S(); return t;
    }
    function seed() {
      L(); var email = 'demo@example.co.kr';
      if (!db.users[email]) {
        newCo(email, { company: '예시산업(가상)', name: '김품질', bizNo: '000-00-00000', industry: '자동차 부품 제조' });
        var cid = db.users[email].cid, y = new Date().getFullYear(), k = id('K');
        db.certs.push({ id: k, cid: cid, std: 'iso9001', certNo: 'Q-0000(예시)', body: '예시인증원', issue: (y - 1) + '-03-15', expiry: (y + 2) + '-03-14', nextAudit: '', nextType: '', scope: '자동차용 플라스틱 사출 부품의 제조', updated: CareCalc.iso(new Date()) });
        var na = CareCalc.nextAudit(db.certs[db.certs.length - 1], new Date());
        db.inputs[k + '|' + na.date.slice(0, 4)] = { updated: CareCalc.iso(new Date()), data: {
          basic: { staff: '48', sites: '본사·공장(경기 화성)', scope: '자동차용 플라스틱 사출 부품의 제조', changes: '사출기 2대 추가, 품질팀장 변경', mr: '김품질 품질팀장' },
          objectives: { rows: [['출하 불량률 감소', '불량률 0.3% 이하', '0.35%', '0.31%', '', '', ''], ['납기 준수율', '98% 이상', '97.5%', '98.4%', '', '', '']] },
          competence: { evalDate: '', rows: [[CareCalc.iso(new Date(y, 1, 20)), '신입 품질 기초 교육', '생산팀 신입', '6', '사내 강사']] } } };
        log(cid, email, '인증 등록', 'iso9001', '예시 데이터');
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
        var t = id('T'); db.sessions[t] = em; db.users[em].status = '사용'; S(); return { ok: true, token: t };
      }
      if (a === 'auth.signup') {
        if (!q.name || !q.company) return { ok: false, message: '이름과 회사명을 입력해 주세요.' };
        if (!q.agreeTerms || !q.agreePrivacy) return { ok: false, message: '필수 동의에 체크해 주세요.' };
        return { ok: true, token: newCo(q.ticket.slice(5), q) };
      }
      var email = db.sessions[q.token], u = email && db.users[email];
      if (!u) return { ok: false, auth: false, message: '다시 로그인해 주세요.' };
      var co = db.cos[u.cid], cid = co.id, p = plan(co), mine = function (arr) { return arr.filter(function (x) { return x.cid === cid; }); };
      var needActive = function () { return p.active ? null : { ok: false, message: '이용 기간이 끝났습니다. 요금제를 선택해 주세요.' }; };
      var used = mine(db.files).reduce(function (s, f) { return s + f.size; }, 0), r;
      switch (a) {
        case 'me':
          var inputs = {}; Object.keys(db.inputs).forEach(function (k) { if (mine(db.certs).some(function (c) { return k.indexOf(c.id + '|') === 0; })) inputs[k] = db.inputs[k]; });
          return { ok: true, user: { email: u.email, name: u.name, phone: u.phone, role: u.role, admin: u.role === 'owner', notify: u.notify }, company: co, plan: p, used: used,
            members: Object.keys(db.users).map(function (k) { return db.users[k]; }).filter(function (x) { return x.cid === cid && x.status !== '삭제'; }), certs: mine(db.certs), inputs: inputs, card: false };
        case 'auth.logout': delete db.sessions[q.token]; S(); return { ok: true };
        case 'company.save': ['name', 'bizNo', 'tel', 'industry', 'taxEmail'].forEach(function (k) { co[k] = q[k] || co[k]; }); log(cid, email, '회사 정보 수정'); S(); return { ok: true };
        case 'profile.save': u.name = q.name || u.name; u.phone = q.phone; u.notify = !!q.notify; S(); return { ok: true };
        case 'member.invite':
          if (db.users[q.email]) return { ok: false, message: '이미 등록된 이메일입니다.' };
          db.users[q.email] = { email: q.email, name: q.name, cid: cid, role: 'member', status: '초대', last: '', notify: true }; log(cid, email, '구성원 초대', q.email); S(); return { ok: true };
        case 'member.remove': if (db.users[q.email] && db.users[q.email].cid === cid) db.users[q.email].status = '삭제'; S(); return { ok: true };
        case 'cert.save':
          if ((r = needActive())) return r;
          var c = q.cert; if (!c.std || !c.issue) return { ok: false, message: '규격과 인증일을 입력해 주세요.' };
          var old = mine(db.certs).filter(function (x) { return x.id === c.id; })[0];
          if (old) { Object.keys(c).forEach(function (k) { old[k] = c[k]; }); log(cid, email, '인증 수정', c.std); S(); return { ok: true, id: old.id }; }
          if (mine(db.certs).length >= p.stds) return { ok: false, message: '현재 요금제에서 관리할 수 있는 규격 수(' + p.stds + '종)를 넘었습니다. 요금제를 올려 주세요.' };
          c.id = id('K'); c.cid = cid; db.certs.push(c); log(cid, email, '인증 등록', c.std); S(); return { ok: true, id: c.id };
        case 'cert.delete': db.certs = db.certs.filter(function (x) { return !(x.id === q.id && x.cid === cid); }); log(cid, email, '인증 삭제'); S(); return { ok: true };
        case 'input.get': var it = db.inputs[q.certId + '|' + q.year]; return { ok: true, data: it ? it.data : {}, updated: it ? it.updated : '' };
        case 'input.save':
          if ((r = needActive())) return r;
          db.inputs[q.certId + '|' + q.year] = { data: q.data, updated: CareCalc.iso(new Date()) }; if (q.section) log(cid, email, '입력 저장', q.year, q.section); S(); return { ok: true, updated: CareCalc.iso(new Date()) };
        case 'file.upload':
          if ((r = needActive())) return r;
          var size = Math.round((q.b64 || '').length * 0.75);
          if (size > 2 * 1048576) return { ok: false, message: '체험 화면에서는 2MB 이하 파일만 저장됩니다.' };
          db.files.push({ id: id('F'), cid: cid, certId: q.certId, year: String(q.year), cat: q.cat, name: q.name, size: size, by: email, at: now(), kind: '업로드', mime: q.mime, b64: q.b64 });
          log(cid, email, '파일 올림', q.name); S(); return { ok: true };
        case 'file.list': return { ok: true, files: mine(db.files).filter(function (f) { return (!q.certId || f.certId === q.certId) && (!q.year || f.year === String(q.year)); }).map(function (f) { return { id: f.id, certId: f.certId, year: f.year, cat: f.cat, name: f.name, size: f.size, by: f.by, at: f.at, kind: f.kind }; }).reverse() };
        case 'file.get': var fg = mine(db.files).filter(function (f) { return f.id === q.id; })[0]; if (!fg) return { ok: false, message: '파일이 없습니다.' }; log(cid, email, '내려받기', fg.name); S(); return { ok: true, name: fg.name, mime: fg.mime, b64: fg.b64 };
        case 'file.delete': db.files = db.files.filter(function (f) { return !(f.id === q.id && f.cid === cid); }); log(cid, email, '파일 삭제'); S(); return { ok: true };
        case 'pack.save':
          if ((r = needActive())) return r;
          var b64 = btoa(unescape(encodeURIComponent(q.html)));
          db.files.push({ id: id('F'), cid: cid, certId: q.certId, year: String(q.year), cat: 'pack', name: q.name + '.html', size: q.html.length, by: email, at: now(), kind: '자동 편성', mime: 'text/html', b64: b64 });
          log(cid, email, '자료 편성', q.name, '체험 화면은 HTML로 저장(실서비스는 PDF)'); S(); return { ok: true };
        case 'log.list': return { ok: true, logs: mine(db.logs).slice().reverse() };
        case 'plan.request':
          db.pays.push({ cid: cid, at: CareCalc.iso(new Date()), plan: q.plan, cycle: q.cycle, amount: Math.round(SCHEMA.plans.filter(function (x) { return x.id === q.plan; })[0][q.cycle] * 1.1), row: db.pays.length + 1, st: '신청' });
          log(cid, email, '요금제 신청', q.plan, q.cycle); S(); return { ok: true };
        case 'admin.list':
          return { ok: true, requests: db.pays.filter(function (x) { return x.st === '신청'; }),
            companies: Object.keys(db.cos).map(function (k) { var c2 = db.cos[k]; return { id: c2.id, name: c2.name, bizNo: c2.bizNo, plan: c2.plan, status: c2.status, trialEnd: c2.trialEnd, end: c2.end, joined: c2.joined, owner: '', certs: db.certs.filter(function (x) { return x.cid === k; }).map(function (x) { return x.std; }).join(', ') }; }) };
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
