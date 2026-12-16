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
