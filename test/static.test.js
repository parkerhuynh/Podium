'use strict';
// Checks that need no running server: every script parses, every JSON file is valid, versions agree,
// the changelog covers this version, and index.html only points at files that exist.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { ROOT } = require('./helpers');

function walk(d) {
  return fs.readdirSync(d, { withFileTypes: true }).flatMap(e => {
    if (['node_modules', '.git', 'dist', 'web-dist', 'data', '.previous', '.update-staging'].includes(e.name)) return [];
    return e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)];
  });
}
const all = walk(ROOT);
const rel = f => path.relative(ROOT, f);

test('every JavaScript file parses', () => {
  // office-head.js and office-tail.js are halves of one file (the build joins them; the build test checks it)
  const js = all.filter(f => /\.(js|mjs)$/.test(f) && !/[\\/]vendor[\\/]/.test(f) && !/office-(head|tail)\.js$/.test(f));
  assert.ok(js.length > 20, 'found the app’s scripts');
  const bad = [];
  for (const f of js) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { bad.push(rel(f) + ': ' + String(e.stderr || e.message).split('\n').slice(0, 5).join(' ')); }
  }
  assert.deepEqual(bad, []);
});

test('every JSON file is valid', () => {
  const bad = [];
  for (const f of all.filter(f => f.endsWith('.json'))) { try { JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { bad.push(rel(f) + ': ' + e.message); } }
  assert.deepEqual(bad, []);
});

test('package.json and electron/package.json have the same version', () => {
  const a = require(path.join(ROOT, 'package.json')).version, b = require(path.join(ROOT, 'electron', 'package.json')).version;
  assert.match(a, /^\d+\.\d+\.\d+$/);
  assert.equal(b, a);
});

test('the changelog has an entry for this version, newest first', () => {
  const v = require(path.join(ROOT, 'package.json')).version;
  const log = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'changelog.json'), 'utf8'));
  assert.ok(Array.isArray(log) && log.length);
  const e = log.find(x => x.v === v);
  assert.ok(e, `public/changelog.json has no entry for ${v}`);
  assert.ok(Array.isArray(e.items) && e.items.length, `the ${v} entry lists what changed`);
  assert.equal(log[0].v, v, 'this version is the first entry');
});

test('index.html only loads files that exist', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
  const refs = [...html.matchAll(/(?:src|href)="(\/?[^"#?:]+\.(?:js|css|svg|png|json|woff2))"/g)].map(m => m[1].replace(/^\//, ''));
  assert.ok(refs.length > 10);
  const missing = refs.filter(r => !fs.existsSync(path.join(ROOT, 'public', r)));
  assert.deepEqual(missing, []);
});

test('the browser version builds (server.js functions it copies by name still exist)', () => {
  const out = fs.mkdtempSync(path.join(require('os').tmpdir(), 'podium-web-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools', 'build-web.js'), out], { stdio: 'pipe' });
    for (const f of ['index.html', 'web.js', 'office.js', 'app.js']) assert.ok(fs.existsSync(path.join(out, f)), f);
    execFileSync(process.execPath, ['--check', path.join(out, 'office.js')], { stdio: 'pipe' });
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
});
