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
  const [user] = await sql`SELECT name, fullname, admin, blocked, can_add, requested FROM st_users WHERE name = ${name} AND pass = crypt(${pass}, pass)`;
  if (!user) { res.status(401).json({ error: 'Wrong name or passcode' }); return null; }
  if (user.blocked) { res.status(403).json({ error: 'Account blocked' }); return null; }
  return user;
}

export async function settings(sql) {
  const rows = await sql`SELECT key, value FROM st_settings`;
  const s = Object.fromEntries(rows.map(r => [r.key, r.value]));
  return { signup: s.signup !== 'off', announcement: s.announcement || '', aiLimit: s.ai_limit === undefined ? 15 : Number(s.ai_limit) };
}

export const cleanName = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 50);
export const goodPass = p => typeof p === 'string' && p.length >= 8 && Buffer.byteLength(p) <= 72;
