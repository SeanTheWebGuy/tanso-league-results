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
 * Give each row its class and display name from a season's entry list
 * ({ name, iracing_id, class }), matching by iRacing ID, or by name if no ID.
 */
function assignEntries(rows, entries, warnings) {
  for (const e of entries) {
    if (!e?.name && !e?.iracing_id) continue;
    const row = e.iracing_id ? rows.find((r) => Number(r.custId) === Number(e.iracing_id)) : matchDriver(rows, e.name);
    if (!row) continue; // didn't race this round
    if (row.entry) {
      warnings.push(`${row.name} matches more than one entry on the entry list. Give each entry its iRacing ID.`);
      continue;
    }
    row.entry = e;
    row.cls = e.class || null;
    if (e.name) row.name = String(e.name).trim();
  }
  for (const r of rows) {
    if (!r.entry) warnings.push(`${r.name} raced but isn't on the entry list, so they scored no class points. Add them to the season's entry list with their class.`);
    else if (!r.cls) warnings.push(`${r.name} has no class on the entry list, so they scored no class points.`);
  }
}

// Gap to the winner in seconds after time penalties; null if lapped or unknown.
const gapOf = (r) => (r.finish === 1 ? 0 : r.interval == null ? null : r.interval) ?? null;
const adjustedGap = (r) => (gapOf(r) == null ? null : gapOf(r) + r.timePenalty);

/**
 * Score a single round.
 * @param race   output of parseIracingResult
 * @param rules  {
 *   points: number[],
 *   bonus: { pole, fastest_lap, most_laps_led },
 *   clean_bonus: { tiers: [{ seconds, points }], same_lap, measured_from: 'race_winner' | 'class_winner' },
 *   min_laps_percent
 * }
 * @param penalties  penalty entries for this round
 * @param entries  the season's entry list, or null for a race without classes.
 *                 With an entry list, points are scored by position within class.
 * @param options  { overall: true } to score everyone by overall position, ignoring
 *                 class (the entry list still sets names and class badges).
 * @returns { rows, warnings }
 */
export function scoreRound(race, rules, penalties = [], entries = null, { overall = false } = {}) {
  const warnings = [];
  const classMode = Array.isArray(entries);
  const byClass = classMode && !overall;
  let rows = race.rows.map((r) => ({
    ...r,
    cls: null,
    classPosition: null,
    timePenalty: 0,
    dsq: false,
    deduction: 0,
    notes: [],
    info: [],
    bonuses: [],
  }));
  if (classMode) assignEntries(rows, entries, warnings);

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

  // 4. Position within class (disqualified drivers are already at the back).
  if (classMode) {
    const counts = {};
    for (const r of rows) if (r.cls) r.classPosition = counts[r.cls] = (counts[r.cls] ?? 0) + 1;
  }

  // 5. Points by position (within class, if there are classes) for classified finishers.
  const winnerLaps = Math.max(0, ...rows.map((r) => r.laps));
  const minLaps = Math.ceil(((rules.min_laps_percent ?? 0) / 100) * winnerLaps);
  for (const r of rows) {
    r.classified = !r.dsq && r.laps >= minLaps && r.laps > 0;
    const scoringPos = byClass ? r.classPosition : r.position;
    r.racePoints = r.classified && scoringPos ? rules.points[scoringPos - 1] ?? 0 : 0;
    r.bonusPoints = 0;
  }

  // 6. Bonus points (shared if tied, only for classified drivers who can score).
  const bonus = rules.bonus ?? {};
  const eligible = rows.filter((r) => r.classified && (!byClass || r.cls));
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

  // Clean race bonus: 0 incidents, scored by gap to the leader at the finish.
  const clean = rules.clean_bonus;
  if (clean && (clean.same_lap || clean.tiers?.length)) {
    const tiers = (clean.tiers ?? [])
      .filter((t) => Number(t?.points) > 0 && Number(t?.seconds) >= 0)
      .sort((a, b) => a.seconds - b.seconds);
    const fromClassWinner = clean.measured_from === 'class_winner' && byClass;
    for (const r of eligible) {
      if (r.incidents !== 0) continue;
      const leader = fromClassWinner ? rows.find((x) => x.cls === r.cls) : rows[0];
      if (!leader || r.laps < leader.laps) continue; // must be on the leader's lap
      const a = adjustedGap(r);
      const b = adjustedGap(leader);
      const gap = a != null && b != null ? a - b : null;
      const tier = gap == null ? null : tiers.find((t) => gap <= Number(t.seconds));
      const pts = tier ? Number(tier.points) : Number(clean.same_lap) || 0;
      award([r], pts, tier ? `Clean, within ${tier.seconds}s` : 'Clean, same lap');
    }
  }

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
 * Car change rule: each driver may change car a limited number of times, and
 * only up to a given round. Any other change costs a points deduction.
 * Works across a season's rounds in order; adds deductions and notes to rows.
 * @param rounds  [{ number, rows }] in round order
 * @param rule    { free_changes, free_until_round, penalty }
 */
export function applyCarChangeRule(rounds, rule) {
  const penalty = Number(rule?.penalty) || 0;
  if (!penalty) return;
  const freeChanges = Number(rule.free_changes) || 0;
  const freeUntil = Number(rule.free_until_round) || 0;
  const history = new Map(); // custId -> { car, changes }
  for (const round of rounds) {
    for (const r of round.rows) {
      if (!r.car) continue;
      const h = history.get(r.custId);
      if (!h) {
        history.set(r.custId, { car: r.car, changes: 0 });
        continue;
      }
      if (h.car === r.car) continue;
      h.changes += 1;
      const change = `Car change (${h.car} → ${r.car})`;
      if (h.changes <= freeChanges && round.number <= freeUntil) {
        r.info.push(`${change}: allowed`);
      } else {
        r.deduction += penalty;
        r.notes.push(`${change}: -${penalty} pts`);
      }
      h.car = r.car;
    }
  }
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
