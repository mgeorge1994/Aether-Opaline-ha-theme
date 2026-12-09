/* Aether Opaline extras (auto room + confirm before turning off the circuit breaker). Auto room: opens the room tab that matches what is happening.
 * Runs only on the Aether Opaline dashboard (/aether-opaline). It picks the device-defined room once when you open (or return to) the dashboard,
 * then leaves you alone: browsing by hand and closing a card popup never yank you back. Only two things re-assert the device room:
 * leaving and re-entering the dashboard, or sitting over 2 minutes on a page the devices disagree with.
 * Priority: Bathroom (door closed + phone in use) > Living room (TV on) > Bedroom (projector / sexy time / morning light) > Office (worktime) > Home. */
(() => {
  const DASH = '/aether-opaline';
  window.__hcnAutoRoom = true;
  const ROOM = { bathroom: '#/bathroom', living: '#/living-room', bedroom: '#/bedroom', office: '#/office', home: '#/' };
  const STALE_MS = 120000;                                    // 2 min on a "wrong" page before auto-switching
  const HASH2ROOM = { '#/bathroom': 'bathroom', '#/living-room': 'living', '#/bedroom': 'bedroom', '#/office': 'office' };
  const currentRoom = () => HASH2ROOM[location.hash] || 'home';
  const findAetherOpaline = () => {
    const walk = (root) => { for (const n of root.querySelectorAll('*')) { if (n.localName === 'aether-opaline') return n; if (n.shadowRoot) { const f = walk(n.shadowRoot); if (f) return f; } } return null; };
    return walk(document);
  };
  const NAME = { bathroom: 'Bathroom', living: 'Living room', bedroom: 'Bedroom', office: 'Office', home: 'Home' };
  const ICON = { bathroom: '🛁', living: '📺', bedroom: '🛏️', office: '💻', home: '🏠' };
  const MORNING = [6, 10];                                   // hours: bedroom lights on in this window count as "morning light"
  const BEDROOM_LIGHTS = ['light.bed_light', 'light.bedroom_bedroom_wall'];
  const MIN_LOADING = 900, MAX_LOADING = 6000;               // ms to wait for states before picking the room (at least / at most)
  const on = (h, id, ...off) => { const s = h.states[id]; return !!s && !['off', 'unavailable', 'unknown', ...off].includes(s.state); };

  // Which rules apply right now. Returns { room }.
  function target(h) {
    // Someone is in the bathroom: door closed, phone screen on, not in guest mode
    const bath = h.states['binary_sensor.bathroom_door']?.state === 'off' && h.states['binary_sensor.s22_interactive']?.state === 'on' &&
      h.states['input_boolean.is_guest']?.state !== 'on';
    const tv = on(h, 'media_player.the_smart_tv') || h.states['remote.the_smart_tv']?.state === 'on';
    if (bath) return { room: 'bathroom' };
    if (tv) return { room: 'living' };
    const hr = new Date().getHours();
    const morningLight = hr >= MORNING[0] && hr < MORNING[1] && BEDROOM_LIGHTS.some((l) => on(h, l));
    if (on(h, 'media_player.projector_2') || h.states['remote.projector']?.state === 'on' ||
        h.states['input_boolean.is_sexy_time']?.state === 'on' || morningLight) return { room: 'bedroom' };
    if (h.states['input_boolean.is_worktime']?.state === 'on') return { room: 'office' };
    return { room: 'home' };
  }

  const go = (room) => {
    if (location.hash !== ROOM[room] && !(room === 'home' && (location.hash === '' || location.hash === '#'))) location.hash = ROOM[room];
  };

  let since = 0, entered = false, wrongSince = 0;
  setInterval(() => {
    if (!location.pathname.startsWith(DASH)) { since = 0; entered = false; wrongSince = 0; return; }
    if (!since) since = Date.now();
    const h = document.querySelector('home-assistant')?.hass;
    const ready = !!(h && h.states && h.states['binary_sensor.bathroom_door']);
    const age = Date.now() - since;
    // 1. First paint after opening / returning to the dashboard: wait for states, then go to the device-defined room.
    if (!entered) {
      if ((!ready || age < MIN_LOADING) && age < MAX_LOADING) return;
      if (!h || !h.states) return;
      entered = true; wrongSince = 0;
      go(target(h).room);
      window.__hcnRoomPicked = true;            // Aether Opaline's first-load spinner waits for this
      return;
    }
    if (!h || !h.states) return;
    const want = target(h).room;
    if (currentRoom() === want) { wrongSince = 0; return; }      // already where the devices say — leave the user alone
    const el = findAetherOpaline();
    if ((el && el.popup) || el?.__doorModal) { wrongSince = 0; return; }   // popup / door modal open: pause the stale clock
    if (!wrongSince) wrongSince = Date.now();
    if (Date.now() - wrongSince >= STALE_MS) { wrongSince = 0; go(want); }
  }, 400);
})();

/* "Are you sure?" before turning a guarded switch off from Aether Opaline (card, popup, quick action).
 * Wraps Aether Opaline's own service-call method at runtime, so the vendor file stays untouched. */
(() => {
  // entity -> what to ask, and when. `when: 'on'` asks before turning it OFF, `when: 'off'` asks before turning it ON.
  const GUARD = {
    'switch.entryway_circuit_breaker_switch': { name: 'Circuit breaker', when: 'on', text: 'Are you sure? This switches off the power on this circuit.' },
  };

  function ask(title, text, okLabel) {
    return new Promise((resolve) => {
      const el = document.createElement('div');
      el.style.cssText = 'position:fixed;inset:0;z-index:2147483000;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(0,0,0,.35);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:"Hanken Grotesk",Roboto,system-ui,sans-serif';
      el.innerHTML = `<div role="alertdialog" aria-modal="true" style="width:min(380px,100%);padding:22px;border-radius:8px;color:#fff;background:rgba(255,255,255,.14);backdrop-filter:blur(20px) saturate(1.3);-webkit-backdrop-filter:blur(20px) saturate(1.3);border:1px solid rgba(255,255,255,.14);box-shadow:0 18px 50px rgba(0,0,0,.35)">
        <div data-t style="font-size:20px;font-weight:700;margin-bottom:8px"></div>
        <div data-m style="color:rgba(255,255,255,.72);line-height:1.4;margin-bottom:20px"></div>
        <div style="display:flex;gap:10px">
          <button data-r="0" style="flex:1;padding:13px;border-radius:6px;border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.10);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#fff;font:inherit;font-weight:600;cursor:pointer">Cancel</button>
          <button data-r="1" style="flex:1;padding:13px;border-radius:6px;border:1px solid rgba(255,107,125,.55);background:rgba(255,107,125,.28);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#fff;font:inherit;font-weight:700;cursor:pointer"></button>
        </div></div>`;
      el.querySelector('[data-t]').textContent = title; el.querySelector('[data-m]').textContent = text; el.querySelector('[data-r="1"]').textContent = okLabel;
      const done = (v) => { document.removeEventListener('keydown', key, true); el.remove(); resolve(v); };
      const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
      el.addEventListener('click', (e) => { const b = e.target.closest('[data-r]'); if (b) done(b.dataset.r === '1'); else if (e.target === el) done(false); });
      document.addEventListener('keydown', key, true);
      document.body.appendChild(el);
      el.querySelector('[data-r="0"]').focus();
    });
  }

  window.__hcAsk = window.__hcAsk || ask;   // same dialog for other Aether Opaline extras (e.g. the door modal's Unlock)

  customElements.whenDefined('aether-opaline').then((C) => {
    if (C.prototype.__guarded) return; C.prototype.__guarded = true;
    const orig = C.prototype.call;
    C.prototype.call = async function (domain, service, data) {
      const ids = [].concat((data && data.entity_id) || []);
      const hit = ids.find((id) => GUARD[id]);
      if (hit) {
        const g = GUARD[hit], st = this.hass?.states?.[hit]?.state;
        const turningOff = service === 'turn_off' || (service === 'toggle' && st === 'on');
        const turningOn = service === 'turn_on' || (service === 'toggle' && st === 'off');
        if ((g.when === 'on' && turningOff && st === 'on') || (g.when === 'off' && turningOn && st === 'off')) {
          const verb = g.when === 'on' ? 'Turn off' : 'Turn on';
          if (!(await ask(`${verb} ${g.name}?`, g.text, verb))) return;
        }
      }
      return orig.call(this, domain, service, data);
    };
  });
})();

