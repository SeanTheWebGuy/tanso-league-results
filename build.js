#!/usr/bin/env node
// Builds the static results site into ./dist from league.yml and the seasons folder.
// Usage: npm run build            (add --strict to fail on warnings)

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { parseIracingResult } from './lib/iracing.js';
import { scoreRound, buildStandings } from './lib/scoring.js';
import { renderStandings, renderRound, renderSchedule, renderSeasons, renderRedirect } from './lib/render.js';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(ROOT, 'dist');
const strict = process.argv.includes('--strict');

const readYaml = (file, fallback) => {
  if (!fs.existsSync(file)) return fallback;
  try {
    return yaml.load(fs.readFileSync(file, 'utf8')) ?? fallback;
  } catch (e) {
    fail(`${path.relative(ROOT, file)} has a formatting problem:\n${e.message}`);
  }
};

function fail(msg) {
  console.error(`\n✖ ${msg}\n`);
  process.exit(1);
}

const league = readYaml(path.join(ROOT, 'league.yml'), null) ?? fail('league.yml is missing.');
if (!Array.isArray(league.points)) fail('league.yml needs a "points" list.');

const seasonsDir = path.join(ROOT, 'seasons');
const seasonIds = fs
  .readdirSync(seasonsDir, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort();
if (!seasonIds.length) fail('No seasons found. Create a folder in seasons/ with a season.yml inside.');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'style.css'), path.join(OUT, 'style.css'));
// Images and other files in assets/ are published as they are.
if (fs.existsSync(path.join(ROOT, 'assets'))) fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });
if (league.logo && !fs.existsSync(path.join(ROOT, league.logo))) {
  fail(`league.yml says the logo is "${league.logo}", but there's no file with that name.`);
}

const write = (rel, html) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
};

let warningCount = 0;
const seasons = [];

for (const id of seasonIds) {
  const dir = path.join(seasonsDir, id);
  const cfg = readYaml(path.join(dir, 'season.yml'), {});
  const rules = { ...league, ...cfg, bonus: { ...league.bonus, ...cfg.bonus } };
  const penalties = readYaml(path.join(dir, 'penalties.yml'), []) ?? [];

  // Result files are named round-01.json, round-02.json, ...
  const resultsDir = path.join(dir, 'results');
  const files = fs.existsSync(resultsDir) ? fs.readdirSync(resultsDir).filter((f) => f.endsWith('.json')) : [];
  const rounds = [];
  for (const file of files) {
    const match = file.match(/(\d+)\.json$/);
    if (!match) {
      console.warn(`⚠ ${id}/results/${file}: name it like round-01.json so we know which round it is. Skipped.`);
      warningCount++;
      continue;
    }
    const number = Number(match[1]);
    const rel = `seasons/${id}/results/${file}`;
    let json;
    try {
      json = JSON.parse(fs.readFileSync(path.join(resultsDir, file), 'utf8'));
    } catch (e) {
      fail(`${rel} isn't valid JSON. Re-download it from iRacing. (${e.message})`);
    }
    let race;
    try {
      race = parseIracingResult(json, rel);
    } catch (e) {
      fail(e.message);
    }
    const scheduled = cfg.rounds?.[number - 1] ?? {};
    if (scheduled.date instanceof Date) scheduled.date = scheduled.date.toISOString().slice(0, 10);
    const roundPens = penalties.filter((p) => Number(p.round) === number);
    const { rows, warnings } = scoreRound(race, rules, roundPens);
    for (const w of warnings) console.warn(`⚠ ${id} round ${number}: ${w}`);
    warningCount += warnings.length;
    rounds.push({
      number,
      track: scheduled.track || race.track,
      date: race.date ?? scheduled.date,
      subsessionId: race.subsessionId,
      minLapsPercent: rules.min_laps_percent ?? 0,
      rows,
      warnings,
    });
  }
  rounds.sort((a, b) => a.number - b.number);
  rounds.forEach((r, i) => {
    r.prev = rounds[i - 1]?.number;
    r.next = rounds[i + 1]?.number;
  });

  // Penalties for rounds with no results yet are probably typos.
  for (const p of penalties) {
    if (!rounds.some((r) => r.number === Number(p.round))) {
      console.warn(`⚠ ${id}: penalty for ${p.driver} refers to round ${p.round}, which has no results.`);
      warningCount++;
    }
  }

  // YAML turns 2026-01-08 into a Date object; keep dates as plain YYYY-MM-DD text.
  const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d) : null);
  const schedule = (cfg.rounds ?? []).map((r, i) => ({ number: i + 1, ...r, date: isoDate(r?.date) }));
  for (const r of rounds) if (!schedule.some((s) => s.number === r.number)) schedule.push({ number: r.number });
  schedule.sort((a, b) => a.number - b.number);
  const totalRounds = Math.max(schedule.length, rounds.length);
  const drop = Number(rules.drop_rounds ?? 0);
  const countBest = drop > 0 ? Math.max(1, totalRounds - drop) : Infinity;

  const season = { id, name: cfg.name ?? id, car: cfg.car, schedule, totalRounds };
  const standings = buildStandings(rounds, countBest);
  const previous = rounds.length > 1 ? buildStandings(rounds.slice(0, -1), countBest) : null;

  write(`${id}/index.html`, renderStandings({ league, season, standings, previous, rounds, countBest }));
  write(`${id}/schedule.html`, renderSchedule({ league, season, rounds }));
  for (const round of rounds) write(`${id}/r${round.number}.html`, renderRound({ league, season, round }));

  seasons.push({
    ...season,
    roundsHeld: rounds.length,
    champion: standings[0]?.name,
    complete: rounds.length >= totalRounds,
  });
  console.log(`✓ ${season.name}: ${rounds.length}/${totalRounds} rounds, ${standings.length} drivers`);
}

const current = seasons.find((s) => s.id === league.current_season) ?? seasons.at(-1);
write('seasons.html', renderSeasons({ league, seasons, current }));
write('index.html', renderRedirect(`${current.id}/index.html`, league));

console.log(`\nSite built in dist/ (current season: ${current.name}).`);
if (warningCount) {
  console.warn(`${warningCount} warning(s) above.`);
  if (strict) process.exit(1);
}
