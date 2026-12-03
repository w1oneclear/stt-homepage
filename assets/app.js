/* ST&T 사이트 동작: 모바일 메뉴, 자가진단, 성공사례 필터, 상담신청 폼(Apps Script 전송) */
(function () {
  'use strict';
  var CFG = window.STT || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var qs = new URLSearchParams(location.search);

  /* 모바일 메뉴 */
  var menuBtn = $('#menuBtn'), gnb = $('#gnb');
  if (menuBtn && gnb) {
    menuBtn.addEventListener('click', function () {
      var o = gnb.classList.toggle('open');
      menuBtn.setAttribute('aria-expanded', o ? 'true' : 'false');
    });
  }

  /* 성공사례 필터 */
  $$('#caseFilter button').forEach(function (b) {
    b.addEventListener('click', function () {
      $$('#caseFilter button').forEach(function (x) { x.classList.toggle('on', x === b); });
      $$('#caseList .case').forEach(function (c) { c.hidden = !(b.dataset.f === 'all' || c.dataset.cat === b.dataset.f); });
    });
  });

  /* 자가진단 */
  var diagType = 'aeo', diagSummary = '', diagBtn = $('[data-diag].on');
  $$('[data-diag]').forEach(function (b) {
    b.addEventListener('click', function () {
      diagType = b.dataset.diag; diagBtn = b;
      $$('[data-diag]').forEach(function (x) { x.classList.toggle('on', x === b); x.setAttribute('aria-selected', x === b); });
      $$('[data-diag-panel]').forEach(function (p) { p.hidden = p.dataset.diagPanel !== diagType; });
      updateDiag();
    });
  });
  $$('.diag input').forEach(function (i) { i.addEventListener('change', updateDiag); });
  function updateDiag() {
    var panel = $('[data-diag-panel="' + diagType + '"]');
    if (!panel) return;
    var all = $$('input', panel), n = all.filter(function (i) { return i.checked; }).length, total = all.length;
    var name = (diagBtn && diagBtn.dataset.name) || 'AEO', t, d;
    $('#diagBar').style.width = (n / total * 100) + '%';
    if (n === 0) { t = '항목을 체크하면 결과가 표시됩니다.'; d = '체크 결과는 법적 판정이 아닌 참고용입니다. 정확한 판단은 상담에서 서류를 바탕으로 진행합니다.'; }
    else if (n >= total - 2) { t = name + ' 준비도 ' + n + '/' + total + ' · 바로 준비를 시작할 수 있는 단계'; d = '기본 요건이 잘 갖춰져 있습니다. 일정과 서류를 정리하면 비교적 빠르게 진행할 수 있습니다.'; }
    else if (n >= Math.ceil(total / 2)) { t = name + ' 준비도 ' + n + '/' + total + ' · 일부 보완 후 진행 가능'; d = '체크되지 않은 항목이 우선 보완 과제입니다. 보완 순서와 예상 기간을 상담에서 안내드립니다.'; }
    else { t = name + ' 준비도 ' + n + '/' + total + ' · 기초 체계부터 설계가 필요한 단계'; d = '지금 시작하면 체계를 한 번에 잡을 수 있습니다. 회사 단계에 맞는 첫 인증부터 제안드립니다.'; }
    $('#diagTitle').textContent = t;
    $('#diagDesc').textContent = d;
    var miss = all.filter(function (i) { return !i.checked; }).map(function (i) { return i.parentNode.textContent.trim(); });
    diagSummary = n ? (name + ' 자가진단 ' + n + '/' + total + (miss.length ? ' | 미충족: ' + miss.join(' / ') : '')) : '';
    var cta = $('#diagCta');
    if (cta) {
      var base = cta.getAttribute('href').split('?')[0];
      var p = new URLSearchParams();
      p.set('interest', (diagBtn && diagBtn.dataset.interest) || 'AEO 공인');
      if (diagSummary) p.set('diag', diagSummary);
      cta.setAttribute('href', base + '?' + p.toString());
    }
  }

  /* ---------------- 상담 폼 ---------------- */
  var form = $('#inqForm');
  if (!form) return;
  /* ?interest= 값과 같은 관심서비스 항목을 미리 체크 (항목은 site.json services 에서 생성) */
  var INTEREST = { '공급망 Trace': ['공급망 Trace', 'CBAM'] };
  (INTEREST[qs.get('interest')] || [qs.get('interest')]).forEach(function (x) {
    var i = x && $$('#svcPills input').filter(function (el) { return el.value === x; })[0]; if (i) i.checked = true;
  });
  var diagIn = (qs.get('diag') || '').slice(0, 1000);
  if (diagIn) { var box = $('#diagAttach'); box.hidden = false; box.textContent = '첨부된 자가진단 결과: ' + diagIn.split(' | ')[0]; }
  if (!CFG.endpoint) {
    var note = document.createElement('p');
    note.className = 'form-note';
    note.textContent = '미리보기 모드: 접수 서버가 연결되지 않아 신청 내용이 저장되지 않습니다.';
    form.insertBefore(note, form.firstChild);
  }

  function vals(name) { return $$('input[name="' + name + '"]:checked', form).map(function (i) { return i.value; }); }
  function bizOk(no) {
    var d = String(no).replace(/\D/g, ''); if (d.length !== 10) return false;
    var w = [1, 3, 7, 1, 3, 7, 1, 3, 5], s = 0;
    for (var i = 0; i < 9; i++) s += +d[i] * w[i];
    s += Math.floor(+d[8] * 5 / 10);
    return (10 - s % 10) % 10 === +d[9];
  }
  function err(msg, el) {
    $('#formErr').textContent = msg || '';
    if (el) { el.classList.add('bad'); el.focus(); }
    return !msg;
  }
  function checkStep1() {
    $$('.bad', form).forEach(function (x) { x.classList.remove('bad'); });
    var c = $('#f-company'), n = $('#f-name'), p = $('#f-phone'), m = $('#f-email');
    if (!c.value.trim()) return err('회사명을 입력해 주세요.', c);
    if (!n.value.trim()) return err('담당자명을 입력해 주세요.', n);
    if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(p.value.replace(/\s/g, ''))) return err('연락처를 정확히 입력해 주세요. 예) 010-1234-5678', p);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(m.value.trim())) return err('이메일 형식을 확인해 주세요.', m);
    if (!vals('services').length) return err('관심서비스를 하나 이상 선택해 주세요.');
    return err('');
  }
  function goStep(n) {
    $('#step1').hidden = n !== 1; $('#step2').hidden = n !== 2;
    $('#ind1').classList.toggle('on', n === 1); $('#ind2').classList.toggle('on', n === 2);
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }
  $('#toStep2').addEventListener('click', function () { if (checkStep1()) goStep(2); });
  $('#toStep1').addEventListener('click', function () { goStep(1); });

  $('#f-phone').addEventListener('input', function (e) {
    var d = e.target.value.replace(/\D/g, '').slice(0, 11);
    var a = d.indexOf('02') === 0 ? 2 : 3, rest = d.length - a;
    var mid = rest <= 7 ? 3 : 4; // 02-542-5444, 031-123-4567 / 02-1234-5678, 010-1234-5678
    e.target.value = [d.slice(0, a), d.slice(a, a + mid), d.slice(a + mid)].filter(Boolean).join('-');
  });
  $('#f-bizno').addEventListener('input', function (e) {
    var d = e.target.value.replace(/\D/g, '').slice(0, 10);
    e.target.value = d.replace(/^(\d{3})(\d{0,2})(\d{0,5}).*/, function (_, a, b, c) { return [a, b, c].filter(Boolean).join('-'); });
  });

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!checkStep1()) { goStep(1); return; }
    var biz = $('#f-bizno');
    if (biz.value && !bizOk(biz.value)) { goStep(2); return err('사업자등록번호를 확인해 주세요.', biz); }
    if (!$('#f-agree').checked) return err('개인정보 수집·이용에 동의해 주세요.');

    var fd = {};
    ['company', 'name', 'position', 'phone', 'email', 'bizNo', 'industry', 'employees', 'revenue', 'trade', 'timeline', 'contactTime', 'message', 'website']
      .forEach(function (k) { var el = form.elements[k]; fd[k] = el ? String(el.value || '').trim() : ''; });
    fd.services = vals('services'); fd.certs = vals('certs');
    fd.agree = true; fd.diagnosis = diagIn;
    fd.source = (document.referrer || '').slice(0, 300) + (qs.get('interest') ? ' | ' + qs.get('interest') : '');

    var btn = $('#submitBtn');
    btn.disabled = true; btn.textContent = '접수 중...';
    function done(res) {
      btn.disabled = false; btn.textContent = '무료 상담 신청하기';
      if (!res || !res.ok) return err((res && res.message) || ('접수 중 문제가 발생했습니다. 전화(' + (CFG.tel || '') + ')로 연락 주세요.'));
      form.hidden = true; $('#doneBox').hidden = false; $('#ticketNo').textContent = res.ticket;
      window.scrollTo(0, 0);
      if (typeof window.gtag === 'function') window.gtag('event', 'generate_lead');
    }
    if (!CFG.endpoint) { setTimeout(function () { done({ ok: true, ticket: 'STT-PREVIEW-001' }); }, 400); return; }
    fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(fd) })
      .then(function (r) { return r.json(); })
      .then(done)
      .catch(function () { done({ ok: false }); });
  });
})();

// 진단용: 주소 뒤에 ?dbg 를 붙이면 브라우저·다크모드 인식 상태를 화면 하단에 표시
(function () {
  if (location.search.indexOf('dbg') < 0) return;
  var d = document.createElement('div');
  d.style.cssText = 'position:fixed;left:8px;right:8px;top:80px;z-index:999;background:#fff;color:#000;border:2px solid red;padding:10px;font:13px/1.5 monospace;word-break:break-all';
  d.textContent = 'dark=' + matchMedia('(prefers-color-scheme: dark)').matches +
    ' | sb-dark=' + document.documentElement.classList.contains('sb-dark') +
    ' | css=' + (document.querySelector('link[rel=stylesheet][href*=style]') || {}).href.split('v=')[1] +
    ' | ' + navigator.userAgent;
  document.body.appendChild(d);
})();
