// Builds shared/chrome.css: the Chrome look of the Mock Team and the Application Team (the owner approved both designs on 3 Dec 2026).
//
//   node scripts/build-chrome.js
//
// The Mock Team keeps every page, menu, tab, list and button where it is; only the look changes, to the look of Google Chrome's own
// pages (Google's Material design): Google Sans for titles, menus, tabs and buttons, Roboto for reading text, the frame #f8fafd, white
// cards with a soft shadow, Google blue #0b57d0, pale blue #d3e3fd for "chosen", hairlines #e1e3e1, fields outlined #747775.
//
// Nothing is restyled by hand page by page, so no corner is left in the old look: this script reads every style file the portal has
// (the same list as scripts/build-dark.js, and the style blocks inside pages) and writes, for every rule, the same rule for
// html.app-chrome with its colours, fonts, weights, letter spacing, corners and shadows moved into the Chrome look. Every
// declaration of those properties is written again (also the ones that do not change), so which rule wins stays exactly as in the
// light look. A short hand-written part at the end gives the few things only Chrome has (the pill menu, the underlined tabs, the
// 28px windows, the dark snackbar). Change a light style, run this again (and build-dark.js), and the Chrome look follows.
//
// Two layers, so dark mode stays Google's dark theme (dark.css, already the dark look of Chrome):
//   colours        html.app-chrome:not([data-theme="dark"]) ...   only in light mode
//   type and shape html.app-chrome ...                             in light and dark mode
// header.js adds the sheet and the class only for a person whose own team is the Mock Team (NiecApple.on('mock')), the Application
// Team (NiecApple.on()) or a branch (NiecApple.on('branch'), and 'today' on its Today page); Admin, the Manager and the Follow-up Team
// keep the Apple look. This script also writes
// the sheet's fingerprint into shared/header.js (CHROME_VERSION).
'use strict';
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const D = require('./build-dark');

const root = path.join(__dirname, '..');
const { parseColor, toHsl, fromHsl, out, COLOR_RE, splitTop } = D;

