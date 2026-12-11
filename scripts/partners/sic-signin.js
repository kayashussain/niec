#!/usr/bin/env node
// Study Info Centre (agentsic.com) sign-in from a cloud session. READ STUDY-INFO-CENTRE-LOGIN.md FIRST.
//
// Why one held connection: agentsic.com ties the emailed device code to the internet address that asked for it,
// and a cloud container's outgoing address changes with every new connection. So this script opens ONE TLS
// connection through the agent proxy and keeps it open from the sign-in, through the code, to the second sign-in.
//
// Usage:  node scripts/partners/sic-signin.js <work-folder>      (work-folder outside the repository, e.g. the scratchpad)
//   1. It signs in. agentsic.com emails the owner a 6-character code (valid 15 minutes).
//   2. Ask the owner for the code; write it, alone, into <work-folder>/code.txt.
//   3. The script verifies the device, signs in again and writes <work-folder>/session.json {device, token, refreshToken}.
//   Progress is in <work-folder>/sic.log. It never prints or logs the password, the code or the tokens.
//
// The login (email and password) is NOT in this repository: it is read from the portal itself (B2B partner
// "Study Info Centre", Apply login), as Admin, using the cloud environment's NIEC_LIVE_URL / NIEC_ADMIN_USERNAME /
// NIEC_ADMIN_PASSWORD. Or set SIC_EMAIL and SIC_PASSWORD in the environment instead.
// Optional: SIC_DEVICE_ID = a device id that was verified before (may skip the code; untested).
'use strict';
const http = require('http'); const tls = require('tls'); const fs = require('fs'); const path = require('path'); const crypto = require('crypto');

const WORK = path.resolve(process.argv[2] || '');
if (!process.argv[2] || !fs.existsSync(WORK)) { console.error('Give a work folder outside the repository: node scripts/partners/sic-signin.js /path/to/folder'); process.exit(2); }
if (WORK.startsWith(path.resolve(__dirname, '../..'))) { console.error('The work folder must be outside the repository (the session file must never be committed).'); process.exit(2); }
const HOST = 'agentsic.com';
const DEVICE = process.env.SIC_DEVICE_ID || crypto.randomUUID();
const hide = (s) => s.replace(/"(token|refreshToken)":"[^"]+"/g, '"$1":"(hidden)"');
const log = (s) => { const line = new Date().toISOString().slice(11, 19) + ' ' + s; fs.appendFileSync(path.join(WORK, 'sic.log'), line + '\n'); console.log(line); };

function tunnel() {
  const proxyUrl = process.env.HTTPS_PROXY || process.env.https_proxy;
  const ca = fs.existsSync('/root/.ccr/ca-bundle.crt') ? fs.readFileSync('/root/.ccr/ca-bundle.crt') : undefined;
  if (!proxyUrl) return new Promise((res, rej) => { const t = tls.connect({ host: HOST, port: 443, servername: HOST }, () => res(t)); t.on('error', rej); });
  const proxy = new URL(proxyUrl);
  return new Promise((res, rej) => {
    const opts = { host: proxy.hostname, port: proxy.port, method: 'CONNECT', path: HOST + ':443', headers: { host: HOST + ':443' } };
    if (proxy.username) opts.headers['Proxy-Authorization'] = 'Basic ' + Buffer.from(decodeURIComponent(proxy.username) + ':' + decodeURIComponent(proxy.password)).toString('base64');
    const r = http.request(opts);
    r.on('connect', (resp, sock) => {
      if (resp.statusCode !== 200) return rej(new Error('proxy refused: ' + resp.statusCode + ' (is agentsic.com an allowed host?)'));
      const t = tls.connect({ socket: sock, servername: HOST, ca }, () => res(t)); t.on('error', rej);
    });
    r.on('error', rej); r.end();
  });
}

