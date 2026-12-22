/**
 * The sample video as one bar, played with the user's settings: what is skipped by itself is jumped
 * over, what is offered shows its button, and so on. Opening the page plays it once; changing how a
 * kind of segment is handled plays just that place again.
 *
 * The play head moves many times a second, so it is moved directly; only what changes now and then
 * (the note over it, whether it plays) goes through a render.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { formatTime, getCategoryColor, getCategoryMeta } from '../../../core/categories';
import type { BuiltinCategory, CategoryBehavior } from '../../../core/types';
import type { MessageCatalog } from '../../../i18n';
import type { ExtensionSettings } from '../../../storage/schema';
import { Icon, type IconName } from '../../../ui/kit';
import {
  behaviorOf,
  effectOf,
  SAMPLE_CHAPTERS,
  SAMPLE_LENGTH,
  SAMPLE_SEGMENTS,
  type SampleSegment,
} from '../../../ui/sample-video';

/** Seconds of the video in one second: the whole of it, and one place looked at closely. */
const WHOLE = SAMPLE_LENGTH / 13;
const CLOSE = 22;
const JUMP_MS = 280;

const ICON_OF: Record<CategoryBehavior, IconName | null> = {
  auto_skip: 'skipNext',
  manual_skip: 'pointer',
  mute: 'mute',
  show_only: null,
  ignore: null,
};

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const at = (seconds: number) => `${(seconds / SAMPLE_LENGTH) * 100}%`;

export interface SampleRun {
  playing: boolean;
  /** Seconds skipped so far in this run, or null when nothing is being counted. */
  saved: number | null;
}

