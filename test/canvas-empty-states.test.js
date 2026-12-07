// The empty, loading and error states in the canvas look (the overseer's QA of 7 Dec 2026): no Chrome blue skeletons, Today's first
// drawing on white, "nothing found" boxes in IBM Plex without an emoji, and a failed Partner Universities list without its loading bars.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const read = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');

test('chrome.css: canvas grey skeletons and the empty and error states of HAND_STATES', () => {
  const css = read('shared/chrome.css');
  assert.match(css, /--ui-skeleton-a: #f0f2f5 !important; --ui-skeleton-b: #f8f9fa !important;/, 'the loading bars are the canvas grey');
  assert.match(css, /data-page="today"\]\) main\.p-page > #view > \.p-card \{[^}]*box-shadow: none !important;/, 'Today\'s first box has no shadow');
  assert.match(css, /\.ui-empty \.ui-empty-icon \{ display: none !important; \}/, 'no emoji in a "nothing found" box');
  assert.match(css, /\.ev-page \.ev-empty :is\(b, p\) \{ font-family: "IBM Plex Sans"/, 'Events\' "Nothing matches" in IBM Plex');
  assert.match(css, /#main \.save-status\.error \{ color: #b42318 !important; \}/, 'All Students\' load error in the canvas red');
});

test('Partner Universities: a list that cannot load shows its notice in place of the loading bars', () => {
  const js = read('student-details/direct-page.js');
  assert.match(js, /list\.querySelector\('\.sr360-skel'\)\) \{ const n = document\.createElement\('div'\); n\.className = 'p-notice bad'; n\.textContent = e\.message; list\.replaceChildren\(n\); \}/);
});
