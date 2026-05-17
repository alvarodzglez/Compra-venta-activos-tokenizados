import { ConnectButton } from "@rainbow-me/rainbowkit";
import { Coins } from "lucide-react";

export function Header() {
  return (
    <header className="sticky top-0 z-20 glass border-b border-white/10 rounded-none">
      <div className="mx-auto flex w-full max-w-7xl items-center justify-between gap-6 px-6 md:px-10 py-5">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
            <Coins className="size-5" />
          </div>
          <div>
            <h1 className="text-lg md:text-xl font-semibold leading-tight">
              Plataforma de Activos Tokenizados
            </h1>
            <p className="text-xs md:text-sm text-muted-foreground">
              Euro Digital (CBDC) · Participaciones ERC-1155 · Mercado secundario disponible
            </p>
          </div>
        </div>
        <ConnectButton showBalance chainStatus="full" accountStatus="full" />
      </div>
    </header>
  );
}
