/**
 * The identity page: who the user is on the network (name, introduction, picture), the list of
 * identities this browser holds, and their keys.
 *
 * Nothing here throws a key away by a slip of the hand. A new or imported identity joins the list
 * and the earlier ones stay; only "remove" lets a key go, and it asks first, offering to save the
 * key as a file. Retiring an identity in the network in use asks too, and keeps the key; in the
 * other networks the identity goes on as before.
 */
import { useEffect, useRef, useState } from 'preact/hooks';
import type { AvatarBody } from '../../../core/avatar';
import { parseMasterSeedHex } from '../../../core/crypto';
import { isMainNetwork, type NetworkProfile } from '../../../core/networks';
import {
  isZip,
  keyFileName,
  keyFileText,
  MAX_BUNDLE_BYTES,
  readZip,
  seedsInBundle,
  writeZip,
  type BundleFile,
} from '../../../core/key-bundle';
import { MAX_BIO_CHARS, tidyBio } from '../../../core/statements';
import { resolveLocale } from '../../../i18n';
import { ask } from '../../../messaging/channel';
import type {
  BasicActionResponse,
  ExportKeyResponse,
  IdentityEntry,
  IdentityListResponse,
  ImportIdentityResponse,
  NativeIdentityResponse,
} from '../../../messaging/protocol';
import { ConfirmDialog, Dialog } from '../../../ui/Dialog';
import { Face } from '../../../ui/Face';
import { Icon } from '../../../ui/kit';
import { AvatarEditor } from './AvatarEditor';
import { shortCount, timeInOneUnit } from '../../../ui/figures';
import { downloadBlob, downloadText, Group, Row, Stage, type SectionProps } from './shared';

type Question =
  | null
  | { kind: 'remove'; entry: IdentityEntry }
  | { kind: 'retire' }
  | { kind: 'removeAvatar' };

