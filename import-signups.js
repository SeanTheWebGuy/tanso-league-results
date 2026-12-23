#!/usr/bin/env node
// Adds season sign-ups from each season's published Google Sheet to League members
// (members/*.yml), marked as awaiting approval. Run by the publish workflow before the
// build; the workflow then commits any new or changed member files.
//
// Nothing an admin has set is changed: names, classes and existing sign-ups are left
// alone. Problems never stop the site publishing; they're reported and skipped.
//
// Usage: node import-signups.js

import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { readEntryCsv } from './lib/entries.js';
import { fetchSheet } from './lib/sheets.js';
import { planSignups, buildApprovals } from './lib/signups.js';

const ROOT = path.dirname(new URL(import.meta.url).pathname);
const notes = [];
const say = (m) => {
  notes.push(m);
  console.log(m);
};
const load = (file) => {
  try {
    return yaml.load(fs.readFileSync(file, 'utf8')) ?? {};
  } catch (e) {
    say(`⚠ ${path.relative(ROOT, file)} couldn't be read, so it was left alone (${e.message.split('\n')[0]}).`);
    return null;
  }
};

const league = load(path.join(ROOT, 'league.yml')) ?? {};
const classes = (league.classes ?? []).map((c) => String(c).trim()).filter(Boolean);
const dir = (d) => (fs.existsSync(path.join(ROOT, d)) ? fs.readdirSync(path.join(ROOT, d)).filter((f) => /\.ya?ml$/.test(f)).sort() : []);

const seasons = dir('seasons').map((file) => {
  const data = load(path.join(ROOT, 'seasons', file)) ?? {};
  return { id: file.replace(/\.ya?ml$/, ''), file, name: data.name || file.replace(/\.ya?ml$/, ''), sheet: data.entries_sheet };
});

const sheets = [];
for (const season of seasons.filter((s) => s.sheet)) {
  try {
    const { entries, problems, personal } = readEntryCsv(await fetchSheet(season.sheet), classes);
    if (personal.length) {
      say(`⚠ ${season.name}: the Google Sheet shows ${personal.map((p) => `"${p.trim()}"`).join(', ')}, which anyone with the link can see, so it wasn't used. Publish a tab with only name, iRacing ID and class instead.`);
      continue;
    }
    for (const p of problems) say(`⚠ ${season.name}: ${p.replace(/the entry list file/g, 'the Google Sheet')}`);
    sheets.push({ season, rows: entries });
  } catch (e) {
    say(`⚠ ${season.name}: ${e.message}, so no sign-ups were added this time.`);
  }
}

// Member files that can't be read are left out, so they're never overwritten.
const docs = dir('members')
  .map((file) => ({ file, data: load(path.join(ROOT, 'members', file)) }))
  .filter((d) => d.data);
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London' }).format(new Date()); // YYYY-MM-DD, UK date
const { writes, records, created, added, skipped } = planSignups({ docs, sheets, seasons, today });
for (const s of skipped) say(`⚠ ${s}`);

fs.mkdirSync(path.join(ROOT, 'members'), { recursive: true });
for (const w of writes) {
  fs.writeFileSync(path.join(ROOT, 'members', w.file), yaml.dump(w.data, { lineWidth: -1, noRefs: true }));
}
// The Approvals page in Pages CMS. Only rewritten when the list changes.
const approvalsFile = path.join(ROOT, 'approvals.yml');
const approvals = yaml.dump(buildApprovals(records, seasons), { lineWidth: -1, noRefs: true });
const header = '# Kept up to date automatically by import-signups.js. Edits here are overwritten:\n# approve sign-ups on the driver\'s record under League members.\n';
if (!fs.existsSync(approvalsFile) || fs.readFileSync(approvalsFile, 'utf8') !== header + approvals) fs.writeFileSync(approvalsFile, header + approvals);

if (created.length) say(`New members awaiting approval: ${created.join(', ')}.`);
if (added.length) say(`Members signed up for a new season, awaiting approval: ${added.join(', ')}.`);
if (!writes.length) say('No new sign-ups.');

if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, ['### Sign-ups', '', ...notes.map((n) => `- ${n}`), ''].join('\n'));
}
