# Architecture

## Shape

This app is a small server-signed BFF inside Next.js App Router.

- `src/app/`
  - page and route handlers only
- `src/components/`
  - UI only
- `src/lib/nado/`
  - trading and market logic
- `src/lib/utils/`
  - shared formatting/error helpers
- `src/types/`
  - shared domain contracts

## Execution Model

- the browser submits requests to route handlers
- route handlers call shared Nado modules
- signing happens server-side only
- the private key never enters client code

## Order Flow

Open:
1. validate market/input
2. build IOC entry order with builder appendix
3. submit order
4. poll for active position visibility
5. convert TP/SL percentages into absolute trigger prices from the observed entry
6. place reduce-only TP/SL trigger orders using observed filled size

Close:
1. load active position
2. cancel TP/SL trigger orders for that market
3. submit reduce-only IOC close
4. poll archive/indexer result

Emergency close:
1. enumerate active perp positions
2. cancel per-market TP/SL
3. submit sequential reduce-only IOC closes

## Result Model

Results are read from archive/indexer data. No database is used in MVP.

## Live Updates

- the UI bootstraps from:
  - `/api/markets` for the market catalog
  - `/api/positions` for account + active position state
  - `/api/trades/history` for recent realized trades
- live polling should prefer:
  - `/api/positions` for account and active position state
  - `/api/quotes` for selected-market and active-market bid/ask/mid updates
- `/api/dashboard` still exists as a compatibility path but is no longer the preferred live polling surface
- polling is sequential with backoff after upstream errors to reduce avoidable `429` and gateway enforcement bursts
- there is no durable local trade store; the UI always re-reads current server state

Returned values:
- entry price
- exit price
- gross PnL
- trading fees
- builder fee
- total fees
- net PnL
- ROI estimate
- recent trade history summary
