import {
  ContractFunctionZeroDataError,
  Hash,
  HttpRequestError,
  PublicClient,
  TransactionReceipt,
} from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  EXECUTION_FAILURE_TOPIC,
  EXECUTION_SUCCESS_TOPIC,
  findExecutionLog,
  getSafeThreshold,
  getSafeWaitingMessage,
  waitForConfirmation,
  waitForSafeExecution,
} from ".";

const safeAddress = `0x${"5a".repeat(20)}` as const;
const safeTxHash: Hash = `0x${"ab".repeat(32)}`;
const otherHash: Hash = `0x${"cd".repeat(32)}`;
const transactionHash: Hash = `0x${"ef".repeat(32)}`;
const payment = "00".repeat(32);

const indexedLog = (hash: Hash, topic = EXECUTION_SUCCESS_TOPIC) => ({
  data: `0x${payment}`,
  topics: [topic, hash],
  transactionHash,
});

const unindexedLog = (hash: Hash, topic = EXECUTION_SUCCESS_TOPIC) => ({
  data: `${hash}${payment}`,
  topics: [topic],
  transactionHash,
});

describe("getSafeThreshold", () => {
  const readClient = (read: (name: string) => unknown) =>
    ({
      readContract: async ({ functionName }: { functionName: string }) =>
        read(functionName),
    }) as unknown as PublicClient;

  it("returns the threshold of a Safe", async () => {
    const client = readClient((name) =>
      name === "getThreshold" ? 2n : ["0x1", "0x2"],
    );
    expect(await getSafeThreshold(client, safeAddress)).toBe(2);
  });

  it("returns null for an address without code", async () => {
    const client = readClient((functionName) => {
      throw new ContractFunctionZeroDataError({ functionName });
    });
    expect(await getSafeThreshold(client, safeAddress)).toBeNull();
  });

  it("returns null when the owners do not fit the threshold", async () => {
    const client = readClient((name) => (name === "getThreshold" ? 2n : []));
    expect(await getSafeThreshold(client, safeAddress)).toBeNull();
  });

  it("throws on a connection error, so the check can be retried", async () => {
    const client = readClient(() => {
      throw new HttpRequestError({ url: "http://localhost" });
    });
    await expect(getSafeThreshold(client, safeAddress)).rejects.toThrow();
  });
});

describe("findExecutionLog", () => {
  it.each([
    ["indexed", indexedLog],
    ["unindexed", unindexedLog],
  ])("matches the Safe transaction hash in an %s event", (_, makeLog) => {
    const match = makeLog(safeTxHash);
    expect(findExecutionLog([makeLog(otherHash), match], safeTxHash)).toBe(
      match,
    );
    expect(findExecutionLog([makeLog(otherHash)], safeTxHash)).toBeUndefined();
  });
});

describe("waitForSafeExecution", () => {
  const receipt = { status: "success", transactionHash };
  let request: ReturnType<typeof vi.fn>;
  let blockNumber: bigint;

  const start = (signal = new AbortController().signal) =>
    waitForSafeExecution(
      {
        getBlockNumber: async () => blockNumber,
        getTransactionReceipt: async () => receipt,
        request,
      } as unknown as PublicClient,
      { safeAddress, safeTxHash, signal },
    );

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    request = vi.fn().mockResolvedValue([]);
    blockNumber = 1000n;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("keeps checking until the Safe executes, and returns the real receipt", async () => {
    request
      .mockResolvedValueOnce([indexedLog(otherHash)])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([indexedLog(safeTxHash)]);
    const result = start();
    await vi.advanceTimersByTimeAsync(12_000);

    expect(await result).toEqual({ isSuccess: true, receipt });
    expect(request).toHaveBeenCalledTimes(3);
    expect(request.mock.calls[0][0].params[0].address).toBe(safeAddress);
  });

  it("reports a failed execution", async () => {
    request.mockResolvedValue([
      unindexedLog(safeTxHash, EXECUTION_FAILURE_TOPIC),
    ]);
    expect(await start()).toEqual({ isSuccess: false, receipt });
  });

  it("recovers from an RPC error", async () => {
    request
      .mockRejectedValueOnce(new Error("rate limited"))
      .mockResolvedValueOnce([indexedLog(safeTxHash)]);
    const result = start();
    await vi.advanceTimersByTimeAsync(6_000);

    expect(await result).toEqual({ isSuccess: true, receipt });
  });

  it("splits a long gap into limited block ranges", async () => {
    const controller = new AbortController();
    const result = start(controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    request.mockClear();
    blockNumber = 2200n;
    await vi.advanceTimersByTimeAsync(6_000);
    controller.abort();
    await result;

    const ranges = request.mock.calls.map(([{ params }]) => [
      Number(params[0].fromBlock),
      Number(params[0].toBlock),
    ]);
    expect(ranges).toEqual([
      [990, 1489],
      [1490, 1989],
      [1990, 2200],
    ]);
  });

  it("stops when aborted", async () => {
    const controller = new AbortController();
    const result = start(controller.signal);
    await vi.advanceTimersByTimeAsync(0);
    controller.abort();

    expect(await result).toBeUndefined();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe("waitForConfirmation", () => {
  const receipt = { status: "success", transactionHash } as TransactionReceipt;
  const never = (signal: AbortSignal) =>
    new Promise<never>((_, reject) =>
      signal.addEventListener("abort", () => reject(new Error("aborted"))),
    );

  it("uses the Safe execution when the returned hash never lands", async () => {
    const waitForReceipt = vi.fn(never);
    const result = await waitForConfirmation({
      signal: new AbortController().signal,
      waitForExecution: async () => ({ isSuccess: false, receipt }),
      waitForReceipt,
    });

    expect(result).toEqual({ isSuccess: false, receipt });
    expect(waitForReceipt.mock.calls[0][0].aborted).toBe(true);
  });

  it("uses the receipt when the Safe returned a real transaction", async () => {
    const waitForExecution = vi.fn(never);
    const result = await waitForConfirmation({
      signal: new AbortController().signal,
      waitForExecution,
      waitForReceipt: async () => receipt,
    });

    expect(result).toEqual({ isSuccess: true, receipt });
    expect(waitForExecution.mock.calls[0][0].aborted).toBe(true);
  });

  it("only waits for the receipt with a regular wallet", async () => {
    expect(
      await waitForConfirmation({
        signal: new AbortController().signal,
        waitForReceipt: async () => receipt,
      }),
    ).toEqual({ isSuccess: true, receipt });
  });

  it("stops both checks when cancelled", async () => {
    const controller = new AbortController();
    const result = waitForConfirmation({
      signal: controller.signal,
      waitForExecution: never,
      waitForReceipt: never,
    });
    controller.abort();

    await expect(result).rejects.toThrow("aborted");
  });
});

describe("getSafeWaitingMessage", () => {
  it("only mentions signatures when more than one is needed", () => {
    expect(getSafeWaitingMessage(2)).toContain("2 signatures");
    expect(getSafeWaitingMessage(1)).not.toContain("signature");
  });
});
