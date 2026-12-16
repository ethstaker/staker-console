import { useChainId } from "wagmi";

import { getGloasForkVersion } from "@/config/networks";
import { isForkVersionActive } from "@/utils/fork";

import { useForkInfo } from "./useForkInfo";

export const useBuilderSupport = () => {
  const chainId = useChainId();
  const forkVersion = getGloasForkVersion(chainId);
  const { data, isPending, isLoadingError, refetch } = useForkInfo();

  if (isPending) {
    return { isLoading: true, isError: false, isSupported: false, refetch };
  }

  if (isLoadingError) {
    return { isLoading: false, isError: true, isSupported: false, refetch };
  }

  return {
    isLoading: false,
    isError: false,
    refetch,
    isSupported:
      !!data?.data &&
      isForkVersionActive(data.data.current_version, forkVersion),
  };
};
