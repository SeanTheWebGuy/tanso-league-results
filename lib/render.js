// HTML templates. Plain template strings: no framework to learn or update.

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const lapTime = (s) => {
  if (s == null) return '';
  const m = Math.floor(s / 60);
  const sec = (s - m * 60).toFixed(3).padStart(6, '0');
  return m ? `${m}:${sec}` : sec;
};

const fmtDate = (d) =>
  d ? new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '';

const ordinal = (n) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return n + (teen ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] ?? 'th');
};

function layout({ league, title, root, nav, body }) {
  return `<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title ? `${title} · ${league.name}` : league.name)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Exo+2:ital,wght@0,400..900;1,600..900&display=swap">
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
<header class="site">
  <a class="brand" href="${root}index.html">${league.logo ? `<img src="${root}${esc(league.logo)}" alt="${esc(league.name)}" width="150" height="56">` : esc(league.name)}</a>
  <nav>${nav ?? ''}</nav>
</header>
<main>
${body}
</main>
<footer>
  <a class="iracing" href="https://www.iracing.com/" rel="noopener">
    <span>Results from</span>
    <img src="${root}assets/iracing-logo.png" alt="iRacing" width="150" height="28">
  </a>
  <p>Updated ${fmtDate(new Date().toISOString().slice(0, 10))}</p>
  <p class="legal">iRacing is a registered trademark of iRacing.com Motorsport Simulations, LLC. ${esc(league.name)} is an independent league and is not affiliated with or endorsed by iRacing.</p>
</footer>
</body>
</html>
`;
}

// Links to other sites open in a new tab and carry a small arrow.
const external = (url, label, cls = '') =>
  `<a class="ext${cls ? ` ${cls}` : ''}" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}<span aria-hidden="true"> ↗</span></a>`;

