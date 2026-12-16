export type ForkResponse = {
  execution_optimistic: boolean;
  finalized: boolean;
  data: {
    previous_version: string;
    current_version: string;
    epoch: string;
  };
};

export type HeadResponse = {
  slot: string;
};
