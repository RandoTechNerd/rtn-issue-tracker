/* Shared app shell: config, tabs, connection status, modals, small helpers. */

// Name, colors and lists all come from branding.json (see README). The preload hands them
// over synchronously so every script below can use BRAND while it loads.
const BRAND = window.tracker.branding;

const APP = {
  config: { issuesDir: '', initials: '', department: '', startTab: 'logger' },
  dir: '',
  writable: false,
};

const $ = (id) => document.getElementById(id);

// "Other" is always offered last and reveals a free-text box, so nobody is ever blocked by
// a missing entry.
const DEPARTMENTS = BRAND.departments.filter((d) => d !== 'Other').concat('Other');

// Related-ID tags get a colour per kind, in the order branding.json lists them.
function tagClass(kind) {
  const i = BRAND.referenceKinds.indexOf(kind);
  return i === -1 || kind === 'Other' ? 'tag-other' : `tag-k${i % 6}`;
}

const setText = (id, text) => { const el = $(id); if (el) el.textContent = text; };

function optionList(values) {
  return values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
}

function applyBranding() {
  const full = BRAND.orgName ? `${BRAND.orgName} ${BRAND.appName}` : BRAND.appName;
  document.title = full;
  document.documentElement.style.setProperty('--brand-red', BRAND.accentColor);
  setText('brand-org', BRAND.orgName ? `${BRAND.orgName} ` : '');
  setText('brand-app', BRAND.appName);
  document.querySelector('.app-bar h1').classList.toggle('has-org', !!BRAND.orgName);
  setText('brand-subtitle', BRAND.loggerSubtitle);
  setText('brand-footer', BRAND.contactLine);
  setText('brand-settings-name', BRAND.appName);
  setText('ref-label-text', BRAND.referenceLabel);
  setText('dept-label', BRAND.departmentLabel);
  setText('dept-label-settings', `Default ${BRAND.departmentLabel.toLowerCase()}`);
  $('departmentOther').placeholder = `Which ${BRAND.departmentLabel.toLowerCase()}?`;
  $('btn-copy-summary').innerHTML = `${ic('copy')} Copy for ${esc(BRAND.copyTargetName)}`;
  $('refKind').innerHTML = '<option value="auto">No label</option>' +
    optionList(BRAND.referenceKinds.filter((k) => k !== 'Other'));
  $('refField').classList.toggle('no-kinds', !BRAND.referenceKinds.filter((k) => k !== 'Other').length);
  $('appModule').innerHTML = optionList(BRAND.appModules.filter((m) => m !== 'Other').concat('Other'));
}

