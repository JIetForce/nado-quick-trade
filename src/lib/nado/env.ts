import { subaccountToHex, type ChainEnv } from "@nadohq/shared";
import type { AppExecutionMode, AppNetwork, AppSystemInfo } from "@/types/trade";

export interface NadoAppEnv {
  privateKey: `0x${string}`;
  network: AppNetwork;
  chainEnv: ChainEnv;
  executionMode: AppExecutionMode;
  subaccountName: string;
  builderId: number;
  builderFeeRate: number;
  rpcUrl?: string;
}

const ALIASES = {
  privateKey: ["NADO_PRIVATE_KEY", "PRIVATE_KEY"],
  network: ["NADO_NETWORK", "NETWORK"],
  subaccountName: ["NADO_SUBACCOUNT_NAME"],
  builderId: ["NADO_BUILDER_ID", "BUILDER_ID"],
  builderFeeRate: ["NADO_BUILDER_FEE_RATE", "BUILDER_FEE_RATE"],
  executionMode: ["NADO_EXECUTION_MODE"],
  rpcUrl: ["NADO_RPC_URL"],
} as const;

let cachedEnv: NadoAppEnv | null = null;

const SUBSCRIPTIONS_ENDPOINTS: Record<ChainEnv, string> = {
  local: "ws://localhost:80",
  inkTestnet: "wss://gateway.test.nado.xyz/v1/subscribe",
  inkMainnet: "wss://gateway.prod.nado.xyz/v1/subscribe",
};

function readFirst(keys: readonly string[]): string | undefined {
  for (const key of keys) {
    const value = process.env[key];
    if (value && value.trim() !== "") {
      return value.trim();
    }
  }

  return undefined;
}

function requireValue(keys: readonly string[], label: string): string {
  const value = readFirst(keys);
  if (!value) {
    throw new Error(`Missing required env: ${label}`);
  }

  return value;
}

function parseNetwork(raw: string | undefined): AppNetwork {
  if (!raw) {
    return "mainnet";
  }

  if (raw === "mainnet" || raw === "testnet") {
    return raw;
  }

  throw new Error(`Invalid NADO_NETWORK value: ${raw}`);
}

function parseExecutionMode(raw: string | undefined): AppExecutionMode {
  if (!raw) {
    return process.env.NODE_ENV === "production" ? "live" : "dry-run";
  }

  if (raw === "live" || raw === "dry-run") {
    return raw;
  }

  throw new Error(`Invalid NADO_EXECUTION_MODE value: ${raw}`);
}

function parsePositiveInteger(
  raw: string,
  label: string,
  { allowZero = false } = {},
): number {
  const value = Number.parseInt(raw, 10);
  const min = allowZero ? 0 : 1;
  if (!Number.isFinite(value) || value < min) {
    throw new Error(`Invalid ${label}: ${raw}`);
  }

  return value;
}

export function getNadoEnv(): NadoAppEnv {
  if (cachedEnv) {
    return cachedEnv;
  }

  const privateKey = requireValue(ALIASES.privateKey, "NADO_PRIVATE_KEY");
  if (!privateKey.startsWith("0x")) {
    throw new Error("NADO_PRIVATE_KEY must be a 0x-prefixed private key.");
  }

  const network = parseNetwork(readFirst(ALIASES.network));
  const chainEnv: ChainEnv = network === "mainnet" ? "inkMainnet" : "inkTestnet";
  const executionMode = parseExecutionMode(readFirst(ALIASES.executionMode));
  const subaccountName = readFirst(ALIASES.subaccountName) ?? "default";
  const builderId = parsePositiveInteger(
    requireValue(ALIASES.builderId, "NADO_BUILDER_ID"),
    "NADO_BUILDER_ID",
  );
  const builderFeeRate = parsePositiveInteger(
    requireValue(ALIASES.builderFeeRate, "NADO_BUILDER_FEE_RATE"),
    "NADO_BUILDER_FEE_RATE",
  );
  const rpcUrl = readFirst(ALIASES.rpcUrl);

  cachedEnv = {
    privateKey: privateKey as `0x${string}`,
    network,
    chainEnv,
    executionMode,
    subaccountName,
    builderId,
    builderFeeRate,
    rpcUrl,
  };

  return cachedEnv;
}

export function toSystemInfo(
  env: NadoAppEnv,
  signerAddress: string,
): AppSystemInfo {
  return {
    network: env.network,
    chainEnv: env.chainEnv,
    executionMode: env.executionMode,
    subaccountName: env.subaccountName,
    subaccountHex: subaccountToHex({
      subaccountOwner: signerAddress,
      subaccountName: env.subaccountName,
    }),
    builderId: env.builderId,
    builderFeeRate: env.builderFeeRate,
    signerAddress,
    subscriptionsEndpoint: SUBSCRIPTIONS_ENDPOINTS[env.chainEnv],
  };
}
