// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TransactionState } from "@/types";

import { BatchProgressModal } from "./BatchProgressModal";

const mocks = vi.hoisted(() => ({ bundles: [] as unknown[] }));

vi.mock("@/config/appkit", () => ({ config: {} }));
vi.mock("@/hooks/useBatchRequest", () => ({
  useBatchRequest: () => ({
    activeIndex: null,
    bundles: mocks.bundles,
    hasTransactionInWallet: true,
    maxFee: null,
  }),
}));
vi.mock("./BatchTransactionDetail", () => ({
  BatchTransactionDetail: () => null,
}));

const bundle = (id: string, state: TransactionState, isSubmitted: boolean) => ({
  requests: [requests[id]],
  state,
  isSubmitted,
});

const requests: Record<string, { pubkey: string; data: string }> = {
  a: { pubkey: "0xaa", data: "0x01" },
  b: { pubkey: "0xbb", data: "0x02" },
};

const onSubmitted = vi.fn();
let root: Root;

const render = (open: boolean, bundles: unknown[]) => {
  mocks.bundles = bundles;
  return act(async () =>
    root.render(
      <BatchProgressModal
        buildRequests={() => []}
        contractType="Withdrawal"
        description=""
        label="withdrawal request"
        onClose={() => {}}
        onFinish={() => {}}
        onSubmitted={onSubmitted}
        onUseSync={() => {}}
        open={open}
        requestKind="withdrawal"
        title="Withdrawal"
      />,
    ),
  );
};

describe("BatchProgressModal submitted requests", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onSubmitted.mockReset();
    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it("reports sent requests once, only after closing", async () => {
    const paused = bundle("b", TransactionState.review, false);
    const confirming = [bundle("a", TransactionState.confirming, true), paused];

    await render(true, confirming);
    expect(onSubmitted).not.toHaveBeenCalled();

    await render(false, confirming);
    expect(onSubmitted.mock.calls).toEqual([[["0xaa"]]]);

    await render(false, [bundle("a", TransactionState.success, true), paused]);
    expect(onSubmitted).toHaveBeenCalledTimes(1);
  });

  it("waits for an open wallet prompt before reporting", async () => {
    const sent = bundle("a", TransactionState.success, true);

    await render(false, [sent, bundle("b", TransactionState.signing, false)]);
    expect(onSubmitted).not.toHaveBeenCalled();

    await render(false, [sent, bundle("b", TransactionState.confirming, true)]);
    expect(onSubmitted.mock.calls).toEqual([[["0xaa", "0xbb"]]]);
  });
});
