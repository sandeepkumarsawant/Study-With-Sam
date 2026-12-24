import { db, auth, cleanName } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { device, lectures = [], study = [], fullname } = req.body || {};
  if (typeof device !== 'string' || !Array.isArray(lectures) || !Array.isArray(study)) return res.status(400).end();
  try {
    const { sql } = await db();
    const user = await auth(req, res, sql);
    if (!user) return;
    const student = user.name;
    if (cleanName(fullname).length >= 2) {
      user.fullname = cleanName(fullname);
      await sql`UPDATE st_users SET fullname = ${user.fullname} WHERE name = ${student}`;
    }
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
    res.status(200).json({ me: { fullname: user.fullname, admin: user.admin }, lectures: rows.map(l => ({ ...l, u: Number(l.u) })), days: toMap(days), watched: toMap(watched) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
