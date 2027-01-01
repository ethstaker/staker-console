import { useMemo, useState } from "react";
import { encodeFunctionData } from "viem";
import { useChainId, useConnection, useSendTransaction } from "wagmi";

import { depositAbi, multicallAbi } from "@/abi";
import {
  getChainName,
  getForkVersion,
  getMulticallContractAddress,
} from "@/config/networks";
import {
  DepositData,
  MulticallData,
  OfflineTransactionDetails,
  SubmittedTransaction,
} from "@/types";
import { ChainMismatchError, getContractAddress } from "@/utils/deposit";
import {
  beginUnsignedTxRequest,
  rejectUnsignedTx,
  resetUnsignedTx,
  UnsignedTxRequest,
} from "@/utils/offline";

import { useTransactionConfirmation } from "./useTransactionConfirmation";

export const useDeposit = () => {
  const chainId = useChainId();
  const { address, connector } = useConnection();
  const contractAddress = useMemo(() => getContractAddress(chainId), [chainId]);
  const multicallAddress = useMemo(
    () => getMulticallContractAddress(chainId),
    [chainId],
  );
  const [chainMismatchError, setChainMismatchError] =
    useState<ChainMismatchError | null>(null);
  const [calldataError, setCalldataError] = useState<Error | null>(null);
  const [offlineData, setOfflineData] = useState<
    OfflineTransactionDetails | undefined
  >();
  const [offlineError, setOfflineError] = useState<Error | undefined>();
  const [submission, setSubmission] = useState<SubmittedTransaction>();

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

  const buildTransaction = (depositData: DepositData[]) => {
    const calls: MulticallData[] = depositData.map((data) => ({
      target: contractAddress,
      allowFailure: false,
      value: BigInt(data.amount) * BigInt(10 ** 9),
      callData: encodeFunctionData({
        abi: depositAbi,
        functionName: "deposit",
        args: [
          `0x${data.pubkey}`,
          `0x${data.withdrawal_credentials}`,
          `0x${data.signature}`,
          `0x${data.deposit_data_root}`,
        ],
      }),
    }));

    if (calls.length === 1) {
      const [call] = calls;
      return { to: call.target, data: call.callData, value: call.value };
    }

    return {
      to: multicallAddress,
      data: encodeFunctionData({
        abi: multicallAbi,
        functionName: "aggregate3Value",
        args: [calls],
      }),
      value: calls.reduce((sum, call) => sum + call.value, 0n),
    };
  };

  const writeDeposit = async (depositData: DepositData[]) => {
    setChainMismatchError(null);
    setCalldataError(null);
    setOfflineData(undefined);
    setOfflineError(undefined);
    setSubmission(undefined);

    const expectedForkVersion = getForkVersion(chainId);
    const mismatched = depositData.find(
      (data) => data.fork_version !== expectedForkVersion,
    );

    if (mismatched) {
      setChainMismatchError(
        new ChainMismatchError(
          `Chain mismatch. This deposit was generated for a different network than the currently connected ${getChainName(
            chainId,
          )} wallet. Reconnect to the correct network before signing.`,
          chainId,
        ),
      );
      return;
    }

    let transaction: ReturnType<typeof buildTransaction>;
    try {
      transaction = buildTransaction(depositData);
    } catch (err) {
      setCalldataError(
        err instanceof Error
          ? err
          : new Error("Failed to construct deposit transaction"),
      );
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
      { ...transaction, chainId, account: address },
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
    setChainMismatchError(null);
    setCalldataError(null);
    setOfflineData(undefined);
    setOfflineError(undefined);
    setSubmission(undefined);
    resetSendTransaction();
    resetUnsignedTx();
  };

  return {
    confirmError,
    sendError:
      sendError ??
      ((chainMismatchError ?? calldataError) as unknown as typeof sendError),
    isConfirmed,
    isPendingConfirmation: isPendingConfirmation && !!submission,
    isPendingSignature: isPendingSignature || !submission,
    isSendSuccess,
    offlineData,
    offlineError,
    reset,
    checkStatus,
    safeThreshold,
    txChainId: submission?.chainId,
    txHash,
    writeDeposit,
  };
};
