/** Global styles live in TypeScript so the whole repository stays TypeScript. */
export const GLOBAL_CSS = `
:root{--bg:#f7f7fb;--surface:#ffffff;--text:#14141f;--muted:#4b4b63;--border:#8e8ea8;--input-border:#5e5e7a;--accent:#3730a3;--accent-text:#ffffff;--disabled-bg:#53536b;--disabled-text:#ffffff;--bad:#b91c1c;--good:#166534;--warn:#92400e;color-scheme:light dark}
@media (prefers-color-scheme: dark){:root{--bg:#0f1020;--surface:#191a30;--text:#ececf6;--muted:#b4b4cc;--border:#6e7094;--input-border:#8e90b5;--accent:#a5b4fc;--accent-text:#0f1020;--disabled-bg:#3c3e61;--disabled-text:#ececf6;--bad:#fca5a5;--good:#86efac;--warn:#fcd34d}}
*{box-sizing:border-box}
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--text);line-height:1.5}
.skip{position:absolute;left:-999px;top:0;background:var(--accent);color:var(--accent-text);padding:.75rem 1rem;z-index:10}
.skip:focus{left:0}
main,header.site{max-width:1000px;margin:0 auto;padding:1rem}
h1{font-size:1.75rem;margin:.5rem 0}
h2{font-size:1.25rem;margin:0 0 .75rem}
p.lede{color:var(--muted);margin-top:0}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:1rem;margin-bottom:1rem}
form.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:1rem}
.full{grid-column:1/-1}
.field label{display:block;font-weight:600;margin-bottom:.25rem}
.field input{width:100%;min-height:44px;padding:.5rem .75rem;border:2px solid var(--input-border);border-radius:8px;background:var(--bg);color:var(--text);font:inherit}
.field input[aria-invalid=true]{border-color:var(--bad)}
.hint{color:var(--muted);font-size:.875rem;margin:.25rem 0 0}
.error{color:var(--bad);font-size:.875rem;font-weight:600;margin:.25rem 0 0}
.actions{grid-column:1/-1;display:flex;flex-wrap:wrap;gap:.75rem}
button.primary{flex:1 1 200px;min-height:48px;padding:0 1.25rem;border:0;border-radius:8px;background:var(--accent);color:var(--accent-text);font:inherit;font-weight:700;cursor:pointer}
button.primary:disabled{background:var(--disabled-bg);color:var(--disabled-text);cursor:progress}
button.secondary,button.tool{min-height:44px;padding:.35rem 1rem;border:2px solid var(--input-border);border-radius:8px;background:var(--surface);color:var(--text);font:inherit;font-weight:600;cursor:pointer}
button.secondary{min-height:48px}
button.tool{font-size:.9rem}
:focus-visible{outline:3px solid var(--accent);outline-offset:2px}
ol.timeline{list-style:none;margin:0;padding:0;display:grid;gap:.5rem}
ol.timeline li{border-left:4px solid var(--border);padding:.25rem .75rem}
li.tone-good{border-left-color:var(--good)}
li.tone-bad{border-left-color:var(--bad)}
.chip{display:inline-block;font-size:.75rem;font-weight:700;border:1px solid var(--input-border);border-radius:999px;padding:0 .5rem;margin-right:.5rem}
ul.issues,ul.assignments{margin:.25rem 0 0 1rem;padding:0;color:var(--muted);font-size:.9rem}
.scroll{overflow-x:auto}
table{border-collapse:collapse;width:100%;min-width:480px}
caption{text-align:left;font-weight:700;padding-bottom:.5rem}
th,td{text-align:left;padding:.5rem;border-bottom:1px solid var(--border);vertical-align:top}
td.num,th.num{text-align:right}
.check-cell{width:3rem;text-align:center}
.check-cell input{width:20px;height:20px;accent-color:var(--accent);cursor:pointer}
.task-done{text-decoration:line-through;color:var(--muted)}
.plan-header{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:.75rem;margin-bottom:.75rem}
.plan-header h2{margin:0}
.plan-actions{display:flex;flex-wrap:wrap;gap:.5rem}
.summary{display:flex;flex-wrap:wrap;gap:.5rem;margin:0 0 1rem;padding:0;list-style:none}
.summary li{border:1px solid var(--border);border-radius:999px;padding:.15rem .75rem;font-size:.875rem}
.banner{border:2px solid var(--good);border-radius:8px;padding:.5rem .75rem;margin-bottom:1rem;font-weight:600}
.banner.warn{border-color:var(--warn)}
.banner.err{border-color:var(--bad);color:var(--bad)}
@media (prefers-reduced-motion: no-preference){button.primary{transition:filter .15s}button.primary:hover:not(:disabled){filter:brightness(1.1)}}
@media print{.skip,form,.actions,.plan-actions,section[aria-labelledby=activity-heading]{display:none}.card{break-inside:avoid;border-color:#999}}
`;
