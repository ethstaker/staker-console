import { Box, CircularProgress, Collapse, Typography } from "@mui/material";
import BigNumber from "bignumber.js";
import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { ExplorerLink } from "@/components/ExplorerLink";
import { TransactionDetail } from "@/components/TransactionDetail";
import { TransactionStatus } from "@/components/TransactionState";
import { useTransactions } from "@/hooks/useTransactions";
import { useValidators } from "@/hooks/useValidators";
import { useWithdraw } from "@/hooks/useWithdraw";
import { ProgressModal } from "@/modals/ProgressModal";
import { Transaction, TransactionState, WithdrawalEntry } from "@/types";

interface WithdrawTransaction extends Transaction {
  amount: string;
}

interface PartialWithdrawProgressModalProps {
  maxFee: bigint;
  open: boolean;
  onClose: (submittedPubkeys: string[]) => void;
  onFeeAccepted: (fee: bigint) => void;
  withdrawals: WithdrawalEntry[];
}

export const PartialWithdrawProgressModal: React.FC<
  PartialWithdrawProgressModalProps
> = ({ maxFee, open, onClose, onFeeAccepted, withdrawals }) => {
  const { refetch: refetchValidators } = useValidators();
  const { contractAddress, sendWithdraw, reset, ...withdrawProps } =
    useWithdraw(maxFee);

  const navigate = useNavigate();

  const [expandedValidator, setExpandedValidator] = useState<number | null>(
    null,
  );

  const processTransaction = useMemo(
    () => (transaction: WithdrawTransaction, approvedFee?: bigint) => {
      sendWithdraw(
        transaction.validator.pubkey,
        transaction.amount,
        approvedFee,
      );
    },
    [sendWithdraw],
  );

  const {
    allCompleted,
    completedCount,
    handleRetry,
    handleSkip,
    submittedPubkeys,
    transactions,
    setTransactions,
  } = useTransactions<WithdrawTransaction>({
    open,
    setExpandedValidator,
    processTransaction,
    reset,
    ...withdrawProps,
  });

  // Initialize transactions when validators change
  useEffect(() => {
    if (withdrawals.length > 0 && open) {
      const initialTransactions: WithdrawTransaction[] = withdrawals.map(
        (withdrawal) => ({
          validator: withdrawal.validator,
          amount: withdrawal.withdrawalAmount,
          state: TransactionState.pending,
        }),
      );

      setTransactions(initialTransactions);
    } else {
      setTransactions([]);
    }
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- seeds the list once per open; withdrawals is a new array every render, so listing it would re-seed and wipe in-flight progress
  }, [open]);

  const handleRowClick = (index: number, state: TransactionState) => {
    // Only allow clicking on completed, error, review, or skip states
    if (
      [
        TransactionState.success,
        TransactionState.error,
        TransactionState.review,
        TransactionState.skip,
      ].includes(state)
    ) {
      setExpandedValidator(expandedValidator === index ? null : index);
    }
  };

  const handleModalClose = () => {
    if (allCompleted) {
      refetchValidators();
      navigate("/dashboard");
    } else {
      onClose(submittedPubkeys);
    }
  };

  if (!open) return null;

  return (
    <ProgressModal
      open={open}
      onClose={handleModalClose}
      success={allCompleted}
      title={`Withdrawal Transactions (${completedCount}/${transactions.length} successful)`}
    >
      <Box className="px-6">
        <Typography
          className="mb-6 text-secondaryText"
          sx={{ lineHeight: 1.6 }}
        >
          {allCompleted
            ? completedCount === transactions.length
              ? "All partial withdrawal requests have been completed!"
              : `${completedCount} validators withdrawn successfully. ${
                  transactions.length - completedCount
                } requests encountered errors and were skipped.`
            : "Withdrawing funds from your validators."}
        </Typography>

        <Box
          sx={{
            backgroundColor: "#171717",
            borderRadius: 1,
            mb: 4,
          }}
        >
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: "1fr 80px 120px",
              gap: 2,
              p: 2,
              borderBottom: "1px solid #404040",
              backgroundColor: "#1a1a1a",
              borderRadius: "4px 4px 0 0",
            }}
          >
            <Typography className="text-sm font-semibold text-secondaryText">
              Public Key
            </Typography>
            <Typography className="text-sm font-semibold text-secondaryText">
              Amount
            </Typography>
            <Typography className="text-sm font-semibold text-secondaryText">
              Status
            </Typography>
          </Box>

          <Box sx={{ maxHeight: "400px", overflowY: "auto" }}>
            {transactions.map((tx, index) => (
              <Box key={tx.validator.pubkey}>
                <Box
                  onClick={() => handleRowClick(index, tx.state)}
                  sx={{
                    display: "grid",
                    gridTemplateColumns: "1fr 80px 120px",
                    gap: 2,
                    p: 2,
                    borderBottom:
                      index < transactions.length - 1 &&
                      expandedValidator !== index
                        ? "1px solid #404040"
                        : "none",
                    backgroundColor: "transparent",
                    cursor:
                      tx.state === TransactionState.success ||
                      tx.state === TransactionState.error ||
                      tx.state === TransactionState.review ||
                      tx.state === TransactionState.skip
                        ? "pointer"
                        : "default",
                    "&:hover": {
                      backgroundColor:
                        tx.state === TransactionState.success ||
                        tx.state === TransactionState.error ||
                        tx.state === TransactionState.review ||
                        tx.state === TransactionState.skip
                          ? "rgba(255, 255, 255, 0.05)"
                          : "rgba(255, 255, 255, 0.02)",
                    },
                    alignItems: "center",
                  }}
                >
                  <Box>
                    <ExplorerLink
                      hash={tx.validator.pubkey as `0x${string}`}
                      shorten={true}
                      type="publickey"
                    />
                  </Box>

                  <Typography className="font-mono text-sm text-white">
                    {new BigNumber(tx.amount).toFixed(4)}
                  </Typography>

                  <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                    {(tx.state === TransactionState.signing ||
                      tx.state === TransactionState.confirming) && (
                      <CircularProgress size={16} sx={{ color: "#f59e0b" }} />
                    )}
                    <TransactionStatus state={tx.state} />
                  </Box>
                </Box>

                <Collapse in={expandedValidator === index} timeout={300}>
                  <TransactionDetail
                    type="Withdraw"
                    contractAddress={contractAddress}
                    isLast={index < transactions.length - 1}
                    handleRetry={handleRetry}
                    handleSkip={handleSkip}
                    onFeeAccepted={onFeeAccepted}
                    transaction={tx}
                  />
                </Collapse>
              </Box>
            ))}
          </Box>
        </Box>
      </Box>
    </ProgressModal>
  );
};
