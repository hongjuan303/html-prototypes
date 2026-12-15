(() => {
  const DB_NAME = '__proto_vault_v1';
  const STORE = 'session';
  const TTL_MS = 30 * 24 * 3600 * 1000;
  const ITER = 200000;

  const scriptEl = document.currentScript;
  const ctrlUrl = navigator.serviceWorker && navigator.serviceWorker.controller && navigator.serviceWorker.controller.scriptURL;
  const baseUrl = ctrlUrl ? new URL('./', ctrlUrl) : new URL('./', scriptEl.src);
  const swUrl = new URL('sw.js', baseUrl).pathname;
  const scopePath = baseUrl.pathname;
  const checkUrl = new URL('auth-check.bin', baseUrl).href;

  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function loadKey() {
    try {
      const db = await openDb();
      return await new Promise((resolve) => {
        const tx = db.transaction(STORE, 'readonly');
        const g = tx.objectStore(STORE).get('k');
        g.onsuccess = () => {
          const v = g.result;
          if (v && v.raw && v.exp > Date.now()) resolve(v.raw);
          else resolve(null);
        };
        g.onerror = () => resolve(null);
      });
    } catch { return null; }
  }
  async function saveKey(rawBytes) {
    const db = await openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      tx.objectStore(STORE).put({ raw: rawBytes, exp: Date.now() + TTL_MS }, 'k');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
  async function clearKey() {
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

  async function ensureSwAndActivateKey(rawBytes) {
    if (!('serviceWorker' in navigator)) {
      throw new Error('当前浏览器环境不支持加密解密组件（需 HTTPS 或 localhost）');
    }
    const reg = await navigator.serviceWorker.register(swUrl, { scope: scopePath });
    await navigator.serviceWorker.ready;

    const sendKey = (worker) => new Promise((resolve) => {
      const ch = new MessageChannel();
      const timer = setTimeout(resolve, 1200);
      ch.port1.onmessage = () => { clearTimeout(timer); resolve(); };
      worker.postMessage({ type: 'SET_KEY', raw: rawBytes }, [ch.port2]);
    });

    const active = reg.active || navigator.serviceWorker.controller;
    if (active) await sendKey(active);

    if (!navigator.serviceWorker.controller) {
      await new Promise((resolve) => {
        const done = () => { navigator.serviceWorker.removeEventListener('controllerchange', done); resolve(); };
        navigator.serviceWorker.addEventListener('controllerchange', done);
        if (reg.active) reg.active.postMessage({ type: 'CLAIM' });
        setTimeout(done, 1200);
      });
      if (navigator.serviceWorker.controller) {
        await sendKey(navigator.serviceWorker.controller);
      }
    }
  }

  async function verifyRawKey(rawBytes, checkBuf) {
    const verifyIv = checkBuf.slice(16, 28);
    const verifyCt = checkBuf.slice(28);
    const aesKey = await crypto.subtle.importKey('raw', rawBytes, { name: 'AES-GCM' }, false, ['decrypt']);
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: verifyIv }, aesKey, verifyCt);
    const txt = new TextDecoder().decode(pt);
    return txt === 'PROTO_AUTH_OK_V1';
  }

  function showForm(msg) {
    document.getElementById('gate-boot').hidden = true;
    document.getElementById('gate-form-wrap').hidden = false;
    if (msg) document.getElementById('gate-err').textContent = msg;
    document.getElementById('gate-pwd')?.focus();
  }

  async function boot() {
    const params = new URLSearchParams(location.search);
    if (params.get('lock') === '1') {
      await clearKey();
      if (navigator.serviceWorker?.controller) {
        navigator.serviceWorker.controller.postMessage({ type: 'CLEAR_KEY' });
      }
      params.delete('lock');
      const clean = location.pathname + (params.toString() ? '?' + params.toString() : '') + location.hash;
      history.replaceState(null, '', clean);
      return showForm('已退出锁定，请重新输入口令');
    }

    const saved = await loadKey();
    if (saved) {
      try {
        const resp = await fetch(checkUrl, { cache: 'no-store' });
        const buf = new Uint8Array(await resp.arrayBuffer());
        if (await verifyRawKey(saved, buf)) {
          await ensureSwAndActivateKey(saved);
          const guardKey = '__sw_reload_' + location.pathname;
          const tries = Number(sessionStorage.getItem(guardKey) || '0');
          if (tries < 2) {
            sessionStorage.setItem(guardKey, String(tries + 1));
            location.reload();
            return;
          }
          sessionStorage.removeItem(guardKey);
        } else {
          await clearKey();
        }
      } catch {
        await clearKey();
      }
    }
    showForm('');
  }

  document.getElementById('gate-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pwd = document.getElementById('gate-pwd').value;
    const btn = document.getElementById('gate-btn');
    const errEl = document.getElementById('gate-err');
    errEl.textContent = '';
    btn.disabled = true;
    btn.textContent = '正在解密验证...';
    try {
      const resp = await fetch(checkUrl, { cache: 'no-store' });
      if (!resp.ok) throw new Error('验证数据加载失败');
      const buf = new Uint8Array(await resp.arrayBuffer());
      const salt = buf.slice(0, 16);

      const baseKey = await crypto.subtle.importKey('raw', new TextEncoder().encode(pwd), 'PBKDF2', false, ['deriveBits']);
      const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITER, hash: 'SHA-256' }, baseKey, 256);
      const rawBytes = new Uint8Array(bits);

      const ok = await verifyRawKey(rawBytes, buf);
      if (!ok) throw new Error('口令不正确');

      await saveKey(rawBytes);
      await ensureSwAndActivateKey(rawBytes);
      sessionStorage.removeItem('__sw_reload_' + location.pathname);
      location.reload();
    } catch {
      errEl.textContent = '访问口令错误，请重试';
      btn.disabled = false;
      btn.textContent = '验证并进入';
      document.getElementById('gate-pwd').select();
    }
  });

  boot();
})();
