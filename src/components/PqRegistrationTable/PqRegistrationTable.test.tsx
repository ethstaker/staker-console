// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { Credentials } from "@/types/validator";
import { createDraft, PqEntryDraft } from "@/utils/pqRegistration";

import { PqRegistrationTable } from "./PqRegistrationTable";

vi.mock("@/config/appkit", () => ({ config: {} }));
const chain = vi.hoisted(() => ({ id: 1 }));
vi.mock("wagmi", () => ({ useChainId: () => chain.id }));

const pubkey = (byte: string) => `0x${byte.repeat(48)}` as `0x${string}`;
const row = (index: string, byte: string, effectiveBalance = 32) => ({
  index,
  pubkey: pubkey(byte),
  balance: effectiveBalance,
  effectiveBalance,
  credentials: Credentials.execution,
});
const rows = [row("111", "a1"), row("222", "b2"), row("223", "c3", 16)];

describe("PqRegistrationTable header checkbox", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onToggleAll = vi.fn();

  const render = (drafts: Record<string, PqEntryDraft>) =>
    act(async () =>
      root.render(
        <PqRegistrationTable
          role="validator"
          rows={rows}
          ownValidators={[]}
          drafts={drafts}
          onToggle={vi.fn()}
          onToggleAll={onToggleAll}
          onChange={vi.fn()}
        />,
      ),
    );

  const header = () =>
    container.querySelector<HTMLInputElement>("thead input[type=checkbox]")!;

  const filter = (value: string) =>
    act(async () => {
      const input = container.querySelector<HTMLInputElement>(
        "input[placeholder^='Filter your validators']",
      )!;
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        "value",
      )!.set!.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onToggleAll.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("selects every selectable row without a filter", async () => {
    await render({});
    await act(async () => header().click());
    expect(onToggleAll).toHaveBeenCalledWith(
      [pubkey("a1"), pubkey("b2")],
      true,
    );
  });

  it("only selects the visible selectable rows when filtered", async () => {
    await render({});
    await filter("22");
    await act(async () => header().click());
    expect(onToggleAll).toHaveBeenCalledWith([pubkey("b2")], true);
  });

  it("only deselects the visible rows when filtered", async () => {
    await render({
      [pubkey("a1")]: createDraft(pubkey("a1"), Credentials.execution),
      [pubkey("b2")]: createDraft(pubkey("b2"), Credentials.execution),
    });
    await filter("111");
    expect(header().checked).toBe(true);
    await act(async () => header().click());
    expect(onToggleAll).toHaveBeenCalledWith([pubkey("a1")], false);
  });

  it("reflects only the visible rows in its state", async () => {
    await render({
      [pubkey("a1")]: createDraft(pubkey("a1"), Credentials.execution),
    });
    expect(header().checked).toBe(false);
    await filter("111");
    expect(header().checked).toBe(true);
    await filter("222");
    expect(header().checked).toBe(false);
  });
});

describe("PqRegistrationTable option dropdown", () => {
  let container: HTMLDivElement;
  let root: Root;
  const onChange = vi.fn();

  const dropdowns = () => [
    ...container.querySelectorAll<HTMLElement>("tbody [role=combobox]"),
  ];

  beforeEach(async () => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    onChange.mockReset();
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
    await act(async () =>
      root.render(
        <PqRegistrationTable
          role="validator"
          rows={rows}
          ownValidators={[]}
          drafts={{}}
          onToggle={vi.fn()}
          onToggleAll={vi.fn()}
          onChange={onChange}
        />,
      ),
    );
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  });

  it("lets an unselected validator pick an option", async () => {
    await act(async () => {
      dropdowns()[0].dispatchEvent(
        new MouseEvent("mousedown", { bubbles: true, button: 0 }),
      );
    });
    const option = [
      ...document.querySelectorAll<HTMLElement>("[role=option]"),
    ].find((el) => el.textContent === "Consolidate")!;
    await act(async () => option.click());
    expect(onChange).toHaveBeenCalledWith(pubkey("a1"), {
      option: "consolidate",
    });
  });

  it("stays disabled for a validator that cannot register", () => {
    expect(dropdowns().map((el) => el.getAttribute("aria-disabled"))).toEqual([
      null,
      null,
      "true",
    ]);
  });
});

describe("PqRegistrationTable public key links", () => {
  let container: HTMLDivElement;
  let root: Root;

  const getHref = async (role: "validator" | "builder", chainId: number) => {
    chain.id = chainId;
    await act(async () =>
      root.render(
        <PqRegistrationTable
          role={role}
          rows={[rows[0]]}
          ownValidators={[]}
          drafts={{}}
          onToggle={vi.fn()}
          onToggleAll={vi.fn()}
          onChange={vi.fn()}
        />,
      ),
    );
    expect(container.querySelector("tbody")!.textContent).toContain(
      "0xa1a1...a1a1a1",
    );
    return container.querySelector("tbody a")?.getAttribute("href");
  };

  beforeEach(() => {
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    container = document.createElement("div");
    document.body.append(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => root.unmount());
    container.remove();
    chain.id = 1;
    vi.unstubAllGlobals();
  });

  it("links builders to the builder explorer on Hoodi", async () => {
    expect(await getHref("builder", 560048)).toBe(
      `https://dora.hoodi.ethpandaops.io/builder/${pubkey("a1")}`,
    );
  });

  it("does not link builders on a network without a builder explorer", async () => {
    expect(await getHref("builder", 1)).toBeUndefined();
  });

  it("links validators to the validator explorer", async () => {
    expect(await getHref("validator", 1)).toBe(
      `https://beaconcha.in/validator/${pubkey("a1")}`,
    );
  });
});
