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

// A fingerprint of style.css, added to its link so browsers fetch the new copy
// whenever it changes instead of using an old one they've saved.
let assetVersion = '';
export const setAssetVersion = (v) => {
  assetVersion = v;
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
<link rel="stylesheet" href="${root}style.css${assetVersion ? `?v=${assetVersion}` : ''}">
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

// Video links. All TRG broadcasts are on YouTube, so YouTube links get its logo;
// anything else gets a plain play symbol.
const isYouTube = (url) => /(^|\.)(youtube\.com|youtu\.be)$/i.test((() => { try { return new URL(url).hostname; } catch { return ''; } })());
const videoIcon = (url) =>
  isYouTube(url)
    ? '<svg class="yt-icon" viewBox="0 0 28 20" aria-hidden="true" focusable="false"><rect class="yt-bg" width="28" height="20" rx="5"/><path class="yt-fg" d="M11.2 5.7v8.6L18.6 10z"/></svg>'
    : '<span class="play-icon" aria-hidden="true">▶</span>';
/** A video link with the YouTube logo: `big` for the button under headings. */
const videoLink = (url, label, { big = false, cls = '' } = {}) =>
  `<a class="video-link${big ? ' video-btn' : ''}${cls ? ` ${cls}` : ''}" href="${esc(url)}" target="_blank" rel="noopener">${videoIcon(url)}<span>${esc(label)}</span></a>`;
const onYouTube = (url) => (isYouTube(url) ? ' on YouTube' : '');

// The menu: the season's pages, its broadcast link (on that season's own pages only,
// and only if one is set), then the league's links (website, Discord).
function seasonNav(season, root, active, league, { onSeason = true } = {}) {
  const base = `${root}${season.id}/`;
  const link = (href, label, key) => `<a href="${base}${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return [
    link('index.html', 'Standings', 'standings'),
    link('schedule.html', 'Results', 'schedule'),
    season.hasEntries ? link('entries.html', 'Entries', 'entries') : '',
    onSeason && season.broadcast ? videoLink(season.broadcast, 'Broadcast', { cls: 'live' }) : '',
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
    body: `<div class="season-head"><div class="season-head-text">
<h1 class="season-title">${esc(season.name)}</h1>
<h2 class="page-title">Standings</h2>
${season.car ? `<p class="sub">${esc(season.car)}</p>` : ''}
${season.broadcast ? `<p class="watch">${videoLink(season.broadcast, `Watch the broadcasts${onYouTube(season.broadcast)}`, { big: true })}</p>` : ''}
</div>${sponsorStrip(season, root)}</div>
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
    body: `<div class="season-head"><div class="season-head-text">
<h1 class="season-title"><a href="index.html">${esc(season.name)}</a></h1>
<h2 class="page-title">Round ${round.number}: ${esc(round.track)}</h2>
<p class="sub">${fmtDate(round.date)}${round.car ? ` · ${esc(round.car)}` : ''}${round.subsessionId ? ` · iRacing session ${esc(round.subsessionId)}` : ''}</p>
${round.video ? `<p class="watch">${videoLink(round.video, `Watch this race${onYouTube(round.video)}`, { big: true })}</p>` : ''}
${!round.video && season.broadcast ? `<p class="watch">${videoLink(season.broadcast, `Watch the broadcasts${onYouTube(season.broadcast)}`, { big: true })}</p>` : ''}
</div>${sponsorStrip(season, root)}</div>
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
  const showVideo = season.schedule.some((s) => s.video);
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
  ${showVideo ? `<td class="video">${s.video ? videoLink(s.video, 'Watch') : ''}</td>` : ''}
</tr>`;
    })
    .join('\n');

  return layout({
    league,
    root,
    title: `${season.name} results`,
    nav: seasonNav(season, root, 'schedule', league),
    body: `<div class="season-head"><div class="season-head-text">
<h1 class="season-title"><a href="index.html">${esc(season.name)}</a></h1>
<h2 class="page-title">Schedule and results</h2>
${season.broadcast ? `<p class="watch">${videoLink(season.broadcast, `Watch the broadcasts${onYouTube(season.broadcast)}`, { big: true })}</p>` : ''}
</div>${sponsorStrip(season, root)}</div>
<div class="scroll"><table class="schedule">
<thead><tr><th class="pos">Rnd</th><th>Date</th><th class="driver">Track</th>${showCar ? '<th>Car</th>' : ''}<th>${(season.classes ?? []).length ? 'Class winners' : 'Winner'}</th>${showVideo ? '<th class="video">Video</th>' : ''}</tr></thead>
<tbody>
${rows}
</tbody></table></div>`,
  });
}

