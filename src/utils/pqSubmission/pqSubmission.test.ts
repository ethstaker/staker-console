import { describe, expect, it } from "vitest";

import { ChainMismatchError } from "@/utils/deposit";

import {
  getPqTargetStatus,
  getRemainingPqEntries,
  parsePqSubmissionFile,
  verifyPqSubmissionFile,
} from ".";

const CHAIN_ID = 560048;
const pubkeyA = "0x" + "a1".repeat(48);
const pubkeyB = "0x" + "b2".repeat(48);
const pubkeyC = "0x" + "c3".repeat(48);
const external = "0x" + "e4".repeat(48);

const thresholdBytes = (eth: number) => eth.toString(16).padStart(4, "0");

const validatorRegistration = (pubkey: string, sweepThreshold = 0) => ({
  role: "validator",
  bls_pubkey: pubkey,
  sweep_threshold: sweepThreshold,
  calldata:
    pubkey +
    "11".repeat(80) +
    thresholdBytes(sweepThreshold) +
    "22".repeat(2264),
  chain_id: CHAIN_ID,
});

const builderRegistration = (pubkey: string) => ({
  role: "builder",
  bls_pubkey: pubkey,
  calldata: pubkey + "11".repeat(40) + "22".repeat(2264),
  chain_id: CHAIN_ID,
});

const consolidation = (pubkey: string, target: string) => ({
  role: "validator",
  bls_pubkey: pubkey,
  target_pubkey: target,
  calldata: pubkey + "00".repeat(32) + target.slice(2),
  chain_id: CHAIN_ID,
});

describe("parsePqSubmissionFile", () => {
  it("parses registrations and consolidations in order", () => {
    const file = parsePqSubmissionFile(
      [
        validatorRegistration(pubkeyA, 4096),
        consolidation(pubkeyB, pubkeyA),
        consolidation(pubkeyC, external),
      ],
      CHAIN_ID,
    );

    expect(file.role).toBe("validator");
    expect(file.entries.map((entry) => entry.kind)).toEqual([
      "registration",
      "consolidation",
      "consolidation",
    ]);
    expect(file.entries[0].sweepThreshold).toBe(4096);
    expect(file.entries[1].targetPubkey).toBe(pubkeyA);
    expect(file.entries[0].calldata.length).toBe(2 + 2394 * 2);
  });

  it("reads the sweep threshold as big-endian", () => {
    const entry = {
      ...validatorRegistration(pubkeyA),
      sweep_threshold: 2048,
      calldata: pubkeyA + "11".repeat(80) + "0800" + "22".repeat(2264),
    };
    const file = parsePqSubmissionFile([entry], CHAIN_ID);
    expect(file.entries[0].sweepThreshold).toBe(2048);
  });

  it("parses builder registrations", () => {
    const file = parsePqSubmissionFile(
      [builderRegistration(pubkeyA)],
      CHAIN_ID,
    );
    expect(file.role).toBe("builder");
    expect(file.entries[0].kind).toBe("registration");
  });

  it("normalizes keys and calldata to lowercase", () => {
    const upper = "0x" + "A1".repeat(48);
    const file = parsePqSubmissionFile(
      [validatorRegistration(upper)],
      CHAIN_ID,
    );
    expect(file.entries[0].pubkey).toBe(pubkeyA);
  });

  it("rejects an empty or non-list file", () => {
    expect(() => parsePqSubmissionFile([], CHAIN_ID)).toThrow();
    expect(() =>
      parsePqSubmissionFile({ role: "validator" }, CHAIN_ID),
    ).toThrow();
  });

  it("throws a chain mismatch for another network", () => {
    expect(() =>
      parsePqSubmissionFile([validatorRegistration(pubkeyA)], 1),
    ).toThrow(ChainMismatchError);
  });

  it("rejects calldata for another key", () => {
    expect(() =>
      parsePqSubmissionFile(
        [{ ...validatorRegistration(pubkeyA), bls_pubkey: pubkeyB }],
        CHAIN_ID,
      ),
    ).toThrow("does not match bls_pubkey");
  });

  it("rejects calldata of the wrong length", () => {
    const entry = validatorRegistration(pubkeyA);
    expect(() =>
      parsePqSubmissionFile(
        [{ ...entry, calldata: entry.calldata.slice(0, -2) }],
        CHAIN_ID,
      ),
    ).toThrow("2394 bytes");
    expect(() =>
      parsePqSubmissionFile(
        [{ ...builderRegistration(pubkeyA), calldata: entry.calldata }],
        CHAIN_ID,
      ),
    ).toThrow("2352 bytes");
  });

  it("rejects a sweep threshold that does not match the calldata", () => {
    expect(() =>
      parsePqSubmissionFile(
        [{ ...validatorRegistration(pubkeyA, 64), sweep_threshold: 32 }],
        CHAIN_ID,
      ),
    ).toThrow("sweep_threshold");
  });

  it("rejects a consolidation whose calldata names another target", () => {
    expect(() =>
      parsePqSubmissionFile(
        [{ ...consolidation(pubkeyB, pubkeyA), target_pubkey: pubkeyC }],
        CHAIN_ID,
      ),
    ).toThrow("not a consolidation into target_pubkey");
  });

  it("rejects mixed roles and duplicates", () => {
    expect(() =>
      parsePqSubmissionFile(
        [validatorRegistration(pubkeyA), builderRegistration(pubkeyB)],
        CHAIN_ID,
      ),
    ).toThrow("mixes");
    expect(() =>
      parsePqSubmissionFile(
        [validatorRegistration(pubkeyA), validatorRegistration(pubkeyA)],
        CHAIN_ID,
      ),
    ).toThrow("more than once");
  });

  it("rejects a target that registers later in the file", () => {
    expect(() =>
      parsePqSubmissionFile(
        [consolidation(pubkeyB, pubkeyA), validatorRegistration(pubkeyA)],
        CHAIN_ID,
      ),
    ).toThrow("registers later");
  });

  it("rejects a target that itself consolidates", () => {
    expect(() =>
      parsePqSubmissionFile(
        [consolidation(pubkeyA, external), consolidation(pubkeyB, pubkeyA)],
        CHAIN_ID,
      ),
    ).toThrow("itself consolidates");
  });
});

