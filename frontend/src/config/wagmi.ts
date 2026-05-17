import { createConfig, http } from "wagmi";
import { sepolia } from "wagmi/chains";
import {
  connectorsForWallets,
} from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  metaMaskWallet,
  rainbowWallet,
  walletConnectWallet,
  coinbaseWallet,
} from "@rainbow-me/rainbowkit/wallets";

const projectId = (import.meta.env.VITE_WALLETCONNECT_PROJECT_ID as string | undefined)?.trim();
const alchemyKey = import.meta.env.VITE_ALCHEMY_KEY as string | undefined;

const sepoliaRpc = alchemyKey
  ? `https://eth-sepolia.g.alchemy.com/v2/${alchemyKey}`
  : "https://ethereum-sepolia-rpc.publicnode.com";

const wcEnabled = !!projectId && projectId !== "replace-me" && projectId !== "demo-project-id";

const connectors = connectorsForWallets(
  [
    {
      groupName: "Recommended",
      wallets: wcEnabled
        ? [metaMaskWallet, rainbowWallet, walletConnectWallet, coinbaseWallet, injectedWallet]
        : [metaMaskWallet, injectedWallet],
    },
  ],
  {
    appName: "Tokenized Assets dApp",
    projectId: wcEnabled ? (projectId as string) : "00000000000000000000000000000000",
  },
);

export const wagmiConfig = createConfig({
  connectors,
  chains: [sepolia],
  transports: {
    [sepolia.id]: http(sepoliaRpc),
  },
  ssr: false,
});
