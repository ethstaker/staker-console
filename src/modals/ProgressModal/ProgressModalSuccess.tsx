import { Box } from "@mui/material";

import { ExplorerLink } from "@/components/ExplorerLink";

interface ProgressModalSuccessParams {
  chainId?: number;
  hash: `0x${string}`;
}

export const ProgressModalSuccess = ({
  chainId,
  hash,
}: ProgressModalSuccessParams) => {
  return (
    <Box>
      Your transaction was successful:{" "}
      <ExplorerLink chainId={chainId} hash={hash} shorten type="transaction" />
    </Box>
  );
};
