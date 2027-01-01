import { WaitForTransactionReceiptErrorType } from "@wagmi/core";
import { useEffect, useState } from "react";
import { Hash } from "viem";
import {
  useChainId,
  useConnection,
  usePublicClient,
  useWaitForTransactionReceipt,
} from "wagmi";

import { SafeExecution, waitForSafeExecution } from "@/utils/safe";

import { useSafeThreshold } from "./useSafeThreshold";

const SAFE_EXECUTION_ERROR = new Error(
  "Your Safe executed this transaction, but the request inside it failed",
) as unknown as WaitForTransactionReceiptErrorType;

export const useTransactionConfirmation = (hash: Hash | undefined) => {
  const chainId = useChainId();
  const { address } = useConnection();
  const publicClient = usePublicClient({ chainId });
  const threshold = useSafeThreshold();
  const receiptQuery = useWaitForTransactionReceipt({ hash });
  const [found, setFound] = useState<
    { execution: SafeExecution; hash: Hash } | undefined
  >();

  const isSafe = threshold !== undefined;
  const isSettled = receiptQuery.isSuccess || !!receiptQuery.error;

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
        setFound({ execution, hash });
      }
    });

    return () => controller.abort();
  }, [address, hash, isSafe, isSettled, publicClient]);

  const execution = found && found.hash === hash ? found.execution : undefined;

  if (execution) {
    return {
      error: execution.isSuccess ? null : SAFE_EXECUTION_ERROR,
      isPending: false,
      isSuccess: execution.isSuccess,
      receipt: execution.receipt,
      safeThreshold: undefined,
      txHash: execution.receipt.transactionHash,
    };
  }

  return {
    error: receiptQuery.error,
    isPending: receiptQuery.isPending,
    isSuccess: receiptQuery.isSuccess,
    receipt: receiptQuery.data,
    safeThreshold: hash && !isSettled ? threshold : undefined,
    txHash: hash,
  };
};
