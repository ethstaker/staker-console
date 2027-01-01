import { Warning } from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Typography,
} from "@mui/material";
import { useQueries } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { useChainId, useConnection, useConnections } from "wagmi";

import { DepositUpload } from "@/components/DepositUpload";
import { InfoBox } from "@/components/InfoBox";
import { Meta } from "@/components/Meta";
import { PqSubmissionComplete } from "@/components/PqSubmissionComplete";
import { PqSubmissionTable } from "@/components/PqSubmissionTable";
import { useBuilders } from "@/hooks/useBuilders";
import { useBuilderSupport } from "@/hooks/useBuilderSupport";
import { useSendMany } from "@/hooks/useSendMany";
import { validatorQueryOptions } from "@/hooks/useValidator";
import { useValidators } from "@/hooks/useValidators";
import { BatchProgressModal } from "@/modals/BatchProgressModal";
import { PqRegistrationInfoModal } from "@/modals/PqRegistration";
import { PqRole } from "@/utils/pqRegistration";
import {
  getPqTargetStatus,
  getRemainingPqEntries,
  PqSubmissionFile,
  verifyPqSubmissionFile,
} from "@/utils/pqSubmission";
import { PqRegistrationKind } from "@/utils/queueType";

interface PqRegistrationSubmitParams {
  role: PqRole;
}

