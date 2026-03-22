import BigNumber from "bignumber.js";
import { removeDecimals } from "@nadohq/shared";
import { createNadoServerContext, type NadoServerContext } from "@/lib/nado/client";
import { getTradeMarkets } from "@/lib/nado/markets";
import { toPlainString } from "@/lib/utils/numbers";
import type {
  ResultQueryInput,
  TradeHistoryItem,
  TradeHistorySummary,
  TradeResult,
  TradeSide,
} from "@/types/trade";

const RESULT_ATTEMPTS = 10;
const RESULT_RETRY_MS = 1500;
const MATCH_EVENT_LIMIT = 100;

type HistoricalOrder = Awaited<
  ReturnType<NadoServerContext["client"]["market"]["getHistoricalOrders"]>
>[number];

type MatchEvent = Awaited<
  ReturnType<NadoServerContext["client"]["context"]["indexerClient"]["getMatchEvents"]>
>[number];

interface FeeBreakdown {
  tradingFees: BigNumber;
  sequencerFee: BigNumber | null;
  builderFee: BigNumber;
  totalFees: BigNumber;
  fillCount: number | null;
}

function getContext(context?: NadoServerContext): NadoServerContext {
  return context ?? createNadoServerContext();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function resolveMarketSymbol(
  productId: number,
  context: NadoServerContext,
): Promise<string> {
  const markets = await getTradeMarkets(context).catch(() => []);
  const market = markets.find((candidate) => candidate.productId === productId);
  return market?.symbol ?? `Product ${productId}`;
}

function getOrderSide(closedAmount: BigNumber): TradeSide {
  return closedAmount.gte(0) ? "long" : "short";
}

function normalizeArchiveValue(value: BigNumber | null | undefined) {
  if (value == null) {
    return null;
  }

  return removeDecimals(value);
}

function getExitPrice(
  closedAmount: BigNumber,
  entryPrice: BigNumber | null,
  grossPnl: BigNumber,
): BigNumber | null {
  if (entryPrice == null || closedAmount.isZero()) {
    return null;
  }

  return entryPrice.plus(grossPnl.dividedBy(closedAmount));
}

function scaleFee(value: BigNumber, ratio: BigNumber): BigNumber {
  if (!ratio.isFinite()) {
    return value;
  }

  const normalizedRatio = BigNumber.maximum(0, BigNumber.minimum(ratio, 1));
  return value.multipliedBy(normalizedRatio);
}

function sumNullableBigNumbers(values: Array<BigNumber | null>): BigNumber | null {
  const present = values.filter((value): value is BigNumber => value !== null);
  if (present.length === 0) {
    return null;
  }

  return present.reduce((total, value) => total.plus(value), new BigNumber(0));
}

async function getOrderMatchEvents(
  context: NadoServerContext,
  order: HistoricalOrder,
): Promise<MatchEvent[]> {
  const events = await context.client.context.indexerClient.getMatchEvents({
    subaccounts: [
      {
        subaccountOwner: context.account.address,
        subaccountName: context.env.subaccountName,
      },
    ],
    productIds: [order.productId],
    maxTimestampInclusive: Number(order.lastFillTimestamp.toString(10)),
    limit: MATCH_EVENT_LIMIT,
  });

  return events.filter((event) => event.digest === order.digest);
}

async function buildFeeBreakdown(
  context: NadoServerContext,
  order: HistoricalOrder,
  ratio = new BigNumber(1),
): Promise<FeeBreakdown> {
  const matchEvents = await getOrderMatchEvents(context, order);
  const sequencerFee =
    matchEvents.length > 0
      ? matchEvents.reduce(
          (total, event) => total.plus(event.sequencerFee),
          new BigNumber(0),
        )
      : null;
  const scaledTotalFee = scaleFee(order.totalFee, ratio);
  const scaledBuilderFee = scaleFee(order.builderFee, ratio);
  const scaledSequencerFee =
    sequencerFee == null ? null : scaleFee(sequencerFee, ratio);
  const scaledTradingFees =
    scaledSequencerFee == null
      ? scaledTotalFee
      : BigNumber.maximum(scaledTotalFee.minus(scaledSequencerFee), 0);
  const tradingFees = removeDecimals(scaledTradingFees);
  const builderFee = removeDecimals(scaledBuilderFee);
  const totalFees = removeDecimals(scaledTotalFee.plus(scaledBuilderFee));

  return {
    tradingFees,
    sequencerFee: scaledSequencerFee
      ? removeDecimals(scaledSequencerFee).decimalPlaces(18, BigNumber.ROUND_HALF_UP)
      : null,
    builderFee,
    totalFees,
    fillCount: matchEvents.length > 0 ? matchEvents.length : null,
  };
}

function toTimestamp(value: BigNumber | null | undefined): number | null {
  if (!value) {
    return null;
  }

  return Number(value.toString(10));
}

async function buildTradeResult(options: {
  context: NadoServerContext;
  closeOrder: HistoricalOrder;
  openOrder: HistoricalOrder | null;
  closeDigest: string;
  openDigest: string | null;
  productId: number;
  symbol: string;
  leverage: string | null;
}): Promise<TradeResult> {
  const { closeOrder, openOrder } = options;
  const closedAmount = normalizeArchiveValue(closeOrder.closedAmount);
  const closedSize = closedAmount?.abs() ?? new BigNumber(0);
  const closedNetEntry = normalizeArchiveValue(closeOrder.closedNetEntry);
  const grossPnl = normalizeArchiveValue(closeOrder.realizedPnl) ?? new BigNumber(0);
  const entryPrice = closedAmount == null || closedAmount.isZero()
    ? null
    : (closedNetEntry ?? new BigNumber(0)).abs().dividedBy(closedSize);
  const exitPrice = getExitPrice(closedAmount ?? new BigNumber(0), entryPrice, grossPnl);
  const entryNotional =
    entryPrice == null ? null : entryPrice.multipliedBy(closedSize);
  const exitNotional =
    exitPrice == null ? null : exitPrice.multipliedBy(closedSize);
  const leverage =
    options.leverage != null && options.leverage.trim() !== ""
      ? new BigNumber(options.leverage)
      : null;
  const allocatedMargin =
    normalizeArchiveValue(closeOrder.closedMargin) ??
    (leverage && leverage.gt(0) && entryNotional
      ? entryNotional.dividedBy(leverage)
      : null);
  const closeFeeBreakdown = await buildFeeBreakdown(options.context, closeOrder);

  const openOrderRatio =
    openOrder && openOrder.baseFilled.abs().gt(0)
      ? BigNumber.minimum(
          closedSize.dividedBy(removeDecimals(openOrder.baseFilled.abs())),
          new BigNumber(1),
        )
      : new BigNumber(1);
  const openFeeBreakdown = openOrder
    ? await buildFeeBreakdown(options.context, openOrder, openOrderRatio)
    : null;

  const tradingFees = (openFeeBreakdown?.tradingFees ?? new BigNumber(0)).plus(
    closeFeeBreakdown.tradingFees,
  );
  const sequencerFee = sumNullableBigNumbers([
    openFeeBreakdown?.sequencerFee ?? null,
    closeFeeBreakdown.sequencerFee,
  ]);
  const builderFee = (openFeeBreakdown?.builderFee ?? new BigNumber(0)).plus(
    closeFeeBreakdown.builderFee,
  );
  const totalFees = (openFeeBreakdown?.totalFees ?? new BigNumber(0)).plus(
    closeFeeBreakdown.totalFees,
  );
  const netPnl = grossPnl.minus(totalFees);
  const grossRoiPercent =
    allocatedMargin && allocatedMargin.gt(0)
      ? grossPnl.dividedBy(allocatedMargin).multipliedBy(100)
      : null;
  const feeDragPercent =
    allocatedMargin && allocatedMargin.gt(0)
      ? totalFees.dividedBy(allocatedMargin).multipliedBy(100)
      : null;
  const roiPercent =
    allocatedMargin && allocatedMargin.gt(0)
      ? netPnl.dividedBy(allocatedMargin).multipliedBy(100)
      : null;
  const entryTimestamp = toTimestamp(openOrder?.firstFillTimestamp ?? null);
  const exitTimestamp = toTimestamp(closeOrder.lastFillTimestamp);

  return {
    closeDigest: options.closeDigest,
    openDigest: options.openDigest,
    productId: options.productId,
    symbol: options.symbol,
    side: getOrderSide(closedAmount ?? new BigNumber(0)),
    entryPrice: entryPrice ? toPlainString(entryPrice, 6) : null,
    exitPrice: exitPrice ? toPlainString(exitPrice, 6) : null,
    entryNotional: entryNotional ? toPlainString(entryNotional, 6) : null,
    exitNotional: exitNotional ? toPlainString(exitNotional, 6) : null,
    allocatedMargin: allocatedMargin ? toPlainString(allocatedMargin, 6) : null,
    grossPnl: toPlainString(grossPnl, 6),
    entryTradingFees: openFeeBreakdown
      ? toPlainString(openFeeBreakdown.tradingFees, 6)
      : null,
    entrySequencerFee: openFeeBreakdown?.sequencerFee
      ? toPlainString(openFeeBreakdown.sequencerFee, 6)
      : null,
    entryBuilderFee: openFeeBreakdown
      ? toPlainString(openFeeBreakdown.builderFee, 6)
      : null,
    entryTotalFees: openFeeBreakdown
      ? toPlainString(openFeeBreakdown.totalFees, 6)
      : null,
    exitTradingFees: toPlainString(closeFeeBreakdown.tradingFees, 6),
    exitSequencerFee: closeFeeBreakdown.sequencerFee
      ? toPlainString(closeFeeBreakdown.sequencerFee, 6)
      : null,
    exitBuilderFee: toPlainString(closeFeeBreakdown.builderFee, 6),
    exitTotalFees: toPlainString(closeFeeBreakdown.totalFees, 6),
    tradingFees: toPlainString(tradingFees, 6),
    sequencerFee: sequencerFee ? toPlainString(sequencerFee, 6) : null,
    builderFee: toPlainString(builderFee, 6),
    totalFees: toPlainString(totalFees, 6),
    netPnl: toPlainString(netPnl, 6),
    grossRoiPercent: grossRoiPercent ? toPlainString(grossRoiPercent, 4) : null,
    feeDragPercent: feeDragPercent ? toPlainString(feeDragPercent, 4) : null,
    roiPercent: roiPercent ? toPlainString(roiPercent, 4) : null,
    closedSize: toPlainString(closedSize, 6),
    fillCount:
      (openFeeBreakdown?.fillCount ?? 0) + (closeFeeBreakdown.fillCount ?? 0) || null,
    feeCoverage: openFeeBreakdown ? "round-trip" : "close-only",
    entryTimestamp,
    exitTimestamp,
    heldSeconds:
      entryTimestamp != null && exitTimestamp != null
        ? Math.max(exitTimestamp - entryTimestamp, 0)
        : null,
  };
}

function summarizeTradeHistory(trades: TradeHistoryItem[]): TradeHistorySummary {
  const gross = trades.reduce(
    (total, trade) => total.plus(trade.grossPnl),
    new BigNumber(0),
  );
  const fees = trades.reduce(
    (total, trade) => total.plus(trade.totalFees),
    new BigNumber(0),
  );
  const net = trades.reduce(
    (total, trade) => total.plus(trade.netPnl),
    new BigNumber(0),
  );
  const wins = trades.filter((trade) => new BigNumber(trade.netPnl).gt(0)).length;
  const losses = trades.filter((trade) => new BigNumber(trade.netPnl).lt(0)).length;

  return {
    tradeCount: trades.length,
    wins,
    losses,
    totalGrossPnl: toPlainString(gross, 6),
    totalFees: toPlainString(fees, 6),
    totalNetPnl: toPlainString(net, 6),
  };
}

export async function getTradeResult(
  input: ResultQueryInput,
  context?: NadoServerContext,
): Promise<TradeResult | null> {
  const ctx = getContext(context);
  const marketSymbol = await resolveMarketSymbol(input.productId, ctx);
  const requestedDigests = [input.closeDigest, input.openDigest].filter(
    (digest): digest is string => Boolean(digest),
  );

  for (let attempt = 0; attempt < RESULT_ATTEMPTS; attempt += 1) {
    const orders = await ctx.client.market.getHistoricalOrders({
      digests: requestedDigests,
      limit: requestedDigests.length,
    });
    const closeOrder = orders.find(
      (candidate) => candidate.digest === input.closeDigest,
    );

    if (closeOrder) {
      const openOrder = input.openDigest
        ? orders.find((candidate) => candidate.digest === input.openDigest) ?? null
        : null;

      return buildTradeResult({
        context: ctx,
        closeOrder,
        openOrder,
        closeDigest: input.closeDigest,
        openDigest: input.openDigest,
        productId: input.productId,
        symbol: marketSymbol,
        leverage: input.leverage,
      });
    }

    if (attempt < RESULT_ATTEMPTS - 1) {
      await sleep(RESULT_RETRY_MS);
    }
  }

  throw new Error(
    `Result for ${marketSymbol} (${input.closeDigest}) is not available from the archive yet.`,
  );
}

export async function listRecentTradeHistory(
  limit = 12,
  context?: NadoServerContext,
): Promise<{
  summary: TradeHistorySummary;
  trades: TradeHistoryItem[];
}> {
  const ctx = getContext(context);
  const requestedLimit = Math.max(1, Math.min(limit, 25));
  const orders = await ctx.client.market.getHistoricalOrders({
    subaccounts: [
      {
        subaccountOwner: ctx.account.address,
        subaccountName: ctx.env.subaccountName,
      },
    ],
    limit: requestedLimit,
  });

  const markets = await getTradeMarkets(ctx);
  const marketSymbolByProductId = new Map<number, string>(
    markets.map((market) => [market.productId, market.symbol] as const),
  );
  const trades: TradeHistoryItem[] = [];

  for (const order of orders) {
    if (order.closedAmount.isZero()) {
      continue;
    }

    const symbol =
      marketSymbolByProductId.get(order.productId) ?? `Product ${order.productId}`;

    const trade = await buildTradeResult({
        context: ctx,
        closeOrder: order,
        openOrder: null,
        closeDigest: order.digest,
        openDigest: null,
        productId: order.productId,
        symbol,
        leverage: null,
      });

    if (trade.side == null) {
      continue;
    }

    trades.push({
      ...trade,
      side: trade.side,
    });
  }

  return {
    summary: summarizeTradeHistory(trades),
    trades,
  };
}
