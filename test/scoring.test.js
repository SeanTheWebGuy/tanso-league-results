import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIracingResult } from '../lib/iracing.js';
import { scoreRound, buildStandings } from '../lib/scoring.js';

const rules = { points: [10, 6, 4, 2, 1], bonus: { pole: 1, fastest_lap: 1, most_laps_led: 0 }, min_laps_percent: 75 };

// A tiny five-car race in iRacing's export format.
function iracing(overrides = {}) {
  const base = [
    { cust_id: 1, display_name: 'Alpha', starting_position: 1, laps_complete: 20, interval: 0, best_lap_time: 600000 },
    { cust_id: 2, display_name: 'Bravo', starting_position: 0, laps_complete: 20, interval: 20000, best_lap_time: 599000 },
    { cust_id: 3, display_name: 'Charlie', starting_position: 2, laps_complete: 20, interval: 80000, best_lap_time: 601000 },
    { cust_id: 4, display_name: 'Delta', starting_position: 3, laps_complete: 19, interval: -1, best_lap_time: 602000 },
    { cust_id: 5, display_name: 'Echo', starting_position: 4, laps_complete: 10, interval: -1, best_lap_time: 603000, reason_out: 'Disconnected' },
  ].map((r, i) => ({ finish_position: i, laps_lead: i === 0 ? 20 : 0, incidents: 0, car_name: 'Test car', ...r, ...overrides[r.cust_id] }));
  return { type: 'event_result', data: { subsession_id: 1, start_time: '2026-01-01T20:00:00Z', track: { track_name: 'Test Ring' }, session_results: [{ simsession_number: 0, simsession_type_name: 'Race', results: base }] } };
}

const score = (pens, json = iracing()) => scoreRound(parseIracingResult(json), rules, pens);
const byName = (rows, n) => rows.find((r) => r.name === n);

test('reads iRacing export: 1-based positions, seconds, pole from grid', () => {
  const race = parseIracingResult(iracing());
  assert.equal(race.rows[0].finish, 1);
  assert.equal(race.rows[1].interval, 2);
  assert.equal(race.rows[1].bestLap, 59.9);
  assert.equal(race.poleCustId, 2);
  assert.equal(race.track, 'Test Ring');
});

test('accepts a raw Data API response (no "data" wrapper)', () => {
  const race = parseIracingResult(iracing().data);
  assert.equal(race.rows.length, 5);
});

test('points by position, pole and fastest lap bonuses, NC below min distance', () => {
  const { rows } = score([]);
  assert.deepEqual(rows.map((r) => r.points), [10, 6 + 1 + 1, 4, 2, 0]);
  assert.equal(byName(rows, 'Echo').classified, false);
  assert.deepEqual(byName(rows, 'Bravo').bonuses, ['Pole', 'Fastest lap']);
});

test('time penalty reorders only cars on the same lap', () => {
  const { rows } = score([{ round: 1, driver: 1, time: 10 }]);
  assert.deepEqual(rows.map((r) => r.name), ['Bravo', 'Charlie', 'Alpha', 'Delta', 'Echo']);
});

test('time penalty to a lapped car with no gap gives a warning, not a crash', () => {
  const { rows, warnings } = score([{ round: 1, driver: 'Delta', time: 5 }]);
  assert.equal(byName(rows, 'Delta').position, 4);
  assert.match(warnings[0], /Delta/);
});

test('disqualification moves driver to last with no points or bonuses', () => {
  const { rows } = score([{ round: 1, driver: 'Bravo', dsq: true }]);
  assert.equal(rows.at(-1).name, 'Bravo');
  assert.equal(rows.at(-1).points, 0);
  assert.equal(byName(rows, 'Charlie').points, 6);
});

test('unknown driver in a penalty produces a warning', () => {
  const { warnings } = score([{ round: 1, driver: 'Zulu', points: 2 }]);
  assert.equal(warnings.length, 1);
});

