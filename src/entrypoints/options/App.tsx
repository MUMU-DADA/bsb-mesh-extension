import { useEffect, useRef, useState } from 'preact/hooks';
import { getMessages, resolveLocale } from '../../i18n';
import type { MeshStatusResponse } from '../../messaging/protocol';
import { ask } from '../../messaging/channel';
import { Announcements } from '../../ui/Announcements';
import { createDefaultSettings, type ExtensionSettings } from '../../storage/schema';
import { Icon, Mark, type IconName } from '../../ui/kit';
import { AboutSection } from './sections/About';
import { BackupSection } from './sections/Backup';
import { CategoriesSection } from './sections/Categories';
import { CreatorsSection } from './sections/Creators';
import { GeneralSection } from './sections/General';
import { IdentitySection } from './sections/Identity';
import { NetworkSection } from './sections/Network';
import { PrivacySection } from './sections/Privacy';
import { ShortcutsSection } from './sections/Shortcuts';
import type { SectionProps } from './sections/shared';

const SECTIONS = [
  { id: 'general', icon: 'sliders' },
  { id: 'categories', icon: 'tags' },
  { id: 'shortcuts', icon: 'keyboard' },
  { id: 'creators', icon: 'heart' },
  { id: 'network', icon: 'nodes' },
  { id: 'identity', icon: 'user' },
  { id: 'privacy', icon: 'shield' },
  { id: 'backup', icon: 'archive' },
  { id: 'about', icon: 'info' },
] as const satisfies readonly { id: string; icon: IconName }[];

type SectionId = (typeof SECTIONS)[number]['id'];

/** The section the address names (`options.html#network`), or the first one. */
function sectionFromHash(): SectionId {
  const wanted = window.location.hash.replace('#', '');
  return SECTIONS.find((s) => s.id === wanted)?.id ?? 'general';
}

export function OptionsApp() {
  const [section, setSection] = useState<SectionId>(sectionFromHash());
  const [settings, setSettings] = useState<ExtensionSettings>(createDefaultSettings());
  const [meshStatus, setMeshStatus] = useState<MeshStatusResponse | null>(null);
  const [ready, setReady] = useState(false);
  const [toast, setToast] = useState<{ ok: boolean; text: string } | null>(null);
  const toastTimer = useRef<number | undefined>(undefined);
  const t = getMessages(settings.locale);

  const notify = (text: string, ok = true) => {
    setToast({ ok, text });
    window.clearTimeout(toastTimer.current);
    // Long enough to be read: a Chinese character takes about as long as two letters.
    const length = [...text].reduce((sum, ch) => sum + (ch > '\u2e7f' ? 2 : 1), 0);
    const reading = Math.min(5_000, 900 + length * 55);
    toastTimer.current = window.setTimeout(
      () => setToast(null),
      Math.max(ok ? 1_800 : 4_500, reading),
    );
  };

  const reload = async () => {
    const [s, st] = await Promise.all([
      ask({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
      ask({ type: 'GET_MESH_STATUS' }) as Promise<MeshStatusResponse>,
    ]);
    if (s) setSettings(s);
    if (st) setMeshStatus(st);
  };

  const save = async (patch: Partial<ExtensionSettings>, silent = false) => {
    const next = (await ask({
      type: 'SAVE_SETTINGS',
      patch,
    })) as ExtensionSettings;
    setSettings(next);
    if (!silent) notify(getMessages(next.locale).common.saved);
    return next;
  };

  useEffect(() => {
    void reload()
      .catch(() => undefined)
      .finally(() => setReady(true));
    const onHash = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    document.documentElement.lang = resolveLocale(settings.locale);
    document.title = t.options.title;
  }, [settings.locale]);

  const go = (id: SectionId) => {
    // (replaceState: the back button should leave the settings, not walk through its sections.)
    window.history.replaceState(null, '', `#${id}`);
    setSection(id);
    window.scrollTo({ top: 0 });
  };

  if (!ready) {
    return <div class="options" />;
  }

  const props: SectionProps = { t, settings, meshStatus, save, reload, notify, setSettings };

  return (
    <div class="options">
      <aside class="side">
        <div class="brand">
          <Mark size={30} />
          <div>
            <strong>{t.common.appName}</strong>
            <span>{t.popup.settings}</span>
          </div>
        </div>
        <nav class="nav" aria-label={t.options.title}>
          {SECTIONS.map((s) => (
            <button
              key={s.id}
              type="button"
              class={`nav-item${section === s.id ? ' active' : ''}`}
              aria-current={section === s.id ? 'page' : undefined}
              onClick={() => go(s.id)}
            >
              <Icon name={s.icon} />
              <span>{t.options.nav[s.id]}</span>
            </button>
          ))}
        </nav>
      </aside>

      <main class="main">
        <Announcements t={t} />
        <h1 class="page-title">{t.options.nav[section]}</h1>
        {section === 'general' && <GeneralSection {...props} />}
        {section === 'categories' && <CategoriesSection {...props} />}
        {section === 'shortcuts' && <ShortcutsSection {...props} />}
        {section === 'creators' && <CreatorsSection {...props} />}
        {section === 'network' && <NetworkSection {...props} />}
        {section === 'identity' && <IdentitySection {...props} />}
        {section === 'privacy' && <PrivacySection {...props} />}
        {section === 'backup' && <BackupSection {...props} />}
        {section === 'about' && <AboutSection {...props} />}
      </main>

      {toast && (
        <div class={`toast ${toast.ok ? 'ok' : 'err'}`} role="status">
          <Icon name={toast.ok ? 'check' : 'warn'} />
          {toast.text}
        </div>
      )}
    </div>
  );
}
