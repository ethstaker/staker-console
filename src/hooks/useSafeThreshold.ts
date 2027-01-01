import { useQuery } from "@tanstack/react-query";
import { useChainId, useConnection, usePublicClient } from "wagmi";

import { getSafeThreshold } from "@/utils/safe";

export const useSafeThreshold = (): number | undefined => {
  const chainId = useChainId();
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
