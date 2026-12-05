// Page-world content script (runs in every frame).
//
// Reads the gamepad and turns it into synthetic keyboard / mouse events.
// It runs in the page's own JS world so that the `keyCode` / `which`
// properties many games rely on can be set on the events.
//
// Frames: many web games run inside an <iframe>. Every frame polls the
// gamepad; the deepest focused frame that can read it becomes the "source"
// and tells its ancestors (via a "claim" message) to stand down. If a game
// iframe cannot read the gamepad itself, its parent acts as the source and
// forwards the events down to whichever iframe has focus.
(() => {
  'use strict';
  if (window.__gpkLoaded) return;
  window.__gpkLoaded = true;

  const MSG = '__gamepadKeymapper__';
  const IS_TOP = window === window.top;
  const CLAIM_TTL = 600;

  let config = null;
  let childClaimUntil = 0;
  let lastClaimSent = 0;

  // ---------------------------------------------------------------- keys --
  const SPECIAL = {
    Space: [' ', 32], Enter: ['Enter', 13], Escape: ['Escape', 27], Tab: ['Tab', 9],
    Backspace: ['Backspace', 8], CapsLock: ['CapsLock', 20],
    ShiftLeft: ['Shift', 16, 1], ShiftRight: ['Shift', 16, 2],
    ControlLeft: ['Control', 17, 1], ControlRight: ['Control', 17, 2],
    AltLeft: ['Alt', 18, 1], AltRight: ['Alt', 18, 2],
    ArrowUp: ['ArrowUp', 38], ArrowDown: ['ArrowDown', 40],
    ArrowLeft: ['ArrowLeft', 37], ArrowRight: ['ArrowRight', 39],
    Insert: ['Insert', 45], Delete: ['Delete', 46], Home: ['Home', 36], End: ['End', 35],
    PageUp: ['PageUp', 33], PageDown: ['PageDown', 34],
    Backquote: ['`', 192], Minus: ['-', 189], Equal: ['=', 187],
    BracketLeft: ['[', 219], BracketRight: [']', 221], Backslash: ['\\', 220],
    Semicolon: [';', 186], Quote: ["'", 222], Comma: [',', 188], Period: ['.', 190], Slash: ['/', 191],
    NumpadEnter: ['Enter', 13, 3], NumpadAdd: ['+', 107, 3], NumpadSubtract: ['-', 109, 3],
    NumpadMultiply: ['*', 106, 3], NumpadDivide: ['/', 111, 3], NumpadDecimal: ['.', 110, 3],
  };

  function keyInfo(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return { key: m[1].toLowerCase(), keyCode: m[1].charCodeAt(0), location: 0 };
    if ((m = /^Digit(\d)$/.exec(code))) return { key: m[1], keyCode: 48 + +m[1], location: 0 };
    if ((m = /^Numpad(\d)$/.exec(code))) return { key: m[1], keyCode: 96 + +m[1], location: 3 };
    if ((m = /^F(\d{1,2})$/.exec(code))) return { key: code, keyCode: 111 + +m[1], location: 0 };
    const s = SPECIAL[code];
    if (s) return { key: s[0], keyCode: s[1], location: s[2] || 0 };
    return { key: code, keyCode: 0, location: 0 };
  }

  // ------------------------------------------------- local event dispatch --
  const local = {
    keys: new Set(),
    mouse: new Set(),
    cx: Math.round(innerWidth / 2),
    cy: Math.round(innerHeight / 2),
  };

  function mods() {
    const k = local.keys;
    return {
      shiftKey: k.has('ShiftLeft') || k.has('ShiftRight'),
      ctrlKey: k.has('ControlLeft') || k.has('ControlRight'),
      altKey: k.has('AltLeft') || k.has('AltRight'),
    };
  }

  function keyTarget() {
    const a = document.activeElement;
    if (a && a !== document.documentElement) return a;
    return document.body || document.documentElement;
  }

  function fire(target, Ctor, type, init) {
    try { target.dispatchEvent(new Ctor(type, init)); } catch { /* ignore */ }
  }

  function sendKey(code, down) {
    if (down === local.keys.has(code)) return;
    if (down) local.keys.add(code); else local.keys.delete(code);
    const info = keyInfo(code);
    const m = mods();
    let key = info.key;
    if (m.shiftKey && /^[a-z]$/.test(key)) key = key.toUpperCase();
    const ev = new KeyboardEvent(down ? 'keydown' : 'keyup', {
      key, code, location: info.location,
      bubbles: true, cancelable: true, composed: true, view: window, ...m,
    });
    Object.defineProperties(ev, {
      keyCode: { get: () => info.keyCode },
      which: { get: () => info.keyCode },
    });
    keyTarget().dispatchEvent(ev);
  }

  function mouseTarget() {
    return document.pointerLockElement
      || document.elementFromPoint(local.cx, local.cy)
      || document.body || document.documentElement;
  }

  const BTN_MASK = [1, 4, 2]; // event.button -> event.buttons bit
  function buttonsMask() {
    let m = 0;
    for (const b of local.mouse) m |= BTN_MASK[b] || 0;
    return m;
  }

  function mouseInit(extra) {
    return {
      bubbles: true, cancelable: true, composed: true, view: window,
      clientX: local.cx, clientY: local.cy,
      screenX: local.cx + (window.screenX || 0), screenY: local.cy + (window.screenY || 0),
      buttons: buttonsMask(), ...mods(), ...extra,
    };
  }

  function pointerInit(init) {
    return { ...init, pointerId: 1, pointerType: 'mouse', isPrimary: true };
  }

  function sendMouseButton(button, down) {
    if (down === local.mouse.has(button)) return;
    const before = buttonsMask();
    if (down) local.mouse.add(button); else local.mouse.delete(button);
    const after = buttonsMask();
    const t = mouseTarget();
    const init = mouseInit({ button });
    if (window.PointerEvent) {
      // Like real browsers: pointerdown/up only on the first/last button,
      // chorded presses are reported as pointermove.
      const ptype = before === 0 && down ? 'pointerdown' : after === 0 && !down ? 'pointerup' : 'pointermove';
      fire(t, PointerEvent, ptype, pointerInit(init));
    }
    fire(t, MouseEvent, down ? 'mousedown' : 'mouseup', init);
    if (!down && button === 0) fire(t, MouseEvent, 'click', init);
  }

  function sendWheel(dir) {
    fire(mouseTarget(), WheelEvent, 'wheel', { ...mouseInit({}), deltaY: dir * 100, deltaMode: 0 });
  }

  function sendMove(dx, dy) {
    if (!document.pointerLockElement) {
      local.cx = Math.max(0, Math.min(innerWidth - 1, local.cx + dx));
      local.cy = Math.max(0, Math.min(innerHeight - 1, local.cy + dy));
      showCursor();
    }
    const t = mouseTarget();
    const init = mouseInit({ movementX: dx, movementY: dy, button: 0 });
    if (window.PointerEvent) fire(t, PointerEvent, 'pointermove', pointerInit(init));
    fire(t, MouseEvent, 'mousemove', init);
  }

  function releaseLocal() {
    for (const k of [...local.keys]) sendKey(k, false);
    for (const b of [...local.mouse]) sendMouseButton(b, false);
  }
  window.addEventListener('blur', releaseLocal);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseLocal(); });

  // Keep the virtual cursor in sync with the real mouse.
  window.addEventListener('mousemove', (e) => {
    if (e.isTrusted) { local.cx = e.clientX; local.cy = e.clientY; }
  }, true);

  // ------------------------------------------------------ virtual cursor --
  let cursorEl = null;
  let cursorTimer = 0;
  function showCursor() {
    if (!config || !config.showCursor || !document.documentElement) return;
    if (!cursorEl) {
      cursorEl = document.createElement('div');
      cursorEl.style.cssText = 'position:fixed;left:0;top:0;width:14px;height:14px;margin:-7px 0 0 -7px;'
        + 'border-radius:50%;background:rgba(255,255,255,.85);border:2px solid #111;'
        + 'box-shadow:0 0 4px rgba(0,0,0,.6);pointer-events:none;z-index:2147483647;transition:opacity .2s';
    }
    if (!cursorEl.isConnected) document.documentElement.appendChild(cursorEl);
    cursorEl.style.transform = `translate(${local.cx}px,${local.cy}px)`;
    cursorEl.style.opacity = '1';
    clearTimeout(cursorTimer);
    cursorTimer = setTimeout(() => { if (cursorEl) cursorEl.style.opacity = '0'; }, 1500);
  }

  // --------------------------------------------------------------- toast --
  let toastShown = false;
  let toastEl = null;
  let toastTimer = 0;
  function toast(text) {
    if (!document.documentElement) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.style.cssText = 'position:fixed;left:50%;top:16px;transform:translateX(-50%);z-index:2147483647;'
        + 'background:rgba(20,20,20,.9);color:#fff;font:600 13px system-ui,sans-serif;padding:8px 14px;'
        + 'border-radius:8px;pointer-events:none;transition:opacity .4s';
    }
    if (!toastEl.isConnected) document.documentElement.appendChild(toastEl);
    toastEl.textContent = text;
    toastEl.style.opacity = '1';
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toastEl.style.opacity = '0'; }, 2200);
  }

  // ------------------------------------------------------------- routing --
  function focusedChildFrame() {
    const a = document.activeElement;
    if (a && (a.tagName === 'IFRAME' || a.tagName === 'FRAME') && a.contentWindow) return a.contentWindow;
    return null;
  }

  function isChildWindow(win) {
    for (let i = 0; i < window.frames.length; i++) if (window.frames[i] === win) return true;
    return false;
  }

  function post(win, data) {
    try { win.postMessage({ [MSG]: true, ...data }, '*'); } catch { /* frame gone */ }
  }

  function deliver(ev) {
    if (src.acting) {
      stats.sent++;
      stats.last = ev.t === 'key' ? `${ev.code} ${ev.down ? 'down' : 'up'}`
        : ev.t === 'mbtn' ? `Mouse${ev.button} ${ev.down ? 'down' : 'up'}` : ev.t;
    }
    const child = focusedChildFrame();
    if (child) { post(child, { type: 'input', ev }); return; }
    switch (ev.t) {
      case 'key': sendKey(ev.code, ev.down); break;
      case 'mbtn': sendMouseButton(ev.button, ev.down); break;
      case 'wheel': sendWheel(ev.dir); break;
      case 'move': sendMove(ev.dx, ev.dy); break;
    }
  }

  function bindingEvent(binding, down) {
    if (!binding) return null;
    const m = /^Mouse(\d)$/.exec(binding);
    if (m) return { t: 'mbtn', button: +m[1], down };
    if (binding === 'WheelUp' || binding === 'WheelDown') {
      return down ? { t: 'wheel', dir: binding === 'WheelUp' ? -1 : 1 } : null;
    }
    return { t: 'key', code: binding, down };
  }

  function setConfig(c) {
    config = c;
    for (let i = 0; i < window.frames.length; i++) post(window.frames[i], { type: 'config', config: c });
  }

  function claimUp() {
    if (IS_TOP) return;
    const now = performance.now();
    if (now - lastClaimSent < 200) return;
    lastClaimSent = now;
    post(window.parent, { type: 'claim' });
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (!d || typeof d !== 'object' || d[MSG] !== true) return;
    const fromParent = !IS_TOP && e.source === window.parent;
    switch (d.type) {
      case 'config':
        // Top frame: from bridge.js (same window). Sub-frames: from parent.
        if ((IS_TOP && e.source === window) || fromParent) setConfig(d.config);
        break;
      case 'status?':
        if (IS_TOP && e.source === window) post(window, { type: 'status', status: statusReport() });
        break;
      case 'hello':
        if (config && isChildWindow(e.source)) post(e.source, { type: 'config', config });
        break;
      case 'input':
        if (fromParent && d.ev) deliver(d.ev);
        break;
      case 'claim':
        if (isChildWindow(e.source)) {
          childClaimUntil = performance.now() + CLAIM_TTL;
          if (!IS_TOP) post(window.parent, { type: 'claim' });
        }
        break;
    }
  });

  // Ask for config (top: from bridge.js, sub-frames: from parent).
  post(IS_TOP ? window : window.parent, { type: 'hello' });

  // ------------------------------------------------------ gamepad source --
  // Stick -> keys for each stick mode.
  const DIR_KEYS = {
    wasd: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD' },
    arrows: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight' },
    vehicle: { up: 'ShiftLeft', down: 'ControlLeft', left: 'KeyA', right: 'KeyD' },   // steer + bike lean
    aircraft: { up: 'Numpad8', down: 'Numpad5', left: 'Numpad4', right: 'Numpad6' }, // pitch + roll
  };
  const PRESS_T = 0.45;   // stick -> key press threshold
  const RELEASE_T = 0.3;  // hysteresis so keys don't flicker

  const BTN = {
    A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9,
    L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15, GUIDE: 16,
  };
  const HOLD_MS = 400;  // tap vs hold (View: camera vs interaction menu)
  const CHORD_MS = 90;  // window to press L3+R3 together (special ability)
  const TAP_MS = 60;    // how long a "tap" keeps the key down
  const PHONE_KEYS = { 0: 'Enter', 1: 'Backspace', 12: 'ArrowUp', 13: 'ArrowDown', 14: 'ArrowLeft', 15: 'ArrowRight' };
  const PHONE_EXIT = new Set([BTN.X, BTN.Y, BTN.LB, BTN.RB, BTN.LT, BTN.RT, BTN.MENU, BTN.L3, BTN.R3]);
  const MODE_LABEL = { foot: '🚶 On foot', vehicle: '🚗 Vehicle', aircraft: '✈️ Aircraft' };

  // out[i] describes what button i is currently doing:
  //   {kind:'held', b}                     key b is down
  //   {kind:'taphold', tap, hold, t0, holding}
  //   {kind:'pending', t0, act}            waiting to see if it's an L3+R3 chord
  //   {kind:'chord'}                       part of L3+R3 (Caps Lock)
  //   {kind:'consumed'}                    used up; ignore until released
  const src = {
    acting: false, raw: [], out: [], dirs: {}, acc: {}, lastT: 0, queue: [],
    mode: 'foot', phone: { on: false, depth: 0 }, chordDown: false,
  };
  const stats = { sent: 0, last: '', loopRunning: false, standDown: '' };

  function getPad() {
    let pads;
    try { pads = navigator.getGamepads ? navigator.getGamepads() : []; } catch { return null; }
    let first = null;
    for (const p of pads) {
      if (!p || !p.connected) continue;
      if (p.mapping === 'standard') return p;
      first = first || p;
    }
    return first;
  }

  function profile() {
    const ps = config.profiles || {};
    return ps[src.mode] || ps.foot || { b: {}, h: {}, leftStick: 'wasd', rightStick: 'mouse' };
  }

  function emit(binding, down) {
    const ev = bindingEvent(binding, down);
    if (ev) deliver(ev);
  }

  function tapKey(binding, now) {
    if (!binding) return;
    emit(binding, true);
    src.queue.push({ at: now + TAP_MS, b: binding });
  }

  function runQueue(now, all) {
    if (!src.queue.length) return;
    const keep = [];
    for (const q of src.queue) { if (all || q.at <= now) emit(q.b, false); else keep.push(q); }
    src.queue = keep;
  }

  // What button i should do right now, given mode and context layers.
  function resolve(i) {
    const p = profile();
    if (config.consoleExtras) {
      if (src.phone.on && i in PHONE_KEYS) return { b: PHONE_KEYS[i], h: '' };
      // Weapon wheel open (LB held): D-pad ←/→ scroll weapons in the category.
      if (src.mode === 'foot' && src.raw[BTN.LB] && (i === BTN.LEFT || i === BTN.RIGHT)) {
        return { b: i === BTN.LEFT ? 'WheelUp' : 'WheelDown', h: '' };
      }
    }
    return { b: (p.b && p.b[i]) || '', h: (p.h && p.h[i]) || '' };
  }

  function startAction(i, act, now) {
    if (act.h) src.out[i] = { kind: 'taphold', tap: act.b, hold: act.h, t0: now, holding: false };
    else if (act.b) { src.out[i] = { kind: 'held', b: act.b }; emit(act.b, true); }
    else src.out[i] = { kind: 'consumed' };
  }

  // Release whatever button i is doing (sends key-ups).
  function releaseOut(i) {
    const o = src.out[i];
    src.out[i] = undefined;
    if (!o) return;
    if (o.kind === 'held') emit(o.b, false);
    else if (o.kind === 'taphold' && o.holding) emit(o.hold, false);
    else if (o.kind === 'chord' && src.chordDown) { src.chordDown = false; emit('CapsLock', false); }
  }

  function setMode(mode, keep) {
    if (!MODE_LABEL[mode] || mode === src.mode) return;
    // Let go of everything held in the old mode (e.g. W from RT) so nothing sticks.
    for (let i = 0; i < src.out.length; i++) {
      if (keep && keep.includes(i)) continue;
      if (src.out[i]) { releaseOut(i); src.out[i] = { kind: 'consumed' }; }
    }
    src.mode = mode;
    src.phone.on = false;
    toast(`${MODE_LABEL[mode]} controls`);
  }

  function onPress(i, now) {
    const x = config.consoleExtras;

    // View/Touchpad + D-pad: pick mode (↑ on foot, ← vehicle, → aircraft).
    if (x && src.raw[BTN.VIEW] && (i === BTN.UP || i === BTN.LEFT || i === BTN.RIGHT)) {
      const v = src.out[BTN.VIEW];
      if (v && v.kind === 'taphold' && !v.holding) src.out[BTN.VIEW] = { kind: 'consumed' };
      src.out[i] = { kind: 'consumed' };
      setMode(i === BTN.UP ? 'foot' : i === BTN.LEFT ? 'vehicle' : 'aircraft', [BTN.VIEW, i]);
      return;
    }
    // Guide/PS button: toggle on foot <-> vehicle.
    if (x && i === BTN.GUIDE && !resolve(i).b) {
      src.out[i] = { kind: 'consumed' };
      setMode(src.mode === 'foot' ? 'vehicle' : 'foot', [i]);
      return;
    }

    if (src.phone.on && PHONE_EXIT.has(i)) src.phone.on = false;
    const act = resolve(i);

    if (x && (i === BTN.L3 || i === BTN.R3)) {
      // L3 + R3 together = special ability (Caps Lock).
      const partner = i === BTN.L3 ? BTN.R3 : BTN.L3;
      const po = src.out[partner];
      if (src.raw[partner] && po && po.kind !== 'chord' && po.kind !== 'consumed') {
        if (po.kind === 'pending') src.out[partner] = { kind: 'chord' };
        src.out[i] = { kind: 'chord' };
        src.chordDown = true;
        emit('CapsLock', true);
        return;
      }
      src.out[i] = { kind: 'pending', t0: now, act };
    } else {
      startAction(i, act, now);
    }

    if (x) {
      const ph = src.phone;
      if (ph.on) {
        if (i === BTN.A) ph.depth = Math.min(ph.depth + 1, 5);
        else if (i === BTN.B) { if (ph.depth === 0) ph.on = false; else ph.depth--; }
      } else if (i === BTN.UP && act.b === 'ArrowUp') {
        ph.on = true; ph.depth = 0;
        toast('📱 Phone: D-pad move · A select · B back');
      }
    }

    // Y = enter/exit vehicle: follow it into / out of vehicle mode.
    if (i === BTN.Y && config.autoVehicleMode) setMode(src.mode === 'foot' ? 'vehicle' : 'foot', [i]);
  }

  function onRelease(i, now) {
    const o = src.out[i];
    if (!o) return;
    if (o.kind === 'pending') { src.out[i] = undefined; tapKey(o.act.b, now); return; }
    if (o.kind === 'taphold' && !o.holding) { src.out[i] = undefined; tapKey(o.tap, now); return; }
    if (o.kind === 'chord') {
      const partner = i === BTN.L3 ? BTN.R3 : BTN.L3;
      releaseOut(i);
      const po = src.out[partner];
      if (po && po.kind === 'chord') src.out[partner] = { kind: 'consumed' };
      return;
    }
    releaseOut(i);
  }

  function stopActing(sendUps) {
    if (sendUps) {
      for (let i = 0; i < src.out.length; i++) releaseOut(i);
      for (const set of Object.values(src.dirs)) for (const code of set) deliver({ t: 'key', code, down: false });
    }
    runQueue(0, true);
    src.raw = []; src.out = []; src.dirs = {}; src.acc = {}; src.chordDown = false; src.acting = false;
  }

  function handleStick(id, mode, x, y, dt) {
    const pressed = src.dirs[id] || (src.dirs[id] = new Set());
    const want = new Set();
    const keys = DIR_KEYS[mode];
    if (keys) {
      const on = (v, code) => { if (v > (pressed.has(code) ? RELEASE_T : PRESS_T)) want.add(code); };
      on(-y, keys.up); on(y, keys.down); on(-x, keys.left); on(x, keys.right);
    }
    for (const code of [...pressed]) if (!want.has(code)) { pressed.delete(code); deliver({ t: 'key', code, down: false }); }
    for (const code of want) if (!pressed.has(code)) { pressed.add(code); deliver({ t: 'key', code, down: true }); }

    if (mode === 'mouse') {
      const dz = config.deadzone;
      const mag = Math.hypot(x, y);
      const acc = src.acc[id] || (src.acc[id] = { x: 0, y: 0 });
      if (mag <= dz) { acc.x = acc.y = 0; return; }
      const n = Math.min(1, (mag - dz) / (1 - dz));
      const speed = config.sensitivity * n * n * (dt / 16.67); // squared curve = finer aim
      acc.x += (x / mag) * speed;
      acc.y += (y / mag) * speed * (config.invertY ? -1 : 1);
      const dx = Math.trunc(acc.x), dy = Math.trunc(acc.y);
      acc.x -= dx; acc.y -= dy;
      if (dx || dy) deliver({ t: 'move', dx, dy });
    }
  }

  function processPad(pad, dt) {
    const now = performance.now();
    const prev = src.raw;
    const cur = [];
    for (let i = 0; i < pad.buttons.length; i++) {
      const b = pad.buttons[i];
      cur[i] = !!b && (b.pressed || b.value > config.triggerThreshold);
    }
    src.raw = cur;
    for (let i = 0; i < cur.length; i++) {
      if (cur[i] && !prev[i]) onPress(i, now);
      else if (!cur[i] && prev[i]) onRelease(i, now);
    }
    // Timers: L3/R3 chord window, tap-vs-hold.
    for (let i = 0; i < src.out.length; i++) {
      const o = src.out[i];
      if (!o) continue;
      if (o.kind === 'pending' && now - o.t0 >= CHORD_MS) startAction(i, o.act, now);
      else if (o.kind === 'taphold' && !o.holding && now - o.t0 >= HOLD_MS) { o.holding = true; emit(o.hold, true); }
    }
    runQueue(now, false);

    const p = profile();
    const ax = pad.axes;
    handleStick('L', p.leftStick, ax[0] || 0, ax[1] || 0, dt);
    handleStick('R', p.rightStick, ax[2] || 0, ax[3] || 0, dt);
  }

  function statusReport() {
    let pads = [];
    try { pads = [...(navigator.getGamepads ? navigator.getGamepads() : [])].filter(Boolean); } catch (err) {
      pads = [{ id: 'getGamepads() error: ' + err.message }];
    }
    return {
      gotConfig: !!config,
      active: !!(config && config.active),
      pads: pads.map((p) => p.id + (p.connected === false ? ' (disconnected)' : '')),
      hasFocus: document.hasFocus(),
      visible: !document.hidden,
      loopRunning: stats.loopRunning,
      childFrameHandling: performance.now() < childClaimUntil,
      acting: src.acting,
      mode: src.mode,
      phone: src.phone.on,
      sent: stats.sent,
      last: stats.last,
      standDown: stats.standDown,
    };
  }

  // Lets the test page (and the console) read the status directly.
  window.__gpkStatus = statusReport;

  // ------------------------------------------------------ debug overlay --
  // Live panel in the page (top frame) – the popup can't show live state
  // because opening it takes focus away from the game.
  let dbgEl = null;
  let dbgLastTs = 0;
  let dbgTsChangedAt = 0;
  function updateDebug() {
    const want = IS_TOP && config && config.debugOverlay;
    if (!want) { if (dbgEl) { dbgEl.remove(); dbgEl = null; } return; }
    if (!document.documentElement) return;
    if (!dbgEl) {
      dbgEl = document.createElement('pre');
      dbgEl.style.cssText = 'position:fixed;right:8px;top:8px;z-index:2147483647;margin:0;pointer-events:none;'
        + 'background:rgba(0,0,0,.82);color:#d1fae5;font:12px/1.45 ui-monospace,Menlo,monospace;'
        + 'padding:8px 10px;border-radius:8px;max-width:420px;white-space:pre-wrap';
    }
    if (!dbgEl.isConnected) document.documentElement.appendChild(dbgEl);
    const pad = getPad();
    const now = performance.now();
    let padLines = 'controller: NONE visible to page';
    if (pad) {
      if (pad.timestamp !== dbgLastTs) { dbgLastTs = pad.timestamp; dbgTsChangedAt = now; }
      const fresh = now - dbgTsChangedAt < 1500;
      const pressed = pad.buttons.map((b, i) => (b.pressed || b.value > config.triggerThreshold ? i : -1)).filter((i) => i >= 0);
      padLines = `controller: ${pad.id.slice(0, 48)}\n`
        + `data: ${fresh ? 'updating ✓' : 'NOT updating (press a button)'}\n`
        + `pressed: [${pressed.join(', ')}]  axes: ${[...pad.axes].slice(0, 4).map((a) => a.toFixed(2)).join(' ')}`;
    }
    dbgEl.textContent = '🎮 Gamepad Keymapper debug\n'
      + `enabled: ${config.active ? 'yes' : 'NO'}   focus: ${document.hasFocus() ? 'yes' : 'no'}   visible: ${document.hidden ? 'no' : 'yes'}\n`
      + padLines + '\n'
      + `mapper: ${src.acting ? 'ACTIVE' : 'idle – ' + (stats.standDown || '…')}   mode: ${src.mode}${src.phone.on ? ' + phone' : ''}\n`
      + `events sent: ${stats.sent}${stats.last ? '   last: ' + stats.last : ''}`;
  }
  setInterval(updateDebug, 150);

  function loop(t) {
    requestAnimationFrame(loop);
    stats.loopRunning = true;
    const dt = src.lastT ? Math.min(t - src.lastT, 100) : 16.67;
    src.lastT = t;

    if (!config || !config.active) {
      stats.standDown = config ? 'not enabled for this site' : 'no settings received';
      if (src.acting) stopActing(true);
      return;
    }

    const pad = getPad();
    if (!pad) { stats.standDown = 'page sees no controller'; if (src.acting) stopActing(true); return; }

    // A deeper frame is handling the gamepad itself: stand down silently.
    if (performance.now() < childClaimUntil) {
      stats.standDown = 'game iframe is handling the controller';
      if (src.acting) stopActing(false);
      return;
    }
    // Top frame: act whenever the tab is visible (some browsers, e.g. Arc,
    // don't report focus reliably). Sub-frames must be focused so that ad or
    // widget iframes never steal the controller.
    const mayAct = IS_TOP ? !document.hidden : document.hasFocus();
    if (!mayAct) {
      stats.standDown = IS_TOP ? 'tab hidden' : 'page not focused';
      if (src.acting) stopActing(false);
      return;
    }
    stats.standDown = '';

    if (!src.acting) {
      src.acting = true;
      if (IS_TOP && !toastShown) { toastShown = true; toast('🎮 Gamepad Keymapper active'); }
    }
    claimUp();
    processPad(pad, dt);
  }
  requestAnimationFrame(loop);
})();
