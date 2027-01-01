import { Close, Info, Fullscreen, FullscreenExit } from "@mui/icons-material";
import {
  DialogContent,
  Box,
  Typography,
  IconButton,
  Link,
} from "@mui/material";
import React, { ReactNode, useState } from "react";
import { useChainId } from "wagmi";

import { InfoBox } from "@/components/InfoBox";
import { getChainName } from "@/config/networks";
import { BaseDialog } from "@/modals/BaseDialog";
import {
  PQ_DEFAULT_COMPOUNDING_SWEEP_THRESHOLD_ETH,
  PQ_DEFAULT_EXECUTION_SWEEP_THRESHOLD_ETH,
  PQ_MAX_EFFECTIVE_BALANCE_ETH,
  PQ_MAX_SWEEP_THRESHOLD_ETH,
  PQ_MIN_SWEEP_THRESHOLD_ETH,
  PqRole,
} from "@/utils/pqRegistration";

interface PqRegistrationInfoModalProps {
  open: boolean;
  onClose: () => void;
  role: PqRole;
}

const CLI_DOCS_URL =
  "https://github.com/ethstaker/ethstaker-deposit-cli/blob/main/docs/src/pq_registration.md";

const SIGNING_PROTECTION_URL =
  "https://github.com/ethstaker/ethstaker-deposit-cli/blob/main/docs/src/signing_protection_file.md#the-only-safeguard";

const Code = ({ children }: { children: ReactNode }) => (
  <code className="rounded bg-[#171717] px-1 text-white">{children}</code>
);

const Bullet = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <Typography className="mb-2 text-secondaryText" variant="body1">
    • <strong className="text-white">{label}:</strong> {children}
  </Typography>
);

export const PqRegistrationInfoModal: React.FC<
  PqRegistrationInfoModalProps
