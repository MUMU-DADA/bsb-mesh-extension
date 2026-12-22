import { Icon } from '../../../ui/kit';
import { QuietPage, Row, type SectionProps } from './shared';

export function CreatorsSection({ t, settings, save }: SectionProps) {
  const c = t.options.creators;
  const list = settings.whitelistedChannels;
  return (
    <QuietPage title={t.options.nav.creators} lead={c.intro}>
      {list.length === 0 && (
        <div class="blank">
          <Icon name="heart" size={22} />
          <p>{c.empty}</p>
        </div>
      )}
      {list.map((ch) => (
        <Row
          key={`${ch.service}:${ch.id}`}
          label={
            <>
              {ch.name || ch.id}
              <span class="tag">{t.common.siteNames[ch.service] ?? ch.service}</span>
            </>
          }
          hint={<span class="mono">{ch.id}</span>}
        >
          <button
            type="button"
            class="btn small danger"
            onClick={() =>
              void save({
                whitelistedChannels: list.filter(
                  (item) => !(item.service === ch.service && item.id === ch.id),
                ),
              })
            }
          >
            {t.common.remove}
          </button>
        </Row>
      ))}
    </QuietPage>
  );
}
