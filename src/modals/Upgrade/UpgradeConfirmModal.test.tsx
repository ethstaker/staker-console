// @vitest-environment happy-dom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { UpgradeConfirmModal } from "./UpgradeConfirmModal";

vi.mock("wagmi", () => ({ useChainId: () => 1 }));

vi.mock("@/utils/queueType", () => ({
  getQueueByType: async () => ({ length: 0n, fee: 10n }),
}));

const onConfirm = vi.fn();
const client = new QueryClient();
let root: Root;

const render = (open: boolean) =>
  act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <UpgradeConfirmModal
          open={open}
          onClose={() => {}}
          onConfirm={onConfirm}
          validators={[]}
        />
      </QueryClientProvider>,
    ),
  );

const wait = (ms: number) =>
  act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const signButton = () =>
  [...document.querySelectorAll("button")].find(
    (button) => button.textContent === "Sign",
  )!;

const acknowledge = () =>
  act(async () =>
    document
      .querySelector<HTMLInputElement>("[role=dialog] input[type=checkbox]")!
      .click(),
  );

describe("UpgradeConfirmModal", () => {
  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onConfirm.mockReset();
    root = createRoot(document.createElement("div"));
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  });

  it.each([0, 600])(
    "can be signed when reopened %s ms after closing",
    async (delay) => {
      await render(true);
      await wait(50);
      await render(false);
      await wait(delay);
      await render(true);
      await wait(50);

      expect(signButton().disabled).toBe(true);
      await acknowledge();
      expect(signButton().disabled).toBe(false);

      await act(async () => signButton().click());
      expect(onConfirm).toHaveBeenCalledWith(10n);
    },
  );
});