// ---------- the Chrome palette ----------
const C = {
  frame: '#f8fafd', card: '#ffffff', tint: '#f0f4f9', control: '#e9eef6', controlHover: '#dde3ea',
  ink: '#1f1f1f', ink2: '#444746', ink3: '#5e5e5e',
  hair: '#e1e3e1', outlineVariant: '#c4c7c5', outline: '#747775',
  blue: '#0b57d0', blueDark: '#0842a0', blueC: '#d3e3fd', blueLight: '#ecf3fe', blueMid: '#a8c7fa',
};
// Exact neutrals of the light look, each moved to its Chrome step (page, card, tint, control).
const BG = new Map([
  ['#ffffff', C.card], ['#fefefe', C.card], ['#fdfdfd', C.card], ['#f7f7f7', C.card], ['#f3f3f3', C.card],
  ['#fbfbfd', C.frame], ['#fafafc', C.frame], ['#fafafa', C.frame], ['#f9f9fb', C.frame], ['#f5f5f7', C.frame], ['#f5f5f5', C.frame],
  ['#f4f4f6', C.frame], ['#f2f2f5', C.frame], ['#ececec', C.frame], ['#e6e6e6', C.frame],
  ['#f2f2f2', C.tint], ['#f0f0f3', C.tint], ['#f0f0f2', C.tint], ['#efeff4', C.tint], ['#f0f1f5', C.tint], ['#eeeef0', C.tint], ['#efeff2', C.tint],
  ['#ebebf0', C.control], ['#e8e8ed', C.control], ['#e5e5ea', C.control], ['#e3e3e8', C.control], ['#e2e2e2', C.control],
  ['#dcdce1', C.controlHover], ['#dcdce2', C.controlHover], ['#dcdcdc', C.controlHover], ['#d2d2d7', C.controlHover],
]);
// Google's colours for words, fills, pale fills and lines, by the hue of the light colour.
const FAM = {
  red: { text: '#b3261e', fill: '#b3261e', pale: '#fce8e6', mid: '#f9dedc', line: '#f2b8b5' },
  orange: { text: '#a04100', fill: '#e8710a', pale: '#feefe3', mid: '#ffdbcb', line: '#fdc69c' },
  yellow: { text: '#7c5800', fill: '#f9ab00', pale: '#fef7e0', mid: '#feefc3', line: '#fde293' },
  green: { text: '#146c2e', fill: '#188038', pale: '#e6f4ea', mid: '#c4eed0', line: '#a8dab5' },
  teal: { text: '#00696f', fill: '#007b83', pale: '#e4f7fb', mid: '#c2eef4', line: '#9ad8e2' },
  blue: { text: C.blue, fill: C.blue, pale: C.blueLight, mid: C.blueC, line: C.blueMid },
  purple: { text: '#681da8', fill: '#8430ce', pale: '#f3e8fd', mid: '#e9d2fd', line: '#d7aefb' },
  pink: { text: '#b80672', fill: '#d01884', pale: '#fde7f3', mid: '#fdcfe8', line: '#fba9d6' },
};
const family = (h) => {
  if (h < 0.035 || h >= 0.94) return FAM.red;
  if (h < 0.095) return FAM.orange;
  if (h < 0.19) return FAM.yellow;
  if (h < 0.46) return FAM.green;
  if (h < 0.53) return FAM.teal;
  if (h < 0.72) return FAM.blue;
  if (h < 0.84) return FAM.purple;
  return FAM.pink;
};
const hexOf = (c) => `#${[c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
const withAlpha = (hex, a) => out(parseColor(hex), a);

// kind: 'bg' | 'text' | 'border'; ctx.keepText: white or coloured words on a coloured fill keep their colour.
function mapColor(c, kind, ctx = {}) {
  const hsl = toHsl(c);
  // a variable with no telling name: a light grey, or any pale colour (a row hover, a focus tint, a track), is a fill
  if (kind === 'auto') kind = (hsl.s < 0.14 && hsl.l >= 0.6) || hsl.l >= 0.75 ? 'bg' : 'text';
  const neutral = hsl.s < 0.14 || Math.max(c.r, c.g, c.b) - Math.min(c.r, c.g, c.b) <= 8;
  const key = hexOf(c);
  if (neutral) {
    // a near-solid dark surface (a tooltip, a snackbar): Chrome's inverse surface, #303030
    if (kind === 'bg' && hsl.l <= 0.13 && c.a >= 0.6 && c.a < 0.995) return withAlpha('#303030', c.a);
    // a black wash (hover, press, scrim) becomes Google's grey state layer, the same strength
    if (c.r <= 30 && c.g <= 30 && c.b <= 30 && c.a < 0.995) return kind === 'text' ? withAlpha(C.ink, c.a) : `rgba(68, 71, 70, ${+c.a.toFixed(3)})`;
    if (c.r >= 250 && c.g >= 250 && c.b >= 250 && c.a < 0.995) return out(c, c.a); // a white wash stays
    if (kind === 'bg') {
      if (BG.has(key)) return withAlpha(BG.get(key), c.a);
      if (hsl.l >= 0.985) return withAlpha(C.card, c.a);
      if (hsl.l >= 0.9) return out(fromHsl({ h: 0.594, s: 0.45, l: hsl.l }), c.a); // other light greys: the same lightness, Chrome's blue-grey
      if (hsl.l >= 0.6) return out(fromHsl({ h: 0.594, s: 0.12, l: hsl.l }), c.a);
      if (hsl.l <= 0.12) return withAlpha(C.blue, c.a); // a black "chosen" pill (All filters, a chosen filter): Chrome shows the chosen one in its blue
      if (hsl.l <= 0.25) return withAlpha('#303030', c.a); // a dark grey bar: Chrome's snackbar grey
      return withAlpha(hsl.l >= 0.4 ? C.outline : C.ink2, c.a); // a grey dot or bar: Chrome's greys
    }
    if (kind === 'border') {
      if (hsl.l >= 0.995) return out(c, c.a); // a white line stays white
      if (ctx.field) return withAlpha(hsl.l >= 0.86 ? C.outlineVariant : C.outline, c.a); // a text field: Material's outline
      // everything else (cards, panels, rows, chips): Chrome's hairline, or its outline-variant where the line was strong
      return withAlpha(hsl.l >= 0.86 ? C.hair : C.outlineVariant, c.a);
    }
    // words
    if (hsl.l >= 0.97) return out(c, c.a); // white words stay white
    if (ctx.keepText) return out(c, c.a);
    if (hsl.l <= 0.16) return withAlpha(C.ink, c.a);
    if (hsl.l <= 0.5) return withAlpha(C.ink2, c.a);
    if (hsl.l <= 0.75) return withAlpha(C.ink3, c.a);
    return withAlpha(C.outlineVariant, c.a); // a very light grey mark (a chevron, a faint word): Chrome's outline grey
  }
  // a see-through, very dark tinted fill is a scrim behind a pop-up (the quick search, the card drawer): Chrome's scrim is neutral
  // (a faint one, under 20%, is a hover: Google's grey state layer)
  if (kind === 'bg' && hsl.l <= 0.2 && c.a < 0.9) return `rgba(${c.a < 0.2 ? '68, 71, 70' : '0, 0, 0'}, ${+c.a.toFixed(3)})`;
  const f = family(hsl.h);
  if (kind === 'text') {
    if (ctx.keepText && hsl.l >= 0.9) return out(c, c.a);
    if (hsl.l >= 0.75) return withAlpha(f.line, c.a); // pale words, made for a dark fill (a tooltip, a coloured bar)
    return withAlpha(f === FAM.blue && hsl.l < 0.3 ? C.blueDark : f.text, c.a);
  }
  if (kind === 'bg') {
    if (c.a < 0.5) return withAlpha(f.fill, c.a); // a tint: Google's colour, the same strength
    if (hsl.l >= 0.95) return withAlpha(f.pale, c.a);
    if (hsl.l >= 0.8) return withAlpha(f.mid, c.a);
    if (hsl.l >= 0.62) return withAlpha(f.line, c.a);
    if (f === FAM.blue && hsl.l < 0.4) return withAlpha(C.blueDark, c.a); // the pressed and hover blue
    return withAlpha(f.fill, c.a);
  }
  if (hsl.l >= 0.7) return withAlpha(f.line, c.a);
  return withAlpha(f.fill, c.a);
}

// Apple's soft two-colour fills (a grey or blue gradient on an avatar or a button) become one flat colour: Chrome draws no gradients.
// Only plain two-stop gradients go; ones that draw something (a progress bar, a fade, an arrow) stay.
const GRAD2 = /linear-gradient\(\s*(?:-?\d+deg|to [a-z ]+)\s*,\s*(#[0-9a-fA-F]{3,8}|rgba?\([^()]*\))\s*,\s*(#[0-9a-fA-F]{3,8}|rgba?\([^()]*\))\s*\)/g;
function flatten(value) {
  return value.replace(GRAD2, (m, a, b) => {
    const ca = parseColor(a); const cb = parseColor(b);
    if (!ca || !cb || ca.a < 0.995 || cb.a < 0.995) return m;
    const ha = toHsl(ca); const hb = toHsl(cb);
    const neutral = ha.s < 0.14 && hb.s < 0.14;
    const pick = neutral ? (ha.l >= hb.l ? a : b) : (ha.l <= hb.l ? a : b); // greys: the lighter; colours: the deeper
    return `linear-gradient(${pick}, ${pick})`;
  });
}
function mapColors(value, kind, ctx) {
  if (kind === 'bg') value = flatten(value);
  const keep = [];
  const masked = value.replace(/url\((?:[^()"']|"[^"]*"|'[^']*')*\)|"[^"]*"|'[^']*'/g, (m) => { keep.push(m); return `\u0001${keep.length - 1}\u0001`; });
  const changed = masked.replace(COLOR_RE, (tok) => { const c = parseColor(tok); return c ? mapColor(c, kind, ctx) : tok; });
  return changed.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[+i]);
}

// ---------- type and shape ----------
const SANS = 'var(--cr-font)';
const MONO = /mono|courier|consolas|menlo/i;
function mapFontFamily(v) { return MONO.test(v) || /^(inherit|initial|unset)$/.test(v.trim()) ? v : SANS; }
function mapFontShorthand(v) {
  if (MONO.test(v) || /^(inherit|initial|unset)$/.test(v.trim())) return v;
  // the family is everything after the size (and its line height): "600 15px/1.4 var(--font, system-ui)" keeps "600 15px/1.4"
  const m = /^(.*?(?:^|\s)(?:\d*\.?\d+(?:px|em|rem|%|pt)|xx-small|x-small|small|medium|large|x-large|xx-large|smaller|larger)(?:\s*\/\s*[^\s]+)?)\s+\S[\s\S]*$/.exec(v.trim());
  let res = m ? `${m[1]} ${SANS}` : v;
  res = res.replace(/(^|\s)(600|650|700|800|900|bold)(?=\s)/, '$1500').replace(/(^|\s)450(?=\s)/, '$1400').replace(/(^|\s)550(?=\s)/, '$1500');
  return res;
}
function mapWeight(v) {
  const t = v.trim();
  if (/^(bold|bolder|600|650|700|750|800|900)$/.test(t)) return '500';
  if (t === '550') return '500';
  if (t === '450') return '400';
  return v;
}
function mapSpacing(v, rule) {
  const t = v.trim();
  if (/^-/.test(t)) return '0'; // Apple's tight tracking: Chrome sets type with none
  if (rule.decls.some((d) => d.prop === 'text-transform' && /uppercase/.test(d.value))) return '.1px';
  return v;
}
function mapTransform(v) { return /uppercase/.test(v) ? 'none' : v; } // Material writes labels in sentence case
function mapRadius(v) {
  return v.replace(/(-?\d*\.?\d+)px/g, (m, n) => {
    const x = parseFloat(n);
    if (x >= 100) return m; // a pill stays a pill
    if (x >= 22) return '16px';
    if (x >= 16) return '12px';
    if (x >= 9) return '8px';
    if (x >= 5 && x !== 6) return '8px'; // 5px and 7px: Chrome's small corner
    return m;
  });
}
const ELEV1 = '0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15)';
const ELEV3 = '0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3)';
function mapShadow(v) {
  const t = v.trim();
  if (/^(none|inherit|initial|unset)$/.test(t) || /var\(/.test(t)) return v;
  const layers = splitTop(t, ',').map((s) => s.trim());
  if (layers.some((l) => /\binset\b/.test(l))) return mapColors(v, 'border', { field: true }); // a ring drawn inside a field: its colour only
  let big = false; let any = false;
  layers.forEach((l) => {
    const nums = (l.replace(COLOR_RE, '').match(/-?\d*\.?\d+(px)?/g) || []).map(parseFloat);
    const c = (l.match(COLOR_RE) || [])[0]; COLOR_RE.lastIndex = 0;
    const col = c ? parseColor(c) : null;
    if (col && col.a === 0) return;
    any = true;
    if ((nums[2] || 0) >= 30 || (nums[1] || 0) >= 14) big = true;
  });
  if (!any) return v;
  // a thin outline drawn as a shadow (0 0 0 1px) keeps its shape
  if (layers.length === 1 && /^0(px)? 0(px)? 0(px)? \d/.test(layers[0])) return mapColors(v, 'border', {});
  return big ? ELEV3 : ELEV1;
}

// ---------- which properties ----------
const BG_PROPS = /^(background|background-color|background-image)$/;
const BORDER_PROPS = /^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?(-color)?|outline(-color)?|column-rule(-color)?|text-decoration-color)$/;
const TEXT_PROPS = /^(color|caret-color|accent-color|-webkit-text-fill-color|scrollbar-color)$/;
const DRAW_PROPS = /^(fill|stroke)$/; // lines and shapes drawn in SVG: greys as lines, colours as fills
const SHAPE_PROPS = /^(border(-(top|bottom)-(left|right)|-(start|end)-(start|end))?-radius)$/;
const looksShadow = (v) => /\d(px)?\s+-?\d/.test(v) && (COLOR_RE.test(v) || /\binset\b/.test(v));
// The parts of the shorthands written above (border, outline, background, font). A rule that sets only one of them (border-width: 0,
// font-size: 15px) must be written again too, or a lower rule's shorthand written here would undo it.
const KEEP_COLOR = /^(border(-(top|right|bottom|left|block|inline)(-(start|end))?)?-(width|style)|outline-(width|style)|background-(position(-[xy])?|size|repeat|clip|origin|attachment|blend-mode))$/;
const KEEP_SHAPE = /^(font-(size|style|variant|stretch|feature-settings|optical-sizing)|line-height)$/;
function plan(prop, value, rule) {
  COLOR_RE.lastIndex = 0;
  if (prop === 'letter-spacing') return { layer: 'shape', v: mapSpacing(value, rule) };
  // a variable that holds a tracking (--tight: -.02em) goes to none as well
  if (/^--/.test(prop) && /track|spacing|letter|kern|tight/i.test(prop) && /^\s*-\d*\.?\d+(em|px|rem)\s*$/.test(value)) return { layer: 'shape', v: '0' };
  if (KEEP_COLOR.test(prop)) return { layer: 'color', kind: null };
  if (KEEP_SHAPE.test(prop)) return { layer: 'shape', v: value };
  if (prop === 'box-shadow' || prop === 'text-shadow') return { layer: 'shape', v: prop === 'box-shadow' ? mapShadow(value) : value };
  if (prop === 'font-family') return { layer: 'shape', v: mapFontFamily(value) };
  if (prop === 'font') return { layer: 'shape', v: mapFontShorthand(value) };
  if (prop === 'font-weight') return { layer: 'shape', v: mapWeight(value) };
  if (prop === 'text-transform') return { layer: 'shape', v: mapTransform(value) };
  if (SHAPE_PROPS.test(prop)) return { layer: 'shape', v: mapRadius(value) };
  if (prop === 'backdrop-filter' || prop === '-webkit-backdrop-filter') return { layer: 'shape', v: 'none' };
  if (prop.startsWith('--')) {
    if (/^--font|^--serif|^--brand-serif/.test(prop)) return { layer: 'shape', v: MONO.test(value) ? value : SANS };
    if (/^--r(-|$)|radius/.test(prop) && /px/.test(value) && !COLOR_RE.test(value)) { COLOR_RE.lastIndex = 0; return { layer: 'shape', v: mapRadius(value) }; }
    COLOR_RE.lastIndex = 0;
    if (/(^--sh|shadow|card|elev)/.test(prop) && looksShadow(value)) { COLOR_RE.lastIndex = 0; return { layer: 'shape', v: mapShadow(value) }; }
    COLOR_RE.lastIndex = 0;
    if (!COLOR_RE.test(value)) { COLOR_RE.lastIndex = 0; return null; }
    COLOR_RE.lastIndex = 0;
    let kind = 'auto';
    if (/(border|line|hair|rule|divider|sep|stroke|outline)/.test(prop)) kind = 'border';
    else if (/(text|ink|fg|dim|muted|link|label|color$)/.test(prop)) kind = 'text';
    else if (/(bg|back|panel|surface|soft|fill|chip|btn|tile|row|header|card|wash|tint|canvas|page|side|field|hover)/.test(prop)) kind = 'bg';
    // a "dim" or "muted" variable that holds a very pale colour (--focus-dim: #e8f2fd) is a tint behind something, not words
    if (kind === 'text') { const first = parseColor((value.match(COLOR_RE) || [])[0] || ''); COLOR_RE.lastIndex = 0; if (first && first.a > 0.5 && toHsl(first).l >= 0.9) kind = 'auto'; }
    return { layer: 'color', kind };
  }
  if (BG_PROPS.test(prop)) return { layer: 'color', kind: 'bg' };
  if (BORDER_PROPS.test(prop)) return { layer: 'color', kind: 'border' };
  if (TEXT_PROPS.test(prop)) return { layer: 'color', kind: 'text' };
  if (DRAW_PROPS.test(prop)) return { layer: 'color', kind: 'border' };
  return null;
}

// ---------- selectors ----------
const P_SHAPE = '.app-chrome';
const P_COLOR = '.app-chrome:not([data-theme="dark"])';
function prefix(sel, pre) {
  return splitTop(sel, ',').map((p) => {
    p = p.trim();
    if (/^html\b/.test(p)) return p.replace(/^html/, `html${pre}`);
    if (/^:root\b/.test(p)) return p.replace(/^:root/, `:root${pre}`);
    return `${pre} ${p}`;
  }).join(', ');
}

function chromeRule(rule) {
  const bgDecl = rule.decls.find((d) => /^(background|background-color)$/.test(d.prop));
  COLOR_RE.lastIndex = 0;
  const bgTok = bgDecl ? (bgDecl.value.replace(/url\([^)]*\)/g, '').match(COLOR_RE) || [])[0] : null;
  COLOR_RE.lastIndex = 0;
  const bg = bgTok ? parseColor(bgTok) : null;
  const bgH = bg ? toHsl(bg) : null;
  const keepText = Boolean(bg && bg.a > 0.5 && ((bgH.s >= 0.25 && bgH.l < 0.78) || bgH.l <= 0.3));
  const field = /(^|[\s>+~(,])(input|select|textarea)\b|\.(p-input|field|ui-input|td-search-input)\b/.test(rule.selector);
  const color = []; const shape = [];
  rule.decls.forEach((d) => {
    const pl = plan(d.prop, d.value, rule);
    if (!pl) return;
    const imp = d.important ? ' !important' : '';
    if (pl.layer === 'shape') { shape.push(`  ${d.prop}: ${pl.v}${imp};`); return; }
    COLOR_RE.lastIndex = 0;
    const has = COLOR_RE.test(d.value); COLOR_RE.lastIndex = 0;
    // every colour declaration is written again, so the rule that wins in the light look also wins here
    color.push(`  ${d.prop}: ${has && pl.kind ? mapColors(d.value, pl.kind, { keepText, field }) : d.value}${imp};`);
  });
  let s = '';
  if (color.length) s += `${prefix(rule.selector, P_COLOR)} {\n${color.join('\n')}\n}\n`;
  if (shape.length) s += `${prefix(rule.selector, P_SHAPE)} {\n${shape.join('\n')}\n}\n`;
  return s;
}
function chromeNodes(nodes) {
  let s = '';
  nodes.forEach((nd) => {
    if (nd.type === 'rule') s += chromeRule(nd);
    else { const inner = chromeNodes(nd.nodes); if (inner) s += `${nd.prelude} {\n${inner}}\n`; }
  });
  return s;
}

const HEAD = `/* The Chrome look of the Mock Team: written by scripts/build-chrome.js from the light style files. Do not edit by hand: change the
   light look (or the hand-written part in scripts/build-chrome.js) and run "node scripts/build-chrome.js" again. Loaded by
   shared/header.js only for a person whose own team is the Mock Team. */
