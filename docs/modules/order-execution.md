# Order Execution Module

## Purpose

Handle the operator-facing open and close flows.

## Inputs

- market id
- side
- amount mode and amount
- leverage
- slippage
- optional TP and SL percentages

## Outputs

- normalized open/close responses
- digests
- position snapshot when available
- result payload when archive data is ready

## Trust Boundary

Server-only. Sends signed orders.

## Dependencies

- client bootstrap
- markets module
- appendix helper
- positions module
- result module

## Assumptions

- only one active position per market is managed by this UI
- TP/SL is armed after a position becomes visible
- TP/SL percentages are converted into absolute trigger prices from the observed entry price

## Failure Modes

- market lookup failure
- validation rejection
- entry submitted but position not visible yet
- TP/SL placement partial failure
- archive lag after close

## Used By

- `POST /api/trades/open`
- `POST /api/trades/close`
