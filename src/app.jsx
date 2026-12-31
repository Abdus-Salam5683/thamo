import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Button, Card, Input, Switch } from '@heroui/react';
import { Globe, Clock, Pencil, ShieldCheck, FloppyDisk, Plus, Xmark, Moon, Sun, Picture } from '@gravity-ui/icons';

function clean(line) {
  try {
    const h = new URL(line.includes('://') ? line : 'https://' + line).hostname.replace(/^www\./, '');
    return /^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(h) ? h : null;
  } catch { return null; }
}

function Section({ icon: Icon, title, delay, children }) {
  return (
    <Card className="rise p-6 gap-4 shadow-2xl rounded-3xl bg-white/85 dark:bg-slate-900/80 backdrop-blur-xl border border-white/40 transition-transform hover:-translate-y-1" style={{ animationDelay: delay + 'ms' }}>
      <h2 className="flex items-center gap-3 text-lg font-semibold">
        <span className="rounded-xl bg-linear-to-br from-violet-600 to-fuchsia-500 p-2 text-white"><Icon width={18} height={18} /></span>
        {title}
      </h2>
      {children}
    </Card>
  );
}

function Toggle({ label, value, set }) {
  return (
    <Switch isSelected={value} onChange={set}>
      <Switch.Content className="flex items-center gap-3">
        <Switch.Control><Switch.Thumb /></Switch.Control>{label}
      </Switch.Content>
    </Switch>
  );
}

const field = (label, props) => (
  <label className="flex flex-col gap-1 text-sm font-medium">{label}<Input fullWidth variant="secondary" {...props} /></label>
);

