#!/usr/bin/env python3
"""ST&T 정적 사이트 빌드: _src/pages/*.html + site.json -> 저장소 루트의 페이지들.

사용: python3 _src/build.py            (GitHub Pages용, 깔끔한 주소)
      python3 _src/build.py --preview  (로컬·미리보기용, index.html 명시 링크)
"""
import json, os, re, sys, html, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, '_src')
OUT = sys.argv[sys.argv.index('--out') + 1] if '--out' in sys.argv else ROOT
PREVIEW = '--preview' in sys.argv
# 브라우저·GitHub Pages 캐시 무효화: CSS·JS 내용이 바뀌면 ?v= 값이 바뀜
import hashlib
def _hash(*fs):
    h = hashlib.md5()
    for f in fs:
        h.update(open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), f), 'rb').read())
    return h.hexdigest()[:8]
ASSET_VER = _hash('assets/style.css', 'assets/app.js')
MY_VER = _hash('assets/my.js')
CARE_VER = _hash('_src/care.json')

cfg = json.load(open(os.path.join(SRC, 'site.json'), encoding='utf-8'))
C, P = cfg['company'], cfg['pages']
SITE = cfg['site_url'].rstrip('/') + '/'
ORDER = ['home', 'about', 'services', 'care', 'public', 'guarantee', 'certification', 'diagnosis', 'calculator', 'reminder', 'cases', 'qna', 'notices', 'calendar', 'industry', 'resources', 'faq', 'insights', 'contact', 'my', 'terms', 'privacy']
NOINDEX = ('privacy', 'my')  # 검색 비노출(sitemap·llms.txt 제외)
NAV = ['about', 'services', 'care', 'lp_aeo', 'public', 'certification', 'diagnosis', 'cases', 'qna', 'notices', 'insights']
esc = lambda s: html.escape(str(s), quote=True)

# ---- 서비스 노출 스위치 (site.json services[].enabled) ----
SVC = cfg['services']
ON = set(x['id'] for x in SVC if x['enabled'])
if any(x['enabled'] for x in SVC if x['group'] == 'cert'):
    ON.add('cert')  # 기업인증(벤처·연구소·이노비즈 등) 중 하나라도 켜짐
POSTS = cfg.get('insights', [])
if POSTS:
    ON.add('insights')  # 인사이트 글이 1개 이상일 때만 메뉴·페이지 생성
CHANNELS = [(k, label, C.get(k, '')) for k, label in (('blog', '블로그'), ('youtube', '유튜브')) if C.get(k)]
for k, _, _ in CHANNELS:
    ON.add(k)  # 주소가 있는 채널만 노출


def social_html():
    if not CHANNELS:
        return ''
    return '<div class="social">%s</div>' % ''.join(
        '<a href="%s" target="_blank" rel="noopener">%s</a>' % (esc(u), label) for _, label, u in CHANNELS)


def post_html(x):
    kind = {'blog': '블로그', 'youtube': '유튜브'}.get(x.get('type'), '인사이트')
    return ('<a class="post" href="%s" target="_blank" rel="noopener"><p class="post-meta">%s · %s</p>'
            '<h3>%s</h3><p>%s</p></a>') % (esc(x['url']), kind, esc(x.get('date', '')), esc(x['title']), esc(x.get('summary', '')))


def is_on(ids):
    return any(i in ON for i in (ids if isinstance(ids, list) else [ids]))


def page_on(n):
    return P[n].get('auto') is None or P[n]['auto'] in ON


ACTIVE = [n for n in ORDER if page_on(n)]


def gate(body):
    """<!--if:a,b-->...<!--/if:a,b--> 는 a·b 중 하나라도 켜졌을 때만, <!--ifnot:a-->...<!--/ifnot:a--> 는 꺼졌을 때만 남깁니다."""
    body = re.sub(r'<!--if:([\w,]+)-->(.*?)<!--/if:\1-->', lambda m: m.group(2) if is_on(m.group(1).split(',')) else '', body, flags=re.S)
    body = re.sub(r'<!--ifnot:([\w,]+)-->(.*?)<!--/ifnot:\1-->', lambda m: '' if is_on(m.group(1).split(',')) else m.group(2), body, flags=re.S)
    assert '<!--if' not in body and '<!--/if' not in body, '짝이 맞지 않는 if 블록이 있습니다'
    return body


CASES = [c for c in cfg['cases'] if 'svc' not in c or is_on(c['svc'])]
FAQ = [x[:2] for x in cfg['faq'] if len(x) < 3 or is_on(x[2])]
PANS = cfg.get('page_answers', {})  # 서비스·공공기관 '핵심 답변' 박스
SFAQ = [tuple(x) for x in cfg.get('services_faq', [])]


def pills_html():
    items = [x for x in SVC if x['enabled']] + [{'pill': '기타·미정', 'pill_label': '잘 모르겠어요'}]
    return ''.join('<label><input type="checkbox" name="services" value="%s"><span>%s</span></label>' % (
        esc(x['pill']), esc(x.get('pill_label', x['pill']))) for x in items)


def rel_root(name):
    return '../' * P[name]['path'].count('/')


def link(name, root):
    p = P[name]['path']
    if PREVIEW:
        return root + (p + 'index.html' if p else 'index.html')
    return root + p if (root or p) else './'


def case_html(c, root):
    tags = ''.join('<span>%s</span>' % esc(t) for t in c['tags'])
    return ('<article class="case" data-cat="%s"><img class="case-img" src="%sassets/img/%s.svg" width="640" height="400" alt="" loading="lazy">'
            '<div class="case-tags">%s</div><h3>%s</h3><dl><dt>기간</dt><dd>%s</dd><dt>과제</dt><dd>%s</dd></dl>'
            '<p class="case-res">%s</p></article>') % (esc(c['cat']), root, c['img'], tags, esc(c['title']),
                                                       esc(c['period']), esc(c['task']), esc(c['result']))


def faq_html(items):
    return ''.join('<details><summary>%s</summary><p class="a">%s</p></details>' % (esc(q), esc(a)) for q, a in items)


# ---- Q&A 지식센터 (_src/qna.json) ----
QNA = json.load(open(os.path.join(SRC, 'qna.json'), encoding='utf-8'))
QCATS = QNA['cats']
QCAT = dict((c['id'], c) for c in QCATS)
QITEMS = [x for c in QCATS for x in QNA['items'] if x['cat'] == c['id']]  # 분야 순서대로
QBYID = dict((x['id'], x) for x in QITEMS)
QNA_HOME = [next(x for x in QITEMS if x['cat'] == c['id']) for c in QCATS]  # 분야별 대표 글 1개씩
QNA_REVIEWED = QNA.get('reviewed', '')
for x in QITEMS:
    x.setdefault('updated', QNA_REVIEWED)
    c = QCAT[x['cat']]
    P['qna_' + x['id']] = {
        'path': 'qna/%s/' % x['id'], 'nav': '', 'navOn': 'qna', 'parent': 'qna', 'crumb': x['q'],
        'title': '%s | ST&T 지식센터' % x['q'],
        'description': x['a'], 'priority': '0.6', 'og_type': 'article'}


# ---- 서비스 전용 랜딩 페이지 (_src/landings.json) → /{id}/ ----
LPD = json.load(open(os.path.join(SRC, 'landings.json'), encoding='utf-8'))
LPS = LPD['items']
LP_IDS = set(x['id'] for x in LPS)
# 내부 링크: 주제 → 서비스 랜딩(있으면 랜딩, 없으면 서비스 페이지 앵커). 검색최적화(랜딩에 링크 모으기)
SVC_LINK = {'CBAM': ('cbam', 'EU CBAM 대응 컨설팅'), 'ESG': ('esg', 'ESG 경영 컨설팅'), 'AEO 공인': ('aeo', 'AEO 공인 컨설팅'),
            '공급망 Trace': ('services/#svc-trace', '공급망 Trace 대응'), '해외인증': ('services/#svc-global', '해외인증 컨설팅')}
QNA_SVC = {'iso-27001-security': 'iso-27001', 'iso-42001-ai-law': 'iso-42001', 'iso-27701-42001': 'iso-42001',
           'cat:cbam': 'cbam', 'cat:esg': 'esg', 'cat:aeo': 'aeo', 'cat:iso': 'services/#svc-iso',
           'cat:trace': 'services/#svc-trace', 'cat:global': 'services/#svc-global'}
SVC_NAME = {'iso-27001': 'ISO 27001 정보보안 인증 컨설팅', 'iso-42001': 'ISO 42001 AI 경영시스템 인증 컨설팅', 'cbam': 'EU CBAM 대응 컨설팅',
            'esg': 'ESG 경영 컨설팅', 'aeo': 'AEO 공인·갱신심사 컨설팅', 'services/#svc-iso': 'ISO 인증 컨설팅',
            'services/#svc-trace': '공급망 Trace 대응 컨설팅', 'services/#svc-global': '해외인증(UL·CE·FCC·FDA·CPNP) 컨설팅'}


def svc_href(root, key):
    """랜딩 id면 /id/, 서비스 앵커면 services/#.., 그 밖은 그대로."""
    if key in LP_IDS:
        return root + key + '/'
    return root + key

for x in LPS:
    P['lp_' + x['id']] = {'path': x['id'] + '/', 'nav': x.get('menu', ''), 'navOn': 'lp_aeo' if x['id'] == 'aeo' else 'services', 'parent': 'services', 'crumb': x['nav'],
                          'title': x['title'], 'description': x['description'], 'priority': '0.9'}


def lp_href(root, h):
    return root + (h if ('/' in h or '#' in h) else h + '/')


def answer_html(x, wrap=True):
    """핵심 답변 박스(질문 -> 2~3문장 결론) + 근거·기한 표. AI 답변엔진이 인용하기 좋은 구조(GEO)."""
    if not x.get('answer'):
        return ''
    rows = ''.join('<tr><th scope="row">%s</th><td>%s</td><td>%s</td></tr>' % (esc(a), esc(b), esc(c)) for a, b, c in x.get('facts', []))
    facts = ('<div class="ans-facts"><table class="gt-table"><caption class="sr-only">%s 핵심 기준과 일정</caption>'
             '<thead><tr><th scope="col">항목</th><th scope="col">내용</th><th scope="col">근거</th></tr></thead><tbody>%s</tbody></table>'
             '<p class="note">최종 확인 <time datetime="%s">%s</time> · 공개 자료 기준이며 제도와 일정은 바뀔 수 있습니다.</p></div>') % (esc(x.get('nav', '')), rows, esc(x['updated']), esc(x['updated'])) if rows else ''
    body = ('<div class="ans-grid"><div class="q-answer ans-box"><p class="q-label">핵심 답변</p><h2 class="ans-q">%s</h2><p>%s</p></div>%s</div>') % (esc(x['question']), esc(x['answer']), facts)
    return '<div class="sec ans-sec"><div class="wrap">%s</div></div>' % body if wrap else body


def lp_page(x):
    root = '../'
    q = lambda t: t.replace(' ', '%20')
    cta = '%scontact/?interest=%s&amp;ref=lp-%s' % (root, q(x['interest']), x['id'])
    pains = ''.join('<li>%s</li>' % esc(t) for t in x['pains'])
    why = ''.join('<div class="why"><span class="why-n">%02d</span><h3>%s</h3><p>%s</p></div>' % (i + 1, esc(t), esc(d)) for i, (t, d) in enumerate(x['why']))
    steps = ''.join('<li><b>%d</b><div><h3>%s</h3><p>%s</p></div></li>' % (i + 1, esc(t), esc(d)) for i, (t, d) in enumerate(x['steps']))
    dels = ''.join('<li>%s</li>' % esc(t) for t in x['deliverables'])
    qn = ''.join('<a class="q-rc" href="%sqna/%s/"><b>%s</b><span>%s</span></a>' % (root, i, esc(QBYID[i]['q']), esc(QBYID[i]['a'][:70] + '…')) for i in x['qna'] if i in QBYID)
    rel = ''.join('<a href="%s">%s</a>' % (lp_href(root, h), esc(t)) for h, t in x['related'])
    return (
        '<div class="sub-hero lp-hero"><div class="wrap"><nav class="crumbs" aria-label="현재 위치"><a href="%sservices/">서비스</a><span>›</span><span>%s</span></nav>'
        '<p class="eyebrow">%s</p><h1>%s</h1><p class="lead">%s</p>'
        '<div class="cta-row"><a class="btn btn-y btn-lg" href="%s">무료 진단·견적 신청</a><a class="btn btn-line btn-lg" href="%s" target="_blank" rel="noopener">카카오톡 문의</a></div>'
        '<ul class="hero-trust"><li>진단·견적 무료</li><li><a href="%sguarantee/">견적 비교·성과 보장</a></li><li><a href="%sreminder/">심사·규제 기한 사전알림</a></li><li>영업일 1일 이내 회신</li></ul></div></div>'
        '%s'
        '<div class="sec sec-gray"><div class="wrap two"><div><p class="kicker">Check</p><h2>이런 상황이라면 지금 시작할 때입니다</h2><ul class="checks">%s</ul></div>'
        '<div class="cta-card"><h3>우리 회사 상황을<br>먼저 진단해 드립니다</h3><p>현재 문서·데이터 수준과 거래처 요구를 확인해 필요한 범위, 기간, 예상 비용과 받을 수 있는 지원사업을 알려 드립니다.</p><a class="btn btn-y" href="%s">무료 진단 신청</a></div></div></div>'
        '<div class="sec"><div class="wrap"><p class="kicker">Why Now</p><h2>왜 지금인가</h2><div class="grid3">%s</div><p class="note">%s 기준 공개 자료를 바탕으로 정리했습니다. 제도와 일정은 바뀔 수 있습니다.</p></div></div>'
        '<div class="sec sec-gray"><div class="wrap two"><div><p class="kicker">Process</p><h2>ST&amp;T는 이렇게 진행합니다</h2><ol class="gt-steps">%s</ol></div>'
        '<div class="gt-box"><h3>주요 산출물</h3><ul class="gt-list">%s</ul><p class="lp-period"><b>기간</b> %s</p>'
        '<p class="note">문서 초안과 진행 현황은 ST&amp;T 인증 관리 프로그램으로 관리합니다.</p><a class="btn btn-navy btn-block" href="%s">견적 받기</a></div></div></div>'
        '<div class="sec"><div class="wrap"><p class="kicker">Knowledge</p><h2>더 알아보기</h2><div class="lp-qna">%s</div><nav class="lp-rel" aria-label="관련 서비스">%s</nav></div></div>'
        '<div class="sec sec-gray"><div class="wrap narrow"><p class="kicker">FAQ</p><h2>%s 자주 묻는 질문</h2><div class="faq">%s</div></div></div>'
        '<div class="band"><div class="wrap band-in"><p>%s, 범위와 비용부터 무료로 확인하세요.</p><a href="%s" class="btn btn-y">상담 신청하기</a></div></div>'
    ) % (root, esc(x['nav']), esc(x['eyebrow']), x['h1'], esc(x['lead']), cta, esc(C['kakao']), root, root, answer_html(x), pains, cta,
         why, esc(x['updated']), steps, dels, esc(x['period']), cta, qn, rel, esc(x['nav']), faq_html([tuple(f) for f in x['faq']]),
         esc(x['nav']), cta)


def lp_jsonld(name):
    if not name.startswith('lp_'):
        return []
    x = next(y for y in LPS if 'lp_' + y['id'] == name)
    url = SITE + x['id'] + '/'
    page = {'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': x['title'], 'inLanguage': 'ko-KR',
            'dateModified': x['updated'], 'lastReviewed': x['updated'], 'publisher': {'@id': SITE + '#org'},
            'about': {'@id': url + '#service'}}
    if x.get('answer'):
        page['mainEntity'] = {'@type': 'Question', 'name': x['question'], 'acceptedAnswer': {'@type': 'Answer', 'text': x['answer']}}
    return [page, {'@type': 'Service', '@id': url + '#service', 'name': x['service'], 'url': url, 'serviceType': x['service'],
             'description': x['description'], 'keywords': ', '.join(x['keywords']), 'provider': {'@id': SITE + '#org'},
             'areaServed': {'@type': 'Country', 'name': '대한민국'}},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in x['faq']]}]


