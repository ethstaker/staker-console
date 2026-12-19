import { useState } from "react";
import { keccak256, parseTransaction, recoverTransactionAddress } from "viem";
import { useConnection } from "wagmi";
import { getPublicClient } from "wagmi/actions";

import { wagmiAdapter } from "@/config/appkit";
import { OfflineTransactionDetails } from "@/types";

import { useReceipt } from "./useReceipt";

export const useOfflineTransaction = () => {
  const { address } = useConnection();
  const [txHash, setTxHash] = useState<`0x${string}` | undefined>();

  const {
    confirmError,
    checkStatus,
    receiptHash,
    isConfirmed,
    isPendingConfirmation,
  } = useReceipt(txHash);

  const submitTransaction = async (
    hash: `0x${string}`,
    offlineData: OfflineTransactionDetails,
  ): Promise<`0x${string}`> => {
    const config = wagmiAdapter.wagmiConfig;
    const client = getPublicClient(config);
    if (!client) {
      throw new Error("Failed to get public client");
    }

    const recoveredAddress = await recoverTransactionAddress({
      serializedTransaction: hash as any,
    });

    if (!address) {
      throw new Error(
        "Wallet disconnected. Reconnect before submitting the signed transaction.",
      );
    }

    if (recoveredAddress.toLowerCase() !== address.toLowerCase()) {
      throw new Error(
        "Address used to sign transaction does not match connected wallet",
      );
    }

    const tx = parseTransaction(hash);

    if (tx.data !== offlineData.transaction.data) {
      throw new Error(
        "Transaction data mismatch: The provided signed hash does not match the transaction requested",
      );
    }

    if (tx.chainId !== offlineData.transaction.chainId) {
      throw new Error(
        "Chain mismatch: The provided signed hash chain ID does not match the transaction requested",
      );
    }

    if (tx.nonce !== offlineData.transaction.nonce) {
      throw new Error(
        "Nonce mismatch: The provided signed hash nonce does not match the transaction requested",
      );
    }

    if (offlineData.transaction.value === undefined) {
      throw new Error(
        "Value mismatch: The requested transaction has no value to compare against",
      );
    }

    const expectedValue = BigInt(offlineData.transaction.value);
    const signedValue = tx.value ?? 0n;

    if (signedValue !== expectedValue) {
      throw new Error(
        "Value mismatch: The provided signed value does not match the transaction requested",
      );
    }

    if (tx.to?.toLowerCase() !== offlineData.transaction.to?.toLowerCase()) {
      throw new Error(
        "Destination mismatch: The provided signed value destination does not match the transaction requested",
      );
    }

    if (tx.type !== offlineData.transaction.type) {
      throw new Error(
        "Type mismatch: The provided signed hash type does not match the transaction requested",
      );
    }

    if (tx.gas !== offlineData.transaction.gas) {
      throw new Error(
        "Gas mismatch: The provided signed hash gas does not match the transaction requested",
      );
    }

    if (tx.maxFeePerGas !== offlineData.transaction.maxFeePerGas) {
      throw new Error(
        "Max fee per gas mismatch: The provided signed hash max fee per gas does not match the transaction requested",
      );
    }

    if (
      tx.maxPriorityFeePerGas !== offlineData.transaction.maxPriorityFeePerGas
    ) {
      throw new Error(
        "Max priority fee per gas mismatch: The provided signed hash max priority fee per gas does not match the transaction requested",
      );
    }

    // Compute and retain the hash before broadcast so a timeout still allows
    // checking status rather than double-broadcasting.
    const transactionHash = keccak256(hash);
    setTxHash(transactionHash);

    await client.sendRawTransaction({
      serializedTransaction: hash,
    });

    return transactionHash;
  };

  const reset = () => {
    setTxHash(undefined);
  };

  return {
    confirmError,
    isConfirmed,
    isPendingConfirmation,
    reset,
    submitTransaction,
    txHash: receiptHash,
    checkStatus,
  };
};
