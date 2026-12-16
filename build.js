#!/usr/bin/env node
// Builds the static results site into ./dist.
//
//   league.yml          league name, logo and scoring rules
//   drivers.yml         optional tidy display names, by iRacing customer ID
//   seasons/*.yml       one file per season: schedule, results files, penalties
//   results/*.json      iRacing results exports, linked from a season's rounds
//
// Usage: npm run build            (add --strict to exit with an error on any problem)
//
// Admins edit everything through Pages CMS and never see this script's output,
// so a mistake never stops the site publishing: the faulty item is skipped and
// listed on dist/checks.html instead.

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { parseIracingResult } from './lib/iracing.js';
import { scoreRound, buildStandings } from './lib/scoring.js';
import {
  renderStandings, renderRound, renderSchedule, renderSeasons, renderRedirect, renderChecks,
} from './lib/render.js';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const OUT = path.join(ROOT, 'dist');
const strict = process.argv.includes('--strict');
const problems = []; // { where, message }

const problem = (where, message) => {
  problems.push({ where, message });
  console.warn(`⚠ ${where}: ${message}`);
};
const fatal = (message) => {
  console.error(`\n✖ ${message}\n`);
  process.exit(1);
};

function readYaml(rel, fallback) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) return fallback;
  try {
    return yaml.load(fs.readFileSync(file, 'utf8')) ?? fallback;
  } catch (e) {
    problem(rel, `couldn't be read, so it was ignored. (${e.message.split('\n')[0]})`);
    return fallback;
  }
}

// Pages CMS stores uploads as "/results/file.json"; turn that into a repository path.
const repoPath = (p) => String(p ?? '').replace(/^\/+/, '');
// YAML turns 2027-01-04 into a Date object; keep dates as plain YYYY-MM-DD text.
const isoDate = (d) => (d instanceof Date ? d.toISOString().slice(0, 10) : d ? String(d) : null);
const num = (v, fallback = 0) => (v === '' || v == null || Number.isNaN(Number(v)) ? fallback : Number(v));

// ── League settings ──────────────────────────────────────────────
const league = readYaml('league.yml', null) ?? fatal('league.yml is missing.');
league.name ||= 'League results';
league.points = (league.points ?? []).map((p) => num(p)).filter((p) => p >= 0);
if (!league.points.length) problem('League settings', 'no points table is set, so every result scores 0.');
league.bonus ??= {};
if (league.logo) {
  league.logo = repoPath(league.logo);
  if (!fs.existsSync(path.join(ROOT, league.logo))) {
    problem('League settings', `the logo "${league.logo}" couldn't be found, so the league name is shown instead.`);
    league.logo = null;
  }
}

// ── Driver display names ─────────────────────────────────────────
const driverNames = new Map(
  (readYaml('drivers.yml', []) || [])
    .filter((d) => d?.iracing_id && d?.name)
    .map((d) => [Number(d.iracing_id), String(d.name).trim()]),
);

// ── Output folder ────────────────────────────────────────────────
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'style.css'), path.join(OUT, 'style.css'));
if (fs.existsSync(path.join(ROOT, 'assets'))) fs.cpSync(path.join(ROOT, 'assets'), path.join(OUT, 'assets'), { recursive: true });
const write = (rel, html) => {
  const file = path.join(OUT, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, html);
};

// ── Seasons ──────────────────────────────────────────────────────
const seasonFiles = fs.existsSync(path.join(ROOT, 'seasons'))
  ? fs.readdirSync(path.join(ROOT, 'seasons')).filter((f) => /\.ya?ml$/.test(f)).sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  : [];
if (!seasonFiles.length) fatal('No seasons found. Add a season in Pages CMS (or a .yml file in seasons/).');

