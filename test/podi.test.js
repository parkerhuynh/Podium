'use strict';
// Podi's sounds follow the setting: on plays, "No sounds" and Off stay silent.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), vm = require('vm');
const { ROOT } = require('./helpers');

test('Podi only makes a sound when turned on', () => {
  let notes = 0;
  const node = () => ({ frequency: { setValueAtTime() { }, exponentialRampToValueAtTime() { } }, gain: { setValueAtTime() { }, exponentialRampToValueAtTime() { } }, connect: x => x, start() { notes++; }, stop() { } });
  class AudioContext { currentTime = 0; resume() { } createOscillator() { return node(); } createGain() { return node(); } }
  const src = fs.readFileSync(path.join(ROOT, 'public', 'podi.js'), 'utf8').split('(function () {')[0]; // the drawing and the sounds, without the page wiring
  const S = { settings: {} }, ctx = { S, window: { AudioContext } };
  vm.runInNewContext(src, ctx);
  for (const [podi, want] of [[undefined, 2], [true, 2], ['quiet', 0], [false, 0]]) { notes = 0; S.settings.podi = podi; ctx.podiSound('hop'); assert.equal(notes, want, String(podi)); }
});
