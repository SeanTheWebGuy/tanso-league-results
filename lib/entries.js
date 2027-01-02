// Reads a season's entry list from a CSV file (e.g. a spreadsheet or Google Form
// export) and merges it with entries typed in by hand. Pure functions: no file access.

/** Parse CSV text into an array of rows (arrays of strings). Handles quotes, commas
 *  or semicolons, Windows line endings and a leading byte-order mark. */
export function parseCsv(text) {
  const src = String(text ?? '').replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delim = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && src[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((f) => f.trim() !== ''));
}

const norm = (s) => String(s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

// Which column holds what, from the header row. Order matters: find the ID column
// first so "iRacing ID" isn't taken as the name.
function findColumns(header) {
  const h = header.map(norm);
  const used = new Set();
  const pick = (test) => {
    const i = h.findIndex((x, idx) => !used.has(idx) && test(x));
    if (i >= 0) used.add(i);
    return i;
  };
  const either = (a, b) => { const i = pick(a); return i >= 0 ? i : pick(b); };
  const personal = (x) => PERSONAL.test(x);
  const id = either(
    (x) => /iracing|customer|cust_?id|member id/.test(x) && /\bid\b|number|\bno\b/.test(x), // whole words: "provide" isn't an ID
    (x) => /^id$|^(driver|racing) id$/.test(x),
  );
  const number = pick((x) => /\b(car|race|racing|driver) (number|no)\b|^(number|no\.?)$/.test(x)); // e.g. "What car number would you like?"
  const cls = pick((x) => /\b(class|category|tier|division)\b/.test(x));
  const rating = pick((x) => /\birating\b/.test(x)); // e.g. "What is your iRating?" (self-reported)
  const name = either(
    (x) => /^(driver'?s? )?(full )?name$|^driver$/.test(x),
    (x) => /name|driver/.test(x) && !/first|last|sur|team|car|discord|user/.test(x) && !personal(x),
  );
  const first = name < 0 ? pick((x) => /first ?name|forename|given/.test(x)) : -1;
  const last = name < 0 ? pick((x) => /last ?name|surname|family/.test(x)) : -1;
  return { id, cls, name, first, last, rating, number };
}

// Column headings that suggest personal details, which shouldn't be in a public repository.
const PERSONAL = /e-?mail|phone|mobile|address|discord|whats ?app|telephone|date of birth|\bdob\b/;

/** A car number as text, so leading zeros are kept ("03" and "3" are different numbers).
 *  Anything that isn't one number of up to three digits gives ''. */
export function carNumber(value) {
  return String(value ?? '').trim().match(/^#?\s*(\d{1,3})$/)?.[1] ?? '';
}

/** Match a class as written in a spreadsheet ("pro", "Amateur", "Elite drivers") to one of the league's classes. */
export function matchClass(value, classes) {
  const v = norm(value);
  if (!v) return null;
  return classes.find((c) => norm(c) === v) ?? classes.find((c) => v.startsWith(norm(c))) ?? null;
}

/**
 * Turn CSV text into entries ({ name, iracing_id, class }).
 * @returns { entries, problems } where problems are plain-English strings.
 */
export function readEntryCsv(text, classes) {
  const problems = [];
  const rows = parseCsv(text);
  if (rows.length < 2) return { entries: [], problems: ['the entry list file has no drivers in it.'] };
  const [header, ...data] = rows;
  const col = findColumns(header);
  if (col.name < 0 && col.first < 0) {
    return { entries: [], problems: ['the entry list file needs a column headed "Name" (or "Driver name"), so it was ignored.'] };
  }
  if (col.cls < 0) problems.push('the entry list file has no "Class" column, so its drivers have no class and score no points.');

  const personal = header.filter((h) => PERSONAL.test(norm(h)));
  if (personal.length) {
    problems.push(`the entry list file includes ${personal.map((p) => `"${p.trim()}"`).join(', ')}. Uploaded files can be seen publicly, so remove personal details from the file and upload it again.`);
  }

  const entries = [];
  data.forEach((r, i) => {
    const name = (col.name >= 0 ? String(r[col.name] ?? '') : `${r[col.first] ?? ''} ${col.last >= 0 ? r[col.last] ?? '' : ''}`)
      .trim()
      .replace(/\s+/g, ' ');
    const idText = col.id >= 0 ? String(r[col.id] ?? '').replace(/\D/g, '') : '';
    const rawClass = col.cls >= 0 ? String(r[col.cls] ?? '').trim() : '';
    if (!name && !idText) return;
    const line = `line ${i + 2} of the entry list file (${name || idText})`;
    const cls = matchClass(rawClass, classes);
    if (rawClass && !cls) problems.push(`${line}: "${rawClass}" isn't one of the league's classes (${classes.join(', ')}).`);
    else if (!rawClass && col.cls >= 0) problems.push(`${line} has no class, so they score no points.`);
    const ratingText = col.rating >= 0 ? String(r[col.rating] ?? '').replace(/\D/g, '') : '';
    const rawNumber = col.number >= 0 ? String(r[col.number] ?? '').trim() : '';
    const number = carNumber(rawNumber);
    if (rawNumber && !number) problems.push(`${line}: the car number "${rawNumber}" isn't a single number of up to three digits, so it was left out.`);
    entries.push({ name: name || null, iracing_id: idText ? Number(idText) : null, class: cls, fromFile: true, ...(ratingText ? { irating: Number(ratingText) } : {}), ...(number ? { number } : {}) });
  });

  // Duplicates within the file.
  const seen = new Map();
  for (const e of entries) {
    const key = e.iracing_id ? `id:${e.iracing_id}` : `name:${norm(e.name)}`;
    if (seen.has(key)) problems.push(`${e.name || e.iracing_id} is in the entry list file more than once; the first line is used.`);
    else seen.set(key, e);
  }
  return { entries: [...seen.values()], problems, personal };
}

/**
 * Combine entries typed into Pages CMS with entries from a file. Typed entries win
 * where the same driver (same iRacing ID, or same name if either has no ID) is in both.
 */
export function mergeEntries(manual, fromFile) {
  const same = (a, b) => (a.iracing_id && b.iracing_id ? Number(a.iracing_id) === Number(b.iracing_id) : norm(a.name) === norm(b.name));
  return [...manual, ...fromFile.filter((f) => !manual.some((m) => same(m, f)))];
}
