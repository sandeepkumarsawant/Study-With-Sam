import { randomBytes } from 'crypto';
import { db, auth, settings, goodPass, cleanName, activate, decideOrder } from './_db.js';
import { token, ready, secret, tg } from './_tg.js';

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).end();
  const { action = 'list', name = '', newPass = '', value = '', links = '', category = '' } = req.body || {};
  const target = String(name);
  try {
    const { sql } = await db();
    const me = await auth(req, res, sql);
    if (!me) return;
    if (!me.admin) return res.status(403).json({ error: 'Admins only' });
    const fail = error => res.status(400).json({ error });
    const set = (key, v) => sql`INSERT INTO st_settings (key, value) VALUES (${key}, ${v}) ON CONFLICT (key) DO UPDATE SET value = excluded.value`;
    let detail, temp, logAs = target;
    // Blocking yourself or dropping your own admin role is refused, so one admin always remains
    if (['delete', 'block', 'removeAdmin'].includes(action) && target === me.name) return fail('You cannot do that to yourself');

    if (action === 'reset') {
      if (!goodPass(newPass)) return fail('Password: 8 to 72 characters');
      await sql`UPDATE st_users SET pass = crypt(${newPass}, gen_salt('bf')) WHERE name = ${target}`;
    } else if (action === 'block' || action === 'unblock') {
      await sql`UPDATE st_users SET blocked = ${action === 'block'} WHERE name = ${target}`;
    } else if (action === 'makeAdmin' || action === 'removeAdmin') {
      await sql`UPDATE st_users SET admin = ${action === 'makeAdmin'} WHERE name = ${target}`;
    } else if (action === 'approve' || action === 'revoke') {
      await sql`UPDATE st_users SET can_add = ${action === 'approve'}, requested = false WHERE name = ${target}`;
    } else if (action === 'reject') {
      await sql`UPDATE st_users SET requested = false WHERE name = ${target}`;
    } else if (action === 'setPlan') {
      if (!['plus', 'pro', ''].includes(value)) return fail('Unknown plan');
      // Renewing the same plan adds 30 days after the current end date
      if (value) await activate(sql, target, value);
      else await sql`UPDATE st_users SET plan = '', plan_until = NULL WHERE name = ${target}`;
      logAs = target + ': ' + (value || 'free');
    } else if (action === 'userLimit') {
      const n = Number(value);
      if (value === '') await sql`UPDATE st_users SET ai_custom = NULL WHERE name = ${target}`;
      else if (!Number.isInteger(n) || n < 0 || n > 200) return fail('AI limit: 0 to 200');
      else await sql`UPDATE st_users SET ai_custom = ${n} WHERE name = ${target}`;
      logAs = target + ': ' + (value === '' ? 'default' : n);
    } else if (action === 'grace') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 1000) return fail('Grace: 0 to 1000');
      await sql`UPDATE st_users SET grace = ${n} WHERE name = ${target}`;
      logAs = target + ': ' + n;
    } else if (action === 'payInfo') {
      logAs = String(value).trim().slice(0, 200);
      await set('pay_info', logAs);
    } else if (action === 'rename') {
      const full = cleanName(value);
      if (full.length < 2) return fail('Write the full name');
      await sql`UPDATE st_users SET fullname = ${full} WHERE name = ${target}`;
      logAs = target + ': ' + full;
    } else if (action === 'approveReset') {
      const pass = randomBytes(5).toString('hex');
      const [u] = await sql`UPDATE st_users SET pass = crypt(${pass}, gen_salt('bf')), reset_req = false, fails = 0, locked_until = NULL WHERE name = ${target} AND reset_req RETURNING name`;
      if (!u) return fail('No request from this user');
      temp = { name: target, pass }; // shown once to the admin, never logged
    } else if (action === 'rejectReset') {
      await sql`UPDATE st_users SET reset_req = false WHERE name = ${target}`;
    } else if (action === 'approvePayment' || action === 'rejectPayment') {
      if (!(await decideOrder(sql, Number(target), action === 'approvePayment', me.name))) return fail('Already handled');
    } else if (action === 'telegramSetup') {
      if (!token()) return fail('Add TELEGRAM_BOT_TOKEN in Vercel and redeploy first');
      await tg('setWebhook', { url: `https://${req.headers.host}/api/telegram`, secret_token: secret(), allowed_updates: ['message', 'callback_query'] });
      logAs = ready() ? 'connected' : 'connected, chat ID missing';
    } else if (action === 'delete') {
      await sql.transaction([
        sql`DELETE FROM st_study WHERE student = ${target}`,
        sql`DELETE FROM st_lectures WHERE student = ${target}`,
        sql`DELETE FROM st_chat WHERE student = ${target}`,
        sql`DELETE FROM st_orders WHERE student = ${target}`,
        sql`DELETE FROM st_contact WHERE student = ${target}`,
        sql`DELETE FROM st_certs WHERE student = ${target}`,
        sql`DELETE FROM st_items WHERE student = ${target}`,
        sql`DELETE FROM st_users WHERE name = ${target}`
      ]);
    } else if (action === 'detail') {
      const days = await sql`SELECT day, SUM(seconds) AS seconds FROM st_study WHERE student = ${target} GROUP BY day ORDER BY to_date(day, 'YYYY-MM-DD') DESC LIMIT 14`;
      const courses = await sql`SELECT COALESCE(NULLIF(subject, ''), 'General') AS course, COUNT(*) FILTER (WHERE done) AS done, COUNT(*) AS total FROM st_lectures WHERE student = ${target} AND NOT deleted GROUP BY 1 ORDER BY 1`;
      detail = { name: target, days, courses };
    } else if (action === 'signup') {
      logAs = value === 'off' ? 'off' : 'on';
      await set('signup', logAs);
    } else if (action === 'announce') {
      logAs = String(value).trim().slice(0, 300);
      await set('announcement', logAs);
    } else if (action === 'aiLimit') {
      const n = Number(value);
      if (!Number.isInteger(n) || n < 0 || n > 200) return fail('AI limit: 0 to 200');
      logAs = String(n);
      await set('ai_limit', logAs);
    } else if (action === 'neetTable') {
      const t = String(value).trim().slice(0, 5000);
      if (t && !t.split('\n').every(l => /^\s*\d{1,3}\s*,\s*\d{1,8}\s*$/.test(l))) return fail('Each line: marks,rank');
      await set('neet_table', t);
      logAs = t ? 'updated' : 'removed';
    } else if (action === 'addCategory') {
      const c = target.trim().slice(0, 40);
      if (!c || c === 'All' || c === 'Other') return fail('Choose another category name');
      await sql`INSERT INTO st_categories (name) VALUES (${c}) ON CONFLICT (name) DO NOTHING`;
    } else if (action === 'renameCategory') {
      const c = String(value).trim().slice(0, 40);
      if (!c || c === 'All' || c === 'Other') return fail('Choose another category name');
      await sql.transaction([
        sql`INSERT INTO st_categories (name) VALUES (${c}) ON CONFLICT (name) DO NOTHING`,
        sql`UPDATE st_courses SET category = ${c} WHERE category = ${target}`,
        sql`DELETE FROM st_categories WHERE name = ${target} AND name <> ${c}`
      ]);
      logAs = target + ' to ' + c;
    } else if (action === 'deleteCategory') {
      // Courses are kept and move to Other
      await sql.transaction([
        sql`UPDATE st_courses SET category = '' WHERE category = ${target}`,
        sql`DELETE FROM st_categories WHERE name = ${target}`
      ]);
    } else if (action === 'saveCourse') {
      const title = target.trim().slice(0, 60), text = String(links).trim();
      if (!title || !text.includes('youtu') || text.length > 20000) return fail('Add a course name and YouTube links');
      const [{ n }] = await sql`SELECT COALESCE(MAX(sort), 0)::int + 1 AS n FROM st_courses`;
      await sql`INSERT INTO st_courses (name, links, category, sort) VALUES (${title}, ${text}, ${String(category)}, ${n})
        ON CONFLICT (name) DO UPDATE SET links = excluded.links, category = excluded.category`;
      logAs = title;
    } else if (action === 'deleteCourse') {
      await sql`DELETE FROM st_courses WHERE name = ${target}`;
    } else if (action === 'hideCourse' || action === 'showCourse') {
      await sql`UPDATE st_courses SET hidden = ${action === 'hideCourse'} WHERE name = ${target}`;
    } else if (action === 'moveCourse') {
      const all = await sql`SELECT name, category FROM st_courses ORDER BY sort, name`;
      const step = Number(value) < 0 ? -1 : 1, i = all.findIndex(c => c.name === target);
      let j = i + step;
      while (i >= 0 && all[j] && all[j].category !== all[i].category) j += step;
      if (i >= 0 && all[j]) {
        [all[i], all[j]] = [all[j], all[i]];
        await sql.transaction(all.map((c, k) => sql`UPDATE st_courses SET sort = ${k} WHERE name = ${c.name}`));
      }
    } else if (action !== 'list') return fail('Unknown action');

    // Activity log: passcodes are never written to it
    if (!['list', 'detail', 'approvePayment', 'rejectPayment'].includes(action)) await sql`INSERT INTO st_log (admin, action, target) VALUES (${me.name}, ${action}, ${logAs})`;

    const users = await sql`SELECT u.name, u.fullname, u.reset_req, u.avatar, u.admin, u.blocked, u.can_add, u.requested,
      u.ai_custom, u.grace,
      CASE WHEN u.admin THEN 'pro' WHEN u.plan_until > now() THEN u.plan ELSE '' END AS plan,
      CASE WHEN NOT u.admin AND u.plan_until > now() THEN to_char(u.plan_until AT TIME ZONE 'Asia/Kolkata', 'DD Mon') ELSE '' END AS until,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name), 0) AS seconds,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name AND to_date(day, 'YYYY-MM-DD') >= (now() AT TIME ZONE 'Asia/Kolkata')::date), 0) AS t1,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name AND to_date(day, 'YYYY-MM-DD') > (now() AT TIME ZONE 'Asia/Kolkata')::date - 7), 0) AS t7,
      COALESCE((SELECT SUM(seconds) FROM st_study s WHERE s.student = u.name AND to_date(day, 'YYYY-MM-DD') > (now() AT TIME ZONE 'Asia/Kolkata')::date - 30), 0) AS t30,
      (SELECT MAX(to_date(day, 'YYYY-MM-DD'))::text FROM st_study s WHERE s.student = u.name) AS last,
      (SELECT COUNT(*) FROM st_lectures l WHERE l.student = u.name AND l.done AND NOT l.deleted) AS done
      FROM st_users u ORDER BY u.name`;
    const courses = await sql`SELECT name, links, category, hidden FROM st_courses ORDER BY sort, name`;
    const categories = (await sql`SELECT name FROM st_categories ORDER BY name`).map(c => c.name);
    // Courses that users added themselves. If several share a name, take the fullest copy
    const rows = await sql`SELECT COALESCE(NULLIF(subject, ''), 'General') AS name, student, json_agg(json_build_object('id', id, 'title', title)) AS items
      FROM st_lectures WHERE NOT deleted AND length(subject) <= 60 AND COALESCE(NULLIF(subject, ''), 'General') NOT IN (SELECT name FROM st_courses) GROUP BY 1, 2`;
    const best = new Map();
    for (const r of rows) if (!best.has(r.name) || r.items.length > best.get(r.name).length) best.set(r.name, r.items);
    const loose = [...best].sort(([a], [b]) => a.localeCompare(b)).map(([name, items]) => ({ name, count: items.length,
      links: items.sort((a, b) => a.title.localeCompare(b.title, 'en', { numeric: true })).map(l => 'https://youtu.be/' + l.id).join('\n') }));
    const orders = await sql`SELECT id, student, plan, utr, to_char(at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI') AS at FROM st_orders WHERE status = 'pending' ORDER BY id`;
    const log = await sql`SELECT to_char(at AT TIME ZONE 'Asia/Kolkata', 'DD Mon HH24:MI') AS at, admin, action, target FROM st_log ORDER BY id DESC LIMIT 50`;
    res.status(200).json({ users, orders, temp, telegram: ready(), loose, courses, categories, log, detail, ...(await settings(sql)) });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Database error' });
  }
}
