import { useCallback } from "react";
import { useChainId } from "wagmi";

import { getGloasForkVersion, getSlotsPerEpoch } from "@/config/networks";
import { getActiveForkVersion, isForkVersionActive } from "@/utils/fork";

import { toEpoch, useHead } from "./useCurrentEpoch";
import { useForkInfo } from "./useForkInfo";

export const useBuilderSupport = () => {
  const chainId = useChainId();
  const forkVersion = getGloasForkVersion(chainId);
  const fork = useForkInfo();
  const head = useHead();
  const currentEpoch = toEpoch(head.data, getSlotsPerEpoch(chainId));

  const { refetch: refetchFork } = fork;
  const { refetch: refetchHead } = head;
  const refetch = useCallback(() => {
    refetchFork();
    refetchHead();
  }, [refetchFork, refetchHead]);

  if (fork.isPending || head.isPending) {
    return { isLoading: true, isError: false, isSupported: false, refetch };
  }

  if (
    fork.isLoadingError ||
    head.isLoadingError ||
    currentEpoch === undefined
  ) {
    return { isLoading: false, isError: true, isSupported: false, refetch };
  }

  return {
    isLoading: false,
    isError: false,
    refetch,
    isSupported:
      !!fork.data?.data &&
      isForkVersionActive(
        getActiveForkVersion(fork.data.data, currentEpoch),
        forkVersion,
      ),
  };
};
