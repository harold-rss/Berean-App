// Service worker: keeps a full copy of the app's own files (fonts included), so it opens at once
// and works offline. Bump VERSION whenever app files change.
//
// Each version is one complete set. The app opens from the saved set without waiting for the
// network; a new set is fetched whole in the background and only then takes over, so the page
// and its scripts never come from two versions. js/app.js reloads into it (or offers to).
const VERSION = 'berean-v22';
const FONTS = ['karla-latin-wght-normal', 'karla-latin-ext-wght-normal', 'shrikhand-latin-400-normal', 'shrikhand-latin-ext-400-normal',
  ...['latin', 'latin-ext'].flatMap((r) => ['400-normal', '400-italic', '500-normal', '600-normal'].map((w) => `spectral-${r}-${w}`))];
const FILES = [
  'index.html', 'css/fonts.css', 'css/app.css', 'manifest.webmanifest',
  'js/theme.js', 'js/app.js', 'js/db.js', 'js/sync.js', 'js/search.js', 'js/version.js', 'js/swipe.js',
  'icons/icon-192.png', 'icons/icon-512.png', 'icons/icon-maskable-512.png', 'icons/apple-touch-icon.png', 'icons/favicon-32.png',
  ...FONTS.map((f) => `fonts/${f}.woff2`),
];

// ?v= asks for this version by name, so no cache on the way can hand back an older file.
async function save() {
  const c = await caches.open(VERSION);
  await Promise.all(FILES.map(async (f) => {
    const res = await fetch(`${f}?v=${VERSION}`, { cache: 'reload' });
    if (!res.ok) throw new Error(`${f}: ${res.status}`);
    await c.put(f, res);
  }));
}

self.addEventListener('install', (e) => {
  e.waitUntil(save().then(() => self.skipWaiting()));
});

// Only Berean's own old copies are cleared: his other apps live on the same address and keep
// their saved copies in the same place.
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k.startsWith('berean-') && k !== VERSION).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

const ROOT = new URL('./', self.location).pathname;
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  // GitHub API calls are never cached (the text lives in IndexedDB).
  if (e.request.method !== 'GET' || url.origin !== self.location.origin || !url.pathname.startsWith(ROOT)) return;
  const name = url.pathname.slice(ROOT.length) || 'index.html';
  if (!FILES.includes(name)) return;
  e.respondWith((async () => {
    const hit = await (await caches.open(VERSION)).match(name);
    if (hit) return hit;
    e.waitUntil(save().catch(() => {})); // the saved set was cleared: put it back
    return fetch(e.request);
  })());
});
