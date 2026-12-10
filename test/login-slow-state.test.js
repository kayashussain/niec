// 10 Dec 2026: Rina (Chitwan Branch) saw the login box with no username or password. The form waited for the server's first answer
// (/api/login/state) with no time limit, so a slow or lost answer left it empty. Now the username and password show after 6 seconds;
// an answer that comes later is still used (a browser already logged in goes on), and one that says "password" leaves what is typed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const html = fs.readFileSync(path.join(__dirname, '..', 'shared', 'login.html'), 'utf8');

async function open(stateAnswer) {
  const b = await chromium.launch();
  const p = await b.newPage();
  await p.route('**/*', async (r) => {
    const u = new URL(r.request().url());
    if (u.pathname === '/login') return r.fulfill({ contentType: 'text/html', body: html });
    if (u.pathname === '/api/login/state') return stateAnswer(r);
    return r.fulfill({ status: 404, body: '' });
  });
  await p.goto('http://portal.test/login');
  return { b, p };
}

test('the login form shows after 6 seconds when the server does not answer', { timeout: 30000 }, async () => {
  const { b, p } = await open(() => { /* never answered */ });
  try {
    await p.waitForTimeout(1500);
    assert.strictEqual(await p.locator('#password').isVisible(), false, 'not before its time');
    await p.locator('#password').waitFor({ state: 'visible', timeout: 7000 });
    assert.ok(await p.locator('#username').isVisible());
  } finally { await b.close(); }
});

test('a late "password" answer keeps what was typed', { timeout: 30000 }, async () => {
  let answer;
  const { b, p } = await open((r) => { answer = r; });
  try {
    await p.locator('#username').waitFor({ state: 'visible', timeout: 8000 });
    await p.fill('#username', 'someone');
    await answer.fulfill({ contentType: 'application/json', body: JSON.stringify({ stage: 'password' }) });
    await p.waitForTimeout(500);
    assert.strictEqual(await p.inputValue('#username'), 'someone');
  } finally { await b.close(); }
});