/* Desktop: show the cards wrapped underneath each other (like on a phone) instead of one row that scrolls sideways. */
(() => {
  const CSS = `/* Room changes: Aether Opaline slides the title and cards up from below (the up-and-down jiggle). Make every entrance a plain fade. */
  @keyframes rise{from{opacity:0}to{opacity:1}}
  @keyframes up{from{opacity:0}to{opacity:1}}
  @keyframes upT{from{opacity:0}to{opacity:1}}
  @keyframes downT{from{opacity:0}to{opacity:1}}
  /* HackTheBox background on every page: dark blue (top left) to green (bottom right); cards are blurred glass over it */
  .bg,.bg.plain,.bg.grad,.bg.out{background:linear-gradient(to bottom right,#0b1630 0%,#141d2b 35%,#1b4a4a 70%,#2f8f3a 100%) !important;animation:none !important}
  .bg::after{display:none !important}
  .strip>.card{-webkit-backdrop-filter:blur(14px);backdrop-filter:blur(14px)}
  /* Attention rows: swipe sideways to dismiss */
  .popup li.dis{touch-action:pan-y;user-select:none;-webkit-user-select:none;cursor:grab}
  @media (max-width:900px){
    /* "1fr" lets a card's text push its column wider and squeezes the neighbour (e.g. Household); minmax(0,1fr) keeps the columns equal */
    .strip{grid-template-columns:repeat(2,minmax(0,1fr)) !important}
    .strip{gap:8px !important}
    /* space between the title / notification line and the cards */
    .title{padding-bottom:38px !important}
    .strip>.card{min-width:0 !important;max-width:none !important;width:100% !important;margin:0 !important;grid-column:auto !important;justify-self:stretch !important}
    /* inside a dashboard, the card wrapper forces display:block on Aether Opaline, which beats Aether Opaline's own phone layout (a flex column).
       Without the column the card list is never limited in height, so it cannot scroll. Restore the column. */
    :host(.in-card){display:flex !important;flex-direction:column !important;height:100% !important;overflow:hidden !important;touch-action:pan-y !important}
    /* Two layers: the room title stays where it is (underneath), the card list is its own scroll layer on top of it.
       The card list covers the whole screen but starts just below the title (--hc-title-b, measured by the script below);
       scrolling up slides the cards over the title's space while the title fades out. */
    /* relative (for the layer order) would switch on Aether Opaline's desktop offsets (top:44%, left/right) - cancel them */
    .title{position:relative !important;z-index:1;top:auto !important;left:auto !important;right:auto !important;bottom:auto !important;transform:none !important}
    .strip{position:absolute !important;left:0 !important;right:0 !important;top:0 !important;bottom:0 !important;z-index:2 !important;
      flex:none !important;height:auto !important;min-height:0 !important;overflow-x:hidden !important;overflow-y:auto !important;
      overscroll-behavior:contain;-webkit-overflow-scrolling:touch;
      padding:var(--hc-title-b, 240px) var(--pad) var(--hc-botpad) !important;
      /* the empty part of the layer lets taps through to the title; the cards themselves take taps and scrolling */
      pointer-events:auto}
    /* Fades everywhere (the card list and every other page: sensors, energy, settings, ...): content fades out gradually,
       over half a card, under the top pills and above the bottom bar, so nothing sits behind either. */
    :host{--hc-top:calc(66px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));
      --hc-bot:calc(66px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)));
      --hc-botpad:calc(16px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)));--hc-fade:calc((100vw - 2 * var(--pad) - 8px) / 4);--hc-fade2:18px}          /* half a card: cards are square, two per row */
    /* Rooms: no top fade, so swiping up brings the first row right up to the top of the screen. */
    .strip{-webkit-mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot)));
      mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot)))}
    /* Pages (sensors, energy, settings, ...) work like rooms: the page title looks and sits like a room title and stays
       put (sticky) underneath, the content scrolls up over its space while the title fades out (script below). */
    .page,.settings.page{padding-top:0 !important;padding-bottom:var(--hc-botpad) !important}
    .page>.phead{position:sticky !important;top:0 !important;z-index:0 !important;
      margin:0 calc(-1 * var(--pad)) !important;padding:calc(70px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) var(--pad) 38px !important;
      background:rgba(20,20,20,.2);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px)}
    .page>.phead h1{font-size:clamp(40px,11vw,64px) !important;letter-spacing:-2px !important;margin-bottom:0 !important}
    :where(.page>:not(.phead)){position:relative;z-index:1}          /* :where = no weight, so elements that position themselves keep it */
    /* the top fade must not dim the title while it shows: a second mask layer keeps the title's band fully visible,
       weighted by the title's opacity (--hc-head-a); once the title has faded, only the soft fade is left */
    .page{-webkit-mask-image:linear-gradient(to bottom,transparent 0,transparent calc(var(--hc-top) - 6px),#000 calc(var(--hc-top) - 6px + var(--hc-fade)),#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot))),linear-gradient(rgba(0,0,0,var(--hc-head-a,1)),rgba(0,0,0,var(--hc-head-a,1)));
      mask-image:linear-gradient(to bottom,transparent 0,transparent calc(var(--hc-top) - 6px),#000 calc(var(--hc-top) - 6px + var(--hc-fade)),#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot))),linear-gradient(rgba(0,0,0,var(--hc-head-a,1)),rgba(0,0,0,var(--hc-head-a,1)));
      -webkit-mask-size:100% 100%,100% max(0px, calc(var(--hc-head-b,0px) - var(--hc-top) + 6px));mask-size:100% 100%,100% max(0px, calc(var(--hc-head-b,0px) - var(--hc-top) + 6px));
      -webkit-mask-position:0 0,0 calc(var(--hc-top) - 6px);mask-position:0 0,0 calc(var(--hc-top) - 6px);
      -webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}
    /* bottom bar hidden: content may use that space too */
    :host(.hc-barhide){--hc-bot:var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px))}
    /* bottom bar: slides away while scrolling down, comes back when scrolling up */
    .bnav{transition:transform .3s cubic-bezier(.2,.7,.2,1),opacity .25s ease}
    :host(.hc-barhide) .bnav{transform:translateY(calc(100% + 24px));opacity:0;pointer-events:none}
  }
  @media (min-width:901px){
    :host{--pad:4.5vw !important}
    .title{top:36% !important}
    .strip{flex-wrap:wrap !important;align-content:flex-start !important;overflow-x:hidden !important;overflow-y:auto !important;
           right:var(--pad) !important;max-height:var(--strip-max,calc(100% - 330px)) !important;scrollbar-width:none !important}
    .strip::-webkit-scrollbar{display:none !important}
    .sfade{display:none !important}
  }`;
  const sheet = new CSSStyleSheet(); sheet.replaceSync(CSS);
  const seen = new WeakSet(), wheel = new WeakSet();
  const walk = (root, out) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.localName === 'aether-opaline') out.push(el);
      if (el.shadowRoot) walk(el.shadowRoot, out);
    }
    return out;
  };
  // The cards grow upwards from the bottom row; stop them just below the room name / weather block, so they never cover it.
  const fit = (el, sr) => {
    const hr = el.getBoundingClientRect(); if (!hr.height) return;
    let top = 0;
    for (const sel of ['.title', '.title .tl', '.wx']) {
      const n = sr.querySelector(sel); if (!n) continue;
      const r = n.getBoundingClientRect(); if (r.width && r.height) top = Math.max(top, r.bottom - hr.top);
    }
    const max = Math.max(120, Math.round(hr.height - 85 - top - 16));
    if (el.style.getPropertyValue('--strip-max') !== max + 'px') el.style.setProperty('--strip-max', max + 'px');
  };
  setInterval(() => {
    if (!location.pathname.startsWith('/aether-opaline')) return;
    for (const el of walk(document, [])) {
      const sr = el.shadowRoot; if (!sr) continue;
      if (!seen.has(sr)) { seen.add(sr); sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet]; }
      fit(el, sr);
      // Aether Opaline turns the mouse wheel into a sideways scroll on desktop; with wrapped cards let the wheel scroll the cards up/down instead.
      const strip = sr.querySelector('.strip');
      if (strip && !wheel.has(strip)) {
        wheel.add(strip);
        strip.addEventListener('wheel', (e) => { if (innerWidth > 900) e.stopImmediatePropagation(); }, { capture: true });
      }
    }
  }, 700);
})();

/* Phones: swipe left / right anywhere on the cards to move to the next / previous room (Aether Opaline only does this outside the cards). */
(() => {
  const BLOCK = ['vslider', 'rail', 'slider', 'shield', 'overlay', 'popup', 'settings', 'ecard'];
  let sw = null;
  addEventListener('pointerdown', (e) => {
    sw = null;
    if (e.pointerType !== 'touch' || innerWidth > 900 || !location.pathname.startsWith('/aether-opaline')) return;
    const p = e.composedPath();
    if (!p.some((n) => n.classList && n.classList.contains('strip'))) return;                 // outside the cards Aether Opaline handles it
    if (p.some((n) => n.localName === 'input' || (n.classList && BLOCK.some((c) => n.classList.contains(c))))) return;
    const el = p.find((n) => n.localName === 'aether-opaline'); if (!el) return;
    sw = { x: e.clientX, y: e.clientY, t: Date.now(), el };
  }, true);
  addEventListener('pointerup', (e) => {
    const s = sw; sw = null;
    if (!s || e.pointerType !== 'touch') return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (Date.now() - s.t < 700 && Math.abs(dx) > 60 && Math.abs(dy) < Math.abs(dx) * 0.6 && !s.el.edit) s.el.swipe(dx < 0 ? 1 : -1);
  }, true);
  addEventListener('pointercancel', () => { sw = null; }, true);
})();

/* Swiping left / right wraps around: past the last room comes Home again, and before Home comes the last room.
   (Aether Opaline's own swipe stops at both ends.) The page dots that used to sit above the cards are gone. */