test('standings: drop rounds, deductions always count, countback tie-break', () => {
  const mk = (rows) => rows.map(([custId, name, position, points, deduction = 0]) => ({ custId, name, position, points, deduction, classified: true, dsq: false }));
  const rounds = [
    { number: 1, rows: mk([[1, 'A', 1, 10], [2, 'B', 2, 6]]) },
    { number: 2, rows: mk([[2, 'B', 1, 10], [1, 'A', 2, 6, 3]]) },
    { number: 3, rows: mk([[1, 'A', 3, 1], [2, 'B', 2, 6]]) },
  ];
  const table = buildStandings(rounds, 2); // best 2 of 3
  const a = table.find((d) => d.name === 'A');
  const b = table.find((d) => d.name === 'B');
  assert.equal(a.total, 10 + 6 - 3); // round 3 dropped, deduction from round 2 kept
  assert.equal(a.results[3].dropped, true);
  assert.equal(b.total, 16);
  assert.equal(table[0].name, 'B');

  // Tie on points: more wins comes first.
  const tie = buildStandings([
    { number: 1, rows: mk([[1, 'A', 2, 6], [2, 'B', 1, 10]]) },
    { number: 2, rows: mk([[1, 'A', 1, 10], [2, 'B', 3, 6]]) },
    { number: 3, rows: mk([[1, 'A', 1, 10], [2, 'B', 1, 10]]) },
  ]);
  assert.equal(tie[0].total, tie[1].total);
  assert.equal(tie[0].name, 'A');
});

test('a dropped round that was missed counts as the drop', () => {
  const mk = (custId, position, points) => ({ custId, name: 'A', position, points, deduction: 0, classified: true, dsq: false });
  const table = buildStandings([{ number: 1, rows: [mk(1, 1, 10)] }, { number: 2, rows: [] }, { number: 3, rows: [mk(1, 2, 6)] }], 2);
  assert.equal(table[0].total, 16);
});

// A real iRacing export (names and IDs replaced) with practice, qualifying,
// warm-up and race sessions, lapped cars and disconnections.
test('real iRacing export: race session, pole from qualifying, lapped cars, NC', async () => {
  const fs = await import('node:fs');
  const json = JSON.parse(fs.readFileSync(new URL('./fixtures/iracing-real-anonymised.json', import.meta.url)));
  const race = parseIracingResult(json);
  assert.equal(race.track, 'Silverstone Circuit – Grand Prix');
  assert.equal(race.date, '2026-11-23');
  assert.equal(race.rows.length, 14);
  assert.equal(race.rows[0].name, 'Driver 1');
  assert.equal(race.poleCustId, race.rows[0].custId);
  assert.equal(race.rows[9].interval, null); // a lap down
  assert.equal(race.rows[0].bestLap, 118.1595);

  const { rows } = scoreRound(race, { points: [25, 20, 16, 13, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1], bonus: { pole: 1, fastest_lap: 1 }, min_laps_percent: 75 });
  assert.equal(rows[0].points, 27);
  assert.equal(rows[11].points, 4); // disconnected at 28/30 laps: still classified
  assert.equal(rows[12].classified, false); // 21/30 laps
  assert.equal(rows[13].points, 0);
});

test('penalty names match forgivingly: case, spacing, iRacing digits, display names', async () => {
  const { matchDriver } = await import('../lib/scoring.js');
  const rows = [
    { custId: 11, name: 'Matt Massey', iracingName: 'Matthew Massey3' },
    { custId: 12, name: 'Jo Bloggs', iracingName: 'Jo Bloggs' },
    { custId: 13, name: 'Jo Bloggs2', iracingName: 'Jo Bloggs2' },
  ];
  assert.equal(matchDriver(rows, '  matthew   massey ').custId, 11);
  assert.equal(matchDriver(rows, 'Matt Massey').custId, 11);
  assert.equal(matchDriver(rows, 11).custId, 11);
  assert.equal(matchDriver(rows, 'Jo Bloggs').custId, 12); // exact name wins
  assert.equal(matchDriver(rows, 'jo bloggs2').custId, 13);
  assert.equal(matchDriver(rows, 'Nobody'), undefined);
});

// ── Classes, clean race bonus, car changes ────────────────────────
const classRules = {
  points: [40, 34, 30, 27],
  bonus: {},
  clean_bonus: { tiers: [{ seconds: 30, points: 3 }, { seconds: 60, points: 2 }], same_lap: 1, measured_from: 'race_winner' },
  min_laps_percent: 75,
};
// Overall order: Alpha (Elite), Bravo (AM), Charlie (PRO), Delta (AM, lapped), Echo (not entered)
const entries = [
  { name: 'Alpha', iracing_id: 1, class: 'Elite' },
  { name: 'Bravo Tidy', iracing_id: 2, class: 'AM' },
  { name: 'Charlie', class: 'PRO' }, // no ID: matched by name
  { name: 'Delta', iracing_id: 4, class: 'AM' },
];

