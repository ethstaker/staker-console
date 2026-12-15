import { CheckCircle, Warning } from "@mui/icons-material";
import {
  Box,
  Typography,
  Button,
  Table,
  TableBody,
  TableContainer,
  TableHead,
  TableRow,
  Checkbox,
  Tooltip,
} from "@mui/material";
import React, { useState, useMemo, useEffect } from "react";
import { useConnection } from "wagmi";

import { CredentialsTag } from "@/components/CredentialsTag";
import {
  CustomTableCell,
  CustomTableHeaderCell,
  CustomTableRow,
} from "@/components/CustomTable";
import { ExplorerLink } from "@/components/ExplorerLink";
import { useConnectedBalance } from "@/hooks/useConnectedBalance";
import { useValidators } from "@/hooks/useValidators";
import { Credentials, DepositData } from "@/types";

interface DepositValidatorTableProps {
  depositData: DepositData[];
  onBack: () => void;
  onBeginDeposit: (validators: DepositData[]) => void;
}

export const DepositValidatorTable: React.FC<DepositValidatorTableProps> = ({
  depositData,
  onBack,
  onBeginDeposit,
}) => {
  const [selectedValidators, setSelectedValidators] = useState<string[]>([]);
  const { address } = useConnection();
  const {
    balance: currentWalletBalance,
    isLoading: isBalanceLoading,
    isError: isBalanceError,
  } = useConnectedBalance();
  const { data: validatorData } = useValidators();

  const existingValidators = useMemo(() => {
    return validatorData.validators.filter(
      (v) => !!depositData.find((d) => d.pubkey === v.pubkey.slice(2)),
    );
  }, [depositData, validatorData]);

  // Unselect any validator deposits that already exist
  useEffect(() => {
    if (
      selectedValidators.find((pubkey) =>
        existingValidators.find((v) => v.pubkey.slice(2) === pubkey),
      )
    ) {
      setSelectedValidators((prev) =>
        prev.filter(
          (pubkey) =>
            !existingValidators.find((v) => v.pubkey.slice(2) === pubkey),
        ),
      );
    }
  }, [existingValidators, selectedValidators]);

  const toggleValidator = (pubkey: string) => {
    const existingIndex = selectedValidators.indexOf(pubkey);
    if (existingIndex === -1) {
      setSelectedValidators((prev) => [...prev, pubkey]);
    } else {
      setSelectedValidators((prev) => prev.filter((v) => v !== pubkey));
    }
  };

  const toggleAllValidators = () => {
    if (selectedValidators.length === depositData.length) {
      setSelectedValidators([]);
    } else {
      setSelectedValidators(depositData.map((v) => v.pubkey));
    }
  };

  const selectedCount = selectedValidators.length;

  const isAllSelected = useMemo(() => {
    return selectedCount === depositData.length && depositData.length > 0;
  }, [selectedCount, depositData.length]);

  const totalDepositAmount = useMemo(() => {
    return selectedValidators.reduce((total, pubkey) => {
      const data = depositData.find((d) => d.pubkey === pubkey);
      return total + (data?.amount || 0);
    }, 0);
  }, [selectedValidators, depositData]);

  const totalDepositAmountEth = totalDepositAmount / 1e9;
  const hasValidDeposits = selectedValidators.length > 0;
  const hasInsufficientBalance =
    !isBalanceLoading &&
    !isBalanceError &&
    currentWalletBalance.isLessThan(totalDepositAmountEth);
  const canDeposit =
    hasValidDeposits && !isBalanceLoading && !hasInsufficientBalance;

  const formatAmount = (amount: number): string => {
    return (amount / 1_000_000_000).toFixed(4);
  };

  const formatPubkey = (pubkey: string): `0x${string}` => {
    return `0x${pubkey.slice(0, 4)}...${pubkey.slice(-6)}`;
  };

  const getCredentialsType = (credentials: string): Credentials | null => {
    const prefix = credentials.slice(0, 2);
    switch (prefix) {
      case "00":
        return Credentials.bls;
      case "01":
        return Credentials.execution;
      case "02":
        return Credentials.compounding;
      default:
        return null;
    }
  };

  const matchingAddress = (credentials: string): boolean => {
    const credentialsType = getCredentialsType(credentials);
    if (!address || [null, Credentials.bls].includes(credentialsType)) {
      return false;
    }

    const withdrawalAddress: `0x${string}` = `0x${credentials
      .slice(-40)
      .toLowerCase()}`;

    return withdrawalAddress === address.toLowerCase();
  };

  const withdrawalAddress = (validator: DepositData): React.ReactNode => {
    const credentialsType = getCredentialsType(
      validator.withdrawal_credentials,
    );

    if (credentialsType === Credentials.bls) {
      return <span>Unset</span>;
    }

    if (credentialsType === null) {
      return <span className="text-error">Invalid</span>;
    }

    const address: `0x${string}` = `0x${validator.withdrawal_credentials.slice(
      -40,
    )}`;
    return <ExplorerLink hash={address} type="address" />;
  };

  const selectedValidatorData: DepositData[] = useMemo(() => {
    return depositData.filter((d) => selectedValidators.includes(d.pubkey));
  }, [selectedValidators, depositData]);

  const handleDeposit = () => {
    if (!canDeposit) {
      return;
    }

    onBeginDeposit(selectedValidatorData);
  };

  return (
    <>
      <Box className="mb-6">
        <Box className="mb-4 flex items-center gap-2">
          <CheckCircle color="success" />
          <Typography className="text-sm text-white">
            File uploaded successfully
          </Typography>
        </Box>
      </Box>

      <Box className="overflow-hidden rounded-sm bg-background p-6">
        <Typography className="mb-6 font-semibold text-white" variant="h6">
          Validator Deposits
        </Typography>

        <TableContainer>
          <Table>
            <TableHead>
              <TableRow className="bg-[#171717]">
                <CustomTableHeaderCell>
                  <Checkbox
                    checked={isAllSelected}
                    className="text-secondaryText"
                    onChange={() => toggleAllValidators()}
                    sx={{
                      "&.Mui-checked": {
                        color: "#627EEA",
                      },
                    }}
                    onClick={(e) => e.stopPropagation()}
                  />
                </CustomTableHeaderCell>
                <CustomTableHeaderCell>Public Key</CustomTableHeaderCell>
                <CustomTableHeaderCell>Credentials</CustomTableHeaderCell>
                <CustomTableHeaderCell>
                  Withdrawal Address
                </CustomTableHeaderCell>
                <CustomTableHeaderCell>Deposit Amount</CustomTableHeaderCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {depositData.map((validator, index) => {
                const isSelected = selectedValidators.includes(
                  validator.pubkey,
                );
                const credentialsType = getCredentialsType(
                  validator.withdrawal_credentials,
                );

                const existingValidator = !!existingValidators.find(
                  (v) => v.pubkey.slice(2) === validator.pubkey,
                );

                return (
                  <CustomTableRow
                    disabled={existingValidator}
                    key={validator.pubkey}
                    index={index}
                    isSelected={isSelected}
                    onClick={() => {
                      if (!existingValidator) {
                        toggleValidator(validator.pubkey);
                      }
                    }}
                  >
                    <CustomTableCell>
                      <Checkbox
                        checked={isSelected}
                        disabled={existingValidator}
                      />
                    </CustomTableCell>
                    <CustomTableCell>
                      <Typography className="font-mono text-sm">
                        {existingValidator ? (
                          <Box className="flex flex-row items-center gap-2">
                            <ExplorerLink
                              hash={`0x${validator.pubkey}`}
                              shorten
                              type="publickey"
                            />
                            <Tooltip title="This validator already exists. If you would like to deposit additional funds to this validator, please use the Top-Up feature">
                              <Warning color="warning" />
                            </Tooltip>
                          </Box>
                        ) : (
                          formatPubkey(validator.pubkey)
                        )}
                      </Typography>
                    </CustomTableCell>
                    <CustomTableCell>
                      {credentialsType === null ? (
                        <Typography className="inline rounded border border-error bg-error/20 px-2 py-1 text-xs font-semibold text-error">
                          Invalid
                        </Typography>
                      ) : (
                        <CredentialsTag credentials={credentialsType} />
                      )}
                    </CustomTableCell>
                    <CustomTableCell>
                      <Box className="flex flex-row gap-2 items-center">
                        <Typography className="font-mono text-sm">
                          {withdrawalAddress(validator)}
                        </Typography>
                        {!matchingAddress(validator.withdrawal_credentials) && (
                          <Tooltip title="This validators withdrawal address does not match the connected wallet. If you do not control this withdrawal address, depositing may result in loss of funds.">
                            <Warning color="warning" />
                          </Tooltip>
                        )}
                      </Box>
                    </CustomTableCell>
                    <CustomTableCell>
                      <Typography className="font-semibold">
                        {formatAmount(validator.amount)} ETH
                      </Typography>
                    </CustomTableCell>
                  </CustomTableRow>
                );
              })}
            </TableBody>
          </Table>
        </TableContainer>
      </Box>

      <Box className="mt-6 flex justify-end">
        <Typography className="text-sm text-secondaryText">
          Total Deposit Amount:{" "}
          <Typography component="span" className="text-lg font-bold text-white">
            {formatAmount(totalDepositAmount)} ETH
          </Typography>
        </Typography>
      </Box>

      {hasValidDeposits && isBalanceLoading && (
        <Box className="mt-4 flex justify-end">
          <Typography variant="body2" className="text-secondaryText">
            Checking wallet balance...
          </Typography>
        </Box>
      )}

      {hasValidDeposits && isBalanceError && (
        <Box className="mt-4 flex justify-end">
          <Typography variant="body2" className="text-error">
            Unable to verify wallet balance. Please try again.
          </Typography>
        </Box>
      )}

      {hasValidDeposits && hasInsufficientBalance && (
        <Box className="mt-4 flex justify-end">
          <Typography variant="body2" className="text-error">
            Insufficient wallet balance of {currentWalletBalance.toFixed(4)} ETH
          </Typography>
        </Box>
      )}

      <Box className="mt-4 flex items-center justify-between">
        <Box />

        <Box className="flex gap-3">
          <Button color="secondary" variant="outlined" onClick={onBack}>
            Back
          </Button>
          <Button
            color="primary"
            variant="contained"
            disabled={!canDeposit}
            onClick={handleDeposit}
          >
            Deposit ({selectedCount})
          </Button>
        </Box>
      </Box>
    </>
  );
};
