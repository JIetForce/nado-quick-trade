import type { ChainEnv } from "@nadohq/client";

export type TradeSide = "long" | "short";
export type TradeInputMode = "margin" | "notional";
export type TradeProtectionKind = "take-profit" | "stop-loss";
export type AppExecutionMode = "live" | "dry-run";
export type AppNetwork = "mainnet" | "testnet";

export interface AppSystemInfo {
  network: AppNetwork;
  chainEnv: ChainEnv;
  executionMode: AppExecutionMode;
  subaccountName: string;
  subaccountHex: string;
  builderId: number;
  builderFeeRate: number;
  signerAddress: string;
  subscriptionsEndpoint: string;
}

export interface TradeMarketOption {
  productId: number;
  symbol: string;
  oraclePrice: string;
  bidPrice: string | null;
  askPrice: string | null;
  midPrice: string | null;
  openInterest: string;
  openInterestUsd: string;
  takerFeeRate: string;
  minSize: string;
  sizeIncrement: string;
  priceIncrement: string;
  longWeightInitial: string;
  shortWeightInitial: string;
  longWeightMaintenance: string;
  shortWeightMaintenance: string;
  isolatedOnly: boolean;
  maxLongLeverage: string | null;
  maxShortLeverage: string | null;
}

export interface MarketQuoteSnapshot {
  productId: number;
  bidPrice: string | null;
  askPrice: string | null;
  midPrice: string | null;
  fetchedAt: number;
}

export interface AccountSnapshot {
  quoteBalance: string | null;
  accountEquity: string;
  initialHealth: string;
  maintenanceHealth: string;
  unrealizedPnl: string;
  activePerpPositions: number;
}

export interface TriggerLevel {
  kind: TradeProtectionKind;
  digest: string;
  status: string;
  triggerPrice: string;
  executionPrice: string;
  updatedAt: number | null;
}

export interface PositionSnapshot {
  productId: number;
  symbol: string;
  side: TradeSide;
  size: string;
  rawAmount: string;
  notional: string;
  entryPrice: string | null;
  oraclePrice: string;
  midPrice: string | null;
  unrealizedPnl: string;
  liquidationPrice: string | null;
  takeProfit: TriggerLevel | null;
  stopLoss: TriggerLevel | null;
}

export interface TradeValidationSummary {
  side: TradeSide;
  inputMode: TradeInputMode;
  requestedAmount: string;
  maxRequestedAmount: string | null;
  notional: string;
  estimatedMargin: string;
  estimatedSize: string;
  leverage: string;
  maxLeverage: string | null;
  executionCapPrice: string;
  slippagePercent: string;
  takeProfitPercent: string | null;
  stopLossPercent: string | null;
  builderId: number;
  builderFeeRate: number;
  warnings: string[];
}

export interface TradeResult {
  closeDigest: string;
  openDigest: string | null;
  productId: number;
  symbol: string;
  side: TradeSide | null;
  entryPrice: string | null;
  exitPrice: string | null;
  entryNotional: string | null;
  exitNotional: string | null;
  allocatedMargin: string | null;
  grossPnl: string;
  entryTradingFees: string | null;
  entrySequencerFee: string | null;
  entryBuilderFee: string | null;
  entryTotalFees: string | null;
  exitTradingFees: string;
  exitSequencerFee: string | null;
  exitBuilderFee: string;
  exitTotalFees: string;
  tradingFees: string;
  sequencerFee: string | null;
  builderFee: string;
  totalFees: string;
  netPnl: string;
  grossRoiPercent: string | null;
  feeDragPercent: string | null;
  roiPercent: string | null;
  closedSize: string | null;
  fillCount: number | null;
  feeCoverage: "round-trip" | "close-only";
  entryTimestamp: number | null;
  exitTimestamp: number | null;
  heldSeconds: number | null;
}

export interface TradeHistorySummary {
  tradeCount: number;
  wins: number;
  losses: number;
  totalGrossPnl: string;
  totalFees: string;
  totalNetPnl: string;
}

export interface TradeHistoryItem extends TradeResult {
  productId: number;
  symbol: string;
  side: TradeSide;
}

export interface TradeHistoryResponse {
  system: AppSystemInfo;
  summary: TradeHistorySummary;
  trades: TradeHistoryItem[];
}

export interface MarketsResponse {
  system: AppSystemInfo;
  markets: TradeMarketOption[];
}

export interface PositionsResponse {
  system: AppSystemInfo;
  account: AccountSnapshot;
  positions: PositionSnapshot[];
}

export interface DashboardResponse {
  system: AppSystemInfo;
  account: AccountSnapshot;
  markets: TradeMarketOption[];
  positions: PositionSnapshot[];
}

export interface QuotesResponse {
  system: AppSystemInfo;
  quotes: MarketQuoteSnapshot[];
}

export interface OpenTradeInput {
  productId: number;
  side: TradeSide;
  inputMode: TradeInputMode;
  amount: string;
  leverage: string;
  takeProfitPercent: string | null;
  stopLossPercent: string | null;
  slippagePercent: string;
}

export interface CloseTradeInput {
  productId: number;
  slippagePercent: string;
  leverage: string | null;
  openDigest: string | null;
}

export interface ResultQueryInput {
  productId: number;
  closeDigest: string;
  leverage: string | null;
  openDigest: string | null;
}

export interface OpenTradeResponse {
  system: AppSystemInfo;
  state:
    | "dry-run"
    | "submitted"
    | "filled"
    | "partial-protection"
    | "no-fill";
  message: string;
  orderDigest: string | null;
  takeProfitDigest: string | null;
  stopLossDigest: string | null;
  validation: TradeValidationSummary;
  position: PositionSnapshot | null;
}

export interface CloseTradeResponse {
  system: AppSystemInfo;
  state: "dry-run" | "submitted" | "closed" | "no-position";
  message: string;
  closeDigest: string | null;
  cancelledTriggerDigests: string[];
  position: PositionSnapshot | null;
  result: TradeResult | null;
}

export interface EmergencyCloseItem {
  productId: number;
  symbol: string;
  closeDigest: string | null;
  cancelledTriggerDigests: string[];
  status: "dry-run" | "submitted" | "skipped";
  message: string;
}

export interface EmergencyCloseResponse {
  system: AppSystemInfo;
  items: EmergencyCloseItem[];
}

export interface ResultResponse {
  system: AppSystemInfo;
  result: TradeResult | null;
}
