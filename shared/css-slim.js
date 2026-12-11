// Speed (11 Dec 2026): style sheets sent smaller, the same look to the pixel.
//
// chrome.css is written by scripts/build-chrome.js in layers: every light style file is written again for the Chrome look, then the
// hand-written rounds of each review follow, each made stronger (!important) than the one before. So the same selector often says the
// same thing two, three or five times, a later round overrules a value an earlier one set, and every rule is laid out over many lines.
// The browser has to read all of it (1.9 MB on All Students, before the page could be drawn). Here, as the server reads a style sheet,
// only what can never be seen is left out:
//
//   1. A declaration that a later one always overrules: the same selector (written the same), the same property, the same strength
//      (an !important one also overrules a plain one, wherever it stands), in the same place or in a place that holds whenever this one
//      does (a rule at the top overrules the same rule inside @media; never the other way round). The later one must be one every
//      browser reads: either word for word the same value, or a value of the simple kinds below (a number, a length, a colour, a
//      variable, a common keyword). A fallback such as "height: 100vh; height: 100dvh" is therefore kept.
//   2. A rule left with no declarations.
//   3. Two rules one after the other with the same selector are written as one; two rules one after the other with the same
//      declarations are written as one rule with both selectors (only when every selector is of a form every browser reads: one
//      selector the browser cannot read would make it drop the whole rule, the other selector too).
//   4. Spaces, line breaks and indents that mean nothing; a repeated selector in one list.
//
// Each rule keeps its selector exactly, so its weight (specificity) and the elements it reaches are the same, and the order of every
// rule that is left is the same, so every rule wins and loses against the others exactly as before. @font-face, @keyframes and anything
// else unusual is kept as written. Proof: test/css-slim.test.js (the computed style of every element of the main pages of every team,
// and full-page screenshots, the same before and after; the selector forms checked in Chromium).
'use strict';

const GROUP = /^@(media|supports|container|document)\b/i;

