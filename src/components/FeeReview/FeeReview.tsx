import { Box, Button, Typography } from "@mui/material";

import { formatExactFee, QueueFeeError } from "@/utils/queue";

interface FeeReviewProps {
  error: QueueFeeError;
  onAccept: (fee: bigint) => void;
  onCheckAgain: () => void;
}

export const FeeReview = ({
  error,
  onAccept,
  onCheckAgain,
}: FeeReviewProps) => (
  <Box className="mb-4 flex flex-col gap-3 rounded border border-warning/40 bg-warning/10 p-4">
    <Typography className="font-semibold text-warning">
      The {error.queueType} queue fee went up
    </Typography>
    <Typography className="text-sm leading-[1.6] text-white">
      It was {formatExactFee(error.approvedFee)} and is now{" "}
      {formatExactFee(error.fee)}. You can continue at the new queue fee, or
      wait a few minutes and check again.
    </Typography>
    <Box className="flex flex-wrap gap-4">
      <Button
        color="primary"
        size="small"
        variant="contained"
        onClick={() => onAccept(error.fee)}
      >
        Accept new queue fee
      </Button>
      <Button
        color="primary"
        size="small"
        variant="outlined"
        onClick={onCheckAgain}
      >
        Check again
      </Button>
    </Box>
  </Box>
);
