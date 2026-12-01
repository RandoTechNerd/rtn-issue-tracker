/* Screenshot annotation: pen, text, zoom and pan.

   Loaded last and idle until an image is actually added, so it costs nothing on startup.
   Annotations are kept as objects in IMAGE coordinates - never baked into pixels - so
   zooming stays lossless and undo is trivial. They are flattened onto the full-resolution
   image only at submit time. */

const Annotator = (() => {
  const MIN_ZOOM = 0.1;
  const MAX_ZOOM = 8;
  const PALETTE = ['#E8603B', '#111111', '#F5C518', '#1E88E5', '#2E7D32', '#FFFFFF'];
  // No web fonts: the CSP forbids remote loads, so use the closest thing Windows ships.
  const FONT_STACK = '"Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

  let stage = null;
  let canvas = null;
  let ctx = null;
  let textInput = null;

  // Each screenshot carries its own annotations, so switching between them is lossless.
  let shots = [];            // [{ image, shapes, src }]
  let active = -1;
  let activeStroke = null;   // stroke being drawn
  let pendingText = null;    // {x, y} where text is being typed

  const current = () => (active >= 0 && active < shots.length ? shots[active] : null);
  const currentImage = () => (current() ? current().image : null);
  const currentShapes = () => (current() ? current().shapes : []);

  let tool = 'pan';
  let zoom = 1;
  let offset = { x: 0, y: 0 };   // image-space point drawn at the stage's top-left
  let dragging = null;
  const view = { w: 0, h: 0, dpr: 1 };   // canvas size in CSS pixels

  const style = {
    penWidth: 4,
    penColor: PALETTE[0],
    textColor: PALETTE[0],
    textSize: 24,
    bold: false,
    italic: false,
    underline: false,
  };

  let started = false;

  // ---------------------------------------------------------------- geometry

  const toImage = (clientX, clientY) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left) / zoom + offset.x,
      y: (clientY - rect.top) / zoom + offset.y,
    };
  };

  function clampOffset() {
    const image = currentImage();
    if (!image) return;
    const viewW = view.w / zoom;
    const viewH = view.h / zoom;
    // Allow a little slack so edges can be brought comfortably into view.
    const slackX = Math.min(viewW, image.width) * 0.5;
    const slackY = Math.min(viewH, image.height) * 0.5;
    offset.x = Math.max(-slackX, Math.min(image.width - viewW + slackX, offset.x));
    offset.y = Math.max(-slackY, Math.min(image.height - viewH + slackY, offset.y));
  }

  function fit() {
    const image = currentImage();
    if (!image || !view.w) return;
    zoom = Math.min(view.w / image.width, view.h / image.height, 1);
    offset.x = (image.width - view.w / zoom) / 2;
    offset.y = (image.height - view.h / zoom) / 2;
    render();
  }

  function setZoom(next, anchorClientX, anchorClientY) {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, next));
    if (clamped === zoom) return;
    const rect = canvas.getBoundingClientRect();
    const ax = anchorClientX === undefined ? rect.left + view.w / 2 : anchorClientX;
    const ay = anchorClientY === undefined ? rect.top + view.h / 2 : anchorClientY;
    const before = toImage(ax, ay);
    zoom = clamped;
    const after = toImage(ax, ay);
    offset.x += before.x - after.x;
    offset.y += before.y - after.y;
    clampOffset();
    render();
  }

  // ---------------------------------------------------------------- drawing

  function fontFor(shape, scale = 1) {
    const parts = [];
    if (shape.italic) parts.push('italic');
    if (shape.bold) parts.push('bold');
    parts.push(`${shape.size * scale}px`);
    parts.push(FONT_STACK);
    return parts.join(' ');
  }

  // Shared by the on-screen canvas and the full-resolution export.
  function paint(target, scale, originX, originY, shapeList) {
    target.save();
    target.translate(-originX * scale, -originY * scale);

    for (const shape of shapeList) {
      if (shape.type === 'stroke') {
        if (shape.points.length < 2) continue;
        target.strokeStyle = shape.color;
        target.lineWidth = shape.width * scale;
        target.lineCap = 'round';
        target.lineJoin = 'round';
        target.beginPath();
        target.moveTo(shape.points[0].x * scale, shape.points[0].y * scale);
        for (let i = 1; i < shape.points.length; i += 1) {
          target.lineTo(shape.points[i].x * scale, shape.points[i].y * scale);
        }
        target.stroke();
      } else if (shape.type === 'text') {
        target.fillStyle = shape.color;
        target.font = fontFor(shape, scale);
        target.textBaseline = 'top';
        const x = shape.x * scale;
        const y = shape.y * scale;
        target.fillText(shape.text, x, y);
        if (shape.underline) {
          const w = target.measureText(shape.text).width;
          const lift = shape.size * scale * 1.08;
          target.fillRect(x, y + lift, w, Math.max(1, shape.size * scale * 0.07));
        }
      }
    }
    target.restore();
  }

  function render() {
    if (!ctx || !view.w) return;
    // The backing store is at device resolution; this transform lets every drawing
    // coordinate below stay in CSS pixels, which is what getBoundingClientRect reports.
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    ctx.fillStyle = '#3a3a3a';
    ctx.fillRect(0, 0, view.w, view.h);

    const image = currentImage();
    if (image) {
      ctx.imageSmoothingEnabled = zoom < 1;
      ctx.drawImage(
        image,
        -offset.x * zoom, -offset.y * zoom,
        image.width * zoom, image.height * zoom,
      );
      paint(ctx, zoom, offset.x, offset.y, currentShapes().concat(activeStroke ? [activeStroke] : []));
    }

    const level = $('zoom-level');
    if (level) level.textContent = `${Math.round(zoom * 100)}%`;
  }

  function resizeCanvas() {
    if (!canvas) return;
    const rect = stage.getBoundingClientRect();
    if (!rect.width) return;
    view.dpr = window.devicePixelRatio || 1;
    view.w = Math.round(rect.width);
    view.h = Math.round(rect.height);
    canvas.width = Math.round(view.w * view.dpr);
    canvas.height = Math.round(view.h * view.dpr);
    canvas.style.width = `${view.w}px`;
    canvas.style.height = `${view.h}px`;
    render();
  }

  // ---------------------------------------------------------------- text entry

  function placeTextInput(imagePoint) {
    pendingText = imagePoint;
    const rect = canvas.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const left = rect.left - stageRect.left + (imagePoint.x - offset.x) * zoom;
    const top = rect.top - stageRect.top + (imagePoint.y - offset.y) * zoom;

    textInput.value = '';
    textInput.style.left = `${Math.max(2, left)}px`;
    textInput.style.top = `${Math.max(2, top)}px`;
    textInput.style.font = `${style.italic ? 'italic ' : ''}${style.bold ? 'bold ' : ''}${Math.max(11, style.textSize * zoom)}px ${FONT_STACK}`;
    textInput.style.color = style.textColor;
    textInput.style.textDecoration = style.underline ? 'underline' : 'none';
    textInput.classList.remove('hidden');
    textInput.focus();
  }

  function commitText() {
    const value = textInput.value.trim();
    if (pendingText && value && current()) {
      current().shapes.push({
        type: 'text', text: value, x: pendingText.x, y: pendingText.y,
        color: style.textColor, size: style.textSize,
        bold: style.bold, italic: style.italic, underline: style.underline,
      });
    }
    pendingText = null;
    textInput.value = '';
    textInput.classList.add('hidden');
    render();
  }

  // ---------------------------------------------------------------- pointer

  function onPointerDown(e) {
    if (!currentImage()) return;
    if (pendingText) commitText();
    canvas.setPointerCapture(e.pointerId);
    const point = toImage(e.clientX, e.clientY);

    if (tool === 'pen') {
      activeStroke = { type: 'stroke', color: style.penColor, width: style.penWidth, points: [point] };
    } else if (tool === 'text') {
      placeTextInput(point);
    } else {
      dragging = { clientX: e.clientX, clientY: e.clientY, ox: offset.x, oy: offset.y };
    }
  }

  function onPointerMove(e) {
    if (activeStroke) {
      activeStroke.points.push(toImage(e.clientX, e.clientY));
      render();
    } else if (dragging) {
      offset.x = dragging.ox - (e.clientX - dragging.clientX) / zoom;
      offset.y = dragging.oy - (e.clientY - dragging.clientY) / zoom;
      clampOffset();
      render();
    }
  }

  function onPointerUp(e) {
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (activeStroke) {
      if (activeStroke.points.length > 1 && current()) current().shapes.push(activeStroke);
      activeStroke = null;
      render();
    }
    dragging = null;
  }

  // Plain wheel is left alone so the page still scrolls when the pointer crosses the
  // canvas; Ctrl+wheel zooms, which is the usual convention.
  function onWheel(e) {
    if (!currentImage() || !e.ctrlKey) return;
    e.preventDefault();
    setZoom(zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), e.clientX, e.clientY);
  }

  // ---------------------------------------------------------------- toolbar

  function setTool(next) {
    tool = next;
    if (pendingText) commitText();
    document.querySelectorAll('[data-tool]').forEach((b) => b.classList.toggle('active', b.dataset.tool === next));
    $('pen-options').classList.toggle('hidden', next !== 'pen');
    $('text-options').classList.toggle('hidden', next !== 'text');
    canvas.classList.toggle('tool-pan', next === 'pan');
    canvas.classList.toggle('tool-draw', next === 'pen');
    canvas.classList.toggle('tool-text', next === 'text');
  }

  function buildSwatches(containerId, key) {
    const container = $(containerId);
    container.innerHTML = PALETTE.map((color, i) =>
      `<button type="button" class="annot-swatch${i === 0 ? ' active' : ''}" data-color="${color}"
               style="background:${color}" title="${color}"></button>`).join('');
    container.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-color]');
      if (!btn) return;
      style[key] = btn.dataset.color;
      container.querySelectorAll('.annot-swatch').forEach((s) => s.classList.toggle('active', s === btn));
      if (pendingText) {
        textInput.style.color = style.textColor;
      }
    });
  }

  function syncTextButtons() {
    $('text-size').textContent = String(style.textSize);
    $('text-bold').classList.toggle('active', style.bold);
    $('text-italic').classList.toggle('active', style.italic);
    $('text-underline').classList.toggle('active', style.underline);
    if (pendingText) placeTextInput(pendingText);
  }

  function undo() {
    if (pendingText) { commitText(); return; }
    if (current()) current().shapes.pop();
    render();
  }

  // ---------------------------------------------------------------- multiple shots

  function renderShotStrip() {
    const strip = $('annot-shots');
    if (!strip) return;
    strip.classList.toggle('hidden', shots.length < 1);
    strip.innerHTML = shots.map((shot, i) => `
      <div class="annot-shot${i === active ? ' active' : ''}" data-shot="${i}" title="Screenshot ${i + 1}">
        <img src="${shot.src}" alt="Screenshot ${i + 1}">
        <span class="annot-shot-no">${i + 1}</span>
        <button type="button" class="annot-shot-x" data-drop-shot="${i}" title="Remove this screenshot">×</button>
      </div>`).join('') +
      `<div class="annot-shot-hint">${shots.length === 1
        ? 'Paste or upload another to add a second screenshot'
        : `${shots.length} screenshots, click one to edit it`}</div>`;
  }

  function select(index) {
    if (index < 0 || index >= shots.length) return;
    if (pendingText) commitText();
    active = index;
    renderShotStrip();
    fit();
  }

  function drop(index) {
    if (index < 0 || index >= shots.length) return;
    if (pendingText) commitText();
    shots.splice(index, 1);
    if (!shots.length) {
      active = -1;
      clear();
      if (typeof Logger !== 'undefined' && Logger.onAllShotsRemoved) Logger.onAllShotsRemoved();
      return;
    }
    active = Math.min(active, shots.length - 1);
    renderShotStrip();
    fit();
  }

  function toggleFullscreen(force) {
    const el = $('annotator');
    const on = force === undefined ? !el.classList.contains('annot-fullscreen') : force;
    el.classList.toggle('annot-fullscreen', on);
    document.body.classList.toggle('annot-locked', on);
    $('annot-fullscreen').classList.toggle('active', on);
    // The stage just changed size, so re-measure before redrawing.
    requestAnimationFrame(() => { resizeCanvas(); fit(); });
  }

  // ---------------------------------------------------------------- lifecycle

  // Everything below runs the first time an image arrives, not at page load.
  function start() {
    if (started) return;
    started = true;

    stage = $('annot-stage');
    canvas = $('annot-canvas');
    ctx = canvas.getContext('2d');
    textInput = $('annot-text-input');

    buildSwatches('pen-colors', 'penColor');
    buildSwatches('text-colors', 'textColor');

    document.querySelectorAll('[data-tool]').forEach((btn) => {
      btn.addEventListener('click', () => setTool(btn.dataset.tool));
    });

    $('pen-width').addEventListener('input', (e) => { style.penWidth = Number(e.target.value); });

    $('text-smaller').addEventListener('click', () => {
      style.textSize = Math.max(8, style.textSize - 4);
      syncTextButtons();
    });
    $('text-bigger').addEventListener('click', () => {
      style.textSize = Math.min(160, style.textSize + 4);
      syncTextButtons();
    });
    $('text-bold').addEventListener('click', () => { style.bold = !style.bold; syncTextButtons(); });
    $('text-italic').addEventListener('click', () => { style.italic = !style.italic; syncTextButtons(); });
    $('text-underline').addEventListener('click', () => { style.underline = !style.underline; syncTextButtons(); });

    $('zoom-in').addEventListener('click', () => setZoom(zoom * 1.25));
    $('zoom-out').addEventListener('click', () => setZoom(zoom / 1.25));
    $('zoom-fit').addEventListener('click', fit);
    $('annot-undo').addEventListener('click', undo);
    $('annot-fullscreen').addEventListener('click', () => toggleFullscreen());

    $('annot-shots').addEventListener('click', (e) => {
      const x = e.target.closest('[data-drop-shot]');
      if (x) { e.stopPropagation(); drop(Number(x.dataset.dropShot)); return; }
      const pick = e.target.closest('[data-shot]');
      if (pick) select(Number(pick.dataset.shot));
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && $('annotator').classList.contains('annot-fullscreen')) {
        e.preventDefault();
        toggleFullscreen(false);
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && shots.length
          && !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)) {
        e.preventDefault();
        undo();
      }
    });

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    textInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitText(); }
      if (e.key === 'Escape') {
        e.preventDefault();
        pendingText = null;
        textInput.value = '';
        textInput.classList.add('hidden');
      }
      e.stopPropagation();
    });
    textInput.addEventListener('blur', () => { if (pendingText) commitText(); });

    window.addEventListener('resize', resizeCanvas);
    setTool('pan');
    syncTextButtons();
  }

  // Appends a screenshot and makes it the one being edited.
  function add(dataUrl) {
    start();
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        shots.push({ image: img, shapes: [], src: dataUrl });
        active = shots.length - 1;
        activeStroke = null;
        $('annotator').classList.remove('hidden');
        renderShotStrip();
        // The stage has just become visible, so measure it now.
        requestAnimationFrame(() => { resizeCanvas(); fit(); resolve(shots.length); });
      };
      img.onerror = () => resolve(shots.length);
      img.src = dataUrl;
    });
  }

  function clear() {
    shots = [];
    active = -1;
    activeStroke = null;
    pendingText = null;
    if (textInput) textInput.classList.add('hidden');
    const el = $('annotator');
    if (el) {
      el.classList.add('hidden');
      el.classList.remove('annot-fullscreen');
    }
    document.body.classList.remove('annot-locked');
    if ($('annot-shots')) $('annot-shots').innerHTML = '';
  }

  const hasImage = () => shots.length > 0;
  const count = () => shots.length;

  // Flattens one screenshot's annotations onto it at its original resolution.
  function flatten(shot, quality) {
    const out = document.createElement('canvas');
    out.width = shot.image.width;
    out.height = shot.image.height;
    const octx = out.getContext('2d');
    octx.fillStyle = '#FFFFFF';
    octx.fillRect(0, 0, out.width, out.height);
    octx.drawImage(shot.image, 0, 0);
    paint(octx, 1, 0, 0, shot.shapes);
    return out.toDataURL('image/jpeg', quality);
  }

  function toJPEG(quality = 0.9) {
    if (!shots.length) return '';
    if (pendingText) commitText();
    return flatten(shots[Math.max(0, active)], quality);
  }

  // Every screenshot, in the order they were added, ready to write to disk.
  function exportAll(quality = 0.9) {
    if (pendingText) commitText();
    return shots.map((shot) => flatten(shot, quality));
  }

  function annotationCount() {
    return currentShapes().length;
  }

  return { add, clear, hasImage, count, toJPEG, exportAll, annotationCount, toggleFullscreen };
})();
