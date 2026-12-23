import {
  Box,
  Button,
  Checkbox,
  FormControlLabel,
  Typography,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useChainId } from "wagmi";

import { WarningAlert } from "@/components/WarningAlert";
import { QueueType } from "@/types";
import { formatExactFee, getFeeLevel } from "@/utils/queue";
import { getQueueByType } from "@/utils/queueType";

import { QueueFeeWarning } from "./QueueFeeWarning";

interface QueueWarningProps {
  type: QueueType;
  onApprovedFee: (fee: bigint | undefined) => void;
}

export const QueueWarning = ({ type, onApprovedFee }: QueueWarningProps) => {
  const chainId = useChainId();
  const [acceptedFee, setAcceptedFee] = useState<bigint>();
  const {
    data: queue,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["queueApproval", chainId, type],
    queryFn: async () => {
      const current = await getQueueByType(type, chainId);
      if (!current) {
        throw new Error("Unable to retrieve the current queue fee.");
      }
      return current;
    },
    enabled: !!chainId && !!type,
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });

  const requiresConfirmation =
    !!queue && getFeeLevel(queue.fee) === "excessive";

  const acknowledged = acceptedFee !== undefined && acceptedFee === queue?.fee;

  useEffect(() => {
    onApprovedFee(
      !isError && (!requiresConfirmation || acknowledged)
        ? queue?.fee
        : undefined,
    );

    return () => onApprovedFee(undefined);
  }, [requiresConfirmation, acknowledged, onApprovedFee, queue, isError]);

  if (isError) {
    return (
      <WarningAlert title={`Unable to check ${type} queue fee`} type="error">
        <Box className="flex items-center justify-between gap-3">
          <Typography className="text-sm text-white">
            Failed to load the current {type} queue fee.
          </Typography>
          <Button
            color="primary"
            size="small"
            variant="contained"
            onClick={() => void refetch()}
          >
            Retry
          </Button>
        </Box>
      </WarningAlert>
    );
  }

  if (!queue) {
    return (
      <Typography className="mb-4 text-sm text-secondaryText">
        Checking current {type} queue fee...
      </Typography>
    );
  }

  return (
    <>
      <Typography className="mb-3 text-sm text-secondaryText">
        Current {type} queue fee per request:{" "}
        <Typography
          component="span"
          className="font-mono text-sm font-semibold text-white"
        >
          {formatExactFee(queue.fee)}
        </Typography>
      </Typography>
      <QueueFeeWarning fee={queue.fee} type={type}>
        {requiresConfirmation && (
          <FormControlLabel
            control={
              <Checkbox
                checked={acknowledged}
                className="text-secondaryText [&.Mui-checked]:text-primary"
                onChange={(e) =>
                  setAcceptedFee(e.target.checked ? queue.fee : undefined)
                }
              />
            }
            label={
              <Typography className="text-sm text-white">
                I understand the queue fee is unusually high and wish to proceed
                anyway.
              </Typography>
            }
          />
        )}
      </QueueFeeWarning>
    </>
  );
};
