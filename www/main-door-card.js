/* main-door-card: status banner, status table and day-grouped access timeline for the hallway smart lock.
 * Used by the "Main door lock" subview (/lovelace/lock). Config (all optional):
 *   status: sensor.hallway_smart_lock_s2_status
 *   access: sensor.hallway_smart_lock_s2_last_access   (attribute `recent` = list of events)
 *   battery: sensor.hallway_smart_lock_s2_battery
 * Door / handle / dead bolt changes come from the status sensor's recorder history (the lock pushes each change).
 */
import('/local/hcn-ui-components.js?v=3.0.264').catch(e=>console.warn('[main-door-card] shared UI components unavailable',e));
const METHOD_ICONS = {
  fingerprint: 'mdi:fingerprint', password: 'mdi:dialpad', pin: 'mdi:dialpad',
  temporary_password: 'mdi:dialpad', dynamic_password: 'mdi:dialpad',
  card: 'mdi:card-account-details-outline', mechanical_key: 'mdi:key-variant', key: 'mdi:key-variant',
  app: 'mdi:cellphone', remote: 'mdi:remote', face: 'mdi:face-recognition', door_open: 'mdi:door-open',
  door_opened: 'mdi:door-open', door_closed: 'mdi:door-closed',
  handle_lifted: 'mdi:arrow-up-bold-circle-outline', handle_lowered: 'mdi:arrow-down-bold-circle-outline',
  deadbolt_on: 'mdi:shield-lock-outline', deadbolt_off: 'mdi:shield-lock-open-outline',
  emergency_card: 'mdi:card-account-details-outline', automation: 'mdi:robot',
};
const METHOD_LABELS = {
  fingerprint: 'fingerprint', password: 'password', pin: 'PIN',
  temporary_password: 'temporary password', dynamic_password: 'dynamic password',
  card: 'card', emergency_card: 'emergency card', automation: 'automation',
  mechanical_key: 'mechanical key', key: 'key', app: 'app', remote: 'remote', face: 'face',
};
// Lock state changes shown in Activity (from the status sensor history). door_open = the lock's own alarm record.
const CHANGE_LABELS = {
  door_open: 'Door left open', door_opened: 'Door opened', door_closed: 'Door closed',
  handle_lifted: 'Handle lifted', handle_lowered: 'Handle lowered',
  deadbolt_on: 'Dead bolt turned', deadbolt_off: 'Dead bolt opened',
};
const CHANGE_CLASS = {
  door_open: 'open', door_opened: 'door', door_closed: 'closed',
  handle_lifted: 'lock', handle_lowered: 'unlock', deadbolt_on: 'lock', deadbolt_off: 'unlock',
};
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

