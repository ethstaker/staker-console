import { useQuery } from "@tanstack/react-query";
import type { Address } from "viem";
import { useChainId, useConnection, usePublicClient } from "wagmi";

import { getSafeThreshold } from "@/utils/safe";

export const useSafeThreshold = (
  targetChainId?: number,
  targetAddress?: Address,
): number | undefined => {
  const connectedChainId = useChainId();
  const chainId = targetChainId ?? connectedChainId;
  const connection = useConnection();
  const address = targetAddress ?? connection.address;
  const offline = !targetAddress && connection.connector?.id === "offline";
  const publicClient = usePublicClient({ chainId });

  const { data } = useQuery({
    queryKey: ["safe-threshold", chainId, address],
    queryFn: () =>
      publicClient && address ? getSafeThreshold(publicClient, address) : null,
    enabled: !!publicClient && !!address && !offline,
    staleTime: 60_000,
  });

  return offline ? undefined : (data ?? undefined);
};