let sock; let buf = Buffer.alloc(0); let waiting = null;
function readResponse() {
  return new Promise((res) => {
    waiting = () => {
      const s = buf.toString('latin1'); const he = s.indexOf('\r\n\r\n'); if (he < 0) return;
      const head = s.slice(0, he); const status = +head.split(' ')[1];
      const cl = /content-length:\s*(\d+)/i.exec(head); const chunked = /transfer-encoding:\s*chunked/i.test(head);
      let body; let used;
      if (cl) { const n = +cl[1]; if (buf.length < he + 4 + n) return; body = buf.slice(he + 4, he + 4 + n); used = he + 4 + n; }
      else if (chunked) {
        let p = he + 4; const parts = [];
        for (;;) {
          const e = buf.indexOf('\r\n', p); if (e < 0) return;
          const size = parseInt(buf.slice(p, e).toString(), 16);
          if (size === 0) { if (buf.length < e + 4) return; used = e + 4; break; }
          if (buf.length < e + 2 + size + 2) return;
          parts.push(buf.slice(e + 2, e + 2 + size)); p = e + 2 + size + 2;
        }
        body = Buffer.concat(parts);
      } else return;
      buf = buf.slice(used); waiting = null; res({ status, body: body.toString('utf8') });
    };
    waiting();
  });
}
function send(method, p, headers, body) {
  const b = body ? Buffer.from(body) : null;
  let req = `${method} ${p} HTTP/1.1\r\nHost: ${HOST}\r\nConnection: keep-alive\r\nAccept: */*\r\nUser-Agent: Mozilla/5.0\r\n`;
  for (const [k, v] of Object.entries(headers || {})) req += `${k}: ${v}\r\n`;
  if (b) req += `Content-Length: ${b.length}\r\n`;
  sock.write(req + '\r\n'); if (b) sock.write(b);
  return readResponse();
}
const gql = (op, query, variables) => send('POST', '/graphql/v1/', { 'Content-Type': 'application/json', 'X-Client-Device-Id': DEVICE, Origin: 'https://' + HOST }, JSON.stringify({ operationName: op, variables, query }));
const AUTH = 'mutation tokenAuth($email: String!, $password: String!) { tokenAuth(email: $email, password: $password) { success errors token refreshToken user { id email firstName } } }';
const VERIFY = 'mutation VerifyDeviceEmailMutation($email: String!, $code: String!) { mfaEmail(email: $email, code: $code) { success __typename } }';

async function loginFromPortal() {
  if (process.env.SIC_EMAIL && process.env.SIC_PASSWORD) return { user: process.env.SIC_EMAIL, pass: process.env.SIC_PASSWORD };
  const base = process.env.NIEC_LIVE_URL;
  if (!base || !process.env.NIEC_ADMIN_USERNAME) throw new Error('No login: set SIC_EMAIL/SIC_PASSWORD, or NIEC_LIVE_URL and NIEC_ADMIN_USERNAME/PASSWORD');
  const lr = await fetch(base + '/api/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: process.env.NIEC_ADMIN_USERNAME, password: process.env.NIEC_ADMIN_PASSWORD }) });
  const ck = (lr.headers.get('set-cookie') || '').split(';')[0];
  try {
    const l = await (await fetch(base + '/api/b2b', { headers: { cookie: ck } })).json();
    const p = (l.partners || l.list || l).find((x) => /study ?info/i.test(x.name));
    if (!p || !p.applyUser || !p.applyPassword) throw new Error('The portal has no Apply login saved for the partner "Study Info Centre" (Partners > B2B partners)');
    return { user: p.applyUser, pass: p.applyPassword };
  } finally { await fetch(base + '/api/logout', { method: 'POST', headers: { cookie: ck } }); }
}

(async () => {
  const { user, pass } = await loginFromPortal();
  sock = await tunnel();
  sock.on('data', (d) => { buf = Buffer.concat([buf, d]); if (waiting) waiting(); });
  sock.on('close', () => log('connection closed'));
  const codeFile = path.join(WORK, 'code.txt'); try { fs.unlinkSync(codeFile); } catch (e) { /* none */ }
  let r = await gql('tokenAuth', AUTH, { email: user, password: pass });
  const save = (body) => { const j = JSON.parse(body).data.tokenAuth; fs.writeFileSync(path.join(WORK, 'session.json'), JSON.stringify({ device: DEVICE, token: j.token, refreshToken: j.refreshToken }), { mode: 0o600 }); log('SIGNED IN as ' + j.user.firstName + '. Session in ' + path.join(WORK, 'session.json') + ' (never print it; delete it when done)'); };
  if (/"success":true/.test(r.body)) { save(r.body); sock.end(); return; }
  log('sign in: ' + r.status + ' ' + hide(r.body).slice(0, 200));
  if (!/verification code|Device verification/i.test(r.body)) { log('Not a device-code answer: stop and read the message above (wrong password? account locked?). Do not retry in a loop.'); sock.end(); process.exit(1); }
  log('WAITING FOR CODE: ask the owner for the 6-character code emailed by agentsic.com and write it into ' + codeFile);
  let code = ''; let i = 0;
  while (!code && i < 170) { // about 14 minutes; the code is valid 15
    await new Promise((s) => setTimeout(s, 5000)); i += 1;
    try { code = fs.readFileSync(codeFile, 'utf8').trim().toUpperCase(); } catch (e) { /* not yet */ }
    if (!code && i % 5 === 0) await send('GET', '/logo.svg', {}); // keeps the one connection open
  }
  if (!code) { log('No code within 14 minutes; stopped. Run again only when the owner is ready (each run emails a new code).'); sock.end(); process.exit(1); }
  r = await gql('VerifyDeviceEmailMutation', VERIFY, { email: user, code });
  log('verify: ' + r.status + ' ' + r.body.slice(0, 160));
  r = await gql('tokenAuth', AUTH, { email: user, password: pass });
  if (/"success":true/.test(r.body)) save(r.body); else log('second sign in failed: ' + hide(r.body).slice(0, 200));
  try { fs.unlinkSync(codeFile); } catch (e) { /* gone */ }
  sock.end();
})().catch((e) => { log('ERROR ' + e.message); process.exit(1); });
