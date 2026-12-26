// Password reset by security questions, contact admin and premium orders
import { db, auth, goodPass, answer, goodQuestions } from './_db.js';
import { ready, notify, tg } from './_tg.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const body = req.body || {};
  const fail = (error, code = 400) => res.status(code).json({ error });
  const name = String(body.name || '').trim().toLowerCase();
  try {
    const { sql } = await db();

    // These three work without logging in
    if (body.action === 'questions') {
      const [u] = await sql`SELECT q1, q2 FROM st_users WHERE name = ${name} AND a1 <> ''`;
      return res.status(200).json({ questions: u ? [u.q1, u.q2] : null });
    }
    if (body.action === 'reset') {
      if (!goodPass(body.newPass)) return fail('New password: 8 to 72 characters');
      // The try is counted first, so many requests at once cannot get extra guesses
      const [u] = await sql`UPDATE st_users SET fails = fails + 1 WHERE name = ${name} AND a1 <> '' AND (locked_until IS NULL OR locked_until < now()) RETURNING fails`;
      if (!u) return fail('Reset is not available now. Try after 1 hour or ask the admin.', 429);
      const given = Array.isArray(body.answers) ? body.answers.map(answer) : [];
      const [ok] = u.fails <= 5 ? await sql`UPDATE st_users SET pass = crypt(${body.newPass}, gen_salt('bf')), fails = 0, reset_req = false
        WHERE name = ${name} AND a1 = crypt(${given[0] || ''}, a1) AND a2 = crypt(${given[1] || ''}, a2) RETURNING name` : [];
      if (ok) return res.status(200).json({ ok: true });
      if (u.fails >= 5) {
        await sql`UPDATE st_users SET fails = 0, locked_until = now() + interval '1 hour' WHERE name = ${name}`;
        return fail('Too many wrong answers. Try after 1 hour or ask the admin.', 429);
      }
      return fail(`Wrong answers. ${5 - u.fails} tries left.`);
    }
    if (body.action === 'request') {
      const [u] = await sql`UPDATE st_users SET reset_req = true WHERE name = ${name} AND NOT reset_req RETURNING name`;
      if (u) await notify(`🔑 Password reset request from @${u.name}. Confirm who is asking before you approve.`);
      return res.status(200).json({ ok: true }); // same reply whether or not the account exists
    }

    const user = await auth(req, res, sql);
    if (!user) return;
    if (body.action === 'security') {
      if (!goodQuestions(body)) return fail('Choose 2 different questions and answer both (2 to 60 characters)');
      await sql`UPDATE st_users SET q1 = ${Number(body.q1)}, q2 = ${Number(body.q2)}, a1 = crypt(${answer(body.a1)}, gen_salt('bf')), a2 = crypt(${answer(body.a2)}, gen_salt('bf')), fails = 0, locked_until = NULL WHERE name = ${user.name}`;
      return res.status(200).json({ ok: true });
    }
    if (!['contact', 'order'].includes(body.action)) return fail('Unknown action');
    if (!ready()) return fail('Telegram is not set up yet. Ask your admin.', 503);

    if (body.action === 'contact') {
      const message = String(body.message || '').trim().slice(0, 1000);
      if (!message) return fail('Write a message');
      const [row] = await sql`INSERT INTO st_contact (student, day, n) VALUES (${user.name}, (now() AT TIME ZONE 'Asia/Kolkata')::date, 1)
        ON CONFLICT (student, day) DO UPDATE SET n = st_contact.n + 1 RETURNING n`;
      if (row.n > 5) return fail('You can send 5 messages a day', 429);
      await tg('sendMessage', { chat_id: process.env.TELEGRAM_CHAT_ID, text: `💬 ${user.fullname || user.name} (@${user.name}):\n${message}` });
      return res.status(200).json({ ok: true });
    }

    const plan = body.plan, utr = String(body.utr || '').replace(/\s+/g, '').toUpperCase(), image = String(body.image || '');
    if (!['plus', 'pro'].includes(plan)) return fail('Choose a plan');
    if (!/^[A-Z0-9]{8,30}$/.test(utr)) return fail('Enter the UPI transaction ID (UTR)');
    const m = image.match(/^data:image\/jpeg;base64,([A-Za-z0-9+/]+={0,2})$/);
    if (!m || image.length > 1500000) return fail('Attach the payment screenshot');
    const [waiting] = await sql`SELECT id FROM st_orders WHERE student = ${user.name} AND status = 'pending'`;
    if (waiting) return fail('Your last payment is still being checked');
    // A used transaction ID is refused; a rejected one can be sent again by the same user
    const [order] = await sql`INSERT INTO st_orders (student, plan, utr) VALUES (${user.name}, ${plan}, ${utr})
      ON CONFLICT (utr) DO UPDATE SET plan = excluded.plan, status = 'pending', at = now()
      WHERE st_orders.status = 'rejected' AND st_orders.student = excluded.student RETURNING id`;
    if (!order) return fail('This transaction ID was already used', 409);
    const form = new FormData();
    form.set('chat_id', process.env.TELEGRAM_CHAT_ID);
    form.set('caption', `💳 ${user.fullname || user.name} (@${user.name})\nPlan: ${plan === 'pro' ? 'Pro ₹99' : 'Plus ₹49'}\nUTR: ${utr}\nCheck your bank before you approve.`);
    form.set('reply_markup', JSON.stringify({ inline_keyboard: [[{ text: '✅ Approve', callback_data: 'ok:' + order.id }, { text: '❌ Reject', callback_data: 'no:' + order.id }]] }));
    form.set('photo', new Blob([Buffer.from(m[1], 'base64')], { type: 'image/jpeg' }), 'payment.jpg');
    try {
      await tg('sendPhoto', form);
    } catch (e) {
      console.error(e.message);
      await sql`DELETE FROM st_orders WHERE id = ${order.id}`;
      return fail('Could not send it to the admin. Try again.', 502);
    }
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
