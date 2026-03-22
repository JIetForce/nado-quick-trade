import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { emergencyCloseAll } from "@/lib/nado/emergency-close";
import { jsonError } from "@/lib/utils/http";
import { logError, logInfo } from "@/lib/utils/logger";

export const dynamic = "force-dynamic";

export async function POST() {
  const requestId = crypto.randomUUID();

  try {
    const context = createNadoServerContext();
    await logInfo("api.trade.emergency_close.request", {
      requestId,
      system: context.system,
    });
    const response = await emergencyCloseAll(context);
    await logInfo("api.trade.emergency_close.response", {
      requestId,
      items: response.items,
    });

    return NextResponse.json(response);
  } catch (error) {
    await logError("api.trade.emergency_close.error", {
      requestId,
      error,
    });
    return jsonError(error, 500);
  }
}