export function IdentitySection({ t, settings, notify, reload }: SectionProps) {
  const i = t.options.identity;
  /** How the sentences about retiring name a network: it is a matter of one network. */
  const netLabel = (profile: NetworkProfile) =>
    isMainNetwork(profile.networkId) ? i.off.mainNet : i.off.named(profile.name);
  const thisNet = netLabel(settings.activeNetwork);
  /** The names of the other networks an identity was retired in (those the user still has). */
  const retiredElsewhere = (entry: IdentityEntry) =>
    settings.savedNetworks
      .filter((other) => entry.retiredElsewhere.includes(other.profile.networkId))
      .map((other) => netLabel(other.profile));
  const otherNetworks = settings.savedNetworks.filter(
    (entry) => entry.profile.networkId !== settings.activeNetwork.networkId,
  );
  const [identity, setIdentity] = useState<NativeIdentityResponse | null>(null);
  const [list, setList] = useState<IdentityListResponse | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [savingName, setSavingName] = useState(false);
  const [bioDraft, setBioDraft] = useState('');
  const [savingBio, setSavingBio] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const [savingAvatar, setSavingAvatar] = useState(false);
  /** The key of the identity in use, only while the user has it shown. */
  const [secret, setSecret] = useState('');
  const showSecret = secret !== '';
  const [copied, setCopied] = useState<'id' | 'secret' | null>(null);
  const [pasted, setPasted] = useState('');
  /** The question that is open, if any. */
  const [asking, setAsking] = useState<Question>(null);
  const [busy, setBusy] = useState(false);
  const [agreed, setAgreed] = useState(false);
  /** Retiring: what to use afterwards (`''` = a new identity). */
  const [afterwards, setAfterwards] = useState('');

  /** Which identity the page shows, and what it last wrote into the two fields by itself. */
  const shown = useRef<{ keyId: string | null; name: string; bio: string }>({
    keyId: null,
    name: '',
    bio: '',
  });

  /** Fills the name and introduction fields, without overwriting what is being typed. */
  const fill = (keyId: string | null, name: string, bio: string) => {
    const before = shown.current;
    shown.current = { keyId, name, bio };
    const other = before.keyId !== keyId;
    setNameDraft((now) => (other || now === before.name ? name : now));
    setBioDraft((now) => (other || now === before.bio ? bio : now));
  };

  const load = async () => {
    // The list first: it is there at once, while the identity in use asks a node about itself.
    const listed = (await ask({ type: 'LIST_IDENTITIES' })) as IdentityListResponse;
    setList(listed);
    const inUse = listed.identities.find((entry) => entry.active);
    if (inUse && inUse.keyId !== shown.current.keyId) {
      // Another identity is in use now: what was shown belongs to the earlier one.
      setIdentity(null);
      setSecret('');
      fill(inUse.keyId, inUse.isDefaultDisplayName ? '' : inUse.displayName, inUse.bio);
    }
    const res = (await ask({ type: 'GET_NATIVE_IDENTITY' })) as NativeIdentityResponse;
    setIdentity(res);
    fill(res.keyId, res.isDefaultDisplayName ? '' : res.displayName, res.bio ?? '');
    setList((await ask({ type: 'LIST_IDENTITIES' })) as IdentityListResponse);
  };

  useEffect(() => {
    void load();
  }, []);

  /** After the identity in use changed: everything on the page is about another one now. */
  const changed = async (text: string) => {
    setSecret('');
    notify(text);
    await load();
    await reload();
  };

  const copy = (what: 'id' | 'secret', value: string) => {
    void navigator.clipboard.writeText(value);
    setCopied(what);
    window.setTimeout(() => setCopied(null), 1_500);
  };

  const saveName = async () => {
    const name = nameDraft.trim();
    if (!name) return;
    setSavingName(true);
    try {
      const res = (await ask({ type: 'SET_DISPLAY_NAME', displayName: name })) as BasicActionResponse;
      if (res.ok) {
        notify(t.common.saved);
        await load();
        await reload();
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    } finally {
      setSavingName(false);
    }
  };

  /** Sends one of the things the key says about itself, and shows what came of it. */
  const publish = async (
    message: { type: 'SET_BIO'; text: string } | { type: 'SET_AVATAR'; avatar: AvatarBody | null },
  ): Promise<boolean> => {
    const res = (await ask(message)) as BasicActionResponse;
    if (res.ok) {
      notify(t.common.saved);
      await load();
      await reload();
    } else {
      notify(res.error ?? t.common.failed, false);
    }
    return res.ok;
  };

  const saveBio = async () => {
    setSavingBio(true);
    try {
      await publish({ type: 'SET_BIO', text: tidyBio(bioDraft) });
    } finally {
      setSavingBio(false);
    }
  };

  const saveAvatar = async (avatar: AvatarBody | null) => {
    setSavingAvatar(true);
    try {
      if (await publish({ type: 'SET_AVATAR', avatar })) setDrawing(false);
    } finally {
      setSavingAvatar(false);
    }
  };

  /**
   * Asks the background worker for the key of one identity. The page holds no key otherwise: it
   * gets one only when the user downloads, shows or copies it.
   */
  const readKey = async (ofKeyId: string): Promise<string> => {
    if (!ofKeyId) return '';
    const res = (await ask({ type: 'EXPORT_IDENTITY_KEY', keyId: ofKeyId })) as ExportKeyResponse;
    return res.ok && res.masterSeedHex ? res.masterSeedHex : '';
  };

  /** Saves the key of one identity of the list as a file. */
  const downloadKey = async (ofKeyId: string): Promise<boolean> => {
    const seed = await readKey(ofKeyId);
    if (!seed) {
      notify(t.common.failed, false);
      return false;
    }
    // The node software's key file: the seed as 64 hex characters on the first line.
    downloadText(keyFileName(ofKeyId), keyFileText(seed));
    return true;
  };

  /**
   * Saves the keys of all identities of the list as one file: their key files, as the list
   * downloads them one by one, and a text that says which is which (`core/key-bundle.ts`).
   */
  const exportAll = () =>
    act(async () => {
      const encoder = new TextEncoder();
      const b = i.bundle;
      const files: BundleFile[] = [];
      const lines: string[] = [];
      for (const entry of entries) {
        const seed = await readKey(entry.keyId);
        if (!seed) {
          notify(t.common.failed, false);
          return;
        }
        files.push({ name: keyFileName(entry.keyId), bytes: encoder.encode(keyFileText(seed)) });
        const retired = [...(entry.deactivated ? [thisNet] : []), ...retiredElsewhere(entry)];
        const about = [
          entry.displayName,
          entry.active ? b.inUse : '',
          retired.length > 0 ? i.list.retiredElsewhere(retired) : '',
        ];
        lines.push(
          `${keyFileName(entry.keyId)}  ${about.filter(Boolean).join(' · ')}  ${entry.keyId}`,
        );
      }
      const now = new Date();
      const two = (n: number) => String(n).padStart(2, '0');
      const day = `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
      const text = [
        b.title,
        b.exportedAt(`${day} ${two(now.getHours())}:${two(now.getMinutes())}`),
        '',
        b.howTo,
        b.warning,
        '',
        ...lines,
        '',
      ].join('\r\n');
      // (With a byte order mark, so that old editors on Windows read it as UTF-8.)
      files.unshift({ name: 'README.txt', bytes: encoder.encode(String.fromCharCode(0xfeff) + text) });
      downloadBlob(
        `bsb-mesh-identities-${day}.zip`,
        new Blob([writeZip(files, now) as BlobPart], { type: 'application/zip' }),
      );
    });

  /** Shows the key of the identity in use, or hides it again (and forgets it). */
  const toggleSecret = async () => {
    if (showSecret) {
      setSecret('');
      return;
    }
    const value = await readKey(keyId);
    if (value) setSecret(value);
    else notify(t.common.failed, false);
  };

  const copySecret = async () => {
    const value = secret || (await readKey(keyId));
    if (value) copy('secret', value);
    else notify(t.common.failed, false);
  };

  const act = async (run: () => Promise<void>) => {
    setBusy(true);
    try {
      await run();
    } finally {
      setBusy(false);
    }
  };

  const startNew = () =>
    act(async () => {
      const res = (await ask({ type: 'NEW_IDENTITY' })) as BasicActionResponse;
      if (res.ok) await changed(i.list.newDone);
      else notify(res.error ?? t.common.failed, false);
    });

  const switchTo = (keyId: string) =>
    act(async () => {
      const res = (await ask({ type: 'SWITCH_IDENTITY', keyId })) as BasicActionResponse;
      if (res.ok) await changed(i.list.switched);
      else notify(res.error ?? t.common.failed, false);
    });

  /** A key to import: it joins the list, nothing is replaced. */
  const importKey = (text: string) => {
    if (!text.trim()) return;
    if (!parseMasterSeedHex(text)) {
      notify(t.errors.invalidSeed, false);
      return;
    }
    void act(async () => {
      const res = (await ask({
        type: 'IMPORT_MASTER_SEED',
        masterSeedHex: text,
      })) as ImportIdentityResponse;
      if (!res.ok) {
        notify(res.error ?? t.errors.invalidSeed, false);
        return;
      }
      setPasted('');
      if (res.switched) {
        await changed(i.importDone);
      } else {
        notify(i.list.importRetired(thisNet), false);
        await load();
      }
    });
  };

  /** A file to import: the key file of one identity, or the keys of all (`core/key-bundle.ts`). */
  const importFile = async (file: File) => {
    if (file.size > MAX_BUNDLE_BYTES) {
      notify(i.bundle.nothing, false);
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (isZip(bytes)) importBundle(bytes);
    else importKey(new TextDecoder().decode(bytes));
  };

  /** The keys of a bundle join the list, one after another; the identity in use stays. */
  const importBundle = (bytes: Uint8Array) =>
    void act(async () => {
      const seeds = await readZip(bytes)
        .then(seedsInBundle)
        .catch(() => [] as string[]);
      if (seeds.length === 0) {
        notify(i.bundle.nothing, false);
        return;
      }
      let added = 0;
      let there = 0;
      let left = 0;
      for (const seed of seeds) {
        const res = (await ask({
          type: 'IMPORT_MASTER_SEED',
          masterSeedHex: seed,
          keepInUse: true,
        })) as ImportIdentityResponse;
        if (!res.ok) left += 1;
        else if (res.alreadyThere) there += 1;
        else added += 1;
      }
      notify(i.bundle.imported(added, there, left), left === 0);
      await load();
      await reload();
    });

  /** Takes an identity out of the list; with `backup`, its key is saved as a file first. */
  const remove = (entry: IdentityEntry, backup: boolean) =>
    act(async () => {
      if (backup && !(await downloadKey(entry.keyId))) return;
      const res = (await ask({ type: 'REMOVE_IDENTITY', keyId: entry.keyId })) as BasicActionResponse;
      if (res.ok) {
        setAsking(null);
        notify(i.list.removed);
        await load();
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    });

  /** Retires the identity in use in this network; another one is put in use afterwards. */
  const retire = () =>
    act(async () => {
      const res = (await ask({
        type: 'DEACTIVATE_IDENTITY',
        ...(afterwards ? { next: afterwards } : {}),
      })) as BasicActionResponse;
      if (res.ok) {
        setAsking(null);
        await changed(i.off.done);
      } else {
        notify(res.error ?? t.common.failed, false);
      }
    });

  const entries = list?.identities ?? [];
  /** What the list knows of the identity in use: shown until a node has answered about it. */
  const listed = entries.find((entry) => entry.active) ?? null;
  const keyId = identity?.keyId ?? listed?.keyId ?? '';
  const displayName = identity?.displayName ?? listed?.displayName ?? ' ';
  const bio = identity ? (identity.bio ?? '') : (listed?.bio ?? '');
  const info = identity?.info;
  const avatar = identity ? (identity.avatar ?? null) : (listed?.avatar ?? null);
  const locale = resolveLocale(settings.locale);
  const [saved, savedUnit] = timeInOneUnit(t.popup.work.units, info?.minutesSaved ?? 0, locale);
  const bioLeft = MAX_BIO_CHARS - [...tidyBio(bioDraft)].length;
  /** The one in use was retired in this network: nothing of it can be changed here. */
  const isOff = (identity ?? listed)?.deactivated === true;
  const full = list ? entries.length >= list.max : false;
  /** The identities that could take over when the one in use is retired. */
  const others = entries.filter((entry) => !entry.active && !entry.deactivated);

  return (
    <>
      {drawing && (
        <AvatarEditor
          t={t}
          initial={avatar}
          saving={savingAvatar}
          onSave={(next) => void saveAvatar(next)}
          onClose={() => setDrawing(false)}
        />
      )}
      {asking?.kind === 'remove' && (
        <Dialog
          title={i.remove.title}
          closeLabel={t.common.cancel}
          busy={busy}
          onClose={() => setAsking(null)}
        >
          <div class="dialog-who">
            <Face keyId={asking.entry.keyId} avatar={asking.entry.avatar} size={36} />
            <div>
              <strong>{asking.entry.displayName}</strong>
              <span class="mono faint">{asking.entry.keyId.slice(0, 16)}…</span>
            </div>
          </div>
          <p class="dialog-warn">
            <Icon name="warn" />
            <span>{i.remove.lose}</span>
          </p>
          <p>{i.remove.stays}</p>
          <div class="dialog-actions">
            <button
              type="button"
              class="btn primary large"
              data-choice="backup"
              disabled={busy}
              onClick={() => void remove(asking.entry, true)}
            >
              <Icon name="download" />
              {i.remove.backupAndRemove}
            </button>
            <div class="dialog-minor">
              <button
                type="button"
                class="btn quiet small"
                data-choice="no-backup"
                disabled={busy}
                onClick={() => void remove(asking.entry, false)}
              >
                {i.remove.withoutBackup}
              </button>
              <button
                type="button"
                class="btn quiet small"
                disabled={busy}
                onClick={() => setAsking(null)}
              >
                {t.common.cancel}
              </button>
            </div>
          </div>
        </Dialog>
      )}
      {asking?.kind === 'retire' && (
        <Dialog
          title={i.off.title(thisNet)}
          closeLabel={t.common.cancel}
          danger
          busy={busy}
          onClose={() => setAsking(null)}
          footer={
            <>
              <button type="button" class="btn" disabled={busy} onClick={() => setAsking(null)}>
                {t.common.cancel}
              </button>
              <button
                type="button"
                class="btn danger solid"
                data-confirm
                disabled={busy || !agreed || (full && others.length === 0)}
                onClick={() => void retire()}
              >
                {busy ? i.off.going : i.off.go}
              </button>
            </>
          }
        >
          <p>{i.off.what(thisNet)}</p>
          <ul class="dialog-list">
            {i.off.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ul>
          {otherNetworks.length > 0 && (
            <p class="note" data-elsewhere>
              <Icon name="info" />
              <span>
                {i.off.elsewhere(
                  thisNet,
                  otherNetworks.map((entry) => netLabel(entry.profile)),
                )}
              </span>
            </p>
          )}
          <p class="dialog-warn">
            <Icon name="warn" />
            <span>
              {i.off.noWayBack(thisNet)} {i.off.keeps}
            </span>
          </p>
          <fieldset class="dialog-choice" disabled={busy}>
            <legend>{i.off.then}</legend>
            <label class="choice">
              <input
                type="radio"
                name="afterwards"
                value=""
                checked={afterwards === ''}
                disabled={full}
                onChange={() => setAfterwards('')}
              />
              <Icon name="plus" />
              <span>{i.off.thenNew}</span>
            </label>
            {others.map((entry) => (
              <label class="choice" key={entry.keyId}>
                <input
                  type="radio"
                  name="afterwards"
                  value={entry.keyId}
                  checked={afterwards === entry.keyId}
                  onChange={() => setAfterwards(entry.keyId)}
                />
                <Face keyId={entry.keyId} avatar={entry.avatar} size={22} />
                <span>{entry.displayName}</span>
                <span class="mono faint">{entry.keyId.slice(0, 8)}</span>
              </label>
            ))}
          </fieldset>
          {full && others.length === 0 && <p class="dialog-note">{i.list.full}</p>}
          <label class="check-line">
            <input
              type="checkbox"
              checked={agreed}
              disabled={busy}
              onChange={(e) => setAgreed((e.target as HTMLInputElement).checked)}
            />
            <span>{i.off.agree}</span>
          </label>
        </Dialog>
      )}
      {asking?.kind === 'removeAvatar' && (
        <ConfirmDialog
          title={i.avatar}
          text={i.avatarRemoveConfirm}
          confirmLabel={i.avatarRemove}
          cancelLabel={t.common.cancel}
          danger
          busy={savingAvatar}
          onClose={() => setAsking(null)}
          onConfirm={() => {
            void saveAvatar(null).then(() => setAsking(null));
          }}
        />
      )}

      <Stage
        title={t.options.nav.identity}
        lead={i.intro}
        class="id-stage"
        side={
          info ? (
            <>
              <p class="hero-label">{i.statSaved}</p>
              <p class="big" data-saved>
                {saved}
                <small>{savedUnit}</small>
              </p>
              {(info.segmentCount ?? 0) > 0 ? (
                <dl class="spec profile-stats">
                  <div>
                    <dt>{i.statSegments}</dt>
                    <dd title={(info.segmentCount ?? 0).toLocaleString(locale)}>
                      {shortCount(info.segmentCount ?? 0, locale)}
                    </dd>
                  </div>
                  <div>
                    <dt>{i.statViews}</dt>
                    <dd title={(info.viewCount ?? 0).toLocaleString(locale)}>
                      {shortCount(info.viewCount ?? 0, locale)}
                    </dd>
                  </div>
                </dl>
              ) : (
                <p class="lead">{t.popup.work.none}</p>
              )}
            </>
          ) : (
            ''
          )
        }
      >
        <div class="profile-head">
          <button
            type="button"
            class="profile-face"
            disabled={!keyId || isOff}
            title={avatar ? i.avatarChange : i.avatarDraw}
            aria-label={avatar ? i.avatarChange : i.avatarDraw}
            onClick={() => setDrawing(true)}
          >
            <Face keyId={keyId} avatar={avatar} size={128} label={i.avatar} />
            <span>
              <Icon name="edit" />
            </span>
          </button>
          <div class="profile-name">
            <strong>{displayName}</strong>
            {bio && <span class="profile-bio">{bio}</span>}
            <span class="mono faint">{keyId ? `${keyId.slice(0, 16)}…` : ''}</span>
            <div class="profile-actions">
              <button
                type="button"
                class="btn small"
                disabled={!keyId || isOff}
                title={i.avatarHint}
                onClick={() => setDrawing(true)}
              >
                <Icon name="edit" />
                {avatar ? i.avatarChange : i.avatarDraw}
              </button>
              {avatar && (
                <button
                  type="button"
                  class="btn small quiet"
                  disabled={savingAvatar || isOff}
                  onClick={() => setAsking({ kind: 'removeAvatar' })}
                >
                  {i.avatarRemove}
                </button>
              )}
            </div>
          </div>
        </div>
        {isOff && (
          <p class="profile-warn bad" role="alert">
            <Icon name="warn" />
            {i.off.isOff(thisNet)}
          </p>
        )}
        {(identity?.hiddenBy?.length ?? 0) > 0 && (
          <p class="profile-warn">
            <Icon name="warn" />
            {i.hiddenByAnchors}
          </p>
        )}
      </Stage>

      <section class="group profile">
        <div class="group-about">
          <h2 class="group-title">{i.cardTitle}</h2>
          <p class="group-hint">{i.cardHint}</p>
        </div>
        <div class="rows">
          <Row
            label={i.name}
            hint={
              <>
                {identity?.isDefaultDisplayName && <span>{i.nameDefault}</span>}
                <span>{i.nameHint}</span>
              </>
            }
            stacked
          >
            <form
              class="inline"
              onSubmit={(e) => {
                e.preventDefault();
                void saveName();
              }}
            >
              <input
                class="input grow"
                type="text"
                maxLength={64}
                placeholder={displayName.trim()}
                value={nameDraft}
                disabled={isOff}
                onInput={(e) => setNameDraft((e.target as HTMLInputElement).value)}
              />
              <button
                type="submit"
                class="btn primary"
                disabled={savingName || isOff || !nameDraft.trim()}
              >
                {savingName ? i.nameSaving : i.nameSave}
              </button>
            </form>
          </Row>
          <Row
            label={i.bio}
            hint={
              <>
                <span>{i.bioHint}</span>
                <span class={bioLeft < 0 ? 'over' : ''}>{i.bioLeft(Math.max(0, bioLeft))}</span>
              </>
            }
            stacked
          >
            <form
              class="inline"
              onSubmit={(e) => {
                e.preventDefault();
                void saveBio();
              }}
            >
              <input
                class="input grow"
                type="text"
                placeholder={i.bioPlaceholder}
                value={bioDraft}
                disabled={isOff}
                onInput={(e) => setBioDraft((e.target as HTMLInputElement).value)}
              />
              <button
                type="submit"
                class="btn primary"
                disabled={
                  savingBio || isOff || bioLeft < 0 || tidyBio(bioDraft) === bio
                }
              >
                {savingBio ? i.nameSaving : i.bioSave}
              </button>
            </form>
          </Row>
          <Row label={i.userId} hint={i.userIdHint} stacked>
            <div class="inline">
              <span class="mono wrap grow">{keyId}</span>
              <button
                type="button"
                class="btn small"
                disabled={!keyId}
                onClick={() => copy('id', keyId)}
              >
                <Icon name={copied === 'id' ? 'check' : 'copy'} />
                {copied === 'id' ? t.common.copied : t.common.copy}
              </button>
            </div>
          </Row>
        </div>
      </section>

      <Group title={i.list.title} hint={i.list.hint}>
        <ul class="id-list">
          {entries.map((entry) => (
            <li
              class={`id-row${entry.active ? ' active' : ''}${entry.deactivated ? ' retired' : ''}`}
              key={entry.keyId}
              data-key={entry.keyId}
            >
              <Face keyId={entry.keyId} avatar={entry.avatar} size={36} />
              <div class="id-text">
                <div class="id-name">
                  <strong>{entry.displayName}</strong>
                  {entry.active && <span class="tag accent">{i.list.current}</span>}
                  {entry.deactivated && <span class="tag bad">{i.list.retired}</span>}
                  {retiredElsewhere(entry).length > 0 && (
                    <span class="tag" data-elsewhere>
                      {i.list.retiredElsewhere(retiredElsewhere(entry))}
                    </span>
                  )}
                </div>
                <span class="mono faint">{entry.keyId.slice(0, 16)}…</span>
              </div>
              <div class="id-actions">
                {!entry.active && !entry.deactivated && (
                  <button
                    type="button"
                    class="btn small"
                    data-do="switch"
                    disabled={busy}
                    onClick={() => void switchTo(entry.keyId)}
                  >
                    {i.list.switchTo}
                  </button>
                )}
                <button
                  type="button"
                  class="btn small quiet icon-only"
                  data-do="download"
                  title={i.list.downloadKey}
                  aria-label={i.list.downloadKey}
                  onClick={() => void downloadKey(entry.keyId)}
                >
                  <Icon name="download" />
                </button>
                {!entry.active && (
                  <button
                    type="button"
                    class="btn small quiet icon-only"
                    data-do="remove"
                    title={i.list.remove}
                    aria-label={i.list.remove}
                    disabled={busy}
                    onClick={() => setAsking({ kind: 'remove', entry })}
                  >
                    <Icon name="trash" />
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
        <div class="row id-add">
          <div class="inline grow">
            <button
              type="button"
              class="btn"
              data-action="new"
              disabled={busy || full}
              title={full ? i.list.full : undefined}
              onClick={() => void startNew()}
            >
              <Icon name="plus" />
              {i.list.newBtn}
            </button>
            <label
              class={`btn${full ? ' disabled' : ''}`}
              title={full ? i.list.full : i.importFileHint}
            >
              <Icon name="upload" />
              {i.importFile}
              <input
                type="file"
                accept=".key,.txt,.zip,text/plain,application/zip"
                hidden
                disabled={full}
                onChange={(e) => {
                  const input = e.target as HTMLInputElement;
                  const file = input.files?.[0];
                  input.value = '';
                  if (file) void importFile(file);
                }}
              />
            </label>
            <span class="grow" />
            <span class="faint num">{list ? i.list.count(entries.length, list.max) : ''}</span>
          </div>
        </div>
        <div class="row">
          <form
            class="inline grow"
            onSubmit={(e) => {
              e.preventDefault();
              importKey(pasted);
            }}
          >
            <input
              class="input grow mono"
              type="password"
              autocomplete="off"
              spellcheck={false}
              placeholder={i.importPastePlaceholder}
              value={pasted}
              disabled={full}
              onInput={(e) => setPasted((e.target as HTMLInputElement).value)}
            />
            <button type="submit" class="btn" disabled={busy || full || !pasted.trim()}>
              {i.importApply}
            </button>
          </form>
        </div>
      </Group>

      <Group title={i.backupTitle} hint={i.backupHint}>
        <Row label={i.exportAll} hint={i.exportAllHint(entries.length)}>
          <button
            type="button"
            class="btn primary"
            data-action="export-all"
            disabled={busy || entries.length === 0}
            onClick={() => void exportAll()}
          >
            <Icon name="download" />
            {i.exportBtn}
          </button>
        </Row>
        <Row label={i.secret} hint={i.secretHint} stacked>
          <div class="inline">
            <span class={`mono wrap grow secret${showSecret ? '' : ' masked'}`}>
              {showSecret ? secret : '•'.repeat(32)}
            </span>
            <button
              type="button"
              class="btn small"
              disabled={!keyId}
              onClick={() => void toggleSecret()}
            >
              <Icon name="eye" />
              {showSecret ? t.common.hide : t.common.show}
            </button>
            <button
              type="button"
              class="btn small"
              disabled={!keyId}
              onClick={() => void copySecret()}
            >
              <Icon name={copied === 'secret' ? 'check' : 'copy'} />
              {copied === 'secret' ? t.common.copied : t.common.copy}
            </button>
          </div>
        </Row>
      </Group>

      {!isOff && (
        <Group title={i.off.section}>
          <Row
            label={i.off.row(thisNet)}
            hint={i.off.rowHint(thisNet, otherNetworks.length)}
          >
            <button
              type="button"
              class="btn danger"
              data-action="retire"
              disabled={!keyId}
              onClick={() => {
                setAgreed(false);
                // By default: another identity if there is one and no room for a new one.
                setAfterwards(full ? (others[0]?.keyId ?? '') : '');
                setAsking({ kind: 'retire' });
              }}
            >
              {i.off.button}
            </button>
          </Row>
        </Group>
      )}

      <p class="footnote">
        {i.algorithm}: {i.algorithmValue}
      </p>
    </>
  );
}
