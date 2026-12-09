/** Global styles live in TypeScript so the whole repository stays TypeScript. */
export const GLOBAL_CSS = `
:root{
  --bg:#f3f5fa;
  --bg-glow:radial-gradient(1100px 520px at 12% -8%,rgba(79,70,229,.11),transparent 62%),radial-gradient(900px 480px at 92% 4%,rgba(14,165,233,.09),transparent 60%);
  --surface:#ffffff;
  --surface-alt:#f8fafd;
  --text:#0f172a;
  --muted:#475569;
  --border:#cbd5e1;
  --input-border:#64748b;
  --accent:#4338ca;
  --accent-2:#4f46e5;
  --accent-soft:#eef2ff;
  --accent-text:#ffffff;
  --accent-ring:rgba(67,56,202,.18);
  --disabled-bg:#475569;
  --disabled-text:#ffffff;
  --bad:#b91c1c;
  --bad-bg:#fef2f2;
  --good:#15803d;
  --good-bg:#f0fdf4;
  --warn:#92400e;
  --warn-bg:#fffbeb;
  --shadow:0 1px 2px rgba(15,23,42,.05),0 14px 32px -14px rgba(15,23,42,.12);
  color-scheme:light dark;
}
@media (prefers-color-scheme: dark){
  :root{
    --bg:#0b1120;
    --bg-glow:radial-gradient(1100px 520px at 12% -8%,rgba(99,102,241,.18),transparent 62%),radial-gradient(900px 480px at 92% 4%,rgba(56,189,248,.12),transparent 60%);
    --surface:#111827;
    --surface-alt:#1e293b;
    --text:#f1f5f9;
    --muted:#94a3b8;
    --border:#334155;
    --input-border:#7c8ba1;
    --accent:#a5b4fc;
    --accent-2:#818cf8;
    --accent-soft:#1e1b4b;
    --accent-text:#0b1120;
    --accent-ring:rgba(165,180,252,.24);
    --disabled-bg:#334155;
    --disabled-text:#f1f5f9;
    --bad:#fca5a5;
    --bad-bg:rgba(239,68,68,.12);
    --good:#86efac;
    --good-bg:rgba(34,197,94,.11);
    --warn:#fcd34d;
    --warn-bg:rgba(245,158,11,.12);
    --shadow:0 1px 2px rgba(0,0,0,.35),0 16px 36px -14px rgba(0,0,0,.6);
  }
}
*{box-sizing:border-box}
body{
  margin:0;
  min-height:100vh;
  font-family:'Inter','Segoe UI',system-ui,-apple-system,Roboto,sans-serif;
  background-color:var(--bg);
  background-image:var(--bg-glow);
  background-attachment:fixed;
  color:var(--text);
  line-height:1.55;
  -webkit-font-smoothing:antialiased;
}
.skip{
  position:absolute;
  left:-999px;
  top:.75rem;
  background:var(--accent);
  color:var(--accent-text);
  padding:.65rem 1rem;
  border-radius:8px;
  font-weight:700;
  text-decoration:none;
  z-index:20;
}
.skip:focus{left:.75rem}
.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}
main,header.site{max-width:1040px;margin:0 auto;padding:0 1.25rem}
header.site{padding-top:2.25rem;padding-bottom:1.25rem}
main{padding-bottom:3rem}
h1{
  font-size:clamp(2rem,3.5vw,2.6rem);
  font-weight:800;
  letter-spacing:-.03em;
  line-height:1.15;
  margin:0 0 .5rem;
}
h1::after{
  content:"";
  display:block;
  width:56px;
  height:4px;
  margin-top:.55rem;
  border-radius:999px;
  background:linear-gradient(90deg,var(--accent),var(--accent-2));
}
h2{font-size:1.2rem;font-weight:700;letter-spacing:-.015em;margin:0 0 .9rem}
p.lede{color:var(--muted);font-size:1.03rem;max-width:68ch;margin:.6rem 0 0}
.card{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:16px;
  padding:1.35rem 1.5rem;
  margin-bottom:1.25rem;
  box-shadow:var(--shadow);
}
form.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(215px,1fr));gap:1.1rem 1.2rem}
.full{grid-column:1/-1}
.field label{display:block;font-size:.88rem;font-weight:600;margin-bottom:.35rem;color:var(--text)}
.field input{
  width:100%;
  min-height:44px;
  padding:.55rem .85rem;
  border:2px solid var(--input-border);
  border-radius:10px;
  background:var(--surface);
  color:var(--text);
  font:inherit;
}
.field input:focus{border-color:var(--accent);box-shadow:0 0 0 4px var(--accent-ring)}
.field input[aria-invalid=true]{border-color:var(--bad);background:var(--bad-bg)}
.hint{color:var(--muted);font-size:.83rem;margin:.35rem 0 0}
.error{color:var(--bad);font-size:.84rem;font-weight:600;margin:.35rem 0 0}
.actions{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.75rem;margin-top:.25rem}
button.primary{
  flex:1 1 220px;
  min-height:48px;
  padding:0 1.4rem;
  border:0;
  border-radius:10px;
  background:linear-gradient(135deg,var(--accent),var(--accent-2));
  color:var(--accent-text);
  font:inherit;
  font-weight:700;
  letter-spacing:.01em;
  cursor:pointer;
  box-shadow:0 6px 16px -6px rgba(67,56,202,.45);
}
button.primary:disabled{background:var(--disabled-bg);color:var(--disabled-text);box-shadow:none;cursor:progress}
button.secondary,button.tool{
  min-height:44px;
  padding:.45rem 1.05rem;
  border:2px solid var(--input-border);
  border-radius:10px;
  background:var(--surface);
  color:var(--text);
  font:inherit;
  font-weight:600;
  cursor:pointer;
}
button.secondary{min-height:48px}
button.tool{font-size:.88rem}
button.secondary:hover,button.tool:hover{border-color:var(--accent);background:var(--surface-alt)}
:focus-visible{outline:3px solid var(--accent);outline-offset:3px}
main:focus{outline:none}
main:focus-visible{outline:3px solid var(--accent);outline-offset:4px}
.plan-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.75rem;margin:.25rem 0 .9rem}
.plan-header h2{margin:0;font-size:1.45rem}
.plan-actions{display:flex;flex-wrap:wrap;gap:.55rem}
.summary{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem;padding:0;list-style:none}
.summary li{
  background:var(--surface);
  border:1px solid var(--border);
  border-radius:999px;
  padding:.3rem .85rem;
  font-size:.85rem;
  font-weight:600;
  box-shadow:0 1px 2px rgba(15,23,42,.04);
}
.banner{
  background:var(--good-bg);
  border:1px solid var(--border);
  border-left:4px solid var(--good);
  border-radius:12px;
  padding:.8rem 1.05rem;
  margin-bottom:1.15rem;
  font-size:.93rem;
  font-weight:600;
}
.banner p{margin:0}
.banner.warn{border-left-color:var(--warn);background:var(--warn-bg)}
.banner.err{border-left-color:var(--bad);background:var(--bad-bg);color:var(--bad)}
.concern-list{margin:.45rem 0 0 1.2rem;padding:0;font-weight:500;font-size:.88rem;color:var(--muted);display:grid;gap:.2rem}
.scroll{overflow-x:auto;padding:0}
table{border-collapse:collapse;width:100%;min-width:520px}
caption{
  text-align:left;
  font-size:1.05rem;
  font-weight:700;
  padding:1.1rem 1.35rem .75rem;
  letter-spacing:-.01em;
}
thead th{
  background:var(--surface-alt);
  color:var(--muted);
  font-size:.76rem;
  font-weight:700;
  text-transform:uppercase;
  letter-spacing:.05em;
  border-top:1px solid var(--border);
  border-bottom:2px solid var(--border);
}
th,td{text-align:left;padding:.75rem 1rem;border-bottom:1px solid var(--border);vertical-align:top}
tbody tr:last-child th,tbody tr:last-child td{border-bottom:0}
tbody tr:hover{background:var(--surface-alt)}
tfoot th,tfoot td{background:var(--surface-alt);border-top:2px solid var(--border);border-bottom:0;font-weight:700}
td.num,th.num{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
td.nowrap{white-space:nowrap;font-variant-numeric:tabular-nums}
.check-cell{width:3.5rem;text-align:center}
.check-cell input{width:24px;height:24px;min-width:24px;min-height:24px;accent-color:var(--accent);cursor:pointer}
.task-done{text-decoration:line-through;color:var(--muted)}
@media (prefers-reduced-motion: no-preference){
  .field input,button.primary,button.secondary,button.tool,tbody tr{transition:border-color .15s,background-color .15s,box-shadow .15s,transform .15s,filter .15s}
  button.primary:hover:not(:disabled){filter:brightness(1.06);transform:translateY(-1px)}
}
@media (forced-colors: active){
  button.primary,button.secondary,button.tool,.card,.banner,.summary li{border:1px solid ButtonText;forced-color-adjust:auto}
  :focus-visible{outline:3px solid Highlight}
}
@media print{
  body{background:#ffffff;color:#000000}
  .skip,form,.actions,.plan-actions{display:none}
  .card{box-shadow:none;break-inside:avoid;border-color:#999}
}
`;
