import express from 'express';
import pg from 'pg';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const { DATABASE_URL, JWT_SECRET, INVITE_CODE } = process.env;
if (!DATABASE_URL || !JWT_SECRET || !INVITE_CODE) throw new Error('Environment variables missing');
const db = new pg.Pool({ connectionString: DATABASE_URL, max: 3 });
const app = express();
app.use(express.json({ limit: '1mb' }));

const wrap = fn => (req, res) => fn(req, res).catch(err => { console.error(err); res.status(500).json({ error: 'সার্ভারে সমস্যা' }); });
const token = id => jwt.sign({ id }, JWT_SECRET, { expiresIn: '90d' });

app.get('/', (req, res) => res.send('Thamo API চলছে'));

app.post('/api/register', wrap(async (req, res) => {
  const { email, password, invite } = req.body;
  if (invite !== INVITE_CODE) return res.status(403).json({ error: 'ইনভাইট কোড ভুল' });
  if (!email || !(password?.length >= 8)) return res.status(400).json({ error: 'ইমেইল ও ৮ অক্ষরের পাসওয়ার্ড দিন' });
  const { rows } = await db.query('insert into users(email, hash) values(lower($1), $2) on conflict do nothing returning id',
    [email, await bcrypt.hash(password, 12)]);
  if (!rows[0]) return res.status(409).json({ error: 'অ্যাকাউন্ট আগে থেকেই আছে' });
  res.json({ token: token(rows[0].id) });
}));

app.post('/api/login', wrap(async (req, res) => {
  const { rows } = await db.query('select id, hash, role from users where email = lower($1)', [req.body.email]);
  if (!rows[0] || !await bcrypt.compare(String(req.body.password), rows[0].hash))
    return res.status(401).json({ error: 'ইমেইল বা পাসওয়ার্ড ভুল' });
  res.json({ token: token(rows[0].id), role: rows[0].role });
}));

app.post('/api/sync', wrap(async (req, res) => {
  let id;
  try { ({ id } = jwt.verify((req.headers.authorization || '').slice(7), JWT_SECRET)); }
  catch { return res.status(401).json({ error: 'আবার লগইন করুন' }); }
  const { device, usage = [], events = [] } = req.body;
  await db.query(`insert into usage_daily(user_id, device_id, day, domain, seconds)
    select $1, $2, x.day, x.domain, x.seconds from json_to_recordset($3) as x(day date, domain text, seconds int)
    on conflict (user_id, device_id, day, domain) do update set seconds = greatest(usage_daily.seconds, excluded.seconds)`,
    [id, device, JSON.stringify(usage)]);
  await db.query(`insert into gate_events(id, user_id, domain, action, reason, created_at)
    select x.id, $1, x.domain, x.action, x.reason, to_timestamp(x.at / 1000.0)
    from json_to_recordset($2) as x(id uuid, domain text, action text, reason text, at bigint) on conflict do nothing`,
    [id, JSON.stringify(events)]);
  const { rows } = await db.query(`select to_char(day, 'YYYY-MM-DD') as day, domain, sum(seconds)::int as seconds
    from usage_daily where user_id = $1 and day > current_date - 800 group by day, domain`, [id]);
  res.json({ usage: rows });
}));

app.get('/api/admin/summary', wrap(async (req, res) => {
  let id;
  try { ({ id } = jwt.verify((req.headers.authorization || '').slice(7), JWT_SECRET)); }
  catch { return res.status(401).json({ error: 'আবার লগইন করুন' }); }
  // role প্রতিবার ডাটাবেস থেকে যাচাই হয়
  const me = await db.query("select 1 from users where id = $1 and role = 'admin'", [id]);
  if (!me.rowCount) return res.status(403).json({ error: 'অনুমতি নেই' });
  const totals = await db.query(`select
    (select count(*)::int from users where role = 'user') as users,
    count(distinct user_id) filter (where day = (now() at time zone 'Asia/Dhaka')::date)::int as today,
    count(distinct user_id) filter (where day > current_date - 7)::int as week,
    count(distinct user_id) filter (where day > current_date - 30)::int as month,
    coalesce(sum(seconds) filter (where day > current_date - 30), 0)::int as seconds
    from usage_daily join users u on u.id = user_id where u.role = 'user'`);
  const sites = await db.query(`select domain, sum(seconds)::int as seconds, count(distinct user_id)::int as users
    from usage_daily join users u on u.id = user_id
    where u.role = 'user' and day > current_date - 30 group by domain order by seconds desc limit 20`);
  const users = await db.query(`select u.email, to_char(max(d.day), 'YYYY-MM-DD') as last,
    coalesce(sum(d.seconds) filter (where d.day > current_date - 7), 0)::int as seconds
    from users u left join usage_daily d on d.user_id = u.id
    where u.role = 'user' group by u.id order by max(d.day) desc nulls last limit 200`);
  res.json({ ...totals.rows[0], sites: sites.rows, list: users.rows });
}));

if (!process.env.VERCEL) app.listen(3000, () => console.log('http://localhost:3000'));
export default app;
