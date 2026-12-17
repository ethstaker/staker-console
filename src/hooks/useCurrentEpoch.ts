import { useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";

import { getApiBaseURL, getSlotsPerEpoch } from "@/config/networks";
import { HeadResponse } from "@/types";

const fetchHead = async (apiBaseUrl: string): Promise<HeadResponse> => {
  const response = await fetch(`${apiBaseUrl}/v1/head`);
  if (!response.ok) {
    throw new Error("Failed to fetch head");
  }
  return response.json();
};

export const useHead = () => {
  const chainId = useChainId();
  const apiBaseUrl = getApiBaseURL(chainId);

  return useQuery<HeadResponse, Error>({
    queryKey: ["head", chainId],
    queryFn: () => fetchHead(apiBaseUrl),
    staleTime: 5 * 60 * 1000,
    retry: false,
  });
};

export const toEpoch = (
  head: HeadResponse | undefined,
  slotsPerEpoch: number,
): number | undefined => {
  if (!head) {
    return undefined;
  }
  const slot = Number(head.slot);
  return Number.isFinite(slot) ? Math.floor(slot / slotsPerEpoch) : undefined;
};

export const useCurrentEpoch = (): number | undefined => {
  const chainId = useChainId();
  const { data } = useHead();
  return toEpoch(data, getSlotsPerEpoch(chainId));
};