@font-face { font-family: "Google Sans"; font-style: normal; font-weight: 400 700; font-display: swap; src: url("/fonts/google-sans-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Google Sans"; font-style: normal; font-weight: 400 700; font-display: swap; src: url("/fonts/google-sans-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF; }
@font-face { font-family: "Roboto"; font-style: normal; font-weight: 100 900; font-display: swap; src: url("/fonts/roboto-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "Roboto"; font-style: normal; font-weight: 100 900; font-display: swap; src: url("/fonts/roboto-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF; }
html.app-chrome { --cr-font: Roboto, "Segoe UI", Arial, sans-serif; --cr-title: "Google Sans", Roboto, "Segoe UI", Arial, sans-serif; }
html.app-chrome:not([data-theme="dark"]) ::selection { background: #d3e3fd; color: #041e49; }
`;

// The few things only Chrome has. Written once here, with the same two prefixes; they come last, so they win where they meet a
// generated rule of the same strength (each says !important only where the light look itself uses !important on that property).
const HAND = `
/* ---- the Chrome touches (hand-written in scripts/build-chrome.js) ---- */
/* Titles, menus, tabs, buttons and labels in Google Sans; reading text stays Roboto. */
html.app-chrome body :is(h1, h2, h3, h4, .btn, button, .p-tabs > *, .tabs > *, .niec-nav a, .niec-name b, .niec-account-name, label.mt-label, .tdx-name, .tda-gh, .ui-dialog h2, .p-dialog h2, th) { font-family: var(--cr-title); }
html.app-chrome body :is(h1, h2, h3) { font-weight: 400 !important; letter-spacing: 0 !important; }
html.app-chrome body { letter-spacing: .1px; }

/* The side menu: Chrome's settings menu (the frame colour, no glass, each page a 48px pill, the chosen one pale blue). */
html.app-chrome:not([data-theme="dark"]) body .niec-header { background: #f8fafd !important; border-right: 0 !important; box-shadow: none !important; }
html.app-chrome body .niec-header { -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
html.app-chrome:root body .niec-nav a { min-height: 48px; padding: 0 16px 0 18px; border-radius: 24px; font-size: 15px; font-weight: 500; }
html.app-chrome:not([data-theme="dark"]):root body .niec-nav a { color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body .niec-nav a .niec-ico { color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body .niec-nav a:hover { background: rgba(68, 71, 70, .08); color: #1f1f1f; }
html.app-chrome:not([data-theme="dark"]):root body .niec-nav a[aria-current="page"], html.app-chrome:not([data-theme="dark"]):root body .niec-nav a[aria-current="page"]:hover { background: #d3e3fd; color: #041e49; }
html.app-chrome:not([data-theme="dark"]):root body .niec-nav a[aria-current="page"] .niec-ico { color: #041e49; }
html.app-chrome:root body .niec-nav a[aria-current="page"] { font-weight: 700; }
html.app-chrome:root body .niec-account-btn { border-radius: 24px; }

/* Buttons: Material pills, 40px, Google Sans 500. The main one filled blue; the others outlined, words in blue. */
html.app-chrome:root body .btn { border-radius: 20px; font-weight: 500; letter-spacing: .1px; }
html.app-chrome:not([data-theme="dark"]):root body .btn.btn-primary { background: #0b57d0; color: #fff; }
html.app-chrome:not([data-theme="dark"]):root body .btn.btn-primary:hover:not(:disabled) { background: #0842a0; box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
html.app-chrome:not([data-theme="dark"]):root body .btn:not(.btn-primary):not(.btn-danger):not(:disabled) { background: transparent; box-shadow: inset 0 0 0 1px #747775; color: #0b57d0; }
html.app-chrome:not([data-theme="dark"]):root body .btn:not(.btn-primary):not(.btn-danger):hover:not(:disabled) { background: rgba(11, 87, 208, .08); }
html.app-chrome:not([data-theme="dark"]):root body .btn:disabled { background: rgba(31, 31, 31, .12); box-shadow: none; color: rgba(31, 31, 31, .38); }

html.app-chrome:root body :is(input[type="checkbox"], input[type="radio"]) { accent-color: #0b57d0; }
/* The Universities search (What, Where, How far): no blue ring around the box when typing (the owner, 3 Dec 2026: it looked like a
   second box around the field); the box stays as it is, only the caret shows where the typing goes. */
html.app-chrome:root body #usSearch .us-field:focus-within { box-shadow: none; }

/* Tabs: Chrome's underlined tabs (a 3px blue line under the chosen one) in place of grey segmented pills. */
html.app-chrome:root body .p-tabs { gap: 0; padding: 0; border-radius: 0; box-shadow: none; }
html.app-chrome:not([data-theme="dark"]):root body .p-tabs { background: transparent; }
html.app-chrome:root body .p-tabs > :is(button, a) { position: relative; min-height: 48px; padding: 0 20px; border: 0; border-radius: 0; box-shadow: none; font-weight: 500; }
html.app-chrome:not([data-theme="dark"]):root body .p-tabs > :is(button, a) { background: transparent; color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body .p-tabs > :is(button, a):hover { background: rgba(68, 71, 70, .06); }
html.app-chrome:not([data-theme="dark"]):root body .p-tabs > :is(button, a):is([aria-selected="true"], [aria-current], .on, .active) { background: transparent; color: #0b57d0; }
html.app-chrome:root body .p-tabs > :is(button, a):is([aria-selected="true"], [aria-current], .on, .active)::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: currentColor; }
html.app-chrome:root body :is(.p-tabs, .tabs, .sheet-tabs-list, .dd-switch, .ev-pills, .p-seg) > .seg-thumb { display: none; }
/* The other view switches that are tabs (Today's Today / Later / Missing details, the card's tabs). The intakes under All Students are
   segmented buttons (below). */
html.app-chrome:root body :is(.tda-seg, .tabs) { gap: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; }
html.app-chrome:not([data-theme="dark"]):root body :is(.tda-seg, .tabs) { background: transparent; }
html.app-chrome:root body :is(.tda-seg > .tda-view, .tabs > :is(button, a)) { position: relative; min-height: 48px; padding: 0 20px; border: 0; border-radius: 0; box-shadow: none; outline: 0; font-weight: 500; }
html.app-chrome:not([data-theme="dark"]):root body :is(.tda-seg > .tda-view, .tabs > :is(button, a)) { background: transparent; color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body :is(.tda-seg > .tda-view, .tabs > :is(button, a)):hover { background: rgba(68, 71, 70, .06); }
html.app-chrome:not([data-theme="dark"]):root body :is(.tda-seg > .tda-view, .tabs > :is(button, a)):is([aria-selected="true"], [aria-current], .on, .active) { background: transparent; color: #0b57d0; }
html.app-chrome:root body :is(.tda-seg > .tda-view, .tabs > :is(button, a)):is([aria-selected="true"], [aria-current], .on, .active)::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: currentColor; }

/* Choices of one from a few (Yes or No, the kind of a guideline, the filters of a list): Material's segmented buttons, outlined,
   the chosen one pale blue. */
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) { gap: 0; padding: 0; border: 1px solid #747775; border-radius: 20px; box-shadow: none; overflow: hidden; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) { background: transparent; }
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label) { min-height: 40px; margin: 0; border: 0; border-left: 1px solid #747775; border-radius: 0; box-shadow: none; font-weight: 500; }
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label):first-child, html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > .seg-thumb + :is(button, a, label) { border-left: 0; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label) { background: transparent; color: #1f1f1f; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label):hover { background: rgba(68, 71, 70, .08); }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label):is([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], .on, .is-on, .active) { background: #d3e3fd; color: #041e49; }

/* Filter chips (Today's All, Mock interview, Feedback ...): Material's filter chips, 32px, 8px corners, the chosen one pale blue. */
html.app-chrome:root body .tda-pill { min-height: 32px; padding: 0 12px; border-radius: 8px; outline: 0; box-shadow: none; font-family: var(--cr-title); font-weight: 500; font-size: 14px; }
html.app-chrome:not([data-theme="dark"]):root body .tda-pill { border: 1px solid #c4c7c5; background: transparent; color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body .tda-pill:hover { background: rgba(68, 71, 70, .08); }
html.app-chrome:not([data-theme="dark"]):root body .tda-pill[aria-selected="true"] { border-color: #d3e3fd; background: #d3e3fd; color: #041e49; }

/* Cards and panels: Chrome draws them with a shadow only, never an outline. */
html.app-chrome:root body :is(.p-card, .tda-panel, .tda-clear, .lg-box, .fd-card, .ig-card, .uc-card, .td-tile, .tda-tile, .tda-stat) { border-color: transparent; }

/* Cards: white, 12px corners, Google's first shadow, no outline. */
html.app-chrome:root body #page.mt-page :is(.p-card, section.p-card) { border-radius: 12px; }

/* Windows: 28px corners, Google's raised shadow over a grey scrim. */
html.app-chrome:root body :is(dialog.p-dialog, dialog.ui-dialog) { border-radius: 28px; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); }
html.app-chrome:root body :is(dialog.p-dialog, dialog.ui-dialog)::backdrop { background: rgba(0, 0, 0, .32); -webkit-backdrop-filter: none; backdrop-filter: none; }
html.app-chrome:root body dialog.ui-dialog button { border-radius: 20px; }

/* Messages: Chrome's snackbar, dark at the bottom, 4px corners. */
html.app-chrome:root body .ui-toast { border-radius: 4px; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); font-family: var(--cr-font); }
html.app-chrome:not([data-theme="dark"]):root body .ui-toast { background: #303030; color: #f2f2f2; }
/* the words, the action and the close button of a message: light on Chrome's dark snackbar (dark on its light one in the dark look) */
html.app-chrome:not([data-theme="dark"]):root body .ui-toast .ui-toast-text { color: #f2f2f2; }
html.app-chrome:not([data-theme="dark"]):root body .ui-toast .ui-toast-action { border: 0; background: transparent; color: #a8c7fa; box-shadow: none; }
html.app-chrome:not([data-theme="dark"]):root body .ui-toast button:not(.ui-toast-action) { background: transparent; color: #c4c7c5; }
html.app-chrome:not([data-theme="dark"]):root body .ui-toast button:hover { background: rgba(255, 255, 255, .08); }
html.app-chrome[data-theme="dark"]:root body .ui-toast { background: #e3e3e3; color: #303030; }
html.app-chrome[data-theme="dark"]:root body .ui-toast .ui-toast-text { color: #303030; }
html.app-chrome[data-theme="dark"]:root body .ui-toast .ui-toast-action { border: 0; background: transparent; color: #0b57d0; box-shadow: none; }
html.app-chrome[data-theme="dark"]:root body .ui-toast button:not(.ui-toast-action) { background: transparent; color: #444746; }
html.app-chrome[data-theme="dark"]:root body .ui-toast button:hover { background: rgba(0, 0, 0, .08); }

/* The ready / not ready mark of Your email, Your signature and Your WhatsApp: a small badge on the icon's corner, as on Bookings > Setup,
   also on "Your email and signature" (the same rows outside Bookings, where the old look left a big circle over the icon). */
html.app-chrome:root body .ss-ico .ss-dot { position: absolute; right: -5px; bottom: -5px; width: 18px; height: 18px; border: 2px solid #ffffff; font-size: 10px; color: #ffffff; }
html.app-chrome:root body .ss-ico .ss-dot.is-ok { background: #188038; }
html.app-chrome:root body .ss-ico .ss-dot.is-bad { background: #b06000; }
html.app-chrome:root body .ss-ico .ss-dot.is-soft { background: #747775; }
html.app-chrome[data-theme="dark"]:root body .ss-ico .ss-dot { border-color: #292a2d; color: #1f1f1f; }
html.app-chrome[data-theme="dark"]:root body .ss-ico .ss-dot.is-ok { background: #6dd58c; }
html.app-chrome[data-theme="dark"]:root body .ss-ico .ss-dot.is-bad { background: #fcad70; }
html.app-chrome[data-theme="dark"]:root body .ss-ico .ss-dot.is-soft { background: #c4c7c5; }

/* Dark mode keeps Google's dark theme (dark.css); only Chrome's own pieces get their dark colours. */
html.app-chrome[data-theme="dark"]:root body .niec-nav a[aria-current="page"], html.app-chrome[data-theme="dark"]:root body .niec-nav a[aria-current="page"]:hover { background: #004a77; color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body .niec-nav a[aria-current="page"] .niec-ico { color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body :is(.p-tabs, .tda-seg, .tabs) { background: transparent; }
html.app-chrome[data-theme="dark"]:root body :is(.p-tabs > :is(button, a), .tda-seg > .tda-view, .tabs > :is(button, a)) { background: transparent; color: #c4c7c5; }
html.app-chrome[data-theme="dark"]:root body :is(.p-tabs > :is(button, a), .tda-seg > .tda-view, .tabs > :is(button, a)):is([aria-selected="true"], [aria-current], .on, .active) { background: transparent; color: #a8c7fa; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) { border-color: #8e918f; background: transparent; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label) { border-left-color: #8e918f; background: transparent; color: #e3e3e3; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label):first-child { border-left-color: transparent; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os) > :is(button, a, label):is([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], .on, .is-on, .active) { background: #004a77; color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body .tda-pill { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
html.app-chrome[data-theme="dark"]:root body .tda-pill[aria-selected="true"] { border-color: #004a77; background: #004a77; color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body :is(.fly-pal-back, .p-drawer-back) { background: rgba(0, 0, 0, .6); }
/* a chosen item in a list (a section of All filters, a University in Interview guidelines) and the All filters button: Chrome's tonal blue */
html.app-chrome:not([data-theme="dark"]):root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all), html.app-chrome:not([data-theme="dark"]):root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all):hover { background: #d3e3fd; color: #041e49; }
html.app-chrome:not([data-theme="dark"]):root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all) :is(span, b, small, strong, em, svg) { color: #041e49; }
html.app-chrome[data-theme="dark"]:root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all), html.app-chrome[data-theme="dark"]:root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all):hover { background: #004a77; color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body :is(.us-tab.is-on, .ig-uni.is-on, .us-all) :is(span, b, small, strong, em, svg) { color: #c2e7ff; }
/* the row colours of All Students: Google's light tones, each one its own colour */
html.app-chrome:not([data-theme="dark"]):root { --rc-green: #c4eed0; --rc-yellow: #feefc3; --rc-orange: #fedfc8; --rc-red: #fad2cf; --rc-blue: #d3e3fd; --rc-purple: #e9d2fd; --rc-grey: #e1e3e1; }
/* the row colours in the dark look: deep tones that light words read on (dark.css's are bright, with purple the same as blue) */
html.app-chrome[data-theme="dark"]:root { --rc-green: #1e4a2b; --rc-yellow: #4d3f00; --rc-orange: #5c3010; --rc-red: #5f1d1a; --rc-blue: #0c3b66; --rc-purple: #44285e; --rc-grey: #3c4043; }
/* the chosen row, a picked row, a worked-out cell and the search strip in the dark look: Chrome's deep tonal blues, light words read on them */
html.app-chrome[data-theme="dark"]:root { --focus-dim: #0f3a5f; --focus-strong: #004a77; }
html.app-chrome[data-theme="dark"]:root body.p-student .sc-mini-in { border-bottom-color: #444746; }
html.app-chrome[data-theme="dark"]:root body .btn.btn-primary { background: #a8c7fa; color: #062e6f; }
/* Words that were too faint in the dark look (the review of 3 Dec 2026, every Application Team and Mock Team page, contrast 4.5 to 1
   or more): the red counts (menu, bell, inbox) in the same red as the light look, the event menu's three dots, an empty choice in the
   Universities filters (still dimmer than the others), the count on the chosen Interview guidelines tab, the tick on Your email, and
   a task's age on Today ("New today"). */
html.app-chrome[data-theme="dark"]:root body :is(.niec-badge, .td-bell-count, .td-inbox-count) { background: #b3261e; color: #fff; }
html.app-chrome[data-theme="dark"]:root body .lg-more { color: #c4c7c5; }
html.app-chrome[data-theme="dark"]:root body :is(#usQuick, #usModal) .us-row.is-none { color: #9aa0a6; }
html.app-chrome[data-theme="dark"]:root body #page .ig-tabs > [aria-pressed="true"] .ig-tab-n { color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body .ss-copy-ico { background: #6dd58c; color: #0a3818; }
html.app-chrome[data-theme="dark"]:root body .tda-row .tdx-age:not(.is-late) { color: #e3e3e3; }
/* A confirm window's button for something that cannot be undone (Remove the note, Delete) stays red in the dark look: Google's dark
   red, #f2b8b5 with #601410 words, as the main button is #a8c7fa with #062e6f (the review of 3 Dec 2026: it had turned pale blue). */
html.app-chrome[data-theme="dark"]:root body dialog.ui-dialog .ui-ok.danger { border-color: #f2b8b5; background: #f2b8b5; color: #601410; }
html.app-chrome[data-theme="dark"]:root body dialog.ui-dialog .ui-ok.danger:hover { border-color: #f9dedc; background: #f9dedc; color: #601410; }

/* 🔴 CSS CHANGED (2026-12-04): the intake switch at the foot of All Students in the Chrome look | from: underlined tabs | to: Material
   segmented buttons: one outlined row 40px high, the chosen intake filled pale blue with a tick, each intake with its number of
   students; Admin's menu (the three dots) stays on each */
html.app-chrome:root body .sheet-tabs-list { display: inline-flex; align-items: stretch; gap: 0; padding: 0; overflow: hidden; border: 1px solid #747775; border-radius: 20px; box-shadow: none; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list { background: transparent; }
html.app-chrome:root body .sheet-tabs-list > .sheet-tab { position: relative; display: inline-flex; align-items: center; gap: 8px; min-height: 38px; padding: 0 12px 0 16px; border: 0; border-radius: 0; box-shadow: none; outline: 0; font-size: 14px; font-weight: 500; letter-spacing: .1px; }
html.app-chrome:root body .sheet-tabs-list > .sheet-tab + .sheet-tab { border-left: 1px solid #747775; }
html.app-chrome:root body .sheet-tabs-list > .sheet-tab::after { content: none; }
html.app-chrome:root body .sheet-tabs-list > .sheet-tab.active::before { content: "\\2713"; font-size: 15px; font-weight: 700; line-height: 1; }
html.app-chrome:root body .sheet-tabs-list > .sheet-tab:focus-visible { box-shadow: inset 0 0 0 2px #0b57d0; }
html.app-chrome:root body .sheet-tabs-list .sheet-tab-count { min-width: 20px; padding: 0 6px; border-radius: 10px; font-size: 12px; line-height: 18px; font-weight: 500; text-align: center; font-variant-numeric: tabular-nums; }
html.app-chrome:root body .sheet-tabs-list .sheet-tab-menu-btn { width: 24px; height: 24px; padding: 0; border-radius: 12px; background: transparent; color: inherit; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list > .sheet-tab { background: transparent; color: #1f1f1f; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list > .sheet-tab:hover { background: rgba(31, 31, 31, .08); }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list > .sheet-tab.active { background: #d3e3fd; color: #041e49; font-weight: 500; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list .sheet-tab-count { background: rgba(31, 31, 31, .08); color: #444746; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list > .sheet-tab.active .sheet-tab-count { background: rgba(4, 30, 73, .1); color: #041e49; }
html.app-chrome:not([data-theme="dark"]):root body .sheet-tabs-list .sheet-tab-menu-btn:hover { background: rgba(31, 31, 31, .08); }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list { border-color: #8e918f; background: transparent; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab + .sheet-tab { border-left-color: #8e918f; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab { background: transparent; color: #e3e3e3; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab:hover { background: rgba(227, 227, 227, .08); }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab.active { background: #004a77; color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list .sheet-tab-count { background: rgba(227, 227, 227, .12); color: #c4c7c5; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab.active .sheet-tab-count { background: rgba(194, 231, 255, .16); color: #c2e7ff; }
html.app-chrome[data-theme="dark"]:root body .sheet-tabs-list > .sheet-tab:focus-visible { box-shadow: inset 0 0 0 2px #a8c7fa; }

/* 🔴 CSS CHANGED (2026-12-04): All Students' column heading row in the Chrome look, every team | from: see-through when the rows
   scroll under it (the Apple look's 92% glass, whose blur the Chrome look takes away) | to: solid, the frame colour in light and
   Chrome's dark grey in dark */
html.app-chrome:not([data-theme="dark"]):root body #sheet thead th { background: #f8fafd; }
html.app-chrome[data-theme="dark"]:root body #sheet thead th { background: #252525; }

/* The account's round initials: Chrome's blue profile circle. */
html.app-chrome:not([data-theme="dark"]):root body .niec-avatar { background: #0b57d0; color: #fff; }

/* Avatars and counts in Google's pale colours. */
html.app-chrome:not([data-theme="dark"]):root body :is(.mt-av, .tdx-av) { background: #d3e3fd; color: #041e49; }
html.app-chrome:not([data-theme="dark"]):root body .mt-count { background: #d3e3fd; color: #041e49; }
`;

// Text fields: outlined, 8px corners, white, a 2px blue ring when typing. Only a fallback, never boosted (the owner, 3 Dec 2026: two
// borders in the Universities search). The generated copies of each page's own field rules already carry these values; a field drawn
// inside a box of its own (the University search, the grey search pills, a cell being typed in on the sheet, a pill picker) keeps
// its own look, so it never shows a second white box or a second blue ring inside its box.
const FIELDS = `
/* ---- text fields: a fallback only (low weight, no !important) ---- */
html.app-chrome :where(input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="file"]):not([type="range"]), select, span.status-select, textarea) { border-radius: 8px; }
html.app-chrome:not([data-theme="dark"]) :where(input, select, textarea):focus-visible { outline: 0; box-shadow: inset 0 0 0 2px #0b57d0; }
`;

// The hand-written part must win over every generated rule, also over the light look's strongest selectors (two ids, !important):
// each of its selectors gets three ids that match nothing (:not(#cr0)...), and each of its declarations !important.
const BOOST = ':not(#cr0):not(#cr1):not(#cr2)';
function boost(css) {
  const PRE = '(html\\.app-chrome(?::not\\(\\[data-theme="dark"\\]\\)|\\[data-theme="dark"\\])?)(:root)?';
  return css.replace(new RegExp(`^${PRE}`, 'gm'), (m, a, r) => `${a}${r || ''}${BOOST}`)
    .replace(new RegExp(`, ${PRE}`, 'g'), (m, a, r) => `, ${a}${r || ''}${BOOST}`)
    .replace(/\{([^{}]*)\}/g, (m, body) => `{${body.replace(/;/g, ' !important;').replace(/ !important !important;/g, ' !important;')}}`);
}

// The dark look comes from shared/dark.css, shared by every team. It shows Apple's blue as a bright #007bf7 (a chosen University, a
// chosen filter, the Search button). For the Mock Team only, that blue becomes Chrome's dark blues: a blue fill with white words is
// Chrome's dark primary (#a8c7fa, dark words), any other blue fill its tonal blue (#004a77, which white words still read on), and blue
// words and lines its light blue. The dark sheet is built here in memory, so the two scripts can run in either order.
const DARK_BLUE = /#(?:007bf7|0d85ff|0281ff|0070e0)\b/gi; // the blue, its focus ring, and its two hover blues
const DARK_HOVER = /#(?:0281ff|0070e0)\b/i;
function darkLayer() {
  const css = D.stripComments(D.buildDark());
  let res = '';
  const walk = (text, wrap) => {
    let i = 0;
    while (i < text.length) {
      const open = text.indexOf('{', i);
      if (open < 0) break;
      const prelude = text.slice(i, open).trim();
      let depth = 1; let j = open + 1;
      for (; j < text.length && depth; j += 1) { if (text[j] === '{') depth += 1; else if (text[j] === '}') depth -= 1; }
      const body = text.slice(open + 1, j - 1);
      i = j;
      if (/^@(media|supports)/.test(prelude)) { walk(body, prelude); continue; }
      DARK_BLUE.lastIndex = 0;
      if (prelude.startsWith('@') || !DARK_BLUE.test(body)) { DARK_BLUE.lastIndex = 0; continue; }
      DARK_BLUE.lastIndex = 0;
      const sels = D.splitTop(prelude, ',').map((s) => s.trim()).filter((s) => s.startsWith('html[data-theme="dark"]'));
      if (!sels.length) continue;
      const decls = D.splitTop(body, ';').map((d) => d.trim()).filter(Boolean);
      const whiteWords = decls.some((d) => /^color:\s*#fff(fff)?\b/i.test(d));
      const isBlue = (v) => { DARK_BLUE.lastIndex = 0; const r = DARK_BLUE.test(v); DARK_BLUE.lastIndex = 0; return r; };
      const fill = decls.some((d) => /^background(-color)?:/i.test(d) && isBlue(d));
      const hover = decls.some((d) => /^background(-color)?:/i.test(d) && DARK_HOVER.test(d));
      const outDecls = [];
      decls.forEach((d) => {
        const k = d.indexOf(':'); const prop = d.slice(0, k).trim().toLowerCase(); const v = d.slice(k + 1);
        if (isBlue(v)) {
          // a hover blue is the hover of Chrome's dark primary, and its words go dark with it
          const to = /^background/.test(prop) ? (hover ? '#b8d3fb' : whiteWords ? '#a8c7fa' : '#004a77') : '#a8c7fa';
          outDecls.push(`${prop}:${v.replace(DARK_BLUE, to)}`);
        } else if (prop === 'color' && fill && (whiteWords || hover)) outDecls.push(`color: ${/!important/.test(v) ? '#062e6f !important' : '#062e6f'}`);
      });
      if (hover && !decls.some((d) => /^color:/i.test(d))) outDecls.push('color: #062e6f');
      if (!outDecls.length) continue;
      const rule = `${sels.map((s) => s.replace('html[data-theme="dark"]', 'html.app-chrome[data-theme="dark"]')).join(',\n')} {\n${outDecls.map((d) => `  ${d};`).join('\n')}\n}\n`;
      res += wrap ? `${wrap} {\n${rule}}\n` : rule;
    }
  };
  walk(css, null);
  return `/* ---- the dark look's blue, in Chrome's dark blues ---- */\n${res}`;
}

function buildChrome() {
  let body = '';
  D.FILES.forEach((f) => {
    const css = D.stripComments(fs.readFileSync(path.join(root, f), 'utf8'));
    body += `/* ---- ${f} ---- */\n${chromeNodes(D.parseBlock(css))}`;
  });
  D.HTML_WITH_STYLE.forEach((f) => {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    const blocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
    const part = chromeNodes(D.parseBlock(D.stripComments(blocks)));
    if (part) body += `/* ---- ${f} (its own style block) ---- */\n${part}`;
  });
  return HEAD + body + darkLayer() + boost(HAND) + FIELDS;
}

const fingerprint = (data) => crypto.createHash('sha1').update(data).digest('base64url').slice(0, 10);
const STAMP_RE = /const CHROME_VERSION = '[\w-]*'; \/\/ written by scripts\/build-chrome\.js/;
function chromeVersion(css = fs.readFileSync(path.join(root, 'shared', 'chrome.css'))) { return fingerprint(css); }
function stampHeader(headerJs, v) {
  if (!STAMP_RE.test(headerJs)) throw new Error('shared/header.js has no CHROME_VERSION line to update');
  return headerJs.replace(STAMP_RE, `const CHROME_VERSION = '${v}'; // written by scripts/build-chrome.js`);
}

module.exports = { buildChrome, chromeVersion, stampHeader, STAMP_RE, mapColor, prefix };

if (require.main === module) {
  const css = buildChrome();
  fs.writeFileSync(path.join(root, 'shared', 'chrome.css'), css);
  const headerFile = path.join(root, 'shared', 'header.js');
  fs.writeFileSync(headerFile, stampHeader(fs.readFileSync(headerFile, 'utf8'), chromeVersion(Buffer.from(css))));
  console.log('shared/chrome.css written,', Math.round(css.length / 1024), 'KB; its fingerprint in shared/header.js is up to date');
}
