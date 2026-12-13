# ST&T 홈페이지

ST&T 주식회사(Sustainable Trade & Trace) 공식 홈페이지입니다.

- **화면**: GitHub Pages가 제공하는 정적 사이트 (페이지별 주소, 검색엔진·AI 답변엔진 최적화)
- **상담신청 접수**: Google Apps Script가 Google Sheets 저장 + 알림 메일 발송만 담당

```
/ (index.html)        홈
/about/               회사소개
/services/            6대 서비스 (AEO · ISO 8종 · ESG · 공급망 Trace · EU CBAM · 해외인증 + 핵심 용어)
/certification/       기업인증 (벤처·연구소·이노비즈 등, 현재 꺼짐: 켜면 자동 생성)
/diagnosis/           자가진단 (AEO 준비도 · 공급망·CBAM 대응 준비도)
/insights/            인사이트 (블로그·유튜브 글 목록, 글이 생기면 자동 생성)
/cases/               성공사례
/faq/                 자주 묻는 질문
/contact/             무료 상담신청 (2단계 폼)
/privacy/             개인정보처리방침
assets/style.css      디자인 (로고 컬러 #FFD710 · #141421 · #2F568E)
assets/app.js         메뉴, 자가진단, 사례 필터, 상담 폼 전송
assets/img/           로고, 일러스트, 공유 이미지(og.png), 파비콘
sitemap.xml, robots.txt, llms.txt, 404.html
_src/                 원본 (site.json 설정, pages/*.html 본문, build.py 빌드)
_apps-script/         상담 접수 백엔드 (Code.gs, appsscript.json)
```

---

## 1. 상담 접수 백엔드 (Google Apps Script) 설치

1. https://script.google.com 접속 → **새 프로젝트** → 이름 `ST&T 상담접수`.
2. `Code.gs`에 `_apps-script/Code.gs` 내용을 붙여넣습니다.
3. (선택) 프로젝트 설정 → "appsscript.json 매니페스트 파일 표시" → `_apps-script/appsscript.json` 내용으로 교체합니다.
4. `Code.gs` 상단의 `CONFIG`를 실제 정보로 바꿉니다: `NOTIFY_EMAIL`(알림 받을 메일), `COMPANY`(메일에 표기될 회사 정보).
5. 함수 선택에서 **setup** → **실행** → 권한을 승인합니다. 실행 로그에 상담신청 시트 주소가 나옵니다.
6. **배포 → 새 배포 → 웹 앱**을 선택하고, 실행 사용자는 **나**, 액세스 권한은 **모든 사용자**로 설정한 뒤 배포합니다.
7. 표시된 웹 앱 URL(`https://script.google.com/macros/s/.../exec`)을 복사합니다.

코드를 수정한 뒤에는 **배포 관리 → 수정 → 새 버전**으로 배포하세요. 그래야 URL이 바뀌지 않습니다.

## 2. 사이트 설정값 넣기

`_src/site.json` 에서 아래 값을 바꾸고 빌드합니다.

| 항목 | 설명 |
| --- | --- |
| `apps_script_url` | 1-7에서 복사한 웹 앱 URL. 비어 있으면 폼이 "미리보기 모드"로 동작하고 저장하지 않습니다 |
| `site_url` | `https://stnt.co.kr/` (설정 완료) |
| `company` | 사업자번호, 전화, 이메일, 카카오톡 채널, 운영시간, 개인정보 담당부서(`privacyDept`). 대표자명과 주소는 게시하지 않습니다. 확정되면 `confirmed`를 `true`로 바꿉니다. 그러면 검색엔진용 구조화 데이터에도 연락처가 포함됩니다 |
| `company.blog`, `company.youtube` | 블로그·유튜브 채널 주소. 비어 있으면 링크가 보이지 않고, 넣으면 헤더·푸터에 버튼이 생기고 구조화 데이터(`sameAs`)에도 들어갑니다 |
| `services` | 서비스 목록과 공개 스위치. `enabled`를 `true`로 바꾸면 상담폼 관심서비스, 구조화 데이터, `llms.txt`에 함께 반영됩니다. `group`이 `cert`인 항목(벤처기업·기업부설연구소·이노비즈·메인비즈)을 하나라도 켜면 **기업인증** 메뉴와 `/certification/` 페이지가 생깁니다 |
| `insights` | 인사이트 글 목록. 글을 1개 이상 넣으면 **인사이트** 메뉴, `/insights/` 페이지, 홈 미리보기가 생깁니다. 형식은 `insights_help` 참고 |
| `naver_verification`, `google_verification` | 4번 검색 등록에서 받은 인증 코드 |
| `cases`, `faq` | 성공사례·FAQ 내용. 현재 성공사례는 "예시"로 표시된 가상 사례입니다 |

