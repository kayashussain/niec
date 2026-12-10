// Version 1.5 (speed): style rules the browser can file, so it stops trying them on every element.
//
// The browser files each style rule under the last part of its selector: a class (.btn), a tag (button), an id or an attribute. When
// it styles an element it tries only the rules filed under that element's own classes, tag and id, plus every rule it could not file.
// A rule whose last part is a list, such as
//     html.app-chrome body :is(h1, h2, .btn, button, .p-tabs > *)
// cannot be filed, so it was tried on every element of every page, every time anything was drawn: about 170 such rules in chrome.css
// alone, and they made the Chrome look's pages take twice as long to style as the Apple look's.
//
// Here, when the server reads a style sheet, such a rule is written as one selector per name in the list, each of which the browser
// can file:
//     html.app-chrome body :where(h1):not(.sr360-pad), html.app-chrome body :where(h2):not(.sr360-pad), ...
// It matches exactly the same elements: ":is(a, b)" means "a or b", and a rule's selector list means the same. Each selector keeps
// exactly the weight (specificity) of the original, so every rule wins and loses against the others exactly as before: ":is()" weighs
// as much as the heaviest name in it; ":where(a)" weighs nothing, and the weight is put back with ":not()" of a name no element has
// (#sr360-pad, .sr360-pad, sr360-pad), which matches every element and weighs as much as the name. Only names in a short, known form
// (a tag, an id, a class, an attribute, the common states like :hover) are split; a part that does not split, a selector with a
// combinator inside the list (".tabs > *"), and anything else unusual is kept in its own list, as written. The source files are not
// changed: only what is sent to the browser. Nothing on any page looks different (checked element by element, test/css-buckets.test.js).
'use strict';

const PAD = 'sr360-pad';
// States and positions that take no argument, in the form every browser of the office knows.
const PLAIN_PSEUDO = new Set(['hover', 'focus', 'focus-visible', 'focus-within', 'active', 'disabled', 'enabled', 'checked',
  'first-child', 'last-child', 'only-child', 'first-of-type', 'last-of-type', 'only-of-type', 'empty', 'root', 'link', 'visited',
  'placeholder-shown', 'required', 'optional', 'invalid', 'valid', 'read-only', 'read-write', 'target', 'indeterminate', 'default', 'open']);
const NTH = new Set(['nth-child', 'nth-last-child', 'nth-of-type', 'nth-last-of-type']);
const IDENT = /^-?[_a-zA-Z][_a-zA-Z0-9-]*$/;

// Splits at a character found outside brackets, parentheses and quotes.
function splitTop(s, sep) {
  const parts = []; let depth = 0; let q = ''; let cur = '';
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i];
    if (q) { cur += ch; if (ch === q && s[i - 1] !== '\\') q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === sep && depth === 0) { parts.push(cur); cur = ''; continue; }
    cur += ch;
  }
  parts.push(cur);
  return parts;
}

