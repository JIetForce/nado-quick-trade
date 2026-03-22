"use client";

import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ActivePositionCard } from "@/components/quick-trade-card/active-position-card";
import { ResultCard } from "@/components/quick-trade-card/result-card";
import { TradeForm } from "@/components/quick-trade-card/trade-form";
import { cn } from "@/lib/utils";
import { formatCompactUsd, formatUsd } from "@/lib/utils/numbers";
import type {
  AccountSnapshot,
  AppSystemInfo,
  CloseTradeResponse,
  EmergencyCloseResponse,
  MarketQuoteSnapshot,
  MarketsResponse,
  OpenTradeInput,
  OpenTradeResponse,
  PositionSnapshot,
  PositionsResponse,
  QuotesResponse,
  ResultResponse,
  TradeHistoryItem,
  TradeHistoryResponse,
  TradeHistorySummary,
  TradeMarketOption,
  TradeResult,
} from "@/types/trade";

const DEFAULT_FORM: OpenTradeInput = {
  productId: 0,
  side: "long",
  inputMode: "notional",
  amount: "100",
  leverage: "2",
  takeProfitPercent: null,
  stopLossPercent: null,
  slippagePercent: "1",
};

const QUOTES_REFRESH_MS = 3000;
const POSITIONS_REFRESH_MS = 5000;
const HISTORY_REFRESH_MS = 45000;
const BACKOFF_429_MS = 15000;
const BACKOFF_403_MS = 60000;

class HttpResponseError extends Error {
  status: number;
  payload: unknown;

  constructor(status: number, message: string, payload: unknown) {
    super(message);
    this.name = "HttpResponseError";
    this.status = status;
    this.payload = payload;
  }
}

function getResponseErrorMessage(status: number, payload: unknown) {
  if (
    payload &&
    typeof payload === "object" &&
    "error" in payload &&
    typeof payload.error === "string"
  ) {
    return payload.error;
  }

  if (typeof payload === "string" && payload.trim()) {
    return payload;
  }

  return `Request failed with status ${status}.`;
}

function getBackgroundRefreshBackoff(error: unknown) {
  if (!(error instanceof HttpResponseError)) {
    return null;
  }

  const message = error.message.toLowerCase();

  if (error.status === 429 || message.includes("too many requests")) {
    return BACKOFF_429_MS;
  }

  if (error.status === 403 || message.includes("forbidden")) {
    return BACKOFF_403_MS;
  }

  return null;
}

function getBackgroundRefreshMessage(error: unknown) {
  if (!(error instanceof HttpResponseError)) {
    return "Live refresh slowed down. Manual actions still work.";
  }

  if (error.status === 403) {
    return "Gateway rejected live refresh requests. Quotes and position state will update slower until the gateway accepts traffic again.";
  }

  if (error.status === 429) {
    return "Rate-limit backoff is active. Quotes and position state will refresh slower for a short period.";
  }

  return error.message;
}

function mergeQuotesIntoMarkets(
  markets: TradeMarketOption[],
  quotes: Record<number, MarketQuoteSnapshot>,
) {
  return markets.map((market) => {
    const quote = quotes[market.productId];
    if (!quote) {
      return market;
    }

    return {
      ...market,
      bidPrice: quote.bidPrice ?? market.bidPrice,
      askPrice: quote.askPrice ?? market.askPrice,
      midPrice: quote.midPrice ?? market.midPrice,
    };
  });
}

function mergeQuotesIntoPositions(
  positions: PositionSnapshot[],
  markets: TradeMarketOption[],
  quotes: Record<number, MarketQuoteSnapshot>,
) {
  const marketByProductId = new Map(markets.map((market) => [market.productId, market]));

  return positions.map((position) => {
    const quote = quotes[position.productId];
    const market = marketByProductId.get(position.productId);

    return {
      ...position,
      symbol: market?.symbol ?? position.symbol,
      oraclePrice: market?.oraclePrice ?? position.oraclePrice,
      midPrice: quote?.midPrice ?? market?.midPrice ?? position.midPrice,
    };
  });
}

