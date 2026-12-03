#!/usr/bin/env python3
"""무료 자료 PDF 생성: 「2027 수출 규제 대응 체크리스트」

regcheck.json(규제·체크 항목), industries.json(업종 매트릭스), calc.json(지원사업), 캘린더 일정을 모아
HTML을 만들고, Playwright(Chromium)로 PDF로 인쇄합니다.

사용: python3 _src/make_pdf.py --font-dir <Pretendard otf 폴더>
      → _src/out/checklist.html 생성 후 node _src/make_pdf.js 로 assets/docs/*.pdf 출력
"""
import os, sys, html, importlib.util

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.argv = [sys.argv[0]] + [a for a in sys.argv[1:]]
FONT_DIR = sys.argv[sys.argv.index('--font-dir') + 1] if '--font-dir' in sys.argv else ''
spec = importlib.util.spec_from_file_location('build', os.path.join(ROOT, '_src', 'build.py'))
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
esc = lambda s: html.escape(str(s), quote=True)
dot = B.nt_dot
RC, IND, CALC, CAL, TODAY = B.RC, B.IND, B.CALC, B.CAL, B.TODAY

font_css = ''
for w, f in ((400, 'Regular'), (700, 'Bold'), (800, 'ExtraBold')):
    font_css += "@font-face{font-family:P;font-weight:%d;src:url('file://%s/Pretendard-%s.otf')}" % (w, FONT_DIR, f)

css = font_css + """
@page{size:A4;margin:16mm 15mm 16mm}@page:first{margin:0}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:P,sans-serif;color:#141421;font-size:9.6pt;line-height:1.6;word-break:keep-all}
.cover{height:297mm;background:#141421;color:#fff;margin:0;padding:30mm 22mm;display:flex;flex-direction:column;page-break-after:always}
.cover img{width:58mm}
.cover .k{color:#FFD710;font-weight:800;letter-spacing:.08em;margin-top:52mm;font-size:11pt}
.cover h1{font-size:34pt;line-height:1.25;font-weight:800;margin:6mm 0 8mm}
.cover p{font-size:12pt;color:rgba(255,255,255,.82);max-width:150mm}
.cover .meta{margin-top:auto;font-size:10pt;color:rgba(255,255,255,.7);border-top:1px solid rgba(255,255,255,.2);padding-top:6mm}
h2{font-size:17pt;font-weight:800;margin:0 0 3mm;padding-top:2mm}
h2 small{display:block;font-size:9pt;color:#2F568E;letter-spacing:.06em;font-weight:700}
.lead{color:#4A4B5C;margin-bottom:5mm}
section{page-break-before:always}
table{width:100%;border-collapse:collapse;font-size:9pt}
th,td{border-bottom:1px solid #E4E6EC;padding:1.7mm 2.4mm;text-align:left;vertical-align:top}
thead th{background:#141421;color:#fff;font-weight:700}
td.d{white-space:nowrap;font-weight:700;width:24mm}
.tag{display:inline-block;font-size:7.6pt;font-weight:700;border-radius:3px;padding:.3mm 1.6mm;background:#F5F6F9;color:#4A4B5C}
.tag.reg{background:#141421;color:#FFD710}.tag.prog{background:#FFD710}
.rule{border:1px solid #E4E6EC;border-left:4px solid #2F568E;border-radius:3mm;padding:4mm 5mm;margin-bottom:4mm;page-break-inside:avoid}
.rule.info{border-left-color:#7A7C8C;background:#F5F6F9}
.rule h3{font-size:11.5pt;margin-bottom:1mm}
.rule .rg{font-size:8pt;color:#7A7C8C;font-weight:700}
.rule p{color:#4A4B5C;margin-bottom:1.5mm}
.rule .dates{font-size:8.8pt;margin:1mm 0 2mm}.rule .dates b{margin-right:2mm}
.rule ul{list-style:none}
.rule li{padding-left:6.5mm;position:relative;margin-bottom:1mm}
.rule li::before{content:'';position:absolute;left:0;top:1mm;width:3.6mm;height:3.6mm;border:1.4px solid #141421;border-radius:1mm}
.mx td,.mx th{text-align:center;font-size:8.4pt}.mx td:first-child,.mx th:first-child{text-align:left}
.dot{display:inline-block;width:3.4mm;height:3.4mm;border-radius:50%}
.dot.hi{background:#D9480F}.dot.mid{background:#2F568E}.dot.info{background:#C9CBD7}
.legend{font-size:8.4pt;color:#4A4B5C;margin:2mm 0 4mm}.legend span{margin-right:5mm}
.sup{border:1px solid #FFD710;background:#FFFBE5;border-radius:3mm;padding:3.5mm 5mm;margin-bottom:3mm;page-break-inside:avoid}
.sup b{display:block;font-size:10.5pt}
.next{background:#141421;color:#fff;border-radius:4mm;padding:8mm 9mm;margin-top:6mm}
.next h3{color:#FFD710;font-size:14pt;margin-bottom:3mm}
.next ol{padding-left:5mm;margin-bottom:4mm}.next li{margin-bottom:1.5mm}
.next .c{border-top:1px solid rgba(255,255,255,.2);padding-top:4mm;font-size:9.4pt;color:rgba(255,255,255,.85)}
.note{font-size:8pt;color:#7A7C8C;margin-top:4mm}
"""

