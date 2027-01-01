'use strict';
// What the Mac menu bar and Dock show (electron/macbar.js).
const test = require('node:test'), assert = require('node:assert/strict');
const { view } = require('../electron/macbar');

const now = Date.parse('2026-01-01T15:18:00Z');
const next = { name: 'Round 3', at: '2026-01-01T15:30:00Z' };
const prefs = { bar: 'count', dock: true, inDock: true };

test('countdown and badge for the next round', () => {
  const v = view({ prefs, next }, now);
  assert.equal(v.title, 'R3 · 12m'); assert.equal(v.badge, '12m'); assert.equal(v.progress, -1);
});
test('a running timer takes over the menu bar', () => {
  const v = view({ prefs, next, timer: { running: true, left: 342, total: 480 } }, now);
  assert.equal(v.title, '5:42'); assert.ok(Math.abs(v.progress - 0.2875) < 0.001);
});
test('logo only, off, and never unreachable', () => {
  assert.equal(view({ prefs: { ...prefs, bar: 'logo' }, next }, now).title, '');
  assert.equal(view({ prefs: { ...prefs, bar: 'off' } }, now).bar, false);
  assert.equal(view({ prefs: { ...prefs, bar: 'off', inDock: false } }, now).bar, true);
});
test('nothing for a finished or past round, or with the Dock extras off', () => {
  assert.equal(view({ prefs, next: { ...next, done: true } }, now).title, '');
  assert.equal(view({ prefs, next }, now + 3600e3).badge, '');
  assert.equal(view({ prefs: { ...prefs, dock: false }, next }, now).badge, '');
});
