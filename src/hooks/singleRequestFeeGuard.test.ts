import { beforeEach, describe, expect, it, vi } from "vitest";

import { useConsolidate } from "./useConsolidate";
import { useWithdraw } from "./useWithdraw";

const mocks = vi.hoisted(() => ({
  send: vi.fn(),
  setState: vi.fn(),
  queue: vi.fn(),
}));

vi.mock("react", () => ({
  useMemo: (fn: () => unknown) => fn(),
  useState: (value: unknown) => [value, mocks.setState],
}));

vi.mock("@tanstack/react-query", () => ({ useQuery: () => ({}) }));

vi.mock("@/config/appkit", () => ({
  config: {},
}));

vi.mock("wagmi", () => ({
  useConnection: () => ({ address: "0x01", connector: { id: "injected" } }),
  useChainId: () => 1,
  useSendTransaction: () => ({
    mutate: mocks.send,
    isPending: false,
    error: null,
    isSuccess: false,
    reset: vi.fn(),
  }),
}));

vi.mock("./useTransactionConfirmation", () => ({
  useTransactionConfirmation: () => ({
    checkStatus: undefined,
    confirmError: null,
    isConfirmed: false,
    isPendingConfirmation: false,
    safeThreshold: undefined,
    txHash: undefined,
  }),
}));

vi.mock("@/utils/queue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/utils/queue")>();
  return {
    ...actual,
    getQueue: mocks.queue,
  };
});

beforeEach(() => {
  vi.resetAllMocks();
});

describe("single request fee limits", () => {
  const pubkey = `0x${"ab".repeat(48)}` as const;

  it("blocks fees above the approved maximum for withdrawals and consolidations", async () => {
    mocks.queue.mockResolvedValue({ length: 1n, fee: 11n });

    await useWithdraw(10n).sendWithdraw(pubkey, "0");
    await useConsolidate(10n).sendConsolidate(pubkey, pubkey);

    expect(mocks.send).not.toHaveBeenCalled();
    expect(mocks.setState).toHaveBeenCalledWith(
      expect.objectContaining({
        message: expect.stringMatching(/is above the queue fee you approved/),
      }),
    );
  });

  it("shows both exact fees when they differ by one wei", async () => {
    const limit = 11_049_088_412_047_010n;
    mocks.queue.mockResolvedValue({ length: 0n, fee: limit + 1n });
    await useWithdraw(limit).sendWithdraw(pubkey, "0");
    await useConsolidate(limit).sendConsolidate(pubkey, pubkey);
    expect(mocks.send).not.toHaveBeenCalled();
    for (const type of ["withdrawal", "consolidation"]) {
      expect(mocks.setState).toHaveBeenCalledWith(
        expect.objectContaining({
          message: expect.stringContaining(
            `${type} queue fee (0.011049088412047011 ETH) is above the queue fee you approved (0.01104908841204701 ETH)`,
          ),
        }),
      );
    }
  });

  it("accepts a higher fee once it is approved, but nothing above it", async () => {
    mocks.queue.mockResolvedValue({ length: 0n, fee: 11n });
    await useWithdraw(10n).sendWithdraw(pubkey, "0", 11n);
    await useConsolidate(10n).sendConsolidate(pubkey, pubkey, 11n);
    expect(mocks.send).toHaveBeenCalledTimes(2);

    mocks.queue.mockResolvedValue({ length: 0n, fee: 12n });
    await useWithdraw(10n).sendWithdraw(pubkey, "0", 11n);
    await useConsolidate(10n).sendConsolidate(pubkey, pubkey, 11n);
    expect(mocks.send).toHaveBeenCalledTimes(2);
  });

  it.each([9n, 10n])(
    "sends the current fee of %s wei within a 10 wei limit",
    async (fee) => {
      mocks.queue.mockResolvedValue({ length: 0n, fee });

      await useWithdraw(10n).sendWithdraw(pubkey, "0");
      await useConsolidate(10n).sendConsolidate(pubkey, pubkey);

      expect(mocks.send).toHaveBeenCalledTimes(2);
      expect(mocks.send).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({ value: fee }),
        expect.any(Object),
      );
      expect(mocks.send).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({ value: fee }),
        expect.any(Object),
      );
    },
  );
});