up = [e for e in CAL if e['d'] >= TODAY]
kind = {'reg': '규제', 'notice': '공고', 'prog': '지원사업'}
timeline = ''.join('<tr><td class="d">%s</td><td><span class="tag %s">%s</span></td><td>%s</td><td><b>%s</b><br>%s</td></tr>' % (
    dot(e['d']), e['kind'], kind[e['kind']], esc(e['region']), esc(e['name']), esc(e['what'])) for e in up)

rules = [r for r in RC['rules'] if r['kind'] != 'opp'] + [r for r in RC['rules'] if r['kind'] == 'opp']
rule_html = ''.join(
    '<div class="rule %s"><span class="rg">%s · %s</span><h3>%s</h3><p><b>대상</b> %s</p><p>%s</p>%s<ul>%s</ul></div>' % (
        'info' if r['kind'] == 'info' else '', esc(r['region']), {'reg': '규제', 'info': '관세 동향(참고)', 'opp': '활용 기회'}[r['kind']],
        esc(r['name']), esc(r['target']), esc(r['duty']),
        ('<p class="dates">%s</p>' % ' · '.join('<b>%s</b>%s' % (dot(d['d']), esc(d['t'])) for d in r['dates'])) if r['dates'] else '',
        ''.join('<li>%s</li>' % esc(c) for c in r.get('checks', []))) for r in rules)

regs = [r for r in RC['rules'] if r['kind'] != 'opp']
lv_map = dict((x['id'], dict((r['id'], lv) for r, lv in B.ind_rules(x))) for x in IND['items'])
mx = '<table class="mx"><thead><tr><th>규제</th>%s</tr></thead><tbody>%s</tbody></table>' % (
    ''.join('<th>%s</th>' % esc(x['short']) for x in IND['items']),
    ''.join('<tr><td>%s</td>%s</tr>' % (esc(r['name']), ''.join(
        '<td>%s</td>' % (('<span class="dot %s"></span>' % lv_map[x['id']][r['id']]) if r['id'] in lv_map[x['id']] else '')
        for x in IND['items'])) for r in regs))

sup = ''.join('<div class="sup"><b>%s</b>%s</div>' % (esc(s['name']), esc(s['desc'])) for s in CALC['support'])

