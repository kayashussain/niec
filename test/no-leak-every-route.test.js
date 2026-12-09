// No answer of the server carries what the account may not see (the masking review of 9 Dec 2026).
//
// Every route that answers with student data, as every account, on made-up students that hold every kind of hidden value:
//   - Payment, CAS and Visa (days, fees, amounts, the remaining fee, E-Visa, UK number, a Remark written by a payment task): only Admin,
//     the Manager and the student's own branch (CLAUDE.md answers 34 and 38; the Follow-up Team sees the step only, never a day or amount);
//   - the University Partner: only Admin, the Manager and the Application Team (answer 68);
//   - a branch's students: only that branch (and Admin, the Manager and the teams);
//   - Incentive amounts: only Admin (answer 65).
// Each value is made so it can be found in any answer and says which student it belongs to: a name "Qz12x", a payment day in 2037
// (1 Jan 2037 plus the student's number), fees 8,300,0xx, a partner "Ptnr12y", and so on. The test reads GET answers, the answers to
// saves (the card, the sheet, notes, tasks, messages, the "changed meanwhile" refusals and the error words), the live stream, search,
// Today, the lists and the exports, and fails on any value the account may not see.
// Made-up students and accounts only (scripts/demo-data.js).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const http = require('node:http');
const { spawn } = require('node:child_process');
const { hashPassword } = require('../shared/accounts');
const { buildDemo, seedDemoUniversities } = require('../scripts/demo-data');
const { tempDir } = require('./helpers/temp-dir');
const { freePort } = require('./helpers/free-port');
const Teams = require('../shared/teams');
const Fields = require('../student-details/card-fields');

const PASSWORD = 'Made-Up-Password-2026';
const ROOT = path.join(__dirname, '..');
const S = 'APPLICATION STATUS';
const SRC = 'STUDENT SOURCE';
const P = Teams.PARTNER;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const today = () => new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 10);
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const comma = (n) => Number(n).toLocaleString('en-GB');