빌드 (Python 3, 추가 설치 불필요):

```bash
python3 _src/build.py
```

모든 페이지와 `sitemap.xml`, `robots.txt`, `llms.txt`, `404.html`이 다시 생성됩니다. 문구는 `_src/pages/*.html`에서 고치고 같은 방법으로 빌드합니다. Claude에게 수정을 요청해도 됩니다.

페이지 원본의 `<!--if:id-->...<!--/if:id-->` 블록은 해당 서비스가 켜졌을 때만 공개됩니다(예: `<!--if:cert-->`, `<!--if:insights-->`). 켜 두었던 서비스를 다시 끄면 빌드 시 안내가 나오며, 이전에 만들어진 폴더(예: `certification/`)는 저장소에서 직접 지워 주세요.

## 3. GitHub Pages 공개

1. 저장소 **Settings → General → Danger Zone → Change visibility → Public**으로 바꿉니다. 무료 계정은 공개 저장소에서만 Pages를 쓸 수 있습니다. 사이트 코드에는 비밀번호나 키가 없습니다.
2. **Settings → Pages → Build and deployment → Source: Deploy from a branch → Branch: `main` / `(root)` → Save**를 선택합니다.
저장소에 `CNAME` 파일이 있어 Pages를 켜는 순간 stnt.co.kr로 연결을 시도합니다. 가비아 DNS 설정(4-1)을 먼저 해두시면 바로 열립니다.

3. 1~2분 후 배포가 끝나면, 도메인 연결(4번) 전에는 `https://w1oneclear.github.io/stt-homepage/`, 연결 후에는 `https://stnt.co.kr/` 에서 열립니다.

## 4. 도메인 연결 (stnt.co.kr · 가비아)

저장소에 `CNAME` 파일(내용: `stnt.co.kr`)이 이미 들어 있고, 사이트의 대표 주소·사이트맵·공유 이미지 주소도 `https://stnt.co.kr/` 기준으로 만들어져 있습니다. 아래 두 가지만 하시면 됩니다.

### 4-1. 가비아 DNS 설정

1. 가비아 로그인 → **My가비아 → 서비스 관리 → 도메인**에서 `stnt.co.kr` 옆 **DNS 관리**(또는 상단 메뉴 **DNS 관리툴**)를 엽니다.
2. `stnt.co.kr`의 **설정**을 누르고 **레코드 추가**로 아래 5개를 입력한 뒤 **저장**합니다.

| 타입 | 호스트 | 값/위치 | TTL |
| --- | --- | --- | --- |
| A | @ | 185.199.108.153 | 3600 |
| A | @ | 185.199.109.153 | 3600 |
| A | @ | 185.199.110.153 | 3600 |
| A | @ | 185.199.111.153 | 3600 |
| CNAME | www | w1oneclear.github.io. | 3600 |

- CNAME 값 끝에 점(`.`)을 붙이라는 안내가 나오면 그대로 붙입니다.
- 기존에 `@` 또는 `www`로 등록된 A·CNAME 레코드(가비아 기본 파킹 등)가 있으면 먼저 삭제해야 충돌이 없습니다.
- 반영까지 보통 10분~1시간, 길게는 24시간이 걸립니다.

