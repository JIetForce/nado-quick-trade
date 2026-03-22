import { NextResponse } from "next/server";
import { getHttpStatusFromError, getNadoErrorMessage } from "@/lib/utils/errors";

export function jsonError(error: unknown, fallbackStatus = 400) {
  return NextResponse.json(
    {
      error: getNadoErrorMessage(error),
    },
    { status: getHttpStatusFromError(error, fallbackStatus) },
  );
}
