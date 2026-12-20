/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Auto: a deterministic analyser. It reads the statistics of a photo and returns slider values, nothing else; the user can move every slider afterwards. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var TARGET_MID = 0.46;     // where the median should sit (display value)
  var EXPOSURE_SHARE = 0.6;  // how much of the way the median is moved
  var HEADROOM = 1.5;        // how far the brightest half percent may go above white before exposure stops
  var WB_SHARE = 0.6, WB_LIMIT = 25, WB_MIN_NEUTRAL = 0.02;
  var KT = 0.40, KN = 0.25;  // the same white balance constants as the renderer

  function clamp(v, lo, hi) { return Math.min(hi, Math.max(lo, v)); }
  function lin(g) { return Math.pow(g, 2.2); }
  function gam(l) { return Math.pow(Math.max(l, 0), 1 / 2.2); }

  HC.auto = function (stats) {
    function pct(p) { var want = stats.n * p, acc = 0; for (var i = 0; i < 256; i++) { acc += stats.hist[i]; if (acc >= want) { return i / 255; } } return 1; }

    var ev = EXPOSURE_SHARE * Math.log2(lin(TARGET_MID) / Math.max(lin(pct(0.5)), 1e-4));
    ev = Math.min(ev, Math.log2(HEADROOM / Math.max(lin(pct(0.995)), 1e-4)));
    ev = Math.round(clamp(ev, -2, 2) * 20) / 20;
    if (Math.abs(ev) < 0.1) { ev = 0; }
    var mul = Math.pow(2, ev);
    function after(p) { return gam(Math.min(lin(pct(p)) * mul, HEADROOM)); }

    var q005 = after(0.005), q10 = after(0.10), q25 = after(0.25), q75 = after(0.75), q90 = after(0.90), q995 = Math.min(1, after(0.995));
    var out = { exposure: ev, saturation: 0, temp: 0, tint: 0 };
    out.highlights = -Math.round(clamp((q90 - 0.78) / 0.22, 0, 1) * 60);
    out.shadows = Math.round(clamp((0.22 - q10) / 0.22, 0, 1) * 50);
    out.whites = Math.round(clamp((0.97 - q995) / (0.2 * Math.pow(Math.max(q995, 0.2), 3)), -0.4, 0.4) * 100);
    out.blacks = Math.round(clamp((0.03 - q005) / (0.14 * Math.pow(1 - q005, 4)), -0.4, 0.4) * 100);
    out.contrast = Math.round(clamp((0.30 - (q75 - q25)) / 0.30 * 50, -10, 30));

    var nt = stats.neutral;
    if (nt.count >= stats.n * WB_MIN_NEUTRAL) {
      var r = nt.r / nt.count, g = nt.g / nt.count, b = nt.b / nt.count;
      out.temp = Math.round(clamp(-Math.log(r / b) / (2 * KT) * WB_SHARE * 100, -WB_LIMIT, WB_LIMIT));
      out.tint = Math.round(clamp(Math.log(g / Math.sqrt(r * b)) / (1.5 * KN) * WB_SHARE * 100, -WB_LIMIT, WB_LIMIT));
    }
    out.vibrance = Math.round(clamp((0.35 - stats.meanSat) / 0.35 * 40, 0, 28));
    return out;
  };
}());
