# Risks And Non-Goals

## Main Risks

- shared server signer means the app trusts every allowed user equally
- SDK and docs can drift; verify current package behavior before integration changes
- TP/SL depends on observing real filled size after entry
- archive/indexer lag can delay result visibility after a successful close
- liquidation price is approximate and only reliable in simple portfolio cases

## Operational Constraints

- no portfolio management UI
- no balance/deposit flow in MVP
- no user isolation
- no persistent audit database

## Explicit Non-Goals

- referrals
- claim-fees UI
- social or leaderboard surfaces
- public onboarding
- automation or bot strategies
- enterprise abstractions added only for appearances
