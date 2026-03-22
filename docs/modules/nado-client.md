# Nado Client Module

## Purpose

Create the server-side Nado execution context.

## Inputs

- parsed env values

## Outputs

- signer account
- viem clients
- Nado client
- chain/system metadata

## Trust Boundary

Server-only. Uses the private key.

## Dependencies

- `@nadohq/client`
- `viem`
- `src/lib/nado/env.ts`

## Assumptions

- env values are valid before bootstrap

## Failure Modes

- missing or invalid signer env
- invalid network mapping
- RPC transport failure

## Used By

- route handlers
- all trading and market modules