// The menu: the season's pages, its broadcast link (on that season's own pages only,
// and only if one is set), then the league's links (website, Discord).
function seasonNav(season, root, active, league, { onSeason = true } = {}) {
  const base = `${root}${season.id}/`;
  const link = (href, label, key) => `<a href="${base}${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return [
    link('index.html', 'Standings', 'standings'),
    link('schedule.html', 'Results', 'schedule'),
    season.hasEntries ? link('entries.html', 'Entries', 'entries') : '',
    onSeason && season.broadcast ? external(season.broadcast, 'Broadcast', 'live') : '',
    `<a href="${root}seasons.html"${active === 'seasons' ? ' aria-current="page"' : ''}>Seasons</a>`,
    ...(league?.links ?? []).map((l, i) => external(l.url, l.label, i === 0 ? 'first' : '')),
  ].join('');
}

function change(delta) {
  if (delta == null) return '<span class="chg new">new</span>';
  if (delta > 0) return `<span class="chg up" title="Up ${delta}">▲${delta}</span>`;
  if (delta < 0) return `<span class="chg down" title="Down ${-delta}">▼${-delta}</span>`;
  return '<span class="chg same">–</span>';
}

const slug = (s) => String(s ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-');
const badge = (cls) => (cls ? `<span class="cls cls-${slug(cls)}">${esc(cls)}</span>` : '');
const overallBadge = '<span class="cls cls-overall">Overall</span>';
const tableBadge = (t) => (t.overall ? overallBadge : badge(t.cls));
const tableId = (t) => (t.overall ? 'overall' : slug(t.cls));

function standingsTable({ standings, previous, rounds }) {
  if (!standings.length) return '<p class="empty">No results yet. Standings will appear after the first round.</p>';
  const prevPos = new Map(previous?.map((d) => [d.custId, d.position]) ?? []);
  const head = rounds.map((r) => `<th class="rnd" title="${esc(r.track)}"><a href="r${r.number}.html">R${r.number}</a></th>`).join('');
  const body = standings
    .map((d) => {
      const delta = previous ? (prevPos.has(d.custId) ? prevPos.get(d.custId) - d.position : null) : 0;
      const cells = rounds
        .map((r) => {
          const res = d.results[r.number];
          if (!res) return '<td class="rnd muted">·</td>';
          const label = res.dsq ? 'DSQ' : res.points;
          const cls = ['rnd', res.position === 1 && !res.dsq ? 'win' : res.position <= 3 && !res.dsq ? 'pod' : ''].join(' ');
          const val = res.dropped ? `<s>${label}</s>` : label;
          return `<td class="${cls.trim()}" title="${ordinal(res.position)}">${val}</td>`;
        })
        .join('');
      return `<tr>
  <td class="pos">${d.position}</td>
  <td class="chg-col">${rounds.length > 1 ? change(delta) : ''}</td>
  <td class="driver">${esc(d.name)}</td>
  ${cells}
  <td class="num">${d.wins || ''}</td>
  <td class="num">${d.deductions ? `<span class="pen">-${d.deductions}</span>` : ''}</td>
  <td class="pts">${d.total}</td>
</tr>`;
    })
    .join('\n');
  return `<div class="scroll"><table class="standings">
<thead><tr><th class="pos">Pos</th><th></th><th class="driver">Driver</th>${head}<th class="num">Wins</th><th class="num" title="Penalty points deducted">Pen</th><th class="pts">Pts</th></tr></thead>
<tbody>
${body}
</tbody></table></div>`;
}

export function renderStandings({ league, season, tables, rounds, countBest, root = '../' }) {
  const classMode = tables.some((t) => t.cls);
  const overallTable = tables.find((t) => t.overall);
  const dropNote =
    countBest < Infinity
      ? `<p class="note">Best ${countBest} of ${season.totalRounds} rounds count. Dropped rounds are <s>struck through</s>.</p>`
      : '';

  const latest = rounds.at(-1);
  const next = season.schedule.find((r) => !rounds.some((x) => x.number === r.number));
  const winners = latest
    ? classMode
      ? [
          ...tables.filter((t) => t.cls).map((t) => latest.rows.find((x) => x.cls === t.cls && x.classPosition === 1 && !x.dsq)).filter(Boolean)
            .map((w) => `${badge(w.cls)} ${esc(w.name)}`),
          ...(overallTable && latest.rows.find((x) => !x.dsq) ? [`${overallBadge} ${esc(latest.rows.find((x) => !x.dsq).name)}`] : []),
        ].join('<br>')
      : `Won by ${esc(latest.rows[0]?.name)}`
    : '';
  const leaders = tables
    .filter((t) => t.standings[0])
    .map((t) => {
      const [a, b] = t.standings;
      return `${tableBadge(t)} <strong>${esc(a.name)}</strong> ${a.total} pts${b ? `, ${a.total - b.total} ahead` : ''}`;
    });

  const cards = `<div class="cards">
  ${latest ? `<a class="card" href="r${latest.number}.html"><span class="label">Latest result</span><strong>Round ${latest.number}: ${esc(latest.track)}</strong><span>${winners}</span></a>` : ''}
  ${next ? `<div class="card"><span class="label">Next round</span><strong>Round ${next.number}: ${esc(next.track || 'TBC')}</strong><span>${fmtDate(next.date) || 'Date TBC'}${next.car ? ` · ${esc(next.car)}` : ''}</span></div>` : ''}
  ${leaders.length ? `<div class="card"><span class="label">Championship ${leaders.length > 1 ? 'leaders' : 'leader'}</span><span class="leaders">${leaders.join('<br>')}</span></div>` : ''}
</div>`;

  const jump = classMode
    ? `<nav class="jump">${tables.map((t) => `<a href="#${tableId(t)}">${tableBadge(t)}</a>`).join('')}</nav>`
    : '';
  const sections = tables
    .map((t) =>
      t.overall
        ? `<section id="overall"><h2>${overallBadge} Overall championship</h2>
<p class="note">Every driver scored together by overall finishing position, ignoring class.</p>
${standingsTable({ ...t, rounds })}</section>`
        : t.cls
        ? `<section id="${slug(t.cls)}"><h2>${badge(t.cls)} ${esc(t.cls)} championship</h2>\n${standingsTable({ ...t, rounds })}</section>`
        : `<h2>Driver standings</h2>\n${standingsTable({ ...t, rounds })}`,
    )
    .join('\n');

  return layout({
    league,
    root,
    title: `${season.name} standings`,
    nav: seasonNav(season, root, 'standings', league),
    body: `<h1>${esc(season.name)}</h1>
${season.car ? `<p class="sub">${esc(season.car)}</p>` : ''}
${cards}
${jump}
${dropNote}
${sections}`,
  });
}

export function renderRound({ league, season, round, root = '../' }) {
  const classes = season.classes ?? [];
  const classMode = classes.length > 0;
  const rows = round.rows
    .map((r) => {
      const gained = r.start ? r.start - r.position : null;
      const status = r.dsq ? 'DSQ' : r.status === 'Running' ? '' : r.status;
      const clsCell = classMode
        ? `<td class="clspos">${r.cls ? `${badge(r.cls)} <span>${r.dsq ? '' : `P${r.classPosition}`}</span>` : '<span class="muted" title="Not on the entry list">–</span>'}</td>`
        : '';
      return `<tr class="${r.dsq ? 'dsq' : ''}${!r.classified && !r.dsq ? ' nc' : ''}" data-cls="${esc(r.cls ?? '')}">
  <td class="pos">${r.dsq ? 'DSQ' : r.position}</td>
  ${clsCell}
  <td class="num muted">${r.start ?? ''}</td>
  <td class="chg-col">${gained == null ? '' : change(gained)}</td>
  <td class="driver">${esc(r.name)}${r.bonuses.length ? ` ${r.bonuses.map((b) => `<span class="tag">${esc(b)}</span>`).join(' ')}` : ''}${r.notes.map((n) => `<div class="pen-note">${esc(n)}</div>`).join('')}${r.info.map((n) => `<div class="info-note">${esc(n)}</div>`).join('')}</td>
  <td class="car">${esc(r.car)}</td>
  <td class="num">${r.laps}</td>
  <td class="num">${r.lapsLed || ''}</td>
  <td class="num${r.fastestLap ? ' fl' : ''}">${lapTime(r.bestLap)}</td>
  <td class="num">${r.incidents}x</td>
  <td class="status">${esc(status)}${!r.classified && !r.dsq ? ' <span class="muted">(NC)</span>' : ''}</td>
  ${round.overall ? `<td class="num opts">${r.overallPoints}</td>` : ''}
  <td class="pts">${r.points}${r.bonusPoints ? `<small>incl. +${r.bonusPoints} bonus</small>` : ''}</td>
</tr>`;
    })
    .join('\n');

  return layout({
    league,
    root,
    title: `Round ${round.number} results`,
    nav: seasonNav(season, root, 'schedule', league),
    body: `<p class="crumb"><a href="index.html">${esc(season.name)}</a></p>
<h1>Round ${round.number}: ${esc(round.track)}</h1>
<p class="sub">${fmtDate(round.date)}${round.car ? ` · ${esc(round.car)}` : ''}${round.subsessionId ? ` · iRacing session ${esc(round.subsessionId)}` : ''}</p>
${classMode ? `<div class="filter" role="group" aria-label="Show class">
  <button type="button" data-show="" aria-pressed="true">All</button>
  ${classes.map((c) => `<button type="button" data-show="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('\n  ')}
</div>` : ''}
<div class="scroll"><table class="results">
<thead><tr><th class="pos">Pos</th>${classMode ? '<th class="clspos">Class</th>' : ''}<th class="num" title="Starting position">Grid</th><th></th><th class="driver">Driver</th><th class="car">Car</th><th class="num">Laps</th><th class="num" title="Laps led">Led</th><th class="num">Best lap</th><th class="num" title="Incidents">Inc</th><th class="status">Status</th>${round.overall ? '<th class="num opts" title="Overall championship points">Overall</th>' : ''}<th class="pts">${classMode ? 'Class pts' : 'Pts'}</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="note">${classMode ? 'Class points are scored by position within class. ' : ''}${round.overall ? 'Overall points are scored by overall finishing position, ignoring class. ' : ''}${round.bonusNote ? `${esc(round.bonusNote)} ` : ''}NC = not classified (under ${esc(round.minLapsPercent)}% race distance), no points awarded. <span class="fl">Purple</span> = fastest lap.</p>
<nav class="pager">
${round.prev ? `<a href="r${round.prev}.html">← Round ${round.prev}</a>` : '<span></span>'}
${round.next ? `<a href="r${round.next}.html">Round ${round.next} →</a>` : '<span></span>'}
</nav>
${classMode ? `<script>
{
  const buttons = document.querySelectorAll('.filter button');
  const rows = document.querySelectorAll('table.results tbody tr');
  for (const b of buttons) b.addEventListener('click', () => {
    for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
    for (const r of rows) r.hidden = b.dataset.show !== '' && r.dataset.cls !== b.dataset.show;
  });
}
</script>` : ''}`,
  });
}

