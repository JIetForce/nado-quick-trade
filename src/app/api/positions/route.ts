import { NextResponse } from "next/server";
import { isPerpBalance } from "@nadohq/client";
import { createNadoServerContext } from "@/lib/nado/client";
import { getMarketQuotes, getTradeMarkets } from "@/lib/nado/markets";
import {
  buildAccountSnapshot,
  listActivePositionsFromSummary,
} from "@/lib/nado/positions";
import { jsonError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = createNadoServerContext();
    const summary = await context.client.subaccount.getSubaccountSummary({
      subaccountOwner: context.account.address,
      subaccountName: context.env.subaccountName,
    });
    const activeProductIds = summary.balances
      .filter((balance) => isPerpBalance(balance) && !balance.amount.isZero())
      .map((balance) => balance.productId);
    const [markets, quotes] = await Promise.all([
      activeProductIds.length > 0 ? getTradeMarkets(context) : Promise.resolve([]),
      activeProductIds.length > 0
        ? getMarketQuotes(activeProductIds, context)
        : Promise.resolve([]),
    ]);
    const quoteByProductId = new Map(
      quotes.map((quote) => [quote.productId, quote] as const),
    );
    const marketByProductId = new Map(
      markets.map((market) => [
        market.productId,
        {
          ...market,
          bidPrice: quoteByProductId.get(market.productId)?.bidPrice ?? market.bidPrice,
          askPrice: quoteByProductId.get(market.productId)?.askPrice ?? market.askPrice,
          midPrice: quoteByProductId.get(market.productId)?.midPrice ?? market.midPrice,
        },
      ]),
    );
    const positions = await listActivePositionsFromSummary(
      summary,
      context,
      marketByProductId,
    );
    const account = buildAccountSnapshot(summary);

    return NextResponse.json({
      system: context.system,
      account,
      positions,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
