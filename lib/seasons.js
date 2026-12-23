// Ordering seasons and choosing which one the home page shows. Pure functions.

const firstDate = (season) => season.schedule.map((r) => r.date).filter(Boolean).sort()[0] ?? null;

/** Order seasons by the date of their first round; seasons with no dates keep their file order, at the end. */
export function orderSeasons(seasons) {
  return seasons
    .map((s, i) => ({ s, i, d: firstDate(s) }))
    .sort((a, b) => (a.d && b.d ? a.d.localeCompare(b.d) || a.i - b.i : a.d ? -1 : b.d ? 1 : a.i - b.i))
    .map((x) => x.s);
}

/** Add days to a YYYY-MM-DD date. */
export function addDays(date, days) {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Today's date in the UK, as YYYY-MM-DD. */
export function ukToday(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(now);
}

/**
 * The season the home page shows: the one with the next race, counting races up to
 * `graceDays` ago so the latest results stay on the home page for a few days.
 * Falls back to the latest season if nothing is coming up.
 */
export function pickCurrentSeason(ordered, today, graceDays = 3) {
  const from = addDays(today, -graceDays);
  let best = null;
  for (const s of ordered) {
    for (const r of s.schedule) {
      if (r.date && r.date >= from && (!best || r.date < best.date)) best = { s, date: r.date };
    }
  }
  return best?.s ?? ordered.at(-1);
}

/**
 * Seasons running now, for the homepage: ones that haven't finished (a race on or
 * after `graceDays` ago) and start within `leadDays` (so a new season shows up a
 * couple of weeks before its first race, while entries are open).
 */
export function runningSeasons(ordered, today, { graceDays = 3, leadDays = 14 } = {}) {
  const from = addDays(today, -graceDays);
  const until = addDays(today, leadDays);
  return ordered.filter((s) => {
    const dates = s.schedule.map((r) => r.date).filter(Boolean).sort();
    return dates.length && dates.at(-1) >= from && dates[0] <= until;
  });
}

/** A season's next race on or after today, if it has one. */
export const nextRace = (season, today) => season.schedule.filter((r) => r.date && r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