class MainDoorCard extends HTMLElement {
  setConfig(config) {
    this._cfg = {
      status: 'sensor.hallway_smart_lock_s2_status',
      access: 'sensor.hallway_smart_lock_s2_last_access',
      battery: 'sensor.hallway_smart_lock_s2_battery',
      ...config,
    };
    this._expanded = false;
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('hcn-more', () => { this._expanded = !this._expanded; this._render(); });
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

  getCardSize() { return 8; }

  _check(v, on, off) {
    if (v === undefined || v === null) return `<span class="val"><ha-icon icon="mdi:help-circle-outline"></ha-icon></span>`;
    return v
      ? `<span class="val" title="${on}" aria-label="${on}"><ha-icon class="ok" icon="mdi:check-circle"></ha-icon></span>`
      : `<span class="val" title="${off}" aria-label="${off}"><ha-icon class="bad" icon="mdi:close-circle"></ha-icon></span>`;
  }

  _battery(pct) {
    if (!Number.isFinite(pct)) return `<span class="val"><ha-icon icon="mdi:help-circle-outline"></ha-icon>Unknown</span>`;
    // 5 bars: >=90 five green, >=70 four green, >=50 three yellow, >=30 two orange, else one red
    const [n, color] = pct >= 90 ? [5, '#43a047'] : pct >= 70 ? [4, '#43a047'] : pct >= 50 ? [3, '#fdd835'] : pct >= 30 ? [2, '#fb8c00'] : [1, '#e53935'];
    const bars = [0, 1, 2, 3, 4].map((i) => `<i style="background:${i < n ? color : 'var(--divider-color)'}"></i>`).join('');
    return `<span class="val bat" title="${pct}%" aria-label="Battery ${pct}%">${bars}</span>`;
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
    const yesterday = dayKey(new Date(now.getTime() - 864e5));

    const records = h.states[c.access]?.attributes?.recent || [];
    const events = [...records, ...(this._changes || [])]
      .map((r) => ({ ...r, dt: new Date(r.time) }))
      .filter((r) => !isNaN(r.dt))
      .sort((x, y) => y.dt - x.dt);
    const days = new Map([[today, []], [yesterday, []]]);
    for (const r of events) {
      const k = dayKey(r.dt);
      if (!days.has(k)) days.set(k, []);
      days.get(k).push(r);
    }
    const older = [...days.keys()].filter((k) => k !== today && k !== yesterday);
    const shown = this._expanded ? [...days.keys()] : [today, yesterday];

    const dayTitle = (k, sample) => {
      const d = sample || new Date(k + 'T12:00:00');
      const date = d.toLocaleDateString('en-US', { timeZone: tz, month: 'long', day: 'numeric', year: 'numeric' });
      const name = k === today ? 'Today' : k === yesterday ? 'Yesterday' : d.toLocaleDateString('en-US', { timeZone: tz, weekday: 'long' });
      return `${name} · ${date}`;
    };
    const row = (r) => {
      // emergency: set by the lock integration; records saved before that have method_515 (0x200 emergency + 3 card)
      const code = +(/^method_(\d+)$/.exec(r.method || '')?.[1] || 0);
      const emergency = r.emergency === true || (code & 0x200) > 0;
      const m = code === 515 ? 'card' : String(r.method || '').toLowerCase();
      if (r.method === 'password_created' || r.method === 'method_-1')   // a temporary password was made, nobody unlocked
        return { icon: 'mdi:timer-lock-outline', label: 'Temporary PIN created', how: '', time: r.dt.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true }), cls: 'other' };
      const text = String(r.text || r.message || '');
      const low = text.toLowerCase();
      const time = r.dt.toLocaleTimeString('en-US', { timeZone: tz, hour: 'numeric', minute: '2-digit', hour12: true });
      // Records whose method code is unknown (e.g. method_515) often still carry the
      // person and method in `text`: "George unlocked with emergency card."
      let person = r.person || '';
      if (!person) {
        const p = text.match(/(?::\s*|^)([^\s:.-][^:.-]*?)\s+(?:uses|unlocked|unlocks|locked|locks|opened)\b/i)
               || text.match(/\bby\s+([A-ZĂÂÎȘȚ][a-zăâîșț]+)/);
        if (p && !/^(the|home|smart|door|lock|a|an)$/i.test(p[1].trim())) person = p[1].trim();
      }
      let method = m;
      if (emergency) method = m;   // the text names the wrong method
      else if (low.includes('emergency')) method = 'emergency_card';
      else if (low.includes('automation') || low.includes('home assistant') || m.includes('automation')) method = 'automation';
      else if (low.includes('fingerprint')) method = 'fingerprint';
      else if (low.includes('temporary password')) method = 'temporary_password';
      else if (low.includes('dynamic password')) method = 'dynamic_password';
      else if (low.includes('password')) method = 'password';
      else if (low.includes('mechanical key') || low.includes('key')) method = 'mechanical_key';
      else if (low.includes('card')) method = 'card';
      else if (low.includes('remote')) method = 'remote';
      else if (low.includes('app')) method = 'app';
      else if (low.includes('face')) method = 'face';
      if (!emergency && /^(temporary|dynamic)_password$/.test(method))   // belongs to nobody the lock knows: orange PIN icon
        return { icon: METHOD_ICONS.password, label: 'Unknown', how: 'Temporary PIN', time, cls: 'door' };
      const special = method === 'emergency_card' || method === 'automation';
      const label = (person || (!special && CHANGE_LABELS[m]) || 'Unknown');
      const cls = emergency ? 'open' : CHANGE_CLASS[m] || (special ? 'open' : method === 'fingerprint' ? 'fp' : method === 'card' ? 'card' : 'other');
      const icon = METHOD_ICONS[method] || METHOD_ICONS[m] || 'mdi:lock-open-variant-outline';
      return { icon, label, how: emergency ? 'emergency unlock' : METHOD_LABELS[method] || '', time, cls };
    };
    const activityDays = shown.map((k) => ({ key: k, title: dayTitle(k, days.get(k)?.[0]?.dt), rows: (days.get(k) || []).map(row) }));
    const activity = `<hcn-activity-list days='${esc(JSON.stringify(activityDays))}'${older.length ? ' more' : ''}${this._expanded ? ' expanded' : ''}></hcn-activity-list>`;
    const logbook = `/logbook?entity_id=${c.access}`;

