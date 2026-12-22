'use strict';
// The sign-in check (tools/check-signin.js) against a pretend Podium Cloud: quiet when sign-in works, and it says what broke.
const test = require('node:test'), assert = require('node:assert/strict'), http = require('http');
const { check } = require('../tools/check-signin');

test('the sign-in check', async () => {
  let made = null, broken = '';
  const s = http.createServer((q, r) => {
    let b = ''; q.on('data', d => b += d).on('end', () => {
      const out = (c, o, h) => { r.writeHead(c, { 'content-type': 'application/json', ...h }); r.end(typeof o === 'string' ? o : JSON.stringify(o)); };
      if (q.url.startsWith('/auth/start')) return broken === 'google' ? out(503, 'no keys') : out(302, '', { location: 'https://accounts.google.com/o/oauth2/v2/auth?client_id=abc' });
      if (q.url.startsWith('/auth/poll')) return out(200, { wait: true });
      if (broken === 'limit') return out(503, { error: 'over its limit', err: 'CLOUD-1' });
      if (broken === 'page') return out(500, 'error code: 1101');
      const a = JSON.parse(b); assert.match(a.email, /^check-[0-9a-f]{16}@podium\.invalid$/);
      if (a.mode === 'signup') { made = a.password; return out(200, { code: 'SYNCCODE' }); }
      return made === a.password ? out(200, { code: 'SYNCCODE' }) : out(401, { error: 'Wrong', err: 'SIGN-1' });
    });
  });
  await new Promise(ok => s.listen(0, '127.0.0.1', ok));
  const base = 'http://127.0.0.1:' + s.address().port;
  try {
    assert.deepEqual(await check(base, 'k'), [], 'the first run makes its account'); assert.ok(made);
    assert.deepEqual(await check(base, 'k'), []);
    broken = 'limit'; assert.match((await check(base, 'k')).join(), /^Email sign-in answered 503 CLOUD-1: over its limit$/);
    broken = 'page'; assert.match((await check(base, 'k')).join(), /500: no readable answer/);
    broken = 'google'; assert.match((await check(base, 'k')).join(), /^Google sign-in answered 503/);
  } finally { s.close(); }
  assert.equal((await check(base, 'k')).filter(x => /couldn’t reach/.test(x)).length, 2, 'nothing answers at all');
});
