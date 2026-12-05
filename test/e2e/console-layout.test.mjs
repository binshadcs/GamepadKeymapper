// End-to-end test: loads the unpacked extension in Chromium, fakes an Xbox
// controller and checks the key / mouse events each button sends in every mode.
//
//   npm install && npx playwright install chromium
//   npm test
//
// Set CHROME_PATH to use a specific Chromium / Chrome for Testing binary.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const EXT = path.resolve(HERE, '../..');

// Chromium derives an unpacked extension's ID from its absolute path.
const EXT_ID = [...crypto.createHash('sha256').update(EXT).digest('hex').slice(0, 32)]
  .map((c) => String.fromCharCode(97 + parseInt(c, 16)))
  .join('');

const N = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, L3: 10, R3: 11, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 };

const FAKE_PAD = `
  window.__pad = { connected: true, id: 'Xbox 360 (test)', mapping: 'standard', timestamp: 0,
    buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), axes: [0, 0, 0, 0] };
  navigator.getGamepads = () => [window.__pad];`;

let server, ctx, page, profileDir;
const errors = [];

before(async () => {
  const html = fs.readFileSync(path.join(HERE, 'fixture.html'));
  server = http.createServer((_req, res) => res.end(html));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));

  profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'gpk-e2e-'));
  const extArgs = [`--disable-extensions-except=${EXT}`, `--load-extension=${EXT}`];
  const launch = process.env.CHROME_PATH
    ? { executablePath: process.env.CHROME_PATH, headless: false, args: ['--headless=new', ...extArgs] }
    : { channel: 'chromium', headless: true, args: extArgs };
  ctx = await chromium.launchPersistentContext(profileDir, launch);

  page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(FAKE_PAD);
  await page.goto(`http://127.0.0.1:${server.address().port}/`);

  // Enable the extension for the fixture's host, as the popup's button does.
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${EXT_ID}/src/popup/popup.html`);
  await popup.evaluate(() => chrome.storage.sync.set({ [GPK_STORAGE.sites]: ['127.0.0.1'] }));
  await popup.close();
  await page.bringToFront();
  await page.waitForTimeout(300);
  await log();
});

after(async () => {
  await ctx?.close();
  server?.close();
  if (profileDir) fs.rmSync(profileDir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- helpers --
const wait = (ms) => page.waitForTimeout(ms);
const set = (i, v) => page.evaluate(([i, v]) => { window.__pad.buttons[i] = { pressed: v, value: v ? 1 : 0 }; }, [i, v]);
const axes = (a) => page.evaluate((a) => { window.__pad.axes = a; }, a);
const mode = () => page.evaluate(() => window.__gpkStatus().mode);

async function tap(b, ms = 80) {
  await set(N[b], true); await wait(ms); await set(N[b], false); await wait(120);
}
async function hold(b, fn) {
  await set(N[b], true); await wait(60); await fn(); await set(N[b], false); await wait(150);
}
async function flick(a) {
  await axes(a); await wait(100); await axes([0, 0, 0, 0]); await wait(100);
}

/** Key / mouse / wheel events since the last call ("type:code"), mouse moves left out. */
async function log() {
  return page.evaluate(() => {
    const out = window.__log.filter((x) => !x.startsWith('move')).map((x) => x.split(':').slice(0, 2).join(':'));
    window.__log.length = 0;
    return out.join(' ');
  });
}

async function expectEvents(expected, expectedMode) {
  assert.equal(await log(), expected);
  if (expectedMode) assert.equal(await mode(), expectedMode);
}

// ------------------------------------------------------------------ tests --
test('popup lists the three modes and all buttons', async () => {
  const popup = await ctx.newPage();
  await popup.goto(`chrome-extension://${EXT_ID}/src/popup/popup.html`);
  await popup.waitForSelector('.bind[data-index]');
  const info = await popup.evaluate(() => ({
    tabs: [...document.querySelectorAll('.tab')].map((t) => t.textContent),
    rows: document.querySelectorAll('.bind[data-index]').length,
    view: [...document.querySelectorAll('.bind[data-index="8"] .key')].map((k) => k.textContent),
  }));
  await popup.close();
  await page.bringToFront();
  await wait(200);
  await log();
  assert.deepEqual(info.tabs, ['🚶 On foot', '🚗 Vehicle', '✈️ Aircraft']);
  assert.equal(info.rows, 17);
  assert.deepEqual(info.view, ['V', 'M']);
});

