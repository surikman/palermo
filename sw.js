// Service worker: the page opens offline (one-phone mode needs no network at all).
// Own files: network first (with a time limit), then cache, so online players always get the current version.
// Requests use cache:"no-cache" so the HTTP cache (GitHub Pages: max-age=600) cannot mix old and new files.
// VERSION is written by scripts/bump-version.sh (source: the VERSION file). Do not edit it by hand.
var VERSION = "1";
var PREFIX = "palermo-";   // the origin is shared with other games: touch only caches with this prefix
var CACHE = PREFIX + "v" + VERSION;
var CORE = [
  "./",
  "index.html",
  "css/styles.css?v=" + VERSION,
  "js/vendor/peerjs.min.js?v=" + VERSION,
  "js/vendor/qrcode.js?v=" + VERSION,
  "js/i18n.js?v=" + VERSION,
  "js/engine.js?v=" + VERSION,
  "js/net.js?v=" + VERSION,
  "js/sound.js?v=" + VERSION,
  "js/art.js?v=" + VERSION,
  "js/app.js?v=" + VERSION,
  "fonts/rubik-latin.woff2",
  "fonts/rubik-latin-ext.woff2",
  "fonts/rubik-cyrillic.woff2",
  "manifest.webmanifest",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/apple-touch-icon.png",
  "icons/favicon-32.png"
];
var NET_TIMEOUT = 3000;

function fresh(url){ return new Request(url, {cache:"no-cache"}); }

self.addEventListener("install", function(e){
  e.waitUntil(caches.open(CACHE).then(function(c){
    return c.addAll(CORE.map(fresh));
  }).then(function(){ return self.skipWaiting(); }));
});

self.addEventListener("activate", function(e){
  e.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(k){ return k.indexOf(PREFIX)===0 && k!==CACHE; }).map(function(k){ return caches.delete(k); }));
  }).then(function(){ return self.clients.claim(); }));
});

function networkFirst(req){
  return caches.open(CACHE).then(function(cache){
    var net = fetch(req.url, {cache:"no-cache", credentials:"same-origin"}).then(function(res){
      if(res.ok) cache.put(req, res.clone());
      return res;
    });
    var fallback = function(){
      return cache.match(req, {ignoreSearch:true}).then(function(hit){
        return hit || (req.mode==="navigate" ? cache.match("index.html") : null) || net;
      });
    };
    var timer = new Promise(function(resolve){ setTimeout(resolve, NET_TIMEOUT); }).then(fallback);
    return Promise.race([net.catch(fallback), timer]);
  });
}
function cacheFirst(req){
  return caches.open(CACHE).then(function(cache){
    return cache.match(req).then(function(hit){
      return hit || fetch(req).then(function(res){ if(res.ok) cache.put(req, res.clone()); return res; });
    });
  });
}

self.addEventListener("fetch", function(e){
  var url = new URL(e.request.url);
  if(e.request.method!=="GET" || url.origin!==self.location.origin) return;
  e.respondWith(/\/fonts\//.test(url.pathname) ? cacheFirst(e.request) : networkFirst(e.request));
});