customElements.whenDefined('aether-opaline').then((C) => {
  if (C.prototype.__circularSwipe) return; C.prototype.__circularSwipe = true;
  C.prototype.swipe = function (dir) {
    const pages = [null, ...(this.rooms || [])];
    if (pages.length < 2) return;
    let i = pages.findIndex((r) => (r ? r.id : null) === (this.room ? this.room.id : null));
    if (i < 0) i = 0;
    this.go(pages[(i + dir + pages.length) % pages.length]);
  };
});

/* Phones: two layers (CSS above), on rooms and on pages (sensors, energy, settings, ...).
   Rooms: the room title stays put underneath; the card list (.strip) scrolls on top of it, starting just below the title
   (--hc-title-b, kept up to date). Pages: the page title (.phead) is sticky inside the page; the content scrolls over it.
   - scrolling up fades the title out while the content slides over its space, and back in at the top;
   - the bottom bar hides while scrolling down and comes back as soon as you scroll up (always shown at the top). */
(() => {
  const hooked = new WeakSet();
  const deepAll = (root, out) => { for (const n of root.querySelectorAll('*')) { if (n.localName === 'aether-opaline') out.push(n); if (n.shadowRoot) deepAll(n.shadowRoot, out); } return out; };
  const state = new WeakMap();                      // aether-opaline -> { sc, last, title, ro }
  const NAV_BOTTOM = 66;                            // bottom of the top pills (plus the safe area)
  const setBar = (el, hide) => { if (el.classList.contains('hc-barhide') !== hide) el.classList.toggle('hc-barhide', hide); };
  const setVar = (el, k, v) => { if (el.style.getPropertyValue(k) !== v) el.style.setProperty(k, v); };
  const isScroller = (n) => n && n.classList && (n.classList.contains('strip') || n.classList.contains('page'));
  const titleOf = (sr, sc) => sc.classList.contains('page') ? sc.querySelector(':scope > .phead') : sr.querySelector('.title');
  // rooms: where the cards start, below the title (and the edit toolbar, when it is there)
  const measure = (el) => {
    const sr = el.shadowRoot; if (!sr || innerWidth > 900) return;
    const host = el.getBoundingClientRect().top;
    let bottom = 0;
    for (const sel of ['.title', '.etools']) { const n = sr.querySelector(sel); if (n && n.offsetHeight) bottom = Math.max(bottom, n.getBoundingClientRect().bottom - host); }
    if (bottom) setVar(el, '--hc-title-b', Math.round(bottom) + 'px');
  };
  // Scroll range: when the last row would sit under the bottom bar but the page barely (or not) scrolls, swiping could never
  // hide the bar. Give the list just enough bottom padding to scroll by a few px more than the overlap. Computed from the
  // content (not from scrollHeight, not from the bar state), so hiding the bar can never change it again.
  const BAR = 84;
  const room = (sc) => {
    let last = sc.lastElementChild;
    while (last && !last.offsetHeight) last = last.previousElementSibling;
    if (!last) return;
    const cb = last.getBoundingClientRect().bottom - sc.getBoundingClientRect().top + sc.scrollTop;   // content bottom, inside the scroller
    const ch = sc.clientHeight;
    let pad = '';
    if (cb + 16 > ch - BAR) {
      const range = Math.max(28, cb + 16 - ch + 12);
      pad = Math.round(Math.max(16, range + ch - cb)) + 'px';
    }
    if (pad) { if (sc.style.getPropertyValue('--hc-botpad') !== pad) sc.style.setProperty('--hc-botpad', pad); }
    else if (sc.style.getPropertyValue('--hc-botpad')) sc.style.removeProperty('--hc-botpad');
  };
  const fade = (el, sc) => {
    const sr = el.shadowRoot, title = sr && titleOf(sr, sc); if (!title) return;
    const h = title.offsetHeight;
    const dist = Math.max(60, h - NAV_BOTTOM);       // the visible part of the title
    const o = Math.max(0, Math.min(1, 1 - sc.scrollTop / (dist * 0.4)));   // fully faded after 40% of the title height
    title.style.opacity = o >= 1 ? '' : o.toFixed(3);
    title.style.pointerEvents = o < 0.2 ? 'none' : '';
    if (sc.classList.contains('page')) { setVar(el, '--hc-head-a', o.toFixed(3)); setVar(el, '--hc-head-b', h + 'px'); }
  };
  const onScroll = (el, sc) => {
    if (innerWidth > 900) return;
    const st = state.get(el) || {}; state.set(el, st);
    const y = sc.scrollTop;
    if (st.sc !== sc) { st.sc = sc; st.last = y; }  // a new room or page: start fresh
    fade(el, sc);
    // bar: hide on the way down, show on the way up; never hide while the room sheet or search is open
    const sr = el.shadowRoot;
    const busy = el.drawer || (sr && (sr.querySelector('.bnav .searchbar') || sr.querySelector('.nav.open')));
    const d = y - st.last;
    if (y <= 8 || busy) setBar(el, false);
    else if (d > 6) setBar(el, true);
    else if (d < -6) setBar(el, false);
    if (Math.abs(d) > 6 || y <= 8) st.last = y;
  };
  const tick = () => {
    if (!location.pathname.startsWith('/aether-opaline')) return;
    for (const el of deepAll(document, [])) {
      const sr = el.shadowRoot; if (!sr) continue;
      if (!hooked.has(sr)) {
        hooked.add(sr);
        // scroll does not bubble, but a capturing listener on the shadow root sees every scroller, even after a room change
        sr.addEventListener('scroll', (e) => { if (isScroller(e.target)) onScroll(el, e.target); }, true);
        // The card list now takes every touch (so a swipe on its empty part scrolls natively). A tap on that empty part is
        // passed on to whatever sits underneath it: the room title.
        sr.addEventListener('click', (e) => {
          const t0 = e.composedPath()[0];
          if (!t0 || !t0.classList || !t0.classList.contains('strip')) return;
          const under = sr.elementsFromPoint(e.clientX, e.clientY).find((n) => n !== t0 && !t0.contains(n) && !n.contains(t0));
          if (under && under !== el && under.closest && under.closest('.title')) under.click();
        });
      }
      if (innerWidth > 900) { setBar(el, false); continue; }
      const sc = sr.querySelector('.page') || sr.querySelector('.strip');
      if (!sc) { setBar(el, false); continue; }
      const title = titleOf(sr, sc);
      let st = state.get(el); if (!st) { st = {}; state.set(el, st); }
      // follow the title's height straight away (ticker lines, edit toolbar, room change)
      if (title && st.title !== title) {
        st.title = title;
        if (st.ro) st.ro.disconnect();
        if (window.ResizeObserver) { st.ro = new ResizeObserver(() => { measure(el); if (st.sc) fade(el, st.sc); }); st.ro.observe(title); }
      }
      measure(el);
      room(sc);
      // a new room or page starts at the top: title visible, bar visible
      if (st.sc !== sc) {
        st.sc = sc; st.last = sc.scrollTop;
        fade(el, sc);
        setBar(el, false);
      }
    }
  };
  setInterval(tick, 400);
  addEventListener('resize', () => setTimeout(tick, 50));
})();

/* Hide cards whose device is unavailable, in every room (and on the Home page). They come back by themselves when the device does.
 * Wraps Aether Opaline's "is this card hidden by a condition" check. Edit mode still lists everything. */
customElements.whenDefined('aether-opaline').then((C) => {
  if (C.prototype.__hideUnavail) return; C.prototype.__hideUnavail = true;
  const orig = C.prototype.condHiddenCard;
  C.prototype.condHiddenCard = function (key) {
    if (orig.call(this, key)) return true;
    return !this.edit && this.hass?.states?.[key]?.state === 'unavailable';
  };
});

/* Home (Aether Opaline) dashboard: no native top bar (menu button, title, search / chat / edit). Only Aether Opaline's own navbar stays.
 * On phones (where the sidebar is a slide-in drawer) a white hamburger button, no background, sits at the top left and opens it.
 * Add ?header=1 to the URL to bring the top bar back (e.g. to edit the dashboard).
 * Everywhere: the hamburger inside the sidebar itself is hidden (it only collapsed the docked sidebar); on desktop the whole
 * sidebar header row is hidden too, so the first item is the Home dashboard. */
