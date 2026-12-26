import { db, settings, cleanName, goodPass, answer, goodQuestions } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { name = '', pass = '', fullname = '' } = req.body || {};
  const user = String(name).trim().toLowerCase(), full = cleanName(fullname);
  if (full.length < 2) return res.status(400).json({ error: 'Write your full name' });
  if (!/^[a-z0-9_]{3,20}$/.test(user)) return res.status(400).json({ error: 'Username: 3 to 20 letters, numbers or _' });
  if (!goodPass(pass)) return res.status(400).json({ error: 'Password: 8 to 72 characters' });
  if (!goodQuestions(req.body)) return res.status(400).json({ error: 'Choose 2 different questions and answer both (2 to 60 characters)' });
  const { q1, q2, a1, a2 } = req.body;
  try {
    const { sql } = await db();
    if (!(await settings(sql)).signup) return res.status(403).json({ error: 'Sign-up is closed' });
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM st_users`;
    if (n >= 100) return res.status(403).json({ error: 'Sign-ups are full' });
    const made = await sql`INSERT INTO st_users (name, pass, fullname, q1, q2, a1, a2) VALUES (${user}, crypt(${pass}, gen_salt('bf')), ${full}, ${Number(q1)}, ${Number(q2)}, crypt(${answer(a1)}, gen_salt('bf')), crypt(${answer(a2)}, gen_salt('bf'))) ON CONFLICT (name) DO NOTHING RETURNING name`;
    if (!made.length) return res.status(409).json({ error: 'That username is taken' });
    res.status(201).json({ name: user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
