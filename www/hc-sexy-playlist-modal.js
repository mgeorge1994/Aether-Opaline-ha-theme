/*
 * Sexy Time playlist modal for the Aether Opaline dashboard.
 *
 * Hold the "Is Sexy Time" card to open a native Aether Opaline-style popup with the playlist that
 * plays on the bedroom display (backend: custom_components/sexy_playlist, state:
 * sensor.sexy_playlist). Shuffle / Sync toggles, fetch now, and per track: play, love
 * (loved tracks come up more often when shuffling) and, while sync is off, move up/down.
 * Built from hc-guest-mode-modal.js.
 */
(() => {
  'use strict';
  if (window.__hcSexyPlaylistInstalled) return;
  window.__hcSexyPlaylistInstalled = true;

  const DASH = '/aether-opaline';
  const SEXY = 'input_boolean.is_sexy_time';
  // the dashboard room toggles (each sets the origin and turns SEXY on): holding one opens the same modal
  const SEXY_IDS = new Set([SEXY, 'input_boolean.sexy_time_livingroom', 'input_boolean.sexy_time_bedroom', 'input_boolean.sexy_time_bathroom']);
  const SENSOR = 'sensor.sexy_playlist';

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
  const dur = (s) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '');

  const PLAYER = 'media_player.bedroom_display';
  const VOL = 'input_number.bedroom_display_volume';
  const LIVE = ['playing', 'paused', 'buffering'];
  const clock = (s) => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

  class HcSexyPlaylistCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._key = '';
      this._bound = false;
      this._drag = null;
    }

    set hass(h) {
      this._hass = h;
      const st = h?.states?.[SENSOR];
      const mp = h?.states?.[PLAYER];
      const key = [st?.last_updated, st?.state, mp?.state, mp?.attributes?.media_content_id, h?.states?.[SEXY]?.state, h?.states?.[VOL]?.state].join('|');
      if (!this._drag && !this._sliding && !this._seeking && key !== this._key) { this._key = key; this._render(); }
      this._tickProgress();
    }

    _call(service, data = {}) { return this._hass?.callService('sexy_playlist', service, data); }
    _mp(service, data = {}) { return this._hass?.callService('media_player', service, { entity_id: PLAYER, ...data }); }

    _vol() { return Number(this._hass?.states?.[VOL]?.state) || 0; }
    _setVol(v) {
      v = Math.max(0, Math.min(100, Math.round(v)));
      const r = this.shadowRoot.querySelector('[data-vol]');
      if (r) r.value = v;
      return this._hass?.callService('input_number', 'set_value', { entity_id: VOL, value: v });
    }

    _pos() {
      const mp = this._hass?.states?.[PLAYER];
      const a = mp?.attributes || {};
      if (a.media_position == null) return 0;
      let p = Number(a.media_position);
      if (mp.state === 'playing' && a.media_position_updated_at) p += (Date.now() - new Date(a.media_position_updated_at).getTime()) / 1000;
      return p;
    }

    _tickProgress() {
      const sr = this.shadowRoot;
      const bar = sr.querySelector('[data-seek]');
      if (!bar) return;
      const dur = Number(this._hass?.states?.[PLAYER]?.attributes?.media_duration) || 0;
      const p = Math.min(this._pos(), dur || this._pos());
      if (!this._seeking) { bar.max = dur || 1; bar.value = p; }
      const t = sr.querySelector('[data-time]');
      if (t) t.textContent = `${clock(p)} / ${clock(dur)}`;
    }

    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      const sr = this.shadowRoot;
      sr.addEventListener('click', (e) => {
        const b = e.target.closest?.('[data-act]');
        if (!b || b.disabled) return;
        const a = b.dataset.act, id = b.dataset.id;
        const attrs = this._hass?.states?.[SENSOR]?.attributes || {};
        const mp = this._hass?.states?.[PLAYER];
        if (a === 'start') this._hass.callService('input_boolean', 'turn_on', { entity_id: SEXY });
        else if (a === 'stop') this._hass.callService('input_boolean', 'turn_off', { entity_id: SEXY });
        else if (a === 'shuffle') this._call('set_shuffle', { enabled: !attrs.shuffle });
        else if (a === 'sync') this._call('set_sync', { enabled: !attrs.sync });
        else if (a === 'refresh') this._call('sync');
        else if (a === 'next') this._call('next');
        else if (a === 'prev') this._call('previous');
        else if (a === 'pp') this._mp('media_play_pause');
        else if (a === 'vol-' || a === 'vol+') this._setVol(this._vol() + (a === 'vol+' ? 5 : -5));
        else if (a === 'play') this._call('play_track', { video_id: id });
        else if (a === 'love') this._call('toggle_love', { video_id: id });
        else if (a === 'remove') {
          if (this._armed === id) { clearTimeout(this._armT); this._armed = null; this._call('remove_track', { video_id: id }); }
          else {                       // first tap arms it, second tap within 3 s removes
            this._armed = id; clearTimeout(this._armT);
            this._armT = setTimeout(() => { this._armed = null; this._key = ''; this._render(); }, 3000);
            this._render();
          }
        }
        else if (a === 'hidden') { this._showHidden = !this._showHidden; this._render(); }
        else if (a === 'restore') this._call('restore_track', { video_id: id });
      });
      sr.addEventListener('input', (e) => {
        if (e.target.closest?.('[data-seek]')) { this._seeking = true; return; }
        const r = e.target.closest?.('[data-vol]');
        if (!r) return;
        this._sliding = true;
      });
      sr.addEventListener('change', (e) => {
        const sk = e.target.closest?.('[data-seek]');
        if (sk) {
          this._mp('media_seek', { seek_position: Number(sk.value) });
          setTimeout(() => { this._seeking = false; }, 800);
          return;
        }
        const r = e.target.closest?.('[data-vol]');
        if (!r) return;
        this._setVol(Number(r.value));
        setTimeout(() => { this._sliding = false; }, 600);
      });
      // Drag to reorder (touch + mouse): grab the handle, move the row, release to save.
      sr.addEventListener('pointerdown', (e) => {
        const h = e.target.closest?.('.dh');
        if (!h) return;
        const row = h.closest('.row');
        const list = sr.querySelector('.list');
        if (!row || !list) return;
        e.preventDefault();
        const r = row.getBoundingClientRect();
        this._drag = { row, list, h, grab: e.clientY - r.top, y: e.clientY, raf: 0 };
        row.classList.add('drag');
        try { h.setPointerCapture(e.pointerId); } catch (_) { /* ignore */ }
        const loop = () => {
          const d = this._drag;
          if (!d) return;
          const lr = d.list.getBoundingClientRect();
          if (d.y < lr.top + 36) d.list.scrollTop -= 8;
          else if (d.y > lr.bottom - 36) d.list.scrollTop += 8;
          this._dragMove();
          d.raf = requestAnimationFrame(loop);
        };
        this._drag.raf = requestAnimationFrame(loop);
      });
      sr.addEventListener('pointermove', (e) => { if (this._drag) { this._drag.y = e.clientY; e.preventDefault(); } });
      const end = () => {
        const d = this._drag;
        if (!d) return;
        cancelAnimationFrame(d.raf);
        d.row.classList.remove('drag');
        d.row.style.transform = '';
        this._drag = null;
        const order = [...d.list.querySelectorAll('.row[data-rid]')].map((r) => r.dataset.rid);
        this._call('set_order', { order });
        this._key = '';
      };
      sr.addEventListener('pointerup', end);
      sr.addEventListener('pointercancel', end);
    }

    _dragMove() {
      const d = this._drag;
      if (!d) return;
      const { row, list } = d;
      row.style.transform = '';
      const others = [...list.querySelectorAll('.row[data-rid]')].filter((r) => r !== row);
      let before = null;
      for (const r of others) {
        const b = r.getBoundingClientRect();
        if (d.y < b.top + b.height / 2) { before = r; break; }
      }
      if (before ? row.nextElementSibling !== before : row !== others[others.length - 1]?.nextElementSibling) {
        list.insertBefore(row, before);
      }
      const top = row.getBoundingClientRect().top;
      row.style.transform = `translateY(${d.y - d.grab - top}px)`;
    }

    _playerHtml(a, on) {
      const mp = this._hass?.states?.[PLAYER];
      const cur = (a.tracks || []).find((t) => t.id === a.current);
      const live = LIVE.includes(mp?.state) && !!a.current;
      if (!live) {
        return on ? '<div class="startw"><div class="sub">Starting…</div></div>' : '';   // on/off: the shared button above the card
      }
      const playing = mp.state === 'playing';
      const title = cur?.title || mp.attributes.media_title || 'Playing';
      const v = Math.round(this._vol());
      return `<div class="player">
        <div class="pt">
          <div class="pm"><div class="ttl">${esc(title)}</div><div class="sub" data-time>0:00 / 0:00</div></div></div>
        <input class="seek" type="range" min="0" max="1" step="1" value="0" data-seek aria-label="Position">
        <div class="crow">
        <div class="ctl">
          <button class="cb" data-act="prev" title="Previous"><ha-icon icon="mdi:skip-previous"></ha-icon></button>
          <button class="cb big" data-act="pp" title="${playing ? 'Pause' : 'Play'}"><ha-icon icon="${playing ? 'mdi:pause' : 'mdi:play'}"></ha-icon></button>
          <button class="cb big" data-act="stop" title="Stop"><ha-icon icon="mdi:stop"></ha-icon></button>
          <button class="cb" data-act="next" title="Next"><ha-icon icon="mdi:skip-next"></ha-icon></button>
        </div>
        <div class="vol"><button class="cb" data-act="vol-" title="Volume down"><ha-icon icon="mdi:minus"></ha-icon></button>
          <input type="range" min="0" max="100" step="1" value="${v}" data-vol aria-label="Bedroom display volume">
          <button class="cb" data-act="vol+" title="Volume up"><ha-icon icon="mdi:plus"></ha-icon></button></div>
        </div></div>`;
    }

    _render() {
      if (!this.shadowRoot) return;
      const st = this._hass?.states?.[SENSOR];
      const old = this.shadowRoot.querySelector('.list');
      const top = old ? old.scrollTop : 0;
      if (!st) {
        this.shadowRoot.innerHTML = '<div style="padding:18px 4px;font-size:12px;color:rgba(255,255,255,.6)">The playlist service is not running yet (restart Home Assistant once to load it).</div>';
        return;
      }
      const a = st.attributes;
      const on = this._hass.states[SEXY]?.state === 'on';
      const tracks = a.tracks || [];
      const status = a.error ? 'Failed to sync' : '';
      this.shadowRoot.innerHTML = `<style>
        :host{display:flex;flex-direction:column;min-height:0;color:#fff;font-family:"Hanken Grotesk",Roboto,system-ui,sans-serif}
        .startw{flex:none;display:flex;flex-direction:row;align-items:center;justify-content:flex-start;gap:10px;margin:12px 0 0}
        .round{width:46px;height:46px;border:0;border-radius:50%;background:rgba(255,255,255,.9);color:#1d1d1f;cursor:pointer;display:flex;align-items:center;justify-content:center;transition:transform .1s}
        .round:active{transform:scale(.95)}
        .round ha-icon{--mdc-icon-size:26px}
        .seek{display:block;width:100%;height:24px;margin:6px 0 2px;accent-color:#fff;touch-action:pan-y}
        .player{flex:none;margin:10px 0 0;padding:0;width:100%;box-sizing:border-box}
        .pt{display:flex;gap:10px;align-items:center}
        .pt img,.pt>ha-icon{width:64px;height:36px;flex:none;border-radius:6px;object-fit:cover;background:rgba(255,255,255,.1);--mdc-icon-size:22px;display:flex;align-items:center;justify-content:center}
        .pm{min-width:0}
        .ttl{font-size:13px;font-weight:600;line-height:1.25;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical}
        .sub{font-size:10px;color:var(--fg-3,rgba(255,255,255,.55));margin-top:2px}
        .ctl{display:flex;justify-content:flex-start;align-items:center;gap:6px;flex:none}
        .cb{width:38px;height:38px;border:0;border-radius:50%;background:none;color:#fff;cursor:pointer;display:flex;align-items:center;justify-content:center}
        .cb ha-icon{--mdc-icon-size:22px}
        .cb:hover{background:rgba(255,255,255,.14)}
        .cb.big{width:46px;height:46px;background:rgba(255,255,255,.9);color:#1d1d1f}
        .cb.big ha-icon{--mdc-icon-size:26px}
        .crow{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:6px}
        .vol{display:flex;align-items:center;gap:2px;flex:1 1 0;min-width:0;margin:0}
        .vol .cb{width:34px;height:34px;background:rgba(255,255,255,.08)}
        .vol input{flex:1 1 0;width:100%;min-width:0;height:30px;accent-color:#fff;touch-action:pan-y}
        .bar{flex:none;display:flex;flex-wrap:wrap;gap:8px;margin:2px 0 8px}
        .pill{display:inline-flex;align-items:center;justify-content:center;width:38px;height:38px;padding:0;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:50%;background:rgba(255,255,255,.08);color:var(--fg-2,rgba(255,255,255,.72));cursor:pointer}
        .pill ha-icon{--mdc-icon-size:20px}
        .pill.on{background:rgba(255,255,255,.9);color:#1d1d1f}
        .pill:hover{background:rgba(255,255,255,.18)} .pill.on:hover{background:#fff}
        .stat{flex:none;margin:0 0 8px;font-size:11px;letter-spacing:.3px;color:var(--fg-3,rgba(255,255,255,.55))}
        .list{flex:1;min-height:80px;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;padding-right:0;position:relative}
        .row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;gap:2px;align-items:center;padding:7px 0;border-bottom:1px solid rgba(255,255,255,.08);background:transparent}
        .row.cur{background:rgba(255,255,255,.1);border-radius:10px;padding-left:8px;padding-right:2px}
        .row.drag{position:relative;z-index:5;background:#3a3a44;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.5);opacity:.95}
        .ix{font-size:11px;text-align:center;color:var(--fg-3,rgba(255,255,255,.5))}
        .ix ha-icon{--mdc-icon-size:16px;color:#81c784}
        .nm{font-size:13px;line-height:1.3;overflow-wrap:anywhere;cursor:pointer}
        .nm small{display:block;font-size:10px;color:var(--fg-3,rgba(255,255,255,.5))}
        .ib,.dh{width:32px;height:32px;padding:0;border:0;border-radius:8px;background:none;color:var(--fg-3,rgba(255,255,255,.55));cursor:pointer;display:flex;align-items:center;justify-content:center}
        .ib ha-icon,.dh ha-icon{--mdc-icon-size:20px}
        .ib:hover{background:rgba(255,255,255,.12);color:#fff}
        .ib.love.on{color:#ff6b9d}
        .ib.rm.arm{background:#c62828;color:#fff}
        .hid{flex:none;margin:0 0 8px;padding:6px 8px;border-radius:12px;background:rgba(255,255,255,.06);max-height:130px;overflow-y:auto}
        .hid .hr{display:flex;align-items:center;gap:6px;padding:4px 0;font-size:12px}
        .hid .hr span{flex:1;min-width:0;overflow-wrap:anywhere}
        .dh{cursor:grab;touch-action:none;-webkit-user-select:none;user-select:none}
        .none{padding:18px 4px;font-size:12px;color:var(--fg-3,rgba(255,255,255,.55))}
      </style>
      <div class="bar">
        <button class="pill ${a.shuffle ? 'on' : ''}" data-act="shuffle" title="Shuffle ${a.shuffle ? 'on' : 'off'}" aria-label="Shuffle ${a.shuffle ? 'on' : 'off'}"><ha-icon icon="${a.shuffle ? 'mdi:shuffle-variant' : 'mdi:shuffle-disabled'}"></ha-icon></button>
        <button class="pill ${a.sync ? 'on' : ''}" data-act="sync" title="Sync ${a.sync ? 'on' : 'off'}: ${a.sync ? 'the playlist is fetched again every time Sexy Time turns on and follows YouTube' : 'your own order is kept and you can drag to reorder'}" aria-label="Sync ${a.sync ? 'on' : 'off'}"><ha-icon icon="${a.sync ? 'mdi:sync' : 'mdi:sync-off'}"></ha-icon></button>
        <button class="pill" data-act="refresh" title="Fetch the playlist now" aria-label="Fetch the playlist now"><ha-icon icon="mdi:cloud-download-outline"></ha-icon></button>
        ${(a.hidden || []).length ? `<button class="pill ${this._showHidden ? 'on' : ''}" data-act="hidden" title="Removed songs (${a.hidden.length})" aria-label="Removed songs"><ha-icon icon="mdi:delete-restore"></ha-icon></button>` : ''}
      </div>
      ${this._showHidden && (a.hidden || []).length ? `<div class="hid">${a.hidden.map((h) => `<div class="hr"><span>${esc(h.title)}</span><button class="ib" data-act="restore" data-id="${esc(h.id)}" title="Put back in the playlist" aria-label="Restore"><ha-icon icon="mdi:restore"></ha-icon></button></div>`).join('')}</div>` : ''}
      ${status ? `<div class="stat">${status}</div>` : ''}
      <div class="list">${tracks.length ? tracks.map((t, i) => `<div class="row ${t.id === a.current ? 'cur' : ''} " data-rid="${esc(t.id)}">
          <span class="nm" data-act="play" data-id="${esc(t.id)}" title="Play this track">${esc(t.title)}<small>${dur(t.duration)}</small></span>
          <button class="ib love ${t.loved ? 'on' : ''}" data-act="love" data-id="${esc(t.id)}" title="${t.loved ? 'Loved: played more often when shuffling' : 'Love: play more often when shuffling'}"><ha-icon icon="${t.loved ? 'mdi:heart' : 'mdi:heart-outline'}"></ha-icon></button>
          <button class="ib rm ${this._armed === t.id ? 'arm' : ''}" data-act="remove" data-id="${esc(t.id)}" title="${this._armed === t.id ? 'Tap again to remove from the playlist' : 'Remove from the playlist'}" aria-label="Remove from the playlist"><ha-icon icon="${this._armed === t.id ? 'mdi:delete' : 'mdi:close'}"></ha-icon></button>
          ${a.sync ? '' : '<span class="dh" title="Drag to reorder"><ha-icon icon="mdi:drag"></ha-icon></span>'}
        </div>`).join('') : '<div class="none">No tracks yet. Turn Sexy Time on, or press Fetch now.</div>'}</div>
      ${this._playerHtml(a, on)}`;
      const list = this.shadowRoot.querySelector('.list');
      if (list) list.scrollTop = top;
      this._tickProgress();
    }
  }

  if (!customElements.get('hc-sexy-playlist-card')) customElements.define('hc-sexy-playlist-card', HcSexyPlaylistCard);


  const walk = (root, out) => {
    for (const n of root.querySelectorAll('*')) {
      if (n.localName === 'aether-opaline') out.push(n);
      if (n.shadowRoot) walk(n.shadowRoot, out);
    }
    return out;
  };
  const activeHost = () => {
    const all = walk(document, []);
    return all.find((el) => el.isConnected && el.shadowRoot) || all[0] || null;
  };

  // shared frame (hcn-ui-components.js HcnUI.modal) + the shared on/off button (sexy time); the card is this modal's own
  const hcnUI = () => window.HcnUI?.modal ? Promise.resolve(window.HcnUI) : import('/local/hcn-ui-components.js?v=3.0.264').then(() => window.HcnUI, () => null);
  const open = (host) => {
    host = host?.shadowRoot ? host : activeHost();
    if (!host) return;
    hcnUI().then((UI) => UI?.modal({
      host, key: 'sexy', tag: 'hc-sexy-playlist-card',
      title: host.config?.cards?.[SEXY]?.name || 'Sexy time playlist',
      style: 'box-sizing:border-box;padding:16px 10px 10px;width:600px;height:680px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);min-width:0;overflow:hidden;display:flex;flex-direction:column',
      cardStyle: 'flex:1;min-height:0',
      automations: [SEXY],
      power: { on: (h) => (h?.states?.[SEXY] ? h.states[SEXY].state === 'on' : null), set: (h, on) => h.callService('input_boolean', on ? 'turn_on' : 'turn_off', { entity_id: SEXY }) },
      setup: (card, hass) => hass.callService('sexy_playlist', 'sync', {}),   // the playlist may have changed on YouTube: re-read its video ids
    }));
  };

  const cfgEntityId = (cfg) => cfg?.e?.id || cfg?.e?.entity_id || cfg?.e?.state?.entity_id
    || cfg?.s?.entity_id || cfg?.id || (typeof cfg?.entity === 'string' ? cfg.entity : null);

  const isSexyCfg = (cfg) => {
    if (!cfg || typeof cfg !== 'object') return false;
    if (SEXY_IDS.has(cfgEntityId(cfg))) return true;
    const name = cfg?.e?.state?.attributes?.friendly_name || cfg?.e?.name || cfg?.name || '';
    return /^(is sexy time|sexy time)$/i.test(String(name).trim());
  };
  const isSexyRef = (v) => SEXY_IDS.has(v) || SEXY_IDS.has(v?.entity_id) || SEXY_IDS.has(v?.entityId) || isSexyCfg(v);

  const wrapPopupAccessor = (P) => {
    if (P.__hcSexyPopupAccessor) return;
    const d = Object.getOwnPropertyDescriptor(P, 'popup');
    if (!d?.set) return;
    Object.defineProperty(P, 'popup', {
      configurable: d.configurable,
      enumerable: d.enumerable,
      get: d.get,
      set(v) {
        if (location.pathname.startsWith(DASH) && isSexyCfg(v)) { d.set.call(this, null); open(this); return; }
        d.set.call(this, v);
      },
    });
    P.__hcSexyPopupAccessor = true;
  };

  customElements.whenDefined('aether-opaline').then((C) => {
    const P = C.prototype;
    wrapPopupAccessor(P);
    if (!P.__hcSexyModalPopup) {
      P.__hcSexyModalPopup = true;
      const origPopup = P.openPopup;
      P.openPopup = function (cfg) {
        if (location.pathname.startsWith(DASH) && isSexyCfg(cfg)) { this.popup = null; open(this); return; }
        return origPopup.apply(this, arguments);
      };
    }
    if (!P.__hcSexyModalInfo) {
      P.__hcSexyModalInfo = true;
      const orig = P.moreInfo;
      P.moreInfo = function (id) {
        if (location.pathname.startsWith(DASH) && isSexyRef(id)) { open(this); return; }
        return orig.apply(this, arguments);
      };
    }
    document.addEventListener('hass-more-info', (e) => {
      if (!location.pathname.startsWith(DASH)) return;
      if (!isSexyRef(e.detail?.entityId || e.detail?.entity_id)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      open(activeHost());
    }, true);
  });

})();
