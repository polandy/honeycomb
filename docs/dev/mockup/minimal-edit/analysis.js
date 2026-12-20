/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Per-photo analysis, done once on a small copy: the blurred maps the local adjustments read, the haze colour, and the statistics Auto works from. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var GRID = 480;      // width of the analysis copy
  var COARSE = 4;      // the large-radius maps are this much smaller again
  var LR = 0.2126, LG = 0.7152, LB = 0.0722;
  var LIN = new Float32Array(256);
  for (var i = 0; i < 256; i++) { var v = i / 255; LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }

  function blur(a, w, h, r, passes) {
    var b = new Float32Array(a.length), n = 2 * r + 1, p, x, y, k, s;
    for (p = 0; p < passes; p++) {
      for (y = 0; y < h; y++) { for (x = 0; x < w; x++) { s = 0; for (k = -r; k <= r; k++) { s += a[y * w + Math.min(w - 1, Math.max(0, x + k))]; } b[y * w + x] = s / n; } }
      for (y = 0; y < h; y++) { for (x = 0; x < w; x++) { s = 0; for (k = -r; k <= r; k++) { s += b[Math.min(h - 1, Math.max(0, y + k)) * w + x]; } a[y * w + x] = s / n; } }
    }
    return a;
  }

  function pack(w, h, r, g) {
    var d = new Uint8Array(w * h * 4);
    for (var j = 0; j < w * h; j++) { d[4 * j] = Math.round(255 * Math.min(1, Math.max(0, r[j]))); d[4 * j + 1] = g ? Math.round(255 * Math.min(1, Math.max(0, g[j]))) : 0; d[4 * j + 3] = 255; }
    return { w: w, h: h, data: d };
  }

  /* Returns { auxS, auxL, air, stats } for one decoded image. */
  HC.analyse = function (img) {
    var w = GRID, h = Math.round(GRID * img.naturalHeight / img.naturalWidth);
    var cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    var cx = cv.getContext('2d', { willReadFrequently: true });
    cx.drawImage(img, 0, 0, w, h);
    var d = cx.getImageData(0, 0, w, h).data, n = w * h;
    var Y = new Float32Array(n), hist = new Uint32Array(256);
    var nr = 0, ng = 0, nb = 0, nc = 0, satSum = 0, j, r, g, b, y, mx, mn, sat;
    for (j = 0; j < n; j++) {
      r = d[4 * j]; g = d[4 * j + 1]; b = d[4 * j + 2];
      y = (LR * r + LG * g + LB * b) / 255; Y[j] = y; hist[Math.min(255, Math.round(y * 255))]++;
      mx = Math.max(r, g, b); mn = Math.min(r, g, b); sat = mx > 5 ? (mx - mn) / mx : 0; satSum += sat;
      if (sat < 0.18 && y > 0.2 && y < 0.9) { nr += LIN[r]; ng += LIN[g]; nb += LIN[b]; nc++; }
    }
    var small = blur(Y.slice(), w, h, 2, 2);

    var cw = Math.floor(w / COARSE), ch = Math.floor(h / COARSE), m = cw * ch;
    var cY = new Float32Array(m), cr = new Float32Array(m), cg = new Float32Array(m), cb = new Float32Array(m), x, yy, u, t, q;
    for (yy = 0; yy < ch; yy++) { for (x = 0; x < cw; x++) {
      var sy = 0, sr = 0, sg = 0, sb = 0;
      for (u = 0; u < COARSE; u++) { for (t = 0; t < COARSE; t++) { q = (yy * COARSE + u) * w + x * COARSE + t; sy += Y[q]; sr += LIN[d[4 * q]]; sg += LIN[d[4 * q + 1]]; sb += LIN[d[4 * q + 2]]; } }
      q = yy * cw + x; var k = COARSE * COARSE; cY[q] = sy / k; cr[q] = sr / k; cg[q] = sg / k; cb[q] = sb / k;
    } }

    /* Haze colour: the mean colour of the haziest one percent (highest dark channel). */
    var order = []; for (j = 0; j < m; j++) { order.push(j); }
    order.sort(function (p1, p2) { return Math.min(cr[p2], cg[p2], cb[p2]) - Math.min(cr[p1], cg[p1], cb[p1]); });
    var top = Math.max(5, Math.round(m / 100)), ar = 0, ag = 0, ab = 0;
    for (j = 0; j < top; j++) { ar += cr[order[j]]; ag += cg[order[j]]; ab += cb[order[j]]; }
    var air = [Math.max(0.5, ar / top), Math.max(0.5, ag / top), Math.max(0.5, ab / top)];

    var dark0 = new Float32Array(m), dark = new Float32Array(m);
    for (j = 0; j < m; j++) { dark0[j] = Math.min(cr[j] / air[0], cg[j] / air[1], cb[j] / air[2]); }
    for (yy = 0; yy < ch; yy++) { for (x = 0; x < cw; x++) {
      var lo = 1;
      for (u = -1; u <= 1; u++) { for (t = -1; t <= 1; t++) { lo = Math.min(lo, dark0[Math.min(ch - 1, Math.max(0, yy + u)) * cw + Math.min(cw - 1, Math.max(0, x + t))]); } }
      dark[yy * cw + x] = lo;
    } }
    blur(dark, cw, ch, 2, 2);
    var large = blur(cY.slice(), cw, ch, 5, 2);

    return {
      auxS: pack(w, h, small, null),
      auxL: pack(cw, ch, large, dark),
      air: air,
      stats: { hist: hist, n: n, neutral: { r: nr, g: ng, b: nb, count: nc }, meanSat: satSum / n }
    };
  };
}());
