// Invoice Studio (served at /studio): compose an invoice, watch totals and rule
// checks update as you type, preview UBL, CII or a Factur-X PDF, send it through
// the configured channel and follow its delivery. Received invoices (UBL, CII or
// Factur-X PDF) can be dropped in to be checked and opened in the editor. One self-contained page: no
// third-party code, and it talks only to this server's own API.
export const STUDIO_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice Studio</title>
<style>
:root{--bg:#f5f5f7;--side:rgba(251,251,253,.86);--card:#fff;--fg:#1d1d1f;--muted:#6e6e73;--faint:#aeaeb2;--hair:rgba(0,0,0,.08);
--fill:rgba(118,118,128,.08);--fill2:rgba(118,118,128,.14);--blue:#0071e3;--green:#1d8a3a;--red:#d70015;--orange:#c25e00;
--code:#f5f5f7;--shadow:0 1px 2px rgba(0,0,0,.04),0 6px 24px rgba(0,0,0,.05);
--xt:#0b5cad;--xa:#8a4b00;--xv:#c41a16;--xc:#6c7986;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#000;--side:rgba(22,22,24,.86);--card:#1c1c1e;--fg:#f5f5f7;--muted:#98989d;--faint:#636366;--hair:rgba(255,255,255,.1);
--fill:rgba(118,118,128,.18);--fill2:rgba(118,118,128,.28);--blue:#0a84ff;--green:#30d158;--red:#ff453a;--orange:#ff9f0a;--code:#0e0e10;--shadow:none;
--xt:#6bdfff;--xa:#ffa14f;--xv:#ff8170;--xc:#7f8c98}}
*{box-sizing:border-box}html{-webkit-font-smoothing:antialiased}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;letter-spacing:-.006em}
button,input,select{font:inherit;color:inherit;letter-spacing:inherit}
.app{display:grid;grid-template-columns:268px minmax(0,1fr);min-height:100vh}
:focus-visible{outline:3px solid color-mix(in srgb,var(--blue) 40%,transparent);outline-offset:1px}

/* sidebar */
aside{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:14px;padding:20px 14px 16px;background:var(--side);
-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-right:.5px solid var(--hair)}
.brand{display:flex;align-items:center;gap:10px;padding:0 6px;font-weight:650;font-size:15px;letter-spacing:-.015em}
.brand i{display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:linear-gradient(135deg,#34c759,#0a8f5c);color:#fff;font-style:normal;font-size:14px}
.new{display:flex;align-items:center;justify-content:center;gap:6px;width:100%;height:36px;border:0;border-radius:10px;background:var(--fill2);font-weight:600;cursor:pointer}
.new:hover{background:color-mix(in srgb,var(--fill2) 70%,var(--blue) 12%)}
.nav2{margin-top:-6px;background:transparent;color:var(--blue)}.nav2:hover{background:var(--fill)}
.drop{display:grid;place-items:center;gap:10px;text-align:center;padding:64px 32px;border-radius:20px;border:2px dashed var(--fill2);background:var(--card);cursor:pointer;transition:border-color .2s,background .2s,transform .2s}
.drop:hover,.drop.over{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 6%,var(--card))}
.drop.over{transform:scale(1.01)}
.drop .ico{display:grid;place-items:center;width:56px;height:56px;border-radius:16px;background:color-mix(in srgb,var(--blue) 12%,transparent);color:var(--blue)}
.drop .ico svg{width:28px;height:28px}
.drop b{font-size:18px;letter-spacing:-.015em}.drop span{color:var(--muted);max-width:460px}
.drop.small{padding:18px 24px;grid-auto-flow:column;justify-content:start;text-align:left;gap:14px;margin-bottom:18px}
.drop.small .ico{width:40px;height:40px;border-radius:12px}.drop.small .ico svg{width:20px;height:20px}.drop.small b{font-size:15px}.drop.small span{font-size:13px}
.issues .static{padding:9px 10px;font-size:13px;line-height:1.4}
aside h6{margin:6px 8px 0;font-size:11px;font-weight:600;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
#sent{list-style:none;margin:0;padding:0;overflow:auto;flex:1;min-height:0}
#sent li button{all:unset;box-sizing:border-box;display:grid;grid-template-columns:10px 1fr auto;gap:2px 10px;align-items:center;width:100%;padding:9px 10px;border-radius:10px;cursor:pointer}
#sent li button:hover{background:var(--fill)}
#sent li button[aria-current=true]{background:color-mix(in srgb,var(--blue) 14%,transparent)}
#sent .no{font-weight:600}#sent .when{font-size:12px;color:var(--muted)}
#sent .to{grid-column:2/4;font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dot{width:8px;height:8px;border-radius:50%;background:var(--faint)}
.dot.queued{background:var(--orange)}.dot.sent{background:var(--blue)}.dot.delivered{background:var(--green)}.dot.failed{background:var(--red)}
.empty{margin:4px 8px;color:var(--muted);font-size:13px}
.foot{display:grid;gap:8px;padding:12px 4px 0;border-top:.5px solid var(--hair)}
.foot a{color:var(--blue);text-decoration:none;font-size:13px;padding:0 4px}.foot a:hover{text-decoration:underline}

/* fields */
.in{width:100%;height:34px;border:0;border-radius:8px;background:var(--fill);padding:0 10px;outline:none;transition:box-shadow .15s,background .15s}
.in:focus{background:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--blue) 35%,transparent),0 0 0 1px var(--blue) inset}
select.in{appearance:none;-webkit-appearance:none;padding-right:24px;cursor:pointer;
background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='12' viewBox='0 0 8 12'%3E%3Cpath d='M1 4.5 4 1.5l3 3M1 7.5l3 3 3-3' fill='none' stroke='%238e8e93' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
background-repeat:no-repeat;background-position:right 9px center}
.in[aria-invalid=true]{box-shadow:0 0 0 1.5px var(--red) inset;background:color-mix(in srgb,var(--red) 6%,var(--fill))}
.in.num{text-align:right;font-variant-numeric:tabular-nums}
.field{display:grid;gap:5px;min-width:0}.field>span{font-size:12px;color:var(--muted);font-weight:500}
#key{height:32px;font-size:13px}

