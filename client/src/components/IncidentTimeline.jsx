import { formatDateTime } from '../utils/format';

const ICONS = { opened: '!', acknowledged: '✓', note: '✎', resolved: '●' };

export default function IncidentTimeline({ events }) {
  return (
    <ol className="timeline">
      {events.map((event, index) => (
        <li
          key={`${event.type}-${index}`}
          className={`timeline__item timeline__item--${event.type}`}
        >
          <span className="timeline__icon" aria-hidden="true">
            {ICONS[event.type]}
          </span>
          <div>
            <p className="timeline__message">{event.message}</p>
            <time className="timeline__time" dateTime={event.at}>
              {formatDateTime(event.at)}
            </time>
          </div>
        </li>
      ))}
    </ol>
  );
}
