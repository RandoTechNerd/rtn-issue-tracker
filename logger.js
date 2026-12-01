/* Log an Issue: builds the JPEG + appended JSON payload and writes it straight to storage. */

const Logger = (() => {
  function pad(n) { return n.toString().padStart(2, '0'); }

  function issueID(initials) {
    const now = new Date();
    return `${now.getFullYear().toString().slice(-2)}${pad(now.getMonth() + 1)}${pad(now.getDate())}` +
           `${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}-${initials}`;
  }

  function fileNameFor(initials, dept) {
    const now = new Date();
    const date = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
    return `${initials}_${dept || 'Unk'}_${date}_${pad(now.getHours())}${pad(now.getMinutes())}.jpg`;
  }

  // ------------------------------------------------------------ conditional fields

  function handleIssueTypeChange() {
    const type = $('issueType').value;
    const isError = type === 'Error/Exception/Popup';
    $('stackTraceGroup').classList.toggle('hidden', !isError);
    if (isError) $('advancedDetails').open = true;
    $('screenshot-text').innerHTML = isError
      ? 'Screenshot <span style="color:red;">(Required) *</span>'
      : 'Screenshot (Optional)';
  }

  // "Other" reveals a free-text box, the same pattern the App/Module field uses.
  function handleDepartmentChange() {
    const isOther = $('department').value === 'Other';
    $('departmentOther').classList.toggle('hidden', !isOther);
    if (!isOther) $('departmentOther').value = '';
    else $('departmentOther').focus();
  }

  function departmentValue() {
    const chosen = $('department').value;
    if (chosen !== 'Other') return chosen;
    return $('departmentOther').value.trim() || 'Other';
  }

  function applyDefaultDepartment(dept) {
    if (!dept) return;
    const known = [...$('department').options].some((o) => o.value === dept);
    $('department').value = known ? dept : 'Other';
    if (!known) $('departmentOther').value = dept;
    handleDepartmentChange();
  }

  // Kept as a no-op hook: the white-label form has one App / Module list plus a free-text
  // area box, with no per-module sub-list.
  function handleAppModuleChange() {}

  // ------------------------------------------------------------ reference tags

  // Tag kinds come from branding.json. Nothing is guessed from the shape of an entry: "Auto"
  // leaves a tag unlabelled, and picking a kind in the dropdown labels the next tags typed.
  const detectKind = () => 'Other';

  let refs = [];

  function renderTags() {
    $('refTags').innerHTML = refs.map((ref, i) => `
      <span class="tag ${tagClass(ref.kind)}">${esc(ref.value)}
        ${ref.kind === 'Other' ? '' : `<span class="tag-kind">${esc(ref.kind)}</span>`}
        <button type="button" data-remove-tag="${i}" title="Remove">×</button></span>`).join('');
  }

  function addTag(raw) {
    let value = String(raw || '').trim().replace(/[,\t]+$/, '').trim();
    if (!value) return false;
    // "Auto" detects from the shape; any other choice is the user overriding it.
    const forced = $('refKind') ? $('refKind').value : 'auto';
    const kind = forced === 'auto' ? detectKind(value) : forced;
    if (!refs.some((r) => r.value.toLowerCase() === value.toLowerCase())) {
      refs.push({ value, kind });
      renderTags();
    }
    return true;
  }

  // Accepts pasted lists too - "4821, HL2026-1, 7733" becomes three tags.
  function commitTagInput() {
    const parts = $('refInput').value.split(/[,\t\n]+/);
    parts.forEach(addTag);
    $('refInput').value = '';
  }

  function clearTags() {
    refs = [];
    renderTags();
    $('refInput').value = '';
  }

  // ------------------------------------------------------------ auto-growing textareas

  // Long "steps to reproduce" lists used to scroll inside a fixed-height box, so the line
  // being typed slid out of sight. Grow the box instead, then keep the caret on screen.
  function autoGrow(el) {
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight + 2, 600)}px`;
  }

  function keepCaretVisible(el) {
    const rect = el.getBoundingClientRect();
    const margin = 90;
    if (rect.bottom > window.innerHeight - margin) {
      window.scrollBy({ top: rect.bottom - window.innerHeight + margin, behavior: 'smooth' });
    }
  }

  function wireAutoGrow(el) {
    el.addEventListener('input', () => { autoGrow(el); keepCaretVisible(el); });
    el.addEventListener('focus', () => autoGrow(el));
  }

  // ------------------------------------------------------------ image

  function processImage(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0);
        const jpeg = canvas.toDataURL('image/jpeg', 0.9);
        $('imageBase64').value = jpeg;
        $('btn-clear-img').classList.remove('hidden');
        // Screenshots accumulate - pasting a second one adds it rather than replacing.
        Annotator.add(jpeg).then((total) => {
          $('paste-instruction').innerHTML = total > 1
            ? `${ic('checkCircle')} ${total} screenshots added, paste or drop another to add more`
            : `${ic('checkCircle')} Screenshot added, paste or drop another to add a second`;
        });
      };
      img.src = event.target.result;
    };
    reader.readAsDataURL(file);
  }

  const PASTE_PROMPT = `${ic('clipboard')} Click here, then press <b>Ctrl+V</b> to paste a screenshot`;

  function resetImageBox() {
    $('imageBase64').value = '';
    $('paste-instruction').innerHTML = PASTE_PROMPT;
    $('paste-instruction').style.display = 'block';
    $('btn-clear-img').classList.add('hidden');
    $('fileInput').value = '';
  }

  function clearImage() {
    resetImageBox();
    Annotator.clear();
  }

  function placeholderImage() {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 300;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#f8f9fa';
    ctx.fillRect(0, 0, 600, 300);
    ctx.fillStyle = BRAND.accentColor;
    ctx.font = '24px sans-serif';
    ctx.fillText(`${BRAND.orgName ? `${BRAND.orgName} ` : ''}${BRAND.appName}`, 50, 140);
    ctx.fillStyle = '#666';
    ctx.font = '16px sans-serif';
    ctx.fillText('No screenshot provided by user.', 50, 180);
    return canvas.toDataURL('image/jpeg', 0.9);
  }

  // ------------------------------------------------------------ shareable summary

  // Plain text, no markdown - it gets pasted into chat apps and email, which would render
  // asterisks and backticks literally.
  function summaryText(data, fileName, extraCount) {
    const when = new Date(data.timestamp);
    const stamp = `${when.toLocaleDateString()} ${when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
    const lines = [
      `${BRAND.appName} ${data.id}`,
      `Logged ${stamp} by ${data.initials}${data.department ? ` (${data.department})` : ''}`,
      `Type: ${data.issueType}   Priority: ${data.priority}`,
    ];
    if (data.references && data.references.length) {
      lines.push(`Related: ${data.references.map((r) => (r.kind !== 'Other' ? `${r.value} (${r.kind})` : r.value)).join(', ')}`);
    }
    lines.push('', 'Description:', data.description);
    if (data.steps && data.steps.trim()) lines.push('', 'Steps to reproduce:', data.steps.trim());
    if (data.appModule) lines.push('', `App / Module: ${data.appModule}`);
    if (data.stackTrace && data.stackTrace.trim()) lines.push('', 'Error text:', data.stackTrace.trim());
    lines.push('', `Screenshot${extraCount > 0 ? `s (${extraCount + 1})` : ''}: ${fileName}`);
    return lines.join('\n');
  }

  let lastSummary = '';
  let lastId = '';

  function showSuccessPanel(data, fileName, extraCount) {
    lastSummary = summaryText(data, fileName, extraCount);
    lastId = data.id;
    $('success-id').textContent = data.id;
    $('success-file').textContent = fileName;
    $('submit-success').classList.remove('hidden');
  }

  // ------------------------------------------------------------ submit

  async function submit() {
    // Anything half-typed in the tag box counts as entered.
    commitTagInput();

    let initials = $('initials').value.trim();
    const description = $('description').value.trim();
    const issueType = $('issueType').value;
    const btn = $('btn-save');

    // Every screenshot, flattened with its annotations at full resolution.
    const images = Annotator.hasImage()
      ? Annotator.exportAll()
      : ($('imageBase64').value ? [$('imageBase64').value] : []);
    const image = images[0] || '';

    if (!initials && !description) {
      return showMessage('Missing information', 'Initials and Description are both required.', 'initials');
    }
    if (!initials) return showMessage('Missing information', 'Initials are required.', 'initials');
    if (!description) return showMessage('Missing information', 'Description is required.', 'description');
    if (issueType === 'Error/Exception/Popup' && !image) {
      return showMessage(
        'Screenshot required',
        'A screenshot is required for System Errors and Exception popups, so the message can be read exactly as it appeared.',
        'imageArea',
      );
    }

    initials = initials.toLowerCase() === 'anon' ? 'ANON' : initials.toUpperCase();
    const department = departmentValue() || 'None';

    let appModule = '';
    if ($('advancedDetails').open) {
      appModule = $('appModule').value;
      const freeText = $('appModuleFreeText').value.trim();
      if (freeText) appModule += ` - ${freeText}`;
    }

    const issueData = {
      id: issueID(initials),
      timestamp: new Date().toISOString(),
      initials,
      department,
      issueType,
      priority: $('priority').value,
      description,
      steps: $('steps').value,
      appModule,
      stackTrace: $('stackTrace').value,
      // Related identifiers, plus a flat list per kind so the CSV and any future report can
      // pick them up without re-parsing.
      references: refs.map((r) => ({ value: r.value, kind: r.kind })),
      status: 'Submitted',
    };

    btn.disabled = true;
    btn.textContent = 'Saving to shared folder…';
    $('submit-success').classList.add('hidden');

    const result = await window.tracker.createIssue({
      issueData,
      imageBase64: image || placeholderImage(),
      extraImages: images.slice(1),
      fileName: fileNameFor(initials, department),
    });

    btn.disabled = false;

    if (!result.ok) {
      btn.textContent = 'Submit Issue';
      await showMessage(
        'Could not save',
        `${result.error}\n\nYour entry is still here, check the storage in Settings and submit again.`,
      );
      return;
    }

    // Remember who is using this browser so the next log is one field shorter.
    APP.config = await window.tracker.setConfig({ initials, department });

    btn.classList.add('btn-success');
    btn.innerHTML = `${ic('check')} Issue logged`;
    showSuccessPanel(issueData, result.fileName, images.length > 1 ? images.length - 1 : 0);
    toast('Issue saved to the shared folder');
    // Only refresh the table if someone has it open; otherwise this would drag the whole
    // folder across the network for a user who never looks at it.
    if (Dashboard.isLoaded()) Dashboard.reload({ quiet: true });

    setTimeout(() => {
      $('issueForm').reset();
      $('initials').value = APP.config.initials || '';
      applyDefaultDepartment(department);
      clearImage();
      clearTags();
      ['description', 'steps', 'stackTrace'].forEach((id) => autoGrow($(id)));
      $('advancedDetails').open = false;
      handleIssueTypeChange();
      handleAppModuleChange();
      btn.classList.remove('btn-success');
      btn.textContent = 'Submit Issue';
    }, 4000);
  }

  // ------------------------------------------------------------ wiring

  function init() {
    $('issueType').addEventListener('change', handleIssueTypeChange);
    $('department').addEventListener('change', handleDepartmentChange);
    $('appModule').addEventListener('change', handleAppModuleChange);
    $('btn-save').addEventListener('click', submit);

    $('btn-copy-summary').addEventListener('click', () => copyText(lastSummary, `Issue copied, paste it into ${BRAND.copyTargetName}`));
    $('btn-copy-id').addEventListener('click', () => copyText(lastId, 'Issue ID copied'));
    $('btn-dismiss-success').addEventListener('click', () => $('submit-success').classList.add('hidden'));

    $('btn-upload').addEventListener('click', () => $('fileInput').click());
    $('fileInput').addEventListener('change', function () { if (this.files[0]) processImage(this.files[0]); });
    $('btn-clear-img').addEventListener('click', clearImage);

    const area = $('imageArea');
    area.addEventListener('paste', (e) => {
      e.preventDefault();
      const items = (e.clipboardData || window.clipboardData).items;
      for (const item of items) {
        if (item.kind === 'file' && item.type.startsWith('image/')) processImage(item.getAsFile());
      }
    });
    area.addEventListener('dragover', (e) => { e.preventDefault(); area.style.borderColor = 'var(--brand-red)'; });
    area.addEventListener('dragleave', () => { area.style.borderColor = ''; });
    area.addEventListener('drop', (e) => {
      e.preventDefault();
      area.style.borderColor = '';
      const file = e.dataTransfer.files[0];
      if (file && file.type.startsWith('image/')) processImage(file);
    });

    const steps = $('steps');
    steps.addEventListener('focus', function () {
      if (this.value.trim() === '') { this.value = '1.) '; autoGrow(this); }
    });
    steps.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      this.value += `\n${this.value.split('\n').length + 1}.) `;
      this.selectionStart = this.value.length;
      this.selectionEnd = this.value.length;
      autoGrow(this);
      keepCaretVisible(this);
    });

    ['description', 'steps', 'stackTrace'].forEach((id) => wireAutoGrow($(id)));

    // --- reference tags ---
    const refInput = $('refInput');
    $('refField').addEventListener('click', (e) => {
      if (!e.target.closest('button')) refInput.focus();
    });
    refInput.addEventListener('focus', () => $('refField').classList.add('focused'));
    refInput.addEventListener('blur', () => {
      $('refField').classList.remove('focused');
      commitTagInput();
    });
    refInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ',' || e.key === 'Tab') {
        // Tab still moves on when there is nothing to commit, so tabbing through the form
        // is not trapped by this field.
        if (e.key === 'Tab' && !refInput.value.trim()) return;
        e.preventDefault();
        commitTagInput();
      } else if (e.key === 'Backspace' && !refInput.value && refs.length) {
        refs.pop();
        renderTags();
      }
    });
    refInput.addEventListener('input', () => {
      if (/[,\t]/.test(refInput.value)) { commitTagInput(); return; }
    });
    $('refTags').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-remove-tag]');
      if (!btn) return;
      refs.splice(Number(btn.dataset.removeTag), 1);
      renderTags();
    });

    handleIssueTypeChange();
    handleAppModuleChange();
    handleDepartmentChange();
  }

  function updateTarget(res) {
    const strip = $('logger-target');
    const path = $('logger-target-path');
    path.textContent = res.dir || APP.config.issuesDir || '(not set)';
    if (res.ok && res.writable) {
      strip.className = 'target-strip';
      strip.innerHTML = `${ic('database')} Saving to <b id="logger-target-path"></b>`;
      strip.querySelector('b').textContent = res.dir;
    } else {
      strip.className = 'target-strip bad';
      strip.innerHTML = res.ok
        ? `${ic('alert')} The folder is read-only from here, submitting will fail. Check Settings.`
        : `${ic('alert')} Cannot reach the issue storage, submitting will fail. Click the status pill to reconnect.`;
    }
  }

  // Called by the annotator when the user deletes the last remaining screenshot.
  function onAllShotsRemoved() {
    resetImageBox();
  }

  return { init, updateTarget, onAllShotsRemoved, applyDefaultDepartment };
})();