test('classes: points by position within class, display names from entry list', () => {
  const { rows, warnings } = scoreRound(parseIracingResult(iracing()), classRules, [], entries);
  const get = (n) => rows.find((r) => r.name === n);
  assert.equal(get('Alpha').classPosition, 1);
  assert.equal(get('Bravo Tidy').classPosition, 1); // first AM home, 2nd overall
  assert.equal(get('Bravo Tidy').racePoints, 40);
  assert.equal(get('Charlie').racePoints, 40);
  assert.equal(get('Delta').classPosition, 2);
  assert.equal(get('Delta').racePoints, 34);
  assert.equal(get('Echo').racePoints, 0);
  assert.ok(warnings.some((w) => /Echo.*isn't on the entry list/.test(w)));
});

test('clean race bonus: 0 incidents, tiers by gap to race winner, same lap only', () => {
  // gaps: Alpha 0s, Bravo 2s, Charlie 8s; Delta a lap down. Give Charlie a 25s penalty -> 33s gap.
  const json = iracing({ 3: { incidents: 0 }, 4: { incidents: 0 }, 2: { incidents: 4 } });
  const { rows } = scoreRound(parseIracingResult(json), classRules, [{ round: 1, driver: 'Charlie', time: 25 }], entries);
  const get = (n) => rows.find((r) => r.name === n);
  assert.equal(get('Alpha').bonusPoints, 3); // winner, clean
  assert.equal(get('Bravo Tidy').bonusPoints, 0); // 4 incidents
  assert.equal(get('Charlie').bonusPoints, 2); // 33s after penalty
  assert.equal(get('Delta').bonusPoints, 0); // lapped
  assert.equal(get('Alpha').points, 43);
});

test('clean race bonus: same lap but beyond the last tier scores the same-lap point', () => {
  const json = iracing({ 3: { incidents: 0, interval: 900000 } }); // 90s behind
  const { rows } = scoreRound(parseIracingResult(json), classRules, [], entries);
  assert.equal(rows.find((r) => r.name === 'Charlie').bonusPoints, 1);
});

test('clean race bonus can be measured from the class winner', () => {
  const json = iracing({ 4: { incidents: 0, laps_complete: 20, interval: 500000 } }); // Delta 50s behind winner, 48s behind Bravo
  const rules = { ...classRules, clean_bonus: { ...classRules.clean_bonus, measured_from: 'class_winner' } };
  const { rows } = scoreRound(parseIracingResult(json), rules, [], entries);
  assert.equal(rows.find((r) => r.name === 'Delta').bonusPoints, 2);
});

test('car change rule: one free change up to round 3, others cost points', async () => {
  const { applyCarChangeRule } = await import('../lib/scoring.js');
  const row = (custId, car) => ({ custId, car, deduction: 0, notes: [], info: [] });
  const rounds = [
    { number: 1, rows: [row(1, 'BMW'), row(2, 'BMW'), row(3, 'BMW')] },
    { number: 2, rows: [row(1, 'Ferrari'), row(2, 'BMW'), row(3, 'Audi')] },
    { number: 3, rows: [row(1, 'Ferrari'), row(2, 'BMW'), row(3, 'Porsche')] },
    { number: 4, rows: [row(1, 'Ferrari'), row(2, 'McLaren'), row(3, 'Porsche')] },
  ];
  applyCarChangeRule(rounds, { free_changes: 1, free_until_round: 3, penalty: 20 });
  assert.equal(rounds[1].rows[0].deduction, 0); // driver 1: one change in round 2, free
  assert.match(rounds[1].rows[0].info[0], /allowed/);
  assert.equal(rounds[3].rows[1].deduction, 20); // driver 2: first change, but after round 3
  assert.equal(rounds[1].rows[2].deduction, 0); // driver 3: first change free
  assert.equal(rounds[2].rows[2].deduction, 20); // driver 3: second change
});

// ── Entry list from a CSV file ────────────────────────────────────
test('entry CSV: simple template, any column order, class spellings', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = 'Class,Name,iRacing ID\r\npro,Jim Marshall,123456\nAmateur,"Massey, Matthew",654321\nElite,Craig Corish,\n';
  const { entries, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(problems, []);
  assert.deepEqual(entries.map((e) => [e.name, e.iracing_id, e.class]), [
    ['Jim Marshall', 123456, 'PRO'],
    ['Massey, Matthew', 654321, 'AM'],
    ['Craig Corish', null, 'Elite'],
  ]);
});

test('entry CSV: Google Form style export, flags personal columns, ignores Discord ID', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = [
    'Timestamp,Email address,Driver name,Discord ID,iRacing customer ID,Which class are you applying for?',
    '01/12/2026 10:00:00,a@example.com,Jim Marshall,jim#1,123456,PRO',
    '01/12/2026 11:00:00,b@example.com,Tim Reid,tim#2,999,Gold',
  ].join('\n');
  const { entries, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.equal(entries[0].iracing_id, 123456);
  assert.equal(entries[0].name, 'Jim Marshall');
  assert.ok(problems.some((p) => /Email address/.test(p) && /publicly/.test(p)));
  assert.ok(problems.some((p) => /"Gold" isn't one of the league's classes/.test(p)));
});

test('entry CSV: first and last name columns, semicolons, duplicates', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = 'First name;Surname;Customer ID;Class\nJim;Marshall;123;PRO\nJim;Marshall;123;PRO\n';
  const { entries, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.equal(entries.length, 1);
  assert.equal(entries[0].name, 'Jim Marshall');
  assert.ok(problems.some((p) => /more than once/.test(p)));
});

test('entry CSV: no name column means the file is ignored with a clear message', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const { entries, problems } = readEntryCsv('Class,ID\nPRO,1\n', ['PRO']);
  assert.equal(entries.length, 0);
  assert.match(problems[0], /needs a column headed "Name"/);
});

test('typed entries win over the file for the same driver', async () => {
  const { mergeEntries } = await import('../lib/entries.js');
  const merged = mergeEntries(
    [{ name: 'Jim M', iracing_id: 123, class: 'Elite' }, { name: 'Tim Reid', class: 'AM' }],
    [{ name: 'Jim Marshall', iracing_id: 123, class: 'PRO' }, { name: 'tim  reid', class: 'PRO' }, { name: 'New Driver', iracing_id: 5, class: 'AM' }],
  );
  assert.deepEqual(merged.map((e) => `${e.name}:${e.class}`), ['Jim M:Elite', 'Tim Reid:AM', 'New Driver:AM']);
});

// ── Season order and home page ────────────────────────────────────
test('seasons are ordered by first race, and the home page follows the next race', async () => {
  const { orderSeasons, pickCurrentSeason } = await import('../lib/seasons.js');
  const festive = { id: 'festive', schedule: [{ date: '2026-12-21' }, { date: '2026-12-28' }] };
  const s14 = { id: 'season-14', schedule: [{ date: '2027-01-04' }, { date: '2027-03-08' }] };
  const old = { id: 'season-13', schedule: [{ date: '2026-09-07' }, { date: '2026-11-23' }] };
  const ordered = orderSeasons([festive, s14, old]);
  assert.deepEqual(ordered.map((s) => s.id), ['season-13', 'festive', 'season-14']);
  const at = (d) => pickCurrentSeason(ordered, d).id;
  assert.equal(at('2026-12-20'), 'festive'); // next race is festive round 1
  assert.equal(at('2026-12-28'), 'festive'); // race day
  assert.equal(at('2026-12-31'), 'festive'); // 3 days after the final
  assert.equal(at('2027-01-01'), 'season-14');
  assert.equal(at('2027-06-01'), 'season-14'); // nothing upcoming: latest season
});

test('overall option: everyone scored by overall position, ignoring class, incl. drivers not entered', () => {
  const json = iracing({ 1: { incidents: 2 }, 3: { incidents: 4 } }); // only Bravo is clean
  const race = parseIracingResult(json);
  const { rows } = scoreRound(race, classRules, [], entries, { overall: true });
  const get = (n) => rows.find((r) => r.name === n);
  assert.equal(get('Alpha').points, 40);
  assert.equal(get('Bravo Tidy').points, 34 + 3); // 2nd overall, clean within 30s
  assert.equal(get('Bravo Tidy').cls, 'AM'); // class badge still known
  assert.equal(get('Charlie').points, 30);
  assert.equal(get('Echo').points, 0); // not classified (10/20 laps), but scored like anyone else
  const { rows: classRows } = scoreRound(parseIracingResult(json), classRules, [], entries);
  assert.equal(classRows.find((r) => r.name === 'Bravo Tidy').points, 40 + 3); // class run unchanged
});

test('members: tidy list, flag missing and duplicate iRacing IDs, normalise classes', async () => {
  const { readMembers } = await import('../lib/members.js');
  const { members, problems } = readMembers(
    [
      { name: 'Ann', iracing_id: 11, class: 'pro' },
      { name: 'No Id', class: 'AM' },
      { name: 'Twin', iracing_id: '11', class: 'AM' },
      { name: 'Bob', iracing_id: 12, class: 'Gold', class_history: [{ season: 'Season 13', class: 'Elite' }] },
    ],
    ['Elite', 'PRO', 'AM'],
  );
  assert.deepEqual(members.map((m) => [m.name, m.class]), [['Ann', 'PRO'], ['Bob', null]]);
  assert.equal(members[1].history[0].class, 'Elite');
  assert.equal(problems.length, 3); // no ID, duplicate ID, unknown class
});

test('members: season entry class order is season > history > member > file', async () => {
  const { readMembers, resolveEntries } = await import('../lib/members.js');
  const classes = ['Elite', 'PRO', 'AM'];
  const { members } = readMembers(
    [
      { name: 'Ann Lee', iracing_id: 11, class: 'PRO' },
      { name: 'Bob Ray', iracing_id: 12, class: 'PRO', class_history: [{ season: 'Season 13', class: 'AM' }] },
      { name: 'Cat Fox', iracing_id: 13, class: 'Elite' },
    ],
    classes,
  );
  const fromFile = [
    { name: 'Ann Lee2', iracing_id: 11, class: 'AM' }, // asked for AM on the form
    { name: 'Dan New', iracing_id: 14, class: 'AM' }, // not a member yet
  ];
  const typed = [{ member: '13', class: 'PRO' }, { member: '12' }, { member: '99' }];
  const { entries, problems } = resolveEntries({ typed, fromFile, members, season: { id: 'season-13', name: 'Season 13' } });
  const get = (id) => entries.find((e) => e.iracing_id === id);
  assert.deepEqual([get(13).class, get(13).classFrom], ['PRO', 'season']);
  assert.deepEqual([get(12).class, get(12).classFrom], ['AM', 'history']);
  assert.deepEqual([get(11).class, get(11).classFrom, get(11).fileClass, get(11).name], ['PRO', 'member', 'AM', 'Ann Lee']);
  assert.deepEqual([get(14).class, get(14).classFrom, get(14).memberId], ['AM', 'file', null]);
  assert.equal(problems.length, 1); // member 99 doesn't exist
  // In another season Bob's history doesn't apply.
  const other = resolveEntries({ typed: [{ member: '12' }], members, season: { id: 's14', name: 'Season 14' } });
  assert.equal(other.entries[0].class, 'PRO');
});

test('members: class suggested from iRating bands', async () => {
  const { suggestClass } = await import('../lib/members.js');
  const bands = [{ class: 'AM', min_irating: 0 }, { class: 'Elite', min_irating: 2501 }, { class: 'PRO', min_irating: 1500 }];
  assert.equal(suggestClass(2501, bands), 'Elite');
  assert.equal(suggestClass(2500, bands), 'PRO');
  assert.equal(suggestClass(1500, bands), 'PRO');
  assert.equal(suggestClass(1499, bands), 'AM');
  assert.equal(suggestClass(null, bands), null);
});

test('entry file: Google Form class labels with iRating hints are understood', async () => {
  const { matchClass } = await import('../lib/entries.js');
  const classes = ['Elite', 'PRO', 'AM'];
  assert.equal(matchClass('Elite (Over 2501 iRating)', classes), 'Elite');
  assert.equal(matchClass('PRO (1500 - 2500 iRating)', classes), 'PRO');
  assert.equal(matchClass('AM (Under 1500 iRating)', classes), 'AM');
});

test('entry file: Google Form question headings are recognised', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = 'Timestamp,Your name as it appears on iRacing,What is your iRacing customer ID?,Current iRating,Which class are you applying for?\n'
    + '01/12/2026 10:00:00,Ann Lee,123456,1600,PRO (1500 - 2500 iRating)';
  const { entries, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(entries.map((e) => [e.name, e.iracing_id, e.class]), [['Ann Lee', 123456, 'PRO']]);
  assert.equal(problems.length, 0);
});

test("entry file: TRG's Google Form headings (\"provide\" isn't an ID column)", async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = 'Timestamp,Please provide us with your iRacing name:,Please provide us with your iRacing customer ID so we can send you a league invite:,'
    + '"Which division would you prefer?\nLeague admin may over rule your request."\n'
    + '01/12/2026 10:00:00,Ann Lee2,123456,PRO (1500 - 2500 iRating)\n'
    + '01/12/2026 11:00:00,Bob Ray,654321,Elite (Over 2501 iRating)';
  const { entries, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(entries.map((e) => [e.name, e.iracing_id, e.class]), [['Ann Lee2', 123456, 'PRO'], ['Bob Ray', 654321, 'Elite']]);
  assert.equal(problems.length, 0);
});

test('google sheet: publish links become CSV download links', async () => {
  const { sheetCsvUrl } = await import('../lib/sheets.js');
  const key = '2PACX-abc';
  const csv = `https://docs.google.com/spreadsheets/d/e/${key}/pub?gid=1001&single=true&output=csv`;
  assert.equal(sheetCsvUrl(`https://docs.google.com/spreadsheets/d/e/${key}/pubhtml?gid=1001&single=true`), csv);
  assert.equal(sheetCsvUrl(csv), csv);
  assert.equal(sheetCsvUrl(` https://docs.google.com/spreadsheets/d/e/${key}/pubhtml?gid=1001 `), `https://docs.google.com/spreadsheets/d/e/${key}/pub?gid=1001&output=csv&single=true`);
  assert.equal(sheetCsvUrl('not a link'), null);
});

test('sign-ups: only approved sign-ups are entered; awaiting ones are listed', async () => {
  const { readMembers, resolveEntries } = await import('../lib/members.js');
  const s14 = { id: 'season-14', file: 'season-14.yml', name: 'GT3 Season 14' };
  const { members } = readMembers(
    [
      { name: 'Ann Lee', iracing_id: 11, class: 'PRO', signups: [{ season: 'seasons/season-14.yml', status: 'approved', asked_class: 'AM' }] },
      { name: 'Bob Ray', iracing_id: 12, class: 'AM', signups: [{ season: '/seasons/season-14.yml', status: 'awaiting', asked_class: 'AM' }] },
      { name: 'Cat Fox', iracing_id: 13, class: 'Elite', signups: [{ season: 'GT3 Season 14', status: 'declined' }] },
      { name: 'Dan Old', iracing_id: 14, class: 'AM', signups: [{ season: 'seasons/season-13.yml', status: 'approved' }] },
    ],
    ['Elite', 'PRO', 'AM'],
  );
  const { entries, awaiting } = resolveEntries({ members, season: s14 });
  assert.deepEqual(entries.map((e) => [e.name, e.class, e.fileClass]), [['Ann Lee', 'PRO', 'AM']]);
  assert.deepEqual(awaiting.map((m) => m.name), ['Bob Ray']);
});

test('sign-ups: importer adds new drivers and new seasons as awaiting, never changes existing ones', async () => {
  const { planSignups } = await import('../lib/signups.js');
  const s14 = { id: 'season-14', file: 'season-14.yml', name: 'GT3 Season 14' };
  const s15 = { id: 'season-15', file: 'season-15.yml', name: 'GT3 Season 15' };
  const docs = [
    { file: '11-ann-lee.yml', data: { name: 'Ann Lee', iracing_id: 11, class: 'PRO', signups: [{ season: 'seasons/season-14.yml', status: 'approved', asked_class: 'AM' }] } },
    { file: '12-bob-ray.yml', data: { name: 'Bob Ray', iracing_id: 12, class: 'AM' } },
  ];
  const rows = [
    { name: 'Ann Lee2', iracing_id: 11, class: 'Elite' }, // already approved for 14: left alone
    { name: 'Bob Ray', iracing_id: 12, class: 'PRO' }, // existing member, new season sign-up
    { name: 'Dan New7', iracing_id: 14, class: 'AM' }, // new driver
    { name: 'No Id', iracing_id: null, class: 'AM' },
  ];
  const { writes, created, added, skipped } = planSignups({ docs, sheets: [{ season: s14, rows }], seasons: [s14, s15] });
  const byFile = Object.fromEntries(writes.map((w) => [w.file, w.data]));
  assert.equal(byFile['11-ann-lee.yml'], undefined); // unchanged, not rewritten
  assert.deepEqual(byFile['12-bob-ray.yml'].signups, [{ season: 'seasons/season-14.yml', status: 'awaiting', asked_class: 'PRO' }]);
  assert.equal(byFile['12-bob-ray.yml'].class, 'AM'); // admins' class kept
  assert.equal(byFile['12-bob-ray.yml'].awaiting_approval, 'GT3 Season 14');
  assert.deepEqual(
    [byFile['14-dan-new.yml'].name, byFile['14-dan-new.yml'].class, byFile['14-dan-new.yml'].signups[0].status, byFile['14-dan-new.yml'].awaiting_approval],
    ['Dan New', 'AM', 'awaiting', 'GT3 Season 14'],
  );
  assert.deepEqual([created.length, added.length, skipped.length], [1, 1, 1]);
  // Once approved in the CMS, the next run clears the awaiting column and adds nothing.
  const approved = { ...byFile['12-bob-ray.yml'], signups: [{ season: 'seasons/season-14.yml', status: 'approved', asked_class: 'PRO' }] };
  const again = planSignups({ docs: [{ file: '12-bob-ray.yml', data: approved }], sheets: [{ season: s14, rows: [rows[1]] }], seasons: [s14] });
  assert.deepEqual(again.writes.map((w) => [w.file, w.data.awaiting_approval, w.data.signups.length]), [['12-bob-ray.yml', '', 1]]);
});

test('entry file: a self-reported iRating column is read, never mistaken for the ID', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const csv = 'Please provide us with your iRacing name:,What is your iRating?,"Which division would you prefer?\nLeague admin may over rule your request."\n'
    + 'Ann Lee2,3325,Elite (Over 2501 iRating)';
  const { entries } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(entries.map((e) => [e.name, e.iracing_id, e.class, e.irating]), [['Ann Lee2', null, 'Elite', 3325]]);
});