/* main */
main{min-width:0;padding:28px 36px 80px}
.top{display:flex;align-items:flex-end;gap:16px;margin:0 0 22px}
.top .title{min-width:0;flex:1}
.eyebrow{margin:0 0 4px;font-size:12px;font-weight:600;color:var(--muted);letter-spacing:.01em}
.top h1{margin:0;font:700 30px/1.1 -apple-system,BlinkMacSystemFont,"SF Pro Display","Inter","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;letter-spacing:-.03em;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.state{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:99px;font-size:13px;font-weight:600;background:var(--fill);color:var(--muted);white-space:nowrap}
.state.ok{background:color-mix(in srgb,var(--green) 14%,transparent);color:var(--green)}
.state.bad{background:color-mix(in srgb,var(--red) 12%,transparent);color:var(--red)}
.btn{display:inline-flex;align-items:center;gap:7px;height:36px;padding:0 18px;border:0;border-radius:99px;font-weight:600;cursor:pointer;white-space:nowrap;transition:transform .12s,filter .2s,opacity .2s}
.btn:active{transform:scale(.97)}.btn:disabled{opacity:.4;cursor:default;transform:none}
.btn.primary{background:var(--blue);color:#fff}.btn.primary:not(:disabled):hover{filter:brightness(1.08)}
.btn.plain{background:var(--fill2)}.btn.plain:hover{background:color-mix(in srgb,var(--fill2) 70%,var(--blue) 12%)}
.btn svg{width:16px;height:16px}
.grid{display:grid;grid-template-columns:minmax(0,1fr) 360px;gap:22px;align-items:start}
.grid>*,.sticky,.card{min-width:0}
.card{background:var(--card);border-radius:16px;box-shadow:var(--shadow);padding:18px 20px 20px;margin:0 0 18px}
.card h2{margin:0 0 14px;font-size:15px;letter-spacing:-.01em;display:flex;align-items:center;gap:8px}
.card h2 small{font-weight:500;color:var(--muted);font-size:12px}
.row{display:grid;gap:12px}
.r4{grid-template-columns:1.3fr 1fr 1fr .8fr}.r2{grid-template-columns:1fr 1fr}.r3{grid-template-columns:2fr 1fr .8fr}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:26px}
.party{display:grid;gap:10px;align-content:start}
.party h3{margin:0;font-size:12px;font-weight:600;color:var(--muted);text-transform:uppercase;letter-spacing:.05em}
.ep{display:grid;grid-template-columns:132px 1fr;gap:8px}

/* lines */
.lines{display:grid;gap:8px}
.lh,.line{display:grid;grid-template-columns:minmax(140px,1fr) 64px 92px 96px 74px 64px 96px 28px;gap:8px;align-items:center}
.lh{font-size:12px;color:var(--muted);font-weight:500;padding:0 2px}.lh .r{text-align:right}
.net{text-align:right;font-variant-numeric:tabular-nums;font-weight:600;padding-right:2px}
.rm{all:unset;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;color:var(--faint);cursor:pointer}
.rm:hover{background:color-mix(in srgb,var(--red) 12%,transparent);color:var(--red)}
.add{all:unset;margin-top:6px;color:var(--blue);font-weight:600;cursor:pointer;padding:4px 2px}.add:hover{text-decoration:underline}

/* summary */
.sticky{position:sticky;top:24px}
.total>.k{font-size:12px;color:var(--muted);font-weight:600;text-transform:uppercase;letter-spacing:.05em}
.total .amount{font:700 38px/1.1 -apple-system,BlinkMacSystemFont,"SF Pro Display","Inter",system-ui,sans-serif;letter-spacing:-.035em;margin:6px 0 14px;font-variant-numeric:tabular-nums;transition:opacity .2s}
.total.stale .amount{opacity:.35}
.rows{display:grid;grid-template-columns:1fr auto;gap:7px 12px;font-variant-numeric:tabular-nums}
.rows .k{color:var(--muted)}.rows .v{text-align:right}
.rows .sep{grid-column:1/3;height:.5px;background:var(--hair);margin:3px 0}
.issues{list-style:none;margin:14px 0 0;padding:0;display:grid;gap:2px}
.issues li button{all:unset;box-sizing:border-box;display:block;width:100%;padding:9px 10px;border-radius:10px;cursor:pointer;font-size:13px;line-height:1.4}
.issues li button:hover{background:var(--fill)}
.issues .rule{font:600 11px ui-monospace,"SF Mono","JetBrains Mono",Menlo,Consolas,monospace;color:var(--red);margin-right:6px}
.issues .warn .rule{color:var(--orange)}
.issues .p{display:block;font:11.5px ui-monospace,"SF Mono",Menlo,Consolas,monospace;color:var(--muted);margin-top:2px}
.ready{display:flex;gap:10px;align-items:flex-start;margin-top:14px;padding:12px;border-radius:12px;background:color-mix(in srgb,var(--green) 10%,transparent);color:var(--green);font-size:13px;font-weight:500}

/* output */
.seg{position:relative;display:grid;grid-template-columns:repeat(3,1fr);padding:2px;border-radius:9px;background:var(--fill2);margin:0 0 12px}
.seg::before{content:"";position:absolute;top:2px;bottom:2px;left:2px;width:calc((100% - 4px)/3);border-radius:7px;background:var(--card);box-shadow:0 3px 8px rgba(0,0,0,.12),0 1px 1px rgba(0,0,0,.04);transform:translateX(calc(100% * var(--i,0)));transition:transform .28s cubic-bezier(.3,.7,.2,1)}
.seg label{position:relative;z-index:1;text-align:center;cursor:pointer}
.seg input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.seg span{display:block;padding:5px 0;font-size:13px;font-weight:500}
.seg input:checked+span{font-weight:650}
.seg:has(label:nth-child(2) input:checked){--i:1}.seg:has(label:nth-child(3) input:checked){--i:2}
.preview{border-radius:12px;background:var(--code);overflow:hidden}
.preview pre{margin:0;max-height:360px;overflow:auto;padding:14px 16px;font:12px/1.6 ui-monospace,"SF Mono","JetBrains Mono","Cascadia Code",Menlo,Consolas,monospace;letter-spacing:0;white-space:pre}
.preview iframe{display:block;width:100%;height:460px;border:0;background:#fff}
.preview .msg{padding:28px 18px;text-align:center;color:var(--muted);font-size:13px}
.xt{color:var(--xt)}.xa{color:var(--xa)}.xv{color:var(--xv)}.xc{color:var(--xc);font-style:italic}
.out-actions{display:flex;gap:8px;margin-top:12px}.out-actions .btn{height:32px;padding:0 14px;font-size:13px}

/* detail */
.timeline{list-style:none;margin:6px 0 0;padding:0;position:relative}
.timeline li{position:relative;display:grid;grid-template-columns:28px 1fr auto;gap:12px;padding:0 0 22px}
.timeline li::before{content:"";position:absolute;left:13px;top:18px;bottom:0;width:2px;background:var(--hair)}
.timeline li:last-child::before{display:none}
.timeline .node{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;color:#fff;font-size:13px;font-weight:700;background:var(--faint)}
.timeline .node.queued{background:var(--orange)}.timeline .node.sent{background:var(--blue)}.timeline .node.delivered{background:var(--green)}.timeline .node.failed{background:var(--red)}
.timeline b{display:block;font-size:15px}
.timeline b::first-letter{text-transform:uppercase}
.doc-parties{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:0 0 16px;font-size:13px}.doc-parties b{display:block;font-size:14px}.doc-parties .m{color:var(--muted)}
.doc-lines{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}.doc-lines th{text-align:left;font-weight:500;color:var(--muted);font-size:12px;padding:0 0 8px}.doc-lines td{padding:9px 0;border-top:.5px solid var(--hair)}.doc-lines .r{text-align:right}
.doc-total{display:flex;justify-content:space-between;align-items:baseline;margin-top:12px;padding-top:12px;border-top:.5px solid var(--hair)}.doc-total b{font-size:22px;letter-spacing:-.02em}.timeline .d{color:var(--muted);font-size:13px}
.timeline time{color:var(--muted);font-size:13px;font-variant-numeric:tabular-nums}
.facts{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0;font-size:14px}
.facts dt{color:var(--muted)}.facts dd{margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.pulse{animation:pulse 1.4s ease-in-out infinite}@keyframes pulse{50%{opacity:.45}}

/* toast and banner */
#toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:9;
display:flex;align-items:center;gap:10px;padding:11px 18px;border-radius:99px;color:#fff;background:rgba(29,29,31,.92);
-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px);font-weight:500;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:opacity .25s,transform .35s cubic-bezier(.2,.9,.25,1.15)}
#toast.on{opacity:1;transform:translate(-50%,0)}
.banner{display:flex;gap:10px;align-items:center;margin:0 0 18px;padding:12px 16px;border-radius:12px;background:color-mix(in srgb,var(--orange) 12%,transparent);color:var(--fg);font-size:13px}
[hidden]{display:none!important}
@media (max-width:1180px){.grid{grid-template-columns:minmax(0,1fr)}.sticky{position:static}}
@media (max-width:860px){.app{grid-template-columns:minmax(0,1fr)}.top{flex-wrap:wrap}.top .title{flex-basis:100%}.card h2 small{display:none}.doc-parties{grid-template-columns:1fr}aside{position:static;height:auto}#sent{max-height:220px}main{padding:22px 16px 60px}
.parties,.r4,.r2,.r3{grid-template-columns:1fr}.lh{display:none}.line{position:relative;grid-template-columns:1fr 1fr 1fr;padding:10px;border-radius:12px;background:var(--fill)}.line .desc{grid-column:1/4;padding-right:34px}.line .rm{position:absolute;top:13px;right:10px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
</style>
</head>
<body>
<div class="app">
<aside>
  <div class="brand"><i aria-hidden="true">€</i>Invoice Studio</div>
  <button class="new" id="new" type="button"><span aria-hidden="true">＋</span> New invoice</button>
  <button class="new nav2" id="check-nav" type="button"><span aria-hidden="true">✓</span> Check an invoice</button>
  <h6>Sent</h6>
  <ul id="sent" aria-label="Sent invoices"></ul>
  <div class="foot" data-server>
    <input class="in" id="key" type="password" placeholder="API key" autocomplete="off" aria-label="API key">
    <a href="/docs">API documentation</a>
  </div>
</aside>
<main>
  <div class="banner" id="auth" hidden><span aria-hidden="true">🔑</span><span>This server needs an API key. Paste one in the sidebar.</span></div>

  <section id="compose">
    <div class="top">
      <div class="title"><p class="eyebrow" id="spec">Draft</p><h1 id="heading">New invoice</h1></div>
      <span class="state" id="state">Checking…</span>
      <button class="btn primary" id="send" type="button" disabled><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.3 10l12.6 2-12.6 2z" fill="currentColor"/></svg>Send</button>
    </div>
    <div class="grid">
      <form id="form" autocomplete="off" onsubmit="return false">
        <div class="card"><h2>Details</h2>
          <div class="row r4" id="details"></div>
          <div class="row r4" id="details2" style="margin-top:12px"></div>
        </div>
        <div class="card"><h2>Parties <small>Electronic address: scheme and identifier, e.g. 0208 + Belgian enterprise number</small></h2>
          <div class="parties"><div class="party" id="seller"></div><div class="party" id="buyer"></div></div>
        </div>
        <div class="card"><h2>Lines</h2>
          <div class="lines">
            <div class="lh" aria-hidden="true"><span>Description</span><span class="r">Qty</span><span>Unit</span><span class="r">Price</span><span>VAT</span><span class="r">Rate %</span><span class="r">Net</span><span></span></div>
            <div id="lines" class="lines"></div>
          </div>
          <button class="add" id="addline" type="button">＋ Add line</button>
        </div>
        <div class="card"><h2>Payment</h2><div class="row r2" id="payment"></div></div>
      </form>

      <div class="sticky">
        <div class="card total stale" id="total">
          <div class="k">Total due</div>
          <div class="amount" id="amount">—</div>
          <div class="rows" id="rows"></div>
          <ul class="issues" id="issues"></ul>
        </div>
        <div class="card"><h2>Output</h2>
          <fieldset class="seg" style="border:0;margin:0 0 12px;padding:2px" aria-label="Output format">
            <label><input type="radio" name="fmt" value="ubl" checked><span>UBL</span></label>
            <label><input type="radio" name="fmt" value="cii"><span>CII</span></label>
            <label data-server><input type="radio" name="fmt" value="facturx"><span>Factur-X PDF</span></label>
          </fieldset>
          <div class="preview" id="preview"><div class="msg">Valid invoices preview here.</div></div>
          <div class="out-actions"><button class="btn plain" id="copy" type="button" disabled>Copy</button><button class="btn plain" id="download" type="button" disabled>Download</button></div>
        </div>
      </div>
    </div>
  </section>

  <section id="detail" hidden>
    <div class="top">
      <div class="title"><p class="eyebrow" id="d-eyebrow">Sent invoice</p><h1 id="d-number"></h1></div>
      <button class="btn plain" id="d-ubl" type="button">Download XML</button>
      <button class="btn plain" id="d-back" type="button">Back to editor</button>
    </div>
    <div class="grid">
      <div><div class="card"><h2>Delivery</h2><ol class="timeline" id="timeline"></ol></div>
        <div id="doc"></div></div>
      <div class="card"><h2>Details</h2><dl class="facts" id="facts"></dl></div>
    </div>
  </section>

  <section id="check" hidden>
    <div class="top">
      <div class="title"><p class="eyebrow" id="c-eyebrow">Inbound</p><h1 id="c-title">Check an invoice</h1></div>
      <span class="state" id="c-state" hidden></span>
      <button class="btn plain" id="c-edit" type="button" hidden>Open in editor</button>
    </div>
    <label class="drop" id="drop">
      <input type="file" id="c-file" accept=".xml,.pdf,application/xml,text/xml,application/pdf" hidden>
      <span class="ico" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg></span>
      <b>Drop a UBL, CII or Factur-X invoice</b>
      <span>or click to choose a file. It is checked against the EN 16931, Peppol and country rules, and every stated total is recomputed.</span>
    </label>
    <div class="grid" id="c-result" hidden>
      <div><div id="c-doc"></div><div class="card" id="c-pdf" hidden><h2>PDF</h2><div class="preview"><iframe id="c-frame" title="Received PDF"></iframe></div></div></div>
      <div class="card"><h2>Checks</h2><ul class="issues" id="c-issues"></ul><dl class="facts" id="c-facts" style="margin-top:16px"></dl></div>
    </div>
  </section>
</main>
</div>
<div id="toast" role="status" aria-live="polite"></div>
<script>
'use strict';
const $ = (s) => document.querySelector(s);
const h = (tag, attrs, ...kids) => {
  const el = document.createElement(tag);
  for (const k in attrs || {}) {
    const v = attrs[k];
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid != null && kid !== false) el.append(kid instanceof Node ? kid : String(kid));
  return el;
};
// Storage can be missing or blocked (a sandboxed frame, strict privacy settings): even
// reading window.sessionStorage throws there, so look it up inside the try.
const store = {
  get(k, area = 'localStorage') { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v, area = 'localStorage') { try { window[area].setItem(k, v); } catch {} },
};

// ---- invoice state -------------------------------------------------------
const iso = (d) => d.toISOString().slice(0, 10);
const template = () => ({
  profile: 'peppol', number: 'INV-' + new Date().getFullYear() + '-' + String(Math.floor(Math.random() * 9000) + 1000),
  issueDate: iso(new Date()), dueDate: iso(new Date(Date.now() + 30 * 864e5)), currency: 'EUR', buyerReference: 'PO-77881',
  seller: { name: 'Atelier Lumière BV', vatId: 'BE0123456749', endpoint: { scheme: '0208', id: '0123456749' },
    address: { street: 'Rue de la Loi 16', city: 'Brussel', postalCode: '1000', country: 'BE' } },
  buyer: { name: 'Brouwerij De Kroon NV', vatId: 'BE0765432146', endpoint: { scheme: '0208', id: '0765432146' },
    address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' } },
  payment: { iban: 'BE68 5390 0754 7034', terms: 'Net 30 days' },
  lines: [
    { name: 'Brand identity workshop', quantity: 2, unitCode: 'DAY', unitPrice: 950, vat: { category: 'S', rate: 21 } },
    { name: 'Design books', quantity: 4, unitCode: 'C62', unitPrice: 39.99, vat: { category: 'S', rate: 6 } },
  ],
});
let inv;
try { inv = JSON.parse(store.get('studio.draft')) || template(); } catch { inv = template(); }
if (!inv || !Array.isArray(inv.lines)) inv = template();

const parsePath = (p) => p.replace(/\[(\d+)\]/g, '.$1').split('.');
const getPath = (o, p) => parsePath(p).reduce((a, k) => (a == null ? undefined : a[k]), o);
const setPath = (o, p, v) => {
  const ks = parsePath(p);
  let a = o;
  for (let i = 0; i < ks.length - 1; i++) {
    if (a[ks[i]] == null) a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {};
    a = a[ks[i]];
  }
  if (v === '' || v == null) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = v;
};

// ---- form ----------------------------------------------------------------
const PROFILES = [['peppol', 'Peppol BIS 3.0'], ['xrechnung', 'XRechnung 3.0'], ['en16931', 'EN 16931'], ['ro', 'RO CIUS (e-Factura)']];
const CURRENCIES = ['EUR', 'PLN', 'RON', 'CZK', 'HUF', 'SEK', 'DKK', 'NOK', 'CHF', 'GBP', 'USD'].map((c) => [c, c]);
const UNITS = [['C62', 'unit'], ['HUR', 'hour'], ['DAY', 'day'], ['MON', 'month'], ['KGM', 'kg'], ['MTR', 'metre'], ['LTR', 'litre'], ['KWH', 'kWh']];
const VAT = [['S', 'S'], ['Z', 'Z'], ['E', 'E'], ['AE', 'AE'], ['K', 'K'], ['G', 'G'], ['O', 'O']];
const SCHEMES = [['0208', '0208 BE'], ['9930', '9930 DE VAT'], ['0204', '0204 Leitweg'], ['0106', '0106 NL KvK'], ['0190', '0190 NL OIN'], ['0088', '0088 GLN'], ['9925', '9925 BE VAT'], ['0009', '0009 FR SIRET'], ['9957', '9957 FR VAT'], ['0211', '0211 IT VAT'], ['9920', '9920 ES VAT']];

const field = (label, path, o = {}) => {
  const input = o.select
    ? h('select', { class: 'in', 'data-path': path, 'aria-label': label }, o.select.map(([v, t]) => h('option', { value: v, text: t })))
    : h('input', { class: 'in' + (o.num ? ' num' : ''), 'data-path': path, 'data-num': o.num ? '1' : null, type: o.type || 'text',
        inputmode: o.num ? 'decimal' : null, placeholder: o.placeholder || '', spellcheck: 'false', 'aria-label': label });
  return o.bare ? input : h('label', { class: 'field' }, h('span', { text: label }), input);
};
const party = (role, title) => [
  h('h3', { text: title }),
  h('div', { class: 'row r2' }, field('Name', role + '.name'), field('VAT number', role + '.vatId', { placeholder: 'BE0123456749' })),
  h('label', { class: 'field' }, h('span', { text: 'Electronic address (Peppol)' }),
    h('div', { class: 'ep' }, field('Scheme', role + '.endpoint.scheme', { select: SCHEMES, bare: true }), field('Identifier', role + '.endpoint.id', { bare: true }))),
  field('Street', role + '.address.street'),
  h('div', { class: 'row r3' }, field('City', role + '.address.city'), field('Postcode', role + '.address.postalCode'), field('Country', role + '.address.country', { placeholder: 'BE' })),
];
$('#details').append(field('Invoice number', 'number'), field('Issue date', 'issueDate', { type: 'date' }), field('Due date', 'dueDate', { type: 'date' }), field('Currency', 'currency', { select: CURRENCIES }));
$('#details2').append(field('Specification', 'profile', { select: PROFILES }), field('Buyer reference', 'buyerReference'), field('Purchase order', 'orderReference'), field('Note', 'note'));
$('#seller').append(...party('seller', 'From'));
$('#buyer').append(...party('buyer', 'To'));
$('#payment').append(field('IBAN', 'payment.iban'), field('Payment terms', 'payment.terms'));

function renderLines() {
  const box = $('#lines');
  box.replaceChildren(...inv.lines.map((_, i) => h('div', { class: 'line' },
    h('div', { class: 'desc' }, field('Description', 'lines[' + i + '].name', { bare: true })),
    field('Quantity', 'lines[' + i + '].quantity', { num: true, bare: true }),
    field('Unit', 'lines[' + i + '].unitCode', { select: UNITS, bare: true }),
    field('Unit price', 'lines[' + i + '].unitPrice', { num: true, bare: true }),
    field('VAT category', 'lines[' + i + '].vat.category', { select: VAT, bare: true }),
    field('VAT rate', 'lines[' + i + '].vat.rate', { num: true, bare: true }),
    h('div', { class: 'net', 'data-net': i, text: '' }),
    h('button', { class: 'rm', type: 'button', 'aria-label': 'Remove line ' + (i + 1), onclick: () => { inv.lines.splice(i, 1); renderLines(); changed(); } }, '✕'),
  )));
  fill(box);
  markIssues();
}
function fill(root) {
  for (const el of (root || document).querySelectorAll('[data-path]')) {
    const v = getPath(inv, el.dataset.path);
    el.value = v == null ? (el.tagName === 'SELECT' ? el.options[0].value : '') : String(v);
  }
}
$('#form').addEventListener('input', (e) => {
  const el = e.target.closest('[data-path]');
  if (!el) return;
  let v = el.value.trim();
  if (el.dataset.num) v = v === '' ? '' : Number(v.replace(',', '.'));
  setPath(inv, el.dataset.path, v);
  changed();
});
$('#addline').addEventListener('click', () => {
  inv.lines.push({ name: '', quantity: 1, unitCode: 'C62', unitPrice: 0, vat: { category: 'S', rate: (inv.lines[0] && inv.lines[0].vat && inv.lines[0].vat.rate) || 21 } });
  renderLines(); changed();
  const rows = document.querySelectorAll('#lines .line');
  rows[rows.length - 1].querySelector('input').focus();
});
$('#new').addEventListener('click', () => { inv = template(); fill(); renderLines(); showCompose(); changed(); toast('New draft'); });

// ---- API -------------------------------------------------------------------
const keyBox = $('#key');
keyBox.value = store.get('studio.key', 'sessionStorage') || '';
keyBox.addEventListener('change', () => { store.set('studio.key', keyBox.value, 'sessionStorage'); $('#auth').hidden = true; changed(); loadSent(); });
async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers);
  if (keyBox.value) headers.authorization = 'Bearer ' + keyBox.value;
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  const res = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body });
  if (res.status === 401) { $('#auth').hidden = false; }
  return res;
}

// ---- live validation ---------------------------------------------------------
let issues = [];
let timer = 0;
let seq = 0;
let lastValid = false;
const money = (v) => {
  if (v == null || v === '') return '—';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: inv.currency || 'EUR' }).format(Number(v)); }
  catch { return v + ' ' + (inv.currency || ''); }
};
function changed() {
  store.set('studio.draft', JSON.stringify(inv));
  $('#heading').textContent = inv.number || 'New invoice';
  $('#spec').textContent = 'Draft · ' + (PROFILES.find((p) => p[0] === (inv.profile || 'peppol')) || PROFILES[0])[1];
  // Instant line nets while the server checks the invoice.
  inv.lines.forEach((l, i) => {
    const cell = document.querySelector('[data-net="' + i + '"]');
    if (cell) cell.textContent = money(Math.round((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * 100) / 100);
  });
  $('#total').classList.add('stale');
  setState('Checking…', '');
  clearTimeout(timer);
  timer = setTimeout(validate, 250);
}
function setState(text, cls) { const s = $('#state'); s.textContent = text; s.className = 'state' + (cls ? ' ' + cls : ''); }
async function validate() {
  const mine = ++seq;
  let r;
  try {
    const res = await api('/v1/invoices/validate', { json: inv });
    r = await res.json();
    if (!res.ok) throw new Error(r.error || res.statusText);
  } catch (e) {
    if (mine === seq) { setState('Offline', 'bad'); $('#issues').replaceChildren(h('li', {}, h('div', { class: 'p', text: String(e.message || e) }))); }
    return;
  }
  if (mine !== seq) return;
  issues = r.errors.map((x) => Object.assign({ level: 'err' }, x)).concat(r.warnings.map((x) => Object.assign({ level: 'warn' }, x)));
  lastValid = r.valid;
  $('#send').disabled = !r.valid;
  setState(r.valid ? (r.warnings.length ? 'Valid · ' + r.warnings.length + ' note' + (r.warnings.length > 1 ? 's' : '') : 'Ready to send') : r.errors.length + ' to fix', r.valid ? 'ok' : 'bad');
  const rows = $('#rows');
  if (r.totals) {
    const t = r.totals;
    $('#amount').textContent = money(t.payable);
    $('#total').classList.remove('stale');
    rows.replaceChildren(
      h('span', { class: 'k', text: 'Net' }), h('span', { class: 'v', text: money(t.taxExclusive) }),
      ...t.vatBreakdown.flatMap((b) => [h('span', { class: 'k', text: 'VAT ' + b.category + (b.rate !== null ? ' · ' + b.rate + '%' : '') + ' on ' + money(b.taxable) }), h('span', { class: 'v', text: money(b.tax) })]),
      ...(Number(t.prepaid) ? [h('span', { class: 'k', text: 'Prepaid' }), h('span', { class: 'v', text: '− ' + money(t.prepaid) })] : []),
      h('span', { class: 'sep' }),
      h('span', { class: 'k', text: 'Total with VAT' }), h('span', { class: 'v', text: money(t.taxInclusive) }),
    );
    t.lines.forEach((l, i) => { const cell = document.querySelector('[data-net="' + i + '"]'); if (cell) cell.textContent = money(l.net); });
  } else {
    $('#amount').textContent = '—';
    rows.replaceChildren();
  }
  const list = $('#issues');
  list.replaceChildren(...issues.map((x) => h('li', { class: x.level }, h('button', { type: 'button', onclick: () => focusPath(x.path) },
    h('span', { class: 'rule', text: x.rule }), x.message, h('span', { class: 'p', text: x.path })))));
  if (r.valid && !r.warnings.length) list.replaceChildren(h('li', { class: 'ready' }, h('span', { text: '✓' }), h('span', { text: 'Every rule passes. Totals are exact to the cent.' })));
  markIssues();
  if (r.valid) preview(); else showPreviewMessage('Fix the issues above to preview the document.');
}
const covers = (issuePath, fieldPath) => fieldPath === issuePath || fieldPath.startsWith(issuePath + '.') || fieldPath.startsWith(issuePath + '[');
function markIssues() {
  for (const el of document.querySelectorAll('#form [data-path]'))
    el.setAttribute('aria-invalid', issues.some((x) => x.level === 'err' && x.path && covers(x.path, el.dataset.path)) ? 'true' : 'false');
}
function focusPath(path) {
  const el = [...document.querySelectorAll('#form [data-path]')].find((e) => covers(path, e.dataset.path)) || (path.startsWith('lines') && $('#addline'));
  if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.focus({ preventScroll: true }); }
}

