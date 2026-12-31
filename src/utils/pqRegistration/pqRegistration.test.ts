import { describe, it, expect } from "vitest";

import { Credentials, Validator, ValidatorStatus } from "@/types/validator";

import {
  buildPqMetadata,
  createDraft,
  getConsolidationSourcesByTarget,
  getConsolidationOutcomes,
  getConsolidationRisks,
  getConsolidationTargetIssue,
  getConsolidationTargetWarnings,
  getDefaultSweepThreshold,
  removeDrafts,
  getPqMetadataFileName,
  getSweepThresholdWarning,
  validateConsolidationTarget,
  validateDraft,
  validateSweepThreshold,
} from "./index";

const source =
  "0xA1D1AD0714035353258038E964AE9675DC0252EE22CEA896825C01458E1807BFAD2F9969338798548D9858A571F7425C";
const target = "0x" + "b2".repeat(48);

describe("validateSweepThreshold", () => {
  it("accepts whole ETH values from 32 to 8192", () => {
    expect(validateSweepThreshold("32")).toBeUndefined();
    expect(validateSweepThreshold("8192")).toBeUndefined();
    expect(validateSweepThreshold(" 1000 ")).toBeUndefined();
  });

  it("requires a value", () => {
    expect(validateSweepThreshold("")).toBeDefined();
    expect(validateSweepThreshold("  ")).toBeDefined();
  });

  it("rejects fractional and non-numeric input", () => {
    expect(validateSweepThreshold("100.5")).toBeDefined();
    expect(validateSweepThreshold("1e3")).toBeDefined();
    expect(validateSweepThreshold("-64")).toBeDefined();
  });

  it("rejects values outside the range the CLI accepts", () => {
    expect(validateSweepThreshold("0")).toBeDefined();
    expect(validateSweepThreshold("31")).toBeDefined();
    expect(validateSweepThreshold("8193")).toBeDefined();
  });
});

describe("getSweepThresholdWarning", () => {
  it("warns that a threshold below the effective balance will be raised", () => {
    expect(getSweepThresholdWarning("64", 2000)).toMatch(
      /2,000 ETH will be used instead of 64 ETH/,
    );
    expect(getSweepThresholdWarning("100", 100)).toBeUndefined();
    expect(getSweepThresholdWarning("128", 100)).toBeUndefined();
  });

  it("does not warn without a balance or on invalid input", () => {
    expect(getSweepThresholdWarning("64")).toBeUndefined();
    expect(getSweepThresholdWarning("abc", 100)).toBeUndefined();
    expect(getSweepThresholdWarning("", 100)).toBeUndefined();
  });
});

describe("validateConsolidationTarget", () => {
  it("accepts a different well-formed pubkey", () => {
    expect(validateConsolidationTarget(source, target)).toBeUndefined();
  });

  it("rejects malformed pubkeys", () => {
    expect(validateConsolidationTarget(source, "")).toBeDefined();
    expect(validateConsolidationTarget(source, "0x1234")).toBeDefined();
  });

  it("rejects consolidating into itself regardless of case", () => {
    expect(
      validateConsolidationTarget(source, source.toLowerCase()),
    ).toBeDefined();
  });
});

const makeValidator = (overrides: Partial<Validator>): Validator => ({
  index: "1",
  pubkey: target as `0x${string}`,
  credentials: Credentials.compounding,
  withdrawalAddress: "0x0000000000000000000000000000000000000001",
  totalBalance: 32,
  effectiveBalance: 32,
  activationEpoch: 0,
  pendingDepositChange: 0,
  pendingWithdrawalChange: 0,
  status: ValidatorStatus.active_ongoing,
  ...overrides,
});

describe("getConsolidationTargetWarnings", () => {
  const own = {
    isExternal: false,
    isRegistering: true,
  };

  it("does not warn for an active target registering in this file", () => {
    expect(getConsolidationTargetWarnings(makeValidator({}), own)).toEqual([]);
  });

  it.each([
    ValidatorStatus.pending_initialized,
    ValidatorStatus.pending_queued,
    ValidatorStatus.unknown,
  ])("warns when the target is not active yet (%s)", (status) => {
    expect(
      getConsolidationTargetWarnings(makeValidator({ status }), own),
    ).toEqual([expect.stringMatching(/not active yet/)]);
  });

  it("warns that an external target must already be registered", () => {
    expect(
      getConsolidationTargetWarnings(makeValidator({}), {
        isExternal: true,
        isRegistering: false,
      }),
    ).toEqual([expect.stringMatching(/must be registered by its owner/)]);
  });

  it("gives both warnings for a pending external target", () => {
    expect(
      getConsolidationTargetWarnings(
        makeValidator({ status: ValidatorStatus.pending_queued }),
        { isExternal: true, isRegistering: false },
      ),
    ).toHaveLength(2);
  });
});