export function renderSchedule({ league, season, rounds, root = '../' }) {
  const showCar = season.schedule.some((s) => s.car);
  const rows = season.schedule
    .map((s) => {
      const r = rounds.find((x) => x.number === s.number);
      const track = r?.track || s.track || 'TBC';
      const classWinners = (season.classes ?? []).map((c) => r?.rows.find((x) => x.cls === c && x.classPosition === 1 && !x.dsq)).filter(Boolean);
      const winner = classWinners.length ? classWinners.map((w) => `${badge(w.cls)} ${esc(w.name)}`).join(' ') : esc(r?.rows[0]?.name);
      return `<tr${r ? '' : ' class="upcoming"'}>
  <td class="pos">${s.number}</td>
  <td>${fmtDate(r?.date ?? s.date) || 'TBC'}</td>
  <td class="driver">${r ? `<a href="r${s.number}.html">${esc(track)}</a>` : esc(track)}</td>
  ${showCar ? `<td>${esc(s.car)}</td>` : ''}
  <td>${r ? winner : '<span class="muted">Upcoming</span>'}</td>
</tr>`;
    })
    .join('\n');

  return layout({
    league,
    root,
    title: `${season.name} results`,
    nav: seasonNav(season, root, 'schedule', league),
    body: `<p class="crumb"><a href="index.html">${esc(season.name)}</a></p>
<h1>Schedule and results</h1>
<div class="scroll"><table class="schedule">
<thead><tr><th class="pos">Rnd</th><th>Date</th><th class="driver">Track</th>${showCar ? '<th>Car</th>' : ''}<th>${(season.classes ?? []).length ? 'Class winners' : 'Winner'}</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`,
  });
}

