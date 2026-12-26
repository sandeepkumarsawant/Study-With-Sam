import { db, auth } from './_db.js';

// Ranking by study time: 1 point = 1 minute. Only logged-in users can see it.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const period = [1, 7, 30, 0].includes(Number((req.body || {}).period)) ? Number(req.body.period) : 7;
  try {
    const { sql } = await db();
    const user = await auth(req, res, sql);
    if (!user) return;
    const days = period || 100000;
    // A day can never count for more than 24 hours, and future dates are ignored
    const rows = await sql`SELECT u.name, u.fullname, u.avatar, COALESCE(SUM(d.s), 0) AS seconds FROM st_users u
      LEFT JOIN (
        SELECT student, to_date(day, 'YYYY-MM-DD') AS date, LEAST(SUM(seconds), 86400) AS s FROM st_study GROUP BY 1, 2
      ) d ON d.student = u.name AND d.date <= (now() AT TIME ZONE 'Asia/Kolkata')::date AND d.date > (now() AT TIME ZONE 'Asia/Kolkata')::date - ${days}::int
      WHERE NOT u.blocked GROUP BY u.name ORDER BY seconds DESC, u.name`;
    let rank = 0, last = -1;
    const list = rows.map((r, i) => {
      const seconds = Math.round(Number(r.seconds)), points = Math.floor(seconds / 60);
      if (points !== last) { rank = i + 1; last = points; } // equal points share a rank
      // Other users see only the first name and photo, never the username
      return { rank, name: (r.fullname || r.name).split(' ')[0], avatar: r.avatar, seconds, points, you: r.name === user.name };
    });
    res.status(200).json({ list });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
