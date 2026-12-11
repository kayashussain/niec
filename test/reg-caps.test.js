// Answer 96.2 (the owner, 11 Dec 2026): an agent's registration is saved in proper capitals, as answer 86 does for what the teams save:
// the company's legal name, the owner's name, the city, the address, the account holder, the bank and the branch, on the request and on
// the agent (and its owner's login name) made from it on Approve, and on Admin's later edit of the bank details. Never the email,
// username, website, phone, account number or SWIFT / BIC. Made-up companies, people and banks only.
const test = require('node:test');
const assert = require('node:assert');
const { agentDemo } = require('./helpers/agent-demo');
const { REG_EXTRA } = require('./helpers/agent-reg');
const { checkForm, properRequest } = require('../student-details/agent-requests');
const { checkBank } = require('../student-details/agent-docs');

const FORM = {
  company: 'suva madeup education consultancy', owner: 'ram bahadur', email: 'Ram.MadeUp@Example.com', phone: '+977 9800012345',
  place: 'KATHMANDU', address: 'new road, kathmandu', website: 'https://www.SuvaMadeUp.com.np/About', username: 'Suva.MadeUp',
  password: 'Long-River-Pass-77', password2: 'Long-River-Pass-77', ...REG_EXTRA,
  bank: { holder: 'suva madeup education consultancy pvt ltd', bank: 'nabil bank', branch: 'new road', account: '0011 2233 4455', swift: 'narbnpka' },
};

test('the form and the bank details are cleaned in proper capitals; the email, username, website, phone and numbers are not', () => {
  const r = checkForm(FORM).request;
  assert.strictEqual(r.company, 'Suva Madeup Education Consultancy');
  assert.strictEqual(r.owner, 'Ram Bahadur');
  assert.strictEqual(r.place, 'Kathmandu');
  assert.strictEqual(r.address, 'New Road, Kathmandu');
  assert.strictEqual(r.email, 'ram.madeup@example.com', 'the email only made small, as before');
  assert.strictEqual(r.username, 'suva.madeup', 'the username only made small, as before');
  assert.strictEqual(r.website, FORM.website);
  assert.strictEqual(r.phone, FORM.phone);
  // A name typed in mixed case on purpose, and a known spelling, are kept.
  assert.strictEqual(checkForm({ ...FORM, company: 'McAllister EduHub' }).request.company, 'McAllister EduHub');
  assert.strictEqual(checkForm({ ...FORM, company: 'suva madeup education consultancy' }, { known: ['SUVA MadeUp Education Consultancy'] }).request.company, 'SUVA MadeUp Education Consultancy');
  const b = checkBank(FORM.bank).bank;
  assert.deepStrictEqual({ holder: b.holder, bank: b.bank, branch: b.branch }, { holder: 'Suva Madeup Education Consultancy Pvt Ltd', bank: 'Nabil Bank', branch: 'New Road' });
  assert.strictEqual(b.account, '0011 2233 4455');
  assert.strictEqual(b.swift, 'NARBNPKA', 'the SWIFT / BIC only in capitals, as before');
  // A request kept before this was built is written properly on Approve.
  assert.strictEqual(properRequest({ company: 'old madeup agency', owner: 'SITA KC', place: 'pokhara', address: 'lakeside-6', email: 'X@Y.com', username: 'old.one' }).owner, 'Sita KC');
});

test('a registration and the agent made from it on Approve are in proper capitals; Admin\'s bank edit too', { timeout: 120000 }, async (t) => {
  const { client, base } = await agentDemo(t, { bd: false });
  const sent = await fetch(base + '/api/agent-register', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': '10.96.2.1' }, body: JSON.stringify(FORM) });
  assert.strictEqual(sent.status, 200, await sent.text());
  const owner = await client('owner');
  const r = (await owner('GET', '/api/agent-requests')).json.requests.find((x) => x.username === 'suva.madeup');
  assert.ok(r, 'the request is waiting');
  assert.strictEqual(r.company, 'Suva Madeup Education Consultancy');
  assert.strictEqual(r.owner, 'Ram Bahadur');
  assert.strictEqual(r.place, 'Kathmandu');
  assert.strictEqual(r.address, 'New Road, Kathmandu');
  assert.strictEqual(r.email, 'ram.madeup@example.com');
  assert.strictEqual(r.website, FORM.website);
  assert.strictEqual(r.bank.holder, 'Suva Madeup Education Consultancy Pvt Ltd');
  assert.strictEqual(r.bank.bank, 'Nabil Bank');
  assert.strictEqual(r.bank.branch, 'New Road');
  assert.strictEqual(r.bank.account, '0011 2233 4455');
  const ok = await owner('POST', `/api/agent-requests/${r.id}/approve`, {});
  assert.strictEqual(ok.status, 200, ok.text);
  assert.strictEqual(ok.json.agent.name, 'Suva Madeup Education Consultancy');
  const got = (await owner('GET', `/api/agents/${ok.json.agent.id}`)).json;
  const card = got.university || got;
  assert.strictEqual(card.name, 'Suva Madeup Education Consultancy');
  assert.strictEqual(card.city, 'Kathmandu');
  assert.strictEqual(card.contacts[0].name, 'Ram Bahadur');
  assert.strictEqual(card.contacts[0].email, 'ram.madeup@example.com');
  assert.match(card.notes, /Address: New Road, Kathmandu/);
  assert.ok(card.notes.includes(`Website: ${FORM.website}`));
  const users = (await owner('GET', '/api/users')).json;
  const login = (Array.isArray(users) ? users : users.users).find((u) => u.username === 'suva.madeup');
  assert.ok(login, 'the owner login is made with the username as typed (small)');
  assert.strictEqual(login.name, 'Ram Bahadur');
  const papers = (await owner('GET', `/api/agents/${ok.json.agent.id}/papers`)).json;
  assert.deepStrictEqual({ holder: papers.bank.holder, bank: papers.bank.bank, branch: papers.bank.branch, account: papers.bank.account }, { holder: 'Suva Madeup Education Consultancy Pvt Ltd', bank: 'Nabil Bank', branch: 'New Road', account: '0011 2233 4455' });
  // Admin's later edit of the bank details.
  const set = await owner('POST', `/api/agents/${ok.json.agent.id}/papers/bank`, { bank: { holder: 'RAM BAHADUR', bank: 'everest bank', branch: 'putalisadak', account: '9988 7766 55', swift: '' } });
  assert.strictEqual(set.status, 200, set.text);
  assert.deepStrictEqual({ holder: set.json.bank.holder, bank: set.json.bank.bank, branch: set.json.bank.branch, account: set.json.bank.account }, { holder: 'Ram Bahadur', bank: 'Everest Bank', branch: 'Putalisadak', account: '9988 7766 55' });
});
