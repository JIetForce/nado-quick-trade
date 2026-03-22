import {
  ProductEngineType,
  type EngineMarketPrice,
  type EngineSymbol,
  type PerpMarket,
  removeDecimals,
} from "@nadohq/client";
import BigNumber from "bignumber.js";
import type { NadoServerContext } from "@/lib/nado/client";
import { createNadoServerContext } from "@/lib/nado/client";
import { logWarn } from "@/lib/utils/logger";
import { toPlainString } from "@/lib/utils/numbers";
import type { MarketQuoteSnapshot, TradeMarketOption } from "@/types/trade";

let cachedPerpCatalog: TradeMarketOption[] | null = null;
let cachedPerpCatalogUpdatedAt: number | null = null;

const MARKET_CATALOG_TTL_MS = 1000 * 60 * 3;

function getContext(context?: NadoServerContext): NadoServerContext {
  return context ?? createNadoServerContext();
}

function getMaxLeverage(weight: string): string | null {
  const numericWeight = Number.parseFloat(weight);
  if (!Number.isFinite(numericWeight)) {
    return null;
  }

  const inverse = numericWeight < 1 ? 1 - numericWeight : numericWeight - 1;
  if (inverse <= 0) {
    return null;
  }

  return (1 / inverse).toFixed(2);
}

function getSaneBookPrice(
  price: BigNumber | undefined,
  oraclePrice: BigNumber,
): BigNumber | null {
  if (!price || !price.isFinite() || price.lte(0)) {
    return null;
  }

  if (!oraclePrice.isFinite() || oraclePrice.lte(0)) {
    return price;
  }

  const minAllowed = oraclePrice.multipliedBy(0.2);
  const maxAllowed = oraclePrice.multipliedBy(5);
  if (price.lt(minAllowed) || price.gt(maxAllowed)) {
    return null;
  }

  return price;
}

function serializeMarket(
  market: PerpMarket,
  symbol: EngineSymbol,
  price: EngineMarketPrice | undefined,
): TradeMarketOption {
  const oraclePrice = market.product.oraclePrice;
  const bid = getSaneBookPrice(price?.bid, oraclePrice);
  const ask = getSaneBookPrice(price?.ask, oraclePrice);
  const mid = bid && ask ? bid.plus(ask).dividedBy(2) : null;
  const openInterest = removeDecimals(market.product.openInterest);

  return {
    productId: market.productId,
    symbol: symbol.symbol,
    oraclePrice: toPlainString(oraclePrice, 6),
    bidPrice: bid ? toPlainString(bid, 6) : null,
    askPrice: ask ? toPlainString(ask, 6) : null,
    midPrice: mid ? toPlainString(mid, 6) : null,
    openInterest: toPlainString(openInterest, 6),
    openInterestUsd: toPlainString(
      openInterest.multipliedBy(oraclePrice),
      2,
    ),
    takerFeeRate: toPlainString(symbol.takerFeeRate, 8),
    minSize: toPlainString(removeDecimals(market.minSize), 6),
    sizeIncrement: toPlainString(removeDecimals(market.sizeIncrement), 8),
    priceIncrement: toPlainString(market.priceIncrement, 6),
    longWeightInitial: toPlainString(market.product.longWeightInitial, 6),
    shortWeightInitial: toPlainString(market.product.shortWeightInitial, 6),
    longWeightMaintenance: toPlainString(
      market.product.longWeightMaintenance,
      6,
    ),
    shortWeightMaintenance: toPlainString(
      market.product.shortWeightMaintenance,
      6,
    ),
    isolatedOnly: symbol.isolatedOnly,
    maxLongLeverage: getMaxLeverage(
      toPlainString(market.product.longWeightInitial, 6),
    ),
    maxShortLeverage: getMaxLeverage(
      toPlainString(market.product.shortWeightInitial, 6),
    ),
  };
}

function serializeQuote(
  price: EngineMarketPrice,
  fetchedAt = Date.now(),
): MarketQuoteSnapshot {
  const bid =
    price.bid && price.bid.isFinite() && price.bid.gt(0) ? price.bid : null;
  const ask =
    price.ask && price.ask.isFinite() && price.ask.gt(0) ? price.ask : null;
  const mid = bid && ask ? bid.plus(ask).dividedBy(2) : null;

  return {
    productId: price.productId,
    bidPrice: bid ? toPlainString(bid, 6) : null,
    askPrice: ask ? toPlainString(ask, 6) : null,
    midPrice: mid ? toPlainString(mid, 6) : null,
    fetchedAt,
  };
}

