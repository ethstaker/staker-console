import { Warning } from "@mui/icons-material";
import { Autocomplete, Box, Typography } from "@mui/material";
import { useMemo, useState } from "react";

import { CredentialsTag } from "@/components/CredentialsTag";
import { CustomTextField } from "@/components/CustomTextField";
import { useValidator } from "@/hooks/useValidator";
import { Validator } from "@/types/validator";
import { isValidPubkey } from "@/utils/hex";
import {
  getConsolidationTargetIssue,
  PQ_MAX_CONSOLIDATIONS_PER_TARGET,
} from "@/utils/pqRegistration";

import { WarningTooltip } from "./WarningTooltip";

interface PqConsolidationTargetSelectParams {
  sourcePubkey: string;
  value: string;
  ownValidators: Validator[];
  consolidatingPubkeys: Set<string>;
  registeringPubkeys: Set<string>;
  sourcesByTarget: Map<string, string[]>;
  onChange: (pubkey: string) => void;
}

const shorten = (pubkey: string) =>
  `${pubkey.slice(0, 10)}...${pubkey.slice(-8)}`;

const getLabel = (v: Validator) => `${v.index} · ${shorten(v.pubkey)}`;

export const PqConsolidationTargetSelect = ({
  sourcePubkey,
  value,
  ownValidators,
  consolidatingPubkeys,
  registeringPubkeys,
  sourcesByTarget,
  onChange,
}: PqConsolidationTargetSelectParams) => {
  const [inputValue, setInputValue] = useState("");

  const ownByPubkey = useMemo(
    () => new Map(ownValidators.map((v) => [v.pubkey.toLowerCase(), v])),
    [ownValidators],
  );

  const pastedPubkey = useMemo(() => {
    const trimmed = inputValue.trim().toLowerCase();
    return isValidPubkey(trimmed) ? trimmed : "";
  }, [inputValue]);

  const selectedPubkey = value.toLowerCase();

  const { data: selectedExternal } = useValidator(
    selectedPubkey && !ownByPubkey.has(selectedPubkey) ? selectedPubkey : "",
  );
  const { data: pastedExternal, isFetching: isSearching } = useValidator(
    pastedPubkey && !ownByPubkey.has(pastedPubkey) ? pastedPubkey : "",
  );

  const options = useMemo(() => {
    const eligibleOwn = ownValidators.filter(
      (v) => !getConsolidationTargetIssue(sourcePubkey, v),
    );
    const extras = [
      ownByPubkey.get(pastedPubkey),
      pastedExternal,
      ownByPubkey.get(selectedPubkey),
      selectedExternal,
    ].filter((v): v is Validator => !!v);

    const seen = new Set<string>();
    return [...eligibleOwn, ...extras]
      .filter((v) => {
        const key = v.pubkey.toLowerCase();
        if (seen.has(key)) {
          return false;
        }
        seen.add(key);
        return true;
      })
      .sort((a, b) => parseInt(a.index) - parseInt(b.index));
  }, [
    ownValidators,
    ownByPubkey,
    sourcePubkey,
    pastedPubkey,
    pastedExternal,
    selectedPubkey,
    selectedExternal,
  ]);

  const selected =
    options.find((v) => v.pubkey.toLowerCase() === selectedPubkey) ?? null;

  const isExternal = (v: Validator) => !ownByPubkey.has(v.pubkey.toLowerCase());

  const getBlockedReason = (v: Validator) => {
    const key = v.pubkey.toLowerCase();
    if (consolidatingPubkeys.has(key)) {
      return `Validator ${v.index} is set to consolidate into another validator, so it can't be a consolidation target`;
    }
    const sources = (sourcesByTarget.get(key) ?? []).filter(
      (source) => source !== sourcePubkey.toLowerCase(),
    );
    if (sources.length >= PQ_MAX_CONSOLIDATIONS_PER_TARGET) {
      return `Validator ${v.index} already has ${PQ_MAX_CONSOLIDATIONS_PER_TARGET} validators consolidating into it, the most allowed`;
    }
    return undefined;
  };

  const targetWarning = !selected
    ? undefined
    : isExternal(selected)
      ? `Validator ${selected.index} is not associated with the connected wallet.`
      : !registeringPubkeys.has(selectedPubkey)
        ? `Validator ${selected.index} is not registering in this file.`
        : undefined;

  const noOptionsText = pastedPubkey
    ? isSearching
      ? "Looking up validator..."
      : "No validator found for this public key"
    : "No 0x02 validators available; paste a public key to search";

  return (
    <Autocomplete
      size="small"
      options={options}
      value={selected}
      inputValue={inputValue}
      onInputChange={(_, next) => setInputValue(next)}
      onChange={(_, next) => onChange(next?.pubkey ?? "")}
      isOptionEqualToValue={(a, b) =>
        a.pubkey.toLowerCase() === b.pubkey.toLowerCase()
      }
      getOptionLabel={getLabel}
      getOptionDisabled={(v) =>
        !!getConsolidationTargetIssue(sourcePubkey, v) || !!getBlockedReason(v)
      }
      filterOptions={(list, { inputValue: query }) => {
        const q = query.trim().toLowerCase();
        if (!q || (selected && query === getLabel(selected))) {
          return list;
        }
        return list.filter(
          (v) => v.pubkey.toLowerCase().includes(q) || v.index.includes(q),
        );
      }}
      noOptionsText={noOptionsText}
      loading={isSearching}
      renderOption={(props, v) => {
        const { key, ...rest } = props;
        const issue = getConsolidationTargetIssue(sourcePubkey, v);
        const blockedReason = getBlockedReason(v);
        return (
          <li key={key} {...rest}>
            <Box className="flex w-full items-center justify-between gap-3">
              <Box className="min-w-0">
                <Box className="flex items-center gap-2">
                  <Typography className="text-sm font-semibold">
                    {v.index}
                  </Typography>
                  <CredentialsTag credentials={v.credentials} />
                  {blockedReason && <WarningTooltip reason={blockedReason} />}
                  {isExternal(v) && (
                    <Typography className="flex items-center gap-1 text-xs text-warning">
                      <Warning fontSize="inherit" /> External
                    </Typography>
                  )}
                </Box>
                <Typography className="font-mono text-xs text-secondaryText">
                  {shorten(v.pubkey)}
                </Typography>
                {issue && (
                  <Typography className="text-xs text-error">
                    {issue}
                  </Typography>
                )}
              </Box>
              <Typography className="whitespace-nowrap text-xs text-secondaryText">
                {v.totalBalance.toFixed(4)} ETH
              </Typography>
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <CustomTextField
          {...params}
          placeholder="Select or paste a public key"
          slotProps={{
            ...params.slotProps,
            input: {
              ...params.slotProps.input,
              endAdornment: (
                <>
                  {targetWarning && <WarningTooltip reason={targetWarning} />}
                  {params.slotProps.input.endAdornment}
                </>
              ),
            },
          }}
        />
      )}
    />
  );
};
