# Repo Audit

## Current App

The app started as a stock `create-next-app` scaffold.

What changed for MVP:
- moved the app to `src/app/`
- initialized shadcn/ui
- added Nado-specific server modules under `src/lib/nado/`
- added a compact single-page trading UI
- added route handlers for markets, positions, open, close, emergency close, and result reads

## External Reference Repo

Reference source: `/Users/ruslan/repos/nado`

Reuse conceptually:
- wallet/public/Nado client bootstrap
- IOC execution shape
- builder attribution requirement
- archive polling for fills and results
- emergency close sequencing

Adapt into clean modules:
- builder appendix creation
- market lookup
- order execution
- active position reads
- result calculation

Reference only:
- CLI UX
- local log files
- deprecated referral/deposit flows
- cycle-runner strategy logic
- hardcoded market heuristics

Unsafe to import as-is:
- duplicated bootstrap across scripts
- alpha package assumptions
- old `positions` summary shape
- file-based logging and script-specific retries
