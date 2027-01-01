import { ChainMismatchError } from "@/utils/deposit";
import { isValidPubkey } from "@/utils/hex";
import { PqRole } from "@/utils/pqRegistration";

export const PQ_VALIDATOR_REGISTRATION_BYTES = 2394;
export const PQ_BUILDER_REGISTRATION_BYTES = 2352;
export const PQ_CONSOLIDATION_BYTES = 128;

export type PqSubmissionKind = "registration" | "consolidation";

export interface PqSubmissionEntry {
  role: PqRole;
  kind: PqSubmissionKind;
  pubkey: `0x${string}`;
  calldata: `0x${string}`;
  sweepThreshold?: number;
  targetPubkey?: `0x${string}`;
}

export interface PqSubmissionFile {
  role: PqRole;
  entries: PqSubmissionEntry[];
}

export type PqTargetStatus = "inFile" | "own" | "external";

const roleLabel = (role: PqRole) =>
  role === "validator" ? "validators" : "builders";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const byteLength = (hex: string) => (hex.length - 2) / 2;

const isHex = (value: unknown): value is `0x${string}` =>
  typeof value === "string" &&
  value.length % 2 === 0 &&
  /^0x[0-9a-fA-F]*$/.test(value);

const shortenPubkey = (pubkey: string) =>
  `${pubkey.slice(0, 6)}...${pubkey.slice(-6)}`;

const formatList = (items: string[]) =>
  new Intl.ListFormat("en-US", { style: "long", type: "conjunction" }).format(
    items,
  );

const readSweepThreshold = (calldata: string): number => {
  const offset = 2 + 128 * 2;
  return parseInt(calldata.slice(offset, offset + 4), 16);
};

const parseEntry = (
  raw: unknown,
  position: number,
  chainId: number,
): PqSubmissionEntry => {
  const where = `Entry ${position}`;

  if (!isRecord(raw)) {
    throw new Error(`${where} is not an object`);
  }

  const { role, bls_pubkey, calldata, chain_id, target_pubkey } = raw;

  if (role !== "validator" && role !== "builder") {
    throw new Error(`${where} has an invalid role`);
  }

  if (typeof chain_id !== "number" || !Number.isInteger(chain_id)) {
    throw new Error(`${where} has an invalid chain_id`);
  }

  if (chain_id !== chainId) {
    throw new ChainMismatchError(
      `${where} is for chain ID ${chain_id}, not ${chainId}`,
      chain_id,
    );
  }

  if (!isValidPubkey(bls_pubkey)) {
    throw new Error(`${where} has an invalid bls_pubkey`);
  }

  if (!isHex(calldata)) {
    throw new Error(`${where} has invalid calldata`);
  }

  const pubkey = bls_pubkey.toLowerCase() as `0x${string}`;
  const data = calldata.toLowerCase() as `0x${string}`;

  if (data.slice(0, 98) !== pubkey) {
    throw new Error(`${where}: calldata does not match bls_pubkey`);
  }

  if (target_pubkey !== undefined) {
    if (role !== "validator") {
      throw new Error(`${where}: builders cannot consolidate`);
    }
    if (!isValidPubkey(target_pubkey)) {
      throw new Error(`${where} has an invalid target_pubkey`);
    }
    const target = target_pubkey.toLowerCase() as `0x${string}`;
    if (
      byteLength(data) !== PQ_CONSOLIDATION_BYTES ||
      !/^0+$/.test(data.slice(98, 162)) ||
      `0x${data.slice(162)}` !== target
    ) {
      throw new Error(
        `${where}: calldata is not a consolidation into target_pubkey`,
      );
    }
    if (target === pubkey) {
      throw new Error(`${where} consolidates into itself`);
    }
    return {
      role,
      kind: "consolidation",
      pubkey,
      calldata: data,
      targetPubkey: target,
    };
  }

  if (role === "builder") {
    if (byteLength(data) !== PQ_BUILDER_REGISTRATION_BYTES) {
      throw new Error(
        `${where}: builder registration calldata must be ${PQ_BUILDER_REGISTRATION_BYTES} bytes`,
      );
    }
    return { role, kind: "registration", pubkey, calldata: data };
  }

  if (byteLength(data) !== PQ_VALIDATOR_REGISTRATION_BYTES) {
    throw new Error(
      `${where}: validator registration calldata must be ${PQ_VALIDATOR_REGISTRATION_BYTES} bytes`,
    );
  }

  const sweepThreshold = readSweepThreshold(data);

  if (
    raw.sweep_threshold !== undefined &&
    raw.sweep_threshold !== sweepThreshold
  ) {
    throw new Error(`${where}: calldata does not match sweep_threshold`);
  }

  return {
    role,
    kind: "registration",
    pubkey,
    calldata: data,
    sweepThreshold,
  };
};

