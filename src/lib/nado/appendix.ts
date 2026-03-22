import { packOrderAppendix, unpackOrderAppendix } from "@nadohq/client";
import { getNadoEnv } from "@/lib/nado/env";

interface BuilderAppendixOptions {
  reduceOnly?: boolean;
  triggerType?: "price";
  orderExecutionType?: "default" | "ioc" | "fok" | "post_only";
}

export function buildBuilderAppendix({
  reduceOnly = false,
  triggerType,
  orderExecutionType = "ioc",
}: BuilderAppendixOptions = {}): bigint {
  const env = getNadoEnv();

  return packOrderAppendix({
    reduceOnly,
    triggerType,
    orderExecutionType,
    builder: {
      builderId: env.builderId,
      builderFeeRate: env.builderFeeRate,
    },
  });
}

export function parseAppendix(value: bigint | string) {
  return unpackOrderAppendix(value);
}
