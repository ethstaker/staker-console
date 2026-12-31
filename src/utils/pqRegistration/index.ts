import { Credentials, Validator, ValidatorStatus } from "@/types/validator";
import { isValidPubkey } from "@/utils/hex";

export type PqRole = "validator" | "builder";

export type PqOption = "sweep" | "consolidate";

export type PqEntryDraft = {
  pubkey: string;
  option: PqOption;
  sweepThreshold: string;
  consolidationTarget: string;
};

export type PqMetadataEntry = {
  pubkey: `0x${string}`;
  eb?: number;
  sweep_threshold?: number;
  consolidation_target?: `0x${string}`;
};

export type PqMetadata = {
  role: PqRole;
  chain_id: number;
  data: PqMetadataEntry[];
};

export const PQ_MIN_SWEEP_THRESHOLD_ETH = 32;
export const PQ_MAX_SWEEP_THRESHOLD_ETH = 8192;
export const PQ_MAX_EFFECTIVE_BALANCE_ETH = 8192;
export const PQ_MIN_VALIDATOR_EFFECTIVE_BALANCE_ETH = 17;
export const PQ_MAX_VALIDATOR_EFFECTIVE_BALANCE_ETH = 2048;
export const PQ_DEFAULT_EXECUTION_SWEEP_THRESHOLD_ETH = 32;
export const PQ_DEFAULT_COMPOUNDING_SWEEP_THRESHOLD_ETH = 2048;

export const getDefaultSweepThreshold = (credentials?: Credentials) =>
  credentials === Credentials.compounding
    ? PQ_DEFAULT_COMPOUNDING_SWEEP_THRESHOLD_ETH
    : PQ_DEFAULT_EXECUTION_SWEEP_THRESHOLD_ETH;

export type PqValidatorBalance = {
  pubkey: string;
  index: string;
  balance: number;
  effectiveBalance: number;
  credentials?: Credentials;
  status?: ValidatorStatus;
};

export type PqConsolidationRisk = {
  sourcePubkey: string;
  sourceIndex?: string;
  warnings: string[];
};

export type PqConsolidationOutcome = {
  targetPubkey: string;
  targetIndex?: string;
  isExternal: boolean;
  isTargetRegistering: boolean;
  sourceCount: number;
  movedBalance: number;
  combinedBalance?: number;
  sweepThreshold?: number;
  isDefaultThreshold: boolean;
  isRaisedThreshold: boolean;
  keptBalance?: number;
  sweptBalance?: number;
  exceedsMaxEffectiveBalance: boolean;
};

export const createDraft = (
  pubkey: string,
  credentials?: Credentials,
): PqEntryDraft => ({
  pubkey,
  option: "sweep",
  sweepThreshold: credentials
    ? String(getDefaultSweepThreshold(credentials))
    : "",
  consolidationTarget: "",
});

export const validateSweepThreshold = (value: string): string | undefined => {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Enter a sweep threshold";
  }
  if (!/^\d+$/.test(trimmed)) {
    return "Sweep threshold must be a whole number of ETH";
  }
  const amount = Number(trimmed);
  if (
    amount < PQ_MIN_SWEEP_THRESHOLD_ETH ||
    amount > PQ_MAX_SWEEP_THRESHOLD_ETH
  ) {
    return `Sweep threshold must be between ${PQ_MIN_SWEEP_THRESHOLD_ETH} and ${PQ_MAX_SWEEP_THRESHOLD_ETH} ETH`;
  }
  return undefined;
};

export const getSweepThresholdWarning = (
  value: string,
  effectiveBalance?: number,
): string | undefined => {
  if (validateSweepThreshold(value)) {
    return undefined;
  }
  const amount = Number(value.trim());
  if (effectiveBalance !== undefined && amount < effectiveBalance) {
    const formatted = `${effectiveBalance.toLocaleString("en-US")} ETH`;
    return `This validator has an effective balance of ${formatted}, and the threshold cannot be lower than that at the Izar fork. If the balance does not change, ${formatted} will be used instead of ${amount.toLocaleString("en-US")} ETH.`;
  }
  return undefined;
};

