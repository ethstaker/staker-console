import { useQuery } from "@tanstack/react-query";
import { getPublicClient } from "@wagmi/core";
import type { Address, Hash } from "viem";

import { config } from "@/config/appkit";
import { FinalReceiptError, SubmittedTransaction } from "@/types";
import {
  EXECUTION_FAILURE_TOPIC,
  SAFE_EXECUTION_FAILED_MESSAGE,
} from "@/utils/safe";

export async function checkReceipt(
  chainId: number,
  hash: Hash,
  {
    signal,
    address,
    isSafe,
  }: { signal?: AbortSignal; address?: Address; isSafe?: boolean } = {},
) {
  const client = getPublicClient(config, { chainId });
  if (!client) throw new Error("Execution RPC unavailable");
  let expectedHash = hash;
  const receipt = await client.waitForTransactionReceipt({
    hash,
    signal,
    // A Safe proposal hash may need to wait for several owners to sign.
    timeout: isSafe ? 0 : undefined,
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
  // A wallet can return the outer transaction hash directly. Check its logs
  // even if Safe detection is still pending when the receipt arrives.
  if (
    address &&
    receipt.logs.some(
      (log) =>
        log.address.toLowerCase() === address.toLowerCase() &&
        log.topics[0] === EXECUTION_FAILURE_TOPIC,
    )
  ) {
    throw new FinalReceiptError(
      SAFE_EXECUTION_FAILED_MESSAGE,
      receipt.transactionHash,
    );
  }
  return receipt.transactionHash;
}

export function useReceipt(submission?: SubmittedTransaction, isSafe = false) {
  const { address, chainId, hash } = submission ?? {};
  const key = ["confirmedTransaction", chainId, hash];
  const result = useQuery({
    queryKey: address ? [...key, address, isSafe] : key,
    enabled: !!hash,
    queryFn: ({ signal }) =>
      checkReceipt(chainId!, hash!, { signal, address, isSafe }),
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
