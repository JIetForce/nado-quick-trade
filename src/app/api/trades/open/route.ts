import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { openTrade } from "@/lib/nado/orders";
import { jsonError } from "@/lib/utils/http";
import { logError, logInfo } from "@/lib/utils/logger";
import type { OpenTradeInput } from "@/types/trade";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let payload: OpenTradeInput | null = null;
  const requestId = crypto.randomUUID();

  try {
    payload = (await request.json()) as OpenTradeInput;
    const context = createNadoServerContext();
    await logInfo("api.trade.open.request", {
      requestId,
      payload,
      system: context.system,
    });
    const response = await openTrade(payload, context);
    await logInfo("api.trade.open.response", {
      requestId,
      state: response.state,
      orderDigest: response.orderDigest,
      takeProfitDigest: response.takeProfitDigest,
      stopLossDigest: response.stopLossDigest,
      message: response.message,
    });

    return NextResponse.json(response);
  } catch (error) {
    await logError("api.trade.open.error", {
      requestId,
      payload,
      error,
    });
    return jsonError(error, 500);
  }
}
