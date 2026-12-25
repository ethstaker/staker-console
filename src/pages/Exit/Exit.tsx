import { Box, Typography, Button } from "@mui/material";
import React, { useState, useMemo } from "react";
import { useConnection, useConnections } from "wagmi";

import { ExitValidatorTable } from "@/components/ExitValidatorTable";
import { Meta } from "@/components/Meta";
import { useSendMany } from "@/hooks/useSendMany";
import { useValidators } from "@/hooks/useValidators";
import {
  ExitConfirmModal,
  ExitInfoModal,
  ExitBatchProgressModal,
  ExitProgressModal,
} from "@/modals/Exit";
import { OfflineMultiModal } from "@/modals/OfflineMulti";
import { WithdrawalEntry } from "@/types";

const Exit: React.FC = () => {
  const { address } = useConnection();
  const [currentConnection] = useConnections();
  const { allowSendMany } = useSendMany();
  const { data: validatorData } = useValidators();
  const [selectedValidators, setSelectedValidators] = useState<string[]>([]);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [maxFee, setMaxFee] = useState(0n);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [preferSync, setPreferSync] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [committedTransactions, setCommittedTransactions] = useState<
    WithdrawalEntry[]
  >([]);

  const totalExitAmount = useMemo(() => {
    return selectedValidators.reduce((total, pubkey) => {
      const validator = validatorData.validators.find(
        (v) => v.pubkey === pubkey,
      );
      return total + (validator?.totalBalance || 0);
    }, 0);
  }, [selectedValidators, validatorData]);

  const selectedValidatorData = useMemo(() => {
    return selectedValidators
      .map((pubkey) =>
        validatorData.validators.find((v) => v.pubkey === pubkey)!,
      )
      .filter(Boolean);
  }, [selectedValidators, validatorData]);

  const handleExit = () => {
    if (selectedValidators.length === 0) {
      return;
    }
    setShowConfirmModal(true);
  };

  const handleConfirmExit = (fee: bigint) => {
    setMaxFee(fee);
    setShowConfirmModal(false);
    setCommittedTransactions(withdrawalEntries);
    setShowProgressModal(true);
  };

  const handleCloseConfirmModal = () => {
    setShowConfirmModal(false);
  };

  const handleSubmitted = (submittedPubkeys: string[]) => {
    setSelectedValidators((prev) =>
      prev.filter((pubkey) => !submittedPubkeys.includes(pubkey)),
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

  const withdrawalEntries = useMemo(() => {
    return selectedValidatorData.map((validator) => ({
      validator,
      withdrawalAmount: "0",
    }));
  }, [selectedValidatorData]);

  const isBatch =
    allowSendMany && !preferSync && selectedValidatorData.length > 1;

  const isOffline = useMemo(() => {
    return currentConnection?.connector?.id === "offline";
  }, [currentConnection]);

  return (
    <>
      <Meta title="Exit" />
      <Box className="mb-6">
        <Box className="mb-4 flex flex-row items-center justify-between">
          <Typography variant="h4" className="font-bold text-white">
            Exit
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
          Choose the validators you want to fully exit. An exit withdraws the
          full balance from the selected validators into the connected wallet
          and permanently removes them from the network.
        </Typography>
      </Box>

      <ExitValidatorTable
        selectedValidators={selectedValidators}
        setSelectedValidators={setSelectedValidators}
      />

      <Box className="mt-6 flex justify-end">
        <Typography className="text-sm text-secondaryText">
          Total Withdrawal Amount:{" "}
          <Typography component="span" className="text-lg font-bold text-white">
            {formatBalance(totalExitAmount)} ETH
          </Typography>
        </Typography>
      </Box>

      <Box className="mt-4 flex items-center justify-between">
        <Box />

        <Box>
          <Button
            color="primary"
            variant="contained"
            disabled={selectedValidators.length === 0}
            onClick={handleExit}
          >
            Exit ({selectedValidators.length})
          </Button>
        </Box>
      </Box>

      <ExitConfirmModal
        open={showConfirmModal}
        onClose={handleCloseConfirmModal}
        selectedValidators={selectedValidatorData}
        walletAddress={address || ""}
        totalExitAmount={totalExitAmount}
        onConfirm={handleConfirmExit}
      />

      {isBatch ? (
        <ExitBatchProgressModal
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          onSubmitted={handleSubmitted}
          onUseSync={() => setPreferSync(true)}
          validators={selectedValidatorData}
        />
      ) : isOffline ? (
        <OfflineMultiModal
          maxFee={maxFee}
          onFeeAccepted={setMaxFee}
          onSubmitted={handleSubmitted}
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          title="Offline Exit"
          transactions={committedTransactions}
          type="withdraw"
        />
      ) : (
        <ExitProgressModal
          maxFee={maxFee}
          onFeeAccepted={setMaxFee}
          open={showProgressModal}
          onClose={handleCloseProgressModal}
          withdrawals={withdrawalEntries}
        />
      )}

      <ExitInfoModal
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
      />
    </>
  );
};

export default Exit;
