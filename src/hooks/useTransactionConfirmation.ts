import { useEffect, useState } from "react";
import { Address, Hash } from "viem";
import { useChainId, usePublicClient } from "wagmi";

import { FinalReceiptError, SubmittedTransaction } from "@/types";
import {
  SAFE_EXECUTION_FAILED_MESSAGE,
  SafeExecution,
  waitForSafeExecution,
} from "@/utils/safe";

import { useReceipt } from "./useReceipt";
import { useSafeThreshold } from "./useSafeThreshold";

export const useTransactionConfirmation = (
  submission: SubmittedTransaction | undefined,
) => {
  const { address, chainId: submittedChainId, hash } = submission ?? {};
  const connectedChainId = useChainId();
  const chainId = submittedChainId ?? connectedChainId;
  const publicClient = usePublicClient({ chainId });
  const threshold = useSafeThreshold(submittedChainId, address);
  const [found, setFound] = useState<
    | {
        address: Address;
        chainId: number;
        error: FinalReceiptError | null;
        execution: SafeExecution;
        hash: Hash;
      }
    | undefined
  >();

  const matched =
    found &&
    found.hash === hash &&
    found.chainId === chainId &&
    found.address === address
      ? found
      : undefined;
  const isSafe = !!address && threshold !== undefined;
  const receipt = useReceipt(matched ? undefined : submission, isSafe);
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
          address,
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