(() => {
  const PATH = '/aether-opaline';
  const sheet = new CSSStyleSheet(), applied = new WeakSet();
  const CSS = ':host{--header-height:0px !important} .header{display:none !important} hui-view-container{padding-top:var(--safe-area-inset-top,0px) !important}';
  const sideSheet = new CSSStyleSheet(), sideApplied = new WeakSet();
  sideSheet.replaceSync('');   // the sidebar's own hamburger / header row is shown again
  const narrow = matchMedia('(max-width:870px)');
  const find = (root, name) => { for (const n of root.querySelectorAll('*')) { if (n.localName === name) return n; if (n.shadowRoot) { const f = find(n.shadowRoot, name); if (f) return f; } } return null; };
  let on = false, btn = null;
  const makeButton = () => {
    btn = document.createElement('button');
    btn.setAttribute('aria-label', 'Menu');
    btn.style.cssText = 'position:fixed;left:calc(4px + var(--safe-area-inset-left,0px));top:calc(4px + var(--safe-area-inset-top,env(safe-area-inset-top,0px)));z-index:6;width:48px;height:48px;padding:0;display:none;align-items:center;justify-content:center;border:0;border-radius:50%;background:none;box-shadow:none;cursor:pointer;-webkit-tap-highlight-color:transparent';
    btn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="#fff" aria-hidden="true"><path d="M3 6h18v2H3zm0 5h18v2H3zm0 5h18v2H3z"/></svg>';
    btn.addEventListener('click', () => { const m = find(document, 'home-assistant-main'); if (m) m.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })); });
    document.body.appendChild(btn);
    window.__hcnMenuBtn = btn;
  };
  setInterval(() => {
    const sb = find(document, 'ha-sidebar');
    if (sb && sb.shadowRoot && !sideApplied.has(sb.shadowRoot)) { sideApplied.add(sb.shadowRoot); sb.shadowRoot.adoptedStyleSheets = [...sb.shadowRoot.adoptedStyleSheets, sideSheet]; }
    const want = location.pathname.startsWith(PATH) && !/[?&]header=1/.test(location.search);
    if (want !== on) { on = want; sheet.replaceSync(on ? CSS : ''); }
    if (!btn) makeButton();
    if (!on) { btn.style.display = 'none'; return; }
    const root = find(document, 'hui-root');
    if (root && root.shadowRoot && !applied.has(root.shadowRoot)) { applied.add(root.shadowRoot); root.shadowRoot.adoptedStyleSheets = [...root.shadowRoot.adoptedStyleSheets, sheet]; }
    if (!narrow.matches) { btn.style.display = 'none'; return; }
    const el = find(document, 'aether-opaline');
    const busy = el && (el.popup || el.drawer || el.idle || el.__doorModal || el._hcnS);   // _hcnS: room-preview scrubbing
    btn.style.display = busy ? 'none' : 'flex';
  }, 400);
})();

/* "Main door" tile (a Aether Opaline template card, whose icon and colours can't be templated):
   icon = door open / closed and locked (handle lifted or dead bolt turned) / closed; red background when the
   door has been open for over a minute. The label (who did the last action, and when) is the card's own template. */
(() => {
  const NAME = 'Main door', LEFT_OPEN_MS = 60000;
  const find = (root, out) => { for (const n of root.querySelectorAll('*')) { if (n.localName === 'aether-opaline') out.push(n); if (n.shadowRoot) find(n.shadowRoot, out); } return out; };
  setInterval(() => {
    if (!location.pathname.startsWith('/aether-opaline')) return;
    const hass = document.querySelector('home-assistant')?.hass; if (!hass) return;
    // Door state comes from the lock (pushed live); the door contact sensor was removed.
    const st = hass.states['sensor.hallway_smart_lock_s2_status'];
    const a = st?.attributes || {};
    const open = a.door_open === true;
    const leftOpen = open && Date.now() - new Date(st.last_changed).getTime() > LEFT_OPEN_MS;
    const icon = open ? 'mdi:door-open' : (a.lifted === true || a.second_lock === true) ? 'mdi:door-closed-lock' : 'mdi:door-closed';
    for (const el of find(document, [])) {
      for (const card of el.shadowRoot?.querySelectorAll('.card') || []) {
        if (card.querySelector(':scope > .n')?.textContent.trim() !== NAME) continue;
        const ic = card.querySelector(':scope > .i ha-icon');
        if (ic && ic.getAttribute('icon') !== icon) ic.setAttribute('icon', icon);
        card.style.background = leftOpen ? 'rgba(229,57,53,.6)' : '';
        card.style.borderColor = leftOpen ? 'rgba(255,120,120,.8)' : '';
      }
    }
  }, 1000);
})();

/* Back button closes a Aether Opaline popup and stays on the current page.
 * Aether Opaline popups (tap a card) are only a property, not a browser-history entry, while every room change (swipe, dots, auto room)
 * is one (#/room). So Back with a popup open went to the previous room (e.g. Living room, picked by auto room while the TV is on)
 * instead of closing the popup. Now opening a popup adds a history entry for the same URL: Back removes it and closes the popup.
 * Closing the popup another way (X, tap outside) removes that entry again, so the next Back still goes to the previous room. */
customElements.whenDefined('aether-opaline').then((C) => {
  if (C.prototype.__popupBack) return; C.prototype.__popupBack = true;
  let open = null;          // the aether-opaline element whose popup owns the current history entry
  let selfBack = false;     // we called history.back() ourselves: ignore that popstate
  const orig = C.prototype.updated;
  C.prototype.updated = function (changed) {
    orig.call(this, changed);
    if (!changed.has('popup')) return;
    const was = !!changed.get('popup'), now = !!this.popup;
    if (now && !was && !history.state?.hcPopup) {
      history.pushState({ ...(history.state || {}), hcPopup: true }, '');   // same URL: no hashchange, no room change
      open = this;
    } else if (!now && was && open === this) {
      open = null;
      if (history.state?.hcPopup) { selfBack = true; history.back(); }      // closed by X / outside tap: drop our entry
    }
  };
  addEventListener('popstate', () => {
    if (selfBack) { selfBack = false; return; }
    const el = open; open = null;
    if (el && el.popup) el.popup = null;                                    // Back: close the popup, the URL is unchanged
  });
});

/* Standalone copy of the Main door card, used ONLY by the in-app modal. The /lovelace/lock
 * subview keeps the original main-door-card.js untouched. Same status table and activity timeline
 * as the original, plus a calendar-style day picker (default = today) above the activity list. */
