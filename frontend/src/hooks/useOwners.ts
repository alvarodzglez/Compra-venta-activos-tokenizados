import { useReadContracts, useAccount } from "wagmi";
import { CONTRACTS } from "../config/contracts";

export function useOwners() {
  const { address } = useAccount();
  const { data } = useReadContracts({
    contracts: [
      { ...CONTRACTS.cbdc, functionName: "owner" },
      { ...CONTRACTS.assets, functionName: "owner" },
      { ...CONTRACTS.issuer, functionName: "owner" },
      { ...CONTRACTS.market, functionName: "owner" },
    ],
    query: { refetchInterval: 30_000 },
  });

  const cbdcOwner = data?.[0]?.result as `0x${string}` | undefined;
  const assetsOwner = data?.[1]?.result as `0x${string}` | undefined;
  const issuerOwner = data?.[2]?.result as `0x${string}` | undefined;
  const marketOwner = data?.[3]?.result as `0x${string}` | undefined;

  const eq = (a?: string, b?: string) =>
    !!a && !!b && a.toLowerCase() === b.toLowerCase();

  return {
    cbdcOwner,
    assetsOwner,
    issuerOwner,
    marketOwner,
    isCbdcOwner: eq(cbdcOwner, address),
    isAssetsOwner: eq(assetsOwner, address),
    isIssuerOwner: eq(issuerOwner, address),
    isMarketOwner: eq(marketOwner, address),
  };
}
