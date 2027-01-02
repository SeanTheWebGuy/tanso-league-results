// Season sign-ups: turning rows from a sign-up sheet into League member records.
// Pure functions, no file or network access, so they're easy to test.
//
// A member record holds one sign-up per season:
//   signups:
//     - season: seasons/season-14.yml   (the season's file, as Pages CMS stores a reference)
//       status: awaiting | approved | declined
//       asked_class: PRO               (what they chose on the form)
//   awaiting_approval: GT3 Season 14  (kept up to date here, so Pages CMS can list it)
//
// Only approved sign-ups are entered for the season. The importer adds new sign-ups as
// awaiting and never changes a sign-up, class or name that's already there, so admins'
// edits in Pages CMS always win.

import { idOf, isSeason, suggestClass } from './members.js';

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const slugOf = (s) => norm(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const tidyName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ').replace(/\s*\d+$/, ''); // iRacing's added digits

export const STATUSES = ['awaiting', 'approved', 'declined'];

/**
 * Work out what the sign-up sheets add to League members.
 * @param docs    member records as saved: [{ file, data }]
 * @param sheets  [{ season: { id, file, name }, rows: [{ name, iracing_id, class }] }]
 * @param seasons every season ({ id, file, name }), to name seasons in awaiting_approval
 * @param today   the date sign-ups are first seen (YYYY-MM-DD), stored as signed_up
 * @returns { writes: [{ file, data, created }], records: [{ file, data }], created: string[], added: string[], skipped: string[], numbered: string[] }
 */
export function planSignups({ docs, sheets, seasons, today = '' }) {
  const byFile = new Map(docs.map((d) => [d.file, { file: d.file, data: { ...d.data }, changed: false, created: false }]));
  const byId = new Map();
  for (const d of byFile.values()) {
    const id = idOf(d.data.iracing_id);
    if (id && !byId.has(id)) byId.set(id, d);
  }
  const created = [];
  const added = [];
  const skipped = [];
  const numbered = [];

  for (const { season, rows } of sheets) {
    const ref = `seasons/${season.file}`;
    for (const row of rows) {
      const id = idOf(row.iracing_id);
      const name = tidyName(row.name);
      if (!id) {
        skipped.push(`${name || 'A sign-up'} for ${season.name} has no iRacing ID, so it wasn't added to League members.`);
        continue;
      }
      const signup = { season: ref, status: 'awaiting', asked_class: row.class || '', ...(row.number ? { car_number: row.number } : {}), ...(row.irating ? { form_irating: row.irating } : {}), ...(today ? { signed_up: today } : {}) };
      let rec = byId.get(id);
      if (!rec) {
        let file = `${id}-${slugOf(name) || 'driver'}.yml`;
        while (byFile.has(file)) file = file.replace(/\.yml$/, '-2.yml');
        rec = {
          file,
          data: { name: name || String(id), iracing_id: id, class: row.class || '', requested_class: row.class || '', class_history: [], signups: [signup] },
          changed: true,
          created: true,
        };
        byFile.set(file, rec);
        byId.set(id, rec);
        created.push(`${rec.data.name} (${season.name})`);
        continue;
      }
      const list = Array.isArray(rec.data.signups) ? rec.data.signups : [];
      const existing = list.find((s) => s && isSeason(s.season, season));
      if (existing) {
        // Already signed up: leave the admins' decision alone. Only the car number follows the sheet.
        if (row.number && existing.car_number !== row.number) {
          rec.data.signups = list.map((s) => (s === existing ? { ...s, car_number: row.number } : s));
          rec.changed = true;
          numbered.push(`${rec.data.name} ${row.number} (${season.name})`);
        }
        continue;
      }
      rec.data.signups = [...list, signup];
      rec.changed = true;
      added.push(`${rec.data.name} (${season.name})`);
    }
  }

  // Keep the "awaiting approval" column in Pages CMS in step with the sign-ups.
  for (const rec of byFile.values()) {
    const waiting = (rec.data.signups ?? [])
      .filter((s) => s && s.status === 'awaiting')
      .map((s) => seasons.find((x) => isSeason(s.season, x))?.name ?? String(s.season).replace(/^\/?seasons\//, '').replace(/\.ya?ml$/, ''));
    const text = waiting.join(', ');
    if ((rec.data.awaiting_approval ?? '') !== text) {
      rec.data.awaiting_approval = text;
      rec.changed = true;
    }
  }

  const writes = [...byFile.values()].filter((r) => r.changed).map((r) => ({ file: r.file, data: r.data, created: r.created }));
  const records = [...byFile.values()].map((r) => ({ file: r.file, data: r.data }));
  return { writes, records, created, added, skipped, numbered };
}

/**
 * The Approvals page in Pages CMS (approvals.yml): every sign-up awaiting approval,
 * grouped by season, oldest first. Contains no times, so it only changes when the list does.
 * @param records member records after planSignups: [{ file, data }]
 * @param seasons [{ id, file, name, single }] in the order they're listed
 * @param ratings Map custId -> { irating, where } from their latest league race
 * @param bands   [{ class, min_irating }] from League settings, for the suggested class
 */
export function buildApprovals(records, seasons, { ratings = new Map(), bands = [] } = {}) {
  const groups = new Map(); // season name -> drivers
  for (const { data } of records) {
    for (const s of data.signups ?? []) {
      if (!s || s.status !== 'awaiting') continue;
      const season = seasons.find((x) => isSeason(s.season, x));
      const single = season?.single === true;
      // iRating from their latest race with us, otherwise the figure they gave on the form.
      const raced = ratings.get(idOf(data.iracing_id));
      const irating = raced?.irating ?? (Number(s.form_irating) > 0 ? Number(s.form_irating) : null);
      const suggested = single ? '' : suggestClass(irating, bands) ?? '';
      const asked = s.asked_class || '';
      const races = s.class || data.class || '';
      const name = season?.name ?? String(s.season);
      if (!groups.has(name)) groups.set(name, []);
      groups.get(name).push({
        driver: data.name,
        iracing_id: data.iracing_id,
        asked_class: single ? '' : asked,
        class: single ? 'Single class season' : races ? `${races}${s.class ? ' (set for this season)' : ''}` : '',
        irating: irating ?? '',
        irating_from: raced ? raced.where : irating ? 'their sign-up form (their own figure)' : "not known: they haven't raced with us yet",
        suggested_class: suggested,
        check: suggested && asked && suggested !== asked ? `Asked for ${asked}, but their iRating suggests ${suggested}` : '',
        signed_up: s.signed_up || '',
      });
    }
  }
  const order = (name) => {
    const i = seasons.findIndex((x) => x.name === name);
    return i < 0 ? seasons.length : i;
  };
  const list = [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || a.localeCompare(b, 'en'))
    .map(([season, drivers]) => {
      drivers.sort((a, b) => (a.signed_up || '9').localeCompare(b.signed_up || '9') || String(a.driver).localeCompare(String(b.driver), 'en'));
      return { season, waiting: `${drivers.length} awaiting approval`, drivers };
    });
  const n = list.reduce((t, g) => t + g.drivers.length, 0);
  return {
    status: n
      ? `${n} sign-up${n > 1 ? 's' : ''} awaiting approval${list.length > 1 ? `: ${list.map((g) => `${g.season} ${g.drivers.length}`).join(', ')}` : ''}`
      : 'Nothing to approve',
    seasons: list,
  };
}
