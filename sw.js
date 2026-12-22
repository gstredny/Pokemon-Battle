// Keeps a copy of the game so it still plays with no connection. When online,
// every file comes from the network first, so a new version shows right away.
// Bump CACHE_VERSION whenever you change index.html or the artwork.
const CACHE_VERSION = 'pokemon-battle-v43';

const CDN = [
  'https://unpkg.com/react@18.3.1/umd/react.production.min.js',
  'https://unpkg.com/react-dom@18.3.1/umd/react-dom.production.min.js',
  'https://unpkg.com/@babel/standalone@8.1.9/babel.min.js',
];

// Take over at once. Saving the whole game (about 65 MB) happens afterwards, so
// a phone never has to finish that download before it sees the new version.
self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
  keepSaving();
});

// A phone may stop this worker long before the whole game is saved, so the page
// asks again each time it opens, and saving goes on from where it stopped.
self.addEventListener('message', event => {
  if (event.data === 'save') event.waitUntil(keepSaving());
});

let saving = null;
function keepSaving() {
  saving ??= saveWholeGame().finally(() => { saving = null; });
  return saving;
}

async function saveWholeGame() {
  const cache = await caches.open(CACHE_VERSION);
  // Save the libraries needed to boot before the optional artwork and places.
  for (const url of CDN) {
    if (await cache.match(url)) continue;
    await cache.add(new Request(url, { mode: 'cors' })).catch(() => {});
  }
  const local = await fetch('assets.json', { cache: 'reload' }).then(r => r.json()).catch(() => []);
  // One file at a time, skipping any already saved, so a slow phone keeps its
  // connection for the game and a failure only skips that one file.
  for (const url of local) {
    if (await cache.match(url)) continue;
    await cache.add(new Request(url, { cache: 'reload' })).catch(() => {});
  }
}

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  event.respondWith((async () => {
    try {
      const res = await fetch(event.request);
      if (res.ok || res.type === 'opaque') {
        const copy = res.clone();
        caches.open(CACHE_VERSION).then(cache => cache.put(event.request, copy)).catch(() => {});
      }
      return res;
    } catch (err) {
      const hit = await caches.match(event.request) ||
        (event.request.mode === 'navigate' ? await caches.match('index.html') : null);
      if (hit) return hit;
      throw err;
    }
  })());
});
