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

/** "Beyoncé & JAY-Z!" becomes "beyonce and jay z", so two spellings of one name match. */
export function normalize(text) {
  const plain = text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC')
    .replace(/&/g, ' and ').replace(/['’‘`]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
  // Titles made only of symbols, such as "÷", would vanish, so keep those as they are.
  return plain || text.toLowerCase().trim();
}
