// The custom class file for iOverlay (an overlay app for iRacing): who races in which
// class, so the app can show positions within each class.
//
// One line per driver, no header, as in iOverlay's own league files:
//   iRacing ID;class;colour (hex, no #);rank (highest = fastest class)
// The file is named after the iRacing league number, e.g. league-11737.csv.

// Brighter versions of the site's class badges, to stand out on iOverlay's dark
// background. Any other class gets a fallback in order.
const COLOURS = { elite: 'FF3B3B', pro: '3B9DFF', am: 'C8CDD5' };
const FALLBACK = ['FF3B3B', '3B9DFF', 'C8CDD5', '2DD4BF', 'FBBF24'];
const clean = (s) => String(s).replace(/[;\r\n"]+/g, ' ').trim();

/**
 * @param entries the season's entries: [{ iracing_id, class }]
 * @param classes the season's classes, fastest first
 * @returns the file's text, or '' if there's nobody to put in it
 */
export function iOverlayCsv(entries, classes) {
  return [...entries]
    .filter((e) => e.iracing_id && classes.includes(e.class))
    .sort((a, b) => classes.indexOf(a.class) - classes.indexOf(b.class) || a.iracing_id - b.iracing_id)
    .map((e) => {
      const i = classes.indexOf(e.class);
      return `${e.iracing_id};${clean(e.class)};${COLOURS[e.class.toLowerCase()] ?? FALLBACK[i % FALLBACK.length]};${classes.length - i}\n`;
    })
    .join('');
}
