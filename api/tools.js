// Planner, notes and other study items; also lecture lengths and the NEET rank table
import { db, auth } from './_db.js';

const KINDS = ['task', 'habit', 'goal', 'exam', 'topic', 'note', 'mark', 'ainote', 'att'];
const seconds = v => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(v || ''); return m ? (+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0) : 0; };

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { action = 'sync', changes = [], ids = [] } = req.body || {};
  try {
    const { sql } = await db();
    const user = await auth(req, res, sql);
    if (!user) return;
    if (action === 'durations') {
      const key = process.env.YOUTUBE_API_KEY, list = (Array.isArray(ids) ? ids : []).filter(i => /^[\w-]{11}$/.test(i)).slice(0, 50), out = {};
      if (key && list.length) {
        const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=contentDetails&id=${list.join(',')}&key=${encodeURIComponent(key)}`);
        if (r.ok) for (const v of (await r.json()).items || []) out[v.id] = seconds(v.contentDetails?.duration);
      }
      return res.status(200).json({ durations: out, on: !!key });
    }
    if (action === 'rankTable') {
      const [row] = await sql`SELECT value FROM st_settings WHERE key = 'neet_table'`;
      return res.status(200).json({ table: row?.value || '' });
    }
    if (action !== 'sync' || !Array.isArray(changes)) return res.status(400).json({ error: 'Unknown action' });
    const [{ n }] = await sql`SELECT COUNT(*)::int AS n FROM st_items WHERE student = ${user.name}`;
    let count = n;
    const skipped = [];
    for (const c of changes.slice(0, 100)) {
      const id = String(c?.id || ''), body = JSON.stringify(c?.body || {}), updated = Number(c?.u);
      if (!/^[\w-]{1,40}$/.test(id) || !KINDS.includes(c.kind) || body.length > 12000 || !Number.isSafeInteger(updated)) { skipped.push(id); continue; }
      if (count >= 3000) {
        const [had] = await sql`SELECT id FROM st_items WHERE student = ${user.name} AND id = ${id}`;
        if (!had) { skipped.push(id); continue; }
      }
      // The newest change wins when two devices edit the same item
      await sql`INSERT INTO st_items (student, id, kind, body, updated, deleted) VALUES (${user.name}, ${id}, ${c.kind}, ${c.del ? '{}' : body}, ${updated}, ${!!c.del})
        ON CONFLICT (student, id) DO UPDATE SET kind = excluded.kind, body = excluded.body, updated = excluded.updated, deleted = excluded.deleted WHERE st_items.updated < excluded.updated`;
      count++;
    }
    const rows = await sql`SELECT id, kind, body, updated, deleted FROM st_items WHERE student = ${user.name}`;
    res.status(200).json({ skipped, items: rows.map(r => ({ id: r.id, kind: r.kind, body: JSON.parse(r.body), u: Number(r.updated), del: r.deleted })) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
}
