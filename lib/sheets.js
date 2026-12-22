// Reading a season's entry list from a published Google Sheet tab.

/**
 * Turn any "Publish to web" link into its CSV download address. Google's links look like
 *   https://docs.google.com/spreadsheets/d/e/<key>/pubhtml?gid=1001&single=true
 *   https://docs.google.com/spreadsheets/d/e/<key>/pub?gid=1001&single=true&output=csv
 * Other links are used as they are. Returns null if it isn't a web address.
 */
export function sheetCsvUrl(link) {
  let url;
  try {
    url = new URL(String(link ?? '').trim());
  } catch {
    return null;
  }
  if (!/^https?:$/.test(url.protocol)) return null;
  if (url.hostname === 'docs.google.com' && url.pathname.startsWith('/spreadsheets/')) {
    url.pathname = url.pathname.replace(/\/(pubhtml|pub|edit|htmlview)(\/.*)?$/, '/pub');
    url.searchParams.set('output', 'csv');
    if (url.searchParams.has('gid')) url.searchParams.set('single', 'true');
  }
  return url.toString();
}

/** Download the sheet as CSV text. Throws with a plain-English message if it can't. */
export async function fetchSheet(link, { timeoutMs = 20000 } = {}) {
  const url = sheetCsvUrl(link);
  if (!url) throw new Error("the Google Sheet link isn't a full web address");
  let res;
  try {
    res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(timeoutMs) });
  } catch (e) {
    throw new Error(`the Google Sheet couldn't be reached (${e.name === 'TimeoutError' ? 'it took too long' : e.message})`);
  }
  if (!res.ok) throw new Error(`the Google Sheet couldn't be read (Google said ${res.status}). Check it's still published to the web`);
  const text = await res.text();
  if (/^\s*<(!doctype|html)/i.test(text)) {
    throw new Error("the Google Sheet link didn't return a spreadsheet. Use the link from File → Share → Publish to web");
  }
  return text;
}
