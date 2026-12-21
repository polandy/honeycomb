/* SPDX-FileCopyrightText: 2026 honeycomb contributors */
/* SPDX-License-Identifier: AGPL-3.0-or-later */
/* Tooltip bubbles for every control: after a short hover with a mouse, on keyboard focus, and on a long press with a finger, which then does not activate the control. Timings follow docs/dev/design-concept.md. */
(function () {
  'use strict';
  var HOVER_MS = 400, PRESS_MS = 500, LINGER_MS = 1500, MOVE_PX = 10, GAP = 8, EDGE = 4;
  var CONTROLS = '[data-tip], button, [role="tab"], select, input';
  /* Controls whose own gesture is a hold or a drag keep that gesture on touch; they carry a visible label. */
  var HOLDS = '[data-hold], input[type="range"]';
  var tip, timer = 0, lingerTimer = 0, owner = null, press = null, swallow = false;

  function control(target) { return target && target.closest ? target.closest(CONTROLS) : null; }
  function words(el) { return el.dataset.tip || el.getAttribute('aria-label') || el.textContent.trim(); }

  function hide() {
    window.clearTimeout(timer); window.clearTimeout(lingerTimer);
    if (!owner) { return; }
    owner.removeAttribute('aria-describedby'); owner = null;
    tip.removeAttribute('data-open');
    if (tip.hidePopover) { tip.hidePopover(); } else { tip.hidden = true; }
  }

  function show(el, how) {
    var text = words(el), r, w, h, left, top, below;
    hide();
    if (!text || !el.isConnected) { return; }
    tip.firstChild.textContent = text;
    /* A popover is drawn above an open dialog; showing it again raises it above a dialog opened since. */
    if (tip.showPopover) { tip.showPopover(); } else { tip.hidden = false; }
    r = el.getBoundingClientRect(); w = tip.offsetWidth; h = tip.offsetHeight;
    below = r.top - GAP - h < EDGE;
    top = below ? r.bottom + GAP : r.top - GAP - h;
    left = Math.min(window.innerWidth - w - EDGE, Math.max(EDGE, r.left + r.width / 2 - w / 2));
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
    tip.style.setProperty('--arrow', Math.min(w - 12, Math.max(12, r.left + r.width / 2 - left)) + 'px');
    tip.dataset.side = below ? 'below' : 'above'; tip.dataset.open = how;
    owner = el; el.setAttribute('aria-describedby', tip.id);
  }

  function cancelPress() { window.clearTimeout(timer); press = null; }

  function wire() {
    tip = document.createElement('div');
    tip.id = 'tip'; tip.className = 'tip'; tip.setAttribute('role', 'tooltip'); tip.appendChild(document.createTextNode(''));
    if (tip.showPopover) { tip.setAttribute('popover', 'manual'); } else { tip.hidden = true; }
    document.body.appendChild(tip);

    document.addEventListener('pointerover', function (e) {
      var el = e.pointerType === 'mouse' ? control(e.target) : null;
      if (e.pointerType !== 'mouse' || el === owner) { return; }
      hide();
      if (el) { timer = window.setTimeout(function () { show(el, 'hover'); }, HOVER_MS); }
    }, true);
    document.addEventListener('pointerout', function (e) {
      if (e.pointerType === 'mouse' && !control(e.relatedTarget)) { hide(); }
    }, true);
    document.addEventListener('pointerdown', function (e) {
      var el = control(e.target);
      swallow = false; hide();
      if (e.pointerType === 'mouse' || !el || el.matches(HOLDS)) { return; }
      press = { el: el, x: e.clientX, y: e.clientY, shown: false };
      timer = window.setTimeout(function () { if (press) { press.shown = true; show(press.el, 'press'); } }, PRESS_MS);
    }, true);
    document.addEventListener('pointermove', function (e) {
      if (press && !press.shown && Math.hypot(e.clientX - press.x, e.clientY - press.y) > MOVE_PX) { cancelPress(); }
    }, true);
    ['pointerup', 'pointercancel'].forEach(function (name) {
      document.addEventListener(name, function () {
        var shown = press && press.shown;
        cancelPress();
        /* The press that showed the bubble must not also press the control. */
        if (shown) { swallow = true; lingerTimer = window.setTimeout(hide, LINGER_MS); }
      }, true);
    });
    document.addEventListener('click', function (e) {
      if (swallow) { swallow = false; e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    document.addEventListener('contextmenu', function (e) {
      if (press || swallow) { e.preventDefault(); }
    }, true);
    document.addEventListener('focusin', function (e) {
      var el = control(e.target);
      if (el && el.matches(':focus-visible') && !press && !swallow) { show(el, 'focus'); }
    });
    document.addEventListener('focusout', hide);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && owner) { hide(); e.preventDefault(); e.stopImmediatePropagation(); }
    }, true);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
  }

  if (document.readyState === 'loading') { document.addEventListener('DOMContentLoaded', wire); } else { wire(); }
}());
