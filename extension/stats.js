const $ = id => document.getElementById(id);
const iso = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); };
const fmt = s => s >= 3600 ? `${Math.floor(s / 3600)} ঘ ${Math.floor(s % 3600 / 60)} মি` : `${Math.floor(s / 60)} মি`;
const add = (parent, tag, text) => { const e = parent.appendChild(document.createElement(tag)); e.textContent = text; return e; };
let rows = [], events = [];

async function render() {
  const d = await chrome.storage.local.get({ usage: {}, events: [], remote: null, auth: null });
  events = d.events;
  const merged = new Map((d.remote || []).map(r => [r.day + '|' + r.domain, r.seconds]));
  for (const [k, v] of Object.entries(d.usage)) merged.set(k, Math.max(v, merged.get(k) || 0));
  rows = [...merged].map(([k, seconds]) => { const [day, domain] = k.split('|'); return { day, domain, seconds }; });
  const sum = f => rows.filter(f).reduce((a, r) => a + r.seconds, 0);
  const first = rows.map(r => r.day).sort()[0];
  for (const id of ['totals', 'days', 'months', 'sites']) $(id).replaceChildren();

  for (const [label, n] of [['আজ', 1], ['৭ দিন', 7], ['৩০ দিন', 30], ['১ বছর', 365]]) {
    const now = sum(r => r.day > iso(n));
    const prev = sum(r => r.day > iso(2 * n) && r.day <= iso(n));
    const box = add($('totals'), 'div', label);
    add(box, 'b', fmt(now));
    const pct = prev ? Math.round((now - prev) / prev * 100) : 0;
    add(box, 'small', first && first <= iso(2 * n - 1) && prev
      ? `আগের তুলনায় ${Math.abs(pct)}% ${pct <= 0 ? 'কমেছে' : 'বেড়েছে'}` : 'তুলনার মতো তথ্য এখনো নেই');
  }

  const chart = (id, list) => {
    const max = Math.max(1, ...list.map(x => x[1]));
    for (const [label, s] of list) { const bar = add($(id), 'i', ''); bar.style.height = s / max * 100 + '%'; bar.title = `${label}: ${fmt(s)}`; }
  };
  chart('days', [...Array(30)].map((_, i) => { const day = iso(29 - i); return [day, sum(r => r.day === day)]; }));
  chart('months', [...Array(12)].map((_, i) => {
    const x = new Date(); x.setDate(1); x.setMonth(x.getMonth() - 11 + i);
    const m = x.toLocaleDateString('en-CA').slice(0, 7);
    return [m, sum(r => r.day.startsWith(m))];
  }));
  for (const site of new Set(rows.map(r => r.domain)))
    add($('sites'), 'p', `${site}: ${fmt(sum(r => r.domain === site && r.day > iso(30)))}`);

  const count = a => events.filter(e => e.action === a).length;
  $('actions').textContent = `এসেছে ${count('shown')} বার · ফিরে গেছেন ${count('back') + count('close')} বার · ইগনোর ${count('proceed')} বার`;
  $('reasons').replaceChildren();
  events.filter(e => e.reason).slice(-10).reverse().forEach(e => add($('reasons'), 'li', `${e.domain}: ${e.reason}`));
  admin(d.auth);
  if (d.auth) $('status').textContent = 'লগইন আছে: ' + d.auth.email;
}

$('login').onsubmit = async e => {
  e.preventDefault();
  const { url, ...body } = Object.fromEntries(new FormData(e.target));
  try {
    const u = new URL(url);
    if (!await chrome.permissions.request({ origins: [`${u.protocol}//${u.hostname}/*`] })) throw new Error('অনুমতি দেওয়া হয়নি');
    const res = await fetch(`${u.origin}/api/${e.submitter.value}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const out = await res.json();
    if (!res.ok) throw new Error(out.error);
    await chrome.storage.local.set({ auth: { url: u.origin, token: out.token, email: body.email, role: out.role || 'user' }, remote: null });
    await chrome.storage.local.set({ events: events.map(x => ({ ...x, sent: false })) });
    chrome.runtime.sendMessage('sync');
    e.target.reset();
    $('status').textContent = 'লগইন হয়েছে';
  } catch (err) { $('status').textContent = 'হলো না: ' + err.message; }
};
$('logout').onclick = async () => { await chrome.storage.local.remove(['auth', 'remote']); $('status').textContent = 'লগআউট হয়েছে'; };
$('csv').onclick = () => {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob(['day,domain,seconds\n' + rows.map(r => `${r.day},${r.domain},${r.seconds}`).join('\n')], { type: 'text/csv' }));
  a.download = 'thamo-usage.csv'; a.click();
};
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local') render(); });
render().then(() => chrome.runtime.sendMessage('sync'));

async function admin(auth) {
  $('admin').hidden = auth?.role !== 'admin';
  if ($('admin').hidden) return $('admin-body').replaceChildren();
  try {
    const res = await fetch(auth.url + '/api/admin/summary', { headers: { Authorization: 'Bearer ' + auth.token } });
    const d = await res.json();
    if (!res.ok) throw new Error(d.error);
    const box = document.createElement('div');
    add(box, 'p', `মোট ব্যবহারকারী ${d.users} · সক্রিয়: আজ ${d.today}, ৭ দিনে ${d.week}, ৩০ দিনে ${d.month}`);
    add(box, 'p', `৩০ দিনে মোট ${fmt(d.seconds)}, সক্রিয় প্রতি জনে গড় ${fmt(d.month ? d.seconds / d.month : 0)}`);
    add(box, 'h2', 'সাইট অনুযায়ী');
    d.sites.forEach(s => add(box, 'p', `${s.domain}: ${fmt(s.seconds)} (${s.users} জন)`));
    add(box, 'h2', 'ব্যবহারকারী (শেষ ৭ দিনের মোট সময়)');
    d.list.forEach(u => add(box, 'p', `${u.email}: ${fmt(u.seconds)}, সর্বশেষ ${u.last || 'এখনো নেই'}`));
    $('admin-body').replaceChildren(box);
  } catch (err) { $('admin-body').textContent = 'অ্যাডমিন তথ্য আনা গেল না: ' + err.message; }
}
