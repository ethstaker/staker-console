import { Box, Typography, Button } from "@mui/material";
import React, { useState, useMemo, useEffect } from "react";
import { useConnection, useConnections } from "wagmi";

import { ConsolidationSourceValidatorsTable } from "@/components/ConsolidationSourceValidatorsTable";
import { FilterInput } from "@/components/Input";
import { Meta } from "@/components/Meta";
import { TargetValidatorDetails } from "@/components/TargetValidatorDetails";
import { ValidatorsWrapper } from "@/components/ValidatorsWrapper";
import { useSelectedValidator } from "@/context/SelectedValidatorContext";
import { useSendMany } from "@/hooks/useSendMany";
import { useValidators } from "@/hooks/useValidators";
import {
  ConsolidateConfirmModal,
  ConsolidateInfoModal,
  ConsolidateBatchProgressModal,
  ConsolidateProgressModal,
} from "@/modals/Consolidate";
import { OfflineMultiModal } from "@/modals/OfflineMulti";
import { TargetValidatorSelectionModal } from "@/modals/TargetValidatorSelectionModal";
import { ConsolidateEntry } from "@/types/consolidate";
import { Credentials, Validator, ValidatorStatus } from "@/types/validator";

const Consolidate: React.FC = () => {
  const [currentConnection] = useConnections();
  const { address } = useConnection();
  const { selectedValidator, setSelectedValidator } = useSelectedValidator();
  const { allowSendMany } = useSendMany();
  const { data: validatorData } = useValidators();
  const [targetValidator, setTargetValidator] = useState<Validator | null>(
    null,
  );
  const [sourcePubkeys, setSourcePubkeys] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [maxFee, setMaxFee] = useState(0n);
  const [showProgressModal, setShowProgressModal] = useState(false);
  const [preferSync, setPreferSync] = useState(false);
  const [showTargetSelectionModal, setShowTargetSelectionModal] =
    useState(false);
  const [committedTransactions, setCommittedTransactions] = useState<
    ConsolidateEntry[]
  >([]);

  useEffect(() => {
    if (selectedValidator) {
      if (
        selectedValidator.credentials === Credentials.compounding &&
        selectedValidator.status === ValidatorStatus.active_ongoing &&
        selectedValidator.withdrawalAddress.toLowerCase() ===
          address?.toLowerCase()
      ) {
        setTargetValidator(selectedValidator);
      }
      setSelectedValidator(null);
    }
  }, [selectedValidator, address, setSelectedValidator]);

  const validators = useMemo(() => {
    return validatorData?.validators || [];
  }, [validatorData]);

  const filteredValidators = useMemo(() => {
    return validators.filter(
      (validator) =>
        [Credentials.execution, Credentials.compounding].includes(
          validator.credentials,
        ) &&
        validator.status === ValidatorStatus.active_ongoing &&
        validator.pubkey !== targetValidator?.pubkey &&
        (validator.pubkey.toLowerCase().includes(searchQuery.toLowerCase()) ||
          validator.index.toString().includes(searchQuery)),
    );
  }, [validators, searchQuery, targetValidator]);

  const selectedCount = sourcePubkeys.length;

  const sourceValidators = useMemo(() => {
    return sourcePubkeys
      .map((pubkey) => validators.find((v) => v.pubkey === pubkey))
      .filter((v) => !!v);
  }, [sourcePubkeys, validators]);

  const addedBalance = useMemo(() => {
    return sourcePubkeys.reduce((total, pubkey) => {
      const validator = validators.find((v) => v.pubkey === pubkey);
      const consolidatedBalance = validator
        ? Math.min(validator.effectiveBalance, validator.totalBalance)
        : 0;
      return total + consolidatedBalance;
    }, 0);
  }, [sourcePubkeys, validators]);

  const sweptBalance = useMemo(() => {
    return sourcePubkeys.reduce((total, pubkey) => {
      const validator = validators.find((v) => v.pubkey === pubkey);
      const consolidatedBalance = validator
        ? Math.min(validator.effectiveBalance, validator.totalBalance)
        : 0;
      const swept = validator
        ? Math.max(validator.totalBalance - consolidatedBalance, 0)
        : 0;
      return total + swept;
    }, 0);
  }, [sourcePubkeys, validators]);

  const newValidatorBalance = useMemo(() => {
    if (!targetValidator) return 0;

    return targetValidator.totalBalance + addedBalance;
  }, [addedBalance, targetValidator]);

  const handleValidatorToggle = (pubkey: string) => {
    let newSourcePubkeys = [...sourcePubkeys];
    const existingIndex = sourcePubkeys.indexOf(pubkey);
    if (existingIndex === -1) {
      newSourcePubkeys = [...newSourcePubkeys, pubkey];
    } else {
      newSourcePubkeys.splice(existingIndex, 1);
    }

    setSourcePubkeys(newSourcePubkeys);
  };

  const handleChangeTarget = () => {
    setShowTargetSelectionModal(true);
  };

  const handleTargetValidatorSelect = (validator: Validator | null) => {
    setTargetValidator(validator);
    setSourcePubkeys([]);
  };

  const handleCloseTargetSelectionModal = () => {
    setShowTargetSelectionModal(false);
  };

  const handleConsolidate = () => {
    if (selectedCount === 0) return;
    setShowConfirmModal(true);
  };

  const handleConfirmConsolidate = (fee: bigint) => {
    if (!targetValidator || sourceValidators.length === 0) {
      return;
    }

    setMaxFee(fee);
    setShowConfirmModal(false);
    setCommittedTransactions(consolidateEntries);
    setShowProgressModal(true);
  };

  const handleCloseConfirmModal = () => {
    setShowConfirmModal(false);
  };

  const handleSubmitted = (submittedPubkeys: string[]) => {
    setSourcePubkeys((prev) =>
      prev.filter((pubkey) => !submittedPubkeys.includes(pubkey)),
    );
  };

  const handleCloseProgressModal = (submittedPubkeys: string[] = []) => {
    handleSubmitted(submittedPubkeys);
    setShowProgressModal(false);
    setPreferSync(false);
  };

  const consolidateEntries: ConsolidateEntry[] = useMemo(() => {
    if (!targetValidator) {
      return [];
    }

    return sourceValidators.map((s) => ({
      sourceValidator: s,
      targetValidator,
    }));
  }, [targetValidator, sourceValidators]);

  const isBatch = allowSendMany && !preferSync && sourceValidators.length > 1;

  const isOffline = useMemo(() => {
    return currentConnection?.connector?.id === "offline";
  }, [currentConnection]);

  if (!targetValidator) {
    return (
      <>
        <Meta title="Consolidate" />
        <Box className="mb-6">
          <Box className="mb-4 flex flex-row items-center justify-between">
            <Typography variant="h4" className="font-bold text-white">
              Consolidate Validators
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
            Select a target validator first to begin consolidation.
          </Typography>
        </Box>

        <ValidatorsWrapper>
          <Box
            className="flex flex-col items-center justify-center"
            sx={{ minHeight: "400px" }}
          >
            <Typography variant="h6" className="mb-4 text-white">
              No Target Validator Selected
            </Typography>
            <Typography className="mb-6 text-center text-secondaryText">
              Please select a target validator to consolidate balances into.
            </Typography>
            <Button
              color="primary"
              variant="contained"
              onClick={handleChangeTarget}
            >
              Select Target Validator
            </Button>
          </Box>
        </ValidatorsWrapper>

        <TargetValidatorSelectionModal
          open={showTargetSelectionModal}
          onClose={handleCloseTargetSelectionModal}
          validators={validators}
          currentTarget={targetValidator}
          onConfirm={handleTargetValidatorSelect}
        />

        <ConsolidateInfoModal
          open={showInfoModal}
          onClose={() => setShowInfoModal(false)}
        />
      </>
    );
  }

  return (
    <>
      <Meta title="Consolidate" />
      <Box className="mb-6">
        <Box className="mb-4 flex flex-row items-center justify-between">
          <Typography variant="h4" className="font-bold text-white">
            Consolidate Validators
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
          Select 0x01 and 0x02 validators to consolidate into validator{" "}
          <Typography component="span" className="font-semibold text-white">
            {targetValidator.index}
          </Typography>
          . All selected validators will be exited and balances transferred.
        </Typography>
      </Box>

      <TargetValidatorDetails
        validator={targetValidator}
        onChangeTarget={handleChangeTarget}
      />

      <Box className="mt-8 rounded-sm bg-background p-6">
        <Box className="mb-6 flex items-center justify-between">
          <Typography variant="h6" className="font-semibold text-white">
            Source Validators
          </Typography>
          <FilterInput
            placeholder="Filter your validators by index or public key..."
            searchQuery={searchQuery}
            setSearchQuery={setSearchQuery}
          />
        </Box>

        <ConsolidationSourceValidatorsTable
          validators={filteredValidators}
          selectedValidators={sourcePubkeys}
          onValidatorToggle={handleValidatorToggle}
        />
      </Box>

      <Box className="mt-6 flex justify-end">
        <Typography className="text-sm text-secondaryText">
          New Validator Balance:{" "}
          <Typography component="span" className="text-lg font-bold text-white">
            {newValidatorBalance.toFixed(4)} ETH
          </Typography>
        </Typography>
      </Box>

      <Box className="mt-4 flex items-center justify-between">
        <Box />

        <Box>
          <Button
            color="primary"
            variant="contained"
            disabled={selectedCount === 0}
            onClick={handleConsolidate}
          >
            Consolidate Selected ({selectedCount})
          </Button>
        </Box>
      </Box>

      <TargetValidatorSelectionModal
        open={showTargetSelectionModal}
        onClose={handleCloseTargetSelectionModal}
        validators={validators}
        currentTarget={targetValidator}
        onConfirm={handleTargetValidatorSelect}
      />

      <ConsolidateInfoModal
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
      />

      {targetValidator && (
        <>
          <ConsolidateConfirmModal
            open={showConfirmModal}
            onClose={handleCloseConfirmModal}
            targetValidator={targetValidator}
            sourceValidators={sourceValidators}
            addedBalance={addedBalance}
            sweptBalance={sweptBalance}
            newBalance={newValidatorBalance}
            onConfirm={handleConfirmConsolidate}
          />

          {isBatch ? (
            <ConsolidateBatchProgressModal
              open={showProgressModal}
              onClose={handleCloseProgressModal}
              onSubmitted={handleSubmitted}
              onUseSync={() => setPreferSync(true)}
              targetValidator={targetValidator}
              sourceValidators={sourceValidators}
            />
          ) : isOffline ? (
            <OfflineMultiModal
              maxFee={maxFee}
              onFeeAccepted={setMaxFee}
              onSubmitted={handleSubmitted}
              open={showProgressModal}
              onClose={handleCloseProgressModal}
              title="Offline Consolidate"
              transactions={committedTransactions}
              type="consolidate"
            />
          ) : (
            <ConsolidateProgressModal
              maxFee={maxFee}
              onFeeAccepted={setMaxFee}
              open={showProgressModal}
              onClose={handleCloseProgressModal}
              consolidateEntries={consolidateEntries}
            />
          )}
        </>
      )}
    </>
  );
};

export default Consolidate;
