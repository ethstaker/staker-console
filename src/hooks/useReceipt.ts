import { useQuery } from "@tanstack/react-query";
import { getPublicClient } from "@wagmi/core";
import { type Hash } from "viem";

import { config } from "@/config/appkit";
import { FinalReceiptError, SubmittedTransaction } from "@/types";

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
    throw new FinalReceiptError(
      "Transaction cancelled or replaced. Check your wallet before starting another request.",
      receipt.transactionHash,
    );
  }
  if (receipt.status === "reverted") {
    throw new FinalReceiptError(
      "Transaction reverted on-chain.",
      receipt.transactionHash,
    );
  }
  if (receipt.status !== "success") throw new Error("Unknown receipt status.");
  return receipt.transactionHash;
}

export function useReceipt(submission?: SubmittedTransaction) {
  const { chainId, hash } = submission ?? {};
  const result = useQuery({
    queryKey: ["confirmedTransaction", chainId, hash],
    enabled: !!hash,
    queryFn: ({ signal }) => checkReceipt(chainId!, hash!, signal),
    retry: false,
    retryOnMount: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });
  const finalError =
    result.error instanceof FinalReceiptError ? result.error : null;
  return {
    isConfirmed: !!hash && result.isSuccess,
    isPendingConfirmation: result.isFetching,
    confirmError: result.isFetching ? null : result.error,
    checkStatus:
      hash && !finalError
        ? () => {
            void result.refetch({ cancelRefetch: false });
          }
        : undefined,
    receiptHash: result.data ?? finalError?.hash ?? hash,
  };
}
