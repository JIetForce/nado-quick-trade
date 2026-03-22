import {
  addDecimals,
  nowInSeconds,
  toIntegerString,
  type EIP712OrderParams,
} from "@nadohq/client";
import { getOrderNonce, getOrderVerifyingAddress, toBigInt } from "@nadohq/shared";
import BigNumber from "bignumber.js";
import { encodeAbiParameters, type AbiParameter } from "viem";
import { buildBuilderAppendix } from "@/lib/nado/appendix";
import { createNadoServerContext, type NadoServerContext } from "@/lib/nado/client";
import { getMarketByProductId } from "@/lib/nado/markets";
import { getAccountSnapshot, getPositionByProductId } from "@/lib/nado/positions";
import { getTradeResult } from "@/lib/nado/results";
import { getHttpStatusFromError, getNadoErrorMessage } from "@/lib/utils/errors";
import { logError, logInfo, logWarn, serializeError } from "@/lib/utils/logger";
import { toPlainString } from "@/lib/utils/numbers";
import type {
  CloseTradeInput,
  CloseTradeResponse,
  OpenTradeInput,
  OpenTradeResponse,
  PositionSnapshot,
  TradeSide,
  TradeValidationSummary,
} from "@/types/trade";

const OPEN_POLL_ATTEMPTS = 10;
const CLOSE_POLL_ATTEMPTS = 10;
const POSITION_RETRY_MS = 1250;
const SHORT_LIVED_EXPIRATION_SECONDS = 30;
const LONG_LIVED_EXPIRATION_SECONDS = 60 * 60 * 24 * 30;
const ACTIVE_TRIGGER_STATUS_TYPES = [
  "waiting_price",
  "waiting_dependency",
  "triggering",
  "twap_executing",
] as const;
const VALIDATE_ORDER_ABI = [
  {
    type: "tuple",
    components: [
      {
        name: "order",
        type: "tuple",
        components: [
          { name: "sender", type: "address" },
          { name: "subaccountName", type: "string" },
          { name: "priceX18", type: "int128" },
          { name: "amount", type: "int128" },
          { name: "expiration", type: "uint64" },
          { name: "nonce", type: "uint64" },
        ],
      },
      { name: "signature", type: "bytes" },
    ],
  },
] as const satisfies readonly AbiParameter[];
type PriceTriggerRequirementType =
  | "oracle_price_above"
  | "oracle_price_below"
  | "last_price_above"
  | "last_price_below"
  | "mid_price_above"
  | "mid_price_below";

