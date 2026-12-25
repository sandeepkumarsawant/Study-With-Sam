// Course list, announcement and whether sign-up is open
import { db, settings } from './_db.js';

export default async function handler(req, res) {
  try {
    const { sql } = await db();
    const courses = await sql`SELECT name, links, category FROM st_courses WHERE NOT hidden ORDER BY sort, name`;
    const categories = (await sql`SELECT name FROM st_categories ORDER BY name`).map(c => c.name);
    res.status(200).json({ courses, categories, ...(await settings(sql)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
