#!/usr/bin/env node
// Builds the static results site into ./dist.
//
//   league.yml          league name, logo and scoring rules
//   seasons/*.yml       one file per season: entry list (with classes), schedule,
//                       results files and penalties
//   results/*.json      iRacing results exports, linked from a season's rounds
//
// Usage: npm run build            (add --strict to exit with an error on any problem)
//
// Admins edit everything through Pages CMS and never see this script's output,
// so a mistake never stops the site publishing: the faulty item is skipped and
// listed on dist/checks.html instead.

import fs from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import yaml from 'js-yaml';
import { parseIracingResult } from './lib/iracing.js';
import { scoreRound, buildStandings, applyCarChangeRule } from './lib/scoring.js';
import { readEntryCsv, matchClass } from './lib/entries.js';
import { iOverlayCsv } from './lib/ioverlay.js';
import { readMembers, resolveEntries, signupFor, isSeason } from './lib/members.js';
import { orderSeasons, pickCurrentSeason, runningSeasons, ukToday } from './lib/seasons.js';
import {
  renderStandings, renderRound, renderSchedule, renderSeasons, renderRedirect, renderChecks, renderEntries, renderPastSeasons, setAssetVersion,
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

// One line explaining the clean race bonus, shown under each results table.
function describeCleanBonus(clean) {
  if (!clean) return '';
  const from = clean.measured_from === 'class_winner' ? 'their class winner' : 'the race winner';
  const parts = (clean.tiers ?? [])
    .filter((t) => Number(t?.points) > 0)
    .sort((a, b) => a.seconds - b.seconds)
    .map((t) => `+${t.points} within ${t.seconds}s`);
  if (Number(clean.same_lap) > 0) parts.push(`+${clean.same_lap} on the same lap`);
  return parts.length ? `Clean race bonus (0 incidents): ${parts.join(', ')} of ${from}.` : '';
}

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

// Menu links to other sites (website, Discord). Only http(s) links are used.
const isUrl = (u) => /^https?:\/\/[^\s]+$/i.test(String(u ?? '').trim());
league.links = (league.links ?? []).filter((l) => l && (l.label || l.url)).flatMap((l) => {
  const url = String(l.url ?? '').trim();
  if (!isUrl(url)) {
    problem('League settings', `the menu link "${l.label || url}" isn't a full web address (it should start with https://), so it was left out.`);
    return [];
  }
  return [{ label: String(l.label || url).trim(), url }];
});

// Driver classes (e.g. Elite, PRO, AM). With classes, points are scored within
// class and each class has its own championship table.
const classes = (league.classes ?? []).map((c) => String(c).trim()).filter(Boolean);

// ── League members ───────────────────────────────────────────────
// One file per driver in members/, managed in Pages CMS under League members.
const memberFiles = fs.existsSync(path.join(ROOT, 'members'))
  ? fs.readdirSync(path.join(ROOT, 'members')).filter((f) => /\.ya?ml$/.test(f)).sort()
  : [];
const { members, problems: memberProblems } = readMembers(
  memberFiles.map((f) => ({ ...readYaml(`members/${f}`, {}), file: f })),
  classes,
);
for (const p of memberProblems) problem('League members', p);
const ratings = new Map(); // custId -> { irating, date, where }, from the most recent race
const entryPages = []; // { season, entries }: each season's Entries page

// ── Output folder ────────────────────────────────────────────────
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(ROOT, 'style.css'), path.join(OUT, 'style.css'));
setAssetVersion(createHash('sha1').update(fs.readFileSync(path.join(ROOT, 'style.css'))).digest('hex').slice(0, 10));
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
    ...Object.fromEntries(Object.entries(cfg).filter(([k, v]) => ['points', 'drop_rounds', 'min_laps_percent', 'clean_bonus', 'car_change', 'overall_table'].includes(k) && v !== '' && v != null)),
    bonus: { ...league.bonus, ...cfg.bonus },
  };
  // This season's classes: the league's (Elite, PRO, AM), a chosen few of them, or
  // none at all for a single-class season where everyone is scored together.
  const picked = (Array.isArray(cfg.classes) ? cfg.classes : cfg.classes ? [cfg.classes] : []).map((c) => matchClass(c, classes)).filter(Boolean);
  const seasonClasses = cfg.single_class === true ? [] : picked.length ? classes.filter((c) => picked.includes(c)) : classes;
  const seasonClassMode = seasonClasses.length > 0;
  // The entry list: drivers approved under League members, picked in Pages CMS or in an
  // uploaded CSV file, with names and classes from the members list (see lib/members.js
  // for which class wins).
  let entries = null;
  let fromFile = [];
  if (cfg.entries_file) {
    const rel = repoPath(cfg.entries_file);
    try {
      const { entries: rows, problems: fileProblems } = readEntryCsv(fs.readFileSync(path.join(ROOT, rel), 'utf8'), classes);
      for (const p of fileProblems) problem(label, p);
      fromFile = rows;
    } catch (e) {
      problem(label, e.code === 'ENOENT' ? "the entry list file couldn't be found. Try uploading it again." : `the entry list file couldn't be read (${e.message}).`);
    }
  }
  // Sign-ups from the season's Google Sheet are added to League members by
  // import-signups.js (run by the publish workflow before this build); approved ones
  // are entered below.
  {
    const resolved = resolveEntries({ typed: cfg.entries ?? [], fromFile, members, season: { id, file, name: label } });
    for (const p of resolved.problems) problem(label, p);
    entries = resolved.entries;
    if (resolved.awaiting.length) {
      const n = resolved.awaiting.length;
      problem(label, `${n} sign-up${n > 1 ? 's are' : ' is'} awaiting approval: ${resolved.awaiting.map((m) => m.name).join(', ')}. In Pages CMS, see Approvals, then open the driver under League members, check their class, set this season's sign-up to Approved and save.`);
    }
  }
  if (!seasonClassMode) {
    for (const e of entries) e.class = null; // one class: everyone scored together
  } else {
    for (const e of entries) {
      if (e.class && !seasonClasses.includes(e.class)) {
        problem(label, `${e.name || e.iracing_id} is in class "${e.class}", which isn't one of this season's classes (${seasonClasses.join(', ')}). Give them a class for this season: on their sign-up under League members, or on the season's entry list.`);
      }
    }
  }
  // Scoring by class needs the entry list; a single-class season is scored without one.
  const scoringEntries = seasonClassMode ? entries : null;
  const penalties = (cfg.penalties ?? []).filter((p) => p && (p.driver || p.round));
  const schedule = (cfg.rounds ?? []).map((r, i) => ({
    number: i + 1,
    track: r?.track ? String(r.track).trim() : '',
    car: r?.car ? String(r.car).trim() : '',
    date: isoDate(r?.date),
    results: r?.results,
    video: r?.video ? String(r.video).trim() : '',
  }));
  for (const r of schedule) {
    if (r.video && !isUrl(r.video)) {
      problem(`${label}, round ${r.number}`, `the video link "${r.video}" isn't a full web address (it should start with https://), so it was left out.`);
      r.video = '';
    }
  }
  // With classes, an optional overall championship scores everyone together by
  // overall finishing position, ignoring class.
  const overall = seasonClassMode && rules.overall_table === true;

  const rounds = [];
  const overallRounds = [];
  for (const s of schedule) {
    if (!s.results) continue;
    const where = `${label}, round ${s.number}`;
    const rel = repoPath(s.results);
    let race, json;
    try {
      json = JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
      race = parseIracingResult(json, rel);
    } catch (e) {
      const why = e.code === 'ENOENT' ? "the results file couldn't be found" : e instanceof SyntaxError ? "the results file is damaged or isn't an iRacing JSON export" : e.message;
      problem(where, `${why}, so this round was left out. Try uploading the JSON from iRacing again.`);
      continue;
    }
    for (const row of race.rows) {
      row.iracingName = row.name;
      const when = race.date ?? s.date ?? '';
      if (row.irating && (!ratings.has(row.custId) || when >= ratings.get(row.custId).date)) {
        ratings.set(row.custId, { irating: row.irating, date: when, where: `${label}, round ${s.number}` });
      }
    }
    const roundPens = penalties.filter((p) => num(p.round) === s.number);
    const { rows, warnings } = scoreRound(race, rules, roundPens, scoringEntries);
    for (const w of warnings) problem(where, w);
    if (overall) {
      // Scored separately from a fresh copy, so class and overall points don't mix.
      const overallRace = parseIracingResult(json, rel);
      for (const row of overallRace.rows) row.iracingName = row.name;
      overallRounds.push({ number: s.number, rows: scoreRound(overallRace, rules, roundPens, scoringEntries, { overall: true }).rows });
    }
    rounds.push({
      number: s.number,
      track: s.track || race.track,
      car: s.car,
      video: s.video,
      date: race.date ?? s.date,
      subsessionId: race.subsessionId,
      minLapsPercent: rules.min_laps_percent ?? 0,
      bonusNote: describeCleanBonus(rules.clean_bonus),
      rows,
    });
  }
  rounds.forEach((r, i) => {
    r.prev = rounds[i - 1]?.number;
    r.next = rounds[i + 1]?.number;
  });
  applyCarChangeRule(rounds, rules.car_change);
  applyCarChangeRule(overallRounds, rules.car_change);
  // Show each driver's overall points alongside their class points on the results pages.
  for (const [i, o] of overallRounds.entries()) {
    const byId = new Map(o.rows.map((x) => [x.custId, x]));
    rounds[i].overall = true;
    for (const row of rounds[i].rows) row.overallPoints = byId.get(row.custId)?.points ?? 0;
  }

  for (const p of penalties) {
    if (!rounds.some((r) => r.number === num(p.round))) {
      problem(label, `the penalty for ${p.driver || 'a driver'} is for round ${p.round || '(no round set)'}, which has no results yet, so it hasn't been applied.`);
    }
  }

  const totalRounds = schedule.length;
  const drop = num(rules.drop_rounds);
  const countBest = drop > 0 && totalRounds > drop ? totalRounds - drop : Infinity;
  let broadcast = String(cfg.broadcast ?? '').trim();
  if (broadcast && !isUrl(broadcast)) {
    problem(label, `the broadcast link "${broadcast}" isn't a full web address (it should start with https://), so it was left out.`);
    broadcast = '';
  }
  // Sponsor logos, shown to the right of the headings on the season's pages.
  const sponsors = [];
  for (const sp of cfg.sponsors ?? []) {
    if (!sp || (!sp.name && !sp.logo)) continue;
    const who = String(sp.name ?? '').trim() || 'a sponsor';
    const logo = repoPath(sp.logo);
    if (!logo || !fs.existsSync(path.join(ROOT, logo))) {
      problem(label, `the logo for ${who} ${logo ? "couldn't be found" : "hasn't been uploaded"}, so it was left out. Upload it again under Sponsors.`);
      continue;
    }
    let url = String(sp.url ?? '').trim();
    if (url && !isUrl(url)) {
      problem(label, `the link for ${who} "${url}" isn't a full web address (it should start with https://), so their logo isn't linked.`);
      url = '';
    }
    sponsors.push({ name: who === 'a sponsor' ? 'Sponsor' : who, logo, url });
  }
  const season = { id, name: label, sponsors, car: cfg.car, broadcast, schedule, totalRounds, classes: seasonClasses, overall, hasEntries: !!entries?.length };
  // One table per class (scored on class positions), or a single overall table.
  const inClass = (list, cls) =>
    list.map((r) => ({ number: r.number, rows: r.rows.filter((x) => x.cls === cls).map((x) => ({ ...x, position: x.classPosition })) }));
  const tables = (seasonClassMode ? seasonClasses : [null]).map((cls) => {
    const list = cls ? inClass(rounds, cls) : rounds;
    return {
      cls,
      standings: buildStandings(list, countBest),
      previous: rounds.length > 1 ? buildStandings(list.slice(0, -1), countBest) : null,
    };
  });
  if (overall) {
    tables.push({
      cls: null,
      overall: true,
      standings: buildStandings(overallRounds, countBest),
      previous: overallRounds.length > 1 ? buildStandings(overallRounds.slice(0, -1), countBest) : null,
    });
  }

  write(`${id}/index.html`, renderStandings({ league, season, tables, rounds, countBest }));
  write(`${id}/schedule.html`, renderSchedule({ league, season, rounds }));
  if (entries?.length) entryPages.push({ season, entries }); // written after every season is read, for the latest iRatings
  for (const round of rounds) write(`${id}/r${round.number}.html`, renderRound({ league, season, round }));

  const leaders = tables.filter((t) => t.standings[0]).map((t) => (t.cls ? `${t.cls}: ${t.standings[0].name}` : t.overall ? `Overall: ${t.standings[0].name}` : t.standings[0].name));
  const drivers = new Set(rounds.flatMap((r) => r.rows.map((x) => x.custId))).size;
  seasons.push({ ...season, roundsHeld: rounds.length, leaders, complete: totalRounds > 0 && rounds.length >= totalRounds });
  console.log(`✓ ${label}: ${rounds.length}/${totalRounds} rounds, ${drivers} drivers`);
}

