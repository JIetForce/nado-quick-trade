# Quick Trade Card Notes

This repo is a compact server-signed Nado trading app.

Read `AGENTS.md` first. Treat it as the main repo guide.

Key reminders:
- keep secrets server-only
- reuse shared `src/lib/nado/*` modules instead of duplicating route logic
- consult `docs/00-references.md` before risky SDK, builder, route-handler, or shadcn changes
- update docs when architecture or operational behavior changes
- validate with `npm run lint` and `npm run build` before finishing
