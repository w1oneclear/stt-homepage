/* ST&T 사이트 동작: 모바일 메뉴, 자가진단, 성공사례 필터, 상담신청 폼(Apps Script 전송) */
(function () {
  'use strict';
  var CFG = window.STT || {};
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var qs = new URLSearchParams(location.search);

  /* 광고 유입 기록: 첫 방문 페이지의 utm_*·네이버 광고 클릭(NaPm)을 이 탭에 저장해 상담·리포트 신청서 source 에 함께 남김 */
  var SRC_KEY = 'stt_src';
  try {
    if (!sessionStorage.getItem(SRC_KEY)) {
      var sp = [];
      ['utm_source', 'utm_medium', 'utm_campaign', 'utm_term', 'utm_content'].forEach(function (k) { if (qs.get(k)) sp.push(k.slice(4) + '=' + qs.get(k).slice(0, 60)); });
      if (qs.get('NaPm') || qs.get('n_media')) sp.push('naver_ad');
      if (sp.length) sessionStorage.setItem(SRC_KEY, '[광고] ' + sp.join(' ') + ' @' + location.pathname);
    }
  } catch (e) { /* 저장 불가 시 기록 생략 */ }
  var adSrc = function () { try { return sessionStorage.getItem(SRC_KEY) || ''; } catch (e) { return ''; } };
  /* 네이버 프리미엄 로그분석 전환 (site.json naver_wa 가 있을 때만): lead=상담신청, sign_up=리포트·자료 신청, subscribe=브리핑 구독 */
  var naverConv = function (type) {
    try {
      if (!CFG.nwa || !window.wcs) return;
      window.wcs_add = window.wcs_add || {}; window.wcs_add.wa = CFG.nwa;
      window.wcs.trans({ type: type });
    } catch (e) { /* 측정 실패는 무시 */ }
  };

  /* GA4 이벤트 (site.json ga4_id 가 있을 때만 gtag 존재). 개인정보(이름·연락처·이메일)는 보내지 않음 */
  var ga = function (ev, p) { try { if (typeof window.gtag === 'function') window.gtag('event', ev, p || {}); } catch (e) { /* 무시 */ } };
  /* 카카오톡 문의 클릭 (하단 바·본문·푸터 어디서든) */
  document.addEventListener('click', function (e) {
    var a = e.target && e.target.closest ? e.target.closest('a[href*="pf.kakao.com"]') : null;
    if (a) ga('kakao_click', { link_url: a.href, page_type: CFG.page || '' });
  }, true);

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
  var diagBtn = $('[data-diag].on'), diagType = (diagBtn && diagBtn.dataset.diag) || 'iso', diagSummary = '';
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

  /* 홈 인증 스토어: 상황별 아이콘·검색으로 상품 카드 거르기, 직원 수별 예상가, 견적함(localStorage) 담기 → 마이페이지 견적 요청 */
  var shopGrid = $('#shopGrid');
  if (shopGrid) {
    var cards = $$('.pc', shopGrid), cats = $$('.sc[data-cat]'), q = $('#shopQ'), curCat = 'all';
    var catName = {}; cats.forEach(function (b) { catName[b.dataset.cat] = $('span', b).textContent; });
    var norm = function (s) { return (s || '').toLowerCase().replace(/[\s·\/\-]/g, ''); };
    var apply = function () {
      var words = (q.value || '').toLowerCase().split(/[\s,]+/).filter(function (w) { return w.length > 0; }), n = 0;
      var need = Math.max(1, Math.ceil(words.length / 2));
      cards.forEach(function (c) {
        var k = norm(c.dataset.k);
        var okC = curCat === 'all' || (' ' + c.dataset.cat + ' ').indexOf(' ' + curCat + ' ') >= 0;
        var okA = curArea === 'all' || ('|' + c.dataset.svc + '|').indexOf('|' + curArea + '|') >= 0;
        var okQ = !words.length || words.filter(function (w) { return k.indexOf(norm(w)) >= 0; }).length >= need;
        c.hidden = !(okC && okQ && okA); if (!c.hidden) n++;
      });
      $('#shopTitle').textContent = words.length ? '"' + q.value.trim() + '" 검색 결과' : (curCat !== 'all' ? catName[curCat] : (curArea !== 'all' ? areaName + ' 서비스' : '전체 서비스'));
      $('#shopCnt').textContent = n + '개';
      $('#shopEmpty').hidden = n > 0;
      var ask = $('#shopAsk');
      if (ask) ask.href = ask.getAttribute('href').split('?')[0] + '?mode=q' + (q.value.trim() ? '&q=' + encodeURIComponent(q.value.trim()) : '');
    };
    var areas = $$('.sa'), curArea = 'all', areaName = '';
    var setArea = function (b) {
      curArea = b ? b.dataset.area : 'all'; areaName = b ? b.firstChild.textContent : '';
      areas.forEach(function (x) { var on = x.dataset.area === curArea; x.classList.toggle('is-on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    };
    areas.forEach(function (b) {
      b.addEventListener('click', function () {
        q.value = ''; $$('.kw').forEach(function (k) { k.classList.remove('is-on'); });
        setCat('all'); setArea(b); apply(); ga('select_content', { content_type: 'shop_area', item_id: b.dataset.area });
      });
    });
    var setCat = function (id) {
      curCat = id;
      cats.forEach(function (b) { var on = b.dataset.cat === id; b.classList.toggle('is-on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    };
    var toList = function () { var sb = $('.shop-bar'); if (sb) sb.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
    cats.forEach(function (b) {
      b.addEventListener('click', function () {
        q.value = ''; $$('.kw').forEach(function (k) { k.classList.remove('is-on'); });
        setArea(null); setCat(b.dataset.cat); apply(); ga('select_content', { content_type: 'shop_category', item_id: b.dataset.cat });
        var sb = $('.shop-bar'); if (sb && sb.getBoundingClientRect().top > innerHeight * 0.7) toList();
      });
    });
    q.addEventListener('input', function () { setCat('all'); setArea(null); apply(); });
    q.form.addEventListener('submit', function (e) { e.preventDefault(); apply(); toList(); if (q.value.trim()) ga('search', { search_term: q.value.trim() }); q.blur(); });
    $$('.kw').forEach(function (k) {
      k.addEventListener('click', function () {
        $$('.kw').forEach(function (x) { x.classList.toggle('is-on', x === k); });
        q.value = k.dataset.q; setCat('all'); setArea(null); apply(); toList(); ga('search', { search_term: k.dataset.q });
      });
    });
    apply();

    var r50 = function (v) { return Math.round(v / 50) * 50; };

    /* 견적함 */
    var CART_KEY = 'stt_cart', cart = [];
    try { cart = JSON.parse(localStorage.getItem(CART_KEY) || '[]').filter(function (x) { return x && x.id; }); } catch (e) { cart = []; }
    var cbar = $('#cartBar'), cpop = $('#cartPop'), cgo = $('#cartGo'), cguest = $('#cartGuest'), gbase = cguest.getAttribute('href').split('?')[0];
    var save = function () { try { localStorage.setItem(CART_KEY, JSON.stringify(cart)); } catch (e) { /* 무시 */ } };
    var has = function (id) { return cart.some(function (x) { return x.id === id; }); };
    var drop = function (id) { cart = cart.filter(function (y) { return y.id !== id; }); };
    var add = function (c) { if (!has(c.dataset.id)) { cart.push({ id: c.dataset.id, name: c.dataset.name, svc: c.dataset.svc, hub: c.dataset.hub, price: ($('.pp-v', c) || {}).textContent || '' }); ga('add_to_cart', { items: [{ item_id: c.dataset.id, item_name: c.dataset.name }] }); } };
    var paint = function () {
      cards.forEach(function (c) {
        var on = has(c.dataset.id), b = $('.pc-add', c);
        c.classList.toggle('in-cart', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); b.textContent = on ? '담김 ✓' : '견적함 담기';
      });
      cbar.hidden = !cart.length; document.body.classList.toggle('has-cart', !!cart.length);
      $('#cartN').textContent = cart.length;
      $('#cartNames').textContent = cart.map(function (x) { return x.name; }).join(', ');
      cguest.href = gbase + '?type=cart&items=' + cart.map(function (x) { return x.id; }).join(',');
      cpop.innerHTML = '';
      cart.forEach(function (x) {
        var li = document.createElement('li'), s = document.createElement('span'), out = document.createElement('button');
        s.textContent = x.name; out.type = 'button'; out.textContent = '빼기';
        out.addEventListener('click', function () { drop(x.id); save(); paint(); });
        li.appendChild(s); li.appendChild(out); cpop.appendChild(li);
      });
      if (!cart.length) { cpop.hidden = true; $('#cartToggle').setAttribute('aria-expanded', 'false'); }
    };
    cards.forEach(function (c) {
      $('.pc-add', c).addEventListener('click', function () { if (has(c.dataset.id)) drop(c.dataset.id); else add(c); save(); paint(); });
      $('.pc-now', c).addEventListener('click', function () { estOpen([c]); });
    });

    /* 예상견적: 회사명·담당자·연락처를 남기면 직원 수·사업장 수 기준 금액을 화면·메일로 (상담 시트 기록) */
    var EST_KEY = 'stt_est_lead', em = $('#estModal'), eLast = null, eCards = [];
    var byId = function (id) { return cards.filter(function (c) { return c.dataset.id === id; })[0]; };
    var won = function (v) { return v >= 10000 ? (v / 10000).toFixed(1).replace(/\.0$/, '') + '억' : v.toLocaleString('ko-KR') + '만'; };
    var siteF = function (n) { return [1, 1, 1.2, 1.35, 1.5][Math.min(+n || 1, 4)]; };
    var calc = function (c, f, sf) {
      var one = function (p, sc) { return r50(p * (sc ? f : 1) * (sc ? sf : 1)); };
      if (c.dataset.parts) {
        var sum = c.dataset.parts.split('|').reduce(function (t, x) { var a = x.split(':'); return t + one(+a[0], a[1] === '1'); }, 0);
        return r50(sum * (1 - (+c.dataset.disc || 0)));
      }
      return one(+c.dataset.p, c.dataset.sc === '1');
    };
    var period = function (c) { var m = $('.pc-meta span', c); return m ? m.textContent.replace(/^기간\s*/, '') : ''; };
    var estOpen = function (list) {
      eCards = list.filter(Boolean); if (!eCards.length) return;
      eLast = document.activeElement;
      $('#estItems').innerHTML = eCards.map(function (c) { return '<li>' + hesc(c.dataset.name) + '</li>'; }).join('');
      var L = {}; try { L = JSON.parse(localStorage.getItem(EST_KEY) || '{}') || {}; } catch (e) { L = {}; }
      ['company', 'name', 'phone', 'email'].forEach(function (k) { var el = $('#e-' + k); if (L[k] && !el.value) el.value = L[k]; });
      if (L.size) { var o = $$('#e-size option').filter(function (x) { return x.textContent === L.size; })[0]; if (o) o.selected = true; }
      if (L.sites) $('#e-sites').value = L.sites;
      $('#estFormWrap').hidden = false; $('#estResult').hidden = true; $('#estErr').textContent = '';
      em.hidden = false; document.body.classList.add('est-on');
      setTimeout(function () { ($('#e-company').value ? $('#estSubmit') : $('#e-company')).focus(); }, 30);
      ga('begin_checkout', { items: eCards.map(function (c) { return { item_id: c.dataset.id, item_name: c.dataset.name }; }) });
    };
    var estClose = function () { em.hidden = true; document.body.classList.remove('est-on'); if (eLast && eLast.focus) eLast.focus(); };
    $('#estClose').addEventListener('click', estClose);
    em.addEventListener('click', function (e) { if (e.target === em) estClose(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && !em.hidden) estClose(); });
    $('#estOpenAll').addEventListener('click', function () { estOpen(cart.length ? cart.map(function (x) { return byId(x.id); }) : cards.filter(function (c) { return !c.hidden && !c.classList.contains('pc-pkg'); }).slice(0, 1)); });
    $('#cartEst').addEventListener('click', function () { estOpen(cart.map(function (x) { return byId(x.id); })); });
    $('#e-phone').addEventListener('input', function (e) {
      var d = e.target.value.replace(/\D/g, '').slice(0, 11), a = d.indexOf('02') === 0 ? 2 : 3, mid = d.length - a <= 7 ? 3 : 4;
      e.target.value = [d.slice(0, a), d.slice(a, a + mid), d.slice(a + mid)].filter(Boolean).join('-');
    });
    $('#estForm').addEventListener('submit', function (e) {
      e.preventDefault();
      var v = function (k) { return ($('#e-' + k).value || '').trim(); }, er = $('#estErr');
      if (!v('company') || !v('name')) return (er.textContent = '회사명과 담당자명을 입력해 주세요.');
      if (!/^0\d{1,2}-?\d{3,4}-?\d{4}$/.test(v('phone'))) return (er.textContent = '연락처를 확인해 주세요.');
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v('email'))) return (er.textContent = '이메일을 확인해 주세요.');
      if (!$('#e-agree').checked) return (er.textContent = '개인정보 수집·이용에 동의해 주세요.');
      er.textContent = '';
      var so = $('#e-size').selectedOptions[0], f = +so.value, sizeL = so.textContent, sites = v('sites'), sf = siteF(sites);
      var rows = eCards.map(function (c) { var lo = calc(c, f, sf); return { c: c, lo: lo, hi: r50(lo * 1.2), per: period(c) }; });
      var tlo = rows.reduce(function (t, r) { return t + r.lo; }, 0), thi = rows.reduce(function (t, r) { return t + r.hi; }, 0);
      var cond = '직원 ' + sizeL + ' · 사업장 ' + $('#e-sites').selectedOptions[0].textContent;
      var lines = rows.map(function (r) { return '- ' + r.c.dataset.name + ': ' + won(r.lo) + '~' + won(r.hi) + '원 (기간 ' + r.per + ')'; });
      var msg = '[예상견적] ' + eCards.map(function (c) { return c.dataset.name; }).join(', ') + '\n조건: ' + cond + '\n' + lines.join('\n') +
        '\n합계: ' + won(tlo) + '~' + won(thi) + '원 (VAT 별도, 인증기관 심사비·시험비 별도)';
      var svcs = []; eCards.forEach(function (c) { c.dataset.svc.split('|').forEach(function (x) { if (x && svcs.indexOf(x) < 0) svcs.push(x); }); });
      var btn = $('#estSubmit'); btn.disabled = true; btn.textContent = '계산 중...';
      try { localStorage.setItem(EST_KEY, JSON.stringify({ company: v('company'), name: v('name'), phone: v('phone'), email: v('email'), size: sizeL, sites: sites })); localStorage.setItem('stt_size', sizeL); } catch (x) { /* 무시 */ }
      postJSON({ company: v('company'), name: v('name'), phone: v('phone'), email: v('email'), services: svcs, message: msg.slice(0, 3000),
        employees: sizeL, agree: true, website: v('hp'), source: (document.referrer || '').slice(0, 300) + ' | 예상견적' }, function (r) {
        btn.disabled = false; btn.textContent = '예상견적 보기';
        ga('generate_lead', { value: tlo * 10000, currency: 'KRW', items: eCards.map(function (c) { return { item_id: c.dataset.id, item_name: c.dataset.name }; }) });
        var ok = r && r.ok;
        $('#estResult').innerHTML = '<p class="kicker">' + hesc(v('company')) + ' 예상견적</p><h2>약 ' + won(tlo) + '~' + won(thi) + '원 <small>VAT 별도</small></h2>' +
          '<p class="est-cond">' + hesc(cond) + ' 기준 · 준비~인증 취득까지 ST&amp;T 컨설팅비</p>' +
          '<table class="est-tb"><thead><tr><th>서비스</th><th>예상 금액</th><th>기간</th></tr></thead><tbody>' +
          rows.map(function (r) { return '<tr><td>' + hesc(r.c.dataset.name) + '</td><td>' + won(r.lo) + '~' + won(r.hi) + '원</td><td>' + hesc(r.per) + '</td></tr>'; }).join('') + '</tbody></table>' +
          '<p class="est-note">인증기관 심사비·시험비는 별도이며, 문서 수준·인증 범위에 따라 달라질 수 있습니다. ' +
          (ok ? hesc(v('email')) + '로도 보내 드렸고, 담당 컨설턴트가 확인 연락을 드립니다.' : '메일 발송이 늦어질 수 있어 이 화면을 저장해 두세요.') + '</p>' +
          '<div class="est-acts"><a class="btn btn-y" href="' + cgo.getAttribute('href') + '">기업 회원으로 정식 견적 받기 (영업일 1일)</a><button type="button" class="btn btn-ghost" id="estBack">조건 바꿔 다시 계산</button></div>';
        $('#estFormWrap').hidden = true; $('#estResult').hidden = false;
        $('#estBack').addEventListener('click', function () { $('#estFormWrap').hidden = false; $('#estResult').hidden = true; });
        eCards.forEach(function (c) { add(c); }); save(); paint();
      });
    });
    $('#cartToggle').addEventListener('click', function () { var o = cpop.hidden; cpop.hidden = !o; this.setAttribute('aria-expanded', o ? 'true' : 'false'); });
    paint();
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

  /* ---------------- 맞춤 리포트 부분 잠금 ----------------
     도구 결과 화면은 누구나 공개. 더 자세한 리포트만 이메일·회사명(동의) 입력 후 열림.
     한 번 입력하면 이 브라우저에서는 다른 도구 리포트도 바로 열림(회원가입·로그인 없음). */
  var LEAD_KEY = 'stt_lead';
  var leadGet = function () { try { return JSON.parse(localStorage.getItem(LEAD_KEY) || 'null'); } catch (e) { return null; } };
  var leadSet = function (v) { try { localStorage.setItem(LEAD_KEY, JSON.stringify(v)); } catch (e) { /* 저장 불가 시 이번 화면에서만 열림 */ } };
  var hesc = function (s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var today0 = function () { var t = new Date(); t.setHours(0, 0, 0, 0); return t; };
  var ymd = function (d) { return d.getFullYear() + '.' + ('0' + (d.getMonth() + 1)).slice(-2) + '.' + ('0' + d.getDate()).slice(-2); };
  var postJSON = function (body, fin) {
    if (!CFG.endpoint) { setTimeout(function () { fin({ ok: true }); }, 300); return; }
    fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(fin, function () { fin(null); });
  };
  var REPORT_CSS = '*{box-sizing:border-box}body{font-family:Pretendard,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;color:#141421;margin:0;padding:28px 32px;font-size:13px;line-height:1.6;word-break:keep-all}' +
    'h2{font-size:22px;margin:4px 0 6px}h3{font-size:16px;margin:26px 0 10px;padding-bottom:6px;border-bottom:2px solid #141421;break-after:avoid}h4{font-size:14px;margin:0 0 4px}' +
    'table{width:100%;border-collapse:collapse;font-size:12px}th,td{border:1px solid #d9dbe3;padding:6px 8px;text-align:left;vertical-align:top}thead th{background:#141421;color:#fff}' +
    'tr,li,.rep-reg,.rep-q{break-inside:avoid}.rep-k{font-size:12px;font-weight:800;color:#2F568E;margin:0}.rep-meta{color:#4A4B5C;font-size:12px;margin:0}' +
    '.rep-acts,.rep-next a.btn{display:none}.rep-head{border-bottom:4px solid #FFD710;padding-bottom:12px}.rep-check{list-style:none;padding:0;margin:6px 0}.rep-check li::before{content:"\\2610  ";font-size:14px}' +
    '.rep-reg,.rep-q{border:1px solid #d9dbe3;border-radius:8px;padding:10px 12px;margin-bottom:8px}.rep-lv{font-size:11px;font-weight:800;background:#E7EEF8;color:#2F568E;border-radius:4px;padding:1px 6px;margin-left:6px}.rep-lv.hi{background:#FDECE4;color:#B23A0B}' +
    '.rep-q ul{margin:4px 0 0;padding-left:16px}.rep-q em{font-style:normal;font-weight:700;color:#2F568E}.rep-note,.rep-disc,.rep-src{font-size:11px;color:#7A7C8C}.rep-bar{display:none}.rep-next{background:#F5F6F9;border-radius:8px;padding:12px;margin-top:20px}a{color:#2F568E}' +
    '@page{size:A4;margin:12mm}';
  var printReport = function (el) {
    var w = window.open('', '_blank');
    if (!w) { window.print(); return; }
    w.document.write('<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>' + hesc(document.title.split('|')[0]) + ' 리포트 | ST&amp;T</title><style>' + REPORT_CSS + '</style></head><body>' + el.innerHTML +
      '<p class="rep-disc">ST&amp;T 주식회사 · stnt.co.kr · ' + hesc(CFG.tel || '') + '</p></body></html>');
    w.document.close();
    setTimeout(function () { w.focus(); w.print(); }, 400);
  };
  /* k: 'rc' | 'calc', kind: 'diagnosis' | 'calculator', ctx(): { summary, html(lead) } */
  var makeGate = function (k, kind, ctx) {
    var lock = $('#' + k + 'Lock'), rep = $('#' + k + 'Report');
    if (!lock || !rep) return function () {};
    var form = $('#' + k + 'LockForm'), done = $('#' + k + 'LDone'), msg = $('#' + k + 'LMsg');
    var open = !!leadGet() || qs.get('rep') === '1';
    var link = function () { var u = new URLSearchParams(location.search); u.set('rep', '1'); return location.origin + location.pathname + '?' + u.toString(); };
    var send = function (lead, mkt, el, fin) {
      postJSON({ action: 'report', kind: kind, email: lead.email, company: lead.company, agree: true, marketing: !!mkt,
        website: el ? el.value : '', source: location.pathname + (adSrc() ? ' | ' + adSrc() : ''), summary: ctx().summary.slice(0, 1000), link: link() }, fin);
    };
    var paint = function () {
      form.hidden = open; done.hidden = !open; rep.hidden = !open;
      var lead = leadGet();
      $('#' + k + 'LMail').hidden = !lead;
      if (open) {
        rep.innerHTML = ctx().html(lead || {});
        var pb = $('[data-print]', rep); if (pb) pb.addEventListener('click', function () { printReport(rep); });
      }
    };
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      var em = $('#' + k + 'LEmail').value.trim(), co = $('#' + k + 'LCompany').value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.textContent = '이메일 주소를 확인해 주세요.'; return; }
      if (!co) { msg.textContent = '회사명을 입력해 주세요.'; return; }
      if (!$('#' + k + 'LAgree').checked) { msg.textContent = '개인정보 수집·이용에 동의해 주세요.'; return; }
      var btn = $('#' + k + 'LBtn'); btn.disabled = true; msg.textContent = '리포트를 준비하고 있습니다…';
      var lead = { email: em, company: co };
      send(lead, $('#' + k + 'LMkt').checked, $('#' + k + 'LHp'), function (r) {
        btn.disabled = false;
        if (!r || !r.ok) { msg.textContent = (r && r.message) || '잠시 후 다시 시도해 주세요.'; return; }
        leadSet(lead); open = true; msg.textContent = '';
        paint();
        $('#' + k + 'LMsg2').textContent = '같은 리포트 링크를 ' + em + '로 보내 드렸습니다.';
        rep.scrollIntoView({ behavior: 'smooth', block: 'start' });
        ga('sign_up', { method: 'report_' + kind });
        naverConv('sign_up');
      });
    });
    $('#' + k + 'LMail').addEventListener('click', function () {
      var lead = leadGet(), m2 = $('#' + k + 'LMsg2'); if (!lead) return;
      m2.textContent = '보내는 중입니다…';
      send(lead, false, null, function (r) { m2.textContent = r && r.ok ? lead.email + '로 이 조건의 리포트 링크를 보내 드렸습니다.' : ((r && r.message) || '잠시 후 다시 시도해 주세요.'); });
    });
    return paint;
  };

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
    /* 맞춤 규제 대응 리포트 (이메일·회사명 입력 후 공개) */
    var rcLast = null;
    var addMonths = function (d, n) { var x = new Date(d.getTime()); x.setMonth(x.getMonth() + n); return x; };
    var qOf = function (d) { return d.getFullYear() + '년 ' + (Math.floor(d.getMonth() / 3) + 1) + '분기'; };
    var rcReportHtml = function (lead) {
      var L = rcLast, t0 = today0(), lvT = { hi: '직접 대상 가능성 높음', mid: '확인 필요', opp: '활용 기회' };
      var items = L.hit.filter(function (h) { return h.lvl !== 'info'; });
      var info = L.hit.filter(function (h) { return h.lvl === 'info'; });
      var rows = items.map(function (h) {
        var next = h.r.dates.map(function (d) { return { d: new Date(d.d + 'T00:00:00'), t: d.t }; }).filter(function (d) { return d.d >= t0; })[0];
        var start = next ? addMonths(next.d, h.lvl === 'hi' ? -6 : -3) : t0;
        if (start < t0) start = t0;
        return { h: h, next: next, start: start, now: start.getTime() === t0.getTime() };
      });
      var q = {}, qk = [];
      var put = function (d, html) { var k = qOf(d); if (!q[k]) { q[k] = []; qk.push({ k: k, d: d }); } q[k].push(html); };
      rows.forEach(function (x) {
        var c = (x.h.r.checks || []).slice(0, 2).join(', ');
        put(x.start, '<li><em>착수</em> ' + hesc(x.h.r.name) + (c ? ': ' + hesc(c) : '') + '</li>');
        x.h.r.dates.forEach(function (d) { var dd = new Date(d.d + 'T00:00:00'); if (dd >= t0) put(dd, '<li><em>일정 ' + d.d.replace(/-/g, '.') + '</em> ' + hesc(x.h.r.name) + ' ' + hesc(d.t) + '</li>'); });
      });
      qk.sort(function (a, b) { return a.d - b.d; });
      var cond = function (key) { return L.s[key].map(function (x) { return (rcNames[x] || x).split('(')[0]; }).join(', ') || '-'; };
      var nChecks = items.reduce(function (s, h) { return s + (h.r.checks || []).length; }, 0);
      return '<div class="rep-head"><div><p class="rep-k">ST&amp;T 맞춤 규제 대응 리포트</p><h2>' + (lead.company ? hesc(lead.company) + ' ' : '') + '수출 규제 대응 리포트</h2>' +
        '<p class="rep-meta">작성일 ' + ymd(t0) + ' · 데이터 기준 ' + hesc(RC.updated || '') + ' · 수출 지역: ' + hesc(cond('m')) + ' · 품목: ' + hesc(cond('p')) + (L.s.f.length ? ' · 해당 항목: ' + hesc(cond('f')) : '') + '</p></div>' +
        '<div class="rep-acts"><button type="button" class="btn btn-y" data-print>PDF로 저장</button></div></div>' +
        '<p class="rep-sum">확인이 필요한 규제 <b>' + L.regs.length + '건</b>(직접 대상 가능성 높음 ' + L.regs.filter(function (h) { return h.lvl === 'hi'; }).length + '건), 점검 항목 <b>' + nChecks + '개</b>입니다.</p>' +
        '<h3>1. 우선순위 요약</h3><div class="rep-tw"><table><thead><tr><th>규제</th><th>지역</th><th>판단</th><th>다음 일정</th><th>착수 권장</th></tr></thead><tbody>' +
        rows.map(function (x) {
          return '<tr><th scope="row">' + hesc(x.h.r.name) + '</th><td>' + hesc(x.h.r.region) + '</td><td><span class="rep-lv ' + x.h.lvl + '">' + lvT[x.h.lvl] + '</span></td><td>' +
            (x.next ? ymd(x.next.d) + ' ' + hesc(x.next.t) : '시행 중(상시 적용)') + '</td><td>' + (x.now ? '<b>지금 바로</b>' : ymd(x.start)) + '</td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="rep-note">착수 권장 시점은 다음 일정 기준으로 직접 대상 가능성이 높으면 6개월 전, 확인이 필요하면 3개월 전으로 잡은 참고값입니다.</p>' +
        '<h3>2. 분기별 대응 로드맵</h3><div class="rep-road">' + (qk.length ? qk.map(function (x, i) { return '<div class="rep-q"><b>' + x.k + (i === 0 && qOf(t0) === x.k ? ' (이번 분기)' : '') + '</b><ul>' + q[x.k].join('') + '</ul></div>'; }).join('') : '<p>예정된 일정이 없습니다. 시행 중인 규제는 바로 점검을 시작하세요.</p>') + '</div>' +
        '<h3>3. 규제별 점검 체크리스트</h3>' + items.map(function (h) {
          var qn = (h.r.qna || []).filter(function (x) { return RC.qna[x]; }).map(function (x) { return '<a href="https://stnt.co.kr/qna/' + x + '/">' + hesc(RC.qna[x]) + '</a>'; }).join(' · ');
          return '<div class="rep-reg"><h4>' + hesc(h.r.name) + '<span class="rep-lv ' + h.lvl + '">' + lvT[h.lvl] + '</span></h4><p><b>대상</b> ' + hesc(h.r.target) + '</p>' +
            ((h.r.checks || []).length ? '<ul class="rep-check">' + h.r.checks.map(function (c) { return '<li>' + hesc(c) + '</li>'; }).join('') + '</ul>' : '') +
            '<p class="rep-src">' + (h.r.src ? '근거 원문: <a href="' + hesc(h.r.src) + '" target="_blank" rel="noopener nofollow">' + hesc(h.r.src) + '</a>' : '') + (qn ? '<br>해설: ' + qn : '') + '</p></div>';
        }).join('') +
        '<h3>4. 바이어 대응 메모</h3><ul class="rep-memo">' + items.map(function (h) { return '<li><b>' + hesc(h.r.name.split('(')[0]) + '</b> ' + hesc(h.r.duty) + '</li>'; }).join('') + '</ul>' +
        (info.length ? '<p class="rep-note">관세 동향 참고: ' + info.map(function (h) { return hesc(h.r.name); }).join(', ') + '. 세율과 적용 여부는 관세 전문가에게 확인하세요.</p>' : '') +
        '<div class="rep-next"><b>다음 단계</b><p>HS 코드와 거래 구조를 확인하면 실제 적용 여부와 준비 순서를 확정할 수 있습니다. 상담을 신청하시면 이 결과가 함께 전달됩니다.</p>' +
        '<a class="btn btn-navy btn-sm" href="' + $('#rcCta').getAttribute('href') + '">이 리포트로 무료 상담 신청</a></div>' +
        '<p class="rep-disc">공개된 공식 자료를 바탕으로 한 참고용 리포트이며 법적 판단을 대신하지 않습니다. 일정과 기준은 각 기관 원문이 우선합니다.</p>';
    };
    var rcPaint = makeGate('rc', 'diagnosis', function () { return { summary: rcSummary, html: rcReportHtml }; });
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
      rcLast = { s: s, hit: hit, regs: regs }; rcPaint();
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

  /* 인증 기간·지원금 계산기 (/calculator/): ?c=iso9001,aeo&e=50&r=1&g=busan 로 결과 공유 */
  var cForm = $('#calcForm'), cDataEl = $('#calcData');
  if (cForm && cDataEl) {
    var CD = JSON.parse(cDataEl.textContent), CBY = {};
    CD.certs.forEach(function (c) { CBY[c.id] = c; });
    var cesc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
    var md5 = function (tbl, n) { var t = CD.md5[tbl]; if (!t) return null; for (var i = 0; i < t.length; i++) if (n <= t[i][0]) return t[i][1]; return t[t.length - 1][1]; };
    var rng = function (a, b, u) { return a === b ? a + u : a + '~' + b + u; };
    var grpSvc = { 'ISO': 'ISO', 'AEO': 'AEO 공인', '해외인증': '해외인증' };
    /* 맞춤 인증 로드맵 리포트 (이메일·회사명 입력 후 공개) */
    var cLast = null, cSummary = '';
    var KEEP = { ce: '지침·정합 규격 개정이나 설계 변경 시 기술문서·적합성 선언서 갱신, 기술문서는 마지막 제품 출시 후 10년 보관',
      ul: '인증기관의 정기 공장 사후 심사 대응, 부품·설계 변경 시 사전 승인', fcc: '설계·부품 변경 시 재시험 또는 변경 신청 여부 검토' };
    var cReportHtml = function (lead) {
      var L = cLast, t0 = today0(), steps = [];
      var add = function (track, t, a, b) { if (b >= a) steps.push({ tr: track, t: t, a: a, b: b }); };
      L.tracks.forEach(function (tr) {
        var g0 = tr.segs[0], b = g0.b;
        if (tr.kind === 'ISO') {
          var doc = Math.max(1, Math.round((b - 1) * 0.4));
          add(tr.n, '갭 분석·추진 조직 구성', 1, 1); add(tr.n, '절차서·양식 작성, 교육', 2, 1 + doc); add(tr.n, '운영 기록 축적, 내부심사·경영검토', 2 + doc, b);
          add(tr.n, '인증심사(1단계 문서심사 → 2단계 현장심사)', b + 1, b + 1);
        } else if (tr.kind === 'AEO') {
          var d2 = Math.max(1, Math.round((b - 1) * 0.5));
          add(tr.n, '현황 진단·TF 구성', 1, 1); add(tr.n, '공인기준별 절차·증빙 정비', 2, 1 + d2); add(tr.n, '운영 기록·자체평가, 공인 신청', 2 + d2, b);
          add(tr.n, '관세청 서류심사 → 현장심사 → 공인 결정', b + 1, b + tr.segs[1].b);
        } else {
          if (b >= 2) { add(tr.n, '적용 규격·요건 확인, 서류 준비', 1, 1); add(tr.n, g0.t, 2, b); } else add(tr.n, '적용 요건 확인 및 ' + g0.t, 1, 1);
        }
      });
      var maxM = steps.reduce(function (s, x) { return Math.max(s, x.b); }, 1);
      var docs = [];
      if (L.isos.length) docs.push({ n: 'ISO 공통(모든 ISO 경영시스템)', d: CD.iso_common || [] });
      L.sel.forEach(function (c) { if (c.docs) docs.push({ n: c.name, d: c.docs }); });
      var keep = [];
      L.cards.forEach(function (k) {
        var c = k.c, r = (c.rows || []).filter(function (x) { return x[0] === '유지 관리'; })[0];
        if (c.group === 'ISO') keep.push([c.name, k.rows[2][1] + '. 인증서 유효기간 3년']);
        else if (c.id === 'aeo') keep.push([c.name, '공인 유효기간 5년, 매년 정기 자율 평가, 만료 6개월 전까지 갱신 신청']);
        else if (c.id === 'aeo-renew') keep.push([c.name, '갱신 후 5년, 매년 정기 자율 평가, 변동사항 보고']);
        else keep.push([c.name, r ? r[1] : (KEEP[c.id] || '규격 개정·설계 변경 시 재확인')]);
      });
      return '<div class="rep-head"><div><p class="rep-k">ST&amp;T 맞춤 인증 로드맵 리포트</p><h2>' + (lead.company ? hesc(lead.company) + ' ' : '') + '인증 추진 로드맵</h2>' +
        '<p class="rep-meta">작성일 ' + ymd(t0) + ' · 데이터 기준 ' + hesc(CD.updated || '') + ' · ' + hesc(L.cond) + '</p></div>' +
        '<div class="rep-acts"><button type="button" class="btn btn-y" data-print>PDF로 저장</button></div></div>' +
        '<p class="rep-sum">' + hesc(L.sel.map(function (c) { return c.name; }).join(', ')) + ' 기준 예상 전체 기간 <b>' + hesc(L.months) + '</b>' + (L.days ? ', ISO 최초 인증심사 <b>' + hesc(L.days) + '</b>' : '') + '입니다. 아래 월은 착수 월을 1개월 차로 둔 최대 기간 기준입니다.</p>' +
        '<h3>1. 월별 추진 로드맵</h3><div class="rep-tw"><table class="rep-gantt"><thead><tr><th>인증</th><th>단계</th><th>기간</th><th class="rep-bar-h">일정</th></tr></thead><tbody>' +
        steps.map(function (x) {
          return '<tr><th scope="row">' + hesc(x.tr) + '</th><td>' + hesc(x.t) + '</td><td>' + (x.a === x.b ? x.a + '개월 차' : x.a + '~' + x.b + '개월 차') + '</td>' +
            '<td class="rep-bar"><i style="margin-left:' + ((x.a - 1) / maxM * 100) + '%;width:' + ((x.b - x.a + 1) / maxM * 100) + '%"></i></td></tr>';
        }).join('') + '</tbody></table></div>' +
        '<p class="rep-note">서로 다른 인증은 동시에 진행할 수 있습니다. 여러 ISO는 문서·내부심사·경영검토를 한 번에 운영하면 기간과 심사일수를 줄일 수 있습니다.</p>' +
        '<h3>2. 인증별 준비 문서 체크리스트</h3>' + docs.map(function (x) {
          return '<div class="rep-reg"><h4>' + hesc(x.n) + '</h4><ul class="rep-check">' + x.d.map(function (t) { return '<li>' + hesc(t) + '</li>'; }).join('') + '</ul></div>';
        }).join('') +
        '<h3>3. 지원사업 신청 체크</h3>' + (L.sup.length ? '<ul class="rep-memo">' + L.sup.map(function (s) { return '<li><b>' + hesc(s.name) + '</b> ' + hesc(s.desc) + ' <a href="' + hesc(s.url) + '" target="_blank" rel="noopener nofollow">원문</a></li>'; }).join('') + '</ul>' : '<p>선택한 조건에 맞는 지원사업이 지금은 없습니다. 새 공고는 공고·지원사업 메뉴에서 매주 갱신합니다.</p>') +
        '<ul class="rep-check"><li>모집 시기: 대부분 연 1~2회 모집하고 예산이 소진되면 일찍 마감됩니다.</li><li>신청 순서: 선정 전에 계약·지출한 비용은 지원하지 않는 사업이 많으니 선정 후 착수하세요.</li><li>수행기관: 사업별로 지정된 컨설팅·인증·시험기관을 써야 하는지 확인하세요.</li><li>중복 지원: 같은 비용으로 다른 사업을 함께 받을 수 있는지 확인하세요.</li></ul>' +
        '<h3>4. 취득 이후 유지 일정</h3><div class="rep-tw"><table><thead><tr><th>인증</th><th>유지 관리</th></tr></thead><tbody>' + keep.map(function (x) { return '<tr><th scope="row">' + hesc(x[0]) + '</th><td>' + hesc(x[1]) + '</td></tr>'; }).join('') + '</tbody></table></div>' +
        '<div class="rep-next"><b>다음 단계</b><p>사업장 수, 제품·모델 수, 현재 문서 수준을 확인하면 확정 일정과 견적, 지원사업 신청 방법까지 정리해 드립니다. 상담을 신청하시면 이 결과가 함께 전달됩니다.</p>' +
        '<a class="btn btn-navy btn-sm" href="' + $('#calcCta').getAttribute('href') + '">이 로드맵으로 무료 상담 신청</a></div>' +
        '<p class="rep-disc">국제 기준(IAF MD 5:2023)과 관세청 고시, 일반적인 소요 기간으로 계산한 참고용 리포트입니다. 실제 일정은 인증기관·심사 일정과 보완 여부에 따라 달라집니다.</p>';
    };
    var cPaint = makeGate('calc', 'calculator', function () { return { summary: cSummary, html: cReportHtml }; });
    var cRun = function () {
      var sel = $$('input[name="c"]:checked', cForm).map(function (i) { return CBY[i.value]; });
      var emp = Math.max(1, Math.min(20000, parseInt($('#calcEmp').value, 10) || 1));
      var rd = +$('#calcReady').value, reg = $('#calcRegion').value;
      var u = new URLSearchParams();
      if (sel.length) u.set('c', sel.map(function (c) { return c.id; }).join(','));
      u.set('e', emp); u.set('r', rd); u.set('g', reg);
      history.replaceState(null, '', location.pathname + '?' + u.toString() + location.hash);
      $('#calcEmpty').hidden = !!sel.length; $('#calcOut').hidden = !sel.length;
      if (!sel.length) return;
      var isos = sel.filter(function (c) { return c.group === 'ISO'; });
      var tracks = [], cards = [], daySum = 0, dayUnknown = 0;
      if (isos.length) {
        var pa = 0, pb = 0;
        isos.forEach(function (c) { pa = Math.max(pa, c.prep[rd][0]); pb = Math.max(pb, c.prep[rd][1]); });
        var extra = Math.min(isos.length - 1, 3);
        pa += extra; pb += extra;
        tracks.push({ kind: 'ISO', n: isos.length > 1 ? 'ISO ' + isos.length + '종 통합' : isos[0].name, segs: [{ t: '체계 구축·운영 기록', a: pa, b: pb }, { t: '인증심사', a: 1, b: 1 }] });
        isos.forEach(function (c) {
          var d = c.md5 ? md5(c.md5, emp) : null;
          if (d) daySum += d; else dayUnknown++;
          cards.push({ c: c, rows: [['준비 기간', rng(c.prep[rd][0], c.prep[rd][1], '개월') + (isos.length > 1 ? ' (통합 진행 시 함께 준비)' : '')],
            ['최초 인증심사', d ? d + '일 (1·2단계 합계, ' + emp + '명 기준)' : '인증기관이 규격별 기준으로 산정'],
            ['사후·갱신심사', d ? '매년 약 ' + Math.max(1, Math.round(d / 3 * 2) / 2) + '일 · 3년 뒤 갱신 약 ' + Math.max(1, Math.round(d * 2 / 3 * 2) / 2) + '일' : '매년 사후심사, 3년마다 갱신심사']] });
        });
      }
      sel.filter(function (c) { return c.group === 'AEO'; }).forEach(function (c) {
        var p = c.prep[rd];
        tracks.push({ kind: 'AEO', n: c.name, segs: [{ t: '내부통제·안전관리 체계 정비', a: p[0], b: p[1] }, { t: '관세청 심사', a: c.review[0], b: c.review[1] }] });
        cards.push({ c: c, rows: [['준비 기간', rng(p[0], p[1], '개월')], ['관세청 심사', '약 ' + rng(c.review[0], c.review[1], '개월') + ' (서류심사 60일·현장심사 60일 이내, 보완 기간 제외)'],
          ['유효기간', c.id === 'aeo' ? '5년, 매년 정기 자율 평가' : '만료 1년 전부터 6개월 전까지 신청, 1년~1년 6개월 전 준비 시작 권장']] });
      });
      sel.filter(function (c) { return c.group === '해외인증'; }).forEach(function (c) {
        var seg = c.seg || '시험·인증';
        tracks.push({ n: c.name, segs: [{ t: seg, a: c.test[0], b: c.test[1] }] });
        cards.push({ c: c, rows: [[seg + ' 기간', '약 ' + rng(c.test[0], c.test[1], '개월')]].concat(c.rows || [['좌우 요인', '모델 수, 적용 규격, 재시험 여부'], ['줄이는 방법', '설계 단계에서 인증 부품·적용 규격 사전 검토']]) });
      });
      var tot = tracks.map(function (t) { return t.segs.reduce(function (s, g) { return [s[0] + g.a, s[1] + g.b]; }, [0, 0]); });
      var ta = Math.max.apply(null, tot.map(function (x) { return x[0]; })), tb = Math.max.apply(null, tot.map(function (x) { return x[1]; }));
      $('#calcMonths').textContent = rng(ta, tb, '개월');
      $('#calcDays').textContent = isos.length ? (daySum ? daySum + '일' + (dayUnknown ? '+' : '') : '규격별 산정') : '-';
      var scale = tb;
      $('#calcGantt').innerHTML = '<div class="g-axis">' + Array.apply(null, Array(scale + 1)).map(function (_, i) { return '<span style="left:' + (i / scale * 100) + '%">' + (i % (scale > 12 ? 2 : 1) ? '' : i + '개월') + '</span>'; }).join('') + '</div>' +
        tracks.map(function (t) {
          var x = 0;
          return '<div class="g-row"><b>' + cesc(t.n) + '</b><div class="g-bar">' + t.segs.map(function (g, k) {
            var w = (g.b) / scale * 100, h = '<i class="g-seg s' + k + '" style="left:' + (x / scale * 100) + '%;width:' + w + '%" title="' + cesc(g.t) + ' ' + rng(g.a, g.b, '개월') + '"><em>' + cesc(g.t) + '</em></i>';
            x += g.b; return h;
          }).join('') + '</div></div>';
        }).join('') + (isos.length > 1 ? '<p class="g-note">여러 ISO를 함께 받으면 문서·내부심사·경영검토를 한 번에 운영하고 통합심사로 심사일수를 줄일 수 있습니다.</p>' : '') +
        '<p class="g-note">막대 길이는 최대 기간 기준이며, 서로 다른 인증은 동시에 진행할 수 있습니다.</p>';
      $('#calcCards').innerHTML = cards.map(function (k) {
        var svc = grpSvc[k.c.group];
        return '<article class="rc-card"><div class="rc-card-top"><span class="rc-lv">' + cesc(k.c.group) + '</span></div><h3>' + cesc(k.c.name) + '</h3><dl class="calc-dl">' +
          k.rows.map(function (r) { return '<dt>' + cesc(r[0]) + '</dt><dd>' + cesc(r[1]) + '</dd>'; }).join('') + '</dl>' +
          '<div class="rc-links"><a class="rc-svc" href="' + CD.root + 'services/#' + k.c.anchor + '">ST&amp;T ' + cesc(svc) + ' 서비스 보기</a></div></article>';
      }).join('');
      var groups = {}; sel.forEach(function (c) { groups[c.group] = 1; });
      var sup = CD.support.filter(function (s) { return s.for.some(function (g) { return groups[g]; }) && (!s.region || s.region === reg); });
      $('#calcSupN').textContent = sup.length + '건';
      $('#calcSup').innerHTML = sup.length ? sup.map(function (s) {
        var nt = s.notice && CD.noticeIds.indexOf(s.notice) > -1 ? '<a href="' + CD.root + 'notices/#' + s.notice + '">공고 요약 보기</a>' : '';
        return '<div class="calc-sup-i"><b>' + cesc(s.name) + '</b><p>' + cesc(s.desc) + '</p><div class="rc-links">' + nt + '<a class="rc-src" href="' + cesc(s.url) + '" target="_blank" rel="noopener nofollow">원문 ↗</a></div></div>';
      }).join('') : '<p class="rc-note">선택한 조건에 맞는 지원사업이 지금은 없습니다. 새 공고는 <a href="' + CD.root + 'notices/">공고·지원사업</a>에서 매주 갱신합니다.</p>';
      var summary = '인증 계산기: ' + sel.map(function (c) { return c.name; }).join(', ') + ' | 직원 ' + emp + '명 | 문서 수준 ' + ['없음', '일부', '갖춤'][rd] + ' | 지역 ' + $('#calcRegion').selectedOptions[0].text + ' | 예상 ' + rng(ta, tb, '개월') + (daySum ? ', ISO 최초심사 ' + daySum + '일' : '');
      var p = new URLSearchParams();
      p.set('interest', grpSvc[sel[0].group]); p.set('diag', summary.slice(0, 1000));
      $('#calcCta').setAttribute('href', $('#calcCta').getAttribute('href').split('?')[0] + '?' + p.toString());
      cSummary = summary;
      cLast = { sel: sel, isos: isos, tracks: tracks, cards: cards, sup: sup, months: rng(ta, tb, '개월'), days: daySum ? daySum + '일' + (dayUnknown ? '+' : '') : '',
        cond: '인증: ' + sel.map(function (c) { return c.name; }).join(', ') + ' · 직원 ' + emp + '명 · 문서 수준 ' + ['거의 없음', '일부 있음', '갖춤'][rd] + ' · 소재지 ' + $('#calcRegion').selectedOptions[0].text };
      cPaint();
    };
    $$('input,select', cForm).forEach(function (i) { i.addEventListener('change', cRun); i.addEventListener('input', cRun); });
    (qs.get('c') || '').split(',').forEach(function (v) { var i = v && $('input[name="c"][value="' + v.replace(/[^\w-]/g, '') + '"]', cForm); if (i) i.checked = true; });
    if (qs.get('e')) $('#calcEmp').value = parseInt(qs.get('e'), 10) || 50;
    if (/^[012]$/.test(qs.get('r') || '')) $('#calcReady').value = qs.get('r');
    if (qs.get('g') && $('#calcRegion option[value="' + qs.get('g').replace(/[^\w-]/g, '') + '"]')) $('#calcRegion').value = qs.get('g');
    cRun();
    var ccp = $('#calcCopy');
    if (ccp) ccp.addEventListener('click', function () {
      var done = function () { ccp.textContent = '링크를 복사했습니다'; setTimeout(function () { ccp.textContent = '결과 링크 복사'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, done); else done();
    });
  }

  /* 규제 캘린더 (/calendar/): D-day, 종류·지역 필터, 지난 일정, 구독 주소 복사, 주간 메일 구독 */
  var calList = $('#calList');
  if (calList) {
    var ck = 'all', cr = 'all';
    var cApply = function () {
      var past = $('#calPast').checked;
      $$('.cal-e', calList).forEach(function (li) {
        var n = dday(li.dataset.d);
        var el = $('.dday', li);
        if (n < 0) { li.classList.add('is-past'); el.textContent = '지남'; } else { el.textContent = ddayTxt(n); el.classList.toggle('hot', n <= 14); }
        li.hidden = !((ck === 'all' || li.dataset.kind === ck) && (cr === 'all' || li.dataset.region === cr) && (past || n >= 0));
      });
      $$('.cal-m', calList).forEach(function (m) { m.hidden = !$$('.cal-e', m).some(function (li) { return !li.hidden; }); });
    };
    $$('#calKind button').forEach(function (b) { b.addEventListener('click', function () { ck = b.dataset.k; $$('#calKind button').forEach(function (x) { x.classList.toggle('on', x === b); }); cApply(); }); });
    $$('#calReg button').forEach(function (b) { b.addEventListener('click', function () { cr = b.dataset.r; $$('#calReg button').forEach(function (x) { x.classList.toggle('on', x === b); }); cApply(); }); });
    $('#calPast').addEventListener('change', cApply);
    cApply();
    var icsUrl = 'https://stnt.co.kr/calendar.ics';
    var ccb = $('#calCopy');
    if (ccb) ccb.addEventListener('click', function () {
      var done = function () { ccb.textContent = '주소를 복사했습니다'; setTimeout(function () { ccb.textContent = '구독 주소 복사'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(icsUrl).then(done, done); else done();
    });
    var sf = $('#cal-mail');
    if (sf) sf.addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#subMsg'), em = $('#subEmail').value.trim();
      if (em.indexOf('@') < 1 || em.indexOf('.') < 0) { msg.textContent = '이메일 주소를 확인해 주세요.'; return; }
      if (!$('#subAgree').checked) { msg.textContent = '수신 동의에 체크해 주세요.'; return; }
      var btn = $('#subBtn'); btn.disabled = true; msg.textContent = '처리 중입니다…';
      var body = { action: 'subscribe', email: em, company: $('#subCompany').value.trim(), agree: true, website: $('#subHp').value, source: location.pathname };
      var fin = function (r) {
        btn.disabled = false;
        msg.textContent = r && r.ok ? '구독 신청이 완료되었습니다. 확인 메일을 보내 드렸습니다.' : ((r && r.message) || '잠시 후 다시 시도해 주세요.');
        if (r && r.ok) { sf.reset(); ga('subscribe', { method: 'briefing' }); naverConv('subscribe'); }
      };
      if (!CFG.endpoint) { setTimeout(function () { fin({ ok: true }); }, 300); return; }
      fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
        .then(function (r) { return r.json(); }).then(fin, function () { fin(null); });
    });
  }

  /* 인증 만료·심사 일정 알림 (/reminder/): 인증서 날짜 → 예상 일정·D-day·.ics, 메일 알림 신청.
     ?c=iso27001:2028-03-15,aeo:2024-05-20,cbam: 로 입력 복원(알림 메일의 '일정 수정' 링크도 이 형식) */
  var rmForm = $('#rmForm'), rmDataEl = $('#rmData');
  if (rmForm && rmDataEl) {
    var RMD = JSON.parse(rmDataEl.textContent), RMC = {}, rmVals = {}, rmEv = [];
    RMD.certs.forEach(function (c) { RMC[c.id] = c; });
    var pd = function (s) { var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null; };
    var isoD = function (d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); };
    var addM = function (d, n) { var x = new Date(d.getFullYear(), d.getMonth() + n, 1); x.setDate(Math.min(d.getDate(), new Date(x.getFullYear(), x.getMonth() + 1, 0).getDate())); return x; };
    var addD = function (d, n) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); };
    var dd = function (d) { return Math.round((d - today0()) / 86400000); };
    var ddTxt = function (n) { return n === 0 ? 'D-DAY' : n > 0 ? 'D-' + n : 'D+' + (-n); };
    var aTxt = function (a) { return a.map(function (n) { return n ? n + '일 전' : '당일'; }).join('·'); };
    var sel = function () { return $$('input[name="rc"]:checked', rmForm).map(function (i) { return i.value; }); };
    /* 인증별 일정 규칙. 근거: ISO/IEC 17021-1, AEO 고시 제13·16조의2·18·19조, EU CBAM 규정, FDA */
    var rmGen = function () {
      var out = [], warn = {}, t0 = today0(), lim = addM(t0, 72);
      var push = function (id, d, t, k, a, n) { out.push({ c: id, d: d, t: t, k: k, a: a, n: n || '' }); };
      sel().forEach(function (id) {
        var c = RMC[id], v = pd(rmVals[id]), nm = c.name;
        if (c.type === 'iso') {
          if (!v) return;
          if (v < t0) { warn[id] = '이미 지난 날짜입니다. 갱신된 인증서의 만료일을 넣어 주세요.'; return; }
          for (var cy = 0; cy < 3; cy++) {
            var E = addM(v, 36 * cy), S = addM(E, -36), aft = cy ? '갱신 후 예상' : '예상';
            push(id, addM(S, 12), nm + ' 1차 사후심사 기한(' + aft + ')', 'iso_surv', [90, 30], '주기 시작 후 12개월 이내. 실제 일정은 인증기관 통보가 우선');
            push(id, addM(S, 24), nm + ' 2차 사후심사 시기(' + aft + ')', 'iso_surv', [90, 30], '매년 1회 사후심사');
            push(id, E, nm + ' 인증 유효기간 만료' + (cy ? '(갱신 후 예상)' : ''), 'iso_recert', [180, 90, 30, 0], '만료 전에 갱신심사와 인증 결정까지 완료해야 합니다');
          }
        } else if (c.type === 'aeo') {
          if (!v) return;
          var AE = addD(addM(v, 60), -1);
          if (AE < t0) { warn[id] = '공인 유효기간(5년)이 이미 지났습니다. 갱신된 공인증서의 발급일을 넣어 주세요.'; return; }
          for (var k = 1; k <= 4; k++) {
            var m = addM(v, 12 * k);
            push(id, new Date(m.getFullYear(), m.getMonth(), 1), 'AEO 정기 자율 평가 실시 월(' + (m.getMonth() + 1) + '월)', 'aeo_self', [30, 0], '공인일자가 속한 달에 평가');
            push(id, new Date(m.getFullYear(), m.getMonth() + 1, 15), 'AEO 정기 자율 평가서 제출 기한', 'aeo_self', [7, 1], '기한부터 1개월 안에 내지 않으면 통관 혜택이 정지될 수 있습니다(고시 제25조)');
          }
          var e1 = addM(v, 12);
          push(id, e1, 'AEO 관리책임자 첫 교육 이수 기한', 'aeo_edu', [60, 14], '공인일자 기준 1년 이내');
          [2, 4].forEach(function (g) { var de = new Date(e1.getFullYear() + g, 11, 31); if (de < AE) push(id, de, 'AEO 관리책임자 정기 교육(예상)', 'aeo_edu', [60, 14], '이수 연도 기준 2년마다. 실제 이수 연도로 확인하세요'); });
          push(id, addM(AE, -15), 'AEO 갱신심사 준비 시작 권장', 'aeo_renew', [0], '서류 정비와 운영 기록 점검에 수개월이 걸립니다');
          push(id, addM(AE, -12), 'AEO 갱신심사 신청 가능 시작(만료 1년 전)', 'aeo_renew', [0], '만료 1년 전부터 6개월 전까지 신청');
          push(id, addM(AE, -6), 'AEO 갱신심사 신청 마감(만료 6개월 전)', 'aeo_renew', [60, 30, 7], '고시 제19조');
          push(id, AE, 'AEO 공인 유효기간 만료', 'aeo_renew', [30, 0], '증서 발급일부터 5년');
        } else if (c.type === 'cbam') {
          (RMD.fixed.cbam || []).forEach(function (f) { push(id, pd(f.d), f.t, f.k, f.a); });
          for (var y = RMD.fixed.cbam_annual_from; y < RMD.fixed.cbam_annual_from + 5; y++)
            push(id, new Date(y, 8, 30), 'CBAM 연간 신고·인증서 제출 기한(EU 수입자, ' + (y - 1) + '년 수입분)', 'cbam', [90, 30], '그 전에 EU 바이어에게 배출량 자료를 제공해야 합니다');
          if (v) push(id, v, 'EU 바이어 배출량 자료 제출일', 'cbam', [30, 7]);
        } else if (c.type === 'fda') {
          var y0 = t0.getFullYear() % 2 ? t0.getFullYear() + 1 : t0.getFullYear();
          for (var fy = y0; fy < y0 + 6; fy += 2) {
            push(id, new Date(fy, 9, 1), 'FDA 식품시설 등록 갱신 기간 시작(' + fy + '.10.1~12.31)', 'fda', [30, 0]);
            push(id, new Date(fy, 11, 31), 'FDA 식품시설 등록 갱신 마감', 'fda', [30, 7], '짝수 해 10.1~12.31');
          }
        } else if (c.type === 'mocra') {
          if (!v) return;
          for (var j = 1; j <= 6; j++) {
            if (j % 2 === 0) push(id, addM(v, 12 * j), 'MoCRA 화장품 시설 등록 갱신(2년마다)', 'mocra', [60, 14], '최초 등록일 기준');
            push(id, addM(v, 12 * j), 'MoCRA 제품 리스팅 연간 업데이트(예상)', 'mocra', [30], '리스팅 기준일로 확인하세요');
          }
        }
      });
      out = out.filter(function (e) { return e.d >= t0 && e.d <= lim; }).sort(function (a, b) { return a.d - b.d; });
      return { ev: out, warn: warn };
    };
    var rmParam = function () { return sel().map(function (id) { return id + ':' + (rmVals[id] || ''); }).join(','); };
    var paintDates = function (warn) {
      var ids = sel(), box = $('#rmDates');
      if (!ids.length) { box.innerHTML = '<p class="rc-note">위에서 인증을 고르면 날짜 입력 칸이 나타납니다.</p>'; return; }
      var have = {};
      $$('input[data-id]', box).forEach(function (i) { have[i.dataset.id] = 1; });
      var need = ids.filter(function (id) { return RMD.inputs[RMC[id].type]; });
      if (need.join() !== Object.keys(have).join()) {
        box.innerHTML = need.map(function (id) {
          var c = RMC[id], inp = RMD.inputs[c.type];
          return '<div class="calc-row rm-row"><label for="rmD_' + id + '"><b>' + hesc(c.name) + '</b> ' + hesc(inp.label) + (inp.req ? '' : ' <small>(선택)</small>') + '</label>' +
            '<input type="date" id="rmD_' + id + '" data-id="' + id + '" value="' + hesc(rmVals[id] || '') + '" min="2015-01-01" max="2040-12-31">' +
            '<small class="rm-hint">' + hesc(inp.hint) + '</small><small class="rm-warn" data-w="' + id + '"></small></div>';
        }).join('') + (ids.some(function (id) { return !RMD.inputs[RMC[id].type]; }) ? '<p class="rc-note">' + ids.filter(function (id) { return !RMD.inputs[RMC[id].type]; }).map(function (id) { return hesc(RMC[id].name); }).join(', ') + '는 날짜 없이 공통 일정으로 계산합니다.</p>' : '');
        $$('input[data-id]', box).forEach(function (i) { i.addEventListener('change', function () { rmVals[i.dataset.id] = i.value; rmRun(); }); });
      }
      $$('[data-w]', box).forEach(function (w) { w.textContent = (warn || {})[w.dataset.w] || ''; });
    };
    var rmRun = function () {
      var g = rmGen(); rmEv = g.ev;
      paintDates(g.warn);
      var ids = sel(), p = new URLSearchParams(location.search);
      if (ids.length) p.set('c', rmParam()); else p.delete('c');
      p.delete('rep');
      history.replaceState(null, '', location.pathname + (p.toString() ? '?' + p.toString().replace(/%3A/g, ':').replace(/%2C/g, ',') : '') + location.hash);
      $('#rmEmpty').hidden = !!rmEv.length; $('#rmOut').hidden = !rmEv.length;
      if (!rmEv.length) return;
      var soon = rmEv.filter(function (e) { return dd(e.d) <= 90; }), nx = rmEv[0];
      $('#rmN').textContent = rmEv.length + '건'; $('#rmSoon').textContent = soon.length + '건';
      $('#rmNext').textContent = ddTxt(dd(nx.d)); $('#rmNextT').textContent = ymd(nx.d) + ' ' + nx.t;
      var prep = RMD.prep[nx.k] || [];
      $('#rmNow').innerHTML = '<p class="rm-now-k">지금 준비할 일 · ' + hesc(RMC[nx.c].name) + '</p><p class="rm-now-t">' + hesc(nx.t) + ' <span>' + ymd(nx.d) + ' (' + ddTxt(dd(nx.d)) + ')</span></p>' +
        '<ul class="rm-now-l">' + prep.map(function (x) { return '<li>' + hesc(x) + '</li>'; }).join('') + '</ul>';
      $('#rmTime').innerHTML = rmEv.map(function (e) {
        var n = dd(e.d);
        return '<li class="' + (n <= 30 ? 'lv-hi' : '') + '"><time datetime="' + isoD(e.d) + '">' + ymd(e.d) + '</time><span class="rc-dd">' + ddTxt(n) + '</span>' +
          '<b><span class="rm-tag">' + hesc(RMC[e.c].name) + '</span>' + hesc(e.t.indexOf(RMC[e.c].name + ' ') === 0 ? e.t.slice(RMC[e.c].name.length + 1) : e.t) + '</b><em>' + (e.n ? hesc(e.n) + ' · ' : '') + '알림 ' + aTxt(e.a) + '</em></li>';
      }).join('');
    };
    $$('input[name="rc"]', rmForm).forEach(function (i) { i.addEventListener('change', rmRun); });
    /* 공유·메일 링크 복원 */
    (qs.get('c') || '').split(',').forEach(function (x) {
      var kv = x.split(':'), id = kv[0];
      if (!RMC[id]) return;
      var cb = $('input[name="rc"][value="' + id + '"]', rmForm); if (cb) cb.checked = true;
      if (pd(kv[1])) rmVals[id] = kv[1];
    });
    rmRun();
    /* 캘린더 파일(.ics): 일정마다 알림 시점(VALARM) 포함, 당일 알림은 오전 9시 */
    var icsEsc = function (s) { return String(s).replace(/\\/g, '\\\\').replace(/;/g, '\;').replace(/,/g, '\\,').replace(/\n/g, '\\n'); };
    $('#rmIcs').addEventListener('click', function () {
      var st = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
      var L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ST&T//Certification Reminder//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:ST&T 인증·심사 일정'];
      rmEv.forEach(function (e, i) {
        var d = isoD(e.d).replace(/-/g, ''), d2 = isoD(addD(e.d, 1)).replace(/-/g, '');
        L.push('BEGIN:VEVENT', 'UID:stt-rm-' + e.c + '-' + d + '-' + i + '@stnt.co.kr', 'DTSTAMP:' + st, 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + d2,
          'SUMMARY:' + icsEsc('[' + RMC[e.c].name + '] ' + e.t),
          'DESCRIPTION:' + icsEsc((e.n ? e.n + '\n' : '') + '준비할 일: ' + (RMD.prep[e.k] || []).join(' / ') + '\n일정 다시 보기: ' + location.href + '\nST&T stnt.co.kr'),
          'URL:' + location.href);
        e.a.forEach(function (n) { L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsEsc(e.t), 'TRIGGER:' + (n ? '-P' + (n - 1) + 'DT15H' : 'PT9H'), 'END:VALARM'); });
        L.push('END:VEVENT');
      });
      L.push('END:VCALENDAR');
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([L.join('\r\n') + '\r\n'], { type: 'text/calendar;charset=utf-8' }));
      a.download = 'STT-인증일정.ics'; document.body.appendChild(a); a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      ga('file_download', { file_name: 'reminder_ics' });
    });
    var rcb = $('#rmCopy');
    rcb.addEventListener('click', function () {
      var done = function () { rcb.textContent = '링크를 복사했습니다'; setTimeout(function () { rcb.textContent = '이 일정 링크 복사'; }, 2000); };
      if (navigator.clipboard) navigator.clipboard.writeText(location.href).then(done, done); else done();
    });
    /* 메일 알림 신청: 같은 이메일로 다시 신청하면 덮어쓰기 */
    var lead0 = leadGet();
    if (lead0) { $('#rmEmail').value = lead0.email || ''; $('#rmCompany').value = lead0.company || ''; }
    $('#rmReg').addEventListener('submit', function (e) {
      e.preventDefault();
      var msg = $('#rmMsg'), em = $('#rmEmail').value.trim(), co = $('#rmCompany').value.trim(), nm = $('#rmName').value.trim();
      if (!rmEv.length) { msg.textContent = '먼저 인증과 날짜를 넣어 일정을 확인해 주세요.'; return; }
      if (!co) { msg.textContent = '회사명을 입력해 주세요.'; return; }
      if (!nm) { msg.textContent = '담당자명을 입력해 주세요.'; return; }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) { msg.textContent = '이메일 주소를 확인해 주세요.'; return; }
      if (!$('#rmAgree').checked) { msg.textContent = '개인정보 수집·이용(필수)에 동의해 주세요.'; return; }
      var btn = $('#rmBtn'); btn.disabled = true; msg.textContent = '신청하고 있습니다…';
      postJSON({ action: 'reminder', email: em, company: co, name: nm, agree: true, marketing: $('#rmMkt').checked, website: $('#rmHp').value,
        source: location.pathname + (adSrc() ? ' | ' + adSrc() : ''), input: rmParam(),
        events: rmEv.slice(0, 120).map(function (x) { return { d: isoD(x.d), c: x.c, t: x.t, k: x.k, a: x.a, n: x.n }; }) }, function (r) {
        btn.disabled = false;
        if (!r || !r.ok) { msg.textContent = (r && r.message) || '잠시 후 다시 시도해 주세요.'; return; }
        msg.textContent = ''; leadSet({ email: em, company: co });
        $('#rmReg').hidden = true; $('#rmDone').hidden = false;
        $('#rmDoneT').textContent = em + '로 확인 메일을 보내 드렸습니다. 일정을 바꾸려면 날짜를 고친 뒤 같은 이메일로 다시 신청하시면 덮어쓰기됩니다.';
        ga('sign_up', { method: 'reminder' }); naverConv('sign_up');
      });
    });
  }

  /* 무료 자료실 (/resources/): 이메일 받고 내려받기 링크 표시 */
  var rf = $('#resForm');
  if (rf) rf.addEventListener('submit', function (e) {
    e.preventDefault();
    var msg = $('#resMsg'), em = $('#resEmail').value.trim();
    if (em.indexOf('@') < 1 || em.indexOf('.') < 0) { msg.textContent = '이메일 주소를 확인해 주세요.'; return; }
    if (!$('#resAgree').checked) { msg.textContent = '개인정보 수집·이용에 동의해 주세요.'; return; }
    var btn = $('#resBtn'); btn.disabled = true; msg.textContent = '처리 중입니다…';
    var body = { action: 'resource', doc: 'checklist-2027', email: em, company: $('#resCompany').value.trim(), agree: true,
      marketing: $('#resMkt').checked, website: $('#resHp').value, source: location.pathname + (adSrc() ? ' | ' + adSrc() : '') };
    var fin = function (r) {
      btn.disabled = false;
      if (r && r.ok) {
        msg.textContent = '아래 버튼으로 내려받으세요. 같은 링크를 메일로도 보내 드렸습니다.';
        $('#resDown').hidden = false; btn.hidden = true; ga('sign_up', { method: 'resource_checklist' }); naverConv('sign_up');
      } else msg.textContent = (r && r.message) || '잠시 후 다시 시도해 주세요.';
    };
    if (!CFG.endpoint) { setTimeout(function () { fin({ ok: true }); }, 300); return; }
    fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) })
      .then(function (r) { return r.json(); }).then(fin, function () { fin(null); });
  });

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
  /* 인증 케어 사전 신청 모드 (?type=care): 정식 오픈 전 가입 대신 받는 신청 */
  var CAREPRE = qs.get('type') === 'care' && !QMODE;
  if (CAREPRE) {
    var ch1 = $('.sub-hero h1'), clead = $('.sub-hero .lead');
    if (ch1) ch1.textContent = '인증 케어 사전 신청';
    if (clead) clead.textContent = 'ISO 인증 관리 구독 "인증 케어"는 정식 오픈을 준비하고 있습니다. 사전 신청하시면 오픈할 때 담당자가 연락드리고 14일 무료 체험을 안내해 드립니다. 신청만으로 결제·계약이 되지 않습니다.';
    document.title = '인증 케어 사전 신청 | ST&T';
    var ci = $$('#svcPills input').filter(function (el) { return el.value === 'ISO'; })[0]; if (ci) ci.checked = true;
    if (!$('#f-msg').value) $('#f-msg').value = '[인증 케어 사전 신청]\n보유 인증(규격·만료일): \n새로 받을 인증(있으면): \n함께 쓸 담당자 수: \n관심 요금제(셀프·케어·프리미엄): ';
  }
  /* 견적 비교 신청 모드 (?type=quote): 비교 견적 입력란을 1단계에 보이고 문의 내용 앞에 붙여 접수 */
  var QUOTE = qs.get('type') === 'quote' && !QMODE;
  if (QUOTE) {
    var qh1 = $('.sub-hero h1'), qlead = $('.sub-hero .lead');
    if (qh1) qh1.textContent = '견적 비교 신청';
    if (qlead) qlead.textContent = '다른 업체 견적 금액과 범위를 남겨 주세요. 범위를 항목별로 비교해 영업일 3일 이내에 맞춤 견적을 드립니다.';
    document.title = '견적 비교 신청 | ST&T';
    $('#quoteBox').hidden = false;
    $('#submitBtn').textContent = '견적 비교 신청하기';
  }
  /* 견적함 요청 모드 (?type=cart&items=): 홈에서 담은 서비스를 문의 내용·관심서비스에 채움 */
  var CARTMODE = qs.get('type') === 'cart' && !QMODE;
  if (CARTMODE) {
    var cIds = (qs.get('items') || '').split(',').filter(Boolean).slice(0, 20), cSaved = [];
    try { cSaved = JSON.parse(localStorage.getItem('stt_cart') || '[]'); } catch (e) { cSaved = []; }
    var cItems = cIds.map(function (id) { return cSaved.filter(function (x) { return x.id === id; })[0] || { id: id, name: id, svc: '' }; });
    var kh1 = $('.sub-hero h1'), klead = $('.sub-hero .lead');
    if (kh1) kh1.textContent = '가입 없이 상담 요청';
    if (klead) klead.textContent = '담당 컨설턴트가 연락드려 회사 상황과 필요한 범위를 확인합니다. 정식 견적서(금액·소요기간)는 사업자등록번호로 회원가입한 기업 회원에게 마이페이지에서 영업일 1일 이내에 보내 드립니다.';
    document.title = '가입 없이 상담 요청 | ST&T';
    var qsb = $('#quickSubmit'); if (qsb) qsb.hidden = true;
    var cbz = $('#f-bizno'); if (cbz) { cbz.required = true; var cbl = $('label[for="f-bizno"]'); if (cbl && !$('i', cbl)) cbl.insertAdjacentHTML('beforeend', ' <i>*</i>'); }
    cItems.forEach(function (x) {
      (x.svc || '').split('|').forEach(function (v) { var el = v && $$('#svcPills input').filter(function (i) { return i.value === v; })[0]; if (el) el.checked = true; });
    });
    var cSize = ''; try { cSize = localStorage.getItem('stt_size') || ''; } catch (e) { /* 무시 */ }
    if (cItems.length && !$('#f-msg').value) $('#f-msg').value = '[견적함 상담] ' + cItems.map(function (x) { return x.name; }).join(', ') + '\n상시 인원: ' + cSize + '\n사업장 수·위치: \n인증 범위(제품·서비스): \n희망 취득 시기: \n인증기관 심사비 견적도 함께: 예';
    var cbox = $('#diagAttach');
    if (cbox && cItems.length) { cbox.hidden = false; cbox.textContent = '견적함에 담은 서비스: ' + cItems.map(function (x) { return x.name; }).join(', '); }
    $('#submitBtn').textContent = '상담 요청하기';
  }
  function quoteMsg() {
    var v = function (id) { return ($(id).value || '').trim(); };
    return '[견적 비교 신청] 대상 인증: ' + v('#f-qcert') + ' / 타사 견적: ' + v('#f-qamount') +
      (v('#f-qdate') ? ' / 발행일: ' + v('#f-qdate') : '') + (v('#f-qscope') ? ' / 포함 범위: ' + v('#f-qscope') : '');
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
    if (QUOTE && !$('#f-qcert').value.trim()) return err('비교할 대상 인증을 입력해 주세요.', $('#f-qcert'));
    if (QUOTE && !$('#f-qamount').value.trim()) return err('다른 업체 견적 금액을 입력해 주세요.', $('#f-qamount'));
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
    if (CARTMODE && !biz.value) { goStep(2); return err('상담 요청에는 사업자등록번호가 필요합니다.', biz); }
    if (biz.value && !bizOk(biz.value)) { goStep(2); return err('사업자등록번호를 확인해 주세요.', biz); }
    if (!$('#f-agree').checked) return err('개인정보 수집·이용에 동의해 주세요.');

    var fd = {};
    ['company', 'name', 'position', 'phone', 'email', 'bizNo', 'industry', 'employees', 'revenue', 'trade', 'timeline', 'contactTime', 'message', 'website']
      .forEach(function (k) { var el = form.elements[k]; fd[k] = el ? String(el.value || '').trim() : ''; });
    fd.services = vals('services'); fd.certs = vals('certs');
    if (QMODE) fd.message = '[지식센터 질문]' + ($('#f-publish').checked ? '[게시 동의]' : '[게시 미동의]') + ' ' + fd.message;
    if (QUOTE) fd.message = (quoteMsg() + (fd.message ? '\n' + fd.message : '')).slice(0, 3000);
    fd.agree = true; fd.diagnosis = diagIn;
    fd.source = (document.referrer || '').slice(0, 300) + (qs.get('interest') ? ' | ' + qs.get('interest') : '') + (QMODE ? ' | 지식센터 질문' : '') + (QUOTE ? ' | 견적 비교' : '') + (CAREPRE ? ' | 인증 케어 사전 신청' : '') + (adSrc() ? ' | ' + adSrc() : '');

    var btn = $('#submitBtn');
    btn.disabled = true; btn.textContent = '접수 중...';
    function done(res) {
      btn.disabled = false; btn.textContent = QUOTE ? '견적 비교 신청하기' : '무료 상담 신청하기';
      if (!res || !res.ok) return err((res && res.message) || ('접수 중 문제가 발생했습니다. 잠시 후 다시 시도하시거나 카카오톡 채널로 문의해 주세요.'));
      form.hidden = true; $('#doneBox').hidden = false; $('#ticketNo').textContent = res.ticket;
      if (QUOTE) {
        $('#doneBox h2').textContent = '견적 비교 신청이 접수되었습니다';
        var tip = document.createElement('p'); tip.className = 'quote-tip';
        tip.innerHTML = '<b>다음 단계:</b> 받으신 접수 확인 메일에 <b>다른 업체 견적서 파일을 회신으로 첨부</b>해 주세요. 메일이 보이지 않으면 ' + (CFG.email ? '<a href="mailto:' + CFG.email + '">' + CFG.email + '</a>로' : '이메일로') + ' 접수번호와 함께 보내 주셔도 됩니다.';
        $('#doneBox').insertBefore(tip, $('#doneBox .btn'));
      }
      window.scrollTo(0, 0);
      ga('generate_lead', { method: QUOTE ? 'quote_compare' : (QMODE ? 'qna_question' : (CAREPRE ? 'care_prelaunch' : 'consult')), interest: (qs.get('interest') || '').slice(0, 60) });
      naverConv('lead');
    }
    if (!CFG.endpoint) { setTimeout(function () { done({ ok: true, ticket: 'STT-PREVIEW-001' }); }, 400); return; }
    fetch(CFG.endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(fd) })
      .then(function (r) { return r.json(); })
      .then(done)
      .catch(function () { done({ ok: false }); });
  });
})();

