/* Phone alerts, the parts with no server: Web Push encryption and signing, round start times, what each alert says.
   Used by push.js; test/push.test.js runs them in Node. */
const SUBJECT = 'https://github.com/parkerhuynh/Podium';
// Only real push services: this server never POSTs anywhere else for a stranger.
const PUSH_HOST = /^(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[\w-]+\.push\.apple\.com|[\w.-]+\.notify\.windows\.com)$/;

export const enc = s => new TextEncoder().encode(s);
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
export const b64u = u8 => { let s = ''; for (const c of u8) s += String.fromCharCode(c); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(s).length + 3) % 4)), c => c.charCodeAt(0));

/* ---------- Web Push: aes128gcm payload (RFC 8291) and VAPID (RFC 8292) ---------- */
export async function wpEncrypt(p256dh, auth, text) {
  const ua = unb64u(p256dh), secret = unb64u(auth), C = crypto.subtle;
  const as = await C.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPub = new Uint8Array(await C.exportKey('raw', as.publicKey));
  const uaKey = await C.importKey('raw', ua, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await C.deriveBits({ name: 'ECDH', public: uaKey }, as.privateKey, 256));
  const hkdf = async (salt, ikm, info, n) => new Uint8Array(await C.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await C.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hkdf(secret, ecdh, cat(enc('WebPush: info\0'), ua, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), nonce = await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
  const ct = new Uint8Array(await C.encrypt({ name: 'AES-GCM', iv: nonce }, await C.importKey('raw', cek, 'AES-GCM', false, ['encrypt']), cat(enc(text), new Uint8Array([2]))));
  const head = new Uint8Array(21); head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = 65;
  return cat(head, asPub, ct);
}
export async function vapidHeader(endpoint, keys) {
  const part = o => b64u(enc(JSON.stringify(o)));
  const unsigned = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: SUBJECT });
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, keys.priv, enc(unsigned)));
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.pub}`;
}

/* ---------- when a round starts ---------- */
const T_ZONES = { EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420, AKST: -540, AKDT: -480, HST: -600, HDT: -540 };
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function zoneOffset(tz, ms) { // minutes ahead of UTC in an IANA zone at that moment
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return (Date.UTC(+p.year, p.month - 1, +p.day, +p.hour, +p.minute) - Math.floor(ms / 60000) * 60000) / 60000;
}
// Tabroom's "Sat 12:45 PM CST" on the tournament day that's a Saturday (the first day if none is), like tAtFrom in tourn.js.
// No zone on the page: the phone's own zone.
export function startAt(w, st, tz) {
  if (!st || !/^\d\d:\d\d$/.test(st.time || '') || !/^\d{4}-\d\d-\d\d$/.test(w.date || '')) return 0;
  const [y, mo, d] = w.date.split('-').map(Number), first = Date.UTC(y, mo - 1, d);
  const n = /^\d{4}-\d\d-\d\d$/.test(w.end || '') ? Math.max(0, Math.min(14, Math.round((Date.parse(w.end) - first) / 86400000))) : 0;
  let day = first; for (let i = 0; i <= n; i++) { const x = first + i * 86400000; if (new Date(x).getUTCDay() === DAYS.indexOf(st.dow)) { day = x; break; } }
  const [hh, mm] = st.time.split(':').map(Number), wall = day + (hh * 60 + mm) * 60000;
  if (st.tz in T_ZONES) return wall - T_ZONES[st.tz] * 60000;
  try { return wall - zoneOffset(tz || 'America/Chicago', wall) * 60000; } catch { return wall - T_ZONES.CST * 60000; }
}
const clock = (ms, tz) => { try { return new Date(ms).toLocaleTimeString('en-US', { timeZone: tz || 'America/Chicago', hour: 'numeric', minute: '2-digit' }); } catch { return ''; } };

/* ---------- what each alert says ---------- */
export function pairText(w, p, flip) {
  const sides = Array.isArray(w.sides) && w.sides.length === 2 ? w.sides : ['Aff', 'Neg'], aff = p.aff === w.me, opp = aff ? p.neg : p.aff;
  return [flip ? `vs ${opp} (flip for sides)` : `${aff ? sides[0] : sides[1]} vs ${opp}`, p.room ? 'Room ' + p.room : '', p.judge ? 'Judge ' + p.judge : ''].filter(Boolean).join(' · ');
}
// One watch against the pairings Podium Cloud has read: the alerts it's owed. seen(k) / mark(k, v) remember what was sent.
export function alertsFor(w, rounds, now, lead, tz, seen, mark) {
  const out = [], base = 'b:' + w.tid + ':' + w.event, first = !seen(base);
  for (const r of rounds) {
    const d = r.data; if (!d) continue;
    const at = startAt(w, d.start, tz), when = at ? `${clock(at, tz)}–${clock(at + (w.len || 120) * 60000, tz)}` : '';
    const name = r.label.slice(w.event.length).trim() || r.label, p = (d.pairs || []).find(x => x.aff === w.me || x.neg === w.me);
    const tag = 'podium-r-' + r.id, url = '#tourn';
    if (p) {
      const sig = [p.aff, p.neg, p.room, p.judge].join('|'), was = seen('p:' + r.id);
      if (was !== sig) {
        mark('p:' + r.id, sig);
        if (!first) out.push({ title: `${name} ${was ? 'pairing changed' : 'pairings are out'}`, body: [pairText(w, p, d.flip), when, w.name].filter(Boolean).join(' · '), tag, url });
      }
    }
    if (at && now >= at - lead * 60000 && now < at + 60000 && !seen('s:' + r.id)) {
      mark('s:' + r.id, '1');
      const mins = Math.max(0, Math.round((at - now) / 60000));
      out.push({ title: `${name} ${mins ? `starts in ${mins} minute${mins === 1 ? '' : 's'}` : 'is starting'} (${when})`, body: p ? pairText(w, p, d.flip) : `No pairing for ${w.me} yet · ${w.name || ''}`, tag: tag + '-start', url });
    }
  }
  if (first) mark(base, '1'); // rounds posted before you turned alerts on don't ping
  return out;
}

/* ---------- the server side ---------- */
export const S = (v, n) => String(v == null ? '' : v).slice(0, n);
export function cleanWatch(b) {
  const s = b && b.sub, ep = s && S(s.endpoint, 1000);
  let host = ''; try { const u = new URL(ep); if (u.protocol === 'https:') host = u.hostname; } catch { }
  if (!PUSH_HOST.test(host) || !s.keys || !/^[\w-]{80,100}$/.test(s.keys.p256dh || '') || !/^[\w-]{16,32}$/.test(s.keys.auth || '')) return { error: 'That isn’t a push address Podium Cloud can use.' };
  let tz = S(b.tz, 64); try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = ''; }
  const day = x => /^\d{4}-\d\d-\d\d$/.test(x || '') ? x : '';
  const watches = (Array.isArray(b.watches) ? b.watches : []).filter(w => w && /^\d{1,9}$/.test(String(w.tid)) && w.event && w.me).slice(0, 6)
    .map(w => ({ tid: String(w.tid), event: S(w.event, 40), me: S(w.me, 80), name: S(w.name, 120), len: Math.max(20, Math.min(300, +w.len || 120)), date: day(w.date), end: day(w.end), sides: Array.isArray(w.sides) ? w.sides.slice(0, 2).map(x => S(x, 20)) : null }));
  return { sub: { endpoint: ep, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }, watches, lead: Math.max(1, Math.min(120, +b.lead || 15)), tz };
}