test('sign-ups: the Approvals page lists awaiting sign-ups oldest first, and says when there are none', async () => {
  const { buildApprovals, planSignups } = await import('../lib/signups.js');
  const s14 = { id: 'season-14', file: 'season-14.yml', name: 'GT3 Season 14' };
  const records = [
    { file: 'a.yml', data: { name: 'Late', iracing_id: 1, class: 'AM', signups: [{ season: 'seasons/season-14.yml', status: 'awaiting', asked_class: 'AM', signed_up: '2026-12-24' }] } },
    { file: 'b.yml', data: { name: 'Early', iracing_id: 2, class: 'PRO', signups: [{ season: 'seasons/season-14.yml', status: 'awaiting', asked_class: 'Elite', signed_up: '2026-12-20' }] } },
    { file: 'c.yml', data: { name: 'Done', iracing_id: 3, class: 'PRO', signups: [{ season: 'seasons/season-14.yml', status: 'approved' }] } },
  ];
  const a = buildApprovals(records, [s14]);
  assert.equal(a.status, '2 sign-ups awaiting approval');
  assert.deepEqual(a.seasons.map((g) => [g.season, g.waiting]), [['GT3 Season 14', '2 awaiting approval']]);
  assert.deepEqual(a.seasons[0].drivers.map((x) => [x.driver, x.asked_class, x.class]), [['Early', 'Elite', 'PRO'], ['Late', 'AM', 'AM']]);
  assert.equal(buildApprovals([records[2]], [s14]).status, 'Nothing to approve');
  const { writes } = planSignups({ docs: [], sheets: [{ season: s14, rows: [{ name: 'New', iracing_id: 9, class: 'AM' }] }], seasons: [s14], today: '2026-12-23' });
  assert.equal(writes[0].data.signups[0].signed_up, '2026-12-23');
});

