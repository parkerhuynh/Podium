#!/usr/bin/env node
'use strict';
// Can people sign in to Podium right now? Run every 15 minutes by .github/workflows/signin.yml, from outside
// Cloudflare, so it also notices when Podium Cloud itself is down or over its daily limit.
// It signs in to an account made only for this (its email and password come from PODIUM_REPORTS_KEY, so nobody else can
// lock it), which reads and writes like a real sign-in, and checks that Continue with Google still leads to Google.
// Prints what's wrong and exits 1, or exits 0.
const crypto = require('crypto'), fs = require('fs'), path = require('path');

async function check(base, key) {
  const id = s => crypto.createHash('sha256').update(`signin-check ${s} ${key}`).digest('hex');
  const get = (p, o) => fetch(base + p, { redirect: 'manual', signal: AbortSignal.timeout(20000), ...o });
  const ask = async mode => {
    const r = await get('/auth/password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ mode, email: `check-${id('email').slice(0, 16)}@podium.invalid`, password: id('password'), name: 'Sign-in check' }) });
    return { status: r.status, ...(await r.json().catch(() => ({}))) };
  };
  const bad = [];
  try {
    let r = await ask('signin');
    if (r.err === 'SIGN-1') r = await ask('signup'); // the first run makes the account
    if (!r.code) bad.push(`Email sign-in answered ${r.status}${r.err ? ' ' + r.err : ''}: ${r.error || 'no readable answer'}`); // never print r.code: it's the account's sync code
  } catch (e) { bad.push('Email sign-in: ' + why(e)); }
  try {
    const n = crypto.randomBytes(24).toString('hex'), r = await get('/auth/start?n=' + n), to = r.headers.get('location') || '';
    if (r.status !== 302 || !/^https:\/\/accounts\.google\.com\/.*[?&]client_id=[^&]/.test(to)) bad.push(`Google sign-in answered ${r.status} instead of going to Google`);
    const p = await (await get('/auth/poll?n=' + n)).json();
    if (!p.wait) bad.push('Google sign-in: the app can’t ask whether you finished');
  } catch (e) { bad.push('Google sign-in: ' + why(e)); }
  return bad;
}
const why = e => `couldn’t reach Podium Cloud (${(e.cause && e.cause.code) || e.name})`;

module.exports = { check };
if (require.main === module) (async () => {
  const base = fs.readFileSync(path.join(__dirname, '../cloud/url.txt'), 'utf8').trim(), key = (process.env.PODIUM_REPORTS_KEY || '').trim();
  if (!key) { console.log('The PODIUM_REPORTS_KEY repository secret is missing, so sign-in can’t be checked.'); process.exit(1); }
  let bad;
  for (let i = 0; i < 3; i++) { // a blip isn't worth an email: it has to fail three times in a row
    if (i) await new Promise(r => setTimeout(r, 30000));
    bad = await check(base, key); if (!bad.length) break;
  }
  console.log(bad.length ? bad.map(b => '- ' + b).join('\n') : 'Sign-in works.');
  process.exit(bad.length ? 1 : 0);
})();