# ---- 공고·지원사업 (_src/notices.json) ----
NT = json.load(open(os.path.join(SRC, 'notices.json'), encoding='utf-8'))
NCAT = dict((c['id'], c) for c in NT['cats'])
NREG = dict((r['id'], r['name']) for r in NT.get('regions', []))
# 공고 분야 → 관련 서비스 페이지(내부 링크, 검색최적화)
NSVC = {'aeo': ('aeo/', 'AEO 공인 컨설팅'), 'iso': ('services/#svc-iso', 'ISO 인증 컨설팅'), 'esg': ('esg/', 'ESG 경영 컨설팅'),
        'trace': ('services/#svc-trace', '공급망 Trace 대응'), 'cbam': ('cbam/', 'CBAM 신고 대응'),
        'global': ('services/#svc-global', '해외인증 컨설팅'), 'trade': ('diagnosis/', '규제 영향 자가진단')}


def nt_related(x, root):
    href, name = NSVC.get(x['cat'], ('services/', '서비스 안내'))
    out = ['<a href="%s%s">%s</a>' % (root, href, esc(name))]
    q = next((q for q in QITEMS if q['cat'] == x['cat']), None) if x['cat'] in QCAT else None
    if q:
        out.append('<a href="%s%s">%s</a>' % (root, P['qna_' + q['id']]['path'], esc(q['q'])))
    return '<p class="nrel"><b>관련</b>%s</p>' % ''.join(out)
TODAY = datetime.date.today().isoformat()


def _nt_sort(x):
    # 지원사업: 마감 임박 순(마감일 없는 상시·예산소진은 뒤), 공고: 최신 순
    if x['type'] == 'program':
        return (1, x.get('deadline') or '9999', '')
    return (0, '', ''.join(chr(0x10FFFF - ord(ch)) for ch in x['date']))


NITEMS = sorted(NT['items'], key=_nt_sort)
NOTICE_N = sum(1 for x in NITEMS if x['type'] == 'notice')
PROGRAM_N = len(NITEMS) - NOTICE_N


def nt_dot(d):
    return d.replace('-', '.') if d else ''


def nt_card(x, root):
    c = NCAT[x['cat']]
    prog = x['type'] == 'program'
    dl = x.get('deadline') or ''
    dl_txt = x.get('deadline_text') or ''
    if dl:
        when = ('%s %s' % (nt_dot(dl), dl_txt or ('마감' if prog else ''))).strip()
    else:
        when = dl_txt
    cta_q = 'interest=%s&ref=%s' % (c['svc'].replace(' ', '%20'), x['id']) if c['svc'] else 'ref=%s' % x['id']
    cta = '신청 준비 상담' if prog else '대응 상담'
    reg = NREG.get(x.get('region', ''), '')
    return ('<article class="ncard%s" data-type="%s" data-cat="%s" data-region="%s" data-deadline="%s" data-text="%s" id="%s">'
            '<div class="ncard-top"><span class="ntag %s">%s</span>' + ('<span class="nreg">%s</span>' % esc(reg) if reg else '') + '<span class="ncat">%s</span><span class="dday" aria-live="off"></span></div>'
            '<h3>%s</h3><p class="nmeta">%s · %s 게시%s</p>'
            '<p class="nsum">%s</p><div class="npoint"><b>실무 포인트</b><p>%s</p></div>%s'
            '<div class="nfoot"><a class="nsrc" href="%s" target="_blank" rel="noopener nofollow">원문 보기 ↗<small>%s</small></a>'
            '<a class="btn btn-navy btn-sm" href="%scontact/?%s">%s</a></div></article>') % (
        ' is-prog' if prog else '', x['type'], x['cat'], esc(x.get('region', '')), esc(dl), esc(' '.join([x['title'], x['org'], x['summary'], x['point'], c['name'], reg])), esc(x['id']),
        'prog' if prog else 'noti', '지원사업' if prog else '중요 공고', esc(c['name']),
        esc(x['title']), esc(x['org']), nt_dot(x['date']), (' · <b class="nwhen">%s</b>' % esc(when)) if when else '',
        esc(x['summary']), esc(x['point']), nt_related(x, root), esc(x['url']), esc(x['src']), root, cta_q, cta)


def nt_cats_html():
    used = [c for c in NT['cats'] if any(x['cat'] == c['id'] for x in NITEMS)]
    return '<button type="button" class="on" data-c="all">전체 분야</button>' + ''.join(
        '<button type="button" data-c="%s">%s</button>' % (c['id'], esc(c['name'])) for c in used)


def nt_regs_html():
    used = [r for r in NT.get('regions', []) if any(x.get('region') == r['id'] for x in NITEMS)]
    return '<button type="button" class="on" data-r="all">전체 국가</button>' + ''.join(
        '<button type="button" data-r="%s">%s</button>' % (r['id'], esc(r['name'])) for r in used)


def nt_soon_html(root):
    """히어로 오른쪽 '다가오는 일정': 마감일·시행일이 있는 항목을 날짜순으로"""
    ys = sorted([x for x in NITEMS if x.get('deadline') and x['deadline'] >= TODAY], key=lambda x: x['deadline'])[:4]
    return ''.join('<li data-deadline="%s"><a href="#%s"><span class="dday"></span><b>%s</b><em>%s</em></a></li>' % (
        esc(x['deadline']), esc(x['id']), esc(x['title']), nt_dot(x['deadline']) + ' ' + esc(x.get('deadline_text') or '마감')) for x in ys)


def nt_home_html(root):
    """홈 메인: 중요 공고 3건 + 지원사업 3건"""
    # 공고: featured(true) 먼저, 그다음 최신순 3건 / 지원사업: 마감 임박 순 3건
    notes = sorted([x for x in NITEMS if x['type'] == 'notice'], key=lambda x: (bool(x.get('featured')), x['date']), reverse=True)[:3]
    progs = [x for x in NITEMS if x['type'] == 'program' and (not x.get('deadline') or x['deadline'] >= TODAY)][:3]
    out = []
    for x in notes + progs:
        prog = x['type'] == 'program'
        reg = NREG.get(x.get('region', ''), '')
        out.append('<a class="nmini%s" href="%snotices/#%s" data-deadline="%s" data-type="%s"><span class="ncard-top"><span class="ntag %s">%s</span>%s<span class="ncat">%s</span><span class="dday"></span></span>'
                   '<h3>%s</h3><p class="nmeta">%s · %s</p><p class="nsum">%s</p></a>' % (
            ' is-prog' if prog else '', root, esc(x['id']), esc(x.get('deadline') or ''), x['type'], 'prog' if prog else 'noti', '지원사업' if prog else '중요 공고',
            ('<span class="nreg">%s</span>' % esc(reg)) if reg else '', esc(NCAT[x['cat']]['name']),
            esc(x['title']), esc(x['org']), nt_dot(x['date']), esc(x['summary'])))
    return ''.join(out)


def hero_roll_html(root):
    """홈 히어로 롤링 카드: 공고·지원사업 / 지식센터 요약 (클릭하면 아래 섹션으로 이동)"""
    up = sorted([x for x in NITEMS if x.get('deadline') and x['deadline'] >= TODAY], key=lambda x: x['deadline'])[:3]
    li_n = ''.join('<li data-deadline="%s"><a href="#home-notices" data-go="home-notices"><span class="dday"></span><span>%s</span></a></li>' % (
        esc(x['deadline']), esc(x['title'])) for x in up)
    li_q = ''.join('<li><a href="#home-qna" data-go="home-qna"><em>%s</em><span>%s</span></a></li>' % (
        esc(QCAT[x['cat']]['name']), esc(x['q'])) for x in QNA_HOME[:3])
    return (
        '<div class="roll-slide is-on" data-i="0"><p class="hc-t">이번 주 공고·지원사업 <small>%s 업데이트</small></p><ol class="roll-list">%s</ol>'
        '<a class="roll-more" href="#home-notices" data-go="home-notices">공고·지원사업 자세히 보기 ↓</a></div>'
        '<div class="roll-slide" data-i="1"><p class="hc-t">실무 Q&amp;A 지식센터 <small>%d개 질문</small></p><ol class="roll-list roll-q">%s</ol>'
        '<a class="roll-more" href="#home-qna" data-go="home-qna">지식센터 자세히 보기 ↓</a></div>') % (
        nt_dot(NT['updated']), li_n, len(QITEMS), li_q)


def nt_jsonld():
    return [{'@type': 'CollectionPage', '@id': SITE + 'notices/#page', 'url': SITE + 'notices/',
             'name': '수출입 기업 공고·지원사업', 'inLanguage': 'ko-KR', 'dateModified': NT['updated'],
             'mainEntity': {'@type': 'ItemList', 'itemListElement': [
                 {'@type': 'ListItem', 'position': i + 1, 'url': SITE + 'notices/#' + x['id'],
                  'item': {'@type': 'Article', 'headline': x['title'], 'description': x['summary'], 'datePublished': x['date'],
                           'url': SITE + 'notices/#' + x['id'], 'inLanguage': 'ko-KR', 'isBasedOn': x['url'],
                           'about': NCAT[x['cat']]['name'], 'publisher': {'@id': SITE + '#org'}}}
                 for i, x in enumerate(NITEMS)]}}]


# ---- 규제 영향 자가진단 (_src/regcheck.json) ----
RC = json.load(open(os.path.join(SRC, 'regcheck.json'), encoding='utf-8'))
RC_REGS = [r for r in RC['rules'] if r['kind'] != 'opp']


def rc_opts(items, name, typ='checkbox'):
    return ''.join('<label><input type="%s" name="%s" value="%s"><span>%s</span></label>' % (typ, name, esc(x['id']), esc(x['name'])) for x in items)


def rc_table_html(root):
    out = []
    for r in RC['rules']:
        dates = '<br>'.join('%s %s' % (nt_dot(d['d']), esc(d['t'])) for d in r['dates']) or '상시'
        src = ('<a href="%s" target="_blank" rel="noopener nofollow">원문</a>' % esc(r['src'])) if r['src'] else '-'
        qn = ''.join('<a href="%sqna/%s/">%s</a>' % (root, q, esc(QBYID[q]['q'])) for q in r['qna'][:1] if q in QBYID)
        out.append('<tr id="rc-%s"><th scope="row">%s%s</th><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % (
            esc(r['id']), esc(r['name']), ('<small>%s</small>' % qn) if qn else '', esc(r['region']), esc(r['target']), dates, src))
    return ''.join(out)


def rc_data_json(root):
    svc_url = dict((x['pill'], x['url']) for x in SVC)
    d = {'updated': nt_dot(RC['updated']), 'rules': RC['rules'], 'markets': RC['markets'], 'products': RC['products'], 'flags': RC['flags'],
         'qna': dict((q, QBYID[q]['q']) for r in RC['rules'] for q in r['qna'] if q in QBYID),
         'svcUrl': svc_url, 'root': root}
    return json.dumps(d, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')


def rc_jsonld():
    url = SITE + 'diagnosis/'
    return [{'@type': 'WebApplication', '@id': url + '#app', 'name': '수출 규제 영향 자가진단', 'url': url,
             'applicationCategory': 'BusinessApplication', 'operatingSystem': 'Web', 'inLanguage': 'ko-KR',
             'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'},
             'dateModified': RC['updated'], 'publisher': {'@id': SITE + '#org'},
             'description': '수출 지역과 품목을 선택하면 EU CBAM·EUDR·배터리 규정·강제노동 규정, 미국 UFLPA, 중국 수출통제 등 해당 가능 규제와 대응 일정을 보여 주는 무료 자가진단 도구',
             'about': [r['name'] for r in RC_REGS],
             'featureList': ['수출 지역·품목별 해당 규제와 대응 일정 확인', 'AEO·공급망 대응 준비도 체크'] + ['%s(이메일 입력 후 무료): %s' % (t, d) for t, d in report_items('diagnosis')]},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in RC['faq']]}]


# ---- 맞춤 리포트 부분 잠금 (도구 결과는 공개, 상세 리포트만 이메일·회사명 입력 후 공개) ----
REPORTS = {
    'diagnosis': ('맞춤 규제 대응 리포트', [
        ('우선순위 요약', '해당 규제별 대상 가능성, 다음 일정, 착수 권장 시점을 한 표로 정리'),
        ('규제별 점검 체크리스트', '규제마다 지금 확인할 실무 점검 항목(전체 %d개 항목 중 해당분)과 근거 원문'),
        ('분기별 대응 로드맵', '언제 무엇을 시작하고 어느 일정까지 마칠지 분기 단위로 배치'),
        ('바이어 대응 메모', '수출기업이 바이어·원청에 제공해야 하는 자료와 의무 요약'),
    ]),
    'calculator': ('맞춤 인증 로드맵 리포트', [
        ('월별 추진 로드맵', '갭 분석, 문서 작성, 운영 기록, 심사까지 단계별 시작·종료 월'),
        ('인증별 준비 문서 체크리스트', 'ISO 공통 문서와 규격별 필수 기록, AEO 4대 공인기준, 해외인증 서류'),
        ('지원사업 신청 체크', '조건에 맞는 정부·지자체 지원사업과 신청 전 확인할 점'),
        ('취득 이후 유지 일정', '사후심사·갱신심사·정기 자율 평가·등록 갱신 시기'),
    ]),
}


def report_items(kind):
    n = sum(len(r.get('checks', [])) for r in RC['rules']) if kind == 'diagnosis' else 0
    return [(t, (d % n) if '%d' in d else d) for t, d in REPORTS[kind][1]]


def lock_html(kind, root):
    k = 'rc' if kind == 'diagnosis' else 'calc'
    title = REPORTS[kind][0]
    items = ''.join('<li><b>%s</b>%s</li>' % (esc(t), esc(d)) for t, d in report_items(kind))
    return ((
        '<div class="lock" id="%sLock" data-kind="%s"><div class="lock-info"><p class="lock-k">무료 · PDF 저장 · 메일 발송</p>'
        '<p class="lock-t">위 결과로 만든 <b>%s</b> 받기</p><ul class="lock-list">%s</ul></div>'
        '<form class="lock-form" id="%sLockForm" novalidate>'
        '<label class="sr" for="%sLEmail">이메일</label><input id="%sLEmail" type="email" required placeholder="회사 이메일" autocomplete="email" maxlength="200">'
        '<label class="sr" for="%sLCompany">회사명</label><input id="%sLCompany" required maxlength="100" placeholder="회사명" autocomplete="organization">'
        '<input type="text" id="%sLHp" tabindex="-1" autocomplete="off" class="hp" aria-hidden="true">'
        '<label class="cal-agree"><input type="checkbox" id="%sLAgree" required> <span>(필수) 리포트 발송과 상담 안내를 위한 이메일·회사명·진단 조건 수집·이용에 동의합니다. 보유 기간: 수집일로부터 1년. <a href="@ROOT@privacy/" target="_blank">개인정보처리방침</a></span></label>'
        '<label class="cal-agree"><input type="checkbox" id="%sLMkt"> <span>(선택) 매주 수출 규제·지원사업 브리핑 등 광고성 정보 수신에 동의합니다.</span></label>'
        '<button type="submit" class="btn btn-y btn-block" id="%sLBtn">리포트 무료로 받기</button>'
        '<p class="cal-msg" id="%sLMsg" role="status"></p></form>'
        '<div class="lock-done" id="%sLDone" hidden><p class="lock-t">%s가 열렸습니다</p><p>아래 리포트를 확인하고 <b>PDF로 저장</b>하세요. 조건을 바꾸면 리포트도 함께 바뀝니다.</p>'
        '<button type="button" class="btn btn-line btn-sm" id="%sLMail">이 조건으로 메일 다시 받기</button><p class="cal-msg" id="%sLMsg2" role="status"></p></div></div>'
        '<section class="report" id="%sReport" hidden aria-label="%s"></section>'
    ) % (k, kind, esc(title), items, k, k, k, k, k, k, k, k, k, k, k, esc(title), k, k, k, esc(title))).replace('@ROOT@', root)


