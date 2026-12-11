// A made-up Study Info Centre portal (proposed answer 99), for the tests and the demo only: it answers the sign-in, the emailed code,
// the refresh and the course search the way agentsic.com's own page script expects (sic-reader.js), with invented courses. Nothing here
// is a real login, code or course; it never reaches the real portal.
//
//   const fake = await startSicFake({ email, password, code: 'ABC123' })   ->  { url, close, log, state }
//   node scripts/sic-fake.js 8252                                           a fake on that port (the demo: SIC_BASE_URL)
'use strict';
const http = require('http');
const crypto = require('crypto');

// The courses as the course search lists them (the field names of the portal's own course rows; the values are invented).
const place = (city, country) => ({ address: { continent: { country: { name: country, state: { name: '', city: { name: city, suburb: { street_name: '' } } } } } } });
const course = (id, institute, name, { level = '', fee = 0, term = 'Year', months = [['January', 'Open', 'November', '30']], city = 'London', country = 'United Kingdom', duration = 1, per = 'Year' } = {}) => ({
  id, name, slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'), institute, institute_id: 1000 + institute.length, institute_slug: institute.toLowerCase().replace(/[^a-z0-9]+/g, '-'), institute_logo: '',
  degree_level: level, duration, per_duration: per, study_mode: 'On campus', address: [place(city, country)],
  fees: fee ? [{ international: fee, currency: 'GBP', fee_term: term }] : [], application_fee: [],
  intake: months.map(([month, status, applyMonth, applyDate, year]) => ({ month, status, apply_month: applyMonth, apply_date: applyDate, application_remark: '', ...(year ? { year } : {}) })),
});
const COURSES = [
  course(1, 'University of Hertfordshire', 'MSc Data Science', { level: 'Postgraduate', fee: 16950, months: [['January', 'Open', 'November', '15'], ['May', 'Open', 'March', '31'], ['September', 'Closed', 'July', '1']], city: 'Hatfield' }),
  course(2, 'University of Hertfordshire', 'MBA International Business', { level: 'Postgraduate', fee: 17500, months: [['May', 'Open', 'March', '31']], city: 'Hatfield' }),
  course(3, 'University of Hertfordshire', 'BSc (Hons) Computer Science', { level: 'Undergraduate', fee: 16500, duration: 3, months: [['September', 'Open', 'July', '15']], city: 'Hatfield' }),
  course(4, 'York St John University', 'MA Media Production', { level: 'Postgraduate', fee: 14000, months: [['January', 'Open', 'December', '1'], ['May', 'Open', 'April', '1']], city: 'York' }),
  course(5, 'York St John University', 'MSc Project Management', { level: 'Postgraduate', fee: 13500, months: [['January', 'Open', 'December', '1']], city: 'London' }),
  course(6, 'Made-up University of Testshire', 'BA (Hons) Business Management', { level: 'Undergraduate', fee: 12000, duration: 3, months: [['September', 'Open', 'August', '1']], city: 'Testford' }),
  course(7, 'Aarhus University', 'MSc Economics', { level: 'Postgraduate', fee: 15000, months: [['September', 'Open', 'January', '15']], city: 'Aarhus', country: 'Denmark' }),
  course(8, 'University of Hertfordshire', 'Foundation Year in Business', { level: 'Foundation', fee: 0, months: [['January', 'Open', '', '']], city: 'Hatfield' }),
  // As a signed-in reading showed the answer on 11 Dec 2026: the month as its number, the fee with fee_year, no address, a url.
  // Universities other partners give no April/May course of (made-up courses; the names as Study Info Centre writes them).
  course(10, 'Brunel University', 'MSc Made-up Engineering', { level: 'Postgraduate', fee: 23000, months: [['May', 'Open', 'March', '1']], city: 'Uxbridge' }),
  course(11, 'Northumbria University London Campus', 'MSc Made-up Management', { level: 'Postgraduate', fee: 16000, months: [['May', 'Open', 'March', '15']], city: 'London' }),
  course(12, 'Ulster University', 'MSc Made-up Computing', { level: 'Postgraduate', fee: 15500, months: [['May', 'Open', 'April', '1']], city: 'Birmingham' }),
  course(13, 'University of Roehampton', 'MBA Made-up Leadership', { level: 'Postgraduate', fee: 0, months: [['June', 'Open', 'April', '20']], city: 'London' }),
  { id: 14, name: 'MSc Old Fee Studies', institute: 'University of Hertfordshire', institute_id: 1026, degree_level: 'Postgraduate', duration: 1, intake: [{ month: 'May' }], fees: [{ currency: 'GBP', international: 9999, fee_year: '2021' }] },
  { id: 9, name: 'MSc Cyber Security', institute: 'York St John University', institute_id: 1020, degree_level: 'Postgraduate', duration: 1, intake: [{ month: '4' }], fees: [{ currency: 'GBP', international: 15500, fee_year: '2027' }], url: 'https://example.com/made-up-course' },
];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const monthNo = (m) => (/^\d+$/.test(String(m)) ? String(Number(m)) : String(MONTHS.indexOf(String(m).toLowerCase()) + 1));

const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const jwt = (email, secs) => `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ email, exp: Math.floor(Date.now() / 1000) + secs })}.${crypto.randomBytes(16).toString('base64url')}`;