// Splits at a character found outside brackets, parentheses and quotes.
function splitTop(s, sep) {
  const parts = []; let depth = 0; let q = ''; let cur = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === '\\') { cur += s[i + 1] || ''; i += 1; } else if (ch === q) q = ''; continue; }
    if (ch === '\\') { cur += ch + (s[i + 1] || ''); i += 1; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

// Runs of white space become one space, outside quoted strings; nothing else changes.
function squeeze(s) {
  let out = ''; let q = ''; let sp = false;
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (q) { out += ch; if (ch === '\\') { out += s[i + 1] || ''; i += 1; } else if (ch === q) q = ''; continue; }
    if (ch === '\\') { if (sp) { out += ' '; sp = false; } out += ch + (s[i + 1] || ''); i += 1; continue; }
    if (ch === ' ' || ch === '\n' || ch === '\t' || ch === '\r' || ch === '\f') { sp = true; continue; }
    if (sp) { if (out) out += ' '; sp = false; }
    if (ch === '"' || ch === "'") q = ch;
    out += ch;
  }
  return out;
}
// Names this portal's style files use only to add weight inside :not() ("#cr0"): no element has such an id (test/css-slim.test.js
// checks every page, script and template), so ":not(#cr0)" matches every element and weighs one id. Three of them in a row,
// ":not(#cr0):not(#cr1):not(#cr2)", are written ":not(#cr0#cr1#cr2)": an element would need all three ids at once, which none has,
// so it too matches every element, and it weighs three ids, the same.
const PAD_ID = /^[a-z]{2}\d{1,2}$/;
const PAD_RUN = /(?::not\(#[a-z]{2}\d{1,2}\)){2,}/g;
function joinPads(sel) {
  return sel.replace(PAD_RUN, (run) => `:not(${run.slice(5, -1).split('):not(').join('')})`);
}
// A selector with its white space squeezed and none around a combinator or comma outside brackets: "a > b" is "a>b"; an attribute's
// value that is a plain name without its quotes ([data-theme="dark"] is [data-theme=dark], the same test); a run of weight-only ids as one.
function tidySelector(sel) {
  const s = joinPads(squeeze(sel.trim()).replace(/(\[\s*[\w-]+\s*[~|^$*]?=\s*)"(-?[_a-zA-Z][\w-]*)"(\s*\])/g, '$1$2$3'));
  let out = ''; let depth = 0; let q = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (q) { out += ch; if (ch === '\\') { out += s[i + 1] || ''; i += 1; } else if (ch === q) q = ''; continue; }
    if (ch === '\\') { out += ch + (s[i + 1] || ''); i += 1; continue; }
    if (ch === '"' || ch === "'") { q = ch; out += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (depth === 0 && (ch === '>' || ch === '+' || ch === '~')) { out = out.replace(/ $/, '') + ch; if (s[i + 1] === ' ') i += 1; continue; }
    out += ch;
  }
  return out;
}

// ---- reading a sheet --------------------------------------------------------------------------------------------------------
// Nodes: { t: 'rule', sels: [selector], decls: [{ prop, value, imp }] }, { t: 'group', pre: '@media ...', kids: [...] },
// { t: 'raw', text } for everything kept as written. Returns null when the sheet is not of a form read here (it is then sent as it is).
function parse(css) {
  const nodes = []; let i = 0; const n = css.length;
  while (i < n) {
    let depth = 0; let q = ''; let j = i;
    for (; j < n; j += 1) {
      const ch = css[j];
      if (q) { if (ch === '\\') j += 1; else if (ch === q) q = ''; continue; }
      if (ch === '\\') { j += 1; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(' || ch === '[') depth += 1;
      if (ch === ')' || ch === ']') depth -= 1;
      if ((ch === '{' || ch === ';' || ch === '}') && depth === 0) break;
    }
    if (j >= n) { if (css.slice(i).trim()) return null; break; }
    if (css[j] === '}') return null; // a closing brace with nothing open
    if (css[j] === ';') { // @import, @charset, @layer a, b;
      const text = css.slice(i, j + 1).trim();
      if (text !== ';') nodes.push({ t: 'raw', text });
      i = j + 1; continue;
    }
    const prelude = css.slice(i, j).trim();
    let d = 1; let k = j + 1; q = ''; let paren = 0;
    for (; k < n && d > 0; k += 1) {
      const ch = css[k];
      if (q) { if (ch === '\\') k += 1; else if (ch === q) q = ''; continue; }
      if (ch === '\\') { k += 1; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(') paren += 1; else if (ch === ')') paren -= 1;
      else if (paren <= 0 && ch === '{') d += 1; else if (paren <= 0 && ch === '}') d -= 1;
    }
    if (d > 0 || q) return null;
    const body = css.slice(j + 1, k - 1);
    i = k;
    if (GROUP.test(prelude)) {
      const kids = parse(body);
      if (!kids) return null;
      nodes.push({ t: 'group', pre: squeeze(prelude), kids });
    } else if (!prelude || prelude.startsWith('@') || /[{}]/.test(body.replace(/"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|\([^()]*\)/g, ''))) {
      nodes.push({ t: 'raw', text: `${prelude}{${body}}` });
    } else {
      const decls = parseDecls(body);
      if (!decls) nodes.push({ t: 'raw', text: `${prelude}{${body}}` });
      else nodes.push({ t: 'rule', sels: splitTop(prelude, ',').map(tidySelector), decls });
    }
  }
  return nodes;
}
// The declarations of a rule, or null when one is not of the plain form "property: value" (the rule is then kept as written).
function parseDecls(body) {
  const out = [];
  for (const part of splitTop(body, ';')) {
    if (!part.trim()) continue;
    const at = part.indexOf(':');
    if (at < 0) return null;
    const rawProp = part.slice(0, at).trim();
    if (!/^(--[\w-]+|-?[a-zA-Z][\w-]*)$/.test(rawProp)) return null;
    const custom = rawProp.startsWith('--');
    let value = part.slice(at + 1);
    let imp = false;
    const m = /!\s*important\s*$/i.exec(value);
    if (m) { imp = true; value = value.slice(0, m.index); }
    // A custom property keeps its value as written (only the ends trimmed); any other has its white space squeezed.
    value = custom ? value.trim() : squeeze(value.trim());
    if (!custom && !value) return null;
    out.push({ prop: custom ? rawProp : rawProp.toLowerCase(), value, imp });
  }
  return out;
}

// ---- forms every browser reads ----------------------------------------------------------------------------------------------
const PSEUDO_PLAIN = new Set(['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'disabled', 'enabled', 'checked',
  'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'only-of-type', 'empty', 'root', 'link', 'visited',
  'placeholder-shown', 'required', 'optional', 'invalid', 'valid', 'read-only', 'read-write', 'target', 'indeterminate', 'default',
  'any-link', 'in-range', 'out-of-range', 'autofill', 'defined', 'open', 'modal', 'popover-open', 'user-invalid', 'user-valid']);
const PSEUDO_LIST = new Set(['not', 'is', 'where', 'has']);
const NTH = new Set(['nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type']);
const ELEMENTS = new Set(['before', 'after', 'placeholder', 'selection', 'backdrop', 'marker', 'first-line', 'first-letter',
  'file-selector-button', '-webkit-scrollbar', '-webkit-scrollbar-thumb', '-webkit-scrollbar-track', '-webkit-scrollbar-corner',
  '-webkit-scrollbar-button', '-webkit-inner-spin-button', '-webkit-outer-spin-button', '-webkit-search-cancel-button',
  '-webkit-search-decoration', '-webkit-details-marker', '-webkit-calendar-picker-indicator', '-webkit-input-placeholder']);
const IDENT = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;
// Whether a selector is of a form every browser the office uses reads (Chrome, Edge, Safari): tags, classes, ids, attributes, the
// usual states, :not / :is / :where / :has of such selectors, and the usual pseudo-elements. Anything else is "not known".
function knownSelector(sel, inside = false) {
  const s = sel.trim();
  if (!s) return false;
  let i = 0; const n = s.length; let compounds = 0; let needCompound = true; let sawElement = false; let scrollbar = false;
  const ident = () => { const m = /^-?[_a-zA-Z][_a-zA-Z0-9-]*/.exec(s.slice(i)); if (!m) return null; i += m[0].length; return m[0]; };
  if (inside && /^[>+~]/.test(s)) { i = 1; while (s[i] === ' ') i += 1; } // :has(> .x)
  while (i < n) {
    const ch = s[i];
    if (ch === ' ' || ch === '>' || ch === '+' || ch === '~') {
      if (needCompound || sawElement) return false;
      let marks = 0;
      while (i < n && /[ >+~]/.test(s[i])) { if (s[i] !== ' ') marks += 1; i += 1; }
      if (marks > 1 || i >= n) return false;
      needCompound = true; continue;
    }
    if (sawElement && !(scrollbar && ch === ':' && /^:(hover|active)(?![\w-])/.test(s.slice(i)))) return false;
    if (ch === '*' && needCompound) { i += 1; needCompound = false; compounds += 1; continue; }
    if (/[a-zA-Z]/.test(ch) && needCompound) { if (!ident()) return false; needCompound = false; compounds += 1; continue; }
    if (ch === '.' || ch === '#') { i += 1; if (!ident()) return false; if (needCompound) compounds += 1; needCompound = false; continue; }
    if (ch === '[') {
      let j = i + 1; let q = '';
      for (; j < n; j += 1) { const c = s[j]; if (q) { if (c === '\\') { j += 1; continue; } if (c === q) q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === ']') break; if (c === '[') return false; }
      if (j >= n) return false;
      if (!/^\s*-?[_a-zA-Z][_a-zA-Z0-9-]*\s*(?:[~|^$*]?=\s*(?:"[^"\\]*"|'[^'\\]*'|-?[_a-zA-Z][_a-zA-Z0-9-]*)\s*(?:\s[iIsS])?\s*)?$/.test(s.slice(i + 1, j))) return false;
      i = j + 1; if (needCompound) compounds += 1; needCompound = false; continue;
    }
    if (ch === ':') {
      const element = s[i + 1] === ':';
      i += element ? 2 : 1;
      const name = ident();
      if (!name) return false;
      const lower = name.toLowerCase();
      let arg = null;
      if (s[i] === '(') {
        let d = 0; let j = i; let q = '';
        for (; j < n; j += 1) { const c = s[j]; if (q) { if (c === '\\') { j += 1; continue; } if (c === q) q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(') d += 1; else if (c === ')') { d -= 1; if (d === 0) break; } }
        if (j >= n) return false;
        arg = s.slice(i + 1, j); i = j + 1;
      }
      if (element) {
        if (inside || !ELEMENTS.has(lower) || arg !== null) return false;
        if (sawElement) return false;
        sawElement = true; scrollbar = lower.startsWith('-webkit-scrollbar');
        if (needCompound) compounds += 1;
        needCompound = false; continue;
      } else if (arg === null) {
        if (!PSEUDO_PLAIN.has(lower)) return false;
      } else if (NTH.has(lower)) {
        if (!/^\s*(?:odd|even|[+-]?\d*n?\s*(?:[+-]\s*\d+)?)\s*$/i.test(arg) || !arg.trim()) return false;
      } else if (PSEUDO_LIST.has(lower)) {
        const items = splitTop(arg, ',');
        if (!items.every((x) => knownSelector(x, lower === 'has'))) return false;
        if (lower !== 'has' && items.some((x) => /^\s*[>+~]/.test(x))) return false;
      } else return false;
      if (needCompound) compounds += 1;
      needCompound = false; continue;
    }
    return false;
  }
  return !needCompound && compounds > 0;
}

// A value every browser reads for any property that takes it: numbers and lengths, colours, variables, common keywords, and the
// functions of these. Used only to decide that a later declaration overrules an earlier one with a different value.
const SAFE_WORDS = new Set(['none', 'auto', 'inherit', 'initial', 'unset', 'normal', 'transparent', 'currentcolor', 'block', 'inline',
  'inline-block', 'flex', 'inline-flex', 'grid', 'inline-grid', 'contents', 'table', 'table-cell', 'table-row', 'list-item', 'hidden',
  'visible', 'scroll', 'solid', 'dashed', 'dotted', 'double', 'bold', 'bolder', 'lighter', 'italic', 'left', 'right', 'center', 'top',
  'bottom', 'middle', 'baseline', 'nowrap', 'wrap', 'pre', 'pre-wrap', 'pre-line', 'pointer', 'default', 'text', 'relative', 'absolute',
  'fixed', 'sticky', 'static', 'row', 'column', 'start', 'end', 'flex-start', 'flex-end', 'space-between', 'space-around', 'stretch',
  'ellipsis', 'clip', 'break-word', 'anywhere', 'uppercase', 'lowercase', 'capitalize', 'underline', 'both', 'ease', 'ease-in', 'ease-out',
  'ease-in-out', 'linear', 'border-box', 'content-box', 'padding-box', 'cover', 'contain', 'no-repeat', 'repeat', 'inset', 'collapse',
  'separate', 'all', 'sans-serif', 'serif', 'monospace', 'system-ui', 'not-allowed', 'move', 'grab', 'help', 'tabular-nums', 'white',
  'black', 'red', 'max-content', 'min-content', 'fit-content', 'break-all', 'keep-all', 'antialiased', 'grayscale', 'optimizelegibility',
  'x', 'y', 'mandatory', 'proximity', 'smooth', 'contain', 'isolate', 'thin', 'medium', 'thick', 'square', 'round', 'butt', 'manual',
  'outside', 'inside', 'disc', 'decimal', 'small', 'large', 'larger', 'smaller', 'opacity', 'transform', 'color', 'background',
  'background-color', 'border-color', 'box-shadow', 'width', 'height', 'max-height', 'grid-template-rows', 'dense', 'span',
  'ltr', 'rtl', 'nearest', 'balance']);
const SAFE_FUNCS = new Set(['var', 'calc', 'min', 'max', 'clamp', 'rgb', 'rgba', 'hsl', 'hsla', 'url', 'translate', 'translatex',
  'translatey', 'scale', 'rotate', 'repeat', 'minmax', 'linear-gradient', 'radial-gradient', 'cubic-bezier', 'blur']);
const UNITS = /^(px|em|rem|%|vh|vw|vmin|vmax|s|ms|deg|fr|ch|ex|pt|turn)?$/i;
function safeValue(v) {
  // strings and url("...") as wholes
  const t = v.replace(/"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, '"s"');
  const re = /\s*(?:([a-zA-Z-]+)\(|(\))|(,|\/)|(#[0-9a-fA-F]{3,8})\b|([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)([a-zA-Z%]*)|("s")|(--[\w-]+)|([+*-])(?=\s)|(-?[a-zA-Z][\w-]*))\s*/gy;
  let depth = 0; let m; let pos = 0;
  while (pos < t.length) {
    re.lastIndex = pos;
    m = re.exec(t);
    if (!m || m.index !== pos || m[0] === '') return false;
    pos = re.lastIndex;
    if (m[1] !== undefined) { if (!SAFE_FUNCS.has(m[1].toLowerCase())) return false; depth += 1; } else if (m[2]) { depth -= 1; if (depth < 0) return false; } else if (m[5] !== undefined) { if (!UNITS.test(m[6])) return false; } else if (m[8] !== undefined) { if (!depth) return false; } else if (m[10] !== undefined) { if (!SAFE_WORDS.has(m[10].toLowerCase())) return false; }
  }
  return depth === 0;
}

// ---- making it smaller -------------------------------------------------------------------------------------------------------
// Every rule with the chain of @media / @supports it stands in.
function flatten(nodes, ctx, out) {
  nodes.forEach((nd) => {
    if (nd.t === 'group') flatten(nd.kids, ctx.concat(nd.pre), out);
    else if (nd.t === 'rule') out.push({ nd, ctx });
  });
  return out;
}
const holdsWhenever = (outer, inner) => outer.length <= inner.length && outer.every((p, k) => p === inner[k]);

// 1. The declarations a later one (or an !important one) always overrules.
function dropOverruled(nodes, report) {
  const rules = flatten(nodes, [], []);
  const known = new Map(); // selector -> known form
  const isKnown = (s) => { if (!known.has(s)) known.set(s, knownSelector(s)); return known.get(s); };
  // selector + property -> [{ at (rule index), k (declaration index), value, imp, ctx }] in order
  const seen = new Map();
  rules.forEach((r, at) => {
    if (!r.nd.sels.every(isKnown)) return; // a rule a browser may drop is never trusted to overrule, nor overruled
    r.nd.decls.forEach((d, k) => r.nd.sels.forEach((s) => {
      const key = `${s}\u0000${d.prop}`;
      if (!seen.has(key)) seen.set(key, []);
      seen.get(key).push({ at, k, value: d.value, imp: d.imp, ctx: r.ctx });
    }));
  });
  const safe = new Map();
  const isSafe = (v) => { if (!safe.has(v)) safe.set(v, safeValue(v)); return safe.get(v); };
  const overrules = (later, d, ctx, prop) => {
    if (!holdsWhenever(later.ctx, ctx)) return false;
    if (later.value === d.value) return true;
    if (!isSafe(later.value) || !isSafe(d.value)) return false;
    if (report) report.add(`${prop}: ${later.value}`); // for the test: every such value read by the browser
    return true;
  };
  rules.forEach((r, at) => {
    if (!r.nd.sels.every(isKnown)) return;
    r.nd.decls = r.nd.decls.filter((d, k) => !r.nd.sels.every((s) => {
      const list = seen.get(`${s}\u0000${d.prop}`) || [];
      return list.some((o) => (o.at > at || (o.at === at && o.k > k) ? (o.imp || !d.imp) : (o.imp && !d.imp)) && overrules(o, d, r.ctx, d.prop));
    }));
  });
}

// 2 to 4, in one place: empty rules out, neighbours joined.
function join(nodes) {
  const out = [];
  nodes.forEach((nd) => {
    if (nd.t === 'group') {
      nd.kids = join(nd.kids);
      if (!nd.kids.length) return;
      const prev = out[out.length - 1];
      if (prev && prev.t === 'group' && prev.pre === nd.pre) { prev.kids = join(prev.kids.concat(nd.kids)); return; }
      out.push(nd); return;
    }
    if (nd.t !== 'rule') { out.push(nd); return; }
    if (!nd.decls.length) return;
    nd.sels = nd.sels.filter((s, i) => nd.sels.indexOf(s) === i);
    const prev = out[out.length - 1];
    if (prev && prev.t === 'rule') {
      const allKnown = prev.sels.every((s) => knownSelector(s)) && nd.sels.every((s) => knownSelector(s));
      if (prev.sels.join(',') === nd.sels.join(',')) { prev.decls = prev.decls.concat(nd.decls); return; }
      if (allKnown && declText(prev.decls) === declText(nd.decls)) { prev.sels = prev.sels.concat(nd.sels.filter((s) => !prev.sels.includes(s))); return; }
    }
    out.push(nd);
  });
  return out;
}
const declText = (decls) => decls.map((d) => `${d.prop}:${d.value}${d.imp ? '!important' : ''}`).join(';');
function write(nodes) {
  return nodes.map((nd) => {
    if (nd.t === 'raw') return nd.text;
    if (nd.t === 'group') return `${nd.pre}{${write(nd.kids)}}`;
    return `${nd.sels.join(',')}{${declText(nd.decls)}}`;
  }).join('');
}

// A style sheet (comments already taken out), smaller and drawing exactly the same; a sheet not of a form read here comes back as it is.
// report (optional, for the test): a Set that receives every "property: value" used to overrule a different value.
function slimCss(css, report) {
  const nodes = parse(css);
  if (!nodes) return css;
  dropOverruled(nodes, report);
  // Joining two neighbours can make a declaration overruled inside one rule ("a{x:1} a{x:2}"), so the two steps run twice.
  let tree = join(nodes);
  dropOverruled(tree, report);
  tree = join(tree);
  return write(tree);
}

module.exports = { PAD_ID, joinPads, slimCss, parse, write, knownSelector, safeValue, tidySelector, squeeze, splitTop };
