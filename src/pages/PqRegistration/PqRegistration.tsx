import { Warning } from "@mui/icons-material";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Link,
  Typography,
} from "@mui/material";
import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { useChainId } from "wagmi";

import { CopyToClipboard } from "@/components/CopyToClipboard";
import { InfoBox } from "@/components/InfoBox";
import { Meta } from "@/components/Meta";
import { PqRegistrationSummary } from "@/components/PqRegistrationSummary";
import {
  PqRegistrationRow,
  PqRegistrationTable,
} from "@/components/PqRegistrationTable";
import { useBuilders } from "@/hooks/useBuilders";
import { useBuilderSupport } from "@/hooks/useBuilderSupport";
import { useValidators } from "@/hooks/useValidators";
import { PqRegistrationInfoModal } from "@/modals/PqRegistration";
import { BuilderStatus } from "@/types/builder";
import { Credentials } from "@/types/validator";
import {
  buildPqMetadata,
  createDraft,
  getPqMetadataFileName,
  PqEntryDraft,
  PQ_INELIGIBLE_STATUSES,
  PqRole,
  removeDrafts,
  validateDraft,
  validateEffectiveBalance,
} from "@/utils/pqRegistration";

interface PqRegistrationParams {
  role: PqRole;
}

const PqRegistration = ({ role }: PqRegistrationParams) => {
  const chainId = useChainId();
  const {
    isLoading: isBuilderSupportLoading,
    isSupported: isBuilderSupported,
  } = useBuilderSupport();
  const validatorsQuery = useValidators();
  const buildersQuery = useBuilders();
  const [drafts, setDrafts] = useState<Record<string, PqEntryDraft>>({});
  const [showInfoModal, setShowInfoModal] = useState(false);

  const activeQuery = role === "validator" ? validatorsQuery : buildersQuery;

  const rows: PqRegistrationRow[] = useMemo(() => {
    const byIndex = (a: PqRegistrationRow, b: PqRegistrationRow) =>
      parseInt(a.index) - parseInt(b.index);
    if (role === "validator") {
      return validatorsQuery.data.validators
        .filter(
          (v) =>
            v.credentials !== Credentials.bls &&
            !PQ_INELIGIBLE_STATUSES.includes(v.status),
        )
        .map((v) => ({
          index: v.index,
          pubkey: v.pubkey,
          balance: v.totalBalance,
          effectiveBalance: v.effectiveBalance,
          credentials: v.credentials,
        }))
        .sort(byIndex);
    }
    return buildersQuery.data.builders
      .filter((b) => b.status !== BuilderStatus.exited)
      .map((b) => ({
        index: b.index,
        pubkey: b.pubkey,
        balance: b.balance,
        effectiveBalance: b.balance,
      }))
      .sort(byIndex);
  }, [role, validatorsQuery.data, buildersQuery.data]);

  const blsValidatorCount = validatorsQuery.data.validators.filter(
    (v) => v.credentials === Credentials.bls && v.totalBalance > 0,
  ).length;

  const selectableRows = useMemo(
    () =>
      role === "validator"
        ? rows.filter((row) => !validateEffectiveBalance(row.effectiveBalance))
        : rows,
    [role, rows],
  );

  useEffect(() => {
    setDrafts((prev) => {
      const eligible = new Set<string>(selectableRows.map((row) => row.pubkey));
      const removed = new Set(
        Object.keys(prev).filter((pubkey) => !eligible.has(pubkey)),
      );
      return removed.size === 0 ? prev : removeDrafts(prev, removed);
    });
  }, [selectableRows]);

  const selectedDrafts = useMemo(
    () => rows.map((row) => drafts[row.pubkey]).filter((d) => !!d),
    [rows, drafts],
  );

  const effectiveBalances = useMemo(
    () =>
      new Map(
        rows.map((row) => [row.pubkey.toLowerCase(), row.effectiveBalance]),
      ),
    [rows],
  );

  const errorCount = useMemo(
    () =>
      selectedDrafts.filter(
        (d) =>
          !!validateDraft(
            role,
            d,
            effectiveBalances.get(d.pubkey.toLowerCase()),
          ),
      ).length,
    [selectedDrafts, role, effectiveBalances],
  );

  const { metadataJson, buildError } = useMemo(() => {
    if (selectedDrafts.length === 0 || errorCount > 0) {
      return { metadataJson: undefined, buildError: undefined };
    }
    try {
      return {
        metadataJson: JSON.stringify(
          buildPqMetadata(chainId, role, selectedDrafts, effectiveBalances),
          null,
          2,
        ),
        buildError: undefined,
      };
    } catch (e) {
      return {
        metadataJson: undefined,
        buildError: e instanceof Error ? e.message : String(e),
      };
    }
  }, [chainId, role, selectedDrafts, errorCount, effectiveBalances]);

  const handleToggle = (pubkey: string, selected: boolean) => {
    setDrafts((prev) => {
      if (selected) {
        const row = selectableRows.find((r) => r.pubkey === pubkey);
        return {
          ...prev,
          [pubkey]: prev[pubkey] ?? createDraft(pubkey, row?.credentials),
        };
      }
      return removeDrafts(prev, new Set([pubkey]));
    });
  };

  const handleToggleAll = (pubkeys: string[], selected: boolean) => {
    const toggled = new Set(pubkeys);
    setDrafts((prev) =>
      selected
        ? {
            ...prev,
            ...Object.fromEntries(
              selectableRows
                .filter((row) => toggled.has(row.pubkey))
                .map((row) => [
                  row.pubkey,
                  prev[row.pubkey] ?? createDraft(row.pubkey, row.credentials),
                ]),
            ),
          }
        : removeDrafts(prev, toggled),
    );
  };

  const handleChange = (pubkey: string, update: Partial<PqEntryDraft>) => {
    const target = update.consolidationTarget
      ? selectableRows.find(
          (row) =>
            row.pubkey.toLowerCase() ===
            update.consolidationTarget?.toLowerCase(),
        )
      : undefined;

    setDrafts((prev) => {
      if (!prev[pubkey]) {
        return prev;
      }
      const next = { ...prev, [pubkey]: { ...prev[pubkey], ...update } };
      if (target && !next[target.pubkey]) {
        next[target.pubkey] = createDraft(target.pubkey, target.credentials);
      }
      return next;
    });
  };

  const handleDownload = () => {
    if (!metadataJson) {
      return;
    }
    const url = URL.createObjectURL(
      new Blob([metadataJson], { type: "application/json" }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = getPqMetadataFileName(role);
    link.click();
    URL.revokeObjectURL(url);
  };

  if (role === "builder" && !isBuilderSupportLoading && !isBuilderSupported) {
    return <Navigate to="/builders" replace />;
  }

  const title =
    role === "validator"
      ? "Validator Post-Quantum Registration"
      : "Builder Post-Quantum Registration";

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
          Build the metadata file that the ethstaker-deposit-cli uses to
          generate your post-quantum registration. Select the{" "}
          {role === "validator" ? "validators" : "builders"} to register
          {role === "validator" &&
            " and a sweep threshold or a consolidation target for each"}
          . No keys are generated here.
        </Typography>
        <InfoBox type="warning" title="Draft specification">
          EIP-8483 is still a draft. Field names, limits, and fees may change
          before it is finalized. Registration must later be submitted from the{" "}
          {role === "validator"
            ? "withdrawal address of each validator"
            : "execution address of each builder"}
          .
        </InfoBox>
        {role === "validator" && blsValidatorCount > 0 && (
          <Box className="mt-6">
            <InfoBox type="error" title="0x00 credentials">
              {blsValidatorCount}{" "}
              {blsValidatorCount === 1
                ? "validator has 0x00 credentials, cannot register, and is"
                : "validators have 0x00 credentials, cannot register, and are"}{" "}
              not listed below. Change {blsValidatorCount === 1 ? "it" : "them"}{" "}
              to 0x01 credentials before the Izar fork, or{" "}
              {blsValidatorCount === 1 ? "its balance" : "their balances"} will
              be locked and cannot be withdrawn. See the{" "}
              <Link
                href="https://docs.ethstaker.org/tutorials/updating-withdrawal-credentials/"
                target="_blank"
              >
                Updating Withdrawal Credentials tutorial
              </Link>
              .
            </InfoBox>
          </Box>
        )}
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
      ) : (
        <PqRegistrationTable
          role={role}
          rows={rows}
          ownValidators={validatorsQuery.data.validators}
          drafts={drafts}
          onToggle={handleToggle}
          onToggleAll={handleToggleAll}
          onChange={handleChange}
        />
      )}

      {role === "validator" &&
        !activeQuery.isLoading &&
        !activeQuery.isLoadingError && (
          <PqRegistrationSummary validators={rows} drafts={selectedDrafts} />
        )}

      <Box className="mt-6 rounded-sm bg-background p-6">
        <Box className="mb-4 flex items-center justify-between">
          <Typography variant="h6" className="font-semibold text-white">
            Metadata ({selectedDrafts.length})
          </Typography>
          <Box className="flex gap-2">
            <CopyToClipboard text={metadataJson ?? ""}>
              <Button
                color="secondary"
                variant="contained"
                disabled={!metadataJson}
              >
                Copy
              </Button>
            </CopyToClipboard>
            <Button
              variant="contained"
              disabled={!metadataJson}
              onClick={handleDownload}
            >
              Download
            </Button>
          </Box>
        </Box>

        {metadataJson ? (
          <Box
            component="pre"
            className="max-h-96 overflow-auto rounded bg-divider p-4 text-sm text-white"
          >
            {metadataJson}
          </Box>
        ) : (
          <Typography className="text-secondaryText">
            {selectedDrafts.length === 0
              ? `Select at least one ${role} to generate metadata.`
              : (buildError ??
                `Fix ${errorCount} ${errorCount === 1 ? "entry" : "entries"} with errors to generate metadata.`)}
          </Typography>
        )}
      </Box>

      <PqRegistrationInfoModal
        open={showInfoModal}
        onClose={() => setShowInfoModal(false)}
        role={role}
      />
    </>
  );
};

export default PqRegistration;
