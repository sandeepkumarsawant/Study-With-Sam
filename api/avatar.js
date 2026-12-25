import { db, auth } from './_db.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { image = '' } = req.body || {};
  try {
    const { sql } = await db();
    const user = await auth(req, res, sql);
    if (!user) return;
    // Only a small JPEG (resized in the app) or an empty value to remove the photo
    if (typeof image !== 'string' || image.length > 40000 || (image && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(image)))
      return res.status(400).json({ error: 'That photo could not be saved' });
    const version = Date.now();
    await sql`UPDATE st_users SET avatar = ${image}, avatar_v = ${version} WHERE name = ${user.name}`;
    res.status(200).json({ avatarV: version });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
