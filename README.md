# RandoTechNerd Studios Issue Tracker

![RandoTechNerd Studios Issue Tracker](docs/social-card.jpg)

A tiny, free issue tracker for a homelab, a maker shop, a household or a small business.
Log what broke, paste a screenshot, mark it up, and track it to the fix. It's one static web page:
**no server, no account, no build step, nothing uploaded anywhere.**

A real one from the shop: the rear defroster tab came loose on the car, logged with a phone photo
and tracked through the fix.

![A real issue: the defroster tab, with its photo and comment thread](docs/real-issue.jpg)

## Features

- **Quick issue form:** initials, area, type, priority, description, and related tags (printer, model, part...).
- **Screenshots:** paste with Ctrl+V, drop or upload, as many as you like, with a pen and text markup tool.
- **Dashboard** (password-locked): filter, search, sort, set status and priority, a watchlist,
  a Fix / Link column, linked issues with colour shading, and CSV export.
- **Comment threads:** each comment can carry any number of pasted or dropped screenshots.
  If two people comment at the same time, both comments are kept.
- **Two ways to store issues:**
  - **This browser:** saved on your device (IndexedDB). Good for one person, or for trying it out.
  - **Pick folder** (Chrome / Edge): saved into a folder you choose, like a NAS share or a synced
    Google Drive / OneDrive / Dropbox folder. Everyone who points at the same folder shares one tracker.
- **Make it yours:** one file (`branding.js`) sets the name, colour, areas, tag kinds and dropdowns.

![Logging an issue](docs/logger.jpg)

![Comments with screenshots](docs/comments.jpg)

## Run it

It's plain HTML, CSS and JavaScript. Serve the folder with any static web server, for example:

```
python -m http.server 8080 --bind 127.0.0.1
```

and open http://127.0.0.1:8080/. It also works on GitHub Pages, Netlify, Cloudflare Pages, or any
web host: upload the files as they are.

The first visit fills in a few example issues so you can see how it works. To start clean, open
Settings and pick a folder (or clear the site's data in your browser).

The dashboard starter password is **`changeme`**. Unlock the dashboard, open Settings, add your own
password, then remove the starter one. (Or change `starterPassword` in `branding.js`.)

## Customise

Edit `branding.js`:

| Setting | What it does |
| --- | --- |
| `appName`, `orgName` | Name in the header and window title |
| `accentColor` | Theme accent colour |
| `departmentLabel`, `departments` | The "Area" dropdown |
| `referenceLabel`, `referenceKinds` | The related-tags box and its tag kinds |
| `appModules` | The "App / Module" list under Add More Details |
| `ticketColumnTitle`, `ticketPrefix` | The dashboard's Fix / Link column |
| `starterPassword` | Dashboard password until you set your own |

Example issues live in `seed.js`; delete its `<script>` tag in `index.html` to start with none.

## How it stores data

Every issue is a `.jpg` (the screenshot) with the issue details appended after a marker, so each
issue file still opens as a normal picture. Dashboard edits and comments live in
`tracker_dashboard_state.json`; only the fields you change are written, merged against the latest
copy so people don't overwrite each other. Comment screenshots are plain `.jpg` files beside the issues.

**The dashboard password is a speed bump, not security.** Anyone who can open the storage folder can
read the issues. Use your folder's own sharing permissions for anything private.

## Using it in a bigger organisation

This is built for a household, a homelab, a maker shop or a small business. It deliberately has
no server, no user accounts, no audit trail and no real access control (the dashboard password is
a speed bump). For a larger company, or anywhere with formal IT, security or compliance rules,
treat it as a starting point and check with your IT team first. Depending on their requirements,
you may need to:

- **wrap it as a desktop app** (for example with Electron or Tauri), so it runs as a locked-down
  program your IT team can review and deploy instead of a web page;
- or **host it internally** behind your company sign-in (SSO), on a server you control;
- keep the shared folder on storage with proper permissions, backups and retention;
- add real user accounts and an audit log if you need to know who changed what.

The file format is simple and documented above, so a wrapped or hosted version can keep reading
the same issue folder.

## Test

`test/smoke.cjs` runs the page in a hidden Electron window and checks 28 things (theme, examples, real photos,
logging, dashboard, comments with pasted images, merging, reloads, no outside requests):

```
npm install
npm test
```

## License

MIT. See [LICENSE](LICENSE). The bundled fonts (DM Sans, Space Grotesk, Share Tech Mono) are under the
SIL Open Font License 1.1; see `fonts/OFL-*.txt`. Made by [RandoTechNerd](https://randotechnerd.com/) ·
[YouTube](https://www.youtube.com/@RandoTechNerd) · [Discord](https://discord.gg/Satj2JU5Wn)
