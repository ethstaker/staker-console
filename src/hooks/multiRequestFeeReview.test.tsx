// @vitest-environment happy-dom
import { act, useEffect, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import { WaitForTransactionReceiptTimeoutError } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FinalReceiptError, Transaction, TransactionState } from "@/types";

import { useTransactions } from "./useTransactions";
import { useWithdraw } from "./useWithdraw";

const mocks = vi.hoisted(() => ({
  checkStatus: vi.fn(),
  confirms: true,
  confirmError: null as Error | null,
  queue: vi.fn(),
  send: vi.fn(),
}));

vi.mock("@/config/appkit", () => ({ config: {} }));

vi.mock("./useReceipt", () => ({
  useReceipt: (submission?: { hash: `0x${string}`; chainId: number }) => ({
    isConfirmed: !!submission?.hash && mocks.confirms,
    isPendingConfirmation: !!submission?.hash && !mocks.confirms,
    confirmError: submission?.hash ? mocks.confirmError : null,
    checkStatus:
      submission?.hash && !(mocks.confirmError instanceof FinalReceiptError)
        ? mocks.checkStatus
        : undefined,
    receiptHash: submission?.hash,
  }),
}));

vi.mock("./useSafeThreshold", () => ({ useSafeThreshold: () => undefined }));

vi.mock("wagmi", () => ({
  useConnection: () => ({ address: "0x01" }),
  usePublicClient: () => ({}),
  useConnections: () => [{ connector: { id: "injected" } }],
  useChainId: () => 1,
  useSendTransaction: () => ({
    mutate: mocks.send,
    isPending: false,
    error: null,
    isSuccess: false,
    reset: () => {},
  }),
}));

vi.mock("@/utils/queue", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/queue")>()),
  getQueue: mocks.queue,
}));

const pubkeys = ["aa", "bb", "cc"].map(
  (byte) => `0x${byte.repeat(48)}` as `0x${string}`,
);

let flow: ReturnType<typeof useTransactions<Transaction>>;
let changeMaxFee: (fee: bigint) => void;
let root: Root;

const noop = () => {};

const Harness = () => {
  const [maxFee, setMaxFee] = useState(10n);
  const { sendWithdraw, ...withdraw } = useWithdraw(maxFee);
  const transactions = useTransactions<Transaction>({
    ...withdraw,
    open: true,
    processTransaction: (tx, approvedFee) => {
      void sendWithdraw(tx.validator.pubkey, "1", approvedFee);
    },
    setExpandedValidator: noop,
  });
  const { setTransactions } = transactions;

  useEffect(() => {
    flow = transactions;
    changeMaxFee = setMaxFee;
  }, [transactions]);

  useEffect(() => {
    setTransactions(
      pubkeys.map((pubkey) => ({
        validator: { pubkey } as Transaction["validator"],
        state: TransactionState.pending,
      })),
    );
  }, [setTransactions]);

  return null;
};

const settle = () => act(() => vi.advanceTimersByTimeAsync(2000));

const states = () => flow.transactions.map((tx) => tx.state);

const sentPubkeys = () =>
  mocks.send.mock.calls.map(([tx]) => `0x${tx.data.slice(2, 98)}`);

const sentFees = () => mocks.send.mock.calls.map(([tx]) => tx.value);

describe("fee review partway through a sequential flow", () => {
  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.useFakeTimers();
    vi.resetAllMocks();
    mocks.confirms = true;
    mocks.confirmError = null;
    mocks.send.mockImplementation((_tx, { onSuccess }) =>
      onSuccess(`0x${mocks.send.mock.calls.length}`),
    );
    mocks.queue
      .mockResolvedValueOnce({ length: 0n, fee: 10n })
      .mockResolvedValue({ length: 0n, fee: 11n });
    root = createRoot(document.createElement("div"));
    await act(async () => root.render(<Harness />));
    await settle();
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("pauses for review and reports what was already submitted", () => {
    expect(states()).toEqual([
      TransactionState.success,
      TransactionState.review,
      TransactionState.pending,
    ]);
    expect(flow.submittedPubkeys).toEqual([pubkeys[0]]);
    expect(sentPubkeys()).toEqual([pubkeys[0]]);
  });

  it("applies an approved fee to one transaction without resending earlier ones", async () => {
    await act(async () => flow.handleRetry(pubkeys[1], 11n));
    await settle();

    expect(states()).toEqual([
      TransactionState.success,
      TransactionState.success,
      TransactionState.review,
    ]);
    expect(sentPubkeys()).toEqual([pubkeys[0], pubkeys[1]]);
    expect(sentFees()).toEqual([10n, 11n]);
  });

  it("applies an accepted fee to the rest of the flow", async () => {
    await act(async () => {
      changeMaxFee(11n);
      flow.handleRetry(pubkeys[1], 11n);
    });
    await settle();
    await settle();

    expect(flow.allCompleted).toBe(true);
    expect(sentPubkeys()).toEqual(pubkeys);
  });

  it("stays in review when checked again at the same fee", async () => {
    await act(async () => flow.handleRetry(pubkeys[1]));
    await settle();

    expect(states()[1]).toBe(TransactionState.review);
    expect(mocks.send).toHaveBeenCalledTimes(1);
  });

  it("continues when checked again after the fee drops", async () => {
    mocks.queue.mockResolvedValue({ length: 0n, fee: 9n });
    await act(async () => flow.handleRetry(pubkeys[1]));
    await settle();
    await settle();

    expect(flow.allCompleted).toBe(true);
    expect(sentFees()).toEqual([10n, 9n, 9n]);
  });

  it("counts a transaction as submitted while it is still confirming", async () => {
    mocks.confirms = false;
    await act(async () => flow.handleRetry(pubkeys[1], 11n));
    await settle();

    expect(states()[1]).toBe(TransactionState.confirming);
    expect(flow.submittedPubkeys).toEqual([pubkeys[0], pubkeys[1]]);
  });

  it("counts a transaction as submitted when its confirmation check fails", async () => {
    mocks.confirms = false;
    mocks.confirmError = new WaitForTransactionReceiptTimeoutError({
      hash: "0x2",
    });
    await act(async () => flow.handleRetry(pubkeys[1], 11n));
    await settle();

    expect(states()[1]).toBe(TransactionState.error);
    expect(flow.submittedPubkeys).toEqual([pubkeys[0], pubkeys[1]]);

    mocks.confirmError = null;
    await act(async () => flow.handleRetry(pubkeys[1]));
    await settle();

    expect(mocks.checkStatus).toHaveBeenCalledOnce();
    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(states()[1]).toBe(TransactionState.confirming);
    expect(flow.submittedPubkeys).toEqual([pubkeys[0], pubkeys[1]]);
  });

  it("does not count a reverted transaction as submitted", async () => {
    mocks.confirms = false;
    mocks.confirmError = new FinalReceiptError(
      "Transaction reverted on-chain.",
      "0x2",
    );
    await act(async () => flow.handleRetry(pubkeys[1], 11n));
    await settle();

    expect(states()[1]).toBe(TransactionState.error);
    expect(flow.submittedPubkeys).toEqual([pubkeys[0]]);
  });
});