function fillDepartmentOptions(select, selected) {
  select.innerHTML = DEPARTMENTS.map((d) =>
    `<option value="${esc(d)}" ${d === selected ? 'selected' : ''}>${esc(d)}</option>`).join('');
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

let toastTimer = null;
function toast(message) {
  const el = $('toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2000);
}

function copyText(text, message) {
  window.tracker.copyToClipboard(text).then(() => toast(message || 'Copied to clipboard!'));
}

// ------------------------------------------------------------------ message dialog

// Replaces window.alert(): it matches the theme, never blocks the page, and can hand focus
// straight to the field the user needs to fix.
let messageDone = null;
let messageFocusId = null;

function showMessage(title, body, focusId) {
  messageFocusId = focusId || null;
  $('message-title').textContent = title;
  $('message-body').textContent = body;
  $('message-modal').classList.add('open');
  $('btn-message-ok').focus();
  return new Promise((resolve) => { messageDone = resolve; });
}

function closeMessage() {
  if (!$('message-modal').classList.contains('open')) return;
  $('message-modal').classList.remove('open');
  if (messageFocusId) {
    const el = $(messageFocusId);
    if (el) el.focus();
    messageFocusId = null;
  }
  if (messageDone) { const done = messageDone; messageDone = null; done(); }
  // A no-op in the browser; the desktop build uses it to re-focus its window after a dialog.
  window.tracker.focusWindow();
}

// ------------------------------------------------------------------ dashboard lock

// A speed bump to keep the triage view out of the way of people who only need the logger.
// It is NOT real security: the password hashes live in the same storage as the issues, and
// anyone who can open that folder can read the issue files with or without this app.
let dashboardUnlocked = false;

async function unlockDashboard(password) {
  if (!(await window.tracker.verifyPassword(password))) return false;
  dashboardUnlocked = true;
  document.querySelector('.tab[data-view="dashboard"]').innerHTML = `${ic('grid')} Dashboard`;
  return true;
}

// ------------------------------------------------------------------ demo mode

// While issues live in "This browser" (the website demo), the dashboard needs no password.
// Picking a real folder turns the lock back on.
const isDemo = () => !!BRAND.demoMode && window.tracker.storageKind() === 'browser';

function applyDemoMode() {
  const demo = isDemo();
  document.body.classList.toggle('demo', demo);
  $('demo-strip').classList.toggle('hidden', !demo);
  const tab = document.querySelector('.tab[data-view="dashboard"]');
  if (demo) {
    dashboardUnlocked = true;
    tab.innerHTML = `${ic('grid')} Dashboard <span class="demo-tag">demo</span>`;
  } else if (document.body.dataset.wasDemo === '1') {
    // Just left the demo for a real folder: lock it again.
    dashboardUnlocked = false;
    tab.innerHTML = `${ic('lock')} Dashboard`;
    if ($('view-dashboard').classList.contains('active')) switchView('logger');
  }
  document.body.dataset.wasDemo = demo ? '1' : '0';
}

function lockDashboard() {
  dashboardUnlocked = false;
  document.querySelector('.tab[data-view="dashboard"]').innerHTML = `${ic('lock')} Dashboard`;
  // Stop polling the storage and drop the loaded issues, so re-unlocking shows fresh data
  // and a locked page sits idle.
  window.tracker.setWatch(false);
  Dashboard.invalidate();
  switchView('logger');
  toast('Dashboard locked');
}

function openLockModal() {
  $('lock-password').value = '';
  $('lock-error').classList.add('hidden');
  $('lock-modal').classList.add('open');
  $('lock-password').focus();
}

async function submitLockModal() {
  if (await unlockDashboard($('lock-password').value)) {
    $('lock-modal').classList.remove('open');
    switchView('dashboard');
    return;
  }
  const box = $('lock-password').closest('.note-modal-box');
  $('lock-error').classList.remove('hidden');
  box.classList.remove('shake');
  void box.offsetWidth; // restart the animation
  box.classList.add('shake');
  $('lock-password').select();
}

// ------------------------------------------------------------------ views

function switchView(name) {
  if (name === 'dashboard' && !dashboardUnlocked) {
    openLockModal();
    return;
  }
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t.dataset.view === name));
  document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${name}`));
  if (name === 'dashboard') Dashboard.ensureLoaded();
}

// ------------------------------------------------------------------ connection

function setConnection(res) {
  APP.dir = res.dir || APP.config.issuesDir;
  APP.writable = !!res.writable;
  const pill = $('conn-pill');
  const folderName = APP.dir.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || APP.dir;

  if (!res.ok) {
    pill.className = 'conn-pill bad';
    pill.innerHTML = res.needsPermission ? `${ic('folder')} Click to reconnect folder` : `${ic('alert')} Storage unreachable, click to fix`;
    APP.needsPermission = !!res.needsPermission;
    pill.title = `${APP.dir}\n\n${res.error || ''}`;
  } else if (!res.writable) {
    pill.className = 'conn-pill readonly';
    pill.innerHTML = `${ic('eye')} Read-only: ${esc(folderName)}`;
    pill.title = `${APP.dir}\n\nYou can view issues but not save changes.`;
  } else {
    pill.className = 'conn-pill ok';
    APP.needsPermission = false;
    pill.innerHTML = `${ic(window.tracker.storageKind() === 'folder' ? 'folder' : 'database')} ${esc(APP.dir)}`;
    pill.title = APP.dir;
  }
  Logger.updateTarget(res);
}

// ------------------------------------------------------------------ settings

// ------------------------------------------------------------------ password management

function showAccessError(message) {
  const el = $('access-error');
  el.textContent = message;
  el.classList.toggle('hidden', !message);
}

async function renderAccessList() {
  const { passwords, usingBuiltIns } = await window.tracker.listPasswords();
  $('access-builtin-note').classList.toggle('hidden', !usingBuiltIns);
  $('access-list').innerHTML = passwords.map((entry) => {
    const who = entry.addedBy ? `added by ${esc(entry.addedBy)}` : 'built in';
    return `<div class="access-row">
      <span class="access-label">${esc(entry.label)}</span>
      <span class="access-meta">${who}</span>
      <button class="access-remove" data-remove="${esc(entry.id)}">Remove</button>
    </div>`;
  }).join('');
}

async function addPassword() {
  showAccessError('');
  const password = $('access-new-password').value;
  const res = await window.tracker.addPassword({
    label: $('access-new-label').value,
    password,
    addedBy: APP.config.initials || null,
  });
  if (!res.ok) return showAccessError(res.error);
  $('access-new-label').value = '';
  $('access-new-password').value = '';
  await renderAccessList();
  toast('Password added for everyone');
}

async function removePassword(id) {
  showAccessError('');
  const res = await window.tracker.removePassword(id);
  if (!res.ok) return showAccessError(res.error);
  await renderAccessList();
  toast('Password removed');
}

// ------------------------------------------------------------------ people & columns

function renderPeopleSettings() {
  const people = Dashboard.getShared().people || [];
  $('people-list').innerHTML = people.length
    ? people.map((name) => `<span class="chip">${esc(name)}
        <button type="button" data-drop-person-setting="${esc(name)}" title="Remove">×</button></span>`).join('')
    : '<span class="help-text">Nobody added yet.</span>';
  const list = document.getElementById('people-options');
  if (list) list.innerHTML = people.map((p) => `<option value="${esc(p)}"></option>`).join('');
}

function renderColumnSettings() {
  $('column-list').innerHTML = Dashboard.getColumnState().map((c) => `
    <label class="column-row">
      <input type="checkbox" data-col-toggle="${esc(c.id)}" ${c.visible ? 'checked' : ''}>
      <span class="column-title">${esc(c.title)}</span>
      <span class="column-kind">${c.custom ? esc(c.type) : 'built-in'}</span>
      ${c.custom ? `<button type="button" class="access-remove" data-drop-column="${esc(c.id)}">Delete</button>` : ''}
    </label>`).join('');
}

async function addPeople() {
  $('people-error').classList.add('hidden');
  const res = await window.tracker.addPeople($('people-new').value);
  if (!res.ok) {
    $('people-error').textContent = res.error;
    $('people-error').classList.remove('hidden');
    return;
  }
  $('people-new').value = '';
  await Dashboard.sharedChanged();
  renderPeopleSettings();
  toast(`${res.added} added${res.skipped ? `, ${res.skipped} already there` : ''}`);
}

async function addColumn() {
  $('column-error').classList.add('hidden');
  const res = await window.tracker.addColumn({
    title: $('column-new-title').value,
    type: $('column-new-type').value,
  });
  if (!res.ok) {
    $('column-error').textContent = res.error;
    $('column-error').classList.remove('hidden');
    return;
  }
  $('column-new-title').value = '';
  await Dashboard.sharedChanged();
  renderColumnSettings();
  toast('Column added for everyone');
}

function openSettings() {
  window.tracker.cancelPending();
  $('settings-path').value = APP.config.issuesDir || '';
  $('btn-reset-demo').classList.toggle('hidden', window.tracker.storageKind() !== 'browser');
  $('settings-initials').value = APP.config.initials || '';
  fillDepartmentOptions($('settings-department'), APP.config.department || DEPARTMENTS[0]);
  $('settings-tab').value = APP.config.startTab || 'logger';

  // Password management is only offered to someone who has already unlocked the dashboard.
  showAccessError('');
  $('access-section').classList.toggle('hidden', !dashboardUnlocked || isDemo());
  $('access-demo-note').classList.toggle('hidden', !isDemo());
  $('people-section').classList.toggle('hidden', !dashboardUnlocked);
  if (dashboardUnlocked) {
    renderAccessList();
    renderPeopleSettings();
    renderColumnSettings();
  }

  $('settings-modal').classList.add('open');
}

function closeSettings() {
  $('settings-modal').classList.remove('open');
  window.tracker.focusWindow();
}

async function refreshConnection() {
  const res = await window.tracker.checkFolder();
  setConnection(res);
  return res;
}

async function saveSettings() {
  APP.config = await window.tracker.setConfig({
    issuesDir: $('settings-path').value.trim(),
    initials: $('settings-initials').value.trim().toUpperCase(),
    department: $('settings-department').value,
    startTab: $('settings-tab').value,
  });
  closeSettings();
  if (APP.config.initials && !$('initials').value) $('initials').value = APP.config.initials;
  applyDemoMode();
  // Apply the new default straight away rather than waiting for a restart.
  Logger.applyDefaultDepartment(APP.config.department);

  // Pointing at a different folder invalidates anything already loaded.
  const wasLoaded = Dashboard.isLoaded();
  Dashboard.invalidate();
  if (wasLoaded) await Dashboard.reload(); else await refreshConnection();
}

async function browseFolder() {
  if (!window.tracker.folderSupported) {
    showMessage('Folders need Chrome or Edge',
      'Picking a shared folder uses a browser feature that only Chrome and Edge have. In this browser the tracker keeps issues in browser storage on this device.');
    return;
  }
  const cfg = await window.tracker.pickFolder();
  if (cfg) $('settings-path').value = cfg.issuesDir;
}

function useBrowserStorage() {
  $('settings-path').value = window.tracker.useBrowserStorage().issuesDir;
}

async function resetDemo() {
  if (!window.confirm('Put the example issues back? This erases everything stored in this browser.')) return;
  await window.tracker.resetDemo();
  closeSettings();
  applyDemoMode();
  Dashboard.invalidate();
  if (dashboardUnlocked) await Dashboard.reload(); else await refreshConnection();
  toast('Examples restored');
}

// ------------------------------------------------------------------ boot

function describeOrigin(info) {
  return info.web ? 'the web version' : 'the desktop app';
}

async function boot() {
  hydrateIcons();
  $('brand-mark').innerHTML = rtnCube(30);
  applyBranding();
  APP.info = await window.tracker.getInfo();
  $('settings-version').textContent = `v${APP.info.version}`;
  $('settings-origin').textContent = describeOrigin(APP.info);
  $('settings-origin').title = APP.info.execPath;

  APP.config = await window.tracker.getConfig();
  if (APP.config.initials) $('initials').value = APP.config.initials;
  fillDepartmentOptions($('department'), APP.config.department || DEPARTMENTS[0]);

  document.querySelectorAll('.tab').forEach((tab) => {
    tab.addEventListener('click', () => switchView(tab.dataset.view));
  });

  $('btn-lock-cancel').addEventListener('click', () => $('lock-modal').classList.remove('open'));
  $('btn-lock-submit').addEventListener('click', submitLockModal);
  $('lock-password').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitLockModal(); });
  $('btn-lock').addEventListener('click', lockDashboard);

  $('btn-people-add').addEventListener('click', addPeople);
  $('people-list').addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-drop-person-setting]');
    if (!btn) return;
    await window.tracker.removePerson(btn.dataset.dropPersonSetting);
    await Dashboard.sharedChanged();
    renderPeopleSettings();
  });

  $('btn-column-add').addEventListener('click', addColumn);
  $('column-new-title').addEventListener('keydown', (e) => { if (e.key === 'Enter') addColumn(); });
  $('column-list').addEventListener('click', async (e) => {
    const del = e.target.closest('[data-drop-column]');
    if (del) {
      await window.tracker.removeColumn(del.dataset.dropColumn);
      await Dashboard.sharedChanged();
      renderColumnSettings();
    }
  });
  $('column-list').addEventListener('change', (e) => {
    const box = e.target.closest('[data-col-toggle]');
    if (box) Dashboard.setColumnHidden(box.dataset.colToggle, !box.checked);
  });

  $('btn-access-add').addEventListener('click', addPassword);
  $('access-new-password').addEventListener('keydown', (e) => { if (e.key === 'Enter') addPassword(); });
  $('access-list').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove]');
    if (btn) removePassword(btn.dataset.remove);
  });

  $('btn-settings').addEventListener('click', openSettings);
  $('btn-settings-cancel').addEventListener('click', closeSettings);
  $('btn-settings-save').addEventListener('click', saveSettings);
  $('btn-browse').addEventListener('click', browseFolder);
  $('btn-use-browser').addEventListener('click', useBrowserStorage);
  $('btn-reset-demo').addEventListener('click', resetDemo);
  $('conn-pill').addEventListener('click', async () => {
    if ($('conn-pill').classList.contains('ok')) return;
    // A folder picked earlier needs the user's OK again after a reload; that needs a click.
    if (APP.needsPermission && (await window.tracker.reconnect())) {
      Dashboard.invalidate();
      if (dashboardUnlocked) await Dashboard.reload(); else await refreshConnection();
      return;
    }
    openSettings();
  });

  document.querySelectorAll('.mailto').forEach((el) => {
    el.addEventListener('click', () => copyText(el.dataset.mail, 'Email address copied!'));
  });

  $('btn-message-ok').addEventListener('click', closeMessage);

  // Backdrop + Escape close every modal. The message dialog closes through its own path so
  // it can restore focus and release anyone awaiting it.
  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target !== overlay) return;
      if (overlay.id === 'message-modal') closeMessage();
      else { overlay.classList.remove('open'); window.tracker.focusWindow(); }
    });
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' && e.key !== 'Enter') return;
    if ($('message-modal').classList.contains('open')) { closeMessage(); return; }
    if (e.key === 'Escape') {
      const open = document.querySelectorAll('.modal-overlay.open');
      open.forEach((m) => m.classList.remove('open'));
      if (open.length) window.tracker.focusWindow();
    }
  });

  Logger.init();
  Dashboard.init();
  applyDemoMode();
  if (BRAND.githubUrl) document.querySelectorAll('[data-github]').forEach((a) => { a.href = BRAND.githubUrl; });

  switchView('logger');
  if (APP.config.startTab === 'dashboard') switchView('dashboard');

  // Startup does a two-call reachability probe and nothing more. The issue folder is not
  // read until someone unlocks the dashboard, which most users never do.
  await refreshConnection();

  window.tracker.onFolderChanged(() => {
    if (Dashboard.isLoaded()) Dashboard.reload({ quiet: true });
  });
}

document.addEventListener('DOMContentLoaded', boot);
