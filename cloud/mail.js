/* Sends one email (formatted, with a plain-text copy for apps that don't show formatting) through Podium's own Gmail account (free, about 500 a day, no domain needed), for password
   resets. Needs the MAIL_USER (the Gmail address) and MAIL_PASSWORD (a Google app password) secrets; see README.md. */
import { connect } from 'cloudflare:sockets';

export const mailReady = env => !!(env.MAIL_USER && env.MAIL_PASSWORD);
const b64 = s => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
const part = (type, s) => [`Content-Type: text/${type}; charset=utf-8`, 'Content-Transfer-Encoding: base64', '', ...b64(s).match(/.{1,76}/g)];

// Throws when Gmail doesn't take the message.
export async function sendMail(env, to, subject, text, html) {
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
      'Content-Type: multipart/alternative; boundary="podium-part"', '', '--podium-part', ...part('plain', text), '--podium-part', ...part('html', html), '--podium-part--', '.'].join('\r\n'), '250');
  };
  let timer;
  try { await Promise.race([talk(), new Promise((_, no) => { timer = setTimeout(() => no(new Error('mail: Gmail took too long')), 15000); })]); }
  finally { clearTimeout(timer); sock.close().catch(() => { }); }
}

// The password reset email. Mail apps drop <style> and newer CSS, so it's tables with inline styles. The logo comes from
// the website; when a mail app blocks pictures, the name next to it still shows.
export function resetMail(email, code, made, first) { // first: the account never had a password
  const day = new Date(made).toLocaleDateString('en-US', { dateStyle: 'long', timeZone: 'UTC' });
  const text = `Someone asked to ${first ? 'make a' : 'reset the'} password ${first ? 'for' : 'of'} the Podium account for ${email}.

Your code: ${code}

Type it in Podium, where you asked for it. It works once, for 30 minutes. Don't share it: Podium never asks for it anywhere else.

${first ? '' : `This account was made on ${day}. If that wasn't you, tick "Someone else made or used this account" when you set the new password.

`}If you didn't ask for this, ignore this email.${first ? '' : ' Your password stays the same.'}

This email was sent automatically, and replies aren't read.
`;
  const who = email.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`), font = "font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
  const p = (s, css = '') => `<p style="margin:0 0 16px;font-size:16px;line-height:24px;color:#3c3c43;${css}">${s}</p>`;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Your Podium password ${first ? '' : 'reset '}code</title></head>
<body style="margin:0;padding:0;background:#f2f2f7">
<div style="display:none;max-height:0;overflow:hidden">Type this code in Podium to set ${first ? 'your' : 'a new'} password. It works for 30 minutes.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f7;${font}"><tr><td align="center" style="padding:32px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#000000;border-bottom:4px solid #0a84ff;padding:12px 8px"><table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td><img src="https://parkerhuynh.github.io/Podium/app/icon-192.png" width="64" height="64" alt="" style="display:block;border:0"></td>
<td style="font-size:22px;font-weight:700;letter-spacing:-.3px;color:#ffffff;${font}">Podium</td></tr></table></td></tr>
<tr><td style="padding:32px 28px 12px;${font}">
<h1 style="margin:0 0 12px;font-size:26px;line-height:32px;letter-spacing:-.4px;color:#000000">${first ? 'Create' : 'Reset'} your password</h1>
${p(`Type this code in Podium to set ${first ? 'a' : 'a new'} password for <b style="color:#000000">${who}</b>.`)}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:8px 0 12px"><tr><td align="center" style="background:#eaf4ff;border:1px solid #b9dcff;border-radius:12px;padding:22px 8px;font:700 34px/40px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;letter-spacing:3px;white-space:nowrap;color:#000000">${code}</td></tr></table>
${p('Works once, for 30 minutes.', 'text-align:center;font-size:14px;line-height:20px;margin-bottom:28px')}
${p('Don’t share this code. Podium never asks for it anywhere else.')}
${p(`If you didn’t ask for this, ignore this email.${first ? '' : ' Your password stays the same.'}`)}
</td></tr>
${first ? '' : `<tr><td style="padding:0 28px 28px;${font}"><div style="border-top:1px solid #e5e5ea;padding-top:16px">
${p(`This account was made on ${day}. If that wasn’t you, tick “Someone else made or used this account” when you set the new password.`, 'font-size:13px;line-height:19px;margin-bottom:0')}</div></td></tr>`}
</table>
${p('This email was sent automatically, and replies aren’t read.', 'font-size:12px;line-height:18px;margin:16px 0 0;color:#6e6e73')}
</td></tr></table></body></html>`;
  return { text, html };
}