const PqRegistrationSubmit = ({ role }: PqRegistrationSubmitParams) => {
  const chainId = useChainId();
  const navigate = useNavigate();
  const { address } = useConnection();
  const [currentConnection] = useConnections();
  const { allowSendMany } = useSendMany();
  const {
    isLoading: isBuilderSupportLoading,
    isSupported: isBuilderSupported,
  } = useBuilderSupport();
  const validatorsQuery = useValidators();
  const buildersQuery = useBuilders();
  const [file, setFile] = useState<PqSubmissionFile | undefined>();
  const [submittedPubkeys, setSubmittedPubkeys] = useState<Set<string>>(
    () => new Set(),
  );
  const [isFinished, setIsFinished] = useState(false);
  const [showInfoModal, setShowInfoModal] = useState(false);
  const [showProgressModal, setShowProgressModal] = useState(false);

  const isValidatorRole = role === "validator";
  const activeQuery = isValidatorRole ? validatorsQuery : buildersQuery;
  const requestKind: PqRegistrationKind = isValidatorRole
    ? "pqValidatorRegistration"
    : "pqBuilderRegistration";
  const isOffline = currentConnection?.connector?.id === "offline";

  const ownEntries = useMemo(
    () =>
      (isValidatorRole
        ? validatorsQuery.data.validators
        : buildersQuery.data.builders
      ).map((item) => ({
        pubkey: item.pubkey.toLowerCase(),
        index: item.index,
      })),
    [isValidatorRole, validatorsQuery.data, buildersQuery.data],
  );

  const ownPubkeys = useMemo(
    () => new Set(ownEntries.map((entry) => entry.pubkey)),
    [ownEntries],
  );

  const externalTargetPubkeys = useMemo(() => {
    if (!file) {
      return [];
    }
    const targets = file.entries
      .map((entry) => entry.targetPubkey)
      .filter((target): target is `0x${string}` => !!target)
      .filter(
        (target) => getPqTargetStatus(target, file, ownPubkeys) === "external",
      );
    return [...new Set(targets)];
  }, [file, ownPubkeys]);

  const externalIndexes = useQueries({
    queries: externalTargetPubkeys.map((pubkey) =>
      validatorQueryOptions(pubkey, chainId),
    ),
    combine: (results) =>
      results
        .map((result) => result.data)
        .filter((validator) => !!validator)
        .map((validator) => ({
          pubkey: validator.pubkey.toLowerCase(),
          index: validator.index,
        })),
  });

  const indexByPubkey = useMemo(
    () =>
      new Map(
        [...ownEntries, ...externalIndexes].map((entry) => [
          entry.pubkey,
          entry.index,
        ]),
      ),
    [ownEntries, externalIndexes],
  );

  const remainingEntries = useMemo(
    () => (file ? getRemainingPqEntries(file, submittedPubkeys) : []),
    [file, submittedPubkeys],
  );

  const submittedEntries = useMemo(
    () =>
      file?.entries.filter((entry) => submittedPubkeys.has(entry.pubkey)) ?? [],
    [file, submittedPubkeys],
  );

  const selectFile = (selected: PqSubmissionFile | undefined) => {
    setFile(selected);
    setSubmittedPubkeys(new Set());
    setIsFinished(false);
  };

  const handleSubmitted = useCallback((pubkeys: string[]) => {
    setSubmittedPubkeys((prev) => new Set([...prev, ...pubkeys]));
  }, []);

  useEffect(() => {
    setFile(undefined);
    setSubmittedPubkeys(new Set());
    setIsFinished(false);
  }, [address, chainId]);

  if (role === "builder" && !isBuilderSupportLoading && !isBuilderSupported) {
    return <Navigate to="/builders" replace />;
  }

  const verifyFile = (data: unknown, fileChainId: number) =>
    verifyPqSubmissionFile(data, fileChainId, role, ownPubkeys);

  const title = isValidatorRole
    ? "Submit Validator Post-Quantum Registration"
    : "Submit Builder Post-Quantum Registration";
  const roleLabel = isValidatorRole ? "validators" : "builders";
  const senderLabel = isValidatorRole
    ? "withdrawal address of each validator"
    : "execution address of each builder";

  const blockedReason = isOffline
    ? "Offline signing is not supported for post-quantum registration yet."
    : undefined;

  return (
    <>
      <Meta title={title} />
      <Box className="mb-6">
        <Box className="mb-4 flex flex-row items-center justify-between">
          <Typography variant="h4" className="font-bold text-white">
            {title}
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
          Upload the registration file that the ethstaker-deposit-cli
          pq-registration command generated, and submit it from the{" "}
          {senderLabel}. The file can only contain {roleLabel} associated with
          the connected wallet on this network.
        </Typography>
        <Box className="flex flex-col gap-4">
          {blockedReason && (
            <InfoBox type="warning" title="Not supported">
              {blockedReason}
            </InfoBox>
          )}
        </Box>
      </Box>

      {activeQuery.isLoadingError ? (
        <Alert
          className="my-6 rounded-xl bg-error/50 text-white"
          severity="error"
          variant="filled"
          icon={<Warning />}
        >
          {activeQuery.error?.message}
        </Alert>
      ) : activeQuery.isLoading ? (
        <Box className="mt-4 flex justify-center">
          <CircularProgress />
        </Box>
      ) : !file ? (
        <DepositUpload<unknown>
          title="Upload Registration Data"
          description="Upload the pq_registration_data JSON file generated by the ethstaker-deposit-cli pq-registration command."
          fileLabel="registration file"
          verifyFile={verifyFile}
          onFileUploaded={(data) => selectFile(verifyFile(data, chainId))}
        />
      ) : (
        <>
          {isFinished && (
            <PqSubmissionComplete
              hasConsolidations={submittedEntries.some(
                (entry) => entry.kind === "consolidation",
              )}
              hasRegistrations={submittedEntries.some(
                (entry) => entry.kind === "registration",
              )}
              onLeave={() =>
                navigate(isValidatorRole ? "/dashboard" : "/builders")
              }
              onSubmitAnother={() => selectFile(undefined)}
              role={role}
            />
          )}
          {!isFinished && submittedPubkeys.size > 0 && (
            <Box className="mb-4">
              <InfoBox type="info" title="Already sent">
                {submittedPubkeys.size === 1
                  ? "1 request from this file has been sent and is no longer listed."
                  : `${submittedPubkeys.size} requests from this file have been sent and are no longer listed.`}{" "}
                If a transaction fails, upload the file again to resend its
                requests.
              </InfoBox>
            </Box>
          )}
          {(!isFinished || remainingEntries.length > 0) && (
            <>
              <PqSubmissionTable
                entries={remainingEntries}
                file={file}
                indexByPubkey={indexByPubkey}
                ownPubkeys={ownPubkeys}
              />

              <Box className="mt-4 flex justify-end gap-3">
                <Button
                  color="secondary"
                  variant="outlined"
                  onClick={() => selectFile(undefined)}
                >
                  Back
                </Button>
                <Button
                  variant="contained"
                  disabled={!!blockedReason || remainingEntries.length === 0}
                  onClick={() => {
                    setIsFinished(false);
                    setShowProgressModal(true);
                  }}
                >
                  Submit ({remainingEntries.length})
                </Button>
              </Box>
            </>
          )}
        </>
      )}

      {file && (
        <BatchProgressModal
          buildRequests={() =>
            remainingEntries.map((entry) => ({
              pubkey: entry.pubkey,
              data: entry.calldata,
            }))
          }
          contractType="PQ Registration"
          description={
            isValidatorRole
              ? "Requests are queued in the order of the file, so every consolidation target registers before the validators consolidating into it. They take effect at the Izar fork."
              : "Requests are queued in the order of the file. They take effect at the Izar fork."
          }
          label="registration request"
          onClose={() => setShowProgressModal(false)}
          onFinish={() => {
            setShowProgressModal(false);
            setIsFinished(true);
          }}
          onSubmitted={handleSubmitted}
          open={showProgressModal}
          requestKind={requestKind}
          sequential={!allowSendMany}
          title="Post-Quantum Registration"
        />
      )}

      <PqRegistrationInfoModal
        open={showInfoModal}
        role={role}
        onClose={() => setShowInfoModal(false)}
      />
    </>
  );
};

export default PqRegistrationSubmit;
