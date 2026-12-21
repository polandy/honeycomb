/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Copy settings, pure: what can be copied (groups and their settings), which of it is checked, and how the checked settings are put on another photo. No DOM. */
(function () {
  'use strict';
  var HC = window.HC = window.HC || {};
  var geo = HC.geo;
  var HALF_PX = 0.5, FULL_TURN = 4;
  /* Framing belongs to one photo more often than not, so it is not checked until the user asks. */
  var OFF_BY_DEFAULT = ['crop', 'geometry'];

  /* One setting of a slider group: a slider with the sliders that only refine it. */
  function sliderItems(group) {
    return HC.ADJ.filter(function (a) { return a.group === group && !a.sub; }).map(function (a) {
      return { id: a.id, label: a.label, keys: HC.ADJ.filter(function (x) { return x.id === a.id || x.sub === a.id; }).map(function (x) { return x.id; }) };
    });
  }
  function label(group) { return HC.GROUPS.filter(function (g) { return g.id === group; })[0].label; }

  var GROUPS = [
    { id: 'crop', label: 'Crop', items: [{ id: 'cropFrame', label: 'Crop frame' }, { id: 'angle', label: 'Straighten' }] },
    { id: 'light', label: label('light'), items: sliderItems('light') },
    { id: 'colour', label: label('colour'), items: sliderItems('colour').concat([{ id: 'bw', label: 'Black and white', keys: ['bw'] }]) },
    { id: 'effects', label: label('effects'), items: sliderItems('effects') },
    { id: 'detail', label: label('detail'), items: sliderItems('detail') },
    { id: 'geometry', label: 'Geometry', items: [{ id: 'turns', label: 'Rotate' }, { id: 'flip', label: 'Flip' }] }
  ];

  function group(id) { return GROUPS.filter(function (g) { return g.id === id; })[0]; }
  function each(fn) { GROUPS.forEach(function (g) { g.items.forEach(function (it) { fn(it, g); }); }); }
  function select(test) { var sel = {}; each(function (it, g) { sel[it.id] = !!test(it, g); }); return sel; }

  /* True when the setting differs from an unedited photo. */
  function modified(it, s, sample) {
    var n = HC.neutral(sample), d = geo.oriented(sample, s), c = s.crop;
    if (it.keys) { return it.keys.some(function (k) { return s[k] !== n[k]; }); }
    if (it.id === 'cropFrame') { return Math.abs(c.w - d[0]) > HALF_PX || Math.abs(c.h - d[1]) > HALF_PX || Math.abs(c.cx) > HALF_PX || Math.abs(c.cy) > HALF_PX; }
    return s[it.id] !== n[it.id];
  }

  /* The selection a user starts with, before they have chosen one. */
  function defaults() { return select(function (it, g) { return OFF_BY_DEFAULT.indexOf(g.id) < 0; }); }

  /* The selection of a preset of the Select list: all, modified or none. */
  function preset(name, s, sample) {
    return select(function (it) { return name === 'all' || (name === 'modified' && modified(it, s, sample)); });
  }

  /* The preset a selection equals, or custom. */
  function presetOf(sel, s, sample) {
    return ['all', 'none', 'modified'].filter(function (name) {
      var p = preset(name, s, sample);
      return Object.keys(p).every(function (k) { return p[k] === !!sel[k]; });
    })[0] || 'custom';
  }

  function count(sel, g) { return g.items.filter(function (it) { return sel[it.id]; }).length; }
  function total(sel) { return GROUPS.reduce(function (n, g) { return n + count(sel, g); }, 0); }
  /* The tri-state of a group's checkbox. */
  function state(sel, g) { var n = count(sel, g); return n === 0 ? 'none' : n === g.items.length ? 'all' : 'some'; }
  /* Checks the whole group, or clears it when all of it was checked. */
  function toggleGroup(sel, g) { var on = state(sel, g) !== 'all'; g.items.forEach(function (it) { sel[it.id] = on; }); }

  /* What Copy keeps: the source's settings, the size they belong to, and what is checked. */
  function take(s, sample, sel) {
    return { from: sample.name, size: geo.oriented(sample, s), state: JSON.parse(JSON.stringify(s)), sel: JSON.parse(JSON.stringify(sel)), count: total(sel) };
  }

  /* Puts the checked settings on another photo's settings. A crop travels as a share of the photo and is fitted so it never leaves it. */
  function apply(t, sample, clip) {
    var src = clip.state, sel = clip.sel, d, i, c = src.crop;
    each(function (it) { if (it.keys && sel[it.id]) { it.keys.forEach(function (k) { t[k] = src[k]; }); } });
    for (i = 0; sel.turns && t.turns !== src.turns && i < FULL_TURN; i++) { geo.turn(t, 1); }
    if (sel.flip && t.flip !== src.flip) { geo.flip(t); }
    if (sel.angle) { t.angle = src.angle; }
    d = geo.oriented(sample, t);
    if (sel.cropFrame) { t.crop = { cx: c.cx * d[0] / clip.size[0], cy: c.cy * d[1] / clip.size[1], w: c.w * d[0] / clip.size[0], h: c.h * d[1] / clip.size[1] }; }
    if (sel.cropFrame || sel.angle || sel.turns || sel.flip) { t.crop = geo.fit(t.crop, t.angle, d[0], d[1]); }
    return t;
  }

  HC.copy = { GROUPS: GROUPS, group: group, modified: modified, defaults: defaults, preset: preset, presetOf: presetOf, count: count, total: total, state: state, toggleGroup: toggleGroup, take: take, apply: apply };
}());
