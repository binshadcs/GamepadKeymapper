// Default settings and helpers shared by the popup and the bridge (bridge.js).

/* exported GPK_DEFAULTS, gpkMerge, gpkHostOf */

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

/**
 * Fill in defaults for missing settings and merge saved per-mode bindings
 * over the console layout.
 * @param {object|null} stored settings from chrome.storage (may be from an older version)
 * @returns {object} a complete settings object
 */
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

/**
 * The key used in the enabled-sites list for a URL.
 * @param {string} url
 * @returns {string} hostname, 'file://' for local files, or '' if invalid
 */
function gpkHostOf(url) {
  try {
    const u = new URL(url);
    if (u.protocol === 'file:') return 'file://';
    return u.hostname || u.origin;
  } catch {
    return '';
  }
}