// ---- output preview ------------------------------------------------------------
let output = null; // { blob, name, text }
let pdfUrl = '';
const fmt = () => document.querySelector('input[name=fmt]:checked').value;
for (const r of document.querySelectorAll('input[name=fmt]')) r.addEventListener('change', () => lastValid && preview());
function showPreviewMessage(text) {
  output = null; $('#copy').disabled = $('#download').disabled = true;
  $('#preview').replaceChildren(h('div', { class: 'msg', text }));
}
function highlightXml(xml) {
  const frag = document.createDocumentFragment();
  const re = /(<!--[\s\S]*?-->)|(<\/?[\w:.-]+)|([\w:.-]+)(=)("[^"]*")|(\/?>)/g;
  let last = 0, m, inTag = false;
  while ((m = re.exec(xml))) {
    if (m.index > last) frag.append(xml.slice(last, m.index));
    if (m[1]) frag.append(h('span', { class: 'xc', text: m[1] }));
    else if (m[2]) { frag.append(h('span', { class: 'xt', text: m[2] })); inTag = true; }
    else if (m[3] && inTag) frag.append(h('span', { class: 'xa', text: m[3] }), '=', h('span', { class: 'xv', text: m[5] }));
    else if (m[6]) { frag.append(h('span', { class: 'xt', text: m[6] })); inTag = false; }
    else frag.append(m[0]);
    last = re.lastIndex;
  }
  frag.append(xml.slice(last));
  return frag;
}
async function preview() {
  const kind = fmt();
  const mine = seq;
  const path = { ubl: '/v1/invoices/ubl', cii: '/v1/invoices/cii', facturx: '/v1/invoices/facturx' }[kind];
  const res = await api(path, { json: inv });
  if (mine !== seq || kind !== fmt()) return;
  if (!res.ok) { const r = await res.json().catch(() => ({})); return showPreviewMessage((r.errors && r.errors[0] && r.errors[0].message) || r.error || 'This format could not be generated.'); }
  const blob = await res.blob();
  const safe = String(inv.number || 'invoice').replace(/[^\w.-]+/g, '_');
  if (kind === 'facturx') {
    if (pdfUrl) URL.revokeObjectURL(pdfUrl);
    pdfUrl = URL.createObjectURL(blob);
    output = { blob, name: safe + '.pdf' };
    $('#preview').replaceChildren(h('iframe', { src: pdfUrl, title: 'Factur-X PDF preview' }));
  } else {
    const text = await blob.text();
    output = { blob, name: safe + (kind === 'cii' ? '-cii' : '') + '.xml', text };
    $('#preview').replaceChildren(h('pre', {}, highlightXml(text)));
  }
  $('#copy').disabled = !output.text;
  $('#download').disabled = false;
}
const save = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
$('#download').addEventListener('click', () => output && save(output.blob, output.name));
$('#copy').addEventListener('click', async () => { if (!output || !output.text) return; try { await navigator.clipboard.writeText(output.text); toast('Copied XML'); } catch { toast('Copy is blocked here'); } });

