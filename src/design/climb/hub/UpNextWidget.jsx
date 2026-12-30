/**
 * Up next: the clock leads. The next things on the calendar (the console's
 * own list, console/hub/UpNextWidget.jsx upcoming), the time and day on the
 * left, a stripe in the event's colour, what it is. The next trip leads as
 * a picture only when the Hub has no trips card of its own (`tripShown`).
 */
import { useMemo } from 'react';
import Icon from '../../../components/Icon';
import { todayIso } from '../../../lib/calendar/events';
import { upcoming, nextTrip } from '../../console/hub/UpNextWidget';
import { dayWord } from '../../../lib/hub/glance';

const noon = iso => new Date(`${iso}T12:00`);
const short = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

export default function UpNextWidget({ S, navigate, size, tripShown = false }) {
  const now = new Date(), today = todayIso(now);
  const trip = tripShown ? null : nextTrip(S, today);
  const items = useMemo(() => upcoming(S, now, size === 'small' ? 2 : trip ? 3 : 4),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [S.calendarEvents, S.calendarSpans, S.subscriptions, S.holidays, today, size, !!trip]);
  const go = () => navigate?.('track');
  if (!trip && !items.length) return <p className="cx-hub-empty">Nothing coming up in the next 60 days.</p>;
  const days = trip ? Math.round((noon(trip.from) - noon(today)) / 86400000) : null;
  const img = trip && /^(https?:|data:image\/)/i.test(trip.imageUrl || '') ? trip.imageUrl : null;
  const place = trip ? trip.name || trip.dest || trip.destination || 'Trip' : '';
  return (
    <div className="cx-hub-upnext">
      {trip && (
        <button type="button" className={`cx-hub-trip${img ? ' has-img' : ''}`} onClick={go} style={img ? { backgroundImage: `url("${img.replace(/"/g, '%22')}")` } : undefined}
                aria-label={`${place}, ${days === 0 ? 'today' : `in ${days} ${days === 1 ? 'day' : 'days'}`}. Open the calendar`}>
          <span className="cx-hub-trip-ov" aria-hidden="true" />
          <span className="cx-hub-trip-txt">
            <span className="cx-hub-trip-nm">{place}</span>
            <span className="cx-hub-trip-dt">{short(noon(trip.from))}{trip.to && trip.to !== trip.from ? ` to ${short(noon(trip.to))}` : ''}</span>
          </span>
          <span className="cx-hub-trip-in">{days === 0 ? 'Today' : <><span className="cx-num">{days}</span> <small>{days === 1 ? 'day' : 'days'}</small></>}</span>
        </button>
      )}
      {items.length > 0 && (size !== 'small' || !trip) && (
        <ul className="cx-hub-list cx-un">
          {items.map(it => {
            const time = (/ (\d\d:\d\d)/.exec(it.sort) || [])[1], day = dayWord(it.iso, now);
            // What the console's line says after the day: "3 days" for a stretch, the amount for a bill.
            const more = !time && it.right.includes(' · ') ? it.right.split(' · ')[1] : 'All day';
            return (
              <li key={it.key}>
                <button type="button" className="cx-hub-row" onClick={go}>
                  <span className="cx-un-w"><b>{time || day}</b><small>{time ? day : more}</small></span>
                  <i className="cx-un-c" style={{ background: it.colour }} aria-hidden="true" />
                  <span className="cx-un-t">{it.title}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {size === 'small' && <button type="button" className="cx-hub-more" onClick={go}>Calendar <Icon name="chevron-right" size={14} /></button>}
    </div>
  );
}
