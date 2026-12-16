// Pure scoring functions: no file access, so they're easy to test.

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const bare = (s) => norm(s).replace(/\d+$/, ''); // iRacing adds digits to duplicate names

/**
 * Find which result row a penalty refers to: by iRacing customer ID, or by name
 * (display name or iRacing name, ignoring case, spacing and trailing digits).
 * Returns undefined if nobody, or more than one driver, matches.
 */
export function matchDriver(rows, driver) {
  const d = norm(driver);
  if (!d) return undefined;
  const byId = rows.find((r) => String(r.custId) === d);
  if (byId) return byId;
  const names = (r) => [r.name, r.iracingName].filter(Boolean);
  for (const key of [norm, bare]) {
    const hits = rows.filter((r) => names(r).some((n) => key(n) === key(driver)));
    if (hits.length) return hits.length === 1 ? hits[0] : undefined;
  }
  return undefined;
}

/**
 * Score a single round.
 * @param race   output of parseIracingResult
 * @param rules  { points: number[], bonus: {pole, fastest_lap, most_laps_led}, min_laps_percent }
 * @param penalties  penalty entries for this round
 * @returns { rows, warnings }
 */
export function scoreRound(race, rules, penalties = []) {
  const warnings = [];
  let rows = race.rows.map((r) => ({
    ...r,
    timePenalty: 0,
    dsq: false,
    deduction: 0,
    notes: [],
    bonuses: [],
  }));

  // 1. Attach penalties to drivers.
  for (const p of penalties) {
    const row = matchDriver(rows, p.driver);
    if (!row) {
      warnings.push(`the penalty for "${p.driver}" doesn't match anyone in this race, so it hasn't been applied. Check the spelling against the results page.`);
      continue;
    }
    if (p.dsq) row.dsq = true;
    if (p.time) row.timePenalty += Number(p.time);
    if (p.points) row.deduction += Math.abs(Number(p.points));
    const parts = [];
    if (p.dsq) parts.push('Disqualified');
    if (p.time) parts.push(`+${p.time}s`);
    if (p.points) parts.push(`-${Math.abs(p.points)} pts`);
    row.notes.push(parts.join(', ') + (p.reason ? `: ${p.reason}` : ''));
  }

  // 2. Apply time penalties. Only drivers on the same lap can swap places, and
  //    only when iRacing gave us a time gap to compare.
  rows = applyTimePenalties(rows, warnings);

  // 3. Disqualified drivers go to the back.
  rows = [...rows.filter((r) => !r.dsq), ...rows.filter((r) => r.dsq)];
  rows.forEach((r, i) => (r.position = i + 1));

  // 4. Points by position for classified finishers.
  const winnerLaps = Math.max(0, ...rows.map((r) => r.laps));
  const minLaps = Math.ceil(((rules.min_laps_percent ?? 0) / 100) * winnerLaps);
  for (const r of rows) {
    r.classified = !r.dsq && r.laps >= minLaps && r.laps > 0;
    r.racePoints = r.classified ? rules.points[r.position - 1] ?? 0 : 0;
    r.bonusPoints = 0;
  }

  // 5. Bonus points (shared if tied, only for classified drivers).
  const bonus = rules.bonus ?? {};
  const eligible = rows.filter((r) => r.classified);
  const award = (winners, pts, label) => {
    if (!pts) return;
    for (const w of winners) {
      w.bonusPoints += pts;
      w.bonuses.push(label);
    }
  };

  award(eligible.filter((r) => r.custId === race.poleCustId), bonus.pole, 'Pole');

  const laps = eligible.filter((r) => r.bestLap);
  const fastest = Math.min(...laps.map((r) => r.bestLap));
  rows.forEach((r) => (r.fastestLap = r.bestLap != null && r.bestLap === fastest));
  award(laps.filter((r) => r.bestLap === fastest), bonus.fastest_lap, 'Fastest lap');

  const mostLed = Math.max(0, ...eligible.map((r) => r.lapsLed));
  if (mostLed > 0) award(eligible.filter((r) => r.lapsLed === mostLed), bonus.most_laps_led, 'Most laps led');

  for (const r of rows) r.points = r.racePoints + r.bonusPoints;
  return { rows, warnings };
}

function applyTimePenalties(rows, warnings) {
  if (!rows.some((r) => r.timePenalty)) return rows;
  const out = [...rows];
  // Group drivers by laps completed; re-sort inside each group by adjusted gap.
  const groups = new Map();
  out.forEach((r) => {
    if (!groups.has(r.laps)) groups.set(r.laps, []);
    groups.get(r.laps).push(r);
  });
  for (const group of groups.values()) {
    if (!group.some((r) => r.timePenalty)) continue;
    const timed = group.filter((r) => r.interval != null || r.finish === 1);
    for (const r of group) {
      if (r.timePenalty && !timed.includes(r)) {
        warnings.push(`the time penalty for ${r.name} couldn't be applied because they were lapped or retired (iRacing gives no time gap). Use a points penalty instead.`);
      }
    }
    const slots = timed.map((r) => out.indexOf(r)).sort((a, b) => a - b);
    const gap = (r) => (r.finish === 1 ? 0 : r.interval) + r.timePenalty;
    timed.sort((a, b) => gap(a) - gap(b));
    slots.forEach((slot, i) => (out[slot] = timed[i]));
  }
  return out;
}

/**
 * Build championship standings from scored rounds.
 * @param rounds  [{ number, rows }] in round order (rows from scoreRound)
 * @param countBest  how many results count (Infinity for all)
 */
export function buildStandings(rounds, countBest = Infinity) {
  const drivers = new Map();
  for (const round of rounds) {
    for (const r of round.rows) {
      if (!drivers.has(r.custId)) {
        drivers.set(r.custId, { custId: r.custId, name: r.name, results: {}, deductions: 0 });
      }
      const d = drivers.get(r.custId);
      d.name = r.name; // keep the most recent display name
      d.results[round.number] = { points: r.points, position: r.position, dsq: r.dsq, classified: r.classified };
      d.deductions += r.deduction;
    }
  }

  const table = [...drivers.values()].map((d) => {
    const scored = Object.entries(d.results)
      .map(([round, res]) => ({ round: Number(round), points: res.points }))
      .sort((a, b) => b.points - a.points || a.round - b.round);
    const dropped = new Set(scored.slice(countBest).map((s) => s.round));
    for (const [round, res] of Object.entries(d.results)) res.dropped = dropped.has(Number(round));
    const counted = scored.slice(0, countBest).reduce((sum, s) => sum + s.points, 0);
    const finishes = Object.values(d.results).filter((r) => r.classified).map((r) => r.position);
    return {
      ...d,
      total: counted - d.deductions,
      starts: Object.keys(d.results).length,
      wins: finishes.filter((p) => p === 1).length,
      podiums: finishes.filter((p) => p <= 3).length,
      finishes,
    };
  });

  table.sort((a, b) => b.total - a.total || countback(a.finishes, b.finishes) || a.name.localeCompare(b.name));
  table.forEach((d, i) => (d.position = i + 1));
  return table;
}

// Most wins, then most 2nds, and so on.
function countback(a, b) {
  const max = Math.max(0, ...a, ...b);
  for (let p = 1; p <= max; p++) {
    const diff = b.filter((x) => x === p).length - a.filter((x) => x === p).length;
    if (diff) return diff;
  }
  return 0;
}
