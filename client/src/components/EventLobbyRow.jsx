import { ChevronRightIcon } from './Icons';
import { EventSwatch } from './EventBanner';
import { useSeasonalEvent, eventSettings, eventModeLabel, endsLabel } from '../utils/seasonalEvent';
import { useT } from '../i18n';
import './EventBanner.css';

// One compact row in the Lobby mode list while a festival event runs. onPick(settings) gets the
// room settings for the event's mode (the Lobby opens Make room with it, or the bot for Classic).
export default function EventLobbyRow({ onPick }) {
  const { event, progress } = useSeasonalEvent();
  const t = useT();
  if (!event) return null;
  const status = progress.done ? t('event.goalReached') : progress.label;
  return (
    <button
      type="button"
      className="mode-card mode-card-wide event-row"
      onClick={() => onPick?.(eventSettings(event))}
      title={event.copy.banner}
    >
      <EventSwatch themeId={event.themeId} className="event-row-swatch" />
      <span className="mode-text">
        <span className="mode-label event-row-label">
          <span className="event-row-name">{event.name}</span>
          <span className={`tag ${progress.done ? 'tag-ok' : 'tag-brass'}`}>{status}</span>
        </span>
        <span className="mode-desc event-row-desc">
          {eventModeLabel(event)} · {endsLabel(event)}
        </span>
      </span>
      <ChevronRightIcon size={18} className="mode-arrow" />
    </button>
  );
}