export const validateConsolidationTarget = (
  source: string,
  target: string,
): string | undefined => {
  const trimmed = target.trim();
  if (!trimmed) {
    return "Select a consolidation target";
  }
  if (!isValidPubkey(trimmed)) {
    return "Target must be a 0x-prefixed 48-byte public key";
  }
  if (trimmed.toLowerCase() === source.toLowerCase()) {
    return "A validator cannot consolidate into itself";
  }
  return undefined;
};

export const PQ_INELIGIBLE_STATUSES = [
  ValidatorStatus.active_exiting,
  ValidatorStatus.active_slashed,
  ValidatorStatus.exited_slashed,
  ValidatorStatus.exited_unslashed,
  ValidatorStatus.withdrawal_possible,
  ValidatorStatus.withdrawal_done,
];

const PQ_NOT_YET_ACTIVE_STATUSES = [
  ValidatorStatus.pending_initialized,
  ValidatorStatus.pending_queued,
  ValidatorStatus.unknown,
];

export const isNotYetActive = ({ status }: { status?: ValidatorStatus }) =>
  !!status && PQ_NOT_YET_ACTIVE_STATUSES.includes(status);

export const getConsolidationSourceWarning = (
  status?: ValidatorStatus,
): string | undefined =>
  isNotYetActive({ status })
    ? "This validator is not active yet. If it is still not active at the Izar fork, this consolidation will be ignored and the validator will be exited."
    : undefined;

export const getConsolidationTargetWarnings = (
  target: Pick<PqValidatorBalance, "index" | "status">,
  {
    isExternal,
    isRegistering,
  }: {
    isExternal: boolean;
    isRegistering: boolean;
  },
): string[] => {
  const warnings: string[] = [];
  if (isExternal) {
    warnings.push(
      `Validator ${target.index} is not associated with the connected wallet. It must be registered by its owner before you submit this consolidation, or it will be ignored and your validator will be exited at the Izar fork.`,
    );
  } else if (!isRegistering) {
    warnings.push(`Validator ${target.index} is not registering in this file.`);
  }
  if (isNotYetActive(target)) {
    warnings.push(
      `Validator ${target.index} is not active yet. Wait until it is active before submitting this consolidation, or it will be ignored.`,
    );
  }
  return warnings;
};

export const getConsolidationTargetIssue = (
  sourcePubkey: string,
  target: Validator,
): string | undefined => {
  if (target.pubkey.toLowerCase() === sourcePubkey.toLowerCase()) {
    return "Cannot consolidate into itself";
  }
  if (target.credentials === Credentials.bls) {
    return "Target must have 0x01 or 0x02 credentials";
  }
  if (PQ_INELIGIBLE_STATUSES.includes(target.status)) {
    return "Target is exiting or exited";
  }
  if (validateEffectiveBalance(target.effectiveBalance)) {
    return `Target's effective balance is outside ${PQ_MIN_VALIDATOR_EFFECTIVE_BALANCE_ETH} to ${PQ_MAX_VALIDATOR_EFFECTIVE_BALANCE_ETH} ETH, so it cannot register`;
  }
  return undefined;
};

export const removeDrafts = (
  drafts: Record<string, PqEntryDraft>,
  removed: Set<string>,
): Record<string, PqEntryDraft> => {
  const removedLower = new Set([...removed].map((p) => p.toLowerCase()));
  return Object.fromEntries(
    Object.entries(drafts)
      .filter(([pubkey]) => !removedLower.has(pubkey.toLowerCase()))
      .map(([pubkey, draft]): [string, PqEntryDraft] => [
        pubkey,
        removedLower.has(draft.consolidationTarget.trim().toLowerCase())
          ? { ...draft, consolidationTarget: "" }
          : draft,
      ]),
  );
};

