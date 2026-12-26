import { db, auth, quota } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { messages } = req.body || {};
  if (!Array.isArray(messages) || !messages.length) return res.status(400).json({ error: 'Type a question' });
  const contents = messages.slice(-7).map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 2000) }] }));
  while (contents.length && contents[0].role !== 'user') contents.shift();
  if (!contents.length) return res.status(400).json({ error: 'Type a question' });
  try {
    const { sql } = await db();
    const user = await auth(req, res, sql);
    if (!user) return;
    const key = process.env.GEMINI_API_KEY;
    if (!key) return res.status(503).json({ error: 'AI is not set up yet' });
    const q = await quota(sql, user);
    if (q.off) return res.status(403).json({ error: 'AI is switched off' });
    // Counted on the server so it cannot be reset from the browser
    const [row] = await sql`INSERT INTO st_chat (student, day, n) VALUES (${user.name}, (now() AT TIME ZONE 'Asia/Kolkata')::date, 1)
      ON CONFLICT (student, day) DO UPDATE SET n = st_chat.n + 1 RETURNING n`;
    const today = () => sql`UPDATE st_chat SET n = n - 1 WHERE student = ${user.name} AND day = (now() AT TIME ZONE 'Asia/Kolkata')::date`;
    let refund = today;
    if (row.n > q.base + q.reward) {
      await today(); // daily allowance is over, so take one from grace
      const [g] = await sql`UPDATE st_users SET grace = grace - 1 WHERE name = ${user.name} AND grace > 0 RETURNING grace`;
      if (!g) return res.status(429).json({ error: 'You have used today\'s questions. Study 1 hour to earn 2 more.' });
      refund = () => sql`UPDATE st_users SET grace = grace + 1 WHERE name = ${user.name}`;
    }
    const model = process.env.GEMINI_MODEL || 'gemini-3.5-flash-lite';
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: 'You are a study helper for students. Explain clearly and briefly in the language the student uses, in plain text. Say when you are not sure. Keep content suitable for young people.' }] },
        contents
      })
    });
    const j = await r.json();
    if (!r.ok) {
      await refund();
      console.error(r.status, j.error?.message);
      return res.status(502).json({ error: r.status === 429 ? 'The free AI limit is used up for now. Try later.' : `AI error ${r.status}` });
    }
    const answer = (j.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || '').join('').trim();
    res.status(200).json({ answer: answer || 'No answer. Try asking in another way.', left: (await quota(sql, { ...user, grace: (await sql`SELECT grace FROM st_users WHERE name = ${user.name}`)[0].grace })).left });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
}