def report_info_html(kind):
    title = REPORTS[kind][0]
    anchor = '#rc-tool' if kind == 'diagnosis' else '#calc-tool'
    what = '수출 지역·품목을 고른' if kind == 'diagnosis' else '받으려는 인증과 회사 정보를 넣은'
    items = ''.join('<li><b>%s</b><p>%s</p></li>' % (esc(t), esc(d)) for t, d in report_items(kind))
    return ('<div class="sec rep-info" id="report-info"><div class="wrap rep-info-in"><div><p class="kicker">Free Report</p>'
            '<h2>%s에 담기는 내용</h2><p class="body">%s 뒤, 결과 아래에서 이메일과 회사명만 남기면 화면 결과보다 자세한 %s를 바로 열어 PDF로 저장하고 메일로도 받을 수 있습니다. 회원가입은 필요 없습니다.</p>'
            '<a class="btn btn-navy" href="%s">도구로 돌아가기</a></div><ol class="rep-info-list">%s</ol></div></div>') % (
        esc(title), what, esc(title), anchor, items)


# ---- 인증 기간·지원금 계산기 (_src/calc.json) ----
CALC = json.load(open(os.path.join(SRC, 'calc.json'), encoding='utf-8'))


def calc_certs_html():
    out = []
    for g in ('ISO', 'AEO', '해외인증'):
        out.append('<p class="calc-g">%s</p><div class="rc-opts">%s</div>' % (esc(g), ''.join(
            '<label><input type="checkbox" name="c" value="%s"><span>%s</span></label>' % (esc(c['id']), esc(c['name']))
            for c in CALC['certs'] if c['group'] == g)))
    return ''.join(out)


def calc_table_html():
    q, e = CALC['md5']['qms'], CALC['md5']['ems']
    rows, lo = [], 1
    fmt = lambda v: ('%g' % v) + '일'
    for (hi, dq), (_, de) in zip(q, e):
        rows.append('<tr><th scope="row">%s~%s명</th><td>%s</td><td>%s</td><td>%s</td><td>%s</td></tr>' % (
            '{:,}'.format(lo), '{:,}'.format(hi), fmt(dq), fmt(de), fmt(de), fmt(max(1, round(dq / 3 * 2) / 2))))
        lo = hi + 1
    return ''.join(rows)


def calc_periods_html():
    out = []
    for c in CALC['certs']:
        prep = ' / '.join('%d~%d개월' % tuple(p) for p in c['prep']) if c.get('prep') else '-'
        if c['group'] == 'ISO':
            rv, life = '인증기관 1·2단계 심사 약 1개월', '3년, 매년 사후심사'
        elif c['group'] == 'AEO':
            rv, life = '관세청 심사 약 %d~%d개월' % tuple(c['review']), '5년, 매년 정기 자율 평가, 만료 6개월 전까지 갱신 신청'
        else:
            if c.get('seg'):
                prep, rv, life = c['rows'][0][1], '%s 약 %d~%d개월' % ((c['seg'],) + tuple(c['test'])), c['rows'][1][1]
            else:
                prep, rv, life = '설계·부품 사전 검토 권장', '시험·인증 약 %d~%d개월' % tuple(c['test']), '규격 개정·설계 변경 시 재평가'
        out.append('<tr><th scope="row">%s</th><td>%s</td><td>%s</td><td>%s</td></tr>' % (esc(c['name']), prep, rv, life))
    return ''.join(out)


def calc_data_json(root):
    d = dict(CALC)
    d.pop('faq', None)
    d['root'] = root
    d['svcUrl'] = dict((x['pill'], x['url']) for x in SVC)
    d['noticeIds'] = [x['id'] for x in NITEMS]
    d['updated'] = nt_dot(CALC['updated'])
    return json.dumps(d, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')


def calc_jsonld():
    url = SITE + 'calculator/'
    return [{'@type': 'WebApplication', '@id': url + '#app', 'name': '인증 기간·지원금 계산기', 'url': url,
             'applicationCategory': 'BusinessApplication', 'operatingSystem': 'Web', 'inLanguage': 'ko-KR',
             'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'},
             'dateModified': CALC['updated'], 'publisher': {'@id': SITE + '#org'},
             'description': P['calculator']['description'],
             'about': [c['name'] for c in CALC['certs']],
             'featureList': ['ISO·AEO·해외인증 준비 기간과 IAF MD 5 심사일수 계산', '조건에 맞는 정부 지원사업 확인'] + ['%s(이메일 입력 후 무료): %s' % (t, d) for t, d in report_items('calculator')]},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in CALC['faq']]}]


# ---- 규제 캘린더 (regcheck.json 일정 + notices.json 마감일) ----
def cal_events():
    ev, seen = [], set()
    for r in RC['rules']:
        if r['kind'] == 'opp':
            continue
        for d in r['dates']:
            ev.append({'d': d['d'], 'title': '%s: %s' % (r['name'], d['t']), 'name': r['name'], 'what': d['t'],
                       'region': r['region'], 'kind': 'reg', 'desc': r['target'], 'path': 'diagnosis/#rc-' + r['id'], 'src': r['src']})
            seen.add(d['d'])
    for x in NITEMS:
        if not x.get('deadline') or (x['type'] == 'notice' and x['deadline'] in seen):
            continue
        prog = x['type'] == 'program'
        what = x.get('deadline_text') or ('신청 마감' if prog else '시행·기한')
        ev.append({'d': x['deadline'], 'title': x['title'] if what in x['title'] else '%s: %s' % (x['title'], what), 'name': x['title'], 'what': what,
                   'region': NREG.get(x.get('region', ''), '국내'), 'kind': 'prog' if prog else 'notice',
                   'desc': x['summary'], 'path': 'notices/#' + x['id'], 'src': x['url']})
    ev.sort(key=lambda e: (e['d'], e['kind']))
    return ev


CAL = cal_events()
CAL_KIND = {'reg': '규제 일정', 'notice': '공고 기한', 'prog': '지원사업 마감'}


def cal_list_html(root):
    out, cur = [], None
    for e in CAL:
        ym = e['d'][:7]
        if ym != cur:
            if cur:
                out.append('</ol></section>')
            out.append('<section class="cal-m" data-ym="%s"><h2>%s년 %d월</h2><ol>' % (ym, ym[:4], int(ym[5:7])))
            cur = ym
        out.append('<li class="cal-e k-%s%s" data-d="%s" data-kind="%s" data-region="%s"><time datetime="%s"><b>%d</b><small>%s</small></time>'
                   '<div><p class="cal-tag"><span>%s</span><span>%s</span><span class="dday"></span></p><h3><a href="%s%s">%s</a></h3><p class="cal-what">%s</p></div></li>' % (
            e['kind'], ' is-past' if e['d'] < TODAY else '', e['d'], e['kind'], esc(e['region']), e['d'], int(e['d'][8:]),
            '월화수목금토일'[datetime.date.fromisoformat(e['d']).weekday()] + '요일',
            CAL_KIND[e['kind']], esc(e['region']), root, e['path'], esc(e['name']), esc(e['what'])))
    if cur:
        out.append('</ol></section>')
    return ''.join(out)


def cal_regions_html():
    regs = []
    for e in CAL:
        if e['region'] not in regs:
            regs.append(e['region'])
    return '<button type="button" class="on" data-r="all">전체 지역</button>' + ''.join('<button type="button" data-r="%s">%s</button>' % (esc(r), esc(r)) for r in regs)


def ics_text():
    def fold(line):
        b, out = line.encode('utf-8'), []
        while len(b) > 74:
            cut = 74
            while (b[cut] & 0xC0) == 0x80:
                cut -= 1
            out.append(b[:cut].decode('utf-8'))
            b = b[cut:]
        out.append(b.decode('utf-8'))
        return '\r\n '.join(out)

    def tx(t):
        return t.replace('\\', '\\\\').replace(';', '\\;').replace(',', '\\,').replace('\n', '\\n')
    stamp = NT['updated'].replace('-', '') + 'T000000Z'
    L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//ST&T//Export Regulation Calendar//KO', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
         'X-WR-CALNAME:ST&T 수출 규제·지원사업 캘린더', 'X-WR-TIMEZONE:Asia/Seoul',
         'X-WR-CALDESC:수출입 기업이 챙겨야 할 EU·미국·중국 규제 시행일과 정부 지원사업 마감일 (stnt.co.kr)',
         'REFRESH-INTERVAL;VALUE=DURATION:P1D', 'X-PUBLISHED-TTL:P1D']
    for e in CAL:
        d = e['d'].replace('-', '')
        nxt = (datetime.date.fromisoformat(e['d']) + datetime.timedelta(days=1)).strftime('%Y%m%d')
        uid = hashlib.md5((e['d'] + e['title']).encode('utf-8')).hexdigest()[:16] + '@stnt.co.kr'
        L += ['BEGIN:VEVENT', 'UID:' + uid, 'DTSTAMP:' + stamp, 'DTSTART;VALUE=DATE:' + d, 'DTEND;VALUE=DATE:' + nxt,
              fold('SUMMARY:' + tx(e['title'] if e['title'].startswith((e['region'], '[')) else '[%s] %s' % (e['region'], e['title']))),
              fold('DESCRIPTION:' + tx('%s\n자세히: %s%s\n원문: %s\n— ST&T 수출입 기업 인증·컨설팅 %scontact/' % (e['desc'], SITE, e['path'], e['src'] or '-', SITE))),
              fold('URL:' + SITE + e['path']), 'TRANSP:TRANSPARENT',
              'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + tx(e['name'][:60]), 'TRIGGER:-P7D', 'END:VALARM', 'END:VEVENT']
    L.append('END:VCALENDAR')
    return '\r\n'.join(fold(l) if not l.startswith(('SUMMARY', 'DESCRIPTION:', 'URL')) else l for l in L) + '\r\n'


def cal_json():
    return json.dumps({'updated': NT['updated'], 'site': SITE, 'events': [dict(e, url=SITE + e['path']) for e in CAL],
                       'notices': [{'id': x['id'], 'type': x['type'], 'title': x['title'], 'summary': x['summary'], 'date': x['date'],
                                    'deadline': x.get('deadline', ''), 'url': SITE + 'notices/#' + x['id']} for x in NITEMS]},
                      ensure_ascii=False, indent=1)


def cal_jsonld():
    url = SITE + 'calendar/'
    return [{'@type': 'CollectionPage', '@id': url + '#page', 'url': url, 'name': '수출 규제·지원사업 캘린더', 'inLanguage': 'ko-KR',
             'dateModified': NT['updated'], 'publisher': {'@id': SITE + '#org'},
             'mainEntity': {'@type': 'ItemList', 'itemListElement': [
                 {'@type': 'ListItem', 'position': i + 1, 'name': '%s %s' % (e['d'], e['title']), 'url': SITE + e['path']}
                 for i, e in enumerate(x for x in CAL if x['d'] >= TODAY)]}}]


# ---- 인증 만료·심사 일정 알림 (/reminder/, _src/reminder.json) ----
RM = json.load(open(os.path.join(SRC, 'reminder.json'), encoding='utf-8'))


def rm_certs_html():
    return ''.join('<p class="calc-g">%s</p><div class="rc-opts">%s</div>' % (esc(g), ''.join(
        '<label><input type="checkbox" name="rc" value="%s"><span>%s</span></label>' % (esc(c['id']), esc(c['name']))
        for c in RM['certs'] if c['g'] == g)) for g in RM['groups'])


def rm_rules_html():
    return ''.join('<tr><th scope="row">%s</th><td>%s</td><td>%s</td><td>%s</td></tr>' % tuple(esc(v) for v in r) for r in RM['rules'])


def rm_public():
    """브라우저(app.js)와 Apps Script 알림 메일이 함께 읽는 공개 데이터 (/reminder.json)"""
    return {'updated': RM['updated'], 'certs': RM['certs'], 'inputs': RM['inputs'], 'prep': RM['prep'], 'fixed': RM['fixed']}


def rm_jsonld():
    url = SITE + 'reminder/'
    return [{'@type': 'WebApplication', '@id': url + '#app', 'name': '인증 만료·심사 일정 알림', 'url': url,
             'applicationCategory': 'BusinessApplication', 'operatingSystem': 'Web', 'inLanguage': 'ko-KR',
             'isAccessibleForFree': True, 'offers': {'@type': 'Offer', 'price': '0', 'priceCurrency': 'KRW'},
             'dateModified': RM['updated'], 'publisher': {'@id': SITE + '#org'},
             'description': P['reminder']['description'],
             'about': [c['name'] + ' ' + c['full'] for c in RM['certs']],
             'featureList': ['%s: %s (알림: %s)' % (r[0], r[1], r[2]) for r in RM['rules']] +
                            ['캘린더 파일(.ics) 저장, 알림 시점 포함', '이메일 알림(회원가입 없음, 언제든 해지)'],
             'citation': [u for _, u in RM['src']]},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in RM['faq']]}]


# ---- 무료 자료실 (/resources/) ----
def _pdf_pages(f):
    try:
        return len(re.findall(rb'/Type\s*/Page[^s]', open(f, 'rb').read()))
    except OSError:
        return 0


RES_PAGES = _pdf_pages(os.path.join(ROOT, 'assets', 'docs', 'stt-2027-export-regulation-checklist.pdf'))


def res_jsonld():
    url = SITE + 'resources/'
    return [{'@type': 'CollectionPage', '@id': url + '#page', 'url': url, 'name': 'ST&T 무료 자료실', 'inLanguage': 'ko-KR',
             'publisher': {'@id': SITE + '#org'}, 'mainEntity': {
                 '@type': 'DigitalDocument', 'name': '2027 수출 규제 대응 체크리스트', 'encodingFormat': 'application/pdf',
                 'inLanguage': 'ko-KR', 'numberOfPages': RES_PAGES, 'dateModified': RC['updated'], 'isAccessibleForFree': True,
                 'image': SITE + 'assets/img/checklist-cover.png', 'author': {'@id': SITE + '#org'},
                 'about': [r['name'] for r in RC['rules'] if r['kind'] == 'reg'],
                 'description': 'EU CBAM·EUDR·배터리 규정·강제노동 규정, 미국 UFLPA, 중국 수출통제 등 수출 규제 일정과 규제별 점검 항목, 업종별 우선순위, 지원사업을 정리한 무료 PDF 체크리스트'}}]


# ---- 업종별 랜딩 (_src/industries.json) ----
IND = json.load(open(os.path.join(SRC, 'industries.json'), encoding='utf-8'))
CALC_BY = dict((c['id'], c) for c in CALC['certs'])


def _any(a, b):
    return any(x in b for x in (a or []))


def rc_match(w, m, p, f):
    if w.get('m') and not _any(w['m'], m):
        return False
    if 'p' in w and 'f' in w:
        return _any(w['p'], p) or _any(w['f'], f)
    if 'p' in w:
        return _any(w['p'], p)
    if 'f' in w:
        return _any(w['f'], f)
    return True


def rc_short(r):
    m = re.search(r'\(([A-Za-z]{2,})\)', r['name'])
    return m.group(1) if m else re.sub(r'\(.*?\)', '', r['name']).replace('EU ', '').replace('미국 ', '').replace('중국 ', '').strip()


def ind_rules(x):
    m = ['eu', 'us', 'cn']
    out = []
    for r in RC['rules']:
        if r['kind'] == 'opp' or not rc_match(r['when'], m, x['products'], x['flags']):
            continue
        hi = r['kind'] == 'reg' and 'hi' in r and rc_match(r['hi'], m, x['products'], x['flags'])
        out.append((r, 'hi' if hi else ('info' if r['kind'] == 'info' else 'mid')))
    order = {'hi': 0, 'mid': 1, 'info': 2}
    return sorted(out, key=lambda t: order[t[1]])


for x in IND['items']:
    P['ind_' + x['id']] = {
        'path': 'industry/%s/' % x['id'], 'nav': '', 'navOn': 'diagnosis', 'parent': 'industry', 'crumb': x['name'],
        'title': '%s 수출 기업 규제·인증 가이드 | %s 대응 | ST&T' % (x['name'], x['kw']),
        'description': '%s 수출 기업이 챙길 규제와 인증: %s. 바이어 요구사항, 대응 일정, 필요한 인증과 지원사업을 정리했습니다.' % (
            x['name'], ', '.join(r['name'] for r, _ in ind_rules(x)[:5])),
        'priority': '0.7', 'og_type': 'article'}


