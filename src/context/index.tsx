import { createAppKit } from "@reown/appkit";
import { AppKitNetwork } from "@reown/appkit/networks";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { type ReactNode } from "react";
import { WagmiProvider, type Config } from "wagmi";

import { wagmiAdapter, projectId, networks } from "@/config/appkit";

import { SelectedValidatorProvider } from "./SelectedValidatorContext";

const queryClient = new QueryClient();

if (!projectId) {
  throw new Error("Project Id is not defined.");
}

export const appKit = createAppKit({
  adapters: [wagmiAdapter],
  projectId,
  networks: networks as [AppKitNetwork, ...AppKitNetwork[]],
  defaultNetwork: networks[0] as AppKitNetwork,
  features: {
    analytics: false,
    email: false,
    onramp: false,
    socials: [],
    swaps: false,
    send: false,
  },
  // Each deployment serves a single chain, so hide AppKit's network switcher.
  enableNetworkSwitch: false,
  themeMode: "dark",
});

function ContextProvider({ children }: { children: ReactNode }) {
  return (
    <WagmiProvider
      config={wagmiAdapter.wagmiConfig as Config}
      reconnectOnMount={false}
    >
      <QueryClientProvider client={queryClient}>
        <SelectedValidatorProvider>{children}</SelectedValidatorProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export default ContextProvider;
