import { SendTransactionErrorType } from "@wagmi/core";
import { Address, TransactionSerializable } from "viem";

import { Validator } from "./validator";

export enum TransactionState {
  pending = "pending",
  verifying = "verifying",
  review = "review",
  signing = "signing",
  confirming = "confirming",
  success = "success",
  error = "error",
  skip = "skip",
}

export interface SubmittedTransaction {
  address?: Address;
  hash: `0x${string}`;
  chainId: number;
}

// A mined failure is final. A transport error can be checked again.
export class FinalReceiptError extends Error {
  constructor(
    message: string,
    readonly hash: `0x${string}`,
  ) {
    super(message);
  }
}

export interface Transaction {
  validator: Validator;
  state: TransactionState;
  txChainId?: number;
  txHash?: `0x${string}`;
  isSubmitted?: boolean;
  safeThreshold?: number;
  signingError?: SendTransactionErrorType | null;
  confirmationError?: Error | null;
}

export interface OfflineTransactionDetails {
  signingHash: `0x${string}`;
  transaction: TransactionSerializable;
  unsignedSerialized: `0x${string}`;
}
