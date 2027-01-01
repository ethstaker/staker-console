import {
  getConnection,
  getPublicClient,
  sendCalls,
  sendTransaction,
  waitForCallsStatus,
  waitForTransactionReceipt,
} from "@wagmi/core";
import { useEffect, useRef, useState } from "react";
import { useChainId } from "wagmi";

import { config } from "@/config/appkit";
import { TransactionState } from "@/types";
import {
  BatchRunner,
  BatchRunnerDeps,
  BatchSnapshot,
  EMPTY_SNAPSHOT,
} from "@/utils/batchRunner";
import {
  getContractAddressByType,
  getFeeByType,
  isQueueType,
  RequestKind,
} from "@/utils/queueType";
import {
  BatchRequest,
  getBundleSizeLimit,
  MAX_CALLS_PER_BUNDLE,
  MAX_PQ_REGISTRATIONS_PER_BUNDLE,
  simulateRequestBatch,
} from "@/utils/requestSimulation";
import { waitForConfirmation, waitForSafeExecution } from "@/utils/safe";

import { useSafeThreshold } from "./useSafeThreshold";
import { useSendMany } from "./useSendMany";

export type { BatchBundleView } from "@/utils/batchRunner";

export type BatchMode = "atomic" | "sequential";

const FINAL_STATES = [TransactionState.success, TransactionState.skip];