const seasons = [];
for (const file of seasonFiles) {
  const id = file.replace(/\.ya?ml$/, '');
  const cfg = readYaml(`seasons/${file}`, {}) || {};
  const label = cfg.name || id;
  const rules = {
    ...league,
    ...Object.fromEntries(Object.entries(cfg).filter(([k, v]) => ['points', 'drop_rounds', 'min_laps_percent'].includes(k) && v !== '' && v != null)),
    bonus: { ...league.bonus, ...cfg.bonus },
  };
  const penalties = (cfg.penalties ?? []).filter((p) => p && (p.driver || p.round));
  const schedule = (cfg.rounds ?? []).map((r, i) => ({ number: i + 1, track: r?.track, date: isoDate(r?.date), results: r?.results }));

  const rounds = [];
  for (const s of schedule) {
    if (!s.results) continue;
    const where = `${label}, round ${s.number}`;
    const rel = repoPath(s.results);
    let race;
    try {
      const json = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
      race = parseIracingResult(json, rel);
    } catch (e) {
      const why = e.code === 'ENOENT' ? "the results file couldn't be found" : e instanceof SyntaxError ? "the results file is damaged or isn't an iRacing JSON export" : e.message;
      problem(where, `${why}, so this round was left out. Try uploading the JSON from iRacing again.`);
      continue;
    }
    for (const row of race.rows) {
      row.iracingName = row.name;
      if (driverNames.has(row.custId)) row.name = driverNames.get(row.custId);
    }
    const roundPens = penalties.filter((p) => num(p.round) === s.number);
    const { rows, warnings } = scoreRound(race, rules, roundPens);
    for (const w of warnings) problem(where, w);
    rounds.push({
      number: s.number,
      track: s.track || race.track,
      date: race.date ?? s.date,
      subsessionId: race.subsessionId,
      minLapsPercent: rules.min_laps_percent ?? 0,
      rows,
    });
  }
  rounds.forEach((r, i) => {
    r.prev = rounds[i - 1]?.number;
    r.next = rounds[i + 1]?.number;
  });

  for (const p of penalties) {
    if (!rounds.some((r) => r.number === num(p.round))) {
      problem(label, `the penalty for ${p.driver || 'a driver'} is for round ${p.round || '(no round set)'}, which has no results yet, so it hasn't been applied.`);
    }
  }

  const totalRounds = schedule.length;
  const drop = num(rules.drop_rounds);
  const countBest = drop > 0 && totalRounds > drop ? totalRounds - drop : Infinity;
  const season = { id, name: label, car: cfg.car, schedule, totalRounds };
  const standings = buildStandings(rounds, countBest);
  const previous = rounds.length > 1 ? buildStandings(rounds.slice(0, -1), countBest) : null;

  write(`${id}/index.html`, renderStandings({ league, season, standings, previous, rounds, countBest }));
  write(`${id}/schedule.html`, renderSchedule({ league, season, rounds }));
  for (const round of rounds) write(`${id}/r${round.number}.html`, renderRound({ league, season, round }));

  seasons.push({ ...season, roundsHeld: rounds.length, champion: standings[0]?.name, complete: totalRounds > 0 && rounds.length >= totalRounds });
  console.log(`✓ ${label}: ${rounds.length}/${totalRounds} rounds, ${standings.length} drivers`);
}

const current = seasons.find((s) => s.id === league.current_season) ?? seasons.at(-1);
write('seasons.html', renderSeasons({ league, seasons, current }));
write('index.html', renderRedirect(`${current.id}/index.html`, league));
write('checks.html', renderChecks({ league, problems, current }));

// Shown on the workflow run page in GitHub and Pages CMS.
if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = problems.length
    ? ['### Published, with things to check', '', ...problems.map((p) => `- **${p.where}:** ${p.message}`)]
    : ['### Published, no problems found'];
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
}

console.log(`\nSite built in dist/ (current season: ${current.name}).`);
if (problems.length) {
  console.warn(`${problems.length} thing(s) to check, listed above and on checks.html.`);
  if (strict) process.exit(1);
}