/** A season's entry list: name, class and iRating (from their latest league race). */
export function renderEntries({ league, season, drivers, classFile = '', root = '../' }) {
  const classes = season.classes ?? [];
  const rank = (c) => (classes.indexOf(c) + 1 || classes.length + 1);
  const sorted = [...drivers].sort((a, b) => rank(a.class) - rank(b.class) || String(a.name).localeCompare(String(b.name), 'en', { sensitivity: 'base' }));
  const numbered = drivers.some((d) => d.number);
  const counts = classes.map((c) => [c, drivers.filter((d) => d.class === c).length]).filter(([, n]) => n);
  const rows = sorted
    .map((d, i) => `<tr data-cls="${esc(slug(d.class))}">
  <td class="pos">${i + 1}</td>
  <td class="driver">${esc(d.name)}</td>
  ${numbered ? `<td class="num">${esc(d.number) || '<span class="muted">–</span>'}</td>` : ''}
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
    body: `<div class="season-head"><div class="season-head-text">
<h1 class="season-title"><a href="index.html">${esc(season.name)}</a></h1>
<h2 class="page-title">Entries</h2>
${season.broadcast ? `<p class="watch">${videoLink(season.broadcast, `Watch the broadcasts${onYouTube(season.broadcast)}`, { big: true })}</p>` : ''}
</div>${sponsorStrip(season, root)}</div>
<p class="note">${drivers.length} driver${drivers.length === 1 ? '' : 's'} entered${counts.length ? `: ${counts.map(([c, n]) => `${esc(c)} ${n}`).join(' · ')}` : ''}. iRating is from each driver's most recent race with us, so it's blank until they've raced in the league.${classFile ? ' <a href="#ioverlay">Show these classes in iOverlay ↓</a>' : ''}</p>
${filters}
<div class="scroll"><table class="entries">
<thead><tr><th class="pos">#</th><th class="driver">Driver</th>${numbered ? '<th class="num">Car no.</th>' : ''}${classes.length ? '<th>Class</th>' : ''}<th class="num">iRating</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
${classFile ? `<section class="class-file" id="ioverlay">
<h2>Show these classes in iOverlay</h2>
<p>If you use iOverlay, this file makes its standings and relative show our league classes while you race.</p>
<p><a class="download" href="${esc(classFile)}" download>Download ${esc(classFile)}</a></p>
<ol>
<li>Press <kbd>Windows</kbd> + <kbd>R</kbd>, type <code>%appdata%</code> and click <strong>OK</strong>.</li>
<li>Open the <strong>iOverlay</strong> folder.</li>
<li>Create a new folder in it called <code>playerclass</code>, if there isn't one already.</li>
<li>Put the downloaded file in the <code>playerclass</code> folder. Keep its name as <code>${esc(classFile)}</code>.</li>
<li>Restart iOverlay.</li>
</ol>
<p class="note"><strong>Before each race:</strong> the file changes when drivers join or change class, so download it again, replace the old one and restart iOverlay. If Windows saves it as “${esc(classFile.replace('.csv', ' (1).csv'))}”, rename it to <code>${esc(classFile)}</code>.</p>
</section>` : ''}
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

// A season's status on the Seasons page.
export function seasonStatus(s, today, running = []) {
  const dates = s.schedule.map((r) => r.date).filter(Boolean).sort();
  if (s.complete) return 'finished';
  if (running.some((r) => r.id === s.id)) return 'running';
  if (dates.length && dates[0] > today) return 'upcoming';
  return 'finished';
}

function seasonCard(s, today) {
  const next = s.complete ? null : s.schedule.filter((r) => r.date && r.date >= today).sort((a, b) => a.date.localeCompare(b.date))[0];
  const link = (href, label) => `<a href="${s.id}/${href}">${label}</a>`;
  return `<section class="card season-card">
  <h2><a href="${s.id}/index.html">${esc(s.name)}</a>${s.complete ? ' <span class="tag">Finished</span>' : ''}</h2>
  ${s.car ? `<p class="muted">${esc(s.car)}</p>` : ''}
  ${s.complete ? '' : `<p>${next ? `<span class="label">Next race</span><br><strong>${fmtDate(next.date)}</strong> · ${esc(next.track || 'TBC')}${next.car ? ` · ${esc(next.car)}` : ''} <span class="muted">(round ${next.number} of ${s.totalRounds})</span>` : '<span class="label">Next race</span><br>Date TBC'}</p>`}
  <p>${s.leaders?.length ? `<span class="label">${s.complete ? 'Champions' : 'Leaders'}</span><br>${s.leaders.map(esc).join('<br>')}` : `<span class="muted">${s.roundsHeld ? '' : 'No results yet.'}</span>`}</p>
  <p class="season-links">${link('index.html', 'Standings')}${link('schedule.html', 'Results')}${s.hasEntries ? link('entries.html', 'Entries') : ''}${s.broadcast ? videoLink(s.broadcast, `Watch${onYouTube(s.broadcast)}`, { cls: 'card-video' }) : ''}</p>
</section>`;
}

const seasonsNav = (live, root, league, active) =>
  live.length === 1
    ? seasonNav(live[0], root, active, league, { onSeason: false })
    : [`<a href="${root}seasons.html" aria-current="page">Seasons</a>`, ...(league?.links ?? []).map((l, i) => external(l.url, l.label, i === 0 ? 'first' : ''))].join('');
/** A season's sponsor logos, shown to the right of the headings on its pages. */
function sponsorStrip(season, root) {
  if (!season.sponsors?.length) return '';
  const tile = (sp) => {
    const img = `<img src="${root}${esc(sp.logo)}" alt="${esc(sp.name)}" loading="lazy">`;
    return sp.url ? `<a class="sponsor" href="${esc(sp.url)}" target="_blank" rel="noopener" title="${esc(sp.name)}">${img}</a>` : `<span class="sponsor" title="${esc(sp.name)}">${img}</span>`;
  };
  return `<aside class="sponsors" aria-label="Sponsors"><span class="label">Sponsors</span><div class="sponsor-logos">${season.sponsors.map(tile).join('')}</div></aside>`;
}

const firstDate = (s) => s.schedule.map((r) => r.date).filter(Boolean).sort()[0];
const seasonItem = (s, upcoming) => `<li><a href="${s.id}/index.html">${esc(s.name)}</a>
<span class="muted">${upcoming ? `Starts ${fmtDate(firstDate(s))} · ${s.totalRounds} rounds` : `${s.roundsHeld} of ${s.totalRounds} rounds`}${s.leaders?.length ? ` · ${s.complete ? 'Champions' : 'Leaders'}: ${s.leaders.map(esc).join(', ')}` : ''}</span></li>`;

/**
 * The Seasons page: cards for the seasons running now, then any coming up, then a link
 * to past seasons. It's also where the homepage goes while more than one season is running.
 * @param live seasons running now (not finished)
 */
export function renderSeasons({ league, seasons, live = [], today, root = '' }) {
  const isLive = (s) => live.some((r) => r.id === s.id);
  const current = seasons.filter(isLive);
  const upcoming = seasons.filter((s) => !isLive(s) && seasonStatus(s, today, live) === 'upcoming');
  const past = seasons.filter((s) => !isLive(s) && seasonStatus(s, today, live) === 'finished');
  const block = (title, html) => (html ? `<h2 class="page-title">${title}</h2>\n${html}` : '');
  return layout({
    league,
    root,
    title: 'Seasons',
    nav: seasonsNav(current, root, league, 'seasons'),
    body: `<h1 class="season-title">Seasons</h1>
${block('Current seasons', current.length ? `<div class="season-cards">\n${current.map((s) => seasonCard(s, today)).join('\n')}\n</div>` : '')}
${block('Coming up', upcoming.length ? `<ul class="seasons">${upcoming.map((s) => seasonItem(s, true)).join('\n')}</ul>` : '')}
${!current.length && !upcoming.length ? '<p class="empty">No seasons running at the moment.</p>' : ''}
${past.length ? `<p class="past-link"><a href="${root}past-seasons.html">Past seasons <span aria-hidden="true">→</span></a> <span class="muted">${past.length} season${past.length === 1 ? '' : 's'}</span></p>` : ''}`,
  });
}

/** Every finished season, newest first, with its champions. */
export function renderPastSeasons({ league, seasons, live = [], today, root = '' }) {
  const past = [...seasons].reverse().filter((s) => !live.some((r) => r.id === s.id) && seasonStatus(s, today, live) === 'finished');
  return layout({
    league,
    root,
    title: 'Past seasons',
    nav: seasonsNav(seasons.filter((s) => live.some((r) => r.id === s.id)), root, league, 'seasons'),
    body: `<h1 class="season-title">Seasons</h1>
<h2 class="page-title">Past seasons</h2>
<p class="crumb"><a href="${root}seasons.html">← Current seasons</a></p>
${past.length ? `<ul class="seasons">${past.map((s) => seasonItem(s, false)).join('\n')}</ul>` : '<p class="empty">No finished seasons yet.</p>'}`,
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
    body: `<h1>Admin checks</h1>\n${body}`,
  }).replace('<head>', '<head>\n<meta name="robots" content="noindex">');
}

// Unlisted page for admins: every league member with their latest iRating and the
// class it suggests, to help with class decisions in Pages CMS.
