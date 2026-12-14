export interface KeybindConfig {
  skipOrPoi: string;
  undoSkip: string;
  toggleMark: string;
  togglePanel: string;
  /** Optional global frame-step backward shortcut (empty string = disabled by default). */
  stepFrameBack: string;
  /** Optional global frame-step forward shortcut (empty string = disabled by default). */
  stepFrameForward: string;
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  skipOrPoi: 'Enter',
  undoSkip: 'Backspace',
  toggleMark: ';',
  togglePanel: "'",
  stepFrameBack: '',
  stepFrameForward: '',
};

const MODIFIER_KEYS = new Set(['Control', 'Alt', 'Shift', 'Meta']);

/**
 * Returns true if the event target is an editable text input where shortcuts
 * must never hijack typing (comments, search boxes, extension forms).
 */
export function isEditableEventTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') {
    return false;
  }
  const el = target as HTMLElement;
  const tag = el.tagName?.toUpperCase();
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') {
    return true;
  }
  if (el.isContentEditable) {
    return true;
  }
  return false;
}

/**
 * Converts a live KeyboardEvent into a canonical shortcut string such as
 * `"Enter"`, `";"`, `"Alt+,"`, `"Shift+ArrowLeft"`, or `null` for bare modifier presses.
 */
export function eventToKeybindString(event: KeyboardEvent): string | null {
  if (MODIFIER_KEYS.has(event.key)) {
    return null;
  }
  const parts: string[] = [];
  if (event.ctrlKey) parts.push('Ctrl');
  if (event.altKey) parts.push('Alt');
  if (event.metaKey) parts.push('Meta');
  // Only include Shift when paired with another modifier or a named/letter key
  // (e.g. typing `;` or `?` shouldn't needlessly prefix Shift on shifted punctuation).
  if (event.shiftKey && (parts.length > 0 || event.key.length > 1 || /^[a-zA-Z]$/.test(event.key))) {
    parts.push('Shift');
  }
  const key = event.key === ' ' ? 'Space' : event.key.length === 1 ? event.key : event.key;
  parts.push(key);
  return parts.join('+');
}

export function matchesKeybind(event: KeyboardEvent, binding: string): boolean {
  const trimmed = binding.trim();
  if (!trimmed) return false;

  const rawParts = trimmed.split('+');
  // Preserve literal '+' key (e.g. "Alt++" or "+").
  const keyPart = trimmed.endsWith('+') ? '+' : (rawParts.pop() ?? '');
  const modSet = new Set(rawParts.map((m) => m.toLowerCase()));

  const needCtrl = modSet.has('ctrl') || modSet.has('control');
  const needAlt = modSet.has('alt');
  const needMeta = modSet.has('meta') || modSet.has('cmd');
  const needShift = modSet.has('shift');

  if (event.ctrlKey !== needCtrl || event.altKey !== needAlt || event.metaKey !== needMeta) {
    return false;
  }
  if (needShift && !event.shiftKey) {
    return false;
  }
  if (!needShift && event.shiftKey && (keyPart.length > 1 || /^[a-zA-Z]$/.test(keyPart))) {
    return false;
  }

  const eventKey = event.key === ' ' ? 'Space' : event.key;
  return eventKey.toLowerCase() === keyPart.toLowerCase();
}
