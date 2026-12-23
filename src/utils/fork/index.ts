import { Fork } from "@/types";

const forkOrdinal = (version: string): number | undefined => {
  const hex = version.replace(/^0x/i, "");
  if (!/^[0-9a-fA-F]{8}$/.test(hex)) {
    return undefined;
  }
  return parseInt(hex.slice(0, 2), 16);
};

export const isForkVersionActive = (
  currentVersion: string,
  forkVersion: string,
): boolean => {
  const current = forkOrdinal(currentVersion);
  const target = forkOrdinal(forkVersion);
  if (current === undefined || target === undefined) {
    return false;
  }
  return current >= target;
};

export const getActiveForkVersion = (
  fork: Fork,
  currentEpoch: number,
): string =>
  currentEpoch >= Number(fork.epoch)
    ? fork.current_version
    : fork.previous_version;
