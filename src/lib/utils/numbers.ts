import BigNumber from "bignumber.js";

export function toBigNumber(value: BigNumber.Value): BigNumber {
  return new BigNumber(value);
}

export function toPlainString(value: BigNumber.Value, decimals = 8): string {
  const big = toBigNumber(value);
  if (!big.isFinite()) {
    return "0";
  }

  const normalized = big.decimalPlaces(decimals, BigNumber.ROUND_DOWN);
  return normalized.toFormat({
    groupSeparator: "",
    decimalSeparator: ".",
  });
}

export function trimNumericString(value: string, fallback = "0"): string {
  const big = new BigNumber(value);
  return big.isFinite() ? big.toString(10) : fallback;
}

function normalizeFractionDigits(value: number, fallback: number) {
  if (!Number.isFinite(value)) {
    return fallback;
  }

  return Math.max(0, Math.min(20, Math.trunc(value)));
}

export function formatUsd(
  value: string | number | null | undefined,
  maximumFractionDigits = 2,
): string {
  if (value == null) {
    return "n/a";
  }

  const big = new BigNumber(value);
  if (!big.isFinite()) {
    return "n/a";
  }

  const normalizedMax = normalizeFractionDigits(maximumFractionDigits, 2);
  const normalizedMin = Math.min(2, normalizedMax);

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: normalizedMin,
    maximumFractionDigits: normalizedMax,
    signDisplay: "auto",
  }).format(big.toNumber());
}

export function formatCompactUsd(
  value: string | number | null | undefined,
  maximumFractionDigits = 1,
): string {
  if (value == null) {
    return "n/a";
  }

  const big = new BigNumber(value);
  if (!big.isFinite()) {
    return "n/a";
  }

  const normalizedMax = normalizeFractionDigits(maximumFractionDigits, 1);

  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: normalizedMax,
  }).format(big.toNumber());
}

export function formatNumber(
  value: string | number | null | undefined,
  maximumFractionDigits = 4,
): string {
  if (value == null) {
    return "n/a";
  }

  const big = new BigNumber(value);
  if (!big.isFinite()) {
    return "n/a";
  }

  const normalizedMax = normalizeFractionDigits(maximumFractionDigits, 4);

  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: normalizedMax,
  }).format(big.toNumber());
}

export function formatPercent(
  value: string | number | null | undefined,
  maximumFractionDigits = 2,
): string {
  if (value == null) {
    return "n/a";
  }

  const big = new BigNumber(value);
  if (!big.isFinite()) {
    return "n/a";
  }

  return `${big.toFormat(normalizeFractionDigits(maximumFractionDigits, 2))}%`;
}

export function formatTimestamp(
  value: number | null | undefined,
  options: Intl.DateTimeFormatOptions = {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  },
): string {
  if (value == null || !Number.isFinite(value)) {
    return "n/a";
  }

  return new Intl.DateTimeFormat("en-US", options).format(new Date(value * 1000));
}

export function formatDuration(
  value: number | null | undefined,
): string {
  if (value == null || !Number.isFinite(value)) {
    return "n/a";
  }

  const totalSeconds = Math.max(Math.floor(value), 0);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }

  if (minutes > 0) {
    return `${minutes}m ${seconds}s`;
  }

  return `${seconds}s`;
}

export function isBlank(value: string | null | undefined): boolean {
  return value == null || value.trim() === "";
}