// The simple parts of one compound selector ("button.btn:hover"), or null if it has a form not known here.
// Each part: { kind: 'type'|'universal'|'id'|'class'|'attr'|'pseudo'|'element', text, name, arg }
function simpleParts(compound) {
  const parts = []; let i = 0; const s = compound; const n = s.length;
  const ident = () => { let j = i; while (j < n && /[_a-zA-Z0-9-]/.test(s[j])) j += 1; const v = s.slice(i, j); i = j; return v; };
  if (s[0] === '*') { parts.push({ kind: 'universal', text: '*' }); i = 1; }
  else if (/[a-zA-Z]/.test(s[0] || '')) { const v = ident(); parts.push({ kind: 'type', text: v, name: v.toLowerCase() }); }
  while (i < n) {
    const ch = s[i];
    if (ch === '#' || ch === '.') {
      const start = i; i += 1; const v = ident();
      if (!IDENT.test(v)) return null;
      parts.push({ kind: ch === '#' ? 'id' : 'class', text: s.slice(start, i) });
    } else if (ch === '[') {
      let j = i + 1; let q = '';
      for (; j < n; j += 1) { const c = s[j]; if (q) { if (c === q && s[j - 1] !== '\\') q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === ']') break; if (c === '[') return null; }
      if (j >= n) return null;
      const inner = s.slice(i + 1, j);
      if (!/^\s*-?[_a-zA-Z][_a-zA-Z0-9-]*\s*(?:[~|^$*]?=\s*(?:"[^"\\]*"|'[^'\\]*'|-?[_a-zA-Z][_a-zA-Z0-9-]*)\s*(?:\s[iIsS])?\s*)?$/.test(inner)) return null;
      parts.push({ kind: 'attr', text: s.slice(i, j + 1) });
      i = j + 1;
    } else if (ch === ':') {
      const start = i;
      const element = s[i + 1] === ':';
      i += element ? 2 : 1;
      const name = ident().toLowerCase();
      if (!name) return null;
      let arg = null;
      if (s[i] === '(') {
        let d = 0; let j = i; let q = '';
        for (; j < n; j += 1) { const c = s[j]; if (q) { if (c === q && s[j - 1] !== '\\') q = ''; continue; } if (c === '"' || c === "'") { q = c; continue; } if (c === '(') d += 1; else if (c === ')') { d -= 1; if (d === 0) break; } }
        if (j >= n) return null;
        arg = s.slice(i + 1, j); i = j + 1;
      }
      parts.push({ kind: element ? 'element' : 'pseudo', text: s.slice(start, i), name, arg });
    } else return null;
  }
  return parts;
}

// Splits a complex selector into compounds and combinators: ["html.x", " ", "body", ">", ":is(a, b)"], or null.
function compounds(sel) {
  const out = []; let cur = ''; let depth = 0; let q = '';
  const flush = () => { if (cur) { out.push(cur); cur = ''; } };
  for (let i = 0; i < sel.length; i += 1) {
    const ch = sel[i];
    if (q) { cur += ch; if (ch === q && sel[i - 1] !== '\\') q = ''; continue; }
    if (ch === '"' || ch === "'") { q = ch; cur += ch; continue; }
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (depth === 0 && /[\s>+~]/.test(ch)) {
      flush();
      if (ch === '>' || ch === '+' || ch === '~') { if (out.length && /^[\s>+~]$/.test(out[out.length - 1])) out[out.length - 1] = ch; else out.push(ch); }
      else if (out.length && !/^[\s>+~]$/.test(out[out.length - 1])) out.push(' ');
      continue;
    }
    if (depth < 0) return null;
    cur += ch;
  }
  flush();
  if (q || depth) return null;
  return out.length && !/^[\s>+~]$/.test(out[out.length - 1]) ? out : null;
}

// Weight (specificity) [ids, classes, types] of a compound whose parts are all known here, or null.
function weight(parts) {
  const w = [0, 0, 0];
  for (const p of parts) {
    if (p.kind === 'id') w[0] += 1;
    else if (p.kind === 'class' || p.kind === 'attr') w[1] += 1;
    else if (p.kind === 'type') w[2] += 1;
    else if (p.kind === 'universal') { /* no weight */ }
    else if (p.kind === 'pseudo') {
      if (p.arg === null) { if (!PLAIN_PSEUDO.has(p.name)) return null; w[1] += 1; }
      else if (NTH.has(p.name)) { if (!/^\s*(?:odd|even|[+-]?\d*n?\s*(?:[+-]\s*\d+)?)\s*$/i.test(p.arg) || !p.arg.trim()) return null; w[1] += 1; }
      else if (p.name === 'not' || p.name === 'is' || p.name === 'where' || p.name === 'has') {
        const inner = listWeight(p.arg);
        if (!inner) return null;
        if (p.name !== 'where') for (let k = 0; k < 3; k += 1) w[k] += inner[k];
      } else return null;
    } else return null; // a pseudo-element inside a list: kept as written
  }
  return w;
}
// The weight of a selector list of plain compounds (":is(a, b)" weighs as much as its heaviest), or null.
function listWeight(list) {
  let best = null;
  for (const item of splitTop(list, ',')) {
    const t = item.trim();
    if (!t) return null;
    const w = complexWeight(t);
    if (!w) return null;
    if (!best || w[0] > best[0] || (w[0] === best[0] && (w[1] > best[1] || (w[1] === best[1] && w[2] > best[2])))) best = w;
  }
  return best;
}
// The weight of a complex selector ("a.b > .c"): the sum of its compounds' weights, or null.
function complexWeight(sel) {
  const cs = compounds(sel);
  if (!cs) return null;
  const w = [0, 0, 0];
  for (const c of cs) {
    if (/^[\s>+~]$/.test(c)) continue;
    const parts = simpleParts(c);
    const cw = parts && weight(parts);
    if (!cw) return null;
    for (let k = 0; k < 3; k += 1) w[k] += cw[k];
  }
  return w;
}
const fileable = (parts) => parts.some((p) => p.kind === 'id' || p.kind === 'class' || p.kind === 'attr' || p.kind === 'type'
  || (p.kind === 'pseudo' && (p.name === 'is' || p.name === 'where') && p.arg !== null && splitTop(p.arg, ',').length === 1 && lastFileable(p.arg)));
// A complex selector ("a.b > .c") whose last compound the browser can file. The browser looks inside an :is() or :where() of one
// selector for the part to file it by (checked in Chromium: ":where(.a > .b)" is tried only on elements of class b).
function lastFileable(sel) {
  const cs = compounds(String(sel).trim());
  if (!cs) return false;
  const parts = simpleParts(cs[cs.length - 1]);
  return Boolean(parts && fileable(parts));
}
const padFor = (w) => `:not(#${PAD})`.repeat(w[0]) + `:not(.${PAD})`.repeat(w[1]) + `:not(${PAD})`.repeat(w[2]);

// One complex selector, as a list of selectors the browser can file (or [sel] as it was).
function splitSelector(sel) {
  const parts = compounds(sel.trim());
  if (!parts) return [sel];
  const last = parts[parts.length - 1];
  const simple = simpleParts(last);
  if (!simple || fileable(simple)) return [sel];
  // The first :is() or :where() in the last compound whose names are all plain compounds that can each be filed.
  const at = simple.findIndex((p) => p.kind === 'pseudo' && (p.name === 'is' || p.name === 'where') && p.arg !== null);
  if (at < 0) return [sel];
  const list = simple[at];
  const items = splitTop(list.arg, ',').map((x) => x.trim());
  if (items.length < 2) return [sel];
  const full = list.name === 'is' ? listWeight(list.arg) : [0, 0, 0];
  if (!full) return [sel];
  const own = []; const rest = [];
  for (const item of items) {
    const ps = simpleParts(item);
    if (ps && weight(ps) && ps.some((p) => ['id', 'class', 'attr', 'type'].includes(p.kind))) { own.push(item); continue; }
    // Speed (10 Dec 2026): a name with a combinator in it (".tabs > .tab", "main.ev-page #intake") is filed the same way, by its own
    // last part; one whose last part is itself a list (".tabs > :is(button, a)") is split first, each part then filed by its name.
    // Inside :where() the weight of the name does not count, so each keeps the list's weight through the padding below, as above.
    if (!ps && complexWeight(item)) {
      const parts = lastFileable(item) ? [item] : splitSelector(item);
      if (parts.length && parts.every(lastFileable)) { own.push(...parts); continue; }
    }
    rest.push(item);
  }
  if (!own.length) return [sel];
  const prefix = parts.slice(0, -1).join('');
  const before = simple.slice(0, at).map((p) => p.text).join('');
  const after = simple.slice(at + 1).map((p) => p.text).join('');
  const pad = padFor(full);
  const out = own.map((item) => `${prefix}${before}:where(${item})${pad}${after}`);
  if (rest.length) out.push(`${prefix}${before}:where(${rest.join(', ')})${pad}${after}`);
  return out;
}

// Speed (10 Dec 2026, round 2): the text-selection colour. A rule such as "html:root body ::selection" names every element under body,
// so the browser worked out a ::selection style for every element of the page, matching every style rule a second time for it: half
// of All Students' styling time. The browser (Chromium since version 134, the office's Chrome) passes a ::selection style down to the
// element's children (CSS highlight inheritance), so the rule is written for the children of what it names, "html:root body >
// *::selection", and everything further down takes the same colours from its parent; a bare "::selection" is written for the page's
// root, ":where(:root)::selection" (":where()" weighs nothing, so every selector keeps its weight). The same colours on every element
// (test/speed-a2-selection.test.js compares every element's ::selection on the real pages of every team, and the pixels of a selection).
// It holds because of how the portal's ::selection rules nest: a rule for something further down (body, the Incentive page) always
// outweighs one for something above it (html). The test lists every ::selection rule of the portal, so a new one is looked at first.
function selectionByInheritance(sel) {
  const parts = compounds(sel.trim());
  if (!parts || parts[parts.length - 1] !== '::selection') return sel;
  if (parts.length === 1) return ':where(:root)::selection';
  if (parts[parts.length - 2] !== ' ') return sel;
  return `${parts.slice(0, -2).join('')} > *::selection`;
}

// A whole style sheet (comments already removed), with every rule's selectors split where they can be.
function fileableCss(css) {
  let out = ''; let i = 0; const n = css.length;
  while (i < n) {
    let depth = 0; let q = ''; let j = i;
    for (; j < n; j += 1) {
      const ch = css[j];
      if (q) { if (ch === q && css[j - 1] !== '\\') q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(' || ch === '[') depth += 1;
      if (ch === ')' || ch === ']') depth -= 1;
      if ((ch === '{' || ch === ';' || ch === '}') && depth === 0) break;
    }
    if (j >= n) { out += css.slice(i); break; }
    if (css[j] === ';' || css[j] === '}') { out += css.slice(i, j + 1); i = j + 1; continue; }
    const prelude = css.slice(i, j);
    let d = 1; let k = j + 1; q = ''; let paren = 0;
    for (; k < n && d > 0; k += 1) {
      const ch = css[k];
      if (q) { if (ch === q && css[k - 1] !== '\\') q = ''; continue; }
      if (ch === '"' || ch === "'") { q = ch; continue; }
      if (ch === '(') paren += 1; else if (ch === ')') paren -= 1;
      else if (paren <= 0 && ch === '{') d += 1; else if (paren <= 0 && ch === '}') d -= 1;
    }
    if (d > 0) { out += css.slice(i); break; } // unbalanced: the rest is sent as it is
    const body = css.slice(j + 1, k - 1);
    const lead = prelude.match(/^\s*/)[0];
    const head = prelude.trim();
    if (/^@(media|supports|container|layer|document)\b/i.test(head)) out += `${lead}${head}{${fileableCss(body)}}`;
    else if (head.startsWith('@') || !head || body.includes('{')) out += css.slice(i, k); // a rule with rules inside it is kept as written
    else {
      const sels = splitTop(head, ',');
      const split = sels.flatMap((s) => splitSelector(s.trim())).map(selectionByInheritance);
      out += split.length === sels.length && split.every((s, x) => s === sels[x].trim()) ? css.slice(i, k) : `${lead}${split.join(',')}{${body}}`;
    }
    i = k;
  }
  return out;
}

module.exports = { fileableCss, splitSelector, selectionByInheritance, listWeight, PAD };
