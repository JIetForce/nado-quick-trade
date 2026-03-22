# Emergency Close Module

## Purpose

Flatten all active perp exposure quickly using the shared close flow.

## Inputs

- current active positions

## Outputs

- per-market close submission status
- cancelled trigger digests

## Trust Boundary

Server-only. Uses the shared signer.

## Dependencies

- positions module
- close execution module

## Assumptions

- sequential closes are acceptable for MVP
- per-market TP/SL cancellation happens through the normal close flow

## Failure Modes

- one market close can fail while others succeed
- archive lag can delay confirmation even after submission

## Used By

- `POST /api/trades/emergency-close`