def ind_card(x, root):
    regs = [r['name'].split('(')[0] for r, lv in ind_rules(x) if lv != 'info'][:4]
    return '<a class="ind-card" href="%sindustry/%s/"><h2>%s</h2><p>%s</p><ul>%s</ul><span class="qcard-more">가이드 보기</span></a>' % (
        root, x['id'], esc(x['name']), esc(x['lead']), ''.join('<li>%s</li>' % esc(n) for n in regs))


def ind_page(x):
    root = '../../'
    rules = ind_rules(x)
    lv_txt = {'hi': '직접 대상 가능성 높음', 'mid': '확인 필요', 'info': '관세 동향 참고'}
    diag_q = 'm=eu,us,cn&p=%s%s' % (','.join(x['products']), ('&f=' + ','.join(x['flags'])) if x['flags'] else '')
    calc_q = 'c=%s&e=50&r=1' % ','.join(x['certs'])
    asks = ''.join('<div class="ind-ask"><b>%s</b><p>%s</p></div>' % (esc(a), esc(b)) for a, b in x['asks'])
    regs = ''.join(
        '<article class="rc-card lv-%s"><div class="rc-card-top"><span class="rc-lv">%s</span><span class="rc-reg">%s</span></div><h3>%s</h3>'
        '<p class="rc-d">%s</p>%s<div class="rc-links">%s<a class="rc-src" href="%s" target="_blank" rel="noopener nofollow">원문 ↗</a></div></article>' % (
            lv, lv_txt[lv], esc(r['region']), esc(r['name']), esc(r['duty']),
            ('<ul class="rc-dates">%s</ul>' % ''.join('<li><time datetime="%s">%s</time> %s</li>' % (d['d'], nt_dot(d['d']), esc(d['t'])) for d in r['dates'])) if r['dates'] else '<p class="rc-always">시행 중(상시 적용)</p>',
            ''.join('<a href="%sqna/%s/">%s</a>' % (root, q, esc(QBYID[q]['q'])) for q in r['qna'][:1] if q in QBYID) +
            (('<a href="%s">%s</a>' % (svc_href(root, SVC_LINK[r['svc']][0]), esc(SVC_LINK[r['svc']][1]))) if r.get('svc') in SVC_LINK else ''),
            esc(r['src'] or SITE)) for r, lv in rules)
    cert_href = lambda a: (root + a + '/') if a in LP_IDS else (root + 'aeo/') if a == 'svc-aeo' else (root + 'services/#' + a)
    certs = ''.join('<div class="ind-cert"><b>%s</b><p>%s</p><a href="%s">%s 컨설팅 보기</a></div>' % (
        esc(c['name']),
        ('준비 %d~%d개월(문서 일부 보유 기준)' % tuple(c['prep'][1])) if c.get('prep') else ('%s 약 %d~%d개월' % ((c.get('seg') or '시험·인증',) + tuple(c['test']))),
        cert_href(c['anchor']), esc(c['name'].split('(')[0].strip())) for c in (CALC_BY[i] for i in x['certs'] if i in CALC_BY))
    groups = set(CALC_BY[i]['group'] for i in x['certs'] if i in CALC_BY)
    sup = ''.join('<li><b>%s</b> %s</li>' % (esc(s_['name']), esc(s_['desc'])) for s_ in CALC['support'] if not s_.get('region') and set(s_['for']) & groups)
    steps = ''.join('<li><b>%02d</b><p>%s</p></li>' % (i + 1, esc(t)) for i, t in enumerate(x['steps']))
    others = ''.join('<a href="%sindustry/%s/">%s</a>' % (root, y['id'], esc(y['name'])) for y in IND['items'] if y['id'] != x['id'])
    return (
        '<div class="sub-hero rc-hero"><div class="wrap rc-hero-in"><div>'
        '<nav class="crumbs" aria-label="현재 위치"><a href="%sindustry/">업종별 가이드</a><span>›</span><span>%s</span></nav>'
        '<h1>%s 수출 기업 규제·인증 가이드</h1><p class="lead">%s</p><p class="rc-basis">%s 기준 · 공식 자료 반영</p></div>'
        '<div class="rc-jump"><a class="on" href="%sdiagnosis/?%s#rc-tool"><b>1</b>우리 회사 규제 진단<small>%s 기준으로 미리 선택해 둠</small></a>'
        '<a href="%scalculator/?%s#calc-tool"><b>2</b>인증 기간·지원금 계산<small>%s 기업이 많이 받는 인증</small></a>'
        '<a href="%scontact/?interest=%s&diag=%s"><b>3</b>무료 상담 신청<small>업종 상황을 남기면 1일 이내 연락</small></a></div>'
        '</div></div>'
        '<div class="sec"><div class="wrap"><p class="kicker">Buyer Requirements</p><h2>바이어·원청이 요구하는 것</h2><div class="ind-asks">%s</div></div></div>'
        '<div class="sec sec-gray"><div class="wrap"><p class="kicker">Regulations</p><h2>%s 수출 기업이 챙길 규제와 일정</h2>'
        '<p class="body">EU·미국·중국 수출 기준입니다. 관세 항목은 동향 참고용이며 세율·적용 여부는 관세 전문가에게 확인하세요. 일정은 <a href="%scalendar/">규제 캘린더</a>로 구독할 수 있습니다.</p>'
        '<div class="rc-cards">%s</div></div></div>'
        '<div class="sec"><div class="wrap ind-two"><div><p class="kicker">Certifications</p><h2>많이 준비하는 인증</h2><div class="ind-certs">%s</div>'
        '<a class="link-more" href="%scalculator/?%s">우리 회사 기준으로 기간·지원금 계산하기</a></div>'
        '<div><p class="kicker">Roadmap</p><h2>대응 순서</h2><ol class="ind-steps">%s</ol>%s</div></div></div>'
        '<div class="sec sec-gray"><div class="wrap"><p class="kicker">FAQ</p><h2>%s 수출 기업 자주 묻는 질문</h2><div class="faq">%s</div>'
        '<p class="ind-others">다른 업종 가이드: %s</p></div></div>'
    ) % (root, esc(x['name']), esc(x['name']), esc(x['lead']), nt_dot(IND['updated']),
         root, diag_q, esc(x['short']), root, calc_q, esc(x['short']),
         root, quote_(next((r['svc'] for r, lv in rules if r['svc']), '공급망 Trace')), quote_('업종 가이드: ' + x['name']),
         asks, esc(x['name']), root, regs, certs, root, calc_q, steps,
         ('<div class="ind-sup"><p class="q-label">활용할 수 있는 지원사업</p><ul>%s</ul><a href="%snotices/">최신 공고 보기</a></div>' % (sup, root)) if sup else '',
         esc(x['name']), faq_html(x['faq']), others)


def quote_(t):
    from urllib.parse import quote
    return quote(t)


def ind_jsonld(name):
    if name == 'industry':
        return [{'@type': 'CollectionPage', '@id': SITE + 'industry/#page', 'url': SITE + 'industry/', 'name': '업종별 수출 규제·인증 가이드',
                 'inLanguage': 'ko-KR', 'mainEntity': {'@type': 'ItemList', 'itemListElement': [
                     {'@type': 'ListItem', 'position': i + 1, 'name': x['name'], 'url': SITE + 'industry/%s/' % x['id']} for i, x in enumerate(IND['items'])]}}]
    if name.startswith('ind_'):
        x = next(y for y in IND['items'] if y['id'] == name[4:])
        url = SITE + 'industry/%s/' % x['id']
        return [{'@type': 'Article', '@id': url + '#article', 'mainEntityOfPage': url, 'headline': '%s 수출 기업 규제·인증 가이드' % x['name'],
                 'description': x['lead'], 'inLanguage': 'ko-KR', 'datePublished': IND['updated'], 'dateModified': IND['updated'],
                 'author': {'@id': SITE + '#org'}, 'publisher': {'@id': SITE + '#org'}, 'image': SITE + 'assets/img/og.png',
                 'about': [r['name'] for r, _ in ind_rules(x)]},
                {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in x['faq']]}]
    return []


def md(text):
    """qna.json 본문 간이 문법: '## 소제목', '- 목록', 빈 줄 문단, **굵게**"""
    out, ul = [], []

    def inline(t):
        return re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', esc(t))

    def flush():
        if ul:
            out.append('<ul>%s</ul>' % ''.join('<li>%s</li>' % inline(i) for i in ul))
            del ul[:]
    for line in text.split('\n'):
        line = line.strip()
        if line.startswith('- '):
            ul.append(line[2:])
            continue
        flush()
        if line.startswith('## '):
            out.append('<h2>%s</h2>' % inline(line[3:]))
        elif line:
            out.append('<p>%s</p>' % inline(line))
    flush()
    return ''.join(out)


def qna_ask_link(root, cat=None):
    q = '?mode=q'
    if cat:
        q += '&interest=' + QCAT[cat]['svc'].replace(' ', '%20')
    return '%scontact/%s' % (root, q)


def qna_card(x, root):
    c = QCAT[x['cat']]
    return ('<a class="qcard" href="%sqna/%s/" data-cat="%s" data-text="%s"><span class="qcard-cat">%s</span>'
            '<h3>%s</h3><p>%s</p><span class="qcard-more">답변 보기</span></a>') % (
        root, x['id'], x['cat'], esc(x['q'] + ' ' + x['a']), esc(c['name']), esc(x['q']), esc(x['a']))


def qna_cats_html(root):
    n = lambda cid: sum(1 for x in QITEMS if x['cat'] == cid)
    btns = '<button type="button" class="on" data-f="all">전체 <i>%d</i></button>' % len(QITEMS)
    btns += ''.join('<button type="button" data-f="%s" title="%s">%s <i>%d</i></button>' % (
        c['id'], esc(c['desc']), esc(c['name']), n(c['id'])) for c in QCATS)
    return btns


def qna_svc_html(x, root):
    key = QNA_SVC.get(x['id']) or QNA_SVC.get('cat:' + x['cat'])
    if not key:
        return ''
    return ('<p class="q-svc">이 주제를 우리 회사 상황에 맞춰 준비하려면 <a href="%s">%s</a> 안내를 확인하세요. '
            '범위·기간·예상 비용은 무료 진단에서 알려 드립니다.</p>') % (svc_href(root, key), esc(SVC_NAME[key]))


def qna_article(x):
    root = '../../'
    c = QCAT[x['cat']]
    refs = ''.join('<li><a href="%s" target="_blank" rel="noopener">%s</a></li>' % (esc(u), esc(t)) for t, u in x.get('refs', []))
    rel = [QBYID[i] for i in x.get('related', []) if i in QBYID]
    same = [y for y in QITEMS if y['cat'] == x['cat'] and y['id'] != x['id'] and y not in rel]
    li = lambda ys: ''.join('<li><a href="%sqna/%s/">%s</a></li>' % (root, y['id'], esc(y['q'])) for y in ys)
    return (
        '<div class="sub-hero q-hero"><div class="wrap">'
        '<nav class="crumbs" aria-label="현재 위치"><a href="%sqna/">지식센터</a><span>›</span><a href="%sqna/?cat=%s">%s</a></nav>'
        '<h1>%s</h1><p class="q-meta">%s · 최종 검토 %s</p></div></div>'
        '<div class="sec q-sec"><div class="wrap q-layout"><article class="q-article">'
        '<div class="q-answer"><p class="q-label">핵심 답변</p><p>%s</p></div>'
        '<div class="q-body">%s</div>'
        '<div class="q-tip"><p class="q-label">실무 포인트</p><p>%s</p></div>'
        '%s%s'
        '<p class="q-note">이 글은 최종 검토일 기준 공개 자료를 바탕으로 한 일반 정보입니다. 제도와 기준은 바뀔 수 있으며, 우리 회사에 맞는 판단은 상담에서 자료를 바탕으로 안내해 드립니다.</p>'
        '</article><aside class="q-side">'
        '<div class="q-ask"><p class="q-label">%s 질문하기</p><p>비슷한 고민이 있으신가요? 상황을 남겨 주시면 담당 컨설턴트가 영업일 1일 이내에 답변드립니다.</p>'
        '<a class="btn btn-y btn-block" href="%s">질문 남기기</a><a class="q-ask-sub" href="%s" target="_blank" rel="noopener">카카오톡으로 묻기</a></div>'
        '%s%s%s%s<a class="link-more" href="%sqna/">지식센터 전체 보기</a></aside></div></div>'
    ) % (root, root, c['id'], esc(c['name']), esc(x['q']), esc(c['name']), esc(x['updated']),
         esc(x['a']), md(x['body']), esc(x['tip']), qna_svc_html(x, root),
         ('<div class="q-refs"><p class="q-label">참고 자료</p><ul>%s</ul></div>' % refs) if refs else '',
         esc(c['name']), qna_ask_link(root, x['cat']), esc(C['kakao']),
         ('<div class="q-rel"><p class="q-label">함께 보면 좋은 글</p><ul>%s</ul></div>' % li(rel)) if rel else '',
         ('<div class="q-rel"><p class="q-label">%s 다른 질문</p><ul>%s</ul></div>' % (esc(c['name']), li(same))) if same else '',
         ('<a class="q-rc" href="%scalculator/"><b>인증 기간·지원금 계산하기</b><span>받으려는 인증과 직원 수로 준비 기간, 심사일수, 지원사업을 바로 확인</span></a>' % root) if x['cat'] in ('iso', 'aeo', 'global') else '',
         ('<a class="q-rc" href="%sdiagnosis/"><b>우리 회사도 대상일까?</b><span>수출 지역·품목만 고르면 해당 규제와 일정을 1분 만에 확인</span></a>' % root) if any(x['id'] in r['qna'] for r in RC['rules'] if r['kind'] == 'reg') else '',
         root)


def qna_jsonld(name):
    org = {'@id': SITE + '#org'}
    if name == 'qna':
        return [
            {'@type': 'CollectionPage', '@id': SITE + 'qna/#page', 'url': SITE + 'qna/', 'name': 'ST&T 실무 Q&A 지식센터',
             'inLanguage': 'ko-KR', 'publisher': org, 'about': [c['name'] for c in QCATS],
             'mainEntity': {'@type': 'ItemList', 'numberOfItems': len(QITEMS), 'itemListElement': [
                 {'@type': 'ListItem', 'position': i + 1, 'url': SITE + 'qna/%s/' % x['id'], 'name': x['q']}
                 for i, x in enumerate(QITEMS)]}},
            {'@type': 'FAQPage', 'mainEntity': [
                {'@type': 'Question', 'name': x['q'], 'acceptedAnswer': {'@type': 'Answer', 'text': x['a'], 'url': SITE + 'qna/%s/' % x['id']}}
                for x in QITEMS]}]
    if name.startswith('qna_'):
        x = QBYID[name[4:]]
        url = SITE + 'qna/%s/' % x['id']
        return [
            {'@type': 'Article', '@id': url + '#article', 'mainEntityOfPage': url, 'headline': x['q'],
             'description': x['a'], 'inLanguage': 'ko-KR', 'articleSection': QCAT[x['cat']]['name'],
             'datePublished': x.get('published', x['updated']), 'dateModified': x['updated'],
             'author': org, 'publisher': org, 'image': SITE + 'assets/img/og.png',
             'citation': [u for _, u in x.get('refs', [])]},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': x['q'],
                                                 'acceptedAnswer': {'@type': 'Answer', 'text': x['a']}}]}]
    return []


