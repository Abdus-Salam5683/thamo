(() => {
  if (window.__focusGate) return;
  window.__focusGate = true;

  let usage = {}, events = [], bg = '', cfg = DEFAULTS, snoozes = {}, host = null, ui = null, timer = null;
  const paused = new Set();

  const domain = () => cfg.domains.find(d =>
    location.hostname === d || location.hostname.endsWith('.' + d));
  const key = () => 'snooze:' + domain();
  const day = t => new Date(t).toLocaleDateString('en-CA');
  const over = () => cfg.dailyLimit > 0 && (usage[day(Date.now()) + '|' + domain()] || 0) >= cfg.dailyLimit * 60;
  const blocked = () => cfg.enabled && !!domain() && (over() || !(snoozes[key()] > Date.now()));
  const send = msg => { try { chrome.runtime.sendMessage(msg)?.catch(() => {}); } catch {} };
  const log = (action, reason) => send({ type: 'event', domain: domain(), action, reason });
  function wait() {
    const n = events.filter(e => e.action === 'proceed' && e.domain === domain() && day(e.at) === day(Date.now())).length;
    return cfg.escalate ? Math.min(600, cfg.countdown * 2 ** n) : cfg.countdown;
  }

  function pauseMedia() {
    if (!cfg.pauseMedia) return;
    document.querySelectorAll('video, audio').forEach(m => {
      if (!m.paused) { m.pause(); paused.add(m); }
    });
  }

  function open() {
    host = document.createElement('div');
    host.style.cssText = 'all:initial;position:fixed;inset:0;z-index:2147483647;background:#dfe7e4;';
    const root = host.attachShadow({ mode: 'closed' });
    root.innerHTML = `
      <div class="gate" hidden>
        <div class="card" role="dialog" aria-modal="true" aria-labelledby="t">
          <button class="theme" type="button"></button>
          <h1 id="t"></h1>
          <p class="msg"></p>
          <label><span></span><input type="text" autocomplete="off"></label>
          <button class="back primary" type="button"></button>
          <button class="close" type="button"></button>
          <button class="go" type="button" disabled></button>
        </div>
      </div>`;
    const $ = s => root.querySelector(s);
    ui = { gate: $('.gate'), theme: $('.theme'), input: $('input'), go: $('.go'), left: wait() };
    ui.total = ui.left;
    log('shown');

    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = chrome.runtime.getURL('styles.css');
    link.onload = () => { ui && (ui.gate.hidden = false); };
    root.prepend(link);

    $('h1').textContent = cfg.title;
    $('.msg').textContent = cfg.message;
    $('.back').textContent = cfg.backText;
    $('.close').textContent = cfg.closeText;
    $('label span').textContent = `${cfg.reasonText} (কমপক্ষে ${cfg.minWords} শব্দ)`;
    $('label').hidden = cfg.minWords < 1;
    $('.back').hidden = history.length < 2;
    applyTheme();
    if (bg) ui.gate.style.setProperty('--img', `url("${bg}")`);

    ui.theme.onclick = () => {
      cfg.theme = cfg.theme === 'light' ? 'dark' : 'light';
      applyTheme();
      chrome.storage.sync.set({ theme: cfg.theme });
    };
    $('.back').onclick = () => { log('back'); history.back(); };
    $('.close').onclick = () => { log('close'); send('close-tab'); };
    ui.input.oninput = update;
    ui.go.onclick = async () => {
      if (ui.go.disabled) return;
      log('proceed', ui.input.value.trim());
      const k = key(), until = Date.now() + cfg.snooze * 60000;
      snoozes[k] = until;
      close(true);
      await chrome.storage.session.set({ [k]: until });
    };

    timer = setInterval(() => {
      if (!document.hidden && ui.left > 0) { ui.left--; update(); }
    }, 1000);
    update();
  }

  function applyTheme() {
    ui.gate.dataset.theme = cfg.theme;
    ui.theme.textContent = cfg.theme === 'light' ? 'ডার্ক মোড' : 'লাইট মোড';
  }

  function update() {
    const words = ui.input.value.trim().split(/\s+/).filter(Boolean).length;
    ui.gate.style.setProperty('--p', ui.total ? 1 - ui.left / ui.total : 1);
    ui.go.disabled = over() || ui.left > 0 || words < cfg.minWords;
    ui.go.textContent = over() ? 'আজকের সময়সীমা শেষ' : ui.left > 0 ? `${cfg.proceedText} (${ui.left})` : cfg.proceedText;
  }

  function close(resume) {
    if (!host) return;
    clearInterval(timer);
    host.remove();
    host = ui = null;
    if (resume) paused.forEach(m => m.play().catch(() => {}));
    paused.clear();
  }

  // প্রতি আধা সেকেন্ডে: SPA নেভিগেশন, snooze শেষ হওয়া, মুছে যাওয়া ওভারলে সামলায়
  function check() {
    if (!blocked()) return close(true);
    if (!host) open();
    if (!host.isConnected && document.documentElement) document.documentElement.append(host);
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    pauseMedia();
  }

  // সাইটের কিবোর্ড শর্টকাট যেন লেখার সময় বাধা না দেয়
  ['keydown', 'keypress', 'keyup'].forEach(t =>
    window.addEventListener(t, e => { if (host) e.stopImmediatePropagation(); }, true));
  document.addEventListener('play', () => { if (host) pauseMedia(); }, true);

  async function load() {
    cfg = await chrome.storage.sync.get(DEFAULTS);
    snoozes = await chrome.storage.session.get(null);
    ({ bg, usage, events } = await chrome.storage.local.get({ bg: '', usage: {}, events: [] }));
    close(false);
    check();
  }

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'session') {
      for (const k in changes) snoozes[k] = changes[k].newValue;
      check();
    } else if (area === 'local') {
      if (changes.usage) usage = changes.usage.newValue || {};
      if (changes.events) events = changes.events.newValue || [];
      if (changes.bg) load();
    } else if (area === 'sync') {
      if (Object.keys(changes).join() === 'theme') {
        cfg.theme = changes.theme.newValue;
        if (ui) applyTheme();
      } else load();
    }
  });

  // সামনে থাকা ট্যাবে সক্রিয় সময় গোনা
  let active = Date.now();
  ['mousemove', 'keydown', 'scroll', 'click', 'touchstart'].forEach(t =>
    window.addEventListener(t, () => { active = Date.now(); }, true));
  setInterval(() => {
    const playing = [...document.querySelectorAll('video')].some(v => !v.paused);
    if (!host && domain() && !document.hidden && (playing || (document.hasFocus() && Date.now() - active < 60000)))
      send({ type: 'time', domain: domain(), seconds: 5 });
  }, 5000);

  load().then(() => {
    setInterval(check, 500);
    window.addEventListener('popstate', check);
    window.addEventListener('yt-navigate-finish', check);
  });
})();
