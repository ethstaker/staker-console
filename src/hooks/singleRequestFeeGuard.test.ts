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

vi.mock("@/config/appkit", () => ({
  config: {},
}));

vi.mock("wagmi", () => ({
  useConnections: () => [{ connector: { id: "injected" } }],
  useChainId: () => 1,
  useSendTransaction: () => ({
    mutate: mocks.send,
    isPending: false,
    error: null,
    isSuccess: false,
    reset: vi.fn(),
  }),
  useWaitForTransactionReceipt: () => ({
    data: undefined,
    isPending: false,
    isSuccess: false,
    error: null,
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
        message: expect.stringMatching(/exceeds your approved maximum/),
      }),
    );
  });

  it("allows fees at or below the approved maximum", async () => {
    mocks.queue.mockResolvedValue({ length: 0n, fee: 10n });

    await useWithdraw(10n).sendWithdraw(pubkey, "0");
    await useConsolidate(10n).sendConsolidate(pubkey, pubkey);

    expect(mocks.send).toHaveBeenCalledTimes(2);
    expect(mocks.send).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({ value: 10n }),
      expect.any(Object),
    );
    expect(mocks.send).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ value: 10n }),
      expect.any(Object),
    );
  });
});
