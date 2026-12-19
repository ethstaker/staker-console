import {
  BaseError,
  InsufficientFundsError,
  keccak256,
  serializeTransaction,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { FinalReceiptError, TransactionState } from "@/types";

import { useOfflineTransaction } from "./useOfflineTransaction";
import { checkReceipt, useReceipt } from "./useReceipt";
import { useTransactions } from "./useTransactions";

const mocks = vi.hoisted(() => ({
  address: "0x" + "11".repeat(20),
  receipt: vi.fn(),
  getClient: vi.fn(),
  getBroadcastClient: vi.fn(),
  useQuery: vi.fn(),
  chainId: 1,
  broadcast: vi.fn(),
  setState: vi.fn(),
  refetch: vi.fn(),
  transactions: [] as unknown[],
}));

vi.mock("react", () => ({
  useMemo: (fn: () => unknown) => fn(),
  useRef: (current: unknown) => ({ current }),
  useEffect: vi.fn(),
  useState: (value: unknown) => [
    Array.isArray(value) ? mocks.transactions : value,
    mocks.setState,
  ],
}));

vi.mock("@/config/appkit", () => ({
  config: {},
  wagmiAdapter: { wagmiConfig: {} },
}));

vi.mock("wagmi", () => ({
  useConnection: () => ({ address: mocks.address }),
  useChainId: () => mocks.chainId,
}));

vi.mock("wagmi/actions", () => ({
  getPublicClient: mocks.getBroadcastClient,
}));

vi.mock("@wagmi/core", () => ({
  getPublicClient: mocks.getClient,
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: mocks.useQuery,
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.chainId = 1;
  mocks.getClient.mockReturnValue({ waitForTransactionReceipt: mocks.receipt });
  mocks.getBroadcastClient.mockReturnValue({
    sendRawTransaction: mocks.broadcast,
  });
  mocks.useQuery.mockReturnValue({
    error: new Error("RPC offline"),
    isFetching: false,
    isSuccess: false,
    refetch: mocks.refetch,
  });
  mocks.transactions = [];
  mocks.address = "0x" + "11".repeat(20);
});

describe("receipt recovery", () => {
  it("rechecks the original receipt without requesting another signature", () => {
    const status = useReceipt({ chainId: 1, hash: "0x01" });
    expect(status.receiptHash).toBe("0x01");
    status.checkStatus?.();
    expect(mocks.refetch).toHaveBeenCalledOnce();
  });

  it("checks the submitted chain after the wallet switches to Hoodi", async () => {
    mocks.chainId = 560048;
    mocks.receipt.mockResolvedValue({
      status: "success",
      transactionHash: "0x01",
    });
    useReceipt({ chainId: 1, hash: "0x01" });
    const options = mocks.useQuery.mock.calls[0][0];
    expect(options.queryKey).toEqual(["confirmedTransaction", 1, "0x01"]);
    await options.queryFn({});
    expect(mocks.getClient).toHaveBeenCalledWith(expect.anything(), {
      chainId: 1,
    });
  });

  it("does not offer a status check for a mined failure", () => {
    const error = new FinalReceiptError(
      "Transaction reverted on-chain.",
      "0x02",
    );
    mocks.useQuery.mockReturnValue({
      error,
      isFetching: false,
      isSuccess: false,
    });
    const result = useReceipt({ chainId: 1, hash: "0x01" });
    expect(result.checkStatus).toBeUndefined();
    expect(result.receiptHash).toBe("0x02");
    expect(result.confirmError).toBe(error);
  });

  it("never resets or resends a submitted multi-request item after a receipt failure", () => {
    const pubkey = "0x12";
    const processTransaction = vi.fn();
    const reset = vi.fn();
    mocks.transactions = [
      { validator: { pubkey }, state: TransactionState.error, txHash: "0x01" },
    ];
    const controller = useTransactions({
      open: true,
      processTransaction,
      isConfirmed: false,
      checkStatus: mocks.refetch,
      confirmError: new Error("RPC offline"),
      sendError: null,
      txHash: "0x01",
      reset,
      setExpandedValidator: vi.fn(),
    });

    controller.handleRetry(pubkey);
    expect(mocks.refetch).toHaveBeenCalledOnce();
    expect(processTransaction).not.toHaveBeenCalled();
    expect(reset).not.toHaveBeenCalled();
  });

  it("accepts a speed-up (repriced) but rejects cancellations, other replacements, and reverts", async () => {
    for (const reason of ["repriced", "cancelled", "replaced"] as const) {
      mocks.receipt.mockImplementationOnce(async ({ onReplaced }) => {
        onReplaced({ reason, transaction: { hash: "0x02" } });
        return { transactionHash: "0x02", status: "success" };
      });
      const result = checkReceipt(1, "0x01");
      if (reason === "repriced") {
        await expect(result).resolves.toBe("0x02");
      } else {
        await expect(result).rejects.toBeInstanceOf(FinalReceiptError);
        await expect(result).rejects.toThrow(/cancelled or replaced/);
      }
    }

    mocks.receipt.mockResolvedValueOnce({
      transactionHash: "0x01",
      status: "reverted",
    });
    await expect(checkReceipt(1, "0x01")).rejects.toBeInstanceOf(
      FinalReceiptError,
    );
  });

  const signOffline = async () => {
    const account = privateKeyToAccount(generatePrivateKey());
    mocks.address = account.address;
    const transaction = {
      type: "eip1559",
      chainId: 1,
      nonce: 1,
      gas: 21000n,
      value: 10n,
      to: account.address,
      maxPriorityFeePerGas: 1n,
      maxFeePerGas: 2n,
    } as const;
    const unsignedSerialized = serializeTransaction(transaction);
    const offlineData = {
      transaction,
      unsignedSerialized,
      signingHash: keccak256(unsignedSerialized),
    };
    const signed = await account.signTransaction(transaction);

    return { signed, offlineData };
  };

  it.each([
    new Error("timeout"),
    new BaseError("RPC error", { details: "already known" }),
    new BaseError("RPC error", { details: "nonce too low" }),
  ])(
    "retains the signed hash for ambiguous broadcast errors (%s)",
    async (error) => {
      const { signed, offlineData } = await signOffline();
      mocks.chainId = 560048;
      mocks.broadcast.mockRejectedValue(error);
      await expect(
        useOfflineTransaction().submitTransaction(signed, offlineData),
      ).rejects.toBe(error);
      expect(mocks.getBroadcastClient).toHaveBeenCalledWith(expect.anything(), {
        chainId: 1,
      });
      expect(mocks.setState).toHaveBeenLastCalledWith({
        hash: keccak256(signed),
        chainId: 1,
      });
      expect(mocks.setState).toHaveBeenCalledBefore(mocks.broadcast);
      expect(mocks.broadcast).toHaveBeenCalledOnce();
    },
  );

  it.each([
    new InsufficientFundsError(),
    new BaseError("RPC error", {
      details: "insufficient funds for gas * price + value",
    }),
    new BaseError("RPC error", { details: "intrinsic gas too low" }),
  ])(
    "returns to the signed input on definitive rejection (%s)",
    async (error) => {
      const { signed, offlineData } = await signOffline();
      mocks.broadcast.mockRejectedValue(error);
      await expect(
        useOfflineTransaction().submitTransaction(signed, offlineData),
      ).rejects.toBe(error);
      expect(mocks.setState).toHaveBeenLastCalledWith(undefined);
      expect(mocks.broadcast).toHaveBeenCalledOnce();
    },
  );
});