test('on foot', async () => {
  await tap('A'); await expectEvents('keydown:ShiftLeft keyup:ShiftLeft', 'foot');
  await tap('X'); await expectEvents('keydown:Space keyup:Space');
  await tap('B'); await expectEvents('keydown:KeyR keyup:KeyR');
  await tap('RB'); await expectEvents('keydown:KeyQ keyup:KeyQ');
  await tap('LT'); await expectEvents('mousedown:2 mouseup:2');
  await tap('RT'); await expectEvents('mousedown:0 mouseup:0');
  await flick([0, -1, 0, 0]); await expectEvents('keydown:KeyW keyup:KeyW');
  await tap('VIEW', 100); await expectEvents('keydown:KeyV keyup:KeyV');
  await tap('VIEW', 600); await expectEvents('keydown:KeyM keyup:KeyM');
  await tap('L3'); await expectEvents('keydown:ControlLeft keyup:ControlLeft');

  await set(N.L3, true); await wait(30); await set(N.R3, true); await wait(150);
  await set(N.L3, false); await set(N.R3, false); await wait(150);
  await expectEvents('keydown:CapsLock keyup:CapsLock');

  await set(N.LB, true); await wait(100); await tap('RIGHT'); await tap('LEFT'); await set(N.LB, false); await wait(120);
  await expectEvents('keydown:Tab wheel:100 wheel:-100 keyup:Tab');

  await tap('RIGHT'); await expectEvents('keydown:KeyE keyup:KeyE');
  await tap('DOWN', 300); await expectEvents('keydown:AltLeft keyup:AltLeft', 'foot');
});

test('phone layer', async () => {
  await tap('UP'); await expectEvents('keydown:ArrowUp keyup:ArrowUp');
  await tap('DOWN'); await tap('A'); await expectEvents('keydown:ArrowDown keyup:ArrowDown keydown:Enter keyup:Enter');
  await tap('B'); await tap('B'); await expectEvents('keydown:Backspace keyup:Backspace keydown:Backspace keyup:Backspace');
  await tap('DOWN'); await expectEvents('keydown:AltLeft keyup:AltLeft', 'foot');
});

test('vehicle (entered with Y)', async () => {
  await tap('Y'); await expectEvents('keydown:KeyF keyup:KeyF', 'vehicle');
  await set(N.RT, true); await wait(150); await expectEvents('keydown:KeyW');
  await set(N.RT, false); await wait(120); await expectEvents('keyup:KeyW');
  await tap('LT'); await expectEvents('keydown:KeyS keyup:KeyS');
  await tap('RB'); await expectEvents('keydown:Space keyup:Space');
  await tap('LB'); await expectEvents('mousedown:0 mouseup:0');
  await tap('L3', 200); await expectEvents('keydown:KeyG keyup:KeyG');
  await tap('LEFT'); await expectEvents('keydown:Period keyup:Period');
  await tap('RIGHT'); await expectEvents('keydown:KeyH keyup:KeyH');
  await flick([-1, -1, 0, 0]); await expectEvents('keydown:ShiftLeft keydown:KeyA keyup:ShiftLeft keyup:KeyA');

  // Exiting while accelerating must release W.
  await set(N.RT, true); await wait(100); await tap('Y');
  await expectEvents('keydown:KeyW keydown:KeyF keyup:KeyW keyup:KeyF', 'foot');
  await set(N.RT, false); await wait(120); await expectEvents('', 'foot');
});

test('aircraft (View + D-pad →) and back on foot (View + D-pad ↑)', async () => {
  await hold('VIEW', () => tap('RIGHT')); await expectEvents('', 'aircraft');
  await tap('RT'); await tap('LB'); await tap('RB');
  await expectEvents('keydown:KeyW keyup:KeyW keydown:KeyA keyup:KeyA keydown:KeyD keyup:KeyD');
  await flick([-1, -1, 0, 0]); await expectEvents('keydown:Numpad8 keydown:Numpad4 keyup:Numpad8 keyup:Numpad4');
  await tap('A'); await tap('L3', 200); await expectEvents('mousedown:0 mouseup:0 keydown:KeyG keyup:KeyG');
  await hold('VIEW', () => tap('UP')); await expectEvents('', 'foot');
  await tap('RT'); await expectEvents('mousedown:0 mouseup:0', 'foot');
});

test('no page errors', () => {
  assert.deepEqual(errors, []);
});
