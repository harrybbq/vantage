/**
 * What kind of account is this?
 *
 * Additive keys on S.savingsAccounts[] (27 Dec 2026):
 *   kind       'cash' | 'stocks'
 *   lisa       true for a Lifetime ISA (of either kind)
 *   nearRate   a lower rate used in the forecast while it has a pot due
 *              within five years to pay for
 *   countedTo  'YYYY-MM-DD': planned payments up to and including this
 *              day are already in the balance (typed in, or posted)
 *   paidIn     { '2027': 1050 } paid in per tax year, by its first year
 *   bonusDue   { 'YYYY-MM-DD': 262.5 } government bonus on its way
 *   overDue    { 'YYYY-MM-DD': 200 } overflow from a payment whose first
 *              account is already up to date, still to be posted here
 *
 * An account nobody has marked is read from its name ("LISA", "S&S"), so
 * a Lifetime ISA is protected from the first look. A choice always wins,
 * and reading a name writes nothing.
 *
 * A balance invested in shares does not earn "interest": the rate is an
 * assumption, so it moves the forecast and never today's figure
 * (interest.js asks isInvested).
 */
export const LISA_LIMIT = 4000;
export const LISA_BONUS = 0.25;
export const NEAR_YEARS = 5;

const LISA_NAME = /\blisas?\b|\blifetime\s+isa\b/i;
const STOCKS_NAME = /\bs\s*&\s*s\b|\bstocks?\b|\bshares?\b/i;

export function kindOf(a) {
  const name = String((a && a.name) || '');
  return {
    invested: a && (a.kind === 'stocks' || a.kind === 'cash') ? a.kind === 'stocks' : STOCKS_NAME.test(name),
    lisa: a && typeof a.lisa === 'boolean' ? a.lisa : LISA_NAME.test(name),
  };
}
export const isLisa = a => kindOf(a).lisa;
export const isInvested = a => kindOf(a).invested;

export const KINDS = Object.freeze([
  { id: 'cash', label: 'Cash', kind: 'cash', lisa: false },
  { id: 'stocks', label: 'Stocks & shares', kind: 'stocks', lisa: false },
  { id: 'lisa', label: 'Lifetime ISA, cash', kind: 'cash', lisa: true },
  { id: 'lisa-stocks', label: 'Lifetime ISA, stocks & shares', kind: 'stocks', lisa: true },
]);
export const kindId = a => { const k = kindOf(a); return k.lisa ? (k.invested ? 'lisa-stocks' : 'lisa') : k.invested ? 'stocks' : 'cash'; };
