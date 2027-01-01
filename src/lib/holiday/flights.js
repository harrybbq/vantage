/**
 * What a trip's flight line says about its first and last day, so no card
 * calls a day with a 06:55 flight empty. The line is free text ("LS1435,
 * 06:55 LBA to LIS"); only a time in it is read, as the time out. A day
 * that already has a travel plan of its own is left alone.
 *   flightOn(trip, iso) → { id, kind: 'travel', time, title } | null
 * Pure; nothing is stored. flights.test.mjs.
 */
export function flightOn(trip, iso) {
  if (!trip || !trip.flight || !trip.from || !trip.to || trip.from === trip.to) return null;
  if ((trip.items || []).some(x => x && x.day === iso && x.kind === 'travel')) return null;
  const city = String(trip.dest || '').split(',')[0].trim();
  if (iso === trip.from) {
    const t = /\b([01]\d|2[0-3]):[0-5]\d\b/.exec(trip.flight);
    return { id: 'fly-out', kind: 'travel', time: t ? t[0] : '', title: city ? `Fly to ${city}` : 'Fly out' };
  }
  return iso === trip.to ? { id: 'fly-home', kind: 'travel', time: '', title: 'Fly home' } : null;
}
