/**
 * About → updates: who brings this copy up to date, and where that is the user, how. The newer
 * version and the steps to it stand here; everywhere else a line leads to them (`UpdateNotice`).
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import { clientScriptManager } from '../../../core/client-mark';
import { IS_USERSCRIPT } from '../../../core/edition';
import { canLookForUpdate, INSTALL_BY_HAND, packageLinks, scriptLinks } from '../../../core/update';
import { ask } from '../../../messaging/channel';
import type { UpdateResponse } from '../../../messaging/protocol';
import { Icon, Switch } from '../../../ui/kit';
import { Group, Row, type SectionProps } from './shared';

/** The version of the files in the folder. A browser reads an unpacked extension's files anew each time. */
async function versionInFolder(): Promise<string | null> {
  try {
    const response = await fetch(browser.runtime.getURL('/manifest.json' as never), { cache: 'no-store' });
    const { version } = (await response.json()) as { version?: unknown };
    return typeof version === 'string' ? version : null;
  } catch {
    return null;
  }
}

function Link(props: { href: string; primary?: boolean; icon?: 'download' | 'external'; children: string }) {
  return (
    <a
      class={`btn${props.primary ? ' primary' : ''}`}
      href={props.href}
      target="_blank"
      rel="noreferrer"
    >
      <Icon name={props.icon ?? 'download'} />
      {props.children}
    </a>
  );
}

/** The way from the package to the new version, for a copy unpacked into a folder. */
function FolderSteps({ t, update, version }: { t: SectionProps['t']; update: UpdateResponse; version: string }) {
  const u = t.options.about.update;
  const links = packageLinks(version);
  const [found, setFound] = useState<string | null>(null);
  const [tried, setTried] = useState(false);
  const inPlace = found !== null && found !== update.current;

  useEffect(() => {
    let alive = true;
    const look = () => {
      if (document.visibilityState !== 'visible') return;
      void versionInFolder().then((v) => {
        if (alive) setFound(v);
      });
    };
    look();
    // Whoever comes back from unpacking the files sees that they are there.
    const timer = window.setInterval(look, 3_000);
    window.addEventListener('focus', look);
    return () => {
      alive = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', look);
    };
  }, []);

  const restart = async () => {
    const now = await versionInFolder();
    setFound(now);
    setTried(true);
    if (now !== null && now !== update.current) await ask({ type: 'RELOAD_FOR_UPDATE' });
  };

  return (
    <ol class="steps">
      <li>
        <div class="step-text">
          <strong>{u.download}</strong>
        </div>
        <div class="step-do">
          <Link href={links.mirror} primary={!inPlace}>
            {u.get(version)}
          </Link>
          <Link href={links.github} icon="external">
            {u.fromGitHub}
          </Link>
        </div>
      </li>
      <li>
        <div class="step-text">
          <strong>{u.unpack}</strong>
          <p>{u.unpackHint}</p>
        </div>
      </li>
      <li>
        <div class="step-text">
          <strong>{u.restart}</strong>
          <p class={inPlace ? 'good' : tried ? 'bad' : undefined} role="status" data-in-place={inPlace}>
            {inPlace ? u.inPlace(found) : tried ? u.notInPlace(found ?? update.current) : u.restartHint}
          </p>
        </div>
        <div class="step-do">
          <button
            type="button"
            class={`btn${inPlace ? ' primary' : ''}`}
            data-restart
            onClick={() => void restart()}
          >
            <Icon name="refresh" />
            {u.restartNow}
          </button>
        </div>
      </li>
    </ol>
  );
}

export function UpdateGroup({ t, settings, save }: SectionProps) {
  const u = t.options.about.update;
  const [update, setUpdate] = useState<UpdateResponse | null>(null);
  const [looking, setLooking] = useState(false);
  const alive = useRef(true);

  const get = async (look?: 'auto' | 'now') => {
    const answer = await ask<UpdateResponse>({ type: 'GET_UPDATE', look });
    if (alive.current) setUpdate(answer);
  };
  useEffect(() => {
    void get()
      .then(() => get('auto'))
      .catch(() => undefined);
    return () => {
      alive.current = false;
    };
  }, []);
  const look = async () => {
    setLooking(true);
    // (An answer that is there at once looks as if nothing had been done.)
    const seen = new Promise((resolve) => window.setTimeout(resolve, 500));
    await get('now').catch(() => undefined);
    await seen;
    if (alive.current) setLooking(false);
  };

  if (!update) return null;
  const { keeper, channel, newer, current } = update;
  if (!canLookForUpdate(channel)) {
    return (
      <Group title={u.title}>
        <Row
          label={keeper === 'shop' ? u.byShop(t.options.about.channels[channel]) : u.byOther}
          hint={keeper === 'shop' ? u.byShopHint : undefined}
        />
      </Group>
    );
  }

  const manager = IS_USERSCRIPT ? clientScriptManager() : undefined;
  const again = (
    <button type="button" class={`btn small${looking ? ' spinning' : ''}`} disabled={looking} data-look onClick={() => void look()}>
      <Icon name="refresh" />
      {looking ? u.looking : u.look}
    </button>
  );
  const when =
    update.checkedAt > 0 ? u.checked(Math.floor(Math.max(0, Date.now() - update.checkedAt) / 60_000)) : u.neverChecked;
  const state = newer
    ? { label: u.there(newer), hint: u.yours(current) }
    : update.failed
      ? { label: u.failed, hint: u.failedHint }
      : update.checkedAt > 0
        ? { label: u.newest, hint: when }
        : { label: u.unknown, hint: when };

  return (
    <Group title={u.title} hint={keeper === 'firefox' ? u.firefoxHint : keeper === 'developer' ? u.devHint : u.userHint}>
      <div class="row update-state" data-update={newer ?? (update.failed ? 'failed' : 'none')}>
        <span class={`update-ico${newer ? ' newer' : update.failed ? ' failed' : ''}`}>
          <Icon name={newer ? 'download' : update.failed ? 'warn' : update.checkedAt > 0 ? 'check' : 'refresh'} size={18} />
        </span>
        <div class="row-text" role="status">
          <div class="row-label">{state.label}</div>
          <div class="row-hint">
            {update.updatedFrom && !newer ? u.updatedFrom(update.updatedFrom) : state.hint}
          </div>
        </div>
        <div class="row-control">{again}</div>
      </div>
      {newer && keeper === 'user' && channel === 'github' && <FolderSteps t={t} update={update} version={newer} />}
      {newer && channel === 'userscript' && (
        <div class="row stacked">
          <div class="row-text">
            <div class="row-hint">{u.scriptHint(manager === 'userscripts' ? 'Userscripts' : u.scriptManager)}</div>
          </div>
          <div class="row-control">
            <Link href={scriptLinks(newer).mirror} primary>
              {u.updateTo(newer)}
            </Link>
            <Link href={scriptLinks(newer).github} icon="external">
              {u.fromGitHub}
            </Link>
          </div>
        </div>
      )}
      {newer && keeper === 'firefox' && (
        <Row label={u.firefoxWait} hint={u.firefoxWaitHint}>
          <Link href={INSTALL_BY_HAND} icon="external">
            {u.installPage}
          </Link>
        </Row>
      )}
      {keeper === 'user' && (
        <Row label={u.auto} hint={u.autoHint}>
          <Switch
            label={u.auto}
            checked={settings.checkForUpdates}
            onChange={(checkForUpdates) => void save({ checkForUpdates })}
          />
        </Row>
      )}
    </Group>
  );
}
