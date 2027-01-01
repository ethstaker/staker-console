import {
  getPqBuilderRegistrationAddress,
  getPqValidatorRegistrationAddress,
} from "@/config/networks";
import { Queue, QueueType } from "@/types";
import {
  getConsolidationQueue,
  getContractAddress as getConsolidateContractAddress,
} from "@/utils/consolidate";
import {
  getWithdrawalQueue,
  getContractAddress as getWithdrawContractAddress,
} from "@/utils/withdraw";

export type PqRegistrationKind =
  "pqValidatorRegistration" | "pqBuilderRegistration";

export type RequestKind = QueueType | PqRegistrationKind;

export const isQueueType = (kind: RequestKind): kind is QueueType =>
  kind === "consolidation" || kind === "withdrawal";

export const getQueueByType = (
  type: QueueType,
  chainId: number,
): Promise<Queue | undefined> =>
  type === "consolidation"
    ? getConsolidationQueue(chainId)
    : getWithdrawalQueue(chainId);

export const getContractAddressByType = (
  type: RequestKind,
  chainId: number | undefined,
): `0x${string}` => {
  switch (type) {
    case "consolidation":
      return getConsolidateContractAddress(chainId);
    case "withdrawal":
      return getWithdrawContractAddress(chainId);
    case "pqValidatorRegistration":
      return getPqValidatorRegistrationAddress(chainId);
    case "pqBuilderRegistration":
      return getPqBuilderRegistrationAddress(chainId);
  }
};

export const getFeeByType = async (
  type: RequestKind,
  chainId: number,
): Promise<bigint | undefined> =>
  isQueueType(type) ? (await getQueueByType(type, chainId))?.fee : 0n;
