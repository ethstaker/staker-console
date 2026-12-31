// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { Credentials, Validator, ValidatorStatus } from "@/types/validator";

import { PqConsolidationTargetSelect } from "./PqConsolidationTargetSelect";

vi.mock("@/hooks/useValidator", () => ({
  useValidator: () => ({ data: undefined, isFetching: false }),
}));

const pubkey = (byte: string) => `0x${byte.repeat(48)}` as `0x${string}`;
const source = pubkey("a1");

const makeValidators = (totalBalance: number): Validator[] =>
  [
    { index: "111", byte: "b2" },
    { index: "222", byte: "c3" },
  ].map(({ index, byte }) => ({
    index,
    pubkey: pubkey(byte),
    credentials: Credentials.compounding,
    withdrawalAddress: "0x1111111111111111111111111111111111111111",
    totalBalance,
    effectiveBalance: 32,
    activationEpoch: 1,
    pendingDepositChange: 0,
    pendingWithdrawalChange: 0,
    status: ValidatorStatus.active_ongoing,
  }));

let container: HTMLDivElement;
let root: Root;
let setTarget: (value: string) => void;

const Harness = ({
  validators,
  sourceStatus,
}: {
  validators: Validator[];
  sourceStatus: ValidatorStatus;
}) => {
  const [value, setValue] = useState<string>(() => pubkey("b2"));
  setTarget = setValue;
  return (
    <PqConsolidationTargetSelect
      sourcePubkey={source}
      sourceStatus={sourceStatus}
      value={value}
      ownValidators={validators}
      consolidatingPubkeys={new Set()}
      registeringPubkeys={new Set()}
      onChange={setValue}
    />
  );
};

const render = (
  balance: number,
  sourceStatus = ValidatorStatus.active_ongoing,
) =>
  act(async () =>
    root.render(
      <Harness
        validators={makeValidators(balance)}
        sourceStatus={sourceStatus}
      />,
    ),
  );

const warningText = () =>
  [...container.querySelectorAll("span[aria-label]")]
    .map((el) => el.getAttribute("aria-label"))
    .join(" ");

const input = () => container.querySelector("input")!;

const type = (value: string) =>
  act(async () => {
    input().focus();
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )!.set!.call(input(), value);
    input().dispatchEvent(new Event("input", { bubbles: true }));
  });

const pressKey = (key: string) =>
  act(async () => {
    input().dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }));
  });

beforeEach(async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
  await render(32);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("shows the selected target", () => {
  expect(input().value).toMatch(/^111 /);
});

it("keeps typed text when validator data refreshes", async () => {
  await type("0xc3");
  await render(33);
  expect(input().value).toBe("0xc3");
});

it("keeps typed text on a refresh after picking another target", async () => {
  await type("222");
  await pressKey("ArrowDown");
  await pressKey("Enter");
  expect(input().value).toMatch(/^222 /);

  await type("0xb2");
  await render(33);
  expect(input().value).toBe("0xb2");
});

it("updates the text when the target changes or is cleared", async () => {
  await act(async () => setTarget(pubkey("c3")));
  expect(input().value).toMatch(/^222 /);
  await act(async () => setTarget(""));
  expect(input().value).toBe("");
});

it("restores the selected target on blur", async () => {
  await type("0xc3");
  await act(async () => input().blur());
  expect(input().value).toMatch(/^111 /);
});

it("warns when the consolidating validator is not active yet", async () => {
  const warning = "This validator is not active yet.";
  expect(warningText()).not.toContain(warning);

  await render(32, ValidatorStatus.pending_queued);
  expect(warningText()).toContain(warning);
  expect(warningText()).toContain("Validator 111 is not registering");

  await act(async () => setTarget(""));
  expect(warningText()).toContain(warning);
});
