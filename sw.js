// Offline: everything the app needs is kept on the first visit.
// Change the number when a file changes.
const CACHE = 'dynagraph-v3';
const MATH = 'https://cdnjs.cloudflare.com/ajax/libs/mathjs/11.8.0/math.min.js';
const FILES = [
    './', 'index.html', 'css/style.css', 'js/motion.js', 'js/wires.js', 'js/graphs.js', 'js/code.js', 'js/main.js', 'manifest.json', 'svg/favicon.svg',
    'fonts/SpaceMono-Regular.woff2', 'fonts/SpaceMono-Bold.woff2', 'img/icons/icon-192.png', 'img/icons/icon-512.png', MATH
];

self.addEventListener('install', event => {
    const all = FILES.map(file => new Request(file, { cache: 'reload' }));
    event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(all)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', event => {
    event.waitUntil(caches.keys()
        .then(names => Promise.all(names.filter(name => name.startsWith('dynagraph') && name !== CACHE).map(name => caches.delete(name))))
        .then(() => self.clients.claim()));
});

// The kept copy at once, and a fresh one for the next visit
self.addEventListener('fetch', event => {
    const { request } = event;
    const own = request.url.startsWith(self.registration.scope);
    if (request.method !== 'GET' || !(own || request.url === MATH)) return;
    event.respondWith((async () => {
        const cache = await caches.open(CACHE);
        const kept = await cache.match(request, { ignoreSearch: own });
        if (kept && !own) return kept; // this version of math.js never changes
        const fresh = fetch(request).then(answer => {
            if (answer.ok) cache.put(request, answer.clone());
            return answer;
        });
        if (!kept) return fresh.catch(() => request.mode === 'navigate' ? cache.match('index.html') : Response.error());
        event.waitUntil(fresh.catch(() => {}));
        return kept;
    })());
});
