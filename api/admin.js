import { db, auth, settings, goodPass } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { action = 'list', name = '', newPass = '', value = '', links = '' } = req.body || {};
  const target = String(name);
  try {
    const { sql } = await db();
    const me = await auth(req, res, sql);
    if (!me) return;
    if (!me.admin) return res.status(403).json({ error: 'Admins only' });
    const fail = error => res.status(400).json({ error });
    let detail;
    if (['delete', 'block'].includes(action) && target === me.name) return fail('You cannot do that to yourself');
    if (action === 'reset') {
      if (!goodPass(newPass)) return fail('Passcode: 8 to 72 characters');
      await sql`UPDATE st_users SET pass = crypt(${newPass}, gen_salt('bf')) WHERE name = ${target}`;
    } else if (action === 'block' || action === 'unblock') {
      await sql`UPDATE st_users SET blocked = ${action === 'block'} WHERE name = ${target}`;
    } else if (action === 'delete') {
      await sql.transaction([
        sql`DELETE FROM st_study WHERE student = ${target}`,
        sql`DELETE FROM st_lectures WHERE student = ${target}`,
        sql`DELETE FROM st_chat WHERE student = ${target}`,
        sql`DELETE FROM st_users WHERE name = ${target}`
      ]);
    } else if (action === 'detail') {
      const days = await sql`SELECT day, SUM(seconds) AS seconds FROM st_study WHERE student = ${target} GROUP BY day ORDER BY to_date(day, 'YYYY-MM-DD') DESC LIMIT 14`;
      const courses = await sql`SELECT COALESCE(NULLIF(subject, ''), 'General') AS course, COUNT(*) FILTER (WHERE done) AS done, COUNT(*) AS total FROM st_lectures WHERE student = ${target} AND NOT deleted GROUP BY 1 ORDER BY 1`;
      detail = { name: target, days, courses };
    } else if (action === 'signup') {
      await sql`INSERT INTO st_settings (key, value) VALUES ('signup', ${value === 'off' ? 'off' : 'on'}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
    } else if (action === 'announce') {
      await sql`INSERT INTO st_settings (key, value) VALUES ('announcement', ${String(value).trim().slice(0, 300)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
    } else if (action === 'saveCourse') {
      const title = target.trim().slice(0, 60), text = String(links).trim();
      if (!title || !text.includes('youtu') || text.length > 20000) return fail('Add a course name and YouTube links');
      await sql`INSERT INTO st_courses (name, links) VALUES (${title}, ${text}) ON CONFLICT (name) DO UPDATE SET links = excluded.links`;
    } else if (action === 'deleteCourse') {
      await sql`DELETE FROM st_courses WHERE name = ${target}`;
    }
    const users = await sql`SELECT u.name, u.fullname, u.admin, u.blocked,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name), 0) AS seconds,
      (SELECT MAX(to_date(day, 'YYYY-MM-DD'))::text FROM st_study s WHERE s.student = u.name) AS last,
      (SELECT COUNT(*) FROM st_lectures l WHERE l.student = u.name AND l.done AND NOT l.deleted) AS done
      FROM st_users u ORDER BY u.name`;
    const courses = await sql`SELECT name, links FROM st_courses ORDER BY name`;
    res.status(200).json({ users, courses, detail, ...(await settings(sql)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
