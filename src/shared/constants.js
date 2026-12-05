// Constants shared by the popup and the isolated-world bridge (bridge.js).
//
// NOTE: src/page/inject.js runs in the page's own JS world and cannot load
// this file. It keeps its own copies of GPK_MSG and the mode labels; keep
// them in sync when changing them here.

/* exported GPK_MSG, GPK_STORAGE, GPK_STATUS_REQUEST, GPK_BUTTONS, GPK_MODES, GPK_STICK_MODES */

// Tag on every window.postMessage between bridge.js and inject.js.
const GPK_MSG = '__gamepadKeymapper__';

// chrome.storage.sync keys.
const GPK_STORAGE = {
  settings: 'gpkSettings',
  sites: 'gpkSites', // array of enabled hostnames ('file://' for local files)
};

// chrome.runtime message the popup sends to ask a tab for its status.
const GPK_STATUS_REQUEST = 'gpk-status';

// Standard Gamepad API button layout (Xbox names / PlayStation names).
const GPK_BUTTONS = [
  { i: 0, name: 'A / ✕' },
  { i: 1, name: 'B / ◯' },
  { i: 2, name: 'X / ▢' },
  { i: 3, name: 'Y / △' },
  { i: 4, name: 'LB / L1' },
  { i: 5, name: 'RB / R1' },
  { i: 6, name: 'LT / L2' },
  { i: 7, name: 'RT / R2' },
  { i: 8, name: 'View / Touchpad' },
  { i: 9, name: 'Menu / Options' },
  { i: 10, name: 'L3 (left stick click)' },
  { i: 11, name: 'R3 (right stick click)' },
  { i: 12, name: 'D-pad ↑' },
  { i: 13, name: 'D-pad ↓' },
  { i: 14, name: 'D-pad ←' },
  { i: 15, name: 'D-pad →' },
  { i: 16, name: 'Guide / PS' },
];

const GPK_MODES = [
  { id: 'foot', label: '🚶 On foot' },
  { id: 'vehicle', label: '🚗 Vehicle' },
  { id: 'aircraft', label: '✈️ Aircraft' },
];

const GPK_STICK_MODES = [
  { id: 'wasd', label: 'W A S D (move)' },
  { id: 'vehicle', label: 'A/D steer · Shift/Ctrl lean' },
  { id: 'aircraft', label: 'Numpad 4/6 roll · 8/5 pitch' },
  { id: 'arrows', label: 'Arrow keys' },
  { id: 'mouse', label: 'Mouse (camera)' },
  { id: 'none', label: 'Nothing' },
];