export const parsePqSubmissionFile = (
  data: unknown,
  chainId: number,
): PqSubmissionFile => {
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error(
      "Expected a non-empty list of registrations, as written by the ethstaker-deposit-cli pq-registration command",
    );
  }

  const entries = data.map((raw, i) => parseEntry(raw, i + 1, chainId));
  const role = entries[0].role;

  if (entries.some((entry) => entry.role !== role)) {
    throw new Error("The file mixes validator and builder registrations");
  }

  const positions = new Map<string, number>();
  entries.forEach((entry, i) => {
    if (positions.has(entry.pubkey)) {
      throw new Error(
        `${shortenPubkey(entry.pubkey)} appears more than once in the file`,
      );
    }
    positions.set(entry.pubkey, i);
  });

  entries.forEach((entry, i) => {
    if (!entry.targetPubkey) {
      return;
    }
    const targetPosition = positions.get(entry.targetPubkey);
    if (targetPosition === undefined) {
      return;
    }
    const target = entries[targetPosition];
    if (target.kind === "consolidation") {
      throw new Error(
        `Entry ${i + 1} consolidates into ${shortenPubkey(target.pubkey)}, which itself consolidates into another validator`,
      );
    }
    if (targetPosition > i) {
      throw new Error(
        `Entry ${i + 1} consolidates into ${shortenPubkey(target.pubkey)}, which registers later in the file. Its target must register first.`,
      );
    }
  });

  return { role, entries };
};

export const verifyPqSubmissionFile = (
  data: unknown,
  chainId: number,
  role: PqRole,
  ownPubkeys: Set<string>,
): PqSubmissionFile => {
  const file = parsePqSubmissionFile(data, chainId);

  if (file.role !== role) {
    throw new Error(
      `This file registers ${roleLabel(file.role)}. Submit it from the ${file.role} post-quantum registration page.`,
    );
  }

  const unowned = file.entries
    .map((entry) => entry.pubkey)
    .filter((pubkey) => !ownPubkeys.has(pubkey));

  if (unowned.length > 0) {
    const shown = unowned.slice(0, 3).map(shortenPubkey);
    if (unowned.length > 3) {
      shown.push(`${unowned.length - 3} more`);
    }
    throw new Error(
      `The file can only contain ${roleLabel(role)} associated with the connected wallet on this network. ${unowned.length === 1 ? "This one is" : "These are"} not: ${formatList(shown)}.`,
    );
  }

  return file;
};

export const getRemainingPqEntries = (
  file: PqSubmissionFile,
  submittedPubkeys: Set<string>,
): PqSubmissionEntry[] =>
  file.entries.filter((entry) => !submittedPubkeys.has(entry.pubkey));

export const getPqTargetStatus = (
  targetPubkey: string,
  file: PqSubmissionFile,
  ownPubkeys: Set<string>,
): PqTargetStatus => {
  const target = targetPubkey.toLowerCase();
  if (file.entries.some((entry) => entry.pubkey === target)) {
    return "inFile";
  }
  return ownPubkeys.has(target) ? "own" : "external";
};