// The made-up values of student number i.
const T = {
  name: (i) => `Qz${i}x`,
  day: (i) => new Date(Date.UTC(2037, 0, 1 + i)).toISOString().slice(0, 10),
  words: (i) => { const d = new Date(Date.UTC(2037, 0, 1 + i)); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} 2037`; },
  gross: (i) => 8300000 + i,
  paid: (i) => 1100000 + 2 * i,
  remain: (i) => 7200000 - i,
  evisa: (i) => `Ev${i}q`,
  uk: (i) => `07700${900000 + i}`,
  remark: (i) => `PayRem${i}w`,
  partner: (i) => `Ptnr${i}y`,
  incentive: (i) => 9876500 + i,
  incNote: (i) => `IncNote${i}k`,
};
const DATE_COLS = ['PAYMENT DATE', '2ND INSTALLMENT DATE', '3RD INSTALLMENT DATE', '4TH INSTALLMENT DATE', 'CAS REQUESTED DATE', 'CAS RECEIVED DATE', 'VISA LODGE DATE', 'VFS ATTENDED DATE', 'VISA RECEIVED DATE', 'VISA REFUSED DATE'];
const PAID1 = 'TUITION FEE DEPOSIT(1st Installment)';

// Which student a piece of an answer belongs to, and what kind of value it is: [kind, i].
const dayIndex = (y, m, d) => Math.round((Date.UTC(y, m - 1, d) - Date.UTC(2037, 0, 1)) / 86400000);
function findings(textOf, count = 2000) {
  const out = [];
  // (A number that is not one of the made-up values, a sum or a new amount typed in by the test, is not counted.)
  const add = (kind, i, at) => { if (Number.isInteger(i) && i >= 0 && i < count) out.push({ kind, i, at }); };
  const scan = (re, kind, idx) => { let m; re.lastIndex = 0; while ((m = re.exec(textOf))) add(kind, idx(m), m.index); };
  scan(/Qz(\d+)x/g, 'name', (m) => +m[1]);
  scan(/Ptnr(\d+)y/g, 'partner', (m) => +m[1]);
  scan(/PayRem(\d+)w/g, 'stage', (m) => +m[1]);
  scan(/Ev(\d+)q/g, 'stage', (m) => +m[1]);
  scan(/07700(9\d{5})/g, 'stage', (m) => +m[1] - 900000);
  scan(/2037-(\d\d)-(\d\d)/g, 'stage', (m) => dayIndex(2037, +m[1], +m[2]));
  scan(/\b(\d{1,2}) (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* 2037/g, 'stage', (m) => dayIndex(2037, MONTHS.indexOf(m[2]) + 1, +m[1]));
  scan(/\b(\d\d)\/(\d\d)\/2037/g, 'stage', (m) => dayIndex(2037, +m[2], +m[1]));
  scan(/\b8,?300,?(\d{3})\b/g, 'stage', (m) => +m[1]);
  scan(/\b1,?1(\d\d),?(\d{3})\b/g, 'stage', (m) => (+(m[1] + m[2])) / 2);
  scan(/\b7,?(199|200),?(\d{3})\b/g, 'stage', (m) => 200000 - +(m[1] + m[2]));
  scan(/\b9,?876,?([5-9]\d\d)\b/g, 'incentive', (m) => +m[1] - 500);
  scan(/IncNote(\d+)k/g, 'incentive', (m) => +m[1]);
  return out;
}

// The demo with every student holding every kind of value, and an Incentive file.
async function leakServer(t) {
  const root = tempDir('niec-no-leak-', t);
  const dir = path.join(root, 'student-details');
  const incDir = path.join(root, 'counselor-incentive');
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(incDir);
  const demo = buildDemo({ today: today() });
  const rows = [];
  demo.workbook.sheets.forEach((sheet) => sheet.rows.forEach((r) => rows.push({ sheet, row: r })));
  const commissions = {};
  rows.forEach(({ row }, i) => {
    row['LAST NAME'] = `${row['LAST NAME'] || 'Demo'} ${T.name(i)}`;
    DATE_COLS.forEach((c) => { row[c] = T.day(i); });
    Object.assign(row, {
      'GROSS FEE': String(T.gross(i)), SCHOLARSHIP: '', 'FEE AFTER SCHOLARSHIP': String(T.gross(i)), 'EARLY BIRD DISCOUNT': '', 'ADDITIONAL DISCOUNT': '',
      [PAID1]: String(T.paid(i)), 'REMAINING TUITION FEE': String(T.remain(i)), 'PAID THROUGH (1ST INSTALLMENT)': 'Flywire',
      'UKVI INTERVIEW': 'Yes', 'UKVI INTERVIEW RESULT': 'Pass', 'E-VISA': T.evisa(i), 'UK CONTACT NUMBER': T.uk(i),
      REMARKS: `1 Dec 2026: Payment made on ${T.words(i)}: ${comma(T.paid(i))}. ${T.remark(i)}`,
      [P]: T.partner(i),
    });
    // A place nobody has set up on Apply through or Partner Universities, with one student: what is suggested for it comes from that student.
    if (i % 25 === 0) row['UNIVERSITY NAME'] = `Only One Institute ${i}`;
    const id = row._id;
    const card = demo.cards[id] || { profile: {}, notes: [], options: [], messages: [], tasks: [], createdAt: '2026-08-01T00:00:00.000Z', createdBy: 'Demo Admin' };
    const at = '2026-12-01T10:00:00.000Z';
    const nid = (k) => `lk${String(i).padStart(4, '0')}${k}`;
    const said = (v) => (v ? `"${v}"` : '(empty)');
    const change = (pairs) => ({ id: nid(`c${pairs[0][0].length}`), at, by: 'Owner Demo', kind: 'note', changes: pairs.map(([label, from, to]) => ({ label, from, to })), text: `Changed on the student card: ${pairs.map(([l, a, b]) => `${l}: ${said(a)} → ${said(b)}`).join('; ')}.` });
    const paidNote = { id: nid('pay'), at, by: 'Owner Demo', kind: 'note', text: `Payment made on ${T.words(i)}: ${comma(T.paid(i))}. Through Flywire.` };
    card.notes = [...(card.notes || []), paidNote,
      change([[Fields.columnLabel('PAYMENT DATE'), '', T.day(i)], [Fields.columnLabel('GROSS FEE'), '', String(T.gross(i))]]),
      change([[Fields.columnLabel(P), '', T.partner(i)]]),
      change([[Fields.columnLabel('REMARKS'), '', row.REMARKS], [Fields.columnLabel('E-VISA'), '', T.evisa(i)], ['Email', '', 'x@example.com']]),
      { id: nid('old'), at, by: 'Owner Demo', kind: 'note', text: `University partner: (empty) → "${T.partner(i)}"` },
      { id: nid('chk'), at, by: 'Owner Demo', kind: 'note', text: `Checked and correct: Payment made ${T.words(i)}` }];
    card.options = [...(card.options || []), { id: nid('opt'), university: 'Made Up University', course: 'BSc Made Up', intake: 'Sep 2027', partner: T.partner(i), sent: '2026-11-20', rank: '1' }];
    card.tasks = [...(card.tasks || []),
      { id: nid('tpy'), team: 'head', tag: 'payment', text: 'Payment: record the deposit', by: 'Owner Demo', at, done: true, doneBy: 'Owner Demo', doneAt: at,
        wrote: { at, columns: { 'PAYMENT DATE': ['', T.day(i)], [PAID1]: ['', String(T.paid(i))], REMARKS: ['', row.REMARKS], [P]: ['', T.partner(i)] }, options: [], remind: '', note: paidNote.id } },
      // A payment task a team was given and Admin finished: what it wrote is on it (Reopen can put it back).
      ...['mock', 'application', 'followup'].map((team) => ({ id: nid(`p${team.slice(0, 2)}`), team, tag: 'payment', text: 'Payment: ask about the deposit', by: 'Owner Demo', at, done: true, doneBy: 'Owner Demo', doneAt: at,
        // (The Payment Date and the University Partner were changed since: Reopen says so.)
        wrote: { at, columns: { 'PAYMENT DATE': ['', '2026-01-02'], [PAID1]: ['', String(T.paid(i))], 'CAS RECEIVED DATE': ['', T.day(i)], [P]: [T.partner(i), 'Made Up Partner'] }, options: [], remind: '', note: '' } })),
      // An Apply task handed on to the Mock Team, the Follow-up Team and the student's branch: its first update names the partner.
      // (A team given a task about a student sees that student while the task is open, a branch too (portal-api.js canSee): a branch is
      // given one only on its own students here, so a student of another branch anywhere in its answers is a leak.)
      ...['mock', 'followup', ...(row[SRC] === 'Chitwan Branch' ? ['chitwan'] : row[SRC] === 'Palpa Branch' ? ['palpa'] : [])].map((team) => ({ id: nid(`h${team.slice(0, 2)}`), team, route: ['application'], tag: 'application', text: 'Apply to Made Up University (BSc Made Up)', by: 'Owner Demo', at, done: false, doneBy: '', doneAt: '',
        comments: [{ id: nid(`hc${team.slice(0, 1)}`), by: 'Owner Demo', at, text: `1. BSc Made Up at Made Up University (Sep 2027), through ${T.partner(i)}` }, { id: nid(`hd${team.slice(0, 1)}`), by: 'Asha Demo', at, text: `Sent on.`, handoff: true }] })),
      { id: nid('tap'), team: 'application', tag: 'application', text: 'Apply to Made Up University (BSc Made Up)', by: 'Owner Demo', at, done: false, doneBy: '', doneAt: '',
        comments: [{ id: nid('cm1'), by: 'Owner Demo', at, text: `1. BSc Made Up at Made Up University (Sep 2027), through ${T.partner(i)}` }] }];
    card.checked = { ...(card.checked || {}), [`pay-no-offer:${T.day(i)}`]: { by: 'Owner Demo', at } };
    demo.cards[id] = card;
    commissions[id] = { enrollmentCommission: T.incentive(i), notes: T.incNote(i), flywireFeePayment: T.incentive(i) };
  });
  demo.planning.settings = { ...(demo.planning.settings || {}), tidied: ['partners-2026-11-15', 'partners-2026-11-15-b', 'partners-2026-11-20', 'partners-2026-11-20-names'] };
  const write = (name, data) => fs.writeFileSync(path.join(dir, name), JSON.stringify(data));
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  write('b2b-partners.json', { universities: demo.b2b });
  write('agents.json', { universities: demo.agents });
  fs.writeFileSync(path.join(incDir, 'commissions.json'), JSON.stringify(commissions));
  const person = (username, role, departments) => ({ id: crypto.randomBytes(8).toString('hex'), username, name: `${username[0].toUpperCase()}${username.slice(1)} Demo`, email: '', role, departments, passwordHash: hashPassword(PASSWORD), mustChangePassword: false, disabled: false });
  write('users.json', { users: [person('owner', 'admin', []), person('chief', 'manager', []), person('asha', 'staff', ['application']), person('bikram', 'staff', ['mock']),
    person('sunita', 'staff', ['followup']), person('chitwan', 'staff', ['chitwan']), person('palpa', 'staff', ['palpa'])] });
  seedDemoUniversities(dir, today());
  const port = await freePort();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(ROOT, 'student-details'), stdio: ['ignore', 'ignore', process.env.LEAK_DEBUG ? 'inherit' : 'ignore'],
    env: { ...process.env, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: String(port), STUDENT_DETAILS_DATA_DIR: dir, COUNSELOR_DATA_DIR: incDir, INCENTIVE_PASSWORD: 'Demo Incentive 1', SR360_SKIP_VERSION_BACKUP: '1', PARTNER_REFRESH: 'off', NAVITAS_TOOLKIT: 'off', COURSE_WATCH: 'off', NIEC_READ_LIMITS: 'off' },
  });
  t.after(() => { try { server.kill('SIGKILL'); } catch (e) { /* gone */ } });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 240; i += 1) { try { if ((await fetch(base + '/login')).ok) break; } catch (e) { /* not up yet */ } await wait(250); }
  const client = async (username) => {
    let cookie = '';
    const call = async (method, url, body) => {
      const res = await fetch(base + url, { method, redirect: 'manual', headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) });
      const set = res.headers.get('set-cookie');
      if (set) cookie = set.split(';')[0];
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch (e) { /* not JSON */ }
      return { status: res.status, json, text };
    };
    // The live stream: what arrives in `ms` after `during()` runs.
    call.stream = (during, ms = 1500) => new Promise((resolve) => {
      let got = '';
      const req = http.get(`${base}/api/events?id=leaktab`, { headers: { cookie, accept: 'text/event-stream' } }, (res) => {
        res.setEncoding('utf8');
        res.on('data', (c) => { got += c; });
      });
      req.on('error', () => {});
      setTimeout(async () => { try { await during(); } catch (e) { /* the save's own answer is checked elsewhere */ } setTimeout(() => { req.destroy(); resolve(got); }, ms); }, 400);
    });
    const r = await call('POST', '/api/login', { username, password: PASSWORD });
    assert.strictEqual(r.status, 200, `${username} logs in: ${r.text}`);
    return call;
  };
  return { base, rows, client };
}


const ROLES = {
  owner: { stage: () => true, partner: true, incentive: true, student: () => true },
  asha: { stage: () => false, partner: true, incentive: false, student: () => true },
  bikram: { stage: () => false, partner: false, incentive: false, student: () => true },
  sunita: { stage: () => false, partner: false, incentive: false, student: () => true },
  chitwan: { stage: (r) => r[SRC] === 'Chitwan Branch', partner: false, incentive: false, student: (r) => r[SRC] === 'Chitwan Branch' },
  palpa: { stage: (r) => r[SRC] === 'Palpa Branch', partner: false, incentive: false, student: (r) => r[SRC] === 'Palpa Branch' },
  // (Last: its saves reopen every task, which the teams' Reopen is tried on first.)
  chief: { stage: () => true, partner: true, incentive: false, student: () => true },
};

function leaksIn(role, rows, where, textOf) {
  const rule = ROLES[role];
  const out = [];
  findings(textOf, rows.length).forEach(({ kind, i, at }) => {
    const r = rows[i] && rows[i].row;
    const ok = !r ? false
      : kind === 'name' ? rule.student(r)
        : kind === 'stage' ? rule.stage(r)
          : kind === 'partner' ? rule.partner && rule.student(r)
            : kind === 'incentive' ? rule.incentive : false;
    if (!ok) out.push(`${role} ${where}: ${kind} of student ${i}${r ? ` (${r[S]}, ${r[SRC]})` : ''}: ...${textOf.slice(Math.max(0, at - 80), at + 60).replace(/\s+/g, ' ')}...`);
  });
  return out;
}

{
  test('no answer carries a value the account may not see, on any route, for any account', { timeout: 600000 }, async (t) => {
    const { rows, client } = await leakServer(t);
    const leaks = [];
    const check = (role, where, r) => {
      const body = typeof r === 'string' ? r : r.text;
      if (process.env.LEAK_DEBUG && typeof r !== 'string') console.log(`STATUS ${role} ${r.status} ${where} ${String(r.text || '').length}`);
      leaksIn(role, rows, where, body || '').forEach((l) => leaks.push(l));
      return r;
    };
    const ownRow = (role) => rows.find(({ row }) => ROLES[role].student(row) && ['Payment Stage', 'CAS Stage', 'Visa Issued', 'Visa Lodge'].includes(row[S]));

    const owner = await client('owner');
    // Admin sends a message naming the payment (it is kept as a preview here: no mailbox on a test computer), on every student a save is tried on.
    const STAGE_WORDS = '{payment_date} {gross_fee} {remaining_fee} {cas_date} {visa_date} {fee_after_scholarship}';
    // Every save the card and the lists offer, as this account, on one student.
    async function saves(role, call, id) {
      const at = (w) => `POST ${w} on ${id} (${atStage2(id)})`;
      const post = async (url, body) => check(role, at(`${url.replace(id, ':id')} ${JSON.stringify(body).slice(0, 60)}`), await call('POST', url, body));
      await owner('POST', `/api/cards/${id}/messages/send`, { channel: 'email', subject: `Payment ${STAGE_WORDS}`, body: `Dear {first_name}, ${STAGE_WORDS}` });
      const got = await call('GET', `/api/cards/${id}`);
      check(role, at('GET card after Admin\'s message'), got);
      const card = (got.json && got.json.card) || {};
      for (const m of (card.messages || []).slice(-2)) check(role, at('GET message'), await call('GET', `/api/cards/${id}/messages/${m.id}`));
      await post(`/api/cards/${id}/notes`, { text: 'A note' });
      await post(`/api/cards/${id}/profile`, { livesIn: 'Kathmandu', seen: { livesIn: 'Somewhere else' } });
      await post(`/api/cards/${id}/profile`, { livesIn: 'Lalitpur' });
      const cols = [...Teams.STAGE_TAB_COLUMNS, P, 'REMARKS', 'CONTACT NUMBER', 'FIRST NAME', 'LAST NAME', 'UNIVERSITY NAME', 'COURSE NAME', 'APPLICATION SUBMISSION DATE', 'OFFER RECEIVED DATE', 'NOC NUMBER', 'MOCK SCHEDULE 1', 'PRE CAS INTERVIEW', 'EMAIL'];
      for (const col of cols) {
        const v = /DATE|SCHEDULE/.test(col) ? '2026-11-30' : col === 'EMAIL' ? 'made.up@example.com' : col === 'CONTACT NUMBER' ? '9800000999' : /FEE|DISCOUNT|DEPOSIT|SCHOLARSHIP/.test(col) ? '1234' : 'Something';
        await post(`/api/cards/${id}/sheet`, { fields: { [col]: v }, seen: { [col]: 'not what it was' } });
        await post(`/api/cards/${id}/sheet`, { fields: { [col]: v }, preview: true });
      }
      await post(`/api/cards/${id}/sheet`, { addPayment: 2, fields: { [Teams.INSTALLMENT_DATE(2)]: '2026-11-30', [Teams.PAID_THROUGH(2)]: 'Flywire', [Teams.INSTALLMENT_AMOUNT(2)]: '100' }, preview: true });
      await post(`/api/cards/${id}/options`, { university: 'Made Up University', course: 'MSc Made Up', intake: 'Sep 2027', partner: 'Navitas' });
      await post(`/api/cards/${id}/options/send`, { ids: (card.options || []).map((o) => o.id), partners: {} });
      for (const body of [{ subject: `Hello ${STAGE_WORDS}`, body: `Dear {first_name} ${STAGE_WORDS}`, whatsapp: `Hello ${STAGE_WORDS}` }, { subject: 'Hello {first_name}', body: 'Dear {first_name}, {university} {course} {stage}\n{options_table}\nThanks', whatsapp: 'Hello {first_name} {university}' }]) {
        await post(`/api/cards/${id}/messages/preview`, body);
        await post(`/api/cards/${id}/messages/send`, { ...body, channel: 'email' });
        await post(`/api/cards/${id}/messages/send`, { ...body, channel: 'whatsapp' });
      }
      await post(`/api/cards/${id}/source`, { value: 'Visitor' });
      for (const c of [...((got.json && got.json.checks) || []).map((x) => x.key), ...Object.keys(card.checked || {}), `pay-no-offer:${rows.find((x) => x.row._id === id) ? T.day(rows.findIndex((x) => x.row._id === id)) : ''}`]) await post(`/api/cards/${id}/checks`, { key: c });
      await post(`/api/cards/${id}/tasks`, { team: 'head', text: 'Please check the payment' });
      const again = check(role, at('GET card after the saves'), await call('GET', `/api/cards/${id}`));
      const tasks = ((again.json && again.json.card) || {}).tasks || [];
      for (const tk of tasks) {
        await post(`/api/cards/${id}/tasks/${tk.id}`, { finishState: true });
        await post(`/api/cards/${id}/tasks/${tk.id}`, { done: false, finish: { revert: true } }); // reopened, putting back what it wrote
        await post(`/api/cards/${id}/tasks/${tk.id}`, { comment: 'An update' });
        await post(`/api/cards/${id}/tasks/${tk.id}`, { done: true, preview: true, finish: { note: 'Done with this task today' } });
      }
      await post(`/api/students/${id}/withdraw`, { reason: 'Other', text: 'Gone', preview: true });
      await post(`/api/followup/${id}`, { action: 'note', text: 'Called' });
      await post('/api/tasks/seen', { ids: tasks.map((x) => x.id) });
    }
    const atStage2 = (id) => (rows.find((x) => x.row._id === id) || { row: {} }).row[S];
    // The seeding is there to be found: Admin sees all of it.
    const all = await owner('GET', '/api/data');
    assert.ok(/PayRem\d+w/.test(all.text) && /Ptnr\d+y/.test(all.text), 'Admin is sent the payment remark and the partner');
    const sample = rows[rows.length - 1].row._id;
    const ownerCard = await owner('GET', `/api/cards/${sample}`);
    assert.ok(/Payment made on/.test(ownerCard.text) && /through Ptnr/.test(ownerCard.text), 'Admin sees the notes and tasks made for the test');

    const GETS = ['/api/me', '/api/data', '/api/data?since=0', '/api/revision', '/api/today', '/api/tasks', '/api/tasks/unread', '/api/card-lists', '/api/followup',
      '/api/applicants', '/api/my-dashboard', '/api/my-team', '/api/mock-numbers', '/api/dashboard', '/api/insights', '/api/trends', '/api/direct-stats',
      '/api/branch-universities', '/api/application-partners', '/api/partner-choices', '/api/source-options', '/api/event-tags', '/api/activities', '/api/planning',
      '/api/templates', '/api/my-mail', '/api/push', '/api/b2b', '/api/agents', '/api/direct', '/api/apply-through', '/api/facts', '/api/course-watch', '/api/fact-courses',
      '/api/activity', '/api/backup/students.json', '/api/restore/backups', '/api/readings', '/api/partner-access', '/api/users', '/api/sessions', '/api/bookings',
      '/api/bookings/setup', '/api/bookings/slots', '/api/guidelines', '/api/students/search?q=Qz', '/api/students/search?q=Qz&wide=1', '/api/students/search?q=Ptnr',
      '/api/students/search?q=2037', '/api/students/search?q=8300', '/api/students/search?q=PayRem', '/api/students/search?q=07700', '/api/students/search?q=Ev1',
      '/incentive/api/data', '/incentive/api/students', '/incentive/', '/api/presence'];
    // Admin changes Incentive figures (Activity writes them; only Admin may read those lines, answer 65).
    assert.strictEqual((await owner('POST', '/incentive/api/unlock', { password: 'Demo Incentive 1' })).status, 200, 'Admin opens Incentive');
    const visaRow = rows.find(({ row }) => row[S] === 'Visa Issued');
    const vi = rows.indexOf(visaRow);
    const put = await owner('PUT', `/incentive/api/commissions/${visaRow.row._id}`, { enrollmentCommission: T.incentive(vi) + 1, flywireFeePayment: T.incentive(vi) + 2 });
    assert.strictEqual(put.status, 200, `Admin saves a commission: ${put.text.slice(0, 200)}`);
    const sheetId = visaRow.sheet.id;
    await owner('POST', `/incentive/api/advances/${encodeURIComponent(sheetId)}/additional`, { amount: String(T.incentive(vi) + 3), notes: `Bonus ${T.incNote(vi)}` });
    await owner('POST', `/incentive/api/advances/${encodeURIComponent(visaRow.sheet.name)}/additional`, { amount: String(T.incentive(vi) + 3), notes: `Bonus ${T.incNote(vi)}` });
    const unis = [...new Set(rows.map(({ row }) => row['UNIVERSITY NAME']).filter(Boolean))].slice(0, 30);
    GETS.push(`/api/application-partners?${unis.map((u) => `u=${encodeURIComponent(u)}`).join('&')}`, '/api/activity?q=Incentive', `/api/activity?q=${T.incNote(vi)}`, `/api/activity?q=${T.incentive(vi) + 1}`);
    for (const role of Object.keys(ROLES)) {
      const call = role === 'owner' ? owner : await client(role);
      for (const url of GETS) check(role, `GET ${url}`, await call('GET', url));
      // Each partner, agent and Partner University the account may open.
      for (const [list, key] of [['/api/b2b', 'partners'], ['/api/agents', 'partners'], ['/api/direct', 'universities']]) {
        const got = (await call('GET', list)).json;
        const items = got && Array.isArray(got[key]) ? got[key] : Array.isArray(got) ? got : [];
        for (const x of items.slice(0, 6)) if (x && x.id) check(role, `GET ${list}/:id`, await call('GET', `${list}/${x.id}`));
      }
      // Every student the account is sent on the sheet, and a few it is not: the card, its messages and documents.
      const data = (await call('GET', '/api/data')).json;
      const ids = new Set((data && data.sheets ? data.sheets : []).flatMap((s) => s.rows.map((r) => r._id)));
      // One of each stage and source.
      const byKey = new Map();
      rows.forEach(({ row }) => { const k = `${row[S]}|${row[SRC]}`; if (!byKey.has(k)) byKey.set(k, row._id); });
      const targets = [...byKey.values()];
      for (const id of targets) {
        const card = check(role, `GET /api/cards/${id}${ids.has(id) ? '' : ' (not on its sheet)'}`, await call('GET', `/api/cards/${id}`));
        const msgs = (card.json && card.json.card && card.json.card.messages) || [];
        for (const m of msgs.slice(-2)) check(role, `GET message of ${id}`, await call('GET', `/api/cards/${id}/messages/${m.id}`));
        check(role, `GET /api/followup/${id}`, await call('GET', `/api/followup/${id}`));
      }
      // The saves, on the students the account works on and some it only looks at: every answer, and every refusal.
      const mine = (data && data.sheets ? data.sheets : []).flatMap((s) => s.rows.map((r) => r._id));
      const atStage = (id) => (rows.find((x) => x.row._id === id) || { row: {} }).row[S];
      const order = ['Visa Issued', 'Visa Lodge', 'CAS Stage', 'Payment Stage', 'PCI Failed', 'Mock Stage', 'Application Stage', 'Hold', 'Withdrawn', 'Inquiry', 'Defer'];
      const saveOn = [...new Set(order.map((st) => mine.find((id) => atStage(id) === st)).filter(Boolean))];
      if (role !== 'owner') for (const id of saveOn) await saves(role, call, id);
      // Adding a student who is already there (another branch's, a student at Payment Stage): the refusal, and filling in what is missing.
      for (const { row } of rows.filter((x, k) => k % 37 === 0)) {
        const fields = { 'FIRST NAME': 'Someone', 'LAST NAME': 'Else', EMAIL: row.EMAIL, 'CONTACT NUMBER': row['CONTACT NUMBER'], 'STUDENT SOURCE': 'Visitor' };
        check(role, `POST /api/students/new (same email as ${row._id})`, await call('POST', '/api/students/new', { strict: true, fields }));
        check(role, `POST /api/students/new (same name as ${row._id})`, await call('POST', '/api/students/new', { strict: true, fields: { ...fields, 'FIRST NAME': row['FIRST NAME'], 'LAST NAME': row['LAST NAME'], EMAIL: '' } }));
        check(role, `POST /api/students/merge ${row._id}`, await call('POST', '/api/students/merge', { id: row._id, fields: { 'UNIVERSITY NAME': 'Somewhere' } }));
        check(role, `POST /api/students/check ${row._id}`, await call('POST', '/api/students/check', { rows: [{ email: row.EMAIL, phone: row['CONTACT NUMBER'] }] }));
      }
      // The small updates of the sheet after Admin changed a student's Remarks.
      const before = (await call('GET', '/api/revision')).json.revision;
      const other = rows[(rows.indexOf(ownRow(role) || rows[0]) + 3) % rows.length];
      const oi = rows.indexOf(other);
      await owner('POST', `/api/cards/${other.row._id}/sheet`, { fields: { REMARKS: `2 Dec 2026: Payment made on ${T.words(oi)}: ${comma(T.paid(oi))}. ${T.remark(oi)} again` } });
      check(role, 'GET /api/data?since=', await call('GET', `/api/data?since=${before}`));
      // The live stream while Admin saves a student.
      const own = ownRow(role) || rows[0];
      check(role, 'the live stream', await call.stream(() => owner('POST', `/api/cards/${own.row._id}/notes`, { text: 'A note from Admin' })));
    }
    if (leaks.length) {
      // One line per account, route and kind, with the first example.
      const groups = new Map();
      leaks.forEach((l) => { const k = l.replace(/ of student \d+ \([^)]*\)/, '').replace(/\/api\/(cards|followup)\/[\w-]+/, '/api/$1/:id').replace(/message of [\w-]+/, 'message').split(': ...')[0]; if (!groups.has(k)) groups.set(k, { n: 0, first: l }); groups.get(k).n += 1; });
      console.log([...groups.values()].map((g) => `${g.n} x ${g.first}`).join('\n'));
    }
    assert.strictEqual(leaks.length, 0, `${leaks.length} values sent to an account that may not see them`);
  });
}

test('the last check of every answer (Teams.maskAnswer): no Payment, CAS or Visa column for the three teams, no University Partner for those who do not see it', () => {
  const answer = { student: { row: { 'FIRST NAME': 'Asha', 'PAYMENT DATE': '2026-11-30', 'GROSS FEE': '', [P]: 'Navitas' } },
    tasks: [{ wrote: { columns: { 'CAS RECEIVED DATE': ['', '2026-12-01'], 'MOCK SCHEDULE 1': ['', '2026-11-01'] } } }] };
  const mock = Teams.maskAnswer({ role: 'staff', departments: ['mock'] }, answer);
  assert.deepStrictEqual(mock.student.row, { 'FIRST NAME': 'Asha', 'GROSS FEE': '' }, 'a value taken out, an empty key kept');
  assert.deepStrictEqual(mock.tasks[0].wrote.columns, { 'MOCK SCHEDULE 1': ['', '2026-11-01'] });
  assert.strictEqual(Teams.maskAnswer({ role: 'staff', departments: ['application'] }, answer).student.row[P], 'Navitas', 'the Application Team sees the partner');
  const branch = Teams.maskAnswer({ role: 'staff', departments: ['chitwan'] }, answer);
  assert.strictEqual(branch.student.row['PAYMENT DATE'], '2026-11-30', 'a branch is masked student by student, not here');
  assert.ok(!(P in branch.student.row), 'a branch never sees the partner');
  assert.strictEqual(Teams.maskAnswer({ role: 'admin', departments: [] }, answer), answer, 'Admin: the answer itself');
  assert.strictEqual(answer.student.row['PAYMENT DATE'], '2026-11-30', 'the answer given is never changed in place');
});

test('Reopen with "put back" leaves what the account may not change: a team never clears Admin\'s payment, nor a partner it does not see; Admin\'s own still works', { timeout: 300000 }, async (t) => {
  const { rows, client } = await leakServer(t);
  const owner = await client('owner');
  const at = rows.map((x, i) => ({ ...x, i })).filter(({ row }) => row[S] === 'Mock Stage');
  const rowOf = async (id) => (await owner('GET', '/api/data')).json.sheets.flatMap((s) => s.rows).find((r) => r._id === id);
  for (const [k, [who, tag]] of [['bikram', 'pmo'], ['asha', 'pap'], ['sunita', 'pfo']].map((x, n) => [n, x])) {
    const { row, i } = at[k];
    // The partner as the task wrote it, so only the rights keep it.
    assert.strictEqual((await owner('POST', `/api/cards/${row._id}/sheet`, { fields: { [P]: 'Made Up Partner' } })).status, 200);
    assert.strictEqual((await rowOf(row._id))[P], 'Made Up Partner', 'Admin set the partner');
    const call = await client(who);
    const r = await call('POST', `/api/cards/${row._id}/tasks/lk${String(i).padStart(4, '0')}${tag}`, { done: false, finish: { revert: true } });
    assert.strictEqual(r.status, 200, `${who} reopens: ${r.text.slice(0, 200)}`);
    assert.ok(r.json.left.includes('Payment, CAS and Visa details were left as they are (your team does not change them)'), `${who} is told: ${JSON.stringify(r.json.left)}`);
    assert.ok(!/2037|1,?1\d\d,?\d{3}/.test(JSON.stringify([r.json.undone, r.json.left])) && (who === 'asha' || !/Made Up Partner|Ptnr/.test(JSON.stringify([r.json.undone, r.json.left]))), `${who}: no value it may not see is named`);
    const now = await rowOf(row._id);
    assert.strictEqual(now['PAYMENT DATE'], T.day(i), `${who} leaves the Payment Date`);
    assert.strictEqual(now[PAID1], String(T.paid(i)), `${who} leaves the amount`);
    // The University Partner (answer 70 as clarified): the Mock Team's and the Follow-up Team's put-back never changes it; the
    // Application Team, which changes it, puts back what the task wrote, as Admin does below.
    if (who === 'asha') assert.strictEqual(now[P], row[P], `${who}: the University Partner put back as it was`);
    else assert.strictEqual(now[P], 'Made Up Partner', `${who}: the University Partner`);
  }
  // Admin's own put-back, on the payment task Admin finished: the day, the amount and the partner it wrote are put back.
  const { row, i } = at[3];
  const r = await owner('POST', `/api/cards/${row._id}/tasks/lk${String(i).padStart(4, '0')}tpy`, { done: false, finish: { revert: true } });
  assert.strictEqual(r.status, 200, r.text.slice(0, 200));
  const now = await rowOf(row._id);
  assert.strictEqual(now['PAYMENT DATE'], '', 'Admin puts the Payment Date back');
  assert.strictEqual(now[PAID1], '', 'Admin puts the amount back');
  assert.strictEqual(now[P], '', 'Admin puts the partner back');
});
