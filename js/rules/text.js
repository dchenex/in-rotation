// Small helpers for dates and for comparing names that are written slightly differently.
// Used by every other rule file. Nothing here touches the network or the page.

const pad = n => String(n).padStart(2, '0');

/** Today's date where you are, as YYYY-MM-DD. */
export function localDate(now) {
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

/** The date some days after (or before, with a minus) another. */
export function addDays(date, days) {
  const [year, month, day] = date.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}

/** The first day of the month two before this one, so the shelves always hold three months. */
export function threeMonths(today) {
  const [year, month] = today.split('-').map(Number);
  return new Date(Date.UTC(year, month - 3, 1)).toISOString().slice(0, 10);
}

/** "Beyoncé & JAY-Z!" becomes "beyonce and jay z", so two spellings of one name match. */
export function normalize(text) {
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  // Titles made only of symbols, such as "÷", would vanish, so keep those as they are.
  return plain || text.toLowerCase().trim();
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "2026-12-26" becomes "Dec 26". */
export function shortDate(date) {
  const [, month, day] = date.split('-').map(Number);
  return month ? `${MONTHS[month - 1]} ${day}` : '';
}

/** "2026-12-26" becomes "Dec 26, 2026". */
export function longDate(date) {
  return date ? `${shortDate(date)}, ${date.slice(0, 4)}` : '';
}

/** "2026-12" becomes "December 2026". */
export function monthName(month) {
  const [year, number] = month.split('-').map(Number);
  return new Date(Date.UTC(year, number - 1, 1)).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });
}

/** "1 single", "2 singles", "1,470 times". */
export function count(n, one, many = `${one}s`) {
  return `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
}
