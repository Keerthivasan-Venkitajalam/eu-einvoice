// Invoice Studio (served at /studio): write an invoice, see it as the customer will,
// and have every rule checked as you type. It shows the document as UBL, CII or a
// Factur-X PDF, sends it through the configured channel and follows its delivery.
// Received invoices (UBL, CII or Factur-X PDF) can be dropped in to be checked and
// opened in the editor. One self-contained page: no third-party code, and it talks
// only to this server's own API.
export const STUDIO_HTML = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Invoice Studio</title>
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%23128a4b'/%3E%3Cpath d='M9 6.5h10l4.5 4.5v14.5H9z' fill='%23fff'/%3E%3Cpath d='m12.5 17.6 2.7 2.7 5-5.4' fill='none' stroke='%23128a4b' stroke-width='2.3' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E">
<style>
:root{--bg:#f5f5f7;--side:rgba(251,251,253,.86);--card:#fff;--fg:#1d1d1f;--muted:#63636a;--faint:#8a8a90;--hair:rgba(0,0,0,.09);
--fill:rgba(118,118,128,.09);--fill2:rgba(118,118,128,.15);--blue:#0066cc;--green:#126e2e;--red:#c4001a;--orange:#a34e00;
--code:#f5f5f7;--shadow:0 1px 2px rgba(0,0,0,.04),0 6px 24px rgba(0,0,0,.05);
--xt:#0b5cad;--xa:#8a4b00;--xv:#c41a16;--xc:#6c7986;color-scheme:light dark}
@media (prefers-color-scheme:dark){:root{--bg:#000;--side:rgba(22,22,24,.86);--card:#1c1c1e;--fg:#f5f5f7;--muted:#a1a1a8;--faint:#8e8e93;--hair:rgba(255,255,255,.12);
--fill:rgba(118,118,128,.2);--fill2:rgba(118,118,128,.32);--blue:#409cff;--green:#30d158;--red:#ff6961;--orange:#ffb340;--code:#0e0e10;--shadow:none;
--xt:#6bdfff;--xa:#ffa14f;--xv:#ff8170;--xc:#7f8c98}}
*{box-sizing:border-box}html{-webkit-font-smoothing:antialiased;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:14px/1.45 -apple-system,BlinkMacSystemFont,"SF Pro Text","Inter","Segoe UI Variable Text","Segoe UI",system-ui,sans-serif;letter-spacing:-.006em}
button,input,select,textarea{font:inherit;color:inherit;letter-spacing:inherit}
.app{display:grid;grid-template-columns:236px minmax(0,1fr);min-height:100vh}
:focus-visible{outline:3px solid color-mix(in srgb,var(--blue) 55%,transparent);outline-offset:2px}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}
.skip{position:fixed;left:12px;top:-60px;z-index:20;padding:10px 16px;border-radius:10px;background:var(--fg);color:var(--bg);font-weight:600;text-decoration:none}.skip:focus{top:12px}
[hidden]{display:none!important}

/* sidebar */
.side{position:sticky;top:0;height:100vh;display:flex;flex-direction:column;gap:6px;padding:20px 14px 16px;background:var(--side);
-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-right:.5px solid var(--hair)}
.brand{display:flex;align-items:center;gap:10px;margin:0 0 10px;padding:0 6px;font-weight:650;font-size:15px;letter-spacing:-.015em}
.brand svg{width:28px;height:28px;flex:none}
.nav{display:grid;gap:4px}
.nav button{display:flex;align-items:center;gap:9px;width:100%;height:36px;padding:0 10px;border:0;border-radius:10px;background:transparent;font-weight:600;cursor:pointer;text-align:left}
.nav button:hover{background:var(--fill)}.nav button[aria-current=page]{background:var(--fill2)}
.nav svg{width:18px;height:18px;flex:none;color:var(--blue)}
.side h2{margin:16px 10px 2px;font-size:12px;font-weight:600;color:var(--muted)}
#sent{list-style:none;margin:0;padding:0;overflow:auto;flex:1;min-height:0}
#sent li button{all:unset;box-sizing:border-box;display:grid;grid-template-columns:10px 1fr auto;gap:2px 10px;align-items:center;width:100%;padding:9px 10px;border-radius:10px;cursor:pointer}
#sent li button:hover{background:var(--fill)}#sent li button:focus-visible{outline:3px solid color-mix(in srgb,var(--blue) 55%,transparent)}
#sent li button[aria-current=true]{background:color-mix(in srgb,var(--blue) 14%,transparent)}
#sent .no{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}#sent .when{font-size:12px;color:var(--muted);white-space:nowrap}
#sent .to{grid-column:2/4;font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dot{width:8px;height:8px;border-radius:50%;background:var(--faint)}
.dot.queued{background:var(--orange)}.dot.sent{background:var(--blue)}.dot.delivered{background:var(--green)}.dot.failed{background:var(--red)}
.sentbox{display:contents}.empty{margin:4px 10px;color:var(--muted);font-size:13px}
.foot{display:grid;gap:8px;padding:12px 4px 0;border-top:.5px solid var(--hair)}
.foot a{color:var(--blue);text-decoration:none;font-size:13px;padding:0 4px}.foot a:hover{text-decoration:underline}

/* fields */
.in{width:100%;height:36px;border:0;border-radius:8px;background-color:var(--fill);padding:0 10px;outline:none;box-shadow:0 0 0 1px var(--hair) inset;transition:box-shadow .15s,background .15s}
textarea.in{height:auto;min-height:62px;padding:8px 10px;resize:vertical;display:block}
.in:focus{background-color:var(--card);box-shadow:0 0 0 3px color-mix(in srgb,var(--blue) 35%,transparent),0 0 0 1.5px var(--blue) inset}
select.in{appearance:none;-webkit-appearance:none;padding-right:24px;cursor:pointer;text-overflow:ellipsis;
background-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='8' height='12' viewBox='0 0 8 12'%3E%3Cpath d='M1 4.5 4 1.5l3 3M1 7.5l3 3 3-3' fill='none' stroke='%238e8e93' stroke-width='1.4' stroke-linecap='round' stroke-linejoin='round'/%3E%3C/svg%3E");
background-repeat:no-repeat;background-position:right 9px center}
select.in option{background:var(--card);color:var(--fg)}
.in[aria-invalid=true]{box-shadow:0 0 0 1.5px var(--red) inset;background-color:color-mix(in srgb,var(--red) 6%,var(--card))}
.in.num{text-align:right;font-variant-numeric:tabular-nums}
.field{display:grid;gap:5px;min-width:0;align-content:start}.field>label{font-size:12.5px;color:var(--muted);font-weight:500}
.hint{font-size:12px;line-height:1.35;color:var(--muted)}.err{font-size:12px;line-height:1.35;color:var(--red);font-weight:500}
.checkbox{display:flex;gap:9px;align-items:center;min-height:36px;cursor:pointer}.checkbox input{width:18px;height:18px;margin:0;accent-color:var(--blue)}
#key{height:32px;font-size:13px}

/* main */
main{min-width:0;padding:26px 32px 80px;outline:none}main>section{max-width:1320px;margin:0 auto}
.top{display:flex;align-items:center;flex-wrap:wrap;gap:10px 12px;margin:0 0 20px}
.top .title{min-width:200px;flex:1}
.eyebrow{margin:0 0 3px;font-size:13px;font-weight:500;color:var(--muted)}
h1{margin:0;font:700 28px/1.15 -apple-system,BlinkMacSystemFont,"SF Pro Display","Inter","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;letter-spacing:-.028em;overflow-wrap:anywhere;outline:none}
.state{display:inline-flex;align-items:center;gap:6px;height:28px;padding:0 12px;border-radius:99px;font-size:13px;font-weight:600;background:var(--fill2);color:var(--fg);white-space:nowrap}
.state.ok{background:color-mix(in srgb,var(--green) 14%,transparent);color:var(--green)}
.state.bad{background:color-mix(in srgb,var(--red) 11%,transparent);color:var(--red)}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:7px;height:36px;padding:0 18px;border:0;border-radius:99px;font-weight:600;cursor:pointer;white-space:nowrap;transition:transform .12s,filter .2s,opacity .2s}
.btn:active{transform:scale(.97)}.btn:disabled{opacity:.45;cursor:default;transform:none}
.btn.primary{background:#0066cc;color:#fff}.btn.primary:not(:disabled):hover{filter:brightness(1.1)}
.btn.plain{background:var(--fill2)}.btn.plain:hover{background:color-mix(in srgb,var(--fill2) 70%,var(--blue) 14%)}
.btn svg{width:16px;height:16px}.btn.sm{height:32px;padding:0 14px;font-size:13px}
.link{border:0;padding:4px 2px;background:none;color:var(--blue);font-weight:600;cursor:pointer;border-radius:6px}.link:hover{text-decoration:underline}
.grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(360px,42%);gap:20px;align-items:start}
.grid>*,.sticky,.card{min-width:0}
.card{background:var(--card);border-radius:16px;box-shadow:var(--shadow);padding:18px 20px 20px;margin:0 0 16px}
.card h2{margin:0 0 14px;padding:0;font-size:16px;font-weight:650;letter-spacing:-.012em}
fieldset{border:0;margin:0;padding:0;min-width:0}
.row{display:grid;gap:12px;grid-template-columns:repeat(12,minmax(0,1fr))}.row+.row,.row+details,details+.row{margin-top:12px}
.s2{grid-column:span 2}.s3{grid-column:span 3}.s4{grid-column:span 4}.s5{grid-column:span 5}.s6{grid-column:span 6}.s8{grid-column:span 8}.s12{grid-column:span 12}
.parties{display:grid;grid-template-columns:1fr 1fr;gap:16px}.parties .card{margin:0}.parties{margin:0 0 16px}
details>summary{list-style:none;display:inline-flex;align-items:center;gap:6px;margin-top:12px;padding:4px 2px;color:var(--blue);font-weight:600;font-size:13px;cursor:pointer;border-radius:6px}
details>summary::-webkit-details-marker{display:none}
details>summary::before{content:"";width:7px;height:7px;border:solid currentColor;border-width:0 2px 2px 0;transform:rotate(-45deg);transition:transform .15s}
details[open]>summary::before{transform:rotate(45deg) translate(-1px,-1px)}
details[open]>summary{margin-bottom:10px}

/* lines */
.items{display:grid;gap:12px}
.item{display:grid;gap:10px 12px;grid-template-columns:repeat(12,minmax(0,1fr));padding:12px 12px 14px;border-radius:12px;background:var(--fill)}
.item .in{background-color:var(--card)}.item .r{text-align:right}
.head{grid-column:span 12;display:flex;gap:12px;align-items:end}.head .field{flex:1}
.net{min-width:92px;text-align:right;font-variant-numeric:tabular-nums;font-weight:650;line-height:36px}
.net small{display:block;font-weight:500;font-size:12.5px;line-height:1.45;color:var(--muted)}
.rm{border:0;padding:0;background:none;display:grid;place-items:center;width:32px;height:36px;border-radius:8px;color:var(--muted);cursor:pointer}
.rm:hover{background:color-mix(in srgb,var(--red) 12%,transparent);color:var(--red)}.rm svg{width:16px;height:16px}
.adds{display:flex;flex-wrap:wrap;gap:4px 18px;margin-top:10px}
.combo{position:relative}.combo ul{position:absolute;z-index:5;left:0;right:0;top:40px;list-style:none;margin:0;padding:5px;max-height:290px;overflow:auto;border-radius:12px;background:var(--card);box-shadow:0 12px 40px rgba(0,0,0,.22),0 0 0 .5px var(--hair)}
.combo li{padding:8px 10px;border-radius:8px;cursor:pointer;font-size:13px;line-height:1.35}.combo li b{font-variant-numeric:tabular-nums;margin-right:6px}
.combo li[aria-selected=true],.combo li:hover{background:color-mix(in srgb,var(--blue) 14%,transparent)}

/* status */
.sticky{position:sticky;top:16px}
.sum{display:flex;align-items:baseline;justify-content:space-between;gap:12px}
.sum .k{color:var(--muted);font-weight:500}
.sum .amount{font:700 30px/1.1 -apple-system,BlinkMacSystemFont,"SF Pro Display","Inter","Segoe UI Variable Display","Segoe UI",system-ui,sans-serif;letter-spacing:-.03em;font-variant-numeric:tabular-nums}
.issues:empty{display:none!important}.issues{list-style:none;margin:12px 0 0;padding:0;display:grid;gap:2px}
.issues li>*{box-sizing:border-box;display:grid;grid-template-columns:18px minmax(0,1fr);gap:0 8px;width:100%;padding:8px;border:0;border-radius:10px;background:none;text-align:left;font-size:13px;line-height:1.4}
.issues button{cursor:pointer}.issues button:hover{background:var(--fill)}
.issues b{display:block;font-weight:650}
.issues code{font:11px ui-monospace,"SF Mono","Cascadia Code",Menlo,Consolas,monospace;color:var(--muted);letter-spacing:0;overflow-wrap:anywhere}
.mark{width:16px;height:16px;margin-top:1px;border-radius:50%;display:grid;place-items:center;font-size:11px;font-weight:800;color:#fff;background:var(--red)}
.todo .mark{background:none;box-shadow:0 0 0 1.5px var(--faint) inset}.warn .mark{background:var(--orange)}
@media (prefers-color-scheme:dark){.mark{color:#000}}
.ready{display:flex;gap:10px;align-items:flex-start;margin:12px 0 0;padding:11px 12px;border-radius:12px;background:color-mix(in srgb,var(--green) 10%,transparent);color:var(--green);font-size:13px;font-weight:550}
.ready svg{width:18px;height:18px;flex:none}
.note{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;margin:0 0 16px;padding:12px 16px;border-radius:12px;background:color-mix(in srgb,var(--blue) 9%,var(--card));font-size:14px}
.note p{margin:0;flex:1 1 300px}.note.warnbox{background:color-mix(in srgb,var(--orange) 13%,var(--card))}

/* the invoice as paper */
.seg{position:relative;display:grid;grid-template-columns:repeat(4,1fr);padding:2px;border-radius:9px;background:var(--fill2);margin:0 0 12px}
.seg label{position:relative;text-align:center;cursor:pointer}
.seg input{position:absolute;opacity:0;inset:0;margin:0;cursor:pointer}
.seg span{display:block;padding:5px 2px;border-radius:7px;font-size:13px;font-weight:500}
.seg input:checked+span{font-weight:650;background:var(--card);box-shadow:0 2px 6px rgba(0,0,0,.12)}
.seg input:focus-visible+span{outline:3px solid color-mix(in srgb,var(--blue) 55%,transparent)}
.preview{border-radius:12px;background:var(--code);overflow:hidden}.preview:has(.sheet){overflow:visible;background:none}
.preview pre{margin:0;max-height:520px;overflow:auto;padding:14px 16px;font:12px/1.6 ui-monospace,"SF Mono","JetBrains Mono","Cascadia Code",Menlo,Consolas,monospace;letter-spacing:0;white-space:pre}
.preview iframe{display:block;width:100%;height:560px;border:0;background:#fff}
.preview .msg{padding:36px 22px;text-align:center;color:var(--muted);font-size:13px}
.xt{color:var(--xt)}.xa{color:var(--xa)}.xv{color:var(--xv)}.xc{color:var(--xc);font-style:italic}
.out-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:12px}
.sheet{container-type:inline-size;border-radius:10px;background:#fff;box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px rgba(0,0,0,.09);overflow:hidden}
.paper{color-scheme:light;color:#1d1d1f;background:#fff;font-size:clamp(9.5px,2.05cqw,15px);line-height:1.45;padding:7cqw 6.5cqw;min-height:118cqw;display:flex;flex-direction:column;overflow-wrap:break-word}
.paper .m{color:#5f5f66}.paper .gap{color:#737378;font-style:italic;font-weight:400}
.paper header{display:flex;justify-content:space-between;gap:2em;margin-bottom:2.6em}
.paper .from{font-size:1.35em;font-weight:700;letter-spacing:-.02em;line-height:1.2}
.paper .kind{text-align:right;white-space:nowrap}.paper .kind b{display:block;font-size:1.35em;font-weight:700;letter-spacing:-.02em;line-height:1.2}
.paper .meta{display:grid;grid-template-columns:1.2fr 1fr;gap:2em;margin-bottom:2.4em}
.paper .cap{font-size:.86em;color:#5f5f66;margin-bottom:.25em}
.paper dl{display:grid;grid-template-columns:auto 1fr;gap:.2em 1.2em;margin:0;align-content:start}.paper dt{color:#5f5f66}.paper dd{margin:0;text-align:right;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.paper table{width:100%;border-collapse:collapse;font-variant-numeric:tabular-nums}
.paper th{font-weight:500;color:#5f5f66;text-align:left;padding:0 0 .55em;font-size:.9em}
.paper td{padding:.62em 0;border-top:1px solid #e5e5ea;vertical-align:top}.paper th+th,.paper td+td{padding-left:1em}
.paper .r{text-align:right;white-space:nowrap}.paper td .m{font-size:.9em}
.paper .sums{align-self:flex-end;width:min(100%,24em);margin-top:1em;display:grid;grid-template-columns:1fr auto;gap:.35em 1.5em;font-variant-numeric:tabular-nums}
.paper .sums .due{grid-column:1/3;display:flex;justify-content:space-between;align-items:baseline;margin-top:.4em;padding-top:.7em;border-top:2px solid #1d1d1f;font-weight:700;font-size:1.3em;letter-spacing:-.015em}
.paper .pay{margin-top:2.4em;padding:1.1em 1.3em;border-radius:.7em;background:#f5f5f7;display:grid;gap:.15em}
.paper footer{margin-top:auto;padding-top:2.4em;font-size:.88em;color:#5f5f66}
.paper p{margin:1.4em 0 0}
@media (prefers-color-scheme:dark){.sheet{box-shadow:none}.preview .paper,.view .paper{filter:brightness(.93)}}

/* dialogs */
dialog{border:0;padding:0;color:var(--fg);background:var(--card);border-radius:18px;box-shadow:0 30px 90px rgba(0,0,0,.4);max-width:min(860px,calc(100vw - 24px));max-height:calc(100vh - 24px)}
dialog::backdrop{background:rgba(0,0,0,.45)}
#large{width:860px}#large .bar{position:sticky;top:0;z-index:2;display:flex;gap:8px;justify-content:flex-end;padding:12px 14px;background:var(--card);border-bottom:.5px solid var(--hair)}#large .bar h2{flex:1;margin:0;align-self:center;font-size:15px}
#large .sheet{border-radius:0;box-shadow:none}
#confirm{width:420px;padding:22px 24px}#confirm h2{margin:0 0 8px;font-size:18px;letter-spacing:-.015em}#confirm p{margin:0 0 18px;color:var(--muted)}#confirm .out-actions{justify-content:flex-end}

/* detail and check */
.timeline{list-style:none;margin:6px 0 0;padding:0}
.timeline li{position:relative;display:grid;grid-template-columns:28px 1fr auto;gap:12px;padding:0 0 22px}
.timeline li::before{content:"";position:absolute;left:13px;top:18px;bottom:0;width:2px;background:var(--hair)}
.timeline li:last-child{padding-bottom:0}.timeline li:last-child::before{display:none}
.timeline .node{width:28px;height:28px;border-radius:50%;display:grid;place-items:center;color:#fff;font-size:13px;font-weight:700;background:var(--faint)}
.timeline .node.queued{background:var(--orange)}.timeline .node.sent{background:var(--blue)}.timeline .node.delivered{background:var(--green)}.timeline .node.failed{background:var(--red)}
.timeline b{display:block;font-size:15px}.timeline b::first-letter{text-transform:uppercase}
.timeline .d,.timeline time{color:var(--muted);font-size:13px}
.facts{display:grid;grid-template-columns:auto 1fr;gap:8px 18px;margin:0;font-size:14px}
.facts dt{color:var(--muted)}.facts dd{margin:0;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.pulse{animation:pulse 1.4s ease-in-out infinite}@keyframes pulse{50%{opacity:.45}}
.drop{display:grid;place-items:center;gap:10px;text-align:center;padding:64px 32px;border-radius:20px;border:2px dashed var(--fill2);background:var(--card);cursor:pointer;transition:border-color .2s,background .2s}
.drop:hover,.drop.over,.drop:focus-within{border-color:var(--blue);background:color-mix(in srgb,var(--blue) 6%,var(--card))}
.drop svg{width:34px;height:34px;color:var(--blue)}
.drop b{font-size:18px;letter-spacing:-.015em}.drop span{color:var(--muted);max-width:460px}
.drop.small{padding:16px 22px;grid-auto-flow:column;justify-content:start;text-align:left;gap:14px;margin-bottom:16px}.drop.small b{font-size:15px}.drop.small span{display:none}.drop.small svg{width:24px;height:24px}

#toast{position:fixed;left:50%;bottom:28px;transform:translate(-50%,20px);opacity:0;pointer-events:none;z-index:9;width:max-content;max-width:calc(100vw - 32px);
padding:11px 18px;border-radius:22px;color:#fff;background:rgba(29,29,31,.94);font-weight:500;box-shadow:0 10px 30px rgba(0,0,0,.25);transition:opacity .25s,transform .25s}
#toast.on{opacity:1;transform:translate(-50%,0)}
.dock{display:none}

@media (max-width:1240px){.parties{grid-template-columns:1fr}}
@media (max-width:1060px){#c-result>.card{order:-1}.grid{grid-template-columns:minmax(0,1fr)}.sticky{position:static}.parties{grid-template-columns:1fr 1fr}}
@media (max-width:820px){
.app{grid-template-columns:minmax(0,1fr);align-content:start}
.side{position:static;height:auto;flex-direction:row;flex-wrap:wrap;align-items:center;gap:8px;padding:12px 16px;border-right:0;border-bottom:.5px solid var(--hair)}
.brand{margin:0;padding:0;flex:1 1 100%}.nav{display:grid;grid-template-columns:repeat(3,auto);justify-content:start;gap:2px;margin-left:-8px}.nav button{width:auto;padding:0 9px;gap:6px}
.sentbox{display:none}.sentbox.has{display:block;flex-basis:100%}.side h2{margin:4px 0}#sent{max-height:168px}.foot{flex-basis:100%;border-top:0;padding:0;grid-template-columns:1fr auto;align-items:center}
main{padding:18px 14px 110px}.parties{grid-template-columns:1fr}.top .title{flex-basis:100%}.top .btn{flex:1}.top .state{display:none}
.in{height:42px;font-size:16px}textarea.in{height:auto}.net{line-height:42px}.rm{height:42px;width:36px}.combo ul{top:46px}
.card{padding:16px 14px 18px}
.s2,.s3{grid-column:span 6}.s4,.s5,.s6,.s8{grid-column:span 12}.s4.k,.s5.k,.s6.k,.s8.k{grid-column:span 6}.item .s2,.item .s3{grid-column:span 4}.item .s4{grid-column:span 8}
.dock{position:fixed;z-index:8;left:0;right:0;bottom:0;display:flex;align-items:center;gap:12px;padding:10px 16px calc(10px + env(safe-area-inset-bottom));background:var(--side);-webkit-backdrop-filter:saturate(180%) blur(20px);backdrop-filter:saturate(180%) blur(20px);border-top:.5px solid var(--hair)}
.dock b{display:block;font-size:17px;letter-spacing:-.02em;font-variant-numeric:tabular-nums}.dock button.st{border:0;background:none;padding:0;text-align:left;font-size:13px;font-weight:600;color:var(--muted)}.dock .st.ok{color:var(--green)}.dock .st.bad{color:var(--red)}.dock>div{flex:1;min-width:0}
#toast{bottom:84px}}
@media (max-width:360px){label{min-width:0}.in[type=date]{min-width:0;padding:0 6px;font-size:15px}.nav button{padding:0 6px;gap:4px}}
@media (prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
@media print{@page{margin:12mm}body{background:#fff}body>*{display:none!important}body>#large[open]{display:block!important;position:static;margin:0;max-width:none;max-height:none;width:auto;overflow:visible;border-radius:0;box-shadow:none}#large::backdrop{display:none}#large .bar{display:none}#large .sheet{overflow:visible;container-type:normal}.paper{padding:1mm;font-size:10.5pt;filter:none!important;min-height:0}}
</style>
</head>
<body>
<a class="skip" href="#main">Skip to the invoice</a>
<div class="app">
<header class="side">
  <div class="brand"><svg viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="8" fill="#128a4b"/><path d="M9 6.5h10l4.5 4.5v14.5H9z" fill="#fff"/><path d="M19 6.5V11h4.5z" fill="#b9dcc8"/><path d="m12.5 17.6 2.7 2.7 5-5.4" fill="none" stroke="#128a4b" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>Invoice Studio</div>
  <nav class="nav" aria-label="Studio">
    <button id="new" type="button"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M9 3.5v11M3.5 9h11"/></svg>New invoice</button>
    <button id="edit-nav" type="button" aria-current="page"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="M4 2.5h7l3 3v10H4zM6.8 8.2h4.4M6.8 11h4.4"/></svg>Draft</button>
    <button id="check-nav" type="button"><svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 9.5 7.3 13l7.2-8"/></svg>Check a file</button>
  </nav>
  <div class="sentbox" id="sentbox"><h2 id="sent-h">Sent</h2><ul id="sent" aria-labelledby="sent-h"></ul></div>
  <div class="foot" data-server>
    <input class="in" id="key" type="password" hidden placeholder="API key" autocomplete="off" aria-label="API key of this server">
    <a href="/docs">API documentation</a>
  </div>
</header>
<main id="main" tabindex="-1">
  <div class="note warnbox" id="auth" role="alert" hidden><p>This server needs an API key. Paste it into the field next to “API documentation”.</p></div>

  <section id="compose" aria-labelledby="heading">
    <div class="top">
      <div class="title"><p class="eyebrow" id="spec"></p><h1 id="heading" tabindex="-1">New invoice</h1></div>
      <span class="state" id="state">Checking</span>
      <button class="btn plain" id="save" type="button">Download</button>
      <button class="btn primary" id="send" type="button">Send</button>
    </div>
    <div class="note" id="example" hidden><p><b>This is an example.</b> Change anything to see what happens, or start your own.</p><button class="btn primary sm" id="own" type="button">Start my own invoice</button></div>
    <div class="grid">
      <form id="form" autocomplete="off" onsubmit="return false" aria-label="Invoice">
        <section class="card" aria-labelledby="h-basics"><h2 id="h-basics">Invoice</h2><div class="row" id="basics"></div></section>
        <div class="parties">
          <section class="card" id="seller" aria-labelledby="h-seller"></section>
          <section class="card" id="buyer" aria-labelledby="h-buyer"></section>
        </div>
        <section class="card" aria-labelledby="h-lines"><h2 id="h-lines">What you are charging for</h2>
          <div class="items" id="lines"></div>
          <div class="adds"><button class="link" id="addline" type="button">+ Add a line</button><button class="link" id="adddiscount" type="button">+ Discount</button><button class="link" id="addcharge" type="button">+ Extra charge</button></div>
        </section>
        <section class="card" aria-labelledby="h-pay"><h2 id="h-pay">Payment</h2><div class="row" id="payment"></div></section>
        <section class="card" aria-labelledby="h-more"><h2 id="h-more">Delivery, contract and note</h2><div class="row" id="more"></div></section>
      </form>

      <div class="sticky" id="result">
        <section class="card" aria-labelledby="h-status">
          <h2 id="h-status" class="sr">Status</h2>
          <div class="sum"><span class="k" id="due-k">To pay</span><span class="amount" id="amount">–</span></div>
          <div id="verdict"></div>
          <ul class="issues" id="issues" aria-label="What still needs attention"></ul>
        </section>
        <section class="card" aria-labelledby="h-out"><h2 id="h-out" class="sr">Preview</h2>
          <fieldset class="seg" aria-label="Show the invoice as">
            <label><input type="radio" name="fmt" value="paper" checked><span>Invoice</span></label>
            <label><input type="radio" name="fmt" value="ubl"><span>UBL</span></label>
            <label><input type="radio" name="fmt" value="cii"><span>CII</span></label>
            <label><input type="radio" name="fmt" value="fa3"><span>FA(3)</span></label>
            <label><input type="radio" name="fmt" value="facturx"><span>PDF</span></label>
          </fieldset>
          <p class="hint" id="fmt-hint" style="margin:0 0 10px"></p>
          <div class="preview" id="preview"></div>
          <div class="out-actions"><button class="btn plain sm" id="enlarge" type="button">Full size and print</button><button class="btn plain sm" id="copy" type="button">Copy</button><button class="btn plain sm" id="download" type="button">Download</button></div>
        </section>
      </div>
    </div>
  </section>

  <section id="detail" hidden aria-labelledby="d-number">
    <div class="top">
      <div class="title"><p class="eyebrow" id="d-eyebrow">Sent invoice</p><h1 id="d-number" tabindex="-1"></h1></div>
      <button class="btn plain" id="d-back" type="button">Back to the draft</button>
      <button class="btn plain" id="d-ubl" type="button">Download the file</button>
    </div>
    <div class="grid">
      <div><div class="card"><h2>Delivery</h2><ol class="timeline" id="timeline"></ol></div><div class="card"><h2>Details</h2><dl class="facts" id="facts"></dl></div></div>
      <div class="view" id="doc"></div>
    </div>
  </section>

  <section id="check" hidden aria-labelledby="c-title">
    <div class="top">
      <div class="title"><p class="eyebrow" id="c-eyebrow">Received invoices</p><h1 id="c-title" tabindex="-1">Check a file</h1></div>
      <button class="btn plain" id="c-edit" type="button" hidden>Open in the editor</button>
    </div>
    <label class="drop" id="drop">
      <input type="file" id="c-file" class="sr" accept=".xml,.pdf,application/xml,text/xml,application/pdf">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12m0 0-4.5-4.5M12 15l4.5-4.5M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
      <b>Drop an e-invoice here, or choose a file</b>
      <span>XML (UBL or CII) or a Factur-X / ZUGFeRD PDF. You see it as a normal invoice, its rules are checked and its totals added up again.</span>
    </label>
    <div class="grid" id="c-result" hidden>
      <div class="view"><div id="c-doc"></div><div class="card" id="c-pdf" style="margin-top:16px" hidden><h2>The PDF itself</h2><div class="preview"><iframe id="c-frame" title="Received PDF"></iframe></div></div></div>
      <div class="card"><h2 id="c-head">Result</h2><div id="c-verdict"></div><ul class="issues" id="c-issues" aria-labelledby="c-head"></ul><dl class="facts" id="c-facts" style="margin-top:16px"></dl></div>
    </div>
  </section>
</main>
</div>
<div class="dock" id="dock"><div><b id="dock-amount">–</b><button class="st" id="dock-state" type="button"></button></div><button class="btn plain" id="dock-see" type="button">See invoice</button></div>
<dialog id="large" aria-labelledby="large-h"><div class="bar"><h2 id="large-h">Invoice</h2><button class="btn plain sm" id="print" type="button">Print or save as PDF</button><button class="btn plain sm" data-close type="button">Close</button></div><div class="sheet" id="large-sheet"></div></dialog>
<dialog id="confirm" aria-labelledby="confirm-h"><h2 id="confirm-h"></h2><p id="confirm-p"></p><div class="out-actions"><button class="btn plain" data-close type="button">Cancel</button><button class="btn primary" id="confirm-go" type="button">Send</button></div></dialog>
<div id="toast" role="status" aria-live="polite"></div>
<div id="live" class="sr" role="status" aria-live="polite"></div>
<datalist id="rates"></datalist>
<script>
'use strict';
const $ = (s) => document.querySelector(s);
const $$ = (s, root) => [...(root || document).querySelectorAll(s)];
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
const icon = (d) => { const t = document.createElement('template'); t.innerHTML = '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + d + '"/></svg>'; return t.content.firstChild; };
// Storage can be missing or blocked (a sandboxed frame, strict privacy settings): even
// reading window.sessionStorage throws there, so look it up inside the try.
const store = {
  get(k, area = 'localStorage') { try { return window[area].getItem(k); } catch { return null; } },
  set(k, v, area = 'localStorage') { try { window[area].setItem(k, v); } catch {} },
};
const DEMO = document.documentElement.hasAttribute('data-demo');
let sandbox = DEMO; // sending is simulated

// ---- what a person can choose from -----------------------------------------
const FORMATS = [
  ['peppol', 'Peppol', 'For Belgium, the Netherlands, the Nordics, Slovakia and everyone else on the Peppol network.'],
  ['xrechnung', 'XRechnung (Germany)', 'For public authorities in Germany. German businesses accept it too.'],
  ['ro', 'e-Factura (Romania)', 'For the Romanian tax authority, ANAF.'],
  ['hr', 'eRačun (Croatia)', 'For Croatia. This page writes the file; your information intermediary signs and delivers it.'],
  ['ksef', 'KSeF FA(3) (Poland)', 'For Poland. This page writes the file that is handed in to KSeF.'],
  ['en16931', 'Factur-X, ZUGFeRD (EN 16931)', 'For France and Germany: a normal PDF with the invoice inside it as data.'],
];
const VAT = [['S', 'With VAT'], ['Z', 'Zero rate'], ['E', 'Exempt'], ['AE', 'Reverse charge'], ['K', 'Sale to another EU country'], ['G', 'Export outside the EU'], ['O', 'Outside VAT']];
const HR_KINDS = [['HR:E', 'Exempt from VAT'], ['HR:POVNAK', 'Deposit (povratna naknada)'], ['HR:PP', 'Consumption tax (porez na potrošnju)'], ['HR:PPMV', 'Motor vehicle tax (PPMV)'], ['HR:N', 'Other amount passed on']];
const RATES = { AT: [20, 13, 10], BE: [21, 12, 6], CZ: [21, 12], DE: [19, 7], DK: [25], ES: [21, 10, 4], FR: [20, 10, 5.5, 2.1], GB: [20, 5], HR: [25, 13, 5], HU: [27, 18, 5], IE: [23, 13.5, 9], IT: [22, 10, 5, 4], LU: [17, 14, 8, 3], NL: [21, 9], NO: [25, 15, 12], PL: [23, 8, 5], PT: [23, 13, 6], RO: [21, 11], SE: [25, 12, 6], SI: [22, 9.5, 5], SK: [23, 19, 5] };
const CURRENCIES = ['EUR', 'BAM', 'CHF', 'CZK', 'DKK', 'GBP', 'HUF', 'ISK', 'MKD', 'NOK', 'PLN', 'RON', 'RSD', 'SEK', 'TRY', 'UAH', 'USD'].map((c) => [c, c]);
const UNITS = [['C62', 'piece'], ['HUR', 'hour'], ['DAY', 'day'], ['WEE', 'week'], ['MON', 'month'], ['ANN', 'year'], ['LS', 'lump sum'], ['KGM', 'kg'], ['TNE', 'tonne'], ['LTR', 'litre'], ['MTR', 'metre'], ['MTK', 'm²'], ['MTQ', 'm³'], ['KMT', 'km'], ['KWH', 'kWh'], ['SET', 'set'], ['XPK', 'package'], ['H87', 'piece (H87)'], ['EA', 'each']];
const MEANS = [['30', 'Bank transfer'], ['58', 'SEPA transfer'], ['48', 'Card'], ['10', 'Cash'], ['59', 'SEPA direct debit'], ['57', 'Standing agreement'], ['ZZZ', 'Agreed between us']];
const SCHEMES = [['0208', 'Belgium: enterprise number'], ['9925', 'Belgium: VAT number'], ['0106', 'Netherlands: KVK number'], ['0190', 'Netherlands: OIN'], ['9944', 'Netherlands: VAT number'], ['9930', 'Germany: VAT number'], ['0204', 'Germany: Leitweg-ID'], ['9914', 'Austria: VAT number'], ['9934', 'Croatia: OIB'], ['9929', 'Czechia: VAT number'], ['0184', 'Denmark: CVR number'], ['0191', 'Estonia: company code'], ['0216', 'Finland: OVT code'], ['0009', 'France: SIRET'], ['0225', 'France: e-invoicing address'], ['9957', 'France: VAT number'], ['9933', 'Greece: VAT number'], ['9910', 'Hungary: VAT number'], ['0196', 'Iceland: kennitala'], ['9935', 'Ireland: VAT number'], ['0211', 'Italy: partita IVA'], ['9939', 'Latvia: VAT number'], ['9937', 'Lithuania: VAT number'], ['9938', 'Luxembourg: VAT number'], ['0192', 'Norway: organisation number'], ['9945', 'Poland: VAT number'], ['9946', 'Portugal: VAT number'], ['9947', 'Romania: VAT number'], ['0245', 'Slovakia: DIČ'], ['9949', 'Slovenia: VAT number'], ['9920', 'Spain: VAT number'], ['0007', 'Sweden: organisation number'], ['0088', 'GLN'], ['0060', 'DUNS number'], ['EM', 'Email']];
const names = (() => { try { return new Intl.DisplayNames(['en'], { type: 'region' }); } catch { return null; } })();
const countryName = (c) => { try { return (names && names.of(c)) || c; } catch { return c; } };
const COUNTRIES = 'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE AL AD BA CH GB IS LI MC MD ME MK NO RS SM TR UA AU CA IN JP SG US'.split(' ').map((c) => [c, countryName(c)]).sort((a, b) => a[1].localeCompare(b[1]));

// The electronic address that follows from a VAT number, where the country uses one.
const VAT_SCHEMES = { AT: '9914', CZ: '9929', DE: '9930', EL: '9933', ES: '9920', FR: '9957', HU: '9910', IE: '9935', IT: '0211', LT: '9937', LU: '9938', LV: '9939', NL: '9944', PL: '9945', PT: '9946', RO: '9947', SI: '9949' };
function addressFrom(p) {
  const vat = String((p && p.vatId) || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  const cc = vat.slice(0, 2), rest = vat.slice(2);
  if (cc === 'BE' && /^\d{10}$/.test(rest)) return { scheme: '0208', id: rest };
  if (cc === 'HR' && /^\d{11}$/.test(rest)) return { scheme: '9934', id: rest };
  if (cc === 'SK' && /^\d{10}$/.test(rest)) return { scheme: '0245', id: rest };
  if (cc === 'SE' && /^\d{12}$/.test(rest)) return { scheme: '0007', id: rest.slice(0, 10) };
  if (cc === 'DK' && /^\d{8}$/.test(rest)) return { scheme: '0184', id: rest };
  if (cc === 'NO' && /^\d{9}(MVA)?$/.test(rest)) return { scheme: '0192', id: rest.slice(0, 9) };
  return VAT_SCHEMES[cc] && rest.length > 7 ? { scheme: VAT_SCHEMES[cc], id: vat } : null;
}

// ---- drafts ------------------------------------------------------------------
const copy = (o) => JSON.parse(JSON.stringify(o));
const iso = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const now = () => new Date().toTimeString().slice(0, 8);
const dates = () => ({ issueDate: iso(new Date()), dueDate: iso(new Date(Date.now() + 30 * 864e5)) });
const S = (rate) => ({ category: 'S', rate });
const EXAMPLES = {
  peppol: () => ({
    profile: 'peppol', number: 'INV-' + new Date().getFullYear() + '-0042', ...dates(), currency: 'EUR', buyerReference: 'PO-77881',
    seller: { name: 'Atelier Lumière BV', vatId: 'BE0123456749', endpoint: { scheme: '0208', id: '0123456749' }, address: { street: 'Rue de la Loi 16', city: 'Brussel', postalCode: '1000', country: 'BE' } },
    buyer: { name: 'Brouwerij De Kroon NV', vatId: 'BE0765432146', endpoint: { scheme: '0208', id: '0765432146' }, address: { street: 'Grote Markt 1', city: 'Gent', postalCode: '9000', country: 'BE' } },
    payment: { iban: 'BE68 5390 0754 7034', terms: 'Within 30 days' },
    lines: [{ name: 'Brand identity workshop', quantity: 2, unitCode: 'DAY', unitPrice: 950, vat: S(21) }, { name: 'Design books', quantity: 4, unitCode: 'C62', unitPrice: 39.99, vat: S(6) }],
  }),
  xrechnung: () => ({
    profile: 'xrechnung', number: 'RE-' + new Date().getFullYear() + '-1001', ...dates(), currency: 'EUR', buyerReference: '04011000-12345-34', delivery: { date: iso(new Date()) },
    seller: { name: 'Klimatechnik Nord GmbH', vatId: 'DE811569869', endpoint: { scheme: '9930', id: 'DE811569869' }, address: { street: 'Hafenstraße 12', city: 'Bremen', postalCode: '28195', country: 'DE' }, contact: { name: 'Jana Petersen', phone: '+49 421 555010', email: 'rechnung@klimanord.example' } },
    buyer: { name: 'Bezirksamt Altona', endpoint: { scheme: 'EM', id: 'erechnung@altona.example' }, address: { street: 'Platz der Republik 1', city: 'Hamburg', postalCode: '22765', country: 'DE' } },
    payment: { meansCode: '58', iban: 'DE02120300000000202051', terms: 'Zahlbar innerhalb von 30 Tagen' },
    lines: [{ name: 'Wartung Lüftungsanlage', quantity: 6, unitCode: 'HUR', unitPrice: 85, vat: S(19) }, { name: 'Filtersatz', quantity: 4, unitCode: 'C62', unitPrice: 37.4, vat: S(19) }],
  }),
  ro: () => ({
    profile: 'ro', number: 'FCJ-' + new Date().getFullYear() + '-0153', ...dates(), currency: 'RON', delivery: { date: iso(new Date()) },
    seller: { name: 'Atelier Transilvania SRL', vatId: 'RO18547290', companyId: 'J12/1234/2010', address: { street: 'Strada Memorandumului 28', city: 'Cluj-Napoca', postalCode: '400114', subdivision: 'RO-CJ', country: 'RO' } },
    buyer: { name: 'Carpați Distribuție SA', vatId: 'RO14399840', address: { street: 'Bulevardul Magheru 12', city: 'SECTOR1', postalCode: '010322', subdivision: 'RO-B', country: 'RO' } },
    payment: { iban: 'RO49AAAA1B31007593840000', terms: 'Plata în 30 de zile' },
    lines: [{ name: 'Mobilier birou (set)', quantity: 3, unitCode: 'C62', unitPrice: 2450, vat: S(21) }, { name: 'Carte tehnică', quantity: 5, unitCode: 'C62', unitPrice: 89.9, vat: S(11) }],
  }),
  hr: () => ({
    profile: 'hr', number: '14-P1-1', ...dates(), issueTime: now(), currency: 'EUR', delivery: { date: iso(new Date()) },
    seller: { name: 'Studio Kvarner d.o.o.', vatId: 'HR48201937567', endpoint: { scheme: '9934', id: '48201937567' }, address: { street: 'Korzo 12', city: 'Rijeka', postalCode: '51000', country: 'HR' }, operator: { name: 'Iva Marić', id: '73055182642' } },
    buyer: { name: 'Konoba Učka d.o.o.', vatId: 'HR50933177428', endpoint: { scheme: '9934', id: '50933177428' }, address: { street: 'Obala 3', city: 'Opatija', postalCode: '51410', country: 'HR' } },
    payment: { iban: 'HR1210010051863000160', reference: 'HR00 2027-14' },
    lines: [{ name: 'Izrada jelovnika i plakata', quantity: 12, unitCode: 'HUR', unitPrice: 45, vat: S(25), classifications: [{ scheme: 'CG', code: '74.12.11' }] }, { name: 'Kava u zrnu', quantity: 6, unitCode: 'KGM', unitPrice: 14.9, vat: S(13), classifications: [{ scheme: 'CG', code: '10.83.11' }] }],
  }),
  ksef: () => ({
    profile: 'ksef', number: 'FV/' + new Date().getFullYear() + '/0042', ...dates(), currency: 'PLN', orderReference: 'ZAM-778', delivery: { date: iso(new Date()) },
    seller: { name: 'Pracownia Wisła sp. z o.o.', vatId: 'PL5260250274', address: { street: 'ul. Marszałkowska 10', city: 'Warszawa', postalCode: '00-590', country: 'PL' } },
    buyer: { name: 'Hurtownia Bałtyk S.A.', vatId: 'PL9521234567', address: { street: 'ul. Długa 5', city: 'Gdańsk', postalCode: '80-827', country: 'PL' } },
    payment: { iban: 'PL61109010140000071219812874', terms: '14 dni' },
    lines: [{ name: 'Projekt graficzny', quantity: 12, unitCode: 'HUR', unitPrice: 180, vat: S(23) }, { name: 'Katalog drukowany', quantity: 200, unitCode: 'C62', unitPrice: 4.35, vat: S(8) }],
  }),
  en16931: () => ({
    profile: 'en16931', number: 'FX-' + new Date().getFullYear() + '-0001', ...dates(), currency: 'EUR', orderReference: 'PO-4711', delivery: { date: iso(new Date()) },
    seller: { name: 'Atelier du Quai SARL', vatId: 'FR83404833048', companyId: '404833048', address: { street: '8 quai Saint-Antoine', city: 'Lyon', postalCode: '69002', country: 'FR' } },
    buyer: { name: 'Librairie Bellecour SAS', vatId: 'FR40303265045', address: { street: '29 place Bellecour', city: 'Lyon', postalCode: '69002', country: 'FR' } },
    payment: { meansCode: '58', iban: 'FR1420041010050500013M02606', terms: '30 jours' },
    lines: [{ name: 'Mise en page du catalogue', quantity: 3, unitCode: 'DAY', unitPrice: 480, vat: S(20) }],
  }),
};
const isExample = () => !!inv.seller && Object.values(EXAMPLES).some((e) => { const x = e(); return x.seller.name === inv.seller.name && x.buyer.name === (inv.buyer || {}).name; });
const home = () => { try { const r = new Intl.Locale(navigator.language).maximize().region; return COUNTRIES.some((c) => c[0] === r) ? r : 'BE'; } catch { return 'BE'; } };
const rateOf = (cc) => (RATES[cc] || [''])[0];
const blankLine = () => ({ name: '', quantity: 1, unitCode: 'C62', unitPrice: '', vat: last('vat') || S(rateOf(sellerCountry())) });
const last = (k) => { const l = inv && inv.lines && inv.lines[inv.lines.length - 1]; return l && l[k] ? copy(l[k]) : null; };
const sellerCountry = () => (inv && inv.seller && inv.seller.address && inv.seller.address.country) || home();
const nextNumber = (n) => (/\d/.test(n) ? n.replace(/(\d+)(?!.*\d)/, (d) => String(Number(d) + 1).padStart(d.length, '0')) : n);
/** An empty invoice. Your own details, format and payment account carry over from the last one. */
function fresh() {
  const mine = inv && !isExample() ? inv : null;
  const cc = mine ? sellerCountry() : home();
  const profile = mine ? mine.profile : { HR: 'hr', RO: 'ro', PL: 'ksef', FR: 'en16931' }[cc] || 'peppol';
  // Croatia numbers per premises and till (12-P1-1): the running number comes first there.
  const number = !mine ? '' : profile === 'hr' ? String(mine.number || '').replace(/^\d+/, (d) => String(Number(d) + 1)) : nextNumber(String(mine.number || ''));
  return {
    profile, number, ...dates(), ...(profile === 'hr' ? { issueTime: now() } : {}), currency: mine ? mine.currency : { RO: 'RON', PL: 'PLN', CZ: 'CZK', HU: 'HUF', SE: 'SEK', DK: 'DKK', NO: 'NOK', CH: 'CHF', GB: 'GBP' }[cc] || 'EUR',
    seller: mine ? copy(mine.seller) : { name: '', address: { country: cc } }, buyer: { name: '', address: { country: cc } },
    payment: mine && mine.payment ? { iban: mine.payment.iban, bic: mine.payment.bic, terms: mine.payment.terms, meansCode: mine.payment.meansCode } : {},
    lines: [{ name: '', quantity: 1, unitCode: 'C62', unitPrice: '', vat: S(rateOf(cc)) }],
  };
}
let inv = null;
try { inv = JSON.parse(store.get('studio.draft')); } catch {}
if (!inv || !Array.isArray(inv.lines)) inv = EXAMPLES.peppol();

const parsePath = (p) => p.replace(/\[(\d+)\]/g, '.$1').split('.');
const getPath = (o, p) => parsePath(p).reduce((a, k) => (a == null ? undefined : a[k]), o);
const setPath = (o, p, v) => {
  const ks = parsePath(p);
  const trail = [];
  let a = o;
  for (let i = 0; i < ks.length - 1; i++) {
    if (a[ks[i]] == null) a[ks[i]] = /^\d+$/.test(ks[i + 1]) ? [] : {};
    trail.push([a, ks[i]]);
    a = a[ks[i]];
  }
  if (v === '' || v == null) delete a[ks[ks.length - 1]]; else a[ks[ks.length - 1]] = v;
  // Emptying the last field of a group (a contact, a delivery address) removes the group.
  for (const [parent, key] of trail.reverse()) if (!/^(\d+|seller|buyer|lines|vat|address)$/.test(key) && parent[key] && typeof parent[key] === 'object' && !Object.keys(parent[key]).length) delete parent[key];
};
/** "1.234,50", "1 234.50" and "1234,5" are all numbers. Anything else stays as typed, so the check can point at it. */
const toNumber = (text) => {
  let s = text.replace(/[\s'’]/g, '');
  const comma = s.lastIndexOf(','), dot = s.lastIndexOf('.');
  if (comma >= 0 && dot >= 0) s = comma > dot ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  else if (comma >= 0) s = s.replace(',', '.');
  return s !== '' && Number.isFinite(Number(s)) ? Number(s) : text;
};

// ---- form --------------------------------------------------------------------
const rules = []; // { el, when }: fields that only some invoices need
const idOf = (path) => 'f-' + path.replace(/\W+/g, '-');
/** One labelled field. o.when decides whether it is shown; a filled-in field always is. */
function field(label, path, o = {}) {
  const id = idOf(path);
  const common = { id, 'data-path': path, 'data-name': (o.group ? o.group + ': ' : '') + label, 'aria-describedby': id + '-e' + (o.hint ? ' ' + id + '-h' : '') };
  const input = o.select
    ? h('select', { class: 'in', ...common }, o.select.map(([v, t]) => h('option', { value: v, text: t })))
    : o.area
      ? h('textarea', { class: 'in', rows: '2', ...common })
      : h('input', { class: 'in' + (o.num ? ' num' : ''), 'data-num': o.num ? '1' : null, type: o.type || 'text', step: o.step, inputmode: o.num ? 'decimal' : null, list: o.list, placeholder: o.placeholder, spellcheck: 'false', autocapitalize: o.caps, ...common });
  const el = h('div', { class: 'field ' + (o.size || 's6') + (o.keep ? ' k' : '') }, h('label', { for: id, text: label }), input, o.extra,
    h('span', { class: 'err', id: id + '-e' }), o.hint && h('span', { class: 'hint', id: id + '-h', text: o.hint }));
  if (o.when) rules.push({ el, when: o.when, path });
  return el;
}
const is = (...profiles) => () => profiles.includes(inv.profile || 'peppol');
const inCountry = (role, ...cc) => () => cc.includes(((inv[role] || {}).address || {}).country);
const either = (...fns) => () => fns.some((f) => f());
const credit = () => inv.type === 'credit-note';

$('#basics').append(
  field('Format', 'profile', { select: FORMATS.map((f) => [f[0], f[1]]), size: 's8', hint: ' ' }),
  field('Kind', 'type', { select: [['invoice', 'Invoice'], ['credit-note', 'Credit note']], size: 's4', keep: true }),
  field('Number', 'number', { size: 's4', keep: true, placeholder: '2027-001' }),
  field('Date', 'issueDate', { type: 'date', size: 's4', keep: true }),
  field('Pay by', 'dueDate', { type: 'date', size: 's4', keep: true }),
  field('Time of issue', 'issueTime', { type: 'time', step: '1', size: 's4', keep: true, when: is('hr') }),
  field('Number of the invoice being credited', 'precedingInvoice.number', { size: 's6', when: credit }),
  field('Date of that invoice', 'precedingInvoice.issueDate', { type: 'date', size: 's6', when: credit }),
  field("Customer's reference", 'buyerReference', { size: 's4', keep: true }),
  field('Order number', 'orderReference', { size: 's4', keep: true }),
  field('Currency', 'currency', { select: CURRENCIES, size: 's4', keep: true }),
);
function party(role, title, who) {
  const g = { group: who };
  const seller = role === 'seller';
  const f = (label, key, o) => field(label, role + '.' + key, Object.assign({}, g, o));
  return [
    h('h2', { id: 'h-' + role, text: title }),
    h('div', { class: 'row' },
      f('Business name', 'name', { size: 's12' }),
      f('Country', 'address.country', { select: COUNTRIES, size: 's6', keep: true }),
      f('VAT number', 'vatId', { size: 's6', keep: true, caps: 'characters' }),
      f('Street and number', 'address.street', { size: 's12' }),
      f('Postcode', 'address.postalCode', { size: 's4', keep: true }),
      f('City', 'address.city', { size: 's8', keep: true}),
      f('County code', 'address.subdivision', { size: 's6', placeholder: 'RO-CJ', when: inCountry(role, 'RO') }),
      seller && f('Issued by (person)', 'operator.name', { size: 's6', when: is('hr') }),
      seller && f('OIB of this person', 'operator.id', { size: 's6', when: is('hr') }),
    ),
    h('details', { id: role + '-ep' }, h('summary', {}, h('span', { id: role + '-ep-now' })),
      h('div', { class: 'row' },
        f('Kind of electronic address', 'endpoint.scheme', { select: SCHEMES, size: 's12' }),
        f('Electronic address', 'endpoint.id', { size: 's12', hint: seller ? 'Where your customer sends answers. It follows from your VAT number in most countries.' : 'Where the invoice is delivered. It follows from the VAT number in most countries; otherwise ask your customer.' }))),
    h('details', {}, h('summary', { text: seller ? 'Company number and contact' : 'Company number' }),
      h('div', { class: 'row' },
        f('Company registration number', 'companyId', { size: 's6' }),
        f(seller ? 'Your supplier number or GLN' : 'Customer number or GLN', 'partyId', { size: 's6', when: () => false }),
        seller && f('Tax number, if you have no VAT number', 'taxId', { size: 's6' }),
        seller && f('Contact person', 'contact.name', { size: 's12' }),
        seller && f('Telephone', 'contact.phone', { size: 's6', type: 'tel' }),
        seller && f('Email', 'contact.email', { size: 's6', type: 'email' }))),
  ].filter(Boolean);
}
$('#seller').append(...party('seller', 'From you', 'You'));
$('#buyer').append(...party('buyer', 'To your customer', 'Customer'));
$('#payment').append(
  field('Paid by', 'payment.meansCode', { select: MEANS, size: 's4' }),
  field('IBAN', 'payment.iban', { size: 's8', caps: 'characters' }),
  field('Payment terms', 'payment.terms', { size: 's6', placeholder: 'Within 30 days' }),
  field('Payment reference', 'payment.reference', { size: 's6' }),
  field('Already paid', 'prepaidAmount', { num: true, size: 's4', keep: true }),
  field('BIC', 'payment.bic', { size: 's4', keep: true, caps: 'characters' }),
);
const cash = h('label', { class: 'checkbox s12' }, h('input', { type: 'checkbox', id: 'cash' }), 'VAT is due when the invoice is paid (cash accounting)');
rules.push({ el: cash, when: () => inv.profile === 'hr' || sellerCountry() === 'PL', path: 'cashAccounting' });
$('#payment').append(cash);
$('#more').append(
  field('Delivered on', 'delivery.date', { type: 'date', size: 's4', keep: true }),
  field('Delivered to', 'delivery.address.country', { select: [['', 'Same as the customer'], ...COUNTRIES], size: 's4', keep: true }),
  field('Contract number', 'contractReference', { size: 's4' }),
  field('Period from', 'period.start', { type: 'date', size: 's6', keep: true }),
  field('Period to', 'period.end', { type: 'date', size: 's6', keep: true }),
  field('Note on the invoice', 'note', { area: true, size: 's12' }),
);

const noVat = (c) => ['E', 'O', 'Z', 'AE', 'K', 'G'].includes(c);
function vatFields(base, who, wide) {
  const vat = getPath(inv, base) || {};
  return [
    field('VAT', base + '.category', { select: VAT, size: wide ? 's4' : 's4', group: who }),
    vat.category === 'S' && field('Rate %', base + '.rate', { num: true, size: 's2', group: who, list: 'rates' }),
    vat.category === 'E' && inv.profile === 'hr' && field('Kind of amount', base + '.label', { select: HR_KINDS, size: 's6', group: who }),
    ['E', 'O'].includes(vat.category) && field('Why there is no VAT', base + '.exemptionReason', { size: 's6', group: who, placeholder: 'The article of the law, or a short reason' }),
  ];
}
function renderLines() {
  const active = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.path : null;
  const remove = (list, i, what) => h('button', { class: 'rm', type: 'button', 'aria-label': 'Remove ' + what, onclick: () => {
    inv[list].splice(i, 1);
    if (list !== 'lines' && !inv[list].length) delete inv[list];
    renderLines(); changed();
    ($('#lines .in') || $('#addline')).focus();
  } }, icon('M4.5 4.5l9 9M13.5 4.5l-9 9'));
  $('#lines').replaceChildren(
    ...inv.lines.map((l, i) => {
      const p = 'lines[' + i + ']', who = 'Line ' + (i + 1);
      return h('div', { class: 'item', role: 'group', 'aria-label': who },
        h('div', { class: 'head' }, field('Description', p + '.name', { group: who }), h('div', { class: 'net' }, h('small', { text: 'Amount' }), h('span', { 'data-net': i })), inv.lines.length > 1 && remove('lines', i, who.toLowerCase())),
        field('Quantity', p + '.quantity', { num: true, size: 's2', group: who }),
        field('Unit', p + '.unitCode', { select: UNITS, size: 's2', group: who }),
        field('Price', p + '.unitPrice', { num: true, size: 's2', group: who }),
        ...vatFields(p + '.vat', who),
        inv.profile === 'hr' && kpdField(i, who),
        l.allowances || l.charges ? h('span', { class: 'hint s12', text: 'Has its own discount or charge, included in the amount.' }) : null);
    }),
    ...['allowances', 'charges'].flatMap((list) => (inv[list] || []).map((_, i) => {
      const p = list + '[' + i + ']', who = (list === 'charges' ? 'Extra charge ' : 'Discount ') + (i + 1);
      return h('div', { class: 'item', role: 'group', 'aria-label': who },
        h('div', { class: 'head' }, field(list === 'charges' ? 'Extra charge for' : 'Discount for', p + '.reason', { group: who }), remove(list, i, who.toLowerCase())),
        field('Amount', p + '.amount', { num: true, size: 's3', group: who }), ...vatFields(p + '.vat', who));
    })),
  );
  fill($('#lines'));
  $('#rates').replaceChildren(...(RATES[sellerCountry()] || []).map((r) => h('option', { value: r })));
  nets();
  markIssues();
  if (active) { const el = fieldAt(active); if (el && document.activeElement !== el) el.focus(); }
}
const fieldAt = (path) => $$('#form [data-path]').find((e) => e.dataset.path === path);

// Croatia: a product code from the KPD 2025 classification for every line, found by words or number.
function kpdField(i, who) {
  const path = 'lines[' + i + '].classifications[0].code';
  const list = h('ul', { role: 'listbox', id: 'kpd-' + i, 'aria-label': 'KPD codes', hidden: true });
  const el = field('Product code (KPD 2025)', path, { size: 's12', group: who, placeholder: 'Search in Croatian, or type a code: 62.20.20', hint: ' ' });
  const input = el.querySelector('input');
  input.setAttribute('role', 'combobox');
  input.setAttribute('aria-controls', list.id);
  input.setAttribute('aria-expanded', 'false');
  input.setAttribute('aria-autocomplete', 'list');
  input.dataset.search = '1';
  const box = h('div', { class: 'combo' });
  input.replaceWith(box);
  box.append(input, list);
  let at = -1, timer = 0;
  const close = () => { list.hidden = true; at = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const pick = (code) => { inv.lines[i].classifications = [{ scheme: 'CG', code }]; input.value = code; close(); changed(); };
  const mark = (n) => {
    const all = [...list.children];
    if (!all.length || !all[0].dataset.code) return;
    at = (n + all.length) % all.length;
    all.forEach((o, k) => o.setAttribute('aria-selected', k === at ? 'true' : 'false'));
    all[at].scrollIntoView({ block: 'nearest' });
    input.setAttribute('aria-activedescendant', all[at].id);
  };
  input.addEventListener('input', () => {
    clearTimeout(timer);
    const q = input.value.trim();
    if (q.length < 2) return close();
    timer = setTimeout(async () => {
      const found = await kpd(q, 12);
      if (input.value.trim() !== q || document.activeElement !== input) return;
      list.replaceChildren(...(found.length ? found.map((k, n) => h('li', { role: 'option', id: list.id + '-' + n, 'aria-selected': 'false', 'data-code': k.code, onmousedown: (e) => { e.preventDefault(); pick(k.code); } }, h('b', { text: k.code }), k.name)) : [h('li', { role: 'option', 'aria-disabled': 'true', text: 'Nothing found. Try one Croatian word, such as "usluge" or "softver".' })]));
      list.hidden = false;
      input.setAttribute('aria-expanded', 'true');
      at = -1;
    }, 160);
  });
  input.addEventListener('keydown', (e) => {
    if (list.hidden) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(at + (e.key === 'ArrowDown' ? 1 : at < 0 ? 0 : -1)); }
    else if (e.key === 'Enter' && at >= 0) { e.preventDefault(); pick(list.children[at].dataset.code); }
    else if (e.key === 'Escape') { e.preventDefault(); close(); }
  });
  input.addEventListener('blur', () => { close(); nameKpd(); });
  return el;
}
const kpd = async (q, limit) => { try { const r = await api('/v1/codes/kpd?limit=' + limit + '&date=' + (inv.issueDate || '') + '&q=' + encodeURIComponent(q)); return r.ok ? (await r.json()).items : []; } catch { return []; } };
async function nameKpd() {
  if (inv.profile !== 'hr') return;
  const lines = inv.lines;
  for (let i = 0; i < lines.length; i++) {
    const code = getPath(lines[i], 'classifications.0.code');
    const hint = document.getElementById(idOf('lines[' + i + '].classifications[0].code') + '-h');
    const name = code && /^\d\d\.\d\d\.\d\d$/.test(code) ? await kpd(code, 1) : [];
    if (hint && lines === inv.lines) hint.textContent = name[0] && name[0].code === code ? name[0].name : 'The Croatian classification of products and services';
  }
}

function fill(root) {
  for (const el of $$('[data-path]', root)) {
    const v = getPath(inv, el.dataset.path);
    const text = v == null ? '' : String(v);
    if (el.tagName === 'SELECT') {
      if (text && ![...el.options].some((o) => o.value === text)) el.append(h('option', { value: text, text: /address\.country$/.test(el.dataset.path) ? countryName(text) : text }));
      el.value = text || (el.options[0] && el.options[0].value);
    } else el.value = text;
  }
  $('#cash').checked = !!inv.cashAccounting;
}
/** The files each format can be had as. The first one is what Download gives. */
const filesOf = (profile) => ({ hr: ['ubl'], ksef: ['fa3'], en16931: ['facturx', 'cii', 'ubl'] })[profile] || ['ubl', 'cii', 'facturx'];
/** What the engine is sent. KSeF is a way to write an invoice down, not a profile of the European standard. */
const wire = () => (inv.profile === 'ksef' ? { ...inv, profile: 'en16931' } : inv);
/** Shows the fields this kind of invoice needs, and those that hold a value or a problem. */
function adapt() {
  for (const r of rules) {
    if (!r.el.isConnected) continue;
    const bad = issues.some((x) => x.path === r.path);
    r.el.hidden = !(r.when() || bad || (r.path !== 'cashAccounting' && getPath(inv, r.path) != null && !/scheme$/.test(r.path)));
  }
  const profile = inv.profile || 'peppol';
  for (const role of ['seller', 'buyer']) {
    const ep = (inv[role] || {}).endpoint;
    $('#' + role + '-ep').hidden = !ep && !['peppol', 'xrechnung', 'hr'].includes(profile);
    $('#' + role + '-ep-now').textContent = 'Electronic address: ' + (ep && ep.id ? ep.id : 'not set');
  }
  $('#' + idOf('profile') + '-h').textContent = FORMATS.find((f) => f[0] === profile)[2];
  $('label[for=' + idOf('buyerReference') + ']').textContent = profile === 'xrechnung' ? 'Leitweg-ID or reference' : "Customer's reference";
  $('#due-k').textContent = credit() ? 'To refund' : 'To pay';
  $('#example').hidden = !isExample();
  for (const r of $$('input[name=fmt]')) if (r.value !== 'paper') r.closest('label').hidden = !filesOf(profile).includes(r.value);
  if ($('input[name=fmt]:checked').closest('label').hidden) $('input[name=fmt][value=paper]').checked = true;
  $('.seg').style.gridTemplateColumns = 'repeat(' + $$('.seg label').filter((l) => !l.hidden).length + ',1fr)';
  $('#send').hidden = profile === 'hr' || (DEMO && profile === 'ksef');
  $('#save').className = 'btn ' + ($('#send').hidden ? 'primary' : 'plain');
}
const touched = new Set();
$('#form').addEventListener('focusout', (e) => { const p = e.target.dataset && e.target.dataset.path; if (p) { if (/\.(vatId|bic)$/.test(p)) e.target.value = getPath(inv, p) || ''; touched.add(p); markIssues(); } });
$('#form').addEventListener('input', (e) => {
  if (e.target.id === 'cash') { if (e.target.checked) inv.cashAccounting = true; else delete inv.cashAccounting; return changed(); }
  const el = e.target.closest('[data-path]');
  if (!el) return;
  const path = el.dataset.path;
  let v = el.value.trim();
  if (el.dataset.num) v = v === '' ? '' : toNumber(v);
  // "BE 0123.456.749" is how people write a VAT number; the file wants BE0123456749.
  if (/\.(vatId|bic)$/.test(path)) v = v.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (el.dataset.search) { inv.lines[Number(/\d+/.exec(path)[0])].classifications = v ? [{ scheme: 'CG', code: v }] : undefined; return changed(); }
  const role = /^(seller|buyer)\./.test(path) ? path.split('.')[0] : null;
  const before = role && addressFrom(inv[role]);
  if (path === 'profile' && isExample()) { inv = EXAMPLES[v](); return restart(); }
  setPath(inv, path, v);
  if (path === 'type' && v === 'invoice') delete inv.type;
  if (role && /\.vatId$/.test(path)) {
    const p = inv[role], ep = p.endpoint, next = addressFrom(p);
    // The VAT number says which country it is, as long as no address was typed.
    const cc = v.slice(0, 2).toUpperCase().replace('EL', 'GR');
    p.address = p.address || {};
    if (v.length > 7 && !p.address.street && !p.address.city && cc !== p.address.country && COUNTRIES.some((c) => c[0] === cc)) {
      p.address.country = cc;
      if (role === 'seller') for (const l of inv.lines) if (!l.name && l.vat && l.vat.category === 'S') l.vat.rate = rateOf(cc);
      fill($('#' + role)); renderLines();
    }
    if (next && (!ep || !ep.id || (before && ep.scheme === before.scheme && ep.id === before.id))) { p.endpoint = next; fill($('#' + role)); }
  }
  if (role && /endpoint\.id$/.test(path) && v && !inv[role].endpoint.scheme) inv[role].endpoint.scheme = $('#' + idOf(role + '.endpoint.scheme')).value;
  if (role && /endpoint\.scheme$/.test(path) && !inv[role].endpoint.id) delete inv[role].endpoint;
  if (path === 'profile') {
    if (v === 'hr' && !inv.issueTime) inv.issueTime = now();
    if (v !== 'hr') delete inv.issueTime;
    renderLines(); fill();
  }
  if (path === 'seller.address.country') {
    // A new invoice follows the VAT rate of the country it is written in.
    for (const l of inv.lines) if (!l.name && l.vat && l.vat.category === 'S') l.vat.rate = rateOf(v);
    renderLines();
  }
  if (/\.vat\.category$/.test(path)) {
    const at = path.replace(/\.category$/, '');
    setPath(inv, at, v === 'S' ? S(rateOf(sellerCountry())) : { category: v });
    renderLines();
  }
  if (/\.vat\.label$/.test(path)) { const vat = getPath(inv, path.replace(/\.label$/, '')); if (v === 'HR:E') delete vat.label; delete vat.exemptionReason; renderLines(); }
  changed();
});
const addTo = (list, item) => { (inv[list] = inv[list] || []).push(item); renderLines(); changed(); const all = $$('#lines .item'); const want = list + '[' + (inv[list].length - 1) + ']'; const el = $$('[data-path]', $('#lines')).find((x) => x.dataset.path.startsWith(want)); (el || all[0]).focus(); };
$('#addline').addEventListener('click', () => addTo('lines', blankLine()));
$('#adddiscount').addEventListener('click', () => addTo('allowances', { amount: '', reason: 'Discount', vat: copy(last('vat') || S(21)) }));
$('#addcharge').addEventListener('click', () => addTo('charges', { amount: '', reason: '', vat: copy(last('vat') || S(21)) }));
function restart() { touched.clear(); issues = []; renderLines(); fill(); changed(); }
const startFresh = () => { inv = fresh(); restart(); showCompose(); const first = (inv.seller.name ? $('#' + idOf('buyer.name')) : $('#' + idOf('seller.name'))); first.focus({ preventScroll: true }); first.scrollIntoView({ block: 'center' }); toast(inv.seller.name ? 'New invoice. Your details are filled in.' : 'Start with your own business. It is remembered for next time.'); };
$('#new').addEventListener('click', startFresh);
$('#own').addEventListener('click', startFresh);

// ---- API ---------------------------------------------------------------------
const keyBox = $('#key');
keyBox.value = store.get('studio.key', 'sessionStorage') || '';
keyBox.hidden = !keyBox.value; // shown once the server asks for a key
keyBox.addEventListener('change', () => { store.set('studio.key', keyBox.value, 'sessionStorage'); $('#auth').hidden = true; changed(); loadSent(); });
async function api(path, opts = {}) {
  const headers = Object.assign({}, opts.headers);
  if (keyBox.value) headers.authorization = 'Bearer ' + keyBox.value;
  if (opts.json !== undefined) { headers['content-type'] = 'application/json'; opts.body = JSON.stringify(opts.json); }
  const res = await fetch(path, { method: opts.method || (opts.body ? 'POST' : 'GET'), headers, body: opts.body });
  if (res.status === 401) $('#auth').hidden = keyBox.hidden = false;
  return res;
}
if (!DEMO) fetch('/health').then((r) => r.json()).then((r) => { sandbox = r.transport === 'sandbox'; sendLabel(); }).catch(() => {});
function sendLabel() { $('#send').textContent = sandbox && !['ro', 'ksef'].includes(inv.profile) ? 'Try sending' : 'Send'; }

// ---- checking as you type ------------------------------------------------------
let issues = [];
let totals = null;
let timer = 0;
let seq = 0;
let lastValid = false;
const moneyIn = (cur) => (v) => {
  if (v == null || v === '') return '–';
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency: cur || 'EUR' }).format(Number(v)); } catch { return v + ' ' + (cur || ''); }
};
const money = (v) => moneyIn(inv.currency)(v);
const lineNet = (l) => Math.round((Number(l.quantity) || 0) * (Number(l.unitPrice) || 0) * 100) / 100 / (Number(l.priceBaseQuantity) || 1);
function nets() { inv.lines.forEach((l, i) => { const c = $('[data-net="' + i + '"]'); if (c) c.textContent = money(totals && totals.lines[i] ? totals.lines[i].net : lineNet(l)); }); }
function changed() {
  store.set('studio.draft', JSON.stringify(inv));
  const kind = credit() ? 'credit note' : 'invoice';
  $('#heading').textContent = inv.number ? (credit() ? 'Credit note ' : 'Invoice ') + inv.number : 'New ' + kind;
  $('#spec').textContent = FORMATS.find((f) => f[0] === (inv.profile || 'peppol'))[1] + ' · saved in this browser';
  totals = null;
  nets();
  adapt();
  sendLabel();
  clearTimeout(timer);
  timer = setTimeout(validate, 200);
}
const plural = (n, one, many) => n + ' ' + (n === 1 ? one : many);
function setState(text, cls) {
  const s = $('#state'); s.textContent = text; s.className = 'state' + (cls ? ' ' + cls : '');
  const d = $('#dock-state'); d.textContent = text; d.className = 'st' + (cls ? ' ' + cls : '');
}
let spoken = '';
const say = (text) => { if (text !== spoken) { spoken = text; $('#live').textContent = text; } };
async function validate() {
  const mine = ++seq;
  const now = inv;
  let r;
  try {
    const res = await api('/v1/invoices/validate' + (inv.profile === 'ksef' ? '?format=ksef' : ''), { json: wire() });
    r = await res.json();
    if (!res.ok) throw new Error(res.status === 401 ? 'The server needs an API key.' : r.error || res.statusText);
  } catch (e) {
    if (mine !== seq) return;
    setState('Not checked', 'bad');
    $('#verdict').replaceChildren(h('p', { class: 'hint', text: 'The invoice could not be checked. ' + (e instanceof TypeError ? 'The server did not answer.' : e.message) + ' Your draft is safe in this browser.' }), h('button', { class: 'btn plain sm', type: 'button', onclick: validate, text: 'Try again' }));
    $('#issues').replaceChildren();
    return;
  }
  if (mine !== seq || now !== inv) return;
  // Something not filled in yet is a step to take, not a mistake.
  const empty = (path) => { const v = path ? getPath(inv, path) : 1; return v == null || v === '' || (typeof v === 'object' && !Object.values(v).some((x) => x !== '' && x != null)); };
  // An address that was filled in from a mistyped VAT number is one mistake, not two.
  const echo = (x) => { const m = /^(seller|buyer)\.endpoint\.id$/.exec(x.path); if (!m) return false; const p = inv[m[1]], from = addressFrom(p); return !!from && from.id === p.endpoint.id && r.errors.some((e) => e.path === m[1] + '.vatId'); };
  issues = r.errors.filter((x) => !echo(x)).map((x) => ({ ...x, level: empty(x.path) ? 'todo' : 'bad' })).concat(r.warnings.map((x) => ({ ...x, level: 'warn' }))).map((x) => ({ ...x, message: (x.level === 'todo' && PLAIN[x.rule]) || x.message }));
  lastValid = r.valid;
  totals = r.totals || r.draftTotals || null;
  const bad = issues.filter((x) => x.level === 'bad').length, todo = issues.filter((x) => x.level === 'todo').length;
  const text = r.valid ? (r.warnings.length ? 'Valid, ' + plural(r.warnings.length, 'note', 'notes') : 'Ready') : bad ? bad + ' to correct' : todo + ' to fill in';
  setState(text, r.valid ? 'ok' : bad ? 'bad' : '');
  say(text);
  $('#amount').textContent = $('#dock-amount').textContent = totals ? money(totals.payable) : '–';
  nets();
  adapt();
  $('#verdict').replaceChildren(...(r.valid ? [verdict('Every rule passes. This invoice is ready.')] : []));
  showIssues($('#issues'), issues, true);
  markIssues();
  nameKpd();
  preview();
}
// The first things everybody meets, in the words of this page.
const PLAIN = {
  'BR-02': 'Give the invoice a number. Each number is used once.', 'BR-03': 'Choose the date of the invoice.', 'BR-06': 'Enter the name of your business.', 'BR-07': 'Enter the name of your customer.',
  'BR-CO-26': 'Enter your VAT number, or your company registration number.', 'PEPPOL-EN16931-R003': 'Ask your customer for a reference or an order number; one of the two is needed.',
  'PEPPOL-EN16931-R020': 'Enter your VAT number, and this follows from it. Otherwise enter it yourself.', 'PEPPOL-EN16931-R010': 'Enter the VAT number of your customer, and this follows from it. Otherwise ask them.',
  'BR-25': 'Say what this line is for.', 'BR-22': 'Enter how many.', 'BR-26': 'Enter the price without VAT.', 'BR-CO-25': 'Say when it must be paid: choose a date, or write the payment terms.',
  'BR-S-02': 'Enter your VAT number.', 'BR-S-05': 'Enter the VAT rate.', 'BR-E-10': 'Say why there is no VAT, for example the article of the law.', 'BR-DEC-01': 'Enter the amount.', 'BR-DEC-05': 'Enter the amount.',
};
const verdict = (text) => h('p', { class: 'ready' }, icon('M3.5 9.5 7.3 13l7.2-8'), h('span', { text }));
const RANK = { bad: 0, todo: 1, warn: 2 };
const MARK = { bad: ['!', 'To correct'], todo: ['', 'To fill in'], warn: ['i', 'Note'] };
function showIssues(list, all, live) {
  // Mistakes first, then gaps, each in the order of the form.
  const place = live ? $$('#form [data-path]') : [];
  const at = new Map(all.map((x) => [x, place.indexOf(fieldFor(x.path))]));
  list.replaceChildren(...[...all].sort((a, b) => RANK[a.level] - RANK[b.level] || at.get(a) - at.get(b)).map((x) => h('li', { class: x.level },
    h(live ? 'button' : 'div', live ? { type: 'button', onclick: () => focusPath(x.path) } : {},
      h('span', { class: 'mark', 'aria-hidden': 'true', text: MARK[x.level][0] }),
      h('span', {}, h('span', { class: 'sr', text: MARK[x.level][1] + ': ' }), h('b', { text: (live ? labelOf(x.path) : labelOf(x.path).replace(/^You\b/, 'Seller').replace(/^Customer(?!')/, 'Buyer')) || x.path || 'File' }), x.message + ' ', h('code', { text: x.rule }))))));
}
const covers = (issuePath, fieldPath) => fieldPath === issuePath || fieldPath.startsWith(issuePath + '.') || fieldPath.startsWith(issuePath + '[');
const fieldFor = (path) => path && ($$('#form [data-path]').find((e) => e.dataset.path === path) || $$('#form [data-path]').find((e) => covers(path, e.dataset.path)));
const GROUPS = { seller: 'You', buyer: 'Customer', 'seller.endpoint': 'You: Electronic address', 'buyer.endpoint': 'Customer: Electronic address', 'seller.address': 'You: Address', 'buyer.address': 'Customer: Address', 'seller.contact': 'You: Contact', payment: 'Payment', delivery: 'Delivery', lines: 'Lines', taxCurrency: 'VAT currency', process: 'Business process',
  LineExtensionAmount: 'Sum of the lines', TaxExclusiveAmount: 'Total without VAT', TaxAmount: 'VAT', TaxInclusiveAmount: 'Total with VAT', PayableAmount: 'Amount to pay', CustomizationID: 'Format' };
/** "Customer: VAT number" for buyer.vatId: what the field is called on this page. */
function labelOf(path) {
  if (!path) return '';
  if (GROUPS[path]) return GROUPS[path];
  const el = fieldFor(path);
  const generic = path.replace(/^(lines|allowances|charges)\[(\d+)\]/, '$1[0]');
  const line = /^(lines|allowances|charges)\[(\d+)\]/.exec(path);
  const name = el && el.dataset.path === path ? el.dataset.name : (() => { const g = fieldFor(generic); return g && line ? g.dataset.name : ''; })();
  const prefix = line ? { lines: 'Line ', allowances: 'Discount ', charges: 'Extra charge ' }[line[1]] + (Number(line[2]) + 1) : '';
  if (line) return prefix + (name ? ': ' + name.replace(/^[^:]*: /, '') : '');
  return name || (el ? el.dataset.name : '');
}
function markIssues() {
  for (const el of $$('#form [data-path]')) {
    const x = issues.find((i) => i.level !== 'warn' && i.path && (i.path === el.dataset.path || (covers(i.path, el.dataset.path) && fieldFor(i.path) === el)));
    const typing = el.dataset.search && el === document.activeElement;
    const show = x && !typing && (x.level === 'bad' || touched.has(el.dataset.path));
    el.setAttribute('aria-invalid', show ? 'true' : 'false');
    const msg = document.getElementById(el.id + '-e');
    if (msg) msg.textContent = show ? x.message : '';
  }
}
function focusPath(path) {
  const el = fieldFor(path) || (path && path.startsWith('lines') ? $('#addline') : null);
  if (!el) return;
  const box = el.closest('details');
  if (box) box.open = true;
  const wrap = el.closest('.field');
  if (wrap) wrap.hidden = false;
  if (el.dataset.path) touched.add(el.dataset.path);
  markIssues();
  el.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion:reduce)').matches ? 'auto' : 'smooth', block: 'center' });
  el.focus({ preventScroll: true });
}
/** False, with a pointer to the first gap, while something is missing or wrong. */
function complete() {
  if (lastValid) return true;
  const first = [...issues].filter((x) => x.level !== 'warn').sort((a, b) => RANK[a.level] - RANK[b.level]);
  if (!first.length) { toast('Still checking. Try again in a moment.'); return false; }
  for (const x of first) { const f = fieldFor(x.path); if (f) touched.add(f.dataset.path); }
  focusPath(first[0].path);
  toast(plural(first.length, 'thing is', 'things are') + ' still open. First: ' + labelOf(first[0].path));
  return false;
}
$('#dock-state').addEventListener('click', () => $('#result').scrollIntoView({ behavior: 'smooth' }));

// ---- the invoice as the customer sees it ---------------------------------------
const day = (d) => { if (!d) return ''; const t = new Date(d + 'T00:00:00'); return Number.isNaN(t.getTime()) ? d : new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).format(t); };
const unitName = (u) => (UNITS.find((x) => x[0] === (u || 'C62')) || [u, u])[1].replace(/ \(.*/, '');
const vatName = (v) => (!v ? '' : v.category === 'S' ? (v.rate == null ? '' : v.rate + ' %') : v.label && v.label !== 'HR:E' && /^HR:(POVNAK|PP|PPMV|N)$/.test(v.label) ? 'No VAT' : { Z: '0 %', E: 'Exempt', AE: 'Reverse charge', K: '0 %, EU', G: '0 %, export', O: 'No VAT' }[v.category] || v.category);
const REASON = { AE: 'Reverse charge: the customer accounts for the VAT.', K: 'VAT exempt supply to another EU country.', G: 'VAT exempt export.', O: 'Not subject to VAT.' };
function paper(d, t) {
  const m = moneyIn(d.currency);
  const gap = (text, what) => (text ? text : h('span', { class: 'gap', text: what }));
  const s = d.seller || {}, b = d.buyer || {}, pay = d.payment || {};
  const place = (p, what) => { const a = p.address || {}; return [a.street, [a.postalCode, a.city].filter(Boolean).join(' '), a.country && countryName(a.country)].filter(Boolean).map((x) => h('div', { text: x })).concat(a.street || a.city ? [] : [h('div', { class: 'gap', text: what })]); };
  const isCredit = d.type === 'credit-note';
  const meta = [['Date', day(d.issueDate)], ['Pay by', !isCredit && day(d.dueDate)], ['Delivered', day((d.delivery || {}).date)], ['Period', d.period && [day(d.period.start), day(d.period.end)].filter(Boolean).join(' to ')], ['Your reference', d.buyerReference], ['Order', d.orderReference], ['Contract', d.contractReference], ['Credits invoice', (d.precedingInvoice || {}).number]].filter((x) => x[1]);
  const lines = d.lines || [];
  const extra = [...(d.allowances || []).map((a) => [a, -1]), ...(d.charges || []).map((c) => [c, 1])].filter(([a]) => a.amount !== '' && a.amount != null);
  const why = [...new Set([...lines, ...(d.allowances || []), ...(d.charges || [])].map((l) => l.vat && l.vat.category !== 'S' && (l.vat.exemptionReason || REASON[l.vat.category])).filter(Boolean))];
  const cell = (cls, ...kids) => h('td', { class: cls }, ...kids);
  return h('article', { class: 'paper', 'aria-label': (isCredit ? 'Credit note ' : 'Invoice ') + (d.number || '') },
    h('header', {}, h('div', {}, h('div', { class: 'from' }, gap(s.name, 'Your business')), h('div', { class: 'm' }, place(s, 'Your address'))),
      h('div', { class: 'kind' }, h('b', { text: isCredit ? 'Credit note' : 'Invoice' }), h('span', { class: 'm' }, gap(d.number, 'Number')))),
    h('div', { class: 'meta' }, h('div', {}, h('div', { class: 'cap', text: isCredit ? 'Credit to' : 'Bill to' }), h('b', {}, gap(b.name, 'Your customer')), ...place(b, 'Their address'), b.vatId && h('div', { class: 'm', text: 'VAT ' + b.vatId })),
      h('dl', {}, meta.flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]))),
    h('table', {}, h('caption', { class: 'sr', text: 'Lines' }), h('thead', {}, h('tr', {}, h('th', { scope: 'col', text: 'Description' }), h('th', { scope: 'col', class: 'r', text: 'Quantity' }), h('th', { scope: 'col', class: 'r', text: 'Price' }), h('th', { scope: 'col', class: 'r', text: 'VAT' }), h('th', { scope: 'col', class: 'r', text: 'Amount' }))),
      h('tbody', {}, lines.map((l, i) => h('tr', {}, cell('', gap(l.name, 'Description'), l.description && h('div', { class: 'm', text: l.description })), cell('r', String(l.quantity ?? '') + ' ' + unitName(l.unitCode)), cell('r', m(l.unitPrice) + (l.priceBaseQuantity && l.priceBaseQuantity !== 1 ? ' / ' + l.priceBaseQuantity : '')), cell('r', vatName(l.vat)), cell('r', m(t && t.lines[i] ? t.lines[i].net : lineNet(l))))),
        extra.map(([a, sign]) => h('tr', {}, h('td', { colspan: '3' }, gap(a.reason, sign < 0 ? 'Discount' : 'Extra charge')), cell('r', vatName(a.vat)), cell('r', m(sign * a.amount)))))),
    h('div', { class: 'sums' }, t ? [
      h('span', { class: 'm', text: 'Total without VAT' }), h('span', { class: 'r', text: m(t.taxExclusive) }),
      ...t.vatBreakdown.filter((x) => x.category === 'S').flatMap((x) => [h('span', { class: 'm', text: 'VAT ' + x.rate + ' % on ' + m(x.taxable) }), h('span', { class: 'r', text: m(x.tax) })]),
      ...(Number(t.prepaid) ? [h('span', { class: 'm', text: 'Total with VAT' }), h('span', { class: 'r', text: m(t.taxInclusive) }), h('span', { class: 'm', text: 'Already paid' }), h('span', { class: 'r', text: m(-t.prepaid) })] : [])] : null,
      h('div', { class: 'due' }, h('span', { text: isCredit ? 'To refund' : 'To pay' }), h('span', { text: t ? m(t.payable) : '–' }))),
    why.length ? h('p', { class: 'm', text: why.join(' ') }) : null,
    d.note && h('p', { text: d.note }),
    (pay.iban || pay.terms || pay.reference) && !isCredit ? h('div', { class: 'pay' }, pay.iban && h('div', {}, h('span', { class: 'm', text: 'Account ' }), h('b', { text: String(pay.iban).replace(/\s+/g, '').replace(/(.{4})(?=.)/g, '$1 ') }), pay.bic && h('span', { class: 'm', text: '  BIC ' + pay.bic })), h('div', {}, h('span', { class: 'm', text: 'Reference ' }), h('b', {}, gap(pay.reference || d.number, 'invoice number'))), pay.terms && h('div', { class: 'm', text: pay.terms })) : null,
    h('footer', { text: [s.name, s.vatId && 'VAT ' + s.vatId, s.taxId && 'Tax number ' + s.taxId, s.companyId && 'Company number ' + s.companyId, s.legalForm, s.contact && s.contact.email, s.contact && s.contact.phone, s.operator && s.operator.name && 'Issued by ' + s.operator.name + (d.issueTime ? ' at ' + d.issueTime : '')].filter(Boolean).join(' · ') }));
}
function enlarge(d, t) { $('#large-h').textContent = (d.type === 'credit-note' ? 'Credit note ' : 'Invoice ') + (d.number || ''); $('#large-sheet').replaceChildren(paper(d, t)); $('#large').showModal(); }
$('#enlarge').addEventListener('click', () => enlarge(inv, totals));
$('#dock-see').addEventListener('click', () => enlarge(inv, totals));
$('#print').addEventListener('click', () => { const title = document.title; document.title = String(inv.number || 'invoice').replace(/[^\w.-]+/g, '_'); window.print(); document.title = title; });
for (const b of $$('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());
for (const d of $$('dialog')) d.addEventListener('click', (e) => { if (e.target === d) d.close(); });

let output = null; // { blob, name, text }
let pdfUrl = '';
const fmt = () => $('input[name=fmt]:checked').value;
const HINT = { paper: '', ubl: 'The XML file that Peppol, XRechnung, Romania and Croatia exchange.', cii: 'The other XML of the European standard; it is what sits inside Factur-X and ZUGFeRD.', facturx: 'Factur-X / ZUGFeRD: a normal PDF with the XML inside.', fa3: 'The XML that KSeF takes, in the schema of the Polish Ministry of Finance.' };
for (const r of $$('input[name=fmt]')) r.addEventListener('change', preview);
function showPreview(node, out) {
  output = out || null;
  $('#copy').hidden = !(output && output.text);
  $('#download').hidden = !output;
  $('#preview').replaceChildren(node);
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
const fileName = () => String(inv.number || 'invoice').replace(/[^\w.-]+/g, '_');
async function make(kind) {
  const res = await api({ ubl: '/v1/invoices/ubl', cii: '/v1/invoices/cii', facturx: '/v1/invoices/facturx', fa3: '/v1/invoices/ksef' }[kind], { json: wire() });
  if (!res.ok) { const r = await res.json().catch(() => ({})); const x = r.errors && r.errors[0]; throw new Error(x ? (labelOf(x.path) ? labelOf(x.path) + ': ' : '') + x.message : r.error || 'This format could not be made.'); }
  const blob = await res.blob();
  return kind === 'facturx' ? { blob, name: fileName() + '.pdf' } : { blob, name: fileName() + (kind === 'cii' ? '-cii' : '') + '.xml', text: await blob.text() };
}
async function preview() {
  const kind = fmt();
  const mine = seq;
  $('#fmt-hint').textContent = HINT[kind];
  $('#fmt-hint').hidden = !HINT[kind];
  $('#enlarge').hidden = kind !== 'paper';
  if (kind === 'paper') return showPreview(h('div', { class: 'sheet' }, paper(inv, totals)));
  if (!lastValid) return showPreview(h('div', { class: 'msg', text: 'The file appears here once nothing is left to fill in or correct.' }));
  let out;
  try { out = await make(kind); } catch (e) { if (mine === seq && kind === fmt()) showPreview(h('div', { class: 'msg', text: e.message })); return; }
  if (mine !== seq || kind !== fmt()) return;
  if (out.text) return showPreview(h('pre', { tabindex: '0', 'aria-label': kind.toUpperCase() + ' file' }, highlightXml(out.text)), out);
  if (pdfUrl) URL.revokeObjectURL(pdfUrl);
  pdfUrl = URL.createObjectURL(out.blob);
  showPreview(h('iframe', { src: pdfUrl, title: 'Factur-X PDF' }), out);
}
const saveFile = (blob, name) => { const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000); };
$('#download').addEventListener('click', () => output && saveFile(output.blob, output.name));
$('#copy').addEventListener('click', async () => { if (!output || !output.text) return; try { await navigator.clipboard.writeText(output.text); toast('Copied'); } catch { toast('This browser does not allow copying here. Use Download.'); } });
$('#save').addEventListener('click', async () => {
  if (!complete()) return;
  try { const out = await make(fmt() === 'paper' ? filesOf(inv.profile)[0] : fmt()); saveFile(out.blob, out.name); toast('Saved ' + out.name); } catch (e) { toast(e.message); }
});

// ---- sending and tracking --------------------------------------------------------
let pendingKey = '';
$('#send').addEventListener('click', () => {
  if (!complete()) return;
  const test = sandbox && !['ro', 'ksef'].includes(inv.profile);
  $('#confirm-h').textContent = test ? 'Try sending this invoice?' : 'Send this invoice?';
  $('#confirm-p').textContent = inv.number + ' to ' + inv.buyer.name + ', ' + money(totals && totals.payable) + '. ' + (test ? 'This is a rehearsal: the delivery is simulated and your customer receives nothing.' : 'It goes to your customer and cannot be taken back; a mistake is corrected with a credit note.');
  $('#confirm-go').textContent = test ? 'Try it' : 'Send';
  $('#confirm').showModal();
});
$('#confirm-go').addEventListener('click', async () => {
  $('#confirm').close();
  const btn = $('#send');
  btn.disabled = true;
  pendingKey = pendingKey || (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random());
  try {
    const res = await api('/v1/invoices/send' + (inv.profile === 'ksef' ? '?channel=ksef' : ''), { json: wire(), headers: { 'idempotency-key': pendingKey } });
    const r = await res.json();
    if (!res.ok) { toast('Not sent. ' + (r.error || (r.errors && r.errors[0] && r.errors[0].message) || '')); return; }
    pendingKey = '';
    const sentNumber = inv.number;
    // The next draft gets the next number, so the same number is never sent twice by accident.
    inv.number = nextNumber(String(inv.number));
    fill(); changed();
    toast(sentNumber + (sandbox ? ' went through the rehearsal' : ' is on its way') + '. The next draft is ' + inv.number + '.');
    await loadSent();
    openDetail(r.id, true);
  } catch { toast('Not sent: the server did not answer. Try again; it will not be sent twice.'); }
  finally { btn.disabled = false; }
});
const rel = (when) => {
  const s = (new Date(when).getTime() - Date.now()) / 1000;
  const f = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'narrow' });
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
  $('#sentbox').classList.toggle('has', items.length > 0);
  list.replaceChildren(...(items.length ? items.map((it) => h('li', {}, h('button', { type: 'button', 'aria-current': it.id === current ? 'true' : 'false', onclick: () => openDetail(it.id, true) },
    h('span', { class: 'dot ' + it.status, 'aria-hidden': 'true' }), h('span', { class: 'no', text: it.number }), h('span', { class: 'when', text: rel(it.createdAt) }),
    h('span', { class: 'to', text: (STATUS[it.status] || it.status) + ' · ' + channelName(it.channel) })))) : [h('li', { class: 'empty', text: 'Nothing sent yet.' })]));
}
const STATUS = { queued: 'Waiting to be sent', sent: 'Sent', delivered: 'Delivered', failed: 'Not delivered', delivering: 'On its way', awaiting: 'Waiting for confirmation' };
const channelName = (c) => ({ peppol: 'Peppol', anaf: 'ANAF', ksef: 'KSeF' })[c || 'peppol'] || c;
let poll = 0;
async function openDetail(id, focus) {
  current = id;
  clearTimeout(poll);
  const res = await api('/v1/invoices/' + encodeURIComponent(id));
  if (!res.ok) return toast('This invoice could not be opened.');
  const d = await res.json();
  show('detail', focus);
  $('#d-number').textContent = d.number;
  $('#d-eyebrow').textContent = (d.documentType === 'credit-note' ? 'Credit note' : 'Invoice') + (sandbox && (d.channel || 'peppol') === 'peppol' ? ' · rehearsal, nothing was delivered' : ' · ' + channelName(d.channel));
  const final = d.status === 'delivered' || d.status === 'failed';
  const steps = d.history.slice();
  if (!final) steps.push({ status: d.status === 'queued' ? 'delivering' : 'awaiting', pending: true });
  const sign = { queued: '•', sent: '↗', delivered: '✓', failed: '!' };
  $('#timeline').replaceChildren(...steps.map((e) => h('li', {},
    h('span', { class: 'node ' + (e.pending ? 'pulse' : e.status), 'aria-hidden': 'true', text: e.pending ? '' : sign[e.status] || '•' }),
    h('div', {}, h('b', { text: STATUS[e.status] || e.status }), e.detail ? h('div', { class: 'd', text: e.detail }) : null),
    e.at ? h('time', { datetime: e.at, text: new Date(e.at).toLocaleTimeString() }) : h('span'))));
  const facts = [['Status', STATUS[d.status] || d.status], ['From', d.sender], ['To', d.receiver], ['Created', new Date(d.createdAt).toLocaleString()], ['Transport id', d.transportId], ['Invoice id', d.id]];
  if (d.businessStatus) facts.splice(1, 0, ['Answer of the customer', d.businessStatus.meaning + ' (' + d.businessStatus.code + ')']);
  $('#facts').replaceChildren(...facts.filter((f) => f[1]).flatMap(([k, v]) => [h('dt', { text: k }), h('dd', { text: v })]));
  if (id !== shownDoc) { shownDoc = id; $('#doc').replaceChildren(); loadDocument(id); }
  $('#d-ubl').onclick = async () => { const r = await api('/v1/invoices/' + encodeURIComponent(id) + '/ubl'); if (r.ok) saveFile(await r.blob(), d.number + '.xml'); };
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
  $('#doc').replaceChildren(await sheetOf((await parsed.json()).invoice));
}
// Amounts come from the engine (exact decimals), not from browser arithmetic.
async function sheetOf(d) {
  const r = await api('/v1/invoices/validate', { json: d }).then((x) => x.json()).catch(() => ({}));
  return h('div', { class: 'sheet' }, paper(d, r.totals || r.draftTotals || null));
}

function show(view, focus) {
  for (const v of ['compose', 'detail', 'check']) $('#' + v).hidden = v !== view;
  $('#dock').hidden = view !== 'compose';
  $('#edit-nav').toggleAttribute('aria-current', false);
  $('#check-nav').toggleAttribute('aria-current', false);
  const nav = { compose: '#edit-nav', check: '#check-nav' }[view];
  if (nav) $(nav).setAttribute('aria-current', 'page');
  if (focus) { scrollTo(0, 0); $('#' + view + ' h1').focus({ preventScroll: true }); }
}
function showCompose(focus) { current = ''; clearTimeout(poll); show('compose', focus === true); loadSent(); }
$('#d-back').addEventListener('click', () => showCompose(true));
$('#edit-nav').addEventListener('click', () => showCompose(true));

// ---- checking received invoices ----------------------------------------------------
let received = null;
let receivedPdf = '';
$('#check-nav').addEventListener('click', () => { current = ''; clearTimeout(poll); show('check', true); loadSent(); });
const drop = $('#drop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); });
for (const ev of ['dragleave', 'drop']) drop.addEventListener(ev, () => drop.classList.remove('over'));
drop.addEventListener('drop', (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) checkFile(f); });
$('#c-file').addEventListener('change', (e) => { const f = e.target.files[0]; if (f) checkFile(f); e.target.value = ''; });
async function checkFile(file) {
  const bytes = await file.arrayBuffer();
  const pdf = /\.pdf$/i.test(file.name) || file.type === 'application/pdf';
  const headers = { 'content-type': pdf ? 'application/pdf' : 'application/xml' };
  $('#c-title').textContent = file.name;
  let v, parsed;
  try {
    const [vr, pr] = await Promise.all([api('/v1/inbound/validate', { body: bytes, headers }), api('/v1/inbound/parse', { body: bytes, headers })]);
    v = await vr.json();
    if (!vr.ok) throw new Error(v.error || vr.statusText);
    parsed = pr.ok ? await pr.json() : null;
  } catch (e) { toast('The file could not be checked. ' + (e instanceof TypeError ? 'The server did not answer.' : e.message)); return; }
  received = parsed && parsed.invoice;
  const errors = v.errors || [], warnings = v.warnings || [];
  const syntax = v.facturxProfile ? 'Factur-X ' + v.facturxProfile : ({ ubl: 'UBL', cii: 'CII', facturx: 'Factur-X' })[String(v.syntax || '').toLowerCase()] || 'Not recognised';
  $('#c-edit').hidden = !received;
  $('#c-head').textContent = !received ? 'Not an e-invoice this page can read' : v.valid ? 'This invoice is valid' : plural(errors.length, 'problem', 'problems') + ' found';
  $('#c-verdict').replaceChildren(...(v.valid ? [verdict('Every rule passes, and its totals match the lines to the cent.')] : []));
  showIssues($('#c-issues'), errors.map((x) => ({ ...x, level: 'bad' })).concat(warnings.map((x) => ({ ...x, level: 'warn' }))), false);
  say($('#c-head').textContent);
  const kb = (n) => (n < 1024 ? n + ' B' : (n / 1024).toFixed(1) + ' kB');
  const spec = v.profile && FORMATS.find((f) => f[0] === v.profile);
  const facts = [['File', file.name + ', ' + kb(file.size)], ['Written as', syntax], ['Format', (spec && spec[1]) || (parsed && parsed.customizationId)]];
  $('#c-facts').replaceChildren(...facts.filter((f) => f[1]).flatMap(([k, val]) => [h('dt', { text: k }), h('dd', { text: val })]));
  $('#c-doc').replaceChildren(received ? await sheetOf(received) : h('div', { class: 'card' }, h('p', { class: 'hint', text: 'There is nothing to show. A scan or an ordinary PDF has no invoice data inside.' })));
  if (receivedPdf) URL.revokeObjectURL(receivedPdf);
  receivedPdf = pdf ? URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })) : '';
  $('#c-pdf').hidden = !pdf;
  if (pdf) $('#c-frame').src = receivedPdf;
  $('#c-result').hidden = false;
  drop.classList.add('small');
}
$('#c-edit').addEventListener('click', () => {
  if (!received) return;
  inv = copy(received);
  if (!Array.isArray(inv.lines)) inv.lines = [];
  restart(); showCompose(true);
  toast((inv.number || 'The invoice') + ' is open in the editor.');
});

let toastTimer = 0;
function toast(text) { const t = $('#toast'); t.textContent = text; t.classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4200); }

// A link can ask for a format or for the file check: /studio#ksef, /studio#check. A draft of your own is never replaced.
const door = location.hash.slice(1);
if (EXAMPLES[door] && isExample()) inv = EXAMPLES[door]();
restart();
loadSent();
if (door === 'check') show('check');
</script>
</body>
</html>`;
