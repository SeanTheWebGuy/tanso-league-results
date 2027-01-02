# Tanso Racing Group results

Race results and championship standings for the league, published at
**https://results.tansoracinggroup.co.uk/**

Admins update everything through simple forms in **Pages CMS**. Every save republishes the site automatically, usually within a minute or two. There's nothing to install, and admins don't need a GitHub account.

See [REQUIREMENTS.md](REQUIREMENTS.md) for what the site does and the scoring rules.

---

## Admin guide

### Getting in

You'll get an email invitation from Pages CMS. Open the link and sign in with **the same email address the invite was sent to**. After that, go to **https://app.pagescms.org** whenever you need to make changes.

The menu on the left has:

- **Seasons**: each season's entry list, schedule, results files and penalties
- **League settings**: league name, logo, menu links, points, clean race bonus, car change rule and iRating bands
- **League members**: every driver in the league, with their iRacing ID and class
- **Publish site now**: only needed if an update doesn't appear

### After a race: add the results

1. In iRacing, open the race result and download it as a **JSON** file.
2. In Pages CMS, open **Seasons** and choose the current season.
3. Under **Schedule and results**, open the round.
4. Under **iRacing results file**, click to upload and choose the JSON file you downloaded.
5. Click **Save**.

The results page and standings update about a minute later.

### Add a penalty

1. Open the season and scroll down to **Penalties**.
2. Add a new entry and fill in the round number and the driver's name, exactly as it appears on the results page (capital letters don't matter).
3. Fill in any combination of:
   - **Time penalty**: seconds added to their race time
   - **Points deducted**: taken off their championship total
   - **Disqualified**: moves them to last with no points
4. Add a **Reason**. It's shown under their name on the results page.
5. Click **Save**.

To remove a penalty, delete its entry and save.

### League members and classes

**League members** holds every driver once: their name as shown on the site, their **iRacing customer ID** (on their iRacing profile) and their class (**Elite**, **PRO** or **AM**). Change a driver's class here and it applies to every season they're entered in.

The admins have the final say on class. Each season's **Entries** page shows every entered driver's iRating from their most recent race with us. If a driver asked for a different class from the one you've given them (e.g. someone who asked to race AM), record that under **Class they asked for**.

**Moving a driver to a new class between seasons:** before changing their class, open **Class in earlier seasons** on their record and add each season they've already raced with the class they raced in. That keeps those seasons' results as they were.

### Set up the entry list

Each season has an **Entry list** of the drivers racing that season. Points are scored by position within each class, and each class has its own championship table. There's also an **Overall** championship that scores everyone together by overall finishing position, ignoring class; switch it off under **League settings → Overall championship** if you don't want it.

1. If a driver is new, add them under **League members** first.
2. Open the season and go to **Entry list**. Add an entry for each driver and pick them from the list; start typing their name or iRacing ID to search.
3. Leave **Class for this season only** empty unless they race in a different class just this season.
4. Click **Save**.

#### Sign-ups from the Google Form

Each season can read sign-ups from the Google Form's response sheet:

1. In the response sheet, use a tab that shows **only** name, iRacing ID, class and, if you like, car number (never email addresses: a published tab can be seen by anyone with the link). Format the car number column as plain text to keep leading zeros. Car numbers appear on the season's Entries page and always follow the sheet, so change them there.
2. **File → Share → Publish to web**, pick that tab, and copy the link.
3. Open the season and paste the link into **Google Sheet sign-ups (published link)**. Click **Save**.

Every hour (and whenever anything is saved), each new sign-up is added to **League members** with a **Season sign-up** marked **Awaiting approval**. New drivers get a new member record, with their class set to the one they asked for; returning drivers keep their record and class. Nothing an admin has set is ever changed.

**To approve a sign-up:**

1. In Pages CMS, open **Approvals** (top of the sidebar) to see who's waiting: driver, season, the class they asked for and the date they signed up. It says **Nothing to approve** when you're clear. Each driver shows their iRating (from their latest race with us, or from the form if your published tab includes an iRating column), the class it suggests (bands set in **League settings → Suggested class by iRating**), and a note when that differs from the class they asked for.
2. Open **League members**. Drivers awaiting approval are at the top, with the season in the **Awaiting approval for** column.
3. Open the driver and check their **Class**. The season's Entries page shows their iRating once they've raced with us.
4. Under **Season sign-ups**, change the status to **Approved** (or **Declined**) and click **Save**.

They're entered for that season at the next update, a minute or two later. To enter a driver who didn't use the form, add a sign-up for the season on their member record and set it to Approved.

#### Or upload the entry list as a spreadsheet

Instead of typing every driver in, you can upload a CSV file:

