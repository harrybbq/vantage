/** Calendar days as 'YYYY-MM-DD' strings: they sort, compare and never meet a time zone. Pure. */
const pad = n => String(n).padStart(2, '0');
export const isIso = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
export const isoOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const isoDay = ts => isoOf(new Date(ts));
const parts = iso => iso.split('-').map(Number);
export const dayAt = iso => { const [y, m, d] = parts(iso); return new Date(y, m - 1, d); };
export const daysBetween = (a, b) => { const [y, m, d] = parts(a), [Y, M, D] = parts(b); return Math.round((Date.UTC(Y, M - 1, D) - Date.UTC(y, m - 1, d)) / 86400000); };

/** 'YYYY-MM' */
export const ymOf = iso => iso.slice(0, 7);
export const addYm = (ym, n) => { const [y, m] = ym.split('-').map(Number); const i = y * 12 + (m - 1) + n; return `${Math.floor(i / 12)}-${pad((i % 12) + 1)}`; };
export const monthsApart = (a, b) => { const [y, m] = a.split('-').map(Number), [Y, M] = b.split('-').map(Number); return (Y * 12 + M) - (y * 12 + m); };
export const monthEnd = ym => { const [y, m] = ym.split('-').map(Number); return `${ym}-${pad(new Date(y, m, 0).getDate())}`; };
/** The same day `n` months on, or the month's last day when it has no such day. */
export function addMonthsIso(iso, n) {
  const ym = addYm(ymOf(iso), n), last = monthEnd(ym);
  const want = `${ym}-${iso.slice(8)}`;
  return want > last ? last : want;
}

/** The UK tax year a day falls in, named by the year it began: 6 April to 5 April. */
export const taxYearOf = iso => { const y = Number(iso.slice(0, 4)); return String(iso.slice(5) >= '04-06' ? y : y - 1); };
/** '2027' → '2027/28' */
export const taxYearLabel = y => `${y}/${pad((Number(y) + 1) % 100)}`;
