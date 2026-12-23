import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { name = '', pass = '' } = req.body || {};
  const user = String(name).trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(user)) return res.status(400).json({ error: 'Name: 3 to 20 letters, numbers or _' });
  if (typeof pass !== 'string' || pass.length < 8 || Buffer.byteLength(pass) > 72) return res.status(400).json({ error: 'Passcode: 8 to 72 characters' });
  try {
    const sql = neon(process.env.DATABASE_URL);
    const [{ n }] = await sql`SELECT count(*)::int AS n FROM st_users`;
    if (n >= 100) return res.status(403).json({ error: 'Sign-ups are full' });
    // An existing account is never overwritten
    const made = await sql`INSERT INTO st_users (name, pass) VALUES (${user}, crypt(${pass}, gen_salt('bf'))) ON CONFLICT (name) DO NOTHING RETURNING name`;
    if (!made.length) return res.status(409).json({ error: 'That name is taken' });
    res.status(201).json({ name: user });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