/** A season's entry list: name, class and iRating (from their latest league race). */
export function renderEntries({ league, season, drivers, root = '../' }) {
  const classes = season.classes ?? [];
  const rank = (c) => (classes.indexOf(c) + 1 || classes.length + 1);
  const sorted = [...drivers].sort((a, b) => rank(a.class) - rank(b.class) || String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }));
  const counts = classes.map((c) => [c, drivers.filter((d) => d.class === c).length]).filter(([, n]) => n);
  const rows = sorted
    .map((d, i) => `<tr data-cls="${esc(slug(d.class))}">
  <td class="pos">${i + 1}</td>
  <td class="driver">${esc(d.name)}</td>
  ${classes.length ? `<td>${badge(d.class) || '<span class="muted">TBC</span>'}</td>` : ''}
  <td class="num">${d.irating ?? '<span class="muted">–</span>'}</td>
</tr>`)
    .join('\n');
  const filters = counts.length > 1
    ? `<nav class="jump entry-filters"><button type="button" data-f="" aria-pressed="true">All <span class="muted">${drivers.length}</span></button>${counts.map(([c, n]) => `<button type="button" data-f="${esc(slug(c))}" aria-pressed="false">${badge(c)} <span class="muted">${n}</span></button>`).join('')}</nav>`
    : '';
  return layout({
    league,
    root,
    title: `${season.name} entries`,
    nav: seasonNav(season, root, 'entries', league),
    body: `<p class="crumb"><a href="index.html">${esc(season.name)}</a></p>
<h1>Entries</h1>
<p class="note">${drivers.length} driver${drivers.length === 1 ? '' : 's'} entered${counts.length ? `: ${counts.map(([c, n]) => `${esc(c)} ${n}`).join(' · ')}` : ''}. iRating is from each driver's most recent race with us, so it's blank until they've raced in the league.</p>
${filters}
<div class="scroll"><table class="entries">
<thead><tr><th class="pos">#</th><th class="driver">Driver</th>${classes.length ? '<th>Class</th>' : ''}<th class="num">iRating</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
${filters ? `<script>
const rows = document.querySelectorAll('table.entries tbody tr');
const btns = document.querySelectorAll('.entry-filters button');
const show = (f) => {
  let n = 0;
  for (const r of rows) { const on = !f || r.dataset.cls === f; r.hidden = !on; if (on) r.cells[0].textContent = ++n; }
  for (const b of btns) b.setAttribute('aria-pressed', String(b.dataset.f === f));
};
for (const b of btns) b.addEventListener('click', () => show(b.dataset.f));
</script>` : ''}`,
  });
}