describe("getConsolidationRisks", () => {
  const validator = (
    pubkey: string,
    index: string,
    status: ValidatorStatus,
  ) => ({
    pubkey,
    index,
    balance: 32,
    effectiveBalance: 32,
    status,
  });
  const active = ValidatorStatus.active_ongoing;
  const pending = ValidatorStatus.pending_queued;
  const draft = {
    ...createDraft(source),
    option: "consolidate" as const,
    consolidationTarget: target,
  };

  it("leaves out an active target that is not registering in this file", () => {
    expect(
      getConsolidationRisks(
        [validator(source, "1", active), validator(target, "2", active)],
        [draft],
      ),
    ).toEqual([]);
  });

  it("reports a source and a target that are not active yet", () => {
    const [risk] = getConsolidationRisks(
      [validator(source, "1", pending), validator(target, "2", pending)],
      [draft],
    );
    expect(risk.sourceIndex).toBe("1");
    expect(risk.warnings).toHaveLength(2);
  });

  it("reports an external target", () => {
    const [risk] = getConsolidationRisks(
      [validator(source, "1", active)],
      [draft],
      [validator(target, "2", active)],
    );
    expect(risk.warnings).toEqual([
      expect.stringMatching(/must be registered by its owner/),
    ]);
  });

  it("ignores validators that are not consolidating", () => {
    expect(
      getConsolidationRisks(
        [validator(source, "1", pending)],
        [createDraft(source)],
      ),
    ).toEqual([]);
  });
});

describe("getConsolidationTargetIssue", () => {
  it("accepts an active 0x02 validator", () => {
    expect(
      getConsolidationTargetIssue(source, makeValidator({})),
    ).toBeUndefined();
  });

  it("accepts a pending 0x02 validator", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ status: ValidatorStatus.pending_queued }),
      ),
    ).toBeUndefined();
  });

  it("accepts 0x01 targets and rejects 0x00 targets", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ credentials: Credentials.execution }),
      ),
    ).toBeUndefined();
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ credentials: Credentials.bls }),
      ),
    ).toBeDefined();
  });

  it("rejects exiting or exited targets", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ status: ValidatorStatus.active_exiting }),
      ),
    ).toBeDefined();
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ status: ValidatorStatus.withdrawal_done }),
      ),
    ).toBeDefined();
  });

  it("rejects slashed targets", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ status: ValidatorStatus.active_slashed }),
      ),
    ).toBeDefined();
  });

  it("rejects targets whose effective balance cannot register", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ effectiveBalance: 16 }),
      ),
    ).toBeDefined();
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ effectiveBalance: 0 }),
      ),
    ).toBeDefined();
  });

  it("rejects the source itself regardless of case", () => {
    expect(
      getConsolidationTargetIssue(
        source,
        makeValidator({ pubkey: source.toLowerCase() as `0x${string}` }),
      ),
    ).toBeDefined();
  });
});

describe("getConsolidationSourcesByTarget", () => {
  const third = "0x" + "c3".repeat(48);

  it("groups consolidating sources by lowercased target", () => {
    const result = getConsolidationSourcesByTarget([
      {
        ...createDraft(source),
        option: "consolidate",
        consolidationTarget: target.toUpperCase().replace("0X", "0x"),
      },
      {
        ...createDraft(third),
        option: "consolidate",
        consolidationTarget: target,
      },
    ]);
    expect(result.get(target)).toEqual([source.toLowerCase(), third]);
  });

  it("ignores drafts without a consolidation target", () => {
    const result = getConsolidationSourcesByTarget([
      { ...createDraft(source), option: "consolidate" },
      { ...createDraft(third), option: "sweep", consolidationTarget: target },
    ]);
    expect(result.size).toBe(0);
  });
});

