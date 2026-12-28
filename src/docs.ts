// Self-contained API docs page (served at /docs). No third-party code: it reads
// /openapi.json from this server and includes a small validation playground.
export const DOCS_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>E-invoicing API</title>
<style>
  :root {
    --bg: #fbfbfd; --card: #ffffff; --fg: #1d1d1f; --muted: #6e6e73; --hair: rgba(0,0,0,.08);
    --fill: rgba(0,0,0,.04); --blue: #0071e3; --green: #1d8a3a; --red: #d70015; --orange: #c25e00;
    --code: #f5f5f7; --shadow: 0 1px 2px rgba(0,0,0,.04), 0 8px 28px rgba(0,0,0,.06);
    color-scheme: light dark;
  }
  @media (prefers-color-scheme: dark) {
    :root { --bg: #000; --card: #1c1c1e; --fg: #f5f5f7; --muted: #98989d; --hair: rgba(255,255,255,.1);
      --fill: rgba(255,255,255,.06); --blue: #2997ff; --green: #30d158; --red: #ff453a; --orange: #ff9f0a; --code: #2c2c2e; --shadow: none; }
  }
  * { box-sizing: border-box; }
  html { -webkit-font-smoothing: antialiased; }
  body { margin: 0; background: var(--bg); color: var(--fg);
    font: 17px/1.47 -apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI Variable Text", "Segoe UI", Inter, system-ui, sans-serif; letter-spacing: -.01em; }
  main { max-width: 980px; margin: 0 auto; padding: 88px 24px 120px; }
  .eyebrow { color: var(--muted); font-size: 14px; font-weight: 600; letter-spacing: .02em; margin: 0 0 10px; }
  h1 { font: 700 56px/1.07 -apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI Variable Display", "Segoe UI", Inter, system-ui, sans-serif; letter-spacing: -.035em; margin: 0; }
  .lede { font-size: 21px; line-height: 1.38; color: var(--muted); max-width: 640px; margin: 18px 0 0; letter-spacing: -.015em; }
  .facts { display: flex; flex-wrap: wrap; gap: 8px; margin: 28px 0 0; padding: 0; list-style: none; }
  .facts li { background: var(--fill); border-radius: 980px; padding: 6px 14px; font-size: 14px; color: var(--muted); }
  h2 { font-size: 32px; letter-spacing: -.025em; margin: 96px 0 6px; }
  .sub { color: var(--muted); margin: 0 0 28px; }
  .card { background: var(--card); border-radius: 18px; box-shadow: var(--shadow); overflow: hidden; }
  .row { display: grid; grid-template-columns: 76px 1fr auto; align-items: center; gap: 14px; padding: 16px 22px; cursor: pointer; }
  .row + .row, details + details .row { border-top: .5px solid var(--hair); }
  details summary { list-style: none; } details summary::-webkit-details-marker { display: none; }
  .method { font: 600 12px/1 ui-monospace, "SF Mono", Menlo, Consolas, monospace; text-align: center; padding: 6px 0; border-radius: 7px; }
  .GET { color: var(--blue); background: color-mix(in srgb, var(--blue) 12%, transparent); }
  .POST { color: var(--green); background: color-mix(in srgb, var(--green) 12%, transparent); }
  .path { font: 500 15px ui-monospace, "SF Mono", Menlo, Consolas, monospace; letter-spacing: 0; }
  .summary { color: var(--muted); font-size: 15px; text-align: right; }
  .chev { color: var(--muted); transition: transform .2s ease; }
  details[open] .chev { transform: rotate(90deg); }
  .detail { padding: 0 22px 20px 112px; color: var(--muted); font-size: 15px; }
  .detail p { margin: 0 0 10px; line-height: 1.9; } .detail .in { font-size: 12px; opacity: .7; }
  .detail code { background: var(--code); border-radius: 6px; padding: 2px 6px; font-size: 13px; color: var(--fg); }
  .play { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  @media (max-width: 760px) { .play { grid-template-columns: 1fr; } h1 { font-size: 40px; } .row { grid-template-columns: 64px 1fr; } .summary, .chev { display: none; } .detail { padding-left: 22px; } }
  textarea { width: 100%; min-height: 380px; resize: vertical; border: 0; outline: none; background: transparent; color: var(--fg);
    font: 13px/1.55 ui-monospace, "SF Mono", Menlo, Consolas, monospace; padding: 20px 22px; }
  .bar { display: flex; gap: 10px; align-items: center; padding: 12px 14px 12px 22px; border-top: .5px solid var(--hair); }
  input { flex: 1; min-width: 0; border: 0; border-radius: 980px; background: var(--fill); color: var(--fg); padding: 9px 14px; font: inherit; font-size: 14px; outline: none; }
  input:focus, textarea:focus-visible { box-shadow: 0 0 0 3px color-mix(in srgb, var(--blue) 35%, transparent); }
  button { border: 0; border-radius: 980px; background: var(--blue); color: #fff; font: 600 15px/1 inherit; font-family: inherit; padding: 11px 20px; cursor: pointer; }
  button:hover { filter: brightness(1.08); } button:active { transform: scale(.98); }
  .out { padding: 22px; min-height: 380px; font-size: 15px; }
  .verdict { font-size: 22px; font-weight: 700; letter-spacing: -.02em; margin: 0 0 4px; }
  .ok { color: var(--green); } .bad { color: var(--red); }
  .issues { list-style: none; padding: 0; margin: 16px 0 0; }
  .issues li { padding: 12px 0; border-top: .5px solid var(--hair); }
  .rule { font: 600 12px ui-monospace, "SF Mono", Menlo, Consolas, monospace; color: var(--red); }
  .warn .rule { color: var(--orange); }
  .totals { display: grid; grid-template-columns: 1fr auto; gap: 6px 16px; margin-top: 18px; font-variant-numeric: tabular-nums; }
  .totals .k { color: var(--muted); } .totals > :nth-child(even) { text-align: right; }
  .totals .big { font-weight: 700; font-size: 19px; color: var(--fg); padding-top: 10px; margin-top: 4px; border-top: .5px solid var(--hair); }
  .placeholder { color: var(--muted); }
  footer { margin-top: 96px; color: var(--muted); font-size: 13px; border-top: .5px solid var(--hair); padding-top: 18px; }
  a { color: var(--blue); text-decoration: none; } a:hover { text-decoration: underline; }
  .cta { display: flex; flex-wrap: wrap; align-items: center; gap: 22px; margin: 30px 0 0; }
  .cta .button { display: inline-flex; align-items: center; height: 44px; padding: 0 22px; border-radius: 980px; background: var(--blue); color: #fff; font-weight: 600; font-size: 16px; }
  .cta .button:hover { text-decoration: none; filter: brightness(1.08); }
</style>
</head>
<body>
<main>
  <p class="eyebrow">Peppol BIS 3.0 · XRechnung 3.0 · Factur-X · RO e-Factura · eRačun · KSeF</p>
  <h1>E-invoicing,<br>without the XML.</h1>
  <p class="lede">Send a simple JSON invoice. Get back validated UBL, every total computed to the cent, and errors that say exactly what to fix.</p>
  <p class="cta"><a class="button" href="/studio">Open Invoice Studio</a><a href="/openapi.json">OpenAPI 3.1 schema ›</a></p>
  <ul class="facts">
    <li>UBL 2.1</li><li>CII D16B</li><li>Factur-X PDF/A-3 (all profiles)</li><li>CIUS-RO (ANAF)</li><li>HR CIUS 2025</li><li>KSeF FA(3)</li><li>CEN EN 16931 rules</li><li>Peppol rules</li><li>XRechnung (KoSIT)</li><li>Belgian KBO/BCE</li><li>Exact decimals</li>
  </ul>

  <h2>Try it</h2>
  <p class="sub">Edit the sample and validate it against this server.</p>
  <div class="play">
    <div class="card">
      <textarea id="body" spellcheck="false" aria-label="Invoice JSON"></textarea>
      <div class="bar">
        <input id="key" type="password" placeholder="API key (if required)" autocomplete="off" aria-label="API key">
        <button id="go">Validate</button>
      </div>
    </div>
    <div class="card out" id="out" aria-live="polite"><p class="placeholder">Results appear here.</p></div>
  </div>

  <h2>Endpoints</h2>
  <p class="sub">Authenticate with <code style="font-size:15px">Authorization: Bearer &lt;key&gt;</code>. Full schema: <a href="/openapi.json">openapi.json</a>.</p>
  <div class="card" id="endpoints"></div>

  <footer>Runs on your own infrastructure. Totals use exact decimal arithmetic; generated documents are checked against the official CEN, Peppol and KoSIT rules and the Mustang/veraPDF validator in the test suite.</footer>
</main>
<script>
const sample = {
  number: 'INV-2026-0042', issueDate: '2026-10-14', dueDate: '2026-11-13', currency: 'EUR', buyerReference: 'PO-77881',
  seller: { name: 'Atelier Lumière BV', vatId: 'BE0123456749', endpoint: { scheme: '0208', id: '0123456749' }, address: { city: 'Brussel', country: 'BE' } },
  buyer: { name: 'Brouwerij De Kroon NV', vatId: 'BE0765432146', endpoint: { scheme: '0208', id: '0765432146' }, address: { city: 'Gent', country: 'BE' } },
  payment: { iban: 'BE68 5390 0754 7034' },
  lines: [
    { name: 'Brand identity workshop', quantity: 2, unitCode: 'DAY', unitPrice: 950, vat: { category: 'S', rate: 21 } },
    { name: 'Design books', quantity: 4, unitPrice: 39.99, vat: { category: 'S', rate: 6 } }
  ]
};
const $ = (s) => document.querySelector(s);
$('#body').value = JSON.stringify(sample, null, 2);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

$('#go').addEventListener('click', async () => {
  const out = $('#out');
  let body;
  try { body = JSON.parse($('#body').value); } catch (e) { out.innerHTML = '<p class="verdict bad">Not valid JSON</p><p>' + esc(e.message) + '</p>'; return; }
  const headers = { 'content-type': 'application/json' };
  if ($('#key').value) headers.authorization = 'Bearer ' + $('#key').value;
  const res = await fetch('/v1/invoices/validate', { method: 'POST', headers, body: JSON.stringify(body) });
  const r = await res.json();
  if (!res.ok) { out.innerHTML = '<p class="verdict bad">' + esc(r.error || res.statusText) + '</p>'; return; }
  const list = (items, cls) => items.map((i) => '<li class="' + cls + '"><span class="rule">' + esc(i.rule) + '</span> <code>' + esc(i.path) + '</code><br>' + esc(i.message) + '</li>').join('');
  let html = r.valid ? '<p class="verdict ok">Valid</p><p class="placeholder">Ready to send as Peppol BIS 3.0 UBL.</p>' : '<p class="verdict bad">' + r.errors.length + ' to fix</p>';
  if (r.errors.length || r.warnings.length) html += '<ul class="issues">' + list(r.errors, 'err') + list(r.warnings, 'warn') + '</ul>';
  if (r.totals) {
    const t = r.totals;
    html += '<div class="totals"><span class="k">Net</span><span>' + t.taxExclusive + '</span>' +
      t.vatBreakdown.map((b) => '<span class="k">VAT ' + b.category + (b.rate !== null ? ' ' + b.rate + '%' : '') + '</span><span>' + b.tax + '</span>').join('') +
      '<span class="k big">Total due</span><span class="big">' + t.payable + ' ' + (body.currency || '') + '</span></div>';
  }
  out.innerHTML = html;
});

fetch('/openapi.json').then((r) => r.json()).then((spec) => {
  const rows = [];
  for (const [path, ops] of Object.entries(spec.paths)) for (const [m, op] of Object.entries(ops)) rows.push({ m: m.toUpperCase(), path, op });
  $('#endpoints').innerHTML = rows.map(({ m, path, op }) =>
    '<details><summary class="row"><span class="method ' + m + '">' + m + '</span><span class="path">' + esc(path) + '</span>' +
    '<span class="summary">' + esc(op.summary || '') + ' <span class="chev">›</span></span></summary>' +
    '<div class="detail">' +
    (op.parameters ? '<p>' + op.parameters.map((p) => '<code>' + esc(p.name) + '</code> <span class="in">' + esc(p.in) + '</span>' + (p.description ? ' ' + esc(p.description) : '')).join('<br>') + '</p>' : '') +
    '<p>' + Object.entries(op.responses || {}).map(([k, v]) => '<code>' + esc(k) + '</code> ' + esc(v.description || '')).join('<br>') + '</p></div></details>').join('');
});
</script>
</body>
</html>`;