test('sign-ups: Approvals shows iRating (league race first, then the form) and the suggested class', async () => {
  const { buildApprovals } = await import('../lib/signups.js');
  const s14 = { id: 'season-14', file: 'season-14.yml', name: 'GT3 Season 14' };
  const su = (extra) => [{ season: 'seasons/season-14.yml', status: 'awaiting', asked_class: 'AM', ...extra }];
  const records = [
    { file: 'a.yml', data: { name: 'Raced', iracing_id: 1, class: 'AM', signups: su({ form_irating: 900 }) } },
    { file: 'b.yml', data: { name: 'Form', iracing_id: 2, class: 'AM', signups: su({ form_irating: 1200 }) } },
    { file: 'c.yml', data: { name: 'Unknown', iracing_id: 3, class: 'AM', signups: su() } },
  ];
  const bands = [{ class: 'Elite', min_irating: 2501 }, { class: 'PRO', min_irating: 1500 }, { class: 'AM', min_irating: 0 }];
  const ratings = new Map([[1, { irating: 1650, where: 'Festive, round 1' }]]);
  const a = buildApprovals(records, [s14], { ratings, bands }).seasons[0].drivers;
  const by = Object.fromEntries(a.map((x) => [x.driver, x]));
  assert.deepEqual([by.Raced.irating, by.Raced.irating_from, by.Raced.suggested_class, by.Raced.check], [1650, 'Festive, round 1', 'PRO', 'Asked for AM, but their iRating suggests PRO']);
  assert.deepEqual([by.Form.irating, by.Form.suggested_class, by.Form.check], [1200, 'AM', '']);
  assert.deepEqual([by.Unknown.irating, by.Unknown.suggested_class], ['', '']);
});

