# PaceLab v0.2 — Garmin read-only dashboard

GitHub Pages app. Selected Garmin metrics are public; original exports, precise locations, Garmin IDs, source activity names, notes and credentials are excluded. The committed seed is a real sanitized snapshot. A deployed version can be older than the source: the app displays the source sync timestamp and a >24h warning. The source date, current-day incompleteness and historical measurement dates are explicit.

## Build
Node 22.13+; npm install; npm test; npm run build.
## Automatic updates
In PaceLab Settings > Secrets and variables > Actions, add repository secret GARMIN_DATA_READ_TOKEN. Use a fine-grained GitHub personal access token limited to the private camlevy-cloud/garmin-training-data repository with Contents: Read-only; no other write permissions. Do not paste credentials into chat, code, or public files. Run Test and deploy PaceLab manually once after adding the secret. The workflow checks the source every two hours (GitHub scheduling is best-effort) and rebuilds the site using a sanitized export. It does not commit raw or updated exports to main, and it removes the private checkout before npm/build. Without the credential, scheduled refresh skips; push/manual builds use the seed. If source validation fails, deployment stops and the last successful version remains available.
## Data definitions
Running includes Garmin running, treadmill_running and trail_running. Skating_ws is labeled skating/hockey, not necessarily confirmed hockey. Distances use meters/1609.344; pace uses recorded duration. Monday-start weeks; rolling windows end on snapshot date; Eastern calendar day; no future observations. HRV uses lastNightAvg, sleep uses sleepTimeSeconds (nap separate), RHR uses heartRate.restingValue, Body Battery uses latest valid timestamped value or daily latest, VO2 max uses precise running estimate. No numeric readiness rating or threshold pace. Missing values remain null; prior readings labeled by date. Day-level wellness history and summarized run/skate records only.
## Scope
Runna baseline limited to Dec 28–Jan 10 as previously agreed; live calendar, FIT details, authenticated coaching and publishing are later sprints. Coach requests, check-ins and approval examples are browser-local demos. No workout changes are made or sent.
