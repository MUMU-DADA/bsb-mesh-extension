import { render } from 'preact';
import { isEditableEventTarget, matchesKeybind } from '../core/keybinds';
import { PlaybackEngine } from '../core/playback-engine';
import type {
  ActionType,
  DraftSegment,
  MediaContext,
  SegmentCategory,
  SkipSegment,
} from '../core/types';
import type {
  FetchSegmentsResponse,
  SubmitSegmentsResponse,
  VoteSegmentResponse,
} from '../messaging/protocol';
import {
  createDefaultSettings,
  mergeSettingsWithDefaults,
  STORAGE_KEYS,
  type ExtensionSettings,
} from '../storage/schema';
import { clearPlayerControlButtons, syncPlayerControlButtons } from '../ui/player-controls';
import { PLAYER_OVERLAY_CSS } from '../ui/player-overlay.css';
import { PlayerOverlay, type ActiveToastState } from '../ui/PlayerOverlay';
import { clearProgressBarOverlay, renderProgressBarOverlay } from '../ui/progress-overlay';
import { mountShadowHost } from '../ui/shadow-host';
import type { PlayableVideoElement, SiteAdapter } from './adapter';

const OVERLAY_HOST_ID = 'bsb-mesh-overlay-host';
const ALL_ACTIONS: ActionType[] = ['skip', 'mute', 'full', 'poi', 'chapter'];

/**
 * Site-agnostic playback & UI coordinator.
 * Every site entrypoint (Bilibili, YouTube, or any future adapter) simply calls `startSiteSession(adapter)`.
 */