test('two seasons at once: grouped approvals, a class per season, and single-class seasons', async () => {
  const { buildApprovals } = await import('../lib/signups.js');
  const { readMembers, resolveEntries } = await import('../lib/members.js');
  const gt3 = { id: 'gt3', file: 'gt3.yml', name: 'GT3' };
  const m2 = { id: 'm2', file: 'm2.yml', name: 'BMW M2', single: true };
  const raw = [
    { name: 'Ann', iracing_id: 1, class: 'PRO', signups: [
      { season: 'seasons/gt3.yml', status: 'approved' },
      { season: 'seasons/m2.yml', status: 'approved', class: 'Elite' },
    ] },
    { name: 'Bob', iracing_id: 2, class: 'AM', signups: [
      { season: 'seasons/gt3.yml', status: 'awaiting', asked_class: 'AM' },
      { season: 'seasons/m2.yml', status: 'awaiting', asked_class: 'AM' },
    ] },
  ];
  const { members } = readMembers(raw, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(resolveEntries({ members, season: gt3 }).entries.map((e) => [e.name, e.class]), [['Ann', 'PRO']]);
  assert.deepEqual(resolveEntries({ members, season: m2 }).entries.map((e) => [e.name, e.class, e.classFrom]), [['Ann', 'Elite', 'season']]);
  const a = buildApprovals(raw.map((data, i) => ({ file: `${i}.yml`, data })), [gt3, m2], { bands: [{ class: 'AM', min_irating: 0 }] });
  assert.equal(a.status, '2 sign-ups awaiting approval: GT3 1, BMW M2 1');
  assert.deepEqual(a.seasons.map((g) => [g.season, g.drivers[0].class]), [['GT3', 'AM'], ['BMW M2', 'Single class season']]);
});

test('iOverlay class file: ID;class;colour;rank, fastest class highest, no header', async () => {
  const { iOverlayCsv } = await import('../lib/ioverlay.js');
  const entries = [
    { iracing_id: 30, class: 'AM' },
    { iracing_id: 10, class: 'Elite' },
    { iracing_id: 20, class: 'PRO' },
    { iracing_id: null, class: 'PRO' }, // no ID: can't be matched in the sim
    { iracing_id: 40, class: null },
  ];
  assert.equal(iOverlayCsv(entries, ['Elite', 'PRO', 'AM']), '10;Elite;FF3B3B;3\n20;PRO;3B9DFF;2\n30;AM;C8CDD5;1\n');
  assert.equal(iOverlayCsv(entries, []), ''); // single-class season
});

test('car numbers: read from the sheet as text, follow the sheet, and change nothing else', async () => {
  const { readEntryCsv } = await import('../lib/entries.js');
  const { planSignups } = await import('../lib/signups.js');
  const { readMembers, resolveEntries } = await import('../lib/members.js');
  const csv = 'iRacing name,iRacing customer ID,Which division?,"What car number would you like?\nMore than one option"\nAnn,11,PRO,089\nBob,12,AM,3\nCat,13,AM,"4, 5"\n';
  const { entries: rows, problems } = readEntryCsv(csv, ['Elite', 'PRO', 'AM']);
  assert.deepEqual(rows.map((r) => [r.iracing_id, r.number]), [[11, '089'], [12, '3'], [13, undefined]]);
  assert.equal(problems.length, 1);
  const s14 = { id: 'season-14', file: 'season-14.yml', name: 'Season 14' };
  const signup = { season: 'seasons/season-14.yml', status: 'approved', class: 'Elite' };
  const docs = [{ file: '11-ann.yml', data: { name: 'Ann', iracing_id: 11, class: 'PRO', signups: [signup], awaiting_approval: '' } }];
  const { writes, numbered } = planSignups({ docs, sheets: [{ season: s14, rows }], seasons: [s14] });
  const ann = writes.find((w) => w.file === '11-ann.yml').data;
  assert.deepEqual(ann.signups, [{ ...signup, car_number: '089' }]);
  assert.equal(numbered.length, 1);
  const { members } = readMembers([{ ...ann, file: '11-ann.yml' }], ['Elite', 'PRO', 'AM']);
  assert.equal(resolveEntries({ members, season: s14 }).entries[0].number, '089');
  assert.equal(planSignups({ docs: writes.map((w) => ({ file: w.file, data: w.data })), sheets: [{ season: s14, rows }], seasons: [s14] }).writes.length, 0);
});
