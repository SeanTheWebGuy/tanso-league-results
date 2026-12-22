// Reads an iRacing event result export (the JSON you download from the
// results page, or a raw Data API response) into a simple, flat shape.

const QUALI_TYPES = /qualif/i;
const RACE_TYPES = /race/i;

// iRacing stores times in ten-thousandths of a second; -1 means "no time".
const toSeconds = (t) => (typeof t === 'number' && t > 0 ? t / 10000 : null);

export function parseIracingResult(json, source = 'result file') {
  const data = json?.data ?? json; // website exports wrap everything in "data"
  const sessions = data?.session_results;
  if (!Array.isArray(sessions)) {
    throw new Error(`${source}: this doesn't look like an iRacing event result (no session_results found).`);
  }

  // The main race is simsession_number 0. Fall back to the last race-type session.
  const races = sessions.filter((s) => RACE_TYPES.test(s.simsession_type_name ?? s.simsession_name ?? ''));
  const race = sessions.find((s) => s.simsession_number === 0) ?? races.at(-1);
  if (!race) throw new Error(`${source}: no race session found.`);

  const quali = sessions.find((s) => QUALI_TYPES.test(s.simsession_type_name ?? s.simsession_name ?? ''));

  const rows = (race.results ?? [])
    .map((r) => ({
      custId: r.cust_id,
      name: r.display_name,
      car: r.car_name ?? '',
      finish: r.finish_position + 1, // iRacing positions are zero-based
      start: r.starting_position >= 0 ? r.starting_position + 1 : null,
      laps: r.laps_complete ?? 0,
      lapsLed: r.laps_lead ?? 0,
      incidents: r.incidents ?? 0,
      bestLap: toSeconds(r.best_lap_time),
      interval: toSeconds(r.interval), // gap to the winner, null if lapped/unknown
      status: r.reason_out ?? 'Running',
      irating: r.oldi_rating > 0 ? r.oldi_rating : null, // iRating going into the race
    }))
    .sort((a, b) => a.finish - b.finish);

  // Pole: P1 in qualifying if there was one, otherwise whoever started first.
  let poleCustId = null;
  const qualiP1 = quali?.results?.find((r) => r.finish_position === 0 && r.best_lap_time > 0);
  if (qualiP1) poleCustId = qualiP1.cust_id;
  else poleCustId = rows.find((r) => r.start === 1)?.custId ?? null;

  return {
    subsessionId: data.subsession_id ?? null,
    date: data.start_time ? data.start_time.slice(0, 10) : null,
    track: [data.track?.track_name, data.track?.config_name].filter(Boolean).join(' – '),
    rows,
    poleCustId,
  };
}