export function startSiteSession(adapter: SiteAdapter): () => void {
  const engine = new PlaybackEngine();

  let settings: ExtensionSettings = createDefaultSettings();
  let media: MediaContext | null = null;
  let loadGeneration = 0;

  let videoEl: PlayableVideoElement | null = null;
  let playerContainer: HTMLElement | null = null;
  let progressHost: HTMLElement | null = null;
  let controlsBar: HTMLElement | null = null;
  let shadowMount: HTMLDivElement | null = null;

  let lockedCategories: SegmentCategory[] = [];
  let sourceNodeName: string | undefined;
  let sourceRttMs: number | undefined;

  let toast: ActiveToastState | null = null;
  let toastTimer: number | null = null;
  let drawerOpen = false;
  let drawerTab: 'segments' | 'submit' = 'segments';
  let drafts: DraftSegment[] = [];
  let pendingMarkStart: number | null = null;
  let prefillStart: number | null = null;
  let prefillEnd: number | null = null;
  let activeChapter: SkipSegment | null = null;

  let lastProgressSignature = '';
  let lastControlsSignature = '';
  let lastDrawerTimeSecond = -1;

  const isSiteEnabled = (): boolean =>
    settings.enabled && (settings.enabledSites[adapter.service] ?? true);

  const clearToastTimer = () => {
    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
      toastTimer = null;
    }
  };

  const setTransientToast = (next: ActiveToastState, autoHideMs?: number) => {
    clearToastTimer();
    toast = next;
    renderOverlay();
    if (autoHideMs && autoHideMs > 0) {
      toastTimer = window.setTimeout(() => {
        if (toast === next) {
          toast = null;
          renderOverlay();
        }
      }, autoHideMs);
    }
  };

  const seekVideo = (seconds: number) => {
    if (!videoEl || !Number.isFinite(seconds)) return;
    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const clamped = duration > 0 ? Math.max(0, Math.min(duration - 0.05, seconds)) : Math.max(0, seconds);
    videoEl.currentTime = clamped;
  };

  const handleUndoSkip = (uuid: string) => {
    const start = engine.undoSkip(uuid);
    if (start !== null) {
      seekVideo(start);
    }
    clearToastTimer();
    toast = null;
    renderOverlay();
  };

  const handleManualSkip = (uuid: string) => {
    const res = engine.triggerManualSkip(uuid);
    if (!res) return;
    seekVideo(res.targetTime);
    const saved = Math.max(0, res.segment.segment[1] - res.segment.segment[0]);
    void browser.runtime.sendMessage({
      type: 'RECORD_LOCAL_SKIP',
      savedSeconds: saved,
      uuid: res.segment.UUID,
    });
    setTransientToast({ kind: 'auto_skipped', segment: res.segment }, settings.noticeDurationMs);
  };

  const handleUnmute = () => {
    if (engine.overrideUnmute() && videoEl) {
      videoEl.muted = false;
    }
    if (toast?.kind === 'muted') {
      toast = null;
    }
    renderOverlay();
  };

  const handleVote = async (
    uuid: string,
    voteType: 'up' | 'down' | 'undo',
  ): Promise<{ ok: boolean; error?: string }> => {
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'VOTE_SEGMENT',
        service: adapter.service,
        uuid,
        voteType,
      })) as VoteSegmentResponse;
      return { ok: res.ok, error: res.error };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleSubmitDrafts = async (): Promise<{ ok: boolean; count?: number; error?: string }> => {
    if (!media || drafts.length === 0) {
      return { ok: false, error: 'No draft segments queued' };
    }
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    try {
      const res = (await browser.runtime.sendMessage({
        type: 'SUBMIT_SEGMENTS',
        service: adapter.service,
        videoId: media.videoId,
        cid: adapter.usesCid ? media.cid : undefined,
        usesCid: adapter.usesCid,
        videoDuration: duration,
        segments: drafts.map((d) => ({
          segment: [d.start, d.end] as [number, number],
          category: d.category,
          actionType: d.actionType,
          description: d.description,
        })),
      })) as SubmitSegmentsResponse;

      if (!res.ok) {
        return { ok: false, error: res.error };
      }
      const count = res.eventIds.length || drafts.length;
      drafts = [];
      pendingMarkStart = null;
      syncProgressBar(true);
      await loadSegmentsForCurrentMedia(true);
      return { ok: true, count };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleToggleMark = () => {
    if (!videoEl || !media) return;
    const nowTime = Math.max(0, videoEl.currentTime);
    if (pendingMarkStart === null) {
      pendingMarkStart = nowTime;
      prefillStart = nowTime;
      setTransientToast(
        { kind: 'info', message: `bsb-mesh: start marked at ${nowTime.toFixed(1)}s` },
        2_500,
      );
    } else {
      const lo = Math.min(pendingMarkStart, nowTime);
      const hi = Math.max(pendingMarkStart, nowTime);
      pendingMarkStart = null;
      prefillStart = lo;
      prefillEnd = hi;
      drawerTab = 'submit';
      drawerOpen = true;
      renderOverlay();
    }
    syncControls(true);
    syncProgressBar(true);
  };

  const handleTogglePanel = () => {
    drawerOpen = !drawerOpen;
    if (drawerOpen) {
      drawerTab = 'segments';
    }
    renderOverlay();
  };

  const ensureOverlayMount = () => {
    const nextContainer = adapter.findPlayerContainer(document);
    if (!nextContainer) {
      return;
    }
    if (nextContainer !== playerContainer || !shadowMount?.isConnected) {
      if (playerContainer && playerContainer !== nextContainer) {
        playerContainer.querySelector(`#${OVERLAY_HOST_ID}`)?.remove();
      }
      playerContainer = nextContainer;
      const pos = window.getComputedStyle(playerContainer).position;
      if (pos === 'static') {
        playerContainer.style.position = 'relative';
      }
      const mounted = mountShadowHost(playerContainer, OVERLAY_HOST_ID, PLAYER_OVERLAY_CSS);
      shadowMount = mounted.mountPoint;
    }
  };

  const renderOverlay = () => {
    if (!isSiteEnabled() || !media) {
      if (shadowMount) {
        render(null, shadowMount);
      }
      return;
    }
    ensureOverlayMount();
    if (!shadowMount) return;

    const currentTime = videoEl && Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;

    render(
      <PlayerOverlay
        locale={settings.locale}
        service={adapter.service}
        siteCategories={adapter.defaultCategories}
        videoDuration={duration}
        currentTime={currentTime}
        segments={engine.getVisibleSegments()}
        fullLabels={engine.getFullVideoLabels()}
        primaryPoi={engine.getPrimaryPoi()}
        activeChapter={activeChapter}
        lockedCategories={lockedCategories}
        sourceNodeName={sourceNodeName}
        sourceRttMs={sourceRttMs}
        toast={toast}
        drawerOpen={drawerOpen}
        initialTab={drawerTab}
        drafts={drafts}
        prefillStart={prefillStart}
        prefillEnd={prefillEnd}
        showFullLabels={settings.showFullVideoLabels}
        onCloseToast={() => {
          if (toast?.kind === 'manual_prompt' && toast.segment) {
            engine.dismissManualPrompt(toast.segment.UUID);
          }
          clearToastTimer();
          toast = null;
          renderOverlay();
        }}
        onUndoSkip={handleUndoSkip}
        onManualSkip={handleManualSkip}
        onUnmute={handleUnmute}
        onSeekTo={seekVideo}
        onVote={handleVote}
        onRefreshSegments={() => void loadSegmentsForCurrentMedia(true)}
        onCloseDrawer={() => {
          drawerOpen = false;
          renderOverlay();
        }}
        onAddDraft={(draft) => {
          drafts = [...drafts, draft];
          syncProgressBar(true);
          renderOverlay();
        }}
        onRemoveDraft={(id) => {
          drafts = drafts.filter((d) => d.id !== id);
          syncProgressBar(true);
          renderOverlay();
        }}
        onSubmitDrafts={handleSubmitDrafts}
      />,
      shadowMount,
    );
  };

  const syncProgressBar = (force = false) => {
    const nextHost = adapter.findProgressBarHost(document);
    if (progressHost && progressHost !== nextHost) {
      clearProgressBarOverlay(progressHost);
    }
    progressHost = nextHost;

    const isAd = adapter.isAdPlaying(document);
    const enabled = isSiteEnabled() && settings.showProgressBarSegments && Boolean(media) && !isAd;
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const currentTime = videoEl && Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
    const visible = engine.getVisibleSegments();

    const sig = `${enabled}|${isAd ? 1 : 0}|${Math.round(duration * 10)}|${visible.length}|${drafts.length}|${pendingMarkStart !== null ? Math.round(currentTime) : 'n'}|${progressHost ? 1 : 0}`;
    if (!force && sig === lastProgressSignature) {
      return;
    }
    lastProgressSignature = sig;

    renderProgressBarOverlay(
      progressHost,
      duration,
      visible,
      drafts,
      pendingMarkStart,
      currentTime,
      enabled,
    );
  };

  const syncControls = (force = false) => {
    const nextBar = adapter.findControlsBar(document);
    if (controlsBar && controlsBar !== nextBar) {
      clearPlayerControlButtons(controlsBar);
    }
    controlsBar = nextBar;
    const enabled = isSiteEnabled() && settings.showPlayerButtons && Boolean(media);
    const count = engine.getVisibleSegments().length;
    const sig = `${enabled}|${count}|${pendingMarkStart !== null ? 1 : 0}|${controlsBar ? 1 : 0}`;
    if (!force && sig === lastControlsSignature) {
      return;
    }
    lastControlsSignature = sig;

    syncPlayerControlButtons(controlsBar, count, pendingMarkStart !== null, enabled, {
      onTogglePanel: handleTogglePanel,
      onToggleMark: handleToggleMark,
    });
  };

  const onVideoSeeked = () => {
    if (videoEl && Number.isFinite(videoEl.currentTime)) {
      engine.onSeek(videoEl.currentTime);
    }
  };

  const onVideoMetadata = () => {
    syncProgressBar(true);
    if (drawerOpen) {
      renderOverlay();
    }
  };

  const bindVideoElement = () => {
    const nextVideo = adapter.findVideoElement(document);
    if (nextVideo === videoEl) return;
    if (videoEl) {
      videoEl.removeEventListener('seeked', onVideoSeeked);
      videoEl.removeEventListener('loadedmetadata', onVideoMetadata);
      videoEl.removeEventListener('durationchange', onVideoMetadata);
    }
    videoEl = nextVideo;
    if (videoEl) {
      videoEl.addEventListener('seeked', onVideoSeeked);
      videoEl.addEventListener('loadedmetadata', onVideoMetadata);
      videoEl.addEventListener('durationchange', onVideoMetadata);
      syncProgressBar(true);
    }
  };

  const loadSegmentsForCurrentMedia = async (forceRefresh = false) => {
    const target = media;
    const gen = loadGeneration;
    if (!target || !isSiteEnabled()) {
      engine.setSegments([], settings.categoryBehaviors);
      lockedCategories = [];
      syncProgressBar(true);
      syncControls(true);
      renderOverlay();
      return;
    }

    try {
      const res = (await browser.runtime.sendMessage({
        type: 'FETCH_SEGMENTS',
        service: adapter.service,
        videoId: target.videoId,
        cid: target.cid,
        usesCid: adapter.usesCid,
        categories: [...adapter.defaultCategories],
        actionTypes: ALL_ACTIONS,
        forceRefresh,
      })) as FetchSegmentsResponse;

      if (gen !== loadGeneration) {
        return; // Discarded because user navigated to another video.
      }

      if (res.ok) {
        sourceNodeName = res.nodeName;
        sourceRttMs = res.rttMs;
        lockedCategories = res.lockedCategories ?? [];
        engine.setSegments(res.segments, settings.categoryBehaviors);
      } else {
        engine.setSegments([], settings.categoryBehaviors);
        lockedCategories = [];
      }
      syncProgressBar(true);
      syncControls(true);
      renderOverlay();
    } catch {
      // Extension context may be reloading during development.
    }
  };

  const refreshMediaContext = async () => {
    let url: URL;
    try {
      url = new URL(window.location.href);
    } catch {
      return;
    }
    const base = adapter.extractMediaContext(url, document);
    const baseKey = base ? `${base.videoId}|${base.partIndex ?? ''}|${base.cid ?? ''}` : '';
    const prevKey = media ? `${media.videoId}|${media.partIndex ?? ''}|${media.cid ?? ''}` : '';

    if (!base) {
      if (media !== null) {
        loadGeneration += 1;
        media = null;
        drafts = [];
        pendingMarkStart = null;
        drawerOpen = false;
        toast = null;
        clearToastTimer();
        engine.setSegments([], settings.categoryBehaviors);
        syncProgressBar(true);
        syncControls(true);
        renderOverlay();
      }
      return;
    }

    if (baseKey === prevKey && (!adapter.usesCid || media?.cid)) {
      return;
    }

    loadGeneration += 1;
    const gen = loadGeneration;
    media = base;
    drafts = [];
    pendingMarkStart = null;
    prefillStart = null;
    prefillEnd = null;
    activeChapter = null;
    toast = null;
    clearToastTimer();
    engine.setSegments([], settings.categoryBehaviors);
    syncProgressBar(true);
    syncControls(true);
    renderOverlay();

    if (adapter.resolveMediaContext) {
      const resolved = await adapter.resolveMediaContext(base, document);
      if (gen !== loadGeneration) return;
      media = resolved;
    }

    await loadSegmentsForCurrentMedia(false);
  };

  const tick = () => {
    if (!media || !isSiteEnabled()) {
      return;
    }
    bindVideoElement();
    syncProgressBar(false);
    syncControls(false);

    if (!videoEl || !Number.isFinite(videoEl.currentTime)) {
      return;
    }

    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const isAd = adapter.isAdPlaying(document);
    const result = engine.tick(videoEl.currentTime, {
      isAdPlaying: isAd,
      currentlyMuted: Boolean(videoEl.muted),
      videoDuration: duration,
    });

    let needsOverlayRender = false;

    if (result.seekTo !== undefined) {
      seekVideo(result.seekTo);
    }

    if (result.autoSkipped) {
      const saved = Math.max(0, result.autoSkipped.segment[1] - result.autoSkipped.segment[0]);
      void browser.runtime.sendMessage({
        type: 'RECORD_LOCAL_SKIP',
        savedSeconds: saved,
        uuid: result.autoSkipped.UUID,
      });
      setTransientToast(
        { kind: 'auto_skipped', segment: result.autoSkipped },
        settings.noticeDurationMs,
      );
      return;
    }

    if (result.desiredMuted !== undefined) {
      videoEl.muted = result.desiredMuted;
    }

    if (result.activeMute) {
      if (toast?.kind !== 'muted' || toast.segment?.UUID !== result.activeMute.UUID) {
        clearToastTimer();
        toast = { kind: 'muted', segment: result.activeMute };
        needsOverlayRender = true;
      }
    } else if (toast?.kind === 'muted') {
      toast = null;
      needsOverlayRender = true;
    }

    if (result.manualPrompt && !result.activeMute) {
      if (toast?.kind !== 'manual_prompt' || toast.segment?.UUID !== result.manualPrompt.UUID) {
        clearToastTimer();
        toast = { kind: 'manual_prompt', segment: result.manualPrompt };
        needsOverlayRender = true;
      }
    } else if (toast?.kind === 'manual_prompt') {
      toast = null;
      needsOverlayRender = true;
    }

    if (result.activeChapter?.UUID !== activeChapter?.UUID) {
      activeChapter = result.activeChapter;
      needsOverlayRender = true;
    }

    if (drawerOpen) {
      const curSec = Math.floor(videoEl.currentTime);
      if (curSec !== lastDrawerTimeSecond) {
        lastDrawerTimeSecond = curSec;
        needsOverlayRender = true;
      }
    }

    if (needsOverlayRender) {
      renderOverlay();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!media || !isSiteEnabled() || isEditableEventTarget(event.target)) {
      return;
    }
    const kb = settings.keybinds;

    if (matchesKeybind(event, kb.togglePanel)) {
      event.preventDefault();
      handleTogglePanel();
      return;
    }
    if (matchesKeybind(event, kb.toggleMark)) {
      event.preventDefault();
      handleToggleMark();
      return;
    }
    if (matchesKeybind(event, kb.undoSkip)) {
      const last = engine.getLastAutoSkipped();
      if (last && toast?.kind === 'auto_skipped') {
        event.preventDefault();
        handleUndoSkip(last.UUID);
      }
      return;
    }
    if (matchesKeybind(event, kb.skipOrPoi)) {
      if (toast?.kind === 'manual_prompt' && toast.segment) {
        event.preventDefault();
        handleManualSkip(toast.segment.UUID);
        return;
      }
      const poi = engine.getPrimaryPoi();
      if (poi && videoEl && Math.abs(videoEl.currentTime - poi.segment[0]) > 4) {
        event.preventDefault();
        seekVideo(poi.segment[0]);
      }
    }
  };

  const onStorageChanged = (
    changes: Record<string, { newValue?: unknown }>,
    areaName: string,
  ) => {
    if (areaName !== 'local' || !changes[STORAGE_KEYS.SETTINGS]) {
      return;
    }
    const raw = changes[STORAGE_KEYS.SETTINGS]?.newValue as Partial<ExtensionSettings> | undefined;
    settings = mergeSettingsWithDefaults(raw);
    engine.updateBehaviors(settings.categoryBehaviors);
    syncProgressBar(true);
    syncControls(true);
    renderOverlay();
  };

  // Bootstrap settings & start observing.
  void (async () => {
    try {
      const stored = (await browser.runtime.sendMessage({
        type: 'GET_SETTINGS',
      })) as ExtensionSettings | undefined;
      settings = mergeSettingsWithDefaults(stored);
      engine.updateBehaviors(settings.categoryBehaviors);
    } catch {
      settings = createDefaultSettings();
    }
    await refreshMediaContext();
  })();

  const stopNavigation = adapter.observeNavigation(() => {
    void refreshMediaContext();
  });
  const tickTimer = window.setInterval(tick, 120);
  window.addEventListener('keydown', onKeyDown, true);
  browser.storage.onChanged.addListener(onStorageChanged);

  return () => {
    stopNavigation();
    window.clearInterval(tickTimer);
    clearToastTimer();
    window.removeEventListener('keydown', onKeyDown, true);
    browser.storage.onChanged.removeListener(onStorageChanged);
    if (videoEl) {
      videoEl.removeEventListener('seeked', onVideoSeeked);
      videoEl.removeEventListener('loadedmetadata', onVideoMetadata);
      videoEl.removeEventListener('durationchange', onVideoMetadata);
    }
    clearProgressBarOverlay(progressHost);
    clearPlayerControlButtons(controlsBar);
    playerContainer?.querySelector(`#${OVERLAY_HOST_ID}`)?.remove();
  };
}
