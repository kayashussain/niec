// Try the whole system on your own computer with made-up students, before anything goes to the server.
//
//   node scripts/local-demo.js            starts it at http://localhost:8080 with a fresh demo folder (demo-data/)
//   node scripts/local-demo.js --keep     starts it again on the demo folder as you left it
//   PORT=9000 node scripts/local-demo.js  another port
//
// Nothing here is a real student (see scripts/demo-data.js) and nothing leaves your computer: the server sends no email (Follow-up
// keeps each email as a preview on the student's card until a mailbox is set up).
// The demo folder is never in git. To start from nothing again, press Ctrl+C and run the command without --keep.
//
// Log in at /login with one of these (demo passwords only, they are nothing to do with the real site):
//   owner   Admin (sees everything, the Incentive page asks for "Demo Incentive 1")
//   chief   Manager (Admin's rights everywhere since version 1.6; never an Admin account or Admin's password)
//   asha    Application Team      bikram   Mock Team      sunita   Follow-up Team
//   chitwan Chitwan Branch        palpa    Palpa Branch
//   bd      Business Development  agentowner  an agent's owner   agentmember  an agent's team member
//   password for all of them: Demo-Password-2026

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { hashPassword } = require('../shared/accounts');
const { writeFileAtomic, localDate } = require('../shared/server-utils');
const { buildDemo } = require('./demo-data');

const root = path.join(__dirname, '..');
const dir = path.join(root, 'demo-data');
const studentsDir = path.join(dir, 'student-details');
const port = process.env.PORT || '8080';
const keep = process.argv.includes('--keep') && fs.existsSync(path.join(studentsDir, 'data.json'));

function write(name, data) { writeFileAtomic(path.join(studentsDir, name), JSON.stringify(data, null, 1)); }

