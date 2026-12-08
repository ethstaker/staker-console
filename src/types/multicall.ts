export interface MulticallData {
  target: `0x${string}`;
  allowFailure: boolean;
  value: bigint;
  callData: `0x${string}`;
}
