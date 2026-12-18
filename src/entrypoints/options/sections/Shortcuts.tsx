import { useEffect, useState } from 'preact/hooks';
import { eventToKeybindString, type KeybindConfig } from '../../../core/keybinds';
import { Group, Row, type SectionProps } from './shared';

const ORDER: readonly (keyof KeybindConfig)[] = [
  'skipOrPoi',
  'undoSkip',
  'toggleMark',
  'togglePanel',
  'stepFrameBack',
  'stepFrameForward',
];

export function ShortcutsSection({ t, settings, save }: SectionProps) {
  const s = t.options.shortcuts;
  const [recording, setRecording] = useState<keyof KeybindConfig | null>(null);

  useEffect(() => {
    if (!recording) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        setRecording(null);
        return;
      }
      const combo = eventToKeybindString(e);
      if (!combo) return;
      const target = recording;
      setRecording(null);
      void save({ keybinds: { ...settings.keybinds, [target]: combo } });
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [recording, settings.keybinds]);

  return (
    <>
      <p class="lead">{s.intro}</p>
      <Group>
        {ORDER.map((key) => {
          const value = settings.keybinds[key];
          const active = recording === key;
          return (
            <Row key={key} label={s.labels[key]}>
              {value && !active && (
                <button
                  type="button"
                  class="btn quiet small"
                  onClick={() => void save({ keybinds: { ...settings.keybinds, [key]: '' } })}
                >
                  {s.clear}
                </button>
              )}
              <button
                type="button"
                class={`keycap${active ? ' recording' : ''}${value ? '' : ' unset'}`}
                onClick={() => setRecording(active ? null : key)}
              >
                {active ? s.recording : value || s.unset}
              </button>
            </Row>
          );
        })}
      </Group>
    </>
  );
}
