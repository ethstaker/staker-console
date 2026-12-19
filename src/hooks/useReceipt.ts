import { useQuery } from "@tanstack/react-query";
import { getPublicClient } from "@wagmi/core";
import { type Hash } from "viem";
import { useChainId } from "wagmi";

import { config } from "@/config/appkit";

export async function checkReceipt(
  chainId: number,
  hash: Hash,
  signal?: AbortSignal,
) {
  const client = getPublicClient(config, { chainId });
  if (!client) throw new Error("Execution RPC unavailable");
  let expectedHash = hash;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    signal,
    onReplaced({ reason, transaction }) {
      if (reason === "repriced") expectedHash = transaction.hash;
    },
  });
  if (receipt.transactionHash.toLowerCase() !== expectedHash.toLowerCase()) {
    throw new Error(
      "Transaction cancelled or replaced. Check your wallet before starting another request.",
    );
  }
  if (receipt.status !== "success") {
    throw new Error("Transaction reverted on-chain.");
  }
  return receipt.transactionHash;
}

export function useReceipt(hash?: Hash) {
  const chainId = useChainId();
  const result = useQuery({
    queryKey: ["confirmedTransaction", chainId, hash],
    enabled: !!hash,
    queryFn: ({ signal }) => checkReceipt(chainId, hash!, signal),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  return {
    isConfirmed: !!hash && result.isSuccess,
    isPendingConfirmation: result.isFetching,
    confirmError: result.isFetching ? null : result.error,
    checkStatus: () => {
      if (hash) void result.refetch({ cancelRefetch: false });
    },
    receiptHash: result.data ?? hash,
  };
}
