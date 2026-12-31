import pg from 'pg';
import bcrypt from 'bcryptjs';

const { DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD } = process.env;
if (!DATABASE_URL || !ADMIN_EMAIL || !(ADMIN_PASSWORD?.length >= 8)) {
  console.error('.env-এ DATABASE_URL, ADMIN_EMAIL ও ADMIN_PASSWORD (৮+ অক্ষর) দিন');
  process.exit(1);
}
const db = new pg.Client({ connectionString: DATABASE_URL });
await db.connect();
await db.query(`insert into users(email, hash, role) values(lower($1), $2, 'admin')
  on conflict (email) do update set hash = excluded.hash, role = 'admin'`,
  [ADMIN_EMAIL, await bcrypt.hash(ADMIN_PASSWORD, 12)]);
await db.end();
console.log('সুপার অ্যাডমিন তৈরি হয়েছে: ' + ADMIN_EMAIL);
