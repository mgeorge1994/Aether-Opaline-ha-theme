/*
 * Guest-mode long-press modal for the Aether Opaline dashboard.
 *
 * Hold the "Toggle guest mode" card to open a native Aether Opaline-style popup instead
 * of Home Assistant's generic more-info dialog. The popup lists everything
 * guest mode changes, grouped by room, with an icon, name and status.
 * User-added rows are stored in HA frontend user data under a private key.
 */
(() => {
  'use strict';

  if (window.__hcGuestModalInstalled) return;
  window.__hcGuestModalInstalled = true;

  const DASH = '/aether-opaline';
  const GUEST = 'input_boolean.is_guest';
  const STORE_KEY = 'hc_guest_mode_items';

  /* Fully paused by a `is_guest == off` condition. */
  const PAUSED = [
    { id: 'automation.bathroom_door_automation', room: 'Bathroom', icon: 'mdi:door' },
    { id: 'automation.bathroom_mirror_stay_off_after_power_glitch', room: 'Bathroom', icon: 'mdi:vanity-light' },
    { id: 'automation.bathroom_bath_prompt_reset', room: 'Bathroom', icon: 'mdi:bell-ring-outline' },
    { id: 'automation.bathroom_clear_bath_mode_prompt_on_door_open', room: 'Bathroom', icon: 'mdi:bell-off-outline' },
    { id: 'automation.bathroom_turn_on_bath_mode_from_notification', room: 'Bathroom', icon: 'mdi:bell-plus-outline' },
    { id: 'automation.bathroom_bath_mode_off_when_door_open_5_min', room: 'Bathroom', icon: 'mdi:timer-off-outline' },
    { id: 'automation.bathroom_bath_mode_color_gradient', room: 'Bathroom', icon: 'mdi:palette' },
    { id: 'automation.bathroom_bath_mode_off_restore_white', room: 'Bathroom', icon: 'mdi:lightbulb' },
    { id: 'automation.auto_turn_bathroom_fan_off', room: 'Bathroom', icon: 'mdi:fan' },
    { id: 'automation.livingroom_tv_paused_red', room: 'Living Room', icon: 'mdi:television' },
    { id: 'automation.livingroom_game_mode_off_warm_white', room: 'Living Room', icon: 'mdi:gamepad-variant' },
    { id: 'automation.livingroom_game_mode_smooth_color_cycle', room: 'Living Room', icon: 'mdi:gamepad-variant' },
  ];

  /* Not paused: guest mode changes what these automations do. */
  const OVERRIDDEN = [
    { id: 'automation.livingroom_ceiling_day_night_brightness', room: 'Living Room', icon: 'mdi:lightbulb', label: 'Ceiling day/night brightness' },
    { id: 'automation.livingroom_ceiling_brightness_monitor', room: 'Living Room', icon: 'mdi:brightness-6', label: 'Ceiling brightness monitor' },
    { id: 'automation.livingroom_sun_based_brightness', room: 'Living Room', icon: 'mdi:weather-sunset', label: 'Sun-based brightness' },
    { id: 'automation.livingroom_tv_on_mode_color', room: 'Living Room', icon: 'mdi:television', label: 'TV on mode colour' },
    { id: 'automation.livingroom_tv_volume_visualizer', room: 'Living Room', icon: 'mdi:volume-high', label: 'TV volume effect' },
    { id: 'automation.livingroom_guest_mode_brightness', room: 'Living Room', icon: 'mdi:lightbulb', label: 'Guest brightness hold' },
    { id: 'automation.livingroom_guest_mode_save_colors', room: 'Living Room', icon: 'mdi:palette', label: 'Guest colour save' },
  ];

  const BASE = PAUSED.map((x) => ({ ...x, mode: 'paused' }))
    .concat(OVERRIDDEN.map((x) => ({ ...x, mode: 'override' })));
  const ROOM_ORDER = ['Bathroom', 'Living Room'];

  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));

  const guestOn = (h) => h?.states?.[GUEST]?.state === 'on';

  const iconFor = (id, state) => state?.attributes?.icon || (() => {
    const domain = String(id || '').split('.')[0];
    const map = {
      light: 'mdi:lightbulb', fan: 'mdi:fan', switch: 'mdi:toggle-switch',
      media_player: 'mdi:television', automation: 'mdi:robot',
      binary_sensor: 'mdi:door', input_boolean: 'mdi:toggle-switch',
      climate: 'mdi:thermostat', cover: 'mdi:window-shutter',
      lock: 'mdi:lock', sensor: 'mdi:gauge', script: 'mdi:script-text',
    };
    return map[domain] || 'mdi:dots-grid';
  })();

  const areaName = (hass, id) => {
    if (!id) return '';
    if (hass?.areas?.[id]?.name) return hass.areas[id].name;
    const found = Object.values(hass?.areas || {}).find((a) => a?.area_id === id);
    return found?.name || id;
  };

  const areaOptions = (hass) => Object.entries(hass?.areas || {})
    .map(([key, a]) => ({ id: a?.area_id || key, name: a?.name || key }))
    .sort((a, b) => String(a.name).localeCompare(String(b.name)));

  const detectArea = (hass, id, kind) => {
    if (!hass) return null;
    if (kind === 'device') return hass.devices?.[String(id).slice(7)]?.area_id || null;
    const reg = hass.entities?.[id];
    return reg?.area_id || (reg?.device_id && hass.devices?.[reg.device_id]?.area_id) || null;
  };

  const friendly = (hass, id) => hass?.states?.[id]?.attributes?.friendly_name || id;

  class HcGuestModalCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._room = ROOM_ORDER[0];
      this._custom = [];
      this._hidden = [];
      this._groups = {};
      this._open = new Set();
      this._menu = null;
      this._bound = false;
      this._lastKey = '';
      this._loadPromise = null;
    }

    set hass(h) {
      this._hass = h;
      if (!h?.callWS) return;
      if (!this._loadPromise) {
        this._loadPromise = (async () => {
          try {
            let val = null;
            try { val = (await h.callWS({ type: 'frontend/get_system_data', key: STORE_KEY }))?.value; } catch (e) { /* non-admin or old HA */ }
            if (val == null) {
              val = (await h.callWS({ type: 'frontend/get_user_data', key: STORE_KEY }))?.value;
              this._migrate = val != null;
            }
            const items = Array.isArray(val) ? val : (val?.items || []);
            this._custom = items.filter((x) => x && x.id && x.room);
            this._hidden = Array.isArray(val?.hidden) ? val.hidden : [];
            this._groups = (val && typeof val.groups === 'object' && !Array.isArray(val.groups)) ? val.groups : {};
            if (this._migrate) this.saveItems(this._custom);
          } catch (e) {
            console.warn('[hc-guest-modal] could not load saved rows', e);
            this._custom = [];
          }
        })();
      }
      this._loadPromise.then(() => {
        const k = this._key();
        if (k !== this._lastKey) { this._lastKey = k; this._render(); }
      });
    }

    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      const sr0 = this.shadowRoot;
      const cancelPress = () => { clearTimeout(this._press); this._press = null; };
      sr0.addEventListener('pointerdown', (e) => {
        const row = e.target.closest?.('.row[data-id]');
        if (!row || e.target.closest?.('button')) return;
        cancelPress();
        this._press = setTimeout(() => {
          this._press = null;
          this._suppress = Date.now() + 600;
          this._openMenu(row.dataset.id);
        }, 500);
      });
      ['pointerup', 'pointerleave', 'pointercancel', 'scroll'].forEach((t) => sr0.addEventListener(t, cancelPress, true));
      sr0.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.row[data-id]')) e.preventDefault(); });
      sr0.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && e.target.closest?.('[data-newname]')) sr0.querySelector('[data-creategroup]')?.click();
      });
      this.shadowRoot.addEventListener('click', (e) => {
        if (this._suppress && Date.now() < this._suppress) { e.stopPropagation(); return; }
        const gh = e.target.closest?.('[data-grp]');
        if (gh) {
          const k = `${this._room}|${gh.dataset.grp}`;
          if (this._open.has(k)) this._open.delete(k); else this._open.add(k);
          this._render();
          return;
        }
        if (e.target.closest?.('[data-menu-cancel]')) { this._menu = null; this._render(); return; }
        const lg = e.target.closest?.('[data-linkgroup]');
        if (lg) { this.setGroup(this._menu.id, lg.dataset.linkgroup); return; }
        if (e.target.closest?.('[data-unlink]')) { this.setGroup(this._menu.id, null); return; }
        if (e.target.closest?.('[data-creategroup]')) {
          const v = this.shadowRoot.querySelector('[data-newname]')?.value.trim();
          if (v) this.setGroup(this._menu.id, v);
          return;
        }
        if (e.target.closest?.('[data-close]')) {
          this.dispatchEvent(new CustomEvent('hc-guest-close', { bubbles: true, composed: true }));
          return;
        }
        if (e.target.closest?.('[data-room]')) {
          this._room = e.target.closest('[data-room]').dataset.room;
          this._lastKey = '';
          this._render();
          return;
        }
        if (e.target.closest?.('[data-add]')) {
          this.onAdd?.();
          return;
        }
        const rm = e.target.closest?.('[data-remove]');
        if (rm) { this.removeItem(Number(rm.dataset.remove)); return; }
        const rb = e.target.closest?.('[data-remove-base]');
        if (rb) this.removeBase(rb.dataset.removeBase);
      });
      if (this._hass) this._render();
    }

    _key() {
      return [this._room, guestOn(this._hass) ? 'on' : 'off',
        (this._custom || []).map((x) => `${x.id}@${x.room}`).join(','), (this._hidden || []).join(','), JSON.stringify(this._groups || {})].join('|');
    }

    _rooms() {
      const out = [...ROOM_ORDER];
      for (const x of this._custom) if (!out.includes(x.room)) out.push(x.room);
      return out;
    }

    _items() {
      const custom = (this._custom || []).map((x, index) => ({
        ...x,
        mode: 'paused',
        label: x.name || friendly(this._hass, x.id),
        icon: x.icon || iconFor(x.id),
        customIndex: index,
      }));
      return BASE.filter((x) => !(this._hidden || []).includes(x.id)).concat(custom);
    }

    async addItem(item) {
      const arr = (this._custom || []).slice();
      if (BASE.some((x) => x.id === item.id && !(this._hidden || []).includes(x.id)) || arr.some((x) => x.id === item.id)) return;
      const groups = { ...(this._groups || {}) };
      if (item.group) groups[item.id] = item.group; else delete groups[item.id];
      const { group, ...clean } = item;
      if ((this._hidden || []).includes(item.id)) {
        await this.saveItems(arr, this._hidden.filter((i) => i !== item.id), groups);
        return;
      }
      arr.push(clean);
      await this.saveItems(arr, undefined, groups);
    }

    async removeItem(index) {
      const arr = (this._custom || []).slice();
      if (!arr[index]) return;
      const groups = { ...(this._groups || {}) };
      delete groups[arr[index].id];
      arr.splice(index, 1);
      await this.saveItems(arr, undefined, groups);
    }

    async removeBase(id) {
      const hidden = (this._hidden || []).slice();
      if (!hidden.includes(id)) hidden.push(id);
      const groups = { ...(this._groups || {}) };
      delete groups[id];
      await this.saveItems((this._custom || []).slice(), hidden, groups);
    }

    async setGroup(id, name) {
      const groups = { ...(this._groups || {}) };
      if (name) { groups[id] = name; this._open.add(`${this._room}|${name}`); } else delete groups[id];
      this._menu = null;
      await this.saveItems((this._custom || []).slice(), undefined, groups);
    }

    existingGroups(room) {
      const rl = String(room || '').toLowerCase();
      const names = new Set();
      for (const x of this._items()) {
        const g = (this._groups || {})[x.id];
        if (g && String(x.room).toLowerCase() === rl) names.add(g);
      }
      return [...names].sort((a, b) => a.localeCompare(b));
    }

    async saveItems(arr, hidden = this._hidden || [], groups = this._groups || {}) {
      const value = { items: arr, hidden, groups };
      try {
        try {
          await this._hass.callWS({ type: 'frontend/set_system_data', key: STORE_KEY, value });
        } catch (e) {
          await this._hass.callWS({ type: 'frontend/set_user_data', key: STORE_KEY, value });
        }
        this._custom = arr;
        this._hidden = hidden;
        this._groups = groups;
        this._lastKey = '';
        this._render();
      } catch (e) {
        console.warn('[hc-guest-modal] could not save rows', e);
      }
    }

    _openMenu(id) {
      const it = this._items().find((x) => x.id === id);
      if (!it) return;
      this._menu = { id, name: it.label || friendly(this._hass, id), room: it.room };
      this._render();
    }

    _menuHtml() {
      const m = this._menu;
      const cur = (this._groups || {})[m.id];
      const gs = this.existingGroups(m.room);
      return `<div class="menu">
        <div class="mt">${cur ? 'Linked to' : 'Link to a group'}<b>${esc(m.name)}</b></div>
        ${cur ? `<div class="cur"><ha-icon icon="mdi:link-variant"></ha-icon> Linked with group “${esc(cur)}”</div>` : ''}
        ${gs.length ? `<div class="lbl">Existing groups in ${esc(m.room)}</div>${gs.map((g) => `<button class="gb ${g === cur ? 'on' : ''}" data-linkgroup="${esc(g)}"><ha-icon icon="mdi:folder-outline"></ha-icon><span>${esc(g)}</span></button>`).join('')}` : '<div class="lbl">No groups in this room yet</div>'}
        <div class="lbl">New group</div>
        <div class="newg"><input data-newname placeholder="e.g. Auto mirror / fan off on door" maxlength="60"><button class="add" data-creategroup>Create</button></div>
        <div class="acts">${cur ? '<button class="add" data-unlink>Remove from group</button>' : ''}<button class="add" data-menu-cancel>Cancel</button></div>
      </div>`;
    }

    _rowHtml(x, on, child) {
      const status = x.mode === 'override'
        ? (on ? ['Overridden', 'ov'] : ['Normal', 'on'])
        : (on ? ['Disabled', 'off'] : ['Enabled', 'on']);
      const label = x.label || friendly(this._hass, x.id);
      return `<div class="row ${child ? 'child' : ''}" data-id="${esc(x.id)}">
          <ha-icon class="ic" icon="${esc(x.icon || iconFor(x.id))}"></ha-icon>
          <span class="nm" title="${esc(label)}">${esc(label)}</span>
          <span class="st ${status[1]}">${status[0]}</span>
          ${x.customIndex !== undefined ? `<button class="rm" data-remove="${x.customIndex}" title="Delete">×</button>` : `<button class="rm" data-remove-base="${esc(x.id)}" title="Delete">×</button>`}
        </div>`;
    }

    _listHtml(items, on) {
      const groups = new Map();
      const loose = [];
      for (const x of items) {
        const g = (this._groups || {})[x.id];
        if (g) { if (!groups.has(g)) groups.set(g, []); groups.get(g).push(x); } else loose.push(x);
      }
      let html = '';
      for (const [name, arr] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
        const open = this._open.has(`${this._room}|${name}`);
        const offCount = arr.filter((x) => x.mode !== 'override').length;
        const chip = on ? ['Disabled', 'off'] : ['Enabled', 'on'];
        html += `<div class="row grp" data-grp="${esc(name)}">
          <ha-icon class="ic" icon="${open ? 'mdi:folder-open-outline' : 'mdi:folder-outline'}"></ha-icon>
          <span class="nm"><b>${esc(name)}</b><span class="cnt"> · ${arr.length} item${arr.length === 1 ? '' : 's'}</span></span>
          <span class="st ${offCount ? chip[1] : 'ov'}">${offCount ? chip[0] : 'Overridden'}</span>
          <span class="chev"><ha-icon icon="${open ? 'mdi:chevron-up' : 'mdi:chevron-down'}"></ha-icon></span>
        </div>${open ? arr.map((x) => this._rowHtml(x, on, true)).join('') : ''}`;
      }
      return html + loose.map((x) => this._rowHtml(x, on, false)).join('');
    }

    _render() {
      if (!this.shadowRoot) return;
      const rooms = this._rooms();
      if (!rooms.includes(this._room)) this._room = rooms[0];
      const on = guestOn(this._hass);
      const items = this._items().filter((x) => x.room === this._room);
      this.shadowRoot.innerHTML = `<style>
        :host{display:flex;flex-direction:column;min-height:0;color:#fff;font-family:"Hanken Grotesk",Roboto,system-ui,sans-serif}
        .hint,.top,.nav,.hint2{flex:none}
        .list{flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;padding-right:2px}
        .hint{margin:2px 0 10px;font-size:11px;letter-spacing:.3px;color:var(--fg-3,rgba(255,255,255,.55))}
        .top{display:flex;justify-content:flex-end;margin:0 0 8px}
        .add{height:30px;padding:0 12px;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:999px;background:rgba(255,255,255,.1);color:#fff;font:inherit;font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
        .add:hover{background:rgba(255,255,255,.18)}
        .nav{display:flex;width:100%;margin:14px 0 12px}
        .tabs{display:flex;width:100%;gap:3px;padding:3px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.18));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
        .tabs button{flex:1;height:30px;padding:0 8px;border:0;border-radius:999px;background:none;color:var(--fg-2,rgba(255,255,255,.72));font:inherit;font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
        .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
        .row{display:grid;grid-template-columns:26px minmax(0,1fr) auto 24px;gap:8px;align-items:center;padding:9px 4px;border-bottom:1px solid rgba(255,255,255,.08)}
        .ic{font-size:20px;color:var(--fg-2,rgba(255,255,255,.78))}
        .nm{font-size:13px;white-space:normal;overflow-wrap:anywhere;line-height:1.3}
        .st{font-size:10px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;padding:4px 8px;border-radius:999px;white-space:nowrap}
        .st.off{background:rgba(239,83,80,.18);color:#ff8a80}
        .st.on{background:rgba(76,175,80,.18);color:#81c784}
        .st.ov{background:rgba(255,183,77,.2);color:#ffcc80}
        .rm{width:20px;height:20px;padding:0;border:0;border-radius:6px;background:rgba(255,255,255,.08);color:var(--fg-3,rgba(255,255,255,.55));font-size:14px;line-height:18px;cursor:pointer}
        .rm:hover{background:rgba(239,83,80,.2);color:#fff}
        .hint2{margin:-4px 0 6px;font-size:10px;color:var(--fg-3,rgba(255,255,255,.45))}
        .row{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
        .row.grp{cursor:pointer;background:rgba(255,255,255,.05);border-radius:10px;border-bottom:0;margin:4px 0}
        .row.grp .cnt{font-size:11px;color:var(--fg-3,rgba(255,255,255,.55))}
        .row.child{margin-left:18px;border-left:2px solid rgba(255,255,255,.14);padding-left:8px}
        .chev{display:flex;justify-content:center;color:var(--fg-3,rgba(255,255,255,.55))}
        .menu{padding:6px 2px}
        .menu .mt{font-size:11px;letter-spacing:.6px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55))}
        .menu .mt b{display:block;margin-top:2px;font-size:14px;letter-spacing:0;text-transform:none;color:#fff;font-weight:600}
        .menu .cur{margin:8px 0 0;font-size:12px;color:#81c784;display:flex;gap:6px;align-items:center}
        .menu .lbl{margin:14px 0 6px;font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55))}
        .gb{display:flex;align-items:center;gap:8px;width:100%;padding:9px 10px;margin-bottom:4px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:rgba(255,255,255,.06);color:#fff;font:inherit;font-size:13px;text-align:left;cursor:pointer}
        .gb.on{background:rgba(255,255,255,.18)}
        .newg{display:flex;gap:8px}
        .newg input{flex:1;min-width:0;height:32px;padding:0 10px;box-sizing:border-box;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:10px;background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:12px;outline:none}
        .acts{display:flex;justify-content:flex-end;gap:8px;margin-top:16px}
        .none{padding:18px 4px;font-size:12px;color:var(--fg-3,rgba(255,255,255,.55))}
      </style>
      <div class="hint">Guest mode is <b>${on ? 'ON' : 'OFF'}</b> · ${items.length} item${items.length === 1 ? '' : 's'} in ${esc(this._room)}</div>
      <div class="top"><button class="add" data-add>+ Add item</button></div>
      <div class="nav"><div class="tabs">${rooms.map((r) => `<button data-room="${esc(r)}" class="${r === this._room ? 'on' : ''}">${esc(r)}</button>`).join('')}</div></div>
      <div class="hint2">Hold a row to link it to a group.</div>
      <div class="list">${this._menu ? this._menuHtml() : (items.length ? this._listHtml(items, on) : '<div class="none">Nothing listed for this room yet. Use + Add item.</div>')}</div>`;
    }
  }

  class HcGuestChooserCard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: 'open' });
      this._type = 'entity';
      this._term = '';
      this._selected = null;
      this._room = '';
      this._bound = false;
      this._entriesCache = [];
      this._group = '';
      this._newGroup = '';
    }

    _groupNames() {
      const room = areaName(this._hass, this._room);
      return this.groupsFor ? this.groupsFor(room) : [];
    }

    set hass(h) {
      this._hass = h;
      if (!this._bound) this._render();
    }

    connectedCallback() {
      if (this._bound) return;
      this._bound = true;
      const sr = this.shadowRoot;
      sr.addEventListener('input', (e) => {
        if (e.target.closest?.('[data-newgroup]')) { this._newGroup = e.target.value; return; }
        if (e.target.closest?.('[data-search]')) {
          this._term = e.target.value.trim().toLowerCase();
          this._renderList();
        }
      });
      sr.addEventListener('change', (e) => {
        if (e.target.closest?.('[data-room]')) { this._room = e.target.value; this._group = ''; this._rerenderGroup(); }
        if (e.target.closest?.('[data-group]')) { this._group = e.target.value; this._rerenderGroup(); }
        this._updateConfirm();
      });
      sr.addEventListener('click', (e) => {
        const t = e.target.closest?.('[data-type]');
        if (t) {
          this._type = t.dataset.type;
          this._group = '';
          this._selected = null;
          this._room = '';
          this._render();
          return;
        }
        const p = e.target.closest?.('[data-pick]');
        if (p) {
          this._selected = this._entriesCache[Number(p.dataset.pick)] || null;
          this._room = this._selected?.area || '';
          const sel = sr.querySelector('[data-room]');
          if (sel && this._room) sel.value = this._room;
          this._group = '';
          this._rerenderGroup();
          this._renderList();
          this._updateLabel();
          this._updateConfirm();
          return;
        }
        if (e.target.closest?.('[data-confirm]')) {
          if (!this._selected || !this._room) return;
          this.onAdd?.({
            id: this._selected.id,
            room: areaName(this._hass, this._room),
            group: this._group === '__new__' ? this._newGroup.trim() : this._group,
            type: this._selected.kind,
            name: this._selected.name,
            icon: this._selected.icon,
          });
        }
      });
      if (this._hass) this._render();
    }

    _entries() {
      const h = this._hass;
      if (!h) return [];
      let out = [];
      if (this._type === 'device') {
        out = Object.values(h.devices || {}).map((d) => {
          const id = `device:${d.id || d.device_id}`;
          const rep = Object.entries(h.entities || {})
            .find(([, r]) => r?.device_id === (d.id || d.device_id))?.[0];
          return {
            kind: 'device', id,
            name: d.name_by_user || d.name || d.id || 'Device',
            area: d.area_id || null,
            icon: rep ? iconFor(rep, h.states?.[rep]) : 'mdi:devices',
          };
        });
      } else {
        const automation = this._type === 'automation';
        out = Object.keys(h.states || {})
          .filter((id) => automation ? id.startsWith('automation.') : !id.startsWith('automation.'))
          .map((id) => ({
            kind: automation ? 'automation' : 'entity',
            id,
            name: friendly(h, id),
            area: detectArea(h, id, automation ? 'automation' : 'entity'),
            icon: iconFor(id, h.states[id]),
          }));
      }
      return out.filter((x) => !this._term
        || String(x.name).toLowerCase().includes(this._term)
        || String(x.id).toLowerCase().includes(this._term))
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    }

    _render() {
      if (!this.shadowRoot) return;
      const areas = areaOptions(this._hass);
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;color:#fff;font-family:"Hanken Grotesk",Roboto,system-ui,sans-serif}
        .tabs{display:flex;gap:3px;padding:3px;border-radius:999px;background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.18));margin-bottom:10px}
        .tabs button{flex:1;height:28px;border:0;border-radius:999px;background:none;color:var(--fg-2,rgba(255,255,255,.72));font:inherit;font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;cursor:pointer}
        .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
        input[type=search],select{width:100%;box-sizing:border-box;height:34px;padding:0 10px;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:10px;background:rgba(255,255,255,.08);color:#fff;font:inherit;font-size:12px;outline:none}
        input[type=search]::placeholder{color:var(--fg-3,rgba(255,255,255,.45))}
        select option{color:#1d1d1f}
        .field{margin:18px 0 8px;padding-top:4px}
        .lbl{font-size:10px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55));margin-bottom:4px}
        .detected{font-size:10px;color:var(--fg-3,rgba(255,255,255,.55));margin-top:4px;min-height:12px}
        .list{max-height:220px;overflow:auto;border:1px solid rgba(255,255,255,.1);border-radius:12px;margin-top:8px}
        .pick{display:grid;grid-template-columns:24px minmax(0,1fr) minmax(0,42%);gap:8px;align-items:center;width:100%;padding:8px 10px;border:0;border-bottom:1px solid rgba(255,255,255,.07);background:none;color:#fff;text-align:left;font:inherit;font-size:12px;cursor:pointer}
        .pick:last-child{border-bottom:0}
        .pick.on{background:rgba(255,255,255,.13)}
        .pick .nm{white-space:normal;overflow-wrap:anywhere;line-height:1.3}
        .pick .id{overflow:hidden;white-space:nowrap;text-align:right}
        .pick .id i{display:inline-block;font-style:normal;transform:translateX(0)}
        .pick:hover .id i,.pick:focus .id i,.pick.on .id i{animation:mq 4s linear infinite alternate;animation-delay:.4s}
        @keyframes mq{0%,15%{transform:translateX(0)}85%,100%{transform:translateX(var(--sh,0px))}}
        .pick .id{font-size:10px;color:var(--fg-3,rgba(255,255,255,.45))}
        .empty{padding:14px;font-size:11px;color:var(--fg-3,rgba(255,255,255,.55))}
        .actions{display:flex;justify-content:flex-end;gap:8px;margin-top:12px}
        .actions button{height:32px;padding:0 14px;border-radius:999px;font:inherit;font-size:11px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;cursor:pointer}
        .cancel{border:1px solid var(--line,rgba(255,255,255,.18));background:rgba(255,255,255,.08);color:#fff}
        .ok{border:0;background:rgba(255,255,255,.9);color:#1d1d1f}
        .ok:disabled{opacity:.35;cursor:default}
      </style>
      <div class="tabs">
        <button data-type="entity" class="${this._type === 'entity' ? 'on' : ''}">Entity</button>
        <button data-type="device" class="${this._type === 'device' ? 'on' : ''}">Device</button>
        <button data-type="automation" class="${this._type === 'automation' ? 'on' : ''}">Automation</button>
      </div>
      <input type="search" data-search placeholder="Search by name or entity id" value="${esc(this._term)}">
      <div class="list" data-list></div>
      <div class="field"><div class="lbl">Room</div>
        <select data-room><option value="">Choose a room…</option>${areas.map((a) => `<option value="${esc(a.id)}" ${a.id === this._room ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
        <div class="detected" data-detected></div>
      </div>
      <div class="field"><div class="lbl">Group (optional)</div>
        <select data-group><option value="">No group</option>${this._groupNames().map((g) => `<option value="${esc(g)}" ${g === this._group ? 'selected' : ''}>${esc(g)}</option>`).join('')}<option value="__new__" ${this._group === '__new__' ? 'selected' : ''}>+ Create new group…</option></select>
        <input type="search" data-newgroup placeholder="New group name" value="${esc(this._newGroup || '')}" style="margin-top:6px;${this._group === '__new__' ? '' : 'display:none'}">
      </div>
      <div class="actions"><button class="cancel" data-chooser-close>Cancel</button><button class="ok" data-confirm disabled>Add</button></div>`;
      this._renderList();
      this._updateLabel();
      this._updateConfirm();
    }

    _renderList() {
      const list = this.shadowRoot.querySelector('[data-list]');
      if (!list) return;
      this._entriesCache = this._entries();
      const selectedId = this._selected?.id;
      list.innerHTML = this._entriesCache.length ? this._entriesCache.map((x, i) => `
        <button class="pick ${x.id === selectedId ? 'on' : ''}" data-pick="${i}">
          <ha-icon icon="${esc(x.icon)}"></ha-icon>
          <span class="nm">${esc(x.name)}</span>
          <span class="id"><i>${esc(x.id)}</i></span>
        </button>`).join('') : '<div class="empty">Nothing found.</div>';
      requestAnimationFrame(() => list.querySelectorAll('.id').forEach((box) => {
        const i = box.firstElementChild;
        const d = i ? Math.max(0, i.scrollWidth - box.clientWidth) : 0;
        i?.style.setProperty('--sh', `${-d}px`);
        if (!d && i) i.style.animation = 'none';
      }));
    }

    _updateLabel() {
      const el = this.shadowRoot.querySelector('[data-detected]');
      if (!el) return;
      if (!this._selected) { el.textContent = ''; return; }
      el.textContent = this._selected.area
        ? `From Home Assistant: ${areaName(this._hass, this._selected.area)}`
        : 'No area in Home Assistant — choose a room above.';
    }

    _rerenderGroup() {
      const sel = this.shadowRoot.querySelector('[data-group]');
      const inp = this.shadowRoot.querySelector('[data-newgroup]');
      if (!sel || !inp) return;
      const names = this._groupNames();
      sel.innerHTML = `<option value="">No group</option>${names.map((g) => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}<option value="__new__">+ Create new group…</option>`;
      sel.value = this._group === '__new__' || names.includes(this._group) ? this._group : '';
      if (sel.value !== this._group) this._group = sel.value;
      inp.style.display = this._group === '__new__' ? '' : 'none';
    }

    _updateConfirm() {
      const btn = this.shadowRoot.querySelector('[data-confirm]');
      if (btn) btn.disabled = !this._selected || !this._room;
    }
  }

  if (!customElements.get('hc-guest-modal-card')) customElements.define('hc-guest-modal-card', HcGuestModalCard);
  if (!customElements.get('hc-guest-chooser-card')) customElements.define('hc-guest-chooser-card', HcGuestChooserCard);

  let overlay = null, chooser = null, hostRef = null, obs = null, tick = null, navStyle = null, selfBack = false;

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

  const closeChooser = () => {
    if (!chooser) return;
    chooser.remove();
    chooser = null;
  };

  const close = () => {
    closeChooser();
    if (!overlay) return;
    clearInterval(tick); tick = null;
    const host = overlay.__host;
    overlay.remove(); overlay = null;
    if (navStyle) { navStyle.remove(); navStyle = null; }
    if (host) {
      host.classList.remove('hc-guest-open');
      host.__guestModal = false;
      if (host.__guestPrevZ !== undefined) { host.style.zIndex = host.__guestPrevZ; delete host.__guestPrevZ; }
    }
    if (obs) { obs.disconnect(); obs = null; }
    hostRef = null;
    if (history.state?.hcGuestModal) { selfBack = true; history.back(); }
  };

  const openChooser = (hass) => {
    if (chooser || !hostRef?.shadowRoot) return;
    const card = overlay?.querySelector('hc-guest-modal-card');
    chooser = document.createElement('div');
    chooser.className = 'overlay';
    chooser.style.zIndex = '10000';
    chooser.innerHTML = '<div class="popup" style="box-sizing:border-box;width:440px;height:540px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);min-width:0;overflow:auto"><h2>Add to guest-mode list <span class="hb"><button data-chooser-close title="Close"><ha-icon icon="mdi:close"></ha-icon></button></span></h2><hc-guest-chooser-card></hc-guest-chooser-card></div>';
    const c = chooser.querySelector('hc-guest-chooser-card');
    c.hass = hass;
    c.groupsFor = (room) => card?.existingGroups(room) || [];
    c.onAdd = async (item) => { await card?.addItem(item); closeChooser(); };
    c.onClose = closeChooser;
    chooser.addEventListener('click', (e) => {
      if (e.target === chooser || e.target.closest?.('[data-chooser-close]')) closeChooser();
    });
    hostRef.shadowRoot.appendChild(chooser);
  };

  const open = (host) => {
    if (overlay) return;
    host = host?.shadowRoot ? host : activeHost();
    if (!host || host.__doorModal || host.__showerModal || host.popup) return;
    const hass = document.querySelector('home-assistant')?.hass;
    if (!hass || !host.shadowRoot) return;

    hostRef = host;
    overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.__host = host;
    overlay.innerHTML = '<div class="popup" style="box-sizing:border-box;width:560px;height:560px;max-width:calc(100vw - 32px);max-height:calc(100vh - 32px);min-width:0;overflow:hidden;display:flex;flex-direction:column"><h2 style="flex:none">Guest mode <span class="hb"><button data-close title="Close"><ha-icon icon="mdi:close"></ha-icon></button></span></h2><hc-guest-modal-card style="flex:1;min-height:0"></hc-guest-modal-card></div>';
    const card = overlay.querySelector('hc-guest-modal-card');
    card.hass = hass;
    card.onAdd = () => openChooser(hass);
    overlay.addEventListener('hc-guest-close', close);
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest?.('[data-close]')) close();
    });

    navStyle = document.createElement('style');
    navStyle.textContent = ':host(.hc-guest-open) nav.nav,:host(.hc-guest-open) .bnav{display:none!important}';
    host.shadowRoot.appendChild(navStyle);
    host.classList.add('hc-guest-open');
    host.shadowRoot.appendChild(overlay);
    host.__guestModal = true;
    overlay.style.zIndex = '9999';
    host.__guestPrevZ = host.style.zIndex;
    host.style.zIndex = '9999';
    history.pushState({ ...(history.state || {}), hcGuestModal: true }, '');

    tick = setInterval(() => {
      const h = document.querySelector('home-assistant')?.hass;
      if (!h) return;
      const c = overlay?.querySelector('hc-guest-modal-card');
      if (c) c.hass = h;
      const ch = chooser?.querySelector('hc-guest-chooser-card');
      if (ch) ch.hass = h;
    }, 1000);

    obs = new MutationObserver(() => {
      if (overlay && !overlay.isConnected && host.shadowRoot) host.shadowRoot.appendChild(overlay);
      else if (!overlay && obs) { obs.disconnect(); obs = null; }
    });
    obs.observe(host.shadowRoot, { childList: true });
  };

  const cfgEntityId = (cfg) => cfg?.e?.id
    || cfg?.e?.entity_id
    || cfg?.e?.state?.entity_id
    || cfg?.s?.entity_id
    || cfg?.id
    || (typeof cfg?.entity === 'string' ? cfg.entity : null);

  const isGuestCfg = (cfg) => {
    if (!cfg || typeof cfg !== 'object') return false;
    if (cfgEntityId(cfg) === GUEST) return true;
    const name = cfg?.e?.state?.attributes?.friendly_name
      || cfg?.e?.name
      || cfg?.name
      || '';
    return /^(toggle guest mode|is guest)$/i.test(String(name).trim());
  };

  const isGuestRef = (value) => value === GUEST
    || value?.entity_id === GUEST
    || value?.entityId === GUEST
    || isGuestCfg(value);

  const wrapPopupAccessor = (P) => {
    if (P.__hcGuestPopupAccessor) return;
    const d = Object.getOwnPropertyDescriptor(P, 'popup');
    if (!d?.set) return;
    Object.defineProperty(P, 'popup', {
      configurable: d.configurable,
      enumerable: d.enumerable,
      get: d.get,
      set(v) {
        if (location.pathname.startsWith(DASH) && isGuestCfg(v)) {
          d.set.call(this, null);
          open(this);
          return;
        }
        d.set.call(this, v);
      },
    });
    P.__hcGuestPopupAccessor = true;
  };

  customElements.whenDefined('aether-opaline').then((C) => {
    const P = C.prototype;
    wrapPopupAccessor(P);
    if (!P.__hcGuestModalPopup) {
      P.__hcGuestModalPopup = true;
      const origPopup = P.openPopup;
      P.openPopup = function (cfg) {
        if (location.pathname.startsWith(DASH) && isGuestCfg(cfg)) {
          this.popup = null;
          open(this);
          return;
        }
        return origPopup.apply(this, arguments);
      };
    }
    if (!P.__hcGuestModalInfo) {
      P.__hcGuestModalInfo = true;
      const orig = P.moreInfo;
      P.moreInfo = function (id) {
        if (location.pathname.startsWith(DASH) && isGuestRef(id)) { open(this); return; }
        return orig.apply(this, arguments);
      };
    }
    document.addEventListener('hass-more-info', (e) => {
      if (!location.pathname.startsWith(DASH)) return;
      if (!isGuestRef(e.detail?.entityId || e.detail?.entity_id)) return;
      e.stopImmediatePropagation();
      e.preventDefault();
      open(activeHost());
    }, true);
  });

  addEventListener('popstate', () => {
    if (selfBack) { selfBack = false; return; }
    if (chooser) { closeChooser(); return; }
    close();
  });
})();
