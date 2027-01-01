import {
  Box,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
} from "@mui/material";

import {
  CustomTableCell,
  CustomTableHeaderCell,
  CustomTableRow,
} from "@/components/CustomTable";
import { ExplorerLink } from "@/components/ExplorerLink";
import { WarningTooltip } from "@/components/PqRegistrationTable";
import {
  getPqTargetStatus,
  PqSubmissionEntry,
  PqSubmissionFile,
} from "@/utils/pqSubmission";

interface PqSubmissionTableProps {
  entries: PqSubmissionEntry[];
  file: PqSubmissionFile;
  indexByPubkey: Map<string, string>;
  ownPubkeys: Set<string>;
}

export const PqSubmissionTable = ({
  entries,
  file,
  indexByPubkey,
  ownPubkeys,
}: PqSubmissionTableProps) => {
  const isValidatorRole = file.role === "validator";

  const describeTarget = (targetPubkey: string) => {
    const label = indexByPubkey.has(targetPubkey)
      ? `Validator ${indexByPubkey.get(targetPubkey)}`
      : "This validator";
    switch (getPqTargetStatus(targetPubkey, file, ownPubkeys)) {
      case "external":
        return `${label} is not associated with the connected wallet.`;
      case "own":
        return `${label} is not registering in this file.`;
      default:
        return undefined;
    }
  };

  return (
    <TableContainer>
      <Table>
        <TableHead>
          <TableRow className="bg-[#171717]">
            <CustomTableHeaderCell>Index</CustomTableHeaderCell>
            <CustomTableHeaderCell>Public Key</CustomTableHeaderCell>
            {isValidatorRole && (
              <>
                <CustomTableHeaderCell>Request</CustomTableHeaderCell>
                <CustomTableHeaderCell>Sweep Threshold</CustomTableHeaderCell>
                <CustomTableHeaderCell>
                  Consolidation Target
                </CustomTableHeaderCell>
              </>
            )}
          </TableRow>
        </TableHead>
        <TableBody>
          {entries.map((entry, index) => {
            const targetWarning = entry.targetPubkey
              ? describeTarget(entry.targetPubkey)
              : undefined;

            return (
              <CustomTableRow
                key={entry.pubkey}
                index={index}
                isSelected={false}
                noSelection
              >
                <CustomTableCell>
                  {indexByPubkey.get(entry.pubkey)}
                </CustomTableCell>
                <CustomTableCell>
                  <ExplorerLink hash={entry.pubkey} type="publickey" shorten />
                </CustomTableCell>
                {isValidatorRole && (
                  <>
                    <CustomTableCell>
                      {entry.kind === "registration"
                        ? "Registration"
                        : "Consolidation"}
                    </CustomTableCell>
                    <CustomTableCell>
                      {entry.kind === "registration"
                        ? entry.sweepThreshold
                          ? `${entry.sweepThreshold} ETH`
                          : "Default"
                        : "—"}
                    </CustomTableCell>
                    <CustomTableCell>
                      {entry.targetPubkey ? (
                        <Box className="flex items-center gap-2">
                          {indexByPubkey.has(entry.targetPubkey) ? (
                            indexByPubkey.get(entry.targetPubkey)
                          ) : (
                            <ExplorerLink
                              hash={entry.targetPubkey}
                              type="publickey"
                              shorten
                            />
                          )}
                          {targetWarning && (
                            <WarningTooltip reason={targetWarning} />
                          )}
                        </Box>
                      ) : (
                        "—"
                      )}
                    </CustomTableCell>
                  </>
                )}
              </CustomTableRow>
            );
          })}
        </TableBody>
      </Table>
    </TableContainer>
  );
};