/* 휴대폰 홈 화면에 앱처럼 추가(PWA): 실제 사이트(https)에서만 서비스워커 등록 */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  window.addEventListener('load', function () { navigator.serviceWorker.register('/sw.js').catch(function () {}); });
}

/* 인증 케어 로그인 상태: 모든 페이지 상단에 '마이페이지 · 로그아웃' 표시(모바일 메뉴 포함) */
(function () {
  var TK = 'stt_care_token';
  function set(on) {
    // '로그인' 자리는 로그인하면 '로그아웃'으로 바뀌고, 그 앞에 '마이페이지'가 붙습니다.
    var a = document.querySelector('.gnb-login:not(.gnb-mypage)'); if (!a) return;
    var base = a.getAttribute('data-base') || a.getAttribute('href').replace(/#.*$/, '');
    a.setAttribute('data-base', base);
    a.textContent = on ? '로그아웃' : '로그인';
    a.setAttribute('href', base + (on ? '#/logout' : ''));
    var my = document.querySelector('.gnb-mypage');
    if (on && !my) { my = document.createElement('a'); my.className = 'gnb-login gnb-mypage is-in'; my.rel = 'nofollow'; my.textContent = '마이페이지'; my.href = base + '#/home'; a.parentNode.insertBefore(my, a); }
    if (!on && my) my.parentNode.removeChild(my);
  }
  window.sttLoginHeader = set;
  var t = ''; try { t = localStorage.getItem(TK) || ''; } catch (e) { /* 무시 */ }
  set(!!t);
  window.addEventListener('storage', function (e) { if (e.key === TK) set(!!e.newValue); });
})();
