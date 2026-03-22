import { AlertTriangle, Clock3, ReceiptText } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import {
  formatDuration,
  formatNumber,
  formatPercent,
  formatTimestamp,
  formatUsd,
} from "@/lib/utils/numbers";
import type {
  TradeHistoryItem,
  TradeHistorySummary,
  TradeResult,
} from "@/types/trade";

function sideTone(side: TradeResult["side"]) {
  if (side === "long") {
    return "bg-emerald-500 text-neutral-950 hover:bg-emerald-500";
  }

  if (side === "short") {
    return "bg-rose-500 text-white hover:bg-rose-500";
  }

  return "bg-white/10 text-white hover:bg-white/10";
}

function pnlTone(value: string | null | undefined) {
  return Number(value ?? 0) >= 0 ? "text-emerald-100" : "text-rose-100";
}

function coverageLabel(coverage: TradeResult["feeCoverage"]) {
  return coverage === "round-trip" ? "Round-trip fees" : "Close-side fees only";
}

function SummaryMetric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="rounded-2xl border border-white/8 bg-white/[0.03] p-3">
      <div className="text-[11px] uppercase tracking-[0.18em] text-white/38">
        {label}
      </div>
      <div className={cn("mt-2 text-xl font-semibold text-white", tone)}>{value}</div>
    </div>
  );
}

function TradeHistoryRow({ trade }: { trade: TradeHistoryItem }) {
  return (
    <div className="grid gap-3 rounded-[22px] border border-white/8 bg-white/[0.03] px-4 py-4 lg:grid-cols-[1.2fr_repeat(4,minmax(0,0.8fr))]">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={cn("px-2.5 py-1 text-[10px] uppercase tracking-[0.18em]", sideTone(trade.side))}>
            {trade.symbol} {trade.side}
          </Badge>
          <Badge
            variant="outline"
            className="border-white/10 bg-white/[0.03] text-white/65"
          >
            {coverageLabel(trade.feeCoverage)}
          </Badge>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-white/48">
          <span>Exit {formatTimestamp(trade.exitTimestamp)}</span>
          <span>Held {formatDuration(trade.heldSeconds)}</span>
          <span>Size {trade.closedSize ? formatNumber(trade.closedSize, 6) : "n/a"}</span>
        </div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-white/35">
          Net
        </div>
        <div className={cn("mt-1 text-base font-medium", pnlTone(trade.netPnl))}>
          {formatUsd(trade.netPnl)}
        </div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-white/35">
          Gross
        </div>
        <div className={cn("mt-1 text-base font-medium", pnlTone(trade.grossPnl))}>
          {formatUsd(trade.grossPnl)}
        </div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-white/35">
          Fees
        </div>
        <div className="mt-1 text-base font-medium text-white">
          {formatUsd(trade.totalFees)}
        </div>
        <div className="text-xs text-white/42">All included costs</div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-white/35">
          ROI
        </div>
        <div className={cn("mt-1 text-base font-medium", pnlTone(trade.roiPercent))}>
          {formatPercent(trade.roiPercent)}
        </div>
        <div className="text-xs text-white/42">
          Gross {formatPercent(trade.grossRoiPercent)}
        </div>
      </div>

      <div>
        <div className="text-[11px] uppercase tracking-[0.16em] text-white/35">
          Entry / Exit
        </div>
        <div className="mt-1 text-sm font-medium text-white">
          {trade.entryPrice ? formatUsd(trade.entryPrice, 4) : "n/a"}
        </div>
        <div className="text-xs text-white/42">
          {trade.exitPrice ? formatUsd(trade.exitPrice, 4) : "n/a"}
        </div>
      </div>
    </div>
  );
}

