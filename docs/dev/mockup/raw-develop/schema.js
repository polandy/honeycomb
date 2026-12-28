/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* The adjustment registry of the RAW develop mockup: the registry of the edit mockup, where an entry may belong to one input kind. A photo with a RAW file is developed from it ('raw'); every other photo is edited on its rendered file ('rendered'). An entry without 'input' serves both. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};

  HC.GROUPS = [
    { id: 'light', label: 'Light' },
    { id: 'colour', label: 'Colour' },
    { id: 'effects', label: 'Effects' },
    { id: 'detail', label: 'Detail' }
  ];

  /* def may differ per input kind: a RAW starts with capture sharpening, a rendered file with none. */
  HC.ADJ = [
    { id: 'exposure', crs: 'Exposure2012', group: 'light', label: 'Exposure', min: -5, max: 5, step: 0.05, def: 0, digits: 2 },
    { id: 'contrast', crs: 'Contrast2012', group: 'light', label: 'Contrast', min: -100, max: 100, step: 1, def: 0 },
    { id: 'highlights', crs: 'Highlights2012', group: 'light', label: 'Highlights', min: -100, max: 100, step: 1, def: 0 },
    { id: 'shadows', crs: 'Shadows2012', group: 'light', label: 'Shadows', min: -100, max: 100, step: 1, def: 0 },
    { id: 'whites', crs: 'Whites2012', group: 'light', label: 'Whites', min: -100, max: 100, step: 1, def: 0 },
    { id: 'blacks', crs: 'Blacks2012', group: 'light', label: 'Blacks', min: -100, max: 100, step: 1, def: 0 },
    { id: 'temp', crs: 'IncrementalTemperature', group: 'colour', label: 'Temp', min: -100, max: 100, step: 1, def: 0, track: 'temp', input: 'rendered' },
    /* The RAW form of Temp and Tint: absolute values that start at the as-shot white balance. 'sub' makes them travel with Temp and Tint in Copy settings. */
    { id: 'tempK', crs: 'Temperature', group: 'colour', label: 'Temp', min: 2000, max: 12000, step: 50, def: 5500, unit: ' K', track: 'temp', input: 'raw', sub: 'temp', asShot: 'temp' },
    { id: 'tint', crs: 'IncrementalTint', group: 'colour', label: 'Tint', min: -100, max: 100, step: 1, def: 0, track: 'tint', input: 'rendered' },
    { id: 'tintK', crs: 'Tint', group: 'colour', label: 'Tint', min: -150, max: 150, step: 1, def: 0, track: 'tint', input: 'raw', sub: 'tint', asShot: 'tint' },
    { id: 'vibrance', crs: 'Vibrance', group: 'colour', label: 'Vibrance', min: -100, max: 100, step: 1, def: 0, track: 'sat' },
    { id: 'saturation', crs: 'Saturation', group: 'colour', label: 'Saturation', min: -100, max: 100, step: 1, def: 0, track: 'sat' },
    { id: 'texture', crs: 'Texture', group: 'effects', label: 'Texture', min: -100, max: 100, step: 1, def: 0 },
    { id: 'clarity', crs: 'Clarity2012', group: 'effects', label: 'Clarity', min: -100, max: 100, step: 1, def: 0 },
    { id: 'dehaze', crs: 'Dehaze', group: 'effects', label: 'Dehaze', min: -100, max: 100, step: 1, def: 0 },
    { id: 'vignette', crs: 'PostCropVignetteAmount', group: 'effects', label: 'Vignette', min: -100, max: 100, step: 1, def: 0 },
    { id: 'vigMid', crs: 'PostCropVignetteMidpoint', group: 'effects', label: 'Midpoint', min: 0, max: 100, step: 1, def: 50, sub: 'vignette' },
    { id: 'vigFeather', crs: 'PostCropVignetteFeather', group: 'effects', label: 'Feather', min: 0, max: 100, step: 1, def: 50, sub: 'vignette' },
    { id: 'sharpen', crs: 'Sharpness', group: 'detail', label: 'Sharpening', min: 0, max: 150, step: 1, def: 0, rawDef: 40 },
    { id: 'nr', crs: 'LuminanceSmoothing', group: 'detail', label: 'Noise reduction', min: 0, max: 100, step: 1, def: 0, input: 'raw' }
  ];

  /* Planned after the first version: shown disabled so the owner sees where they will sit. */
  HC.LATER = [
    { group: 'light', label: 'Tone curve' },
    { group: 'colour', label: 'White balance picker' },
    { group: 'colour', label: 'Colour mix' },
    { group: 'colour', label: 'Colour grading' },
    { group: 'effects', label: 'Grain' },
    { group: 'detail', label: 'Colour noise reduction', input: 'raw' },
    { group: 'detail', label: 'Lens corrections from the camera', input: 'raw' },
    { group: 'detail', label: 'Noise reduction', input: 'rendered' }
  ];

  /* The profiles honeycomb ships: its own looks, not a camera maker's. contrast and saturation feed the profile stage. */
  HC.PROFILES = [
    { id: 'standard', label: 'Standard', contrast: 1.32, saturation: 1.12 },
    { id: 'neutral', label: 'Neutral', contrast: 1.0, saturation: 0.95 },
    { id: 'vivid', label: 'Vivid', contrast: 1.5, saturation: 1.38 }
  ];
  HC.PROFILE_LATER = 'Camera look (matched to your JPEGs)';

  /* The white balance presets of a RAW; As Shot is the camera's own value. */
  HC.WB = [
    { id: 'As Shot' }, { id: 'Auto' },
    { id: 'Daylight', temp: 5500, tint: 10 }, { id: 'Cloudy', temp: 6500, tint: 10 }, { id: 'Shade', temp: 7500, tint: 10 },
    { id: 'Tungsten', temp: 2850, tint: 0 }, { id: 'Fluorescent', temp: 3800, tint: 21 }, { id: 'Flash', temp: 5500, tint: 0 },
    { id: 'Custom' }
  ];

  HC.kind = function (sample) { return sample.raw ? 'raw' : 'rendered'; };
  /* The neutral value of one adjustment on one photo. */
  HC.def = function (a, sample) {
    if (sample && sample.raw) {
      if (a.asShot) { return sample.raw.asShot[a.asShot]; }
      if (a.rawDef !== undefined) { return a.rawDef; }
    }
    return a.def;
  };

  /* The settings of an unedited photo: every slider at its default, the as-shot white balance, the Standard profile and the whole frame. */
  HC.neutral = function (sample) {
    var s = { bw: false, turns: 0, flip: false, angle: 0, crop: HC.geo.full(sample.w, sample.h), profile: 'standard', wb: 'As Shot' };
    HC.ADJ.forEach(function (a) { s[a.id] = HC.def(a, sample); });
    return s;
  };

  /* True when the settings change nothing, so no field is written. */
  HC.isNeutral = function (s, sample) {
    return JSON.stringify(s) === JSON.stringify(HC.neutral(sample));
  };

  HC.adjustments = function (s) {
    var c = { bw: s.bw, profile: s.profile, wb: s.wb };
    HC.ADJ.forEach(function (a) { c[a.id] = s[a.id]; });
    return c;
  };
}());
