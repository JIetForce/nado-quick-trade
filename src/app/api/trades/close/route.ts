import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { closeTrade } from "@/lib/nado/orders";
import { jsonError } from "@/lib/utils/http";
import { logError, logInfo } from "@/lib/utils/logger";
import type { CloseTradeInput } from "@/types/trade";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let payload: CloseTradeInput | null = null;
  const requestId = crypto.randomUUID();

  try {
    payload = (await request.json()) as CloseTradeInput;
    const context = createNadoServerContext();
    await logInfo("api.trade.close.request", {
      requestId,
      payload,
      system: context.system,
    });
    const response = await closeTrade(payload, context);
    await logInfo("api.trade.close.response", {
      requestId,
      state: response.state,
      closeDigest: response.closeDigest,
      message: response.message,
      cancelledTriggerDigests: response.cancelledTriggerDigests,
    });

    return NextResponse.json(response);
  } catch (error) {
    await logError("api.trade.close.error", {
      requestId,
      payload,
      error,
    });
    return jsonError(error, 500);
  }
}
