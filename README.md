# League Results

Race results and championship standings for our iRacing league, published as a fast, free website.

There's no server or database. The results files and settings live in this GitHub repository, and every time someone changes something the site rebuilds and republishes itself in about a minute.

See [REQUIREMENTS.md](REQUIREMENTS.md) for what it does and doesn't do, and the scoring rules.

---

## Admin guide

Everything below can be done in the GitHub website. You don't need to install anything.

### After a race: add the results

1. In iRacing, open the race result and download it as **JSON** (the export button on the results page).
2. In this repository, go to `seasons/<current season>/results/`.
3. Click **Add file → Upload files** and drop the JSON in.
4. Rename it to the round number, e.g. `round-05.json`. (You can do this before uploading, or by editing the file name afterwards.)
5. Click **Commit changes**.

That's it. Check the **Actions** tab: a green tick means the site's updated. A red cross means something needs fixing (see *When something goes wrong* below), and the live site stays as it was.

### Add a penalty

Open `seasons/<current season>/penalties.yml`, click the pencil icon, and add an entry at the bottom:

```yaml
- round: 5
  driver: 123456        # their iRacing customer ID, or exact iRacing name
  time: 5               # seconds added to race time
  reason: Track limits
```

You can use any combination of:

| Field | What it does |
|-------|--------------|
| `time: 5` | Adds seconds to their race time. They drop behind anyone on the same lap who's now ahead. |
| `points: 3` | Deducts championship points. Always counts, even if that round is later dropped. |
| `dsq: true` | Disqualifies them: moved to last, no points. |
| `reason:` | Shown under their name on the results page. |

To remove a penalty, delete its lines. To find a driver's iRacing ID, look for `cust_id` next to their name in the results JSON, or on their iRacing profile.

### Start a new season

1. Click **Add file → Create new file**.
2. Name it `seasons/2026-season-2/season.yml` (the folder name sets the order of seasons, so keep the year first).
3. Copy the contents of the previous season's `season.yml` and update the name, car and schedule.
4. Commit. The new season becomes the home page automatically.

Past seasons stay on the site under **Seasons**.

### Change the points system

Edit `league.yml`. The comments in the file explain each setting. To use different rules for one season only, put the setting in that season's `season.yml` instead.

### When something goes wrong

If the Actions tab shows a red cross, click into it and open the **build** step. The message says which file and what's wrong, for example:

- *"isn't valid JSON"*: the results file got damaged. Download it from iRacing again.
- *"Penalty for "X" doesn't match anyone"*: a typo in a driver name or ID in `penalties.yml`.
- *"refers to round 7, which has no results"*: the penalty's round number is wrong, or that round's results haven't been uploaded yet.
- *"has a formatting problem"*: usually indentation in a `.yml` file. Each penalty line under `- round:` needs two spaces in front.

Fix it, commit, and the site updates. Every change is in the repository history, so anything can be undone with **Revert**.

---

## One-off setup

1. Create a repository on GitHub and push this folder to it.
2. In the repository, go to **Settings → Pages** and set **Source** to **GitHub Actions**.
3. Go to **Settings → Collaborators** and add each admin with **Write** access.
4. Edit `league.yml` with the league name and points system.
5. Delete the sample season in `seasons/` and create your own.

The site will be at `https://<your-github-name>.github.io/<repository-name>/`. A custom domain can be added in **Settings → Pages**.

To change colours, edit the colour lines at the top of `style.css`. To change the logo, replace `assets/logo.png` (or point `logo:` in `league.yml` at another file).

## For developers

```bash
npm install
```

```bash
npm test
```

```bash
npm run preview
```

`preview` builds the site into `dist/` and serves it locally.

| File | Purpose |
|------|---------|
| `lib/iracing.js` | Reads the iRacing results JSON |
| `lib/scoring.js` | Points, bonuses, penalties, drop rounds, standings |
| `lib/render.js` | HTML templates |
| `build.js` | Reads the config and results, writes `dist/` |
| `style.css` | All styling |
