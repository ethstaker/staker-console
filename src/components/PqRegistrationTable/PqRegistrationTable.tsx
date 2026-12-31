import {
  Box,
  Checkbox,
  Link,
  MenuItem,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import clsx from "clsx";
import { useMemo, useState } from "react";
import { useChainId } from "wagmi";

import { CredentialsTag } from "@/components/CredentialsTag";
import {
  CustomTableCell,
  CustomTableHeaderCell,
  CustomTableRow,
} from "@/components/CustomTable";
import { CustomTextField } from "@/components/CustomTextField";
import { ExplorerLink } from "@/components/ExplorerLink";
import { FilterInput } from "@/components/Input";
import { getBuilderExplorer } from "@/config/networks";
import { Credentials, Validator, ValidatorStatus } from "@/types/validator";
import {
  getSweepThresholdWarning,
  PqEntryDraft,
  PqOption,
  PqRole,
  getConsolidationSourcesByTarget,
  validateEffectiveBalance,
  validateSweepThreshold,
} from "@/utils/pqRegistration";

import { PqConsolidationTargetSelect } from "./PqConsolidationTargetSelect";
import { WarnedField } from "./WarnedField";
import { WarningTooltip } from "./WarningTooltip";

export type PqRegistrationRow = {
  index: string;
  pubkey: `0x${string}`;
  balance: number;
  effectiveBalance: number;
  credentials?: Credentials;
  status?: ValidatorStatus;
};

const shortenPubkey = (pubkey: string) =>
  `${pubkey.slice(0, 6)}...${pubkey.slice(-6)}`;

interface PqRegistrationTableParams {
  role: PqRole;
  rows: PqRegistrationRow[];
  ownValidators: Validator[];
  drafts: Record<string, PqEntryDraft>;
  onToggle: (pubkey: string, selected: boolean) => void;
  onToggleAll: (pubkeys: string[], selected: boolean) => void;
  onChange: (pubkey: string, update: Partial<PqEntryDraft>) => void;
}

const optionLabels: Record<PqOption, string> = {
  sweep: "Register",
  consolidate: "Consolidate",
};

export const PqRegistrationTable = ({
  role,
  rows,
  ownValidators,
  drafts,
  onToggle,
  onToggleAll,
  onChange,
}: PqRegistrationTableParams) => {
  const [searchQuery, setSearchQuery] = useState("");
  const isValidatorRole = role === "validator";
  const builderExplorer = getBuilderExplorer(useChainId());

  const filteredRows = useMemo(() => {
    const query = searchQuery.toLowerCase();
    return rows
      .filter(
        (row) =>
          row.pubkey.toLowerCase().includes(query) || row.index.includes(query),
      )
      .sort((a, b) => parseInt(a.index) - parseInt(b.index));
  }, [rows, searchQuery]);

  const consolidatingPubkeys = useMemo(
    () =>
      new Set(
        Object.values(drafts)
          .filter((d) => d.option === "consolidate")
          .map((d) => d.pubkey.toLowerCase()),
      ),
    [drafts],
  );

  const registeringPubkeys = useMemo(
    () =>
      new Set(
        Object.values(drafts)
          .filter((d) => d.option !== "consolidate")
          .map((d) => d.pubkey.toLowerCase()),
      ),
    [drafts],
  );

  const sourcesByTarget = useMemo(
    () => getConsolidationSourcesByTarget(Object.values(drafts)),
    [drafts],
  );

  const indexByPubkey = useMemo(
    () => new Map(rows.map((row) => [row.pubkey.toLowerCase(), row.index])),
    [rows],
  );

  const getConsolidateBlockedReason = (row: PqRegistrationRow) => {
    const sources = sourcesByTarget.get(row.pubkey.toLowerCase());
    if (!sources?.length) {
      return undefined;
    }
    const indexes = new Intl.ListFormat("en-US", {
      style: "long",
      type: "conjunction",
    }).format(sources.map((pubkey) => indexByPubkey.get(pubkey) ?? pubkey));
    return `Validator ${row.index} is the consolidation target of validator${sources.length > 1 ? "s" : ""} ${indexes}, so it can't consolidate into another validator`;
  };

  const visibleSelectableRows = isValidatorRole
    ? filteredRows.filter(
        (row) => !validateEffectiveBalance(row.effectiveBalance),
      )
    : filteredRows;
  const allSelected =
    visibleSelectableRows.length > 0 &&
    visibleSelectableRows.every((row) => !!drafts[row.pubkey]);
  const someSelected = visibleSelectableRows.some(
    (row) => !!drafts[row.pubkey],
  );

  const renderOptionInput = (row: PqRegistrationRow, draft: PqEntryDraft) => {
    if (draft.option === "sweep") {
      const error = validateSweepThreshold(draft.sweepThreshold);
      const warning = getSweepThresholdWarning(
        draft.sweepThreshold,
        row.effectiveBalance,
      );

      return (
        <WarnedField warning={warning}>
          <CustomTextField
            size="small"
            fullWidth
            placeholder="Threshold in ETH"
            value={draft.sweepThreshold}
            onChange={(e) =>
              onChange(row.pubkey, { sweepThreshold: e.target.value })
            }
            error={!!error}
            helperText={error}
            slotProps={{
              htmlInput: { inputMode: "numeric" },
              formHelperText: {
                className:
                  "absolute left-0 top-full m-0 mt-0.5 whitespace-nowrap leading-[14px]",
              },
            }}
          />
        </WarnedField>
      );
    }

    if (draft.option === "consolidate") {
      return (
        <PqConsolidationTargetSelect
          sourcePubkey={row.pubkey}
          sourceStatus={row.status}
          value={draft.consolidationTarget}
          ownValidators={ownValidators}
          consolidatingPubkeys={consolidatingPubkeys}
          registeringPubkeys={registeringPubkeys}
          onChange={(pubkey) =>
            onChange(row.pubkey, { consolidationTarget: pubkey })
          }
        />
      );
    }

    return null;
  };

  return (
    <Box className="mt-6 rounded-sm bg-background p-6">
      <Box className="mb-6 flex items-center justify-between">
        <Typography variant="h6" className="font-semibold text-white">
          {isValidatorRole ? "Validators" : "Builders"}
        </Typography>
        <FilterInput
          placeholder={`Filter your ${isValidatorRole ? "validators" : "builders"} by index or public key...`}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
        />
      </Box>

      <TableContainer>
        <Table>
          <TableHead>
            <TableRow className="bg-[#171717]">
              <CustomTableHeaderCell padding="checkbox">
                <Checkbox
                  checked={allSelected}
                  indeterminate={someSelected && !allSelected}
                  onChange={(e) =>
                    onToggleAll(
                      visibleSelectableRows.map((row) => row.pubkey),
                      e.target.checked,
                    )
                  }
                  disabled={visibleSelectableRows.length === 0}
                />
              </CustomTableHeaderCell>
              <CustomTableHeaderCell>Index</CustomTableHeaderCell>
              <CustomTableHeaderCell>Public Key</CustomTableHeaderCell>
              {isValidatorRole && (
                <CustomTableHeaderCell>Credentials</CustomTableHeaderCell>
              )}
              <CustomTableHeaderCell>Balance</CustomTableHeaderCell>
              {isValidatorRole && (
                <>
                  <CustomTableHeaderCell>
                    Effective Balance
                  </CustomTableHeaderCell>
                  <CustomTableHeaderCell className="w-48">
                    Option
                  </CustomTableHeaderCell>
                  <CustomTableHeaderCell className="min-w-96">
                    Threshold/Validator
                  </CustomTableHeaderCell>
                </>
              )}
            </TableRow>
          </TableHead>
          <TableBody>
            {filteredRows.map((row, index) => {
              const draft = drafts[row.pubkey];
              const isSelected = !!draft;
              const effectiveBalanceError = isValidatorRole
                ? validateEffectiveBalance(row.effectiveBalance)
                : undefined;

              return (
                <CustomTableRow
                  key={row.pubkey}
                  index={index}
                  isSelected={isSelected}
                  noSelection
                >
                  <CustomTableCell padding="checkbox">
                    <Checkbox
                      checked={isSelected}
                      disabled={!!effectiveBalanceError}
                      onChange={(e) => onToggle(row.pubkey, e.target.checked)}
                    />
                  </CustomTableCell>
                  <CustomTableCell>{row.index}</CustomTableCell>
                  <CustomTableCell>
                    {isValidatorRole ? (
                      <ExplorerLink
                        hash={row.pubkey}
                        type="publickey"
                        shorten
                      />
                    ) : builderExplorer ? (
                      <Link
                        href={`${builderExplorer}${row.pubkey}`}
                        target="_blank"
                      >
                        {shortenPubkey(row.pubkey)}
                      </Link>
                    ) : (
                      shortenPubkey(row.pubkey)
                    )}
                  </CustomTableCell>
                  {isValidatorRole && (
                    <CustomTableCell>
                      {row.credentials && (
                        <CredentialsTag credentials={row.credentials} />
                      )}
                    </CustomTableCell>
                  )}
                  <CustomTableCell>
                    {row.balance.toFixed(4)} ETH
                  </CustomTableCell>
                  {isValidatorRole && (
                    <>
                      <CustomTableCell>
                        <Box
                          className={clsx("flex items-center gap-2", {
                            "text-error": !!effectiveBalanceError,
                          })}
                        >
                          {row.effectiveBalance} ETH
                          {effectiveBalanceError && (
                            <WarningTooltip reason={effectiveBalanceError} />
                          )}
                        </Box>
                      </CustomTableCell>
                      <CustomTableCell>
                        <CustomTextField
                          select
                          size="small"
                          fullWidth
                          disabled={!!effectiveBalanceError}
                          value={draft?.option ?? ""}
                          slotProps={{
                            select: {
                              displayEmpty: true,
                              renderValue: (value) =>
                                optionLabels[value as PqOption] ?? (
                                  <span className="text-secondaryText">
                                    Select option
                                  </span>
                                ),
                            },
                          }}
                          onChange={(e) =>
                            onChange(row.pubkey, {
                              option: e.target.value as PqOption,
                            })
                          }
                        >
                          {(Object.keys(optionLabels) as PqOption[]).map(
                            (option) => {
                              const blockedReason =
                                option === "consolidate"
                                  ? getConsolidateBlockedReason(row)
                                  : undefined;
                              return (
                                <MenuItem
                                  key={option}
                                  value={option}
                                  disabled={!!blockedReason}
                                >
                                  <Box className="flex w-full items-center justify-between gap-2">
                                    {optionLabels[option]}
                                    {blockedReason && (
                                      <WarningTooltip reason={blockedReason} />
                                    )}
                                  </Box>
                                </MenuItem>
                              );
                            },
                          )}
                        </CustomTextField>
                      </CustomTableCell>
                      <CustomTableCell>
                        {draft && renderOptionInput(row, draft)}
                      </CustomTableCell>
                    </>
                  )}
                </CustomTableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>

      {filteredRows.length === 0 && (
        <Box className="p-8 text-center">
          <Typography className="text-secondaryText">
            {searchQuery
              ? "No matches found"
              : isValidatorRole
                ? "No eligible 0x01 or 0x02 validators found"
                : "No builders found"}
          </Typography>
        </Box>
      )}
    </Box>
  );
};
