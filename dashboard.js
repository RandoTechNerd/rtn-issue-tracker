/* Dashboard: reads every .jpg issue in storage, overlays the shared state file, and
   writes edits back as a per-field merge so two people editing at once don't collide. */

const Dashboard = (() => {
  let masterData = [];
  let dashboardState = {};
  let pendingChanges = {};
  let saveTimer = null;
  let loaded = false;
  let loading = false;

  let globalFilter = 'Active';
  let columnFilters = {};
  let searchTerm = '';
  let sortCol = 'timestamp';
  let sortAsc = false;
  let showLinkedShading = false;
  let linkColorsMap = {};
  const openRows = new Set();
  const imageCache = {};

  const defaultColumnDefs = [
    { id: 'id', title: 'Issue ID', filter: true },
    { id: 'timestamp', title: 'Date / Time', filter: false },
    { id: 'initials', title: 'From', filter: true },
    { id: 'department', title: BRAND.departmentLabel, filter: true },
    { id: 'priority', title: 'Priority', filter: 'select', options: ['Critical', 'High', 'Medium', 'Low'] },
    { id: 'issueType', title: 'Type', filter: true },
    { id: 'status', title: 'Status', filter: 'select', options: ['Submitted', 'In Progress', 'Under Review', 'Resolved'] },
    { id: 'watch', title: 'Watchlist', type: 'people', filter: true },
    { id: 'ticket', title: BRAND.ticketColumnTitle, filter: true },
    { id: 'linkedTo', title: 'Linked ID', filter: false },
    { id: 'notes', title: 'Notes', filter: false },
  ];

  // People and custom column definitions come from shared storage, so everyone works from the
  // same set. Which of them you show, and in what order, is yours alone.
  let shared = { people: [], columns: [] };
  let hiddenColumns = new Set();
  let columnDefs = [...defaultColumnDefs];

  const allColumnDefs = () => defaultColumnDefs.concat(
    shared.columns.map((c) => ({ id: c.id, title: c.title, type: c.type, custom: true, filter: c.type !== 'people' })),
  );

  const priorityValues = { Critical: 4, High: 3, Medium: 2, Low: 1, None: 0 };
  const STATUSES = ['Submitted', 'In Progress', 'Under Review', 'Resolved'];
  const PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];

  // ---------------------------------------------------------------- loading

  let deferredReload = false;

  async function reload(opts = {}) {
    if (loading) return;
    // Never yank the table out from under someone who is typing in it. The refresh waits
    // until they leave the field.
    if (opts.quiet && isEditingCell()) { deferredReload = true; return; }
    loading = true;
    // Pick up people and columns anyone else has added since the last look.
    await refreshShared();
    renderHeaders();
    if (!opts.quiet) {
      $('table-body').innerHTML = `<tr><td colspan="${columnDefs.length}" class="table-empty">Scanning the shared folder…</td></tr>`;
    }

    const res = await window.tracker.scan();
    setConnection(res);

    if (!res.ok) {
      $('dash-error').classList.remove('hidden');
      $('dash-error').innerHTML = `<b>Cannot reach the issue storage</b>${esc(res.error)}\n\nStorage: ${esc(res.dir)}\n\nOpen Settings to reconnect or pick another folder.`;
      $('table-body').innerHTML = `<tr><td colspan="${columnDefs.length}" class="table-empty">No connection.</td></tr>`;
      $('dash-count').textContent = '';
      loading = false;
      loaded = true;
      return;
    }

    $('dash-error').classList.add('hidden');
    dashboardState = res.state || {};

    masterData = res.issues.map((issue) => {
      const saved = dashboardState[issue.id] || {};
      const local = pendingChanges[issue.id] || {};
      // Everything in the state file is layered on, so custom columns added by anyone show
      // up without this code needing to know their names. Unknown tags are simply carried.
      return Object.assign({
        ticket: '', linkedTo: '', notes: '', status: issue.status || 'Submitted',
      }, issue, saved, local);
    });

    // Additional screenshots are stored as "<issue>_2.jpg" sidecars with no payload, so
    // they are skipped by design and not worth reporting.
    const unexpected = res.skipped.filter((name) => !/_\d+\.jpe?g$/i.test(name) && !/_c-[^_]+\.jpe?g$/i.test(name));
    if (unexpected.length) {
      console.warn('Files without an issue payload were skipped:', unexpected);
    }

    computeLinkNetworks();
    renderTable();
    loaded = true;
    loading = false;
  }

  async function ensureLoaded() {
    if (loaded) return;
    await reload();
    // Only start watching storage once someone is actually looking at it.
    window.tracker.setWatch(true);
  }

  function isLoaded() {
    return loaded;
  }

  function invalidate() {
    loaded = false;
    masterData = [];
    $('table-body').innerHTML = `<tr><td colspan="${columnDefs.length}" class="table-empty">Initializing…</td></tr>`;
    $('dash-count').textContent = '';
  }

  // ---------------------------------------------------------------- saving

  function setSaveStatus(text, cls) {
    const el = $('save-status');
    el.textContent = text;
    el.className = `save-status ${cls || ''}`;
  }

  function queueSave() {
    setSaveStatus('Unsaved changes…', 'saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 1200);
  }

  async function saveNow() {
    clearTimeout(saveTimer);
    if (!Object.keys(pendingChanges).length) return;
    const batch = pendingChanges;
    pendingChanges = {};
    setSaveStatus('Saving…', 'saving');

    const res = await window.tracker.saveState(batch);
    if (res.ok) {
      dashboardState = res.state;
      setSaveStatus('All changes saved', '');
    } else {
      // Put the batch back so the next edit (or Refresh) retries it.
      pendingChanges = Object.assign(batch, pendingChanges);
      setSaveStatus('Save failed, retrying', 'error');
      console.error(res.error);
      clearTimeout(saveTimer);
      saveTimer = setTimeout(saveNow, 5000);
    }
  }

  // opts.live means "the user is still typing": record the value but skip any side effect
  // that would re-render the table under their cursor.
  function updateField(issueId, field, value, opts = {}) {
    if (!pendingChanges[issueId]) pendingChanges[issueId] = {};
    pendingChanges[issueId][field] = value;
    const item = masterData.find((d) => d.id === issueId);
    if (item) item[field] = value;
    queueSave();
    if (opts.live) return;

    if (field === 'status') {
      const select = document.querySelector(`select[data-id="${CSS.escape(issueId)}"][data-field="status"]`);
      if (select) select.className = `status-bubble status-${value.replace(/ /g, '-')}`;
      if (globalFilter !== 'All') renderTable();
    }
    if (field === 'priority') {
      const select = document.querySelector(`select[data-id="${CSS.escape(issueId)}"][data-field="priority"]`);
      if (select) select.className = `priority-select priority-${value.replace(/\s/g, '-')}`;
      // Re-sort if the list is ordered by priority, otherwise leave the row where it is.
      if (sortCol === 'priority') renderTable();
    }
    if (field === 'linkedTo') {
      computeLinkNetworks();
      if (showLinkedShading) renderTable();
    }
    if (field === 'notes') {
      const cell = document.querySelector(`.note-trunc[data-id="${CSS.escape(issueId)}"]`);
      if (cell) cell.innerHTML = value ? esc(value) : '<span class="muted">+ Add note</span>';
      const detail = document.querySelector(`#details-${CSS.escape(issueId)} .notes-detail`);
      if (detail) detail.textContent = value || '-';
    }
  }

  // ---------------------------------------------------------------- linked groups

  function computeLinkNetworks() {
    const parent = {};
    masterData.forEach((d) => { parent[d.id] = d.id; });

    function find(i) {
      if (parent[i] === i) return i;
      parent[i] = find(parent[i]);
      return parent[i];
    }
    function union(i, j) {
      const rootI = find(i);
      const rootJ = find(j);
      if (rootI !== rootJ) parent[rootI] = rootJ;
    }

    masterData.forEach((d) => { if (d.linkedTo && parent[d.linkedTo]) union(d.id, d.linkedTo); });

    const groups = {};
    masterData.forEach((d) => {
      const root = find(d.id);
      if (!groups[root]) groups[root] = [];
      groups[root].push(d.id);
    });

    linkColorsMap = {};
    let colorIndex = 0;
    Object.values(groups).forEach((ids) => {
      if (ids.length > 1) {
        const hue = (colorIndex * 137.5) % 360;
        ids.forEach((id) => { linkColorsMap[id] = `hsla(${hue}, 70%, 55%, 0.14)`; });
        colorIndex += 1;
      }
    });
  }

  // ---------------------------------------------------------------- layout

  // The full order of every column, hidden ones included, so hiding a column and showing it
  // again puts it back where it was instead of sending it to the end.
  let columnOrder = [];

  function saveColumnLayout() {
    localStorage.setItem('tracker_dash_layout', JSON.stringify({
      order: columnOrder,
      hidden: [...hiddenColumns],
    }));
  }

  // Rebuilds the visible column list from the shared definitions plus this user's saved
  // order and hidden set. Called on load and whenever either side changes.
  function applyColumnLayout() {
    const all = allColumnDefs();
    let order = [];
    try {
      const saved = JSON.parse(localStorage.getItem('tracker_dash_layout') || '{}');
      // Tolerate the older format, which was a bare array of ids.
      if (Array.isArray(saved)) order = saved;
      else {
        order = Array.isArray(saved.order) ? saved.order : [];
        hiddenColumns = new Set(Array.isArray(saved.hidden) ? saved.hidden : []);
      }
    } catch { /* first run */ }

    columnOrder = order.filter((id) => all.some((c) => c.id === id));
    // Anything new - a column someone else just created - lands at the end rather than
    // disappearing.
    all.forEach((c) => { if (!columnOrder.includes(c.id)) columnOrder.push(c.id); });

    columnDefs = columnOrder
      .map((id) => all.find((c) => c.id === id))
      .filter((c) => c && !hiddenColumns.has(c.id));
    if (!columnDefs.length) columnDefs = [all[0]];
  }

  function setColumnHidden(id, hidden) {
    if (hidden) hiddenColumns.add(id); else hiddenColumns.delete(id);
    saveColumnLayout();
    applyColumnLayout();
    renderHeaders();
    renderTable();
  }

  // Drag-and-drop works on the visible columns, so translate the move back onto the full
  // order and leave hidden columns where they sit.
  function moveColumn(fromIndex, toIndex) {
    const movedId = columnDefs[fromIndex].id;
    const targetId = columnDefs[toIndex].id;
    const next = columnOrder.filter((id) => id !== movedId);
    const at = next.indexOf(targetId);
    next.splice(fromIndex < toIndex ? at + 1 : at, 0, movedId);
    columnOrder = next;
    saveColumnLayout();
    applyColumnLayout();
    renderHeaders();
    renderTable();
  }

  async function refreshShared() {
    shared = await window.tracker.getShared();
    applyColumnLayout();
  }

  // ---------------------------------------------------------------- rendering

  function renderPeopleOptions() {
    const list = $('people-options');
    if (list) list.innerHTML = shared.people.map((p) => `<option value="${esc(p)}"></option>`).join('');
  }

  function renderHeaders() {
    renderPeopleOptions();
    $('table-head').innerHTML = `<tr>${columnDefs.map((col, index) => `
      <th draggable="true" data-index="${index}" data-col="${col.id}"
          title="Drag left or right to reorder · click to sort">
        ${esc(col.title)} ${sortCol === col.id ? `<span class="sort-arrow">${sortAsc ? '&#9650;' : '&#9660;'}</span>` : ''}
      </th>`).join('')}</tr>`;

    $('filter-head').innerHTML = `<tr>${columnDefs.map((col) => {
      if (col.filter === 'select') {
        return `<th><select class="filter-input" data-col="${col.id}">
          <option value="">All</option>
          ${col.options.map((o) => `<option value="${o}" ${columnFilters[col.id] === o.toLowerCase() ? 'selected' : ''}>${o}</option>`).join('')}
        </select></th>`;
      }
      if (col.filter) {
        return `<th><input type="text" class="filter-input" data-col="${col.id}" placeholder="Filter…" value="${esc(columnFilters[col.id] || '')}"></th>`;
      }
      return '<th></th>';
    }).join('')}</tr>`;

    setupDragAndDrop();
  }

  function visibleData() {
    let data = masterData.filter((item) => {
      if (globalFilter === 'Active') return item.status !== 'Resolved';
      if (globalFilter === 'Resolved') return item.status === 'Resolved';
      return true;
    });

    data = data.filter((item) => Object.entries(columnFilters).every(([key, value]) => {
      if (!value) return true;
      const raw = item[key];
      const text = Array.isArray(raw) ? raw.join(' ') : String(raw || '');
      return text.toLowerCase().includes(value);
    }));

    if (searchTerm) {
      data = data.filter((item) => {
        const fields = ['id', 'initials', 'department', 'issueType', 'description', 'steps',
          'appModule', 'stackTrace', 'ticket', 'linkedTo', 'notes', 'status', 'priority']
          .map((k) => String(item[k] || ''));
        fields.push(referencesOf(item).map((r) => r.value).join(' '));
        fields.push(commentsOf(item).map((c) => `${c.by} ${c.text}`).join(' '));
        // Watchlist and any custom columns are searchable too.
        allColumnDefs().forEach((c) => {
          const raw = item[c.id];
          if (Array.isArray(raw)) fields.push(raw.join(' '));
          else if (c.custom || c.type === 'people') fields.push(String(raw || ''));
        });
        return fields.some((v) => v.toLowerCase().includes(searchTerm));
      });
    }

    data.sort((a, b) => {
      if (sortCol === 'priority') {
        const valA = priorityValues[a.priority] || 0;
        const valB = priorityValues[b.priority] || 0;
        return sortAsc ? valA - valB : valB - valA;
      }
      const valA = a[sortCol] || '';
      const valB = b[sortCol] || '';
      if (valA < valB) return sortAsc ? -1 : 1;
      if (valA > valB) return sortAsc ? 1 : -1;
      return 0;
    });

    return data;
  }

  function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '-';
    return `${d.getMonth() + 1}/${d.getDate()} ${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
  }

  // Older logs predate the reference field and simply have none.
  function referencesOf(item) {
    if (Array.isArray(item.references)) return item.references;
    return [];
  }

  function referencesBlock(item) {
    const refs = referencesOf(item);
    if (!refs.length) return '';
    const tags = refs.map((r) => {
      return `<span class="tag ${tagClass(r.kind)}">${esc(r.value)}${r.kind && r.kind !== 'Other' ? `<span class="tag-kind">${esc(r.kind)}</span>` : ''}</span>`;
    }).join(' ');
    return `<div class="detail-group"><label>Related</label>
      <div style="display:flex; flex-wrap:wrap; gap:6px;">${tags}</div></div>`;
  }

  // Same plain-text shape the logger produces, plus the triage fields a reviewer would be
  // writing about.
  function summaryFor(item) {
    const when = new Date(item.timestamp);
    const stamp = Number.isNaN(when.getTime()) ? '' :
      `${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const lines = [
      `${BRAND.appName} ${item.id}`,
      `Logged ${stamp} by ${item.initials}${item.department ? ` (${item.department})` : ''}`,
      `Type: ${item.issueType}   Priority: ${item.priority}   Status: ${item.status}`,
    ];
    if (item.ticket) lines.push(`${BRAND.ticketColumnTitle.replace(/\s*#$/, '')}: ${item.ticket}`);
    const refs = referencesOf(item);
    if (refs.length) lines.push(`Related: ${refs.map((r) => (r.kind && r.kind !== 'Other' ? `${r.value} (${r.kind})` : r.value)).join(', ')}`);
    lines.push('', 'Description:', item.description || '');
    if (item.steps && item.steps.trim()) lines.push('', 'Steps to reproduce:', item.steps.trim());
    if (item.appModule) lines.push('', `App / Module: ${item.appModule}`);
    if (item.stackTrace && item.stackTrace.trim()) lines.push('', 'Error text:', item.stackTrace.trim());
    if (item.notes && item.notes.trim()) lines.push('', 'Notes:', item.notes.trim());
    const cm = commentsOf(item);
    if (cm.length) {
      lines.push('', `Comments (${cm.length}):`);
      cm.forEach((c) => lines.push(`- ${c.by}: ${c.text}${c.images && c.images.length ? ` [${c.images.length} image${c.images.length === 1 ? '' : 's'}]` : ''}`));
    }
    lines.push('', `Screenshot: ${item._file}`);
    return lines.join('\n');
  }

  function cellFor(col, item) {
    switch (col.id) {
      case 'id':
        {
        const n = commentsOf(item).length;
        return `<td><div class="id-container">${esc(item.id)}<span class="copy-icon" data-copy="${esc(item.id)}" title="Copy ID">${ic('copy')}</span>${
          n ? `<span class="comment-count" title="${n} comment${n === 1 ? '' : 's'}">${ic('message')}${n}</span>` : ''}</div></td>`;
      }
      case 'timestamp':
        return `<td title="${esc(item.timestamp)}">${formatDate(item.timestamp)}</td>`;
      case 'priority':
        // Editable during triage: the submitter's guess often needs raising or lowering,
        // and Critical isn't offered on the logger at all.
        return `<td class="editable-cell">
          <select class="priority-select priority-${esc(String(item.priority).replace(/\s/g, '-'))}"
                  data-id="${esc(item.id)}" data-field="priority">
            ${PRIORITIES.map((p) => `<option value="${p}" ${item.priority === p ? 'selected' : ''}>${p}</option>`).join('')}
          </select></td>`;
      case 'status':
        return `<td class="editable-cell">
          <select class="status-bubble status-${esc(String(item.status).replace(/ /g, '-'))}" data-id="${esc(item.id)}" data-field="status">
            ${STATUSES.map((s) => `<option value="${s}" ${item.status === s ? 'selected' : ''}>${s}</option>`).join('')}
          </select></td>`;
      case 'ticket':
        return `<td class="editable-cell"><input type="text" class="cell-input" style="width:170px;" value="${esc(item.ticket)}"
          placeholder="${esc(BRAND.ticketPrefix ? BRAND.ticketPrefix + '…' : '…')}" data-id="${esc(item.id)}" data-field="ticket" data-prefix="${esc(BRAND.ticketPrefix)}"></td>`;
      case 'linkedTo':
        return `<td class="editable-cell"><input type="text" class="cell-input" style="width:125px;" value="${esc(item.linkedTo)}"
          placeholder="Paste ID…" data-id="${esc(item.id)}" data-field="linkedTo"></td>`;
      case 'notes':
        return `<td class="editable-cell"><div class="note-trunc" data-id="${esc(item.id)}" title="Click to edit notes">${
          item.notes ? esc(item.notes) : '<span style="color:#aaa;">+ Add note</span>'}</div></td>`;
      default:
        if (col.type === 'people') return peopleCell(col, item);
        if (col.custom) {
          return `<td class="editable-cell"><input type="text" class="cell-input" style="width:120px;"
            value="${esc(item[col.id] || '')}" data-id="${esc(item.id)}" data-field="${esc(col.id)}"></td>`;
        }
        return `<td>${esc(item[col.id] || '')}</td>`;
    }
  }

  // Type-ahead multi-select. The <datalist> gives native autocomplete over the shared people
  // list, and each pick becomes a removable chip.
  function peopleCell(col, item) {
    const chosen = peopleOf(item, col.id);
    const chips = chosen.map((name, i) => `<span class="person-chip">${esc(name)}
      <button type="button" data-drop-person="${i}" data-id="${esc(item.id)}" data-field="${esc(col.id)}" title="Remove">×</button>
    </span>`).join('');
    return `<td class="editable-cell people-cell">
      <div class="people-wrap">${chips}
        <input type="text" class="people-input" list="people-options" placeholder="${chosen.length ? '+' : 'Add…'}"
               data-id="${esc(item.id)}" data-field="${esc(col.id)}">
      </div></td>`;
  }

  const peopleOf = (item, field) => {
    const raw = item[field];
    if (Array.isArray(raw)) return raw;
    if (typeof raw === 'string' && raw.trim()) return raw.split(/[,;]\s*/).filter(Boolean);
    return [];
  };

  function addPersonTo(issueId, field, name) {
    const clean = String(name || '').trim();
    if (!clean) return;
    const item = masterData.find((d) => d.id === issueId);
    if (!item) return;
    const list = peopleOf(item, field);
    if (list.some((p) => p.toLowerCase() === clean.toLowerCase())) return;
    updateField(issueId, field, list.concat(clean));
    renderTable();
  }

  function removePersonFrom(issueId, field, index) {
    const item = masterData.find((d) => d.id === issueId);
    if (!item) return;
    const list = peopleOf(item, field).slice();
    list.splice(index, 1);
    updateField(issueId, field, list);
    renderTable();
  }

  // A refresh rebuilds every cell, which would otherwise blow away the field someone is
  // typing in. Remember where the cursor was and put it back.
  function isEditingCell() {
    const el = document.activeElement;
    return !!(el && el.closest && el.closest('#table-body')
      && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
  }

  function captureFocus() {
    const el = document.activeElement;
    if (!isEditingCell() || !el.dataset.id || !el.dataset.field) return null;
    return {
      id: el.dataset.id,
      field: el.dataset.field,
      start: el.selectionStart,
      end: el.selectionEnd,
    };
  }

  function restoreFocus(saved) {
    if (!saved) return;
    const el = document.querySelector(
      `#table-body [data-id="${CSS.escape(saved.id)}"][data-field="${CSS.escape(saved.field)}"]`,
    );
    if (!el) return;
    el.focus();
    if (saved.start != null && el.setSelectionRange) {
      try { el.setSelectionRange(saved.start, saved.end); } catch { /* selects don't support it */ }
    }
  }

  // ---------------------------------------------------------------- comments

  /* Each issue carries a comment thread in the shared state file. A comment can hold any
     number of screenshots: they are saved as plain .jpg files beside the issues and the
     comment lists their names. Comments are merged by id, so two people posting at once both
     keep theirs, and deleting only marks a comment as deleted. */
  const drafts = new Map();
  const MAX_EDGE = 2000;

  const commentsOf = (item) => (Array.isArray(item.comments) ? item.comments : []).filter((c) => !c.deleted);
  const draftOf = (id) => {
    if (!drafts.has(id)) drafts.set(id, { text: '', images: [] });
    return drafts.get(id);
  };

  function commentHtml(item, c) {
    const shots = (c.images || []).map((f) => `<img data-file="${esc(f)}" alt="Screenshot" title="Click to enlarge">`).join('');
    return `<div class="comment">
      <div class="comment-meta"><b>${esc(c.by || 'ANON')}</b><span>${formatDate(c.at)}</span>
        <button type="button" class="comment-del" data-del-comment="${esc(c.id)}" data-issue="${esc(item.id)}" title="Delete comment">${ic('trash')}</button></div>
      ${c.text ? `<p>${esc(c.text)}</p>` : ''}
      ${shots ? `<div class="comment-shots">${shots}</div>` : ''}
    </div>`;
  }

  function draftShotsHtml(id) {
    return draftOf(id).images.map((src, i) => `<span class="composer-shot"><img src="${src}" alt="">
      <button type="button" data-drop-draft="${i}" data-issue="${esc(id)}" title="Remove">${ic('x')}</button></span>`).join('');
  }

  function commentsBlock(item) {
    const list = commentsOf(item);
    const d = draftOf(item.id);
    return `<div class="comments">
      <div class="comments-head">${ic('message')} Comments <span class="comments-n">${list.length}</span></div>
      <div class="comment-list">${list.map((c) => commentHtml(item, c)).join('') || '<div class="comment-empty">No comments yet.</div>'}</div>
      <div class="composer" data-composer="${esc(item.id)}">
        <textarea class="composer-text" data-composer-text="${esc(item.id)}"
          placeholder="Add a comment. Paste screenshots with Ctrl+V or drop images here, as many as you like.">${esc(d.text)}</textarea>
        <div class="composer-shots" data-draft-shots="${esc(item.id)}">${draftShotsHtml(item.id)}</div>
        <div class="composer-actions">
          <input type="text" class="composer-by" data-composer-by="${esc(item.id)}" value="${esc(d.by || APP.config.initials || '')}" placeholder="Initials">
          <button type="button" class="btn btn-outline" data-attach="${esc(item.id)}">${ic('paperclip')} Add images</button>
          <input type="file" accept="image/*" multiple class="hidden" data-attach-input="${esc(item.id)}">
          <button type="button" class="btn btn-post" data-post="${esc(item.id)}">${ic('send')} Post</button>
        </div>
      </div>
    </div>`;
  }

  function refreshDraftShots(id) {
    const box = document.querySelector(`[data-draft-shots="${CSS.escape(id)}"]`);
    if (box) box.innerHTML = draftShotsHtml(id);
  }

  // Big phone photos are scaled so the longest side is at most 2000 px, as JPEG.
  function toJpeg(file) {
    return new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const scale = Math.min(1, MAX_EDGE / Math.max(img.width, img.height));
          const c = document.createElement('canvas');
          c.width = Math.round(img.width * scale);
          c.height = Math.round(img.height * scale);
          const g = c.getContext('2d');
          g.fillStyle = '#fff';
          g.fillRect(0, 0, c.width, c.height);
          g.drawImage(img, 0, 0, c.width, c.height);
          resolve(c.toDataURL('image/jpeg', 0.88));
        };
        img.onerror = () => resolve(null);
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function addDraftImages(id, files) {
    const images = [...files].filter((f) => f && f.type && f.type.startsWith('image/'));
    if (!images.length) return false;
    const urls = (await Promise.all(images.map(toJpeg))).filter(Boolean);
    draftOf(id).images.push(...urls);
    refreshDraftShots(id);
    toast(`${urls.length} image${urls.length === 1 ? '' : 's'} added to your comment`);
    return true;
  }

  async function postComment(id) {
    const item = masterData.find((d) => d.id === id);
    if (!item) return;
    const d = draftOf(id);
    const text = d.text.trim();
    if (!text && !d.images.length) { toast('Write something or add an image first'); return; }
    const byInput = document.querySelector(`[data-composer-by="${CSS.escape(id)}"]`);
    const by = ((byInput && byInput.value) || APP.config.initials || 'ANON').trim().toUpperCase();
    const btn = document.querySelector(`[data-post="${CSS.escape(id)}"]`);
    if (btn) btn.disabled = true;

    const at = new Date();
    const cid = `c${at.getTime().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const stem = String(item._file || id).replace(/\.jpe?g$/i, '');
    const files = [];
    for (let i = 0; i < d.images.length; i += 1) {
      const res = await window.tracker.saveAttachment(d.images[i], `${stem}_c-${cid}-${i + 1}.jpg`);
      if (!res.ok) {
        if (btn) btn.disabled = false;
        showMessage('Could not save the image', res.error || 'Unknown error');
        return;
      }
      files.push(res.name);
    }
    const comment = { id: cid, by, at: at.toISOString(), text, images: files };
    updateField(id, 'comments', (Array.isArray(item.comments) ? item.comments : []).concat(comment));
    drafts.delete(id);
    await saveNow();
    renderTable();
    toast('Comment posted');
  }

  function deleteComment(issueId, cid) {
    const item = masterData.find((d) => d.id === issueId);
    if (!item || !window.confirm('Delete this comment for everyone?')) return;
    const list = (Array.isArray(item.comments) ? item.comments : [])
      .map((c) => (c.id === cid ? Object.assign({}, c, { deleted: true }) : c));
    updateField(issueId, 'comments', list);
    renderTable();
  }

  // Returns true when the click was a comment control, so the row doesn't toggle.
  function commentClick(e) {
    const post = e.target.closest('[data-post]');
    if (post) { postComment(post.dataset.post); return true; }
    const attach = e.target.closest('[data-attach]');
    if (attach) {
      const input = document.querySelector(`[data-attach-input="${CSS.escape(attach.dataset.attach)}"]`);
      if (input) input.click();
      return true;
    }
    const drop = e.target.closest('[data-drop-draft]');
    if (drop) {
      draftOf(drop.dataset.issue).images.splice(Number(drop.dataset.dropDraft), 1);
      refreshDraftShots(drop.dataset.issue);
      return true;
    }
    const del = e.target.closest('[data-del-comment]');
    if (del) { deleteComment(del.dataset.issue, del.dataset.delComment); return true; }
    return false;
  }

  function wireComposer(tbody) {
    tbody.addEventListener('input', (e) => {
      if (e.target.dataset.composerText) draftOf(e.target.dataset.composerText).text = e.target.value;
      if (e.target.dataset.composerBy) draftOf(e.target.dataset.composerBy).by = e.target.value;
    });
    tbody.addEventListener('change', (e) => {
      const id = e.target.dataset.attachInput;
      if (id) { addDraftImages(id, e.target.files); e.target.value = ''; }
    });
    tbody.addEventListener('paste', (e) => {
      const composer = e.target.closest && e.target.closest('[data-composer]');
      if (!composer || !e.clipboardData) return;
      const files = [...e.clipboardData.items].filter((i) => i.kind === 'file').map((i) => i.getAsFile());
      if (files.some((f) => f && f.type.startsWith('image/'))) {
        e.preventDefault();
        addDraftImages(composer.dataset.composer, files);
      }
    });
    tbody.addEventListener('dragover', (e) => {
      const composer = e.target.closest && e.target.closest('[data-composer]');
      if (!composer) return;
      e.preventDefault();
      composer.classList.add('dragging');
    });
    tbody.addEventListener('dragleave', (e) => {
      const composer = e.target.closest && e.target.closest('[data-composer]');
      if (composer && !composer.contains(e.relatedTarget)) composer.classList.remove('dragging');
    });
    tbody.addEventListener('drop', (e) => {
      const composer = e.target.closest && e.target.closest('[data-composer]');
      if (!composer) return;
      e.preventDefault();
      composer.classList.remove('dragging');
      addDraftImages(composer.dataset.composer, e.dataTransfer.files);
    });
    tbody.addEventListener('keydown', (e) => {
      if (e.target.dataset.composerText && e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        postComment(e.target.dataset.composerText);
      }
    });
  }

  function renderTable() {
    const tbody = $('table-body');
    const focused = captureFocus();
    const data = visibleData();
    $('dash-count').textContent = `Showing ${data.length} of ${masterData.length} issues`;

    if (!data.length) {
      tbody.innerHTML = `<tr><td colspan="${columnDefs.length}" class="table-empty">No issues match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = data.map((item) => {
      const rowStyle = showLinkedShading && linkColorsMap[item.id] ? `background-color: ${linkColorsMap[item.id]};` : '';
      const tds = columnDefs.map((col) => cellFor(col, item)).join('');
      return `
        <tr class="row-main" style="${rowStyle}" data-id="${esc(item.id)}">${tds}</tr>
        <tr class="row-expanded" id="details-${esc(item.id)}">
          <td colspan="${columnDefs.length}" style="padding:0;">
            <div class="expanded-content">
              <div class="expanded-text">
                <div class="detail-group"><label>Description</label><p>${esc(item.description)}</p></div>
                ${item.steps ? `<div class="detail-group"><label>Steps to Reproduce</label><p>${esc(item.steps)}</p></div>` : ''}
                ${item.appModule ? `<div class="detail-group"><label>App / Module</label><p>${esc(item.appModule)}</p></div>` : ''}
                ${referencesBlock(item)}
                ${item.stackTrace ? `<div class="detail-group"><label>Stack Trace</label><p style="color:var(--brand-red); font-size:0.9em;">${esc(item.stackTrace)}</p></div>` : ''}
                <div class="detail-group"><label>Notes</label><p class="notes-detail">${item.notes ? esc(item.notes) : '-'}</p></div>
                <div class="detail-actions">
                  <button type="button" class="btn btn-outline" data-copy-summary="${esc(item.id)}">${ic('copy')} Copy for ${esc(BRAND.copyTargetName)}</button>
                </div>
                <div class="file-line">File: <span data-reveal="${esc(item._file)}" title="Download this file">${esc(item._file)}</span></div>
                ${commentsBlock(item)}
              </div>
              <div class="expanded-img-container" data-img-for="${esc(item.id)}"
                   data-file="${esc(item._file)}" data-extras="${esc((item.extraFiles || []).join('|'))}">
                <div class="img-placeholder">Loading screenshot…</div>
              </div>
            </div>
          </td>
        </tr>`;
    }).join('');

    // Re-open whatever the user had expanded before this re-render.
    openRows.forEach((id) => {
      const row = document.getElementById(`details-${id}`);
      if (row) {
        row.classList.add('open');
        loadImageInto(row.querySelector('.expanded-img-container'));
      }
    });

    restoreFocus(focused);
  }

  async function fetchImage(file) {
    if (imageCache[file] === undefined) imageCache[file] = await window.tracker.loadImage(file);
    return imageCache[file];
  }

  async function loadCommentImages(scope) {
    if (!scope) return;
    scope.querySelectorAll('img[data-file]:not([src])').forEach(async (img) => {
      const src = await fetchImage(img.dataset.file);
      if (src) img.src = src;
      else img.replaceWith(Object.assign(document.createElement('span'), { className: 'muted', textContent: 'image missing' }));
    });
  }

  async function loadImageInto(container) {
    if (container) loadCommentImages(container.closest('.expanded-content'));
    if (!container || container.dataset.loaded) return;
    container.dataset.loaded = '1';

    const files = [container.dataset.file]
      .concat((container.dataset.extras || '').split('|').filter(Boolean));
    const sources = (await Promise.all(files.map(fetchImage))).filter(Boolean);

    if (!sources.length) {
      container.innerHTML = '<div class="img-placeholder">No Image Included</div>';
      return;
    }
    container.innerHTML = sources.map((src, i) => `
      <figure class="shot">
        <img src="${src}" title="Click to enlarge">
        ${sources.length > 1 ? `<figcaption>Screenshot ${i + 1} of ${sources.length}</figcaption>` : ''}
      </figure>`).join('');
  }

  // ---------------------------------------------------------------- interactions

  function toggleDetails(id) {
    const row = document.getElementById(`details-${id}`);
    if (!row) return;
    const nowOpen = row.classList.toggle('open');
    if (nowOpen) {
      openRows.add(id);
      loadImageInto(row.querySelector('.expanded-img-container'));
    } else {
      openRows.delete(id);
    }
  }

  function openNoteModal(issueId) {
    const item = masterData.find((d) => d.id === issueId);
    $('note-issue-id').value = issueId;
    $('note-textarea').value = item ? item.notes || '' : '';
    $('note-modal').classList.add('open');
    $('note-textarea').focus();
  }

  function setGlobalFilter(type, button) {
    globalFilter = type;
    document.querySelectorAll('[data-gfilter]').forEach((b) => b.classList.toggle('active', b === button));
    renderTable();
  }

  function handleSort(colId) {
    if (sortCol === colId) sortAsc = !sortAsc;
    else { sortCol = colId; sortAsc = true; }
    renderHeaders();
    renderTable();
  }

  let dragStartIndex = null;
  function setupDragAndDrop() {
    document.querySelectorAll('#table-head th').forEach((header) => {
      header.addEventListener('dragstart', function (e) {
        dragStartIndex = Number(this.dataset.index);
        this.classList.add('dragging');
        // Some browsers refuse to begin a drag unless the payload is set.
        if (e.dataTransfer) {
          e.dataTransfer.effectAllowed = 'move';
          try { e.dataTransfer.setData('text/plain', this.dataset.col || ''); } catch { /* ignore */ }
        }
      });
      header.addEventListener('dragover', (e) => {
        e.preventDefault();
        if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      });
      header.addEventListener('drop', function () {
        const dragEndIndex = Number(this.dataset.index);
        if (dragStartIndex !== null && dragStartIndex !== dragEndIndex) {
          moveColumn(dragStartIndex, dragEndIndex);
        }
        this.classList.remove('dragging');
      });
      header.addEventListener('dragend', function () { this.classList.remove('dragging'); dragStartIndex = null; });
    });
  }

  function exportCsv() {
    const cols = ['id', 'timestamp', 'initials', 'department', 'priority', 'issueType', 'status',
      'watch', 'ticket', 'linkedTo', 'references',
      'description', 'steps', 'appModule', 'stackTrace', 'notes']
      .concat(shared.columns.map((c) => c.id))
      .concat(['_file']);
    const flat = (v) => (v && typeof v === 'object' ? (v.kind ? `${v.value} (${v.kind})` : v.value || '') : v);
    const cell = (v) => `"${String(Array.isArray(v) ? v.map(flat).join('; ') : (v == null ? '' : v)).replace(/"/g, '""')}"`;
    const rows = visibleData().map((item) => cols.map((c) => cell(item[c])).join(','));
    const csv = [cols.join(','), ...rows].join('\r\n');
    window.tracker.exportCsv(csv).then((res) => { if (res.ok) toast('CSV exported'); });
  }

  // ---------------------------------------------------------------- wiring

  function init() {
    applyColumnLayout();
    renderHeaders();
    setSaveStatus('All changes saved', '');

    document.querySelectorAll('[data-gfilter]').forEach((btn) => {
      btn.addEventListener('click', () => setGlobalFilter(btn.dataset.gfilter, btn));
    });

    $('global-search').addEventListener('input', (e) => {
      searchTerm = e.target.value.trim().toLowerCase();
      renderTable();
    });

    $('btn-refresh').addEventListener('click', () => reload());
    $('btn-export').addEventListener('click', exportCsv);
    if ($('btn-open-folder')) $('btn-open-folder').addEventListener('click', () => window.tracker.openFolder());

    $('btn-toggle-links').addEventListener('click', function () {
      showLinkedShading = !showLinkedShading;
      this.classList.toggle('active', showLinkedShading);
      this.innerHTML = showLinkedShading ? `${ic('droplet')} Linked Shading: ON` : `${ic('link')} Show Linked Shading`;
      renderTable();
    });

    $('table-head').addEventListener('click', (e) => {
      const th = e.target.closest('th');
      if (th && th.dataset.col) handleSort(th.dataset.col);
    });

    $('filter-head').addEventListener('input', (e) => {
      if (!e.target.dataset.col) return;
      columnFilters[e.target.dataset.col] = e.target.value.trim().toLowerCase();
      renderTable();
    });
    $('filter-head').addEventListener('change', (e) => {
      if (e.target.tagName !== 'SELECT') return;
      columnFilters[e.target.dataset.col] = e.target.value.trim().toLowerCase();
      renderTable();
    });

    const tbody = $('table-body');

    tbody.addEventListener('click', (e) => {
      const copy = e.target.closest('[data-copy]');
      if (copy) { copyText(copy.dataset.copy, 'Issue ID copied!'); return; }

      const note = e.target.closest('.note-trunc');
      if (note) { openNoteModal(note.dataset.id); return; }

      const reveal = e.target.closest('[data-reveal]');
      if (reveal) { window.tracker.revealFile(reveal.dataset.reveal); return; }

      const dropPerson = e.target.closest('[data-drop-person]');
      if (dropPerson) {
        removePersonFrom(dropPerson.dataset.id, dropPerson.dataset.field, Number(dropPerson.dataset.dropPerson));
        return;
      }

      const summary = e.target.closest('[data-copy-summary]');
      if (summary) {
        const found = masterData.find((d) => d.id === summary.dataset.copySummary);
        if (found) copyText(summaryFor(found), `Issue copied, paste it into ${BRAND.copyTargetName}`);
        return;
      }

      if (commentClick(e)) return;

      const img = e.target.closest('.expanded-img-container img, .comment-shots img, .composer-shot img');
      if (img) {
        $('modal-img').src = img.src;
        $('img-modal').classList.add('open');
        return;
      }

      if (e.target.closest('.editable-cell')) return;
      const row = e.target.closest('.row-main');
      if (row) toggleDetails(row.dataset.id);
    });

    tbody.addEventListener('change', (e) => {
      const field = e.target.dataset.field;
      if (!field) return;
      // Picking from the datalist fires change - commit it as a chip rather than raw text.
      if (e.target.classList.contains('people-input')) {
        addPersonTo(e.target.dataset.id, field, e.target.value);
        e.target.value = '';
        return;
      }
      updateField(e.target.dataset.id, field, e.target.value);
    });

    tbody.addEventListener('keydown', (e) => {
      if (!e.target.classList.contains('people-input')) return;
      if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
        if (e.key === 'Tab' && !e.target.value.trim()) return;
        e.preventDefault();
        addPersonTo(e.target.dataset.id, e.target.dataset.field, e.target.value);
        e.target.value = '';
      } else if (e.key === 'Backspace' && !e.target.value) {
        const item = masterData.find((d) => d.id === e.target.dataset.id);
        const list = item ? peopleOf(item, e.target.dataset.field) : [];
        if (list.length) removePersonFrom(e.target.dataset.id, e.target.dataset.field, list.length - 1);
      }
    });

    tbody.addEventListener('focusin', (e) => {
      const prefix = e.target.dataset.prefix;
      if (prefix && e.target.value === '') e.target.value = prefix;
    });
    // Typing is recorded keystroke by keystroke, so an incoming refresh can never discard
    // half-finished text - it only ever lived in the DOM before.
    tbody.addEventListener('input', (e) => {
      const field = e.target.dataset.field;
      if (!field || e.target.tagName !== 'INPUT') return;
      if (e.target.classList.contains('people-input')) return;
      updateField(e.target.dataset.id, field, e.target.value, { live: true });
    });

    tbody.addEventListener('focusout', (e) => {
      // Run any refresh that arrived while this field was being edited.
      if (deferredReload) {
        deferredReload = false;
        setTimeout(() => { if (!isEditingCell()) reload({ quiet: true }); }, 100);
      }
      if (e.target.classList.contains('people-input') && e.target.value.trim()) {
        addPersonTo(e.target.dataset.id, e.target.dataset.field, e.target.value);
        e.target.value = '';
        return;
      }
      const prefix = e.target.dataset.prefix;
      if (prefix && e.target.value === prefix) {
        e.target.value = '';
        if (e.target.dataset.id) updateField(e.target.dataset.id, e.target.dataset.field, '');
      }
    });

    wireComposer(tbody);

    $('btn-note-cancel').addEventListener('click', () => $('note-modal').classList.remove('open'));
    $('btn-note-save').addEventListener('click', () => {
      updateField($('note-issue-id').value, 'notes', $('note-textarea').value);
      $('note-modal').classList.remove('open');
    });

    // Never leave an edit sitting in the debounce window when the app closes.
    window.addEventListener('beforeunload', () => { saveNow(); });
  }

  // Used by Settings, which owns the people and column management UI.
  function getShared() { return shared; }
  function getColumnState() {
    return allColumnDefs().map((c) => ({
      id: c.id, title: c.title, type: c.type || 'text', custom: !!c.custom,
      visible: !hiddenColumns.has(c.id),
    }));
  }
  async function sharedChanged() {
    await refreshShared();
    renderHeaders();
    renderTable();
  }

  return {
    init, reload, ensureLoaded, isLoaded, invalidate, saveNow,
    getShared, getColumnState, setColumnHidden, sharedChanged,
  };
})();