export function SampleBar(props: {
  t: MessageCatalog;
  settings: ExtensionSettings;
  /** Seconds skipped by themselves, for the time when nothing but this bar is in view. */
  skipped: number;
  /** The kind of segment the user points at in the list below. */
  pointed: BuiltinCategory | null;
  onPoint: (category: BuiltinCategory | null) => void;
  /** Counted up by the play button. */
  toggled: number;
  onRun: (run: SampleRun) => void;
}) {
  const { t, settings, pointed } = props;
  const p = t.options.preview;
  const head = useRef<HTMLElement>(null);
  const played = useRef<HTMLElement>(null);
  const clock = useRef<HTMLElement>(null);
  const run = useRef({ pos: 0, end: 0, speed: 0, saved: 0, whole: false, frame: 0, last: 0 });
  const jump = useRef<{ from: number; to: number; done: number } | null>(null);
  const [note, setNote] = useState<{ segment: SampleSegment; effect: CategoryBehavior } | null>(null);
  const now = useRef(settings);
  now.current = settings;

  const place = (pos: number) => {
    run.current.pos = pos;
    if (head.current) head.current.style.left = at(pos);
    if (played.current) played.current.style.width = at(pos);
    if (clock.current) clock.current.textContent = formatTime(pos);
  };
  const tell = (playing: boolean) =>
    props.onRun({ playing, saved: run.current.whole && playing ? run.current.saved : null });

  const stop = () => {
    cancelAnimationFrame(run.current.frame);
    run.current.frame = 0;
    jump.current = null;
    tell(false);
  };

  const step = (time: number) => {
    const r = run.current;
    const dt = Math.min(48, time - (r.last || time));
    r.last = time;
    if (jump.current) {
      const j = jump.current;
      j.done = Math.min(1, j.done + dt / JUMP_MS);
      place(j.from + (j.to - j.from) * (1 - (1 - j.done) ** 3));
      if (j.done >= 1) jump.current = null;
    } else {
      const next = r.pos + (dt / 1000) * r.speed;
      const segment = SAMPLE_SEGMENTS.find((s) =>
        s.category === 'poi_highlight'
          ? next >= s.start - 6 && next < s.start + 16
          : next >= s.start && next < s.end - 0.01,
      );
      const effect = segment ? effectOf(now.current, segment) : 'ignore';
      if (segment && effect === 'auto_skip' && segment.category !== 'poi_highlight') {
        jump.current = { from: segment.start, to: segment.end, done: 0 };
        place(segment.start);
        r.saved += segment.end - segment.start;
        setNote({ segment, effect });
        tell(true);
      } else {
        place(Math.min(next, r.end));
        // (What was just skipped stays written for a moment longer.)
        setNote((shown) =>
          segment && effect !== 'ignore'
            ? shown?.segment === segment && shown.effect === effect
              ? shown
              : { segment, effect }
            : shown?.effect === 'auto_skip' && next < shown.segment.end + r.speed * 1.1
              ? shown
              : null,
        );
      }
    }
    if (r.pos >= r.end) {
      stop();
      return;
    }
    r.frame = requestAnimationFrame(step);
  };

  const play = (from: number, end: number, speed: number, whole: boolean) => {
    cancelAnimationFrame(run.current.frame);
    jump.current = null;
    setNote(null);
    run.current = { pos: from, end, speed, saved: 0, whole, frame: 0, last: 0 };
    place(from);
    tell(true);
    run.current.frame = requestAnimationFrame(step);
  };

  // Once by itself when the page opens. Whoever wants no motion finds the play head at the end.
  useEffect(() => {
    const wait = calm() ? 0 : window.setTimeout(() => play(0, SAMPLE_LENGTH, WHOLE, true), 350);
    if (calm()) place(SAMPLE_LENGTH);
    return () => {
      window.clearTimeout(wait);
      cancelAnimationFrame(run.current.frame);
    };
  }, []);

  const pressed = useRef(props.toggled);
  useEffect(() => {
    if (pressed.current === props.toggled) return;
    pressed.current = props.toggled;
    if (run.current.frame) stop();
    else if (run.current.whole && run.current.pos < SAMPLE_LENGTH && run.current.pos > 0) {
      run.current.last = 0;
      tell(true);
      run.current.frame = requestAnimationFrame(step);
    } else play(0, SAMPLE_LENGTH, WHOLE, true);
  }, [props.toggled]);

  // One kind of segment is handled in another way now: show that place.
  const signature = SAMPLE_SEGMENTS.map((s) => effectOf(settings, s)).join();
  const before = useRef(signature);
  useEffect(() => {
    if (before.current === signature) return;
    const old = before.current.split(',');
    before.current = signature;
    const index = signature.split(',').findIndex((effect, i) => effect !== old[i]);
    const segment = SAMPLE_SEGMENTS[index];
    if (!segment) return;
    if (calm()) {
      place(segment.start);
      setNote({ segment, effect: effectOf(settings, segment) });
      return;
    }
    play(Math.max(0, segment.start - 22), Math.min(SAMPLE_LENGTH, segment.end + 30), CLOSE, false);
  }, [signature]);

  const chapters = behaviorOf(settings, 'chapter') !== 'ignore';
  const nameOf = (category: BuiltinCategory) => t.categories[category]?.name ?? category;
  const noteText = (segment: SampleSegment, effect: CategoryBehavior) => {
    const name = nameOf(segment.category);
    if (segment.category === 'poi_highlight') return effect === 'show_only' ? name : p.jump(name);
    if (effect === 'auto_skip') return p.skipped(name);
    if (effect === 'manual_skip') return p.skip(name);
    if (effect === 'mute') return p.muted(name);
    return name;
  };
  const middle = (s: SampleSegment) => ((s.start + s.end) / 2 / SAMPLE_LENGTH) * 100;
  /** What the note is about: the place being played, or the one pointed at. */
  const target = pointed ? SAMPLE_SEGMENTS.find((s) => s.category === pointed) : undefined;
  const shown = note ?? (target ? { segment: target, effect: effectOf(settings, target) } : null);
  /** A label for the whole video has no place on the bar: it stands before the title. */
  const whole = pointed && getCategoryMeta(pointed)?.group === 'full_label' ? pointed : null;

  return (
    <div
      class={`sv${target && !note ? ' pointing' : ''}${pointed === 'chapter' ? ' at-chapters' : ''}`}
      aria-hidden="true"
    >
      <div class="sv-note-room">
        {whole && !shown && (
          <span class="sv-title">
            {behaviorOf(settings, whole) !== 'ignore' && (
              <span
                class="sp-whole"
                style={{ '--c': getCategoryColor(whole, settings.categoryColors) }}
              >
                <i />
                {nameOf(whole)}
              </span>
            )}
            {p.video}
          </span>
        )}
        {shown && shown.effect !== 'ignore' && (
          <span
            class={`sv-note ${shown.effect}`}
            key={shown.segment.category}
            style={{ '--at': `${middle(shown.segment)}` }}
          >
            {ICON_OF[shown.effect] && <Icon name={ICON_OF[shown.effect]!} />}
            {noteText(shown.segment, shown.effect)}
          </span>
        )}
      </div>
      <div class={`sv-bar${chapters ? ' chapters' : ''}`}>
        <div class="sv-track">
          {(chapters ? SAMPLE_CHAPTERS : [0]).map((start, i, all) => (
            <i
              key={start}
              style={{ left: at(start), right: at(SAMPLE_LENGTH - (all[i + 1] ?? SAMPLE_LENGTH)) }}
            />
          ))}
        </div>
        <i class="sv-played" ref={played as never} />
        {SAMPLE_SEGMENTS.map((segment) => {
          const effect = effectOf(settings, segment);
          const point = segment.category === 'poi_highlight';
          return (
            <i
              key={segment.category}
              class={`${point ? 'sv-point' : 'sv-seg'}${effect === 'ignore' ? ' gone' : ''}${
                pointed === segment.category ? ' on' : ''
              }`}
              style={{
                left: at(segment.start),
                ...(point ? {} : { width: at(segment.end - segment.start) }),
                background: getCategoryColor(segment.category, settings.categoryColors),
              }}
              onMouseEnter={() => props.onPoint(segment.category)}
              onMouseLeave={() => props.onPoint(null)}
            />
          );
        })}
        <i class="sv-head" ref={head as never} />
      </div>
      <div class="sv-under">
        <span class="sv-clock">
          <b ref={clock as never}>0:00</b> / {formatTime(SAMPLE_LENGTH)}
        </span>
        {chapters &&
          SAMPLE_CHAPTERS.map((start, i) =>
            i === 0 ? null : (
              <span key={start} class="sv-chapter" style={{ left: at(start) }}>
                {p.chapters[i]}
              </span>
            ),
          )}
        <span class="sv-total">
          {t.behaviors.auto_skip} <b>{formatTime(props.skipped)}</b>
        </span>
      </div>
    </div>
  );
}