// ---- sending and tracking ------------------------------------------------------------
let pendingKey = '';
$('#send').addEventListener('click', async () => {
  const btn = $('#send');
  btn.disabled = true;
  pendingKey = pendingKey || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  try {
    const res = await api('/v1/invoices/send', { json: inv, headers: { 'idempotency-key': pendingKey } });
    const r = await res.json();
    if (!res.ok) { toast(r.error || (r.errors && r.errors[0] && r.errors[0].message) || 'Not sent'); return; }
    pendingKey = '';
    const sentNumber = inv.number;
    // The next draft gets the next number, so the same number is never sent twice by accident.
    inv.number = String(inv.number).replace(/(\d+)(?!.*\d)/, (d) => String(Number(d) + 1).padStart(d.length, '0'));
    fill(); changed();
    toast('Sent ' + sentNumber + ' · next draft is ' + inv.number);
    await loadSent();
    openDetail(r.id);
  } catch (e) { toast('Not sent: ' + (e.message || e)); }
  finally { btn.disabled = !lastValid; }
});
const rel = (when) => {
  const s = (new Date(when).getTime() - Date.now()) / 1000;
  const f = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
  if (Math.abs(s) < 60) return f.format(Math.round(s), 'second');
  if (Math.abs(s) < 3600) return f.format(Math.round(s / 60), 'minute');
  if (Math.abs(s) < 86400) return f.format(Math.round(s / 3600), 'hour');
  return new Date(when).toLocaleDateString();
};
let current = '';
async function loadSent() {
  const res = await api('/v1/invoices?limit=50').catch(() => null);
  const list = $('#sent');
  if (!res || !res.ok) { list.replaceChildren(h('li', { class: 'empty', text: res && res.status === 401 ? 'Add your API key to see sent invoices.' : 'Could not load sent invoices.' })); return; }
  const { items } = await res.json();
  list.replaceChildren(...(items.length ? items.map((it) => h('li', {}, h('button', { type: 'button', 'aria-current': it.id === current ? 'true' : 'false', onclick: () => openDetail(it.id) },
    h('span', { class: 'dot ' + it.status, title: it.status }), h('span', { class: 'no', text: it.number }), h('span', { class: 'when', text: rel(it.createdAt) }),
    h('span', { class: 'to', text: (it.channel || 'peppol').toUpperCase() + ' → ' + it.receiver })))) : [h('li', { class: 'empty', text: 'Nothing sent yet.' })]));
}
let poll = 0;
async function openDetail(id) {
  current = id;
  clearTimeout(poll);
  const res = await api('/v1/invoices/' + encodeURIComponent(id));
  if (!res.ok) return toast('Could not open that invoice');
  const d = await res.json();
  show('detail');
  $('#d-number').textContent = d.number;
  $('#d-eyebrow').textContent = (d.documentType === 'credit-note' ? 'Credit note' : 'Invoice') + ' · ' + (d.channel || 'peppol').toUpperCase();
  const final = d.status === 'delivered' || d.status === 'failed';
  const steps = d.history.slice();
  if (!final) steps.push({ status: d.status === 'queued' ? 'delivering' : 'awaiting delivery', pending: true });
  const icon = { queued: '•', sent: '↗', delivered: '✓', failed: '!' };
  $('#timeline').replaceChildren(...steps.map((e) => h('li', {},
    h('span', { class: 'node ' + (e.pending ? 'pulse' : e.status), text: e.pending ? '' : icon[e.status] || '•' }),
    h('div', {}, h('b', { text: e.status }), e.detail ? h('div', { class: 'd', text: e.detail }) : null),
    e.at ? h('time', { datetime: e.at, text: new Date(e.at).toLocaleTimeString() }) : h('span'))));
  const facts = [['Status', d.status], ['From', d.sender], ['To', d.receiver], ['Channel', (d.channel || 'peppol').toUpperCase()], ['Created', new Date(d.createdAt).toLocaleString()], ['Transport id', d.transportId], ['Invoice id', d.id]];
  if (d.businessStatus) facts.splice(1, 0, ['Buyer response', d.businessStatus.code + ' · ' + d.businessStatus.meaning]);
  $('#facts').replaceChildren(...facts.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
  if (id !== shownDoc) { shownDoc = id; $('#doc').replaceChildren(); loadDocument(id); }
  $('#d-ubl').onclick = async () => { const r = await api('/v1/invoices/' + encodeURIComponent(id) + '/ubl'); if (r.ok) save(await r.blob(), d.number + '.xml'); };
  loadSent();
  if (!final) poll = setTimeout(() => current === id && !$('#detail').hidden && openDetail(id), 1500);
}
let shownDoc = '';
// Reads the stored XML back through the server's own parser, so what is shown is what was sent.
async function loadDocument(id) {
  const xml = await api('/v1/invoices/' + encodeURIComponent(id) + '/ubl');
  if (!xml.ok) return;
  const parsed = await api('/v1/inbound/parse', { body: await xml.blob(), headers: { 'content-type': 'application/xml' } });
  if (!parsed.ok || id !== current) return;
  const { invoice: d, syntax } = await parsed.json();
  $('#doc').replaceChildren(await documentCard(d, syntax));
}

// One invoice as a card: parties, lines and the amount due. Line nets and the
// total come from the engine (exact decimals), not from browser arithmetic.
const SYNTAX = { ubl: 'UBL', cii: 'CII', facturx: 'Factur-X' };
const syntaxLabel = (x) => SYNTAX[String(x || '').toLowerCase()] || String(x || '').toUpperCase();
const profileLabel = (p) => (PROFILES.find((x) => x[0] === p) || [p, p])[1];
async function documentCard(d, syntax) {
  const cur = d.currency || 'EUR';
  const m = (v) => { try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur }).format(Number(v)); } catch { return v + ' ' + cur; } };
  const who = (p) => h('div', {}, h('b', { text: (p && p.name) || '—' }),
    h('div', { class: 'm', text: p ? [p.vatId, p.address && [p.address.city, p.address.country].filter(Boolean).join(', ')].filter(Boolean).join(' · ') : '' }));
  const checked = await api('/v1/invoices/validate', { json: d }).then((r) => r.json()).catch(() => null);
  const t = checked && checked.totals;
  const lines = d.lines || [];
  return h('div', { class: 'card' },
    h('h2', {}, 'Document ', h('small', { text: [syntaxLabel(syntax), d.number, d.issueDate && 'issued ' + d.issueDate].filter(Boolean).join(' · ') })),
    h('div', { class: 'doc-parties' }, who(d.seller), who(d.buyer)),
    h('table', { class: 'doc-lines' },
      h('tr', {}, h('th', { text: 'Item' }), h('th', { class: 'r', text: 'Qty' }), h('th', { class: 'r', text: 'Price' }), h('th', { class: 'r', text: 'VAT' }), h('th', { class: 'r', text: 'Net' })),
      ...lines.map((l, i) => h('tr', {}, h('td', { text: l.name }), h('td', { class: 'r', text: l.quantity }), h('td', { class: 'r', text: m(l.unitPrice) }),
        h('td', { class: 'r', text: l.vat ? l.vat.category + (l.vat.rate != null ? ' ' + l.vat.rate + '%' : '') : '' }),
        h('td', { class: 'r', text: t && t.lines[i] ? m(t.lines[i].net) : '—' })))),
    h('div', { class: 'doc-total' }, h('span', { class: 'm', text: t ? 'Total due' : 'Total due (not computed: the invoice has errors)' }), h('b', { text: t ? m(t.payable) : '' })));
}

