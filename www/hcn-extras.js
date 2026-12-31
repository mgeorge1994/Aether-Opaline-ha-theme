// Extra widgets for the Aether Opaline gas / electricity pages.
//  <hcn-donut .heading="" .items=[{n,v}] .unit="kWh">     donut + legend
//  <hcn-gas-share .hass=...>                              share per device for today / this month / this year
(() => {
  const PIE = ["#6699ff", "#5cb85c", "#ffa726", "#5bc0de", "#d4e157", "#26c6da", "#7e57c2", "#ef5350", "#ab47bc", "#90a4ae"];
  const CSS = `
  :host{display:block;max-width:600px}*{box-sizing:border-box}
  .card{position:relative;border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:18px 20px;margin-top:22px;color:var(--fg,#fff);backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2)}
  h3{margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75));display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5));margin-left:8px}
  .tabs{display:inline-flex;gap:2px;padding:4px;border-radius:999px;background:rgba(255,255,255,.10);border:1px solid var(--line,rgba(255,255,255,.14))}
  .tabs button{height:30px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--fg-3,rgba(255,255,255,.6));font:inherit;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;cursor:pointer;transition:background .25s,color .25s;margin:0}
  .tabs button:hover{background:rgba(255,255,255,.08)}
  .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
  .donut{display:flex;align-items:center;gap:16px}
  .donut svg{width:170px;flex:none}.donut .dt{fill:#fff;font-size:14px;font-weight:700}.donut .du{fill:rgba(255,255,255,.6);font-size:8px}
  .donut{flex-wrap:nowrap;align-items:center}
  .donut{cursor:pointer}
  .ptip{position:absolute;z-index:10;background:rgba(30,28,40,.95);border:1px solid rgba(255,255,255,.18);border-radius:12px;padding:10px 12px;font-size:12px;min-width:240px;max-width:min(380px,calc(100% - 16px));max-height:min(60vh,420px);overflow:auto;box-shadow:0 8px 28px rgba(0,0,0,.45);cursor:default;color:#fff}
  .ptip .h{opacity:.65;font-weight:700;margin-bottom:6px}
  .ptip .r{display:grid;grid-template-columns:10px minmax(0,1fr) auto;gap:2px 8px;padding:4px 0;align-items:baseline}
  .ptip .r i{width:10px;height:10px;border-radius:50%;align-self:center}.ptip .n{min-width:0;overflow-wrap:anywhere}.ptip .n strong{font-weight:700}
  .ptip .n small{display:block;opacity:.6;font-size:11px;line-height:1.35}.ptip .v{text-align:right;white-space:nowrap}.ptip .v b{font-weight:700;display:block}.ptip .v em{font-style:normal;opacity:.6;font-size:11px}
  .dl{flex:1 1 0;min-width:0;font-size:12px;display:grid;grid-template-columns:repeat(auto-fill,minmax(190px,1fr));gap:8px;align-content:center}
  .dl>div{display:grid;grid-template-columns:10px minmax(0,1fr);gap:2px 8px;align-items:baseline;background:rgba(255,255,255,.07);border-radius:10px;padding:8px 10px}
  .dl i{width:10px;height:10px;border-radius:50%;align-self:center}
  .dl .nm{min-width:0;overflow-wrap:anywhere;display:flex;flex-wrap:wrap;align-items:baseline;gap:0 8px}.dl .nm strong{font-weight:700}
  .dl .vl{white-space:nowrap}.dl .vl b{font-weight:700}.dl .vl em{font-style:normal;opacity:.55;font-size:11px;margin-left:5px}
  .dl .sub{grid-column:2;opacity:.6;font-size:11px;line-height:1.35}
  .none{font-size:12px;opacity:.55;padding:6px 0}
  @media (max-width:700px){:host{max-width:none}}
  @media (max-width:600px){.donut svg{width:110px}.donut{gap:10px}}
  @media (max-width:900px){.card{padding:14px;margin-top:1rem}}`;
  // pie details: tap the pie or its legend to get a tooltip listing ALL slices (name, value, share, detail)
  const PIES = new Map();
  const pieBind = (root, host) => {
    const close = () => root.querySelectorAll(".ptip").forEach(t => t.remove());
    root.querySelectorAll(".donut[data-pie]").forEach(d => d.onclick = e => {
      e.stopPropagation(); const card = d.closest(".card"), had = card.querySelector(".ptip"); close(); if (had) return;
      const P = PIES.get(d.dataset.pie); if (!P) return;
      const tip = document.createElement("div"); tip.className = "ptip";
      tip.innerHTML = `<div class="h">${P.title} · ${P.f(P.tot)}${P.unit ? " " + P.unit : ""}</div>` + P.items.map(x => `<div class="r"><i style="background:${x.c}"></i><span class="n"><strong>${x.n}</strong>${x.sub ? `<small>${x.sub}</small>` : ""}</span><span class="v"><b>${P.f(x.v)}${P.unit ? " " + P.unit : ""}</b><em>${(x.v / P.tot * 100).toFixed(1)}%</em></span></div>`).join("");
      tip.onclick = ev => ev.stopPropagation();
      card.appendChild(tip);
      const cr = card.getBoundingClientRect(), tw = tip.offsetWidth, th = tip.offsetHeight;
      tip.style.left = Math.max(8, Math.min(e.clientX - cr.left + 12, cr.width - tw - 8)) + "px";
      tip.style.top = Math.max(8, Math.min(e.clientY - cr.top + 12, cr.height - th - 8)) + "px";
    });
    if (host._pieOff) document.removeEventListener("click", host._pieOff);
    host._pieOff = close; document.addEventListener("click", close);
  };
  const pieHtml = (id, title, items, unit, f) => {   // items sorted, filtered; legend = top 5 + "+N more", full list in the tooltip
    const tot = items.reduce((t, x) => t + x.v, 0), r = 42, C = 2 * Math.PI * r; let off = 0;
    items.forEach((x, i) => { x.c = x.c || PIE[i % PIE.length]; });
    PIES.set(id, { title, items, tot, unit, f });
    const arcs = items.map(x => { const len = x.v / tot * C, el = `<circle r="${r}" cx="60" cy="60" fill="none" stroke="${x.c}" stroke-width="22" stroke-dasharray="${len} ${C - len}" stroke-dashoffset="${-off}" transform="rotate(-90 60 60)"/>`; off += len; return el; }).join("");
    const card = x => `<div><i style="background:${x.c}"></i><span class="nm"><strong>${x.n}</strong><span class="vl"><b>${f(x.v)}${unit ? " " + unit : ""}</b><em>${(x.v / tot * 100).toFixed(0)}%</em></span></span>${x.sub ? `<span class="sub">${x.sub}</span>` : ""}</div>`;
    const top = items.slice(0, 5), rest = items.slice(5), rs = rest.reduce((t, x) => t + x.v, 0);
    return `<div class="donut" data-pie="${id}"><svg viewBox="0 0 120 120">${arcs}<text x="60" y="${unit ? 58 : 64}" text-anchor="middle" class="dt">${f(tot)}</text>${unit ? `<text x="60" y="72" text-anchor="middle" class="du">${unit}</text>` : ""}</svg>
      <div class="dl">${top.map(card).join("")}${rest.length ? card({ n: `+${rest.length} more`, v: rs, c: "#90a4ae" }) : ""}</div></div>`;
  };
  const donut = (id, title, items, unit, lang, dec) => {
    items = items.filter(x => x.v > 0).map(x => ({ ...x })).sort((a, b) => b.v - a.v);
    if (!items.length) return `<div class="none">No data</div>`;
    return pieHtml(id, title, items, unit, v => v.toLocaleString(lang, { maximumFractionDigits: dec }));
  };

  class HcnDonut extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._h = ""; this._i = []; this._u = ""; this._pid = "x" + Math.random().toString(36).slice(2); }
    disconnectedCallback() { if (this._pieOff) document.removeEventListener("click", this._pieOff); }
    set heading(v) { this._h = v; this._draw(); } set items(v) { this._i = v || []; this._draw(); } set unit(v) { this._u = v; this._draw(); }
    connectedCallback() { this._draw(); }
    _draw() { const sig = JSON.stringify([this._h, this._i, this._u]); if (sig === this._sig) return; this._sig = sig;
      this.shadowRoot.innerHTML = `<style>${CSS}</style><div class="card"><h3>${this._h}</h3>${donut(this._pid, this._h, this._i, this._u, undefined, 2)}</div>`; pieBind(this.shadowRoot, this); }
  }

  const KINDS = [["day", "Day"], ["month", "Month"], ["year", "Year"]];
  const SETS = {
    // biggest consumers: the named devices, and everything else = whole-house breaker total minus those
    devices: { title: "Biggest consumers", unit: "kWh", dec: 2, rest: ["Everything else", "sensor.entryway_circuit_breaker_total_energy", "#90a4ae"], ser: [
      ["Fridge", "sensor.samsung_refrigerator_tp1x_ref_21k_energy", "#4fc3f7"], ["Air conditioner", "sensor.samsung_airconditioner_artik051_prac_20k_energy", "#26c6da"],
      ["TV (est.)", "sensor.tv_energy_estimate", "#ba68c8"], ["Projector (est.)", "sensor.projector_energy_estimate", "#ffaf00"], ["Livingroom ceiling (est.)", "sensor.light_livingroom_ceiling_energy_estimate", "#fdd835"],
      ["Bedroom wall (est.)", "sensor.light_bedroom_wall_energy_estimate", "#ff8a65"],
      ["Bed light (est.)", "sensor.light_bed_light_energy_estimate", "#f06292"],
      ["Office wall (est.)", "sensor.light_office_wall_energy_estimate", "#4db6ac"],
      ["Console light (est.)", "sensor.light_console_light_energy_estimate", "#aed581"],
      ["PlayStation 4 (est.)", "sensor.ps4_energy_estimate", "#8e24aa"], ["Left bulb (est.)", "sensor.light_left_bulb_energy_estimate", "#a1887f"],
      ["Right bulb (est.)", "sensor.light_right_bulb_energy_estimate", "#ffe082"],
      ["Hallway light (est.)", "sensor.light_hallway_light_energy_estimate", "#e57373"],
      ["Bathroom mirror (est.)", "sensor.light_bathroom_mirror_energy_estimate", "#dce775"]] },
  };
  const CSS2 = `
  .top{display:flex;align-items:center;gap:6px}
  .top button{font:inherit;color:#fff;cursor:pointer;border:0;background:rgba(255,255,255,.1);border-radius:8px;padding:4px 10px;font-size:12px;font-weight:600}
  .top button:disabled{opacity:.25;cursor:default}
  .top .lb{font-size:12px;font-weight:600;letter-spacing:0;text-transform:none;color:#fff;min-width:96px;text-align:center}
  .top .cw{position:relative;display:inline-block}
  .top input{position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer;color-scheme:dark}
  .foot{display:flex;justify-content:flex-end;margin-top:12px}`;
  class HcnGasShare extends HTMLElement {
    constructor() { super(); this.attachShadow({ mode: "open" }); this._k = "month"; this._o = 0; this._cr = null; this._v = null; this._pid = "g" + Math.random().toString(36).slice(2); }
    get _ser() { return this.getAttribute("set") === "devices" && window.hcnEcDeviceSeries ? window.hcnEcDeviceSeries().map(s => [s.label, s.id, s.color]) : this._set.ser; }   // devices: the live list from Home Assistant (hcn-energy-chart.js)
    get _set() { return SETS[this.getAttribute("set")] || SETS.devices; }
    set hass(h) { const first = !this._hass; this._hass = h; if (first) this._load(); }
    connectedCallback() { this._draw(); this._t = setInterval(() => this._load(), 300000); if (this.getAttribute("set") === "devices") { this._cf = () => { this._v = null; this._load(); }; window.addEventListener("hcn-ec-cat", this._cf); window.addEventListener("hcn-ec-devices", this._cf); } }
    disconnectedCallback() { clearInterval(this._t); if (this._cf) { window.removeEventListener("hcn-ec-cat", this._cf); window.removeEventListener("hcn-ec-devices", this._cf); } if (this._pieOff) document.removeEventListener("click", this._pieOff); }
    _range() { // [start, end] of the period shown (offset periods back from the current one)
      const n = new Date(), y = n.getFullYear(), m = n.getMonth(), d = n.getDate(), o = this._o;
      if (this._cr) { const p = k => { const [a, b, c] = k.split("-").map(Number); return new Date(a, b - 1, c); }, e = p(this._cr[1]); return [p(this._cr[0]), new Date(e.getFullYear(), e.getMonth(), e.getDate() + 1)]; }
      return this._k === "day" ? [new Date(y, m, d - o), new Date(y, m, d - o + 1)] : this._k === "month" ? [new Date(y, m - o, 1), new Date(y, m - o + 1, 1)] : [new Date(y - o, 0, 1), new Date(y - o + 1, 0, 1)];
    }
    _label() {
      const [a] = this._range(), l = this._hass && this._hass.language;
      if (this._cr) return "";
      if (this._k === "year") return String(a.getFullYear());
      if (this._k === "month") return a.toLocaleDateString(l, { month: "long", year: "numeric" });
      return this._o === 0 ? "Today" : this._o === 1 ? "Yesterday" : a.toLocaleDateString(l, { weekday: "short", day: "numeric", month: "short", year: a.getFullYear() !== new Date().getFullYear() ? "numeric" : undefined });
    }
    async _load() {
      if (!this._hass) return; const key = this._k + this._o + (this._cr || ""), [st, en] = this._range();
      try {
        const r = await this._hass.callWS({ type: "recorder/statistics_during_period", start_time: st.toISOString(), end_time: en.toISOString(), statistic_ids: [...this._ser.map(s => s[1]), ...(this._set.rest ? [this._set.rest[1]] : [])], period: this._cr ? "day" : this._k === "year" ? "month" : "hour", types: ["change"] });
        const sum = id => ((r && r[id]) || []).reduce((t, x) => t + (x.change || 0), 0);
        const cat = this.getAttribute("set") === "devices" ? window.hcnEcCat : null;   // energy filter (hcn-ec-filter)
        this._v = this._ser.filter(s => !cat || cat.has(s[1])).map(s => ({ n: s[0], c: s[2], v: sum(s[1]) }));
        if (this._set.rest && !cat) this._v.push({ n: this._set.rest[0], c: this._set.rest[2], v: Math.max(0, sum(this._set.rest[1]) - this._v.reduce((t, x) => t + x.v, 0)) });
      } catch (e) { this._v = []; }
      if (key === this._k + this._o + (this._cr || "")) this._draw();
    }
    _go(k, o) { this._k = k; this._cr = null; this._o = Math.max(0, o); this._v = null; this._draw(); this._load(); }
    _draw() {
      const lang = this._hass && this._hass.language, n = new Date();
      const ymd = d => d.toLocaleDateString("en-CA"), [rs, re] = this._range(), today = ymd(n), last = new Date(re.getFullYear(), re.getMonth(), re.getDate() - 1);
      const lbl = this._k === "day" || this._cr ? "" : this._label();
      this.shadowRoot.innerHTML = `<style>${CSS + CSS2}</style><div class="card"><h3><span>${this._set.title}</span>
        <hcn-day-picker calendar range day="${ymd(rs)}" to="${ymd(last) > today ? today : ymd(last)}" today="${today}" min="2020-01-01" ${lbl ? `label="${lbl}"` : ""}></hcn-day-picker></h3>
        ${this._v ? donut(this._pid, this._set.title, this._v, this._set.unit, lang, this._set.dec) : `<div class="none">Loading…</div>`}
        <div class="foot"><span class="tabs">${KINDS.map(([k, t]) => `<button data-k="${k}" class="${k === this._k ? "on" : ""}">${t}</button>`).join("")}</span></div></div>`;
      const r = this.shadowRoot; pieBind(r, this);
      r.querySelectorAll("[data-k]").forEach(b => b.onclick = () => this._go(b.dataset.k, 0));
      const dp = r.querySelector("hcn-day-picker"), day = k => { const [a, b, c] = k.split("-").map(Number); return new Date(a, b - 1, c); };
      dp.addEventListener("hcn-day", e => { e.stopPropagation(); const d = e.detail.delta;
        if (this._cr) { const sh = k => ymd(new Date(day(k).getFullYear(), day(k).getMonth(), day(k).getDate() + d)); this._cr = [sh(this._cr[0]), sh(this._cr[1])]; this._v = null; this._draw(); this._load(); }
        else this._go(this._k, this._o - d); });
      dp.addEventListener("hcn-day-set", e => { e.stopPropagation(); const { from, to, nav } = e.detail, N = new Date(), t0 = new Date(N.getFullYear(), N.getMonth(), N.getDate());
        if (nav && !this._cr) return this._go(this._k, this._o + (from < ymd(this._range()[0]) ? 1 : -1));
        if (!nav && this._k === "day" && from === to) return this._go("day", Math.round((t0 - day(from)) / 864e5));
        this._cr = [from, to]; this._v = null; this._draw(); this._load(); });
      r.querySelectorAll("[data-k]").forEach(b => b.onclick = () => this._go(b.dataset.k, 0));
    }
  }
  if (!customElements.get("hcn-donut")) customElements.define("hcn-donut", HcnDonut);
  if (!customElements.get("hcn-gas-share")) customElements.define("hcn-gas-share", HcnGasShare);
})();
