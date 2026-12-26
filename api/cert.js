import { randomBytes } from 'crypto';
import { db, auth } from './_db.js';

const ids = text => String(text).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)[\w-]{11}/g)?.map(m => m.slice(-11)) || [];
const parts = n => n.toString(2).split('1').length - 1; // watched parts out of 20

export default async function handler(req, res) {
  try {
    const { sql } = await db();
    if (req.method === 'GET') { // anyone can check a certificate by its ID
      const id = new URL(req.url, 'http://x').searchParams.get('id') || '';
      const [c] = await sql`SELECT id, course, fullname, to_char(at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') AS date FROM st_certs WHERE id = ${id}`;
      return c ? res.status(200).json(c) : res.status(404).json({ error: 'Certificate not found' });
    }
    if (req.method !== 'POST') return res.status(405).end();
    const user = await auth(req, res, sql);
    if (!user) return;
    const course = String((req.body || {}).course || '');
    if (user.plan !== 'pro') return res.status(403).json({ error: 'Certificates are part of the Pro plan' });
    const find = () => sql`SELECT id, course, fullname, to_char(at AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') AS date FROM st_certs WHERE student = ${user.name} AND course = ${course}`;
    let [cert] = await find();
    if (!cert) {
      if (!user.fullname) return res.status(400).json({ error: 'Add your full name first' });
      const [c] = await sql`SELECT links FROM st_courses WHERE name = ${course}`;
      if (!c) return res.status(400).json({ error: 'Certificates are only for courses added by the admin' });
      const rows = await sql`SELECT id, done, seen FROM st_lectures WHERE student = ${user.name} AND subject = ${course} AND NOT deleted`;
      const have = new Set(rows.map(r => r.id));
      const missing = ids(c.links).filter(i => !have.has(i)).length;
      const short = rows.filter(r => !r.done || parts(r.seen) < 16).length + missing; // 16 of 20 parts = 80%
      if (!rows.length || short) return res.status(400).json({ error: `${short || 'Some'} lecture(s) still need to be completed and at least 80% watched` });
      const id = randomBytes(6).toString('hex').toUpperCase();
      await sql`INSERT INTO st_certs (id, student, course, fullname) VALUES (${id}, ${user.name}, ${course}, ${user.fullname}) ON CONFLICT (student, course) DO NOTHING`;
      [cert] = await find();
    }
    res.status(200).json(cert);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
