/* Aether Opaline extras (auto room + confirm before turning off the circuit breaker). Auto room: opens the room tab that matches what is happening.
 * Runs only on the Aether Opaline dashboard (/aether-opaline). It picks the device-defined room once when you open (or return to) the dashboard,
 * then leaves you alone: browsing by hand and closing a card popup never yank you back. Only two things re-assert the device room:
 * leaving and re-entering the dashboard, or sitting over 2 minutes on a page the devices disagree with.
 * Priority: Bathroom (door closed + phone in use) > Living room (TV on) > Bedroom (projector / sexy time / morning light) > Office (worktime) > Home.
 * Shared UI (tabs / day picker / activity list) comes from /local/hcn-ui-components.js. */
import('/local/hcn-ui-components.js?v=3.0.264').catch(e=>console.warn('[aether-opaline] shared UI components unavailable',e));
// HcnUI (shared modal frame) once the module above has run
const hcnUI = () => window.HcnUI?.modal ? Promise.resolve(window.HcnUI) : import('/local/hcn-ui-components.js?v=3.0.264').then(() => window.HcnUI, () => null);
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
    if ((el && el.popup) || el?.__hcnModal) { wrongSince = 0; return; }   // popup / custom modal open: pause the stale clock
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

  window.__hcAsk = window.__hcAsk || ask;
/* Shared "⋯" options menu for the custom Aether Opaline modals (Main door, Guest mode).
 * Same look/items as the native popup menu: Open in Home Assistant + Open device. Reuses the .pmenu CSS
 * of the aether-opaline shadow root. Call: window.__hcModalMenu(overlay, host, entityId). */
