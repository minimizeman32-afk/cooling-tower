/*
 * 冷却塔IoT 学習アプリ Service Worker
 *
 * 役割：アプリのファイル（HTML・アイコン等）を端末に保存し、オフラインでも起動できるようにする。
 *
 * 学習データについて：
 *   学習データは localStorage（キー：wl_coolingtower_app_v1）に保存されている。
 *   Service Worker は仕様上 localStorage にアクセスできず、このファイルも一切触れない。
 *   ここで削除するのは、このアプリ自身が作ったファイル保存領域（Cache Storage）の古い版だけ。
 *
 * 更新方法：index.html などを書き換えて公開したら、下の CACHE_VERSION の数字を1つ上げる。
 */
var CACHE_VERSION = 1;
var CACHE_PREFIX = 'ct-iot-app-';
var CACHE_NAME = CACHE_PREFIX + 'v' + CACHE_VERSION;

var APP_FILES = [
  './',
  './index.html',
  './manifest.json',
  './apple-touch-icon.png',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

/* インストール：アプリのファイルをまとめて保存 */
self.addEventListener('install', function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(function (cache) { return cache.addAll(APP_FILES); })
      .then(function () { return self.skipWaiting(); })
  );
});

/* 有効化：このアプリの「古い版のファイル保存領域」だけを削除（学習データは対象外） */
self.addEventListener('activate', function (event) {
  event.waitUntil(
    caches.keys().then(function (keys) {
      return Promise.all(keys.map(function (key) {
        if (key.indexOf(CACHE_PREFIX) === 0 && key !== CACHE_NAME) return caches.delete(key);
      }));
    }).then(function () { return self.clients.claim(); })
  );
});

/* 自分の版の保存領域が残っている（＝自分が最新版）ときだけ保存する。
   更新直後に古い版が保存領域を作り直してしまうのを防ぐ */
function saveIfCurrent(key, res) {
  return caches.has(CACHE_NAME).then(function (current) {
    if (!current) return;
    return caches.open(CACHE_NAME).then(function (c) { return c.put(key, res); });
  }).catch(function () {});
}

/* ネットワークを最大 ms ミリ秒待つ */
function fetchWithTimeout(request, ms) {
  return new Promise(function (resolve, reject) {
    var timer = setTimeout(function () { reject(new Error('timeout')); }, ms);
    fetch(request).then(function (res) { clearTimeout(timer); resolve(res); },
                        function (err) { clearTimeout(timer); reject(err); });
  });
}

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  /* 画面（HTML）：ネット優先。つながれば最新版を表示して保存、つながらなければ保存済みの版を表示 */
  if (req.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(req, 4000).then(function (res) {
        if (res && res.ok) event.waitUntil(saveIfCurrent('./index.html', res.clone()));
        return res;
      }).catch(function () {
        return caches.match('./index.html').then(function (hit) {
          return hit || caches.match('./');
        });
      })
    );
    return;
  }

  /* アイコン・manifest等：保存済みを優先（なければネットから取得して保存） */
  event.respondWith(
    caches.match(req, { ignoreSearch: true }).then(function (hit) {
      if (hit) return hit;
      return fetch(req).then(function (res) {
        if (res && res.ok && res.type === 'basic') event.waitUntil(saveIfCurrent(req, res.clone()));
        return res;
      });
    })
  );
});
