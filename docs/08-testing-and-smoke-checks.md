# Testing And Smoke Checks

Focus on practical smoke coverage, not a large suite.

## Required Checks

- env validation
- SDK bootstrap check
- market fetch check
- builder appendix generation check
- open trade happy path
- active position fetch check
- manual close path
- result calculation sanity check
- emergency close path
- missing env handling
- invalid market handling

## Local Validation

- `npm run lint`
- `npm run build`

## Manual Dry-Run Flow

1. run with `NADO_EXECUTION_MODE=dry-run`
2. load markets
3. open a trade from the UI
4. confirm dry-run response and validation summary
5. close a position path should return dry-run or no-position safely

## Live Smoke Flow

Prefer testnet first if credentials exist. Mainnet live checks should use the smallest practical size.