window.__hcModalMenu = window.__hcModalMenu || function (overlay, host, entityId, cardKey) {
  const closeMenu = () => overlay.querySelector('.pmenu')?.remove();
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  overlay.addEventListener('click', (e) => {
    if (e.target.closest?.('[data-menu]')) {
      e.stopPropagation();
      if (overlay.querySelector('.pmenu')) return closeMenu();
      if (typeof host.hcMenuItems !== 'function') return;
      const M = host.hcMenuItems(entityId, cardKey);
      const m = document.createElement('div');
      m.className = 'pmenu';
      m.innerHTML = `<div class="who"><ha-icon icon="${esc(M.icon)}"></ha-icon><div><b>${esc(M.name)}</b><small>${esc(M.sub)}</small></div></div>`
        + M.items.map((x, i) => x.sep ? '<div class="sep"></div>'
          : `<a data-i="${i}"><ha-icon icon="${esc(x.icon)}"></ha-icon><span>${esc(x.label)}${x.sub ? `<small>${esc(x.sub)}</small>` : ''}</span></a>`).join('')
        + `<button class="cancel" data-i="-1">${esc(M.cancel)}</button>`;
      m.addEventListener('click', (ev) => {
        ev.stopPropagation();
        const el = ev.target.closest('[data-i]');
        if (!el) { if (ev.target === m) closeMenu(); return; }
        closeMenu();
        const x = M.items[+el.dataset.i];
        if (!x) return;
        overlay.querySelector('[data-close]')?.click();
        setTimeout(() => x.go(), 60);
      });
      overlay.querySelector('.popup').appendChild(m);
    } else if (overlay.querySelector('.pmenu') && !e.target.closest?.('.pmenu')) closeMenu();
  }, true);
};
   // same dialog for other Aether Opaline extras (e.g. the door modal's Unlock)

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
    .scroller.home>.strip{padding-top:calc(var(--hc-title-b, 240px) + 1rem) !important}   /* home: 1rem gap above the grid */
    /* Fades everywhere (the card list and every other page: sensors, energy, settings, ...): content fades out gradually,
       over half a card, under the top pills and above the bottom bar, so nothing sits behind either. */
    :host{--hc-top:calc(66px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px)));
      --hc-bot:calc(66px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)));
      /* the bar's space (--hc-bot, a registered length) slides with the bar itself: same duration and curve */
      --hc-inset:var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px));transition:--hc-bot .3s cubic-bezier(.2,.7,.2,1);
      --hc-botpad:calc(16px + var(--safe-area-inset-bottom, env(safe-area-inset-bottom, 0px)));--hc-fade:calc((100vw - 2 * var(--pad) - 8px) / 4);--hc-fade2:18px}          /* half a card: cards are square, two per row */
    /* Rooms: no top fade, so swiping up brings the first row right up to the top of the screen. */
    .strip{-webkit-mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot)));
      mask-image:linear-gradient(to bottom,#000 0,#000 calc(100% - var(--hc-bot) - var(--hc-fade2)),transparent calc(100% - var(--hc-bot)))}
    /* Pages (sensors, energy, settings, ...) work like rooms: the page title looks and sits like a room title and stays
       put (sticky) underneath, the content scrolls up over its space while the title fades out (script below). */
    .page,.settings.page{padding-top:0 !important;padding-bottom:var(--hc-botpad) !important}
    .page>.phead{position:sticky !important;top:0 !important;z-index:0 !important;
      margin:0 calc(-1 * var(--pad)) !important;padding:calc(70px + var(--safe-area-inset-top, env(safe-area-inset-top, 0px))) var(--pad) 1rem !important;
      background:none !important;-webkit-backdrop-filter:none !important;backdrop-filter:none !important}   /* no tint behind the page title, like a room title */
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
    .bnav{transition:transform .3s cubic-bezier(.2,.7,.2,1),opacity .3s cubic-bezier(.2,.7,.2,1)}
    /* fully below the screen, also past the iPhone home-bar inset, so it slides in from the bottom edge */
    :host(.hc-barhide) .bnav{transform:translateY(calc(100% + 24px + var(--hc-inset, 0px)));opacity:0;pointer-events:none}
  }
  @media (min-width:901px){
    :host{--pad:4.5vw !important}
    .title{top:36% !important}
    .strip{flex-wrap:wrap !important;align-content:flex-start !important;overflow-x:hidden !important;overflow-y:auto !important;
           right:var(--pad) !important;max-height:var(--strip-max,calc(100% - 330px)) !important;scrollbar-width:none !important}
    .strip::-webkit-scrollbar{display:none !important}
    .sfade{display:none !important}
    /* grid reaches the bottom edge (--strip-max from fit()); at scroll end the last row keeps one card gap below it */
    .scroller{padding-bottom:0 !important}
    .scroller>.strip{padding-bottom:var(--card-gap,14px) !important;box-sizing:border-box}
    /* scrolling: cards fade out at the top / bottom edge, like on the phone. --hc-ft/--hc-fb are set by fit() from the scroll position */
    .scroller>.strip{-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 var(--hc-ft,0px),#000 calc(100% - var(--hc-fb,0px)),transparent 100%);
           mask-image:linear-gradient(to bottom,transparent 0,#000 var(--hc-ft,0px),#000 calc(100% - var(--hc-fb,0px)),transparent 100%)}
    /* where supported, the fades follow the scroll position directly (no stale top fade when the grid is at the top, e.g. a cached
       view coming back or the scroll-to-top on load); the script values above are the fallback and apply when nothing can scroll */
    @supports (animation-timeline: scroll()) {
      .scroller>.strip{animation:hcFt linear both,hcFb linear both;animation-timeline:scroll(self block),scroll(self block);
        animation-range:0px 6px,calc(100% - 6px) 100%}
    }
    @keyframes hcFt{from{--hc-ft:0px}to{--hc-ft:36px}}
    @keyframes hcFb{from{--hc-fb:36px}to{--hc-fb:0px}}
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
    let max = Math.max(120, Math.round(hr.height - 85 - top - 16));
    // desktop (rects are zoomed, max-height is not: divide by --z)
    if (innerWidth > 900) {
      const sp = [...sr.querySelectorAll('.scroller>.strip')].find((n) => n.getBoundingClientRect().height);
      if (sp) {
        const r = sp.getBoundingClientRect(), z = parseFloat(getComputedStyle(el).getPropertyValue('--z')) || 1;
        // the grid runs to the very bottom edge (the bottom fade ends at 0); its bottom padding = side gap, so the last row stops there when scrolled to the end
        max = Math.max(120, Math.ceil((hr.bottom - r.top) / z));
        fade(sp);
        if (!fadeSeen.has(sp)) { fadeSeen.add(sp); sp.addEventListener('scroll', () => fade(sp), { passive: true }); }
      }
    }
    if (el.style.getPropertyValue('--strip-max') !== max + 'px') el.style.setProperty('--strip-max', max + 'px');
  };
  // edge fades only where there is something scrolled out of view on that side
  const fadeSeen = new WeakSet();
  // first load: the grid stays at the top until the user scrolls, clicks or types (the card's own 4 s reset can run out
  // before the cached Home grid is shown, and then the grid came up scrolled a few px with the first row cut off)
  let acted = false;
  for (const ev of ['wheel', 'pointerdown', 'touchstart', 'keydown']) addEventListener(ev, () => { acted = true; }, { capture: true, passive: true, once: true });
  const pin = (sp) => {
    if (acted) return;
    if (sp.scrollTop) sp.scrollTop = 0;
    const sc = sp.parentElement;
    if (sc && sc.classList.contains('scroller') && sc.scrollTop) sc.scrollTop = 0;
  };
  const fade = (sp) => {
    pin(sp);
    const t = sp.scrollTop > 2 ? '36px' : '0px', b = sp.scrollTop + sp.clientHeight < sp.scrollHeight - 2 ? '36px' : '0px';
    if (sp.style.getPropertyValue('--hc-ft') !== t) sp.style.setProperty('--hc-ft', t);
    if (sp.style.getPropertyValue('--hc-fb') !== b) sp.style.setProperty('--hc-fb', b);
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
  const BLOCK = ['vslider', 'hvs', 'rail', 'slider', 'shield', 'overlay', 'popup', 'settings', 'ecard'];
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
try { for (const n of ['--hc-bot', '--hc-inset']) CSS.registerProperty({ name: n, syntax: '<length>', inherits: true, initialValue: '0px' }); } catch (e) {}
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
    const host = sc.getRootNode().host, inset = (host && parseFloat(getComputedStyle(host).getPropertyValue('--hc-inset'))) || 0;
    let last = sc.lastElementChild;
    while (last && !last.offsetHeight) last = last.previousElementSibling;
    if (!last) return;
    const cb = last.getBoundingClientRect().bottom - sc.getBoundingClientRect().top + sc.scrollTop;   // content bottom, inside the scroller
    const ch = sc.clientHeight;
    let pad = '';
    if (cb + 16 > ch - BAR - inset) {
      const range = Math.max(28, cb + 16 - ch + 12);
      pad = Math.round(Math.max(16, range + ch - cb) + inset) + 'px';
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
    if (y < 0 || y > sc.scrollHeight - sc.clientHeight) return;   // iOS bounce at an edge: ignore, the rebound is not a scroll up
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
    const busy = el && (el.popup || el.drawer || el.idle || el.__hcnModal || el._hcnS);   // _hcnS: room-preview scrubbing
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
    temporary_password: 'mdi:timer-lock-outline', dynamic_password: 'mdi:timer-lock-outline', password_created: 'mdi:timer-lock-outline',
    card: 'mdi:card-account-details-outline', mechanical_key: 'mdi:key-variant', key: 'mdi:key-variant',
    app: 'mdi:cellphone', remote: 'mdi:remote', face: 'mdi:face-recognition', door_open: 'mdi:door-open',
    door_opened: 'mdi:door-open', door_closed: 'mdi:door-closed',
    handle_lifted: 'mdi:door-closed-lock', handle_lowered: 'mdi:arrow-down-bold-circle-outline',
    deadbolt_on: 'mdi:shield-lock-outline', deadbolt_off: 'mdi:shield-lock-open-outline',
  };
  // Lock state changes (from the status sensor history; the lock pushes each one). door_open = the lock's own alarm.
  const LABELS = {
    password_created: 'Temporary PIN created', door_open: 'Door left open', door_opened: 'Door opened', door_closed: 'Door closed',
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
  // The unlock kinds of the Settings tab: of a person (one icon each), and those that belong to nobody (a row each)
  const NOTIFY_KINDS = ['fingerprint', 'password', 'card'];
  const SHARED_KINDS = { mechanical_key: 'Key unlock', temporary_password: 'Temporary password' };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  // Emergency (duress) unlocks. The lock integration marks them (emergency: true); records saved before that came as an
  // alarm with method_515 = 0x200 (emergency) + 3 (card), the person only in the text.
  const CODES = { 1: 'fingerprint', 2: 'password', 3: 'card', 4: 'mechanical_key', 5: 'remote', 6: 'face', 7: 'temporary_password', 8: 'dynamic_password' };
  const emergencyFix = (r) => {
    // a temporary password was made: recorded as an unlock by the ORVIBO account before the integration knew it (2026-12-30)
    if (r.method === 'method_-1') return { ...r, method: 'password_created', type_text: 'password_created', person: '' };
    const code = +(/^method_(\d+)$/.exec(r.method || '')?.[1] || 0), how = code & 0x200 && CODES[code & ~0x200];
    return how ? { ...r, method: how, emergency: true, type_text: 'unlock', person: r.person || /^\s*(.+?)\s+unlocked\b/i.exec(r.text || '')?.[1] || '' } : r;
  };
  const shiftDay = (k, n) => { const [y, m, d] = k.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10); };

  class MainDoorModalCard extends HTMLElement {
    setConfig(cfg) {
      this._cfg = {
        status: 'sensor.hallway_smart_lock_s2_status',
        access: 'sensor.hallway_smart_lock_s2_last_access',
        battery: 'sensor.hallway_smart_lock_s2_battery',
        notify: 'sensor.main_door_notifications',
        ...(cfg || {}),
      };
      this._day = null; // selected day key, null = today
      this._to = null;  // last day of a range picked in the calendar (null = just the selected day)
      this._arch = new Map(); this._archiving = new Set();   // day -> archive rows
      this._log = 'unlock'; // selected log tab: unlock (who/when/how) | auto (everything + what the automations did) | settings (notifications)
      if (!this.shadowRoot) {
        this.attachShadow({ mode: 'open' });
        this.shadowRoot.addEventListener('hcn-tab', (e) => { this._log = e.detail.id; this._render(); });
        this.shadowRoot.addEventListener('click', (e) => {
          if (e.target.closest?.('[data-gen]')) this._makePin(); else if (e.target.closest?.('[data-pin]')) this._copyPin();
        });
        // Settings tab: one choice of this phone (packages/main_door_notifications.yaml)
        this.shadowRoot.addEventListener('hcn-pick', (e) => {
          const phone = this._phone();
          if (!phone) return;
          Promise.resolve(this._hass.callService('script', 'main_door_notify_set', { phone, pick: e.detail.id, on: e.detail.on }))
            .catch((x) => console.warn('[aether-opaline] main door notification choice not saved', x));
        });
        this.shadowRoot.addEventListener('hcn-day', (e) => {
          const d = e.detail.delta;
          this._day = d === 0 ? this._today : shiftDay(this._sel, d);
          this._to = null;
          this._render();
        });
        this.shadowRoot.addEventListener('hcn-day-set', (e) => {   // calendar: a day or a first..last range
          this._day = e.detail.from; this._to = e.detail.to > e.detail.from ? e.detail.to : null;
          this._render();
        });
      }
    }

    set hass(hass) {
      this._hass = hass;
      if (!this._cfg) this.setConfig({});   // HcnUI.modal hands over hass before setup() runs setConfig
      const c = this._cfg;
      const key = [c.status, c.access, c.battery, c.notify].map((e) => hass.states[e]?.last_updated).join('|') + new Date().toDateString();
      if (key !== this._key) { this._key = key; this._render(); }
      this._loadRecorder();
    }

    // a refresh of the kept history (shared loader) redraws the open popup
    connectedCallback() {
      this._fresh ||= () => { this._recKey = this._effKey = undefined; if (this._hass) { this._loadRecorder(); this._render(); } };
      window.addEventListener('hcn-history-fresh', this._fresh);
    }
    disconnectedCallback() { window.removeEventListener('hcn-history-fresh', this._fresh); }

    // Open / closed graph of the selected day (same data and component as the card's today graph).
    async _loadGraph(day) {
      const h = this._hass, st = h?.states[this._cfg.status];
      if (!st || !h.callWS || !window.hcnOnDay) return;
      const key = day === this._today ? `${day}|${st.last_updated}|${h.states[this._cfg.access]?.last_updated}|${Math.floor(Date.now() / 6e5)}` : day;
      if (key === this._graphKey) return;
      if (day !== this._graphDay) { this._graphDay = day; this._steps = []; this._alert = []; }
      this._graphKey = key;
      const { steps, alert } = await window.hcnOnDay(h, this._cfg.status, day);
      if (key !== this._graphKey) return;   // another day was picked meanwhile
      this._steps = steps; this._alert = alert || [];
      this._render();
    }

    // Events from the recorder (today and yesterday): every record the access sensor's `recent` list ever held, plus
    // door / handle / dead bolt changes of the status sensor. When the door opens or closes only that is shown
    // (the handle and bolt bits change with it). Older days come from the GitHub door archive (_render).
    async _loadRecorder() {
      const h = this._hass, c = this._cfg;
      const st = h?.states[c.status], acc = h?.states[c.access];
      if (!st || !h.callWS) return;
      const fetchKey = st.last_updated + '|' + acc?.last_updated + '|' + new Date().toDateString();
      if (fetchKey === this._recKey) return;
      this._recKey = fetchKey;
      // shared loader (HcnHistory.recent): the selected day first, the other day behind it, kept in memory
      const H = window.HcnHistory, key = 'door|' + c.status + ',' + c.access;
      const day = this._sel || new Date().toLocaleDateString('en-CA');
      const start = new Date(day + 'T00:00:00').getTime();
      const show = (res, part) => { this._part = part; this._useHistory(res, st, acc); };
      try {
        const res = await H.recent(key, (a, b) => h.callWS({
          type: 'history/history_during_period', start_time: new Date(a).toISOString(), end_time: new Date(b).toISOString(),
          entity_ids: [c.status, c.access], minimal_response: false, no_attributes: false, significant_changes_only: false,
        }), [start, start + 864e5]);
        if (H.ready(key)) return show(res, null);
        show(res, day);
        show(await H.whole(key), null);
      } catch (e) {
        this._recKey = undefined;
        console.warn('[aether-opaline] door history failed', e);
        if (!this._rec) show({}, null);
      }
    }

    _useHistory(res, st, acc) {
      const c = this._cfg;
      const records = [...(res[c.access] || []).map((x) => x.a || {}), acc?.attributes || {}].flatMap((a) => a.recent || []);
      const rows = (res[c.status] || []).map((x) => ({ t: (x.lu ?? x.lc) * 1000, a: x.a || {} }));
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
      this._rec = [...records, ...changes];
      this._render();
    }

    // Older days: the GitHub door archive, pulled a month at a time (HcnHistory.archiveDay), like the other modals.
    _loadArchive(day) {
      if (this._archiving.has(day)) return;
      this._archiving.add(day);
      window.HcnHistory.archiveDay(this._hass, 'door', day)
        .catch((e) => { console.warn('[aether-opaline] door archive failed', e); return []; })
        .then((rows) => { this._arch.set(day, rows); this._render(); });
    }

    getCardSize() { return 10; }

    // The phone the Settings tab is about: the one of the logged-in user (the person entity with this login)
    _phone() {
      const h = this._hass, picks = h?.states[this._cfg.notify]?.attributes?.picks || {};
      return Object.keys(picks).find((p) => h.user?.id && h.states[p]?.attributes?.user_id === h.user.id);
    }

    // Settings tab: which unlocks send a notification to this user's phone. A pick is "<kind>:<person on the lock>", "emergency_" before
    // the kind for emergency unlocks; unlock:* / emergency:* = all of them.
    _settings() {
      const h = this._hass, a = h.states[this._cfg.notify]?.attributes || {}, phone = this._phone();
      if (!phone) return `<p class="hint">${a.picks ? 'This user has no phone that gets main door notifications.' : 'Notification settings are not available yet.'}</p>`;
      const picks = new Set(a.picks[phone] || []), users = a.users || [];
      // both lists look the same: "all" first, then every person with one icon per kind of unlock
      const list = (all, prefix, title, alert) => {
        const every = picks.has(all);
        const rows = [{ label: title, icons: [{ id: all, icon: 'mdi:check-all', title: 'Everybody, every method', on: every }] },
          // the key and temporary passwords cannot give an emergency unlock, so only in the normal list
          ...(alert ? [] : Object.entries(SHARED_KINDS).map(([k, l]) => ({ label: l, icons: [{ id: `${k}:*`, icon: ICONS[k], title: 'Every time', on: every || picks.has(`${k}:*`) }] }))),
          ...users.map((u) => ({ label: u, icons: NOTIFY_KINDS.map((k) => ({ id: `${prefix}${k}:${u}`, icon: ICONS[k], title: METHOD[k], on: every || picks.has(`${prefix}${k}:${u}`) })) }))];
        return `<hcn-icon-picks ${alert ? 'alert ' : ''}rows='${esc(JSON.stringify(rows))}'></hcn-icon-picks>`;
      };
      return `${this._pinSection()}<h3 class="sec">Unlocks and notifications</h3><p class="hint note">Notifications on the phone of ${esc(h.states[phone].attributes.friendly_name || h.user.name)}. Tap an icon to turn it on or off.</p>
        <h3>Emergency unlocks</h3>${list('emergency:*', 'emergency_', 'All emergency unlocks', true)}
        <h3>Unlocks</h3>${list('unlock:*', '', 'All unlocks')}`;
    }

    // Settings tab: a temporary PIN for the keypad, made by ORVIBO (orvibo_homemate.create_temporary_password). It is only kept here, until
    // the popup closes.
    _pinSection() {
      const p = this._pin || {}, can = this._hass.services?.orvibo_homemate?.create_temporary_password;
      return `<h3 class="sec">Temporary password</h3>
        <p class="hint">A 6-digit door code for a guest or delivery. Works once, for 24 hours. Tap it to copy.</p>
        ${p.value ? `<button class="pin" data-pin title="Copy"><b>${esc(p.value)}</b><span><ha-icon icon="${p.copied ? 'mdi:check' : 'mdi:content-copy'}"></ha-icon>${p.copied ? 'Copied' : 'Tap to copy'}</span></button>
          <p class="hint">Works until ${esc(new Date(p.end * 1000).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}, one time.</p>` : ''}
        ${p.error ? `<p class="hint bad">${esc(p.error)}</p>` : ''}
        <button class="gen" data-gen ${p.busy || !can ? 'disabled' : ''}>${p.busy ? 'Generating…' : p.value ? 'Generate another' : 'Generate'}</button>
        ${can ? '' : '<p class="hint">Available after the next restart of Home Assistant.</p>'}`;
    }
    async _makePin() {
      if (this._pin?.busy) return;
      this._pin = { ...this._pin, busy: true, error: '' }; this._render();
      try {
        const r = (await this._hass.callWS({ type: 'call_service', domain: 'orvibo_homemate', service: 'create_temporary_password', service_data: { minutes: 1440, uses: 1 }, return_response: true })).response;
        this._pin = { value: r.pin, end: r.end };
      } catch (x) { this._pin = { ...this._pin, busy: false, error: x?.message || 'No PIN from ORVIBO, try again.' }; }
      this._render();
    }
    async _copyPin() {
      const p = this._pin;
      if (!p?.value) return;
      let ok = false;
      try { await navigator.clipboard.writeText(p.value); ok = true; } catch (x) {   // no clipboard access (http): the old way
        const t = document.createElement('textarea'); t.value = p.value; t.style.cssText = 'position:fixed;opacity:0'; document.body.append(t); t.select();
        try { ok = document.execCommand('copy'); } catch (y) { /* told below */ } t.remove();
      }
      p.copied = ok; p.error = ok ? '' : 'Could not copy, please type it over.'; this._render();
      if (ok) setTimeout(() => { p.copied = false; if (this.isConnected) this._render(); }, 2000);
    }

    _check(v, on, off) {
      if (v === undefined || v === null) return `<span class="val"><ha-icon icon="mdi:help-circle-outline"></ha-icon></span>`;
      return v
        ? `<span class="val" title="${on}" aria-label="${on}"><ha-icon class="ok" icon="mdi:check-circle"></ha-icon></span>`
        : `<span class="val" title="${off}" aria-label="${off}"><ha-icon class="bad" icon="mdi:close-circle"></ha-icon></span>`;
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

      // Unlocks: only unlock records (who, when, how). Automations: everything from the door,
      // unlocks, alarms and every state change (door opened/closed, handle, dead bolt).
      // Recorder and archive overlap: one row per (second, method, person).
      const unique = new Map();
      for (const x of [...[...this._arch.values()].flat(), ...(this._rec || [])]) {
        const r = emergencyFix(x);
        const dt = new Date(r.time);
        if (isNaN(dt)) continue;
        const id = [Math.floor(dt / 1000), r.method, r.emergency ? '!' : r.person || ''].join('|');
        if (r.emergency && !r.person && unique.has(id)) continue;   // an old archive row has no name: keep the named one
        unique.set(id, { ...r, dt, _unlock: r.type_text === 'unlock' });
      }
      const events = [...unique.values()]
        .filter((r) => this._log !== 'unlock' || r._unlock)
        .sort((x, y) => y.dt - x.dt);

      const byDay = new Map();
      for (const r of events) {
        const k = dayKey(r.dt);
        if (!byDay.has(k)) byDay.set(k, []);
        byDay.get(k).push(r);
      }
      const minDay = window.HcnHistory?.minDay() || shiftDay(today, -90);
      let sel = this._day || today;
      if (sel > today) sel = today;
      if (sel < minDay) sel = minDay;
      this._sel = sel;
      const list = byDay.get(sel) || [];
      let to = this._to && this._to > sel ? this._to : sel;
      if (to > today) to = today;
      const dayKeys = [];   // newest first, a range is at most 31 days
      for (let k = to; k >= sel && dayKeys.length < 31; k = shiftDay(k, -1)) dayKeys.push(k);

      const label = (k) => {
        const d = new Date(k + 'T12:00:00Z');
        const base = d.toLocaleDateString('en-US', { timeZone: 'UTC', weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
        return k === today ? 'Today · ' + d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'long', day: 'numeric', year: 'numeric' }) : base;
      };
      const row = (r) => {
        const m = String(r.method || '').toLowerCase();
        const how = r.emergency ? 'emergency unlock' : r._unlock ? (METHOD[m] || m.replace(/_/g, ' ')) : '';
        const time = r.dt.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
        // a temporary PIN belongs to nobody the lock knows: the PIN icon in orange (class door), name Unknown
        if (r._unlock && !r.emergency && /^(temporary|dynamic)_password$/.test(m)) return { icon: ICONS.password, label: 'Unknown', how: METHOD.temporary_password, time, cls: 'door', details: det?.get(r.dt.getTime()) };
        const cls = r.emergency ? 'open' /* red icon */ : CLASS[m] || (m === 'fingerprint' ? 'fp' : m === 'card' ? 'card' : 'other');
        return { icon: ICONS[m] || 'mdi:lock-open-variant-outline', label: LABELS[m] || (r.type_text === 'door_open_alarm' ? LABELS.door_open : '') || r.person || 'Unknown', how, time, cls, details: det?.get(r.dt.getTime()) };
      };
      // Automations tab: under each event, what the door's automations did (shared helper of aether-opaline.js).
      let det = null, detLoading = false;
      // the automations are found from these entities (timeline.py trigger_runs), none is listed here
      const effIds = [c.status, c.access, 'binary_sensor.hallway_main_door_door'];
      // already load them while another tab is open, so the Automations tab opens at once
      if (this._log !== 'auto') window.hcnEffects?.(h, effIds, sel, to).catch(() => {});
      if (this._log === 'auto' && window.hcnEffects) {
        const key = sel + '|' + to + '|' + (this._rec || []).length;
        if (this._effKey !== key) {
          this._effKey = key;
          this._eff = null;
          window.hcnEffects(h, effIds, sel, to).catch((x) => { console.warn('[aether-opaline] door automation details failed', x); return []; }).then((eff) => { if (this._effKey === key) { this._eff = eff; this._render(); } });
        }
        detLoading = !this._eff;
        if (this._eff) det = window.hcnDoorDetails(events.map((r) => ({ t: r.dt.getTime(), kind: r.type_text ? 'event' : 'state', unlock: r._unlock, leftOpen: r.method === 'door_open' })), this._eff);
      }
      // Yesterday and today come from the recorder; older ones (or a day it has nothing for) from the archive.
      const recDays = new Set((this._rec || []).map((r) => new Date(r.time)).filter((d) => !isNaN(d)).map(dayKey));
      const fromArchive = this._rec && window.HcnHistory
        ? dayKeys.filter((k) => k < today && (!window.HcnHistory.isRecent(k) || (!this._part && !recDays.has(k)))) : [];
      const missing = fromArchive.filter((k) => !this._arch.has(k));
      missing.forEach((k) => this._loadArchive(k));
      // only the first day is in yet (_part): any other recent day waits for the rest
      const waiting = !!this._part && dayKeys.some((k) => k !== this._part && window.HcnHistory.isRecent(k));
      const loading = !this._rec || waiting || missing.length > 0 || detLoading;
      const multi = dayKeys.length > 1;
      this._loadGraph(sel);   // a range: its first day
      const dayRows = multi ? dayKeys.filter((k) => byDay.get(k)?.length).map((k) => ({ title: label(k), rows: byDay.get(k).map(row) })) : [{ title: '', rows: list.map(row) }];
      const pp = this.parentElement;   // the modal frame: one fixed height, the content scrolls
      if (pp?.classList?.contains('popup')) { pp.style.height = 'min(640px,calc(100vh - 32px))'; pp.style.overflow = 'hidden'; pp.style.display = 'flex'; pp.style.flexDirection = 'column'; }
      this.style.cssText = 'flex:1 1 auto;min-height:0';
      const rows = loading ? '<hcn-activity-list loading></hcn-activity-list>'
        : `<hcn-activity-list days='${esc(JSON.stringify(dayRows.length ? dayRows : [{ title: '', rows: [] }]))}'></hcn-activity-list>`;

      const settings = this._log === 'settings' && !c.noNotifyTab;
      const scroll = settings && this.shadowRoot.querySelector('.pbody.set')?.scrollTop;   // a tap on an icon redraws: stay where it was
      const tabs = [{ id: 'unlock', label: 'Unlocks' }, { id: 'auto', label: 'Automations' }, ...(c.noNotifyTab ? [] : [{ id: 'settings', label: 'Settings', title: 'Notification settings' }])];
      const page = document.createElement('template');
      page.innerHTML = `<style>
        :host{display:flex;flex-direction:column;background:transparent;color:#fff}
        h3{margin:1.5rem 0 0;padding-bottom:1rem;border-bottom:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)));font-size:11px;font-weight:600;letter-spacing:1.8px;text-transform:uppercase;color:rgba(255,255,255,.55)} /* as .tsl .fld, the thermostat settings */
        .hint{margin:0;font-size:.85em;line-height:1.4;color:var(--fg-2,var(--secondary-text-color))}
        .pbody{flex:1 1 auto;min-height:0;overflow-y:auto;padding:16px 0;scrollbar-width:none;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%)}
        .pbody::-webkit-scrollbar{display:none}
        .set h3:first-child{margin-top:0} h3+.hint{margin-top:1rem} h3.sec{font-size:13px;color:#fff}   /* a section; the h3 without .sec are its parts */ .hint.bad{color:var(--error-color,#db4437);margin-top:.5rem}
        .gen,.pin{width:100%;box-sizing:border-box;margin:1rem 0 0;padding:0 14px;border:1px solid var(--line,rgba(255,255,255,.14));border-radius:9px;background:rgba(255,255,255,.1);color:#fff;font:inherit;cursor:pointer}
        .gen+h3.sec{margin-top:1rem} .gen+.hint+h3.sec{margin-top:1rem}   /* 1rem in all below the button */
        .gen{display:block;height:38px;font-size:13px;font-weight:600} .gen:disabled{opacity:.45;cursor:default}
        .pin{display:flex;align-items:center;justify-content:space-between;height:56px;margin-bottom:.5rem} .pin b{font-size:26px;font-weight:600;letter-spacing:5px;font-variant-numeric:tabular-nums}
        .pin span{display:inline-flex;align-items:center;gap:6px;font-size:12px;color:rgba(255,255,255,.65)} .pin ha-icon{--mdc-icon-size:18px}
        .pbody>hcn-activity-list[loading]{height:100%}
        hcn-day-picker,hcn-tabs,h2{flex:none}
        .val{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}
        .val ha-icon,.val ha-state-icon{--mdc-icon-size:22px}
        .ok{color:var(--success-color,#43a047)}
        .bad{color:var(--error-color,#db4437)}
        h2{margin:20px 0 8px;font-size:1.5em;font-weight:500}
        .warn{color:var(--warning-color,#ffa600)}
      </style>
      <hcn-door-header is-door ${c.batteryRow === false ? '' : 'show-battery'} pct="${Number.isFinite(pct) ? pct : ''}" ${c.noDoorRow ? '' : 'show-state'}
        closed="${doorOpen === undefined ? '' : doorOpen === false}" lifted="${a.lifted === true}" bolt="${a.second_lock === true}"></hcn-door-header>
      ${c.noModalGraph ? '' : `<hcn-day-graph style="flex:none;margin:1rem 0 0" steps="${JSON.stringify((this._graphDay === sel && this._steps) || [])}" alert="${JSON.stringify((!c.noEmergencyRed && this._graphDay === sel && this._alert) || [])}"></hcn-day-graph>`}
      <hcn-tabs type="main" tabs='${esc(JSON.stringify(tabs))}' active='${esc(this._log)}'></hcn-tabs>
      ${settings ? `<div class="pbody set">${this._settings()}</div>` : `<hcn-day-picker calendar range day='${sel}' to='${to}' today='${today}' min='${minDay}'></hcn-day-picker>
      <div class="pbody">${rows}</div>`}`;
      // the tab bar stays the same element, so its animation is not cut off by a redraw (history coming in)
      const root = this.shadowRoot, bar = root.querySelector('hcn-tabs'), made = page.content.querySelector('hcn-tabs');
      if (bar && bar.getAttribute('tabs') === made.getAttribute('tabs')) {
        for (const x of [...root.childNodes]) if (x !== bar) x.remove();
        let below = false;
        for (const x of [...page.content.childNodes]) {
          if (x === made) below = true;
          else if (below) root.append(x);
          else root.insertBefore(x, bar);
        }
        bar.setAttribute('active', this._log);
      } else root.replaceChildren(page.content);
      if (scroll) root.querySelector('.pbody').scrollTop = scroll;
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
  // shared frame (hcn-ui-components.js HcnUI.modal); only the card is this modal's own
  const open = (el) => hcnUI().then((UI) => {
    const cardKey = el._doorCard;   // the card that opened it: its name, and its settings behind the ... menu
    el._doorCard = undefined;
    const cfg = el.config?.cards?.[cardKey];
    const opts = {
      host: el, key: 'door', tag: 'main-door-modal-card',
      title: cfg?.name || cfg?.once?.name || 'Main door',
      menu: { entity: 'sensor.hallway_smart_lock_s2_status', cardKey },
      // the card's "Battery row" setting (on unless switched off)
      setup: (card) => { card.setConfig?.({ batteryRow: cfg?.batteryRow ?? !cfg?.noBatteryRow, noModalGraph: cfg?.noModalGraph, noEmergencyRed: cfg?.noEmergencyRed, noNotifyTab: cfg?.noNotifyTab, noDoorRow: cfg?.noDoorRow }); card._render?.(); },
    };
    // A tap on the tile can't happen while a modal covers it, so a refused open is stale state: reset and retry once.
    return UI?.modal(opts) || (UI?.reset?.(el), UI?.modal(opts));
  });

  window.hcnOpenDoor = (el) => { el.popup = null; el.drawer = false; open(el).catch((e) => console.error('[aether-opaline] main door modal failed', e)); };

  const origGoPath = P.goPath;
  P.goPath = function (path) {
    if (typeof path === 'string' && /^\/(?:lovelace\/)?lock$/.test(path) && location.pathname.startsWith('/aether-opaline')) {
      this.popup = null; this.drawer = false;   // what the original goPath does first: no stale popup may block the modal
      // if the modal cannot open for any reason, fall back to the /lovelace/lock subview so a tap always does something
      const self = this, args = arguments;
      open(this).then((ctx) => { if (!ctx) { console.warn('[aether-opaline] main door modal refused, opening the lock page'); return origGoPath.apply(self, args); } })
        .catch((e) => { console.error('[aether-opaline] main door modal failed', e); return origGoPath.apply(self, args); });
      return;
    }
    return origGoPath.apply(this, arguments);
  };

});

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
  const TOP = 'hc-wide-top';
  const ON_STATES = new Set(['on', 'playing', 'open', 'home', 'active']);
  const DOOR = 'binary_sensor.bathroom_door';
  const CSS = `
  @media (max-width:900px) and (not ((orientation:landscape) and (max-height:600px))){
    .strip > .card.${CLASS},
    .strip > .ecard.${CLASS}{grid-column:1 / -1 !important;width:100% !important;min-width:0 !important;max-width:none !important}
    .strip > .ecard.${CLASS} > .card{width:100% !important}
    .strip > .card.${TOP},
    .strip > .ecard.${TOP}{order:-1}
  }`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);

  const seen = new WeakSet();
  const find = (root, out) => {
    for (const n of root.querySelectorAll('*')) {
      if (n.localName === 'aether-opaline') out.push(n);
      if (n.shadowRoot) find(n.shadowRoot, out);
    }
    return out;
  };
  const pageEntries = (el, page) => {
    try { return el.applyPage(page, el.pageCards(page)) || []; } catch { return []; }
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
    // home thermostat / weather card: page key "climate"/"weather", settings may sit under the entity id
    const alias = key === 'climate' || key === 'weather' ? el.config?.home?.[key] : null;
    const own = el.config?.cards?.[key];
    const id = alias || key;
    const cfg = (own?.wideOnMobileWhenOn !== undefined || !alias ? own : el.config?.cards?.[alias]) || {};
    const wide = wideCondition(hass, cfg);
    if (wide === false) return false;
    const ids = entityIds(el, hass, id, cfg);
    if (wide === true) return true;                             // true result overrides the light-card rule
    if (el.config?.wideActiveAuto === false) return false;      // dashboard setting: only cards set wide by hand
    if (isLightCard(ids)) return false;                         // otherwise lights stay small
    if (ids.includes(DOOR)) return hass.states[DOOR]?.state === 'off';
    return ids.some((id) => ON_STATES.has(hass.states[id]?.state));
  };
  // card setting pinWideTop wins over the dashboard setting wideCardsTop
  const isPinned = (el, key) => {
    const alias = key === 'climate' || key === 'weather' ? el.config?.home?.[key] : null;
    const own = el.config?.cards?.[key]?.pinWideTop ?? (alias ? el.config?.cards?.[alias]?.pinWideTop : undefined);
    return own ?? el.config?.wideCardsTop !== false;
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
      for (const strip of sr.querySelectorAll('.strip')) {
        const current = cardNodes(strip);
        if (!current.length || !strip.dataset.page) continue;
        const entries = pageEntries(el, strip.dataset.page);   // each strip is matched to its own room
        let keys;
        if (current.every((n) => n.classList.contains('ecard') && n.dataset.key)) keys = current.map((n) => n.dataset.key);
        else if (entries.length === current.length) keys = entries.map((e) => e.key);
        else continue;
        current.forEach((card, i) => {
          const want = !!keys[i] && !card.classList.contains('hid') && isActive(el, hass, keys[i]);
          if (card.classList.contains(CLASS) !== want) card.classList.toggle(CLASS, want);
          const top = want && isPinned(el, keys[i]);
          if (card.classList.contains(TOP) !== top) card.classList.toggle(TOP, top);
        });
      }
    }
  }, 400);
})();
