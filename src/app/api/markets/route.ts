import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { getTradeMarkets } from "@/lib/nado/markets";
import { jsonError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const context = createNadoServerContext();
    const markets = await getTradeMarkets(context);

    return NextResponse.json({
      system: context.system,
      markets,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
