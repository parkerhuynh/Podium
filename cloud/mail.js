/* Sends one plain-text email through Podium's own Gmail account (free, about 500 a day, no domain needed), for password
   resets. Needs the MAIL_USER (the Gmail address) and MAIL_PASSWORD (a Google app password) secrets; see README.md. */
import { connect } from 'cloudflare:sockets';

export const mailReady = env => !!(env.MAIL_USER && env.MAIL_PASSWORD);
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));

// Throws when Gmail doesn't take the message.
export async function sendMail(env, to, subject, text) {
  if (!/^[\x21-\x7e]+$/.test(to) || /[<>]/.test(to)) throw new Error('mail: address not supported');
  const user = env.MAIL_USER.trim(), pass = env.MAIL_PASSWORD.replace(/\s/g, ''); // Google shows it in groups of four
  const sock = connect({ hostname: 'smtp.gmail.com', port: 465 }, { secureTransport: 'on', allowHalfOpen: false });
  const w = sock.writable.getWriter(), r = sock.readable.getReader(), dec = new TextDecoder();
  // sends a line (or nothing, for Gmail's greeting) and waits for the reply, whose last line is "250 …", not "250-…"
  const say = async (step, line, want) => {
    if (line) await w.write(new TextEncoder().encode(line + '\r\n'));
    let got = '', end;
    while (!(end = got.match(/(?:^|\n)(\d{3}) [^\n]*\n$/))) {
      const { value, done } = await r.read();
      if (done) throw new Error(`mail: Gmail hung up at ${step}`);
      got += dec.decode(value, { stream: true });
    }
    if (end[1] !== want) throw new Error(`mail: ${step} answered ${end[1]}`); // never the address or the password
  };
  const talk = async () => {
    await say('hello', '', '220');
    await say('EHLO', 'EHLO podium', '250');
    await say('sign-in', 'AUTH PLAIN ' + b64(`\0${user}\0${pass}`), '235');
    await say('from', `MAIL FROM:<${user}>`, '250');
    await say('to', `RCPT TO:<${to}>`, '250');
    await say('DATA', 'DATA', '354');
    await say('message', [`From: Podium <${user}>`, `To: <${to}>`, `Subject: ${subject}`, `Date: ${new Date().toUTCString()}`, 'Auto-Submitted: auto-generated', 'MIME-Version: 1.0',
      'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: base64', '', ...b64(text).match(/.{1,76}/g), '.'].join('\r\n'), '250');
  };
  let timer;
  try { await Promise.race([talk(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('mail: Gmail took too long')), 15000); })]); }
  finally { clearTimeout(timer); sock.close().catch(() => { }); }
}
