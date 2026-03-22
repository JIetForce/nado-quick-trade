# Product Scope

## MVP

Build a private utility called Quick Trade Card for Nado mainnet.

Primary user flow:
- choose a market
- choose long or short
- enter notional or margin size
- enter leverage
- set TP
- set SL
- open a position
- inspect the active position
- close the position
- inspect realized PnL and fees

## Intended Operator Model

- single operator or a few trusted friends
- one shared server-side signer
- one default subaccount
- fast execution matters more than polish

## Non-Goals

- battle mode
- social features
- referrals
- claim-fees UI
- deposit UI
- auth system
- public onboarding
- bot logic
- copy-pasted old cycle-runner scripts
