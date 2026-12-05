// Shared between the popup and the isolated-world bridge content script.

const GPK_MSG = '__gamepadKeymapper__';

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

// GTA V console controls (Xbox / PlayStation), sent as the PC keyboard key
// for the same action. Source: the official default control tables.
//   b = key held while the button is held
//   h = optional "hold" key: tapping sends b, holding (>0.4 s) sends h instead
const GPK_DEFAULTS = {
  enabled: true,
  sensitivity: 14,
  deadzone: 0.15,
  invertY: false,
  triggerThreshold: 0.3,
  showCursor: false,
  debugOverlay: false,
  autoVehicleMode: true, // Y (enter/exit vehicle) switches On foot <-> Vehicle
  consoleExtras: true,   // L3+R3 special ability, phone controls, weapon-wheel D-pad
  profiles: {
    foot: {
      leftStick: 'wasd',
      rightStick: 'mouse',
      b: {
        0: 'ShiftLeft',   // A  sprint (hold) / jog (tap)
        1: 'KeyR',        // B  reload / melee
        2: 'Space',       // X  jump / climb / dodge
        3: 'KeyF',        // Y  enter / exit vehicle
        4: 'Tab',         // LB weapon wheel (hold)
        5: 'KeyQ',        // RB enter / exit cover
        6: 'Mouse2',      // LT aim / lock-on
        7: 'Mouse0',      // RT fire / melee
        8: 'KeyV',        // View tap: change camera
        9: 'Escape',      // Menu: pause
        10: 'ControlLeft', // L3 stealth mode
        11: 'KeyC',       // R3 look behind
        12: 'ArrowUp',    // D-pad ↑ phone
        13: 'AltLeft',    // D-pad ↓ character wheel (hold)
        14: '',           // D-pad ← (weapon wheel: scroll)
        15: 'KeyE',       // D-pad → weapon flashlight (weapon wheel: scroll)
        16: '',
      },
      h: { 8: 'KeyM' },   // View hold: interaction menu
    },
    vehicle: {
      leftStick: 'vehicle',
      rightStick: 'mouse',
      b: {
        0: 'CapsLock',    // A  bicycle sprint
        1: 'KeyR',        // B  cinematic camera
        2: '',            // X
        3: 'KeyF',        // Y  exit vehicle
        4: 'Mouse0',      // LB drive-by fire
        5: 'Space',       // RB handbrake
        6: 'KeyS',        // LT brake / reverse
        7: 'KeyW',        // RT accelerate
        8: 'KeyV',        // View tap: change camera
        9: 'Escape',
        10: 'KeyG',       // L3 horn / siren
        11: 'KeyC',       // R3 look behind
        12: 'ArrowUp',    // D-pad ↑ phone
        13: 'AltLeft',    // D-pad ↓ character wheel
        14: 'Period',     // D-pad ← radio (tap next, hold wheel)
        15: 'KeyH',       // D-pad → headlights (hold: roof)
        16: '',
      },
      h: { 8: 'KeyM' },
    },
    aircraft: {
      leftStick: 'aircraft',
      rightStick: 'mouse',
      b: {
        0: 'Mouse0',      // A  fire mounted weapons
        1: 'KeyR',        // B  cinematic camera
        2: '',            // X
        3: 'KeyF',        // Y  exit
        4: 'KeyA',        // LB yaw left
        5: 'KeyD',        // RB yaw right
        6: 'KeyS',        // LT throttle down
        7: 'KeyW',        // RT throttle up
        8: 'KeyV',        // View tap: change camera
        9: 'Escape',
        10: 'KeyG',       // L3 landing gear
        11: 'KeyC',       // R3 look behind
        12: 'ArrowUp',    // D-pad ↑ phone
        13: 'AltLeft',    // D-pad ↓ character wheel
        14: '',
        15: 'KeyE',       // D-pad → VTOL / hook / magnet
        16: '',
      },
      h: { 8: 'KeyM' },
    },
  },
};

function gpkMerge(stored) {
  const d = JSON.parse(JSON.stringify(GPK_DEFAULTS));
  if (!stored || typeof stored !== 'object') return d;
  const out = { ...d, ...stored, profiles: d.profiles };
  // Settings saved by the old single-layout version have no profiles: keep
  // their global options but use the new console layout.
  delete out.buttons; delete out.leftStick; delete out.rightStick;
  if (stored.profiles && typeof stored.profiles === 'object') {
    for (const m of Object.keys(d.profiles)) {
      const s = stored.profiles[m] || {};
      out.profiles[m] = {
        ...d.profiles[m], ...s,
        b: { ...d.profiles[m].b, ...(s.b || {}) },
        h: { ...d.profiles[m].h, ...(s.h || {}) },
      };
    }
  }
  return out;
}

function gpkHostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return 'file://';
    return u.hostname || u.origin;
  } catch {
    return '';
  }
}

const GPK_LABELS = {
  '': '—',
  Mouse0: 'Left Click',
  Mouse1: 'Middle Click',
  Mouse2: 'Right Click',
  WheelUp: 'Wheel Up',
  WheelDown: 'Wheel Down',
  ShiftLeft: 'L Shift', ShiftRight: 'R Shift',
  ControlLeft: 'L Ctrl', ControlRight: 'R Ctrl',
  AltLeft: 'L Alt', AltRight: 'R Alt',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Escape: 'Esc', CapsLock: 'Caps Lock', Backquote: '`', Minus: '-', Equal: '=',
  BracketLeft: '[', BracketRight: ']', Backslash: '\\',
  Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/',
};

function gpkLabel(binding) {
  if (binding in GPK_LABELS) return GPK_LABELS[binding];
  let m;
  if ((m = /^Key([A-Z])$/.exec(binding))) return m[1];
  if ((m = /^Digit(\d)$/.exec(binding))) return m[1];
  if ((m = /^Numpad(.+)$/.exec(binding))) return 'Num ' + m[1];
  return binding;
}
