import { useQuery } from "@tanstack/react-query";
import { useChainId, useConnection, usePublicClient } from "wagmi";

import { getSafeThreshold } from "@/utils/safe";

export const useSafeThreshold = (
  targetChainId?: number,
): number | undefined => {
  const connectedChainId = useChainId();
  const chainId = targetChainId ?? connectedChainId;
  const { address, connector } = useConnection();
  const publicClient = usePublicClient({ chainId });

  const { data } = useQuery({
    queryKey: ["safe-threshold", chainId, address],
    queryFn: () =>
      publicClient && address ? getSafeThreshold(publicClient, address) : null,
    enabled: !!publicClient && !!address && connector?.id !== "offline",
    staleTime: 60_000,
  });

  return data ?? undefined;
};
