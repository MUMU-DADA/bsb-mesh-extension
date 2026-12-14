import { render } from 'preact';
import { FrameRateDetector } from '../core/frame-timing';
import { isEditableEventTarget, matchesKeybind } from '../core/keybinds';
import { makePreviewKey, PlaybackEngine, type PreviewMode } from '../core/playback-engine';
import type {
  ActionType,
  DraftSegment,
  MediaContext,
  SegmentCategory,
  SkipSegment,
} from '../core/types';
import { getMessages } from '../i18n';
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
import {
  PlayerOverlay,
  type ActiveToastState,
  type ProgressHoverState,
} from '../ui/PlayerOverlay';
import {
  clearNetDurationBadge,
  clearProgressBarOverlay,
  renderProgressBarOverlay,
  syncNetDurationBadge,
} from '../ui/progress-overlay';
import { mountShadowHost } from '../ui/shadow-host';
import type {
  PlayableVideoElement,
  SiteAdapter,
  VideoFrameCallbackMetadataLike,
} from './adapter';

const OVERLAY_HOST_ID = 'bsb-mesh-overlay-host';
const ALL_ACTIONS: ActionType[] = ['skip', 'mute', 'full', 'poi', 'chapter'];

/**
 * Site-agnostic playback & player-UI coordinator.
 * Every site entrypoint (Bilibili, YouTube, or any future adapter) simply calls `startSiteSession(adapter)`.
 */
