import { createNadoServerContext, type NadoServerContext } from "@/lib/nado/client";
import { closeTrade } from "@/lib/nado/orders";
import { listActivePositions } from "@/lib/nado/positions";
import { logInfo, logWarn } from "@/lib/utils/logger";
import type { EmergencyCloseResponse } from "@/types/trade";

export async function emergencyCloseAll(
  context?: NadoServerContext,
): Promise<EmergencyCloseResponse> {
  const ctx = context ?? createNadoServerContext();
  const operationId = crypto.randomUUID();
  const positions = await listActivePositions(ctx);
  await logInfo("trade.emergency_close.prepare", {
    operationId,
    positions: positions.map((position) => ({
      productId: position.productId,
      symbol: position.symbol,
      side: position.side,
      size: position.size,
    })),
    system: ctx.system,
  });

  if (positions.length === 0) {
    await logWarn("trade.emergency_close.no_positions", {
      operationId,
    });
    return {
      system: ctx.system,
      items: [],
    };
  }

  const items: EmergencyCloseResponse["items"] = [];
  for (const position of positions) {
    const closeResponse = await closeTrade(
      {
        productId: position.productId,
        slippagePercent: "1",
        leverage: null,
        openDigest: null,
      },
      ctx,
    );

    items.push({
      productId: position.productId,
      symbol: position.symbol,
      closeDigest: closeResponse.closeDigest,
      cancelledTriggerDigests: closeResponse.cancelledTriggerDigests,
      status: closeResponse.state === "dry-run" ? "dry-run" : "submitted",
      message: closeResponse.message,
    });
  }

  await logInfo("trade.emergency_close.completed", {
    operationId,
    items,
  });

  return {
    system: ctx.system,
    items,
  };
}
