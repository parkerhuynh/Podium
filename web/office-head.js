/* Podium in the browser: the Word and Excel file code from server.js, made to run in a browser.
   tools/build-web.js puts this file, then those functions copied from server.js, then office-tail.js, into office.js.
   server.js uses Node's Buffer, zlib and path; the small stand-ins below give it just what those functions use. */
(function () {
'use strict';
const TE = new TextEncoder(), TD = new TextDecoder();
class Buffer extends Uint8Array {
  static alloc(n) { return new Buffer(n); }
  static isBuffer(b) { return b instanceof Buffer; }
  static from(x, enc) {
    if (typeof x === 'string') {
      if (enc === 'base64') { const s = atob(x.replace(/[^A-Za-z0-9+/]/g, '')), b = new Buffer(s.length); for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i); return b; }
      const u = TE.encode(x), b = new Buffer(u.length); b.set(u); return b;
    }
    const u = x instanceof ArrayBuffer ? new Uint8Array(x) : x, b = new Buffer(u.length); b.set(u); return b;
  }
  static concat(list) { const b = new Buffer(list.reduce((n, x) => n + x.length, 0)); let o = 0; for (const x of list) { b.set(x, o); o += x.length; } return b; }
  get dv() { return new DataView(this.buffer, this.byteOffset, this.byteLength); }
  writeUInt32LE(v, o) { this.dv.setUint32(o, v >>> 0, true); return o + 4; }
  writeUInt16LE(v, o) { this.dv.setUint16(o, v & 0xffff, true); return o + 2; }
  readUInt32LE(o) { return this.dv.getUint32(o, true); }
  readUInt16LE(o) { return this.dv.getUint16(o, true); }
  slice(a, b) { return this.subarray(a, b); } // like Node: a view, not a copy
  toString(enc, a, b) { return TD.decode(this.subarray(a || 0, b == null ? this.length : b)); }
}
// "Deflate" that stores the bytes as they are (deflate's stored blocks): every zip reader opens it. Word and Excel
// files from the browser come out bigger than the desktop app's, and the same inside.
function deflateRawSync(data) {
  const parts = []; let i = 0;
  do {
    const n = Math.min(65535, data.length - i), h = new Buffer(5);
    h[0] = i + n >= data.length ? 1 : 0; h.writeUInt16LE(n, 1); h.writeUInt16LE(~n & 0xffff, 3);
    parts.push(h, data.subarray(i, i + n)); i += n;
  } while (i < data.length);
  return Buffer.concat(parts);
}
// Reads back only stored blocks (what deflateRawSync writes). Real compressed Word files are opened with
// DecompressionStream before they reach this code (see PRE below).
function inflateRawSync(data) {
  const parts = []; let p = 0, last = 0;
  while (!last) {
    const h = data[p]; last = h & 1; if ((h >> 1) & 3) throw new Error('compressed data needs DecompressionStream');
    const n = data[p + 1] | (data[p + 2] << 8); parts.push(data.subarray(p + 5, p + 5 + n)); p += 5 + n;
  }
  return Buffer.concat(parts);
}
const zlib = { deflateRawSync, inflateRawSync };
const require = n => { if (n === 'zlib') return zlib; throw new Error(n + ' isn’t in the browser'); };
const path = {
  extname: s => { const m = String(s).match(/(\.[^./\\]*)$/); return m ? m[1] : ''; },
  basename: (s, ext) => { let b = String(s).split(/[\\/]/).pop(); if (ext && b.endsWith(ext)) b = b.slice(0, -ext.length); return b; },
};
// A Word file's parts, already unzipped in the browser (async), for docxParas to read (it asks synchronously).
let PRE = {};
function readZipEntries(buf, want) { const o = {}; for (const w of want) if (PRE[w] != null) o[w] = PRE[w]; return o; }
// The connected folder's index, kept by web.js in this browser's storage, for the copied runSearch and cardLibrary.
let SIDX = { v: 2, files: {}, at: 0 };
function loadSearchIdx() { return SIDX; }
// drillDoc reads files that aren't Word files with cutFile: text and Markdown only in the browser.
function cutFile(name, b64) {
  const ext = path.extname(name).toLowerCase(), title = path.basename(name, ext);
  if (ext === '.pdf') return { error: 'PDFs open in the Podium desktop app. Here, copy the PDF’s text and use Paste text instead.' };
  if (ext === '.doc' || ext === '.rtf') return { error: 'Save it as a Word .docx file first.' };
  return { title, paras: textParas(Buffer.from(b64, 'base64').toString('utf8')) };
}