if (!keep) {
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, 'counselor-incentive'), { recursive: true });
  fs.mkdirSync(studentsDir, { recursive: true });
  const demo = buildDemo({ today: localDate() });
  write('data.json', demo.workbook);
  write('cards.json', { cards: demo.cards });
  write('planning.json', demo.planning);
  // Proposed answer 99: a Study Info Centre card with a made-up login, read from the made-up portal below (scripts/sic-fake.js).
  write('b2b-partners.json', { universities: [...demo.b2b, { ...demo.b2b[0], id: 'b2b00000000c', name: 'Study Info Centre', city: 'Online', contacts: [{ name: 'Partner desk (demo)', email: 'sic@example.com', phone: '9800099997' }], commissionStructures: [], applyPortal: 'https://agentsic.com', applyEmail: '', applyUser: 'office@example.com', applyPassword: 'Demo-SIC-password' }] });
  write('agents.json', { universities: demo.agents });
  const hash = hashPassword('Demo-Password-2026');
  const person = (username, name, role, departments) => ({ id: require('crypto').randomBytes(8).toString('hex'), username, name, email: '', role, departments, passwordHash: hash, mustChangePassword: false, disabled: false, createdAt: new Date().toISOString() });
  const bikram = person('bikram', 'Bikram Demo', 'staff', ['mock']);
  write('users.json', { users: [
    person('owner', 'Owner Demo', 'admin', []), person('chief', 'Chief Demo', 'manager', []),
    person('asha', 'Asha Demo', 'staff', ['application']), bikram, person('sunita', 'Sunita Demo', 'staff', ['followup']), person('chitwan', 'Chitwan Branch Demo', 'staff', ['chitwan']), person('palpa', 'Palpa Branch Demo', 'staff', ['palpa']),
    // Answer 76: Business Development, and the first demo agent's owner and one of its team members (all made up).
    ...(process.env.SR360_BD === 'on' ? [person('bd', 'Bina BD Demo', 'staff', ['bd'])] : []), // answer 76.7: switched off for now
    { ...person('agentowner', 'Hari Agent (demo)', 'agent', []), agent: demo.agents[0].id, agentOwner: true },
    { ...person('agentmember', 'Gita Agent Team (demo)', 'agent', []), agent: demo.agents[0].id, agentOwner: false },
  ] });
  // One agent registration waiting for approval (answer 76.1; made up, its password is the demo password). Answer 83: the first demo
  // agent and this request have made-up bank details, a made-up logo and a tiny made-up certificate PDF (scripts/demo-data.js).
  const papers = require('./demo-data').seedAgentPapers(studentsDir, { agentId: demo.agents[0].id, agentName: demo.agents[0].name, requestId: 'a9e000000001', requestCompany: 'Everest Pathways' });
  write('agent-requests.json', { requests: [{ id: 'a9e000000001', company: 'Everest Pathways (demo)', owner: 'Mina Sherpa (demo)', email: 'mina@example.com', phone: '+977 9800011122', place: 'Kathmandu, Nepal',
    address: 'Putalisadak, Kathmandu (demo)', website: 'https://example.com', username: 'everestdemo', passwordHash: hash, ...(papers || {}), status: 'pending', at: new Date(Date.now() - 2 * 3600000).toISOString() }] });
  // Proposed answer 85: Business Development's onboarding ticks and contact log for the first demo agent (made up): two steps ticked,
  // a call and a visit, the visit's next step due yesterday (so it shows on Business Development's Today).
  {
    const ago = (n) => new Date(Date.now() - n * 86400000);
    const ymd = (n) => localDate(ago(n));
    write('agent-bd.json', { agents: { [demo.agents[0].id]: {
      checks: { registration: { at: ago(40).toISOString(), by: 'Owner Demo', byId: 'demo' }, agreement: { at: ago(35).toISOString(), by: 'Owner Demo', byId: 'demo' } },
      contacts: [
        { id: 'dbc000000001', type: 'Call', date: ymd(20), said: 'Talked through the January intake and the documents each student needs (demo).', next: '', nextDate: '', by: 'Owner Demo', byId: 'demo', at: ago(20).toISOString() },
        { id: 'dbc000000002', type: 'Visit', date: ymd(6), said: 'Visited the office; two counsellors there want a short training on the portal (demo).', next: 'Give the first training on the portal', nextDate: ymd(1), by: 'Owner Demo', byId: 'demo', at: ago(6).toISOString() },
      ],
    } } });
  }
  // The Mock Team's Bookings (made up): Bikram's link set up, slots Sunday to Friday, and a few mocks booked by made-up students at
  // Mock Stage (one already over and not answered, so the window after a mock shows).
  write('mock-bookings.json', demoBookings(demo.workbook, bikram.id));
  // Universities with courses and dates of every kind for the intakes after January (version 1.6, scripts/demo-data.js).
  require('./demo-data').seedDemoUniversities(studentsDir, localDate());
  // Agent portal round 6 (Closing soon, made up): courses whose pages already carry apply-by dates in the next 21 days (Universities'
  // demo data) shortlisted on the first demo agent's students at Application Stage, so the agent's Today and Dashboard show the list.
  try {
    const cardsNow = JSON.parse(fs.readFileSync(path.join(studentsDir, 'cards.json'), 'utf8'));
    const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
    const apps = sheet.rows.filter((r) => r['RECEIVING PARTNER'] === demo.agentName && r['APPLICATION STATUS'] === 'Application Stage' && !(cardsNow.cards[r._id] && (cardsNow.cards[r._id].options || []).length));
    const add = (row, list, k) => { if (!row) return; const c = cardsNow.cards[row._id] || { profile: {}, notes: [], options: [], messages: [], tasks: [] }; c.options = [...(c.options || []), ...list.map(([university, course], i) => ({ id: `d6c0000000${k}${i}`, universityId: '', university, course, level: 'Postgraduate', intake: 'January 2027', addedAt: new Date().toISOString(), addedBy: 'Hari Agent (demo)' }))]; cardsNow.cards[row._id] = c; };
    add(apps[0], [['University of Surrey', 'MSc Business Analytics'], ['University of Brighton', 'MSc Marketing'], ['University of Hertfordshire', 'MSc Data Science'], ['University of York', 'MSc Management']], 1);
    write('cards.json', cardsNow);
  } catch (e) { console.error('[demo closing soon]', e.message); }
  // Answer 80.4: one document the agent uploaded for its first student (a made-up one-page PDF), so the agent's Documents show one.
  try {
    const sheet = demo.workbook.sheets[demo.workbook.sheets.length - 1];
    const row = sheet.rows.find((r) => r['RECEIVING PARTNER'] === demo.agentName && demo.cards[r._id]);
    if (row) {
      const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj 3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
      const files = require('../student-details/student-files').createStudentFiles({ dir: studentsDir });
      files.save(row._id, 'passport', [row['FIRST NAME'], row['LAST NAME']].filter(Boolean).join(' '), '.pdf', pdf, `Hari Agent (demo), ${demo.agentName}`);
    }
  } catch (e) { console.error('[demo document]', e.message); }
  console.log('Made a fresh demo folder with', demo.workbook.sheets.reduce((n, s) => n + s.rows.length, 0), 'made-up students.');
}