function uniqueProductIds(values: Array<number | null | undefined>) {
  return [...new Set(values.filter((value): value is number => Number.isFinite(value)))];
}

async function parseJsonResponse<T>(response: Response): Promise<T> {
  const payload = (await response.json()) as T | { error?: string };
  if (!response.ok) {
    throw new HttpResponseError(
      response.status,
      getResponseErrorMessage(response.status, payload),
      payload,
    );
  }

  return payload as T;
}

export function QuickTradeCardApp() {
  const [system, setSystem] = useState<AppSystemInfo | null>(null);
  const [markets, setMarkets] = useState<TradeMarketOption[]>([]);
  const [quotes, setQuotes] = useState<Record<number, MarketQuoteSnapshot>>({});
  const [account, setAccount] = useState<AccountSnapshot | null>(null);
  const [positions, setPositions] = useState<PositionSnapshot[]>([]);
  const [historySummary, setHistorySummary] = useState<TradeHistorySummary | null>(
    null,
  );
  const [historyTrades, setHistoryTrades] = useState<TradeHistoryItem[]>([]);
  const [selectedMarketId, setSelectedMarketId] = useState<number | null>(null);
  const [form, setForm] = useState<OpenTradeInput>(DEFAULT_FORM);
  const [result, setResult] = useState<TradeResult | null>(null);
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [openDigest, setOpenDigest] = useState<string | null>(null);
  const [bootError, setBootError] = useState<string | null>(null);
  const [feedIssue, setFeedIssue] = useState<string | null>(null);
  const [lastQuoteSuccessAt, setLastQuoteSuccessAt] = useState<number | null>(null);
  const [booting, setBooting] = useState(true);
  const [isPending, startTransition] = useTransition();

  const marketsView = useMemo(
    () => mergeQuotesIntoMarkets(markets, quotes),
    [markets, quotes],
  );
  const positionsView = useMemo(
    () => mergeQuotesIntoPositions(positions, marketsView, quotes),
    [marketsView, positions, quotes],
  );

  const activePosition =
    positionsView.find((position) => position.productId === selectedMarketId) ??
    positionsView[0] ??
    null;
  const activePositionMarket =
    marketsView.find((market) => market.productId === activePosition?.productId) ?? null;

  const quoteProductIds = useMemo(
    () =>
      uniqueProductIds([
        selectedMarketId,
        ...positionsView.map((position) => position.productId),
      ]),
    [positionsView, selectedMarketId],
  );

  const liveStatus = useMemo(() => {
    if (booting || lastQuoteSuccessAt == null) {
      return "connecting" as const;
    }

    if (feedIssue) {
      return "degraded" as const;
    }

    return "live" as const;
  }, [booting, feedIssue, lastQuoteSuccessAt]);

  const loadMarkets = useCallback(async () => {
    const payload = await parseJsonResponse<MarketsResponse>(
      await fetch("/api/markets", {
        cache: "no-store",
      }),
    );

    setSystem(payload.system);
    setMarkets(payload.markets);

    return payload;
  }, []);

  const loadPositions = useCallback(async () => {
    const payload = await parseJsonResponse<PositionsResponse>(
      await fetch("/api/positions", {
        cache: "no-store",
      }),
    );

    setSystem(payload.system);
    setAccount(payload.account);
    setPositions(payload.positions);

    return payload;
  }, []);

  const loadHistory = useCallback(async () => {
    const payload = await parseJsonResponse<TradeHistoryResponse>(
      await fetch("/api/trades/history?limit=12", {
        cache: "no-store",
      }),
    );

    setSystem(payload.system);
    setHistorySummary(payload.summary);
    setHistoryTrades(payload.trades);

    return payload;
  }, []);

  const loadQuotes = useCallback(async (productIds: number[]) => {
    if (productIds.length === 0) {
      return null;
    }

    const params = new URLSearchParams({
      productIds: productIds.join(","),
    });
    const payload = await parseJsonResponse<QuotesResponse>(
      await fetch(`/api/quotes?${params.toString()}`, {
        cache: "no-store",
      }),
    );

    setSystem(payload.system);
    setQuotes((current) => {
      const next = { ...current };
      for (const quote of payload.quotes) {
        next[quote.productId] = quote;
      }
      return next;
    });
    setLastQuoteSuccessAt(Date.now());
    setFeedIssue(null);

    return payload;
  }, []);

  const bootstrap = useCallback(async () => {
    setBooting(true);
    setBootError(null);

    try {
      const [marketsPayload, positionsPayload] = await Promise.all([
        loadMarkets(),
        loadPositions(),
        loadHistory(),
      ]);

      const fallbackMarketId =
        positionsPayload.positions[0]?.productId ?? marketsPayload.markets[0]?.productId ?? null;
      setSelectedMarketId((current) => current ?? fallbackMarketId);
      setForm((current) => ({
        ...current,
        productId: current.productId || fallbackMarketId || 0,
      }));

      await loadQuotes(
        uniqueProductIds([
          fallbackMarketId,
          ...positionsPayload.positions.map((position) => position.productId),
        ]),
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : "Bootstrap failed.";
      setBootError(message);
    } finally {
      setBooting(false);
    }
  }, [loadHistory, loadMarkets, loadPositions, loadQuotes]);

  const refreshQuotes = useCallback(
    async (options?: { background?: boolean; productIds?: number[] }) => {
      const productIds = options?.productIds ?? quoteProductIds;
      if (productIds.length === 0) {
        return QUOTES_REFRESH_MS;
      }

      try {
        await loadQuotes(productIds);
        return QUOTES_REFRESH_MS;
      } catch (error) {
        const backoff = options?.background ? getBackgroundRefreshBackoff(error) : null;
        if (backoff) {
          setFeedIssue(getBackgroundRefreshMessage(error));
          return backoff;
        }

        throw error;
      }
    },
    [loadQuotes, quoteProductIds],
  );

  const refreshPositions = useCallback(
    async (options?: { background?: boolean }) => {
      try {
        const payload = await loadPositions();
        return {
          nextInterval: POSITIONS_REFRESH_MS,
          productIds: payload.positions.map((position) => position.productId),
        };
      } catch (error) {
        const backoff = options?.background ? getBackgroundRefreshBackoff(error) : null;
        if (backoff) {
          setFeedIssue(getBackgroundRefreshMessage(error));
          return {
            nextInterval: backoff,
            productIds: [] as number[],
          };
        }

        throw error;
      }
    },
    [loadPositions],
  );

  const refreshHistory = useCallback(
    async (options?: { background?: boolean }) => {
      try {
        await loadHistory();
        return HISTORY_REFRESH_MS;
      } catch (error) {
        const backoff = options?.background ? getBackgroundRefreshBackoff(error) : null;
        if (backoff) {
          return backoff;
        }

        throw error;
      }
    },
    [loadHistory],
  );

  const refreshWorkspace = useCallback(async () => {
    const [positionsPayload] = await Promise.all([loadPositions(), loadHistory()]);
    await refreshQuotes({
      productIds: uniqueProductIds([
        selectedMarketId,
        ...positionsPayload.positions.map((position) => position.productId),
      ]),
    });
  }, [loadHistory, loadPositions, refreshQuotes, selectedMarketId]);

  const refreshAll = useCallback(async () => {
    const [marketsPayload, positionsPayload] = await Promise.all([
      loadMarkets(),
      loadPositions(),
      loadHistory(),
    ]);
    const fallbackMarketId =
      selectedMarketId ??
      positionsPayload.positions[0]?.productId ??
      marketsPayload.markets[0]?.productId ??
      null;
    setSelectedMarketId((current) => current ?? fallbackMarketId);
    await refreshQuotes({
      productIds: uniqueProductIds([
        fallbackMarketId,
        ...positionsPayload.positions.map((position) => position.productId),
      ]),
    });
  }, [loadHistory, loadMarkets, loadPositions, refreshQuotes, selectedMarketId]);

  useEffect(() => {
    void bootstrap();
  }, [bootstrap]);

  useEffect(() => {
    const selectedStillExists = marketsView.some(
      (market) => market.productId === selectedMarketId,
    );
    if (selectedStillExists) {
      return;
    }

    const fallbackMarketId =
      positionsView[0]?.productId ?? marketsView[0]?.productId ?? null;
    setSelectedMarketId(fallbackMarketId);
  }, [marketsView, positionsView, selectedMarketId]);

  useEffect(() => {
    if (selectedMarketId != null) {
      setForm((current) => ({
        ...current,
        productId: selectedMarketId,
      }));
    }
  }, [selectedMarketId]);

  useEffect(() => {
    if (booting || bootError) {
      return;
    }

    let timeoutId: number | null = null;
    let cancelled = false;

    async function poll() {
      if (document.hidden) {
        timeoutId = window.setTimeout(poll, QUOTES_REFRESH_MS * 2);
        return;
      }

      const nextInterval = await refreshQuotes({ background: true });
      if (cancelled) {
        return;
      }

      timeoutId = window.setTimeout(poll, nextInterval);
    }

    timeoutId = window.setTimeout(poll, QUOTES_REFRESH_MS);

    return () => {
      cancelled = true;
      if (timeoutId != null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [bootError, booting, refreshQuotes]);

  useEffect(() => {
    if (booting || bootError) {
      return;
    }

    let timeoutId: number | null = null;
    let cancelled = false;

    async function poll() {
      if (document.hidden) {
        timeoutId = window.setTimeout(poll, POSITIONS_REFRESH_MS * 2);
        return;
      }

      const payload = await refreshPositions({ background: true });
      if (!cancelled && payload.productIds.length > 0) {
        void refreshQuotes({
          background: true,
          productIds: uniqueProductIds([selectedMarketId, ...payload.productIds]),
        });
      }
      if (cancelled) {
        return;
      }

      timeoutId = window.setTimeout(poll, payload.nextInterval);
    }

    timeoutId = window.setTimeout(poll, POSITIONS_REFRESH_MS);

    return () => {
      cancelled = true;
      if (timeoutId != null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [bootError, booting, refreshPositions, refreshQuotes, selectedMarketId]);

  useEffect(() => {
    if (booting || bootError) {
      return;
    }

    let timeoutId: number | null = null;
    let cancelled = false;

    async function poll() {
      if (document.hidden) {
        timeoutId = window.setTimeout(poll, HISTORY_REFRESH_MS);
        return;
      }

      const nextInterval = await refreshHistory({ background: true });
      if (cancelled) {
        return;
      }

      timeoutId = window.setTimeout(poll, nextInterval);
    }

    timeoutId = window.setTimeout(poll, HISTORY_REFRESH_MS);

    return () => {
      cancelled = true;
      if (timeoutId != null) {
        window.clearTimeout(timeoutId);
      }
    };
  }, [bootError, booting, refreshHistory]);

  async function refreshResult(
    productId: number,
    closeDigest: string,
    leverage: string | null,
  ) {
    const params = new URLSearchParams({
      productId: String(productId),
      closeDigest,
    });
    if (leverage) {
      params.set("leverage", leverage);
    }
    if (openDigest) {
      params.set("openDigest", openDigest);
    }

    const payload = await parseJsonResponse<ResultResponse>(
      await fetch(`/api/trades/result?${params.toString()}`, {
        cache: "no-store",
      }),
    );

    setResult(payload.result);
  }

  function onFormChange(next: Partial<OpenTradeInput>) {
    setForm((current) => ({ ...current, ...next }));
  }

  function onOpenTrade() {
    startTransition(async () => {
      try {
        const payload = await parseJsonResponse<OpenTradeResponse>(
          await fetch("/api/trades/open", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify(form),
          }),
        );
        setSystem(payload.system);
        setOpenDigest(payload.orderDigest);
        setResult(null);
        setArchiveNotice(null);
        await refreshWorkspace();
        if (payload.state === "dry-run") {
          toast(payload.message);
        } else {
          toast.success(payload.message);
        }
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Open trade failed.");
      }
    });
  }

  function onCloseTrade() {
    if (!activePosition) {
      return;
    }

    const closeProductId = activePosition.productId;

    startTransition(async () => {
      try {
        const payload = await parseJsonResponse<CloseTradeResponse>(
          await fetch("/api/trades/close", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              productId: closeProductId,
              slippagePercent: form.slippagePercent,
              leverage: form.leverage,
              openDigest,
            }),
          }),
        );
        setSystem(payload.system);
        setResult(payload.result);
        setArchiveNotice(payload.result ? null : payload.message);
        await refreshWorkspace();
        if (payload.closeDigest && !payload.result) {
          try {
            await refreshResult(closeProductId, payload.closeDigest, form.leverage);
            setArchiveNotice(null);
          } catch {
            // Archive lag is already reflected in the close response message.
          }
        }
        toast.success(payload.message);
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "Close trade failed.");
      }
    });
  }

  function onEmergencyClose() {
    startTransition(async () => {
      try {
        const payload = await parseJsonResponse<EmergencyCloseResponse>(
          await fetch("/api/trades/emergency-close", {
            method: "POST",
          }),
        );
        setSystem(payload.system);
        setResult(null);
        setArchiveNotice(
          "Emergency close was submitted. Archive-side realized PnL can lag behind engine state.",
        );
        await refreshWorkspace();
        toast.success(
          payload.items.length > 0
            ? `Submitted emergency close flow for ${payload.items.length} market(s).`
            : "No open positions to emergency close.",
        );
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : "Emergency close failed.",
        );
      }
    });
  }

  if (booting) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-[220px] w-full rounded-[32px] bg-white/10" />
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.06fr)_420px]">
          <Skeleton className="h-[760px] w-full rounded-[32px] bg-white/10" />
          <div className="grid gap-6">
            <Skeleton className="h-[540px] w-full rounded-[32px] bg-white/10" />
            <Skeleton className="h-[520px] w-full rounded-[32px] bg-white/10" />
          </div>
        </div>
      </div>
    );
  }

  if (bootError) {
    return (
      <Alert className="border-rose-400/30 bg-rose-500/10 text-rose-100">
        <AlertTitle>Configuration or bootstrap error</AlertTitle>
        <AlertDescription className="space-y-4">
          <p>{bootError}</p>
          <Button
            variant="outline"
            className="border-rose-400/30 bg-transparent text-rose-100"
            onClick={() => void bootstrap()}
          >
            Retry bootstrap
          </Button>
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <section className="overflow-hidden rounded-[32px] border border-white/10 bg-black/30 backdrop-blur-xl">
        <div className="flex flex-col gap-4 border-b border-white/10 px-5 py-5 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-[0.24em] text-amber-200/72">
              Quick Trade Card
            </p>
            <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
              Trade ticket, live position, realized PnL.
            </h1>
            <p className="max-w-2xl text-sm text-white/55">
              Market entry only, percent-based TP/SL input, live quote refresh, and fee-aware results.
            </p>
          </div>
          <Button
            variant="outline"
            className="border-white/10 bg-white/[0.04] text-white hover:bg-white/[0.08]"
            onClick={() => {
              void refreshAll().catch((error) => {
                toast.error(
                  error instanceof Error ? error.message : "Manual refresh failed.",
                );
              });
            }}
          >
            Refresh
          </Button>
        </div>

        <div className="grid gap-3 px-5 py-5 sm:px-6 lg:grid-cols-[1.3fr_1fr_1fr_1fr]">
          <div className="rounded-[24px] border border-white/8 bg-white/[0.03] px-4 py-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
              Account equity
            </div>
            <div className="mt-2 text-3xl font-semibold tracking-tight text-white">
              {formatUsd(account?.accountEquity)}
            </div>
            <div className="mt-2 text-sm text-white/45">
              Quote balance {formatUsd(account?.quoteBalance)} ·{" "}
              {account ? formatCompactUsd(account.accountEquity) : "n/a"} total
            </div>
          </div>

          <div className="rounded-[24px] border border-white/8 bg-white/[0.03] px-4 py-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
              Available to trade
            </div>
            <div className="mt-2 text-2xl font-semibold text-white">
              {formatUsd(account?.initialHealth)}
            </div>
            <div className="mt-2 text-sm text-white/45">
              Balance buffer after leverage, fees, and slippage reserve
            </div>
          </div>

          <div className="rounded-[24px] border border-white/8 bg-white/[0.03] px-4 py-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
              Unrealized PnL
            </div>
            <div
              className={cn(
                "mt-2 text-2xl font-semibold",
                Number.parseFloat(account?.unrealizedPnl ?? "0") >= 0
                  ? "text-emerald-100"
                  : "text-rose-100",
              )}
            >
              {formatUsd(account?.unrealizedPnl)}
            </div>
            <div className="mt-2 text-sm text-white/45">
              {account?.activePerpPositions ?? 0} active perp position(s)
            </div>
          </div>

          <div className="rounded-[24px] border border-white/8 bg-white/[0.03] px-4 py-4">
            <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
              Feed status
            </div>
            <div className="mt-2 flex items-center gap-2">
              <Badge
                variant="outline"
                className={cn(
                  "border-white/10 bg-black/20 text-white/70",
                  liveStatus === "live" && "border-cyan-300/30 text-cyan-100",
                  liveStatus === "connecting" && "border-amber-300/25 text-amber-100",
                  liveStatus === "degraded" && "border-rose-300/25 text-rose-100",
                )}
              >
                {liveStatus === "live"
                  ? "Live"
                  : liveStatus === "connecting"
                    ? "Syncing"
                    : "Backoff"}
              </Badge>
              <span className="text-sm text-white/45">
                Quotes 3s · positions 5s · history 45s
              </span>
            </div>
            <div className="mt-2 text-sm text-white/45">
              Backoff is applied automatically on gateway rejects.
            </div>
          </div>
        </div>
      </section>

      {feedIssue ? (
        <Alert className="border-amber-300/20 bg-amber-300/8 text-amber-50">
          <AlertTitle>Live refresh slowed down</AlertTitle>
          <AlertDescription className="flex flex-col gap-3 text-amber-50/78 sm:flex-row sm:items-center sm:justify-between">
            <span>{feedIssue}</span>
            <Button
              variant="ghost"
              className="h-9 shrink-0 border border-amber-300/20 bg-black/10 text-amber-50 hover:bg-black/20"
              onClick={() => {
                void refreshAll().catch((error) => {
                  toast.error(
                    error instanceof Error ? error.message : "Manual refresh failed.",
                  );
                });
              }}
            >
              Refresh now
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.06fr)_420px]">
        <TradeForm
          account={account}
          markets={marketsView}
          system={system}
          selectedMarketId={selectedMarketId}
          form={form}
          busy={isPending}
          onMarketChange={setSelectedMarketId}
          onChange={onFormChange}
          onSubmit={onOpenTrade}
        />

        <div className="space-y-6">
          <ActivePositionCard
            position={activePosition}
            market={activePositionMarket}
            system={system}
            busy={isPending}
            liveStatus={liveStatus}
            onClose={onCloseTrade}
            onEmergencyClose={onEmergencyClose}
            onRefresh={() => {
              void refreshAll().catch((error) => {
                toast.error(
                  error instanceof Error
                    ? error.message
                    : "Manual refresh failed.",
                );
              });
            }}
          />
        </div>
      </div>

      <ResultCard
        result={result}
        summary={historySummary}
        trades={historyTrades}
        archiveNotice={archiveNotice}
      />
    </div>
  );
}
