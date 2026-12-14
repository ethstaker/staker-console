import { describe, it, expect } from "vitest";

import {
  SHARD_COMMITTEE_PERIOD,
  getConsolidationSourceBlockReason,
  getExitBlockReason,
  getPartialWithdrawalBlockReason,
  hasMetShardCommitteePeriod,
} from "./index";

const ACTIVATION_EPOCH = 1000;
const MATURE_EPOCH = ACTIVATION_EPOCH + SHARD_COMMITTEE_PERIOD;
const IMMATURE_EPOCH = MATURE_EPOCH - 1;

const validator = (pendingWithdrawalChange = 0) => ({
  activationEpoch: ACTIVATION_EPOCH,
  pendingWithdrawalChange,
});

describe("hasMetShardCommitteePeriod", () => {
  it("is false one epoch before the period ends", () => {
    expect(hasMetShardCommitteePeriod(ACTIVATION_EPOCH, IMMATURE_EPOCH)).toBe(
      false,
    );
  });

  it("is true exactly when the period ends", () => {
    expect(hasMetShardCommitteePeriod(ACTIVATION_EPOCH, MATURE_EPOCH)).toBe(
      true,
    );
  });
});

describe.each([
  ["getExitBlockReason", getExitBlockReason, "an exit request"],
  [
    "getConsolidationSourceBlockReason",
    getConsolidationSourceBlockReason,
    "consolidation source",
  ],
])("%s", (_, getBlockReason, requirementText) => {
  it("returns null for a mature validator with no pending withdrawal", () => {
    expect(getBlockReason(validator(), MATURE_EPOCH)).toBeNull();
  });

  it("blocks a validator with a pending partial withdrawal", () => {
    expect(getBlockReason(validator(1), MATURE_EPOCH)).toMatch(
      /pending partial withdrawal/,
    );
  });

  it("blocks a validator that activated too recently", () => {
    const reason = getBlockReason(validator(), IMMATURE_EPOCH);
    expect(reason).toMatch(/activated too recently/);
    expect(reason).toContain(requirementText);
  });

  it("reports the pending withdrawal when both apply", () => {
    expect(getBlockReason(validator(1), IMMATURE_EPOCH)).toMatch(
      /pending partial withdrawal/,
    );
  });

  it("skips the activation check when the epoch is unknown", () => {
    expect(getBlockReason(validator(), undefined)).toBeNull();
    expect(getBlockReason(validator(1), undefined)).toMatch(
      /pending partial withdrawal/,
    );
  });
});

describe("getPartialWithdrawalBlockReason", () => {
  it("returns null for a mature validator", () => {
    expect(
      getPartialWithdrawalBlockReason(validator(), MATURE_EPOCH),
    ).toBeNull();
  });

  it("does not block on a pending partial withdrawal", () => {
    expect(
      getPartialWithdrawalBlockReason(validator(1), MATURE_EPOCH),
    ).toBeNull();
  });

  it("blocks a validator that activated too recently", () => {
    expect(
      getPartialWithdrawalBlockReason(validator(), IMMATURE_EPOCH),
    ).toMatch(/a withdrawal request will be processed/);
  });

  it("skips the activation check when the epoch is unknown", () => {
    expect(getPartialWithdrawalBlockReason(validator(), undefined)).toBeNull();
  });
});