function demoBookings(workbook, owner) {
  const { newestSheet } = require('../shared/teams');
  const sheet = newestSheet(workbook.sheets.filter((x) => !x.hidden));
  const rows = (sheet ? sheet.rows : []).filter((r) => r['APPLICATION STATUS'] === 'Mock Stage' && r.EMAIL).slice(0, 5);
  const slots = [['10:00', '10:30'], ['11:30', '12:30'], ['15:30', '16:00']];
  const weekly = { 0: slots, 1: slots, 2: slots, 3: slots, 4: slots, 5: [['10:00', '13:00']] };
  const addDays = (n) => { const t = new Date(localDate() + 'T00:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
  const plan = [[-1, '11:30'], [1, '10:00'], [1, '15:30'], [2, '11:30'], [3, '10:00']];
  const bookings = rows.map((r, i) => {
    const next = [1, 2, 3, 4].find((n) => !r[`MOCK SCHEDULE ${n}`]) || 4;
    return { id: require('crypto').randomBytes(6).toString('hex'), token: require('crypto').randomBytes(18).toString('base64url'), owner, day: addDays(plan[i][0]), time: plan[i][1], minutes: 30,
      name: [r['FIRST NAME'], r['LAST NAME']].filter(Boolean).join(' '), email: String(r.EMAIL).toLowerCase(), phone: r['CONTACT NUMBER'] || '', rowId: r._id, mock: next,
      university: r['UNIVERSITY NAME'] || '', course: r['COURSE NAME'] || '', status: 'booked', at: new Date().toISOString(), siteUrl: '', answer: null, sent: { dayBefore: true, hourBefore: true } };
  });
  return { people: { [owner]: { slug: 'bikram', shown: 'Bikram, Mock Team', teams: 'https://teams.live.com/meet/9300000000000?p=DemoOnly', email: '', minutes: 30, weekly, dates: {}, ahead: 30, notice: 60 } }, bookings };
}

console.log(`\nStarting the system at http://localhost:${port}\nLog in as owner (Admin), chief (Manager), asha, bikram, sunita, chitwan, palpa, agentowner or agentmember. The agent registration page is /agent-register. Password: Demo-Password-2026\nPress Ctrl+C to stop.\n`);
// The made-up Study Info Centre portal (proposed answer 99) on the next port: the demo's Connect window signs in there (code ABC123).
const sicPort = String(Number(port) + 1);
require('./sic-fake').startSicFake({ port: Number(sicPort) }).catch(() => {});
const env = { ...process.env, SIC_BASE_URL: `http://127.0.0.1:${sicPort}`, SR360_DEMO: '1', HOST: '127.0.0.1', PORT: port, STUDENT_DETAILS_DATA_DIR: studentsDir, COUNSELOR_DATA_DIR: path.join(dir, 'counselor-incentive'), INCENTIVE_PASSWORD: process.env.INCENTIVE_PASSWORD || 'Demo Incentive 1' };
const child = spawn(process.execPath, [path.join(root, 'student-details', 'server.js')], { env, stdio: 'inherit' });
child.on('exit', (code) => process.exit(code || 0));
process.on('SIGINT', () => child.kill('SIGINT'));
process.on('SIGTERM', () => child.kill('SIGTERM'));
