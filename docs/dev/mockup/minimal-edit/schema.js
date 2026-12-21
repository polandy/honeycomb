/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The adjustment registry of the mockup: one entry per slider, named by its crs: field. The panel, the shader uniforms, copy and the "what is saved" view are all built from it. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};

  HC.GROUPS = [
    { id: 'light', label: 'Light' },
    { id: 'colour', label: 'Colour' },
    { id: 'effects', label: 'Effects' },
    { id: 'detail', label: 'Detail' }
  ];

  HC.ADJ = [
    { id: 'exposure', crs: 'Exposure2012', group: 'light', label: 'Exposure', min: -5, max: 5, step: 0.05, def: 0, digits: 2 },
    { id: 'contrast', crs: 'Contrast2012', group: 'light', label: 'Contrast', min: -100, max: 100, step: 1, def: 0 },
    { id: 'highlights', crs: 'Highlights2012', group: 'light', label: 'Highlights', min: -100, max: 100, step: 1, def: 0 },
    { id: 'shadows', crs: 'Shadows2012', group: 'light', label: 'Shadows', min: -100, max: 100, step: 1, def: 0 },
    { id: 'whites', crs: 'Whites2012', group: 'light', label: 'Whites', min: -100, max: 100, step: 1, def: 0 },
    { id: 'blacks', crs: 'Blacks2012', group: 'light', label: 'Blacks', min: -100, max: 100, step: 1, def: 0 },
    { id: 'temp', crs: 'IncrementalTemperature', group: 'colour', label: 'Temp', min: -100, max: 100, step: 1, def: 0, track: 'temp' },
    { id: 'tint', crs: 'IncrementalTint', group: 'colour', label: 'Tint', min: -100, max: 100, step: 1, def: 0, track: 'tint' },
    { id: 'vibrance', crs: 'Vibrance', group: 'colour', label: 'Vibrance', min: -100, max: 100, step: 1, def: 0, track: 'sat' },
    { id: 'saturation', crs: 'Saturation', group: 'colour', label: 'Saturation', min: -100, max: 100, step: 1, def: 0, track: 'sat' },
    { id: 'texture', crs: 'Texture', group: 'effects', label: 'Texture', min: -100, max: 100, step: 1, def: 0 },
    { id: 'clarity', crs: 'Clarity2012', group: 'effects', label: 'Clarity', min: -100, max: 100, step: 1, def: 0 },
    { id: 'dehaze', crs: 'Dehaze', group: 'effects', label: 'Dehaze', min: -100, max: 100, step: 1, def: 0 },
    { id: 'vignette', crs: 'PostCropVignetteAmount', group: 'effects', label: 'Vignette', min: -100, max: 100, step: 1, def: 0 },
    { id: 'vigMid', crs: 'PostCropVignetteMidpoint', group: 'effects', label: 'Midpoint', min: 0, max: 100, step: 1, def: 50, sub: 'vignette' },
    { id: 'vigFeather', crs: 'PostCropVignetteFeather', group: 'effects', label: 'Feather', min: 0, max: 100, step: 1, def: 50, sub: 'vignette' },
    { id: 'sharpen', crs: 'Sharpness', group: 'detail', label: 'Sharpening', min: 0, max: 150, step: 1, def: 0 }
  ];

  /* Planned after the first version: shown disabled so the owner sees where they will sit. */
  HC.LATER = [
    { group: 'light', label: 'Tone curve' },
    { group: 'colour', label: 'White balance picker' },
    { group: 'colour', label: 'Colour mix' },
    { group: 'colour', label: 'Colour grading' },
    { group: 'effects', label: 'Grain' },
    { group: 'detail', label: 'Noise reduction' }
  ];

  /* The settings of an unedited photo: every slider at its default and the whole frame. */
  HC.neutral = function (sample) {
    var s = { bw: false, turns: 0, flip: false, angle: 0, crop: HC.geo.full(sample.w, sample.h) };
    HC.ADJ.forEach(function (a) { s[a.id] = a.def; });
    return s;
  };

  /* True when the settings change nothing, so no crs: field is written. */
  HC.isNeutral = function (s, sample) {
    return JSON.stringify(s) === JSON.stringify(HC.neutral(sample));
  };

  /* The part of an edit that Copy edit carries: the sliders and B&W, never the crop. */
  HC.adjustments = function (s) {
    var c = { bw: s.bw };
    HC.ADJ.forEach(function (a) { c[a.id] = s[a.id]; });
    return c;
  };
}());