function applyQuoteToMarket(
  market: TradeMarketOption,
  quote: MarketQuoteSnapshot | null | undefined,
): TradeMarketOption {
  if (!quote) {
    return market;
  }

  return {
    ...market,
    bidPrice: quote.bidPrice,
    askPrice: quote.askPrice,
    midPrice: quote.midPrice,
  };
}

function getFreshCachedCatalog() {
  if (
    cachedPerpCatalog &&
    cachedPerpCatalogUpdatedAt &&
    Date.now() - cachedPerpCatalogUpdatedAt < MARKET_CATALOG_TTL_MS
  ) {
    return cachedPerpCatalog.slice();
  }

  return null;
}

async function loadPerpCatalog(
  context?: NadoServerContext,
): Promise<TradeMarketOption[]> {
  const ctx = getContext(context);
  const freshCachedCatalog = getFreshCachedCatalog();
  if (freshCachedCatalog) {
    return freshCachedCatalog;
  }

  try {
    const [markets, symbolsResponse] = await Promise.all([
      ctx.client.market.getAllMarkets(),
      ctx.client.context.engineClient.getSymbols({
        productType: ProductEngineType.PERP,
      }),
    ]);

    const symbolByProductId = new Map<number, EngineSymbol>(
      Object.values(symbolsResponse.symbols).map((symbol) => [
        symbol.productId,
        symbol,
      ]),
    );

    const perpMarkets = markets.filter(
      (market) => market.type === ProductEngineType.PERP,
    );
    const productIds = perpMarkets.map((market) => market.productId);

    let prices: EngineMarketPrice[] = [];
    if (productIds.length > 0) {
      try {
        const response = await ctx.client.market.getLatestMarketPrices({
          productIds,
        });
        prices = response.marketPrices;
      } catch {
        prices = [];
      }
    }

    const pricesByProductId = new Map<number, EngineMarketPrice>(
      prices.map((price) => [price.productId, price]),
    );

    const catalog = perpMarkets
      .map((market) => {
        const symbol = symbolByProductId.get(market.productId);
        if (!symbol) {
          return null;
        }

        return serializeMarket(
          market,
          symbol,
          pricesByProductId.get(market.productId),
        );
      })
      .filter((market): market is TradeMarketOption => market !== null)
      .sort((left, right) => {
        const oiDifference =
          Number.parseFloat(right.openInterestUsd) -
          Number.parseFloat(left.openInterestUsd);
        if (Number.isFinite(oiDifference) && oiDifference !== 0) {
          return oiDifference;
        }

        return left.symbol.localeCompare(right.symbol);
      });

    cachedPerpCatalog = catalog;
    cachedPerpCatalogUpdatedAt = Date.now();

    return catalog;
  } catch (error) {
    if (cachedPerpCatalog) {
      void logWarn("markets.catalog.stale_cache_used", {
        error,
        cachedAt: cachedPerpCatalogUpdatedAt
          ? new Date(cachedPerpCatalogUpdatedAt).toISOString()
          : null,
        count: cachedPerpCatalog.length,
      });

      return cachedPerpCatalog.slice();
    }

    throw error;
  }
}

export async function getTradeMarkets(
  context?: NadoServerContext,
): Promise<TradeMarketOption[]> {
  const markets = await loadPerpCatalog(context);
  return markets.filter((market) => !market.isolatedOnly);
}

export async function getMarketByProductId(
  productId: number,
  context?: NadoServerContext,
): Promise<TradeMarketOption> {
  const markets = await loadPerpCatalog(context);
  const market = markets.find((candidate) => candidate.productId === productId);

  if (!market) {
    throw new Error(`Unknown perp market: ${productId}`);
  }

  try {
    const [quote] = await getMarketQuotes([productId], context);
    return applyQuoteToMarket(market, quote);
  } catch {
    return market;
  }
}

export async function getMarketQuotes(
  productIds: number[],
  context?: NadoServerContext,
): Promise<MarketQuoteSnapshot[]> {
  const ids = [...new Set(productIds.filter((productId) => Number.isFinite(productId)))];
  if (ids.length === 0) {
    return [];
  }

  const ctx = getContext(context);
  const fetchedAt = Date.now();
  const response = await ctx.client.market.getLatestMarketPrices({
    productIds: ids,
  });

  return response.marketPrices.map((price) => serializeQuote(price, fetchedAt));
}
