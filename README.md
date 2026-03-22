# Quick Trade Card

Quick Trade Card is a compact Next.js App Router trading surface for Nado.

## What It Does

- loads perp markets
- opens long or short positions
- supports margin or notional sizing
- arms TP/SL after a filled position is visible
- shows the active position
- closes the position
- shows realized PnL and fees
- exposes an emergency close-all path

## Tech

- Next.js 16
- React 19
- Tailwind 4
- shadcn/ui
- `@nadohq/client`
- `@nadohq/shared`
- `viem`
- `bignumber.js`

## Structure

- `src/app/` routes and route handlers
- `src/components/` UI
- `src/lib/nado/` Nado integration
- `src/types/` shared domain types
- `docs/` scope, architecture, env, runbook, module docs

## Development

1. Read `docs/04-env.md`.
2. Copy `.env.example` to `.env.local`.
3. Set the required env vars.
3. Run:

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

## Validation

```bash
npm run lint
npm run build
```

## Key Docs

- Repo guide: `AGENTS.md`
- References: `docs/00-references.md`
- Architecture: `docs/03-architecture.md`
- Env source of truth: `docs/04-env.md`
- Mainnet runbook: `docs/05-mainnet-runbook.md`
