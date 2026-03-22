import { NextResponse } from "next/server";
import { createNadoServerContext } from "@/lib/nado/client";
import { listRecentTradeHistory } from "@/lib/nado/results";
import { jsonError } from "@/lib/utils/http";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const limit = Number.parseInt(searchParams.get("limit") ?? "12", 10);
    const context = createNadoServerContext();
    const history = await listRecentTradeHistory(limit, context);

    return NextResponse.json({
      system: context.system,
      ...history,
    });
  } catch (error) {
    return jsonError(error, 500);
  }
}
