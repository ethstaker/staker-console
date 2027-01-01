// @vitest-environment happy-dom
import { act, useEffect } from "react";
import { createRoot, Root } from "react-dom/client";
import { Hash } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { FinalReceiptError, SubmittedTransaction } from "@/types";
import { SafeExecution } from "@/utils/safe";

import { useTransactionConfirmation } from "./useTransactionConfirmation";

const mocks = vi.hoisted(() => ({
  chainId: 1,
  checkStatus: vi.fn(),
  client: {},
  getPublicClient: vi.fn(),
  receipt: {
    confirmError: null as Error | null,
    isConfirmed: false,
    isPendingConfirmation: true,
    receiptHash: undefined as Hash | undefined,
  },
  threshold: undefined as number | undefined,
  useReceipt: vi.fn(),
  useSafeThreshold: vi.fn(),
  waitForSafeExecution: vi.fn(),
}));

vi.mock("wagmi", () => ({
  useChainId: () => mocks.chainId,
  usePublicClient: (args: unknown) => {
    mocks.getPublicClient(args);
    return mocks.client;
  },
}));

vi.mock("./useReceipt", () => ({
  useReceipt: (submission?: SubmittedTransaction) => {
    mocks.useReceipt(submission);
    return {
      checkStatus:
        submission?.hash &&
        !(mocks.receipt.confirmError instanceof FinalReceiptError)
          ? mocks.checkStatus
          : undefined,
      confirmError: submission?.hash ? mocks.receipt.confirmError : null,
      isConfirmed: !!submission?.hash && mocks.receipt.isConfirmed,
      isPendingConfirmation:
        !!submission?.hash && mocks.receipt.isPendingConfirmation,
      receiptHash: submission?.hash
        ? (mocks.receipt.receiptHash ?? submission.hash)
        : undefined,
    };
  },
}));

vi.mock("./useSafeThreshold", () => ({
  useSafeThreshold: (chainId?: number, address?: string) => {
    mocks.useSafeThreshold(chainId, address);
    return mocks.threshold;
  },
}));

vi.mock("@/utils/safe", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/utils/safe")>()),
  waitForSafeExecution: mocks.waitForSafeExecution,
}));

const address = "0x5afe";
const hash: Hash = `0x${"ab".repeat(32)}`;
const transactionHash: Hash = `0x${"ef".repeat(32)}`;

let confirmation: ReturnType<typeof useTransactionConfirmation>;
let finish: (execution: SafeExecution) => void;
let root: Root;

const Harness = ({ submission }: { submission?: SubmittedTransaction }) => {
  const result = useTransactionConfirmation(submission);
  useEffect(() => {
    confirmation = result;
  });
  return null;
};

const render = (submission?: SubmittedTransaction) =>
  act(async () => root.render(<Harness submission={submission} />));

const execute = (isSuccess: boolean) =>
  act(async () =>
    finish({
      isSuccess,
      receipt: { status: "success", transactionHash },
    } as SafeExecution),
  );

describe("useTransactionConfirmation", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    mocks.chainId = 1;
    mocks.threshold = undefined;
    mocks.receipt = {
      confirmError: null,
      isConfirmed: false,
      isPendingConfirmation: true,
      receiptHash: undefined,
    };
    mocks.checkStatus.mockReset();
    mocks.getPublicClient.mockReset();
    mocks.useReceipt.mockReset();
    mocks.useSafeThreshold.mockReset();
    mocks.waitForSafeExecution.mockReset().mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("leaves a regular wallet to the normal receipt check", async () => {
    await render({ address, chainId: 1, hash });
    expect(mocks.waitForSafeExecution).not.toHaveBeenCalled();
    expect(confirmation.safeThreshold).toBeUndefined();

    mocks.receipt = {
      confirmError: null,
      isConfirmed: true,
      isPendingConfirmation: false,
      receiptHash: hash,
    };
    await render({ address, chainId: 1, hash });
    expect(confirmation).toMatchObject({
      confirmError: null,
      isConfirmed: true,
      txHash: hash,
    });
  });

  it("waits for a Safe to execute, then reports the real transaction", async () => {
    mocks.threshold = 2;
    await render({ address, chainId: 1, hash });
    expect(confirmation).toMatchObject({
      isConfirmed: false,
      safeThreshold: 2,
    });

    await execute(true);
    expect(confirmation).toMatchObject({
      checkStatus: undefined,
      confirmError: null,
      isConfirmed: true,
      safeThreshold: undefined,
      txHash: transactionHash,
    });
    expect(mocks.useReceipt).toHaveBeenLastCalledWith(undefined);
  });

  it("reports a final error when the request inside the Safe transaction fails", async () => {
    mocks.threshold = 2;
    await render({ address, chainId: 1, hash });
    await execute(false);

    expect(confirmation.isConfirmed).toBe(false);
    expect(confirmation.checkStatus).toBeUndefined();
    expect(confirmation.confirmError).toBeInstanceOf(FinalReceiptError);
    expect(confirmation.confirmError?.message).toContain("failed");
    expect(confirmation.txHash).toBe(transactionHash);
  });

  it("stops watching once the normal check finds the transaction", async () => {
    mocks.threshold = 1;
    await render({ address, chainId: 1, hash });
    const { signal } = mocks.waitForSafeExecution.mock.calls[0][1];
    mocks.receipt = {
      confirmError: null,
      isConfirmed: true,
      isPendingConfirmation: false,
      receiptHash: hash,
    };
    await render({ address, chainId: 1, hash });

    expect(signal.aborted).toBe(true);
    expect(confirmation).toMatchObject({ isConfirmed: true, txHash: hash });
  });

  it("does not carry a result over to the next transaction", async () => {
    mocks.threshold = 2;
    await render({ address, chainId: 1, hash });
    await execute(true);
    await render(undefined);
    expect(confirmation.isConfirmed).toBe(false);

    await render({ address, chainId: 1, hash: `0x${"12".repeat(32)}` });
    expect(confirmation).toMatchObject({
      isConfirmed: false,
      safeThreshold: 2,
    });
  });

  it("watches the submitting chain if the wallet switches networks", async () => {
    mocks.chainId = 560048;
    mocks.threshold = 2;
    await render({ address, chainId: 1, hash });

    expect(mocks.getPublicClient).toHaveBeenCalledWith({ chainId: 1 });
    expect(mocks.useSafeThreshold).toHaveBeenCalledWith(1, address);
  });

  it("exposes checkStatus on a transient error and restarts Safe watching when cleared", async () => {
    mocks.threshold = 2;
    await render({ address, chainId: 1, hash });
    expect(mocks.waitForSafeExecution).toHaveBeenCalledTimes(1);

    mocks.receipt = {
      confirmError: new Error("RPC offline"),
      isConfirmed: false,
      isPendingConfirmation: false,
      receiptHash: hash,
    };
    await render({ address, chainId: 1, hash });
    expect(confirmation.checkStatus).toBe(mocks.checkStatus);
    expect(confirmation.safeThreshold).toBeUndefined();

    mocks.receipt = {
      confirmError: null,
      isConfirmed: false,
      isPendingConfirmation: true,
      receiptHash: hash,
    };
    await render({ address, chainId: 1, hash });
    expect(mocks.waitForSafeExecution).toHaveBeenCalledTimes(2);
    expect(confirmation.safeThreshold).toBe(2);
  });
});
