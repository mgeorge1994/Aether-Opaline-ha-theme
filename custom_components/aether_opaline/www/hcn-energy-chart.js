// <hcn-energy-chart metric="gas|electricity" kind="day|month|year" .hass=...>
// Thin Aether Opaline-styled wrapper around "Statistics Graph Chart Card" (HACS). The card does the charting
// (bars or lines, date picker with prev/next + calendar) from HA's long-term statistics; this wrapper
// builds its config from the gas page's Total / Heating / Hot water filter and a Bars|Lines + Compare row.
(() => {
  const METRICS = {
    gas: { unit: "m³", eon: "eon_myline:gas_monthly", eonDaily: "eon_myline:gas_daily_avg", series: { heating: { label: "Heating", id: "sensor.boiler_heating_gas_consumption_today", color: "#ff8484" },
                                 dhw: { label: "Hot water", id: "sensor.boiler_dhw_gas_consumption_today", color: "#ffaf00" } } },
    electricity: { unit: "kWh", eon: "eon_myline:electricity_monthly", eonDaily: "eon_myline:electricity_daily_avg", series: { total: { label: "Consumption", id: "sensor.entryway_circuit_breaker_total_energy", color: "#ffffff" } } },
  };
  const KIND = {
    day: { title: "Daily usage", sub: "", group: "hour", hours: 24, word: "day" },
    month: { title: "Monthly usage", sub: "", group: "date", hours: 744, word: "month" },
    year: { title: "Yearly usage", sub: "", group: "month", hours: 8760, word: "year" },
  };
  const CMP_COLORS = ["#4fc3f7", "#81c784", "#ba68c8"];
  // distinct E.ON year colors (newest year first), then derivatives for older years
  const EON_SHADES = ["#ef5350", "#fdd835", "#fb8c00", "#5c6bc0", "#e65100", "#d81b60", "#00897b", "#8e24aa"]; // red, yellow, orange, indigo, dark orange, magenta, teal, purple

  // compare ghosts shift by whole calendar periods from the start of what is shown (exact for custom ranges too)
  const SHIFT = { year: "last_year", month: "last_month", day: "yesterday" };
  window.hcnEcSel = window.hcnEcSel || {};
  window.hcnEcSet = (metric, key) => { window.hcnEcSel[metric] = key; window.dispatchEvent(new CustomEvent("hcn-ec-sel", { detail: metric })); };

  const EVS = ["pointerdown", "mousedown", "touchstart"];
  class HcnEnergyChart extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._mode = "bars"; this._emode = "lines"; this._sel = new Set(); this._eon = true; this._card = null; this._sig = ""; this._tgl = false; this._pinL = false;
      this._onSel = e => { if (e.detail === this._metric) { this._apply(); this._legend(); } };
    }
    static get observedAttributes() { return ["metric", "kind"]; }
    attributeChangedCallback() { this._build(); }
    // optional fixed series (total|heating|dhw) via the `series` attribute; otherwise follows the page filter
    get _pick() { return this.getAttribute("series") || window.hcnEcSel[this._metric] || "total"; }
    get _metric() { return this.getAttribute("metric") || "gas"; }
    get _kind() { return this.getAttribute("kind") || "day"; }
    set hass(h) { const first = !this._hass; this._hass = h; if (this._card) this._card.hass = h; if (first) this._legend(); }
    connectedCallback() {
      window.addEventListener("hcn-ec-sel", this._onSel); this._build();
    }
    disconnectedCallback() { this._closeCal(); if (this._tipHost) { this._tipHost.remove(); this._tipHost = null; }  window.removeEventListener("hcn-ec-sel", this._onSel); if (this._ro) { removeEventListener("resize", this._ro); this._ro = null; } }

    // ---- compare: toggles for fixed periods (counted back from today); each chosen period earlier than the one shown
    // is drawn as a ghost n periods back. Periods are keys: year number, month index y*12+m, or day number.
    _key(d) {
      if (this._kind === "year") return d.getFullYear();
      if (this._kind === "month") return d.getFullYear() * 12 + d.getMonth();
      return Math.round(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
    }
    _keyDate(k) {
      if (this._kind === "year") return new Date(k, 0, 1);
      if (this._kind === "month") return new Date(Math.floor(k / 12), ((k % 12) + 12) % 12, 1);
      const u = new Date(k * 864e5); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate());
    }
    _startKey() { return this._key(this._anchor()); }
    _chipKeys() {
      const N = this._key(new Date()), S = this._startKey(), ks = new Set();
      for (let i = 1; i <= 3; i++) { ks.add(N - i); ks.add(S - i); }
      if (this._kind === "year") { const have = Object.keys(this._eonY || {}).map(Number).filter(v => v < N);
        for (let y = N - 1; ks.size < 6 && y >= Math.min(N - 4, ...have); y--) ks.add(y); }
      return [...ks].sort((a, b) => b - a);
    }
    _chipName(k) { return this._kind === "year" ? String(k) : this._fmtDate(this._keyDate(k)); }
    _backs() { // periods back shown besides the current one
      const S = this._startKey();
      return [...(this._sel || [])].filter(k => k < S).sort((a, b) => b - a).map(k => S - k);
    }
    // E.ON bills the whole meter, so it is only shown next to the full total (not when only Heating or Hot water is picked)
    _eonOn() {
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      return this._eon && this._kind === "year" && !!m.eon && (keys.length < 2 || this._pick === "total");
    }

    // E.ON (billed, monthly) totals per calendar year, from the imported statistics
    async _eonYears() {
      const m = METRICS[this._metric];
      if (!m.eon || !this._hass) return {};
      if (this._eonY && Date.now() - this._eonYAt < 6e5) return this._eonY;
      try {
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(2010, 0, 1).toISOString(),
          statistic_ids: [m.eon], period: "month", types: ["change"] });
        const out = {};
        for (const x of (r && r[m.eon]) || []) { const y = new Date(x.start).getFullYear(); if ((x.change || 0) > 0) out[y] = (out[y] || 0) + x.change; }
        this._eonY = out; this._eonYAt = Date.now();
      } catch (e) { this._eonY = this._eonY || {}; }
      return this._eonY;
    }
    _eonGhosts() { // how many years back (1..3) have E.ON data, relative to the year shown
      const Y = this._anchor().getFullYear(), have = this._eonY || {}, out = [];
      for (const n of this._backs()) if (have[Y - n]) out.push(n);
      return out;
    }

    _config() {
      const m = METRICS[this._metric], k = KIND[this._kind], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? this._pick : keys[0];
      const line = this._mode === "lines";
      let ents;
      if (sel === "total" && keys.length > 1)
        ents = [{ entity: m.series[keys[0]].id, ref_entity: m.series[keys[1]].id, ref_op: "add", name: "Total", color: "#ffffff" }];
      else ents = [{ entity: m.series[sel].id, name: m.series[sel].label, color: m.series[sel].color }];
      // year graph: "@n" stands for the year n back from the one shown (filled in by _fixTip), so the config does not
      // change on prev/next: a setConfig per navigation made the card jump back a year
      if (this._kind === "year") ents.forEach(e => { e.name = `${e.name} @0`; });
      const backs = this._backs(), vis = backs.map((n, i) => [n, i]).filter(([n]) => !this._hidden("b" + n));
      const compare = vis.map(([n, i]) => ({
        period: SHIFT[this._kind], periods_back: n, color: CMP_COLORS[i], opacity: 1, line_style: "solid",
        label: this._kind === "year" ? `@${n}` : this._chipName(this._startKey() - n), show_in_legend: false, show_in_compact_legend: false }));
      ents = ents.map(e => Object.assign(e, {
        aggregate_func: "change", graph_type: line ? "line" : "bar", unit: m.unit, show_state: false,
        show_fill: false, line_width: 2.5, show_points: this._kind !== "day",
        show_in_legend: false, compare: compare.length ? compare : undefined }));
      if (this._hidden("b0")) ents.forEach(e => { if (compare.length) Object.assign(e, { color: "rgba(0,0,0,0)", show_points: false, line_width: 0 }); else e.enabled = false; });
      if (this._eonOn()) { // year graph: E.ON as lines, every earlier E.ON year as its own shade (burgundy -> orange)
        const ghosts = this._eonGhosts().filter(n => !this._hidden("e" + n)).map(n => ({ period: SHIFT.year, periods_back: n, color: EON_SHADES[Math.min(n, 3)], opacity: 1, line_style: "solid",
          line_width: 2.5, show_points: true, label: `@${n}`, show_in_legend: false, show_in_compact_legend: false }));
        ents.push({ entity: "", statistic_id: m.eon, name: "E.ON @0", color: EON_SHADES[0], unit: m.unit, aggregate_func: "change", graph_type: this._emode === "lines" ? "line" : "bar",
          group_by: "month", show_state: false, show_in_legend: false, show_fill: false, line_width: 2.5, show_points: true, compare: ghosts.length ? ghosts : undefined });
        if (this._hidden("e0")) { const e = ents[ents.length - 1]; if (ghosts.length) Object.assign(e, { color: "rgba(0,0,0,0)", show_points: false, line_width: 0 }); else e.enabled = false; }
      }
      return {
        type: "custom:statistics-graph-chart-card", entities: ents,
        group_by: k.group, hours_to_show: k.hours, graph_start: this._kind,
        show_date_picker: true, date_picker_modes: [this._kind],
        date_picker_nav_position: "right", date_picker_shortcuts_position: "right", date_picker_position: "top",
        show_legend: false, height: 200, bar_corner_radius: 3,
        card_shadow: false, card_border: false, card_background_color: "transparent", card_padding: "0",
      };
    }

    async _build() {
      if (!this.isConnected) return;
      const k = KIND[this._kind];
      this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="chart"><h3><span>${k.title}<b>${k.sub}</b></span></h3>
        <div class="host"></div><div class="lgd"></div><div class="tb"></div></div>`;
      this._card = null; this._sig = ""; this._tgl = false; this._pinL = false;
      this._pin = { mode: this._kind, offset: 0, customStart: null, customEnd: null };
      this._renderBar();
      try {
        await customElements.whenDefined("statistics-graph-chart-card");
      } catch (e) { return; }
      this._card = document.createElement("statistics-graph-chart-card");
      if (this._kind === "year") this._debug(this._card); // TEMP: year nav flicker diagnostics
      this.shadowRoot.querySelector(".host").appendChild(this._card);
      this._apply();
      this._skin(0);
      this._legend();
      setTimeout(() => this._alignDp(), 300);
      this._watchLabel();
      setTimeout(() => { const r = this._card && this._card.shadowRoot; if (r) this._gatePrev(r); }, 250);
    }

    // restyle the embedded card from outside: adoptedStyleSheets survive its re-renders
    _skin(n) {
      if (this._kind === "year" && this._card && this._card.shadowRoot && !this._tgl) {
        this._tgl = true;
        this._card.shadowRoot.addEventListener("click", e => {
          if (!e.composedPath().some(x => x.classList && x.classList.contains("sgc-dp-toggle"))) return;
          e.stopPropagation(); e.preventDefault();
          this._toggleCal();
        }, true);
      }
      const root = this._card && this._card.shadowRoot;
      if (!root) { if (n < 40) setTimeout(() => this._skin(n + 1), 100); return; }
      if (!this._pinL) {
        this._pinL = true;
        root.addEventListener("click", () => setTimeout(() => { const st = this._state(); if (st) this._pin = st; }, 0), true);
      }
      try { const sh = new CSSStyleSheet(); sh.replaceSync(SKIN); root.adoptedStyleSheets = [...root.adoptedStyleSheets, sh]; }
      catch (e) { const st = document.createElement("style"); st.textContent = SKIN; root.appendChild(st); }
    }

    // ---- legend: period names (Monday / December / 2026) read from the card's own date picker label ----
    _lang() { return (this._hass && this._hass.language) || undefined; }
    _custom() { const c = this._card; return c && c._dpMode === "custom" && c._dpCustomStart && c._dpCustomEnd ? [new Date(c._dpCustomStart), new Date(c._dpCustomEnd)] : null; }
    _anchor() { // start of what is shown, from the card's picker state (label text only as a fallback)
      const c = this._card, now = new Date(), cu = this._custom();
      if (cu) return cu[0];
      if (c && c._dpMode === this._kind && typeof c._dpOffset === "number") {
        const o = c._dpOffset; if (!o) return now;
        if (this._kind === "year") return new Date(now.getFullYear() + o, 0, 1);
        if (this._kind === "month") return new Date(now.getFullYear(), now.getMonth() + o, 1);
        return new Date(now.getFullYear(), now.getMonth(), now.getDate() + o);
      }
      const root = c && c.shadowRoot, el = root && root.querySelector(".sgc-dp-label");
      return this._anchorOf(((el && (el.dataset.orig || el.textContent)) || "").trim());
    }
    _anchorOf(text) {
      const now = new Date(), lang = this._lang();
      if (!text || /today|vandaag|azi|heute|hoy|aujourd/i.test(text)) return now;
      if (/yesterday|ieri/i.test(text)) return new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
      const names = []; // month names in English + the UI language, long and short
      for (const l of ["en", lang].filter(Boolean)) for (let i = 0; i < 12; i++)
        for (const f of ["long", "short"]) names.push([new Date(2000, i, 1).toLocaleString(l, { month: f }).toLowerCase().replace(/\.$/, ""), i]);
      const low = text.toLowerCase(); let mi = -1, best = 0;
      for (const [n, i] of names) if (n.length >= 3 && low.includes(n) && n.length > best) { mi = i; best = n.length; }
      const ym = text.match(/\b(20\d\d)\b/), dm = text.replace(/20\d\d/, "").match(/\b(\d{1,2})\b/);
      let y = ym ? +ym[1] : now.getFullYear();
      if (this._kind === "year") return ym ? new Date(y, 0, 1) : now;
      if (mi < 0) { const t = Date.parse(text); return isNaN(t) ? now : new Date(t); }
      if (this._kind === "month") return new Date(y, mi, 1);
      const d = dm ? +dm[1] : now.getDate(), r = new Date(y, mi, d);
      if (!ym && r > now) r.setFullYear(y - 1);
      return r;
    }
    _names() {
      const a = this._anchor(), lang = this._lang(), out = [];
      const cu = this._custom();
      for (const n of [0, ...this._backs()]) {
        if (cu) { out.push(n ? this._chipName(this._startKey() - n) : this._rangeLabel(cu)); continue; }
        const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
        if (this._kind === "day") { d.setDate(d.getDate() - n); out.push(d.toLocaleDateString(lang, { weekday: "long" })); }
        else if (this._kind === "month") { d.setDate(1); d.setMonth(d.getMonth() - n); out.push(d.toLocaleDateString(lang, { month: "short" })); }
        else out.push(String(d.getFullYear() - n));
      }
      // year graph: name the source like the E.ON entries, e.g. "Boiler (2026)" next to "E.ON (2026)"
      if (this._kind === "year") { const src = this._metric === "gas" ? "Boiler" : "Local"; return out.map(t => `${src} (${t})`); }
      return out;
    }
    _range(n) { // [start, end, statistics period] of the period shown, n periods back
      const cu = this._custom();
      if (cu) { const sh = d => { const x = new Date(d); if (this._kind === "year") x.setFullYear(x.getFullYear() - n); else if (this._kind === "month") x.setMonth(x.getMonth() - n); else x.setDate(x.getDate() - n); return x; };
        return [sh(cu[0]), sh(cu[1]), this._kind === "year" ? "month" : "day"]; }
      const a = this._anchor(), y = a.getFullYear(), mo = a.getMonth(), d = a.getDate();
      if (this._kind === "day") return [new Date(y, mo, d - n), new Date(y, mo, d - n + 1), "day"];
      if (this._kind === "month") return [new Date(y, mo - n, 1), new Date(y, mo - n + 1, 1), "day"];
      return [new Date(y - n, 0, 1), new Date(y - n + 1, 0, 1), "month"];
    }
    async _total(n, ids) {
      const [st, en, per] = this._range(n), key = `${ids.join()}|${st.getTime()}|${en.getTime()}`;
      this._tc = this._tc || {};
      const hit = this._tc[key];
      const fresh = hit && (en < new Date() ? true : Date.now() - hit.at < 6e4);
      if (fresh) return hit.v;
      try {
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: st.toISOString(), end_time: en.toISOString(),
          statistic_ids: ids, period: per, types: ["change"] });
        const v = ids.reduce((t, id) => t + ((r && r[id]) || []).reduce((x, row) => x + (row.change || 0), 0), 0);
        this._tc[key] = { v, at: Date.now() };
        return v;
      } catch (e) { return null; }
    }
    _hidden(k) { return !!(this._hid && this._hid.has(k)) || (k[0] === "b" && this._bv && this._bv[+k.slice(1)] === 0); }
    async _legend() {
      const el = this.shadowRoot.querySelector(".lgd");
      if (!el) return;
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? this._pick : keys[0];
      const base = sel === "total" ? "#ffffff" : m.series[sel].color, cols = [base, ...CMP_COLORS];
      const ids = sel === "total" ? keys.map(k => m.series[k].id) : [m.series[sel].id];
      const ns = [0, ...this._backs()], names = this._names(), token = (this._lgTok = (this._lgTok || 0) + 1);
      const fmt = v => (Math.round(v * 10) / 10).toLocaleString(this._lang(), { maximumFractionDigits: 1 });
      const Y = this._anchor().getFullYear();
      const draw = (vals, eon) => {
        let h = ns.map((n, i) => (vals && vals[i] === 0) ? "" : `<span class="tg ${this._hid && this._hid.has("b" + n) ? "off" : ""}" data-k="b${n}"><i style="background:${cols[i]}"></i>${names[i]}${vals && vals[i] != null ? ` <em>${fmt(vals[i])} ${m.unit}</em>` : ""}</span>`).join("");
        if (eon && this._eonOn())
          h += ns.filter(n => eon[Y - n]).map(n => `<span class="tg ${this._hid && this._hid.has("e" + n) ? "off" : ""}" data-k="e${n}"><i style="background:${EON_SHADES[Math.min(n, 3)]}"></i>E.ON (${Y - n}) <em>${fmt(eon[Y - n])} ${m.unit}</em></span>`).join("");
        el.innerHTML = h;
        el.querySelectorAll("[data-k]").forEach(x => x.onclick = () => {
          this._hid = this._hid || new Set(); const k = x.dataset.k;
          this._hid.has(k) ? this._hid.delete(k) : this._hid.add(k);
          this._apply(); this._legend(); });
      };
      draw(null, null);
      if (!this._hass) return;
      const [vals, eon] = await Promise.all([Promise.all(ns.map(n => this._total(n, ids))), this._eonYears()]);
      if (token !== this._lgTok) return;
      this._bv = {}; ns.forEach((n, i) => { this._bv[n] = vals[i]; });
      draw(vals, eon);
      const bsig = this._kind + this._anchor().getTime() + [...this._sel].join();
      if (this._bsig !== bsig || this._kind === "year") { this._bsig = bsig; this._renderBar(); }
      this._apply(); // zero-value / hidden series drop out of the graph
    }
    // graph tooltip: Aether Opaline masks the page scroller (top fade), which keeps any backdrop-filter inside the page from blurring
    // what is behind it. So the card's tooltip stays hidden in place and a copy is drawn on <body>, like the calendar modal.
    _syncTip(root) {
      const t = root.querySelector(".sgc-tooltip"), shown = t && t.isConnected && t.style.display !== "none" && t.childNodes.length;
      if (!shown) { if (this._tipHost) this._tipHost.style.display = "none"; return; }
      if (!this._tipHost || !this._tipHost.isConnected) {
        const host = document.createElement("div"), sr = host.attachShadow({ mode: "open" });
        let css = [...root.querySelectorAll("style")].map(x => x.textContent).join("\n");
        try { css += [...root.adoptedStyleSheets].map(sh => [...sh.cssRules].map(r => r.cssText).join("\n")).join("\n"); } catch (e) {}
        const st = document.createElement("style");
        st.textContent = css + `\n.sgc-tooltip{visibility:visible!important;${MODAL}border-radius:14px!important;text-shadow:none}`;
        sr.appendChild(st);
        host.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483001;pointer-events:none;font-family:${getComputedStyle(this).fontFamily}`;
        document.body.appendChild(host); this._tipHost = host;
      }
      const host = this._tipHost, sr = host.shadowRoot, r = t.getBoundingClientRect(), c = t.cloneNode(true);
      c.setAttribute("style", `${t.getAttribute("style") || ""};position:fixed;left:${r.left}px;top:${r.top}px;right:auto;bottom:auto;transform:none;margin:0;box-sizing:border-box;width:${r.width}px;display:block`);
      const old = sr.querySelector(".sgc-tooltip"); old ? old.replaceWith(c) : sr.appendChild(c);
      host.style.display = "";
    }
    // day / month graphs: the card's own calendar panel stays (hidden) as the source of truth; a copy of it is shown
    // on <body> in the same modal look as the year calendar, and clicks on the copy are replayed on the original
    _syncMirror(root) {
      const panel = root.querySelector(".sgc-dp-panel"), open = !!(panel && panel.getBoundingClientRect().width);
      if (this._kind === "year") return;
      if (!open) { if (this._pop && this._mirror) this._closeCal(true); return; }
      if (!this._pop) { this._toggleCal(true); }
      else if (this._mirror) this._drawMirror(panel);
    }
    _drawMirror(panel) {
      const p = this._pop && this._pop.shadowRoot.querySelector(".mcal");
      if (!p || this._mhtml === panel.innerHTML) return;
      this._mhtml = panel.innerHTML; p.innerHTML = panel.innerHTML;
      const path = el => { const out = []; for (let n = el; n && n !== p; n = n.parentNode) out.unshift([...n.parentNode.children].indexOf(n)); return out; };
      const orig = el => { let n = panel; for (const i of path(el)) n = n && n.children[i]; return n; };
      p.onclick = e => { const t = e.target.closest("*"), o = orig(t); if (o) { e.stopPropagation(); o.click(); } };
      p.onchange = e => { const o = orig(e.target); if (o) { o.value = e.target.value; o.dispatchEvent(new Event("change", { bubbles: true })); } };
      this._place && this._place();
    }
        // year graph tooltip: header = month only; ghost rows "Total 2026 (2025)" -> "Total 2025"
    // day / month graphs compared with earlier periods: the title spans all dates in the tooltip (a range), not just one
    _fixTipRange(root) {
      const backs = this._backs(); if (!backs.length) return;
      const a = this._anchor(), lang = this._lang(), far = Math.max(...backs);
      root.querySelectorAll(".sgc-tooltip .sgc-tt-time").forEach(el => {
        if (el.dataset.fx && el.dataset.fx === el.textContent) return;
        const t = el.textContent, tm = t.match(/(\d{1,2}):(\d\d)(?::\d\d)?\s*([AaPp][Mm])?/);
        let out;
        if (this._kind === "day") {
          const d0 = new Date(a.getFullYear(), a.getMonth(), a.getDate() - far), f = this._fmtRange.bind(this), y = d0.getFullYear() !== a.getFullYear();
          let tt = "";
          if (tm) { const h = +tm[1], pm = tm[3] ? /p/i.test(tm[3]) : h >= 12; tt = ` · ${h % 12 || 12}${tm[2] === "00" ? "" : ":" + tm[2]}${pm ? "pm" : "am"}`; }
          out = `${f(d0, y)} – ${f(a, y)}${tt}`;
        } else {
          const dm = t.replace(/\d{1,2}:\d\d/, "").match(/\b(\d{1,2})\b/);
          if (!dm) return;
          const day = +dm[1], d0 = new Date(a.getFullYear(), a.getMonth() - far, day), d1 = new Date(a.getFullYear(), a.getMonth(), day);
          const y = d0.getFullYear() !== d1.getFullYear(), f = d => d.toLocaleDateString(lang, { day: "numeric", month: "short", year: y || d.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined }).replace(/\./g, "");
          out = `${f(d0)} – ${f(d1)}`;
        }
        el.dataset.fx = out; el.textContent = out;
      });
    }
    _fixTip(root) {
      if (this._kind === "day") { // x axis hours: 9am, 11am, 12pm (no ":00")
        root.querySelectorAll(".sgc-axis-label").forEach(el => {
          const m = el.textContent.trim().match(/^(\d{1,2}):(\d\d)(?::\d\d)?\s*([AaPp][Mm])?$/);
          if (!m) return;
          let h = +m[1]; const mi = m[2], pm = m[3] ? /p/i.test(m[3]) : h >= 12;
          h = h % 12 || 12;
          const t = `${h}${mi === "00" ? "" : ":" + mi}${pm ? "pm" : "am"}`;
          if (el.textContent !== t) el.textContent = t;
        });
        this._fixTipRange(root);
        return;
      }
      if (this._kind !== "year") { this._fixTipRange(root); return; }
      root.querySelectorAll(".sgc-tooltip .sgc-tt-time").forEach(el => {
        const t = el.textContent, n = t.replace(/\s*\b20\d\d\b\s*/g, " ").trim();
        if (n && n !== t) el.textContent = n;
      });
      const Y = this._anchor().getFullYear();
      root.querySelectorAll(".sgc-tooltip .sgc-tt-name").forEach(el => {
        if (/@\d/.test(el.textContent)) el.textContent = el.textContent.replace(/@(\d+)/g, (_, n) => String(Y - +n));
        const t = el.textContent, m = t.match(/^(.*?)\s*\b20\d\d\b\s*\((20\d\d)\)\s*$/);
        if (m) el.textContent = `${m[1]} ${m[2]}`.trim();
      });
    }
    // the date label above the graph: Today / Yesterday / Mon, 20 Oct (year only when it differs); same for months and years
    _fmtDate(d) {
      const now = new Date(), lang = this._lang(), y = d.getFullYear() !== now.getFullYear(), day0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      let t;
      if (this._kind === "day") {
        const n = Math.round((day0 - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
        if (n === 0) return "Today"; if (n === 1) return "Yesterday";
        t = d.toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short", year: y ? "numeric" : undefined });
      } else if (this._kind === "month") {
        const n = (now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth();
        if (n === 0) return "This month"; if (n === 1) return "Last month";
        t = d.toLocaleDateString(lang, { month: "long", year: y ? "numeric" : undefined });
      } else {
        const n = now.getFullYear() - d.getFullYear();
        if (n === 0) return "This year"; if (n === 1) return "Last year";
        t = String(d.getFullYear());
      }
      return t.replace(/\./g, "");
    }
    _fixLabel(root) {
      const el = root.querySelector(".sgc-dp-label");
      if (!el || (el.dataset.nw && el.dataset.nw === el.textContent)) { this._gatePrev(root); return; }
      const orig = el.textContent.trim(); if (!orig) return;
      let out = null;
      const cu = this._custom();
      if (cu) out = this._rangeLabel(cu);
      const rg = !out && orig.match(/^(.+?)\s+(?:[–—-]|to)\s+(.+)$/);
      if (rg && !/^\d{4}$/.test(orig)) { // a custom range picked in the calendar
        const a = this._anchorOf(rg[1]), b = this._anchorOf(rg[2]), now = new Date();
        if (!isNaN(a) && !isNaN(b) && (a.toDateString() !== now.toDateString() || b.toDateString() !== now.toDateString())) {
          const f = d => this._fmtRange(d, a.getFullYear() !== b.getFullYear());
          out = `${f(a)} – ${f(b)}`;
        }
      }
      if (!out) out = this._fmtDate(this._anchorOf(orig));
      el.dataset.orig = orig; el.dataset.nw = out; el.textContent = out;
      this._gatePrev(root);
    }
    _rangeLabel([a, b]) { // May 2025 – May 2026 (year graph), 3 Nov – 20 Nov (month graph), Mon 3 Nov – Fri 7 Nov (day graph)
      const e = new Date(b.getTime() - 1), lang = this._lang();
      if (this._kind === "day") { const y = a.getFullYear() !== e.getFullYear(); return `${this._fmtRange(a, y)} – ${this._fmtRange(e, y)}`; }
      const y = a.getFullYear() !== e.getFullYear() || a.getFullYear() !== new Date().getFullYear();
      const f = d => d.toLocaleDateString(lang, this._kind === "year" ? { month: "short", year: "numeric" } : { day: "numeric", month: "short", year: y ? "numeric" : undefined }).replace(/\./g, "");
      return `${f(a)} – ${f(e)}`;
    }
    async _hasDataFor(n) {
      // E.ON yearly total is available without querying HA statistics
      if (this._kind === "year") {
        const Y = this._anchor().getFullYear(), ey = await this._eonYears();
        if (ey[Y - n]) return true;
      }
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? this._pick : keys[0];
      const ids = sel === "total" ? keys.map(k => m.series[k].id) : [m.series[sel].id];
      const v = await this._total(n, ids);
      return v != null && Math.abs(v) > 0.0001;
    }
    async _gatePrev(root) {
      const btn = root && root.querySelector(".sgc-dp-prev");
      if (!btn || !this._hass) return;
      const a = this._anchor();
      const sig = this._kind + "|" + this._metric + "|" + this._pick + "|" + a.toISOString().slice(0, 10);
      if (this._pgSig === sig) return;
      this._pgSig = sig;
      const token = (this._pgTok = (this._pgTok || 0) + 1);
      let has = true;
      try { has = await this._hasDataFor(1); } catch (e) { has = true; }
      if (token !== this._pgTok || !btn.isConnected) return;
      btn.disabled = !has;
      btn.style.opacity = has ? "" : "0.25";
      btn.style.cursor = has ? "" : "default";
      btn.title = has ? "" : "No earlier data";
    }
    _fmtRange(d, forceYear) { // dates inside a range are always dated (no Today / Yesterday)
      const lang = this._lang(), y = forceYear || d.getFullYear() !== new Date().getFullYear();
      const o = this._kind === "year" ? { year: "numeric" } : this._kind === "month" ? { month: "short", year: y ? "numeric" : undefined } : { weekday: "short", day: "numeric", month: "short", year: y ? "numeric" : undefined };
      return d.toLocaleDateString(lang, o).replace(/\./g, "");
    }
    _watchLabel() {
      const root = this._card && this._card.shadowRoot;
      if (!root) { if ((this._wn = (this._wn || 0) + 1) < 40) setTimeout(() => this._watchLabel(), 100); return; }
      if (this._mo) this._mo.disconnect();
      this._mo = new MutationObserver(() => { clearTimeout(this._lt); this._lt = setTimeout(() => { this._legend(); this._gatePrev(root); this._alignDp(); this._tightY(root); }, 60); });
      this._mo.observe(root, { subtree: true, childList: true, characterData: true });
      if (this._to) this._to.disconnect();
      this._to = new MutationObserver(() => { this._fixLabel(root); this._fixTip(root); this._syncTip(root); this._syncMirror(root); });
      this._fixLabel(root);
      this._to.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ["class", "style", "hidden", "open"] });
    }

    // phones: the card reserves a fixed y-axis gutter (min 32px, labels right-aligned) on top of .chart's padding;
    // pull the plot left so the widest y label lines up with the card's padding (12px on all sides)
    _tightY(root) {
      const host = this.shadowRoot.querySelector(".host"), box = this.shadowRoot.querySelector(".chart");
      if (!host || !box) return;
      const mobile = matchMedia("(max-width:900px) and (not ((orientation:landscape) and (max-height:600px)))").matches;
      if (!mobile) { if (host.style.marginLeft) host.style.marginLeft = ""; return; }
      let left = Infinity;
      root.querySelectorAll(".sgc-y-label").forEach(t => { const r = t.getBoundingClientRect(); if (r.width) left = Math.min(left, r.left); });
      if (!isFinite(left)) return;
      const edge = box.getBoundingClientRect().left + box.clientLeft + (parseFloat(getComputedStyle(box).paddingLeft) || 0);
      const cur = parseFloat(host.style.marginLeft) || 0, next = Math.min(0, Math.round(cur - (left - edge)));
      if (Math.abs(next - cur) >= 1) host.style.marginLeft = next + "px";
      if (!this._ro) { this._ro = () => { this._alignDp(); this._tightY(root); }; addEventListener("resize", this._ro); }
    }
    // the card's date picker (Today / This month / This year + calendar) stays where the card draws it (right side of its
    // top row); the card is pulled up so that row's middle meets the title row's middle. h3 is full width and lets clicks
    // through, so the picker under its right half still works
    _alignDp() {
      const c = this._card, root = c && c.shadowRoot, dp = root && root.querySelector(".sgc-dp"), h = this.shadowRoot.querySelector("h3"),
        host = this.shadowRoot.querySelector(".host");
      if (!dp || !h || !host) return;
      const dr = dp.getBoundingClientRect(); if (!dr.height) return;
      const hr = h.getBoundingClientRect(), cur = parseFloat(host.style.marginTop) || 0;
      const next = Math.round(cur + (hr.top + hr.height / 2) - (dr.top + dr.height / 2));
      if (Math.abs(next - cur) >= 1) host.style.marginTop = next + "px";
    }

    // TEMP diagnostics for the year graph jumping back after next: logs every picker offset change (with the caller)
    // and every setConfig to the Home Assistant log (logger hcn_ec_debug). Remove once fixed.
    _dlog(msg) {
      this._dn = (this._dn || 0) + 1;
      if (this._dn > 150 || !this._hass) return;
      const t = new Date().toISOString().slice(11, 23);
      try { this._hass.callService("system_log", "write", { message: `[${this._metric}] ${t} ${msg}`, level: "warning", logger: "hcn_ec_debug" }); } catch (e) {}
    }
    _debug(c) {
      this._iid = this._iid || Math.random().toString(36).slice(2, 6);
      let v = c._dpOffset;
      Object.defineProperty(c, "_dpOffset", { configurable: true, get: () => v, set: x => {
        if (x !== v) {
          const st = (new Error().stack || "").split("\n").slice(2, 7).map(l => l.trim().replace(/https?:\/\/[^/]+/g, "").replace(/\?[^:]*:/, ":")).join(" | ");
          this._dlog(`#${this._iid} offset ${v} -> ${x} pin=${JSON.stringify(this._pin)} :: ${st}`);
        }
        v = x;
      } });
      const sc = c.setConfig.bind(c);
      c.setConfig = cfg => {
        const b = v; sc(cfg);
        let ls = null; try { ls = localStorage.getItem(c._dpStoreKey()); } catch (e) {}
        this._dlog(`#${this._iid} setConfig offset ${b} -> ${v} ls=${ls} names=${(cfg.entities || []).map(e => e.name).join(",")} backs=${JSON.stringify(this._backs())}`);
      };
      const uh = c._updateHistory && c._updateHistory.bind(c);
      if (uh) c._updateHistory = async (...a) => {
        const r = await uh(...a), w = c._window, f = d => d ? new Date(d).toISOString().slice(0, 10) : "?";
        const g = (c._entities || []).filter(e => e && e._compareOf != null).map(e => `${e.statistic_id || e.entity}@${Math.round((e.offset || 0) / 24)}d`);
        this._dlog(`#${this._iid} update offset=${v} window=${f(w && w.start)}..${f(w && w.end)} ghosts=[${g.join(", ")}] anchor=${this._anchor().getFullYear()} backs=${JSON.stringify(this._backs())}`);
        return r;
      };
      const root = () => c.shadowRoot;
      const hook = () => { const r = root(); if (!r) return setTimeout(hook, 100);
        r.addEventListener("click", e => { const b = e.composedPath().find(x => x.classList && (x.classList.contains("sgc-dp-prev") || x.classList.contains("sgc-dp-next")));
          if (b) this._dlog(`#${this._iid} click ${b.className} offset=${v}`); }, true); };
      hook();
    }

    // the card's setConfig restores the picker state from localStorage, which every copy of the same graph shares (and
    // writes on each prev/next), so the period shown is kept here per graph and put back right after setConfig
    // (the card renders and fetches on a later microtask, so nothing is drawn with the restored value)
    _state() {
      const c = this._card; if (!c || typeof c._dpOffset !== "number" || !c._dpMode) return null;
      const iso = d => d ? new Date(d).toISOString() : null;
      return { mode: c._dpMode, offset: c._dpOffset, customStart: iso(c._dpCustomStart), customEnd: iso(c._dpCustomEnd) };
    }
    _repin() {
      const c = this._card, p = this._pin, st = this._state();
      if (!p || !st || JSON.stringify(p) === JSON.stringify(st)) return;
      c._dpMode = p.mode; c._dpOffset = p.offset; c._dpCustomStart = p.customStart ? new Date(p.customStart) : null; c._dpCustomEnd = p.customEnd ? new Date(p.customEnd) : null;
    }
    _setPicker(p) { // move the card to a picker state (and keep it there across setConfig)
      const c = this._card; if (!c) return;
      this._pin = p; this._repin();
      try { c._resetDrill && c._resetDrill(); c._persistDatePicker && c._persistDatePicker(); } catch (e) {}
      c._scheduleUpdate && c._scheduleUpdate(); c._scheduleRender && c._scheduleRender();
    }

    _apply() {
      if (!this._card) return;
      const cfg = this._config(), sig = JSON.stringify(cfg);
      if (sig === this._sig) return;
      this._sig = sig;
      const c = this._card;
      // setConfig sets the card up (live updates, window) from the offset it finds in localStorage: hand it ours
      if (this._pin && c._instanceKey && typeof c._dpStoreKey === "function")
        try { localStorage.setItem(c._dpStoreKey(), JSON.stringify(this._pin)); } catch (e) {}
      c.setConfig(cfg);
      this._repin();
      if (this._hass) this._card.hass = this._hass;
    }

    // month calendar for the year graph: click a first and a last month, every month (and year) in between is selected
    // the popup lives on <body> (own shadow root, position:fixed) so no card or stacking context can cover it
    _toggleCal(mirror) {
      if (this._pop && this._pop.isConnected) return this._closeCal();
      this._mirror = !!mirror; this._mhtml = null;
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;z-index:2147483000;left:0;top:0;width:0;height:0";
      ["pointerdown", "mousedown", "touchstart", "click"].forEach(t => host.addEventListener(t, e => e.stopPropagation()));   // keep the card's own outside-click logic out of it
      const sr = host.attachShadow({ mode: "open" });
      sr.innerHTML = `<style>${CAL_CSS}</style><div class="bd"></div><div class="mcal"></div>`;
      sr.querySelector(".bd").onpointerdown = e => { e.preventDefault(); this._closeCal(); };
      document.body.appendChild(host); this._pop = host; this._cy = null;
      this._place = () => {
        const c = this.shadowRoot.querySelector(".chart"), p = sr.querySelector(".mcal");
        if (!c || !p) return;
        const dp = this._card && this._card.shadowRoot && this._card.shadowRoot.querySelector(".sgc-dp"), r = c.getBoundingClientRect(), d = dp ? dp.getBoundingClientRect() : null;
        const narrow = innerWidth <= 640, w = narrow ? r.width - 40 : Math.max(260, r.width / 2);
        p.style.cssText = `left:${narrow ? r.left + 20 : r.right - 20 - w}px;top:${(d && d.height ? d.bottom : r.top + 64) + 6}px;width:${w}px`;
      };
      this._out = e => { const path = e.composedPath(); if (!path.includes(host) && !path.some(x => x.classList && x.classList.contains("sgc-dp-toggle"))) this._closeCal(); };
      this._esc = e => { if (e.key === "Escape") this._closeCal(); }; addEventListener("keydown", this._esc, true);
      setTimeout(() => EVS.forEach(t => window.addEventListener(t, this._out, true)), 0);
      addEventListener("resize", this._place); addEventListener("scroll", this._place, true);
      if (mirror) { const pn = this._card.shadowRoot.querySelector(".sgc-dp-panel"); this._place(); if (pn) this._drawMirror(pn); } else this._drawCal();
    }
    _closeCal(fromPanel) {
      const wasMirror = this._mirror; this._mirror = false;
      if (this._pop) this._pop.remove(); this._pop = null;
      if (wasMirror && !fromPanel) { const root = this._card && this._card.shadowRoot, t = root && root.querySelector(".sgc-dp-toggle"); if (t && (root.querySelector(".sgc-dp-panel") || document.body).getBoundingClientRect().width && root.querySelector(".sgc-dp-panel")) t.click(); }
      removeEventListener("keydown", this._esc, true); EVS.forEach(t => window.removeEventListener(t, this._out, true)); removeEventListener("resize", this._place); removeEventListener("scroll", this._place, true);
    }
    _drawCal() {
      const p = this._pop && this._pop.shadowRoot.querySelector(".mcal");
      if (!p) return;
      const sgcRoot = this._card && this._card.shadowRoot, arrow = c => { const b = sgcRoot && sgcRoot.querySelector(c); return b ? b.innerHTML : (c.includes("prev") ? "&#8249;" : "&#8250;"); };
      const Y = this._anchor().getFullYear(), have = this._eonY || {}, lang = this._lang();
      const y0 = Math.min(Y - 3, ...Object.keys(have).map(Number)), rs = this._rs, re = this._re;
      const lo = rs == null ? null : Math.min(rs, re), hi = rs == null ? null : Math.max(rs, re);
      const NY = new Date().getFullYear(), cy = this._cy = Math.max(y0, Math.min(NY, this._cy || Y));
      let h = `<div class="cal-header"><button class="cal-nav" data-d="-1" ${cy <= y0 ? "disabled" : ""}>&#9664;</button><span class="cal-title">${cy}</span><button class="cal-nav" data-d="1" ${cy >= NY ? "disabled" : ""}>&#9654;</button></div><div class="cal-grid">`;
      for (let m = 0; m < 12; m++) {
        const i = cy * 12 + m, on = lo != null && i >= lo && i <= hi, end = on && (i === lo || i === hi);
        h += `<div class="cal-day ${on ? (end ? "sel" : "rng") : ""}" data-i="${i}">${new Date(2000, m, 1).toLocaleString(lang, { month: "short" }).replace(/\.$/, "")}</div>`;
      }
      p.innerHTML = h + `</div><div class="cal-hint">${rs == null || !this._pend ? "Select the first month" : "Select the last month"}<span data-clr="1"> Clear</span></div>`;
      p.querySelectorAll("[data-d]").forEach(x => x.onclick = () => { this._cy = cy + +x.dataset.d; this._drawCal(); });
      p.querySelectorAll("[data-i]").forEach(x => x.onclick = () => {
        const i = +x.dataset.i;
        if (!this._pend) { this._rs = this._re = i; this._pend = true; } else { this._re = i; this._pend = false; }
        const a = Math.min(this._rs, this._re), b = Math.max(this._rs, this._re);
        if (!this._pend) // second click: show that range (one month if the same month was clicked twice)
          this._setPicker({ mode: "custom", offset: 0, customStart: new Date(Math.floor(a / 12), a % 12, 1).toISOString(), customEnd: new Date(Math.floor(b / 12), b % 12 + 1, 1).toISOString() });
        this._drawCal();
      });
      this._place && this._place();
      p.querySelector("[data-clr]").onclick = () => { this._rs = this._re = null; this._pend = false; this._setPicker({ mode: "year", offset: 0, customStart: null, customEnd: null }); this._drawCal(); };
    }
    // each chip toggles its period on the graph; the period shown (or any part of a range shown) and later ones are greyed out
    _chips(b) {
      const S = this._startKey();
      return this._chipKeys().map(k => k >= S ? `<button class="off" disabled title="Only periods before the one shown can be compared">${this._chipName(k)}</button>`
        : b("k", k, this._chipName(k), this._sel.has(k))).join("");
    }
    _renderBar() {
      const k = KIND[this._kind], tb = this.shadowRoot.querySelector(".tb");
      if (!tb) return;
      const b = (attr, val, text, on) => `<button class="${on ? "on" : ""}" data-${attr}="${val}">${text}</button>`;
      // Bars / Lines for the local series (boiler / meter) and, when E.ON is shown, separately for E.ON: mix and match
      const eon = this._eonOn(), local = this._metric === "gas" ? "Boiler" : "Local";
      // phones: the same choices as dropdowns
      const dd = (attr, val, label) => `<label class="dsel">${label ? `<i class="tl">${label}</i>` : ""}<select data-s="${attr}">${["bars", "lines"].map(v =>
        `<option value="${v}" ${val === v ? "selected" : ""}>${v === "bars" ? "Bars" : "Lines"}</option>`).join("")}</select></label>`;
      tb.innerHTML = `<span><span class="mbtn">${eon ? `<i class="tl">${local}</i>` : ""}${b("m", "bars", "Bars", this._mode === "bars")}${b("m", "lines", "Lines", this._mode === "lines")}${eon ? `<i class="tl eo">E.ON</i>${b("em", "bars", "Bars", this._emode === "bars")}${b("em", "lines", "Lines", this._emode === "lines")}` : ""}</span>
        <span class="msel">${dd("m", this._mode, eon ? local : "")}${eon ? dd("em", this._emode, "E.ON") : ""}</span></span>
        <span class="cm">${this._kind === "year" ? "Years" : "Compare"} ${this._chips(b)}</span>`;
      tb.querySelectorAll("[data-k]").forEach(x => x.onclick = () => { const k = +x.dataset.k;
        this._sel.has(k) ? this._sel.delete(k) : this._sel.add(k); this._renderBar(); this._apply(); this._legend(); });
      tb.querySelectorAll("[data-m]").forEach(x => x.onclick = () => { this._mode = x.dataset.m; this._renderBar(); this._apply(); });
      tb.querySelectorAll("[data-em]").forEach(x => x.onclick = () => { this._emode = x.dataset.em; this._renderBar(); this._apply(); });
      tb.querySelectorAll("select[data-s]").forEach(x => x.onchange = () => { if (x.dataset.s === "em") this._emode = x.value; else this._mode = x.value; this._renderBar(); this._apply(); });
    }
  }

  const CSS = `
  :host{display:block}
  .chart{position:relative;z-index:0;border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:18px 20px;margin-top:22px;color:var(--fg,#fff);
    --primary-color:#fff;--accent-color:#fff;--rgb-primary-color:255,255,255;--text-primary-color:#1a1530;--mdc-theme-primary:#fff;--sgc-period-highlight-color:rgba(255,255,255,.08);--primary-text-color:#fff;--secondary-text-color:rgba(255,255,255,.65);--divider-color:rgba(255,255,255,.14);--ha-card-background:transparent;--ha-card-backdrop-filter:none;--ha-card-border-width:0;--ha-card-border-color:transparent;--ha-card-box-shadow:none;--card-background-color:transparent}
  /* the card's blur sits on a layer behind it, not on .chart: a backdrop-filter on .chart would stop the graph tooltip
     inside it from blurring the page, and the tooltip must look exactly like the calendar modal */
  .chart::before{content:"";position:absolute;inset:-1px;z-index:-1;border-radius:inherit;pointer-events:none;backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2)}
  h3{margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75))}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5));margin-left:8px}
  .host{min-height:150px;display:block} .host>*{display:block}
  .lgd{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(170px,22%),1fr));justify-items:start;text-align:left;gap:4px 28px;margin-top:6px;font-size:11px;font-weight:600;letter-spacing:.5px;color:var(--fg-2,rgba(255,255,255,.8))}
  h3{display:flex;justify-content:space-between;align-items:center;position:relative;z-index:1;pointer-events:none;width:100%}
  h3 .cal{background:rgba(255,255,255,.1);border:0;border-radius:8px;color:#fff;padding:3px 8px;cursor:pointer;font-size:13px}
  .lgd .tg{cursor:pointer;user-select:none;display:flex;align-items:baseline;justify-self:start;min-width:0}
  .lgd .tg i{flex:none;align-self:center}
  .lgd .tg.off{opacity:.4;text-decoration:line-through}
  .lgd em{font-style:normal;color:#fff;margin-left:2px}
  .lgd i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
  .tb{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:10px;font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55));align-items:center}
  .tb button{background:rgba(255,255,255,.1);border:1px solid transparent;border-radius:8px;color:inherit;font:inherit;letter-spacing:inherit;text-transform:inherit;padding:4px 9px;cursor:pointer;margin-left:4px}
  .tb button.on{background:rgba(255,255,255,.3);color:#fff}
  .tb button.off{opacity:.3;cursor:default}
  .tb i.tl{font-style:normal;opacity:.6;margin-right:2px}
  .tb i.tl.eo{margin-left:14px}
  .msel{display:none;align-items:center;gap:12px}
  .dsel{display:inline-flex;align-items:center;gap:6px}
  .dsel select{appearance:none;-webkit-appearance:none;background:rgba(255,255,255,.1) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23fff' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 9px center;
    border:1px solid rgba(255,255,255,.14);border-radius:8px;color:#fff;font:inherit;letter-spacing:inherit;text-transform:inherit;padding:4px 26px 4px 9px;cursor:pointer}
  .dsel select option{background:#2a2a30;color:#fff}
  /* phones (same breakpoint as Aether Opaline): Bars / Lines as dropdowns, legend stacked */
  @media (max-width:900px) and (not ((orientation:landscape) and (max-height:600px))){
    .mbtn{display:none} .msel{display:inline-flex}
    .lgd{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}
    .chart{padding:12px}
    .tb>span:first-child{flex:1 1 100%;min-width:0}
    .msel{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px 12px;width:100%}
    .msel .dsel{min-width:0} .msel .dsel select{flex:1;min-width:0;width:100%}
  }`;

  const CAL_CSS = `
  .bd{position:fixed;inset:0;background:transparent}   /* only catches the outside click: the page is not dimmed or blurred */
  *{box-sizing:border-box;font-family:inherit}
  .mcal{position:fixed;margin:0;padding:12px;border-radius:14px;background:rgba(255,255,255,.10);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border:1px solid rgba(255,255,255,.14);box-sizing:border-box;box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35);color:#fff;font-family:inherit}
  .cal-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .cal-nav{border:none;background:none;color:rgba(255,255,255,.65);cursor:pointer;padding:4px 8px;font-size:10px;border-radius:4px;transition:background .15s;font-family:inherit}
  .cal-nav:hover:not(:disabled){background:rgba(255,255,255,.1)}.cal-nav:disabled{opacity:.2;cursor:default}
  .sgc-dp-cal-header{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
  .sgc-dp-cal-nav{border:none;background:none;color:rgba(255,255,255,.65);cursor:pointer;padding:4px 8px;font-size:10px;border-radius:4px;font-family:inherit}.sgc-dp-cal-nav:hover{background:rgba(255,255,255,.1)}
  .sgc-dp-cal-title{font-size:13px;font-weight:500;color:#fff}
  .sgc-dp-cal-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:1px;text-align:center}
  .sgc-dp-cal-hd{font-size:10px;opacity:.5;padding:4px 0;font-weight:500}
  .sgc-dp-cal-day{padding:5px 2px;font-size:12px;border-radius:6px;cursor:pointer;user-select:none;color:#fff}
  .sgc-dp-cal-day:hover,.sgc-dp-cal-day.dp-range-sel{background:#fff;color:#1a1530}
  .sgc-dp-cal-day.dp-in-range{background:#fff;color:#1a1530;opacity:.75;border-radius:4px}
  .sgc-dp-cal-day.dp-today{font-weight:700;box-shadow:inset 0 0 0 1.5px #fff}
  .sgc-dp-cal-day.dp-future{opacity:.2;pointer-events:none}
  .sgc-dp-cal-hint{text-align:center;font-size:10px;color:#fff;margin-top:6px;font-weight:500}
  .sgc-dp-presets{display:flex;flex-wrap:wrap;gap:4px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(255,255,255,.14)}
  .sgc-dp-preset{border:none;background:rgba(255,255,255,.08);color:#fff;padding:5px 10px;border-radius:6px;font-size:11px;font-weight:500;cursor:pointer;font-family:inherit}.sgc-dp-preset:hover,.sgc-dp-preset.active{background:#fff;color:#1a1530}
  .mcal input,.mcal select{font-family:inherit}
  .cal-title{font-size:13px;font-weight:500;color:#fff}
  .cal-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:1px;text-align:center}
  .cal-day{padding:9px 2px;font-size:12px;border-radius:6px;cursor:pointer;transition:all .12s;user-select:none;color:#fff}
  .cal-day:hover,.cal-day.sel{background:#fff;color:#1a1530}
  .cal-day.rng{background:#fff;color:#1a1530;opacity:.75;border-radius:4px}
  .cal-hint{text-align:center;font-size:10px;color:#fff;margin-top:6px;font-weight:500}
  .cal-hint span{cursor:pointer;opacity:.6;margin-left:6px}.cal-hint span:hover{opacity:1}
  `;

  const MODAL = "background:rgba(255,255,255,.10)!important;backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border:1px solid rgba(255,255,255,.14)!important;color:#fff;box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35)!important;";
  const SKIN = `
  :host,ha-card{background:none!important;box-shadow:none!important;border:0!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
  .sgc-plot,.sgc-plot-wrap,.sgc-plot-scroll,svg,.sgc-header-wrap{background:none!important}
  .sgc-y-axis-bg,.sgc-annotations-bg{fill:transparent!important}
  *:focus,*:focus-visible{outline-color:#fff!important}
  .sgc-al-select:focus,.sgc-qp-select:focus{border-color:#fff!important}
  .sgc-axis-label{fill:#fff!important;opacity:.85}
  .sgc-tooltip{visibility:hidden!important}   /* drawn as a copy on <body> by _syncTip */
  .sgc-tt-time,.sgc-tt-name,.sgc-tt-val{color:#fff!important}
  .sgc-dp-panel{visibility:hidden!important;pointer-events:none!important;left:auto!important;right:0!important;width:50%!important;min-width:260px;max-width:100%;box-sizing:border-box}
  @media (max-width:640px){.sgc-dp-panel{width:100%!important;left:0!important}}
  .sgc-legend{background:none!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;display:inline-flex!important;width:fit-content!important;max-width:100%;padding:0;color:#fff}
  .sgc-detail-legend,.sgc-detail-legend-wrap,.sgc-legend-wrap{display:none!important}
  .sgc-legend{margin-top:4px!important;font-size:11px!important}  .sgc-legend-wrap,.sgc-detail-legend-wrap{display:block;background:none!important}`;

  if (!customElements.get("hcn-energy-chart")) customElements.define("hcn-energy-chart", HcnEnergyChart);
})();
