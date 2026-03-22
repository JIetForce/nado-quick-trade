# Quick Trade Card Repo Guide

## Purpose

This repo is a small Next.js App Router MVP for fast Nado trade entry and close flow on a single shared subaccount.

The product is intentionally narrow:
- choose a market
- choose long or short
- enter notional or margin size
- set leverage
- optionally arm TP and SL
- open a position
- inspect the active position
- close the position
- inspect realized PnL and fees

## Quality Bar

- Keep code production-minded, compact, and easy to reason about.
- Prefer small shared modules over duplicated route-handler logic.
- Keep server and client boundaries explicit.
- Remove dead code and fix lint/type/runtime issues introduced by changes.
- Run relevant validation after edits. For this repo that usually means `npm run lint` and `npm run build`.

## Current Architecture

- `src/app/`
  - routes and route handlers only
- `src/components/`
  - UI only
- `src/lib/nado/`
  - Nado bootstrap, markets, appendix, order execution, positions, results, emergency close
- `src/lib/utils/`
  - formatting and error helpers
- `src/types/`
  - shared app/domain types
- `docs/`
  - runbooks, ADRs, module docs, scope, risks

## Next.js Rule

This repo uses a newer Next.js release than old training data may assume.

Before changing App Router, route handlers, or env handling, read the relevant docs in:
- `node_modules/next/dist/docs/01-app/`

Minimum paths that matter often:
- `node_modules/next/dist/docs/01-app/01-getting-started/02-project-structure.md`
- `node_modules/next/dist/docs/01-app/01-getting-started/15-route-handlers.md`
- `node_modules/next/dist/docs/01-app/02-guides/environment-variables.md`

## Nado Integration Rules

- Treat `/Users/ruslan/repos/nado` as a reference implementation only.
- Do not turn this app into a wrapper around old CLI scripts.
- Use current packages, not alpha script patterns:
  - `@nadohq/client`
  - `@nadohq/shared`
  - `viem`
  - `bignumber.js`
- Use the official builder appendix helper instead of manual bit-packing.
- Always include builder attribution on:
  - entry orders
  - manual close orders
  - TP/SL trigger orders
  - emergency close orders
- Do not duplicate execution logic across route handlers.
- Reuse shared modules for:
  - env parsing
  - Nado client bootstrap
  - builder appendix creation
  - order execution
  - position reads
  - result calculation
  - emergency close

## Trust Boundary

- Private keys stay server-only in env.
- No private key exposure to client components.
- No browser wallet flow unless explicitly justified and documented.
- This app assumes one trusted operator or a very small trusted group using one shared signer/subaccount.
- Access control is outside the app and must be handled at deployment/network level.

## Env Rules

- `docs/04-env.md` is the source of truth.
- Accept migration aliases only through the centralized env parser.
- Never read raw `process.env` directly from random modules when a shared parser already exists.
- Never expose server-only env vars via `NEXT_PUBLIC_*`.

## Docs Sync Rules

When architecture or execution behavior changes, update:
- `docs/03-architecture.md`
- `docs/adr/0001-quick-trade-card-app-structure.md`
- the relevant module doc under `docs/modules/`
- `docs/05-mainnet-runbook.md` if the operator flow changed
- this file if workflow expectations changed

## References Workflow

Consult `docs/00-references.md` before changing:
- Nado SDK bootstrap
- builder appendix behavior
- order or trigger semantics
- App Router route handler behavior
- shadcn install or component generation

Consult the external reference repo before re-implementing:
- builder/order logic
- market lookup shape
- result polling
- emergency close behavior

## shadcn/ui Rules

- Use official shadcn CLI only.
- Do not hand-copy primitives from memory.
- Keep the component set minimal.
- Prefer shadcn primitives for cards, alerts, inputs, select, badges, separators, and toasts.

## Recommended Sub-Agent Setup

Use only `gpt-5.3-codex` or `gpt-5.4` for this repo.

Preferred baseline:

- `Repo Search Explorer`
  - agent type: `explorer`
  - model: `gpt-5.3-codex`
  - purpose:
    - map routes, data flow, env usage, and file ownership
    - find call sites before edits
    - inspect the external Nado reference repo before reuse decisions
  - should not own code edits

- `Docs / API Explorer`
  - agent type: `explorer`
  - model: `gpt-5.4`
  - purpose:
    - verify Nado SDK and Builder Integration details against official docs
    - verify Next.js App Router and route handler behavior against official docs
    - verify shadcn CLI usage against official docs before component installation
    - verify viem usage before signing/bootstrap changes

- `Implementation Worker`
  - agent type: `worker`
  - model: `gpt-5.4`
  - purpose:
    - make production code changes in a clearly assigned write scope
    - default worker for app logic, API routes, env handling, docs, and Nado integration wiring

Useful optional agents:

- `Security / Risk Explorer`
  - agent type: `explorer`
  - model: `gpt-5.4`
  - purpose:
    - inspect trust boundaries
    - review private-key exposure risk
    - inspect server/client separation
    - review logging and deployment-sensitive choices

- `UI Worker`
  - agent type: `worker`
  - model: `gpt-5.4`
  - purpose:
    - isolated work on UI and components
    - form UX, result cards, badges, mobile layout
    - shadcn-based component work only

## Sub-Agent Rules For This Repo

- Start with `Repo Search Explorer` for non-trivial tasks before edits.
- Use `Docs / API Explorer` whenever changing:
  - Nado SDK integration
  - builder appendix logic
  - viem signing or client bootstrap
  - Next.js route handlers or server actions
  - shadcn installation or component generation
- Keep worker write scopes disjoint.
- Do not run two workers on the same file set.

Good split examples:
- one worker on `src/app/**`
- one worker on `src/components/**`
- one worker on `src/lib/nado/**`
- one worker on docs

Bad split examples:
- two workers editing the same route handler
- two workers editing the same Nado execution module
- two workers changing the same env parsing logic

## Delivery Rules

- Keep MVP scope narrow.
- No referral flow, deposit UI, bot logic, social features, or marketing pages in MVP.
- No database unless a real requirement appears.
- Prefer polling and read-through APIs over premature persistence.
- If a change introduces a new operational assumption, record it in docs before finishing.
