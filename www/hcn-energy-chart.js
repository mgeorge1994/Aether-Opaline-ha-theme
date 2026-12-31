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
  // multi-line metrics (all series drawn at once, toggled from the legend): Technitium DNS (external statistics imported by
  // scripts/Internet/technitium_history.py), block rate, DNS cache size and the router's internet throughput (UPnP sensors)
  const T = (label, key, color, agg) => [key, { label, id: "technitium:" + key, color, agg: agg || "change" }];
  METRICS.dns = { multi: true, unit: "queries", title: "Technitium queries", src: "DNS", series: Object.fromEntries([
    T("Total", "total", "#ffffff"), T("No error", "noerror", "#66bb6a"), T("Server failure", "servfail", "#ef5350"), T("NX domain", "nxdomain", "#ab47bc"),
    T("Refused", "refused", "#ff7043"), T("Authoritative", "authoritative", "#d4e157"), T("Recursive", "recursive", "#26c6da"), T("Cached", "cached", "#7e57c2"),
    T("Blocked", "blocked", "#ffa726"), T("Dropped", "dropped", "#90a4ae"), T("Clients", "clients", "#42a5f5", "mean")]) };
  METRICS.gascost = { stat: true, unit: "RON", title: "Gas cost", src: "E.ON", series: { cost: { label: "Gas", id: "eon_myline:gas_cost", color: "#ffffff", type: "bar" } } };
  METRICS.electricitycost = { stat: true, unit: "RON", title: "Electricity cost", src: "E.ON", series: { cost: { label: "Electricity", id: "eon_myline:electricity_cost", color: "#ffffff", type: "bar" } } };
  METRICS.devices = { multi: true, unit: "kWh", title: "Energy by device", src: "Devices", series: {
    fridge: { label: "Fridge", id: "sensor.samsung_refrigerator_tp1x_ref_21k_energy", color: "#4fc3f7" },
    ac: { label: "Air conditioner", id: "sensor.samsung_airconditioner_artik051_prac_20k_energy", color: "#26c6da" },
    tv: { label: "TV (est.)", id: "sensor.tv_energy_estimate", color: "#ba68c8" },
    projector: { label: "Projector (est.)", id: "sensor.projector_energy_estimate", color: "#ffaf00" },
    light_livingroom_ceiling: { label: "Livingroom ceiling (est.)", id: "sensor.light_livingroom_ceiling_energy_estimate", color: "#fdd835" },
    light_bedroom_wall: { label: "Bedroom wall (est.)", id: "sensor.light_bedroom_wall_energy_estimate", color: "#ff8a65" },
    light_bed_light: { label: "Bed light (est.)", id: "sensor.light_bed_light_energy_estimate", color: "#f06292" },
    light_office_wall: { label: "Office wall (est.)", id: "sensor.light_office_wall_energy_estimate", color: "#4db6ac" },
    light_console_light: { label: "Console light (est.)", id: "sensor.light_console_light_energy_estimate", color: "#aed581" },
    ps4: { label: "PlayStation 4 (est.)", id: "sensor.ps4_energy_estimate", color: "#8e24aa" },
    light_left_bulb: { label: "Left bulb (est.)", id: "sensor.light_left_bulb_energy_estimate", color: "#a1887f" },
    light_right_bulb: { label: "Right bulb (est.)", id: "sensor.light_right_bulb_energy_estimate", color: "#ffe082" },
    light_hallway_light: { label: "Hallway light (est.)", id: "sensor.light_hallway_light_energy_estimate", color: "#e57373" },
    light_bathroom_mirror: { label: "Bathroom mirror (est.)", id: "sensor.light_bathroom_mirror_energy_estimate", color: "#dce775" } } };
  const B = (label, id, color) => ({ label, id, color, agg: "mean" });
  METRICS.battery = { multi: true, unit: "%", title: "Battery levels", src: "Battery", series: {
    s22: B("S22", "sensor.s22_battery_level", "#4fc3f7"), dashboard: B("Dashboard tablet", "sensor.dashboard_battery_level", "#81c784"),
    thermostat: B("Thermostat", "sensor.termostat_battery", "#ff8484"), bedroom: B("Bedroom door", "sensor.bedroom_door_battery", "#ffaf00"),
    bathroom: B("Bathroom door", "sensor.bathroom_door_battery", "#ba68c8"), lock: B("Smart lock", "sensor.hallway_smart_lock_s2_battery", "#fdd835") } };
  METRICS.dnsrate = { multi: true, unit: "%", title: "Technitium block rate", src: "DNS", series: { rate: { label: "Blocked share of queries", id: "technitium:block_rate", color: "#ffa726", agg: "mean" } } };
  METRICS.dnscache = { multi: true, unit: "entries", title: "Technitium cache", src: "DNS", series: { cache: { label: "Cached entries", id: "sensor.home_technitium_dns_technitiumdns_cached_entries_technitium_dns", color: "#7e57c2", agg: "mean" } } };
  METRICS.speed = { multi: true, unit: "KiB/s", title: "Internet speed", src: "Router", series: {
    down: { label: "Download", id: "sensor.archer_ax53_download_speed", color: "#4fc3f7", agg: "mean" },
    up: { label: "Upload", id: "sensor.archer_ax53_upload_speed", color: "#81c784", agg: "mean" } } };
  const TEMPS = {
    inside: { id: "home_energy:inside_temp_avg", label: "Inside temp avg", color: "#ff5252" },
    outside: { id: "home_energy:outside_temp_avg", label: "Outside temp avg", color: "#4fc3f7" },
  };
  const KIND = {
    day: { title: "Daily usage", sub: "", group: "hour", hours: 24, word: "day" },
    month: { title: "Monthly usage", sub: "", group: "date", hours: 744, word: "month" },
    year: { title: "Yearly usage", sub: "", group: "month", hours: 8760, word: "year" },
  };
  const CMP_COLORS = ["#4fc3f7", "#81c784", "#ba68c8"];
  // distinct E.ON year colors (newest year first), then derivatives for older years
  const EON_SHADES = ["#ef5350", "#fdd835", "#fb8c00", "#5c6bc0", "#e65100", "#d81b60", "#00897b", "#8e24aa"]; // red, yellow, orange, indigo, dark orange, magenta, teal, purple

  // gas page: no per-series colors for E.ON data, white shades instead (newest year first)
  const MONO = ["#ffffff", "rgba(255,255,255,.65)", "rgba(255,255,255,.45)", "rgba(255,255,255,.28)"];

  // compare ghosts shift by whole calendar periods from the start of what is shown (exact for custom ranges too)
  const SHIFT = { year: "last_year", month: "last_month", day: "yesterday" };
  window.hcnEcSel = window.hcnEcSel || {};
  window.hcnEcSet = (metric, key) => { window.hcnEcSel[metric] = key; window.dispatchEvent(new CustomEvent("hcn-ec-sel", { detail: metric })); };

  // ---- energy filter (2026-12-21): categories of the "Energy by device" series, picked from <hcn-ec-filter> (a hcn-select).
  // window.hcnEcCat = Set of statistic ids shown by the device graphs (null = everything). Stored per browser.
  const CAT_KEY = "hcn_ec_cats_v1", DEV = () => METRICS.devices.series;
  const devIds = pred => Object.entries(DEV()).filter(([k, s]) => pred(k)).map(([k, s]) => s.id);
  const LIVING = k => /^light_(livingroom|console)/.test(k), BEDROOM = k => /^light_(bedroom|bed_light|left_bulb|right_bulb)/.test(k);
  const DEFAULT_CATS = () => [
    { id: "lights", label: "Lights", items: devIds(k => k.startsWith("light_")) },
    { id: "gaming", label: "Gaming", items: devIds(k => k === "tv" || k === "ps4" || LIVING(k)) },
    { id: "media", label: "Media", items: devIds(k => k === "tv" || k === "projector" || LIVING(k) || BEDROOM(k)) },
    { id: "others", label: "Others", items: devIds(k => k === "fridge" || k === "ac") }];
  const catState = (() => { try { const j = JSON.parse(localStorage.getItem(CAT_KEY)); if (j && Array.isArray(j.cats)) return { cats: j.cats, sel: null }; } catch (e) {} return { cats: DEFAULT_CATS(), sel: null }; })();   // the selection is never kept: every page load starts unfiltered
  const catApply = () => {
    const c = catState.cats.find(x => x.id === catState.sel);
    window.hcnEcCat = c ? new Set(c.items) : null;
    try { localStorage.setItem(CAT_KEY, JSON.stringify({ cats: catState.cats })); } catch (e) {}
    window.dispatchEvent(new CustomEvent("hcn-ec-sel", { detail: "devices" })); window.dispatchEvent(new CustomEvent("hcn-ec-cat"));
  };
  window.hcnEcCat = null;
  // ---- device discovery (2026-12-21): the "Energy by device" series come from Home Assistant, not from a fixed list. Every
  // sensor with device_class energy in kWh is a device, except the aggregates / duplicates in EXCLUDE (the whole-house meter,
  // the "all lights" sum, boiler heat, ...). The curated labels / colours above are kept; a new sensor is added with a
  // generated name and colour, a removed one disappears. Fires hcn-ec-devices when the list changed.
  const EXCLUDE = /(_energy_saved|_power_energy|heat_production|circuit_breaker_total|^sensor\.lights_energy_estimate$|_total_energy$|boiler_dhw_electricity)/;
  const PALETTE = ["#4dd0e1", "#ff7043", "#9ccc65", "#ec407a", "#7986cb", "#ffd54f", "#26a69a", "#ab47bc", "#8d6e63", "#78909c"];
  let discT = 0, discSig = "";
  const discover = (hass, force) => {
    if (!hass || !hass.states || (!force && Date.now() - discT < 10000)) return; discT = Date.now();
    const st = hass.states, ser = METRICS.devices.series, byId = {}; for (const [k, s] of Object.entries(ser)) byId[s.id] = k;
    const found = Object.values(st).filter(s => s.entity_id.startsWith("sensor.") && s.attributes.device_class === "energy" && s.attributes.unit_of_measurement === "kWh" && !EXCLUDE.test(s.entity_id)).map(s => s.entity_id);
    const sig = found.join(","); if (sig === discSig) return; discSig = sig;
    const keep = new Set(found); let n = 0, changed = false;
    for (const [k, s] of Object.entries(ser)) if (!st[s.id]) { delete ser[k]; delete byId[s.id]; changed = true; }
    for (const id of found) if (!byId[id]) {
      const fn = st[id].attributes.friendly_name || id, est = /estimate/i.test(fn);
      const label = fn.replace(/^Light /, "").replace(/ energy( estimate)?$/i, "").replace(/\(.*?\)/g, "").trim() + (est ? " (est.)" : "");
      ser[id.replace(/\W/g, "_")] = { label, id, color: PALETTE[n++ % PALETTE.length] }; changed = true;
    }
    if (changed) setTimeout(() => window.dispatchEvent(new CustomEvent("hcn-ec-devices")), 0);
  };
  window.hcnEcDeviceSeries = () => Object.values(METRICS.devices.series);
  window.hcnEcDiscover = discover;
  class HcnEcFilter extends HTMLElement {
    set hass(h) { this._hass = h; discover(h); }
    constructor() { super(); this.attachShadow({ mode: "open" }); }
    connectedCallback() {
      this.shadowRoot.innerHTML = `<style>:host{display:block;margin-top:1rem}</style><hcn-select add-label="Add category" placeholder="Filter by category"></hcn-select>`;
      this.style.marginTop = "1rem"; this._par = this.parentNode; catState.sel = null; window.hcnEcCat = null; this._vis();
      const el = this._el = this.shadowRoot.querySelector("hcn-select");
      el.addEventListener("hcn-select", e => { e.stopPropagation(); catState.sel = e.detail.id; catApply(); this._vis(); });
      el.addEventListener("hcn-select-save", e => { e.stopPropagation(); const d = e.detail;
        if (d.id == null) { const id = "c" + Date.now().toString(36); catState.cats.push({ id, label: d.label, items: d.items, custom: true }); catState.sel = id; }
        else { const c = catState.cats.find(x => x.id === d.id); if (c) { c.items = d.items; c.label = d.label; } }
        this._sync(); catApply(); this._vis(); });
      el.addEventListener("hcn-select-delete", e => { e.stopPropagation(); catState.cats = catState.cats.filter(x => x.id !== e.detail.id); if (catState.sel === e.detail.id) catState.sel = null; this._sync(); catApply(); this._vis(); });
      this._onDev = () => { discT = 0; this._sync(); }; window.addEventListener("hcn-ec-devices", this._onDev);
      this._sync();
    }
    // a category is picked: only the graphs that can be filtered by device stay (siblings marked data-ecskip are hidden)
    _vis() { const on = !!window.hcnEcCat, p = this.parentNode; if (p) for (const n of p.children) if (n.hasAttribute && n.hasAttribute("data-ecskip")) n.style.display = on ? "none" : ""; }
    disconnectedCallback() { window.removeEventListener("hcn-ec-devices", this._onDev); const p = this._par; if (p) for (const n of p.children) if (n.hasAttribute && n.hasAttribute("data-ecskip")) n.style.display = ""; }
    _sync() {
      const el = this._el; if (!el) return;
      customElements.whenDefined("hcn-select").then(() => {
        el.items = Object.values(DEV()).map(s => ({ id: s.id, label: s.label.replace(/ \(est\.\)$/, ""), color: s.color }));
        el.options = [{ id: "all", label: "All devices" }, ...catState.cats.map(c => ({ id: c.id, label: c.label, items: c.items, editable: true, deletable: true }))];
        el.value = catState.sel;
      });
    }
  }
  if (!customElements.get("hcn-ec-filter")) customElements.define("hcn-ec-filter", HcnEcFilter);

  const EVS = ["pointerdown", "mousedown", "touchstart"];
  class HcnEnergyChart extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._mode = "bars"; this._emode = ""; this._tmode = "lines"; this._sel = new Set(); this._eon = true; this._temps = true; this._card = null; this._sig = ""; this._tgl = false; this._pinL = false;
      this._onSel = e => { if (e.detail === this._metric) { this._apply(); this._legend(); } };
    }
    static get observedAttributes() { return ["metric", "kind"]; }
    attributeChangedCallback() { this._build(); }
    get _metric() { return this.getAttribute("metric") || "gas"; }
    get _kind() { return this._k || this.getAttribute("kind") || "day"; }
    get _multi() { return !!METRICS[this._metric].multi; }
    get _gasPage() { return this._metric === "gas" || this._metric === "gascost"; }
    get _shades() { return this._gasPage ? MONO : EON_SHADES; }
    // the gas yearly graph shows the E.ON bills only, not the boiler
    get _noLocal() { return this._metric === "gas" && this._kind === "year"; }
    set hass(h) { if (this._metric === "devices") discover(h); const first = !this._hass; this._hass = h; if (this._card) this._card.hass = h; if (first) this._legend(); }
    connectedCallback() {
      window.addEventListener("hcn-ec-sel", this._onSel); this._build();
      if (this._metric === "devices") { this._onDev = () => { this._apply(); this._legend(); }; window.addEventListener("hcn-ec-devices", this._onDev); }
      // the tooltip copy lives on <body>: hide it when the page scrolls, show it again at the next pointer move
      this._tipScroll = () => { this._tipOff = true; this._pinTip = false; if (this._tipHost) this._tipHost.style.display = "none"; };
      this._tipMove = e => { this._tipOff = false; const p = e && (e.touches && e.touches[0] || e); if (p && p.clientX != null) { this._px = p.clientX; this._py = p.clientY; } };
      addEventListener("scroll", this._tipScroll, { capture: true, passive: true });
      addEventListener("wheel", this._tipScroll, { capture: true, passive: true });
      addEventListener("touchmove", this._tipScroll, { capture: true, passive: true });
      addEventListener("pointermove", this._tipMove, { capture: true, passive: true });
      addEventListener("touchstart", this._tipMove, { capture: true, passive: true });
    }
    disconnectedCallback() { this._closeCal();
      if (this._tipScroll) { ["scroll", "wheel", "touchmove"].forEach(t => removeEventListener(t, this._tipScroll, true)); ["pointermove", "touchstart"].forEach(t => removeEventListener(t, this._tipMove, true)); } if (this._tipHost) { this._tipHost.remove(); this._tipHost = null; }  window.removeEventListener("hcn-ec-sel", this._onSel); if (this._onDev) window.removeEventListener("hcn-ec-devices", this._onDev); if (this._ro) { removeEventListener("resize", this._ro); this._ro = null; } }

    // ---- prices (RON): www/energy_prices/prices.json, kept by scripts/Energy/energy_history.py ----
    async _loadPrices() {
      if (this._pr && Date.now() - this._prAt < 6e5) return this._pr;
      try { const r = await fetch("/local/energy_prices/prices.json?t=" + Date.now(), { cache: "no-store" }); if (r.ok) { this._pr = await r.json(); this._prAt = Date.now(); } } catch (e) {}
      return this._pr || null;
    }
    // price in force during the month; approx = the month ended before the first price we recorded
    _costOf(val, y, m) {
      const list = this._pr && this._pr[this._metric]; if (!list || !list.length || val == null) return null;
      const end = `${y}-${String(m + 1).padStart(2, "0")}-${String(new Date(y, m + 1, 0).getDate()).padStart(2, "0")}`;
      let hit = null; for (const e of list) if (e.from <= end) hit = e;
      const k = this._metric === "gas" ? (this._pr.pcs || 10.657) : 1;
      return { v: val * k * (hit || list[0]).price, approx: !hit };
    }
    _fmtCost(c) { return (c.approx ? "~" : "") + Math.round(c.v).toLocaleString(this._lang()); }
    _monthIdx(t) {
      if (!t) return null;
      const lang = this._lang(), norm = x => x.toLowerCase().replace(/\./g, "").trim(), full = norm(t), first = full.split(/\s+/)[0];
      for (let i = 0; i < 12; i++) { const d = new Date(2024, i, 1);
        for (const l of [lang, "en"]) for (const w of ["short", "long"]) { const n = norm(d.toLocaleDateString(l, { month: w })); if (n === full || n === first) return i; } }
      return null;
    }
    _parseNum(t) {
      const m = String(t || "").match(/-?\d[\d.,\s]*/); if (!m) return null;
      let x = m[0].replace(/\s/g, ""); const c = x.lastIndexOf(","), d = x.lastIndexOf(".");
      if (c >= 0 && d >= 0) x = c > d ? x.replace(/\./g, "").replace(",", ".") : x.replace(/,/g, "");
      else if (c >= 0) x = /,\d{1,2}$/.test(x) ? x.replace(",", ".") : x.replace(/,/g, "");
      const n = parseFloat(x); return isNaN(n) ? null : n;
    }
    // year tooltip: one more column at the end of every row, the cost of that row's month and year
    _addCost(root) {
      if (!this._pr) { if (!this._prLoading) { this._prLoading = true; this._loadPrices().then(() => { this._prLoading = false; if (this._pr) this._fixTip(root); }); } return; }
      const tip = root.querySelector(".sgc-tooltip"); if (!tip) return;
      const t = tip.querySelector(".sgc-tt-time"), mi = this._monthIdx(t && t.textContent);
      const rows = [...tip.querySelectorAll(".sgc-tt-row:not(.hcn-th)")].filter(row => row.querySelector(".sgc-tt-val")).map(row => {
        const nm = row.querySelector(".sgc-tt-name"), ym = nm && nm.textContent.match(/\b(20\d\d)\b/), v = this._parseNum(row.querySelector(".sgc-tt-val").textContent);
        const c = mi != null && ym && v != null && /^E\.ON/i.test(nm.textContent.trim()) ? this._costOf(v, +ym[1], mi) : null;
        return { row, c };
      });
      const any = rows.some(x => x.c);   // no E.ON row in this tooltip: no price column at all
      let h = tip.querySelector(".hcn-th");
      if (!any) { if (h) h.remove(); rows.forEach(x => { const o = x.row.querySelector(".sgc-tt-cost"); if (o) o.remove(); }); return; }
      if (!h && t) { h = document.createElement("div"); h.className = "sgc-tt-row hcn-th";
        h.innerHTML = '<span class="sgc-tt-swatch" style="visibility:hidden"></span><span class="sgc-tt-name">Source</span><span class="sgc-tt-val">Usage</span><span class="sgc-tt-cost">Price</span>'; t.after(h); }
      rows.forEach(({ row, c }) => {
        if (row.querySelector(".sgc-tt-cost")) return;
        const sp = document.createElement("span"); sp.className = "sgc-tt-cost"; sp.textContent = c ? `${this._fmtCost(c)} RON` : "";
        row.querySelector(".sgc-tt-val").after(sp);
      });
    }
    // boiler / breaker consumption per month of a year (recorder statistics); undefined while loading, null = no data
    _localVal(name, y, mi) {
      const m = METRICS[this._metric], low = name.toLowerCase(), S = m.series;
      const ids = low.includes("hot water") && S.dhw ? [S.dhw.id] : low.includes("heating") && S.heating ? [S.heating.id] : Object.keys(S).map(k => S[k].id);
      this._lv = this._lv || {}; this._lvBusy = this._lvBusy || {};
      const c = this._lv[y];
      if (!c) {
        if (!this._lvBusy[y] && this._hass) {
          this._lvBusy[y] = true;
          this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(y, 0, 1).toISOString(), end_time: new Date(y + 1, 0, 1).toISOString(),
            statistic_ids: Object.keys(S).map(k => S[k].id), period: "month", types: ["change"] }).then(r => {
            const o = {}; for (const id in r) { o[id] = Array(12).fill(null); for (const p of r[id]) { const d = new Date(p.start); if (d.getFullYear() === y) o[id][d.getMonth()] = p.change || 0; } }
            this._lv[y] = o; this._lvBusy[y] = false; const root = this._card && this._card.shadowRoot; if (root) this._fixTip(root);
          }).catch(() => { this._lv[y] = {}; this._lvBusy[y] = false; });
        }
        return undefined;
      }
      let sum = null; for (const id of ids) { const v = c[id] && c[id][mi]; if (v != null) sum = (sum || 0) + v; }
      return sum;
    }
    async _monthCosts() {
      const m = METRICS[this._metric], keys = Object.keys(m.series), sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      // cost graphs (no E.ON id of their own) label each bar with the E.ON monthly consumption it was billed for
      const base = !m.eon && METRICS[this._metric.replace(/cost$/, "")], eon = m.eon || (base && base.eon);
      const ids = [eon], y = this._anchor().getFullYear(), key = ids.join() + "|" + y;
      if (this._mc && this._mc.key === key && Date.now() - this._mc.at < 3e5) return this._mc.v;
      if (!eon || !this._hass) return null;
      try {
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: new Date(y, 0, 1).toISOString(), end_time: new Date(y + 1, 0, 1).toISOString(), statistic_ids: ids, period: "month", types: ["change"] });
        const arr = Array(12).fill(null);
        for (const id of ids) for (const p of r[id] || []) { const d = new Date(p.start); if (d.getFullYear() === y) arr[d.getMonth()] = (arr[d.getMonth()] || 0) + (p.change || 0); }
        const v = arr.map((x, i) => x == null || x <= 0 ? null : base ? { v: x, unit: base.unit } : this._costOf(x, y, i));
        this._mc = { key, at: Date.now(), v }; return v;
      } catch (e) { return null; }
    }
    // year graph: cost (RON) above each E.ON bar / point (not the boiler). The labels live in our own shadow DOM (the card's DOM is observed, ours is not).
    async _costLabels(root) {
      if (this._kind !== "year") return;
      const host = this.shadowRoot.querySelector(".host"); if (!host) return;
      let layer = host.querySelector(".hcn-cost");
      const clear = () => { if (layer) layer.innerHTML = ""; this._cl = ""; };
      const multi = this._backs().some(n => !this._hidden("b" + n)) || this._eonGhosts().some(n => !this._hidden("e" + n));
      const cg = !METRICS[this._metric].eon;   // cost graph: bars are the E.ON bills themselves, labels = consumption
      if (multi || this._hidden("e0") || (!cg && !(await this._loadPrices()))) return clear();
      const costs = await this._monthCosts(); if (!costs) return clear();
      const tmp = document.createElement("i"); tmp.style.display = "none"; host.appendChild(tmp);
      const norm = c => { if (!c) return ""; tmp.style.color = ""; tmp.style.color = c; return tmp.style.color ? getComputedStyle(tmp).color : ""; };
      const eonRgb = norm(this._shades[0]);
      const same = c => { const n = norm(String(c || "").trim()); return !!n && n === eonRgb; };
      const gradHit = v => { const m = /url\(["']?#([^"')]+)["']?\)/.exec(v || ""); if (!m) return false;
        const g = root.getElementById ? root.getElementById(m[1]) : root.querySelector("#" + CSS.escape(m[1]));
        return !!g && [...g.querySelectorAll("stop")].some(st => same(st.getAttribute("stop-color")) || same(st.style.stopColor) || same(getComputedStyle(st).stopColor)); };
      const isEon = el => { for (let n = el, i = 0; n && n.nodeType === 1 && i < 2; n = n.parentNode, i++) { const cs = getComputedStyle(n);
        for (const v of [cs.fill, cs.stroke, n.getAttribute("fill"), n.getAttribute("stroke"), n.style && n.style.fill, n.style && n.style.stroke])
          if (same(v) || gradHit(v)) return true; } return false; };
      const bars = [...root.querySelectorAll(".sgc-bar, .sgc-point")].filter(b => cg || isEon(b)), labs = [...root.querySelectorAll(".sgc-axis-label")].map(el => ({ m: this._monthIdx(el.textContent), r: el.getBoundingClientRect() })).filter(l => l.m != null);
      if (!bars.length || !labs.length) { tmp.remove(); return clear(); }
      const hr = host.getBoundingClientRect(), seen = new Set(), items = [];
      for (const b of bars) {
        const r = b.getBoundingClientRect(); if (!r.width || !r.height) continue;
        const cx = r.left + r.width / 2; let best = null, bd = 1e9;
        for (const l of labs) { const d = Math.abs(l.r.left + l.r.width / 2 - cx); if (d < bd) { bd = d; best = l; } }
        if (!best || seen.has(best.m) || !costs[best.m]) continue;
        seen.add(best.m); items.push({ x: cx - hr.left, y: r.top - hr.top, c: costs[best.m] });
      }
      tmp.remove();
      const sig = JSON.stringify(items.map(i => [Math.round(i.x), Math.round(i.y), Math.round(i.c.v), i.c.approx]));
      if (sig === this._cl && layer && layer.isConnected) return;
      this._cl = sig;
      if (!layer) { layer = document.createElement("div"); layer.className = "hcn-cost"; host.appendChild(layer); }
      layer.innerHTML = items.map(i => `<span style="left:${i.x.toFixed(1)}px;top:${Math.max(0, i.y - 19).toFixed(1)}px"><b>${this._fmtCost(i.c)}</b><i>${i.c.unit || "RON"}</i></span>`).join("");
      clearTimeout(this._clt); this._clt = setTimeout(() => this._costLabels(root), 800);   // bars grow in for ~0.6 s
    }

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
      return this._eon && this._kind === "year" && !!m.eon && (keys.length < 2 || (window.hcnEcSel[this._metric] || "total") === "total");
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

    _tempsOn() { return this._temps && this._metric === "gas" && (this._kind === "day" || this._kind === "month"); }

    async _tempJson() {
      if (this._tempJ && Date.now() - this._tempJAt < 6e5) return this._tempJ;
      const urls = ["/local/gas_history/gas_history.json", "/local/gas_history/remote.json"];
      for (const url of urls) {
        try {
          const r = await fetch(url + "?t=" + Date.now(), { cache: "no-store" });
          if (!r.ok) continue;
          const j = await r.json();
          if (j && j.temps) { this._tempJ = j.temps; this._tempJAt = Date.now(); return this._tempJ; }
        } catch (e) {}
      }
      this._tempJ = this._tempJ || {};
      return this._tempJ;
    }

    async _tempStats() {
      if (!this._tempsOn()) return {};
      const temps = await this._tempJson();
      const [st, en] = this._range(0);
      const out = { inside: [], outside: [] };
      const dayMs = 86400000;
      if (this._kind === "day") {
        const d = new Date(st);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const obj = temps[key] || {};
        for (const k of Object.keys(out)) {
          const arr = (obj[k] || []);
          for (let h = 0; h < 24; h++) {
            const v = arr[h];
            if (v == null || Number.isNaN(+v)) continue;
            const t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, 0, 0);
            const t1 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h + 1, 0, 0);
            out[k].push({ start: t0.toISOString(), end: t1.toISOString(), mean: +v });
          }
        }
      } else {
        for (let t = new Date(st.getFullYear(), st.getMonth(), st.getDate()).getTime(); t < en.getTime(); t += dayMs) {
          const d = new Date(t);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const obj = temps[key] || {};
          for (const k of Object.keys(out)) {
            const arr = (obj[k] || []).filter(v => v != null && !Number.isNaN(+v)).map(Number);
            if (!arr.length) continue;
            const avg = arr.reduce((a, x) => a + x, 0) / arr.length;
            const t0 = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 0, 0, 0);
            const t1 = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0);
            out[k].push({ start: t0.toISOString(), end: t1.toISOString(), mean: avg });
          }
        }
      }
      return out;
    }

    _tempConfig() {
      if (!this._tempsOn()) return [];
      const line = this._tmode === "lines";
      return Object.entries(TEMPS).map(([k, s]) => {
        return {
          entity: "", statistic_id: s.id, name: s.label, color: s.color, unit: "°C",
          aggregate_func: "mean",
          graph_type: line ? "line" : "bar", show_state: false, show_fill: false, line_width: 2.5,
          show_points: this._kind !== "day", show_in_legend: false,
        };
      });
    }

    _config() {
      const m = METRICS[this._metric], k = KIND[this._kind], keys = Object.keys(m.series);
      if (m.multi) {
        const ents = keys.filter(x => !this._hidden("s:" + x)).map(x => { const s = m.series[x]; return {
          entity: "", statistic_id: s.id, name: s.label, color: s.color, unit: s.unit || m.unit, aggregate_func: s.agg || "change", graph_type: s.type || "line",
          show_state: false, show_fill: false, line_width: 2.5, show_points: this._kind !== "day", show_in_legend: false }; });
        if (!ents.length) ents.push({ entity: "", statistic_id: m.series[keys[0]].id, name: m.series[keys[0]].label, color: "rgba(0,0,0,0)", unit: m.unit, aggregate_func: m.series[keys[0]].agg || "change", graph_type: "line", show_state: false, show_in_legend: false, line_width: 0, show_points: false });
        return { type: "custom:statistics-graph-chart-card", entities: ents,
          group_by: k.group, hours_to_show: k.hours, graph_start: this._kind,
          show_date_picker: true, date_picker_modes: [this._kind],
          date_picker_nav_position: "right", date_picker_shortcuts_position: "right", date_picker_position: "top",
          show_legend: false, enable_zoom: false, brush_zoom: false, show_zoom_buttons: false, height: 200, bar_corner_radius: 3,
          card_shadow: false, card_border: false, card_background_color: "transparent", card_padding: "0" };
      }
      const sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      const line = this._mode === "lines";
      let ents;
      if (sel === "total" && keys.length > 1)
        ents = m.stat ? [{ entity: "", statistic_id: m.totalId, name: "Total", color: "#ffffff" }]
          : [{ entity: m.series[keys[0]].id, ref_entity: m.series[keys[1]].id, ref_op: "add", name: "Total", color: "#ffffff" }];
      else ents = [m.stat ? { entity: "", statistic_id: m.series[sel].id, name: m.series[sel].label, color: m.series[sel].color }
          : { entity: m.series[sel].id, name: m.series[sel].label, color: m.series[sel].color }];
      // year graph: "@n" stands for the year n back from the one shown (filled in by _fixTip), so the config does not
      // change on prev/next: a setConfig per navigation made the card jump back a year
      if (this._kind === "year") ents.forEach(e => { e.name = `${e.name} @0`; });
      const backs = this._backs(), vis = backs.map((n, i) => [n, i]).filter(([n]) => !this._hidden("b" + n));
      const compare = vis.map(([n, i]) => ({
        period: SHIFT[this._kind], periods_back: n, color: this._gasPage ? MONO[Math.min(n, 3)] : CMP_COLORS[i], opacity: 1, line_style: "solid",
        label: this._kind === "year" ? `@${n}` : this._chipName(this._startKey() - n), show_in_legend: false, show_in_compact_legend: false }));
      ents = ents.map(e => Object.assign(e, {
        aggregate_func: "change", graph_type: line ? "line" : "bar", unit: m.unit, show_state: false,
        show_fill: false, line_width: 2.5, show_points: this._kind !== "day",
        show_in_legend: false, compare: compare.length ? compare : undefined }));
      if (this._hidden("b0")) ents.forEach(e => { if (compare.length) Object.assign(e, { color: "rgba(0,0,0,0)", show_points: false, line_width: 0 }); else e.enabled = false; });
      if (this._noLocal) ents = [];
      if (this._eonOn()) { // year graph: E.ON as lines, every earlier E.ON year as its own shade (burgundy -> orange)
        const ghosts = this._eonGhosts().filter(n => !this._hidden("e" + n)).map(n => ({ period: SHIFT.year, periods_back: n, color: this._shades[Math.min(n, 3)], opacity: 1, line_style: "solid",
          line_width: 2.5, show_points: true, label: `@${n}`, show_in_legend: false, show_in_compact_legend: false }));
        ents.push({ entity: "", statistic_id: m.eon, name: "E.ON @0", color: this._shades[0], unit: m.unit, aggregate_func: "change", graph_type: this._emode === "lines" ? "line" : "bar",
          group_by: "month", show_state: false, show_in_legend: false, show_fill: false, line_width: 2.5, show_points: true, compare: ghosts.length ? ghosts : undefined });
        if (this._hidden("e0")) { const e = ents[ents.length - 1]; if (ghosts.length || this._noLocal) Object.assign(e, { color: "rgba(0,0,0,0)", show_points: false, line_width: 0 }); else e.enabled = false; }
      }
      return {
        type: "custom:statistics-graph-chart-card", entities: ents,
        group_by: k.group, hours_to_show: k.hours, graph_start: this._kind,
        show_date_picker: true, date_picker_modes: [this._kind],
        date_picker_nav_position: "right", date_picker_shortcuts_position: "right", date_picker_position: "top",
        show_legend: false, enable_zoom: false, brush_zoom: false, show_zoom_buttons: false, height: 200, bar_corner_radius: 3,
        card_shadow: false, card_border: false, card_background_color: "transparent", card_padding: "0",
      };
    }

    async _build() {
      if (!this.isConnected) return;
      const k = KIND[this._kind];
      this._emode = this._emode || (this._metric === "gas" ? "bars" : "lines");
      const kinds = (this.getAttribute("kinds") || "").split(",").filter(x => KIND[x]), ttl = (this._multi || METRICS[this._metric].stat) ? METRICS[this._metric].title : k.title;
      this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="chart"><h3><span>${ttl}<b>${k.sub}</b></span></h3>
        <div class="host"></div><div class="lgd"></div><div class="tb"></div><div class="kr"></div></div>`;
      this._card = null; this._sig = ""; this._tgl = false; this._pinL = false;
      this._pin = { mode: this._kind, offset: 0, customStart: null, customEnd: null };
      this._renderBar();
      try {
        await customElements.whenDefined("statistics-graph-chart-card");
      } catch (e) { return; }
      this._card = document.createElement("statistics-graph-chart-card");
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
      try { const sh = new CSSStyleSheet(); sh.replaceSync(SKIN + this._skinKind()); root.adoptedStyleSheets = [...root.adoptedStyleSheets, sh]; }
      catch (e) { const st = document.createElement("style"); st.textContent = SKIN + this._skinKind(); root.appendChild(st); }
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
      if (this._kind === "year") { const src = METRICS[this._metric].src || (this._metric === "gas" ? "Boiler" : "Local"); return out.map(t => `${src} (${t})`); }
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
    _single() { // true when exactly one day (day graph) or one calendar month (month graph) is shown
      const [st, en] = this._range(0);
      if (this._kind === "day") return en - st <= 864e5 + 36e5;
      if (this._kind === "month") { const l = new Date(en - 1); return st.getDate() === 1 && l.getMonth() === st.getMonth() && l.getFullYear() === st.getFullYear(); }
      return false;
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
    _hidden(k) { if (k.startsWith("s:") && this._metric === "devices" && window.hcnEcCat) { const s = METRICS.devices.series[k.slice(2)]; if (s && !window.hcnEcCat.has(s.id)) return true; }
      return !!(this._hid && this._hid.has(k)) || (k[0] === "b" && this._bv && this._bv[+k.slice(1)] === 0); }
    // multi-line charts: one toggle per series, with the period total (counters) or average (gauges)
    async _legendMulti() {
      const el = this.shadowRoot.querySelector(".lgd"); if (!el) return;
      const m = METRICS[this._metric], keys = Object.keys(m.series).filter(k => !(this._metric === "devices" && window.hcnEcCat && !window.hcnEcCat.has(m.series[k].id))), token = (this._lgTok = (this._lgTok || 0) + 1);
      const fmt = v => (Math.round(v * 10) / 10).toLocaleString(this._lang(), { maximumFractionDigits: v < 100 ? 1 : 0 });
      const draw = vals => {
        el.innerHTML = keys.map(k => { const s = m.series[k], v = vals && vals[k];
          return `<span class="tg ${this._hid && this._hid.has("s:" + k) ? "off" : ""}" data-k="s:${k}"><i style="background:${s.color}"></i>${s.label}${v != null ? ` <em>${s.agg === "mean" ? "Ø " : ""}${fmt(v)}${s.agg === "mean" ? " " + (s.unit || m.unit) : ""}</em>` : ""}</span>`; }).join("");
        el.querySelectorAll("[data-k]").forEach(x => x.onclick = () => { this._hid = this._hid || new Set(); const k = x.dataset.k;
          this._hid.has(k) ? this._hid.delete(k) : this._hid.add(k); this._apply(); this._legendMulti(); });
      };
      draw(null);
      if (!this._hass) return;
      const [st, en, per] = this._range(0), out = {};
      try {
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: st.toISOString(), end_time: en.toISOString(),
          statistic_ids: keys.map(k => m.series[k].id), period: per, types: ["change", "mean"] });
        for (const k of keys) { const rows = (r && r[m.series[k].id]) || [];
          if (m.series[k].agg === "mean") { const a = rows.filter(x => x.mean != null); out[k] = a.length ? a.reduce((t, x) => t + x.mean, 0) / a.length : null; }
          else out[k] = rows.length ? rows.reduce((t, x) => t + (x.change || 0), 0) : null; }
      } catch (e) {}
      if (token === this._lgTok) draw(out);
    }
    async _legend() {
      if (this._multi) return this._legendMulti();
      const el = this.shadowRoot.querySelector(".lgd");
      if (!el) return;
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      const sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      const base = sel === "total" ? "#ffffff" : m.series[sel].color, cols = [base, ...CMP_COLORS], col = (n, i) => this._gasPage && n ? MONO[Math.min(n, 3)] : cols[i];
      const ids = sel === "total" ? keys.map(k => m.series[k].id) : [m.series[sel].id];
      const ns = [0, ...this._backs()], names = this._names(), token = (this._lgTok = (this._lgTok || 0) + 1);
      const fmt = v => (Math.round(v * 10) / 10).toLocaleString(this._lang(), { maximumFractionDigits: 1 });
      const fmtT = v => (Math.round(v * 10) / 10).toLocaleString(this._lang(), { maximumFractionDigits: 1 }) + " °C";
      const Y = this._anchor().getFullYear();
      const draw = (vals, eon, temps) => {
        let h = ns.map((n, i) => (this._noLocal || (vals && vals[i] === 0)) ? "" : `<span class="tg ${this._hid && this._hid.has("b" + n) ? "off" : ""}" data-k="b${n}"><i style="background:${col(n, i)}"></i>${names[i]}${vals && vals[i] != null ? ` <em>${fmt(vals[i])} ${m.unit}</em>` : ""}</span>`).join("");
        if (eon && this._eonOn())
          h += ns.filter(n => eon[Y - n]).map(n => `<span class="tg ${this._hid && this._hid.has("e" + n) ? "off" : ""}" data-k="e${n}"><i style="background:${this._shades[Math.min(n, 3)]}"></i>E.ON (${Y - n}) <em>${fmt(eon[Y - n])} ${m.unit}</em></span>`).join("");
        if (temps && this._tempsOn() && this._single()) {
          h += `<div class="lgt">` + Object.entries(TEMPS).map(([k, s]) => {
            const arr = temps[k] || [];
            const avg = arr.length ? arr.reduce((a, x) => a + x.mean, 0) / arr.length : null;
            return `<span class="tg tt">${s.label}${avg != null ? ` <em>${fmtT(avg)}</em>` : ""}</span>`;
          }).join("") + `</div>`;
        }
        el.innerHTML = h;
        el.querySelectorAll("[data-k]").forEach(x => x.onclick = () => {
          this._hid = this._hid || new Set(); const k = x.dataset.k;
          this._hid.has(k) ? this._hid.delete(k) : this._hid.add(k);
          this._apply(); this._legend(); });
      };
      draw(null, null, null);
      if (!this._hass) return;
      const [vals, eon, temps] = await Promise.all([Promise.all(ns.map(n => this._total(n, ids))), this._eonYears(), this._tempStats()]);
      if (token !== this._lgTok) return;
      this._bv = {}; ns.forEach((n, i) => { this._bv[n] = vals[i]; });
      this._tempSeries = temps || {};
      draw(vals, eon, temps);
      const bsig = this._kind + this._anchor().getTime() + [...this._sel].join();
      if (this._bsig !== bsig || this._kind === "year") { this._bsig = bsig; this._renderBar(); }
      this._apply(); // zero-value / hidden series drop out of the graph
    }
    // graph tooltip: Aether Opaline masks the page scroller (top fade), which keeps any backdrop-filter inside the page from blurring
    // what is behind it. So the card's tooltip stays hidden in place and a copy is drawn on <body>, like the calendar modal.
    _syncTip(root) {
      if (this._pinTip && !this._tipOff) return;   // a clicked tooltip stays as it is until scroll or the next click
      const t = root.querySelector(".sgc-tooltip"), shown = t && t.isConnected && t.style.display !== "none" && t.childNodes.length;
      if (!shown || this._tipOff) { if (this._tipHost) this._tipHost.style.display = "none"; return; }
      if (!this._tipHost || !this._tipHost.isConnected) {
        const host = document.createElement("div"), sr = host.attachShadow({ mode: "open" });
        let css = [...root.querySelectorAll("style")].map(x => x.textContent).join("\n");
        try { css += [...root.adoptedStyleSheets].map(sh => [...sh.cssRules].map(r => r.cssText).join("\n")).join("\n"); } catch (e) {}
        const st = document.createElement("style");
        st.textContent = css + `\n.sgc-tooltip{visibility:visible!important;background:rgba(30,28,40,.92)!important;border:1px solid rgba(255,255,255,.18)!important;backdrop-filter:blur(12px);-webkit-backdrop-filter:blur(12px);color:#fff;box-shadow:0 8px 28px rgba(0,0,0,.4)!important;border-radius:10px!important;text-shadow:none}`;
        sr.appendChild(st);
        host.style.cssText = `position:fixed;left:0;top:0;width:0;height:0;z-index:2147483001;pointer-events:none;font-family:${getComputedStyle(this).fontFamily}`;
        document.body.appendChild(host); this._tipHost = host;
      }
      const host = this._tipHost, sr = host.shadowRoot, r = t.getBoundingClientRect(), c = t.cloneNode(true);
      c.setAttribute("style", `${t.getAttribute("style") || ""};position:fixed;left:${r.left}px;top:${r.top}px;right:auto;bottom:auto;transform:none;margin:0;box-sizing:border-box;width:${r.width}px;display:block`);
      const old = sr.querySelector(".sgc-tooltip"); old ? old.replaceWith(c) : sr.appendChild(c);
      host.style.display = "";
      // always fully on screen: if it does not fit to the right of the point, put it to the left of the point; last resort: clamp
      const M = 8, vw = document.documentElement.clientWidth || innerWidth, vh = innerHeight, cr = c.getBoundingClientRect(), w = cr.width, h = cr.height;
      const px = this._px != null ? this._px : r.left;
      let left = r.left, top = r.top;
      if (left + w > vw - M) left = px - w - 14;
      if (left < M) left = Math.min(Math.max(M, r.left), vw - w - M);
      left = Math.max(M, Math.min(left, vw - w - M));
      top = Math.max(M, Math.min(top, vh - h - M));
      c.style.left = left + "px"; c.style.top = top + "px";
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
    // year graph: nothing but our E.ON price may sit on top of the bars (no card value labels, min/max markers)
    _skinKind() { return this._kind === "year" ? "\n.sgc-data-label,.sgc-data-labels,.sgc-extrema,[class*='sgc-extrema'],[class*='sgc-data-label']{display:none!important}" : ""; }
    _stripDelta(root) { // the card's red/green change next to a value (e.g. 21%) is not wanted
      root.querySelectorAll(".sgc-tooltip .sgc-tt-val").forEach(v => {
        v.querySelectorAll("span,b,i,em").forEach(x => x.remove());
        const t = v.textContent, n = t.replace(/\s*[(\[]?[+\-−▲▼↑↓]?\s*\d+(?:[.,]\d+)?\s*%[)\]]?/g, "").trim();
        if (n !== t.trim()) v.textContent = n;
      });
    }
    _fixTip(root) {
      this._stripDelta(root);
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
        // the source of the local series: the boiler (gas) or the entry breaker (electricity)
        const nt = el.textContent, src = METRICS[this._metric].src || (this._metric === "gas" ? "Boiler" : "Breaker");
        const mm = this._multi ? null : nt.match(/^(Total|Heating|Hot water|Consumption)\b\s*(.*)$/i);
        if (mm) { const k = mm[1].toLowerCase(), part = k === "heating" ? " heating" : k === "hot water" ? " hot water" : ""; el.textContent = `${src}${part} ${mm[2]}`.trim(); }
      });
      // a boiler / breaker row without data for that month (value "—" or 0) is not shown
      root.querySelectorAll(".sgc-tooltip .sgc-tt-row").forEach(row => {
        const nm = row.querySelector(".sgc-tt-name"), v = row.querySelector(".sgc-tt-val");
        if (!nm || !v || !/^(Boiler|Breaker)\b/.test(nm.textContent.trim())) return;
        const n = this._parseNum(v.textContent), tt = root.querySelector(".sgc-tooltip .sgc-tt-time"), ym = nm.textContent.match(/\b(20\d\d)\b/), mi = this._monthIdx(tt && tt.textContent);
        // our own month totals from the recorder are the authority: no boiler data that month, no boiler row
        const lv = ym && mi != null ? this._localVal(nm.textContent, +ym[1], mi) : undefined;
        if (n == null || n === 0 || lv === null || lv === 0) row.remove();
      });
      this._addCost(root);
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
        if (this._noLocal) return false;
      }
      const m = METRICS[this._metric], keys = Object.keys(m.series);
      if (m.multi) { const [st, en, per] = this._range(n);
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: st.toISOString(), end_time: en.toISOString(),
          statistic_ids: keys.map(k => m.series[k].id), period: per, types: ["change", "mean"] });
        return keys.some(k => ((r && r[m.series[k].id]) || []).some(x => (x.change || 0) !== 0 || (x.mean || 0) !== 0)); }
      const sel = keys.length > 1 ? (window.hcnEcSel[this._metric] || "total") : keys[0];
      const ids = sel === "total" ? keys.map(k => m.series[k].id) : [m.series[sel].id];
      const v = await this._total(n, ids);
      return v != null && Math.abs(v) > 0.0001;
    }
    async _gatePrev(root) {
      const btn = root && root.querySelector(".sgc-dp-prev");
      if (!btn || !this._hass) return;
      const a = this._anchor();
      const sig = this._kind + "|" + this._metric + "|" + (window.hcnEcSel[this._metric] || "total") + "|" + a.toISOString().slice(0, 10);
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
      this._mo = new MutationObserver(() => { clearTimeout(this._lt); this._lt = setTimeout(() => { this._legend(); this._gatePrev(root); this._alignDp(); this._tightY(root); this._costLabels(root); }, 60); });
      this._mo.observe(root, { subtree: true, childList: true, characterData: true });
      // click on a point: its tooltip stays (until scroll); clicking another point replaces it
      if (this._clkRoot !== root) {
        this._clkRoot = root;
        // tooltips open on click / tap only, never on hover: the card never sees mouse hovering over the plot, a click replays
        // one move on the clicked spot (so the card draws its tooltip there) and the card never sees the pointer leave.
        const inPlot = e => e.composedPath().some(x => x.classList && (x.classList.contains("sgc-plot-wrap") || x.classList.contains("sgc-svg")));
        const HOVER = ["mousemove", "mouseover", "mouseout", "mouseenter", "mouseleave", "pointermove", "pointerover", "pointerout", "pointerenter", "pointerleave"];
        const quiet = e => { if (this._synth || !e.isTrusted || e.buttons || !inPlot(e)) return; e.stopImmediatePropagation(); };
        HOVER.forEach(t => root.addEventListener(t, quiet, true));
        const fire = (el, types, x, y) => {
          this._synth = true;
          try { for (const t of types) { const P = t.startsWith("pointer") ? PointerEvent : MouseEvent; el.dispatchEvent(new P(t, { bubbles: !/enter|leave/.test(t), composed: true, clientX: x, clientY: y, pointerType: "mouse", pointerId: 1, isPrimary: true })); } } catch (err) {}
          this._synth = false;
        };
        this._tipHide = () => { const el = this._lastEl; this._lastEl = null; if (el && el.isConnected) fire(el, ["pointerout", "pointerleave", "mouseout", "mouseleave"], -1, -1); };
        root.addEventListener("click", e => { if (!inPlot(e) || !e.isTrusted) return; const el = e.composedPath()[0]; if (this._lastEl && this._lastEl !== el) this._tipHide(); this._lastEl = el; fire(el, ["pointerover", "pointerenter", "mouseover", "mouseenter", "pointermove", "mousemove"], e.clientX, e.clientY); }, true);
        // a click anywhere else closes it
        addEventListener("click", e => { if (!this._pinTip || e.composedPath().includes(this)) return; this._pinTip = false; this._tipOff = true; this._tipHide(); this._syncTip(root); }, true);
        root.addEventListener("click", e => {
          if (!e.composedPath().some(x => x.classList && (x.classList.contains("sgc-plot-wrap") || x.classList.contains("sgc-svg")))) return;
          this._pinTip = false; this._tipOff = false; clearTimeout(this._pt); if (e.clientX != null) { this._px = e.clientX; this._py = e.clientY; }
          this._pt = setTimeout(() => {
            const t = root.querySelector(".sgc-tooltip"), shown = t && t.isConnected && t.style.display !== "none" && t.childNodes.length;
            this._syncTip(root);
            if (!shown) return;
            if (window.hcnUnpin && window.hcnUnpin.o !== this) window.hcnUnpin.f();
            this._pinTip = true;
            window.hcnUnpin = { o: this, f: () => { this._pinTip = false; this._tipOff = true; this._syncTip(root); } };
          }, 40);
        }, true);
      }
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
    // Day / Month / Year at the bottom right; the card's own picker (this day / month / year, prev / next, calendar) is at the top
    _renderKinds() {
      const kr = this.shadowRoot.querySelector(".kr"); if (!kr) return;
      const kinds = (this.getAttribute("kinds") || "").split(",").filter(x => KIND[x]);
      kr.innerHTML = kinds.length ? `<span class="seg">${kinds.map(x => `<button data-kind="${x}" class="${x === this._kind ? "on" : ""}">${KIND[x].word[0].toUpperCase() + KIND[x].word.slice(1)}</button>`).join("")}</span>` : "";
      kr.querySelectorAll("[data-kind]").forEach(x => x.onclick = () => { if (x.dataset.kind === this._kind) return;
        this._k = x.dataset.kind; this._pgSig = ""; this._bsig = ""; this._sel = new Set(); this._bv = null;
        if (this._hid) this._hid = new Set([...this._hid].filter(h => h.startsWith("s:")));
        this._build(); });
    }
    _renderBar() {
      const k = KIND[this._kind], tb = this.shadowRoot.querySelector(".tb");
      if (!tb) return;
      this._renderKinds();
      if (this._multi) { tb.innerHTML = ""; return; }
      const b = (attr, val, text, on) => `<button class="${on ? "on" : ""}" data-${attr}="${val}">${text}</button>`;
      // Bars / Lines for the local series (boiler / meter) and, when E.ON/temps are shown, separately: mix and match
      const eon = this._eonOn(), temps = false, local = METRICS[this._metric].src || (this._metric === "gas" ? "Boiler" : "Local");
      // phones: the same choices as dropdowns
      const dd = (attr, val, label) => `<label class="dsel">${label ? `<i class="tl">${label}</i>` : ""}<select data-s="${attr}">${["bars", "lines"].map(v =>
        `<option value="${v}" ${val === v ? "selected" : ""}>${v === "bars" ? "Bars" : "Lines"}</option>`).join("")}</select></label>`;
      tb.innerHTML = `<span><span class="mbtn">${this._noLocal ? "" : `${(eon || temps) ? `<i class="tl">${local}</i>` : ""}${b("m", "bars", "Bars", this._mode === "bars")}${b("m", "lines", "Lines", this._mode === "lines")}`}${eon ? `<i class="tl eo">E.ON</i>${b("em", "bars", "Bars", this._emode === "bars")}${b("em", "lines", "Lines", this._emode === "lines")}` : ""}${temps ? `<i class="tl eo">Temp</i>${b("tm", "bars", "Bars", this._tmode === "bars")}${b("tm", "lines", "Lines", this._tmode === "lines")}` : ""}</span>
        <span class="msel">${this._noLocal ? "" : dd("m", this._mode, (eon || temps) ? local : "")}${eon ? dd("em", this._emode, "E.ON") : ""}${temps ? dd("tm", this._tmode, "Temp") : ""}</span></span>
        <span class="cm">${this._kind === "year" ? "Years" : "Compare"} ${this._chips(b)}</span>`;
      tb.querySelectorAll("[data-k]").forEach(x => x.onclick = () => { const k = +x.dataset.k;
        this._sel.has(k) ? this._sel.delete(k) : this._sel.add(k); this._renderBar(); this._apply(); this._legend(); });
      tb.querySelectorAll("[data-m]").forEach(x => x.onclick = () => { this._mode = x.dataset.m; this._renderBar(); this._apply(); });
      tb.querySelectorAll("[data-em]").forEach(x => x.onclick = () => { this._emode = x.dataset.em; this._renderBar(); this._apply(); });
      tb.querySelectorAll("[data-tm]").forEach(x => x.onclick = () => { this._tmode = x.dataset.tm; this._renderBar(); this._apply(); });
      tb.querySelectorAll("select[data-s]").forEach(x => x.onchange = () => { if (x.dataset.s === "em") this._emode = x.value; else if (x.dataset.s === "tm") this._tmode = x.value; else this._mode = x.value; this._renderBar(); this._apply(); });
    }
  }

  const CSS = `
  :host{display:block}
  .chart{position:relative;z-index:0;border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:18px 20px;margin-top:22px;color:var(--fg,#fff);
    --primary-color:#fff;--accent-color:#fff;--rgb-primary-color:255,255,255;--text-primary-color:#1a1530;--mdc-theme-primary:#fff;--sgc-period-highlight-color:rgba(255,255,255,.08);--primary-text-color:#fff;--secondary-text-color:rgba(255,255,255,.65);--divider-color:rgba(255,255,255,.14);--ha-card-background:transparent;--ha-card-backdrop-filter:none;--ha-card-border-width:0;--ha-card-border-color:transparent;--ha-card-box-shadow:none;--card-background-color:transparent}
  /* the card's blur sits on a layer behind it, not on .chart: a backdrop-filter on .chart would stop the graph tooltip
     inside it from blurring the page, and the tooltip must look exactly like the calendar modal */
  :host([flat]) .chart{background:none;border:0;padding:0;margin-top:0}   /* flat: no card behind the graph (modals) */
  :host([flat]) .chart::before{display:none}
  .chart::before{content:"";position:absolute;inset:-1px;z-index:-1;border-radius:inherit;pointer-events:none;backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2)}
  h3{margin:0 0 6px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75))}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5));margin-left:8px}
  .host{min-height:150px;display:block;position:relative} .host>*{display:block}
  .hcn-cost{position:absolute;left:0;top:0;width:0;height:0;pointer-events:none;z-index:2}
  .hcn-cost span{position:absolute;transform:translateX(-50%);text-align:center;line-height:1;color:#fff;white-space:nowrap;text-shadow:0 0 4px rgba(0,0,0,.45)}
  .hcn-cost b{display:block;font-size:10px;font-weight:700}.hcn-cost i{display:block;font-style:normal;font-size:7px;letter-spacing:.5px;opacity:.7;margin-top:1px}
  .lgd{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(170px,22%),1fr));justify-items:start;text-align:left;gap:4px 28px;margin-top:6px;font-size:11px;font-weight:600;letter-spacing:.5px;color:var(--fg-2,rgba(255,255,255,.8))}
  h3{display:flex;justify-content:space-between;align-items:center;position:relative;z-index:1;pointer-events:none;width:100%}
  .kr{display:flex;justify-content:flex-end;margin-top:10px}
  .kr .seg{display:inline-flex;gap:2px;padding:4px;border-radius:999px;background:rgba(255,255,255,.10);border:1px solid var(--line,rgba(255,255,255,.14))}
  .kr .seg button{height:30px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--fg-3,rgba(255,255,255,.6));font:inherit;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;cursor:pointer;transition:background .25s,color .25s;margin:0}
  .kr .seg button:hover{background:rgba(255,255,255,.08)}
  .kr .seg button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
  h3 .kt{pointer-events:auto;display:inline-flex;gap:4px}
  h3 .kt button{background:rgba(255,255,255,.1);border:0;border-radius:8px;color:#fff;font:inherit;font-size:11px;letter-spacing:.5px;text-transform:uppercase;padding:4px 10px;cursor:pointer}
  h3 .kt button.on{background:rgba(255,255,255,.3)}
  h3 .cal{background:rgba(255,255,255,.1);border:0;border-radius:8px;color:#fff;padding:3px 8px;cursor:pointer;font-size:13px}
  .lgd .tg{cursor:pointer;user-select:none;display:flex;align-items:baseline;justify-self:start;min-width:0}
  .lgd .tg i{flex:none;align-self:center}
  .lgd .tg.off{opacity:.4;text-decoration:line-through}
  .lgd .lgt{grid-column:1/-1;display:grid;grid-template-columns:repeat(2,max-content);gap:4px 28px}
  .lgd .tg.tt{cursor:default}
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
    .lgd .lgt{grid-template-columns:repeat(2,minmax(0,1fr));gap:4px 12px}
    .chart{padding:12px;margin-top:1rem}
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
  .sgc-tooltip{min-width:0!important;padding:6px 8px!important}
  .sgc-tooltip .sgc-tt-row{gap:4px!important}
  .sgc-tt-total,.sgc-tt-delta{display:none!important}
  .sgc-zoom-brush,.sgc-zoom-ctl,[class*='sgc-zoom-']{display:none!important}
  .sgc-tt-val>span{display:none!important}
  .sgc-tt-val{min-width:0;margin-left:6px!important;text-align:right}
  .sgc-tt-row.hcn-th{font-size:9px;letter-spacing:1px;text-transform:uppercase;opacity:.6;border-bottom:1px solid rgba(255,255,255,.16);padding-bottom:3px;margin-bottom:3px}
  .sgc-tt-cost{margin-left:6px;min-width:52px;text-align:right;font-weight:500;color:#fff;white-space:nowrap}
  .sgc-dp-panel{visibility:hidden!important;pointer-events:none!important;left:auto!important;right:0!important;width:50%!important;min-width:260px;max-width:100%;box-sizing:border-box}
  @media (max-width:640px){.sgc-dp-panel{width:100%!important;left:0!important}}
  .sgc-legend{background:none!important;border:0!important;box-shadow:none!important;backdrop-filter:none!important;-webkit-backdrop-filter:none!important;display:inline-flex!important;width:fit-content!important;max-width:100%;padding:0;color:#fff}
  .sgc-detail-legend,.sgc-detail-legend-wrap,.sgc-legend-wrap{display:none!important}
  .sgc-legend{margin-top:4px!important;font-size:11px!important}  .sgc-legend-wrap,.sgc-detail-legend-wrap{display:block;background:none!important}`;

  if (!customElements.get("hcn-energy-chart")) customElements.define("hcn-energy-chart", HcnEnergyChart);
})();

