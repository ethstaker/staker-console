// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";

import { OfflineMultiModal } from "./OfflineMultiModal";

const mocks = vi.hoisted(() => ({
  finishSubmit: () => {},
  request: {
    offlineData: {
      transaction: {},
      unsignedSerialized: "0x01",
      signingHash: "0x02",
    },
    reset: () => {},
    sendConsolidate: () => {},
    sendWithdraw: () => {},
  },
}));

vi.mock("@/utils/queueType", () => ({ getQueueByType: vi.fn() }));
vi.mock("@/hooks/useValidators", () => ({
  useValidators: () => ({ refetch: () => {} }),
}));
vi.mock("@/hooks/useWithdraw", () => ({ useWithdraw: () => mocks.request }));
vi.mock("@/hooks/useConsolidate", () => ({
  useConsolidate: () => mocks.request,
}));
vi.mock("@/hooks/useOfflineTransaction", () => ({
  useOfflineTransaction: () => ({
    reset: () => {},
    submitTransaction: () =>
      new Promise<void>((resolve) => {
        mocks.finishSubmit = resolve;
      }),
  }),
}));

const transactions = [
  { validator: { pubkey: "0xaa" }, withdrawalAmount: "1" },
  { validator: { pubkey: "0xbb" }, withdrawalAmount: "1" },
];

afterEach(() => vi.unstubAllGlobals());

it("reports a request that finishes submitting after the modal closes, once", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const onClose = vi.fn();
  const onSubmitted = vi.fn();
  const root = createRoot(document.createElement("div"));
  const render = (open: boolean) =>
    act(async () =>
      root.render(
        <MemoryRouter>
          <OfflineMultiModal
            maxFee={1n}
            onClose={onClose}
            onFeeAccepted={() => {}}
            onSubmitted={onSubmitted}
            open={open}
            title="Offline"
            transactions={transactions}
            type="withdraw"
          />
        </MemoryRouter>,
      ),
    );
  const close = () =>
    act(async () =>
      document
        .querySelector<HTMLButtonElement>("[role=dialog] button")!
        .click(),
    );

  await render(true);
  const input = document.querySelector<HTMLInputElement>(
    "[role=dialog] input",
  )!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input, "0xsigned");
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await act(async () =>
    [...document.querySelectorAll("button")]
      .find((button) => button.textContent === "Submit Transaction")!
      .click(),
  );

  await close();
  await render(false);
  expect(onSubmitted).not.toHaveBeenCalled();

  await act(async () => mocks.finishSubmit());
  expect(onSubmitted.mock.calls).toEqual([[["0xaa"]]]);

  await render(true);
  await close();
  expect(onClose).toHaveBeenCalledTimes(2);
  expect(onSubmitted).toHaveBeenCalledTimes(1);

  await act(async () => root.unmount());
});
