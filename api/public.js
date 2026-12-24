// Course list, announcement and whether sign-up is open
import { db, settings } from './_db.js';

export default async function handler(req, res) {
  try {
    const { sql } = await db();
    const courses = await sql`SELECT name, links FROM st_courses ORDER BY name`;
    res.status(200).json({ courses, ...(await settings(sql)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
