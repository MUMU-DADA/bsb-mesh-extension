import { render } from 'preact';
import { formatTime } from '../core/categories';
import { CAN_CONTRIBUTE, IS_USERSCRIPT } from '../core/edition';
import { DEFAULT_VIDEO_FPS, FrameRateDetector, stepByFrames } from '../core/frame-timing';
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
  LockReasonsResponse,
  SubmitSegmentsResponse,
  TabContentRequest,
  TabVideoStateResponse,
  VoteSegmentResponse,
} from '../messaging/protocol';
import { answerWith, ask } from '../messaging/channel';
import {
  createDefaultSettings,
  mergeSettingsWithDefaults,
  STORAGE_KEYS,
  type ExtensionSettings,
  type PersistedVideoDrafts,
} from '../storage/schema';
import {
  clearPlayerControlButtons,
  hasPlayerControlButtons,
  syncPlayerControlButtons,
} from '../ui/player-controls';
import {
  clearWholeVideoNote,
  hasWholeVideoNote,
  playerFillsWindow,
  showWholeVideoNote,
} from '../ui/whole-video-note';
import { PLAYER_OVERLAY_CSS } from '../ui/player-overlay.css';
import {
  PlayerOverlay,
  type ActiveToastState,
  type ProgressHoverState,
} from '../ui/PlayerOverlay';
import {
  clearNetDurationBadge,
  clearProgressBarOverlay,
  hasNetDurationBadge,
  hasProgressBarOverlay,
  renderProgressBarOverlay,
  syncNetDurationBadge,
} from '../ui/progress-overlay';
import { removeIfMine } from '../ui/own';
import { mountShadowHost } from '../ui/shadow-host';
import type {
  ChannelInfo,
  NotePlace,
  PlayableVideoElement,
  SiteAdapter,
  VideoFrameCallbackMetadataLike,
} from './adapter';

export const OVERLAY_HOST_ID = 'bsb-mesh-overlay-host';
/**
 * How long the label for the whole video waits for a site that is not ready for it, before it is
 * shown in the picture after all.
 */
