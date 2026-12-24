import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  let user, pass;
  try {
    user = decodeURIComponent(req.headers['x-student'] || '').trim().toLowerCase();
    pass = decodeURIComponent(req.headers['x-passcode'] || '');
  } catch { return res.status(400).end(); }
  const { newPass } = req.body || {};
  if (typeof newPass !== 'string' || newPass.length < 8 || Buffer.byteLength(newPass) > 72) return res.status(400).json({ error: 'New passcode: 8 to 72 characters' });
  try {
    const sql = neon(process.env.DATABASE_URL);
    // Changes only when the current passcode matches
    const done = await sql`UPDATE st_users SET pass = crypt(${newPass}, gen_salt('bf')) WHERE name = ${user} AND pass = crypt(${pass}, pass) RETURNING name`;
    if (!done.length) return res.status(401).json({ error: 'Old passcode is wrong' });
    res.status(200).json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