1. Make a spreadsheet with columns for **Name**, **iRacing ID** and **Class**. Start from the [template](https://results.tansoracinggroup.co.uk/assets/entry-list-template.csv), or use a Google Form responses sheet as long as it has those three questions. The columns can be in any order, and class spellings like "pro" or "Amateur" are fine.
2. **Delete any columns with personal details** (email, phone, Discord). Uploaded files can be seen publicly.
3. Save it as CSV: in Google Sheets, **File → Download → Comma-separated values (.csv)**; in Excel, **Save As → CSV**.
4. Open the season and, under **Entry list file (CSV)**, upload the file. Click **Save**.

You can use the file and pick drivers by hand as well. For drivers who are league members, their name and class come from **League members**, so the class in the file (what they asked for) only counts for drivers who aren't members yet. To update the list later, upload a new file and pick it instead of the old one.

Anything in the file that can't be used, such as an unknown class, is listed on the checks page.

A driver who races but isn't on the entry list scores no points and is listed on the checks page. Add them, save, and their points appear, including for earlier rounds.

### Car changes

Car changes are spotted automatically from the iRacing results. Under the current rule, each driver gets one free change in rounds 1 to 3, and any other change costs 20 points. The deduction and the reason appear on the results page. You can change the rule in **League settings**.

### Plan the season

Open the season and add a round under **Schedule and results** for each race, with its track and date. To show a **Broadcast** button in the menu, paste the season's stream or playlist address into **Broadcast link**. It only appears on that season's pages, and only when the box is filled in. The website and Discord links in the menu are under **League settings → Menu links**.

If a round uses a different car to the rest of the season (like the festive races), fill in its **Car** too. Rounds without a results file show as upcoming on the site.

### Start a new season

Open **Seasons** and click **Start a new season**. Name it with its number, e.g. "Season 15". One-off events work the same way, e.g. "Festive Fun Races 2027".

Seasons are listed by the date of their first race. The home page shows whichever season has the next race, and stays on a season for 3 days after its final race so the results are easy to find. The site rebuilds itself every night, so the home page moves on by itself. Older seasons stay available under **Seasons**.

**The same entry list for two events:** upload the CSV once, then pick the same file under **Entry list file (CSV)** in both seasons.

### Check everything worked

Visit **https://results.tansoracinggroup.co.uk/checks.html**. If anything couldn't be used, such as a damaged results file or a penalty with a misspelt name, it's listed there in plain English, with what to do. The rest of the site still publishes as normal.

Every change is recorded with who made it, so nothing is ever lost.

---

## Owner setup (one-off)

1. Go to **https://app.pagescms.org** and sign in with GitHub.
2. Install the Pages CMS GitHub App when asked, and give it access to **only** the `tanso-league-results` repository.
3. Open the project. The forms come from `.pages.yml` in this repository.
4. Go to **Collaborators**, choose **Invite collaborator**, and enter each admin's email address.

Before inviting the team, invite yourself at a second email address and try an edit, so you can see exactly what admins see.

To remove an admin, delete them from **Collaborators**.

---

## For developers

The site is plain HTML built by a small Node script, published to GitHub Pages by `.github/workflows/publish.yml`.

```bash
npm install
```

```bash
npm test
```

```bash
npm run preview
```

`preview` builds into `dist/` and serves it locally. `node build.js --strict` exits with an error if anything needs checking.

| Path | Purpose |
|------|---------|
| `league.yml` | League name, logo and scoring rules |
| `seasons/*.yml` | One file per season: entry list and classes, schedule, results files, penalties |
| `results/` | Uploaded iRacing JSON exports |
| `entry-lists/` | Uploaded entry list CSV files |
| `assets/` | Logos and images |
| `.pages.yml` | Pages CMS forms ([docs](https://pagescms.org/docs/configuration/)) |
| `lib/iracing.js` | Reads the iRacing results JSON |
| `lib/scoring.js` | Points, bonuses, penalties, drop rounds, standings |
| `lib/entries.js` | Reads entry list CSV files and merges them with typed-in entries |
| `lib/seasons.js` | Orders seasons by date and picks the one the home page shows |
| `lib/render.js` | HTML templates |
| `build.js` | Reads everything above and writes `dist/`, including `checks.html` |
| `style.css` | All styling |

A season can override `points`, `bonus`, `clean_bonus`, `car_change`, `drop_rounds`, `min_laps_percent` or `overall_table` by adding them to its `.yml` file by hand (Pages CMS keeps them when saving); see `seasons/festive-fun-races-2026.yml`. `BUILD_DATE=2027-01-01 node build.js` builds the site as it will look on that date. The classes are set by `classes` in `league.yml`; if you change them, update the class choices in `.pages.yml` to match.

### Running two seasons at once

You can run seasons side by side, e.g. GT3 and a BMW M2 series:

- **Homepage:** the homepage is the **Seasons** page: a card for each current season (next race, leaders, and links to Standings, Results and Entries), then seasons coming up, and a link to past seasons. **League settings → Homepage season** can send it straight to one season instead. A season counts as running from two weeks before its first race until three days after its last. With one season running, the homepage goes straight to it. **League settings → Homepage season** still overrides this.
- **Classes:** each season can use all the league's classes, just some of them (**Classes this season**), or none (**Single class**, which scores everyone together, e.g. a one-make series).
- **A different class in one season:** on the driver's record under League members, set **Class for this season** on that season's sign-up. Their normal **Class** is used everywhere else.
- **Approvals:** sign-ups are grouped by season, so a driver who signs up for both appears under each, and each is approved separately.

### Sponsors and video links

- **Sponsor logos:** open the season and add each sponsor under **Sponsors** (name, logo and, if you like, their website). The logos show to the right of the headings on every page of that season, each scaled to fit the same size of tile, so any size or colour works. Transparent PNGs or SVGs look best.
- **Video for a round:** open the round and paste the YouTube link into **Video link**. It shows as **Watch**, with the YouTube logo, in the last column of the Results page, and as a red **Watch this race on YouTube** button on the round's page.
- **Season broadcast link:** shows as a red **Broadcast** item in the menu, a **Watch the broadcasts on YouTube** button under the headings on the season's pages, and a link on its homepage card.
- **Past seasons:** finished seasons (every round has results) move off the Seasons page to **Past seasons**, linked at the bottom of it.

### iOverlay class file

Each season's **Entries** page has a download link for an iOverlay custom class file, named after the iRacing league number in **League settings** (e.g. `league-11737.csv`). It lists every approved driver's iRacing ID and class, and is rebuilt on every update, so new entries and class changes are included. Single-class seasons don't have one. Drivers save it in `%appdata%\iOverlay\playerclass` and restart iOverlay; the steps are on the Entries page.
