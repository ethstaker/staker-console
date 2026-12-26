import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { useReceipt } from "@/hooks/useReceipt";
import { FinalReceiptError } from "@/types";

import { ProgressModalConfirming } from "./ProgressModalConfirming";
import { ProgressModalSuccess } from "./ProgressModalSuccess";

vi.mock("wagmi", () => ({ useChainId: () => 560048 }));
vi.mock("@/config/appkit", () => ({ config: {} }));

const submission = { chainId: 1, hash: "0xabc" } as const;

function Receipt() {
  const status = useReceipt(submission);
  return (
    <ProgressModalConfirming
      confirmationError={status.confirmError}
      confirmedMessage="Confirmed"
      confirmingMessage="Confirming"
      hash={status.receiptHash}
      onCheckStatus={status.checkStatus}
      success={status.isConfirmed}
      waitingMessage="Waiting"
    />
  );
}

it.each([
  { error: new Error("RPC unavailable"), canCheck: true },
  {
    error: new FinalReceiptError("Transaction reverted", submission.hash),
    canCheck: false,
  },
])(
  "preserves the receipt error on remount with check status available = $canCheck",
  async ({ error, canCheck }) => {
    const client = new QueryClient();
    await client.prefetchQuery({
      queryKey: ["confirmedTransaction", submission.chainId, submission.hash],
      queryFn: async () => {
        throw error;
      },
      retry: false,
    });
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <Receipt />
      </QueryClientProvider>,
    );
    expect(html).toContain(error.message);
    expect(html.includes("Check status")).toBe(canCheck);
  },
);

it("links a confirmed Mainnet hash to Mainnet while the wallet is on Hoodi", () => {
  const html = renderToStaticMarkup(<ProgressModalSuccess {...submission} />);
  expect(html).toContain('href="https://etherscan.io/tx/0xabc"');
});
