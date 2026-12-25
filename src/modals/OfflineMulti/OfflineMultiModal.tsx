import { Close } from "@mui/icons-material";
import {
  Box,
  Button,
  DialogContent,
  IconButton,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

import { OfflineProgress } from "@/components/OfflineProgress";
import { useConsolidate } from "@/hooks/useConsolidate";
import { useValidators } from "@/hooks/useValidators";
import { useWithdraw } from "@/hooks/useWithdraw";
import { ConsolidateEntry, WithdrawalEntry } from "@/types";

import { BaseDialog } from "../BaseDialog";

interface OfflineMultiModalProps<T> {
  maxFee: bigint;
  open: boolean;
  onClose: () => void;
  onFeeAccepted: (fee: bigint) => void;
  onSubmitted: (pubkeys: string[]) => void;
  title: string;
  transactions: T[];
  type: "consolidate" | "withdraw";
}

export const OfflineMultiModal = <T,>({
  maxFee,
  open,
  onClose,
  onFeeAccepted,
  onSubmitted,
  title,
  transactions,
  type,
}: OfflineMultiModalProps<T>) => {
  const navigate = useNavigate();
  const {
    offlineData: offlineConsolidate,
    offlineError: offlineErrorConsolidate,
    queueError: queueErrorConsolidate,
    reset: resetConsolidate,
    sendConsolidate,
  } = useConsolidate(maxFee);
  const {
    offlineData: offlineWithdraw,
    offlineError: offlineErrorWithdraw,
    queueError: queueErrorWithdraw,
    reset: resetWithdraw,
    sendWithdraw,
  } = useWithdraw(maxFee);
  const { refetch: refetchValidators } = useValidators();

  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [transactionComplete, setTransactionComplete] =
    useState<boolean>(false);

  const generateTransaction = (transaction: T, approvedFee?: bigint) => {
    if (type === "consolidate") {
      const consolidateTransaction = transaction as ConsolidateEntry;
      sendConsolidate(
        consolidateTransaction.sourceValidator.pubkey,
        consolidateTransaction.targetValidator.pubkey,
        approvedFee,
      );
    } else if (type === "withdraw") {
      const withdrawTransaction = transaction as WithdrawalEntry;
      sendWithdraw(
        withdrawTransaction.validator.pubkey,
        withdrawTransaction.withdrawalAmount,
        approvedFee,
      );
    }
  };

  useEffect(() => {
    if (open && transactions[currentIndex]) {
      generateTransaction(transactions[currentIndex]);
    }
    // eslint-disable-next-line @eslint-react/exhaustive-deps -- generateTransaction is re-created every render (sendConsolidate/sendWithdraw aren't memoized by their hooks); transactions is committed once per session by the parent at confirm time, so it's safe to depend on directly here
  }, [currentIndex, open, transactions]);

  const currentOfflineData = useMemo(() => {
    if (type === "consolidate") {
      return offlineConsolidate;
    } else if (type === "withdraw") {
      return offlineWithdraw;
    }
  }, [offlineConsolidate, offlineWithdraw, type]);

  const currentOfflineError = useMemo(() => {
    if (type === "consolidate") {
      return offlineErrorConsolidate;
    } else if (type === "withdraw") {
      return offlineErrorWithdraw;
    }
  }, [offlineErrorConsolidate, offlineErrorWithdraw, type]);

  const currentQueueError = useMemo(() => {
    if (type === "consolidate") {
      return queueErrorConsolidate;
    } else if (type === "withdraw") {
      return queueErrorWithdraw;
    }
  }, [queueErrorConsolidate, queueErrorWithdraw, type]);

  const onConfirmation = () => {
    setTransactionComplete(true);
  };

  const handleSubmitted = () => {
    const transaction = transactions[currentIndex];
    const pubkey =
      type === "consolidate"
        ? (transaction as ConsolidateEntry).sourceValidator.pubkey
        : (transaction as WithdrawalEntry).validator.pubkey;
    onSubmitted([pubkey]);
  };

  const onRetry = (approvedFee?: bigint) => {
    if (transactions[currentIndex]) {
      generateTransaction(transactions[currentIndex], approvedFee);
    }
  };

  const onNextTransaction = () => {
    resetConsolidate();
    resetWithdraw();
    if (transactions.length <= 1) {
      return;
    }
    setCurrentIndex((prev) => Math.min(transactions.length - 1, prev + 1));
    setTransactionComplete(false);
  };

  const handleClose = () => {
    resetConsolidate();
    resetWithdraw();
    onClose();
    setCurrentIndex(0);
    setTransactionComplete(false);
  };

  const onFinish = () => {
    setCurrentIndex(0);
    setTransactionComplete(false);
    refetchValidators();
    navigate("/dashboard");
  };

  return (
    <BaseDialog open={open} onClose={handleClose}>
      <DialogContent className="flex flex-col max-h-[85vh] p-0">
        <Box className="flex flex-col h-full p-0">
          <Box className="mb-4 flex items-center justify-between border-b border-b-[#404040] px-6 py-4">
            <Box className="flex-1" />
            <Typography variant="h5" className="font-semibold text-white">
              {title}
            </Typography>
            <Box className="flex flex-1 justify-end">
              <IconButton className="text-secondaryText" onClick={handleClose}>
                <Close />
              </IconButton>
            </Box>
          </Box>

          {transactions.map((t, index) => (
            // eslint-disable-next-line @eslint-react/no-array-index-key -- the list is built once and never reordered; the index is the identity here, and is also what drives the visibility toggle below
            <Box className={index !== currentIndex ? "hidden" : ""} key={index}>
              <Box className="flex justify-center text-lg font-semibold">
                Transaction {index + 1}/{transactions.length}
              </Box>
              <Box>
                <OfflineProgress
                  onConfirmation={onConfirmation}
                  onFeeAccepted={onFeeAccepted}
                  onRetry={onRetry}
                  onSubmitted={handleSubmitted}
                  offlineData={currentOfflineData}
                  offlineError={currentOfflineError}
                  queueError={currentQueueError}
                  queueType={
                    type === "consolidate" ? "consolidation" : "withdrawal"
                  }
                />
              </Box>
              <Box className="mt-4 flex justify-center border-t border-t-[#404040] px-6 py-4">
                {index < transactions.length - 1 && (
                  <Button
                    disabled={!transactionComplete}
                    variant="contained"
                    onClick={onNextTransaction}
                  >
                    Next Transaction
                  </Button>
                )}
                {index === transactions.length - 1 && (
                  <Button
                    disabled={!transactionComplete}
                    variant="contained"
                    onClick={onFinish}
                  >
                    Finish
                  </Button>
                )}
              </Box>
            </Box>
          ))}
        </Box>
      </DialogContent>
    </BaseDialog>
  );
};
