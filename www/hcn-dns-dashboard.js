// <hcn-dns-dashboard .hass=...>
// The Technitium DNS dashboard inside the Aether Opaline Internet page: range tabs (hour/day/week/month/year),
// stat tiles, one multi-line chart with every series the Technitium web UI draws, the query response / type /
// protocol breakdowns, top clients / domains / blocked domains, and the ad blocking switch.
// Data: www/technitium_history/dashboard.json, written every 5 minutes by scripts/Internet/technitium_history.py.
(() => {
  const RANGES = [["LastHour", "Hour"], ["LastDay", "Day"], ["LastWeek", "Week"], ["LastMonth", "Month"], ["LastYear", "Year"]];
  const SERIES = [
    ["Total", "#ffffff"], ["No Error", "#66bb6a"], ["Server Failure", "#ef5350"], ["NX Domain", "#ab47bc"], ["Refused", "#ff7043"],
    ["Authoritative", "#d4e157"], ["Recursive", "#26c6da"], ["Cached", "#7e57c2"], ["Blocked", "#ffa726"], ["Dropped", "#90a4ae"], ["Clients", "#42a5f5"],
  ];
  const SW = "switch.home_technitium_dns_enable_ad_blocking_technitium_dns";
  const PAUSE = [["5_minutes", "5 min"], ["10_minutes", "10 min"], ["30_minutes", "30 min"], ["60_minutes", "1 hour"], ["1_day", "1 day"]];
  const PIE = ["#6699ff", "#5cb85c", "#ffa726", "#5bc0de", "#d4e157", "#26c6da", "#7e57c2", "#ef5350", "#ab47bc", "#90a4ae"];
  const CSS = `
  :host{display:block}
  *{box-sizing:border-box}
  .card{position:relative;border-radius:var(--r,16px);background:rgba(255,255,255,.08);border:1px solid var(--line,rgba(255,255,255,.14));padding:18px 20px;margin-top:22px;color:var(--fg,#fff);backdrop-filter:blur(16px) saturate(1.2);-webkit-backdrop-filter:blur(16px) saturate(1.2)}
  h3{margin:0 0 10px;font-size:12px;font-weight:700;letter-spacing:2px;text-transform:uppercase;color:var(--fg-2,rgba(255,255,255,.75));display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
  h3 b{font-weight:600;letter-spacing:0;text-transform:none;color:var(--fg-3,rgba(255,255,255,.5))}
  .top{display:flex;gap:12px;align-items:center;justify-content:space-between;flex-wrap:wrap}
  .blk{display:flex;align-items:center;gap:14px}
  .blk .t{font-size:15px;font-weight:700}.blk .s{font-size:12px;opacity:.65;margin-top:2px}
  button{font:inherit;color:#fff;cursor:pointer;border:1px solid transparent;background:rgba(255,255,255,.1);border-radius:10px;padding:7px 14px;font-size:12px;font-weight:700;letter-spacing:.5px}
  button:hover{background:rgba(255,255,255,.18)}
  button.big{background:none;border:0;padding:8px 0;font-size:14px;border-radius:0;display:inline-flex;align-items:center;gap:8px}
  button.big:hover{background:none;opacity:.8}
  button.big.on{color:#81c784}
  button.big.off{color:#ef5350}
  .ctl-row{display:flex;align-items:center;justify-content:space-between;gap:20px;flex-wrap:wrap}
  select{appearance:none;-webkit-appearance:none;background:rgba(255,255,255,.1) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%23fff' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 10px center;border:1px solid rgba(255,255,255,.14);border-radius:10px;color:#fff;font:inherit;font-size:12px;font-weight:700;padding:8px 30px 8px 12px;cursor:pointer}
  select option{background:#2a2a30;color:#fff}
  @media (max-width:900px){.ctl-row{flex-direction:column;align-items:flex-start;gap:8px}}
  .pz{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;align-items:center;font-size:11px;font-weight:600;letter-spacing:1px;text-transform:uppercase;opacity:.9}
  .pz span{opacity:.6;margin-right:2px}
  .tabs{display:inline-flex;gap:2px;padding:4px;border-radius:999px;background:rgba(255,255,255,.10);border:1px solid var(--line,rgba(255,255,255,.14))}
  .tabs button{height:30px;padding:0 14px;border:0;border-radius:999px;background:transparent;color:var(--fg-3,rgba(255,255,255,.6));font:inherit;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;cursor:pointer;transition:background .25s,color .25s;margin:0}
  .tabs button:hover{background:rgba(255,255,255,.08)}
  .tabs button.on{background:rgba(255,255,255,.9);color:#1d1d1f}
  .tiles{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:10px;margin-top:14px}
  .tile{border-radius:12px;background:rgba(255,255,255,.07);padding:10px 12px;border-left:3px solid var(--c,#fff)}
  .tile b{display:block;font-size:20px;font-weight:700;line-height:1.1}.tile i{display:block;font-style:normal;font-size:11px;opacity:.65;margin-top:3px;letter-spacing:.3px}
  .plot{position:relative;margin-top:6px}
  svg{display:block;width:100%;height:auto;overflow:visible}
  .ax{font-size:12px;fill:rgba(255,255,255,.55)}.gl{stroke:rgba(255,255,255,.1);stroke-width:1}
  .lg{display:flex;flex-wrap:wrap;gap:6px 16px;margin-top:10px;font-size:11px;font-weight:600}
  .lg span{cursor:pointer;user-select:none;display:inline-flex;align-items:center;gap:6px}
  .lg span.off{opacity:.35;text-decoration:line-through}
  .lg i{width:12px;height:3px;border-radius:2px;display:inline-block}
  .tip{position:absolute;top:0;pointer-events:none;background:rgba(30,28,40,.92);border:1px solid rgba(255,255,255,.18);border-radius:10px;padding:8px 10px;font-size:11px;min-width:150px;z-index:3;backdrop-filter:blur(12px);display:none}
  .tip div{display:flex;justify-content:space-between;gap:14px;line-height:1.5}.tip em{font-style:normal;font-weight:700}
  .tip .h{opacity:.7;margin-bottom:3px;font-weight:700}
  .tip i{display:inline-block;width:8px;height:8px;border-radius:2px;margin-right:6px}
  .grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:16px}
  .grid .card{margin-top:22px}
  .row{display:grid;grid-template-columns:1fr auto;gap:2px 10px;font-size:12px;padding:5px 0;position:relative}
  .row .nm{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.row .v{font-weight:700;opacity:.9}
  .row .bar{grid-column:1/-1;height:3px;border-radius:2px;background:rgba(255,255,255,.08);overflow:hidden}.row .bar i{display:block;height:100%;background:var(--c,#fff);border-radius:2px}
  .donut{display:flex;align-items:center;gap:16px}
  .donut svg{width:170px;flex:none}.donut .dt{fill:#fff;font-size:15px;font-weight:700}
  .donut{flex-wrap:nowrap;align-items:center}
  .pies{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,440px),1fr));gap:0 16px}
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
  @media (max-width:600px){.donut svg{width:110px}.donut{gap:10px}}
  @media (max-width:900px){.card{padding:14px;margin-top:1rem}.grid .card{margin-top:1rem}.tiles{grid-template-columns:repeat(auto-fill,minmax(110px,1fr))}}
  `;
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
  const fmt = (v, l) => v == null ? "–" : (+v).toLocaleString(l);

  class HcnDnsDashboard extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this._range = "LastDay"; this._off = new Set(); this._data = null; this._at = 0;
    }
    get _sec() { return this.getAttribute("section") || "all"; }
    set hass(h) { const first = !this._hass; this._hass = h; if (first) this._draw(); else this._head(); }
    connectedCallback() { if (this._sec === "control") { this._draw(); return; } this._load(); this._timer = setInterval(() => this._load(), 60000); }
    disconnectedCallback() { clearInterval(this._timer); if (this._pieOff) document.removeEventListener("click", this._pieOff); }
    async _load() {
      try {
        const r = await fetch("/local/technitium_history/dashboard.json?t=" + Date.now(), { cache: "no-store" });
        if (r.ok) { this._data = await r.json(); this._draw(); }
      } catch (e) {}
    }
    _lang() { return (this._hass && this._hass.language) || undefined; }
    _head() { // only the ad blocking block re-renders on hass changes
      const el = this.shadowRoot.querySelector(".ctl"); if (!el) return;
      const html = this._ctl(); if (html !== this._ctlHtml) { this._ctlHtml = html; el.innerHTML = html; this._bindCtl(); }
    }
    _ctl() {
      const sw = this._hass && this._hass.states[SW], on = sw && sw.state === "on";
      if (!sw) return `<div class="none">Ad blocking switch not found</div>`;
      return `<div class="ctl-row"><button class="big ${on ? "on" : "off"}" data-tg="1">${on ? "● Ad blocking ON — tap to disable" : "○ Ad blocking OFF — tap to enable"}</button>
        ${on ? `<select data-p><option value="">Disable for…</option>${PAUSE.map(([k, l]) => `<option value="${k}">${l}</option>`).join("")}</select>` : ""}</div>`;
    }
    _bindCtl() {
      const r = this.shadowRoot;
      const tg = r.querySelector("[data-tg]");
      if (tg) tg.onclick = () => { const on = this._hass.states[SW].state === "on"; this._hass.callService("switch", on ? "turn_off" : "turn_on", { entity_id: SW }); };
      const sel = r.querySelector("select[data-p]");
      if (sel) sel.onchange = () => { if (sel.value) this._hass.callService("button", "press", { entity_id: `button.home_technitium_dns_disable_ad_blocking_for_${sel.value}_technitium_dns` }); sel.value = ""; };
    }
    _label(iso, short) {
      const d = new Date(iso), l = this._lang();
      if (this._range === "LastYear") return d.toLocaleDateString(l, { month: "short", year: short ? undefined : "numeric" });
      if (this._range === "LastWeek" || this._range === "LastMonth") return d.toLocaleDateString(l, { day: "numeric", month: "short" });
      return d.toLocaleTimeString(l, { hour: "2-digit", minute: "2-digit" });
    }
    _draw() {
      const R = this._data && this._data.ranges && this._data.ranges[this._range], sh = this.shadowRoot, l = this._lang();
      if (this._sec === "control") { sh.innerHTML = `<style>${CSS}</style><div class="card"><h3>Ad blocking<b>Technitium DNS</b></h3><div class="ctl"></div></div>`; this._ctlHtml = ""; this._head(); return; }
      if (!R) { sh.innerHTML = `<style>${CSS}</style><div class="card"><div class="none">Loading Technitium data…</div></div>`; return; }
      // donut + legend: items = [{ n, v, c?, sub? }]
      const donut = (title, items, unit) => { items = items.filter(x => x.v > 0).sort((x, y) => y.v - x.v);
        if (!items.length) return `<div class="card"><h3>${title}</h3><div class="none">No data</div></div>`;
        return `<div class="card"><h3>${title}</h3>${pieHtml("dns:" + title, title, items, unit || "", v => fmt(v, l))}</div>`; };
      const pie = (title, c) => donut(title, c.labels.map((n, i) => ({ n, v: c.datasets[0].data[i] })), "queries");
      const st = this._hass ? this._hass.states : {}, num = id => st[id] && !isNaN(+st[id].state) ? +st[id].state : 0;
      const split = [{ n: "Allowed", v: Math.max(0, (R.stats.totalQueries || 0) - (R.stats.totalBlocked || 0)), c: "#81c784" }, { n: "Blocked", v: R.stats.totalBlocked || 0, c: "#ffa726" }];
      const grp = {}; // connected devices from the router, grouped by how they connect; the legend names them
      if (this._hass) for (const e of Object.values(this._hass.states)) { const at = e.attributes;
        if (!e.entity_id.startsWith("device_tracker.") || at.source_type !== "router" || e.state !== "home") continue;
        const g = at.connection === "wired" ? "Wired" : at.connection === "host" ? (at.band ? "Wi-Fi " + at.band.replace("G", " GHz").replace("2 GHz", "2.4 GHz") : "Wi-Fi") : at.connection === "guest" ? "Guest Wi-Fi" : "Other";
        (grp[g] = grp[g] || []).push((at.friendly_name || at.host_name || e.entity_id).trim()); }
      const conn = Object.entries(grp).map(([n, a]) => ({ n, v: a.length, sub: a.sort().join(", ") }));
      const byIp = {}; // TP-Link router device trackers: ip -> name
      if (this._hass) for (const e of Object.values(this._hass.states)) if (e.entity_id.startsWith("device_tracker.") && e.attributes.ip && e.attributes.source_type === "router")
        byIp[e.attributes.ip] = e.attributes.friendly_name || e.attributes.host_name || "";
      const clients = (R.topClients || []).map(c => byIp[c.name] ? { ...c, label: byIp[c.name], ip: c.name } : { ...c, label: c.domain || c.name, ip: c.domain ? c.name : "" });
      const top = (title, a, extra) => { const max = Math.max(1, ...a.map(x => x.hits));
        return `<div class="card"><h3>${title}</h3>${a.map(x => `<div class="row" style="--c:${extra}"><span class="nm" title="${x.label || x.name}${x.ip ? " · " + x.ip : ""}">${x.label || x.name}${x.ip ? ` <small style="opacity:.55">${x.ip}</small>` : ""}</span><span class="v">${fmt(x.hits, l)}</span><div class="bar"><i style="width:${x.hits / max * 100}%"></i></div></div>`).join("") || `<div class="none">No data</div>`}</div>`; };
      sh.innerHTML = `<style>${CSS}</style>
        <div class="card"><h3><span>Breakdown<b>updated ${new Date(this._data.updated).toLocaleTimeString(l, { hour: "2-digit", minute: "2-digit" })}</b></span>
          <span class="tabs">${RANGES.map(([k, n]) => `<button data-r="${k}" class="${k === this._range ? "on" : ""}">${n}</button>`).join("")}</span></h3></div>
        <div class="pies">${donut("Queries by device", clients.map(c => ({ n: c.label, v: c.hits, sub: c.ip })), "queries")}${donut("Allowed vs blocked", split, "queries")}${pie("Query responses", R.queryResponseChartData)}${pie("Query types", R.queryTypeChartData)}${donut("Devices by connection", conn, "devices")}</div>
        <div class="grid">${top("Top clients", clients, "#42a5f5")}${top("Top domains", R.topDomains, "#66bb6a")}${top("Top blocked domains", R.topBlockedDomains, "#ffa726")}</div>`;
      sh.querySelectorAll("[data-r]").forEach(b => b.onclick = () => { this._range = b.dataset.r; this._draw(); });
      pieBind(sh, this);

    }
  }
  if (!customElements.get("hcn-dns-dashboard")) customElements.define("hcn-dns-dashboard", HcnDnsDashboard);
})();
