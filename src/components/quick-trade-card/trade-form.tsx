"use client";

import { ArrowDown, ArrowUp, Flame, ShieldAlert, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { formatNumber, formatUsd, toPlainString } from "@/lib/utils/numbers";
import type {
  AccountSnapshot,
  AppSystemInfo,
  OpenTradeInput,
  TradeInputMode,
  TradeMarketOption,
  TradeSide,
} from "@/types/trade";

interface TradeFormProps {
  account: AccountSnapshot | null;
  markets: TradeMarketOption[];
  system: AppSystemInfo | null;
  selectedMarketId: number | null;
  form: OpenTradeInput;
  busy: boolean;
  onMarketChange: (value: number) => void;
  onChange: (next: Partial<OpenTradeInput>) => void;
  onSubmit: () => void;
}

const TP_PRESETS = ["2", "5", "10"] as const;
const SL_PRESETS = ["1", "2", "5"] as const;

function toNumber(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function builderFeeFraction(rawRate: number | null | undefined) {
  return rawRate != null ? rawRate * 0.00001 : 0;
}

function getMaxLeverage(side: TradeSide, market: TradeMarketOption | null) {
  if (!market) {
    return null;
  }

  return toNumber(
    side === "long" ? market.maxLongLeverage : market.maxShortLeverage,
  );
}

function getDisplayMaxLeverage(market: TradeMarketOption) {
  const longLeverage = toNumber(market.maxLongLeverage) ?? 0;
  const shortLeverage = toNumber(market.maxShortLeverage) ?? 0;
  const maxLeverage = Math.max(longLeverage, shortLeverage);

  return maxLeverage > 0 ? maxLeverage : null;
}

function getMaxAllowedAmount(options: {
  inputMode: TradeInputMode;
  leverage: number | null;
  availableMargin: number | null;
  slippagePercent: number | null;
  takerFeeRate: number | null;
  builderFeeRate: number | null | undefined;
}) {
  const {
    inputMode,
    leverage,
    availableMargin,
    slippagePercent,
    takerFeeRate,
    builderFeeRate,
  } = options;

  if (
    availableMargin == null ||
    leverage == null ||
    leverage <= 0 ||
    !Number.isFinite(availableMargin)
  ) {
    return null;
  }

  const reserveFraction =
    (slippagePercent ?? 0) / 100 +
    (takerFeeRate ?? 0) +
    builderFeeFraction(builderFeeRate);
  const denominator =
    inputMode === "margin"
      ? 1 + leverage * reserveFraction
      : 1 / leverage + reserveFraction;

  if (!Number.isFinite(denominator) || denominator <= 0) {
    return null;
  }

  return availableMargin / denominator;
}

function getExecutionPreview(options: {
  amount: number | null;
  inputMode: TradeInputMode;
  leverage: number | null;
  market: TradeMarketOption | null;
  side: TradeSide;
  slippagePercent: number | null;
  builderFeeRate: number | null | undefined;
}) {
  const {
    amount,
    inputMode,
    leverage,
    market,
    side,
    slippagePercent,
    builderFeeRate,
  } = options;

  if (!market || amount == null || leverage == null || leverage <= 0) {
    return null;
  }

  const markPrice = toNumber(market.midPrice ?? market.oraclePrice);
  const referencePrice = toNumber(
    side === "long"
      ? market.askPrice ?? market.midPrice ?? market.oraclePrice
      : market.bidPrice ?? market.midPrice ?? market.oraclePrice,
  );

  if (markPrice == null || referencePrice == null || markPrice <= 0) {
    return null;
  }

  const notional = inputMode === "margin" ? amount * leverage : amount;
  const margin = inputMode === "margin" ? amount : amount / leverage;
  const size = notional / markPrice;
  const slippageFraction = (slippagePercent ?? 0) / 100;
  const executionCap =
    side === "long"
      ? referencePrice * (1 + slippageFraction)
      : referencePrice * (1 - slippageFraction);
  const tradingFees = notional * (toNumber(market.takerFeeRate) ?? 0);
  const builderFees = notional * builderFeeFraction(builderFeeRate);
  const reserve = tradingFees + builderFees + notional * slippageFraction;

  return {
    notional,
    margin,
    size,
    executionCap,
    tradingFees,
    builderFees,
    reserve,
  };
}

export function TradeForm({
  account,
  markets,
  system,
  selectedMarketId,
  form,
  busy,
  onMarketChange,
  onChange,
  onSubmit,
}: TradeFormProps) {
  const selectedMarket =
    markets.find((market) => market.productId === selectedMarketId) ?? null;
  const amountValue = toNumber(form.amount);
  const leverageValue = toNumber(form.leverage);
  const slippageValue = toNumber(form.slippagePercent);
  const availableMargin = toNumber(account?.initialHealth);
  const maxLeverage = getMaxLeverage(form.side, selectedMarket);
  const maxAmount = getMaxAllowedAmount({
    inputMode: form.inputMode,
    leverage: leverageValue,
    availableMargin,
    slippagePercent: slippageValue,
    takerFeeRate: selectedMarket ? toNumber(selectedMarket.takerFeeRate) : null,
    builderFeeRate: system?.builderFeeRate,
  });
  const preview = getExecutionPreview({
    amount: amountValue,
    inputMode: form.inputMode,
    leverage: leverageValue,
    market: selectedMarket,
    side: form.side,
    slippagePercent: slippageValue,
    builderFeeRate: system?.builderFeeRate,
  });
  const amountExceedsMax =
    maxAmount != null && amountValue != null && amountValue > maxAmount;

  function setLeverage(rawValue: string) {
    const numeric = toNumber(rawValue);
    if (numeric == null || maxLeverage == null) {
      onChange({ leverage: rawValue });
      return;
    }

    onChange({
      leverage:
        numeric > maxLeverage ? toPlainString(maxLeverage, 2) : rawValue,
    });
  }

  function setAmount(rawValue: string) {
    const numeric = toNumber(rawValue);
    if (numeric == null || maxAmount == null) {
      onChange({ amount: rawValue });
      return;
    }

    onChange({
      amount: numeric > maxAmount ? toPlainString(maxAmount, 2) : rawValue,
    });
  }

  return (
    <section className="overflow-hidden rounded-[32px] border border-white/10 bg-black/30 backdrop-blur-xl">
      <div className="border-b border-white/10 px-5 py-4 sm:px-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="space-y-2">
            <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">
              Execution
            </p>
            <h2 className="text-xl font-semibold tracking-tight text-white">
              Market order
            </h2>
            <p className="max-w-xl text-sm text-white/55">
              Size, leverage, and TP/SL are configured here. Protection stays in
              percent in the form and becomes a price trigger only after the fill
              is visible on the position.
            </p>
          </div>

          <div className="grid gap-2 text-sm text-white/65 sm:grid-cols-2 xl:text-right">
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                Selected market
              </div>
              <div className="mt-1 font-medium text-white">
                {selectedMarket?.symbol ?? "Pick a market"}
              </div>
            </div>
            <div>
              <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                Live mark
              </div>
              <div className="mt-1 font-medium text-white">
                {formatUsd(selectedMarket?.midPrice ?? selectedMarket?.oraclePrice, 4)}
              </div>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-8 p-5 sm:p-6 xl:grid-cols-[minmax(0,1fr)_320px]">
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-3">
              <Label className="text-white/75">Top markets</Label>
              <div className="text-xs text-white/42">
                Sorted by open interest
              </div>
            </div>
            <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
              {markets.slice(0, 8).map((market) => {
                const marketMaxLeverage = getDisplayMaxLeverage(market);
                const isActive = market.productId === selectedMarketId;

                return (
                  <button
                    key={market.productId}
                    type="button"
                    onClick={() => onMarketChange(market.productId)}
                    className={cn(
                      "rounded-[22px] border px-4 py-3 text-left transition",
                      isActive
                        ? "border-amber-300/30 bg-amber-300/10"
                        : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]",
                    )}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="text-sm font-medium text-white">
                        {market.symbol}
                      </div>
                      <Badge
                        variant="outline"
                        className="border-white/10 bg-black/20 text-[10px] text-white/70"
                      >
                        {marketMaxLeverage != null
                          ? `Max ${toPlainString(marketMaxLeverage, 2)}x`
                          : "Max n/a"}
                      </Badge>
                    </div>
                    <div className="mt-2 text-xs text-white/45">
                      OI {formatUsd(market.openInterestUsd, 0)}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_200px]">
            <div className="space-y-2">
              <Label htmlFor="market-inline" className="text-white/75">
                Market
              </Label>
              <Select
                value={selectedMarketId ? String(selectedMarketId) : undefined}
                onValueChange={(value) => {
                  if (value) {
                    onMarketChange(Number.parseInt(value, 10));
                  }
                }}
              >
                <SelectTrigger
                  id="market-inline"
                  className="border-white/10 bg-white/[0.03] text-white"
                >
                  <span>{selectedMarket?.symbol ?? "Select market"}</span>
                </SelectTrigger>
                <SelectContent>
                  {markets.map((market) => (
                    <SelectItem
                      key={market.productId}
                      value={String(market.productId)}
                    >
                      <div className="flex min-w-[220px] items-center justify-between gap-3">
                        <span>{market.symbol}</span>
                        <span className="text-xs text-white/45">
                          {getDisplayMaxLeverage(market) != null
                            ? `Max ${toPlainString(getDisplayMaxLeverage(market) ?? 0, 2)}x`
                            : "Max n/a"}
                        </span>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-[20px] border border-white/10 bg-white/[0.03] px-4 py-3">
                <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                  Available
                </div>
                <div className="mt-2 text-sm font-medium text-white">
                  {formatUsd(account?.initialHealth)}
                </div>
              </div>
              <div className="rounded-[20px] border border-white/10 bg-white/[0.03] px-4 py-3">
                <div className="text-[11px] uppercase tracking-[0.18em] text-white/35">
                  Max leverage
                </div>
                <div className="mt-2 text-sm font-medium text-white">
                  {maxLeverage != null ? `${toPlainString(maxLeverage, 2)}x` : "n/a"}
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            <Label className="text-white/75">Side</Label>
            <RadioGroup
              value={form.side}
              onValueChange={(value) => onChange({ side: value as TradeSide })}
              className="grid gap-3 sm:grid-cols-2"
            >
              {(["long", "short"] as const).map((side) => (
                <Label
                  key={side}
                  className={cn(
                    "flex cursor-pointer items-center gap-3 rounded-[22px] border px-4 py-4 transition",
                    form.side === side
                      ? side === "long"
                        ? "border-emerald-400/40 bg-emerald-500/10 text-emerald-50"
                        : "border-rose-400/40 bg-rose-500/10 text-rose-50"
                      : "border-white/10 bg-white/[0.03] text-white/72 hover:border-white/15 hover:bg-white/[0.05]",
                  )}
                >
                  <RadioGroupItem value={side} />
                  <span className="inline-flex items-center gap-2">
                    {side === "long" ? (
                      <ArrowUp className="size-4" />
                    ) : (
                      <ArrowDown className="size-4" />
                    )}
                    {side === "long" ? "Long" : "Short"}
                  </span>
                </Label>
              ))}
            </RadioGroup>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label className="text-white/75">Size mode</Label>
              <Select
                value={form.inputMode}
                onValueChange={(value) => onChange({ inputMode: value as TradeInputMode })}
              >
                <SelectTrigger className="border-white/10 bg-white/[0.03] text-white">
                  <span>
                    {form.inputMode === "margin" ? "Margin (USD)" : "Notional (USD)"}
                  </span>
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="margin">Margin (USD)</SelectItem>
                  <SelectItem value="notional">Notional (USD)</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="amount" className="text-white/75">
                  {form.inputMode === "margin" ? "Margin size" : "Position notional"}
                </Label>
                {maxAmount != null ? (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-auto px-0 text-xs text-amber-200 hover:bg-transparent hover:text-amber-100"
                    onClick={() => onChange({ amount: toPlainString(maxAmount, 2) })}
                  >
                    Max {formatUsd(maxAmount)}
                  </Button>
                ) : null}
              </div>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                value={form.amount}
                onChange={(event) => setAmount(event.target.value)}
                className={cn(
                  "h-12 border-white/10 bg-white/[0.03] text-base text-white",
                  amountExceedsMax && "border-rose-400/50 text-rose-100",
                )}
              />
              <p className="text-xs text-white/42">
                Input is clamped against available balance, leverage, slippage,
                and fee reserve.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_120px]">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="leverage" className="text-white/75">
                  Leverage
                </Label>
                <span className="text-xs text-white/42">
                  Cap {maxLeverage != null ? `${toPlainString(maxLeverage, 2)}x` : "n/a"}
                </span>
              </div>
              <input
                id="leverage-range"
                type="range"
                min="1"
                max={maxLeverage != null ? Math.max(maxLeverage, 1) : 50}
                step="0.5"
                value={Math.min(leverageValue ?? 1, maxLeverage ?? leverageValue ?? 1)}
                onChange={(event) => setLeverage(event.target.value)}
                className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/10 accent-[var(--color-primary)]"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="leverage" className="text-white/75">
                Exact
              </Label>
              <Input
                id="leverage"
                type="number"
                inputMode="decimal"
                min="1"
                max={maxLeverage != null ? toPlainString(maxLeverage, 2) : undefined}
                step="0.1"
                value={form.leverage}
                onChange={(event) => setLeverage(event.target.value)}
                className="h-12 border-white/10 bg-white/[0.03] text-white"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="slippage" className="text-white/75">
                Slippage %
              </Label>
              <Input
                id="slippage"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.1"
                value={form.slippagePercent}
                onChange={(event) => onChange({ slippagePercent: event.target.value })}
                className="h-12 border-white/10 bg-white/[0.03] text-white"
              />
            </div>

            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="tp" className="text-white/75">
                Take profit %
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="tp"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="99.99"
                  step="0.1"
                  placeholder="Optional"
                  value={form.takeProfitPercent ?? ""}
                  onChange={(event) =>
                    onChange({ takeProfitPercent: event.target.value || null })
                  }
                  className="h-12 border-white/10 bg-white/[0.03] text-white"
                />
                <div className="flex flex-wrap gap-2">
                  {TP_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant="ghost"
                      className="h-12 rounded-full border border-white/10 px-4 text-xs text-white/72 hover:bg-white/[0.06] hover:text-white"
                      onClick={() => onChange({ takeProfitPercent: preset })}
                    >
                      <Target className="mr-2 size-3.5" />
                      +{preset}%
                    </Button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2 sm:col-span-3">
              <Label htmlFor="sl" className="text-white/75">
                Stop loss %
              </Label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <Input
                  id="sl"
                  type="number"
                  inputMode="decimal"
                  min="0"
                  max="99.99"
                  step="0.1"
                  placeholder="Optional"
                  value={form.stopLossPercent ?? ""}
                  onChange={(event) =>
                    onChange({ stopLossPercent: event.target.value || null })
                  }
                  className="h-12 border-white/10 bg-white/[0.03] text-white"
                />
                <div className="flex flex-wrap gap-2">
                  {SL_PRESETS.map((preset) => (
                    <Button
                      key={preset}
                      type="button"
                      variant="ghost"
                      className="h-12 rounded-full border border-white/10 px-4 text-xs text-white/72 hover:bg-white/[0.06] hover:text-white"
                      onClick={() => onChange({ stopLossPercent: preset })}
                    >
                      <ShieldAlert className="mr-2 size-3.5" />
                      -{preset}%
                    </Button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="space-y-5 rounded-[26px] border border-white/10 bg-white/[0.03] p-5">
          <div>
            <p className="text-[11px] uppercase tracking-[0.22em] text-white/35">
              Execution preview
            </p>
            <h3 className="mt-2 text-lg font-medium text-white">
              What this order will try to do
            </h3>
          </div>

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Mark</span>
              <span className="font-medium text-white">
                {formatUsd(selectedMarket?.midPrice ?? selectedMarket?.oraclePrice, 4)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Notional</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.notional) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Margin used</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.margin) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Estimated size</span>
              <span className="font-medium text-white">
                {preview ? formatNumber(preview.size, 6) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Execution cap</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.executionCap, 4) : "n/a"}
              </span>
            </div>
          </div>

          <Separator className="bg-white/10" />

          <div className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Trading fee reserve</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.tradingFees) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Attribution fee reserve</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.builderFees) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Impact buffer</span>
              <span className="font-medium text-white">
                {preview ? formatUsd(preview.reserve) : "n/a"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 text-white/62">
              <span>Protection</span>
              <span className="font-medium text-white">
                {form.takeProfitPercent ? `TP ${form.takeProfitPercent}%` : "TP off"} ·{" "}
                {form.stopLossPercent ? `SL ${form.stopLossPercent}%` : "SL off"}
              </span>
            </div>
          </div>

          <div className="rounded-[22px] border border-amber-300/20 bg-amber-300/8 px-4 py-3 text-sm text-amber-50/88">
            <div className="flex items-center gap-2 font-medium">
              <Flame className="size-4" />
              Market-only flow
            </div>
            <p className="mt-2 text-amber-50/72">
              The order submits as aggressive IOC. TP/SL stays in percent here,
              then arms as reduce-only trigger orders once the fill is visible.
            </p>
          </div>

          {amountExceedsMax ? (
            <div className="rounded-[22px] border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-50">
              Requested size is above the current safe max for this account and
              leverage.
            </div>
          ) : null}

          <Button
            className="h-12 w-full text-base"
            onClick={onSubmit}
            disabled={busy || !selectedMarketId || amountExceedsMax}
          >
            {busy
              ? "Submitting..."
              : form.side === "long"
                ? "Buy market"
                : "Sell market"}
          </Button>
        </aside>
      </div>
    </section>
  );
}
