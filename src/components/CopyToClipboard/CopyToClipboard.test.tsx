// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";

import { CopyToClipboard } from "@/components/CopyToClipboard";

const writeText = vi.fn(async () => {});
let container: HTMLDivElement;
let root: Root;

const render = (text: string) =>
  act(async () =>
    root.render(
      <CopyToClipboard text={text}>
        <span>Copy</span>
      </CopyToClipboard>,
    ),
  );

const renderAndClick = async (text: string) => {
  await render(text);
  await act(async () => container.querySelector("span")!.click());
};

beforeEach(() => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  writeText.mockClear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
});

it("copies the text and reports success", async () => {
  await renderAndClick("0xabc");
  expect(writeText).toHaveBeenCalledWith("0xabc");
  expect(container.textContent).toContain("Copied Successfully");
});

it("leaves the clipboard alone when there is no text", async () => {
  await renderAndClick("");
  expect(writeText).not.toHaveBeenCalled();
  expect(container.textContent).not.toContain("Copied Successfully");
});

it("keeps the success message on the button when the text empties", async () => {
  await renderAndClick("0xabc");
  await render("");
  expect(container.textContent).toContain("Copied Successfully");
  expect(container.firstElementChild!.classList).toContain("relative");
  expect(container.firstElementChild!.classList).not.toContain(
    "cursor-pointer",
  );
});
