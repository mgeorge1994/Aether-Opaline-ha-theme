/*
 * Aether Opaline animated background.
 * Loaded on every HA page via frontend.extra_module_url; draws only on the Aether Opaline dashboard.
 * Also drives any <canvas data-aether-opaline-bg> on a plain page (see aether-opaline-gradient-new.html).
 *
 * The look: a colour wheel (conic gradient) around a pivot that is always OFF screen.
 * - The pivot travels corner to corner: bottom-left -> bottom-right -> top-right -> top-left -> ...
 *   on a smooth rounded path, each corner 120% of the screen size past both edges.
 * - Only TWO colours are ever on screen: a plain fade from colour A to its palette neighbour B,
 *   measured to fit the screen exactly (phone or desktop), so a third colour or a repeat
 *   (blue/green/blue) can never appear.
 * - The pair walks along the palette and back: (1,2) -> (2,3) -> ... -> (last-1,last) -> back,
 *   easing into each turnaround (it slows, stops and reverses), so nothing ever jumps.
 * - The pivot's travel turns the direction of the fade; the bands always radiate from it.
 *
 * The canvas is injected into the <aether-opaline> card's shadow root, behind the card content:
 * HA's panels paint an opaque theme colour, so a page-level layer would be hidden.
 * Canvas 2D (conic gradient with a wedge fallback for old browsers); ignores reduced-motion.
 *
 * "Aether Opaline" theme (themes/aether_opaline.yaml, marker variable --aether-opaline-glass: 1):
 * - the gradient is drawn as ONE full-page layer behind all of HA (sidebar, Settings, every panel),
 *   instead of inside the Aether Opaline card;
 * - the parts of HA that have no theme variable for blur (sidebar, Settings toolbars, search
 *   bars, menus, popovers, tooltips, toasts, table headers, the Activity date header) get
 *   Aether Opaline's exact glass via a stylesheet adopted
 *   into those components' shadow roots. Pick another theme and both switch off.
 */
