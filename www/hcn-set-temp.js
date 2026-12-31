// <hcn-set-temp value="21" step="0.5" min="5" max="30" unit="°"></hcn-set-temp>
// "− 21.0° +": − lowers, + raises the value by `step` (clamped to min / max). Flat buttons, no background; the host is
// right-aligned (justify-content:flex-end) so stacked ones line up on the right. Set the width / alignment from outside
// with normal CSS on the element.
//   hcn-temp      {value}  on every tap (live)
//   hcn-temp-end  {value}  600 ms after the last tap (commit; taps in a row become one change)
// element.value reads / sets the value (setting it fires no events).
// Cache: loaded as /local/hcn-set-temp.js?v=X by aether-opaline.js; bump X with the integration VERSION after a change.
(() => {
  class HcnSetTemp extends HTMLElement {
    static get observedAttributes() { return ['value', 'step', 'min', 'max', 'unit']; }
    constructor() { super(); this.attachShadow({ mode: 'open' }); this._v = null; }
    connectedCallback() {
      if (this._ready) { this._sync(); return; }
      this._ready = true;
      this.shadowRoot.innerHTML = `<style>
        :host{display:flex;align-items:center;justify-content:flex-end;gap:2px;color:#fff;font-family:inherit}
        button{display:grid;place-items:center;width:38px;height:38px;padding:0;border:0;border-radius:0;background:none;box-shadow:none;
          color:var(--fg-2,rgba(255,255,255,.78));font:inherit;font-size:24px;font-weight:600;line-height:1;cursor:pointer;user-select:none;-webkit-tap-highlight-color:transparent}
        button:active{color:#fff}
        button:disabled{opacity:.3;cursor:default}
        output{min-width:4.4em;text-align:center;font-size:22px;font-weight:800;letter-spacing:-.5px;font-variant-numeric:tabular-nums}
      </style><button type="button" data-d="-1" aria-label="Lower">−</button><output></output><button type="button" data-d="1" aria-label="Higher">+</button>`;
      this.shadowRoot.querySelectorAll('button').forEach((b) => b.addEventListener('click', (e) => {
        e.stopPropagation();
        const st = this._num('step', 1), v = this._clamp(Math.round((this._v + (+b.dataset.d) * st) * 1e4) / 1e4);
        if (v === this._v) return;
        this._v = v; this._paint();
        this._emit('hcn-temp', v);
        clearTimeout(this._t); this._t = setTimeout(() => { this._t = null; this._emit('hcn-temp-end', this._v); }, 600);
      }));
      this._sync();
    }
    attributeChangedCallback(n) {   // only a new `value` replaces the shown value; min / max / step just re-clamp it
      if (!this._ready) return;
      if (n === 'value') this._sync(); else { this._v = this._clamp(this._v); this._paint(); }
    }
    disconnectedCallback() { clearTimeout(this._t); this._t = null; }
    _num(k, d) { const x = parseFloat(this.getAttribute(k)); return isNaN(x) ? d : x; }
    _clamp(v) { return Math.min(this._num('max', 1e9), Math.max(this._num('min', -1e9), v)); }
    _emit(n, v) { this.dispatchEvent(new CustomEvent(n, { bubbles: true, composed: true, detail: { value: v } })); }
    _sync() { if (!this._t) this._v = this._clamp(this._num('value', 0)); this._paint(); }   // a pending tap keeps its value
    _paint() {
      const st = this._num('step', 1), dec = Math.max(0, (String(st).split('.')[1] || '').length), u = this.getAttribute('unit') ?? '°';
      this.shadowRoot.querySelector('output').textContent = this._v.toFixed(dec) + u;
      const [lo, hi] = this.shadowRoot.querySelectorAll('button');
      lo.disabled = this._v <= this._num('min', -1e9); hi.disabled = this._v >= this._num('max', 1e9);
    }
    get value() { return this._v; }
    set value(v) { if (!this._t) { this._v = this._clamp(+v); this._ready && this._paint(); } }
  }
  if (!customElements.get('hcn-set-temp')) customElements.define('hcn-set-temp', HcnSetTemp);
})();
