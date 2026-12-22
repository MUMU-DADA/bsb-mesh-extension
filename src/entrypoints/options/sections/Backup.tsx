import { useState } from 'preact/hooks';
import { ask } from '../../../messaging/channel';
import { ConfirmDialog } from '../../../ui/Dialog';
import type { ExtensionSettings } from '../../../storage/schema';
import { Icon } from '../../../ui/kit';
import { downloadText, QuietPage, Row, type SectionProps } from './shared';

export function BackupSection({ t, settings, save, reload, notify, setSettings }: SectionProps) {
  const b = t.options.backup;

  const exportSettings = () => {
    downloadText(
      `bsb-mesh-settings-${new Date().toISOString().slice(0, 10)}.json`,
      JSON.stringify(settings, null, 2),
      'application/json',
    );
  };

  const importSettings = async (file: File | undefined) => {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('shape');
      await save(parsed as Partial<ExtensionSettings>);
      await reload();
    } catch {
      notify(b.invalidFile, false);
    }
  };

  const [asking, setAsking] = useState(false);

  const reset = async () => {
    setAsking(false);
    const next = (await ask({
      type: 'RESET_SETTINGS',
    })) as ExtensionSettings;
    setSettings(next);
    await reload();
    notify(t.common.saved);
  };

  return (
    <>
      {asking && (
        <ConfirmDialog
          title={b.reset}
          text={b.resetConfirm}
          confirmLabel={b.resetBtn}
          cancelLabel={t.common.cancel}
          danger
          onClose={() => setAsking(false)}
          onConfirm={() => void reset()}
        />
      )}
      <QuietPage title={t.options.nav.backup} lead={b.lead}>
        <Row label={b.exportSettings} hint={b.exportSettingsHint}>
          <button type="button" class="btn" onClick={exportSettings}>
            <Icon name="download" />
            {b.exportBtn}
          </button>
        </Row>
        <Row label={b.importSettings} hint={b.importSettingsHint}>
          <label class="btn">
            <Icon name="upload" />
            {b.importBtn}
            <input
              type="file"
              accept="application/json,.json"
              hidden
              onChange={(e) => {
                const input = e.target as HTMLInputElement;
                const file = input.files?.[0];
                input.value = '';
                void importSettings(file);
              }}
            />
          </label>
        </Row>
        <Row label={b.reset} hint={b.resetHint}>
          <button type="button" class="btn danger" onClick={() => setAsking(true)}>
            {b.resetBtn}
          </button>
        </Row>
      </QuietPage>
    </>
  );
}
