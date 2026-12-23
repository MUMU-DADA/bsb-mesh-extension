/**
 * "There is a newer version", at the top of the popup and of the settings page. Only for copies whose
 * user has to update them (`core/update.ts`), and gone for good once closed: until the next version.
 */
import { useEffect, useState } from 'preact/hooks';
import type { MessageCatalog } from '../i18n';
import { ask } from '../messaging/channel';
import type { UpdateResponse } from '../messaging/protocol';
import { Icon } from './kit';

/** What to tell the user by itself; `null`: nothing. Looks for it if it is time to. */
export function useUpdateToOffer(active = true): [UpdateResponse | null, () => void] {
  const [update, setUpdate] = useState<UpdateResponse | null>(null);
  useEffect(() => {
    if (!active) return;
    let alive = true;
    const take = (answer: UpdateResponse) => {
      if (alive) setUpdate(answer);
    };
    // What is known shows at once; looking may take a few seconds.
    void ask<UpdateResponse>({ type: 'GET_UPDATE' })
      .then(take)
      .then(() => ask<UpdateResponse>({ type: 'GET_UPDATE', look: 'auto' }))
      .then(take)
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [active]);
  const offered =
    update?.keeper === 'user' && update.newer !== null && !update.hidden ? update : null;
  const hide = () => {
    if (!offered?.newer) return;
    setUpdate({ ...offered, hidden: true });
    void ask({ type: 'HIDE_UPDATE', version: offered.newer }).catch(() => undefined);
  };
  return [offered, hide];
}

export function UpdateNotice(props: { t: MessageCatalog; compact?: boolean; onOpen: () => void }) {
  const u = props.t.common.update;
  const [offered, hide] = useUpdateToOffer();
  if (!offered?.newer) return null;
  return (
    <div class={`notices${props.compact ? ' compact' : ''}`}>
      <div class="notice update" role="status" data-update-notice>
        <Icon name="download" />
        <div class="notice-text">
          <div class="notice-title">
            <strong>{u.there(offered.newer)}</strong>
            <span class="notice-level">{u.yours(offered.current)}</span>
          </div>
        </div>
        <button type="button" class="btn small" onClick={props.onOpen}>
          {u.how}
        </button>
        <button
          type="button"
          class="btn quiet small icon-only"
          title={u.hide}
          aria-label={u.hide}
          onClick={hide}
        >
          <Icon name="close" />
        </button>
      </div>
    </div>
  );
}
