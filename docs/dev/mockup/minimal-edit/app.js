/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The mockup's interaction: the loupe, the edit mode with its panel built from the registry, crop, compare, undo, copy and paste. Mock state only; nothing is stored. */
(function () {
  'use strict';
  var HC = window.HC, geo = HC.geo, samples = HC.SAMPLES;
  var SVG_NS = 'http://www.w3.org/2000/svg';
  var WIDE = window.matchMedia('(min-width: 900px)');
  var MIN_CROP = 48, TOAST_MS = 6000, THUMB_PX = 112, MAX_DPR = 2, DRAG_DPR = 1;
  var ASPECTS = [{ id: 'free', label: 'Free' }, { id: 'original', label: 'Original' }, { id: '1:1', r: 1 }, { id: '4:3', r: 4 / 3 }, { id: '3:2', r: 3 / 2 }, { id: '16:9', r: 16 / 9 }];
  var ANGLE = { id: 'angle', label: 'Straighten', min: -45, max: 45, step: 0.1, def: 0, digits: 1, unit: '°' };
  var ORIENTATION = [[1, 6, 3, 8], [2, 5, 4, 7]];

  var st = { index: 0, mode: 'loupe', tool: 'adjust', tab: 'light', open: { light: true, colour: true }, saved: {}, decision: {}, work: null, history: [], future: [], gesture: null, crop0: null, clip: null, before: false, split: false, splitX: 0.5, aspect: 'free', swap: false, view: null, scale: 1 };
  var main, thumbGl, thumbCanvas = document.createElement('canvas'), sliders = {}, groupEls = {}, tabEls = {}, thumbEls = [], raf = 0, toastTimer = 0, toastUndo = null, drag = null;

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
    var a = rec.a, f = (v - a.min) / (a.max - a.min), f0 = (a.def - a.min) / (a.max - a.min);
    rec.inp.value = v; rec.out.textContent = format(a, v);
    rec.inp.style.setProperty('--a', 'calc(var(--thumb) / 2 + (100% - var(--thumb)) * ' + Math.min(f, f0) + ')');
    rec.inp.style.setProperty('--b', 'calc(var(--thumb) / 2 + (100% - var(--thumb)) * ' + Math.max(f, f0) + ')');
    rec.row.classList.toggle('is-set', v !== a.def);
  }
  function sliderRow(a, apply) {
    var row = el('div', 'sl' + (a.sub ? ' sub' : '')), label = el('label', '', a.label), out = el('output'), inp = el('input');
    if (a.track) { row.dataset.track = a.track; }
    inp.type = 'range'; inp.id = 'sl-' + a.id; inp.min = a.min; inp.max = a.max; inp.step = a.step; label.htmlFor = inp.id;
    inp.addEventListener('input', function () { begin(a.label); apply(st.work, Number(inp.value)); paint(sliders[a.id], Number(inp.value)); render(); });
    inp.addEventListener('change', end);
    row.addEventListener('dblclick', function () { commit(a.label, function (s) { st.crop0 = clone(s.crop); apply(s, a.def); }); });
    row.title = 'Double-click to reset';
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
      var tab = el('button', 'tab', g.label), dot = el('span', 'dot'); tab.setAttribute('role', 'tab'); tab.dataset.tab = g.id; tab.appendChild(dot); tabs.appendChild(tab);
      var sec = el('section', 'group'), head = el('button', 'group-head', g.label), hdot = el('span', 'dot'), body = el('div', 'group-body');
      head.dataset.group = g.id; head.appendChild(hdot); head.appendChild(icon('chev'));
      if (g.id === 'colour') {
        var row = el('div', 'toggle-row'), bw = el('button', 'btn', 'B&W');
        bw.id = 'btnBW'; bw.dataset.act = 'bw'; bw.setAttribute('aria-pressed', 'false');
        row.appendChild(el('span', '', 'Black and white')); row.appendChild(bw); body.appendChild(row);
      }
      HC.ADJ.filter(function (a) { return a.group === g.id; }).forEach(function (a) { body.appendChild(sliderRow(a, function (s, v) { s[a.id] = v; })); });
      HC.LATER.filter(function (l) { return l.group === g.id; }).forEach(function (l) { var r = el('div', 'later'); r.appendChild(el('span', '', l.label)); r.appendChild(el('span', 'chip', 'Later')); body.appendChild(r); });
      sec.appendChild(head); sec.appendChild(body); groups.appendChild(sec);
      groupEls[g.id] = { sec: sec, head: head, dot: hdot }; tabEls[g.id] = { tab: tab, dot: dot };
    });
    var ct = el('button', 'tab', 'Crop'); ct.setAttribute('role', 'tab'); ct.dataset.tab = 'crop'; tabs.appendChild(ct); tabEls.crop = { tab: ct };
    $('angleRow').appendChild(sliderRow(ANGLE, setAngle));
    ASPECTS.forEach(function (a) { var b = el('button', 'btn', a.label || a.id); b.dataset.aspect = a.id; $('aspects').appendChild(b); });
    var sw = el('button', 'ibtn'); sw.dataset.act = 'swap'; sw.setAttribute('aria-label', 'Swap upright and landscape'); sw.title = 'Swap upright and landscape'; sw.appendChild(icon('swap')); $('aspects').appendChild(sw);
    samples.forEach(function (sample, i) {
      var b = el('button', 'thumb'), c = el('canvas'), m = el('span', 'mark');
      b.dataset.index = i; b.setAttribute('aria-label', sample.name); m.appendChild(icon('sliders')); m.title = 'Edited';
      b.appendChild(c); b.appendChild(m); $('strip').appendChild(b); thumbEls.push({ b: b, c: c, m: m });
    });
  }

  function groupChanged(id, s) {
    return HC.ADJ.some(function (a) { return a.group === id && s[a.id] !== a.def; }) || (id === 'colour' && s.bw);
  }

  /* ---- everything the state shows, except the photo ---- */
  function sync() {
    var s = shown(), sample = cur(), app = $('app'), d = geo.oriented(sample, s);
    app.dataset.mode = st.mode; app.dataset.tool = st.tool;
    $('tName').textContent = sample.name; $('tKind').textContent = sample.kind; $('tCount').textContent = (st.index + 1) + ' / ' + samples.length;
    $('tEdited').hidden = HC.isNeutral(s, sample);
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
    $('note').hidden = sample.kind.indexOf('RAW') < 0 || st.tool === 'crop';
    document.querySelectorAll('[data-act="adjust"]').forEach(function (b) { b.setAttribute('aria-pressed', String(st.tool === 'adjust')); });
    document.querySelectorAll('[data-act="crop"]').forEach(function (b) { b.setAttribute('aria-pressed', String(st.tool === 'crop')); });
    document.querySelectorAll('[data-act="paste"]').forEach(function (b) { b.disabled = !st.clip; });
    document.querySelectorAll('[data-act="copynext"]').forEach(function (b) { b.disabled = st.index === samples.length - 1; });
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
    if (!main) { return; }
    layout();
    var compare = st.mode === 'edit' && st.split && !cropTool();
    main.draw(cur(), shown(), st.view, { split: st.before ? 2 : (compare ? st.splitX : 0) });
  }
  function render() { if (!raf) { raf = window.requestAnimationFrame(function () { raf = 0; draw(); }); } }
  function drawThumb(i) {
    var sample = samples[i], s = stored(sample), d = geo.oriented(sample, s), v = geo.view(s, d[0], d[1], false), t = thumbEls[i];
    thumbCanvas.height = THUMB_PX; thumbCanvas.width = Math.round(THUMB_PX * v.vs[0] / v.vs[1]);
    thumbGl.draw(sample, s, v, null);
    t.c.width = thumbCanvas.width; t.c.height = thumbCanvas.height; t.c.getContext('2d').drawImage(thumbCanvas, 0, 0);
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
  function enter() { st.mode = 'edit'; st.tool = 'adjust'; st.work = clone(stored(cur())); st.history = []; st.future = []; st.split = false; st.aspect = 'free'; }
  function leave(save) {
    var sample = cur(), work = st.work;
    st.mode = 'loupe'; st.work = null; st.gesture = null; st.before = false;
    if (save && !same(work, stored(sample))) { storeWithUndo(st.index, work, 'Edit saved to ' + sample.name + '.xmp'); }
  }
  function go(delta) {
    var n = st.index + delta;
    if (n < 0 || n >= samples.length) { return; }
    if (st.mode === 'edit') { if (!same(st.work, stored(cur()))) { store(st.index, st.work); } st.index = n; st.work = clone(stored(cur())); st.history = []; st.future = []; st.aspect = 'free'; } else { st.index = n; }
    thumbEls[n].b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }
  function paste() {
    var sample = cur(), s;
    if (!st.clip) { return; }
    if (st.mode === 'edit') { commit('Paste edit', function (w) { Object.assign(w, st.clip); }); return; }
    s = clone(stored(sample)); Object.assign(s, st.clip);
    storeWithUndo(st.index, s, 'Edit pasted on ' + sample.name);
  }

  /* ---- what the sidecar would hold ---- */
  function savedText() {
    var s = shown(), sample = cur(), d = geo.oriented(sample, s), c = geo.crs(s, d[0], d[1]), lines = [];
    HC.ADJ.forEach(function (a) {
      if (s[a.id] === a.def || (a.sub && s[a.sub] === 0)) { return; }
      lines.push('crs:' + a.crs + '="' + (a.digits ? (s[a.id] > 0 ? '+' : '') + s[a.id].toFixed(a.digits) : (s[a.id] > 0 && a.min < 0 ? '+' : '') + s[a.id]) + '"');
    });
    if (s.bw) { lines.push('crs:ConvertToGrayscale="True"'); }
    if (c.has) {
      lines.push('crs:HasCrop="True"');
      ['Top', 'Left', 'Bottom', 'Right'].forEach(function (n) { lines.push('crs:Crop' + n + '="' + c[n.toLowerCase()].toFixed(6) + '"'); });
      lines.push('crs:CropAngle="' + c.angle.toFixed(2) + '"');
    }
    if (lines.length) { lines.unshift('crs:HasSettings="True"'); }
    if (s.turns || s.flip) { lines.push('tiff:Orientation="' + ORIENTATION[s.flip ? 1 : 0][s.turns] + '"'); }
    return sample.name + '.xmp\n\n' + (lines.length ? lines.join('\n') : 'No edit: no crs: field is written.') + '\n\nEvery other field of the sidecar (rating, label, tags, fields of other tools) stays as it is.';
  }

  /* ---- commands ---- */
  var ACTS = {
    back: function () { toast('The grid is not part of this mockup'); },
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
    auto: function () { commit('Auto', function (s) { Object.assign(s, HC.auto(cur().an.stats)); }); toast('Auto set the Light and Colour sliders', ACTS.undo); },
    copy: function () { st.clip = HC.adjustments(shown()); toast('Edit copied from ' + cur().name); },
    paste: paste,
    copynext: function () { if (st.index === samples.length - 1) { return; } st.clip = HC.adjustments(shown()); go(1); sync(); paste(); },
    reset: function () {
      st.aspect = 'free';
      if (st.mode === 'edit') { commit('Reset edit', function (s) { Object.assign(s, HC.neutral(cur())); }); } else if (st.saved[cur().id]) { storeWithUndo(st.index, null, 'Edit reset on ' + cur().name); }
    },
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
      if (!b || b.disabled) { if (!e.target.closest('#menu')) { $('menu').hidden = true; } return; }
      if (b.dataset.act) { act(b.dataset.act); }
      else if (b.dataset.tab) { st.tool = b.dataset.tab === 'crop' ? 'crop' : 'adjust'; if (b.dataset.tab !== 'crop') { st.tab = b.dataset.tab; } sync(); render(); }
      else if (b.dataset.group) { st.open[b.dataset.group] = !st.open[b.dataset.group]; sync(); }
      else if (b.dataset.aspect) { st.aspect = b.dataset.aspect; sync(); applyAspect(); }
      else if (b.dataset.index) { go(Number(b.dataset.index) - st.index); sync(); render(); }
      else if (b.id === 'toastUndo' && toastUndo) { $('toast').hidden = true; toastUndo(); sync(); render(); }
    });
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
      if ($('dlgSaved').open) { return; }
      if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); if (edit) { act(e.shiftKey ? 'redo' : 'undo'); } return; }
      if (e.ctrlKey || e.metaKey || e.altKey) { return; }
      if (e.shiftKey && k === 'e') { act(edit ? 'done' : 'edit'); }
      else if (e.shiftKey && k === 'c') { act('copy'); }
      else if (e.shiftKey && k === 'v') { act('paste'); }
      else if (edit && (k === 'enter' || k === 'escape')) { act('done'); }
      else if (edit && k === 'a' && !e.shiftKey) { act('auto'); }
      else if (edit && k === 'y') { before(true); }
      else if (!typing && k === 'arrowleft') { act('prev'); }
      else if (!typing && k === 'arrowright') { act('next'); }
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

  Promise.all(samples.map(load)).then(function () {
    main = HC.createRenderer($('view')); thumbGl = HC.createRenderer(thumbCanvas);
    if (!main || !thumbGl) { $('fail').hidden = false; $('frame').hidden = true; return; }
    build(); wire(); sync(); draw();
    samples.forEach(function (s, i) { drawThumb(i); });
    /* A seam for the render checks: state, commands, a synchronous draw and the time of one frame. */
    window.__mock = {
      st: st, act: act, draw: draw, shown: shown, savedText: savedText,
      set: function (id, v) { begin(id); if (id === 'angle') { setAngle(st.work, v); } else { st.work[id] = v; } end(); draw(); },
      pixel: function (x, y) { draw(); return main.pixel(x, y); },
      frameMs: function (n) { var t = performance.now(), i; for (i = 0; i < n; i++) { st.work.exposure = (i % 21 - 10) / 10; draw(); main.pixel(0, 0); } st.work.exposure = 0; draw(); return (performance.now() - t) / n; },
      drawMs: function (n) { var t = performance.now(), i; for (i = 0; i < n; i++) { st.work.exposure = (i % 21 - 10) / 10; draw(); main.finish(); } st.work.exposure = 0; draw(); return (performance.now() - t) / n; },
      glError: function () { return main.error(); }
    };
    document.documentElement.dataset.ready = '1';
  }).catch(function (err) { $('fail').textContent = String(err.message || err); $('fail').hidden = false; });
}());