function App() {
  const [cfg, setCfg] = useState(null);
  const [bg, setBg] = useState('');
  useEffect(() => { chrome.storage.local.get({ bg: '' }).then(r => setBg(r.bg)); }, []);
  const [domain, setDomain] = useState('');
  const [status, setStatus] = useState('');
  useEffect(() => { chrome.storage.sync.get(DEFAULTS).then(setCfg); }, []);
  useEffect(() => {
    if (!cfg) return;
    const el = document.documentElement;
    el.classList.toggle('dark', cfg.theme === 'dark');
    el.dataset.theme = cfg.theme;
  }, [cfg?.theme]);
  if (!cfg) return null;

  const set = (k, v) => { setCfg(c => ({ ...c, [k]: v })); setStatus(''); };
  const text = (k, label) => field(label, { value: cfg[k], onChange: e => set(k, e.target.value) });
  const num = (k, label, min, max) => field(label, { type: 'number', min, max, required: true, value: cfg[k],
    onChange: e => set(k, e.target.value) });

  function addDomain() {
    const d = clean(domain.trim());
    if (!d) return setStatus('সঠিক ডোমেইন লেখো, যেমন instagram.com');
    set('domains', [...new Set([...cfg.domains, d])]);
    setDomain('');
  }

  async function pick(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const img = await createImageBitmap(file);
      const k = Math.min(1, 1920 / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', 0.82);
      await chrome.storage.local.set({ bg: data });
      setBg(data); setStatus('নতুন ব্যাকগ্রাউন্ড বসানো হয়েছে।');
    } catch { setStatus('ছবিটি নেওয়া গেল না। JPG বা PNG দিয়ে চেষ্টা করো।'); }
  }

  async function save(e) {
    e.preventDefault();
    const data = { ...cfg, dailyLimit: +cfg.dailyLimit, countdown: +cfg.countdown, snooze: +cfg.snooze, minWords: +cfg.minWords };
    if (domain.trim()) {
      const d = clean(domain.trim());
      if (!d) return setStatus('সঠিক ডোমেইন লেখো, যেমন instagram.com');
      data.domains = [...new Set([...data.domains, d])];
      setCfg(data); setDomain('');
    }
    const saved = chrome.storage.sync.set(data);
    const granted = !data.domains.length ||
      await chrome.permissions.request({ origins: data.domains.map(d => `*://*.${d}/*`) });
    await saved;
    setStatus(granted ? 'সেভ হয়েছে। খোলা ট্যাবগুলো রিফ্রেশ করো।' : 'সেভ হয়েছে, কিন্তু নতুন ডোমেইনে অনুমতি দেওয়া হয়নি।');
  }

  const dark = cfg.theme === 'dark';
  return (
    <form onSubmit={save} className="min-h-screen bg-cover bg-center bg-fixed text-foreground pb-28" style={{ backgroundImage: `url("${bg || 'bg.svg'}")` }}>
      <div className="mx-auto max-w-4xl p-6 flex flex-col gap-6">
        <header className="rise drift rounded-3xl bg-linear-to-r from-violet-700 via-fuchsia-600 to-cyan-600 p-8 text-white flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-4xl font-bold">থামো</h1>
            <p className="opacity-90">ঢোকার আগে একবার ভাবো</p>
          </div>
          <div className="flex items-center gap-3">
            <a href="stats.html" className="rounded-full bg-white px-4 py-2 font-semibold text-violet-700">ড্যাশবোর্ড</a>
            <Button variant="secondary" isIconOnly aria-label="থিম বদলাও" onPress={() => set('theme', dark ? 'light' : 'dark')}>
              {dark ? <Sun /> : <Moon />}
            </Button>
            <div className="rounded-full bg-black/25 px-4 py-2"><Toggle label={cfg.enabled ? 'চালু' : 'বন্ধ'} value={cfg.enabled} set={v => set('enabled', v)} /></div>
          </div>
        </header>

        <Section icon={Globe} title="যেসব সাইটে থামাবে" delay={100}>
          <div className="flex flex-wrap gap-2">
            {cfg.domains.map(d => (
              <span key={d} className="rise flex items-center gap-2 rounded-full bg-violet-600/15 py-1 pl-4 pr-1">
                {d}
                <Button size="sm" variant="ghost" isIconOnly aria-label={d + ' মুছে ফেলো'} onPress={() => set('domains', cfg.domains.filter(x => x !== d))}><Xmark /></Button>
              </span>
            ))}
          </div>
          <div className="flex gap-2">
            <Input fullWidth variant="secondary" aria-label="নতুন ডোমেইন" placeholder="instagram.com" value={domain}
              onChange={e => setDomain(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addDomain(); } }} />
            <Button onPress={addDomain}><Plus />যোগ করো</Button>
          </div>
        </Section>

        <div className="grid gap-6 md:grid-cols-2">
          <Section icon={Clock} title="সময়" delay={200}>
            {num('countdown', 'কাউন্টডাউন (সেকেন্ড)', 0, 600)}
            {num('snooze', 'বিরতি বা snooze (মিনিট)', 1, 1440)}
          </Section>
          <Section icon={ShieldCheck} title="নিয়ম" delay={300}>
            {num('dailyLimit', 'প্রতি সাইটে দৈনিক সীমা, মিনিট (0 = নেই)', 0, 1440)}
            <Toggle label="প্রতিবার ইগনোরে অপেক্ষা দ্বিগুণ" value={cfg.escalate} set={v => set('escalate', v)} />
            {num('minWords', 'কারণে কমপক্ষে কত শব্দ (0 = লাগবে না)', 0, 50)}
            <Toggle label="ভিডিও/অডিও পজ করো" value={cfg.pauseMedia} set={v => set('pauseMedia', v)} />
          </Section>
        </div>

        <Section icon={Pencil} title="সতর্কবার্তার লেখা" delay={400}>
          <div className="grid gap-4 md:grid-cols-2">
            {text('title', 'শিরোনাম')}
            {text('message', 'বার্তা')}
            {text('backText', '“ফিরে যাও” বাটন')}
            {text('closeText', '“বন্ধ করো” বাটন')}
            {text('proceedText', '“এগিয়ে যাও” বাটন')}
            {text('reasonText', 'কারণ লেখার ঘর')}
          </div>
        </Section>
        <Section icon={Picture} title="নিজের ব্যাকগ্রাউন্ড ছবি" delay={500}>
          <input type="file" accept="image/*" aria-label="ছবি বেছে নাও" onChange={pick} />
          {bg && <Button variant="secondary" onPress={() => { chrome.storage.local.remove('bg'); setBg(''); }}>আগের ছবিতে ফিরে যাও</Button>}
        </Section>
      </div>
      <div className="fixed inset-x-0 bottom-0 flex flex-wrap items-center justify-center gap-4 p-4 backdrop-blur-lg bg-white/60 dark:bg-slate-950/60">
        <p role="status">{status}</p>
        <Button type="submit" size="lg" className="bg-linear-to-r from-violet-600 to-fuchsia-600 text-white"><FloppyDisk />সেভ করো</Button>
      </div>
    </form>
  );
}
createRoot(document.getElementById('root')).render(<App />);
