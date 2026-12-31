/*
 * Injected into every HTML response by proxy/server.js.
 * Runs INSIDE the dashboard frame (same origin as the proxy), so it can see
 * Home Assistant's DOM including web-component shadow roots.
 *
 * ES5 only. Arrow keys move REAL DOM FOCUS between dashboard cards, OK clicks
 * the focused card. No pointer is drawn and the mouse cursor is hidden.
 */
(function () {
  'use strict';

  /* TV only: this file is also registered as a normal Lovelace resource, so
     without this guard it hid the mouse cursor and the Menu button in every
     desktop/mobile browser. Samsung Tizen TVs only. */
  /* Also the Android TV projector: the Companion app (no touchscreen) gets the same
     remote/focus navigation. localStorage ha_tv_nav=1 forces it on, =0 forces it off. */
  var ua = navigator.userAgent;
  var forced = null;
  try { forced = localStorage.getItem('ha_tv_nav'); } catch (e) {}
  var androidTvApp = /Android/i.test(ua) && /HomeAssistant/i.test(ua) && !(navigator.maxTouchPoints > 0);
  if (forced === '0' || (forced !== '1' && !/Tizen|SMART-?TV/i.test(ua) && !androidTvApp)) {
    return;
  }

  if (window.__haTvNavInstalled) {
    return;
  }
  window.__haTvNavInstalled = true;

  /* Generic HA cards, common custom cards, AND the div.card tiles used by the
     Aether Opaline dashboard (its whole UI is one custom element with its cards
     rendered as div.card inside a shadow root). The large title-row weather
     panel (div.wx) is deliberately NOT a focus stop. */
  var CARD_SELECTOR = 'ha-card,ha-tile,button-card,ha-button-card,' +
    'apexcharts-card,mini-graph-card,battery-states-card,weather-card,' +
    'ha-entities-card,ha-glance-card,ha-thermostat-card,' +
    'div.card,[data-ha-tv-card]';

  /* Buttons and links, including Aether Opaline's .tap buttons, its top navigation
     <a> room links, and the weather ticker button. */
  var CONTROL_SELECTOR = 'a,area[href],button,input:not([type=hidden]),select,textarea,' +
    '[tabindex],[role=button],[role=link],[role=checkbox],[role=switch],' +
    '[class~=tap],ha-button,mwc-button,paper-button,ha-icon-button,ha-switch,' +
    'ha-slider,ha-textfield,ha-select,ha-checkbox,ha-control-button,' +
    'ha-formfield,ha-expansion-panel,ha-list-item-button';

  /* Clickable divs inside Aether Opaline popups that are not buttons: pill tabs (.pt),
     camera thumbnail (.camt), media seek bar (.seek), icon picker (.ipick),
     close buttons. Range inputs (input.ls) are already covered by 'input'. */
  var MODAL_EXTRA_SELECTOR = '.pt,.camt,.seek,.ipick,[data-close],button.back';

  var FOCUS_SELECTOR = CARD_SELECTOR + ',' + CONTROL_SELECTOR;

  /* A slightly larger single gray ring. Negative offset keeps it INSIDE the
     element so the top edge is not clipped by the dashboard's overflow rules. */
  var RING_OUTLINE = '4px solid rgba(190,198,206,0.95)';
  var TOP_RING_OUTLINE = '6px solid #ffffff';
  var RING_OFFSET = '-4px';
  var TOP_RING_OFFSET = '-6px';

  var cursorCss = '* { cursor: none !important; box-shadow: none !important; text-shadow: none !important;' +
    'backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }' +
    'html, body { cursor: none !important; }' +
    '*:focus { outline: none !important; }' +
    'button[aria-label="Menu"] { display: none !important; }' +
    '[data-ha-tv-focused="1"] {' +
    'outline: ' + RING_OUTLINE + ' !important;' +
    'outline-offset: ' + RING_OFFSET + ' !important;' +
    'box-shadow: none !important;' +
    '}' +
    'nav.nav a[data-ha-tv-focused="1"] {' +
    'outline: ' + TOP_RING_OUTLINE + ' !important;' +
    'outline-offset: ' + TOP_RING_OFFSET + ' !important;' +
    'background: rgba(255,255,255,0.32) !important;' +
    'border-radius: 12px !important;' +
    'box-shadow: none !important;' +
    '}';

  var current = null;
  var items = [];
  var cards = [];
  var targets = [];

  /* Document stylesheets do not cross shadow roots, so install there too. */
  function hideCursors(root) {
    try {
      if (root.__haTvCursorHidden) {
        return;
      }
      root.__haTvCursorHidden = true;
      var style = document.createElement('style');
      style.setAttribute('data-ha-tv-nav', '1');
      style.appendChild(document.createTextNode(cursorCss));
      if (root.nodeType === 11) {
        root.appendChild(style);
      } else {
        (document.head || document.documentElement).appendChild(style);
      }
    } catch (e) {}
  }

  function rectOf(element) {
    try {
      return element.getBoundingClientRect();
    } catch (e) {
      return null;
    }
  }

  function isVisible(element) {
    var r = rectOf(element);
    if (!r || r.width < 3 || r.height < 3) {
      return false;
    }
    var style = null;
    try {
      style = window.getComputedStyle(element);
    } catch (e) {
      return true;
    }
    if (!style) {
      return true;
    }
    return style.visibility !== 'hidden' && style.display !== 'none';
  }

  function matches(element, selector) {
    try {
      return element.matches ? element.matches(selector) :
        !!element.webkitMatchesSelector && element.webkitMatchesSelector(selector);
    } catch (e) {
      return false;
    }
  }

  /* Home Assistant's own chrome (sidebar, top app bar) shares the page with
     the dashboard. Skip it completely so the arrows never get trapped in the
     sidebar list; it stays visible but is not a navigation stop. */
  function insideHaChrome(element) {
    var node = element;
    var guard = 0;
    while (node && guard++ < 40) {
      if (node.nodeType === 1) {
        var tag = node.tagName;
        if (tag === 'HA-SIDEBAR' || tag === 'HA-TOP-APP-BAR' ||
            tag === 'HA-MENU-BUTTON') {
          return true;
        }
      }
      node = node.host || node.parentNode;
    }
    return false;
  }

  function addItem(element, out, cardOut) {
    if (!element || insideHaChrome(element) || out.indexOf(element) !== -1 ||
        !isVisible(element)) {
      return;
    }
    out.push(element);
    if (matches(element, CARD_SELECTOR)) {
      cardOut.push(element);
    }
  }

  function collect(root, out, cardOut) {
    hideCursors(root);
    var found;
    try {
      found = root.querySelectorAll(FOCUS_SELECTOR);
    } catch (e) {
      return;
    }
    var i;
    for (i = 0; i < found.length; i++) {
      addItem(found[i], out, cardOut);
      if (found[i].shadowRoot) {
        collect(found[i].shadowRoot, out, cardOut);
      }
    }
  }

  function walkShadows(root, out, cardOut) {
    var all;
    try {
      all = root.querySelectorAll('*');
    } catch (e) {
      return;
    }
    var i;
    for (i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) {
        collect(all[i].shadowRoot, out, cardOut);
        walkShadows(all[i].shadowRoot, out, cardOut);
      }
    }
  }

  function sortByPosition(a, b) {
    var ra = rectOf(a);
    var rb = rectOf(b);
    if (!ra) {
      return 1;
    }
    if (!rb) {
      return -1;
    }
    var dy = ra.top - rb.top;
    if (Math.abs(dy) > 12) {
      return dy;
    }
    return ra.left - rb.left;
  }

  /* The hourly strip inside the big weather panel: just the row of small sun
     icons, not the whole panel and not the big "15°" block. */
  function weatherBar() {
    var found = findAll('div.wx .wbar');
    var i;
    for (i = 0; i < found.length; i++) {
      if (isVisible(found[i])) {
        return found[i];
      }
    }
    return null;
  }

  function toggleGuestCard() {
    var found = findAll('div.card');
    var i;
    for (i = 0; i < found.length; i++) {
      if (/Toggle guest mode/.test(found[i].textContent || '')) {
        return found[i];
      }
    }
    return null;
  }

  /* The quick-action row: Lights off, 1 open, 3 notices. */
  function quickButtons() {
    var found = findAll('button.tap');
    var buttons = [];
    var i;
    for (i = 0; i < found.length; i++) {
      if (isVisible(found[i])) {
        buttons.push(found[i]);
      }
    }
    buttons.sort(sortByPosition);
    return buttons;
  }

  function attentionCard() {
    var found = findAll('div.card');
    var i;
    for (i = 0; i < found.length; i++) {
      if (/Attention|3 notices/.test(found[i].textContent || '')) {
        return found[i];
      }
    }
    return null;
  }

  /* Top room links: Left/Right activate the previous/next one, Up activates
     the link that is already current. They now get the same visible ring. */
  function inTopBar(element) {
    var node = element;
    var guard = 0;
    while (node && node.nodeType === 1 && guard++ < 20) {
      if (matches(node, 'nav.nav')) {
        return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  function findAll(selector, root, out) {
    out = out || [];
    var found;
    try {
      found = (root || document).querySelectorAll(selector);
    } catch (e) {
      return out;
    }
    var i;
    for (i = 0; i < found.length; i++) {
      out.push(found[i]);
    }
    var all = (root || document).querySelectorAll('*');
    for (i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) {
        findAll(selector, all[i].shadowRoot, out);
      }
    }
    return out;
  }

  /* Room links only — Home, Living Room, Bedroom, Office… The duplicate logo
     link is skipped so Home appears exactly once. */
  function topLinks() {
    var found = findAll('nav.nav a');
    var links = [];
    var i;
    for (i = 0; i < found.length; i++) {
      if (!matches(found[i], '.logo') && isVisible(found[i])) {
        links.push(found[i]);
      }
    }
    links.sort(sortByPosition);
    return links;
  }

  function activeTopLink(links) {
    var i;
    for (i = 0; i < links.length; i++) {
      if (matches(links[i], '.active')) {
        return links[i];
      }
    }
    return links.length ? links[0] : null;
  }

  /* Step through the room links. With no source element, start after the room
     that Home Assistant currently marks active. */
  function adjacentTopLink(from, step) {
    var links = topLinks();
    if (!links.length) {
      return null;
    }
    var index = from ? links.indexOf(from) : -1;
    if (index === -1) {
      index = links.indexOf(activeTopLink(links));
    }
    if (index === -1) {
      index = 0;
    }
    return links[(index + step + links.length) % links.length];
  }

  function deepCollect(root, out) {
    out = out || [];
    var all;
    try {
      all = root.querySelectorAll('*');
    } catch (e) {
      return out;
    }
    var i;
    for (i = 0; i < all.length; i++) {
      out.push(all[i]);
    }
    for (i = 0; i < all.length; i++) {
      if (all[i].shadowRoot) {
        deepCollect(all[i].shadowRoot, out);
      }
    }
    return out;
  }

  /* A visible popup/dialog takes over navigation while it is open. */
  function findModal() {
    var found = findAll('.popup,ha-dialog,[role=dialog],dialog,.modal,.sheet');
    var best = null;
    var bestArea = 0;
    var i;
    for (i = 0; i < found.length; i++) {
      var rect = rectOf(found[i]);
      if (!isVisible(found[i]) || !rect) {
        continue;
      }
      var area = rect.width * rect.height;
      if (area > bestArea) {
        bestArea = area;
        best = found[i];
      }
    }
    return best;
  }

  /* The ticker text above Lights off / 1 open / 3 notices is not a stop. */
  function insideTicker(element) {
    var node = element;
    var guard = 0;
    while (node && node.nodeType === 1 && guard++ < 20) {
      if (matches(node, 'button.tk') || matches(node, '.ticker')) {
        return true;
      }
      node = node.parentNode;
    }
    return false;
  }

  /* Sub-buttons inside a card (colours, 25/50/75, etc.) are intentionally not
     separate navigation stops. Exception: graph/energy/statistics cards have
     useful controls (compare, calendar, prev/next, day/month/year). */
  function isChartCard(el) {
    if (!el || el.nodeType !== 1) return false;
    var tag = (el.tagName || '').toLowerCase();
    if (/energy|chart|graph|statistic/.test(tag)) return true;
    if (matches(el, 'apexcharts-card,mini-graph-card,statistics-chart,hcn-energy-chart')) return true;
    return false;
  }
  function insideCard(element) {
    var node = element ? element.parentNode : null;
    var guard = 0;
    while (node && guard < 20) {
      if (node.nodeType === 1 && matches(node, CARD_SELECTOR)) {
        if (isChartCard(node)) return false;
        return true;
      }
      node = node.host || node.parentNode;
      guard++;
    }
    return false;
  }

  function refresh() {
    items = [];
    cards = [];
    targets = [];

    /* While a popup is open, only its controls are navigable. */
    var modal = findModal();
    if (modal) {
      try {
        /* the ••• menu (.pmenu) is a sibling of .popup inside .pw */
        var modalRoot = (modal.parentNode && modal.parentNode.classList &&
          modal.parentNode.classList.contains('pw')) ? modal.parentNode : modal;
        var modalEls = deepCollect(modalRoot, []);
        var modalTargets = [];
        var k;
        for (k = 0; k < modalEls.length; k++) {
          if ((matches(modalEls[k], CONTROL_SELECTOR) ||
               matches(modalEls[k], MODAL_EXTRA_SELECTOR)) &&
              isVisible(modalEls[k])) {
            modalTargets.push(modalEls[k]);
          }
        }
        modalTargets.sort(sortByPosition);
        items = modalTargets;
        targets = modalTargets;
      } catch (e) {}
      return;
    }

    try {
      collect(document, items, cards);
      walkShadows(document, items, cards);
      /* Drop wrapper elements that only contain other cards, so the first
         arrow press lands on a real visible tile rather than an outer shell. */
      var innermost = [];
      var i;
      var j;
      var nested;
      for (i = 0; i < cards.length; i++) {
        nested = false;
        for (j = 0; j < cards.length; j++) {
          if (i !== j && cards[i].contains && cards[i].contains(cards[j])) {
            nested = true;
            break;
          }
        }
        if (!nested) {
          innermost.push(cards[i]);
        }
      }
      cards = innermost;
      items.sort(sortByPosition);
      cards.sort(sortByPosition);

      /* Cards plus every visible control, in reading order. This lets the
         arrows reach room links, quick buttons and the weather ticker as well
         as the big cards. */
      var controls = [];
      for (i = 0; i < items.length; i++) {
        if (cards.indexOf(items[i]) === -1 &&
            matches(items[i], CONTROL_SELECTOR) &&
            !insideCard(items[i]) &&
            !insideTicker(items[i]) &&
            !matches(items[i], 'button[aria-label="Menu"]')) {
          controls.push(items[i]);
        }
      }
      targets = cards.concat(controls);
      targets.sort(sortByPosition);
    } catch (e) {
      items = [];
      cards = [];
      targets = [];
    }
  }

  function pool() {
    return targets.length ? targets : items;
  }

  function activeDeep() {
    var element = document.activeElement;
    var guard = 0;
    while (element && element.shadowRoot && element.shadowRoot.activeElement && guard < 12) {
      element = element.shadowRoot.activeElement;
      guard++;
    }
    return element;
  }

  function restoreStyle(element) {
    if (!element) {
      return;
    }
    try {
      element.removeAttribute('data-ha-tv-focused');
    } catch (e) {}
    if (!element.__haTvOldStyle) {
      return;
    }
    var old = element.__haTvOldStyle;
    try {
      if (old.outline) {
        element.style.setProperty('outline', old.outline, old.outlinePriority || '');
      } else {
        element.style.removeProperty('outline');
      }
      if (old.outlineOffset) {
        element.style.setProperty('outline-offset', old.outlineOffset,
          old.outlineOffsetPriority || '');
      } else {
        element.style.removeProperty('outline-offset');
      }
    } catch (e) {}
    element.__haTvOldStyle = null;
  }

  function applyFocus(element) {
    if (!element) {
      return;
    }
    if (current && current !== element) {
      restoreStyle(current);
    }
    current = element;
    window.__haTvNavCurrent = element;
    try {
      if (element.tabIndex < 0) {
        element.tabIndex = 0;
      }
    } catch (e) {}
    if (!element.__haTvOldStyle) {
      element.__haTvOldStyle = {
        outline: element.style.getPropertyValue('outline'),
        outlinePriority: element.style.getPropertyPriority('outline'),
        outlineOffset: element.style.getPropertyValue('outline-offset'),
        outlineOffsetPriority: element.style.getPropertyPriority('outline-offset')
      };
    }
    try {
      var topBar = inTopBar(element);
      element.style.setProperty('outline',
        topBar ? TOP_RING_OUTLINE : RING_OUTLINE, 'important');
      element.style.setProperty('outline-offset',
        topBar ? TOP_RING_OFFSET : RING_OFFSET, 'important');
      element.style.cursor = 'none';
      element.setAttribute('data-ha-tv-focused', '1');
    } catch (e) {}
    try {
      element.focus();
    } catch (e) {}
  }

  /* Move focus into a modal as soon as it opens. */
  function focusModalIfOpen() {
    if (!findModal()) {
      return;
    }
    refresh();
    if (targets.length) {
      applyFocus(targets[0]);
    }
  }

  function centre(rect) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  }

  /* Prefer a real card above the current one (for example Main door -> the
     15° Sunny card) before falling back to the top room bar. */
  function nearestCardAbove(element) {
    refresh();
    var from = rectOf(element);
    if (!from) {
      return null;
    }
    var origin = centre(from);
    var best = null;
    var bestScore = 1e9;
    var i;
    for (i = 0; i < cards.length; i++) {
      if (cards[i] === element) {
        continue;
      }
      var rect = rectOf(cards[i]);
      if (!rect) {
        continue;
      }
      var point = centre(rect);
      var forward = origin.y - point.y;
      if (forward <= 2) {
        continue;
      }
      var score = forward + Math.abs(point.x - origin.x) * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = cards[i];
      }
    }
    return best;
  }

  function nearestInDirection(list, direction, index, horizontal) {
    var from = rectOf(list[index]);
    if (!from) {
      return null;
    }
    var origin = centre(from);
    var best = null;
    var bestScore = 1e9;
    var i;
    for (i = 0; i < list.length; i++) {
      if (i === index) {
        continue;
      }
      var rect = rectOf(list[i]);
      if (!rect) {
        continue;
      }
      var point = centre(rect);
      var forward;
      var sideways;
      if (horizontal) {
        forward = direction === 37 ? (origin.x - point.x) : (point.x - origin.x);
        sideways = Math.abs(point.y - origin.y);
      } else {
        forward = direction === 38 ? (origin.y - point.y) : (point.y - origin.y);
        sideways = Math.abs(point.x - origin.x);
      }
      if (forward <= 2) {
        continue;
      }
      var score = forward + sideways * 2.2;
      if (score < bestScore) {
        bestScore = score;
        best = list[i];
      }
    }
    return best;
  }

  function move(direction) {
    refresh();
    var list = pool();
    /* Left/Right always travel card-to-card, even when the current card has
       small sub-buttons. Up/Down can still reach standalone controls. */
    var horizontal = (direction === 37 || direction === 39);
    if (horizontal && current && matches(current, CARD_SELECTOR) && cards.length) {
      list = cards;
    }
    if (!list.length) {
      return;
    }
    var index = list.indexOf(current);
    if (index === -1) {
      var active = activeDeep();
      index = list.indexOf(active);
      if (index !== -1) {
        current = active;
      }
    }
    if (index === -1) {
      applyFocus(list[0]);
      return;
    }
    var target = nearestInDirection(list, direction, index, horizontal);
    if (!target) {
      /* Nothing further in that direction: continue with the next item in
         reading order (so Left from the first card reaches the weather card). */
      target = list[(index + 1 + list.length) % list.length];
    }
    applyFocus(target);
    try {
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    } catch (e) {
      try { target.scrollIntoView(); } catch (e2) {}
    }
  }

  function activate(element) {
    var target = element || current;
    if (!target) {
      return;
    }
    var tag = target.tagName ? target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea') {
      submitCurrentForm(target);
      return;
    }
    var clicked = false;
    try {
      if (typeof target.click === 'function') {
        target.click();
        clicked = true;
      }
    } catch (e) {}
    if (!clicked) {
      try {
        var event = document.createEvent('MouseEvents');
        event.initMouseEvent('click', true, true, window, 1, 0, 0, 0, 0,
          false, false, false, false, 0, null);
        target.dispatchEvent(event);
      } catch (e2) {}
    }
    setTimeout(function () {
      focusModalIfOpen();
    }, 50);
  }

  function submitCurrentForm(element) {
    var form = null;
    try { form = element.form; } catch (e) {}
    if (!form) {
      return;
    }
    var candidates = form.querySelectorAll('button,[type=submit],mwc-button,ha-button');
    var i;
    for (i = 0; i < candidates.length; i++) {
      try {
        if (candidates[i].type !== 'button') {
          candidates[i].click();
          return;
        }
      } catch (e) {}
    }
    try { form.submit(); } catch (e2) {}
  }

  function closeModal() {
    var modal = findModal();
    if (!modal) return false;
    /* Aether Opaline popups: the in-popup back arrow steps back one view, otherwise
       the X ([data-close]), otherwise a click on the dim overlay. */
    try {
      var hb = modal.querySelector('button.back');
      if (hb && isVisible(hb)) { hb.click(); return true; }
      var dc = modal.querySelector('[data-close]');
      if (dc) { dc.click(); return true; }
      var ov = modal.parentNode;
      while (ov && ov.nodeType === 1 && !(ov.classList && ov.classList.contains('overlay'))) {
        ov = ov.parentNode;
      }
      if (ov && ov.nodeType === 1) {
        var ce = document.createEvent('MouseEvents');
        ce.initMouseEvent('click', true, true, window, 1, 0, 0, 0, 0,
          false, false, false, false, 0, null);
        ov.dispatchEvent(ce);
        return true;
      }
    } catch (eh) {}
    // Try common close buttons inside the modal
    var sels = [
      'ha-icon-button[aria-label="Close"]',
      'ha-icon-button[title="Close"]',
      'button[aria-label="Close"]',
      'mwc-icon-button[title="Close"]',
      '[data-dialog="close"]',
      '.close',
      'ha-dialog-header ha-icon-button'
    ];
    var i, btn;
    for (i = 0; i < sels.length; i++) {
      try {
        btn = modal.querySelector(sels[i]);
        if (btn && isVisible(btn)) { btn.click(); return true; }
      } catch (e) {}
    }
    // Try inside shadow roots of the modal
    var all = deepCollect(modal, []);
    for (i = 0; i < all.length; i++) {
      try {
        if (matches(all[i], 'ha-icon-button,button,mwc-icon-button') && isVisible(all[i])) {
          var label = ((all[i].getAttribute('aria-label')||'') + ' ' + (all[i].getAttribute('title')||'') + ' ' + (all[i].textContent||'')).toLowerCase();
          if (/close|dismiss|cancel|back/.test(label)) { all[i].click(); return true; }
        }
      } catch (e) {}
    }
    // Fallback: Escape then history.back
    try {
      var esc = document.createEvent('KeyboardEvent');
      esc.initKeyboardEvent('keydown', true, true, window, 'Escape', 0, false, false, false, false);
      modal.dispatchEvent(esc);
    } catch (e2) {}
    try { window.history.back(); } catch (e3) {}
    return true;
  }

  function goBack() {
    try {
      if (window.parent && window.parent !== window) {
        window.parent.__haTvBackStamp = new Date().getTime();
      }
    } catch (e) {}
    try {
      if (window.history && window.history.length > 1) {
        window.history.back();
      }
    } catch (e2) {}
  }

  /* A short OK clicks the focused item. Holding OK for just over half a second
     fires the card's "hold" action (its detail/more-info view). We synthesise
     pointerdown/pointerup because the Aether Opaline dashboard's press directive uses
     those events for tap vs hold. */
  var enterTimer = null;
  var enterTarget = null;

  function firePointer(element, type) {
    if (!element) {
      return;
    }
    try {
      var event = document.createEvent('MouseEvents');
      event.initMouseEvent(type, true, true, window, 1, 0, 0, 0, 0,
        false, false, false, false, 0, null);
      element.dispatchEvent(event);
    } catch (e) {}
  }

  function onKeyUp(event) {
    var code = event.keyCode || event.which;
    var keyName = event.key || '';
    if (!code && (keyName === 'Enter' || keyName === 'Ok' || keyName === 'OK')) {
      code = 13;
    }
    if (code !== 13) {
      return;
    }
    event.preventDefault();
    event.stopPropagation();
    if (enterTimer) {
      clearTimeout(enterTimer);
      enterTimer = null;
      firePointer(enterTarget, 'pointerup');
      activate(enterTarget);
    }
    enterTarget = null;
  }

  function onKeyDown(event) {
    var code = event.keyCode || event.which;
    var keyName = event.key || '';
    if (!code) {
      if (keyName === 'Enter' || keyName === 'Ok' || keyName === 'OK') {
        code = 13;
      } else if (keyName === 'ArrowLeft' || keyName === 'Left') {
        code = 37;
      } else if (keyName === 'ArrowUp' || keyName === 'Up') {
        code = 38;
      } else if (keyName === 'ArrowRight' || keyName === 'Right') {
        code = 39;
      } else if (keyName === 'ArrowDown' || keyName === 'Down') {
        code = 40;
      }
    }
    if (code === 10009 || code === 461 || code === 27 || code === 8) {
      event.preventDefault();
      event.stopPropagation();
      if (findModal()) {
        closeModal();
      } else {
        goBack();
      }
      return;
    }
    if ((code === 37 || code === 39) && current && matches(current, 'input[type=range]')) {
      /* Left/Right change a focused range slider (popup brightness etc.). */
      event.preventDefault();
      event.stopPropagation();
      try {
        var mn = parseFloat(current.min || '0'), mx = parseFloat(current.max || '100');
        var st = parseFloat(current.step) || Math.max(1, Math.round((mx - mn) / 20));
        var step = Math.max(st, Math.round((mx - mn) / 20 / st) * st);
        var nv = Math.max(mn, Math.min(mx, parseFloat(current.value) + (code === 39 ? step : -step)));
        current.value = String(nv);
        current.dispatchEvent(new Event('input', { bubbles: true }));
        current.dispatchEvent(new Event('change', { bubbles: true }));
      } catch (er) {}
      return;
    }
    if (code === 37 || code === 38 || code === 39 || code === 40) {
      event.preventDefault();
      event.stopPropagation();
      /* Up from the Attention card focuses the quick-action row. */
      if (code === 38 && current && current === attentionCard()) {
        var quick = quickButtons();
        if (quick.length) {
          applyFocus(quick[0]);
          return;
        }
      }
      /* Up from Toggle guest mode focuses only the hourly sun-icon strip. */
      if (code === 38 && current && matches(current, 'div.card') &&
          /Toggle guest mode/.test(current.textContent || '')) {
        var bar = weatherBar();
        if (bar) {
          applyFocus(bar);
          return;
        }
      }
      /* The hourly strip is a transient stop: Down returns to the toggle card,
         Up goes to the room bar, Left/Right stay put. */
      if (current && matches(current, 'div.wx .wbar')) {
        if (code === 40) {
          var toggle = toggleGuestCard();
          if (toggle) {
            applyFocus(toggle);
          }
          return;
        }
        if (code === 38) {
          var barRoom = activeTopLink(topLinks());
          if (barRoom) {
            applyFocus(barRoom);
            activate(barRoom);
          }
          return;
        }
        return;
      }
      /* On the top bar, Left/Right actually activate the neighbouring room
         link. */
      if ((code === 37 || code === 39) && current && inTopBar(current)) {
        var room = adjacentTopLink(current, code === 39 ? 1 : -1);
        if (room) {
          applyFocus(room);
          activate(room);
        }
        return;
      }
      /* Up first moves to a card directly above (Main door -> 15° Sunny).
         Only when there is no card above do we activate the room link that is
         already current/active — not the neighbouring one. */
      if (code === 38 && current) {
        if (inTopBar(current)) {
          applyFocus(current);
          activate(current);
          return;
        }
        if (matches(current, CARD_SELECTOR)) {
          var above = nearestCardAbove(current);
          if (above) {
            applyFocus(above);
            return;
          }
          var focusedRoom = activeTopLink(topLinks());
          if (focusedRoom) {
            applyFocus(focusedRoom);
            activate(focusedRoom);
            return;
          }
        }
      }
      move(code);
      return;
    }
    if (code === 9) {
      event.preventDefault();
      event.stopPropagation();
      move(event.shiftKey ? 37 : 39);
      return;
    }
    if (code === 13) {
      var tag = current ? current.tagName : '';
      if (tag && tag.toLowerCase() === 'textarea') {
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || enterTimer) {
        return;
      }
      enterTarget = current;
      firePointer(enterTarget, 'pointerdown');
      enterTimer = setTimeout(function () {
        enterTimer = null;
        firePointer(enterTarget, 'pointerup');
        enterTarget = null;
        setTimeout(function () {
          focusModalIfOpen();
        }, 50);
      }, 560);
    }
  }

  function isAttached(element) {
    var node = element;
    var guard = 0;
    while (node && guard < 40) {
      if (node === document || node === document.documentElement) {
        return true;
      }
      node = node.host || node.parentNode;
      guard++;
    }
    return false;
  }

  /* Used by the TV renderer's Back button: closes an open modal first. */
  window.__haTvNavBack = function () {
    if (findModal()) { closeModal(); return true; }
    return false;
  };

  function init() {
    installCursorSuppression();
    /* page background (static dithered gradient) is set by the TV renderer's injected CSS */
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    setInterval(function () {
      /* Recover when the focused element is gone or was one of HA's own
         sidebar controls (for example before the dashboard finished loading). */
      if (current && isAttached(current) && !insideHaChrome(current)) {
        return;
      }
      refresh();
      /* Start on the first dashboard tile (Attention), not a header button or
         the large weather panel above it. Wait until a tile exists rather than
         grabbing whatever focusable element happens to be on the page. */
      var start = [];
      var i;
      for (i = 0; i < cards.length; i++) {
        if (matches(cards[i], 'div.card')) {
          start.push(cards[i]);
        }
      }
      if (!start.length) {
        start = cards;
      }
      if (!start.length) {
        return;
      }
      applyFocus(start[0]);
    }, 500);
  }

  function installCursorSuppression() {
    try {
      var style = document.createElement('style');
      style.setAttribute('data-ha-tv-nav', '1');
      style.appendChild(document.createTextNode(cursorCss));
      (document.head || document.documentElement).appendChild(style);
    } catch (e) {}
    try {
      document.documentElement.style.cursor = 'none';
      document.body.style.cursor = 'none';
    } catch (e2) {}
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
}());
