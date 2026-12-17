// Vercel serverless function: POST /api/lead
// Env vars: RESEND_API_KEY, OWNER_EMAIL, FROM_EMAIL, SHEETS_WEBHOOK_URL (optional), ALLOWED_ORIGINS (optional, comma separated)

const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Normalises Kenyan numbers: 0712345678 / 712345678 / +254712345678 -> 254712345678
function normalizePhone(p) {
  let d = String(p || '').replace(/[^\d+]/g, '');
  if (d.startsWith('+')) d = d.slice(1);
  if (d.startsWith('0')) d = '254' + d.slice(1);
  else if (/^[17]\d{8}$/.test(d)) d = '254' + d;
  return /^254[17]\d{8}$/.test(d) ? d : null;
}

function cors(req, res) {
  const allowed = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);
  const origin = req.headers.origin || '';
  if (!allowed.length) res.setHeader('Access-Control-Allow-Origin', '*');
  else if (allowed.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
}

// Light in-memory rate limit (per warm instance): 5 submissions / 10 min / IP
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 600000);
  arr.push(now);
  hits.set(ip, arr);
  return arr.length > 5;
}

module.exports = async (req, res) => {
  cors(req, res);
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method !== 'POST') return res.status(405).json({ ok: false, error: 'Method not allowed' });

  const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || 'unknown';
  if (limited(ip)) return res.status(429).json({ ok: false, error: 'Too many requests. Try again later.' });

  let b = req.body;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { b = {}; }
  }
  b = b || {};

  // Spam traps: honeypot field + form filled in under 2 seconds
  if (b.website) return res.status(200).json({ ok: true }); // silently drop bots
  if (b.ts && Date.now() - Number(b.ts) < 2000) return res.status(200).json({ ok: true });

  const name = String(b.name || '').trim().slice(0, 100);
  const email = String(b.email || '').trim().slice(0, 150);
  const message = String(b.message || '').trim().slice(0, 2000);
  const service = String(b.service || '').trim().slice(0, 100);
  const source = String(b.source || req.headers.referer || '').slice(0, 200);
  const phone = normalizePhone(b.phone);

  if (name.length < 2) return res.status(400).json({ ok: false, error: 'Please enter your name.' });
  if (!phone) return res.status(400).json({ ok: false, error: 'Enter a valid Kenyan phone number.' });
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return res.status(400).json({ ok: false, error: 'Enter a valid email address.' });

  const lead = { name, phone, email, service, message, source, time: new Date().toLocaleString('en-KE', { timeZone: 'Africa/Nairobi' }) };

  const tasks = [];

  // 1) Email notification via Resend
  if (process.env.RESEND_API_KEY && process.env.OWNER_EMAIL) {
    const html = `
      <h2>New lead: ${esc(name)}</h2>
      <p><b>Phone:</b> <a href="tel:+${phone}">+${phone}</a> |
         <a href="https://wa.me/${phone}">WhatsApp</a></p>
      ${email ? `<p><b>Email:</b> ${esc(email)}</p>` : ''}
      ${service ? `<p><b>Interested in:</b> ${esc(service)}</p>` : ''}
      ${message ? `<p><b>Message:</b><br>${esc(message).replace(/\n/g, '<br>')}</p>` : ''}
      <p style="color:#888">${esc(lead.time)} - ${esc(source)}</p>`;
    tasks.push(
      fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: process.env.FROM_EMAIL || 'Leads <onboarding@resend.dev>',
          to: process.env.OWNER_EMAIL.split(',').map((s) => s.trim()),
          reply_to: email || undefined,
          subject: `New lead: ${name} (${phone})`,
          html,
        }),
      }).then(async (r) => { if (!r.ok) throw new Error('Resend ' + r.status + ' ' + (await r.text())); })
    );
  }

  // 2) Log to Google Sheets via Apps Script webhook
  if (process.env.SHEETS_WEBHOOK_URL) {
    tasks.push(
      fetch(process.env.SHEETS_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(lead),
      }).then((r) => { if (!r.ok) throw new Error('Sheets ' + r.status); })
    );
  }

  if (!tasks.length) {
    console.error('No delivery channel configured (set RESEND_API_KEY+OWNER_EMAIL and/or SHEETS_WEBHOOK_URL)');
    return res.status(500).json({ ok: false, error: 'Server not configured.' });
  }

  const results = await Promise.allSettled(tasks);
  results.forEach((r) => r.status === 'rejected' && console.error(r.reason));
  if (results.every((r) => r.status === 'rejected'))
    return res.status(502).json({ ok: false, error: 'Could not send your request. Please call or WhatsApp us.' });

  return res.status(200).json({ ok: true });
};