function startSicFake({ email = 'office@example.com', password = 'Demo-SIC-password', code = 'ABC123', courses = COURSES, tokenSeconds = 300, codeSeconds = 900, port = 0, alwaysCode = false, failSearch = 0, failPages = {}, deadPages = [] } = {}) {
  const state = { verified: new Set(), pending: null, tokens: new Map(), refresh: new Map(), codesSent: 0, failSearch, failPages: { ...failPages }, deadPages: new Set(deadPages) };
  const log = [];
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => { raw += c; if (raw.length > 1e6) req.destroy(); });
    req.on('end', () => {
      const send = (status, obj) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
      const device = String(req.headers['x-client-device-id'] || '');
      const u = new URL(req.url, 'http://x');
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch (e) { body = {}; }
      log.push({ at: Date.now(), method: req.method, path: u.pathname, search: u.search, filters: u.pathname.includes('fetch-course') ? body : undefined, op: body.operationName || '', device, auth: String(req.headers.authorization || '').split(' ')[0] || '' });
      if (req.method === 'POST' && u.pathname === '/graphql/v1/') {
        const v = body.variables || {};
        if (body.operationName === 'tokenAuth') {
          if (v.email !== email || v.password !== password) return send(200, { errors: [{ message: 'Please enter valid credentials', status: 400, success: false }], data: { tokenAuth: null } });
          if (alwaysCode || !state.verified.has(device)) {
            state.pending = { device, email: v.email, code, until: Date.now() + codeSeconds * 1000 };
            state.codesSent += 1;
            return send(200, { errors: [{ message: { message: 'New Login Detected! Device verification code required! A verification code is sent to your email address. Please check it. ', is_device_verified: false, expires_in_seconds: codeSeconds }, status: 400, success: false }], data: { tokenAuth: null } });
          }
          const t = jwt(email, tokenSeconds); const r = crypto.randomBytes(20).toString('hex');
          state.tokens.set(t, Date.now() + tokenSeconds * 1000); state.refresh.set(r, true);
          return send(200, { data: { tokenAuth: { success: true, errors: null, token: t, refreshToken: r, isTerminatedAgent: false } } });
        }
        if (body.operationName === 'VerifyDeviceEmailMutation') {
          const p = state.pending;
          if (!p || p.device !== device) return send(200, { errors: [{ message: { error: 'No pending verification found' }, status: 400, success: false }], data: { mfaEmail: null } });
          if (Date.now() > p.until) return send(200, { errors: [{ message: { error: 'This code has been expired. Please try resending a new one' }, status: 400, success: false }], data: { mfaEmail: null } });
          if (String(v.code).toUpperCase() !== p.code) return send(200, { errors: [{ message: { error: 'Invalid verification code' }, status: 400, success: false }], data: { mfaEmail: null } });
          state.verified.add(device); state.pending = null;
          return send(200, { data: { mfaEmail: { success: true, __typename: 'MfaEmail' } } });
        }
        if (body.operationName === 'RefreshToken') {
          if (!state.refresh.has(v.refreshToken)) return send(200, { errors: [{ message: 'Invalid refresh token' }], data: { refreshToken: null } });
          const t = jwt(email, tokenSeconds); state.tokens.set(t, Date.now() + tokenSeconds * 1000);
          return send(200, { data: { refreshToken: { token: t, refreshToken: v.refreshToken } } });
        }
        return send(400, { errors: [{ message: 'Unknown operation' }] });
      }
      if (req.method === 'POST' && u.pathname === '/api/sic-proxy/fetch-course/') {
        const m = /^JWT (.+)$/.exec(String(req.headers.authorization || ''));
        if (!m || !(state.tokens.get(m[1]) > Date.now())) return send(401, { error: 'Authentication required' });
        if (state.failSearch > 0) { state.failSearch -= 1; return send(500, { error: 'Server Error' }); }
        const page = Math.max(1, Number(u.searchParams.get('page')) || 1);
        if (state.deadPages.has(page)) return send(502, { error: 'Bad gateway' });
        if (state.failPages[page] > 0) { state.failPages[page] -= 1; return send(500, { error: 'Server Error' }); }
        const per = Math.max(1, Math.min(100, Number(u.searchParams.get('per_page')) || 10));
        const list = courses.filter((c) => (!body.course || c.name.toLowerCase().includes(String(body.course).toLowerCase())) && (!Array.isArray(body.intakes) || !body.intakes.length || (c.intake || []).some((i) => body.intakes.includes(monthNo(i.month)))));
        return send(200, { data: list.slice((page - 1) * per, page * per), meta: { total: list.length, last_pages: Math.max(1, Math.ceil(list.length / per)) } });
      }
      return send(404, { error: 'Not found' });
    });
  });
  return new Promise((resolve) => server.listen(port, '127.0.0.1', () => resolve({ url: `http://127.0.0.1:${server.address().port}`, port: server.address().port, log, state, close: () => new Promise((r) => server.close(r)) })));
}

module.exports = { startSicFake, COURSES };

if (require.main === module) {
  startSicFake({ port: Number(process.argv[2]) || 8252 }).then((f) => console.log(`Made-up Study Info Centre at ${f.url} (login office@example.com / Demo-SIC-password, code ABC123)`));
}