export const getConsolidationSourcesByTarget = (
  drafts: PqEntryDraft[],
): Map<string, string[]> => {
  const sourcesByTarget = new Map<string, string[]>();
  drafts
    .filter((d) => d.option === "consolidate" && d.consolidationTarget.trim())
    .forEach((d) => {
      const target = d.consolidationTarget.trim().toLowerCase();
      sourcesByTarget.set(target, [
        ...(sourcesByTarget.get(target) ?? []),
        d.pubkey.toLowerCase(),
      ]);
    });
  return sourcesByTarget;
};

const roundToGwei = (eth: number) => Math.round(eth * 1e9) / 1e9;

export const getConsolidationOutcomes = (
  validators: PqValidatorBalance[],
  drafts: PqEntryDraft[],
  externalTargets: PqValidatorBalance[] = [],
): PqConsolidationOutcome[] => {
  const byPubkey = new Map(validators.map((v) => [v.pubkey.toLowerCase(), v]));
  const externalByPubkey = new Map(
    externalTargets.map((v) => [v.pubkey.toLowerCase(), v]),
  );
  const draftByPubkey = new Map(drafts.map((d) => [d.pubkey.toLowerCase(), d]));

  return [...getConsolidationSourcesByTarget(drafts).entries()].map(
    ([targetPubkey, sources]) => {
      const target = byPubkey.get(targetPubkey);
      const targetDraft = draftByPubkey.get(targetPubkey);
      const movedBalance = roundToGwei(
        sources.reduce(
          (total, source) => total + (byPubkey.get(source)?.balance ?? 0),
          0,
        ),
      );
      const isTargetRegistering =
        !!targetDraft && targetDraft.option !== "consolidate";
      const hasValidThreshold =
        targetDraft?.option === "sweep" &&
        !validateSweepThreshold(targetDraft.sweepThreshold);

      if (!target) {
        const external = externalByPubkey.get(targetPubkey);
        const combinedBalance = external
          ? roundToGwei(external.balance + movedBalance)
          : undefined;
        return {
          targetPubkey,
          targetIndex: external?.index,
          isExternal: true,
          isTargetRegistering,
          sourceCount: sources.length,
          movedBalance,
          combinedBalance,
          isDefaultThreshold: false,
          isRaisedThreshold: false,
          exceedsMaxEffectiveBalance:
            (combinedBalance ?? movedBalance) > PQ_MAX_EFFECTIVE_BALANCE_ETH,
        };
      }

      const combinedBalance = roundToGwei(target.balance + movedBalance);
      const registeredThreshold = hasValidThreshold
        ? Number(targetDraft.sweepThreshold.trim())
        : getDefaultSweepThreshold(target.credentials);
      const sweepThreshold = Math.max(
        registeredThreshold,
        target.effectiveBalance,
      );
      const keptBalance = Math.min(combinedBalance, sweepThreshold);

      return {
        targetPubkey,
        targetIndex: target.index,
        isExternal: false,
        isTargetRegistering,
        sourceCount: sources.length,
        movedBalance,
        combinedBalance,
        sweepThreshold,
        isDefaultThreshold:
          registeredThreshold === getDefaultSweepThreshold(target.credentials),
        isRaisedThreshold: sweepThreshold > registeredThreshold,
        keptBalance,
        sweptBalance: roundToGwei(combinedBalance - keptBalance),
        exceedsMaxEffectiveBalance:
          combinedBalance > PQ_MAX_EFFECTIVE_BALANCE_ETH,
      };
    },
  );
};

export const getConsolidationRisks = (
  validators: PqValidatorBalance[],
  drafts: PqEntryDraft[],
  externalTargets: PqValidatorBalance[] = [],
): PqConsolidationRisk[] => {
  const ownByPubkey = new Map(
    validators.map((v) => [v.pubkey.toLowerCase(), v]),
  );
  const externalByPubkey = new Map(
    externalTargets.map((v) => [v.pubkey.toLowerCase(), v]),
  );

  return drafts
    .filter((d) => d.option === "consolidate")
    .map((d) => {
      const source = ownByPubkey.get(d.pubkey.toLowerCase());
      const targetPubkey = d.consolidationTarget.trim().toLowerCase();
      const ownTarget = ownByPubkey.get(targetPubkey);
      const target = ownTarget ?? externalByPubkey.get(targetPubkey);
      const sourceWarning = getConsolidationSourceWarning(source?.status);
      return {
        sourcePubkey: d.pubkey,
        sourceIndex: source?.index,
        warnings: [
          ...(sourceWarning ? [sourceWarning] : []),
          ...(target
            ? getConsolidationTargetWarnings(target, {
                isExternal: !ownTarget,
                isRegistering: true,
              })
            : []),
        ],
      };
    })
    .filter((risk) => risk.warnings.length > 0);
};