(() => {
  const ICONS = {
    fingerprint: 'mdi:fingerprint', password: 'mdi:dialpad', pin: 'mdi:dialpad',
    temporary_password: 'mdi:dialpad', dynamic_password: 'mdi:dialpad',
    card: 'mdi:card-account-details-outline', mechanical_key: 'mdi:key-variant', key: 'mdi:key-variant',
    app: 'mdi:cellphone', remote: 'mdi:remote', face: 'mdi:face-recognition', door_open: 'mdi:door-open',
    door_opened: 'mdi:door-open', door_closed: 'mdi:door-closed',
    handle_lifted: 'mdi:door-closed-lock', handle_lowered: 'mdi:arrow-down-bold-circle-outline',
    deadbolt_on: 'mdi:shield-lock-outline', deadbolt_off: 'mdi:shield-lock-open-outline',
  };
  // Lock state changes (from the status sensor history; the lock pushes each one). door_open = the lock's own alarm.
  const LABELS = {
    door_open: 'Door left open', door_opened: 'Door opened', door_closed: 'Door closed',
    handle_lifted: 'Handle Lifted', handle_lowered: 'Handle lowered',
    deadbolt_on: 'Dead bolt turned', deadbolt_off: 'Dead bolt opened',
  };
  const CLASS = {
    door_open: 'open', door_opened: 'door', door_closed: 'closed',
    handle_lifted: 'lock', handle_lowered: 'unlock', deadbolt_on: 'lock', deadbolt_off: 'unlock',
  };
  // How an unlock was done, shown next to the person.
  const METHOD = {
    fingerprint: 'Fingerprint', password: 'PIN', pin: 'PIN', temporary_password: 'Temporary PIN',
    dynamic_password: 'Dynamic PIN', card: 'Card', mechanical_key: 'Key', key: 'Key',
    app: 'App', remote: 'Remote', face: 'Face',
  };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const shiftDay = (k, n) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

  class MainDoorModalCard extends HTMLElement {
    setConfig(cfg) {
      this._cfg = {
        status: 'sensor.hallway_smart_lock_s2_status',
        access: 'sensor.hallway_smart_lock_s2_last_access',
        battery: 'sensor.hallway_smart_lock_s2_battery',
        ...(cfg || {}),
      };
      this._day = null; // selected day key, null = today
      this._log = 'unlock'; // selected log tab: unlock (who/when/how) | events (everything)
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.addEventListener('click', (e) => {
          const tab = e.target.closest?.('[data-log]');
          if (tab) {
            this._log = tab.dataset.log; // single-select: unlock or events
            this._render();
            return;
          }
          const b = e.target.closest?.('[data-day]');
          if (!b) return;
          if (b.dataset.day === 'today') this._day = this._today;
          else if (b.dataset.day === 'prev') this._day = shiftDay(this._sel, -1);
          else if (b.dataset.day === 'next') this._day = shiftDay(this._sel, 1);
          this._render();
        });
      }
    }

    set hass(hass) {
      this._hass = hass;
      const c = this._cfg;
      const key = [c.status, c.access, c.battery].map((e) => hass.states[e]?.last_updated).join('|') + new Date().toDateString();
      if (key !== this._key) { this._key = key; this._render(); }
      this._loadChanges();
    }

    // Door / handle / dead bolt changes from the status sensor's recorder history: [{ time, method }].
    // When the door opens or closes only that is shown (the handle and bolt bits change with it).
    async _loadChanges() {
      const h = this._hass, ent = this._cfg.status;
      const st = h?.states[ent];
      if (!st || !h.callWS) return;
      const recent = h.states[this._cfg.access]?.attributes?.recent || [];
      const times = recent.map((r) => new Date(r.time)).filter((d) => !isNaN(d));
      const start = new Date(Math.min(Date.now() - 2 * 864e5, ...times.map((d) => d.getTime())));
      start.setHours(0, 0, 0, 0);
      const fetchKey = st.last_updated + '|' + start.toISOString();
      if (fetchKey === this._changesKey) return;
      this._changesKey = fetchKey;
      try {
        const res = await h.callWS({
          type: 'history/history_during_period', start_time: start.toISOString(), entity_ids: [ent],
          minimal_response: false, no_attributes: false, significant_changes_only: false,
        });
        const rows = (res?.[ent] || []).map((x) => ({ t: (x.lu ?? x.lc) * 1000, a: x.a || {} }));
        rows.push({ t: new Date(st.last_updated).getTime(), a: st.attributes || {} }); // newest may not be recorded yet
        const known = (v) => v === true || v === false;
        const changes = [];
        let prev = null;
        for (const r of rows) {
          const a = r.a;
          if (!known(a.door_open)) continue;
          if (prev) {
            if (a.door_open !== prev.door_open) {
              changes.push({ time: r.t, method: a.door_open ? 'door_opened' : 'door_closed' });
            } else if (!a.door_open) {
              if (known(a.lifted) && known(prev.lifted) && a.lifted !== prev.lifted)
                changes.push({ time: r.t, method: a.lifted ? 'handle_lifted' : 'handle_lowered' });
              if (known(a.second_lock) && known(prev.second_lock) && a.second_lock !== prev.second_lock)
                changes.push({ time: r.t, method: a.second_lock ? 'deadbolt_on' : 'deadbolt_off' });
            }
          }
          prev = a;
        }
        this._changes = changes;
        this._render();
      } catch (e) {
        this._changesKey = undefined;
      }
    }

    getCardSize() { return 10; }


    _check(v, on, off) {
      if (v === undefined || v === null) return `<span class="val"><ha-icon icon="mdi:help-circle-outline"></ha-icon></span>`;
      return v
        ? `<span class="val" title="${on}" aria-label="${on}"><ha-icon class="ok" icon="mdi:check-circle"></ha-icon></span>`
        : `<span class="val" title="${off}" aria-label="${off}"><ha-icon class="bad" icon="mdi:close-circle"></ha-icon></span>`;
    }

    _battery(pct) {
      if (!Number.isFinite(pct)) return `<span class="val"><ha-icon icon="mdi:battery-unknown"></ha-icon>Unknown</span>`;
      // Same level-to-colour mapping as the Battery States card; ha-state-icon (bound below)
      // uses HA's own battery-level icon, so it visually discharges with the sensor value.
      const val = Math.min(100, Math.max(0, pct));
      const [r, g] = val >= 60 ? [Math.round(255 * (100 - val) / 40), 255]
        : val > 10 ? [255, Math.round(255 * (1 - (60 - val) / 50))] : [255, 0];
      return `<span class="val bat" title="${pct}%" aria-label="Battery ${pct}%"><span class="pct">${pct}%</span><ha-state-icon style="color:rgb(${r},${g},0)"></ha-state-icon></span>`;
    }

    _render() {
      const h = this._hass;
      if (!h || !this.shadowRoot) return;
      const c = this._cfg;
      const st = h.states[c.status];
      const a = st?.attributes || {};
      const doorOpen = a.door_open;  // pushed by the lock: true open, false closed
      const pct = parseFloat(h.states[c.battery]?.state ?? a.battery_percent);
      const tz = h.config?.time_zone;
      const dayKey = (d) => d.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD in HA's zone
      const now = new Date();
      const today = dayKey(now);
      this._today = today;

      const records = h.states[c.access]?.attributes?.recent || [];
      // Unlocks: only unlock records (who, when, how). Events: everything from the door,
      // unlocks, alarms and every state change (door opened/closed, handle, dead bolt).
      const events = [
        ...records.map((r) => ({ ...r, _unlock: r.type_text === 'unlock' })),
        ...(this._changes || []),
      ]
        .map((r) => ({ ...r, dt: new Date(r.time) }))
        .filter((r) => !isNaN(r.dt))
        .filter((r) => this._log === 'events' || r._unlock)
        .sort((x, y) => y.dt - x.dt);

      const byDay = new Map();
      for (const r of events) {
        const k = dayKey(r.dt);
        if (!byDay.has(k)) byDay.set(k, []);
        byDay.get(k).push(r);
      }
      const keys = [...byDay.keys(), today];
      const minDay = keys.reduce((x, y) => (x < y ? x : y));
      let sel = this._day || today;
      if (sel > today) sel = today;
      if (sel < minDay) sel = minDay;
      this._sel = sel;
      const list = byDay.get(sel) || [];

      const label = (k) => {
        const d = new Date(k + 'T12:00:00Z');
        const base = d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        return k === today ? 'Today · ' + d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : base;
      };
      const row = (r) => {
        const m = String(r.method || '').toLowerCase();
        const text = LABELS[m] || (r.type_text === 'door_open_alarm' ? LABELS.door_open : '');
        const how = r._unlock ? (METHOD[m] || m.replace(/_/g, ' ')) : '';
        const time = r.dt.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
        const cls = CLASS[m] || (m === 'fingerprint' ? 'fp' : m === 'card' ? 'card' : 'other');
        return `<li class="${cls}"><div class="line">
          <ha-icon icon="${ICONS[m] || 'mdi:lock-open-variant-outline'}" title="${esc(m.replace(/_/g, ' '))}"></ha-icon>
          <span class="who">${text || esc(r.person || 'Unknown')}${how ? `<span class="how"> · ${esc(how)}</span>` : ''}</span>
          <time>${time}</time></div></li>`;
      };
      const rows = list.length ? `<ul>${list.map(row).join('')}</ul>` : '<p class="none">No activity</p>';

      this.shadowRoot.innerHTML = `<style>
        :host{display:block;background:transparent;color:#fff}
        table{width:100%;border-collapse:collapse}
        td{padding:12px 4px;border-bottom:1px solid var(--line,rgba(255,255,255,.14));vertical-align:middle}
        tr:last-child td{border-bottom:0}
        td.k{font-weight:600}
        td.k ha-icon{--mdc-icon-size:22px;margin-right:10px;color:var(--fg-2,var(--secondary-text-color))}
        td.v{text-align:right}
        .val{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}
        .val ha-icon,.val ha-state-icon{--mdc-icon-size:22px}
        .ok{color:var(--success-color,#43a047)}
        .bad{color:var(--error-color,#db4437)}
        .bat{gap:8px}
        .bat .pct{font-variant-numeric:tabular-nums;font-weight:600}
        h2{margin:20px 0 8px;font-size:1.5em;font-weight:500}
        .cbar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:4px 0 12px;flex-wrap:wrap}
        .cnav{display:flex;align-items:center;gap:4px}
        .cnav button{height:32px;min-width:32px;padding:0 10px;border:1px solid var(--line,rgba(255,255,255,.14));border-radius:999px;background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
        .cnav button.on{background:rgba(255,255,255,.9);color:#1d1d1f;border-color:transparent}
        .cnav button:disabled{opacity:.35;cursor:default}
        .nav{display:flex;justify-content:center;width:100%;margin:4px 0 12px}
        .tabs{display:flex;width:100%;gap:3px;padding:3px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.18));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
        .tabs button{flex:1;height:30px;padding:0 8px;border:0;border-radius:999px;background:none;color:var(--fg-2,rgba(255,255,255,.72));font:inherit;font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
        .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
        .states{display:inline-flex;align-items:center;gap:14px}
        .states ha-icon{--mdc-icon-size:22px;color:var(--fg-3,rgba(255,255,255,.42))}
        .states ha-icon.on{color:var(--success-color,#43a047)}
        .rng{font-size:13px;font-weight:600;color:var(--fg-2,#c7c7cc)}
        ul{list-style:none;margin:0;padding:0}
        li{position:relative}
        .line{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:12px;padding:16px 4px 16px 0;border-bottom:1px solid var(--line,rgba(255,255,255,.14));min-width:0}
        .line ha-icon{--mdc-icon-size:22px;color:var(--fg-2,var(--secondary-text-color))}
        li.open .line ha-icon{color:var(--error-color,#db4437)}
        li.closed .line ha-icon{color:var(--success-color,#43a047)}
        li.door .line ha-icon{color:var(--warning-color,#ffa600)}
        li.lock .line ha-icon{color:var(--success-color,#43a047);opacity:.75}
        li.unlock .line ha-icon{opacity:.75}
        .warn{color:var(--warning-color,#ffa600)}
        .how{color:var(--fg-2,var(--secondary-text-color));font-size:.85em}
        .who{font-size:1.1em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        time{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--fg-2,var(--secondary-text-color))}
        .none{margin:6px 0 0 4px;padding-bottom:12px;border-bottom:1px solid var(--line,rgba(255,255,255,.14));color:var(--fg-2,var(--secondary-text-color))}
      </style>
      <table>
        <tr><td class="k"><ha-icon icon="mdi:battery-high"></ha-icon>Battery</td><td class="v">${this._battery(pct)}</td></tr>
        <tr><td class="k"><ha-icon icon="mdi:door-closed"></ha-icon>Door</td><td class="v"><span class="states">
          <ha-icon class="${doorOpen === false ? 'on' : ''}" icon="mdi:door-closed" title="Door closed"></ha-icon>
          <ha-icon class="${a.lifted === true ? 'on' : ''}" icon="mdi:door-closed-lock" title="Handle lifted"></ha-icon>
          <ha-icon class="${a.second_lock === true ? 'on' : ''}" icon="mdi:shield-lock-outline" title="Dead bolt on"></ha-icon>
        </span></td></tr>
      </table>
      <h2>Activity</h2>
      <div class="nav"><div class="tabs">
        <button data-log="unlock" class="${this._log === 'unlock' ? 'on' : ''}" aria-pressed="${this._log === 'unlock'}">Unlocks</button>
        <button data-log="events" class="${this._log === 'events' ? 'on' : ''}" aria-pressed="${this._log === 'events'}">Events</button>
      </div></div>
      <div class="cbar"><div class="cnav">
        <button data-day="prev" title="Previous day" ${sel <= minDay ? 'disabled' : ''}>‹</button>
        <button data-day="today" class="${sel === today ? 'on' : ''}">Today</button>
        <button data-day="next" title="Next day" ${sel >= today ? 'disabled' : ''}>›</button>
      </div><span class="rng">${label(sel)}</span></div>
      ${rows}`;
      // Bind the battery row's ha-state-icon like the Battery States card does, so HA
      // resolves the exact battery-level icon (battery, battery-90, …) from the sensor.
      const bat = this.shadowRoot.querySelector('.bat ha-state-icon');
      if (bat) { bat.hass = h; bat.stateObj = h.states[c.battery]; bat.stateValue = String(pct); }
    }
  }

  if (!customElements.get('main-door-modal-card')) customElements.define('main-door-modal-card', MainDoorModalCard);
})();

