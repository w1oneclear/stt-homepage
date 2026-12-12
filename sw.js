/* ST&T 홈페이지 서비스워커: 휴대폰 홈 화면 앱 설치 + 오프라인 기본 화면.
   페이지(HTML)는 항상 네트워크 우선이라 공고·글 업데이트가 캐시에 막히지 않습니다.
   다른 사이트(분석·폰트·상담폼 전송)와 POST 요청은 건드리지 않습니다. */
var CACHE = 'stt-v3';
var CORE = ['/', '/assets/img/icon-192.png', '/assets/img/logo.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(CORE); }).catch(function () {}));
  self.skipWaiting();
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

function put(req, res) {
  if (res && res.ok && res.type === 'basic') {
    var copy = res.clone();
    caches.open(CACHE).then(function (c) { c.put(req, copy); });
  }
  return res;
}

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  // 페이지·데이터(json·ics·xml·txt): 네트워크 우선, 끊겼을 때만 저장본
  if (req.mode === 'navigate' || /\.(json|ics|xml|txt)$/.test(url.pathname)) {
    // 브라우저 HTTP 캐시(깃허브 10분)도 건너뛰고 서버에 변경 여부를 확인(바뀐 게 없으면 304로 빠르게)
    var fresh = req.mode === 'navigate' ? fetch(req.url, { cache: 'no-cache', credentials: 'same-origin' }).then(function (r) { return r.redirected ? fetch(req) : r; }) : fetch(req, { cache: 'no-cache' });
    e.respondWith(fresh.then(function (res) { return put(req, res); }).catch(function () {
      return caches.match(req).then(function (hit) {
        return hit || (req.mode === 'navigate' ? caches.match('/') : Response.error());
      });
    }));
    return;
  }

  // CSS·JS·이미지(주소에 버전이 붙음): 저장본으로 빠르게, 뒤에서 새로 받아 갱신
  if (/^\/assets\//.test(url.pathname)) {
    e.respondWith(caches.match(req).then(function (hit) {
      var net = fetch(req).then(function (res) { return put(req, res); });
      if (hit) { net.catch(function () {}); return hit; }
      return net;
    }));
  }
});
