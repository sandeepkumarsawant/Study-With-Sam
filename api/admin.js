import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  let me, pass;
  try {
    me = decodeURIComponent(req.headers['x-student'] || '').trim().toLowerCase();
    pass = decodeURIComponent(req.headers['x-passcode'] || '');
  } catch { return res.status(400).end(); }
  const { action = 'list', name = '', newPass = '' } = req.body || {};
  try {
    const sql = neon(process.env.DATABASE_URL);
    // Checked on the server for every request
    const ok = await sql`SELECT name FROM st_users WHERE name = ${me} AND pass = crypt(${pass}, pass) AND admin`;
    if (!ok.length) return res.status(403).json({ error: 'Admins only' });
    if (action === 'reset') {
      if (typeof newPass !== 'string' || newPass.length < 8 || Buffer.byteLength(newPass) > 72) return res.status(400).json({ error: 'Passcode: 8 to 72 characters' });
      await sql`UPDATE st_users SET pass = crypt(${newPass}, gen_salt('bf')) WHERE name = ${String(name)}`;
    } else if (action === 'delete') {
      if (name === me) return res.status(400).json({ error: 'You cannot remove yourself' });
      await sql.transaction([
        sql`DELETE FROM st_study WHERE student = ${String(name)}`,
        sql`DELETE FROM st_lectures WHERE student = ${String(name)}`,
        sql`DELETE FROM st_users WHERE name = ${String(name)}`
      ]);
    }
    const users = await sql`SELECT u.name, u.admin,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name), 0) AS seconds,
      (SELECT MAX(to_date(day, 'YYYY-MM-DD'))::text FROM st_study s WHERE s.student = u.name) AS last,
      (SELECT COUNT(*) FROM st_lectures l WHERE l.student = u.name AND l.done AND NOT l.deleted) AS done
      FROM st_users u ORDER BY u.name`;
    res.status(200).json({ users });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
