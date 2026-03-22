# Mainnet Runbook

## Required Env Checklist

- `NADO_PRIVATE_KEY` present and valid
- `NADO_NETWORK=mainnet`
- `NADO_SUBACCOUNT_NAME` set to the intended shared subaccount
- `NADO_BUILDER_ID` set
- `NADO_BUILDER_FEE_RATE` set
- optional `NADO_RPC_URL` verified if overriding defaults
- `NADO_EXECUTION_MODE=live` only when ready to send mainnet orders

## Builder Checklist

- builder ID is registered and active
- builder fee rate is within allowed bounds for that builder
- open, close, TP/SL, and emergency close all use builder appendix generation

## Expected Network Values

- app network: `mainnet`
- chain env: `inkMainnet`
- execution mode: `live` only for real trades

## Local Development Precautions

- default to `dry-run` locally unless intentionally smoke-testing
- do not point local development at a funded production signer unless necessary
- verify selected subaccount before the first live request
- watch `logs/quick-trade-card.ndjson` during live tests so digests and upstream errors are visible in one place

## Testnet Smoke Path

If testnet credentials exist:
1. set `NADO_NETWORK=testnet`
2. set `NADO_EXECUTION_MODE=live`
3. use smallest practical notional
4. confirm market load, order submit, active position, close, and result
5. switch back to `mainnet` only after testnet flow passes

## First Mainnet Trade Checklist

1. confirm the app badge shows `Mainnet`
2. confirm execution mode is `Server signed`
3. confirm builder badge values
4. choose the smallest acceptable perp market size
5. use minimal leverage
6. submit one trade only
7. wait for active position visibility
8. confirm TP/SL status if configured
9. manually close
10. verify result card and archive availability

## How To Verify Builder Attribution

- inspect the order appendix generation path in `src/lib/nado/appendix.ts`
- confirm the returned order and trigger digests came from the shared execution module
- if builder fee remains zero unexpectedly on executed mainnet flow, stop and inspect builder configuration before sending more trades

## How To Confirm Opened Position State

- refresh the active position card
- confirm symbol, side, size, oracle price, and TP/SL state
- if the entry digest exists but no position is visible yet, wait for archive/engine lag before retrying

## If Submission Succeeds But Result Polling Fails

- keep the returned digest
- refresh the result endpoint again after a short delay
- inspect archive/indexer availability before assuming close failure
- confirm position state to ensure the account is flat
- inspect `logs/quick-trade-card.ndjson` for the submit digest, protection digests, and any upstream rate-limit or archive errors

## Emergency Close Procedure

1. use the emergency close action
2. wait for per-market close submissions
3. refresh positions until the account is flat
4. if a market remains open, retry manual close for that market only
5. do not send fresh entry orders until the account is confirmed flat

## Rollback Notes

- switch `NADO_EXECUTION_MODE` back to `dry-run`
- remove external access to the deployment
- rotate signer credentials if compromise is suspected
- keep digests for any in-flight trades before rotating secrets
