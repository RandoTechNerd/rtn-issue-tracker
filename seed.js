/* Example issues for the live demo. Written into this browser's storage the first time the
   page opens (and again from Settings > Reset demo). Pictures are drawn here on a canvas, apart
   from the bins card, which is the real brepcode.com/bins share image. */
window.TrackerSeed = (() => {
  const W = 1280;
  const H = 800;

  function canvas(w = W, h = H) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  }
  const jpeg = (c) => c.toDataURL('image/jpeg', 0.88);

  function caption(g, text, sub) {
    g.fillStyle = 'rgba(18,18,18,0.82)';
    g.fillRect(0, H - 96, W, 96);
    g.fillStyle = '#f1efed';
    g.font = '600 34px "DM Sans", sans-serif';
    g.fillText(text, 40, H - 52);
    if (sub) { g.fillStyle = '#a39e99'; g.font = '22px "Share Tech Mono", monospace'; g.fillText(sub, 40, H - 20); }
  }

  // A phone-style photo of the junk drawer: wood, store-bought dividers knocked out of line.
  function drawerBroken() {
    const [c, g] = canvas();
    const wood = g.createLinearGradient(0, 0, W, H);
    wood.addColorStop(0, '#8a5a32'); wood.addColorStop(1, '#6b4224');
    g.fillStyle = wood; g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(0,0,0,0.12)'; g.lineWidth = 3;
    for (let y = 30; y < H; y += 46) { g.beginPath(); g.moveTo(0, y); g.bezierCurveTo(400, y + 18, 800, y - 18, W, y + 6); g.stroke(); }
    g.fillStyle = '#d9d4cc'; g.fillRect(110, 70, 1060, 560);
    g.fillStyle = '#c9c2b8'; g.fillRect(130, 90, 1020, 520);
    g.fillStyle = '#f4f2ee';
    [[370, 90, 18, 520], [130, 330, 240, 16], [760, 90, 18, 300], [778, 380, 372, 16]].forEach(([x, y, w, h]) => g.fillRect(x, y, w, h));
    // the ones that slid out of place, lying crooked
    g.save(); g.translate(560, 470); g.rotate(-0.42); g.fillRect(-150, -9, 300, 18); g.restore();
    g.save(); g.translate(905, 520); g.rotate(0.3); g.fillRect(-60, -9, 120, 18); g.restore();
    // clutter
    const blobs = [['#3b82f6', 220, 200, 50], ['#e8603b', 260, 470, 34], ['#22c55e', 600, 210, 40], ['#facc15', 980, 220, 30], ['#a855f7', 1050, 500, 44], ['#ef4444', 640, 540, 26]];
    blobs.forEach(([col, x, y, r]) => { g.fillStyle = col; g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0.4, 0, Math.PI * 2); g.fill(); });
    g.strokeStyle = '#e8603b'; g.lineWidth = 7; g.beginPath(); g.arc(560, 470, 130, 0, Math.PI * 2); g.stroke();
    g.fillStyle = '#e8603b'; g.font = '700 36px "Space Grotesk", sans-serif'; g.fillText('SLID OUT AGAIN', 650, 330);
    caption(g, 'Kitchen junk drawer: store-bought dividers slid out of place', 'IMG_4471.jpg');
    return jpeg(c);
  }

  function drawerMeasured() {
    const [c, g] = canvas();
    g.fillStyle = '#161616'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2a2a2a'; g.lineWidth = 1;
    for (let x = 0; x < W; x += 40) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke(); }
    for (let y = 0; y < H; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke(); }
    g.strokeStyle = '#f1efed'; g.lineWidth = 4; g.strokeRect(260, 120, 760, 440);
    g.strokeStyle = '#e8603b'; g.lineWidth = 3;
    g.beginPath(); g.moveTo(260, 600); g.lineTo(1020, 600); g.moveTo(1060, 120); g.lineTo(1060, 560); g.stroke();
    g.fillStyle = '#e8603b'; g.font = '30px "Share Tech Mono", monospace';
    g.fillText('522 mm', 590, 640); g.save(); g.translate(1100, 380); g.rotate(-Math.PI / 2); g.fillText('292 mm', 0, 0); g.restore();
    g.strokeStyle = '#55514b'; g.setLineDash([10, 8]); g.lineWidth = 2;
    for (let x = 260 + 84; x < 1020; x += 84) { g.beginPath(); g.moveTo(x, 120); g.lineTo(x, 560); g.stroke(); }
    for (let y = 120 + 84; y < 560; y += 84) { g.beginPath(); g.moveTo(260, y); g.lineTo(1020, y); g.stroke(); }
    g.setLineDash([]);
    caption(g, 'IKEA ALEX drawer measured: 9 x 5 Gridfinity grid fits', 'drawer-measure.png');
    return jpeg(c);
  }

  function printerScreen() {
    const [c, g] = canvas();
    g.fillStyle = '#0d0d0d'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1c1c1c'; g.fillRect(240, 110, 800, 500);
    g.strokeStyle = '#333'; g.lineWidth = 6; g.strokeRect(240, 110, 800, 500);
    g.fillStyle = '#ef4444'; g.font = '700 46px "DM Sans", sans-serif'; g.fillText('Extrusion problem', 300, 220);
    g.fillStyle = '#f1efed'; g.font = '30px "DM Sans", sans-serif';
    g.fillText('The extruder may be clogged.', 300, 290);
    g.fillText('Check the nozzle and filament path.', 300, 336);
    g.fillStyle = '#a39e99'; g.font = '26px "Share Tech Mono", monospace';
    g.fillText('Layer 40 / 212   PETG   250 C', 300, 410);
    g.fillStyle = '#e8603b'; g.fillRect(300, 470, 220, 70); g.fillStyle = '#141414'; g.font = '700 28px "DM Sans", sans-serif'; g.fillText('Resume', 360, 516);
    g.strokeStyle = '#a39e99'; g.lineWidth = 3; g.strokeRect(560, 470, 220, 70); g.fillStyle = '#f1efed'; g.fillText('Stop', 635, 516);
    caption(g, 'A1 mini stopped at layer 40 on the PETG run', 'printer-screen.jpg');
    return jpeg(c);
  }

  function flickerFrames() {
    const [c, g] = canvas();
    g.fillStyle = '#111'; g.fillRect(0, 0, W, H);
    for (let i = 0; i < 3; i += 1) {
      const x = 60 + i * 400;
      const grd = g.createLinearGradient(x, 0, x + 360, 0);
      grd.addColorStop(0, '#3a3530'); grd.addColorStop(1, '#5a5048');
      g.fillStyle = grd; g.fillRect(x, 160, 360, 420);
      g.fillStyle = 'rgba(255,255,255,0.10)';
      for (let y = 160 + i * 30; y < 580; y += 90) g.fillRect(x, y, 360, 34);
      g.fillStyle = '#a39e99'; g.font = '24px "Share Tech Mono", monospace'; g.fillText(`frame ${1204 + i}`, x, 620);
    }
    caption(g, 'Dark bands roll through the key light at 60 fps', 'studio-test.mp4, 3 frames');
    return jpeg(c);
  }

  function wifiGraph() {
    const [c, g] = canvas();
    g.fillStyle = '#141414'; g.fillRect(0, 0, W, H);
    g.strokeStyle = '#2a2a2a';
    for (let y = 140; y <= 600; y += 92) { g.beginPath(); g.moveTo(100, y); g.lineTo(1180, y); g.stroke(); }
    g.strokeStyle = '#3b82f6'; g.lineWidth = 4; g.beginPath();
    for (let x = 100; x <= 1180; x += 6) {
      const t = (x - 100) / 1080;
      let y = 230 + Math.sin(t * 40) * 10;
      if (t > 0.42 && t < 0.58) y = 560 + Math.sin(t * 90) * 20;
      if (x === 100) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    g.fillStyle = 'rgba(232,96,59,0.18)'; g.fillRect(100 + 0.42 * 1080, 120, 0.16 * 1080, 500);
    g.fillStyle = '#e8603b'; g.font = '26px "Share Tech Mono", monospace'; g.fillText('shop vac on', 100 + 0.43 * 1080, 110);
    g.fillStyle = '#a39e99'; g.fillText('garage AP signal (dBm), last 30 min', 100, 70);
    caption(g, 'Garage Wi-Fi drops out while the shop vac runs', 'unifi-export.png');
    return jpeg(c);
  }

  async function binsCard() {
    try {
      const res = await fetch('img/bins-card.jpg');
      if (res.ok) return await res.blob();
    } catch { /* opened from disk: draw a stand-in */ }
    const [c, g] = canvas(1200, 630);
    g.fillStyle = '#121212'; g.fillRect(0, 0, 1200, 630);
    g.fillStyle = '#e8603b'; g.font = '700 64px "Space Grotesk", sans-serif'; g.fillText('BREPCODE.COM/BINS', 80, 330);
    return jpeg(c);
  }

  // Real photos from the shop, bundled in img/. Read as data URLs so they go through the same
  // write path as a pasted screenshot.
  async function photo(path) {
    try {
      const res = await fetch(path);
      if (res.ok) {
        const blob = await res.blob();
        return await new Promise((resolve) => {
          const r = new FileReader();
          r.onload = () => resolve(r.result);
          r.readAsDataURL(blob);
        });
      }
    } catch { /* opened from disk */ }
    const [c, g] = canvas(800, 500);
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 800, 500);
    g.fillStyle = '#a39e99'; g.font = '24px "Share Tech Mono", monospace'; g.fillText(path, 40, 260);
    return jpeg(c);
  }

  const pad = (n) => String(n).padStart(2, '0');
  const ago = (days, hour, min) => {
    const d = new Date();
    d.setDate(d.getDate() - days); d.setHours(hour, min || 0, 0, 0);
    return d;
  };
  const idFor = (d, initials) => `${String(d.getFullYear()).slice(-2)}${pad(d.getMonth() + 1)}${pad(d.getDate())}` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}-${initials.replace(/[^A-Z0-9]+/gi, '')}`;
  const fileFor = (d, initials, dept) => `${initials.replace(/[^A-Z0-9]+/gi, '-')}_${dept.replace(/\s+/g, '')}_` +
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}${pad(d.getMinutes())}.jpg`;

  async function seed(api) {
    // Fonts must be ready or the canvas captions fall back to a default face.
    try { await document.fonts.ready; } catch { /* fine */ }
    const state = {};
    const issues = [
      {
        when: ago(18, 19, 12), initials: 'MRS. RTN', department: 'Household', issueType: 'General Feedback/Complaint', priority: 'High',
        description: 'The store-bought drawer separators in the kitchen junk drawer got knocked out of line AGAIN. They keep sliding ' +
          'out of place, and everything ends up in one big jumble. Can you make something that actually fits this drawer and stays put?',
        steps: '1.) Open the junk drawer\n2.) Try to find the tape measure\n3.) Give up',
        appModule: '', references: [{ value: 'Kitchen junk drawer', kind: 'Part' }, { value: 'IKEA ALEX', kind: 'Part' }],
        image: drawerBroken,
        state: {
          status: 'Resolved', priority: 'High', ticket: 'brepcode.com/bins',
          notes: 'Resolved: designed custom bins with brepcode.com/bins (Gridfinity, sized to the ALEX drawer) and printed them in PETG.',
          watch: ['Mrs. RTN', 'RTN'],
          comments: [
            { by: 'RTN', days: 17, hour: 9, text: 'On it. Measured the drawer: 292 x 522 mm. A 9 x 5 Gridfinity grid fits with a little left over for edge bins.', images: [drawerMeasured] },
            { by: 'RTN', days: 12, hour: 21, text: 'Fixed for good: made a drawer organizer tool at brepcode.com/bins, laid out the bins on top of a photo of the drawer, and printed the set in PETG. Every bin is locked into the grid, so nothing slides around anymore.', images: ['bins'] },
            { by: 'MRS. RTN', days: 12, hour: 21, min: 40, text: 'LOVE them. Everything stays put. The bathroom drawer is next!', images: [] },
          ],
        },
      },
      {
        when: ago(12, 21, 52), initials: 'MRS. RTN', department: 'Household', issueType: 'Feature Request', priority: 'Low',
        description: 'Bathroom drawer next, please! Same problem, smaller drawer. Needs a spot for the hair dryer cord.',
        steps: '', appModule: 'BREPcode - brepcode.com/bins', references: [{ value: 'Bathroom vanity drawer', kind: 'Part' }],
        image: null,
        state: { status: 'In Progress', watch: ['Mrs. RTN'], comments: [
          { by: 'RTN', days: 6, hour: 18, text: 'Drawer photo is in the bins tool now. Printing a test corner tonight to check the fit.', images: [] },
        ] },
        linkToFirst: true,
      },
      {
        when: ago(5, 22, 8), initials: 'RTN', department: 'Print Farm', issueType: 'Error/Exception/Popup', priority: 'High',
        description: 'A1 mini stopped mid-print on the PETG run with an extrusion warning. Extruder was clicking around layer 40.',
        steps: '1.) Start the 6-bin plate in PETG at 250 C\n2.) Walk away\n3.) Come back to the extrusion warning at layer 40',
        appModule: 'Bambu A1 mini - PETG profile', stackTrace: 'Extrusion problem: the extruder may be clogged. Layer 40/212.',
        references: [{ value: 'A1 mini', kind: 'Printer' }, { value: 'Bin plate 3', kind: 'Model' }],
        image: printerScreen,
        state: { status: 'Under Review', ticket: 'Cold pull + dry spool', comments: [
          { by: 'RTN', days: 4, hour: 9, text: 'Cold pull got a plug of old PLA out. Spool was at 38% humidity, drying it overnight.', images: [] },
        ] },
      },
      {
        when: ago(3, 15, 30), initials: 'RTN', department: 'Studio', issueType: 'Workflow/Usability', priority: 'Medium',
        description: 'Key light flickers on camera when shooting at 60 fps. Fine at 30. Rolling dark bands across the backdrop.',
        steps: '', appModule: 'Studio gear - key light', references: [{ value: 'Shop tour video', kind: 'Video' }],
        image: flickerFrames,
        state: { status: 'In Progress', comments: [] },
      },
      {
        when: ago(1, 11, 4), initials: 'RTN', department: 'Homelab', issueType: 'Missing Data', priority: 'Medium',
        description: 'Garage Wi-Fi drops every time the shop vac runs. Bambu loses its connection and the camera feed freezes.',
        steps: '', appModule: 'Network / Wi-Fi', references: [{ value: 'Garage AP', kind: 'Part' }],
        image: wifiGraph,
        state: { status: 'Submitted', comments: [] },
      },
      {
        when: ago(2, 9, 40), initials: 'RTN', department: 'Garage', issueType: 'General Feedback/Complaint', priority: 'High',
        description: 'The rear window defroster tab came loose in the Tardis. The connector is hanging off the glass, so the ' +
          'rear defroster is dead, and of course it started raining.',
        steps: '', appModule: '', references: [{ value: 'Rear defroster tab', kind: 'Part' }, { value: 'The Tardis (2009 Yaris)', kind: 'Part' }],
        image: 'img/defroster-tab.jpg',
        state: { status: 'In Progress', ticket: 'Permatex tab repair kit', watch: ['RTN'], comments: [
          { by: 'RTN', days: 2, hour: 13, text: 'Sanded the pad on the glass and glued the tab back on with the Permatex kit. It slipped once, so I moved it over a little bit. Waiting on the 24 h cure before plugging it back in.', images: [] },
        ] },
      },
      {
        when: ago(1, 20, 30), initials: 'RTN', department: 'Print Farm', issueType: 'Workflow/Usability', priority: 'Medium',
        description: 'Printed the test corner for the IKEA KUGGIS box. The corner comes out almost square, but the box has a ' +
          'rounded inside corner, so the bins will not seat all the way. The corner needs more radius for KUGGIS.',
        steps: '1.) brepcode.com/bins, KUGGIS preset\n2.) Print the test corner on the A1 mini\n3.) Drop it in the box: it rocks on the rounded corner',
        appModule: 'BREPcode - brepcode.com/bins', references: [{ value: 'IKEA KUGGIS', kind: 'Part' }, { value: 'Bins test corner', kind: 'Model' }, { value: 'A1 mini', kind: 'Printer' }],
        image: 'img/kuggis-corner.jpg',
        state: { status: 'Submitted', comments: [] },
        linkToFirst: true,
      },
    ];

    let firstId = null;
    const binsImage = await binsCard();
    for (const item of issues) {
      const id = idFor(item.when, item.initials);
      if (!firstId) firstId = id;
      const issueData = {
        id, timestamp: item.when.toISOString(), initials: item.initials, department: item.department,
        issueType: item.issueType, priority: item.priority, description: item.description, steps: item.steps || '',
        appModule: item.appModule || '', stackTrace: item.stackTrace || '', references: item.references, status: 'Submitted',
      };
      const img = typeof item.image === 'string' ? await photo(item.image)
        : item.image ? item.image() : placeholder(api.brand);
      const { name } = await api.writeIssue(issueData, img, [], fileFor(item.when, item.initials, item.department));
      const stem = name.replace(/\.jpg$/i, '');

      const s = Object.assign({}, item.state);
      if (item.linkToFirst) s.linkedTo = firstId;
      const comments = [];
      for (let i = 0; i < (s.comments || []).length; i += 1) {
        const cm = s.comments[i];
        const at = ago(cm.days, cm.hour, cm.min || 0);
        const cid = `c${at.getTime().toString(36)}${i}`;
        const files = [];
        for (let j = 0; j < cm.images.length; j += 1) {
          const ref = cm.images[j];
          const src = ref === 'bins' ? binsImage : typeof ref === 'string' ? await photo(ref) : ref();
          files.push(await api.writeAttachment(src, `${stem}_c-${cid}-${j + 1}.jpg`));
        }
        comments.push({ id: cid, by: cm.by, at: at.toISOString(), text: cm.text, images: files });
      }
      s.comments = comments;
      state[id] = s;
    }
    await api.writeJson('tracker_dashboard_state.json', state);
    await api.writeJson('tracker_columns.json', { people: ['Mrs. RTN', 'RTN'], columns: [] });
  }

  function placeholder(brand) {
    const [c, g] = canvas(600, 300);
    g.fillStyle = '#1a1a1a'; g.fillRect(0, 0, 600, 300);
    g.fillStyle = brand.accentColor; g.font = '600 24px "Space Grotesk", sans-serif';
    g.fillText(`${brand.orgName ? `${brand.orgName} ` : ''}${brand.appName}`.toUpperCase(), 40, 140);
    g.fillStyle = '#a39e99'; g.font = '16px "DM Sans", sans-serif'; g.fillText('No screenshot provided by user.', 40, 180);
    return c.toDataURL('image/jpeg', 0.9);
  }

  return { seed };
})();