/* Main door tile -> native Aether Opaline modal instead of navigating to the /lovelace/lock subview.
 * The subview and main-door-card.js are untouched. We reuse Aether Opaline's own .overlay/.popup DOM
 * inside its shadow root (identical glass border/background to any card-details popup) and mount
 * our <main-door-modal-card> copy (day picker + original-style activity timeline), with the live hass. Closes on backdrop, the X,
 * and phone Back; the URL/room never changes. */
customElements.whenDefined('aether-opaline').then((C) => {
  const P = C.prototype;
  if (P.__doorModalInit) return; P.__doorModalInit = true;
  let overlay = null, selfBack = false, obs = null;

  const close = () => {
    if (!overlay) return;
    const el = overlay.__host;
    overlay.remove(); overlay = null;
    if (el) {
      el.__doorModal = false;
      if (el.__doorModalPrevZ !== undefined) { el.style.zIndex = el.__doorModalPrevZ; delete el.__doorModalPrevZ; }
    }
    if (obs) { obs.disconnect(); obs = null; }
    if (history.state?.hcDoorModal) { selfBack = true; history.back(); }
  };

  const open = (el) => {
    if (overlay) return;
    const hass = document.querySelector('home-assistant')?.hass;
    if (!hass || !el.shadowRoot) return;
    overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.__host = el;
    overlay.innerHTML = `<div class="popup"><h2>Main door <span class="hb"><button data-close title="Close"><ha-icon icon="mdi:close"></ha-icon></button></span></h2><main-door-modal-card></main-door-modal-card></div>`;
    const card = overlay.querySelector('main-door-modal-card');
    card.setConfig({});
    card.hass = hass;
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest?.('[data-close]')) close();
    });
    el.shadowRoot.appendChild(overlay);
    el.__doorModal = true;
    // Lift the whole Aether Opaline layer above outer mobile page/view indicators while the modal is up.
    // Restored on close. Overlay itself also raised above Aether Opaline's toast(70)/offline(80) layers.
    overlay.style.zIndex = '9999';
    el.__doorModalPrevZ = el.style.zIndex;
    el.style.zIndex = '9999';
    history.pushState({ ...(history.state || {}), hcDoorModal: true }, '');
    obs = new MutationObserver(() => {                       // re-mount if Aether Opaline re-renders
      if (overlay && !overlay.isConnected) el.shadowRoot.appendChild(overlay);
      else if (!overlay && obs) { obs.disconnect(); obs = null; }
    });
    obs.observe(el.shadowRoot, { childList: true });
  };

  const origGoPath = P.goPath;
  P.goPath = function (path) {
    if (typeof path === 'string' && /^\/(?:lovelace\/)?lock$/.test(path) && location.pathname.startsWith('/aether-opaline')) {
      open(this); return;
    }
    return origGoPath.apply(this, arguments);
  };

  addEventListener('popstate', () => {
    if (selfBack) { selfBack = false; return; }
    close();
  });
});

/* Shower water: a Aether Opaline-native modal with one outside input and one water slider per season.
 * Opened by the Bathroom card's /shower-dhw tap. Built from the Main door modal pattern. */
