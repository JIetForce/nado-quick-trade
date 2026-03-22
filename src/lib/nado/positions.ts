import {
  type GetEngineSubaccountSummaryResponse,
  isPerpBalance,
  removeDecimals,
} from "@nadohq/client";
import { ProductEngineType } from "@nadohq/client";
import type { PerpBalanceWithProduct } from "@nadohq/shared";
import BigNumber from "bignumber.js";
import type { TriggerOrderInfo } from "@nadohq/client";
import { createNadoServerContext, type NadoServerContext } from "@/lib/nado/client";
import { getMarketByProductId } from "@/lib/nado/markets";
import { toPlainString } from "@/lib/utils/numbers";
import type {
  AccountSnapshot,
  MarketQuoteSnapshot,
  PositionSnapshot,
  TradeMarketOption,
  TradeSide,
  TriggerLevel,
} from "@/types/trade";

const ACTIVE_TRIGGER_STATUS_TYPES = [
  "waiting_price",
  "waiting_dependency",
  "triggering",
  "twap_executing",
] as const;

function getContext(context?: NadoServerContext): NadoServerContext {
  return context ?? createNadoServerContext();
}

function getTriggerLevel(
  positionSide: TradeSide,
  order: TriggerOrderInfo,
): TriggerLevel | null {
  if (
    order.order.triggerCriteria.type !== "price" ||
    !order.order.appendix.reduceOnly
  ) {
    return null;
  }

  const { type, triggerPrice } = order.order.triggerCriteria.criteria;
  const isTakeProfit =
    (positionSide === "long" && type.endsWith("above")) ||
    (positionSide === "short" && type.endsWith("below"));

  return {
    kind: isTakeProfit ? "take-profit" : "stop-loss",
    digest: order.order.digest,
    status: order.status.type,
    triggerPrice: toPlainString(triggerPrice, 6),
    executionPrice: toPlainString(order.order.price, 6),
    updatedAt: order.updatedAt,
  };
}

function getApproxEntryPrice(
  amount: BigNumber,
  vQuoteBalance: BigNumber,
): string | null {
  if (amount.isZero()) {
    return null;
  }

  return toPlainString(vQuoteBalance.negated().dividedBy(amount), 6);
}

function getApproxLiquidationPrice(
  totalMaintenanceHealth: BigNumber,
  maintenanceContribution: BigNumber,
  amount: BigNumber,
  vQuoteBalance: BigNumber,
  maintenanceWeight: BigNumber,
  oraclePrice: BigNumber,
  activePerpCount: number,
): string | null {
  if (activePerpCount !== 1 || amount.isZero()) {
    return null;
  }

  const currentContribution = amount
    .multipliedBy(oraclePrice)
    .multipliedBy(maintenanceWeight)
    .plus(vQuoteBalance);
  const otherHealth = totalMaintenanceHealth.minus(currentContribution);
  const coefficient = amount.multipliedBy(maintenanceWeight);
  if (coefficient.isZero()) {
    return null;
  }

  const liquidationPrice = otherHealth.plus(vQuoteBalance).negated().dividedBy(
    coefficient,
  );
  if (!liquidationPrice.isFinite() || liquidationPrice.lte(0)) {
    return null;
  }

  return toPlainString(liquidationPrice, 6);
}

export async function listActivePositions(
  context?: NadoServerContext,
): Promise<PositionSnapshot[]> {
  const ctx = getContext(context);
  const summary = await ctx.client.subaccount.getSubaccountSummary({
    subaccountOwner: ctx.account.address,
    subaccountName: ctx.env.subaccountName,
  });

  return listActivePositionsFromSummary(summary, ctx);
}

