# Positions And Polling Module

## Purpose

Read active perp balances, derive position snapshots, and attach TP/SL trigger state.

The UI also uses periodic polling so active position state and the selected market price stay current without hammering the full market catalog. The current policy is:

- bootstrap from `/api/markets`, `/api/positions`, and `/api/trades/history`
- poll `/api/positions` for account + active positions
- poll `/api/quotes` for the selected market and active products
- keep `/api/dashboard` only as a fallback/compatibility route

## Inputs

- subaccount owner and name

## Outputs

- active position list
- per-market position lookup

## Trust Boundary

Server-side account read path.

## Dependencies

- subaccount summary
- trigger order reads
- cached market catalog lookup for symbols/static market metadata
- lightweight latest-price reads for active products only

## Assumptions

- active perp exposure is derived from `balances`
- liquidation price is shown only when the estimate is defensible

## Failure Modes

- summary shape drift
- trigger-service lag
- stale cached market catalog
- quote polling gaps from upstream gateway or IP-based enforcement

## Used By

- positions endpoint
- quotes endpoint
- dashboard endpoint (legacy compatibility path)
- open flow fill polling
- close flow
- emergency close flow
