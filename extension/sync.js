let chain = Promise.resolve();
const serial = fn => (chain = chain.then(fn).catch(console.error));
const read = () => chrome.storage.local.get({ usage: {}, events: [], auth: null, device: '' });

chrome.runtime.onMessage.addListener(msg => {
  if (msg?.type === 'time') serial(async () => {
    const { usage } = await read();
    const k = new Date().toLocaleDateString('en-CA') + '|' + msg.domain;
    usage[k] = (usage[k] || 0) + msg.seconds;
    await chrome.storage.local.set({ usage });
  });
  if (msg?.type === 'event') serial(async () => {
    const { events } = await read();
    events.push({ id: crypto.randomUUID(), domain: msg.domain, action: msg.action, reason: msg.reason || '', at: Date.now() });
    await chrome.storage.local.set({ events: events.slice(-3000) });
  });
});

async function push() {
  let { usage, events, auth, device } = await read();
  if (!auth) return;
  if (!device) await chrome.storage.local.set({ device: device = crypto.randomUUID() });
  const since = new Date(Date.now() - 60 * 864e5).toLocaleDateString('en-CA');
  const unsent = events.filter(e => !e.sent).slice(0, 500);
  const res = await fetch(auth.url + '/api/sync', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + auth.token },
    body: JSON.stringify({ device, events: unsent,
      usage: Object.entries(usage).filter(([k]) => k >= since).map(([k, seconds]) => {
        const [day, domain] = k.split('|'); return { day, domain, seconds };
      }) })
  });
  if (!res.ok) throw new Error('sync ' + res.status);
  const { usage: remote } = await res.json();
  unsent.forEach(e => e.sent = true);
  await chrome.storage.local.set({ events, remote });
}

chrome.alarms.create('sync', { periodInMinutes: 15 });
chrome.alarms.onAlarm.addListener(() => serial(push));
chrome.runtime.onMessage.addListener(msg => { if (msg === 'sync') serial(push); });
