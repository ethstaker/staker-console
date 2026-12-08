import { Validator } from "@/types";

export const SHARD_COMMITTEE_PERIOD = 256;

type EligibilityValidator = Pick<
  Validator,
  "activationEpoch" | "pendingWithdrawalChange"
>;

const PENDING_WITHDRAWAL_REASON =
  "This validator has a pending partial withdrawal. Please wait for all pending withdrawals for this validator to be processed.";

const activatedTooRecentlyReason = (requirement: string) =>
  `This validator activated too recently. The beacon chain requires at least ${SHARD_COMMITTEE_PERIOD} epochs (~27 hours) of active participation before ${requirement}.`;

export const hasMetShardCommitteePeriod = (
  activationEpoch: number,
  currentEpoch: number,
): boolean => {
  return currentEpoch >= activationEpoch + SHARD_COMMITTEE_PERIOD;
};

const isActivatedTooRecently = (
  validator: EligibilityValidator,
  currentEpoch: number | undefined,
): boolean =>
  currentEpoch !== undefined &&
  !hasMetShardCommitteePeriod(validator.activationEpoch, currentEpoch);

export const getPartialWithdrawalBlockReason = (
  validator: EligibilityValidator,
  currentEpoch: number | undefined,
): string | null => {
  if (isActivatedTooRecently(validator, currentEpoch)) {
    return activatedTooRecentlyReason("a withdrawal request will be processed");
  }
  return null;
};

export const getExitBlockReason = (
  validator: EligibilityValidator,
  currentEpoch: number | undefined,
): string | null => {
  if (validator.pendingWithdrawalChange > 0) {
    return PENDING_WITHDRAWAL_REASON;
  }
  if (isActivatedTooRecently(validator, currentEpoch)) {
    return activatedTooRecentlyReason("an exit request will be accepted");
  }
  return null;
};

export const getConsolidationSourceBlockReason = (
  validator: EligibilityValidator,
  currentEpoch: number | undefined,
): string | null => {
  if (validator.pendingWithdrawalChange > 0) {
    return PENDING_WITHDRAWAL_REASON;
  }
  if (isActivatedTooRecently(validator, currentEpoch)) {
    return activatedTooRecentlyReason(
      "it can be used as a consolidation source",
    );
  }
  return null;
};
