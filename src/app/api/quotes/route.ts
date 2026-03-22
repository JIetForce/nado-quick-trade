import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { getMarketQuotes } from "@/lib/nado/markets";
import { jsonError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

function parseProductIds(rawValue: string | null): number[] {
  if (!rawValue) {
    return [];
  }

  return rawValue
    .split(",")
    .map((value) => Number.parseInt(value.trim(), 10))
    .filter((value) => Number.isFinite(value));
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const productIds = parseProductIds(searchParams.get("productIds"));
    const context = createNadoServerContext();
    const quotes = await getMarketQuotes(productIds, context);

    return NextResponse.json({
      system: context.system,
      quotes,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
