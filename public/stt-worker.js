// Live transcripts: runs the Whisper tiny English model on this computer (transformers.js, WebAssembly).
// No Claude, nothing leaves the computer. The page sends microphone audio; this sends back text as you speak.
let SID = 0, asr = null, loading = null, rate = 48000, cur = new Float32Array(0), busy = false, lastLen = 0, flushing = false;
const SR = 16000;
const post = m => self.postMessage(m);

async function load() {
  if (asr) return asr;
  if (!loading) loading = (async () => {
    const T = await import(self.location.origin + '/stt/transformers.min.js');
    T.env.allowRemoteModels = false; T.env.allowLocalModels = true;
    T.env.localModelPath = self.location.origin + '/stt/models/';
    T.env.useBrowserCache = false;
    T.env.backends.onnx.wasm.wasmPaths = self.location.origin + '/stt/';
    T.env.backends.onnx.wasm.numThreads = 1;
    asr = await T.pipeline('automatic-speech-recognition', 'onnx-community/whisper-tiny.en', { dtype: 'q8', device: 'wasm' });
    return asr;
  })();
  return loading;
}

// Microphone audio arrives at the computer's rate; Whisper wants 16 kHz.
function down(x, from) {
  if (from === SR) return x;
  const r = from / SR, n = Math.floor(x.length / r), y = new Float32Array(n);
  for (let i = 0; i < n; i++) { const a = Math.floor(i * r), b = Math.min(x.length, Math.floor((i + 1) * r)); let s = 0; for (let j = a; j < b; j++) s += x[j]; y[i] = s / Math.max(1, b - a); }
  return y;
}
const cat = (a, b) => { const c = new Float32Array(a.length + b.length); c.set(a); c.set(b, a.length); return c; };
const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
// Whisper invents words in silence ("Thank you.", "[BLANK_AUDIO]"): drop those.
const clean = t => String(t || '').replace(/\[[^\]]*\]|\([^)]*\)|♪/g, ' ').replace(/\s+/g, ' ').trim();
const junk = t => !t || /^(thank you\.?|thanks for watching!?|you|bye\.?|\.+)$/i.test(t);

async function run(x) {
  if (rms(x) < 0.004) return '';
  const m = await load();
  const out = await m(x, { chunk_length_s: 30, return_timestamps: false });
  const t = clean(out && out.text); return junk(t) ? '' : t;
}

// Every couple of seconds the words so far in this stretch are shown in grey; at about 12 seconds the stretch is cut at
// the quietest moment near its end, written down for good, and the rest carries on.
async function pump() {
  if (busy) return; busy = true;
  try {
    for (;;) {
      const sid = SID, post = m => self.postMessage({ ...m, sid });
      if (cur.length >= SR * 12) {
        const from = SR * 7, w = SR / 5; let best = cur.length - w, low = Infinity;
        for (let i = from; i + w <= cur.length; i += w / 2) { const v = rms(cur, i, i + w); if (v < low) { low = v; best = i + w / 2; } }
        const left = cur.slice(0, best); cur = cur.slice(best); lastLen = 0;
        const t = await run(left); post({ final: t });
        continue;
      }
      if (flushing) {
        const left = cur; cur = new Float32Array(0); lastLen = 0; flushing = false;
        const t = left.length > SR / 3 ? await run(left) : ''; post({ final: t, done: true });
        continue;
      }
      if (cur.length - lastLen >= SR * 1.5) { lastLen = cur.length; const t = await run(cur); if (!flushing) post({ partial: t }); continue; }
      break;
    }
  } catch (e) { const post = m => self.postMessage({ ...m, sid: SID }); post({ error: String(e && e.message || e) }); cur = new Float32Array(0); if (flushing) { flushing = false; post({ final: '', done: true }); } }
  busy = false;
}

self.onmessage = async e => {
  const d = e.data || {};
  if (d.load) { try { await load(); post({ ready: true }); } catch (err) { post({ error: String(err && err.message || err) }); } return; }
  if (d.start) { SID = d.sid; rate = d.rate || 48000; cur = new Float32Array(0); lastLen = 0; flushing = false; return; }
  if (d.audio) { cur = cat(cur, down(d.audio, rate)); pump(); return; }
  if (d.flush) { flushing = true; pump(); }
};