export const validateEffectiveBalance = (
  effectiveBalance: number | undefined,
): string | undefined => {
  if (effectiveBalance === undefined) {
    return "Effective balance is unknown";
  }
  if (
    !Number.isInteger(effectiveBalance) ||
    effectiveBalance < PQ_MIN_VALIDATOR_EFFECTIVE_BALANCE_ETH ||
    effectiveBalance > PQ_MAX_VALIDATOR_EFFECTIVE_BALANCE_ETH
  ) {
    return `Effective balance must be a whole number from ${PQ_MIN_VALIDATOR_EFFECTIVE_BALANCE_ETH} to ${PQ_MAX_VALIDATOR_EFFECTIVE_BALANCE_ETH} ETH`;
  }
  return undefined;
};

export const validateDraft = (
  role: PqRole,
  draft: PqEntryDraft,
  effectiveBalance?: number,
): string | undefined => {
  if (!isValidPubkey(draft.pubkey)) {
    return "Invalid public key";
  }
  if (role === "builder") {
    return undefined;
  }
  const effectiveBalanceError = validateEffectiveBalance(effectiveBalance);
  if (effectiveBalanceError) {
    return effectiveBalanceError;
  }
  if (draft.option === "sweep") {
    return validateSweepThreshold(draft.sweepThreshold);
  }
  return validateConsolidationTarget(draft.pubkey, draft.consolidationTarget);
};

export const orderConsolidationsLast = (
  drafts: PqEntryDraft[],
): PqEntryDraft[] => [
  ...drafts.filter((d) => d.option !== "consolidate"),
  ...drafts.filter((d) => d.option === "consolidate"),
];

export const buildPqMetadata = (
  chainId: number,
  role: PqRole,
  drafts: PqEntryDraft[],
  effectiveBalances: Map<string, number> = new Map(),
): PqMetadata => {
  const seen = new Set<string>();
  const sourcesByTarget =
    role === "validator"
      ? getConsolidationSourcesByTarget(drafts)
      : new Map<string, string[]>();
  const ordered =
    role === "validator" ? orderConsolidationsLast(drafts) : drafts;

  const data = ordered.map((draft) => {
    const effectiveBalance = effectiveBalances.get(draft.pubkey.toLowerCase());
    const error = validateDraft(role, draft, effectiveBalance);
    if (error) {
      throw new Error(`${draft.pubkey}: ${error}`);
    }

    const pubkey = draft.pubkey.toLowerCase() as `0x${string}`;
    if (seen.has(pubkey)) {
      throw new Error(`${pubkey}: duplicate entry`);
    }
    seen.add(pubkey);

    const entry: PqMetadataEntry =
      role === "validator" ? { pubkey, eb: effectiveBalance } : { pubkey };
    if (role === "validator" && draft.option === "sweep") {
      entry.sweep_threshold = Number(draft.sweepThreshold.trim());
    }
    if (role === "validator" && draft.option === "consolidate") {
      const target = draft.consolidationTarget.trim().toLowerCase();
      if (sourcesByTarget.has(pubkey)) {
        throw new Error(
          `${pubkey}: cannot consolidate while other validators consolidate into it`,
        );
      }
      entry.consolidation_target = target as `0x${string}`;
    }
    return entry;
  });

  return { role, chain_id: chainId, data };
};

export const getPqMetadataFileName = (role: PqRole, date = new Date()) =>
  `pq_registration_metadata-${role}-${Math.floor(date.getTime() / 1000)}.json`;
