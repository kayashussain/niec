// Builds shared/chrome.css: the Chrome look of every team (the owner approved the Mock Team's and the Application Team's designs on 3 Dec 2026, every team's on 4 Dec).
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
// header.js adds the sheet and the class for every account (the owner, 4 Dec 2026, answers 22 and 23: one look for every team): the
// Mock Team (NiecApple.on('mock')), the Application Team (NiecApple.on()), a branch (NiecApple.on('branch'), and 'today' on its Today
// page), Admin ('admin'), the Manager ('manager'), the Follow-up Team ('follow') and a person in more than one team ('all'). This
// script also writes the sheet's fingerprint into shared/header.js (CHROME_VERSION).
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
    // 🔴 CSS CHANGED (2026-12-03): the Dashboard's series colours (--s2 to --s5) | from: moved to Google's word tones (--s4 Offers
    // purple turned Google blue, the same as Students and Applied) | to: kept as the light look sets them, so each stat tile's dot
    // matches its line in the chart | why: the owner, 21 Nov 2026: the dashboard stays colourful; --s1 (blue) still moves to Google blue.
    if (/^--s[2-5]$/.test(prop)) return null;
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
    // 🔴 CSS CHANGED (2026-12-03): a rule that names html inside :where() (apple.css's slim reading weight for Admin, ":where(html:not(.app-only))
    // body p") | from: written as ".app-chrome :where(html...) body p", which never matches (html is never inside .app-chrome), so Admin's
    // reading text stayed at the Strong contrast weight (500 here) | to: "html.app-chrome:where(:not(.app-only)) body p", Roboto 400 as on
    // master and as the Mock Team's | why: the Admin Chrome-look review, round 2.
    const wh = /^:where\(html((?:[^()]|\([^()]*\))*)\)/.exec(p);
    if (wh) return `html${pre}${wh[1] ? `:where(${wh[1]})` : ''}${p.slice(wh[0].length)}`;
    if (/^:root\b/.test(p)) return p.replace(/^:root/, `:root${pre}`);
    return `${pre} ${p}`;
  }).join(', ');
}

// 🔴 CSS CHANGED (2026-12-03): apple.css's slim weights for Admin (":where(html:not(.app-only)) body ..." 400, buttons 500, heads 600) |
// from: written again for Admin in the Chrome look (round 2), so Admin's menu, chips, filter values, labels and card dates were 400
// while the Mock Team's same words are 500 | to: not written into the Chrome look at all; every Chrome-look account reads with the
// Mock Team's weights (theme.css's reading weight, 500 here) | why: the Admin Chrome-look review, round 3: the menu, the card, All
// Students and Universities must look exactly as the Mock Team's.
const SLIM_WEIGHTS = /^:where\(html:not\(\.app-only\)\) body\b/;
function chromeRule(rule) {
  if (SLIM_WEIGHTS.test(rule.selector) && rule.decls.every((d) => d.prop === 'font-weight')) return '';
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
  // 🔴 CSS CHANGED (2026-12-03): theme.css's reading weight (body :is(p, li, ..., .btn, ...) 600, 500 here) | from: round 2 wrote it for
  // the Mock Team only (:where(.app-only)), so Admin's same words were one weight lighter | to: written again for every Chrome-look
  // account, as when the Mock Team's look was approved (apple.css's slim weights are left out above) | why: the Admin Chrome-look
  // review, round 3.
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

const HEAD = `/* The Chrome look of every account: written by scripts/build-chrome.js from the light style files. Do not edit by hand: change the
   light look (or the hand-written part in scripts/build-chrome.js) and run "node scripts/build-chrome.js" again. Loaded by
   shared/header.js for every account (since 4 Dec 2026). */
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
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) { gap: 0; padding: 0; border: 1px solid #747775; border-radius: 20px; box-shadow: none; overflow: hidden; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) { background: transparent; }
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label) { min-height: 40px; margin: 0; border: 0; border-left: 1px solid #747775; border-radius: 0; box-shadow: none; font-weight: 500; }
html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label):first-child, html.app-chrome:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > .seg-thumb + :is(button, a, label) { border-left: 0; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label) { background: transparent; color: #1f1f1f; }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label):hover { background: rgba(68, 71, 70, .08); }
html.app-chrome:not([data-theme="dark"]):root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label):is([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], .on, .is-on, .active) { background: #d3e3fd; color: #041e49; }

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
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) { border-color: #8e918f; background: transparent; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label) { border-left-color: #8e918f; background: transparent; color: #e3e3e3; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label):first-child { border-left-color: transparent; }
html.app-chrome[data-theme="dark"]:root body :is(.p-seg, .mt-seg, .lg-seg, .us-seg, .mp-seg, .ig-tabs, .pc-os, .dd-switch, .ev-pills, .ev-cur) > :is(button, a, label):is([aria-pressed="true"], [aria-checked="true"], [aria-selected="true"], .on, .is-on, .active) { background: #004a77; color: #c2e7ff; }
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
// The rules written on the live server on 5 and 6 Dec 2026 (the student card's name bar, windows read at a glance, a timeline
// entry's changes, the student card's head and tabs, ...), kept as they were written there: already in their final form, so they are
// added as they are, not boosted. Part A follows the dark look's name-bar line; part B follows HAND8, before the text fields.
const LIVE_A = fs.readFileSync(path.join(__dirname, 'chrome-hand-live-a.css'), 'utf8');
const LIVE_B = fs.readFileSync(path.join(__dirname, 'chrome-hand-live-b.css'), 'utf8');
const LIVE_A_AFTER = 'html.app-chrome[data-theme="dark"]:root:not(#cr0):not(#cr1):not(#cr2) body.p-student .sc-mini-in { border-bottom-color: #444746 !important; }\n';
function withLiveHand(css) {
  const at = css.indexOf(LIVE_A_AFTER);
  if (at < 0 || css.indexOf(LIVE_A_AFTER, at + 1) >= 0) throw new Error('build-chrome: the place for the live rules (part A) is not found once');
  return css.slice(0, at + LIVE_A_AFTER.length) + LIVE_A + css.slice(at + LIVE_A_AFTER.length);
}

const FIELDS = `
/* ---- text fields: a fallback only (low weight, no !important) ---- */
html.app-chrome :where(input:not([type="checkbox"]):not([type="radio"]):not([type="color"]):not([type="file"]):not([type="range"]), select, span.status-select, textarea) { border-radius: 8px; }
html.app-chrome:not([data-theme="dark"]) :where(input, select, textarea):focus-visible { outline: 0; box-shadow: inset 0 0 0 2px #0b57d0; }
`;

// 🔴 CSS CHANGED (2026-12-03): the Admin view in the Chrome look, after the review of round 1 (also a few faults the Mock Team shared)
// | from: Admin's own Apple touches (apple.css rules for html:not(.app-only)) written again in Chrome colours: a white raised bell, plain
// late labels, raised search and sheet, a box in a box on Your email and signature, a solid blue total; grey Apple pills for danger
// buttons, Cancel in a confirm, the intake tab buttons, the Users role filter, the Events choices; segmented switches with no chosen
// side (Dashboard, Events); see-through menus, tray and save bars; in dark mode grey filled secondary buttons, a blue Delete, a disabled
// button that looked active, a see-through side menu, badges and marks that could not be read | to: the Mock Team's values where the
// Mock Team has the same part, Chrome's own look where it has not (outlined buttons, red words for danger, Material segmented buttons
// and filter chips, solid menus, Chrome's dark blues and dark error colours) | why: the owner asked for the Admin view in exactly the
// Mock Team's Chrome look, with the Dashboard as colourful as before; the layout is unchanged.
const L = 'html.app-chrome:not([data-theme="dark"]):root';
const K = 'html.app-chrome[data-theme="dark"]:root';
const A = 'html.app-chrome:root';
// 🔴 CSS CHANGED (2026-12-04): the rules written for Admin in its review (rounds 1 to 7) | from: on html.app-admin only | to: on Admin,
// the Manager, the Follow-up Team and a person in more than one team (html.app-admin, .app-manager, .app-follow, .app-all, set by
// shared/header.js) | why: the owner, 4 Dec 2026 (answer 23): the Manager and the Follow-up Team in the same Chrome look. These four
// have none of the team touches (app-only), so the Apple look's touches for html:not(.app-only) reach them as they reach Admin, and the
// Manager opens the same Today, Dashboard, All Students, Partners and Events as Admin. :is() keeps each rule exactly as strong as before.
const OFFICE = ':is(.app-admin, .app-manager, .app-follow, .app-all)';
const HAND2 = `
/* The rules of Admin's review hang on ${OFFICE} (set by NiecApple.on('admin'), 'manager', 'follow' and 'all'), so the Mock Team, the
   Application Team and the branches are never changed by them. */
/* ---- the Admin view in the Chrome look (hand-written in scripts/build-chrome.js, round 1 of its review) ---- */
/* Today: the bell as the Mock Team draws it (tonal, round, no shadow); open, Chrome's blue (dark: Chrome's dark blue). */
${A}${OFFICE} body button.td-bell { border-radius: 50%; box-shadow: none; }
${L}${OFFICE} body button.td-bell { background: #dde3ea; color: #1f1f1f; }
${L}${OFFICE} body button.td-bell:hover { background: #c9ced5; }
${L} body button.td-bell[aria-expanded="true"], ${L} body button.td-bell[aria-expanded="true"]:hover { background: #0b57d0; color: #fff; }
${K}${OFFICE} body button.td-bell { background: #4a4c50; color: #e8eaed; }
${K} body button.td-bell[aria-expanded="true"], ${K} body button.td-bell[aria-expanded="true"]:hover { background: #a8c7fa; color: #062e6f; }
/* Today: "Waiting 7 days" as the Mock Team's late chip; the two task columns with the 12px corners of a card; task buttons 14px. */
${A}${OFFICE} body .dw-page .dt-col .tdx-age.is-late { padding: 3px 12px; border-radius: 16px; font-size: 13px; font-weight: 500; line-height: 18.85px; }
${L}${OFFICE} body .dw-page .dt-col .tdx-age.is-late { background: #ffdbcb; color: #a04100; }
${K}${OFFICE} body .dw-page .dt-col .tdx-age.is-late { background: #45311a; color: #fcad70; }
${A}${OFFICE} body .dw-page .dt-col { border-radius: 12px; }
${A}${OFFICE} body .tdx-actions .btn { font-size: 14px; }
/* The side menu: the line above "Admin only" like the menu's other lines, its heading in Google Sans; in dark the menu is the page's
   own frame (no glass, no line), as in light. */
${L} body .niec-header .niec-sep { border-top-color: #e1e3e1; }
${K} body .niec-header .niec-sep { border-top-color: #3c4043; }
${A} body .niec-header .niec-sep { font-family: var(--cr-title); }
${K} body .niec-header { background: #202124; border-right: 0; box-shadow: none; }
/* The account menu: every item and the name in Google Sans, like the side menu. */
${A} body .niec-menu :is(a, button), ${A} body .niec-menu-head b { font-family: var(--cr-title); }
/* Menus (a task's "...", the Users row menu, the shortlist tray's menu): solid like the account menu, 8px corners, Google's menu shadow. */
${A} body :is(.td-menu, .row-menu) { border-color: transparent; border-radius: 8px; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); }
${L} body :is(.td-menu, .row-menu) { background: #fff; }
${A} body .lg-menu { border-color: transparent; }
/* Count badges in dark: the approved red of the light look with white words, as the Mock Team's (the rule above; round 5 took out a
   pale pink that had reached every team). */
/* The unread dot of a new notification in dark: Chrome's dark blue. */
${K} body .td-note.is-new .td-note-line b::before { background: #a8c7fa; }

/* Buttons. A danger button is outlined like the others, with Google's red words. */
${L} body .btn.btn-danger:not(.btn-primary):not(:disabled) { background: transparent; border-color: transparent; box-shadow: inset 0 0 0 1px #747775; color: #b3261e; }
${L} body .btn.btn-danger:not(.btn-primary):hover:not(:disabled) { background: rgba(179, 38, 30, .08); color: #b3261e; }
${K} body .btn.btn-danger:not(.btn-primary):not(:disabled) { background: transparent; border-color: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #f2b8b5; }
${K} body .btn.btn-danger:not(.btn-primary):hover:not(:disabled) { background: rgba(242, 184, 181, .08); color: #f2b8b5; }
/* In dark the other buttons are outlined too (Chrome's dark outlined button), not grey filled; a disabled one looks disabled. */
${K} body .btn:not(.btn-primary):not(.btn-danger):not(:disabled) { background: transparent; border-color: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K} body .btn:not(.btn-primary):not(.btn-danger):hover:not(:disabled) { background: rgba(168, 199, 250, .08); }
${K} body .btn:disabled, ${K} body .btn:disabled:hover { background: rgba(227, 227, 227, .12); box-shadow: none; color: rgba(227, 227, 227, .38); }
/* A confirm window: Cancel outlined with blue words; a red OK stays red in dark (Chrome's dark error button). */
${A} body dialog.ui-dialog .ui-actions button:not(.ui-ok) { border-color: transparent; font-family: var(--cr-title); font-weight: 500; }
${L} body dialog.ui-dialog .ui-actions button:not(.ui-ok) { background: transparent; box-shadow: inset 0 0 0 1px #747775; color: #0b57d0; }
${L} body dialog.ui-dialog .ui-actions button:not(.ui-ok):hover { background: rgba(11, 87, 208, .08); }
${K} body dialog.ui-dialog .ui-actions button:not(.ui-ok) { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K} body dialog.ui-dialog .ui-actions button:not(.ui-ok):hover { background: rgba(168, 199, 250, .08); }
${K} body dialog.ui-dialog .ui-ok.danger, ${K} body dialog.ui-dialog .ui-ok.danger:hover { background: #f2b8b5; color: #601410; }
/* "Make this change?" (Admin's changes on All Students): a Chrome window. */
${A}${OFFICE} body .eg-overlay { background: rgba(0, 0, 0, .32); }
${A}${OFFICE} body .eg-overlay .eg-box { border-radius: 28px; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); font-family: var(--cr-font); }
${A}${OFFICE} body .eg-overlay .eg-actions button { border-color: transparent; border-radius: 20px; font-family: var(--cr-title); font-weight: 500; }
${L}${OFFICE} body .eg-overlay .eg-actions button:not(.eg-ok) { background: transparent; box-shadow: inset 0 0 0 1px #747775; color: #0b57d0; }
${L}${OFFICE} body .eg-overlay .eg-actions button.eg-ok { background: #0b57d0; box-shadow: none; color: #fff; }
${K}${OFFICE} body .eg-overlay .eg-actions button:not(.eg-ok) { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K}${OFFICE} body .eg-overlay .eg-actions button.eg-ok { background: #a8c7fa; box-shadow: none; color: #062e6f; }
${K}${OFFICE} body .eg-overlay input { accent-color: #a8c7fa; }

/* Fields drawn with a border and an inset ring at once: the ring alone (one 1px line, as the Mock Team's fields). */
${A} body :is(#intake, .tr-source select, .p-table select, #fPerson, #fType, #finderBox .fd-form select) { border-color: transparent; }
${A} body.sr360-admin :is(#fPerson, #fType) { font-size: 14px; }
${L} body.sr360-admin :is(#fPerson, #fType) { color: #1f1f1f; }
/* Night review of 7 Dec 2026: the chosen item of every dropdown list in the canvas green (it was Chrome's blue #d3e3fd, as in the
   stage list of All Students, on every page and for every team). */
${L} body select option:checked { background: #e6f2ea; color: #14532d; }
${L} body select option:checked:focus-visible { outline: 0; }
${K} body select option:checked { background: #004a77; color: #c2e7ff; }
${A} body select optgroup { font-weight: 500; }
${L} body select optgroup { color: #444746; }

/* All Students: the search, Source and the sheet flat, as the Mock Team's (no shadow); the search #3c4043 in dark. */
${A}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom):not(:focus) { box-shadow: none; }
${K}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom) { background-color: #3c4043; }
${A}${OFFICE} body.sr360-sheet .table-wrap { box-shadow: none; }
/* The intake tabs' menu button and + new intake: Chrome icon buttons (no fill, round, a grey state layer on hover). */
${A} body .sheet-tabs :is(.sheet-tab-menu-btn, .sheet-add-btn) { border-radius: 50%; box-shadow: none; }
${L} body .sheet-tabs .sheet-tab-menu-btn { background: transparent; color: #444746; }
${L} body .sheet-tabs .sheet-add-btn { background: transparent; color: #0b57d0; }
${L} body .sheet-tabs :is(.sheet-tab-menu-btn, .sheet-add-btn):hover { background: rgba(68, 71, 70, .08); }
${K} body .sheet-tabs .sheet-tab-menu-btn { background: transparent; color: #c4c7c5; }
${K} body .sheet-tabs .sheet-add-btn { background: transparent; color: #a8c7fa; }
${K} body .sheet-tabs :is(.sheet-tab-menu-btn, .sheet-add-btn):hover { background: rgba(227, 227, 227, .08); }
${A} body .sheet-tab .sheet-tab-label { font-family: var(--cr-title); }
/* The total in Show numbers: Chrome's tonal blue, not a solid blue main button. */
${A}${OFFICE} body .status-summary .stat-card.stat-total { border-radius: 12px; }
${L}${OFFICE} body .status-summary .stat-card.stat-total { background: #d3e3fd; color: #041e49; }
${L}${OFFICE} body .status-summary .stat-card.stat-total * { color: #041e49; }
${K}${OFFICE} body .status-summary .stat-card.stat-total { background: #004a77; color: #c2e7ff; }
${K}${OFFICE} body .status-summary .stat-card.stat-total * { color: #c2e7ff; }
/* Your email and signature: one flat card, as the Mock Team's (no box in a box). */
${A}${OFFICE} body #view > .p-card:has(.ss-card), ${A}${OFFICE} body #view .ss-card { border: 1px solid transparent; border-radius: 8px; box-shadow: none; }
/* Add many students and Your email and signature: the text size of master (the student card's #view size reached these pages), and the
   source's extra field label as big as the labels beside it. */
${A} body.sr360-bulk #view { font-size: 14px; line-height: 1.5; }
${A} body.sr360-bulk #view div.p-field > .p-label { font-size: 14px; }

/* The student card: the line above Priority University as the Mock Team's; the task's menu shows whole (not cut by its card);
   "On All Students" in the tint of the pill beside it. */
${L}${OFFICE} body #view .p-apps .p-priority { border-top-color: #c4c7c5; }
${K}${OFFICE} body #view .p-apps .p-priority { border-top-color: #5f6368; }
${A} body.p-student .lg-box.lg-tasks { overflow: visible; }
${A} body.p-student .lg-box.lg-tasks > .td-list:last-child { border-radius: 0 0 12px 12px; } /* 🔴 2026-12-04 round 6: the box keeps its round corners */
${L} body dialog .td-sofar-pills > .td-sofar-sheet { background: #f0f4f9; }
${K} body dialog .td-sofar-pills > .td-sofar-sheet { background: #303134; }

/* Dashboard (it stays colourful): readable axis and event words, peak labels without a grey box, visas in Google blue, a readable
   ages bar in dark, the headline figures and table heads in Google Sans, the series chips as Chrome filter chips. */
${L} body svg :is(.tr-axis, .tr-mark-label) { fill: #444746; }
${K} body svg :is(.tr-axis, .tr-mark-label) { fill: #9aa0a6; }
${L} body svg .tr-peak-label { stroke: #fff; }
${K} body svg .tr-peak-label { stroke: #292a2d; }
${L} body .dd-track i.visa { background: #0b57d0; }
${K} body .tr-top.ages li i { background: #a8c7fa; }
${A} body :is(.ov-kpi-value, .ov-ring-num, .dd-donut-num) { font-family: var(--cr-title); }
${A} body :is(.ov-board-row.head, .ov-board-row.head *, .dd-bar-row.head, .dd-bar-row.head *) { font-family: var(--cr-title); }
${A}${OFFICE} body .tr-key.line { min-height: 32px; padding: 0 12px; border-radius: 8px; box-shadow: none; font-family: var(--cr-title); font-weight: 500; }
${L}${OFFICE} body .tr-key.line { border: 1px solid #c4c7c5; background: transparent; color: #444746; }
${L}${OFFICE} body .tr-key.line:hover { background: rgba(68, 71, 70, .08); }
${L}${OFFICE} body .tr-key.line:not(.off), ${L}${OFFICE} body .tr-key.line:not(.off) small { border-color: #d3e3fd; background: #d3e3fd; color: #041e49; }
${K}${OFFICE} body .tr-key.line { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
${K}${OFFICE} body .tr-key.line:hover { background: rgba(227, 227, 227, .08); }
${K}${OFFICE} body .tr-key.line:not(.off), ${K}${OFFICE} body .tr-key.line:not(.off) small { border-color: #004a77; background: #004a77; color: #c2e7ff; }
${A} body #panel-overview .tr-fold-btn { border-color: transparent; font-family: var(--cr-title); font-weight: 500; }
${L} body #panel-overview .tr-fold-btn { background: transparent; box-shadow: inset 0 0 0 1px #747775; color: #0b57d0; }
${L} body #panel-overview .tr-fold-btn:hover { background: rgba(11, 87, 208, .08); }
${K} body #panel-overview .tr-fold-btn { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K} body #panel-overview .tr-fold-btn:hover { background: rgba(168, 199, 250, .08); }
${L} body .tr-live { background: #d3e3fd; color: #041e49; }
${K} body .tr-live { background: #004a77; color: #c2e7ff; }
/* Today, the dot by "Assigned to you" / "Assigned by you" in dark (full check of version 1.6, branches 6): Chrome's dark primary, not
   the dark blue of a chosen tab (#004a77 on the #292a2d tile was about 1.9:1). Every Chrome team that shows the dots. */
${K} body .tda-tile:not(.is-late):not(.is-miss):not(:nth-child(3)) .tda-tile-k::before { background: #a8c7fa; }

/* Partners: solid save bars, one card look for the steps, one label style, tabs 14px, the intro as the Mock Team's, the agreement file
   button outlined. (The old partner cards' title rules went with the cards, version 1.6 fix round 1.) */
${A} body :is(.pu-savebar, .bp-savebar) { box-shadow: 0 -1px 2px rgba(60, 64, 67, .3), 0 -1px 3px 1px rgba(60, 64, 67, .15); }
${L} body :is(.pu-savebar, .bp-savebar) { background: #fff; }
${K} body :is(.pu-savebar, .bp-savebar) { background: #292a2d; }
${A} body #editor :is(.pu-step, .bp-step) { border-color: transparent; border-radius: 12px; box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
${A} body #editor :is(.p-field > .p-label, .pu-field > span) { font-family: var(--cr-title); font-size: 13.5px; font-weight: 500; }
${L} body #editor :is(.p-field > .p-label, .pu-field > span) { color: #444746; }
${K} body #editor :is(.p-field > .p-label, .pu-field > span) { color: #c4c7c5; }
${A} body :is(.pt-switch a, .sr360-apply-through #tabs [role="tab"]) { font-size: 14px; letter-spacing: 0; }
${A} body:is([data-kind], .sr360-apply-through, .p-body.sr360-admin) .p-head #intro { font-size: 15px; font-weight: 400; }
${L} body:is([data-kind], .sr360-apply-through, .p-body.sr360-admin) .p-head #intro { color: #444746; }
${K} body:is([data-kind], .sr360-apply-through, .p-body.sr360-admin) .p-head #intro { color: #c4c7c5; }
/* Apply through: the search keeps its own row under the intro and its width, as on master (the narrower Chrome type let it climb
   onto the title row and moved the page up). */
${A} body.sr360-apply-through .p-head > div:first-child { flex-basis: 100%; }
${A} body.sr360-apply-through .p-head #q { width: 260px; }
${A} body #editor input[type="file"]::file-selector-button { border-radius: 20px; font-family: var(--cr-title); font-weight: 500; }
${L} body #editor input[type="file"]::file-selector-button { border: 1px solid #747775; background: transparent; color: #0b57d0; }
${K} body #editor input[type="file"]::file-selector-button { border: 1px solid #8e918f; background: transparent; color: #a8c7fa; }

/* Events and marketing: "Where it ran" as filter chips; the Applied bar purple (three steps, three colours); in dark readable bars,
   dots and second words; the warning on an upload a tonal banner, not a card. */
${A} body .ev-choices button { min-height: 32px; border-color: transparent; border-radius: 8px; font-family: var(--cr-title); font-weight: 500; }
${L} body .ev-choices button { background: transparent; box-shadow: inset 0 0 0 1px #c4c7c5; color: #444746; }
${L} body .ev-choices button:hover { background: rgba(68, 71, 70, .08); }
${L} body .ev-choices button.on, ${L} body .ev-choices button.on:hover { background: #d3e3fd; box-shadow: none; color: #041e49; }
${K} body .ev-choices button { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #c4c7c5; }
${K} body .ev-choices button:hover { background: rgba(227, 227, 227, .08); }
${K} body .ev-choices button.on, ${K} body .ev-choices button.on:hover { background: #004a77; box-shadow: none; color: #c2e7ff; }
${L} body .ev-page .ev-flow-line.is-1 i::after { background: #8430ce; }
${K} body .ev-page .ev-flow-line i::after { background: #a8c7fa; }
${K} body .ev-page .ev-flow-line.is-1 i::after { background: #d7aefb; }
${K} body .ev-page .ev-flow-line.is-2 i::after { background: #6dd58c; }
${K} body .ev-page .ev-band > div:first-child { background: #292a2d; }
${K} body .ev-page .ev-sums .is-none dd { color: #9aa0a6; }
${K} body .ev-count.link::before { background: #a8c7fa; }
${K} body .ev-count.already::before { background: #9aa0a6; }
${K} body :is(.ev-head .ev-lmeta, .ev-section-head p, .ev-panel-head p, .ev-upload > label:first-child, .ev-conv) { color: #c4c7c5; }
${L} body .p-notice.warn.ev-missing { border-color: transparent; border-radius: 8px; background: #fef7e0; box-shadow: none; }

/* Universities: the shortlist tray solid; the chosen "Closing in 14 days" readable; the map in Google's colours; a course's
   button a pill like the board's; one focus ring and one clear button in the What field; readable dimmed words in dark. */
${L} body .sl-tray { background: #fff; }
${K} body .sl-tray { background: #292a2d; }
${L} body svg.us-map-art > circle { stroke: #0b57d0; }
${K} body svg.us-map-art > circle { stroke: #a8c7fa; }
${K} body .us-map .us-map-land { fill: #3c4043; stroke: #5f6368; }
${A} body :is(.us-map .us-pin, .us-near .us-near-n) { background: #b3261e; }
${A} body #usSearch .us-what input#search { background: transparent; box-shadow: none; }
${A} body #usSearch .us-what input#search::-webkit-search-cancel-button { -webkit-appearance: none; appearance: none; display: none; }
${K} body button.us-row.is-none > span.us-row-label { color: #c4c7c5; }
${K} body .ig-tabs button[aria-pressed="true"] .ig-tab-n { color: #c2e7ff; }

/* Users, Activity, Incentive. */
${A} body #peopleFilter button { min-height: 32px; padding: 0 12px; border-color: transparent; border-radius: 8px; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${L} body #peopleFilter button { background: transparent; box-shadow: inset 0 0 0 1px #c4c7c5; color: #444746; }
${L} body #peopleFilter button span { color: #444746; }
${L} body #peopleFilter button:hover { background: rgba(68, 71, 70, .08); }
${L} body #peopleFilter button[aria-pressed="true"], ${L} body #peopleFilter button[aria-pressed="true"] span { background: #d3e3fd; box-shadow: none; color: #041e49; }
${K} body #peopleFilter button { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #c4c7c5; }
${K} body #peopleFilter button span { color: #c4c7c5; }
${K} body #peopleFilter button:hover { background: rgba(227, 227, 227, .08); }
${K} body #peopleFilter button[aria-pressed="true"], ${K} body #peopleFilter button[aria-pressed="true"] span { background: #004a77; box-shadow: none; color: #c2e7ff; }
${A} body dialog#editDialog { border-color: transparent; border-radius: 28px; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); }
${A} body dialog#editDialog h2 { font-size: 22px; font-weight: 400; }
${A} body dialog#editDialog::backdrop { background: rgba(0, 0, 0, .32); }
${L} body main.us-page #peopleFind:not(:focus) { box-shadow: none; } /* 🔴 round 7: no frame, as the Mock Team's search */
${K} body main.us-page #peopleFind:not(:focus) { box-shadow: none; } /* 🔴 round 7: no frame, as the Mock Team's search */
${A} body.sr360-admin :is(#addCard, #editDialog) .check { border-color: transparent; border-radius: 8px; }
${L} body.sr360-admin :is(#addCard, #editDialog) .check { background: transparent; box-shadow: inset 0 0 0 1px #c4c7c5; }
${K} body.sr360-admin :is(#addCard, #editDialog) .check { background: transparent; box-shadow: inset 0 0 0 1px #5f6368; }
${K} body.sr360-admin :is(#editDialog .check small, #editDialog legend, #editDialog .hint, #addCard p, #addCard .hint, #panel-devices p) { color: #c4c7c5; }
${A} body.sr360-admin .summary :is(.tile-value, .tile-label) { font-family: var(--cr-title); font-weight: 500; }
${A} body.sr360-admin .summary .tile-value { font-size: 40px; }
${A} body.sr360-admin .summary .tile-label { font-size: 14px; }
${A} body:not(.sr360-sheet) .toolbar #search { border-color: transparent; font-size: 14px; }
${L} body:not(.sr360-sheet) .toolbar #search { background: #fff; }
${L} body:not(.sr360-sheet) .toolbar #search:not(:focus) { box-shadow: none; } /* 🔴 round 7: no frame, as the Mock Team's search */
${K} body:not(.sr360-sheet) .toolbar #search:not(:focus) { box-shadow: none; } /* 🔴 round 7: no frame, as the Mock Team's search */
${A} body .summary-title { font-family: var(--cr-title); font-weight: 400; }
${A} body :is(.table-card, .summary-card) { border-color: transparent; border-radius: 12px; }
${L} body:not(.sr360-sheet) #sheet thead th { background: #f8fafd; }
${A} body :is(.pay-add, #payAdd) { border-radius: 20px; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A} body .synced-badge { text-transform: lowercase; }
${A} body .synced-badge::first-letter { text-transform: uppercase; }
${K} body .gate .box .lock { background: #a8c7fa; color: #062e6f; }
${L} body:not(.sr360-sheet) #tabs .tab .count { color: #444746; }
${K} body:not(.sr360-sheet) #tabs .tab .count { color: #9aa0a6; }
`;

// 🔴 CSS CHANGED (2026-12-03): the Admin view in the Chrome look, after the review of round 2 (also faults the Mock Team shared: the
// see-through calendar, a dark menu as dark as its card, blue menu icons and full-strength second words in dark, no hover on a
// notification or a dark tab, a dark hover that went darker, invisible dark hairlines, the light tick colour in dark, grey dark round
// call buttons, a doubly dimmed disabled button) | from: Admin's task line, fields, windows and tables in sizes and colours of their own;
// the Dashboard's dark tiles in other colours than its lines, and its blue in two tones | to: the Mock Team's sizes and Chrome's light
// and dark colours; one set of series colours on the Dashboard in each mode (light: the owner's colours with Google blue; dark: lighter
// tints of the same hues) | why: the owner asked for the Admin view in exactly the Mock Team's Chrome look; the layout is unchanged.
const HAND3 = `
/* ---- the Admin view in the Chrome look (hand-written in scripts/build-chrome.js, round 2 of its review) ---- */
/* Today: the task line in the Mock Team's type sizes. */
${A}${OFFICE} body .tda-row .tdx-name { font-size: 16.5px; }
${A}${OFFICE} body .tda-row .tdx-meta { font-size: 13px; }
${A}${OFFICE} body .tda-row .tdx-av { font-size: 14px; }
${A}${OFFICE} body .tdx-facts .tdx-label { font-size: 13px; font-weight: 400; }
${A}${OFFICE} body .tdx-facts :is(.tdx-value, .tdx-value a) { font-size: 14.5px; font-weight: 500; }
/* The bell in dark: a lighter state layer on hover (it went darker). */
${K} body button.td-bell:hover:not([aria-expanded="true"]) { background: #57595d; }
/* A notification: Chrome's state layer on hover. */
${L} body .td-note:is(:hover, :focus-visible) { background-image: linear-gradient(rgba(31, 31, 31, .08), rgba(31, 31, 31, .08)); }
${K} body .td-note:is(:hover, :focus-visible) { background-image: linear-gradient(rgba(227, 227, 227, .08), rgba(227, 227, 227, .08)); }
/* The side menu in dark: icons in the words' second colour, as in light (the chosen page keeps its own). */
${K} body .niec-nav a:not([aria-current="page"]) .niec-ico { color: #c4c7c5; }
/* Second words in dark: the account menu's "owner, Admin" line and the notification headings. */
${K} body :is(.niec-menu-head span, .td-inbox-sec) { color: #c4c7c5; }

/* Menus: one look for a task's "...", the Timeline's "..." and the row menus; in dark a surface lighter than the card, with a shadow
   that shows, and one dark error red. */
${A} body :is(.td-menu, .row-menu, .lg-menu) { border-color: transparent; box-shadow: 0 4px 8px 3px rgba(60, 64, 67, .15), 0 1px 3px rgba(60, 64, 67, .3); }
${K} body :is(.td-menu, .row-menu, .lg-menu) { background: #2f3033; box-shadow: 0 4px 8px 3px rgba(0, 0, 0, .15), 0 1px 3px rgba(0, 0, 0, .3); }
${K} body :is(.td-menu-item.danger, .lg-menu-item.is-danger) { color: #f2b8b5; }
/* The date picker: a solid menu surface (the old glass let the form show through). */
${L} body .sr360-cal { background: #fff; }
${K} body .sr360-cal { background: #2f3033; box-shadow: 0 4px 8px 3px rgba(0, 0, 0, .15), 0 1px 3px rgba(0, 0, 0, .3); }
/* The Timeline's "More": Chrome's more icon in a round icon button, like the task's. */
${A} body .lg-more { display: inline-grid; place-items: center; width: 30px; height: 30px; padding: 0; font-size: 0; }
${A} body .lg-more::before { content: ""; width: 18px; height: 18px; background: currentColor; -webkit-mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='5' cy='12' r='1.6'/%3E%3Ccircle cx='12' cy='12' r='1.6'/%3E%3Ccircle cx='19' cy='12' r='1.6'/%3E%3C/svg%3E") center / 18px no-repeat; mask: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'%3E%3Ccircle cx='5' cy='12' r='1.6'/%3E%3Ccircle cx='12' cy='12' r='1.6'/%3E%3Ccircle cx='19' cy='12' r='1.6'/%3E%3C/svg%3E") center / 18px no-repeat; }
${L} body .lg-more { background: transparent; color: #444746; }
${L} body .lg-more:hover { background: rgba(68, 71, 70, .08); }
${K} body .lg-more { background: transparent; color: #9aa0a6; }
${K} body .lg-more:hover { background: rgba(227, 227, 227, .08); }
/* "On All Students" in Mark as done?: the same chip as the "Applied" pill beside it. */
${A} body dialog .td-sofar-pills > .td-sofar-sheet { display: inline-flex; align-items: center; padding: 0 12px; font-size: 12.5px; font-weight: 500; }
${L} body dialog .td-sofar-pills > .td-sofar-sheet { color: #444746; }
${K} body dialog .td-sofar-pills > .td-sofar-sheet { color: #9aa0a6; }
/* A disabled main button (Post under an update): Chrome's 12% fill and 38% words, not dimmed a second time. */
${A} body :is(.btn.btn-primary, .tk-send):disabled { opacity: 1; }
/* Assign a task, the chosen kind in dark: Chrome's dark chosen colours, as the light look's blue. */
${K} body dialog.p-dialog .td-tag-pick .td-tag[aria-checked="true"] { background: #a8c7fa; color: #062e6f; }
/* The card's detail lists, in dark: Chrome's dark divider between the rows. */
${K} body dl.lg-dl > :is(dt, dd) { border-top-color: #444746; }
/* Call, WhatsApp and Email in dark: Chrome's dark tonal icon buttons. */
${K} body a.sc-reach-btn { background: #3c4043; color: #e8eaed; }
${K} body a.sc-reach-btn:hover { background: #474a4e; }
/* Ticks and choices in dark: Chrome's dark checkbox. */
${K} body :is(input[type="checkbox"], input[type="radio"]) { accent-color: #a8c7fa; }
/* Field outlines in dark: Chrome's dark outline. */
${K}${OFFICE} body :is(#intake, .tr-source select, .ov-target-set input):not(:focus) { box-shadow: inset 0 0 0 1px #747775; }
${K}${OFFICE} body.sr360-bulk #view select:not(:focus) { box-shadow: inset 0 0 0 1px #747775; }

/* All Students: the intake tab's menu button a round icon button like + new intake; a hover on a tab in dark. */
${A} body:is([data-role="admin"], [data-role="manager"]) .sheet-tabs .sheet-tab-menu-btn { display: inline-grid; place-items: center; width: 20px; height: 20px; padding: 0; line-height: 1; }
${K} body :is(.tda-seg > .tda-view, .tabs > :is(button, a), .sheet-tabs-list > :is(button, a, .sheet-tab), .p-tabs > :is(button, a)):hover:not([aria-selected="true"]):not([aria-current]):not(.on):not(.active) { background: rgba(227, 227, 227, .08); }
/* Make this change?: the title and words of the other confirm window (round 4: its question and tick line second words in dark
   too, #c4c7c5, as #444746 in light; the Mock Team's own window keeps its main words in both modes). */
${A}${OFFICE} body .eg-overlay .eg-box :is(h2, h3) { font-size: 22px; font-weight: 400; }
${K}${OFFICE} body .eg-overlay .eg-box :is(p, label) { color: #c4c7c5; }
/* Add many students: one outline on the selects; the file field drawn in dark as in light. */
${A}${OFFICE} body.sr360-bulk #view select { border-width: 0; }
/* 🔴 2026-12-04 round 6: the file input has no frame of its own; its button is the outlined pill (round 5), "No file chosen" beside it. */
${A}${OFFICE} body.sr360-bulk #view input[type="file"] { border: 0; border-radius: 0; background: transparent; }
${K}${OFFICE} body.sr360-bulk #view input[type="file"] { color: #c4c7c5; }

/* Dashboard: one set of series colours per mode. Light: the owner's colours, the blue as Google blue in the chart and the donut too.
   Dark: lighter tints of the same hues, for the tiles, the lines, the peak labels and the donut. Words in a series colour on white
   in its darker tone. */
${K} { --s1: #7cacf8; --s2: #f6a35f; --s3: #6dd58c; --s4: #b39dfa; --s5: #4fd8e0; }
${A} body #panel-overview svg [stroke="#0071e3"] { stroke: var(--s1); }
${A} body #panel-overview svg [fill="#0071e3"] { fill: var(--s1); }
${A} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(0, 113, 227)"] { background: var(--s1); }
${A} body .tip-key[style*="0071e3"] { --c: var(--s1); }
${K} body #panel-overview svg [stroke="#6e47d1"] { stroke: var(--s4); }
${K} body #panel-overview svg [fill="#6e47d1"] { fill: var(--s4); }
${K} body #panel-overview svg [stroke="#d9650b"] { stroke: var(--s2); }
${K} body #panel-overview svg [fill="#d9650b"] { fill: var(--s2); }
${K} body #panel-overview svg [stroke="#1e8e4a"] { stroke: var(--s3); }
${K} body #panel-overview svg [fill="#1e8e4a"] { fill: var(--s3); }
${K} body #panel-overview svg [stroke="#0b8a95"] { stroke: var(--s5); }
${K} body #panel-overview svg [fill="#0b8a95"] { fill: var(--s5); }
${K} body #panel-overview svg [stroke="#b7791f"] { stroke: #e9b75a; }
${K} body #panel-overview svg [fill="#b7791f"] { fill: #e9b75a; }
${K} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(110, 71, 209)"] { background: var(--s4); }
${K} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(217, 101, 11)"] { background: var(--s2); }
${K} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(30, 142, 74)"] { background: var(--s3); }
${K} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(11, 138, 149)"] { background: var(--s5); }
${K} body :is(.tr-key.line > i, i.dd-dot)[style*="rgb(183, 121, 31)"] { background: #e9b75a; }
${K} body .tip-key[style*="6e47d1"] { --c: var(--s4); }
${K} body .tip-key[style*="d9650b"] { --c: var(--s2); }
${K} body .tip-key[style*="1e8e4a"] { --c: var(--s3); }
${K} body .tip-key[style*="0b8a95"] { --c: var(--s5); }
${K} body .tip-key[style*="b7791f"] { --c: #e9b75a; }
${L} body svg text.tr-peak-label[fill="#0b8a95"] { fill: #00696f; }
${L} body svg text.tr-peak-label[fill="#1e8e4a"] { fill: #146c2e; }
${L} body svg text.tr-peak-label[fill="#d9650b"] { fill: #a04100; }
${L} body svg text.tr-peak-label[fill="#b7791f"] { fill: #7c5800; }
${L} body .ov-unis .ov-board-row .num.strong { color: #146c2e; }
/* Dashboard bars: in dark too the students the light blue and the visas the darker blue, as the card's legend says ("Light:
   students. Dark: visas."); a track that shows in both modes. */
${L} body #panel-overview .dd-track { background: #f0f4f9; }
${K} body #panel-overview .dd-track { background: #3c4043; }
${K} body #panel-overview .dd-track i { background: #a8c7fa; }
${K} body #panel-overview .dd-track i.visa { background: #4285f4; }
/* Dashboard table heads and hairlines in dark: one head colour, Chrome's dark divider, a track that shows. */
${K} body .ov-board-row.head { color: #9aa0a6; }
${K}${OFFICE} body #panel-overview :is(.tr-table th, .tr-table td, .ov-board-row, .dd-bar-row) { border-bottom-color: #444746; }
${K}${OFFICE} body #panel-overview .ov-funnel-track { background: #3c4043; }
/* Show the map: the 32px outlined pill of the page's other outlined buttons. */
${A} body #panel-overview .tr-fold-btn { display: inline-flex; align-items: center; min-height: 32px; padding: 0 16px; }

/* Partners: the Partner Universities intro as the other three; the agreement file picker without a box; the funnel bars readable in
   dark, the visa step in its own colour; one label and button size in the add windows; one dark red for Remove; a dark row hover. */
${A} body .p-head p.pu-intro { font-size: 15px; font-weight: 400; }
${L} body .p-head p.pu-intro { color: #444746; }
${K} body .p-head p.pu-intro { color: #c4c7c5; }
${A} body #editor input[type="file"] { border-color: transparent; background: transparent; box-shadow: none; }
${A} body #editor input[type="file"]::file-selector-button { height: 26px; padding: 0 12px; font-size: 13px; }
${L} body .bp-page .bp-funnel-step.is-visa i { background: linear-gradient(90deg, #188038 var(--w), #c9ced5 var(--w)); }
${K} body .bp-page .bp-funnel-step i { background: linear-gradient(90deg, #a8c7fa var(--w), #393939 var(--w)); }
${K} body .bp-page .bp-funnel-step.is-visa i { background: linear-gradient(90deg, #6dd58c var(--w), #393939 var(--w)); }
${A} body:is([data-kind], .sr360-admin) dialog.p-dialog .btn { font-size: 14px; }
${A} body:is([data-kind], .sr360-admin) dialog.p-dialog .p-field > .p-label { font-family: var(--cr-title); font-size: 13.5px; font-weight: 500; }
${L} body:is([data-kind], .sr360-admin) dialog.p-dialog .p-field > .p-label { color: #444746; }
${K} body:is([data-kind], .sr360-admin) dialog.p-dialog .p-field > .p-label { color: #c4c7c5; }
${K} body #editor :is(.bp-remove, .pu-remove) { color: #f2b8b5; }
${K} body.sr360-apply-through .p-table tbody tr:hover td { background: rgba(168, 199, 250, .08); }

/* Events and marketing: the warning a dark tonal banner; the count dots in Google's colours and a grey that shows; a frame on the
   review table; the page's fields filled as the Mock Team's in dark. */
${K} body .p-notice.warn.ev-missing { border-color: transparent; border-radius: 8px; background: rgba(253, 214, 99, .12); box-shadow: none; color: #e8eaed; }
${K} body .p-notice.warn.ev-missing::before { background: #fdd663; }
${K} body .ev-count.new::before { background: #81c995; }
${K} body .ev-count.other::before { background: #fcad70; }
${K} body .ev-count.problem::before { background: #f28b82; }
${L} body .ev-count:not(.new):not(.link):not(.other):not(.problem)::before { background: #8e918f; }
${L} body .ev-review { box-shadow: 0 0 0 1px #e1e3e1; }
${K} body .ev-review { box-shadow: 0 0 0 1px #444746; }
${K} body .ev-page :is(#find, .ev-search, #intake, .ev-upload select) { background-color: #3c4043; }
${K} body .ev-page :is(#find, .ev-search, #intake, .ev-upload select):not(:focus) { box-shadow: inset 0 0 0 1px #747775; }

/* Universities: the tray's menu opens upward (the tray sits at the foot of the window); Where and How far like the What field; one
   look for a course's Shortlist or Share; "Closing in 14 days" chosen as a solid chip in light and dark. */
${A} body .sl-tray .sl-tray-head .td-menu { top: auto; bottom: calc(100% + 6px); }
${A} body #usSearch .us-field :is(#usPlace, #usRadius) { background: transparent; box-shadow: none; }
${A} body #usSearch .us-field #usPlace::-webkit-calendar-picker-indicator { display: none !important; }
${A} body :is(#cards, .up-course, .cr-row) .sl-pick:not(.is-on) { border-color: transparent; border-radius: 16px; font-family: var(--cr-title); font-weight: 500; }
${L} body :is(#cards, .up-course, .cr-row) .sl-pick:not(.is-on) { background: transparent; box-shadow: inset 0 0 0 1px #747775; color: #0b57d0; }
${L} body :is(#cards, .up-course, .cr-row) .sl-pick:not(.is-on):hover { background: rgba(11, 87, 208, .08); }
${K} body :is(#cards, .up-course, .cr-row) .sl-pick:not(.is-on) { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K} body :is(#cards, .up-course, .cr-row) .sl-pick:not(.is-on):hover { background: rgba(168, 199, 250, .08); }
${L} body #usBar .us-soon.is-on { background: #a04100; color: #fff; }
${L} body #usBar .us-soon.is-on .us-soon-dot { background: #fff; }
${L} body #usBar .us-soon.is-on .us-soon-n { background: #fff; color: #a04100; }
${K} body #usBar .us-soon.is-on .us-soon-dot { background: #fff; }
${K} body #usBar .us-soon.is-on .us-soon-n { background: #fff; color: #9e4900; }

/* Users, Activity, Incentive in dark: a hairline under each row, a visible avatar, second words, the tile dots in their light
   meaning; one field height on Activity; Add payment a 40px pill; the tab counts without brackets; the header row Chrome's dark tint. */
${K} :where(body.sr360-admin) :is(td, th) { border-bottom-color: #444746; }
${K} body main.us-page #panel-devices .avatar { background: #3c4043; color: #e8eaed; }
${K} body.sr360-admin :is(.muted, #resultCount, #panel-restore p:not(.msg):not(#freshGo p), .form-actions .hint, #addCard legend) { color: #9aa0a6; }
${K} body main.ac-page .tile .tile-label::before { background: #a8c7fa; }
${K} body main.ac-page .tile:nth-child(2) .tile-label::before { background: #6dd58c; }
${K} body main.ac-page .tile:nth-child(4) .tile-label::before { background: #8e918f; }
${K} body main.ac-page .tile.alert .tile-label::before { background: #f2b8b5; }
${A} body.sr360-admin :is(#fPerson, #fType, #fFrom, #fTo, #fSearch) { box-sizing: border-box; height: 40px; min-height: 40px; padding-top: 0; padding-bottom: 0; }
${A} body :is(.pay-add, #payAdd) { min-height: 40px; padding: 0 24px; }
${A} body #tabs .tab .count .count-br { display: none; }
${K} body:not(.sr360-sheet) #sheet thead th { background: #2c2d30; }
`;

// 🔴 CSS CHANGED (2026-12-03): the Admin view in the Chrome look, after the review of round 3 (also faults the Mock Team shared: a
// blue word on a dark menu hover, second words at full strength in dark, a grey chip behind "New today" in dark, a see-through step
// tooltip, a dark Mock date that could not be read on its green tile, a count on the chosen "Closing in 14 days" below AA, a
// course's Shortlist or Share in two heights) | from: Admin's menu, chips and reading text one weight lighter than the Mock Team's (see
// SLIM_WEIGHTS above); the Dashboard's dark series colours reaching the NIEC mark; dark-only leftovers of dark.css (a tooltip as dark
// as its card, a bright grey map with white lines, a hidden bar track, invisible row lines on Apply through and Incentive, an Apple blue
// count, a second red); Events' table head, "Where it ran" and the search fields in looks of their own | to: the Mock Team's weights;
// the series colours kept to the Dashboard's charts; Chrome's dark surfaces, divider #444746, second words #c4c7c5, one dark red
// #f2b8b5; Events in the look of the Mock Team's labels, table heads and search | why: the owner asked for the Admin view in exactly
// the Mock Team's Chrome look; the layout is unchanged.
const HAND4 = `
/* ---- the Admin view in the Chrome look (hand-written in scripts/build-chrome.js, round 3 of its review) ---- */
/* The side menu in dark: a hover keeps the words' own colour (a state layer only, as in light), not a link's blue. */
${K} body .niec-nav a:not([aria-current="page"]):hover { color: #e8eaed; }
/* Second words in dark: Chrome's #c4c7c5, as #444746 in light (the role under the name, a notification's time, the quick search's
   second line and keys, Connect my phone's words). */
${K} body :is(.niec-account-role, .td-note-side, .fly-pal-main small, .fly-pal-foot, .pc-hero-text p, .pc-timer, .pc-steps span:not(.pc-n), .fly-pal-kind, .pc-hero-text h3, .pc-status:not(.is-seen):not(.is-bad), .td-note-text) { color: #c4c7c5; }
/* Today: a task's age that is not late, in dark as in light (words only, no grey chip). */
${K} body .tda-row .tdx-age:not(.is-late) { border: 0; background: none; color: #c4c7c5; }

/* Dashboard in dark: the tooltip a raised menu surface; the district map Chrome's dark grey with lines in the card's colour. */
${K} body #tip.tip { background: #2f3033; box-shadow: 0 4px 8px 3px rgba(0, 0, 0, .15), 0 1px 3px rgba(0, 0, 0, .3); }
${K} body #panel-overview svg :is(.tr-district, .tr-district:hover) { fill: #3c4043; stroke: #292a2d; }

/* The student card: the step tooltip solid (Chrome's tooltip #303030; in dark its inverse surface #e3e3e3); a Mock tile's date in
   dark in the second-word colour (it read at 4.1:1 on the green tile); "On All Students" as big as the "Applied" pill beside it. */
${L} body .sc-step-tip { background: #303030; }
${K} body .sc-step-tip { background: #e3e3e3; color: #303030; }
${K} body .sc-step-tip span { color: #444746; }
${K} body .sc-step-tip em { color: #0b57d0; }
${K} body .sc-steps li.is-now .sc-step-tip em { color: #a04100; }
${K} body.p-student .lg-mock-when { color: #c4c7c5; }
${A} body dialog .td-sofar-pills > .td-sofar-sheet { font-size: 15.5px; }

/* Universities: a course's Shortlist or Share on the course search as tall as on a university page, in each mode (the page's own
   32px box; no border in either mode on either page (round 4: a 1px see-through edge in light made the Mock Team's Share 2px wider
   on the course search and rewrapped a course name, and on a university page it was drawn in light only, so the one control had two
   heights by mode; the outline is the inset shadow). */
${A} body :is(#cards, .up-course, .cr-row) .sl-pick { min-height: 32px; line-height: 30px; border-width: 0; }

/* Partners in dark: the chosen switch item's count in Chrome's blue tint; a window's error in Chrome's dark error red; Apply
   through's row lines Chrome's dark divider. */
${K} body .pt-switch a[aria-current="page"] .pt-n { background: rgba(168, 199, 250, .12); color: #a8c7fa; }
${K}${OFFICE} body dialog.p-dialog .p-msg.error { color: #f2b8b5; }
${K} body.sr360-apply-through .p-table :is(th, td) { border-bottom-color: #444746; }

/* Events: the Students table head in Google Sans 500, as the Mock Team's table heads; "Where it ran" as the window's other labels;
   the two search fields with Chrome's magnifier. */
${A} body :is(.ev-person.head, .ev-lrow.head) > div { font-family: var(--cr-title); font-weight: 500; }
${A} body .ev-choice-label { font-size: 13px; font-weight: 500; }
${L} body .ev-choice-label { color: #444746; }
${K} body .ev-choice-label { color: #9aa0a6; }
${A} body .ev-search { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23444746' stroke-width='2.2' stroke-linecap='round'%3E%3Ccircle cx='10.5' cy='10.5' r='6.5'/%3E%3Cpath d='m15.5 15.5 5 5'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: 12px center; background-size: 15px; }
${K} body .ev-search { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23c4c7c5' stroke-width='2.2' stroke-linecap='round'%3E%3Ccircle cx='10.5' cy='10.5' r='6.5'/%3E%3Cpath d='m15.5 15.5 5 5'/%3E%3C/svg%3E"); }

/* Users, Activity, Incentive in dark: the Incentive sheet's row lines Chrome's dark divider (as on Users); the Users tab counts and
   the field labels in the second-word colour, as in light; a role tag the same box as in light. */
${K}${OFFICE} body:not(.sr360-sheet) #sheet :is(td, th) { border-bottom-color: #444746; }
${K} body.sr360-admin .tabs .count { color: #9aa0a6; }
${K} body.sr360-admin :is(.filter-row label, .form label) { color: #9aa0a6; }
${K} body.sr360-admin main.us-page .chip { border: 1px solid transparent; }
`;

// 🔴 CSS CHANGED (2026-12-03): the Admin view in the Chrome look, after the review of round 4 (also faults the Mock Team shared: four
// second words still at full strength in dark (the quick search's kind, Connect my phone's small heading and its waiting line, a
// notification's quoted note), the kind chips of Edit the task faded to 55% with a ring round the chosen one) | from: the Restore data
// page's off-site warning grey in dark (the dark rule for its help lines also caught the error line); the "Make this change?" window's
// question and tick line second words in light but main words in dark for Admin (HAND3 above, now #c4c7c5; the Mock Team's own window
// keeps main words in both modes); in dark two second-word greys on Users, Activity and Incentive (#c4c7c5 and dark.css's
// #9aa0a6) and two field outlines (#8e918f on Users, Incentive, Dashboard and Events, #747775 elsewhere); the tab counts tinted pills,
// 13px on Users and 12px on Incentive; the backup view's bar in the system font with 7px boxes and a cream band in dark; the Visa
// target ring's track as light as the frame (#f8fafd) in light and a strong grey in dark; a line above the card's second stage group
// that the Mock Team's card does not have; Events' subtitle 17px 500; a second dark red on the required star; the course search's
// Share 2px wider than the approved page (a see-through 1px border in light, changed in HAND4 above) | to: the error red #f2b8b5;
// one dark second-word grey #9aa0a6 on those pages, as the Mock Team's labels, counts and subtitles; the Mock Team's dark field
// outline #747775 (changed in HAND2 and HAND3 above); the counts a plain 14px number as the Mock Team's Today tabs; the bar in Google
// Sans and Roboto, 32px filter chips and 40px pills on a yellow tint (dark #3f2e00); the ring's track as the journey bars' (#f0f4f9,
// dark #3c4043); no line, as for the Mock Team; 15px 400 as on the other pages; one dark red #f2b8b5 | why: the owner asked for the
// Admin view in exactly the Mock Team's Chrome look; the layout is unchanged.
const HAND5 = `
/* ---- the Admin view in the Chrome look (hand-written in scripts/build-chrome.js, round 4 of its review) ---- */
/* Edit the task: the kind chips at full strength and the chosen one without a ring, as in Assign a task. */
${A} body dialog.p-dialog .td-tag-pick :is(.td-tag, .td-prio) { opacity: 1; }
${A} body dialog.p-dialog .td-tag-pick :is(.td-tag, .td-prio)[aria-checked="true"]:not(:focus-visible) { box-shadow: none; }

/* Dashboard: the Visa target ring's track as the journey bars' track, so a missed target shows how much is left. */
${L} body #panel-overview .ov-ring { --ov-track: #f0f4f9; }
${K} body #panel-overview .ov-ring { --ov-track: #3c4043; }

/* The student card's Timeline: no line above a following stage group, as on the Mock Team's card. */
${A} body table.lg-table tr.lg-stage-row { border-top: 0; }

/* 🔴 2026-12-04 round 6: Admin's own dark required star removed: every window's star is the Mock Team's #f28b82 (dark.css). */

/* Events: the subtitle under the title as on Universities, the Dashboard and Partners. */
${A} body main.ev-page .p-head > div > p { font-size: 15px; font-weight: 400; }

/* Users, Activity, Incentive: a status line in the second colour in dark as in light, an error line Chrome's dark error red; the
   tab counts a plain number in the tab's size, as the Mock Team's Today tabs. */
${K} body.sr360-admin .msg:not(.error) { color: #9aa0a6; }
${K} body.sr360-admin .msg.error { color: #f2b8b5; }
${A} body.sr360-admin .tabs .count, ${A} body:not(.sr360-sheet) #tabs .tab .count { background: transparent; font-size: 14px; }

/* The backup view's bar (Admin only; backup-bar.js writes its own style at run time) on a yellow tint that says "this is not the live
   data". Night review of 7 Dec 2026: it was still Chrome's (Roboto, a blue chosen chip #d3e3fd, blue pill buttons); now the canvas's
   IBM Plex, the chosen page pale green, 10px buttons (outlined; Restore these red). Dark rules unchanged. */
${A} body .backup-bar { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L} body .backup-bar { background: #fef7e0; border-bottom-color: #f9ab00; color: #3f2e00; }
${K} body .backup-bar { background: #3f2e00; border-bottom-color: #7c5800; color: #e8eaed; }
${A} body .backup-bar .title { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-weight: 600; }
${K} body .backup-bar .title { color: #fdd663; }
${A} body .backup-bar :is(b, .part .warn) { font-weight: 500; }
${A} body .backup-bar :is(a.tab, button) { display: inline-flex; align-items: center; font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 14px; font-weight: 500; letter-spacing: 0; }
${A} body .backup-bar a.tab { min-height: 32px; padding: 0 12px; border-radius: 8px; }
${L} body .backup-bar a.tab { border: 1px solid #e7e9ee; background: #fff; color: #3d434d; }
${L} body .backup-bar a.tab:not([aria-current="page"]):hover { background: #f4f5f7; }
${L} body .backup-bar a.tab[aria-current="page"] { border-color: transparent; background: #e6f2ea; color: #14532d; }
${K} body .backup-bar a.tab { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
${K} body .backup-bar a.tab:not([aria-current="page"]):hover { background: rgba(227, 227, 227, .08); }
${K} body .backup-bar a.tab[aria-current="page"] { border-color: #004a77; background: #004a77; color: #c2e7ff; }
${A} body .backup-bar button { min-height: 40px; padding: 0 16px; border: 0; border-radius: 10px; opacity: 1; }
${L} body .backup-bar button:not(:disabled) { background: #fff; box-shadow: inset 0 0 0 1px #e7e9ee; color: #16181d; }
${L} body .backup-bar button:not(:disabled):hover { background: #f4f5f7; }
${L} body .backup-bar button.go:not(:disabled) { box-shadow: none; background: #b42318; color: #fff; }
${L} body .backup-bar button.go:not(:disabled):hover { background: #912018; }
${L} body .backup-bar button:disabled { background: #f0f2f5; box-shadow: none; color: #8a919c; }
${K} body .backup-bar button:not(:disabled) { background: transparent; box-shadow: inset 0 0 0 1px #8e918f; color: #a8c7fa; }
${K} body .backup-bar button:not(:disabled):hover { background: rgba(168, 199, 250, .08); }
${K} body .backup-bar button.go:not(:disabled) { color: #f2b8b5; }
${K} body .backup-bar button.go:not(:disabled):hover { background: rgba(242, 184, 181, .08); }
${K} body .backup-bar button:disabled { background: rgba(227, 227, 227, .12); box-shadow: none; color: rgba(227, 227, 227, .38); }
${L} body .backup-bar .panel { border-top-style: solid; border-top-color: rgba(63, 46, 0, .16); }
${K} body .backup-bar .panel { border-top-style: solid; border-top-color: rgba(253, 214, 99, .2); }
`;

// 🔴 CSS CHANGED (2026-12-04): the Admin view in the Chrome look, after the final review (round 5; some faults the Mock Team, the
// Application Team and the branches shared, fixed for every team as answer 20 asks) | from: Admin's open task with no blue ring and a
// grey slab in dark; window titles 30px high for every team but the Mock Team; two hairline greys in one Today card; the Today column
// counts tinted pills; on the Dashboard invisible dark hairlines, second words at full strength in dark, two subtitle colours, a boxed
// "On track" badge and an invisible stage chip in the students window, a grey underlined back link; on All Students Admin's search and
// Source as white pills with no edge, the open status list with no edge in dark, the delete question at full strength in dark; every
// snackbar with an outline and a blue stripe; the browser's own Choose File button; no blue ring on a focused field in a window in
// light (every team); second words at full strength on dark Partner cards; two sizes of Hide; two count badges on Apply through; a
// bluish funnel track; every coloured stage pill blue in dark (every team); the Check before saving title 12px grey; the note dot filled
// and a white halo in dark; a grey Priority tag in dark; a small loose On All Students tag; a small grey Who referred label; date
// fields bolder than other fields; Events in Roboto for its card titles, figures and empty title, reading text at 500, faint hairlines,
// a white search, a grey error box; the Users row menu filled blue or red on hover, a grey own avatar in dark, an Apple grey label;
// pill-shaped unit lists on Incentive; disabled buttons faded twice (every team); three search looks; the dark count badges pale
// pink and dark focus rings on page fields and the Universities boxes (rounds 2 and 3, every team); Universities faults (listed
// below) | to: each as the Mock Team draws
// it, or DESIGN.md's value where the Mock Team has no such part (listed rule by rule below) | why: the owner asked for the Admin view
// in exactly the Mock Team's Chrome look, every corner checked in light and dark; the layout is unchanged.
const HAND6 = `
/* ---- the Admin view in the Chrome look (hand-written in scripts/build-chrome.js, round 5: the final review) ---- */
/* Today: the open task with the Mock Team's blue ring, the card's own colour in dark; the column heads' line the rows' hairline; the
   column counts a plain number, as the Mock Team's Today tabs. */
${A}${OFFICE} body .tda-row.is-open { box-shadow: inset 0 0 0 2px rgba(11, 87, 208, .28); }
${L}${OFFICE} body .tda-row.is-open { background: #fff; }
${K}${OFFICE} body .tda-row.is-open { background: #292a2d; }
${L} body .dw-page .dt-head { border-bottom-color: #e1e3e1; }
${K} body .dw-page .dt-head { border-bottom-color: #3c4043; }
${A} body .dw-page .dt-head .dt-n { background: transparent; padding: 0; font-family: var(--cr-font); font-size: 14px; font-weight: 400; }
${L} body .dw-page .dt-head .dt-n { color: #444746; }
${K} body .dw-page .dt-head .dt-n { color: #9aa0a6; }

/* Every window's title 26px high, as the Mock Team's (every team; the Mark as done step's small title keeps its own). */
${A} body dialog.p-dialog:not(.td-done-app) .p-dialog-head h2 { line-height: 26px; }

/* Dashboard: the dark hairlines visible; second words second in dark; one subtitle colour; On track a pill as the Mock Team's status
   badges; the students window's stage chip on the tint; the back link Google blue in the trail's own type. */
${K} body #panel-overview .ov-vs { border-top-color: #444746; }
${K} body #panel-overview .ov-foot { border-top-color: #444746; border-bottom-color: #444746; }
${K} body #panel-overview :is(.ov-kpi-hint, .ov-card-head p, .ov-sub), ${K} body .filters label, ${K} body #updated, ${K} body .ov-person small { color: #9aa0a6; }
${L} body #panel-overview .ov-sub { color: #444746; }
${A} body .ov-target .p-pill { border: 0; border-radius: 980px; }
${L} body .ov-target .p-pill-green { background: #c4eed0; color: #146c2e; }
${K} body .ov-target .p-pill-green { background: #1c432a; color: #81c995; }
${L} body .ov-person-stage { background: #f0f4f9; }
${A} body .dd-path .dd-crumb { font-family: inherit; font-size: inherit; font-weight: inherit; text-decoration: none; }
${A} body .dd-path .dd-crumb:hover { text-decoration: underline; }
${L} body .dd-path .dd-crumb { color: #0b57d0; }
${K} body .dd-path .dd-crumb { color: #a8c7fa; }

/* All Students: Admin's search and Source the Mock Team's search field (the tint, 8px, 40px, no shadow, the blue ring when typing). */
${A}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom) { height: 40px; border: 0; border-radius: 8px; box-shadow: none; }
${L}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom) { background-color: #e9eef6; }
${K}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom) { background-color: #3c4043; }
${L}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom):focus { box-shadow: inset 0 0 0 2px #0b57d0; }
${K}${OFFICE} body.sr360-sheet .topbar :is(input#search, select#cameFrom):focus { box-shadow: inset 0 0 0 2px #a8c7fa; }
${K} body td select.status-select::picker(select) { border: 1px solid #444746; }
${K}${OFFICE} body dialog.ui-dialog p { color: #c4c7c5; }
${A} body.sr360-admin .status-summary .stat-card .stat-value, ${A}${OFFICE} body.sr360-sheet .status-summary .stat-card .stat-value { font-size: 24px; }

/* Every snackbar Chrome's: no outline and no coloured stripe (every team). */
${A} body .ui-toast { border: 0; }

/* Add many students: the file button an outlined pill with blue words. */
${A} body input[type="file"]::file-selector-button { height: 32px; margin-right: 12px; padding: 0 16px; border-radius: 16px; font-family: var(--cr-title); font-size: 14px; font-weight: 500; cursor: pointer; }
${L} body input[type="file"]::file-selector-button { border: 1px solid #747775; background: transparent; color: #0b57d0; }
${K} body input[type="file"]::file-selector-button { border: 1px solid #8e918f; background: transparent; color: #a8c7fa; }

/* A field in any window gets the 2px blue ring while typing, in light as in dark (every team). Fields on the pages keep the approved
   look; the dark rings round 3 had added to them, and to the Universities search boxes the owner cleared on 3 Dec, are taken out. */
${L} body dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):focus { box-shadow: inset 0 0 0 2px #0b57d0; }
${K} body dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):focus { box-shadow: inset 0 0 0 2px #a8c7fa; }

/* Partners: the line under a name second words in dark; one size of Hide; the funnel's empty track the hairline grey; Apply through's
   inner tab counts as the Partners switch. */
${A} body .pu-pass { align-items: center; }
${L} body .bp-page .bp-funnel-step i { background: linear-gradient(90deg, #0b57d0 var(--w, 0%), #e1e3e1 var(--w, 0%)); }
${A} body #tabs[role="tablist"] > [role="tab"] > span { border-radius: 999px; font-family: var(--cr-title); font-size: 13px; font-weight: 500; }
${L} body #tabs[role="tablist"] > [role="tab"][aria-selected="true"] > span { background: rgba(11, 87, 208, .1); color: #0b57d0; }
${K} body #tabs[role="tablist"] > [role="tab"][aria-selected="true"] > span { background: rgba(168, 199, 250, .12); color: #a8c7fa; }

/* The student card: a coloured stage pill keeps its meaning in dark (every team); the Check before saving title a section title; the
   note dot hollow and the halo the card's colour in dark; Priority blue in dark; On All Students a tag as its neighbours; Who referred
   the student a label as the others; a date field's words 400 as the other fields. */
${K} body.p-student .sc-titlerow .p-pill-green { background: #6dd58c; color: #0a3818; }
${K} body.p-student .sc-titlerow .p-pill-amber { background: #fcad70; color: #4a2800; } /* 🔴 round 6: orange, as the light pill (#e8710a) */
${K} body.p-student .sc-titlerow .p-pill-red { background: #f2b8b5; color: #601410; }
${K} body.p-student .sc-titlerow .p-pill-gray { background: #444746; color: #e3e3e3; }
${A} body dialog .td-done-step h3.td-check-title { font-family: var(--cr-title); font-size: 18px; font-weight: 400; }
${L} body dialog .td-done-step h3.td-check-title { color: #1f1f1f; }
${K} body dialog .td-done-step h3.td-check-title { color: #e3e3e3; }
${K} body dialog .td-done-step :is(.td-check-from.is-empty, .td-check-arrow) { color: #9aa0a6; }
${K} body.p-student tr.lg-stage-body::before { background: #a8c7fa; box-shadow: 0 0 0 5px #292a2d; }
${K} body.p-student tr.lg-stage-body:is(.is-note, .is-auto, .is-stage, .is-try)::before { background: #292a2d; box-shadow: inset 0 0 0 1.6px #8e918f, 0 0 0 5px #292a2d; }
${K} body .p-applied.is-priority { background: #a8c7fa; color: #062e6f; }
${A} body .p-chosen-sub > .p-chosen-partner { display: flex; align-items: center; height: 30px; padding: 0 12px; border-radius: 980px; font-size: 15.5px; line-height: 22.475px; }
${L} body .p-chosen-sub > .p-chosen-partner { background: #f0f4f9; color: #444746; }
${K} body .p-chosen-sub > .p-chosen-partner { background: #303134; color: #9aa0a6; }
${A} body form.lg-form .lg-form-field > label.p-field > .p-label { font-size: 14px; font-weight: 500; }
${L} body form.lg-form .lg-form-field > label.p-field > .p-label { color: #1f1f1f; }
${K} body form.lg-form .lg-form-field > label.p-field > .p-label { color: #e3e3e3; }
${A} body .p-date .p-date-text { font-weight: 400; }

/* A window that scrolls: the strip under its Save bar is painted in the window's colour, so nothing of the form shows under the
   buttons (every team; nothing moves, the bar only covers the window's bottom padding). */
${L} body dialog .p-dialog-body .p-dialog-foot { box-shadow: 0 24px 0 0 #fff; } /* 🔴 round 6: 24px reaches the edge at every page size */
${K} body dialog .p-dialog-body .p-dialog-foot { box-shadow: 0 24px 0 0 #292a2d; }

/* Events: titles and figures in Google Sans, reading words at 400, hairlines Chrome's, the search on the controls tint, the error box
   Google's red container, second words second in dark. */
${A} body .ev-page .ev-card .ev-lname, ${A} body .ev-page .ev-empty b, ${A} body .ev-page .ev-leaf b { font-family: var(--cr-title); }
${A} body .ev-page .ev-card .ev-lname { font-weight: 500; }
${A} body .ev-page .ev-empty b { font-weight: 400; }
${A} body .ev-page .ev-band > div > span { font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A} body .ev-page .ev-band > div > b { font-family: var(--cr-title); }
${A} body .ev-page .ev-band > div > small { font-family: var(--cr-title); font-size: 13px; font-weight: 400; }
${L} body .ev-page .ev-band > div > :is(span, small) { color: #444746; }
${A} body .ev-page :is(.ev-lmeta, .ev-sums dt, .ev-flow-line span, .ev-note, .ev-section-head p, .ev-panel-head p, .ev-empty p, .ev-words, .ev-rline .why) { font-weight: 400; }
${L} body .ev-page :is(.ev-person, .ev-rline) { border-top-color: #e1e3e1; } /* 🔴 round 6: the line is the top border */
${L} body .ev-page .ev-card-foot { border-top-color: #e1e3e1; }
${L} body .ev-page :is(.ev-search, #find) { background-color: #e9eef6; }
${L} body .p-notice.bad { background: #fce8e6; }
${K} body .ev-page :is(.ev-words, .ev-person.head > div, .ev-empty p) { color: #9aa0a6; }

/* Universities, a university page, Interview guidelines (round 5; every team): the Location field one box with no second line and no
   arrow; the window's section labels as written in sentence case (universities-page.js); All filters a 28px window; the main button's
   dark hover; the pictures' pause buttons a neutral dark glass; the scholarship box the same in both modes; a course's menu in the
   shortlist tray opening upward, so it is not cut off; the big logo of a guideline fitted whole. */
${A} body .us-modal .us-find input, ${A} body .us-modal .us-find input:focus { box-shadow: none; outline: none; }
${A} body .us-modal .us-find input::-webkit-calendar-picker-indicator { display: none; opacity: 0; }
${A} body .us-modal { border-radius: 28px; }
${K} body .btn.btn-primary:not(:disabled):hover { background: #b8d3fb; }
${L} body :is(.up-play-toggle, .up-dots .up-hero-play) { background: rgba(48, 48, 48, .45); }
${K} body .up-course .up-course-money .up-cm.is-sch { background: transparent; }
/* 🔴 2026-12-04 round 6: the tray course menu is placed over the tray by fact-finder.js (it was cut by the scrolling list). */
${A} body .ig-mark.is-big.has-logo img { width: 100%; height: 44px; max-width: 100%; object-fit: contain; } /* 🔴 round 6: a % height did not resolve */

/* Users: the row menu as the Mock Team's task menu (a grey state layer, Remove red on a red tint); the own avatar Chrome's tonal blue in
   dark; the card labels second words. */
${A} body .row-menu button { font-family: var(--cr-font); font-size: 14.5px; font-weight: 400; }
${L} body .row-menu button:hover { background: rgba(68, 71, 70, .05); color: #1f1f1f; }
${L} body .row-menu button.danger:hover { background: #fce8e6; color: #b3261e; }
${K} body .row-menu button:hover { background: rgba(227, 227, 227, .08); color: #e3e3e3; }
${K} body .row-menu button.danger { color: #f2b8b5; }
${K} body .row-menu button.danger:hover { background: rgba(242, 184, 181, .08); color: #f2b8b5; }
${L} body main.us-page .us-list tbody tr[data-groups] > :is(td[data-label="Last login"], td[data-label="Devices"])::before { color: #444746; }

/* Incentive: the unit lists 8px fields; a disabled button faded once, as Material's (every team); Users' and Incentive's search the
   Mock Team's Today search (the tint with its outline); Admin's own avatar on Users Chrome's tonal blue in dark. */
${A} body #rows select.unit-select { border-radius: 8px; }
${A} body .btn:disabled, ${A} body .btn:disabled:hover { opacity: 1; }
${A} body main.us-page #peopleFind, ${A} body:not(.sr360-sheet) .toolbar #search { border-radius: 8px; }
${L} body main.us-page #peopleFind, ${L} body:not(.sr360-sheet) .toolbar #search { background-color: #e9eef6; }
${K} body main.us-page #peopleFind, ${K} body:not(.sr360-sheet) .toolbar #search { background-color: #3c4043; }
${K} body main.us-page .avatar.tone-admin { background: #004a77; color: #c2e7ff; }

/* ---- 🔴 2026-12-04 round 6: the confirmation pass ---- */
/* Dashboard: the drill-down arrows and the journey's % in dark blue words; the In progress row of Business growth a Google dark tint. */
${K}${OFFICE} body :is(.dd-go, .dd-sep, .ov-funnel-conv) { color: #a8c7fa; }
${K}${OFFICE} body #panel-overview .tr-growth .tr-table tr.tr-running td { background: #303134; }
/* All Students: the intake menu's Delete in Chrome's dark error colour, as Delete rows. */
${K} body .sheet-menu .sheet-menu-item.danger { color: #f2b8b5; }
/* Every field's text at Roboto 400, as the card windows (a field label's 500 was inherited); an empty date's words second words in dark. */
${A} body :is(.p-field input, .p-field select, .p-field textarea, .p-input), ${A}${OFFICE} body #editor :is(input, select, textarea) { font-weight: 400; }
${K} body .p-date.is-empty .p-date-text { color: #9aa0a6; }
/* Partners: the small Partners line second words in dark; Apply through's search the Mock Team's search tint; its tab counts the
   Partners switch's badge. */
${K} body .pt-eyebrow { color: #9aa0a6; }
${A}${OFFICE} body.sr360-apply-through #q { border-radius: 8px; }
${L}${OFFICE} body.sr360-apply-through #q { background-color: #e9eef6; }
${K}${OFFICE} body.sr360-apply-through #q { background-color: #3c4043; }
${A}${OFFICE} body.sr360-apply-through #tabs[role="tablist"] > [role="tab"] > .p-count { display: inline-block; vertical-align: middle; padding: 1px 8px; font-size: 13px; line-height: 19.5px; }
${L}${OFFICE} body.sr360-apply-through #tabs[role="tablist"] > [role="tab"][aria-selected="false"] > .p-count { background: rgba(68, 71, 70, .06); color: #444746; }
${K}${OFFICE} body.sr360-apply-through #tabs[role="tablist"] > [role="tab"][aria-selected="false"] > .p-count, ${K}${OFFICE} body .pt-switch a:not([aria-current="page"]) .pt-n { background: rgba(227, 227, 227, .08); color: #9aa0a6; }
/* Events: second words in dark (the review's why, the segment counts, the no-match line); the chosen segment's count its own words. */
${K} body .ev-page :is(.ev-rline .why, .ev-pills button i, .ev-empty.small) { color: #9aa0a6; }
${K} body .ev-page .ev-pills button.on i { color: #c2e7ff; }
${A} body .ev-page .ev-empty.small { font-weight: 400; }
${L} body .ev-page .ev-empty.small { color: #444746; }
/* Universities: All filters' section labels in sentence case (the Apple look keeps its capitals in universities.css); a town field in the
   window shows the 2px blue ring on its box while typing. */
${A} body #usModal .us-pane-label { text-transform: none; }
${L} body .us-modal .us-find:focus-within { box-shadow: inset 0 0 0 2px #0b57d0; }
${K} body .us-modal .us-find:focus-within { box-shadow: inset 0 0 0 2px #a8c7fa; }
/* Users and Incentive: typing in the search draws the Mock Team's 2px ring, no halo; Users' Edit window as every other window; the
   card labels second words in dark. */
/* 🔴 round 7: the searches as the Mock Team's All Students search: no frame at rest, a 3px outline while typing (2 screen pixels at
   the 80% page size, as the Mock Team's; 2px would be drawn as one). */
${A} body main.us-page #peopleFind:not(:focus), ${A} body:not(.sr360-sheet) .toolbar #search:not(:focus), ${A}${OFFICE} body.sr360-apply-through #q { box-shadow: none; }
${A} body main.us-page #peopleFind:focus, ${A} body:not(.sr360-sheet) .toolbar #search:focus, ${A}${OFFICE} body.sr360-apply-through #q:focus { box-shadow: none; outline: 3px solid #0b57d0; outline-offset: -3px; }
${K} body main.us-page #peopleFind:focus, ${K} body:not(.sr360-sheet) .toolbar #search:focus, ${K}${OFFICE} body.sr360-apply-through #q:focus { outline-color: #a8c7fa; }
${A} body dialog#editDialog > form > h2 { font-family: var(--cr-title); font-size: 20px; font-weight: 400; line-height: 26px; }
${L} body dialog#editDialog :is(input, select):focus { outline: none; box-shadow: inset 0 0 0 2px #0b57d0; }
${K} body dialog#editDialog :is(input, select):focus { outline: none; box-shadow: inset 0 0 0 2px #a8c7fa; }
${K} body main.us-page .us-list tbody tr[data-groups] > :is(td[data-label="Last login"], td[data-label="Devices"])::before { color: #9aa0a6; }
/* 🔴 round 7: Users' Edit window fields at 400 as every window's; Activity's filters at 400 as the dates beside them; Partner
   Universities' date in Roboto as its neighbours. */
${A} body dialog#editDialog input, ${A}${OFFICE} body :is(#fPerson, #fType, #fSearch) { font-weight: 400; }
${A}${OFFICE} body #editor .p-date-text { font-family: var(--cr-font); }
`;

// 🔴 CSS CHANGED (2026-12-04): the Follow-up Team's All Students (followup.html, its own style block, design F1 of 25 Nov and the
// Today greys of 28 Nov) | from: the Apple look's parts written again in Chrome colours: a grey 1px frame round each panel (#c4c7c5,
// 8px corners, no shadow), a grey box with a white raised chosen pill for the views, grey filled interest chips with a blue filled
// chosen one, a white outlined pill search, the page's line under the title at 17px 500, initials #1f1f1f on pale blue | to: the
// Mock and Application Teams' Today, the same parts: panels as their task card (white, 12px corners, Google's first shadow, no
// frame; dark #292a2d), the views as their underlined tabs (Google Sans 14px 500, the chosen one blue with a 3px line), the interest
// chips as their 32px filter chips (8px corners, #c4c7c5 outline, chosen #d3e3fd with #041e49), the search as their Today search
// (#e9eef6 with a 1px #747775 ring, 8px corners; dark #3c4043) with its magnifier back, the line under the title 15px 400 #444746 as on every other page,
// the initials #041e49 (dark: the Mock Team's #303134) | why: the owner, 4 Dec 2026 (answer 23): the Follow-up Team in the same
// Chrome look, matched part by part to the Application and Mock Teams' pages; the layout is unchanged. Also a person in more than
// one team (kind 'all'): the Today they see until they choose their own team | from: a grey box with a white raised Today / Later,
// blue filled kind pills, a white search | to: the Today tabs, filter chips and search tint of the teams' Today.
const HAND7 = `
/* ---- the Follow-up Team's All Students (followup.html) in the Chrome look ---- */
/* Panels (Tasks for you, the list): the Mock Team's task card. */
${A} body .fu-page .fu-panel { border: 0; border-radius: 12px; box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
${L} body .fu-page .fu-panel { background: #fff; }
${K} body .fu-page .fu-panel { background: #292a2d; }
/* The line under the title, as on every other page. */
${A} body .fu-page .p-head #lead { font-size: 15px; font-weight: 400; }
${L} body .fu-page .p-head #lead { color: #444746; }
${K} body .fu-page .p-head #lead { color: #c4c7c5; }
/* The views (Follow Up Pending, Followed Up ... All): underlined tabs, as the Today tabs; the count in the tab's own colour. */
${A} body .fu-page .fu-seg { gap: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: transparent; }
${A} body .fu-page .fu-seg button { position: relative; min-height: 48px; padding: 0 20px; border: 0; border-radius: 0; box-shadow: none; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A} body .fu-page .fu-seg button i { color: inherit; font-weight: 500; }
${A} body .fu-page .fu-seg button.on::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: currentColor; }
${L} body .fu-page .fu-seg button { background: transparent; color: #444746; }
${L} body .fu-page .fu-seg button:hover { background: rgba(68, 71, 70, .06); }
${L} body .fu-page .fu-seg button.on { background: transparent; color: #0b57d0; }
${K} body .fu-page .fu-seg button { background: transparent; color: #c4c7c5; }
${K} body .fu-page .fu-seg button:hover { background: rgba(227, 227, 227, .08); }
${K} body .fu-page .fu-seg button.on { background: transparent; color: #a8c7fa; }
/* Interest: the Today filter chips. */
${A} body .fu-page .fu-chip { min-height: 32px; padding: 0 12px; border-radius: 8px; box-shadow: none; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A} body .fu-page .fu-chip i { opacity: 1; }
${L} body .fu-page .fu-chip { border: 1px solid #c4c7c5; background: transparent; color: #444746; }
${L} body .fu-page .fu-chip:hover { background: rgba(68, 71, 70, .08); }
${L} body .fu-page .fu-chip.on, ${L} body .fu-page .fu-chip.on:hover { border-color: #d3e3fd; background: #d3e3fd; color: #041e49; }
${K} body .fu-page .fu-chip { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
${K} body .fu-page .fu-chip:hover { background: rgba(227, 227, 227, .08); }
${K} body .fu-page .fu-chip.on, ${K} body .fu-page .fu-chip.on:hover { border-color: #004a77; background: #004a77; color: #c2e7ff; }
${L} body .fu-page .fu-tags > span { color: #444746; }
${K} body .fu-page .fu-tags > span { color: #c4c7c5; }
/* The search: the Today search (tint, a 1px ring, 8px corners; a 2px blue ring when typing), the magnifier kept. */
${A} body .fu-page input.fu-search { border: 0; border-radius: 8px; box-shadow: inset 0 0 0 1px #747775; outline: 0; }
${L} body .fu-page input.fu-search { background-color: #e9eef6; color: #1f1f1f; }
${K} body .fu-page input.fu-search { background-color: #3c4043; color: #e8eaed; }
/* Its magnifier (approved on 28 Nov, never seen: the first search rule's background shorthand took it away), in Chrome's greys. */
${A} body .fu-page input.fu-search { background-repeat: no-repeat; background-position: 15px 50%; background-size: 16px; }
${L} body .fu-page input.fu-search { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23444746' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M20 20l-3.5-3.5'/%3E%3C/svg%3E"); }
${K} body .fu-page input.fu-search { background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23c4c7c5' stroke-width='2' stroke-linecap='round'%3E%3Ccircle cx='11' cy='11' r='7'/%3E%3Cpath d='M20 20l-3.5-3.5'/%3E%3C/svg%3E"); }
${L} body .fu-page input.fu-search:focus { box-shadow: inset 0 0 0 2px #0b57d0; }
${K} body .fu-page input.fu-search:focus { box-shadow: inset 0 0 0 2px #a8c7fa; }
/* A task's updates open on the card itself, so the box to write in shows as the Mock Team's opened task draws it (a tinted box on
   the card; on the old grey band the two were the same colour). */
${L} body .fu-page .fu-thread, ${K} body .fu-page .fu-thread { background: transparent; }
/* Confirm Withdrawn: outlined with red words, as every other danger button in the Chrome look. */
${L} body .fu-page .fu-btns .btn.red:not(:disabled) { color: #b3261e; }
${L} body .fu-page .fu-btns .btn.red:hover:not(:disabled) { background: rgba(179, 38, 30, .08); }
${K} body .fu-page .fu-btns .btn.red:not(:disabled) { color: #f2b8b5; }
${K} body .fu-page .fu-btns .btn.red:hover:not(:disabled) { background: rgba(242, 184, 181, .08); }
/* In dark: a stage stays plain coloured words as in light (dark.css gave Withdrawn and Hold their pale light fill in dark), and a
   missing answer is marked in Chrome's one dark red, as every window's error. */
${K} body .fu-page .fu-stage { background: transparent; }
${K} body .fu-page .fu-stage.gone { color: #f2b8b5; }
${K} body .fu-page .fu-stage.hold { color: #fcad70; }
${K} body .fu-page .fu-stage.app { color: #a8c7fa; }
${K} body .fu-page .fu-strip .bad { box-shadow: inset 0 0 0 2px #f2b8b5; }
${K} body .fu-page :is(.fu-err, .fu-strip .fu-req) { color: #f2b8b5; }
/* Your email and signature, opened in a window over this page (Add email in the account menu): one flat part of the window, as the
   page of the other teams is one flat card (no box in a box). */
${A} body dialog.p-dialog .ss-card { border-color: transparent; box-shadow: none; }
${L} body dialog.p-dialog .ss-card { background: transparent; }
${K} body dialog.p-dialog .ss-card { background: transparent; }
/* The initials before each name: the Mock Team's avatar. */
${A} body .fu-page .fu-av { font-weight: 500; }
${L} body .fu-page .fu-av { background: #d3e3fd; color: #041e49; }
${K} body .fu-page .fu-av { background: #303134; color: #e8eaed; }

/* ---- a person in more than one team (kind 'all'): the Today they see until they choose their own team, in the same parts ---- */
/* Today and Later: the Today tabs; the kinds of task: the Today filter chips; the search: the Today search's tint. */
${A}.app-all body .td-views { gap: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: transparent; }
${A}.app-all body .td-views .td-view { position: relative; min-height: 48px; padding: 0 20px; border: 0; border-radius: 0; box-shadow: none; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A}.app-all body .td-views .td-view .td-view-n { background: transparent; color: inherit; }
${A}.app-all body .td-views .td-view[aria-selected="true"]::after { content: ""; position: absolute; left: 12px; right: 12px; bottom: 0; height: 3px; border-radius: 3px 3px 0 0; background: currentColor; }
${L}.app-all body .td-views .td-view { background: transparent; color: #444746; }
${L}.app-all body .td-views .td-view:hover { background: rgba(68, 71, 70, .06); }
${L}.app-all body .td-views .td-view[aria-selected="true"] { background: transparent; color: #0b57d0; }
${K}.app-all body .td-views .td-view { background: transparent; color: #c4c7c5; }
${K}.app-all body .td-views .td-view:hover { background: rgba(227, 227, 227, .08); }
${K}.app-all body .td-views .td-view[aria-selected="true"] { background: transparent; color: #a8c7fa; }
${A}.app-all body .td-filter .td-filter-pill { min-height: 32px; padding: 0 12px; border-radius: 8px; box-shadow: none; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${A}.app-all body .td-filter .td-filter-pill .td-filter-n { background: transparent; color: inherit; }
${L}.app-all body .td-filter .td-filter-pill { border: 1px solid #c4c7c5; background: transparent; color: #444746; }
${L}.app-all body .td-filter .td-filter-pill:hover { background: rgba(68, 71, 70, .08); }
${L}.app-all body .td-filter .td-filter-pill[aria-selected="true"] { border-color: #d3e3fd; background: #d3e3fd; color: #041e49; }
${K}.app-all body .td-filter .td-filter-pill { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
${K}.app-all body .td-filter .td-filter-pill:hover { background: rgba(227, 227, 227, .08); }
${K}.app-all body .td-filter .td-filter-pill[aria-selected="true"] { border-color: #004a77; background: #004a77; color: #c2e7ff; }
${L}.app-all body .td-search .td-search-input { background-color: #e9eef6; }
${K}.app-all body .td-search .td-search-input { background-color: #3c4043; }
/* 🔴 CSS CHANGED (2026-12-04): the Today of a person in more than one team (review of 4 Dec 2026) | from: the count of Today and Later
   in a padded pill with the red "something new" dot in the tab's corner, far right of the count; the open and close arrow of each
   task pale grey on a pale tint (hard to see in light); the opened task's details in a framed grey box with two hairlines at different
   places | to: the count plain and the dot just after it, as on the Application Team's Today tabs; the arrow dark grey (light grey in
   dark) on no tint, with a soft tint under the pointer, as Chrome's icon buttons; the details one flat tinted part with no frame and no
   hairlines, its labels in the softer grey of dark, as the Application Team's opened task | why: the same parts look the same for every team */
${A}.app-all body .td-views .td-view .td-view-n { min-width: 0; padding: 0; }
${A}.app-all body .td-views .td-view .td-view-dot { top: 6px; right: 8px; }
${A}.app-all body .tdx-chev { background: transparent; }
${L}.app-all body .tdx-chev::before { border-color: #444746; }
${L}.app-all body .tdx-head:hover .tdx-chev, ${L}.app-all body .tdx-chev:hover { background: rgba(68, 71, 70, .08); }
${K}.app-all body .tdx-chev::before { border-color: #c4c7c5; }
${K}.app-all body .tdx-head:hover .tdx-chev, ${K}.app-all body .tdx-chev:hover { background: rgba(227, 227, 227, .08); }
${A}.app-all body .tdx-facts { padding: 16px 20px; border: 0; border-radius: 12px; }
${A}.app-all body .tdx-facts .tdx-fact.is-contact { padding-top: 0; border-top: 0; }
${L}.app-all body .tdx-facts { background: #f8fafd; }
${K}.app-all body .tdx-facts { background: #202124; }
${K}.app-all body .tdx-facts .tdx-label { color: #9aa0a6; }
`;

// Version 1.6 (E1, E2, D4): the Partners pages' compact list and side panel, and the Data readings line on Universities, in light and dark.
const HAND8 = `
/* ---- the Partners pages (Partner Universities, B2B Partners, Agents): the compact list, its filter and the side panel ---- */
/* The search: Chrome's pill search (tint, no box inside), a blue ring while typing. */
${A} body .bp-search { border: 0; border-radius: 20px; box-shadow: none; }
${A} body .bp-search input, ${A} body .bp-search input:focus { height: 38px; padding: 0; border: 0; border-radius: 0; box-shadow: none; outline: 0; background: transparent; font-family: var(--cr-font); font-size: 14px; }
${L} body .bp-search { background: #e9eef6; color: #444746; }
${L} body .bp-search input { color: #1f1f1f; }
${L} body .bp-search:focus-within { box-shadow: 0 0 0 2px #0b57d0; }
${K} body .bp-search { background: #3c4043; color: #c4c7c5; }
${K} body .bp-search input { color: #e8eaed; }
${K} body .bp-search:focus-within { box-shadow: 0 0 0 2px #a8c7fa; }
/* The status chips: the Today filter chips. */
${A} body .bp-chip { min-height: 32px; padding: 0 12px; border-radius: 8px; box-shadow: none; font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${L} body .bp-chip { border: 1px solid #c4c7c5; background: transparent; color: #444746; }
${L} body .bp-chip:hover { background: rgba(68, 71, 70, .08); }
${L} body .bp-chip.is-on, ${L} body .bp-chip.is-on:hover { border-color: #d3e3fd; background: #d3e3fd; color: #041e49; }
${K} body .bp-chip { border: 1px solid #8e918f; background: transparent; color: #c4c7c5; }
${K} body .bp-chip:hover { background: rgba(227, 227, 227, .08); }
${K} body .bp-chip.is-on, ${K} body .bp-chip.is-on:hover { border-color: #004a77; background: #004a77; color: #c2e7ff; }
${L} body .bp-count { color: #444746; }
${K} body .bp-count { color: #c4c7c5; }
/* The table: one white card (the dark card in dark), hairlines between rows, a soft tint under the pointer. */
${A} body .bp-table-wrap { border: 0; border-radius: 12px; }
${L} body .bp-table-wrap { background: #fff; box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
${K} body .bp-table-wrap { background: #292a2d; box-shadow: none; }
${A} body .bp-table th { font-family: var(--cr-title); font-size: 13px; font-weight: 500; background: transparent; }
${L} body .bp-table :is(th, td) { border-bottom: 1px solid #e1e3e1; }
${K} body .bp-table :is(th, td) { border-bottom: 1px solid #3c4043; }
${A} body .bp-table tbody tr:last-child td { border-bottom: 0; }
${L} body .bp-table th { color: #444746; }
${K} body .bp-table th { color: #c4c7c5; }
${L} body .bp-table td { background: transparent; color: #1f1f1f; }
${K} body .bp-table td { background: transparent; color: #e8eaed; }
${L} body .bp-table tbody tr.is-link:hover td { background: #f0f4f9; }
${K} body .bp-table tbody tr.is-link:hover td { background: #303134; }
/* The mark before each name: the Mock Team's round avatar (a logo keeps its own white tile). */
${A} body .bp-table .bp-avatar { width: 36px; height: 36px; border: 0; border-radius: 50%; font-family: var(--cr-title); font-size: 13px; font-weight: 500; }
${L} body .bp-table .bp-avatar { background: #d3e3fd; color: #041e49; }
${K} body .bp-table .bp-avatar { background: #004a77; color: #c2e7ff; }
${A} body .bp-table .bp-avatar.has-logo { padding: 2px; border-radius: 8px; }
${L} body .bp-table .bp-avatar.has-logo { border: 1px solid #e1e3e1; background: #fff; }
${K} body .bp-table .bp-avatar.has-logo { border: 1px solid #5f6368; background: #fff; }
/* Names and words in a row: one line each, the long ones cut with dots. */
${A} body .bp-row-name { font-family: var(--cr-title); font-size: 14.5px; font-weight: 500; background: transparent; box-shadow: none; }
${L} body .bp-row-name { color: #1f1f1f; }
${K} body .bp-row-name { color: #e8eaed; }
${L} body .bp-row-name:hover { color: #0b57d0; }
${K} body .bp-row-name:hover { color: #a8c7fa; }
${A} body .bp-table .bp-lines { max-width: 220px; }
${A} body .bp-table .bp-lines > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${A} body .bp-table td:is(.bp-c-agreement, .bp-c-place) { white-space: nowrap; }
${L} body :is(.bp-row-sub, .bp-table .bp-muted, .bp-num-cell small, .bp-past-note, .bp-inuse) { color: #444746; }
${K} body :is(.bp-row-sub, .bp-table .bp-muted, .bp-num-cell small, .bp-past-note, .bp-inuse) { color: #c4c7c5; }
${L} body .bp-row-link { color: #0b57d0; }
${K} body .bp-row-link { color: #a8c7fa; }
${L} body .bp-table tr.is-ended .bp-row-name { color: #444746; }
${K} body .bp-table tr.is-ended .bp-row-name { color: #c4c7c5; }
/* Past partners: a quiet heading that opens the Ended ones. */
${A} body .bp-past-head { font-family: var(--cr-title); font-size: 15px; font-weight: 500; }
${L} body .bp-past-head { color: #444746; }
${K} body .bp-past-head { color: #c4c7c5; }
${L} body .bp-ended { color: #a04100; }
${K} body .bp-ended { color: #fcad70; }
/* The side panel: Material's modal side sheet (the frame colour, 16px corners on the open side, a dark scrim behind). */
${L} body .bp-sheet { background: #f8fafd; }
${K} body .bp-sheet { background: #202124; box-shadow: 0 4px 8px 3px rgba(0, 0, 0, .3), 0 1px 3px rgba(0, 0, 0, .5); }
${L} body .bp-sheet-bar { border-bottom: 1px solid #e1e3e1; }
${K} body .bp-sheet-bar { border-bottom: 1px solid #3c4043; }
${A} body .bp-sheet-title { font-family: var(--cr-title); font-size: 14px; font-weight: 500; }
${L} body .bp-sheet-title { color: #444746; }
${K} body .bp-sheet-title { color: #c4c7c5; }
${A} body .bp-sheet-x { border: 0; border-radius: 50%; box-shadow: none; outline: 0; background: transparent; }
${L} body .bp-sheet-x { color: #444746; }
${K} body .bp-sheet-x { color: #c4c7c5; }
${L} body .bp-sheet-x:hover { background: rgba(68, 71, 70, .08); }
${K} body .bp-sheet-x:hover { background: rgba(227, 227, 227, .08); }
${L} body .bp-sheet-x:focus-visible { box-shadow: 0 0 0 2px #0b57d0; }
${K} body .bp-sheet-x:focus-visible { box-shadow: 0 0 0 2px #a8c7fa; }
${A} body .bp-sheet:focus { outline: 0; }
/* In the panel the editor is the page itself: no card in a card. */
${A} body .bp-sheet .bp-sheet-body { border: 0; border-radius: 0; box-shadow: none; background: transparent; }
/* The funnel at the top of the panel: a tinted box. */
${A} body .bp-sheet .bp-funnel { padding: 14px 16px; border: 0; border-radius: 12px; }
${L} body .bp-sheet .bp-funnel { background: #fff; box-shadow: 0 1px 2px rgba(60, 64, 67, .3), 0 1px 3px 1px rgba(60, 64, 67, .15); }
${K} body .bp-sheet .bp-funnel { background: #292a2d; box-shadow: none; }

/* ---- Data readings on Universities (Admin) and its notification on the bell ---- */
${A} body .rd-line { border: 0; border-radius: 16px; box-shadow: none; background: transparent; font-family: var(--cr-font); font-size: 13.5px; }
${L} body .rd-line { color: #444746; }
${K} body .rd-line { color: #c4c7c5; }
${L} body .rd-line:hover { background: rgba(68, 71, 70, .08); }
${K} body .rd-line:hover { background: rgba(227, 227, 227, .08); }
${L} body .rd-dot { background: #188038; }
${K} body .rd-dot { background: #6dd58c; }
${L} body .rd-line.is-bad { color: #b3261e; }
${K} body .rd-line.is-bad { color: #f2b8b5; }
${L} body .rd-line.is-bad .rd-dot { background: #b3261e; }
${K} body .rd-line.is-bad .rd-dot { background: #f2b8b5; }
/* 🔴 2026-12-04 fix round 1 of the review of task D: a college with no logo shows its initials in Chrome blue on the white logo box in
   the light look (they were white on white, every team); dark is unchanged. */
${L} body .up-hero :is(.up-logo, .up-logo span) { color: #0b57d0; }
/* 🔴 Version 1.6, D2: "Possible duplicates (n)" beside Data readings (amber dot), and its window: each pair side by side, the page kept
   in pale blue. */
${L} body .dup-line .rd-dot { background: #e8710a; }
${K} body .dup-line .rd-dot { background: #fcad70; }
${A} body .dup-page { border-radius: 12px; }
${L} body .dup-page { border: 1px solid #e7e9ee; background: transparent; }
${K} body .dup-page { border: 1px solid #444746; background: transparent; }
${L} body .dup-page.is-kept { border-color: #166534; background: #e6f2ea; } /* night 7 sweep: the canvas green, not Chrome blue */
${K} body .dup-page.is-kept { border-color: #0842a0; background: #0b2a5c; }
${L} body .dup-role { color: #69707c; }
${K} body .dup-role { color: #c4c7c5; }
${A} body .dup-name { font-family: var(--cr-title); font-weight: 500; }
${L} body .dup-name { color: #166534; }
${K} body .dup-name { color: #a8c7fa; }
${L} body :is(.rd-intro, .rd-what, .rd-facts dt) { color: #444746; }
${K} body :is(.rd-intro, .rd-what, .rd-facts dt) { color: #c4c7c5; }
${L} body .rd-nomail { color: #a04100; }
${K} body .rd-nomail { color: #fcad70; }
${A} body .rd-row { border-radius: 12px; }
${L} body .rd-row { border: 1px solid #e1e3e1; background: transparent; }
${K} body .rd-row { border: 1px solid #444746; background: transparent; }
${L} body .rd-row.is-failing { border-color: #f2b8b5; background: #fce8e6; }
${K} body .rd-row.is-failing { border-color: #8c1d18; background: #410e0b; }
${A} body .rd-name { font-family: var(--cr-title); font-size: 15px; font-weight: 500; }
${L} body :is(.rd-name, .rd-facts dd, .rd-text, .rd-todo) { color: #1f1f1f; }
${K} body :is(.rd-name, .rd-facts dd, .rd-text, .rd-todo) { color: #e8eaed; }
${A} body .rd-state { border-radius: 12px; font-family: var(--cr-title); font-size: 12.5px; font-weight: 500; }
${L} body .rd-state { background: #e6f4ea; color: #146c2e; }
${K} body .rd-state { background: #0f5223; color: #6dd58c; }
${L} body .rd-state.is-failing { background: #b3261e; color: #fff; }
${K} body .rd-state.is-failing { background: #f2b8b5; color: #601410; }
${L} body .rd-state:is(.is-waiting, .is-off) { background: #e9eef6; color: #444746; }
${K} body .rd-state:is(.is-waiting, .is-off) { background: #3c4043; color: #c4c7c5; }
${L} body .td-note.kind-reading.is-failing .td-note-av { background: #fce8e6; color: #b3261e; }
${K} body .td-note.kind-reading.is-failing .td-note-av { background: #410e0b; color: #f2b8b5; }
${L} body .td-note.kind-reading.is-working .td-note-av { background: #e6f4ea; color: #146c2e; }
${K} body .td-note.kind-reading.is-working .td-note-av { background: #0f5223; color: #6dd58c; }
/* 🔴 CSS CHANGED (2026-12-04): the student card's tab strip on paper (the full check of version 1.6, finding 5) | from: Chrome's 20px
   tab padding, so on A4 the strip ran out after CAS | to: 8px on paper only, so every tab and the open one fit; the screen is unchanged */
@media print {
${A} body.p-student #view .p-tabs.sc-tabs > button.sc-tab { min-height: 40px; padding: 0 8px; }
}
/* 🔴 CSS CHANGED (2026-12-04): the student card's tabs on a phone (the full check of version 1.6, teams 6) | from: Chrome's 20px tab
   padding under 600px too, so the teams' three tabs did not fit 390 wide | to: 8px there, so three to five tabs fit */
@media (max-width: 600px) {
${A} body.p-student #view .p-tabs.sc-tabs > button.sc-tab { padding: 0 8px; }
}
`;

// 🔴 CSS CHANGED (2026-12-06): the side menu in the approved canvas look (the owner, 6 Dec 2026: canvas "Simple card, every stage",
// boards "Menu · Admin, account menu open" and "Menu · every team, and folded", the look in full with IBM Plex Sans) | from: Chrome's
// 48px blue pills (#d3e3fd), Google Sans, Fold menu under the last page, the account menu with a red Log out | to: a grey column
// (#f4f5f7, a hairline on its right), 40px rows with 10px corners in IBM Plex Sans 14px, the chosen page grey (#e4e7ec) and semi-bold, a
// Search button at the top (the quick search of Ctrl K), small capital headings over Admin's pages, Fold menu and the account at the
// bottom under one hairline, a green initials circle, the account menu a white panel with Log out under a line | why: the approved
// menu design; the logo, its size and its motion are kept as they were (the owner: "don't delete our logo").
// 🔴 CSS CHANGED (2026-12-07): every window the Mock Team and the Application Team open outside the student card (Today's Mark as
// done?, Reschedule, Reassign, Edit the task, Change the tag, Reopen; Bookings' "has ended" Answer window; a short question) | from:
// Chrome's window (Google Sans 22px titles, 28px corners, a blue Save pill, a grey #f8fafd foot) | to: the card's canvas window
// (boards X1 and H3), taken line by line from student-details/simple-card.css so the two never differ | why: the owner, 7 Dec 2026:
// "so many pop-ups still in the old Chrome look" on the Mock Team's view. Only on pages other than the card (the card keeps its own six
// ids), one id above a plain hand rule (Chrome's outlined blue buttons carry four classes); Interview guidelines' upload window keeps its
// own hand-drawn measures, and the Assign a task finder (one more id) its own.
const CARD_WINDOWS = '\n' + fs.readFileSync(path.join(root, 'student-details', 'simple-card.css'), 'utf8').split('\n')
  .filter((l) => /^html body\.nc-page dialog\.(?:p|ui)-dialog:not\(#nc0\)/.test(l))
  .map((l) => l.replace(/^html body\.nc-page (dialog\.(?:p|ui)-dialog)(?::not\(#nc\d\))+/, `${A}.app-only body:where(:not(.nc-page)):not(#cw0) $1:where(:not(:has(.ig-win)))`)).join('\n') + `
/* The message after a save ("Saved on the student's card.", "Your slots are saved.") on every page of the teams, the card too: the
   canvas's type and ink (IBM Plex Sans 14px on #16181d, 10px corners), not Chrome's Roboto snackbar #303030 with 4px corners. */
${A}.app-only body:not(#cw0) .ui-toast { border: 0; border-radius: 10px; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A}.app-only body:not(#cw0) .ui-toast :is(.ui-toast-text, button) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 14px; font-weight: 500; letter-spacing: 0; }
${L}.app-only body:not(#cw0) .ui-toast { background: #16181d; color: #fff; }
${L}.app-only body:not(#cw0) .ui-toast .ui-toast-text { color: #fff; }
${L}.app-only body:not(#cw0) .ui-toast .ui-toast-action { color: #86efac; }
${L}.app-only body:not(#cw0) .ui-toast button:not(.ui-toast-action) { color: #c9cdd4; }
`;
const PLEX = `
@font-face { font-family: "IBM Plex Sans"; font-style: normal; font-weight: 100 700; font-display: swap; src: url("/fonts/ibm-plex-sans-latin.woff2") format("woff2"); unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD; }
@font-face { font-family: "IBM Plex Sans"; font-style: normal; font-weight: 100 700; font-display: swap; src: url("/fonts/ibm-plex-sans-latin-ext.woff2") format("woff2"); unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+20A0-20AB, U+20AD-20C0, U+2C60-2C7F, U+A720-A7FF; }
`;
const HAND9 = `
${A} body .niec-header, ${A} body .niec-header :is(a, button, span, b, kbd, .niec-nav a, .niec-name b, .niec-account-name, .niec-sep, .niec-sep span) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L} body .niec-header { background: #f4f5f7; color: #16181d; box-shadow: none; border-right: 1px solid #e7e9ee; -webkit-backdrop-filter: none; backdrop-filter: none; }
${K} body .niec-header { background: #1c1d20; color: #e8eaed; box-shadow: none; border-right: 1px solid #303236; -webkit-backdrop-filter: none; backdrop-filter: none; }
/* The pages: 40px rows, 10px corners, 14px words; the chosen one grey and semi-bold. */
/* The mark of the canvas (the owner, 6 Dec 2026): a 32px green square with SR, the name beside it in 15px semi-bold; no line under it. */
${A} body .niec-header .niec-brand { display: flex; flex-direction: row; align-items: center; justify-content: flex-start; gap: 10px; min-height: 0; height: auto; margin: 0; padding: 4px 10px 22px; border: 0; border-bottom: 0; background: none; text-decoration: none; }
${A} body .niec-header .niec-sr { display: grid; place-items: center; flex: 0 0 32px; width: 32px; height: 32px; border-radius: 8px; background: #14532d; color: #fff; font: 600 13px/1 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A} body .niec-header .niec-brand-name { display: block; font: 600 15px/1.25 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; white-space: nowrap; }
${L} body .niec-header .niec-brand-name { color: #16181d; }
/* The "Skip to content" link (seen on the first Tab): the menu's font and green, not Roboto on Chrome blue (live polish, 7 Dec 2026). */
${A} body a.niec-skip { font: 500 14px/1.2 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; border-radius: 10px; }
${L} body a.niec-skip { background: #14532d; color: #ffffff; }
${L} body a.niec-skip:is(:focus, :focus-visible) { outline: 2px solid #14532d; }
${K} body .niec-header .niec-brand-name { color: #f1f3f5; }
${A} body .niec-nav { gap: 2px; }
${A} body .niec-nav a { min-height: 40px; height: 40px; padding: 0 14px; gap: 12px; border-radius: 10px; font-size: 14px; font-weight: 400; box-shadow: none; }
${A} body .niec-nav a .niec-ico { flex: 0 0 18px; width: 18px; height: 18px; }
${A} body .niec-nav a .niec-ico svg { width: 18px; height: 18px; stroke-width: 1.7; }
${A} body .niec-nav a .niec-lbl { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
/* The words inside a row, Search and the heading take the row's own size and weight (the page's 15px / 500 rule must not reach them). */
${A} body .niec-header :is(.niec-lbl, .niec-search-lbl, .niec-sep span, .niec-fold-lbl) { font-size: inherit; font-weight: inherit; line-height: inherit; letter-spacing: inherit; }
${A} body .niec-nav a[aria-current="page"] { font-weight: 600; }
${L} body .niec-nav a, ${L} body .niec-nav a .niec-ico { color: #3d434d; background: transparent; }
${L} body .niec-nav a:hover { background: rgba(22, 24, 29, .05); color: #16181d; }
${L} body .niec-nav a:hover .niec-ico { color: #16181d; }
${L} body .niec-nav a[aria-current="page"], ${L} body .niec-nav a[aria-current="page"]:hover, ${L} body .niec-nav a[aria-current="page"] .niec-ico { background: #e4e7ec; color: #16181d; }
${L} body .niec-nav a[aria-current="page"] .niec-ico { background: transparent; }
${K} body .niec-nav a, ${K} body .niec-nav a .niec-ico { color: #c9cdd4; background: transparent; }
${K} body .niec-nav a:hover { background: rgba(255, 255, 255, .06); color: #f1f3f5; }
${K} body .niec-nav a:hover .niec-ico { color: #f1f3f5; }
${K} body .niec-nav a[aria-current="page"], ${K} body .niec-nav a[aria-current="page"]:hover, ${K} body .niec-nav a[aria-current="page"] .niec-ico { background: #33363b; color: #f1f3f5; }
${K} body .niec-nav a[aria-current="page"] .niec-ico { background: transparent; }
/* The red count on Today. */
${A} body .niec-nav .niec-badge { position: static; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; background: #b42318; color: #fff; font: 600 12px/20px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; text-align: center; box-shadow: none; }
/* The heading over Admin's pages: small capitals, no line. */
${A} body .niec-header .niec-sep { margin: 0; padding: 18px 14px 6px; border: 0; font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
${L} body .niec-header .niec-sep, ${L} body .niec-header .niec-sep span { color: #69707c; border-top-color: transparent; }
${K} body .niec-header .niec-sep, ${K} body .niec-header .niec-sep span { color: #9aa1ab; border-top-color: transparent; }
/* Search, at the top: a white field-like button with the keyboard shortcut. */
${A} body .niec-header .niec-search { display: flex; align-items: center; gap: 10px; width: 100%; height: 40px; margin: 0 0 10px; padding: 0 12px; box-sizing: border-box; border-radius: 10px; font-size: 14px; font-weight: 400; text-align: left; cursor: pointer; box-shadow: none; }
${A} body .niec-header .niec-search .niec-ico { display: grid; place-items: center; flex: 0 0 18px; width: 18px; height: 18px; }
${A} body .niec-header .niec-search .niec-ico svg { width: 17px; height: 17px; }
${A} body .niec-header .niec-search .niec-search-lbl { flex: 1 1 auto; }
${A} body .niec-header .niec-search .niec-kbd { padding: 1px 6px; border-radius: 5px; font-size: 11px; font-weight: 500; line-height: normal; }
${L} body .niec-header .niec-search { background: #fff; border: 1px solid #e1e4ea; color: #69707c; }
${L} body .niec-header .niec-search:hover { border-color: #c4c9d1; color: #3d434d; }
${L} body .niec-header .niec-search .niec-kbd { color: #666d79; background: #f0f2f5; border: 1px solid #e1e4ea; }
${K} body .niec-header .niec-search { background: #26282c; border: 1px solid #3a3d42; color: #9aa1ab; }
${K} body .niec-header .niec-search:hover { border-color: #565a61; color: #e8eaed; }
${K} body .niec-header .niec-search .niec-kbd { color: #d5d9de; background: #303236; border: 1px solid #3a3d42; }
${A} body .niec-header .niec-search:focus-visible { outline: 2px solid #2f6feb; outline-offset: 2px; }
/* Fold menu and the account, at the bottom under one hairline. */
${A} body .niec-header .niec-toggle { border-radius: 10px; font-size: 14px; font-weight: 500; box-shadow: none; }
${L} body .niec-header .niec-toggle { color: #3d434d; background: #fff; border: 1px solid #e7e9ee; }
${L} body .niec-header .niec-toggle:hover { background: #f0f2f5; color: #16181d; }
${K} body .niec-header .niec-toggle { color: #c9cdd4; background: #26282c; border: 1px solid #3a3d42; }
${K} body .niec-header .niec-toggle:hover { background: #303236; color: #f1f3f5; }
${A} body .niec-header .niec-account-btn { min-height: 56px; padding: 10px 8px; gap: 10px; border-radius: 10px; }
${L} body .niec-header .niec-account { border-top: 1px solid #e7e9ee; }
${K} body .niec-header .niec-account { border-top: 1px solid #303236; }
${L} body .niec-header .niec-account-btn:hover, ${L} body .niec-header .niec-account-btn[aria-expanded="true"] { background: #e4e7ec; }
${K} body .niec-header .niec-account-btn:hover, ${K} body .niec-header .niec-account-btn[aria-expanded="true"] { background: #33363b; }
${A} body .niec-header .niec-avatar { flex: 0 0 36px; width: 36px; height: 36px; border-radius: 50%; font-size: 13px; font-weight: 600; background-image: none; }
${L} body .niec-header .niec-avatar { background: #e6f2ea; color: #14532d; }
${K} body .niec-header .niec-avatar { background: #14532d; color: #dcfce7; }
${A} body .niec-header .niec-account-name { font-size: 14px; font-weight: 500; }
/* A long account name ends in "..." inside the menu's width: at 130px it was wider than the 0.9 menu's text column (answer 58), which
   cut it mid-letter with no dots ("Palpa Branch Dem"; fresh eyes, 8 Dec 2026). The whole name is on the button's title. */
${A} body .niec-header .niec-account-name { max-width: 100%; }
/* The role under the name is 12px as drawn; two more id tests than the live rule that sets every small label to 13px. */
${A} body:not(#qa1):not(#qa2) .niec-header .niec-account-role { font-size: 12px; font-weight: 400; }
${L} body .niec-header .niec-account-name { color: #16181d; }
${L} body .niec-header :is(.niec-account-role, .niec-caret) { color: #69707c; }
${K} body .niec-header .niec-account-name { color: #f1f3f5; }
${K} body .niec-header :is(.niec-account-role, .niec-caret) { color: #9aa1ab; }
/* The account menu: a white panel; the name and username on top, Log out under a line. */
${A} body .niec-header .niec-menu { padding: 6px; border-radius: 12px; }${L} body .niec-header .niec-menu { background: #fff; color: #16181d; border: 1px solid #e1e4ea; box-shadow: 0 12px 32px rgba(22, 24, 29, .12), 0 2px 6px rgba(22, 24, 29, .06); }
${K} body .niec-header .niec-menu { background: #26282c; color: #e8eaed; border: 1px solid #3a3d42; box-shadow: 0 12px 32px rgba(0, 0, 0, .5); }
${A} body .niec-header .niec-menu-head { display: flex; flex-direction: column; gap: 2px; padding: 10px 14px 12px; margin-bottom: 6px; }
${A} body .niec-header .niec-menu-head b { font-size: 14px; font-weight: 600; }
${A} body .niec-header .niec-menu-head span { font-size: 12px; font-weight: 400; }
${L} body .niec-header .niec-menu-head { border-bottom: 1px solid #f0f2f5; }
${L} body .niec-header .niec-menu-head b { color: #16181d; }
${L} body .niec-header .niec-menu-head span { color: #69707c; }
${K} body .niec-header .niec-menu-head { border-bottom: 1px solid #3a3d42; }
${K} body .niec-header .niec-menu-head b { color: #f1f3f5; }
${K} body .niec-header .niec-menu-head span { color: #9aa1ab; }
${A} body .niec-header .niec-menu :is(a, button) { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 40px; height: auto; margin: 0; padding: 0 14px; border: 0; border-radius: 8px; font-size: 14px; font-weight: 400; text-align: left; }
${L} body .niec-header .niec-menu :is(a, button), ${L} body .niec-header .niec-menu .niec-logout { color: #16181d; background: transparent; }
${L} body .niec-header .niec-menu :is(a, button):hover, ${L} body .niec-header .niec-menu .niec-logout:hover { background: #f0f2f5; color: #16181d; }
${K} body .niec-header .niec-menu :is(a, button), ${K} body .niec-header .niec-menu .niec-logout { color: #e8eaed; background: transparent; }
${K} body .niec-header .niec-menu :is(a, button):hover, ${K} body .niec-header .niec-menu .niec-logout:hover { background: #33363b; color: #f1f3f5; }
${A} body .niec-header .niec-menu .niec-logout { position: relative; margin-top: 13px; border-radius: 8px; }
${A} body .niec-header .niec-menu .niec-logout::before { content: ""; position: absolute; left: 0; right: 0; top: -7px; height: 1px; }
${L} body .niec-header .niec-menu .niec-logout::before { background: #f0f2f5; }
${K} body .niec-header .niec-menu .niec-logout::before { background: #3a3d42; }
${A} body .niec-header .niec-menu .niec-menu-note { font-size: 12px; font-weight: 400; }
${L} body .niec-header .niec-menu .niec-menu-note { color: #69707c; }
${K} body .niec-header .niec-menu .niec-menu-note { color: #9aa1ab; }
${A} body .niec-header .niec-menu a[aria-current="page"] { font-weight: 600; }
@media (min-width: 901px) {
${A} body .niec-header { padding: 20px 12px; gap: 2px; }
${A} body .niec-header .niec-nav { margin: 0; }
${A} body .niec-header .niec-toggle { order: 8; width: 100%; height: 40px; margin: 0; padding: 0 12px; gap: 10px; }
${A} body .niec-header .niec-fold-ico { transform: none; flex: 0 0 18px; width: 18px; height: 18px; }
${A} body .niec-header .niec-fold-ico svg { width: 18px; height: 18px; }
${A} body .niec-header .niec-account { order: 7; margin: auto 0 0; padding: 0; }
/* The menu at the canvas size: the page is drawn at 80% (answer 14), the menu at 100%. Its width is set on the screen (232px open,
   72px folded); the room the page leaves for it (--side-w, in the page's own size) is that width over the page's zoom. */
/* The menu's own scale (the owner, 7 Dec 2026: "the menu looks too big next to the pages; a little smaller, just to balance the sizes"):
   0.9 of the canvas size, between the canvas (1) and the pages (0.82). The page beside it follows through --side-w. */
${A} { --sr360-menu: 0.9; --side-w: calc(232px * var(--sr360-menu) / var(--sr360-z, 1)); }
${A}[data-nav="closed"] { --side-w: calc(72px * var(--sr360-menu) / var(--sr360-z, 1)); }
${A} body .niec-header { width: 232px; }
${A}[data-nav="closed"] body .niec-header { width: 72px; }
${A} body .niec-header { zoom: calc(var(--sr360-menu, 1) / var(--sr360-z, 1)); }
${A}[data-nav="closed"] body .niec-header { padding: 16px 12px 12px; align-items: center; gap: 4px; }
${A}[data-nav="closed"] body .niec-header .niec-brand { justify-content: center; padding: 4px 0 22px; }
${A}[data-nav="closed"] body .niec-header .niec-sr { flex-basis: 36px; width: 36px; height: 36px; border-radius: 9px; }
${A}[data-nav="closed"] body .niec-header .niec-brand-name { display: none; }
${A}[data-nav="closed"] body .niec-header .niec-search { width: 48px; padding: 0; justify-content: center; }
${A}[data-nav="closed"] body .niec-header :is(.niec-search-lbl, .niec-kbd) { display: none; }
${A}[data-nav="closed"] body .niec-header .niec-nav { gap: 4px; }
${A}[data-nav="closed"] body .niec-header .niec-nav a { width: 48px; height: 44px; min-height: 44px; padding: 0; justify-content: center; }
${A}[data-nav="closed"] body .niec-header .niec-nav a .niec-ico, ${A}[data-nav="closed"] body .niec-header .niec-nav a .niec-ico svg { width: 20px; height: 20px; flex-basis: 20px; }
${A}[data-nav="closed"] body .niec-header .niec-nav .niec-badge { position: absolute; top: 5px; left: auto; right: 6px; min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; font-size: 10px; line-height: 16px; }
${A}[data-nav="closed"] body .niec-header .niec-sep { display: block; width: 28px; height: 1px; margin: 12px auto; padding: 0; overflow: hidden; color: transparent; }
${L}[data-nav="closed"] body .niec-header .niec-sep { background: #e1e4ea; }
${K}[data-nav="closed"] body .niec-header .niec-sep { background: #303236; }
${A}[data-nav="closed"] body .niec-header .niec-sep span { display: none; }
${A}[data-nav="closed"] body .niec-header .niec-fold-ico { transform: rotate(180deg); }
${A}[data-nav="closed"] body .niec-header .niec-toggle { width: 48px; padding: 0; justify-content: center; }
${A}[data-nav="closed"] body .niec-header .niec-account { width: 48px; border-top: 0; }
${A}[data-nav="closed"] body .niec-header .niec-account-btn { width: 48px; min-height: 44px; padding: 0; justify-content: center; background: transparent; }
${A}[data-nav="closed"] body .niec-header .niec-avatar { flex-basis: 36px; width: 36px; height: 36px; font-size: 13px; }
}
@media (max-width: 900px) {
${A} body .niec-header .niec-search { order: 2; width: 44px; height: 44px; margin: 0; padding: 0; justify-content: center; flex: 0 0 44px; }
${A} body .niec-header :is(.niec-search-lbl, .niec-kbd) { display: none; }
${A} body .niec-header .niec-account, ${L} body .niec-header .niec-account, ${K} body .niec-header .niec-account { border-top: 0; padding-top: 0; }
${L} body .niec-header, ${K} body .niec-header { border-right: 0; }
}
`;

// 🔴 CSS CHANGED (2026-12-06): Interview guidelines in the approved canvas look (the owner, 6 Dec 2026: canvas "Simple card, every
// stage", section "Interview guidelines in the same look", boards G1 to G4) | from: Chrome's look (blue chosen University, round
// tonal-blue buttons, coloured letter marks, Material segmented tabs) | to: the canvas: IBM Plex Sans, a white page, two white cards
// with a hairline (#e7e9ee) and 12px corners, a grey pill for All / With guidelines, the chosen University pale green, letter marks
// white with green letters, Upload guideline tonal green, Download outlined, Full screen and Remove 40px squares, the chosen file
// outlined green, the file on a grey reading area, the upload window with lines under its title and over its buttons | why: the
// approved design; the layout and what each team may do are unchanged (light only, answer 44).
const IG_PAGE = `${A} body #page.ig-page`;
const IG_DLG = `${A} body dialog.p-dialog`;
const IG_FONT = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
const HAND_IG = `
${L} body.ig-body { background: #fff; }
/* the page fills the width beside the menu, as on the boards (a rule for every page holds pages at 1200px and centres them) */
${A} body.ig-body main#page.ig-page { max-width: none; width: 100%; margin: 0; padding: 28px 40px 28px; }
/* the line under the title stays (a rule for every page hides a line under a page's title) */
${IG_PAGE} .p-head > div > h1 ~ p.ig-sub:not(:empty) { display: block; }
${IG_PAGE}, ${IG_PAGE} :is(h1, h2, h3, p, button, a, input, span, b, label, article), ${IG_DLG}:has(.ig-win), ${IG_DLG}:has(.ig-win) :is(h2, p, button, a, input, span, b, label, div) { font-family: ${IG_FONT}; letter-spacing: 0; }
${IG_PAGE} .p-head { align-items: flex-end; margin-bottom: 20px; }
${IG_PAGE} .p-head h1 { margin: 0; font: 600 26px/1.2 ${IG_FONT}; letter-spacing: -.01em; color: #16181d; }
${IG_PAGE} .p-head .ig-sub { margin: 6px 0 0; font: 400 14px/1.4 ${IG_FONT}; color: #69707c; }
${IG_PAGE} .ig-sub:empty { display: none; }
${IG_PAGE} .ig-grid { gap: 16px; }
${IG_PAGE} .ig-panel { border: 1px solid #e7e9ee; border-radius: 12px; background: #fff; box-shadow: none; }
${IG_PAGE} .ig-side { padding: 14px 14px 0; gap: 10px; }
/* All / With guidelines: a grey pill, the chosen half white */
${IG_PAGE} .ig-tabs { display: flex; gap: 4px; margin: 0; padding: 4px; border: 0; border-radius: 10px; background: #f4f5f7; overflow: visible; }
${IG_PAGE} .ig-tabs > button, ${IG_PAGE} .ig-tabs > button:first-child { flex: 1; min-height: 34px; height: 34px; padding: 0 10px; gap: 8px; border: 0; border-radius: 8px; background: transparent; box-shadow: none; color: #3d434d; font: 500 13px ${IG_FONT}; }
${IG_PAGE} .ig-tabs > button:hover { background: rgba(22, 24, 29, .05); color: #16181d; }
${IG_PAGE} .ig-tabs > button[aria-pressed="true"], ${IG_PAGE} .ig-tabs > button[aria-pressed="true"]:hover { background: #fff; color: #16181d; box-shadow: 0 1px 2px rgba(16, 24, 40, .08); }
${IG_PAGE} .ig-tab-n, ${IG_PAGE} .ig-tabs > button[aria-pressed="true"] .ig-tab-n { color: #69707c; font: 500 12px ${IG_FONT}; }
/* Search a University */
${IG_PAGE} .ig-search { margin: 0; }
${IG_PAGE} .ig-search .ig-ico { left: 12px; color: #69707c; }
${IG_PAGE} .ig-search .ig-ico svg { width: 17px; height: 17px; }
${IG_PAGE} .ig-search input.ig-search-box { min-height: 42px; height: 42px; padding: 0 12px 0 38px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: none; color: #16181d; font: 400 14px ${IG_FONT}; }
${IG_PAGE} .ig-search input.ig-search-box::placeholder { color: #69707c; }
${IG_PAGE} .ig-search input.ig-search-box:focus { border-color: #166534; box-shadow: 0 0 0 1px #166534; outline: 0; }
/* The list: letter headings, rows of 48px, the chosen one pale green */
${IG_PAGE} .ig-list { padding: 0 0 14px; }
${IG_PAGE} .ig-letter { padding: 12px 10px 4px; background: #fff; color: #69707c; font: 600 12px ${IG_FONT}; letter-spacing: 0; }
${IG_PAGE} .ig-uni { min-height: 48px; margin: 0; padding: 6px 10px; gap: 12px; border-radius: 10px; background: transparent; color: #16181d; }
${IG_PAGE} .ig-uni:hover { background: #f4f5f7; color: #16181d; }
${IG_PAGE} .ig-uni.is-on, ${IG_PAGE} .ig-uni.is-on:hover { background: #e6f2ea; color: #16181d; }
${IG_PAGE} .ig-uni .ig-uni-name { color: #16181d; font: 400 14px/1.3 ${IG_FONT}; }
${IG_PAGE} .ig-uni.is-on .ig-uni-name { color: #16181d; font-weight: 600; }
${IG_PAGE} .ig-count { min-width: 22px; height: 22px; padding: 0 6px; box-sizing: border-box; display: grid; place-items: center; border-radius: 6px; background: #eef0f3; color: #3d434d; font: 600 12px ${IG_FONT}; }
${IG_PAGE} .ig-uni.is-on .ig-count { background: #fff; color: #14532d; }
/* The letter marks: white squares, green letters; a logo keeps its picture */
${A} body :is(#page.ig-page, dialog.p-dialog .ig-win) .ig-mark:not(.has-logo), ${A} body :is(#page.ig-page, dialog.p-dialog .ig-win) .ig-uni.is-on .ig-mark:not(.has-logo) { box-sizing: border-box; width: 34px; height: 34px; border: 1px solid #e7e9ee; border-radius: 8px; background: #fff; color: #14532d; font: 600 12px ${IG_FONT}; }
/* a letter mark keeps the room of a logo, so every name in the list starts at the same place */
${IG_PAGE} .ig-uni .ig-mark:not(.has-logo) { margin-right: 10px; }
${IG_PAGE} .ig-mark.has-logo { box-sizing: border-box; width: 44px; height: 34px; padding: 2px; border: 1px solid #e7e9ee; border-radius: 8px; background: #fff; }
${IG_PAGE} .ig-head .ig-mark.is-big:not(.has-logo) { width: 48px; height: 48px; border-radius: 12px; font-size: 15px; }
${IG_PAGE} .ig-head .ig-mark.is-big.has-logo { width: 72px; height: 48px; padding: 4px; border-radius: 12px; }
${IG_PAGE} .ig-head .ig-mark.is-big.has-logo img { height: 38px; }
${IG_PAGE} .ig-none { color: #69707c; font: 400 14px ${IG_FONT}; }
/* The open University */
${IG_PAGE} .ig-main { padding: 18px 20px 0; gap: 16px; }
${IG_PAGE} .ig-head { gap: 14px; min-height: 48px; padding: 0; }
${IG_PAGE} .ig-head h2 { margin: 0; color: #16181d; font: 600 20px/1.25 ${IG_FONT}; letter-spacing: 0; }
${IG_PAGE} .ig-head p { margin: 3px 0 0; color: #69707c; font: 400 13px/1.4 ${IG_FONT}; }
${IG_PAGE} .ig-acts { gap: 8px; }
${IG_PAGE} :is(.ig-download, .ig-upload-btn) { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; height: 40px; padding: 0 16px; border-radius: 10px; box-shadow: none; font: 500 14px ${IG_FONT}; text-decoration: none; white-space: nowrap; }
${IG_PAGE} .ig-download { border: 1px solid #e7e9ee; background: #fff; color: #16181d; }
${IG_PAGE} .ig-download:hover { border-color: #c4c9d1; background: #f4f5f7; color: #16181d; }
${IG_PAGE} .ig-download.ig-upload-btn { border: 0; background: #e6f2ea; color: #14532d; }
${IG_PAGE} .ig-download.ig-upload-btn:hover { background: #d7ebde; color: #14532d; }
${IG_PAGE} :is(.ig-download, .ig-round) .ig-ico, ${IG_PAGE} :is(.ig-download, .ig-round) .ig-ico svg { width: 17px; height: 17px; color: inherit; }
${IG_PAGE} .ig-round { width: 40px; height: 40px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: none; color: #3d434d; }
${IG_PAGE} .ig-round:hover { border-color: #c4c9d1; background: #f4f5f7; color: #16181d; }
${IG_PAGE} .ig-remove { border-color: #f3d3cf; color: #b42318; }
${IG_PAGE} .ig-remove:hover { border-color: #e9b4ad; background: #fdecea; color: #b42318; }
/* The files side by side: the chosen one outlined green */
${IG_PAGE} .ig-files { gap: 8px; padding: 2px; flex-wrap: wrap; overflow: visible; } /* a narrow screen puts the last files on a second line, never out of sight */
${IG_PAGE} .ig-file { min-height: 52px; padding: 0 14px 0 8px; gap: 10px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: none; color: #16181d; }
${IG_PAGE} .ig-file:hover { background: #f4f5f7; }
${IG_PAGE} .ig-file[aria-pressed="true"], ${IG_PAGE} .ig-file[aria-pressed="true"]:hover { border-color: #166534; background: #f3f9f5; box-shadow: inset 0 0 0 1px #166534; }
${IG_PAGE} .ig-type { width: 34px; height: 34px; border-radius: 8px; background: #eef0f3; color: #3d434d; font: 600 10px ${IG_FONT}; letter-spacing: 0; }
${IG_PAGE} .ig-type-pdf { background: #fdecea; color: #b42318; }
${IG_PAGE} :is(.ig-type-doc, .ig-type-docx) { background: #e8f0fe; color: #1d4ed8; }
${IG_PAGE} :is(.ig-type-png, .ig-type-jpg, .ig-type-jpeg, .ig-type-picture) { background: #e6f2ea; color: #14532d; }
${IG_PAGE} .ig-file-title { color: #16181d; font: 500 14px/1.3 ${IG_FONT}; }
${IG_PAGE} .ig-file-meta { color: #69707c; font: 400 12px/1.3 ${IG_FONT}; }
/* The file on a grey reading area */
${IG_PAGE} .ig-reader, ${IG_PAGE} .ig-reader-body { border-radius: 10px 10px 0 0; background: #f4f5f7; }
${IG_PAGE} .ig-page-sheet { margin-top: 24px; border: 1px solid #e7e9ee; border-bottom: 0; border-radius: 6px 6px 0 0; box-shadow: 0 1px 3px rgba(16, 24, 40, .06); color: #3d434d; font-family: ${IG_FONT}; }
${IG_PAGE} .ig-page-sheet :is(p, .ig-h, .ig-li-words, td) { font-family: ${IG_FONT}; }
${IG_PAGE} .ig-page-sheet .ig-h { color: #16181d; }
/* Links inside a guideline (gov.uk, the university's pages) in the canvas green, not Chrome's blue #0b57d0 (live check, 8 Dec 2026) */
${IG_PAGE} .ig-page-sheet a, ${IG_PAGE} .ig-page-sheet a:visited { color: #14532d; text-decoration: underline; text-underline-offset: 2px; }
${IG_PAGE} .ig-loading { background: #fff; color: #69707c; font: 400 15px ${IG_FONT}; }
/* Nothing here yet */
${IG_PAGE} .ig-empty, ${IG_PAGE} .ig-reader-body .ig-empty { gap: 10px; border-radius: 0; background: #fff; }
${IG_PAGE} .ig-main > .ig-empty { margin-bottom: 20px; }
${IG_PAGE} .ig-empty-ico { width: 56px; height: 56px; margin: 0; border-radius: 14px; background: #f4f5f7; color: #3d434d; box-shadow: none; }
${IG_PAGE} .ig-empty-ico .ig-ico, ${IG_PAGE} .ig-empty-ico .ig-ico svg { width: 24px; height: 24px; }
${IG_PAGE} .ig-empty h3 { margin: 6px 0 0; color: #16181d; font: 600 18px ${IG_FONT}; letter-spacing: 0; }
${IG_PAGE} .ig-empty p { color: #69707c; font: 400 14px/1.5 ${IG_FONT}; }
${IG_PAGE} .ig-first { display: inline-flex; align-items: center; gap: 8px; min-height: 40px; height: 40px; margin-top: 8px; padding: 0 16px; border: 0; border-radius: 10px; background: #166534; box-shadow: none; color: #fff; font: 500 14px ${IG_FONT}; text-decoration: none; }
${IG_PAGE} .ig-first:hover { background: #14532d; color: #fff; }
${IG_PAGE} .ig-first .ig-ico, ${IG_PAGE} .ig-first .ig-ico svg { width: 17px; height: 17px; color: #fff; }
/* Upload a guideline: a white window, lines under its title and over its buttons */
${IG_DLG}:has(.ig-win) { width: 560px; max-width: calc(100vw - 48px); padding: 0; border: 0; border-radius: 14px; background: #fff; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); }
${IG_DLG}:has(.ig-win) .p-dialog-head { margin: 0; padding: 18px 20px 14px; border-bottom: 1px solid #f0f2f5; }
${IG_DLG}:has(.ig-win) .p-dialog-head h2 { margin: 0; color: #16181d; font: 600 18px ${IG_FONT}; letter-spacing: 0; }
${IG_DLG}:has(.ig-win) .p-dialog-head .p-x { display: grid; place-items: center; width: 36px; height: 36px; min-width: 36px; padding: 0; border: 0; border-radius: 10px; background: #f4f5f7 url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%233d434d' stroke-width='1.9' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 6l12 12M18 6L6 18'/%3E%3C/svg%3E") no-repeat center / 16px 16px; color: transparent; font-size: 0; box-shadow: none; }
${IG_DLG}:has(.ig-win) .p-dialog-head .p-x:hover { background-color: #e4e7ec; }
${IG_DLG} .p-dialog-body.ig-win { gap: 18px; padding: 18px 20px 0; }
${IG_DLG} .ig-win .ig-win-who { gap: 12px; padding: 10px 12px; border-radius: 10px; background: #f4f5f7; }
${IG_DLG} .ig-win .ig-win-who p { color: #3d434d; font: 400 14px/1.4 ${IG_FONT}; }
${IG_DLG} .ig-win .ig-label { margin-bottom: 8px; color: #3d434d; font: 500 13px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-kind { min-height: 36px; height: 36px; padding: 0 14px; border: 1px solid #e7e9ee; border-radius: 8px; background: #fff; box-shadow: none; color: #16181d; font: 500 13px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-kind:hover { background: #f4f5f7; }
${IG_DLG} .ig-win .ig-kind[aria-pressed="true"], ${IG_DLG} .ig-win .ig-kind[aria-pressed="true"]:hover { border-color: transparent; background: #e6f2ea; color: #14532d; font-weight: 500; }
${IG_DLG} .ig-win #mtTitle { min-height: 42px; height: 42px; padding: 0 12px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: none; color: #16181d; font: 400 14px ${IG_FONT}; }
${IG_DLG} .ig-win #mtTitle::placeholder { color: #69707c; }
${IG_DLG} .ig-win #mtTitle:focus { border-color: #166534; box-shadow: 0 0 0 1px #166534; outline: 0; }
${IG_DLG} .ig-win .ig-drop { gap: 8px; padding: 22px; border: 1px dashed #cfd4dc; border-radius: 12px; background: #fff; }
${IG_DLG} .ig-win .ig-drop-ico { width: 40px; height: 40px; border-radius: 10px; background: #e6f2ea; color: #14532d; }
${IG_DLG} .ig-win .ig-drop-ico .ig-ico, ${IG_DLG} .ig-win .ig-drop-ico svg { width: 18px; height: 18px; }
${IG_DLG} .ig-win .ig-pick { display: inline-flex; align-items: center; min-height: 40px; height: 40px; margin: 0; padding: 0 16px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: none; color: #16181d; font: 500 14px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-pick:hover { border-color: #c4c9d1; background: #f4f5f7; }
${IG_DLG} .ig-win .ig-drop-name { color: #16181d; font: 500 13px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-hint { color: #69707c; font: 400 12px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-win-foot { gap: 8px; margin: 0 -20px; padding: 14px 20px 18px; border-top: 1px solid #f0f2f5; }
${IG_DLG} .ig-win .ig-win-foot .btn { min-height: 40px; height: 40px; padding: 0 20px; border-radius: 10px; box-shadow: none; font: 500 14px ${IG_FONT}; }
${IG_DLG} .ig-win .ig-win-foot .btn:not(.btn-primary), ${IG_DLG} .ig-win .ig-pick { border: 1px solid #e7e9ee; background: #fff; color: #16181d; box-shadow: none; }
${IG_DLG} .ig-win .ig-win-foot .btn:not(.btn-primary):hover { border-color: #c4c9d1; background: #f4f5f7; }
/* G2: Cancel 16px each side, as drawn; the green Upload keeps 20px */
${IG_DLG} .ig-win .ig-win-foot .btn:not(.btn-primary) { padding: 0 16px; }
/* G2: the university's name in the window is 600 and dark, the words after it 400 */
${IG_DLG} .ig-win .ig-win-who p b { color: #16181d; font-weight: 600; }
${IG_DLG} .ig-win .ig-win-foot .btn-primary { border: 0; background: #166534; color: #fff; }
${IG_DLG} .ig-win .ig-win-foot .btn-primary:hover { background: #14532d; }
${IG_DLG} .ig-win .ig-win-foot .btn-primary:disabled { background: #e4e7ec; color: #69707c; }
${IG_DLG} .p-dialog-body.ig-win { padding-bottom: 0; }
/* Live QA round 3 (7 Dec 2026): an Apple-look rule wrote "Mock Team" above the title for the Mock Team only; board G1 has no such line. */
${A}.app-mock body #page.mt-page .p-head > div:first-child:has(#igSub)::before { content: none; display: none; }
`;

// 🔴 STYLE CHANGED (2026-12-06, answer 55, see CSS-CHANGES.md): the Partners pages (Partner Universities, B2B Partners, Agents, Apply
// through) and the partner's side panel in the approved canvas look ("Simple card, every stage", row "Partners (Admin) in the same
// look"): IBM Plex Sans, a white page at full width (40px each side), the title Partners in 26px semi-bold with the list's own line
// under it, a green Add button, the switch a grey segmented control beside the search in one row, the list in one outlined box (the
// status chips and the count in its top bar, a grey heading row, 56px rows, square green initials, dot labels, outlined Edit, Past
// partners closed at the bottom of the box), and the side panel white with outlined sections under a grey heading bar. Light only
// (answer 44: dark mode is not worked on); laptop only.
const PT = ':is(main.bp-page, body.sr360-apply-through main.p-page)';
const SH = '.bp-sheet-wrap';
const SVG10 = (d, c = '%2369707c', w = '1.8') => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const HAND10 = `
${A} body ${PT}, ${A} body ${PT} *:not(svg):not(svg *), ${A} body ${SH}, ${A} body ${SH} *:not(svg):not(svg *) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L}:has(main.bp-page), ${L}:has(body.sr360-apply-through), ${L} body.p-body:has(main.bp-page), ${L} body.sr360-apply-through { background: #fff; }
${L} body ${PT} { background: #fff; color: #16181d; }
${A} body ${PT} { width: auto; max-width: none; margin: 0; padding: 28px 40px 40px; box-sizing: border-box; }
/* The live code (5 Dec) puts every page in a centred 1200px column and hides the line under every title; board R1 draws Partners at
   the full width with its line under the title, so both are undone here for the Partners pages only (the :not(#pt0) outweighs them). */
${A} body:not(.p-student):not(#pt0) ${PT} { width: auto; max-width: none; margin: 0; padding: 28px 40px 40px; box-sizing: border-box; }
${A} body:not(#pt0) ${PT} :is(.page-head, .p-head) > div > :is(h1, h2) ~ p, ${A} body:not(#pt0) ${PT} :is(.page-head, .p-head) :is(.pu-intro, #intro) { display: block; }
/* Board R1's columns (Name, Status, How to apply, Campuses or City, Agreement, Main contact, Students, the row's buttons) each as wide
   as what it holds, the name taking the rest: the live code's fixed 42% name and 290px buttons columns were made for three columns.
   While Past partners is open the two tables are lined up by partners-list.js (align: .is-aligned with its own widths). */
${A} body:not(#pt0) ${PT} .bp-table:not(.is-aligned) { table-layout: auto; width: 100%; }
${A} body:not(#pt0) ${PT} .bp-table col:is(.bp-c-name, .bp-c-actions) { width: auto; }
${A} body:not(#pt0) ${PT} .bp-table :is(th, td).bp-c-name { min-width: 170px; }
${A} body:not(#pt0) ${PT} .bp-table :is(th, td):is(.bp-c-status, .bp-c-students) { width: 1%; white-space: nowrap; }
/* The row's buttons side by side, one under the other when the window is narrow (never cut off at the box's edge). */
${A} body:not(#pt0) ${PT} .bp-table :is(th, td).bp-c-actions { width: 1%; white-space: normal; }
${A} body:not(#pt0) ${PT} .bp-table td.bp-c-actions .bp-row-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
${A} body:not(#pt0) ${PT} .bp-table td.bp-c-actions .bp-row-actions > * { flex: none; white-space: nowrap; margin: 0; }
${A} body:not(#pt0) ${PT} .bp-table td.bp-c-actions .btn + .btn { margin-left: 0; }
${A} body:not(#pt0) ${PT} .bp-table :is(th, td).bp-c-login { min-width: 150px; width: 280px; max-width: 280px; }
/* How to apply on the row (kept from 5 Dec): Open portal, then the username and the password, wrapping inside its 280px column. */
${A} body:not(#pt0) ${PT} .pl-login.is-line { flex-wrap: wrap; gap: 2px 14px; }
${A} body:not(#pt0) ${PT} .pl-login.is-line .pl-login-value { max-width: 210px; }
/* QA 8 (10 Dec 2026): a short username ("NA") sat beside Open portal on Oxford International and Northumbria while every other row
   put it on its own line: the username and the password each on their own line, on every row alike. */
${A} body:not(#pt0) ${PT} .pl-login.is-line .pl-login-line { flex-basis: 100%; }
/* Live polish (7 Dec 2026): an email or username was cut at 150px ("associate@awardede…") with the column's room unused; and a
   column with nothing recorded (City or country, Agreement, Main contact, Campuses) was a blank cell: now a calm grey "Not added",
   as on the student card. Display only; nothing is stored. */
${A} body:not(#pt0) ${PT} .bp-table td:is(.bp-c-place, .bp-c-agreement, .bp-c-contact):empty::before { content: "Not added"; font-size: 13px; }
${L} body:not(#pt0) ${PT} .bp-table td:is(.bp-c-place, .bp-c-agreement, .bp-c-contact):empty::before { color: #8a919c; }
/* Apply through: "Last changed" for a place never changed was blank on every row; now "Not changed" in grey. Its "Apply through" box
   was the browser's own (a dark frame and a black triangle, another font) on this canvas page: now the canvas field. */
${A} body:not(#pt0).sr360-apply-through main.p-page td.p-muted.p-small:empty::before { content: "Not changed"; font-size: 13px; }
${L} body:not(#pt0).sr360-apply-through main.p-page td.p-muted.p-small:empty::before { color: #8a919c; }
${A} body:not(#pt0).sr360-apply-through main.p-page td > select { -webkit-appearance: none; appearance: none; height: 34px; min-height: 34px; padding: 0 32px 0 12px; border-radius: 8px; font: 400 13px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; background-image: ${SVG10('M6 9l6 6 6-6')}; background-repeat: no-repeat; background-position: right 10px center; background-size: 14px 14px; box-shadow: none; }
${L} body:not(#pt0).sr360-apply-through main.p-page td > select { border: 1px solid #e7e9ee; background-color: #fff; color: #16181d; }
${L} body:not(#pt0).sr360-apply-through main.p-page td > select:hover { border-color: #c4c9d1; }
${L} body:not(#pt0).sr360-apply-through main.p-page td > select:focus-visible { outline: 3px solid #e6f2ea; outline-offset: 0; border-color: #166534; }
/* A tight window: Agreement and Main contact give way (partners-list.js, fit), the row's buttons never cut off. */
${A} body:not(#pt0) ${PT} .bp-card.is-tight .bp-table :is(col, th, td).bp-narrow-hide { display: none; }
${A} body:not(#pt0) ${PT} .bp-card.is-tighter .bp-table :is(col, th, td).bp-narrow-hide2 { display: none; }
${A} body:not(#pt0) ${PT} .bp-card.is-tightest .bp-table :is(th, td).bp-c-login { width: 190px; max-width: 190px; min-width: 0; }
${A} body:not(#pt0) ${PT} .bp-card.is-tightest .bp-table :is(th, td).bp-c-name { min-width: 140px; }
${A} body:not(#pt0) ${PT} .bp-card.is-tightest .pl-login.is-line .pl-login-value { max-width: 110px; }
/* A narrow window (zoomed in, the menu unfolded): the page's sides 20px, not 40px, so Apply through keeps its Last changed column in. */
@media (max-width: 1100px) {
${A} body:not(.p-student):not(#pt0) ${PT} { padding-left: 20px; padding-right: 20px; }
}
/* Open portal and Write email: the canvas's one green (#14532d) with the hairline outline, not Chrome blue (the overseer's live check). */
${L} body:not(#pt0) ${PT} .pl-login .pl-login-open, ${L} body:not(#pt0) ${PT} .pl-login.is-line .pl-login-open { background: #fff; border: 1px solid #e7e9ee; color: #14532d; }
${L} body:not(#pt0) ${PT} .pl-login .pl-login-open:hover, ${L} body:not(#pt0) ${PT} .pl-login.is-line .pl-login-open:hover { background: #e6f2ea; color: #14532d; text-decoration: none; }
${A} body:not(#pt0) ${PT} .bp-table td.bp-c-agreement { white-space: nowrap; }
/* The title: Partners, 26px semi-bold, the list's own line under it; the Add button green at the right. */
${A} body ${PT} .p-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0 0 20px; padding: 0; }
${A} body ${PT} .p-head h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; }
${L} body ${PT} .p-head h1 { color: #16181d; }
${A} body ${PT} .p-head :is(p, .pu-intro, #intro) { max-width: 760px; margin: 6px 0 0; font-size: 14px; font-weight: 400; line-height: 1.45; }
${L} body ${PT} .p-head :is(p, .pu-intro, #intro) { color: #69707c; }
${A} body ${PT} .p-head .p-chip { vertical-align: middle; margin-left: 6px; padding: 2px 8px; border-radius: 9px; font-size: 12px; font-weight: 500; }
${L} body ${PT} .p-head .p-chip { background: #eef0f3; color: #3d434d; border: 0; }
${A} body ${PT} .p-head .bp-add { flex: none; display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border: 0; border-radius: 10px; font-size: 14px; font-weight: 500; white-space: nowrap; box-shadow: none; }
${L} body ${PT} .p-head .bp-add { background: #166534; color: #fff; }
${L} body ${PT} .p-head .bp-add:hover { background: #14532d; color: #fff; }
${A} body ${PT} .p-head .p-actions:empty { display: none; }
/* One row under the title: the switch at the left, the search (and B2B's Not partners button) at the right. */
${A} body ${PT} .bp-tools.pt-tools, ${A} body ${PT} .bp-tools { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 12px 16px; margin: 0 0 20px; padding: 0; }
${A} body ${PT} .bp-tools .pt-switch { order: -1; margin: 0 auto 0 0; }
${A} body ${PT} .bp-filter { display: flex; flex: 0 0 auto; gap: 8px; }
${A} body ${PT} .pt-switch { display: flex; gap: 2px; width: auto; height: auto; padding: 4px; border: 0; border-radius: 12px; box-shadow: none; }
${L} body ${PT} .pt-switch { background: #f0f2f5; }
${A} body ${PT} .pt-switch a { display: inline-flex; align-items: center; gap: 8px; height: 34px; min-height: 34px; padding: 0 14px; border: 0; border-radius: 9px; font-size: 14px; font-weight: 500; text-decoration: none; white-space: nowrap; box-shadow: none; }
${A} body ${PT} .pt-switch a::after, ${A} body ${PT} .pt-switch a::before { display: none; content: none; }
${L} body ${PT} .pt-switch a { background: transparent; color: #3d434d; }
${L} body ${PT} .pt-switch a:hover { background: rgba(22, 24, 29, .05); color: #16181d; }
${A} body ${PT} .pt-switch a[aria-current="page"] { font-weight: 600; }
${L} body ${PT} .pt-switch a[aria-current="page"], ${L} body ${PT} .pt-switch a[aria-current="page"]:hover { background: #fff; color: #16181d; box-shadow: 0 1px 2px rgba(16, 24, 40, .14); }
${A} body ${PT} .pt-switch .pt-n { min-width: 0; height: auto; padding: 1px 8px; border-radius: 9px; font-size: 12px; font-weight: 500; line-height: 18px; }
${L} body ${PT} .pt-switch .pt-n { background: #e1e4e9; color: #3d434d; }
${L} body ${PT} .pt-switch a[aria-current="page"] .pt-n { background: #e6f2ea; color: #14532d; }
${A} body ${PT} .pt-switch a:focus-visible { outline: 2px solid #2f6feb; outline-offset: 1px; }
${A} body ${PT} .bp-search { display: flex; align-items: center; gap: 8px; flex: 0 0 260px; width: 260px; min-width: 0; height: 40px; padding: 0 12px; box-sizing: border-box; border-radius: 10px; box-shadow: none; }
${L} body ${PT} .bp-search { background: #fff; border: 1px solid #e7e9ee; color: #69707c; }
${L} body ${PT} .bp-search:focus-within { border-color: #2f6feb; box-shadow: 0 0 0 1px #2f6feb; }
${A} body ${PT} .bp-search svg { flex: 0 0 17px; width: 17px; height: 17px; stroke-width: 1.8; }
${A} body ${PT} .bp-search input, ${A} body ${PT} .bp-search input:focus { height: 38px; padding: 0; border: 0; border-radius: 0; outline: 0; box-shadow: none; background: transparent; font-size: 14px; }
${L} body ${PT} .bp-search input { color: #16181d; }
${L} body ${PT} .bp-search input::placeholder { color: #69707c; }
${A} body ${PT} .bp-tools #q { width: 260px; height: 40px; min-height: 40px; padding: 0 12px; box-sizing: border-box; border-radius: 10px; font-size: 14px; box-shadow: none; }
${L} body ${PT} .bp-tools #q { background: #fff; border: 1px solid #e7e9ee; color: #16181d; }
${L} body ${PT} .bp-tools #q:focus { border-color: #2f6feb; box-shadow: 0 0 0 1px #2f6feb; outline: 0; }
${A} body ${PT} .bp-tools .bp-hidden-btn { height: 40px; min-height: 40px; padding: 0 14px; border-radius: 10px; font-size: 14px; font-weight: 500; box-shadow: none; }
${L} body ${PT} .bp-tools .bp-hidden-btn { background: #fff; border: 1px solid #e7e9ee; color: #16181d; }
${L} body ${PT} .bp-tools .bp-hidden-btn:hover { background: #f7f8fa; }
/* The list's box: outlined, 12px corners; the status chips and the count in its top bar. */
${A} body ${PT} .bp-list { display: block; }
${A} body ${PT} :is(.bp-card, .p-card) { overflow: hidden; margin: 0; padding: 0; border-radius: 12px; box-shadow: none; }
${L} body ${PT} :is(.bp-card, .p-card) { background: #fff; border: 1px solid #e7e9ee; }
${A} body ${PT} .bp-cardbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 52px; padding: 0 16px; box-sizing: border-box; }
${L} body ${PT} .bp-cardbar { border-bottom: 1px solid #e7e9ee; }
${A} body ${PT} .bp-chips { gap: 6px; }
${A} body ${PT} .bp-chip { display: inline-flex; align-items: center; gap: 6px; height: 30px; min-height: 30px; padding: 0 10px; border-radius: 15px; font-size: 13px; font-weight: 500; white-space: nowrap; box-shadow: none; }
${L} body ${PT} .bp-chip { background: #fff; border: 1px solid #e7e9ee; color: #3d434d; }
${L} body ${PT} .bp-chip:hover { background: #f7f8fa; }
${L} body ${PT} .bp-chip.is-on, ${L} body ${PT} .bp-chip.is-on:hover { background: #e6f2ea; border-color: #166534; color: #14532d; }
${A} body ${PT} .bp-chip .bp-chip-n { min-width: 0; padding: 0; background: none; font-size: 12px; font-weight: 500; opacity: .8; }
${L} body ${PT} .bp-chip .bp-chip-n { color: inherit; }
${A} body ${PT} .bp-count { font-size: 13px; }
${L} body ${PT} .bp-count { color: #69707c; }
/* The table: a grey heading row, 56px rows with pale lines. */
${A} body ${PT} .bp-table-wrap, ${A} body ${PT} .p-table-wrap { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
${L} body ${PT} .bp-table-wrap, ${L} body ${PT} .p-table-wrap { background: #fff; }
${A} body ${PT} :is(.bp-table, .p-table) { font-size: 14px; }
${A} body ${PT} :is(.bp-table, .p-table) th { height: 40px; padding: 0 12px; font-size: 13px; font-weight: 500; text-transform: none; letter-spacing: 0; white-space: nowrap; }
${L} body ${PT} :is(.bp-table, .p-table) th { background: #fafbfc; color: #69707c; border-bottom: 1px solid #e7e9ee; }
${A} body ${PT} :is(.bp-table, .p-table) td { height: 56px; padding: 6px 12px; font-size: 14px; vertical-align: middle; }
${L} body ${PT} :is(.bp-table, .p-table) td { color: #16181d; border-bottom: 1px solid #f0f2f5; background: transparent; }
${A} body ${PT} :is(.bp-table, .p-table) tbody tr:last-child td { border-bottom: 0; }
${L} body ${PT} :is(.bp-table tbody tr.is-link, .p-table tbody tr):hover td { background: #f7f8fa; }
${A} body ${PT} .bp-table .bp-avatar { flex: 0 0 32px; width: 32px; height: 32px; border-radius: 8px; font-size: 12px; font-weight: 600; box-shadow: none; background-image: none; }
${L} body ${PT} .bp-table .bp-avatar { background: #e6f2ea; color: #14532d; }
${L} body ${PT} .bp-table .bp-avatar.has-logo { background: #fff; border: 1px solid #e7e9ee; }
${A} body ${PT} .bp-row-name { font-size: 14px; font-weight: 500; }
${L} body ${PT} .bp-row-name, ${L} body ${PT} .bp-table tr.is-ended .bp-row-name { color: #16181d; }
${L} body ${PT} .bp-row-name:hover { color: #14532d; }
${A} body ${PT} :is(.bp-row-sub, .bp-table .bp-muted) { font-size: 12px; }
${L} body ${PT} :is(.bp-row-sub, .bp-table .bp-muted) { color: #69707c; }
${A} body ${PT} .bp-table .bp-status, ${A} body ${SH} .bp-status { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; box-sizing: border-box; border-radius: 12px; font-size: 13px; font-weight: 500; white-space: nowrap; }
${A} body ${PT} .bp-table .bp-status::before, ${A} body ${SH} .bp-status::before { content: ""; width: 6px; height: 6px; border-radius: 3px; background: currentColor; }
${L} body :is(${PT}, ${SH}) .bp-status.green { background: #e6f2ea; color: #14532d; }
${L} body :is(${PT}, ${SH}) .bp-status.amber { background: #fdf1dc; color: #7a4a00; }
${L} body :is(${PT}, ${SH}) .bp-status.red { background: #fde8e7; color: #9b1c13; }
/* The row's buttons: Edit / Open outlined, Add as partner green, Portal a blue link. */
${A} body ${PT} .bp-row-actions { gap: 4px; }
${A} body ${PT} .bp-row-actions .btn { display: inline-flex; align-items: center; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; font-size: 13px; font-weight: 500; white-space: nowrap; box-shadow: none; }
${L} body ${PT} .bp-row-actions .btn { background: #fff; border: 1px solid #e7e9ee; color: #16181d; }
${L} body ${PT} .bp-row-actions .btn:hover { background: #f7f8fa; }
${L} body ${PT} .bp-row-actions .btn.btn-primary, ${L} body ${PT} .bp-row-actions .btn.btn-primary:hover { background: #166534; border-color: #166534; color: #fff; }
${A} body ${PT} .bp-row-link { display: inline-flex; align-items: center; height: 32px; padding: 0 10px; border-radius: 8px; font-size: 13px; font-weight: 500; }
${L} body ${PT} .bp-row-link { color: #1d4ed8; }
/* Past partners: closed at the bottom of the same box, on a grey band. */
${A} body ${PT} .bp-card .bp-past { margin: 0; border-radius: 0; }
${L} body ${PT} .bp-card .bp-past { background: #fafbfc; border-top: 1px solid #e7e9ee; }
${A} body ${PT} .bp-card > .bp-past:only-of-type:first-child { border-top: 0; }
${A} body ${PT} .bp-past-head { min-height: 48px; padding: 0 16px; font-size: 14px; font-weight: 500; }
${L} body ${PT} .bp-past-head { color: #3d434d; }
${A} body ${PT} .bp-past-head .bp-chip-n { padding: 1px 8px; border-radius: 9px; font-size: 12px; font-weight: 500; }
${L} body ${PT} .bp-past-head .bp-chip-n { background: #e1e4e9; color: #3d434d; }
${A} body ${PT} .bp-past-note { margin: 0; padding: 0 16px 12px; font-size: 13px; }
${L} body ${PT} .bp-past-note { color: #69707c; }
${L} body ${PT} .bp-past .bp-table-wrap { border-top: 1px solid #e7e9ee; }
${A} body ${PT} .bp-card .bp-empty, ${A} body ${PT} .p-card .p-empty { margin: 0; padding: 40px 16px; border: 0; border-radius: 0; box-shadow: none; font-size: 14px; text-align: center; }
${L} body ${PT} .bp-card .bp-empty, ${L} body ${PT} .p-card .p-empty { background: #fff; color: #69707c; }
/* Apply through: its own two tabs as the status chips, its table as the list's. */
${A} body.sr360-apply-through main.p-page #tabs { display: flex; gap: 6px; margin: 0 0 12px; padding: 0; border: 0; box-shadow: none; }
${A} body.sr360-apply-through main.p-page #tabs [role="tab"] { display: inline-flex; align-items: center; gap: 6px; height: 30px; min-height: 30px; padding: 0 10px; border-radius: 15px; font-size: 13px; font-weight: 500; box-shadow: none; }
${A} body.sr360-apply-through main.p-page #tabs [role="tab"]::after, ${A} body.sr360-apply-through main.p-page #tabs [role="tab"]::before { display: none; content: none; }
${L} body.sr360-apply-through main.p-page #tabs [role="tab"] { background: #fff; border: 1px solid #e7e9ee; color: #3d434d; }
${L} body.sr360-apply-through main.p-page #tabs [role="tab"][aria-selected="true"] { background: #e6f2ea; border-color: #166534; color: #14532d; }
${A} body.sr360-apply-through main.p-page #tabs .p-count { padding: 0; background: none; font-size: 12px; opacity: .8; }
${L} body.sr360-apply-through main.p-page #tabs .p-count { color: inherit; }
/* Night review of 7 Dec 2026: Apply through's counts (Universities 99, International colleges 71) were still Google Sans. */
${A} body.sr360-apply-through main.p-page #tabs .p-count { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A} body.sr360-apply-through main.p-page .p-msg:empty { display: none; }
/* The side panel: white, a grey heading bar, outlined sections each under a grey heading strip. */
${L} body ${SH} .bp-scrim { background: rgba(22, 24, 29, .32); }
${A} body ${SH} .bp-sheet { width: min(760px, calc(100vw - 40px)); border-radius: 0; }
${L} body ${SH} .bp-sheet { background: #fff; color: #16181d; box-shadow: -12px 0 32px rgba(22, 24, 29, .14); }
${A} body ${SH} .bp-sheet-bar { min-height: 52px; padding: 0 12px 0 24px; }
${L} body ${SH} .bp-sheet-bar { border-bottom: 1px solid #e7e9ee; background: #fff; }
${A} body ${SH} .bp-sheet-title { font-size: 13px; font-weight: 500; }
${L} body ${SH} .bp-sheet-title { color: #69707c; }
${A} body ${SH} .bp-sheet-x { width: 36px; height: 36px; border-radius: 10px; }
${L} body ${SH} .bp-sheet-x { color: #3d434d; }
${L} body ${SH} .bp-sheet-x:hover { background: #f0f2f5; }
${A} body ${SH} .bp-sheet .bp-sheet-body { padding: 20px 24px 0; }
${A} body ${SH} .bp-hero { display: flex; align-items: center; gap: 16px; margin: 0 0 16px; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
${A} body ${SH} .bp-avatar, ${A} body ${SH} .bp-avatar.is-big { box-shadow: none; background-image: none; }
${A} body ${SH} .bp-hero .bp-avatar { flex: 0 0 52px; width: 52px; height: 52px; border-radius: 8px; font-size: 16px; font-weight: 600; }
${L} body ${SH} .bp-hero .bp-avatar:not(.has-logo) { background: #e6f2ea; color: #14532d; }
${A} body ${SH} :is(.bp-hero-title h2, .bp-ed-head h2, .pu-ed-head h2) { margin: 0; font-size: 22px; font-weight: 600; line-height: 1.2; letter-spacing: 0; }
${L} body ${SH} :is(.bp-hero-title h2, .bp-ed-head h2, .pu-ed-head h2) { color: #16181d; }
${A} body ${SH} .bp-hero-sub { margin: 4px 0 0; font-size: 13px; }
${L} body ${SH} .bp-hero-sub { color: #69707c; }
${A} body ${SH} .bp-hero-nums { gap: 20px; }
${A} body ${SH} .bp-hero-nums b { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 22px; font-weight: 600; letter-spacing: 0; }
/* R2 Edit: a date field's words in IBM Plex like the panel (the office pages' #editor rule set Roboto on them). */
${A} body:not(#pt0) ${SH} .p-date .p-date-text { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
${A} body ${SH} .bp-hero-nums span { font-size: 12px; }
${L} body ${SH} .bp-hero-nums b { color: #16181d; }
${L} body ${SH} .bp-hero-nums span { color: #69707c; }
${A} body ${SH} :is(.bp-panel, .bp-step, .pu-step) { overflow: hidden; margin: 0 0 16px; padding: 0 0 14px; border-radius: 12px; box-shadow: none; }
${L} body ${SH} :is(.bp-panel, .bp-step, .pu-step) { background: #fff; border: 1px solid #e7e9ee; box-shadow: none; }
${L} body ${SH} #editor :is(.bp-panel, .bp-step, .pu-step) { border-color: #e7e9ee; box-shadow: none; }
${A} body ${SH} :is(.bp-panel, .bp-step, .pu-step) > :not(:is(.bp-panel-head, .bp-step-head, .pu-step-head)) { margin-left: 16px; margin-right: 16px; }
${A} body ${SH} .bp-panel-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 44px; margin: 0 0 14px; padding: 0 16px; }
${A} body ${SH} :is(.bp-step-head, .pu-step-head) { display: flex; align-items: center; justify-content: flex-start; gap: 12px; min-height: 44px; margin: 0 0 14px; padding: 8px 16px; box-sizing: border-box; text-align: left; }
${A} body ${SH} :is(.bp-step-head, .pu-step-head) > div { flex: 1 1 auto; min-width: 0; text-align: left; }
${A} body ${SH} :is(.bp-num, .pu-num) { display: grid; place-items: center; flex: 0 0 24px; width: 24px; height: 24px; margin: 0; border: 0; border-radius: 12px; font-size: 12px; font-weight: 600; box-shadow: none; }
${L} body ${SH} :is(.bp-num, .pu-num) { background: #e6f2ea; color: #14532d; }
/* The partner's numbers (students, applied, offers, visas): an outlined box, green bars. */
${A} body ${SH} .bp-funnel { gap: 14px; margin: 0 0 16px; padding: 14px 16px; border-radius: 12px; box-shadow: none; }
${L} body ${SH} .bp-funnel { background: #fff; border: 1px solid #e7e9ee; box-shadow: none; }
${A} body ${SH} .bp-funnel-step b { font-size: 22px; font-weight: 600; letter-spacing: 0; }
${A} body ${SH} .bp-funnel-step small { font-size: 12px; font-weight: 400; }
${L} body ${SH} .bp-funnel-step b { color: #16181d; }
${L} body ${SH} .bp-funnel-step.is-visa b { color: #14532d; }
${L} body ${SH} .bp-funnel-step small { color: #69707c; }
${A} body ${SH} .bp-funnel-step i { height: 4px; border-radius: 2px; }
${L} body ${SH} .bp-funnel-step i { background: linear-gradient(90deg, #3d434d var(--w, 0%), #e7e9ee var(--w, 0%)); }
${L} body ${SH} .bp-funnel-step.is-visa i { background: linear-gradient(90deg, #166534 var(--w, 0%), #e7e9ee var(--w, 0%)); }
/* Board R2: the opened partner's bar at the bottom of the panel, 68px under a hairline, Stop working with in red words at the left,
   Edit green at the right; it stays at the bottom of the panel however short or long the partner is. */
${A} body ${SH} .bp-sheet-body:has(> .bp-detail > .bp-viewbar) { display: flex; flex-direction: column; }
${A} body ${SH} .bp-detail:has(> .bp-viewbar) { display: flex; flex-direction: column; flex: 1 0 auto; }
/* Board R2 (night review C): 16px between the panel's boxes, not the 12px gap plus a 16px margin. */
${A} body:not(#pt0) ${SH} .bp-detail > .bp-panel { margin-bottom: 0; }
${A} body:not(#pt0) ${SH} .bp-detail { gap: 16px; }
${A} body ${SH} .bp-viewbar { position: sticky; bottom: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 68px; margin: auto -24px 0; padding: 0 24px; box-sizing: border-box; }
${L} body ${SH} .bp-viewbar { background: #fff; border-top: 1px solid #e7e9ee; }
${A} body ${SH} .bp-viewbar .btn { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; box-shadow: none; }
${A} body ${SH} .bp-viewbar .bp-stop-quiet, ${A} body ${SH} .bp-viewbar .bp-again { height: 32px; min-height: 32px; padding: 0 10px; border-radius: 8px; font-size: 13px; font-weight: 500; }
${L} body ${SH} .bp-viewbar .btn.bp-stop-quiet:not(:disabled), ${L} body ${SH} .bp-viewbar .btn.bp-stop-quiet:not(:disabled):hover { background: transparent; border: 0; color: #b42318; box-shadow: none; }
${L} body ${SH} .bp-viewbar .btn.bp-stop-quiet:hover { background: #fde8e7; }
${L} body ${SH} .bp-viewbar .btn.bp-again { background: transparent; border: 0; color: #3d434d; box-shadow: none; }
${A} body ${SH} .bp-viewbar .bp-stop-quiet::before { content: ""; width: 16px; height: 16px; background: currentColor; -webkit-mask: ${SVG10('M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8', '%23000')} center / 16px no-repeat; mask: ${SVG10('M12 3a9 9 0 100 18 9 9 0 000-18zM5.6 5.6l12.8 12.8', '%23000')} center / 16px no-repeat; }
${A} body ${SH} .bp-viewbar .bp-view-edit { height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 500; }
${A} body ${SH} .bp-viewbar .bp-view-edit::before { content: ""; width: 17px; height: 17px; background: currentColor; -webkit-mask: ${SVG10('M4 20h4L19 9l-4-4L4 16zM14 6l4 4', '%23000', '2')} center / 17px no-repeat; mask: ${SVG10('M4 20h4L19 9l-4-4L4 16zM14 6l4 4', '%23000', '2')} center / 17px no-repeat; }
/* The Save bar at the bottom of the panel: one white band under a hairline. */
${A} body ${SH} :is(.bp-savebar, .pu-savebar) { margin: 0 -24px; padding: 12px 24px; border-radius: 0; border-left: 0; border-right: 0; border-bottom: 0; }
${L} body ${SH} :is(.bp-panel-head, .bp-step-head, .pu-step-head) { background: #fafbfc; border-bottom: 1px solid #f0f2f5; }
${A} body ${SH} :is(.bp-panel-head, .bp-step-head, .pu-step-head) h3 { margin: 0; padding: 0; border: 0; font-size: 14px; font-weight: 600; letter-spacing: 0; }
${L} body ${SH} :is(.bp-panel-head, .bp-step-head, .pu-step-head) :is(h3, p) { color: #16181d; }
${A} body ${SH} :is(.bp-step-head, .pu-step-head) p { margin: 2px 0 0; font-size: 12px; }
${L} body ${SH} :is(.bp-step-head, .pu-step-head) p { color: #69707c; }
${A} body ${SH} .bp-person .bp-avatar { width: 32px; height: 32px; border-radius: 8px; font-size: 12px; }
${L} body ${SH} .bp-person .bp-avatar { background: #eef0f3; color: #3d434d; }
${A} body ${SH} :is(.btn, button.btn) { border-radius: 10px; font-weight: 500; box-shadow: none; }
${L} body ${SH} .btn:not(.btn-primary):not(.btn-danger):not(.bp-stop) { background: #fff; border: 1px solid #e7e9ee; color: #16181d; }
${L} body ${SH} .btn:not(.btn-primary):not(.btn-danger):not(.bp-stop):hover { background: #f7f8fa; }
${L} body ${SH} .btn.btn-primary, ${L} body ${SH} .btn.btn-primary:hover { background: #166534; border-color: #166534; color: #fff; }
${L} body ${SH} .btn.btn-danger { background: #fff; border: 1px solid #f4c7c3; color: #b42318; }
${L} body ${SH} .btn.bp-stop:not(:disabled), ${L} body ${SH} .btn.bp-stop:not(:disabled):hover { background: #fff; border: 1px solid #f4c7c3; color: #b42318; }
${L} body ${SH} :is(.bp-savebar, .pu-savebar) { background: #fff; border-top: 1px solid #e7e9ee; box-shadow: none; }
${A} body ${SH} :is(input, select, textarea):not([type="checkbox"]):not([type="radio"]) { border-radius: 8px; font-size: 14px; }
${L} body ${SH} :is(input, select, textarea):not([type="checkbox"]):not([type="radio"]) { background: #fff; border-color: #d5d9e0; color: #16181d; }
${L} body ${SH} :is(input, select, textarea):not([type="checkbox"]):not([type="radio"]):focus { border-color: #2f6feb; box-shadow: 0 0 0 1px #2f6feb; outline: 0; }
${L} body ${SH} :is(label, .p-field > span, .pu-field > span) { color: #3d434d; }
${L} body ${SH} a:not(.btn) { color: #1d4ed8; }
/* Open portal in the opened partner: outlined, as on the list's row (the live filled blue button took the panel's link colour and lost its words). */
${L} body:not(#pt0) ${SH} a.bp-portal { background: #fff; border: 1px solid #e7e9ee; color: #14532d; box-shadow: none; }
${L} body:not(#pt0) ${SH} a.bp-portal:hover { background: #e6f2ea; border: 1px solid #e7e9ee; color: #14532d; box-shadow: none; }
${A} body:not(#pt0) ${SH} a.bp-portal { display: inline-flex; align-items: center; height: 32px; min-height: 32px; padding: 0 14px; border-radius: 16px; font-size: 14px; font-weight: 500; text-decoration: none; }
/* Answer 72 (10 Dec 2026): a partner's own page in the panel, in the same sections (partner-panel.js): About in plain words with a grey
   note when the words come from its website; Campuses (a B2B partner's offices) and each intake as grey chips; Current intakes one line
   per intake, the chip then the universities as green links ("and N more" opens the rest); Agreements one row each, the name, a grey line
   (uploaded, valid from, size), View and Download outlined at the right; Upload agreement under them. Nothing spills sideways: long
   names wrap. Light only (answer 44). */
${A} body:not(#pt0) ${SH} .pp-about-text { margin: 0; font-size: 14px; line-height: 21px; overflow-wrap: anywhere; }
${L} body:not(#pt0) ${SH} .pp-about-text { color: #16181d; }
${A} body:not(#pt0) ${SH} .pp-note { margin: 6px 0 0; font-size: 12px; line-height: 16px; }
${L} body:not(#pt0) ${SH} .pp-note { color: #69707c; }
${A} body:not(#pt0) ${SH} .pp-chips { display: flex; flex-wrap: wrap; gap: 8px; min-width: 0; }
${A} body:not(#pt0) ${SH} .pp-chip { display: inline-flex; align-items: center; flex: 0 0 auto; height: 28px; padding: 0 12px; border-radius: 14px; font-size: 13px; font-weight: 500; line-height: 1; white-space: nowrap; text-decoration: none; box-sizing: border-box; }
${L} body:not(#pt0) ${SH} .pp-chip { background: #f0f2f5; color: #3d434d; border: 1px solid #f0f2f5; }
${L} body:not(#pt0) ${SH} a.pp-chip.is-link { background: #e6f2ea; color: #14532d; border-color: #e6f2ea; }
${L} body:not(#pt0) ${SH} a.pp-chip.is-link:hover { background: #d3eadb; color: #14532d; text-decoration: none; }
${A} body:not(#pt0) ${SH} .pp-intakes { display: grid; gap: 10px; min-width: 0; }
${A} body:not(#pt0) ${SH} .pp-intake { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: baseline; gap: 12px; }
${A} body:not(#pt0) ${SH} .pp-unis { min-width: 0; font-size: 14px; line-height: 21px; overflow-wrap: anywhere; }
${L} body:not(#pt0) ${SH} .pp-unis { color: #3d434d; }
${L} body:not(#pt0) ${SH} a.pp-uni { color: #14532d; font-weight: 500; text-decoration: none; }
${L} body:not(#pt0) ${SH} a.pp-uni:hover { text-decoration: underline; }
${A} body:not(#pt0) ${SH} .pp-more { padding: 0; border: 0; background: none; font: inherit; font-size: 14px; font-weight: 500; cursor: pointer; }
${L} body:not(#pt0) ${SH} .pp-more { color: #14532d; }
${L} body:not(#pt0) ${SH} .pp-more:hover { text-decoration: underline; }
${A} body:not(#pt0) ${SH} .pp-agreements { display: grid; gap: 0; min-width: 0; }
${A} body:not(#pt0) ${SH} .pp-agree { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 0; min-width: 0; }
${L} body:not(#pt0) ${SH} .pp-agree + .pp-agree { border-top: 1px solid #f0f2f5; }
${A} body:not(#pt0) ${SH} .pp-agree-words { display: grid; gap: 2px; min-width: 0; }
${A} body:not(#pt0) ${SH} .pp-agree-name { font-size: 14px; font-weight: 500; line-height: 18px; overflow-wrap: anywhere; }
${L} body:not(#pt0) ${SH} .pp-agree-name { color: #16181d; }
${A} body:not(#pt0) ${SH} .pp-agree-line { font-size: 12px; line-height: 15px; }
${L} body:not(#pt0) ${SH} .pp-agree-line { color: #69707c; }
${A} body:not(#pt0) ${SH} .pp-agree-acts { display: flex; flex: 0 0 auto; gap: 8px; }
${A} body:not(#pt0) ${SH} :is(.pp-agree-acts .btn, .pp-upload) { display: inline-flex; align-items: center; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 10px; font-size: 13px; font-weight: 500; text-decoration: none; white-space: nowrap; }
${L} body:not(#pt0) ${SH} .pp-agree-acts a.btn { background: #fff; border: 1px solid #e7e9ee; color: #14532d; }
${L} body:not(#pt0) ${SH} .pp-agree-acts a.btn:hover { background: #e6f2ea; color: #14532d; }
${A} body:not(#pt0) ${SH} .pp-agree-foot { padding-top: 10px; }
${L} body:not(#pt0) ${SH} .pp-agreements > .pp-agree + .pp-agree-foot { border-top: 1px solid #f0f2f5; }
${L} body:not(#pt0) ${SH} .pp-upload { background: #e6f2ea; border: 1px solid #e6f2ea; color: #14532d; }
${L} body:not(#pt0) ${SH} .btn.pp-upload:not(.btn-primary):hover { background: #d3eadb; border-color: #d3eadb; }
${L} body:not(#pt0) ${SH} .btn.pp-upload:not(.btn-primary):not(.btn-danger):not(.bp-stop) { background: #e6f2ea; border-color: #e6f2ea; color: #14532d; }
/* The measured QA of 7 Dec 2026 against boards R1 and R2. Outline buttons are the 1px #e7e9ee border only: the Chrome look's grey
   inset ring (rgb(116,119,117)) on every plain .btn outranked the page's own "no shadow" (one more id here). */
${L} body:not(#pt0) :is(${PT}, ${SH}) .btn:not(.btn-primary) { box-shadow: none; }
/* R1's words: the cells 400, a name 14px on an 18px line, a line under it 12px on a 15px line, so a row is 56px as drawn. */
${A} body:not(#pt0) ${PT} :is(.bp-table, .p-table) td { font-weight: 400; box-sizing: border-box; }
${A} body:not(#pt0) ${PT} .bp-row-name { font-size: 14px; font-weight: 500; line-height: 18px; }
${A} body:not(#pt0) ${PT} :is(.bp-row-sub, .bp-table .bp-muted, .bp-num-cell small) { font-size: 12px; font-weight: 400; line-height: 15px; }
${A} body:not(#pt0) ${PT} .bp-num-cell b { font-size: 14px; font-weight: 500; line-height: 18px; }
/* R1 (night review C, 7 Dec 2026): the students and the visas on one line, "42 · 15 visas", right-aligned, as drawn. */
${A} body:not(#pt0) ${PT} .bp-num-cell { display: flex; justify-content: flex-end; align-items: baseline; gap: 0; white-space: nowrap; }
${A} body:not(#pt0) ${PT} .bp-num-cell small::before { content: "\\00a0\\00b7\\00a0"; }
${A} body:not(#pt0) ${PT} .bp-count, ${A} body:not(#pt0) ${PT} .bp-search input, ${A} body:not(#pt0) ${PT} .bp-tools #q { font-weight: 400; }
/* R2: the panel 600px wide; its titles, headings and labels in IBM Plex like the rest of it (the Chrome look set Google Sans on them). */
${A} body:not(#pt0) ${SH} .bp-sheet { width: min(600px, calc(100vw - 40px)); }
${A} body:not(#pt0) ${SH} :is(h1, h2, h3, h4, legend, label, .p-label, .p-field > span, .pu-field > span) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A} body:not(#pt0) ${SH} .bp-person .bp-strong { font-size: 14px; font-weight: 500; line-height: 18px; }
${L} body:not(#pt0) ${SH} .bp-person .bp-strong { color: #16181d; }
${A} body:not(#pt0) ${SH} .bp-person .bp-muted { font-size: 12px; font-weight: 400; line-height: 15px; }
${L} body:not(#pt0) ${SH} .bp-person .bp-muted { color: #69707c; }
/* The edit form: the Save bar the panel's whole width, its buttons 40px with 10px corners (not pills), fields 40px with 10px corners,
   labels 13px, Remove grey. */
${A} body:not(#pt0) ${SH} :is(.bp-savebar, .pu-savebar) { width: auto; max-width: none; box-sizing: border-box; }
${A} body:not(#pt0) ${SH} :is(.bp-savebar, .pu-savebar) .btn { height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 500; line-height: 1; }
${A} body:not(#pt0) ${SH} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select) { height: 40px; min-height: 40px; border-radius: 10px; box-sizing: border-box; box-shadow: none; }
${L} body:not(#pt0) ${SH} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) { border: 1px solid #d0d5dd; box-shadow: none; }
${L} body:not(#pt0) ${SH} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):focus { border-color: #166534; box-shadow: inset 0 0 0 1px #166534, 0 0 0 3px #e6f2ea; outline: 0; }
/* Night review 12 C (8 Dec 2026): the editor's drop-downs (Status, the commission's Intake, Apply through) end in the canvas's line
   chevron in green (16px, stroke 2, as boards P4 and R2), not Chrome's black arrow; layout unchanged. */
${A} body:not(#pt0) ${SH} select { -webkit-appearance: none; appearance: none; padding-right: 36px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2314532d' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; }
${A} body:not(#pt0) ${SH} select::picker-icon { display: none; content: none; }
${A} body:not(#pt0) ${SH} textarea { border-radius: 10px; }
${A} body:not(#pt0) ${SH} :is(.p-label, .p-field > span, .pu-field > span) { font-size: 13px; font-weight: 500; line-height: 18px; }
${L} body:not(#pt0) ${SH} :is(.p-label, .p-field > span, .pu-field > span) { color: #3d434d; }
${L} body:not(#pt0) ${SH} :is(.bp-remove, .pu-remove) { color: #69707c; }
/* Live QA round 2 (6 Dec 2026): the windows opened from Partners (Add a partner university, Add a B2B partner, Add an agent, Edit)
   were still Chrome's (Roboto-like title, blue focus ring, blue Add). Now the canvas window of boards X1 and H3, as the student card's:
   IBM Plex Sans, a line under the title and over the buttons, green focus and a green main button. Fields and buttons unchanged.
   Deep review of 7 Dec 2026: Today's own windows (Mark as done, Reschedule, Reassign, Edit the task, Reopen, Change the tag) were
   still Chrome's too, for every team and Admin; the same canvas window now (:has(main .td-page)). */
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog { padding: 0 !important; border: 0 !important; border-radius: 14px !important; background: #fff !important; color: #16181d !important; box-shadow: 0 12px 40px rgba(16, 24, 40, .18), 0 2px 8px rgba(16, 24, 40, .08) !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div, li, small) { font-family: "IBM Plex Sans", system-ui, "Segoe UI", sans-serif !important; letter-spacing: 0 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-dialog-head { margin: 0 !important; padding: 18px 20px 14px !important; border-bottom: 1px solid #f0f2f5 !important; background: #fff !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-dialog-head h2 { margin: 0 !important; font-size: 18px !important; line-height: 1.3 !important; font-weight: 600 !important; color: #16181d !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-x { border: 0 !important; border-radius: 10px !important; background: #f0f2f5 !important; color: #3d434d !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-x:hover { background: #e4e7ec !important; color: #16181d !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-label { font-size: 13px !important; font-weight: 500 !important; color: #3d434d !important; text-transform: none !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-req { color: #b42318 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) { border: 1px solid #e7e9ee !important; border-radius: 10px !important; background-color: #fff !important; color: #16181d !important; box-shadow: none !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534 !important; outline: 3px solid #e6f2ea !important; outline-offset: 0 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog :is(input[type="checkbox"], input[type="radio"]) { accent-color: #166534 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-dialog-foot { border-top: 1px solid #f0f2f5 !important; background: #fff !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .btn { min-height: 40px !important; padding: 0 16px !important; border-radius: 10px !important; border: 1px solid #e7e9ee !important; background: #fff !important; color: #16181d !important; font-size: 14px !important; font-weight: 500 !important; box-shadow: none !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .btn:hover:not(:disabled) { background: #f4f5f7 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .btn.btn-primary { border: 0 !important; background: #166534 !important; color: #fff !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .btn.btn-primary:hover:not(:disabled) { background: #14532d !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .btn.btn-danger { color: #b42318 !important; }
${A} body:is(:has(main.bp-page), .sr360-apply-through, :has(main .td-page)):not(#pt0):not(#pt1) dialog.p-dialog .p-link { color: #166534 !important; }
/* Move to Withdrawn (the Application Team and the Mock Team, the owner, 7 Dec 2026), from All Students and the student card: the canvas
   window of board X1, as the windows above: IBM Plex Sans, a line under the title and over the buttons, green focus and a green main
   button. Its second step is the "Check before saving" list every task window shows. */
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd { width: 520px !important; max-width: calc(100vw - 32px) !important; padding: 0 !important; border: 0 !important; border-radius: 14px !important; background: #fff !important; color: #16181d !important; box-shadow: 0 12px 40px rgba(16, 24, 40, .18), 0 2px 8px rgba(16, 24, 40, .08) !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div, li, dt, dd, small) { font-family: "IBM Plex Sans", system-ui, "Segoe UI", sans-serif !important; letter-spacing: 0 !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-dialog-head { margin: 0 !important; padding: 18px 20px 14px !important; border-bottom: 1px solid #f0f2f5 !important; background: #fff !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-dialog-head h2 { margin: 0 !important; font-size: 18px !important; line-height: 1.3 !important; font-weight: 600 !important; color: #16181d !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-x { border: 0 !important; border-radius: 10px !important; background: #f0f2f5 !important; color: #3d434d !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-x:hover { background: #e4e7ec !important; color: #16181d !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-label { font-size: 13px !important; font-weight: 500 !important; color: #3d434d !important; text-transform: none !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-req { color: #b42318 !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd p.p-muted { font-size: 13px !important; line-height: 1.5 !important; color: #69707c !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd :is(select, textarea) { border: 1px solid #e7e9ee !important; border-radius: 10px !important; background-color: #fff !important; color: #16181d !important; box-shadow: none !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd :is(select, textarea):is(:focus, :focus-visible) { border-color: #166534 !important; outline: 3px solid #e6f2ea !important; outline-offset: 0 !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .p-dialog-foot { border-top: 1px solid #f0f2f5 !important; background: #fff !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .btn { min-height: 40px !important; padding: 0 16px !important; border-radius: 10px !important; border: 1px solid #e7e9ee !important; background: #fff !important; color: #16181d !important; font-size: 14px !important; font-weight: 500 !important; box-shadow: none !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .btn:hover:not(:disabled) { background: #f4f5f7 !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .btn:focus-visible { outline: 2px solid #166534 !important; outline-offset: 2px !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .btn.btn-primary { border: 0 !important; background: #166534 !important; color: #fff !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .btn.btn-primary:hover:not(:disabled) { background: #14532d !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .ck-title { font-size: 15px !important; font-weight: 600 !important; color: #16181d !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .ck-rows { border: 1px solid #f0f2f5 !important; border-radius: 10px !important; background: #fff !important; }
${A} body:not(#pt0):not(#pt1) dialog.p-dialog.p-wd .ck-new { color: #14532d !important; font-weight: 600 !important; }
`;

// 🔴 CSS CHANGED (2026-12-06): the side menu on a short window (browser zoom 125% to 150% on the owner's 1366 x 768 laptop) | from:
// the list of pages kept its full height, so it ran under the account at the bottom (the account circle sat over Users) and pushed
// Unfold the menu below the window | to: the list of pages takes the room left between the mark and the account and scrolls inside
// it when it needs more; the account and Fold or Unfold the menu always show; on a window under 620px tall the rows are 4px lower.
// | why: CLAUDE.md "The screen we build for": zoom in and out must never cut or overlap anything.
const MENU_FIT = `
${A} body .niec-header .niec-nav { flex: 1 1 auto; min-height: 0; overflow-y: auto; overflow-x: hidden; scrollbar-width: none; }
${A} body .niec-header .niec-nav::-webkit-scrollbar { display: none; }
${A} body .niec-header :is(.niec-account, .niec-toggle, .niec-brand, .niec-search) { flex: 0 0 auto; }
/* The live QA of 6 Dec 2026, board M2 "folded": the gap before Admin's own pages is blank, no line. */
${A}[data-nav="closed"] body .niec-header .niec-sep { background: transparent; }
/* Board M1: the account menu is 260px wide and may stand out past the menu's edge. */
${A} body .niec-header .niec-menu { width: 260px; max-width: calc(100vw - 24px); }
/* The live QA of 7 Dec 2026: the menu itself scrolled (overflow-y auto), which also cut the account menu off at its edge. The list
   of pages scrolls inside the menu now, so the menu shows what stands out past it, as on board M1. */
${A} body .niec-header { overflow: visible; }
/* The quick search's and the card's dimmed backdrop also cover the strip kept for the scrollbar at the right (scrollbar-gutter:
   stable), so no white line shows beside the grey. A shadow paints only outside the backdrop, so nothing inside moves. */
${A} body .fly-pal-back { box-shadow: 48px 0 0 0 rgba(22, 24, 29, .32); }
${A} body .p-drawer-back { box-shadow: 48px 0 0 0 rgba(31, 31, 31, .32); }
@media (max-height: 640px) {
${A}[data-nav] body .niec-header .niec-nav a { min-height: 34px; height: 34px; }
${A}[data-nav="closed"] body .niec-header .niec-sr { margin-bottom: 8px; }
${A} body .niec-header .niec-sep { padding-top: 10px; padding-bottom: 4px; }
}
@media (max-height: 560px) {
${A}[data-nav] body .niec-header .niec-nav a { min-height: 32px; height: 32px; }
${A}[data-nav="closed"] body .niec-header .niec-search { display: none; }
${A} body .niec-header .niec-sep { padding-top: 6px; padding-bottom: 2px; }
}
/* If a list is still taller than its room (a very short window), it scrolls inside the menu and fades at its foot. */
@media (max-height: 520px) {
${A} body .niec-header .niec-nav { -webkit-mask-image: linear-gradient(#000 calc(100% - 18px), transparent); mask-image: linear-gradient(#000 calc(100% - 18px), transparent); padding-bottom: 18px; }
}
/* Menu QA of 7 Dec against boards M1, M2 and P1 to P4, measured in CSS px (the menu is drawn at 100%, answer 43). The words at the font's
   own line height; the section label .04em apart, 39px; the account 52px with a 32px mark in #dcfce7, the name 600 and the team 12px, a
   16px caret; a 1px #e1e4ea line 4px in from each side, 8px above the account; Fold the menu a plain row as drawn (no box, #69707c, one
   chevron), the two chevrons only on the folded menu's Unfold; in the account menu the head at the font's line height and a hairline
   above Log out. Fold the menu stays under the account (answer 43). */
${A} body:not(#qa1):not(#qa2) .niec-header :is(.niec-lbl, .niec-brand-name, .niec-search-lbl, .niec-fold-lbl, .niec-account-name, .niec-account-role, .niec-menu-head b, .niec-menu-head span, .niec-menu-note) { line-height: normal; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-sep, ${A} body:not(#qa1):not(#qa2) .niec-header .niec-sep span { letter-spacing: .04em; line-height: normal; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-account { margin-top: auto; padding-top: 8px; border-top: 0; position: relative; }
${L} body:not(#qa1):not(#qa2) .niec-header .niec-account::before { content: ""; position: absolute; top: 0; left: 4px; right: 4px; height: 1px; background: #e1e4ea; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-account-btn { min-height: 52px; height: 52px; padding: 0 10px; gap: 10px; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-avatar { flex: 0 0 32px; width: 32px; height: 32px; font-size: 12px; }
${L} body:not(#qa1):not(#qa2) .niec-header .niec-avatar { background: #dcfce7; color: #14532d; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-account-name { font-weight: 600; }
${A}:not(#cr0):not(#cr1):not(#cr2) body:not(#qa1):not(#qa2) .niec-header .niec-account-role:not(#qa3) { font-size: 12px; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-caret, ${A} body:not(#qa1):not(#qa2) .niec-header .niec-caret svg { width: 16px; height: 16px; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-toggle { padding: 0 14px; gap: 12px; font-weight: 400; }
${L} body:not(#qa1):not(#qa2) .niec-header .niec-toggle { background: transparent; border: 0; color: #69707c; }
${L} body:not(#qa1):not(#qa2) .niec-header .niec-toggle:hover { background: #e9ebef; color: #16181d; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-fold-ico svg { stroke-width: 1.8; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-fold-ico .niec-fold-two { display: none; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-fold-ico .niec-fold-one { display: none; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-fold-ico .niec-fold-two { display: inline; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-fold-ico svg { stroke-width: 1.9; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-toggle { width: 48px; padding: 0; gap: 0; }
${L}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-toggle { background: #fff; border: 1px solid #e7e9ee; color: #3d434d; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-account { padding-top: 0; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-account::before { content: none; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-account-btn { height: 36px; min-height: 36px; padding: 0; margin: 0 0 10px; }
/* Boards X2, X3 and K1 to K3 (folded): 20px above the mark and under Unfold, the mark 14px over Search, Search 8px over Today. */
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header { padding: 20px 12px; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-brand { padding: 0 0 14px; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-search { margin: 0 0 8px; }
${A}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-avatar { flex-basis: 36px; width: 36px; height: 36px; font-size: 13px; }
${L}[data-nav="closed"] body:not(#qa1):not(#qa2) .niec-header .niec-avatar { background: #e6f2ea; color: #14532d; }
${A} body:not(#qa1):not(#qa2) .niec-header .niec-logout { position: relative; }
${L} body:not(#qa1):not(#qa2) .niec-header .niec-logout::before { content: ""; position: absolute; top: -7px; left: 0; right: 0; height: 1px; background: #f0f2f5; }
`;

// 🔴 CSS CHANGED (2026-12-06): the Follow-up Team's All Students (followup.html) and the windows every team opens (Add student, the
// Ctrl K quick search, Add email at /my-email and its setup card) | from: the Chrome look (blue buttons, round chips, radio dots for the
// interest level, the page centred in 1200px and scaled to 88%) | to: the approved canvas "Simple card, every stage", boards F1 to F3 and
// X1 to X3: IBM Plex Sans on a white page, one green, hairlines, 10px corners, the interest level a small segmented control | why: the
// owner approved those boards (6 Dec 2026). Same contents, buttons and rights; what each button does is unchanged.
const FU = 'body:not(.p-student) main.p-page.fu-page:not(#fw0):not(#fw1)';
const NS = 'body dialog.p-dialog:has(.ns-form):not(#fw0):not(#fw1)';
const PAL = 'body .fly-pal-back:not(#fw0):not(#fw1)';
const BK = 'body.sr360-bulk main#page:not(#fw0):not(#fw1)';
const SS = 'body .ss-card:not(#fw0):not(#fw1)';
const SW = 'body dialog.p-dialog:has(.ss-card):not(#fw0):not(#fw1)';
const PLEX_F = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
const SVG = (d, c = '%2369707c', w = '1.8') => `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='${c}' stroke-width='${w}' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='${d}'/%3E%3C/svg%3E")`;
const HAND_FOLLOWUP_WIN = `
${A} ${FU}, ${A} ${FU} :is(h1, h2, h3, p, span, b, i, a, button, input, textarea, select, label, div),
${A} ${NS}, ${A} ${NS} :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div),
${A} ${PAL}, ${A} ${PAL} :is(input, button, span, b, small, kbd, div, label),
${A} ${BK}, ${A} ${BK} :is(h1, h2, p, span, b, a, button, input, select, label, div, summary),
${A} ${SS}, ${A} ${SS} :is(h2, p, span, b, a, button, input, select, label, div, summary) { font-family: ${PLEX_F}; letter-spacing: 0; }
/* ---- F1: the page: white, the full width beside the menu, 40px sides, no scaling of its own ---- */
${L}:has(${FU}), ${L} body:has(main.fu-page) { background-color: #fff; }
${A} ${FU} > .p-head > div > h1 ~ p#lead, ${A} ${FU} > .p-head > div > h1 ~ p#lead:not(.p-date) { display: block; }
${A} ${FU} { box-sizing: border-box; max-width: none; width: auto; margin: 0; padding: 0 40px 28px; color: #16181d; }
${A} ${FU} > * { zoom: 1; }
${A} ${FU} > .p-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0; padding: 28px 0 20px; }
${A} ${FU} > .p-head h1 { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; color: #16181d; }
${A} ${FU} > .p-head > div > h1 ~ p#lead { display: block; margin: 6px 0 0; font-size: 14px; line-height: 1.4; font-weight: 400; color: #69707c; }
${A} ${FU} > .p-head .btn.btn-primary { display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border: 0; border-radius: 10px; background: #166534; color: #fff; font-size: 14px; font-weight: 500; box-shadow: none; white-space: nowrap; }
${A} ${FU} > .p-head .btn.btn-primary:hover { background: #14532d; color: #fff; }
${A} ${FU} > .p-head .btn.btn-primary svg { flex: none; width: 16px; height: 16px; }
${A} ${FU} > :not(.p-head) { margin: 0 0 16px; }
${A} ${FU} > :not(.p-head):last-child { margin-bottom: 0; }
${A} ${FU} .btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* Panels: white, a hairline, 12px corners, no shadow. */
${A} ${FU} .fu-panel { background: #fff; border: 1px solid #e7e9ee; border-radius: 12px; box-shadow: none; overflow: hidden; }
/* Tasks for you */
${A} ${FU} .fu-th { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-height: 56px; box-sizing: border-box; padding: 0 20px; border-bottom: 1px solid #e7e9ee; }
${A} ${FU} .fu-th h2 { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; letter-spacing: 0; color: #16181d; }
${A} ${FU} .fu-count { display: inline-block; min-width: 0; height: auto; padding: 1px 8px; border-radius: 9px; background: #eef0f3; color: #3d434d; font-size: 12px; line-height: 18px; font-weight: 500; }
${A} ${FU} .fu-thint { font-size: 13px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-task { display: grid; grid-template-columns: 22px 200px minmax(0, 1fr) auto auto; gap: 14px; align-items: center; padding: 10px 20px; border-top: 0; border-bottom: 1px solid #eef0f3; font-size: 14px; }
${A} ${FU} .fu-ck { width: 20px; height: 20px; min-width: 0; min-height: 0; padding: 0; border-radius: 10px; border: 1.5px solid #c4c9d2; background: #fff; box-shadow: none; }
${A} ${FU} .fu-ck:hover { border-color: #166534; box-shadow: none; }
${A} ${FU} .fu-task .fu-name { font-size: 14px; font-weight: 600; color: #16181d; }
${A} ${FU} .fu-small { display: block; font-size: 12px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-task-text { font-size: 14px; font-weight: 400; color: #16181d; }
${A} ${FU} .fu-due { font-size: 12px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-due.late { color: #9a3412; }
${A} ${FU} :is(.fu-task, .fu-act, .fu-quick) .btn, ${A} ${FU} .fu-quick .fu-chip { display: inline-flex; align-items: center; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; font-size: 13px; font-weight: 500; box-shadow: none; white-space: nowrap; }
${A} ${FU} :is(.fu-task, .fu-act, .fu-quick) .btn:hover:not(:disabled), ${A} ${FU} .fu-quick .fu-chip:hover { background: #f4f5f7; color: #16181d; }
${A} ${FU} :is(.fu-task, .fu-act) .btn.on, ${A} ${FU} :is(.fu-task, .fu-act) .btn.on:hover, ${A} ${FU} .fu-quick .fu-chip[aria-pressed="true"] { border: 0; background: #e6f2ea; color: #14532d; }
/* An update on a task, opened under its row (board F3). */
${A} ${FU} .fu-thread { padding: 10px 20px 14px 56px; border-top: 0; border-bottom: 1px solid #eef0f3; background: #fbfcfd; }
${A} ${FU} .fu-thread :is(.tk-thread, .tk-body, .tk-inner) { margin: 0; padding: 0; border: 0; background: transparent; box-shadow: none; }
${A} ${FU} .fu-thread .tk-compose { display: flex; align-items: center; gap: 8px; margin: 0; padding: 0; border: 0; background: transparent; }
${A} ${FU} .fu-thread .tk-input { flex: 1; height: 40px; min-height: 40px; box-sizing: border-box; padding: 9px 12px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; color: #16181d; font-size: 14px; line-height: 20px; box-shadow: none; resize: none; }
${A} ${FU} .fu-thread .tk-input::placeholder { color: #69707c; opacity: 1; }
/* F2 and F3 (QA of 7 Dec 2026): what is typed in a note or an update is regular, as drawn (the Chrome look made it 500) */
${A} ${FU} :is(.fu-strip textarea, .fu-thread .tk-input) { font-weight: 400; }
${A} ${FU} .fu-thread .tk-input:is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${A} ${FU} .fu-thread .tk-send, ${A} ${FU} .fu-thread .tk-send:disabled { flex: none; height: 40px; min-height: 40px; padding: 0 16px; border: 0; border-radius: 10px; background: #166534; color: #fff; font-size: 14px; font-weight: 500; box-shadow: none; opacity: 1; }
${A} ${FU} .fu-thread .tk-send:disabled { cursor: default; }
${A} ${FU} .fu-thread .tk-send:hover:not(:disabled) { background: #14532d; }
${A} ${FU} .fu-thread .tk-list { margin: 0 0 10px; }
${A} ${FU} .fu-thread .tk-list:not([hidden]) { font-size: 13px; color: #3d434d; }
/* The Follow Up tabs: one grey track, the chosen tab white. */
${A} ${FU} .fu-bar { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
${A} ${FU} .fu-seg { display: inline-flex; flex-wrap: wrap; gap: 2px; padding: 4px; border-radius: 12px; background: #f0f2f5; border: 0; box-shadow: none; }
${A} ${FU} .fu-seg button { display: inline-flex; align-items: center; gap: 8px; height: 34px; min-height: 34px; padding: 0 14px; border: 0; border-radius: 9px; background: transparent; color: #3d434d; font-size: 14px; font-weight: 500; box-shadow: none; }
${A} ${FU} .fu-seg button:hover { background: rgba(16, 24, 40, .05); color: #16181d; }
${A} ${FU} .fu-seg button.on, ${A} ${FU} .fu-seg button.on:hover { background: #fff; color: #16181d; font-weight: 600; box-shadow: 0 1px 2px rgba(16, 24, 40, .14); }
${A} ${FU} .fu-seg button::after { display: none; }
${A} ${FU} .fu-seg button i { margin: 0; font-style: normal; font-size: 12px; font-weight: 500; color: #69707c; }
${A} ${FU} input.fu-search, ${A} ${FU} input.fu-search:not(:focus) { width: 280px; max-width: 100%; height: 40px; box-sizing: border-box; padding: 0 12px 0 36px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff ${SVG('M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4')} no-repeat 12px 50% / 16px 16px; color: #16181d; font-size: 14px; font-weight: 400; box-shadow: none; }
${A} ${FU} input.fu-search::placeholder { color: #69707c; opacity: 1; }
${A} ${FU} input.fu-search:focus { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
/* Interest: small chips with their count. */
${A} ${FU} .fu-tags { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
${A} ${FU} .fu-tags[hidden] { display: none; }
${A} ${FU} .fu-tags > span { margin: 0 2px 0 0; font-size: 13px; font-weight: 500; color: #3d434d; }
${A} ${FU} .fu-tags .fu-chip { display: inline-flex; align-items: center; gap: 6px; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 16px; border: 1px solid #e7e9ee; background: #fff; color: #3d434d; font-size: 13px; font-weight: 500; box-shadow: none; }
${A} ${FU} .fu-tags .fu-chip:hover { background: #f4f5f7; }
${A} ${FU} .fu-tags .fu-chip.on, ${A} ${FU} .fu-tags .fu-chip.on:hover { border-color: #166534; background: #e6f2ea; color: #14532d; }
${A} ${FU} .fu-tags .fu-chip i { margin: 0; opacity: 1; font-style: normal; font-size: 12px; font-weight: 500; color: #69707c; }
${A} ${FU} .fu-tags .fu-chip.on i { color: #14532d; }
/* The list: a table with a hairline under each row, each cell 10px 12px. */
${A} ${FU} .fu-row { display: grid; gap: 0; align-items: center; padding: 0; border: 0; font-size: 13px; color: #16181d; }
${A} ${FU} .fu-row > * { min-width: 0; padding: 10px 12px; box-sizing: border-box; }
/* The heading row and the student rows are separate grids: the last column is a fixed width in both, so every heading stands over its column (an "auto" last column was 24px in the heading and 201px in a row, which pushed the headings right). */
${A} ${FU} .fu-row.live { grid-template-columns: 49px minmax(170px, 337fr) minmax(70px, 77fr) minmax(150px, 161fr) minmax(90px, 122fr) minmax(308px, 339fr) 208px; }
${A} ${FU} .fu-row.moved { grid-template-columns: 49px minmax(170px, .9fr) minmax(170px, 1.1fr) minmax(330px, 1.3fr) minmax(170px, 1fr) 80px; }
/* Night review 4 (8 Dec 2026): at 910 px the progress column was 220px and "Payment" was cut to "Paymen" against CAS; 270px held the five steps whole (the list already scrolls sideways there).
   Deep review 4 (10 Dec 2026): 270px held "Payment" as the step reached, not the ticked "Payment" once paid (cut to "Payme" at 910 px): 330px holds every step with its tick. */
${A} ${FU} .fu-row.stop { grid-template-columns: 49px minmax(170px, .9fr) minmax(80px, .5fr) minmax(200px, 1.8fr) minmax(120px, .7fr) 104px; }
${A} ${FU} .fu-row.all { grid-template-columns: 49px minmax(240px, 1.3fr) minmax(110px, .6fr) minmax(220px, 1.6fr) minmax(150px, auto); }
/* Boards F1 to F3: the rows at the board's height (line-height normal, as drawn), the row numbers regular (Follow-up QA, 7 Dec). */
${A} ${FU} :is(.fu-panel, .fu-bar, .fu-tags) { line-height: normal; }
${A} ${FU} :is(.fu-panel, .fu-bar, .fu-tags) * { line-height: inherit; }
${A} ${FU} .fu-row.head { padding: 0; border-bottom: 1px solid #e7e9ee; font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; color: #69707c; }
/* a heading wraps to a second line on a narrow window rather than running into the next one (QA of 7 Dec 2026: "Next follow-up" ran into "Interest level" at 910px) */
${A} ${FU} .fu-row.head > * { white-space: normal; line-height: 1.3; }
${A} ${FU} #list > .fu-item, ${A} ${FU} #list > .fu-row:not(.head) { border-bottom: 1px solid #eef0f3; contain-intrinsic-size: auto 82px; }
${A} ${FU} #list > .fu-item:has(> .fu-strip) { border-bottom-color: #e7e9ee; background: #fbfcfd; }
${A} ${FU} #list > .fu-item:has(> .fu-strip) > .fu-row { border-bottom: 1px solid #eef0f3; }
${A} ${FU} .fu-num { font-size: 13px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-who { display: flex; align-items: center; gap: 10px; }
${A} ${FU} .fu-av { flex: none; display: grid; place-items: center; width: 32px; height: 32px; border-radius: 50%; background: #e6f2ea; color: #14532d; font-size: 12px; font-weight: 600; }
${A} ${FU} .fu-who-text { display: grid; grid-template-columns: minmax(0, auto) minmax(0, 1fr); justify-items: start; align-items: baseline; row-gap: 1px; column-gap: 0; min-width: 0; }
${A} ${FU} .fu-who-text > .fu-name { grid-column: 1 / -1; font-size: 14px; font-weight: 600; color: #16181d; text-align: left; }
${A} ${FU} .fu-name { min-height: 0; padding: 0; border: 0; background: none; letter-spacing: 0; box-shadow: none; }
${A} ${FU} .fu-name:hover { color: #166534; text-decoration: underline; }
${A} ${FU} .fu-who-text > .fu-phone { grid-column: 1; display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; margin: 0; font-size: 12px; font-weight: 400; color: #69707c; white-space: nowrap; }
${A} ${FU} .fu-phone a, ${A} ${FU} a.fu-phone { color: #166534; font-weight: 400; text-decoration: none; }
${A} ${FU} .fu-phone a:hover, ${A} ${FU} a.fu-phone:hover { text-decoration: underline; }
${A} ${FU} .fu-who-text > .fu-sub { grid-column: 2; justify-self: stretch; display: block; min-width: 0; margin: 0; font-size: 12px; font-weight: 400; color: #69707c; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${A} ${FU} .fu-who-text > :is(.fu-phone, a) + .fu-sub::before { content: "\\00a0·\\00a0"; }
${A} ${FU} .fu-who-text > .fu-from { grid-column: 1 / -1; display: inline-flex; align-items: center; height: 22px; margin: 3px 4px 0 0; padding: 0 9px; border-radius: 11px; background: #eef0f3; color: #3d434d; font-size: 12px; font-weight: 500; white-space: nowrap; }
${A} ${FU} .fu-stage { display: inline; padding: 0; border-radius: 0; background: transparent; font-size: 13px; font-weight: 400; color: #16181d; }
${A} ${FU} .fu-stage.app { color: #166534; }
${A} ${FU} .fu-stage.hold { color: #9a3412; }
${A} ${FU} .fu-stage.gone { color: #b42318; }
${A} ${FU} .fu-pill { display: inline-flex; align-items: center; gap: 0; height: 22px; max-width: 100%; padding: 0 9px; border-radius: 11px; font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${A} ${FU} .fu-pill::before { display: none; }
${A} ${FU} .fu-pill.wait { background: #fdeee3; color: #9a3412; }
${A} ${FU} .fu-pill.ok { background: #e6f2ea; color: #14532d; }
${A} ${FU} .fu-pill.view { background: #eef0f3; color: #3d434d; }
${A} ${FU} .fu-words { margin-top: 4px; font-size: 13px; color: #3d434d; }
${A} ${FU} .fu-next span { font-size: 13px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-next b { font-size: 13px; font-weight: 600; color: #16181d; }
${A} ${FU} .fu-next b.due { color: #9a3412; }
/* The interest level: a small segmented control (Interested, Decision Making, Cold). */
${A} ${FU} .fu-tgv { display: flex; flex-direction: row; flex-wrap: wrap; gap: 2px; width: max-content; max-width: 100%; box-sizing: border-box; padding: 3px; border-radius: 9px; background: #f0f2f5; }
${A} ${FU} .fu-opt { display: inline-flex; align-items: center; gap: 0; height: 28px; min-height: 28px; padding: 0 10px; border: 0; border-radius: 7px; background: transparent; color: #3d434d; font-size: 12px; font-weight: 500; white-space: nowrap; box-shadow: none; }
${A} ${FU} .fu-opt::before { display: none; }
${A} ${FU} .fu-opt:hover:not(:disabled) { background: rgba(16, 24, 40, .05); color: #16181d; }
${A} ${FU} .fu-opt.on, ${A} ${FU} .fu-opt.on:hover { background: #fff; color: #16181d; font-weight: 600; box-shadow: 0 1px 2px rgba(16, 24, 40, .14); }
${A} ${FU} .fu-opt:focus-visible { outline: 2px solid #166534; outline-offset: 1px; border-radius: 7px; }
${A} ${FU} .fu-act { display: flex; gap: 4px; justify-content: flex-end; flex-wrap: nowrap; }
${A} ${FU} .fu-view { font-size: 13px; color: #69707c; }
/* Night review (7 Dec 2026): In Application and Applying. The progress line was Chrome's (blue #0b57d0 steps and the step reached in blue
   words) and "View only" broke onto two lines; now the canvas green on #e4e7ec, the step reached in green, "View only" on one line. */
${A} ${FU} .fu-view { white-space: nowrap; }
/* In Application and Applying need more room than the list has at browser zoom 150% (910 px): the list scrolls sideways inside its
   frame then, so View only is never cut off. */
${A} ${FU} .fu-panel.fu-list:has(> .fu-row.moved) { overflow-x: auto; }
${A} ${FU} .fu-track li { color: #69707c; font-family: "IBM Plex Sans", system-ui, "Segoe UI", sans-serif; }
${A} ${FU} .fu-track li::before { background: #e4e7ec; }
${A} ${FU} .fu-track li.d { color: #16181d; }
${A} ${FU} .fu-track li.d::before { background: #166534; }
${A} ${FU} .fu-track li.n { color: #14532d; font-weight: 600; }
${A} ${FU} .fu-track li.n::before { background: linear-gradient(90deg, #166534 0 50%, #e4e7ec 50%); }
${A} ${FU} .fu-track li { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
@media (max-width: 1100px) {
${A} ${FU} .fu-track li { font-size: 11px; letter-spacing: 0; }
}
/* Add Note opened in its row (board F2): what they said and the next day side by side, the quick days and the buttons under them. */
${A} ${FU} .fu-strip { display: grid; grid-template-columns: minmax(0, 1fr) auto 200px; column-gap: 12px; row-gap: 0; align-items: end; padding: 4px 12px 16px 61px; border-top: 0; background: transparent; }
${A} ${FU} .fu-strip-grid { display: contents; }
${A} ${FU} .fu-strip:has(select) { grid-template-columns: minmax(0, 1fr) auto minmax(200px, max-content); }
${A} ${FU} .fu-strip select { padding-right: 36px; background-image: ${SVG('M6 9l6 6 6-6')}; background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; -webkit-appearance: none; appearance: none; }
${A} ${FU} .fu-strip label > span { white-space: nowrap; }
${A} ${FU} .fu-strip-grid > label:first-child { grid-column: 1 / 3; grid-row: 1; }
${A} ${FU} .fu-strip-grid > label:nth-child(2) { grid-column: 3; grid-row: 1; }
${A} ${FU} .fu-strip-grid > label:nth-child(2):empty { display: none; }
${A} ${FU} .fu-strip-grid > .fu-btns { grid-column: 2 / 4; grid-row: 2; justify-self: end; display: flex; flex-direction: row-reverse; gap: 8px; flex-wrap: nowrap; margin-top: 10px; }
${A} ${FU} .fu-strip:not(:has(> .fu-quick:not([hidden]))) > .fu-strip-grid > .fu-btns { grid-column: 1 / 4; }
${A} ${FU} .fu-strip > .fu-quick { grid-column: 1; grid-row: 2; align-self: center; margin-top: 10px; display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
${A} ${FU} .fu-strip > .fu-quick[hidden] { display: none; }
${A} ${FU} .fu-strip > :is(.fu-err, .fu-hint) { grid-column: 1 / -1; margin: 8px 0 0; }
${A} ${FU} .fu-strip > .fu-err[hidden], ${A} ${FU} .fu-strip > .fu-hint[hidden] { display: none; }
${A} ${FU} .fu-strip label { display: flex; flex-direction: column; gap: 6px; min-width: 0; font-size: 13px; font-weight: 500; color: #3d434d; }
${A} ${FU} .fu-strip label > span { font-size: 13px; font-weight: 500; color: #3d434d; }
${A} ${FU} .fu-strip .fu-req { font-weight: 500; color: #b42318; }
${A} ${FU} .fu-quick > span { font-size: 13px; font-weight: 500; color: #3d434d; }
${A} ${FU} .fu-strip textarea { width: 100%; min-height: 40px; max-height: 220px; box-sizing: border-box; padding: 9px 12px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; color: #16181d; font-size: 14px; line-height: 20px; box-shadow: none; resize: none; }
${A} ${FU} .fu-strip :is(input[type="date"], select) { width: 100%; min-width: 0; height: 40px; min-height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid #e7e9ee; border-radius: 10px; background-color: #fff; color: #16181d; font-size: 14px; box-shadow: none; }
${A} ${FU} .fu-strip :is(textarea, input, select)::placeholder { color: #69707c; opacity: 1; }
${A} ${FU} .fu-strip :is(textarea, input[type="date"], select):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${A} ${FU} .fu-strip .p-date-text { left: 12px; font-size: 14px; color: #16181d; }
${A} ${FU} .fu-strip .p-date.is-empty .p-date-text { color: #69707c; }
${A} ${FU} .fu-strip .bad { box-shadow: 0 0 0 2px #b42318 inset; }
${A} ${FU} .fu-btns .btn { display: inline-flex; align-items: center; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; white-space: nowrap; }
${A} ${FU} .fu-btns .btn:hover:not(:disabled) { background: #f4f5f7; color: #16181d; }
${A} ${FU} .fu-btns .btn.red, ${A} ${FU} .fu-btns .btn.red:hover:not(:disabled) { color: #b42318; }
${A} ${FU} .fu-btns .btn.btn-primary { border: 0; background: #166534; color: #fff; }
${A} ${FU} .fu-btns .btn.btn-primary:hover:not(:disabled) { background: #14532d; color: #fff; }
${A} ${FU} .fu-err { font-size: 12px; font-weight: 500; color: #b42318; }
${A} ${FU} .fu-hint { font-size: 12px; font-weight: 400; color: #69707c; }
${A} ${FU} .fu-empty { padding: 34px 20px; border: 0; font-size: 14px; color: #69707c; }
/* A search that finds nobody on this tab names the tab the student is on, with a green word to show it (fresh eyes, 8 Dec 2026). */
${A} ${FU} .fu-empty .fu-empty-go { padding: 0; border: 0; background: none; color: #166534; font: inherit; font-weight: 500; cursor: pointer; }
${A} ${FU} .fu-empty .fu-empty-go:hover { color: #14532d; text-decoration: underline; }
${A} ${FU} .fu-tempty { padding: 16px 20px; border: 0; font-size: 13px; color: #69707c; }
/* A narrow window (zoom 125% to 150% on the laptop): the columns give way, the interest level wraps inside its cell. */
@media (max-width: 1180px) {
${A} ${FU} .fu-row.live { grid-template-columns: 32px minmax(120px, 2fr) minmax(48px, .6fr) minmax(140px, 1fr) minmax(70px, .7fr) minmax(0, 2fr) 118px; } /* the buttons' column a fixed width, so the headings line up with the rows (an auto column sized itself to the empty heading cell; QA of 7 Dec 2026) */
/* Follow-up QA of 7 Dec 2026 at 910px: the interest level and the pill kept whole, the two buttons one above the other. */
${A} ${FU} .fu-tgv { width: auto; }
${A} ${FU} .fu-act { flex-direction: column; align-items: stretch; }
${A} ${FU} .fu-act .btn { justify-content: center; }
${A} ${FU} .fu-opt { padding: 0 6px; }
${A} ${FU} .fu-who-text > .fu-phone { white-space: normal; overflow: visible; }
${A} ${FU} .fu-who-text > .fu-sub { grid-column: 1 / -1; white-space: normal; overflow-wrap: anywhere; }
${A} ${FU} .fu-who-text > :is(.fu-phone, a) + .fu-sub::before { content: none; }
${A} ${FU} .fu-task { grid-template-columns: 22px 160px minmax(0, 1fr) auto auto; }
${A} ${FU} .fu-strip { padding-left: 52px; }
}
/* ---- X1: Add student, the window ---- */
${A} ${NS} { width: 620px; max-width: calc(100vw - 32px); padding: 0; border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); }
${A} ${NS}::backdrop { background: rgba(22, 24, 29, .32); }
/* Deep review of 7 Dec 2026: the source's "+ Add a missing choice" link in the one green, not Chrome's blue. */
${L} ${NS} .p-link { color: #166534; }
${A} ${NS} .p-dialog-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin: 0; padding: 18px 20px 14px; border-bottom: 1px solid #f0f2f5; background: #fff; }
${A} ${NS} .p-dialog-head h2 { margin: 0; font-size: 18px; line-height: 1.3; font-weight: 600; letter-spacing: 0; color: #16181d; }
${A} ${NS} .p-dialog-head .p-x { display: grid; place-items: center; width: 36px; height: 36px; min-width: 36px; min-height: 36px; padding: 0; border: 0; border-radius: 10px; background: #f4f5f7 ${SVG('M6 6l12 12M18 6L6 18', '%233d434d', '1.9')} no-repeat center / 16px 16px; color: transparent; font-size: 0; box-shadow: none; }
${A} ${NS} .p-dialog-head .p-x:hover { background-color: #e4e7ec; }
${A} ${NS} .p-dialog-body { margin: 0; padding: 0; }
${A} ${NS} .ns-form { display: flex; flex-direction: column; padding: 18px 20px; }
${A} ${NS} .ns-form > h3 { margin: 0 0 12px; padding: 0; border: 0; font-size: 12px; line-height: 1.3; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #69707c; }
${A} ${NS} .ns-form > h3:first-child:has(+ .p-form + h3) { margin-bottom: 6px; }
${A} ${NS} .ns-form > .p-form { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px 14px; margin: 0; }
${A} ${NS} .ns-form > .p-form + h3 { margin-top: 16px; }
${A} ${NS} .ns-form > h3:first-child:has(+ .p-form + h3) + .p-form { grid-template-columns: minmax(0, 1fr); gap: 12px; }
${A} ${NS} .ns-form .p-form > div.p-field:empty { display: none; }
${A} ${NS} .p-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; }
${A} ${NS} .p-field[hidden] { display: none; }
${A} ${NS} .p-label { margin: 0; font-size: 13px; line-height: 1.3; font-weight: 500; letter-spacing: 0; text-transform: none; color: #3d434d; }
${A} ${NS} .p-req { font-weight: 500; color: #b42318; }
${A} ${NS} :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea) { width: 100%; height: 40px; min-height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid #e7e9ee; border-radius: 10px; background-color: #fff; color: #16181d; font-size: 14px; font-weight: 400; box-shadow: none; }
${A} ${NS} select { padding-right: 36px; background-image: ${SVG('M6 9l6 6 6-6')}; background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; -webkit-appearance: none; appearance: none; }
${A} ${NS} :is(input, select, textarea)::placeholder { color: #69707c; opacity: 1; }
${A} ${NS} :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${A} ${NS} .p-date-text { left: 12px; font-size: 14px; font-weight: 400; color: #16181d; }
${A} ${NS} .p-date.is-empty .p-date-text { color: #69707c; }
${A} ${NS} .p-msg:empty { display: none; }
${A} ${NS} .p-msg:not(:empty) { margin: 0 20px 12px; }
${A} ${NS} .p-dialog-foot { display: flex; justify-content: flex-end; gap: 8px; margin: 0; padding: 14px 20px 18px; border-top: 1px solid #f0f2f5; background: #fff; }
${A} ${NS} .p-dialog-foot .btn { display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; white-space: nowrap; }
${A} ${NS} .p-dialog-foot .btn:hover:not(:disabled) { background: #f4f5f7; color: #16181d; }
${A} ${NS} .p-dialog-foot .btn.btn-primary { border: 0; background: #166534; color: #fff; }
${A} ${NS} .p-dialog-foot .btn.btn-primary:hover:not(:disabled) { background: #14532d; color: #fff; }
${A} ${NS} .btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* The same frame for the setup for sending when it opens as a window (the Follow-up Team's #setup). */
${A} ${SW} { padding: 0; border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); }
${A} ${SW}::backdrop { background: rgba(22, 24, 29, .32); }
${A} ${SW} .p-dialog-head { padding: 18px 20px 14px; border-bottom: 1px solid #f0f2f5; background: #fff; }
${A} ${SW} .p-dialog-head h2 { margin: 0; font-family: ${PLEX_F}; font-size: 18px; line-height: 1.3; font-weight: 600; letter-spacing: 0; color: #16181d; }
${A} ${SW} .p-dialog-head .p-x { display: grid; place-items: center; width: 36px; height: 36px; min-width: 36px; min-height: 36px; padding: 0; border: 0; border-radius: 10px; background: #f4f5f7 ${SVG('M6 6l12 12M18 6L6 18', '%233d434d', '1.9')} no-repeat center / 16px 16px; color: transparent; font-size: 0; box-shadow: none; }
${A} ${SW} > :not(.p-dialog-head) .btn.btn-primary:not(.ss-card .btn), ${A} ${SW} .p-dialog-foot .btn.btn-primary { height: 40px; min-height: 40px; padding: 0 16px; border: 0; border-radius: 10px; background: #166534; color: #fff; font-family: ${PLEX_F}; font-size: 14px; font-weight: 500; box-shadow: none; outline-color: #166534; }
/* ---- X2: the quick search (Ctrl K) ---- */
${A} ${PAL} { padding-top: 96px; background: rgba(22, 24, 29, .32); backdrop-filter: none; }
${A} ${PAL} .fly-pal { width: min(600px, calc(100vw - 32px)); border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); overflow: hidden; }
${A} ${PAL} .fly-pal-field { display: flex; align-items: center; gap: 10px; height: 56px; box-sizing: border-box; margin: 0; padding: 0 18px; border-bottom: 1px solid #e7e9ee; color: #69707c; font-size: 16px; }
${A} ${PAL} .fly-pal-field > svg { flex: none; width: 18px; height: 18px; }
${A} ${PAL} .fly-pal-input, ${A} ${PAL} .fly-pal-input:focus { flex: 1; min-width: 0; width: auto; height: 54px; margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; color: #16181d; font-size: 16px; font-weight: 400; outline: 0; box-shadow: none; }
${A} ${PAL} .fly-pal-input::placeholder { color: #69707c; opacity: 1; }
${A} ${PAL} .fly-pal-input::-webkit-search-cancel-button { display: none; }
${A} ${PAL} .fly-pal-esc { flex: none; margin-left: auto; padding: 1px 6px; border: 1px solid #e1e4ea; border-radius: 5px; background: #f0f2f5; color: #69707c; font-size: 11px; line-height: 1.5; font-weight: 500; box-shadow: none; }
${A} ${PAL} .fly-pal-list { padding: 8px; }
${A} ${PAL} .fly-pal-group { padding: 6px 10px; font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; color: #69707c; }
${A} ${PAL} .fly-pal-item { display: flex; align-items: center; gap: 12px; min-height: 42px; box-sizing: border-box; padding: 0 10px; border: 0; border-radius: 10px; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; }
${A} ${PAL} .fly-pal-item:hover { background: #f4f5f7; color: #16181d; }
${A} ${PAL} .fly-pal-item.on, ${A} ${PAL} .fly-pal-item.on:hover { background: #e6f2ea; color: #14532d; }
${A} ${PAL} .fly-pal-ico { flex: none; display: grid; font-size: 18px; color: #69707c; }
${A} ${PAL} .fly-pal-item.on .fly-pal-ico { color: #14532d; }
${A} ${PAL} .fly-pal-main { display: flex; align-items: baseline; gap: 8px; min-width: 0; }
${A} ${PAL} .fly-pal-main b { display: block; font-size: 14px; font-weight: 500; color: inherit; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${A} ${PAL} .fly-pal-main small { font-size: 12px; font-weight: 400; color: #69707c; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${A} ${PAL} .fly-pal-empty { padding: 14px 10px; font-size: 14px; color: #69707c; }
${A} ${PAL} .fly-pal-foot { display: flex; gap: 16px; padding: 10px 18px; border-top: 1px solid #e7e9ee; background: #fafbfc; font-size: 12px; font-weight: 400; color: #69707c; }
/* Menu QA of 7 Dec, board X2: the group name and the foot at the font's own line height; the foot's words regular, as drawn. */
${A} ${PAL} .fly-pal-group, ${A} ${PAL} .fly-pal-foot, ${A} ${PAL} .fly-pal-foot span { line-height: normal; }
${A} ${PAL} .fly-pal-foot span { font-weight: 400; }
/* ---- X3: Add email (/my-email): the page frame ---- */
${L}:has(${BK}), ${L} body.sr360-bulk { background-color: #fff; }
${A} ${BK} { box-sizing: border-box; max-width: none; margin: 0; padding: 0 40px 28px; color: #16181d; }
${A} ${BK} #view > .p-head { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0; padding: 28px 0 20px; }
${A} ${BK} #view > .p-head h1 { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; color: #16181d; }
${A} ${BK} #view > .p-head > div > h1 ~ p.p-sub { display: block; margin: 6px 0 0; font-size: 14px; line-height: 1.4; font-weight: 400; color: #69707c; }
${A} ${BK} #view > .p-card { margin: 0; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
/* ---- The setup for sending (board X3), wherever it opens ---- */
${A} ${SS} { max-width: 920px; margin: 0; padding: 0; border: 1px solid #e7e9ee; border-radius: 12px; background: #fff; color: #16181d; box-shadow: none; overflow: hidden; }
${A} ${SS} .ss-head { display: grid; grid-template-columns: max-content minmax(0, 1fr); align-items: center; column-gap: 10px; margin: 0; padding: 20px; border: 0; }
${A} ${SS} .ss-icon-main { display: none; }
${A} ${SS} .ss-words { display: contents; }
${A} ${SS} .ss-words h2 { grid-column: 1; grid-row: 1; margin: 0; font-size: 18px; line-height: 1.3; font-weight: 600; letter-spacing: 0; color: #16181d; }
${A} ${SS} .ss-words p { grid-column: 1 / -1; grid-row: 2; margin: 4px 0 0; font-size: 13px; line-height: 1.4; font-weight: 400; color: #69707c; }
${A} ${SS} .ss-sum { grid-column: 2; grid-row: 1; justify-self: start; display: inline-flex; align-items: center; height: 22px; margin: 0; padding: 0 9px; border-radius: 11px; background: #fdeee3; color: #9a3412; font-size: 12px; font-weight: 500; white-space: nowrap; }
${A} ${SS} .ss-sum.is-ok { background: #e6f2ea; color: #14532d; }
${A} ${SS} .ss-rows { margin: 0; padding: 0; border: 0; }
${A} ${SS} .ss-item { margin: 0; padding: 16px 20px; border: 0; border-top: 1px solid #eef0f3; background: transparent; }
${A} ${SS} .ss-row { display: flex; align-items: center; gap: 14px; margin: 0; padding: 0; border: 0; }
${A} ${SS} .ss-ico { position: relative; flex: none; width: 40px; height: 40px; border-radius: 10px; background-color: #e6f2ea; background-position: center; background-repeat: no-repeat; background-size: 18px 18px; }
${A} ${SS} .ss-ico-email { background-image: ${SVG('M3 6h18v12H3zM3 7l9 6 9-6', '%2314532d')}; }
${A} ${SS} .ss-ico-signature { background-image: ${SVG('M4 20h4L19 9l-4-4L4 16zM14 6l4 4', '%2314532d')}; }
${A} ${SS} .ss-ico-whatsapp { background-image: ${SVG('M4 20l1.5-4A8 8 0 1112 20a8 8 0 01-4-1z', '%2314532d')}; }
${A} ${SS} .ss-ico .ss-dot { position: absolute; right: -4px; bottom: -4px; display: grid; place-items: center; width: 16px; height: 16px; box-sizing: border-box; border: 2px solid #fff; border-radius: 8px; background: #b45309; color: #fff; font-size: 10px; line-height: 1; font-weight: 700; }
${A} ${SS} .ss-ico .ss-dot.is-ok { background: #166534 ${SVG('M5 12l5 5L20 7', '%23fff', '3')} no-repeat center / 10px 10px; color: transparent; font-size: 0; }
/* Menu QA of 7 Dec, board X3: the state dot 16px inside a 2px white ring (20px in all), 4px out at the corner. */
${A} ${SS} .ss-ico .ss-dot:not(#qa1):not(#qa2) { right: -4px; bottom: -4px; width: 20px; height: 20px; box-sizing: border-box; border: 2px solid #fff; border-radius: 8px; }
${A} ${BK} #view > .p-head > div > h1 ~ p.p-sub, ${A} ${SS} details > summary { line-height: normal; }
${A} ${SS} .ss-text { flex: 1; display: flex; flex-direction: column; gap: 2px; min-width: 0; }
${A} ${SS} .ss-text b { font-size: 15px; line-height: 1.3; font-weight: 600; color: #16181d; }
${A} ${SS} .ss-text span { font-size: 13px; line-height: 1.4; font-weight: 400; color: #9a3412; }
${A} ${SS} .ss-row:has(.ss-dot.is-ok) .ss-text span { color: #69707c; }
${A} ${SS} .btn { display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; white-space: nowrap; }
${A} ${SS} .btn:hover:not(:disabled) { background: #f4f5f7; color: #16181d; }
${A} ${SS} .ss-row .btn.btn-primary[aria-expanded="false"] { border: 0; background: #e6f2ea; color: #14532d; }
${A} ${SS} .ss-row .btn.btn-primary[aria-expanded="false"]:hover:not(:disabled) { background: #d5eadb; color: #14532d; }
${A} ${SS} .ss-row .btn[aria-expanded="true"], ${A} ${SS} .ss-row .btn[aria-expanded="true"]:hover:not(:disabled) { border: 1px solid #e7e9ee; background: #fff; color: #16181d; }
${A} ${SS} .ss-form .btn.btn-primary { border: 0; background: #166534; color: #fff; }
${A} ${SS} .ss-form .btn.btn-primary:hover:not(:disabled) { background: #14532d; color: #fff; }
${A} ${SS} .btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
${A} ${SS} .ss-form-box:empty { display: none; }
${A} ${SS} .ss-form-box { margin: 0; padding: 0; border: 0; background: transparent; }
${A} ${SS} .ss-form { display: flex; flex-direction: column; gap: 12px; margin: 14px 0 0 54px; padding: 0; border: 0; background: transparent; }
${A} ${SS} .ss-form .p-form { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; margin: 0; }
${A} ${SS} .p-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; margin: 0; }
${A} ${SS} .p-label { margin: 0; font-size: 13px; line-height: 1.3; font-weight: 500; letter-spacing: 0; text-transform: none; color: #3d434d; }
${A} ${SS} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) { width: 100%; height: 40px; min-height: 40px; box-sizing: border-box; padding: 0 12px; border: 1px solid #e7e9ee; border-radius: 10px; background-color: #fff; color: #16181d; font-size: 14px; font-weight: 400; box-shadow: none; }
${A} ${SS} textarea { height: auto; padding: 9px 12px; }
${A} ${SS} :is(input, select, textarea)::placeholder { color: #69707c; opacity: 1; }
${A} ${SS} :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${A} ${SS} .ss-more { margin: 0; padding: 0; border: 0; background: transparent; }
${A} ${SS} .ss-more > summary { display: flex; align-items: center; gap: 6px; padding: 0; list-style: none; font-size: 13px; font-weight: 500; color: #166534; cursor: pointer; }
${A} ${SS} .ss-more > summary::-webkit-details-marker { display: none; }
${A} ${SS} .ss-more > summary::marker { content: ""; }
${A} ${SS} .ss-more > summary::before { content: ""; flex: none; width: 14px; height: 14px; background: ${SVG('M9 6l6 6-6 6', '%23166534', '2')} no-repeat center / 14px 14px; transition: transform .15s; }
${A} ${SS} .ss-more[open] > summary::before { transform: rotate(90deg); }
${A} ${SS} .ss-more > .p-form { margin-top: 12px; }
${A} ${SS} .ss-form > p { margin: 0; font-size: 13px; line-height: 1.4; font-weight: 400; color: #69707c; }
${A} ${SS} .ss-form .p-bar { display: flex; gap: 8px; margin: 0; padding: 0; border: 0; background: transparent; }
${A} ${SS} .ss-form .p-msg:empty { display: none; }
${A} ${SS} .ss-copy { display: flex; align-items: flex-start; gap: 10px; margin: 4px 20px 20px; padding: 12px 14px; border: 0; border-radius: 10px; background: #e6f2ea; color: #14532d; font-size: 13px; line-height: 1.5; font-weight: 400; }
${A} ${SS} .ss-copy > span { color: #14532d; font-size: 13px; line-height: 1.5; font-weight: 400; }
/* Board X3: inside the window the card has no second frame (Follow-up QA, 7 Dec). */
${A} ${SW} .ss-card { border: 0; max-width: none; }
${A} ${SS} .ss-copy .ss-copy-ico { flex: none; display: block; width: 16px; height: 16px; margin-top: 2px; padding: 0; border-radius: 0; background: ${SVG('M5 12l5 5L20 7', '%2314532d', '2.2')} no-repeat center / 16px 16px; color: transparent; font-size: 0; }
`;

// The hand-written part must win over every generated rule, also over the light look's strongest selectors (two ids, !important):
// each of its selectors gets three ids that match nothing (:not(#cr0)...), and each of its declarations !important.
const BOOST = ':not(#cr0):not(#cr1):not(#cr2)';

// 🔴 CSS CHANGED (2026-12-06): Events and marketing in the canvas look (the owner, 6 Dec 2026: "same as for this canvas", chosen as
// multiple choice over Chrome blue; boards E1 to E4 of "Simple card, every stage") | from: Chrome's Google Sans, blue buttons, blue
// chips and blue bars on this page and its three windows | to: IBM Plex Sans, the canvas's one green (#166534, #14532d, #e6f2ea),
// grey words #69707c, hairlines #e7e9ee, white panels with 12px corners and no shadow, 10px buttons, the canvas's red, amber and green
// pills | why: one look with the side menu (answer 43); the layout is unchanged; light only (answer 44).
const EVENTS = `
${A} body .ev-page, ${A} body .ev-page :is(h1, h2, h3, p, span, b, small, i, a, button, input, select, label, div, td, th),
${A} body dialog.p-dialog:has(.ev-win), ${A} body dialog.p-dialog:has(.ev-win) :is(h2, h3, p, span, b, small, a, button, input, select, textarea, label, div, td, th) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L}:has(body .ev-page), ${L} body:has(.ev-page) { background-color: #fff; }
${L} body .ev-page { color: #16181d; }
${A} body .ev-page .p-head h1 { font-size: 26px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; }
${L} body .ev-page .p-head h1 { color: #16181d; }
${A} body .ev-page .p-head p { font-size: 14px; font-weight: 400; }
${L} body .ev-page :is(.p-head p, .p-muted, .ev-sub, .ev-box-note, .ev-psub, .ev-none) { color: #69707c; }
/* Buttons: the canvas's 40px, 10px corners; the main one green, the others white with a hairline. */
${A} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn { min-height: 40px; height: 40px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 500; box-shadow: none; }
${A} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn-sm { min-height: 32px; height: 32px; padding: 0 12px; border-radius: 8px; font-size: 13px; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn:not(.btn-primary) { background: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn:not(.btn-primary):not(.btn-danger) * { color: inherit; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn:not(.btn-primary):hover:not(:disabled) { background: #f4f5f7; color: #16181d; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn-primary { background: #166534; color: #fff; border: 1px solid #166534; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn-primary:hover:not(:disabled) { background: #14532d; color: #fff; border-color: #14532d; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn-primary:disabled { background: #e6f2ea; color: #69707c; border-color: #e6f2ea; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn.btn-danger { background: #fff; color: #9f1d14; border: 1px solid #e7e9ee; }
${L} body :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
${L} body .ev-page a { color: #166534; }
${L} body .ev-page :is(.ev-psub, .ev-phone) a { color: #1d4ed8; }
/* The intake picker, the searches and the fields: white, a hairline, 10px corners, a green ring when chosen. */
${A} body .ev-page :is(#intake, .ev-search), ${A} body dialog.p-dialog:has(.ev-win) :is(input:not([type=checkbox]):not([type=radio]), select, textarea) { border-radius: 10px; box-shadow: none; font-size: 14px; }
${A} body .ev-page #intake { height: 40px; font-weight: 500; }
${L} body .ev-page :is(#intake, .ev-search), ${L} body dialog.p-dialog:has(.ev-win) :is(input:not([type=checkbox]):not([type=radio]), select, textarea) { background-color: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${L} body .ev-page :is(#intake, .ev-search):is(:focus, :focus-visible), ${L} body dialog.p-dialog:has(.ev-win) :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: inset 0 0 0 1px #166534, 0 0 0 3px #e6f2ea; }
${A} body dialog.p-dialog:has(.ev-win) .ev-cur button { box-shadow: none; }
${L} body dialog.p-dialog:has(.ev-win) .ev-cur button { background: #fff; color: #3d434d; border-color: #e7e9ee; }
${L} body dialog.p-dialog:has(.ev-win) .ev-cur button.on { background: #e6f2ea; color: #14532d; border-color: #166534; }
${L} body .ev-page .ev-intake { color: #69707c; }
/* The figure tiles. */
${L} body .ev-page .ev-band > .ev-band-cell { background: #fff; border: 1px solid #e7e9ee; border-radius: 12px; box-shadow: none; padding: 16px 20px; }
${A} body .ev-page .ev-band > .ev-band-cell > span { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 13px; font-weight: 400; }
${A} body .ev-page .ev-band > .ev-band-cell > b { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 24px; font-weight: 600; line-height: 1.2; }
${A} body .ev-page .ev-band > .ev-band-cell > small { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 12px; font-weight: 400; }
${L} body .ev-page .ev-band > .ev-band-cell > :is(span, small) { color: #69707c; }
${L} body .ev-page .ev-band > .ev-band-cell > b { color: #16181d; }
/* The notes: amber for the unlinked social media students, grey otherwise. */
${L} body .ev-page .ev-note { background: #f4f5f7; color: #3d434d; border: 0; border-radius: 10px; box-shadow: none; }
${L} body .ev-page .ev-note.warn { background: #fff4e0; color: #5c3300; }
/* Panels: white, a hairline, 12px corners, no shadow; their titles 15px semi-bold. */
${L} body .ev-page .ev-box { background: #fff; border: 1px solid #e7e9ee; border-radius: 12px; box-shadow: none; }
${A} body .ev-page :is(.ev-box-title, .ev-box-head h3, .ev-box-head h2) { font-size: 15px; font-weight: 600; }
${L} body .ev-page :is(.ev-box-title, .ev-box-head h3, .ev-box-head h2) { color: #16181d; }
${L} body .ev-page :is(.ev-bar, .ev-box-title, .ev-box-head, .ev-tiles, .ev-tools) { border-color: #e7e9ee; }
/* The chips All, Events, Campaigns. */
${A} body .ev-page .ev-chips button { height: 30px; min-height: 30px; padding: 0 10px; border-radius: 15px; font-size: 13px; font-weight: 500; box-shadow: none; }
${L} body .ev-page .ev-chips button { background: #fff; color: #3d434d; border: 1px solid #e7e9ee; }
${L} body .ev-page .ev-chips button.on, ${L} body .ev-page .ev-chips button[aria-pressed="true"] { background: #e6f2ea; color: #14532d; border-color: #166534; }
/* The list and the student tables. */
${L} body .ev-page .ev-table th, ${L} body .ev-page .ev-person.head { background: #fafbfc; color: #69707c; border-color: #e7e9ee; }
${A} body .ev-page .ev-table th, ${A} body .ev-page .ev-person.head > div { font-size: 13px; font-weight: 500; }
${L} body .ev-page .ev-table td, ${L} body .ev-page .ev-person { border-color: #f0f2f5; color: #16181d; }
${L} body .ev-page .ev-row:hover > td, ${L} body .ev-page .ev-person:not(.head):hover { background: #fafbfc; }
${A} body .ev-page .ev-name { font-size: 14px; font-weight: 500; }
${L} body .ev-page .ev-name { color: #16181d; }
${L} body .ev-page .ev-ico { background: #e6f2ea; color: #14532d; }
${L} body .ev-page .ev-ico.is-campaign, ${L} body .ev-page .ev-row.is-campaign .ev-ico { background: #e8eefc; color: #1d4ed8; }
${L} body .ev-page .ev-appl i { background: #eef0f3; }
${L} body .ev-page .ev-appl i::after { background: #166534; }
/* The follow-up pills. */
${A} body .ev-page .ev-fu { height: 24px; padding: 0 10px; border-radius: 12px; font-size: 13px; font-weight: 500; }
${L} body .ev-page .ev-fu.bad { background: #fdecea; color: #9f1d14; }
${L} body .ev-page .ev-fu.warn { background: #fff4e0; color: #8a4b00; }
${L} body .ev-page .ev-fu.good { background: #e6f2ea; color: #166534; }
${L} body .ev-page .ev-fu.quiet { background: #eef0f3; color: #3d434d; }
/* The opened event: its tags, the bars, Who followed up, the status tiles and the student rows. */
${A} body .ev-page .ev-tag { height: 24px; padding: 0 10px; border-radius: 12px; font-size: 13px; font-weight: 500; }
${L} body .ev-page .ev-tag { background: #f0f2f5; color: #3d434d; border: 0; }
${L} body .ev-page .ev-flow2-line i { background: #eef0f3; }
${L} body .ev-page .ev-flow2-line.is-0 i::after { background: #86b996; }
${L} body .ev-page .ev-flow2-line:not(.is-0) i::after { background: #166534; }
${A} body .ev-page .ev-flow2-note { margin: 10px 0 0; font: 400 12px/1.5 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
${L} body .ev-page .ev-flow2-note { color: #69707c; }
${L} body .ev-page .ev-flow2-line > span { color: #3d434d; }
${L} body .ev-page .ev-who-row { border-color: #f0f2f5; color: #16181d; }
${L} body .ev-page .ev-who-row.is-none span { color: #9f1d14; }
${A} body .ev-page .ev-tile { border-radius: 10px; box-shadow: none; font-size: 12px; }
${L} body .ev-page .ev-tile { background: #fff; border: 1px solid #e7e9ee; color: #3d434d; }
${L} body .ev-page .ev-tile.on { background: #f3f9f5; border-color: #166534; }
${A} body .ev-page .ev-tile b { font-size: 20px; font-weight: 600; }
${L} body .ev-page .ev-tile b { color: #3d434d; }
${L} body .ev-page .ev-tile.bad b { color: #9f1d14; }
${L} body .ev-page .ev-tile.warn b { color: #8a4b00; }
${L} body .ev-page .ev-tile.good b { color: #166534; }
${L} body .ev-page .ev-tile.info b { color: #1d4ed8; }
${L} body .ev-page .ev-tile span { color: #3d434d; }
${L} body .ev-page .ev-when { color: #3d434d; }
${L} body .ev-page .ev-when.wait { color: #9f1d14; }
${L} body .ev-page #eventView.ev-dropping { outline: 2px dashed #166534; background: #f3f9f5; }
/* The page's frame, measured on E1 and E2 (6 Dec 2026, "exactly like the board"): the whole width beside the menu, 28px above, 40px
   at each side, 28px below; the title 26px semi-bold with its grey line 6px under it; 20px under the title row and the figures, 12px
   between the figures, 16px under a note. The shared rules that hold a page to a 1200px column and hide its line do not apply here. */
${A} body:not(.p-student) main.p-page.ev-page { max-width: none; width: auto; margin: 0; padding: 28px 40px 28px; box-sizing: border-box; }
${A} body main.ev-page .p-head { align-items: flex-end; gap: 24px; margin: 0 0 20px; padding: 0; }
${A} body main.ev-page .p-head > div > h1 ~ p:not(.p-date):not([class*="date"]) { display: block; margin: 6px 0 0; font-size: 14px; line-height: 1.4; }
${A} body main.ev-page .p-head h1 { margin: 0; }
${A} body main.ev-page .ev-band { gap: 12px; margin: 0 0 20px; }
${A} body main.ev-page .ev-note { margin: 0 0 16px; padding: 10px 14px; font-size: 14px; line-height: 1.45; }
/* Board E1: the warning band in one row, the triangle, the words, "Show them" at the right (Manager QA, 7 Dec 2026). */
${A} body main.ev-page .ev-note.ev-note-row { display: flex; align-items: center; gap: 10px; font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
${A} body main.ev-page .ev-note.ev-note-row b { font-weight: 600; }
${A} body main.ev-page .ev-note-row .ev-note-show { margin-left: auto; padding: 0; border: 0; background: none; box-shadow: none; min-height: 0; height: auto; font: 500 14px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; cursor: pointer; white-space: nowrap; }
${L} body main.ev-page .ev-note-row .ev-note-show { color: #8a4b00; text-decoration: underline; text-underline-offset: 2px; }
${A} body main.ev-page .ev-note-who { margin: -8px 0 16px; padding: 0 14px; font: 400 14px/1.6 "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
${L} body main.ev-page .ev-note-who a { color: #14532d; }
${A} body main.ev-page .ev-back { display: inline-flex; align-items: center; gap: 4px; margin: 0 0 10px; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 500; }
${L} body main.ev-page .ev-back { color: #3d434d; }
${A} body main.ev-page #eventView .ev-head.ev-head { align-items: flex-end; gap: 24px; margin: 0 0 20px; display: flex; flex-wrap: nowrap; justify-content: space-between; }
${A} body main.ev-page #eventView .ev-head-words { flex: 1 1 auto; min-width: 0; }
${A} body main.ev-page #eventView .ev-head-acts { flex: none; display: flex; gap: 8px; align-items: center; margin-left: auto; }
${A} body main.ev-page #eventView .ev-head-words h2 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; }
${A} body main.ev-page #eventView .ev-tags { margin-top: 6px; gap: 6px; }
/* The live check of 6 Dec 2026, to the boards. E1: the intake picker is one bordered box, "Intake" grey inside it with the intake and a
   line chevron; the search and "Newest first" stay in the chip row. E3: the Event | Campaign switch at the top, a red star on what is
   required, the currency as a select, line chevrons, the fields' grey borders and their 13px labels. */
${A} body main.ev-page .ev-intake { display: inline-flex; align-items: center; gap: 8px; height: 40px; box-sizing: border-box; padding: 0 0 0 14px; border-radius: 10px; font-size: 14px; font-weight: 400; }
${L} body main.ev-page .ev-intake { border: 1px solid #e7e9ee; background-color: #fff; color: #69707c; }
${L} body main.ev-page .ev-intake:focus-within { border-color: #166534; box-shadow: 0 0 0 3px #e6f2ea; }
${A} body main.ev-page .ev-intake > span { font-size: 14px; font-weight: 400; }
${A} body main.ev-page .ev-intake #intake { height: 38px; min-height: 38px; max-width: 220px; padding: 0 36px 0 0; border: 0; border-radius: 10px; box-shadow: none; font-size: 14px; font-weight: 500; }
${L} body main.ev-page .ev-intake #intake, ${L} body main.ev-page .ev-intake #intake:is(:focus, :focus-visible) { border: 0; background-color: transparent; color: #16181d; box-shadow: none; }
${A} body :is(main.ev-page #intake, dialog.p-dialog:has(.ev-win) select) { -webkit-appearance: none; appearance: none; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2369707c' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; padding-right: 36px; }
${A} body :is(main.ev-page #intake, dialog.p-dialog:has(.ev-win) select)::picker-icon { display: none; content: none; }
${A} body main.ev-page .ev-bar-end { display: flex; align-items: center; gap: 12px; }
${A} body main.ev-page #count { margin: 0; font-size: 13px; line-height: 18px; white-space: nowrap; }
${L} body main.ev-page #count { color: #69707c; }
${A} body dialog.p-dialog:has(.ev-win) .ev-kind { grid-column: 1 / -1; display: flex; gap: 2px; padding: 4px; border-radius: 12px; }
${L} body dialog.p-dialog:has(.ev-win) .ev-kind { background: #f0f2f5; }
${A} body dialog.p-dialog:has(.ev-win) .ev-kind > button { flex: 1; height: 34px; min-height: 34px; padding: 0 12px; border: 0; border-radius: 9px; box-shadow: none; font-size: 14px; font-weight: 500; cursor: pointer; }
${L} body dialog.p-dialog:has(.ev-win) .ev-kind > button { background: transparent; color: #3d434d; }
${L} body dialog.p-dialog:has(.ev-win) .ev-kind > button[aria-checked="true"] { background: #fff; color: #16181d; font-weight: 600; box-shadow: 0 1px 2px rgba(16, 24, 40, .14); }
${L} body dialog.p-dialog:has(.ev-win) .ev-kind > button:focus-visible { outline: 2px solid #166534; outline-offset: 1px; }
${A} body dialog.p-dialog:has(.ev-win) :is(.p-label, .ev-choice-label) { font-size: 13px; font-weight: 500; line-height: 18px; }
${A} body dialog.p-dialog:has(.ev-win) .p-req { font-size: 13px; line-height: 18px; }
${L} body dialog.p-dialog:has(.ev-win) :is(.p-label, .ev-choice-label) { color: #3d434d; }
${L} body dialog.p-dialog:has(.ev-win) .p-req { color: #9f1d14; }
${L} body dialog.p-dialog:has(.ev-win) :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea):not(:focus) { border-color: #d0d5dd; }
${A} body dialog.p-dialog:has(.ev-win) .ev-money-row { display: grid; grid-template-columns: minmax(0, 1fr) 96px; gap: 8px; }
${A} body dialog.p-dialog:has(.ev-win) select.ev-cur { width: 100%; height: 40px; min-height: 40px; padding-left: 12px; border-radius: 10px; }
/* The windows: white, 12px corners, the canvas's words. */
${L} body dialog.p-dialog:has(.ev-win) { background: #fff; color: #16181d; border-radius: 12px; }
${A} body dialog.p-dialog:has(.ev-win) .p-dialog-head h2, ${A} body dialog.p-dialog:has(.ev-win) > header h2 { font-size: 18px; font-weight: 600; }
${L} body dialog.p-dialog:has(.ev-win) :is(.p-dialog-foot, .ev-rv-foot) { background: #fff; border-color: #e7e9ee; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-sub, .p-muted, label > span) { color: #69707c; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-table th { background: #fafbfc; color: #69707c; border-color: #e7e9ee; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-table td { border-color: #f0f2f5; color: #16181d; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-again { color: #166534; }
${A} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill) { border-radius: 12px; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill).good { background: #e6f2ea; color: #166534; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill).info { background: #e8eefc; color: #1d4ed8; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill).warn { background: #fff4e0; color: #8a4b00; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill).bad { background: #fdecea; color: #9f1d14; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-count, .ev-rv-pill).quiet { background: #eef0f3; color: #3d434d; }
${L} body dialog.p-dialog:has(.ev-win) :is(.ev-rv-table, .ev-review) { box-shadow: 0 0 0 1px #e7e9ee; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-intake { border-color: #e7e9ee; color: #3d434d; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-table td .why { color: #3d434d; }
${L} body dialog.p-dialog:has(.ev-win) .ev-missing-name { background: #f0f2f5; color: #16181d; }
${L} body dialog.p-dialog:has(.ev-win) .ev-missing-name:hover { background: #e6f2ea; color: #14532d; }
/* QA 6 Dec (boards E3, E4): the windows' head, close button and foot as drawn. The head 20px 24px over a hairline; the close a plain
   36px square with 9px corners (it was a grey Chrome circle); the foot a full-width grey strip over a hairline; 16px corners. */
${A} body dialog.p-dialog:has(.ev-win) { border-radius: 16px; box-shadow: 0 24px 48px rgba(16, 24, 40, .24); }
${A} body dialog.p-dialog:has(.ev-win) > .p-dialog-head { padding: 20px 24px; border-bottom: 1px solid #e7e9ee; }
${A} body dialog.p-dialog:has(.ev-win) > .p-dialog-head .p-x { width: 36px; height: 36px; min-width: 36px; padding: 0; border: 0; border-radius: 9px; background: transparent; color: #3d434d; box-shadow: none; display: grid; place-items: center; }
${A} body dialog.p-dialog:has(.ev-win) > .p-dialog-head .p-x:hover { background: #f4f5f7; color: #16181d; }
/* Boards E3 and E4: the × on no grey (the windows' common grey square, HAND_WINDOWS, is light-only and outranked the line above). */
${L} body:not(#pt0) dialog.p-dialog:has(.ev-win) > .p-dialog-head .p-x { background: transparent; }
${L} body:not(#pt0) dialog.p-dialog:has(.ev-win) > .p-dialog-head .p-x:hover { background: #f4f5f7; }
${A} body dialog.p-dialog:has(.ev-win) > .p-dialog-body.ev-win { padding: 20px 24px 24px; }
${A} body dialog.p-dialog:has(.ev-win) :is(.p-dialog-foot, .ev-rv-foot) { margin: 8px -24px -24px; padding: 16px 24px; border-top: 1px solid #e7e9ee; border-radius: 0 0 16px 16px; }
${L} body dialog.p-dialog:has(.ev-win) :is(.p-dialog-foot, .ev-rv-foot) { background: #fafbfc; }
${L} body dialog.p-dialog:has(.ev-win) .ev-rv-again { color: #3d434d; text-decoration: underline; text-underline-offset: 2px; }
/* New event or campaign (E3): 600px wide, fields 16px apart, labels dark grey, fields 40px with the board's #d0d5dd line. */
${A} body dialog.p-dialog:has(.ev-win .p-form-2) { width: 600px; max-width: calc(100vw - 48px); }
${A} body dialog.p-dialog:has(.ev-win) .p-form-2 { gap: 16px 12px; }
${L} body dialog.p-dialog:has(.ev-win) .p-form-2 :is(.p-label, .ev-choice-label) { color: #3d434d; }
${A} body dialog.p-dialog:has(.ev-win) .p-form-2 :is(input:not([type=checkbox]):not([type=radio]):not([type=file]), select) { height: 40px; min-height: 40px; }
${L} body dialog.p-dialog:has(.ev-win) .p-form-2 :is(input:not([type=checkbox]):not([type=radio]):not([type=file]):not(:focus), select:not(:focus), textarea:not(:focus)) { border-color: #d0d5dd; }
/* The measured QA of 7 Dec 2026 against boards E1 to E3. Outline buttons are the 1px #e7e9ee border only: the Chrome look's grey inset
   ring on every plain .btn (Edit, Note, Cancel) outranked the page's own (one more id here). */
${L} body:not(#pt0) :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn:not(.btn-primary) { box-shadow: none; }
${A} body:not(#pt0) :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn:has(> svg) { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
${A} body:not(#pt0) :is(.ev-page, dialog.p-dialog:has(.ev-win)) .btn.btn-sm:has(> svg) { gap: 6px; }
/* E1: the list's words, a name 14px on an 18px line, the line under it 12px regular on a 15px line, cells regular, rows 56px. */
${A} body:not(#pt0) .ev-page .ev-table td { height: 56px; font-weight: 400; box-sizing: border-box; }
${A} body:not(#pt0) .ev-page .ev-name { font-size: 14px; font-weight: 500; line-height: 18px; }
${A} body:not(#pt0) .ev-page .ev-sub { font-size: 12px; font-weight: 400; line-height: 15px; }
/* E1: the list's search 260 x 34 with 9px corners, its words regular; "Intake" 14px. */
${A} body:not(#pt0) main.ev-page .ev-bar .ev-search { width: 260px; height: 34px; min-height: 34px; border-radius: 9px; box-sizing: border-box; font-weight: 400; }
${A} body:not(#pt0) main.ev-page .ev-search { font-weight: 400; }
${A} body:not(#pt0) main.ev-page .ev-intake > span { font-size: 14px; font-weight: 400; }
/* E2, an opened event: the Follow-up table's heading in IBM Plex; Stage as plain words; the last contact 14px regular; the funnel's
   labels regular; "Not yet" in ink like the other names. */
${A} body:not(#pt0) main.ev-page .ev-person.head > div { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 13px; font-weight: 500; letter-spacing: 0; }
${A} body:not(#pt0) main.ev-page .ev-person > div { font-weight: 400; }
${A} body:not(#pt0) main.ev-page .ev-person .who { font-weight: 500; }
${A} body:not(#pt0) main.ev-page .ev-person .p-pill { display: inline; height: auto; min-height: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; font-size: 14px; font-weight: 400; line-height: inherit; }
${A} body:not(#pt0) main.ev-page .ev-person .p-pill::before { content: none; display: none; }
${L} body:not(#pt0) main.ev-page .ev-person .p-pill { color: #16181d; }
${A} body:not(#pt0) main.ev-page .ev-when { font-size: 14px; font-weight: 400; }
${A} body:not(#pt0) main.ev-page .ev-flow2-line > span { font-weight: 400; }
${A} body:not(#pt0) main.ev-page .ev-who-row span { font-size: 14px; font-weight: 400; }
${L} body:not(#pt0) main.ev-page .ev-who-row.is-none span { color: #16181d; }
/* E2: the back link's chevron (drawn by events-page.js) beside its words. */
${A} body:not(#pt0) main.ev-page .ev-back svg { flex: none; }
/* Zoom 125% to 150% (910px): the title keeps at least 420px, the buttons go under it when both do not fit beside each other. */
${A} body:not(#pt0) main.ev-page #eventView .ev-head.ev-head { flex-wrap: wrap; row-gap: 12px; }
${A} body:not(#pt0) main.ev-page #eventView .ev-head-words { flex: 1 1 420px; }
/* E3, New event or campaign: the title in ink, the Note box 64px tall. */
${L} body:not(#pt0) dialog.p-dialog:has(.ev-win) .p-dialog-head h2 { color: #16181d; }
${A} body:not(#pt0) dialog.p-dialog:has(.ev-win .p-form-2) textarea { height: 64px; min-height: 64px; padding: 10px 12px; resize: none; box-sizing: border-box; }
/* Measured QA of 7 Dec 2026 against boards E1 to E4: every line at the font's normal height as drawn (the page and its windows read
   1.5 from the portal's base, so chips were 26px for 24, and every card and row taller than the boards); the titles keep 1.2. */
${A} body .ev-page :is(p, span, b, small, i, a, button, label, div, td, th, li), ${A} body dialog.p-dialog:has(.ev-win) :is(p, span, b, small, a, button, label, div, td, th, li) { line-height: normal; }
${A} body .ev-page .p-head h1 { line-height: 1.2; }
/* An opened event as board E2: the chips 24px; a figure's number 6px under its label; each box's heading a 52px bar; the follow-up
   tiles 10px 12px with the number at 24px (20px, 1.2) and 12px words; the list's heading row 40px; a name 14px. */
${A} body .ev-page .ev-tag { height: 24px; min-height: 24px; }
${A} body .ev-page .ev-band-cell > b { margin-top: 6px; }
${A} body .ev-page .ev-box > h3.ev-box-title { display: flex; align-items: center; min-height: 53px; box-sizing: border-box; padding: 0 12px 0 16px; }
${A} body .ev-page .ev-box-head { display: flex; align-items: center; min-height: 53px; box-sizing: border-box; padding: 0 12px 0 16px; }
${A} body .ev-page .ev-box-head > h3.ev-box-title { padding: 0; min-height: 0; }
${A} body .ev-page .ev-tile { padding: 10px 12px; gap: 0; }
${A} body .ev-page .ev-tile > b { font-size: 20px; line-height: 1.2; }
${A} body .ev-page .ev-tile > span { font-size: 12px; }
${A} body .ev-page .ev-person.head { min-height: 40px; box-sizing: border-box; padding-top: 0; padding-bottom: 0; align-items: center; }
${A} body .ev-page .ev-person .who { font-size: 14px; }
/* The window titles at the font's normal height (18px words on a 23px line, boards E3 and E4). */
${A} body dialog.p-dialog:has(.ev-win) .p-dialog-head h2 { line-height: normal; }
/* The upload review as board E4 (no Line column, answer 52): the file line under the title in the window's head, then the counts, the
   intake and the list in bands divided by hairlines, the list edge to edge with one line a row (a cut cell shows all on hover), the
   result as a pill with its dot, and Choose another file, Cancel and the main button under a hairline. Same lines, counts, intake
   and buttons; nothing is saved until the main button is pressed. */
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .p-dialog-head { padding: 20px 24px 0; border-bottom: 0; align-items: flex-start; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .p-dialog-head .p-x { margin: -6px -6px -13px 0; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .p-dialog-body.ev-rv { display: flex; flex-direction: column; gap: 0; padding: 0; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-sub { margin: 0; padding: 4px 24px 20px; border-bottom: 1px solid #e7e9ee; font-size: 13px; font-weight: 400; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-counts { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; padding: 14px 24px; border-bottom: 1px solid #e7e9ee; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-count { display: inline-flex; align-items: center; gap: 3px; height: 28px; padding: 0 10px; border-radius: 14px; font-size: 13px; font-weight: 500; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-count > b { font-weight: 600; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-intake { display: flex; align-items: center; gap: 16px; margin: 0; padding: 12px 24px; border: 0; border-bottom: 1px solid #e7e9ee; border-radius: 0; font-size: 13px; font-weight: 400; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-intake label { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 13px; font-weight: 400; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-intake select { height: 36px; min-height: 36px; padding: 0 30px 0 10px; border-radius: 9px; font-size: 14px; font-weight: 500; }
${L} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-intake select { border: 1px solid #d0d5dd; background-color: #fff; color: #16181d; }
${L} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-intake > span { color: #69707c; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-missing { margin: 12px 24px; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table { max-height: 400px; overflow: auto; margin: 0; border: 0; border-radius: 0; box-shadow: none; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table table { width: 100%; border-collapse: collapse; table-layout: fixed; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th { box-sizing: border-box; height: 40px; padding: 0 12px; text-align: left; font-size: 13px; font-weight: 500; white-space: nowrap; border-bottom: 1px solid #e7e9ee; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th:nth-child(1) { width: 18%; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th:nth-child(2) { width: 13%; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th:nth-child(3) { width: 21%; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th:nth-child(4) { width: 10%; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table th:nth-child(5) { width: 14%; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table td { box-sizing: border-box; height: 48px; padding: 0 12px; font-size: 14px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; vertical-align: middle; border-bottom: 1px solid #f0f2f5; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table td > :is(b, .why) { font-weight: 400; white-space: nowrap; }
${L} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-table td .why { color: #16181d; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-pill { display: inline-flex; align-items: center; gap: 6px; height: 24px; padding: 0 10px; border-radius: 12px; font-size: 13px; font-weight: 500; white-space: nowrap; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-pill::before { content: ""; flex: none; width: 6px; height: 6px; border-radius: 3px; background: currentColor; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-foot { display: flex; align-items: center; gap: 8px; margin: 0; padding: 16px 24px; border-top: 1px solid #e7e9ee; }
${A} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-again { padding: 0; border: 0; background: none; font-size: 14px; font-weight: 500; text-decoration: underline; text-underline-offset: 3px; }
${L} body dialog.p-dialog:has(.ev-rv.ev-win) .ev-rv-again { color: #16181d; }
/* The removal review (night review C): its foot as E4's, the words left, Cancel and the red button right. */
${A} body dialog.p-dialog .ev-win .ev-rm-foot { display: flex; align-items: center; gap: 8px; }
${A} body dialog.p-dialog .ev-win .ev-rm-foot .ev-rv-gap { flex: 1 1 auto; }
`;

// 🔴 CSS CHANGED (2026-12-06): the Mock Team's Bookings page (Upcoming, Available slots, Setup) in the canvas look | from: the Chrome
// look (Google Sans, blue tabs with a line, blue buttons, grey cards with a shadow, the page in the shared 1200px column) | to: exactly
// the approved boards K1BookingsUpcoming, K2BookingsSlots and K3BookingsSetup of the canvas "Simple card, every stage": IBM Plex Sans on
// a white page the whole width beside the menu, the title 26px with its grey line, the three parts as a grey segmented switch at the
// right, white cards with a hairline and 12px corners, one green (#166534), tonal green Join in Teams, red Cancel, line icons | why: the
// owner approved the boards (6 Dec 2026, "not even a corner, not even a letter"). Same contents, buttons and rights; only the look.
const HAND_BOOKINGS = `
${A} body main#page.bkg-page, ${A} body main#page.bkg-page :is(h1, h2, h3, p, span, b, small, a, button, input, select, label, div, td, th),
${A} body dialog.p-dialog:has(.mt-ask), ${A} body dialog.p-dialog:has(.mt-ask) :is(h2, h3, p, span, b, small, a, button, input, select, textarea, label, div),
${A} body .mt-copy-menu, ${A} body .mt-copy-menu :is(small, label, button, input) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L}:has(body main#page.bkg-page), ${L} body:has(main#page.bkg-page) { background-color: #fff; }
${L} body main#page.bkg-page { color: #16181d; background: transparent; }
/* The frame: the whole width beside the menu, 28px above, 40px at each side (as Events, boards E1 and E2). */
${A} body:not(.p-student) main#page.p-page.bkg-page { max-width: none; width: auto; margin: 0; padding: 28px 40px 28px; box-sizing: border-box; }
${A} body main#page.bkg-page .p-head { display: flex; flex-wrap: nowrap; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0 0 20px; padding: 0; border: 0; }
${A} body main#page.bkg-page .p-head > div:first-child { min-width: 0; }
${A} body main#page.bkg-page .p-head > div::before, ${A} body main#page.bkg-page .p-head > div::after { content: none; display: none; }
${A} body main#page.bkg-page .p-head h1 { margin: 0; font-size: 26px; font-weight: 600; line-height: 1.2; letter-spacing: -.01em; }
${L} body main#page.bkg-page .p-head h1 { color: #16181d; }
${A} body main#page.bkg-page .p-head > div > h1 ~ p.bkg-sub { display: block; margin: 6px 0 0; font-size: 14px; font-weight: 400; line-height: 1.4; }
${L} body main#page.bkg-page .p-head p.bkg-sub { color: #69707c; }
/* The three parts: a grey switch, the open part white with a soft shadow. */
${A} body main#page.bkg-page #tabs.p-tabs { display: inline-flex; flex: none; align-items: center; gap: 2px; width: auto; height: auto; min-height: 0; margin: 0; padding: 4px; border: 0; border-radius: 12px; box-shadow: none; overflow: visible; }
${L} body main#page.bkg-page #tabs.p-tabs { background: #f0f2f5; }
${A} body main#page.bkg-page #tabs .seg-thumb { display: none; }
${A} body main#page.bkg-page #tabs > button { display: inline-flex; align-items: center; gap: 8px; height: 34px; min-height: 34px; min-width: 0; margin: 0; padding: 0 14px; border: 0; border-radius: 9px; font-size: 14px; font-weight: 500; line-height: 1; box-shadow: none; white-space: nowrap; }
${A} body main#page.bkg-page #tabs > button::before, ${A} body main#page.bkg-page #tabs > button::after { content: none; display: none; }
${L} body main#page.bkg-page #tabs > button { background: transparent; color: #3d434d; }
${L} body main#page.bkg-page #tabs > button:hover { background: rgba(255,255,255,.6); color: #16181d; }
${A} body main#page.bkg-page #tabs > button[aria-selected="true"] { font-weight: 600; box-shadow: 0 1px 2px rgba(16,24,40,.14); }
${L} body main#page.bkg-page #tabs > button[aria-selected="true"] { background: #fff; color: #16181d; }
${L} body main#page.bkg-page #tabs > button:focus-visible { outline: 2px solid #166534; outline-offset: 1px; }
/* The view: its parts 16px apart. */
${A} body main#page.bkg-page #view { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 0; }
${A} body main#page.bkg-page :is(.mt-upcoming, .mt-slots) { display: flex; flex-direction: column; gap: 16px; margin: 0; }
${A} body main#page.bkg-page :is(.mt-upcoming, .mt-slots, #view) > * { margin: 0; order: 0; }
${A} body main#page.bkg-page .p-card { margin: 0; padding: 0; border-radius: 12px; box-shadow: none; overflow: hidden; }
${L} body main#page.bkg-page .p-card { background: #fff; border: 1px solid #e7e9ee; }
${A} body main#page.bkg-page .p-card::before, ${A} body main#page.bkg-page .p-card::after { content: none; display: none; }
${A} body main#page.bkg-page .mt-grid { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 16px; align-items: start; margin: 0; }
/* App and Mock QA of 7 Dec: on a narrow window (zoom 125% to 150%) the side lists go under the table, so the table is whole. */
@media (max-width: 1240px) {
${A} body main#page.bkg-page .mt-grid { grid-template-columns: minmax(0, 1fr); }
}
${A} body main#page.bkg-page .mt-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
${A} body main#page.bkg-page .mt-side > .p-card { margin: 0; }
${A} body main#page.bkg-page .bkg-ic { display: inline-grid; place-items: center; flex: none; line-height: 0; }
${A} body main#page.bkg-page .bkg-ic svg { display: block; flex: none; }
/* Buttons: 40px, 10px corners, the main one green; grey while nothing is to be saved. */
${A} body main#page.bkg-page .btn, ${A} body dialog.p-dialog:has(.mt-ask) .btn, ${A} body .mt-copy-menu .btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 500; line-height: 1; white-space: nowrap; box-shadow: none; text-decoration: none; }
${L} body main#page.bkg-page .btn:not(.btn-primary), ${L} body dialog.p-dialog:has(.mt-ask) .btn:not(.btn-primary) { background: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${L} body main#page.bkg-page .btn.btn-primary, ${L} body dialog.p-dialog:has(.mt-ask) .btn.btn-primary, ${L} body .mt-copy-menu .btn.btn-primary { background: #166534; color: #fff; border: 0; }
${L} body main#page.bkg-page .btn.btn-primary:hover:not(:disabled), ${L} body dialog.p-dialog:has(.mt-ask) .btn.btn-primary:hover:not(:disabled), ${L} body .mt-copy-menu .btn.btn-primary:hover { background: #14532d; color: #fff; }
${L} body main#page.bkg-page .btn.btn-primary:disabled, ${L} body dialog.p-dialog:has(.mt-ask) .btn.btn-primary:disabled { background: #eef0f3; color: #9aa1ab; border: 0; opacity: 1; }
${L} body main#page.bkg-page .btn.mt-tonal { background: #e6f2ea; color: #14532d; border: 0; box-shadow: none; }
${L} body main#page.bkg-page .btn.mt-tonal:hover { background: #d7eadd; color: #14532d; }
${L} body main#page.bkg-page .btn:focus-visible, ${L} body dialog.p-dialog:has(.mt-ask) .btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* Fields: white, a hairline, 10px corners, a green ring when chosen. */
${A} body main#page.bkg-page :is(input.p-input, select.p-input) { height: 40px; min-height: 40px; padding: 0 12px; border-radius: 10px; box-shadow: none; font-size: 14px; font-weight: 400; line-height: normal; }
${L} body main#page.bkg-page :is(input.p-input, select.p-input) { background-color: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${L} body main#page.bkg-page input.p-input::placeholder { color: #69707c; opacity: 1; }
${L} body main#page.bkg-page :is(input.p-input, select.p-input):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: inset 0 0 0 1px #166534, 0 0 0 3px #e6f2ea; }
${A} body main#page.bkg-page select.p-input { appearance: none; -webkit-appearance: none; padding-right: 36px; background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' viewBox='0 0 24 24' fill='none' stroke='%2369707c' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E"); background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; }
${A} body main#page.bkg-page .p-msg:empty { display: none; }
${A} body main#page.bkg-page .p-link { font-size: 13px; font-weight: 500; }
${A} body main#page.bkg-page :is(.mt-count, .mt-pill) { display: inline-flex; align-items: center; min-width: 0; border: 0; box-shadow: none; font-size: 12px; font-weight: 500; line-height: 20px; white-space: nowrap; }
${A} body main#page.bkg-page .mt-count { height: auto; padding: 0 8px; border-radius: 9px; }
${A} body main#page.bkg-page .mt-pill { height: 22px; padding: 0 9px; border-radius: 11px; }
${L} body main#page.bkg-page :is(.mt-count, .mt-pill) { background: #eef0f3; color: #3d434d; }
/* K1: the booking link bar. */
${A} body main#page.bkg-page .mt-linkbar { display: flex; flex-wrap: nowrap; align-items: center; gap: 12px; padding: 12px 16px; }
${A} body main#page.bkg-page .mt-linkbar-ic { display: grid; place-items: center; flex: none; width: 36px; height: 36px; border-radius: 10px; }
${L} body main#page.bkg-page .mt-linkbar-ic { background: #e6f2ea; color: #14532d; }
${A} body main#page.bkg-page .mt-linkbar-title { flex: none; font-size: 14px; font-weight: 600; white-space: nowrap; }
${L} body main#page.bkg-page .mt-linkbar-title { color: #16181d; }
${A} body main#page.bkg-page input.mt-linkbox { flex: 1 1 auto; width: auto; min-width: 0; }
/* Zoomed in, the link is cut with "…" rather than mid-word (live polish, 7 Dec 2026). */
${A} body main#page.bkg-page input.mt-linkbox { text-overflow: ellipsis; }
${L} body main#page.bkg-page input.mt-linkbox { background: #f7f8fa; color: #16181d; }
${A} body main#page.bkg-page .mt-linkbar .btn { flex: none; }
${A} body main#page.bkg-page .mt-linkbar-note { flex: none; font-size: 12px; font-weight: 400; white-space: nowrap; }
${A} body main#page.bkg-page .mt-linkbar-missing { flex: 1 1 auto; min-width: 0; font-size: 14px; }
${L} body main#page.bkg-page .mt-linkbar-note { color: #69707c; }
${L} body main#page.bkg-page .mt-linkbar-missing { color: #854d0e; }
/* K1: the note about the mailbox, amber, with the envelope. */
${A} body main#page.bkg-page p.mt-note { display: flex; align-items: center; gap: 10px; margin: 0; padding: 10px 14px; border: 0; border-radius: 10px; box-shadow: none; font-size: 13px; font-weight: 400; line-height: 1.45; }
${L} body main#page.bkg-page p.mt-note { background: #fdf6e7; color: #854d0e; }
/* The banner after a mock has ended (not on a board): the same white card, an amber dot. */
${A} body main#page.bkg-page .mt-banner { display: flex; align-items: center; gap: 12px; margin: 0; padding: 12px 16px; border-radius: 12px; box-shadow: none; }
${L} body main#page.bkg-page .mt-banner { background: #fff; border: 1px solid #e7e9ee; }
${A} body main#page.bkg-page .mt-banner-words { font-size: 14px; font-weight: 600; }
${L} body main#page.bkg-page .mt-banner-dot { background: #d97706; }
/* K1: Upcoming mocks. */
${A} body main#page.bkg-page .mt-card-head { display: flex; align-items: center; gap: 10px; min-height: 56px; padding: 0 20px; box-sizing: border-box; }
${L} body main#page.bkg-page .mt-card-head { border-bottom: 1px solid #e7e9ee; }
${A} body main#page.bkg-page .p-card :is(h2, .mt-card-head h2) { margin: 0; font-size: 16px; font-weight: 600; line-height: 1.3; letter-spacing: 0; }
${L} body main#page.bkg-page .p-card h2 { color: #16181d; }
${A} body main#page.bkg-page .mt-upcoming-card > .mt-empty { margin: 0; padding: 16px 20px; }
${A} body main#page.bkg-page .mt-table-wrap { margin: 0; padding: 0 8px 8px; overflow-x: auto; }
${A} body main#page.bkg-page table.mt-table { width: 100%; border-collapse: collapse; font-size: 14px; }
${A} body main#page.bkg-page .mt-table thead { position: static; display: table-header-group; width: auto; height: auto; overflow: visible; clip: auto; clip-path: none; margin: 0; }
${A} body main#page.bkg-page .mt-table thead th { padding: 10px 12px; text-align: left; font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; white-space: nowrap; background: transparent; }
${L} body main#page.bkg-page .mt-table thead th { color: #69707c; border: 0; border-bottom: 1px solid #e7e9ee; }
/* Board K1: the Upcoming mocks columns as drawn (Time, Student, Mock, the actions). */
${A} body main#page.bkg-page .mt-table thead th:nth-child(1) { width: 12%; }
${A} body main#page.bkg-page .mt-table thead th:nth-child(3) { width: 14.5%; }
${A} body main#page.bkg-page .mt-table thead th:nth-child(4) { width: 27%; }
${A} body main#page.bkg-page .mt-table tr.mt-day th { padding: 14px 12px 6px; text-align: left; font-size: 12px; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; background: transparent; }
${L} body main#page.bkg-page .mt-table tr.mt-day th { color: #69707c; border: 0; }
${A} body main#page.bkg-page .mt-table td { padding: 10px 12px; vertical-align: middle; background: transparent; }
${L} body main#page.bkg-page .mt-table td { border: 0; border-bottom: 1px solid #eef0f3; }
${L} body main#page.bkg-page .mt-table tbody tr:hover td { background: transparent; }
${A} body main#page.bkg-page .mt-table .mt-time { font-size: 14px; font-weight: 600; white-space: nowrap; }
${L} body main#page.bkg-page .mt-table .mt-time { color: #16181d; }
${A} body main#page.bkg-page .mt-who > span.mt-av { float: left; display: grid; place-items: center; width: 32px; height: 32px; margin: 2px 10px 0 0; border-radius: 50%; font-size: 12px; font-weight: 600; line-height: 1; }
${L} body main#page.bkg-page :is(.mt-who, .mt-person) span.mt-av { background: #e6f2ea; color: #14532d; }
${A} body main#page.bkg-page .mt-who-words { display: flex; flex-direction: column; gap: 1px; overflow: hidden; min-width: 0; }
${A} body main#page.bkg-page .mt-who-words > a, ${A} body main#page.bkg-page .mt-who-words > span:not(.mt-stage) { display: block; font-size: 14px; font-weight: 600; line-height: 1.3; text-decoration: none; }
${L} body main#page.bkg-page .mt-who-words > a, ${L} body main#page.bkg-page .mt-who-words > span:not(.mt-stage) { color: #16181d; }
${L} body main#page.bkg-page .mt-who-words > a:hover { color: #166534; text-decoration: underline; }
${A} body main#page.bkg-page .mt-who-words > small { display: block; font-size: 12px; font-weight: 400; line-height: 1.3; }
${L} body main#page.bkg-page .mt-who-words > small.mt-sub { color: #69707c; }
${L} body main#page.bkg-page .mt-who-words > small.mt-unmatched { color: #854d0e; }
${A} body main#page.bkg-page .mt-stage { align-self: flex-start; margin-top: 3px; padding: 0 8px; border-radius: 10px; font-size: 12px; font-weight: 500; line-height: 18px; }
${L} body main#page.bkg-page .mt-stage { background: #fdf6e7; color: #854d0e; }
${A} body main#page.bkg-page .mt-table td.mt-actions { text-align: right; white-space: nowrap; }
${A} body main#page.bkg-page .mt-table a.btn.mt-join { box-shadow: none; display: inline-flex; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; font-size: 13px; font-weight: 500; vertical-align: middle; }
${L} body main#page.bkg-page .mt-table a.btn.mt-join:not(.btn-primary) { background: #e6f2ea; color: #14532d; border: 0; }
${L} body main#page.bkg-page .mt-table a.btn.mt-join:not(.btn-primary):hover { background: #d7eadd; color: #14532d; }
${L} body main#page.bkg-page .mt-table a.btn.mt-join.btn-primary { background: #166534; color: #fff; border: 0; }
${A} body main#page.bkg-page .mt-table button.mt-cancel { height: 32px; min-height: 32px; margin: 0 0 0 4px; padding: 0 10px; border: 0; border-radius: 8px; background: transparent; font-size: 13px; font-weight: 500; text-decoration: none; vertical-align: middle; }
${L} body main#page.bkg-page .mt-table button.mt-cancel { color: #b42318; background: transparent; }
${L} body main#page.bkg-page .mt-table button.mt-cancel:hover { background: #fdecea; color: #b42318; }
${A} body main#page.bkg-page .mt-muted { font-size: 13px; font-weight: 400; }
${L} body main#page.bkg-page .mt-muted { color: #69707c; }
/* K1: the cards at the right. */
${A} body main#page.bkg-page .p-card.mt-list { display: flex; flex-direction: column; gap: 6px; padding: 16px 18px; }
${A} body main#page.bkg-page .mt-list .mt-list-head { display: flex; align-items: center; justify-content: flex-start; flex-wrap: nowrap; gap: 8px; margin: 0; }
${A} body main#page.bkg-page .mt-side .p-card h2 { font-size: 15px; }
${A} body main#page.bkg-page .p-card :is(p.mt-hint, .mt-hint) { margin: 0; font-size: 13px; font-weight: 400; line-height: 1.35; }
${L} body main#page.bkg-page .p-card .mt-hint { color: #69707c; }
${A} body main#page.bkg-page .p-card p.mt-empty { margin: 0; font-size: 13px; font-weight: 500; }
${L} body main#page.bkg-page .p-card p.mt-empty { color: #3d434d; }
${A} body main#page.bkg-page .mt-person { display: flex; flex-direction: row; align-items: center; gap: 10px; margin: 0; padding: 8px 0; }
${L} body main#page.bkg-page .mt-person { border: 0; border-top: 1px solid #eef0f3; }
${A} body main#page.bkg-page .mt-list > .mt-person:not([hidden]) ~ .mt-person { margin-top: -6px; }
${A} body main#page.bkg-page .mt-list > .mt-hint + .mt-person, ${A} body main#page.bkg-page .mt-list > .mt-person:first-of-type { margin-top: 4px; }
${A} body main#page.bkg-page .mt-person[hidden] { display: none; }
${A} body main#page.bkg-page .mt-person span.mt-av { float: none; display: grid; place-items: center; flex: none; width: 28px; height: 28px; margin: 0; border-radius: 50%; font-size: 12px; font-weight: 600; line-height: 1; }
${A} body main#page.bkg-page .mt-person-words { display: flex; flex-direction: column; flex: 1 1 auto; min-width: 0; }
${A} body main#page.bkg-page .mt-person-words > a { font-size: 13px; font-weight: 500; line-height: 1.35; text-decoration: none; }
${L} body main#page.bkg-page .mt-person-words > a { color: #16181d; }
${L} body main#page.bkg-page .mt-person-words > a:hover { color: #166534; text-decoration: underline; }
${A} body main#page.bkg-page .mt-person-words > span { overflow: hidden; font-size: 12px; font-weight: 400; line-height: 1.35; white-space: nowrap; text-overflow: ellipsis; }
${L} body main#page.bkg-page .mt-person-words > span { color: #69707c; }
${A} body main#page.bkg-page .mt-person .mt-undo { flex: none; }
${A} body main#page.bkg-page button.mt-more { align-self: flex-start; height: auto; min-height: 0; margin: 0; padding: 2px 0 0; border: 0; background: transparent; font-size: 13px; font-weight: 500; text-decoration: none; }
${L} body main#page.bkg-page button.mt-more { color: #166534; background: transparent; }
${L} body main#page.bkg-page button.mt-more:hover { text-decoration: underline; }
/* K2: Weekly slots. */
${A} body main#page.bkg-page .mt-week > .mt-list-head { display: flex; align-items: center; flex-wrap: nowrap; justify-content: flex-start; gap: 12px; min-height: 60px; margin: 0; padding: 0 20px; box-sizing: border-box; }
${A} body main#page.bkg-page .mt-week > .mt-list-head > h2 { flex: 1 1 auto; min-width: 0; }
${A} body main#page.bkg-page label.mt-inline { display: flex; align-items: center; flex-wrap: nowrap; gap: 12px; margin: 0; font-size: 13px; font-weight: 500; white-space: nowrap; }
${L} body main#page.bkg-page label.mt-inline { color: #3d434d; }
${A} body main#page.bkg-page label.mt-inline select.p-input { width: auto; min-width: 0; height: 36px; min-height: 36px; padding: 0 40px 0 12px; font-size: 14px; font-weight: 500; background-position: right 10px center; }
${A} body main#page.bkg-page .mt-week > .mt-list-head .btn { height: 36px; min-height: 36px; }
${A} body main#page.bkg-page .mt-week > p.mt-hint { margin: 0; padding: 0 20px 12px; }
${A} body main#page.bkg-page .mt-days { display: flex; flex-direction: column; margin: 0; }
${A} body main#page.bkg-page .mt-day-row { display: grid; grid-template-columns: 110px minmax(0, 1fr) auto; gap: 16px; align-items: start; margin: 0; padding: 14px 20px; }
${L} body main#page.bkg-page .mt-day-row { border: 0; border-top: 1px solid #eef0f3; }
${A} body main#page.bkg-page .mt-day-name { padding-top: 8px; font-size: 14px; font-weight: 600; line-height: 20px; }
${L} body main#page.bkg-page .mt-day-name { color: #16181d; }
${A} body main#page.bkg-page .mt-day-slots { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; min-height: 36px; }
${A} body main#page.bkg-page .mt-day-slots > .mt-muted { font-size: 13px; }
${A} body main#page.bkg-page .mt-slot { width: auto; display: inline-flex; align-items: center; gap: 6px; height: 38px; padding: 0 4px 0 10px; border-radius: 8px; box-sizing: border-box; }
${L} body main#page.bkg-page .mt-slot { background: #fff; border: 1px solid #e7e9ee; }
${A} body main#page.bkg-page .mt-slot input.p-input[type="time"] { width: auto; min-width: 0; height: 34px; min-height: 34px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; font-size: 13px; font-weight: 500; font-variant-numeric: normal; field-sizing: content; }
${L} body main#page.bkg-page .mt-slot input.p-input[type="time"] { color: #16181d; background: transparent; border: 0; }
${L} body main#page.bkg-page .mt-slot input.p-input[type="time"]:focus { box-shadow: none; background: #e6f2ea; }
${A} body main#page.bkg-page .mt-slot input[type="time"]::-webkit-calendar-picker-indicator { display: none; }
${A} body main#page.bkg-page .mt-slot input[type="time"]::-webkit-datetime-edit { padding: 0; }
${A} body main#page.bkg-page .mt-slot input[type="time"]::-webkit-datetime-edit-fields-wrapper { padding: 0; }
${A} body main#page.bkg-page .mt-to { font-size: 12px; font-weight: 400; }
${L} body main#page.bkg-page .mt-to { color: #69707c; }
${A} body main#page.bkg-page button.mt-x { display: grid; place-items: center; width: 28px; height: 28px; min-height: 28px; margin: 0; padding: 0; border: 0; border-radius: 6px; box-shadow: none; }
${L} body main#page.bkg-page button.mt-x { background: transparent; color: #69707c; }
${L} body main#page.bkg-page button.mt-x:hover { background: #f0f2f5; color: #16181d; }
${A} body main#page.bkg-page .mt-day-tools { display: flex; gap: 6px; padding: 0; }
${A} body main#page.bkg-page button.mt-tool { display: grid; place-items: center; width: 36px; height: 36px; min-height: 36px; margin: 0; padding: 0; border-radius: 10px; box-shadow: none; }
${L} body main#page.bkg-page button.mt-tool { background: #fff; color: #3d434d; border: 1px solid #e7e9ee; }
${L} body main#page.bkg-page button.mt-tool:hover { background: #f4f5f7; color: #16181d; }
${L} body main#page.bkg-page :is(button.mt-tool, button.mt-x):focus-visible { outline: 2px solid #166534; outline-offset: 1px; }
/* K2: Slots for one date, and the booking rules. */
${A} body main#page.bkg-page .mt-slots .mt-side > .p-card.mt-list:first-child { gap: 10px; }
${A} body main#page.bkg-page .mt-slots .mt-side > .p-card.mt-list:last-child { gap: 14px; }
${A} body main#page.bkg-page .mt-slots .mt-side .p-card p.mt-empty { font-weight: 400; }
${A} body main#page.bkg-page .mt-side .mt-days:empty { display: none; }
${A} body main#page.bkg-page .mt-side .mt-day-row { grid-template-columns: minmax(0, 1fr) auto; gap: 8px 12px; padding: 10px 0 0; }
${A} body main#page.bkg-page .mt-side .mt-day-row > .mt-day-name { grid-column: 1; grid-row: 1; }
${A} body main#page.bkg-page .mt-side .mt-day-row > .mt-day-tools { grid-column: 2; grid-row: 1; }
${A} body main#page.bkg-page .mt-side .mt-day-row > .mt-day-slots { grid-column: 1 / -1; grid-row: 2; }
${A} body main#page.bkg-page .mt-add-date { display: flex; flex-wrap: nowrap; gap: 8px; margin: 0; }
${A} body main#page.bkg-page .mt-date { position: relative; display: inline-flex; flex: none; }
${A} body main#page.bkg-page .mt-date > .p-date { display: inline-flex; position: relative; width: 142px; }
${A} body main#page.bkg-page .mt-date input.p-input[type="date"] { width: 142px; min-width: 0; padding: 0 36px 0 12px; cursor: pointer; }
${A} body main#page.bkg-page .mt-date input[type="date"]::-webkit-calendar-picker-indicator { display: none; }
${A} body main#page.bkg-page .mt-date .p-date-text { left: 13px; right: 36px; font-size: 14px; font-weight: 400; }
${L} body main#page.bkg-page .mt-date .p-date.is-empty .p-date-text { color: #69707c; }
${L} body main#page.bkg-page .mt-date .p-date:not(.is-empty) .p-date-text { color: #16181d; }
${A} body main#page.bkg-page .mt-date > .bkg-ic { position: absolute; right: 12px; top: 50%; transform: translateY(-50%); pointer-events: none; }
${L} body main#page.bkg-page .mt-date > .bkg-ic { color: #69707c; }
${A} body main#page.bkg-page label.mt-rule { display: flex; flex-direction: column; gap: 6px; margin: 0; font-size: 13px; font-weight: 500; }
${L} body main#page.bkg-page label.mt-rule > span { color: #3d434d; }
${A} body main#page.bkg-page label.mt-rule > span { font-size: 13px; font-weight: 500; line-height: 1.35; }
${A} body main#page.bkg-page label.mt-rule select.p-input { width: 100%; }
${A} body main#page.bkg-page small.mt-rule-note { display: block; font-size: 12px; font-weight: 400; line-height: 1.35; }
${L} body main#page.bkg-page small.mt-rule-note { color: #69707c; }
/* K3: Setup, four steps in one card 900px wide. */
${A} body main#page.bkg-page .p-card.mt-setup { max-width: 900px; padding: 0; }
${A} body main#page.bkg-page .mt-setup-head { padding: 18px 20px; }
${A} body main#page.bkg-page .mt-setup-head > p.mt-hint { margin: 4px 0 0; }
${A} body main#page.bkg-page .mt-step { display: grid; grid-template-columns: 32px minmax(0, 1fr); gap: 16px; margin: 0; padding: 18px 20px; }
${L} body main#page.bkg-page .mt-step { border: 0; border-top: 1px solid #eef0f3; }
${A} body main#page.bkg-page .mt-step-n { display: grid; place-items: center; width: 28px; height: 28px; border-radius: 14px; box-sizing: border-box; font-size: 13px; font-weight: 600; line-height: 1; }
${L} body main#page.bkg-page .mt-step-n { background: #fff; border: 1.5px solid #c4c9d2; color: #3d434d; }
${L} body main#page.bkg-page .mt-step-n.is-done { background: #166534; border: 0; color: #fff; }
${A} body main#page.bkg-page .mt-step-body { display: flex; flex-direction: column; gap: 10px; min-width: 0; }
${A} body main#page.bkg-page .mt-step-body > h3 { margin: 0; font-size: 15px; font-weight: 600; line-height: 1.3; letter-spacing: 0; text-transform: none; }
${L} body main#page.bkg-page .mt-step-body > h3 { color: #16181d; }
${A} body main#page.bkg-page .mt-step-body > h3 + p.mt-hint { margin-top: -6px; }
${A} body main#page.bkg-page .mt-field { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
${A} body main#page.bkg-page .mt-field > label.mt-label { display: block; margin: 0; font-size: 13px; font-weight: 500; line-height: 1.35; }
${L} body main#page.bkg-page .mt-field > label.mt-label { color: #3d434d; }
${A} body main#page.bkg-page .mt-field > input.p-input { width: 100%; margin: 0; box-sizing: border-box; }
${A} body main#page.bkg-page .mt-field > p.mt-teams-note { margin: 0; font-size: 12px; }
${A} body main#page.bkg-page .mt-three { display: flex; flex-direction: column; gap: 10px; }
${A} body main#page.bkg-page .mt-two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 12px; }
${A} body main#page.bkg-page .mt-prefix { display: flex; align-items: center; height: 40px; padding: 0 12px; border-radius: 10px; box-sizing: border-box; overflow: hidden; }
${L} body main#page.bkg-page .mt-prefix { background: #f7f8fa; border: 1px solid #e7e9ee; box-shadow: none; }
${L} body main#page.bkg-page .mt-prefix:focus-within { border-color: #166534; box-shadow: inset 0 0 0 1px #166534, 0 0 0 3px #e6f2ea; }
${A} body main#page.bkg-page .mt-prefix > span { flex: none; font-size: 14px; font-weight: 400; white-space: nowrap; }
${L} body main#page.bkg-page .mt-prefix > span { color: #16181d; }
${A} body main#page.bkg-page .mt-prefix > input.p-input { flex: 1 1 auto; width: auto; min-width: 0; height: 38px; min-height: 38px; padding: 0; border: 0; border-radius: 0; background: transparent; box-shadow: none; }
${L} body main#page.bkg-page .mt-prefix > input.p-input { background: transparent; border: 0; box-shadow: none; }
${A} body main#page.bkg-page .mt-step-body .p-link { display: inline; height: auto; min-height: 0; padding: 0; border: 0; background: none; font-size: 13px; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
${L} body main#page.bkg-page .mt-step-body .p-link { color: #166534; }
${A} body main#page.bkg-page .mt-setup > .p-msg { margin: 0; padding: 0 20px 12px; }
${A} body main#page.bkg-page .p-bar.mt-setup-bar { display: flex; justify-content: flex-end; gap: 8px; margin: 0; padding: 14px 20px 18px; }
${L} body main#page.bkg-page .p-bar.mt-setup-bar { border: 0; border-top: 1px solid #eef0f3; background: transparent; }
${A} body main#page.bkg-page .p-bar.mt-setup-bar .btn { padding: 0 18px; }
/* The window after a mock, and the copy menu: the same green, the same fields. */
${A} body dialog.p-dialog:has(.mt-ask) { border-radius: 14px; }
${L} body dialog.p-dialog:has(.mt-ask) .mt-seg button[aria-checked="true"] { background: #e6f2ea; color: #14532d; border-color: #166534; }
${L} body dialog.p-dialog:has(.mt-ask) :is(textarea, select).p-input:is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: inset 0 0 0 1px #166534, 0 0 0 3px #e6f2ea; }
/* 🔴 CSS CHANGED (2026-12-07, the Mock Team's deep check): the inside of "Mock N with ... has ended" (Bookings' Answer, and Today's
   Missing details) | from: Chrome's words (#1f1f1f 15px labels, #444746 grey), Chrome's joined pill switch outlined #747775, a grey
   #f8fafd note and foot | to: the card's window (board H3): 13px labels in #3d434d, the day in grey, the answers as separate outlined
   36px choices with 8px corners (pale green when chosen, as Mark as done?), the note grey on #f4f5f7, the foot white with a hairline
   over the buttons | why: the owner, 7 Dec 2026: "so many pop-ups still in the old Chrome look". One id more than the shared window
   (CARD_WINDOWS), so these win where both speak. */
${A} body:not(#mw0) dialog.p-dialog > .p-dialog-body.mt-ask { gap: 16px; min-width: min(520px, 80vw); padding: 18px 20px 0; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask :is(.mt-ask-row, .mt-ask-more) { gap: 6px; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-ask-more { gap: 16px; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-ask-more > label.mt-ask-label { margin-bottom: -10px; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-ask-label { margin: 0; font-size: 13px; line-height: 18px; font-weight: 500; letter-spacing: 0; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-ask-label { color: #3d434d; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask :is(p.mt-ask-when, p.mt-hint) { margin: 0; font-size: 13px; line-height: 18px; font-weight: 400; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask :is(p.mt-ask-when, p.mt-hint) { color: #69707c; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg { display: flex; flex-wrap: wrap; gap: 8px; width: auto; padding: 0; border: 0; border-radius: 0; box-shadow: none; overflow: visible; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg { background: transparent; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button { flex: none; height: 36px; min-height: 36px; margin: 0; padding: 0 14px; border: 1px solid #e7e9ee; border-radius: 8px; box-shadow: none; font-size: 13px; font-weight: 500; line-height: 1; letter-spacing: 0; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button::before, ${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button::after { content: none; display: none; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button { background: #fff; color: #16181d; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button:hover { background: #f4f5f7; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button[aria-checked="true"], ${L} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button[aria-checked="true"]:hover { border-color: #166534; background: #e6f2ea; color: #14532d; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .mt-seg > button:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask p.mt-ask-note { margin: 0; padding: 10px 12px; border: 0; border-radius: 10px; font-size: 13px; line-height: 1.5; font-weight: 400; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask p.mt-ask-note { background: #f4f5f7; color: #69707c; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .p-msg:empty { display: none; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .p-msg.error { margin: 0; font-size: 13px; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .p-msg.error { color: #b42318; }
${A} body:not(#mw0) dialog.p-dialog .mt-ask .p-bar.mt-ask-bar { position: static; display: flex; justify-content: flex-end; gap: 8px; margin: 2px -20px 0; padding: 14px 20px 18px; border: 0; border-top: 1px solid #f0f2f5; border-radius: 0; box-shadow: none; }
${L} body:not(#mw0) dialog.p-dialog .mt-ask .p-bar.mt-ask-bar { background: #fff; }
${A} body .mt-copy-menu { border-radius: 12px; box-shadow: 0 4px 20px rgba(16,24,40,.10); }
${L} body .mt-copy-menu { background: #fff; border: 1px solid #e7e9ee; }
${A} body .mt-copy-menu small { font-size: 12px; font-weight: 600; letter-spacing: .04em; }
${L} body .mt-copy-menu small { color: #69707c; }
${A} body .mt-copy-menu .mt-check { font-size: 14px; }
${L} body .mt-copy-menu .mt-check input { accent-color: #166534; }
${L} body .mt-copy-menu .mt-check input:is(:focus, :focus-visible) { box-shadow: none; }
${L} body .mt-copy-menu .mt-check input:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
${A} body .mt-copy-menu .btn { height: 36px; min-height: 36px; }
/* The question window ("Are you sure?", e.g. Cancel the mock, Withdrawn) on Bookings and the Follow-up Team's All Students: the canvas
   window (board X1): IBM Plex Sans, white, 14px corners, a 18px title, 40px buttons with 10px corners, the second button outlined and the
   main one green (red when it removes something). It was Chrome's: Google Sans, 28px corners, a blue "Keep it". */
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog { width: 420px; max-width: calc(100% - 32px); padding: 0; border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16,24,40,.18); }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog::backdrop { background: rgba(22,24,29,.32); }
/* Deep review (7 Dec 2026): "Mark as done?", Add update and the other p-dialog windows opened from the Follow-up Team's list and from
   Bookings were still Chrome's (Google Sans, a blue pill "Yes, it is done"). Now the canvas window of boards X1 and H3, as on the card. */
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog { padding: 0 !important; border: 0 !important; border-radius: 14px !important; background: #fff !important; color: #16181d !important; box-shadow: 0 12px 40px rgba(16, 24, 40, .18), 0 2px 8px rgba(16, 24, 40, .08) !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog::backdrop { background: rgba(22, 24, 29, .32) !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div, li, small) { font-family: "IBM Plex Sans", system-ui, "Segoe UI", sans-serif !important; letter-spacing: 0 !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-dialog-head { margin: 0 !important; padding: 18px 20px 14px !important; border-bottom: 1px solid #f0f2f5 !important; background: #fff !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-dialog-head h2 { margin: 0 !important; font-size: 18px !important; line-height: 1.3 !important; font-weight: 600 !important; color: #16181d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-x { border: 0 !important; border-radius: 10px !important; background-color: #f0f2f5 !important; color: #3d434d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-x:hover { background-color: #e4e7ec !important; color: #16181d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-label { font-size: 13px !important; font-weight: 500 !important; color: #3d434d !important; text-transform: none !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]), select, textarea) { border: 1px solid #e7e9ee !important; border-radius: 10px !important; background-color: #fff !important; color: #16181d !important; box-shadow: none !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534 !important; outline: 3px solid #e6f2ea !important; outline-offset: 0 !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog :is(input[type="checkbox"], input[type="radio"]) { accent-color: #166534 !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-dialog-foot { border-top: 1px solid #f0f2f5 !important; background: #fff !important; }
/* Night review (7 Dec 2026): on these pages the line over a window's buttons stopped 20px short of each side (Mark as done?, whose foot
   sits in a step box, and Add email); it runs the window's full width, as on every other canvas window. */
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .p-dialog-body .p-dialog-foot { margin-left: -20px !important; margin-right: -20px !important; padding-left: 20px !important; padding-right: 20px !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .btn { min-height: 40px !important; padding: 0 16px !important; border-radius: 10px !important; border: 1px solid #e7e9ee !important; background: #fff !important; color: #16181d !important; font-size: 14px !important; font-weight: 500 !important; box-shadow: none !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .btn:hover:not(:disabled) { background: #f4f5f7 !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .btn.btn-primary { border: 0 !important; background: #166534 !important; color: #fff !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .btn.btn-primary:hover:not(:disabled) { background: #14532d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .btn.btn-danger { color: #b42318 !important; }
/* Night review 4 (8 Dec 2026), board X3: in the Follow-up Team's Add email window the row buttons are drawn as on the /my-email page:
   Upload (and Add) of a row not yet set up tonal green, Close of an open row outlined. The window's own green rule above made them
   solid green. */
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .ss-row .btn.btn-primary[aria-expanded="false"] { border: 0 !important; background: #e6f2ea !important; color: #14532d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .ss-row .btn.btn-primary[aria-expanded="false"]:hover:not(:disabled) { background: #d5eadb !important; color: #14532d !important; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .ss-row .btn[aria-expanded="true"], ${A} body:has(main#page.bkg-page, main.p-page.fu-page):not(#fu0):not(#fu1) dialog.p-dialog .ss-row .btn[aria-expanded="true"]:hover:not(:disabled) { border: 1px solid #e7e9ee !important; background: #fff !important; color: #16181d !important; }
/* The person's own avatar on a task update opened under a row (board F3): the canvas's pale green, not Chrome's blue. */
${A} body:not(.p-student) main.p-page.fu-page:not(#fw0):not(#fw1) .fu-thread .tk-av, ${A} body:not(.p-student) main.p-page.fu-page:not(#fw0):not(#fw1) .fu-thread .tk-av.mine { background: #e6f2ea; color: #14532d; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog form { margin: 0; padding: 20px 20px 18px; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog :is(form, h2, p, button, input, textarea, select, label, span, div) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog h2 { margin: 0 0 6px; font-size: 18px; line-height: 1.3; font-weight: 600; color: #16181d; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog p { margin: 0; font-size: 14px; line-height: 1.5; font-weight: 400; color: #3d434d; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions { display: flex; justify-content: flex-end; gap: 8px; margin: 18px 0 0; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button { display: inline-flex; align-items: center; height: 40px; min-height: 40px; padding: 0 16px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; text-transform: none; white-space: nowrap; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button:not(.ui-ok):hover { background: #f4f5f7; color: #16181d; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button.ui-ok { border: 0; background: #166534; color: #fff; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button.ui-ok:hover { background: #14532d; color: #fff; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button.ui-ok.danger { border: 0; background: #b42318; color: #fff; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button.ui-ok.danger:hover { background: #912018; color: #fff; }
${A} body:has(main#page.bkg-page, main.p-page.fu-page) dialog.ui-dialog .ui-actions button:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* Mock QA of 7 Dec against boards K1 to K3, measured in CSS px: the words at the font's own line height (the boards set none), so a
   table heading is 36px, a day heading 36px, a side list's person 50px; the counts 1px 8px; "3 more" 8px under the last person. */
${A} body main#page.bkg-page :is(p, span, b, small, a, td, th, label, h2, h3):not(.bkg-ic, .mt-pill, button *, .btn *, .mt-slot *) { line-height: normal; }
${A} body main#page.bkg-page .mt-count { padding: 1px 8px; line-height: normal; }
${A} body main#page.bkg-page .mt-side .mt-list-head { padding: 0; }
${A} body main#page.bkg-page button.mt-more { padding: 8px 0 0; line-height: normal; }
${A} body main#page.bkg-page .p-head > div > h1 ~ p.bkg-sub, ${A} body main#page.bkg-page .p-card :is(p.mt-hint, .mt-hint) { line-height: normal; }
`;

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
// 🔴 CSS CHANGED (2026-12-03): the dark look's blue words and lines, and the strength of these copies | from: dark.css's link blue
// #8ab4f8 kept (Mark all as read, links, a menu item on hover, a course's Shortlist); each copy written as html.app-chrome[...], one class
// stronger than the dark.css rule it came from, so it also beat the later dark.css rules that undo the blue (the first Events figure
// filled #004a77, the Events bars all #004a77, a red Delete button drawn as the blue main button: those are put right in the hand-written
// part) | to: blue words and lines Chrome's dark #a8c7fa, each such copy as html.app-chrome:where([data-theme="dark"]), exactly as
// strong as its dark.css rule, so a stronger dark.css rule still wins | why: DESIGN.md "blue words and lines #a8c7fa" in dark, found
// by the Admin Chrome-look review.
const LINK_BLUE = /#8ab4f8\b/i;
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
      if (prelude.startsWith('@') || !(DARK_BLUE.test(body) || LINK_BLUE.test(body))) { DARK_BLUE.lastIndex = 0; continue; }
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
        else if (!/^background/.test(prop) && LINK_BLUE.test(v)) outDecls.push(`${prop}:${v.replace(/#8ab4f8\b/gi, '#a8c7fa')}`);
      });
      if (hover && !decls.some((d) => /^color:/i.test(d))) outDecls.push('color: #062e6f');
      if (!outDecls.length) continue;
      // a rule that only moves the link blue is exactly as strong as its dark.css rule (the theme test inside :where), so a stronger
      // dark.css rule (a chosen item, a red word) still wins over it
      DARK_BLUE.lastIndex = 0; const pre = DARK_BLUE.test(body) ? 'html.app-chrome[data-theme="dark"]' : 'html.app-chrome:where([data-theme="dark"])'; DARK_BLUE.lastIndex = 0;
      const rule = `${sels.map((s) => s.replace('html[data-theme="dark"]', pre)).join(',\n')} {\n${outDecls.map((d) => `  ${d};`).join('\n')}\n}\n`;
      res += wrap ? `${wrap} {\n${rule}}\n` : rule;
    }
  };
  walk(css, null);
  return `/* ---- the dark look's blue, in Chrome's dark blues ---- */\n${res}`;
}

// 🔴 CSS CHANGED (2026-12-03): style files that only some pages load | from: their rules written again under html.app-chrome for
// every page (chrome.css is loaded on every page), so the All Students sheet's bare "td { border-right }" drew column lines in the
// Dashboard, Apply through, Users and Activity tables | to: each such rule keeps to the pages that load its file, through a mark on the page's
// body inside :where() (no strength added, so which rule wins on its own page is unchanged); a rule on html or :root alone is
// left as it was | why: the Admin view in the Chrome look (the owner, 3 Dec 2026) found the leaks; a page-only style must stay on its page.
const PAGE_ONLY = {
  'student-details/style.css': 'sr360-sheet', // index.html (All Students)
  'student-details/student-card.css': 'sr360-card', // student.html (the card, also inside the card drawer)
  'student-details/student-look.css': 'sr360-card',
  'student-details/admin.css': 'sr360-admin', // users.html, activity.html, direct.html
};
// Only the rules that were seen to leak are kept to their pages: bare table rules (td, th ...). The other
// rules of these files (also the card's #view rules, whose text size the Mock Team's Bookings and Universities were approved with) reach the Mock Team's approved pages as they did when the look was approved, so those pages do not move.

// 🔴 CSS CHANGED (2026-12-06): Admin's Today (and the Manager's, the same page) | from: the Chrome cards with a shadow, Google Sans, the
// date over the title, a round tonal bell, the team headings in plain words, "To Asha Demo" on a line of its own, orange "Waiting" words
// | to: the approved canvas "Admin's Today in the same look" (boards "Admin's Today as it opens" and "A task you gave, opened in its row"):
// IBM Plex Sans, a white page, the title over the date, an outlined 40px bell, two white boxes with a hairline (no shadow), grey counts,
// a red "late" pill, small-capital team headings, green initials, the stage, intake and who on one grey line, an orange "Waiting" pill,
// the opened task on one flat grey part with white contact facts, the Updates box and outlined buttons with icons | why: the owner
// approved the design on 6 Dec 2026 ("design approved, you can actually make it now"). Only on .dw-page (Admin and the Manager): the
// branches' Today (.br-page) and every team's Today are not changed. Layout unchanged: the same two lists, rows and buttons.
const PT_TODAY = ':is(.app-admin, .app-manager)';
const HAND_TODAY = `
${A}${PT_TODAY} body .p-page:has(.dw-page) { max-width: none; padding: 0 40px 28px; }
${L}${PT_TODAY}:has(.dw-page), ${L}${PT_TODAY} body:has(.dw-page), ${L}${PT_TODAY} body .p-page:has(.dw-page) { background: #fff; }
${A}${PT_TODAY} body .dw-page { max-width: none; margin: 0; font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A}${PT_TODAY} body .dw-page :is(h1, h2, h3, p, span, b, a, button, textarea, input, label, div) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
/* The title over the date; the bell at the right. */
${A}${PT_TODAY} body .dw-page .tda-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0; padding: 28px 0 20px; }
${A}${PT_TODAY} body .dw-page .tda-title { display: flex; flex-direction: column; gap: 6px; }
/* The title first, then the date, whichever comes first in the page (the live code writes the title first, older code the date). */
${A}${PT_TODAY} body .dw-page .tda-title h1 { order: 1; }
${A}${PT_TODAY} body .dw-page .tda-title .tda-date { order: 2; }
${A}${PT_TODAY} body .dw-page .tda-title h1 { margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; }
${A}${PT_TODAY} body .dw-page .tda-date { margin: 0; font-size: 14px; line-height: 1.4; font-weight: 400; text-transform: none; letter-spacing: 0; }
${L}${PT_TODAY} body .dw-page .tda-title h1 { color: #16181d; }
${L}${PT_TODAY} body .dw-page .tda-date { color: #69707c; }
${A}${PT_TODAY} body .dw-page button.td-bell { position: relative; width: 40px; height: 40px; min-width: 40px; padding: 0; border-radius: 10px; box-shadow: none; display: grid; place-items: center; }
${L}${PT_TODAY} body .dw-page button.td-bell, ${L}${PT_TODAY} body .dw-page button.td-bell:hover { background: #fff; color: #3d434d; border: 1px solid #e7e9ee; }
${L}${PT_TODAY} body .dw-page button.td-bell:hover { background: #f4f5f7; }
${L}${PT_TODAY} body .dw-page button.td-bell[aria-expanded="true"] { background: #e6f2ea; color: #14532d; border-color: #166534; }
${A}${PT_TODAY} body .dw-page button.td-bell svg { width: 18px; height: 18px; }
${A}${PT_TODAY} body .dw-page .td-bell-count { position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; border: 2px solid #fff; font: 600 12px/16px "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; text-align: center; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .td-bell-count { background: #b42318; color: #fff; }
/* The two lists: white boxes with a hairline, 12px corners, no shadow. */
${A}${PT_TODAY} body .dw-page .dt-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: 24px; }
@media (max-width: 1100px) {
${A}${PT_TODAY} body .dw-page .dt-cols { grid-template-columns: minmax(0, 1fr); }
}
${A}${PT_TODAY} body .dw-page .dt-col { padding: 0; border-radius: 12px; box-shadow: none; overflow: hidden; }
${L}${PT_TODAY} body .dw-page .dt-col { background: #fff; border: 1px solid #e7e9ee; }
${A}${PT_TODAY} body .dw-page .dt-head { display: flex; align-items: center; gap: 10px; height: 56px; box-sizing: border-box; padding: 0 20px; border-bottom: 1px solid; }
${L}${PT_TODAY} body .dw-page .dt-head { border-bottom-color: #e7e9ee; }
${A}${PT_TODAY} body .dw-page .dt-head h2 { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; letter-spacing: 0; }
${L}${PT_TODAY} body .dw-page .dt-head h2 { color: #16181d; }
${A}${PT_TODAY} body .dw-page .dt-head .dt-n { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; min-width: 0; padding: 1px 8px; border-radius: 9px; font-size: 12px; line-height: 18px; font-weight: 500; }
${L}${PT_TODAY} body .dw-page .dt-head .dt-n { background: #eef0f3; color: #3d434d; }
${A}${PT_TODAY} body .dw-page .dt-late { margin-left: auto; display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 12px; font-weight: 500; white-space: nowrap; }
${L}${PT_TODAY} body .dw-page .dt-late { background: #fde8e6; color: #b42318; }
/* Nothing assigned: a green tick, a short title and the words. */
${A}${PT_TODAY} body .dw-page .dt-none { display: flex; flex-direction: column; align-items: center; gap: 10px; margin: 0; padding: 36px 20px 40px; text-align: center; }
${A}${PT_TODAY} body .dw-page .dt-none-ico { display: grid; place-items: center; width: 44px; height: 44px; border-radius: 50%; }
${L}${PT_TODAY} body .dw-page .dt-none-ico { background: #e6f2ea; color: #14532d; }
${A}${PT_TODAY} body .dw-page .dt-none-ico svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
${A}${PT_TODAY} body .dw-page .dt-none-t { font-size: 15px; font-weight: 600; }
${A}${PT_TODAY} body .dw-page .dt-none-d { font-size: 13px; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .dt-none-t { color: #16181d; }
${L}${PT_TODAY} body .dw-page .dt-none-d { color: #69707c; }
/* The team headings: small capitals with the count. */
${A}${PT_TODAY} body .dw-page .dt-col h3.tdx-group, ${A}${PT_TODAY} body .dw-page .dt-col .tdx-group { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; margin: 0; padding: 18px 20px 6px; border: 0; font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
${A}${PT_TODAY} body .dw-page .dt-col .dt-head + .tdx-group { padding-top: 14px; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-group, ${L}${PT_TODAY} body .dw-page .dt-col .tdx-group.is-late { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col > .tdx-list:last-child { padding-bottom: 8px; }
/* A task: green initials, name, task, one grey line, the Waiting pill and the arrow. */
${A}${PT_TODAY} body .dw-page .dt-col .tdx-list { margin: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx { margin: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-list > .tdx + .tdx { border-top: 1px solid #eef0f3 !important; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-list > .tdx.is-open + .tdx, ${L}${PT_TODAY} body .dw-page .dt-col .tdx-list > .tdx + .tdx.is-open { border-top-color: transparent !important; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-head { display: grid; grid-template-columns: 36px minmax(0, 1fr) auto 20px; column-gap: 14px; row-gap: 0; align-items: center; min-height: 0; padding: 12px 20px; border-radius: 0; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-head { background: #fff; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-head:hover { background: #f8f9fb; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-av { grid-column: 1; grid-row: auto; width: 36px; height: 36px; min-width: 36px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 600; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-av { background: #e6f2ea; color: #14532d; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-main { grid-column: 2; grid-row: auto; min-width: 0; display: block; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-name-line { display: flex; align-items: center; gap: 6px; margin: 0; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-name { font-size: 14px; line-height: 20px; font-weight: 600; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-name { color: #16181d; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task { margin: 2px 0 0; font-size: 14px; line-height: 20px; font-weight: 400; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-task { color: #3d434d; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task .tdx-kind { display: none; }
/* Manager QA of 7 Dec, board D1: the task's words regular (a shared Chrome rule made its inner span 500). */
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task > span:not(.tdx-kind) { font-weight: 400; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-meta, .dt-who) { display: inline; margin: 0; font-size: 12px; line-height: 18px; font-weight: 400; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-meta::after { content: ""; display: inline; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-meta + .dt-who::before { content: " · "; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task + :is(.tdx-meta, .dt-who) { display: inline-block; margin-top: 2px; }
/* Admin QA of 7 Dec 2026, board D1: rows 80px, the lines at line-height normal (14px lines 18px, the grey line 15px). */
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-main, .tdx-name-line, .tdx-name, .tdx-task, .tdx-meta, .dt-who) { line-height: normal; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task + :is(.tdx-meta, .dt-who), ${A}${PT_TODAY} body .dw-page .dt-col .tdx-meta + .dt-who { vertical-align: top; }
${L}${PT_TODAY} body .dw-page .dt-col :is(.tdx-meta, .dt-who) { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-age, ${A}${PT_TODAY} body .dw-page .dt-col .tdx-age.is-late, ${A}${PT_TODAY} body .dw-page .dt-col .tdx-age.is-later { grid-column: 3; grid-row: auto; justify-self: end; display: inline-flex; align-items: center; height: 22px; padding: 0 9px; border-radius: 11px; font-size: 12px; line-height: 1; font-weight: 500; white-space: nowrap; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-age { background: #eef0f3; color: #3d434d; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-age.is-late { background: #fdeee3; color: #9a3412; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-age.is-later { background: #e6f2ea; color: #166534; } /* night 7 sweep: a planned day in the one green (as the card's), not Chrome blue */
${A}${PT_TODAY} body .dw-page .dt-col .tdx-chev { grid-column: 4; grid-row: auto; width: 20px; height: 20px; background: transparent; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-chev { color: #69707c; background: transparent; }
/* The opened task: one flat grey part, no frame. */
${L}${PT_TODAY} body .dw-page .dt-col .tdx.is-open > .tdx-head, ${L}${PT_TODAY} body .dw-page .dt-col .tdx.is-open > .tdx-head:hover { background: #f4f5f7; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx.is-open { overflow: hidden; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-body { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 4px 20px 20px 70px; border: 0; border-radius: 0; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-body { background: #f4f5f7; }
${A}${PT_TODAY} body .dw-page .dt-col .tdy-top { margin: 0; padding: 0; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-given, .tdy-given) { margin: 0; font-size: 13px; line-height: 1.4; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .dt-col :is(.tdx-given, .tdy-given) { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-facts { display: flex; flex-wrap: wrap; gap: 12px 28px; margin: 0; padding: 14px 16px; border: 0; border-radius: 10px; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-facts { background: #fff; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-fact { display: flex; flex-direction: column; gap: 3px; min-width: 0; margin: 0; padding: 0; border: 0; background: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-fact.is-wide { flex: 0 1 auto; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-label { margin: 0; font-size: 12px; line-height: 1.4; font-weight: 400; text-transform: none; letter-spacing: 0; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-label { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-value { font-size: 14px; line-height: 1.4; font-weight: 500; overflow: hidden; text-overflow: ellipsis; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-value { color: #16181d; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-value a { font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-value a, ${L}${PT_TODAY} body .dw-page .dt-col .tdx-value a:hover { color: #166534; }
/* Updates: the heading, a white box and Post. */
${A}${PT_TODAY} body .dw-page .dt-col .tdy-updates { margin: 0; padding: 0; border: 0; background: none; box-shadow: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tdy-upd-head { margin: 0 0 8px; padding: 0; font-size: 13px; line-height: 1.4; font-weight: 600; text-transform: none; letter-spacing: 0; }
${L}${PT_TODAY} body .dw-page .dt-col .tdy-upd-head { color: #16181d; background: none; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tk-thread, .tk-body, .tk-inner) { margin: 0; padding: 0; border: 0; background: none; box-shadow: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-compose { display: flex; align-items: flex-start; gap: 8px; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-input { flex: 1; min-width: 0; min-height: 40px; box-sizing: border-box; padding: 9px 14px; border-radius: 10px; font-size: 14px; line-height: 20px; box-shadow: none; resize: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-input { background: #fff; color: #16181d; border: 1px solid #e1e4ea; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-input:focus { border-color: #166534; outline: 2px solid rgba(22, 101, 52, .18); outline-offset: 0; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-input::placeholder { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-send { height: 40px; min-height: 40px; padding: 0 18px; border-radius: 10px; border: 0; font-size: 14px; font-weight: 500; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-send { background: #166534; color: #fff; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-send:hover { background: #14532d; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-send:disabled { background: #e4e7ec; color: #69707c; }
/* The buttons: outlined, 40px, 10px corners, each with its icon; ⋯ at the right. */
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 0; padding: 0; border: 0; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn { display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; font-size: 14px; font-weight: 500; white-space: nowrap; text-decoration: none; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn:not(.btn-primary) { background: #fff; color: #16181d; border: 1px solid #e1e4ea; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn:not(.btn-primary):hover { background: #f8f9fb; border-color: #d5d9e0; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn.btn-primary { background: #166534; color: #fff; border: 0; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn.btn-primary:hover { background: #14532d; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn svg { width: 17px; height: 17px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn:not(.btn-primary)::before { content: ""; flex: none; width: 17px; height: 17px; background: currentColor; -webkit-mask: var(--dt-ico) center / 17px 17px no-repeat; mask: var(--dt-ico) center / 17px 17px no-repeat; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn:not(.btn-primary):not(.tdx-profile) { --dt-ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M8 3v4M16 3v4M4 9h16M5 5h14v15H5z'/%3E%3C/svg%3E"); }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn:not(.btn-primary):not(.tdx-profile) + .btn:not(.tdx-profile) { --dt-ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M16 3l4 4-4 4M20 7H8M8 21l-4-4 4-4M4 17h12'/%3E%3C/svg%3E"); }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .btn.tdx-profile { --dt-ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 11a4 4 0 100-8 4 4 0 000 8zM4 21a8 8 0 0116 0'/%3E%3C/svg%3E"); }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-actions > .td-menu-wrap { margin-left: auto; }
/* The opened task's "..." menu opens upwards (night review C, 7 Dec 2026): the row and its panel hide what spills past them, so a
   menu opening downwards was cut after its first line (Edit the task showed, Remove the task did not). */
${A} body :is(.dt-col, .tda-panel) .tdx-actions .td-menu { top: auto; bottom: calc(100% + 6px); }
${A}${PT_TODAY} body .dw-page .dt-col .td-more-btn { width: 40px; height: 40px; border-radius: 10px; border: 0; box-shadow: none; display: grid; place-items: center; }
${L}${PT_TODAY} body .dw-page .dt-col .td-more-btn { background: transparent; color: #69707c; }
${L}${PT_TODAY} body .dw-page .dt-col .td-more-btn:hover { background: #e4e7ec; color: #16181d; }
/* Work lists under the two lists (the Manager's, and Admin's when it has them): the same white box, heading and rows. */
${A}${PT_TODAY} body .dw-page .td-work { margin: 24px 0 0; padding: 0 0 8px; border-radius: 12px; box-shadow: none; overflow: hidden; }
${L}${PT_TODAY} body .dw-page .td-work { background: #fff; border: 1px solid #e7e9ee; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-head { margin: 0; padding: 16px 20px 14px; border-bottom: 1px solid; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-head { border-bottom-color: #e7e9ee; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-head h2 { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; letter-spacing: 0; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-head p { margin: 4px 0 0; font-size: 13px; line-height: 1.4; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-head h2 { color: #16181d; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-head p { color: #69707c; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-row { margin: 0; border: 0; border-radius: 0; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-row { background: #fff; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-row + .td-attn-row { border-top: 1px solid #eef0f3; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-row > summary { display: flex; align-items: center; gap: 14px; padding: 12px 20px; border-radius: 0; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-row > summary:hover { background: #f8f9fb; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-row[open] > summary { background: #f4f5f7; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-words b { font-size: 14px; line-height: 20px; font-weight: 600; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-words small { font-size: 12px; line-height: 18px; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-words b { color: #16181d; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-words small { color: #69707c; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-count { min-width: 0; height: auto; padding: 1px 8px; border-radius: 9px; font-size: 12px; line-height: 18px; font-weight: 500; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-count { background: #eef0f3; color: #3d434d; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-list { margin: 0; padding: 0 20px 12px 20px; border: 0; gap: 8px; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-student { margin: 0; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-list { background: #f4f5f7; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-student { display: flex; align-items: center; gap: 14px; padding: 10px 12px; border-radius: 10px; text-decoration: none; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-student { background: #fff; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-student:hover { background: #f8f9fb; }
${A}${PT_TODAY} body .dw-page .td-work .td-av { width: 36px; height: 36px; min-width: 36px; border-radius: 50%; display: grid; place-items: center; font-size: 13px; font-weight: 600; }
${L}${PT_TODAY} body .dw-page .td-work .td-av { background: #e6f2ea; color: #14532d; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-mid b { font-size: 14px; font-weight: 600; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-mid small { font-size: 12px; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-mid b { color: #16181d; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-mid small { color: #69707c; }
${A}${PT_TODAY} body .dw-page .td-work .td-attn-more { margin: 8px 0 0; font-size: 13px; }
${L}${PT_TODAY} body .dw-page .td-work .td-attn-more { color: #166534; }
/* QA 6 Dec (boards D1, D2): live hand rules with one more id (body:not(#qa9) / :not(#qa18)) painted the Waiting pill and "11 late"
   Chrome grey-blue and the opened task's WhatsApp and Email Chrome blue at 14.5px; the canvas has them orange, red and green. */
${L}${PT_TODAY} body:not(#td9) .dw-page .dt-head .dt-late { background: #fde8e6; color: #b42318; }
${L}${PT_TODAY} body:not(#td9) .dw-page .dt-col .tdx-age.is-late { background: #fdeee3; color: #9a3412; }
${A}${PT_TODAY} body:not(#td9) .dw-page .dt-col .tdx-fact .tdx-value a { font-size: 14px; font-weight: 500; text-decoration: underline; text-underline-offset: 2px; }
${L}${PT_TODAY} body:not(#td9) .dw-page .dt-col .tdx-fact .tdx-value a { color: #166534; }
${L}${PT_TODAY} body:not(#td9) .dw-page button.td-bell[aria-expanded="true"], ${L}${PT_TODAY} body:not(#td9) .dw-page button.td-bell[aria-expanded="true"]:hover { background: #e6f2ea; color: #14532d; border-color: #166534; }
/* Measured QA of 7 Dec against boards D1 and D2 (every line at the font's normal height, as drawn): the date, the list titles and the
   empty message; the team heading's count after an 8px gap, regular capitals; and the rows 80px. The grey line ("Application Stage ·
   Jan 2027 intake") and "To Asha Demo" sat on a line box of .tdx-main's own 17px font (about 20px tall for 15px words), 4px over the
   board, and "To ..." 2px above it; .tdx-main now takes the grey line's 12px, and both parts are inline-blocks on one top line. */
/* The lines are the board's measured heights in px ("normal" rounds differently at the page's 80%): date 18, list title 20, empty
   title 19 and words 17, team heading 15, name and task 18, the grey line 15. */
${A}${PT_TODAY} body .dw-page .tda-date { line-height: 18px; }
${A}${PT_TODAY} body .dw-page .dt-head h2 { line-height: 20px; }
${A}${PT_TODAY} body .dw-page .dt-none-t { line-height: 19px; }
${A}${PT_TODAY} body .dw-page .dt-none-d { line-height: 17px; }
${A}${PT_TODAY} body .dw-page .dt-col h3.tdx-group { display: flex; align-items: center; gap: 8px; line-height: 15px; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-name, .tdx-task) { line-height: 18px; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-meta, .dt-who) { line-height: 15px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-group-n { font-size: 12px; font-weight: 500; letter-spacing: 0; text-transform: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-main { font-size: 12px; line-height: 15px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-task + :is(.tdx-meta, .dt-who), ${A}${PT_TODAY} body .dw-page .dt-col .tdx-meta + .dt-who { display: inline-block; vertical-align: top; margin-top: 2px; }
/* The arrow as drawn (an 18px line chevron, stroke 1.8: a 6.5px corner with a 1.4px line in #69707c, as the teams' Today), and the
   space before "· To Asha Demo" kept (a leading space at the start of an inline-block is dropped). */
${A}${PT_TODAY} body .dw-page .dt-col .tdx-chev::before { width: 6.5px; height: 6.5px; border-width: 1.4px; }
${L}${PT_TODAY} body .dw-page .dt-col .tdx-chev::before { border-color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-meta + .dt-who::before { content: "\\00a0· "; }
/* The opened task (board D2): its lines at the board's heights (who gave it 17, the facts' labels 15 and values 18, Updates 17), and
   a fact's value 3px under its label (a shared rule added 3px more). */
${A}${PT_TODAY} body .dw-page .dt-col :is(.tdx-given, .tdy-given) { line-height: 17px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-label { line-height: 15px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-fact .tdx-value { margin-top: 0; line-height: 18px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdy-upd-head { line-height: 17px; }
${A}${PT_TODAY} body .dw-page .dt-col .tdy-upd-body { margin: 0; padding: 0; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx-list > .tdx.is-open + .tdx { border-top-width: 0 !important; }
/* The updates of an opened task in the canvas palette (board T1's update: a soft box, 10px corners, 8px 12px, 14px #3d434d, the
   writer and time in grey), white on the opened task's grey as its contact facts; everyone's initials green (no Chrome blue), the
   name 13px semi-bold. Same updates, order, "Show all" and answer box as before; nothing is written by itself (answer 8). */
${A}${PT_TODAY} body .dw-page .dt-col .tk-list { display: flex; flex-direction: column; gap: 12px; margin: 0 0 12px; padding: 0; list-style: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-msg { display: grid; grid-template-columns: 28px minmax(0, 1fr); gap: 10px; align-items: start; margin: 0; padding: 0; border: 0; background: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-av, ${A}${PT_TODAY} body .dw-page .dt-col .tk-av.mine { width: 28px; height: 28px; min-width: 28px; border-radius: 50%; display: grid; place-items: center; font-size: 11px; font-weight: 600; line-height: 1; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-av, ${L}${PT_TODAY} body .dw-page .dt-col .tk-av.mine { background: #e6f2ea; color: #14532d; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-main { display: flex; flex-direction: column; gap: 4px; min-width: 0; margin: 0; padding: 0; border: 0; border-radius: 0; background: none; box-shadow: none; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-head { display: flex; align-items: baseline; gap: 8px; margin: 0; font-size: 12px; line-height: 15px; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-head b { font-size: 13px; line-height: 17px; font-weight: 600; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-head time { font-size: 12px; line-height: 15px; font-weight: 400; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-head b { color: #16181d; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-head time { color: #69707c; }
${A}${PT_TODAY} body .dw-page .dt-col :is(.tk-text, .tk-hand) { margin: 0; padding: 8px 12px; border: 0; border-radius: 10px; box-shadow: none; font-size: 14px; line-height: 20px; font-weight: 400; white-space: pre-wrap; overflow-wrap: anywhere; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-hand + .tk-text { margin-top: -4px; border-top-left-radius: 0; border-top-right-radius: 0; padding-top: 0; }
${L}${PT_TODAY} body .dw-page .dt-col :is(.tk-text, .tk-hand), ${L}${PT_TODAY} body .dw-page .dt-col .tk-msg.is-posted .tk-text, ${L}${PT_TODAY} body .dw-page .dt-col .tk-av.mine ~ .tk-main .tk-text { background: #fff; color: #3d434d; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-hand { color: #69707c; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-msg.is-new .tk-text { box-shadow: inset 3px 0 0 #166534; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-earlier-row { margin: 0; padding: 0; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-earlier { margin: 0; padding: 4px 0; border: 0; background: none; font-size: 13px; font-weight: 500; text-decoration: none; box-shadow: none; }
${L}${PT_TODAY} body .dw-page .dt-col .tk-earlier { color: #166534; }
${A}${PT_TODAY} body .dw-page .dt-col .tk-empty { display: none; }
/* The opened task: its head and its grey part rounded as one piece (board D2). */
${A}${PT_TODAY} body .dw-page .dt-col .tdx.is-open > .tdx-head { border-radius: 12px 12px 0 0; }
${A}${PT_TODAY} body .dw-page .dt-col .tdx.is-open > .tdx-body { border-radius: 0 0 12px 12px; }
`;
// 🔴 CSS CHANGED (2026-12-06): the Application Team's, the Mock Team's and a branch's Today, with Missing details, the bell's
// Notifications and a branch's Assign a task | from: the Chrome look (Google Sans, blue tabs and buttons) | to: the canvas look of
// boards W1 to W4 and H1 to H3 ("Simple card, every stage", approved by the overseer for the owner, 6 Dec 2026, answer 56): IBM Plex
// Sans on a white page, four white tiles, segmented tabs, pill kinds, each group a white box with its heading as the box's head,
// the same task rows as Admin's Today (HAND_TODAY's rows, copied below for .tda-panel). Layout and words unchanged.
const PT_TEAMS = '.app-only';
const TT = `${A}${PT_TEAMS} body:not(#tt9) .tda-page`;
const TL = `${L}${PT_TEAMS} body:not(#tt9) .tda-page`;
// The opened Notifications (board W4) for every Today with the bell: the teams, the branches, Admin and the Manager.
const PT_BELL = ':is(.app-only, .app-admin, .app-manager)';
const TBA = `${A}${PT_BELL} body:not(#tt9) .tda-page .td-bell-pop`;
const TBL = `${L}${PT_BELL} body:not(#tt9) .tda-page .td-bell-pop`;
const PLEXF = '"IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
const SEARCH_ICO = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2369707c' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4'/%3E%3C/svg%3E")`;
const DOWN_ICO = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%2369707c' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 9l6 6 6-6'/%3E%3C/svg%3E")`;
const PLUS_ICO = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.9' stroke-linecap='round'%3E%3Cpath d='M12 5v14M5 12h14'/%3E%3C/svg%3E")`;
const BELL_ICO = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9M10 21h4'/%3E%3C/svg%3E")`;
const CHECK_ICO = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 12l5 5L20 7'/%3E%3C/svg%3E")`;
// Admin's task rows, for the rows of a team's panel (not the box itself: here the group is the box).
const TEAM_ROWS = HAND_TODAY.split('\n').filter((l) => l.includes('.dt-col') && !l.startsWith('/*') && !/\.dt-col \{/.test(l))
  .map((l) => l.split(`${PT_TODAY} body .dw-page .dt-col`).join(`${PT_TEAMS} body:not(#tt9) .tda-page .tda-panel`)).join('\n');
const HAND_TEAMS_TODAY = `
/* The page: white, at the full width (the live rule centres every page in 1200px). */
${A}${PT_TEAMS} body:not(#tt9) .p-page:has(.tda-page) { max-width: none; margin: 0; padding: 0 40px 28px; }
${L}${PT_TEAMS}:has(.tda-page), ${L}${PT_TEAMS} body:has(.tda-page), ${L}${PT_TEAMS} body:not(#tt9) .p-page:has(.tda-page) { background: #fff; }
${TT} { max-width: none; margin: 0; padding: 0; font-family: ${PLEXF}; letter-spacing: 0; }
${TT} :is(h1, h2, h3, p, span, b, a, button, textarea, input, select, label, div) { font-family: ${PLEXF}; letter-spacing: 0; }
/* Title over the date; search, Assign a task (a branch) and the bell at the right. */
${TT} .tda-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 24px; margin: 0; padding: 28px 0 20px; }
${TT} .tda-title { display: flex; flex-direction: column; gap: 6px; }
${TT} .tda-title h1 { order: 1; margin: 0; font-size: 26px; line-height: 1.2; font-weight: 600; letter-spacing: -.01em; }
${TT} .tda-title .tda-date { order: 2; margin: 0; font-size: 14px; line-height: 1.4; font-weight: 400; text-transform: none; letter-spacing: 0; }
${TL} .tda-title h1 { color: #16181d; }
${TL} .tda-date { color: #69707c; }
${TT} .tda-right { display: flex; align-items: center; gap: 8px; margin: 0; }
${TT} .tda-segslot { display: flex; margin: 0; }
${TT} .tda-segslot { flex: none; width: auto; min-width: 0; }
${TT} .tda-search { display: block; flex: none; width: auto; min-width: 0; max-width: none; margin: 0; padding: 0; border: 0; background: none; box-shadow: none; }
${TT} .tda-search::before, ${TT} .tda-search::after { content: none; display: none; }
${TT} .tda-search input.td-search-input { width: 280px; height: 40px; min-height: 40px; box-sizing: border-box; margin: 0; padding: 0 12px 0 36px; border-radius: 10px; font-size: 14px; line-height: 20px; font-weight: 400; box-shadow: none; background-image: ${SEARCH_ICO}; background-repeat: no-repeat; background-position: 12px center; background-size: 16px 16px; }
${TL} .tda-search input.td-search-input { background-color: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${TL} .tda-search input.td-search-input::placeholder { color: #69707c; }
${TL} .tda-search input.td-search-input:focus { border-color: #166534; outline: 3px solid #e6f2ea; outline-offset: 0; }
${TT} .tda-right .bt-assign { display: inline-flex; align-items: center; gap: 8px; height: 40px; min-height: 40px; margin: 0; padding: 0 16px; border-radius: 10px; border: 0; font-size: 14px; line-height: 20px; font-weight: 500; white-space: nowrap; box-shadow: none; text-transform: none; }
${TT} .tda-right .bt-assign::before { content: ""; flex: none; width: 16px; height: 16px; background: currentColor; -webkit-mask: ${PLUS_ICO} center / 16px 16px no-repeat; mask: ${PLUS_ICO} center / 16px 16px no-repeat; }
${TL} .tda-right .bt-assign { background: #166534; color: #fff; }
${TL} .tda-right .bt-assign:hover { background: #14532d; }
${TT} .td-bell-wrap { position: relative; margin: 0; }
${TT} button.td-bell { position: relative; width: 40px; height: 40px; min-width: 40px; padding: 0; border-radius: 10px; box-shadow: none; display: grid; place-items: center; }
${TL} button.td-bell, ${TL} button.td-bell:hover { background: #fff; color: #3d434d; border: 1px solid #e7e9ee; }
${TL} button.td-bell:hover { background: #f4f5f7; }
${TL} button.td-bell[aria-expanded="true"], ${TL} button.td-bell[aria-expanded="true"]:hover { background: #e6f2ea; color: #14532d; border-color: #166534; }
/* The bell as drawn on board W4 (the page's own bell is narrower): the same 18px box, the canvas's bell. */
${TT} button.td-bell svg { display: none; }
${A}:is(.app-admin, .app-manager) body:not(#tt9) .dw-page button.td-bell svg { display: none; }
${A}:is(.app-admin, .app-manager) body:not(#tt9) .dw-page button.td-bell::before, ${TT} button.td-bell::before { content: ""; width: 18px; height: 18px; background: currentColor; -webkit-mask: ${BELL_ICO} center / 18px 18px no-repeat; mask: ${BELL_ICO} center / 18px 18px no-repeat; }
${TT} .td-bell-count { position: absolute; top: -6px; right: -6px; min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; border: 2px solid #fff; font: 600 12px/16px ${PLEXF}; text-align: center; }
${TL} .td-bell-count { background: #b42318; color: #fff; }
/* Notifications: a white box under the bell, a hairline under its title, rows with green initials. */
${TBA} { position: absolute; top: calc(100% + 4px); right: 0; z-index: 40; width: 440px; max-width: calc(100vw - 120px); margin: 0; padding: 0; border-radius: 14px; overflow: hidden auto; /* scrolls on a short window (zoom 150%) */ }
${TBA} :is(.td-note-line, .td-note-task) { line-height: normal; } /* board W4: rows 58px */
${TBL} { background: #fff; border: 1px solid #e7e9ee; box-shadow: 0 12px 40px rgba(16, 24, 40, .16); }
${TBA} .td-inbox { margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
${TBA} .td-inbox-head { display: flex; align-items: center; justify-content: space-between; margin: 0; padding: 16px 18px 12px; border-bottom: 1px solid; }
${TBL} .td-inbox-head { border-bottom-color: #f0f2f5; }
${TBA} .td-inbox-head h2 { margin: 0; font-size: 16px; line-height: 1.3; font-weight: 600; }
${TBL} .td-inbox-head h2 { color: #16181d; }
${TBA} .td-inbox-list { margin: 0; padding: 0; }
${TBA} .td-inbox-sec { margin: 0; padding: 10px 18px 4px; font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
${TBL} .td-inbox-sec { color: #69707c; }
${TBA} .td-note { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto; gap: 12px; align-items: start; width: 100%; margin: 0; padding: 10px 18px; border: 0; border-bottom: 1px solid; border-radius: 0; box-shadow: none; text-align: left; background-image: none; }
${TBL} .td-note { background-color: #fff; border-bottom-color: #eef0f3; }
${TBL} .td-note:is(:hover, :focus-visible) { background-color: #f8f9fb; }
${TBA} .td-note-av { width: 32px; height: 32px; min-width: 32px; border-radius: 50%; display: grid; place-items: center; font-size: 12px; font-weight: 600; }
${TBL} .td-note-av { background: #e6f2ea; color: #14532d; }
${TBA} .td-note-words { min-width: 0; display: flex; flex-direction: column; gap: 2px; }
${TBA} .td-note-line, ${TBA} .td-note-line b { margin: 0; font-size: 13px; line-height: 18px; font-weight: 400; }
${TBL} .td-note-line, ${TBL} .td-note-line b { color: #3d434d; }
/* The bell on Admin's and the Manager's Today too (fix batch A, 6 Dec 2026, board W4): the same box; what only they see (new rows, the
   count beside the title, Mark all as read, a Data readings row) in the same canvas green, a failing reading in red. */
${TBA} .td-inbox-head h2 { display: flex; align-items: center; gap: 8px; }
${TBA} .td-inbox-count { min-width: 20px; height: 20px; padding: 0 6px; box-sizing: border-box; border-radius: 10px; font: 600 12px/20px ${PLEXF}; text-align: center; }
${TBL} .td-inbox-count { background: #b42318; color: #fff; }
${TBA} .td-inbox-clear { margin: 0; padding: 0; border: 0; background: none; box-shadow: none; font: 500 13px/18px ${PLEXF}; cursor: pointer; }
${TBL} .td-inbox-clear { color: #166534; }
${TBL} .td-note.is-new { background-color: #f1f8f3; }
${TBL} .td-note.is-new:is(:hover, :focus-visible) { background-color: #e6f2ea; }
${TBL} .td-note.is-new .td-note-line b::before { background: #166534; }
${TBA} .td-note-text { margin: 0; font-size: 13px; line-height: 18px; font-weight: 400; }
${TBL} .td-note-text { color: #69707c; }
${TBL} .td-note.is-failing .td-note-av { background: #fdecea; color: #b42318; }
${TBA} .td-inbox-empty { margin: 0; padding: 14px 18px 16px; font-size: 14px; line-height: 20px; font-weight: 400; }
${TBL} .td-inbox-empty { color: #69707c; }
${TBA} .td-note-task { display: block; min-width: 0; margin: 0; font-size: 14px; line-height: 20px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
${TBA} .td-note-task > * { display: inline; font-size: 14px; font-weight: 500; }
${TBL} .td-note-task, ${TBL} .td-note-task > * { color: #16181d; }
${TBA} .td-note-side { margin: 0; font-size: 12px; line-height: 18px; font-weight: 400; white-space: nowrap; }
${TBL} .td-note-side, ${TBL} .td-note-when { color: #69707c; }
${TBA} .td-inbox > button:not(.td-note), ${TBA} .td-inbox > a { display: block; width: auto; margin: 0; padding: 12px 18px 14px; border: 0; border-radius: 0; background: none; box-shadow: none; font-size: 14px; line-height: 20px; font-weight: 500; text-align: left; text-decoration: none; }
${TBL} .td-inbox > button:not(.td-note), ${TBL} .td-inbox > a { color: #166534; }
/* W4, what the board leaves out: the count beside the title, Mark all as read in green, a new one marked by the canvas's green dot
   on a white row, the student and the task joined by a plain dot, a quoted update in grey, a warning's initials in pale red. */
${TBA} .td-inbox-head h2 { display: flex; align-items: center; gap: 8px; }
${TBA} .td-inbox-count { display: inline-block; min-width: 20px; height: 20px; margin: 0; padding: 0 6px; box-sizing: border-box; border-radius: 10px; font: 600 12px/20px ${PLEXF}; text-align: center; letter-spacing: 0; }
${TBL} .td-inbox-count { background: #b42318; color: #fff; }
${TBA} .td-inbox-clear { margin: 0; padding: 0; border: 0; background: none; box-shadow: none; font: 500 14px/20px ${PLEXF}; letter-spacing: 0; text-decoration: none; }
${TBL} .td-inbox-clear, ${TBL} .td-inbox-clear:hover { color: #166534; background: none; }
${TBA} .td-inbox-clear:hover { text-decoration: underline; }
${TBA} .td-note.is-new, ${TBA} .td-note.is-new:hover { border-radius: 0; }
${TBL} .td-note.is-new { background-color: #fff; border-bottom-color: #eef0f3; }
${TBL} .td-note.is-new:is(:hover, :focus-visible) { background-color: #f8f9fb; }
${TBA} .td-note.is-new .td-note-line b::before { content: ""; display: inline-block; width: 8px; height: 8px; margin: 0 6px 1px 0; border-radius: 4px; vertical-align: middle; }
${TBL} .td-note.is-new .td-note-line b::before { background: #166534; }
${TBA} .td-note-task .td-note-student::after { content: "\\00b7"; margin: 0 5px; font-weight: 500; }
${TBL} .td-note-task .td-note-student::after { color: #16181d; }
${TBA} .td-note-text { margin: 2px 0 0; font-size: 13px; line-height: 18px; font-weight: 400; }
${TBL} .td-note-text { color: #69707c; }
${TBL} .td-note.kind-reading.is-failing .td-note-av { background: #fdecea; color: #b42318; }
/* Four white tiles (two for a branch). */
${TT} .tda-tasks { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 0; }
${TT} .tda-tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin: 0; }
${TT} .tda-tiles.is-two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
${TT} .tda-tile { display: flex; flex-direction: column; align-items: flex-start; gap: 0; min-width: 0; height: auto; min-height: 0; margin: 0; padding: 14px 16px; border-radius: 12px; box-shadow: none; text-align: left; }
${TL} .tda-tile { background: #fff; border: 1px solid #e7e9ee; }
${TL} .tda-tile:hover { background: #f8f9fb; border-color: #e7e9ee; }
${TT} .tda-tile-k { display: block; margin: 0; padding: 0; font-size: 13px; line-height: 17px; font-weight: 500; }
${TT} .tda-tile-k::before { content: none; display: none; }
${TT} .tda-tile-n { display: block; margin: 6px 0 0; font-size: 28px; line-height: 1; font-weight: 600; }
${TT} .tda-tile-s { display: block; margin: 6px 0 0; font-size: 12px; line-height: 15px; font-weight: 400; }
${TL} .tda-tile-k { color: #3d434d; }
${TL} .tda-tile-n { color: #16181d; }
${TL} .tda-tile:is(.is-late, .is-miss) .tda-tile-n { color: #9a3412; }
${TL} .tda-tile-s { color: #69707c; }
/* Today, Later, Missing details: one segmented switch; the kinds as pills at the right. */
${TT} .tda-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px 16px; margin: 0; padding: 0; border: 0; }
${TT} .tda-seg { display: inline-flex; gap: 2px; margin: 0; padding: 4px; border: 0; border-radius: 12px; box-shadow: none; }
${TL} .tda-seg { background: #f0f2f5; }
${TT} .tda-view { position: relative; display: inline-flex; align-items: center; gap: 8px; height: 34px; min-height: 34px; margin: 0; padding: 0 14px; border: 0; border-radius: 9px; box-shadow: none; font-size: 14px; line-height: 20px; font-weight: 500; white-space: nowrap; }
${TT} .tda-view::after, ${TT} .tda-view::before { content: none; display: none; }
${TL} .tda-view { background: transparent; color: #3d434d; }
${TL} .tda-view:hover { background: rgba(255, 255, 255, .6); }
${TT} .tda-view[aria-selected="true"] { font-weight: 600; box-shadow: 0 1px 2px rgba(16, 24, 40, .14); }
${TL} .tda-view[aria-selected="true"], ${TL} .tda-view[aria-selected="true"]:hover { background: #fff; color: #16181d; }
${TT} .tda-view-n { margin: 0; padding: 0; background: none; font-size: 12px; line-height: 16px; font-weight: 500; }
${TL} .tda-view-n, ${TL} .tda-view[aria-selected="true"] .tda-view-n { color: #69707c; background: none; }
${TT} .tda-view .td-view-dot { position: static; display: inline-block; width: 6px; height: 6px; margin: 0; border-radius: 3px; }
${TL} .tda-view .td-view-dot { background: #b42318; }
${TT} .tda-pills { display: flex; flex-wrap: wrap; gap: 6px; margin: 0; }
${TT} .tda-pill { display: inline-flex; align-items: center; gap: 6px; height: 32px; min-height: 32px; margin: 0; padding: 0 12px; border-radius: 16px; box-shadow: none; font-size: 13px; line-height: 18px; font-weight: 500; white-space: nowrap; }
${TL} .tda-pill { background: #fff; color: #3d434d; border: 1px solid #e7e9ee; }
${TL} .tda-pill:hover { background: #f8f9fb; }
${TL} .tda-pill[aria-selected="true"], ${TL} .tda-pill[aria-selected="true"]:hover { background: #e6f2ea; color: #14532d; border-color: #166534; }
${TT} .tda-pill-n { margin: 0; padding: 0; background: none; font-size: 12px; font-weight: 500; }
${TL} .tda-pill-n { color: #69707c; background: none; }
${TL} .tda-pill[aria-selected="true"] .tda-pill-n { color: #14532d; }
/* Each group a white box; its heading is the box's head. */
${TT} .tda-group { margin: 0; padding: 0; border-radius: 12px; overflow: hidden; box-shadow: none; }
${TL} .tda-group { background: #fff; border: 1px solid #e7e9ee; }
${TT} .tda-group + .tda-group { margin-top: 0; }
${TT} .tda-gh, ${TT} .tda-gh.is-late { display: flex; align-items: center; min-height: 56px; box-sizing: border-box; margin: 0; padding: 0 20px; border: 0; border-bottom: 1px solid; font-size: 16px; line-height: 1.3; font-weight: 600; text-transform: none; letter-spacing: 0; }
${TL} .tda-gh, ${TL} .tda-gh.is-late { color: #16181d; border-bottom-color: #e7e9ee; background: #fff; }
${TT} .tda-panel { margin: 0; padding: 0; border: 0; border-radius: 0; box-shadow: none; background: none; }
/* A hairline between the rows (boards W1 to W3; Admin's rule hangs on .tdx-list inside its column, here the panel is the list). */
${TL} .tda-panel > .tdx + .tdx { border-top: 1px solid #eef0f3; }
${TEAM_ROWS}
/* App and Mock QA of 7 Dec 2026, boards W1 to W3: rows at the board's height (line-height normal), the chevron as drawn, the opened
   Missing details row square at its head with a white box rounded 10px. */
${TT} .tda-panel :is(.tdx-name-line, .tdx-name, .tdx-task, .tdx-meta) { line-height: normal; }
${TT} .tda-panel .tdx-main { line-height: normal; }
${TT} .tda-panel .tdx-task + .tdx-meta, ${TT} .tda-panel .tdx-meta { display: block; margin: 2px 0 0; }
${TL} .tda-panel .tdx-chev::before { border-color: #69707c; }
${TT} .tda-panel .tdx-chev::before { width: 6.5px; height: 6.5px; border-width: 1.4px; }
${TT} .tda-panel .tdx-miss.is-open > .tdx-head { border-radius: 0; }
${TT} .tda-panel .tdx-miss > .tdx-body { border-radius: 10px; }
/* Rows: the "Something new" dot on the initials; the hint under the Waiting pill; Missing details' count as an orange pill. */
${TT} .tda-panel .tdx-new { position: static; display: inline-block; flex: none; width: 8px; height: 8px; margin: 0 2px 0 0; border: 0; border-radius: 4px; }
${TL} .tda-panel .tdx-new { background: #166534; }
${TT} .tda-panel .tdy-side { grid-column: 3; display: flex; flex-direction: column; align-items: flex-end; gap: 4px; margin: 0; }
${TT} .tda-panel .tdy-side .tdx-age { grid-column: auto; }
${TT} .tda-panel .tdy-hint { margin: 0; font-size: 12px; line-height: 16px; font-weight: 400; }
${TL} .tda-panel .tdy-hint { color: #b42318; }
${TT} .tda-panel .tdy-misscount { grid-column: 3; justify-self: end; display: inline-flex; align-items: center; gap: 0; height: 22px; margin: 0; padding: 0 9px; border-radius: 11px; font-size: 12px; font-weight: 500; white-space: nowrap; }
${TT} .tda-panel .tdy-misscount::before { content: none; display: none; }
${TL} .tda-panel .tdy-misscount { background: #fdeee3; color: #9a3412; }
${TL} .tda-panel .tdx-miss.is-open > .tdx-head, ${TL} .tda-panel .tdx-miss.is-open > .tdx-head:hover { background: #fbfcfd; }
${TL} .tda-panel .tdx-miss.is-open { background: #fbfcfd; }
/* The opened task's details (the teams' own): two columns of label and value in a white box, Missing in red, Add in green. */
${TT} .tda-panel .tdy-details { margin: 0; padding: 14px 16px; border-radius: 10px; }
${TL} .tda-panel .tdy-details { background: #fff; }
${TT} .tda-panel .tdy-cols { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px 28px; margin: 0; }
${TT} .tda-panel .tdy-sec { margin: 0; padding: 0; border: 0; background: none; }
${TT} .tda-panel .tdy-sech { margin: 0 0 6px; font-size: 12px; line-height: 1.4; font-weight: 600; letter-spacing: .04em; text-transform: uppercase; }
${TL} .tda-panel .tdy-sech { color: #69707c; }
${TT} .tda-panel .tdy-dl { display: grid; grid-template-columns: 130px minmax(0, 1fr) auto; align-items: center; gap: 8px; min-height: 30px; margin: 0; padding: 0; border: 0; }
${TT} .tda-panel .tdy-l { font-size: 13px; line-height: 18px; font-weight: 400; }
${TT} .tda-panel .tdy-v { min-width: 0; font-size: 14px; line-height: 20px; font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
${TL} .tda-panel .tdy-l { color: #69707c; }
${TL} .tda-panel .tdy-v { color: #16181d; }
${TL} .tda-panel .tdy-v.tdy-miss { color: #b42318; }
${TT} .tda-panel .tdy-add { font-size: 13px; font-weight: 500; text-decoration: none; }
${TL} .tda-panel .tdy-add, ${TL} .tda-panel .tdy-add:hover { color: #166534; }
${TT} .tda-panel .tdy-add { display: inline-flex; align-items: center; height: auto; min-height: 0; margin: 0; padding: 0 4px; border: 0; border-radius: 6px; box-shadow: none; line-height: 20px; }
${TL} .tda-panel .tdy-add, ${TL} .tda-panel .tdy-add:hover { background: transparent; }
${TT} .tda-panel .tdy-cp { width: 28px; height: 28px; min-width: 28px; padding: 0; border: 0; border-radius: 8px; box-shadow: none; display: grid; place-items: center; }
${TL} .tda-panel .tdy-cp { background: transparent; color: #69707c; }
${TL} .tda-panel .tdy-cp:hover { background: #eef0f3; color: #16181d; }
${TT} .tda-panel .tdy-cp svg { width: 15px; height: 15px; }
/* Missing details opened: the things missing in a white box, Fix it as small buttons (the first one green). */
${TT} .tda-panel .tdx-miss .tdy-missbody { display: block; margin: 0 20px 12px 70px; padding: 0; border: 1px solid; border-radius: 10px; overflow: hidden; }
${TL} .tda-panel .tdx-miss .tdy-missbody { background: #fff; border-color: #e7e9ee; }
${TT} .tda-panel .tdx-miss .tdy-pr { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 0; margin: 0; padding: 10px 14px; border: 0; border-radius: 0; background: none; box-shadow: none; }
${L}${PT_TEAMS} body:not(#tt9) .tda-page .tda-panel .tdx-miss .tdy-pr + .tdy-pr { border-top: 1px solid #eef0f3; }
${TT} .tda-panel .tdx-miss .tdy-pr-text { margin: 0; font-size: 14px; line-height: 20px; font-weight: 500; }
${TL} .tda-panel .tdx-miss .tdy-pr-text { color: #16181d; }
${TT} .tda-panel .tdx-miss .btn { display: inline-flex; align-items: center; height: 32px; min-height: 32px; padding: 0 12px; border-radius: 8px; box-shadow: none; font-size: 13px; font-weight: 500; }
${TL} .tda-panel .tdx-miss .btn:not(.btn-primary) { background: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${TL} .tda-panel .tdx-miss .btn.btn-primary { background: #166534; color: #fff; border: 0; }
/* Nothing waiting: a white box, a green tick, a short title and the words. */
${TT} .tda-clear { display: flex; flex-direction: column; align-items: center; gap: 10px; margin: 0; padding: 44px 20px 48px; border-radius: 12px; box-shadow: none; text-align: center; }
${TL} .tda-clear { background: #fff; border: 1px solid #e7e9ee; }
${TT} .tda-clear-ring { display: grid; place-items: center; width: 44px; height: 44px; margin: 0; border: 0; border-radius: 50%; }
${TL} .tda-clear-ring { background: #e6f2ea; color: #14532d; }
${TT} .tda-clear-ring svg { display: none; }
${TT} .tda-clear-ring::before { content: ""; width: 22px; height: 22px; background: currentColor; -webkit-mask: ${CHECK_ICO} center / 22px 22px no-repeat; mask: ${CHECK_ICO} center / 22px 22px no-repeat; }
${TT} .tda-clear-title { margin: 0; font-size: 15px; line-height: 1.4; font-weight: 600; }
${TT} .tda-clear-line { margin: 0; font-size: 13px; line-height: 1.4; font-weight: 400; }
${TL} .tda-clear-title { color: #16181d; }
${TL} .tda-clear-line { color: #69707c; }
/* A branch's Assign a task: the canvas window (lines under the title and over the buttons), the student list, then who and what. */
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) { width: 560px; max-width: calc(100vw - 48px); margin: auto; padding: 0; border: 0; border-radius: 14px; box-shadow: 0 12px 40px rgba(16, 24, 40, .18); font-family: ${PLEXF}; letter-spacing: 0; overflow: hidden; }
${L}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) { background: #fff; color: #16181d; }
${L}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign)::backdrop { background: rgba(22, 24, 29, .32); }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) :is(h2, p, span, b, button, input, select, textarea, label, div) { font-family: ${PLEXF}; letter-spacing: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-head { display: flex; align-items: center; justify-content: space-between; margin: 0; padding: 18px 20px 14px; border-bottom: 1px solid #f0f2f5; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-head h2 { margin: 0; font-size: 18px; line-height: 1.3; font-weight: 600; color: #16181d; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-x { width: 36px; height: 36px; min-width: 36px; padding: 0; border: 0; border-radius: 10px; background: #f4f5f7; color: #3d434d; box-shadow: none; display: grid; place-items: center; font-size: 20px; line-height: 1; font-weight: 400; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-x:hover { background: #e4e7ec; color: #16181d; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-body { display: flex; flex-direction: column; gap: 16px; margin: 0; padding: 18px 20px; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box) .p-dialog-body { overflow: visible; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-find-ask { margin: 0 0 -8px; font-size: 13px; line-height: 18px; font-weight: 500; color: #3d434d; }
${A}${PT_TEAMS} body:not(#tt9):not(#tt8) dialog.p-dialog:has(.bt-find-box) input.bt-find-box { font-weight: 400; width: 100%; height: 42px; min-height: 42px; box-sizing: border-box; margin: 0; padding: 0 12px 0 36px; border-radius: 10px; border: 1px solid #e7e9ee; background: #fff ${SEARCH_ICO} no-repeat 12px center / 16px 16px; color: #16181d; font-size: 14px; box-shadow: none; }
${A}${PT_TEAMS} body:not(#tt9):not(#tt8) dialog.p-dialog:has(.bt-find-box) input.bt-find-box:focus { border-color: #166534; outline: 3px solid #e6f2ea; outline-offset: 0; }
${A}${PT_TEAMS} body:not(#tt9):not(#tt8) dialog.p-dialog:has(.bt-find-box) input.bt-find-box::placeholder { color: #69707c; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-find { display: flex; flex-direction: column; box-sizing: border-box; max-height: calc(6 * 52px + 8px); margin: 0 -8px; padding: 0 0 8px; overflow-y: auto; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-find-row { display: flex; flex: none; align-items: center; gap: 12px; width: 100%; height: 52px; min-height: 52px; box-sizing: border-box; margin: 0; padding: 8px; border: 0; border-radius: 10px; background: #fff; box-shadow: none; text-align: left; color: #16181d; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) :is(.bt-find-row:is(:hover, :focus-visible), .bt-find-row:first-child) { background: #f4f5f7; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-av { width: 32px; height: 32px; min-width: 32px; border-radius: 50%; display: grid; place-items: center; background: #e6f2ea; color: #14532d; font-size: 12px; font-weight: 600; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-row-words { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-row-name { font-size: 14px; line-height: 18px; font-weight: 500; color: #16181d; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-about .bt-row-name { font-weight: 600; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-row-meta { font-size: 12px; line-height: 15px; font-weight: 400; color: #69707c; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-about { display: flex; align-items: center; gap: 12px; margin: 0; padding: 10px 12px; border: 0; border-radius: 10px; background: #f4f5f7; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .bt-change { margin-left: auto; padding: 1px 6px; border: 0; background: transparent; box-shadow: none; color: #166534; font-size: 14px; font-weight: 500; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-form { display: flex; flex-direction: column; align-items: stretch; gap: 16px; margin: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-form[hidden], ${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-field[hidden] { display: none; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-field { display: flex; flex-direction: column; gap: 6px; margin: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-label { margin: 0; font-size: 13px; line-height: 18px; font-weight: 500; color: #3d434d; text-transform: none; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-req { color: #b42318; font-weight: 500; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) :is(select, textarea) { width: 100%; box-sizing: border-box; margin: 0; border-radius: 10px; border: 1px solid #e7e9ee; background-color: #fff; color: #16181d; font-size: 14px; box-shadow: none; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) select { align-self: stretch; width: 100%; min-width: 100%; height: 40px; min-height: 40px; padding: 0 36px 0 12px; -webkit-appearance: none; appearance: none; background-image: ${DOWN_ICO}; background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) textarea { padding: 9px 12px; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) :is(select, textarea):focus { border-color: #166534; outline: 3px solid #e6f2ea; outline-offset: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .td-tag-pick { display: flex; flex-wrap: wrap; gap: 8px; margin: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .td-tag { display: inline-flex; align-items: center; height: 36px; min-height: 36px; margin: 0; padding: 0 14px; border-radius: 8px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; box-shadow: none; font-size: 13px; line-height: 18px; font-weight: 500; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .td-tag::before { content: none; display: none; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .td-tag:hover { background: #f8f9fb; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .td-tag[aria-checked="true"] { background: #e6f2ea; color: #14532d; border-color: transparent; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-msg:empty, ${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-goes:empty { display: none; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-foot { display: flex; justify-content: flex-end; gap: 8px; margin: 0 -20px -18px; padding: 14px 20px 18px; border-top: 1px solid #f0f2f5; }
/* Assign a task scrolls once a kind with many questions is chosen (Application: university, intake, level, place, course): its row of
   buttons stuck at bottom 0 sat 18px above the window's edge (the body's padding), and the questions showed through that band under
   the buttons (fresh eyes, 8 Dec 2026). Stuck at -18px, with the margin that cancels the padding, it sits on the window's edge. */
${A}${PT_TEAMS} body:not(#tt9):not(#tt8) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-body > .p-dialog-foot:last-child { bottom: -18px !important; margin-bottom: -18px !important; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-foot .btn { display: inline-flex; align-items: center; height: 40px; min-height: 40px; padding: 0 16px; border-radius: 10px; box-shadow: none; font-size: 14px; font-weight: 500; white-space: nowrap; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-foot .btn:not(.btn-primary) { background: #fff; color: #16181d; border: 1px solid #e7e9ee; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-foot .btn.btn-primary { background: #166534; color: #fff; border: 0; }
${A}${PT_TEAMS} body:not(#tt9) dialog.p-dialog:has(.bt-find-box, .bt-about, .p-assign) .p-dialog-foot .btn.btn-primary:hover { background: #14532d; }
/* Narrower windows (browser zoom in): the tiles go two by two and the search box gives way, nothing spills sideways. */
@media (max-width: 1180px) {
${TT} .tda-tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
${TT} .tda-search input.td-search-input { width: 240px; }
}
`;

// 🔴 CSS CHANGED (2026-12-07): the empty, loading and error states of every page in the canvas look | from: Chrome's pale blue
// skeleton bars (#d3e3fd), Today's first drawing on Chrome's #f8fafd page with a shadowed card (before it knows whose Today it is, and
// when it cannot load), All Students' "No students match" in Roboto with an emoji, Events' "Nothing matches" in Google Sans, and a few
// Chrome greys (#444746, #1f1f1f, #f8fafd) left on Partners, Events, Activity and All Students | to: the canvas greys (#f0f2f5 bars, ink
// #16181d, words #3d434d and #69707c), IBM Plex Sans, white pages and white boxes with a #e7e9ee hairline, a calm line in place of an
// emoji | why: the overseer's QA of 7 Dec ("every page and list when it has nothing to show ... in the canvas look"). Words unchanged.

// 🔴 CSS CHANGED (2026-12-07): every window, pop-up, date picker, message and small menu not yet drawn for its own page | from: the
// Chrome look (Google Sans and Roboto, Chrome's blue, 28px corners, pill buttons, grey rings) | to: the canvas look of the windows
// already approved (answer 56, boards W1 to W4; Partners' windows, the Simple card's question box): IBM Plex Sans, ink #16181d, greys
// #3d434d and #69707c, hairline #e7e9ee, the green #166534 / #14532d / #e6f2ea, 10px corners, 40px fields and buttons | why: the
// owner, 7 Dec 2026: "every pop-up, every section, every corner must be in the new design, for every team". A window that has its own
// rules (the card's, Partners', Events', Interview guidelines', the Follow-up Team's) keeps them: those are more specific. The Mock
// Team's own pages (Bookings, Interview guidelines) are left to their own session.
const WD = 'body:not(.p-student):not(:has(main.bkg-page, main.ig-page))';
const HAND_WINDOWS = `
/* The windows (dialog.p-dialog): white, 14px corners, a soft shadow, IBM Plex, a hairline under the title and over the buttons. */
${L} ${WD} dialog.p-dialog { border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16, 24, 40, .18), 0 2px 8px rgba(16, 24, 40, .08); outline: 0; }
${L} ${WD} dialog.p-dialog::backdrop { background: rgba(22, 24, 29, .32); }
/* A long window (Edit profile, Payment, Mock) keeps its buttons in sight at the foot while its body scrolls (the owner, 7 Dec 2026,
   answer 62): the row of buttons sticks to the bottom of the scrolling body, white, over what scrolls under it. */
${A} ${WD} dialog.p-dialog .p-dialog-body .p-dialog-foot { position: sticky !important; bottom: 0 !important; z-index: 2; background: #fff !important; }
/* The row of buttons reaches the window's bottom edge with a margin of -24px over the body's 24px padding (theme.css); stuck at
   bottom 0 it then sat 24px higher than its place and covered the line above it, a window's red mistake line (Add a partner, New
   event or campaign: Save seemed to do nothing; the error-states review of 7 Dec 2026). Stuck at -24px it sits in its place. */
${A} ${WD} dialog.p-dialog .p-dialog-body > .p-dialog-foot:last-child { bottom: -24px !important; margin-bottom: -24px !important; }
${L} ${WD} dialog.p-dialog :is(h2, h3, p, span, b, a, button, input, select, textarea, label, div, li, small, td, th) { font-family: ${PLEX_F}; letter-spacing: 0; }
${L} ${WD} dialog.p-dialog .p-dialog-head { border-bottom: 1px solid #f0f2f5; background: #fff; }
${L} ${WD} dialog.p-dialog .p-dialog-head h2 { font-size: 18px; line-height: 1.3; font-weight: 600; color: #16181d; }
${L} ${WD} dialog.p-dialog .p-dialog-head .td-done-task { color: #3d434d; }
${L} ${WD} dialog.p-dialog .p-x { border: 0; border-radius: 10px; background: #f0f2f5; color: #3d434d; box-shadow: none; }
${L} ${WD} dialog.p-dialog .p-x:hover { background: #e4e7ec; color: #16181d; }
${L} ${WD} dialog.p-dialog .p-label { font-size: 13px; font-weight: 500; color: #3d434d; text-transform: none; }
${L} ${WD} dialog.p-dialog :is(.p-muted, .p-goes, .p-hint, small) { color: #69707c; }
${L} ${WD} dialog.p-dialog .p-req { color: #b42318; }
${L} ${WD} dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]):not([type="file"]):not([type="range"]), select, textarea) { min-height: 40px; box-sizing: border-box; border: 1px solid #e7e9ee; border-radius: 10px; background-color: #fff; color: #16181d; box-shadow: none; font-size: 14px; font-weight: 400; }
${L} ${WD} dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea)::placeholder { color: #69707c; opacity: 1; }
${L} ${WD} dialog.p-dialog :is(input:not([type="checkbox"]):not([type="radio"]), select, textarea):is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${L} ${WD} dialog.p-dialog :is(input[type="checkbox"], input[type="radio"]) { accent-color: #166534; }
${L} ${WD} dialog.p-dialog select:not([multiple]) { appearance: none; -webkit-appearance: none; padding-right: 36px; background-image: ${DOWN_ICO}; background-repeat: no-repeat; background-position: right 12px center; background-size: 16px 16px; }
${L} ${WD} dialog.p-dialog .p-dialog-foot { border-top: 1px solid #f0f2f5; background: #fff; }
/* Night review of 7 Dec 2026: the line over the buttons ran from the body's padding (inset 16 to 20px each side, the buttons' block
   floating over a 24px white shadow) on Today's windows, Partners' and every other window drawn here. The canvas (boards X1, H3) draws it
   edge to edge: the footer reaches both sides and the bottom, 14px 20px 18px inside, as the student card's windows. */
${L} ${WD} dialog.p-dialog:not(:has(.ev-win)) .p-dialog-body:has(> .p-dialog-foot) { padding-right: 20px; padding-bottom: 24px; padding-left: 20px; }
${L} ${WD} dialog.p-dialog:not(:has(.ev-win)) .p-dialog-body > .p-dialog-foot { margin: 12px -20px -24px; padding: 14px 20px 18px; box-shadow: none; }
/* Night review of 7 Dec 2026: Today's "Edit the task" (Admin, the Manager, every team) still drew its "What is it about?" choices as
   Chrome chips, the chosen one Chrome blue (#d3e3fd). The canvas's choices (board H3), as on the card's Assign a task. */
${L} ${WD} dialog.p-dialog .td-tag-pick { display: flex; flex-wrap: wrap; gap: 8px; }
${L} ${WD} dialog.p-dialog .td-tag-pick .td-tag { display: inline-flex; align-items: center; height: 36px; min-height: 36px; margin: 0; padding: 0 14px; border-radius: 8px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; box-shadow: none; font-size: 13px; line-height: 18px; font-weight: 500; }
${L} ${WD} dialog.p-dialog .td-tag-pick .td-tag::before { content: none; display: none; }
${L} ${WD} dialog.p-dialog .td-tag-pick .td-tag:hover { background: #f8f9fb; }
${L} ${WD} dialog.p-dialog .td-tag-pick .td-tag[aria-checked="true"] { background: #e6f2ea; color: #14532d; border-color: transparent; }
${L} ${WD} dialog.p-dialog .btn.btn { min-height: 40px; padding: 0 16px; border-radius: 10px; border: 1px solid #e7e9ee; background: #fff; color: #16181d; font-size: 14px; font-weight: 500; box-shadow: none; outline-color: #166534; }
${L} ${WD} dialog.p-dialog .btn.btn:hover:not(:disabled) { background: #f4f5f7; color: #16181d; }
${L} ${WD} dialog.p-dialog .btn.btn.btn-primary { border-color: #166534; background: #166534; color: #fff; }
${L} ${WD} dialog.p-dialog .btn.btn.btn-primary:hover:not(:disabled) { border-color: #14532d; background: #14532d; color: #fff; }
${L} ${WD} dialog.p-dialog .btn.btn.btn-danger { color: #b42318; }
${L} ${WD} dialog.p-dialog .btn.btn:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* The answers in a "Mark as done?" window (Application submitted, NOC received, Joined ...): small choices, not pills. */
${L} ${WD} dialog.p-dialog :is(.td-answer, .td-prio) { min-height: 36px; padding: 0 14px; border: 1px solid #e7e9ee; border-radius: 8px; background: #fff; color: #16181d; font-size: 13px; font-weight: 500; box-shadow: none; }
${L} ${WD} dialog.p-dialog :is(.td-answer, .td-prio):hover { background: #f4f5f7; }
${L} ${WD} dialog.p-dialog :is(.td-answer, .td-prio):is([aria-pressed="true"], .on, .is-on) { border-color: #166534; background: #e6f2ea; color: #14532d; }
/* The question boxes (Are you sure? ...): as on the Simple card. */
${L} body:not(.nc-page) dialog.ui-dialog { padding: 0; border: 0; border-radius: 14px; background: #fff; color: #16181d; box-shadow: 0 12px 40px rgba(16, 24, 40, .18), 0 2px 8px rgba(16, 24, 40, .08); }
${L} body:not(.nc-page) dialog.ui-dialog::backdrop { background: rgba(22, 24, 29, .32); }
${L} body:not(.nc-page) dialog.ui-dialog :is(form, h2, p, button) { font-family: ${PLEX_F}; letter-spacing: 0; }
${L} body:not(.nc-page) dialog.ui-dialog h2 { font-size: 18px; line-height: 1.3; font-weight: 600; color: #16181d; }
${L} body:not(.nc-page) dialog.ui-dialog p { font-size: 14px; line-height: 1.5; font-weight: 400; color: #3d434d; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button { height: 40px; min-height: 0; padding: 0 16px; border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; color: #16181d; box-shadow: none; font-size: 14px; font-weight: 500; text-transform: none; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button:not(.ui-ok):hover { background: #f4f5f7; color: #16181d; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button.ui-ok { border-color: #166534; background: #166534; color: #fff; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button.ui-ok:hover { border-color: #14532d; background: #14532d; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button.ui-ok.danger { border-color: #b42318; background: #b42318; color: #fff; }
${L} body:not(.nc-page) dialog.ui-dialog .ui-actions button:focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
/* Night 7 regression sweep (7 Dec 2026): every question box (Restore this backup?, Clear all saved activity?, Remove this task? ...) has
   the line under its title and the line over its buttons, edge to edge, as every window in the canvas look (G2, X3, Mark as done).
   Seven ids so it wins over the page sheets' own question rules (canvas-activity/users/incentive.css, simple-card.css: six ids). */
${L} body dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6) { padding: 0 !important; }
${L} body dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6) form { margin: 0 !important; padding: 0 !important; }
${L} body dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6) h2 { margin: 0 !important; padding: 18px 20px 14px !important; border-bottom: 1px solid #f0f2f5 !important; }
${L} body dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6) p { margin: 0 !important; padding: 16px 20px 0 !important; }
${L} body dialog.ui-dialog:not(#uq0):not(#uq1):not(#uq2):not(#uq3):not(#uq4):not(#uq5):not(#uq6) .ui-actions { margin: 18px 0 0 !important; padding: 14px 20px 18px !important; border-top: 1px solid #f0f2f5 !important; }
/* The date picker, on every page and in every window. */
${L} body .sr360-cal { border: 1px solid #e7e9ee; border-radius: 12px; background: #fff; color: #16181d; box-shadow: 0 12px 32px rgba(16, 24, 40, .14); }
${L} body .sr360-cal :is(button, span, div) { font-family: ${PLEX_F}; letter-spacing: 0; }
${L} body .sr360-cal .sr360-cal-title { color: #16181d; }
${L} body .sr360-cal :is(.sr360-cal-title span, .sr360-cal-title svg, .sr360-cal-years-link, .sr360-cal-nav button, .sr360-cal-foot button) { color: #14532d; }
${L} body .sr360-cal .sr360-cal-foot button { border-radius: 8px; box-shadow: none; }
${L} body .sr360-cal :is(.sr360-cal-nav button, .sr360-cal-foot button):hover { background: #e6f2ea; }
${L} body .sr360-cal .sr360-cal-week > span { color: #69707c; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell) { border-radius: 8px; color: #16181d; box-shadow: none; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell):disabled { color: #b4b9c2; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell).is-today { color: #14532d; box-shadow: inset 0 0 0 1px #166534; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell).is-on { background: #166534; color: #fff; box-shadow: none; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell):hover:not(:disabled):not(.is-on) { background: #e6f2ea; color: #14532d; }
${L} body .sr360-cal :is(.sr360-cal-day, .sr360-cal-cell, button):focus-visible { outline: 2px solid #166534; outline-offset: 1px; }
/* The messages at the bottom (Saved, Note removed ...): ink, IBM Plex, 10px corners, the canvas's shadow. */
${L} body .ui-toast { border: 0; border-radius: 10px; background: #16181d; color: #fff; box-shadow: 0 12px 32px rgba(16, 24, 40, .24); font-family: ${PLEX_F}; letter-spacing: 0; }
${L} body .ui-toast :is(.ui-toast-text, button) { font-family: ${PLEX_F}; letter-spacing: 0; }
${L} body .ui-toast .ui-toast-text { color: #fff; font-size: 13px; font-weight: 400; }
${L} body .ui-toast .ui-toast-action { border: 0; background: transparent; color: #86d3a0; box-shadow: none; font-weight: 500; }
/* Night review of 7 Dec 2026: the action of a message ("Undo", "Open") stayed Chrome's light blue #a8c7fa on every page: an older rule
   (body:not(#qa10):not(#qa11)) outweighed the one above. The canvas green on the dark message, for every team. */
${L} body:not(#qa10):not(#qa11):not(#qa12) .ui-toast .btn.ui-toast-action { color: #86d3a0; }
${L} body:not(#qa10):not(#qa11):not(#qa12) .ui-toast .btn.ui-toast-action:hover { background: rgba(134, 211, 160, .14); }
${L} body .ui-toast button:not(.ui-toast-action) { background: transparent; color: #b4b9c2; }
${L} body .ui-toast button:hover { background: rgba(255, 255, 255, .1); color: #fff; }
/* Small menus ("...", a task's menu) and a column's filter: the canvas's shadow, green focus; the file box without Chrome's grey ring. */
${L} body :is(.lg-menu, .td-menu) { border: 1px solid #e7e9ee; border-radius: 10px; background: #fff; box-shadow: 0 12px 32px rgba(16, 24, 40, .14); }
${L} body :is(.lg-menu, .td-menu) :is(button, a) { font-family: ${PLEX_F}; letter-spacing: 0; color: #16181d; }
${L} body .td-menu .td-menu-item.danger { color: #b42318; } /* Remove the task in red, as every remove (night review C) */
${L} body .filter-menu-search > input { border: 1px solid #e7e9ee; border-radius: 10px; box-shadow: none; color: #16181d; font-family: ${PLEX_F}; }
${L} body .filter-menu-search > input:is(:focus, :focus-visible) { border-color: #166534; outline: 0; box-shadow: 0 0 0 3px #e6f2ea; }
${L} body label.filter-menu-item > input { accent-color: #166534; }
${L} body input[type="file"] { box-shadow: none; border: 1px dashed #c4c9d2; border-radius: 10px; background: #fbfcfd; color: #3d434d; font-family: ${PLEX_F}; }
/* Partners' side panel: its quiet lines in the canvas greys. */
${L} body :is(.pu-saved, .pu-hint) { color: #69707c; }
${L} body .pu-sub-head { color: #16181d; }
${L} body dialog.p-dialog small.ev-conv { color: #69707c; }
/* The Dashboard's list of students in a window, and Universities' All filters and Start month: their words in the canvas ink and greys. */
${L} body dialog a.ov-person :is(.p-avatar, .ov-person-stage) { color: #3d434d; }
${L} body .us-modal-head h2 { color: #16181d; }
${L} body .us-pop .us-pop-title { color: #69707c; }
`;

const HAND_STATES = `
${L} { --ui-skeleton-a: #f0f2f5; --ui-skeleton-b: #f8f9fa; }
/* Today before its answer arrives, and when it cannot load: a white page, the box white with a hairline, the words calm. */
${L}:has(body .niec-header[data-page="today"]), ${L} body:has(.niec-header[data-page="today"]), ${L} body:has(.niec-header[data-page="today"]) main.p-page { background: #fff; }
${A} body:has(.niec-header[data-page="today"]) main.p-page > #view > .p-card { margin: 28px 0 0; padding: 16px 20px; border-radius: 12px; box-shadow: none; font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 14px; line-height: 20px; font-weight: 400; }
${L} body:has(.niec-header[data-page="today"]) main.p-page > #view > .p-card { background: #fff; border: 1px solid #e7e9ee; color: #3d434d; }
/* "Nothing found" boxes (All Students' search with no result, Universities): IBM Plex, the title in ink, the line in grey, no emoji. */
${A} body .ui-empty, ${A} body .ui-empty :is(strong, span) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${A} body .ui-empty .ui-empty-icon { display: none; }
${A} body .ui-empty strong { font-size: 15px; line-height: 19px; font-weight: 600; }
${A} body .ui-empty .ui-empty-text { font-size: 13px; line-height: 17px; font-weight: 400; }
${L} body .ui-empty strong { color: #16181d; }
${L} body .ui-empty, ${L} body .ui-empty .ui-empty-text { color: #69707c; }
/* Events: "Nothing matches" in IBM Plex and the canvas greys; an applied share in grey. */
${A} body .ev-page .ev-empty :is(b, p) { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; letter-spacing: 0; }
${L} body .ev-page .ev-empty b { color: #16181d; }
${L} body .ev-page :is(.ev-empty p, .ev-appl > span) { color: #69707c; }
/* Partners: a row's second words, "Not entered yet" and the main contact's name in the canvas greys and ink. */
${L} body main.bp-page :is(.bp-num-cell small, .pl-login-none, .bp-more) { color: #69707c; }
${L} body main.bp-page .bp-strong { color: #16181d; }
/* Activity: "Any date" in grey, the list's heading in ink. */
${L} body main.ac-page .p-date-text { color: #69707c; }
${L} body main.ac-page .card-head h2 { color: #16181d; }
/* All Students: a worked-out cell on the canvas's head grey (#fafbfc), not Chrome's blue-white; the heading's chevron grey. */
${L} body #main #sheet td.calculated:not(.editing):not(.in-range) { background-color: #fafbfc; }
${L} body #main #sheet thead th .filter-btn { color: #69707c; }
/* All Students' note in the corner ("All changes saved") grey, its "Could not load data" in the canvas red; Interview guidelines'
   "Loading…" grey. */
${L} body #main .save-status { color: #69707c; }
${L} body #main .save-status.error { color: #b42318; }
/* The teams' Today: a search with no task found, its line grey. A window's close button in IBM Plex (it only draws the ×). */
${L} body .td-search-n { color: #69707c; }
${A} body dialog .p-x { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; }
${A} body:has(.niec-header:is([data-page="guidelines"], [data-page="bookings"])) main #view > .p-muted { font-family: "IBM Plex Sans", "Segoe UI", system-ui, sans-serif; font-size: 14px; }
${L} body:has(.niec-header:is([data-page="guidelines"], [data-page="bookings"])) main #view > .p-muted { color: #69707c; }
`;

// 🔴 CSS CHANGED (2026-12-08): the focus ring of the Today views and kinds, the Users and Activity tabs and the Dashboard tabs | from: none
// (each was drawn with outline 0, so a person moving with Tab could not see where they were) | to: the canvas green ring, 2px, 2px off
// | why: the night review of 8 Dec 2026 (keyboard): "focus always visible: a green ring in the canvas look". Only on keyboard focus.
const HAND_FOCUS = `
${L} body :is(.tda-pill, .tda-view, .tabs > :is(button, a), .bd-tab, .bd-view):focus-visible { outline: 2px solid #166534; outline-offset: 2px; }
`;

// Answer 72 (10 Dec 2026): the commission structure by intake on a partner and its windows (scripts/chrome-commission.js).
const COMMISSION = require('./chrome-commission')({ L, A });

const LEAKS = /^(?:table|thead|tbody|tfoot|tr|td|th)\b/;
function scopeSel(sel, mark) {
  return splitTop(sel, ',').map((p) => {
    p = p.trim();
    if (!LEAKS.test(p)) return p;
    const bodyAt = /(^|[\s>+~])body(?![\w-])/.exec(p);
    if (bodyAt) { const at = bodyAt.index + bodyAt[1].length + 4; return `${p.slice(0, at)}:where(.${mark})${p.slice(at)}`; }
    const top = /^(html|:root)\S*/.exec(p);
    if (top) return top[0] === p ? p : `${top[0]} :where(body.${mark})${p.slice(top[0].length)}`;
    return `:where(body.${mark}) ${p}`;
  }).join(', ');
}
function scopeNodes(nodes, mark) {
  nodes.forEach((nd) => {
    if (nd.type === 'rule') nd.selector = scopeSel(nd.selector, mark);
    else if (nd.nodes && !/^@(-webkit-)?keyframes|^@font-face/.test(nd.prelude || '')) scopeNodes(nd.nodes, mark);
  });
  return nodes;
}

function buildChrome() {
  let body = '';
  D.FILES.forEach((f) => {
    const css = D.stripComments(fs.readFileSync(path.join(root, f), 'utf8'));
    const nodes = D.parseBlock(css);
    if (PAGE_ONLY[f]) scopeNodes(nodes, PAGE_ONLY[f]);
    body += `/* ---- ${f} ---- */\n${chromeNodes(nodes)}`;
  });
  D.HTML_WITH_STYLE.forEach((f) => {
    const html = fs.readFileSync(path.join(root, f), 'utf8');
    const blocks = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map((m) => m[1]).join('\n');
    const part = chromeNodes(D.parseBlock(D.stripComments(blocks)));
    if (part) body += `/* ---- ${f} (its own style block) ---- */\n${part}`;
  });
  return dropUnused(greenFocus(withLiveHand(HEAD + body + darkLayer() + boost(HAND) + boost(HAND2) + boost(HAND3) + boost(HAND4) + boost(HAND5) + boost(HAND6) + boost(HAND7) + boost(HAND8) + '\n' + LIVE_B + FIELDS.slice(1) + PLEX + boost(HAND9) + boost(HAND_IG) + boost(HAND_TODAY) + boost(EVENTS) + boost(HAND10) + boost(MENU_FIT) + boost(HAND_BOOKINGS) + boost(HAND_FOLLOWUP_WIN) + boost(HAND_TEAMS_TODAY) + boost(HAND_STATES) + boost(HAND_WINDOWS) + boost(CARD_WINDOWS) + boost(HAND_FOCUS) + boost(COMMISSION))));
}

// 🔴 CSS CHANGED (2026-12-11, speed): rules for parts no page has any more | from: every rule of every light file and every review
// round written into chrome.css, also those for parts since removed (the old card's tabs and journey line, the old finder, the Follow-up
// page, the student's own view ...): 1.9 MB that every page's browser read before it could draw | to: a selector that needs a class or
// id that no page, script or template of the portal has, and builds from no name it has (a written "lg-" + name, or name + "-chip"),
// can match nothing, so it is left out; a rule all of whose selectors are such is left out whole | why: the owner's line, each first
// visit spent seconds on the style sheets (11 Dec 2026). Nothing any page shows changes (test/css-slim.test.js: every page of every
// team the same to the pixel). A selector is only taken out of a list when it is of a form every browser reads (css-slim.js
// knownSelector), so a list a browser drops stays dropped.
const SLIM = require('../shared/css-slim');
const SOURCE_DIRS = ['student-details', 'shared', 'counselor-incentive', 'gateway'];
let corpusText = null;
function corpus() {
  if (corpusText !== null) return corpusText;
  const parts = [];
  const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((e) => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['node_modules', 'fonts', 'login-slides'].includes(e.name)) walk(p); } else if (/\.(js|html|json|svg)$/.test(e.name)) parts.push(fs.readFileSync(p, 'utf8'));
  });
  SOURCE_DIRS.forEach((d) => { if (fs.existsSync(path.join(root, d))) walk(path.join(root, d)); });
  corpusText = parts.join('\n');
  return corpusText;
}
let words = null;
function corpusWords() { // every word of the sources; the words just before a quote or ${; the words just after a quote or }
  if (words) return words;
  const text = corpus();
  const all = new Set(text.match(/[\w-]+/g));
  const ends = new Set(); const starts = new Set();
  for (const m of text.matchAll(/([\w-]*[-_])(?:['"`]|\$\{)/g)) for (let i = 0; i < m[1].length; i += 1) ends.add(m[1].slice(i));
  for (const m of text.matchAll(/['"`}]([\w-]+)/g)) starts.add(m[1]);
  words = { all, ends, starts };
  return words;
}
const aliveCache = new Map();
function nameUsed(name) {
  if (aliveCache.has(name)) return aliveCache.get(name);
  const { all, ends, starts } = corpusWords();
  let used = all.has(name) || corpus().includes(name);
  // A name a script builds: its start written just before a quote or ${ ("lg-" + kind, `lg-${kind}`), or its end just after a
  // quote or } (kind + "-chip", `${kind}-chip`).
  for (let i = 1; !used && i < name.length; i += 1) {
    if ((name[i - 1] === '-' || name[i - 1] === '_') && ends.has(name.slice(0, i))) used = true;
    if ((name[i] === '-' || name[i] === '_') && starts.has(name.slice(i))) used = true;
  }
  aliveCache.set(name, used);
  return used;
}
// The class and id names a selector needs (those outside any :not(), :is(), :where() or :has()).
function neededNames(sel) {
  const out = []; let depth = 0; let q = '';
  for (let i = 0; i < sel.length; i += 1) {
    const c = sel[i];
    if (q) { if (c === '\\') i += 1; else if (c === q) q = ''; continue; }
    if (c === '"' || c === "'") { q = c; continue; }
    if (c === '\\') return null; // an escaped name: not read here, the selector stays
    if (c === '(' || c === '[') depth += 1;
    else if (c === ')' || c === ']') depth -= 1;
    else if (depth === 0 && (c === '.' || c === '#')) { const m = /^[\w-]+/.exec(sel.slice(i + 1)); if (m) out.push(m[0]); }
  }
  return out;
}
const deadSelector = (sel) => { const names = neededNames(sel); return Boolean(names) && names.some((n) => !nameUsed(n)); };
function dropUnused(css) {
  let out = ''; let i = 0; const n = css.length;
  const skipTo = (from, stop) => { // the index of the first stop character outside comments, strings and brackets
    let depth = 0; let q = '';
    for (let j = from; j < n; j += 1) {
      const ch = css[j];
      if (q) { if (ch === '\\') j += 1; else if (ch === q) q = ''; continue; }
      if (ch === '/' && css[j + 1] === '*') { const e = css.indexOf('*/', j + 2); j = e < 0 ? n : e + 1; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(' || ch === '[') depth += 1; else if (ch === ')' || ch === ']') depth -= 1;
      else if (depth === 0 && stop.includes(ch)) return j;
    }
    return n;
  };
  const close = (open) => { // the index just after the } that closes the { at open
    let d = 1; let q = ''; let paren = 0; let k = open + 1;
    for (; k < n && d > 0; k += 1) {
      const ch = css[k];
      if (q) { if (ch === '\\') k += 1; else if (ch === q) q = ''; continue; }
      if (ch === '/' && css[k + 1] === '*') { const e = css.indexOf('*/', k + 2); k = e < 0 ? n : e + 1; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(') paren += 1; else if (ch === ')') paren -= 1;
      else if (paren <= 0 && ch === '{') d += 1; else if (paren <= 0 && ch === '}') d -= 1;
    }
    return k;
  };
  const walk = (start, end) => {
    let res = ''; i = start;
    while (i < end) {
      const j = skipTo(i, '{;}');
      if (j >= end || css[j] !== '{') { res += css.slice(i, Math.min(j + 1, end)); i = Math.min(j + 1, end); continue; }
      const prelude = css.slice(i, j);
      const k = close(j);
      const lead = /^(?:\s|\/\*[\s\S]*?\*\/)*/.exec(prelude)[0];
      const head = prelude.slice(lead.length);
      if (/^@(media|supports|container)\b/i.test(head)) {
        const inner = walk(j + 1, k - 1);
        i = k;
        res += /[{]/.test(inner) ? `${prelude}{${inner}}` : lead; // a block left with no rules goes too
        continue;
      }
      i = k;
      if (head.startsWith('@') || /\/\*/.test(head)) { res += css.slice(j - prelude.length, k); continue; }
      const sels = D.splitTop(head, ',');
      const dead = sels.map((x) => deadSelector(x.trim()));
      if (dead.every(Boolean)) { res += lead; continue; }
      if (dead.some(Boolean) && sels.every((x) => SLIM.knownSelector(x.trim()))) {
        const keep = sels.filter((x, m) => !dead[m]);
        res += lead + keep.map((x, m) => (m === 0 ? x.replace(/^\s+/, '') : x)).join(',') + css.slice(j, k);
        continue;
      }
      res += css.slice(j - prelude.length, k);
    }
    return res;
  };
  out = walk(0, n);
  return out;
}

// 🔴 CSS CHANGED (2026-12-08): the focus ring, on every page of every team (light) | from: Chrome's blue (#0b57d0, #2f6feb, Apple's
// #0071e3 and their pale rings) on the menu, the sheet's headings, the date boxes, the searches and many fields | to: the canvas green
// (#166534, its pale ring rgba(22, 101, 52, .18)) | why: the night review of 8 Dec 2026 (keyboard): "focus always visible: a green ring in
// the canvas look, never Chrome blue". Only rules about focus (:focus, :focus-visible, :focus-within) change, and only their blues; the
// dark look keeps its own rings (answer 44).
const FOCUS_BLUES = [
  [/#(?:0b57d0|2f6feb|0071e3)\b/gi, '#166534'],
  [/rgba\(\s*(?:11,\s*87,\s*208|0,\s*113,\s*227|47,\s*111,\s*235)\s*,/g, 'rgba(22, 101, 52,'],
];
function greenFocus(css) {
  return css.replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
    const bare = sel.replace(/\/\*[\s\S]*?\*\//g, '');
    if (!/:focus/.test(bare) || /(?<!:not\()\[data-theme="dark"\]/.test(bare)) return m;
    let out = body;
    FOCUS_BLUES.forEach(([re, to]) => { out = out.replace(re, to); });
    return out === body ? m : `${sel}{${out}}`;
  });
}

const fingerprint = (data) => crypto.createHash('sha1').update(data).digest('base64url').slice(0, 10);
const STAMP_RE = /const CHROME_VERSION = '[\w-]*'; \/\/ written by scripts\/build-chrome\.js/;
function chromeVersion(css = fs.readFileSync(path.join(root, 'shared', 'chrome.css'))) { return fingerprint(css); }
function stampHeader(headerJs, v) {
  if (!STAMP_RE.test(headerJs)) throw new Error('shared/header.js has no CHROME_VERSION line to update');
  return headerJs.replace(STAMP_RE, `const CHROME_VERSION = '${v}'; // written by scripts/build-chrome.js`);
}

module.exports = { buildChrome, dropUnused, nameUsed, neededNames, chromeVersion, stampHeader, STAMP_RE, mapColor, prefix };

if (require.main === module) {
  const css = buildChrome();
  fs.writeFileSync(path.join(root, 'shared', 'chrome.css'), css);
  const headerFile = path.join(root, 'shared', 'header.js');
  fs.writeFileSync(headerFile, stampHeader(fs.readFileSync(headerFile, 'utf8'), chromeVersion(Buffer.from(css))));
  console.log('shared/chrome.css written,', Math.round(css.length / 1024), 'KB; its fingerprint in shared/header.js is up to date');
}
