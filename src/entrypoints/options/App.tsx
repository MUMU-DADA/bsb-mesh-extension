import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { CAN_CONTRIBUTE } from '../../core/edition';
import { getMessages, resolveLocale } from '../../i18n';
import type { MeshStatusResponse } from '../../messaging/protocol';
import { ask } from '../../messaging/channel';
import { Announcements } from '../../ui/Announcements';
import { UpdateNotice } from '../../ui/UpdateNotice';
import { createDefaultSettings, type ExtensionSettings } from '../../storage/schema';
import { Icon, Mark } from '../../ui/kit';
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

/** The sections in the order of the bar at the top: what one sets most often comes first. */
const ALL_SECTIONS = [
  'general',
  'categories',
  'shortcuts',
  'creators',
  'network',
  'identity',
  'privacy',
  'backup',
  'about',
] as const;

type SectionId = (typeof ALL_SECTIONS)[number];

const SECTIONS = ALL_SECTIONS.filter((id) => CAN_CONTRIBUTE || id !== 'identity');

/** The section the address names (`options.html#network`), or the first one. */
function sectionFromHash(): SectionId {
  const wanted = window.location.hash.replace('#', '');
  return SECTIONS.find((id) => id === wanted) ?? 'general';
}

/**
 * The bar at the top: the sections are the chapters of one progress bar, and the play head stands on
 * the open one. Opening another makes it jump there, the way the extension jumps over a segment.
 */
function Chapters(props: {
  label: string;
  names: Record<SectionId, string>;
  open: SectionId;
  onOpen: (id: SectionId) => void;
}) {
  const nav = useRef<HTMLElement>(null);
  const head = useRef<HTMLElement>(null);
  const { open, names } = props;

  const place = (smooth: boolean) => {
    const item = nav.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!item || !head.current) return;
    head.current.style.transition = smooth ? '' : 'none';
    head.current.style.transform = `translate(${item.offsetLeft + item.offsetWidth / 2}px, ${
      item.offsetTop + item.offsetHeight
    }px)`;
    if (!smooth) void head.current.offsetWidth;
    // (On a narrow window the bar scrolls: the open chapter comes into view.)
    const bar = nav.current!;
    const left = item.offsetLeft - 16;
    const right = item.offsetLeft + item.offsetWidth + 16 - bar.clientWidth;
    if (left < bar.scrollLeft) bar.scrollLeft = left;
    else if (right > bar.scrollLeft) bar.scrollLeft = right;
  };
  const first = useRef(true);
  useLayoutEffect(() => {
    place(!first.current);
    first.current = false;
  }, [open]);
  useLayoutEffect(() => place(false), [names]);
  useEffect(() => {
    const again = () => place(false);
    window.addEventListener('resize', again);
    return () => window.removeEventListener('resize', again);
  }, []);

  return (
    <nav class="nav" aria-label={props.label} ref={nav as never}>
      {SECTIONS.map((id) => (
        <button
          key={id}
          type="button"
          class={`nav-item${open === id ? ' active' : ''}`}
          aria-current={open === id ? 'page' : undefined}
          onClick={() => props.onOpen(id)}
        >
          {names[id]}
        </button>
      ))}
      <i class="nav-head" ref={head as never} aria-hidden="true" />
    </nav>
  );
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
      <header class="top">
        <div class="top-in">
          <div class="brand">
            <Mark size={28} />
            <strong>{t.common.appName}</strong>
            <span>{t.popup.settings}</span>
          </div>
          <Chapters
            label={t.options.title}
            names={t.options.nav}
            open={section}
            onOpen={go}
          />
        </div>
      </header>

      <main class="main">
        <Announcements t={t} />
        {section !== 'about' && <UpdateNotice t={t} onOpen={() => go('about')} />}
        <div class="page" key={section}>
          {section === 'general' && <GeneralSection {...props} />}
          {section === 'categories' && <CategoriesSection {...props} />}
          {section === 'shortcuts' && <ShortcutsSection {...props} />}
          {section === 'creators' && <CreatorsSection {...props} />}
          {section === 'network' && <NetworkSection {...props} />}
          {CAN_CONTRIBUTE && section === 'identity' && <IdentitySection {...props} />}
          {section === 'privacy' && <PrivacySection {...props} />}
          {section === 'backup' && <BackupSection {...props} />}
          {section === 'about' && <AboutSection {...props} />}
        </div>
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