### 4-2. GitHub Pages 설정

1. 저장소 **Settings → Pages → Custom domain**에 `stnt.co.kr` 이 들어 있는지 확인하고, 비어 있으면 입력 후 **Save**를 누릅니다.
2. "DNS check successful"이 나오면 **Enforce HTTPS**를 체크합니다. 인증서 발급에 최대 1시간 정도 걸릴 수 있습니다.
3. `https://stnt.co.kr` 과 `https://www.stnt.co.kr` 이 모두 열리는지 확인합니다. www 주소는 자동으로 stnt.co.kr로 이동합니다.
4. (권장) GitHub 우측 상단 프로필 → **Settings → Pages → Add a domain**에서 `stnt.co.kr`을 인증합니다. 안내되는 TXT 레코드를 가비아 DNS에 추가하면 됩니다. 다른 계정이 이 도메인을 가로채는 것을 막아 줍니다.

### 메일 주소를 쓸 계획이 있다면

`contact@stnt.co.kr` 같은 메일을 쓰려면 Google Workspace나 가비아 메일 등에서 안내하는 **MX 레코드**를 같은 DNS 화면에 추가합니다. 위의 A·CNAME 레코드와 함께 써도 문제가 없습니다.

## 5. 검색 등록 (SEO)

**구글 서치콘솔** (https://search.google.com/search-console)

1. 속성 추가 → URL 접두어 → `https://stnt.co.kr/` 입력
2. 확인 방법으로 **HTML 태그**를 선택하고 `content="..."` 값을 `site.json`의 `google_verification`에 넣은 뒤 빌드·푸시하고 **확인**을 누릅니다
3. Sitemaps 메뉴에 `sitemap.xml` 을 제출합니다

**네이버 서치어드바이저** (https://searchadvisor.naver.com)

1. 웹마스터 도구 → 사이트 등록 → `https://stnt.co.kr` 입력
2. **HTML 태그** 방식의 `content` 값을 `naver_verification`에 넣고 빌드·푸시한 뒤 소유 확인을 합니다
3. 요청 → 사이트맵 제출에 `https://stnt.co.kr/sitemap.xml`, RSS는 생략합니다
4. 검증 → robots.txt 에서 수집 허용 여부를 확인합니다

**빙(Bing) 웹마스터 도구**: 구글 서치콘솔 계정으로 가져오기를 하면 1분 안에 끝납니다. ChatGPT 검색 등 일부 AI 검색이 빙 색인을 활용합니다.

## 5-1. 방문자 분석 (GA4 · 네이버)

`_src/site.json`에 ID를 넣고 `python3 _src/build.py`로 빌드하면 켜지고, 비우면 꺼집니다(코드 없음).

| 설정값 | 넣는 값 | 비고 |
|---|---|---|
| `ga4_id` | GA4 Google 태그 ID `GTM-…`(새 형식) 또는 측정 ID `G-…` | head에 async 로딩, 페이지 표시를 막지 않음 |
| `naver_wa` | 네이버 애널리틱스 사이트 ID **또는** 프리미엄 로그분석 `s_…` | 네이버 정책상 둘 중 하나만. `s_`일 때만 광고 유입·전환(wcs.trans) 전송 |

- 보내는 이벤트(GA4): `generate_lead`(상담·견적 비교·지식센터 질문, method로 구분), `sign_up`(무료 도구 리포트·자료 신청), `subscribe`(브리핑 구독), `kakao_click`(카카오톡 링크 클릭). GA4 관리 > 이벤트에서 `generate_lead`·`sign_up`·`kakao_click`을 **주요 이벤트**로 표시하세요.
- 네이버 프리미엄 로그분석 전환: `lead`·`sign_up`·`subscribe`.
- 이름·연락처·이메일은 어떤 분석도구로도 보내지 않습니다. 켜진 도구는 개인정보처리방침 6조에 자동 표기됩니다.
- `/studio/`(내부 프로그램 진입)는 분석에서 제외합니다.

## 6. 적용된 SEO·GEO 항목

- 페이지마다 고유한 `title`, `description`, `canonical`, Open Graph·트위터 카드(공유 이미지 `og.png`)
- JSON-LD 구조화 데이터: `Organization`+`ProfessionalService`(서비스 카탈로그, 전문 분야), `WebSite`, `BreadcrumbList`, `FAQPage`(홈·FAQ)
- 시맨틱 HTML: 페이지당 `h1` 1개, `header`/`nav`/`main`/`article`/`footer`, 이미지 대체텍스트
- FAQ·성공사례·용어 정의가 HTML에 직접 들어 있어 검색엔진과 AI가 그대로 읽을 수 있습니다 (스크립트 렌더링 아님)
- GEO: 서비스 페이지 "핵심 용어 정리"(AEO, 갱신심사, 정기 자율 평가, 기업부설연구소 등 정의형 문장), FAQ의 질문형 제목, `llms.txt`(AI용 사이트 요약), `robots.txt`에서 주요 AI 크롤러 허용
- `sitemap.xml`, 개인정보처리방침은 `noindex`, 404 페이지
- 이미지 지연 로딩, 크기 지정으로 레이아웃 흔들림 방지

## 7. 이미지 교체

`assets/img/`의 일러스트(hero, aeo, cert, trace, cbam, global, about, 예비용 mgmt)는 ST&T 브랜드 컬러로 직접 제작한 SVG라 라이선스 문제가 없습니다. 사진으로 바꾸려면 다음 중 하나를 쓰면 됩니다.

- 같은 이름으로 덮어쓰기: 예를 들어 `hero.jpg`를 올리고 `_src/pages/home.html`의 `hero.svg`를 `hero.jpg`로 바꾼 뒤 빌드합니다
- 권장 크기: 가로 1600px, 비율 16:10, 300KB 이하(JPG/WebP)
- 무료 상업용 사진: Unsplash, Pexels (출처 표기 없이 상업적 사용 가능. 단, 인물·상표가 보이는 사진은 피하세요)
- 대체텍스트(`alt`)는 사진 내용에 맞게 함께 수정합니다

## 8. 알아둘 점

- 상담 메일 발송 한도: 개인 Gmail 하루 약 100통, Google Workspace 약 1,500통 (상담 1건당 2통)
- 폼 보안: 숨김 필드로 봇 차단, 같은 이메일 1분 내 재전송 차단, 시트 수식 주입 방지, 서버 재검증
- 개인정보처리방침은 기본 골격입니다. 시행일과 보유기간을 확정한 뒤 게시하세요.

## 검색 신속 수집 (사이트맵·RSS·IndexNow)

- `sitemap.xml`의 `lastmod`는 빌드할 때 페이지 내용(제목·설명·본문)이 실제로 바뀐 날만 갱신됩니다. 기록은 `_src/lastmod.json`에 남으므로 빌드 후 함께 커밋하세요.
- `rss.xml`은 서비스 랜딩·지식센터·업종 가이드·공고 등 주요 페이지를 최근 수정순으로 담습니다. 네이버 서치어드바이저 **요청 > RSS 제출**에 `https://stnt.co.kr/rss.xml`을 등록합니다.
- `.github/workflows/indexnow.yml`: main에 `_src/lastmod.json` 변경이 올라오면 바뀐 주소만 IndexNow(네이버·Bing 공유)로 알립니다. 키 파일은 루트의 `<키>.txt`이며 지우면 안 됩니다. 전체 주소를 한 번에 보내려면 Actions 탭에서 수동 실행(all=true)합니다.
- 서비스 랜딩의 '핵심 답변'·근거 표는 `_src/landings.json`의 `question`·`answer`·`facts`, 서비스·공공기관 페이지는 `_src/site.json`의 `page_answers`에서 고칩니다.
