import { keccak256, serializeTransaction } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { TransactionState } from "@/types";

import { useOfflineTransaction } from "./useOfflineTransaction";
import { checkReceipt, useReceipt } from "./useReceipt";
import { useTransactions } from "./useTransactions";

const mocks = vi.hoisted(() => ({
  address: "0x" + "11".repeat(20),
  receipt: vi.fn(),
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
  useChainId: () => 1,
}));

vi.mock("wagmi/actions", () => ({
  getPublicClient: () => ({ sendRawTransaction: mocks.broadcast }),
}));

vi.mock("@wagmi/core", () => ({
  getPublicClient: () => ({
    waitForTransactionReceipt: mocks.receipt,
  }),
}));

vi.mock("@tanstack/react-query", () => ({
  useQuery: () => ({
    error: new Error("RPC offline"),
    isFetching: false,
    isSuccess: false,
    refetch: mocks.refetch,
  }),
}));

beforeEach(() => {
  vi.resetAllMocks();
  mocks.transactions = [];
  mocks.address = "0x" + "11".repeat(20);
});

describe("receipt recovery", () => {
  it("rechecks the original receipt without requesting another signature", () => {
    const status = useReceipt("0x01");
    expect(status.receiptHash).toBe("0x01");
    status.checkStatus();
    expect(mocks.refetch).toHaveBeenCalledOnce();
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
        await expect(result).rejects.toThrow(/cancelled or replaced/);
      }
    }

    mocks.receipt.mockResolvedValueOnce({
      transactionHash: "0x01",
      status: "reverted",
    });
    await expect(checkReceipt(1, "0x01")).rejects.toThrow(/reverted/);
  });

  it("retains the locally computed transaction hash when offline broadcast times out", async () => {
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

    mocks.broadcast.mockRejectedValue(new Error("timeout"));
    await expect(
      useOfflineTransaction().submitTransaction(signed, offlineData),
    ).rejects.toThrow(/timeout/);
    expect(mocks.setState).toHaveBeenCalledWith(keccak256(signed));
    expect(mocks.setState).toHaveBeenCalledBefore(mocks.broadcast);
    expect(mocks.broadcast).toHaveBeenCalledOnce();
  });
});
