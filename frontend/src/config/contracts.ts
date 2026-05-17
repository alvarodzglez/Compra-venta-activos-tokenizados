import cbdcAbi from "../abi/CBDCToken.json";
import assetsAbi from "../abi/FinancialAssets.json";
import issuerAbi from "../abi/AssetIssuer.json";
import marketAbi from "../abi/DvPMarketplace.json";
import type { Abi } from "viem";

export const SEPOLIA_CHAIN_ID = 11155111;

export const CONTRACTS = {
  cbdc: {
    address: "0x69C10C433FDe58dDE4d956bAbF94DcA6E696415F" as const,
    abi: cbdcAbi as Abi,
  },
  assets: {
    address: "0x08F1a02b917D0EA3BA6aF11238C2837b13d41615" as const,
    abi: assetsAbi as Abi,
  },
  issuer: {
    address: "0x0D0940F2973a3B1fafb57262Ec8FDf5AE77Fa66D" as const,
    abi: issuerAbi as Abi,
  },
  market: {
    address: "0xCF4E9A9AE2e14Cf6eD0fAf162abe9A1f33FF3Fd0" as const,
    abi: marketAbi as Abi,
  },
} as const;

export const MARKET_DEPLOY_BLOCK = 0n;
