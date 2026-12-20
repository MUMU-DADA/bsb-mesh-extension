import { useEffect, useState } from 'preact/hooks';
import { formatTime, getCategoryColor } from '../../core/categories';
import type { SegmentCategory } from '../../core/types';
import { formatDuration, getMessages, resolveLocale } from '../../i18n';
import type {
  MeshStatusResponse,
  TabSegmentSummary,
  TabVideoStateResponse,
} from '../../messaging/protocol';
import { ask, askTab } from '../../messaging/channel';
import { Announcements } from '../../ui/Announcements';
import { AvatarImage } from '../../ui/AvatarImage';
import { isMainNetwork } from '../../core/networks';
import { createDefaultSettings, type ExtensionSettings } from '../../storage/schema';
import { Icon, Mark, Switch } from '../../ui/kit';
import { summarizeNetwork } from '../../ui/node-state';

type TabAction = 'open_panel' | 'toggle_mark' | 'refresh_segments' | 'toggle_whitelist';

/** Opens the settings page at one of its sections and closes the popup. */
function openSettings(section?: string): void {
  const url = browser.runtime.getURL(`/options.html${section ? `#${section}` : ''}`);
  void browser.tabs.create({ url });
  window.close();
}

/**
 * The video as one bar: every segment where it sits, in the colour of its category. Whole-video
 * labels have no place on a bar and are named below it; a highlight is a point, drawn as a dot.
 */
function Timeline(props: {
  segments: TabSegmentSummary[];
  duration: number;
  colors: ExtensionSettings['categoryColors'];
}) {
  const { duration } = props;
  if (!(duration > 0)) return null;
  const spans = props.segments.filter((s) => s.actionType !== 'full' && s.actionType !== 'chapter');
  if (spans.length === 0) return null;
  const pct = (seconds: number) => `${Math.max(0, Math.min(100, (seconds / duration) * 100))}%`;
  return (
    <div class="timeline" aria-hidden="true">
      {spans.map((seg, i) =>
        seg.actionType === 'poi' ? (
          <i
            key={i}
            class="tl-point"
            style={{ left: pct(seg.start), background: getCategoryColor(seg.category, props.colors) }}
          />
        ) : (
          <i
            key={i}
            class="tl-span"
            style={{
              left: pct(seg.start),
              width: `max(3px, ${((seg.end - seg.start) / duration) * 100}%)`,
              background: getCategoryColor(seg.category, props.colors),
            }}
          />
        ),
      )}
    </div>
  );
}

export function App() {
  const [settings, setSettings] = useState<ExtensionSettings>(createDefaultSettings());
  const [status, setStatus] = useState<MeshStatusResponse | null>(null);
  const [tabState, setTabState] = useState<TabVideoStateResponse | null>(null);
  const [activeTabId, setActiveTabId] = useState<number | null>(null);
  const [ready, setReady] = useState(false);
  const [reloading, setReloading] = useState(false);
  const t = getMessages(settings.locale);

  const loadActiveTabState = async () => {
    try {
      const tabs = await browser.tabs.query({ active: true, currentWindow: true });
      const tabId = tabs[0]?.id;
      if (typeof tabId !== 'number') {
        setActiveTabId(null);
        setTabState(null);
        return;
      }
      setActiveTabId(tabId);
      const resp = (await askTab(tabId, {
        type: 'GET_TAB_STATE',
      })) as TabVideoStateResponse | undefined;
      setTabState(resp?.active ? resp : null);
    } catch {
      // No content script in this tab: not a video page.
      setTabState(null);
    }
  };

  const loadAll = async () => {
    try {
      const [s, st] = await Promise.all([
        ask({ type: 'GET_SETTINGS' }) as Promise<ExtensionSettings>,
        ask({ type: 'GET_MESH_STATUS' }) as Promise<MeshStatusResponse>,
      ]);
      if (s) setSettings(s);
      if (st) setStatus(st);
    } catch {
      // The worker is still starting; the popup shows what it has.
    }
  };

  useEffect(() => {
    void Promise.all([loadAll(), loadActiveTabState()]).finally(() => setReady(true));
  }, []);

  useEffect(() => {
    document.documentElement.lang = resolveLocale(settings.locale);
  }, [settings.locale]);

  const updateSettings = async (patch: Partial<ExtensionSettings>) => {
    const next = (await ask({
      type: 'SAVE_SETTINGS',
      patch,
    })) as ExtensionSettings;
    setSettings(next);
  };

  const sendTabAction = async (action: TabAction) => {
    if (activeTabId === null) return;
    try {
      await askTab(activeTabId, { type: 'TAB_ACTION', action });
      if (action === 'open_panel' || action === 'toggle_mark') {
        // Both happen in the player: get out of its way.
        window.close();
        return;
      }
      if (action === 'refresh_segments') {
        setReloading(true);
        // The page answers at once and loads in the background; look again when it has.
        await new Promise((resolve) => window.setTimeout(resolve, 900));
        setReloading(false);
      }
      await loadActiveTabState();
      if (action === 'toggle_whitelist') await loadAll();
    } catch {
      // The tab went elsewhere meanwhile.
      setReloading(false);
    }
  };

  if (!ready) {
    return <main class="popup loading" />;
  }

  const siteName = (service: string | undefined) =>
    service ? (t.common.siteNames[service] ?? service) : '';
  const siteOff = tabState?.service ? settings.enabledSites[tabState.service] === false : false;
  const segments = tabState?.segments ?? [];
  const wholeVideo = segments.filter((s) => s.actionType === 'full');
  const count = tabState?.segmentCount ?? 0;
  const skipped = tabState?.autoSkippedSeconds ?? 0;
  // The categories on the bar, each once, in the order they first appear.
  const legend = [
    ...new Set(
      segments
        .filter((s) => s.actionType !== 'full' && s.actionType !== 'chapter')
        .map((s) => s.category),
    ),
  ].slice(0, 6) as SegmentCategory[];
  const net = summarizeNetwork(status?.nodes ?? [], settings);
  const netText =
    net.kind === 'ready'
      ? t.popup.netReady(net.ready)
      : net.kind === 'down'
        ? t.popup.netDown
        : net.kind === 'needsAccess'
          ? t.popup.netNeedsAccess
          : t.popup.netNone;
  const netTone = net.kind === 'ready' ? 'good' : net.kind === 'down' ? 'bad' : 'warn';
  const swatch = (category: SegmentCategory) => ({
    background: getCategoryColor(category, settings.categoryColors),
  });

  return (
    <main class={`popup${settings.enabled ? '' : ' is-paused'}`}>
      <header class="head">
        <Mark size={28} />
        <div class="head-text">
          <h1>{t.common.appName}</h1>
          <p>{settings.enabled ? t.common.tagline : t.popup.paused}</p>
        </div>
        <Switch
          checked={settings.enabled}
          label={t.popup.masterSwitch}
          onChange={(enabled) => void updateSettings({ enabled })}
        />
      </header>

      <Announcements t={t} compact />

      {!settings.enabled ? (
        <section class="card empty">
          <span class="empty-ico">
            <Icon name="pause" size={20} />
          </span>
          <h2>{t.popup.paused}</h2>
          <p>{t.popup.pausedHint}</p>
        </section>
      ) : !tabState ? (
        <section class="card empty">
          <span class="empty-ico">
            <Icon name="video" size={20} />
          </span>
          <h2>{t.popup.noVideoTitle}</h2>
          <p>{t.popup.noVideoHint}</p>
        </section>
      ) : siteOff ? (
        <section class="card empty">
          <span class="empty-ico">
            <Icon name="pause" size={20} />
          </span>
          <h2>{t.popup.siteOff(siteName(tabState.service))}</h2>
          <p>
            <button type="button" class="btn small" onClick={() => openSettings('general')}>
              {t.popup.settings}
            </button>
          </p>
        </section>
      ) : (
        <section class="card video">
          <div class="card-label">
            <span>{t.popup.thisVideo}</span>
            <span class="tag">{siteName(tabState.service)}</span>
          </div>

          {count > 0 ? (
            <>
              <div class="video-sum">
                <strong>{t.popup.segmentCount(count)}</strong>
                {skipped >= 1 && <span>{t.popup.autoSkips(formatTime(skipped))}</span>}
              </div>
              <Timeline
                segments={segments}
                duration={tabState.durationSeconds ?? 0}
                colors={settings.categoryColors}
              />
              {(legend.length > 0 || wholeVideo.length > 0) && (
                <ul class="legend">
                  {wholeVideo.map((seg) => (
                    <li key={`full-${seg.category}`}>
                      <i style={swatch(seg.category)} />
                      {t.popup.wholeVideo(t.categories[seg.category]?.name ?? seg.category)}
                    </li>
                  ))}
                  {legend.map((category) => (
                    <li key={category}>
                      <i style={swatch(category)} />
                      {t.categories[category]?.name ?? category}
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <div class="video-none">
              <strong>{t.popup.noSegments}</strong>
              <span>{t.popup.noSegmentsHint}</span>
            </div>
          )}

          {tabState.channelId && (
            <div class="creator">
              <span class="creator-name" title={tabState.channelName || tabState.channelId}>
                <Icon name="user" />
                <span>{tabState.channelName || tabState.channelId}</span>
              </span>
              <label class="creator-keep" title={t.popup.keepCreatorLong}>
                {t.popup.keepCreator}
                <Switch
                  small
                  checked={Boolean(tabState.channelWhitelisted)}
                  label={t.popup.keepCreatorLong}
                  onChange={() => void sendTabAction('toggle_whitelist')}
                />
              </label>
            </div>
          )}

          <div class="actions">
            <button type="button" class="btn" onClick={() => void sendTabAction('open_panel')}>
              <Icon name="list" />
              {t.popup.openPanel}
            </button>
            <button
              type="button"
              class={`btn${tabState.isMarking ? ' primary' : ''}`}
              onClick={() => void sendTabAction('toggle_mark')}
            >
              <Icon name="bracket" />
              {tabState.isMarking ? t.popup.markFinish : t.popup.mark}
            </button>
            <button
              type="button"
              class={`btn icon-only${reloading ? ' spinning' : ''}`}
              title={t.popup.reload}
              aria-label={t.popup.reload}
              disabled={reloading}
              onClick={() => void sendTabAction('refresh_segments')}
            >
              <Icon name="refresh" />
            </button>
          </div>
        </section>
      )}

      <section class="stats">
        <div class="stat">
          <strong>{(status?.localStats.totalSkips ?? 0).toLocaleString()}</strong>
          <span>{t.popup.statSkips}</span>
        </div>
        <div class="stat">
          <strong>{formatDuration(t, status?.localStats.totalSavedSeconds ?? 0)}</strong>
          <span>{t.popup.statSaved}</span>
        </div>
      </section>

      <footer class="foot">
        <button type="button" class="foot-row" onClick={() => openSettings('network')}>
          <i class={`dot ${netTone}`} />
          <span>{netText}</span>
          {!isMainNetwork(settings.activeNetwork.networkId) && (
            <span class="net-name" title={t.popup.networkIs(settings.activeNetwork.name)}>
              {settings.activeNetwork.name}
            </span>
          )}
          <Icon name="chevron" />
        </button>
        <div class="foot-bar">
          <button
            type="button"
            class="who"
            title={status?.keyId}
            onClick={() => openSettings('identity')}
          >
            {status?.avatar ? (
              <AvatarImage avatar={status.avatar} size={20} round />
            ) : (
              <Icon name="user" />
            )}
            <span>{status?.displayName ?? ''}</span>
          </button>
          <button type="button" class="btn quiet small" onClick={() => openSettings()}>
            <Icon name="sliders" />
            {t.popup.settings}
          </button>
        </div>
      </footer>
    </main>
  );
}