> = ({ open, onClose, role }) => {
  const chainId = useChainId();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const isValidator = role === "validator";
  const address = isValidator ? "withdrawal address" : "execution address";
  const chain = chainId ? getChainName(chainId).toLowerCase() : "<chain>";

  const handleClose = () => {
    setIsFullscreen(false);
    onClose();
  };

  return (
    <BaseDialog
      open={open}
      onClose={handleClose}
      wide
      isFullscreen={isFullscreen}
    >
      <DialogContent
        className="flex flex-col p-0"
        style={{ height: isFullscreen ? "100vh" : "85vh" }}
      >
        <Box className="flex h-full flex-col">
          <Box className="flex shrink-0 items-center justify-between border-b border-b-divider px-6 py-4">
            <Box className="flex-1" />
            <Typography variant="h5" className="font-semibold text-white">
              Post-Quantum Registration Information
            </Typography>
            <Box className="flex flex-1 justify-end gap-2">
              <IconButton
                className="text-secondaryText"
                onClick={() => setIsFullscreen((prev) => !prev)}
              >
                {isFullscreen ? <FullscreenExit /> : <Fullscreen />}
              </IconButton>
              <IconButton className="text-secondaryText" onClick={handleClose}>
                <Close />
              </IconButton>
            </Box>
          </Box>

          <Box className="min-h-0 flex-1 overflow-y-auto p-6">
            <Box className="mb-8">
              <InfoBox title="Registration is required" type="error">
                {isValidator
                  ? "Every validator must register a post-quantum key, or a consolidation into a validator that does, before the Izar fork. Registrations are expected to close about 4 days before the fork, and the exact time is not set yet. At the fork, a validator that is not registered is exited. Its balance is swept to its withdrawal address after a delay of about 9 days, or locked if it still has 0x00 credentials."
                  : "Every builder must register a post-quantum key from its execution address before the Izar fork. Registrations are expected to close about 4 days before the fork, and the exact time is not set yet. At the fork, a builder that is not registered is exited."}
              </InfoBox>
            </Box>

            <Box className="mb-8">
              <Box className="mb-4 flex items-center">
                <Info className="mr-2 text-primary" />
                <Typography variant="h6" className="font-semibold text-white">
                  What is Post-Quantum Registration?
                </Typography>
              </Box>
              <Typography className="mb-3 text-secondaryText" variant="body1">
                The BLS signatures your {role}s use today will not be safe
                against quantum computers.{" "}
                <Link
                  href="https://eips.ethereum.org/EIPS/eip-8483"
                  target="_blank"
                >
                  EIP-8483
                </Link>{" "}
                has each {role} register a post-quantum (leanXMSS) public key
                from its {address}, so it can switch to post-quantum signatures
                at the Izar fork.
              </Typography>
              <Typography className="text-secondaryText" variant="body1">
                Your keys are generated offline by the{" "}
                <Link href={CLI_DOCS_URL} target="_blank">
                  ethstaker-deposit-cli pq-registration
                </Link>{" "}
                command. This page builds the batch file that command reads with{" "}
                <Code>--from_json</Code>, listing the {role}s to register
                {isValidator &&
                  ", along with the sweep threshold or consolidation target of each"}
                . Your mnemonic never touches this page.
              </Typography>
            </Box>

            <Box className="mb-8">
              <Typography
                variant="h6"
                className="mb-3 font-semibold text-white"
              >
                Registration Steps
              </Typography>
              <InfoBox>
                <Typography className="mb-2 font-semibold text-white">
                  Step 1: Build the batch file
                </Typography>
                <Typography className="mb-4 text-secondaryText" variant="body1">
                  Select the {role}s to register
                  {isValidator && ", choose an option for each,"} and download
                  the file.{" "}
                  {isValidator
                    ? "Registering validators are listed first, followed by consolidating validators, each in index order. Each entry includes the validator's current effective balance."
                    : "Entries are listed in builder index order."}
                </Typography>

                <Typography className="mb-2 font-semibold text-white">
                  Step 2: Generate the registration offline
                </Typography>
                <Typography className="mb-3 text-secondaryText" variant="body1">
                  On an offline computer, run the command below. Building each
                  key can take hours.
                </Typography>
                <Box className="mb-3 rounded bg-[#171717] p-3 font-mono text-sm text-white">
                  ./deposit.sh pq-registration --chain {chain} --from_json
                  &lt;downloaded file&gt;
                </Box>
                <Typography className="mb-3 text-secondaryText" variant="body1">
                  The command asks for a starting index unless you provide{" "}
                  <Code>--start_index</Code>. The default is 0, and it increases
                  by one for each registering {role}.
                  {isValidator &&
                    " Consolidating validators are listed last and do not use a key."}
                </Typography>
                <Typography className="mb-4 text-secondaryText" variant="body1">
                  If you register more {role}s later with the same mnemonic, do
                  not start from 0 again. Add the number of {role}s you
                  registered to the starting index you used. For example, after
                  registering 3 {role}s starting at 0, use{" "}
                  <Code>--start_index 3</Code>. Reusing an index gives two{" "}
                  {role}s the same key, and the network ignores the second
                  registration.
                </Typography>

                <Typography className="mb-2 font-semibold text-white">
                  Step 3: Submit the registration
                </Typography>
                <Typography className="text-secondaryText" variant="body1">
                  Select Submit Registration, upload the generated
                  pq_registration_data file, and sign the transactions from the{" "}
                  {role}&apos;s {address}. There is no fee besides gas, and
                  requests are batched when your wallet supports it. Submit
                  early: requests sent after registrations close fail, and
                  requests still waiting in the contract at that time are lost.
                </Typography>

                <Typography className="mb-2 mt-4 font-semibold text-white">
                  Step 4: Import your new keys
                </Typography>
                <Typography className="text-secondaryText" variant="body1">
                  Import each post-quantum keystore into your{" "}
                  {isValidator ? "validator client" : "builder's signer"}{" "}
                  together with its cache files and signing protection file.
                  After that, never use the deposit CLI to sign with that key
                  again. Signing twice with the same part of a key lets others
                  forge signatures. See the{" "}
                  <Link href={SIGNING_PROTECTION_URL} target="_blank">
                    signing protection guide
                  </Link>
                  .
                </Typography>
              </InfoBox>
            </Box>

            {isValidator && (
              <Box className="mb-8">
                <Typography
                  variant="h6"
                  className="mb-3 font-semibold text-white"
                >
                  What Happens at the Izar Fork
                </Typography>
                <InfoBox>
                  <Bullet label="Registered">
                    The validator keeps running with its post-quantum key and
                    gets a sweep threshold. Balance above the threshold is swept
                    to its withdrawal address.
                  </Bullet>
                  <Bullet label="Sweep threshold">
                    The threshold can be from {PQ_MIN_SWEEP_THRESHOLD_ETH} to{" "}
                    {PQ_MAX_SWEEP_THRESHOLD_ETH.toLocaleString("en-US")} whole
                    ETH. It starts at the default, which is{" "}
                    {PQ_DEFAULT_EXECUTION_SWEEP_THRESHOLD_ETH} ETH for a 0x01
                    validator and{" "}
                    {PQ_DEFAULT_COMPOUNDING_SWEEP_THRESHOLD_ETH.toLocaleString(
                      "en-US",
                    )}{" "}
                    ETH for a 0x02 validator. A threshold below the
                    validator&apos;s effective balance at the fork is raised to
                    that balance, so that a registration cannot be used to
                    withdraw stake without going through the exit queue. To use
                    a lower threshold, partially withdraw down to it before the
                    fork. If you upgrade a validator from 0x01 to 0x02 after
                    registering it, register it again with a higher threshold,
                    or its rewards will be swept instead of compounding. If you
                    have already imported its post-quantum key, use a new key
                    with an unused index.
                  </Bullet>
                  <Bullet label="Consolidated">
                    The validator gets no post-quantum key. Its balance moves
                    into the target, up to the target&apos;s sweep threshold,
                    and it is then exited. Any balance that does not fit stays
                    on the consolidating validator and is swept to that
                    validator&apos;s withdrawal address after a delay of about 9
                    days. If the combined balance is above{" "}
                    {PQ_MAX_EFFECTIVE_BALANCE_ETH.toLocaleString("en-US")} ETH,
                    at least the excess is swept. The target must be active,
                    must not be exiting, and must already be registered when the
                    consolidation is processed. It cannot itself consolidate.
                  </Bullet>
                  <Bullet label="Not registered">
                    The validator is exited, and its balance is swept to its
                    withdrawal address after a delay of about 9 days.
                  </Bullet>
                  <Bullet label="0x00 validators">
                    These cannot register. They have no withdrawal address, so
                    they cannot be found from your wallet and are not listed
                    here. If you have 0x00 validators, change them to 0x01
                    credentials before the fork, then register them. If they
                    still have 0x00 credentials at the fork, they are exited and
                    their balance is locked. Credentials cannot be changed after
                    the fork, so the balance cannot be withdrawn.
                  </Bullet>
                </InfoBox>
              </Box>
            )}

            <Box className="mb-4">
              <Typography
                variant="h6"
                className="mb-3 font-semibold text-white"
              >
                Learn More
              </Typography>
              <Typography className="text-secondaryText" variant="body1">
                See the{" "}
                <Link href={CLI_DOCS_URL} target="_blank">
                  pq-registration documentation
                </Link>{" "}
                for every option of the command, and see{" "}
                <Link
                  href="https://eips.ethereum.org/EIPS/eip-8483"
                  target="_blank"
                >
                  EIP-8483
                </Link>{" "}
                for the specification. Both are drafts and may change.
              </Typography>
            </Box>
          </Box>
        </Box>
      </DialogContent>
    </BaseDialog>
  );
};
