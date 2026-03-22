import {
  CHAIN_ENV_TO_CHAIN,
  createNadoClient,
  type CreateNadoClientContextAccountOpts,
  type NadoClient,
} from "@nadohq/client";
import { createPublicClient, createWalletClient, http } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import type { PrivateKeyAccount } from "viem/accounts";
import { getNadoEnv, toSystemInfo, type NadoAppEnv } from "@/lib/nado/env";
import type { AppSystemInfo } from "@/types/trade";

export interface NadoServerContext {
  env: NadoAppEnv;
  account: PrivateKeyAccount;
  client: NadoClient;
  system: AppSystemInfo;
  chainId: number;
}

export function createNadoServerContext(): NadoServerContext {
  const env = getNadoEnv();
  const chain = CHAIN_ENV_TO_CHAIN[env.chainEnv];
  const account = privateKeyToAccount(env.privateKey);
  const transport = http(env.rpcUrl);
  const publicClient = createPublicClient({
    chain,
    transport,
  });
  const walletClient = createWalletClient({
    account,
    chain,
    transport,
  });
  // The SDK expects viem client aliases that are structurally compatible but not
  // always assignable under Next's stricter type-check pass, so contain the cast
  // to this bootstrap boundary.
  const accountOpts = {
    publicClient,
    walletClient,
  } as unknown as CreateNadoClientContextAccountOpts;
  const client = createNadoClient(env.chainEnv, {
    publicClient: accountOpts.publicClient,
    walletClient: accountOpts.walletClient,
  });

  return {
    env,
    account,
    client,
    system: toSystemInfo(env, account.address),
    chainId: chain.id,
  };
}
