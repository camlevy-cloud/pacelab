# PaceLab — Sprint 1

A mobile-first React + TypeScript running dashboard. All records are fictional fixtures or training-plan overview examples. No API tokens, live athlete data, GitHub write calls, Garmin calls or external AI calls are included. The app has five tabs: Home, Training, Fitness, Coach and Races. Coach contains separate Recommended and Request workout flows. Approvals and check-ins are browser-local demonstrations only. No actual workout can be generated or published.

## Development

Use Node 22 (22.13 or later) and npm:

```sh
npm install
npm test
npm run dev
npm run build
```

## Deploy to GitHub Pages

Copy repository contents including `.github/workflows/pages.yml` to the new `camlevy-cloud/pacelab` repository. In Settings > Pages, choose GitHub Actions as the source. Push to main or run the workflow manually. The expected address is `https://camlevy-cloud.github.io/pacelab/` after successful deployment. In iPhone Safari, use Share > Add to Home Screen. Installation and standalone behavior require device testing. Service worker registers but deliberately does not cache personal records; this preview is online-only.

## Architecture and next steps

- Source of truth: existing private `garmin-training-data` repository. Publish a deliberately selected, sanitized subset only after approving exact fields; no raw exports or account IDs, private routes, notes, or credentials in the public app.
- Use GitHub Actions for data transformation and GitHub Pages deployment. Keep cross-repository credentials in Actions secrets, never in JS or the built site.
- Current fixture model separates source values and calculated weekly progress; no hardcoded threshold pace or readiness score. Add live adapters only after confirming coverage and date/time behavior.
- AI integration depends on the isolated hourly polling proof of concept. Authenticated request/approval writes must target a separately scoped mailbox; no permanent token embedded or persisted in public frontend. Until verified, keep writes simulated. Approval must bind exact proposal version; publisher must independently reject invalid, duplicate, stale or unauthenticated requests. Do not change existing publishing code during Sprint 1.
- Full activity routes, splits, intensity distribution, live calendar, and coaching tasks are later integration work. No fake routes or unverified baseline metrics are rendered.

## Verification

Run the five Node tests to verify core calculation and local state rules. Full dependency install, TypeScript compilation, browser testing, Pages deployment, lockfile generation and iPhone installation still require verification in an npm-enabled environment. Once npm install is available, commit the generated lockfile and switch CI to npm ci for reproducibility.
