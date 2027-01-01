import { useEffect, useState } from "react";
import { Hash } from "viem";
import { useChainId, useConnection, usePublicClient } from "wagmi";

import { FinalReceiptError, SubmittedTransaction } from "@/types";
import { SafeExecution, waitForSafeExecution } from "@/utils/safe";

import { useReceipt } from "./useReceipt";
import { useSafeThreshold } from "./useSafeThreshold";

const SAFE_EXECUTION_FAILED_MESSAGE =
  "Your Safe executed this transaction, but the request inside it failed";

export const useTransactionConfirmation = (
  submission: SubmittedTransaction | undefined,
) => {
  const { chainId: submittedChainId, hash } = submission ?? {};
  const connectedChainId = useChainId();
  const chainId = submittedChainId ?? connectedChainId;
  const { address } = useConnection();
  const publicClient = usePublicClient({ chainId });
  const threshold = useSafeThreshold(submittedChainId);
  const [found, setFound] = useState<
    | {
        chainId: number;
        error: FinalReceiptError | null;
        execution: SafeExecution;
        hash: Hash;
      }
    | undefined
  >();

  const matched =
    found && found.hash === hash && found.chainId === chainId
      ? found
      : undefined;
  const receipt = useReceipt(matched ? undefined : submission);

  const isSafe = threshold !== undefined;
  const isSettled = !!matched || receipt.isConfirmed || !!receipt.confirmError;

  useEffect(() => {
    if (!hash || !address || !publicClient || !isSafe || isSettled) {
      return;
    }

    const controller = new AbortController();

    void waitForSafeExecution(publicClient, {
      safeAddress: address,
      safeTxHash: hash,
      signal: controller.signal,
    }).then((execution) => {
      if (execution && !controller.signal.aborted) {
        setFound({
          chainId,
          error: execution.isSuccess
            ? null
            : new FinalReceiptError(
                SAFE_EXECUTION_FAILED_MESSAGE,
                execution.receipt.transactionHash,
              ),
          execution,
          hash,
        });
      }
    });

    return () => controller.abort();
  }, [address, chainId, hash, isSafe, isSettled, publicClient]);

  if (matched) {
    return {
      checkStatus: undefined,
      confirmError: matched.error,
      isConfirmed: matched.execution.isSuccess,
      isPendingConfirmation: false,
      safeThreshold: undefined,
      txHash: matched.execution.receipt.transactionHash,
    };
  }

  return {
    checkStatus: receipt.checkStatus,
    confirmError: receipt.confirmError,
    isConfirmed: receipt.isConfirmed,
    isPendingConfirmation: receipt.isPendingConfirmation,
    safeThreshold: hash && !isSettled ? threshold : undefined,
    txHash: receipt.receiptHash,
  };
};
