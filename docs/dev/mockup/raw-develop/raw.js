/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* What a RAW adds to the edit mockup: the white balance maths (Kelvin and tint to camera multipliers), the profiles, when a photo is developed and when its JPEG is shown, the simulated develop with its progress, and the RAW rows of the panel. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  /* XYZ to camera RGB of the sample camera (D65), as LibRaw 0.22 lists it, and XYZ to linear sRGB. */
  var CAM_XYZ = [[1.1809, -0.5358, -0.1141], [-0.4248, 1.2164, 0.2343], [-0.0514, 0.1097, 0.5848]];
  var XYZ_RGB = [[3.2404542, -1.5371385, -0.4985314], [-0.9692660, 1.8760108, 0.0415560], [0.0556434, -0.2040259, 1.0572252]];
  var TINT_SCALE = 3000;            // tint units per unit of distance from the black-body curve (CIE 1960 uv)
  var MIRED_PER_STEP = 1.4, TINT_PER_STEP = 0.5;   // how Auto's increments become Kelvin and tint
  /* The simulated first develop: what the app does, with the time measured for it in a desktop browser (see the spec). */
  var STEPS = [{ text: 'Loading RAW', ms: 700 }, { text: 'Decoding RAW', ms: 1500 }, { text: 'Building the proxy', ms: 200 }];
  var FAST = /[?&]fast\b/.test(window.location.search);
  /* ?hold=0.6 stops the simulated develop at that share, for a still picture of the wait. */
  var HOLD = (/[?&]hold=([0-9.]+)/.exec(window.location.search) || [])[1];
  var busy = {}, api = null, wbSel = null, profSel = null, rawRows = [];

  function mat(a, b) { return a.map(function (r) { return b[0].map(function (_, j) { return r[0] * b[0][j] + r[1] * b[1][j] + r[2] * b[2][j]; }); }); }
  function inv(m) {
    var a = m[0][0], b = m[0][1], c = m[0][2], d = m[1][0], e = m[1][1], f = m[1][2], g = m[2][0], h = m[2][1], i = m[2][2];
    var A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g, det = a * A + b * B + c * C;
    return [[A / det, -(b * i - c * h) / det, (b * f - c * e) / det], [B / det, (a * i - c * g) / det, -(a * f - c * d) / det], [C / det, -(a * h - b * g) / det, (a * e - b * d) / det]];
  }
  /* sRGB from white-balanced camera RGB: the inverse of camera-from-sRGB with rows that sum to one, so camera white stays white. */
  var camRgb = mat(CAM_XYZ, inv(XYZ_RGB)).map(function (r) { var s = r[0] + r[1] + r[2]; return r.map(function (v) { return v / s; }); });
  var RGB_CAM = inv(camRgb);
  /* The black-body curve in CIE 1960 uv (Krystek 1985), good from 1000 K to 15000 K. */
  function uvOf(t) {
    return [(0.860117757 + 1.54118254e-4 * t + 1.28641212e-7 * t * t) / (1 + 8.42420235e-4 * t + 7.08145163e-7 * t * t),
      (0.317398726 + 4.22806245e-5 * t + 4.20481691e-8 * t * t) / (1 - 2.89741816e-5 * t + 1.61456053e-7 * t * t)];
  }
  /* Camera multipliers (green = 1) that make a light of this temperature and tint neutral. Positive tint is magenta: below the curve. */
  function mul(temp, tint) {
    var p = uvOf(temp), a = uvOf(temp + 1), b = uvOf(temp - 1), dx = a[0] - b[0], dy = a[1] - b[1], len = Math.hypot(dx, dy);
    var nx = dy / len, ny = -dx / len, k = tint / TINT_SCALE, u, v, x, y, X, c;
    if (ny > 0) { nx = -nx; ny = -ny; }
    u = p[0] + nx * k; v = p[1] + ny * k;
    x = 3 * u / (2 * u - 8 * v + 4); y = 2 * v / (2 * u - 8 * v + 4); X = [x / y, 1, (1 - x - y) / y];
    c = CAM_XYZ.map(function (r) { return r[0] * X[0] + r[1] * X[1] + r[2] * X[2]; });
    return [c[1] / c[0], 1, c[1] / c[2]];
  }
  function profile(id) { return HC.PROFILES.filter(function (p) { return p.id === id; })[0] || HC.PROFILES[0]; }
  function isBusy(sample) { return !!busy[sample.id]; }
  /* A RAW is developed while it is edited and once it has an edit; an untouched one shows the camera's JPEG, as every unedited photo does. */
  function develops(sample, s, opts) {
    if (!sample.raw || isBusy(sample)) { return false; }
    return !!(opts && (opts.develop || opts.analysis)) || !HC.isNeutral(s, sample);
  }
  /* The settings the JPEG of a RAW is shown with: no colour change, the geometry of s. */
  function plain(sample, s) {
    var n = HC.neutral(sample); n.turns = s.turns; n.flip = s.flip; n.angle = s.angle; n.crop = s.crop; n.sharpen = 0;
    return n;
  }
  /* Resets what does not belong to this photo's input kind, so a paste from a RAW onto a JPEG leaves no hidden value behind. */
  function normalise(s, sample) {
    var kind = HC.kind(sample);
    HC.ADJ.forEach(function (a) { if (a.input && a.input !== kind) { s[a.id] = HC.def(a, sample); } });
    if (kind !== 'raw') { s.profile = 'standard'; s.wb = 'As Shot'; s.sharpen = Math.min(s.sharpen, 150); }
    return s;
  }
  function touched(s, a, sample) {
    if (a.id !== 'tempK' && a.id !== 'tintK') { return; }
    s.wb = (s.tempK === sample.raw.asShot.temp && s.tintK === sample.raw.asShot.tint) ? 'As Shot' : 'Custom';
  }
  /* Auto on a RAW: the same analysis, with its white balance steps turned into Kelvin and tint. */
  function auto(sample, out) {
    var t, a;
    if (!sample.raw) { return out; }
    a = sample.raw.asShot;
    t = 1e6 / (1e6 / a.temp - out.temp * MIRED_PER_STEP);
    out.tempK = Math.round(Math.min(12000, Math.max(2000, t)) / 50) * 50; out.tintK = Math.round(a.tint + out.tint * TINT_PER_STEP);
    out.wb = (out.temp || out.tint) ? 'Auto' : 'As Shot';
    if (out.wb === 'As Shot') { out.tempK = a.temp; out.tintK = a.tint; }
    delete out.temp; delete out.tint;
    return out;
  }
  function setWb(s, sample, id) {
    var p = HC.WB.filter(function (w) { return w.id === id; })[0], a = sample.raw.asShot, o;
    s.wb = id;
    if (id === 'As Shot') { s.tempK = a.temp; s.tintK = a.tint; }
    else if (id === 'Auto') { o = auto(sample, HC.auto(sample.an.stats)); s.tempK = o.tempK; s.tintK = o.tintK; s.wb = 'Auto'; }
    else if (p && p.temp) { s.tempK = p.temp; s.tintK = p.tint; }
  }
  /* The lines a RAW edit adds to the sidecar. */
  function savedLines(lines, s, sample) {
    if (!sample.raw) { return; }
    if (s.wb !== 'As Shot') {
      lines.push('crs:WhiteBalance="' + s.wb + '"');
      lines.push('crs:Temperature="' + s.tempK + '"'); lines.push('crs:Tint="' + (s.tintK > 0 ? '+' : '') + s.tintK + '"');
    }
    if (s.profile !== 'standard') { lines.push('honeycomb:Profile="' + profile(s.profile).label + '"'); }
  }
  function changed(group, s, sample) {
    if (!sample.raw) { return false; }
    return (group === 'light' && s.profile !== 'standard') || (group === 'colour' && s.wb !== 'As Shot');
  }
  function adjFor(id, sample) {
    var kind = HC.kind(sample);
    return HC.ADJ.filter(function (a) { return (a.id === id || (a.sub === id && a.asShot)) && (!a.input || a.input === kind); })[0];
  }
  /* Paste between a RAW and a rendered file: what has no meaning there stays as it was, and a value that sat at its source's default arrives as the target's default. */
  function paste(C, t, sample, clip) {
    var src = HC.SAMPLES.filter(function (x) { return x.name === clip.from; })[0];
    C.apply(t, sample, clip);
    if (src && HC.kind(src) !== HC.kind(sample)) {
      HC.ADJ.forEach(function (a) { if (a.rawDef !== undefined && clip.state[a.id] === HC.def(a, src)) { t[a.id] = HC.def(a, sample); } });
    }
    return normalise(t, sample);
  }
  /* The Copy settings groups a photo offers: Profile only for a RAW. */
  function copyGroup(sample) { return function (g) { return g.id !== 'profile' || !!sample.raw; }; }

  /* ---- loading ---- */
  function image(src) { return new Promise(function (ok, fail) { var i = new Image(); i.onload = function () { ok(i); }; i.onerror = function () { fail(new Error('A sample layer did not load')); }; i.src = src; }); }
  function load(sample) {
    if (!sample.raw) { return Promise.resolve(); }
    return Promise.all([image(sample.raw.base), image(sample.raw.shadow)]).then(function (l) { sample.raw.baseImg = l[0]; sample.raw.shadowImg = l[1]; });
  }
  /* The statistics and blur maps of a RAW come from its unedited develop, not from the camera's JPEG. */
  function prepare(samples) {
    var cv = document.createElement('canvas'), r = HC.createRenderer(cv);
    if (!r) { return; }
    samples.filter(function (s) { return s.raw; }).forEach(function (sample) {
      var n = HC.neutral(sample);
      cv.width = sample.w; cv.height = sample.h; cv.naturalWidth = sample.w; cv.naturalHeight = sample.h;
      sample.raw.jpegAn = sample.an;
      r.draw(sample, n, HC.geo.view(n, sample.w, sample.h, false), { analysis: true }); r.finish();
      sample.an = HC.analyse(cv);
    });
  }

  /* ---- the simulated develop ---- */
  function enter(sample) {
    var total, t0, at;
    if (!sample.raw || sample.raw.developed) { return; }
    if (FAST) { sample.raw.developed = true; return; }
    total = STEPS.reduce(function (n, s) { return n + s.ms; }, 0); t0 = performance.now();
    busy[sample.id] = { share: 0, text: STEPS[0].text };
    if (HOLD) { busy[sample.id] = { share: Number(HOLD), text: STEPS[1].text }; return; }
    (function tick() {
      var el = performance.now() - t0, acc = 0, i;
      if (!busy[sample.id]) { return; }
      if (el >= total) { delete busy[sample.id]; sample.raw.developed = true; api.sync(); api.render(); return; }
      for (i = 0; i < STEPS.length; i++) { acc += STEPS[i].ms; if (el < acc) { break; } }
      at = busy[sample.id]; at.share = el / total; at.text = STEPS[i].text + (i === 0 ? ' · ' + sample.raw.size : '');
      syncDev(sample);
      window.requestAnimationFrame(tick);
    }());
  }
  function leave(sample) { delete busy[sample.id]; }
  function syncDev(sample) {
    var b = busy[sample.id], dev = api.$('dev');
    dev.hidden = !b;
    if (b) { api.$('devText').textContent = b.text + '…'; api.$('devFill').style.width = Math.round(b.share * 100) + '%'; dev.setAttribute('aria-valuenow', String(Math.round(b.share * 100))); }
  }

  /* ---- the panel ---- */
  function selectRow(label, id, tip, options, onChange) {
    var row = api.el('div', 'toggle-row raw-row'), l = api.el('label', '', label), sel = document.createElement('select');
    sel.id = id; l.htmlFor = id; sel.className = 'raw-select'; sel.dataset.tip = tip;
    options.forEach(function (o) { var op = document.createElement('option'); op.value = o.id; op.textContent = o.label || o.id; op.disabled = !!o.off; sel.appendChild(op); });
    sel.addEventListener('change', function () { onChange(sel.value); });
    row.appendChild(l); row.appendChild(sel);
    return { row: row, sel: sel };
  }
  function build(a, groupEls, sliders) {
    var p, w;
    api = a;
    p = selectRow('Profile', 'rawProfile', 'Profile: the base look the RAW is developed with', HC.PROFILES.concat([{ id: 'later', label: HC.PROFILE_LATER + ' (later)', off: true }]), function (v) { api.commit('Profile', function (s) { s.profile = v; }); });
    w = selectRow('White balance', 'rawWb', 'White balance: as shot, a preset, or your own Temp and Tint', HC.WB.map(function (x) { return { id: x.id, off: x.id === 'Custom' }; }), function (v) { api.commit('White balance', function (s) { setWb(s, api.cur(), v); }); });
    profSel = p.sel; wbSel = w.sel;
    groupEls.light.sec.querySelector('.group-body').prepend(p.row);
    groupEls.colour.sec.querySelector('.group-body').prepend(w.row);
    rawRows = [p.row, w.row];
    HC.ADJ.forEach(function (adj) { if (adj.asShot) { sliders[adj.id].row.classList.remove('sub'); } });
    document.querySelectorAll('.later').forEach(function (row) {
      var l = HC.LATER.filter(function (x) { return x.label === row.firstChild.textContent; })[0];
      if (l && l.input) { row.dataset.input = l.input; }
    });
  }
  function syncPanel(sliders, s, sample, st) {
    var kind = HC.kind(sample), editing = st.mode === 'edit', wait = editing && isBusy(sample), chip = api.$('tSource');
    HC.ADJ.forEach(function (a) { if (a.input) { sliders[a.id].row.hidden = a.input !== kind; } });
    document.querySelectorAll('.later[data-input]').forEach(function (row) { row.hidden = row.dataset.input !== kind; });
    rawRows.forEach(function (r) { r.hidden = kind !== 'raw'; });
    profSel.value = s.profile; wbSel.value = s.wb;
    api.$('panel').classList.toggle('is-busy', wait); api.$('panel').inert = wait;
    chip.hidden = !(editing && sample.raw); chip.dataset.tip = 'Developed from the RAW file ' + sample.name + '.RAF';
    api.$('tagRaw').hidden = !(editing && sample.raw) || wait;
    syncDev(sample);
    api.$('note').textContent = kind === 'raw' ? 'Developed from the RAW at proxy size. Export develops the RAW again at the size you choose.' : '';
    api.$('note').hidden = kind !== 'raw' || st.tool === 'crop' || !editing;
  }
  function exOpen(sample) { api.$('exRawHint').hidden = !sample.raw; }

  /* Copy settings learns the RAW settings: the profile is its own group, and the preset travels with Temp. */
  HC.copy.GROUPS.splice(1, 0, { id: 'profile', label: 'Profile', items: [{ id: 'profile', label: 'Profile', keys: ['profile'] }] });
  HC.copy.group('colour').items.forEach(function (it) { if (it.id === 'temp') { it.keys.push('wb'); } });

  HC.raw = {
    CAM_GL: [RGB_CAM[0][0], RGB_CAM[1][0], RGB_CAM[2][0], RGB_CAM[0][1], RGB_CAM[1][1], RGB_CAM[2][1], RGB_CAM[0][2], RGB_CAM[1][2], RGB_CAM[2][2]],
    mul: mul, profile: profile, develops: develops, plain: plain, busy: isBusy, normalise: normalise, touched: touched, auto: auto, savedLines: savedLines, changed: changed,
    adjFor: adjFor, paste: paste, copyGroup: copyGroup, load: load, prepare: prepare, enter: enter, leave: leave, build: build, syncPanel: syncPanel, exOpen: exOpen
  };
}());