// Seasons are ordered by their first race. The home page shows the season with the
// next race (or one raced in the last 3 days); the site rebuilds hourly so this moves on
// by itself. League settings' Homepage season (current_season) can pin a season instead:
// Pages CMS stores it as the season's file path, e.g. seasons/season-14.yml.
const today = process.env.BUILD_DATE || ukToday();
const ordered = orderSeasons(seasons);
const pinned = league.current_season ? ordered.find((s) => isSeason(league.current_season, { id: s.id, file: `${s.id}.yml`, name: s.name })) : null;
if (league.current_season && !pinned) problem('League settings', `the Homepage season "${league.current_season}" doesn't match any season, so the homepage picked one automatically. Pick the season again, or clear the setting.`);
if (pinned) console.log(`Homepage season pinned to ${pinned.name} in League settings (clear it to go back to automatic).`);
// With more than one season running (e.g. GT3 and a BMW M2 series), the homepage shows
// a card for each instead of picking one.
// Finished seasons (every round has results) move to Past seasons straight away.
const running = runningSeasons(ordered, today).filter((s) => !s.complete);
const current = pinned ?? (running.length === 1 ? running[0] : null) ?? pickCurrentSeason(ordered, today);
write('seasons.html', renderSeasons({ league, seasons: ordered, live: running, today }));
write('past-seasons.html', renderPastSeasons({ league, seasons: ordered, live: running, today }));
const leagueId = /^\d+$/.test(String(league.iracing_league_id ?? '').trim()) ? String(league.iracing_league_id).trim() : '';
for (const { season, entries } of entryPages) {
  // iOverlay's custom class file, rebuilt from the entries on every update.
  const classFile = leagueId ? iOverlayCsv(entries, season.classes) : '';
  if (classFile) write(`${season.id}/league-${leagueId}.csv`, classFile);
  write(`${season.id}/entries.html`, renderEntries({
    league,
    season,
    classFile: classFile ? `league-${leagueId}.csv` : '',
    drivers: entries.map((e) => ({ name: e.name, number: e.number, class: e.class, irating: e.iracing_id ? ratings.get(e.iracing_id)?.irating ?? null : null })),
  }));
}
// The homepage is the Seasons page (current season cards, then those coming up), unless
// League settings' Homepage season sends it straight to one season.
if (pinned) {
  write('index.html', renderRedirect(`${pinned.id}/index.html`, league));
} else {
  write('index.html', renderSeasons({ league, seasons: ordered, live: running, today }));
}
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
