import { Activity, RefreshCw, ShieldAlert, X } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { formatNumber, formatPercent, formatUsd } from "@/lib/utils/numbers";
import type {
  AppSystemInfo,
  PositionSnapshot,
  TradeMarketOption,
} from "@/types/trade";

interface ActivePositionCardProps {
  position: PositionSnapshot | null;
  market: TradeMarketOption | null;
  system: AppSystemInfo | null;
  busy: boolean;
  liveStatus: "connecting" | "live" | "degraded";
  onClose: () => void;
  onEmergencyClose: () => void;
  onRefresh: () => void;
}

function toNumber(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function formatProtectionPercent(
  entryPrice: string | null,
  triggerPrice: string | null | undefined,
) {
  if (!entryPrice || !triggerPrice) {
    return null;
  }

  const entry = Number.parseFloat(entryPrice);
  const trigger = Number.parseFloat(triggerPrice);
  if (!Number.isFinite(entry) || !Number.isFinite(trigger) || entry === 0) {
    return null;
  }

  return ((trigger - entry) / entry) * 100;
}

function getCloseFeeEstimate(
  position: PositionSnapshot | null,
  market: TradeMarketOption | null,
  system: AppSystemInfo | null,
) {
  if (!position || !market || !system) {
    return null;
  }

  const notional = toNumber(position.notional);
  const takerFeeRate = toNumber(market.takerFeeRate);
  if (notional == null || takerFeeRate == null) {
    return null;
  }

  const builderFeeRate = system.builderFeeRate * 0.00001;
  return notional * (takerFeeRate + builderFeeRate);
}

export function ActivePositionCard({
  position,
  market,
  system,
  busy,
  liveStatus,
  onClose,
  onEmergencyClose,
  onRefresh,
}: ActivePositionCardProps) {
  const closeFeeEstimate = getCloseFeeEstimate(position, market, system);
  const protectionTp = formatProtectionPercent(
    position?.entryPrice ?? null,
    position?.takeProfit?.triggerPrice,
  );
  const protectionSl = formatProtectionPercent(
    position?.entryPrice ?? null,
    position?.stopLoss?.triggerPrice,
  );
  const markPrice = position?.midPrice ?? position?.oraclePrice ?? null;
  const netAfterEstimatedClose =
    position && closeFeeEstimate != null
      ? Number.parseFloat(position.unrealizedPnl) - closeFeeEstimate
      : null;

  return (
    <section className="overflow-hidden rounded-[32px] border border-white/10 bg-black/30 backdrop-blur-xl">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4 sm:px-6">
        <div>
          <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">
            Position monitor
          </p>
          <h2 className="mt-1 text-lg font-medium text-white">
            Live mark, protection, and close-side fee estimate
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={cn(
              "border-white/10 bg-white/[0.03] text-white/70",
              liveStatus === "live" && "border-cyan-300/30 text-cyan-100",
              liveStatus === "connecting" && "border-amber-300/25 text-amber-100",
              liveStatus === "degraded" && "border-amber-300/25 text-amber-100",
            )}
          >
            <Activity className="mr-2 size-3.5" />
            {liveStatus === "live"
              ? "Live feed"
              : liveStatus === "connecting"
                ? "Connecting"
                : "Fallback data"}
          </Badge>
          <Button
            variant="ghost"
            className="text-white/65 hover:bg-white/[0.05] hover:text-white"
            onClick={onRefresh}
          >
            <RefreshCw className="mr-2 size-4" />
            Refresh
          </Button>
        </div>
      </div>

      <div className="p-5 sm:p-6">
        {position ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge
                    className={cn(
                      "px-3 py-1 text-[11px] uppercase tracking-[0.18em]",
                      position.side === "long"
                        ? "bg-emerald-500 text-neutral-950 hover:bg-emerald-500"
                        : "bg-rose-500 text-white hover:bg-rose-500",
                    )}
                  >
                    {position.symbol} {position.side}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="border-white/10 bg-white/[0.03] text-white/60"
                  >
                    Size {formatNumber(position.size, 6)}
                  </Badge>
                  <Badge
                    variant="outline"
                    className="border-white/10 bg-white/[0.03] text-white/60"
                  >
                    Exposure {formatUsd(position.notional)}
                  </Badge>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                      Unrealized PnL
                    </div>
                    <div
                      className={cn(
                        "mt-2 text-4xl font-semibold tracking-tight",
                        Number(position.unrealizedPnl) >= 0
                          ? "text-emerald-200"
                          : "text-rose-200",
                      )}
                    >
                      {formatUsd(position.unrealizedPnl)}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                      Net after est. close fees
                    </div>
                    <div
                      className={cn(
                        "mt-2 text-2xl font-semibold tracking-tight",
                        (netAfterEstimatedClose ?? 0) >= 0
                          ? "text-cyan-100"
                          : "text-rose-100",
                      )}
                    >
                      {netAfterEstimatedClose == null
                        ? "n/a"
                        : formatUsd(netAfterEstimatedClose)}
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid gap-3 text-sm text-white/60 sm:grid-cols-2">
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Entry
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {position.entryPrice ? formatUsd(position.entryPrice, 4) : "n/a"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Live mark
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {formatUsd(markPrice, 4)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Oracle
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {formatUsd(position.oraclePrice, 4)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Est. liquidation
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {position.liquidationPrice
                      ? formatUsd(position.liquidationPrice, 4)
                      : "Portfolio-dependent"}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Estimated close fees
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {closeFeeEstimate == null ? "n/a" : formatUsd(closeFeeEstimate)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                    Market max leverage
                  </div>
                  <div className="mt-1 font-medium text-white">
                    {position.side === "long"
                      ? market?.maxLongLeverage
                        ? `${market.maxLongLeverage}x`
                        : "n/a"
                      : market?.maxShortLeverage
                        ? `${market.maxShortLeverage}x`
                        : "n/a"}
                  </div>
                </div>
              </div>
            </div>

            <Separator className="bg-white/10" />

            <div className="grid gap-4 lg:grid-cols-2">
              <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-white/35">
                  <ShieldAlert className="size-3.5" />
                  Protection state
                </div>
                <div className="mt-4 grid gap-3 text-sm text-white/60">
                  <div className="flex items-center justify-between gap-3">
                    <span>Take profit</span>
                    <span className="font-medium text-white">
                      {protectionTp == null ? "Not armed" : formatPercent(protectionTp)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>TP trigger</span>
                    <span className="font-medium text-white">
                      {position.takeProfit
                        ? formatUsd(position.takeProfit.triggerPrice, 4)
                        : "n/a"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Stop loss</span>
                    <span className="font-medium text-white">
                      {protectionSl == null ? "Not armed" : formatPercent(protectionSl)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>SL trigger</span>
                    <span className="font-medium text-white">
                      {position.stopLoss
                        ? formatUsd(position.stopLoss.triggerPrice, 4)
                        : "n/a"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
                <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                  Manual controls
                </div>
                <div className="mt-4 space-y-3">
                  <Button className="h-12 w-full text-base" onClick={onClose} disabled={busy}>
                    {busy ? "Closing..." : "Close position"}
                  </Button>
                  <Button
                    variant="outline"
                    className="h-12 w-full border-rose-400/30 bg-rose-500/10 text-rose-100 hover:bg-rose-500/15"
                    onClick={onEmergencyClose}
                    disabled={busy}
                  >
                    <X className="mr-2 size-4" />
                    Emergency close all
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <Alert className="border-white/10 bg-white/[0.03] text-white/80">
            <AlertTitle>No active position</AlertTitle>
            <AlertDescription className="text-white/60">
              Open a market order to start live monitoring. This panel will show
              the current mark, unrealized PnL, close-side fee estimate, and TP/SL
              trigger state.
            </AlertDescription>
          </Alert>
        )}
      </div>
    </section>
  );
}
