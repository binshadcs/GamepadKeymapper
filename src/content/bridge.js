// Isolated-world content script (top frame only). Loaded after
// shared/constants.js and shared/settings.js.
// Reads settings from chrome.storage and hands them to the page-world
// script (inject.js), which has no access to extension APIs.
(() => {
  'use strict';
  const host = gpkHostOf(location.href);
  let settings = gpkMerge(null);
  let sites = [];
  let loaded = false;

  function push() {
    if (!loaded) return;
    const config = { ...settings, active: !!settings.enabled && sites.includes(host) };
    window.postMessage({ [GPK_MSG]: true, type: 'config', config }, '*');
  }

  try {
    chrome.storage.sync.get([GPK_STORAGE.settings, GPK_STORAGE.sites], (r) => {
      settings = gpkMerge(r[GPK_STORAGE.settings]);
      sites = Array.isArray(r[GPK_STORAGE.sites]) ? r[GPK_STORAGE.sites] : [];
      loaded = true;
      push();
    });

    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'sync') return;
      const changedSettings = changes[GPK_STORAGE.settings];
      const changedSites = changes[GPK_STORAGE.sites];
      if (changedSettings) settings = gpkMerge(changedSettings.newValue);
      if (changedSites) sites = changedSites.newValue || [];
      push();
    });
  } catch {
    // Extension was reloaded; this orphaned script can do nothing.
    return;
  }

  let statusWaiters = [];

  // inject.js says hello when it starts, in case it missed the first push.
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d[GPK_MSG] !== true) return;
    if (d.type === 'hello') push();
    if (d.type === 'status') {
      const waiters = statusWaiters;
      statusWaiters = [];
      waiters.forEach((fn) => fn(d.status));
    }
  });

  // Popup asks "what is happening on this page?"
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== GPK_STATUS_REQUEST) return;
    const base = { host, siteEnabled: sites.includes(host), masterOn: !!settings.enabled, storageLoaded: loaded };
    let done = false;
    const finish = (page) => { if (!done) { done = true; sendResponse({ ...base, page }); } };
    statusWaiters.push(finish);
    setTimeout(() => finish(null), 300); // null = page script (inject.js) did not answer
    window.postMessage({ [GPK_MSG]: true, type: 'status?' }, '*');
    return true;
  });
})();
