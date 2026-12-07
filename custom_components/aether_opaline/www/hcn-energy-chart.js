// <hcn-energy-chart metric="gas|electricity" kind="day|month|year" .hass=...>
// Thin HaCasa-styled wrapper around "Statistics Graph Chart Card" (HACS). The card does the charting
// (bars or lines, date picker with prev/next + calendar) from HA's long-term statistics; this wrapper
// builds its config from the gas page's Total / Heating / Hot water filter and a Bars|Lines + Compare row.
(() => {
  const METRICS = {
    gas: { unit: "m³", series: { heating: { label: "Heating", id: "sensor.boiler_heating_gas_consumption_today", color: "#ff8484" },
                                 dhw: { label: "Hot water", id: "sensor.boiler_dhw_gas_consumption_today", color: "#ffaf00" } } },
    electricity: { unit: "kWh", series: { total: { label: "Consumption", id: "sensor.entryway_circuit_breaker_total_energy", color: "#ffffff" } } },
  };
  const KIND = {
    day: { title: "Today", sub: "Per hour", group: "hour", hours: 24, word: "day" },
    month: { title: "This month", sub: "Per day", group: "date", hours: 744, word: "month" },
    year: { title: "This year", sub: "Per month", group: "month", hours: 8760, word: "year" },
  };
  const CMP_COLORS = ["#4fc3f7", "#81c784", "#ba68c8"];

  window.hcnEcSel = window.hcnEcSel || {};
  window.hcnEcSet = (metric, key) => { window.hcnEcSel[metric] = key; window.dispatchEvent(new CustomEvent("hcn-ec-sel", { detail: metric })); };

  class HcnEnergyChart extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._mode = "bars"; this._cmp = 0; this._card = null; this._sig = "";
      this._onSel = e => { if (e.detail === this._metric) { this._apply(); this._legend(); } };
    }
    static get observedAttributes() { return ["metric", "kind"]; }
    attributeChangedCallback() { this._build(); }
    get _metric() { return this.getAttribute("metric") || "gas"; }
    get _kind() { return this.getAttribute("kind") || "day"; }
    set hass(h) { const first = !this._hass; this._hass = h; if (this._card) this._card.hass = h; if (first) this._legend(); }
    connectedCallback() { window.addEventListener("hcn-ec-sel", this._onSel); this._build(); }
    disconnectedCallback() { window.removeEventListener("hcn-ec-sel", this._onSel); }

    _config() {
      const m = METRICS[this._metric], k = KIND[this._kind], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      const line = this._mode === "lines";
      let ents;
      if (sel === "total" && keys.length > 1)
        ents = [{ entity: m.series[keys[0]].id, ref_entity: m.series[keys[1]].id, ref_op: "add", name: "Total", color: "#ffffff" }];
      else ents = [{ entity: m.series[sel].id, name: m.series[sel].label, color: m.series[sel].color }];
      const compare = Array.from({ length: this._cmp }, (_, i) => ({
        period: "previous_period", periods_back: i + 1, color: CMP_COLORS[i], opacity: 1, line_style: "solid",
        label: `${i + 1} ${k.word}${i ? "s" : ""} back`, show_in_legend: false, show_in_compact_legend: false }));
      ents = ents.map(e => Object.assign(e, {
        aggregate_func: "change", graph_type: line ? "line" : "bar", unit: m.unit, show_state: false,
        show_fill: false, line_width: 2.5, show_points: this._kind !== "day",
        show_in_legend: false, compare: compare.length ? compare : undefined }));
      return {
        type: "custom:statistics-graph-chart-card", entities: ents,
        group_by: k.group, hours_to_show: k.hours, graph_start: this._kind,
        show_date_picker: true, date_picker_modes: [this._kind], date_picker_default_mode: this._kind,
        date_picker_nav_position: "right", date_picker_shortcuts_position: "right", date_picker_position: "top",
        show_legend: false, height: 150, bar_corner_radius: 3,
        card_shadow: false, card_border: false, card_background_color: "transparent", card_padding: "0",
      };
    }

    async _build() {
      if (!this.isConnected) return;
      const k = KIND[this._kind];
      this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="chart"><h3><span>${k.title}<b>${k.sub}</b></span></h3>
        <div class="host"></div><div class="lgd"></div><div class="tb"></div></div>`;
      this._card = null; this._sig = "";
      this._renderBar();
      try {
        await customElements.whenDefined("statistics-graph-chart-card");
      } catch (e) { return; }
      this._card = document.createElement("statistics-graph-chart-card");
      this.shadowRoot.querySelector(".host").appendChild(this._card);
      this._apply();
      this._skin(0);
      this._legend();
      this._watchLabel();
    }

    // restyle the embedded card from outside: adoptedStyleSheets survive its re-renders
    _skin(n) {
      const root = this._card && this._card.shadowRoot;
      if (!root) { if (n < 40) setTimeout(() => this._skin(n + 1), 100); return; }
      try { const sh = new CSSStyleSheet(); sh.replaceSync(SKIN); root.adoptedStyleSheets = [...root.adoptedStyleSheets, sh]; }
      catch (e) { const st = document.createElement("style"); st.textContent = SKIN; root.appendChild(st); }
    }

    // ---- legend: period names (Monday / December / 2026) read from the card's own date picker label ----
    _lang() { return (this._hass && this._hass.language) || undefined; }
    _anchor() {
      const root = this._card && this._card.shadowRoot, el = root && root.querySelector(".sgc-dp-label");
      const text = ((el && el.textContent) || "").trim(), now = new Date(), lang = this._lang();
      if (!text || /today|vandaag|azi|heute|hoy|aujourd/i.test(text)) return now;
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
      for (let n = 0; n <= this._cmp; n++) {
        const d = new Date(a.getFullYear(), a.getMonth(), a.getDate());
        if (this._kind === "day") { d.setDate(d.getDate() - n); out.push(d.toLocaleDateString(lang, { weekday: "long" })); }
        else if (this._kind === "month") { d.setDate(1); d.setMonth(d.getMonth() - n); out.push(d.toLocaleDateString(lang, { month: "long" })); }
        else out.push(String(d.getFullYear() - n));
      }
      return out;
    }
    _range(n) { // [start, end, statistics period] of the period shown, n periods back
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
    async _legend() {
      const el = this.shadowRoot.querySelector(".lgd");
      if (!el) return;
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      const base = sel === "total" ? "#ffffff" : m.series[sel].color, cols = [base, ...CMP_COLORS];
      const ids = sel === "total" ? keys.map(k => m.series[k].id) : [m.series[sel].id];
      const names = this._names(), token = (this._lgTok = (this._lgTok || 0) + 1);
      const draw = vals => { el.innerHTML = names.map((n, i) => `<span><i style="background:${cols[i]}"></i>${n}${vals && vals[i] != null ? ` <em>${(Math.round(vals[i] * 10) / 10).toLocaleString(this._lang(), { maximumFractionDigits: 1 })} ${m.unit}</em>` : ""}</span>`).join(""); };
      draw(null);
      if (!this._hass) return;
      const vals = await Promise.all(names.map((_, i) => this._total(i, ids)));
      if (token === this._lgTok) draw(vals);
    }
    _watchLabel() {
      const root = this._card && this._card.shadowRoot;
      if (!root) { if ((this._wn = (this._wn || 0) + 1) < 40) setTimeout(() => this._watchLabel(), 100); return; }
      if (this._mo) this._mo.disconnect();
      this._mo = new MutationObserver(() => { clearTimeout(this._lt); this._lt = setTimeout(() => this._legend(), 60); });
      this._mo.observe(root, { subtree: true, childList: true, characterData: true });
    }

    _apply() {
      if (!this._card) return;
      const cfg = this._config(), sig = JSON.stringify(cfg);
      if (sig === this._sig) return;
      this._sig = sig;
      this._card.setConfig(cfg);
      if (this._hass) this._card.hass = this._hass;
    }

    _renderBar() {
      const k = KIND[this._kind], tb = this.shadowRoot.querySelector(".tb");
      if (!tb) return;
      const b = (attr, val, text, on) => `<button class="${on ? "on" : ""}" data-${attr}="${val}">${text}</button>`;
      tb.innerHTML = `<span>${b("m", "bars", "Bars", this._mode === "bars")}${b("m", "lines", "Lines", this._mode === "lines")}</span>
        <span class="cm">Compare ${b("c", 0, "Off", this._cmp === 0)}${[1, 2, 3].map(n => b("c", n, `‹${n} ${k.word}${n > 1 ? "s" : ""}`, this._cmp === n)).join("")}</span>`;
      tb.querySelectorAll("[data-m]").forEach(x => x.onclick = () => { this._mode = x.dataset.m; this._renderBar(); this._apply(); });
      tb.querySelectorAll("[data-c]").forEach(x => x.onclick = () => {
        this._cmp = +x.dataset.c; this._renderBar(); this._apply(); this._legend(); });
    }
  }

  const CSS = `
  :host{display:block}
  .chart{border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:18px 20px;margin-top:22px;backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2);color:var(--fg,#fff);
    --primary-color:#fff;--accent-color:#fff;--rgb-primary-color:255,255,255;--text-primary-color:#1a1530;--mdc-theme-primary:#fff;--sgc-period-highlight-color:rgba(255,255,255,.08);--primary-text-color:#fff;--secondary-text-color:rgba(255,255,255,.65);--divider-color:rgba(255,255,255,.14);--ha-card-background:transparent;--ha-card-backdrop-filter:none;--ha-card-border-width:0;--ha-card-border-color:transparent;--ha-card-box-shadow:none;--card-background-color:transparent}
  h3{margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75))}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5));margin-left:8px}
  .host{min-height:150px;display:block} .host>*{display:block}
  .lgd{display:flex;flex-wrap:wrap;gap:4px 14px;margin-top:6px;font-size:11px;font-weight:600;letter-spacing:.5px;color:var(--fg-2,rgba(255,255,255,.8))}
  .lgd em{font-style:normal;color:#fff;margin-left:2px}
  .lgd i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:6px;vertical-align:-1px}
  .tb{display:flex;justify-content:space-between;flex-wrap:wrap;gap:8px;margin-top:10px;font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;color:var(--fg-3,rgba(255,255,255,.55));align-items:center}
  .tb button{background:rgba(255,255,255,.1);border:1px solid transparent;border-radius:8px;color:inherit;font:inherit;letter-spacing:inherit;text-transform:inherit;padding:4px 9px;cursor:pointer;margin-left:4px}
  .tb button.on{background:rgba(255,255,255,.3);color:#fff}`;

  const GLASS = "background:rgba(0,0,0,.28)!important;backdrop-filter:blur(22px);-webkit-backdrop-filter:blur(22px);border:1px solid rgba(255,255,255,.22)!important;color:#fff;";
  const SKIN = `
  :host,ha-card{background:none!important;box-shadow:none!important;border:0!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important}
  .sgc-plot,.sgc-plot-wrap,.sgc-plot-scroll,svg,.sgc-header-wrap{background:none!important}
  .sgc-y-axis-bg,.sgc-annotations-bg{fill:transparent!important}
  *:focus,*:focus-visible{outline-color:#fff!important}
  .sgc-al-select:focus,.sgc-qp-select:focus{border-color:#fff!important}
  .sgc-axis-label{fill:#fff!important;opacity:.85}
  .sgc-tooltip{${GLASS}border-radius:10px!important;box-shadow:0 8px 24px rgba(0,0,0,.35)!important}
  .sgc-tt-time,.sgc-tt-name,.sgc-tt-val{color:#fff!important}
  .sgc-dp-panel{${GLASS}left:auto!important;right:0!important;width:50%!important;min-width:260px;max-width:100%;box-sizing:border-box;border-radius:14px!important}
  @media (max-width:640px){.sgc-dp-panel{width:100%!important;left:0!important}}
  .sgc-legend{background:none!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;display:inline-flex!important;width:fit-content!important;max-width:100%;padding:0;color:#fff}
  .sgc-detail-legend,.sgc-detail-legend-wrap,.sgc-legend-wrap{display:none!important}
  .sgc-legend{margin-top:4px!important;font-size:11px!important}  .sgc-legend-wrap,.sgc-detail-legend-wrap{display:block;background:none!important}`;

  if (!customElements.get("hcn-energy-chart")) customElements.define("hcn-energy-chart", HcnEnergyChart);
})();
