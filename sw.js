// שומר את מעטפת האפליקציה כדי שתיפתח מהר וגם בלי חיבור. הנתונים עצמם נשמרים על ידי Firestore.
const CACHE = 'wedding-v1';
const SHELL = ['./', 'index.html', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'firebase-config.js'];
const HOSTS = [self.location.origin, 'https://www.gstatic.com', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !HOSTS.some(h => req.url.startsWith(h))) return;
  e.respondWith(
    fetch(req).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
      return res;
    }).catch(() => caches.match(req).then(r => r || caches.match('index.html')))
  );
});

// התראת push מהשרת (FCM). כל push חייב להציג התראה.
self.addEventListener('push', e => {
  let p = {};
  try { p = e.data ? e.data.json() : {}; } catch (_) { p = {}; }
  const d = p.data || p.notification || p;
  e.waitUntil(self.registration.showNotification(d.title || 'תזכורת', {
    body: d.body || '', tag: d.tag || 'reminder', icon: 'icon-192.png', badge: 'icon-192.png', dir: 'rtl', lang: 'he', data: { url: d.url || './' }
  }));
});
// לחיצה על ההתראה פותחת את האפליקציה
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.length ? l[0].focus() : self.clients.openWindow((e.notification.data && e.notification.data.url) || './')));
});
