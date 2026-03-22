import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { getTradeResult } from "@/lib/nado/results";
import { jsonError } from "@/lib/utils/http";
import type { ResultQueryInput } from "@/types/trade";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const productId = Number.parseInt(searchParams.get("productId") ?? "", 10);
    const closeDigest = searchParams.get("closeDigest");
    const leverage = searchParams.get("leverage");
    const openDigest = searchParams.get("openDigest");

    if (!Number.isFinite(productId) || !closeDigest) {
      throw new Error("productId and closeDigest are required.");
    }

    const context = createNadoServerContext();
    const result = await getTradeResult(
      {
        productId,
        closeDigest,
        leverage,
        openDigest,
      } satisfies ResultQueryInput,
      context,
    );

    return NextResponse.json({
      system: context.system,
      result,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
