import {
  Address,
  BaseError,
  Hash,
  HttpRequestError,
  LimitExceededRpcError,
  numberToHex,
  parseAbi,
  PublicClient,
  TimeoutError,
  toEventSelector,
  TransactionReceipt,
} from "viem";

const safeAbi = parseAbi([
  "function getThreshold() view returns (uint256)",
  "function getOwners() view returns (address[])",
]);

export const EXECUTION_SUCCESS_TOPIC = toEventSelector(
  "ExecutionSuccess(bytes32,uint256)",
);
export const EXECUTION_FAILURE_TOPIC = toEventSelector(
  "ExecutionFailure(bytes32,uint256)",
);

const LOOKBACK_BLOCKS = 50n;
const OVERLAP_BLOCKS = 10n;
const MAX_BLOCK_RANGE = 500n;
const POLLING_INTERVAL_MS = 6_000;

interface ExecutionLog {
  data: string;
  topics: readonly string[];
  transactionHash: Hash | null;
}

export interface SafeExecution {
  isSuccess: boolean;
  receipt: TransactionReceipt;
}

const isConnectionError = (error: unknown) =>
  error instanceof BaseError &&
  !!error.walk(
    (inner) =>
      inner instanceof HttpRequestError ||
      inner instanceof TimeoutError ||
      inner instanceof LimitExceededRpcError,
  );

export const getSafeThreshold = async (
  client: Pick<PublicClient, "readContract">,
  address: Address,
): Promise<number | null> => {
  try {
    const [threshold, owners] = await Promise.all([
      client.readContract({
        abi: safeAbi,
        address,
        functionName: "getThreshold",
      }),
      client.readContract({ abi: safeAbi, address, functionName: "getOwners" }),
    ]);

    return threshold >= 1n && BigInt(owners.length) >= threshold
      ? Number(threshold)
      : null;
  } catch (error) {
    if (isConnectionError(error)) {
      throw error;
    }
    return null;
  }
};

export const findExecutionLog = <T extends ExecutionLog>(
  logs: T[],
  safeTxHash: Hash,
): T | undefined =>
  logs.find((log) => {
    const loggedHash = log.topics[1] ?? log.data.slice(0, 66);
    return loggedHash.toLowerCase() === safeTxHash.toLowerCase();
  });

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const finish = () => {
      clearTimeout(timeoutId);
      signal.removeEventListener("abort", finish);
      resolve();
    };
    const timeoutId = setTimeout(finish, ms);
    signal.addEventListener("abort", finish);
  });

export const waitForSafeExecution = async (
  client: Pick<
    PublicClient,
    "getBlockNumber" | "getTransactionReceipt" | "request"
  >,
  {
    safeAddress,
    safeTxHash,
    signal,
  }: { safeAddress: Address; safeTxHash: Hash; signal: AbortSignal },
): Promise<SafeExecution | undefined> => {
  let nextBlock: bigint | undefined;

  while (!signal.aborted) {
    try {
      const latest = await client.getBlockNumber({ cacheTime: 0 });
      nextBlock ??= latest > LOOKBACK_BLOCKS ? latest - LOOKBACK_BLOCKS : 0n;

      while (nextBlock <= latest && !signal.aborted) {
        const rangeEnd: bigint = nextBlock + MAX_BLOCK_RANGE - 1n;
        const toBlock = rangeEnd < latest ? rangeEnd : latest;
        const logs = await client.request({
          method: "eth_getLogs",
          params: [
            {
              address: safeAddress,
              fromBlock: numberToHex(nextBlock),
              toBlock: numberToHex(toBlock),
              topics: [[EXECUTION_SUCCESS_TOPIC, EXECUTION_FAILURE_TOPIC]],
            },
          ],
        });
        const log = findExecutionLog(logs, safeTxHash);

        if (log?.transactionHash) {
          const receipt = await client.getTransactionReceipt({
            hash: log.transactionHash,
          });
          return {
            isSuccess: log.topics[0] === EXECUTION_SUCCESS_TOPIC,
            receipt,
          };
        }

        nextBlock = toBlock + 1n;
      }

      nextBlock = latest > OVERLAP_BLOCKS ? latest - OVERLAP_BLOCKS : 0n;
    } catch (error) {
      console.error(error);
    }

    await wait(POLLING_INTERVAL_MS, signal);
  }

  return undefined;
};

export const waitForConfirmation = async ({
  signal,
  waitForExecution,
  waitForReceipt,
}: {
  signal: AbortSignal;
  waitForExecution?: (
    signal: AbortSignal,
  ) => Promise<SafeExecution | undefined>;
  waitForReceipt: (signal: AbortSignal) => Promise<TransactionReceipt>;
}): Promise<SafeExecution> => {
  const controller = new AbortController();
  const waitSignal = AbortSignal.any([signal, controller.signal]);
  const receipt = waitForReceipt(waitSignal).then((result) => ({
    isSuccess: result.status === "success",
    receipt: result,
  }));

  try {
    if (!waitForExecution) {
      return await receipt;
    }
    return (
      (await Promise.race([receipt, waitForExecution(waitSignal)])) ??
      (await receipt)
    );
  } finally {
    controller.abort();
  }
};

export const getSafeWaitingMessage = (threshold: number): string =>
  threshold > 1
    ? `Waiting for your Safe to execute this transaction. It needs ${threshold} signatures first.`
    : "Waiting for your Safe to execute this transaction.";
