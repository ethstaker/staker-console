import { useQuery } from "@tanstack/react-query";
import { useChainId } from "wagmi";

import { getApiBaseURL } from "@/config/networks";
import { ForkResponse } from "@/types";

const fetchFork = async (apiBaseUrl: string): Promise<ForkResponse> => {
  const response = await fetch(`${apiBaseUrl}/v1/fork/head`);
  if (!response.ok) {
    throw new Error("Failed to fetch fork");
  }
  return response.json();
};

export const useForkInfo = () => {
  const chainId = useChainId();
  const apiBaseUrl = getApiBaseURL(chainId);

  return useQuery<ForkResponse, Error>({
    queryKey: ["fork", chainId],
    queryFn: () => fetchFork(apiBaseUrl),
    staleTime: 5 * 60 * 1000,
    retry: 2,
  });
};
