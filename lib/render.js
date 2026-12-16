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

function seasonNav(season, root, active) {
  const base = `${root}${season.id}/`;
  const link = (href, label, key) => `<a href="${base}${href}"${active === key ? ' aria-current="page"' : ''}>${label}</a>`;
  return [
    link('index.html', 'Standings', 'standings'),
    link('schedule.html', 'Results', 'schedule'),
    `<a href="${root}seasons.html"${active === 'seasons' ? ' aria-current="page"' : ''}>Seasons</a>`,
  ].join('');
}

function change(delta) {
  if (delta == null) return '<span class="chg new">new</span>';
  if (delta > 0) return `<span class="chg up" title="Up ${delta}">▲${delta}</span>`;
  if (delta < 0) return `<span class="chg down" title="Down ${-delta}">▼${-delta}</span>`;
  return '<span class="chg same">–</span>';
}

export function renderStandings({ league, season, standings, previous, rounds, countBest, root = '../' }) {
  const prevPos = new Map(previous?.map((d) => [d.custId, d.position]) ?? []);
  const held = rounds.length;
  const dropNote =
    countBest < Infinity
      ? `<p class="note">Best ${countBest} of ${season.totalRounds} rounds count. Dropped rounds are <s>struck through</s>.</p>`
      : '';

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
  <td class="chg-col">${held > 1 ? change(delta) : ''}</td>
  <td class="driver">${esc(d.name)}</td>
  ${cells}
  <td class="num">${d.wins || ''}</td>
  <td class="num">${d.deductions ? `<span class="pen">-${d.deductions}</span>` : ''}</td>
  <td class="pts">${d.total}</td>
</tr>`;
    })
    .join('\n');

  const latest = rounds.at(-1);
  const next = season.schedule.find((r) => !rounds.some((x) => x.number === r.number));

  const cards = `<div class="cards">
  ${latest ? `<a class="card" href="r${latest.number}.html"><span class="label">Latest result</span><strong>Round ${latest.number}: ${esc(latest.track)}</strong><span>Won by ${esc(latest.rows[0]?.name)}</span></a>` : ''}
  ${next ? `<div class="card"><span class="label">Next round</span><strong>Round ${next.number}: ${esc(next.track ?? 'TBC')}</strong><span>${fmtDate(next.date) || 'Date TBC'}</span></div>` : ''}
  ${standings[0] ? `<div class="card"><span class="label">Championship leader</span><strong>${esc(standings[0].name)}</strong><span>${standings[0].total} pts${standings[1] ? `, ${standings[0].total - standings[1].total} ahead` : ''}</span></div>` : ''}
</div>`;

  const table = standings.length
    ? `<div class="scroll"><table class="standings">
<thead><tr><th class="pos">Pos</th><th></th><th class="driver">Driver</th>${head}<th class="num">Wins</th><th class="num" title="Penalty points deducted">Pen</th><th class="pts">Pts</th></tr></thead>
<tbody>
${body}
</tbody></table></div>`
    : '<p class="empty">No results yet. Standings will appear after the first round.</p>';

  return layout({
    league,
    root,
    title: `${season.name} standings`,
    nav: seasonNav(season, root, 'standings'),
    body: `<h1>${esc(season.name)}</h1>
${season.car ? `<p class="sub">${esc(season.car)}</p>` : ''}
${cards}
<h2>Driver standings</h2>
${dropNote}
${table}`,
  });
}

export function renderRound({ league, season, round, root = '../' }) {
  const rows = round.rows
    .map((r) => {
      const gained = r.start ? r.start - r.position : null;
      const status = r.dsq ? 'DSQ' : r.status === 'Running' ? '' : r.status;
      return `<tr class="${r.dsq ? 'dsq' : ''}${!r.classified && !r.dsq ? ' nc' : ''}">
  <td class="pos">${r.dsq ? 'DSQ' : r.position}</td>
  <td class="num muted">${r.start ?? ''}</td>
  <td class="chg-col">${gained == null ? '' : change(gained)}</td>
  <td class="driver">${esc(r.name)}${r.bonuses.length ? ` ${r.bonuses.map((b) => `<span class="tag">${esc(b)}</span>`).join(' ')}` : ''}${r.notes.map((n) => `<div class="pen-note">${esc(n)}</div>`).join('')}</td>
  <td class="car">${esc(r.car)}</td>
  <td class="num">${r.laps}</td>
  <td class="num">${r.lapsLed || ''}</td>
  <td class="num${r.fastestLap ? ' fl' : ''}">${lapTime(r.bestLap)}</td>
  <td class="num">${r.incidents}x</td>
  <td class="status">${esc(status)}${!r.classified && !r.dsq ? ' <span class="muted">(NC)</span>' : ''}</td>
  <td class="pts">${r.points}${r.bonusPoints ? `<small>+${r.bonusPoints} bonus</small>` : ''}</td>
</tr>`;
    })
    .join('\n');

  return layout({
    league,
    root,
    title: `Round ${round.number} results`,
    nav: seasonNav(season, root, 'schedule'),
    body: `<p class="crumb"><a href="index.html">${esc(season.name)}</a></p>
<h1>Round ${round.number}: ${esc(round.track)}</h1>
<p class="sub">${fmtDate(round.date)}${round.subsessionId ? ` · iRacing session ${esc(round.subsessionId)}` : ''}</p>
<div class="scroll"><table class="results">
<thead><tr><th class="pos">Pos</th><th class="num" title="Starting position">Grid</th><th></th><th class="driver">Driver</th><th class="car">Car</th><th class="num">Laps</th><th class="num" title="Laps led">Led</th><th class="num">Best lap</th><th class="num" title="Incidents">Inc</th><th class="status">Status</th><th class="pts">Pts</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>
<p class="note">NC = not classified (under ${esc(round.minLapsPercent)}% race distance), no points awarded. <span class="fl">Purple</span> = fastest lap.</p>
<nav class="pager">
${round.prev ? `<a href="r${round.prev}.html">← Round ${round.prev}</a>` : '<span></span>'}
${round.next ? `<a href="r${round.next}.html">Round ${round.next} →</a>` : '<span></span>'}
</nav>`,
  });
}

export function renderSchedule({ league, season, rounds, root = '../' }) {
  const rows = season.schedule
    .map((s) => {
      const r = rounds.find((x) => x.number === s.number);
      const track = r?.track || s.track || 'TBC';
      return `<tr${r ? '' : ' class="upcoming"'}>
  <td class="pos">${s.number}</td>
  <td>${fmtDate(r?.date ?? s.date) || 'TBC'}</td>
  <td class="driver">${r ? `<a href="r${s.number}.html">${esc(track)}</a>` : esc(track)}</td>
  <td>${r ? esc(r.rows[0]?.name) : '<span class="muted">Upcoming</span>'}</td>
</tr>`;
    })
    .join('\n');

  return layout({
    league,
    root,
    title: `${season.name} results`,
    nav: seasonNav(season, root, 'schedule'),
    body: `<p class="crumb"><a href="index.html">${esc(season.name)}</a></p>
<h1>Schedule and results</h1>
<div class="scroll"><table class="schedule">
<thead><tr><th class="pos">Rnd</th><th>Date</th><th class="driver">Track</th><th>Winner</th></tr></thead>
<tbody>
${rows}
</tbody></table></div>`,
  });
}

export function renderSeasons({ league, seasons, current, root = '' }) {
  const items = [...seasons]
    .reverse()
    .map(
      (s) => `<li><a href="${s.id}/index.html">${esc(s.name)}</a>${s.id === current.id ? ' <span class="tag">Current</span>' : ''}
<span class="muted">${s.roundsHeld} of ${s.totalRounds} rounds${s.champion ? ` · ${s.complete ? 'Champion' : 'Leader'}: ${esc(s.champion)}` : ''}</span></li>`,
    )
    .join('\n');
  return layout({
    league,
    root,
    title: 'Seasons',
    nav: seasonNav(current, root, 'seasons'),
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
    nav: seasonNav(current, root, ''),
    body: `<h1>Admin checks</h1>\n${body}`,
  }).replace('<head>', '<head>\n<meta name="robots" content="noindex">');
}
