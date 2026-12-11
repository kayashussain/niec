// The look of Apply through compared (answer 87 C, the owner, 11 Dec 2026): the canvas "Partners, a professional redesign", board
// "Compare commission, choose who applies" (CompareC): IBM Plex Sans, ink #16181d, muted #6b717c, hairlines #e7e9ee / #f0f1f4, the one
// green #14532d with its pale cell #eef6f1, "Not offered" in grey #b8bdc6. The header row and the university column stay in sight while
// the table scrolls (sticky, inside the table's own box, which fills the window: apply-through-page.js fit()). Laptop and light only
// (answer 44). Kept in its own file so the Partners work of others merges cleanly; joined into shared/chrome.css by
// scripts/build-chrome.js (run it and build-dark.js after a change).
module.exports = ({ L, A }) => {
  const P = 'body.sr360-apply-through main.atc-page';
  const PLEX = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  return `
/* ---- answer 87 C: Apply through, the commission of every partner side by side (apply-through-page.js) ---- */
${A} ${P} .atc { display: flex; flex-direction: column; gap: 14px; margin: 8px 0 0; font-family: ${PLEX}; }
${A} ${P} .atc-head { display: flex; flex-direction: column; gap: 4px; }
${A} ${P} .atc-eyebrow { font: 400 12px ${PLEX}; letter-spacing: .04em; text-transform: uppercase; }
${L} ${P} .atc-eyebrow { color: #6b717c; }
${A} ${P} .atc-head h2 { margin: 0; font: 600 22px/1.25 ${PLEX}; letter-spacing: -.01em; }
${L} ${P} .atc-head h2 { color: #16181d; }
${A} ${P} .atc-lead { margin: 0; max-width: 820px; font: 400 14px/1.5 ${PLEX}; }
${L} ${P} .atc-lead { color: #5b616b; }
${A} ${P} #tabs { margin: 0; }
${A} ${P} .atc-tools { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 12px; }
${A} ${P} .atc-find { flex: 1 1 300px; min-width: 220px; display: flex; align-items: center; gap: 8px; height: 40px; padding: 0 12px; box-sizing: border-box; border-radius: 10px; }
${L} ${P} .atc-find { border: 1px solid #d7dbe0; background: #fff; color: #6b717c; }
${L} ${P} .atc-find:focus-within { border-color: #166534; box-shadow: 0 0 0 3px #e6f2ea; }
${A} ${P} .atc-find input { flex: 1; min-width: 0; height: 100%; min-height: 0; padding: 0; border: 0; outline: 0; background: transparent; box-shadow: none; font: 400 14px ${PLEX}; }
${L} ${P} .atc-find input { color: #16181d; }
${A} ${P} .atc-pick { display: flex; align-items: center; gap: 8px; font: 400 13px ${PLEX}; white-space: nowrap; }
${L} ${P} .atc-pick { color: #6b717c; }
${A} ${P} .atc-pick select { -webkit-appearance: none; appearance: none; height: 40px; min-height: 40px; padding: 0 32px 0 10px; border-radius: 10px; font: 400 14px ${PLEX}; box-shadow: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%236b717c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 10px center; background-size: 14px 14px; }
${L} ${P} .atc-pick select { border: 1px solid #d7dbe0; background-color: #fff; color: #16181d; }
${L} ${P} .atc-pick select:focus-visible { border-color: #166534; outline: 3px solid #e6f2ea; outline-offset: 0; }
${A} ${P} .atc-show { display: flex; flex-wrap: wrap; gap: 6px; }
${A} ${P} .atc-show button { height: 34px; min-height: 34px; padding: 0 12px; border-radius: 99px; font: 400 13px ${PLEX}; box-shadow: none; white-space: nowrap; }
${L} ${P} .atc-show button { border: 1px solid #d7dbe0; background: #fff; color: #16181d; }
${L} ${P} .atc-show button:hover { background: #f4f5f7; }
${L} ${P} .atc-show button[aria-pressed="true"] { border-color: #14532d; background: #e8f3ec; color: #14532d; font-weight: 500; }
${A} ${P} .atc-show button span { margin-left: 2px; font-variant-numeric: tabular-nums; }
${A} ${P} .atc-wrap { position: relative; overflow: auto; border-radius: 16px; max-width: 100%; }
${L} ${P} .atc-wrap { border: 1px solid #e7e9ee; background: #fff; }
${L} ${P} .atc-wrap:focus-visible { outline: 3px solid #e6f2ea; outline-offset: 0; }
${A} ${P} .atc-table { width: 100%; min-width: max-content; border-collapse: separate; border-spacing: 0; font: 400 14px/1.35 ${PLEX}; }
${A} ${P} .atc-table th, ${A} ${P} .atc-table td { padding: 12px 12px; text-align: left; vertical-align: middle; }
${L} ${P} .atc-table th, ${L} ${P} .atc-table td { border-bottom: 1px solid #f0f1f4; }
${L} ${P} .atc-table tbody tr:last-child > * { border-bottom: 0; }
${A} ${P} .atc-table thead th { position: sticky; top: 0; z-index: 2; padding-top: 11px; padding-bottom: 11px; font: 500 12px/1.3 ${PLEX}; letter-spacing: .04em; text-transform: uppercase; }
${L} ${P} .atc-table thead th { background: #fff; color: #6b717c; border-bottom: 1px solid #e7e9ee; }
${A} ${P} .atc-table th.atc-uni { position: sticky; left: 0; z-index: 1; width: 260px; min-width: 220px; max-width: 300px; }
${L} ${P} .atc-table tbody th.atc-uni { background: #fff; box-shadow: inset -1px 0 0 #f0f1f4; }
${A} ${P} .atc-table thead th.atc-uni { z-index: 3; }
${L} ${P} .atc-table thead th.atc-uni { box-shadow: inset -1px 0 0 #f0f1f4; }
${A} ${P} .atc-col { min-width: 128px; max-width: 190px; }
${A} ${P} .atc-col-name { display: block; white-space: normal; }
${A} ${P} .atc-col-sub { display: block; margin-top: 2px; font: 400 11px ${PLEX}; letter-spacing: 0; text-transform: none; }
${L} ${P} .atc-col-sub { color: #9aa1ac; }
${A} ${P} .atc-uni-in { display: flex; flex-direction: column; gap: 2px; }
${A} ${P} .atc-uni-name { font: 500 14px/1.35 ${PLEX}; white-space: normal; }
${L} ${P} .atc-uni-name { color: #16181d; }
${A} ${P} .atc-uni-sub { font: 400 12px ${PLEX}; }
${L} ${P} .atc-uni-sub { color: #6b717c; }
${A} ${P} td.atc-no { font: 400 13px ${PLEX}; white-space: nowrap; }
${L} ${P} td.atc-no { color: #b8bdc6; }
${L} ${P} td.atc-c.is-chosen { background: #eef6f1; }
${A} ${P} .atc-in { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
${A} ${P} .atc-words { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${P} .atc-rate { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${P} .atc-line { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 8px; }
${A} ${P} .atc-val { font: 600 14px ${PLEX}; font-variant-numeric: tabular-nums; white-space: nowrap; }
${L} ${P} .atc-val { color: #16181d; }
${L} ${P} td.is-best .atc-val, ${L} ${P} td.is-best .atc-step-rate { color: #14532d; }
${A} ${P} .atc-unit { font: 400 11px ${PLEX}; }
${L} ${P} .atc-unit { color: #6b717c; }
${A} ${P} .atc-best { padding: 1px 6px; border-radius: 4px; font: 500 11px/1.5 ${PLEX}; }
${L} ${P} .atc-best { background: #14532d; color: #fff; }
${A} ${P} .atc-none { font: 400 13px ${PLEX}; white-space: nowrap; }
${L} ${P} .atc-none { color: #6b717c; }
${A} ${P} .atc-text { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; max-width: 190px; font: 400 13px ${PLEX}; }
${L} ${P} .atc-text { color: #3d434d; }
${A} ${P} .atc-rest { display: block; max-width: 190px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 11px ${PLEX}; }
${A} ${P} .atc-via { display: block; max-width: 170px; white-space: normal; font: 400 11px/1.35 ${PLEX}; }
${A} ${P} .atc-both { display: flex; flex-direction: column; gap: 1px; }
${L} ${P} .atc-rest, ${L} ${P} .atc-via { color: #6b717c; }
${A} ${P} .atc-ladder { display: flex; flex-direction: column; gap: 1px; }
${A} ${P} .atc-step { display: flex; align-items: baseline; gap: 6px; font: 400 12px ${PLEX}; white-space: nowrap; }
${L} ${P} .atc-step-who { color: #6b717c; }
${A} ${P} .atc-step-rate { font: 600 13px ${PLEX}; font-variant-numeric: tabular-nums; }
${L} ${P} .atc-step-rate { color: #16181d; }
${A} ${P} .atc-star { flex: none; width: 30px; height: 30px; min-height: 30px; min-width: 30px; padding: 0; border: 0; border-radius: 8px; display: grid; place-items: center; cursor: pointer; box-shadow: none; background: transparent; }
${L} ${P} .atc-star svg { fill: none; stroke: #9aa1ac; }
${L} ${P} .atc-star:hover:not(:disabled) { background: #e6f2ea; }
${L} ${P} .atc-star:hover:not(:disabled) svg { stroke: #14532d; }
${L} ${P} .atc-star[aria-pressed="true"] svg { fill: #14532d; stroke: #14532d; }
${L} ${P} .atc-star:focus-visible { outline: 3px solid #e6f2ea; box-shadow: inset 0 0 0 1px #166534; }
${A} ${P} .atc-star:disabled { cursor: default; }
${A} ${P} td.atc-empty { padding: 28px 20px; font: 400 14px ${PLEX}; }
${L} ${P} td.atc-empty { color: #6b717c; }
${A} ${P} .atc-foot { margin: 0; font: 400 12px/1.5 ${PLEX}; }
${L} ${P} .atc-foot { color: #6b717c; }
${A} ${P} .p-msg:empty { display: none; }
`;
};
