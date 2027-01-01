import { useMemo, useState } from "react";
import { useChainId, useConnection, useSendTransaction } from "wagmi";

import { OfflineTransactionDetails, SubmittedTransaction } from "@/types";
import {
  beginUnsignedTxRequest,
  rejectUnsignedTx,
  resetUnsignedTx,
  UnsignedTxRequest,
} from "@/utils/offline";
import { QueueFeeError } from "@/utils/queue";
import {
  generateWithdrawalCalldata,
  getContractAddress,
  getWithdrawalQueue,
} from "@/utils/withdraw";

import { useTransactionConfirmation } from "./useTransactionConfirmation";

export const useWithdraw = (maxFee: bigint) => {
  const chainId = useChainId();
  const { address, connector } = useConnection();
  const [offlineData, setOfflineData] = useState<
    OfflineTransactionDetails | undefined
  >();
  const [offlineError, setOfflineError] = useState<Error | undefined>();
  const [submission, setSubmission] = useState<SubmittedTransaction>();
  const [queueError, setQueueError] = useState<Error | undefined>();
  const [hasStarted, setHasStarted] = useState(false);

  const contractAddress = useMemo(() => getContractAddress(chainId), [chainId]);

  const {
    mutate: sendTransaction,
    isPending: isPendingSignature,
    error: sendError,
    isSuccess: isSendSuccess,
    reset: resetSendTransaction,
  } = useSendTransaction();

  const {
    checkStatus,
    confirmError,
    isConfirmed,
    isPendingConfirmation,
    safeThreshold,
    txHash,
  } = useTransactionConfirmation(submission);

  const sendWithdraw = async (
    pubkey: `0x${string}`,
    amount: string,
    approvedFee?: bigint,
  ) => {
    setOfflineData(undefined);
    setOfflineError(undefined);
    setSubmission(undefined);
    setQueueError(undefined);
    setHasStarted(true);
    const queue = await getWithdrawalQueue(chainId);

    if (!queue) {
      const error = new Error(
        "Unable to retrieve the withdrawal queue fee. Please try again.",
      );
      console.error(error);
      setQueueError(error);
      return;
    }

    const feeLimit = approvedFee ?? maxFee;

    if (queue.fee > feeLimit) {
      setQueueError(new QueueFeeError("withdrawal", queue.fee, feeLimit));
      return;
    }

    const isOffline = connector?.id === "offline";
    let unsignedTxRequest: UnsignedTxRequest | undefined;
    if (isOffline) {
      try {
        unsignedTxRequest = beginUnsignedTxRequest();
      } catch (e) {
        console.error(e);
        setOfflineError(e as Error);
        return;
      }
    }

    sendTransaction(
      {
        account: address,
        chainId,
        to: contractAddress,
        value: queue.fee,
        data: generateWithdrawalCalldata(pubkey, amount),
      },
      {
        onSuccess: (hash) => {
          // Avoid setting the hash when using the offline connect to prevent polling for transaction confirmation
          if (!isOffline) {
            setSubmission({ hash, chainId, address });
          }
        },
        onError: (e) => {
          if (unsignedTxRequest) {
            rejectUnsignedTx(unsignedTxRequest.token, e);
          }
        },
      },
    );

    if (unsignedTxRequest) {
      try {
        const data = await unsignedTxRequest.promise;
        if (data) {
          setOfflineData(data);
        }
      } catch (e) {
        console.error(e);
        setOfflineError(e as Error);
      }
    }
  };

  const reset = () => {
    setOfflineData(undefined);
    setOfflineError(undefined);
    setSubmission(undefined);
    setQueueError(undefined);
    setHasStarted(false);
    resetSendTransaction();
    resetUnsignedTx();
  };

  return {
    confirmError,
    contractAddress,
    sendError,
    isConfirmed,
    isPendingConfirmation: isPendingConfirmation && !!submission,
    isPendingSignature:
      hasStarted && (isPendingSignature || !submission) && !queueError,
    isSendSuccess,
    offlineData,
    offlineError,
    queueError,
    reset,
    sendWithdraw,
    checkStatus,
    safeThreshold,
    txChainId: submission?.chainId,
    txHash,
  };
};