doc = """<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>2027 수출 규제 대응 체크리스트 | ST&amp;T</title><style>%s</style></head><body>
<div class="cover"><img src="file://%s/assets/img/logo-white.png" alt="ST&amp;T">
<p class="k">EXPORT REGULATION CHECKLIST</p><h1>2027 수출 규제<br>대응 체크리스트</h1>
<p>EU CBAM·EUDR·배터리 규정·강제노동 규정·화장품 규정(CPNP), 미국 UFLPA·FDA 식품·화장품 등록, 중국 수출통제까지. 수출입 기업이 올해 챙겨야 할 규제 일정과 점검 항목, 업종별 우선순위, 활용할 수 있는 지원사업을 한 권에 정리했습니다.</p>
<div class="meta">%s 기준 · ST&amp;T 에스티앤티 주식회사 · stnt.co.kr<br>공식 자료를 요약한 참고 자료입니다. 일정과 요건은 각 기관 원문이 우선하며, 관세 항목의 세율·적용 여부는 관세 전문가에게 확인하세요.</div></div>

<section style="page-break-before:auto"><h2><small>01 TIMELINE</small>한눈에 보는 일정</h2><p class="lead">기준일 이후 다가오는 규제 시행일과 지원사업 마감일입니다. 최신 일정은 stnt.co.kr/calendar/ 에서 캘린더로 구독할 수 있습니다.</p>
<table><thead><tr><th>날짜</th><th>구분</th><th>지역</th><th>내용</th></tr></thead><tbody>%s</tbody></table></section>

<section><h2><small>02 CHECKLIST</small>규제별 점검 항목</h2><p class="lead">우리 회사에 해당하는 규제를 골라 네모 칸에 체크하며 점검하세요. 해당 여부는 stnt.co.kr/diagnosis/ 에서 1분 만에 확인할 수 있습니다.</p>%s</section>

<section><h2><small>03 BY INDUSTRY</small>업종별 우선순위</h2><p class="lead">EU·미국·중국 수출 기준으로 업종별로 먼저 볼 규제입니다. 업종별 상세 가이드는 stnt.co.kr/industry/ 에 있습니다.</p>
<p class="legend"><span><span class="dot hi"></span> 직접 대상 가능성 높음</span><span><span class="dot mid"></span> 확인 필요</span><span><span class="dot info"></span> 관세 동향 참고</span></p>%s
<h2 style="margin-top:9mm"><small>04 SUPPORT</small>활용할 수 있는 지원사업</h2><p class="lead">인증·컨설팅 비용을 줄일 수 있는 대표 지원사업입니다. 모집 시기와 요건은 매년 바뀌므로 stnt.co.kr/notices/ 에서 최신 공고를 확인하세요.</p>%s
<div class="next"><h3>다음 단계</h3><ol><li>위 체크리스트에서 해당 규제와 비어 있는 칸을 표시합니다.</li><li>바이어·원청에 줄 자료(배출량, 원산지, 실사 기록)부터 우선순위를 정합니다.</li><li>필요한 인증과 지원사업 일정을 맞춰 준비 계획을 세웁니다.</li></ol>
<div class="c">ST&amp;T는 수출입 기업 전문 인증·컨설팅 회사입니다. AEO · ISO · ESG · 공급망 Trace · CBAM · 해외인증(UL·CE·FCC·FDA·CPNP)<br>무료 상담: stnt.co.kr/contact/ · 이메일 %s · 카카오톡 채널 'ST&amp;T'</div></div>
<p class="note">© ST&amp;T Co., Ltd. 이 자료는 %s 기준 공개 자료를 바탕으로 작성한 일반 정보이며 법률 자문이 아닙니다.</p></section>
</body></html>""" % (css, ROOT, dot(RC['updated']), timeline, rule_html, mx, sup, esc(B.C['email']), dot(RC['updated']))

os.makedirs(os.path.join(ROOT, '_src', 'out'), exist_ok=True)
open(os.path.join(ROOT, '_src', 'out', 'checklist.html'), 'w', encoding='utf-8').write(doc)
print('wrote _src/out/checklist.html')
