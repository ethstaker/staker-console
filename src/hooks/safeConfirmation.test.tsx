// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, useEffect } from "react";
import { createRoot, Root } from "react-dom/client";
import { WaitForTransactionReceiptTimeoutError } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FinalReceiptError } from "@/types";
import { EXECUTION_FAILURE_TOPIC, EXECUTION_SUCCESS_TOPIC } from "@/utils/safe";

import { useWithdraw } from "./useWithdraw";

const safe = `0x${"ab".repeat(20)}`;
const other = `0x${"cd".repeat(20)}`;
const hash = `0x${"11".repeat(32)}` as const;
const minedHash = `0x${"22".repeat(32)}` as const;

const mocks = vi.hoisted(() => ({
  address: "",
  send: vi.fn(),
  client: {
    readContract: vi.fn(),
    waitForTransactionReceipt: vi.fn(),
    getBlockNumber: vi.fn(),
    request: vi.fn(),
    getTransactionReceipt: vi.fn(),
  },
}));

vi.mock("@/config/appkit", () => ({ config: {} }));
vi.mock("@wagmi/core", () => ({ getPublicClient: () => mocks.client }));
vi.mock("wagmi", () => ({
  useChainId: () => 1,
  useConnection: () => ({
    address: mocks.address,
    connector: { id: "injected" },
  }),
  usePublicClient: () => mocks.client,
  useSendTransaction: () => ({ mutate: mocks.send }),
}));
vi.mock("@/utils/queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/queue")>()),
  getQueue: async () => ({ length: 0n, fee: 1n }),
}));

let root: Root;
let client: QueryClient;
let withdrawal: ReturnType<typeof useWithdraw>;
function Harness() {
  const result = useWithdraw(1n);
  useEffect(() => {
    withdrawal = result;
  });
  return null;
}

const render = () =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Harness />
      </QueryClientProvider>,
    ),
  );
const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const submit = async () => {
  await act(async () => withdrawal.sendWithdraw(`0x${"ee".repeat(48)}`, "1"));
  await advance(10);
};

describe("Safe withdrawal confirmation", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    vi.resetAllMocks();
    mocks.address = safe;
    mocks.send.mockImplementation((_tx, { onSuccess }) => onSuccess(hash));
    mocks.client.readContract.mockImplementation(async ({ functionName }) =>
      functionName === "getThreshold" ? 2n : [safe, other],
    );
    mocks.client.getBlockNumber.mockResolvedValue(1000n);
    mocks.client.request.mockResolvedValue([]);
    mocks.client.waitForTransactionReceipt.mockImplementation(
      ({ timeout = 180_000, signal }) =>
        new Promise((_, reject) => {
          if (!timeout) return;
          const timer = setTimeout(
            () => reject(new WaitForTransactionReceiptTimeoutError({ hash })),
            timeout,
          );
          signal.addEventListener("abort", () => clearTimeout(timer), {
            once: true,
          });
        }),
    );
    root = createRoot(document.createElement("div"));
    client = new QueryClient();
    await render();
    await advance(10);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("treats an ExecutionFailure from the submitting Safe as final despite outer success", async () => {
    mocks.client.waitForTransactionReceipt.mockResolvedValue({
      status: "success",
      transactionHash: hash,
      logs: [
        { address: safe.toUpperCase(), topics: [EXECUTION_FAILURE_TOPIC] },
      ],
    });
    await submit();
    expect(withdrawal.isConfirmed).toBe(false);
    expect(withdrawal.confirmError).toBeInstanceOf(FinalReceiptError);
    expect(withdrawal.txHash).toBe(hash);
    expect(withdrawal.checkStatus).toBeUndefined();
  });

  it("ignores a failure event from another address", async () => {
    mocks.client.waitForTransactionReceipt.mockResolvedValue({
      status: "success",
      transactionHash: hash,
      logs: [{ address: other, topics: [EXECUTION_FAILURE_TOPIC] }],
    });
    await submit();
    expect(withdrawal.isConfirmed).toBe(true);
  });

  it("keeps watching past the normal receipt timeout until the Safe executes", async () => {
    await submit();
    await advance(181_000);
    expect(withdrawal.confirmError).toBeNull();
    expect(withdrawal.safeThreshold).toBe(2);
    mocks.client.request.mockResolvedValue([
      {
        address: safe,
        topics: [EXECUTION_SUCCESS_TOPIC, hash],
        transactionHash: minedHash,
      },
    ]);
    mocks.client.getTransactionReceipt.mockResolvedValue({
      status: "success",
      transactionHash: minedHash,
    });
    await advance(6_000);
    expect(withdrawal.isConfirmed).toBe(true);
    expect(withdrawal.txHash).toBe(minedHash);
    expect(mocks.send).toHaveBeenCalledOnce();
  });

  it("retains timeout recovery for an ordinary wallet", async () => {
    mocks.address = other;
    mocks.client.readContract.mockResolvedValue(null);
    await render();
    await advance(10);
    await submit();
    await advance(181_000);
    expect(withdrawal.confirmError).toBeInstanceOf(
      WaitForTransactionReceiptTimeoutError,
    );
    expect(withdrawal.checkStatus).toBeTypeOf("function");
    expect(mocks.client.request).not.toHaveBeenCalled();
  });

  it("keeps the sender when the wallet changes before returning the hash", async () => {
    mocks.send.mockImplementation(() => {});
    await submit();
    const [request, callbacks] = mocks.send.mock.calls[0];
    expect(request.account).toBe(safe);
    mocks.address = other;
    await render();
    await act(async () => callbacks.onSuccess(hash));
    await advance(10);
    expect(mocks.client.request.mock.calls[0][0].params[0].address).toBe(safe);
  });

  it("keeps the threshold and log filter on the original Safe across account switches", async () => {
    await submit();
    mocks.address = other;
    await render();
    await advance(6_000);
    expect(mocks.client.request.mock.calls.at(-1)?.[0].params[0].address).toBe(
      safe,
    );
    expect(
      mocks.client.readContract.mock.calls.every(
        ([call]) => call.address === safe,
      ),
    ).toBe(true);
    expect(mocks.send).toHaveBeenCalledOnce();
  });
});
