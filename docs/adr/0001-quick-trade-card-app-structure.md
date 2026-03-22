# ADR 0001: Quick Trade Card App Structure

## Status

Accepted.

## Decision

Use a small Next.js App Router app with:
- route handlers in `src/app/api/*`
- UI in `src/components/*`
- shared Nado logic in `src/lib/nado/*`
- shared types in `src/types/*`

Execution is server-signed. The browser never signs orders and never receives the private key.

## Why

- fast path to a usable MVP
- clear trust boundary
- less duplication than script-based flows
- enough structure for maintainability without over-engineering

## Consequences

- deployment access control matters
- the app is intentionally single-operator in spirit
- no wallet-connect or multi-user state model is included
- route handlers stay thin and delegate to shared modules
