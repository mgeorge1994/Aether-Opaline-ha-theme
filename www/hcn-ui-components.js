// hcn-ui-components — shared UI pieces used by the main door card/modal, Aether Opaline's
// PS4 modal, calendar and shower-water card. Plain custom elements, loadable via dynamic import().
// Cache: every importer loads this file as /local/hcn-ui-components.js?v=X. After ANY change here, bump X in all of
// them (grep "hcn-ui-components.js?v="), or browsers (kiosk phone included) keep the old copy.
//   <hcn-tabs type="main" tabs='[{"id":"x","label":"X"}]' active="x">            -> hcn-tab {id}
//   <hcn-day-picker day="2026-12-15" today="2026-12-15" min="2026-12-01" label="Today · December 15, 2026">
//                                                                    -> hcn-day {delta: -1|0|1}
//   <hcn-activity-list days='[{"title":"","rows":[{"icon":"mdi:x","label":"X","how":"PIN","time":"07:05","cls":"fp"}]}]'>
//                                                                    -> hcn-more (optional more button)
(() => {
  const parse = (v, fallback) => { try { const x = JSON.parse(v); return x ?? fallback; } catch { return fallback; } };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const SHARED = `
    :host{display:block;color:var(--primary-text-color,#fff)}
    h3{margin:18px 0 4px;font-size:1.05em;font-weight:600}
    ul{list-style:none;margin:0;padding:0}
    /* the separator is on the whole entry, so it sits below the description (.det lines) when there is one */
    li{position:relative;border-bottom:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)))}
    .det{display:flex;align-items:center;gap:8px;margin:-8px 0 0;padding:0 0 10px 34px;font-size:12.5px;line-height:1.3;color:var(--fg-2,var(--secondary-text-color))}
    .det~.det{margin-top:-4px}
    .det:last-child{padding-bottom:16px}
    .det ha-icon{--mdc-icon-size:15px;flex:none}
    .line{display:grid;grid-template-columns:auto 1fr auto;align-items:center;gap:12px;padding:16px 4px 16px 0;min-width:0}
    .line ha-icon{--mdc-icon-size:22px;color:var(--fg-2,var(--secondary-text-color))}
    li.open .line ha-icon{color:var(--error-color,#db4437)}
    li.closed .line ha-icon,li.lock .line ha-icon{color:var(--success-color,#43a047);opacity:.75}
    li.door .line ha-icon{color:var(--warning-color,#ffa600)}
    li.unlock .line ha-icon,li.download .line ha-icon{opacity:.75}
    li.playing .line ha-icon,li.download .line ha-icon{color:var(--fg-2,var(--secondary-text-color));opacity:1}
    .who{font-size:1.1em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
    .how{color:var(--fg-2,var(--secondary-text-color));font-size:.85em}
    time{white-space:nowrap;font-variant-numeric:tabular-nums;color:var(--fg-2,var(--secondary-text-color));text-align:right}
    time small{display:block;font-size:.78em;opacity:.8}
    .none{margin:6px 0 0 4px;padding-bottom:12px;border-bottom:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)));color:var(--fg-2,var(--secondary-text-color))}
    .more{font:inherit;font-weight:600;padding:8px 14px;border-radius:8px;border:1px solid var(--line,var(--divider-color,rgba(255,255,255,.18)));background:none;color:var(--primary-color,#fff);cursor:pointer;margin-top:10px}
    .tabs{display:flex;width:100%;gap:3px;padding:3px;margin-bottom:1rem;border-radius:999px;background:rgba(127,127,127,.14);
      border:1px solid var(--line,var(--divider-color,rgba(255,255,255,.18)));backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px)}
    .tabs button{flex:1;height:30px;padding:0 8px;border:0;border-radius:999px;background:none;
      color:var(--fg-2,var(--secondary-text-color,rgba(255,255,255,.72)));font:inherit;font-size:11px;font-weight:700;
      letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
    .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
    .cbar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin:4px 0 12px;flex-wrap:wrap}
    .cnav{display:flex;align-items:center;gap:4px}
    .cnav button{height:32px;min-width:32px;padding:0 10px;border:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)));
      border-radius:999px;background:rgba(127,127,127,.12);color:inherit;font:inherit;font-size:12px;font-weight:700;cursor:pointer}
    .cnav button.on{background:rgba(255,255,255,.9);color:#1d1d1f;border-color:transparent}
    .cnav button:disabled{opacity:.35;cursor:default}
    .rng{font-size:13px;font-weight:600;color:var(--fg-2,var(--secondary-text-color,#c7c7cc))}
  `;

  /* <hcn-tabs type="main" (or "controls") tabs='[{"id","label","icon"?}]' active="id" variant="expand|plain"?> : THE tab bar of every modal.
     type="main": the pages of the modal (Settings, Timeline, Automations, Events, days, rooms...): at the bottom.
     type="controls": operates the device (thermostat / AC modes...): at the top, under the title. A modal with controls must have main
     tabs too (a warning in the console when it has none; check_house_rules.py checks the files).
     Every tab shows its icon; only the active one also shows its label and takes all the free width (the others shrink to
     icon-only), animated. Without `icon` it is chosen from the label (TAB_ICONS): add a new word there.
     Inside a modal (.popup) it places itself by its type (attribute `bottom` or `top`, set here): main right above the <hcn-power>
     button, under whatever else its column holds; controls above the content (which has order 2 in a column with a title). In a row or a plain block it stays where it is written: put it straight in the column.
     variant="expand": the same bar without the space below it (a footer). variant="plain": labels only, all the same width.
     disabled (boolean attribute): every tab is dimmed and ignores clicks (the device is off).
     rest="id": that tab is shown expanded (label visible) without the active highlight; used with disabled / no active tab,
     e.g. the last used mode of a device that is off. */
  const TAB_ICONS = [   // first match on the label, or on "#id" (translated labels)
    [/^settings?$/, 'mdi:cog-outline'], [/^automations?$/, 'mdi:robot-outline'], [/^unlocks?$/, 'mdi:lock-open-variant-outline'],
    [/^(state|doors?|open(ed|ings)?)$/, 'mdi:door-open'], [/^on$/, 'mdi:power'], [/^playing$/, 'mdi:play-circle-outline'],
    [/^(all\b.*|events?)$/, 'mdi:format-list-bulleted'], [/^(graph|chart|usage)$/, 'mdi:chart-line'], [/^(activity|history)$/, 'mdi:history'],
    [/^timeline$/, 'mdi:timeline-clock-outline'], [/^(day|#day)$/, 'mdi:calendar-today'], [/^(week|#week)$/, 'mdi:calendar-week'],
    [/^(list|agenda|#agenda)$/, 'mdi:view-agenda-outline'], [/^(entity|entities)$/, 'mdi:shape-outline'], [/^devices?$/, 'mdi:devices'],
  ];
  const tabIcon = (t) => t.icon || TAB_ICONS.find(([re]) => re.test(String(t.label ?? '').trim().toLowerCase()) || re.test('#' + t.id))?.[1] || 'mdi:tab';
  const tabsClicked = new Map();   // bar -> the tab that was active when another was tapped: a modal that redraws makes a new bar
  const TABS_EXPAND = `
    .tabs.expand.foot{margin-bottom:0}
    :host([bottom]){order:4;flex:none}
    :host([bottom]) .tabs{margin-top:12px;margin-bottom:0}
    :host([top]){order:1;flex:none}
    :host([top=first]){order:-1}
    :host([top]) .tabs{margin-top:var(--hcn-tabs-gap,0);margin-bottom:0}
    .tabs.expand button{flex:0 0 44px;min-width:0;display:flex;align-items:center;justify-content:center;padding:0;overflow:hidden;
      transition:flex-grow .4s cubic-bezier(.4,0,.2,1),background .25s,color .25s}
    .tabs.expand button.on,.tabs.expand button.rest{flex:1 1 44px}
    .tabs[data-disabled] button{opacity:.45;pointer-events:none;cursor:default}
    .tabs.expand button.static{flex:0 0 40px;background:none;color:inherit}   /* {static:true}: an action tab (e.g. a \u22EF menu): always icon-only, never expands */
    .tabs button ha-icon{--mdc-icon-size:18px;flex:none;display:flex}
    .tabs.expand button span{display:block;max-width:0;opacity:0;margin-left:0;white-space:nowrap;overflow:hidden;
      transition:max-width .4s cubic-bezier(.4,0,.2,1),opacity .2s,margin-left .4s cubic-bezier(.4,0,.2,1)}
    .tabs.expand button.on span,.tabs.expand button.rest span{max-width:160px;opacity:1;margin-left:8px;transition:max-width .4s cubic-bezier(.4,0,.2,1),opacity .25s .1s,margin-left .4s cubic-bezier(.4,0,.2,1)}`;
  class HcnTabs extends HTMLElement {
    static get observedAttributes() { return ['tabs', 'active', 'variant', 'disabled', 'rest']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._place(); this._draw(); }
    _place() {
      const up = (n) => n.parentElement || n.getRootNode().host, box = up(this), css = box && getComputedStyle(box);
      let n = box;
      while (n && !n.classList.contains('popup')) n = up(n);
      const column = !!n && /flex/.test(css.display) && css.flexDirection === 'column', controls = this.getAttribute('type') === 'controls';
      this.toggleAttribute('bottom', column && !controls);
      // under the title; "first" in the column of a card, which has no title of its own
      if (column && controls) this.setAttribute('top', [...box.children].some(c => c.localName === 'h2') ? 'title' : 'first'); else this.removeAttribute('top');
      if (n && controls) setTimeout(() => {
        const has = (r) => [...r.querySelectorAll('*')].some(e => (e.localName === 'hcn-tabs' && e.getAttribute('type') !== 'controls') || (e.shadowRoot && has(e.shadowRoot)));
        if (this.isConnected && !has(n)) console.warn('[hcn-ui] this modal has controls tabs but no main tabs: add <hcn-tabs type="main">');
      }, 1000);
    }
    _draw() {
      if (!this.shadowRoot || !this.isConnected) return;   // connectedCallback draws, with every attribute in place
      const raw = this.getAttribute('tabs') || '[]', variant = this.getAttribute('variant') || '', plain = variant === 'plain';
      // catch-all tabs ("All", "All changes", "Events") always sit to the right of the specific ones; stable order otherwise
      const tabs = parse(raw, []).map((t, i) => [/^(all\b|events?$)/i.test(String(t && t.label || '')) ? 1 : 0, i, t]).sort((x, y) => x[0] - y[0] || x[1] - y[1]).map(x => x[2]);
      const isAll = (t) => /^(all\b|events?$)/i.test(String(t && t.label || ''));
      let active = this.getAttribute('active');
      if (!tabs.some(t => t && t.id === active)) { const f = tabs.find(t => t && !t.static && !isAll(t)) || tabs[0]; if (f) active = f.id; }  // no/unknown selection: focus the first tab that is not "All"
      const rest = this.getAttribute('rest'), dis = this.hasAttribute('disabled');
      const sig = raw + '|' + variant;
      if (this._sig === sig) {  // only the selection changed: update in place so the CSS transitions run
        this.shadowRoot.querySelectorAll('.tabs button').forEach(b => {
          const on = b.dataset.id === active;
          b.classList.toggle('on', on); b.classList.toggle('rest', !on && b.dataset.id === rest); b.setAttribute('aria-pressed', on);
          b.disabled = dis;
        });
        this.shadowRoot.querySelector('.tabs')?.toggleAttribute('data-disabled', dis);
        return;
      }
      this._sig = sig;
      // made again by the tap itself: start from the tab that was active and move to the new one, so it still animates
      const was = tabsClicked.get(sig), target = active;
      if (was && Date.now() - was.at < 600 && was.id !== active && tabs.some(t => t.id === was.id)) {
        active = was.id;
        requestAnimationFrame(() => requestAnimationFrame(() => this._draw()));
      }
      tabsClicked.delete(sig);
      this.shadowRoot.innerHTML = `<style>${SHARED}${TABS_EXPAND}.tabs{margin-top:var(--hcn-tabs-gap,1rem)}</style><div class="tabs ${plain ? '' : variant === 'expand' ? 'expand foot' : 'expand'}"${dis ? ' data-disabled' : ''}>${tabs.map(t => {
        const lb = esc(t.label ?? t.id);
        return `<button ${dis ? 'disabled ' : ''}class="${t && t.id === active ? 'on' : t && t.id === rest ? 'rest' : ''}${t && t.static ? ' static' : ''}" data-id="${esc(t.id)}" title="${esc(t.title || t.label || '')}" aria-label="${esc(t.title || t.label || t.id)}" aria-pressed="${t && t.id === target}">${plain && !t.icon ? lb : `<ha-icon icon="${esc(tabIcon(t))}"></ha-icon><span>${lb}</span>`}</button>`;
      }).join('')}</div>`;
      this.shadowRoot.querySelectorAll('.tabs button').forEach(b => b.addEventListener('click', () => {
        const on = this.shadowRoot.querySelector('.tabs button.on')?.dataset.id;
        if (on && on !== b.dataset.id) tabsClicked.set(sig, { id: on, at: Date.now() });
        this.dispatchEvent(new CustomEvent('hcn-tab', { bubbles: true, composed: true, detail: { id: b.dataset.id } }));
      }));
    }
  }

  /* Day picker. Classic mode (no `calendar` attribute): ‹ Today › + text label, fires hcn-day {delta}.
     `calendar` mode: ‹ [Today | Yesterday | 15 Dec 2026] › ... [calendar button]; the middle is a fixed-width label of the
     selected day (not a button: clicking it does nothing), the calendar (the energy graphs' look) picks a day, or with `range` a first and a last day
     (`day` .. `to`). Fires hcn-day {delta} for ‹ › Today (a range moves by its own length via hcn-day-set) and
     hcn-day-set {from, to} for the calendar (to === from for one day). */
  const ymd = (d) => d.toLocaleDateString('en-CA');
  const addDays = (k, n) => { const d = new Date(k + 'T12:00:00'); d.setDate(d.getDate() + n); return ymd(d); };
  const dayName = (k, today) => k === today ? 'Today' : k === addDays(today, -1) ? 'Yesterday'
    : new Date(k + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  const CAL_STYLE = `
  .hcn-cal-bd{position:fixed;inset:0;z-index:2147483000;background:transparent}
  .hcn-cal{position:fixed;z-index:2147483001;width:268px;box-sizing:border-box;padding:12px;border-radius:14px;color:#fff;font-family:inherit;
    background:rgba(255,255,255,.10);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border:1px solid rgba(255,255,255,.14);
    box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35)}
  .hcn-cal *{box-sizing:border-box;font-family:inherit}
  .hcn-cal .hd{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .hcn-cal .nv{border:none;background:none;color:rgba(255,255,255,.65);cursor:pointer;padding:4px 10px;font-size:13px;border-radius:4px}
  .hcn-cal .nv:hover:not(:disabled){background:rgba(255,255,255,.1)} .hcn-cal .nv:disabled{opacity:.2;cursor:default}
  .hcn-cal .tt{font-size:13px;font-weight:500}
  .hcn-cal .gr{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;text-align:center}
  .hcn-cal .wd{font-size:10px;opacity:.5;padding:4px 0;font-weight:500}
  .hcn-cal .dy{padding:6px 2px;font-size:12px;border-radius:6px;cursor:pointer;user-select:none;color:#fff;background:none;border:0}
  .hcn-cal .dy:hover,.hcn-cal .dy.sel{background:#fff;color:#1a1530}
  .hcn-cal .dy.rng{background:#fff;color:#1a1530;opacity:.75;border-radius:4px}
  .hcn-cal .dy.tdy{font-weight:700;box-shadow:inset 0 0 0 1.5px #fff}
  .hcn-cal .dy.off{opacity:.2;pointer-events:none}
  .hcn-cal .ht{text-align:center;font-size:10px;margin-top:6px;font-weight:500;min-height:14px}`;
  class HcnDayPicker extends HTMLElement {
    static get observedAttributes() { return ['day', 'to', 'today', 'min', 'label', 'calendar', 'range']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    disconnectedCallback() { this._closeCal(); }
    _fire(name, detail) { this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail })); }
    _draw() {
      if (!this.shadowRoot) return;
      const day = this.getAttribute('day') || '';
      const today = this.getAttribute('today') || day;
      const min = this.getAttribute('min') || day;
      if (!this.hasAttribute('calendar')) {
        const label = this.getAttribute('label') || (day === today ? 'Today' : day);
        this.shadowRoot.innerHTML = `<style>${SHARED}</style><div class="cbar"><div class="cnav">
        <button class="prev" title="Previous day" ${day <= min ? 'disabled' : ''}>‹</button>
        <button class="today ${day === today ? 'on' : ''}" title="Today">Today</button>
        <button class="next" title="Next day" ${day >= today ? 'disabled' : ''}>›</button>
      </div><span class="rng">${esc(label)}</span></div>`;
        const fire = delta => this._fire('hcn-day', { delta });
        const on = (sel, delta) => { const b = this.shadowRoot.querySelector(sel); if (b && !b.disabled) b.addEventListener('click', () => fire(delta)); };
        on('.prev', -1); on('.today', 0); on('.next', 1);
        return;
      }
      const to = this.getAttribute('to') || day, isRange = to > day;
      const span = isRange ? Math.round((new Date(to + 'T12:00:00') - new Date(day + 'T12:00:00')) / 864e5) + 1 : 1;
      const fmt = (k, o) => new Date(k + 'T12:00:00').toLocaleDateString(undefined, o);
      // a range stays short enough for the fixed pill: "3–15 Dec 2026", "3 Nov – 15 Dec", "3 Dec 25 – 5 Jan 26"
      const text = this.getAttribute('label') ? this.getAttribute('label') : !isRange ? dayName(day, today)
        : day.slice(0, 7) === to.slice(0, 7) ? `${fmt(day, { day: 'numeric' })}–${fmt(to, { day: 'numeric', month: 'short', year: 'numeric' })}`
        : day.slice(0, 4) === to.slice(0, 4) ? `${fmt(day, { day: 'numeric', month: 'short' })} – ${fmt(to, { day: 'numeric', month: 'short' })}`
        : `${fmt(day, { day: 'numeric', month: 'short', year: '2-digit' })} – ${fmt(to, { day: 'numeric', month: 'short', year: '2-digit' })}`;
      this.shadowRoot.innerHTML = `<style>${SHARED}
        .cbar{justify-content:space-between;flex-wrap:nowrap}
        .cnav button.mid{box-sizing:border-box;width:104px;min-width:104px;max-width:104px;pointer-events:none;cursor:default;padding:0 6px;font-size:12px;white-space:nowrap;display:flex;align-items:center;justify-content:center;text-align:center;overflow:hidden}
        .cnav button.mid:disabled{opacity:1;cursor:default}
        .cb{display:grid;place-items:center;width:34px;height:34px;padding:0;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:9px;background:rgba(255,255,255,.1);color:#fff;cursor:pointer}
        .cb ha-icon{--mdc-icon-size:18px}</style>
        <div class="cbar"><div class="cnav">
        <button class="prev" title="Previous" ${day <= min ? 'disabled' : ''}>‹</button>
        <button class="mid" tabindex="-1" aria-hidden="true">${esc(text)}</button>
        <button class="next" title="Next" ${to >= today ? 'disabled' : ''}>›</button>
      </div><button class="cb" title="Pick a ${this.hasAttribute('range') ? 'day or range' : 'day'}"><ha-icon icon="mdi:calendar-month-outline"></ha-icon></button></div>`;
      const q = (sel) => this.shadowRoot.querySelector(sel);
      q('.prev')?.addEventListener('click', () => {
        if (day <= min) return;
        isRange ? this._fire('hcn-day-set', { from: addDays(day, -span), to: addDays(to, -span), nav: true }) : this._fire('hcn-day', { delta: -1 });
      });
      q('.next')?.addEventListener('click', () => {
        if (to >= today) return;
        if (!isRange) return this._fire('hcn-day', { delta: 1 });
        const nt = addDays(to, span); this._fire('hcn-day-set', { from: addDays(day, span), to: nt > today ? today : nt, nav: true });
      });
      q('.cb')?.addEventListener('click', (e) => { e.stopPropagation(); this._openCal(q('.cb'), day, to, today, min); });
    }
    _closeCal() { this._cal?.remove(); this._cal = null; }
    _openCal(anchor, day, to, today, min) {
      this._closeCal();
      const range = this.hasAttribute('range');
      let view = new Date(day + 'T12:00:00'); view.setDate(1);
      let first = null;   // range: first click waits for the second
      const wrap = document.createElement('div');
      wrap.innerHTML = `<style>${CAL_STYLE}</style><div class="hcn-cal-bd"></div><div class="hcn-cal"></div>`;
      const box = wrap.querySelector('.hcn-cal');
      const paint = () => {
        const y = view.getFullYear(), m = view.getMonth();
        const lead = (new Date(y, m, 1).getDay() + 6) % 7, n = new Date(y, m + 1, 0).getDate();
        const key = (i) => ymd(new Date(y, m, i, 12));
        const lo = first || day, hi = first || to;
        let cells = '';
        for (let i = 0; i < lead; i++) cells += '<span></span>';
        for (let i = 1; i <= n; i++) {
          const k = key(i), off = k > today || k < min;
          const cls = ['dy', off ? 'off' : '', k === today ? 'tdy' : '', (k === lo || k === hi) ? 'sel' : (k > lo && k < hi ? 'rng' : '')].filter(Boolean).join(' ');
          cells += `<button class="${cls}" data-k="${k}">${i}</button>`;
        }
        const prevOff = ymd(new Date(y, m, 0, 12)) < min, nextOff = ymd(new Date(y, m + 1, 1, 12)) > today;
        box.innerHTML = `<div class="hd"><button class="nv" data-m="-1" ${prevOff ? 'disabled' : ''}>◀</button>
          <span class="tt">${view.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</span>
          <button class="nv" data-m="1" ${nextOff ? 'disabled' : ''}>▶</button></div>
          <div class="gr">${['M', 'T', 'W', 'T', 'F', 'S', 'S'].map(w => `<span class="wd">${w}</span>`).join('')}${cells}</div>
          <div class="ht">${range ? (first ? 'Pick the last day' : 'Pick a day, or a first and last day') : ''}</div>`;
      };
      const pick = (from, toK) => { this._closeCal(); this._fire('hcn-day-set', { from, to: toK }); };
      box.addEventListener('click', (e) => {
        e.stopPropagation();
        const nv = e.target.closest('.nv'), dy = e.target.closest('.dy');
        if (nv && !nv.disabled) { view.setMonth(view.getMonth() + (+nv.dataset.m)); paint(); return; }
        if (!dy) return;
        const k = dy.dataset.k;
        if (!range) return pick(k, k);
        if (!first) { first = k; paint(); return; }
        const a = first <= k ? first : k, b = first <= k ? k : first;
        pick(a, b);
      });
      wrap.querySelector('.hcn-cal-bd').addEventListener('click', () => this._closeCal());
      document.body.appendChild(wrap);
      paint();
      const r = anchor.getBoundingClientRect(), w = 268, h = box.offsetHeight || 300;
      box.style.left = Math.max(8, Math.min(window.innerWidth - w - 8, r.right - w)) + 'px';
      box.style.top = Math.max(8, Math.min(window.innerHeight - h - 8, r.bottom + 6)) + 'px';
      this._cal = wrap;
    }
  }

  const LOADING = `
    :host{display:flex;flex-direction:column;flex:1;min-height:200px}
    .load{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:var(--fg-3,rgba(255,255,255,.55));font-size:12px;font-weight:600;letter-spacing:1.5px;text-transform:uppercase}
    .load i{width:26px;height:26px;border-radius:50%;border:2px solid rgba(255,255,255,.2);border-top-color:#fff;animation:spin .8s linear infinite}
    @keyframes spin{to{transform:rotate(360deg)}}
  `;

  /* History behind the day-by-day lists: Home Assistant keeps 2 days; an older day is fetched from GitHub
     (HcnHistory.states, the timeline commands). Days before that archive began come from HcnHistory.archive(hass, kind). */
  const archives = {}, months = new Map(), recents = new Map();
  /* History is pulled a calendar month at a time and kept while the page is open, so moving between dates of a pulled month
     asks nothing again. A copy serves a day only if it was taken after that day ended (today is always fetched fresh). */
  const monthOf = (day) => { const y = +day.slice(0, 4), m = +day.slice(5, 7); return { id: day.slice(0, 7), start: new Date(y, m - 1, 1).getTime(), end: new Date(y, m, 1).getTime() }; };
  window.HcnHistory = window.HcnHistory || {
    /* fetch(startMs, endMs) loads the month of `day` (YYYY-MM-DD); `key` names what is loaded */
    month(key, day, fetch) {
      const m = monthOf(day), k = key + '|' + m.id, c = months.get(k), dayEnd = new Date(day + 'T00:00:00').getTime() + 864e5;
      if (c && c.at >= dayEnd) return c.data;
      const at = Date.now(), data = Promise.resolve().then(() => fetch(m.start, Math.min(m.end, at), m.id));
      months.set(k, { at, data });
      data.then((v) => { if (v && v.failed) months.delete(k); }, () => months.delete(k));
      return data;
    },
    /* the GitHub archive rows of one day */
    archiveDay(hass, kind, day) {
      return this.month('archive|' + kind, day, (a, b, id) => this.archive(hass, kind, id).then((of) => {
        const out = of.slice();
        out.failed = !of.length;
        return out;
      })).then((rows) => rows.filter((r) => r.day === day));
    },
    minDay: () => addDays(ymd(new Date()), -90),
    /* one call: the whole file, or only `month` (YYYY-MM) of it */
    archive(hass, kind, month) {
      const key = month ? kind + '|' + month : kind, c = archives[key];
      if (c && Date.now() - c.at < 5 * 60e3) return c.rows;
      const local = async () => {
        const res = await fetch(`/local/${kind}_history/${kind}_history.json?_=${Date.now()}`, { cache: 'no-store' });
        return res.ok ? res.json() : [];
      };
      const rows = hass.callWS({ type: 'aether_opaline/history_archive', kind, ...(month ? { month } : {}) }).then((r) => r.rows, local)
        .then((r) => (Array.isArray(r) ? r : []).filter((x) => !month || String(x.day || '').startsWith(month)))
        .catch((e) => { delete archives[key]; console.warn('[hcn-history] archive failed', kind, e); return []; });
      archives[key] = { at: Date.now(), rows };
      return rows;
    },
    /* history/history_during_period for any day: msg as for that command, with end_time. Older days come from GitHub (days.py). */
    async states(hass, msg) {
      const edge = new Date(addDays(ymd(new Date()), -1) + 'T00:00:00').getTime(), a = new Date(msg.start_time).getTime();
      const end = msg.end_time ? new Date(msg.end_time).getTime() : Date.now(), iso = (t) => new Date(t).toISOString();
      const live = (from) => hass.callWS({ ...msg, type: 'history/history_during_period', start_time: iso(from), end_time: iso(end) });
      if (a >= edge) return live(a);
      let old;
      try {
        old = await hass.callWS({ type: 'aether_opaline/day_history', start_time: iso(a), end_time: iso(Math.min(end, edge)), entity_ids: msg.entity_ids, no_attributes: !!msg.no_attributes });
      } catch (e) {
        if (e?.code !== 'unknown_command') throw e;
        return live(a);   // Home Assistant not restarted yet: it still has the older days
      }
      if (end <= edge) return old;
      const now = await live(edge);
      return Object.fromEntries(msg.entity_ids.map((id) => [id, [...(old[id] || []), ...(now[id] || [])]]));
    },
    /* Yesterday and today come from Home Assistant (the recorder), never from GitHub. THE loader of every activity list:
       - kept in memory while the page is open; a copy older than 5 s is refreshed behind the screen and
         "hcn-history-fresh" redraws if it changed;
       - first load with `span` [startMs, endMs] (the day being viewed): only that span is fetched and returned, the
         2 days follow behind it (ready / whole). `redraw` announces them, for lists that also need the day before.
       Without `span` the call answers with both days. */
    isRecent: (day) => day >= addDays(ymd(new Date()), -1),
    ready: (key) => !!recents.get(key)?.ready,
    whole: (key) => recents.get(key)?.data,
    recent(key, fetch, span, redraw) {
      const now = Date.now(), from = new Date(addDays(ymd(new Date()), -1) + 'T00:00:00').getTime();
      const fresh = () => window.dispatchEvent(new CustomEvent('hcn-history-fresh'));
      let c = recents.get(key);
      if (!c) {
        const first = span && Promise.resolve().then(() => fetch(span[0], Math.min(span[1], now)));
        c = { at: now, span: span && span.join(), first };
        const all = () => fetch(from, Date.now());
        c.data = first ? first.then(all, all) : Promise.resolve().then(all);
        recents.set(key, c);
        c.data.then((v) => {
          if (v && v.failed) { recents.delete(key); return; }
          c.ready = true;
          if (first && redraw) fresh();
        }, () => recents.delete(key));
        return first || c.data;
      }
      if (!c.ready) return span && span.join() === c.span ? c.first : c.data;
      if (now - c.at > 5000 && !c.busy) {
        c.busy = true;
        Promise.all([c.data, fetch(from, now)]).then(([old, v]) => {
          c.busy = false;
          if (v && v.failed) return;
          c.at = now; c.data = Promise.resolve(v);
          if (JSON.stringify(old) !== JSON.stringify(v)) fresh();
        }, () => { c.busy = false; });
      }
      return c.data;
    },
  };

  /* <hcn-battery pct="80"> : THE battery row of every modal: "Battery" left, the dashboard's battery image and the
     percentage right (white when 20% or less). pct not a number = Unknown.
     Spacing sits on .row, not :host: a page reset (*{padding:0}, as in the dashboard) overrides :host rules. */
  class HcnBattery extends HTMLElement {
    static get observedAttributes() { return ['pct']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() {
      const pct = parseFloat(this.getAttribute('pct')), ok = Number.isFinite(pct), src = window.hcnBatteryIcon?.();
      const icon = !ok ? '<ha-icon icon="mdi:battery-unknown"></ha-icon>' : src ? `<img src="${esc(src)}" alt="">` : '<ha-icon icon="mdi:battery"></ha-icon>';
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;flex:none}
        .row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:0 4px 12px;border-bottom:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)));font-weight:600}
        span{display:flex;align-items:center;gap:8px}
        .v{font-size:1.1em;font-weight:400;font-variant-numeric:tabular-nums;color:var(--fg-2,var(--secondary-text-color))}
        .v.low{color:#fff}
        ha-icon,img{width:22px;height:22px;--mdc-icon-size:22px}
        .k ha-icon{margin-right:2px;color:var(--fg-2,var(--secondary-text-color))}
      </style><div class="row"><span class="k"><ha-icon icon="mdi:battery-high"></ha-icon>Battery</span><span class="v${ok && pct <= 20 ? ' low' : ''}">${icon}${ok ? `${Math.round(pct)}%` : 'Unknown'}</span></div>`;
    }
  }
  if (!customElements.get('hcn-battery')) customElements.define('hcn-battery', HcnBattery);

  /* <hcn-door-header is-door show-battery pct="80" show-state closed="true|false" lifted="…" bolt="…">
     THE header of every door modal: the battery row (<hcn-battery>) and, under it, the "Door" row.
     is-door + show-state: the Door row. A lock (lifted / bolt attributes present, the main door) shows its state as
     icons; any other door shows the word Closed / Open, styled like the battery value. closed absent = Unknown.
     Spacing sits on .row, not :host (see hcn-battery). */
  class HcnDoorHeader extends HTMLElement {
    static get observedAttributes() { return ['is-door', 'show-battery', 'pct', 'show-state', 'closed', 'lifted', 'bolt']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() {
      const has = (n) => this.hasAttribute(n);
      const icon = (attr, name, title) => has(attr)
        ? `<ha-icon class="${this.getAttribute(attr) === 'true' ? 'on' : ''}" icon="${name}" title="${title}"></ha-icon>` : '';
      const word = { true: 'Closed', false: 'Open' }[this.getAttribute('closed')] || 'Unknown';
      const state = has('lifted') || has('bolt')
        ? `<span class="states">${icon('closed', 'mdi:door-closed', 'Door closed')}${icon('lifted', 'mdi:door-closed-lock', 'Handle lifted')}${icon('bolt', 'mdi:shield-lock-outline', 'Dead bolt on')}</span>`
        : `<span class="v">${word}</span>`;
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;flex:none}
        .row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:12px 4px;border-bottom:1px solid var(--line,var(--divider-color,rgba(255,255,255,.14)));font-weight:600}
        ha-icon{width:22px;height:22px;--mdc-icon-size:22px}
        .k{display:flex;align-items:center}
        .k ha-icon{margin-right:10px;color:var(--fg-2,var(--secondary-text-color))}
        .v{font-size:1.1em;font-weight:400;color:var(--fg-2,var(--secondary-text-color))}
        .states{display:flex;align-items:center;gap:14px}
        .states ha-icon{color:var(--fg-3,rgba(255,255,255,.42))}
        .states ha-icon.on{color:var(--success-color,#43a047)}
      </style>${has('show-battery') ? `<hcn-battery pct="${esc(this.getAttribute('pct'))}"></hcn-battery>` : ''}${
        has('is-door') && has('show-state') ? `<div class="row"><span class="k"><ha-icon icon="mdi:door-closed"></ha-icon>Door</span>${state}</div>` : ''}`;
    }
  }
  if (!customElements.get('hcn-door-header')) customElements.define('hcn-door-header', HcnDoorHeader);

  /* <hcn-power on? label="Turn off"?> : THE Turn on / Turn off button of every modal, full width and always its last row (order), under
     footer tabs too; the content above it scrolls. `on` = the thing is on now. Fires hcn-power {on: the new value}.
     The space above it is inside the component: the page reset (*{margin:0}) overrides :host rules. */
  class HcnPower extends HTMLElement {
    static get observedAttributes() { return ['on', 'label']; }
    constructor() {
      super(); this.attachShadow({ mode: 'open' });
      this.shadowRoot.innerHTML = `<style>
        :host{display:block;order:5;flex:none}
        :host([hidden]){display:none}
        .row{padding-top:12px}
        button{display:block;box-sizing:border-box;width:100%;height:38px;margin:0;padding:0;border:1px solid var(--line,rgba(255,255,255,.18));border-radius:999px;background:rgba(255,255,255,.08);
          color:#fff;font-family:inherit;font-size:11px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;cursor:pointer}
        button.on{background:rgba(255,255,255,.9);color:#1d1d1f;border-color:transparent}
      </style><div class="row"><button></button></div>`;
      this.shadowRoot.querySelector('button').addEventListener('click', () =>
        this.dispatchEvent(new CustomEvent('hcn-power', { bubbles: true, composed: true, detail: { on: !this.hasAttribute('on') } })));
    }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() {
      const on = this.hasAttribute('on'), b = this.shadowRoot.querySelector('button');
      b.textContent = this.getAttribute('label') || (on ? 'Turn off' : 'Turn on');
      b.className = on ? 'on' : '';
    }
  }
  if (!customElements.get('hcn-power')) customElements.define('hcn-power', HcnPower);

  /* <hcn-icon-picks alert? rows='[{"label","icons":[{"id","icon","title","on"}]}]'> : a settings list, the name left and its on/off icons
     right, icons as in the other lists of a modal. On = almost white, or red with `alert`; off = dimmed. Tapping one fires
     hcn-pick {id, on: the new value}; the owner saves it and sets `rows` again. */
  class HcnIconPicks extends HTMLElement {
    static get observedAttributes() { return ['rows']; }
    constructor() {
      super(); this.attachShadow({ mode: 'open' });
      this.shadowRoot.addEventListener('click', (e) => {
        const b = e.target.closest?.('button');
        if (b) this.dispatchEvent(new CustomEvent('hcn-pick', { bubbles: true, composed: true, detail: { id: b.dataset.id, on: b.getAttribute('aria-pressed') !== 'true' } }));
      });
    }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() {
      const rows = parse(this.getAttribute('rows'), []);
      this.shadowRoot.innerHTML = `<style>${SHARED}
        li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:9px 0;min-width:0}
        ul li,ul li+li{border:0!important}   /* no line between the people */
        .ic{display:flex;flex:none;margin-right:-2px}
        .who{flex:1;min-width:0}
        button{display:grid;place-items:center;width:34px;height:38px;padding:0;border:0;background:none;color:var(--fg-3,rgba(255,255,255,.55));opacity:.55;cursor:pointer}
        button.on{color:var(--fg,#fff);opacity:.9}
        :host([alert]) button.on{color:var(--error-color,#db4437);opacity:1}
        button ha-icon{--mdc-icon-size:22px;display:flex}
      </style><ul>${rows.map((r) => `<li><span class="who">${esc(r.label)}</span><span class="ic">${(r.icons || []).map((i) => {
        const t = esc(`${r.label}: ${i.title || i.id}`);
        return `<button class="${i.on ? 'on' : ''}" data-id="${esc(i.id)}" title="${t}" aria-label="${t}" aria-pressed="${!!i.on}"><ha-icon icon="${esc(i.icon)}"></ha-icon></button>`;
      }).join('')}</span></li>`).join('')}</ul>`;
    }
  }
  if (!customElements.get('hcn-icon-picks')) customElements.define('hcn-icon-picks', HcnIconPicks);

  /* <hcn-day-graph steps='[0,0,1,...]' alert='[59,73]'? marks='[["red",a,b],["blue",a,b]]'?> : THE on/off (open/closed) graph of cards and modals. One step per 15 minutes
     from 00:00 (until now for today); the axis is the whole day, so the rest stays empty.
     In a modal (.popup) it keeps 1rem free below itself (attribute `modal`, set here); on a card the card places it. */
  class HcnDayGraph extends HTMLElement {
    static get observedAttributes() { return ['steps', 'alert', 'marks']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() {
      let n = this;
      while (n && !n.classList.contains('popup')) n = n.parentElement || n.getRootNode().host;
      this.toggleAttribute('modal', !!n);
      this._draw();
    }
    _draw() {
      const steps = parse(this.getAttribute('steps'), []).slice(0, 96), n = steps.length;
      const W = 960, H = 36, y = (v) => (H - 3 - v * (H - 6)).toFixed(1), x = (i) => (i / 96 * W).toFixed(1);
      // the line over steps [a, b): from the level before a, up to and including the edge at b
      const path = (a, b) => {
        let l = `M${x(a)},${y(steps[a ? a - 1 : 0])} L${x(a)},${y(steps[a])}`;
        for (let i = a + 1; i < b; i++) l += ` L${x(i)},${y(steps[i - 1])} L${x(i)},${y(steps[i])}`;
        return l + ` L${x(b)},${y(steps[b - 1])}`;
      };
      const draw = (d, stroke, cls) => `<path class="${cls}" d="${d}" fill="none" style="stroke:${stroke}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>`;
      // Coloured parts of the line. alert = indexes of steps with an alert (e.g. an emergency unlock): red from the first to the
      // last one, also in between. marks = [colour, first step, end) of a state, e.g. red while Sexy Time is on, blue while the
      // projector is on. Before a part the line fades in shortly (an hour); after it, it fades back to white until the next part or now.
      const COL = { red: '#ff3b30', blue: '#29a9f5' }, FADE = 4;
      const al = parse(this.getAttribute('alert'), []).filter((i) => i >= 0 && i < n);
      const parts = al.length ? [['red', Math.min(...al), Math.max(...al) + 1]]
        : parse(this.getAttribute('marks'), []).filter((m) => COL[m[0]] && m[1] < Math.min(m[2], n)).map(([c, a, b]) => [c, a, Math.min(b, n)]).sort((p, q) => p[1] - q[1]);
      let lines = '', under = '', defs = '', at = 0, last = null;
      const fade = (a, b, from, to, cls) => {
        if (a >= b) return;
        const id = 'fade' + a;
        defs += `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${x(a)}" y1="0" x2="${x(b)}" y2="0"><stop offset="0" style="stop-color:${from}"/><stop offset="1" style="stop-color:${to}"/></linearGradient>`;
        lines += draw(path(a, b), `url(#${id})`, cls);
      };
      for (const [c, a, b] of parts) {
        const from = last ? COL[last] : '#fff', into = Math.max(at, a - FADE);
        if (last && into === at) fade(at, a, from, COL[c], 'fade in');   // no room for white in between
        else {
          if (last) fade(at, into, from, '#fff', 'fade');
          else if (into > at) lines += draw(path(at, into), '#fff', 'line');
          fade(into, a, '#fff', COL[c], 'fade in');
        }
        under += `<rect x="${x(a)}" y="0" width="${((b - a) / 96 * W).toFixed(1)}" height="${H}" style="fill:${COL[c]};fill-opacity:.18"/>`;
        lines += draw(path(a, b), COL[c], 'hot');
        at = b; last = c;
      }
      if (last) fade(at, n, COL[last], '#fff', 'fade');
      else if (n) lines += draw(path(0, n), '#fff', 'line');
      // Openings up to an hour inside a coloured part are solid blocks of its colour on the light shading, so they stay readable;
      // a longer one is only its outline, or a short closing next to it would be lost between two blocks. A door that
      // was open during a whole Sexy Time / projector / bath part did not move in it: only the coloured line.
      let ups = '';
      for (let a = 0, b; a < n; a = b) {
        for (b = a + 1; b < n && !steps[b] === !steps[a];) b++;
        if (!steps[a] || b - a > 4) continue;
        for (const [c, p, q] of parts) {
          const f = Math.max(a, p), t = Math.min(b, q);
          if (f < t && (al.length || t - f < q - p)) ups += `<rect x="${x(f)}" y="${y(1)}" width="${((t - f) / 96 * W).toFixed(1)}" height="${H - 6}" style="fill:${COL[c]};fill-opacity:1"/>`;
        }
      }
      lines = `<defs>${defs}</defs>${under}${lines}${ups}`;
      const live = last && at === n ? COL[last] : '';   // the state is still on
      // the shading is its own box (00:00 until the last step), so it looks the same wherever the graph is placed
      this.shadowRoot.innerHTML = `<style>:host{display:block;position:relative;height:44px}
        :host([modal]){margin-bottom:1rem!important}   /* !important: the page reset (*{margin:0}) and inline margins win otherwise */
        .bg{position:absolute;left:0;top:8%;bottom:0;background:rgba(255,255,255,.14);border-radius:4px}
        svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
        i{position:absolute;width:7px;height:7px;margin:-3.5px 0 0 -3.5px;border-radius:50%;background:#fff;box-shadow:0 0 0 2px rgba(0,0,0,.35)}</style>`
        + (n ? `<div class="bg" style="width:${(n / 96 * 100).toFixed(2)}%"></div><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">${lines}</svg>`
          + (n < 96 ? `<i style="${live ? `background:${live};` : ''}left:${(n / 96 * 100).toFixed(2)}%;top:${(y(steps[n - 1]) / H * 100).toFixed(1)}%"></i>` : '') : '');   // "now" dot, today only
    }
  }
  if (!customElements.get('hcn-day-graph')) customElements.define('hcn-day-graph', HcnDayGraph);

  class HcnActivityList extends HTMLElement {
    static get observedAttributes() { return ['days', 'more', 'expanded', 'loading']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); }
    attributeChangedCallback() { this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() {
      if (!this.shadowRoot) return;
      if (this.hasAttribute('loading')) {   // rows still being fetched (recorder or GitHub archive)
        this.shadowRoot.innerHTML = `<style>${SHARED}${LOADING}</style><div class="load"><i></i><span>${esc(this.getAttribute('loading') || 'Loading\u2026')}</span></div>`;
        return;
      }
      const days = parse(this.getAttribute('days'), []);
      const showMore = this.hasAttribute('more');
      const expanded = this.hasAttribute('expanded');
      const row = (r) => {
        const extra = r.how || r.detail || '';
        return `<li class="${esc(r.cls || '')}"><div class="line">
          <ha-icon icon="${esc(r.icon || 'mdi:circle-small')}"></ha-icon>
          <span class="who">${esc(r.label)}${extra ? `<span class="how"> · ${esc(extra)}</span>` : ''}</span>
          <time>${esc(r.time || '')}</time></div>${(r.details || []).map(x => `<div class="det" title="${esc(x.title || '')}"><ha-icon icon="${esc(x.icon || 'mdi:robot')}"></ha-icon><span>${esc(x.text)}</span></div>`).join('')}</li>`;
      };
      const body = days.map(d => `${d.title ? `<h3>${esc(d.title)}</h3>` : ''}${d.rows && d.rows.length ? `<ul>${d.rows.map(row).join('')}</ul>` : '<p class="none">No activity</p>'}`).join('');
      const more = showMore ? `<button class="more">${expanded ? 'Show less' : 'View more'}</button>` : '';
      this.shadowRoot.innerHTML = `<style>${SHARED}:host{display:block;margin-top:1rem}</style>${body}${more}`;
      const b = this.shadowRoot.querySelector('.more');
      if (b) b.addEventListener('click', () => this.dispatchEvent(new CustomEvent('hcn-more', { bubbles: true, composed: true })));
    }
  }

  /* <hcn-slider min max step value button-step?> : "−  slider  +" row. THE slider of every modal (thermostat / AC, boiler flow,
     volume, shower water). Flat − / + buttons (no background); the track is the temperature gradient.
       hcn-slide      {value}  while dragging or on every − / + tap (live preview)
       hcn-slide-end  {value}  when the drag ends or after a − / + tap (commit)
     element.value reads / sets the value (setting it never fires events; ignored while the user is dragging). */
  class HcnSlider extends HTMLElement {
    static get observedAttributes() { return ['min', 'max', 'step', 'value']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); this._drag = false; }
    connectedCallback() {
      if (this._in) { this._sync(); return; }
      this.shadowRoot.innerHTML = `<style>
        :host{display:grid;grid-template-columns:22px minmax(0,1fr) 22px;gap:6px;align-items:center;margin-top:12px;color:#fff}
        button{display:grid;place-items:center;width:22px;height:30px;padding:0;border:0;background:none;box-shadow:none;border-radius:0;color:var(--fg-2,rgba(255,255,255,.78));
          font:inherit;font-size:15px;font-weight:700;line-height:1;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
        button:active{color:#fff}
        input{-webkit-appearance:none;appearance:none;width:100%;min-width:0;height:10px;margin:0;box-sizing:border-box;border-radius:999px;border:1px solid rgba(255,255,255,.16);
          background:linear-gradient(90deg,#2f7bff 0%,#43a0ff 22%,#f2d24b 50%,#f59b3c 75%,#e53935 100%);outline:none;cursor:pointer}
        input::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:50%;background:#fff;box-shadow:2px 0 8px 2px rgba(0,0,0,.18);cursor:pointer}
        input::-moz-range-thumb{width:22px;height:22px;border:0;border-radius:50%;background:#fff;box-shadow:2px 0 8px 2px rgba(0,0,0,.18);cursor:pointer}
      </style><button type="button" data-d="-1" aria-label="Lower">\u2212</button><input type="range"><button type="button" data-d="1" aria-label="Higher">+</button>`;
      const r = this._in = this.shadowRoot.querySelector('input');
      const emit = (n, v) => this.dispatchEvent(new CustomEvent(n, { bubbles: true, composed: true, detail: { value: v } }));
      r.addEventListener('pointerdown', () => { this._drag = true; });
      const up = () => { this._drag = false; };
      addEventListener('pointerup', up); addEventListener('pointercancel', up);
      r.addEventListener('input', () => emit('hcn-slide', +r.value));
      r.addEventListener('change', () => { this._drag = false; emit('hcn-slide-end', +r.value); });
      this.shadowRoot.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const bs = parseFloat(this.getAttribute('button-step')) || parseFloat(r.step) || 1;
        const v = Math.min(+r.max, Math.max(+r.min, Math.round((+r.value + (+b.dataset.d) * bs) * 1e4) / 1e4));
        r.value = v;
        emit('hcn-slide', +r.value); emit('hcn-slide-end', +r.value);
      }));
      this._sync(true);
    }
    attributeChangedCallback() { if (this._in) this._sync(); }
    _sync(force) {
      const r = this._in, g = (k, d) => this.getAttribute(k) ?? d;
      r.min = g('min', 0); r.max = g('max', 100); r.step = g('step', 1);
      if (force || !this._drag) r.value = g('value', r.min);
    }
    get value() { return this._in ? +this._in.value : +this.getAttribute('value'); }
    set value(v) { if (this._in && !this._drag) this._in.value = v; }
  }
  if (!customElements.get('hcn-slider')) customElements.define('hcn-slider', HcnSlider);


  /* hcn-select (2026-12-21): generic drop-down with editable option groups. Used by the energy filter (hcn-ec-filter).
       el.options = [{id, label, items?: [itemId...], editable?: true, deletable?: false}]   the drop-down entries
       el.items   = [{id, label, color?}]                                                    every entity that can be ticked
       el.value   = id of the selected option;  attributes: add-label="Add category"
     Every entry with `editable` has a ⋮ button at its end: it opens the list of all items with check boxes (the entry's own
     ticked). "+ Add category" at the bottom asks for a name and the items. Fires hcn-select {id},
     hcn-select-save {id|null (null = new), label (the name, renamed or not), items} and hcn-select-delete {id}; the owner stores them and sets options again. */
  const SEL_STYLE = `
  .hs-bd{position:fixed;inset:0;z-index:2147483000;background:transparent}
  .hs{position:fixed;z-index:2147483001;box-sizing:border-box;padding:6px;border-radius:14px;color:#fff;font-family:inherit;font-size:14px;display:flex;flex-direction:column;max-height:min(70vh,520px);
    background:rgba(255,255,255,.10);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border:1px solid rgba(255,255,255,.14);
    box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35)}
  .hs *{box-sizing:border-box;font-family:inherit}
  .hs .sc{overflow-y:auto;min-height:0}
  .hs .op{display:flex;align-items:center;gap:4px;border-radius:9px;cursor:pointer}
  .hs .op:hover{background:rgba(255,255,255,.1)}
  .hs .op.on{background:rgba(255,255,255,.18);font-weight:600}
  .hs .op .lb{flex:1;padding:11px 10px;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .hs .op .ct{font-size:11px;opacity:.55;padding-right:2px}
  .hs button{font:inherit;color:#fff;cursor:pointer;border:0;background:none}
  .hs .mn{display:grid;place-items:center;width:34px;height:34px;border-radius:8px;opacity:.75}
  .hs .mn:hover{background:rgba(255,255,255,.14);opacity:1}
  .hs ha-icon{--mdc-icon-size:20px}
  .hs .add{display:flex;align-items:center;gap:8px;padding:11px 10px;margin-top:4px;border-top:1px solid rgba(255,255,255,.14);border-radius:0 0 9px 9px;cursor:pointer;opacity:.9}
  .hs .add:hover{background:rgba(255,255,255,.1)}
  .hs .hd{display:flex;align-items:center;gap:6px;padding:2px 2px 8px}
  .hs .hd .tt{flex:1;font-weight:600;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .hs input[type=text]{width:100%;font:inherit;color:#fff;background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.18);border-radius:9px;padding:10px 12px;margin:0 0 8px;outline:none}
  .hs input[type=text]::placeholder{color:rgba(255,255,255,.5)}
  .hs label.it{display:flex;align-items:center;gap:10px;padding:9px 8px;border-radius:8px;cursor:pointer}
  .hs label.it:hover{background:rgba(255,255,255,.08)}
  .hs label.it input{width:18px;height:18px;margin:0;accent-color:#fff;flex:none}
  .hs label.it i{width:9px;height:9px;border-radius:50%;flex:none}
  .hs .ft{display:flex;gap:8px;justify-content:flex-end;padding:10px 2px 2px;border-top:1px solid rgba(255,255,255,.14);margin-top:6px}
  .hs .ft button{padding:9px 16px;border-radius:9px;background:rgba(255,255,255,.12);font-weight:600;font-size:13px}
  .hs .ft button.pri{background:#fff;color:#1a1530}
  .hs .ft button.del{margin-right:auto;color:#ff8484}
  .hs .ft button:disabled{opacity:.35;cursor:default}`;
  class HcnSelect extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: 'open' }); this._o = []; this._i = []; this._v = null; }
    connectedCallback() { for (const p of ['options', 'items', 'value']) if (Object.prototype.hasOwnProperty.call(this, p)) { const v = this[p]; delete this[p]; this[p] = v; } this._draw(); }
    disconnectedCallback() { this._close(); }
    get options() { return this._o; } set options(v) { this._o = v || []; this._draw(); this._paint(); }
    get items() { return this._i; } set items(v) { this._i = v || []; this._paint(); }
    get value() { return this._v; } set value(v) { this._v = v; this._draw(); this._paint(); }
    _fire(name, detail) { this.dispatchEvent(new CustomEvent(name, { bubbles: true, composed: true, detail })); }
    _draw() {
      const cur = this._o.find(o => o.id === this._v);
      this.shadowRoot.innerHTML = `<style>:host{display:block}
        button{width:100%;display:flex;align-items:center;justify-content:space-between;gap:10px;font:inherit;font-size:14px;font-weight:600;color:#fff;cursor:pointer;text-align:left;
          padding:0 14px;height:44px;border-radius:12px;border:1px solid var(--line,rgba(255,255,255,.18));background:rgba(255,255,255,.1)}
        button:hover{background:rgba(255,255,255,.15)} ha-icon{--mdc-icon-size:20px;flex:none}
        .l{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}</style>
        <button type="button"><span class="l">${esc(cur ? cur.label : this.getAttribute('placeholder') || '')}</span><ha-icon icon="mdi:chevron-down"></ha-icon></button>`;
      this.shadowRoot.querySelector('button').onclick = (e) => { e.stopPropagation(); this._pop ? this._close() : this._open(); };
    }
    _open() {
      this._close(); this._view = { t: 'list' };
      const wrap = document.createElement('div');
      wrap.innerHTML = `<style>${SEL_STYLE}</style><div class="hs-bd"></div><div class="hs"></div>`;
      this._box = wrap.querySelector('.hs');
      wrap.querySelector('.hs-bd').addEventListener('click', () => this._close());
      this._esc = (e) => { if (e.key === 'Escape') this._close(); }; addEventListener('keydown', this._esc, true);
      this._box.addEventListener('click', (e) => this._click(e));
      document.body.appendChild(wrap); this._pop = wrap; this._paint();
    }
    _close() { if (this._pop) { this._pop.remove(); this._pop = null; removeEventListener('keydown', this._esc, true); } }
    _place() {
      const b = this.shadowRoot.querySelector('button'); if (!b || !this._box) return;
      const r = b.getBoundingClientRect(), w = Math.min(innerWidth - 16, Math.max(r.width, 300));
      this._box.style.width = w + 'px'; this._box.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
      const h = this._box.offsetHeight, below = innerHeight - r.bottom - 8;
      this._box.style.top = (h <= below || below > r.top ? r.bottom + 6 : Math.max(8, r.top - h - 6)) + 'px';
    }
    _paint() {
      if (!this._pop) return;
      const v = this._view, box = this._box;
      if (v.t === 'list') {
        box.innerHTML = `<div class="sc">${this._o.map(o => `<div class="op ${o.id === this._v ? 'on' : ''}" data-id="${esc(o.id)}"><span class="lb">${esc(o.label)}</span>
          ${o.items ? `<span class="ct">${o.items.length}</span>` : ''}${o.editable ? `<button class="mn" data-m="${esc(o.id)}" title="Edit"><ha-icon icon="mdi:dots-vertical"></ha-icon></button>` : ''}</div>`).join('')}</div>
          <div class="add" data-add="1"><ha-icon icon="mdi:plus"></ha-icon>${esc(this.getAttribute('add-label') || 'Add category')}</div>`;
      } else {
        const o = this._o.find(x => x.id === v.id), isNew = v.id == null;
        box.innerHTML = `<div class="hd"><button class="mn" data-back="1" title="Back"><ha-icon icon="mdi:arrow-left"></ha-icon></button><span class="tt">${isNew ? esc(this.getAttribute('add-label') || 'Add category') : esc(o ? o.label : '')}</span></div>
          <input type="text" data-name="1" placeholder="Name" value="${esc(v.name || '')}" maxlength="40">
          <div class="sc">${this._i.map(i => `<label class="it"><input type="checkbox" data-i="${esc(i.id)}" ${v.sel.has(i.id) ? 'checked' : ''}>${i.color ? `<i style="background:${esc(i.color)}"></i>` : ''}<span>${esc(i.label)}</span></label>`).join('')}</div>
          <div class="ft">${!isNew && o && o.deletable ? `<button class="del" data-del="1">Delete</button>` : ''}<button data-back="1">Cancel</button><button class="pri" data-save="1">Save</button></div>`;
        const nm = box.querySelector('[data-name]'), sv = box.querySelector('[data-save]');
        const ok = () => { sv.disabled = !(v.name || '').trim() || !v.sel.size; };
        if (nm) nm.oninput = () => { v.name = nm.value; ok(); };
        box.querySelectorAll('[data-i]').forEach(c => c.onchange = () => { c.checked ? v.sel.add(c.dataset.i) : v.sel.delete(c.dataset.i); ok(); });
        ok();
      }
      this._place();
    }
    _click(e) {
      e.stopPropagation(); const v = this._view, t = e.target;
      if (v.t === 'list') {
        const m = t.closest('[data-m]'), a = t.closest('[data-add]'), op = t.closest('[data-id]');
        if (m) { const o = this._o.find(x => x.id === m.dataset.m); this._view = { t: 'edit', id: o.id, name: o.label, sel: new Set(o.items || []) }; return this._paint(); }
        if (a) { this._view = { t: 'edit', id: null, name: '', sel: new Set() }; return this._paint(); }
        if (op) { this._v = op.dataset.id; this._draw(); this._close(); this._fire('hcn-select', { id: this._v }); }
        return;
      }
      if (t.closest('[data-back]')) { this._view = { t: 'list' }; return this._paint(); }
      if (t.closest('[data-del]')) { const id = v.id; this._view = { t: 'list' }; this._fire('hcn-select-delete', { id }); return this._paint(); }
      if (t.closest('[data-save]') && !t.closest('[data-save]').disabled) {
        const o = this._o.find(x => x.id === v.id);
        this._view = { t: 'list' };
        this._fire('hcn-select-save', { id: v.id, label: v.name.trim(), items: this._i.map(i => i.id).filter(i => v.sel.has(i)) });
        this._paint();
      }
    }
  }
  if (!customElements.get('hcn-select')) customElements.define('hcn-select', HcnSelect);

  for (const [name, cls] of [['hcn-tabs', HcnTabs], ['hcn-day-picker', HcnDayPicker], ['hcn-activity-list', HcnActivityList]]) {
    if (!customElements.get(name)) customElements.define(name, cls);
  }

  /* <hcn-automations entities='["light.x"]' grouped?>  .hass  .cards : THE Automations tab of every modal (2026-12-27).
     One row per change of the entities (whoever made it), and under it what triggered it (automation + what started that
     automation) and what it triggered (automations + what each of them did). Nothing is listed per entity or automation:
     attribution comes from aether_opaline/timeline, runs from aether_opaline/trigger_runs (window.hcnEffects / hcnDoorDetails).
     grouped = the entities are members of a group / power strip: rows name them. Otherwise they are one device.
     A burst of on / off by an automation (alert) is one "Flashing" row. History: any day (HcnHistory). */
  const SETTABLE = new Set(['light', 'switch', 'input_boolean', 'fan', 'cover', 'valve', 'lock', 'vacuum', 'humidifier', 'media_player', 'siren', 'water_heater']);
  const settable = (id) => SETTABLE.has(String(id).split('.')[0]);
  /* a player's automations often listen to its remote (or to a second player of the same device) */
  const autoEntities = (hass, ids) => {
    const reg = hass.entities || {}, out = new Set(ids.filter(Boolean));
    const devs = new Set([...out].filter(i => i.startsWith('media_player.')).map(i => reg[i]?.device_id).filter(Boolean));
    if (devs.size) for (const i in reg) if (/^(media_player|remote)\./.test(i) && devs.has(reg[i].device_id)) out.add(i);
    return [...out].filter(i => hass.states[i]).slice(0, 32);   // 32 = the backend's limit
  };
  const nameOf = (hass, cards, id) => String(cards?.[id]?.name || hass.states[id]?.attributes?.friendly_name || id).trim();
  const AUTO_ICON = { light: 'mdi:lightbulb-on-outline', media_player: 'mdi:television-play', remote: 'mdi:television-play', switch: 'mdi:power-socket-eu', fan: 'mdi:fan', cover: 'mdi:window-shutter', lock: 'mdi:lock', vacuum: 'mdi:robot-vacuum' };
  /* pure: {entity: [{t (s), v, who, by, src?}]} + effects -> rows of <hcn-activity-list>, newest first */
  const autoRows = (hass, cards, by, effects, { grouped = false, details, locale } = {}) => {
    const ev = [], norm = (id, v) => /^(media_player|remote)\./.test(id) ? ({ idle: 'on', buffering: 'on', standby: 'off' }[v] || v) : v;
    for (const id in by) {
      const list = by[id].slice().sort((a, b) => a.t - b.t).map(r => ({ id, t: r.t * 1e3, v: norm(id, String(r.v)), who: r.who, by: r.by, src: r.src }));
      let prev = null;
      const own = list.filter(r => {
        const p = prev; prev = r.v;
        return r.v !== p && !(r.v === 'on' && (p === 'playing' || p === 'paused'));
      });
      for (let i = 0; i < own.length;) {
        let j = i + 1;
        while (j < own.length && own[j].t - own[j - 1].t <= 3e4) j++;
        const run = own.slice(i, j), autos = run.filter(r => r.by === 'automation');
        if (run.length >= 4 && autos.length >= run.length / 2) ev.push({ ...run[0], v: 'flash', by: 'automation', whos: autos, times: run.map(r => r.t) });
        else run.forEach(r => ev.push({ ...r, whos: r.by === 'automation' ? [r] : [], times: [r.t] }));
        i = j;
      }
    }
    ev.sort((a, b) => a.t - b.t);
    const rows = [];   // the same change reported by several entities is one row
    for (const r of ev) {
      const near = r.v === 'flash' ? 6e4 : 15e3;
      const q = rows.slice().reverse().find(x => x.v === r.v && r.t - x.t <= near && !(grouped && x.v !== 'flash' && x.ids.has(r.id))
        && (x.by === 'unknown' || r.by === 'unknown' ? !grouped : grouped && x.v !== 'flash' ? x.who === r.who : true));
      if (!q) { rows.push({ ...r, ids: new Set([r.id]), whos: [...r.whos], times: [...r.times] }); continue; }
      q.ids.add(r.id); q.times.push(...r.times); q.whos.push(...r.whos);
      if (q.by === 'unknown') { q.by = r.by; q.who = r.who; }
    }
    const det = details ? details(ev.flatMap(r => r.times), effects || []) : new Map();
    const source = (src) => {
      const id = /\b[a-z_]+\.\w+/.exec(src || '')?.[0];
      return id && hass.states[id] ? nameOf(hass, cards, id) : /^time/.test(src || '') ? 'time' : /^event/.test(src || '') ? 'event' : '';
    };
    const word = (id, v) => {
      const s = { on: 'Turned on', off: 'Turned off', flash: 'Flashing' }[v];
      if (s) return s;
      try { const f = hass.formatEntityState?.(hass.states[id], v); if (f) return f; } catch { /* not translatable */ }
      return v.replace(/_/g, ' ').replace(/^./, c => c.toUpperCase());
    };
    return rows.map(r => {
      const uniq = (l) => l.filter((x, i) => l.findIndex(y => y.text === x.text) === i);
      const cause = uniq(r.whos.map(w => { const s = source(w.src), a = w.who === 'Automation' ? 'an automation or script' : w.who; return { icon: 'mdi:robot', text: `Triggered by ${a}${s ? ` (${s})` : ''}`, title: w.who }; }));
      const did = uniq(r.times.flatMap(t => det.get(t) || [])).map(x => x.icon === 'mdi:robot' && x.text === x.title ? { ...x, text: `Triggered ${x.text}` } : x);
      const dom = r.id.split('.')[0], off = ['off', 'closed', 'locked', 'docked'].includes(r.v), w = word(r.id, r.v);
      return {
        t: r.t, v: r.v, by: r.by,
        icon: r.v === 'flash' ? 'mdi:alarm-light' : r.v === 'off' ? 'mdi:power-off' : cards?.[r.id]?.icon || AUTO_ICON[dom] || 'mdi:toggle-switch-outline',
        label: grouped ? `${[...r.ids].map(i => nameOf(hass, cards, i)).join(', ')} ${w.toLowerCase()}` : w,
        how: r.by === 'user' ? r.who : r.by === 'unknown' ? 'Unknown' : '',
        time: new Date(r.t).toLocaleTimeString(locale || [], { hour: '2-digit', minute: '2-digit' }),
        cls: off ? 'download' : 'playing', details: [...cause, ...did],
      };
    // play / pause only when an automation or a person is involved; on / off always
    }).filter(r => !(['playing', 'paused'].includes(r.v) && r.by === 'unknown' && !r.details.length)).reverse();
  };
  const dayKey = (d = new Date()) => d.toLocaleDateString('en-CA');
  class HcnAutomations extends HTMLElement {
    static get observedAttributes() { return ['entities', 'grouped']; }
    constructor() {
      super(); this.attachShadow({ mode: 'open' }); this._day = dayKey(); this._seq = 0;
      this._fresh = () => this._queue(true);
      this.shadowRoot.innerHTML = `<style>:host{display:flex;flex-direction:column;flex:1 1 auto;order:2;min-height:0}
        hcn-day-picker{flex:none}
        .list{flex:1 1 auto;min-height:200px;overflow-y:auto;padding:16px 0;scrollbar-width:none;-webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%);mask-image:linear-gradient(to bottom,transparent 0,#000 16px,#000 calc(100% - 16px),transparent 100%)}
        .list::-webkit-scrollbar{display:none}
        hcn-activity-list{margin-top:0}</style><hcn-day-picker calendar></hcn-day-picker><div class="list"><hcn-activity-list></hcn-activity-list></div>`;
      const p = this.shadowRoot.querySelector('hcn-day-picker');
      p.addEventListener('hcn-day-set', (e) => { e.stopPropagation(); this._go(e.detail.from); });
      p.addEventListener('hcn-day', (e) => {
        e.stopPropagation();
        const b = new Date(this._day + 'T12:00:00'); b.setDate(b.getDate() + e.detail.delta);
        this._go(e.detail.delta === 0 ? dayKey() : dayKey(b));
      });
    }
    set hass(h) { const first = !this._hass; this._hass = h; if (first) this._queue(); }
    get hass() { return this._hass; }
    connectedCallback() { addEventListener('hcn-history-fresh', this._fresh); this._queue(); }
    disconnectedCallback() { removeEventListener('hcn-history-fresh', this._fresh); this._seq++; }
    attributeChangedCallback(k, a, b) { if (a === b) return; if (k === 'entities') this._day = dayKey(); this._queue(); }
    _go(day) { this._day = day > dayKey() ? dayKey() : day; this._queue(); }
    _queue(quiet) { this._quiet = this._q ? this._quiet && quiet : quiet; if (this._q) return; this._q = true; Promise.resolve().then(() => { this._q = false; this._load(this._quiet); }); }
    async _load(quiet) {
      if (!this._hass || !this.isConnected) return;
      const day = this._day, seq = ++this._seq, pick = this.shadowRoot.querySelector('hcn-day-picker'), list = this.shadowRoot.querySelector('hcn-activity-list');
      pick.setAttribute('day', day); pick.setAttribute('today', dayKey()); pick.setAttribute('min', dayKey(new Date(Date.now() - 90 * 864e5)));
      if (!quiet) list.setAttribute('loading', 'Loading\u2026');
      const hass = this._hass, ids = autoEntities(hass, parse(this.getAttribute('entities'), []));
      let days;
      try {
        const [by, effects] = await Promise.all([
          window.hcnPerDay('auto|' + ids.join(), day, (a, b) => window.hcnStateRows(hass, ids, a / 1e3, b / 1e3)),
          window.hcnEffects(hass, ids, day),
        ]);
        days = [{ title: '', rows: autoRows(hass, this.cards, by, effects, { grouped: this.hasAttribute('grouped'), details: window.hcnDoorDetails }) }];
      } catch (e) {
        console.warn('[hcn-ui] automations tab failed', e);
        days = [{ title: '', rows: [{ icon: 'mdi:alert-circle-outline', label: 'Could not load the automations' }] }];
      }
      if (seq !== this._seq) return;
      list.setAttribute('days', JSON.stringify(days)); list.removeAttribute('loading');
    }
  }
  if (!customElements.get('hcn-automations')) customElements.define('hcn-automations', HcnAutomations);
  /* the tab bar of every modal with something to set; its first tab is what the modal showed before */
  const AUTO_TABS = [{ id: 'settings', label: 'Settings' }, { id: 'auto', label: 'Automations' }];

  /* HcnUI.modal (2026-12-16): ONE frame for every custom Aether Opaline modal (main door, hot water, guest mode,
   * sexy playlist...). The modal keeps only its own card element; the frame does the rest, the same way for all:
   * overlay + .popup inside the aether-opaline shadow root (so the dashboard's popup CSS applies), title (+ optional
   * title icon), the ... options menu (window.__hcModalMenu), close (X, backdrop, Back button / history), z-index lift,
   * bottom nav hidden, a fresh hass handed to the card every 250 ms (HA replaces hass on every change) and the shared
   * on/off button at the bottom (<hcn-power>, as in the built-in modals) when `power` is given.
   *   HcnUI.modal({ host, key, tag, title, titleIcon(hass)->{icon,on,title}|null, style, cardStyle, menu:{entity, cardKey},
   *     automations: [entity ids] -> Settings / Automations tabs (card setting noAutoTab of the first one hides them),
   *     power:{ on(hass)->bool|null, set(hass, turnOn) }, closeEvent, setup(card, hass, ctx), onClose(card), onTick(hass) })
   *   returns { overlay, card, close } or null when another modal is open. */
  const MODALS = { cur: null, selfBack: false };
  const escH = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const freshHass = (host) => host?.hass || document.querySelector('home-assistant')?.hass;
  addEventListener('popstate', () => {
    if (MODALS.selfBack) { MODALS.selfBack = false; return; }
    MODALS.cur?.close(true);
  });
  const modal = (o) => {
    const host = o.host;
    // self-heal: a modal whose overlay is gone (closed without its close handler running) must not block every later one
    if (MODALS.cur && !MODALS.cur.overlay?.isConnected) { MODALS.cur = null; }
    if (host?.__hcnModal && !host.shadowRoot?.querySelector('.overlay')) { host.__hcnModal = null; host.classList?.remove('hcn-modal-open'); }
    if (!host?.shadowRoot || host.__hcnModal || host.popup || MODALS.cur) {
      console.warn('[hcn-ui] modal not opened:', o.key, { shadow: !!host?.shadowRoot, hostModal: host?.__hcnModal, popup: !!host?.popup, cur: MODALS.cur && MODALS.cur.overlay?.className });
      return null;
    }
    let hass = freshHass(host);
    if (!hass) return null;
    const overlay = document.createElement('div');
    overlay.className = 'overlay';
    overlay.__host = host;
    const autoIds = o.automations?.length && !host.config?.cards?.[o.automations[0]]?.noAutoTab ? o.automations : null;
    const menu = o.menu ? '<button data-menu title="Options"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button>' : '';
    overlay.innerHTML = `<div class="popup" style="display:flex;flex-direction:column;${escH(o.style || '')}"><h2 style="flex:none"><span style="display:inline-flex;align-items:center">${escH(o.title)}<ha-icon data-ticon style="display:none;--mdc-icon-size:18px;margin-left:1rem"></ha-icon></span> <span class="hb">${menu}<button data-close title="Close"><ha-icon icon="mdi:close"></ha-icon></button></span></h2>`
      + (autoIds ? `<hcn-tabs type="main" style="flex:none" tabs="${escH(JSON.stringify(AUTO_TABS))}" active="settings"></hcn-tabs>` : '')
      + `<${o.tag} style="order:2;${escH(o.cardStyle || '')}"></${o.tag}>`
      + (o.power ? '<hcn-power hidden></hcn-power>' : '') + '</div>';
    const card = overlay.querySelector(o.tag);
    const paint = () => {
      if (o.titleIcon) {
        const ic = overlay.querySelector('[data-ticon]'), v = o.titleIcon(hass);
        ic.style.display = v ? '' : 'none';
        if (v) { ic.setAttribute('icon', v.icon); ic.title = v.title || ''; ic.style.color = v.on ? '#fff' : 'var(--fg-3,rgba(255,255,255,.45))'; }
      }
      if (o.power) {
        const w = overlay.querySelector('hcn-power'), on = o.power.on(hass);
        w.hidden = on == null;
        w.toggleAttribute('on', !!on);
      }
    };
    let tick = null, obs = null, navStyle = null;
    const ctx = {
      overlay, card, host,
      close: (fromHistory) => {
        if (MODALS.cur !== ctx) return;
        MODALS.cur = null;
        try { o.onClose?.(card); } catch (e) { console.warn('[hcn-ui] modal onClose', e); }
        clearInterval(tick);
        overlay.remove();
        navStyle?.remove();
        host.classList.remove('hcn-modal-open');
        host.__hcnModal = null;
        if (host.__hcnPrevZ !== undefined) { host.style.zIndex = host.__hcnPrevZ; delete host.__hcnPrevZ; }
        obs?.disconnect();
        if (!fromHistory && history.state?.hcnModal) { MODALS.selfBack = true; history.back(); }
      },
    };
    card.hass = hass;
    let autoEl = null;   // made when its tab is opened
    if (autoIds) overlay.querySelector('.popup > hcn-tabs').addEventListener('hcn-tab', (e) => {
      const on = e.detail.id === 'auto';
      e.currentTarget.setAttribute('active', e.detail.id);
      card.style.display = on ? 'none' : '';
      if (!on) { autoEl?.remove(); autoEl = null; return; }
      if (autoEl) return;
      autoEl = document.createElement('hcn-automations');
      autoEl.cards = host.config?.cards; autoEl.setAttribute('entities', JSON.stringify(autoIds)); autoEl.hass = hass;
      card.after(autoEl);
    });
    o.setup?.(card, hass, ctx);
    if (o.menu) window.__hcModalMenu?.(overlay, host, o.menu.entity, o.menu.cardKey);
    if (o.closeEvent) overlay.addEventListener(o.closeEvent, () => ctx.close());
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay || e.target.closest?.('[data-close]')) { ctx.close(); return; }
    });
    if (o.power) overlay.addEventListener('hcn-power', () => { const on = o.power.on(hass); if (on != null) o.power.set(hass, !on); });
    navStyle = document.createElement('style');
    navStyle.textContent = ':host(.hcn-modal-open) nav.nav,:host(.hcn-modal-open) .bnav{display:none!important}';
    host.shadowRoot.appendChild(navStyle);
    host.classList.add('hcn-modal-open');
    host.shadowRoot.appendChild(overlay);
    host.__hcnModal = o.key;
    overlay.style.zIndex = '9999';
    host.__hcnPrevZ = host.style.zIndex;
    host.style.zIndex = '9999';
    MODALS.cur = ctx;
    history.pushState({ ...(history.state || {}), hcnModal: o.key }, '');
    paint();
    tick = setInterval(() => {
      const h = freshHass(host);
      if (!h || h === hass) return;
      hass = h;
      card.hass = h;
      if (autoEl) autoEl.hass = h;
      paint();
      o.onTick?.(h);
    }, 250);
    obs = new MutationObserver(() => {
      if (MODALS.cur === ctx && !overlay.isConnected && host.shadowRoot) host.shadowRoot.appendChild(overlay);
    });
    obs.observe(host.shadowRoot, { childList: true });
    return ctx;
  };

  /* Modal slider tooltip (2026-12-16): pressing any range input inside a modal (.popup, also inside the modal cards'
   * own shadow roots) shows the value in a bubble on the handle, styled like the card slider knob while dragged
   * (white pill, big bold dark text) but growing UPWARD from the handle instead of sideways. Unit (%, °) is taken
   * from the value text next to the slider. One listener for every modal; nothing to wire per slider. */
  (() => {
    if (window.__hcnRangeTip) return; window.__hcnRangeTip = true;
    const HK = 30, THUMB = 22;
    let tip = null, inp = null, unit = '';
    const style = document.createElement('style');
    style.textContent = `.hcn-rtip{position:fixed;z-index:100000;pointer-events:none;box-sizing:border-box;transform:translateX(-50%);
      width:${THUMB}px;height:${THUMB}px;border-radius:999px;background:rgba(255,255,255,.9);color:#1d1d1f;
      display:grid;place-items:start center;padding-top:${Math.round(HK * .32)}px;font:800 ${Math.round(HK * 1.15)}px/1 "Hanken Grotesk",Roboto,system-ui,sans-serif;
      letter-spacing:-.04em;white-space:nowrap;overflow:hidden;box-shadow:0 4px 16px rgba(0,0,0,.35);opacity:0;
      transition:width .25s cubic-bezier(.2,.8,.2,1),height .25s cubic-bezier(.2,.8,.2,1),padding .25s,opacity .15s}
      .hcn-rtip.up{opacity:1;height:${Math.round(HK * 3.2 * .9 * .9 * .9)}px}   /* 10% less tall, twice (2026-12-16) */
      .hcn-rtip.hue{transition:width .25s cubic-bezier(.2,.8,.2,1),height .25s cubic-bezier(.2,.8,.2,1),opacity .15s;box-shadow:inset 0 0 0 3px rgba(255,255,255,.9),0 4px 16px rgba(0,0,0,.35)}`;
    document.head.appendChild(style);
    const inModal = (path) => path.some((n) => n?.classList?.contains?.('popup') || /-modal-card$|^hc-sexy-playlist-card$/.test(n?.localName || ''));
    const unitOf = (el) => {
      // own row (.prow / .cs), else the heading row right above the slider row (hot water: .mhead + .srow)
      const row = el.closest('.prow, .cs');
      const vEl = row ? row.querySelector('.val, b') : el.closest('.srow')?.previousElementSibling?.querySelector('.val, b');
      const v = vEl?.textContent || '';
      const m = /[°%]|\s?[a-zA-Z]{1,4}$/.exec(v.trim());
      return m ? m[0].trim() : '';
    };
    const fmt = (el) => {
      const step = parseFloat(el.step) || 1, v = parseFloat(el.value);
      const dec = String(step).includes('.') ? String(step).split('.')[1].length : 0;
      return isFinite(v) ? v.toFixed(dec) : el.value;   // number only: no unit (°, %)
    };
    const place = () => {
      if (!tip || !inp) return;
      const r = inp.getBoundingClientRect(), lo = parseFloat(inp.min) || 0, hi = parseFloat(inp.max), v = parseFloat(inp.value);
      const f = isFinite(hi) && hi > lo ? Math.max(0, Math.min(1, (v - lo) / (hi - lo))) : 0;
      tip.style.left = (r.left + THUMB / 2 + (r.width - THUMB) * f) + 'px';
      tip.style.bottom = (innerHeight - (r.top + r.height / 2 + THUMB / 2)) + 'px';
      if (inp.classList.contains('hue')) { tip.style.background = `hsl(${Math.round(v) || 0} 90% 55%)`; return; }   // colour slider: no text, the bubble is the picked colour
      if (inp.classList.contains('sat')) {   // saturation slider (2026-12-16): no text, the bubble is the gradient colour under the thumb (white -> --sat-c)
        const c = getComputedStyle(inp).getPropertyValue('--sat-c').trim() || '#f00';
        tip.style.background = `color-mix(in srgb, ${c} ${(f * 100).toFixed(1)}%, #fff)`; tip.textContent = ''; return;
      }
      if (tip.textContent !== fmt(inp)) { tip.textContent = fmt(inp); fit(); }
    };
    let W = Math.round(HK * 1.44), F = Math.round(HK * 1.15);
    const fit = () => {
      if (!tip) return;
      let f = F;
      tip.style.fontSize = f + 'px';
      while (f > 10 && tip.scrollWidth > W) { f -= 1; tip.style.fontSize = f + 'px'; }
    };
    const end = () => {
      removeEventListener('pointermove', place, true); removeEventListener('pointerup', end, true); removeEventListener('pointercancel', end, true);
      const t = tip; tip = null; inp = null;
      if (t) { t.classList.remove('up'); t.style.width = THUMB + 'px'; setTimeout(() => t.remove(), 260); }
    };
    addEventListener('pointerdown', (e) => {
      const path = e.composedPath(), el = path[0];
      if (!(el instanceof HTMLInputElement) || el.type !== 'range' || !inModal(path)) return;
      if (tip) end();
      inp = el; unit = unitOf(el);
      // fixed size for every slider (2026-12-16): no longer measured from whichever card knob is on screen, which made
      // the bubble differ between modals; base HK, width -10% then +10% then +10% again; text a bit smaller
      W = Math.round(HK * 1.44 * .9 * 1.1 * 1.1); F = Math.round(HK * 1.15 * .85);
      tip = document.createElement('div');
      tip.className = el.classList.contains('hue') || el.classList.contains('sat') ? 'hcn-rtip hue' : 'hcn-rtip';   // .hue look = colour bubble (hue + saturation)
      document.body.appendChild(tip);
      place();
      requestAnimationFrame(() => { if (!tip) return; tip.classList.add('up'); tip.style.width = W + 'px'; fit(); place(); });
      addEventListener('pointermove', place, true); addEventListener('pointerup', end, true); addEventListener('pointercancel', end, true);
    }, true);
    // value changes from the keyboard or the -/+ steps while held: keep the text current
    addEventListener('input', (e) => { if (tip && e.composedPath()[0] === inp) requestAnimationFrame(place); }, true);
  })();

  window.HcnUI = window.HcnUI || {};
  /* HcnUI.entityItems(hass, {domain, deviceClass, unit, filter, exclude}) -> [{id, label}] sorted by name: a live list of Home Assistant
     entities for hcn-select's `items` (devices, automations, scripts, ...). Re-run it when hass changes so new entities appear.
       el.items = HcnUI.entityItems(hass, { domain: 'automation' }) */
  window.HcnUI.entityItems = (hass, o = {}) => Object.values((hass && hass.states) || {})
    .filter(s => (!o.domain || s.entity_id.startsWith(o.domain + '.')) && (!o.deviceClass || s.attributes.device_class === o.deviceClass)
      && (!o.unit || s.attributes.unit_of_measurement === o.unit) && (!o.exclude || !o.exclude.test(s.entity_id)) && (!o.filter || o.filter(s)))
    .map(s => ({ id: s.entity_id, label: s.attributes.friendly_name || s.entity_id }))
    .sort((a, b) => a.label.localeCompare(b.label));
  window.HcnUI.modal = modal;
  Object.assign(window.HcnUI, { AUTO_TABS, settable, autoEntities, autoRows });
  /* reset(host): drop stale modal state (a tile tap is impossible while a real modal covers the screen, so a blocked open is always stale) */
  window.HcnUI.reset = (host) => {
    try { MODALS.cur?.close(true); } catch (e) { /* ignore */ }
    MODALS.cur = null; MODALS.selfBack = false;
    if (host) { host.__hcnModal = null; host.classList?.remove('hcn-modal-open'); if (host.__hcnPrevZ !== undefined) { host.style.zIndex = host.__hcnPrevZ; delete host.__hcnPrevZ; } }
  };
  window.HcnUI.ready = true;
})();