export const useBatchRequest = (type: RequestKind, isOpen: boolean) => {
  const chainId = useChainId();
  const { atomicStatus, refetchCapabilities } = useSendMany();
  const [snapshot, setSnapshot] = useState<BatchSnapshot>(EMPTY_SNAPSHOT);
  const [calldataError, setCalldataError] = useState<Error | null>(null);
  const safeThreshold = useSafeThreshold();
  const modeRef = useRef<BatchMode>("atomic");
  const confirmationRef = useRef<AbortController | null>(null);

  const contractAddress = getContractAddressByType(type, chainId);

  const buildDeps = (): BatchRunnerDeps => ({
    getFee: () => getFeeByType(type, chainId),
    simulate: (requests, fee) =>
      simulateRequestBatch(requests, {
        account: getConnection(config).address,
        contractAddress,
        fee,
        publicClient: getPublicClient(config, { chainId }),
      }),
    send: async (requests, fee) => {
      if (modeRef.current === "sequential") {
        return sendTransaction(config, {
          chainId,
          to: contractAddress,
          value: fee,
          data: requests[0].data,
        });
      }

      const { id } = await sendCalls(config, {
        chainId,
        forceAtomic: true,
        calls: requests.map((request) => ({
          to: contractAddress,
          value: fee,
          data: request.data,
        })),
      });
      return id;
    },
    waitForStatus: async (id) => {
      if (modeRef.current === "sequential") {
        const hash = id as `0x${string}`;
        const safeAddress = getConnection(config).address;
        const publicClient = getPublicClient(config, { chainId });
        confirmationRef.current?.abort();
        const controller = new AbortController();
        confirmationRef.current = controller;

        const { isSuccess, receipt } = await waitForConfirmation({
          signal: controller.signal,
          waitForExecution:
            safeThreshold !== undefined && safeAddress && publicClient
              ? (signal) =>
                  waitForSafeExecution(publicClient, {
                    safeAddress,
                    safeTxHash: hash,
                    signal,
                  })
              : undefined,
          waitForReceipt: (signal) =>
            waitForTransactionReceipt(config, { chainId, hash, signal }),
        });
        return {
          status: isSuccess ? "success" : "failure",
          txHash: receipt.transactionHash,
        };
      }

      const status = await waitForCallsStatus(config, { id, timeout: 0 });
      const txHash = status.receipts?.[0]?.transactionHash;

      if (status.status === "success" && txHash) {
        await waitForTransactionReceipt(config, { chainId, hash: txHash });
      }

      return {
        status: status.status === "success" ? "success" : "failure",
        txHash,
      };
    },
  });

  const depsRef = useRef<BatchRunnerDeps | null>(null);
  const runnerRef = useRef<BatchRunner | null>(null);

  useEffect(() => {
    depsRef.current = buildDeps();
  });

  runnerRef.current ??= new BatchRunner(() => {
    if (!depsRef.current) {
      throw new Error("Batch runner used before mount");
    }
    return depsRef.current;
  }, setSnapshot);
  const runner = runnerRef.current;

  useEffect(() => {
    runner.setPaused(!isOpen);
  }, [isOpen, runner]);

  const stopConfirmation = () => {
    confirmationRef.current?.abort();
    confirmationRef.current = null;
  };

  useEffect(
    () => () => {
      runner.reset();
      stopConfirmation();
    },
    [runner],
  );

  const completedBundles = snapshot.bundles.filter(
    (bundle) => bundle.state === TransactionState.success,
  ).length;

  useEffect(() => {
    if (completedBundles > 0 && atomicStatus === "ready") {
      refetchCapabilities();
    }
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- only a newly confirmed bundle should trigger the refetch
  }, [completedBundles]);

  const writeBatch = (
    buildRequests: () => BatchRequest[],
    maxFeePerRequest: bigint,
    mode: BatchMode = "atomic",
  ) => {
    setCalldataError(null);
    modeRef.current = mode;

    try {
      runner.start(
        buildRequests(),
        maxFeePerRequest,
        mode === "sequential"
          ? 1
          : getBundleSizeLimit(
              isQueueType(type)
                ? MAX_CALLS_PER_BUNDLE
                : MAX_PQ_REGISTRATIONS_PER_BUNDLE,
            ),
      );
    } catch (err) {
      runner.reset();
      setCalldataError(
        err instanceof Error
          ? err
          : new Error("Failed to construct the batch transaction"),
      );
    }
  };

  const matchesRequests = (requests: BatchRequest[]) => {
    const existing = snapshot.bundles
      .filter((bundle) => !bundle.isSubmitted)
      .flatMap((bundle) => bundle.requests);

    if (existing.length === 0 || existing.length !== requests.length) {
      return false;
    }

    const keys = new Set(
      existing.map((request) => `${request.pubkey}:${request.data}`),
    );
    return requests.every((request) =>
      keys.has(`${request.pubkey}:${request.data}`),
    );
  };

  const activeBundle =
    snapshot.activeIndex === null
      ? undefined
      : snapshot.bundles[snapshot.activeIndex];

  const hasTransactionInWallet =
    !!activeBundle &&
    (activeBundle.state === TransactionState.signing ||
      activeBundle.state === TransactionState.confirming ||
      activeBundle.canCheckStatus);

  const countRequests = (state: TransactionState) =>
    snapshot.bundles
      .filter((bundle) => bundle.state === state)
      .reduce((sum, bundle) => sum + bundle.requests.length, 0);

  return {
    activeIndex: snapshot.activeIndex,
    allCompleted:
      snapshot.bundles.length > 0 &&
      snapshot.bundles.every((bundle) => FINAL_STATES.includes(bundle.state)),
    atomicStatus,
    bundles: snapshot.bundles,
    calldataError,
    completedRequests: countRequests(TransactionState.success),
    contractAddress,
    hasTransactionInWallet,
    isProcessing: snapshot.isRunning && !snapshot.isAwaitingUser,
    maxFee: snapshot.maxFee,
    skippedRequests: countRequests(TransactionState.skip),
    totalRequests: snapshot.bundles.reduce(
      (sum, bundle) => sum + bundle.requests.length,
      0,
    ),
    acknowledgeFee: () => runner.respond("approveFee"),
    checkStatus: () => runner.respond("checkStatus"),
    matchesRequests,
    recheckFee: () => runner.respond("recheckFee"),
    reset: () => {
      setCalldataError(null);
      runner.reset();
      stopConfirmation();
    },
    retryBundle: (index: number) => {
      if (index === snapshot.activeIndex && snapshot.isAwaitingUser) {
        runner.respond("retry");
      } else {
        runner.retrySkipped(index);
      }
    },
    sendValidRequests: () => runner.respond("sendValid"),
    stopWaiting: () => runner.stopWaiting(),
    skipBundle: () => runner.respond("skip"),
    updateMaxFee: (maxFeePerRequest: bigint) =>
      runner.setMaxFee(maxFeePerRequest),
    writeBatch,
  };
};
