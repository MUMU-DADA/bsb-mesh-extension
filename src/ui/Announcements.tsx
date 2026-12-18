/**
 * What the anchor nodes of the network announce, shown at the top of the popup and the settings
 * page. Takes no room when there is nothing unread. Closing one is remembered by the background
 * worker; an announcement that is changed shows again.
 */
import { useEffect, useState } from 'preact/hooks';
import { announcementKey, type Announcement } from '../core/announcements';
import type { MessageCatalog } from '../i18n';
import { ask } from '../messaging/channel';
import type { AnnouncementsResponse } from '../messaging/protocol';
import { Icon } from './kit';

export function Announcements(props: { t: MessageCatalog; compact?: boolean }) {
  const a = props.t.common.announcement;
  const [items, setItems] = useState<Announcement[]>([]);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    void ask<AnnouncementsResponse>({ type: 'GET_ANNOUNCEMENTS' })
      .then((res) => setItems(res?.announcements ?? []))
      .catch(() => undefined);
  }, []);

  const dismiss = (key: string) => {
    // Gone from view at once; the background worker remembers.
    setItems((shown) => shown.filter((item) => announcementKey(item) !== key));
    void ask<AnnouncementsResponse>({ type: 'DISMISS_ANNOUNCEMENT', key }).catch(() => undefined);
  };

  if (items.length === 0) return null;
  return (
    <div class={`notices${props.compact ? ' compact' : ''}`}>
      {items.map((item) => {
        const key = announcementKey(item);
        const wide = !props.compact || open === key;
        return (
          <div class={`notice ${item.level}`} key={key} role="status">
            <Icon name={item.level === 'info' ? 'info' : 'warn'} />
            <div class="notice-text">
              <div class="notice-title">
                <span class="notice-level">{a.levels[item.level]}</span>
                <strong>{item.title}</strong>
              </div>
              {item.text && (
                <p
                  class={wide ? '' : 'clamped'}
                  onClick={() => setOpen(open === key ? null : key)}
                >
                  {item.text}
                </p>
              )}
              <div class="notice-foot">
                <span>{a.from(item.anchorName)}</span>
                {item.link && (
                  <a href={item.link} target="_blank" rel="noopener noreferrer">
                    {a.details}
                    <Icon name="external" size={12} />
                  </a>
                )}
              </div>
            </div>
            <button
              type="button"
              class="btn quiet small icon-only"
              title={a.dismiss}
              aria-label={a.dismiss}
              onClick={() => dismiss(key)}
            >
              <Icon name="close" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