// <hcn-eon-index metric="gas|electricity" .hass=...>
// Index input + send button (E.ON Myline) with an estimated meter index below it and an info modal.
// Estimate = last index sent to E.ON + consumption since it was sent (gas: boiler m³ x GAS_FACTOR, electricity: entry breaker kWh).
(() => {
  const SHOW_ALWAYS = false;   // later: show the card only while E.ON's "reading permitted" sensor is on
  const GAS_FACTOR = 0.9;     // the boiler overestimates the gas it burns
  const CFG = {
    gas: { title: "Gas meter index", unit: "m³", factor: GAS_FACTOR, index: "sensor.eon_myline_002103768174_index_gaz", win: "sensor.eon_myline_002103768174_citire_permisa",
      input: "input_number.gas_meter_reading", button: "button.eon_myline_002103768174_trimite_index_gaz",
      stats: [],
      info: [["Estimated index", "<b>last index sent</b> (the estimate on top of it needs a gas consumption sensor, which is gone)"],
             ["Last index sent", "the index you last sent to E.ON."],
             ["Value sent to E.ON", "the number in the input field. The send button sends exactly that value."]] },
    electricity: { title: "Electricity meter index", unit: "kWh", factor: 1, index: "sensor.eon_myline_002203174810_index_energie_electrica", win: "sensor.eon_myline_002203174810_citire_permisa",
      input: "input_number.energy_meter_reading", button: "button.eon_myline_002203174810_trimite_index_energie_electrica",
      stats: ["sensor.entryway_circuit_breaker_total_energy"],
      info: [["Estimated index", "<b>last index sent</b> + <b>kWh since the send</b>"],
             ["Last index sent", "the index you last sent to E.ON."],
             ["kWh since the send", "the energy the entryway circuit breaker has counted since that index was sent."],
             ["Value sent to E.ON", "the number in the input field. The send button sends exactly that value."]] },
  };
  const num = v => { const n = parseFloat(v); return isNaN(n) ? null : n; };
  const fmt = (v, d = 0) => v == null ? "–" : v.toLocaleString(undefined, { maximumFractionDigits: d });
  const CSS = `
  :host{display:block}
  *{box-sizing:border-box;font-family:inherit}
  .c{position:relative;max-width:380px;border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:12px 14px;margin:1rem 0 16px;color:var(--fg,#fff);backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2)}
  .h{display:flex;align-items:center;justify-content:space-between;gap:8px;margin:0 0 8px}
  h3{margin:0;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75))}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5));margin-left:8px}
  .i{width:22px;height:22px;border-radius:50%;border:1px solid rgba(255,255,255,.3);background:none;color:inherit;font:italic 700 12px/1 serif;cursor:pointer;padding:0;flex:none}
  .i:hover{background:rgba(255,255,255,.12)}
  .row{display:flex;gap:10px;align-items:stretch}
  .in{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;border-radius:12px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.14);padding:6px 12px}
  .in input{flex:1;min-width:0;background:none;border:none;outline:none;color:inherit;font-size:20px;font-weight:600;line-height:1.2;padding:0;-moz-appearance:textfield}
  .in input::-webkit-outer-spin-button,.in input::-webkit-inner-spin-button{-webkit-appearance:none;margin:0}
  .in small{font-size:13px;opacity:.65}
  .send{border-radius:12px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.16);color:inherit;font-size:13px;font-weight:700;letter-spacing:1px;text-transform:uppercase;padding:0 16px;cursor:pointer}
  .send:hover{background:rgba(255,255,255,.26)}.send:disabled{opacity:.4;cursor:default}
  .est{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 10px;margin-top:8px;font-size:12px;color:var(--fg-2,rgba(255,255,255,.75));cursor:pointer;width:fit-content}
  .est b{font-size:15px;color:var(--fg,#fff)}
  .est:hover b{text-decoration:underline}`;
  const MCSS = `
  *{box-sizing:border-box;font-family:inherit}
  .bd{position:fixed;inset:0;background:transparent}
  .m{position:fixed;width:min(360px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;margin:0;padding:14px 16px;border-radius:14px;background:rgba(255,255,255,.10);backdrop-filter:blur(24px) saturate(1.3);-webkit-backdrop-filter:blur(24px) saturate(1.3);border:1px solid rgba(255,255,255,.14);box-shadow:0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35);color:#fff;font-size:13px;line-height:1.5}
  h4{margin:0 0 12px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:rgba(255,255,255,.75)}
  p{margin:0 0 10px}p b{font-weight:700}.k{display:block;font-size:11px;letter-spacing:1px;text-transform:uppercase;color:rgba(255,255,255,.55)}
  button{margin-top:6px;border-radius:10px;border:1px solid rgba(255,255,255,.25);background:rgba(255,255,255,.14);color:#fff;font-size:12px;font-weight:600;letter-spacing:1px;text-transform:uppercase;padding:10px 18px;cursor:pointer}`;

  class HcnEonIndex extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._cons = null; this._key = ""; this._at = 0; this._busy = false; }
    get _c() { return CFG[this.getAttribute("metric")] || CFG.gas; }
    connectedCallback() { this._render(); }
    disconnectedCallback() { this._closeInfo(); }
    set hass(h) { this._hass = h; this._load(); this._update(); }
    _idx() { const s = this._hass && this._hass.states[this._c.index]; if (!s) return {}; const a = s.attributes || {};
      return { last: num(a["Index propus pentru facturare"]) ?? num(s.state), sent: a["Trimis la"] || null, win: a["Perioadă transmitere index"] }; }
    async _load() {
      const { sent } = this._idx(), key = this._c.index + "|" + sent;
      if (!sent || this._busy || (key === this._key && Date.now() - this._at < 6e5)) return;
      this._busy = true;
      try {
        const start = new Date(sent.replace(" ", "T")); start.setMinutes(0, 0, 0);
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: start.toISOString(), statistic_ids: this._c.stats, period: "hour", types: ["change"] });
        this._cons = this._c.stats.reduce((t, id) => t + (r[id] || []).reduce((x, p) => x + (p.change || 0), 0), 0);
        this._key = key; this._at = Date.now();
      } catch (e) { console.warn("[hcn-eon-index] statistics unavailable", e); this._cons = null; }
      this._busy = false; this._update();
    }
    _estimate() { const { last } = this._idx(); return last == null || this._cons == null ? null : Math.round(last + this._cons * this._c.factor); }
    _render() {
      const c = this._c;
      this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="c"><div class="h"><h3>${c.title}<b></b></h3><button class="i" title="Info">i</button></div>
        <div class="row"><label class="in"><input type="number" inputmode="numeric" step="1"><small>${c.unit}</small></label><button class="send">Send</button></div>
        <div class="est" title="Click to use as the index"><span>Estimated index</span><b></b></div></div>`;
      const q = s => this.shadowRoot.querySelector(s);
      q(".i").onclick = () => this._info();
      q("input").onchange = e => { const v = num(e.target.value); if (v != null) this._hass.callService("input_number", "set_value", { entity_id: c.input, value: v }); };
      q(".est").onclick = () => { const v = this._estimate(); if (v != null) this._hass.callService("input_number", "set_value", { entity_id: c.input, value: v }); };
      q(".send").onclick = () => {
        const v = num(this._hass.states[c.input] && this._hass.states[c.input].state);
        if (v == null) return;
        if (confirm(`Send index ${fmt(v)} ${c.unit} to E.ON?`)) this._hass.callService("button", "press", { entity_id: c.button });
      };
      this._update();
    }
    _update() {
      if (!this._hass || !this.shadowRoot.querySelector(".c")) return;
      const c = this._c, q = s => this.shadowRoot.querySelector(s), st = this._hass.states, inp = q("input");
      const open = st[c.win] && st[c.win].state === "Da";
      this.style.display = SHOW_ALWAYS || open ? "" : "none";
      const hv = st[c.input], v = hv && num(hv.state);
      if (this.shadowRoot.activeElement !== inp) inp.value = v == null ? "" : v;
      q(".send").disabled = v == null;
      const e = this._estimate(), x = this._idx();
      q(".est b").textContent = e == null ? "–" : `${fmt(e)} ${c.unit}`;
      q("h3 b").textContent = x.last != null ? `last sent ${fmt(x.last)} ${c.unit}` : "";
    }
    _info() {
      const c = this._c, host = document.createElement("div");
      host.style.cssText = "position:fixed;z-index:2147483000;left:0;top:0;width:0;height:0";
      ["pointerdown", "mousedown", "touchstart", "click"].forEach(t => host.addEventListener(t, e => e.stopPropagation()));
      const sr = host.attachShadow({ mode: "open" });
      sr.innerHTML = `<style>${MCSS}</style><div class="bd"></div><div class="m"><h4>${c.title}</h4>${c.info.map(([k, t], i) => i === 0 ? `<p><span class="k">${k}</span>${t}</p>` : `<p><b>${k}</b>: ${t}</p>`).join("")}<button>Close</button></div>`;
      sr.querySelector(".bd").onclick = sr.querySelector("button").onclick = () => this._closeInfo();
      this._esc = e => { if (e.key === "Escape") this._closeInfo(); }; addEventListener("keydown", this._esc, true);
      document.body.appendChild(host); this._pop = host;
      const b = this.shadowRoot.querySelector(".i").getBoundingClientRect(), m = sr.querySelector(".m"), w = m.offsetWidth;
      m.style.left = Math.max(12, Math.min(innerWidth - w - 12, b.right - w)) + "px"; m.style.top = Math.min(b.bottom + 6, Math.max(12, innerHeight - m.offsetHeight - 12)) + "px";
    }
    _closeInfo() { if (this._pop) { this._pop.remove(); this._pop = null; } if (this._esc) { removeEventListener("keydown", this._esc, true); this._esc = null; } }
  }
  if (!customElements.get("hcn-eon-index")) customElements.define("hcn-eon-index", HcnEonIndex);
})();
