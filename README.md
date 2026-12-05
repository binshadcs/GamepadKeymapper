# Gamepad Keymapper

A Chrome / Arc / Edge / Brave extension for playing keyboard-and-mouse-only browser games (like the browser version of GTA V) with an Xbox or PlayStation controller.

It reads your controller through the browser Gamepad API and sends the PC keyboard and mouse input for each action. The default layout matches the **GTA V console controls**: every button does what it does on Xbox or PlayStation.

## Install (developer mode)

1. Open `chrome://extensions` (Arc: `arc://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick this folder (`gta5keymapping`).
4. Pin the extension (Arc: the puzzle icon at the top of the sidebar).

## Use

1. Connect the controller (USB or Bluetooth).
2. Open the game, click the extension icon, and press **Enable here**.
3. Click inside the game once with the real mouse. The browser only allows mouse capture after a real click.
4. Play. A message at the top of the screen shows when the controller is active or when the mode changes.

## Modes

The game uses different controls on foot, in cars and in aircraft, so the extension has three layouts:

| Switch to | How |
|---|---|
| 🚗 Vehicle | Press **Y / △** to enter a vehicle (switches automatically) |
| 🚶 On foot | Press **Y / △** again to exit |
| Any mode | Hold **View / Touchpad** and press D-pad **↑** on foot · **←** vehicle · **→** aircraft |
| Toggle foot ⇄ vehicle | **Guide / PS** button (if your system passes it to the browser) |

Pressing Y away from any vehicle switches modes anyway. Use View + D-pad ↑ to get back on foot.

## Default layout (GTA V console → PC keys)

| Button (Xbox / PS) | 🚶 On foot | 🚗 Vehicle | ✈️ Aircraft |
|---|---|---|---|
| Left stick | Move (W A S D) | Steer (A/D) · lean bike (Shift/Ctrl) | Roll / pitch (Num 4/6 · 8/5) |
| Right stick | Camera (mouse) | Camera (mouse) | Camera (mouse) |
| A / ✕ | Sprint (Shift) | Bicycle sprint (Caps Lock) | Fire (left click) |
| B / ◯ | Reload / melee (R) | Cinematic cam (R) | Cinematic cam (R) |
| X / ▢ | Jump / climb (Space) | — | — |
| Y / △ | Enter vehicle (F) | Exit vehicle (F) | Exit (F) |
| LB / L1 | Weapon wheel (Tab) | Drive-by fire (left click) | Yaw left (A) |
| RB / R1 | Cover (Q) | Handbrake (Space) | Yaw right (D) |
| LT / L2 | Aim (right click) | Brake / reverse (S) | Throttle down (S) |
| RT / R2 | Fire (left click) | Accelerate (W) | Throttle up (W) |
| View / Touchpad | Tap: camera (V) · Hold: interaction menu (M) | same | same |
| Menu / Options | Pause (Esc) | Pause (Esc) | Pause (Esc) |
| L3 | Stealth (Ctrl) | Horn (G) | Landing gear (G) |
| R3 | Look behind (C) | Look behind (C) | Look behind (C) |
| L3 + R3 | Special ability (Caps Lock) | Special ability | Special ability |
| D-pad ↑ | Phone (↑) | Phone (↑) | Phone (↑) |
| D-pad ↓ | Character wheel (Alt) | Character wheel (Alt) | Character wheel (Alt) |
| D-pad ← | — | Radio (.) | — |
| D-pad → | Flashlight (E) | Headlights (H) | VTOL / hook (E) |

**Console extras** (can be turned off in the popup):
- **Weapon wheel:** while holding LB, the D-pad ← / → scrolls weapons in the selected category.
- **Phone:** after D-pad ↑ opens the phone, the D-pad navigates, **A** selects (Enter) and **B** goes back (Backspace). Pressing B on the home screen closes the phone and returns the normal controls.
- **L3 + R3:** press both together within 0.1 s for the special ability.

Every binding can be changed in the popup, separately for each mode. Each button has a **Press** key and an optional **Hold** key. With a Hold key set, a quick tap sends Press and holding sends Hold.

## Troubleshooting

- In the popup, turn on **Show live debug panel on the page** to see live controller state, the current mode and the events being sent.
- `test/manual/index.html` shows every key and mouse event the extension sends. For `file://` pages, turn on **Allow access to file URLs** in the extension's details.
- Simulated input cannot start pointer lock or fullscreen. Click into the game with the real mouse once.

## Project layout

```
manifest.json            extension manifest (MV3)
src/
  shared/
    constants.js         message tag, storage keys, button / mode / stick lists
    settings.js          console layout for each mode (defaults) + merge helpers
  content/
    bridge.js            isolated-world script: passes saved settings to inject.js,
                         answers the popup's diagnostics
  page/
    inject.js            page-world script: reads the controller, sends key and
                         mouse events (modes, tap/hold, combos, phone, iframes)
  popup/
    popup.html/.css/.js  settings UI
    labels.js            readable key names for the bindings list
test/
  manual/index.html      test page: shows every event the extension sends
  e2e/                   automated test (Playwright) of the whole console layout
```

`src/page/inject.js` runs in the page's own JavaScript world (needed to set
`keyCode` on key events), so it cannot load `src/shared/`. It keeps its own
copy of the message tag and mode names. Keep them in sync.

## Development

No build step: the folder is loaded as-is by the browser. Tooling is only for
linting and tests.

```sh
npm install
npx playwright install chromium   # once, for the e2e test
npm run lint                      # ESLint (rules in eslint.config.js)
npm test                          # loads the extension in Chromium with a fake controller
```

Set `CHROME_PATH` to run the tests with a specific Chrome / Chromium binary.
