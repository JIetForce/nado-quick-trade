type NadoLikeError = {
  status?: number;
  error?: string;
  error_code?: number;
  message?: string;
  response?: {
    data?: {
      error?: string;
      error_code?: number;
      message?: string;
    };
    status?: number;
  };
  cause?: unknown;
};

const NADO_ERROR_MAP: Record<number, string> = {
  2024: "Subaccount does not exist or is not funded.",
  2028: "Signature verification failed. Check the signer and network.",
  2069: "This market is not currently tradable.",
  2117: "The requested order type is not allowed for this market.",
  2118: "Builder attribution is invalid for this account or market.",
};

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  if (typeof error === "string") {
    return error;
  }

  return "Unexpected error.";
}

export function getNadoErrorMessage(error: unknown): string {
  const candidate = error as NadoLikeError;
  const upstreamStatus = candidate.response?.status ?? candidate.status ?? null;
  const errorCode =
    candidate.response?.data?.error_code ?? candidate.error_code ?? null;
  const upstreamMessage =
    candidate.response?.data?.error ??
    candidate.response?.data?.message ??
    candidate.error ??
    candidate.message;

  if (
    upstreamStatus === 403 ||
    (typeof upstreamMessage === "string" &&
      (upstreamMessage.includes("403") ||
        upstreamMessage.toLowerCase().includes("forbidden")))
  ) {
    return "Nado gateway rejected this request (403). Check IP/access restrictions or a temporary upstream block.";
  }

  if (errorCode && NADO_ERROR_MAP[errorCode]) {
    return `${NADO_ERROR_MAP[errorCode]} (${errorCode})`;
  }

  if (upstreamMessage) {
    return upstreamMessage;
  }

  return getErrorMessage(error);
}

export function getHttpStatusFromError(
  error: unknown,
  fallbackStatus = 400,
): number {
  const candidate = error as NadoLikeError;
  const upstreamStatus =
    candidate.status ?? candidate.response?.status ?? null;

  if (typeof upstreamStatus === "number" && upstreamStatus >= 400) {
    return upstreamStatus;
  }

  const message = getNadoErrorMessage(error).toLowerCase();
  if (message.includes("429") || message.includes("too many requests")) {
    return 429;
  }

  return fallbackStatus;
}
