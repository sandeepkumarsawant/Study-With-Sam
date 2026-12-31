// Shared by all API files. Creates or upgrades the tables itself, so no SQL has to be run by hand.
import { neon } from '@neondatabase/serverless';

let ready;
async function setup(sql) {
  await sql`CREATE EXTENSION IF NOT EXISTS pgcrypto`;
  await sql`CREATE TABLE IF NOT EXISTS st_users (name text PRIMARY KEY CHECK (name = lower(trim(name))), pass text NOT NULL)`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS admin boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS blocked boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS fullname text NOT NULL DEFAULT ''`;
  await sql`CREATE TABLE IF NOT EXISTS st_lectures (student text NOT NULL, id text NOT NULL, subject text NOT NULL DEFAULT '', title text NOT NULL DEFAULT '', pos real NOT NULL DEFAULT 0, done boolean NOT NULL DEFAULT false, deleted boolean NOT NULL DEFAULT false, updated bigint NOT NULL DEFAULT 0, PRIMARY KEY (student, id))`;
  await sql`CREATE TABLE IF NOT EXISTS st_study (student text NOT NULL, device text NOT NULL, day text NOT NULL, lecture_id text NOT NULL, seconds real NOT NULL, PRIMARY KEY (student, device, day, lecture_id))`;
  await sql`CREATE TABLE IF NOT EXISTS st_chat (student text NOT NULL, day date NOT NULL, n int NOT NULL, PRIMARY KEY (student, day))`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS can_add boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS requested boolean NOT NULL DEFAULT false`;
  await sql`CREATE TABLE IF NOT EXISTS st_courses (name text PRIMARY KEY, links text NOT NULL)`;
  await sql`ALTER TABLE st_courses ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE st_courses ADD COLUMN IF NOT EXISTS hidden boolean NOT NULL DEFAULT false`;
  await sql`ALTER TABLE st_courses ADD COLUMN IF NOT EXISTS sort int NOT NULL DEFAULT 0`;
  await sql`CREATE TABLE IF NOT EXISTS st_categories (name text PRIMARY KEY)`;
  await sql`CREATE TABLE IF NOT EXISTS st_log (id serial PRIMARY KEY, at timestamptz NOT NULL DEFAULT now(), admin text NOT NULL, action text NOT NULL, target text NOT NULL)`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS avatar text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS avatar_v bigint NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS plan text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS plan_until timestamptz`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS ai_custom int`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS grace int NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE st_lectures ADD COLUMN IF NOT EXISTS seen int NOT NULL DEFAULT 0`;
  await sql`CREATE TABLE IF NOT EXISTS st_certs (id text PRIMARY KEY, student text NOT NULL, course text NOT NULL, fullname text NOT NULL, at timestamptz NOT NULL DEFAULT now(), UNIQUE (student, course))`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS q1 int`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS q2 int`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS a1 text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS a2 text NOT NULL DEFAULT ''`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS fails int NOT NULL DEFAULT 0`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS locked_until timestamptz`;
  await sql`ALTER TABLE st_users ADD COLUMN IF NOT EXISTS reset_req boolean NOT NULL DEFAULT false`;
  await sql`CREATE TABLE IF NOT EXISTS st_orders (id serial PRIMARY KEY, student text NOT NULL, plan text NOT NULL, utr text NOT NULL UNIQUE, status text NOT NULL DEFAULT 'pending', at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE TABLE IF NOT EXISTS st_contact (student text NOT NULL, day date NOT NULL, n int NOT NULL, PRIMARY KEY (student, day))`;
  await sql`CREATE TABLE IF NOT EXISTS st_items (student text NOT NULL, id text NOT NULL, kind text NOT NULL, body text NOT NULL, updated bigint NOT NULL DEFAULT 0, deleted boolean NOT NULL DEFAULT false, PRIMARY KEY (student, id))`;
  await sql`CREATE TABLE IF NOT EXISTS st_settings (key text PRIMARY KEY, value text NOT NULL)`;
}

