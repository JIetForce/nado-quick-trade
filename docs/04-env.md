# Environment Variables

This file is the source of truth for env names and handling.

## Where Local Env Lives

For local development, put env values in the repo root:

- `.env.local`

Do not commit real secrets. The repo ignores `.env*`.

Helper templates now exist:

- `.env.example`
- `.env.testnet.example`
- `.env.mainnet.example`

## App Env Variables

- `NADO_PRIVATE_KEY`
  - required
  - server-only
  - signer private key for the shared trading account
- `NADO_NETWORK`
  - optional
  - `mainnet` or `testnet`
  - defaults to `mainnet`
- `NADO_SUBACCOUNT_NAME`
  - optional
  - defaults to `default`
- `NADO_BUILDER_ID`
  - required
  - server-only
- `NADO_BUILDER_FEE_RATE`
  - required
  - server-only
  - raw builder fee rate expected by Nado
- `NADO_EXECUTION_MODE`
  - optional
  - `live` or `dry-run`
  - defaults to `live` in production and `dry-run` outside production
- `NADO_RPC_URL`
  - optional
  - server-only override for the viem transport

## Inherited Alias Variables Accepted By The Parser

These exist only to ease migration from the old toolkit:

- `PRIVATE_KEY`
- `NETWORK`
- `BUILDER_ID`
- `BUILDER_FEE_RATE`

Do not introduce new code that prefers aliases over the app-prefixed names.

## Deprecated Or Do-Not-Use Vars

Do not add these to the new app:

- `PRIVATE_KEY_2`
- `PRIVATE_KEY_3`
- `BUILDER_PRIVATE_KEY`
- `BUILDER_OWNER_ADDRESS`
- referral-related envs
- deposit-flow envs
- multi-key cycle-runner envs

## Server-Only Secrets

- `NADO_PRIVATE_KEY`
- builder config values when not intended for UI display
- any RPC or operational credentials

## Safe Client-Exposed Vars

None are required for MVP.

If a future client-visible env is added, document it here first and keep it non-secret.
