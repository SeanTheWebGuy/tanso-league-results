# League Results: requirements

A slimmed-down replacement for iRLeagueManager, built only for what our league uses.

## Goals

- Post race results and championship standings with as little admin effort as possible.
- Nothing to run or maintain: no server, no database, no user accounts to manage.
- Easy for a small team of admins to use without technical knowledge.

## In scope

| # | Requirement | Notes |
|---|-------------|-------|
| R1 | Import results by uploading the iRacing results JSON export | Attached to the round in the season's form in Pages CMS |
| R2 | Race results page per round | Position, start, change, driver, car, laps, laps led, fastest lap, incidents, status, points |
| R3 | Driver championship standings | Total, per-round breakdown, position change since last round |
| R4 | Configurable points table | List of points by finishing position |
| R5 | Bonus points | Pole, fastest lap, most laps led (each optional) |
| R6 | Drop rounds | Only a driver's best *N* rounds count; dropped rounds are shown struck through |
| R7 | Minimum distance to score | e.g. must complete 75% of the winner's laps |
| R8 | Penalties | Time penalties (reorders the result), points deductions (championship), disqualification |
| R9 | Season schedule | Shows upcoming rounds with track and date |
| R10 | Multiple seasons | Past seasons remain browsable |
| R11 | Multiple admins | Pages CMS, invited by email, no GitHub account needed; every change is logged with who made it |
| R12 | Mobile friendly | Results and standings readable on a phone |
| R13 | Simple admin for non-technical people | Forms for seasons, results, penalties, driver names and league settings |
| R14 | Mistakes never stop publishing | Faulty items are skipped and explained in plain English on `/checks.html` |
| R15 | Tidy driver names | Replace iRacing names (e.g. "Massey3") by customer ID |
| R16 | League branding | TRG logo and colours; iRacing credited in the footer |

## Out of scope (deliberately dropped from iRLeagueManager)

- Auto-fetching results from the iRacing Data API
- Team championships, multiclass scoring, heat races
- Incident review and protest workflow, automatic incident penalty points
- User accounts and roles (Pages CMS handles admin sign-in)
- Formula-based scoring, result filters, multiple result configs per event
- Public REST API

Any of these can be added later if the league needs them.

## Rules decided in the build (please confirm)

These are sensible defaults. All are easy to change.

1. **Penalty deductions cannot be dropped.** A points deduction always counts, even if it happened in a round that is later dropped.
2. **Bonus points belong to the round.** If a round is dropped, its bonus points go with it.
3. **Drop rounds are based on the full schedule.** With 10 scheduled rounds and 2 drops, a driver's best 8 results count. Early in the season, nothing is dropped until a driver has more than 8 results.
4. **Disqualified drivers** move to the bottom of the result and score nothing, including bonuses.
5. **Drivers who don't reach the minimum distance** are listed in their finishing position but score no points or bonuses.
6. **Fastest lap and pole bonuses** go to whoever set them, and are shared if tied.
7. **Ties in the championship** are broken by countback: most wins, then most second places, and so on.
8. **Time penalties** only reorder drivers on the same lap as the penalised driver.
9. **Penalty driver names** match ignoring capitals, spacing and iRacing's added digits. A name that matches more than one driver isn't applied, and is flagged on the checks page instead.
10. **Late disconnections** still score if the driver completed the minimum distance.

## Open questions

- Points table, bonus values and drop rounds for 2027 (placeholders are set; admins can change them in League settings).
- 2027 schedule: tracks and dates after the first round on 4 January 2027.
- Custom domain (e.g. `results.ourleague.com`) or the free GitHub address?
