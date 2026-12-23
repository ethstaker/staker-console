// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { toHex } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { OfflineTransactionDetails, QueueType } from "@/types";
import { getRequiredFee } from "@/utils/queue";

import { OfflineProgress } from "./OfflineProgress";

const mocks = vi.hoisted(() => ({ queue: vi.fn(), submit: vi.fn() }));

vi.mock("@/utils/queueType", () => ({ getQueueByType: mocks.queue }));
vi.mock("@/hooks/useOfflineTransaction", () => ({
  useOfflineTransaction: () => ({
    reset: () => {},
    submitTransaction: mocks.submit,
  }),
}));

const BUFFER = 6n;
const LENGTH = 100n;

const queueAt = (length: bigint) => ({
  length,
  fee: getRequiredFee(length + BUFFER),
});

const offlineData: OfflineTransactionDetails = {
  signingHash: "0x02",
  transaction: {
    chainId: 560048,
    type: "eip1559",
    value: toHex(queueAt(LENGTH).fee) as unknown as bigint,
  },
  unsignedSerialized: "0x01",
};

const onFeeAccepted = vi.fn();
const onRetry = vi.fn();
let root: Root;

const button = (text: string) =>
  [...document.querySelectorAll("button")].find((b) => b.textContent === text);

const click = (text: string) => act(async () => button(text)!.click());

const renderAndSubmit = async (queueType?: QueueType) => {
  await act(async () =>
    root.render(
      <OfflineProgress
        offlineData={offlineData}
        onConfirmation={() => {}}
        onFeeAccepted={onFeeAccepted}
        onRetry={onRetry}
        queueType={queueType}
      />,
    ),
  );
  const input = document.querySelector("input")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "0xsigned");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await click("Submit Transaction");
};

describe("queue fee check when submitting an offline transaction", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.resetAllMocks();
    const container = document.body.appendChild(document.createElement("div"));
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    document.body.replaceChildren();
    vi.unstubAllGlobals();
  });

  it.each([LENGTH, LENGTH + BUFFER])(
    "submits while the signed fee still covers a queue of %s",
    async (length) => {
      mocks.queue.mockResolvedValue(queueAt(length));
      await renderAndSubmit("withdrawal");

      expect(mocks.submit).toHaveBeenCalledTimes(1);
      expect(button("Create new transaction")).toBeUndefined();
    },
  );

  it("offers a new transaction at the buffered fee once the buffer is used up", async () => {
    const queue = queueAt(LENGTH + BUFFER + 1n);
    mocks.queue.mockResolvedValue(queue);
    await renderAndSubmit("withdrawal");
    expect(mocks.submit).not.toHaveBeenCalled();

    await click("Create new transaction");
    expect(onFeeAccepted).toHaveBeenCalledWith(queue.fee);
    expect(onRetry).toHaveBeenCalledWith(queue.fee);
    expect(mocks.submit).not.toHaveBeenCalled();
  });

  it("lets the user submit anyway", async () => {
    mocks.queue.mockResolvedValue(queueAt(LENGTH * 2n));
    await renderAndSubmit("withdrawal");
    await click("Submit anyway");

    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["is unavailable", () => mocks.queue.mockResolvedValue(undefined)],
    ["fails", () => mocks.queue.mockRejectedValue(new Error("offline"))],
  ])("submits when the fee check %s", async (_, arrange) => {
    arrange();
    await renderAndSubmit("withdrawal");

    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });

  it("does not check the fee for transactions without a queue", async () => {
    await renderAndSubmit();

    expect(mocks.queue).not.toHaveBeenCalled();
    expect(mocks.submit).toHaveBeenCalledTimes(1);
  });
});
