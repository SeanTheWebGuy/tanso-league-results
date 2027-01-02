// League members: one record per driver (name, iRacing ID, class), kept in members/
// and managed in Pages CMS. Pure functions, no file access, so they're easy to test.

import { matchClass, carNumber } from './entries.js';

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
const bare = (s) => norm(s).replace(/\d+$/, ''); // iRacing adds digits to duplicate names

/** An iRacing customer ID as a number, or null. */
export const idOf = (v) => {
  const n = Number(String(v ?? '').trim());
  return Number.isInteger(n) && n > 0 ? n : null;
};

/**
 * Tidy the members list as saved by Pages CMS.
 * @returns { members: [{ name, iracing_id, class, requested_class, history: [{ season, class }], file }], problems: string[] }
 */
export function readMembers(list, classes) {
  const members = [];
  const problems = [];
  const fix = (value, who, what) => {
    if (!value) return null;
    const cls = matchClass(value, classes);
    if (!cls) problems.push(`${who}'s ${what} "${value}" isn't one of the league's classes (${classes.join(', ')}), so it was ignored.`);
    return cls;
  };
  for (const m of list) {
    if (!m || (!m.name && !m.iracing_id)) continue;
    const name = String(m.name ?? '').trim();
    const id = idOf(m.iracing_id);
    const who = name || `Member ${m.iracing_id}`;
    if (!id) {
      problems.push(`${who} has no iRacing ID, so they can't be matched to results. Add it to their member record.`);
      continue;
    }
    const twin = members.find((x) => x.iracing_id === id);
    if (twin) {
      problems.push(`${who} and ${twin.name} have the same iRacing ID (${id}). Only ${twin.name} was used; delete or fix the other record.`);
      continue;
    }
    members.push({
      name: name || String(id),
      iracing_id: id,
      class: fix(m.class, who, 'class'),
      requested_class: fix(m.requested_class, who, 'requested class'),
      history: (m.class_history ?? [])
        .filter((h) => h && h.season)
        .map((h) => ({ season: String(h.season).trim(), class: fix(h.class, who, `class for ${h.season}`) })),
      signups: (m.signups ?? [])
        .filter((s) => s && s.season)
        .map((s) => ({ season: String(s.season).trim(), status: s.status || 'awaiting', asked_class: fix(s.asked_class, who, 'sign-up class'), class: fix(s.class, who, `class for ${s.season}`), number: carNumber(s.car_number) })),
      file: m.file,
    });
  }
  return { members, problems };
}

/** Find a member by iRacing ID, or by name (ignoring case, spacing and iRacing's added digits). */
export function findMember(members, { id, name }) {
  if (id) return members.find((m) => m.iracing_id === id);
  if (!name) return undefined;
  for (const key of [norm, bare]) {
    const hits = members.filter((m) => key(m.name) === key(name));
    if (hits.length) return hits.length === 1 ? hits[0] : undefined;
  }
  return undefined;
}

/**
 * Does a season reference point at this season? Accepts the file path Pages CMS stores
 * for a reference ("seasons/season-14.yml", with or without a leading /), the id or the name.
 * @param season { id, file, name }
 */
export function isSeason(value, season) {
  const v = norm(value).replace(/^\/+/, '');
  return [season.file && `seasons/${season.file}`, season.file, season.id, season.name].some((k) => k && norm(k) === v);
}

/** A member's sign-up for a season, if they have one. */
export const signupFor = (member, season) => member.signups?.find((s) => isSeason(s.season, season));

/** A member's class in a past season, if their class history records one. */
export function historyClass(member, season) {
  return member.history.find((h) => isSeason(h.season, season))?.class ?? null;
}

/**
 * A season's entry list, combining what's typed in for the season, an uploaded
 * entry file and the members list.
 *
 * Class, first that's set:
 *   1. the class typed in on the season's entry list (an override for that season)
 *   2. the member's class history for this season (keeps past seasons as raced)
 *   3. the member's class (the admins' decision)
 *   4. the class in the uploaded file (what the driver asked for on the sign-up form)
 * Name: the member's name, else the name typed in or in the file.
 *
 * Sign-ups (from the season's Google Sheet, added to League members by
 * import-signups.js) count once an admin has approved them on the member's record.
 * Awaiting and declined sign-ups aren't entered; awaiting ones are returned in `awaiting`.
 *
 * @param typed      [{ member, name, iracing_id, class }] from Pages CMS
 * @param fromFile   [{ name, iracing_id, class }] from an uploaded CSV
 * @param members    League members (readMembers), with their sign-ups
 * @param season     { id, file, name }
 * @returns { entries: [{ name, iracing_id, class, classFrom, memberId, fileClass }], awaiting: [member], problems }
 */
export function resolveEntries({ typed = [], fromFile = [], members = [], season }) {
  const entries = [];
  const awaiting = [];
  const problems = [];
  const add = (e, origin) => {
    const id = idOf(e.member) ?? idOf(e.iracing_id);
    const member = findMember(members, { id, name: e.name });
    if (e.member && !member) {
      problems.push(`the entry list picks member ${e.member}, who isn't in the members list any more. Pick them again or add them back.`);
    }
    const key = member?.iracing_id ?? id;
    const dupe = entries.find((x) => (key && x.iracing_id ? x.iracing_id === key : norm(x.name) === norm(e.name)));
    if (dupe) {
      if (!dupe.number && e.number) dupe.number = e.number;
      if (origin === 'season') problems.push(`${dupe.name} is on the entry list more than once. Only the first entry was used.`);
      else if (!dupe.fileClass && e.class) dupe.fileClass = e.class;
      return;
    }
    // A class set for this season only: on the season's entry list, or on the member's sign-up.
    const typedClass = origin === 'season' ? e.class || null : origin === 'signup' ? e.seasonClass || null : null;
    const pastClass = member ? historyClass(member, season) : null;
    const fileClass = origin === 'season' ? null : e.class || null;
    const [cls, classFrom] = typedClass
      ? [typedClass, 'season']
      : pastClass
        ? [pastClass, 'history']
        : member?.class
          ? [member.class, 'member']
          : fileClass
            ? [fileClass, 'file']
            : [null, null];
    entries.push({
      name: member?.name || String(e.name ?? '').trim() || String(key ?? ''),
      iracing_id: key,
      class: cls,
      classFrom,
      memberId: member?.iracing_id ?? null,
      fileClass,
      number: e.number || '', // text, to keep leading zeros
    });
  };
  for (const e of typed) if (e && (e.member || e.name || e.iracing_id)) add(e, 'season');
  for (const m of members) {
    const signup = signupFor(m, season);
    if (signup?.status === 'approved') add({ iracing_id: m.iracing_id, class: signup.asked_class, seasonClass: signup.class, number: signup.number }, 'signup');
  }
  for (const e of fromFile) if (e && (e.name || e.iracing_id)) add(e, 'file');
  for (const m of members) {
    if (signupFor(m, season)?.status === 'awaiting' && !entries.some((x) => x.memberId === m.iracing_id)) awaiting.push(m);
  }
  return { entries, awaiting, problems };
}

/**
 * The class a driver's iRating suggests.
 * @param bands [{ class, min_irating }], e.g. Elite 2501, PRO 1500, AM 0
 */
export function suggestClass(irating, bands = []) {
  if (irating == null) return null;
  const sorted = bands.filter((b) => b?.class).map((b) => ({ class: b.class, min: Number(b.min_irating) || 0 })).sort((a, b) => b.min - a.min);
  return sorted.find((b) => irating >= b.min)?.class ?? null;
}
