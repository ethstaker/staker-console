import {
  Box,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Typography,
} from "@mui/material";
import { useQueries } from "@tanstack/react-query";
import { useMemo } from "react";
import { useChainId } from "wagmi";

import {
  CustomTableCell,
  CustomTableHeaderCell,
  CustomTableRow,
} from "@/components/CustomTable";
import { InfoBox } from "@/components/InfoBox";
import { WarningTooltip } from "@/components/PqRegistrationTable";
import { validatorQueryOptions } from "@/hooks/useValidator";
import {
  getConsolidationOutcomes,
  getConsolidationRisks,
  getConsolidationSourcesByTarget,
  PQ_MAX_EFFECTIVE_BALANCE_ETH,
  PqEntryDraft,
  PqValidatorBalance,
} from "@/utils/pqRegistration";

interface PqRegistrationSummaryParams {
  validators: PqValidatorBalance[];
  drafts: PqEntryDraft[];
}

const formatEth = (value: number) =>
  `${value.toLocaleString("en-US", { maximumFractionDigits: 4 })} ETH`;

const shorten = (pubkey: string) =>
  `${pubkey.slice(0, 10)}...${pubkey.slice(-8)}`;

export const PqRegistrationSummary = ({
  validators,
  drafts,
}: PqRegistrationSummaryParams) => {
  const unregistered = useMemo(() => {
    const included = new Set(drafts.map((d) => d.pubkey.toLowerCase()));
    const missing = validators.filter(
      (v) => !included.has(v.pubkey.toLowerCase()),
    );
    return {
      count: missing.length,
      effectiveBalance: missing.reduce((t, v) => t + v.effectiveBalance, 0),
    };
  }, [validators, drafts]);

  const chainId = useChainId();

  const externalTargetPubkeys = useMemo(() => {
    const own = new Set(validators.map((v) => v.pubkey.toLowerCase()));
    return [...getConsolidationSourcesByTarget(drafts).keys()].filter(
      (pubkey) => !own.has(pubkey),
    );
  }, [validators, drafts]);

  const externalTargets = useQueries({
    queries: externalTargetPubkeys.map((pubkey) =>
      validatorQueryOptions(pubkey, chainId),
    ),
    combine: (results) =>
      results
        .map((result) => result.data)
        .filter((v) => !!v)
        .map((v) => ({
          pubkey: v.pubkey,
          index: v.index,
          balance: v.totalBalance,
          effectiveBalance: v.effectiveBalance,
          credentials: v.credentials,
          status: v.status,
        })),
  });

  const outcomes = useMemo(
    () => getConsolidationOutcomes(validators, drafts, externalTargets),
    [validators, drafts, externalTargets],
  );

  const risks = useMemo(
    () => getConsolidationRisks(validators, drafts, externalTargets),
    [validators, drafts, externalTargets],
  );

  const exitedCount = outcomes.reduce((t, o) => t + o.sourceCount, 0);

  if (unregistered.count === 0 && outcomes.length === 0 && risks.length === 0) {
    return null;
  }

  return (
    <Box className="mt-6 flex flex-col gap-6">
      {unregistered.count > 0 && (
        <InfoBox type="error" title="Not registered">
          {unregistered.count}{" "}
          {unregistered.count === 1 ? "validator is" : "validators are"} not in
          this file, with {formatEth(unregistered.effectiveBalance)} of
          effective balance. Unless registered in another submission,{" "}
          {unregistered.count === 1 ? "it" : "they"} will be exited at the Izar
          fork, and {unregistered.count === 1 ? "its" : "their"} balance will be
          swept to {unregistered.count === 1 ? "its" : "their"} withdrawal
          address.
        </InfoBox>
      )}

      {risks.length > 0 && (
        <InfoBox type="warning" title="Consolidations at risk">
          {risks.map((risk) => (
            <span key={risk.sourcePubkey} className="mt-2 block">
              <strong>
                Validator {risk.sourceIndex ?? shorten(risk.sourcePubkey)}:
              </strong>{" "}
              {risk.warnings.join(" ")}
            </span>
          ))}
        </InfoBox>
      )}

      {outcomes.length > 0 && (
        <Box className="rounded-sm bg-background p-6">
          <Typography variant="h6" className="mb-2 font-semibold text-white">
            Consolidations at the Izar Fork
          </Typography>
          <Typography className="mb-4 text-secondaryText">
            {exitedCount} consolidating{" "}
            {exitedCount === 1 ? "validator has its" : "validators have their"}{" "}
            balance moved into the target, up to the target&apos;s sweep
            threshold, and {exitedCount === 1 ? "is" : "are"} then exited. Any
            balance that does not fit stays on the consolidating validator and
            is swept to that validator&apos;s withdrawal address. Amounts are
            estimates based on current balances. They will change as validators
            earn rewards, and do not include pending withdrawals or
            consolidations.
          </Typography>

          <TableContainer>
            <Table>
              <TableHead>
                <TableRow className="bg-[#171717]">
                  <CustomTableHeaderCell>Target</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Consolidating</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Moved</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Combined</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Sweep Threshold</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Kept</CustomTableHeaderCell>
                  <CustomTableHeaderCell>Swept</CustomTableHeaderCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {outcomes.map((outcome, index) => {
                  const {
                    combinedBalance,
                    keptBalance,
                    sweptBalance,
                    sweepThreshold,
                  } = outcome;
                  return (
                    <CustomTableRow
                      key={outcome.targetPubkey}
                      index={index}
                      noSelection
                    >
                      <CustomTableCell>
                        <Box className="flex items-center gap-2">
                          {outcome.targetIndex ?? (
                            <span className="font-mono">
                              {shorten(outcome.targetPubkey)}
                            </span>
                          )}
                          {outcome.isExternal && (
                            <WarningTooltip reason="This target is not associated with the connected wallet, so its sweep threshold is unknown." />
                          )}
                        </Box>
                      </CustomTableCell>
                      <CustomTableCell>{outcome.sourceCount}</CustomTableCell>
                      <CustomTableCell>
                        {formatEth(outcome.movedBalance)}
                      </CustomTableCell>
                      <CustomTableCell>
                        {combinedBalance !== undefined ? (
                          <Box className="flex items-center gap-2">
                            {formatEth(combinedBalance)}
                            {outcome.exceedsMaxEffectiveBalance && (
                              <WarningTooltip
                                reason={`The combined balance is above the ${PQ_MAX_EFFECTIVE_BALANCE_ETH.toLocaleString("en-US")} ETH maximum, so at least ${formatEth(combinedBalance - PQ_MAX_EFFECTIVE_BALANCE_ETH)} will be swept.`}
                              />
                            )}
                          </Box>
                        ) : (
                          "Unknown"
                        )}
                      </CustomTableCell>
                      <CustomTableCell>
                        {sweepThreshold !== undefined
                          ? `${formatEth(sweepThreshold)}${outcome.isRaisedThreshold ? " (raised)" : outcome.isDefaultThreshold ? " (default)" : ""}`
                          : "Unknown"}
                      </CustomTableCell>
                      <CustomTableCell>
                        {keptBalance !== undefined
                          ? formatEth(keptBalance)
                          : "Unknown"}
                      </CustomTableCell>
                      <CustomTableCell
                        className={sweptBalance ? "text-warning" : undefined}
                      >
                        {sweptBalance !== undefined
                          ? formatEth(sweptBalance)
                          : "Unknown"}
                      </CustomTableCell>
                    </CustomTableRow>
                  );
                })}
              </TableBody>
            </Table>
          </TableContainer>
        </Box>
      )}
    </Box>
  );
};
