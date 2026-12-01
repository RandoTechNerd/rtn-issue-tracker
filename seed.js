/* Example issues for the live demo. Written into this browser's storage the first time the
   page opens (and again from Settings > Reset demo). Every picture is a real photo from the shop
   (img/); issues without one show the app's normal "no screenshot" card. */
window.TrackerSeed = (() => {
  const W = 1280;
  const H = 800;

  function canvas(w = W, h = H) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return [c, c.getContext('2d')];
  }
  const jpeg = (c) => c.toDataURL('image/jpeg', 0.88);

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
        description: 'The store-bought drawer separators in the kitchen drawer got knocked out of line AGAIN. They keep sliding ' +
          'out of place, and everything ends up in one big jumble. Can you make something that actually fits this drawer and stays put?',
        steps: '1.) Open the kitchen drawer\n2.) Try to find the lid that fits\n3.) Give up',
        appModule: '', references: [{ value: 'Kitchen', kind: 'Room' }, { value: 'Kitchen drawer', kind: 'Part' }],
        image: 'img/drawer-real.jpg',
        state: {
          status: 'Resolved', priority: 'High', ticket: 'brepcode.com/bins',
          notes: 'Resolved: designed custom bins with brepcode.com/bins (Gridfinity, sized to this drawer) and printed them in PETG.',
          watch: ['Mrs. RTN', 'RTN'],
          comments: [
            { by: 'RTN', days: 17, hour: 9, text: 'On it. Measuring the drawer tonight and laying out a Gridfinity grid with edge bins for the leftover space.', images: [] },
            { by: 'RTN', days: 12, hour: 21, text: 'Fixed for good: made a drawer organizer tool at brepcode.com/bins, laid out the bins on top of a photo of the drawer, and printed the set in PETG. Every bin is locked into the grid, so nothing slides around anymore.', images: ['bins'] },
            { by: 'MRS. RTN', days: 12, hour: 21, min: 40, text: 'LOVE them. Everything stays put. The bathroom drawer is next!', images: [] },
          ],
        },
      },
      {
        when: ago(12, 21, 52), initials: 'MRS. RTN', department: 'Household', issueType: 'Feature Request', priority: 'Low',
        description: 'Bathroom drawer next, please! Same problem, smaller drawer. Needs a spot for the hair dryer cord.',
        steps: '', appModule: 'BREPcode - brepcode.com/bins', references: [{ value: 'Bathroom', kind: 'Room' }, { value: 'Bathroom vanity drawer', kind: 'Part' }],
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
        image: null,
        state: { status: 'Under Review', ticket: 'Cold pull + dry spool', comments: [
          { by: 'RTN', days: 4, hour: 9, text: 'Cold pull got a plug of old PLA out. Spool was at 38% humidity, drying it overnight.', images: [] },
        ] },
      },
      {
        when: ago(3, 15, 30), initials: 'RTN', department: 'Studio', issueType: 'Workflow/Usability', priority: 'Medium',
        description: 'Key light flickers on camera when shooting at 60 fps. Fine at 30. Rolling dark bands across the backdrop.',
        steps: '', appModule: 'Studio gear - key light', references: [{ value: 'Shop tour video', kind: 'Video' }],
        image: null,
        state: { status: 'In Progress', comments: [] },
      },
      {
        when: ago(1, 11, 4), initials: 'RTN', department: 'Homelab', issueType: 'Missing Data', priority: 'Medium',
        description: 'Garage Wi-Fi drops every time the shop vac runs. Bambu loses its connection and the camera feed freezes.',
        steps: '', appModule: 'Network / Wi-Fi', references: [{ value: 'Garage', kind: 'Room' }, { value: 'Garage AP', kind: 'Part' }],
        image: null,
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
        appModule: 'BREPcode - brepcode.com/bins', references: [{ value: 'Office', kind: 'Room' }, { value: 'IKEA KUGGIS', kind: 'Part' }, { value: 'Bins test corner', kind: 'Model' }, { value: 'A1 mini', kind: 'Printer' }],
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
