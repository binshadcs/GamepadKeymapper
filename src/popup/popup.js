// Popup UI: site toggle, per-mode bindings editor, settings, diagnostics.
(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  let settings = gpkMerge(null);
  let sites = [];
  let host = '';
  let mode = 'foot';     // profile being edited
  let capturing = null;  // { index, field: 'b' | 'h', el }

  const save = () => chrome.storage.sync.set({ [GPK_STORAGE.settings]: settings });
  const prof = () => settings.profiles[mode];

  // --------------------------------------------------------- site toggle --
  function renderSite() {
    const btn = $('siteToggle');
    if (!host) {
      $('host').textContent = 'Not available on this page';
      btn.textContent = 'Enable';
      btn.disabled = true;
      return;
    }
    $('host').textContent = host;
    const on = sites.includes(host);
    btn.textContent = on ? 'Enabled ✓' : 'Enable here';
    btn.classList.toggle('off', !on);
  }

  $('siteToggle').addEventListener('click', () => {
    if (!host) return;
    sites = sites.includes(host) ? sites.filter((h) => h !== host) : [...sites, host];
    chrome.storage.sync.set({ [GPK_STORAGE.sites]: sites });
    renderSite();
  });

  // ----------------------------------------------------- global controls --
  const CHECKS = ['enabled', 'invertY', 'showCursor', 'debugOverlay', 'autoVehicleMode', 'consoleExtras'];
  function renderControls() {
    for (const id of CHECKS) $(id).checked = !!settings[id];
    $('sensitivity').value = settings.sensitivity;
    $('sensitivityVal').textContent = settings.sensitivity;
    $('deadzone').value = settings.deadzone;
    $('deadzoneVal').textContent = Number(settings.deadzone).toFixed(2);
  }
  for (const id of CHECKS) {
    $(id).addEventListener('change', (e) => { settings[id] = e.target.checked; save(); });
  }
  for (const id of ['sensitivity', 'deadzone']) {
    $(id).addEventListener('input', (e) => { settings[id] = Number(e.target.value); renderControls(); });
    $(id).addEventListener('change', save);
  }

  // -------------------------------------------------------- mode editing --
  function renderTabs() {
    const root = $('tabs');
    root.textContent = '';
    for (const m of GPK_MODES) {
      const t = document.createElement('button');
      t.className = 'tab' + (m.id === mode ? ' on' : '');
      t.textContent = m.label;
      t.addEventListener('click', () => { mode = m.id; stopCapture(); renderProfile(); });
      root.appendChild(t);
    }
  }

  for (const id of ['leftStick', 'rightStick']) {
    const sel = $(id);
    for (const s of GPK_STICK_MODES) {
      const o = document.createElement('option');
      o.value = s.id;
      o.textContent = s.label;
      sel.appendChild(o);
    }
    sel.addEventListener('change', (e) => { prof()[id] = e.target.value; save(); });
  }

  function renderProfile() {
    renderTabs();
    $('leftStick').value = prof().leftStick;
    $('rightStick').value = prof().rightStick;
    renderBindings();
  }

  function keyButton(index, field) {
    const el = document.createElement('button');
    el.className = 'key' + (field === 'h' ? ' hold' : '');
    const val = (prof()[field] || {})[index] || '';
    el.textContent = field === 'h' && !val ? '—' : gpkLabel(val);
    el.addEventListener('click', (e) => { e.stopPropagation(); startCapture(index, field, el); });
    return el;
  }

  function renderBindings() {
    const root = $('bindings');
    root.textContent = '';
    for (const { i, name } of GPK_BUTTONS) {
      const row = document.createElement('div');
      row.className = 'bind';
      row.dataset.index = i;

      const label = document.createElement('span');
      label.className = 'name';
      label.textContent = name;

      const clear = document.createElement('button');
      clear.className = 'clear';
      clear.title = 'Unbind';
      clear.textContent = '✕';
      clear.addEventListener('click', () => {
        prof().b[i] = '';
        if (prof().h) prof().h[i] = '';
        save(); stopCapture(); renderBindings();
      });

      row.append(label, keyButton(i, 'b'), keyButton(i, 'h'), clear);
      root.appendChild(row);
    }
  }

  function setBinding(binding) {
    const { index, field } = capturing;
    const p = prof();
    if (!p[field]) p[field] = {};
    p[field][index] = binding;
    save();
    capturing = null;
    renderBindings();
  }

  function startCapture(index, field, el) {
    stopCapture();
    capturing = { index, field, el };
    el.classList.add('capturing');
    el.textContent = 'Press…';
  }

  function stopCapture() {
    if (!capturing) return;
    capturing = null;
    renderBindings();
  }

  window.addEventListener('keydown', (e) => {
    if (!capturing) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.code) setBinding(e.code);
  }, true);

  window.addEventListener('mousedown', (e) => {
    if (!capturing) return;
    e.preventDefault();
    e.stopPropagation();
    setBinding('Mouse' + e.button);
  }, true);

  window.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('wheel', (e) => {
    if (!capturing) return;
    e.preventDefault();
    setBinding(e.deltaY < 0 ? 'WheelUp' : 'WheelDown');
  }, { passive: false, capture: true });

  $('reset').addEventListener('click', () => {
    const keep = { enabled: settings.enabled, debugOverlay: settings.debugOverlay };
    settings = { ...gpkMerge(null), ...keep };
    save();
    renderControls();
    renderProfile();
  });

  // ------------------------------------------------- live gamepad tester --
  function pollPad() {
    requestAnimationFrame(pollPad);
    let pad = null;
    for (const p of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (p && p.connected) { pad = p; break; }
    }
    const status = $('padStatus');
    if (!pad) {
      status.textContent = 'No controller detected here — press a button (the game page can still see it).';
      status.classList.remove('ok');
    } else {
      status.textContent = `Connected: ${pad.id}` + (pad.mapping === 'standard' ? '' : ' (non-standard layout)');
      status.classList.add('ok');
    }
    for (const row of document.querySelectorAll('.bind[data-index]')) {
      const b = pad && pad.buttons[+row.dataset.index];
      row.classList.toggle('active', !!b && (b.pressed || b.value > settings.triggerThreshold));
    }
  }

  // --------------------------------------------------------- diagnostics --
  let tabId = null;
  let tabUrl = '';

  function renderDiag(items) {
    const ul = $('diag');
    ul.textContent = '';
    for (const [ok, text, hint] of items) {
      const li = document.createElement('li');
      li.className = ok === null ? 'muted' : ok ? 'ok' : 'bad';
      li.textContent = (ok === null ? '• ' : ok ? '✓ ' : '✗ ') + text;
      ul.appendChild(li);
      if (hint) {
        const h = document.createElement('li');
        h.className = 'hint';
        h.textContent = hint;
        ul.appendChild(h);
      }
    }
  }

  function checkTab() {
    if (tabId == null) return;
    chrome.tabs.sendMessage(tabId, { type: GPK_STATUS_REQUEST }, (res) => {
      if (chrome.runtime.lastError || !res) {
        const isFile = tabUrl.startsWith('file:');
        renderDiag([[false, 'Extension is not running in this tab',
          isFile
            ? 'For local files: open the extensions page → Gamepad Keymapper → Details → turn on "Allow access to file URLs", then refresh the tab.'
            : 'Refresh this tab (pages opened before installing/reloading the extension need a refresh).']]);
        return;
      }
      const items = [
        [res.masterOn, 'Master switch on', res.masterOn ? '' : 'Turn on the switch at the top right.'],
        [res.siteEnabled, `Enabled for ${res.host}`, res.siteEnabled ? '' : 'Click "Enable here" above.'],
      ];
      const p = res.page;
      if (!p) {
        items.push([false, 'Page script did not answer', 'Refresh the tab.']);
      } else {
        items.push([p.gotConfig && p.active, 'Page received settings', p.gotConfig ? '' : 'Refresh the tab.']);
        items.push([p.pads.length > 0,
          p.pads.length ? `Page sees controller: ${p.pads[0]}` : 'Page sees NO controller',
          p.pads.length ? '' : 'Close this popup, click inside the page, then press a controller button.']);
        items.push([p.sent > 0, `Events sent to page: ${p.sent}` + (p.last ? ` (last: ${p.last})` : ''),
          p.sent ? '' : 'Close this popup, press some controller buttons in the game, then reopen it.']);
        if (p.mode) items.push([null, `Current mode: ${p.mode}${p.phone ? ' + phone' : ''}`]);
        if (p.standDown) items.push([null, `Waiting: ${p.standDown}`]);
      }
      renderDiag(items);
    });
  }

  // ---------------------------------------------------------------- init --
  chrome.storage.sync.get([GPK_STORAGE.settings, GPK_STORAGE.sites], (r) => {
    settings = gpkMerge(r[GPK_STORAGE.settings]);
    sites = Array.isArray(r[GPK_STORAGE.sites]) ? r[GPK_STORAGE.sites] : [];
    renderControls();
    renderProfile();
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      const url = tabs[0] && tabs[0].url;
      host = url && /^(https?|file):/.test(url) ? gpkHostOf(url) : '';
      tabId = tabs[0] ? tabs[0].id : null;
      tabUrl = url || '';
      renderSite();
      checkTab();
      setInterval(checkTab, 700);
    });
    pollPad();
  });
})();
