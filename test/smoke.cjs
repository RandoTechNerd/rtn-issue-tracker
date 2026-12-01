/* Dev-only harness for the web version. Serves this folder on a local port from inside the
   test process, opens it in a hidden Electron window with a fresh profile, and checks:
   the seeded examples, the RTN theme + monotone icons, logging an issue, unlocking the
   dashboard, and posting a comment with several pasted screenshots.

   Run:  <path to electron.exe> test/smoke.cjs <out dir>     (exit 0 = all passed) */
const { app, BrowserWindow, session } = require('electron');
const http = require('http');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const outDir = path.resolve(process.argv[process.argv.length - 1]);
fs.mkdirSync(outDir, { recursive: true });
app.setPath('userData', path.join(outDir, 'profile'));
fs.rmSync(path.join(outDir, 'profile'), { recursive: true, force: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.ttf': 'font/ttf', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const rel = decodeURIComponent(req.url.split('?')[0]).replace(/^\/+/, '') || 'index.html';
  const file = path.join(root, rel);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(res);
});

const lines = [];
let failures = 0;
const log = (m) => { lines.push(m); fs.writeFileSync(path.join(outDir, 'smoke.log'), lines.join('\n')); };
const check = (name, ok, detail) => { if (!ok) failures += 1; log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail !== undefined ? `  (${detail})` : ''}`); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

app.whenReady().then(async () => {
  setTimeout(() => { log('FAIL  watchdog'); app.exit(1); }, 120000);
  const outside = [];
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => {
    if (!/^(http:\/\/127\.0\.0\.1|data:|blob:|devtools:)/.test(d.url)) outside.push(d.url);
    cb({});
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${server.address().port}/index.html`;
  const win = new BrowserWindow({ width: 1400, height: 950, show: false, webPreferences: { offscreen: false } });
  win.webContents.on('console-message', (_e, level, msg) => { if (level >= 2) log(`console: ${msg}`); });
  await win.loadURL(url);
  const js = (code) => win.webContents.executeJavaScript(code);
  const shot = async (name) => { await wait(400); fs.writeFileSync(path.join(outDir, `${name}.png`), (await win.webContents.capturePage()).toPNG()); };
  await wait(2500);

  // --- theme, branding, icons ------------------------------------------------
  const look = await js(`({
    title: document.title,
    header: document.querySelector('.app-bar h1').innerText,
    bg: getComputedStyle(document.body).backgroundColor,
    accent: getComputedStyle(document.querySelector('.tab.active')).backgroundColor,
    headFont: getComputedStyle(document.querySelector('h2')).fontFamily,
    fontsOk: [...document.fonts].filter(f => f.status === 'loaded').map(f => f.family),
    svgIcons: document.querySelectorAll('svg.ic').length,
    cube: !!document.querySelector('.brand-mark svg'),
    emoji: (document.body.innerText.match(/[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]/gu) || []).join(''),
    depts: [...document.getElementById('department').options].map(o => o.value).join('|'),
    pill: document.getElementById('conn-pill').innerText,
  })`);
  check('title', look.title === 'RandoTechNerd Studios Issue Tracker', look.title);
  check('header shows RandoTechNerd Studios', /RANDOTECHNERD STUDIOS/i.test(look.header), look.header);
  check('dark background', look.bg === 'rgb(18, 18, 18)', look.bg);
  check('orange accent', look.accent === 'rgb(232, 96, 59)', look.accent);
  check('Space Grotesk headings', /Space Grotesk/.test(look.headFont), look.headFont);
  check('bundled fonts loaded', look.fontsOk.length >= 3, look.fontsOk.join(','));
  check('monotone SVG icons present', look.svgIcons >= 6, look.svgIcons);
  check('RTN cube logo', look.cube);
  check('no emoji icons on screen', !look.emoji, look.emoji);
  check('RTN areas', look.depts.startsWith('Household|Print Farm|Studio'), look.depts);
  check('storage pill shows this browser', /This browser/.test(look.pill), look.pill);
  await shot('01-logger');

  // --- demo mode: the dashboard opens with no password ---------------------------
  const demo = await js(`(async () => {
    const strip = !document.getElementById('demo-strip').classList.contains('hidden');
    document.querySelector('.tab[data-view="dashboard"]').click();
    await new Promise(r => setTimeout(r, 1500));
    const out = { strip, open: document.getElementById('view-dashboard').classList.contains('active'),
      modal: document.getElementById('lock-modal').classList.contains('open'),
      rows: document.querySelectorAll('.row-main').length,
      lockHidden: getComputedStyle(document.getElementById('btn-lock')).display === 'none',
      aboutLink: !!document.querySelector('.app-bar a[href="about.html"]') };
    switchView('logger');
    return out;
  })()`);
  check('demo strip shown', demo.strip);
  check('demo dashboard opens without a password', demo.open && !demo.modal, JSON.stringify(demo));
  check('demo dashboard lists the examples', demo.rows >= 3, demo.rows);
  check('lock button hidden in demo', demo.lockHidden);
  check('app links to the explainer', demo.aboutLink);

  // --- log a new issue -------------------------------------------------------
  await js(`(async () => {
    document.getElementById('initials').value = 'rtn';
    document.getElementById('department').value = 'Garage';
    document.getElementById('department').dispatchEvent(new Event('change'));
    document.getElementById('description').value = 'Shop vac hose adapter pops off the miter saw dust port.';
    document.getElementById('btn-save').click();
  })()`);
  await wait(1500);
  const submitted = await js(`({ shown: !document.getElementById('submit-success').classList.contains('hidden'), id: document.getElementById('success-id').textContent })`);
  check('new issue logged', submitted.shown && /RTN$/.test(submitted.id), submitted.id);
  await shot('02-submitted');

  // --- dashboard -------------------------------------------------------------
  const pw = await js(`(async () => ({ ok: await window.tracker.verifyPassword('changeme'), bad: await window.tracker.verifyPassword('nope') }))()`);
  check('starter password works, wrong one fails', pw.ok && !pw.bad);
  await js(`(async () => { await unlockDashboard('changeme'); switchView('dashboard'); await Dashboard.reload(); document.querySelector('[data-gfilter="All"]').click(); })()`);
  await wait(1500);
  const dash = await js(`({
    rows: document.querySelectorAll('.row-main').length,
    drawer: [...document.querySelectorAll('.row-main')].map(r => r.innerText).find(t => /MRS/.test(t) && /Resolved/i.test(t) || /brepcode/.test(t)) || '',
    resolvedLink: !![...document.querySelectorAll('input[data-field="ticket"]')].find(i => i.value === 'brepcode.com/bins'),
  })`);
  check('seeded examples + new issue on dashboard', dash.rows === 8, dash.rows);
  check('drawer issue resolved with brepcode.com/bins', dash.resolvedLink);

  // Open Mrs. RTN's drawer issue.
  const drawerId = await js(`(() => {
    const input = [...document.querySelectorAll('input[data-field="ticket"]')].find(i => i.value === 'brepcode.com/bins');
    const row = input.closest('.row-main'); row.querySelector('td:nth-child(2)').click(); return row.dataset.id; })()`);
  await wait(2000);
  const thread = await js(`(() => {
    const box = document.getElementById('details-${drawerId}');
    return { comments: box.querySelectorAll('.comment').length,
             images: [...box.querySelectorAll('.comment-shots img')].filter(i => i.complete && i.naturalWidth > 0).length,
             text: box.querySelector('.comment-list').innerText.slice(0, 400) };
  })()`);
  check('drawer thread has 3 comments', thread.comments === 3, thread.comments);
  check('comment screenshot loads (real bins card)', thread.images === 1, thread.images);
  await js(`document.getElementById('details-${drawerId}').scrollIntoView({ block: 'start' }); document.querySelector('.table-container').scrollTop -= 120;`);
  await shot('03-drawer-thread');
  // README shot: the real comment thread (bins card photo), before the test adds its own comment.
  await js(`(() => { const c = document.querySelector('#details-${drawerId} .comments'); const t = document.querySelector('.table-container'); t.scrollTop += c.getBoundingClientRect().top - t.getBoundingClientRect().top - 110; })()`);
  await shot('03b-thread-comments');

  // --- post a comment with three pasted screenshots ---------------------------
  const posted = await js(`(async () => {
    const id = '${drawerId}';
    const composer = document.querySelector('[data-composer="' + CSS.escape(id) + '"]');
    const ta = composer.querySelector('textarea');
    ta.focus();
    ta.value = 'Follow-up: printed two spare bins in case any go missing.';
    ta.dispatchEvent(new Event('input', { bubbles: true }));
    const mk = (color, label) => new Promise((res) => {
      const c = document.createElement('canvas'); c.width = 800; c.height = 500;
      const g = c.getContext('2d'); g.fillStyle = color; g.fillRect(0, 0, 800, 500);
      g.fillStyle = '#fff'; g.font = '48px sans-serif'; g.fillText(label, 60, 260);
      c.toBlob((b) => res(new File([b], label + '.png', { type: 'image/png' })), 'image/png');
    });
    const dt = new DataTransfer();
    dt.items.add(await mk('#3b82f6', 'paste 1'));
    dt.items.add(await mk('#22c55e', 'paste 2'));
    ta.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 800));
    const dt2 = new DataTransfer();
    dt2.items.add(await mk('#a855f7', 'dropped 3'));
    composer.dispatchEvent(new DragEvent('drop', { dataTransfer: dt2, bubbles: true, cancelable: true }));
    await new Promise(r => setTimeout(r, 800));
    const pending = composer.querySelectorAll('.composer-shot').length;
    composer.querySelector('[data-post]').click();
    await new Promise(r => setTimeout(r, 2500));
    const box = document.getElementById('details-' + id);
    const last = [...box.querySelectorAll('.comment')].pop();
    return { pending, comments: box.querySelectorAll('.comment').length, lastImgs: last.querySelectorAll('.comment-shots img').length,
             lastText: last.innerText.slice(0, 120), countBadge: document.querySelector('.row-main[data-id="' + CSS.escape(id) + '"] .comment-count').innerText };
  })()`);
  check('three images staged in the composer (2 pasted + 1 dropped)', posted.pending === 3, posted.pending);
  check('comment posted', posted.comments === 4, posted.comments);
  check('posted comment carries 3 images', posted.lastImgs === 3, posted.lastImgs);
  check('row badge shows 4 comments', posted.countBadge.trim() === '4', posted.countBadge);
  await wait(1200);
  await js(`(() => { const box = document.querySelector('.row-expanded.open .composer'); box.scrollIntoView({ block: 'end' }); })()`);
  await shot('04-comment-posted');

  // Persisted in the shared state, merged by id.
  const stored = await js(`(async () => {
    const res = await window.tracker.scan();
    const c = (res.state['${drawerId}'] || {}).comments || [];
    return { n: c.length, imgs: c[c.length - 1].images.length, files: c[c.length - 1].images };
  })()`);
  check('comment saved in shared state with 3 image files', stored.n === 4 && stored.imgs === 3, JSON.stringify(stored.files));

  // Merge: a second "person" posts at the same time; both survive.
  const merged = await js(`(async () => {
    await window.tracker.saveState({ '${drawerId}': { comments: [{ id: 'other-person', by: 'GUEST', at: new Date().toISOString(), text: 'hi', images: [] }] } });
    const res = await window.tracker.scan();
    return res.state['${drawerId}'].comments.length;
  })()`);
  check('simultaneous comment merges instead of overwriting', merged === 5, merged);

  // The two real-photo examples: their pictures load at full size.
  const photos = await js(`(async () => {
    const out = {};
    for (const [key, word] of [['defroster', 'defroster tab'], ['kuggis', 'KUGGIS box']]) {
      const row = [...document.querySelectorAll('.row-main')].find(r => {
        const det = document.getElementById('details-' + r.dataset.id);
        return det && det.innerText.includes(word);
      });
      if (!row) { out[key] = 0; continue; }
      document.querySelectorAll('.row-expanded.open').forEach(x => { if (x.id !== 'details-' + row.dataset.id) document.querySelector('.row-main[data-id="' + x.id.slice(8) + '"] td:nth-child(2)').click(); });
      if (!document.getElementById('details-' + row.dataset.id).classList.contains('open')) row.querySelector('td:nth-child(2)').click();
      await new Promise(r => setTimeout(r, 1500));
      const img = document.querySelector('#details-' + CSS.escape(row.dataset.id) + ' .expanded-img-container img');
      out[key] = img ? img.naturalWidth : 0;
      out[key + 'Id'] = row.dataset.id;
    }
    return out;
  })()`);
  check('real defroster photo loads', photos.defroster === 1254, photos.defroster);
  check('real KUGGIS corner photo loads', photos.kuggis === 479, photos.kuggis);
  await js(`(() => {
    document.querySelectorAll('.row-expanded.open').forEach(x => document.querySelector('.row-main[data-id="' + x.id.slice(8) + '"] td:nth-child(2)').click());
    const row = document.querySelector('.row-main[data-id="${photos.defrosterId}"]');
    row.querySelector('td:nth-child(2)').click();
    document.querySelector('.table-container').scrollTop = row.offsetTop - 90;
  })()`);
  await wait(1800);
  await shot('05-real-photo');

  // Reload keeps everything (IndexedDB) and does not re-seed.
  await win.reload();
  await wait(2500);
  const after = await js(`(async () => (await window.tracker.scan()).issues.length)()`);
  check('data survives a reload, no duplicate seeding', after === 8, after);

  // --- the explainer page --------------------------------------------------------
  await win.loadURL(url.replace('index.html', 'about.html'));
  await wait(1500);
  const about = await js(`({
    title: document.title,
    h1: document.querySelector('h1').innerText,
    github: [...document.querySelectorAll('a')].filter(a => a.href.includes('github.com/RandoTechNerd/rtn-issue-tracker')).length,
    demo: [...document.querySelectorAll('a')].filter(a => a.getAttribute('href') === 'index.html').length,
    imgs: [...document.images].map(i => i.naturalWidth).filter(w => w > 0).length,
    allImgs: document.images.length,
    marker: document.body.innerText.includes('===ISSUE_DATA_START==='),
    idgen: document.querySelector('.idgen').textContent.split(String.fromCharCode(10)).join('').split(' ').join('').toLowerCase(),
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  })`);
  check('explainer loads', /how it works/i.test(about.title), about.title);
  check('explainer links to GitHub', about.github >= 3, about.github);
  check('explainer links to the demo', about.demo >= 3, about.demo);
  check('explainer images all load', about.imgs === about.allImgs && about.allImgs >= 3, `${about.imgs}/${about.allImgs}`);
  check('explainer shows the JPEG marker + ID breakdown', about.marker && about.idgen.startsWith('26year'), about.idgen);
  check('explainer has no sideways overflow', !about.overflow);
  for (const [i, sel] of [['a', null], ['b', '#how'], ['c', '.jpeg'], ['d', '.idgen'], ['e', '#features'], ['f', '.two']]) {
    if (sel) await js(`document.documentElement.style.scrollBehavior = 'auto'; window.scrollTo(0, document.querySelector('${sel}').getBoundingClientRect().top + window.scrollY - 90);`);
    await shot(`06${i}-about`);
  }

  check('no requests left this machine', outside.length === 0, outside.slice(0, 3).join(' '));
  log(failures ? `${failures} FAILED` : 'ALL PASSED');
  app.exit(failures ? 1 : 0);
});
