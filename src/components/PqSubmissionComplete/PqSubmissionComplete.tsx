import { Box, Button, Link, Typography } from "@mui/material";
import { ReactNode } from "react";

import { InfoBox } from "@/components/InfoBox";
import { PqRole } from "@/utils/pqRegistration";

const SIGNING_PROTECTION_URL =
  "https://github.com/ethstaker/ethstaker-deposit-cli/blob/main/docs/src/signing_protection_file.md#the-only-safeguard";

const STATE_URL = "http://localhost:5052/eth/v2/debug/beacon/states/finalized";

const CHECK_COMMANDS: Record<PqRole, string> = {
  validator: `curl -s ${STATE_URL} | jq '.data.validator_pq_registrations[] | select(.validator_index == "12345")'`,
  builder: `curl -s ${STATE_URL} | jq '.data.builder_pq_registrations[] | select(.builder_pubkey == "0x...")'`,
};

interface PqSubmissionCompleteProps {
  hasConsolidations: boolean;
  hasRegistrations: boolean;
  onLeave: () => void;
  onSubmitAnother: () => void;
  role: PqRole;
}

const Step = ({ children, label }: { children: ReactNode; label: string }) => (
  <Box className="mb-4">
    <Typography className="font-semibold text-white">{label}</Typography>
    <Typography className="text-secondaryText">{children}</Typography>
  </Box>
);

export const PqSubmissionComplete = ({
  hasConsolidations,
  hasRegistrations,
  onLeave,
  onSubmitAnother,
  role,
}: PqSubmissionCompleteProps) => {
  const isValidator = role === "validator";

  return (
    <Box className="mb-6">
      <InfoBox title="Requests submitted: what happens next">
        <Step label="1. The Beacon Chain processes your requests">
          Your requests wait in the registration contract until the Beacon Chain
          processes them, which only starts once EIP-8483 is active on this
          network. Your {role}s will look the same in Staker Console until the
          Izar fork.
        </Step>
        <Step label="2. Check that they were recorded">
          A confirmed transaction does not prove that a request was recorded.
          The Beacon Chain ignores requests for {role}s that have started to
          exit or whose deposit is still pending
          {hasConsolidations &&
            ", and consolidations into a validator that is not registered"}
          . Ignored requests are not retried, so you would need to submit them
          again.
        </Step>
        <Box className="mb-4">
          <Typography className="text-secondaryText">
            Staker Console cannot show this yet. Once EIP-8483 is active, you
            can look for your {role}s in the finalized state of your own beacon
            node. Replace the address and the{" "}
            {isValidator ? "validator index" : "public key"} with yours:
          </Typography>
          <Box
            component="pre"
            className="my-2 overflow-x-auto rounded bg-[#171717] p-3 text-sm text-white"
          >
            {CHECK_COMMANDS[role]}
          </Box>
          <Typography className="text-secondaryText">
            No result means that the request is not recorded in the finalized
            state.
            {hasConsolidations &&
              " For a consolidation, target_index is the validator it consolidates into."}{" "}
            The full state is a large download, and some nodes need their debug
            API enabled.
          </Typography>
        </Box>
        <Step label="3. Keep everything running">
          Keep running your {role}s with their current keys until the Izar fork.
        </Step>
        {hasRegistrations && (
          <Step label="4. Look after your new keys">
            Keep the post-quantum keystores, their cache files, and the signing
            protection files safe. Import them together, and never sign with the
            deposit CLI for those keys again. See the{" "}
            <Link href={SIGNING_PROTECTION_URL} target="_blank">
              signing protection guide
            </Link>
            .
          </Step>
        )}
        <Step label={`${hasRegistrations ? 5 : 4}. At the Izar fork`}>
          {hasRegistrations &&
            `Registered ${role}s switch to their post-quantum keys. `}
          {hasConsolidations &&
            "Consolidated validators are exited, and their balance moves to the target, up to its sweep threshold."}
        </Step>
        <Typography className="text-secondaryText">
          {isValidator
            ? "A later request for the same validator replaces this one. Avoid sending another close to the fork, because a request that is not finalized in time does not count."
            : "A later request for the same builder replaces this one. Requests sent after registrations close fail, and requests still waiting in the contract at that time are lost."}
        </Typography>
      </InfoBox>
      <Box className="flex justify-end gap-3">
        <Button color="secondary" variant="outlined" onClick={onSubmitAnother}>
          Submit Another File
        </Button>
        <Button variant="contained" onClick={onLeave}>
          {isValidator ? "Go to Dashboard" : "Go to Builders"}
        </Button>
      </Box>
    </Box>
  );
};
