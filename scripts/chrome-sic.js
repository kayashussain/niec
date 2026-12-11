// The look of Study Info Centre's connection on its partner page (proposed answer 99, sic-connect.js), in the Partners page's own look
// (answer 87, scripts/chrome-partners-ab.js): IBM Plex Sans, ink #16181d, muted #6b717c, the one green #14532d with its tint #e8f3ec,
// amber #b45309 for what waits, red #b42318 for a fault. Laptop and light only (answer 44). Joined into shared/chrome.css by
// scripts/build-chrome.js after the Partners look; run build-chrome.js and build-dark.js after a change.
module.exports = ({ L, A }) => {
  const X = 'body:not(#pa0):not(#pa1)';
  const S = `${X} main.bp-page .sic-connect`;
  const PLEX = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
  return `
/* ---- proposed answer 99: Study Info Centre's connection (sic-connect.js) ---- */
${A} ${S} .sic-body { display: flex; flex-direction: column; align-items: flex-start; gap: 8px; font-family: ${PLEX}; }
${A} ${S} .sic-pill { display: inline-flex; align-items: center; height: 24px; padding: 0 10px; border-radius: 999px; font: 500 12px ${PLEX}; }
${L} ${S} .sic-pill.is-connected { background: #e8f3ec; color: #14532d; }
${L} ${S} .sic-pill.is-code { background: #fdf3e7; color: #b45309; }
${L} ${S} .sic-pill.is-off { background: #f0f1f4; color: #5b616b; }
${A} ${S} .sic-line { margin: 0; max-width: 760px; font: 400 14px/1.5 ${PLEX}; }
${L} ${S} .sic-line { color: #16181d; }
${L} ${S} .sic-muted { color: #6b717c; }
${A} ${S} .sic-strong { font-weight: 600; }
${L} ${S} .sic-warn { color: #b45309; }
${A} ${S} .sic-actions { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 10px; margin-top: 4px; }
${A} ${S} .sic-code-row .p-field { margin: 0; width: 180px; }
${A} ${S} input.sic-code { font: 500 18px/1 ui-monospace, "IBM Plex Mono", Consolas, monospace; letter-spacing: .3em; text-transform: uppercase; }
${A} ${S} .sic-msg { margin: 10px 16px 0; max-width: 760px; font: 400 14px/1.5 ${PLEX}; }
${L} ${S} .sic-msg { color: #14532d; }
${L} ${S} .sic-msg.is-bad { color: #b42318; }
`;
};
