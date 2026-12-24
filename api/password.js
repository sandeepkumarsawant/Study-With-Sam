import { db, auth, goodPass } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { newPass } = req.body || {};
  if (!goodPass(newPass)) return res.status(400).json({ error: 'New passcode: 8 to 72 characters' });
  try {
    const { sql } = await db();
    // The old passcode arrives in the header and must match
    const user = await auth(req, res, sql);
    if (!user) return;
    await sql`UPDATE st_users SET pass = crypt(${newPass}, gen_salt('bf')) WHERE name = ${user.name}`;
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
