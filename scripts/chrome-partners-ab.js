// The look of Partners as approved on 11 Dec 2026 (answer 87, the design canvas "Partners, a professional redesign"): A2, the list
// (the intake over the title, the season switch, the panel at a glance and its chart, underlined tabs with a search, one quiet row per
// partner), and B, one partner as a full page (the header with its numbers, the tabs, How to apply, To complete, Stop working with).
// IBM Plex Sans; ink #16181d, muted #6b717c / #5b616b, hairlines #e7e9ee / #f0f1f4 / #e3e6ea, the one green #14532d (active dot #16a34a,
// tint #e8f3ec), amber #b45309 for what is still missing, red #b42318 for Stop working with; a #f7f8fa page under white boxes with 16px
// corners. Laptop and light only (answer 44). Joined into shared/chrome.css by scripts/build-chrome.js after the commission look (kept in
// its own file so the Partners work of others merges cleanly); run build-chrome.js and build-dark.js after a change.
module.exports = ({ L, A }) => {
  const X = 'body:not(#pa0):not(#pa1)'; // outweighs HAND10's body:not(#pt0) and the live hand rules
  const M = 'main.bp-page'; // Universities, B2B partners and Agents (Apply through keeps its own page)
  const T = ':is(main.bp-page, body.sr360-apply-through main.p-page)'; // the Partners switch is shared by the four tabs
  const W = `${M} .bp-sheet-wrap.is-page`; // a partner's own page
  const PLEX = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  return `
/* ---- answer 87: Partners, design A2 (the list) and B (one partner as a full page) ---- */
${L}:has(${M}), ${L} body.p-body:has(${M}), ${L} ${X} ${M} { background: #f7f8fa; }
${A} ${X} ${M} { padding: 36px 44px 48px; font-family: ${PLEX}; }
${L} ${X} ${M} { color: #16181d; }
@media (max-width: 1100px) {
${A} ${X} ${M} { padding-left: 20px; padding-right: 20px; }
}
/* The title row: the intake over the title, the season switch and Add at the right. */
${A} ${X} ${M} .p-head.pa-titlebar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: flex-end; gap: 16px 10px; margin: 0 0 22px; }
${A} ${X} ${M} .p-head.pa-titlebar > div:first-child { display: flex; flex-direction: column; gap: 4px; margin: 0 auto 0 0; min-width: 0; }
${A} ${X} ${M} .pa-eyebrow { display: block; font: 400 13px ${PLEX}; letter-spacing: .04em; text-transform: uppercase; }
${L} ${X} ${M} .pa-eyebrow { color: #6b717c; }
${A} ${X} ${M} .p-head.pa-titlebar h1 { margin: 0; font: 600 30px/1.2 ${PLEX}; letter-spacing: -.01em; }
${L} ${X} ${M} .p-head.pa-titlebar h1 { color: #16181d; }
${A} ${X}:not(#pa2):not(#pa3) ${M} .p-head :is(.pa-line-hidden, #intro.pa-line-hidden, .pu-intro.pa-line-hidden) { display: none; }
/* Any other button of the title row (Agents' Agent health) first, then the switch, then Add, as board A2 draws the switch beside Add. */
${A} ${X}:not(#pa2) ${M} .p-head.pa-titlebar > :is(#addBtn, .bp-add) { order: 3; }
${A} ${X} ${M} .pa-season { order: 2; display: flex; flex-wrap: wrap; padding: 3px; border-radius: 11px; }
${L} ${X} ${M} .pa-season { border: 1px solid #e3e6ea; background: #fff; }
${A} ${X} ${M} .pa-season-btn { height: 34px; min-height: 34px; padding: 0 12px; border: 0; border-radius: 8px; font: 400 14px ${PLEX}; white-space: nowrap; box-shadow: none; cursor: pointer; }
${L} ${X} ${M} .pa-season-btn { background: transparent; color: #5b616b; }
${L} ${X} ${M} .pa-season-btn:hover { background: #f3f6f4; color: #16181d; }
${A} ${X} ${M} .pa-season-btn[aria-pressed="true"] { font-weight: 500; }
${L} ${X} ${M} .pa-season-btn[aria-pressed="true"], ${L} ${X} ${M} .pa-season-btn[aria-pressed="true"]:hover { background: #14532d; color: #fff; }
${A} ${X} ${M} .p-head .bp-add { order: 2; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font: 500 14px ${PLEX}; }
${L} ${X} ${M} .p-head .bp-add { background: #14532d; color: #fff; }
${L} ${X} ${M} .p-head .bp-add:hover { background: #0f3d22; }
/* At a glance: four figures in one white box, the chart beside it. */
${A} ${X} ${M} .pa-glance { display: flex; flex-wrap: wrap; gap: 20px; margin: 0 0 22px; }
${A} ${X} ${M} .pa-figs { flex: 2 1 560px; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); min-width: 0; border-radius: 16px; }
${L} ${X} ${M} .pa-figs { background: #fff; border: 1px solid #e7e9ee; }
${A} ${X} ${M} .pa-fig { display: flex; flex-direction: column; gap: 6px; min-width: 0; padding: 20px 22px; }
${L} ${X} ${M} .pa-fig + .pa-fig { border-left: 1px solid #f0f1f4; }
${A} ${X} ${M} .pa-fig-label { font: 400 13px ${PLEX}; }
${A} ${X} ${M} .pa-fig-value { font: 600 30px/1.15 ${PLEX}; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
${A} ${X} ${M} .pa-fig-sub { font: 400 12px/1.35 ${PLEX}; }
${L} ${X} ${M} :is(.pa-fig-label, .pa-fig-sub) { color: #6b717c; }
${L} ${X} ${M} .pa-fig-value { color: #16181d; }
${L} ${X} ${M} .pa-fig-value.is-green { color: #14532d; }
${L} ${X} ${M} .pa-fig-value.is-amber { color: #b45309; }
${A} ${X} ${M} .pa-chart { flex: 1 1 320px; display: flex; flex-direction: column; gap: 10px; min-width: 0; padding: 18px 22px; border-radius: 16px; }
${L} ${X} ${M} .pa-chart { background: #fff; border: 1px solid #e7e9ee; }
${A} ${X} ${M} .pa-chart-title { font: 400 13px ${PLEX}; }
${L} ${X} ${M} .pa-chart-title { color: #6b717c; }
${A} ${X} ${M} .pa-chart-rows { display: flex; flex-direction: column; gap: 7px; }
${A} ${X} ${M} .pa-chart-row { display: grid; grid-template-columns: 112px minmax(0, 1fr) 28px; gap: 10px; align-items: center; font: 400 13px ${PLEX}; }
${A} ${X} ${M} .pa-chart-name { overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
${A} ${X} ${M} .pa-chart-track { display: block; min-width: 0; }
${A} ${X} ${M} .pa-chart-bar { display: block; height: 8px; border-radius: 4px; }
${L} ${X} ${M} .pa-chart-bar { background: #14532d; }
${L} ${X} ${M} .pa-chart-bar.is-others { background: #9cc3a8; }
${A} ${X} ${M} .pa-chart-n { font-weight: 600; text-align: right; font-variant-numeric: tabular-nums; }
${A} ${X} ${M} .pa-chart-none { margin: 0; font: 400 13px ${PLEX}; }
${L} ${X} ${M} .pa-chart-none { color: #6b717c; }
/* The tabs: underlined, with their counts, the search at the right of the same line (the four Partners tabs alike). */
${A} ${X} ${T} .bp-tools.pt-tools { align-items: flex-end; gap: 12px; margin: 0 0 22px; padding: 0; }
${L} ${X} ${T} .bp-tools.pt-tools { border-bottom: 1px solid #e3e6ea; }
${A} ${X} ${T} .pt-switch { gap: 0; padding: 0; border: 0; border-radius: 0; flex-wrap: wrap; }
${L} ${X} ${T} .pt-switch { background: transparent; }
${A} ${X} ${T} .pt-switch a { height: 44px; min-height: 44px; padding: 0 6px; margin: 0 14px -1px 0; border: 0; border-bottom: 2px solid transparent; border-radius: 0; font: 400 14px ${PLEX}; box-shadow: none; }
${L} ${X} ${T} .pt-switch a, ${L} ${X} ${T} .pt-switch a:hover { background: transparent; color: #5b616b; box-shadow: none; }
${L} ${X} ${T} .pt-switch a:hover { color: #16181d; }
${A} ${X} ${T} .pt-switch a[aria-current="page"] { font-weight: 500; }
${L} ${X} ${T} .pt-switch a[aria-current="page"], ${L} ${X} ${T} .pt-switch a[aria-current="page"]:hover { background: transparent; color: #16181d; border-bottom-color: #14532d; box-shadow: none; }
${A} ${X} ${T} .pt-switch .pt-n { padding: 0; border-radius: 0; font: 400 14px ${PLEX}; }
${L} ${X} ${T} .pt-switch .pt-n, ${L} ${X} ${T} .pt-switch a[aria-current="page"] .pt-n { background: transparent; color: #6b717c; }
${A} ${X} ${T} .bp-tools .bp-search { flex: 0 1 260px; min-width: 200px; height: 38px; margin: 0 0 6px; border-radius: 10px; }
${L} ${X} ${T} .bp-tools .bp-search { background: #fff; border: 1px solid #e3e6ea; }
${A} ${X} ${T} .bp-tools .bp-hidden-btn { margin: 0 0 6px; }
/* The list's box: white, 16px corners; the status chips and the count quiet in its top bar. */
${A} ${X} ${M} .bp-card { border-radius: 16px; overflow: hidden; }
${L} ${X} ${M} .bp-card { background: #fff; border: 1px solid #e7e9ee; }
${A} ${X} ${M} .bp-cardbar { min-height: 0; padding: 12px 20px; }
${L} ${X} ${M} .bp-cardbar { background: #fff; border-bottom: 1px solid #f0f1f4; }
${A} ${X} ${M} .bp-table-wrap { overflow-x: auto; }
${A} ${X} ${M} .pa-table { width: 100%; border-collapse: separate; border-spacing: 0; font: 400 14px ${PLEX}; }
${A} ${X} ${M} .pa-table thead th { height: auto; padding: 12px 20px; font: 500 12px ${PLEX}; letter-spacing: .04em; text-transform: uppercase; text-align: left; white-space: nowrap; }
${L} ${X} ${M} .pa-table thead th { background: #fff; color: #6b717c; border-bottom: 1px solid #e7e9ee; }
${A} ${X} ${M} .pa-table tbody :is(th, td) { height: auto; padding: 16px 20px; vertical-align: middle; text-align: left; font-weight: 400; text-transform: none; letter-spacing: 0; }
${L} ${X} ${M} .pa-table tbody :is(th, td) { border-bottom: 1px solid #f0f1f4; background: transparent; color: #16181d; }
${L} ${X} ${M} .pa-table tbody tr:last-child :is(th, td) { border-bottom: 0; }
${L} ${X} ${M} .pa-table tbody tr.is-link:hover :is(th, td) { background: #fafbfc; }
${A} ${X} ${M} .pa-table tbody tr.is-link { cursor: pointer; }
${A} ${X} ${M} .pa-table :is(th, td).bp-c-name { width: 34%; min-width: 220px; }
${A} ${X} ${M} .pa-table :is(th, td).bp-c-students { width: 10%; text-align: right; white-space: nowrap; }
${A} ${X} ${M} .pa-table :is(th, td).bp-c-visa { width: 22%; min-width: 150px; }
${A} ${X} ${M} .pa-table :is(th, td).bp-c-todo { width: 20%; }
${A} ${X} ${M} .pa-table :is(th, td).bp-c-actions { width: 14%; text-align: right; white-space: normal; }
${A} ${X} ${M} .pa-table .bp-row-who { display: flex; align-items: center; gap: 14px; min-width: 0; }
${A} ${X} ${M} .pa-table .bp-row-words { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${X} ${M} .pa-table .bp-avatar { flex: 0 0 40px; width: 40px; height: 40px; border-radius: 10px; font: 600 12px ${PLEX}; box-shadow: none; }
${L} ${X} ${M} .pa-table .bp-avatar { background: #f3f6f4; color: #14532d; border: 0; }
${L} ${X} ${M} .pa-table .bp-avatar.has-logo { background: #fff; border: 1px solid #f0f1f4; }
${A} ${X} ${M} .pa-name-line { display: flex; flex-wrap: wrap; align-items: center; gap: 4px 8px; min-width: 0; }
${A} ${X} ${M} .pa-table .bp-row-name { padding: 0; border: 0; background: none; font: 500 14px/1.35 ${PLEX}; text-align: left; cursor: pointer; }
${L} ${X} ${M} .pa-table .bp-row-name { color: #16181d; }
${L} ${X} ${M} .pa-table .bp-row-name:hover { color: #14532d; text-decoration: underline; }
${A} ${X} ${M} .pa-dot { flex: none; width: 7px; height: 7px; border-radius: 50%; }
${L} ${X} ${M} .pa-dot { background: #16a34a; }
${A} ${X} ${M} .pa-state { padding: 1px 8px; border-radius: 99px; font: 400 12px ${PLEX}; white-space: nowrap; }
${L} ${X} ${M} .pa-state { background: #fdf3e7; color: #b45309; }
${L} ${X} ${M} .pa-state.is-ended { background: #f1f3f5; color: #5b616b; }
${A} ${X} ${M} .pa-table .bp-row-sub { font: 400 13px/1.35 ${PLEX}; }
${L} ${X} ${M} .pa-table .bp-row-sub { color: #6b717c; }
${A} ${X} ${M} .pa-big { font: 600 18px ${PLEX}; font-variant-numeric: tabular-nums; }
${A} ${X} ${M} .pa-visa { display: flex; flex-direction: column; gap: 6px; }
${A} ${X} ${M} .pa-bar { display: flex; height: 8px; border-radius: 4px; overflow: hidden; }
${L} ${X} ${M} .pa-bar { background: #eef0f2; }
${A} ${X} ${M} .pa-fill { display: block; height: 100%; }
${L} ${X} ${M} .pa-fill { background: #14532d; }
${A} ${X} ${M} .pa-visa-words { font: 400 12px/1.35 ${PLEX}; }
${L} ${X} ${M} .pa-visa-words { color: #6b717c; }
${A} ${X} ${M} .pa-missing { font: 400 13px/1.35 ${PLEX}; }
${L} ${X} ${M} .pa-missing { color: #b45309; }
${A} ${X} ${M} .pa-table .bp-row-actions { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 6px 12px; }
${A} ${X} ${M} .pa-link { font: 500 14px ${PLEX}; text-decoration: none; white-space: nowrap; }
${L} ${X} ${M} .pa-link { color: #14532d; }
${L} ${X} ${M} .pa-link:hover { color: #0f3d22; text-decoration: underline; }
${A} ${X} ${M} .pa-table .bp-row-actions .btn { height: 30px; min-height: 30px; padding: 0 12px; border-radius: 8px; font: 500 13px ${PLEX}; white-space: nowrap; }
/* A tight window (zoomed in, the menu unfolded): the paddings first, then To complete gives way (the partner's page still lists it). */
${A} ${X} ${M} .bp-card.is-tight .pa-table :is(th, td) { padding-left: 12px; padding-right: 12px; }
${A} ${X} ${M} .bp-card.is-tighter .pa-table :is(col, th, td).bp-c-todo { display: none; }
${A} ${X} ${M} .bp-card.is-tightest .pa-table :is(th, td).bp-c-name { min-width: 160px; }
${A} ${X} ${M} .bp-card.is-tightest .pa-table :is(th, td).bp-c-visa { min-width: 110px; }

/* ---- B: one partner as a full page, in the page's flow (no scrim, no window) ---- */
${A} ${X} ${W} { position: static; inset: auto; z-index: auto; display: block; }
${A} ${X} ${W}[hidden] { display: none; }
${A} ${X} ${W} .bp-sheet { position: static; display: block; width: auto; max-width: none; height: auto; margin: 0; border: 0; border-radius: 0; overflow: visible; animation: none; box-shadow: none; }
${L} ${X} ${W} .bp-sheet { background: transparent; box-shadow: none; }
${A} ${X} ${W} .bp-sheet:focus { outline: 0; }
${A} ${X} ${W} .bp-sheet-bar { display: flex; align-items: center; min-height: 0; margin: 0 0 20px; padding: 0; }
${L} ${X} ${W} .bp-sheet-bar { background: transparent; border: 0; }
${A} ${X} ${W} .bp-sheet-title { display: none; }
${A} ${X} ${W} .pa-back { font: 400 14px ${PLEX}; text-decoration: none; }
${L} ${X} ${W} .pa-back { color: #14532d; }
${L} ${X} ${W} .pa-back:hover { color: #0f3d22; text-decoration: underline; }
${L} ${X} ${W} .pa-back .pa-back-sep { color: #6b717c; }
${A} ${X} ${W} .bp-sheet .bp-sheet-body { display: block; flex: none; min-height: 0; margin: 0; padding: 0; overflow: visible; }
${A} ${X} ${W} .pa-profile { display: flex; flex-direction: column; gap: 20px; width: auto; max-width: none; margin: 0; }
${A} ${X} ${W} .pa-head { display: flex; flex-wrap: wrap; align-items: center; gap: 24px; padding: 24px 28px; border-radius: 16px; }
${L} ${X} ${W} .pa-head { background: #fff; border: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-head .bp-avatar.pa-logo { flex: 0 0 64px; width: 64px; height: 64px; border-radius: 14px; font: 600 18px ${PLEX}; box-shadow: none; }
${L} ${X} ${W} .pa-head .bp-avatar.pa-logo { background: #fff; border: 1px solid #e3e6ea; color: #14532d; }
${A} ${X} ${W} .pa-head .bp-avatar.pa-logo img { width: 48px; height: 48px; object-fit: contain; }
${A} ${X} ${W} .pa-head-words { flex: 1 1 320px; display: flex; flex-direction: column; gap: 6px; min-width: 0; }
${A} ${X} ${W} .pa-head-title { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
${A} ${X} ${W} .pa-name { margin: 0; font: 600 28px/1.2 ${PLEX}; letter-spacing: 0; overflow-wrap: anywhere; }
${L} ${X} ${W} .pa-name { color: #16181d; }
${A} ${X} ${W} .pa-pill { padding: 3px 10px; border-radius: 99px; font: 400 13px ${PLEX}; white-space: nowrap; }
${L} ${X} ${W} .pa-pill.is-green { background: #e8f3ec; color: #14532d; }
${L} ${X} ${W} .pa-pill.is-amber { background: #fdf3e7; color: #b45309; }
${L} ${X} ${W} .pa-pill.is-red { background: #fef3f2; color: #b42318; }
${L} ${X} ${W} .pa-pill.is-kind { background: #f1f3f5; color: #2b2f36; }
${A} ${X} ${W} .pa-head-line { font: 400 14px/1.45 ${PLEX}; }
${L} ${X} ${W} .pa-head-line { color: #5b616b; }
${A} ${X} ${W} .pa-head-acts { display: flex; flex-wrap: wrap; gap: 10px; }
${A} ${X} ${W} .pa-head-acts :is(.btn, a.btn) { display: inline-flex; align-items: center; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font: 500 14px ${PLEX}; text-decoration: none; white-space: nowrap; box-shadow: none; }
${L} ${X} ${W} .pa-head-acts .pa-apply { background: #14532d; border: 1px solid #14532d; color: #fff; }
${L} ${X} ${W} .pa-head-acts .pa-apply:hover { background: #0f3d22; color: #fff; }
${L} ${X} ${W} .pa-head-acts :is(.pa-edit, .pa-site) { background: #fff; border: 1px solid #d7dbe0; color: #16181d; }
${L} ${X} ${W} .pa-head-acts :is(.pa-edit, .pa-site):hover { background: #f3f6f4; }
${A} ${X} ${W} .pa-nums { flex-basis: 100%; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding-top: 18px; }
${L} ${X} ${W} .pa-nums { border-top: 1px solid #eef0f2; }
${A} ${X} ${W} .pa-num { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${X} ${W} .pa-num-label { font: 400 13px/1.35 ${PLEX}; }
${L} ${X} ${W} .pa-num-label { color: #5b616b; }
${A} ${X} ${W} .pa-num-value { font: 600 24px/1.25 ${PLEX}; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; }
${L} ${X} ${W} .pa-num-value { color: #16181d; }
${L} ${X} ${W} .pa-num-value.is-green { color: #14532d; }
${A} ${X} ${W} .pa-tabs { display: flex; flex-wrap: wrap; gap: 4px; }
${L} ${X} ${W} .pa-tabs { border-bottom: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-tab { display: inline-flex; align-items: center; gap: 6px; height: 42px; min-height: 42px; margin: 0 0 -1px; padding: 0 16px; border: 0; border-bottom: 2px solid transparent; border-radius: 0; font: 400 14px ${PLEX}; box-shadow: none; cursor: pointer; }
${L} ${X} ${W} .pa-tab { background: transparent; color: #5b616b; }
${L} ${X} ${W} .pa-tab:hover { color: #16181d; }
${A} ${X} ${W} .pa-tab[aria-selected="true"] { font-weight: 500; }
${L} ${X} ${W} .pa-tab[aria-selected="true"] { color: #16181d; border-bottom-color: #14532d; }
${L} ${X} ${W} .pa-tab-n { color: #6b717c; font-weight: 400; }
${A} ${X} ${W} .pa-body { display: flex; flex-wrap: wrap; align-items: flex-start; gap: 20px; }
${A} ${X} ${W} .pa-main { flex: 999 1 640px; min-width: 0; }
${A} ${X} ${W} .pa-panel { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
${A} ${X} ${W} .pa-panel[hidden] { display: none; }
${A} ${X} ${W} .pa-panel :is(.bp-panel, .cs-panel) { margin: 0; border-radius: 16px; }
${A} ${X} ${W} .pa-commission { display: flex; flex-direction: column; gap: 16px; min-width: 0; }
/* Tonight's commission view on the page: its tools stick to the top of the window (the side panel had 20px of padding above them). */
${A} ${X} ${W} .cs-panel .cs-tools-bar { top: 0; }
${A} ${X} ${W} .pa-side { flex: 1 1 300px; display: flex; flex-direction: column; gap: 16px; min-width: 0; }
${A} ${X} ${W} .pa-side-box { display: flex; flex-direction: column; gap: 10px; padding: 18px 20px; border-radius: 16px; }
${L} ${X} ${W} .pa-side-box { background: #fff; border: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-side-title { margin: 0; padding: 0; border: 0; font: 600 16px ${PLEX}; }
${L} ${X} ${W} .pa-side-title { color: #16181d; }
${A} ${X} ${W} .pa-apply-sum { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; font: 400 14px ${PLEX}; }
${A} ${X} ${W} .pa-todo { display: flex; flex-direction: column; gap: 10px; }
${A} ${X} ${W} .pa-todo-row { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; font: 400 14px/1.4 ${PLEX}; }
${A} ${X} ${W} .pa-todo-act { flex: none; padding: 0; border: 0; background: none; font: 500 14px ${PLEX}; cursor: pointer; }
${L} ${X} ${W} .pa-todo-act { color: #14532d; }
${L} ${X} ${W} .pa-todo-act:hover { color: #0f3d22; text-decoration: underline; }
${A} ${X} ${W} .pa-side-foot, ${A} ${X} ${W} .pa-foot-acts { display: flex; flex-direction: column; align-items: flex-start; gap: 4px; }
${L} ${X} ${W} .pa-stop.pa-delete { color: #5b616b; }
${L} ${X} ${W} .pa-stop.pa-delete:hover { background: #fef3f2; color: #b42318; }
${A} ${X} ${W} .pa-stop { height: 40px; min-height: 40px; padding: 0 4px; border: 0; border-radius: 8px; font: 500 14px ${PLEX}; text-align: left; white-space: normal; box-shadow: none; }
${L} ${X} ${W} .pa-stop { background: transparent; color: #b42318; }
${L} ${X} ${W} .pa-stop:hover { background: #fef3f2; color: #b42318; }
${L} ${X} ${W} .pa-stop.is-again { color: #14532d; }
${L} ${X} ${W} .pa-stop.is-again:hover { background: #e8f3ec; color: #14532d; }
/* The Students tab: a white box, a search, a table of the students (each opens its card). */
${A} ${X} ${W} .pa-students { display: flex; flex-direction: column; gap: 12px; padding: 20px 22px; border-radius: 16px; }
${L} ${X} ${W} .pa-students { background: #fff; border: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-students-top { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
${A} ${X} ${W} .pa-students-search { display: flex; align-items: center; gap: 8px; flex: 0 1 320px; min-width: 200px; height: 40px; padding: 0 12px; border-radius: 10px; box-sizing: border-box; }
${L} ${X} ${W} .pa-students-search { background: #fff; border: 1px solid #d7dbe0; color: #6b717c; }
${A} ${X} ${W} .pa-students-search svg { flex: 0 0 16px; width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; }
${A} ${X} ${W} .pa-students-search input { flex: 1; min-width: 0; height: 38px; padding: 0; border: 0; outline: 0; background: transparent; box-shadow: none; font: 400 14px ${PLEX}; }
${A} ${X} ${W} .pa-students-n { font: 400 13px ${PLEX}; }
${L} ${X} ${W} .pa-students-n { color: #5b616b; }
${A} ${X} ${W} .pa-st-wrap { overflow-x: auto; border-radius: 12px; }
${L} ${X} ${W} .pa-st-wrap { border: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-st-table { width: 100%; border-collapse: separate; border-spacing: 0; font: 400 14px ${PLEX}; }
${A} ${X} ${W} .pa-st-table thead th { padding: 10px 14px; font: 500 14px ${PLEX}; text-align: left; white-space: nowrap; text-transform: none; letter-spacing: 0; }
${L} ${X} ${W} .pa-st-table thead th { background: #fafbfc; color: #5b616b; border-bottom: 1px solid #e3e6ea; }
${A} ${X} ${W} .pa-st-table tbody :is(th, td) { padding: 12px 14px; vertical-align: top; text-align: left; font-weight: 400; }
${L} ${X} ${W} .pa-st-table tbody :is(th, td) { border-bottom: 1px solid #eef0f2; color: #16181d; background: transparent; }
${L} ${X} ${W} .pa-st-table tbody tr:last-child :is(th, td) { border-bottom: 0; }
${A} ${X} ${W} .pa-st-link { font-weight: 500; text-decoration: none; }
${L} ${X} ${W} .pa-st-link { color: #14532d; }
${L} ${X} ${W} .pa-st-link:hover { text-decoration: underline; }
${A} ${X} ${W} .pa-st-table :is(.pa-st-intake, .pa-st-stage, .pa-st-yes) { white-space: nowrap; }
${A} ${X} ${W} .pa-st-u, ${A} ${X} ${W} .pa-st-c { display: block; }
${A} ${X} ${W} .pa-st-c { font-size: 13px; }
${L} ${X} ${W} .pa-st-c { color: #5b616b; }
${L} ${X} ${W} .pa-st-yes.is-yes { color: #14532d; font-weight: 500; }
`;
};
