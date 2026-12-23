import { neon } from '@neondatabase/serverless';

export default async function handler(req, res) {
  // Students are rows in st_users; passcodes are stored as bcrypt hashes
  let student, pass;
  try {
    student = decodeURIComponent(req.headers['x-student'] || '').trim().toLowerCase();
    pass = decodeURIComponent(req.headers['x-passcode'] || '');
  } catch { return res.status(400).end(); }
  if (!student || !pass) return res.status(401).json({ error: 'Wrong name or passcode' });
  try {
    const found = await neon(process.env.DATABASE_URL)`SELECT name FROM st_users WHERE name = ${student} AND pass = crypt(${pass}, pass)`;
    if (!found.length) return res.status(401).json({ error: 'Wrong name or passcode' });
  } catch (e) {
    console.error(e);
    return res.status(500).json({ error: 'Database error' });
  }
  if (req.method !== 'POST') return res.status(405).end();
  const { device, lectures = [], study = [] } = req.body || {};
  if (typeof device !== 'string' || !Array.isArray(lectures) || !Array.isArray(study)) return res.status(400).end();
  try {
    const sql = neon(process.env.DATABASE_URL);
    const writes = [
      ...lectures.map(l => sql`
        INSERT INTO st_lectures (student, id, subject, title, pos, done, deleted, updated)
        VALUES (${student}, ${l.id}, ${l.subject || ''}, ${l.title || ''}, ${l.pos || 0}, ${!!l.done}, ${!!l.deleted}, ${l.u || 0})
        ON CONFLICT (student, id) DO UPDATE SET subject = excluded.subject, title = excluded.title, pos = excluded.pos,
          done = excluded.done, deleted = excluded.deleted, updated = excluded.updated
        WHERE excluded.updated > st_lectures.updated`),
      ...study.map(s => sql`
        INSERT INTO st_study (student, device, day, lecture_id, seconds) VALUES (${student}, ${device}, ${s.day}, ${s.id}, ${s.seconds})
        ON CONFLICT (student, device, day, lecture_id) DO UPDATE SET seconds = GREATEST(st_study.seconds, excluded.seconds)`)
    ];
    if (writes.length) await sql.transaction(writes);
    const [rows, days, watched] = await Promise.all([
      sql`SELECT id, subject, title, pos, done, deleted, updated AS u FROM st_lectures WHERE student = ${student}`,
      sql`SELECT day AS k, SUM(seconds) AS s FROM st_study WHERE student = ${student} GROUP BY day`,
      sql`SELECT lecture_id AS k, SUM(seconds) AS s FROM st_study WHERE student = ${student} GROUP BY lecture_id`
    ]);
    const toMap = r => Object.fromEntries(r.map(x => [x.k, Number(x.s)]));
    res.status(200).json({ lectures: rows.map(l => ({ ...l, u: Number(l.u) })), days: toMap(days), watched: toMap(watched) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
