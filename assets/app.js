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

  /* Q&A 지식센터: 분야 필터 + 검색 (?cat=aeo, ?q=검색어) */
  var qList = $('#qList');
  if (qList) {
    var qCat = 'all', qIn = $('#qSearch');
    var qApply = function () {
      var words = (qIn.value || '').toLowerCase().split(/\s+/).filter(Boolean), n = 0;
      $$('.qcard', qList).forEach(function (c) {
        var t = c.dataset.text.toLowerCase();
        var ok = (qCat === 'all' || c.dataset.cat === qCat) && words.every(function (w) { return t.indexOf(w) > -1; });
        c.hidden = !ok; if (ok) n++;
      });
      $('#qEmpty').hidden = n > 0;
      $('#qCount').textContent = (words.length || qCat !== 'all' ? '검색 결과 ' : '총 ') + n + '개 Q&A';
      $$('#qEmpty a, .q-search-row a').forEach(function (a) {
        var u = new URLSearchParams({ mode: 'q' });
        if (qIn.value.trim()) u.set('q', qIn.value.trim().slice(0, 200));
        if (qCat !== 'all') u.set('cat', qCat);
        a.setAttribute('href', a.getAttribute('href').split('?')[0] + '?' + u.toString());
      });
    };
    $$('#qFilter button').forEach(function (b) {
      b.addEventListener('click', function () {
        qCat = b.dataset.f;
        $$('#qFilter button').forEach(function (x) { x.classList.toggle('on', x === b); });
        qApply();
      });
    });
    qIn.addEventListener('input', qApply);
    var c0 = qs.get('cat'), b0 = c0 && $('#qFilter button[data-f="' + c0 + '"]');
    if (b0) b0.click();
    if (qs.get('q')) { qIn.value = qs.get('q'); qApply(); }
  }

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

  /* 공고·지원사업: D-day 표시, 지난 마감은 '마감' 처리 후 뒤로, 종류·분야·검색 필터 */
  function dday(d) {
    if (!d) return null;
    var t = new Date(); t.setHours(0, 0, 0, 0);
    return Math.round((new Date(d + 'T00:00:00') - t) / 86400000);
  }
  function ddayTxt(n) { return n === 0 ? 'D-DAY' : n > 0 ? 'D-' + n : '마감'; }
  $$('.n-soon li').forEach(function (li) {
    var n = dday(li.dataset.deadline);
    if (n < 0) li.parentNode.removeChild(li); else $('.dday', li).textContent = ddayTxt(n);
  });
  $$('.nmini').forEach(function (c) {
    var n = dday(c.dataset.deadline);
    if (n !== null && n >= 0 && (c.dataset.type === 'program' || n <= 90)) { var el = $('.dday', c); el.textContent = ddayTxt(n); if (n <= 14) el.classList.add('hot'); }
  });
  /* 홈 히어로 롤링 카드: 6초마다 전환, 마우스·포커스 시 멈춤, 클릭하면 아래 섹션으로 부드럽게 이동 */
  var roll = $('#heroRoll');
  if (roll) {
    var slides = $$('.roll-slide', roll), dots = $$('.roll-dot', roll), cur = 0, timer = null;
    var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    var show = function (i) {
      cur = (i + slides.length) % slides.length;
      slides.forEach(function (sl, k) { sl.classList.toggle('is-on', k === cur); sl.setAttribute('aria-hidden', k === cur ? 'false' : 'true'); });
      dots.forEach(function (d, k) { d.classList.toggle('is-on', k === cur); });
    };
    var play = function () { if (!reduce && !timer) timer = setInterval(function () { show(cur + 1); }, 6000); };
    var stop = function () { clearInterval(timer); timer = null; };
    dots.forEach(function (d) { d.addEventListener('click', function () { show(+d.dataset.to); stop(); play(); }); });
    roll.addEventListener('mouseenter', stop); roll.addEventListener('mouseleave', play);
    roll.addEventListener('focusin', stop); roll.addEventListener('focusout', play);
    $$('[data-go]', roll).forEach(function (a) {
      a.addEventListener('click', function (e) {
        var t = document.getElementById(a.dataset.go); if (!t) return;
        e.preventDefault();
        t.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
        history.replaceState(null, '', '#' + a.dataset.go);
      });
    });
    $$('.roll-list li[data-deadline]', roll).forEach(function (li) { var n = dday(li.dataset.deadline); if (n < 0) li.parentNode.removeChild(li); else $('.dday', li).textContent = ddayTxt(n); });
    show(0); play();
  }

  var nList = $('#nList');
  if (nList) {
    $$('#nList .ncard').forEach(function (c) {
      var n = dday(c.dataset.deadline), el = $('.dday', c);
      if (n === null) return;
      if (n < 0 && c.dataset.type === 'program') { c.classList.add('is-closed'); el.textContent = '마감'; nList.appendChild(c); return; }
      if (n >= 0 && (c.dataset.type === 'program' || n <= 90)) { el.textContent = ddayTxt(n); if (n <= 14) el.classList.add('hot'); }
    });
    var nT = qs.get('type') || 'all', nC = qs.get('cat') || 'all', nR = qs.get('region') || 'all', nIn = $('#nSearch');
    var nApply = function () {
      var words = (nIn.value || '').toLowerCase().split(/\s+/).filter(Boolean), shown = 0;
      $$('#nList .ncard').forEach(function (c) {
        var t = c.dataset.text.toLowerCase();
        var ok = (nT === 'all' || c.dataset.type === nT) && (nC === 'all' || c.dataset.cat === nC) && (nR === 'all' || c.dataset.region === nR) &&
          words.every(function (w) { return t.indexOf(w) > -1; });
        c.hidden = !ok; if (ok) shown++;
      });
      $('#nEmpty').hidden = shown > 0;
    };
    var nBind = function (sel, key, set) {
      $$(sel + ' button').forEach(function (b) {
        b.classList.toggle('on', b.dataset[key] === (key === 't' ? nT : key === 'r' ? nR : nC));
        b.addEventListener('click', function () {
          set(b.dataset[key]);
          $$(sel + ' button').forEach(function (x) { x.classList.toggle('on', x === b); });
          nApply();
        });
      });
    };
    nBind('#nType', 't', function (v) { nT = v; });
    nBind('#nCats', 'c', function (v) { nC = v; });
    nBind('#nRegs', 'r', function (v) { nR = v; });
    nIn.addEventListener('input', nApply);
    nApply();
  }

  /* 규제 영향 자가진단 (/diagnosis/): 지역·품목·체크 → 해당 규제 카드·일정. ?m=eu,us&p=steel&f=china 로 결과 공유 */
  var rcForm = $('#rcForm'), rcDataEl = $('#rcData');
  if (rcForm && rcDataEl) {
    var RC = JSON.parse(rcDataEl.textContent), rcNames = {};
    RC.markets.concat(RC.products, RC.flags).forEach(function (x) { rcNames[x.id] = x.name; });
    var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var dot = function (d) { return d.replace(/-/g, '.'); };
    var vals = function (n) { return $$('input[name="' + n + '"]:checked', rcForm).map(function (i) { return i.value; }); };
    var any = function (a, b) { return (a || []).some(function (x) { return b.indexOf(x) > -1; }); };
    var match = function (w, s) {
      if (!w) return false;
      if (w.m && !any(w.m, s.m)) return false;
      var hasP = !!w.p, hasF = !!w.f;
      if (hasP && hasF) return any(w.p, s.p) || any(w.f, s.f);
      if (hasP) return any(w.p, s.p);
      if (hasF) return any(w.f, s.f);
      return true;
    };
    var rcSummary = '';
    var rcRun = function () {
      var s = { m: vals('m'), p: vals('p'), f: vals('f') };
      var ready = s.m.length && (s.p.length || s.f.length);
      $('#rcEmpty').hidden = !!ready; $('#rcOut').hidden = !ready;
      var u = new URLSearchParams();
      ['m', 'p', 'f'].forEach(function (k) { if (s[k].length) u.set(k, s[k].join(',')); });
      history.replaceState(null, '', location.pathname + (u.toString() ? '?' + u.toString() : '') + location.hash);
      if (!ready) return;
      var hit = RC.rules.filter(function (r) { return match(r.when, s); }).map(function (r) {
        var lvl = r.kind === 'reg' ? (r.hi && match(r.hi, s) ? 'hi' : 'mid') : r.kind;
        return { r: r, lvl: lvl };
      });
      var order = { hi: 0, mid: 1, info: 2, opp: 3 };
      hit.sort(function (a, b) { return order[a.lvl] - order[b.lvl]; });
      var regs = hit.filter(function (h) { return h.lvl === 'hi' || h.lvl === 'mid'; });
      var hiN = hit.filter(function (h) { return h.lvl === 'hi'; }).length;
      $('#rcN').textContent = regs.length; $('#rcHi').textContent = hiN;
      var today = new Date(); today.setHours(0, 0, 0, 0);
      var evs = [];
      hit.forEach(function (h) { h.r.dates.forEach(function (d) { evs.push({ d: d.d, t: d.t, n: h.r.name, lvl: h.lvl, past: new Date(d.d + 'T00:00:00') < today }); }); });
      evs.sort(function (a, b) { return a.d < b.d ? -1 : 1; });
      var up = evs.filter(function (e) { return !e.past && (e.lvl === 'hi' || e.lvl === 'mid'); });
      if (!up.length) up = evs.filter(function (e) { return !e.past; });
      if (up[0]) {
        var dd = Math.round((new Date(up[0].d + 'T00:00:00') - today) / 86400000);
        $('#rcNext').textContent = dd === 0 ? 'D-DAY' : 'D-' + dd;
        $('#rcNextT').textContent = dot(up[0].d) + ' ' + up[0].n.replace(/\(.*?\)/g, '') + ' ' + up[0].t;
      } else { $('#rcNext').textContent = '-'; $('#rcNextT').textContent = '예정된 일정 없음(상시 적용)'; }
      $('#rcTime').innerHTML = evs.length ? evs.map(function (e) {
        var dd = Math.round((new Date(e.d + 'T00:00:00') - today) / 86400000);
        return '<li class="' + (e.past ? 'past' : '') + ' lv-' + e.lvl + '"><time datetime="' + e.d + '">' + dot(e.d) + '</time><span class="rc-dd">' + (e.past ? '시행 중' : (dd === 0 ? 'D-DAY' : 'D-' + dd)) + '</span><b>' + esc(e.n) + '</b><em>' + esc(e.t) + '</em></li>';
      }).join('') : '<li class="none">선택한 조건에 정해진 시행일이 있는 규제는 없습니다. 아래 상시 적용 규제를 확인하세요.</li>';
      var lvTxt = { hi: '직접 대상 가능성 높음', mid: '확인 필요', info: '관세 동향 참고', opp: '활용 기회' };
      $('#rcCards').innerHTML = hit.map(function (h) {
        var r = h.r;
        var qn = r.qna.filter(function (q) { return RC.qna[q]; }).map(function (q) { return '<a href="' + RC.root + 'qna/' + q + '/">' + esc(RC.qna[q]) + '</a>'; }).join('');
        var svc = r.svc && RC.svcUrl[r.svc] ? '<a class="rc-svc" href="' + RC.root + RC.svcUrl[r.svc] + '">ST&amp;T ' + esc(r.svc) + ' 서비스 보기</a>' : '';
        var dates = r.dates.map(function (d) { return '<li><time datetime="' + d.d + '">' + dot(d.d) + '</time> ' + esc(d.t) + '</li>'; }).join('');
        return '<article class="rc-card lv-' + h.lvl + '"><div class="rc-card-top"><span class="rc-lv">' + lvTxt[h.lvl] + '</span><span class="rc-reg">' + esc(r.region) + '</span></div>' +
          '<h3>' + esc(r.name) + '</h3><p class="rc-t"><b>대상</b> ' + esc(r.target) + '</p><p class="rc-d">' + esc(r.duty) + '</p>' +
          (dates ? '<ul class="rc-dates">' + dates + '</ul>' : '<p class="rc-always">시행 중(상시 적용)</p>') +
          '<div class="rc-links">' + svc + qn + (r.src ? '<a class="rc-src" href="' + esc(r.src) + '" target="_blank" rel="noopener nofollow">원문 ↗</a>' : '') + '</div></article>';
      }).join('');
      var names = function (a) { return a.map(function (x) { return (rcNames[x] || x).split('(')[0]; }).join(', '); };
      rcSummary = '규제 영향 자가진단: ' + (regs[0] ? regs[0].r.name + (regs.length > 1 ? ' 외 ' + (regs.length - 1) + '건' : '') : '해당 규제 없음') +
        ' | 지역: ' + names(s.m) + ' | 품목: ' + (names(s.p) || '-') + (s.f.length ? ' | 해당: ' + names(s.f) : '') +
        ' | 결과: ' + hit.filter(function (h) { return h.lvl !== 'opp'; }).map(function (h) { return h.r.name + '(' + lvTxt[h.lvl] + ')'; }).join(', ');
      var p = new URLSearchParams();
      var top = regs.filter(function (h) { return h.r.svc; })[0];
      p.set('interest', top ? top.r.svc : '공급망 Trace');
      p.set('diag', rcSummary.slice(0, 1000));
      $('#rcCta').setAttribute('href', $('#rcCta').getAttribute('href').split('?')[0] + '?' + p.toString());
    };
    $$('input', rcForm).forEach(function (i) { i.addEventListener('change', rcRun); });
    ['m', 'p', 'f'].forEach(function (k) {
      (qs.get(k) || '').split(',').forEach(function (v) { var i = v && $('input[name="' + k + '"][value="' + v.replace(/[^\w-]/g, '') + '"]', rcForm); if (i) i.checked = true; });
    });
    rcRun();
    var cp = $('#rcCopy');
    if (cp) cp.addEventListener('click', function () {
      var done = function () { cp.textContent = '링크를 복사했습니다'; setTimeout(function () { cp.textContent = '결과 링크 복사'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, done); else done();
    });
  }

  /* ---------------- 상담 폼 ---------------- */
  var form = $('#inqForm');
  if (!form) return;
  /* ?interest= 값과 같은 관심서비스 항목을 미리 체크 (항목은 site.json services 에서 생성) */
  var INTEREST = { '공급망 Trace': ['공급망 Trace', 'CBAM'] };
  (INTEREST[qs.get('interest')] || [qs.get('interest')]).forEach(function (x) {
    var i = x && $$('#svcPills input').filter(function (el) { return el.value === x; })[0]; if (i) i.checked = true;
  });
  /* 지식센터 질문 모드 (?mode=q): 질문 입력란을 1단계로 올리고 게시 동의(선택)를 받음 */
  var QMODE = qs.get('mode') === 'q';
  var QCAT = { aeo: 'AEO 공인', iso: 'ISO', esg: 'ESG', trace: '공급망 Trace', cbam: 'CBAM', global: '해외인증' };
  if (QMODE) {
    var h1 = $('.sub-hero h1'), lead = $('.sub-hero .lead');
    if (h1) h1.textContent = '지식센터 질문하기';
    if (lead) lead.textContent = '궁금한 점을 남겨 주시면 담당 컨설턴트가 영업일 1일 이내에 직접 답변드립니다. 회사명은 공개되지 않습니다.';
    document.title = '지식센터 질문하기 | ST&T';
    var msgFld = $('#f-msg').closest('.fld'), pillsFld = $('#svcPills').closest('.fld');
    pillsFld.parentNode.insertBefore(msgFld, pillsFld);
    $('label[for="f-msg"]').innerHTML = '질문 내용 <i>*</i>';
    $('#f-msg').rows = 6;
    $('#f-msg').placeholder = '상황과 궁금한 점을 구체적으로 적어 주세요. 예) AEO 공인 유효기간이 내년 8월에 끝나는데, 갱신심사 준비를 언제부터 어떻게 해야 하나요?';
    if (qs.get('q')) $('#f-msg').value = qs.get('q').slice(0, 500) + ' ';
    var pub = document.createElement('label');
    pub.className = 'q-publish';
    pub.innerHTML = '<input type="checkbox" id="f-publish"> <span>답변을 회사명과 개인정보를 뺀 형태로 지식센터에 게시해도 좋습니다. (선택)</span>';
    msgFld.parentNode.insertBefore(pub, msgFld.nextSibling);
    var qc = QCAT[qs.get('cat')];
    if (qc && !qs.get('interest')) { var qi = $$('#svcPills input').filter(function (el) { return el.value === qc; })[0]; if (qi) qi.checked = true; }
  }
  var refId = qs.get('ref');
  if (refId && !QMODE && !$('#f-msg').value) {
    $('#f-msg').value = refId === 'notices' ? '[공고·지원사업] 우리 회사가 신청할 만한 지원사업을 알고 싶습니다. ' : '[공고·지원사업 문의: ' + refId.slice(0, 60) + '] ';
  }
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
    if (QMODE && $('#f-msg').value.trim().length < 5) return err('질문 내용을 입력해 주세요.', $('#f-msg'));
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
    if (QMODE) fd.message = '[지식센터 질문]' + ($('#f-publish').checked ? '[게시 동의]' : '[게시 미동의]') + ' ' + fd.message;
    fd.agree = true; fd.diagnosis = diagIn;
    fd.source = (document.referrer || '').slice(0, 300) + (qs.get('interest') ? ' | ' + qs.get('interest') : '') + (QMODE ? ' | 지식센터 질문' : '');

    var btn = $('#submitBtn');
    btn.disabled = true; btn.textContent = '접수 중...';
    function done(res) {
      btn.disabled = false; btn.textContent = '무료 상담 신청하기';
      if (!res || !res.ok) return err((res && res.message) || ('접수 중 문제가 발생했습니다. 잠시 후 다시 시도하시거나 카카오톡 채널로 문의해 주세요.'));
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