export function renderSeasons({ league, seasons, current, root = '' }) {
  const items = [...seasons]
    .reverse()
    .map(
      (s) => `<li><a href="${s.id}/index.html">${esc(s.name)}</a>${s.id === current.id ? ' <span class="tag">Current</span>' : ''}
<span class="muted">${s.roundsHeld} of ${s.totalRounds} rounds${s.leaders?.length ? ` · ${s.complete ? 'Champions' : 'Leaders'}: ${s.leaders.map(esc).join(', ')}` : ''}</span></li>`,
    )
    .join('\n');
  return layout({
    league,
    root,
    title: 'Seasons',
    nav: seasonNav(current, root, 'seasons', league, { onSeason: false }),
    body: `<h1>Seasons</h1><ul class="seasons">${items}</ul>`,
  });
}

export function renderRedirect(target, league) {
  return `<!DOCTYPE html><meta charset="utf-8"><title>${esc(league.name)}</title><meta name="description" content="Race results and championship standings for an iRacing league."><meta name="claude:search" content="Race results and championship standings for an iRacing sim racing league. Browse round-by-round results with penalties and bonus points, and a driver championship table with drop rounds. Clean, mobile-friendly results site with a red header."><meta http-equiv="refresh" content="0; url=${target}"><link rel="canonical" href="${target}"><a href="${target}">Continue</a>\n`;
}

// Unlisted page for admins: anything the build had to skip or couldn't apply.
export function renderChecks({ league, problems, current, root = '' }) {
  const body = problems.length
    ? `<p class="sub">The site was published, but these items were skipped or couldn't be applied. Fix them in Pages CMS and the site updates itself.</p>
<ul class="seasons">${problems.map((p) => `<li><strong>${esc(p.where)}</strong><span class="muted">${esc(p.message.charAt(0).toUpperCase() + p.message.slice(1))}</span></li>`).join('\n')}</ul>`
    : '<p class="empty">Everything checks out. No problems found in the last update.</p>';
  return layout({
    league,
    root,
    title: 'Admin checks',
    nav: seasonNav(current, root, '', league, { onSeason: false }),
    body: `<h1>Admin checks</h1>\n${body}\n<p class="note"><a href="members.html">League members, iRatings and suggested classes →</a></p>`,
  }).replace('<head>', '<head>\n<meta name="robots" content="noindex">');
}

