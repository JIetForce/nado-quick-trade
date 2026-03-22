# Order Builder Module

## Purpose

Build appendix and order payloads for entry, close, and TP/SL orders.

## Inputs

- execution mode details
- reduce-only flag
- trigger type
- builder settings
- product-specific rounded price and amount

## Outputs

- packed appendix
- engine-compatible order params

## Trust Boundary

Server-only. Builder attribution is part of the signed payload.

## Dependencies

- `@nadohq/shared`
- `src/lib/nado/appendix.ts`
- `src/lib/nado/orders.ts`

## Assumptions

- builder ID and fee rate are valid
- rounded amount/price already respect market increments

## Failure Modes

- invalid builder config
- invalid reduce-only or trigger combination
- engine validation rejection

## Used By

- entry order placement
- close order placement
- TP/SL trigger placement