(() => {
  const CHEV = 'data:image/svg+xml,%3Csvg%20xmlns%3D%22http%3A%2F%2Fwww.w3.org%2F2000%2Fsvg%22%20width%3D%2250%22%20height%3D%2250%22%20viewBox%3D%220%200%2050%2050%22%20fill%3D%22none%22%20stroke%3D%22%23fff%22%20stroke-width%3D%221.80%22%20stroke-linecap%3D%22round%22%20stroke-linejoin%3D%22round%22%3E%0A%20%20%3Cpath%20d%3D%22M19%2011l14%2014-14%2014%22%2F%3E%0A%3C%2Fsvg%3E';
  const SEASONS = [
    { key: 'winter', label: 'Winter', outside: 'input_number.dhw_winter_outside_temp', water: 'input_number.dhw_winter_water_setpoint' },
    { key: 'spring', label: 'Spring', outside: 'input_number.dhw_spring_outside_temp', water: 'input_number.dhw_spring_water_setpoint' },
    { key: 'summer', label: 'Summer', outside: 'input_number.dhw_summer_outside_temp', water: 'input_number.dhw_summer_water_setpoint' },
    { key: 'autumn', label: 'Autumn', outside: 'input_number.dhw_autumn_outside_temp', water: 'input_number.dhw_autumn_water_setpoint' },
  ];
  const currentSeason = () => {
    const m = new Date().getMonth();
    return m === 11 || m <= 1 ? 'winter' : m <= 4 ? 'spring' : m <= 7 ? 'summer' : 'autumn';
  };
  const num = (v, d = 0) => { const n = Number(v); return isFinite(n) ? n : d; };
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(num(v))));

  class ShowerDhwModalCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._season = currentSeason();
      this._waterPreview = null;
      this._bound = false;
      this._sendTimer = null;
      this._pendingWater = null;
    }

    set hass(h) {
      this._hass = h;
      if (!h || !h.states) return;
      const k = this._key();
      if (k !== this._lastKey) { this._lastKey = k; this._render(); }
    }

    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      const sr = this.shadowRoot;
      sr.addEventListener('click', (e) => {
        const tab = e.target.closest?.('[data-season]');
        if (tab) {
          this._flushWater(false);
          this._season = tab.dataset.season;
          this._waterPreview = null;
          this._render();
          this._applyBoiler(this._water());
          return;
        }
        if (e.target.closest?.('[data-water-up]') || e.target.closest?.('[data-water-dn]')) {
          const dir = e.target.closest('[data-water-up]') ? 1 : -1;
          const cur = clamp(num(sr.querySelector('[data-water]')?.value, this._water()), 20, 60);
          const v = clamp(cur + dir, 20, 60);
          this._paintWater(v);
          this._queueWater(v);
          return;
        }
        if (e.target.closest?.('[data-outside-up]') || e.target.closest?.('[data-outside-dn]')) {
          const dir = e.target.closest('[data-outside-up]') ? 1 : -1;
          const cur = num(parseFloat(sr.querySelector('[data-outside-value]')?.textContent || ''), this._outside());
          const v = clamp(cur + dir, -30, 30);
          this._paintOutside(v);
          this._setOutside(v);
          return;
        }
        if (e.target.closest?.('[data-close]')) this.dispatchEvent(new CustomEvent('shower-close', { bubbles: true, composed: true }));
      });
      sr.addEventListener('input', (e) => {
        const r = e.target.closest?.('[data-water]');
        if (!r) return;
        const v = clamp(r.value, 20, 60);
        this._paintWater(v);
        this._queueWater(v);
      });
      sr.addEventListener('change', (e) => {
        const w = e.target.closest?.('[data-water]');
        if (w) {
          clearTimeout(this._sendTimer);
          this._sendTimer = null;
          this._pendingWater = null;
          this._setWater(clamp(w.value, 20, 60));
          return;
        }
        const o = e.target.closest?.('[data-outside]');
        if (o) this._setOutside(clamp(o.value, -30, 30));
      });
      if (this._hass) this._render();
    }

    _key() {
      const ids = ['sensor.openweathermap_temperature', ...SEASONS.flatMap((s) => [s.outside, s.water])];
      return this._season + '|' + ids
        .map((id) => this._hass?.states?.[id]?.state || '').join('|');
    }

    _seasonData() { return SEASONS.find((s) => s.key === this._season) || SEASONS[0]; }
    _outside() { return num(this._hass?.states?.[this._seasonData().outside]?.state ?? 0); }
    _liveOutside() { return num(this._hass?.states?.['sensor.openweathermap_temperature']?.state ?? 0); }
    _water() { return this._waterPreview ?? num(this._hass?.states?.[this._seasonData().water]?.state ?? 40); }

    _rule(s = this._seasonData(), outside = this._outside(), water = this._water()) {
      const next = SEASONS.filter((x) => x.key !== s.key)
        .map((x) => num(this._hass?.states?.[x.outside]?.state ?? 0))
        .filter((v) => v > outside)
        .sort((a, b) => a - b)[0];
      return `When in <b>${s.label}</b> and the temperature outside is above ${outside.toFixed(0)} °C${next === undefined ? '' : ` and below ${next.toFixed(0)} °C`}, shower water will be <b>${Math.round(water)}°C</b>.`;
    }

    _call(domain, service, data) {
      try { return this._hass?.callService?.(domain, service, data); }
      catch (e) { console.warn('[aether-opaline] shower water service failed', domain, service, e); }
    }

    _paintOutside(v) {
      const sr = this.shadowRoot;
      const b = sr.querySelector('[data-outside-value]');
      if (b) b.textContent = v.toFixed(1) + ' °C';
      const rule = sr.querySelector('[data-rule]');
      if (rule) rule.innerHTML = this._rule(undefined, v, undefined);
    }

    _paintWater(v) {
      const sr = this.shadowRoot;
      const r = sr.querySelector('[data-water]');
      if (r) r.value = v;
      this._waterPreview = v;
      const val = sr.querySelector('[data-water-value]');
      if (val) val.textContent = v + '°';
      const big = sr.querySelector('[data-big]');
      if (big) big.textContent = v + '°';
      const rule = sr.querySelector('[data-rule]');
      if (rule) rule.innerHTML = this._rule(undefined, undefined, v);
    }

    _queueWater(v) {
      const value = clamp(v, 20, 60);
      this._pendingWater = { value, season: this._season };
      this._applyBoiler(value);
      clearTimeout(this._sendTimer);
      this._sendTimer = setTimeout(() => this._flushWater(false), 300);
    }

    _flushWater(applyBoiler = true) {
      clearTimeout(this._sendTimer);
      this._sendTimer = null;
      const pending = this._pendingWater;
      this._pendingWater = null;
      if (pending) this._setWater(pending.value, pending.season, applyBoiler);
    }

    _applyBoiler(v) {
      const boiler = Math.min(60, Math.max(30, v));
      return this._call('number', 'set_value', { entity_id: 'number.boiler_dhw_temperature', value: boiler });
    }

    async _setOutside(v) {
      const s = this._seasonData();
      const st = this._hass?.states?.[s.outside];
      const lo = num(st?.attributes?.min ?? -30, -30);
      const hi = num(st?.attributes?.max ?? 30, 30);
      await this._call('input_number', 'set_value', { entity_id: s.outside, value: clamp(v, lo, hi) });
    }

    async _setWater(v, key = this._season, applyBoiler = true) {
      const s = SEASONS.find((x) => x.key === key) || this._seasonData();
      const value = clamp(v, 20, 60);
      this._waterPreview = value;
      await this._call('input_number', 'set_value', { entity_id: s.water, value });
      if (applyBoiler) await this._applyBoiler(value);
    }

    _render() {
      if (!this._hass || !this.shadowRoot) return;
      const s = this._seasonData();
      const outside = this._outside();
      const now = this._liveOutside();
      const water = this._water();
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;color:#fff;font-family:"Hanken Grotesk",Roboto,system-ui,sans-serif}
        .nav{display:flex;justify-content:center;width:100%;margin:8px 0 26px}
        .tabs{display:flex;width:100%;gap:3px;padding:3px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.18));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
        .tabs button{flex:1;height:30px;padding:0 8px;border:0;border-radius:999px;background:none;color:var(--fg-2,rgba(255,255,255,.72));font:inherit;font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
        .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
        .rule{margin:10px 0 18px;white-space:normal;font-size:11px;line-height:1.45;color:var(--fg-2,rgba(255,255,255,.8))}
        .rule b{color:#fff}
        .s.big{font-size:36px;font-weight:600;letter-spacing:-1.8px;line-height:1;color:#fff;margin:8px 0 0}
        .waterhead{display:flex;justify-content:space-between;align-items:baseline;gap:12px}
        .n{font-size:17px;font-weight:600;line-height:1.2;color:var(--fg-2,rgba(255,255,255,.78));text-align:right}
        .mhead{display:flex;justify-content:space-between;align-items:center;margin-top:12px}
        .fld{font-size:11px;font-weight:600;letter-spacing:1.8px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55))}
        .val{font-size:16px;font-weight:800;font-variant-numeric:tabular-nums}
        .srow{display:grid;grid-template-columns:30px minmax(0,1fr) 30px;gap:8px;align-items:center;margin-top:8px}
        .step{display:grid;place-items:center;width:30px;height:30px;box-sizing:border-box;border-radius:9px;border:1px solid var(--line,rgba(255,255,255,.18));background:rgba(255,255,255,.08);color:var(--fg-2,rgba(255,255,255,.78));font-style:normal;font-size:15px;font-weight:700;cursor:pointer;user-select:none}
        .step:active{background:rgba(255,255,255,.2)}
        input[type=range]{-webkit-appearance:none;appearance:none;width:100%;height:10px;border-radius:999px;border:1px solid rgba(255,255,255,.16);background:linear-gradient(90deg,#2f7bff 0%,#43a0ff 22%,#f2d24b 50%,#f59b3c 75%,#e53935 100%);outline:none;cursor:pointer;margin:0;box-sizing:border-box}
        input[type=range]::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:2px 0 8px 2px rgba(0,0,0,.18);cursor:pointer}
        input[type=range]::-moz-range-thumb{width:22px;height:22px;border:0;border-radius:50%;background:#fff;box-shadow:2px 0 8px 2px rgba(0,0,0,.18);cursor:pointer}
        .therm{display:grid;grid-template-columns:1fr 80px 80px;gap:4px;align-items:end;margin-top:14px}
        .therm .tv{display:block}
        .therm .trow{display:flex;align-items:baseline;justify-content:space-between;gap:8px;margin-top:4px}
        .therm .tv b{display:inline;font-size:20px;font-weight:700;letter-spacing:-.5px;color:#fff;font-variant-numeric:tabular-nums}
        .therm .now{display:inline;vertical-align:baseline;font-size:11px;font-style:normal;font-weight:600;letter-spacing:.2px;text-transform:none;color:var(--fg-3,rgba(255,255,255,.55));white-space:nowrap}
        .therm .now b{display:inline;font-size:11px;font-weight:700;letter-spacing:0;color:var(--fg-2,rgba(255,255,255,.72));font-variant-numeric:tabular-nums}
        .therm button{border:1px solid var(--line,rgba(255,255,255,.14));border-radius:8px;background:rgba(255,255,255,.1);color:#fff;height:64px;cursor:pointer;display:grid;place-items:center}
        .therm button img{width:18px;transform:rotate(-90deg)}
        .therm button.down img{transform:rotate(90deg)}
      </style>
      <div class="rule" data-rule>${this._rule(s, outside, water)}</div>
      <div class="nav">
        <div class="tabs">${SEASONS.map((x) => `<button data-season="${x.key}" class="${x.key === s.key ? 'on' : ''}">${x.label}</button>`).join('')}</div>
      </div>
        <div class="waterhead"><div class="s big" data-big>${Math.round(water)}°</div><div class="n">Shower water</div></div>
        <div class="mhead"><span class="fld">Shower temperature</span><b class="val" data-water-value>${Math.round(water)}°</b></div>
        <div class="srow"><em class="step" data-water-dn title="Lower">−</em><input type="range" class="water" data-water min="20" max="60" step="1" value="${Math.round(water)}"><em class="step" data-water-up title="Higher">+</em></div>
        <div class="therm">
          <span class="tv"><span class="fld">Outside Target temp<em class="now"> – <b data-now>${now.toFixed(1)} °C</b> currently</em></span><span class="trow"><b data-outside-value>${outside.toFixed(1)} °C</b></span></span>
          <button data-outside-up title="Higher"><img src="${CHEV}" alt=""></button>
          <button class="down" data-outside-dn title="Lower"><img src="${CHEV}" alt=""></button>
        </div>`;
    }
  }
  if (!customElements.get('shower-dhw-modal-card')) customElements.define('shower-dhw-modal-card', ShowerDhwModalCard);

  customElements.whenDefined('aether-opaline').then((C) => {
    const P = C.prototype;
    if (P.__showerModalInit) return; P.__showerModalInit = true;
    let overlay = null, selfBack = false, obs = null, tick = null, navStyle = null;

    const close = () => {
      if (!overlay) return;
      const card = overlay.querySelector('shower-dhw-modal-card');
      if (card?._flushWater) card._flushWater();
      if (card?._applyBoiler) card._applyBoiler(card._water());
      clearInterval(tick); tick = null;
      const el = overlay.__host;
      overlay.remove(); overlay = null;
      if (navStyle) { navStyle.remove(); navStyle = null; }
      if (el) {
        el.classList.remove('hc-shower-open');
        el.__showerModal = false;
        if (el.__showerPrevZ !== undefined) { el.style.zIndex = el.__showerPrevZ; delete el.__showerPrevZ; }
      }
      if (obs) { obs.disconnect(); obs = null; }
      if (history.state?.hcShowerModal) { selfBack = true; history.back(); }
    };

    const open = (el) => {
      if (overlay || el.__doorModal || el.popup) return;
      const hass = document.querySelector('home-assistant')?.hass;
      if (!hass || !el.shadowRoot) return;
      overlay = document.createElement('div');
      overlay.className = 'overlay';
      overlay.__host = el;
      overlay.innerHTML = `<div class="popup" style="box-sizing:border-box;width:520px;height:440px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);min-width:0;overflow:auto"><h2>Shower water <span class="hb"><button data-close title="Close"><ha-icon icon="mdi:close"></ha-icon></button></span></h2><shower-dhw-modal-card></shower-dhw-modal-card></div>`;
      const card = overlay.querySelector('shower-dhw-modal-card');
      card.hass = hass;
      overlay.addEventListener('shower-close', close);
      overlay.addEventListener('click', (e) => { if (e.target === overlay || e.target.closest?.('[data-close]')) close(); });
      navStyle = document.createElement('style');
      navStyle.textContent = ':host(.hc-shower-open) nav.nav,:host(.hc-shower-open) .bnav{display:none!important}';
      el.shadowRoot.appendChild(navStyle);
      el.classList.add('hc-shower-open');
      el.shadowRoot.appendChild(overlay);
      el.__showerModal = true;
      overlay.style.zIndex = '9999';
      el.__showerPrevZ = el.style.zIndex;
      el.style.zIndex = '9999';
      history.pushState({ ...(history.state || {}), hcShowerModal: true }, '');
      tick = setInterval(() => {
        const c = overlay?.querySelector('shower-dhw-modal-card');
        if (c) c.hass = hass;
      }, 1000);
      obs = new MutationObserver(() => {
        if (overlay && !overlay.isConnected) el.shadowRoot.appendChild(overlay);
        else if (!overlay && obs) { obs.disconnect(); obs = null; }
      });
      obs.observe(el.shadowRoot, { childList: true });
    };

    const origGoPath = P.goPath;
    P.goPath = function (path) {
      if (typeof path === 'string' && path === '/shower-dhw' && location.pathname.startsWith('/aether-opaline')) {
        open(this); return;
      }
      return origGoPath.apply(this, arguments);
    };

    addEventListener('popstate', () => {
      if (selfBack) { selfBack = false; return; }
      close();
    });
  });
})();

/* Phones: every card whose entity is active becomes full width and moves first.
 * Aether Opaline builds cards in its own shadow root, so this adds a scoped stylesheet there and
 * toggles a class on the matching card (or its edit wrapper). Per-card
 * wideOnMobileWhenOn accepts true (always wide), false (never wide) or if
 * (compare an entity state); light cards stay small unless a true result says
 * otherwise. Desktop and the off state are untouched.
 */
(() => {
  if (window.__hcPhoneWideLive) return;
  window.__hcPhoneWideLive = true;

  const DASH = '/aether-opaline';
  const CLASS = 'hc-wide-live';
  const ON_STATES = new Set(['on', 'playing', 'open', 'home', 'active']);
  const DOOR = 'binary_sensor.bathroom_door';
  const HASH2PAGE = { '#/': 'home', '#/bathroom': 'bathroom', '#/living-room': 'living_room', '#/bedroom': 'bedroom', '#/office': 'office' };
  const CSS = `
  @media (max-width:900px) and (not ((orientation:landscape) and (max-height:600px))){
    .strip > .card.${CLASS},
    .strip > .ecard.${CLASS}{grid-column:1 / -1 !important;width:100% !important;min-width:0 !important;max-width:none !important}
    .strip > .ecard.${CLASS} > .card{width:100% !important}
  }`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);

  const seen = new WeakSet();
  const originalOrder = new WeakMap();
  const keysByNode = new WeakMap();
  const find = (root, out) => {
    for (const n of root.querySelectorAll('*')) {
      if (n.localName === 'aether-opaline') out.push(n);
      if (n.shadowRoot) find(n.shadowRoot, out);
    }
    return out;
  };
  const pageId = (el) => el.page || HASH2PAGE[location.hash] || 'home';
  const pageEntries = (el) => {
    try { return el.applyPage(pageId(el), el.pageCards(pageId(el))) || []; } catch { return []; }
  };
  const entityIds = (el, hass, key, cfg) => {
    const ids = new Set();
    const add = (id) => { if (typeof id === 'string' && hass.states[id]) ids.add(id); };
    add(cfg.fields?.entity);
    if (key.startsWith('room:')) add(key.slice(key.lastIndexOf(':') + 1));
    else if (key.startsWith('device:')) {
      const device = key.slice(7);
      for (const [entityId, reg] of Object.entries(hass.entities || {})) if (reg.device_id === device) add(entityId);
    } else if (key.startsWith('group:')) {
      const group = (el.config?.groups || []).find((g) => g.id === key.slice(6));
      for (const member of group?.members || []) add(typeof member === 'string' ? member : member.id || member.entity);
    } else add(key);
    return [...ids];
  };
  const isLightCard = (ids) => ids.length > 0 && ids.every((id) => id.startsWith('light.'));
  const compareWide = (state, op, value) => {
    const a = String(state ?? '');
    const b = String(value ?? '');
    if (op === 'gt' || op === 'lt') {
      const x = Number(a);
      const y = Number(b);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return false;
      return op === 'gt' ? x > y : x < y;
    }
    return op === 'ne' ? a !== b : a === b;
  };
  const wideCondition = (hass, cfg) => {
    const mode = cfg.wideOnMobileWhenOn;
    if (mode === false || mode === 'false') return false;
    if (mode === true || mode === 'true') return true;
    if (mode !== 'if' || !cfg.wideMobileEntity) return null;
    const state = hass.states[cfg.wideMobileEntity]?.state;
    if (state === undefined) return false;
    const result = compareWide(state, cfg.wideMobileOp || '', cfg.wideMobileValue ?? '');
    return cfg.wideMobileInvert ? !result : result;
  };
  const isActive = (el, hass, key) => {
    const cfg = el.config?.cards?.[key] || {};
    const wide = wideCondition(hass, cfg);
    if (wide === false) return false;
    const ids = entityIds(el, hass, key, cfg);
    if (wide === true) return true;                             // true result overrides the light-card rule
    if (isLightCard(ids)) return false;                         // otherwise lights stay small
    if (ids.includes(DOOR)) return hass.states[DOOR]?.state === 'off';
    return ids.some((id) => ON_STATES.has(hass.states[id]?.state));
  };
  const cardNodes = (strip) => Array.from(strip.children).filter((n) => n.classList?.contains('card') || n.classList?.contains('ecard'));

  setInterval(() => {
    if (!location.pathname.startsWith(DASH)) return;
    const hass = document.querySelector('home-assistant')?.hass;
    if (!hass?.states) return;
    for (const el of find(document, [])) {
      const sr = el.shadowRoot;
      if (!sr) continue;
      if (!seen.has(sr)) { seen.add(sr); sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet]; }
      const entries = pageEntries(el);
      for (const strip of sr.querySelectorAll('.strip')) {
        const current = cardNodes(strip);
        if (!current.length) continue;
        let order = (originalOrder.get(strip) || []).filter((n) => strip.contains(n));
        let mapped = order.length === current.length && order.every((n) => keysByNode.has(n));
        if (!mapped) {
          const editing = current.every((n) => n.classList.contains('ecard') && n.dataset.key);
          if (editing) current.forEach((n) => keysByNode.set(n, n.dataset.key));
          else if (entries.length === current.length) current.forEach((n, i) => keysByNode.set(n, entries[i].key));
          else continue;
          order = current;
          originalOrder.set(strip, current);
        }
        if (current.every((n) => !n.classList.contains(CLASS))) {
          const byNode = current.map((n) => keysByNode.get(n));
          if (byNode.every(Boolean)) order = current;
        }
        const wide = new Set();
        for (const card of order) {
          const key = keysByNode.get(card);
          const want = !!key && !card.classList.contains('hid') && isActive(el, hass, key);
          if (card.classList.contains(CLASS) !== want) card.classList.toggle(CLASS, want);
          if (want) wide.add(card);
        }
        const desired = order.filter((n) => wide.has(n)).concat(order.filter((n) => !wide.has(n)));
        if (desired.some((n, i) => current[i] !== n)) desired.forEach((n) => strip.appendChild(n));
        originalOrder.set(strip, order);
      }
    }
  }, 400);
})();
