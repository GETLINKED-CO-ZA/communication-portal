import crypto from 'node:crypto';
const FOUNDER = 'founder@getlinked.co.za';
const TTL = 60 * 60 * 24 * 30;

async function db(...cmd) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  const r = await fetch(url, { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(cmd) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.result;
}
const sign = s => crypto.createHmac('sha256', process.env.ADMIN_KEY).update(s).digest('hex');
const clean = (v, n = 2000) => String(v ?? '').trim().slice(0, n);
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const post = (k, who, text) => db('RPUSH', k + ':m', JSON.stringify({ who, text, t: Date.now() }));

async function state(k) {
  const a = await db('HGETALL', k);
  const h = {};
  for (let i = 0; i < a.length; i += 2) h[a[i]] = a[i + 1];
  return h;
}
async function sendMail(to, html) {
  const r = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: { 'api-key': process.env.BREVO_API_KEY, 'content-type': 'application/json' },
    body: JSON.stringify({ sender: { name: 'LINK F.L.A.M', email: process.env.SENDER_EMAIL }, to: [{ email: to }], subject: 'Your F.L.A.M project conversation', htmlContent: html })
  });
  if (!r.ok) throw new Error('Brevo: ' + await r.text());
}

export default async function handler(req, res) {
  const fail = (m, c = 400) => res.status(c).json({ error: m });
  try {
    if (req.method !== 'POST') return fail('Not allowed', 405);
    const b = req.body || {};
    if (!process.env.ADMIN_KEY) return fail('ADMIN_KEY is not set in Vercel.', 500);

    if (b.action === 'create') {
      if (b.key !== process.env.ADMIN_KEY) return fail('Wrong admin key.', 401);
      const room = crypto.randomBytes(9).toString('hex');
      await db('HSET', 'flam:' + room, 'created', Date.now());
      await db('EXPIRE', 'flam:' + room, TTL);
      return res.json({ room });
    }

    const room = clean(b.room, 40), role = b.role, k = 'flam:' + room;
    if (!['seeker', 'freelancer'].includes(role)) return fail('Choose a role.');
    if (!await db('EXISTS', k)) return fail('This portal link is not valid or has expired. Ask LINK for a new one.', 404);

    if (b.action === 'join') {
      const email = clean(b.email, 200).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('Enter a valid email address.');
      await db('HSETNX', k, role, email);
      if (await db('HGET', k, role) !== email) return fail('A different email is already registered for this side.', 401);
      const h = await state(k);
      if (h.seeker && h.freelancer && await db('HSETNX', k, 'welcomed', 1)) {
        await post(k, 'link', 'Welcome to the F.L.A.M Communication Portal.\n\nHere you will discuss the project, expectations, and pre-results for the project. The Seeker answers a few questions first, then the Freelancer responds.');
        await db('EXPIRE', k + ':m', TTL);
      }
      return res.json({ token: sign(`${room}|${role}|${email}`) });
    }

    let h = await state(k);
    if (!h[role] || b.token !== sign(`${room}|${role}|${h[role]}`)) return fail('Please sign in again.', 401);
    const open = h.welcomed && !h.done;

    if (b.action === 'say' && open && clean(b.text)) await post(k, role, clean(b.text));

    if (b.action === 'answers' && open) {
      const field = role === 'seeker' ? 'questions' : 'replies';
      const items = (Array.isArray(b.items) ? b.items : []).slice(0, 7).map(i => ({ q: clean(i.q, 200), a: clean(i.a, 1000) })).filter(i => i.q && i.a);
      if (items.length < 4) return fail('Please answer all four main questions.');
      if (role === 'freelancer' && !h.questions) return fail('Wait for the Seeker first.');
      if (await db('HSETNX', k, field, JSON.stringify(items)))
        await post(k, role, items.map(i => `${i.q}\n${i.a}`).join('\n\n'));
    }

    if (b.action === 'ask' && open && role === 'seeker' && h.replies && await db('HSETNX', k, 'asked', 1))
      await post(k, 'seeker', 'Please share your details so we can talk directly:\n1. Contact number for calls\n2. WhatsApp number\n3. Email address');

    if (b.action === 'details' && open && role === 'freelancer' && h.asked) {
      const call = clean(b.call, 40), wa = clean(b.whatsapp, 40), mail = clean(b.email, 200);
      if (!call || !wa || !mail) return fail('Please fill in all three details.');
      if (await db('HSETNX', k, 'details', 1))
        await post(k, 'freelancer', `Call: ${call}\nWhatsApp: ${wa}\nEmail: ${mail}`);
    }

    if (b.action === 'finish' && open && h.details && await db('HSETNX', k, 'sending', 1)) {
      try {
        const msgs = (await db('LRANGE', k + ':m', 0, -1)).map(JSON.parse);
        const names = { link: 'LINK', seeker: 'Seeker', freelancer: 'Freelancer' };
        const font = 'font-family:Figtree,Arial,sans-serif';
        const rows = msgs.map(m => `<tr><td style="padding:0 24px 12px"><div style="background:${m.who === 'seeker' ? '#4a3a14' : '#2a2a2a'};border:1px solid ${m.who === 'link' ? '#e0a52a' : '#333333'};border-radius:14px;padding:14px 16px;color:#ffffff;font-size:15px;line-height:1.6"><b style="color:#e0a52a">${names[m.who]}</b> <span style="color:#aaaaaa;font-size:12px">${new Date(m.t).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg' })}</span><br>${esc(m.text).replace(/\n/g, '<br>')}</div></td></tr>`).join('');
        const html = `<body style="margin:0;background:#161616"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#161616"><tr><td align="center"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;${font}"><tr><td align="center" style="padding:32px 24px 8px"><img src="https://${req.headers.host}/flam-logo.png" width="320" alt="LINK F.L.A.M" style="max-width:100%;height:auto;color:#e0a52a"></td></tr><tr><td align="center" style="padding:8px 24px 28px;color:#ffffff;font-size:22px;font-weight:bold">Your project conversation</td></tr>${rows}<tr><td align="center" style="padding:24px;color:#e0a52a;font-size:18px;font-weight:bold">Thank you for advancing your world</td></tr></table></td></tr></table></body>`;
        for (const to of new Set([h.seeker, h.freelancer, FOUNDER])) await sendMail(to, html);
        await db('HSET', k, 'done', 1);
      } catch (e) {
        await db('HDEL', k, 'sending');
        console.error(e);
        return fail('The email could not be sent. Please try again.', 502);
      }
    }

    h = await state(k);
    const messages = (await db('LRANGE', k + ':m', 0, -1)).map(JSON.parse);
    res.json({
      messages, ready: !!h.welcomed, done: !!h.done, asked: !!h.asked, details: !!h.details,
      questions: h.questions ? JSON.parse(h.questions) : null, replied: !!h.replies
    });
  } catch (e) {
    console.error(e);
    fail('Something went wrong. Check the Vercel logs.', 500);
  }
}
