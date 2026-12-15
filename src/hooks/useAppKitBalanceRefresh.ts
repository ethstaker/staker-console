import { useEffect } from "react";
import { useConnection, useBlockNumber } from "wagmi";

import { appKit } from "@/context";

export const useAppKitBalanceRefresh = () => {
  const { address, chainId } = useConnection();
  const { data: blockNumber } = useBlockNumber({
    chainId,
    watch: true,
    query: { enabled: !!address && !!chainId },
  });

  useEffect(() => {
    if (!address || !chainId || blockNumber === undefined) {
      return;
    }

    appKit.updateNativeBalance(address, chainId, "eip155").catch(() => null);
  }, [address, chainId, blockNumber]);
};
