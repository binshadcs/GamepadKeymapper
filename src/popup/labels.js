// Human-readable names for key / mouse bindings (popup only).

/* exported gpkLabel */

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
