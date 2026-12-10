// The agent round 4 (10 to 11 Dec 2026, the owner: "keep improving the agent portal and then Business Development"). Made-up data only.
// Two defaults chosen for the owner (the recommended options, the owner to confirm), and the faults the zoom and accessibility pass
// found that are not about the screen width (test/agent-zoom.test.js holds the browser checks):
//   a. Business Development gives the agent itself a task on its agents' students (team 'agent', as Admin, the Manager and the
//      Application Team do), only while Business Development is switched on; the agent reads it as any task from NIEC.
//   b. The health list's trend compares this intake with the SAME POINT of the last intake (as many days before its first start month
//      as today is before this intake's), counted from saved days only, not with the finished intake.
//   c. One university's page had no Shortlist for an agent (Find course from the agent's card ended where it could not shortlist).
//   d. Accessibility: the greys under 4.5:1, the intake list's role, the Mock list's terms, the task arrow's label, the card's frame
//      out of the Tab order, the trend arrow's label.
//   e. A long task on Today (Admin's and the teams') was cut mid-word with no "...": the line is a flex box, so its ellipsis never showed.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const { agentDemo } = require('./helpers/agent-demo');
const IntakeWindow = require('../student-details/intake-window');
const { localDate } = require('../shared/server-utils');

const ROOT = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const DAY = 86400000;
const DASHES = new RegExp('[' + String.fromCharCode(0x2013) + String.fromCharCode(0x2014) + ']');

test('round 4, a: Business Development gives the agent a task on its agents\' students while it is on; the agent reads it', { timeout: 120000 }, async (t) => {
  const { demo, agent, client } = await agentDemo(t);
  const rows = demo.workbook.sheets.flatMap((s) => s.rows);
  const mine = rows.find((r) => r['RECEIVING PARTNER'] === agent.name);
  const bd = await client('bd');
  const card = await bd('GET', `/api/cards/${mine._id}`);
  assert.strictEqual(card.status, 200);
  const choice = (card.json.assignTeams || []).find((x) => x.id === 'agent');
  assert.ok(choice && choice.label === `The agent: ${agent.name}`, 'BD is offered the student\'s own agent');
  const given = await bd('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Please send the latest bank statement (made up).' });
  assert.strictEqual(given.status, 200, given.text);
  const task = given.json.card.tasks.find((x) => x.team === 'agent' && /bank statement/.test(x.text));
  assert.ok(task && task.agent === agent.id, 'the student\'s own agent, never one sent by hand');
  // The agent's owner and team member see it as an ordinary task from NIEC.
  for (const who of ['agentowner', 'agentmember']) {
    const seen = await (await client(who))('GET', '/api/tasks');
    assert.ok(JSON.stringify(seen.json).includes('latest bank statement'), `${who} sees the task`);
  }
  // Never a partner's name in what the agent reads, from BD either.
  const named = await bd('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Adventus needs the passport.' });
  assert.strictEqual(named.status, 400);
  // Not on a student of no agent; the other teams still never give the agent a task.
  const office = rows.find((r) => !r['RECEIVING PARTNER'] && String(r['STUDENT SOURCE'] || '') !== 'Agent');
  if (office) assert.ok([403, 404].includes((await bd('POST', `/api/cards/${office._id}/tasks`, { team: 'agent', tag: 'other', text: 'x' })).status));
  for (const who of ['bikram', 'chitwan', 'sunita']) {
    const r = await (await client(who))('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Send the passport.' });
    assert.ok([403, 404].includes(r.status), `${who} cannot give the agent a task`);
  }
});

test('round 4, a: with Business Development switched off, a BD login gives the agent no task', { timeout: 120000 }, async (t) => {
  const { demo, agent, client } = await agentDemo(t, { bd: false });
  const mine = demo.workbook.sheets.flatMap((s) => s.rows).find((r) => r['RECEIVING PARTNER'] === agent.name);
  const bd = await client('bd');
  const r = await bd('POST', `/api/cards/${mine._id}/tasks`, { team: 'agent', tag: 'documents', text: 'Please send the passport.' });
  assert.ok([403, 404].includes(r.status), `refused while off: ${r.status}`);
  const src = read('student-details/portal-api.js');
  assert.match(src, /const bdGivesAgentTasks = \(user\) => process\.env\.SR360_BD === 'on' && Teams\.watchOnly\(user\);/);
});

