/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Crop geometry, pure: the crop frame stays upright on screen and the photo turns under it. Lengths are source pixels, the origin is the photo's centre, y points down. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var RAD = Math.PI / 180;
  var EPS = 1e-6;

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }

  /* Width and height after the quarter turns. */
  function oriented(sample, s) { return s.turns % 2 ? [sample.h, sample.w] : [sample.w, sample.h]; }

  function full(w, h) { return { cx: 0, cy: 0, w: w, h: h }; }

  /* Half extents of the turned crop frame along the photo's axes. */
  function extent(c, deg) {
    var co = Math.abs(Math.cos(deg * RAD)), si = Math.abs(Math.sin(deg * RAD));
    return [(c.w * co + c.h * si) / 2, (c.w * si + c.h * co) / 2];
  }

  /* All four corners of the frame lie on the photo. */
  function valid(c, deg, W, H) {
    var e = extent(c, deg);
    return Math.abs(c.cx) + e[0] <= W / 2 + EPS && Math.abs(c.cy) + e[1] <= H / 2 + EPS;
  }

  /* Shrinks the frame (keeping its shape) and moves it until it lies on the photo. */
  function fit(c, deg, W, H) {
    var e = extent(c, deg);
    var k = Math.min(1, W / 2 / e[0], H / 2 / e[1]);
    var r = { cx: c.cx, cy: c.cy, w: c.w * k, h: c.h * k };
    e = extent(r, deg);
    var mx = Math.max(0, W / 2 - e[0]), my = Math.max(0, H / 2 - e[1]);
    r.cx = clamp(r.cx, -mx, mx);
    r.cy = clamp(r.cy, -my, my);
    return r;
  }

  /* The largest centred frame of one aspect ratio at one angle. */
  function maxRect(aspect, deg, W, H) {
    var co = Math.abs(Math.cos(deg * RAD)), si = Math.abs(Math.sin(deg * RAD));
    var h = Math.min(W / (co * aspect + si), H / (si * aspect + co));
    return { cx: 0, cy: 0, w: h * aspect, h: h };
  }

  /* Photo coordinates to screen-aligned view coordinates, and back. */
  function toView(x, y, deg) {
    var c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    return [c * x + s * y, -s * x + c * y];
  }
  function toImage(x, y, deg) {
    var c = Math.cos(deg * RAD), s = Math.sin(deg * RAD);
    return [c * x - s * y, s * x + c * y];
  }

  /* What the canvas shows: the crop itself, or in the crop tool the whole turned photo. */
  function view(s, W, H, cropTool) {
    var cc = toView(s.crop.cx, s.crop.cy, s.angle), cs = [s.crop.w, s.crop.h];
    if (!cropTool) { return { vc: cc, vs: cs, cc: cc, cs: cs }; }
    var co = Math.abs(Math.cos(s.angle * RAD)), si = Math.abs(Math.sin(s.angle * RAD));
    return { vc: [0, 0], vs: [W * co + H * si, W * si + H * co], cc: cc, cs: cs };
  }

  /* A quarter turn of what is shown; dir 1 is clockwise. The crop turns with the photo. */
  function turn(s, dir) {
    var c = s.crop;
    s.turns = (s.turns + (s.flip ? -dir : dir) + 4) % 4;
    s.crop = dir > 0 ? { cx: -c.cy, cy: c.cx, w: c.h, h: c.w } : { cx: c.cy, cy: -c.cx, w: c.h, h: c.w };
  }

  /* Mirrors what is shown left to right. */
  function flip(s) {
    s.flip = !s.flip;
    s.crop = { cx: -s.crop.cx, cy: s.crop.cy, w: s.crop.w, h: s.crop.h };
    s.angle = -s.angle;
  }

  /* The crop as crs: fields: two opposite corners of the turned frame, as fractions of the photo. */
  function crs(s, W, H) {
    var a = toImage(-s.crop.w / 2, -s.crop.h / 2, s.angle), b = toImage(s.crop.w / 2, s.crop.h / 2, s.angle);
    return {
      has: s.angle !== 0 || Math.abs(s.crop.w - W) > 0.5 || Math.abs(s.crop.h - H) > 0.5,
      left: (s.crop.cx + a[0]) / W + 0.5, top: (s.crop.cy + a[1]) / H + 0.5,
      right: (s.crop.cx + b[0]) / W + 0.5, bottom: (s.crop.cy + b[1]) / H + 0.5,
      angle: s.angle
    };
  }

  HC.geo = { oriented: oriented, full: full, valid: valid, fit: fit, maxRect: maxRect, toView: toView, toImage: toImage, view: view, turn: turn, flip: flip, crs: crs };
}());