describe("removeDrafts", () => {
  const third = "0x" + "c3".repeat(48);

  it("removes the drafts and clears targets that pointed at them", () => {
    const result = removeDrafts(
      {
        [source]: createDraft(source),
        [target]: {
          ...createDraft(target),
          option: "consolidate",
          consolidationTarget: source.toLowerCase(),
        },
        [third]: {
          ...createDraft(third),
          option: "consolidate",
          consolidationTarget: target,
        },
      },
      new Set([source]),
    );

    expect(Object.keys(result)).toEqual([target, third]);
    expect(result[target]).toMatchObject({
      option: "consolidate",
      consolidationTarget: "",
    });
    expect(result[third].consolidationTarget).toBe(target);
  });
});

describe("createDraft", () => {
  it("pre-fills the sweep threshold from the credentials", () => {
    expect(createDraft(source, Credentials.execution)).toMatchObject({
      option: "sweep",
      sweepThreshold: "32",
    });
    expect(createDraft(source, Credentials.compounding)).toMatchObject({
      option: "sweep",
      sweepThreshold: "2048",
    });
  });
});

describe("getDefaultSweepThreshold", () => {
  it("defaults 0x01 validators to 32 ETH and 0x02 validators to 2048 ETH", () => {
    expect(getDefaultSweepThreshold(Credentials.execution)).toBe(32);
    expect(getDefaultSweepThreshold(Credentials.compounding)).toBe(2048);
  });
});

