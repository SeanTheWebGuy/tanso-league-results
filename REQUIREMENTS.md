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
| R3 | Class championships | Separate Elite, PRO and AM tables: total, per-round breakdown, position change since last round |
| R4 | Points by position within class | 40-34-30-27-24-21-18-16-14-12-10-9-8-7-6-5-4-3-2-1, then 1 point down to 24th |
| R5 | Clean race bonus | 0 incidents: +3 within 30s of the leader, +2 within 60s, +1 on the same lap (no pole or fastest lap bonus) |
| R6 | Drop rounds | 2 rounds dropped (best 6 of 8 count); dropped rounds are shown struck through |
| R7 | Minimum distance to score | e.g. must complete 75% of the winner's laps |
| R8 | Penalties | Time penalties (reorders the result), points deductions (championship), disqualification |
| R9 | Season schedule | Shows upcoming rounds with track and date |
| R10 | Multiple seasons | Past seasons remain browsable |
| R11 | Multiple admins | Pages CMS, invited by email, no GitHub account needed; every change is logged with who made it |
| R12 | Mobile friendly | Results and standings readable on a phone |
| R13 | Simple admin for non-technical people | Forms for seasons, results, penalties, driver names and league settings |
| R14 | Mistakes never stop publishing | Faulty items are skipped and explained in plain English on `/checks.html` |
| R15 | Tidy driver names | Set on the entry list (e.g. "Matthew Massey" instead of "Massey3") |
| R17 | Driver classes | Elite, PRO, AM, set per driver on each season's entry list and fixed for the season |
| R19 | Entry list upload | CSV upload (e.g. Google Form export) alongside typed-in entries; typed-in entries win; personal-detail columns flagged |
| R18 | Car change rule | Detected automatically; one free change in rounds 1 to 3, any other change -20 pts |
| R20 | One-off events | e.g. Festive Fun Races: own schedule, tables and rules (no drops, no car change penalty) |
| R21 | Home page follows the calendar | Shows the season with the next race (3 days' grace after a final); rebuilt nightly |
| R22 | Overall championship | Optional extra table scoring every driver by overall position, ignoring class (League settings switch; on) |
| R23 | Per-round car | Optional car for a round, e.g. festive races in different cars; shown on the schedule and results |
| R16 | League branding | TRG logo and colours; iRacing credited in the footer |

## Out of scope (deliberately dropped from iRLeagueManager)

- Auto-fetching results from the iRacing Data API
- Team championships, multiple car classes in one race, heat races
- Incident review and protest workflow, automatic incident penalty points
- User accounts and roles (Pages CMS handles admin sign-in)
- Formula-based scoring, result filters, multiple result configs per event
- Public REST API

Any of these can be added later if the league needs them.

## Scoring rules

Confirmed with the league. All are easy to change.

1. **Penalty deductions cannot be dropped.** A points deduction always counts, even if it happened in a round that is later dropped.
2. **Bonus points belong to the round.** If a round is dropped, its clean race bonus goes with it.
3. **Drop rounds are based on the full schedule.** With 10 scheduled rounds and 2 drops, a driver's best 8 results count. Early in the season, nothing is dropped until a driver has more than 8 results.
4. **Disqualified drivers** move to the bottom of the result and score nothing, including bonuses.
5. **Drivers who don't reach the minimum distance** are listed in their finishing position but score no points or bonuses.
6. **The clean race bonus gap** is measured to the overall race winner, after time penalties. (Confirmed; can be switched to the class winner in League settings.)
7. **Ties in the championship** are broken by countback within the class: most class wins, then most second places, and so on.
8. **Time penalties** only reorder drivers on the same lap as the penalised driver.
9. **Penalty driver names** match ignoring capitals, spacing and iRacing's added digits. A name that matches more than one driver isn't applied, and is flagged on the checks page instead.
10. **Late disconnections** still score if the driver completed the minimum distance.
11. **Drivers not on the entry list** score no class points until they're added; adding them later recalculates every round. They do score in the overall championship.
13. **Overall championship** uses the same points table, clean race bonus, penalties, car change rule and drop rounds as the class tables, but on overall finishing position.
12. **Car changes**: each offending change costs 20 points, in the round it happens. Changing back to the original car counts as another change. (Confirmed.)

## Open questions

- Season 14 entry list (drivers and classes).
