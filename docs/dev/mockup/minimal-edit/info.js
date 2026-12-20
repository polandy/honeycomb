/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The info overlay's histogram: counts the red, green and blue levels of the rendered photo and draws the three curves over each other. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var BINS = 64, LEVELS = 256, RGBA = 4, CHANNELS = 3;
  /* Where two curves overlap their colours add up, so all three give a neutral grey-white. */
  var COLOURS = ['rgb(235 64 52 / 80%)', 'rgb(60 200 90 / 80%)', 'rgb(66 120 245 / 80%)'];

  /* The share of pixels per level bin, one list per channel, and the tallest bin that is not a clipped end. */
  function histogram(pixels) {
    var bins = [new Array(BINS).fill(0), new Array(BINS).fill(0), new Array(BINS).fill(0)], max = 0, i, c;
    for (i = 0; i < pixels.length; i += RGBA) {
      for (c = 0; c < CHANNELS; c++) { bins[c][Math.floor(pixels[i + c] * BINS / LEVELS)]++; }
    }
    for (c = 0; c < CHANNELS; c++) { for (i = 1; i < BINS - 1; i++) { max = Math.max(max, bins[c][i]); } }
    return { bins: bins, max: max };
  }

  /* Draws the three curves, filled, on a 2D canvas. Clipped ends taller than the rest are cut at the top. */
  function drawHistogram(canvas, h) {
    var ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height, step = W / (BINS - 1);
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    h.bins.forEach(function (bins, c) {
      ctx.beginPath(); ctx.moveTo(0, H);
      bins.forEach(function (n, i) { ctx.lineTo(i * step, H - Math.min(1, h.max ? n / h.max : 0) * (H - 2)); });
      ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = COLOURS[c]; ctx.fill();
    });
    ctx.globalCompositeOperation = 'source-over';
  }

  HC.info = { histogram: histogram, drawHistogram: drawHistogram, STATES: ['off', 'histogram', 'details'] };
}());