export async function db() {
  const sql = neon(process.env.DATABASE_URL);
  ready ??= setup(sql).catch(e => { ready = null; throw e; });
  await ready;
  return { sql };
}

export async function auth(req, res, sql) {
  let name = '', pass = '';
  try {
    name = decodeURIComponent(req.headers['x-student'] || '').trim().toLowerCase();
    pass = decodeURIComponent(req.headers['x-passcode'] || '');
  } catch {}
  const [user] = await sql`SELECT name, fullname, admin, blocked, can_add, requested, ai_custom, grace, a1 <> '' AS secured,
    CASE WHEN admin THEN 'pro' WHEN plan_until > now() THEN plan ELSE '' END AS plan,
    CASE WHEN NOT admin AND plan_until > now() THEN to_char(plan_until AT TIME ZONE 'Asia/Kolkata', 'DD Mon YYYY') ELSE '' END AS until
    FROM st_users WHERE name = ${name} AND pass = crypt(${pass}, pass)`;
  if (!user) { res.status(401).json({ error: 'Wrong name or password' }); return null; }
  if (user.blocked) { res.status(403).json({ error: 'Account blocked' }); return null; }
  return user;
}

export async function settings(sql) {
  const rows = await sql`SELECT key, value FROM st_settings`;
  const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
  return { signup: s.signup !== 'off', announcement: s.announcement || '', aiLimit: s.ai_limit === undefined ? 5 : Number(s.ai_limit), payInfo: s.pay_info || '' };
}

export const PLAN_LIMIT = { plus: 20, pro: 50 };

// Today's AI allowance: plan (or the admin's custom number) + study reward. Grace is a separate balance.
export async function quota(sql, user) {
  const free = (await settings(sql)).aiLimit;
  const base = user.ai_custom ?? PLAN_LIMIT[user.plan] ?? free;
  if (!free || !base) return { off: true, base: 0, reward: 0, grace: 0, left: 0 };
  const [{ s }] = await sql`SELECT COALESCE(SUM(seconds), 0) AS s FROM st_study
    WHERE student = ${user.name} AND to_date(day, 'YYYY-MM-DD') = (now() AT TIME ZONE 'Asia/Kolkata')::date`;
  const reward = Math.min(10, Math.floor(Number(s) / 3600) * 2); // 2 per full hour, at most 10
  const [row] = await sql`SELECT n FROM st_chat WHERE student = ${user.name} AND day = (now() AT TIME ZONE 'Asia/Kolkata')::date`;
  const grace = Number(user.grace) || 0;
  return { off: false, base, reward, grace, left: Math.max(0, base + reward - (row?.n || 0)) + grace };
}

// Security answers ignore capital letters and extra spaces
export const answer = v => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim().slice(0, 60);
export const goodQuestions = b => [b.q1, b.q2].every(q => Number.isInteger(Number(q)) && q !== '' && Number(q) >= 0 && Number(q) < 6)
  && Number(b.q1) !== Number(b.q2) && answer(b.a1).length >= 2 && answer(b.a2).length >= 2;

// 30 days of a plan. Renewing the same plan adds to the current end date
export const activate = (sql, name, plan) => sql`UPDATE st_users SET plan_until = (CASE WHEN plan = ${plan} AND plan_until > now() THEN plan_until ELSE now() END) + interval '30 days', plan = ${plan} WHERE name = ${name}`;

// Approve or reject a payment once, from the admin panel or from Telegram
export async function decideOrder(sql, id, ok, by) {
  const [order] = await sql`UPDATE st_orders SET status = ${ok ? 'approved' : 'rejected'} WHERE id = ${id} AND status = 'pending' RETURNING student, plan, utr`;
  if (!order) return null;
  if (ok) await activate(sql, order.student, order.plan);
  await sql`INSERT INTO st_log (admin, action, target) VALUES (${by}, ${ok ? 'approvePayment' : 'rejectPayment'}, ${order.student + ': ' + order.plan + ' ' + order.utr})`;
  return order;
}

export const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 50);
export const goodPass = p => typeof p === 'string' && p.length >= 8 && Buffer.byteLength(p) <= 72;
