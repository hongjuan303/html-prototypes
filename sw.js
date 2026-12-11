const DB_NAME = '__proto_vault_v1';
const STORE = 'session';
let memKey = null;
let memExp = 0;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.geojson': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.pdf': 'application/pdf',
  '.webm': 'video/webm',
  '.mp4': 'video/mp4',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.mmd': 'text/plain; charset=utf-8',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.zip': 'application/zip'
};

function mimeOf(pathname) {
  const dot = pathname.lastIndexOf('.');
  if (dot < 0) return 'application/octet-stream';
  return MIME[pathname.slice(dot).toLowerCase()] || 'application/octet-stream';
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getCryptoKey() {
  if (memKey && memExp > Date.now()) return memKey;
  try {
    const db = await openDb();
    const rec = await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readonly');
      const g = tx.objectStore(STORE).get('k');
      g.onsuccess = () => resolve(g.result || null);
      g.onerror = () => resolve(null);
    });
    if (rec && rec.raw && rec.exp > Date.now()) {
      memKey = await crypto.subtle.importKey('raw', rec.raw, { name: 'AES-GCM' }, false, ['decrypt']);
      memExp = rec.exp;
      return memKey;
    }
  } catch {}
  memKey = null;
  memExp = 0;
  return null;
}

self.addEventListener('install', () => { self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(self.clients.claim()); });

self.addEventListener('message', (e) => {
  const data = e.data || {};
  if (data.type === 'SET_KEY' && data.raw) {
    e.waitUntil((async () => {
      memKey = await crypto.subtle.importKey('raw', data.raw, { name: 'AES-GCM' }, false, ['decrypt']);
      memExp = Date.now() + 30 * 24 * 3600 * 1000;
      await self.clients.claim();
      if (e.ports && e.ports[0]) e.ports[0].postMessage({ ok: true });
    })());
  } else if (data.type === 'CLAIM') {
    e.waitUntil(self.clients.claim());
  } else if (data.type === 'CLEAR_KEY') {
    memKey = null;
    memExp = 0;
  }
});

async function clearStoredKey() {
  memKey = null;
  memExp = 0;
  try {
    const db = await openDb();
    await new Promise((resolve) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).delete('k');
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {}
}

async function fetchAndDecrypt(encUrl, key) {
  const res = await fetch(encUrl, { cache: 'no-cache' });
  if (!res.ok) return { state: 'missing', buf: null };
  const buf = new Uint8Array(await res.arrayBuffer());
  if (buf.byteLength < 28) return { state: 'missing', buf: null };
  const iv = buf.slice(0, 12);
  const ct = buf.slice(12);
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, ct);
    return { state: 'ok', buf: plain };
  } catch {
    return { state: 'bad_key', buf: null };
  }
}

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' && req.method !== 'HEAD') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  const scopePath = new URL(self.registration.scope).pathname; // e.g. '/html-prototypes/'
  if (!url.pathname.startsWith(scopePath)) return;

  const rel = url.pathname.slice(scopePath.length);
  if (rel === 'sw.js' || rel === 'gate.js' || rel === 'auth-check.bin' || rel.endsWith('.enc')) return;

  // Allow explicit ?lock=1 navigation to hit static gate HTML so gate.js clears session
  if (req.mode === 'navigate' && url.searchParams.get('lock') === '1') return;

  e.respondWith((async () => {
    // Normalize directory URLs without trailing slash so relative asset paths always resolve properly
    const lastSeg = url.pathname.split('/').pop() || '';
    if (!url.pathname.endsWith('/') && !lastSeg.includes('.')) {
      return Response.redirect(url.origin + url.pathname + '/' + url.search + url.hash, 302);
    }

    const key = await getCryptoKey();
    if (!key) {
      if (req.mode === 'navigate') {
        const gateRes = await fetch(scopePath + 'index.html', { cache: 'no-store' });
        return new Response(await gateRes.arrayBuffer(), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      }
      return new Response('Unauthorized', { status: 401 });
    }

    let targetPath = url.pathname.endsWith('/') ? (url.pathname + 'index.html') : url.pathname;
    let resObj = await fetchAndDecrypt(url.origin + targetPath + '.enc', key);

    // If the .enc file exists (HTTP 200) but AES-GCM decryption failed, the cached key is stale:
    // clear it immediately and return the Password Gate on navigation instead of a false 404.
    if (resObj.state === 'bad_key') {
      await clearStoredKey();
      if (req.mode === 'navigate') {
        const gateRes = await fetch(scopePath + 'index.html', { cache: 'no-store' });
        return new Response(await gateRes.arrayBuffer(), {
          status: 200,
          headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
        });
      }
      return new Response('Unauthorized', { status: 401 });
    }

    let plain = resObj.buf;

    // SPA client-side route fallback for sub-apps
    if (!plain && req.mode === 'navigate') {
      const subDir = rel.split('/')[0];
      if (subDir && !subDir.includes('.')) {
        const spaPath = scopePath + subDir + '/index.html';
        const spaRes = await fetchAndDecrypt(url.origin + spaPath + '.enc', key);
        if (spaRes.state === 'bad_key') {
          await clearStoredKey();
          const gateRes = await fetch(scopePath + 'index.html', { cache: 'no-store' });
          return new Response(await gateRes.arrayBuffer(), {
            status: 200,
            headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' }
          });
        }
        if (spaRes.buf) {
          plain = spaRes.buf;
          targetPath = spaPath;
        }
      }
    }

    if (!plain) {
      return new Response('Not Found', { status: 404 });
    }

    const mime = mimeOf(targetPath);
    const total = plain.byteLength;
    const rangeHeader = req.headers.get('range');
    if (rangeHeader && /^bytes=\d*-\d*$/.test(rangeHeader)) {
      const [sStr, eStr] = rangeHeader.replace('bytes=', '').split('-');
      const start = sStr ? parseInt(sStr, 10) : 0;
      const end = eStr ? Math.min(parseInt(eStr, 10), total - 1) : total - 1;
      if (start <= end && start < total) {
        const chunk = plain.slice(start, end + 1);
        return new Response(req.method === 'HEAD' ? null : chunk, {
          status: 206,
          headers: {
            'Content-Type': mime,
            'Content-Length': String(chunk.byteLength),
            'Content-Range': `bytes ${start}-${end}/${total}`,
            'Accept-Ranges': 'bytes',
            'Cache-Control': 'no-store'
          }
        });
      }
    }

    return new Response(req.method === 'HEAD' ? null : plain, {
      status: 200,
      headers: {
        'Content-Type': mime,
        'Content-Length': String(total),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store'
      }
    });
  })());
});