// Unlisted page for admins: every league member with their latest iRating and the
// class it suggests, to help with class decisions in Pages CMS.
export function renderMembers({ league, current, classes, members, others, awaiting = [], bands, seasons = [], root = '' }) {
  const order = (c) => (classes.includes(c) ? classes.indexOf(c) : classes.length);
  const byName = (a, b) => String(a.name).localeCompare(String(b.name), 'en');
  const sorted = [...members].sort((a, b) => order(a.class) - order(b.class) || byName(a, b));
  const seasonId = new Map(seasons.map((x) => [x.name, x.id]));
  const rating = (r) => (r ? `<span title="${r.date ? `Going into ${esc(r.where)}` : `From ${esc(r.where)}`}">${r.irating}${r.date ? '' : '<sup>*</sup>'}</span>` : '<span class="muted">–</span>');
  const clsBadge = (c) => (c ? badge(c) : '<span class="muted">no class</span>');
  const suggested = (m) => {
    if (!m.suggested) return '<span class="muted">–</span>';
    const differs = m.class && m.suggested !== m.class;
    return `${badge(m.suggested)}${differs ? ' <span class="flag" title="Different to their class">≠</span>' : ''}`;
  };
  const fromLabel = { season: 'set for this season', history: 'from class history', member: '', file: 'from entry file' };
  const asked = (m) => {
    const fromFile = [...m.seasons].reverse().find((x) => x.fileClass)?.fileClass;
    if (m.requested_class) return badge(m.requested_class);
    return fromFile && fromFile !== m.class ? `${badge(fromFile)} <span class="muted small">(entry file)</span>` : '<span class="muted">–</span>';
  };
  // Each row says which seasons it's in and its class in each, so the filters can show
  // a season's entry list with the classes raced that season. data-view="" is the
  // all-seasons view; data-view="<season id>" is shown when that season is picked.
  const rowAttrs = (allCls, perSeason) =>
    `data-cls="${esc(allCls ?? '')}" data-seasons="${esc(perSeason.map((x) => x.id).join(' '))}"${perSeason.map((x) => ` data-cls-${esc(x.id)}="${esc(x.cls ?? '')}"`).join('')}`;
  const views = (all, perSeason) =>
    `<span data-view="">${all}</span>${perSeason.map((x) => `<span data-view="${esc(x.id)}" hidden>${x.html}</span>`).join('')}`;
  const plural = (n) => `${n} season${n === 1 ? '' : 's'}`;
  const entered = (list) =>
    list.length
      ? `<span title="${esc(list.map((x) => `${x.season}: ${x.class ?? 'no class'}`).join('\n'))}">${plural(list.length)}</span>`
      : '<span class="muted">None yet</span>';

  const rows = sorted
    .map((m) => {
      const per = m.seasons.map((x) => ({ id: x.seasonId, cls: x.class, season: x.season, classFrom: x.classFrom }));
      return `<tr ${rowAttrs(m.class, per)}>
  <td class="driver">${esc(m.name)}<div class="muted small">${m.iracing_id}</div></td>
  <td>${views(m.class ? badge(m.class) : '<span class="pen">Not set</span>', per.map((x) => ({ id: x.id, html: clsBadge(x.cls) })))}</td>
  <td>${asked(m)}</td>
  <td class="num">${rating(m.rating)}</td>
  <td>${suggested(m)}</td>
  <td class="small">${views(entered(m.seasons), per.map((x) => ({ id: x.id, html: fromLabel[x.classFrom] ? `<span class="muted">Class ${fromLabel[x.classFrom]}</span>` : 'Entered' })))}</td>
</tr>`;
    })
    .join('\n');

  // Drivers without a member record: same class in every season they're in.
  const simpleRows = (list, clsOf) =>
    [...list]
      .sort(byName)
      .map((n) => {
        const per = n.seasons.map((name) => ({ id: seasonId.get(name) ?? '', cls: clsOf(n) }));
        return `<tr ${rowAttrs(clsOf(n), per)}>
  <td class="driver">${esc(n.name || 'No name given')}<div class="muted small">${esc(n.iracing_id ?? 'No iRacing ID')}</div></td>
  <td>${clsOf(n) ? badge(clsOf(n)) : '<span class="muted">–</span>'}</td>
  <td class="num">${rating(n.rating)}</td>
  <td>${n.suggested ? badge(n.suggested) : '<span class="muted">–</span>'}</td>
  <td class="small">${n.seasons.map(esc).join('<br>')}</td>
</tr>`;
      })
      .join('\n');

  const sortedBands = [...bands].sort((a, b) => b.min_irating - a.min_irating);
  const bandText = sortedBands
    .map((b, i) => `${badge(b.class)} ${Number(b.min_irating) > 0 ? `${b.min_irating}+` : sortedBands[i - 1] ? `under ${sortedBands[i - 1].min_irating}` : 'any'}`)
    .join(' · ');

  const table = (key, head, body) => `<p class="count" data-count="${key}"></p>
<div class="scroll"><table class="members" data-table="${key}">
<thead><tr>${head}</tr></thead>
<tbody>
${body}
</tbody></table></div>
<p class="empty" data-none="${key}" hidden>No drivers match these filters.</p>`;

  const filters = `<div class="member-filters">
  <label>Season <select id="f-season">
    <option value="">All members</option>
    ${[...seasons].reverse().map((x) => `<option value="${esc(x.id)}">${esc(x.name)}</option>`).join('\n    ')}
  </select></label>
  <div class="filter" role="group" aria-label="Class">
    <button type="button" data-cls="" aria-pressed="true">All</button>
    ${classes.map((c) => `<button type="button" data-cls="${esc(c)}" aria-pressed="false">${esc(c)}</button>`).join('\n    ')}
  </div>
</div>`;

  const script = `<script>
{
  const season = document.getElementById('f-season');
  const buttons = document.querySelectorAll('.member-filters button');
  let cls = '';
  const apply = () => {
    const s = season.value;
    for (const t of document.querySelectorAll('table[data-table]')) {
      let shown = 0;
      for (const r of t.tBodies[0].rows) {
        const inSeason = !s || r.dataset.seasons.split(' ').includes(s);
        const rowCls = s ? r.getAttribute('data-cls-' + s) : r.dataset.cls;
        r.hidden = !inSeason || (cls !== '' && rowCls !== cls);
        if (!r.hidden) shown++;
        for (const v of r.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== s;
      }
      const key = t.dataset.table;
      document.querySelector('[data-count="' + key + '"]').textContent =
        shown + ' driver' + (shown === 1 ? '' : 's') + (s ? { awaiting: ' awaiting approval for ', members: ' entered for ', others: ' in ' }[key] + season.selectedOptions[0].text : '') + (cls ? ' in ' + cls : '');
      document.querySelector('[data-none="' + key + '"]').hidden = shown > 0;
      t.parentElement.hidden = shown === 0;
    }
    const q = new URLSearchParams();
    if (s) q.set('season', s);
    if (cls) q.set('class', cls);
    history.replaceState(null, '', q.toString() ? '?' + q : location.pathname);
  };
  for (const b of buttons) b.addEventListener('click', () => {
    cls = b.dataset.cls;
    for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
    apply();
  });
  season.addEventListener('change', apply);
  // Filters are kept in the address, so a filtered view can be bookmarked or shared.
  const q = new URLSearchParams(location.search);
  if ([...season.options].some((o) => o.value === q.get('season'))) season.value = q.get('season');
  const b = [...buttons].find((x) => x.dataset.cls === (q.get('class') ?? ''));
  if (b) b.click(); else apply();
}
</script>`;

  return layout({
    league,
    root,
    title: 'League members',
    nav: seasonNav(current, root, '', league, { onSeason: false }),
    body: `<h1>League members</h1>
<p class="sub">For admins. Change classes and add drivers in Pages CMS under <strong>League members</strong>. The admins have the final say on class; the suggestion is only a guide.</p>
<p class="note"><a href="checks.html">Admin checks page →</a></p>
${bandText ? `<p class="note">Suggested class from iRating: ${bandText}. iRating is taken from each driver's most recent league race.</p>` : ''}
${filters}
${awaiting.length ? `<h2>Awaiting approval</h2>
<p class="note">These drivers have signed up and been added to League members, but aren't entered until an admin approves them. To approve, in Pages CMS open <strong>League members</strong> (sort by <strong>Awaiting approval for</strong>), open the driver, check their <strong>Class</strong>, set the season's sign-up to <strong>Approved</strong> and save.</p>
${table('awaiting', '<th class="driver">Driver</th><th>Asked for</th><th class="num">iRating</th><th>Suggested</th><th>Awaiting approval for</th>', simpleRows(awaiting, (a) => a.class))}
<h2>Members</h2>` : ''}
${members.length ? `${table('members', '<th class="driver">Driver</th><th>Class</th><th title="Requested class, or the class they asked for on an entry file">Asked for</th><th class="num">iRating</th><th>Suggested</th><th title="Hover for the seasons and classes">Seasons entered</th>', rows)}` : '<p class="empty">No members yet. Add them in Pages CMS under League members.</p>'}
${others.length ? `<h2>Not in the members list</h2>
<p class="note">These drivers are on an entry list or raced, but have no member record. Add them under League members so their class is kept in one place.</p>
${table('others', '<th class="driver">Driver</th><th>Class used</th><th class="num">iRating</th><th>Suggested</th><th>Seasons</th>', simpleRows(others, (n) => n.fileClass))}` : ''}
${script}`,
  }).replace('<head>', '<head>\n<meta name="robots" content="noindex">');
}
