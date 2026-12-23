import { Box, Button, Typography } from "@mui/material";

import { QueueType } from "@/types";
import { formatExactFee } from "@/utils/queue";

interface OutdatedFeeReviewProps {
  newFee: bigint;
  onRecreate: () => void;
  onSubmitAnyway: () => void;
  queueType: QueueType;
  signedFee: bigint;
}

export const OutdatedFeeReview = ({
  newFee,
  onRecreate,
  onSubmitAnyway,
  queueType,
  signedFee,
}: OutdatedFeeReviewProps) => (
  <Box className="flex flex-col gap-3 rounded border border-warning/40 bg-warning/10 p-4">
    <Typography className="font-semibold text-warning">
      The {queueType} queue fee went up
    </Typography>
    <Typography className="text-sm leading-[1.6] text-white">
      This transaction pays {formatExactFee(signedFee)}, which is no longer
      enough, so it will likely fail. A new transaction will pay{" "}
      {formatExactFee(newFee)} and needs to be signed again.
    </Typography>
    <Box className="flex flex-wrap gap-4">
      <Button
        color="primary"
        size="small"
        variant="contained"
        onClick={onRecreate}
      >
        Create new transaction
      </Button>
      <Button
        color="primary"
        size="small"
        variant="outlined"
        onClick={onSubmitAnyway}
      >
        Submit anyway
      </Button>
    </Box>
  </Box>
);