function show(view) {
  for (const v of ['compose', 'detail', 'check']) $('#' + v).hidden = v !== view;
  $('#check-nav').setAttribute('aria-current', view === 'check' ? 'true' : 'false');
}
function showCompose() { current = ''; clearTimeout(poll); show('compose'); loadSent(); }
$('#d-back').addEventListener('click', showCompose);

// ---- checking received invoices --------------------------------------------------------
let received = null;
let receivedPdf = '';
$('#check-nav').addEventListener('click', () => { current = ''; clearTimeout(poll); show('check'); loadSent(); });
const drop = $('#drop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) checkFile(f); });
$('#c-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) checkFile(f); e.target.value = ''; });
async function checkFile(file) {
  const bytes = await file.arrayBuffer();
  const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  const type = pdf ? 'application/pdf' : 'application/xml';
  $('#c-title').textContent = file.name;
  $('#c-eyebrow').textContent = 'Checking…';
  const [vr, pr] = await Promise.all([
    api('/v1/inbound/validate', { body: bytes, headers: { 'content-type': type } }),
    api('/v1/inbound/parse', { body: bytes, headers: { 'content-type': type } }),
  ]);
  const v = await vr.json().catch(() => ({ valid: false, errors: [{ rule: 'HTTP', path: '', message: vr.statusText }], warnings: [] }));
  const parsed = pr.ok ? await pr.json() : null;
  received = parsed && parsed.invoice;
  const errors = v.errors || [], warnings = v.warnings || [];
  const syntax = (v.facturxProfile ? 'Factur-X ' + v.facturxProfile : syntaxLabel(v.syntax || (parsed && parsed.syntax))) || 'Unknown';
  $('#c-eyebrow').textContent = 'Received · ' + syntax;
  const st = $('#c-state');
  st.hidden = false;
  st.textContent = v.valid ? (warnings.length ? 'Valid · ' + warnings.length + ' note' + (warnings.length > 1 ? 's' : '') : 'Valid') : errors.length + ' to fix';
  st.className = 'state ' + (v.valid ? 'ok' : 'bad');
  $('#c-edit').hidden = !received;
  $('#c-issues').replaceChildren(...(errors.length || warnings.length
    ? errors.map((x) => Object.assign({ level: 'err' }, x)).concat(warnings.map((x) => Object.assign({ level: 'warn' }, x))).map((x) =>
      h('li', { class: x.level + ' static' }, h('span', { class: 'rule', text: x.rule }), x.message, x.path ? h('span', { class: 'p', text: x.path }) : null))
    : [h('li', { class: 'ready' }, h('span', { text: '✓' }), h('span', { text: 'Every rule passes, and the stated totals match the lines to the cent.' }))]));
  const kb = (n) => (n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' kB');
  const facts = [['File', file.name], ['Size', kb(file.size)], ['Syntax', syntax], ['Specification', v.profile ? profileLabel(v.profile) : (parsed && parsed.customizationId) || '—']];
  $('#c-facts').replaceChildren(...facts.flatMap(([k, val]) => [h('dt', { text: k }), h('dd', { text: val })]));
  $('#c-doc').replaceChildren(received ? await documentCard(received, parsed.syntax) : h('div', { class: 'card' }, h('h2', { text: 'Document' }), h('p', { class: 'msg', text: 'This file could not be read as an invoice.' })));
  if (receivedPdf) URL.revokeObjectURL(receivedPdf);
  receivedPdf = pdf ? URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })) : '';
  $('#c-pdf').hidden = !pdf;
  if (pdf) $('#c-frame').src = receivedPdf;
  $('#c-result').hidden = false;
  drop.classList.add('small');
}
$('#c-edit').addEventListener('click', () => {
  if (!received) return;
  inv = JSON.parse(JSON.stringify(received));
  if (!Array.isArray(inv.lines)) inv.lines = [];
  fill(); renderLines(); showCompose(); changed();
  toast('Opened ' + (inv.number || 'the invoice') + ' in the editor');
});

let toastTimer = 0;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 2600); }

fill();
renderLines();
changed();
loadSent();
</script>
</body>
</html>`;
