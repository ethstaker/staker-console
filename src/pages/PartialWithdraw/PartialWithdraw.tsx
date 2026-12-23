import { Box, Typography, Button } from "@mui/material";
import BigNumber from "bignumber.js";
import React, { useState, useMemo } from "react";
import { useConnection, useConnections } from "wagmi";

import { Meta } from "@/components/Meta";
import { PartialWithdrawValidatorTable } from "@/components/PartialWithdrawValidatorTable";
import { useSendMany } from "@/hooks/useSendMany";
import { useValidators } from "@/hooks/useValidators";
import { OfflineMultiModal } from "@/modals/OfflineMulti";
import {
  PartialWithdrawBatchProgressModal,
  PartialWithdrawConfirmModal,
  PartialWithdrawInfoModal,
  PartialWithdrawProgressModal,
} from "@/modals/PartialWithdraw";
import { WithdrawalEntry } from "@/types";

const PartialWithdraw: React.FC = () => {
  const { address } = useConnection();
  const [currentConnection] = useConnections();
  const { allowSendMany } = useSendMany();
  const { data: validatorData } = useValidators();
  const [entries, setEntries] = useState<WithdrawalEntry[]>([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [maxFee, setMaxFee] = useState(0n);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [preferSync, setPreferSync] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [committedTransactions, setCommittedTransactions] = useState<
    WithdrawalEntry[]
  >([]);

  const validators = useMemo(() => {
    return validatorData?.validators || [];
  }, [validatorData]);

  const totalWithdrawalAmount = useMemo(() => {
    return entries
      .reduce(
        (total, entry) => total.plus(entry.withdrawalAmount),
        new BigNumber(0),
      )
      .toNumber();
  }, [entries]);

  const hasValidWithdrawals = useMemo(() => entries.length > 0, [entries]);

  const handleWithdraw = () => {
    if (!hasValidWithdrawals) {
      return;
    }

    setShowConfirmModal(true);
  };

  const handleConfirmWithdraw = (fee: bigint) => {
    setMaxFee(fee);
    setShowConfirmModal(false);
    setCommittedTransactions(entries);
    setShowProgressModal(true);
  };

  const handleCloseConfirmModal = () => {
    setShowConfirmModal(false);
  };

  const handleSubmitted = (submittedPubkeys: string[]) => {
    setEntries((prev) =>
      prev.filter((e) => !submittedPubkeys.includes(e.validator.pubkey)),
    );
  };

  const handleCloseProgressModal = (submittedPubkeys: string[] = []) => {
    handleSubmitted(submittedPubkeys);
    setShowProgressModal(false);
    setPreferSync(false);
  };

  const formatBalance = (balance: number) => {
    return balance.toFixed(4);
  };

  const isBatch = allowSendMany && !preferSync && entries.length > 1;

  const isOffline = useMemo(() => {
    return currentConnection?.connector?.id === "offline";
  }, [currentConnection]);

  return (
    <>
      <Meta title="Partial Withdrawal" />
      <Box className="mb-6">
        <Box className="mb-4 flex flex-row items-center justify-between">
          <Typography variant="h4" className="font-bold text-white">
            Partial Withdrawal
          </Typography>
          <Box>
            <Button
              color="secondary"
              variant="contained"
              onClick={() => setShowInfoModal(true)}
            >
              Learn More
            </Button>
          </Box>
        </Box>
        <Typography className="mb-6 text-secondaryText">
          Specify how much you would like to withdraw from any of your 0x02
          validators. Validators must maintain a minimum balance of 32 ETH.
        </Typography>
      </Box>

      <PartialWithdrawValidatorTable
        entries={entries}
        setEntries={setEntries}
      />

      <Box className="mt-6 flex justify-end">
        <Typography className="text-sm text-secondaryText">
          Total Withdrawal Amount:{" "}
          <Typography component="span" className="text-lg font-bold text-white">
            {formatBalance(totalWithdrawalAmount)} ETH
          </Typography>
        </Typography>
      </Box>

      <Box className="mt-4 flex items-center justify-between">
        <Box />

        <Box>
          <Button
            variant="contained"
            disabled={!hasValidWithdrawals}
            onClick={handleWithdraw}
          >
            Withdraw ({entries.length})
          </Button>
        </Box>
      </Box>

      <PartialWithdrawConfirmModal
        open={showConfirmModal}
        onClose={handleCloseConfirmModal}
        withdrawalEntries={entries}
        validators={validators}
        walletAddress={address || ""}
        onConfirm={handleConfirmWithdraw}
      />

      {isBatch ? (
        <PartialWithdrawBatchProgressModal
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          onSubmitted={handleSubmitted}
          onUseSync={() => setPreferSync(true)}
          withdrawals={entries}
        />
      ) : isOffline ? (
        <OfflineMultiModal
          maxFee={maxFee}
          onFeeAccepted={setMaxFee}
          onSubmitted={handleSubmitted}
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          title="Offline Partial Withdraw"
          transactions={committedTransactions}
          type="withdraw"
        />
      ) : (
        <PartialWithdrawProgressModal
          maxFee={maxFee}
          onFeeAccepted={setMaxFee}
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          withdrawals={entries}
        />
      )}

      <PartialWithdrawInfoModal
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
      />
    </>
  );
};

export default PartialWithdraw;
