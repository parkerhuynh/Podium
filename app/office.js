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

/* ---- copied from server.js by tools/build-web.js: edit them there ---- */
const CRC_TABLE = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zipFiles(files) {
  const zlib = require('zlib'), locals = [], centrals = []; let off = 0;
  for (const [name, content] of files) {
    const data = Buffer.from(content, 'utf8'), comp = zlib.deflateRawSync(data), nm = Buffer.from(name, 'utf8'), crc = crc32(data);
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(8, 8);
    lh.writeUInt32LE(0, 10); lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(comp.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nm.length, 26); lh.writeUInt16LE(0, 28);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(8, 10);
    ch.writeUInt32LE(0, 12); ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(comp.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nm.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, nm, comp); centrals.push(ch, nm); off += 30 + nm.length + comp.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]);
}
const xmlEsc = v => String(v == null ? '' : v).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const colName = i => { let s = ''; i++; while (i) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
function flowXlsx(flow) {
  const sheets = (Array.isArray(flow.sheets) ? flow.sheets : []).slice(0, 60);
  if (!sheets.length) throw Object.assign(new Error('This round has no sheets'), { status: 400 });
  const used = new Set();
  const names = sheets.map((sh, i) => {
    let n = String(sh.name || 'Sheet ' + (i + 1)).replace(/[\[\]:*?\/\\]/g, ' ').trim().slice(0, 31) || 'Sheet ' + (i + 1);
    let k = 2; while (used.has(n.toLowerCase())) n = n.slice(0, 27) + ' (' + k++ + ')';
    used.add(n.toLowerCase()); return n;
  });
  const sheetXml = sh => {
    const cols = (sh.cols || []).slice(0, 20), rows = (sh.rows || []).slice(0, 2000);
    const cell = (r, c, v, st) => `<c r="${colName(c)}${r}" t="inlineStr" s="${st}"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
    let out = `<row r="1">${cols.map((n, c) => cell(1, c, n, 1)).join('')}</row>`;
    rows.forEach((row, i) => {
      const cs = (row || []).slice(0, cols.length).map((x, c) => x && x.t ? cell(i + 2, c, (x.star ? '★ ' : '') + (x.drop ? '[DROPPED] ' : '') + (x.ext ? '[EXTENDED] ' : '') + x.t, x.drop ? 2 : x.star ? 4 : x.ext ? 3 : 0) : '').join('');
      if (cs) out += `<row r="${i + 2}">${cs}</row>`;
    });
    return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="${Math.max(1, cols.length)}" width="36" customWidth="1"/></cols><sheetData>${out}</sheetData></worksheet>`;
  };
  const files = [
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${names.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${names.map((n, i) => `<sheet name="${xmlEsc(n)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${names.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${names.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><i/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFCE4E2"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF3CC"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="medium"><color rgb="FF000000"/></bottom></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="1" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment vertical="top"/></xf><xf numFmtId="0" fontId="2" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="0" fontId="3" fillId="3" borderId="0" xfId="0" applyFont="1" applyFill="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`],
    ...sheets.map((sh, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(sh)]),
  ];
  return zipFiles(files);
}
const safeFileName = n => (String(n || 'Flow').replace(/[\\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().replace(/^\.+/, '').slice(0, 120) || 'Flow') + '.xlsx';
function zipWrite(entries) { // [[name, Buffer]]
  const zlib = require('zlib'), parts = [], central = []; let off = 0;
  for (const [name, data] of entries) {
    const nb = Buffer.from(name), comp = zlib.deflateRawSync(data), crc = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(0x00210000, 10); h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nb.length, 26); h.writeUInt16LE(0, 28);
    parts.push(h, nb, comp);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(0x00210000, 12); c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nb.length, 28); c.writeUInt32LE(off, 42);
    central.push(c, nb); off += 30 + nb.length + comp.length;
  }
  const cd = Buffer.concat(central), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(entries.length, 8); e.writeUInt16LE(entries.length, 10); e.writeUInt32LE(cd.length, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, e]);
}
function zipReadAll(buf) { // every entry, as [name, Buffer], in order
  const zlib = require('zlib'), out = [];
  let e = buf.length - 22; while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--; if (e < 0) throw new Error('not a zip');
  let p = buf.readUInt32LE(e + 16); const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString(); p += 46 + nl + xl + cl;
    const ds = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28), raw = buf.slice(ds, ds + csize);
    out.push([name, method === 8 ? zlib.inflateRawSync(raw) : Buffer.from(raw)]);
  }
  return out;
}
const xesc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const wrun = (t, pr) => `<w:r>${pr ? `<w:rPr>${pr}</w:rPr>` : ''}<w:t xml:space="preserve">${xesc(t)}</w:t></w:r>`;
function cardXML(card, tagStyle) {
  const cite = (card.citeRuns || []).map(([f, t]) => wrun(t, f & 2 ? '<w:b/><w:sz w:val="26"/>' : '<w:sz w:val="22"/>')).join('');
  const paras = [[]];
  for (const [f, t] of card.runs || []) String(t).split('\n').forEach((x, i) => { if (i) paras.push([]); if (x) paras[paras.length - 1].push([f, x]); });
  const body = paras.filter(p => p.length).map(p => `<w:p>${p.map(([f, t]) => wrun(t, (f & 2 ? '<w:b/>' : '') + ((f & 3) === 3 ? '<w:bdr w:val="single" w:sz="4" w:space="0" w:color="auto"/>' : '') + `<w:sz w:val="${f & 3 ? 22 : 16}"/>` + (f & 4 ? '<w:highlight w:val="yellow"/>' : '') + (f & 1 ? '<w:u w:val="single"/>' : ''))).join('')}</w:p>`).join('');
  return `<w:p><w:pPr><w:pStyle w:val="${tagStyle}"/></w:pPr>${wrun(card.tag || '', '<w:b/><w:sz w:val="26"/>')}</w:p><w:p>${cite}</w:p>${body}`;
}
const NEW_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:jc w:val="center"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:u w:val="double"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading4"><w:name w:val="heading 4"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200"/><w:outlineLvl w:val="3"/></w:pPr><w:rPr><w:b/><w:sz w:val="26"/></w:rPr></w:style></w:styles>`;
function newDocx(blockTitle, cardsXml) {
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${blockTitle ? `<w:p><w:pPr><w:pStyle w:val="Heading3"/></w:pPr>${wrun(blockTitle)}</w:p>` : ''}${cardsXml}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipWrite([
    ['[Content_Types].xml', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')],
    ['_rels/.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')],
    ['word/_rels/document.xml.rels', Buffer.from('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')],
    ['word/document.xml', Buffer.from(doc)],
    ['word/styles.xml', Buffer.from(NEW_STYLES)],
  ]);
}
const RFD_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="259" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:aliases w:val="Pocket"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pBdr><w:top w:val="single" w:sz="24" w:space="1" w:color="auto"/><w:left w:val="single" w:sz="24" w:space="4" w:color="auto"/><w:bottom w:val="single" w:sz="24" w:space="1" w:color="auto"/><w:right w:val="single" w:sz="24" w:space="4" w:color="auto"/></w:pBdr><w:spacing w:before="480"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="52"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:aliases w:val="Hat"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pageBreakBefore/><w:spacing w:before="480"/><w:jc w:val="center"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="44"/><w:u w:val="double"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading3"><w:name w:val="heading 3"/><w:aliases w:val="Block"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/><w:pageBreakBefore/><w:spacing w:before="200"/><w:jc w:val="center"/><w:outlineLvl w:val="2"/></w:pPr><w:rPr><w:b/><w:sz w:val="32"/><w:u w:val="single"/></w:rPr></w:style></w:styles>`;
function rfdDocx(b) {
  const para = (style, text) => `<w:p><w:pPr><w:pStyle w:val="${style}"/></w:pPr>${wrun(text)}</w:p>`, plain = t => `<w:p>${t ? wrun(t) : ''}</w:p>`;
  let body = String(b.title || '').trim() ? para('Heading1', String(b.title).trim()) : '';
  for (const g of Array.isArray(b.groups) ? b.groups : []) {
    body += para('Heading2', String(g.name || 'Rounds'));
    for (const r of Array.isArray(g.rounds) ? g.rounds : []) {
      body += para('Heading3', String(r.head || 'Round'));
      if (r.judge) body += `<w:p>${wrun('Judge: ', '<w:b/>')}${wrun(String(r.judge))}</w:p>`;
      const res = r.result === 'W' ? 'Win' : r.result === 'L' ? 'Loss' : '', col = r.result === 'W' ? '188038' : 'C81E1E';
      if (!r.voted && (r.decision || res)) body += `<w:p>${wrun([r.decision, res && (r.decision ? `(${res.toLowerCase()})` : res)].filter(Boolean).join(' '), res ? `<w:b/><w:color w:val="${col}"/>` : '<w:b/>')}</w:p>`;
      let marked = !res || !r.voted; // the notes' own "Voted neg" line gets the win / loss colour
      for (const l of Array.isArray(r.lines) ? r.lines : []) {
        if (!marked && /^\s*voted\s+(aff|neg|pro|con)\b/i.test(l)) { marked = true; body += `<w:p>${wrun(String(l), `<w:b/><w:color w:val="${col}"/>`)}</w:p>`; continue; }
        body += plain(String(l));
      }
    }
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const buf = newDocx('', '');
  return zipWrite(zipReadAll(buf).map(([n, d]) => [n, n === 'word/document.xml' ? Buffer.from(doc) : n === 'word/styles.xml' ? Buffer.from(RFD_STYLES) : d]));
}
const xmlText = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, d) => String.fromCodePoint(+d)).replace(/&#x([0-9a-f]+);/gi, (m, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&amp;/g, '&');
function runFlags(rpr, styleName) {
  let f = 0;
  if (/<w:u\s+w:val="(?!none|0|false)[^"]+"/.test(rpr) || /underline|emphasis/.test(styleName)) f |= 1;
  if (/<w:b(?:\s+w:val="(?!0|false)[^"]*")?\s*\/>/.test(rpr) || /emphasis|strong|cite|bold/.test(styleName)) f |= 2;
  if (/<w:highlight w:val="(?!none)[^"]+"/.test(rpr) || /<w:shd [^>]*w:fill="(?!auto|FFFFFF)[0-9A-F]{6}"/i.test(rpr)) f |= 4;
  if (/<w:strike(?:\s+w:val="(?!0|false)[^"]*")?\s*\/>/.test(rpr)) f |= 64;
  if (/<w:vertAlign w:val="superscript"/.test(rpr)) f |= 128; else if (/<w:vertAlign w:val="subscript"/.test(rpr)) f |= 256;
  const cm = rpr.match(/<w:color w:val="([0-9A-Fa-f]{6})"/); // a font color: the nearest of the Docs ribbon's seven (black and near-black stay plain)
  if (cm) {
    const rgb = h => [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16)), c = rgb(cm[1]);
    if (Math.max(...c) > 60) { let best = 0, bd = Infinity; ['C00000', '0070C0', '00B050', 'ED7D31', '7030A0', '7F7F7F', '008080'].forEach((h, k) => { const d = rgb(h).reduce((s, v, i) => s + (v - c[i]) ** 2, 0); if (d < bd) { bd = d; best = k + 1; } }); f |= best << 9; }
  }
  return f;
}
function docxParas(buf) {
  const z = readZipEntries(buf, ['word/document.xml', 'word/styles.xml']), xml = z['word/document.xml'];
  if (!xml) return null;
  const names = {}, sflags = {};
  for (const m of (z['word/styles.xml'] || '').matchAll(/<w:style\b[^>]*w:styleId="([^"]+)"[^>]*>([\s\S]*?)<\/w:style>/g)) {
    const nm = m[2].match(/<w:name w:val="([^"]+)"/); names[m[1]] = (nm ? nm[1] : m[1]).toLowerCase();
    sflags[m[1]] = runFlags((m[2].match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || ['', ''])[1], names[m[1]]);
  }
  const out = [];
  for (const pm of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const px = pm[1], ps = px.match(/<w:pStyle w:val="([^"]+)"/), sn = ps ? (names[ps[1]] || ps[1]).toLowerCase() : '';
    const hm = sn.match(/heading\s*(\d)/);
    // Verbatim's and CardMirror's styles: Pocket, Hat, Block, Tag (Analytic is a tag that isn't a card), Undertag under a tag
    const level = /pocket|^title$/.test(sn) ? 1 : /\bhat\b/.test(sn) ? 2 : /\bblock\b/.test(sn) ? 3 : /undertag/.test(sn) ? 5 : /\btag\b|analytic/.test(sn) ? 4 : hm ? (+hm[1] <= 5 ? +hm[1] : 0) : 0;
    let text = '', marked = '', lead = '', leading = true; const runs = [];
    for (const rm of px.matchAll(/<w:r\b[^>]*>([\s\S]*?)<\/w:r>/g)) {
      const rx = rm[1];
      let t = '';
      for (const tm of rx.matchAll(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:(tab|br)\b[^>]*\/>/g)) t += tm[2] ? ' ' : xmlText(tm[1]);
      if (!t) continue;
      const rpr = (rx.match(/<w:rPr>([\s\S]*?)<\/w:rPr>/) || ['', ''])[1];
      const rs = rpr.match(/<w:rStyle w:val="([^"]+)"/), rsn = rs ? (names[rs[1]] || rs[1]).toLowerCase() : '';
      // the run's own settings win over its character style's (w:b w:val="0" turns bold off)
      const own = runFlags(rpr, ''), off = f => new RegExp(`<w:${f}\\s+w:val="(0|false|none)"`).test(rpr);
      let fl = (rs ? sflags[rs[1]] || 0 : 0) | own;
      if (off('u')) fl &= ~1; if (off('b')) fl &= ~2;
      const bold = !!(fl & 2) || /cite|strong/.test(rsn), hl = !!(fl & 4);
      if (!bold && t.trim()) leading = false;
      if (bold && leading) lead += t;
      text += t; marked += hl ? '\u0001' + t + '\u0002' : t;
      const last = runs[runs.length - 1]; if (last && last[0] === fl) last[1] += t; else runs.push([fl, t]);
    }
    const num = px.match(/<w:numPr>[\s\S]*?<w:numId w:val="(\d+)"/);
    out.push({ list: num && num[1] !== '0' ? num[1] : '', level, an: level === 4 && /analytic/.test(sn), text: text.replace(/\s+/g, ' ').trim(), marked: marked.replace(/\u0002\u0001/g, '').replace(/[ \t]+/g, ' ').trim(), lead: lead.trim(), runs });
  }
  return out;
}
async function drillDoc(name, b64) {
  const buf = Buffer.from(String(b64 || ''), 'base64'), ext = path.extname(String(name || '')).toLowerCase(), title = path.basename(String(name || ''), ext);
  if (ext === '.docx') {
    const ps = docxParas(buf); if (!ps) return { error: 'Couldn’t read that Word file.' };
    const read = [], all = []; let anyHl = false;
    for (const p of ps) {
      if (!p.text) continue;
      if (p.level >= 1 && p.level <= 3) continue; // pockets, hats, blocks: not read aloud
      if (p.level === 4) { read.push({ k: 'tag', t: p.text }); all.push({ k: 'tag', t: p.text }); continue; }
      all.push({ k: 'read', t: p.text });
      const hl = (p.runs || []).filter(r => r[0] & 4).map(r => r[1]).join(' ').replace(/\s+/g, ' ').trim();
      if (hl) { anyHl = true; read.push({ k: 'read', t: hl }); }
    }
    const items = (anyHl ? read : all).slice(0, 5000);
    return { title, items, mode: anyHl ? 'read mode' : 'every word (nothing was highlighted)' };
  }
  const c = await cutFile(name, b64); if (c.error) return c;
  return { title: c.title || title, items: (c.paras || []).map(t => ({ k: 'read', t: String(t) })).filter(x => x.t.trim()).slice(0, 5000), mode: '' };
}
function textParas(text) {
  return String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map(p => p.replace(/-\n(?=[a-z])/g, '').replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()).filter(p => p.length > 1);
}
async function notesImport(b) {
  let buf, title = '';
  if (b && b.data) { buf = Buffer.from(String(b.data), 'base64'); title = path.basename(String(b.name || '')).replace(/\.[^.]+$/, ''); }
  else {
    const link = String((b && b.link) || '').trim(), id = (link.match(/\/document\/(?:u\/\d+\/)?d\/([\w-]{20,})/) || [])[1];
    if (!id) return { error: /spreadsheets|presentation/.test(link) ? 'That’s a Google Sheet or Slides link. Paste a Google Docs link (docs.google.com/document/…).' : 'Paste a Google Docs link (docs.google.com/document/…).' };
    const ac = new AbortController(), t = setTimeout(() => ac.abort(), 30000);
    try {
      const r = await prefsFetch(`https://docs.google.com/document/d/${id}/export?format=docx`, ac);
      if (!r || r.status === 401 || r.status === 403) return { error: 'That doc is private. In Google Docs press Share and set General access to “Anyone with the link”, or use File → Download → Microsoft Word and pick that file.' };
      if (!r.ok) return { error: `Google Docs answered ${r.status}. Check the link, or download the doc as Word and pick that file.` };
      buf = Buffer.from(await r.arrayBuffer());
      const cd = r.headers.get('content-disposition') || '', fn = (cd.match(/filename\*=UTF-8''([^;]+)/i) || [])[1] || (cd.match(/filename="([^"]+)"/i) || [])[1];
      if (fn) { try { title = decodeURIComponent(fn); } catch { title = fn; } title = title.replace(/\.docx$/i, ''); }
    } catch (e) { return { error: e.name === 'AbortError' ? 'Google Docs took too long to answer.' : 'Couldn’t reach Google Docs.' }; }
    finally { clearTimeout(t); }
    if (buf.slice(0, 2).toString() !== 'PK') return { error: 'That doc is private. Set it to “Anyone with the link can view”, or download it as Word and pick that file.' };
  }
  if (buf.slice(0, 2).toString() !== 'PK') return { error: 'That isn’t a Word (.docx) file. An older .doc file needs saving as .docx first.' };
  const ps = docxParas(buf); if (!ps) return { error: 'Couldn’t read that Word file.' };
  // numbered or bulleted: the list's format in numbering.xml
  const nx = readZipEntries(buf, ['word/numbering.xml'])['word/numbering.xml'] || '', absFmt = {}, numAbs = {};
  for (const m of nx.matchAll(/<w:abstractNum\b[^>]*w:abstractNumId="(\d+)"[^>]*>([\s\S]*?)<\/w:abstractNum>/g)) absFmt[m[1]] = (m[2].match(/<w:numFmt w:val="([^"]+)"/) || [])[1] || 'bullet';
  for (const m of nx.matchAll(/<w:num\b[^>]*w:numId="(\d+)"[^>]*>([\s\S]*?)<\/w:num>/g)) numAbs[m[1]] = (m[2].match(/<w:abstractNumId w:val="(\d+)"/) || [])[1];
  const kind = n => !n ? '' : /decimal|roman|letter/i.test(absFmt[numAbs[n]] || '') ? 'ol' : 'ul';
  return { title, paras: ps.slice(0, 20000).map(p => ({ level: p.level, an: p.an || undefined, list: kind(p.list), runs: p.runs })) };
}
const NOTE_STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/><w:szCs w:val="22"/><w:lang w:val="en-US"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>` +
  [['Title', 'Title', 52, 0], ['Heading1', 'heading 1', 40, 0], ['Heading2', 'heading 2', 32, 1], ['Heading3', 'heading 3', 26, 2]].map(([id, nm, sz, lvl]) => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${nm}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:keepNext/><w:spacing w:before="${sz * 6}" w:after="120"/>${id === 'Title' ? '' : `<w:outlineLvl w:val="${lvl}"/>`}</w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`).join('') +
  `<w:style w:type="paragraph" w:styleId="Quote"><w:name w:val="Quote"/><w:basedOn w:val="Normal"/><w:pPr><w:ind w:left="567"/><w:pBdr><w:left w:val="single" w:sz="12" w:space="8" w:color="auto"/></w:pBdr></w:pPr><w:rPr><w:i/></w:rPr></w:style></w:styles>`;
