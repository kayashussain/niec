// The look of the commission structures (answer 72, the owner, 10 Dec 2026): the section "Commission structure by intake" in a
// partner's side panel, and its two windows (choose the intake and the PDF; check the table before saving), in the canvas look of the
// Partners panel (answer 42): IBM Plex Sans, ink #16181d, muted #69707c, hairlines #e7e9ee / #f0f2f5, the one green #166534 (text
// #14532d, tint #e6f2ea), amber for "not in Universities". Laptop and light only (answer 44). Joined into shared/chrome.css by
// scripts/build-chrome.js (kept in its own file so the Partners work of others merges cleanly); run build-chrome.js and build-dark.js.
module.exports = ({ L, A }) => {
  const SH = '.bp-sheet-wrap';
  const DL = 'body dialog.p-dialog.cs-dialog';
  const DLI = 'dialog.p-dialog.cs-dialog'; // inside :is(), after the body already named
  const PLEX = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  return `
/* ---- answer 72: the commission structure by intake (commission-structure-page.js) ---- */
${A} body ${SH} .cs-panel .bp-panel-head .cs-upload { flex: none; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; font: 500 13px ${PLEX}; white-space: nowrap; box-shadow: none; }
${L} body ${SH} .cs-panel .bp-panel-head .cs-upload { background: #e6f2ea; border: 0; color: #14532d; }
${L} body ${SH} .cs-panel .bp-panel-head .cs-upload:hover { background: #d4eadc; }
${A} body ${SH} .cs-panel .cs-block { margin: 0 16px 14px; }
${A} body ${SH} .cs-panel .cs-block + .cs-block { padding-top: 14px; }
${L} body ${SH} .cs-panel .cs-block + .cs-block { border-top: 1px solid #f0f2f5; }
${A} body ${SH} .cs-panel .cs-block-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 0 0 8px; }
${A} body ${SH} .cs-panel .cs-block-words { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} body ${SH} .cs-panel .cs-intake-name { font: 600 14px ${PLEX}; }
${L} body ${SH} .cs-panel .cs-intake-name { color: #16181d; }
${A} body ${SH} .cs-panel .cs-meta { font: 400 12px ${PLEX}; }
${L} body ${SH} .cs-panel .cs-meta { color: #69707c; }
${A} body ${SH} .cs-panel .cs-block-acts { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
${A} body ${SH} .cs-panel .cs-block-acts .btn { height: 30px; min-height: 30px; padding: 0 12px; border-radius: 8px; font: 500 13px ${PLEX}; box-shadow: none; }
${L} body ${SH} .cs-panel .cs-block-acts .btn { background: #fff; border: 1px solid #e7e9ee; color: #14532d; }
${L} body ${SH} .cs-panel .cs-block-acts .btn:hover { background: #e6f2ea; }
${L} body ${SH} .cs-panel .cs-block-acts .cs-remove-intake { color: #b42318; }
${L} body ${SH} .cs-panel .cs-block-acts .cs-remove-intake:hover { background: #fef3f2; }
${A} body ${SH} .cs-panel .cs-pdf { max-width: 230px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 500 13px ${PLEX}; }
${L} body ${SH} .cs-panel .cs-pdf { color: #14532d; }
${A} body ${SH} .cs-panel .cs-find { width: 100%; height: 34px; min-height: 34px; margin: 0 0 8px; padding: 0 12px; box-sizing: border-box; border-radius: 8px; font: 400 13px ${PLEX}; box-shadow: none; }
${L} body ${SH} .cs-panel .cs-find { border: 1px solid #e7e9ee; background: #fff; color: #16181d; }
${L} body ${SH} .cs-panel .cs-find:focus { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${A} body ${SH} .cs-panel .cs-none { margin: 4px 0 0; font: 400 13px ${PLEX}; }
${L} body ${SH} .cs-panel .cs-none { color: #69707c; }
/* The saved table: compact rows, a hairline between them, the header row grey; the commission in semi-bold. */
${A} body :is(${SH} .cs-panel, ${DLI}) .cs-table { width: 100%; border-collapse: collapse; table-layout: auto; font: 400 13px/1.35 ${PLEX}; }
${A} body :is(${SH} .cs-panel, ${DLI}) .cs-table :is(th, td) { padding: 7px 8px; text-align: left; vertical-align: top; overflow-wrap: anywhere; }
${A} body :is(${SH} .cs-panel, ${DLI}) .cs-table th { font-size: 12px; font-weight: 500; white-space: nowrap; }
${L} body :is(${SH} .cs-panel, ${DLI}) .cs-table th { background: #fafbfc; color: #69707c; border-bottom: 1px solid #e7e9ee; }
${L} body :is(${SH} .cs-panel, ${DLI}) .cs-table td { color: #16181d; border-bottom: 1px solid #f0f2f5; background: #fff; }
${A} body ${SH} .cs-panel .cs-table td.cs-c { font-weight: 600; white-space: nowrap; }
${A} body ${SH} .cs-panel .cs-table td.cs-c .cs-com-text.is-tiers { white-space: normal; font-weight: 500; }
${A} body ${SH} .cs-panel .cs-table td.cs-l { white-space: nowrap; }
${L} body ${SH} .cs-panel .cs-table td.cs-n { color: #3d434d; }
${A} body ${SH} .cs-panel .cs-table td.cs-u { min-width: 150px; }
${A} body :is(${SH} .cs-panel, ${DLI}) .cs-mark { display: inline-block; margin: 2px 0 0 6px; padding: 0 6px; border-radius: 6px; font: 500 11px/18px ${PLEX}; white-space: nowrap; vertical-align: 1px; }
${L} body :is(${SH} .cs-panel, ${DLI}) .cs-mark { background: #fef6e7; color: #8a4b0c; }
${A} ${DL} .cs-mark { display: block; width: max-content; margin: 3px 0 0; }
${A} body :is(${SH} .cs-panel, ${DLI}) [hidden] { display: none; }

/* The windows: the choice of intake and PDF, then the table to check (wide, the body scrolls, Save and Cancel stay in sight). */
${A} body dialog.p-dialog.cs-dialog:not(.cs-pick) { width: min(1040px, calc(100vw - 32px)); max-width: none; }
${A} body dialog.p-dialog.cs-dialog.cs-pick { width: min(520px, calc(100vw - 32px)); }
${A} ${DL} .cs-notice { margin: 0 0 12px; font: 400 13px/1.45 ${PLEX}; }
${L} ${DL} .cs-notice { color: #3d434d; }
${A} ${DL} .cs-notice.is-warn { padding: 10px 12px; border-radius: 10px; font-weight: 500; }
${L} ${DL} .cs-notice.is-warn { background: #fef6e7; color: #8a4b0c; border: 1px solid #f6dfb5; }
${A} ${DL} :is(.cs-unmatched, .cs-replaces) { margin: -4px 0 12px; font: 500 12px/1.4 ${PLEX}; }
${L} ${DL} :is(.cs-unmatched, .cs-replaces) { color: #8a4b0c; }
${A} ${DL} :is(.cs-unmatched, .cs-replaces)[hidden] { display: none; }
${A} ${DL} .cs-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin: 0 0 12px; }
${A} ${DL} .cs-what { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${DL} .cs-partner { font: 600 15px ${PLEX}; }
${L} ${DL} .cs-partner { color: #16181d; }
${A} ${DL} .cs-file { font: 400 12px ${PLEX}; overflow-wrap: anywhere; }
${L} ${DL} .cs-file { color: #69707c; }
${A} ${DL} .cs-intake { width: 220px; margin: 0; }
${A} ${DL} .cs-table-wrap { max-height: min(52vh, 460px); overflow: auto; border-radius: 10px; }
${L} ${DL} .cs-table-wrap { border: 1px solid #e7e9ee; }
${A} ${DL} .cs-table th { position: sticky; top: 0; z-index: 1; }
${A} ${DL} .cs-table :is(th, td) { padding: 6px 6px; }
${A} ${DL} .cs-table :is(th, td):first-child { padding-left: 10px; }
${A} ${DL} .cs-table th:nth-child(1) { width: 28%; }
${A} ${DL} .cs-table th:nth-child(2) { width: 17%; }
${A} ${DL} .cs-table th:nth-child(3) { width: 21%; }
${A} ${DL} .cs-table th:nth-child(5) { width: 34px; }
${A} ${DL} .cs-table tr.is-unmatched td:first-child { box-shadow: inset 3px 0 0 #f0b45b; }
${A} ${DL} .cs-table input.cs-in { width: 100%; height: 32px; min-height: 32px; padding: 0 8px; box-sizing: border-box; border-radius: 8px; font: 400 13px ${PLEX}; box-shadow: none; }
${L} ${DL} .cs-table input.cs-in { border: 1px solid #e7e9ee; background: #fff; color: #16181d; }
${L} ${DL} .cs-table input.cs-in:hover { border-color: #c4c9d1; }
${L} ${DL} .cs-table input.cs-in:focus { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${L} ${DL} .cs-table input.cs-in.is-wrong { border-color: #b42318; }
${A} ${DL} .cs-table input.cs-com { font-weight: 600; }
${A} ${DL} .cs-kind { display: block; margin: 3px 0 0 2px; font: 400 11px/14px ${PLEX}; }
${L} ${DL} .cs-kind { color: #69707c; }
${A} ${DL} .cs-remove { display: inline-grid; place-items: center; width: 28px; height: 28px; min-height: 28px; margin: 2px 0 0; padding: 0; border: 0; border-radius: 8px; background: none; box-shadow: none; cursor: pointer; }
${A} ${DL} .cs-remove svg { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; }
${L} ${DL} .cs-remove { color: #69707c; }
${L} ${DL} .cs-remove:hover { background: #fef3f2; color: #b42318; }
${A} ${DL} .cs-tools { display: flex; gap: 8px; margin: 10px 0 0; }
${A} ${DL} .cs-tools .cs-add { height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; font: 500 13px ${PLEX}; box-shadow: none; }
${L} ${DL} .cs-tools .cs-add { background: #e6f2ea; border: 0; color: #14532d; }
${L} ${DL} .cs-tools .cs-add:hover { background: #d4eadc; }
${A} ${DL} .cs-extra { margin: 12px 0 0; font: 400 13px/1.45 ${PLEX}; }
${A} ${DL} .cs-extra summary { cursor: pointer; font-weight: 500; }
${L} ${DL} .cs-extra summary { color: #3d434d; }
${A} ${DL} .cs-extra ul { margin: 8px 0 0; padding: 0; list-style: none; max-height: 160px; overflow: auto; }
${A} ${DL} .cs-extra li { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; padding: 5px 0; }
${L} ${DL} .cs-extra li { border-bottom: 1px solid #f0f2f5; color: #3d434d; }
${A} ${DL} .cs-extra-add { flex: none; padding: 0; border: 0; background: none; font: 500 12px ${PLEX}; cursor: pointer; box-shadow: none; min-height: 0; height: auto; }
${L} ${DL} .cs-extra-add { color: #14532d; }
${A} ${DL} .p-msg:empty { display: none; }
`;
};