export async function listActivePositionsFromSummary(
  summary: GetEngineSubaccountSummaryResponse,
  context?: NadoServerContext,
  marketByProductId?: Map<number, TradeMarketOption>,
  quoteByProductId?: Map<number, MarketQuoteSnapshot>,
): Promise<PositionSnapshot[]> {
  const ctx = getContext(context);
  const perpBalances = summary.balances.filter(
    (balance): balance is PerpBalanceWithProduct =>
      isPerpBalance(balance) && !balance.amount.isZero(),
  );
  const triggerOrders =
    perpBalances.length === 0
      ? []
      : (
          await ctx.client.market.getTriggerOrders({
            subaccountOwner: ctx.account.address,
            subaccountName: ctx.env.subaccountName,
            productIds: perpBalances.map((balance) => balance.productId),
            reduceOnly: true,
            limit: 50,
            statusTypes: [...ACTIVE_TRIGGER_STATUS_TYPES],
          })
        ).orders;

  const totalMaintenanceHealth = removeDecimals(summary.health.maintenance.health);

  return Promise.all(
    perpBalances.map(async (balance) => {
      const market =
        marketByProductId?.get(balance.productId) ??
        (await getMarketByProductId(balance.productId, ctx).catch(() => null));
      const positionSide: TradeSide = balance.amount.gt(0) ? "long" : "short";
      const amount = removeDecimals(balance.amount);
      const vQuoteBalance = removeDecimals(balance.vQuoteBalance);
      const notional = amount.abs().multipliedBy(balance.oraclePrice);
      const unrealizedPnl = amount
        .multipliedBy(balance.oraclePrice)
        .plus(vQuoteBalance);
      const entryPrice = getApproxEntryPrice(amount, vQuoteBalance);
      const matchingTriggers = triggerOrders
        .filter((order) => order.order.productId === balance.productId)
        .map((order) => getTriggerLevel(positionSide, order))
        .filter((value): value is TriggerLevel => value !== null);
      const takeProfit =
        matchingTriggers.find((trigger) => trigger.kind === "take-profit") ??
        null;
      const stopLoss =
        matchingTriggers.find((trigger) => trigger.kind === "stop-loss") ?? null;
      const maintenanceWeight =
        positionSide === "long"
          ? balance.longWeightMaintenance
          : balance.shortWeightMaintenance;

      return {
        productId: balance.productId,
        symbol: market?.symbol ?? `Product ${balance.productId}`,
        side: positionSide,
        size: toPlainString(amount.abs(), 6),
        rawAmount: amount.toString(10),
        notional: toPlainString(notional, 6),
        entryPrice,
        oraclePrice: toPlainString(balance.oraclePrice, 6),
        midPrice:
          quoteByProductId?.get(balance.productId)?.midPrice ??
          market?.midPrice ??
          null,
        unrealizedPnl: toPlainString(unrealizedPnl, 6),
        liquidationPrice: getApproxLiquidationPrice(
          totalMaintenanceHealth,
          removeDecimals(balance.healthContributions.maintenance),
          amount,
          vQuoteBalance,
          maintenanceWeight,
          balance.oraclePrice,
          perpBalances.length,
        ),
        takeProfit,
        stopLoss,
      };
    }),
  );
}

export async function getPositionByProductId(
  productId: number,
  context?: NadoServerContext,
): Promise<PositionSnapshot | null> {
  const positions = await listActivePositions(context);
  return positions.find((position) => position.productId === productId) ?? null;
}

export async function getAccountSnapshot(
  context?: NadoServerContext,
): Promise<AccountSnapshot> {
  const ctx = getContext(context);
  const summary = await ctx.client.subaccount.getSubaccountSummary({
    subaccountOwner: ctx.account.address,
    subaccountName: ctx.env.subaccountName,
  });

  return buildAccountSnapshot(summary);
}

export function buildAccountSnapshot(
  summary: GetEngineSubaccountSummaryResponse,
): AccountSnapshot {
  const quoteBalance =
    summary.balances.find(
      (balance) =>
        balance.type === ProductEngineType.SPOT && balance.productId === 0,
    )?.amount ?? null;
  const perpBalances = summary.balances.filter(
    (balance): balance is PerpBalanceWithProduct =>
      isPerpBalance(balance) && !balance.amount.isZero(),
  );
  const unrealizedPnl = perpBalances.reduce(
    (total, balance) =>
      total.plus(
        removeDecimals(balance.amount)
          .multipliedBy(balance.oraclePrice)
          .plus(removeDecimals(balance.vQuoteBalance)),
      ),
    new BigNumber(0),
  );

  return {
    quoteBalance: quoteBalance ? toPlainString(removeDecimals(quoteBalance), 2) : null,
    accountEquity: toPlainString(removeDecimals(summary.health.unweighted.health), 2),
    initialHealth: toPlainString(removeDecimals(summary.health.initial.health), 2),
    maintenanceHealth: toPlainString(
      removeDecimals(summary.health.maintenance.health),
      2,
    ),
    unrealizedPnl: toPlainString(unrealizedPnl, 2),
    activePerpPositions: perpBalances.length,
  };
}