const WHOLE_NOTE_WAIT_MS = 10_000;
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
  /** The video as the page's address named it when it was last looked at. */
  let lastBaseKey = '';
  let progressHost: HTMLElement | null = null;
  /** The thin bar some players show while their controls are hidden. */
  let miniProgressHost: HTMLElement | null = null;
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
  let lockReasons: Partial<Record<SegmentCategory, string>> = {};
  /** The video whose lock reasons were asked for (once per video, and only with the panel open). */
  let lockReasonsAskedFor: string | null = null;
  let userVotes: Record<string, 'up' | 'down'> = {};
  let channelInfo: ChannelInfo | null = null;
  let sourceNodeName: string | undefined;
  let sourceRttMs: number | undefined;

  let toast: ActiveToastState | null = null;
  let toastSeq = 0;
  let toastTotalMs = 0;
  let toastRemainingMs = 0;
  let toastHovered = false;
  /** Where the label for the whole video was put when it was last placed. */
  let wholeWhere: 'none' | 'wait' | 'outside' | 'picture' = 'none';
  /** Since when the site's page has not been ready for the label (`findNotePlace`: 'later'). */
  let wholeWaitSince: number | null = null;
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

  const isChannelWhitelisted = (): boolean =>
    Boolean(
      channelInfo &&
        settings.whitelistedChannels.some(
          (ch) => ch.service === adapter.service && ch.id === channelInfo!.id,
        ),
    );

  const syncEngineOptions = () => {
    engine.updateOptions({
      minSkipDurationSec: settings.minSkipDurationSec,
      channelWhitelisted: isChannelWhitelisted(),
    });
  };

  const restoreAudioIfMuted = (restoreState: boolean | null) => {
    if (restoreState !== null && videoEl && videoEl.muted !== restoreState) {
      videoEl.muted = restoreState;
    }
  };

  const getMediaDraftKey = (ctx: MediaContext | null): string | null =>
    ctx ? `${adapter.service}|${ctx.videoId}|${adapter.usesCid ? (ctx.cid ?? '') : ''}` : null;

  // Drafts are kept by the background worker: a page script has no access to the extension's
  // storage (so that nothing in a web page can get at the user's identity).
  const persistDraftsForCurrentMedia = async () => {
    const key = getMediaDraftKey(media);
    if (!key) return;
    try {
      await ask({
        type: 'SAVE_DRAFTS',
        key,
        value:
          drafts.length === 0 && pendingMarkStart === null
            ? null
            : { drafts: [...drafts], pendingMarkStart, updatedAt: Date.now() },
      });
    } catch {
      // Ignore errors during extension reload.
    }
  };

  const restoreDraftsForCurrentMedia = async (gen: number) => {
    const key = getMediaDraftKey(media);
    if (!key) return;
    try {
      const saved = (await ask({ type: 'LOAD_DRAFTS', key })) as
        | PersistedVideoDrafts
        | null
        | undefined;
      if (gen !== loadGeneration) return;
      if (!saved || !Array.isArray(saved.drafts)) return;
      drafts = Array.isArray(saved.drafts) ? saved.drafts : [];
      pendingMarkStart = typeof saved.pendingMarkStart === 'number' ? saved.pendingMarkStart : null;
      // Restored queued skip/mute drafts already passed preview when originally queued.
      for (const d of drafts) {
        if (d.actionType === 'skip' || d.actionType === 'mute') {
          verifiedPreviewKeys.add(makePreviewKey(d.actionType, d.start, d.end));
        }
      }
      syncProgressBar(true);
      syncControls(true);
      renderOverlay();
    } catch {
      // Ignore storage read errors.
    }
  };

  const refreshChannelInfoFromDom = (): boolean => {
    if (!adapter.extractChannelInfo) return false;
    const next = adapter.extractChannelInfo(document);
    if (next?.id === channelInfo?.id && next?.name === channelInfo?.name) {
      return false;
    }
    channelInfo = next;
    syncEngineOptions();
    syncNetDuration(true);
    armPrecisionTimer(true);
    return true;
  };

  const handleToggleChannelWhitelist = async () => {
    if (!channelInfo) return;
    const exists = isChannelWhitelisted();
    const nextList = exists
      ? settings.whitelistedChannels.filter(
          (ch) => !(ch.service === adapter.service && ch.id === channelInfo!.id),
        )
      : [
          ...settings.whitelistedChannels,
          {
            service: adapter.service,
            id: channelInfo.id,
            name: channelInfo.name,
            addedAt: Date.now(),
          },
        ];
    settings = { ...settings, whitelistedChannels: nextList };
    syncEngineOptions();
    syncNetDuration(true);
    armPrecisionTimer(true);
    renderOverlay();
    try {
      await ask({
        type: 'SAVE_SETTINGS',
        patch: { whitelistedChannels: nextList },
      });
    } catch {
      // Settings listener will reconcile on next load.
    }
  };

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
    void ask({
      type: 'RECORD_LOCAL_SKIP',
      savedSeconds: saved,
      uuid: res.segment.UUID,
      service: adapter.service,
      videoId: media?.videoId,
    }).catch(() => undefined);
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
      { kind: 'info', message: mode === 'mute' ? t.player.previewingMute : t.player.previewing },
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
      userVotes = { ...userVotes, [uuid]: 'down' };
      syncProgressBar(true);
      syncControls(true);
      syncNetDuration(true);
      armPrecisionTimer(true);
      renderOverlay();
    } else if (voteType === 'up') {
      userVotes = { ...userVotes, [uuid]: 'up' };
      renderOverlay();
    } else if (voteType === 'undo') {
      engine.unhideSegmentLocally(uuid);
      const nextVotes = { ...userVotes };
      delete nextVotes[uuid];
      userVotes = nextVotes;
      syncProgressBar(true);
      syncControls(true);
      syncNetDuration(true);
      armPrecisionTimer(true);
      renderOverlay();
    }

    try {
      const res = (await ask({
        type: 'VOTE_SEGMENT',
        service: adapter.service,
        uuid,
        voteType,
        category,
      })) as VoteSegmentResponse;
      if (res.ok && res.activeVote !== undefined) {
        const nextVotes = { ...userVotes };
        if (res.activeVote === null) {
          delete nextVotes[uuid];
        } else {
          nextVotes[uuid] = res.activeVote;
        }
        userVotes = nextVotes;
        renderOverlay();
      }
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
      return { ok: false, error: getMessages(settings.locale).player.nothingToSubmit };
    }
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    try {
      const res = (await ask({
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
      void persistDraftsForCurrentMedia();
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
    void persistDraftsForCurrentMedia();
    syncControls(true);
    syncProgressBar(true);
    renderOverlay();
  };

  const handleCancelMark = () => {
    pendingMarkStart = null;
    void persistDraftsForCurrentMedia();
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
      void persistDraftsForCurrentMedia();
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
        removeIfMine(playerContainer.querySelector(`#${OVERLAY_HOST_ID}`));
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

  /**
   * The reasons need the video ID itself, not a hash prefix, so they are only fetched once the user
   * has opened the panel (where the submission form shows them), and only if something is locked.
   */
  const loadLockReasonsIfWanted = async () => {
    const target = media;
    if (!drawerOpen || !target || lockedCategories.length === 0) return;
    const key = `${target.videoId}|${lockedCategories.join(',')}`;
    if (lockReasonsAskedFor === key) return;
    lockReasonsAskedFor = key;
    const gen = loadGeneration;
    try {
      const res = (await ask({
        type: 'FETCH_LOCK_REASONS',
        service: adapter.service,
        videoId: target.videoId,
        categories: [...lockedCategories],
      })) as LockReasonsResponse | undefined;
      if (gen !== loadGeneration || lockReasonsAskedFor !== key) return;
      if (!res?.ok) {
        lockReasonsAskedFor = null;
        return;
      }
      lockReasons = res.lockReasons;
      renderOverlay();
    } catch {
      lockReasonsAskedFor = null;
    }
  };

  /**
   * The label for the whole video goes next to the player where the site has room for it and
   * that room can be seen; in full screen (or the site's "full page" mode) it goes into the
   * picture. Returns `true` when it is shown outside.
   */
  const wholeLabelsNow = (): readonly SkipSegment[] =>
    settings.showFullVideoLabels && isSiteEnabled() && media ? engine.getFullVideoLabels() : [];

  /**
   * Where the label for the whole video belongs at this moment: next to the player (`place`),
   * nowhere yet (`wait`: the site's page is not ready to be touched; better a moment without
   * the label than the label jumping from the picture to its place), or in the picture.
   */
  const wholeLabelTarget = ():
    | { where: 'none' | 'wait' | 'picture' }
    | { where: 'outside'; place: NotePlace } => {
    if (wholeLabelsNow().length === 0) return { where: 'none' };
    const box = playerContainer?.getBoundingClientRect();
    if (box && playerFillsWindow(box, window.innerWidth, window.innerHeight)) {
      return { where: 'picture' };
    }
    const place = adapter.findNotePlace?.(document) ?? null;
    if (place === 'later') {
      wholeWaitSince ??= performance.now();
      return { where: performance.now() - wholeWaitSince < WHOLE_NOTE_WAIT_MS ? 'wait' : 'picture' };
    }
    return place ? { where: 'outside', place } : { where: 'picture' };
  };

  const placeWholeLabels = (): boolean => {
    const target = wholeLabelTarget();
    wholeWhere = target.where;
    if (target.where !== 'outside') {
      clearWholeVideoNote(document);
      // (While waiting, nothing is shown in the picture either.)
      return target.where === 'wait';
    }
    const labels = wholeLabelsNow();
    const shown = showWholeVideoNote(target.place, {
      locale: settings.locale,
      labels,
      userVotes,
      categoryColors: settings.categoryColors,
      onVote: (uuid, vote) => {
        // (Pressing the vote one has given takes it back, as inside the player.)
        const undo = userVotes[uuid] === vote;
        void handleVote(uuid, undo ? 'undo' : vote).then((res) => {
          const p = getMessages(settings.locale).player;
          setTransientToast(
            {
              kind: 'info',
              message: res.ok ? (undo ? p.voteUndone : p.voteSent) : (res.error ?? p.voteFailed),
            },
            res.ok ? 2_500 : 6_000,
          );
          renderOverlay();
        });
      },
    });
    if (!shown) wholeWhere = 'picture';
    return shown;
  };

  const renderOverlay = () => {
    if (!isSiteEnabled() || !media) {
      if (shadowMount) {
        render(null, shadowMount);
      }
      clearWholeVideoNote(document);
      return;
    }
    void loadLockReasonsIfWanted();
    ensureOverlayMount();
    if (!shadowMount) return;
    const wholeOutside = placeWholeLabels();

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
        promptHighlight={(settings.categoryBehaviors.poi_highlight ?? 'show_only') !== 'auto_skip'}
        activeChapter={activeChapter}
        lockedCategories={lockedCategories}
        lockReasons={lockReasons}
        userVotes={userVotes}
        categoryColors={settings.categoryColors}
        channelInfo={channelInfo}
        isChannelWhitelisted={isChannelWhitelisted()}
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
        showFullLabels={settings.showFullVideoLabels && !wholeOutside}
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
          // (Without this the note about a long mute would come back at the next tick.)
          if (toast?.kind === 'muted' && toast.segment) {
            engine.dismissMuteNote(toast.segment.UUID);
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
        onToggleChannelWhitelist={() => void handleToggleChannelWhitelist()}
        onFinishMark={handleFinishMark}
        onCancelMark={handleCancelMark}
        onRefreshSegments={() => void loadSegmentsForCurrentMedia(true)}
        onCloseDrawer={() => {
          drawerOpen = false;
          renderOverlay();
        }}
        onOpenSettings={
          IS_USERSCRIPT
            ? () => void window.open(browser.runtime.getURL(''), '_blank', 'noopener')
            : undefined
        }
        onAddDraft={(draft) => {
          drafts = [...drafts, draft];
          void persistDraftsForCurrentMedia();
          syncProgressBar(true);
          syncControls(true);
          renderOverlay();
        }}
        onRemoveDraft={(id) => {
          drafts = drafts.filter((d) => d.id !== id);
          void persistDraftsForCurrentMedia();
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
    const nextMini = adapter.findMiniProgressBarHost?.(document) ?? null;
    if (miniProgressHost && miniProgressHost !== nextMini) {
      clearProgressBarOverlay(miniProgressHost);
    }
    miniProgressHost = nextMini;
    bindProgressHover();

    const isAd = adapter.isAdPlaying(document);
    const enabled = isSiteEnabled() && settings.showProgressBarSegments && Boolean(media) && !isAd;
    const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
    const currentTime = videoEl && Number.isFinite(videoEl.currentTime) ? videoEl.currentTime : 0;
    const visible = engine.getVisibleSegments();

    const colorSig = Object.entries(settings.categoryColors)
      .map(([k, v]) => `${k}:${v}`)
      .join(',');
    const sig = `${enabled}|${isAd ? 1 : 0}|${Math.round(duration * 10)}|${visible.length}|${drafts.length}|${pendingMarkStart !== null ? Math.round(currentTime) : 'n'}|${progressHost ? 1 : 0}|${miniProgressHost ? 1 : 0}|${colorSig}`;
    // A player may rebuild a bar and throw our marks away with it: then they are drawn again.
    const marksGone =
      enabled &&
      duration > 0 &&
      ((progressHost !== null && !hasProgressBarOverlay(progressHost)) ||
        (miniProgressHost !== null && !hasProgressBarOverlay(miniProgressHost)));
    if (!force && !marksGone && sig === lastProgressSignature) {
      return;
    }
    lastProgressSignature = sig;

    for (const host of [progressHost, miniProgressHost]) {
      renderProgressBarOverlay(
        host,
        duration,
        visible,
        drafts,
        pendingMarkStart,
        currentTime,
        enabled,
        settings.categoryColors,
      );
    }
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
    // (As with the marks on the progress bar: a rebuilt player has lost it.)
    const badgeGone =
      enabled &&
      summary.autoSkippedSeconds >= 1 &&
      durationDisplayEl !== null &&
      !hasNetDurationBadge(durationDisplayEl);
    if (!force && !badgeGone && sig === lastNetDurationSignature) {
      return;
    }
    lastNetDurationSignature = sig;

    syncNetDurationBadge(
      durationDisplayEl,
      summary.netDuration,
      summary.autoSkippedSeconds,
      enabled,
      getMessages(settings.locale).player.netDurationTip(formatTime(summary.autoSkippedSeconds)),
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
    const sig = `${enabled}|${count}|${drafts.length}|${pendingMarkStart !== null ? 1 : 0}|${hasPoi ? 1 : 0}|${settings.locale}|${settings.keybinds.toggleMark}|${settings.keybinds.togglePanel}|${settings.keybinds.skipOrPoi}|${controlsBar ? 1 : 0}|${metrics.buttonWidth}x${metrics.buttonHeight}|${metrics.alignSelf}`;
    // A player may rebuild its control bar (Bilibili does when its page is built a second time)
    // and throw our buttons away with it: then they are put in again.
    const buttonsGone = enabled && controlsBar !== null && !hasPlayerControlButtons(controlsBar);
    if (!force && !buttonsGone && sig === lastControlsSignature) {
      return;
    }
    lastControlsSignature = sig;

    const p = getMessages(settings.locale).player;
    const kb = settings.keybinds;
    const tip = (text: string, key: string) =>
      `bsb-mesh · ${text}${key ? p.shortcut(key) : ''}`;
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
          markStart: tip(p.tipMarkStart, kb.toggleMark),
          markEnd: tip(p.tipMarkEnd, kb.toggleMark),
          panel: tip(p.tipPanel, kb.togglePanel),
          poi: tip(p.tipHighlight, kb.skipOrPoi),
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
      restoreAudioIfMuted(engine.setSegments([], settings.categoryBehaviors));
      lockedCategories = [];
      lockReasons = {};
      lockReasonsAskedFor = null;
      userVotes = {};
      syncProgressBar(true);
      syncControls(true);
      syncNetDuration(true);
      armPrecisionTimer(true);
      renderOverlay();
      return;
    }

    try {
      const res = (await ask({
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
        lockReasons = {};
        lockReasonsAskedFor = null;
        userVotes = res.userVotes ?? {};
        restoreAudioIfMuted(engine.setSegments(res.segments, settings.categoryBehaviors));
      } else {
        restoreAudioIfMuted(engine.setSegments([], settings.categoryBehaviors));
        lockedCategories = [];
        lockReasons = {};
        lockReasonsAskedFor = null;
        userVotes = {};
      }
      syncEngineOptions();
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
    // What the address says, before it is refined: refining may change the video's name itself
    // (a bangumi episode becomes its BV number), so the address is compared with the address.
    const baseKey = base ? `${base.videoId}|${base.partIndex ?? ''}|${base.cid ?? ''}` : '';
    const prevKey = lastBaseKey;
    lastBaseKey = baseKey;

    if (!base) {
      if (media !== null) {
        loadGeneration += 1;
        media = null;
        drafts = [];
        pendingMarkStart = null;
        hoverTooltip = null;
        drawerOpen = false;
        detectedFps = null;
        channelInfo = null;
        lockReasons = {};
        lockReasonsAskedFor = null;
        userVotes = {};
        fpsDetector.reset();
        resetActivePreview();
        verifiedPreviewKeys.clear();
        clearPrecisionTimer();
        clearToast();
        restoreAudioIfMuted(engine.setSegments([], settings.categoryBehaviors));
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
    channelInfo = null;
    lockReasons = {};
    lockReasonsAskedFor = null;
    userVotes = {};
    fpsDetector.reset();
    resetActivePreview();
    verifiedPreviewKeys.clear();
    clearPrecisionTimer();
    clearToast();
    restoreAudioIfMuted(engine.setSegments([], settings.categoryBehaviors));
    refreshChannelInfoFromDom();
    syncProgressBar(true);
    syncControls(true);
    syncNetDuration(true);
    renderOverlay();

    if (adapter.resolveMediaContext) {
      // Until the video has its real name nothing is asked, shown or submitted under the other.
      if (base.provisional) {
        media = null;
      }
      const resolved = await adapter.resolveMediaContext(base, document);
      if (gen !== loadGeneration) return;
      media = resolved;
      if (!resolved) {
        lastBaseKey = '';
        syncProgressBar(true);
        syncControls(true);
        syncNetDuration(true);
        renderOverlay();
        return;
      }
      refreshChannelInfoFromDom();
      syncProgressBar(true);
      syncControls(true);
      syncNetDuration(true);
      renderOverlay();
    }

    await Promise.all([loadSegmentsForCurrentMedia(false), restoreDraftsForCurrentMedia(gen)]);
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
      const saved =
        result.autoSkipped.actionType === 'poi'
          ? Math.max(0, result.autoSkipped.segment[0])
          : Math.max(0, result.autoSkipped.segment[1] - result.autoSkipped.segment[0]);
      void ask({
        type: 'RECORD_LOCAL_SKIP',
        savedSeconds: saved,
        uuid: result.autoSkipped.UUID,
        service: adapter.service,
        videoId: media?.videoId,
      }).catch(() => undefined);
      if (settings.showSkipNotice) {
        setTransientToast(
          { kind: 'auto_skipped', segment: result.autoSkipped },
          settings.noticeDurationMs,
        );
      }
      armPrecisionTimer(true);
      return settings.showSkipNotice;
    }

    if (result.desiredMuted !== undefined) {
      videoEl.muted = result.desiredMuted;
    }

    let rendered = false;

    if (result.previewCompleted) {
      previewingKey = null;
      verifiedPreviewKeys.add(result.previewCompleted.key);
      const t = getMessages(settings.locale);
      setTransientToast({ kind: 'info', message: t.player.previewDone }, 2_200);
      rendered = true;
    } else if (result.previewCancelled) {
      if (previewingKey !== null) {
        previewingKey = null;
        renderOverlay();
        rendered = true;
      }
    }

    if (result.activeMute && !engine.isMuteNoteDismissed(result.activeMute.UUID)) {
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
    const channelUpdated = refreshChannelInfoFromDom();
    syncProgressBar(false);
    syncControls(false);
    syncNetDuration(false);

    let needsOverlayRender = channelUpdated;
    // Into full screen or out of it, or the site rebuilt the line the label sits in: the label
    // for the whole video changes its place.
    if (wholeWhere !== 'none') {
      const target = wholeLabelTarget().where;
      if (
        target !== wholeWhere ||
        (target === 'outside' && !hasWholeVideoNote(document))
      ) {
        needsOverlayRender = true;
      }
    }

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
    if (CAN_CONTRIBUTE && matchesKeybind(event, kb.toggleMark)) {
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
      return;
    }
    if (videoEl && matchesKeybind(event, kb.stepFrameBack)) {
      event.preventDefault();
      const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
      const step = stepByFrames(videoEl.currentTime, -1, detectedFps ?? DEFAULT_VIDEO_FPS, duration);
      stepSeekVideo(step.seekTimeSec, true);
      return;
    }
    if (videoEl && matchesKeybind(event, kb.stepFrameForward)) {
      event.preventDefault();
      const duration = Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
      const step = stepByFrames(videoEl.currentTime, 1, detectedFps ?? DEFAULT_VIDEO_FPS, duration);
      stepSeekVideo(step.seekTimeSec, true);
    }
  };

  // Wrapped in `answerWith`: older Chrome and Edge drop an answer that is returned as a Promise.
  const onRuntimeMessage = answerWith((message: unknown): Promise<unknown> | undefined => {
    const req = message as TabContentRequest | undefined;
    if (!req || typeof req !== 'object' || !('type' in req)) {
      return undefined;
    }
    if (req.type === 'SETTINGS_CHANGED') {
      applySettings(req.settings);
      return undefined;
    }
    if (!media) {
      return undefined;
    }
    if (req.type === 'GET_TAB_STATE') {
      refreshChannelInfoFromDom();
      const duration = videoEl && Number.isFinite(videoEl.duration) ? videoEl.duration : 0;
      const net = engine.computeNetDuration(duration);
      const visible = engine.getVisibleSegments();
      const reply: TabVideoStateResponse = {
        active: true,
        service: adapter.service,
        videoId: media.videoId,
        cid: media.cid,
        segmentCount: visible.length,
        autoSkippedSeconds: net.autoSkippedSeconds,
        netDurationSeconds: net.netDuration,
        durationSeconds: duration,
        segments: visible.slice(0, 200).map((seg) => ({
          start: seg.segment[0],
          end: seg.segment[1],
          category: seg.category,
          actionType: seg.actionType,
        })),
        channelId: channelInfo?.id,
        channelName: channelInfo?.name,
        channelWhitelisted: isChannelWhitelisted(),
        sourceNodeName,
        sourceRttMs,
        isMarking: pendingMarkStart !== null,
      };
      return Promise.resolve(reply);
    }
    if (req.type === 'TAB_ACTION') {
      if (req.action === 'open_panel') {
        drawerOpen = true;
        renderOverlay();
      } else if (req.action === 'toggle_mark') {
        handleToggleMark();
      } else if (req.action === 'refresh_segments') {
        void loadSegmentsForCurrentMedia(true);
      } else if (req.action === 'toggle_whitelist') {
        return handleToggleChannelWhitelist().then(() => ({ ok: true }));
      }
      return Promise.resolve({ ok: true });
    }
    return undefined;
  });

  const applySettings = (raw: Partial<ExtensionSettings> | undefined) => {
    settings = mergeSettingsWithDefaults(raw);
    engine.updateBehaviors(settings.categoryBehaviors);
    syncEngineOptions();
    syncProgressBar(true);
    syncControls(true);
    syncNetDuration(true);
    armPrecisionTimer(true);
    renderOverlay();
  };

  // The background worker tells the page when settings change (`SETTINGS_CHANGED`). Where the
  // browser still lets page scripts watch the extension's storage, that works as well.
  const onStorageChanged = (
    changes: Record<string, { newValue?: unknown }>,
    areaName: string,
  ) => {
    if (areaName !== 'local' || !changes[STORAGE_KEYS.SETTINGS]) {
      return;
    }
    applySettings(changes[STORAGE_KEYS.SETTINGS]?.newValue as Partial<ExtensionSettings> | undefined);
  };

  void (async () => {
    try {
      const stored = (await ask({
        type: 'GET_SETTINGS',
      })) as ExtensionSettings | undefined;
      settings = mergeSettingsWithDefaults(stored);
      engine.updateBehaviors(settings.categoryBehaviors);
      syncEngineOptions();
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
  try {
    browser.storage.onChanged.addListener(onStorageChanged);
  } catch {
    // Storage is closed to page scripts here.
  }
  browser.runtime.onMessage.addListener(onRuntimeMessage);

  return () => {
    disposed = true;
    stopNavigation();
    window.clearInterval(tickTimer);
    resetActivePreview();
    restoreAudioIfMuted(engine.resetPlaybackState());
    verifiedPreviewKeys.clear();
    clearPrecisionTimer();
    clearToast();
    window.removeEventListener('keydown', onKeyDown, true);
    try {
      browser.storage.onChanged.removeListener(onStorageChanged);
    } catch {
      // See above.
    }
    try {
      browser.runtime.onMessage.removeListener(onRuntimeMessage);
    } catch {
      // The extension is gone (that is why this copy leaves): nothing to take back there, and
      // what follows, taking our nodes out of the page, must still happen.
    }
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
    clearProgressBarOverlay(miniProgressHost);
    clearNetDurationBadge(durationDisplayEl);
    clearPlayerControlButtons(controlsBar);
    clearWholeVideoNote(document);
    removeIfMine(playerContainer?.querySelector(`#${OVERLAY_HOST_ID}`));
  };
}
