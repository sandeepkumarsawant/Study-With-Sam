import { readFileSync } from 'fs';
import { db, auth, cleanName, quota } from './_db.js';

const ids = text => String(text).match(/(?:v=|youtu\.be\/|embed\/|shorts\/|live\/)[\w-]{11}/g)?.map(m => m.slice(-11)) || [];

// Students without permission may only save lectures that belong to a course
async function allowed(sql, student, lectures) {
  if (!lectures.length) return [];
  const own = await sql`SELECT id FROM st_lectures WHERE student = ${student}`;
  const courses = await sql`SELECT name, links FROM st_courses`;
  let file = [];
  try { file = JSON.parse(readFileSync(new URL('../courses.json', import.meta.url), 'utf8')); } catch {}
  const known = new Set(own.map(r => r.id)), playlists = new Set();
  for (const c of courses) { ids(c.links).forEach(i => known.add(i)); if (c.links.includes('list=')) playlists.add(c.name); }
  for (const c of file) { (c.videos || []).forEach(v => ids(v.url).forEach(i => known.add(i))); if (c.playlist) playlists.add(c.name); }
  return lectures.filter(l => known.has(l.id) || playlists.has(l.subject));
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { device, lectures = [], study = [], fullname, requestAccess, avatarV } = req.body || {};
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
    if (requestAccess === true && !user.can_add) {
      await sql`UPDATE st_users SET requested = true WHERE name = ${student}`;
      user.requested = true;
    }
    const canAdd = user.admin || user.can_add || !!user.plan; // Plus and Pro need no approval
    const keep = canAdd ? lectures : await allowed(sql, student, lectures);
    // The photo is sent only when this device does not have the latest one
    const [pic] = await sql`SELECT avatar_v FROM st_users WHERE name = ${student}`;
    const photo = { avatarV: Number(pic.avatar_v) };
    if (photo.avatarV !== Number(avatarV || 0)) photo.avatar = (await sql`SELECT avatar FROM st_users WHERE name = ${student}`)[0].avatar;
    const writes = [
      ...keep.map(l => sql`
        INSERT INTO st_lectures (student, id, subject, title, pos, done, deleted, updated, seen)
        VALUES (${student}, ${l.id}, ${l.subject || ''}, ${l.title || ''}, ${l.pos || 0}, ${!!l.done}, ${!!l.deleted}, ${l.u || 0}, ${(l.seen | 0) & 1048575})
        ON CONFLICT (student, id) DO UPDATE SET subject = excluded.subject, title = excluded.title, pos = excluded.pos,
          done = excluded.done, deleted = excluded.deleted, updated = excluded.updated
        WHERE excluded.updated > st_lectures.updated`),
      // Watched parts are only ever added, whichever device sends them
      ...keep.filter(l => l.seen).map(l => sql`UPDATE st_lectures SET seen = seen | ${(l.seen | 0) & 1048575} WHERE student = ${student} AND id = ${l.id}`),
      ...study.map(s => sql`
        INSERT INTO st_study (student, device, day, lecture_id, seconds) VALUES (${student}, ${device}, ${s.day}, ${s.id}, ${s.seconds})
        ON CONFLICT (student, device, day, lecture_id) DO UPDATE SET seconds = GREATEST(st_study.seconds, excluded.seconds)`)
    ];
    if (writes.length) await sql.transaction(writes);
    const [rows, days, watched] = await Promise.all([
      sql`SELECT id, subject, title, pos, done, deleted, seen, updated AS u FROM st_lectures WHERE student = ${student}`,
      sql`SELECT day AS k, SUM(seconds) AS s FROM st_study WHERE student = ${student} GROUP BY day`,
      sql`SELECT lecture_id AS k, SUM(seconds) AS s FROM st_study WHERE student = ${student} GROUP BY lecture_id`
    ]);
    const toMap = r => Object.fromEntries(r.map(x => [x.k, Number(x.s)]));
    res.status(200).json({ me: { fullname: user.fullname, admin: user.admin, canAdd, secured: user.secured, order: (await sql`SELECT plan, status FROM st_orders WHERE student = ${student} ORDER BY at DESC LIMIT 1`)[0] || null, plan: user.plan, until: user.until, ai: await quota(sql, user), requested: user.requested, ...photo }, lectures: rows.map(l => ({ ...l, u: Number(l.u) })), days: toMap(days), watched: toMap(watched) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
