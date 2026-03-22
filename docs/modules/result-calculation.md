# Result Calculation Module

## Purpose

Read archive/indexer data and convert it into UI-friendly realized results for:

- the latest close digest
- recent trade history
- fee and ROI breakdown

## Inputs

- product id
- close digest
- optional open digest
- optional leverage for ROI estimation
- optional history limit for recent trades

## Outputs

- entry and exit price
- entry and exit notional
- allocated margin when available
- gross PnL
- trading fee
- builder fee
- total fees
- net PnL
- gross ROI estimate
- fee drag estimate
- net ROI estimate
- held duration
- recent trade history summary

## Trust Boundary

Server-side read path. Does not need the private key beyond shared context construction.

## Dependencies

- Nado market archive reads
- resilient market-symbol lookup
- number formatting helpers

## Assumptions

- close digest refers to a completed archive order eventually
- ROI is an estimate based on leverage, not a full portfolio metric

## Failure Modes

- archive lag
- digest not found
- incomplete fill metadata
- gateway failure while resolving symbols should not block archive result mapping

## Used By

- close flow
- `GET /api/trades/result`
- `GET /api/trades/history`
