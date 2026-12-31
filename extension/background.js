importScripts('defaults.js', 'sync.js');

// content script যেন snooze পড়তে পারে
chrome.storage.session.setAccessLevel({ accessLevel: 'TRUSTED_AND_UNTRUSTED_CONTEXTS' });

let queue = Promise.resolve();
function sync() {
  queue = queue.then(async () => {
    const { domains } = await chrome.storage.sync.get(DEFAULTS);
    const matches = [];
    for (const d of domains) {
      const pattern = `*://*.${d}/*`;
      if (await chrome.permissions.contains({ origins: [pattern] })) matches.push(pattern);
    }
    await chrome.scripting.unregisterContentScripts();
    if (matches.length) {
      await chrome.scripting.registerContentScripts([{
        id: 'gate', matches, js: ['defaults.js', 'content.js'], runAt: 'document_start'
      }]);
    }
  }).catch(console.error);
}

chrome.runtime.onInstalled.addListener(sync);
chrome.runtime.onStartup.addListener(sync);
chrome.permissions.onAdded.addListener(sync);
chrome.permissions.onRemoved.addListener(sync);
chrome.storage.onChanged.addListener((c, area) => { if (area === 'sync' && c.domains) sync(); });
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg === 'close-tab' && sender.tab) chrome.tabs.remove(sender.tab.id);
});
chrome.action.onClicked.addListener(() => chrome.runtime.openOptionsPage());
