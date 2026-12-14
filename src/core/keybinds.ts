export interface KeybindConfig {
  skipOrPoi: string;
  undoSkip: string;
  toggleMark: string;
  togglePanel: string;
}

export const DEFAULT_KEYBINDS: KeybindConfig = {
  skipOrPoi: 'Enter',
  undoSkip: 'Backspace',
  toggleMark: ';',
  togglePanel: "'",
};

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

export function matchesKeybind(event: KeyboardEvent, binding: string): boolean {
  if (!binding) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return false;
  }
  return event.key.toLowerCase() === binding.toLowerCase();
}
