import { NextResponse } from "next/server";
import { isPerpBalance } from "@nadohq/client";
import { createNadoServerContext } from "@/lib/nado/client";
import { getMarketQuotes, getTradeMarkets } from "@/lib/nado/markets";
import {
  buildAccountSnapshot,
  listActivePositionsFromSummary,
} from "@/lib/nado/positions";
import { jsonError } from "@/lib/utils/http";
import { logError } from "@/lib/utils/logger";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = createNadoServerContext();
    const [markets, summary] = await Promise.all([
      getTradeMarkets(context),
      context.client.subaccount.getSubaccountSummary({
        subaccountOwner: context.account.address,
        subaccountName: context.env.subaccountName,
      }),
    ]);
    const activeProductIds = summary.balances
      .filter((balance) => isPerpBalance(balance) && !balance.amount.isZero())
      .map((balance) => balance.productId);
    const quotes =
      activeProductIds.length > 0
        ? await getMarketQuotes(activeProductIds, context)
        : [];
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
      ] as const),
    );
    const [account, positions] = await Promise.all([
      Promise.resolve(buildAccountSnapshot(summary)),
      listActivePositionsFromSummary(summary, context, marketByProductId),
    ]);

    return NextResponse.json({
      system: context.system,
      account,
      markets,
      positions,
    });
  } catch (error) {
    void logError("dashboard.refresh.error", {
      error,
    });
    return jsonError(error, 500);
  }
}