export function startSiteSession(adapter: SiteAdapter): () => void {
  const engine = new PlaybackEngine();
  const fpsDetector = new FrameRateDetector();

  let disposed = false;
  let settings: ExtensionSettings = createDefaultSettings();
  let media: MediaContext | null = null;
  let loadGeneration = 0;

  let videoEl: PlayableVideoElement | null = null;
  let playerContainer: HTMLElement | null = null;
  let progressHost: HTMLElement | null = null;
  let progressHoverTarget: HTMLElement | null = null;
  let durationDisplayEl: HTMLElement | null = null;
  let controlsBar: HTMLElement | null = null;
  let shadowMount: HTMLDivElement | null = null;

  let detectedFps: number | null = null;
  let rVfcHandle: number | null = null;
  let precisionTimerId: number | null = null;
  let precisionTimerTarget: number | null = null;
  let precisionTimerRate = 1;

  let lockedCategories: SegmentCategory[] = [];
  let sourceNodeName: string | undefined;
  let sourceRttMs: number | undefined;

  let toast: ActiveToastState | null = null;
  let toastSeq = 0;
  let toastTotalMs = 0;
  let toastRemainingMs = 0;
  let toastHovered = false;
  let lastCountdownTickAt = 0;

  let hoverTooltip: ProgressHoverState | null = null;
  let drawerOpen = false;
  let drawerTab: 'segments' | 'submit' = 'segments';
  let drafts: DraftSegment[] = [];
  let pendingMarkStart: number | null = null;
  let prefillStart: number | null = null;
  let prefillEnd: number | null = null;
  let activeChapter: SkipSegment | null = null;
  let previewingKey: string | null = null;
  const verifiedPreviewKeys = new Set<string>();

  let lastProgressSignature = '';
  let lastControlsSignature = '';
  let lastNetDurationSignature = '';
  let lastLiveTimeMs = -1;

  const isSiteEnabled = (): boolean =>
    settings.enabled && (settings.enabledSites[adapter.service] ?? true);

  const clearToast = () => {
    toast = null;
    toastTotalMs = 0;
    toastRemainingMs = 0;
    toastHovered = false;
  };

  const setTransientToast = (
    next: Omit<ActiveToastState, 'id' | 'remainingPct'>,
    autoHideMs?: number,
  ) => {
    toastSeq += 1;
    toastHovered = false;
    if (autoHideMs && autoHideMs > 0) {
      toastTotalMs = autoHideMs;
      toastRemainingMs = autoHideMs;
      lastCountdownTickAt = performance.now();
      toast = { ...next, id: toastSeq, remainingPct: 100 };
    } else {
      toastTotalMs = 0;
      toastRemainingMs = 0;
      toast = { ...next, id: toastSeq };
    }
    renderOverlay();
  };

  const seekVideo = (seconds: number) => {
    if (!videoEl || !Number.isFinite(seconds)) return;
    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const clamped =
      duration > 0 ? Math.max(0, Math.min(duration - 0.02, seconds)) : Math.max(0, seconds);
    videoEl.currentTime = clamped;
  };

  const resetActivePreview = () => {
    const restoreMuted = engine.clearPreviewTransition();
    if (restoreMuted !== null && videoEl) {
      videoEl.muted = restoreMuted;
    }
    previewingKey = null;
  };

  /**
   * Frame-accurate seek used when stepping/nudging segment boundaries in the editor.
   * Pauses playback when requested so the user can visually inspect the exact target frame.
   */
  const stepSeekVideo = (seconds: number, pauseForInspect = false) => {
    if (!videoEl || !Number.isFinite(seconds)) return;
    resetActivePreview();
    if (pauseForInspect && !videoEl.paused && typeof videoEl.pause === 'function') {
      videoEl.pause();
    }
    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const clamped =
      duration > 0 ? Math.max(0, Math.min(duration - 0.005, seconds)) : Math.max(0, seconds);
    videoEl.currentTime = clamped;
    engine.onSeek(clamped);
    lastLiveTimeMs = Math.round(clamped * 1000);
    renderOverlay();
  };

  const clearPrecisionTimer = () => {
    if (precisionTimerId !== null) {
      window.clearTimeout(precisionTimerId);
      precisionTimerId = null;
    }
    precisionTimerTarget = null;
  };

  const armPrecisionTimer = (force = false) => {
    if (
      disposed ||
      !media ||
      !isSiteEnabled() ||
      !videoEl ||
      videoEl.paused ||
      !Number.isFinite(videoEl.currentTime) ||
      adapter.isAdPlaying(document)
    ) {
      clearPrecisionTimer();
      return;
    }

    const nextBoundary = engine.getNextActionBoundary(videoEl.currentTime);
    if (nextBoundary === null) {
      clearPrecisionTimer();
      return;
    }

    const rate =
      typeof videoEl.playbackRate === 'number' &&
      Number.isFinite(videoEl.playbackRate) &&
      videoEl.playbackRate > 0
        ? videoEl.playbackRate
        : 1;

    const delayMs = ((nextBoundary - videoEl.currentTime) / rate) * 1000;
    if (delayMs <= 0 || delayMs > 2_500) {
      clearPrecisionTimer();
      return;
    }

    if (
      !force &&
      precisionTimerId !== null &&
      precisionTimerTarget === nextBoundary &&
      Math.abs(precisionTimerRate - rate) < 0.01
    ) {
      return;
    }

    clearPrecisionTimer();
    precisionTimerTarget = nextBoundary;
    precisionTimerRate = rate;
    // Schedule 2ms past the target boundary so currentTime >= start immediately on wakeup.
    precisionTimerId = window.setTimeout(() => {
      precisionTimerId = null;
      precisionTimerTarget = null;
      evaluatePlayback();
    }, Math.max(1, Math.ceil(delayMs) + 2));
  };

  const handleUndoSkip = (uuid: string) => {
    const res = engine.undoSkip(uuid);
    if (res) {
      seekVideo(res.targetTime);
      setTransientToast({ kind: 'unskipped', segment: res.segment }, settings.noticeDurationMs);
    } else {
      clearToast();
      renderOverlay();
    }
  };

  const handleReskip = (uuid: string) => {
    const res = engine.reskip(uuid);
    if (!res) return;
    seekVideo(res.targetTime);
    setTransientToast({ kind: 'auto_skipped', segment: res.segment }, settings.noticeDurationMs);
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
      clearToast();
    }
    renderOverlay();
  };

  const handlePreviewTransition = (start: number, end: number, mode: PreviewMode = 'skip') => {
    resetActivePreview();
    const leadIn = engine.armPreviewTransition(start, end, mode);
    previewingKey = makePreviewKey(mode, start, end);
    seekVideo(leadIn);
    if (videoEl && videoEl.paused && typeof videoEl.play === 'function') {
      void Promise.resolve(videoEl.play()).catch(() => undefined);
    }
    armPrecisionTimer(true);
    const t = getMessages(settings.locale);
    setTransientToast(
      { kind: 'info', message: mode === 'mute' ? t.previewingMuteNotice : t.previewingNotice },
      2_500,
    );
  };

  const handleVote = async (
    uuid: string,
    voteType: 'up' | 'down' | 'undo' | 'category',
    category?: SegmentCategory,
  ): Promise<{ ok: boolean; error?: string }> => {
    // Upstream UX: downvoting immediately hides the bad segment locally and reverts if just skipped.
    if (voteType === 'down') {
      const revertTo = engine.hideSegmentLocally(uuid);
      if (revertTo !== null) {
        seekVideo(revertTo);
      }
      if (toast?.segment?.UUID === uuid) {
        clearToast();
      }
      syncProgressBar(true);
      syncControls(true);
      syncNetDuration(true);
      armPrecisionTimer(true);
      renderOverlay();
    }

    try {
      const res = (await browser.runtime.sendMessage({
        type: 'VOTE_SEGMENT',
        service: adapter.service,
        uuid,
        voteType,
        category,
      })) as VoteSegmentResponse;
      return { ok: res.ok, error: res.error };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleRestoreHidden = () => {
    for (const seg of engine.getAllSegments()) {
      engine.unhideSegmentLocally(seg.UUID);
    }
    syncProgressBar(true);
    syncControls(true);
    syncNetDuration(true);
    armPrecisionTimer(true);
    renderOverlay();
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
      syncControls(true);
      await loadSegmentsForCurrentMedia(true);
      return { ok: true, count };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  };

  const handleFinishMark = () => {
    if (!videoEl || pendingMarkStart === null) return;
    const nowTime = Math.max(0, videoEl.currentTime);
    const lo = Math.min(pendingMarkStart, nowTime);
    const hi = Math.max(pendingMarkStart, nowTime);
    pendingMarkStart = null;
    prefillStart = lo;
    prefillEnd = hi;
    drawerTab = 'submit';
    drawerOpen = true;
    syncControls(true);
    syncProgressBar(true);
    renderOverlay();
  };

  const handleCancelMark = () => {
    pendingMarkStart = null;
    syncControls(true);
    syncProgressBar(true);
    renderOverlay();
  };

  const handleToggleMark = () => {
    if (!videoEl || !media) return;
    if (pendingMarkStart === null) {
      const nowTime = Math.max(0, videoEl.currentTime);
      pendingMarkStart = nowTime;
      prefillStart = nowTime;
      syncControls(true);
      syncProgressBar(true);
      renderOverlay();
    } else {
      handleFinishMark();
    }
  };

  const handleJumpPoi = () => {
    const poi = engine.getPrimaryPoi();
    if (poi) {
      seekVideo(poi.segment[0]);
    }
  };

  const handleTogglePanel = () => {
    drawerOpen = !drawerOpen;
    if (drawerOpen) {
      drawerTab = drafts.length > 0 ? 'submit' : 'segments';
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
    const visible = engine.getVisibleSegments();
    const hiddenCount = engine
      .getAllSegments()
      .filter((s) => engine.isLocallyHidden(s.UUID)).length;

    render(
      <PlayerOverlay
        locale={settings.locale}
        service={adapter.service}
        siteCategories={adapter.defaultCategories}
        videoDuration={duration}
        currentTime={currentTime}
        detectedFps={detectedFps}
        netDuration={engine.computeNetDuration(duration)}
        segments={visible}
        hiddenSegmentCount={hiddenCount}
        fullLabels={engine.getFullVideoLabels()}
        primaryPoi={engine.getPrimaryPoi()}
        activeChapter={activeChapter}
        lockedCategories={lockedCategories}
        sourceNodeName={sourceNodeName}
        sourceRttMs={sourceRttMs}
        toast={toast}
        hoverTooltip={hoverTooltip}
        pendingMarkStart={pendingMarkStart}
        drawerOpen={drawerOpen}
        initialTab={drawerTab}
        drafts={drafts}
        prefillStart={prefillStart}
        prefillEnd={prefillEnd}
        previewingKey={previewingKey}
        verifiedPreviewKeys={[...verifiedPreviewKeys]}
        showFullLabels={settings.showFullVideoLabels}
        onToastHoverChange={(hovered) => {
          toastHovered = hovered;
          if (!hovered) {
            lastCountdownTickAt = performance.now();
          }
        }}
        onCloseToast={() => {
          if (toast?.kind === 'manual_prompt' && toast.segment) {
            engine.dismissManualPrompt(toast.segment.UUID);
          }
          clearToast();
          renderOverlay();
        }}
        onUndoSkip={handleUndoSkip}
        onReskip={handleReskip}
        onManualSkip={handleManualSkip}
        onUnmute={handleUnmute}
        onSeekTo={seekVideo}
        onStepSeekTo={stepSeekVideo}
        onPreviewTransition={handlePreviewTransition}
        onVote={handleVote}
        onRestoreHidden={handleRestoreHidden}
        onFinishMark={handleFinishMark}
        onCancelMark={handleCancelMark}
        onRefreshSegments={() => void loadSegmentsForCurrentMedia(true)}
        onCloseDrawer={() => {
          drawerOpen = false;
          renderOverlay();
        }}
        onAddDraft={(draft) => {
          drafts = [...drafts, draft];
          syncProgressBar(true);
          syncControls(true);
          renderOverlay();
        }}
        onRemoveDraft={(id) => {
          drafts = drafts.filter((d) => d.id !== id);
          syncProgressBar(true);
          syncControls(true);
          renderOverlay();
        }}
        onSubmitDrafts={handleSubmitDrafts}
      />,
      shadowMount,
    );
  };

  // Seekbar hover listeners to display segment category tooltip smoothly above the bar.
  const onProgressMouseMove = (event: MouseEvent) => {
    if (!isSiteEnabled() || !settings.showProgressBarSegments || !media || !videoEl) return;
    if (adapter.isAdPlaying(document)) {
      if (hoverTooltip !== null) {
        hoverTooltip = null;
        renderOverlay();
      }
      return;
    }
    const track = progressHost ?? progressHoverTarget;
    if (!track || !playerContainer) return;
    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    if (duration <= 0) return;

    const trackRect = track.getBoundingClientRect();
    if (trackRect.width <= 0) return;
    const ratio = Math.max(0, Math.min(1, (event.clientX - trackRect.left) / trackRect.width));
    const timeSec = ratio * duration;
    const matched = engine.getSegmentsAtTime(timeSec, duration);

    if (matched.length === 0) {
      if (hoverTooltip !== null) {
        hoverTooltip = null;
        renderOverlay();
      }
      return;
    }

    const playerRect = playerContainer.getBoundingClientRect();
    const xPct =
      playerRect.width > 0
        ? ((event.clientX - playerRect.left) / playerRect.width) * 100
        : ratio * 100;

    hoverTooltip = { xPct, timeSec, segments: matched };
    renderOverlay();
  };

  const onProgressMouseLeave = () => {
    if (hoverTooltip !== null) {
      hoverTooltip = null;
      renderOverlay();
    }
  };

  const bindProgressHover = () => {
    const nextTarget =
      adapter.findProgressHoverTarget?.(document) ?? adapter.findProgressBarHost(document);
    if (nextTarget === progressHoverTarget) return;
    if (progressHoverTarget) {
      progressHoverTarget.removeEventListener('mousemove', onProgressMouseMove);
      progressHoverTarget.removeEventListener('mouseleave', onProgressMouseLeave);
    }
    progressHoverTarget = nextTarget;
    if (progressHoverTarget) {
      progressHoverTarget.addEventListener('mousemove', onProgressMouseMove, { passive: true });
      progressHoverTarget.addEventListener('mouseleave', onProgressMouseLeave, { passive: true });
    }
  };

  const syncProgressBar = (force = false) => {
    const nextHost = adapter.findProgressBarHost(document);
    if (progressHost && progressHost !== nextHost) {
      clearProgressBarOverlay(progressHost);
    }
    progressHost = nextHost;
    bindProgressHover();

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

  const syncNetDuration = (force = false) => {
    const nextEl = adapter.findDurationDisplay?.(document) ?? null;
    if (durationDisplayEl && durationDisplayEl !== nextEl) {
      clearNetDurationBadge(durationDisplayEl);
    }
    durationDisplayEl = nextEl;

    const isAd = adapter.isAdPlaying(document);
    const enabled = isSiteEnabled() && Boolean(media) && !isAd;
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const summary = engine.computeNetDuration(duration);
    const sig = `${enabled}|${Math.round(summary.netDuration)}|${Math.round(summary.autoSkippedSeconds)}|${durationDisplayEl ? 1 : 0}`;
    if (!force && sig === lastNetDurationSignature) {
      return;
    }
    lastNetDurationSignature = sig;

    syncNetDurationBadge(
      durationDisplayEl,
      summary.netDuration,
      summary.autoSkippedSeconds,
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
    const hasPoi = Boolean(engine.getPrimaryPoi());
    const fallbackSize = adapter.controlButtonSize ?? 32;
    const metrics = controlsBar && adapter.getControlBarMetrics
      ? adapter.getControlBarMetrics(controlsBar)
      : {
          buttonWidth: fallbackSize,
          buttonHeight: fallbackSize,
          alignSelf: 'center' as const,
          iconSize: 19,
          margin: '0 6px',
        };
    const sig = `${enabled}|${count}|${drafts.length}|${pendingMarkStart !== null ? 1 : 0}|${hasPoi ? 1 : 0}|${settings.locale}|${controlsBar ? 1 : 0}|${metrics.buttonWidth}x${metrics.buttonHeight}|${metrics.alignSelf}`;
    if (!force && sig === lastControlsSignature) {
      return;
    }
    lastControlsSignature = sig;

    const t = getMessages(settings.locale);
    syncPlayerControlButtons(
      controlsBar,
      {
        segmentCount: count,
        draftCount: drafts.length,
        isMarking: pendingMarkStart !== null,
        hasPoi,
        buttonWidth: metrics.buttonWidth,
        buttonHeight: metrics.buttonHeight,
        alignSelf: metrics.alignSelf,
        iconSize: metrics.iconSize,
        margin: metrics.margin,
        enabled,
        tooltips: {
          markStart: t.ctrlTooltipMarkStart,
          markEnd: t.ctrlTooltipMarkEnd,
          panel: t.ctrlTooltipPanel,
          poi: t.ctrlTooltipPoi,
        },
      },
      {
        onTogglePanel: handleTogglePanel,
        onToggleMark: handleToggleMark,
        onJumpPoi: handleJumpPoi,
      },
    );
  };

  const stopVideoFrameLoop = (target: PlayableVideoElement | null) => {
    if (
      rVfcHandle !== null &&
      target &&
      typeof target.cancelVideoFrameCallback === 'function'
    ) {
      target.cancelVideoFrameCallback(rVfcHandle);
    }
    rVfcHandle = null;
  };

  const startVideoFrameLoop = (target: PlayableVideoElement | null) => {
    if (
      disposed ||
      !target ||
      typeof target.requestVideoFrameCallback !== 'function'
    ) {
      return;
    }

    const onVideoFrame = (_now: number, meta: VideoFrameCallbackMetadataLike) => {
      rVfcHandle = null;
      if (disposed || videoEl !== target) return;

      const rate =
        typeof target.playbackRate === 'number' && Number.isFinite(target.playbackRate)
          ? target.playbackRate
          : 1;
      const measured = fpsDetector.observe(meta.mediaTime, rate);
      if (measured !== null && measured !== detectedFps) {
        detectedFps = measured;
        if (drawerOpen) {
          renderOverlay();
        }
      }

      if (media && isSiteEnabled()) {
        evaluatePlayback();
      }

      if (!disposed && videoEl === target && typeof target.requestVideoFrameCallback === 'function') {
        rVfcHandle = target.requestVideoFrameCallback(onVideoFrame);
      }
    };

    rVfcHandle = target.requestVideoFrameCallback(onVideoFrame);
  };

  const onVideoSeeked = () => {
    if (videoEl && Number.isFinite(videoEl.currentTime)) {
      engine.onSeek(videoEl.currentTime);
      armPrecisionTimer(true);
      if (drawerOpen || pendingMarkStart !== null) {
        lastLiveTimeMs = Math.round(videoEl.currentTime * 1000);
        renderOverlay();
      }
    }
  };

  const onVideoPlayOrRate = () => {
    armPrecisionTimer(true);
  };

  const onVideoPause = () => {
    clearPrecisionTimer();
    if (videoEl && Number.isFinite(videoEl.currentTime) && (drawerOpen || pendingMarkStart !== null)) {
      lastLiveTimeMs = Math.round(videoEl.currentTime * 1000);
      renderOverlay();
    }
  };

  const onVideoMetadata = () => {
    fpsDetector.reset();
    syncProgressBar(true);
    syncNetDuration(true);
    armPrecisionTimer(true);
    if (drawerOpen) {
      renderOverlay();
    }
  };

  const bindVideoElement = () => {
    const nextVideo = adapter.findVideoElement(document);
    if (nextVideo === videoEl) return;
    if (videoEl) {
      stopVideoFrameLoop(videoEl);
      clearPrecisionTimer();
      videoEl.removeEventListener('seeked', onVideoSeeked);
      videoEl.removeEventListener('play', onVideoPlayOrRate);
      videoEl.removeEventListener('ratechange', onVideoPlayOrRate);
      videoEl.removeEventListener('pause', onVideoPause);
      videoEl.removeEventListener('loadedmetadata', onVideoMetadata);
      videoEl.removeEventListener('durationchange', onVideoMetadata);
    }
    videoEl = nextVideo;
    fpsDetector.reset();
    if (videoEl) {
      videoEl.addEventListener('seeked', onVideoSeeked);
      videoEl.addEventListener('play', onVideoPlayOrRate);
      videoEl.addEventListener('ratechange', onVideoPlayOrRate);
      videoEl.addEventListener('pause', onVideoPause);
      videoEl.addEventListener('loadedmetadata', onVideoMetadata);
      videoEl.addEventListener('durationchange', onVideoMetadata);
      startVideoFrameLoop(videoEl);
      syncProgressBar(true);
      syncNetDuration(true);
      armPrecisionTimer(true);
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
      syncNetDuration(true);
      armPrecisionTimer(true);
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
        return;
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
      syncNetDuration(true);
      armPrecisionTimer(true);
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
        hoverTooltip = null;
        drawerOpen = false;
        detectedFps = null;
        fpsDetector.reset();
        resetActivePreview();
        verifiedPreviewKeys.clear();
        clearPrecisionTimer();
        clearToast();
        engine.setSegments([], settings.categoryBehaviors);
        syncProgressBar(true);
        syncControls(true);
        syncNetDuration(true);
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
    hoverTooltip = null;
    prefillStart = null;
    prefillEnd = null;
    activeChapter = null;
    detectedFps = null;
    fpsDetector.reset();
    resetActivePreview();
    verifiedPreviewKeys.clear();
    clearPrecisionTimer();
    clearToast();
    engine.setSegments([], settings.categoryBehaviors);
    syncProgressBar(true);
    syncControls(true);
    syncNetDuration(true);
    renderOverlay();

    if (adapter.resolveMediaContext) {
      const resolved = await adapter.resolveMediaContext(base, document);
      if (gen !== loadGeneration) return;
      media = resolved;
    }

    await loadSegmentsForCurrentMedia(false);
  };

  /**
   * Core frame-accurate playback evaluation. Invoked on every decoded video frame
   * (via requestVideoFrameCallback), on exact lookahead timer boundaries, and on
   * the 100ms housekeeping tick as fallback for custom elements (`<bwp-video>`).
   */
  const evaluatePlayback = (): boolean => {
    if (!media || !isSiteEnabled() || !videoEl || !Number.isFinite(videoEl.currentTime)) {
      return false;
    }

    const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const isAd = adapter.isAdPlaying(document);
    const result = engine.tick(videoEl.currentTime, {
      isAdPlaying: isAd,
      currentlyMuted: Boolean(videoEl.muted),
      videoDuration: duration,
    });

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
      armPrecisionTimer(true);
      return true;
    }

    if (result.desiredMuted !== undefined) {
      videoEl.muted = result.desiredMuted;
    }

    let rendered = false;

    if (result.previewCompleted) {
      previewingKey = null;
      verifiedPreviewKeys.add(result.previewCompleted.key);
      const t = getMessages(settings.locale);
      setTransientToast({ kind: 'info', message: t.previewVerifiedNotice }, 2_200);
      rendered = true;
    } else if (result.previewCancelled) {
      if (previewingKey !== null) {
        previewingKey = null;
        renderOverlay();
        rendered = true;
      }
    }

    if (result.activeMute) {
      if (toast?.kind !== 'muted' || toast.segment?.UUID !== result.activeMute.UUID) {
        setTransientToast({ kind: 'muted', segment: result.activeMute });
        rendered = true;
      }
    } else if (toast?.kind === 'muted') {
      clearToast();
      renderOverlay();
      rendered = true;
    }

    if (result.manualPrompt && !result.activeMute) {
      if (toast?.kind !== 'manual_prompt' || toast.segment?.UUID !== result.manualPrompt.UUID) {
        setTransientToast({ kind: 'manual_prompt', segment: result.manualPrompt });
        rendered = true;
      }
    } else if (toast?.kind === 'manual_prompt') {
      clearToast();
      renderOverlay();
      rendered = true;
    }

    if (result.activeChapter?.UUID !== activeChapter?.UUID) {
      activeChapter = result.activeChapter;
      renderOverlay();
      rendered = true;
    }

    armPrecisionTimer(Boolean(result.seekTo !== undefined || result.previewJumped));
    return rendered;
  };

  const tick = () => {
    if (!media || !isSiteEnabled()) {
      return;
    }
    bindVideoElement();
    syncProgressBar(false);
    syncControls(false);
    syncNetDuration(false);

    let needsOverlayRender = false;

    // Smooth hover-pausing countdown bar for transient toasts.
    if (toast && toastTotalMs > 0) {
      const nowPerf = performance.now();
      const dt = Math.max(0, nowPerf - lastCountdownTickAt);
      lastCountdownTickAt = nowPerf;
      if (!toastHovered) {
        toastRemainingMs -= dt;
        if (toastRemainingMs <= 0) {
          clearToast();
          needsOverlayRender = true;
        } else {
          toast = { ...toast, remainingPct: (toastRemainingMs / toastTotalMs) * 100 };
          needsOverlayRender = true;
        }
      }
    }

    if (!videoEl || !Number.isFinite(videoEl.currentTime)) {
      if (needsOverlayRender) renderOverlay();
      return;
    }

    const playbackRendered = evaluatePlayback();

    if (drawerOpen || pendingMarkStart !== null) {
      const curMs = Math.round(videoEl.currentTime * 1000);
      if (curMs !== lastLiveTimeMs) {
        lastLiveTimeMs = curMs;
        needsOverlayRender = true;
      }
    }

    if (needsOverlayRender && !playbackRendered) {
      renderOverlay();
    }
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (!media || !isSiteEnabled()) return;

    if (event.key === 'Escape') {
      if (drawerOpen) {
        drawerOpen = false;
        renderOverlay();
        return;
      }
      if (pendingMarkStart !== null) {
        handleCancelMark();
        return;
      }
    }

    if (isEditableEventTarget(event.target)) {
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
    syncNetDuration(true);
    armPrecisionTimer(true);
    renderOverlay();
  };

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
  const tickTimer = window.setInterval(tick, 100);
  window.addEventListener('keydown', onKeyDown, true);
  browser.storage.onChanged.addListener(onStorageChanged);

  return () => {
    disposed = true;
    stopNavigation();
    window.clearInterval(tickTimer);
    resetActivePreview();
    verifiedPreviewKeys.clear();
    clearPrecisionTimer();
    clearToast();
    window.removeEventListener('keydown', onKeyDown, true);
    browser.storage.onChanged.removeListener(onStorageChanged);
    if (videoEl) {
      stopVideoFrameLoop(videoEl);
      videoEl.removeEventListener('seeked', onVideoSeeked);
      videoEl.removeEventListener('play', onVideoPlayOrRate);
      videoEl.removeEventListener('ratechange', onVideoPlayOrRate);
      videoEl.removeEventListener('pause', onVideoPause);
      videoEl.removeEventListener('loadedmetadata', onVideoMetadata);
      videoEl.removeEventListener('durationchange', onVideoMetadata);
    }
    if (progressHoverTarget) {
      progressHoverTarget.removeEventListener('mousemove', onProgressMouseMove);
      progressHoverTarget.removeEventListener('mouseleave', onProgressMouseLeave);
    }
    clearProgressBarOverlay(progressHost);
    clearNetDurationBadge(durationDisplayEl);
    clearPlayerControlButtons(controlsBar);
    playerContainer?.querySelector(`#${OVERLAY_HOST_ID}`)?.remove();
  };
}