describe("getConsolidationOutcomes", () => {
  const third = "0x" + "c3".repeat(48);
  const validators = [
    {
      pubkey: source,
      index: "1",
      balance: 2048,
      effectiveBalance: 2048,
      credentials: Credentials.compounding,
    },
    {
      pubkey: target,
      index: "2",
      balance: 2048,
      effectiveBalance: 2048,
      credentials: Credentials.compounding,
    },
    {
      pubkey: third,
      index: "3",
      balance: 32,
      effectiveBalance: 32,
      credentials: Credentials.execution,
    },
  ];
  const consolidate = (pubkey: string, into: string) => ({
    ...createDraft(pubkey),
    option: "consolidate" as const,
    consolidationTarget: into,
  });

  it("sweeps everything above the target's default threshold", () => {
    const [outcome] = getConsolidationOutcomes(validators, [
      consolidate(source, target),
      consolidate(third, target),
      createDraft(target, Credentials.compounding),
    ]);
    expect(outcome).toMatchObject({
      targetIndex: "2",
      isTargetRegistering: true,
      sourceCount: 2,
      movedBalance: 2080,
      combinedBalance: 4128,
      sweepThreshold: 2048,
      isDefaultThreshold: true,
      keptBalance: 2048,
      sweptBalance: 2080,
      exceedsMaxEffectiveBalance: false,
    });
  });

  it("uses the target's custom threshold", () => {
    const [outcome] = getConsolidationOutcomes(validators, [
      consolidate(source, target),
      { ...createDraft(target), option: "sweep", sweepThreshold: "8192" },
    ]);
    expect(outcome).toMatchObject({
      combinedBalance: 4096,
      sweepThreshold: 8192,
      isDefaultThreshold: false,
      keptBalance: 4096,
      sweptBalance: 0,
    });
  });

  it("raises a threshold below the target's effective balance to that balance", () => {
    const [outcome] = getConsolidationOutcomes(validators, [
      consolidate(third, target),
      { ...createDraft(target), option: "sweep", sweepThreshold: "64" },
    ]);
    expect(outcome).toMatchObject({
      combinedBalance: 2080,
      sweepThreshold: 2048,
      isDefaultThreshold: false,
      isRaisedThreshold: true,
      keptBalance: 2048,
      sweptBalance: 32,
    });
  });

  it("uses actual balances for amounts and the effective balance for the threshold", () => {
    const actual = validators.map((v) => ({
      ...v,
      balance: v.effectiveBalance + 0.41,
    }));
    const [outcome] = getConsolidationOutcomes(actual, [
      consolidate(third, target),
      { ...createDraft(target), option: "sweep", sweepThreshold: "64" },
    ]);
    expect(outcome).toMatchObject({
      movedBalance: 32.41,
      combinedBalance: 2080.82,
      sweepThreshold: 2048,
      keptBalance: 2048,
      sweptBalance: 32.82,
    });
  });

  it("sweeps the rewards of 255 validators that fill a target to 8192 ETH", () => {
    const sources = Array.from({ length: 255 }, (_, i) => ({
      pubkey: "0x" + i.toString(16).padStart(96, "0"),
      index: String(i + 10),
      balance: 32.01,
      effectiveBalance: 32,
      credentials: Credentials.execution,
    }));
    const [outcome] = getConsolidationOutcomes(
      [
        ...sources,
        {
          pubkey: target,
          index: "2",
          balance: 32.01,
          effectiveBalance: 32,
          credentials: Credentials.execution,
        },
      ],
      [
        ...sources.map((v) => consolidate(v.pubkey, target)),
        { ...createDraft(target), option: "sweep", sweepThreshold: "8192" },
      ],
    );
    expect(outcome).toMatchObject({
      combinedBalance: 8194.56,
      keptBalance: 8192,
      sweptBalance: 2.56,
      exceedsMaxEffectiveBalance: true,
    });
  });

  it("flags combined balances above 8192 ETH", () => {
    const heavy = validators.map((v) => ({
      ...v,
      balance: 4096,
      effectiveBalance: 4096,
    }));
    const [outcome] = getConsolidationOutcomes(heavy, [
      consolidate(source, target),
      consolidate(third, target),
      { ...createDraft(target), option: "sweep", sweepThreshold: "8192" },
    ]);
    expect(outcome).toMatchObject({
      combinedBalance: 12288,
      keptBalance: 8192,
      sweptBalance: 4096,
      exceedsMaxEffectiveBalance: true,
    });
  });

  it("combines an external target's known balance without a threshold", () => {
    const external = "0x" + "d4".repeat(48);
    const [outcome] = getConsolidationOutcomes(
      validators,
      [consolidate(source, external)],
      [
        {
          pubkey: external,
          index: "9",
          balance: 7000,
          effectiveBalance: 7000,
          credentials: Credentials.compounding,
        },
      ],
    );
    expect(outcome).toMatchObject({
      targetIndex: "9",
      isExternal: true,
      movedBalance: 2048,
      combinedBalance: 9048,
      exceedsMaxEffectiveBalance: true,
    });
    expect(outcome.sweepThreshold).toBeUndefined();
    expect(outcome.sweptBalance).toBeUndefined();
  });

  it("reports only moved balance for a target outside the wallet", () => {
    const external = "0x" + "d4".repeat(48);
    const [outcome] = getConsolidationOutcomes(validators, [
      consolidate(source, external),
    ]);
    expect(outcome).toMatchObject({
      isTargetRegistering: false,
      movedBalance: 2048,
    });
    expect(outcome.combinedBalance).toBeUndefined();
    expect(outcome.sweptBalance).toBeUndefined();
  });
});

describe("validateDraft", () => {
  it("ignores sweep and consolidation inputs for builders", () => {
    expect(
      validateDraft("builder", {
        ...createDraft(source),
        option: "sweep",
        sweepThreshold: "nope",
      }),
    ).toBeUndefined();
  });

  it("only validates the selected option", () => {
    expect(
      validateDraft(
        "validator",
        {
          ...createDraft(source),
          option: "sweep",
          sweepThreshold: "64",
          consolidationTarget: "garbage",
        },
        32,
      ),
    ).toBeUndefined();
  });

  it("requires a validator effective balance from 17 to 2048 ETH", () => {
    const draft = createDraft(source, Credentials.execution);
    expect(validateDraft("validator", draft)).toBeDefined();
    expect(validateDraft("validator", draft, 16)).toBeDefined();
    expect(validateDraft("validator", draft, 17)).toBeUndefined();
    expect(validateDraft("validator", draft, 2048)).toBeUndefined();
    expect(validateDraft("validator", draft, 2049)).toBeDefined();
    expect(validateDraft("validator", draft, 31.5)).toBeDefined();
  });

  it("does not require an effective balance for builders", () => {
    expect(validateDraft("builder", createDraft(source))).toBeUndefined();
  });
});

