import { Box, Button, CircularProgress, Typography } from "@mui/material";
import { useEffect, useMemo, useState } from "react";

import { CopyToClipboard } from "@/components/CopyToClipboard";
import { FeeReview, OutdatedFeeReview } from "@/components/FeeReview";
import { Input } from "@/components/Input";
import { useOfflineTransaction } from "@/hooks/useOfflineTransaction";
import {
  ProgressModalConfirming,
  ProgressModalSuccess,
} from "@/modals/ProgressModal";
import {
  FinalReceiptError,
  OfflineTransactionDetails,
  QueueType,
} from "@/types";
import { getRequiredFee, QueueFeeError } from "@/utils/queue";
import { getQueueByType } from "@/utils/queueType";

interface OfflineProgressProps {
  offlineData?: OfflineTransactionDetails;
  offlineError?: Error;
  onConfirmation: () => void;
  onFeeAccepted?: (fee: bigint) => void;
  onRetry?: (approvedFee?: bigint) => void;
  onSubmitted?: () => void;
  queueError?: Error;
  queueType?: QueueType;
}

export const OfflineProgress = ({
  offlineData,
  offlineError,
  onConfirmation,
  onFeeAccepted,
  onRetry,
  onSubmitted,
  queueError,
  queueType,
}: OfflineProgressProps) => {
  const [signedTx, setSignedTx] = useState<`0x${string}` | undefined>();
  const [txError, setTxError] = useState<Error | undefined>();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [outdatedFee, setOutdatedFee] = useState<
    { newFee: bigint; signedFee: bigint } | undefined
  >();

  const {
    checkStatus,
    confirmError,
    isConfirmed,
    reset,
    submitTransaction,
    txChainId,
    txHash,
  } = useOfflineTransaction();

  const txDetails = useMemo(
    () => (offlineData ? JSON.stringify(offlineData.transaction, null, 2) : ""),
    [offlineData],
  );

  useEffect(() => {
    if (!offlineData) {
      reset();
      setOutdatedFee(undefined);
    }
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- reset is re-created every render, so listing it would reset the transaction state on every render while offlineData is unset
  }, [offlineData]);

  const findOutdatedFee = async () => {
    const { chainId, value } = offlineData?.transaction ?? {};
    if (!queueType || !chainId || value === undefined) {
      return;
    }

    const signedFee = BigInt(value);
    const queue = await getQueueByType(queueType, chainId).catch(
      () => undefined,
    );

    return queue && getRequiredFee(queue.length) > signedFee
      ? { newFee: queue.fee, signedFee }
      : undefined;
  };

  const submitOfflineTransaction = async (skipFeeCheck = false) => {
    if (!signedTx || !offlineData || isSubmitting) {
      return;
    }

    setTxError(undefined);
    setOutdatedFee(undefined);
    setIsSubmitting(true);

    try {
      const outdated = skipFeeCheck ? undefined : await findOutdatedFee();
      if (outdated) {
        setOutdatedFee(outdated);
        return;
      }

      await submitTransaction(signedTx, offlineData);
      onSubmitted?.();
    } catch (e) {
      setTxError(e as Error);
    } finally {
      setIsSubmitting(false);
    }
  };

  useEffect(() => {
    if (isConfirmed && !!offlineData) {
      onConfirmation();
    }
  }, [isConfirmed, offlineData, onConfirmation]);

  return (
    <Box className="px-6">
      <Typography className="text-secondaryText">
        Sign the <b>Unsigned Transaction Hash</b> with your private key using a
        secure method.
      </Typography>
      <Typography className="text-secondaryText">
        You may use the <b>Signing Hash</b> and <b>Transaction Details</b> to
        verify the <b>Unsigned Hash</b>.
      </Typography>
      <Typography className="mb-6 text-secondaryText">
        Please prioritize security to avoid exposing your key.
      </Typography>

      {offlineData ? (
        <Box className="flex flex-col gap-4">
          <Box className="flex flex-col gap-0">
            <Typography className="text-xs text-secondaryText">
              Unsigned Transaction Hash
            </Typography>
            <CopyToClipboard text={offlineData.unsignedSerialized}>
              <Typography className="font-mono text-sm text-white break-all">
                {offlineData.unsignedSerialized}
              </Typography>
            </CopyToClipboard>
          </Box>
          <Box className="flex flex-col gap-0">
            <Typography className="text-xs text-secondaryText">
              Signing Hash
            </Typography>
            <CopyToClipboard text={offlineData.signingHash}>
              <Typography className="font-mono text-sm text-white break-all">
                {offlineData.signingHash}
              </Typography>
            </CopyToClipboard>
          </Box>
          <Box className="flex flex-col gap-0">
            <Typography className="text-xs text-secondaryText">
              Transaction Details
            </Typography>
            <CopyToClipboard text={txDetails}>
              <pre className="font-mono text-sm text-white break-all whitespace-pre-wrap">
                {txDetails}
              </pre>
            </CopyToClipboard>
          </Box>
          {txHash ? (
            <>
              {txError &&
                !isConfirmed &&
                !(confirmError instanceof FinalReceiptError) && (
                  <Typography role="alert" className="text-sm text-warning">
                    Broadcast was not acknowledged. Check the transaction hash
                    before trying again.
                  </Typography>
                )}
              <ProgressModalConfirming
                confirmationError={confirmError}
                confirmedMessage="Transaction confirmed"
                confirmingMessage="Waiting for transaction confirmation"
                hash={txHash}
                onCheckStatus={checkStatus}
                success={isConfirmed}
                waitingMessage="Waiting for signature"
              />

              {isConfirmed && (
                <ProgressModalSuccess chainId={txChainId} hash={txHash} />
              )}
            </>
          ) : (
            <>
              <Box className="flex flex-col gap-0">
                <Typography className="text-xs text-secondaryText">
                  Signed Transaction
                </Typography>
                <Input
                  placeholder="Signed Transaction"
                  value={signedTx}
                  setValue={setSignedTx}
                />

                {!!txError && (
                  <Box className="text-error text-sm p-0 m-0 break-all">
                    {txError.message}
                  </Box>
                )}
              </Box>
              {outdatedFee && queueType ? (
                <OutdatedFeeReview
                  {...outdatedFee}
                  onRecreate={() => {
                    setSignedTx(undefined);
                    onFeeAccepted?.(outdatedFee.newFee);
                    onRetry?.(outdatedFee.newFee);
                  }}
                  onSubmitAnyway={() => void submitOfflineTransaction(true)}
                  queueType={queueType}
                />
              ) : (
                <Box>
                  <Button
                    disabled={!signedTx || isSubmitting}
                    variant="contained"
                    onClick={() => void submitOfflineTransaction()}
                  >
                    Submit Transaction
                  </Button>
                </Box>
              )}
            </>
          )}
        </Box>
      ) : offlineError ? (
        <Box className="mb-4 flex flex-col gap-4 border border-error/30 bg-error/30 p-3">
          <Box className="flex items-center justify-between">
            <Box className="flex gap-4">
              <Typography className="font-medium text-white">
                There was an error generating the offline transaction
              </Typography>
            </Box>
            {!!onRetry && (
              <Button
                color="primary"
                size="small"
                variant="contained"
                onClick={() => onRetry()}
              >
                Retry
              </Button>
            )}
          </Box>
          <Typography className="mb-3 whitespace-pre-wrap break-all text-xs text-white">
            {offlineError.message}
          </Typography>
        </Box>
      ) : queueError instanceof QueueFeeError && onRetry && onFeeAccepted ? (
        <FeeReview
          error={queueError}
          onAccept={(fee) => {
            onFeeAccepted(fee);
            onRetry(fee);
          }}
          onCheckAgain={() => onRetry()}
        />
      ) : queueError ? (
        <Box className="mb-4 flex flex-col gap-4 border border-error/30 bg-error/30 p-3">
          <Box className="flex items-center justify-between">
            <Box className="flex gap-4">
              <Typography className="font-medium text-white">
                There was an error retrieving the queue
              </Typography>
            </Box>
            {!!onRetry && (
              <Button
                color="primary"
                size="small"
                variant="contained"
                onClick={() => onRetry()}
              >
                Retry
              </Button>
            )}
          </Box>
          <Typography className="mb-3 whitespace-pre-wrap break-all text-xs text-white">
            {queueError.message}
          </Typography>
        </Box>
      ) : (
        <Box className="flex gap-2">
          <CircularProgress className="mr-4 text-primary" size={24} />
          <Typography className="font-medium text-white">
            Generating offline transaction...
          </Typography>
        </Box>
      )}
    </Box>
  );
};
