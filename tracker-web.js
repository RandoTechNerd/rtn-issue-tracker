/* Browser backend: implements the window.tracker API that app.js, logger.js and
   dashboard.js talk to, entirely in the page.

   Two places to keep issues:
   - "This browser": IndexedDB on this device. The live demo uses this, seeded with examples.
   - A folder you pick (Chrome / Edge, File System Access API): a NAS share, a synced folder
     or a local folder. Everyone pointing at the same folder shares one tracker.

   Nothing is ever sent over the network: there is no server, only this page and your files. */
(() => {
  const DEFAULTS = {
    appName: 'Issue Tracker', orgName: '', accentColor: '#E8603B', loggerSubtitle: '', contactLine: '',
    starterPassword: 'changeme', departmentLabel: 'Department', departments: ['General'],
    referenceLabel: 'Related IDs', referenceKinds: [], appModules: [], ticketColumnTitle: 'Ticket #',
    ticketPrefix: '', copyTargetName: 'chat or email', version: '1.0.0', demoMode: false, githubUrl: '',
  };
  const BRAND = Object.assign({}, DEFAULTS, window.TRACKER_BRANDING || {});
  ['departments', 'referenceKinds', 'appModules'].forEach((k) => {
    BRAND[k] = (Array.isArray(BRAND[k]) ? BRAND[k] : DEFAULTS[k]).map(String).filter(Boolean);
  });
  if (!BRAND.departments.length) BRAND.departments = DEFAULTS.departments;

  const MARKER = '\n===ISSUE_DATA_START===\n';
  const MARKER_BYTES = new TextEncoder().encode(MARKER);
  const STATE_FILE = 'tracker_dashboard_state.json';
  const ACCESS_FILE = 'tracker_access.json';
  const COLUMNS_FILE = 'tracker_columns.json';
  const POLL_MS = 15000;
  const TAIL_BYTES = 32 * 1024;
  const CFG_KEY = 'rtn_tracker_config';
  const SEEDED_KEY = 'rtn_tracker_seeded';

  // ------------------------------------------------------------------ IndexedDB

  let dbPromise = null;
  function db() {
    if (!dbPromise) {
      dbPromise = new Promise((resolve, reject) => {
        const req = indexedDB.open('rtn-issue-tracker', 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore('files', { keyPath: 'name' });
          req.result.createObjectStore('kv');
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    }
    return dbPromise;
  }
  async function idb(store, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const t = d.transaction(store, mode);
      const req = fn(t.objectStore(store));
      t.oncomplete = () => resolve(req ? req.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  }
  const kvGet = (key) => idb('kv', 'readonly', (s) => s.get(key));
  const kvSet = (key, value) => idb('kv', 'readwrite', (s) => s.put(value, key));

  const toBlob = (data, type) => (data instanceof Blob ? data : new Blob([data], { type: type || '' }));

  const BrowserStore = {
    kind: 'browser',
    label: 'This browser',
    async ok() { return { ok: true, writable: true }; },
    async list() {
      const rows = await idb('files', 'readonly', (s) => s.getAll());
      return rows.map((r) => ({ name: r.name, size: r.blob.size, lastModified: r.lastModified }));
    },
    async read(name) {
      const row = await idb('files', 'readonly', (s) => s.get(name));
      return row ? row.blob : null;
    },
    async write(name, data, type) {
      await idb('files', 'readwrite', (s) => s.put({ name, blob: toBlob(data, type), lastModified: Date.now() }));
    },
    async clear() { await idb('files', 'readwrite', (s) => s.clear()); },
  };

  function folderStore(handle) {
    const opts = { mode: 'readwrite' };
    return {
      kind: 'folder',
      label: `Folder: ${handle.name}`,
      handle,
      async permission(ask) {
        let p = await handle.queryPermission(opts);
        if (p !== 'granted' && ask) p = await handle.requestPermission(opts);
        return p;
      },
      async ok() {
        const p = await this.permission(false);
        if (p === 'granted') return { ok: true, writable: true };
        return {
          ok: false,
          needsPermission: true,
          error: 'The browser needs your OK to open this folder again. Click the status pill to reconnect.',
        };
      },
      async list() {
        const out = [];
        for await (const [name, h] of handle.entries()) {
          if (h.kind !== 'file') continue;
          const f = await h.getFile();
          out.push({ name, size: f.size, lastModified: f.lastModified });
        }
        return out;
      },
      async read(name) {
        try { return await (await handle.getFileHandle(name)).getFile(); } catch { return null; }
      },
      async write(name, data, type) {
        const fh = await handle.getFileHandle(name, { create: true });
        const w = await fh.createWritable();
        await w.write(toBlob(data, type));
        await w.close();
      },
    };
  }

  // ------------------------------------------------------------------ config

  function loadConfig() {
    const defaults = { initials: '', department: BRAND.departments[0], startTab: 'logger', mode: 'browser' };
    try { return Object.assign(defaults, JSON.parse(localStorage.getItem(CFG_KEY) || '{}')); } catch { return defaults; }
  }
  function saveConfig(cfg) { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); return withDir(cfg); }

  let store = BrowserStore;
  let pending = null; // a storage choice made in Settings, applied on Save
  const withDir = (cfg) => Object.assign({}, cfg, { issuesDir: store.label });

  const ready = (async () => {
    const cfg = loadConfig();
    if (cfg.mode === 'folder') {
      try {
        const handle = await kvGet('folderHandle');
        if (handle) store = folderStore(handle);
      } catch { /* fall back to the browser store */ }
    }
    if (store === BrowserStore && !localStorage.getItem(SEEDED_KEY) && window.TrackerSeed) {
      const existing = await BrowserStore.list();
      if (!existing.length) await window.TrackerSeed.seed(seedApi());
      localStorage.setItem(SEEDED_KEY, '1');
    }
  })();

  // ------------------------------------------------------------------ helpers

  function lastIndexOfBytes(hay, needle) {
    outer: for (let i = hay.length - needle.length; i >= 0; i -= 1) {
      for (let j = 0; j < needle.length; j += 1) if (hay[i + j] !== needle[j]) continue outer;
      return i;
    }
    return -1;
  }

  async function readJson(name) {
    try {
      const blob = await store.read(name);
      return blob ? JSON.parse(await blob.text()) : null;
    } catch { return null; }
  }
  const writeJson = (name, obj) => store.write(name, JSON.stringify(obj, null, 2), 'application/json');

  function dataUrlToBlob(url) {
    const [head, body] = String(url || '').split(',');
    const bin = atob(body || '');
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: (/data:([^;]+)/.exec(head) || [])[1] || 'image/jpeg' });
  }

  async function sha256(value) {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(value).trim().toLowerCase()));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }

  function download(blob, name) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }

  async function uniqueName(fileName) {
    const names = new Set((await store.list()).map((f) => f.name));
    const dot = fileName.lastIndexOf('.');
    const stem = fileName.slice(0, dot);
    const ext = fileName.slice(dot);
    let candidate = fileName;
    let n = 1;
    while (names.has(candidate)) { candidate = `${stem} (${n})${ext}`; n += 1; }
    return candidate;
  }

  // ------------------------------------------------------------------ state merge

  // Per-field merge (only the fields you touched are written), plus comments: merged by id,
  // so two people commenting at once both keep their comment.
  async function mergeAndSave(changes) {
    const remote = (await readJson(STATE_FILE)) || {};
    for (const [id, fields] of Object.entries(changes || {})) {
      const cur = Object.assign({}, remote[id]);
      for (const [key, value] of Object.entries(fields)) {
        if (key === 'comments' && Array.isArray(value)) {
          const map = new Map((cur.comments || []).map((c) => [c.id, c]));
          value.forEach((c) => map.set(c.id, Object.assign({}, map.get(c.id), c)));
          cur.comments = [...map.values()].sort((a, b) => String(a.at).localeCompare(String(b.at)));
        } else {
          cur[key] = value;
        }
      }
      remote[id] = cur;
    }
    await writeJson(STATE_FILE, remote);
    return remote;
  }

  // ------------------------------------------------------------------ passwords

  async function builtIn() {
    return [{ id: 'builtin-starter', label: 'Starter password (built-in)', hash: await sha256(BRAND.starterPassword || 'changeme') }];
  }
  async function readAccess() {
    const parsed = await readJson(ACCESS_FILE);
    return parsed && Array.isArray(parsed.passwords) && parsed.passwords.length ? parsed.passwords : null;
  }
  async function effectiveAccess() { return (await readAccess()) || builtIn(); }

  // ------------------------------------------------------------------ shared people + columns

  async function readShared() {
    const parsed = (await readJson(COLUMNS_FILE)) || {};
    return { people: Array.isArray(parsed.people) ? parsed.people : [], columns: Array.isArray(parsed.columns) ? parsed.columns : [] };
  }
  async function mutateShared(mutator) {
    const data = await readShared();
    const result = mutator(data);
    await writeJson(COLUMNS_FILE, data);
    return Object.assign({ ok: true }, result || {}, { shared: data });
  }

  // ------------------------------------------------------------------ scanning

  const cache = new Map();
  async function readIssueData(name, size) {
    const blob = await store.read(name);
    if (!blob) return null;
    const tail = new Uint8Array(await blob.slice(Math.max(0, size - TAIL_BYTES)).arrayBuffer());
    let idx = lastIndexOfBytes(tail, MARKER_BYTES);
    let bytes = tail;
    if (idx === -1) {
      bytes = new Uint8Array(await blob.arrayBuffer());
      idx = lastIndexOfBytes(bytes, MARKER_BYTES);
      if (idx === -1) return null;
    }
    try { return JSON.parse(new TextDecoder().decode(bytes.subarray(idx + MARKER_BYTES.length))); } catch { return null; }
  }

  async function scanIssues() {
    const files = await store.list();
    const issues = [];
    const skipped = [];
    const seen = new Set();
    for (const f of files.filter((x) => /\.jpe?g$/i.test(x.name))) {
      seen.add(f.name);
      const hit = cache.get(f.name);
      if (hit && hit.size === f.size && hit.lastModified === f.lastModified) { issues.push(hit.issue); continue; }
      const data = await readIssueData(f.name, f.size);
      if (!data) { skipped.push(f.name); continue; }
      const issue = Object.assign({}, data, { _file: f.name, _mtime: f.lastModified });
      cache.set(f.name, { size: f.size, lastModified: f.lastModified, issue });
      issues.push(issue);
    }
    for (const name of cache.keys()) if (!seen.has(name)) cache.delete(name);
    return { issues, skipped, state: (await readJson(STATE_FILE)) || {} };
  }

  async function signature() {
    try {
      const files = await store.list();
      const state = files.find((f) => f.name === STATE_FILE);
      return `${files.map((f) => f.name).sort().join('|')}::${state ? state.lastModified : 0}`;
    } catch { return null; }
  }

  let watching = false;
  let lastSig = null;
  const listeners = [];
  setInterval(async () => {
    if (!watching) return;
    const sig = await signature();
    if (sig && lastSig && sig !== lastSig) listeners.forEach((cb) => cb());
    lastSig = sig;
  }, POLL_MS);

  // ------------------------------------------------------------------ issue files

  async function writeIssue(issueData, imageBase64, extraImages, fileName) {
    const name = await uniqueName(fileName);
    const stem = name.slice(0, name.lastIndexOf('.'));
    const extraFiles = [];
    for (let i = 0; i < (extraImages || []).length; i += 1) {
      const extraName = await uniqueName(`${stem}_${i + 2}.jpg`);
      await store.write(extraName, dataUrlToBlob(extraImages[i]));
      extraFiles.push(extraName);
    }
    const payload = Object.assign({}, issueData, { extraFiles });
    await store.write(name, new Blob([dataUrlToBlob(imageBase64), MARKER + JSON.stringify(payload)], { type: 'image/jpeg' }));
    return { name, extraFiles };
  }

  // The seed script writes through the same functions, with past timestamps.
  function seedApi() {
    return {
      brand: BRAND,
      writeIssue,
      writeAttachment: async (dataUrlOrBlob, name) => {
        await BrowserStore.write(name, typeof dataUrlOrBlob === 'string' ? dataUrlToBlob(dataUrlOrBlob) : dataUrlOrBlob);
        return name;
      },
      writeJson,
    };
  }

  // ------------------------------------------------------------------ the API

  const guard = (fn) => async (...args) => {
    await ready;
    try { return await fn(...args); } catch (e) { return { ok: false, error: e.message || String(e) }; }
  };

  window.tracker = {
    branding: BRAND,
    web: true,
    folderSupported: typeof window.showDirectoryPicker === 'function',

    getInfo: async () => { await ready; return { version: BRAND.version, execPath: store.label, portable: false, web: true }; },
    copyToClipboard: async (text) => {
      const value = String(text == null ? '' : text);
      try { await navigator.clipboard.writeText(value); } catch {
        const ta = document.createElement('textarea');
        ta.value = value; document.body.appendChild(ta); ta.select();
        document.execCommand('copy'); ta.remove();
      }
      return true;
    },
    focusWindow: async () => true,

    getConfig: async () => { await ready; return withDir(loadConfig()); },
    setConfig: guard(async (patch) => {
      const cfg = Object.assign(loadConfig(), patch);
      delete cfg.issuesDir;
      if (pending) {
        if (pending.mode === 'folder') {
          await kvSet('folderHandle', pending.handle);
          store = folderStore(pending.handle);
        } else {
          store = BrowserStore;
        }
        cfg.mode = pending.mode;
        cache.clear();
        pending = null;
      }
      return saveConfig(cfg);
    }),
    pickFolder: async () => {
      if (typeof window.showDirectoryPicker !== 'function') return null;
      try {
        const handle = await window.showDirectoryPicker({ id: 'rtn-issues', mode: 'readwrite' });
        pending = { mode: 'folder', handle };
        return { issuesDir: `Folder: ${handle.name}` };
      } catch { return null; }
    },
    useBrowserStorage: () => { pending = { mode: 'browser' }; return { issuesDir: BrowserStore.label }; },
    cancelPending: () => { pending = null; },
    storageKind: () => store.kind,
    reconnect: guard(async () => (store.permission ? (await store.permission(true)) === 'granted' : true)),
    resetDemo: guard(async () => {
      await BrowserStore.clear();
      cache.clear();
      if (window.TrackerSeed) await window.TrackerSeed.seed(seedApi());
      return { ok: true };
    }),

    openFolder: async () => false,
    revealFile: guard(async (file) => {
      const blob = await store.read(file);
      if (blob) download(blob, file);
    }),

    verifyPassword: guard(async (password) => {
      const hash = await sha256(password);
      return (await effectiveAccess()).some((entry) => entry.hash === hash);
    }),
    listPasswords: guard(async () => {
      const saved = await readAccess();
      const list = saved || (await builtIn());
      return { usingBuiltIns: !saved, passwords: list.map(({ id, label, addedBy, addedAt }) => ({ id, label, addedBy, addedAt })) };
    }),
    addPassword: guard(async ({ label, password, addedBy }) => {
      const clean = String(password || '').trim();
      if (clean.length < 3) return { ok: false, error: 'Password must be at least 3 characters.' };
      const list = [...(await effectiveAccess())];
      const hash = await sha256(clean);
      if (list.some((e) => e.hash === hash)) return { ok: false, error: 'That password is already on the list.' };
      list.push({
        id: `pw-${crypto.getRandomValues(new Uint32Array(2)).join('')}`,
        label: String(label || '').trim() || `Added by ${addedBy || 'unknown'}`,
        hash, addedBy: addedBy || null, addedAt: new Date().toISOString(),
      });
      await writeJson(ACCESS_FILE, { passwords: list });
      return { ok: true };
    }),
    removePassword: guard(async (id) => {
      const list = await effectiveAccess();
      const remaining = list.filter((e) => e.id !== id);
      if (!remaining.length) return { ok: false, error: 'At least one password must remain, or nobody can open the dashboard.' };
      if (remaining.length === list.length) return { ok: false, error: 'That password is no longer on the list.' };
      await writeJson(ACCESS_FILE, { passwords: remaining });
      return { ok: true };
    }),

    getShared: guard(readShared),
    addPeople: guard(async (raw) => {
      const names = String(raw || '').split(/[,;\t\r\n]+/).map((n) => n.trim()).filter(Boolean);
      if (!names.length) return { ok: false, error: 'Nothing to add.' };
      return mutateShared((data) => {
        const seen = new Set(data.people.map((p) => p.toLowerCase()));
        let added = 0;
        names.forEach((n) => { if (!seen.has(n.toLowerCase())) { data.people.push(n); seen.add(n.toLowerCase()); added += 1; } });
        data.people.sort((a, b) => a.localeCompare(b));
        return { added, skipped: names.length - added };
      });
    }),
    removePerson: guard(async (name) => mutateShared((data) => {
      data.people = data.people.filter((p) => p.toLowerCase() !== String(name).toLowerCase());
    })),
    addColumn: guard(async ({ title, type }) => {
      const clean = String(title || '').trim();
      if (!clean) return { ok: false, error: 'Give the column a name.' };
      return mutateShared((data) => {
        if (data.columns.some((c) => c.title.toLowerCase() === clean.toLowerCase())) throw new Error('A column with that name already exists.');
        const slug = clean.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 'col';
        let id = `x_${slug}`;
        let n = 2;
        while (data.columns.some((c) => c.id === id)) { id = `x_${slug}_${n}`; n += 1; }
        data.columns.push({ id, title: clean, type: type === 'people' ? 'people' : 'text' });
        return { id };
      });
    }),
    removeColumn: guard(async (id) => mutateShared((data) => { data.columns = data.columns.filter((c) => c.id !== id); })),

    checkFolder: guard(async () => Object.assign({ dir: store.label }, await store.ok())),
    setWatch: async (enabled) => { await ready; watching = !!enabled; lastSig = watching ? await signature() : null; return watching; },
    onFolderChanged: (cb) => listeners.push(cb),

    scan: guard(async () => {
      const status = await store.ok();
      if (!status.ok) return Object.assign({ dir: store.label }, status);
      const result = await scanIssues();
      lastSig = await signature();
      return Object.assign({ ok: true, dir: store.label, writable: true }, result);
    }),
    // Object URLs, not data URLs: a big screenshot stays a file reference instead of a huge
    // string, and the page never has to hold two copies of it.
    loadImage: guard(async (file) => {
      const blob = await store.read(file);
      if (!blob) return null;
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const idx = lastIndexOfBytes(bytes, MARKER_BYTES);
      const img = idx === -1 ? blob : blob.slice(0, idx);
      if (!img.size) return null;
      return URL.createObjectURL(new Blob([img], { type: 'image/jpeg' }));
    }),
    saveState: guard(async (changes) => {
      const state = await mergeAndSave(changes);
      lastSig = await signature();
      return { ok: true, state };
    }),
    createIssue: guard(async ({ issueData, imageBase64, extraImages, fileName }) => {
      const status = await store.ok();
      if (!status.ok) return { ok: false, error: status.error };
      const res = await writeIssue(issueData, imageBase64, extraImages, fileName);
      lastSig = await signature();
      return { ok: true, fileName: res.name, extraFiles: res.extraFiles };
    }),
    // Comment screenshots are plain .jpg files beside the issues, with no payload, so the
    // scanner never mistakes them for issues.
    saveAttachment: guard(async (dataUrl, name) => {
      const finalName = await uniqueName(name);
      await store.write(finalName, dataUrlToBlob(dataUrl));
      return { ok: true, name: finalName };
    }),
    exportCsv: guard(async (csv) => {
      download(new Blob([csv], { type: 'text/csv' }), `${BRAND.appName.replace(/[^\w -]+/g, '').trim() || 'issues'}.csv`);
      return { ok: true };
    }),
  };
})();