export function ResultCard({
  result,
  summary,
  trades,
  archiveNotice,
}: {
  result: TradeResult | null;
  summary?: TradeHistorySummary | null;
  trades?: TradeHistoryItem[];
  archiveNotice?: string | null;
}) {
  const tradeItems = trades ?? [];
  const hasHistory = summary != null || tradeItems.length > 0;

  return (
    <Card className="border-white/10 bg-white/5 shadow-[0_20px_70px_rgba(0,0,0,0.25)]">
      <CardHeader className="space-y-3">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
          <div>
            <CardTitle className="text-white">Realized PnL and recent closes</CardTitle>
            <CardDescription className="mt-1 text-white/60">
              Net PnL is shown after all fees. Recent trades stay visible even when the latest archive result is still syncing.
            </CardDescription>
          </div>
          {result ? (
            <div className="flex flex-wrap items-center gap-2">
              {result.side ? (
                <Badge className={cn("px-3 py-1 text-[10px] uppercase tracking-[0.18em]", sideTone(result.side))}>
                  {result.symbol} {result.side}
                </Badge>
              ) : null}
              <Badge
                variant="outline"
                className="border-white/10 bg-white/[0.03] text-white/70"
              >
                {coverageLabel(result.feeCoverage)}
              </Badge>
            </div>
          ) : null}
        </div>

        {archiveNotice ? (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-300/20 bg-amber-300/10 px-3 py-3 text-sm text-amber-50/88">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" />
            <span>{archiveNotice}</span>
          </div>
        ) : null}
      </CardHeader>

      <CardContent className="space-y-5">
        {result ? (
          <div className="space-y-4 rounded-[28px] border border-white/8 bg-black/25 p-4 sm:p-5">
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryMetric
                label="Net PnL"
                value={formatUsd(result.netPnl)}
                tone={pnlTone(result.netPnl)}
              />
              <SummaryMetric
                label="Gross PnL"
                value={formatUsd(result.grossPnl)}
                tone={pnlTone(result.grossPnl)}
              />
              <SummaryMetric
                label="Total fees"
                value={formatUsd(result.totalFees)}
              />
              <SummaryMetric
                label="ROI"
                value={formatPercent(result.roiPercent)}
                tone={pnlTone(result.roiPercent)}
              />
            </div>

            <div className="grid gap-4 text-sm text-white/65 lg:grid-cols-2">
              <div className="space-y-2 rounded-2xl border border-white/8 bg-white/[0.03] p-4">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-white/38">
                  <ReceiptText className="size-3.5" />
                  Fee detail
                </div>
                <div className="grid gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span>Entry fees</span>
                    <span>{formatUsd(result.entryTotalFees)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Exit fees</span>
                    <span>{formatUsd(result.exitTotalFees)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Attribution fees</span>
                    <span>{formatUsd(result.builderFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Sequencer fees</span>
                    <span>{formatUsd(result.sequencerFee)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Fee drag</span>
                    <span>{formatPercent(result.feeDragPercent)}</span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 rounded-2xl border border-white/8 bg-white/[0.03] p-4">
                <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.18em] text-white/38">
                  <Clock3 className="size-3.5" />
                  Trade detail
                </div>
                <div className="grid gap-2">
                  <div className="flex items-center justify-between gap-3">
                    <span>Entry / Exit</span>
                    <span>
                      {result.entryPrice ? formatUsd(result.entryPrice, 4) : "n/a"} /{" "}
                      {result.exitPrice ? formatUsd(result.exitPrice, 4) : "n/a"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Margin basis</span>
                    <span>{formatUsd(result.allocatedMargin)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Closed size</span>
                    <span>
                      {result.closedSize ? formatNumber(result.closedSize, 6) : "n/a"}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Held time</span>
                    <span>{formatDuration(result.heldSeconds)}</span>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <span>Closed at</span>
                    <span>{formatTimestamp(result.exitTimestamp)}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-2xl border border-white/8 bg-white/[0.03] px-4 py-3 text-xs text-white/48">
              Close digest <span className="font-mono text-white/68">{result.closeDigest}</span>
            </div>
          </div>
        ) : null}

        {hasHistory ? (
          <>
            <Separator className="bg-white/10" />

            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <SummaryMetric
                label="Closed trades"
                value={summary ? String(summary.tradeCount) : "0"}
              />
              <SummaryMetric
                label="Wins / losses"
                value={
                  summary ? `${summary.wins} / ${summary.losses}` : "0 / 0"
                }
              />
              <SummaryMetric
                label="Total net"
                value={formatUsd(summary?.totalNetPnl)}
                tone={pnlTone(summary?.totalNetPnl)}
              />
              <SummaryMetric
                label="Total fees"
                value={formatUsd(summary?.totalFees)}
              />
            </div>

            <div className="space-y-3">
              <div className="text-[11px] uppercase tracking-[0.2em] text-white/38">
                Recent trades
              </div>
              {tradeItems.length > 0 ? (
                tradeItems.map((trade) => (
                  <TradeHistoryRow key={trade.closeDigest} trade={trade} />
                ))
              ) : (
                <div className="rounded-[22px] border border-white/8 bg-white/[0.03] px-4 py-4 text-sm text-white/52">
                  No historical closes yet. The list will populate after the first trade
                  completes and the archive catches up.
                </div>
              )}
            </div>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
