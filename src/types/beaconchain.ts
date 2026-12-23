export type Fork = {
  previous_version: string;
  current_version: string;
  epoch: string;
};

export type ForkResponse = {
  execution_optimistic: boolean;
  finalized: boolean;
  data: Fork;
};

export type HeadResponse = {
  slot: string;
};
