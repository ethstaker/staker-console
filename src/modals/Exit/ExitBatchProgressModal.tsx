import React from "react";
import { useNavigate } from "react-router-dom";

import { useValidators } from "@/hooks/useValidators";
import { BatchProgressModal } from "@/modals/BatchProgressModal";
import { Validator } from "@/types";
import { generateWithdrawalCalldata } from "@/utils/withdraw";

interface ExitBatchProgressModalProps {
  open: boolean;
  onClose: () => void;
  onSubmitted: (pubkeys: string[]) => void;
  onUseSync: () => void;
  validators: Validator[];
}

export const ExitBatchProgressModal: React.FC<ExitBatchProgressModalProps> = ({
  open,
  onClose,
  onSubmitted,
  onUseSync,
  validators,
}) => {
  const { refetch: refetchValidators } = useValidators();
  const navigate = useNavigate();

  return (
    <BatchProgressModal
      buildRequests={() =>
        validators.map((validator) => ({
          pubkey: validator.pubkey,
          data: generateWithdrawalCalldata(validator.pubkey, "0"),
        }))
      }
      contractType="Withdrawal"
      description="Once each transaction is confirmed its exit requests will be processed by the Beacon Chain and then added to the exit queue."
      label="exit request"
      onClose={onClose}
      onFinish={() => {
        refetchValidators();
        navigate("/dashboard");
      }}
      onSubmitted={onSubmitted}
      onUseSync={onUseSync}
      open={open}
      requestKind="withdrawal"
      title="Exit"
    />
  );
};