def jsonld(name):
    org = {
        '@type': ['Organization', 'ProfessionalService'],
        '@id': SITE + '#org',
        'name': C['name'], 'legalName': C.get('legalName', C['name']), 'taxID': C['bizNo'],
        'alternateName': [C['brand'], C['nameEn'], '에스티앤티', C.get('legalName', ''), 'STNT'],
        'disambiguatingDescription': 'ISO 인증(정보보안 27001·AI 42001 포함)·ESG·EU CBAM·공급망 Trace 컨설팅 회사로 수출입 기업 전문이며 공공기관·전 업종 ISO 컨설팅도 수행(사업자등록번호 %s, stnt.co.kr). 동일·유사 상호의 다른 회사와 무관합니다.' % C['bizNo'],
        'url': SITE, 'logo': SITE + 'assets/img/logo.png', 'image': SITE + 'assets/img/og.png',
        'description': cfg.get('org_description', P['home']['description']),
        'slogan': C['nameEn'], 'areaServed': {'@type': 'Country', 'name': '대한민국'},
        'knowsAbout': ['ISO 인증 컨설팅', 'ISO 인증 사후관리·사후심사 대응', '정보보안 ISO 27001', 'AI 경영시스템 ISO 42001', '공공기관 ESG 컨설팅', '부패방지경영시스템 ISO 37001', '수출입 기업 컨설팅'] + [k for x in SVC if x['enabled'] for k in x['keywords']],
        'hasOfferCatalog': {'@type': 'OfferCatalog', 'name': 'ST&T ' + cfg['positioning'], 'itemListElement': [
            {'@type': 'Offer', 'itemOffered': {'@type': 'Service', 'name': x['name'], 'description': x['summary'],
                                               'url': SITE + x['url']}}
            for x in SVC if x['enabled']] + ([{'@type': 'Offer', 'itemOffered': {'@id': SITE + 'care/#service'}}] if 'care' in P else [])},
    }
    same = [u for _, _, u in CHANNELS]
    if C.get('kakao'):
        same.append(C['kakao'].replace('/chat', ''))
    if same:
        org['sameAs'] = same
    if C.get('confirmed'):
        org.update({'telephone': C['tel'], 'email': C['email']})  # 대표자명·주소는 게시하지 않음 (대표님 지시)
        org['contactPoint'] = [{'@type': 'ContactPoint', 'contactType': 'customer service', 'telephone': '+82-' + C['tel'].lstrip('0'),
                                'email': C['email'], 'areaServed': 'KR', 'availableLanguage': ['ko', 'en'],
                                'hoursAvailable': {'@type': 'OpeningHoursSpecification', 'dayOfWeek': ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], 'opens': '09:00', 'closes': '18:00'},
                                'url': SITE + 'contact/'}]
    graph = [org, {'@type': 'WebSite', '@id': SITE + '#site', 'url': SITE, 'name': C['brand'], 'inLanguage': 'ko-KR',
                   'publisher': {'@id': SITE + '#org'}}]
    if name != 'home':
        crumbs = [('홈', SITE)]
        if P[name].get('parent'):
            par = P[P[name]['parent']]
            crumbs.append((par['nav'], SITE + par['path']))
        crumbs.append((P[name].get('crumb') or P[name]['nav'] or P[name]['title'].split(' |')[0], SITE + P[name]['path']))
        graph.append({'@type': 'BreadcrumbList', 'itemListElement': [
            {'@type': 'ListItem', 'position': i + 1, 'name': n, 'item': u} for i, (n, u) in enumerate(crumbs)]})
    graph += qna_jsonld(name)
    if name == 'notices':
        graph += nt_jsonld()
    if name == 'diagnosis':
        graph += rc_jsonld()
    if name == 'calculator':
        graph += calc_jsonld()
    if name == 'calendar':
        graph += cal_jsonld()
    if name == 'reminder':
        graph += rm_jsonld()
    if name == 'resources':
        graph += res_jsonld()
    if name == 'guarantee':
        graph += guar_jsonld()
    if name == 'public':
        graph += pub_jsonld()
    graph += page_ans_jsonld(name)
    if name == 'services' and SFAQ:
        graph.append({'@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in SFAQ]})
    if name == 'care':
        graph += care_jsonld()
    graph += ind_jsonld(name)
    graph += lp_jsonld(name)
    if name == 'home':
        graph += tools_jsonld() + shop_jsonld()
    if name in ('faq', 'home'):
        items = FAQ if name == 'faq' else FAQ[:4]
        graph.append({'@type': 'FAQPage', 'mainEntity': [
            {'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in items]})
    data = json.dumps({'@context': 'https://schema.org', '@graph': graph}, ensure_ascii=False, indent=1)
    return '<script type="application/ld+json">\n' + data.replace('</', '<\\/') + '\n</script>'


# ---- 인증 케어(ISO 사후관리 구독) _src/care.json ----
CARE = json.load(open(os.path.join(SRC, 'care.json'), encoding='utf-8'))
CFAQ = [tuple(x) for x in CARE['faq']]


def care_secs_html():
    rows = []
    for sid, sx in CARE['sections'].items():
        stds = [x['name'] for x in CARE['standards'] if sid in x['sections']]
        rows.append('<tr><td>%s</td><td><b>%s</b></td><td>%s</td><td>%s</td><td>%s</td></tr>' % (
            esc(sx['form']), esc(sx['title']), esc(sx['clause']), esc(', '.join(f['label'] for f in sx['fields'] if f.get('req')) or sx['fields'][0]['label']),
            '공통' if len(stds) == len(CARE['standards']) else esc(', '.join(stds))))
    return ''.join(rows)


def care_tasks_html():
    def when(t):
        if 'rel' in t:
            return '심사 %d일 전' % -t['rel']
        if 'quarter' in t:
            return '분기 마감 후 %d일' % t['quarter']
        if 'half' in t:
            return '반기 마감 후 %d일' % t['half']
        return '매년 %d월 %d일' % tuple(t['cal'])
    return ''.join('<li><span>%s</span><b>%s</b><small>%s · 근거 %s</small></li>' % (esc(when(t)), esc(t['title']), esc(t['form']), esc(t['basis'])) for t in CARE['tasks'])


CARE_LIVE = bool(cfg.get('care_api_url')) and cfg.get('care_open', True) is not False  # 서버 주소가 있어도 care_open=false 면 시험 운영(사전 신청 유지)  # 인증 케어 서버(Apps Script) 연결 전에는 가입 대신 사전 신청


if not CARE_LIVE and 'care' in P:  # 오픈 전에는 검색 결과·AI 답변에도 '사전 신청'으로 보이게
    P['care']['description'] = P['care']['description'].replace('14일 무료 체험.', '정식 오픈 사전 신청 접수 중.')


def care_join(root):
    return ('%smy/?signup=1&amp;care=1' % root, '14일 무료 체험 시작') if CARE_LIVE else ('%scontact/?type=care' % root, '정식 오픈 사전 신청')


def care_plans_html(root):
    return ''.join('<div class="care-plan%s">%s<h3>%s</h3><p class="care-price"><b>%s</b>원<small> / 월</small></p><p class="care-year">연간 %s원 (2개월 할인)</p><ul>%s</ul>'
                   '<a class="btn %s btn-block" href="%s">%s</a></div>' % ((
                       ' hot' if x.get('tag') else '', '<span class="care-tag">%s</span>' % esc(x['tag']) if x.get('tag') else '', esc(x['name']),
                       '{:,}'.format(x['month']), '{:,}'.format(x['year']), ''.join('<li>%s</li>' % esc(t) for t in x['pts']),
                       'btn-y' if x.get('tag') else 'btn-navy') + care_join(root)) for x in CARE['plans'])


def care_jsonld():
    return [{'@type': 'Service', '@id': SITE + 'care/#service', 'name': 'ST&T 인증 케어 - ISO 인증 사후관리 구독 서비스', 'url': SITE + 'care/',
             'serviceType': ['ISO 인증 사후관리', 'ISO 사후심사·갱신심사 준비', '경영시스템 기록 관리'],
             'description': P['care']['description'], 'provider': {'@id': SITE + '#org'}, 'areaServed': {'@type': 'Country', 'name': '대한민국'},
             'audience': {'@type': 'BusinessAudience', 'audienceType': 'ISO 인증 보유 중소·중견기업'},
             'hasOfferCatalog': {'@type': 'OfferCatalog', 'name': '인증 케어 요금제', 'itemListElement': [
                 {'@type': 'Offer', 'name': x['name'], 'description': ', '.join(x['pts']), 'url': SITE + 'care/#pricing',
                  'priceSpecification': {'@type': 'UnitPriceSpecification', 'price': x['month'], 'priceCurrency': 'KRW', 'unitText': '월', 'valueAddedTaxIncluded': False}}
                 for x in CARE['plans']]}},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in CFAQ]}]


TOOLS = [('reminder', '인증 만료·심사 일정 알림', 'ISO 사후심사·갱신, AEO 정기 자율 평가 기한 자동 계산·메일 알림'),
         ('diagnosis', '규제 영향 자가진단', '수출 지역·품목으로 해당 규제·일정 확인, 맞춤 리포트 PDF'),
         ('calculator', '인증 기간·지원금 계산기', 'ISO·해외인증·AEO 기간·지원사업, 월별 로드맵 PDF'),
         ('calendar', '규제·지원사업 캘린더', '시행일·마감일을 캘린더·메일로 구독'),
         ('industry', '업종별 가이드', '자동차 부품부터 화장품·식품까지 8개 업종'),
         ('resources', '무료 자료실(PDF)', '2027 수출 규제 대응 체크리스트')]

# 홈 '무료 도구' 섹션에서 크게 보여 줄 도구 (나머지는 작은 카드)
TOOL_FEAT = {
    'reminder': {'tag': '자동 알림', 'lead': '인증서 날짜 하나만 넣으면 놓치기 쉬운 심사·신고 기한을 계산하고, 기한 전에 메일로 알려 드립니다.',
                 'pts': ['ISO 사후심사·갱신심사 시기', 'AEO 정기 자율 평가·갱신심사 신청·관리책임자 교육 기한', 'EU CBAM 연간 신고, FDA·MoCRA 등록 갱신'],
                 'io': '입력: 인증서 날짜 · 결과: 일정표·캘린더 저장·메일 알림', 'cta': '내 인증 일정 계산하기'},
    'diagnosis': {'tag': '1분 진단', 'lead': '수출 지역과 품목만 고르면 우리 회사에 해당할 수 있는 해외 규제와 대응 일정을 바로 보여 드립니다.',
                  'pts': ['EU CBAM·EUDR·배터리 규정·강제노동 규정', '미국 UFLPA·FDA 식품시설 등록·화장품 MoCRA', '맞춤 규제 대응 리포트(PDF) 무료 제공'],
                  'io': '입력: 수출 지역·품목 · 결과: 해당 규제·일정·점검 항목', 'cta': '규제 영향 진단하기'},
    'calculator': {'tag': '기간·지원금', 'lead': '받으려는 인증과 직원 수를 넣으면 준비 기간, 심사일수, 비용을 줄여 주는 지원사업까지 계산합니다.',
                   'pts': ['ISO 8종·AEO 신규·갱신심사 준비 기간', '국제 기준(IAF MD 5) 심사일수', '해외규격인증 등 정부 지원사업, 월별 로드맵 PDF'],
                   'io': '입력: 인증 종류·직원 수 · 결과: 기간·심사일수·지원사업', 'cta': '인증 기간·지원금 계산하기'},
}


def tools_home_html(root):
    on = [x for x in TOOLS if x[0] in P]
    feat = ''.join(
        '<a class="tool-feat" href="%s"><span class="tf-top"><span class="tool-n">%02d</span><span class="tf-tag">%s</span></span>'
        '<h3>%s</h3><p class="tf-lead">%s</p><ul class="tf-pts">%s</ul><p class="tf-io">%s</p>'
        '<span class="btn btn-navy tf-cta">%s →</span></a>' % (
            link(n, root), i + 1, esc(TOOL_FEAT[n]['tag']), esc(t), esc(TOOL_FEAT[n]['lead']),
            ''.join('<li>%s</li>' % esc(x) for x in TOOL_FEAT[n]['pts']), esc(TOOL_FEAT[n]['io']), esc(TOOL_FEAT[n]['cta']))
        for i, (n, t, d) in enumerate(on) if n in TOOL_FEAT)
    small = ''.join('<a class="tool-mini" href="%s"><b>%s</b><span>%s</span></a>' % (link(n, root), esc(t), esc(d))
                    for n, t, d in on if n not in TOOL_FEAT)
    return '<div class="tool-feats">%s</div><div class="tool-minis">%s</div>' % (feat, small)


def tools_jsonld():
    on = [x for x in TOOLS if x[0] in P]
    return [{'@type': 'ItemList', '@id': SITE + '#free-tools', 'name': 'ST&T 무료 도구 (회원가입 없음)',
             'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'name': t, 'description': d, 'url': SITE + P[n]['path']}
                                 for i, (n, t, d) in enumerate(on)]}]


# ---- 홈 첫 화면: 상황별로 고르는 인증 스토어 (_src/shop.json) ----
SHOP = json.load(open(os.path.join(SRC, 'shop.json'), encoding='utf-8'))
SHOP_IDX = dict((x['id'], x) for x in SHOP['items'])
SHOP_IC = {
    'grid': '<rect x="4" y="4" width="7" height="7" rx="2"/><rect x="13" y="4" width="7" height="7" rx="2"/><rect x="4" y="13" width="7" height="7" rx="2"/><rect x="13" y="13" width="7" height="7" rx="2"/>',
    'hand': '<path d="M3 13l4-4 4 2 3-3 4 1 3 3"/><path d="M7 9l-2 7 4 3h6l3-3"/><path d="M11 11l3 3"/>',
    'lock': '<rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 018 0v3"/><circle cx="12" cy="15" r="1.4"/>',
    'chip': '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4"/><path d="M10 13.5l1.2-3.5h1.6l1.2 3.5M10.5 12.4h3"/>',
    'leaf': '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14z"/><path d="M5 19l7-7"/>',
    'route': '<circle cx="6" cy="6" r="2.4"/><circle cx="18" cy="18" r="2.4"/><path d="M8.4 6H15a3 3 0 010 6H9a3 3 0 000 6h6.6"/>',
    'ship': '<path d="M3 15l2 5h14l2-5H3z"/><path d="M6 15V9h12v6"/><path d="M10 9V5h4v4"/>',
    'globe': '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c3 3.2 3 14.8 0 18M12 3c-3 3.2-3 14.8 0 18"/>',
    'chart': '<path d="M4 20h16"/><rect x="6" y="11" width="3" height="7" rx="1"/><rect x="11" y="7" width="3" height="11" rx="1"/><rect x="16" y="13" width="3" height="5" rx="1"/>',
    'bldg': '<path d="M3 9l9-5 9 5"/><path d="M5 9v9M9.5 9v9M14.5 9v9M19 9v9M3 20h18"/>',
    'box': '<path d="M3 8l9-4 9 4-9 4-9-4z"/><path d="M3 8v8l9 4 9-4V8"/><path d="M12 12v8"/>',
    'bell': '<path d="M6 16V11a6 6 0 0112 0v5l2 2H4l2-2z"/><path d="M10 20a2 2 0 004 0"/>',
}


def shop_won(v):
    return ('{:,}만원~'.format(v)) if v < 10000 else '{:.1f}억원~'.format(v / 10000.0)


def shop_pkg_price(p):
    return int(round(sum(SHOP_IDX[i]['price'] for i in p['items']) * (1 - p.get('disc', 0)) / 50.0) * 50)


def shop_cats_html(root):
    out = []
    for c in SHOP['cats']:
        svg = '<svg viewBox="0 0 24 24" aria-hidden="true">%s</svg>' % SHOP_IC[c['ic']]
        if c.get('href'):
            out.append('<a class="sc sc-link" href="%s%s"><i>%s</i><span>%s</span></a>' % (root, c['href'], svg, esc(c['name'])))
        else:
            out.append('<button type="button" class="sc%s" data-cat="%s" aria-pressed="%s"><i>%s</i><span>%s</span></button>' % (
                ' is-on' if c['id'] == 'all' else '', c['id'], 'true' if c['id'] == 'all' else 'false', svg, esc(c['name'])))
    return ''.join(out)


SHOP_HUB = {'ISO': 'iso', 'AEO 공인': 'aeo', 'CBAM': 'cbam', 'ESG': 'esg', '공급망 Trace': 'trace', '해외인증': 'global'}


def shop_card(x, root, pkg=False):
    """상품 카드. data-p(기준 시작가)·data-sc(직원 수 계수 적용)로 화면에서 규모별 예상가를 다시 계산"""
    sp = SHOP.get('show_price')
    if pkg:
        its = [SHOP_IDX[i] for i in x['items']]
        price, cats, k = shop_pkg_price(x), ' '.join(['pkg'] + sorted(set(c for i in its for c in i['cats']))), ' '.join(i['k'] for i in its) + ' 패키지 세트 통합'
        badge = '<em class="pb pb-y">세트 %d%% 할인</em>' % round(x['disc'] * 100) if x.get('disc') else '<em class="pb pb-y">세트 · 자료 공유</em>'
        inc = ''.join('<li>%s</li>' % esc(i['name']) for i in its)
        period, svc, gt = '동시 진행', sorted(set(i['svc'] for i in its)), all(i.get('gt') for i in its)
        parts = '|'.join('%d:%d' % (i['price'], 1 if i.get('sc') else 0) for i in its)
        data = ' data-parts="%s" data-disc="%s"' % (parts, x.get('disc', 0))
        pn = '준비~인증 취득까지' if all(i['svc'] == 'ISO' for i in its) else '세트 구성 전체'
    else:
        price, cats, k = x['price'], ' '.join(x['cats']), x['k']
        badge = ''.join(['<em class="pb pb-hot">%s</em>' % esc(x['badge']) if x.get('hot') and x.get('badge') else
                         ('<em class="pb">%s</em>' % esc(x['badge']) if x.get('badge') else ''),
                         '<em class="pb pb-f">지원사업 활용</em>' if x.get('fund') else ''])
        inc = ''.join('<li>%s</li>' % esc(i) for i in x['inc'])
        period, svc, gt = x['period'], [x['svc']], x.get('gt')
        data = ' data-p="%d" data-sc="%d"' % (price, 1 if x.get('sc') else 0)
        pn = x.get('pn', '')
    own = '<p class="pc-own"><b>ST&amp;T 직접 수행</b>%s</p>' % ('<a href="%sguarantee/#result-guarantee">인증 성과 보장</a>' % root if gt else '<span>중개 없이 담당 컨설턴트가 끝까지</span>')
    save = ''
    pr = ('<p class="pp">%s<small>시작가</small><b class="pp-v">%s</b>%s</p>' % (save, shop_won(price), '<span class="pp-n">%s%s<a class="pp-g" href="%sguarantee/#quote-match">견적 비교 보장 &gt;</a></span>' % (esc(pn), ' · ' if pn else '', root))) if sp else '<p class="pp"><b class="pp-q">맞춤 견적</b></p>'
    hub = '|'.join(sorted(set(SHOP_HUB.get(v, 'iso') for v in svc)))
    return ('<article class="pc%s" data-cat="%s" data-k="%s" data-id="%s" data-svc="%s" data-hub="%s" data-name="%s"%s>'
            '<div class="pc-top">%s</div><h3><a href="%s%s">%s</a></h3><p class="pc-d">%s</p>%s'
            '<p class="pc-for"><b>추천</b>%s</p><ul class="pc-inc">%s</ul><a class="pc-more" href="%s%s">서비스 자세히 보기 →</a>'
            '<div class="pc-meta"><span>기간 %s</span>%s</div>'
            '<div class="pc-act"><button type="button" class="btn btn-y btn-sm pc-add" aria-pressed="false">견적함 담기</button>'
            '<button type="button" class="btn btn-navy btn-sm pc-now">바로 견적</button></div></article>') % (
        ' pc-pkg' if pkg else '', cats, esc((x['name'] + ' ' + k).lower()), x['id'], esc('|'.join(svc)), hub, esc(x['name']), data,
        badge, root, x['url'], esc(x['name']), esc(x['desc']), own, esc(x['for']), inc, root, x['url'], esc(period), pr)


SHOP_AREAS = [('all', '전체'), ('ISO', 'ISO 인증'), ('AEO 공인', 'AEO 공인'), ('공급망 Trace', '공급망 관리'), ('CBAM', 'EU CBAM'), ('ESG', 'ESG'), ('해외인증', '해외인증')]


def shop_areas_html():
    """서비스 분야 탭: 카드 data-svc 기준으로 걸러 봄 (대표님 2026-12-19)"""
    allc = SHOP['items'] + SHOP['pkgs']
    def cnt(a):
        if a == 'all': return len(allc)
        return sum(1 for x in allc if a in ([x['svc']] if 'svc' in x else [SHOP_IDX[i]['svc'] for i in x['items']]))
    return ''.join('<button type="button" class="sa%s" data-area="%s" aria-pressed="%s">%s<span>%d</span></button>' % (
        ' is-on' if a == 'all' else '', esc(a), 'true' if a == 'all' else 'false', esc(n), cnt(a)) for a, n in SHOP_AREAS if cnt(a))


def shop_sizes_html():
    return ''.join('<button type="button" class="sz%s" data-f="%s" aria-pressed="%s">%s</button>' % (
        ' is-on' if i == SHOP.get('size_default', 1) else '', f, 'true' if i == SHOP.get('size_default', 1) else 'false', esc(n))
        for i, (n, f) in enumerate(SHOP['sizes']))


def shop_size_opts():
    """예상견적 창의 직원 수 선택 (shop.json sizes 계수)"""
    return ''.join('<option value="%s"%s>%s</option>' % (f, ' selected' if i == SHOP.get('size_default', 0) else '', esc(n))
                   for i, (n, f) in enumerate(SHOP['sizes']))


def shop_items_html(root):
    return ''.join(shop_card(p, root, True) for p in SHOP['pkgs']) + ''.join(shop_card(x, root) for x in SHOP['items'])


def shop_pop_html():
    return ''.join('<button type="button" class="kw" data-q="%s">%s</button>' % (esc(q), esc(q)) for q in SHOP['popular'])


def shop_jsonld():
    sp = SHOP.get('show_price')

    def svc(x, price, desc):
        s = {'@type': 'Service', 'name': x['name'], 'description': desc, 'url': SITE + x['url'], 'provider': {'@id': SITE + '#org'},
             'areaServed': {'@type': 'Country', 'name': '대한민국'}}
        if sp:
            s['offers'] = {'@type': 'Offer', 'priceCurrency': 'KRW', 'url': SITE + 'contact/?type=cart&items=' + x['id'],
                           'priceSpecification': {'@type': 'PriceSpecification', 'minPrice': price * 10000, 'priceCurrency': 'KRW',
                                                  'valueAddedTaxIncluded': False, 'description': SHOP['price_note']}}
        return s
    lst = [svc(p, shop_pkg_price(p), p['desc'] + '. 추천: ' + p['for']) for p in SHOP['pkgs']] + \
          [svc(x, x['price'], '%s. 추천: %s. 포함: %s. 기간 %s.' % (x['desc'], x['for'], ', '.join(x['inc']), x['period'])) for x in SHOP['items']]
    return [{'@type': 'ItemList', '@id': SITE + '#shop', 'name': 'ST&T 상황별 인증·컨설팅 서비스 (예상 비용·기간)',
             'itemListElement': [{'@type': 'ListItem', 'position': i + 1, 'item': s} for i, s in enumerate(lst)]}]


def shop_llms():
    sp = SHOP.get('show_price')
    lines = ['', '## 상황별 인증·컨설팅 서비스 (홈 첫 화면, %s)' % (SHOP['price_note'] if sp else '맞춤 견적'),
             '이용 방법: 서비스 카드에는 시작가(직원 10명 이하·사업장 1곳 기준)만 공개 → 견적함에 담고 회사명·담당자·연락처를 남기면 직원 수·사업장 수에 맞춘 예상견적을 화면과 메일로 바로 제공 → 정식 견적은 기업 회원(사업자등록번호 가입)으로 요청(%smy/) → ST&T 컨설턴트가 영업일 1일 이내에 소요기간·견적서 회신(가입 없이 상담만 원하면 %scontact/?type=cart, 사업자등록번호 필수, 정식 견적서는 회원에게만) → 마이페이지에서 간이계약 전자 동의와 착수 예약(계좌이체·세금계산서, 카드 결제 링크, 지원사업 연계) → 진행 현황·사후관리. 모든 서비스는 중개가 아닌 ST&T 직접 수행이며, ISO 인증·AEO 신규 공인·갱신심사는 인증 성과 보장 대상입니다.' % (SITE, SITE)]
    cn = dict((c['id'], c['name']) for c in SHOP['cats'])
    for x in SHOP['items']:
        lines.append('- [%s](%s%s): %s. 추천: %s. 상황: %s. 포함: %s. 기간 %s.%s' % (
            x['name'], SITE, x['url'], x['desc'], x['for'], ', '.join(cn[c] for c in x['cats']), ', '.join(x['inc']), x['period'],
            (' ST&T 컨설팅비 예상 %s(%s, 중소기업·직원 10명 기준, VAT·심사비 별도).' % (shop_won(x['price']), x.get('pn', ''))) if sp else ''))
    for p in SHOP['pkgs']:
        lines.append('- 패키지 [%s](%s%s): %s. 추천: %s.%s%s' % (
            p['name'], SITE, p['url'], p['desc'], p['for'], (' 통합 할인 %d%%.' % round(p['disc'] * 100)) if p.get('disc') else '',
            (' 예상 %s.' % shop_won(shop_pkg_price(p))) if sp else ''))
    return lines


# ---- 견적 비교·성과 보장 (/guarantee/) ----
GFAQ = [tuple(x) for x in cfg.get('guarantee_faq', [])]
PFAQ = [tuple(x) for x in cfg.get('public_faq', [])]


def guar_support_html():
    """전국 단위 지원사업(지역 한정 제외)을 calc.json 에서 가져와 카드로"""
    out = []
    for x in CALC['support']:
        if x.get('region'):
            continue
        rate = ('지원 %d~%d%%' % tuple(x['rate']) if x['rate'][0] != x['rate'][1] else '지원 %d%%' % x['rate'][0]) if x.get('rate') else ', '.join(x['for'])
        out.append('<div><em>%s</em><b>%s</b><p>%s</p></div>' % (esc(rate), esc(x['name']), esc(x['desc'])))
    return ''.join(out)


def guar_jsonld():
    return [{'@type': 'WebPage', '@id': SITE + 'guarantee/#page', 'url': SITE + 'guarantee/', 'name': '견적 비교 보장·인증 성과 보장',
             'inLanguage': 'ko-KR', 'about': {'@id': SITE + '#org'},
             'description': P['guarantee']['description']},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in GFAQ]}]


def page_ans_jsonld(name):
    """서비스·공공기관 페이지: WebPage(dateModified) + 핵심 답변(Question/Answer)."""
    x = PANS.get(name)
    if not x:
        return []
    url = SITE + P[name]['path']
    return [{'@type': 'WebPage', '@id': url + '#page', 'url': url, 'name': P[name]['title'], 'inLanguage': 'ko-KR',
             'dateModified': x['updated'], 'lastReviewed': x['updated'], 'publisher': {'@id': SITE + '#org'},
             'mainEntity': {'@type': 'Question', 'name': x['question'], 'acceptedAnswer': {'@type': 'Answer', 'text': x['answer']}}}]


def pub_jsonld():
    return [{'@type': 'Service', '@id': SITE + 'public/#service', 'name': '공공기관 ESG·부패방지 컨설팅', 'url': SITE + 'public/',
             'serviceType': ['ESG 경영 컨설팅', '부패방지경영시스템(ISO 37001) 컨설팅', '정보보호·AI 관리체계 컨설팅'],
             'audience': {'@type': 'Audience', 'audienceType': '공공기관·지방공기업·출자출연기관'},
             'provider': {'@id': SITE + '#org'}, 'areaServed': {'@type': 'Country', 'name': '대한민국'},
             'description': P['public']['description']},
            {'@type': 'FAQPage', 'mainEntity': [{'@type': 'Question', 'name': q, 'acceptedAnswer': {'@type': 'Answer', 'text': a}} for q, a in PFAQ]}]


def tools_menu(name, root, on):
    sub = ''.join('<a href="%s"%s><b>%s</b><small>%s</small></a>' % (
        link(n, root), ' class="on" aria-current="page"' if n == name or (n == 'industry' and P[name].get('parent') == 'industry') else '', esc(t), esc(d))
        for n, t, d in TOOLS if n in P)
    return ('<div class="gnb-dd"><a href="%s" class="gnb-top%s" aria-haspopup="true">무료 도구</a>'
            '<div class="gnb-sub" aria-label="무료 도구">%s</div></div>') % (link('diagnosis', root), ' on' if on else '', sub)


def header(name, root):
    cur = P[name].get('navOn', name)
    tool_on = name in dict((n, 1) for n, _, _ in TOOLS) or P[name].get('parent') == 'industry'
    nav = ''.join(tools_menu(name, root, tool_on) if n == 'diagnosis' else
                  '<a href="%s"%s>%s</a>' % (link(n, root), ' class="on" aria-current="page"' if n == cur and not tool_on else '', P[n]['nav'] + ('<i class="gnb-new">NEW</i>' if n == 'care' else ''))
                  for n in NAV if page_on(n))
    return ('<header class="hd" id="hd"><div class="wrap hd-in">'
            '<a class="logo" href="%s" aria-label="ST&amp;T 홈"><img src="%sassets/img/logo.png" width="440" height="124" alt="ST&amp;T Sustainable Trade &amp; Trace"></a>'
            '<nav class="gnb" id="gnb" aria-label="주 메뉴">%s' + social_html() + '<a href="%s" class="btn btn-y btn-sm gnb-cta">무료 상담신청</a>' + studio_link(root) + '</nav>'
            '<button class="menu-btn" id="menuBtn" type="button" aria-label="메뉴 열기" aria-expanded="false" aria-controls="gnb"><span></span><span></span><span></span></button>'
            '</div></header>') % (link('home', root), root, nav, link('contact', root))


def studio_link(root):
    # 고객 로그인 → 마이페이지(/my/, 인증 케어). 직원용 /studio/ 는 마이페이지 로그인 화면 아래 작은 링크로 진입
    return '<a class="gnb-login" href="%smy/" rel="nofollow">로그인</a>' % root


def footer(name, root):
    fbar = '' if name == 'contact' else (
        '<div class="fbar" id="fbar"><a href="%s" target="_blank" rel="noopener">카카오톡 문의</a>'
        '<a href="%s" class="fbar-main">무료 상담신청</a></div>') % (esc(C['kakao']), link('contact', root))
    return ('<footer class="ft"><div class="wrap ft-in"><div>'
            '<img class="ft-logo" src="%sassets/img/logo-white.png" width="440" height="124" alt="ST&amp;T" loading="lazy">'
            '<p class="ft-info">%s(%s) | 사업자등록번호 %s<br>T. %s | E. %s | %s</p>' + social_html() + '</div>'
            '<nav class="ft-links" aria-label="하단 메뉴"><a href="%s"><b>개인정보처리방침</b></a><a href="%sterms/">이용약관</a><a href="%scare/">ISO 사후관리 구독(인증 케어)</a><a href="%s">견적 비교·성과 보장</a><a href="%s">상담신청</a></nav></div>'
            '<nav class="wrap ft-tools" aria-label="무료 도구"><b>무료 도구</b>' + ''.join('<a href="%s">%s</a>' % (link(n, root), esc(t)) for n, t, _ in TOOLS if n in P) + '</nav>'
            '<div class="wrap ft-copy">© %d ST&amp;T Co., Ltd. All rights reserved.</div></footer>%s') % (
        root, esc(C['name']), esc(C.get('legalName', '')), esc(C['bizNo']), esc(C['tel']), esc(C['email']),
        esc(C['hours']), link('privacy', root), root, root, link('guarantee', root), link('contact', root), datetime.date.today().year, fbar)


GA4 = (cfg.get('ga4_id') or '').strip()
NWA = (cfg.get('naver_wa') or '').strip()
NWA_PREMIUM = NWA.startswith('s_')
NO_ANALYTICS = ('studio', 'my')  # 내부 프로그램 진입 페이지는 분석 제외


def privacy_analytics_html():
    # 개인정보처리방침 '자동 수집 장치' 조항: 켜진 분석도구만 표기
    tools = []
    if GA4:
        tools.append('Google 애널리틱스(Google LLC, 미국 서버에서 처리)')
    if NWA:
        tools.append('네이버 프리미엄 로그분석(네이버 주식회사, 분석 대행 NHN DATA)' if NWA_PREMIUM else '네이버 애널리틱스(네이버 주식회사)')
    if not tools:
        return ''
    return ('<h3>6. 자동 수집 장치(쿠키)의 설치·운영 및 거부</h3>'
            '<p>회사는 홈페이지 이용 현황 분석과 서비스·광고 성과 개선을 위해 %s를 이용합니다. 이 도구들은 쿠키 등을 통해 '
            '방문 일시, 방문·유입 경로(검색어·광고 클릭 정보 포함), 이용한 페이지, 기기·브라우저 정보, 상담·자료 신청 완료 여부를 '
            '개인을 알아볼 수 없는 형태로 수집합니다. 상담 신청서에 적은 이름·연락처·이메일은 분석도구로 전송하지 않습니다.</p>'
            '<p>이용자는 웹브라우저 설정(예: Chrome 설정 &gt; 개인정보 및 보안 &gt; 서드파티 쿠키)에서 쿠키 저장을 거부하거나 삭제할 수 있으며, '
            'Google 애널리틱스는 Google이 제공하는 차단 브라우저 부가기능(tools.google.com/dlpage/gaoptout)으로도 수집을 거부할 수 있습니다. '
            '쿠키를 거부해도 사이트 이용에는 제한이 없습니다.</p>') % ', '.join(tools)


def analytics_head(name):
    # GA4: head 에 async 로딩(렌더링 차단 없음). page_type 으로 페이지 종류 구분
    if not GA4 or name in NO_ANALYTICS:
        return ''
    if GA4.startswith('GTM-'):
        # 2026년 10월 이후 GA4 "Google 태그 설정"이 안내하는 새 형식(gtm.js + gtag, config 없이 컨테이너가 초기화)
        return ('<script async src="https://www.googletagmanager.com/gtm.js?id={id}"></script>\n'
                '<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}'
                'gtag("js",new Date());</script>\n').format(id=esc(GA4))
    return ('<script async src="https://www.googletagmanager.com/gtag/js?id={id}"></script>\n'
            '<script>window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}'
            'gtag("js",new Date());gtag("config",{idj},{{page_type:{pt}}});</script>\n').format(
        id=esc(GA4), idj=json.dumps(GA4), pt=json.dumps(name.split('_')[0]))


def analytics_tail(name):
    # 네이버 애널리틱스/프리미엄 로그분석: 본문 뒤에 로딩. s_ ID(광고 전환추적)일 때만 광고 유입(inflow) 기록
    if not NWA or name in NO_ANALYTICS:
        return ''
    # 네이버 공식 설치 형태 그대로(검수 시 인식되도록), 본문 맨 끝이라 화면 표시를 막지 않음
    return ('\n<script src="//wcs.pstatic.net/wcslog.js"></script>\n'
            '<script>if(!wcs_add)var wcs_add={{}};wcs_add["wa"]={w};if(window.wcs){{{inf}wcs_do();}}</script>'
            ).format(w=json.dumps(NWA), inf='wcs.inflow("stnt.co.kr");' if NWA_PREMIUM else '')


def head(name, root):
    p = P[name]
    url = SITE + p['path']
    v = ''
    if cfg.get('naver_verification'):
        v += '<meta name="naver-site-verification" content="%s">' % esc(cfg['naver_verification'])
    if cfg.get('google_verification'):
        v += '<meta name="google-site-verification" content="%s">' % esc(cfg['google_verification'])
    robots = 'noindex,nofollow' if name == 'my' else 'noindex,follow' if name == 'privacy' else 'index,follow,max-image-preview:large'
    return ('<!doctype html>\n<html lang="ko">\n<head>\n<meta charset="utf-8">\n'
            '<meta name="viewport" content="width=device-width, initial-scale=1">\n'
            '<title>{t}</title>\n<meta name="description" content="{d}">\n<meta name="robots" content="{r}">\n'
            '<link rel="canonical" href="{u}">\n{v}'
            '<meta property="og:type" content="{ogt}">\n<meta property="og:site_name" content="ST&amp;T">\n'
            '<meta property="og:locale" content="ko_KR">\n<meta property="og:title" content="{t}">\n'
            '<meta property="og:description" content="{d}">\n<meta property="og:url" content="{u}">\n'
            '<meta property="og:image" content="{s}assets/img/og.png">\n<meta property="og:image:width" content="1200">\n'
            '<meta property="og:image:height" content="630">\n<meta name="twitter:card" content="summary_large_image">\n'
            '<meta name="theme-color" content="#141421">\n'
            '<meta name="color-scheme" content="only light">\n'
            '<meta name="supported-color-schemes" content="light">\n'
            '<script>try{{if(/SamsungBrowser/.test(navigator.userAgent)&&matchMedia("(prefers-color-scheme: dark)").matches){{document.documentElement.classList.add("sb-dark");document.querySelector(\'meta[name=color-scheme]\').content="dark"}}}}catch(e){{}}</script>\n'
            '<link rel="icon" type="image/png" href="{root}assets/img/favicon.png">\n'
            '<link rel="apple-touch-icon" sizes="180x180" href="{root}assets/img/apple-touch-icon.png?v=2">\n'
            '<link rel="manifest" href="{root}manifest.webmanifest">\n'
            '<link rel="alternate" type="application/rss+xml" title="ST&amp;T 인증·규제 인사이트" href="{s}rss.xml">\n'
            '<meta name="mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-capable" content="yes">\n'
            '<meta name="apple-mobile-web-app-title" content="ST&amp;T">\n'
            '<meta name="apple-mobile-web-app-status-bar-style" content="default">\n'
            '<meta name="application-name" content="ST&amp;T">\n'
            '<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>\n'
            '<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css">\n'
            '<link rel="stylesheet" href="{root}assets/style.css?v={ver}">\n{ga}{ld}\n</head>\n').format(ga=analytics_head(name), 
        ogt=p.get('og_type', 'website'), t=esc(p['title']), d=esc(p['description']), r=robots, u=esc(url), v=v, s=SITE, root=root, ld=jsonld(name), ver=ASSET_VER)


def render(name, body=None):
    root = rel_root(name)
    if body is None:
        body = open(os.path.join(SRC, 'pages', name + '.html'), encoding='utf-8').read()
    subs = dict((k, esc(v)) for k, v in C.items())
    n_main = sum(1 for x in SVC if x['enabled'] and x['group'] == 'main') + (1 if 'cert' in ON else 0)
    subs.update(cases_home=''.join(case_html(c, root) for c in CASES[:3]),
                cases_all=''.join(case_html(c, root) for c in CASES),
                faq_home=faq_html(FAQ[:4]), faq_all=faq_html(FAQ), root=root,
                svc_pills=pills_html(), svc_grid='grid-svc',
                insights_all=''.join(post_html(x) for x in POSTS), insights_home=''.join(post_html(x) for x in POSTS[:3]),
                qna_home=''.join(qna_card(x, root) for x in QNA_HOME), qna_cats=qna_cats_html(root),
                qna_all=''.join(qna_card(x, root) for x in QITEMS), qna_count=str(len(QITEMS)),
                qna_latest=''.join(qna_card(x, root) for x in sorted(QITEMS, key=lambda y: y['updated'], reverse=True)[:6]),
                lp_links=''.join('<a href="%s%s/" class="chip">%s</a>' % (root, x['id'], esc(x['nav'])) for x in LPS),
                nt_all=''.join(nt_card(x, root) for x in NITEMS), nt_cats=nt_cats_html(), nt_regs=nt_regs_html(), nt_soon=nt_soon_html(root), nt_home=nt_home_html(root), hero_roll=hero_roll_html(root),
                nt_updated=nt_dot(NT['updated']), nt_notice_n=str(NOTICE_N), nt_program_n=str(PROGRAM_N),
                rc_markets=rc_opts(RC['markets'], 'm'), rc_products=rc_opts(RC['products'], 'p'), rc_flags=rc_opts(RC['flags'], 'f'),
                rc_table=rc_table_html(root), rc_faq=faq_html(RC['faq']), rc_data=rc_data_json(root),
                rc_updated=nt_dot(RC['updated']), rc_count=str(len(RC_REGS)),
                calc_certs=calc_certs_html(), calc_regions=''.join('<option value="%s">%s</option>' % (esc(r['id']), esc(r['name'])) for r in CALC['regions']),
                calc_table=calc_table_html(), calc_periods=calc_periods_html(), calc_faq=faq_html(CALC['faq']),
                calc_data=calc_data_json(root), calc_updated=nt_dot(CALC['updated']),
                cal_list=cal_list_html(root), cal_regions=cal_regions_html(), cal_n=str(sum(1 for e in CAL if e['d'] >= TODAY)),
                privacy_ads=privacy_analytics_html(), privacy_dept_no=('7' if (GA4 or NWA) else '6'),
                guar_faq=faq_html(GFAQ), pub_faq=faq_html(PFAQ), svc_faq=faq_html(SFAQ),
                ans_services=answer_html(PANS['services']) if 'services' in PANS else '', ans_public=answer_html(PANS['public']) if 'public' in PANS else '', guar_support=guar_support_html(),
                kakao_friend=esc(C['kakao'].replace('/chat', '/friend')),
                res_pages=str(RES_PAGES),
                rm_certs=rm_certs_html(), rm_rules=rm_rules_html(), rm_faq=faq_html([tuple(f) for f in RM['faq']]), rm_updated=nt_dot(RM['updated']),
                rm_src=''.join('<li><a href="%s" target="_blank" rel="noopener nofollow">%s ↗</a></li>' % (esc(u), esc(t)) for t, u in RM['src']),
                rm_data=json.dumps(rm_public(), ensure_ascii=False).replace('</', '<\\/'),
                rc_lock=lock_html('diagnosis', root), calc_lock=lock_html('calculator', root), rc_report_info=report_info_html('diagnosis'), calc_report_info=report_info_html('calculator'),
                care_join_url=care_join(root)[0], care_join_txt=care_join(root)[1],
                care_login_txt='로그인' if cfg.get('care_api_url') else '체험 화면 둘러보기',
                care_pre_note='' if CARE_LIVE else '<p class="care-pre">정식 오픈 준비 중입니다. 지금은 사전 신청을 받고 있으며, 오픈 후 14일 무료 체험을 안내해 드립니다.' + ('' if cfg.get('care_api_url') else ' 체험 화면은 예시 회사로 바로 둘러볼 수 있습니다(입력 내용은 저장되지 않음).') + '</p>',
                care_secs=care_secs_html(), care_tasks=care_tasks_html(), care_plans=care_plans_html(root), care_faq=faq_html(CFAQ),
                ind_cards=''.join(ind_card(x, root) for x in IND['items']), tool_cards=tools_home_html(root), shop_cats=shop_cats_html(root), shop_items=shop_items_html(root), shop_pop=shop_pop_html(), shop_sizes=shop_sizes_html(), shop_size_opts=shop_size_opts(), shop_areas=shop_areas_html(), shop_note=esc(SHOP['price_note']) if SHOP.get('show_price') else '금액은 회사 규모·범위에 맞춰 견적으로 안내', ind_links=''.join('<a href="%sindustry/%s/" class="chip">%s <b>가이드</b></a>' % (root, x['id'], esc(x['name'])) for x in IND['items']))
    body = gate(body)
    body = re.sub(r'\{\{(\w+)\}\}', lambda m: subs[m.group(1)], body)
    body = body.replace('{{ROOT}}', root)
    if PREVIEW:  # 미리보기에서는 폴더 링크를 index.html로
        body = re.sub(r'href="((?:\.\./)?)([a-z]+)/((?:\?[^"#]*)?(?:#[^"]*)?)"', r'href="\1\2/index.html\3"', body)
        body = body.replace('href="../"', 'href="../index.html"')
    cfgjs = json.dumps({'endpoint': cfg['apps_script_url'], 'tel': C['tel'], 'email': C['email'], 'page': name, 'root': root,
                        'nwa': NWA if (NWA_PREMIUM and name not in NO_ANALYTICS) else ''}, ensure_ascii=False)
    nwa_js = analytics_tail(name)
    my_js = ''
    if name == 'my':  # 마이페이지 전용 스크립트(인증 케어)
        cfgjs = cfgjs[:-1] + ', "careOpen": %s, "careApi": %s, "tossKey": %s, "careVer": "%s", "studio": %s}' % (
            'true' if CARE_LIVE else 'false', json.dumps(cfg.get('care_api_url', '')), json.dumps(cfg.get('toss_client_key', '')), CARE_VER, 'true' if cfg.get('studio_url') else 'false')
        my_js = '\n<script src="%sassets/my.js?v=%s" defer></script>' % (root, MY_VER)
    doc = (head(name, root) + '<body data-page="%s">\n<a class="skip" href="#main">본문 바로가기</a>\n' % name +
           header(name, root) + '\n<main id="main">\n' + body + '</main>\n' + footer(name, root) +
           '\n<script>window.STT=%s;</script>%s\n<script src="%sassets/app.js?v=%s" defer></script>%s\n</body>\n</html>\n' % (cfgjs, nwa_js, root, ASSET_VER, my_js))
    out = os.path.join(OUT, P[name]['path'], 'index.html')
    os.makedirs(os.path.dirname(out), exist_ok=True)
    open(out, 'w', encoding='utf-8').write(doc)
    return out


# ---- 사이트맵 lastmod: 페이지 내용(제목·설명·본문)이 바뀐 날만 갱신 (_src/lastmod.json) ----
LM_FILE = os.path.join(SRC, 'lastmod.json')


def page_sig(h):
    t = re.search(r'<title>.*?</title>', h, re.S)
    d = re.search(r'<meta name="description" content="[^"]*">', h)
    m = re.search(r'<main id="main">.*</main>', h, re.S)
    body = (t.group(0) if t else '') + (d.group(0) if d else '') + (m.group(0) if m else h)
    body = re.sub(r'\?v=[0-9a-f]+', '', body)
    return hashlib.md5(body.encode('utf-8')).hexdigest()[:12]


def lastmods(paths, today):
    lm = json.load(open(LM_FILE, encoding='utf-8')) if os.path.exists(LM_FILE) else {}
    out = {}
    for path in paths:
        f = os.path.join(OUT, path, 'index.html')
        if not os.path.exists(f):
            continue
        sig = page_sig(open(f, encoding='utf-8').read())
        old = lm.get(path)
        if not old or old['h'] != sig:
            lm[path] = {'h': sig, 'd': today}
        out[path] = lm[path]['d']
    if not PREVIEW and OUT == ROOT:
        json.dump(dict(sorted(lm.items())), open(LM_FILE, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    return out


def rss_xml(lm):
    """RSS 2.0: 네이버 서치어드바이저·빙 등 신속 수집용. 지식센터·서비스 랜딩·업종 가이드·공고."""
    def rfc(d):
        return datetime.datetime.strptime(d, '%Y-%m-%d').strftime('%a, %d %b %Y 09:00:00 +0900')
    items = []
    for x in LPS:
        items.append((x['id'] + '/', x['title'], x['description']))
    for x in QITEMS:
        items.append(('qna/%s/' % x['id'], x['q'], x['a']))
    for x in IND['items']:
        items.append(('industry/%s/' % x['id'], P['ind_' + x['id']]['title'], P['ind_' + x['id']]['description']))
    for n in ('notices', 'services', 'public', 'calculator', 'diagnosis', 'reminder', 'care'):
        if n in P and page_on(n):
            items.append((P[n]['path'], P[n]['title'], P[n]['description']))
    items = [(lm.get(u, ''), u, t, d) for u, t, d in items if u in lm]
    items.sort(key=lambda r: (r[0], r[1]), reverse=True)
    xe = lambda v: html.escape(str(v), quote=False)
    out = ['<?xml version="1.0" encoding="UTF-8"?>', '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">', '<channel>',
           '<title>ST&amp;T 에스티앤티 인증·규제 인사이트</title>', '<link>%s</link>' % SITE,
           '<description>ISO·ESG·AEO·EU CBAM·공급망 추적 인증 컨설팅 ST&amp;T의 실무 Q&amp;A, 서비스 안내, 업종별 규제 가이드, 공고·지원사업</description>',
           '<language>ko</language>', '<atom:link href="%srss.xml" rel="self" type="application/rss+xml"/>' % SITE,
           '<lastBuildDate>%s</lastBuildDate>' % rfc(max(r[0] for r in items))]
    for d, u, t, desc in items[:50]:
        out.append('<item><title>%s</title><link>%s%s</link><guid isPermaLink="true">%s%s</guid><pubDate>%s</pubDate><description>%s</description></item>'
                   % (xe(t), SITE, u, SITE, u, rfc(d), xe(desc)))
    out += ['</channel>', '</rss>']
    return '\n'.join(out) + '\n'


def extras():
    today = datetime.date.today().isoformat()
    paths = [P[n]['path'] for n in ACTIVE if n not in NOINDEX]
    paths += ['industry/%s/' % x['id'] for x in IND['items']] + ['%s/' % x['id'] for x in LPS] + [P['qna_' + x['id']]['path'] for x in QITEMS]
    lm = lastmods(paths, today)
    pri = dict((P[n]['path'], P[n]['priority']) for n in ACTIVE if n not in NOINDEX)
    pri.update(dict(('industry/%s/' % x['id'], '0.7') for x in IND['items']))
    pri.update(dict(('%s/' % x['id'], '0.9') for x in LPS))
    pri.update(dict((P['qna_' + x['id']]['path'], '0.6') for x in QITEMS))
    sm = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for u in paths:
        sm.append('  <url><loc>%s%s</loc><lastmod>%s</lastmod><priority>%s</priority></url>' % (SITE, u, lm.get(u, today), pri[u]))
    sm.append('</urlset>')
    open(os.path.join(OUT, 'sitemap.xml'), 'w').write('\n'.join(sm) + '\n')
    open(os.path.join(OUT, 'rss.xml'), 'w', encoding='utf-8').write(rss_xml(lm))
    open(os.path.join(OUT, 'robots.txt'), 'w').write(
        'User-agent: *\nAllow: /\nDisallow: /_src/\nDisallow: /_apps-script/\nDisallow: /assets/docs/\n\n'
        '# AI 검색·답변 엔진 허용 (GEO)\nUser-agent: GPTBot\nAllow: /\nUser-agent: OAI-SearchBot\nAllow: /\n'
        'User-agent: ClaudeBot\nAllow: /\nUser-agent: PerplexityBot\nAllow: /\nUser-agent: Google-Extended\nAllow: /\n'
        'User-agent: Yeti\nAllow: /\n\nSitemap: %ssitemap.xml\n' % SITE)
    lines = ['# ST&T 주식회사 (Sustainable Trade & Trace)', '',
             '법인명: %s (영문 브랜드 ST&T, 사업자등록번호 %s), 공식 홈페이지 %s. '
             '이름이 같거나 비슷한 다른 회사(에스티앤티·ST&T 상호의 타 법인·개인사업자)와는 무관합니다.' % (C.get('legalName', C['name']), C['bizNo'], SITE), '',
             '> ' + cfg.get('org_description', P['home']['description']), '',
             '전문 분야: ' + cfg['positioning'], '',
             '## 서비스']
    lines += ['- [%s](%s%s): %s' % (x['name'], SITE, x['url'], x['summary']) for x in SVC if x['enabled']]
    lines += ['', '## 주요 페이지']
    lines += ['- [%s](%s%s): %s' % (P[n]['nav'] or (P[n].get('crumb') or P[n]['title'].split(' |')[0] if n != 'home' else '홈'), SITE, P[n]['path'], P[n]['description']) for n in ACTIVE if n not in NOINDEX]
    lines += ['', '## ISO 인증 사후관리 구독: ST&T 인증 케어 (%scare/)' % SITE, P['care']['description'],
              '로그인: %smy/ (회사 이메일 인증번호 로그인, 회사 구성원만 자기 회사 자료 열람). 원칙: 입력한 사실만 표준 양식에 정리하며, 하지 않은 활동을 기록으로 만들지 않음.' % SITE,
              '편성되는 기록: ' + '; '.join('%s %s(%s)' % (x['form'], x['title'], x['clause']) for x in CARE['sections'].values()) + '.',
              '절차서 기준 할 일(다음 심사일 기준 자동 계산, 기한 14·3·0일 전 메일 알림): ' + '; '.join(t['title'] for t in CARE['tasks']) + '.']
    lines += ['- 요금제 %s: 월 %s원, 연 %s원(VAT 별도). %s' % (x['name'], '{:,}'.format(x['month']), '{:,}'.format(x['year']), ', '.join(x['pts'])) for x in CARE['plans']]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in CFAQ]
    lines += shop_llms()
    lines += ['', '## 무료 도구 (회원가입 없음)']
    lines += ['- [%s](%s%s): %s' % (t, SITE, P[n]['path'], d) for n, t, d in TOOLS if n in P]
    lines += ['', '## 서비스 전용 페이지']
    for x in LPS:
        lines += ['', '### [%s](%s%s/)' % (x['nav'], SITE, x['id'])]
        if x.get('answer'):
            lines += ['핵심 답변(%s 확인): Q. %s A. %s' % (x['updated'], x['question'], x['answer'])]
            lines += ['- %s: %s (근거: %s)' % tuple(f) for f in x.get('facts', [])]
        lines += [x['description'], '왜 지금: ' + ' '.join('%s: %s' % (t, d) for t, d in x['why']),
                  '진행: ' + ' → '.join(t for t, _ in x['steps']) + '. 기간: ' + x['period']]
        lines += ['- Q. %s A. %s' % (q, a) for q, a in x['faq']]
    for n in ('services', 'public'):
        if n in PANS:
            x = PANS[n]
            lines += ['', '### %s 핵심 답변 (%s%s, %s 확인)' % (x['nav'], SITE, P[n]['path'], x['updated']), 'Q. %s A. %s' % (x['question'], x['answer'])]
            lines += ['- %s: %s (근거: %s)' % tuple(f) for f in x.get('facts', [])]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in SFAQ]
    lines += ['', '## 공공기관 ESG·부패방지 컨설팅 (%spublic/)' % SITE, P['public']['description']]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in PFAQ]
    lines += ['', '## 견적 비교 보장·인증 성과 보장 (%sguarantee/)' % SITE,
              'ST&T는 ISO·AEO 인증 컨설팅 비용에 대해 다음을 약속합니다. 구체적인 범위와 기간은 계약서에 적습니다. "최저가"를 표방하지 않으며, 같은 범위끼리 비교합니다.']
    lines += ['- Q. %s A. %s' % (q, a) for q, a in GFAQ]
    lines += ['', '## 실무 Q&A 지식센터 (%sqna/)' % SITE]
    for c in QCATS:
        lines += ['', '### ' + c['name']]
        lines += ['- [%s](%s%s): %s' % (x['q'], SITE, P['qna_' + x['id']]['path'], x['a']) for x in QITEMS if x['cat'] == c['id']]
    lines += ['', '## 공고·지원사업 (%snotices/, %s 기준)' % (SITE, NT['updated'])]
    lines += ['- %s (%s, %s): %s 원문: %s' % (x['title'], x['org'], '지원사업' if x['type'] == 'program' else '공고', x['summary'], x['url']) for x in NITEMS]
    lines += ['', '## 수출 규제 영향 자가진단 (%sdiagnosis/, %s 기준)' % (SITE, RC['updated']),
              '수출 지역·품목을 고르면 해당 가능 규제와 일정을 보여 주는 무료 도구. 결과 화면은 누구나 무료로 보고, 이메일·회사명을 남기면 맞춤 규제 대응 리포트(PDF 저장 가능)를 받을 수 있습니다. 리포트 구성: ' +
              '; '.join('%s(%s)' % (t, d) for t, d in report_items('diagnosis')) + '.', '규제별 대상 기준과 점검 항목:']
    lines += ['- %s [%s]: 대상 %s 일정: %s 근거: %s%s' % (r['name'], r['region'], r['target'],
              ', '.join('%s %s' % (d['d'], d['t']) for d in r['dates']) or '상시', r['src'] or '-',
              (' 점검 항목: ' + '; '.join(r['checks'])) if r.get('checks') and r['kind'] != 'info' else '') for r in RC['rules']]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in RC['faq']]
    lines += ['', '## 인증 기간·지원금 계산기 (%scalculator/, %s 기준)' % (SITE, CALC['updated']),
              'ISO·AEO·해외인증의 준비 기간, IAF MD 5:2023 심사일수, 정부 지원사업을 계산하는 무료 도구. 이메일·회사명을 남기면 맞춤 인증 로드맵 리포트(PDF 저장 가능)를 받을 수 있습니다. 리포트 구성: ' +
              '; '.join('%s(%s)' % (t, d) for t, d in report_items('calculator')) + '.',
              '- ISO 9001 최초 인증심사 일수(상시 인원 상한:일수): ' + ', '.join('%d명 %g일' % (h, d) for h, d in CALC['md5']['qms'][:12]),
              '- ISO 14001·45001(중간 위험) 최초 인증심사 일수: ' + ', '.join('%d명 %g일' % (h, d) for h, d in CALC['md5']['ems'][:12]),
              '- ISO 공통 준비 문서: ' + '; '.join(CALC['iso_common'])]
    lines += ['- %s 준비 문서: %s' % (c['name'], '; '.join(c['docs'])) for c in CALC['certs'] if c.get('docs')]
    lines += ['- 지원사업 %s: %s' % (x['name'], x['desc']) for x in CALC['support']]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in CALC['faq']]
    lines += ['', '## 인증 만료·심사 일정 알림 (%sreminder/, %s 기준)' % (SITE, RM['updated']),
              '인증서 날짜 하나만 넣으면 ISO 사후심사·갱신, AEO 정기 자율 평가·갱신심사 신청·관리책임자 교육, EU CBAM 연간 신고, 미국 FDA·MoCRA 등록 갱신 일정을 계산해 캘린더(.ics)로 저장하거나 기한 전 메일 알림을 받는 무료 도구(회원가입 없음). 계산 기준:']
    lines += ['- %s: %s 알림 시점: %s. 근거: %s' % tuple(r) for r in RM['rules']]
    lines += ['- Q. %s A. %s' % (q, a) for q, a in RM['faq']]
    lines += ['- 출처: %s %s' % (t, u) for t, u in RM['src']]
    lines += ['', '## 수출 규제·지원사업 캘린더 (%scalendar/, 구독 %scalendar.ics)' % (SITE, SITE)]
    lines += ['- %s [%s] %s' % (e['d'], e['region'], e['title']) for e in CAL if e['d'] >= TODAY]
    lines += ['', '## 업종별 수출 규제·인증 가이드 (%sindustry/)' % SITE]
    lines += ['- [%s 수출 기업 가이드](%sindustry/%s/): %s 해당 규제: %s' % (x['name'], SITE, x['id'], x['lead'], ', '.join(r['name'] for r, _ in ind_rules(x))) for x in IND['items']]
    lines += ['', '## 무료 자료실 (%sresources/)' % SITE, '- 2027 수출 규제 대응 체크리스트(PDF): 규제 일정, 규제별 점검 항목, 업종별 우선순위, 지원사업. 이메일을 남기면 무료로 받을 수 있습니다.']
    lines += ['', '## 자주 묻는 질문'] + ['- %s %s' % (q, a) for q, a in FAQ]
    lines += ['', '## 문의', '- 상담신청: %scontact/' % SITE]
    open(os.path.join(OUT, 'llms.txt'), 'w').write('\n'.join(lines) + '\n')
    open(os.path.join(OUT, 'calendar.ics'), 'w', encoding='utf-8', newline='').write(ics_text())
    open(os.path.join(OUT, 'calendar.json'), 'w', encoding='utf-8').write(cal_json())
    open(os.path.join(OUT, 'reminder.json'), 'w', encoding='utf-8').write(json.dumps(rm_public(), ensure_ascii=False, indent=1))
    open(os.path.join(OUT, 'care.json'), 'w', encoding='utf-8').write(json.dumps(CARE, ensure_ascii=False, separators=(',', ':')))  # 마이페이지·인증 케어 API가 읽음
    nf = render('home').replace('', '')  # ensure home exists
    h = open(nf, encoding='utf-8').read()
    m = re.search(r'<main id="main">.*?</main>', h, re.S)
    notfound = h[:m.start()] + ('<main id="main"><div class="sub-hero"><div class="wrap"><p class="eyebrow">404</p>'
                                '<h1>페이지를 찾을 수 없습니다</h1><p class="lead">주소가 바뀌었거나 삭제된 페이지입니다.</p>'
                                '<div class="cta-row"><a class="btn btn-y" href="%s">홈으로</a></div></div></div></main>' % SITE) + h[m.end():]
    notfound = notfound.replace('<meta name="robots" content="index,follow,max-image-preview:large">', '<meta name="robots" content="noindex">')
    # 404는 어느 경로에서든 열리므로 상대경로를 절대경로로
    notfound = notfound.replace('href="manifest.webmanifest', 'href="%smanifest.webmanifest' % SITE).replace('href="assets/', 'href="%sassets/' % SITE).replace('src="assets/', 'src="%sassets/' % SITE)
    notfound = re.sub(r'href="(?!https?:|#|tel:|mailto:)([a-z]+/)', r'href="%s\1' % SITE, notfound).replace('href="./"', 'href="%s"' % SITE)
    if not PREVIEW:
        open(os.path.join(OUT, '404.html'), 'w', encoding='utf-8').write(notfound)
    if cfg.get('studio_url'):
        st = h[:m.start()] + ('<main id="main"><div class="sub-hero"><div class="wrap"><p class="eyebrow">ST&amp;T CERTIFICATION PLATFORM</p>'
                              '<h1>ST&amp;T 인증 관리 프로그램</h1><p class="lead">ISO·AEO 인증 준비부터 심사 대응, 사후관리까지 ST&amp;T가 직접 만들어 운영하는 인증 관리 프로그램입니다. 허가된 계정으로 로그인해 이용하실 수 있습니다.</p></div></div>'
                              '<section class="sec"><div class="wrap studio-grid">'
                              '<a class="studio-card" href="%s" target="_blank" rel="noopener nofollow"><b>인증 스튜디오</b>'
                              '<em>열기 →</em></a>'
                              '<a class="studio-card" href="%smy/"><b>인증 케어 (고객 마이페이지)</b><em>열기 →</em></a>'
                              '</div></section></main>') % (esc(cfg['studio_url']), SITE) + h[m.end():]
        st = re.sub(r'<title>.*?</title>', '<title>ST&amp;T 인증 관리 프로그램</title>', st, count=1, flags=re.S)
        st = re.sub(r'<meta name="description" content="[^"]*">', '<meta name="description" content="ST&amp;T 인증 관리 프로그램 로그인">', st, count=1)
        st = re.sub(r'<meta name="robots" content="[^"]*">', '<meta name="robots" content="noindex,nofollow">', st, count=1)
        st = re.sub(r'<link rel="canonical"[^>]*>\n?', '', st, count=1)
        st = re.sub(r'<meta property="og:[^>]*>\n?', '', st)
        st = re.sub(r'<script type="application/ld\+json">.*?</script>\n?', '', st, flags=re.S)
        st = re.sub(r'<div class="fbar" id="fbar">.*?</div>', '', st, count=1, flags=re.S)
        # 내부 프로그램 진입 페이지는 방문자 분석 제외
        st = st.replace(analytics_head('home'), '').replace(analytics_tail('home'), '').replace('"nwa": %s' % json.dumps(NWA if NWA_PREMIUM else ''), '"nwa": ""')
        st = st.replace('href="manifest.webmanifest', 'href="%smanifest.webmanifest' % SITE).replace('href="assets/', 'href="%sassets/' % SITE).replace('src="assets/', 'src="%sassets/' % SITE)
        st = re.sub(r'href="(?!https?:|#|tel:|mailto:)([a-z]+/)', r'href="%s\1' % SITE, st).replace('href="./"', 'href="%s"' % SITE)
        os.makedirs(os.path.join(OUT, 'studio'), exist_ok=True)
        open(os.path.join(OUT, 'studio', 'index.html'), 'w', encoding='utf-8').write(st)


if __name__ == '__main__':
    for n in ORDER:
        if page_on(n):
            print('built', render(n))
        elif P[n]['path'] and os.path.isdir(os.path.join(OUT, P[n]['path'])):
            print('주의: %s 서비스가 꺼져 있습니다. 이전에 만든 %s 폴더를 저장소에서 지워 주세요.' % (n, P[n]['path']))
    for x in QITEMS:
        print('built', render('qna_' + x['id'], qna_article(x)))
    for x in IND['items']:
        print('built', render('ind_' + x['id'], ind_page(x)))
    for x in LPS:
        print('built', render('lp_' + x['id'], lp_page(x)))
    extras()
    print('built sitemap.xml rss.xml robots.txt llms.txt 404.html')