describe("buildPqMetadata", () => {
  const third = "0x" + "c3".repeat(48);
  const balances = new Map([
    [source.toLowerCase(), 32],
    [target, 2048],
    [third, 64],
  ]);
  const register = (pubkey: string) =>
    createDraft(pubkey, Credentials.execution);
  const consolidate = (pubkey: string, into: string) => ({
    ...createDraft(pubkey),
    option: "consolidate" as const,
    consolidationTarget: into,
  });

  it("includes eb and the pre-filled sweep threshold", () => {
    expect(
      buildPqMetadata(1, "validator", [register(source)], balances),
    ).toEqual({
      role: "validator",
      chain_id: 1,
      data: [{ pubkey: source.toLowerCase(), eb: 32, sweep_threshold: 32 }],
    });
  });

  it("emits only the field for the chosen option", () => {
    const result = buildPqMetadata(
      1,
      "validator",
      [
        {
          ...createDraft(source),
          option: "sweep",
          sweepThreshold: "256",
          consolidationTarget: target,
        },
        {
          ...createDraft(third),
          option: "consolidate",
          sweepThreshold: "256",
          consolidationTarget: source,
        },
      ],
      balances,
    );

    expect(result.data).toEqual([
      { pubkey: source.toLowerCase(), eb: 32, sweep_threshold: 256 },
      { pubkey: third, eb: 64, consolidation_target: source.toLowerCase() },
    ]);
  });

  it("lists registering validators first, then consolidations, keeping order within each", () => {
    const fourth = "0x" + "e5".repeat(48);
    const result = buildPqMetadata(
      1,
      "validator",
      [
        consolidate(source, third),
        register(fourth),
        consolidate(target, third),
        register(third),
      ],
      new Map([...balances, [fourth, 32]]),
    );

    expect(result.data.map((e) => e.pubkey)).toEqual([
      fourth,
      third,
      source.toLowerCase(),
      target,
    ]);
  });

  it("lists consolidations last when the target is not in the file", () => {
    const external = "0x" + "d4".repeat(48);
    const result = buildPqMetadata(
      1,
      "validator",
      [consolidate(source, external), register(third)],
      balances,
    );

    expect(result.data.map((e) => e.pubkey)).toEqual([
      third,
      source.toLowerCase(),
    ]);
  });

  it("emits only pubkeys for builders", () => {
    const result = buildPqMetadata(1, "builder", [
      { ...createDraft(source), option: "sweep", sweepThreshold: "64" },
    ]);
    expect(result).toEqual({
      role: "builder",
      chain_id: 1,
      data: [{ pubkey: source.toLowerCase() }],
    });
  });

  it("throws on invalid entries", () => {
    expect(() =>
      buildPqMetadata(
        1,
        "validator",
        [{ ...createDraft(source), option: "sweep", sweepThreshold: "8193" }],
        balances,
      ),
    ).toThrow();
  });

  it("throws on an out-of-range effective balance", () => {
    expect(() =>
      buildPqMetadata(
        1,
        "validator",
        [createDraft(source)],
        new Map([[source.toLowerCase(), 16]]),
      ),
    ).toThrow(/Effective balance/);
  });

  it("throws when a consolidation target itself consolidates", () => {
    expect(() =>
      buildPqMetadata(
        1,
        "validator",
        [consolidate(source, target), consolidate(target, third)],
        balances,
      ),
    ).toThrow(/consolidate into it/);
  });

  it("does not limit the number of consolidations into one target", () => {
    const pubkeys = Array.from(
      { length: 300 },
      (_, i) => "0x" + i.toString(16).padStart(96, "0"),
    );
    const result = buildPqMetadata(
      1,
      "validator",
      pubkeys.map((pubkey) => consolidate(pubkey, target)),
      new Map(pubkeys.map((pubkey) => [pubkey, 20])),
    );

    expect(result.data).toHaveLength(300);
  });

  it("throws on duplicate pubkeys", () => {
    expect(() =>
      buildPqMetadata(
        1,
        "validator",
        [register(source), register(source.toLowerCase())],
        balances,
      ),
    ).toThrow(/duplicate/);
  });
});

describe("getPqMetadataFileName", () => {
  it("includes role and unix timestamp", () => {
    expect(
      getPqMetadataFileName("validator", new Date(1_700_000_000_000)),
    ).toBe("pq_registration_metadata-validator-1700000000.json");
  });
});