describe("verifyPqSubmissionFile", () => {
  const own = new Set([pubkeyA, pubkeyB]);

  it("accepts a file of the connected wallet's validators", () => {
    const file = verifyPqSubmissionFile(
      [validatorRegistration(pubkeyA), consolidation(pubkeyB, external)],
      CHAIN_ID,
      "validator",
      own,
    );
    expect(file.entries).toHaveLength(2);
  });

  it("rejects entries not associated with the connected wallet", () => {
    expect(() =>
      verifyPqSubmissionFile(
        [validatorRegistration(pubkeyA), validatorRegistration(pubkeyC)],
        CHAIN_ID,
        "validator",
        own,
      ),
    ).toThrow("associated with the connected wallet");
  });

  it("rejects a file for the other role", () => {
    expect(() =>
      verifyPqSubmissionFile(
        [builderRegistration(pubkeyA)],
        CHAIN_ID,
        "validator",
        own,
      ),
    ).toThrow("registers builders");
  });
});

describe("getRemainingPqEntries", () => {
  it("drops sent entries, while their targets still count as in the file", () => {
    const file = parsePqSubmissionFile(
      [
        validatorRegistration(pubkeyA),
        consolidation(pubkeyB, pubkeyA),
        consolidation(pubkeyC, pubkeyA),
      ],
      CHAIN_ID,
    );
    const remaining = getRemainingPqEntries(file, new Set([pubkeyA, pubkeyB]));

    expect(remaining.map((entry) => entry.pubkey)).toEqual([pubkeyC]);
    expect(getPqTargetStatus(pubkeyA, file, new Set())).toBe("inFile");
  });
});

describe("getPqTargetStatus", () => {
  const file = parsePqSubmissionFile(
    [validatorRegistration(pubkeyA), consolidation(pubkeyB, pubkeyA)],
    CHAIN_ID,
  );
  const own = new Set([pubkeyA, pubkeyB, pubkeyC]);

  it("classifies targets", () => {
    expect(getPqTargetStatus(pubkeyA, file, own)).toBe("inFile");
    expect(getPqTargetStatus(pubkeyC, file, own)).toBe("own");
    expect(getPqTargetStatus(external, file, own)).toBe("external");
  });
});