    this.shadowRoot.innerHTML = `<style>
      :host{display:block}
      ha-card{padding:16px}
      table{width:100%;border-collapse:collapse}
      td{padding:12px 4px;border-bottom:1px solid var(--divider-color);vertical-align:middle}
      tr:last-child td{border-bottom:0}
      td.k{font-weight:600}
      td.k ha-icon{--mdc-icon-size:22px;margin-right:10px;color:var(--secondary-text-color)}
      td.v{text-align:right}
      .val{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}
      .val ha-icon{--mdc-icon-size:22px}
      .ok{color:var(--success-color,#43a047)}
      .bad{color:var(--error-color,#db4437)}
      .bat{gap:4px}
      .bat i{display:block;width:12px;height:18px;border-radius:3px}
      h2{margin:24px 0 4px;font-size:1.5em;font-weight:500}
      .txt{font-weight:600}
      .foot{display:flex;justify-content:space-between;align-items:center;margin-top:14px}
      .foot a{color:var(--primary-color);font-weight:500}
    </style>
    <ha-card>
      <table>
        <tr><td class="k"><ha-icon icon="mdi:battery-high"></ha-icon>Battery</td><td class="v">${this._battery(pct)}</td></tr>
        <tr><td class="k"><ha-icon icon="mdi:door-closed-lock"></ha-icon>Handle lifted</td><td class="v">${this._check(a.lifted, 'Lifted', 'Not lifted')}</td></tr>
        <tr><td class="k"><ha-icon icon="mdi:shield-key-outline"></ha-icon>Dead bolt</td><td class="v">${this._check(a.second_lock, 'Turned', 'Not turned')}</td></tr>
        <tr><td class="k"><ha-icon icon="${doorOpen ? 'mdi:door-open' : 'mdi:door-closed'}"></ha-icon>Door</td><td class="v">${doorOpen === true || doorOpen === false ? `<span class="val"><span class="txt ${doorOpen ? 'bad' : 'ok'}">${doorOpen ? 'Open' : 'Closed'}</span>${this._check(!doorOpen, 'Closed', 'Open').replace(/^<span class="val"[^>]*>|<\/span>$/g, '')}</span>` : this._check(null)}</td></tr>
      </table>
      <h2>Activity</h2>
      ${activity}
      <div class="foot"><a href="${logbook}">Full logbook</a></div>
    </ha-card>`;
  }
}

if (!customElements.get('main-door-card')) customElements.define('main-door-card', MainDoorCard);
window.customCards = window.customCards || [];
window.customCards.push({ type: 'main-door-card', name: 'Main door card', description: 'Smart lock status and access timeline' });