function notesDocx(b) {
  const rpr = f => (f & 2 ? '<w:b/>' : '') + (f & 8 ? '<w:i/>' : '') + (f & 1 ? '<w:u w:val="single"/>' : '') + (f & 4 ? '<w:highlight w:val="yellow"/>' : '');
  const runs = rs => (Array.isArray(rs) ? rs : []).map(([f, t]) => String(t).split('\n').map((x, i) => (i ? '<w:r><w:br/></w:r>' : '') + (x ? wrun(x, rpr(+f || 0)) : '')).join('')).join('');
  let body = String(b.title || '').trim() ? `<w:p><w:pPr><w:pStyle w:val="Title"/></w:pPr>${wrun(String(b.title).trim())}</w:p>` : '', n = 0;
  for (const p of Array.isArray(b.paras) ? b.paras.slice(0, 50000) : []) {
    const st = { h1: 'Heading1', h2: 'Heading2', h3: 'Heading3', quote: 'Quote' }[p.style];
    if (p.style !== 'ol') n = 0;
    const lead = p.style === 'li' ? wrun('•\t') : p.style === 'ol' ? wrun(++n + '.\t') : '';
    const ppr = st ? `<w:pStyle w:val="${st}"/>` : lead ? '<w:tabs><w:tab w:val="left" w:pos="567"/></w:tabs><w:ind w:left="567" w:hanging="283"/><w:spacing w:after="40"/>' : '';
    body += `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}${lead}${runs(p.runs)}</w:p>`;
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  return zipWrite(zipReadAll(newDocx('', '')).map(([nm, d]) => [nm, nm === 'word/document.xml' ? Buffer.from(doc) : nm === 'word/styles.xml' ? Buffer.from(NOTE_STYLES) : d]));
}
function cutDocx(b) {
  const hl = ['yellow', 'cyan', 'green', 'magenta', 'lightGray'].includes(b.hl) ? b.hl : { aqua: 'cyan', lime: 'green', fuchsia: 'magenta', silver: 'lightGray' }[b.hl] || 'cyan';
  const FC = ['', 'C00000', '0070C0', '00B050', 'ED7D31', '7030A0', '7F7F7F', '008080']; // font colors, as the Docs ribbon has them
  // run properties in the order Word's schema wants them
  const rpr = f => (f & 2 || f & 8 ? '<w:b/>' : '') + (f & 64 ? '<w:strike/>' : '') + ((f >> 9) & 7 ? `<w:color w:val="${FC[(f >> 9) & 7]}"/>` : '')
    + `<w:sz w:val="${f & 8 ? 26 : f & 16 ? 16 : 22}"/>` + (f & 4 ? `<w:highlight w:val="${hl}"/>` : f & 32 ? '<w:highlight w:val="lightGray"/>' : '')
    + (f & 1 ? '<w:u w:val="single"/>' : '') + ((f & 3) === 3 ? '<w:bdr w:val="single" w:sz="4" w:space="0" w:color="auto"/>' : '')
    + (f & 128 ? '<w:vertAlign w:val="superscript"/>' : f & 256 ? '<w:vertAlign w:val="subscript"/>' : '');
  const comments = [], media = [];
  let body = '';
  for (const p of Array.isArray(b.paras) ? b.paras.slice(0, 50000) : []) {
    if (p && Array.isArray(p.table)) { // a table: every cell one paragraph of plain text
      const rows = p.table.slice(0, 200).map(r => (Array.isArray(r) ? r : []).slice(0, 30)), cols = Math.max(1, ...rows.map(r => r.length)), cw = Math.floor(9360 / cols);
      const bd = ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(k => `<w:${k} w:val="single" w:sz="4" w:space="0" w:color="auto"/>`).join('');
      body += `<w:tbl><w:tblPr><w:tblW w:w="0" w:type="auto"/><w:tblBorders>${bd}</w:tblBorders></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${cw}"/>`.repeat(cols)}</w:tblGrid>`
        + rows.map(r => `<w:tr>${Array.from({ length: cols }, (_, k) => `<w:tc><w:tcPr><w:tcW w:w="${cw}" w:type="dxa"/></w:tcPr>${String(r[k] == null ? '' : r[k]).split('\n').map(line => `<w:p>${line ? wrun(line, '<w:sz w:val="22"/>') : ''}</w:p>`).join('')}</w:tc>`).join('')}</w:tr>`).join('') + '</w:tbl><w:p/>';
      continue;
    }
    if (p && typeof p.img === 'string') { // a picture from the doc (a data URL), at most 6.5 inches wide
      const m = p.img.match(/^data:image\/(png|jpe?g|gif|webp);base64,([A-Za-z0-9+/=]+)$/); if (!m || media.length >= 200) continue;
      const ext = m[1] === 'jpeg' ? 'jpg' : m[1], n = media.length + 1, w = Math.max(1, +p.w || 400), h = Math.max(1, +p.h || 300), k = Math.min(1, 6.5 * 96 / w);
      const cx = Math.round(w * k * 9525), cy = Math.round(h * k * 9525);
      media.push({ name: `image${n}.${ext}`, ext, data: Buffer.from(m[2], 'base64') });
      body += `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="Picture ${n}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.${ext}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
      continue;
    }
    const lv = Math.max(0, Math.min(5, +p.level || 0)), runs = (Array.isArray(p.runs) ? p.runs : []).filter(r => Array.isArray(r) && r[1]);
    const cid = p.cm ? comments.push(String(p.cm).slice(0, 5000)) - 1 : -1, cref = cid < 0 ? '' : `<w:r><w:commentReference w:id="${cid}"/></w:r>`;
    const wrapAll = x => cid < 0 ? x : `<w:commentRangeStart w:id="${cid}"/>${x}<w:commentRangeEnd w:id="${cid}"/>${cref}`;
    if (lv === 5) { body += `<w:p>${wrapAll(wrun(runs.map(r => String(r[1])).join(''), '<w:sz w:val="24"/>'))}</w:p>`; continue; } // undertag: 12pt
    if (lv) { body += `<w:p><w:pPr><w:pStyle w:val="Heading${lv}"/></w:pPr>${wrapAll(wrun(runs.map(r => String(r[1])).join(''), p.an ? '<w:i/>' : ''))}</w:p>`; continue; }
    const list = typeof p.prefix === 'string' && p.prefix ? `<w:r><w:rPr><w:sz w:val="22"/></w:rPr><w:t xml:space="preserve">${xesc(p.prefix.replace(/\t$/, ''))}</w:t><w:tab/></w:r>` : '';
    let inner = '';
    if (cid < 0) inner = runs.map(([f, t]) => wrun(String(t), rpr(+f || 0))).join('');
    else { // the comment covers the commented words (flag 4096), or the whole paragraph when none are marked
      const marked = runs.map(r => (+r[0] || 0) & 4096), a = marked.indexOf(4096), z = marked.lastIndexOf(4096);
      inner = runs.map(([f, t], k) => (k === (a < 0 ? 0 : a) ? `<w:commentRangeStart w:id="${cid}"/>` : '') + wrun(String(t), rpr(+f || 0)) + (k === (a < 0 ? runs.length - 1 : z) ? `<w:commentRangeEnd w:id="${cid}"/>${cref}` : '')).join('');
    }
    body += `<w:p>${list ? '<w:pPr><w:ind w:left="720" w:hanging="360"/></w:pPr>' : ''}${list}${inner}</w:p>`;
  }
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`;
  const styles = NEW_STYLES.replace(/Times New Roman/g, 'Calibri');
  const entries = zipReadAll(newDocx('', '')).map(([nm, d]) => [nm, nm === 'word/document.xml' ? Buffer.from(doc) : nm === 'word/styles.xml' ? Buffer.from(styles) : d]);
  if (comments.length || media.length) {
    const put = (nm, f) => { const e = entries.find(x => x[0] === nm); e[1] = Buffer.from(f(e[1].toString('utf8'))); };
    const types = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp' };
    put('[Content_Types].xml', x => x.replace('</Types>', [...new Set(media.map(m => m.ext))].map(e => `<Default Extension="${e}" ContentType="${types[e]}"/>`).join('')
      + (comments.length ? '<Override PartName="/word/comments.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"/>' : '') + '</Types>'));
    put('word/_rels/document.xml.rels', x => x.replace('</Relationships>', media.map((m, k) => `<Relationship Id="rIdImg${k + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')
      + (comments.length ? '<Relationship Id="rIdCm" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments" Target="comments.xml"/>' : '') + '</Relationships>'));
    if (comments.length) entries.push(['word/comments.xml', Buffer.from(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${comments.map((c, k) => `<w:comment w:id="${k}" w:author="Podium" w:initials="P">${c.split('\n').map(l => `<w:p>${wrun(l)}</w:p>`).join('')}</w:comment>`).join('')}</w:comments>`)]);
    for (const m of media) entries.push(['word/media/' + m.name, m.data]);
  }
  return zipWrite(entries);
}
const POSITIONS = [
  ['theory', /\btheory\b|\bcondo\b|conditionality|\bpics? (good|bad)\b|\bspec\b|\bvagueness\b|disclosure|\bfiat\b/i],
  ['t', /(^|[\s_\-—–(])T(?=$|[\s_\-—–:)])|topicality|\bt[- ]?(subsets|substantial|its|should|resolved)\b|\bvoters?\b.*\bt\b/i],
  ['k', /(^|[\s_\-—–(])K(?=$|[\s_\-—–:)])|kritik|\bcap(italism)?\b|\bsecur(ity|itization)\b|\bbiopower\b|\bneolib|\bafropess|\bsettler|\bfem(inism)?\b|\bqueer|\bpsycho|\bbaudrillard|\bheidegger|\bfoucault|\bthe alt(ernative)?\b|\bframework\b/i],
  ['cp', /(^|[\s_\-—–(])CP(?=$|[\s_\-—–:)s])|counter-?plans?\b|\bpic\b|\bconsult\b|\badvantage cp\b|\bstates cp\b/i],
  ['da', /(^|[\s_\-—–(])DA(?=$|[\s_\-—–:)s])|disad(vantage)?s?\b|\bpolitics\b|\belections?\b|\bmidterms?\b|\bptx\b|\bspending\b|\btradeoff\b|\bfed da\b/i],
  ['impact', /impact turns?|\bde-?dev\b|\bspark\b|\bwarming good\b|\bheg(emony)? bad\b|\bgrowth bad\b/i],
  ['case', /case negs?\b|\bcase (turns|defense|answers)\b|\bsolvency (takeouts|deficits)\b|\b(at|a2)[: ]+(the )?aff\b/i],
  ['aff', /(^|[\s_\-—–(])(aff|1ac|2ac|1ar|2ar)(?=$|[\s_\-—–:)s])|\badvantage\b|\bplan text\b|\binherency\b|\bsolvency\b/i],
];
function positionOf(...texts) {
  const t = texts.filter(Boolean).join('  ');
  for (const [k, re] of POSITIONS) if (re.test(t)) return k;
  return 'other';
}
function indexDocx(file, buf, stat) {
  const paras = docxParas(buf); if (!paras) return null;
  const name = path.basename(file), cards = [], heads = { 1: '', 2: '', 3: '' };
  let card = null, text = '';
  const push = () => { if (card) { card.text = card.text.slice(0, 6000); delete card.rlen; cards.push(card); } card = null; };
  paras.forEach((p, i) => {
    if (!p.text) return;
    text += p.text + '\n';
    if (p.level >= 1 && p.level <= 3) { push(); heads[p.level] = p.text; for (let l = p.level + 1; l <= 3; l++) heads[l] = ''; return; }
    if (p.level === 5) return; // an undertag: not the card's cite
    if (p.level === 4) { push(); card = { tag: p.text.slice(0, 600), cite: '', author: '', text: '', pocket: heads[1], hat: heads[2], block: heads[3], i, citeRuns: [], runs: [], rlen: 0 }; return; }
    if (!card) return;
    if (!card.cite && !card.text) { card.cite = p.text.slice(0, 600); card.author = p.lead.slice(0, 120).replace(/[\s,.;:–—-]+$/, ''); card.citeRuns = p.runs; return; }
    card.text += (card.text ? '\n' : '') + p.marked;
    if (card.rlen < 12000) { if (card.runs.length) card.runs.push([0, '\n']); for (const r of p.runs) { card.runs.push(r); card.rlen += r[1].length; } }
  });
  push();
  for (const c of cards) c.pos = positionOf(c.block, c.hat, c.pocket, name);
  return { name, ext: '.docx', size: stat.size, mtime: stat.mtimeMs, pos: positionOf(name, ...paras.filter(p => p.level && p.level < 4).slice(0, 6).map(p => p.text)), text: text.slice(0, 200000), cards };
}
function cardRead(t) { return (String(t || '').match(/\u0001[^\u0002]*\u0002/g) || []).map(s => s.slice(1, -1)).join(' ').replace(/\s+/g, ' ').trim(); }
function runSearch(q, pos, kind, folder) {
  const idx = loadSearchIdx(), words = String(q || '').toLowerCase().match(/"[^"]+"|\S+/g) || [];
  const terms = words.map(w => w.replace(/^"|"$/g, '')).filter(Boolean).slice(0, 12);
  const has = (s, t) => s && s.toLowerCase().includes(t);
  const out = [];
  const snippet = (text, t0) => {
    const plain = String(text || ''), at = t0 ? plain.toLowerCase().indexOf(t0) : -1;
    const s = Math.max(0, at - 90); return (s ? '…' : '') + plain.slice(s, s + 260).replace(/\n/g, ' ') + (plain.length > s + 260 ? '…' : '');
  };
  for (const [file, f] of Object.entries(idx.files)) {
    if (folder && !file.startsWith(folder)) continue;
    if (kind !== 'files' && f.cards && f.cards.length) {
      f.cards.forEach((c, ci) => {
        if (pos && c.pos !== pos) return;
        let score = 0;
        for (const t of terms) {
          const s = (has(c.tag, t) ? 10 : 0) + (has(c.author, t) || has(c.cite, t) ? 6 : 0) + (has(c.block, t) || has(c.hat, t) ? 3 : 0) + (has(f.name, t) ? 2 : 0) + (has(c.text, t) ? 1 : 0);
          if (!s) { score = -1; break; } score += s;
        }
        if (score < 0 || (!terms.length && !pos)) return;
        out.push({ type: 'card', score: score + (f.mtime / 1e13), file, name: f.name, ci, tag: c.tag, cite: c.cite, author: c.author, block: c.block, hat: c.hat, pocket: c.pocket, pos: c.pos, read: cardRead(c.text).slice(0, 600), snippet: snippet(c.text.replace(/[\u0001\u0002]/g, ''), terms.find(t => has(c.text, t))) });
      });
    }
    if (kind !== 'cards') { // whole files: in the results for Files and All (Cards shows only cards)
      if (pos && f.pos !== pos) continue;
      let score = 0;
      for (const t of terms) { const s = (has(f.name, t) ? 8 : 0) + (has(file, t) ? 2 : 0) + (has(f.text, t) ? 1 : 0); if (!s) { score = -1; break; } score += s; }
      if (score < 0 || (!terms.length && !pos)) continue;
      out.push({ type: 'file', score: score + 0.5 + (f.mtime / 1e13), file, name: f.name, ext: f.ext, size: f.size, mtime: f.mtime, pos: f.pos, cards: f.cards ? f.cards.length : 0, snippet: terms.length ? snippet(f.text, terms.find(t => has(f.text, t))) : '' });
    }
  }
  out.sort((a, b) => b.score - a.score);
  const files = out.filter(x => x.type === 'file'), rest = kind === 'cards' ? out.filter(x => x.type === 'card') : kind === 'files' ? files : out.filter(x => x.type === 'card');
  if (kind === 'files') return { results: files.slice(0, 150), total: files.length };
  if (kind === 'cards') return { results: rest.slice(0, 150), total: rest.length };
  return { results: rest.slice(0, 150), total: rest.length, files: files.slice(0, 40), fileTotal: files.length };
}
function searchCard(file, ci) {
  const f = loadSearchIdx().files[file]; if (!f || !f.cards) return null;
  return f.cards[ci] || null;
}
function cardLibrary(o) {
  const idx = loadSearchIdx(), want = { side: o.side || '', kind: o.kind || '', year: o.year || '', author: o.author || '', arg: o.arg || '' };
  const q = String(o.q || '').toLowerCase().trim(), page = Math.max(0, +o.page || 0);
  const NEG = new Set(['da', 'cp', 'k', 't', 'theory', 'case']);
  const facets = { side: {}, kind: {}, year: {}, author: {}, arg: {} }, out = [];
  for (const [file, f] of Object.entries(idx.files)) {
    if (!f.cards || !f.cards.length) continue;
    f.cards.forEach((c, ci) => {
      const heads = [c.pocket, c.hat, c.block, f.name].join('  ');
      const side = /(^|[^a-z])(aff|1ac|2ac|1ar|2ar)([^a-z]|$)/i.test(heads) ? 'aff' : /(^|[^a-z])(neg|1nc|2nc|1nr|2nr)([^a-z]|$)/i.test(heads) ? 'neg' : c.pos === 'aff' ? 'aff' : NEG.has(c.pos) ? 'neg' : 'unsure';
      const ym = String(c.cite || '').match(/[’'‘](\d{2})(?!\d)/), y4 = String(c.cite || '').match(/\b(19[5-9]\d|20[0-4]\d)\b/);
      const year = ym ? String(+ym[1] > 50 ? 1900 + +ym[1] : 2000 + +ym[1]) : y4 ? y4[1] : 'no year';
      const author = String(c.author || '').replace(/\s*[’'‘]?\d{2,4}\b.*$/, '').replace(/[\s,.;:]+$/, '').trim().slice(0, 60) || 'no author';
      const arg = String(c.block || c.hat || f.name.replace(/\.\w+$/, '')).trim().slice(0, 80);
      const v = { side, kind: c.pos || 'other', year, author, arg };
      if (q && ![c.tag, c.cite, arg].some(s => String(s || '').toLowerCase().includes(q))) return;
      // a card counts toward a facet's numbers if it passes every other facet's filter
      for (const k of Object.keys(facets)) if (Object.keys(want).every(j => j === k || !want[j] || want[j] === v[j])) facets[k][v[k]] = (facets[k][v[k]] || 0) + 1;
      if (Object.keys(want).every(j => !want[j] || want[j] === v[j])) out.push({ type: 'card', file, name: f.name, ci, tag: c.tag, cite: c.cite, author: c.author, block: c.block, hat: c.hat, pocket: c.pocket, pos: c.pos, side, year, read: cardRead(c.text).slice(0, 600), mtime: f.mtime });
    });
  }
  const top = (m, n, byKey) => Object.entries(m).sort((a, b) => byKey ? String(b[0]).localeCompare(String(a[0])) : b[1] - a[1]).slice(0, n);
  out.sort((a, b) => b.mtime - a.mtime);
  return { facets: { side: top(facets.side, 3), kind: top(facets.kind, 12), year: top(facets.year, 40, true), author: top(facets.author, 60), arg: top(facets.arg, 80) }, total: out.length, results: out.slice(page * 60, page * 60 + 60), page };
}
/* ---- end of the server.js copies ---- */
async function unzipText(bytes, want) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), out = {};
  let e = bytes.length - 22; while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return out;
  const n = dv.getUint16(e + 10, true); let p = dv.getUint32(e + 16, true);
  for (let i = 0; i < n && p + 46 <= bytes.length; i++) {
    const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), xl = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), at = dv.getUint32(p + 42, true);
    const name = TD.decode(bytes.subarray(p + 46, p + 46 + nl));
    if (want.includes(name)) {
      const start = at + 30 + dv.getUint16(at + 26, true) + dv.getUint16(at + 28, true), data = bytes.subarray(start, start + csize);
      try { out[name] = method === 0 ? TD.decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text(); } catch { }
    }
    p += 46 + nl + xl + cl;
  }
  return out;
}
window.PodiumOffice = {
  flowXlsx: flow => flowXlsx(flow),
  safeFileName: n => safeFileName(n),
  rfdDocx: b => rfdDocx(b),
  notesDocx: b => notesDocx(b),
  cutDocx: b => cutDocx(b),
  // Notes import: a Word file works here; a Google Docs link needs the desktop app (Google doesn't let pages fetch it).
  async notesImport(b) {
    if (!b || !b.data) return { error: 'In the browser, open the doc in Google Docs, use File → Download → Microsoft Word, then pick that file here. Importing by link needs the Podium desktop app.' };
    if (typeof DecompressionStream === 'undefined') return { error: 'This browser can’t open Word files. Update it, or copy and paste the text.' };
    PRE = await unzipText(Buffer.from(String(b.data), 'base64'), ['word/document.xml', 'word/styles.xml', 'word/numbering.xml']);
    try { return await notesImport(b); } finally { PRE = {}; }
  },
  async drillDoc(name, b64) {
    if (/\.docx$/i.test(name)) {
      if (typeof DecompressionStream === 'undefined') return { error: 'This browser can’t open Word files. Update it, or use Paste text.' };
      PRE = await unzipText(Buffer.from(b64, 'base64'), ['word/document.xml', 'word/styles.xml']);
    }
    try { return drillDoc(name, b64); } finally { PRE = {}; }
  },
  // the connected folder: read one file into an index entry (Word files into cards), and search the index
  async indexFile(name, bytes, size, mtime) {
    const ext = path.extname(name).toLowerCase(), stat = { size, mtimeMs: mtime };
    if (ext === '.docx' && typeof DecompressionStream !== 'undefined') {
      PRE = await unzipText(bytes, ['word/document.xml', 'word/styles.xml']);
      try { const e = indexDocx(name, bytes, stat); if (e) return e; } catch { } finally { PRE = {}; }
    }
    let text = '';
    if (['.txt', '.md', '.csv', '.html', '.htm'].includes(ext)) { text = TD.decode(bytes).slice(0, 200000); if (ext.startsWith('.htm')) text = text.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '); }
    return { name: path.basename(name), ext, size, mtime, pos: positionOf(path.basename(name)), text, cards: [] };
  },
  setIdx(i) { SIDX = i && i.files ? i : { v: 2, files: {}, at: 0 }; },
  runSearch: (q, pos, kind, folder) => runSearch(q, pos, kind, folder),
  searchCard: (file, ci) => searchCard(file, ci),
  cardLibrary: o => cardLibrary(o),
  fileText: b64 => Buffer.from(b64, 'base64').toString('utf8').replace(/^﻿/, ''),
};
})();