// The first day of an intake's first start month, as the rule reads it (January: 1 Jan; April/May: 1 Apr; September: 1 Sep).
function firstStart(name) {
  const k = IntakeWindow.seasonKey(name);
  const s = IntakeWindow.SEASONS.find((x) => x.main === k % 12);
  return `${Math.floor(k / 12)}-${String(s.months[0] + 1).padStart(2, '0')}-01`;
}
const plus = (iso, n) => new Date(Date.parse(iso + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);

test('round 4, b: the health list compares this intake with the same point of the last intake, not the finished one', { timeout: 120000 }, async (t) => {
  let intake = ''; let prev = ''; let asOf = '';
  const { client, agent } = await agentDemo(t, {
    mutate(demo, agent) {
      const shown = demo.workbook.sheets.filter((s) => !s.hidden);
      intake = IntakeWindow.workedSheet(shown).name;
      const order = shown.map((s) => s.name).sort((a, b) => IntakeWindow.seasonKey(b) - IntakeWindow.seasonKey(a));
      prev = order[order.indexOf(intake) + 1];
      const lead = Math.round((Date.parse(firstStart(intake) + 'T00:00:00Z') - Date.parse(localDate() + 'T00:00:00Z')) / DAY);
      asOf = plus(firstStart(prev), -lead);
      const sheet = demo.workbook.sheets.find((s) => s.name === prev);
      // Every student of the last intake was added, applied and got the visa after that day, except the agent's first one (all on or
      // before it); the agent's second one did everything the day after: the finished intake counts both, the same point one.
      sheet.rows.forEach((row) => {
        const c = demo.cards[row._id] || (demo.cards[row._id] = { profile: {}, notes: [], tasks: [], options: [], messages: [] });
        c.profile = { ...(c.profile || {}), inquiryDate: plus(asOf, 10) };
        c.options = [];
        row['APPLICATION SUBMISSION DATE'] = ''; row['OFFER RECEIVED DATE'] = ''; row['VISA RECEIVED DATE'] = ''; row['UNIVERSITY NAME'] = ''; row['COURSE NAME'] = '';
        if (row['RECEIVING PARTNER'] === agent.name) row['RECEIVING PARTNER'] = '';
        if (String(c.profile.sourceDetail || '') === agent.name) c.profile.sourceDetail = '';
      });
      const [first, second] = sheet.rows;
      for (const [row, day] of [[first, asOf], [second, plus(asOf, 1)]]) {
        row['RECEIVING PARTNER'] = agent.name;
        demo.cards[row._id].profile.inquiryDate = day;
        row['UNIVERSITY NAME'] = 'University of Made Up'; row['COURSE NAME'] = 'BSc Made Up';
        row['APPLICATION SUBMISSION DATE'] = day;
        row['VISA RECEIVED DATE'] = day;
      }
    },
  });
  const h = await (await client('bd'))('GET', '/api/bd/health?intake=' + encodeURIComponent(intake));
  assert.strictEqual(h.status, 200, h.text);
  const agentRow = h.json.agents.find((a) => a.id === agent.id);
  assert.ok(agentRow && agentRow.trend, 'a trend against the last intake');
  assert.strictEqual(agentRow.trend.intake, prev);
  assert.strictEqual(agentRow.trend.asOf, asOf, 'the same number of days before its first start month');
  assert.deepStrictEqual({ s: agentRow.trend.students, a: agentRow.trend.applications, v: agentRow.trend.visas }, { s: 1, a: 1, v: 1 },
    'only what was saved on or before that day (the finished intake would count 2, 2, 2)');
  // The page says which day of the last intake it compares with.
  assert.match(read('student-details/bd-health.js'), /at the same point \(/);
  assert.match(read('student-details/bd-health.js'), /class="bd-trend \$\{diff > 0 \? 'is-up' : 'is-down'\}" role="img"/);
});

test('round 4, c to e: the faults found, fixed where they live', () => {
  // c. An agent shortlists on one university's page, as on the list.
  assert.match(read('student-details/university-page.js'), /const team = \(\) => !BACKUP && me\.role && \(me\.role === 'agent' \|\| !\(window\.TeamRules && window\.TeamRules\.isReadOnly\(me\)\)\);/);
  // d. Greys a reader can read (4.5:1 at least) on the agent's pages, the card and the Dashboards.
  const portal = read('student-details/agent-portal.css');
  assert.ok(!/\.ag-no \{ color: #9aa1ac/.test(portal) && !/\.agp-none[^{]*\{[^}]*color: #9aa1ac/.test(portal), 'no #9aa1ac text on the agent pages');
  const card = read('student-details/simple-card.css');
  assert.match(card, /#view#view#view#view#view\.nc \.is-none \{ color: var\(--nc-muted\) !important; \}/);
  assert.match(read('shared/canvas-dashboard.css'), /\.bd-dl\.is-run \{ background: #f0f2f5 !important; color: #5c636e !important; \}/);
  assert.match(read('student-details/universities-green.css'), /\.up-cchip-n \{ color: #5c636e !important;/);
  // The intake list: the listbox holds only its options (the search box sits outside it).
  const html = read('student-details/index.html');
  assert.match(html, /<div class="as-intake-list" id="intakeList" hidden>/);
  assert.match(html, /<div class="as-intake-rows" id="sheetTabsList" role="listbox" aria-label="Intakes"><\/div>/);
  assert.match(read('student-details/student-page.js'), /const list = el\('dl', 'nc-rows lg-mock-list'\);/);
  assert.match(read('student-details/portal-ui.js'), /a\.setAttribute\('role', 'img'\); a\.setAttribute\('aria-label', 'to'\);/);
  assert.ok(!/frame\.tabIndex = -1/.test(read('student-details/card-drawer.js')), 'the card in the side panel stays in the Tab order');
  // e. The task line's words shrink and end in "..." (built into chrome.css by scripts/build-chrome.js).
  const chrome = read('shared/chrome.css');
  assert.ok((chrome.match(/\.tdx-task > span:not\(\.tdx-kind\) \{ min-width: 0 !important; overflow: hidden !important; text-overflow: ellipsis !important; \}/g) || []).length >= 2, 'Admin\'s Today and the teams\' Today');
  for (const f of ['student-details/bd-api.js', 'student-details/bd-health.js', 'student-details/portal-api.js', 'scripts/build-chrome.js', 'test/agent-round4.test.js', 'test/agent-zoom.test.js', 'test/helpers/agent-demo.js']) {
    assert.ok(!DASHES.test(read(f)), `no en or em dash in ${f}`);
  }
});
