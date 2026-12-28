/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* A copy of the edit mockup's app.js with the seams a RAW needs (marked HC.raw and HC.def): per-photo defaults, rows per input kind, the develop on entering Edit, and the RAW lines of the sidecar. The mockup's interaction: the loupe, the edit mode with its panel built from the registry, crop, compare, undo, copy settings and paste. Mock state only; nothing is stored. */
(function () {
  'use strict';
  var HC = window.HC, geo = HC.geo, samples = HC.SAMPLES = HC.RAW_SAMPLES.concat(HC.SAMPLES.filter(function (x) { return x.id === 'forest'; }));
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WIDE = window.matchMedia('(min-width: 900px)');
  var MIN_CROP = 48, TOAST_MS = 6000, THUMB_PX = 112, MAX_DPR = 2, DRAG_DPR = 1, TILE_PX = 440, FOLDER = 'Autumn';
  var ASPECTS = [{ id: 'free', label: 'Free' }, { id: 'original', label: 'Original' }, { id: '1:1', r: 1 }, { id: '4:3', r: 4 / 3 }, { id: '3:2', r: 3 / 2 }, { id: '16:9', r: 16 / 9 }];
  var ANGLE = { id: 'angle', label: 'Straighten', min: -45, max: 45, step: 0.1, def: 0, digits: 1, unit: '°' };
  var ORIENTATION = [[1, 6, 3, 8], [2, 5, 4, 7]];
  /* Export: the sample photos are small, so the mockup's sizes are small too; the app offers 2560 and 1600 px. */
  var EX_SIZES = [{ edge: 0, label: 'Original' }, { edge: 640, label: '640 px' }, { edge: 400, label: '400 px' }];
  var EX_QUALITIES = [{ q: 95, label: 'Best' }, { q: 90, label: 'High' }, { q: 80, label: 'Small' }];
  var EX_FOLDERS = ['Photos/2026/Autumn', 'Photos/2026/Autumn/Edited', 'Photos/Shared with family', 'Documents'];
  var EX_SUFFIX = '-edited', EX_SUFFIX_PLAIN = '-export', EX_EXT = '.jpg', EX_MIME = 'image/jpeg', EX_BAD_NAME = /[\\/:*?"<>|]/;

  /* What each command's tooltip says: its name, and its key where it has one. */
  var TIPS = {
    back: 'Back to the grid', cancel: 'Leave without saving the changes', undo: 'Undo (Ctrl+Z)', redo: 'Redo (Ctrl+Shift+Z)', fedited: 'Show only edited photos',
    export: 'Export a copy (Shift+S)', split: 'Before and after side by side', more: 'More actions', done: 'Save the edit and go back (Enter)',
    prev: 'Previous photo (Left arrow)', next: 'Next photo (Right arrow)', auto: 'Auto: set Light and Colour for this photo (A)', bw: 'Black and white on or off',
    rotl: 'Rotate left', rotr: 'Rotate right', flip: 'Flip left to right', resetcrop: 'Reset crop, angle and rotation', swap: 'Swap upright and landscape',
    adjust: 'Adjust', crop: 'Crop and straighten', copy: 'Copy settings (Shift+C)', reset: 'Reset edit: back to the original look', saved: 'What is saved in the sidecar',
    reject: 'Reject this photo', pick: 'Pick this photo', edit: 'Edit this photo (Shift+E)', exchoose: 'Choose another folder', exclose: 'Close without exporting',
    exgo: 'Export the copy (Enter)', info: 'Info overlay: histogram, details, off (Shift+I)', cpclose: 'Close without copying (Esc)', cpback: 'Back to all groups'
  };
  var TIP_PASTE = 'Paste settings (Shift+V)', TIP_PASTE_OFF = 'Paste settings: copy settings first (Shift+C)', TIP_NEXT = 'Copy the checked settings to the next photo', TIP_NEXT_OFF = 'Copy to next: this is the last photo';
  /* Mock capture times and ratings: the app reads them from the photo and its sidecar. */
  var META = [{ taken: '14 Sep 2026, 18:42', rating: 4 }, { taken: '14 Sep 2026, 18:44', rating: 0 }, { taken: '15 Sep 2026, 09:17', rating: 3 }, { taken: '15 Sep 2026, 09:31', rating: 5 }];
  var MAX_RATING = 5, FLAG_WORDS = { pick: 'Picked', reject: 'Rejected' }, UNFLAGGED = 'Unflagged';
  var HIST_PX = 96, TAP_MS = 350, TAP_MOVE_PX = 12, TAP_FINGERS = 2;
  var TIP_MARK = 'Edited: the thumbnail shows the edit';
  var EX_TARGET_TIPS = { folder: 'Save the copy in a Nextcloud folder', download: 'Download the copy to this device' };

  var st = { index: 0, mode: 'loupe', tool: 'adjust', tab: 'light', open: { light: true, colour: true }, saved: {}, decision: {}, work: null, history: [], future: [], gesture: null, crop0: null, clip: null, onlyEdited: false, before: false, split: false, splitX: 0.5, aspect: 'free', swap: false, info: 'off', view: null, scale: 1 };
  var C = HC.copy, cp = { sel: C.defaults(), draft: null, group: null };
  var ex = { target: 'folder', folder: EX_FOLDERS[0], edge: 0, q: 90, noGps: false, name: '', picking: false, files: {}, blob: null, dims: [0, 0], run: 0 };
  var main, thumbGl, thumbCanvas = document.createElement('canvas'), histCanvas = document.createElement('canvas'), sliders = {}, groupEls = {}, tabEls = {}, thumbEls = [], tileEls = [], raf = 0, toastTimer = 0, toastUndo = null, drag = null;

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) { e.className = cls; } if (text) { e.textContent = text; } return e; }
  function icon(name) { var s = document.createElementNS(SVG_NS, 'svg'), u = document.createElementNS(SVG_NS, 'use'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + name); s.appendChild(u); return s; }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }
  function same(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function cur() { return samples[st.index]; }
  function stored(sample) { return st.saved[sample.id] || HC.neutral(sample); }
  function shown() { return st.mode === 'edit' ? st.work : stored(cur()); }
  function cropTool() { return st.mode === 'edit' && st.tool === 'crop'; }
  function size() { return geo.oriented(cur(), shown()); }

  /* ---- history: one step per gesture ---- */
  function begin(label) { if (!st.gesture) { st.gesture = { label: label, state: clone(st.work) }; } }
  function end() {
    var g = st.gesture; st.gesture = null; st.crop0 = null;
    if (g && !same(g.state, st.work)) { st.history.push(g); st.future = []; }
    sync(); render();
  }
  function commit(label, change) { begin(label); change(st.work); end(); render(); }
  function step(from, to, word) {
    if (!from.length) { return; }
    var h = from.pop(); to.push({ label: h.label, state: clone(st.work) }); st.work = h.state;
    sync(); render(); toast(word + ': ' + h.label);
  }

  /* ---- sliders ---- */
  function format(a, v) {
    var t = a.digits ? v.toFixed(a.digits) : String(Math.round(v));
    if (a.min < 0 && v > 0) { t = '+' + t; }
    return t + (a.unit || '');
  }
  function paint(rec, v) {
    var a = rec.a, f = (v - a.min) / (a.max - a.min), f0 = (HC.def(a, cur()) - a.min) / (a.max - a.min);
    rec.inp.value = v; rec.out.textContent = format(a, v);
    rec.inp.style.setProperty('--a', 'calc(var(--thumb) / 2 + (100% - var(--thumb)) * ' + Math.min(f, f0) + ')');
    rec.inp.style.setProperty('--b', 'calc(var(--thumb) / 2 + (100% - var(--thumb)) * ' + Math.max(f, f0) + ')');
    rec.row.classList.toggle('is-set', v !== HC.def(a, cur()));
  }
  function sliderRow(a, apply) {
    var row = el('div', 'sl' + (a.sub ? ' sub' : '')), label = el('label', '', a.label), out = el('output'), inp = el('input');
    if (a.track) { row.dataset.track = a.track; }
    inp.type = 'range'; inp.id = 'sl-' + a.id; inp.min = a.min; inp.max = a.max; inp.step = a.step; label.htmlFor = inp.id;
    inp.addEventListener('input', function () { begin(a.label); apply(st.work, Number(inp.value)); paint(sliders[a.id], Number(inp.value)); render(); });
    inp.addEventListener('change', end);
    row.addEventListener('dblclick', function () { commit(a.label, function (s) { st.crop0 = clone(s.crop); apply(s, HC.def(a, cur())); }); });
    row.dataset.tip = inp.dataset.tip = a.label + ': drag, or double-click to reset';
    row.appendChild(label); row.appendChild(out); row.appendChild(inp);
    sliders[a.id] = { a: a, row: row, inp: inp, out: out };
    return row;
  }
  function setAngle(s, v) {
    var d = geo.oriented(cur(), s);
    if (!st.crop0) { st.crop0 = clone(s.crop); }
    s.angle = v; s.crop = geo.fit(st.crop0, v, d[0], d[1]);
  }

  /* ---- build the panel from the registry ---- */
  function build() {
    var tabs = $('tabs'), groups = $('groups');
    var auto = el('button', 'tab auto'); auto.dataset.act = 'auto'; auto.appendChild(icon('wand')); auto.appendChild(document.createTextNode('Auto')); tabs.appendChild(auto);
    HC.GROUPS.forEach(function (g) {
      var tab = el('button', 'tab', g.label), dot = el('span', 'dot'); tab.setAttribute('role', 'tab'); tab.dataset.tab = g.id; tab.dataset.tip = g.label + ' sliders'; tab.appendChild(dot); tabs.appendChild(tab);
      var sec = el('section', 'group'), head = el('button', 'group-head', g.label), hdot = el('span', 'dot'), body = el('div', 'group-body');
      head.dataset.group = g.id; head.dataset.tip = 'Show or hide ' + g.label; head.appendChild(hdot); head.appendChild(icon('chev'));
      if (g.id === 'colour') {
        var row = el('div', 'toggle-row'), bw = el('button', 'btn', 'B&W');
        bw.id = 'btnBW'; bw.dataset.act = 'bw'; bw.setAttribute('aria-pressed', 'false'); bw.setAttribute('aria-label', 'Black and white');
        row.appendChild(el('span', '', 'Black and white')); row.appendChild(bw); body.appendChild(row);
      }
      HC.ADJ.filter(function (a) { return a.group === g.id; }).forEach(function (a) { body.appendChild(sliderRow(a, function (s, v) { s[a.id] = v; HC.raw.touched(s, a, cur()); })); });
      HC.LATER.filter(function (l) { return l.group === g.id; }).forEach(function (l) { var r = el('div', 'later'); r.appendChild(el('span', '', l.label)); r.appendChild(el('span', 'chip', 'Later')); body.appendChild(r); });
      sec.appendChild(head); sec.appendChild(body); groups.appendChild(sec);
      groupEls[g.id] = { sec: sec, head: head, dot: hdot }; tabEls[g.id] = { tab: tab, dot: dot };
    });
    var ct = el('button', 'tab', 'Crop'); ct.setAttribute('role', 'tab'); ct.dataset.tab = 'crop'; ct.dataset.tip = TIPS.crop; tabs.appendChild(ct); tabEls.crop = { tab: ct };
    $('angleRow').appendChild(sliderRow(ANGLE, setAngle));
    HC.raw.build({ $: $, el: el, cur: cur, commit: commit, sync: sync, render: render }, groupEls, sliders);
    ASPECTS.forEach(function (a) { var b = el('button', 'btn', a.label || a.id); b.dataset.aspect = a.id; b.dataset.tip = a.r ? 'Crop to ' + (a.label || a.id) : a.id === 'original' ? 'Crop in the shape of the photo' : 'Crop to any shape'; $('aspects').appendChild(b); });
    var sw = el('button', 'ibtn'); sw.dataset.act = 'swap'; sw.setAttribute('aria-label', 'Swap upright and landscape'); sw.appendChild(icon('swap')); $('aspects').appendChild(sw);
    EX_SIZES.forEach(function (z) { var b = el('button', '', z.label); b.dataset.exedge = z.edge; b.dataset.tip = 'Size of the copy: ' + z.label; $('exSize').appendChild(b); });
    EX_QUALITIES.forEach(function (z) { var b = el('button', '', z.label); b.dataset.exq = z.q; b.dataset.tip = 'JPEG quality: ' + z.label; $('exQuality').appendChild(b); });
    EX_FOLDERS.forEach(function (f) { var b = el('button'); b.dataset.exfolder = f; b.dataset.tip = 'Export into ' + f; b.appendChild(icon('folder')); b.appendChild(document.createTextNode(f)); $('exFolders').appendChild(b); });
    samples.forEach(function (sample, i) {
      var b = el('button', 'tile'), c = el('canvas'), m = el('span', 'mark'), cap = el('span', 'cap', sample.name);
      b.dataset.open = i; b.dataset.tip = 'Open ' + sample.name; m.appendChild(icon('sliders')); m.dataset.tip = TIP_MARK;
      b.appendChild(c); b.appendChild(m); b.appendChild(cap); $('grid').appendChild(b); tileEls.push({ b: b, c: c, m: m });
    });
    samples.forEach(function (sample, i) {
      var b = el('button', 'thumb'), c = el('canvas'), m = el('span', 'mark');
      b.dataset.index = i; b.setAttribute('aria-label', sample.name); b.dataset.tip = 'Show ' + sample.name; m.appendChild(icon('sliders')); m.dataset.tip = TIP_MARK;
      b.appendChild(c); b.appendChild(m); $('strip').appendChild(b); thumbEls.push({ b: b, c: c, m: m });
    });
    document.querySelectorAll('[data-act]').forEach(function (b) { if (TIPS[b.dataset.act]) { b.dataset.tip = TIPS[b.dataset.act]; } });
    document.querySelectorAll('[data-extarget]').forEach(function (b) { b.dataset.tip = EX_TARGET_TIPS[b.dataset.extarget]; });
    $('toastUndo').dataset.tip = 'Undo this'; $('exName').dataset.tip = 'Name of the exported copy'; $('exNoGps').dataset.tip = 'Leave the place out of the copy';
  }

  function groupChanged(id, s) {
    return HC.ADJ.some(function (a) { return a.group === id && s[a.id] !== HC.def(a, cur()); }) || (id === 'colour' && s.bw) || HC.raw.changed(id, s, cur());
  }

  /* ---- everything the state shows, except the photo ---- */
  function sync() {
    var s = shown(), sample = cur(), app = $('app'), d = geo.oriented(sample, s);
    app.dataset.mode = st.mode; app.dataset.tool = st.tool;
    var grid = st.mode === 'grid', edited = samples.filter(function (x) { return st.saved[x.id]; }).length;
    $('tName').textContent = grid ? FOLDER : sample.name; $('tKind').textContent = grid ? (st.onlyEdited ? edited + ' of ' + samples.length + ' photos' : samples.length + ' photos') : sample.kind; $('tCount').textContent = (st.index + 1) + ' / ' + samples.length;
    $('tEdited').hidden = grid || HC.isNeutral(s, sample);
    $('info').hidden = grid || st.info === 'off'; $('hist').hidden = st.info !== 'histogram'; $('infoText').hidden = st.info !== 'details';
    document.querySelectorAll('[data-act="info"]').forEach(function (b) { b.setAttribute('aria-pressed', String(st.info !== 'off')); });
    if (st.info === 'details') { infoText(s, sample); }
    $('btnOnlyEdited').setAttribute('aria-pressed', String(st.onlyEdited)); $('gridEmpty').hidden = !(st.onlyEdited && !edited);
    tileEls.forEach(function (t, i) {
      var smp = samples[i], has = !!st.saved[smp.id];
      t.b.hidden = st.onlyEdited && !has; t.m.hidden = !has; t.b.setAttribute('aria-label', smp.name + (has ? ', edited' : ''));
      t.b.classList.toggle('is-current', i === st.index); t.b.classList.toggle('is-pick', st.decision[smp.id] === 'pick'); t.b.classList.toggle('is-reject', st.decision[smp.id] === 'reject');
    });
    Object.keys(sliders).forEach(function (id) { paint(sliders[id], s[id]); });
    sliders.vigMid.inp.disabled = sliders.vigFeather.inp.disabled = s.vignette === 0;
    $('btnBW').setAttribute('aria-pressed', String(s.bw));
    HC.GROUPS.forEach(function (g) {
      var ge = groupEls[g.id], te = tabEls[g.id], changed = groupChanged(g.id, s);
      ge.sec.classList.toggle('is-open', !!st.open[g.id]); ge.sec.classList.toggle('is-tab', st.tab === g.id);
      ge.head.setAttribute('aria-expanded', String(!!st.open[g.id])); ge.dot.hidden = !changed; te.dot.hidden = !changed;
      te.tab.setAttribute('aria-selected', String(st.tool === 'adjust' && st.tab === g.id));
    });
    tabEls.crop.tab.setAttribute('aria-selected', String(st.tool === 'crop'));
    $('groups').hidden = st.tool !== 'adjust'; $('cropTools').hidden = st.tool !== 'crop';
    $('panelTitle').textContent = st.tool === 'crop' ? 'Crop' : 'Edit'; $('btnAuto').hidden = st.tool === 'crop';
    HC.raw.syncPanel(sliders, s, sample, st);
    document.querySelectorAll('[data-act="adjust"]').forEach(function (b) { b.setAttribute('aria-pressed', String(st.tool === 'adjust')); });
    document.querySelectorAll('[data-act="crop"]').forEach(function (b) { b.setAttribute('aria-pressed', String(st.tool === 'crop')); });
    /* A control that cannot run stays reachable and its tooltip says why. */
    document.querySelectorAll('[data-act="paste"]').forEach(function (b) { off(b, !st.clip, st.clip ? 'Paste ' + settings(st.clip.count) + ' from ' + st.clip.from + ' (Shift+V)' : TIP_PASTE_OFF); });
    document.querySelectorAll('[data-act="copynext"]').forEach(function (b) { off(b, st.index === samples.length - 1, st.index === samples.length - 1 ? TIP_NEXT_OFF : TIP_NEXT); });
    document.querySelectorAll('[data-aspect]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.aspect === st.aspect)); });
    $('btnUndo').disabled = !st.history.length; $('btnRedo').disabled = !st.future.length;
    $('btnSplit').setAttribute('aria-pressed', String(st.split)); $('btnSplit').disabled = st.tool === 'crop';
    document.querySelector('[data-act="pick"]').setAttribute('aria-pressed', String(st.decision[sample.id] === 'pick'));
    document.querySelector('[data-act="reject"]').setAttribute('aria-pressed', String(st.decision[sample.id] === 'reject'));
    document.querySelector('[data-act="prev"]').disabled = st.index === 0; document.querySelector('[data-act="next"]').disabled = st.index === samples.length - 1;
    thumbEls.forEach(function (t, i) {
      var smp = samples[i];
      t.b.classList.toggle('is-current', i === st.index); t.b.classList.toggle('is-pick', st.decision[smp.id] === 'pick'); t.b.classList.toggle('is-reject', st.decision[smp.id] === 'reject');
      t.m.hidden = !st.saved[smp.id];
    });
    $('view').setAttribute('aria-label', sample.alt + ' (' + Math.round(s.crop.w) + ' × ' + Math.round(s.crop.h) + ' of ' + d[0] + ' × ' + d[1] + ')');
  }

  /* ---- the photo ---- */
  function layout() {
    var s = shown(), d = size(), v = geo.view(s, d[0], d[1], cropTool());
    var box = $('stage').getBoundingClientRect(), pad = cropTool() ? 28 : (WIDE.matches ? 16 : 0);
    var k = Math.min((box.width - 2 * pad) / v.vs[0], (box.height - 2 * pad) / v.vs[1]);
    var cw = Math.max(1, Math.round(v.vs[0] * k)), ch = Math.max(1, Math.round(v.vs[1] * k));
    var frame = $('frame'), canvas = $('view'), dpr = st.gesture ? DRAG_DPR : Math.min(window.devicePixelRatio || 1, MAX_DPR);
    frame.style.width = cw + 'px'; frame.style.height = ch + 'px';
    if (canvas.width !== Math.round(cw * dpr) || canvas.height !== Math.round(ch * dpr)) { canvas.width = Math.round(cw * dpr); canvas.height = Math.round(ch * dpr); }
    st.view = v; st.scale = k;
    var crop = $('crop'), split = $('split'), compare = st.mode === 'edit' && st.split && !cropTool();
    crop.hidden = !cropTool();
    if (cropTool()) {
      crop.style.left = ((v.cc[0] - v.cs[0] / 2) - (v.vc[0] - v.vs[0] / 2)) * k + 'px'; crop.style.top = ((v.cc[1] - v.cs[1] / 2) - (v.vc[1] - v.vs[1] / 2)) * k + 'px';
      crop.style.width = v.cs[0] * k + 'px'; crop.style.height = v.cs[1] * k + 'px';
    }
    split.hidden = !compare; split.style.left = st.splitX * 100 + '%';
    $('tagBefore').hidden = !(compare || st.before); $('tagAfter').hidden = !compare;
  }
  function draw() {
    if (!main || st.mode === 'grid') { return; }
    layout();
    var compare = st.mode === 'edit' && st.split && !cropTool();
    main.draw(cur(), shown(), st.view, { split: st.before ? 2 : (compare ? st.splitX : 0), develop: st.mode === 'edit' });
    if (st.info === 'histogram') { drawHist(); }
  }
  /* The histogram counts the edited photo itself, at a small size, so it moves with every slider. */
  function drawHist() {
    var sample = cur(), s = shown(), d = geo.oriented(sample, s), v = geo.view(s, d[0], d[1], false), ctx = histCanvas.getContext('2d', { willReadFrequently: true });
    thumbCanvas.height = HIST_PX; thumbCanvas.width = Math.max(1, Math.round(HIST_PX * v.vs[0] / v.vs[1]));
    thumbGl.draw(sample, st.before ? HC.neutral(sample) : s, st.before ? geo.view(HC.neutral(sample), sample.w, sample.h, false) : v, { develop: st.mode === 'edit' });
    histCanvas.width = thumbCanvas.width; histCanvas.height = thumbCanvas.height; ctx.drawImage(thumbCanvas, 0, 0);
    st.hist = HC.info.histogram(ctx.getImageData(0, 0, histCanvas.width, histCanvas.height).data);
    HC.info.drawHistogram($('hist'), st.hist);
  }
  function infoText(s, sample) {
    var meta = META[st.index % META.length], box = $('infoText');
    box.textContent = '';
    [(st.index + 1) + ' of ' + samples.length + ' | ' + (HC.isNeutral(s, sample) ? 'Original' : 'Edited'), sample.name, meta.taken,
      (FLAG_WORDS[st.decision[sample.id]] || UNFLAGGED) + ' · ' + '★'.repeat(meta.rating) + '☆'.repeat(MAX_RATING - meta.rating)].forEach(function (line) { box.appendChild(el('span', '', line)); });
  }
  function render() { if (!raf) { raf = window.requestAnimationFrame(function () { raf = 0; draw(); }); } }
  function drawThumb(i) {
    var sample = samples[i], s = stored(sample), d = geo.oriented(sample, s), v = geo.view(s, d[0], d[1], false), t = thumbEls[i];
    /* One render per size from the stored edit: the filmstrip thumbnail and the grid tile always show what the loupe shows. */
    [[t.c, THUMB_PX], [tileEls[i].c, TILE_PX]].forEach(function (p) {
      thumbCanvas.height = p[1]; thumbCanvas.width = Math.round(p[1] * v.vs[0] / v.vs[1]);
      thumbGl.draw(sample, s, v, null);
      p[0].width = thumbCanvas.width; p[0].height = thumbCanvas.height; p[0].getContext('2d').drawImage(thumbCanvas, 0, 0);
    });
  }

  /* ---- saving (mock) ---- */
  function store(i, s) {
    var sample = samples[i];
    if (!s || HC.isNeutral(s, sample)) { delete st.saved[sample.id]; } else { st.saved[sample.id] = clone(s); }
    drawThumb(i);
  }
  function storeWithUndo(i, s, text) {
    var prev = st.saved[samples[i].id] ? clone(st.saved[samples[i].id]) : null;
    store(i, s);
    toast(text, function () { store(i, prev); sync(); render(); });
  }
  function enter() { st.mode = 'edit'; st.tool = 'adjust'; st.work = clone(stored(cur())); st.history = []; st.future = []; st.split = false; st.aspect = 'free'; HC.raw.enter(cur()); }
  function leave(save) {
    var sample = cur(), work = st.work;
    HC.raw.leave(sample);
    st.mode = 'loupe'; st.work = null; st.gesture = null; st.before = false;
    if (save && !same(work, stored(sample))) { storeWithUndo(st.index, work, 'Edit saved to ' + sample.name + '.xmp'); }
  }
  function go(delta) {
    var n = st.index + delta;
    if (n < 0 || n >= samples.length) { return; }
    if (st.mode === 'edit') { if (!same(st.work, stored(cur()))) { store(st.index, st.work); } st.index = n; st.work = clone(stored(cur())); st.history = []; st.future = []; st.aspect = 'free'; HC.raw.enter(cur()); } else { st.index = n; }
    thumbEls[n].b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function settings(n) { return n + (n === 1 ? ' setting' : ' settings'); }
  function off(b, is, tip) { b.setAttribute('aria-disabled', String(is)); b.dataset.tip = tip; }
  function paste() {
    var sample = cur(), s, text;
    if (!st.clip) { return; }
    text = 'Pasted ' + settings(st.clip.count) + ' on ' + sample.name;
    if (st.mode === 'edit') { commit('Paste settings', function (w) { HC.raw.paste(C, w, sample, st.clip); }); toast(text, ACTS.undo); return; }
    s = HC.raw.paste(C, clone(stored(sample)), sample, st.clip);
    storeWithUndo(st.index, s, text);
  }

  /* ---- copy settings: what is checked travels ---- */
  function cpBox(state) { var b = el('span', 'cp-box'); b.dataset.state = state; b.appendChild(icon('check')); return b; }
  function cpCheck(state, key, id) {
    var b = el('button', 'cp-check');
    b.setAttribute('role', 'checkbox'); b.setAttribute('aria-checked', state === 'all' ? 'true' : state === 'some' ? 'mixed' : 'false');
    b.dataset[key] = id; b.appendChild(cpBox(state));
    return b;
  }
  function cpValue(it, s) {
    var adj = HC.raw.adjFor(it.id, cur());
    if (adj) { return format(adj, s[adj.id]); }
    if (it.id === 'profile') { return HC.raw.profile(s.profile).label; }
    if (it.id === 'angle') { return format(ANGLE, s.angle); }
    if (it.id === 'turns') { return s.turns * 90 + '°'; }
    if (it.id === 'cropFrame') { return C.modified(it, s, cur()) ? Math.round(s.crop.w) + ' × ' + Math.round(s.crop.h) : 'Whole photo'; }
    return s[it.id] ? 'On' : 'Off';
  }
  function cpGroupRow(g) {
    var row = el('div', 'cp-row'), n = C.count(cp.draft, g), box = cpCheck(C.state(cp.draft, g), 'cpgroup', g.id), open;
    row.appendChild(box);
    if (g.items.length === 1) { box.classList.add('wide'); box.appendChild(el('span', 'cp-label', g.label)); box.dataset.tip = 'Copy ' + g.label + ': on or off'; return row; }
    box.setAttribute('aria-label', g.label + ', ' + n + ' of ' + g.items.length + ' checked'); box.dataset.tip = 'Check or clear all of ' + g.label;
    open = el('button', 'cp-open'); open.dataset.cpopen = g.id; open.dataset.tip = 'Choose the ' + g.label + ' settings one by one';
    open.appendChild(el('span', 'cp-label', g.label)); open.appendChild(el('span', 'cp-count', n + '/' + g.items.length)); open.appendChild(icon('chev'));
    row.appendChild(open);
    return row;
  }
  function cpItemRow(it) {
    var row = el('div', 'cp-row'), src = shown(), box = cpCheck(cp.draft[it.id] ? 'all' : 'none', 'cpitem', it.id), value = el('span', 'cp-value', cpValue(it, src));
    box.classList.add('wide'); box.dataset.tip = 'Copy ' + it.label + ': on or off';
    value.classList.toggle('is-set', C.modified(it, src, cur()));
    box.appendChild(el('span', 'cp-label', it.label)); box.appendChild(value); row.appendChild(box);
    return row;
  }
  function cpSync(focus) {
    var g = cp.group && C.group(cp.group), n = C.total(cp.draft), list = $('cpList'), again;
    $('cpTitle').textContent = g ? g.label : 'Copy settings';
    $('cpClose').hidden = !!g; $('cpBack').hidden = !g; $('cpSelectRow').hidden = !!g;
    $('cpLead').textContent = g ? C.count(cp.draft, g) + ' of ' + g.items.length + ' checked' : 'From ' + cur().name + '. Paste and Copy to next apply only what is checked.';
    $('cpSelect').value = C.presetOf(cp.draft, shown(), cur());
    off($('cpGo'), !n, n ? 'Copy ' + settings(n) + ' (Enter)' : 'Check at least one setting to copy');
    list.textContent = '';
    (g ? g.items.map(cpItemRow) : C.GROUPS.filter(HC.raw.copyGroup(cur())).map(cpGroupRow)).forEach(function (row) { list.appendChild(row); });
    again = focus && $('dlgCopy').querySelector(focus);
    if (again) { again.focus({ preventScroll: true }); }
  }
  function cpOpen() { cp.draft = clone(cp.sel); cp.group = null; cpSync(); $('dlgCopy').showModal(); }
  function cpGo() {
    if (!C.total(cp.draft)) { return; }
    cp.sel = clone(cp.draft); st.clip = C.take(shown(), cur(), cp.sel);
    $('dlgCopy').close(); toast('Copied ' + settings(st.clip.count) + ' from ' + st.clip.from);
  }

  /* ---- what the sidecar would hold ---- */
  function savedText() {
    var s = shown(), sample = cur(), d = geo.oriented(sample, s), c = geo.crs(s, d[0], d[1]), lines = [];
    HC.ADJ.forEach(function (a) {
      if (s[a.id] === HC.def(a, cur()) || (a.sub && s[a.sub] === 0)) { return; }
      lines.push('crs:' + a.crs + '="' + (a.digits ? (s[a.id] > 0 ? '+' : '') + s[a.id].toFixed(a.digits) : (s[a.id] > 0 && a.min < 0 ? '+' : '') + s[a.id]) + '"');
    });
    if (s.bw) { lines.push('crs:ConvertToGrayscale="True"'); }
    HC.raw.savedLines(lines, s, sample);
    if (c.has) {
      lines.push('crs:HasCrop="True"');
      ['Top', 'Left', 'Bottom', 'Right'].forEach(function (n) { lines.push('crs:Crop' + n + '="' + c[n.toLowerCase()].toFixed(6) + '"'); });
      lines.push('crs:CropAngle="' + c.angle.toFixed(2) + '"');
    }
    if (lines.length) { lines.unshift('crs:HasSettings="True"'); }
    if (s.turns || s.flip) { lines.push('tiff:Orientation="' + ORIENTATION[s.flip ? 1 : 0][s.turns] + '"'); }
    return sample.name + '.xmp\n\n' + (lines.length ? lines.join('\n') : 'No edit: no crs: field is written.') + '\n\nEvery other field of the sidecar (rating, label, tags, fields of other tools) stays as it is.';
  }

  /* ---- export: a new JPEG with the edit applied; a taken name gets a counter, nothing is ever replaced ---- */
  function exTaken(folder) {
    if (!ex.files[folder]) { ex.files[folder] = folder === EX_FOLDERS[0] ? samples.map(function (s) { return s.name + EX_EXT; }) : []; }
    return ex.files[folder];
  }
  function exFree(stem, taken) {
    var n = 1, name = stem + EX_EXT;
    while (taken.indexOf(name) >= 0) { n += 1; name = stem + '-' + n + EX_EXT; }
    return name;
  }
  function exNameError(stem) { return !stem ? 'Give the copy a name.' : EX_BAD_NAME.test(stem) ? 'A file name cannot contain / \\ : * ? " < > |' : ''; }
  function exFinal() { var stem = ex.name.trim(); return ex.target === 'folder' ? exFree(stem, exTaken(ex.folder)) : stem + EX_EXT; }
  function exKb(bytes) { return bytes < 1048576 ? Math.round(bytes / 1024) + ' KB' : (bytes / 1048576).toFixed(1) + ' MB'; }
  function exRender() {
    var sample = cur(), s = shown(), d = geo.oriented(sample, s), v = geo.view(s, d[0], d[1], false);
    var k = ex.edge ? Math.min(1, ex.edge / Math.max(v.vs[0], v.vs[1])) : 1, out = document.createElement('canvas'), run = ++ex.run;
    thumbCanvas.width = Math.max(1, Math.round(v.vs[0] * k)); thumbCanvas.height = Math.max(1, Math.round(v.vs[1] * k));
    thumbGl.draw(sample, s, v, null);
    out.width = thumbCanvas.width; out.height = thumbCanvas.height; out.getContext('2d').drawImage(thumbCanvas, 0, 0);
    ex.dims = [out.width, out.height]; ex.blob = null; $('dlgExport').removeAttribute('data-ready');
    out.toBlob(function (blob) { if (run === ex.run) { ex.blob = blob; exSync(); $('dlgExport').dataset.ready = '1'; } }, EX_MIME, ex.q / 100);
  }
  function exSync() {
    var sample = cur(), stem = ex.name.trim(), err = exNameError(stem), folder = ex.target === 'folder', name = err ? '' : exFinal(), hint = '', full = geo.view(shown(), size()[0], size()[1], false).vs;
    $('exLead').textContent = 'A new JPEG of ' + sample.name + ' with the edit applied. The original and its sidecar stay as they are.';
    document.querySelectorAll('[data-extarget]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.extarget === ex.target)); });
    $('exFolderRow').hidden = !folder; $('exFolders').hidden = !folder || !ex.picking; $('exChoose').setAttribute('aria-expanded', String(ex.picking));
    $('exFolder').textContent = ex.folder;
    document.querySelectorAll('[data-exfolder]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.dataset.exfolder === ex.folder)); });
    document.querySelectorAll('[data-exedge]').forEach(function (b) { var e = Number(b.dataset.exedge); b.setAttribute('aria-pressed', String(e === ex.edge)); b.disabled = e > 0 && e >= Math.max(full[0], full[1]); });
    document.querySelectorAll('[data-exq]').forEach(function (b) { b.setAttribute('aria-pressed', String(Number(b.dataset.exq) === ex.q)); });
    if (err) { hint = err; } else if (folder && name !== stem + EX_EXT) { hint = stem + EX_EXT + ' is already there. The copy is saved as ' + name + '.'; }
    $('exHint').textContent = hint; $('exHint').classList.toggle('is-bad', !!err); $('exName').parentNode.classList.toggle('is-bad', !!err);
    $('exSummary').textContent = 'JPEG · ' + ex.dims[0] + ' × ' + ex.dims[1] + ' px · ' + (ex.blob ? exKb(ex.blob.size) : 'measuring…') + (ex.noGps ? ' · no location' : '');
    $('exGoText').textContent = folder ? 'Export' : 'Download'; $('exGo').disabled = !!err || !ex.blob;
  }
  function exOpen() {
    HC.raw.exOpen(cur());
    $('menu').hidden = true; ex.picking = false; $('exNoGps').checked = ex.noGps;
    if (st.mode === 'edit' && !same(st.work, stored(cur()))) { store(st.index, st.work); }
    ex.name = cur().name + (st.saved[cur().id] ? EX_SUFFIX : EX_SUFFIX_PLAIN); $('exName').value = ex.name;
    exRender(); exSync(); $('dlgExport').showModal();
  }
  function exGo() {
    var name = exFinal(), folder = ex.folder, list, url, a;
    if ($('exGo').disabled) { return; }
    $('dlgExport').close();
    if (ex.target === 'folder') {
      list = exTaken(folder); list.push(name);
      toast('Exported to ' + folder + '/' + name, function () { list.splice(list.indexOf(name), 1); toast('The copy ' + name + ' is in the trash bin'); });
      return;
    }
    url = URL.createObjectURL(ex.blob); a = el('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
    toast('Download started: ' + name);
  }

  /* ---- commands ---- */
  var ACTS = {
    back: function () { st.mode = 'grid'; },
    fedited: function () { st.onlyEdited = !st.onlyEdited; },
    edit: enter,
    done: function () { leave(true); },
    cancel: function () { leave(false); },
    prev: function () { go(-1); },
    next: function () { go(1); },
    undo: function () { step(st.history, st.future, 'Undone'); },
    redo: function () { step(st.future, st.history, 'Redone'); },
    adjust: function () { st.tool = 'adjust'; },
    crop: function () { st.tool = 'crop'; },
    split: function () { st.split = !st.split; },
    more: function () { $('menu').hidden = !$('menu').hidden; },
    pick: function () { decide('pick'); },
    reject: function () { decide('reject'); },
    bw: function () { commit('Black and white', function (s) { s.bw = !s.bw; }); },
    auto: function () { commit('Auto', function (s) { Object.assign(s, HC.raw.auto(cur(), HC.auto(cur().an.stats))); }); toast('Auto set the Light and Colour sliders', ACTS.undo); },
    info: function () { var all = HC.info.STATES; st.info = all[(all.indexOf(st.info) + 1) % all.length]; },
    copy: cpOpen,
    cpgo: cpGo,
    cpclose: function () { $('dlgCopy').close(); },
    cpback: function () { var id = cp.group; cp.group = null; cpSync('[data-cpopen="' + id + '"]'); },
    paste: paste,
    /* Copy to next asks nothing: it uses what was checked last. */
    copynext: function () { if (st.index === samples.length - 1) { return; } st.clip = C.take(shown(), cur(), cp.sel); go(1); sync(); paste(); },
    reset: function () {
      st.aspect = 'free';
      if (st.mode === 'edit') { commit('Reset edit', function (s) { Object.assign(s, HC.neutral(cur())); }); } else if (st.saved[cur().id]) { storeWithUndo(st.index, null, 'Edit reset on ' + cur().name); }
    },
    export: exOpen,
    exgo: exGo,
    exclose: function () { $('dlgExport').close(); },
    exchoose: function () { ex.picking = !ex.picking; exSync(); },
    saved: function () { $('savedText').textContent = savedText(); $('dlgSaved').showModal(); },
    rotl: function () { commit('Rotate', function (s) { geo.turn(s, -1); }); },
    rotr: function () { commit('Rotate', function (s) { geo.turn(s, 1); }); },
    flip: function () { commit('Flip', function (s) { geo.flip(s); }); },
    resetcrop: function () { st.aspect = 'free'; commit('Reset crop', function (s) { var n = HC.neutral(cur()); s.turns = n.turns; s.flip = n.flip; s.angle = n.angle; s.crop = n.crop; }); },
    swap: function () { st.swap = !st.swap; applyAspect(); }
  };
  function act(name) {
    if (!ACTS[name]) { return; }
    if (name !== 'more') { $('menu').hidden = true; }
    ACTS[name](); sync(); render();
  }
  function decide(kind) { var id = cur().id; if (st.decision[id] === kind) { delete st.decision[id]; } else { st.decision[id] = kind; } }
  function ratio() {
    var d = size(), a = ASPECTS.filter(function (x) { return x.id === st.aspect; })[0], r = st.aspect === 'original' ? d[0] / d[1] : (a && a.r) || 0;
    return r && st.swap ? 1 / r : r;
  }
  function applyAspect() {
    var r = ratio(), d = size();
    if (r) { commit('Crop', function (s) { s.crop = geo.maxRect(r, s.angle, d[0], d[1]); }); }
  }

  /* ---- toast ---- */
  function toast(text, undo) {
    window.clearTimeout(toastTimer); toastUndo = undo || null;
    $('toastText').textContent = text; $('toastUndo').hidden = !undo; $('toast').hidden = false;
    toastTimer = window.setTimeout(function () { $('toast').hidden = true; }, TOAST_MS);
  }

  /* ---- crop frame ---- */
  function rectOf(c, angle) { var p = geo.toView(c.cx, c.cy, angle); return [p[0] - c.w / 2, p[1] - c.h / 2, p[0] + c.w / 2, p[1] + c.h / 2]; }
  function cropOf(r, angle) { var q = geo.toImage((r[0] + r[2]) / 2, (r[1] + r[3]) / 2, angle); return { cx: q[0], cy: q[1], w: r[2] - r[0], h: r[3] - r[1] }; }
  function cropDown(e) {
    if (!cropTool()) { return; }
    e.preventDefault(); $('crop').setPointerCapture(e.pointerId); begin('Crop');
    drag = { h: e.target.dataset.h || 'move', x: e.clientX, y: e.clientY, r: rectOf(st.work.crop, st.work.angle) };
  }
  function cropMove(e) {
    if (!drag) { return; }
    var s = st.work, d = size(), W = d[0], H = d[1], dx = (e.clientX - drag.x) / st.scale, dy = (e.clientY - drag.y) / st.scale, r = drag.r.slice(), h = drag.h, a = ratio(), w, hh, mid;
    if (h === 'move') {
      s.crop = geo.fit(cropOf([r[0] + dx, r[1] + dy, r[2] + dx, r[3] + dy], s.angle), s.angle, W, H); render(); return;
    }
    if (h.indexOf('w') >= 0) { r[0] = Math.min(r[0] + dx, r[2] - MIN_CROP); }
    if (h.indexOf('e') >= 0) { r[2] = Math.max(r[2] + dx, r[0] + MIN_CROP); }
    if (h.indexOf('n') >= 0) { r[1] = Math.min(r[1] + dy, r[3] - MIN_CROP); }
    if (h.indexOf('s') >= 0) { r[3] = Math.max(r[3] + dy, r[1] + MIN_CROP); }
    if (a) {
      w = r[2] - r[0]; hh = r[3] - r[1];
      if (h.length === 2) { hh = w / a; if (h.charAt(0) === 'n') { r[1] = r[3] - hh; } else { r[3] = r[1] + hh; } }
      else if (h === 'e' || h === 'w') { hh = w / a; mid = (drag.r[1] + drag.r[3]) / 2; r[1] = mid - hh / 2; r[3] = mid + hh / 2; }
      else { w = hh * a; mid = (drag.r[0] + drag.r[2]) / 2; r[0] = mid - w / 2; r[2] = mid + w / 2; }
    }
    /* The frame may never leave the photo: go as far towards the pointer as stays on it. */
    var from = rectOf(s.crop, s.angle), lo = 0, hi = 1, i, m;
    function at(t) { return cropOf(from.map(function (f, j) { return f + (r[j] - f) * t; }), s.angle); }
    if (geo.valid(at(1), s.angle, W, H)) { lo = 1; } else { for (i = 0; i < 14; i++) { m = (lo + hi) / 2; if (geo.valid(at(m), s.angle, W, H)) { lo = m; } else { hi = m; } } }
    s.crop = at(lo); render();
  }
  function cropUp() { if (drag) { drag = null; end(); } }

  /* ---- wiring ---- */
  function wire() {
    document.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || b.disabled || b.getAttribute('aria-disabled') === 'true') { if (!e.target.closest('#menu')) { $('menu').hidden = true; } return; }
      if (b.dataset.act) { act(b.dataset.act); }
      else if (b.dataset.tab) { st.tool = b.dataset.tab === 'crop' ? 'crop' : 'adjust'; if (b.dataset.tab !== 'crop') { st.tab = b.dataset.tab; } sync(); render(); }
      else if (b.dataset.group) { st.open[b.dataset.group] = !st.open[b.dataset.group]; sync(); }
      else if (b.dataset.aspect) { st.aspect = b.dataset.aspect; sync(); applyAspect(); }
      else if (b.dataset.open) { st.index = Number(b.dataset.open); st.mode = 'loupe'; sync(); render(); }
      else if (b.dataset.index) { go(Number(b.dataset.index) - st.index); sync(); render(); }
      else if (b.dataset.extarget) { ex.target = b.dataset.extarget; ex.picking = false; exSync(); }
      else if (b.dataset.exfolder) { ex.folder = b.dataset.exfolder; ex.picking = false; exSync(); }
      else if (b.dataset.exedge) { ex.edge = Number(b.dataset.exedge); exRender(); exSync(); }
      else if (b.dataset.exq) { ex.q = Number(b.dataset.exq); exRender(); exSync(); }
      else if (b.dataset.cpgroup) { C.toggleGroup(cp.draft, C.group(b.dataset.cpgroup)); cpSync('[data-cpgroup="' + b.dataset.cpgroup + '"]'); }
      else if (b.dataset.cpitem) { cp.draft[b.dataset.cpitem] = !cp.draft[b.dataset.cpitem]; cpSync('[data-cpitem="' + b.dataset.cpitem + '"]'); }
      else if (b.dataset.cpopen) { cp.group = b.dataset.cpopen; cpSync('#cpBack'); }
      else if (b.id === 'toastUndo' && toastUndo) { $('toast').hidden = true; toastUndo(); sync(); render(); }
    });
    $('exName').addEventListener('input', function () { ex.name = $('exName').value; exSync(); });
    $('exName').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); exGo(); } });
    $('cpSelect').addEventListener('change', function () { cp.draft = C.preset($('cpSelect').value, shown(), cur()); cpSync(); });
    $('dlgCopy').addEventListener('keydown', function (e) { /* Space checks a row; Enter always means copy, as on the round button. */
      if (e.key === 'Enter' && !e.target.closest('button:not([role="checkbox"]), select')) { e.preventDefault(); act('cpgo'); } });
    $('exNoGps').addEventListener('change', function () { ex.noGps = $('exNoGps').checked; exSync(); });
    var crop = $('crop'), split = $('split'), splitDrag = false;
    crop.addEventListener('pointerdown', cropDown); crop.addEventListener('pointermove', cropMove); crop.addEventListener('pointerup', cropUp); crop.addEventListener('pointercancel', cropUp);
    split.addEventListener('pointerdown', function (e) { e.preventDefault(); split.setPointerCapture(e.pointerId); splitDrag = true; });
    split.addEventListener('pointermove', function (e) { if (!splitDrag) { return; } var b = $('frame').getBoundingClientRect(); st.splitX = clamp((e.clientX - b.left) / b.width, 0.04, 0.96); render(); });
    split.addEventListener('pointerup', function () { splitDrag = false; }); split.addEventListener('pointercancel', function () { splitDrag = false; });
    function before(on) { if (st.mode === 'edit' && !cropTool() && st.before !== on) { st.before = on; render(); } }
    $('view').addEventListener('pointerdown', function () { before(true); });
    $('btnBefore').addEventListener('pointerdown', function () { before(true); });
    ['pointerup', 'pointercancel'].forEach(function (n) { window.addEventListener(n, function () { before(false); }); });
    document.addEventListener('keydown', function (e) {
      var typing = e.target.tagName === 'INPUT', edit = st.mode === 'edit', k = e.key.toLowerCase();
      if ($('dlgSaved').open || $('dlgExport').open || $('dlgCopy').open) { return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (edit) { act(e.shiftKey ? 'redo' : 'undo'); } return; }
      if (e.ctrlKey || e.metaKey || e.altKey || st.mode === 'grid') { return; }
      if (e.shiftKey && k === 'e') { act(edit ? 'done' : 'edit'); }
      else if (e.shiftKey && k === 's') { act('export'); }
      else if (e.shiftKey && k === 'c') { act('copy'); }
      else if (!typing && e.shiftKey && k === 'i') { act('info'); }
      else if (e.shiftKey && k === 'v') { act('paste'); }
      else if (edit && (k === 'enter' || k === 'escape')) { act('done'); }
      else if (edit && k === 'a' && !e.shiftKey) { act('auto'); }
      else if (edit && k === 'y') { before(true); }
      else if (!typing && k === 'arrowleft') { act('prev'); }
      else if (!typing && k === 'arrowright') { act('next'); }
    });
    /* A short tap with two fingers on the photo steps the info overlay; a drag or a hold is not a tap. */
    var tap = { at: {}, down: 0, most: 0, start: 0, spoilt: false };
    $('stage').addEventListener('pointerdown', function (e) {
      if (e.pointerType !== 'touch') { return; }
      if (!tap.down) { tap.start = e.timeStamp; tap.most = 0; tap.spoilt = cropTool(); }
      tap.at[e.pointerId] = [e.clientX, e.clientY]; tap.down++; tap.most = Math.max(tap.most, tap.down);
      if (tap.down === TAP_FINGERS) { before(false); }
    });
    window.addEventListener('pointermove', function (e) {
      var p = tap.at[e.pointerId];
      if (p && Math.hypot(e.clientX - p[0], e.clientY - p[1]) > TAP_MOVE_PX) { tap.spoilt = true; }
    });
    ['pointerup', 'pointercancel'].forEach(function (n) {
      window.addEventListener(n, function (e) {
        if (!tap.at[e.pointerId]) { return; }
        delete tap.at[e.pointerId]; tap.down--;
        if (n === 'pointercancel') { tap.spoilt = true; }
        if (!tap.down && tap.most === TAP_FINGERS && !tap.spoilt && e.timeStamp - tap.start < TAP_MS) { act('info'); }
      });
    });
    document.addEventListener('keyup', function (e) { if (e.key.toLowerCase() === 'y') { before(false); } });
    new ResizeObserver(render).observe($('stage'));
    WIDE.addEventListener('change', function () { sync(); render(); });
  }

  function load(sample) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () { sample.img = img; sample.w = img.naturalWidth; sample.h = img.naturalHeight; sample.an = HC.analyse(img); resolve(); };
      img.onerror = function () { reject(new Error('Sample ' + sample.id + ' did not load')); };
      img.src = sample.src;
    });
  }

  Promise.all(samples.map(load).concat(samples.map(HC.raw.load))).then(function () {
    HC.raw.prepare(samples);
    main = HC.createRenderer($('view')); thumbGl = HC.createRenderer(thumbCanvas);
    if (!main || !thumbGl) { $('fail').hidden = false; $('frame').hidden = true; return; }
    build(); wire(); sync(); draw();
    samples.forEach(function (s, i) { drawThumb(i); });
    /* A seam for the render checks: state, commands, a synchronous draw and the time of one frame. */
    window.__mock = {
      st: st, ex: ex, cp: cp, act: act, draw: draw, shown: shown, savedText: savedText,
      set: function (id, v) { begin(id); if (id === 'angle') { setAngle(st.work, v); } else { st.work[id] = v; } end(); draw(); },
      pixel: function (x, y) { draw(); return main.pixel(x, y); },
      frameMs: function (n) { var t = performance.now(), i; for (i = 0; i < n; i++) { st.work.exposure = (i % 21 - 10) / 10; draw(); main.pixel(0, 0); } st.work.exposure = 0; draw(); return (performance.now() - t) / n; },
      drawMs: function (n) { var t = performance.now(), i; for (i = 0; i < n; i++) { st.work.exposure = (i % 21 - 10) / 10; draw(); main.finish(); } st.work.exposure = 0; draw(); return (performance.now() - t) / n; },
      glError: function () { return main.error(); }
    };
    document.documentElement.dataset.ready = '1';
  }).catch(function (err) { $('fail').textContent = String(err.message || err); $('fail').hidden = false; });
}());