function getContext(context?: NadoServerContext): NadoServerContext {
  return context ?? createNadoServerContext();
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parsePositiveDecimal(label: string, value: string): BigNumber {
  const numeric = new BigNumber(value);
  if (!numeric.isFinite() || numeric.lte(0)) {
    throw new Error(`${label} must be a positive number.`);
  }

  return numeric;
}

function parseOptionalPercent(
  label: string,
  value: string | null,
): BigNumber | null {
  if (value == null || value.trim() === "") {
    return null;
  }

  const numeric = parsePositiveDecimal(label, value);
  if (numeric.gte(100)) {
    throw new Error(`${label} must be below 100%.`);
  }

  return numeric;
}

function getMaxLeverage(side: TradeSide, market: Awaited<ReturnType<typeof getMarketByProductId>>) {
  const candidate = side === "long" ? market.maxLongLeverage : market.maxShortLeverage;
  return candidate ? new BigNumber(candidate) : null;
}

function roundToIncrement(
  value: BigNumber,
  increment: BigNumber,
  direction: "up" | "down",
): BigNumber {
  if (!increment.isFinite() || increment.lte(0)) {
    return value;
  }

  const quotient = value.dividedBy(increment);
  const rounded =
    direction === "up"
      ? quotient.integerValue(BigNumber.ROUND_CEIL)
      : quotient.integerValue(BigNumber.ROUND_FLOOR);

  return rounded.multipliedBy(increment);
}

function buildTriggerType(
  side: TradeSide,
  kind: "take-profit" | "stop-loss",
): PriceTriggerRequirementType {
  if (side === "long") {
    return kind === "take-profit" ? "oracle_price_above" : "oracle_price_below";
  }

  return kind === "take-profit" ? "oracle_price_below" : "oracle_price_above";
}

function getReferencePrice(
  side: TradeSide,
  market: Awaited<ReturnType<typeof getMarketByProductId>>,
): BigNumber {
  const oracle = new BigNumber(market.oraclePrice);
  const bid = market.bidPrice ? new BigNumber(market.bidPrice) : null;
  const ask = market.askPrice ? new BigNumber(market.askPrice) : null;

  if (side === "long") {
    return ask ?? oracle;
  }

  return bid ?? oracle;
}

function getBuilderFeeRateFraction(rawRate: number): BigNumber {
  return new BigNumber(rawRate).multipliedBy("0.00001");
}

function getMaxRequestedAmount(options: {
  inputMode: OpenTradeInput["inputMode"];
  leverage: BigNumber;
  availableMargin: BigNumber;
  slippageFraction: BigNumber;
  takerFeeRate: BigNumber;
  builderFeeRateFraction: BigNumber;
}): BigNumber | null {
  if (options.availableMargin.lte(0) || options.leverage.lte(0)) {
    return null;
  }

  const reserveFraction = options.slippageFraction
    .plus(options.takerFeeRate)
    .plus(options.builderFeeRateFraction);

  const denominator =
    options.inputMode === "margin"
      ? new BigNumber(1).plus(options.leverage.multipliedBy(reserveFraction))
      : new BigNumber(1).dividedBy(options.leverage).plus(reserveFraction);

  if (!denominator.isFinite() || denominator.lte(0)) {
    return null;
  }

  return options.availableMargin.dividedBy(denominator);
}

function getProtectionTargetPrice(options: {
  entryPrice: BigNumber;
  side: TradeSide;
  percent: BigNumber;
  kind: "take-profit" | "stop-loss";
}): BigNumber {
  const fraction = options.percent.dividedBy(100);

  if (options.kind === "take-profit") {
    return options.side === "long"
      ? options.entryPrice.multipliedBy(new BigNumber(1).plus(fraction))
      : options.entryPrice.multipliedBy(new BigNumber(1).minus(fraction));
  }

  return options.side === "long"
    ? options.entryPrice.multipliedBy(new BigNumber(1).minus(fraction))
    : options.entryPrice.multipliedBy(new BigNumber(1).plus(fraction));
}

function getSizeAndMargin(
  input: OpenTradeInput,
  market: Awaited<ReturnType<typeof getMarketByProductId>>,
  account: {
    initialHealth: string;
  },
  builder: {
    builderId: number;
    builderFeeRate: number;
  },
): {
  validation: TradeValidationSummary;
  sideSign: BigNumber;
  size: BigNumber;
  entryLimitPrice: BigNumber;
} {
  const requestedAmount = parsePositiveDecimal("Amount", input.amount);
  const leverage = parsePositiveDecimal("Leverage", input.leverage);
  const slippagePercent = parsePositiveDecimal(
    "Slippage",
    input.slippagePercent,
  );
  const takeProfitPercent = parseOptionalPercent(
    "Take profit",
    input.takeProfitPercent,
  );
  const stopLossPercent = parseOptionalPercent("Stop loss", input.stopLossPercent);
  const oraclePrice = new BigNumber(market.oraclePrice);
  const sizeIncrement = new BigNumber(market.sizeIncrement);
  const priceIncrement = new BigNumber(market.priceIncrement);
  const slippageFraction = slippagePercent.dividedBy(100);
  const availableMargin = new BigNumber(account.initialHealth);
  const takerFeeRate = new BigNumber(market.takerFeeRate);
  const builderFeeRateFraction = getBuilderFeeRateFraction(builder.builderFeeRate);
  const sideSign = input.side === "long" ? new BigNumber(1) : new BigNumber(-1);
  const maxLeverage = getMaxLeverage(input.side, market);
  if (maxLeverage && leverage.gt(maxLeverage)) {
    throw new Error(
      `${input.side} leverage ${leverage.toFixed(2)} exceeds the current market cap of ${maxLeverage.toFixed(2)}x.`,
    );
  }

  const notional =
    input.inputMode === "margin"
      ? requestedAmount.multipliedBy(leverage)
      : requestedAmount;
  const estimatedMargin = notional.dividedBy(leverage);
  const maxRequestedAmount = getMaxRequestedAmount({
    inputMode: input.inputMode,
    leverage,
    availableMargin,
    slippageFraction,
    takerFeeRate,
    builderFeeRateFraction,
  });
  if (maxRequestedAmount && requestedAmount.gt(maxRequestedAmount)) {
    const label = input.inputMode === "margin" ? "margin" : "notional";
    throw new Error(
      `Requested ${label} exceeds the current safe maximum of ${toPlainString(maxRequestedAmount, 2)} after slippage and fee buffer.`,
    );
  }

  const rawSize = notional.dividedBy(oraclePrice);
  const roundedSize = roundToIncrement(rawSize, sizeIncrement, "down");
  if (!roundedSize.isFinite() || roundedSize.lte(0)) {
    throw new Error("Computed trade size is too small after size increment rounding.");
  }

  const minOrderNotional = new BigNumber(market.minSize);
  if (notional.lt(minOrderNotional)) {
    throw new Error(
      `Computed notional ${notional.toFixed(2)} is below the market minimum ${minOrderNotional.toFixed(2)}.`,
    );
  }

  const referencePrice = getReferencePrice(input.side, market);
  const rawEntryLimitPrice =
    input.side === "long"
      ? referencePrice.multipliedBy(new BigNumber(1).plus(slippageFraction))
      : referencePrice.multipliedBy(new BigNumber(1).minus(slippageFraction));
  const entryLimitPrice = roundToIncrement(
    rawEntryLimitPrice,
    priceIncrement,
    input.side === "long" ? "up" : "down",
  );

  const warnings: string[] = [];
  if (market.isolatedOnly) {
    warnings.push("This market is isolated-only and is excluded from the normal MVP flow.");
  }
  if (slippagePercent.gt(2)) {
    warnings.push("Slippage above 2% is aggressive. Double-check the order before sending.");
  }

  return {
    sideSign,
    size: roundedSize,
    entryLimitPrice,
    validation: {
      side: input.side,
      inputMode: input.inputMode,
      requestedAmount: toPlainString(requestedAmount, 6),
      maxRequestedAmount: maxRequestedAmount
        ? toPlainString(maxRequestedAmount, 6)
        : null,
      notional: toPlainString(notional, 6),
      estimatedMargin: toPlainString(estimatedMargin, 6),
      estimatedSize: toPlainString(roundedSize, 6),
      leverage: toPlainString(leverage, 4),
      maxLeverage: maxLeverage ? toPlainString(maxLeverage, 4) : null,
      executionCapPrice: toPlainString(entryLimitPrice, 6),
      slippagePercent: toPlainString(slippagePercent, 4),
      takeProfitPercent: takeProfitPercent
        ? toPlainString(takeProfitPercent, 4)
        : null,
      stopLossPercent: stopLossPercent
        ? toPlainString(stopLossPercent, 4)
        : null,
      builderId: builder.builderId,
      builderFeeRate: builder.builderFeeRate,
      warnings,
    },
  };
}

function buildOrderParams(
  context: NadoServerContext,
  options: {
    amount: BigNumber;
    price: BigNumber;
    expirationSeconds: number;
    reduceOnly?: boolean;
  },
): EIP712OrderParams {
  return {
    subaccountOwner: context.account.address,
    subaccountName: context.env.subaccountName,
    price: toPlainString(options.price, 8),
    amount: toIntegerString(addDecimals(options.amount)),
    expiration: nowInSeconds() + options.expirationSeconds,
    nonce: getOrderNonce(),
    appendix: buildBuilderAppendix({
      orderExecutionType: "ioc",
      reduceOnly: options.reduceOnly,
    }),
  };
}

async function validateOrder(
  context: NadoServerContext,
  productId: number,
  order: EIP712OrderParams,
) {
  await logInfo("trade.open.validation_start", {
    productId,
    order: {
      subaccountOwner: order.subaccountOwner,
      subaccountName: order.subaccountName,
      price: order.price,
      amount: order.amount,
      expiration: order.expiration,
      nonce: order.nonce,
      appendix: order.appendix,
    },
  });

  const signature = await context.client.context.engineClient.sign(
    "place_order",
    getOrderVerifyingAddress(productId),
    context.chainId,
    order,
  );
  const encodedSignedOrder = encodeAbiParameters(VALIDATE_ORDER_ABI, [
    {
      order: {
        sender: order.subaccountOwner as `0x${string}`,
        subaccountName: order.subaccountName,
        priceX18: toBigInt(addDecimals(order.price)),
        amount: toBigInt(order.amount),
        expiration: toBigInt(order.expiration),
        nonce: toBigInt(order.nonce),
      },
      signature: signature as `0x${string}`,
    },
  ]);
  try {
    const result = await context.client.context.engineClient.query("validate_order", {
      product_id: productId,
      order: encodedSignedOrder,
    });

    await logInfo("trade.open.validation_success", {
      productId,
      valid: result.valid,
    });

    if (!result.valid) {
      throw new Error("Engine validation rejected the order parameters.");
    }
  } catch (error) {
    const validationError = error as {
      responseData?: {
        error_code?: number;
        request_type?: string;
      };
    };
    const validationStatus = getHttpStatusFromError(error, 0);
    const isUnsupportedValidation =
      validationError.responseData?.error_code === 4001 &&
      validationError.responseData?.request_type === "query_validate_order";
    const isRateLimitedValidation = validationStatus === 429;

    if (isUnsupportedValidation || isRateLimitedValidation) {
      await logWarn("trade.open.validation_skipped", {
        productId,
        reason: isUnsupportedValidation
          ? "engine_query_validate_order_not_implemented"
          : "engine_query_validate_order_rate_limited",
      });
      return;
    }

    throw error;
  }
}

async function waitForPosition(
  context: NadoServerContext,
  productId: number,
): Promise<PositionSnapshot | null> {
  for (let attempt = 0; attempt < OPEN_POLL_ATTEMPTS; attempt += 1) {
    const position = await getPositionByProductId(productId, context);
    if (position) {
      return position;
    }

    if (attempt < OPEN_POLL_ATTEMPTS - 1) {
      await sleep(POSITION_RETRY_MS);
    }
  }

  return null;
}

async function waitForPositionClosure(
  context: NadoServerContext,
  productId: number,
): Promise<PositionSnapshot | null> {
  for (let attempt = 0; attempt < CLOSE_POLL_ATTEMPTS; attempt += 1) {
    const position = await getPositionByProductId(productId, context);
    if (!position) {
      return null;
    }

    if (attempt < CLOSE_POLL_ATTEMPTS - 1) {
      await sleep(POSITION_RETRY_MS);
    }
  }

  return getPositionByProductId(productId, context);
}

async function cancelProtectionOrders(
  context: NadoServerContext,
  position: PositionSnapshot | null,
): Promise<string[]> {
  if (!position) {
    return [];
  }

  const digests = await getActiveProtectionDigests(context, position);

  if (digests.length === 0) {
    return [];
  }

  try {
    await context.client.market.cancelTriggerOrders({
      subaccountOwner: context.account.address,
      subaccountName: context.env.subaccountName,
      productIds: digests.map(() => position.productId),
      digests,
    });
  } catch (error) {
    if (!isMissingTriggerDigestError(error)) {
      throw error;
    }

    await logWarn("trade.close.protection_cancel_stale_digest", {
      productId: position.productId,
      symbol: position.symbol,
      digests,
      error: serializeError(error),
    });

    const refreshedDigests = await getActiveProtectionDigests(context, position);
    if (refreshedDigests.length === 0) {
      return [];
    }

    await context.client.market.cancelTriggerOrders({
      subaccountOwner: context.account.address,
      subaccountName: context.env.subaccountName,
      productIds: refreshedDigests.map(() => position.productId),
      digests: refreshedDigests,
    });

    return refreshedDigests;
  }

  return digests;
}

async function getActiveProtectionDigests(
  context: NadoServerContext,
  position: PositionSnapshot,
): Promise<string[]> {
  const snapshotDigests = [position.takeProfit, position.stopLoss]
    .filter(
      (level): level is NonNullable<typeof level> =>
        level !== null &&
        level.status !== "cancelled" &&
        level.status !== "triggered",
    )
    .map((level) => level.digest);

  const liveOrders = await context.client.market.getTriggerOrders({
    subaccountOwner: context.account.address,
    subaccountName: context.env.subaccountName,
    productIds: [position.productId],
    reduceOnly: true,
    limit: 50,
    statusTypes: [...ACTIVE_TRIGGER_STATUS_TYPES],
  });

  const liveDigests = liveOrders.orders
    .filter(
      (order) =>
        order.order.productId === position.productId &&
        order.order.triggerCriteria.type === "price" &&
        order.order.appendix.reduceOnly,
    )
    .map((order) => order.order.digest);

  return [...new Set([...liveDigests, ...snapshotDigests])];
}

function isMissingTriggerDigestError(error: unknown): boolean {
  const message = getNadoErrorMessage(error).toLowerCase();
  return message.includes("2020") || message.includes("could not be found");
}

async function placeProtectionOrder(
  context: NadoServerContext,
  options: {
    position: PositionSnapshot;
    kind: "take-profit" | "stop-loss";
    targetPrice: BigNumber;
    slippagePercent: BigNumber;
  },
): Promise<string> {
  const market = await getMarketByProductId(options.position.productId, context);
  const priceIncrement = new BigNumber(market.priceIncrement);
  const slippageFraction = options.slippagePercent.dividedBy(100);
  const positionSize = new BigNumber(options.position.size);
  const orderSideIsBuy = options.position.side === "short";
  const executionPrice = roundToIncrement(
    orderSideIsBuy
      ? options.targetPrice.multipliedBy(new BigNumber(1).plus(slippageFraction))
      : options.targetPrice.multipliedBy(new BigNumber(1).minus(slippageFraction)),
    priceIncrement,
    orderSideIsBuy ? "up" : "down",
  );
  const amount = orderSideIsBuy ? positionSize : positionSize.negated();
  const response = await context.client.market.placeTriggerOrder({
    productId: options.position.productId,
    nonce: getOrderNonce(),
    order: {
      subaccountOwner: context.account.address,
      subaccountName: context.env.subaccountName,
      price: toPlainString(executionPrice, 8),
      amount: toIntegerString(addDecimals(amount)),
      expiration: nowInSeconds() + LONG_LIVED_EXPIRATION_SECONDS,
      appendix: buildBuilderAppendix({
        orderExecutionType: "ioc",
        reduceOnly: true,
        triggerType: "price",
      }),
    },
    triggerCriteria: {
      type: "price",
      criteria: {
        type: buildTriggerType(options.position.side, options.kind),
        triggerPrice: toPlainString(options.targetPrice, 8),
      },
    },
  });

  if (response.status !== "success" || !response.data.digest) {
    throw new Error("Trigger order placement failed.");
  }

  return response.data.digest;
}

export async function openTrade(
  input: OpenTradeInput,
  context?: NadoServerContext,
): Promise<OpenTradeResponse> {
  const ctx = getContext(context);
  const operationId = crypto.randomUUID();
  const market = await getMarketByProductId(input.productId, ctx);
  const account = await getAccountSnapshot(ctx);
  await logInfo("trade.open.prepare", {
    operationId,
    input,
    market: {
      productId: market.productId,
      symbol: market.symbol,
      oraclePrice: market.oraclePrice,
    },
    account,
    system: ctx.system,
  });
  const existingPosition = await getPositionByProductId(input.productId, ctx);
  if (existingPosition) {
    await logWarn("trade.open.blocked_existing_position", {
      operationId,
      existingPosition,
    });
    throw new Error(
      `${existingPosition.symbol} already has an active ${existingPosition.side} position. Close it before opening another one.`,
    );
  }

  const {
    validation,
    sideSign,
    size,
    entryLimitPrice,
  } = getSizeAndMargin(input, market, account, {
    builderId: ctx.env.builderId,
    builderFeeRate: ctx.env.builderFeeRate,
  });
  const signedSize = size.multipliedBy(sideSign);

  if (ctx.env.executionMode === "dry-run") {
    await logInfo("trade.open.dry_run", {
      operationId,
      validation,
    });
    return {
      system: ctx.system,
      state: "dry-run",
      message: "Dry-run mode: order was validated and not sent.",
      orderDigest: null,
      takeProfitDigest: null,
      stopLossDigest: null,
      validation,
      position: null,
    };
  }

  const entryOrder = buildOrderParams(ctx, {
    amount: signedSize,
    price: entryLimitPrice,
    expirationSeconds: SHORT_LIVED_EXPIRATION_SECONDS,
  });

  await validateOrder(ctx, input.productId, entryOrder);

  const response = await ctx.client.market.placeOrder({
    productId: input.productId,
    order: entryOrder,
  });
  if (response.data.error) {
    await logError("trade.open.submit_error", {
      operationId,
      error: response.data.error,
    });
    throw new Error(response.data.error);
  }

  const orderDigest = response.data.digest;
  await logInfo("trade.open.submitted", {
    operationId,
    orderDigest,
    productId: input.productId,
    symbol: market.symbol,
  });
  const position = await waitForPosition(ctx, input.productId);
  if (!position) {
    await logWarn("trade.open.position_not_visible", {
      operationId,
      orderDigest,
      productId: input.productId,
    });
    return {
      system: ctx.system,
      state: "submitted",
      message:
        "Entry order was submitted, but the filled position was not visible yet. Refresh the active position view before sending more orders.",
      orderDigest,
      takeProfitDigest: null,
      stopLossDigest: null,
      validation,
      position: null,
    };
  }

  let takeProfitDigest: string | null = null;
  let stopLossDigest: string | null = null;
  let state: OpenTradeResponse["state"] = "filled";
  let message = `${position.symbol} ${position.side} position opened successfully.`;
  try {
    const entryReferencePrice = position.entryPrice
      ? new BigNumber(position.entryPrice)
      : new BigNumber(position.oraclePrice);

    if (input.takeProfitPercent) {
      takeProfitDigest = await placeProtectionOrder(ctx, {
        position,
        kind: "take-profit",
        targetPrice: getProtectionTargetPrice({
          entryPrice: entryReferencePrice,
          side: position.side,
          percent: parsePositiveDecimal("Take profit", input.takeProfitPercent),
          kind: "take-profit",
        }),
        slippagePercent: parsePositiveDecimal("Slippage", input.slippagePercent),
      });
      await logInfo("trade.open.take_profit_submitted", {
        operationId,
        orderDigest,
        takeProfitDigest,
      });
    }

    if (input.stopLossPercent) {
      stopLossDigest = await placeProtectionOrder(ctx, {
        position,
        kind: "stop-loss",
        targetPrice: getProtectionTargetPrice({
          entryPrice: entryReferencePrice,
          side: position.side,
          percent: parsePositiveDecimal("Stop loss", input.stopLossPercent),
          kind: "stop-loss",
        }),
        slippagePercent: parsePositiveDecimal("Slippage", input.slippagePercent),
      });
      await logInfo("trade.open.stop_loss_submitted", {
        operationId,
        orderDigest,
        stopLossDigest,
      });
    }
  } catch (error) {
    state = "partial-protection";
    message = `${position.symbol} opened, but TP/SL protection did not fully arm: ${getNadoErrorMessage(error)}`;
    await logWarn("trade.open.protection_error", {
      operationId,
      orderDigest,
      error: serializeError(error),
    });
  }

  const refreshedPosition = await getPositionByProductId(input.productId, ctx);
  await logInfo("trade.open.completed", {
    operationId,
    orderDigest,
    takeProfitDigest,
    stopLossDigest,
    state,
    position: refreshedPosition ?? position,
  });
  return {
    system: ctx.system,
    state,
    message,
    orderDigest,
    takeProfitDigest,
    stopLossDigest,
    validation,
    position: refreshedPosition ?? position,
  };
}

export async function closeTrade(
  input: CloseTradeInput,
  context?: NadoServerContext,
): Promise<CloseTradeResponse> {
  const ctx = getContext(context);
  const operationId = crypto.randomUUID();
  await logInfo("trade.close.prepare", {
    operationId,
    input,
    system: ctx.system,
  });
  const position = await getPositionByProductId(input.productId, ctx);
  if (!position) {
    await logWarn("trade.close.no_position", {
      operationId,
      productId: input.productId,
    });
    return {
      system: ctx.system,
      state: "no-position",
      message: "No active position exists for this market.",
      closeDigest: null,
      cancelledTriggerDigests: [],
      position: null,
      result: null,
    };
  }

  const market = await getMarketByProductId(input.productId, ctx);
  const slippagePercent = parsePositiveDecimal(
    "Slippage",
    input.slippagePercent,
  );
  const referencePrice = new BigNumber(market.oraclePrice);
  const priceIncrement = new BigNumber(market.priceIncrement);
  const slippageFraction = slippagePercent.dividedBy(100);
  const closePrice = roundToIncrement(
    position.side === "long"
      ? referencePrice.multipliedBy(new BigNumber(1).minus(slippageFraction))
      : referencePrice.multipliedBy(new BigNumber(1).plus(slippageFraction)),
    priceIncrement,
    position.side === "long" ? "down" : "up",
  );
  const closeAmount = new BigNumber(position.rawAmount).negated();
  const cancelledTriggerDigests = await cancelProtectionOrders(ctx, position);

  if (ctx.env.executionMode === "dry-run") {
    await logInfo("trade.close.dry_run", {
      operationId,
      position,
      cancelledTriggerDigests,
    });
    return {
      system: ctx.system,
      state: "dry-run",
      message: "Dry-run mode: close flow was prepared and not sent.",
      closeDigest: null,
      cancelledTriggerDigests,
      position,
      result: null,
    };
  }

  const closeOrder = buildOrderParams(ctx, {
    amount: closeAmount,
    price: closePrice,
    expirationSeconds: SHORT_LIVED_EXPIRATION_SECONDS,
    reduceOnly: true,
  });

  await validateOrder(ctx, input.productId, closeOrder);

  const response = await ctx.client.market.placeOrder({
    productId: input.productId,
    order: closeOrder,
  });

  if (response.data.error) {
    await logError("trade.close.submit_error", {
      operationId,
      error: response.data.error,
    });
    throw new Error(response.data.error);
  }

  const closeDigest = response.data.digest;
  await logInfo("trade.close.submitted", {
    operationId,
    closeDigest,
    cancelledTriggerDigests,
    productId: input.productId,
    symbol: position.symbol,
  });
  const nextPosition = await waitForPositionClosure(ctx, input.productId);
  let result = null;
  let state: CloseTradeResponse["state"] = nextPosition ? "submitted" : "closed";
  let message = nextPosition
    ? `${position.symbol} close order submitted.`
    : `${position.symbol} position is no longer active. Realized PnL is still syncing.`;
  try {
    result = await getTradeResult(
      {
        productId: input.productId,
        closeDigest,
        leverage: input.leverage,
        openDigest: input.openDigest,
      },
      ctx,
    );
    state = "closed";
    message = `${position.symbol} position closed successfully.`;
    await logInfo("trade.close.result_ready", {
      operationId,
      closeDigest,
      result,
    });
  } catch (error) {
    state = nextPosition ? "submitted" : "closed";
    message = nextPosition
      ? `${position.symbol} close order submitted, but the position is still visible. Refresh to confirm final state.`
      : `${position.symbol} position is no longer active. Realized PnL is still syncing from archive.`;
    await logWarn("trade.close.result_pending", {
      operationId,
      closeDigest,
      error: serializeError(error),
      positionStillVisible: Boolean(nextPosition),
    });
  }

  await logInfo("trade.close.completed", {
    operationId,
    closeDigest,
    state,
    position: nextPosition,
  });
  return {
    system: ctx.system,
    state,
    message,
    closeDigest,
    cancelledTriggerDigests,
    position: nextPosition,
    result,
  };
}