(() => {
  if (window.__aetherOpalineBg) return;
  window.__aetherOpalineBg = true;

  // ---------- settings: change these to tune the look ----------
  const CFG = {
    dashboardPath: "/aether-opaline",
    legSeconds: 30,        // time for the pivot to move from one corner to the next (higher = calmer)
    colorSeconds: 30,      // average time for the pair to move on by one colour (higher = slower)
    outside: 1.2,          // pivot distance past each corner (1.2 = 120% of the screen size)
    renderScale: 0.5,      // canvas resolution vs. screen (gradients scale up smoothly)
    maxFps: 30,
    // the colours, in order; the gradient goes first -> last -> first -> ...
    // a page can supply its own list first: window.AETHER_OPALINE_GRADIENT_PALETTE = ["rgb(..)", [r,g,b], ...]
    palette: window.AETHER_OPALINE_GRADIENT_PALETTE || [
      [10, 31, 75],  // deep blue          16.0:1 with white text
      [75, 13, 32],  // dark burgundy      15.2:1
      [0, 48, 22],   // dark emerald       14.6:1
      [92, 18, 38],  // warm crimson       13.4:1
      [13, 43, 94],  // deep blue          13.8:1
      [79, 20, 40],  // warm burgundy      14.4:1
      [22, 19, 92],  // deep indigo        16.4:1
      [1, 112, 51],  // emerald green       6.2:1 (the lightest one)
    ],
  };
  // ---------------------------------------------------------------

  const PAL = CFG.palette = CFG.palette.map((c) => Array.isArray(c) ? c : String(c).match(/\d+/g).slice(0, 3).map(Number));
  const N = PAL.length;
  const LAST = Math.max(1, N - 1);
  const TAU = Math.PI * 2;

  // Pivot path: a smooth rounded square around the screen centre, passing exactly through the
  // corner points (outside past each corner) and never closer than ~0.9*outside to an edge.
  // Built from two sine waves, so position, direction and speed all change smoothly: no jolts.
  const PATH_B = 0.2;                                         // squareness of the path
  const PATH_A = (0.5 + CFG.outside) / (Math.SQRT1_2 * (1 + PATH_B));
  const pivotAt = (legs) => {
    const th = 0.75 * Math.PI - legs * Math.PI / 2;           // BL -> BR -> TR -> TL
    return [0.5 + PATH_A * (Math.cos(th) - PATH_B * Math.cos(3 * th)),
            0.5 + PATH_A * (Math.sin(th) + PATH_B * Math.sin(3 * th))];
  };

  // Colour at palette position u (0 = first, LAST = last) on a smooth curve through every colour
  // (Catmull-Rom). Neighbours past the ends are mirrored, so the curve turns around smoothly.
  const clamp = (v) => (v < 0 ? 0 : v > 255 ? 255 : Math.round(v));
  const P = (k) => PAL[k < 0 ? -k : k > LAST ? 2 * LAST - k : k];
  const colorAt = (u) => {
    if (N === 1) return "rgb(" + PAL[0].join(",") + ")";
    u = u < 0 ? 0 : u > LAST ? LAST : u;
    const i = Math.min(Math.floor(u), LAST - 1), t = u - i, t2 = t * t, t3 = t2 * t;
    const p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2);
    const c = [0, 1, 2].map((k) => clamp(0.5 * (2 * p1[k] + (p2[k] - p0[k]) * t +
      (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * t2 + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * t3)));
    return "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")";
  };

  // Exactly TWO colours on screen at any time: colour A on one side, colour B on the other, with a
  // plain A -> B fade between them. A and B are neighbours in the palette, so a colour never shows
  // twice. The pair walks along the palette and back: (1,2) -> (2,3) -> ... -> (last-1,last) -> back.
  const PAIRS = Math.max(1, LAST - 1);          // pair positions 0 .. PAIRS (first colour of the pair)
  const pairAt = (now) => {
    const pass = PAIRS * CFG.colorSeconds;      // seconds for one first -> last pass
    // eases into each turnaround, so the direction changes without a jolt
    return PAIRS * (0.5 - 0.5 * Math.cos(Math.PI * (now / 1000) / pass));
  };

  // The angles (seen from the pivot) that cover the screen: the spread of the four screen corners.
  // Works for any screen shape, phone or desktop, because it is measured every frame.
  const wrapPi = (x) => { while (x > Math.PI) x -= TAU; while (x <= -Math.PI) x += TAU; return x; };
  const screenSpread = (cx, cy, W, H, aim) => {
    let lo = Infinity, hi = -Infinity;
    for (const [x, y] of [[0, 0], [W, 0], [0, H], [W, H]]) {
      const d = wrapPi(Math.atan2(y - cy, x - cx) - aim);
      if (d < lo) lo = d;
      if (d > hi) hi = d;
    }
    return [lo, hi];
  };

  // ---------- TV: no gradient, no movement ----------
  // Samsung (Tizen) TV, the Android TV / projector app, or localStorage ha_tv_nav=1 (same rule as tvnav.js; ha_tv_nav=0 turns it off):
  // two solid colours from the palette, split by one hard diagonal line (about 40 degrees). Painted once, never animated.
  const IS_TV = (() => {
    let forced = null;
    try { forced = localStorage.getItem("ha_tv_nav"); } catch (e) {}
    const ua = navigator.userAgent || "";
    const androidTvApp = /Android/i.test(ua) && /HomeAssistant/i.test(ua) && !(navigator.maxTouchPoints > 0);
    return forced === "1" || (forced !== "0" && (/Tizen|SMART-?TV/i.test(ua) || androidTvApp));
  })();
  // 8-step gradient from deep indigo to deep blue, hard-edged bands, about 40 degrees, from the top-left to the bottom-right: [r, g, b, band end in % of the screen's reach along the normal]
  const TV_BANDS = [[22,19,92,12],[20,21,90,25],[19,22,87,38],[17,24,85,50],[15,26,82,62],[13,28,80,75],[12,29,77,88],[10,31,75,100]];
  function paintTv(ctx, W, H) {
    const key = W + "x" + H;
    if (ctx.canvas._tvKey === key) return;
    ctx.canvas._tvKey = key;
    const a = 40 * Math.PI / 180, dx = Math.cos(a), dy = -Math.sin(a), nx = -dy, ny = dx;      // line direction (rising to the right) and its normal
    const cx = W / 2, cy = H / 2, half = Math.abs(nx) * W / 2 + Math.abs(ny) * H / 2, R = W + H;
    let prev = 0;
    for (const bd of TV_BANDS) {
      const t0 = -half - 2 + prev * 2 * half, t1 = bd[3] >= 100 ? half + 2 : -half + bd[3] / 100 * 2 * half;
      ctx.fillStyle = "rgb(" + bd[0] + "," + bd[1] + "," + bd[2] + ")";
      ctx.beginPath();
      ctx.moveTo(cx + nx * t0 - dx * R, cy + ny * t0 - dy * R);
      ctx.lineTo(cx + nx * t0 + dx * R, cy + ny * t0 + dy * R);
      ctx.lineTo(cx + nx * t1 + dx * R, cy + ny * t1 + dy * R);
      ctx.lineTo(cx + nx * t1 - dx * R, cy + ny * t1 - dy * R);
      ctx.closePath();
      ctx.fill();
      prev = bd[3] / 100;
    }
  }

  function paint(ctx, W, H, now) {
    if (IS_TV) return paintTv(ctx, W, H);
    const pv = pivotAt(now / 1000 / CFG.legSeconds);
    const cx = pv[0] * W, cy = pv[1] * H;
    const aim = Math.atan2(H / 2 - cy, W / 2 - cx);           // from the pivot to the screen centre
    const [lo, hi] = screenSpread(cx, cy, W, H, aim);
    const u = pairAt(now);
    const A = colorAt(u), B = colorAt(u + 1);                 // the only two colours on screen
    const span = hi - lo;                                     // < 180 degrees: the pivot is off screen

    if (ctx.createConicGradient) {
      // A at one screen edge, B at the other; the rest of the circle (off screen) fades back to A
      const g = ctx.createConicGradient(aim + lo, cx, cy);
      g.addColorStop(0, A);
      g.addColorStop(span / TAU, B);
      g.addColorStop(1, A);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, H);
    } else {                                  // old browsers: thin wedges across the screen's spread
      ctx.fillStyle = A;
      ctx.fillRect(0, 0, W, H);
      const R = Math.hypot(W, H) * 4, STEPS = 96, d = span / STEPS;
      const pa = A.match(/\d+/g).map(Number), pb = B.match(/\d+/g).map(Number);
      for (let s = 0; s < STEPS; s++) {
        const a0 = aim + lo + s * d, f = (s + 0.5) / STEPS;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.arc(cx, cy, R, a0, a0 + d * 1.6); // overlap hides seams
        ctx.closePath();
        ctx.fillStyle = "rgb(" + pa.map((v, k) => Math.round(v + (pb[k] - v) * f)).join(",") + ")";
        ctx.fill();
      }
    }
  }

  // ---------- canvas driver ----------
  const targets = new Set();                  // canvases being drawn
  const sizeOf = (c) => {
    const r = c.getBoundingClientRect();
    const sc = IS_TV ? Math.min(2, window.devicePixelRatio || 1) : CFG.renderScale;   // TV: full resolution (a hard edge needs it)
    const w = Math.max(1, Math.round((r.width || innerWidth) * sc));
    const h = Math.max(1, Math.round((r.height || innerHeight) * sc));
    if (c.width !== w) c.width = w;
    if (c.height !== h) c.height = h;
  };
  let raf = 0, last = 0;
  const loop = (ts) => {
    raf = targets.size ? requestAnimationFrame(loop) : 0;
    if (ts - last < 1000 / CFG.maxFps) return;
    last = ts;
    const now = Date.now();                   // wall clock: every device shows the same moment
    for (const c of targets) {
      if (!c.isConnected) continue;
      sizeOf(c);
      paint(c.getContext("2d"), c.width, c.height, now);
    }
  };
  const drive = (c) => { targets.add(c); if (!raf) raf = requestAnimationFrame(loop); };
  const undrive = (c) => targets.delete(c);

  window.AetherOpalineGradient = { CFG, paint, drive, undrive, pivotAt, pairAt };

  // ---------- plain pages: <canvas data-aether-opaline-bg> ----------
  const scanPage = () => document.querySelectorAll("canvas[data-aether-opaline-bg]").forEach(drive);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scanPage);
  else scanPage();

  // ---------- HA dashboard: inject into the aether-opaline card ----------
  const canvas = document.createElement("canvas");
  canvas.id = "aether-opaline-bg";
  canvas.setAttribute("aria-hidden", "true");
  const style = document.createElement("style");
  style.id = "aether-opaline-bg-style";
  style.textContent =
    ":host{isolation:isolate}" +
    "#aether-opaline-bg{position:absolute;left:0;top:0;width:100%;height:100%;z-index:-1;" +
    "pointer-events:none;display:block;background:rgb(" + CFG.palette[0].join(",") + ")}";

  const findCard = (root, depth) => {
    if (!root || depth > 14) return null;
    const hit = root.querySelector("aether-opaline");
    if (hit) return hit;
    const all = root.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const sr = all[i].shadowRoot;
      if (sr) { const c = findCard(sr, depth + 1); if (c) return c; }
    }
    return null;
  };
  const onDashboard = () => location.pathname === CFG.dashboardPath ||
    location.pathname.indexOf(CFG.dashboardPath + "/") === 0;

  // ---------- Aether Opaline theme: page-wide gradient + frosted HA chrome ----------
  const glassOn = () => getComputedStyle(document.documentElement)
    .getPropertyValue("--aether-opaline-glass").trim() === "1";

  const pageCanvas = document.createElement("canvas");
  pageCanvas.id = "aether-opaline-glass-bg";
  pageCanvas.setAttribute("aria-hidden", "true");
  pageCanvas.style.cssText = "position:fixed;left:0;top:0;width:100vw;height:100vh;z-index:-1;" +
    "pointer-events:none;display:block;background:rgb(" + CFG.palette[0].join(",") + ")";

  // Aether Opaline's glass recipes (aether-opaline.js). The values come from theme
  // variables in themes/aether_opaline.yaml, so tuning needs only a theme reload; the fallbacks are
  // Aether Opaline's own numbers.
  const LINE = "var(--divider-color,rgba(255,255,255,.14))";
  const blur = (v) => "backdrop-filter:" + v + "!important;-webkit-backdrop-filter:" + v + "!important;";
  const MODAL_SHADOW = "0 1px 0 rgba(255,255,255,.08) inset,0 24px 60px rgba(0,0,0,.35)";
  const GLASS = {
    // top bars: Aether Opaline .pill
    bar:    "background-color:var(--app-header-background-color,rgba(255,255,255,.10))!important;" +
            blur("var(--app-header-backdrop-filter,blur(20px) saturate(1.3))"),
    // sidebar + notifications: Aether Opaline modal (.popup)
    side:   "background-color:var(--sidebar-background-color,rgba(255,255,255,.10))!important;" +
            blur("var(--aether-opaline-glass-sidebar-filter,blur(24px) saturate(1.3))"),
    // dropdown menus + popovers: Aether Opaline .dd
    menu:   "background-color:var(--wa-color-surface-raised,rgba(255,255,255,.14))!important;" +
            blur("var(--aether-opaline-glass-menu-filter,blur(24px) saturate(1.2))") +
            "border:1px solid " + LINE + "!important;border-radius:8px!important;box-shadow:0 14px 34px rgba(0,0,0,.25)!important;",
    // tooltips: Aether Opaline .pmenu
    tip:    "background-color:var(--ha-tooltip-background-color,rgba(44,46,50,.8))!important;" +
            blur("var(--aether-opaline-glass-menu-filter,blur(24px) saturate(1.2))") +
            "border:1px solid " + LINE + ";color:#fff!important;",
    // toasts: Aether Opaline .toast
    toast:  "background-color:var(--aether-opaline-glass-toast-background,rgba(255,255,255,.14))!important;" +
            blur("var(--aether-opaline-glass-toast-filter,blur(20px) saturate(1.3))") +
            "border:1px solid " + LINE + ";color:#fff!important;",
    // sticky table headers: Aether Opaline .popup .foot
    sticky: "background-color:var(--aether-opaline-glass-sticky-background,rgba(44,46,50,.6))!important;" +
            blur("var(--aether-opaline-glass-sticky-filter,blur(24px) saturate(1.3))"),
    // blur-only: transparent background + backdrop-filter (no dark tint)
    blur:   "background-color:transparent!important;" +
            blur("var(--aether-opaline-glass-sticky-filter,blur(24px) saturate(1.3))"),
  };
  const bar = "{" + GLASS.bar + "}", menu = "{" + GLASS.menu + "}";
  // component tag -> CSS added inside its shadow root (selectors from the HA 2026.11 frontend)
  const GLASS_CSS = {
    "ha-sidebar": ":host{" + GLASS.side + "box-shadow:0 1px 0 rgba(255,255,255,.08) inset}",
    "ha-drawer": ".sidebar-shell{border-inline-end:1px solid " + LINE + "!important}" +
      "wa-drawer::part(dialog){background-color:transparent!important;box-shadow:" + MODAL_SHADOW + "!important}" +
      "wa-drawer::part(dialog)::backdrop{background-color:rgba(20,20,20,.55)!important;" + blur("blur(8px)") + "}",
    "notification-drawer": ".notifications{" + GLASS.side + "}",
    "hass-tabs-subpage": ".toolbar,#tabbar.bottom-bar" + bar,
    "hass-tabs-subpage-data-table": ".table-header{" + GLASS.blur + "}",
    "hass-subpage": ".toolbar" + bar,
    "ha-top-app-bar-fixed": ".top-app-bar" + bar,
    "ha-data-table": ".table-header,.sticky-group-header{" + GLASS.sticky + "}",
    "ha-config-integrations-dashboard": ".search{" + GLASS.blur + "}",
    "ha-config-apps-installed": ".search{" + GLASS.blur + "}",
    "ha-config-logs": ".toolbar{" + GLASS.blur + "}",
    "tools-statistics": ".table-header{" + GLASS.blur + "}",
    "ha-logbook-renderer": ".floating-date{" + GLASS.blur + "}",
    // update more-info: sticky footer ("Create manual backup before update" + Install/Skip) over the release notes
    "more-info-update": ".footer{" + GLASS.sticky + "}",
    "ha-dropdown": ":host{--wa-color-surface-raised:rgba(255,255,255,.14)}#menu" + menu,
    "wa-dropdown": "#menu" + menu,
    "ha-dropdown-item": "#submenu" + menu,
    "wa-dropdown-item": "#submenu" + menu,
    "wa-popover": ".body" + menu,
    "ha-tooltip": ".body{" + GLASS.tip + "}",
    "wa-tooltip": ".body{" + GLASS.tip + "}",
    "ha-toast": ".toast{" + GLASS.toast + "}",
    "ha-dialog": "wa-dialog::part(dialog){border:1px solid " + LINE + ";background:transparent!important;" +
      blur("none") + "}" +
      "wa-dialog::part(header),wa-dialog::part(body){background-color:var(--ha-dialog-surface-background,rgba(255,255,255,.10))!important;" +
      blur("var(--ha-dialog-surface-backdrop-filter,blur(24px) saturate(1.3))") + "}" +
      "wa-dialog::part(footer){" + GLASS.blur + "}",
    "ha-bottom-sheet": "wa-drawer::part(body){border:1px solid " + LINE + ";border-bottom:0}",
  };

  // One shared sheet per tag: empty while the theme is off, filled while it is on.
  const SHEETS = new Map();
  const canAdopt = typeof CSSStyleSheet === "function" && "replaceSync" in CSSStyleSheet.prototype &&
    typeof ShadowRoot !== "undefined" && "adoptedStyleSheets" in ShadowRoot.prototype;
  const adopt = (sr) => {
    const sheet = SHEETS.get(sr.host && sr.host.localName);
    if (sheet && !sr.adoptedStyleSheets.includes(sheet)) sr.adoptedStyleSheets = [...sr.adoptedStyleSheets, sheet];
  };
  if (canAdopt) {
    for (const tag in GLASS_CSS) SHEETS.set(tag, new CSSStyleSheet());
    // Components (re)assign their own styles; append ours (last, so it wins) on every assignment.
    const desc = Object.getOwnPropertyDescriptor(ShadowRoot.prototype, "adoptedStyleSheets");
    if (desc && desc.set) {
      Object.defineProperty(ShadowRoot.prototype, "adoptedStyleSheets", {
        configurable: true, enumerable: desc.enumerable, get: desc.get,
        set(v) {
          const sheet = SHEETS.get(this.host && this.host.localName);
          if (sheet) { v = Array.from(v).filter((s) => s !== sheet); v.push(sheet); }
          desc.set.call(this, v);
        },
      });
    }
  }
  const adoptAll = (root, depth) => {         // components that already exist
    if (depth > 30) return;
    const all = root.querySelectorAll("*");
    for (let i = 0; i < all.length; i++) {
      const sr = all[i].shadowRoot;
      if (sr) { adopt(sr); adoptAll(sr, depth + 1); }
    }
  };

  let glass = false;
  const syncGlass = () => {
    const on = glassOn();
    if (on && document.body && pageCanvas.parentNode !== document.body) {
      document.body.insertBefore(pageCanvas, document.body.firstChild);
    }
    if (on === glass) return;
    glass = on;
    if (canAdopt) {
      for (const [tag, sheet] of SHEETS) sheet.replaceSync(on ? GLASS_CSS[tag] : "");
      if (on) adoptAll(document, 0);
    }
    if (on) drive(pageCanvas);
    else { undrive(pageCanvas); pageCanvas.remove(); }
  };

  let card = null;
  const attach = () => {
    syncGlass();
    if (!onDashboard() || glass) {             // with Glass the page-wide layer is the background
      undrive(canvas);
      if (canvas.parentNode) canvas.remove();
      return;
    }
    if (!card || !card.isConnected || !card.shadowRoot) card = findCard(document, 0);
    if (!card || !card.shadowRoot) return;
    const sr = card.shadowRoot;
    if (!sr.getElementById("aether-opaline-bg-style")) sr.appendChild(style);
    if (canvas.parentNode !== sr || sr.firstChild !== canvas) sr.insertBefore(canvas, sr.firstChild);
    drive(canvas);
  };
  window.addEventListener("location-changed", () => setTimeout(attach, 50));
  window.addEventListener("popstate", () => setTimeout(attach, 50));
  if (document.querySelector("home-assistant") || location.pathname.indexOf("/local/") !== 0) {
    setInterval(attach, 1000);                // card loads late and can re-render
    attach();
  }
})();
